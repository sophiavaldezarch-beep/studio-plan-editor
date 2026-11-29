// Runs before the editor. Loads the project's plan from this device and gives the editor a local database.
(function(){
  const qs=new URLSearchParams(location.search), PID=qs.get('p')||'';
  window.PFX='sp:'+PID+':'; window.PNAME='Project';
  window.BRAND=t=>'<a href="./" style="color:inherit;text-decoration:none;border:1px solid #cfc9e2;padding:3px 8px;margin-right:6px">&larr; Hub</a>'+t;
  try{const f=qs.get('f');if(f)localStorage.setItem(PFX+'L2:floor',f)}catch(e){}
  const openDB=()=>new Promise((res,rej)=>{const q=indexedDB.open('studioHub',2);q.onupgradeneeded=()=>{const d=q.result;if(!d.objectStoreNames.contains('p'))d.createObjectStore('p',{keyPath:'id'});if(!d.objectStoreNames.contains('docs'))d.createObjectStore('docs',{keyPath:'k'})};q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
  const tx=(db,st,mode,fn)=>new Promise((res,rej)=>{const t=db.transaction(st,mode);const r=fn(t.objectStore(st));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error)});
  let DBH=null;
  function local(){
    const key=(c,id)=>PID+'/'+c+'/'+id;
    const doc=p=>{const i=p.lastIndexOf('/'),c=p.slice(0,i),id=p.slice(i+1);return{
      set:v=>tx(DBH,'docs','readwrite',s=>s.put({k:key(c,id),pid:PID,c,id,v,t:Date.now()})),
      delete:()=>tx(DBH,'docs','readwrite',s=>s.delete(key(c,id))),
      get:async()=>{const r=await tx(DBH,'docs','readonly',s=>s.get(key(c,id)));return{exists:!!r,id,data:()=>r&&r.v}}}};
    return{doc,collection:c=>({get:()=>new Promise((res,rej)=>{const out=[];const t=DBH.transaction('docs');const q=t.objectStore('docs').openCursor(IDBKeyRange.bound(PID+'/'+c+'/',PID+'/'+c+'/￿'));q.onsuccess=()=>{const cu=q.result;if(cu){const r=cu.value;out.push({id:r.id,data:()=>r.v});cu.continue()}else res({docs:out})};q.onerror=()=>rej(q.error)}),doc:id=>doc(c+'/'+id)})};
  }
  const downloads={save:async({filename,data})=>{const b=new Blob([data],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)}};
  window.claude={use:async n=>{if(n==='db')return DBH?local():null;if(n==='downloads')return downloads;return null}};
  window.__ready=(async()=>{
    try{DBH=await openDB()}catch(e){alertBox('This device blocked saving. Open the app from its home screen icon.');return}
    const p=await tx(DBH,'p','readonly',s=>s.get(PID));
    if(!p||!p.start){alertBox('This project has no plan yet. Go back to the hub and press "Add plan start file".');return new Promise(()=>{})}
    window.PNAME=(p.name||'Project').replace(/[^A-Za-z0-9_-]+/g,'_');document.title=p.name+' · Plan Editor';
    const put=(id,v)=>{const el=document.getElementById(id);if(el&&v)el.textContent=JSON.stringify(v)};
    put('d0',p.start.d0);put('d1',p.start.d1);
    // In the app, the send button saves the Rhino file (there is no live link to Claude offline)
    setTimeout(()=>{const b=document.getElementById('send'),c=document.getElementById('copy');if(b&&c){b.textContent='Save for Rhino';b.onclick=()=>c.onclick&&c.onclick()}},0);
  })();
  function alertBox(t){const show=()=>{const d=document.createElement('div');d.style.cssText='position:fixed;left:16px;right:16px;bottom:16px;background:#2b2a45;color:#fff;padding:14px 16px;z-index:99;font:15px system-ui';d.innerHTML=t+' <a href="./" style="color:#a9cdee">Back to hub</a>';document.body.appendChild(d)};if(document.readyState==='loading')addEventListener('DOMContentLoaded',show);else show()}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
