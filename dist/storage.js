let dbPromise;
function db(){return dbPromise||=new Promise((res,rej)=>{const req=indexedDB.open('clipflow-studio',1);req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'id'});req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});}
async function txn(mode,action){const d=await db();return new Promise((res,rej)=>{const t=d.transaction('projects',mode),r=action(t.objectStore('projects'));t.oncomplete=()=>res(r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});}
export const localProjects=()=>txn('readonly',s=>s.getAll());
export const keepProject=p=>txn('readwrite',s=>s.put(p));
export const eraseProject=id=>txn('readwrite',s=>s.delete(id));
