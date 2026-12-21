# Orbit AutoDraw 3.28

## Draw a feature

1. Open an orthomosaic in Orbit and choose **Create CAD**. Use a north-up RGB GeoTIFF with a projected metre CRS, a known EPSG code and pixel-area coordinates. Check the scale, CRS, date and control points before combining surveys.
2. Choose the feature to draw. The swatch shows the target layer. **Load DWG** imports a local DWG or DXF library. Orbit can also pick up a local CESTA symbols DWG from the project folder. Verify the matched name, colour, block and hatch. When several hatches share a layer, AutoDraw offers the first supported pattern.
3. Zoom into the object. Under **Smart select** click inside the roof, pond or road. Mint shows selected pixels. Gold shows the outline. Change tolerance and choose **Retry** to rerun the last selection. Use **Add** for missed pixels, **Remove** to cut away unwanted pixels or **Intersect** to retain only the overlap.
4. Drag with **Smart brush** to sample several colours. Use **Edge brush** or **Lasso** for exact edits, or switch to **Area** for a straight-sided manual polygon. Undo and redo in the side panel act on the current selection. Undo on the map acts on the drawing.
5. In **Refine selection**, set the minimum polygon area and simplification distance in metres. Use **Fill holes** for small gaps. Preserve courtyards and islands. Clear and choose a larger pixel window before starting again if a feature touches the dashed border. Large features can be traced manually.
6. Choose **Preview CAD**. Inspect each yellow outline, then choose **Approve** or **Skip**. Only approved candidates enter the drawing. **Edit** lets you drag vertices. Approvals protect geometry from automatic regeneration. **Mark this layer reviewed** protects all of its current objects. Explicit edits, deletion, Undo and Resume can change them.
7. Use **Survey checks & quantities** to review geometry and export the CSV or GeoJSON. Use **Layers and download** for individual CAD files. The visible layers determine exported content. **Save draft** records the drawing, including hidden layers and observations. Pending selections and review queues are temporary. Reopen the same TIFF, choose **Resume**, and reload the same custom block library before exporting.

## Other workflows

- **Find candidates** uses the overview image and prepared heights if available. Verify every suggestion. Roof outlines can differ from ground footprints. Crown centres can differ from trunk locations. A water mask indicates visible water. It cannot establish depth or a legal boundary.
- **Trace corridor** follows a dragged guide and estimates a centreline and two edges from colour changes. Use short stretches and check shadows, branches and junctions. Use Line for a single wall or fence and Point to place a symbol.
- Under **Survey heights & full drawing**, choose matching ground and upper surfaces or add supported cloud or model data. Choose **Prepare heights for selection** to use elevation filters without regenerating geometry. Verify vertical units and datum. For contours and spot levels use a checked ground grid, choose the relevant feature, then **Find candidates**. Check the whole batch before approval.
- **Generate full draft** retains the earlier multi-layer method for an initial pass. Review its output. Repeating it may replace unreviewed automatic suggestions.
- DWG and DXF include editable rings. Check hatch appearance in the target CAD software. KML and GeoJSON use geographic coordinates. IFC and SKP export is disabled for objects with inner rings until those openings can be represented properly.

## Optional local processing

The browser has its own independent pixel selector. It does not use Python or download neural models. This helper works with one photo window and its wand prompts at a time.

On Windows with Python 3.12, prepare this folder once.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe test_autodraw.py
```

Use **Desktop processing → Save job** after a wand click. Leave the current photo and selection open. Open **Run AutoDraw.cmd**, choose the job, then use **Load result** to open the new Orbit-result.json beside the job. Review it on the map. The helper also writes selection.tif and review.dxf. This DXF contains the selected rings only. Use Orbit for the complete sheet and blocks. Jobs contain georeferenced imagery. Store them with your private survey files.

The base helper uses [OpenCV](https://github.com/opencv/opencv) for fixed-range flood filling, [Rasterio](https://github.com/rasterio/rasterio) with [GDAL](https://gdal.org/en/stable/license.html) for raster coordinates, polygonization and GeoTIFF, [Shapely](https://github.com/shapely/shapely) for topology and [ezdxf](https://github.com/mozman/ezdxf) for review drawings. Orbit uses [nasjidwg](https://github.com/NASJI-Packages/nasjidwg) for browser CAD.

## Optional integrations for advanced users

These are separate from the tested base installation. They require compatible local dependencies. No model files or external services are bundled.

- Install a compatible PyTorch, Pillow, torchvision and Transformers environment supporting [SAM 2](https://huggingface.co/docs/transformers/en/model_doc/sam2) and [Grounding DINO](https://huggingface.co/docs/transformers/en/model_doc/grounding-dino). Supply complete local model folders with safetensors. Check the model cards and terms for [SAM 2.1 Tiny](https://huggingface.co/facebook/sam2.1-hiera-tiny) and [Grounding DINO Tiny](https://huggingface.co/IDEA-Research/grounding-dino-tiny) before obtaining weights. SAM uses wand clicks. Detector mode instead sends up to 32 boxes to SAM and combines their masks. Review individual components in Orbit.
- Optional height filtering requires [PDAL](https://github.com/PDAL/PDAL) on PATH and laspy, lazrs and pyproj. The local LAS or LAZ must match the survey CRS and have class 2 ground points. The filter uses the difference between the highest and lowest measured ground-supported returns per cell. Check sparse coverage.
- Example calls from the prepared Python environment follow.

```powershell
python autodraw.py Orbit-selection.json --sam C:\Models\sam2
python autodraw.py Orbit-selection.json --sam C:\Models\sam2 --dino C:\Models\dino --prompt "building roof"
python autodraw.py Orbit-selection.json --cloud C:\Survey\classified.laz --height 2 30
```

## Verification

From the repository root run `node tests/autodraw-328.mjs`, `node tests/layers-327.mjs` and `node tests/offline-326.mjs`. The new test checks an original-resolution window, projection mismatches, connected colour selection, brush editing, inner rings, terrain lines, guided tracing and review before insertion. The Python test uses a synthetic raster and reads back both the GeoTIFF and DXF.

This release does not include custom model training, unattended whole-site recognition, full template attribute reproduction, automatic survey registration or a certified accuracy assessment. Check all draft geometry before professional use.
