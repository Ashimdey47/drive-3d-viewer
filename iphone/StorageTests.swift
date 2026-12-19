import Foundation

// Run the shipping ZIP writer against isolated fixtures, never a phone library.
@main
struct StorageTests {
    static func require(_ ok:Bool, _ msg:String) throws {
        if !ok { throw issue(msg) }
    }
    static func main() throws {
        let base = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        for mode in ["outside","room"] {
            let root = base.appendingPathComponent("Raw-"+UUID().uuidString)
            try fm.createDirectory(at:root,withIntermediateDirectories:false)
            func file(_ name:String) -> URL { root.appendingPathComponent(name) }
            let manifest: [String:Any] = ["format":"OrbitCapture","version":1,"width":256,"height":192,"records":5,"mode":mode,"videoFrames":5,"seconds":0.8,"rooms":[],"meshFaces":mode == "room" ? 1 : 0]
            try JSONSerialization.data(withJSONObject:manifest).write(to:file("manifest.json"))
            var depth = Data()
            var poses = "seconds,video_index,depth_index,tracking\n"
            for i in 0..<5 {
                depth.le((Double(i)/5.0).bitPattern)
                for j in 0..<16 { depth.f32(j%5 == 0 ? 1 : 0) }
                for v:Float in [200,200,128,96] { depth.f32(v) }
                depth.append(Data(repeating:1,count:256*192*6))
                poses += "\(Double(i)/5.0),\(i),\(i),1\n"
            }
            try depth.write(to:file("depth.bin"))
            try Data(poses.utf8).write(to:file("poses.csv"))
            try Data("seconds,sensor,x,y,z\n0,gyro_rad_s,0,0,0\n".utf8).write(to:file("imu.csv"))
            try Data("mock video for the ZIP writer".utf8).write(to:file("video.mp4"))
            try Data("mesh placeholder".utf8).write(to:file("surfaces.ply"))
            let out = base.appendingPathComponent("test-\(mode).orbit.zip")
            var steps = [Int]()
            try ScanArchive.pack(root,out) { steps.append($0) }
            try require(steps.count >= 2 && steps.last == 99 && steps == steps.sorted(),"Invalid progress")
            let packed = try Data(contentsOf:out)
            try require(packed.range(of:Data("depth.bin".utf8)) != nil,"Missing depth")
            try require((packed.range(of:Data("surfaces.ply".utf8)) != nil) == (mode == "room"),"Optional mesh inclusion")
            try require(packed[packed.count-12] == (mode == "room" ? 6 : 5),"Wrong ZIP entry count")
            var blocked = false
            do { try ScanArchive.pack(root,out) } catch { blocked = true }
            try require(blocked,"Existing ZIP was overwritten")
            try require(try Data(contentsOf:out)==packed,"Existing ZIP changed")
            if mode == "outside" {
                try fm.removeItem(at:file("manifest.json"))
                let restored = base.appendingPathComponent("test-retry.orbit.zip")
                try ScanArchive.pack(root,restored,recover:true)
                try require(!fm.fileExists(atPath:file("manifest.json").path),"Recovery changed original folder")
                try require(try Data(contentsOf:file("depth.bin"))==depth,"Recording changed")
                try depth.dropLast().write(to:file("depth.bin"))
                let bad = base.appendingPathComponent("broken.orbit.zip")
                var rejected = false
                do { try ScanArchive.pack(root,bad,recover:true) } catch { rejected = true }
                try require(rejected && !fm.fileExists(atPath:bad.path),"Accepted truncated depth")
            }
        }
        print("PASS storage | outside, room, optional mesh, progress, duplicate, legacy retry, incomplete depth")
    }
}