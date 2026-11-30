// Make drawing: turns the plan you are editing into a clean architectural drawing (SVG) with a
// line weight standard, nicer blocks, a title, legend, scale bar and north arrow.
// Runs inside the plan editor and uses the editor's own plan state, so it always draws what you saved.
(function(){
'use strict';
let add,sub,mul,dot,len,dist,unit,perp,plen,pAt,pSub,pProj,inPoly,wallPoly,zonePts,polyArea,polyCen,roomArea,opGeom,coreLoops,derive,drawFurn,fmt,FT,ZT,OP,isG,EXT_TH,ctx,BL,WEB,ABOVE,CURB,SWALK,LEVEL,FLOOR,solo;
function bind(){const E=window.__plan();if(!E)throw new Error('editor not ready');({add,sub,mul,dot,len,dist,unit,perp,plen,pAt,pSub,pProj,inPoly,wallPoly,zonePts,polyArea,polyCen,roomArea,opGeom,coreLoops,derive,drawFurn,fmt,FT,ZT,OP,isG,EXT_TH,ctx,BL,WEB,ABOVE,CURB,SWALK,LEVEL,FLOOR,solo}=E)}
const STD={ // line weights in points, set for a 1/16" = 1'-0" sheet (scaled with the drawing scale)
  cut:0.70,      // cut walls (outside walls, cores, shop walls): heaviest
  cutIn:0.50,    // cut interior partitions
  jamb:0.50,
  low:0.35,      // low walls / fences below the cut plane
  glass:0.25,    // storefront and curtain glass
  door:0.30,     // door leaves
  swing:0.10,    // door swings, hairline
  edge:0.25,     // planter edges, curbs, stair outlines
  furn:0.15,     // furniture and fixtures
  detail:0.09,   // texture, treads, slats, joints
  over:0.30,     // overhead (dashed)
  prop:0.60      // property line (dash dot)
};
const COL={ink:'#16151d',poche:'#2a2934',pocheGrey:'#c9c8cf',furn:'#4b4a57',fine:'#8c8a99',
  site:'#f4f3ef',under:'#e8e7e2',joint:'#dcdad3',stone:'#d3cec4',stoneJoint:'#f3f1ec',stoneEdge:'#a7a197',
  plant:'#dfe8d4',plantEdge:'#5d7a52',plantDot:'#9db48e',tree:'#d6e3c9',treeEdge:'#62805a',
  dog:'#efe9dd',play:'#e9eedf',core:'#e2e6f1',coffee:'#f1eadf',daycare:'#f6f2e3',glass:'#cfe3f3',fold:'#2f7d79',
  bench:'#ece2d0',text:'#2b2a45',note:'#6f6d86',sidewalk:'#f7f7f5',low:'#d9d7cf'};

// ---------- tiny svg writer ----------
let K=4.5,OX=0,OY=0,lwk=1,uid=0;const Ls={};const LAYERS=['Sheet','Sidewalk_Curb','Site_Concrete','Under_Building_Concrete','Joints','Stone_Walks','Planting_Areas','Buildings_Fill','Cores_Fill','Low_Walls_Fences','Walls_Cut','Glass_Openings','Doors','Furniture_Fixtures','Stairs_Elevators','Trees','Overhead_Dashed','Property_Line','Labels','Titleblock'];
const r2=v=>Math.round(v*100)/100;
const T=p=>[r2((p[0]-OX)*K),r2((OY-p[1])*K)];
const D=(P,close)=>{let s='';P.forEach((p,i)=>{const q=T(p);s+=(i?'L':'M')+q[0]+' '+q[1]});return s+(close?'Z':'')};
const lw=v=>r2(v*lwk);
function put(layer,s){(Ls[layer]=Ls[layer]||[]).push(s)}
function pth(layer,d,st){if(d)put(layer,`<path d="${d}" ${st}/>`)}
const ST=(stroke,w,fill,extra)=>`fill="${fill||'none'}"`+(stroke?` stroke="${stroke}"`+(extra&&/stroke-width/.test(extra)?'':` stroke-width="${lw(w)}"`):'')+(extra?' '+extra:'');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function txt(layer,p,str,o={}){const q=Array.isArray(p)&&p.length===2&&!o.sheet?T(p):p;const rot=o.rot?` transform="rotate(${o.rot} ${q[0]} ${q[1]})"`:'';
  put(layer,`<text x="${r2(q[0])}" y="${r2(q[1])}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="${r2(o.size||7)}" font-weight="${o.w||500}" fill="${o.color||COL.text}" text-anchor="${o.anchor||'middle'}" dominant-baseline="middle"${o.ls?` letter-spacing="${o.ls}"`:''}${rot}>${esc(str)}</text>`)}
const hash=(a,b)=>{const x=Math.sin(a*127.1+b*311.7)*43758.5453;return x-Math.floor(x)};

// ---------- geometry helpers (editor's are reused where they exist) ----------
const rot=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a)];
function cutRuns(L,gaps,closed){ // complement of gap intervals on [0,L)
  const g=gaps.map(([a,b])=>[a,b]).sort((x,y)=>x[0]-y[0]);if(!g.length)return closed?null:[[0,L]];
  const out=[];if(closed){const st=g[0][1];let cur=st;const gg=g.slice(1).concat([[g[0][0]+L,g[0][1]+L]]);for(const[a,b]of gg){if(a>cur+0.02)out.push([cur,a]);cur=Math.max(cur,b)}return out}
  let cur=0;for(const[a,b]of g){if(a>cur+0.02)out.push([cur,a]);cur=Math.max(cur,b)}if(L>cur+0.02)out.push([cur,L]);return out}
function extendEnds(P,e0,e1){const Q=P.slice();if(e0){const d=unit(sub(Q[0],Q[1]));Q[0]=add(Q[0],mul(d,e0))}if(e1){const n=Q.length,d=unit(sub(Q[n-1],Q[n-2]));Q[n-1]=add(Q[n-1],mul(d,e1))}return Q}

// ---------- symbols (furniture and site blocks), drawn in the block's own frame ----------
function block(f,layerOverride){
  const ft=FT[f.t]||{},k=ft.s||'',w=f.w,d=f.d,a=f.r||0,c=f.c,fl=f.fl?-1:1;
  if(ft.gd)return; // accessibility guides are checks, not drawing content
  const W=p=>add(c,rot([p[0],p[1]*fl],a));
  let layer=layerOverride||'Furniture_Fixtures';
  const P=(pts,close,st)=>pth(layer,D(pts.map(W),close),st);
  const R=(x,y,ww,hh,st)=>P([[x,y],[x+ww,y],[x+ww,y+hh],[x,y+hh]],true,st);
  const Ln=(x0,y0,x1,y1,st)=>P([[x0,y0],[x1,y1]],false,st);
  const circ=(x,y,rx,ry,n)=>{n=n||28;const o=[];for(let i=0;i<n;i++){const t=2*Math.PI*i/n;o.push([x+rx*Math.cos(t),y+(ry||rx)*Math.sin(t)])}return o};
  const E=(x,y,rx,ry,st)=>P(circ(x,y,rx,ry),true,st);
  const OV=ST('#5f5c78',STD.furn,'none',`stroke-dasharray="${r2(K*.7)} ${r2(K*.45)}"`),OVL=ST('#5f5c78',STD.detail,'none',`stroke-dasharray="${r2(K*.7)} ${r2(K*.45)}"`),FS=ST(COL.furn,STD.furn,'#ffffff'),FN=ST(COL.furn,STD.furn),DT=ST(COL.fine,STD.detail),DTF=ST(COL.fine,STD.detail,'#ffffff');
  const chair=(x,y,ang)=>{const q=[[-.65,-.6],[.65,-.6],[.65,.45],[-.65,.45]].map(p=>add([x,y],rot(p,ang)));P(q,true,FS);const b=[[-.65,.45],[.65,.45],[.65,.7],[-.65,.7]].map(p=>add([x,y],rot(p,ang)));P(b,true,ST(COL.furn,STD.furn,'#ffffff'))};
  switch(f.t){
  case 'column':R(-w/2,-d/2,w,d,ST(COL.ink,STD.jamb,COL.poche));return;
  case 'tree':case 'tree_s':case 'tree_l':{layer='Trees';const r=w/2,n=Math.max(14,Math.round(r*3.2)),o=[];const sd=c[0]*3.1+c[1]*1.7;
    for(let i=0;i<n*3;i++){const t=2*Math.PI*i/(n*3),bump=Math.abs(Math.sin(t*n/2));o.push([r*(0.9+0.1*bump)*Math.cos(t),r*(0.9+0.1*bump)*Math.sin(t)])}
    P(o,true,ST(COL.treeEdge,STD.edge,COL.tree,'fill-opacity="0.88"'));P(circ(0,0,r*.62,0,40),true,ST(COL.treeEdge,STD.detail));
    const sp=Math.max(6,Math.round(r*2));for(let i=0;i<sp;i++){const t=2*Math.PI*(i+hash(sd,i)*.3)/sp;Ln(r*.16*Math.cos(t),r*.16*Math.sin(t),r*.8*Math.cos(t),r*.8*Math.sin(t),ST(COL.treeEdge,STD.detail))}
    P(circ(0,0,Math.min(.45,r*.12),0,12),true,ST(COL.treeEdge,STD.detail,COL.treeEdge));return}
  case 'shrub':{layer='Trees';const r=w/2,o=[];for(let i=0;i<36;i++){const t=2*Math.PI*i/36;const b=.82+.18*Math.abs(Math.sin(t*3.5+c[0]));o.push([r*b*Math.cos(t),r*b*Math.sin(t)])}P(o,true,ST(COL.treeEdge,STD.furn,'#cfdcc0'));for(let i=0;i<5;i++){const t=2*Math.PI*i/5+.4;Ln(0,0,r*.55*Math.cos(t),r*.55*Math.sin(t),ST(COL.treeEdge,STD.detail))}return}
  case 'planter_o':{const r=w/2;E(0,0,r,r,ST(COL.plantEdge,STD.edge,COL.plant));E(0,0,r-.45,r-.45,ST(COL.plantEdge,STD.detail));for(let i=0;i<7;i++){const t=2*Math.PI*i/7,rr=(r-1.1)*(i%2?.45:.85);E(rr*Math.cos(t),rr*Math.sin(t),.32,.32,ST(COL.plantEdge,STD.detail,COL.plantDot))}return}
  }
  switch(k){
  case 'planter':R(-w/2,-d/2,w,d,ST(COL.plantEdge,STD.edge,COL.plant));R(-w/2+.4,-d/2+.4,w-.8,d-.8,ST(COL.plantEdge,STD.detail));{const n=Math.max(2,Math.round(w/1.4));for(let i=0;i<n;i++){const x=-w/2+.9+(w-1.8)*(i+.5)/n,y=(i%2?.35:-.35)*(d-1.4)/2;E(x,y,.35,.35,ST(COL.plantEdge,STD.detail,COL.plantDot))}}return;
  case 'stair':{layer='Stairs_Elevators';R(-w/2,-d/2,w,d,ST(COL.ink,STD.edge,'#ffffff'));const n=Math.max(3,Math.round(d/.92));for(let i=1;i<n;i++)Ln(-w/2,-d/2+d*i/n,w/2,-d/2+d*i/n,ST(COL.furn,STD.detail));
    Ln(0,-d/2+.5,0,d/2-.6,ST(COL.ink,STD.furn));P([[-.45,d/2-1.4],[0,d/2-.6],[.45,d/2-1.4]],false,ST(COL.ink,STD.furn));E(0,-d/2+.5,.16,.16,ST(COL.ink,STD.furn,COL.ink));
    Ln(-w/2,d*.12,w/2,d*.28,ST(COL.ink,STD.furn));return}
  case 'x':{layer=f.t==='elevator'?'Stairs_Elevators':layer;R(-w/2,-d/2,w,d,ST(COL.ink,STD.edge,'#ffffff'));if(f.t==='elevator'){R(-w/2+.45,-d/2+.45,w-.9,d-1.1,ST(COL.furn,STD.furn));Ln(-w/2+.45,-d/2+.45,w/2-.45,d/2-.65,DT);Ln(-w/2+.45,d/2-.65,w/2-.45,-d/2+.45,DT)}else{E(0,0,Math.min(w,d)*.32,0,ST(COL.furn,STD.furn));Ln(-w/2,-d/2,w/2,d/2,DT);Ln(-w/2,d/2,w/2,-d/2,DT)}return}
  case 'umbrella':{const r=w/2*.96,o=[];for(let i=0;i<8;i++){const t=Math.PI/8+i*Math.PI/4;o.push([r*Math.cos(t),r*Math.sin(t)])}for(let i=0;i<4;i++){const t=Math.PI/4+i*Math.PI/2;chair(1.75*Math.cos(t),1.75*Math.sin(t),t+Math.PI/2)}E(0,0,1.05,1.05,FS);P(o,true,OV);E(0,0,.18,.18,ST(COL.furn,STD.detail,COL.furn));return}
  case 'stall':{R(-w/2,-d/2,w,d,ST(null,0,'#d6ebea','fill-opacity="0.55"'));R(-w/2,-d/2,w,d,OV);Ln(-w/2,-d/2,w/2,d/2,OVL);Ln(-w/2,d/2,w/2,-d/2,OVL);R(-w/2+.6,-d/2+.4,w-1.2,1.6,ST(COL.furn,STD.furn,'#ffffff'));const n=Math.max(2,Math.round((w-1.2)/1.6));for(let i=0;i<n;i++)R(-w/2+.85+(w-1.7)*i/n,-d/2+.65,(w-1.7)/n-.3,1.1,DT);return}
  case 'round':{const rr=Math.min(w,d)/2;const n=w>=3.6?4:2;for(let i=0;i<n;i++){const t=i*2*Math.PI/n+Math.PI/2;chair(rot([0,rr*.95],t)[0],rot([0,rr*.95],t)[1],t)}E(0,0,rr*.62,rr*.62,FS);return}
  case 'picnic':{R(-w/2+.2,-1.25,w-.4,2.5,FS);R(-w/2+.2,1.55,w-.4,.85,FS);R(-w/2+.2,-2.4,w-.4,.85,FS);Ln(-w/2+.2,0,w/2-.2,0,DT);return}
  case 'bike':{Ln(-w/2+.5,0,w/2-.5,0,ST(COL.furn,STD.furn));const n=5;for(let i=0;i<n;i++){const x=-w/2+w*(i+.5)/n;P([[x-.35,-.15],[x-.35,.15],[x+.35,.15],[x+.35,-.15]],false,ST(COL.furn,STD.furn));R(x-.12,-d/2+.3,.24,d-.6,DT);E(x,-d/2+1.1,.12,.9,DT);E(x,d/2-1.1,.12,.9,DT)}return}
  case 'csHigh':{R(-.9,-d/2+.1,1.8,d-.2,FS);for(const x of[-w/2+.6,w/2-.6])E(x,0,.55,.55,FS);return}
  case 'gondola':{R(-w/2,-d/2,w,d,FS);Ln(-w/2,0,w/2,0,DT);const n=Math.max(2,Math.round(w/2));for(let i=1;i<n;i++)Ln(-w/2+w*i/n,-d/2,-w/2+w*i/n,d/2,DT);return}
  case 'fountain':{const r=w/2;E(0,0,r,r,ST(COL.furn,STD.edge,'#ffffff'));E(0,0,r-.5,r-.5,ST(COL.furn,STD.detail,'#e4eef6'));E(0,0,r*.55,r*.55,ST('#7d9bb5',STD.detail));E(0,0,r*.3,r*.3,ST('#7d9bb5',STD.detail));E(0,0,.3,.3,ST(COL.furn,STD.detail,COL.furn));return}
  case 'swing':{for(const x of[-w/2+.3,w/2-.3]){Ln(x,-d/2,x,d/2,ST(COL.furn,STD.furn))}Ln(-w/2+.3,0,w/2-.3,0,ST(COL.furn,STD.furn));for(const x of[-w/4,w/4]){R(x-.8,-.3,1.6,.6,FS);P([[x-.8,-d/2+.5],[x,-d/2+.2],[x+.8,-d/2+.5]],false,ST(COL.fine,STD.detail,'none','stroke-dasharray="1 1"'));P([[x-.8,d/2-.5],[x,d/2-.2],[x+.8,d/2-.5]],false,ST(COL.fine,STD.detail,'none','stroke-dasharray="1 1"'))}return}
  case 'dot':E(0,0,w/2,w/2,FS);E(0,0,w/4,w/4,DT);return;
  case 'toilet':R(-w/2,d/2-.6,w,.6,FS);E(0,-.3,w/2*.8,(d-.7)/2,FS);return;
  case 'sink':R(-w/2,-d/2,w,d,FS);E(0,0,Math.min(.7,w/2-.3),Math.min(.5,d/2-.2),FN);return;
  case 'csTbl':R(-w/2,-d/2,w,d,FS);R(-w/2+.2,-d/2+.2,w-.4,d-.4,DT);return;
  case 'csSofa':{const q=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];P(q,true,FS);R(-w/2,d/2-.55,w,.55,FS);R(-w/2,-d/2,.45,d-.55,FN);R(w/2-.45,-d/2,.45,d-.55,FN);return}
  case 'csSet':{for(const x of[-w/2+1.4,w/2-1.4]){R(x-1.4,-d/2,2.8,d,FS);R(x-1.4,d/2-.55,2.8,.55,FN)}R(-1.5,-d/2+.4,3,d-.8,FS);return}
  case 'sand':R(-w/2,-d/2,w,d,ST(COL.furn,STD.edge,'#f4ecd9'));R(-w/2+.5,-d/2+.5,w-1,d-1,ST(COL.furn,STD.detail));return;
  case 'play':{R(-w/2,-d/2,w*.42,d*.6,FS);R(-w/2+w*.42,-d/2+d*.15,w*.25,d*.45,FS);R(w/2-w*.33,-d/2+d*.25,w*.33,1.6,FS);Ln(w/2-w*.33,-d/2+d*.25+.8,w/2,-d/2+d*.25+.8,DT);R(-w/2+1,d/2-d*.4,1.4,d*.4,FN);for(let i=1;i<4;i++)Ln(-w/2+1,d/2-d*.4*i/4,-w/2+2.4,d/2-d*.4*i/4,DT);Ln(-w/2,-d/2,-w/2+w*.42,-d/2+d*.6,DT);Ln(-w/2,-d/2+d*.6,-w/2+w*.42,-d/2,DT);return}
  case 'csBar':{R(-w/2,-d/2,w,d,FS);Ln(-w/2,-d/2+.5,w/2,-d/2+.5,DT);R(-w/2+.6,-d/2+.6,2.2,d-1,FN);R(w/2-4,-d/2+.6,3.2,d-1,ST(COL.furn,STD.furn,COL.glass));return}
  case 'csBanq':R(-w/2,-d/2,w,d,FS);R(-w/2,d/2-.5,w,.5,FN);return;
  case 'register':R(-w/2,-d/2,w,d,FS);R(w/2-2,-d/2+.4,1.4,d-.8,FN);Ln(-w/2,-d/2+.4,w/2-2.3,-d/2+.4,DT);return;
  case 'display':R(-w/2,-d/2,w,d,FS);R(-w/2+.3,-d/2+.3,w-.6,d-.6,DT);return;
  case 'lounge':R(-w/2,-d/2,w,d,FS);R(-w/2,d/2-1.8,w,1.8,FN);return;
  case 'light':E(0,0,.5,.5,FS);E(0,0,.15,.15,ST(COL.furn,STD.detail,COL.furn));return;
  }
  if(f.t==='bench_free'){R(-w/2,-d/2,w,d,ST(COL.furn,STD.furn,COL.bench));const n=Math.max(2,Math.round(w/.6));for(let i=1;i<n;i++)Ln(-w/2+w*i/n,-d/2,-w/2+w*i/n,d/2,DT);return}
  if(f.t==='island'){R(-w/2,-d/2,w,d,FS);R(-w/2+.15,-d/2+.15,w-.3,d-.3,DT);return}
  if(f.t==='landing'){layer='Stairs_Elevators';R(-w/2,-d/2,w,d,ST(COL.ink,STD.edge,'#ffffff'));return}
  record(f,layer); // anything else: let the editor draw its own symbol, at drawing line weights
}
// Draws one furniture piece with the editor's symbol code into the svg (thin furniture line weight)
function record(f,layer){const c=ctx,saved={};let M=[[1,0,0],[0,1,0]],stack=[],cur=[],paths=[],style={fs:'#fff',ss:COL.furn,a:1};
  const tp=(x,y)=>[M[0][0]*x+M[0][1]*y+M[0][2],M[1][0]*x+M[1][1]*y+M[1][2]];
  const mulM=(a,b,c2,d,e,g)=>{const m=M;M=[[m[0][0]*a+m[0][1]*b,m[0][0]*c2+m[0][1]*d,m[0][0]*e+m[0][1]*g+m[0][2]],[m[1][0]*a+m[1][1]*b,m[1][0]*c2+m[1][1]*d,m[1][0]*e+m[1][1]*g+m[1][2]]]};
  const over={save(){stack.push({M:JSON.parse(JSON.stringify(M)),st:{...style}})},restore(){const s=stack.pop();if(s){M=s.M;style=s.st}},
    translate(x,y){mulM(1,0,0,1,x,y)},rotate(t){mulM(Math.cos(t),Math.sin(t),-Math.sin(t),Math.cos(t),0,0)},scale(x,y){mulM(x,0,0,y,0,0)},setTransform(){},transform(){},
    beginPath(){cur=[];paths=[]},moveTo(x,y){cur=[tp(x,y)];paths.push(cur)},lineTo(x,y){if(!cur.length){cur=[];paths.push(cur)}cur.push(tp(x,y))},closePath(){if(cur.length)cur.closed=true},
    rect(x,y,w,h){over.moveTo(x,y);over.lineTo(x+w,y);over.lineTo(x+w,y+h);over.lineTo(x,y+h);over.closePath()},
    ellipse(x,y,rx,ry,r0,a0,a1,ccw){let sw=a1-a0;if(sw>2*Math.PI)sw=2*Math.PI;const n=Math.max(8,Math.ceil(Math.abs(sw)/.2));const st=[];for(let i=0;i<=n;i++){const t=a0+sw*i/n;st.push(tp(x+rx*Math.cos(t),y+ry*Math.sin(t)))}if(cur.length)cur.push(...st);else{cur=st;paths.push(cur)}if(Math.abs(sw)>=2*Math.PI-1e-3)cur.closed=true},
    arc(x,y,r,a0,a1,ccw){over.ellipse(x,y,r,r,0,a0,a1,ccw)},
    quadraticCurveTo(cx,cy,x,y){const p0=cur[cur.length-1];if(!p0)return;const q=tp(cx,cy),e=tp(x,y);for(let i=1;i<=8;i++){const t=i/8;cur.push([(1-t)*(1-t)*p0[0]+2*(1-t)*t*q[0]+t*t*e[0],(1-t)*(1-t)*p0[1]+2*(1-t)*t*q[1]+t*t*e[1]])}},
    bezierCurveTo(a,b,c3,d,x,y){const p0=cur[cur.length-1];if(!p0)return;const q1=tp(a,b),q2=tp(c3,d),e=tp(x,y);for(let i=1;i<=10;i++){const t=i/10,u=1-t;cur.push([u*u*u*p0[0]+3*u*u*t*q1[0]+3*u*t*t*q2[0]+t*t*t*e[0],u*u*u*p0[1]+3*u*u*t*q1[1]+3*u*t*t*q2[1]+t*t*t*e[1]])}},
    fill(){for(const p of paths)if(p.length>2)pth(layer,D(p,true),ST(null,0,/^#?f/i.test(style.fs)||style.fs==='#fff'?'#ffffff':'#ffffff'))},
    stroke(){for(const p of paths)if(p.length>1)pth(layer,D(p,!!p.closed),ST(COL.furn,STD.furn))},
    fillRect(x,y,w,h){over.beginPath();over.rect(x,y,w,h);over.fill()},strokeRect(x,y,w,h){over.beginPath();over.rect(x,y,w,h);over.stroke()},
    setLineDash(){},fillText(){},strokeText(){},clip(){}};
  for(const k in over){saved[k]=Object.prototype.hasOwnProperty.call(c,k)?c[k]:undefined;c[k]=over[k]}
  const props=['fillStyle','strokeStyle','lineWidth','globalAlpha','lineCap','lineJoin','font','textAlign','textBaseline'];const keep={};
  for(const p of props){keep[p]=c[p];Object.defineProperty(c,p,{configurable:true,get(){return p==='fillStyle'?style.fs:p==='strokeStyle'?style.ss:keep[p]},set(v){if(p==='fillStyle')style.fs=v;else if(p==='strokeStyle')style.ss=v}})}
  try{drawFurn(f,false)}catch(e){}
  finally{for(const k in over){if(saved[k]===undefined)delete c[k];else c[k]=saved[k]}for(const p of props){delete c[p];try{c[p]=keep[p]}catch(e){}}}
}

// ---------- flat geometry helpers (no clipping masks, so every shape is a plain editable path in Illustrator) ----------
function hatchSegs(polys,ang,step,off){const ca=Math.cos(-ang),sa=Math.sin(-ang),R=p=>[p[0]*ca-p[1]*sa,p[0]*sa+p[1]*ca],ci=Math.cos(ang),si=Math.sin(ang),Ri=p=>[p[0]*ci-p[1]*si,p[0]*si+p[1]*ci];
  const PP=polys.map(P=>P.map(R));let y0=1e9,y1=-1e9;for(const P of PP)for(const p of P){y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}const out=[];
  for(let y=Math.ceil((y0-(off||0))/step)*step+(off||0);y<y1;y+=step){const xs=[];for(const P of PP)for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length];if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))}xs.sort((u,v)=>u-v);for(let i=0;i+1<xs.length;i+=2)out.push([Ri([xs[i],y]),Ri([xs[i+1],y])])}return out}
function clipPolyRect(P,x0,y0,x1,y1){let out=P;const edges=[[p=>p[0]>=x0,(a,b)=>{const t=(x0-a[0])/(b[0]-a[0]);return[x0,a[1]+t*(b[1]-a[1])]}],[p=>p[0]<=x1,(a,b)=>{const t=(x1-a[0])/(b[0]-a[0]);return[x1,a[1]+t*(b[1]-a[1])]}],[p=>p[1]>=y0,(a,b)=>{const t=(y0-a[1])/(b[1]-a[1]);return[a[0]+t*(b[0]-a[0]),y0]}],[p=>p[1]<=y1,(a,b)=>{const t=(y1-a[1])/(b[1]-a[1]);return[a[0]+t*(b[0]-a[0]),y1]}]];
  for(const[ins,cut]of edges){const inp=out;out=[];for(let i=0;i<inp.length;i++){const a=inp[i],b=inp[(i+1)%inp.length];if(ins(b)){if(!ins(a))out.push(cut(a,b));out.push(b)}else if(ins(a))out.push(cut(a,b))}if(!out.length)break}return out}
function clipLineRect(P,x0,y0,x1,y1){const runs=[];let cur=null;const inR=p=>p[0]>=x0&&p[0]<=x1&&p[1]>=y0&&p[1]<=y1;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i];let t0=0,t1=1;const dx=b[0]-a[0],dy=b[1]-a[1];let ok=true;
    for(const[pp,q]of[[-dx,a[0]-x0],[dx,x1-a[0]],[-dy,a[1]-y0],[dy,y1-a[1]]]){if(pp===0){if(q<0){ok=false;break}}else{const t=q/pp;if(pp<0){if(t>t1){ok=false;break}if(t>t0)t0=t}else{if(t<t0){ok=false;break}if(t<t1)t1=t}}}
    if(!ok){cur=null;continue}const A=[a[0]+t0*dx,a[1]+t0*dy],Bq=[a[0]+t1*dx,a[1]+t1*dy];if(!cur||t0>0){cur=[A];runs.push(cur)}cur.push(Bq);if(t1<1)cur=null}return runs}
function offsetLine(P,dist,closed,sideOf){const n=P.length,out=[];for(let i=0;i<n;i++){const a=closed?P[(i-1+n)%n]:P[Math.max(0,i-1)],b=P[i],c=closed?P[(i+1)%n]:P[Math.min(n-1,i+1)];
    const n1=i>0||closed?perp(unit(sub(b,a))):null,n2=i<n-1||closed?perp(unit(sub(c,b))):null;let m=n1&&n2?unit(add(n1,n2)):(n1||n2);const k=n1&&n2?Math.max(.35,dot(m,n1)):1;out.push(add(b,mul(m,sideOf*dist/k)))}return out}

// ---------- stone walk (flagstone) pattern ----------
function flagstone(polys,size){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const P of polys)for(const p of P){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])}
  const s=size,h=Math.sqrt(3)*s,jit=(vx,vy)=>{const kx=Math.round(vx*20),ky=Math.round(vy*20);return[vx+(hash(kx,ky)-.5)*s*.62,vy+(hash(ky+7,kx+3)-.5)*s*.62]};
  const inside=q=>polys.some(P=>inPoly(P,q));let d='';
  for(let r=Math.floor(y0/(1.5*s))-1;r<=Math.ceil(y1/(1.5*s))+1;r++)for(let q=Math.floor(x0/h)-2;q<=Math.ceil(x1/h)+1;q++){const cx=h*(q+(r&1?.5:0)),cy=1.5*s*r;if(!inside([cx,cy]))continue;
    const V=[];for(let i=0;i<6;i++){const t=Math.PI/6+i*Math.PI/3;V.push(jit(cx+s*Math.cos(t),cy+s*Math.sin(t)))}if(V.every(inside))d+=D(V,true)}
  return d}

// ---------- the drawing ----------
window.makeDrawingSVG=function(opt={}){
  bind();
  for(const k in Ls)delete Ls[k];uid=0;
  const scaleIn=opt.scale||16,greyPoche=!!opt.greyPoche; // 16 => 1/16" = 1'-0"
  K=72/scaleIn;lwk=Math.min(1.6,Math.max(.7,Math.sqrt(16/scaleIn)));
  const isGround=LEVEL==='G';const VIS=BL.filter(B=>!(solo&&B.id!==solo));for(const B of VIS)derive(B);
  const SITE=VIS.find(B=>B.site);
  // extents
  let bx0=1e9,by0=1e9,bx1=-1e9,by1=-1e9;const grow=p=>{bx0=Math.min(bx0,p[0]);by0=Math.min(by0,p[1]);bx1=Math.max(bx1,p[0]);by1=Math.max(by1,p[1])};
  for(const B of VIS)B.ext.forEach(grow);
  const pad=SITE&&!solo?10:6;bx0-=pad-2;bx1+=pad-2;by0-=pad;by1+=pad;
  const planW=(bx1-bx0)*K,planH=(by1-by0)*K,titleH=110;
  const sheets=[[24,18],[30,24],[36,24],[42,30],[48,36]];let sh=sheets.find(([a,b])=>a*72-44>=planW&&b*72-44-titleH>=planH)||[Math.ceil((planW+72)/72),Math.ceil((planH+72+titleH)/72)];
  if(opt.sheet)sh=opt.sheet;const SW=sh[0]*72,SH=sh[1]*72;
  OX=bx0-((SW-planW)/2)/K;OY=by1+(((SH-titleH)-planH)/2)/K;
  const defs=[];
  const HP={diag:1,cross:1,grid:1,dots:1};
  const hatchD=(P,h)=>{if(h==='dots'){let d='';for(const sg of hatchSegs([P],0,2))for(let x=Math.ceil(sg[0][0]/2)*2;x<sg[1][0];x+=2)d+=D([[x-.08,sg[0][1]],[x+.08,sg[0][1]]]);return d}
    const segs=h==='grid'?hatchSegs([P],0,2).concat(hatchSegs([P],Math.PI/2,2)):h==='cross'?hatchSegs([P],Math.PI/4,2).concat(hatchSegs([P],-Math.PI/4,2)):hatchSegs([P],Math.PI/4,2);return segs.map(g=>D(g)).join('')};
  const used=new Set();

  // sheet
  put('Sheet',`<rect x="0" y="0" width="${SW}" height="${SH}" fill="#ffffff"/>`);
  // sidewalk + curb
  if(!solo){for(const P of SWALK){const Q=clipPolyRect(P,bx0,by0,bx1,by1);if(Q.length>2)pth('Sidewalk_Curb',D(Q,true),ST(null,0,COL.sidewalk))}for(const P of CURB)for(const Q of clipLineRect(P,bx0,by0,bx1,by1))if(Q.length>1)pth('Sidewalk_Curb',D(Q),ST(COL.ink,STD.edge,'none','stroke-linejoin="round"'))}
  // site concrete, under-building concrete, joints
  if(SITE){const sd=D(SITE.ext,true);pth('Site_Concrete',sd,ST(null,0,COL.site));used.add('concrete');
    if(ABOVE.length&&!solo){for(const P of ABOVE)pth('Under_Building_Concrete',D(P,true),ST(null,0,COL.under));used.add('under')}
    const J=isGround?5:0;if(J){const d=hatchSegs([SITE.ext],0,J).concat(hatchSegs([SITE.ext],Math.PI/2,J)).map(g=>D(g)).join('');pth('Joints',d,ST(COL.joint,STD.detail))}}
  // stone walks (the web at ground) / web paths
  if(!solo&&!window.LAYOUT_VIEW&&WEB.length){const wd=WEB.map(P=>D(P,true)).join('');
    if(isGround){pth('Stone_Walks',wd,ST(null,0,COL.stone));pth('Stone_Walks',flagstone(WEB,2.5),ST(COL.stoneJoint,0.55,'none','stroke-linejoin="round"'));pth('Stone_Walks',wd,ST(COL.stoneEdge,STD.detail));used.add('stone')}
    else{pth('Stone_Walks',wd,ST('#4f7fd0',STD.detail,'#a9cdee','fill-opacity="0.45"'));used.add('web')}}

  const zoneDraw=(B,z)=>{const P=zonePts(z),d=D(P,true),t=z.t;
    if(t==='planter'||t==='landscape'){pth('Planting_Areas',d,ST(COL.plantEdge,STD.edge,COL.plant));used.add('plant');return}
    if(t==='dog'){pth('Planting_Areas',d,ST(COL.plantEdge,STD.detail,COL.dog));used.add('dog');return}
    if(t==='playground'){pth('Planting_Areas',d,ST(COL.plantEdge,STD.detail,COL.play));used.add('play');return}
    if(t==='garage'){pth('Planting_Areas',d,ST(COL.ink,STD.edge,'#efeef0'));if(z.p.length>=4){const a=z.p[0],b=z.p[1],c=z.p[2],L=dist(a,b),u=unit(sub(b,a)),wv=sub(c,b);let s='';for(let x=2;x<L;x+=Math.max(.7,2.4-1.7*x/L)){const q=add(a,mul(u,x));s+=D([q,add(q,wv)])}pth('Planting_Areas',s,ST(COL.fine,STD.detail));const m0=add(add(a,mul(u,L*.15)),mul(wv,.5)),m1=add(add(a,mul(u,L*.8)),mul(wv,.5)),n=unit(wv),hs=Math.min(len(wv)*.22,2.2);pth('Planting_Areas',D([m0,m1]),ST(COL.ink,STD.door));pth('Planting_Areas',D([add(m1,mul(u,hs)),add(m1,mul(n,hs*.5)),add(m1,mul(n,-hs*.5))],true),ST(null,0,COL.ink))}return}
    if(t==='drive'){pth('Planting_Areas',d,ST(COL.fine,STD.edge,'#f1f0f2',`stroke-dasharray="${r2(K*1.2)} ${r2(K*.8)}"`));return}
    if(t==='hatch'){pth('Planting_Areas',d,ST('#55536a',STD.furn,z.h==='solid'?'#d9d8de':'none'));if(z.h&&HP[z.h])pth('Planting_Areas',hatchD(P,z.h),ST('#55536a',STD.detail));return}
    pth('Planting_Areas',d,ST(COL.fine,STD.detail,(ZT[t]||{}).c||'#eeeeee','fill-opacity="0.6"'));if(z.h&&HP[z.h])pth('Planting_Areas',hatchD(P,z.h),ST('#55536a',STD.detail))};

  // buildings
  for(const B of VIS){
    if(!B.site){const nm=(B.name||'')+' '+B.labels.map(l=>l.txt).join(' ');const fill=/COFFEE/i.test(nm)?COL.coffee:/DAYCARE/i.test(nm)?COL.daycare:'#ffffff';pth('Buildings_Fill',D(B.ext,true),ST(null,0,fill));if(fill!=='#ffffff')used.add(fill===COL.coffee?'coffee':'daycare')}
    for(const z of B.zones)zoneDraw(B,z);
    {const hc=B.walls.some(w=>w.t==='core');let cl=B.cores;if(hc){try{cl=coreLoops(B)}catch(e){cl=[]}}for(const c of cl){pth('Cores_Fill',D(c,true),ST(null,0,COL.core));used.add('core')}}
    // gaps per host
    const gaps={};for(const o of B.ops){if(o.k==='bench'||o.t==='balc_add')continue;const g=opGeom(B,o);if(!g)continue;(gaps[o.host]=gaps[o.host]||[]).push([g.s-g.w/2,g.s+g.w/2])}
    // outside walls (cut), outside of the inside-face line
    if(!B.site){const L=B.extL,open=[];for(const e of B.fin)if(e.f==='open')open.push([e.s0,e.s1]);for(const e of B.glass||[])open.push([e.s0,e.s1]);
      const runs=cutRuns(L,open.concat(gaps.ext||[]),true)||[[0,L]];const E=EXT_TH;
      const sg=B.ccw?-1:1,wf=ST(COL.ink,STD.cut,greyPoche?COL.pocheGrey:COL.poche,'stroke-linejoin="miter" stroke-miterlimit="3"');
      const full=runs.length===1&&runs[0][1]-runs[0][0]>=L-.01;
      if(full){const Pin=B.ext.slice(0,dist(B.ext[0],B.ext[B.ext.length-1])<.01?-1:undefined);pth('Walls_Cut',D(Pin,true)+D(offsetLine(Pin,E,true,sg),true),wf.replace('fill=','fill-rule="evenodd" fill='))}
      else for(const[a,b]of runs){const P=pSub(B.ext,a,b,true);if(P.length<2)continue;pth('Walls_Cut',D(P.concat(offsetLine(P,E,false,sg).reverse()),true),wf)}
      for(const e of B.glass||[]){const P=pSub(B.ext,e.s0,e.s1,true);glassRun(P,E,mul([0,0],0),B)}}
    // interior / core walls (union drawing: dark stroke, then poche on top, so joins stay clean)
    const cutW=[],lowW=[],fen=[],glassW=[];
    for(const w of B.walls){if(isG(w)){annot(B,w);continue}if(w.t==='fence'){fen.push(w);continue}if(w.t==='garden'){lowW.push(w);continue}if(w.t==='curtain'||w.t==='balcony'){glassW.push(w);continue}cutW.push(w)}
    const pieces=(w)=>{const P=wallPoly(w),L=plen(P),rs=cutRuns(L,gaps[w.id]||[],false);return rs.map(([a,b])=>{let Q=pSub(P,a,b);const e0=a<.02?w.th/2:0,e1=b>L-.02?w.th/2:0;return{Q:extendEnds(Q,e0,e1),cuts:[a>=.02?Q[0]:null,b<=L-.02?Q[Q.length-1]:null],d:P}})};
    const union=(list,layer,outline,fill,lwOut)=>{if(!list.length)return;let s1='',s2='',jam=[];const byTh={};for(const w of list){for(const pc of pieces(w)){(byTh[w.th]=byTh[w.th]||[]).push(pc.Q);pc.cuts.forEach((q,i)=>{if(q){const dd=unit(sub(pc.Q[i?pc.Q.length-1:0],pc.Q[i?pc.Q.length-2:1])),n=perp(dd);jam.push([add(q,mul(n,w.th/2)),add(q,mul(n,-w.th/2))])}})}}
      for(const th in byTh){const dd=byTh[th].map(Q=>D(Q)).join('');s1+=`<path d="${dd}" ${ST(outline,0,'none',`stroke-width="${r2(th*K)}" stroke-linejoin="miter"`)}/>`;s2+=`<path d="${dd}" ${ST(fill,0,'none',`stroke-width="${r2(Math.max(.15,th*K-2*lw(lwOut)))}" stroke-linejoin="miter"`)}/>`}
      put(layer,s1+s2);for(const j of jam)pth(layer,D(j),ST(outline,lwOut))};
    union(cutW,'Walls_Cut',COL.ink,greyPoche?COL.pocheGrey:COL.poche,STD.cutIn);
    union(lowW,'Low_Walls_Fences',COL.ink,COL.low,STD.low);if(lowW.length)used.add('low');
    for(const w of fen){for(const pc of pieces(w)){pth('Low_Walls_Fences',D(pc.Q),ST(COL.ink,STD.low));const L=plen(pc.Q),n=Math.max(1,Math.round(L/6));for(let i=0;i<=n;i++){const q=pAt(pc.Q,L*i/n),h=.22,u=mul(q.d,h),v=mul(perp(q.d),h);pth('Low_Walls_Fences',D([sub(sub(q.p,u),v),sub(add(q.p,u),v),add(add(q.p,u),v),add(sub(q.p,u),v)],true),ST(null,0,COL.ink))}}used.add('fence')}
    for(const w of glassW)for(const pc of pieces(w))glassRun(pc.Q,w.th,null,B,true);
    // openings
    for(const o of B.ops)opening(B,o);
  }
  // furniture
  for(const B of VIS)for(const f of B.furn)block(f);
  // overhead
  if(ABOVE.length&&!solo){for(const P of ABOVE)pth('Overhead_Dashed',D(P,true),ST('#5f5c78',STD.over,'none',`stroke-dasharray="${r2(K*1.6)} ${r2(K*.8)}"`));used.add('over')}
  // property line
  if(SITE){pth('Property_Line',D(SITE.ext,true),ST(COL.ink,STD.prop,'none',`stroke-dasharray="${r2(K*3.2)} ${r2(K*.7)} ${r2(K*.35)} ${r2(K*.7)}"`));used.add('prop')}
  // labels
  const sx=SITE?SITE.ext.map(p=>p[0]):[bx0,bx1],sxMin=Math.min(...sx),sxMax=Math.max(...sx);
  const ZN={dog:'DOG PARK',playground:'PLAYGROUND',landscape:'',market:'MARKET',seating:'SEATING'};
  for(const B of VIS){
    for(const z of B.zones){if(z.t==='planter'||z.t==='hatch'||z.t==='drive')continue;const P=zonePts(z);if(z.t==='garage'){const a=z.p[0],b=z.p[1],c=z.p[2]||b;txt('Labels',add(add(a,mul(sub(b,a),.45)),mul(sub(c,b),.5)),(z.n||'GARAGE ENTRY')+'  ·  RAMP DN',{size:6,w:600,ls:.3});continue}
      const n=z.n||ZN[z.t];if(!n)continue;const q=polyCen(P);txt('Labels',add(q,[0,1.6]),n,{size:8,w:700,ls:.3});txt('Labels',add(q,[0,-2]),Math.round(polyArea(P)).toLocaleString('en-US')+' sf',{size:6,w:500,color:COL.note})}
    for(const l of B.labels){const t=l.txt||'';if(!t)continue;
      if(B.site&&/\b(BLVD|AVE|AVENUE|STREET|ST|GREEN|ROAD|RD|WAY|DRIVE)\b/i.test(t)){const vert=l.c[0]<sxMin+6||l.c[0]>sxMax-6;txt('Labels',l.c,t,{size:12,w:700,ls:1.2,rot:vert?(l.c[0]<sxMin+6?-90:90):0});continue}
      if(/MAIN ENTRY/i.test(t)){txt('Labels',l.c,t,{size:7.5,w:700,color:'#5f8f4f',ls:.6});continue}
      const a=l.area?roomArea(B,l):null;txt('Labels',add(l.c,[0,a!==null?1.8:0]),t,{size:8,w:700,ls:.3});if(a!==null)txt('Labels',add(l.c,[0,-2]),Math.round(a).toLocaleString('en-US')+' sf',{size:6,w:500,color:COL.note})}}
  // title block, legend, scale bar, north arrow
  const ty=SH-titleH+18,lvlName=isGround?'GROUND FLOOR PLAN':(FLOOR==='L1'?'LEVEL 1':FLOOR==='L3'?'LEVEL 3':'LEVEL 2 (TYPICAL)')+' FLOOR PLAN';
  txt('Titleblock',[54,ty+16],opt.title||lvlName,{sheet:1,size:20,w:800,anchor:'start',ls:.5});
  txt('Titleblock',[54,ty+38],`${scaleIn===16?'1/16"':scaleIn===8?'1/8"':scaleIn===32?'1/32"':scaleIn===4?'1/4"':'1/'+scaleIn+'"'} = 1'-0"  |  cut at 4 ft above floor`,{sheet:1,size:8.5,w:500,color:COL.note,anchor:'start'});
  const LG=[['concrete','rect',COL.site,COL.fine,'Concrete, open to sky (jointed)'],['under','rect',COL.under,COL.fine,'Concrete under buildings above'],['stone','rect',COL.stone,COL.stoneEdge,'Stone walks (web above)'],['web','rect','#dbe8f6','#4f7fd0','The web (glass paths)'],['plant','rect',COL.plant,COL.plantEdge,'Planters, trees, garden'],['dog','rect',COL.dog,COL.plantEdge,'Dog park (fenced)'],['play','rect',COL.play,COL.plantEdge,'Playground'],['coffee','rect',COL.coffee,COL.fine,'Coffee shop'],['daycare','rect',COL.daycare,COL.fine,'Daycare'],['core','rect',COL.core,COL.ink,'Circulation cores'],['cut','wall',COL.poche,COL.ink,'Cut walls'],['low','wall',COL.low,COL.ink,'Low garden wall (below cut)'],['fence','fence','','',"Fence (4 ft)"],['glass','glass','','','Storefront glass'],['fold','fold','','','Folding glass doors'],['over','dash','','','Building above (overhead)'],['prop','prop','','','Property line']];
  used.add('cut');const items=LG.filter(x=>used.has(x[0]));const ttl=opt.title||lvlName,colW=170,rowH=15,lx0=Math.max(300,Math.round(54+ttl.length*13.5+40));items.forEach((it,i)=>{const cx=lx0+Math.floor(i/4)*colW,cy=ty+4+(i%4)*rowH;const g=[];
    if(it[1]==='rect')g.push(`<rect x="${cx}" y="${cy}" width="16" height="9" fill="${it[2]}" stroke="${it[3]}" stroke-width="${lw(STD.furn)}"/>`);
    else if(it[1]==='wall')g.push(`<rect x="${cx}" y="${cy+2}" width="16" height="5" fill="${it[0]==='cut'&&greyPoche?COL.pocheGrey:it[2]}" stroke="${COL.ink}" stroke-width="${lw(it[0]==='cut'?STD.cut:STD.low)}"/>`);
    else if(it[1]==='fence')g.push(`<path d="M${cx} ${cy+4.5}H${cx+16}" stroke="${COL.ink}" stroke-width="${lw(STD.low)}"/><rect x="${cx-1}" y="${cy+3.5}" width="2" height="2" fill="${COL.ink}"/><rect x="${cx+15}" y="${cy+3.5}" width="2" height="2" fill="${COL.ink}"/>`);
    else if(it[1]==='glass')g.push(`<rect x="${cx}" y="${cy+2.5}" width="16" height="4" fill="${COL.glass}" stroke="${COL.ink}" stroke-width="${lw(STD.glass)}"/>`);
    else if(it[1]==='fold')g.push(`<path d="M${cx} ${cy+4.5}l2.7 -2.5l2.7 5l2.7 -5l2.7 5l2.7 -5l2.5 2.5" fill="none" stroke="${COL.fold}" stroke-width="${lw(STD.glass)}"/>`);
    else if(it[1]==='dash')g.push(`<path d="M${cx} ${cy+4.5}H${cx+16}" stroke="#5f5c78" stroke-width="${lw(STD.over)}" stroke-dasharray="4 2"/>`);
    else if(it[1]==='prop')g.push(`<path d="M${cx} ${cy+4.5}H${cx+16}" stroke="${COL.ink}" stroke-width="${lw(STD.prop)}" stroke-dasharray="7 1.6 1 1.6"/>`);
    put('Titleblock',g.join(''));txt('Titleblock',[cx+22,cy+5],it[4],{sheet:1,size:7.5,w:500,anchor:'start'})});
  // scale bar (feet)
  {const unitFt=scaleIn>=32?50:scaleIn>=16?25:scaleIn>=8?10:5,x=SW-280,y=ty+8,seg=unitFt*K/2;const g=[];for(let i=0;i<4;i++)g.push(`<rect x="${r2(x+i*seg)}" y="${y}" width="${r2(seg)}" height="5" fill="${i%2?'#ffffff':COL.ink}" stroke="${COL.ink}" stroke-width="${lw(STD.furn)}"/>`);put('Titleblock',g.join(''));
    [[0,'0'],[2,String(unitFt)],[4,String(unitFt*2)+' ft']].forEach(([i,t])=>txt('Titleblock',[x+i*seg,y+14],t,{sheet:1,size:6.5,color:COL.note}))}
  {const x=SW-70,y=ty+2;put('Titleblock',`<path d="M${x} ${y}L${x+8} ${y+24}L${x} ${y+18}L${x-8} ${y+24}Z" fill="${COL.ink}"/>`);txt('Titleblock',[x,y+34],'N',{sheet:1,size:10,w:700})}
  put('Titleblock',`<path d="M54 ${SH-titleH}H${SW-54}" stroke="${COL.ink}" stroke-width="${lw(STD.furn)}"/>`);

  function glassRun(P,th,_o,B,centered){ // storefront or curtain glass strip
    const out=B&&!centered?(B.ccw?-1:1):0;const Q=out?P.map((p,i)=>{const dd=unit(sub(P[Math.min(i+1,P.length-1)],P[Math.max(i-1,0)]));return add(p,mul(perp(dd),out*th/2))}):P;
    pth('Glass_Openings',D(Q),ST(COL.ink,0,'none',`stroke-width="${r2(th*K)}"`));pth('Glass_Openings',D(Q),ST(COL.glass,0,'none',`stroke-width="${r2(Math.max(.2,th*K-2*lw(STD.glass)))}"`));pth('Glass_Openings',D(Q),ST(COL.ink,STD.detail));
    const L=plen(Q),n=Math.max(1,Math.round(L/5));for(let i=0;i<=n;i++){const q=pAt(Q,L*i/n),e=mul(perp(q.d),th/2);pth('Glass_Openings',D([add(q.p,e),sub(q.p,e)]),ST(COL.ink,STD.glass))}used.add('glass')}
  function opening(B,o){if(o.t==='balc_add')return;const g=opGeom(B,o);if(!g)return;const gap=g.gap,g0=gap[0],g1=gap[gap.length-1],dd=unit(sub(g1,g0)),n=mul(perp(dd),o.flip),w=g.w;
    const out=g.closed?mul(perp(dd),B.ccw?-1:1):null,mid=g.closed?mul(out,g.th/2):[0,0],th=g.closed?g.th:g.th;
    const C=gap.map(p=>add(p,mid));// centre line of the wall at the opening
    if(o.k==='bench'){const side=o.flip,base=g.closed?(side===(B.ccw?1:-1)?0:g.th):g.th/2,off=gap.map((q,i)=>{const d2=unit(sub(gap[Math.min(i+1,gap.length-1)],gap[Math.max(i-1,0)]));return add(q,mul(perp(d2),side*(base+.8)))});
      pth('Furniture_Fixtures',D(off),ST(COL.furn,0,'none',`stroke-width="${r2(1.6*K)}"`));pth('Furniture_Fixtures',D(off),ST(COL.bench,0,'none',`stroke-width="${r2(1.6*K-2*lw(STD.furn))}"`));const L=plen(off),m=Math.max(1,Math.round(L/.7));let s='';for(let i=1;i<m;i++){const q=pAt(off,L*i/m),e=mul(perp(q.d),.78);s+=D([add(q.p,e),sub(q.p,e)])}pth('Furniture_Fixtures',s,ST(COL.fine,STD.detail));return}
    // jambs
    for(const q of[g0,g1]){const e=g.closed?[q,add(q,mul(out,g.th))]:[add(q,mul(perp(dd),th/2)),add(q,mul(perp(dd),-th/2))];pth('Doors',D(e),ST(COL.ink,STD.jamb))}
    if(o.k==='win'||o.t==='win_cw'){const Q=C;pth('Glass_Openings',D(Q),ST(COL.ink,0,'none',`stroke-width="${r2(th*K*.55)}"`));pth('Glass_Openings',D(Q),ST(COL.glass,0,'none',`stroke-width="${r2(Math.max(.2,th*K*.55-2*lw(STD.glass)))}"`));pth('Glass_Openings',D(Q),ST(COL.ink,STD.detail));const L=plen(Q),m=Math.max(1,Math.round(L/(o.t==='win_store'?4:3)));for(let i=1;i<m;i++){const q=pAt(Q,L*i/m),e=mul(perp(q.d),th*.3);pth('Glass_Openings',D([add(q.p,e),sub(q.p,e)]),ST(COL.ink,STD.glass))}used.add('glass');return}
    const sw=(h,to,R,nn)=>{let s='';for(let i=0;i<=16;i++){const t=Math.PI/2*i/16,q=add(h,add(mul(nn,R*Math.cos(t)),mul(to,R*Math.sin(t))));s+=(i?'L':'M')+T(q).join(' ')}pth('Doors',s,ST(COL.furn,STD.swing))};
    if(o.t==='door'||o.t==='unit_entry_door'||o.t==='gate'){const h=o.hinge<0?g0:g1,oth=o.hinge<0?g1:g0,R=dist(h,oth);pth('Doors',D([h,add(h,mul(n,R))]),ST(COL.ink,STD.door));sw(h,unit(sub(oth,h)),R,n);return}
    if(o.t==='dbl_glass'||o.t==='dbl_glass_side'){const sl=o.t==='dbl_glass_side'?Math.min(2,w*.22):0,R=(w-2*sl)/2;for(const[h0,dir]of[[add(g0,mul(dd,sl)),1],[add(g1,mul(dd,-sl)),-1]]){pth('Doors',D([h0,add(h0,mul(n,R))]),ST(COL.ink,STD.door));sw(h0,mul(dd,dir),R,n)}if(sl)glassRun([g0,add(g0,mul(dd,sl))].map(p=>add(p,mid)),th*.5,null,null,true);return}
    if(o.t==='folding'){const Q=C,L=plen(Q),m=Math.max(2,Math.round(L/2.2));let s='';for(let i=0;i<=m;i++){const q=pAt(Q,L*i/m),e=mul(perp(q.d),(i%2?1:-1)*th*.62);s+=(i?'L':'M')+T(add(q.p,e)).join(' ')}pth('Doors',D(Q),ST(COL.ink,STD.detail));pth('Doors',s,ST(COL.fold,0.6,'none','stroke-linejoin="round"'));used.add('fold');return}
    if(o.t==='shop_slider'||o.t==='balcony_slider'||o.t==='closet_slider'||o.t==='dbl_slider4'){const parts=o.t==='dbl_slider4'?[[0,.27,1],[.23,.5,-1],[.5,.77,-1],[.73,1,1]]:[[0,.56,1],[.44,1,-1]],shf=th*.16;for(const[k0,k1,sg]of parts){const a=add(add(g0,mid),add(mul(dd,w*k0),mul(perp(dd),shf*sg))),b=add(add(g0,mid),add(mul(dd,w*k1),mul(perp(dd),shf*sg)));pth('Doors',D([a,b]),ST(COL.ink,STD.door));if(o.t!=='closet_slider')pth('Doors',D([a,b]),ST(COL.glass,STD.detail))}return}
    if(o.t==='elev_door'||o.t==='elev_door_w'){const shf=th*.18;for(const[k0,k1]of[[.04,.5],[.5,.96]]){const a=add(add(g0,mid),add(mul(dd,w*k0),mul(perp(dd),-shf))),b=add(add(g0,mid),add(mul(dd,w*k1),mul(perp(dd),-shf)));pth('Doors',D([a,b]),ST(COL.ink,STD.door))}return}
    if(o.t==='pocket'||o.t==='pocket_s'||o.t==='pocket_dbl'){pth('Doors',D(C),ST(COL.ink,STD.door,'none',`stroke-dasharray="${r2(K*.6)} ${r2(K*.4)}"`));return}
    if(OP[o.t])return; // plain opening, jambs only
    pth('Doors',D(C),ST(COL.ink,STD.door))}
  function annot(B,w){if(w.t==='ref')return;if(w.t==='detail'){pth('Labels',D(wallPoly(w)),ST(COL.ink,w.lw===3?.5:w.lw===2?.3:.15,'none',w.dash?`stroke-dasharray="${r2(K*1.2)} ${r2(K*.7)}"`:''));return}
    const a=w.a,b=w.b,u=unit(sub(b,a)),nn=perp(u);
    if(w.t==='dim'){pth('Labels',D([a,b]),ST(COL.ink,STD.furn));for(const q of[a,b]){pth('Labels',D([add(q,mul(nn,.9)),add(q,mul(nn,-.9))]),ST(COL.ink,STD.furn));pth('Labels',D([add(q,mul(add(u,nn),.55)),sub(q,mul(add(u,nn),.55))]),ST(COL.ink,STD.door))}let ang=Math.atan2(-u[1],u[0])*180/Math.PI;if(ang>90)ang-=180;if(ang<-90)ang+=180;txt('Labels',add(mul(add(a,b),.5),mul(nn,1.4)),fmt(dist(a,b)),{size:5.5,rot:ang});return}
    if(w.t==='note'){pth('Labels',D([a,b]),ST(COL.ink,STD.furn));pth('Labels',D([a,add(add(a,mul(u,1.6)),mul(nn,.6)),add(add(a,mul(u,1.6)),mul(nn,-.6))],true),ST(null,0,COL.ink));txt('Labels',add(b,[b[0]>=a[0]?.8:-.8,0]),w.n||'NOTE',{size:6,anchor:b[0]>=a[0]?'start':'end'})}}

  const body=LAYERS.filter(l=>Ls[l]&&Ls[l].length).map(l=>`<g id="${l}">\n${Ls[l].join('\n')}\n</g>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${SW}pt" height="${SH}pt" viewBox="0 0 ${SW} ${SH}">\n<defs>${defs.join('')}</defs>\n${body}\n</svg>`;
};
})();

// ---------- "Make drawing" button and sheet ----------
(function(){
const css=`#mdSheet{position:fixed;inset:0;z-index:10050;background:rgba(20,20,24,.45);display:none;align-items:center;justify-content:center;padding:16px}
#mdSheet.open{display:flex}#mdBox{background:#fff;border-radius:22px;padding:18px 18px 16px;width:min(420px,100%);font:14px Inter,Helvetica,Arial,sans-serif;color:#1d1d22;box-shadow:0 18px 50px rgba(0,0,0,.25)}
#mdBox h3{margin:0 0 4px;font-size:17px}#mdBox p{margin:0 0 12px;color:#6c6b75;font-size:13px;line-height:1.4}
#mdBox label{display:flex;flex-direction:column;gap:4px;margin:0 0 10px;font-size:12px;color:#6c6b75}
#mdBox select,#mdBox input{font:15px inherit;padding:9px 12px;border:1px solid #d9d9de;border-radius:12px;color:#1d1d22;background:#fff}
#mdBox .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}#mdBox button{font:600 14px inherit;padding:10px 16px;border-radius:999px;border:1px solid #d9d9de;background:#fff;cursor:pointer;min-height:44px}
#mdBox button.pri{background:#2a2a2e;color:#fff;border-color:#2a2a2e}
#mdView{position:fixed;inset:0;z-index:10060;background:#e9e9ec;display:none;flex-direction:column}#mdView.open{display:flex}
#mdView .top{display:flex;gap:8px;align-items:center;padding:10px 12px;background:#fff;border-bottom:1px solid #d9d9de;font:600 14px Inter,Helvetica,Arial,sans-serif}
#mdView .top button{font:600 14px inherit;padding:9px 16px;border-radius:999px;border:1px solid #d9d9de;background:#fff;cursor:pointer;min-height:44px}#mdView .top button.pri{background:#2a2a2e;color:#fff}
#mdView .sc{flex:1;overflow:auto;-webkit-overflow-scrolling:touch}#mdView img{display:block;width:100%;max-width:none;background:#fff;transform-origin:0 0}`;
let last='',opt={};
const nameOf=()=>{const P=window.__plan&&window.__plan();const lv=P?(P.LEVEL==='G'?'Ground':P.FLOOR):'Plan';return (window.PNAME||'Plan')+'_Plan_'+lv+'_Drawing'};
function stamp(){const d=new Date();return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')+'-'+String(d.getHours()).padStart(2,'0')+String(d.getMinutes()).padStart(2,'0')}
function save(name,data,type){const b=new Blob([data],{type});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},3000)}
function make(){opt={scale:+document.getElementById('mdScale').value,greyPoche:document.getElementById('mdPoche').value==='grey',title:document.getElementById('mdTitle').value.trim()||undefined};try{localStorage.setItem('md:opt',JSON.stringify(opt))}catch(e){}last=window.makeDrawingSVG(opt);return last}
function show(){const svg=make();const v=document.getElementById('mdView'),img=v.querySelector('img');img.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));v.classList.add('open');document.getElementById('mdSheet').classList.remove('open')}
function pdf(){const svg=last||make();const m=svg.match(/width="(\d+)pt" height="(\d+)pt"/);const w=m?+m[1]/72:24,h=m?+m[2]/72:18;const win=window.open('','_blank');if(!win){save(nameOf()+'_'+stamp()+'.svg',svg,'image/svg+xml');return}
  win.document.write(`<!doctype html><html><head><title>${nameOf()}</title><style>@page{size:${w}in ${h}in;margin:0}html,body{margin:0}svg{display:block;width:${w}in;height:${h}in}</style></head><body>${svg.replace(/^<\?xml[^>]*>/,'')}<script>setTimeout(()=>print(),400)<\/script></body></html>`);win.document.close()}
function ui(){if(document.getElementById('mdBtn'))return;const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  try{opt=JSON.parse(localStorage.getItem('md:opt')||'{}')}catch(e){opt={}}
  const sh=document.createElement('div');sh.id='mdSheet';sh.innerHTML=`<div id="mdBox" role="dialog" aria-label="Make drawing"><h3>Make drawing</h3><p>Turns this floor into a clean drawing: heavy cut walls, lighter doors, glass and furniture, overhead dashed, stone walks, legend, scale bar and north arrow. It always uses what you have saved.</p>
   <label>Scale<select id="mdScale"><option value="32">1/32" = 1'-0"</option><option value="16">1/16" = 1'-0"</option><option value="8">1/8" = 1'-0"</option><option value="4">1/4" = 1'-0"</option></select></label>
   <label>Cut walls<select id="mdPoche"><option value="solid">Solid dark (like the presentation plan)</option><option value="grey">Light grey fill, heavy outline</option></select></label>
   <label>Title<input id="mdTitle" placeholder="Leave empty for the floor name"></label>
   <div class="row"><button class="pri" id="mdGo">Preview</button><button id="mdSvg">Save SVG (Illustrator)</button><button id="mdPdf">PDF / print</button><button id="mdX">Close</button></div></div>`;document.body.appendChild(sh);
  const v=document.createElement('div');v.id='mdView';v.innerHTML=`<div class="top"><button id="mdBack">Back to editor</button><span style="flex:1"></span><button id="mdZ">Zoom</button><button id="mdSvg2">Save SVG</button><button class="pri" id="mdPdf2">PDF / print</button></div><div class="sc"><img alt="Drawing preview"></div>`;document.body.appendChild(v);
  document.getElementById('mdScale').value=String(opt.scale||16);document.getElementById('mdPoche').value=opt.greyPoche?'grey':'solid';document.getElementById('mdTitle').value=opt.title||'';
  const svgSave=()=>save(nameOf()+'_'+stamp()+'.svg',last||make(),'image/svg+xml');
  document.getElementById('mdGo').onclick=show;document.getElementById('mdSvg').onclick=()=>{make();svgSave()};document.getElementById('mdPdf').onclick=()=>{make();pdf()};document.getElementById('mdX').onclick=()=>sh.classList.remove('open');
  sh.addEventListener('click',e=>{if(e.target===sh)sh.classList.remove('open')});
  document.getElementById('mdBack').onclick=()=>v.classList.remove('open');document.getElementById('mdSvg2').onclick=svgSave;document.getElementById('mdPdf2').onclick=pdf;
  let z=1;document.getElementById('mdZ').onclick=()=>{z=z>=3?1:z+1;v.querySelector('img').style.width=(100*z)+'%'};
  const b=document.createElement('button');b.id='mdBtn';b.type='button';b.className='btn';b.textContent='Make drawing';b.title='Make a clean line weight drawing of this floor';b.onclick=()=>sh.classList.add('open');
  const host=document.querySelector('.cx-trig.primary')||document.getElementById('send');if(host&&host.parentNode)host.parentNode.insertBefore(b,host);else{b.style.cssText='position:fixed;right:12px;top:60px;z-index:50';document.body.appendChild(b)}}
const go=()=>setTimeout(ui,600);if(document.readyState==='loading')addEventListener('DOMContentLoaded',go);else go();
})();
