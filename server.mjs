import http from 'node:http';
import {createReadStream,createWriteStream,existsSync} from 'node:fs';
import {mkdtemp,rm,readFile,writeFile,stat,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {dimensions,planCuts,ranking,parseSubtitles,audibleSpans} from './public/core.js';
const root=dirname(fileURLToPath(import.meta.url));
if(existsSync(join(root,'.env')))process.loadEnvFile(join(root,'.env'));
const ffmpeg=process.env.FFMPEG||'ffmpeg',ffprobe=process.env.FFPROBE||'ffprobe',whisper=process.env.WHISPER_BIN||'',model=process.env.WHISPER_MODEL||'';
const has=(bin)=>{try{return spawnSync(bin,['-version'],{stdio:'ignore',timeout:4000}).status===0}catch{return false}};
const ffAvailable=has(ffmpeg)&&has(ffprobe);
const whisperAvailable=!!(whisper&&model&&existsSync(model));
const maxUpload=2*1024**3, token=randomBytes(24).toString('hex');
const sessions=new Map();let busy=false;
const pub=join(root,'public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8','.mp4':'video/mp4'};
export function ffArgs(input,output,part,settings,source,subtitleFile,watermarkFile,fontFile,musicFile=null){
 const {width:w,height:h}=dimensions(settings.ratio,settings.quality,source.width,source.height);
 if(w*h>4096*4096||w>4096||h>4096)throw Error('Resolução de origem muito extrema.');
 let filter=settings.fit==='contain'? `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`:`scale=${w}:${h}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${w}:${h}`;
 const edit=settings.edit||{};
 if(edit.brightness!==undefined||edit.contrast!==undefined||edit.saturation!==undefined)filter+=`,eq=brightness=${Number(edit.brightness||0)}:contrast=${Number(edit.contrast||1)}:saturation=${Number(edit.saturation||1)}`;
 if(Number(edit.zoom||0)>0)filter+=`,scale=${Math.round(w*(1+Number(edit.zoom||0)/100))}:${Math.round(h*(1+Number(edit.zoom||0)/100))}:flags=lanczos,crop=${w}:${h}`;
 if(Number(edit.rotation||0)!==0){const quarter=(Math.round(Number(edit.rotation||0)/90)%4+4)%4;filter+=`,`+[ 'null','transpose=clock','hflip,vflip','transpose=cclock'][quarter];}
 filter+=',setsar=1';
 if(subtitleFile)filter+=`,subtitles=${subtitleFile}:force_style='FontName=Arial,FontSize=${settings.captionSize==='large'?24:settings.captionSize==='small'?14:18},PrimaryColour=${settings.captionColor==='yellow'?'&H0000FFFF':'&H00FFFFFF'},OutlineColour=&H00000000,BorderStyle=1,Outline=2,Alignment=2,MarginV=26'`;
 if(watermarkFile)filter+=`,drawtext=fontfile=${fontFile}:textfile=${watermarkFile}:expansion=none:fontsize=${Math.max(14,Math.round(w*.035))}:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=8:x=w-tw-20:y=20`;
 if(edit.text?.trim()){const editText=String(edit.text).replace(/\\/g,'\\\\').replace(/:/g,'\\:').replace(/'/g,"\\'").replace(/,/g,'\\,').slice(0,200);filter+=`,drawtext=fontfile=${fontFile}:text='${editText}':fontsize=${Math.max(18,Math.round(w*(Number(edit.textSize||5)/100)))}:fontcolor=${edit.textColor||'white'}:box=1:boxcolor=black@0.55:boxborderw=8:x=(w-tw)/2:y=h*(Number(edit.textY||82)/100)`;}
 const speed=Math.max(.5,Math.min(4,Number(edit.speed||1)));
 if(speed!==1)filter+=`,setpts=PTS/${speed}`;
 const duration=(part.end-part.start)/speed;
 if(settings.transition==='fade'||settings.transition==='crossfade')filter+=`,fade=t=in:st=0:d=0.25,fade=t=out:st=${Math.max(0,duration-.25).toFixed(3)}:d=0.25`;
 const audioFilters=[];
 if(!settings.mute){const volume=Number(edit.volume||1);if(Number.isFinite(volume)&&volume!==1)audioFilters.push(`volume=${Math.max(0,Math.min(3,volume))}`);if(speed!==1)audioFilters.push(`atempo=${speed}`)}
 const args=['-hide_banner','-nostdin','-y','-ss',String(part.start),'-i',input,'-t',String(part.end-part.start)];
 if(musicFile&&existsSync(musicFile)){args.push('-stream_loop','-1','-i',musicFile,'-t',String(part.end-part.start));}
 if(settings.mute){args.push('-map','0:v:0','-an')}else if(musicFile&&existsSync(musicFile)){const mv=Math.max(0,Math.min(1,Number(settings.musicVolume||.25)));args.push('-filter_complex',`[0:a:0]${audioFilters.join(',')||'anull'}[va];[1:a:0]volume=${mv}[vm];[va][vm]amix=inputs=2:duration=shortest:dropout_transition=2[aout]`,'-map','0:v:0','-map','[aout]','-c:a','aac','-b:a','128k')}else{args.push('-map','0:v:0','-map','0:a:0?','-filter:a',audioFilters.join(',')||'anull','-c:a','aac','-b:a','128k')}
 return [...args,'-vf',filter,'-c:v','libx264','-preset','veryfast','-crf','22','-threads','2','-filter_threads','1','-pix_fmt','yuv420p','-movflags','+faststart','-progress','pipe:1','-nostats',output];
}
function run(bin,args,{cwd,job,onLine,timeout=0}={}){
 return new Promise((ok,no)=>{ const p=spawn(bin,args,{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']}); if(job)job.child=p;let out='',err='',line='',timer;
 if(timeout)timer=setTimeout(()=>p.kill(),timeout);
 p.stdout.on('data',b=>{out=(out+b).slice(-8_000_000);line+=b;const arr=line.split(/\r?\n/);line=arr.pop();for(const l of arr)onLine?.(l)});
 p.stderr.on('data',b=>{err=(err+b).slice(-8_000_000)});
 p.on('error',e=>{clearTimeout(timer);no(e)});p.on('close',code=>{clearTimeout(timer);if(job)job.child=null;if(code===0)ok({out,err});else no(Error(job?.cancelled?'Cancelado':err.slice(-2300)||'Processo interrompido.'))});
 });
}
function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const b of req){s+=b;if(s.length>2_000_000)throw Error('Solicitação muito grande.')}return JSON.parse(s||'{}');}
async function streamFile(req,res,path,type){const {size}=await stat(path);let start=0,end=size-1;const range=req.headers.range;if(range){const m=/^bytes=(\d+)-(\d*)$/.exec(range);if(!m){res.writeHead(416);return res.end()}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;if(start>end){res.writeHead(416);return res.end()}}res.writeHead(range?206:200,{'Content-Type':type,'Content-Length':end-start+1,'Cache-Control':'no-store','Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})});if(req.method==='HEAD')return res.end();createReadStream(path,{start,end}).pipe(res);}
function srtTime(n){const ms=Math.max(0,Math.round(n*1000));return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');}
function subtitlesForPart(subs,part){return subs.filter(x=>x.end>part.start&&x.start<part.end).map((x,i)=>`${i+1}\n${srtTime(Math.max(0,x.start-part.start))} --> ${srtTime(Math.min(part.end-part.start,x.end-part.start))}\n${String(x.text).replace(/[\r\0]/g,'').slice(0,400)}\n`).join('\n');}
async function probe(j){const r=await run(ffprobe,['-v','error','-show_streams','-show_format','-of','json','input'],{cwd:j.dir,timeout:60000});const p=JSON.parse(r.out),v=p.streams.find(x=>x.codec_type==='video');let duration=Number(p.format.duration||v?.duration);if(!v||!Number.isFinite(duration)||duration<=0)throw Error('Arquivo não contém um vídeo válido.');const rotation=Number(v.side_data_list?.find(x=>x.rotation!==undefined)?.rotation||v.tags?.rotate||0);const rotate=Math.abs(rotation)%180===90;return {duration,width:rotate?v.height:v.width,height:rotate?v.width:v.height,audio:p.streams.some(x=>x.codec_type==='audio')};}
function settingsOf(s){const e=s.edit&&typeof s.edit==='object'?s.edit:{};return {ratio:s.ratio,quality:Number(s.quality),fit:s.fit==='contain'?'contain':'cover',musicVolume:Math.max(0,Math.min(1,Number(s.musicVolume||.25))),transition:['fade','crossfade'].includes(s.transition)?s.transition:'none',mute:!!s.mute,watermark:String(s.watermark||'').slice(0,60),captionSize:['small','medium','large'].includes(s.captionSize)?s.captionSize:'medium',captionColor:s.captionColor==='yellow'?'yellow':'white',subs:Array.isArray(s.subs)?s.subs.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start>=0&&x.end>x.start&&typeof x.text==='string').slice(0,10000):[],edit:{speed:Math.max(.5,Math.min(4,Number(e.speed||1))),volume:Math.max(0,Math.min(3,Number(e.volume||1))),brightness:Math.max(-1,Math.min(1,Number(e.brightness||0))),contrast:Math.max(.5,Math.min(2,Number(e.contrast||1))),saturation:Math.max(0,Math.min(3,Number(e.saturation||1))),zoom:Math.max(0,Math.min(100,Number(e.zoom||0))),rotation:[-270,-180,-90,0,90,180,270].includes(Number(e.rotation||0))?Number(e.rotation||0):0,text:String(e.text||'').slice(0,200),textSize:Math.max(2,Math.min(15,Number(e.textSize||5))),textColor:['white','yellow','black','red'].includes(e.textColor)?e.textColor:'white',textY:Math.max(0,Math.min(100,Number(e.textY||82)))}};}
async function processJob(j,opts){
 let settings=settingsOf(opts);const duration=j.source.duration;
 let parts=Array.isArray(opts.timeline)&&opts.timeline.length?opts.timeline.map(x=>({start:Number(x.start),end:Number(x.end)})).filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start&&x.end<=duration):planCuts(Number(opts.start),Math.min(duration,Number(opts.end)),Number(opts.length),!!opts.skipTail);
 if(Number(opts.only)>=1)parts=parts.filter((_,i)=>i+1===Number(opts.only));
 if(opts.skipSilence){if(!j.silences)throw Error('Analise o som primeiro.');parts=ranking(parts,j.silences).filter(p=>p.score>=20);if(!parts.length)throw Error('Nenhum corte com som suficiente.');}
 if(opts.trimSilence){
  if(!j.silences)throw Error('Analise o som primeiro.');
  parts=parts.filter(p=>audibleSpans(p,j.silences).length);
  if(!parts.length)throw Error('Nenhum trecho audível para exportar.');
 }
 dimensions(settings.ratio,settings.quality,j.source.width,j.source.height);
 j.clips=[];j.state='processing';j.error='';j.progress=0;j.total=parts.length;j.cancelled=false;
 const font=await readFile(join(pub,'dm-sans-bold.ttf'));await writeFile(join(j.dir,'font.ttf'),font);
 const perPart=opts.edits&&typeof opts.edits==='object'?opts.edits:{};
 if(settings.watermark)await writeFile(join(j.dir,'watermark.txt'),settings.watermark);
 for(let i=0;i<parts.length;i++){
  if(j.cancelled)throw Error('Cancelado');
  const part=parts[i],sub=subtitlesForPart(settings.subs,part),number=Number(opts.only||i+1);
  if(perPart[number])settings.edit={...settings.edit,...perPart[number]};
  if(sub)await writeFile(join(j.dir,'captions.srt'),sub);
  await run(ffmpeg,ffArgs('input',`clip-${number}.mp4`,part,settings,j.source,sub?'captions.srt':null,settings.watermark?'watermark.txt':null,'font.ttf',existsSync(join(j.dir,'music'))?join(j.dir,'music'):null),{cwd:j.dir,job:j,onLine(l){if(l.startsWith('out_time_us=')){const t=Number(l.slice(12))/1e6;j.progress=Math.min(99,Math.max(j.progress,100*(i+Math.min(1,t/(part.end-part.start)))/parts.length));}}});
  let trimmed=false;
  if(opts.trimSilence){
   const spans=audibleSpans(part,j.silences);
   if(spans.length>100)throw Error('Muitas pausas neste corte. Use uma duração menor.');
   if(spans.length!==1||spans[0].start>.02||spans[0].end<part.end-part.start-.02){
    const withAudio=j.source.audio&&!settings.mute;
    const f=spans.flatMap((x,k)=>[
      `[0:v]trim=start=${x.start.toFixed(3)}:end=${x.end.toFixed(3)},setpts=PTS-STARTPTS[v${k}]`,
      ...(withAudio?[`[0:a]atrim=start=${x.start.toFixed(3)}:end=${x.end.toFixed(3)},asetpts=PTS-STARTPTS[a${k}]`]:[])
    ]);
    f.push(spans.map((_,k)=>`[v${k}]${withAudio?`[a${k}]`:''}`).join('')+`concat=n=${spans.length}:v=1:a=${withAudio?1:0}[v]${withAudio?'[a]':''}`);
    await run(ffmpeg,['-hide_banner','-nostdin','-y','-i',`clip-${number}.mp4`,'-filter_complex_threads','1','-filter_complex',f.join(';'),'-map','[v]',...(withAudio?['-map','[a]','-c:a','aac']:['-an']),'-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p','-movflags','+faststart','trimmed.mp4'],{cwd:j.dir,job:j});
    await rm(join(j.dir,`clip-${number}.mp4`));await rename(join(j.dir,'trimmed.mp4'),join(j.dir,`clip-${number}.mp4`));trimmed=true;
   }
  }
  j.clips.push({...part,trimmed,index:number,size:(await stat(join(j.dir,`clip-${number}.mp4`))).size,url:`/api/files/${j.id}/${number}`});j.progress=100*number/parts.length;
 }j.state='done';j.progress=100;
}
async function analyze(j){
 if(!j.source.audio){j.silences=[{start:0,end:j.source.duration}];return j.silences}
 const {err}=await run(ffmpeg,['-hide_banner','-nostdin','-i','input','-vn','-af','silencedetect=noise=-35dB:d=0.6','-f','null','-'],{cwd:j.dir,job:j,timeout:30*60*1000});
 let last=null;const result=[];for(const l of err.split('\n')){let m=l.match(/silence_start: ([\d.]+)/);if(m)last=Number(m[1]);m=l.match(/silence_end: ([\d.]+)/);if(m&&last!==null){result.push({start:last,end:Number(m[1])});last=null;}}
 if(last!==null)result.push({start:last,end:j.source.duration});j.silences=result;
 try{const sceneRun=await run(ffmpeg,['-hide_banner','-nostdin','-i','input','-vf',"select='gt(scene,0.35)',showinfo","-an","-f","null","-"],{cwd:j.dir,job:j,timeout:30*60*1000});j.scenes=[...sceneRun.err.matchAll(/pts_time:([0-9.]+)/g)].map(m=>Number(m[1])).filter(Number.isFinite)}catch{j.scenes=[]}return result;
}
const server=http.createServer(async(req,res)=>{
 try{
  const uri=new URL(req.url,'http://localhost'),path=uri.pathname;
  const host=(req.headers.host||'').split(':')[0];if(!['localhost','127.0.0.1'].includes(host)){return json(res,403,{error:'Servidor local.'})}
  if(req.headers.origin&&!['http://'+req.headers.host].includes(req.headers.origin)){return json(res,403,{error:'Origem não permitida.'})}
  if(path==='/api/status'&&req.method==='GET')return json(res,200,{ffmpeg:ffAvailable,whisper:whisperAvailable,token});
  if(path.startsWith('/api/')){
   if(path.startsWith('/api/files/')){const m=/^\/api\/files\/([a-f0-9-]+)\/(\d+)$/.exec(path);const j=m&&sessions.get(m[1]);const clip=j?.clips?.find(c=>c.index===Number(m[2]));if(!clip)return json(res,404,{error:'Arquivo não encontrado.'});return await streamFile(req,res,join(j.dir,`clip-${clip.index}.mp4`),'video/mp4');}
   if(req.headers['x-clipflow-token']!==token)return json(res,403,{error:'Token local inválido.'});
   if(!ffAvailable)return json(res,503,{error:'FFmpeg não está disponível.'});
   if(path==='/api/upload'&&req.method==='POST'){
    if(busy||sessions.size>=5)return json(res,429,{error:'Motor ocupado ou limite de arquivos locais atingido.'});
    if(Number(req.headers['content-length'])>maxUpload)return json(res,413,{error:'Limite de 2 GB no modo local.'});
    const dir=await mkdtemp(join(tmpdir(),'clipflow-')),id=randomUUID();let total=0; const j={dir,id,state:'upload',clips:[],progress:0,created:Date.now()};sessions.set(id,j);
    try{await pipeline(req,new Transform({transform(b,e,cb){total+=b.length;cb(total>maxUpload?Error('Arquivo acima de 2 GB.'):null,b)}}),createWriteStream(join(dir,'input')));j.source=await probe(j);j.state='ready';return json(res,200,{id,...j.source});}catch(e){sessions.delete(id);await rm(dir,{recursive:true,force:true});throw e;}
   }
   const musicMatch=/^\/api\/jobs\/([a-f0-9-]+)\/music$/.exec(path);
   if(musicMatch&&req.method==='POST'){const j=sessions.get(musicMatch[1]);if(!j||busy)return json(res,404,{error:'Projeto local não encontrado.'});if(Number(req.headers['content-length'])>100*1024**2)return json(res,413,{error:'Música muito grande.'});await pipeline(req,createWriteStream(join(j.dir,'music')));return json(res,200,{ok:true});}
   const match=/^\/api\/jobs\/([a-f0-9-]+)(?:\/(start|analyze|transcribe|cancel))?$/.exec(path);
   if(!match||!sessions.has(match[1]))return json(res,404,{error:'Projeto local não encontrado.'});const j=sessions.get(match[1]),action=match[2];j.created=Date.now();
   if(!action&&req.method==='GET')return json(res,200,{state:j.state,progress:j.progress,clips:j.clips,total:j.total,error:j.error});
   if(action==='cancel'&&req.method==='POST'){j.cancelled=true;j.child?.kill();return json(res,200,{ok:true});}
   if(!action&&req.method==='DELETE'){if(busy&&j.child)return json(res,409,{error:'Projeto em processamento.'});sessions.delete(j.id);await rm(j.dir,{recursive:true,force:true});return json(res,200,{ok:true});}
   if(req.method!=='POST'||busy)return json(res,409,{error:'Motor ocupado.'});
   const opts=await body(req);busy=true;j.cancelled=false;
   if(action==='start'){j.state='processing';j.progress=0;j.error='';j.clips=[];void processJob(j,opts).catch(e=>{j.error=e.message;j.state=j.cancelled?'cancelled':'error'}).finally(()=>{busy=false});return json(res,202,{ok:true});}
   try{if(action==='analyze'){const silences=await analyze(j);return json(res,200,{silences,scenes:j.scenes||[]})}if(action==='transcribe'){if(!whisperAvailable)throw Error('Configure WHISPER_BIN e WHISPER_MODEL.');if(!j.source.audio)throw Error('O vídeo não possui áudio.');await run(ffmpeg,['-y','-nostdin','-i','input','-vn','-ar','16000','-ac','1','-c:a','pcm_s16le','audio.wav'],{cwd:j.dir,job:j});await run(resolve(whisper),['-m',resolve(model),'-f','audio.wav','-l','auto','-osrt','-of','transcript'],{cwd:j.dir,job:j,timeout:60*60*1000});return json(res,200,{subtitles:parseSubtitles(await readFile(join(j.dir,'transcript.srt'),'utf8'))});}return json(res,404,{error:'Ação desconhecida.'});}finally{busy=false}
  }
  if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Método não permitido.'});
  const name=path==='/'?'index.html':decodeURIComponent(path.slice(1));if(!/^[a-zA-Z0-9_.-]+$/.test(name)||name.startsWith('.'))return json(res,404,{error:'Não encontrado.'});
  await streamFile(req,res,join(pub,name),mime[extname(name)]||'application/octet-stream');
 }catch(e){if(!res.headersSent)json(res,e.code==='ENOENT'?404:400,{error:e.message});else res.end()}
});
const cleanup=setInterval(()=>{for(const [id,j] of sessions)if(!busy&&Date.now()-j.created>60*60*1000){sessions.delete(id);void rm(j.dir,{recursive:true,force:true});}},60000);cleanup.unref();
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||4173);server.listen(port,'127.0.0.1',()=>console.log(`ClipFlow: http://localhost:${port} | FFmpeg: ${ffAvailable?'OK':'não encontrado'}`));
 const close=async()=>{for(const j of sessions.values()){j.child?.kill();await rm(j.dir,{recursive:true,force:true}).catch(()=>{})}server.close();process.exit(0)};process.on('SIGINT',close);process.on('SIGTERM',close);
}
