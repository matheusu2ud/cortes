// ZIP clássico, sem compressão (vídeo já é comprimido). CRC32 e diretório central.
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(buf){let c=0xffffffff;for(const b of buf)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function header(size){const data=new Uint8Array(size),v=new DataView(data.buffer);return {data,u16:(o,n)=>v.setUint16(o,n,true),u32:(o,n)=>v.setUint32(o,n,true)};}
export async function makeZip(files,onProgress=()=>{}){
  let offset=0,centralSize=0;const entries=[],central=[],enc=new TextEncoder();
  if(files.length>65535)throw Error("Muitos arquivos.");
  for(const [i,f] of files.entries()){
    const name=enc.encode(f.name),blob=f.blob,payload=new Uint8Array(await blob.arrayBuffer()),c=crc(payload);
    if(offset+blob.size+name.length+30>0xffffffff)throw Error("ZIP acima de 4 GB. Baixe os cortes individualmente.");
    const h=header(30);h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,0x800);h.u32(14,c);h.u32(18,blob.size);h.u32(22,blob.size);h.u16(26,name.length);
    const d=header(46);d.u32(0,0x02014b50);d.u16(4,20);d.u16(6,20);d.u16(8,0x800);d.u32(16,c);d.u32(20,blob.size);d.u32(24,blob.size);d.u16(28,name.length);d.u32(42,offset);
    entries.push(h.data,name,blob);central.push(d.data,name);offset+=30+name.length+blob.size;centralSize+=46+name.length;onProgress((i+1)/files.length);
  }
  if(offset+centralSize+22>0xffffffff)throw Error("ZIP muito grande.");
  const end=header(22);end.u32(0,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,centralSize);end.u32(16,offset);
  return new Blob([...entries,...central,end.data],{type:"application/zip"});
}
