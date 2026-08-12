import {useCallback,useEffect,useMemo,useRef,useState} from 'react';

type Face={bbox:number[];landmarks:number[][];confidence:number;landmark_count?:number};
type Vision={face:Face|null;age?:number;sex?:string;gaze?:{pitch:number;yaw:number};pose?:{pitch:number;yaw:number;roll:number};emotion?:string;liveness?:{is_real:boolean;confidence:number};match?:number;framing?:number;demographic_locked?:boolean;demographic_progress?:number;mode:string};
type Scene={id:string;eyebrow:string;lines:string[];instruction?:string;duration:number;analysis:string[]};

const scenes:Scene[]=[
 {id:'presence',eyebrow:'I · EL UMBRAL',lines:['Algo se refleja en el cristal…','Acércate. Déjame observarte.'],instruction:'Colócate frente al espejo',duration:14000,analysis:['detect']},
 {id:'geometry',eyebrow:'II · LA GEOMETRÍA',lines:['Vamos a analizar tu rostro.','Cada punto revela una forma.'],instruction:'Mira al centro y permanece quieto',duration:18000,analysis:['detect','landmarks']},
 {id:'gaze',eyebrow:'III · LA MIRADA',lines:['Tu mirada deja un rastro.','Sigue la luz solo con tus ojos.'],instruction:'Mira la esfera luminosa',duration:24000,analysis:['detect','gaze']},
 {id:'pose',eyebrow:'IV · LA ORIENTACIÓN',lines:['El espejo reconoce tus movimientos.','Gira lentamente hacia la luz.'],instruction:'Izquierda · derecha · centro',duration:22000,analysis:['detect','pose']},
 {id:'expression',eyebrow:'V · EL GESTO',lines:['Hay algo que aún no he visto.','Regálale una sonrisa al espejo.'],instruction:'Sonríe',duration:16000,analysis:['detect','emotion']},
 {id:'reveal',eyebrow:'VI · LA INTERPRETACIÓN',lines:['Leyendo proporciones…','Comparando patrones aprendidos…','Observando las huellas del tiempo…'],instruction:'Permanece frente al cristal',duration:22000,analysis:['detect','age_gender','quality']},
 {id:'double',eyebrow:'VII · EL DOBLE',lines:['Todo rostro proyecta una firma invisible.','El espejo compara tu reflejo con el recuerdo.'],instruction:'Aparta el rostro y vuelve a mirar',duration:22000,analysis:['detect','recognition']},
 {id:'liveness',eyebrow:'VIII · EL IMPOSTOR',lines:['No todo rostro frente al cristal está realmente aquí.','¿Puede una imagen engañar al espejo?'],instruction:'Muéstrame una fotografía o permanece ante mí',duration:24000,analysis:['detect','liveness']},
 {id:'epilogue',eyebrow:'LA REVELACIÓN',lines:['No he visto quién eres.','He medido luz, formas y movimientos.','Con ellos construí una interpretación.'],instruction:'El espejo olvidará tu rostro',duration:26000,analysis:[]}
];

const empty:Vision={face:null,mode:'offline'};
export function Oracle(){
 const video=useRef<HTMLVideoElement>(null), canvas=useRef<HTMLCanvasElement>(null), timer=useRef<number>(), ws=useRef<WebSocket|null>(null);
 const [started,setStarted]=useState(false),[camera,setCamera]=useState(false),[sceneIndex,setSceneIndex]=useState(0),[line,setLine]=useState(0),[vision,setVision]=useState<Vision>(empty),[demo,setDemo]=useState(false),[muted,setMuted]=useState(false);
 const scene=scenes[sceneIndex];
 const progress=((sceneIndex+1)/scenes.length)*100;
 const stars=useMemo(()=>Array.from({length:42},(_,i)=>({left:(i*47)%100,top:(i*83)%100,delay:(i%9)*.4,size:1+(i%3)})),[]);

 const speak=useCallback((text:string)=>{if(muted||!('speechSynthesis'in window))return; speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='es-ES';u.rate=.82;u.pitch=.72;u.volume=.65;speechSynthesis.speak(u)},[muted]);
 useEffect(()=>{setLine(0);speak(scene.lines[0]);const id=window.setInterval(()=>setLine(v=>{const n=(v+1)%scene.lines.length;speak(scene.lines[n]);return n}),5200);timer.current=window.setTimeout(()=>setSceneIndex(v=>v<scenes.length-1?v+1:0),scene.duration);return()=>{clearInterval(id);clearTimeout(timer.current)}},[sceneIndex,started,speak,scene]);

 async function begin(){setStarted(true);try{const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false});if(video.current){video.current.srcObject=stream;await video.current.play();setCamera(true)}}catch{setDemo(true)}connect();}
 function connect(){try{const socket=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws/vision`);ws.current=socket;socket.onopen=()=>setDemo(false);socket.onmessage=e=>setVision(v=>({...v,...JSON.parse(e.data)}));socket.onerror=()=>setDemo(true);socket.onclose=()=>setDemo(true)}catch{setDemo(true)}}
 useEffect(()=>{if(!started)return;const id=window.setInterval(()=>{if(!video.current||!canvas.current||!camera||ws.current?.readyState!==1)return;const c=canvas.current;c.width=640;c.height=360;const x=c.getContext('2d')!;x.drawImage(video.current,0,0,c.width,c.height);c.toBlob(async b=>{if(!b||ws.current?.readyState!==1)return;const data=await b.arrayBuffer();ws.current.send(JSON.stringify({type:'config',modules:scene.analysis}));ws.current.send(data)},'image/jpeg',.65)},180);return()=>clearInterval(id)},[started,camera,scene]);
 useEffect(()=>{if(!demo||!started)return;const id=window.setInterval(()=>{const t=Date.now()/1000;setVision({mode:'demo',face:{bbox:[.32+.015*Math.sin(t),.18,.68+.015*Math.sin(t),.78],confidence:.97,landmarks:scene.id==='geometry'?demoLandmarks(t):[[.41,.39],[.58,.39],[.5,.5],[.43,.62],[.57,.62]],landmark_count:scene.id==='geometry'?106:5},age:31,sex:'Femenino',demographic_locked:true,gaze:{yaw:Math.sin(t)*.22,pitch:Math.cos(t*.7)*.12},pose:{yaw:Math.sin(t*.5)*18,pitch:Math.cos(t*.4)*7,roll:Math.sin(t*.3)*4},emotion:'Feliz',liveness:{is_real:true,confidence:.91},match:.94,framing:.88})},120);return()=>clearInterval(id)},[demo,started,scene.id]);
 const next=()=>setSceneIndex(v=>v<scenes.length-1?v+1:0);
 const reveal=scene.id==='reveal'||scene.id==='epilogue';
 return <main className={`oracle scene-${scene.id}`}>
  <video ref={video} className="camera" playsInline muted/>
  <canvas ref={canvas} hidden/>
  <div className="mirrorTint"/><div className="vignette"/><div className="noise"/>
  <div className="stars">{stars.map((s,i)=><i key={i} style={{left:`${s.left}%`,top:`${s.top}%`,animationDelay:`${s.delay}s`,width:s.size,height:s.size}}/>)}</div>
  <div className="sigil"><div/><div/><span>◦</span></div>
  {vision.face&&scene.id!=='presence'&&<FaceOverlay face={vision.face} vision={vision} scene={scene.id}/>} 
  {scene.id==='gaze'&&<GazeOrb key={sceneIndex}/>} 
  <header><div className="brand"><span>◇</span> ORÁCULO <small>ESPEJO DE INTELIGENCIA ARTIFICIAL</small></div><div className="controls"><button onClick={()=>setMuted(v=>!v)}>{muted?'SONIDO OFF':'SONIDO ON'}</button><button onClick={()=>setDemo(v=>!v)}>{demo?'MODO DEMO':'IA LOCAL'}</button></div></header>
  <section className="narrative"><p className="eyebrow">{scene.eyebrow}</p><h1 key={`${scene.id}-${line}`}>{scene.lines[line]}</h1><div className="instruction"><i/><span>{scene.instruction}</span><i/></div></section>
  {reveal&&<div className="revelation"><div><small>EDAD ESTIMADA</small><strong>{vision.demographic_locked?(vision.age??'—'):'···'}{vision.demographic_locked&&<sup> años</sup>}</strong></div><div className="divider"/><div><small>APARIENCIA ESTIMADA</small><strong className="sex">{vision.demographic_locked?translateSex(vision.sex):'Observando'}</strong></div><p>{vision.demographic_locked?'Resultado estabilizado a partir de 12 observaciones. Una estimación, no una certeza sobre tu identidad.':`Reuniendo observaciones · ${Math.round((vision.demographic_progress??0)*100)}%`}</p></div>}
  {scene.id==='double'&&<ResultSeal label="COINCIDENCIA" value={vision.match!=null?`${Math.round(vision.match*100)}%`:'ANALIZANDO'}/>} 
  {scene.id==='liveness'&&<ResultSeal label="PRESENCIA" value={vision.liveness?(vision.liveness.is_real?'REFLEJO VIVO':'POSIBLE IMAGEN'):'OBSERVANDO'}/>} 
  {scene.id==='epilogue'&&<Constellation vision={vision}/>} 
  {started&&scene.id!=='presence'&&<TechnicalReadout vision={vision} scene={scene.id}/>} 
  <footer><div className="progress"><span style={{width:`${progress}%`}}/></div><div><b>{String(sceneIndex+1).padStart(2,'0')}</b> / {String(scenes.length).padStart(2,'0')}</div><button onClick={next}>CONTINUAR <span>→</span></button></footer>
  {!started&&<div className="welcome"><div className="welcomeSigil">◇</div><p>UNA EXPERIENCIA DE IA EN ACCIÓN</p><h2>El Espejo<br/><em>Oráculo</em></h2><span>Acércate al cristal. La inteligencia artificial observará luz, formas y movimiento para construir una interpretación de tu reflejo.</span><button onClick={begin}>DESPERTAR EL ESPEJO</button><small>Todo sucede en este dispositivo. Tu rostro no será almacenado.</small></div>}
 </main>
}

function translateSex(s?:string){if(!s)return'—';return s.toLowerCase().startsWith('f')?'Femenina':'Masculina'}
function FaceOverlay({face,vision,scene}:{face:Face;vision:Vision;scene:string}){const [x1,y1,x2,y2]=face.bbox;const normalized=x2<=1;const dense=face.landmarks.length>20;const style=normalized?{left:`${(1-x2)*100}%`,top:`${y1*100}%`,width:`${(x2-x1)*100}%`,height:`${(y2-y1)*100}%`}:{left:'32%',top:'18%',width:'36%',height:'60%'};const gazeAngle=Math.atan2(vision.gaze?.pitch??0,vision.gaze?.yaw??.001)*180/Math.PI;const gazePower=Math.min(1,Math.hypot(vision.gaze?.pitch??0,vision.gaze?.yaw??0)*3);return <div className={`facebox ${dense?'dense':''}`} style={style}><i/><i/><i/><i/><span className="scan"/>{scene==='geometry'&&face.landmarks?.map((p,i)=><b key={i} className={i<33?'contour':i<51?'brow':i<63?'nose':i<87?'eye':'mouth'} style={{left:`${(normalized?p[0]-x1:.5)/(normalized?x2-x1:1)*100}%`,top:`${(normalized?p[1]-y1:.5)/(normalized?y2-y1:1)*100}%`,animationDelay:`${i*12}ms`}}/>)}{scene==='gaze'&&vision.gaze&&<div className="gazeVector" style={{transform:`rotate(${gazeAngle}deg)`,width:`${55+gazePower*65}px`}}><span/></div>}{scene==='pose'&&<div className="compass"><span style={{transform:`rotate(${vision.pose?.yaw??0}deg)`}}>↑</span></div>}<label>TRACK 01 · {Math.round(face.confidence*100)}%{scene==='geometry'&&` · ${dense?'106 PUNTOS':'5 PUNTOS'}`}</label></div>}
function GazeOrb(){return <div className="gazePath"><div className="orb"/></div>}
function ResultSeal({label,value}:{label:string;value:string}){return <div className="seal"><div/><small>{label}</small><strong>{value}</strong><span>◇</span></div>}
function Constellation({vision}:{vision:Vision}){const items=[['GEOMETRÍA','CAPTURADA'],['MIRADA','TRAZADA'],['EDAD',vision.age?`${vision.age} AÑOS`:'ESTIMADA'],['APARIENCIA',translateSex(vision.sex).toUpperCase()],['PRESENCIA',vision.liveness?.is_real?'PROBABLE':'INCIERTA']];return <div className="constellation">{items.map((v,i)=><div key={v[0]} style={{transform:`rotate(${i*72}deg) translateY(-145px) rotate(${-i*72}deg)`}}><small>{v[0]}</small><b>{v[1]}</b></div>)}</div>}
function TechnicalReadout({vision,scene}:{vision:Vision;scene:string}){const p=vision.pose,g=vision.gaze;return <aside className="telemetry"><div className="telemetryTitle"><i/> VISIÓN UNIFACE <span>{vision.mode==='demo'?'SIMULACIÓN':'EN VIVO'}</span></div><dl><div><dt>SEGUIMIENTO</dt><dd>{vision.face?'FIJADO':'BUSCANDO'}</dd></div>{scene!=='pose'&&<div><dt>CONFIANZA</dt><dd>{vision.face?`${Math.round(vision.face.confidence*100)}%`:'—'}</dd></div>}{scene==='gaze'&&<><div><dt>MIRADA H</dt><dd>{g?`${(g.yaw*57.3).toFixed(1)}°`:'—'}</dd></div><div><dt>MIRADA V</dt><dd>{g?`${(g.pitch*57.3).toFixed(1)}°`:'—'}</dd></div></>}{scene==='pose'&&<><div><dt>GIRO</dt><dd>{p?`${p.yaw.toFixed(1)}°`:'—'}</dd></div><div><dt>INCLINACIÓN</dt><dd>{p?`${p.pitch.toFixed(1)}°`:'—'}</dd></div></>}{scene!=='pose'&&<div><dt>ENCUADRE</dt><dd>{vision.framing!=null?`${Math.round(vision.framing*100)}%`:'CALIBRANDO'}</dd></div>}</dl></aside>}
function demoLandmarks(t:number){const pts:number[][]=[];const arc=(n:number,cx:number,cy:number,rx:number,ry:number,a=0,b=Math.PI*2)=>{for(let i=0;i<n;i++){const q=a+(b-a)*(i/Math.max(1,n-1));pts.push([cx+Math.cos(q)*rx+.002*Math.sin(t),cy+Math.sin(q)*ry])}};arc(33,.5,.45,.155,.27,.08,Math.PI-.08);arc(9,.44,.365,.055,.025,Math.PI*1.1,Math.PI*1.9);arc(9,.56,.365,.055,.025,Math.PI*1.1,Math.PI*1.9);arc(12,.5,.49,.035,.09,.2,Math.PI-.2);arc(12,.44,.43,.045,.022,0,Math.PI*2);arc(12,.56,.43,.045,.022,0,Math.PI*2);arc(19,.5,.61,.09,.038,0,Math.PI*2);return pts.slice(0,106)}
