export function buildSmartCuts({start=0,end=0,length=30,count=5,subtitles=[],scenes=[],silences=[]}={}){
  start=Number(start);end=Number(end);length=Number(length);count=Math.max(1,Math.min(300,Math.floor(Number(count)||5)));
  if(!Number.isFinite(end)||end<=start||length<1)return [];
  const cues=subtitles.filter(c=>c.end>start&&c.start<end).sort((a,b)=>a.start-b.start);
  const candidates=[];
  const points=new Set([start,...cues.map(c=>c.start),...scenes.filter(s=>s>=start&&s<=end)]);
  for(let point=start;point+1<end;point+=Math.max(1,length/4))points.add(point);
  for(const point of points){
    let chosenStart=point;
    const cueAt=cues.find(c=>c.start<=point+.35&&c.end>=point+.35)||cues.find(c=>c.start>=point&&c.start<point+length);
    if(cueAt)chosenStart=Math.max(start,cueAt.start);
    let chosenEnd=Math.min(end,chosenStart+length);
    const cuesIn=cues.filter(c=>c.end>chosenStart&&c.start<chosenEnd);
    if(cuesIn.length){const last=cuesIn[cuesIn.length-1];chosenEnd=Math.min(end,Math.max(chosenEnd,last.end));}
    if(chosenEnd-chosenStart<1)continue;
    const spoken=cuesIn.reduce((sum,c)=>sum+Math.max(0,Math.min(chosenEnd,c.end)-Math.max(chosenStart,c.start)),0);
    const spokenRatio=spoken/(chosenEnd-chosenStart);
    const silentTime=silences.reduce((sum,s)=>sum+Math.max(0,Math.min(chosenEnd,s.end)-Math.max(chosenStart,s.start)),0);
    const silenceRatio=silentTime/(chosenEnd-chosenStart);
    if(silenceRatio>.45)continue;
    const sceneCount=scenes.filter(s=>s>=chosenStart&&s<chosenEnd).length;
    const text=cuesIn.map(c=>c.text||'').join(' ').toLowerCase();
    const question=/\?|\b(quem|qual|como|por que|porque|onde|quando|quanto|pode|verdade)\b/.test(text);
    const contrast=/\b(porem|porém|mas|entretanto|incrivel|incrível|resultado|descobri|resposta|dica|aprenda)\b/.test(text);
    const score=Math.round(Math.max(0,Math.min(100,spokenRatio*55+sceneCount*8+(question?12:0)+(contrast?10:0)+(1-silenceRatio)*15)));
    candidates.push({start:Math.round(chosenStart*1000)/1000,end:Math.round(chosenEnd*1000)/1000,score,reason:question?'Pergunta ou resposta com fala clara':contrast?'Momento de destaque identificado':sceneCount?'Mudança de cena com fala':'Trecho contínuo com fala'});
  }
  candidates.sort((a,b)=>b.score-a.score||b.end-b.start-a.end+a.start);
  const selected=[];
  for(const c of candidates){
    if(selected.length>=count)break;
    if(c.end-c.start<1)continue;
    if(selected.some(x=>c.start<x.end&&c.end>x.start))continue;
    const text=cues.filter(q=>q.end>c.start&&q.start<c.end).map(q=>q.text||'').join(' ').trim();
    if(selected.some(x=>{const old=cues.filter(q=>q.end>x.start&&q.start<x.end).map(q=>q.text||'').join(' ').trim();return text&&old&&text===old;}))continue;
    selected.push(c);
  }
  return selected.sort((a,b)=>a.start-b.start);
}

export function generateLocalMetadata(subtitles=[],titleHint=''){
  const text=subtitles.map(c=>c.text||'').join(' ').toLowerCase();
  const stop=new Set(['uma','umas','um','uns','e','a','o','as','os','de','do','da','dos','das','em','no','na','nos','nas','para','por','com','que','se','nao','não','muito','mais','como','esse','essa','isso','este','esta','tambem','também','um','the','and','for','with','from','this','that']);
  const words=(text.match(/[\p{L}\p{N}]{4,}/gu)||[]).filter(w=>!stop.has(w));
  const counts=new Map();for(const w of words)counts.set(w,(counts.get(w)||0)+1);
  const tags=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,7).map(([w])=>w);
  const subject=tags[0]||titleHint||'conteúdo';
  const focus=tags.slice(0,3).join(', ');
  return {title:`${titleHint||subject.charAt(0).toUpperCase()+subject.slice(1)}: o que você precisa saber`,description:`Neste vídeo: ${focus||'conteúdo relevante'}. Assista até o final e acompanhe os melhores momentos.`,hashtags:[...new Set([subject,...tags.slice(0,5)].map(v=>'#'+v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]/gu,'')))].join(' ')};
}

export async function createCover(videoFile,time=0,{title='',width=1080,height=1920}={}){
  const url=URL.createObjectURL(videoFile);const video=document.createElement('video');video.src=url;video.muted=true;video.playsInline=true;video.preload='auto';document.body.append(video);
  try{await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('Não foi possível abrir o vídeo para criar a capa.'))});video.currentTime=Math.max(0,Math.min(time||0,video.duration-.1));await new Promise(resolve=>video.onseeked=resolve);const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');const scale=Math.max(width/video.videoWidth,height/video.videoHeight);const dw=video.videoWidth*scale,dh=video.videoHeight*scale;ctx.drawImage(video,(width-dw)/2,(height-dh)/2,dw,dh);ctx.fillStyle='#09070d99';ctx.fillRect(0,height*.68,width,height*.32);if(title){ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 '+Math.round(width*.07)+'px sans-serif';const words=title.split(/\s+/),lines=[];let line='';for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width*.82){lines.push(line);line=word}else line=next}if(line)lines.push(line);lines.slice(-4).forEach((text,i)=>ctx.fillText(text,width/2,height*.78+i*Math.round(width*.09)))}return await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92))}finally{video.remove();URL.revokeObjectURL(url)}
}

export async function analyzeBrowserMedia(file){
  const url=URL.createObjectURL(file);const video=document.createElement('video');video.src=url;video.muted=true;video.preload='metadata';
  try{
    await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('Não foi possível analisar o vídeo no navegador.'))});
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;const ctx=canvas.getContext('2d',{willReadFrequently:true});const scenes=[];let previous=null;
    for(let t=0;t<video.duration;t+=2){await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=Math.min(t,Math.max(0,video.duration-.05))});ctx.drawImage(video,0,0,canvas.width,canvas.height);const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;let hash=0;for(let i=0;i<data.length;i+=64)hash=(hash+(data[i]*3+data[i+1]*5+data[i+2]*7))>>>0;if(previous!==null&&Math.abs(hash-previous)>500000)scenes.push(t);previous=hash}
    let silences=[];
    try{const response=await fetch(url);const buffer=await response.arrayBuffer();const context=new (window.AudioContext||window.webkitAudioContext)();const audio=await context.decodeAudioData(buffer.slice(0));const channel=audio.getChannelData(0);const windowSize=Math.max(1,Math.floor(audio.sampleRate*.25));let lastLoud=0,silentStart=null;for(let i=0;i<channel.length;i+=windowSize){let sum=0,end=Math.min(channel.length,i+windowSize);for(let k=i;k<end;k++)sum+=channel[k]*channel[k];const rms=Math.sqrt(sum/(end-i));const time=i/audio.sampleRate;if(rms<.018){if(silentStart===null)silentStart=time}else{if(silentStart!==null&&time-silentStart>=.6){silences.push({start:silentStart,end:time-.12});silentStart=null}lastLoud=time}}if(silentStart!==null&&audio.duration-silentStart>=.6)silences.push({start:silentStart,end:audio.duration});await context.close()}catch{silences=[]}
    return {scenes,silences};
  }finally{video.remove();URL.revokeObjectURL(url)}
}

export async function loadOptionalFaceTracker(onStatus=()=>{}){
  onStatus('Carregando MediaPipe…');
  const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/+esm');
  const files=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
  const detector=await vision.FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',delegate:'GPU'},runningMode:'VIDEO'});
  onStatus('Rastreador facial pronto');
  return detector;
}
