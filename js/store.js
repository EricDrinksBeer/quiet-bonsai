// Her trees, kept twice: in localStorage (instant) and IndexedDB (roomier, and kept longer). Works even if one is missing.
const mem=new Map(), stamp=v=>{ const m=/"updated":(\d+)/.exec(v||''); return m?+m[1]:0; };
let db=null; const LS=(()=>{ try{ const s=self.localStorage; s.setItem('qb-test','1'); s.removeItem('qb-test'); return s; }catch{ return null; } })();
const tx=(mode,f)=>new Promise((ok,no)=>{ if(!db) return ok(null); try{ const t=db.transaction('kv',mode), r=f(t.objectStore('kv')); t.oncomplete=()=>ok(r&&r.result); t.onerror=t.onabort=()=>no(t.error); }catch(e){ no(e); } });
const after=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))]);
export const store={
  lasting:()=>!!(db||LS),
  async ready(){ await after(new Promise(r=>{ try{ const q=indexedDB.open('quiet-bonsai',1); q.onupgradeneeded=()=>q.result.createObjectStore('kv'); q.onsuccess=()=>{ db=q.result; db.onversionchange=()=>{ db.close(); db=null; }; r(); }; q.onerror=q.onblocked=()=>r(); }catch{ r(); } }),1800);
    if(db){ try{ const [k,v]=await after(Promise.all([tx('readonly',s=>s.getAllKeys()),tx('readonly',s=>s.getAll())]),2500)||[[],[]]; (k||[]).forEach((key,i)=>{ if(typeof v[i]!=='string') return; const l=this.local(key); if(l==null) mem.set(key,v[i]); else if(key.startsWith('qb-tree-')&&stamp(v[i])>stamp(l)) mem.set(key,v[i]); }); }catch{} }
    if(LS&&db) for(const k of this.keys()) if(!mem.has(k)){ const v=this.local(k); if(v!=null) tx('readwrite',s=>s.put(v,k)).catch(()=>{}); }
    try{ navigator.storage?.persist?.(); }catch{} },
  local(k){ try{ return LS?LS.getItem(k):null; }catch{ return null; } },
  get(k){ return mem.get(k)??this.local(k); },
  keys(){ const s=new Set(mem.keys()); try{ for(let i=0;i<LS.length;i++){ const k=LS.key(i); if(k.startsWith('qb-')) s.add(k); } }catch{} return [...s]; },
  // true when a lasting copy was made
  async set(k,v){ mem.set(k,v); let ok=this.setLocal(k,v); if(db){ try{ await tx('readwrite',s=>s.put(v,k)); ok=true; }catch{} } return ok; },
  setLocal(k,v){ if(!LS) return false; for(let i=0;i<6;i++){ try{ LS.setItem(k,v); return true; }catch{ const pics=[]; try{ for(let j=0;j<LS.length;j++){ const q=LS.key(j); if((q.startsWith('qb-pic-')||q.startsWith('qb-photo-'))&&q!==k) pics.push(q); } }catch{} if(!pics.length) break; for(const q of pics.slice(0,3)){ const old=LS.getItem(q); if(!mem.has(q)) mem.set(q,old); LS.removeItem(q); } } } try{ LS.removeItem(k); }catch{} return false; },
  del(k){ mem.delete(k); try{ LS?.removeItem(k); }catch{} if(db) tx('readwrite',s=>s.delete(k)).catch(()=>{}); },
  forget(k){ mem.delete(k); }, // another tab changed it
};
