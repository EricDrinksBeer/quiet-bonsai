// Turns the tree into something you can see: smooth bark-covered wood, copper wire, and thousands of small sprigs.
// Every vertex rides on the physics nodes through one small data texture, so bending costs the phone almost nothing.
import * as THREE from '../vendor/three.module.min.js';
import { hash } from './tree.js';
import { SLOTS } from './sim.js';
const V=THREE.Vector3, lerp=(a,b,t)=>a+(b-a)*t, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

const SKIN=`
uniform sampler2D uNodes; uniform float uTime,uGust,uFull,uLeafSize; uniform vec2 uWind;
vec4 nd(int k,float s){ return texelFetch(uNodes,ivec2(k,int(s+.5)),0); }
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
`;
const WOOD_V=`attribute vec4 aA,aB; attribute vec3 aNA,aNB; attribute float aW; attribute vec4 aux;`;
const WOOD_C=`vec4 pa=nd(0,aA.w),qa=nd(1,aA.w),xa=nd(2,aA.w),pb=nd(0,aB.w),qb=nd(1,aB.w); vec3 skP=mix(pa.xyz+rot(qa,aA.xyz*pa.w),pb.xyz+rot(qb,aB.xyz*pb.w),aW);`;
const LEAF_V=`attribute vec4 iPos,iQuat,iNrm,iDat; attribute vec2 iCell; varying vec4 vLeaf; varying vec2 vAUv; varying vec4 vSt;`;
const LEAF_C=`vec4 pa=nd(0,iPos.w),qa=nd(1,iPos.w),xa=nd(2,iPos.w);
 float alive=step(iDat.y,uFull)*pa.w; vec3 lp=position*iDat.x*uLeafSize*alive; float sd=iDat.y*6.283;
 float fl=(sin(uTime*(5.+iDat.z*4.)+sd*3.)*.5+sin(uTime*2.3+sd))*uGust*.16*position.y; lp.x+=fl*iDat.x; lp.z+=fl*.8*iDat.x;
 lp=rot(iQuat,lp); vec3 skP=pa.xyz+rot(qa,iPos.xyz*pa.w+lp); skP.y-=xa.z*.05*position.y*iDat.x*6.;
 #ifdef HANG
 vec3 dn=vec3(sin(uTime*1.7+sd)*uGust*.09+uWind.x*uGust*.1,-1.,cos(uTime*1.3+sd)*uGust*.06+uWind.y*uGust*.1); vec3 sxx=normalize(vec3(cos(sd),0.,sin(sd))); vec3 szz=cross(sxx,dn); vec3 hp=position*iDat.x*alive; skP=pa.xyz+rot(qa,iPos.xyz*pa.w)+sxx*hp.x+dn*hp.y+szz*hp.z;
 #endif
`;
const NOISE=`float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

export function makeUniforms(sim){
  const tex=new THREE.DataTexture(sim.data,3,SLOTS,THREE.RGBAFormat,THREE.FloatType); tex.needsUpdate=true;
  return { uNodes:{value:tex}, uTime:{value:0}, uGust:{value:0}, uWind:{value:new THREE.Vector2(1,0)}, uFull:{value:1}, uLeafSize:{value:1}, uSnow:{value:0}, uDry:{value:0}, uMoss:{value:.25}, uWetAll:{value:0} };
}
const patch=(m,U,vHead,vCalc,wood,extra)=>{
  m.onBeforeCompile=s=>{ Object.assign(s.uniforms,U,extra?.uniforms||{});
    const std=s.vertexShader.includes('#include <beginnormal_vertex>')&&!m.isMeshDepthMaterial;
    s.vertexShader=(extra?.defs||'')+s.vertexShader.replace('#include <common>','#include <common>\n'+SKIN+vHead+(std?extra.vVary||'':''));
    if(std){ s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>',vCalc+extra.vNormal).replace('#include <begin_vertex>','vec3 transformed=skP;'); 
      s.fragmentShader=extra.frag(s.fragmentShader); }
    else { s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',vCalc+'vec3 transformed=skP;'+(extra?.dV||'')); if(extra?.dF) s.fragmentShader=extra.dF(s.fragmentShader); } };
  m.customProgramCacheKey=()=>extra.key+(m.isMeshDepthMaterial?'D':''); return m;
};

export function woodMaterial(U,sp,tx){
  const m=new THREE.MeshStandardMaterial({map:tx.c,normalMap:tx.n,roughnessMap:tx.r,roughness:1,metalness:0}); m.normalScale.set(sp.bark.bump,sp.bark.bump);
  const uni={uTint:{value:new THREE.Color(...sp.bark.tint)},uSat:{value:sp.bark.sat??1},uTwig:{value:new THREE.Color(...sp.twig).convertSRGBToLinear()},uMossTex:{value:tx.moss||tx.c}};
  const extra={key:'wood',uniforms:uni,vVary:'varying vec4 vAux; varying vec4 vSt; varying vec3 vOP;',vNormal:`vec3 objectNormal=normalize(mix(rot(qa,aNA),rot(qb,aNB),aW)); vAux=aux; vSt=vec4(xa.x,xa.y,xa.w,objectNormal.y); vOP=position;`,
   frag:f=>f.replace('#include <common>','#include <common>\n uniform vec3 uTint,uTwig; uniform float uSat; uniform float uSnow,uMoss,uWetAll; uniform sampler2D uMossTex; varying vec4 vAux,vSt; varying vec3 vOP; float mossK,snowK;\n'+NOISE)
    .replace('#include <map_fragment>',`vec3 bk=texture2D(map,vMapUv).rgb; float lum=dot(bk,vec3(.3,.59,.11)); bk=mix(vec3(lum),bk,uSat); bk=pow(max(bk,0.),vec3(1.22))*uTint*1.12;
      vec3 yg=uTwig*(.62+lum*1.6); vec3 c=mix(bk,yg,vAux.x);
      vec3 dw=mix(vec3(.5,.47,.42),vec3(.86,.83,.77),smoothstep(.02,.32,lum))*(.72+.4*vn(vOP*vec3(26.,3.,26.))); c=mix(c,dw,vAux.y);
      vec3 cutc=mix(vec3(.66,.47,.27),vec3(.8,.62,.4),vn(vOP*60.)); c=mix(c,cutc,step(1.5,vAux.z));
      float mz=clamp(vAux.z,0.,1.); float nz=vn(vOP*9.)*.6+vn(vOP*23.)*.4; mossK=smoothstep(.0,.22,mz*uMoss*1.7+max(vSt.w,0.)*uMoss*.55-nz*.62-.08)*(1.-vAux.y)*(1.-vAux.x)*step(vAux.z,1.5);
      vec3 mw=abs(normalize(cross(dFdx(vOP),dFdy(vOP))+vec3(1e-9))); mw*=mw; mw/=mw.x+mw.y+mw.z; vec3 mc=texture2D(uMossTex,vOP.zy*1.7).rgb*mw.x+texture2D(uMossTex,vOP.xz*1.7).rgb*mw.y+texture2D(uMossTex,vOP.xy*1.7).rgb*mw.z; mc=mix(vec3(dot(mc,vec3(.3,.59,.11))),mc,.8)*.82; mossK*=1.-.65*uSnow; c=mix(c,mc,mossK*.92);
      snowK=smoothstep(.62,.9,vSt.w+nz*.4-.14)*uSnow; c=mix(c,vec3(.78,.82,.88),snowK*.94);
      c*=mix(.42,1.,vAux.w); float wt=clamp(vSt.y,0.,1.); c*=1.-.42*wt*(1.-snowK); diffuseColor.rgb=c;`)
    .replace('#include <roughnessmap_fragment>',`float roughnessFactor=mix(texture2D(roughnessMap,vRoughnessMapUv).g,.62,vAux.x*.7); roughnessFactor=mix(roughnessFactor,.95,mossK); roughnessFactor=mix(roughnessFactor,.36,vSt.y*.75);`)
    .replace('#include <emissivemap_fragment>',`totalEmissiveRadiance+=vSt.x*vec3(1.,.62,.16)*.42;`)
    .replace('#include <alphatest_fragment>',`if(vSt.z<.995&&h31(floor(gl_FragCoord.xyz))>vSt.z) discard;`) };
  patch(m,U,WOOD_V,WOOD_C,true,extra); m.userData.uni=uni; return m;
}
export const woodDepth=U=>patch(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),U,WOOD_V,WOOD_C,true,{key:'wood'});
export function wireMaterial(U){ const m=new THREE.MeshStandardMaterial({color:0xa8683f,metalness:.75,roughness:.45}); patch(m,U,WOOD_V,WOOD_C,true,{key:'wire',vVary:'varying float vF;',vNormal:'vec3 objectNormal=normalize(mix(rot(qa,aNA),rot(qb,aNB),aW)); vF=xa.w;',frag:f=>f.replace('#include <common>','#include <common>\n varying float vF;').replace('#include <alphatest_fragment>','if(vF<.5) discard;')}); return m; }

export function leafMaterial(U,o){ // o:{tex,mean,trans,rough,gain,hang,tint}
  const m=new THREE.MeshStandardMaterial({roughness:o.rough,metalness:0,side:THREE.DoubleSide,alphaToCoverage:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.ZeroFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor}); // soft edges, but never see-through to the page
  const uni={uAtlas:{value:o.tex},uMean:{value:o.mean},uAlb:{value:o.alb??Math.min(o.mean,.1)},uTrans:{value:o.trans},uGain:{value:o.gain},uTA:{value:new THREE.Color(1,1,1)},uTB:{value:new THREE.Color(1,1,1)},uTK:{value:0}};
  const LU={...U}; if(o.full) LU.uFull=o.full; if(o.size) LU.uLeafSize=o.size;
  const uvc=`vAUv=(iCell+vec2(uv.x,${o.hang?'1.-uv.y':'uv.y'})*.984+.008)*.5; `;
  const cut=`vec4 tx=texture2D(uAtlas,vAUv); vec2 dx=dFdx(vAUv*1024.),dy=dFdy(vAUv*1024.); float mip=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); tx.rgb/=max(tx.a,.04); float al=tx.a*(1.+mip*.28);`;
  const extra={key:'leaf'+(o.hang?'H':''),defs:o.hang?'#define HANG\n':'',uniforms:uni,vNormal:`vec3 cn=rot(qa,rot(iQuat,normal)); vec3 on=rot(qa,iNrm.xyz); if(dot(cn,on)<0.) cn=-cn; vec3 objectNormal=normalize(mix(cn,on,${o.hang?'.35':'.66'})); vLeaf=vec4(iNrm.w,iDat.y,iDat.z,objectNormal.y); vSt=xa; ${uvc}`,
   frag:f=>f.replace('#include <common>',`#include <common>\n uniform sampler2D uAtlas; uniform float uMean,uAlb,uTrans,uGain,uTK,uSnow,uDry; uniform vec3 uTA,uTB; varying vec4 vLeaf,vSt; varying vec2 vAUv;`)
    .replace('#include <map_fragment>',`${cut} vec3 c=tx.rgb; float lum=dot(c,vec3(.3,.59,.11)); vec3 tn=mix(uTA,uTB,vLeaf.z)*.62; c=mix(c*(uAlb/uMean),tn*pow(lum/uMean,.9),uTK)*uGain; c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.12); c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.12,1.02,.66)*.86,uDry*.5); c*=.86+.3*vLeaf.y; float ao=vLeaf.x; { float sn=uSnow*smoothstep(.62,.92,vLeaf.w+(lum/uMean-1.)*.34+(vLeaf.y-.5)*.34)*smoothstep(.5,.95,ao); c=mix(c,mix(vec3(.5,.58,.7),vec3(.8,.84,.9),clamp(lum/uMean*.55+vLeaf.y*.3,0.,1.)),sn*.93); } c*=mix(vec3(.23,.28,.22),vec3(1.),ao); c*=1.-.16*clamp(vSt.y,0.,1.); diffuseColor=vec4(c,1.); `)
    .replace('#include <alphatest_fragment>',`float aa=(al-.42)/max(fwidth(al),.0001)+.5; diffuseColor.a=clamp(aa,0.,1.)*vSt.w; if(diffuseColor.a<=.02) discard;`)
    .replace('#include <normal_fragment_begin>','float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(roughness,.22,clamp(vSt.y,0.,1.)*.7);')
    .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=vSt.x*vec3(1.,.62,.16)*.3;')
    .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      reflectedLight.indirectSpecular*=.22*ao*smoothstep(0.,.35,dot(normal,normalize(vViewPosition))); reflectedLight.directSpecular*=.55*ao; reflectedLight.indirectDiffuse*=mix(.62,1.,ao*(.68+.32*vLeaf.w));
      #if NUM_DIR_LIGHTS>0
       vec3 Ld=directionalLights[0].direction; float bk=clamp(dot(-normal,Ld)*.6+.4,0.,1.); float see=pow(clamp(dot(normalize(vViewPosition),-Ld)*.5+.5,0.,1.),3.); vec3 tc=diffuseColor.rgb*mix(vec3(1.),vec3(1.25,1.1,.55),.6);
       reflectedLight.directDiffuse+=tc*directionalLights[0].color*RECIPROCAL_PI*uTrans*(bk*.42+see*.8)*ao*ao;
      #endif`)};
  patch(m,LU,LEAF_V,LEAF_C,false,extra); m.userData.uni=uni;
  const d=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
  patch(d,LU,LEAF_V,LEAF_C,false,{key:'leaf'+(o.hang?'H':''),defs:extra.defs,uniforms:{uAtlas:uni.uAtlas},dV:uvc+'vLeaf=vec4(0.);vSt=xa;',dF:f=>f.replace('#include <common>','#include <common>\n uniform sampler2D uAtlas; varying vec2 vAUv;').replace('#include <alphatest_fragment>',`${cut} if(al<.42) discard;`)});
  m.userData.depth=d; return m;
}

/* ---------- wood geometry ---------- */
const n3=(x,y,z)=>{ const s=Math.sin(x*12.9898+y*78.233+z*37.719)*43758.5453; return s-Math.floor(s); };
function noise(x,y,z){ const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z); let f=x-i,g=y-j,h=z-k; f=f*f*(3-2*f);g=g*g*(3-2*g);h=h*h*(3-2*h); const L=(a,b,t)=>a+(b-a)*t; return L(L(L(n3(i,j,k),n3(i+1,j,k),f),L(n3(i,j+1,k),n3(i+1,j+1,k),f),g),L(L(n3(i,j,k+1),n3(i+1,j,k+1),f),L(n3(i,j+1,k+1),n3(i+1,j+1,k+1),f),g),h)*2-1; }

export function chainsOf(nodes){
  const set=new Set(nodes), out=[]; const start=nodes.filter(n=>n.ord>=0&&(!n.p||!set.has(n.p)||n.p.ord<0));
  const stack=start.map(n=>({from:n.p,first:n,root:true}));
  while(stack.length){ const s=stack.pop(), ch=[s.first]; let n=s.first;
    for(;;){ let best=null; for(const c of n.c) if(set.has(c)){ if(c.ord<=n.ord+(n.ord===0?0:1)&&(!best||c.ord<best.ord||(c.ord===best.ord&&c.r>best.r+1e-5))) best=c; } if(best&&best.ord>n.ord&&n.c.length>1&&best.r<n.r*.55) best=null; for(const c of n.c) if(set.has(c)&&c!==best) stack.push({from:n,first:c}); if(!best) break; ch.push(best); n=best; }
    out.push({from:s.from,ch,base:s.root&&s.first.ord===0&&s.first.p&&s.first.p.ord<0}); }
  return out;
}
const T1=new V(),T2=new V(),T3=new V(),QI=new THREE.Quaternion();
export function buildWood(nodes,opt){
  const girth=opt.girth??1, nebari=opt.nebari??.6, tile=opt.tile??1, seed=opt.seed||1, ao=opt.ao; const piece=!!opt.piece;
  const A=[],B=[],NA=[],NB=[],W=[],UV=[],AX=[],PO=[],IX=[]; let vc=0; const wires=[];
  const slot=n=>n.slot; const R=n=>n.r*(n.ord===0?girth:n.ord===1?Math.sqrt(girth):1);
  const push=(p,nn,a,b,w,u,v,ax)=>{ QI.copy(a.Q).invert(); T1.copy(p).sub(a.P).applyQuaternion(QI); A.push(T1.x,T1.y,T1.z,slot(a)); T1.copy(nn).applyQuaternion(QI); NA.push(T1.x,T1.y,T1.z);
    if(a!==b) QI.copy(b.Q).invert(); T1.copy(p).sub(b.P).applyQuaternion(QI); B.push(T1.x,T1.y,T1.z,slot(b)); T1.copy(nn).applyQuaternion(QI); NB.push(T1.x,T1.y,T1.z); W.push(w); UV.push(u,v); AX.push(...ax); PO.push(p.x,p.y,p.z); return vc++; };
  const grid=(rows,sides,bind,uN,aux)=>{ // rows: arrays of points (sides), seam duplicated here
    const nr=rows.length, base=vc; for(let i=0;i<nr;i++){ const row=rows[i],up=rows[Math.min(nr-1,i+1)].p,dn=rows[Math.max(0,i-1)].p; for(let s=0;s<=sides;s++){ const k=s%sides, p=row.p[k]; T2.copy(row.p[(k+1)%sides]).sub(row.p[(k-1+sides)%sides]); T3.copy(up[k]).sub(dn[k]); const nn=T2.cross(T3).normalize().negate(); if(nn.lengthSq()<.5) nn.copy(p).sub(row.c).normalize(); T3.copy(p).sub(row.c); if(nn.dot(T3)<0&&T3.lengthSq()>1e-8) nn.negate(); const bd=row.bd; push(p,nn.clone(),bd[0],bd[1],bd[2],s/sides*uN+row.tw,row.v,aux(row,k,p)); } }
    for(let i=0;i<nr-1;i++) for(let s=0;s<sides;s++){ const a=base+i*(sides+1)+s,b=a+sides+1; IX.push(a,a+1,b,b,a+1,b+1); } };
  const shari=(row,k)=>{ if(!opt.shari||row.ord!==0||row.r<.05) return 0; const a=k/row.sides*6.283, q=Math.cos(a-seed-row.len*.9)+.22*noise(row.len*5,seed,k*.7); return clamp((q-.62)*4,0,1)*clamp(row.len*2.2-.15,0,1)*clamp((row.r-.05)*20,0,1); };
  const chains=chainsOf(nodes);
  for(const {from,ch,base} of chains){
    const f0=from||ch[0], pts=[f0.P,...ch.map(n=>n.P)], rr=[Math.min(R(ch[0])*1.1,from&&from.ord>=0?R(from)*.95:9),...ch.map(R)], n=ch.length, ord=ch[0].ord, rmax=rr[0]; if(ord===0) rr[0]=R(ch[0])*1.08;
    const pre=from&&from.ord>=0?new V(0,-1,0).applyQuaternion(from.Q).multiplyScalar(ch[0].len*.55).add(pts[0]):pts[0].clone().multiplyScalar(2).sub(pts[1]); const post=pts[n].clone().multiplyScalar(2).sub(pts[n-1]);
    const at=i=>i<0?pre:i>n?post:pts[i]; const cr=(i,t,o)=>{ const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2),t2=t*t,t3=t2*t; for(const k of ['x','y','z']) o[k]=.5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t2+(3*b[k]-a[k]-3*c[k]+d[k])*t3); return o; };
    const sides=rmax>.2?24:rmax>.11?16:rmax>.05?10:rmax>.026?6:4, sub=ord===0?(rmax>.12?4:3):ord===1?3:rmax>.02?2:1; const uN=Math.max(1,Math.round(2*Math.PI*rmax/tile));
    const rows=[]; let N=new V(1,0,0),prevT=null,len=0,vv=0,pp=null; const pr=from&&from.ord>=0?R(from):0; const cen=[];
    for(let i=0;i<n;i++) for(let j=(i?1:0);j<=sub;j++){ const u=j/sub,c=cr(i,u,new V()),t=cr(i,Math.min(1,u+.02),new V()).sub(cr(i,Math.max(0,u-.02),new V())).normalize(); const foot=base&&!piece; if(foot){ t.lerp(new V(0,1,0),1-Math.min(1,len/(R(ch[0])*2.2))).normalize(); if(!i&&!j) c.y-=.1; }
      if(!prevT){ N.crossVectors(t,Math.abs(t.y)>.9?new V(1,0,0):new V(0,1,0)).normalize(); } else { const q=new THREE.Quaternion().setFromUnitVectors(prevT,t); N.applyQuaternion(q).addScaledVector(t,-N.dot(t)).normalize(); } prevT=t; const Bn=new V().crossVectors(t,N);
      if(pp){ const dl=c.distanceTo(pp); len+=dl; vv+=dl/(foot?1+nebari*1.1*Math.exp(-len/(rr[0]*.7)):1); } pp=c; let r=lerp(rr[i],rr[i+1],u); if(pr&&ord>0) r=Math.min(Math.max(Math.min(r,pr*.8),pr*.58),r*(1+.6*Math.exp(-Math.max(0,len-pr*.8)/(pr*.6+.01)))); const node=ch[i], bd=u<.5?(i?[ch[i-1],node,.5+u]:[node,node,0]):(i<n-1?[node,ch[i+1],u-.5]:[node,node,0]);
      const row={c,p:[],bd,v:vv/tile,tw:ord===0?Math.max(0,len-rr[0]*2)*.09:0,node,r,len,u,ord,sides}; cen.push({c,N:N.clone(),B:Bn,r,bd,node,len});
      for(let s=0;s<sides;s++){ const a=s/sides*Math.PI*2; let k=1; if(ord===0){ const y=len; const ca=Math.cos(a),sa=Math.sin(a); const big=r>.06?1:.3; k+=big*(.13*noise(ca*1.5+seed,y*1.4+seed,sa*1.5)+.07*noise(ca*3.2,y*3.1+seed*3,sa*3.2)+.035*noise(ca*7,y*6,sa*7)); if(base){ const lob=.5+.5*Math.cos(a*3+seed)*Math.cos(a*2+seed*2.3); k+=nebari*(.55*Math.exp(-y/(r*.62+.02))*(.45+.9*lob)+.16*Math.exp(-y/.5)*lob); } if(node.dead) k*=.8+.3*noise(ca*2.5,y*2,sa*2.5+9); }
        else if(r>.03) k+=.12*noise(Math.cos(a)*1.3+node.uid,len*4,Math.sin(a)*1.3); row.p.push(new V().copy(c).addScaledVector(N,Math.cos(a)*r*k).addScaledVector(Bn,Math.sin(a)*r*k)); }
      rows.push(row); }
    const end=ch[n-1], cutEnd=end.cut&&!end.c.length&&end.r>.014; { const last=rows[rows.length-1]; const t=prevT; const q=.55; rows.push({...last,c:last.c.clone().addScaledVector(t,last.r*(cutEnd?.12:q)),p:last.p.map(p=>p.clone().lerp(last.c,cutEnd?.12:.4).addScaledVector(t,last.r*(cutEnd?.12:q))),cap:cutEnd}); const l2=rows[rows.length-1]; const tip=last.c.clone().addScaledVector(t,last.r*(cutEnd?.13:.9)); rows.push({...l2,c:tip,p:l2.p.map(p=>p.clone().lerp(tip,.985)),cap:cutEnd}); }
    grid(rows,sides,null,uN,(row,k,p)=>{ const nr=row.r; return [clamp(1-(nr-.018)/.055,0,1)*(ord===0&&nr>.05?0:1), row.node.dead?1:shari(row,k), row.cap?2:(ord===0?clamp(1-Math.abs(p.y)/1.1,0,1):.12), (ao?ao(p):1)*(base&&!piece?.7+.3*clamp(row.len/.32,0,1):1)]; });
    // copper wire
    let i0=-1; for(let i=0;i<=n;i++){ const wd=i<n&&ch[i].wire; if(wd&&i0<0) i0=i; if(!wd&&i0>=0){ wires.push(cen.filter(c=>{ const k=ch.indexOf(c.node); return k>=i0&&k<i; })); i0=-1; } }
    if(base&&!piece){ // surface roots gripping the soil
      const r0=R(ch[0]), m=Math.round(5+3*nebari+(r0>.25?1:0)); const an=from; for(let q=0;q<m;q++){ const hs=k=>hash(seed*97+q*13+k+from.uid*7); const a=q/m*6.283+hs(1)*.7; let L=r0*(1.5+1.9*hs(2))*(.55+.75*nebari); if(opt.inside) while(L>r0*.5&&!opt.inside(f0.P.x+Math.cos(a)*(r0*.35+L*1.12),f0.P.z+Math.sin(a)*(r0*.35+L*1.12))) L*=.88; const rs=r0*(.27+.13*hs(3))*(.6+.6*nebari); const rowsR=[]; const S=9; let wob=0; const sd=7; const cs=[]; for(let i=0;i<=S;i++){ const t=i/S; wob+=(hs(10+i)-.5)*.42*t; const d=r0*.35+L*t, X=f0.P.x+Math.cos(a+wob)*d, Z=f0.P.z+Math.sin(a+wob)*d, y=(opt.soil?opt.soil(X,Z)*Math.min(1,t*1.5)-f0.P.y*Math.min(1,t*1.5):0)+r0*.8*Math.pow(1-t,2.3)+rs*.12*(1-t)-.03*t-.07*t*t*t*t+(hs(30+i)-.5)*.022; cs.push(new V(X,f0.P.y+y,Z)); }
        let ln=0; for(let i=0;i<=S;i++){ const t=i/S,c=cs[i],tg=cs[Math.min(S,i+1)].clone().sub(cs[Math.max(0,i-1)]).normalize(); const nn=new V(0,1,0).addScaledVector(tg,-tg.y).normalize(),bb=new V().crossVectors(tg,nn); if(i) ln+=c.distanceTo(cs[i-1]); const r=rs*Math.pow(1-t*.86,.9); const row={c,p:[],bd:[an,an,0],v:ln/tile,tw:q*.37,node:ch[0],r}; for(let s=0;s<sd;s++){ const g=s/sd*6.283,k=1+.2*noise(Math.cos(g)*2+q,ln*5,Math.sin(g)*2); row.p.push(c.clone().addScaledVector(nn,Math.cos(g)*r*k*.92).addScaledVector(bb,Math.sin(g)*r*k)); } rowsR.push(row); }
        grid(rowsR,sd,null,1,(row,k,p)=>[0,0,.95,.55+.45*clamp((p.y-f0.P.y)/.12,0,1)]); } }
  }
  // where a branch was cut away: pale wood inside a rolled lip of bark that closes a little more every season
  for(const n of nodes) for(const s of n.sc||[]){ const d=s.d.clone().applyQuaternion(n.Q), ax=new V(0,1,0).applyQuaternion(n.Q); d.addScaledVector(ax,-d.dot(ax)*.8).normalize(); const X=new V().crossVectors(ax,d).normalize(),Yy=new V().crossVectors(d,X), Rr=R(n), r=Math.max(.02,s.r*(n.ord===0?1.05:.9)), at0=n.P.clone().addScaledVector(d,Rr*.9), S=14, rows=[];
    for(const [k,h,cap] of [[1.75,-.12,0],[1.45,.1,0],[1.12,.17,0],[.95*s.f+.1,.13,0],[.9*s.f,.07,1],[.45*s.f,.05,1],[.01,.05,1]]){ const c=at0.clone().addScaledVector(d,Rr*(h+.05)+r*.12), p=[]; for(let q=0;q<S;q++){ const a=q/S*6.283, z=k*r*(1+.09*noise(Math.cos(a)*2+n.uid,k,Math.sin(a)*2)); p.push(c.clone().addScaledVector(X,Math.cos(a)*z).addScaledVector(Yy,Math.sin(a)*z*1.3).addScaledVector(d,-Rr*.5*Math.pow(Math.cos(a)*z/Rr,2))); } rows.push({c,p,bd:[n,n,0],v:k*r/tile,tw:0,cap}); }
    grid(rows,S,null,1,row=>[0,0,row.cap?2:.12,1]); }
  const mk=(A,B,NA,NB,W,UV,AX,PO,IX)=>{ const g=new THREE.BufferGeometry(), at=(n,a,s)=>g.setAttribute(n,new THREE.BufferAttribute(new Float32Array(a),s)); at('position',PO,3); at('aA',A,4); at('aB',B,4); at('aNA',NA,3); at('aNB',NB,3); at('aW',W,1); if(UV){at('uv',UV,2);} at('aux',AX,4); at('normal',NA,3); g.setIndex(vc>65535?new THREE.BufferAttribute(new Uint32Array(IX),1):new THREE.BufferAttribute(new Uint16Array(IX),1)); return g; };
  const wood=mk(A,B,NA,NB,W,UV,AX,PO,IX); let wire=null;
  if(wires.length){ A.length=B.length=NA.length=NB.length=W.length=UV.length=AX.length=PO.length=IX.length=0; vc=0;
    for(const cs of wires){ if(cs.length<2) continue; const L=cs[cs.length-1].len-cs[0].len; const rm=cs[0].r, trunkW=cs[0].node.ord===0&&L<.7, wr=trunkW?.019:clamp(rm*.26,.008,.026); let ph=0,s=0; const pathP=[]; const step=.03+rm*.1; let i=0; const l0=cs[0].len;
      for(;s<=L;s+=step*Math.min(1,.35+rm*2.2)){ while(i<cs.length-2&&cs[i+1].len-l0<s) i++; const a=cs[i],b=cs[i+1],f=clamp((s+l0-a.len)/Math.max(1e-5,b.len-a.len),0,1); const c=a.c.clone().lerp(b.c,f),N=a.N.clone().lerp(b.N,f).normalize(),Bn=a.B.clone().lerp(b.B,f).normalize(),r=lerp(a.r,b.r,f)*1.03+wr*.8; ph+=step*Math.min(1,.35+rm*2.2)/(trunkW?L/1.3:r*5+.02)*6.283; pathP.push({p:c.clone().addScaledVector(N,Math.cos(ph)*r).addScaledVector(Bn,Math.sin(ph)*r),c,bd:f<.5?a.bd:b.bd}); }
      if(pathP.length<3) continue; const rows=pathP.map((q,i)=>{ const t=pathP[Math.min(pathP.length-1,i+1)].p.clone().sub(pathP[Math.max(0,i-1)].p).normalize(), n=q.p.clone().sub(q.c).normalize(), b=new V().crossVectors(t,n).normalize(); const p=[]; for(let s=0;s<5;s++){ const g=s/5*6.283; p.push(q.p.clone().addScaledVector(n,Math.cos(g)*wr).addScaledVector(b,Math.sin(g)*wr)); } return {c:q.p,p,bd:q.bd,v:0,tw:0}; }); grid(rows,5,null,1,()=>[0,0,0,1]); }
    if(vc) wire=mk(A,B,NA,NB,W,UV,AX,PO,IX); }
  return {wood,wire};
}

/* ---------- foliage ---------- */
export function cardGeometry(planes,seg=3){ // softly cupped, crossed cards; stem at the origin, growing along +Y
  const p=[],n=[],u=[],ix=[]; planes.forEach(([ang,lean,w],pi)=>{ const c=Math.cos(ang),s=Math.sin(ang),b=p.length/3; for(let j=0;j<=seg;j++) for(let i=0;i<=seg-1;i++){ const x=(i/(seg-1)-.5),y=j/seg; const cup=.34*x*x*4*.5, z=cup*y+lean*y*y; const X=x*w; p.push(X*c+z*s,y*(1-.1*x*x*4),-X*s+z*c); const nx=-x*1.1; n.push(nx*c+s,.25,-nx*s+c); u.push(i/(seg-1),y); } for(let j=0;j<seg;j++)for(let i=0;i<seg-1;i++){ const a=b+j*seg+i; ix.push(a,a+1,a+seg,a+seg,a+1,a+seg+1); } });
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(p,3)); const na=new THREE.Float32BufferAttribute(n,3); g.setAttribute('normal',na); for(let i=0;i<na.count;i++){ T1.fromBufferAttribute(na,i).normalize(); na.setXYZ(i,T1.x,T1.y,T1.z);} g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2)); g.setIndex(ix); return g;
}
export class Occlusion{ // how deep inside the canopy a point is
  constructor(nodes){ this.c=.24; this.m=new Map(); for(const n of nodes) if(n.lf){ const k=this.key(n.P.x,n.P.y,n.P.z); this.m.set(k,(this.m.get(k)||0)+1); } }
  key(x,y,z){ return (Math.round(x/this.c)+64)+((Math.round(y/this.c)+64)<<8)+((Math.round(z/this.c)+64)<<16); }
  g(x,y,z){ return Math.min(5,this.m.get(this.key(x,y,z))||0); }
  at(p,full=1){ const c=this.c; let s=0; s+=this.g(p.x,p.y+c*.9,p.z)*1.1+this.g(p.x,p.y+c*1.9,p.z)*.8+this.g(p.x-c*.7,p.y+c,p.z+c*.6)*.7+this.g(p.x+c*.8,p.y+c*.8,p.z)*.35+this.g(p.x,p.y+c*.6,p.z+c)*.55+this.g(p.x-c*1.4,p.y+c*2,p.z+c)*.5+this.g(p.x,p.y+c*4,p.z)*.35+this.g(p.x,p.y+c*5,p.z)*.3; return .2+.8*Math.exp(-s*.105*full); }
}
export function buildFoliage(nodes,geo,o,occ,mode){ // o: leaf/flower spec
  o={up:.3,spread:.9,...o};
  const pos=[],qu=[],nr=[],da=[],ce=[]; const heads=new Map(); const head=n=>{ let a=n; while(a.p&&a.p.ord>0&&a.ord>1) a=a.p; return a; };
  const hd=nodes.map(n=>n.lf?head(n):null); nodes.forEach((n,i)=>{ if(!n.lf) return; const h=hd[i]; let e=heads.get(h); if(!e) heads.set(h,e={c:new V(),k:0}); e.c.add(n.P); e.k++; }); for(const e of heads.values()){ e.c.multiplyScalar(1/e.k); e.c.y-=.16; }
  const X=new V(),Yv=new V(),Z=new V(),M=new THREE.Matrix4(),q=new THREE.Quaternion(),qi=new THREE.Quaternion(),P=new V(),Nn=new V();
  nodes.forEach((n,ni)=>{ if(!n.lf||n.dead) return; const s0=n.uid*131+mode*7919; const cnt=Math.floor(o.per+hash(s0)); qi.copy(n.Q).invert(); const c=heads.get(hd[ni]).c;
    for(let k=0;k<cnt;k++){ const h=i=>hash(s0+k*17+i); const back=k===0?0:h(1)*n.len*.95; Yv.set(0,1,0).applyQuaternion(n.Q); P.copy(n.P).addScaledVector(Yv,-back); Nn.copy(P).sub(c); Nn.y*=1.7; Nn.normalize();
      Yv.multiplyScalar(1-o.up*.6); Yv.y+=o.up; Yv.addScaledVector(Nn,.35); Yv.x+=(h(2)-.5)*2*o.spread; Yv.y+=(h(3)-.5)*1.1*o.spread; Yv.z+=(h(4)-.5)*2*o.spread; Yv.normalize();
      X.set(h(5)-.5,h(6)-.5,h(7)-.5).cross(Yv).normalize(); Z.crossVectors(X,Yv); if(Z.dot(Nn)<0){ X.negate(); Z.negate(); } M.makeBasis(X,Yv,Z); q.setFromRotationMatrix(M).premultiply(qi);
      T1.set(0,-back,0); pos.push(T1.x,T1.y,T1.z,n.slot); qu.push(q.x,q.y,q.z,q.w); T2.copy(P).addScaledVector(Yv,o.size*.5); const a=occ?occ.at(T2):1; T1.copy(Nn).addScaledVector(Yv,.35).normalize().applyQuaternion(qi); nr.push(T1.x,T1.y,T1.z,a); da.push(o.size*(.78+h(8)*.44),h(9),h(10),0); const cc=Math.floor(h(11)*4); ce.push(cc%2,cc>>1); } });
  const g=new THREE.InstancedBufferGeometry(); g.index=geo.index; for(const k of ['position','normal','uv']) g.setAttribute(k,geo.attributes[k]); const at=(n,a,s)=>g.setAttribute(n,new THREE.InstancedBufferAttribute(new Float32Array(a),s)); at('iPos',pos,4);at('iQuat',qu,4);at('iNrm',nr,4);at('iDat',da,4);at('iCell',ce,2); g.instanceCount=pos.length/4; return g;
}
