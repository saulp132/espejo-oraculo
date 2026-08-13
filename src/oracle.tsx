import {useCallback,useEffect,useRef,useState} from 'react';

type Face={bbox:number[];landmarks:number[][];confidence:number;landmark_count?:number;track_id?:number};
type Vision={face:Face|null;face_count?:number;eligible_face_count?:number;age?:number;sex?:string;pose?:{pitch:number;yaw:number;roll:number;cube?:number[][]};emotion?:string;emotion_confidence?:number;segmentation?:{image:string;bbox:number[];model:string};quality?:{score:number;model:string};demographic_locked?:boolean;demographic_progress?:number;frame_aspect?:number;mode:string};
type Scene={id:string;lines:string[];instruction?:string;duration:number;analysis:string[];sequenceOnce?:boolean;lineDuration?:number};

const scenes:Scene[]=[
 {id:'presence',lines:['Mmmh… capturando tu reflejo.'],instruction:'Permanece frente al espejo',duration:4000,analysis:['detect']},
 {id:'geometry',lines:['Analizando tu rostro…','Mmmh… interesante.'],instruction:'Mira al centro y permanece quieto',duration:6000,analysis:['detect','landmarks'],sequenceOnce:true,lineDuration:3000},
 {id:'pose',lines:['Necesito más información de tu rostro.'],instruction:'Izquierda · derecha · centro',duration:20000,analysis:['detect','pose']},
 {id:'expression',lines:['Hay algo más que debo observar… Tu sonrisa…'],instruction:'Sonríe para revelar las regiones que observa la IA',duration:8000,analysis:['detect','emotion']},
 {id:'reveal',lines:['Leyendo proporciones…','Comparando patrones aprendidos…','Observando las huellas del tiempo…','Permanece frente al cristal'],duration:16000,analysis:['detect','age_gender','quality'],sequenceOnce:true,lineDuration:2000}
];

const empty:Vision={face:null,mode:'offline'};
const ACTIVE_SCENES=scenes.length;

export function Oracle(){
 const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null),ws=useRef<WebSocket|null>(null);
 const presenceStart=useRef<number|null>(null),startedRef=useRef(false),captureRef=useRef(false),captureTimer=useRef<number>();
 const pausedRef=useRef(false),timeline=useRef({key:'',elapsed:0,last:0});
 const [started,setStarted]=useState(false),[capturing,setCapturing]=useState(false),[camera,setCamera]=useState(false),[sceneIndex,setSceneIndex]=useState(0),[sceneElapsed,setSceneElapsed]=useState(0),[vision,setVision]=useState<Vision>(empty),[engineReady,setEngineReady]=useState(false),[engineError,setEngineError]=useState(''),[presenceProgress,setPresenceProgress]=useState(0),[pausedMultiple,setPausedMultiple]=useState(false),[muted,setMuted]=useState(false),[viewport,setViewport]=useState({w:innerWidth,h:innerHeight});
 const scene=scenes[sceneIndex];
 const progress=started?((sceneIndex+1)/ACTIVE_SCENES)*100:0;
 const currentLine=scene.sequenceOnce?Math.min(Math.floor(sceneElapsed/(scene.lineDuration??5200)),scene.lines.length-1):Math.floor(sceneElapsed/(scene.lineDuration??5200))%scene.lines.length;
 const forceSegmentation=scene.id==='expression'&&sceneElapsed>=4000;
 const showReveal=scene.id==='reveal'&&sceneElapsed>=8000;

 useEffect(()=>{const resize=()=>setViewport({w:innerWidth,h:innerHeight});addEventListener('resize',resize);return()=>removeEventListener('resize',resize)},[]);
 useEffect(()=>{begin();return()=>{window.clearTimeout(captureTimer.current);ws.current?.close();const stream=video.current?.srcObject as MediaStream|null;stream?.getTracks().forEach(track=>track.stop())}},[]);
 useEffect(()=>{pausedRef.current=pausedMultiple},[pausedMultiple]);

 const speak=useCallback((text:string)=>{if(muted||!('speechSynthesis'in window))return;speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='es-ES';utterance.rate=.82;utterance.pitch=.72;utterance.volume=.65;speechSynthesis.speak(utterance)},[muted]);
 const resetExperience=useCallback(()=>{
   window.speechSynthesis?.cancel();window.clearTimeout(captureTimer.current);
   presenceStart.current=null;startedRef.current=false;captureRef.current=false;timeline.current={key:'',elapsed:0,last:0};
   if(ws.current?.readyState===WebSocket.OPEN)ws.current.send(JSON.stringify({type:'reset'}));
   setStarted(false);setCapturing(false);setSceneIndex(0);setSceneElapsed(0);setPresenceProgress(0);setPausedMultiple(false);setVision(empty);
 },[]);
 const next=useCallback(()=>{if(pausedRef.current)return;timeline.current={key:'',elapsed:0,last:0};setSceneElapsed(0);setSceneIndex(index=>Math.min(index+1,ACTIVE_SCENES-1))},[]);

 // Un reloj acumulado permite detener exactamente cada escena cuando hay dos personas.
 useEffect(()=>{
   if(!started||!engineReady)return;
   const key=`${sceneIndex}`;
   if(timeline.current.key!==key){timeline.current={key,elapsed:0,last:performance.now()};setSceneElapsed(0)}
   const id=window.setInterval(()=>{const now=performance.now(),clock=timeline.current;if(!pausedRef.current)clock.elapsed+=now-clock.last;clock.last=now;setSceneElapsed(clock.elapsed)},100);
   return()=>window.clearInterval(id);
 },[started,engineReady,sceneIndex,pausedMultiple]);
 useEffect(()=>{if(!started||!engineReady||pausedMultiple)return;speak(scene.lines[currentLine])},[started,engineReady,scene.id,currentLine,speak]);
 useEffect(()=>{if(!started||pausedMultiple||sceneElapsed<scene.duration)return;if(scene.id==='reveal')resetExperience();else next()},[started,pausedMultiple,sceneElapsed,scene.duration,scene.id,next,resetExperience]);

 async function begin(){
   setEngineError('');
   try{
     const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false});
     if(video.current){video.current.srcObject=stream;await video.current.play();setCamera(true)}
   }catch{setEngineError('No fue posible acceder a la cámara. Revisa el permiso del navegador.');return}
   connect();
 }
 function connect(){
   try{
     const socket=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws/vision`);ws.current=socket;
     socket.onopen=()=>{setEngineReady(false);setEngineError('')};
     socket.onmessage=event=>{
       const data:Vision=JSON.parse(event.data);const single=data.eligible_face_count===1&&!!data.face;const multiple=(data.eligible_face_count??0)>1;
       setEngineReady(true);setEngineError('');setVision(data);setPausedMultiple(multiple);
       if(startedRef.current)return;
       if(multiple||!single){
         presenceStart.current=null;setPresenceProgress(0);
         if(captureRef.current){window.clearTimeout(captureTimer.current);captureRef.current=false;setCapturing(false)}
         return;
       }
       if(captureRef.current)return;
       const now=Date.now();if(presenceStart.current===null)presenceStart.current=now;
       const elapsed=now-presenceStart.current;setPresenceProgress(Math.min(1,elapsed/4000));
       if(elapsed>=4000){
         captureRef.current=true;setCapturing(true);
         captureTimer.current=window.setTimeout(()=>{if(pausedRef.current)return;startedRef.current=true;setSceneIndex(1);setStarted(true);setCapturing(false)},4000);
       }
     };
     socket.onerror=()=>setEngineError('No fue posible conectar con el motor local de UniFace.');
     socket.onclose=()=>{setEngineReady(false);setEngineError('El motor local de UniFace se desconectó.')};
   }catch{setEngineError('No fue posible iniciar la conexión con UniFace.')}
 }
 useEffect(()=>{
   const id=window.setInterval(()=>{
     if(!video.current||!canvas.current||!camera||ws.current?.readyState!==WebSocket.OPEN)return;
     const c=canvas.current,v=video.current,aspect=(v.videoWidth&&v.videoHeight)?v.videoWidth/v.videoHeight:16/9;c.width=640;c.height=Math.round(640/aspect);
     const context=c.getContext('2d')!;context.drawImage(v,0,0,c.width,c.height);
     c.toBlob(async blob=>{if(!blob||ws.current?.readyState!==WebSocket.OPEN)return;const frame=await blob.arrayBuffer();const modules=started?(pausedMultiple?['detect']:scene.id==='expression'&&forceSegmentation?[...scene.analysis,'parse']:scene.analysis):['detect'];ws.current.send(JSON.stringify({type:'config',modules}));ws.current.send(frame)},'image/jpeg',.65);
   },180);return()=>window.clearInterval(id);
 },[started,camera,scene,forceSegmentation,pausedMultiple]);

 return <main className={`oracle scene-${scene.id} ${pausedMultiple?'isPaused':''}`}>
   <video ref={video} className="camera" playsInline muted/><canvas ref={canvas} hidden/>
   <div className="mirrorTint"/><div className="vignette"/><div className="noise"/>
   <video className={`smokeVideo ${(!started&&!capturing)||!engineReady?'prominent':''} ${(started||capturing)?'ritualSmoke':''} ${capturing?'captureSmoke':''}`} src="/smoke.mp4" autoPlay loop muted playsInline aria-hidden="true"/>
   {started&&<><video className="smokeVideo smokeVideoDepth ritualSmoke" src="/smoke.mp4" autoPlay loop muted playsInline aria-hidden="true"/><video className="smokeVideo smokeVideoTop ritualSmoke" src="/smoke.mp4" autoPlay loop muted playsInline aria-hidden="true"/></>}
   {(!started||pausedMultiple)&&<ParticipantZone blocked={pausedMultiple}/>}
   {vision.face&&scene.id!=='presence'&&scene.id!=='reveal'&&!pausedMultiple&&<FaceOverlay face={vision.face} vision={vision} scene={scene.id} viewport={viewport}/>}
   {scene.id==='expression'&&vision.segmentation&&!pausedMultiple&&<SegmentationOverlay segmentation={vision.segmentation} viewport={viewport} aspect={vision.frame_aspect??16/9}/>}
   {scene.id==='pose'&&vision.pose?.cube&&!pausedMultiple&&<UniFacePoseCube points={vision.pose.cube} viewport={viewport} aspect={vision.frame_aspect??16/9}/>}
   {scene.id==='pose'&&started&&<PoseChallenge pose={vision.pose} onComplete={next} paused={pausedMultiple}/>}
   <header><div className="brand"><span>◇</span><small>ESPEJO DE INTELIGENCIA ARTIFICIAL</small></div><div className="controls"><button onClick={()=>setMuted(value=>!value)}>{muted?'SONIDO OFF':'SONIDO ON'}</button><span className="localStatus">IA LOCAL</span></div></header>
   {!engineReady&&<div className="engineGate"><div className="welcomeSigil">◇</div><p>{engineError?'LA VISIÓN NO RESPONDE':'DESPERTANDO LA VISIÓN'}</p><h2>{engineError?'No puedo abrir los ojos todavía':'Preparando UniFace…'}</h2><span>{engineError||'La experiencia comenzará automáticamente cuando la visión local esté lista.'}</span><i className={engineError?'error':'waiting'}/></div>}
   {pausedMultiple&&<div className="multipleNotice"><p>Mmmhh… demasiados reflejos se están mezclando.</p><strong>Uno solo debo ver.</strong></div>}
   {!pausedMultiple&&started&&(!showReveal?(<section className="narrative"><h1 className={`sceneLine-${currentLine}`} key={`${scene.id}-${currentLine}`}>{scene.lines[currentLine]}</h1>{scene.instruction&&<div className="instruction"><i/><span>{scene.instruction}</span><i/></div>}</section>):null)}
   {!pausedMultiple&&capturing&&<section className="narrative captureNarrative"><h1>Mmmh…<br/><em>capturando tu reflejo.</em></h1><div className="instruction"><i/><span>Permanece frente al espejo</span><i/></div></section>}
   {showReveal&&!pausedMultiple&&<div className="revelation"><div><small>EDAD ESTIMADA</small><strong>{vision.demographic_locked?(vision.age??'—'):'···'}{vision.demographic_locked&&<sup> años</sup>}</strong></div><div className="divider"/><div><small>APARIENCIA ESTIMADA</small><strong className="sex">{vision.demographic_locked?translateSex(vision.sex):'Observando'}</strong></div><p>{vision.demographic_locked?'Resultado estabilizado a partir de 12 observaciones. Una estimación, no una certeza sobre tu identidad.':`Reuniendo observaciones · ${Math.round((vision.demographic_progress??0)*100)}%`}</p><b className="forgetting">Borrando tu reflejo…</b></div>}
   {scene.id==='reveal'&&started&&!pausedMultiple&&<CryptoGlyphs/>}
   {started&&<footer><div className="progress"><span style={{width:`${progress}%`}}/></div><div><b>{String(sceneIndex+1).padStart(2,'0')}</b> / 05</div><span className="stageComplete">{showReveal?'EL ESPEJO OLVIDARÁ ESTE REFLEJO':'EN PROCESO'}</span></footer>}
   {!started&&!capturing&&engineReady&&!pausedMultiple&&<div className="welcome"><div className="welcomeSigil">◇</div><p>UNA EXPERIENCIA DE IA EN ACCIÓN</p><h2>El Espejo</h2><span>{vision.eligible_face_count===1?'Permanece frente al espejo…':'Ubícate dentro de la guía para comenzar.'}</span><div className="presenceMeter"><i style={{width:`${presenceProgress*100}%`}}/></div><small>La información procesada se mantiene únicamente durante la actividad y se elimina completamente al finalizar.</small></div>}
  </main>
}

function ParticipantZone({blocked}:{blocked:boolean}){return <div className={`participantZone ${blocked?'blocked':''}`} aria-hidden="true"><i/><i/><i/><i/><span>{blocked?'UN REFLEJO A LA VEZ':'UBÍCATE AQUÍ'}</span></div>}
function translateSex(value?:string){if(!value)return'—';return value.toLowerCase().startsWith('f')?'Femenina':'Masculina'}
function FaceOverlay({face,vision,scene,viewport}:{face:Face;vision:Vision;scene:string;viewport:{w:number;h:number}}){const [x1,y1,x2,y2]=face.bbox,dense=face.landmarks.length>20,sw=640,sh=sw/(vision.frame_aspect??16/9),scale=Math.max(viewport.w/sw,viewport.h/sh),dw=sw*scale,dh=sh*scale,ox=(viewport.w-dw)/2,oy=(viewport.h-dh)/2;return <div className={`facebox ${dense?'dense':''}`} style={{left:ox+(1-x2)*dw,top:oy+y1*dh,width:(x2-x1)*dw,height:(y2-y1)*dh}}><i/><i/><i/><i/><span className="scan"/>{scene==='geometry'&&face.landmarks.map((point,index)=><b key={index} className={index<33?'contour':index<51?'brow':index<63?'nose':index<87?'eye':'mouth'} style={{left:`${(x2-point[0])/(x2-x1)*100}%`,top:`${(point[1]-y1)/(y2-y1)*100}%`,animationDelay:`${index*12}ms`}}/>)}<label>TRACK {face.track_id??'—'} · {Math.round(face.confidence*100)}%{scene==='geometry'&&` · ${dense?'106 PUNTOS':'5 PUNTOS'}`}</label></div>}
function SegmentationOverlay({segmentation,viewport,aspect}:{segmentation:{image:string;bbox:number[];model:string};viewport:{w:number;h:number};aspect:number}){const [x1,y1,x2,y2]=segmentation.bbox,sw=640,sh=sw/aspect,scale=Math.max(viewport.w/sw,viewport.h/sh),dw=sw*scale,dh=sh*scale,ox=(viewport.w-dw)/2,oy=(viewport.h-dh)/2;return <div className="segmentationReveal" style={{left:ox+(1-x2)*dw,top:oy+y1*dh,width:(x2-x1)*dw,height:(y2-y1)*dh}}><img src={segmentation.image}/><span>{segmentation.model} · 19 REGIONES</span></div>}
function UniFacePoseCube({points,viewport,aspect}:{points:number[][];viewport:{w:number;h:number};aspect:number}){const ref=useRef<HTMLCanvasElement>(null);useEffect(()=>{const canvas=ref.current,context=canvas?.getContext('2d');if(!canvas||!context)return;const density=Math.min(devicePixelRatio,2);canvas.width=viewport.w*density;canvas.height=viewport.h*density;context.setTransform(density,0,0,density,0,0);const sw=640,sh=sw/aspect,scale=Math.max(viewport.w/sw,viewport.h/sh),dw=sw*scale,dh=sh*scale,ox=(viewport.w-dw)/2,oy=(viewport.h-dh)/2,project=points.map(([x,y])=>[ox+(1-x)*dw,oy+y*dh]),edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];edges.forEach(([a,b],index)=>{context.beginPath();context.moveTo(project[a][0],project[a][1]);context.lineTo(project[b][0],project[b][1]);context.strokeStyle=index<4?'#e0a06f':index<8?'#7ad5c7':'#769fd4';context.lineWidth=2;context.shadowBlur=7;context.shadowColor=context.strokeStyle;context.stroke()})},[points,viewport,aspect]);return <canvas ref={ref} className="poseCubeCanvas" aria-hidden="true"/>}
function PoseChallenge({pose,onComplete,paused}:{pose?:{pitch:number;yaw:number;roll:number};onComplete:()=>void;paused:boolean}){const [step,setStep]=useState(0),hold=useRef(0);const labels=['Gira tu cabeza a la izquierda','Ahora gira tu cabeza a la derecha','Vuelve lentamente al centro','Mueve tu rostro hacia la dirección de la luz','Movimiento reconocido'];useEffect(()=>{if(paused||!pose||step>=4)return;const reached=step===0?pose.yaw<-14:step===1?pose.yaw>14:step===2?Math.abs(pose.yaw)<7:pose.pitch>6.5;if(reached){hold.current++;if(hold.current>=3){hold.current=0;setStep(value=>value+1)}}else hold.current=0},[pose,step,paused]);useEffect(()=>{if(paused||step!==4)return;const id=window.setTimeout(onComplete,1200);return()=>window.clearTimeout(id)},[step,onComplete,paused]);return <><TopLight active={step===3}/><div className={`poseChallenge step-${step}`}><small>PRUEBA DE ORIENTACIÓN · {Math.min(step+1,4)}/4</small><strong>{labels[step]}</strong><div className="poseSteps"><i className={step>0?'done':'active'}/><i className={step>1?'done':step===1?'active':''}/><i className={step>2?'done':step===2?'active':''}/><i className={step>3?'done':step===3?'active':''}/></div>{pose&&<span>GIRO {pose.yaw.toFixed(1)}° · INCLINACIÓN {pose.pitch.toFixed(1)}°</span>}</div></>}
function TopLight({active}:{active:boolean}){return active?<div className="topLight" aria-hidden="true"><i/><i/><i/></div>:null}
function CryptoGlyphs(){const glyphs=['⌬','⟐','∴','⧖','⌘','⋈','⟲','⊹','⟡','◇','⋮','⌁','⟠','⌭','⧫','⟑','⋰','⌘','⊶','⧉','⟢','⋱','⌇','⟟','∷','⌗','⟨','⟩','⊕','⊘','⌬','⟐','∴','⧖','⌘','⋈','⟲','⊹','⟡','◇'];return <div className="cryptoGlyphs" aria-hidden="true">{glyphs.map((glyph,index)=><i key={`${glyph}-${index}`} style={{'--x':`${7+(index*29)%86}%`,'--y':`${11+(index*17)%76}%`,'--delay':`${index*.14}s`} as React.CSSProperties}>{glyph}</i>)}</div>}
