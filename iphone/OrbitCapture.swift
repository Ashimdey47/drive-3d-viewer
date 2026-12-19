import UIKit
import SceneKit
import Metal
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

// Each stored entry is streamed. Small surveys are regular ZIP32 files.
// When a size or offset reaches the 32-bit sentinel, include the ZIP64 value.
enum ScanArchive {
    static func pack(_ dir: URL, _ dest: URL) throws {
        let tmp = dir.appendingPathComponent("building.tmp")
        try Data().write(to: tmp)
        let out = try FileHandle(forWritingTo: tmp)
        defer { try? out.close() }
        var central = Data()
        var names = ["manifest.json", "depth.bin", "imu.csv", "poses.csv", "video.mp4"]
        if fm.fileExists(atPath: dir.appendingPathComponent("surfaces.ply").path) { names.append("surfaces.ply") }
        let limit = UInt64(UInt32.max)
        var wide = false
        for name in names {
            let src = try FileHandle(forReadingFrom: dir.appendingPathComponent(name))
            defer { try? src.close() }
            let start = try out.offset(), size = try src.seekToEnd()
            guard size > 0 else { throw issue("A survey stream is empty.") }
            try src.seek(toOffset: 0)
            if size >= limit || start >= limit { wide = true }
            func header(_ crc: UInt32, _ index: Bool) -> Data {
                var h = Data(), ext = Data()
                if size >= limit { ext.le(size); ext.le(size) }
                if index && start >= limit { ext.le(start) }
                let version: UInt16 = ext.isEmpty ? 20 : 45
                h.le(index ? UInt32(0x02014b50) : UInt32(0x04034b50))
                if index { h.le(version) }
                for v: UInt16 in [version, 0, 0, 0, 33] { h.le(v) }
                h.le(crc); h.le(UInt32(clamping:size)); h.le(UInt32(clamping:size))
                h.le(UInt16(name.utf8.count)); h.le(UInt16(ext.isEmpty ? 0 : 4 + ext.count))
                if index {
                    h.le(UInt16(0)); h.le(UInt16(0)); h.le(UInt16(0))
                    h.le(UInt32(0)); h.le(UInt32(clamping:start))
                }
                h.append(contentsOf: name.utf8)
                if !ext.isEmpty { h.le(UInt16(1)); h.le(UInt16(ext.count)); h.append(ext) }
                return h
            }
            try out.write(contentsOf: header(0,false))
            var crc: uLong = 0
            while let chunk = try src.read(upToCount: 1024 * 1024), !chunk.isEmpty {
                crc = chunk.withUnsafeBytes { buf in
                    crc32(crc, buf.bindMemory(to: Bytef.self).baseAddress, uInt(chunk.count))
                }
                try out.write(contentsOf: chunk)
            }
            let end = try out.offset()
            try out.seek(toOffset: start)
            try out.write(contentsOf: header(UInt32(crc),false))
            try out.seek(toOffset: end)
            central.append(header(UInt32(crc),true))
        }
        let at = try out.offset()
        try out.write(contentsOf: central)
        var tail = Data()
        if wide || at >= limit {
            tail.le(UInt32(0x06064b50)); tail.le(UInt64(44))
            tail.le(UInt16(45)); tail.le(UInt16(45)); tail.le(UInt64(0))
            tail.le(UInt64(names.count)); tail.le(UInt64(names.count))
            tail.le(UInt64(central.count)); tail.le(at)
            tail.le(UInt32(0x07064b50)); tail.le(UInt32(0))
            tail.le(at + UInt64(central.count)); tail.le(UInt32(1))
        }
        tail.le(UInt32(0x06054b50)); tail.le(UInt32(0))
        tail.le(UInt16(names.count)); tail.le(UInt16(names.count))
        tail.le(UInt32(central.count)); tail.le(UInt32(clamping:at)); tail.le(UInt16(0))
        try out.write(contentsOf: tail)
        try out.synchronize()
        try out.close()
        try fm.moveItem(at: tmp, to: dest)
    }
}

private typealias XY = SIMD2<Float>
private typealias XYZ = SIMD3<Float>
private func along(_ n: XY) -> XY { XY(-n.y,n.x) }
private func ground(_ p: XYZ) -> XY { XY(p.x,p.z) }
private func surveyPoint(_ p: XY,_ y: Float) -> XYZ { XYZ(p.x,y,p.y) }
private func xyz(_ v: SIMD4<Float>) -> XYZ { XYZ(v.x,v.y,v.z) }
private func lerp(_ a: Float,_ b: Float,_ w: Float) -> Float { a+(b-a)*w }

private struct SurveyPlane {
    var id = UUID()
    var anchor: UUID?
    var kind: String
    var normal: XY
    var offset, lo, hi, bottom, top: Float
    var hits = 1
    var last = 0.0
    var visits = 1
    var wall: Bool { kind == "Wall" }
    var span: Float { hi-lo }
    var axis: XY { along(normal) }
    var centre: XY { normal * offset + axis * ((lo+hi)*0.5) }
    var ends: [XY] { [normal*offset+axis*lo,normal*offset+axis*hi] }
    var quad: [XYZ] {
        let e = ends
        if wall { return [surveyPoint(e[0],bottom),surveyPoint(e[1],bottom),surveyPoint(e[1],top),surveyPoint(e[0],top)] }
        let dz = normal * bottom
        return [surveyPoint(e[0]-dz,top),surveyPoint(e[1]-dz,top),surveyPoint(e[1]+dz,top),surveyPoint(e[0]+dz,top)]
    }
    var json: [String:Any] {
        ["kind":kind,"hits":hits,"visits":visits,"fixed":false,
         "corners":quad.map { [Double(($0.x*1000).rounded())/1000,Double((-$0.z*1000).rounded())/1000,Double(($0.y*1000).rounded())/1000] }]
    }
    func match(_ other: SurveyPlane) -> Float? {
        guard wall == other.wall else { return nil }
        let same = anchor != nil && anchor == other.anchor
        if !wall {
            if (kind == "Floor" || kind == "Ceiling" || other.kind == "Floor" || other.kind == "Ceiling") && kind != other.kind { return nil }
            let d = simd_distance(centre,other.centre)
            guard abs(top-other.top) < 0.095 && (same || d < max(0.21,min(0.65,(span+other.span)*0.28))) else { return nil }
            return same ? -1 : d
        }
        let tolerance: Float = same ? 0.18 : 0.085
        let cosine = abs(simd_dot(normal,other.normal))
        let d = min(abs(simd_dot(other.centre,normal)-offset),abs(simd_dot(centre,other.normal)-other.offset))
        let du = abs(simd_dot(other.centre-centre,axis))-(other.span+span)/2
        guard cosine > (same ? 0.96 : 0.989), d < tolerance, du < 0.28,
              min(top,other.top)-max(bottom,other.bottom) > 0.1 else { return nil }
        return (same ? -1 : 0)+d+(1-cosine)+max(0,du)
    }
    mutating func fuse(_ q: SurveyPlane,_ time: Double) {
        let back = time-last > 1.5
        if back { visits += 1 }
        hits += 1; last = time
        let gain: Float = back ? 0.27 : max(0.085,1/Float(hits))
        if wall {
            let old = ends
            let target = simd_dot(normal,q.normal) >= 0 ? q.normal : -q.normal
            let next = simd_normalize(normal*(1-gain)+target*gain)
            let t = along(next)
            let u = old.map { simd_dot($0,t) }, v = q.ends.map { simd_dot($0,t) }
            let distance = simd_dot(q.centre,next)
            offset = lerp(simd_dot(centre,next),distance,gain)
            normal = next
            lo = lerp(u[0],min(u[0],v.min()!),0.38)
            hi = lerp(u[1],max(u[1],v.max()!),0.38)
            bottom = lerp(bottom,min(bottom,q.bottom),0.32)
            top = lerp(top,max(top,q.top),0.32)
        } else {
            let c = centre*(1-gain)+q.centre*gain
            let reach = lerp(span,q.span,gain)*0.5
            let midpoint = simd_dot(c,axis)
            offset = simd_dot(c,normal); lo = midpoint-reach; hi = midpoint+reach
            top = lerp(top,q.top,gain); bottom = lerp(bottom,q.bottom,gain)
            if q.anchor != nil { kind = q.kind }
        }
        if let a = q.anchor { anchor = a }
    }
}


// After an interruption, do not splice a new coordinate system into an
// existing survey. Compare the current returns to the last measured patch.
private struct Overlap {
    let inverse: simd_float4x4
    var ranges = [Float](repeating:0,count:64*48)
    init(_ frame: ARFrame,_ samples:[XYZ]) {
        inverse = simd_inverse(frame.camera.transform)
        for p in samples {
            if let (i,d) = cell(p) { ranges[i] = d }
        }
    }
    func cell(_ p: XYZ) -> (Int,Float)? {
        let q = inverse * SIMD4<Float>(p,1)
        guard q.z < -0.2 else { return nil }
        let x = Int(32-40*q.x/q.z), y = Int(24-40*q.y/q.z)
        guard x>=0, x<64, y>=0, y<48 else { return nil }
        return (y*64+x,-q.z)
    }
    func matches(_ samples:[XYZ]) -> Bool {
        var seen = 0, good = 0
        for p in samples {
            guard let (i,d) = cell(p), ranges[i] > 0 else { continue }
            seen += 1
            if abs(ranges[i]-d) < 0.05+d*0.018 { good += 1 }
        }
        return good >= 75 && good*5 >= seen*3
    }
}
private struct MapSnapshot {
    var planes = [SurveyPlane]()
}
private final class RoomMap {
    var planes = [SurveyPlane]()
    var floor: Float?
    private var latest = [UUID:SurveyPlane]()
    func edit(_ id: UUID, _ action: String, at time: Double) -> Bool {
        guard let i = planes.firstIndex(where:{ $0.id == id }) else { return false }
        switch action {
        case "Refit from this view":
            guard var q = latest[id], time-q.last < 1.2 else { return false }
            do {
                q.id = id; q.hits = 3; q.visits = planes[i].visits
                planes[i] = q
            }
        default: return false
        }
        return true
    }
    func accept(_ plane: SurveyPlane, _ time: Double) {
        var p = plane
        p.last = time
        var best: Int?, distance = Float.infinity
        for i in planes.indices {
            guard let score = planes[i].match(p), score < distance else { continue }
            best = i; distance = score
        }
        if let i = best {
            if planes[i].last == time { return }
            latest[planes[i].id] = p
            planes[i].fuse(p,time)
        } else if planes.count < 384 {
            latest[p.id] = p; planes.append(p)
        }
    }
    func analyse(_ frame: ARFrame) -> MapSnapshot {
        let time = frame.timestamp, cam = frame.camera
        let inverse = simd_inverse(cam.transform)
        let eye = xyz(cam.transform.columns.3)
        planes.removeAll { $0.hits < 3 && time-$0.last > 2.5 }
        if latest.count > 424 { latest = latest.filter { item in planes.contains { $0.id == item.key } } }
        let anchors = frame.anchors.compactMap { $0 as? ARPlaneAnchor }
        for a in anchors where a.alignment == .horizontal && a.classification == .floor {
            let h = a.transform.columns.3.y
            floor = floor.map { abs($0-h)<0.15 ? lerp($0,h,0.17) : min($0,h) } ?? h
        }
        let samples = returns(frame)
        for a in anchors {
            let t = a.transform
            let points = a.geometry.boundaryVertices.map { xyz(t * SIMD4<Float>($0,1)) }
            guard points.count >= 3 else { continue }
            // An AR anchor can remain in the session while behind the user.
            // Only fuse an observation that is actually in view.
            func visible(_ p: XYZ) -> Bool {
                let q = inverse * SIMD4<Float>(p,1)
                return q.z < -0.24 && q.z > -5.2 && abs(q.x) < -q.z*0.8 && abs(q.y) < -q.z*0.63
            }
            let center = xyz(t * SIMD4<Float>(a.center,1))
            if !visible(center) && !points.contains(where:visible) && !points.indices.contains(where:{visible((points[$0]+points[($0+1)%points.count])/2)}) { continue }
            let vertical = a.alignment == .vertical
            var normal = ground(xyz(vertical ? t.columns.1 : t.columns.2))
            if simd_length(normal) < 0.5 { continue }
            normal = simd_normalize(normal)
            let alongs = points.map { simd_dot(ground($0),along(normal)) }
            let across = points.map { simd_dot(ground($0),normal) }
            let l = alongs.min()!, r = alongs.max()!, lo = across.min()!, hi = across.max()!
            if r-l < 0.18 { continue }
            if vertical {
                let heights = points.map { $0.y }
                let y0 = heights.min()!, y1 = heights.max()!
                guard y1-y0 > 0.38, r-l > 0.35 else { continue }
                var d = (lo+hi)/2
                let axis = along(normal)
                var support = [XY]()
                for p in samples where p.y > y0 && p.y < y1 {
                    let q = ground(p), u = simd_dot(q,axis)
                    if u > l && u < r && abs(simd_dot(q,normal)-d) < 0.065 { support.append(q) }
                }
                guard support.count >= 10 else { continue }
                let avg = support.reduce(XY.zero,+)/Float(support.count)
                var uu: Float = 0, uv: Float = 0
                for p in support {
                    let u = simd_dot(p-avg,axis)
                    uu += u*u; uv += u*simd_dot(p-avg,normal)
                }
                if uu > Float(support.count)*0.04 {
                    let slope = min(0.055,max(-0.055,uv/uu))
                    normal = simd_normalize(normal-axis*slope)
                }
                d = simd_dot(normal,avg)
                let projections = points.map { simd_dot(ground($0),along(normal)) }
                let wall = SurveyPlane(anchor:a.identifier,kind:"Wall",normal:normal,offset:d,lo:projections.min()!,hi:projections.max()!,bottom:y0,top:y1)
                accept(wall,time)
            } else {
                let kind: String
                if a.classification == .floor { kind = "Floor" }
                else if a.classification == .ceiling { kind = "Ceiling" }
                else { continue }
                guard hi-lo > 0.15 else { continue }
                accept(SurveyPlane(anchor:a.identifier,kind:kind,normal:normal,offset:(lo+hi)/2,lo:l,hi:r,bottom:(hi-lo)/2,top:center.y),time)
            }
        }
        return MapSnapshot(planes:planes.filter { $0.hits >= 3 })
    }
    func returns(_ frame: ARFrame) -> [XYZ] {
        guard let depth = frame.sceneDepth, let conf = depth.confidenceMap else { return [] }
        let map = depth.depthMap
        guard CVPixelBufferLockBaseAddress(map,.readOnly) == kCVReturnSuccess else { return [] }
        defer { CVPixelBufferUnlockBaseAddress(map,.readOnly) }
        guard CVPixelBufferLockBaseAddress(conf,.readOnly) == kCVReturnSuccess else { return [] }
        defer { CVPixelBufferUnlockBaseAddress(conf,.readOnly) }
        guard let mem = CVPixelBufferGetBaseAddress(map), let cm = CVPixelBufferGetBaseAddress(conf) else { return [] }
        let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map)
        let ds = CVPixelBufferGetBytesPerRow(map), cs = CVPixelBufferGetBytesPerRow(conf)
        let cam = frame.camera, k = cam.intrinsics
        let sx = Float(cam.imageResolution.width)/Float(w), sy = Float(cam.imageResolution.height)/Float(h)
        var out = [XYZ](); out.reserveCapacity(3200)
        for v in stride(from:1,to:h,by:4) {
            for u in stride(from:1,to:w,by:4) {
                let d = mem.load(fromByteOffset:v*ds+4*u,as:Float.self)
                if !d.isFinite || d < 0.22 || d > 5 || cm.load(fromByteOffset:v*cs+u,as:UInt8.self) < 1 { continue }
                let x = ((Float(u)+0.5)*sx-k[2][0])*d/k[0][0]
                let y = (k[2][1]-(Float(v)+0.5)*sy)*d/k[1][1]
                out.append(xyz(cam.transform * SIMD4<Float>(x,y,-d,1)))
            }
        }
        return out
    }
}


// Draw the triangles ARKit actually observed. No classification, object
// extents, extrusion or frozen boxes. SceneKit owns copies of the buffers.
private final class MeshGuide: NSObject, ARSCNViewDelegate {
    let ink = SCNMaterial()
    let occluder = SCNMaterial()
    var visible = false {
        didSet {
            ink.colorBufferWriteMask = visible ? .all : []
            occluder.writesToDepthBuffer = visible
        }
    }
    override init() {
        super.init()
        for m in [ink,occluder] {
            m.isDoubleSided = true
            m.lightingModel = .constant
            m.colorBufferWriteMask = []
            m.writesToDepthBuffer = false
        }
        ink.diffuse.contents = UIColor(red:0.23,green:1,blue:0.82,alpha:0.52)
        ink.fillMode = .lines
        ink.readsFromDepthBuffer = true
    }
    func renderer(_ renderer: SCNSceneRenderer, nodeFor anchor: ARAnchor) -> SCNNode? {
        guard let a = anchor as? ARMeshAnchor else { return nil }
        let node = SCNNode()
        node.renderingOrder = -20
        let lines = SCNNode()
        lines.renderingOrder = -10
        node.addChildNode(lines)
        refresh(node,a)
        return node
    }
    func renderer(_ renderer: SCNSceneRenderer, didUpdate node: SCNNode, for anchor: ARAnchor) {
        if let a = anchor as? ARMeshAnchor { refresh(node,a) }
    }
    private func refresh(_ node: SCNNode,_ anchor: ARMeshAnchor) {
        let g = anchor.geometry, v = g.vertices, f = g.faces
        guard let lines = node.childNodes.first else { return }
        guard v.count > 0, f.count > 0, f.indexCountPerPrimitive == 3 else {
            lines.geometry = nil; node.geometry = nil; return
        }
        let points = Data(bytes:v.buffer.contents().advanced(by:v.offset),count:(v.count-1)*v.stride+12)
        let source = SCNGeometrySource(data:points,semantic:.vertex,vectorCount:v.count,usesFloatComponents:true,componentsPerVector:3,bytesPerComponent:4,dataOffset:0,dataStride:v.stride)
        let indices = Data(bytes:f.buffer.contents(),count:f.count*3*f.bytesPerIndex)
        let elem = SCNGeometryElement(data:indices,primitiveType:.triangles,primitiveCount:f.count,bytesPerIndex:f.bytesPerIndex)
        let surface = SCNGeometry(sources:[source],elements:[elem])
        surface.materials = [occluder]
        let grid = SCNGeometry(sources:[source],elements:[elem])
        grid.materials = [ink]
        node.geometry = surface
        lines.geometry = grid
    }
}

// Snapshot the final ARKit mesh in the same metre, Z-up frame as Orbit.
// No generated backs or floor-to-table faces. Stream one anchor at a time.
private func writeSurfaces(_ list: [ARMeshAnchor],_ dir: URL) throws -> Int {
    let patches = list.filter {
        let f = $0.geometry.faces
        return $0.geometry.vertices.count > 0 && f.count > 0 && f.indexCountPerPrimitive == 3 && [2,4].contains(f.bytesPerIndex)
    }
    let vertices = patches.reduce(0) { $0 + $1.geometry.vertices.count }
    let faces = patches.reduce(0) { $0 + $1.geometry.faces.count }
    guard vertices > 0, vertices < Int(Int32.max), faces > 0 else { return 0 }
    let header = "ply\nformat binary_little_endian 1.0\ncomment Orbit surfaces Z up metres\nelement vertex \(vertices)\nproperty float x\nproperty float y\nproperty float z\nelement face \(faces)\nproperty list uchar int vertex_indices\nend_header\n"
    let url = dir.appendingPathComponent("surfaces.ply")
    try Data(header.utf8).write(to:url)
    let handle = try FileHandle(forWritingTo:url)
    defer { try? handle.close() }
    try handle.seekToEnd()
    for a in patches {
        let v = a.geometry.vertices, transform = a.transform
        var bytes = Data(capacity:v.count*12)
        for i in 0..<v.count {
            let p = v.buffer.contents().advanced(by:v.offset+i*v.stride).assumingMemoryBound(to: Float.self)
            let q = transform * SIMD4<Float>(p[0],p[1],p[2],1)
            bytes.f32(q.x); bytes.f32(-q.z); bytes.f32(q.y)
        }
        try handle.write(contentsOf:bytes)
    }
    var base: UInt32 = 0
    for a in patches {
        let f = a.geometry.faces, mem = f.buffer.contents()
        var bytes = Data(capacity:f.count*13)
        for i in 0..<f.count {
            bytes.append(3)
            for j in 0..<3 {
                let k = (3*i+j)*f.bytesPerIndex
                let index = f.bytesPerIndex == 4 ? mem.load(fromByteOffset:k,as:UInt32.self) : UInt32(mem.load(fromByteOffset:k,as:UInt16.self))
                guard index < UInt32(a.geometry.vertices.count) else { throw issue("Invalid surface index.") }
                bytes.le(index+base)
            }
        }
        try handle.write(contentsOf:bytes)
        base += UInt32(a.geometry.vertices.count)
    }
    return faces
}

struct GuideView {
    var points: [CGPoint]
    var id: UUID
}
final class WallOverlay: UIView {
    fileprivate var snapshot = MapSnapshot()
    var regions = [GuideView]()
    private var marker = XY.zero
    private var direction = XY(0,-1)
    func polygon(_ r: GuideView) -> UIBezierPath {
        let p = UIBezierPath(); p.move(to:r.points[0])
        for pt in r.points.dropFirst() { p.addLine(to:pt) }
        p.close()
        return p
    }
    func clear() {
        snapshot = MapSnapshot(); regions = []; setNeedsDisplay()
    }
    func project(_ cam: ARCamera, stable: Bool) {
        regions.removeAll(keepingCapacity:true)
        let size = bounds.size
        guard size.width > 0 && stable else { setNeedsDisplay(); return }
        let view = simd_inverse(cam.transform)
        let eye = xyz(cam.transform.columns.3)
        marker = ground(eye); direction = -ground(xyz(cam.transform.columns.2))
        func depth(_ p: XYZ) -> Float { -(view * SIMD4<Float>(p,1)).z - 0.18 }
        func pixel(_ p: XYZ) -> CGPoint { cam.projectPoint(p,orientation:.portrait,viewportSize:size) }
        // Hit testing only. The overlay never paints these bounding quads.
        for plane in snapshot.planes where plane.wall {
            let pts = plane.quad
            var a = pts[3], pixels = [CGPoint]()
            for b in pts {
                let da = depth(a), db = depth(b)
                if (da > 0) != (db > 0) { pixels.append(pixel(a+(b-a)*(da/(da-db)))) }
                if db > 0 { pixels.append(pixel(b)) }
                a = b
            }
            if pixels.count >= 3 { regions.append(GuideView(points:pixels,id:plane.id)) }
        }
        setNeedsDisplay()
    }
    private func plan() {
        let walls = snapshot.planes.filter { $0.wall }
        guard !walls.isEmpty else { return }
        let points = walls.flatMap { $0.ends }+[marker]
        let xs = points.map { $0.x }, ys = points.map { $0.y }
        let x = xs.min()!, y = ys.min()!, w = xs.max()!-x, h = ys.max()!-y
        let box = CGRect(x:9,y:bounds.maxY-117,width:106,height:106)
        let scale = CGFloat(89/max(2,max(w,h)))
        func map(_ p: XY) -> CGPoint {
            CGPoint(x:box.midX+CGFloat(p.x-x-w/2)*scale,y:box.midY+CGFloat(p.y-y-h/2)*scale)
        }
        UIColor.black.withAlphaComponent(0.7).setFill()
        UIBezierPath(roundedRect:box,cornerRadius:12).fill()
        for wall in walls {
            let line = UIBezierPath()
            line.move(to:map(wall.ends[0])); line.addLine(to:map(wall.ends[1])); line.lineWidth=2.1
            (wall.visits > 1 ? .systemCyan : .systemGreen).setStroke()
            line.stroke()
        }
        let eye = map(marker)
        UIColor.white.setFill()
        UIBezierPath(ovalIn:CGRect(x:eye.x-3,y:eye.y-3,width:6,height:6)).fill()
        let line = UIBezierPath()
        line.move(to:eye); line.addLine(to:CGPoint(x:eye.x+CGFloat(direction.x)*11,y:eye.y+CGFloat(direction.y)*11))
        UIColor.white.setStroke(); line.lineWidth = 2; line.stroke()
    }
    override func draw(_ rect: CGRect) {
        plan()
    }
}

final class Take {
    fileprivate var lastView: Overlap?
    var mesh = [ARMeshAnchor]()
    private(set) var paused = false
    private(set) var parts = 1
    private var origin: Double
    private var resumedAt: Double
    private var lastIMU = -1.0
    private(set) var filtered = 0
    var seconds: Double { max(0,max(lastDepth,lastImage)) }
    func pause() {
        paused = true
        do {
            try imu.write(contentsOf:motionBuffer)
            motionBuffer.removeAll(keepingCapacity:true)
            try depth.synchronize(); try poses.synchronize(); try imu.synchronize()
        } catch { self.error = error }
    }
    func resume(_ frame: ARFrame) {
        // Close the gap for all sensors at once. IMU callbacks can arrive late.
        origin = frame.timestamp - (max(seconds,lastIMU) + 1.0/30.0)
        resumedAt = frame.timestamp
        parts += 1; paused = false
    }
    var reserve: Int64 {
        let depthBytes = Int64(count)*Int64(88+w*h*6)
        let movieBytes = (try? dir.appendingPathComponent("video.mp4").resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0
        return depthBytes + max(Int64(movieBytes),Int64(seconds*950000)) + Int64(seconds*32000) + 450_000_000
    }
    fileprivate let room = RoomMap()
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
        self.origin = first.timestamp; self.resumedAt = first.timestamp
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
        movie.movieFragmentInterval = CMTime(seconds:5,preferredTimescale:600)
        guard movie.startWriting() else { throw movie.error ?? issue("Cannot start video.") }
        movie.startSession(atSourceTime: .zero)
    }
    func motion(_ time: Double, _ type: String, _ x: Double, _ y: Double, _ z: Double) {
        guard !paused, time >= resumedAt, error == nil else { return }
        lastIMU = max(lastIMU,time-origin)
        if type == "accel_g" { accel += 1 } else { gyro += 1 }
        motionBuffer.append(contentsOf: "\(time-origin),\(type),\(x),\(y),\(z)\n".utf8)
        if motionBuffer.count >= 16384 {
            do { try imu.write(contentsOf: motionBuffer); motionBuffer.removeAll(keepingCapacity: true) }
            catch { self.error = error }
        }
    }
    func add(_ frame: ARFrame, good: Bool) throws {
        if let error = error { throw error }
        let time = frame.timestamp - origin
        guard !paused, time >= 0 else { return }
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
            let sample = room.returns(frame)
            if sample.count >= 120 { lastView = Overlap(frame,sample) }
            mesh = frame.anchors.compactMap { $0 as? ARMeshAnchor }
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
                    var z = row[u]
                    let i = (v*w+u)*6
                    guard z.isFinite, z >= 0.18, z <= 20 else { continue }
                    // Reject unsupported returns, smooth only within the same
                    // depth sheet and cap the shift to preserve fine edges.
                    if mask[u] == 0 { filtered += 1; continue }
                    if u > 0 && v > 0 && u+1 < w && v+1 < h {
                        var support = 0
                        var change: Float = 0
                        let band: Float = 0.018 + z*0.010
                        for dv in -1...1 {
                            let line = depthPtr.advanced(by:(v+dv)*ds).assumingMemoryBound(to:Float.self)
                            let cf = confidencePtr.advanced(by:(v+dv)*cs).assumingMemoryBound(to:UInt8.self)
                            for x in (u-1)...(u+1) where (dv != 0 || x != u) && cf[x] > 0 {
                                let diff = line[x]-z
                                if abs(diff) <= band { change += diff; support += 1 }
                            }
                        }
                        if support < (mask[u] == 2 ? 2 : 3) { filtered += 1; continue }
                        if support >= 6 { z += min(0.004,max(-0.004,change/Float(support+1)*0.45)) }
                    }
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
                    let triangles = try writeSurfaces(mesh,dir)
                    mesh.removeAll()
                    let info: [String: Any] = [
                        "app":"1.3.0", "parts":parts, "meshFaces":triangles, "filtered":filtered, "surfaceOnly":true,
                        "format":"OrbitCapture", "version":1, "mode":mode, "created":ISO8601DateFormatter().string(from: date),
                        "surfaceMap":room.planes.filter { $0.hits >= 3 }.sorted { $0.visits > $1.visits }.prefix(192).map { $0.json }, "width":w, "height":h, "records":count, "videoFrames":frames, "seconds":lastImage,
                        "accelerometer":accel, "gyroscope":gyro, "timeBase":"active seconds from first ARFrame, pauses excluded",
                        "coordinates":"ARKit gravity Y-up, camera looks down -Z, metres, local",
                        "record":"LE float64 seconds, 16 float32 camera-to-world column major, 4 float32 depth fx fy cx cy. Pixels row-major uint16 mm, uint8 confidence, RGB8.",
                        "imu":"device axes, acceleration in g, gyro radians/s", "poseIntrinsics":"native video pixels before display rotation"
                    ]
                    try JSONSerialization.data(withJSONObject: info, options: [.sortedKeys]).write(to: dir.appendingPathComponent("manifest.json"))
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
    private var lastGuide = -1.0
    private var lastCheck = -1.0
    private var resumeRequested = false
    private var interrupted = false
    private var lostAt: Double?
    private var goodSince: Double?
    private var matched = 0
    private var requireOverlap = false
    fileprivate var render: ((MapSnapshot) -> Void)?
    func adjust(_ id: UUID,_ action: String) {
        queue.async { [weak self] in
            guard let self = self, let take = self.current else { return }
            if !take.room.edit(id,action,at:self.lastGuide) { self.report("record","Move closer to the surface and try again.") }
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
            pending = mode; previewText = ""; lostAt = nil; goodSince = nil
            resumeRequested = false; requireOverlap = false; matched = 0; lastGuide = -1; lastCheck = -1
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
        guard !saving, !interrupted else { return }
        let t = frame.timestamp
        let good: Bool
        if case .normal = frame.camera.trackingState { good = frame.sceneDepth?.confidenceMap != nil } else { good = false }
        if !good {
            goodSince = nil; matched = 0
            if lostAt == nil { lostAt = t }
        } else {
            if goodSince == nil { goodSince = t }
            lostAt = nil
        }
        let stable = good && t-(goodSince ?? t) >= 0.30
        do {
            if let mode = pending, stable {
                pending = nil
                current = try Take(frame, mode: mode)
                startMotion()
            }
            guard let take = current else {
                if pending == nil {
                    let text = good ? "LiDAR ready  ·  Hold upright and move slowly" : "Finding surfaces  ·  Move slowly in good light"
                    if text != previewText { previewText = text; report("idle",text) }
                }
                return
            }
            if let since = lostAt, t-since > 1.0 {
                requireOverlap = true
                if !take.paused { hold("Tracking lost. Return to the last view.",relocalize:true) }
            }
            if take.paused {
                guard resumeRequested, stable, t-lastCheck > 0.20 else { return }
                lastCheck = t
                if requireOverlap, let old = take.lastView {
                    if !old.matches(take.room.returns(frame)) {
                        matched = 0
                        report("waiting","Face the last scanned wall from the same spot. Hold still.")
                        return
                    }
                    matched += 1
                    if matched < 3 { return }
                }
                guard freeBytes() > take.reserve+80_000_000, ProcessInfo.processInfo.thermalState != .critical else {
                    resumeRequested = false
                    return report("hold","Check storage and let the phone cool. You can finish now.")
                }
                take.resume(frame); resumeRequested = false; requireOverlap = false
                startMotion(); report("record","Survey continued  ·  Part \(take.parts)")
            }
            try take.add(frame, good:stable)
            if stable && take.mode == "room" && t-lastGuide >= 0.22 {
                lastGuide = t
                let snapshot = take.room.analyse(frame)
                DispatchQueue.main.async { [weak self] in self?.render?(snapshot) }
            }
            let elapsed = take.seconds
            if elapsed-take.lastHUD >= 0.5 {
                take.lastHUD = elapsed
                let clock = String(format:"%02d:%02d",Int(elapsed)/60,Int(elapsed)%60)
                let detail = take.mode == "room" ? "\(take.room.planes.filter { $0.wall && $0.hits >= 3 }.count) walls" : "\(take.accel+take.gyro) IMU"
                let info = stable ? "\(clock)  ·  Part \(take.parts)  ·  \(take.count) frames  ·  \(detail)" : "Tracking limited  ·  Return to the last view"
                report("record",info)
                if freeBytes() < take.reserve {
                    hold("Low storage. Finish now or free space to continue.")
                } else if ProcessInfo.processInfo.thermalState == .critical {
                    hold("Phone hot. Let it cool before continuing.")
                }
            }
        } catch {
            if current != nil { finish(error.localizedDescription) }
            else { pending = nil; report("idle",error.localizedDescription) }
        }
    }
    private func hold(_ reason: String, relocalize: Bool = false) {
        guard !saving else { return }
        if pending != nil { pending = nil; report("idle","Start again when tracking is ready."); return }
        guard let take = current else { return }
        motion.stopAccelerometerUpdates(); motion.stopGyroUpdates()
        if !take.paused { take.pause() }
        resumeRequested = false; matched = 0
        requireOverlap = requireOverlap || relocalize
        report("hold","\(Int(take.seconds)) s saved in session  ·  \(reason)")
    }
    func pause(_ background: Bool = false) {
        queue.async { [weak self] in
            self?.hold(background ? "Return to the last wall to continue." : "Keep the last area in view.",relocalize:background)
        }
    }
    func resume() {
        queue.async { [weak self] in
            guard let self = self, let take = self.current, take.paused else { return }
            self.resumeRequested = true; self.matched = 0
            self.report("waiting","Checking tracking. Keep the previous surface in view.")
        }
    }
    func stop() { queue.async { [weak self] in self?.finish("") } }
    private func finish(_ reason: String) {
        guard !saving else { return }
        pending = nil
        motion.stopAccelerometerUpdates(); motion.stopGyroUpdates()
        guard let take = current else { return report("idle", reason.isEmpty ? "No frames recorded yet." : reason) }
        current = nil
        saving = true; resumeRequested = false; previewText = ""
        report("saving","Combining surfaces, video, depth and motion…")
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
    func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool { true }
    func sessionWasInterrupted(_ session: ARSession) {
        interrupted = true
        hold("Interrupted. Return to the last area.",relocalize:true)
    }
    func sessionInterruptionEnded(_ session: ARSession) {
        interrupted = false; goodSince = nil
    }
    func session(_ session: ARSession, didFailWithError error: Error) {
        if current != nil { hold("Tracking stopped. Finish this survey.",relocalize:true) }
        else { pending = nil; report("idle",error.localizedDescription) }
    }
}

final class CaptureController: UIViewController {
    private let meshGuide = MeshGuide()
    private var state = "idle"
    private var configuration: ARWorldTrackingConfiguration?
    private let overlay = WallOverlay(frame:.zero)
    private let guideButton = UIButton(type:.system)
    private var showing = true
    private let screen = UIView()
    private let brandLabel = UILabel()
    private let steadyButton = UIButton(type:.system)
    private var steady = true
    private let panel = UIStackView()
    private var aspect: CGFloat = 0.75
    private var previous: simd_float4x4?
    private var lag = CGPoint.zero
    private var link: CADisplayLink?
    private var lastDraw: Double = -1
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let available = max(1,panel.frame.minY-brandLabel.frame.maxY-14)
        let width = min(view.bounds.width,available*aspect)
        let size = CGSize(width:width,height:width/aspect)
        screen.bounds = CGRect(origin:.zero,size:size)
        screen.center = CGPoint(x:view.bounds.midX,y:(panel.frame.minY+brandLabel.frame.maxY)/2)
        camera.frame = screen.bounds
        overlay.frame = screen.bounds
    }
    @objc private func toggleSteady() {
        steady.toggle()
        steadyButton.setTitle(steady ? "Steady on" : "Steady off",for:.normal)
        lag = .zero; previous = nil; screen.transform = .identity
    }
    @objc private func redraw() {
        guard !paused, let frame = camera.session.currentFrame, frame.timestamp != lastDraw else { return }
        let dt = frame.timestamp-lastDraw
        lastDraw = frame.timestamp
        let cam = frame.camera
        let ratio = cam.imageResolution.height/cam.imageResolution.width
        if abs(aspect-ratio)>0.001 { aspect = ratio; view.setNeedsLayout() }
        let good: Bool
        if case .normal = cam.trackingState { good = true } else { good = false }
        if steady, good, let old = previous, dt>0, dt<0.15, camera.bounds.width > 0 {
            // Filter only a small presentation shift. Never change the pose,
            // recorded video, intrinsics or measured depth to damp hand motion.
            let ray = old * SIMD4<Float>(0,0,-2,1)
            let p = cam.projectPoint(xyz(ray),orientation:.portrait,viewportSize:camera.bounds.size)
            let dx = camera.bounds.midX-p.x, dy = camera.bounds.midY-p.y
            let limit = min(12,camera.bounds.width*0.029)
            let fade = CGFloat(exp(-dt/0.074))
            if dx.isFinite && dy.isFinite && hypot(dx,dy)<40 {
                lag.x = max(-limit,min(limit,(lag.x+dx)*fade))
                lag.y = max(-limit,min(limit,(lag.y+dy)*fade))
            } else { lag = .zero }
            screen.transform = CGAffineTransform(translationX:lag.x,y:lag.y)
        } else { lag = .zero; screen.transform = .identity }
        previous = good ? cam.transform : nil
        if showing && recording && modes.selectedSegmentIndex == 0 { overlay.project(cam,stable:good) }
    }
    @objc private func toggleGuide() {
        showing.toggle()
        guideButton.setTitle(showing ? "Mesh on" : "Mesh off",for:.normal)
        overlay.clear()
        meshGuide.visible = showing && recording
    }
    @objc private func chooseRegion(_ gesture: UITapGestureRecognizer) {
        let point = gesture.location(in:overlay)
        guard recording, showing, let hit = overlay.regions.reversed().first(where:{
            overlay.polygon($0).contains(point)
        }) else { return }
        let menu = UIAlertController(title:"Measured wall",message:"Face the wall for a moment. Refit replaces the old estimate with this observation. Surfaces keep updating.",preferredStyle:.actionSheet)
        menu.addAction(UIAlertAction(title:"Refit from this view",style:.default) { [weak self] _ in
            self?.recorder.adjust(hit.id,"Refit from this view")
        })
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
        screen.clipsToBounds = true
        view.addSubview(screen)
        camera.delegate = meshGuide
        camera.preferredFramesPerSecond = 60
        screen.addSubview(camera)
        steadyButton.configuration = .filled()
        steadyButton.tintColor = UIColor(white:0.15,alpha:0.9)
        steadyButton.setTitle("Steady on",for:.normal)
        steadyButton.addTarget(self,action:#selector(toggleSteady),for:.touchUpInside)
        steadyButton.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(steadyButton)
        overlay.backgroundColor = .clear; overlay.isOpaque = false; overlay.contentMode = .redraw
        overlay.addGestureRecognizer(UITapGestureRecognizer(target:self,action:#selector(chooseRegion(_:))))
        screen.addSubview(overlay)
        recorder.render = { [weak self] snapshot in
            guard let self = self, self.recording, self.showing else { return }
            self.overlay.snapshot = snapshot
        }
        guideButton.configuration = .filled()
        guideButton.tintColor = UIColor(white:0.1,alpha:0.8)
        guideButton.setTitle("Mesh on",for:.normal)
        guideButton.addTarget(self,action:#selector(toggleGuide),for:.touchUpInside)
        guideButton.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(guideButton)
        camera.session.delegateQueue = recorder.queue
        camera.session.delegate = recorder
        brandLabel.font = .systemFont(ofSize: 21, weight: .bold)
        brandLabel.text = " Orbit 1.3 "
        brandLabel.textColor = mint
        brandLabel.backgroundColor = UIColor.black.withAlphaComponent(0.68)
        brandLabel.layer.cornerRadius = 13; brandLabel.clipsToBounds = true
        brandLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(brandLabel)
        status.numberOfLines = 3; status.textAlignment = .center
        status.heightAnchor.constraint(equalToConstant:56).isActive = true
        status.adjustsFontSizeToFitWidth = true; status.minimumScaleFactor = 0.8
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
        for control in [modes, status, capture, share] { panel.addArrangedSubview(control) }
        panel.axis = .vertical; panel.spacing = 8
        panel.isLayoutMarginsRelativeArrangement = true
        panel.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12)
        panel.backgroundColor = UIColor(red: 0.04, green: 0.09, blue: 0.11, alpha: 0.94)
        panel.layer.cornerRadius = 22
        panel.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(panel)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            steadyButton.trailingAnchor.constraint(equalTo:guideButton.leadingAnchor,constant:-8),
            steadyButton.centerYAnchor.constraint(equalTo:brandLabel.centerYAnchor),
            steadyButton.heightAnchor.constraint(equalToConstant:44),
            brandLabel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16), brandLabel.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            guideButton.trailingAnchor.constraint(equalTo:safe.trailingAnchor,constant:-16),
            guideButton.centerYAnchor.constraint(equalTo:brandLabel.centerYAnchor),
            guideButton.heightAnchor.constraint(equalToConstant:44),
            brandLabel.heightAnchor.constraint(equalToConstant: 44), panel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 14),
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
            self.state = state
            self.recording = state == "record"
            let holding = state == "hold", checking = state == "waiting"
            let active = self.recording || checking || holding
            if let file = file { self.last = file }
            if !self.recording { self.overlay.clear() }
            self.meshGuide.visible = self.showing && self.recording
            let hint = self.recording && self.showing && self.modes.selectedSegmentIndex == 0 ? "\nWalk through doorways with overlap" : ""
            self.status.text = text + hint
            let title = self.recording ? "Pause survey" : holding ? "Continue survey" : checking ? "Cancel resume" : state == "saving" ? "Saving…" : "Start scan"
            self.capture.setTitle(title,for:.normal)
            self.capture.tintColor = self.recording ? .systemOrange : self.mint
            self.capture.isEnabled = state != "saving" && !self.paused
            self.modes.isEnabled = !active && state != "saving"
            self.share.setTitle(active ? "Finish & save one ZIP" : "Share last scan",for:.normal)
            self.share.isHidden = state == "saving" || (!active && self.last == nil)
            self.share.isEnabled = state != "saving"
            UIApplication.shared.isIdleTimerDisabled = !self.modes.isEnabled
            if self.background != .invalid && (self.modes.isEnabled || holding) {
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
        if ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) {
            config.sceneReconstruction = .mesh
        }
        config.worldAlignment = .gravity
        // Prefer the uncropped 4:3 camera stream that world tracking exposes.
        let formats = ARWorldTrackingConfiguration.supportedVideoFormats.filter {
            $0.imageResolution.width <= 1920 && $0.framesPerSecond >= 30
        }
        func rank(_ f: ARConfiguration.VideoFormat) -> CGFloat {
            let s = f.imageResolution
            return (s.height / s.width)*10000 + s.width + (f.framesPerSecond == 30 ? 10 : 0)
        }
        if let format = formats.max(by:{rank($0) < rank($1)}) { config.videoFormat = format }
        aspect = config.videoFormat.imageResolution.height/config.videoFormat.imageResolution.width
        view.setNeedsLayout()
        previous = nil; lastDraw = -1
        let clock = CADisplayLink(target:self,selector:#selector(redraw))
        clock.add(to:.main,forMode:.common); link = clock
        paused = false
        configuration = config
        // Foregrounding an unfinished survey must not create a new origin.
        camera.session.run(config)
        capture.isEnabled = state != "saving"
    }
    @objc private func pauseSession() {
        paused = true; link?.invalidate(); link = nil; camera.session.pause()
        if !modes.isEnabled {
            background = UIApplication.shared.beginBackgroundTask { [weak self] in
                if let self = self, self.background != .invalid {
                    UIApplication.shared.endBackgroundTask(self.background); self.background = .invalid
                }
            }
            if state != "saving" { recorder.pause(true) }
        }
    }
    @objc private func toggle() {
        capture.isEnabled = false
        if recording || state == "waiting" { recorder.pause() }
        else if state == "hold" { recorder.resume() }
        else if state != "saving", let config = configuration {
            camera.session.run(config,options:[.resetTracking,.removeExistingAnchors,.resetSceneReconstruction])
            recorder.start(modes.selectedSegmentIndex == 0 ? "room" : "outside")
        }
    }
    @objc private func send() {
        if recording || state == "hold" || state == "waiting" {
            share.isEnabled = false; capture.isEnabled = false
            recorder.stop()
            return
        }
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

