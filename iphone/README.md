# Orbit Capture for iPhone

Orbit Capture 1.5 is a development build for a LiDAR-equipped iPhone running iOS 16 or later. The companion tool is in [Orbit](https://ashimdey47.github.io/drive-3d-viewer/). You can test it now with **iPhone LiDAR scan → Try a room**. The example is simulated.

## Saving outdoor surveys

Keep the previous installation and back up your ZIPs and any Raw- folders in Files before updating. Use the same signing account and app identifier.

1. Select **Outside**, start the scan and wait for the LiDAR frame counter to rise.
2. Select **Save terrain ZIP → Save ZIP**. Alternatively open **Review & save** to check the start, middle and last frames first.
3. Keep the app open through the ZIP progress and verification. **Scan saved** shows the file name, size and location. Open **My scans** or **Share ZIP**. Review any warnings about incomplete motion or missing surface mesh.
4. If saving failed, open **My scans → Recover**. Select the unfinished Raw folder by date and ID. Make space for a second copy first. Recovery keeps the original folder, so retry only once per survey unless the first attempt fails.
5. If no manifest exists, choose **Recover terrain** only for outdoor scans. This can rebuild a description for matching 256 × 192 depth records with corresponding poses and a readable video. It cannot restore missing frames or complete an interrupted movie. It omits optional mesh data and room labels. Back up the original folder before removing anything.

## Install from a Windows PC

1. Use the unsigned `OrbitCapture.ipa` provided with this guide. To fetch the same build from GitHub, sign in, open the latest successful [Build Orbit Capture run](https://github.com/Ashimdey47/drive-3d-viewer/actions/workflows/orbit-capture.yml), and download the **Orbit-Capture-unsigned** artifact. Extract the outer ZIP once. Leave the IPA intact. If the artifact has expired, run **Build Orbit Capture** again from the repository’s Actions tab.
2. You can verify the original IPA with `Get-FileHash -Algorithm SHA256 .\OrbitCapture.ipa` in PowerShell. Compare it with SHA256.txt in that build.
3. Apple requires a signed app on your phone. One Windows option is [AltStore Classic’s official Windows setup guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows). This third-party installer uses your Apple account for personal signing. Review its terms before using it. Only enter credentials directly in the installer. Never send passwords or verification codes to anyone. Complete the phone trust and [Developer Mode steps](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/) for your device.
4. Save the IPA to the iPhone’s Files app using your preferred transfer method. With the phone connected to your PC and AltServer running, open AltStore Classic → My Apps → + and select the IPA. Allow the installation to finish. Keep AltServer available and [refresh before seven days](https://faq.altstore.io/altstore-classic/your-altstore) when using free signing. Opening the IPA by itself in Files will not install it.
5. The app has been compiled for a physical iPhone. Installation, sensor timing and recording quality still need a real-device check. No App Store listing, Apple signing identity or subscription is included.

## Record one continuous survey

- Obtain permission to record and remove private information from view. The ZIP includes colour video without sound, plus depth, colour samples, poses, accelerometer and gyroscope measurements. Your files stay on the phone until you choose to share them. A recipient can inspect all of these files.
- Back up existing ZIPs before installing an update. Allow camera and motion access. Select **Room** or **Outside**, keep the phone upright and tap **Start scan**. Confirm the frame counter advances.
- **Mesh on** shows the triangles reconstructed by [ARKit](https://developer.apple.com/documentation/arkit/visualizing-and-interacting-with-a-reconstructed-scene). Small and large features use the same surface representation. Capture draws no furniture boxes and provides no object locks. Steady affects the preview only. Switching the mesh off hides it without disabling the saved measurements.
- Follow each surface slowly from several positions. Aim at the wall and tap to refit its plan estimate if needed. Include the floor, ceiling and wall corners. Walk through doorways while recording with overlapping views on both sides. Revisit a known corner near the end. Avoid abrupt movements, glare, mirrors and blank walls where possible.
- Tap **Pause survey** to take a break. Keep the app open. Return to the same view, then tap **Continue survey**. This resumes the same local coordinate frame and active timeline. After tracking loss, face the previous area from the original position so Orbit can check overlap. If it cannot recover, finish the current survey and use Add scan ZIP and a shared wall to align the next one.
- Use **Rename / next room** for the current room and start another as you cross into a new space. Enter any room name. The label, camera path samples, and the start and end of each visit travel inside the same ZIP.
- Check the three view counters. They count candidate images with supporting depth, not a percentage of surface area. Scan the floor and ceiling deliberately in overlapping sweeps, including the centre from several positions. A view can still include furniture, reflections, fixtures or an incorrect level.
- Tap **Review & save**. Each room card shows sample colour images from the recorded depth frames. Tap a card to change its name. An empty panel means no suitable candidate was identified. Use **Go back → Continue survey** to add views before finishing. A missing-view warning also offers **Save anyway**.
- **Save ZIP** finalizes all rooms. Wait until the app finishes before leaving. Use **Share last scan** or Files → On My iPhone → Orbit Capture. Back up the original ZIP. The higher video bitrate uses more storage.
- There is no two-minute timer. Leave room for the working files plus the final ZIP. The app checks for 900 MB at startup and checks the available storage while recording. It can pause for low space, critical heat or tracking loss. Finish before leaving the app. A paused session is not a saved project and cannot resume after termination. A failed save may leave a Raw folder in Files.

## My scans and storage

Open **My scans · Storage** from the idle camera screen. Check the size, time and available storage. Tap a file to see room cards and share the original ZIP. Older Orbit files show sample frames from the start, middle and end. The small photos are previews. Full-resolution orthophotos are processed in Orbit.

To free space, back up and verify the original files first. Swipe left on one completed scan or choose **Delete all**. Confirm the count and size before accepting permanent deletion. This list covers regular .orbit.zip files inside the app's Documents folder. It excludes raw recovery folders, temporary files, other folders and external copies.

## Check a new installation

Walk slowly between two rooms, record past 2 minutes, pause and continue near the same door, then finish once. Check the ZIP in Orbit and compare a known wall length and ceiling height against independent measurements. Small or reflective objects, occluded faces, long routes and tracking errors can affect accuracy. Triangle coverage and point filtering cannot guarantee a noise-free or survey-grade result.

## Process in Orbit 3.20

1. Open **Files → iPhone LiDAR scan → Step by step → Open iPhone scan**. Choose the original ZIP. Orbit reads it on the device. Older Orbit Capture ZIPs and Z-up PLY point files in metres also work.
2. Review **Measured surface** when available. It shows the saved ARKit triangles. Choose **Save measured surface · PLY** to download them. Large meshes may need to be viewed on a computer. Switch to **3D points** to check the filtered cloud and **Top view** for coverage.
3. Choose **Detect surfaces** and inspect the suggested names. Orbit matches the saved camera path against room boundaries. If a room has several visits or the path is ambiguous, correct the name and select the iPhone marker under **Dimensions**. Check the floor and ceiling height in each room.
4. Open **Wall details → HD orthos**. Select a room, then any wall, floor or ceiling. **Save this PNG** keeps one image. **Room ZIP** and **All rooms ZIP** include the images, local scale files and placement.json. Grey areas are transparent in the exported PNG and indicate missing or obstructed views. The coverage percentage is the fraction of that fitted surface with matching observations. Check it separately from the live view count. HD pixel dimensions depend on room size and device memory. Source detail depends on distance, exposure, focus and camera coverage.
5. The scanner removes low-confidence and isolated returns before storage. Its smoothing uses nearby returns on the same depth surface. This filtering cannot be undone. **Point settings** in Orbit controls a second cleanup stage. Use Balanced as a starting point, Light for thin features or Strong for broad surfaces. Strong can remove real details. Use **Quick tools** for the original plan, orthophotos and LAS exports. Furniture estimates start off for 1.3 and later captures.
6. The cloud uses depth, poses and optional repeat-view alignment. The saved PLY uses the original ARKit mesh. Their geometry can differ slightly. Both are local to the survey. Confirm critical dimensions on site.

## Quick tools

- For a room, switch to **Plan**. Verify the estimated floor and choose the height where the plan cuts through the room. **Detect walls again** replaces edits. Select a wall, drag its ends, delete it, or use **Draw wall** and tap two points. Check the length shown. Set wall height and thickness before reviewing **Model**. Wall thickness is a user assumption. Furniture may look like a wall. Use **Openings** to check detected details. No structural properties are inferred.
- Outside, compare **Contours** and **Surface**. Change grid spacing and contour interval, then rebuild. Orbit takes low returns in each grid cell and joins nearby cells. This helps with small bare surfaces. Foliage and cars can still distort the terrain. Holes may remain. The iPhone does not measure ground hidden beneath vegetation.
- Choose **LAS** for a coloured point cloud, **DWG** or **DXF** for wall lines or elevation contours, **IFC** for a draft wall or terrain model, or **SKP** for SketchUp geometry. Click **Download file** for each output. **Open points in Orbit** loads the reconstructed LAS as a new local project. Save drawings before closing the Capture tool.
- The origin is local to the AR session. Measurements use metres in a right-handed, Z-up coordinate system. There is no GPS registration, automatic merging of separate scans or survey-grade accuracy guarantee. Verify dimensions and tie the work to control before using it for design. The scan tool uses no paid processing service. Orbit loads code libraries over the internet.

- In Orbit, start with **Point settings**. **Align repeated room views** uses small position and yaw adjustments constrained by observed walls. An improvement in the displayed fit measures consistency with those planes. Verify actual dimensions independently. Disable this option and rebuild to compare against recorded poses. Extra scans can be matched manually in the guided room builder.
- Verify wall endpoints, floor and wall height. In **Plan**, select a line and choose **Refit selected wall** to fit nearby observations again. Use Undo if the new fit is wrong. Review any affected wall details.
- Open **Orthos**. Small images are prepared automatically. Selecting a wall, floor or ceiling adds video colour when available. The checkerboard shows missing or obstructed views. Choose **Save PNG** for one transparent image, **Image + scale** for one package, or **All surfaces ZIP** for the full set. Each ZIP includes PNG images, local PGW world files and placement.json with metric directions and the lower-left corner of each plane. Missing surfaces are listed separately. Pixel size is a sampling interval. It does not establish accuracy. No geographic coordinates are assumed.

## Review wall details

1. Record both sides of each opening and keep its edges visible from several angles. Older 1.2 recordings may contain manually marked details. Version 1.3 leaves marking to post-processing.
2. For the guided workflow, choose Wall details, click a wall and check its orthophoto. Confirm only reliable proposals or draw new ones. The following controls are available in the original Quick tools workflow.
3. Open the original ZIP in Orbit. Check the wall layout and floor height in **Plan** first. Open **Openings**, switch walls with the arrows, and tap a numbered outline. Compare **Colour + edges** with **Depth**. Orange depth pixels indicate returns beyond the wall. Dark blue gaps have no reliable reading.
4. Cyan outlines are accepted automatically from multiple camera positions. Colour, a single viewpoint and missing depth alone cannot cut a hole. Review cyan results too, especially around reflective surfaces. Glass, mirrors, cabinets and fully closed doors can be ambiguous. A mark from the phone is applied only when it can be placed on a matching wall. Recreate missed marks by hand.
5. Adjust the type, position, dimensions and depth. Use **Create opening & lock** or the corresponding feature button. You can add a rectangle, circle or polygon. Tap successive corners and press **Finish** to close a polygon. Applied details must have separate bounding boxes. Check the wall face for recesses and projections. **Ignore** preserves the original wall. **Undo edit** reverses the last change.
6. **View 3D walls** shows the cut model. The ceiling is hidden by default. Use **Wall appearance & saved edits** to show it, select scan colours or save a review as JSON before closing the scan. Reopen the same ZIP and wall layout to load the review. Redetecting walls clears edits. Moving walls or changing floor or height can invalidate their details.
7. Room area, volume and doorway connections use closed wall lines. The plan sheet shows openings. DWG and DXF are plan lines. SKP contains the physical surfaces. IFC includes room spaces, wall meshes, and opening relationships. Check results independently before design or construction. Steps and equipment are simplified solids.

The scan guides are approximations. Verify sensor alignment on your device. Recordings and reviews stay on the device unless you share them. Only import ZIPs and review files from trusted sources.

## Build and file format

The read-only GitHub workflow runs `bash iphone/build.sh` on a standard macOS runner with the iPhoneOS SDK. It produces an unsigned arm64 IPA and SHA256.txt. The recorder source uses ARKit, AVFoundation, Core Motion and zlib.

An Orbit Capture v1 ZIP uses stored entries named manifest.json, depth.bin, poses.csv, imu.csv and video.mp4. Capture 1.3 timestamps count active seconds from the first AR frame and exclude pauses for every stream. A depth record starts with float64 seconds, sixteen column-major float32 camera-to-world matrix values, then float32 fx, fy, cx, cy in depth image pixels. Each row-major pixel contains little-endian uint16 millimetres, uint8 ARKit confidence and three sRGB bytes. Zero depth is invalid. The frame size is 88 + 6 × width × height bytes. Intrinsics in poses.csv refer to native camera pixels before video display rotation. The camera looks along local negative Z. Orbit converts AR world XYZ to X, −Z, Y.

Capture 1.3 and later record a part count, the number of rejected depth samples and a surfaceOnly flag in the manifest. When triangles are available, surfaces.ply stores the ARKit mesh in local Z-up metres. Registration can use surfaceMap wall observations. The archive switches to ZIP64 when a stream or offset exceeds the ZIP32 representation. Processing reads depth in bounded blocks and can increase point spacing for large sites. Export and transfer are constrained by available storage and device capabilities.

Run `node orbit-processing-test.mjs` and `node orbit-surfaces-test.mjs` with Node 22.12 or later for the synthetic depth, opening, volume and topology tests.
