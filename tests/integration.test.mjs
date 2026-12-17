import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {makeZip} from '../public/zip.js';
const ff=process.env.FFMPEG||'ffmpeg', fp=process.env.FFPROBE||'ffprobe';
const has=spawnSync(ff,['-version'],{stdio:'ignore'}).status===0&&spawnSync(fp,['-version'],{stdio:'ignore'}).status===0;
const nap=ms=>new Promise(r=>setTimeout(r,ms));
test('API local: importação, análise, cortes MP4 reais, legenda, marca-d’água, áudio e ZIP',{skip:!has,timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'clipflow-test-'));const port=43100+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port;
 const fixture=join(dir,'source.mp4');const f=spawnSync(ff,['-y','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','4.4','-af',"volume=0:enable='between(t,1.2,2.4)'",'-c:v','libx264','-threads','2','-c:a','aac','-pix_fmt','yuv420p',fixture],{encoding:'utf8'});assert.equal(f.status,0,f.stderr);
 const server=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});let logs='';server.stderr.on('data',d=>logs+=d);
 try{
  let status;for(let i=0;i<80;i++){try{status=await (await fetch(base+'/api/status')).json();break}catch{}await nap(100);}assert.ok(status?.ffmpeg,logs);
  const token=status.token;const call=async(path,method='GET',data)=>{const r=await fetch(base+'/api/'+path,{method,headers:{'x-clipflow-token':token,...(data instanceof Uint8Array?{'Content-Type':'application/octet-stream'}:data?{'Content-Type':'application/json'}:{})},...(data?{body:data instanceof Uint8Array?data:JSON.stringify(data)}:{})});const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;};
  const page=await(await fetch(base)).text();assert.ok(page.includes('ClipFlow'));const js=await fetch(base+'/app.js');assert.equal(js.status,200);
  assert.equal((await fetch(base+'/api/upload',{method:'POST',body:'x'})).status,403);
  const music=join(dir,'music.wav');const mf=spawnSync(ff,['-y','-v','error','-f','lavfi','-i','sine=frequency=220:sample_rate=44100','-t','5','-c:a','pcm_s16le',music],{encoding:'utf8'});assert.equal(mf.status,0,mf.stderr);
  const j=await call('upload','POST',await readFile(fixture));assert.ok(j.duration>4);await call('jobs/'+j.id+'/music','POST',await readFile(music));assert.equal(j.width,320);assert.equal(j.audio,true);
  const analysis=await call('jobs/'+j.id+'/analyze','POST',{});assert.ok(analysis.silences.length>0);
  const opts={start:0,end:4.4,length:2,ratio:'9:16',quality:360,musicVolume:.25,transition:'fade',fit:'contain',watermark:'ClipFlow TEST',subs:[{start:.2,end:1.5,text:'Legenda de teste'}],captionColor:'yellow',captionSize:'small'};
  await call('jobs/'+j.id+'/start','POST',opts);let job;for(let i=0;i<200;i++){job=await call('jobs/'+j.id);if(['done','error','cancelled'].includes(job.state))break;await nap(250);}assert.equal(job.state,'done',job.error);assert.equal(job.clips.length,3);
  const files=[];for(let i=0;i<job.clips.length;i++){const clip=job.clips[i];const r=await fetch(base+clip.url);assert.ok(r.ok);const bytes=Buffer.from(await r.arrayBuffer());const path=join(dir,'part'+i+'.mp4');await writeFile(path,bytes);const probe=spawnSync(fp,['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'});assert.equal(probe.status,0,probe.stderr);const p=JSON.parse(probe.stdout),v=p.streams.find(s=>s.codec_type==='video');assert.equal(v.width,360);assert.equal(v.height,640);assert.ok(p.streams.some(s=>s.codec_type==='audio'));assert.ok(Math.abs(Number(p.format.duration)-(clip.end-clip.start))<.16);files.push({name:'part'+i+'.mp4',blob:new Blob([bytes])});}
  const archive=await makeZip(files);const zipPath=join(dir,'export.zip');await writeFile(zipPath,Buffer.from(await archive.arrayBuffer()));const zipBytes=await readFile(zipPath);assert.equal(zipBytes.readUInt32LE(0),0x04034b50);assert.equal(zipBytes.readUInt32LE(zipBytes.length-22),0x06054b50);assert.ok(zipBytes.includes(Buffer.from('part0.mp4')));
  await call('jobs/'+j.id+'/start','POST',{...opts,length:5,trimSilence:true,ratio:'16:9',fit:'cover',mute:false});
  for(let i=0;i<200;i++){job=await call('jobs/'+j.id);if(['done','error','cancelled'].includes(job.state))break;await nap(250);}
  assert.equal(job.state,'done',job.error);assert.equal(job.clips.length,1);assert.equal(job.clips[0].trimmed,true);
  const trimmed=join(dir,'trimmed.mp4');await writeFile(trimmed,Buffer.from(await (await fetch(base+job.clips[0].url)).arrayBuffer()));
  const tr=JSON.parse(spawnSync(fp,['-v','error','-show_streams','-show_format','-of','json',trimmed],{encoding:'utf8'}).stdout);
  assert.ok(Number(tr.format.duration)<4);assert.ok(Number(tr.format.duration)>2.5);assert.ok(tr.streams.some(s=>s.codec_type==='audio'));
  await call('jobs/'+j.id+'/start','POST',{...opts,length:5,ratio:'1:1',mute:true});
  for(let i=0;i<200;i++){job=await call('jobs/'+j.id);if(['done','error','cancelled'].includes(job.state))break;await nap(250);}
  assert.equal(job.state,'done',job.error);const muted=join(dir,'muted.mp4');await writeFile(muted,Buffer.from(await (await fetch(base+job.clips[0].url)).arrayBuffer()));
  const noAudio=JSON.parse(spawnSync(fp,['-v','error','-show_streams','-of','json',muted],{encoding:'utf8'}).stdout);assert.ok(!noAudio.streams.some(s=>s.codec_type==='audio'));assert.equal(noAudio.streams[0].width,360);assert.equal(noAudio.streams[0].height,360);
  const bad=await fetch(base+'/api/jobs/'+j.id+'/start',{method:'POST',headers:{'x-clipflow-token':token,'content-type':'application/json'},body:JSON.stringify({...opts,end:0})});assert.equal(bad.status,202);await nap(100);assert.equal((await call('jobs/'+j.id)).state,'error');
  await call('jobs/'+j.id,'DELETE');
 }finally{server.kill();await new Promise(r=>{server.once('exit',r);setTimeout(r,1000)});await rm(dir,{recursive:true,force:true});}
});
