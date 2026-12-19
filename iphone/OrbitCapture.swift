import UIKit
import ARKit
import AVFoundation
import CoreMotion
import zlib
import simd

private let fm = FileManager.default
private let documents = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
private func issue(_ text: String) -> NSError {
    NSError(domain: "OrbitCapture", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
}
private func freeBytes() -> Int64 {
    (try? documents.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage) ?? 0
}
extension Data {
    mutating func le<T: FixedWidthInteger>(_ value: T) {
        var v = value.littleEndian
        Swift.withUnsafeBytes(of: &v) { append(contentsOf: $0) }
    }
    mutating func f32(_ value: Float) { le(value.bitPattern) }
}

// Stored ZIP32 entries. Each file streams to disk, never a full scan in memory.
enum ScanArchive {
    static func pack(_ dir: URL, _ dest: URL) throws {
        let tmp = dir.appendingPathComponent("building.tmp")
        try Data().write(to: tmp)
        let out = try FileHandle(forWritingTo: tmp)
        defer { try? out.close() }
        var central = Data()
        let names = ["manifest.json", "depth.bin", "imu.csv", "poses.csv", "video.mp4"]
        for name in names {
            let src = try FileHandle(forReadingFrom: dir.appendingPathComponent(name))
            defer { try? src.close() }
            let start = try out.offset()
            let size = try src.seekToEnd()
            guard size > 0, size + start < 2_000_000_000 else { throw issue("Missing data or scan too large to share.") }
            try src.seek(toOffset: 0)
            func header(_ crc: UInt32, _ index: Bool) -> Data {
                var h = Data()
                h.le(index ? UInt32(0x02014b50) : UInt32(0x04034b50))
                if index { h.le(UInt16(20)) }
                for v: UInt16 in [20, 0, 0, 0, 33] { h.le(v) }
                h.le(crc); h.le(UInt32(size)); h.le(UInt32(size))
                h.le(UInt16(name.utf8.count)); h.le(UInt16(0))
                if index {
                    h.le(UInt16(0)); h.le(UInt16(0)); h.le(UInt16(0))
                    h.le(UInt32(0)); h.le(UInt32(start))
                }
                h.append(contentsOf: name.utf8)
                return h
            }
            try out.write(contentsOf: header(0, false))
            var crc: uLong = 0
            while let chunk = try src.read(upToCount: 1024 * 1024), !chunk.isEmpty {
                crc = chunk.withUnsafeBytes { buf in
                    crc32(crc, buf.bindMemory(to: Bytef.self).baseAddress, uInt(chunk.count))
                }
                try out.write(contentsOf: chunk)
            }
            let end = try out.offset()
            try out.seek(toOffset: start)
            try out.write(contentsOf: header(UInt32(crc), false))
            try out.seek(toOffset: end)
            central.append(header(UInt32(crc), true))
        }
        let at = try out.offset()
        try out.write(contentsOf: central)
        var tail = Data()
        tail.le(UInt32(0x06054b50)); tail.le(UInt32(0))
        tail.le(UInt16(names.count)); tail.le(UInt16(names.count))
        tail.le(UInt32(central.count)); tail.le(UInt32(at)); tail.le(UInt16(0))
        try out.write(contentsOf: tail)
        try out.synchronize()
        try out.close()
        try fm.moveItem(at: tmp, to: dest)
    }
}


// The live guide only proposes regions. Orbit reprojects the recorded rays
// from multiple camera positions before making any automatic cuts.
struct PatchGuide {
    let corners: [SIMD3<Float>]
    let type: String
    let depth: Float
    var center: SIMD3<Float> { corners.reduce(SIMD3<Float>.zero,+) / Float(corners.count) }
    var json: [String:Any] {
        ["action":type, "depth":depth, "corners":corners.map { [$0.x, -$0.z, $0.y] }]
    }
}
struct GuideView {
    var patch: PatchGuide
    var points: [CGPoint]
}
private func liveWalls(_ frame: ARFrame, _ size: CGSize, _ locked: [PatchGuide]) -> [GuideView] {
    guard size.width > 0, let scene = frame.sceneDepth, let confidence = scene.confidenceMap else { return [] }
    let map = scene.depthMap
    CVPixelBufferLockBaseAddress(map,.readOnly)
    CVPixelBufferLockBaseAddress(confidence,.readOnly)
    defer {
        CVPixelBufferUnlockBaseAddress(confidence,.readOnly)
        CVPixelBufferUnlockBaseAddress(map,.readOnly)
    }
    guard let mem = CVPixelBufferGetBaseAddress(map), let cm = CVPixelBufferGetBaseAddress(confidence) else { return [] }
    let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map)
    let stride = CVPixelBufferGetBytesPerRow(map), confStride = CVPixelBufferGetBytesPerRow(confidence)
    let cam = frame.camera, view = simd_inverse(cam.transform), K = cam.intrinsics
    let sx = Float(w)/Float(cam.imageResolution.width), sy = Float(h)/Float(cam.imageResolution.height)
    var result = [GuideView]()
    func show(_ patch: PatchGuide) {
        var pixels = [CGPoint]()
        // Clip at the camera so a nearby plane stays visible as we pass it.
        var a = patch.corners.last!
        func distance(_ p: SIMD3<Float>) -> Float { -(view * SIMD4<Float>(p,1)).z - 0.12 }
        func screen(_ p: SIMD3<Float>) -> CGPoint { cam.projectPoint(p,orientation:.portrait,viewportSize:size) }
        for b in patch.corners {
            let da = distance(a), db = distance(b)
            if (da > 0) != (db > 0) { pixels.append(screen(a + (b-a) * (da/(da-db)))) }
            if db > 0 { pixels.append(screen(b)) }
            a = b
        }
        if pixels.count >= 3 { result.append(GuideView(patch:patch,points:pixels)) }
    }
    let planes = frame.anchors.compactMap { $0 as? ARPlaneAnchor }.filter { $0.alignment == .vertical }
    for plane in planes.sorted(by: { simd_length((view * $0.transform).columns.3) < simd_length((view * $1.transform).columns.3) }).prefix(14) {
        let boundary = plane.geometry.boundaryVertices
        guard boundary.count > 2 else { continue }
        func world(_ x: Float, _ z: Float) -> SIMD3<Float> {
            let p = plane.transform * SIMD4<Float>(x,0,z,1)
            return SIMD3<Float>(p.x,p.y,p.z)
        }
        show(PatchGuide(corners:boundary.map { world($0.x,$0.z) },type:"plane",depth:0))
        let minX = boundary.map { $0.x }.min()!, maxX = boundary.map { $0.x }.max()!
        let minZ = boundary.map { $0.z }.min()!, maxZ = boundary.map { $0.z }.max()!
        let nx = min(60,Int((maxX-minX)/0.07)), nz = min(50,Int((maxZ-minZ)/0.07))
        let camera = simd_inverse(plane.transform) * cam.transform.columns.3
        guard nx > 4, nz > 4, abs(camera.y) > 0.35 else { continue }
        let dx = (maxX-minX)/Float(nx), dz = (maxZ-minZ)/Float(nz)
        var labels = [Int](repeating:0,count:nx*nz), delta = [Float](repeating:0,count:nx*nz)
        for j in 0..<nz {
            for i in 0..<nx {
                let x = minX + (Float(i)+0.5)*dx, z = minZ + (Float(j)+0.5)*dz
                let q = view * SIMD4<Float>(world(x,z),1)
                let d = -q.z
                guard d > 0.3, d < 5, abs(camera.y)/d > 0.42 else { continue }
                let u = Int(sx*(K.columns.2.x + K.columns.0.x*q.x/d))
                let v = Int(sy*(K.columns.2.y - K.columns.1.y*q.y/d))
                guard u >= 0, v >= 0, u < w, v < h else { continue }
                let t = mem.load(fromByteOffset:v*stride+u*4,as:Float.self)
                guard t.isFinite, t > 0.2, t < 6 else { continue }
                let r = (t/d-1)*abs(camera.y), k = j*nx+i
                guard abs(r) > 0.095, r > -0.8 else { continue }
                delta[k] = r
                labels[k] = cm.load(fromByteOffset:v*confStride+u,as:UInt8.self) == 0 ? 3 : (r > 0.4 ? 1 : (r < 0 ? -1 : 2))
            }
        }
        for k in labels.indices where labels[k] != 0 {
            let type = labels[k]
            var queue = [k], n = 0, left = k%nx, right = left, low = k/nx, high = low, sum: Float = 0
            labels[k] = 0
            while n < queue.count {
                let l = queue[n], x = l%nx, y = l/nx
                n += 1; sum += delta[l]
                left = min(left,x); right = max(right,x); low = min(low,y); high = max(high,y)
                for a in [l-1,l+1,l-nx,l+nx] where a >= 0 && a < labels.count && abs(a%nx-x) <= 1 && labels[a] == type {
                    labels[a] = 0; queue.append(a)
                }
            }
            guard n >= 9, right-left >= 2, high-low >= 2, n*2 >= (right-left+1)*(high-low+1),
                  left > 0, right < nx-1, high-low < nz-1 else { continue }
            let x0 = minX+Float(left)*dx, x1 = minX+Float(right+1)*dx
            let z0 = minZ+Float(low)*dz, z1 = minZ+Float(high+1)*dz
            let kind = type == 1 ? "possible" : (type == 3 ? "weak" : "edge")
            let patch = PatchGuide(corners:[world(x0,z0),world(x1,z0),world(x1,z1),world(x0,z1)],type:kind,depth:sum/Float(n))
            if !locked.contains(where:{ simd_distance($0.center,patch.center) < 0.26 }) { show(patch) }
        }
    }
    for mark in locked where mark.type != "Ignore" { show(mark) }
    return result.sorted { $0.patch.type == "plane" && $1.patch.type != "plane" }
}

final class WallOverlay: UIView {
    var regions = [GuideView]() { didSet { setNeedsDisplay() } }
    func polygon(_ r: GuideView) -> UIBezierPath {
        let p = UIBezierPath(); p.move(to:r.points[0])
        for pt in r.points.dropFirst() { p.addLine(to:pt) }
        p.close()
        return p
    }
    override func draw(_ rect: CGRect) {
        for r in regions {
            let plane = r.patch.type == "plane"
            let color: UIColor
            switch r.patch.type {
            case "plane": color = .systemGreen
            case "possible": color = .systemOrange
            case "weak": color = .systemRed
            case "edge": color = .systemYellow
            default: color = .systemPurple
            }
            let p = polygon(r)
            (plane ? UIColor.systemBlue : color).withAlphaComponent(plane ? 0.09 : 0.22).setFill()
            p.fill(); color.setStroke(); p.lineWidth = plane ? 1.5 : 3; p.stroke()
        }
    }
}

final class Take {
    var marks = [PatchGuide]()
    let start: Double, mode: String, dir: URL, output: URL
    let depth: FileHandle, imu: FileHandle, poses: FileHandle
    let movie: AVAssetWriter, video: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor
    var w = 0, h = 0, count = 0, frames = 0, accel = 0, gyro = 0
    var lastDepth = -1.0, lastImage = -1.0, lastHUD = -1.0
    var motionBuffer = Data()
    var error: Error?
    let date = Date()
    init(_ first: ARFrame, mode: String) throws {
        self.mode = mode
        self.start = first.timestamp
        let folder = UUID().uuidString
        dir = documents.appendingPathComponent("Raw-" + folder, isDirectory: true)
        let stamp = DateFormatter()
        stamp.locale = Locale(identifier: "en_US_POSIX")
        stamp.dateFormat = "yyyyMMdd-HHmmss"
        output = documents.appendingPathComponent("Orbit-\(mode)-\(stamp.string(from: date))-\(folder.prefix(4)).orbit.zip")
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        func stream(_ root: URL, _ name: String, _ firstLine: String) throws -> FileHandle {
            let file = root.appendingPathComponent(name)
            try Data(firstLine.utf8).write(to: file)
            let f = try FileHandle(forWritingTo: file)
            try f.seekToEnd()
            return f
        }
        depth = try stream(dir, "depth.bin", "")
        imu = try stream(dir, "imu.csv", "seconds,sensor,x,y,z\n")
        let columns = (0..<16).map { "m\($0)" }.joined(separator: ",")
        poses = try stream(dir, "poses.csv", "seconds,video_index,depth_index,tracking,fx,fy,cx,cy,\(columns)\n")
        movie = try AVAssetWriter(outputURL: dir.appendingPathComponent("video.mp4"), fileType: .mp4)
        let image = first.capturedImage
        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: CVPixelBufferGetWidth(image),
            AVVideoHeightKey: CVPixelBufferGetHeight(image),
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_500_000, AVVideoMaxKeyFrameIntervalKey: 30]
        ]
        video = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        video.expectsMediaDataInRealTime = true
        video.transform = CGAffineTransform(rotationAngle: .pi / 2)
        adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: nil)
        guard movie.canAdd(video) else { throw issue("The camera video format is unavailable.") }
        movie.add(video)
        guard movie.startWriting() else { throw movie.error ?? issue("Cannot start video.") }
        movie.startSession(atSourceTime: .zero)
    }
    func motion(_ time: Double, _ type: String, _ x: Double, _ y: Double, _ z: Double) {
        guard time >= start, error == nil else { return }
        if type == "accel_g" { accel += 1 } else { gyro += 1 }
        motionBuffer.append(contentsOf: "\(time-start),\(type),\(x),\(y),\(z)\n".utf8)
        if motionBuffer.count >= 16384 {
            do { try imu.write(contentsOf: motionBuffer); motionBuffer.removeAll(keepingCapacity: true) }
            catch { self.error = error }
        }
    }
    func add(_ frame: ARFrame, good: Bool) throws {
        if let error = error { throw error }
        let time = frame.timestamp - start
        guard time >= 0 else { return }
        if movie.status == .failed { throw movie.error ?? issue("The video writer stopped.") }
        var imageIndex = -1, depthIndex = -1
        if time - lastImage >= 1.0/31, video.isReadyForMoreMediaData {
            guard adaptor.append(frame.capturedImage, withPresentationTime: CMTime(seconds: time, preferredTimescale: 60000)) else {
                throw movie.error ?? issue("Cannot record a video frame.")
            }
            imageIndex = frames; frames += 1; lastImage = time
        }
        if good, time-lastDepth >= 0.19, let scene = frame.sceneDepth, let confidence = scene.confidenceMap {
            try saveDepth(frame, time, scene.depthMap, confidence)
            depthIndex = count; count += 1; lastDepth = time
        }
        if imageIndex >= 0 || depthIndex >= 0 {
            let k = frame.camera.intrinsics, m = frame.camera.transform
            let pose = (0..<16).map { String(m[$0/4][$0%4]) }.joined(separator: ",")
            let row = "\(time),\(imageIndex),\(depthIndex),\(good ? 1 : 0),\(k[0][0]),\(k[1][1]),\(k[2][0]),\(k[2][1]),\(pose)\n"
            try poses.write(contentsOf: Data(row.utf8))
        }
    }
    private func saveDepth(_ frame: ARFrame, _ time: Double, _ d: CVPixelBuffer, _ c: CVPixelBuffer) throws {
        let img = frame.capturedImage
        let width = CVPixelBufferGetWidth(d), height = CVPixelBufferGetHeight(d)
        guard count == 0 || (width == w && height == h) else { throw issue("Depth size changed. Start a new scan.") }
        w = width; h = height
        guard CVPixelBufferGetWidth(c) == w, CVPixelBufferGetHeight(c) == h,
              CVPixelBufferGetPixelFormatType(d) == kCVPixelFormatType_DepthFloat32,
              CVPixelBufferGetPlaneCount(img) == 2 else { throw issue("Unsupported LiDAR pixel format.") }
        var locked = [CVPixelBuffer]()
        defer { for b in locked { CVPixelBufferUnlockBaseAddress(b, .readOnly) } }
        for b in [img, d, c] {
            guard CVPixelBufferLockBaseAddress(b, .readOnly) == kCVReturnSuccess else { throw issue("Camera buffer unavailable.") }
            locked.append(b)
        }
        guard let depthPtr = CVPixelBufferGetBaseAddress(d), let confidencePtr = CVPixelBufferGetBaseAddress(c),
              let y = CVPixelBufferGetBaseAddressOfPlane(img, 0), let uv = CVPixelBufferGetBaseAddressOfPlane(img, 1)
        else { throw issue("Camera channels unavailable.") }
        let ds = CVPixelBufferGetBytesPerRow(d), cs = CVPixelBufferGetBytesPerRow(c)
        let ys = CVPixelBufferGetBytesPerRowOfPlane(img, 0), uvs = CVPixelBufferGetBytesPerRowOfPlane(img, 1)
        let iw = CVPixelBufferGetWidth(img), ih = CVPixelBufferGetHeight(img)
        let sx = Float(w)/Float(iw), sy = Float(h)/Float(ih), k = frame.camera.intrinsics, m = frame.camera.transform
        var block = Data(capacity: 88+6*w*h)
        block.le(time.bitPattern)
        for j in 0..<4 { for i in 0..<4 { block.f32(m[j][i]) } }
        for value in [k[0][0]*sx, k[1][1]*sy, k[2][0]*sx, k[2][1]*sy] { block.f32(value) }
        var pixels = Data(count: w*h*6)
        pixels.withUnsafeMutableBytes { (buffer: UnsafeMutableRawBufferPointer) in
            let p = buffer.bindMemory(to: UInt8.self)
            for v in 0..<h {
                let py = (2*v+1)*ih/(2*h)
                let row = depthPtr.advanced(by: v*ds).assumingMemoryBound(to: Float.self)
                let mask = confidencePtr.advanced(by: v*cs).assumingMemoryBound(to: UInt8.self)
                let luma = y.advanced(by: py*ys).assumingMemoryBound(to: UInt8.self)
                let chroma = uv.advanced(by: (py/2)*uvs).assumingMemoryBound(to: UInt8.self)
                for u in 0..<w {
                    let z = row[u], i = (v*w+u)*6
                    if !z.isFinite || z <= 0 || z > 20 { continue }
                    let mm = Int((z*1000).rounded())
                    p[i] = UInt8(mm & 255); p[i+1] = UInt8(mm >> 8); p[i+2] = mask[u]
                    let px = (2*u+1)*iw/(2*w), a = Int(luma[px])
                    let cb = Int(chroma[px & ~1])-128, cr = Int(chroma[(px & ~1)+1])-128
                    p[i+3] = UInt8(clamping: a + ((359*cr) >> 8))
                    p[i+4] = UInt8(clamping: a - ((88*cb + 183*cr) >> 8))
                    p[i+5] = UInt8(clamping: a + ((454*cb) >> 8))
                }
            }
        }
        block.append(pixels)
        try depth.write(contentsOf: block)
    }
    func finish(_ done: @escaping (Result<URL, Error>) -> Void) {
        do {
            try imu.write(contentsOf: motionBuffer)
            try imu.close(); try poses.close(); try depth.close()
            guard count > 0, frames > 0, gyro > 0, accel > 0 else {
                throw issue("Insufficient LiDAR, video or IMU data. Allow Motion & Fitness and Camera access, then scan for longer.")
            }
            video.markAsFinished()
            movie.finishWriting { [self] in
                do {
                    guard movie.status == .completed else { throw movie.error ?? issue("Video not completed.") }
                    let info: [String: Any] = [
                        "format":"OrbitCapture", "version":1, "mode":mode, "created":ISO8601DateFormatter().string(from: date),
                        "surfaceHints":marks.map { $0.json }, "width":w, "height":h, "records":count, "videoFrames":frames, "seconds":lastImage,
                        "accelerometer":accel, "gyroscope":gyro, "timeBase":"seconds since first ARFrame, system uptime",
                        "coordinates":"ARKit gravity Y-up, camera looks down -Z, metres, local",
                        "record":"LE float64 seconds, 16 float32 camera-to-world column major, 4 float32 depth fx fy cx cy. Pixels row-major uint16 mm, uint8 confidence, RGB8.",
                        "imu":"device axes, acceleration in g, gyro radians/s", "poseIntrinsics":"native video pixels before display rotation"
                    ]
                    try JSONSerialization.data(withJSONObject: info, options: [.prettyPrinted,.sortedKeys]).write(to: dir.appendingPathComponent("manifest.json"))
                    try ScanArchive.pack(dir, output)
                    try? fm.removeItem(at: dir)
                    done(.success(output))
                } catch { done(.failure(error)) }
            }
        } catch { movie.cancelWriting(); done(.failure(error)) }
    }
}

final class Recorder: NSObject, ARSessionDelegate {
    let queue = DispatchQueue(label: "Orbit.capture", qos: .userInitiated)
    private let motion = CMMotionManager()
    private let sensors = OperationQueue()
    private var current: Take?
    private var pending: String?
    private var saving = false
    var size = CGSize.zero
    var guide = true
    var render: (([GuideView]) -> Void)?
    var lastGuide = -1.0
    func mark(_ patch: PatchGuide, as action: String) {
        queue.async { [weak self] in
            guard let self = self, let take = self.current else { return }
            take.marks.removeAll { simd_distance($0.center,patch.center) < 0.26 }
            guard action != "Unlock" else { return }
            guard take.marks.count < 32 else { return self.report("record","32 marks saved. Edit more in Orbit.") }
            take.marks.append(PatchGuide(corners:patch.corners,type:action,depth:patch.depth))
        }
    }
    private var previewText = ""
    var update: ((String, String, URL?) -> Void)?
    func report(_ state: String, _ text: String, _ url: URL? = nil) {
        DispatchQueue.main.async { [weak self] in self?.update?(state,text,url) }
    }
    func start(_ mode: String) {
        queue.async { [self] in
            guard !saving, current == nil, pending == nil else { return }
            guard motion.isAccelerometerAvailable && motion.isGyroAvailable else { return report("idle", "Gyroscope and accelerometer required.") }
            guard freeBytes() > 900_000_000 else { return report("idle", "Free at least 900 MB before recording.") }
            pending = mode
            report("record","Move slowly to start tracking. Hold upright.")
        }
    }
    private func startMotion() {
        sensors.maxConcurrentOperationCount = 1
        motion.accelerometerUpdateInterval = 0.01
        motion.gyroUpdateInterval = 0.01
        motion.startAccelerometerUpdates(to: sensors) { [weak self] sample, _ in
            guard let a = sample else { return }
            let v = a.acceleration, t = a.timestamp
            self?.queue.async { [weak self] in self?.current?.motion(t, "accel_g", v.x,v.y,v.z) }
        }
        motion.startGyroUpdates(to: sensors) { [weak self] sample, _ in
            guard let g = sample else { return }
            let v = g.rotationRate, t = g.timestamp
            self?.queue.async { [weak self] in self?.current?.motion(t, "gyro_rad_s", v.x,v.y,v.z) }
        }
    }
    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard !saving else { return }
        let good: Bool
        if case .normal = frame.camera.trackingState { good = true } else { good = false }
        do {
            if let mode = pending, good, frame.sceneDepth?.confidenceMap != nil {
                pending = nil
                current = try Take(frame, mode: mode)
                startMotion()
            }
            guard let take = current else {
                if pending == nil {
                    let text = good && frame.sceneDepth != nil ? "LiDAR ready  ·  Hold upright and move slowly" : "Finding surfaces  ·  Move slowly in good light"
                    if text != previewText { previewText = text; report("idle",text) }
                }
                return
            }
            try take.add(frame, good: good)
            if guide && take.mode == "room" && frame.timestamp - lastGuide >= 0.14 {
                lastGuide = frame.timestamp
                let snapshot = good ? liveWalls(frame,size,take.marks) : []
                DispatchQueue.main.async { [weak self] in self?.render?(snapshot) }
            }
            let elapsed = frame.timestamp - take.start
            if elapsed - take.lastHUD >= 0.5 {
                take.lastHUD = elapsed
                let info = good ? "\(Int(elapsed)) s  ·  \(take.count) depth frames  ·  \(take.accel + take.gyro) IMU samples" : "Tracking limited  ·  Return to the last view"
                report("record", info)
                if elapsed >= 120 || freeBytes() < 530_000_000 { finish("Clip limit reached") }
            }
        } catch { finish(error.localizedDescription) }
    }
    func stop() { queue.async { [weak self] in self?.finish("") } }
    private func finish(_ reason: String) {
        guard !saving else { return }
        pending = nil
        motion.stopAccelerometerUpdates(); motion.stopGyroUpdates()
        guard let take = current else { return report("idle", reason.isEmpty ? "No frames recorded yet." : reason) }
        current = nil
        saving = true
        report("saving","Saving video, depth and motion…")
        take.finish { [weak self] result in
            self?.queue.async { [weak self] in
                guard let self = self else { return }
                self.saving = false
                switch result {
                case .success(let url):
                    let note = reason.isEmpty ? "Saved to Files" : "Partial scan · " + reason
                    self.report("done",note+"  ·  Share the ZIP as a document",url)
                case .failure(let e):
                    self.report("idle",e.localizedDescription+" Raw files remain in Files.")
                }
            }
        }
    }
    func sessionWasInterrupted(_ session: ARSession) { queue.async { [weak self] in self?.finish("Capture interrupted") } }
    func session(_ session: ARSession, didFailWithError error: Error) {
        queue.async { [weak self] in self?.finish(error.localizedDescription) }
    }
}

final class CaptureController: UIViewController {
    private let overlay = WallOverlay(frame:.zero)
    private let guideButton = UIButton(type:.system)
    private var showing = true
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        overlay.frame = camera.bounds
        let size = overlay.bounds.size
        recorder.queue.async { [recorder] in recorder.size = size }
    }
    @objc private func toggleGuide() {
        showing.toggle()
        guideButton.setTitle(showing ? "Edges on" : "Edges off",for:.normal)
        overlay.regions = []
        let on = showing
        recorder.queue.async { [recorder] in recorder.guide = on }
    }
    @objc private func chooseRegion(_ gesture: UITapGestureRecognizer) {
        let point = gesture.location(in:overlay)
        guard recording, showing, let hit = overlay.regions.reversed().first(where:{
            $0.patch.type != "plane" && overlay.polygon($0).contains(point)
        }) else { return }
        let message = "Check the outline before locking. Review exact dimensions in Orbit after processing."
        let menu = UIAlertController(title:"Wall detail",message:message,preferredStyle:.actionSheet)
        for action in ["Opening","Recess","Projection","Object","Ignore","Unlock"] {
            let title = ["Ignore","Unlock"].contains(action) ? action : "Create " + action
            menu.addAction(UIAlertAction(title:title,style:.default) { [weak self] _ in
                self?.recorder.mark(hit.patch,as:action)
            })
        }
        menu.addAction(UIAlertAction(title:"Cancel",style:.cancel))
        menu.popoverPresentationController?.sourceView = overlay
        menu.popoverPresentationController?.sourceRect = CGRect(origin:point,size:CGSize(width:1,height:1))
        present(menu,animated:true)
    }
    private let camera = ARSCNView(frame: .zero)
    private let recorder = Recorder()
    private let modes = UISegmentedControl(items: ["Room", "Outside"])
    private let status = UILabel()
    private let capture = UIButton(type: .system)
    private let share = UIButton(type: .system)
    private var last: URL?
    private var recording = false
    private var paused = true
    private var background: UIBackgroundTaskIdentifier = .invalid
    private let mint = UIColor(red: 0.45, green: 0.92, blue: 0.76, alpha: 1)
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        camera.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(camera)
        overlay.backgroundColor = .clear; overlay.isOpaque = false; overlay.contentMode = .redraw
        overlay.addGestureRecognizer(UITapGestureRecognizer(target:self,action:#selector(chooseRegion(_:))))
        view.addSubview(overlay)
        recorder.render = { [weak self] snapshot in
            guard let self = self, self.recording, self.showing else { return }
            self.overlay.regions = snapshot
        }
        guideButton.configuration = .filled()
        guideButton.tintColor = UIColor(white:0.1,alpha:0.8)
        guideButton.setTitle("Edges on",for:.normal)
        guideButton.addTarget(self,action:#selector(toggleGuide),for:.touchUpInside)
        guideButton.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(guideButton)
        camera.session.delegateQueue = recorder.queue
        camera.session.delegate = recorder
        let title = UILabel()
        title.font = .systemFont(ofSize: 21, weight: .bold)
        title.text = "   Orbit   /   Capture   "
        title.textColor = mint
        title.backgroundColor = UIColor.black.withAlphaComponent(0.68)
        title.layer.cornerRadius = 13; title.clipsToBounds = true
        title.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(title)
        status.numberOfLines = 0; status.textAlignment = .center
        status.font = .monospacedDigitSystemFont(ofSize: 15, weight: .medium)
        status.textColor = .white
        status.text = "Checking LiDAR…"
        modes.selectedSegmentIndex = 0
        modes.selectedSegmentTintColor = mint
        modes.setTitleTextAttributes([.foregroundColor: UIColor.black], for: .selected)
        capture.configuration = .filled()
        share.configuration = .tinted()
        capture.tintColor = mint; share.tintColor = mint
        capture.configuration?.baseForegroundColor = .black
        capture.setTitle("Start scan", for: .normal)
        share.setTitle("Share last scan", for: .normal)
        capture.addTarget(self, action: #selector(toggle), for: .touchUpInside)
        share.addTarget(self, action: #selector(send), for: .touchUpInside)
        capture.isEnabled = false
        let panel = UIStackView(arrangedSubviews: [modes, status, capture, share])
        panel.axis = .vertical; panel.spacing = 14
        panel.isLayoutMarginsRelativeArrangement = true
        panel.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 18, leading: 16, bottom: 14, trailing: 16)
        panel.backgroundColor = UIColor(red: 0.04, green: 0.09, blue: 0.11, alpha: 0.94)
        panel.layer.cornerRadius = 22
        panel.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(panel)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            camera.leadingAnchor.constraint(equalTo: view.leadingAnchor), camera.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            camera.topAnchor.constraint(equalTo: view.topAnchor), camera.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            title.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16), title.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            guideButton.trailingAnchor.constraint(equalTo:safe.trailingAnchor,constant:-16),
            guideButton.centerYAnchor.constraint(equalTo:title.centerYAnchor),
            guideButton.heightAnchor.constraint(equalToConstant:44),
            title.heightAnchor.constraint(equalToConstant: 44), panel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 14),
            panel.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -14), panel.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -8),
            capture.heightAnchor.constraint(equalToConstant: 54), share.heightAnchor.constraint(equalToConstant: 42)
        ])
        let files = (try? fm.contentsOfDirectory(at: documents, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        last = files.filter { $0.lastPathComponent.hasSuffix(".orbit.zip") }.max {
            ((try? $0.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate) ?? .distantPast) <
            ((try? $1.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate) ?? .distantPast)
        }
        share.isHidden = last == nil
        recorder.update = { [weak self] state, text, file in
            guard let self = self else { return }
            self.recording = state == "record"
            if let file = file { self.last = file }
            if !self.recording { self.overlay.regions = [] }
            self.guideButton.isHidden = self.recording && self.modes.selectedSegmentIndex != 0
            let hint = self.recording && self.showing && !self.guideButton.isHidden ? "\nTap an outline to mark a wall detail" : ""
            self.status.text = text + hint
            self.capture.setTitle(self.recording ? "Stop and save" : state == "saving" ? "Saving…" : "Start scan", for: .normal)
            self.capture.tintColor = self.recording ? .systemOrange : self.mint
            self.capture.isEnabled = state != "saving" && !self.paused
            self.modes.isEnabled = !self.recording && state != "saving"
            self.share.isHidden = !self.modes.isEnabled || self.last == nil
            UIApplication.shared.isIdleTimerDisabled = !self.modes.isEnabled
            if self.background != .invalid && self.modes.isEnabled {
                UIApplication.shared.endBackgroundTask(self.background); self.background = .invalid
            }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(pauseSession), name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(resumeSession), name: UIApplication.willEnterForegroundNotification, object: nil)
        resumeSession()
    }
    @objc private func resumeSession() {
        guard paused else { return }
        guard ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) else {
            status.text = "This iPhone needs a rear LiDAR scanner."; return
        }
        if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .video) { [weak self] _ in DispatchQueue.main.async { self?.resumeSession() } }
            return
        }
        guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
            status.text = "Allow Camera access for Orbit Capture in Settings."; return
        }
        let config = ARWorldTrackingConfiguration()
        config.frameSemantics = [.sceneDepth]
        config.planeDetection = [.vertical, .horizontal]
        config.worldAlignment = .gravity
        if let format = ARWorldTrackingConfiguration.supportedVideoFormats.first(where: {
            $0.framesPerSecond == 30 && $0.imageResolution.width == 1920
        }) { config.videoFormat = format }
        paused = false
        camera.session.run(config, options: [.resetTracking, .removeExistingAnchors])
        capture.isEnabled = true
    }
    @objc private func pauseSession() {
        paused = true; camera.session.pause()
        if !modes.isEnabled {
            background = UIApplication.shared.beginBackgroundTask { [weak self] in
                if let self = self, self.background != .invalid {
                    UIApplication.shared.endBackgroundTask(self.background); self.background = .invalid
                }
            }
            if recording { recorder.stop() }
        }
    }
    @objc private func toggle() {
        capture.isEnabled = false
        if recording { recorder.stop() }
        else { recorder.start(modes.selectedSegmentIndex == 0 ? "room" : "outside") }
    }
    @objc private func send() {
        guard let url = last else { return }
        let vc = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        vc.popoverPresentationController?.sourceView = share
        present(vc, animated: true)
    }
}
@main
final class OrbitApp: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = CaptureController()
        window?.makeKeyAndVisible()
        return true
    }
}
