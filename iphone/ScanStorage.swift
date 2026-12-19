import Foundation
import zlib

let fm = FileManager.default
let documents = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
func issue(_ text: String) -> NSError {
    NSError(domain: "OrbitCapture", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
}
func freeBytes() -> Int64 {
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

    static func bytes(_ url: URL) throws -> Int {
        let meta = try url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey,.isSymbolicLinkKey])
        guard meta.isRegularFile == true, meta.isSymbolicLink != true, let size = meta.fileSize, size > 0
        else { throw issue("Missing or empty " + url.lastPathComponent + ". Keep the original recording.") }
        return size
    }

    // Older versions sometimes stopped before manifest creation. Only infer
    // the known 256x192 layout when timestamps, intrinsics and the pose
    // stream agree. The user explicitly requests terrain recovery in this case.
    static func outdoorManifest(_ dir: URL) throws -> Data {
        let file = dir.appendingPathComponent("depth.bin")
        let size = try bytes(file), stride = 88 + 6*256*192
        let n = size / stride
        guard n > 0, size % stride == 0 else { throw issue("Incomplete or unknown depth format. Keep the original files.") }
        let stream = try FileHandle(forReadingFrom:file)
        defer { try? stream.close() }
        var last = -1.0
        for i in Set([0,n/2,n-1]).sorted() {
            try stream.seek(toOffset:UInt64(i*stride))
            guard let b = try stream.read(upToCount:88), b.count == 88 else { throw issue("Depth frames are incomplete.") }
            func little(_ j:Int) -> UInt32 {
                var result: UInt32 = 0
                for k in 0..<4 { result |= UInt32(b[j+k]) << (8*k) }
                return result
            }
            let stamp = Double(bitPattern: UInt64(little(0)) | (UInt64(little(4)) << 32))
            let cx = Float(bitPattern:little(80)), cy = Float(bitPattern:little(84))
            guard stamp.isFinite, stamp > last, stamp >= 0, stamp < 1e8, abs(cx-128)<32, abs(cy-96)<24
            else { throw issue("Cannot identify the original depth frame layout.") }
            last = stamp
        }
        let poses = dir.appendingPathComponent("poses.csv")
        guard try bytes(poses) < 64*1024*1024 else { throw issue("The pose file is too large for legacy recovery.") }
        let csv = try String(contentsOf:poses,encoding:.utf8)
        var count = 0, videoCount = 0
        csv.enumerateLines { line, stop in
            let p = line.split(separator:",",maxSplits:3)
            if p.count == 4 {
                if let v = Int(p[1]), v >= 0, v < 100000000 { videoCount = max(videoCount,v+1) }
                if let k = Int(p[2]), k >= 0 {
                    if k != count { count = -1; stop = true; return }
                    count += 1
                }
            }
        }
        guard count == n, videoCount > 0 else { throw issue("Pose and depth records are incomplete. The originals were kept.") }
        let info: [String:Any] = ["format":"OrbitCapture","version":1,"mode":"outside","width":256,"height":192,
            "records":n,"seconds":last,"videoFrames":videoCount,"parts":1,"rooms":[],"recovered":true,
            "surfaceOnly":true,"surfaceMap":[],"meshFaces":0]
        return try JSONSerialization.data(withJSONObject:info,options:[.sortedKeys])
    }

    static func inputs(_ dir: URL, _ manifest: URL) throws -> [String] {
        guard try bytes(manifest) <= 524288,
              let m = try JSONSerialization.jsonObject(with:Data(contentsOf:manifest)) as? [String:Any],
              m["format"] as? String == "OrbitCapture", m["version"] as? Int == 1,
              let mode = m["mode"] as? String, ["outside","room"].contains(mode),
              let w = m["width"] as? Int, let h = m["height"] as? Int, let n = m["records"] as? Int,
              (2...1024).contains(w), (2...1024).contains(h), (1...10000000).contains(n),
              try bytes(dir.appendingPathComponent("depth.bin")) == n*(88+6*w*h)
        else { throw issue("The scan description and depth frames do not match. Keep the original files.") }
        var names = ["manifest.json", "depth.bin", "imu.csv", "poses.csv", "video.mp4"]
        if (m["meshFaces"] as? Int ?? 0) > 0 { names.append("surfaces.ply") }
        return names
    }

    static func pack(_ dir: URL, _ dest: URL, recover: Bool = false, progress: (Int)->Void = {_ in}) throws {
        // Work outside the visible library. A failed attempt cannot replace
        // a finished ZIP or leave a second full-size copy in the raw folder.
        let tmp = dest.deletingLastPathComponent().appendingPathComponent("." + UUID().uuidString + ".building")
        let fallback = tmp.appendingPathExtension("json")
        defer { try? fm.removeItem(at:tmp); try? fm.removeItem(at:fallback) }
        var manifest = dir.appendingPathComponent("manifest.json")
        if recover && !fm.fileExists(atPath:manifest.path) {
            try outdoorManifest(dir).write(to:fallback,options:.withoutOverwriting)
            manifest = fallback
        }
        let names = try inputs(dir,manifest)
        func file(_ name: String) -> URL { name == "manifest.json" ? manifest : dir.appendingPathComponent(name) }
        let total = try names.reduce(Int64(0)) { try $0+Int64(bytes(file($1))) }
        let available = freeBytes()
        if available > 0 && available < total+8_000_000 {
            let required = ByteCountFormatter.string(fromByteCount:total+8_000_000-available,countStyle:.file)
            throw issue("Free at least \(required) more on this iPhone, then retry the ZIP in My scans.")
        }
        try Data().write(to:tmp,options:.withoutOverwriting)
        let out = try FileHandle(forWritingTo:tmp)
        defer { try? out.close() }
        var central = Data(), copied: Int64 = 0, reported = -1
        let limit = UInt64(UInt32.max)
        var wide = false
        for name in names {
            let src = try FileHandle(forReadingFrom:file(name))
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
                copied += Int64(chunk.count)
                let percent = Int(min(99,Double(copied)*100/Double(max(1,total))))
                if percent > reported { reported = percent; progress(percent) }
            }
            let end = try out.offset()
            guard end-start == size + UInt64(header(0,false).count) else { throw issue("Incomplete write for " + name) }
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
        guard copied == total else { throw issue("The survey changed during saving. Retry from My scans.") }
        let verify = try FileHandle(forReadingFrom:tmp)
        defer { try? verify.close() }
        guard try verify.seekToEnd() == at + UInt64(central.count+tail.count) else { throw issue("Incomplete ZIP. Please retry.") }
        try verify.seek(toOffset:at)
        guard try verify.read(upToCount:central.count) == central, try verify.read(upToCount:tail.count) == tail else {
            throw issue("The ZIP directory could not be verified. Please retry.")
        }
        try verify.close()
        try fm.moveItem(at:tmp,to:dest)
    }
}

