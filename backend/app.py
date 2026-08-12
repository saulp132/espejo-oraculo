"""Motor local del Espejo Oráculo: WebSocket + UniFace por módulos."""
from __future__ import annotations
import asyncio, json, os, time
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
    emotion:Any=None; spoofer:Any=None; recognizer:Any=None; landmarker:Any=None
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
    setattr(models,name,value);return value

def norm_point(p,w,h):return [round(float(p[0])/w,4),round(float(p[1])/h,4)]
def face_json(face,w,h):
    b=[float(x) for x in face.bbox]
    return {"bbox":[round(b[0]/w,4),round(b[1]/h,4),round(b[2]/w,4),round(b[3]/h,4)],"landmarks":[norm_point(p,w,h) for p in getattr(face,"landmarks",[])],"confidence":float(face.confidence)}

class Session:
    def __init__(self):
        self.reference=None;self.last_detection=0.;self.face=None
        self.age_samples=[];self.sex_samples=[];self.demographic_lock=None
    def analyze(self,image:np.ndarray,modules:list[str]):
        h,w=image.shape[:2];out={"face":None,"mode":"uniface","timestamp":time.time()}
        detector=load("detector");faces=detector.detect(image);face=max(faces,key=lambda f:(f.bbox[2]-f.bbox[0])*(f.bbox[3]-f.bbox[1])) if faces else None
        if not face:return out
        out["face"]=face_json(face,w,h);x1,y1,x2,y2=np.clip(np.asarray(face.bbox,dtype=int),[0,0,0,0],[w,h,w,h]);crop=image[y1:y2,x1:x2]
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
                    out.update(self.demographic_lock);out["demographic_locked"]=True
                else:
                    out["demographic_locked"]=False
                    out["demographic_progress"]=len(self.age_samples)/12
            if "gaze" in modules and crop.size:
                r=load("gaze").estimate(crop);out["gaze"]={"pitch":float(r.pitch),"yaw":float(r.yaw)}
            if "pose" in modules and crop.size:
                r=load("pose").estimate(crop);out["pose"]={"pitch":float(r.pitch),"yaw":float(r.yaw),"roll":float(r.roll)}
            if "emotion" in modules:
                r=load("emotion").predict(image,face);out["emotion"]=str(r.emotion);out["emotion_confidence"]=float(r.confidence)
            if "liveness" in modules:
                r=load("spoofer").predict(image,face.bbox);out["liveness"]={"is_real":bool(r.is_real),"confidence":float(r.confidence)}
            if "recognition" in modules:
                emb=load("recognizer").get_normalized_embedding(image,face.landmarks)
                if self.reference is None:self.reference=emb;out["match"]=1.0
                else:out["match"]=float(np.dot(self.reference,emb)/(np.linalg.norm(self.reference)*np.linalg.norm(emb)+1e-9))
            # Indicador de encuadre, no Face Image Quality Assessment.
            out["framing"]=round(min(1.,max(0.,(x2-x1)*(y2-y1)/(w*h)*3.2)),3)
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
                data=json.loads(message["text"]);modules=data.get("modules",modules);continue
            raw=message.get("bytes");
            if not raw:continue
            frame=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)
            if frame is None:continue
            result=await asyncio.to_thread(session.analyze,frame,modules)
            await ws.send_json(result)
    except WebSocketDisconnect:pass
    finally:session.reference=None
