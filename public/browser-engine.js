import {dimensions} from './core.js';
const wait=(target,event,timeout=15000)=>new Promise((resolve,reject)=>{
 let timer;const finish=(e)=>{target.removeEventListener(event,ok);target.removeEventListener('error',bad);clearTimeout(timer);e?reject(e):resolve()};const ok=()=>finish();const bad=()=>finish(Error('Não foi possível ler/gravar o vídeo.'));target.addEventListener(event,ok,{once:true});target.addEventListener('error',bad,{once:true});timer=setTimeout(()=>finish(Error('Tempo de espera do vídeo excedido.')),timeout);
});
export const browserSupported=()=>typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof AudioContext!=='undefined';
export function browserType(){if(!browserSupported())return null;return ['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||null;}
function drawFrame(ctx,video,w,h,s,cues,t,face=null,partStart=0,partEnd=t){
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);const vw=video.videoWidth,vh=video.videoHeight;if(vw&&vh){if(s.fit==='contain'){const f=Math.min(w/vw,h/vh);ctx.drawImage(video,(w-vw*f)/2,(h-vh*f)/2,vw*f,vh*f)}else{const f=Math.max(w/vw,h/vh),dw=vw*f,dh=vh*f;if(s.ratio==='9:16'&&face?.x1&&dw>w){const faceX=(face.x1+face.x2)/2*vw;const sourceCenter=faceX/dw*w;const x=-(sourceCenter-w/2);ctx.drawImage(video,x,(h-dh)/2,dw,dh)}else ctx.drawImage(video,(w-dw)/2,(h-dh)/2,dw,dh)}}
 const watermark=s.watermark?.trim();if(watermark){ctx.font='bold '+Math.round(w*.034)+'px sans-serif';const tw=ctx.measureText(watermark).width;ctx.fillStyle='#0009';ctx.fillRect(Math.max(0,w-tw-30),12,tw+20,Math.round(w*.05)+12);ctx.fillStyle='white';ctx.textAlign='right';ctx.fillText(watermark,w-20,Math.round(w*.05)+10);}
 const cue=cues.find(c=>t>=c.start&&t<c.end);if(cue){const font=Math.max(17,Math.round(w*(s.captionSize==='large'?.065:s.captionSize==='small'?.039:.05)));ctx.font='bold '+font+'px sans-serif';ctx.textAlign='center';const words=cue.text.trim().split(/\s+/);const progress=(t-cue.start)/Math.max(.001,cue.end-cue.start);const active=Math.min(words.length-1,Math.floor(progress*words.length));const lines=[];let line='';for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>w*.88){lines.push(line);line=word}else line=next}if(line)lines.push(line);const shown=lines.slice(0,4);shown.forEach((line,i)=>{let y=h-h*.09-(shown.length-1-i)*font*1.18;ctx.strokeStyle='black';ctx.lineWidth=font*.15;ctx.lineJoin='round';ctx.strokeText(line,w/2,y,w*.9);if(s.captionAnimation==='word'){let cursor=0,offset=-ctx.measureText(line).width/2;for(const word of line.split(/\s+/)){const ww=ctx.measureText(word+' ').width;ctx.fillStyle=(cursor===active)?(s.captionColor==='yellow'?'#fff26b':'#c6a9ff'):(s.captionColor==='yellow'?'#fff26b':'white');ctx.fillText(word,w/2+offset+ww/2,y,w*.9);offset+=ww;cursor++}}else{ctx.fillStyle=s.captionColor==='yellow'?'#fff26b':'white';ctx.fillText(line,w/2,y,w*.9)}});}
 if(s.transition==='fade'||s.transition==='crossfade'){const elapsed=t-partStart,remaining=partEnd-t,fade=Math.min(.25,Math.max(0,elapsed),Math.max(0,remaining));if(fade<.25){ctx.save();ctx.globalAlpha=1-fade/.25;ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);ctx.restore()}}
}
export async function browserExport(file,parts,settings,onClip,onProgress,signal){
 const mime=browserType();if(!mime)throw Error('Seu navegador não oferece suporte à exportação. Use Chrome/Edge ou FFmpeg local.');
 const video=document.createElement('video');video.playsInline=true;video.preload='auto';video.style.cssText='position:fixed;width:1px;height:1px;opacity:.001;pointer-events:none';document.body.append(video);const url=URL.createObjectURL(file);video.src=url;
 const audio=new AudioContext();let source,stream;
 try{
  await audio.resume();if(video.readyState<1)await wait(video,'loadedmetadata');
  const {width:w,height:h}=dimensions(settings.ratio,settings.quality,video.videoWidth,video.videoHeight);if(w>4096||h>4096)throw Error('Resolução alta demais para o navegador.');
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{alpha:false});stream=canvas.captureStream(30);let musicAudio=null,musicSource=null,dest=null;
  if(!settings.mute){source=audio.createMediaElementSource(video);dest=audio.createMediaStreamDestination();source.connect(dest);if(settings.music){musicAudio=document.createElement('audio');musicAudio.src=URL.createObjectURL(settings.music);musicAudio.loop=true;musicAudio.preload='auto';musicSource=audio.createMediaElementSource(musicAudio);const musicGain=audio.createGain();musicGain.gain.value=Math.max(0,Math.min(1,settings.musicVolume||.25));musicSource.connect(musicGain);musicGain.connect(dest)}for(const t of dest.stream.getAudioTracks())stream.addTrack(t);}else video.muted=true;
  for(let i=0;i<parts.length;i++){
   if(signal.aborted)throw Error('Cancelado');const part=parts[i];video.pause();
   if(Math.abs(video.currentTime-part.start)>.01){video.currentTime=part.start;await wait(video,'seeked');}if(video.readyState<2)await wait(video,'loadeddata');
   drawFrame(ctx,video,w,h,settings,settings.subs||[],part.start);
   const chunks=[];const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:settings.quality>=1080?6_000_000:3_500_000,audioBitsPerSecond:128000});
   const stopped=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=resolve;recorder.onerror=e=>reject(e.error||Error('Erro de gravação'));});
   recorder.start(500);let frame;
   try{if(musicAudio){musicAudio.currentTime=0;await musicAudio.play().catch(()=>{})}await video.play();await new Promise((resolve,reject)=>{
     let last=-1,stalledAt=performance.now();
     const tick=()=>{if(signal.aborted){reject(Error('Cancelado'));return}if(video.currentTime!==last){last=video.currentTime;stalledAt=performance.now()}if(performance.now()-stalledAt>20000){reject(Error('O vídeo parou de reproduzir. Mantenha a aba visível.'));return}
       let face=null;if(settings.faceDetector?.detectForVideo){try{const result=settings.faceDetector.detectForVideo(video,performance.now());const box=result.detections?.[0]?.boundingBox;if(box)face={x1:box.originX/video.videoWidth,x2:(box.originX+box.width)/video.videoWidth}}catch{}}drawFrame(ctx,video,w,h,settings,settings.subs||[],video.currentTime,face,part.start,part.end);onProgress((i+Math.min(1,(video.currentTime-part.start)/(part.end-part.start)))/parts.length*100,i+1);
       if(video.currentTime>=part.end-.015||video.ended){resolve();return}frame=requestAnimationFrame(tick);
     };tick();
    });}finally{cancelAnimationFrame(frame);video.pause();musicAudio?.pause();if(recorder.state!=='inactive')recorder.stop();}
   await stopped;if(signal.aborted)throw Error('Cancelado');const actual=recorder.mimeType||mime;const blob=new Blob(chunks,{type:actual});if(!blob.size)throw Error('Exportação vazia.');
   await onClip({...part,index:i+1,blob,ext:actual.includes('mp4')?'mp4':'webm',size:blob.size});
  }
 }finally{video.pause();video.removeAttribute('src');video.load();video.remove();URL.revokeObjectURL(url);if(musicAudio?.src)URL.revokeObjectURL(musicAudio.src);musicSource?.disconnect();stream?.getTracks().forEach(t=>t.stop());source?.disconnect();await audio.close().catch(()=>{});}
}
