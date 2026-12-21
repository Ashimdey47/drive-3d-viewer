"""Orbit AutoDraw local, file-only selection helper. No server, uploads or model downloads."""
import argparse
import base64
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
import cv2
import numpy as np
import ezdxf
import rasterio
from rasterio.features import shapes
from rasterio.transform import from_bounds
from shapely.geometry import shape
from shapely import make_valid, get_parts

def require(ok, message):
    if not ok:
        raise ValueError(message)

def read_job(path):
    require(path.stat().st_size < 32000000, "Select a single Orbit job.")
    job = json.loads(path.read_text(encoding="utf-8-sig"))
    require(job.get("format") == "OrbitSelection1", "Choose a job made with Save job.")
    w, h = job["w"], job["h"]
    require(all(type(i) is int and 0 < i <= 2048 for i in (w,h)), "Invalid photo dimensions.")
    x,y,X,Y = job["box"]
    require(all(math.isfinite(i) for i in (x,y,X,Y)) and x<X and y<Y, "Invalid coordinates.")
    crs = rasterio.crs.CRS.from_epsg(int(job["code"]))
    require(crs.is_projected and abs(crs.linear_units_factor[1]-1)<1e-8, "Expected a projected metre grid.")
    require(0 < len(job["clicks"]) <= 200 and all(0<=u<w and 0<=v<h and s in (0,1) for u,v,s in job["clicks"]), "Invalid prompts.")
    raw = base64.b64decode(job.pop("image"), validate=True)
    require(raw[:8]==b"\x89PNG\r\n\x1a\n" and int.from_bytes(raw[16:20],"big")==w and int.from_bytes(raw[20:24],"big")==h, "Invalid PNG.")
    im = cv2.imdecode(np.frombuffer(raw,dtype=np.uint8),cv2.IMREAD_UNCHANGED)
    require(im is not None and im.dtype==np.uint8 and im.shape[:2]==(h,w), "Cannot decode photo.")
    valid = im[:,:,3]>0 if im.shape[2]==4 else np.ones((h,w),bool)
    rgb = cv2.cvtColor(im,cv2.COLOR_BGRA2RGB if im.shape[2]==4 else cv2.COLOR_BGR2RGB)
    return job, rgb, valid, crs, from_bounds(x,y,X,Y,w,h)

def wand(rgb, valid, job):
    lab = cv2.cvtColor(cv2.GaussianBlur(rgb,(5,5),1.1),cv2.COLOR_RGB2LAB)
    tol = min(130,max(1,int(job["tolerance"])))
    delta = (tol, max(3,int(tol*.42)), max(3,int(tol*.42)))
    chosen = np.zeros_like(valid)
    for u,v,sign in job["clicks"]:
        border = np.pad((~valid).astype(np.uint8),1,constant_values=1)
        cv2.floodFill(lab,border,(int(u),int(v)),(0,0,0),delta,delta,
                      cv2.FLOODFILL_FIXED_RANGE|cv2.FLOODFILL_MASK_ONLY|(255<<8)|(8 if job["connect"]==8 else 4))
        pix = border[1:-1,1:-1]==255
        if sign:
            chosen |= pix
        else:
            chosen &= ~pix
    return chosen

def local_models(rgb, job, sam_path, detector, prompt):
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    from PIL import Image
    from transformers import Sam2Model, Sam2Processor
    image = Image.fromarray(rgb)
    options = dict(local_files_only=True,trust_remote_code=False)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    boxes = None
    if detector:
        from transformers import AutoProcessor, AutoModelForZeroShotObjectDetection
        processor = AutoProcessor.from_pretrained(detector,**options)
        model = AutoModelForZeroShotObjectDetection.from_pretrained(detector,use_safetensors=True,**options).to(device).eval()
        query = (prompt or job["layer"]).lower().strip().rstrip(".")+"."
        inputs = processor(images=image,text=query,return_tensors="pt").to(device)
        with torch.inference_mode():
            out = model(**inputs)
        det = processor.post_process_grounded_object_detection(out, inputs.input_ids,threshold=.35,text_threshold=.25,target_sizes=[image.size[::-1]])[0]
        boxes = det["boxes"].detach().cpu().tolist()[:32]
        require(boxes, "Detector found no candidates. Try a different description or use clicks.")
        del model,processor,out,inputs
    processor = Sam2Processor.from_pretrained(sam_path,**options)
    model = Sam2Model.from_pretrained(sam_path,use_safetensors=True,**options).to(device).eval()
    prompts = dict(input_boxes=[boxes]) if boxes else dict(input_points=[[[[x,y] for x,y,_ in job["clicks"]]]],input_labels=[[[s for _,_,s in job["clicks"]]]])
    inputs = processor(images=image,return_tensors="pt",**prompts).to(device)
    with torch.inference_mode():
        out = model(**inputs)
    masks = processor.post_process_masks(out.pred_masks.cpu(),inputs["original_sizes"].cpu())[0]
    ids = out.iou_scores[0].argmax(-1).cpu()
    return masks[torch.arange(len(ids)),ids].bool().any(0).numpy()

def cloud_gate(path, job, crs, transform, low, high):
    # Crop in PDAL before reading local point returns. Only occupied cells
    # with measured ground and non-ground support can pass the height filter.
    import laspy
    require(path.suffix.lower() in (".las",".laz") and path.is_file(), "Choose a LAS/LAZ survey.")
    with laspy.open(path) as las:
        source = las.header.parse_crs()
        require(source and source.to_epsg()==int(job["code"]), "Cloud and photo CRS must match.")
    exe = shutil.which("pdal")
    require(exe, "Install PDAL with its LAS reader for this optional filter.")
    x,y,X,Y = job["box"]
    with tempfile.TemporaryDirectory() as tmp:
        clipped = Path(tmp)/"window.las"
        pipeline = [{"type":"readers.las","filename":str(path.resolve())},
                    {"type":"filters.crop","bounds":f"([{x},{X}],[{y},{Y}])"},
                    {"type":"writers.las","filename":str(clipped),"forward":"all"}]
        subprocess.run([exe,"pipeline","--stdin"],input=json.dumps({"pipeline":pipeline}),check=True,text=True)
        h,w = job["h"],job["w"]
        size = max(1,round(.5/transform.a))
        W = math.ceil(w/size)
        ground = np.full(math.ceil(h/size)*W,np.inf)
        top = np.full_like(ground,-np.inf)
        with laspy.open(clipped) as src:
            for pts in src.chunk_iterator(250000):
                c,r = (~transform)*(np.asarray(pts.x),np.asarray(pts.y))
                ok = (r>=0)&(c>=0)&(r<h)&(c<w)
                cells = (r[ok]//size).astype(int)*W+(c[ok]//size).astype(int)
                z = np.asarray(pts.z)[ok]
                g = np.asarray(pts.classification)[ok]==2
                np.minimum.at(ground,cells[g],z[g])
                np.maximum.at(top,cells,z)
        dz = top-ground
        require(np.isfinite(dz).any(), "No classified ground in this window.")
        return ((dz>=low)&(dz<=high)).reshape(-1,W).repeat(size,0).repeat(size,1)[:h,:w]

def write_outputs(directory,job,mask,crs,transform,method):
    raster = mask.astype("uint8")
    with rasterio.open(directory/"selection.tif","w",driver="GTiff",width=job["w"],height=job["h"],count=1,dtype="uint8",crs=crs,transform=transform,nodata=0,compress="deflate") as ds:
        ds.write(raster,1)
    doc = ezdxf.new("R2018",units=6)
    layer = job["layer"]
    require(isinstance(layer,str) and 0<len(layer)<256 and not re.search(r'[<>/\\":;?*|=\x00-\x1f]',layer), "Invalid CAD layer.")
    if layer not in doc.layers:
        doc.layers.add(layer)
    col = re.findall(r"\d+",str(job.get("color","")))
    if len(col)==3:
        doc.layers.get(layer).rgb = tuple(map(int,col))
    space = doc.modelspace()
    count = 0
    tolerance = min(20,max(0,float(job.get("epsilon",.1))))
    for geom,_ in shapes(raster,mask=mask,transform=transform,connectivity=4):
        for obj in get_parts(make_valid(shape(geom))):
            if obj.geom_type!="Polygon" or obj.area<=0:
                continue
            simple = obj.simplify(tolerance,preserve_topology=True)
            for ring in [simple.exterior,*simple.interiors]:
                space.add_lwpolyline(list(ring.coords)[:-1],close=True,dxfattribs={"layer":layer})
            count += 1
            require(count<20000,"Too many fragments. Refine the selection.")
    require(count,"No usable objects found.")
    doc.saveas(directory/"review.dxf")
    result = {k:job[k] for k in ("id","layer","code","w","h","box")}
    result.update(format="OrbitResult1",mask=base64.b64encode(raster.tobytes()).decode("ascii"),method=method)
    (directory/"Orbit-result.json").write_text(json.dumps(result),encoding="utf-8")
    print(f"{count} polygons for review. Load Orbit-result.json in the same AutoDraw session.")
    print(directory)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("job",type=Path)
    p.add_argument("--sam",type=Path)
    p.add_argument("--dino",type=Path)
    p.add_argument("--prompt")
    p.add_argument("--cloud",type=Path)
    p.add_argument("--height",nargs=2,type=float,default=[2,60])
    args = p.parse_args()
    require(not args.dino or args.sam, "Use a local SAM 2 checkpoint to turn detector boxes into masks.")
    job,rgb,valid,crs,transform = read_job(args.job)
    mask = local_models(rgb,job,args.sam,args.dino,args.prompt) if args.sam else wand(rgb,valid,job)
    method = "Grounding DINO + SAM 2" if args.dino else "SAM 2" if args.sam else "OpenCV"
    mask &= valid
    if args.cloud:
        mask &= cloud_gate(args.cloud,job,crs,transform,*args.height)
        method += " + PDAL"
    require(mask.any(), "No matching pixels. Check your prompts and height filter.")
    directory = Path(tempfile.mkdtemp(prefix="Orbit-review-",dir=args.job.resolve().parent))
    write_outputs(directory,job,mask,crs,transform,method)

if __name__=="__main__":
    main()
