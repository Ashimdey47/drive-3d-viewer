import cv2, rasterio, base64, json, numpy as np
from rasterio.transform import from_bounds
from pathlib import Path
from autodraw import read_job,wand,write_outputs
from tempfile import TemporaryDirectory
import ezdxf
def job(im):
    h,w = im.shape[:2]
    image = base64.b64encode(cv2.imencode('.png',im)[1]).decode()
    return dict(id="test",format="OrbitSelection1",image=image,box=[500000,2900000,500000+w*.05,2900000+h*.05],w=w,h=h,code="32646",layer="POND",color="rgb(6, 146, 177)",clicks=[[40,40,1]],tolerance=38,connect=4)
def run(j,out):
    path=out/"job.json"
    path.write_text(json.dumps(j))
    a,rgb,valid,crs,t=read_job(path)
    mask=wand(rgb,valid,a)
    write_outputs(out,a,mask,crs,t,'OpenCV')
    r=json.loads((out/"Orbit-result.json").read_text())
    assert np.array_equal(mask,np.frombuffer(base64.b64decode(r["mask"]),dtype='uint8').reshape(mask.shape))
    with rasterio.open(out/"selection.tif") as f:
        assert f.crs.to_epsg()==32646 and f.transform==t
    doc=ezdxf.readfile(out/"review.dxf")
    assert doc.units==6
    rows=list(doc.modelspace())
    assert all(x.closed and x.dxf.layer==a["layer"] for x in rows)
    return mask,rows
if __name__=="__main__":
    with TemporaryDirectory() as tmp:
        out=Path(tmp)
        im=np.zeros((120,160,3),np.uint8)
        im[20:100,20:140]=[154,67,20]
        im[55:75,55:75]=0
        m,rows=run(job(im),out)
        assert len(rows)==2 and m[40,40] and not m[60,60] and not m[15,20]
        assert rows[0].dxf.layer=='POND'
        print("Passed OpenCV, Rasterio/GDAL, Shapely, mask return, editable ezdxf rings and CRS.")
