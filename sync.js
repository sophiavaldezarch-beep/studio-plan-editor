/* Studio cloud sync.
   Every edit is saved on this device first (IndexedDB), so working offline never loses anything.
   When online, this file copies changes to a private GitHub repo the owner chose, and pulls changes
   made on her other devices. Rules:
   - One file per project, one file per plan building doc, images stored once as blobs.
   - If the same file changed on two devices, the newer edit wins and the other one is written to
     backups/ in the repo (and git history keeps every sync), so nothing is thrown away.
   The access key lives only in this device's storage and is sent only to api.github.com. */
(function(){
const CFG='sync:cfg',STK='sync:state',LOCK='sync:lock',API='https://api.github.com';
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const cfg=()=>ls.get(CFG,null);
let status={state:'off',msg:'Cloud sync is off',t:0,waiting:0},busy=false,again=false;
function setStatus(state,msg){status={...status,state,msg,t:Date.now()};paint();try{window.dispatchEvent(new CustomEvent('studio-sync',{detail:status}))}catch(e){}}
// ---- small helpers
function hsh(s){let h=5381,i=s.length;while(i)h=(h*33)^s.charCodeAt(--i);return (h>>>0).toString(36)+':'+s.length}
const shaCache=new Map();
async function sha1(s){const ck=s.length+':'+s.slice(0,80)+s.slice(-80);if(shaCache.has(ck))return shaCache.get(ck);const b=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(s));const h=[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');shaCache.set(ck,h);return h}
function b64(s){const u=new TextEncoder().encode(s);let out='';for(let i=0;i<u.length;i+=0x8000)out+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(out)}
function unb64(b){const bin=atob(b.replace(/\n/g,''));const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new TextDecoder().decode(u)}
function openDB(){return new Promise((r,j)=>{const q=indexedDB.open('studioHub');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)})}
function all(d,s){return new Promise(r=>{try{const q=d.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result||[]);q.onerror=()=>r([])}catch(e){r([])}})}
function put(d,s,v){return new Promise(r=>{try{const t=d.transaction(s,'readwrite');t.objectStore(s).put(v);t.oncomplete=()=>r(true);t.onerror=()=>r(false)}catch(e){r(false)}})}
function del(d,s,k){return new Promise(r=>{try{const t=d.transaction(s,'readwrite');t.objectStore(s).delete(k);t.oncomplete=()=>r(true);t.onerror=()=>r(false)}catch(e){r(false)}})}
async function gh(path,opt={}){const c=cfg();const r=await fetch(API+'/repos/'+c.repo+path,{...opt,headers:{'Authorization':'Bearer '+c.token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.body?{'Content-Type':'application/json'}:{})}});
  if(!r.ok){const e=new Error('GitHub '+r.status);e.status=r.status;try{e.body=await r.json()}catch(x){}throw e}return r.status===204?null:r.json()}
async function split(obj,blobs){const walk=async v=>{if(typeof v==='string'&&v.startsWith('data:')&&v.length>1500){const h=await sha1(v);blobs[h]=v;return '@blob:'+h}
  if(Array.isArray(v)){const o=[];for(const x of v)o.push(await walk(x));return o}
  if(v&&typeof v==='object'){const o={};for(const k of Object.keys(v))o[k]=await walk(v[k]);return o}return v};return walk(obj)}
async function join(obj,getBlob){const walk=async v=>{if(typeof v==='string'&&v.startsWith('@blob:'))return (await getBlob(v.slice(6)))||'';
  if(Array.isArray(v)){const o=[];for(const x of v)o.push(await walk(x));return o}
  if(v&&typeof v==='object'){const o={};for(const k of Object.keys(v))o[k]=await walk(v[k]);return o}return v};return walk(obj)}
// ---- one sync pass
async function syncOnce(){
  const c=cfg();if(!c||!c.repo||!c.token){setStatus('off','Cloud sync is off');return}
  if(!navigator.onLine){const n=await countWaiting();setStatus('offline',n?'Offline \u00b7 '+n+' change'+(n>1?'s':'')+' saved on this device':'Offline \u00b7 saved on this device');return}
  const lk=ls.get(LOCK,0);if(Date.now()-lk<20000&&lk!==myLock){if(status.state==='off')setStatus('ok','Saved on this device');setTimeout(run,6000);return}myLock=Date.now();ls.set(LOCK,myLock);
  setStatus('sync','Syncing\u2026');
  const D=await openDB();const S=ls.get(STK,{});const first=!Object.keys(S).length;
  // remote state
  let head=null,tree={};
  try{const ref=await gh('/git/ref/heads/main');head=ref.object.sha;const cm=await gh('/git/commits/'+head);const t=await gh('/git/trees/'+cm.tree.sha+'?recursive=1');for(const e of t.tree)if(e.type==='blob')tree[e.path]=e.sha}
  catch(e){if(e.status===404||e.status===409){await gh('/contents/README.md',{method:'PUT',body:JSON.stringify({message:'Start Studio sync',content:b64('Studio project hub data. Written by the Studio app. Every sync is a commit; backups/ keeps versions that lost a conflict.\n')})});return syncOnce()}throw e}
  // local state
  const projects=await all(D,'p'),docs=await all(D,'docs');const local={},times={},blobs={};
  const remoteNames=new Set();
  if(first){for(const path of Object.keys(tree)){const m=path.match(/^projects\/([^/]+)\/project\.json$/);if(m)remoteNames.add(m[1])}}
  for(const p of projects){if(p.localOnly)continue;
    if(first&&remoteNames.size&&!remoteNames.has(p.id)){p.localOnly=true;p.name=p.name.replace(/ \(this device\)$/,'')+' (this device)';await put(D,'p',p);continue}
    const path='projects/'+p.id+'/project.json';local[path]=JSON.stringify(await split(p,blobs));times[path]=p.saved||0}
  const localOnly=new Set(projects.filter(p=>p.localOnly).map(p=>p.id));
  for(const r of docs){if(localOnly.has(r.pid))continue;const path='projects/'+r.pid+'/docs/'+r.c+'/'+r.id+'.json';local[path]=JSON.stringify({v:r.v,t:r.t});times[path]=r.t||0}
  // a doc that was synced before and is now gone locally = reset on this device -> tombstone
  for(const path of Object.keys(S)){if(/\/docs\//.test(path)&&!(path in local)&&S[path].h!=='tomb'){const pid=path.split('/')[1];if(localOnly.has(pid))continue;local[path]=JSON.stringify({deleted:true,t:Date.now()});times[path]=Date.now()}}
  for(const h of Object.keys(blobs))local['blobs/'+h+'.txt']=blobs[h];
  const pushes=[],applies=[],backups=[];let nConf=0;
  const fetchText=async sha=>unb64((await gh('/git/blobs/'+sha)).content);
  for(const path of new Set([...Object.keys(local),...Object.keys(tree)])){
    if(path.startsWith('backups/')||path==='README.md')continue;
    const L=local[path],R=tree[path],s=S[path];
    if(path.startsWith('blobs/')){if(L&&!R)pushes.push(path);continue}
    if(!path.startsWith('projects/'))continue;
    if(L==null&&R&&!s){const pid=path.split('/')[1];if(localOnly.has(pid))continue;applies.push(path);continue}
    const lh=L!=null?hsh(L):null,lc=L!=null&&(!s||s.h!==lh),rc=R&&(!s||s.sha!==R);
    if(lc&&!rc)pushes.push(path);
    else if(rc&&!lc)applies.push(path);
    else if(lc&&rc){const rt=await fetchText(R);if(rt===L){S[path]={sha:R,h:lh};continue}
      let rT=0;try{const o=JSON.parse(rt);rT=o.saved||o.t||0}catch(e){}
      nConf++;if((times[path]||0)>=rT){backups.push([path,rt,rT]);pushes.push(path)}else{backups.push([path,L,times[path]||0]);applies.push(path);tree['__txt:'+path]=rt}}
  }
  // apply remote changes
  let changedPids=new Set();
  const blobCache={};const getBlob=async h=>{if(blobs[h])return blobs[h];if(blobCache[h])return blobCache[h];const sh=tree['blobs/'+h+'.txt'];if(!sh)return '';return blobCache[h]=await fetchText(sh)};
  for(const path of applies){const txt=tree['__txt:'+path]||await fetchText(tree[path]);const o=JSON.parse(txt);const parts=path.split('/');const pid=parts[1];
    if(parts[2]==='project.json'){const p=await join(o,getBlob);await put(D,'p',p)}
    else{const c=parts[3],id=parts[4].replace(/\.json$/,'');const k=pid+'/'+c+'/'+id;if(o.deleted)await del(D,'docs',k);else await put(D,'docs',{k,pid,c,id,v:o.v,t:o.t})}
    S[path]={sha:tree[path],h:o.deleted?'tomb':hsh(txt)};changedPids.add(pid)}
  // push local changes as one commit
  if(pushes.length||backups.length){
    const entries=[];const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    for(const path of pushes){const b=await gh('/git/blobs',{method:'POST',body:JSON.stringify({content:b64(local[path]),encoding:'base64'})});entries.push({path,mode:'100644',type:'blob',sha:b.sha});S['__new:'+path]={sha:b.sha,h:/^blobs\//.test(path)?'blob':(JSON.parse(local[path]).deleted?'tomb':hsh(local[path]))}}
    for(const [path,txt,t] of backups){const b=await gh('/git/blobs',{method:'POST',body:JSON.stringify({content:b64(txt),encoding:'base64'})});entries.push({path:'backups/'+path.replace(/\.json$/,'')+'__'+(t?new Date(t).toISOString().replace(/[:.]/g,'-'):stamp)+'.json',mode:'100644',type:'blob',sha:b.sha})}
    const cm=await gh('/git/commits/'+head);
    const nt=await gh('/git/trees',{method:'POST',body:JSON.stringify({base_tree:cm.tree.sha,tree:entries})});
    const nc=await gh('/git/commits',{method:'POST',body:JSON.stringify({message:'Sync from '+(navigator.platform||'device')+' \u00b7 '+pushes.filter(p=>!p.startsWith('blobs/')).length+' change(s)'+(nConf?' \u00b7 '+nConf+' kept in backups':''),tree:nt.sha,parents:[head]})});
    try{await gh('/git/refs/heads/main',{method:'PATCH',body:JSON.stringify({sha:nc.sha})})}
    catch(e){if(e.status===422){for(const k of Object.keys(S))if(k.startsWith('__new:'))delete S[k];ls.set(STK,S);again=true;setStatus('sync','Another device synced, trying again\u2026');return}throw e}
    for(const k of Object.keys(S))if(k.startsWith('__new:')){S[k.slice(6)]=S[k];delete S[k]}
  }
  ls.set(STK,S);ls.set(LOCK,0);myLock=0;
  setStatus('ok','Synced'+(nConf?' \u00b7 '+nConf+' older version'+(nConf>1?'s':'')+' kept in backups':''));
  if(changedPids.size){try{window.dispatchEvent(new CustomEvent('studio-sync-applied',{detail:[...changedPids]}))}catch(e){}}
}
let myLock=0;
async function countWaiting(){try{const D=await openDB(),S=ls.get(STK,{});const docs=await all(D,'docs'),ps=await all(D,'p');let n=0;
  for(const r of docs){const s=S['projects/'+r.pid+'/docs/'+r.c+'/'+r.id+'.json'];if(!s||s.h!==hsh(JSON.stringify({v:r.v,t:r.t})))n++}
  for(const p of ps){const s=S['projects/'+p.id+'/project.json'];if(!p.localOnly&&(!s||(p.saved||0)>(status.lastOk||0)))n++}return n}catch(e){return 0}}
async function run(){if(busy){again=true;return}busy=true;try{await syncOnce();if(status.state==='ok')status.lastOk=Date.now()}catch(e){try{console.warn('sync',e&&e.stack)}catch(x){}ls.set(LOCK,0);myLock=0;
  setStatus('err',e.status===401||e.status===403?'Sync key not accepted. Check it in Project file':e.status===404?'Sync folder not found. Check the name in Project file':'Sync paused, will retry ('+(e.message||'error')+')')}
  busy=false;if(again){again=false;setTimeout(run,1500)}}
// ---- status pill
let pill=null;
function paint(){if(!document.body)return;if(!pill){pill=document.createElement('button');pill.id='syncPill';pill.type='button';pill.onclick=()=>run();document.body.appendChild(pill)}
  const col={ok:'#5f8f4f',sync:'#3f5fa8',offline:'#a07c1e',err:'#c83a3a',off:'#8a8a94'}[status.state]||'#8a8a94';
  const ago=status.state==='ok'&&status.t?(' '+agoTxt(status.t)):'';
  pill.innerHTML='<i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:'+col+';margin-right:7px"></i>'+status.msg+ago;
  pill.title=status.state==='off'?'Turn on in Project file':'Tap to sync now';
  pill.style.cssText='position:fixed;left:max(12px,env(safe-area-inset-left,0px));bottom:max(12px,env(safe-area-inset-bottom,0px));z-index:9998;display:flex;align-items:center;font:500 12.5px Inter,Helvetica,Arial,sans-serif;color:#2a2a2e;background:rgba(255,255,255,.92);border:1px solid #d9d9de;border-radius:999px;padding:7px 12px;min-height:34px;box-shadow:0 3px 12px rgba(0,0,0,.12);cursor:pointer;max-width:calc(100vw - 150px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis'+(window.SYNC_PILL_CSS||'')}
function agoTxt(t){const s=(Date.now()-t)/1000;return s<60?'just now':s<3600?Math.round(s/60)+' min ago':Math.round(s/3600)+' h ago'}
// ---- public API + triggers
window.StudioSync={run,status:()=>status,
  async connect(repo,token){repo=repo.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/$/,'');ls.set(CFG,{repo,token:token.trim()});
    try{const r=await gh('');if(!r.private){ls.set(CFG,null);return 'This folder is public. Make it private on GitHub first, so your drawings stay private.'}}catch(e){ls.set(CFG,null);return e.status===404?'Could not find '+repo+'. Check the name, and that the key can see it.':'The key was not accepted ('+e.status+').'}
    ls.set(STK,{});setTimeout(run,100);return ''},
  disconnect(){ls.set(CFG,null);setStatus('off','Cloud sync is off')},
  config(){const c=cfg();return c?{repo:c.repo}:null}};
addEventListener('online',()=>setTimeout(run,800));addEventListener('offline',()=>run());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'||document.visibilityState==='visible')run()});
setInterval(()=>{if(cfg())run();else paint()},20000);setInterval(paint,30000);
if(cfg())status={state:'ok',msg:'Saved on this device',t:0,waiting:0};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{paint();setTimeout(run,1500)});else{paint();setTimeout(run,1500)}
})();
