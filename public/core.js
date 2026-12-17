export function seconds(v) {
  if (!Number.isFinite(v)) return "00:00";
  const n=Math.max(0,Math.floor(v)), h=Math.floor(n/3600);
  return (h?String(h).padStart(2,"0")+":":"")+String(Math.floor(n/60)%60).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
}
export function sizeText(n){return n>=1073741824?(n/1073741824).toFixed(2)+" GB":n>=1048576?(n/1048576).toFixed(1)+" MB":Math.round(n/1024)+" KB";}
export function planCuts(start,end,length,skipTail=false){
  start=Number(start);end=Number(end);length=Number(length);
  if(![start,end,length].every(Number.isFinite)||start<0||end<=start||length<1||length>600)throw Error("Intervalo ou duração inválida.");
  const result=[];
  for(let t=start;t<end-0.001;t+=length){
    if(result.length>=300)throw Error("Máximo de 300 cortes por projeto. Reduza o intervalo.");
    const e=Math.min(t+length,end);
    if(skipTail&&e-t<length-0.001)break;
    result.push({start:t,end:e});
  }
  if(!result.length)throw Error("Nenhum corte dentro do intervalo selecionado.");
  return result;
}
export function dimensions(ratio,quality,sourceW=1920,sourceH=1080){
  const q=Number(quality);if(![360,480,720,1080,2160].includes(q))throw Error("Resolução inválida.");
  const even=n=>Math.max(2,Math.round(n/2)*2);
  if(ratio==="9:16")return {width:q,height:even(q*16/9)};
  if(ratio==="1:1")return {width:q,height:q};
  if(ratio==="16:9")return {width:even(q*16/9),height:q};
  if(ratio==="original"){
    const factor=Math.min(1,q/Math.min(sourceW,sourceH));
    return {width:even(sourceW*factor),height:even(sourceH*factor)};
  }
  throw Error("Formato inválido.");
}
export function parseSubtitles(input){
  const clean=input.replace(/^\uFEFF/,"").replace(/\r/g,"").trim();
  const parse=t=>{const p=t.replace(",",".").split(":").map(Number);return p.reduce((a,b)=>a*60+b,0);};
  const out=[];
  for(const block of clean.split(/\n\s*\n/)){
    const lines=block.split("\n"),i=lines.findIndex(l=>l.includes("-->"));
    if(i<0)continue;
    const [a,b]=lines[i].split("-->").map(x=>x.trim().split(/\s+/)[0]);
    const start=parse(a),end=parse(b),text=lines.slice(i+1).join("\n").replace(/<[^>]*>/g,"").trim();
    if(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&text)out.push({start,end,text:text.slice(0,400)});
  }
  return out.sort((a,b)=>a.start-b.start).slice(0,10000);
}
export function safeName(s){return s.replace(/\.[^.]+$/,"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,70)||"video";}
export function ranking(parts,silences=[]){
  return parts.map(p=>{
    const silent=silences.reduce((s,x)=>s+Math.max(0,Math.min(p.end,x.end)-Math.max(p.start,x.start)),0);
    return {...p,score:Math.round(100*Math.max(0,1-silent/(p.end-p.start)))};
  });
}

// Retira pausas detectadas, preservando 120 ms de contexto em cada borda.
export function audibleSpans(part,silences,pad=.12){
 let cursor=part.start;const spans=[];
 for(const x of [...silences].sort((a,b)=>a.start-b.start)){
  const a=Math.max(part.start,x.start+pad),b=Math.min(part.end,x.end-pad);
  if(b<=a||b<=cursor||a>=part.end)continue;
  if(a>cursor+.02)spans.push({start:cursor-part.start,end:a-part.start});
  cursor=Math.max(cursor,b);
 }
 if(cursor<part.end-.02)spans.push({start:cursor-part.start,end:part.end-part.start});
 return spans;
}
