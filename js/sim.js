// Physics. Every branch segment is an elastic joint (stiffness from its thickness, inertia from everything it
// carries), so weight, wind, water and fingers all travel through the tree the way they do in real wood.
import { Quaternion, Vector3 } from '../vendor/three.module.min.js';
export const TREE_SLOTS=1440, SLOTS=2048;
const G=34; // slightly slowed gravity: real motion, calmer pace
const TAU=Math.PI*2;

export class Sim{
  constructor(){
    this.data=new Float32Array(SLOTS*12); // per slot: pos.xyz scale | quat | highlight wet droop fade
    const N=TREE_SLOTS; this.n=0; this.par=new Int32Array(N); this.q=new Float32Array(N*4); this.b=new Float32Array(N*3); this.w=new Float32Array(N*3);
    this.P=new Float32Array(N*3); this.Q=new Float32Array(N*4); this.V=new Float32Array(N*3); this.len=new Float32Array(N); this.m=new Float32Array(N);
    this.k=new Float32Array(N); this.I=new Float32Array(N); this.c=new Float32Array(N); this.g=new Float32Array(N); this.F=new Float32Array(N*3); this.M=new Float32Array(N*3); this.ext=new Float32Array(N*3);
    this.wet=new Float32Array(N); this.ph=new Float32Array(N); this.hi=new Float32Array(N); this.hiT=new Float32Array(N); this.leafy=new Uint8Array(N); this.nodes=[]; this.t=0; this.windNow=0; this.droop=0;
    this.pieces=[]; this.slotCursor=TREE_SLOTS; this.wind={x:1,z:0,amp:.5}; this.yawAcc=0; this.ground=()=>0; this.energy=0;
  }
  sync(tree){ // copy topology in, keep motion for nodes that survive
    const old=new Map(); this.nodes.forEach((n,i)=>old.set(n,[this.b[i*3],this.b[i*3+1],this.b[i*3+2],this.w[i*3],this.w[i*3+1],this.w[i*3+2],this.wet[i]]));
    const ns=this.nodes=tree.nodes.slice(0,TREE_SLOTS); this.n=ns.length; tree.pose(); this.stiff=tree.sp.stiff||1;
    ns.forEach((n,i)=>{ n.slot=i; }); 
    ns.forEach((n,i)=>{ const o=old.get(n)||[0,0,0,0,0,0,n.p?this.wet[n.p.slot]||0:0]; this.par[i]=n.p?n.p.slot:-1; for(let k=0;k<3;k++){ this.b[i*3+k]=o[k]; this.w[i*3+k]=o[3+k]; } this.wet[i]=o[6]; this.leafy[i]=n.lf?1:0; this.hi[i]=this.hiT[i]=0; this.setRest(i); });
    ns.forEach((n,i)=>{ this.ph[i]=n.p?(n.ord===1&&n.p.ord===0?(n.uid*.618%1)*4:this.ph[n.p.slot]):0; }); // each main branch meets the breeze in its own time
    this.mass(); this.forward();
  }
  setRest(i){ const n=this.nodes[i],q=n.q; this.q[i*4]=q.x; this.q[i*4+1]=q.y; this.q[i*4+2]=q.z; this.q[i*4+3]=q.w; this.len[i]=n.len; this.g[i]=n.g; }
  mass(){
    const ns=this.nodes,N=this.n; for(let i=0;i<N;i++){ const n=ns[i]; this.m[i]=Math.PI*n.r*n.r*n.len*1.0+(n.lf?.0022*n.lf:0)+1e-5; this.I[i]=1e-7; n.reach=0; n.depth=0; }
    for(let j=N-1;j>0;j--){ const n=ns[j]; let a=n,h=0; const m=this.m[j]; while(a&&a.p&&h<70){ const dx=n.P.x-a.p.P.x,dy=n.P.y-a.p.P.y,dz=n.P.z-a.p.P.z,d2=dx*dx+dy*dy+dz*dz; this.I[a.slot]+=m*d2; if(d2>a.reach*a.reach){a.reach=Math.sqrt(d2);} h++; if(h>a.depth)a.depth=h; a=a.p; } }
    for(let i=0;i<N;i++){ const n=ns[i]; if(n.ord<0){ this.k[i]=0; continue; }
      const L=Math.max(.12,n.reach); let f=Math.min(8,Math.max(2.4,34*n.r/(L*L)))*this.stiff; if(n.ord===0) f=Math.max(f,2.2)*1.9; const om=TAU*f; this.k[i]=this.I[i]*om*om*Math.max(1,n.depth*.8); this.c[i]=2*(n.ord===0?.2:.13)*Math.sqrt(this.k[i]*this.I[i]); }
  }
  forward(){
    const {n:N,par,q,b,P,Q,len,g}=this;
    for(let i=0;i<N;i++){ const p=par[i],i4=i*4,i3=i*3; let ax=q[i4],ay=q[i4+1],az=q[i4+2],aw=q[i4+3];
      const bx=b[i3]*.5,by=b[i3+1]*.5,bz=b[i3+2]*.5, bn=1/Math.sqrt(1+bx*bx+by*by+bz*bz); // small-rotation quaternion
      // rest * bend
      let x=(ax+aw*bx+ay*bz-az*by)*bn, y=(ay+aw*by+az*bx-ax*bz)*bn, z=(az+aw*bz+ax*by-ay*bx)*bn, w=(aw-ax*bx-ay*by-az*bz)*bn;
      if(p<0){ Q[i4]=x;Q[i4+1]=y;Q[i4+2]=z;Q[i4+3]=w; P[i3]=P[i3+1]=P[i3+2]=0; continue; }
      const p4=p*4; ax=Q[p4];ay=Q[p4+1];az=Q[p4+2];aw=Q[p4+3];
      let X=aw*x+ax*w+ay*z-az*y, YY=aw*y-ax*z+ay*w+az*x, Z=aw*z+ax*y-ay*x+az*w, W=aw*w-ax*x-ay*y-az*z; const l=1/Math.sqrt(X*X+YY*YY+Z*Z+W*W); X*=l;YY*=l;Z*=l;W*=l;
      Q[i4]=X;Q[i4+1]=YY;Q[i4+2]=Z;Q[i4+3]=W; const L=len[i]*g[i], p3=p*3;
      P[i3]=P[p3]+2*(X*YY-W*Z)*L; P[i3+1]=P[p3+1]+(1-2*(X*X+Z*Z))*L; P[i3+2]=P[p3+2]+2*(YY*Z+W*X)*L; }
  }
  gust(x,z,t){ const s=(x*this.wind.x+z*this.wind.z)*.35, u=t-s*1.1; return .14+.42*Math.sin(u*.53+Math.sin(u*.21)*2)+.26*Math.sin(u*1.31+1.7*Math.sin(u*.37))+.12*Math.sin(u*3.7+z*2.1); }
  step(dt){
    const {n:N,par,P,Q,b,w,F,M,k,I,c,m,ext,leafy,wet,wind}=this; this.t+=dt; const t=this.t, A=wind.amp*28, A2=wind.amp*46, ph=this.ph;
    for(let i=0;i<N;i++){ const i3=i*3, mi=m[i], x=P[i3],y=P[i3+1],z=P[i3+2]; const lf=leafy[i]; const gu=A*this.gust(x,z,t+ph[i])*(lf?1.5:.25)*(.45+Math.min(1,Math.max(0,y)*.25));
      const tb=lf?A2*.35*Math.sin(t*(5.1+i%7*.43)+i*1.7)*Math.max(0,this.windNow):0;
      F[i3]=mi*(gu*wind.x+this.yawAcc*z)+ext[i3]; F[i3+1]=-mi*(wet[i]*7+(lf?this.droop*24:0))+mi*tb+ext[i3+1]; F[i3+2]=mi*(gu*wind.z-this.yawAcc*x+tb*.6)+ext[i3+2];
      M[i3]=y*F[i3+2]-z*F[i3+1]; M[i3+1]=z*F[i3]-x*F[i3+2]; M[i3+2]=x*F[i3+1]-y*F[i3]; ext[i3]=ext[i3+1]=ext[i3+2]=0; }
    this.windNow=this.gust(0,0,t)*wind.amp; let e=0;
    for(let i=N-1;i>0;i--){ const p=par[i],i3=i*3,p3=p*3; F[p3]+=F[i3];F[p3+1]+=F[i3+1];F[p3+2]+=F[i3+2]; M[p3]+=M[i3];M[p3+1]+=M[i3+1];M[p3+2]+=M[i3+2]; }
    for(let i=1;i<N;i++){ if(k[i]===0) continue; const p=par[i],i3=i*3,p3=p*3,p4=i*4; const sx=P[p3],sy=P[p3+1],sz=P[p3+2],fx=F[i3],fy=F[i3+1],fz=F[i3+2];
      const tx=M[i3]-(sy*fz-sz*fy), ty=M[i3+1]-(sz*fx-sx*fz), tz=M[i3+2]-(sx*fy-sy*fx);
      // torque into the segment's own frame
      const x=-Q[p4],y=-Q[p4+1],z=-Q[p4+2],W=Q[p4+3]; const cx=y*tz-z*ty+W*tx,cy=z*tx-x*tz+W*ty,cz=x*ty-y*tx+W*tz; const lx=tx+2*(y*cz-z*cy),ly=ty+2*(z*cx-x*cz),lz=tz+2*(x*cy-y*cx);
      const inv=1/(I[i]+dt*c[i]+dt*dt*k[i]);
      let wx=(I[i]*w[i3]+dt*(lx-k[i]*b[i3]))*inv, wy=(I[i]*w[i3+1]+dt*(ly*.3-k[i]*b[i3+1]))*inv, wz=(I[i]*w[i3+2]+dt*(lz-k[i]*b[i3+2]))*inv;
      w[i3]=wx;w[i3+1]=wy;w[i3+2]=wz; let nx=b[i3]+dt*wx,ny=b[i3+1]+dt*wy,nz=b[i3+2]+dt*wz; const mm=nx*nx+ny*ny+nz*nz; if(mm>.16){ const s=.4/Math.sqrt(mm); nx*=s;ny*=s;nz*=s; w[i3]*=.5;w[i3+1]*=.5;w[i3+2]*=.5; }
      b[i3]=nx;b[i3+1]=ny;b[i3+2]=nz; e+=wx*wx+wz*wz; }
    this.energy=e/N; this.forward();
    for(const p of this.pieces) this.stepPiece(p,dt);
  }
  // Wiring: pull node j toward a point. Thin wood gives more than thick wood; most of the bend is kept, a little springs back.
  pull(j,tx,ty,tz,rate=.35){
    const {P,par,nodes}=this, held=nodes[j]; ty=Math.max(ty,this.ground(tx,tz)+.05); let ex=tx-P[j*3],ey=ty-P[j*3+1],ez=tz-P[j*3+2]; const chain=[]; let den=0;
    if(this.benT!==held){ this.benT=held; this.ben=new Map(); } rate*=Math.min(1,Math.pow(.055/held.r,2)); // thick wood gives slowly
    if(held.ord>0){ let c=-1,cd=9; for(let i=1;i<this.n;i++) if(nodes[i].ord===0){ const d=Math.hypot(P[i*3]-P[j*3],P[i*3+1]-P[j*3+1],P[i*3+2]-P[j*3+2]); if(d<cd){cd=d;c=i;} } if(c>0){ const X=P[j*3]-P[c*3],Z=P[j*3+2]-P[c*3+2],d=Math.hypot(X,Z)||1; if(d<nodes[c].r+.07){ const v=(ex*X+ez*Z)/d; if(v<0){ ex-=v*X/d; ez-=v*Z/d; } } } } // a branch slides round the trunk, never through it
    for(let i=j,h=0;i>0&&h<60;i=par[i],h++){ const n=nodes[i]; if(n.ord<0) break; const p=par[i]; const rx=P[j*3]-P[p*3],ry=P[j*3+1]-P[p*3+1],rz=P[j*3+2]-P[p*3+2]; let wt=Math.pow(.03/(n.r+.012),1.25); const start=nodes[j].ord; if(n.ord===0&&start>0) break; if(n.ord===0&&par[i]>=0&&nodes[par[i]].ord<0) wt*=.15;
      const r2=rx*rx+ry*ry+rz*rz; chain.push([i,rx,ry,rz,wt]); den+=wt*r2; }
    if(den<1e-9) return 0; let moved=0; const lam=rate/den;
    for(const [i,rx,ry,rz,wt] of chain){ let ax=(ry*ez-rz*ey)*lam*wt, ay=(rz*ex-rx*ez)*lam*wt, az=(rx*ey-ry*ex)*lam*wt; let a=Math.hypot(ax,ay,az); if(a<1e-6) continue; const mx=.05; if(a>mx){ ax*=mx/a;ay*=mx/a;az*=mx/a;a=mx; }
      const n=nodes[i]; // world rotation → applied before this segment's frame: q' = Qp^-1 * R * Qp * q
      _r.set(ax*.5,ay*.5,az*.5,1).normalize(); _qp.fromArray(this.Q,par[i]*4); _qi.copy(_qp).invert(); _n.copy(_qi).multiply(_r).multiply(_qp).multiply(n.q).normalize();
      const lim=n.ord===0?(.5):(n.r>.06?.62:.85); const cosA=1-2*(_n.x*_n.x+_n.z*_n.z), cos0=1-2*(n.q.x*n.q.x+n.q.z*n.q.z); if(Math.acos(Math.min(1,Math.max(-1,cosA)))>lim&&cosA<cos0&&!n.first) continue;
      if(!this.ben.has(n)) this.ben.set(n,n.q.clone()); n.q.copy(_n); this.setRest(i); moved+=a; }
    // the springy part
    const s=26; const f=this.m[j]; this.ext[j*3]+=ex*s*f*2; this.ext[j*3+1]+=ey*s*f*2; this.ext[j*3+2]+=ez*s*f*2;
    return moved;
  }
  release(j){ // springback: real wire never holds quite all of it
    for(const [n,q0] of this.ben||[]){ const i=n.slot; if(this.nodes[i]!==n) continue; const was=n.q.clone(); n.q0=n.q0||q0; n.q.slerp(q0,.14); this.setRest(i); _r.copy(n.q).invert().multiply(was); const s=_r.w<0?-2:2; this.b[i*3]+=_r.x*s; this.b[i*3+1]+=_r.y*s; this.b[i*3+2]+=_r.z*s; } this.ben=null; this.benT=null;
  }
  poke(j,fx,fy,fz){ const s=this.m[j]*60; this.ext[j*3]+=fx*s; this.ext[j*3+1]+=fy*s; this.ext[j*3+2]+=fz*s; }

  /* ---------- cut pieces fall as rigid bodies ---------- */
  drop(list,push){ // list: nodes removed from the tree, first is the cut segment. Call before sync().
    if(this.slotCursor+list.length+1>SLOTS) this.slotCursor=TREE_SLOTS; if(list.length+1>SLOTS-TREE_SLOTS) list=list.slice(0,SLOTS-TREE_SLOTS-1);
    const base=this.slotCursor; this.slotCursor+=list.length+1; this.pieces=this.pieces.filter(p=>{ const hit=p.base<base+list.length+1&&base<p.base+p.n; if(hit) p.dead=true; return !hit; });
    const first=list[0], ps=first.p.slot; const slots=[ps,...list.map(n=>n.slot)], n=slots.length; const p={base,n,rel:new Float32Array(n*3),rq:new Float32Array(n*4),x:new Vector3(),v:new Vector3(),q:new Quaternion(),w:new Vector3(),t:0,life:3.4,fade:1,pts:[],rest:0};
    let M=0; slots.forEach((s,i)=>{ const m=i?this.m[s]:1e-6; M+=m; p.x.x+=this.P[s*3]*m; p.x.y+=this.P[s*3+1]*m; p.x.z+=this.P[s*3+2]*m; }); p.x.multiplyScalar(1/M);
    let R=0; slots.forEach((s,i)=>{ for(let k=0;k<3;k++) p.rel[i*3+k]=this.P[s*3+k]-p.x.getComponent(k); for(let k=0;k<4;k++) p.rq[i*4+k]=this.Q[s*4+k]; R=Math.max(R,Math.hypot(p.rel[i*3],p.rel[i*3+1],p.rel[i*3+2])); }); p.R=Math.max(.12,R);
    const st=Math.max(1,Math.floor(n/12)); for(let i=0;i<n;i+=st) p.pts.push(i); p.leafy=list.reduce((a,b)=>a+(b.lf?1:0),0)/list.length; p.v.copy(push||new Vector3(0,.4,0)); p.w.set((Math.random()-.5)*1.4,(Math.random()-.5)*1.2,(Math.random()-.5)*1.4); p.wet=this.wet[ps]||0;
    list.forEach((nd,i)=>{ nd.slot=base+1+i; }); p.rootSlot=base; this.pieces.push(p); this.writePiece(p); return p;
  }
  stepPiece(p,dt){
    p.t+=dt; if(p.rest<.5){ const g=G*(1-.28*p.leafy), dr=(.5+1.1*p.leafy); p.v.y-=g*dt; const wx=this.wind.x*this.windNow*3, wz=this.wind.z*this.windNow*3; p.v.x+=(wx-p.v.x)*dr*dt*.4; p.v.z+=(wz-p.v.z)*dr*dt*.4; p.v.y-=p.v.y*dr*dt; p.w.multiplyScalar(1-.8*dt);
      const I=.4*p.R*p.R; let hits=0; for(const i of p.pts){ _a.fromArray(p.rel,i*3).applyQuaternion(p.q); const x=p.x.x+_a.x,y=p.x.y+_a.y,z=p.x.z+_a.z; const gy=this.ground(x,z)+.02; const pen=gy-y; if(pen>0){ hits++; // contact impulse with friction
          _b.copy(p.w).cross(_a).add(p.v); const vn=_b.y; const deep=Math.min(pen,.12); let jn=0; if(vn<0||pen>0) jn=Math.max(0,(-vn*1.12+deep*9)/(1+( _a.x*_a.x+_a.z*_a.z)/I))*.5; const ft=Math.min(1,.7*jn/(Math.hypot(_b.x,_b.z)+1e-4)); _c.set(-_b.x*ft*.5,jn,-_b.z*ft*.5); p.v.add(_c); p.w.add(_b.copy(_a).cross(_c).multiplyScalar(1/I)); if(pen>.12) p.x.y+=(pen-.12)*.2; } }
      if(hits){ p.v.multiplyScalar(1-2.2*dt); p.w.multiplyScalar(1-5*dt); p.hit=p.hit||p.t; }
      const wl=p.w.length(); if(wl>9) p.w.multiplyScalar(9/wl);
      p.x.addScaledVector(p.v,dt); _r.set(p.w.x*dt*.5,p.w.y*dt*.5,p.w.z*dt*.5,1).normalize(); p.q.premultiply(_r).normalize();
      if(hits&&p.v.lengthSq()<.05&&p.w.lengthSq()<.1) p.rest+=dt; }
    if(p.t>p.life-1.1) p.fade=Math.max(0,(p.life-p.t)/1.1); if(p.t>p.life) p.dead=true;
  }
  writePiece(p){ const d=this.data; for(let i=0;i<p.n;i++){ const o=(p.base+i)*12; _a.fromArray(p.rel,i*3).applyQuaternion(p.q).add(p.x); _r.fromArray(p.rq,i*4).premultiply(p.q); const s=p.fade; d[o]=_a.x;d[o+1]=_a.y;d[o+2]=_a.z;d[o+3]=s<1?.35+.65*s:1; d[o+4]=_r.x;d[o+5]=_r.y;d[o+6]=_r.z;d[o+7]=_r.w; d[o+8]=0;d[o+9]=p.wet;d[o+10]=0;d[o+11]=s; } }
  write(dt=0){
    const {n:N,P,Q,g,wet,hi,hiT,data:d}=this; for(let i=0;i<N;i++){ const o=i*12; hi[i]+=(hiT[i]-hi[i])*Math.min(1,dt*14); wet[i]*=1-Math.min(.5,dt*.035); d[o]=P[i*3];d[o+1]=P[i*3+1];d[o+2]=P[i*3+2]; d[o+3]=g[i]; d[o+4]=Q[i*4];d[o+5]=Q[i*4+1];d[o+6]=Q[i*4+2];d[o+7]=Q[i*4+3]; d[o+8]=hi[i];d[o+9]=wet[i];d[o+10]=this.droop;d[o+11]=1; }
    let gone=false; this.pieces=this.pieces.filter(p=>{ if(p.dead){gone=true;return false;} this.writePiece(p); return true; }); return gone;
  }
}
const _r=new Quaternion(),_qp=new Quaternion(),_qi=new Quaternion(),_n=new Quaternion(),_a=new Vector3(),_b=new Vector3(),_c=new Vector3();

/* ---------- loose leaves and petals: thin plates falling through air ---------- */
export class LeafFall{
  constructor(max=150){ this.max=max; this.a=[]; }
  add(x,y,z,cell,size,color,v){ if(this.a.length>=this.max){ const i=this.a.findIndex(l=>l.rest>0); this.a.splice(i<0?0:i,1); }
    const q=new Quaternion(Math.random()-.5,Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize(); this.a.push({p:new Vector3(x,y,z),v:v?v.clone():new Vector3((Math.random()-.5)*.8,Math.random()*.4,(Math.random()-.5)*.8),q,w:new Vector3((Math.random()-.5)*5,(Math.random()-.5)*4,(Math.random()-.5)*5),cell,size,color,rest:0,s:1,life:16+Math.random()*16}); }
  step(dt,sim){ const wx=sim.wind.x*sim.windNow*2.4,wz=sim.wind.z*sim.windNow*2.4;
    for(const l of this.a){ if(l.rest>0){ l.rest+=dt; if(l.rest>l.life){ l.s-=dt*.7; } else if(sim.windNow>.85&&l.rest>2&&Math.random()<dt*.5){ l.rest=0; l.v.set(wx*.8,1.6+Math.random(),wz*.8); l.w.set(Math.random()*4-2,3,Math.random()*4-2); l.p.y+=.05; } continue; }
      _n3.set(0,0,1).applyQuaternion(l.q); _u.set(l.v.x-wx,l.v.y,l.v.z-wz); const sp=_u.length()+.05, vn=_u.dot(_n3); // strong drag broadside, little edge-on: that is what makes a leaf slide and swoop
      _t.copy(_u).addScaledVector(_n3,-vn); l.v.addScaledVector(_n3,-vn*sp*7.5*dt/(1+7.5*sp*dt)).addScaledVector(_t,-sp*.55*dt); l.v.y-=15*dt;
      _t.copy(_n3).cross(_u).multiplyScalar(vn*(-14)*dt); l.w.add(_t); l.w.multiplyScalar(1-1.7*dt); l.w.x+=(Math.random()-.5)*20*dt; l.w.z+=(Math.random()-.5)*20*dt; const wl=l.w.length(); if(wl>10)l.w.multiplyScalar(10/wl);
      l.p.addScaledVector(l.v,dt); _q3.set(l.w.x*dt*.5,l.w.y*dt*.5,l.w.z*dt*.5,1).normalize(); l.q.premultiply(_q3).normalize();
      const gy=sim.ground(l.p.x,l.p.z)+.012; if(l.p.y<gy){ l.p.y=gy+Math.random()*.012; l.rest=.01; _n3.set(0,0,1).applyQuaternion(l.q); _t.set((Math.random()-.5)*.35,_n3.y>=0?1:-1,(Math.random()-.5)*.35).normalize(); _q3.setFromUnitVectors(_n3,_t); l.q.premultiply(_q3); if(Math.hypot(l.p.x,l.p.z)>9) l.s=0; } }
    this.a=this.a.filter(l=>l.s>0&&l.p.y>-6); }
}
const _n3=new Vector3(),_u=new Vector3(),_t=new Vector3(),_q3=new Quaternion();

/* ---------- water ---------- */
export class Water{
  constructor(max=260){ this.max=max; this.d=[]; this.splash=[]; this.onSoil=null; }
  emit(o,dir,n){ for(let i=0;i<n&&this.d.length<this.max;i++){ const a=Math.random()*TAU,r=Math.sqrt(Math.random())*.17; this.d.push({x:o.x+Math.cos(a)*r,y:o.y+(Math.random()-.5)*.1,z:o.z+Math.sin(a)*r,vx:dir.x*2.2+Math.cos(a)*r*3.4,vy:dir.y*2.5-Math.random()*1.2,vz:dir.z*2.2+Math.sin(a)*r*3.4,s:.7+Math.random()*.6,h:0}); } }
  step(dt,sim,soil){ const {P,n:N,leafy,wet}=sim; this.f=(this.f|0)+1; const stride=2,off=this.f%stride;
    for(let di=0;di<this.d.length;di++){ const d=this.d[di]; d.vy-=G*.8*dt; d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt; if(d.h>0)d.h-=dt;
      if(d.h<=0) for(let i=off;i<N;i+=stride){ if(!leafy[i]) continue; const dx=d.x-P[i*3],dz=d.z-P[i*3+2]; if(dx*dx+dz*dz>.0144) continue; const dy=d.y-P[i*3+1]; if(dy>.13||dy<-.13) continue;
        sim.poke(i,dx*-1.2,-.62*d.s,dz*-1.2); wet[i]=Math.min(1,wet[i]+.16); const p=sim.par[i]; if(p>0)wet[p]=Math.min(1,wet[p]+.08); if(Math.random()<.4){ d.dead=1; this.spl(d.x,d.y,d.z,.55); } else { d.vx=d.vx*.3+(Math.random()-.5)*1.5; d.vz=d.vz*.3+(Math.random()-.5)*1.5; d.vy*=-.12; d.h=.09; d.s*=.8; } break; }
      const gy=sim.ground(d.x,d.z); if(d.y<gy){ d.dead=1; this.spl(d.x,gy+.01,d.z,1); if(soil&&soil(d.x,d.z)) this.onSoil&&this.onSoil(); } if(d.y<-7) d.dead=1; }
    this.d=this.d.filter(d=>!d.dead); for(const s of this.splash) s.t+=dt*3.4; this.splash=this.splash.filter(s=>s.t<1); }
  spl(x,y,z,k){ if(this.splash.length<90) this.splash.push({x,y,z,t:0,k}); }
}
