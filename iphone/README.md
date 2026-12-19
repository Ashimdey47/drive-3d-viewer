# Orbit Capture for iPhone

Orbit Capture 1.1 is a development build for a LiDAR-equipped iPhone running iOS 16 or later. The companion tool is in [Orbit](https://ashimdey47.github.io/drive-3d-viewer/). You can test it now with **iPhone LiDAR scan → Try a room**. The example is simulated.

## Install from a Windows PC

1. Use the unsigned `OrbitCapture.ipa` provided with this guide. To fetch the same build from GitHub, sign in, open the [build](https://github.com/Ashimdey47/drive-3d-viewer/actions/runs/50449094822), and download the **Orbit-Capture-unsigned** artifact. Extract the outer ZIP once. Leave the IPA intact. If the artifact has expired, run **Build Orbit Capture** again from the repository’s Actions tab.
2. You can verify the original IPA with `Get-FileHash -Algorithm SHA256 .\OrbitCapture.ipa` in PowerShell. For build 50449094822 the SHA-256 digest is `72e7aaba8c2c6e0837f72963c2c8f37647055825a8f0598f541c27a352b0e6f5`.
3. Apple requires a signed app on your phone. One Windows option is [AltStore Classic’s official Windows setup guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows). This third-party installer uses your Apple account for personal signing. Review its terms before using it. Only enter credentials directly in the installer. Never send passwords or verification codes to anyone. Complete the phone trust and [Developer Mode steps](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/) for your device.
4. Save the IPA to the iPhone’s Files app using your preferred transfer method. With the phone connected to your PC and AltServer running, open AltStore Classic → My Apps → + and select the IPA. Allow the installation to finish. Keep AltServer available and [refresh before seven days](https://faq.altstore.io/altstore-classic/your-altstore) when using free signing. Opening the IPA by itself in Files will not install it.
5. The app has been compiled for a physical iPhone. Installation, sensor timing and recording quality still need a real-device check. No App Store listing, Apple signing identity or subscription is included.

## Record a test before your first project

- Obtain permission to record and remove private information from view. The ZIP includes colour video without sound, plus depth, colour samples, poses, accelerometer and gyroscope measurements. Your files stay on the phone until you choose to share them. A recipient can inspect all of these files.
- Allow camera and motion access. Free up at least 900 MB. Choose **Room** or **Outside**. Use portrait orientation. Start with a 10–20 second scan of one wall, its corners and floor. Measure the same wall independently for comparison.
- Wait for LiDAR to be ready. Tap **Start scan**. Check the depth and IMU counts increase. Keep overlapping views, move slowly and return to the same view if tracking becomes limited. Stay within a few metres. Strong sunlight, glass, shadows and blank surfaces can introduce gaps. Stop before changing rooms or levels.
- Tap **Stop and save**. Wait for the saved message. Each clip stops automatically at about two minutes or sooner with low storage. Use **Share last scan** or Files → On My iPhone → Orbit Capture. Choose WhatsApp and send the **.orbit.zip as a document**. Sending the MP4 alone loses the measured depth. Large files can also be transferred by USB using file sharing. Keep the original and make a backup before uninstalling.
- A failed recording may leave a Raw folder for recovery. Only completed ZIPs have the required index. Keep raw files private.

## Process and correct

1. Save the received ZIP to your computer. In Orbit, choose **iPhone LiDAR scan → Open iPhone scan**. You can also use **Tools → iPhone LiDAR scan**. Choose the original ZIP. You can also open a local PLY in metres with Z pointing up.
2. Orbit reads the manifest and depth stream locally. Its background worker verifies the depth checksum, filters unreliable returns, unprojects the samples using camera intrinsics, applies the recorded ARKit poses and averages points in small 3D grid cells. ARKit supplies motion-tracked poses. Orbit keeps the raw IMU samples in the archive for review and does not solve the trajectory again from the CSV or reconstruct it from a bare video. The video tab replays the original. If memory runs short, choose a larger point spacing under **Point settings** and rebuild.
3. For a room, switch to **Plan**. Verify the estimated floor and choose the height where the plan cuts through the room. **Detect walls again** replaces edits. Select a wall, drag its ends, delete it, or use **Draw wall** and tap two points. Check the length shown. Set wall height and thickness before reviewing **Model**. Wall thickness is a user assumption. Furniture may look like a wall. Use **Openings** to check detected details. No structural properties are inferred.
4. Outside, compare **Contours** and **Surface**. Change grid spacing and contour interval, then rebuild. Orbit takes low returns in each grid cell and joins nearby cells. This helps with small bare surfaces. Foliage and cars can still distort the terrain. Holes may remain. The iPhone does not measure ground hidden beneath vegetation.
5. Choose **LAS** for a coloured point cloud, **DWG** or **DXF** for wall lines or elevation contours, **IFC** for a draft wall or terrain model, or **SKP** for SketchUp geometry. Click **Download file** for each output. **Open points in Orbit** loads the reconstructed LAS as a new local project. Save drawings before closing the Capture tool.
6. The origin is local to the AR session. Measurements use metres in a right-handed, Z-up coordinate system. There is no GPS registration, automatic merging of separate scans or survey-grade accuracy guarantee. Verify dimensions and tie the work to control before using it for design. The scan tool uses no paid processing service. Orbit loads code libraries over the internet.

## Review wall details

1. Previously recorded room ZIPs work in Orbit 3.16. For new scans in Capture 1.1 select **Room**, start recording and leave **Edges on**. Move slowly across the wall. Keep the floor, both sides and the top of the opening in view from several positions.
2. The live guide draws blue wall planes and green perimeters. Yellow indicates a depth change, orange a possible opening and red a weak return. Tap an outline to mark an opening, recess, projection or object. Purple indicates your mark. Tap it again to unlock. **Ignore** suppresses a candidate. Keep your phone steady while the menu is open. The guide tracks up to 32 marks per scan.
3. Open the original ZIP in Orbit. Check the wall layout and floor height in **Plan** first. Open **Openings**, switch walls with the arrows, and tap a numbered outline. Compare **Colour + edges** with **Depth**. Orange depth pixels indicate returns beyond the wall. Dark blue gaps have no reliable reading.
4. Cyan outlines are accepted automatically from multiple camera positions. Colour, a single viewpoint and missing depth alone cannot cut a hole. Review cyan results too, especially around reflective surfaces. Glass, mirrors, cabinets and fully closed doors can be ambiguous. A mark from the phone is applied only when it can be placed on a matching wall. Recreate missed marks by hand.
5. Adjust the type, position, dimensions and depth. Use **Create opening & lock** or the corresponding feature button. You can add a rectangle, circle or polygon. Tap successive corners and press **Finish** to close a polygon. Applied details must have separate bounding boxes. Check the wall face for recesses and projections. **Ignore** preserves the original wall. **Undo edit** reverses the last change.
6. **View 3D walls** shows the cut model. The ceiling is hidden by default. Use **Wall appearance & saved edits** to show it, select scan colours or save a review as JSON before closing the scan. Reopen the same ZIP and wall layout to load the review. Redetecting walls clears edits. Moving walls or changing floor or height can invalidate their details.
7. Room area, volume and doorway connections use closed wall lines. The plan sheet shows openings. DWG and DXF are plan lines. SKP contains the physical surfaces. IFC includes room spaces, wall meshes, and opening relationships. Check results independently before design or construction. Steps and equipment are simplified solids.

The scan guides are approximations. Verify sensor alignment on your device. Recordings and reviews stay on the device unless you share them. Only import ZIPs and review files from trusted sources.

## Build and file format

The read-only GitHub workflow runs `bash iphone/build.sh` on a standard macOS runner with the iPhoneOS SDK. It produces an unsigned arm64 IPA and SHA256.txt. The recorder source uses ARKit, AVFoundation, Core Motion and zlib.

An Orbit Capture v1 ZIP uses stored entries named manifest.json, depth.bin, poses.csv, imu.csv and video.mp4. Timestamps are seconds relative to the first AR frame using device uptime. A depth record starts with float64 seconds, sixteen column-major float32 camera-to-world matrix values, then float32 fx, fy, cx, cy in depth image pixels. Each row-major pixel contains little-endian uint16 millimetres, uint8 ARKit confidence and three sRGB bytes. Zero depth is invalid. The frame size is 88 + 6 × width × height bytes. Intrinsics in poses.csv refer to native camera pixels before video display rotation. The camera looks along local negative Z. Orbit converts AR world XYZ to X, −Z, Y.

Version 1.1 retains the v1 format and adds optional surfaceHints to manifest.json. Each mark stores four corners in Orbit coordinates, an action and a signed offset in metres. Old scans use the recorded depth and colour directly.

Run `node orbit-surfaces-test.mjs` with Node 22.12 or later for the synthetic depth, opening, volume and topology tests.
