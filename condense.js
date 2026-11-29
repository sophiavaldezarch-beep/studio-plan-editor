/* Compact top bar for the plan editor: tool groups become menus, find/zoom/save fold away,
   and the bar follows the hub's dark mode. Only moves existing buttons, so every tool works as before. */
(function(){
const css=`
.bar{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;gap:6px!important}
.bar::-webkit-scrollbar{display:none}
.bar #tools{order:0!important;flex:0 0 auto!important;flex-wrap:nowrap!important;overflow:visible!important;display:flex;gap:6px}
.bar .tg{border:0!important;margin:0!important;padding:0!important;flex-wrap:nowrap!important}
.bar .tg.cx-inline{gap:2px}
.cx-sep{width:1px;align-self:stretch;background:var(--line);margin:4px 2px;flex:none}
.cx-trig{white-space:nowrap}.cx-trig::after{content:" \\25BE";opacity:.7}
.cx-trig.on{background:#2a2a2e!important;color:#fff!important;border-color:#2a2a2e!important}
.cx-pop{position:fixed;z-index:10001;display:none;flex-wrap:wrap;gap:6px;max-width:min(560px,calc(100vw - 24px));padding:10px;border-radius:18px;background:#fff;border:1px solid #d9d9de;box-shadow:0 12px 34px rgba(0,0,0,.18)}
.cx-pop.open{display:flex}.cx-pop label{display:flex;flex-direction:column;gap:4px;font:500 12px Inter,Helvetica,Arial,sans-serif;color:#77767f;min-width:200px}
.cx-pop kbd{margin-left:6px;opacity:.6}
.cx-home{display:inline-flex!important;align-items:center;gap:6px;background:#2a2a2e!important;color:#fff!important;border-color:#2a2a2e!important;text-decoration:none;flex:none}
#zin,#zout{display:none!important}
.bar #brand{display:none!important}
#homeBtn{display:none!important}
body.cx-dark .bar{background:#1f1f23!important;border-color:#34343b!important;color:#ececef}
body.cx-dark .bar .btn,body.cx-dark .bar select{background:#2a2a30!important;color:#ececef!important;border-color:#45454e!important}
body.cx-dark .bar .btn[aria-pressed=true],body.cx-dark .bar .btn.primary,body.cx-dark .cx-trig.on,body.cx-dark .cx-home{background:#ececef!important;color:#141416!important;border-color:#ececef!important}
body.cx-dark .bar #save{color:#a3a3ad}
body.cx-dark .cx-pop{background:#1f1f23;border-color:#45454e}
body.cx-dark .cx-pop .btn,body.cx-dark .cx-pop select{background:#2a2a30!important;color:#ececef!important;border-color:#45454e!important}
body.cx-dark .cx-pop .btn[aria-pressed=true],body.cx-dark .cx-pop .btn.primary{background:#ececef!important;color:#141416!important}
body.cx-dark .cx-sep{background:#45454e}`;
let pops=[];
function closeAll(){pops.forEach(p=>p.classList.remove('open'))}
function menu(trig,pop,keepIn){pops.push(pop);(keepIn||document.body).appendChild(pop);
  trig.addEventListener('click',e=>{e.stopPropagation();const was=pop.classList.contains('open');closeAll();if(was)return;pop.classList.add('open');const r=trig.getBoundingClientRect();
    pop.style.top=(r.bottom+6)+'px';pop.style.left=Math.max(12,Math.min(r.left,innerWidth-pop.offsetWidth-12))+'px'})}
function modes0(){return document.getElementById('modes')}
function mk(tag,cls,html){const e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e}
function run(){const bar=document.querySelector('.bar'),tools=document.getElementById('tools');if(!bar||!tools||bar.dataset.cx)return;bar.dataset.cx=1;
  const st=mk('style');st.textContent=css;document.head.appendChild(st);
  // Home first
  const home=mk('a','btn cx-home','<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>Home');home.href='./';home.onclick=e=>{e.preventDefault();setTimeout(()=>location.href='./',350)};bar.insertBefore(home,bar.firstChild);
  // tool groups
  const trigs=[];
  tools.querySelectorAll('.tg').forEach(tg=>{const b=tg.querySelector('b');const name=b?b.textContent.trim():'';if(b)b.remove();
    if(/select/i.test(name)){tg.classList.add('cx-inline');return}
    const pop=mk('div','cx-pop');[...tg.querySelectorAll('button')].forEach(x=>pop.appendChild(x));const trig=mk('button','btn cx-trig',name);trig.type='button';trig.dataset.g=name;tg.appendChild(trig);menu(trig,pop,tg);
    pop.addEventListener('click',e=>{if(e.target.closest('button'))setTimeout(closeAll,0)});trigs.push([trig,pop,name])});
  const upd=()=>trigs.forEach(([t,p,n])=>{const on=p.querySelector('.btn[aria-pressed=true]');t.classList.toggle('on',!!on);t.textContent=on?n+': '+on.childNodes[0].textContent.trim():n});
  new MutationObserver(upd).observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed']});upd();
  // Find menu: go to building / unit on its own / highlight
  const sels=['jump','solo','hl'].map(id=>document.getElementById(id)).filter(Boolean);
  if(sels.length){const host=sels[0].parentNode;const pop=mk('div','cx-pop');const names={jump:'Go to building',solo:'Unit on its own',hl:'Highlight units'};
    sels.forEach(s=>{const l=mk('label','',names[s.id]);l.appendChild(s);pop.appendChild(l)});const trig=mk('button','btn cx-trig','Find');trig.type='button';host.insertBefore(trig,host.firstChild);menu(trig,pop);
    pop.addEventListener('change',()=>setTimeout(closeAll,50))}
  // Save menu
  const cp=document.getElementById('copy'),sd=document.getElementById('send');
  if(cp&&sd){const pop=mk('div','cx-pop');const trig=mk('button','btn primary cx-trig','Save');trig.type='button';sd.parentNode.insertBefore(trig,sd);pop.appendChild(sd);pop.appendChild(cp);menu(trig,pop);pop.addEventListener('click',e=>{if(e.target.closest('button'))setTimeout(closeAll,0)})}
  // Layout view: hide the web and gathering shapes (her pick), toggle saved per device
  if(modes0()){let on=false;try{on=localStorage.getItem('ed:layout')==='1'}catch(e){}window.LAYOUT_VIEW=on;const lb=mk('button','btn','Layout view');lb.type='button';lb.setAttribute('aria-pressed',on?'true':'false');lb.title='Hide the web and gathering spaces';
    lb.onclick=()=>{window.LAYOUT_VIEW=!window.LAYOUT_VIEW;lb.setAttribute('aria-pressed',window.LAYOUT_VIEW?'true':'false');try{localStorage.setItem('ed:layout',window.LAYOUT_VIEW?'1':'0')}catch(e){}try{render()}catch(e){}};modes0().appendChild(lb)}
  // Labels toggle: hides room labels, areas and building names (wall lengths stay)
  if(modes0()){let on=false;try{on=localStorage.getItem('ed:nolabels')==='1'}catch(e){}window.HIDE_LABELS=on;const hb=mk('button','btn','Labels');hb.type='button';hb.setAttribute('aria-pressed',on?'false':'true');hb.title='Show or hide labels';
    hb.onclick=()=>{window.HIDE_LABELS=!window.HIDE_LABELS;hb.setAttribute('aria-pressed',window.HIDE_LABELS?'false':'true');try{localStorage.setItem('ed:nolabels',window.HIDE_LABELS?'1':'0')}catch(e){}try{render()}catch(e){}};modes0().appendChild(hb)}
  // View menu: plan/3D modes + Layout view + Labels in one place (kept inside #modes so the editor's own clicks still work)
  {const md=modes0();if(md){const pop=mk('div','cx-pop');[...md.querySelectorAll('button')].forEach(x=>pop.appendChild(x));const trig=mk('button','btn cx-trig','View');trig.type='button';md.appendChild(trig);menu(trig,pop,md);
    pop.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!/Layout view|Labels|Roof/.test(b.textContent))setTimeout(closeAll,0)});
    const vu=()=>{const on=[...pop.querySelectorAll('.btn[aria-pressed=true]')].map(b=>b.textContent.trim()).filter(t=>!/Labels|Roof/.test(t));trig.textContent=on.length?on.join(' \u00b7 '):'View'};
    new MutationObserver(vu).observe(pop,{subtree:true,attributes:true,attributeFilter:['aria-pressed']});vu()}}
  {const u=document.getElementById('undo'),r=document.getElementById('redo');if(u){u.innerHTML='&#8630;';u.title='Undo';u.setAttribute('aria-label','Undo')}if(r){r.innerHTML='&#8631;';r.title='Redo';r.setAttribute('aria-label','Redo')}}
  // separators between blocks
  const modes=document.getElementById('modes');if(modes)modes.after(mk('span','cx-sep'));tools.after(mk('span','cx-sep'));
  document.addEventListener('click',e=>{if(!e.target.closest('.cx-pop'))closeAll()});addEventListener('resize',closeAll);
  // dark top bar when the hub is in dark mode
  let dk=null;try{dk=localStorage.getItem('hub:dark')}catch(e){}if(dk===null)dk=matchMedia('(prefers-color-scheme: dark)').matches?'1':'0';if(dk==='1')document.body.classList.add('cx-dark');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(run,0));else setTimeout(run,0);
})();
