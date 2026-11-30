// Runs before the editor. Loads the project's plan from this device and gives the editor a local database.
(function(){
  const qs=new URLSearchParams(location.search), PID=qs.get('p')||'';
  window.PFX='sp:'+PID+':'; window.PNAME='Project';
  window.BRAND=t=>'<a href="./" class="homeLink" aria-label="Home, back to the project dashboard" style="display:inline-flex;align-items:center;gap:6px;color:#fff;background:#2a2a2e;text-decoration:none;border-radius:999px;padding:5px 14px;margin-right:8px;font-weight:600"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>Home</a>'+t;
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
// Home button: always-visible way back to the project dashboard
(function(){function add(){if(document.getElementById('homeBtn'))return;const a=document.createElement('a');a.id='homeBtn';a.href='./';a.setAttribute('aria-label','Home, back to the project dashboard');
 a.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg><span>Home</span>';
 a.style.cssText='position:fixed;right:max(12px,env(safe-area-inset-right,0px));bottom:max(14px,env(safe-area-inset-bottom,0px));z-index:9999;display:flex;align-items:center;gap:8px;padding:10px 18px;min-height:44px;border-radius:999px;background:#2a2a2e;color:#fff;font:600 15px Inter,Helvetica,Arial,sans-serif;text-decoration:none;box-shadow:0 6px 20px rgba(0,0,0,.25)';
 a.onclick=e=>{e.preventDefault();setTimeout(()=>{location.href='./'},350)};document.body.appendChild(a);const chk=()=>{const l=document.querySelector('.homeLink');a.style.display=l&&l.offsetParent&&l.getBoundingClientRect().width>0?'none':'flex'};setTimeout(chk,400);setTimeout(chk,2000);addEventListener('resize',chk)}
 if(document.body)add();else document.addEventListener('DOMContentLoaded',add)})();

// When another device's changes arrive for this project, offer a reload (edits here are already saved).
addEventListener('studio-sync-applied',e=>{try{if(!(e.detail||[]).includes(new URLSearchParams(location.search).get("p")))return}catch(x){return}if(document.getElementById('syncNew'))return;try{if(Date.now()-(+sessionStorage.getItem('syncNewOff')||0)<600000)return}catch(x){}const d=document.createElement('div');d.id='syncNew';d.style.cssText='position:fixed;left:16px;bottom:104px;z-index:10000;background:rgba(42,42,46,.92);color:#fff;border-radius:999px;padding:4px 4px 4px 12px;font:500 12px Inter,Helvetica,Arial,sans-serif;display:flex;gap:6px;align-items:center;box-shadow:0 3px 10px rgba(0,0,0,.2)';d.innerHTML='Updated from your other device <button data-a="r" style="border:0;background:#fff;color:#2a2a2e;border-radius:999px;padding:4px 10px;font:600 12px Inter,Helvetica,Arial,sans-serif;cursor:pointer">Show</button><button data-a="x" aria-label="Close" style="border:0;background:transparent;color:#fff;border-radius:999px;padding:4px 8px;font:600 14px Inter,Helvetica,Arial,sans-serif;cursor:pointer">&times;</button>';const close=()=>{d.remove();try{sessionStorage.setItem('syncNewOff',Date.now())}catch(x){}};d.querySelector('[data-a=r]').onclick=()=>location.reload();d.querySelector('[data-a=x]').onclick=close;document.body.appendChild(d);setTimeout(()=>d.remove(),8000)});
