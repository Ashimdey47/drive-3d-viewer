import UIKit
import ARKit
import AVFoundation
import CoreMotion
import zlib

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

final class Take {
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
                        "width":w, "height":h, "records":count, "videoFrames":frames, "seconds":lastImage,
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
            self.status.text = text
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
