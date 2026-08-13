"""Motor local del Espejo Oráculo: WebSocket + UniFace por módulos."""
from __future__ import annotations
import asyncio, base64, json, os, time
from dataclasses import dataclass, field
from typing import Any
import cv2
import numpy as np
from collections import Counter
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

app=FastAPI(title="Espejo Oráculo",version="0.1.0")
app.add_middleware(CORSMiddleware,allow_origins=["http://127.0.0.1:5173","http://localhost:5173"],allow_methods=["*"],allow_headers=["*"])

@dataclass
class Models:
    detector:Any=None; age_gender:Any=None; gaze:Any=None; pose:Any=None
    emotion:Any=None; spoofer:Any=None; recognizer:Any=None; landmarker:Any=None; quality:Any=None; parser:Any=None
    locks:dict[str,asyncio.Lock]=field(default_factory=dict)

models=Models()

def load(name:str):
    """Carga perezosa: cada modelo aparece solo cuando la narrativa lo necesita."""
    value=getattr(models,name,None)
    if value is not None:return value
    if name=="detector":
        from uniface.detection import RetinaFace; value=RetinaFace()
    elif name=="age_gender":
        from uniface.attribute import AgeGender; value=AgeGender()
    elif name=="gaze":
        from uniface.gaze import MobileGaze; value=MobileGaze()
    elif name=="pose":
        from uniface.headpose import HeadPose; value=HeadPose()
    elif name=="emotion":
        from uniface.attribute import Emotion; value=Emotion()
    elif name=="spoofer":
        from uniface.spoofing import MiniFASNet; value=MiniFASNet()
    elif name=="recognizer":
        from uniface.recognition import ArcFace; value=ArcFace()
    elif name=="landmarker":
        from uniface.landmark import Landmark106; value=Landmark106()
    elif name=="quality":
        from uniface.quality import EDifFIQA; value=EDifFIQA()
    elif name=="parser":
        from uniface.parsing import BiSeNet; value=BiSeNet()
    setattr(models,name,value);return value

def norm_point(p,w,h):return [round(float(p[0])/w,4),round(float(p[1])/h,4)]
def face_json(face,w,h):
    b=[float(x) for x in face.bbox]
    return {"bbox":[round(b[0]/w,4),round(b[1]/h,4),round(b[2]/w,4),round(b[3]/h,4)],"landmarks":[norm_point(p,w,h) for p in getattr(face,"landmarks",[])],"confidence":float(face.confidence)}

def head_pose_cube_points(yaw,pitch,roll,bbox,w,h):
    """Misma proyección utilizada por uniface.draw.draw_head_pose_cube."""
    x1,y1,x2,y2=map(float,bbox);half=(x2-x1)*.5;yr,pr,rr=np.radians([-yaw,pitch,roll])
    cy,sy=np.cos(yr),np.sin(yr);cp,sp=np.cos(pr),np.sin(pr);cr,sr=np.cos(rr),np.sin(rr)
    ex=np.array([cy*cr,cp*sr+cr*sp*sy]);ey=np.array([-cy*sr,cp*cr-sp*sy*sr]);ez=np.array([sy,-cy*sp]);center=np.array([(x1+x2)*.5,(y1+y2)*.5])
    points=[center+half*v for v in (-ex-ey-ez,+ex-ey-ez,+ex+ey-ez,-ex+ey-ez,-ex-ey+ez,+ex-ey+ez,+ex+ey+ez,-ex+ey+ez)]
    return [[float(p[0])/w,float(p[1])/h] for p in points]

def gaze_arrow_points(pitch,yaw,bbox,w,h):
    """Misma proyección utilizada por uniface.draw.draw_gaze."""
    x1,y1,x2,y2=map(float,bbox);cx=(x1+x2)*.5;cy=(y1+y2)*.5;length=x2-x1
    dx=-length*np.sin(yaw)*np.cos(pitch);dy=-length*np.sin(pitch)
    return {"start":[cx/w,cy/h],"end":[(cx+dx)/w,(cy+dy)/h]}

class Session:
    def __init__(self):
        self.reset()

    def reset(self):
        """Olvida por completo una visita, sin descargar los modelos compartidos."""
        self.reference=None;self.last_detection=0.;self.face=None
        self.age_samples=[];self.sex_samples=[];self.demographic_lock=None;self.gaze_ema=None;self.segmentation=None;self.smile_frames=0
        from uniface.tracking import BYTETracker
        self.tracker=BYTETracker(track_thresh=.5,track_buffer=30)

    @staticmethod
    def in_participant_zone(face,w,h):
        """Zona central suficientemente amplia para una instalación frente a cámara."""
        x1,y1,x2,y2=map(float,face.bbox);cx=(x1+x2)*.5/w;cy=(y1+y2)*.5/h
        return .29<=cx<=.71 and .19<=cy<=.81

    def analyze(self,image:np.ndarray,modules:list[str]):
        h,w=image.shape[:2];out={"face":None,"mode":"uniface","timestamp":time.time(),"frame_aspect":w/h,"face_count":0,"eligible_face_count":0}
        detector=load("detector");faces=detector.detect(image)
        detections=np.array([[*f.bbox,float(f.confidence)] for f in faces],dtype=np.float32) if faces else np.empty((0,5),dtype=np.float32)
        tracks=self.tracker.update(detections)
        eligible=[face for face in faces if self.in_participant_zone(face,w,h)]
        out["face_count"]=len(faces);out["eligible_face_count"]=len(eligible)
        # La instalación sólo entrega una cara a los módulos cuando hay una persona
        # inequívoca dentro de la guía central.
        face=eligible[0] if len(eligible)==1 else None
        if not face:return out
        out["face"]=face_json(face,w,h)
        if len(tracks):
            fb=np.asarray(face.bbox,float);ious=[]
            for tr in tracks:
                ix1,iy1=max(fb[0],tr[0]),max(fb[1],tr[1]);ix2,iy2=min(fb[2],tr[2]),min(fb[3],tr[3]);inter=max(0,ix2-ix1)*max(0,iy2-iy1);union=(fb[2]-fb[0])*(fb[3]-fb[1])+(tr[2]-tr[0])*(tr[3]-tr[1])-inter;ious.append(inter/(union+1e-9))
            best=tracks[int(np.argmax(ious))];out["face"]["track_id"]=int(best[4])
        x1,y1,x2,y2=np.clip(np.asarray(face.bbox,dtype=int),[0,0,0,0],[w,h,w,h]);crop=image[y1:y2,x1:x2]
        try:
            if "landmarks" in modules:
                dense=load("landmarker").get_landmarks(image,face.bbox)
                out["face"]["landmarks"]=[norm_point(p,w,h) for p in dense]
                out["face"]["landmark_count"]=len(dense)
            if "age_gender" in modules:
                if self.demographic_lock is None:
                    r=load("age_gender").predict(image,face)
                    self.age_samples.append(int(r.age));self.sex_samples.append(str(r.sex))
                    # Una mediana resiste mejor predicciones aisladas que un promedio.
                    if len(self.age_samples)>=12:
                        self.demographic_lock={
                            "age":int(round(float(np.median(self.age_samples)))),
                            "sex":Counter(self.sex_samples).most_common(1)[0][0],
                        }
                if self.demographic_lock:
                    out.update(self.demographic_lock);out["demographic_locked"]=True;out["demographic_method"]="median_age_majority_sex_12_frames"
                else:
                    out["demographic_locked"]=False
                    out["demographic_progress"]=len(self.age_samples)/12
            if "gaze" in modules and crop.size:
                r=load("gaze").estimate(crop);current=np.array([float(r.pitch),float(r.yaw)])
                self.gaze_ema=current if self.gaze_ema is None else self.gaze_ema*.72+current*.28
                gp,gy=map(float,self.gaze_ema);out["gaze"]={"pitch":gp,"yaw":gy,"arrow":gaze_arrow_points(gp,gy,face.bbox,w,h)}
            if "pose" in modules and crop.size:
                r=load("pose").estimate(crop);out["pose"]={"pitch":float(r.pitch),"yaw":float(r.yaw),"roll":float(r.roll),"cube":head_pose_cube_points(r.yaw,r.pitch,r.roll,face.bbox,w,h)}
            if "emotion" in modules:
                r=load("emotion").predict(image,face);out["emotion"]=str(r.emotion);out["emotion_confidence"]=float(r.confidence)
                # En cámaras web una sonrisa suele repartirse entre "Happy" y
                # "Neutral"; una lectura aislada fuerte no es tan fiable como
                # varias lecturas consecutivas moderadas.
                is_smiling=str(r.emotion).lower() in ("happy","happiness") and float(r.confidence)>=.28
                self.smile_frames=self.smile_frames+1 if is_smiling else 0
                out["smile_progress"]=min(self.smile_frames/3,1.0)
                should_segment=self.smile_frames>=3 or "parse" in modules
                if self.segmentation is None and should_segment and crop.size:
                    mask=load("parser").parse(crop)
                    from uniface.draw import FACE_PARSING_COLORS
                    palette=np.asarray(FACE_PARSING_COLORS,dtype=np.uint8)
                    bgr=palette[np.clip(mask,0,len(palette)-1)];rgba=cv2.cvtColor(bgr,cv2.COLOR_BGR2BGRA);rgba[:,:,3]=np.where(mask>0,145,0).astype(np.uint8)
                    ok,png=cv2.imencode('.png',rgba)
                    if ok:self.segmentation='data:image/png;base64,'+base64.b64encode(png).decode('ascii')
                if self.segmentation:out["segmentation"]={"image":self.segmentation,"bbox":out["face"]["bbox"],"model":"BiSeNet-19"}
            if "liveness" in modules:
                r=load("spoofer").predict(image,face.bbox);out["liveness"]={"is_real":bool(r.is_real),"confidence":float(r.confidence)}
            if "recognition" in modules:
                emb=load("recognizer").get_normalized_embedding(image,face.landmarks)
                if self.reference is None:self.reference=emb;out["match"]=1.0
                else:out["match"]=float(np.dot(self.reference,emb)/(np.linalg.norm(self.reference)*np.linalg.norm(emb)+1e-9))
            if "quality" in modules:
                out["quality"]={"score":float(load("quality").predict(image,face.landmarks).score),"model":"eDifFIQA"}
        except Exception as exc:out["warning"]=f"{type(exc).__name__}: {exc}"
        return out

@app.get("/api/health")
def health():
    try:import uniface;version=getattr(uniface,"__version__","installed")
    except Exception:version=None
    return {"ok":True,"uniface":version,"models":[k for k in vars(models) if getattr(models,k,None) and k!="locks"]}

@app.websocket("/ws/vision")
async def vision(ws:WebSocket):
    await ws.accept();session=Session();modules=["detect"]
    try:
        while True:
            message=await ws.receive()
            if message.get("text"):
                data=json.loads(message["text"])
                if data.get("type")=="reset":
                    session.reset();modules=["detect"]
                else:
                    modules=data.get("modules",modules)
                continue
            raw=message.get("bytes");
            if not raw:continue
            frame=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)
            if frame is None:continue
            result=await asyncio.to_thread(session.analyze,frame,modules)
            await ws.send_json(result)
    except WebSocketDisconnect:pass
    finally:session.reset()
