// The living tree: a hierarchy of short wooden segments. Generation, growing, cutting, bending limits, save/load.
import { Quaternion, Vector3 } from '../vendor/three.module.min.js';
import { speciesById } from './species.js';

export function rng(seed){ let a=seed>>>0; return ()=>{ a=(a+0x6D2B79F5)|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
export const hash = n => { let t=Math.imul(n^0x9E3779B9,0x85EBCA6B); t^=t>>>13; t=Math.imul(t,0xC2B2AE35); return ((t^t>>>16)>>>0)/4294967296; };
const Y=new Vector3(0,1,0), _v=new Vector3(), _q=new Quaternion(), _q2=new Quaternion();
const dirOf=(az,el)=>new Vector3(Math.cos(el)*Math.cos(az),Math.sin(el),Math.cos(el)*Math.sin(az));
const j2=R=>(R()-.5)*2;
const D=Math.PI/180, lerp=(a,b,t)=>a+(b-a)*t, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const MAX_NODES=1400;

export class Tree{
  constructor(species){ this.species=species; this.sp=speciesById(species); this.nodes=[]; this.uid=1; this.seed=1; this.roots=[]; }

  // ord: -1 hidden anchor, 0 trunk, 1 main branch, 2 side branch, 3 twig
  add(parent,dir,len,r,ord,lf=0){
    const n={uid:this.uid++,p:parent,c:[],q:new Quaternion(),len,r,ord,lf,wire:0,dead:0,g:1,young:0,P:new Vector3(),Q:new Quaternion()};
    dir=dir.clone().normalize();
    if(parent){
      _v.copy(Y).applyQuaternion(parent.Q); _q.setFromUnitVectors(_v,dir);
      n.Q.copy(_q).multiply(parent.Q).normalize(); n.q.copy(parent.Q).invert().multiply(n.Q).normalize();
      n.P.copy(parent.P).addScaledVector(dir,len); parent.c.push(n);
    }else{ n.Q.setFromUnitVectors(Y,dir); n.q.copy(n.Q); n.P.set(0,0,0); }
    this.nodes.push(n); return n;
  }
  pose(){ for(const n of this.nodes){ if(n.p){ n.Q.copy(n.p.Q).multiply(n.q).normalize(); n.P.set(0,n.len,0).applyQuaternion(n.Q).add(n.p.P);} else { n.Q.copy(n.q); n.P.set(0,0,0);} } }
  dir(n){ return new Vector3(0,1,0).applyQuaternion(n.Q); }
  subtree(n){ const out=[n]; for(let i=0;i<out.length;i++) out.push(...out[i].c); return out; }

  /* ---------- creation ---------- */
  static make(species,style,seed,young=false){
    const t=new Tree(species), R=rng(seed*7919+13+[...species].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7)), sp=t.sp; t.seed=seed; t.style=style;
    t.R=R; const root=t.add(null,Y,0,.2*sp.r,-1); t.root=root;
    const S=young?.62:1;
    const f={informal:()=>t.genUpright(root,3.55*S,style,sp,R,young),formal:()=>t.genUpright(root,3.8*S,style,sp,R,young),slanting:()=>t.genUpright(root,3.35*S,style,sp,R,young),
      windswept:()=>t.genUpright(root,3.0*S,style,sp,R,young),literati:()=>t.genUpright(root,4.1*S,style,sp,R,young),
      semicascade:()=>t.genUpright(root,1,style,sp,R,young),cascade:()=>t.genUpright(root,1,style,sp,R,young),
      broom:()=>t.genBroom(root,3.0*S,sp,R,young),
      twin:()=>{ const a=t.add(root,new Vector3(-.16,-.02,0),.15,.1,-1),b=t.add(root,new Vector3(.2,-.02,.08),.2,.1,-1);
        t.genUpright(a,3.6*S,'twinA',sp,R,young); t.genUpright(b,2.35*S,'twinB',sp,R,young,.62); },
      forest:()=>{ const pts=[[-.25,.05,3.3,1],[.42,-.12,2.7,.78],[-.88,-.1,2.35,.66],[.98,.12,2.0,.56],[-.55,.34,1.7,.46],[.2,.38,1.45,.4],[1.38,-.12,1.45,.4]];
        pts.forEach(([x,z,h,k],i)=>{ const a=t.add(root,new Vector3(x,-.02,z),Math.hypot(x,z),.08,-1); t.genUpright(a,h*S,'forest',sp,R,young,k*.62,x); }); },
    };
    (f[style]||f.informal)(); delete t.R; t.pose();
    if(!young&&style!=='forest'&&style!=='broom'){ t.grow(R,.5).forEach(n=>{ n.g=1; n.young=0; }); t.pose(); }
    if(sp.jin&&!young&&style!=='forest'&&style!=='broom') t.oldWood(R,style); t.sort();
    t.thicken(1,false); t.pose(); return t;
  }

  trunk(root,pts,r0,r1,pow,seg){ // walk a smooth curve through control points
    const P=pts.map(p=>new Vector3(...p)); const at=u=>{ const n=P.length-1,x=clamp(u,0,1)*n,i=Math.min(n-1,Math.floor(x)),f=x-i;
      const a=P[Math.max(0,i-1)],b=P[i],c=P[i+1],d=P[Math.min(n,i+2)]; const h=(k)=>{const p0=a[k],p1=b[k],p2=c[k],p3=d[k];return .5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f*f*f);}; return new Vector3(h('x'),h('y'),h('z')); };
    let L=0,prev=at(0); const tab=[0]; for(let i=1;i<=120;i++){const q=at(i/120);L+=q.distanceTo(prev);tab.push(L);prev=q;}
    const n=Math.max(5,Math.round(L/seg)); const out=[]; let node=root,pp=at(0);
    for(let i=1;i<=n;i++){ const s=L*i/n; let k=tab.findIndex(x=>x>=s-1e-6); if(k<1)k=120; const q=at(k/120), d=q.clone().sub(pp); const t=i/n;
      node=this.add(node,d,d.length(),r1+(r0-r1)*Math.pow(1-t,pow),0); node.t=t; out.push(node); pp=q; }
    return out;
  }

  genUpright(root,H,style,sp,R,young,k=1,bias=0){
    const j=a=>(R()-.5)*2*a; const F=sp.form||{}; let pts,first=.3,count=young?6:12,r0=.3*sp.r*k*(young?.55:1),spread=1.45*H/3.5,flip=R()<.5?-1:1,sweep=null,elA=6,elB=34,pow=.85;
    if(style==='formal'){ pts=[[0,0,0],[j(.03),H*.33,0],[j(.03),H*.66,j(.02)],[0,H,0]]; first=.27; count=young?7:14; spread=1.35*H/3.6; elA=-6; elB=30; }
    else if(style==='slanting'){ flip=-1; pts=[[0,0,0],[.3,H*.2,.03],[.85,H*.45,-.05],[1.12,H*.7,.05],[1.45,H*.95,.1]]; first=.34; spread*=.98; elA=0; }
    else if(style==='windswept'){ flip=1; pts=[[0,0,0],[.16,H*.24,.05],[.62,H*.5,-.06],[1.02,H*.74,.02],[1.62,H*.95,.06]]; first=.3; sweep=0; elA=-8; elB=6; spread*=1.5; count=young?5:8; r0*=.85; pow=1.05; }
    else if(style==='literati'){ pts=[[0,0,0],[.34*flip,H*.2,.05],[.1*flip,H*.45,-.08],[-.26*flip,H*.66,.05],[.06*flip,H*.86,.1],[.2*flip,H,.06]]; r0*=.52; first=.66; count=young?4:6; spread=.85; elA=-10; elB=20; pow=.55; }
    else if(style==='semicascade'){ pts=[[0,0,0],[.1,.42,.05],[.5,.76,.1],[1.05,.66,-.08],[1.6,.2,.08],[2.1,-.45,.02]]; first=.3; count=young?7:11; spread=1.05; r0*=.86; elA=4; elB=12; if(young)pts=pts.map(p=>p.map(x=>x*.7)); }
    else if(style==='cascade'){ pts=[[0,0,0],[.12,.38,.08],[.5,.68,.14],[1.02,.5,-.12],[1.3,-.1,.16],[1.5,-.85,-.1],[1.85,-1.65,.14],[1.9,-2.5,0]]; pow=1.1; first=.25; count=young?8:14; spread=.9; r0*=.8; elA=6; elB=8; if(young)pts=pts.map(p=>p.map(x=>x*.72)); }
    else if(style==='forest'){ pts=[[0,0,0],[bias*.08+j(.05),H*.35,j(.05)],[bias*.16+j(.07),H*.7,j(.06)],[bias*.2+j(.05),H,j(.05)]]; first=.42; count=young?4:7; spread=.72*Math.pow(H/3.3,.8); elA=4; }
    else if(style==='twinA'){ pts=[[0,0,0],[-.12,H*.25,0],[.02,H*.5,.05],[-.14,H*.76,0],[-.04,H,.05]]; first=.38; count=young?6:9; spread=1.2*H/3.5; }
    else if(style==='twinB'){ pts=[[0,0,0],[.24,H*.28,.05],[.36,H*.6,.02],[.62,H,.1]]; first=.4; count=young?4:7; spread=.95*H/2.8; }
    else { const A=(.34+R()*.12)*(young?.5:1), bends=[ [[.6,.14],[1.12,.3],[-.12,.53],[-.78,.7],[-.1,.88],[.16,1]], [[.95,.1],[1.3,.21],[.3,.37],[-.45,.55],[-.2,.75],[.12,.9],[.1,1]], [[.35,.16],[.8,.34],[.3,.55],[-.35,.71],[-.05,.87],[.15,1]], [[.55,.13],[1.05,.31],[.95,.5],[.25,.67],[.3,.83],[.6,1]] ][young?2+Math.floor(R()*2):Math.floor(R()*4)];
      pts=[[0,0,0],...bends.map(([x,y],i)=>[x*A*flip*(.78+R()*.5),H*Math.min(1,y+(y<1?j(.025):0)),[.05,.1,-.05,.02,.08,.1,.05][i]*(.6+R()*.8)])]; first=.26+R()*.1; }
    if(young&&['slanting','windswept','literati'].includes(style)) pts=pts.map(p=>[p[0]*.62,p[1],p[2]]);
    const casc=style==='cascade'||style==='semicascade', wind=style==='windswept'; if(!casc&&!wind&&style!=='literati'){ elA=F.a??elA; elB=F.b??elB; spread*=F.s||1; count+=young?0:(F.n||0); }
    const tr=this.trunk(root,pts,r0,.028*Math.sqrt(k),pow,H>1.1?.21*Math.max(.62,H/3.5):.2), n=tr.length;
    let side=flip;
    const dirs=[1,-1,0,1,-1,.6,-.6,0]; // right, left, back pattern
    for(let i=0;i<count;i++){
      const u=i/(count-1||1), t=first+((casc?.93:.955)-first)*Math.pow(u,casc?.92:style==='formal'?.75:.8), nd=tr[Math.min(n-2,Math.round(t*n)-1)]; if(!nd) continue;
      const d=this.dir(nd); let az;
      if(sweep!==null){ az=sweep+j(.3)+(i%3===1?.55:i%3===2?-.55:0); }
      else if(casc){ const lat=(i%2?1:-1); az=(i%3===2?-Math.PI*.12:0)+lat*(62+j(16))*D; }
      else { const p=dirs[i%8]; az = p===0 ? -90*D+j(.35) : (p>0? 0 : Math.PI) - Math.sign(p)*(i>4? (R()<.5?-38:30)*D : 14*D)+j(.22); if(side<0) az=Math.PI-az; }
      const taper=casc? (.62+.38*(1-u))*(.85+R()*.3) : Math.pow(1-u*.74,.85)*(.88+R()*.24);
      const L=spread*taper*(style==='literati'?(.75+R()*.4):1), el=(lerp(elA,elB,u)+j(6))*D;
      this.pad(nd,az,el,Math.max(casc?.32:.26,L),sp,R,young,k,wind?{fan:.5,dens:.8,zig:.6}:F);
    }
    this.crown(tr[n-1],spread*(casc?.5:wind?.26:style==='literati'?.32:.23),sp,R,young,casc?this.dir(tr[n-1]):wind?new Vector3(1.6,-.35,0):Y,k);
    if(style==='cascade'){ let h=tr[0]; for(const x of tr) if(x.P.y>h.P.y) h=x; this.crown(h,young?.22:.36,sp,R,young,Y,.8); }
    for(const nd of tr) if(nd.t>.9&&!casc) nd.lf=1;
  }

  // one horizontal cloud of foliage: main branch → side branches → twigs
  pad(from,az,el,L,sp,R,young,k=1,F={}){
    const seg=.165, n=Math.max(2,Math.round(L/seg)), r=clamp(.036+.05*L,.02,from.r*.62)*Math.sqrt(k); let node=from, a=az, zig=R()<.5?1:-1;
    const dens=(young?.7:1)*(F.dens||1), fan=(F.fan||1), zz=F.zig||1, tip=F.tip??.24, bare=sp.evergreen?.26:.2;
    for(let i=1;i<=n;i++){ const t=i/n; zig=-zig; a+=zig*(.17+R()*.1)*zz;
      const e=el+Math.sin(t*Math.PI*.9)*-.16+(t>.72?tip:0)+(R()-.5)*.12;
      node=this.add(node,dirOf(a,e),seg*(.95+R()*.15),r*(1-t*.72),1,t>.75?1:0); node.t=t;
      if(t<bare&&n>3) continue;
      const m=t>.98?2:1; for(let s=0;s<m;s++){ const sd=m===2?(s?1:-1):zig; const w=(1-Math.abs(t-.55)*.75);
        if(R()<.1) continue; this.side(node,a+sd*fan*(56+R()*20)*D*(t>.9?.6:1),e*.35+.1+R()*.12,L*.46*w*(.82+R()*.35),sp,R,dens); }
      if(R()<.75*dens) this.twig(node,a+(R()-.5)*2.2,.95+R()*.4,sp,R);
    }
  }
  side(from,az,el,L,sp,R,dens){
    const seg=.13,n=Math.max(1,Math.round(L/seg)); let node=from,a=az,z=R()<.5?1:-1;
    for(let i=1;i<=n;i++){ const t=i/n; z=-z; a+=z*(.16+R()*.14);
      node=this.add(node,dirOf(a,el+(R()-.5)*.2+t*.12),seg*(.9+R()*.2),lerp(.026,.013,t),2,1);
      if(R()<.62*dens*sp.ramify) this.twig(node,a+z*(.8+R()*.5),.35+R()*.45,sp,R);
      if(R()<.32*dens*sp.ramify) this.twig(node,a+(R()-.5)*2.4,.95+R()*.5,sp,R);
    }
  }
  twig(from,az,el,sp,R){ return this.add(from,dirOf(az,el),.085+R()*.07,.0105,3,1); }
  crown(top,rad,sp,R,young,up,k=1){
    const m=young?5:8; top.lf=1;
    for(let i=0;i<m;i++){ const a=i/m*Math.PI*2+R()*.5, e=(i%2?.12:.62)+R()*.25; const d=dirOf(a,e); if(up!==Y) d.addScaledVector(up,.9).normalize();
      let node=top; const n=Math.max(1,Math.round(rad*(i%2?1:.75)/.14)); for(let q=1;q<=n;q++){ d.y+=(R()-.35)*.18; d.x+=(R()-.5)*.25; d.z+=(R()-.5)*.25; node=this.add(node,d,.13,lerp(.026,.012,q/n)*Math.sqrt(k),2,1);
        if(R()<.7) this.twig(node,a+(R()-.5)*2,.4+R()*.8,sp,R); if(R()<.4) this.twig(node,a+(R()-.5)*3,.8+R()*.6,sp,R); } }
  }
  genBroom(root,H,sp,R,young){ // a short trunk that divides into a handful of rising arms, each dividing again into ever finer twigs
    const j=a=>(R()-.5)*2*a, r0=.32*sp.r*(young?.55:1); const tr=this.trunk(root,[[0,0,0],[.04,H*.16,0],[-.03,H*.3,.02],[.02,H*.42,0],[j(.06),H*.56,j(.05)],[j(.08),H*.74,j(.06)]],r0,.024,.95,.16);
    const n=tr.length, o=tr[Math.round(n*.5)-1].P, c=new Vector3(0,H*.63,0), rx=H*.47, ry=H*.41, mine=tr.filter(m=>m.t>.76), arms=young?5:8, side=[];
    const limb=(from,a,e,len,ord,out)=>{ const q=Math.max(2,Math.round(len/.15)); let m=from; for(let i=1;i<=q;i++){ const d=dirOf(a+j(.16),e+.12*i/q+j(.08)); m=this.add(m,d,len/q,.02,ord,0); m.t=i/q; if(i>=q*.5) out.push(m); } return m; };
    for(let i=0;i<arms;i++){ const u=i/(arms-1), from=tr[Math.min(n-2,Math.round((.46+.3*u)*n)-1)], a=i*2.399+j(.2), e=lerp(30,58,u)*D; const tip=limb(from,a,e,H*lerp(.26,.17,u),1,mine); for(const s of [-1,1]) limb(tip,a+s*(.42+R()*.2),e+.12+j(.12),H*.14,2,mine); side.push(tip); }
    const M=young?100:340, goals=[]; for(let i=0;i<M;i++){ const y=1-1.45*(i+.5)/M, an=i*2.39996, q=Math.sqrt(1-y*y), rad=(i%4===0?.72:.96)*(.94+R()*.1); goals.push(new Vector3(Math.cos(an)*q*rad*rx,c.y+y*rad*ry,Math.sin(an)*q*rad*rx)); }
    goals.sort((u,v)=>u.distanceTo(o)-v.distanceTo(o));
    for(const g of goals){ let b=null,bs=1e9; for(const m of mine){ const v=g.clone().sub(m.P), w=m.P.clone().sub(o), d=v.length()*(1+m.c.length*.12)*(1+1.2*(1-v.normalize().dot(w.normalize()))); if(d<bs){bs=d;b=m;} }
      const st=Math.max(1,Math.round(b.P.distanceTo(g)/.15)); let m=b; for(let i=1;i<=st;i++){ const d=g.clone().sub(m.P), L2=d.length(); d.normalize(); d.x+=j(.1); d.y+=j(.07); d.z+=j(.1); m=this.add(m,d,Math.min(.17,L2/(st-i+1)+.01),.009,i===st?3:2,i>=st-1?1:0); if(i<st) mine.push(m); } }
    // every limb is as stout as the twigs it feeds
    const girth=m=>{ if(m.ord<=0){ m.c.forEach(girth); return m.r; } const s=m.c.reduce((q,x)=>q+Math.pow(girth(x),1.9),0); m.r=Math.min(Math.max(.0075,Math.pow(s,1/1.9)),m.p.ord===0?m.p.r*.6:.2); return m.r; }; girth(root);
  }
  // the silvered dead wood of an old tree
  oldWood(R,style){
    const tr=this.nodes.filter(n=>n.ord===0); if(tr.length<6) return; const H=style==='literati'?[.3,.55]:style==='cascade'||style==='semicascade'?[.12,.4]:[.2,.62]; const many=this.species==='juniper'; if(!many&&R()>.45) return;
    for(let q=0;q<(many?2:1);q++){ const t=lerp(H[0],H[1],q?.6+R()*.4:R()*.35), n=tr[Math.min(tr.length-2,Math.round(t*tr.length))], d=this.dir(n); let az=style==='windswept'||style==='slanting'?Math.PI+(R()-.5)*1.1:Math.atan2(-d.z,-d.x)+(R()-.5)*1.5; if(Math.sin(az)<-.4) az=-az; this.jinStub(n,az,.15+R()*.5,(many?.42:.28)+R()*.2,R); }
  }
  jinStub(from,az,el,L,R){ let n=from,a=az,e=el; const r=Math.min(from.r*.34,.05), N=Math.max(3,Math.round(L/.1)); for(let i=1;i<=N;i++){ a+=(R()-.5)*.5; e+=(R()-.35)*.35; n=this.add(n,dirOf(a,e),L/N,r*Math.pow(1-(i-.4)/N,.8)+.006,1,0); n.dead=1; n.t=i/N; if(i===Math.ceil(N/2)){ let m=n; for(let k=0;k<2;k++){ m=this.add(m,dirOf(a+.9*(R()<.5?-1:1),e+.4),.07,.014-.005*k,2,0); m.dead=1; } } } }

  /* ---------- a real tree, from its photograph ---------- */
  static fromTrace(species,tr,seed){
    const t=new Tree(species), R=rng(seed*7919+13); t.seed=seed; t.style='photo'; const root=t.root=t.add(null,Y,0,.2,-1), a=tr.aspect, b=tr.trunk[0];
    let x0=9,x1=-9,y0=9,y1=-9; const see=(x,y)=>{ x0=Math.min(x0,x*a);x1=Math.max(x1,x*a);y0=Math.min(y0,y);y1=Math.max(y1,y); }; tr.trunk.forEach(p=>see(p.x,p.y)); tr.pads.forEach(p=>{ see(p.x-p.rx,p.y-p.ry); see(p.x+p.rx,p.y+p.ry); });
    const k=Math.min(3.9/Math.max(.05,y1-y0),4.4/Math.max(.05,x1-x0)), W=(x,y,z=0)=>new Vector3((x-b.x)*a*k,(b.y-y)*k,z);
    const pts=tr.trunk.map((p,i)=>{ const v=W(p.x,p.y,Math.sin(i*1.9)*.07*Math.min(1,i)); if(i&&i<2) v.y=Math.max(v.y,.06*i); return v.toArray(); }); const rs=tr.trunk.map(p=>clamp(p.r*a*k,.02,.55)); for(let i=1;i<rs.length;i++) rs[i]=Math.min(rs[i],rs[i-1]*.97); rs[0]=clamp(rs[0],.09,.5);
    const nodes=t.trunk(root,pts,rs[0],.03,.85,.17); for(const n of nodes){ const x=n.t*(rs.length-1),i=Math.min(rs.length-2,Math.floor(x)); n.r=Math.max(.026,lerp(rs[i],rs[i+1],x-i)*(1-.35*Math.pow(n.t,4))); }
    const pads=tr.pads.map(p=>({c:W(p.x,p.y),rx:clamp(p.rx*a*k,.16,1.7),ry:clamp(p.ry*k,.12,1.4)})).sort((p,q)=>q.rx*q.ry-p.rx*p.ry); const total=pads.reduce((s,p)=>s+p.rx*p.ry,0), extra=[];
    pads.forEach((p,i)=>{ p.rz=p.rx*.85; p.c.z=(i%2?.5:-.35)*Math.min(p.rx,.5)*(Math.abs(p.c.x-nodes[Math.min(nodes.length-1,Math.round(nodes.length*.7))].P.x)<.4?.6:1); if(i<4&&p.rx<.95) extra.push({c:new Vector3(p.c.x*.75+j2(R)*.1,p.c.y-p.ry*.1,p.c.z>0?-p.rx*.95:p.rx*.9),rx:p.rx*.68,ry:p.ry*.75,rz:p.rx*.6}); });
    const all=[...pads,...extra], budget=780, wt=total+extra.reduce((s,p)=>s+p.rx*p.ry,0);
    for(const p of all){ let best=nodes[nodes.length-1],bs=1e9; for(const n of nodes){ if(n.t<.16) continue; const d=n.P.distanceTo(p.c)+Math.max(0,n.P.y-(p.c.y-p.ry*.35))*1.3; if(d<bs){bs=d;best=n;} }
      const foot=p.c.clone(); foot.y-=p.ry*.45; let n=best; const L=best.P.distanceTo(foot), r=clamp(.03+.045*(L*.5+p.rx),.02,best.r*.62), N=Math.max(1,Math.round(L/.17)); const mine=[];
      if(L>.12) for(let i=1;i<=N;i++){ const u=i/N, q=best.P.clone().lerp(foot,u); q.y+=Math.sin(u*Math.PI)*.07*L+(R()-.5)*.05; q.x+=(R()-.5)*.09; q.z+=(R()-.5)*.09; const d=q.sub(n.P); n=t.add(n,d,Math.max(.05,d.length()),r*(1-u*.45),1,0); n.t=u; if(u>.55) mine.push(n); } if(!mine.length) mine.push(n);
      const M=clamp(Math.round(budget*(p.rx*p.ry/wt)*.62),9,150), goals=[]; for(let i=0;i<M;i++){ const y=1-2*(i+.5)/M, an=i*2.39996, q=Math.sqrt(1-y*y), rad=(i%4===0?.55:.9)*(.9+R()*.14); goals.push(new Vector3(p.c.x+Math.cos(an)*q*rad*p.rx,p.c.y+Math.max(y*rad,-.55)*p.ry,p.c.z+Math.sin(an)*q*rad*p.rz)); } goals.sort((u,v)=>u.distanceTo(foot)-v.distanceTo(foot));
      for(const g of goals){ let c=null,cs=1e9; for(const m of mine){ if(m.ord===3) continue; const d=m.P.distanceTo(g)*(1+m.c.length*.13); if(d<cs){cs=d;c=m;} } let D=c.P.distanceTo(g), st=Math.max(1,Math.round(D/.15)); if(D<.05) continue; let m=c; for(let i=1;i<=st&&t.nodes.length<1120;i++){ const d=g.clone().sub(m.P); const L2=d.length(); d.normalize(); d.x+=(R()-.5)*.3; d.y+=(R()-.5)*.24+.05; d.z+=(R()-.5)*.3; m=t.add(m,d,Math.min(.16,L2/(st-i+1)+.01),i===st?.0115:.018,i===st&&c.ord>=2?3:2,1); mine.push(m); } } }
    nodes[nodes.length-1].lf=1; t.sort(); t.thicken(1,false); t.pose(); return t;
  }

  /* ---------- life ---------- */
  thicken(f=1.0,animate=true){ // da Vinci's rule: a branch is at least as thick as everything it feeds
    for(let i=this.nodes.length-1;i>=0;i--){ const n=this.nodes[i]; if(n.ord<0) continue; let s=0; for(const c of n.c) s+=Math.pow(c.r,2.5); if(f>1&&n.ord===0){ n.r*=1+(f-1)*(1-.8*(n.t??.5)); continue; } const pipe=Math.pow(s,1/2.5); n.r=Math.max(n.r*(n.dead?1:f),Math.min(pipe,n.r*(f>1?1.05:1.35))); } // the trunk swells most at its foot, so it keeps its taper
    for(const n of this.nodes) if(n.p&&n.p.ord>=0&&n.r>n.p.r*.96) n.r=n.p.r*.96;
  }
  canopy(){ const c=new Vector3(); let k=0; for(const n of this.nodes) if(n.lf){ c.add(n.P); k++; } return k?c.multiplyScalar(1/k):c.set(0,1.5,0); }
  // one growing season: new shoots reach for light and open space
  grow(R=Math.random,share=.28){
    this.pose(); const cell=.17, grid=new Map(), key=(p)=>Math.round(p.x/cell)+','+Math.round(p.y/cell)+','+Math.round(p.z/cell);
    for(const n of this.nodes) if(n.lf){ const k=key(n.P); grid.set(k,(grid.get(k)||0)+1); }
    for(const n of this.nodes){ n.young=0; if(n.wire) n.wire=Math.min(3,n.wire+1); if(n.sc) n.sc=n.sc.map(s=>({...s,f:s.f*.78})).filter(s=>s.f>.22); }
    { let need=150-(MAX_NODES-this.nodes.length); if(need>0){ // shaded inner twigs drop away, as they do on a real tree, and leave room for new growth
      const L=this.nodes.filter(n=>n.ord>=2&&!n.c.length&&!n.dead).map(n=>[n,(grid.get(key(n.P))||0)+R()]).sort((a,b)=>b[1]-a[1]).slice(0,need), gone=new Set(); for(const [n] of L){ if(n.p.c.length<2&&n.p.ord<3) continue; n.p.c=n.p.c.filter(x=>x!==n); if(!n.p.c.length) n.p.lf=n.p.lf||1; gone.add(n); } this.nodes=this.nodes.filter(n=>!gone.has(n)); } }
    const c=this.canopy(); c.y-=.35; const fresh=[]; const tips=this.nodes.filter(n=>!n.dead&&n.ord>=0&&(n.lf||!n.c.length)&&!n.c.some(x=>x.ord<=2)); const room=MAX_NODES-this.nodes.length;
    const p=Math.min(clamp(room/(tips.length*1.4),0,1),this.nodes.length*share/(tips.length*1.1));
    for(const n of tips){ if(R()>(n.bud?.9:p*.8)) continue; const d=this.dir(n), out=n.P.clone().sub(c); out.y*=.35; out.normalize();
      const shoots=R()<.38?2:1; for(let s=0;s<shoots;s++){ let best=null,bs=-9; for(let k=0;k<4;k++){ const v=d.clone().multiplyScalar(.9).addScaledVector(out,.55); v.y+=.28; v.x+=(R()-.5)*1.3; v.y+=(R()-.5)*.7; v.z+=(R()-.5)*1.3; v.normalize(); const q=n.P.clone().addScaledVector(v,.2); const sc=-(grid.get(key(q))||0)+R()*.6; if(sc>bs){bs=sc;best=v;} }
        if(bs<-3.4) continue; const m=this.add(n,best,.11+R()*.06,.0105,n.ord===0?2:Math.min(3,Math.max(2,n.ord+(s?1:0))),1); m.g=0; m.young=1; if(n.bud){ m.bud=n.bud-1; if(!s) m.ord=n.ord===1&&n.bud>3?1:2; } fresh.push(m); const k=key(m.P); grid.set(k,(grid.get(k)||0)+1); } }
    // back-budding: old wood wakes near a cut (conifers seldom do)
    const wake=['pine','juniper'].includes(this.species)?.25:.6; for(const n of this.nodes.slice()){ if(n.dead||n.ord<0||n.ord>2||n.young||this.nodes.length>=MAX_NODES-2) continue; const ch=n.cut&&n.ord<=1?wake:n.ord>0&&!n.lf&&!(grid.get(key(n.P))>1)?wake*.08:0; if(R()>ch) continue;
      const d=this.dir(n),a=R()*6.283,v=new Vector3(Math.cos(a),.25,Math.sin(a)); v.addScaledVector(d,.3-v.dot(d)).normalize(); let m=n; for(let i=0;i<2;i++){ m=this.add(m,v,.12,.0105,n.ord===0?1:2,1); m.g=0; m.young=1; m.t=1; fresh.push(m); } m.bud=6; n.cut=0; }
    this.thicken(1.035); for(const n of this.nodes) if(n.ord>=0&&n.ord<3&&n.r<.02) n.r*=1.06;
    this.sort(); return fresh;
  }
  addBranch(from,dir,R=Math.random){
    const before=this.nodes.length; const az=Math.atan2(dir.z,dir.x), el=clamp(Math.asin(clamp(dir.y,-1,1)),-.1,.8);
    const L=clamp(from.ord===0? .5+.55*(1-(from.t??.5)) : .3,.28,.95);
    if(from.ord<=1) this.pad(from,az,el,L,this.sp,R,false); else { this.side(from,az,Math.max(.1,el),.3,this.sp,R,1); }
    while(this.nodes.length>MAX_NODES+20){ const n=this.nodes.pop(); n.p.c=n.p.c.filter(x=>x!==n); } const fresh=this.nodes.slice(before); for(const n of fresh) n.g=0; this.sort(); return fresh;
  }
  sort(){ const out=[this.nodes[0]]; for(let i=0;i<out.length;i++) out.push(...out[i].c); this.nodes=out; }
  remove(n){ const set=new Set(this.subtree(n)); if(n.p){ n.p.c=n.p.c.filter(x=>x!==n); if(!n.p.c.length&&n.p.ord>0&&!n.p.dead) n.p.lf=Math.max(n.p.lf, n.p.ord>=2?1:0); n.p.cut=1; if(n.r>.018&&n.p.c.length&&n.p.ord<=1) (n.p.sc=n.p.sc||[]).push({d:new Vector3(0,1,0).applyQuaternion(n.q),r:Math.min(n.r,n.p.r*.8),f:1}); } this.nodes=this.nodes.filter(x=>!set.has(x)); return set; }
  // shoots that spoil the outline, for the "Tidy for me" helper
  untidy(){
    this.pose(); const res=[]; const groups=new Map(); const head=n=>{ let a=n; while(a.p&&a.p.ord>0) a=a.p; return a; };
    for(const n of this.nodes) if(n.lf&&n.ord>0){ const h=head(n); (groups.get(h)||groups.set(h,[]).get(h)).push(n); }
    for(const g of groups.values()){ if(g.length<8) continue; const c=new Vector3(); g.forEach(n=>c.add(n.P)); c.multiplyScalar(1/g.length); let sh=0,sv=0; g.forEach(n=>{ sh+=(n.P.x-c.x)**2+(n.P.z-c.z)**2; sv+=(n.P.y-c.y)**2; }); sh=Math.sqrt(sh/g.length)+.05; sv=Math.sqrt(sv/g.length)+.05;
      for(const n of g){ const d=Math.hypot(Math.hypot(n.P.x-c.x,n.P.z-c.z)/sh,(n.P.y-c.y)/sv/1.05); if(d>(n.young?1.75:2.3)&&(n.young||n.ord>=2)) res.push(n); } }
    const set=new Set(res); return res.filter(n=>{ let a=n.p; while(a){ if(set.has(a)) return false; a=a.p; } return true; });
  }

  /* ---------- save / load ---------- */
  toJSON(){ const id=new Map(); this.nodes.forEach((n,i)=>id.set(n,i)); const f=x=>Math.round(x*1000);
    return { sc:this.nodes.flatMap(n=>(n.sc||[]).flatMap(s=>[id.get(n),f(s.d.x),f(s.d.y),f(s.d.z),Math.round(s.r*1e4),f(s.f)])), species:this.species,style:this.style,seed:this.seed,uid:this.uid, n:this.nodes.flatMap(n=>[n.p?id.get(n.p):-1,n.uid,f(n.q.x),f(n.q.y),f(n.q.z),f(n.q.w),f(n.len),Math.round(n.r*1e4),n.ord,n.lf,(n.wire?1:0)|(n.dead?2:0)|(n.young?4:0)|(n.cut?8:0)|(n.wire>1?16:0)|(n.wire>2?32:0),f(n.t??.5)]) }; }
  static fromJSON(o){ const t=new Tree(o.species); t.style=o.style; t.seed=o.seed; t.uid=o.uid; const a=o.n,K=12;
    for(let i=0;i<a.length;i+=K){ const p=a[i]<0?null:t.nodes[a[i]]; const n={p,c:[],uid:a[i+1],q:new Quaternion(a[i+2]/1000,a[i+3]/1000,a[i+4]/1000,a[i+5]/1000).normalize(),len:a[i+6]/1000,r:a[i+7]/1e4,ord:a[i+8],lf:a[i+9],wire:(a[i+10]&1)*(a[i+10]&32?3:a[i+10]&16?2:1),dead:(a[i+10]&2)?1:0,young:(a[i+10]&4)?1:0,cut:(a[i+10]&8)?1:0,t:a[i+11]/1000,g:1,P:new Vector3(),Q:new Quaternion()}; if(p)p.c.push(n); t.nodes.push(n); }
    for(let i=0;i<(o.sc||[]).length;i+=6){ const n=t.nodes[o.sc[i]]; if(n) (n.sc=n.sc||[]).push({d:new Vector3(o.sc[i+1]/1000,o.sc[i+2]/1000,o.sc[i+3]/1000).normalize(),r:o.sc[i+4]/1e4,f:o.sc[i+5]/1000}); }
    if(t.nodes.length>MAX_NODES+30){ const keep=new Set(t.nodes=t.nodes.slice(0,MAX_NODES)); for(const n of t.nodes) n.c=n.c.filter(c=>keep.has(c)); }
    t.root=t.nodes[0]; t.pose(); return t; }
}
