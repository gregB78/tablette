/* Grand Prix de minuit : rendu 3D (three.js r187).
   La simulation reste celle de index.html, en unités 2D (1600 x 1000).
   Ici : X = (x-800)/10, Z = (y-500)/10, Y vers le haut, un kart regarde vers +X. */
window.FX=[
 ['noise','Bruit procédural','Sol, route et feuillages'],['normal','Cartes normales','Relief des surfaces'],['rough','Rugosité','Flaques et zones mates'],
 ['ao','Occlusion ambiante','Ombre dans les creux'],['sky','Ciel HDRI','Lune, étoiles et reflets'],['shadow','Ombres douces','Ombres de la lune'],
 ['refl','Réflexion plane','Miroir au sol et sur l\'eau'],['sss','Diffusion souterraine','Lumière à travers la matière'],['part','Particules','Flammes, étincelles, lucioles'],
 ['vol','Lumière volumétrique','Faisceaux dans la brume'],['blur','Flou de mouvement','Sensation de vitesse'],['grade','Grade de couleur','Ambiance de cinéma']];

window.Rendu3D=function(canvas){
const T=THREE,TAU=Math.PI*2,INK='#120a2c';
const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,depth:false,stencil:false,powerPreference:'high-performance'});
if(!renderer.extensions.has('EXT_color_buffer_float'))throw new Error('rendu HDR indisponible');
renderer.autoClear=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.info.autoReset=false;
const on={};FX.forEach(f=>on[f[0]]=true);
const X=x=>(x-800)*.1,Z=y=>(y-500)*.1,lin=h=>new T.Color(h),V3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

/* ---------- Texture de bruit répétable : pente (R,V), hauteur (B), bruit fin (A) ---------- */
function noiseTexture(n=256){
  const layer=(per,seed)=>{const g=new Float32Array(per*per);let s=seed;for(let i=0;i<g.length;i++){s=(s*16807)%2147483647;g[i]=s/2147483647}
    return(x,y)=>{const u=x*per/n,v=y*per/n,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,p=a*a*(3-2*a),q=b*b*(3-2*b),G=(k,l)=>g[(l%per)*per+k%per];
      return(G(i,j)*(1-p)+G(i+1,j)*p)*(1-q)+(G(i,j+1)*(1-p)+G(i+1,j+1)*p)*q}};
  const A=[4,8,16,32,64].map((p,i)=>layer(p,11+i*97)),B=[32,64,128].map((p,i)=>layer(p,501+i*31)),h=new Float32Array(n*n),d=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=0,a=.5;for(const f of A){v+=f(x,y)*a;a*=.5}h[y*n+x]=v/.97}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const o=(y*n+x)*4,H=(i,j)=>h[((j+n)%n)*n+(i+n)%n];let f=0,a=.5;for(const l of B){f+=l(x,y)*a;a*=.5}
    d[o]=clamp(128+(H(x+1,y)-H(x-1,y))*900,0,255);d[o+1]=clamp(128+(H(x,y+1)-H(x,y-1))*900,0,255);d[o+2]=clamp((H(x,y)-.5)*330+128,0,255);d[o+3]=f/.875*255}
  const t=new T.DataTexture(d,n,n,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t}

/* ---------- Matériau commun : un seul code, quatre sortes de surface ---------- */
const vec4s=n=>Array.from({length:n},()=>new T.Vector4()),vec3s=n=>Array.from({length:n},()=>V3());
const U={uTex:{value:noiseTexture()},uSdf:{value:null},uRefl:{value:null},uReflM:{value:new T.Matrix4()},uT:{value:0},uMoon:{value:V3(-.45,.72,-.52).normalize()},uMoonC:{value:lin('#a9c0ff').multiplyScalar(1.6)},
  uG0:{value:lin('#000')},uG1:{value:lin('#000')},uG2:{value:lin('#000')},uN1:{value:lin('#fff')},uN2:{value:lin('#fff')},uRoad:{value:lin('#333')},uLake:{value:lin('#38f')},uFog:{value:lin('#214')},uFogK:{value:.004},uPer:{value:6.4},uB:{value:new T.Vector2(104,74)},
  uKP:{value:vec4s(4)},uKD:{value:vec3s(4)},uKC:{value:vec3s(4)},uBP:{value:vec4s(4)},uBD:{value:vec3s(4)},uBC:{value:vec3s(4)}};
const PARS=`
varying vec3 vW;varying vec3 vN2;varying vec2 vU;
#if KIND==0
varying vec4 vM;
#endif
uniform sampler2D uTex,uSdf,uRefl;uniform mat4 uReflM;uniform float uT,uFogK,uPer;uniform vec3 uMoon,uMoonC,uG0,uG1,uG2,uN1,uN2,uRoad,uLake,uFog;
uniform vec2 uB;uniform vec4 uKP[4];uniform vec3 uKD[4],uKC[4];uniform vec4 uBP[4];uniform vec3 uBD[4],uBC[4];
vec3 phares(vec3 p,vec3 n){vec3 s=vec3(0.);
  for(int i=0;i<4;i++){vec3 v=p-uKP[i].xyz;float d=length(v)+.001;v/=d;float c=smoothstep(.80,.97,dot(v,uKD[i]));
    s+=uKC[i]*uKP[i].w*(c*smoothstep(46.,4.,d)*(.35+.65*max(0.,dot(n,-v)))*2.2/(1.+d*d*.004)+.5*exp(-d*d*.11));}
  #if KIND==1||KIND==2
  for(int i=0;i<4;i++){vec3 v=p-uBP[i].xyz;v/=length(v)+.001;s+=uBC[i]*smoothstep(uBP[i].w,1.,dot(v,uBD[i]))*.9;}
  #endif
  return s;}`;
function patch(sh){
  Object.assign(sh.uniforms,U);
  sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
varying vec3 vW;varying vec3 vN2;varying vec2 vU;
#if KIND==0
attribute vec4 aM;varying vec4 vM;
#endif`).replace('#include <project_vertex>',`#include <project_vertex>
vec4 w4=vec4(transformed,1.);
#ifdef USE_INSTANCING
w4=instanceMatrix*w4;
#endif
vW=(modelMatrix*w4).xyz;vU=uv;vN2=inverseTransformDirection(transformedNormal,viewMatrix);
#if KIND==0
vM=aM;
#endif`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+PARS)
  .replace('#include <color_fragment>',`#include <color_fragment>
vec4 nA=texture2D(uTex,vW.xz*.021),nB=texture2D(uTex,vW.zx*.13+.37);
float wet=0.;vec3 glowC=vec3(0.);float sss=0.;
#if KIND==1
  float road=texture2D(uSdf,(vW.xz+uB)/(2.*uB)).r*25.5;
  diffuseColor.rgb=uG0;
  #ifdef FX_NOISE
    vec4 nC=texture2D(uTex,vW.xz*.0063);
    diffuseColor.rgb=mix(uG0,uG1,smoothstep(.3,.7,nC.b));diffuseColor.rgb=mix(diffuseColor.rgb,uG2,smoothstep(.45,.8,nA.b)*.75);
    diffuseColor.rgb*=.45+1.1*nB.b;diffuseColor.rgb*=.8+.4*nB.a;
  #endif
  glowC=mix(uN1,uN2,smoothstep(-.58*uB.x,.58*uB.x,vW.x))*exp(-max(road-9.,0.)*.42)*.16;
#elif KIND==2
  float la=abs(vU.x),aa=fwidth(vU.x)+.01,pu=fract(vU.y);
  diffuseColor.rgb=uRoad;
  #ifdef FX_NOISE
    diffuseColor.rgb*=.55+.9*nB.a;diffuseColor.rgb*=.75+.5*nA.b;
  #endif
  float s0=min(vU.y,uPer-vU.y)*6.4;
  float dash=(1.-smoothstep(.17,.17+aa,la))*smoothstep(.0,.03,pu)*(1.-smoothstep(.38,.41,pu));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75),dash*.8);
  if(s0<1.95){float ch=mod(floor(vU.x/1.3)+floor((vU.y<uPer*.5?vU.y:vU.y-uPer)*6.4/1.3+20.),2.);diffuseColor.rgb=mix(vec3(.02),vec3(.85),ch);}
  float curb=smoothstep(7.8-aa,7.8+aa,la);vec3 neon=mix(uN1,uN2,smoothstep(-.58*uB.x,.58*uB.x,vW.x));
  float seg=step(.5,fract(vU.y*2.));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(neon*.6,vec3(.42),seg),curb);
  glowC=neon*curb*mix(1.7,.05,seg)*(1.-smoothstep(9.1,9.2,la));
#elif KIND==3
  diffuseColor.rgb=uLake*.22;
#else
  sss=vM.w;vec3 dA=abs(vN2);vec2 dQ=dA.y>.6?vW.xz:(dA.x>dA.z?vW.zy:vW.xy);
  #ifdef FX_NOISE
    diffuseColor.rgb*=1.+(texture2D(uTex,dQ*.17).b-.5)*vM.y;
  #endif
#endif`)
  .replace('#include <roughnessmap_fragment>',`float roughnessFactor=.62;
#if KIND==0
  roughnessFactor=vM.x;
  #ifdef FX_ROUGH
    roughnessFactor=clamp(roughnessFactor+(texture2D(uTex,dQ*.31).b-.5)*.35*vM.x,.06,1.);
  #endif
#elif KIND==1
  roughnessFactor=.85;
  #ifdef FX_ROUGH
    roughnessFactor=mix(.95,.6,nB.b);
  #endif
#elif KIND==2
  #ifdef FX_ROUGH
    wet=smoothstep(.47,.60,texture2D(uTex,vW.xz*.0135+.21).b);
    roughnessFactor=mix(.62+.3*nB.a,.05,wet);diffuseColor.rgb*=1.-.45*wet*(1.-curb);
  #endif
#else
  roughnessFactor=.06;wet=1.;
#endif`)
  .replace('#include <metalnessmap_fragment>',`float metalnessFactor=metalness;`)
  .replace('#include <normal_fragment_maps>',`
vec3 nW=vN2*(gl_FrontFacing?1.:-1.);
#ifdef FX_NORMAL
  #if KIND==1
    vec2 g=(texture2D(uTex,vW.xz*.07).rg+texture2D(uTex,vW.xz*.19).rg-1.004)*vec2(1.);
    nW=normalize(nW-vec3(g.x,0.,g.y)*1.5);
  #elif KIND==2
    vec2 g=(texture2D(uTex,vW.xz*.23).rg+nB.gr-1.004);
    nW=normalize(nW-vec3(g.x,0.,g.y)*mix(.75,.05,wet)*(1.-curb));
  #elif KIND==3
    vec2 g=texture2D(uTex,vW.xz*.045+uT*vec2(.012,.007)).rg+texture2D(uTex,vW.zx*.08-uT*vec2(.010,.013)).rg-1.004;
    nW=normalize(vec3(-g.x*.32,1.,-g.y*.32));
  #else
    vec3 aN=abs(nW);vec2 q=aN.y>.6?vW.xz:(aN.x>aN.z?vW.zy:vW.xy);vec2 g=(texture2D(uTex,q*.29).rg-.502)*2.*vM.y;
    nW=normalize(nW-(aN.y>.6?vec3(g.x,0.,g.y):(aN.x>aN.z?vec3(0.,g.y,g.x):vec3(g.x,g.y,0.)))*.55);
  #endif
  normal=normalize((viewMatrix*vec4(nW,0.)).xyz);
#endif`)
  .replace('#include <emissivemap_fragment>',`
#if KIND==0
  totalEmissiveRadiance+=diffuseColor.rgb*vM.z;
#else
  totalEmissiveRadiance+=glowC;
#endif`)
  .replace('#include <opaque_fragment>',`
vec3 Vd=cameraPosition-vW;float dist=length(Vd);Vd/=dist;
outgoingLight+=diffuseColor.rgb*phares(vW,nW);
#if KIND==0
  #ifdef FX_SSS
  if(sss>0.){float bk=pow(saturate(dot(Vd,-normalize(uMoon+nW*.35))),2.2),nl=dot(nW,uMoon),wr=saturate((nl+.65)/1.65)-saturate(nl),rt=pow(1.-saturate(dot(nW,Vd)),2.);
    vec3 warm=mix(diffuseColor.rgb,sqrt(diffuseColor.rgb+.001),.55);outgoingLight+=warm*uMoonC*sss*(bk*1.7+wr*.5+rt*.4);}
  #endif
  outgoingLight+=mix(uN1,uN2,step(0.,nW.x))*pow(1.-saturate(dot(nW,Vd)),4.)*.18;
#endif
#if KIND>=2
  #ifdef FX_REFL
    vec4 rp=uReflM*vec4(vW,1.);vec2 ru=rp.xy/rp.w;ru+=(nW.xz-vN2.xz)*.10;
    float fr=.05+.95*pow(1.-saturate(dot(nW,Vd)),4.);float gl=1.-roughnessFactor;
    vec3 rc=textureLod(uRefl,clamp(ru,.002,.998),roughnessFactor*5.5).rgb;
    #if KIND==3
      outgoingLight=mix(outgoingLight,rc,.26+.7*fr);
    #else
      outgoingLight=mix(outgoingLight,rc,(1.-curb*.8)*(wet*(.30+.65*fr)+gl*gl*fr*.35));
    #endif
  #endif
#endif
#if KIND==3
  outgoingLight+=uLake*.13*(.7+.6*texture2D(uTex,vW.xz*.03+uT*.006).b);
  outgoingLight+=uN2*(1.-smoothstep(.0,.05,1.-length(vU)))*.9;
#endif
outgoingLight=mix(outgoingLight,uFog,1.-exp(-max(dist-12.,0.)*uFogK));
#include <opaque_fragment>`);
}
const mats=[0,1,2,3].map(k=>{const m=new T.MeshStandardMaterial({color:'#fff',vertexColors:k===0,metalness:0,roughness:1});m.defines={...m.defines,KIND:k};m.onBeforeCompile=patch;m.customProgramCacheKey=()=>'gp'+k;return m});
const [propM,groundM,roadM,lakeM]=mats;
const metalM=propM.clone();metalM.metalness=.55;metalM.defines={...metalM.defines,KIND:0};metalM.onBeforeCompile=patch;metalM.customProgramCacheKey=()=>'gp0';mats.push(metalM);
roadM.polygonOffset=true;roadM.polygonOffsetFactor=-2;roadM.polygonOffsetUnits=-4;
const inkM=new T.ShaderMaterial({side:T.BackSide,uniforms:{w:{value:.07}},vertexShader:'uniform float w;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*w,1.);}',fragmentShader:'void main(){gl_FragColor=vec4(.006,.003,.022,1.);}'});

/* ---------- Petites sculptures fusionnées en un seul maillage ---------- */
const O=new T.Object3D(),M=(x,y,z,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>{O.position.set(x,y,z);O.rotation.set(rx,ry,rz);O.scale.set(sx,sy,sz);O.updateMatrix();return O.matrix.clone()};
let LOW=false;const qq=(n,m)=>LOW?Math.min(n,m):n;
class Sculpt{
  constructor(){this.p=[];this.n=[];this.c=[];this.m=[];this.u=[]}
  add(g,col,mat,o={}){g=g.index?g.toNonIndexed():g;if(mat)g.applyMatrix4(mat);const c=lin(col),P=g.attributes.position,N=g.attributes.normal,n=P.count,a=[o.r??.55,o.b??.6,o.e??0,o.s??0];
    for(let i=0;i<n;i++){this.p.push(P.getX(i),P.getY(i),P.getZ(i));this.n.push(N.getX(i),N.getY(i),N.getZ(i));this.c.push(c.r,c.g,c.b);this.m.push(...a);this.u.push(0,0)}return this}
  ball(x,y,z,r,col,o,sx=1,sy=1,sz=1,rz=0,ry=0){const q=qq(o?.q??10,5);return this.add(new T.SphereGeometry(r,q,Math.max(3,Math.round(q*.75))),col,M(x,y,z,0,ry,rz,sx,sy,sz),o)}
  blob(x,y,z,r,col,o,sy=1){return this.add(new T.IcosahedronGeometry(r,LOW?0:o?.d??1),col,M(x,y,z,x,z,y,1,sy,1),o)}
  box(x,y,z,w,h,d,col,o,rx=0,ry=0,rz=0){return this.add(LOW?new T.BoxGeometry(w,h,d):new T.RoundedBoxGeometry(w,h,d,o?.q??1,Math.min(w,h,d)*(o?.f??.28)),col,M(x,y,z,rx,ry,rz),o)}
  cone(x,y,z,r,h,col,o,rx=0,ry=0,rz=0){return this.add(new T.ConeGeometry(r,h,qq(o?.q??9,4)),col,M(x,y,z,rx,ry,rz),o)}
  cyl(x,y,z,a,b,h,col,o,rx=0,ry=0,rz=0){return this.add(new T.CylinderGeometry(a,b,h,qq(o?.q??10,5),1,LOW),col,M(x,y,z,rx,ry,rz),o)}
  tube(pts,r,col,o){if(r>.15&&!(o?.n))for(const p of[pts[0],pts[pts.length-1]])this.ball(...p,r*.99,col,{...o,q:8});return this.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>V3(...p))),qq(o?.n??10,2),r,qq(o?.q??6,3),false),col,null,o)}
  torus(x,y,z,R,r,col,o,rx=0,ry=0,rz=0){return this.add(new T.TorusGeometry(R,r,qq(6,3),qq(o?.q??18,8)),col,M(x,y,z,rx,ry,rz),o)}
  geo(){const g=new T.BufferGeometry(),A=(k,a,n)=>g.setAttribute(k,new T.Float32BufferAttribute(a,n));A('position',this.p,3);A('normal',this.n,3);A('color',this.c,3);A('aM',this.m,4);A('uv',this.u,2);return g}
}
const SKIN={r:.55,s:.55,b:.1},HAIR={r:.42,s:.3,b:.7},CLOTH={r:.8,b:.8},GLOW={r:.4,e:2.2,b:0},GOLD={r:.25,b:.2,e:.15};
/* Pilotes : tête en (0,0,0) rayon 1.15, regard vers +X */
function pilot(e){
  const s=new Sculpt,eyes=(f,x=1.0,y=.02,z=.42,k=1)=>{for(const d of[-1,1]){s.ball(x,y,d*z,.27*k,'#ffffff',{r:.2,b:0},.45,1.15,.9);s.ball(x+.08*k,y-.02,d*z*.97,.19*k,f,{r:.15,b:0,e:.25},.45,1.2,.9);s.ball(x+.14*k,y-.02,d*z*.96,.1*k,'#0a0518',{r:.1,b:0},.5,1.3,.9);s.ball(x+.17*k,y+.1*k,d*z*.9,.05*k,'#ffffff',{r:.1,e:1,b:0})}};
  const body=(a,b)=>{s.ball(0,-1.75,0,.85,a,CLOTH,.85,1.05,1);s.box(.55,-1.55,0,.3,.6,.5,b,CLOTH);for(const d of[-1,1])s.tube([[0,-1.35,d*.75],[.7,-1.7,d*.95],[1.45,-1.45,d*.42]],.2,a,CLOTH),s.ball(1.5,-1.42,d*.4,.24,'#ffffff',CLOTH)};
  const head=(c,sx=1)=>s.ball(0,0,0,1.12,c,{...SKIN,q:16},.95*sx,1,.98);
  const mouth=c=>s.ball(1.03,-.42,0,.17,c,{r:.3,b:0},.35,.5,1.1);
  const mic=()=>{s.tube([[.1,-.1,1.1],[.7,-.5,1],[1.2,-.55,.45]],.05,'#ffffff',{r:.3,b:0});s.ball(1.25,-.55,.38,.13,'#ffd84a',GLOW);s.ball(.05,.05,1.1,.3,'#ffffff',{r:.3,b:0},.7,1,.4)};
  if(e==='cleo'){body('#ffd84a','#ff4fa3');head('#9a5b3c');eyes('#ffb52e');mouth('#ff5f8f');
    s.ball(-.28,.3,0,1.2,'#5b2f7f',{...HAIR,q:14},1,.98,1.03);for(const d of[-1,1]){for(const[x,y,z,r]of[[-.25,.95,1.05,.72],[-.55,.55,1.35,.6],[-.1,1.35,.8,.5],[-.7,1.15,.95,.55]])s.blob(x,y,d*z,r,'#6b3a94',HAIR);s.blob(.4,.98,d*.72,.24,d<0?'#ffd84a':'#2fe0ff',GLOW)}mic()}
  if(e==='ariane'){body('#f2f5ff','#ff5a4a');head('#ffe0c8');eyes('#3d8bff');mouth('#e8415f');
    s.ball(-.25,.24,0,1.22,'#2563eb',{...HAIR,q:14},1,1.03,1.05);s.cone(.55,.75,.55,.5,1.1,'#3d8bff',HAIR,.5,0,-.9);s.cone(.6,.8,-.35,.45,1,'#7db8ff',HAIR,-.5,0,-.9);
    s.tube([[-.7,1,0],[-1.9,1.25,0],[-2.5,.2,.1],[-2.2,-1.1,-.1]],.42,'#3d8bff',{...HAIR,q:8});s.torus(-.95,1.05,0,.34,.13,'#ff5a4a',GLOW,0,Math.PI/2);mic()}
  if(e==='sophia'){body('#e8304a','#ffffff');head('#f2c19c');eyes('#2fae6a');mouth('#e8304a');
    s.ball(-.25,.26,0,1.24,'#ffcf5a',{...HAIR,q:14},1,1.03,1.06);for(const d of[-1,0,1])s.tube([[-.75,.3,d*.8],[-1.35,-.6,d*.95],[-1.15,-1.5,d*.7],[-1.6,-2.2,d*.85]],.48,d?'#ffdc78':'#f0ad3c',HAIR);
    s.cone(.62,.72,.45,.42,1,'#ffdc78',HAIR,.4,0,-.8);s.cone(.62,.72,-.45,.42,1,'#ffdc78',HAIR,-.4,0,-.8);
    for(const d of[-1,1])s.cone(-.25,1.42,d*.55,.5,.95,'#e8304a',CLOTH,-d*Math.PI/2);s.ball(-.25,1.42,0,.25,'#ff8a7a',CLOTH);mic()}
  if(e==='elf'){body('#2b4fd0','#ffd84a');head('#ffe3cf');eyes('#1fc7b0');mouth('#ff5f8f');
    s.ball(-.26,.26,0,1.23,'#8ff0d2',{...HAIR,q:14},1,1.03,1.05);for(const d of[-1,1]){s.cone(-.15,.12,d*1.6,.3,1.5,'#ffdcc4',SKIN,d*1.25);s.tube([[-.7,.1,d*.7],[-1.3,-.8,d*.8],[-1.1,-1.8,d*.55],[-1.7,-2.5,d*.6]],.42,'#8ff0d2',HAIR)}s.tube([[-.8,.2,0],[-1.6,-.7,0],[-1.5,-1.9,0]],.45,'#d5fff0',HAIR);
    s.torus(.02,.52,0,1.06,.07,'#ffd84a',GOLD,Math.PI/2,.12);s.blob(1.08,.62,0,.2,'#ff4fa3',{...GLOW,d:0})}
  if(e==='archer'){body('#4b2a9e','#ffd84a');head('#d99a6c');eyes('#ffb52e');mouth('#d9365f');
    s.ball(-.3,.2,0,1.32,'#3cdc97',{...CLOTH,q:14},1,1.05,1.06);s.cone(-1.25,.85,0,.75,1.9,'#22b57b',CLOTH,0,0,1.15);s.cone(.7,.7,.3,.45,1,'#ff7a35',HAIR,.3,0,-.85);s.cone(.65,.72,-.4,.4,.9,'#ff9a4a',HAIR,-.4,0,-.85);
    s.tube([[.35,-.7,.8],[.5,-1.3,1.05],[.35,-1.9,.95]],.2,'#ff7a35',HAIR);s.cyl(-1.15,-1,.5,.32,.26,1.7,'#7a4a24',CLOTH,.35,0,.25);['#2fe0ff','#ff4fa3','#ffd84a'].forEach((c,i)=>{s.cyl(-1.42+i*.12,.35,.62+i*.14,.04,.04,1.1,'#fff',CLOTH,.35,0,.25);s.cone(-1.55+i*.12,.95,.85+i*.14,.16,.45,c,GLOW,.35,0,.25)});s.blob(1,.72,0,.18,'#ffd84a',{...GLOW,d:0})}
  if(e==='unicorn'){s.ball(0,-1.75,0,.9,'#ffffff',{...SKIN,r:.6},.85,1.05,1);for(const d of[-1,1])s.tube([[0,-1.35,d*.75],[.7,-1.7,d*.95],[1.45,-1.45,d*.42]],.24,'#ffffff',SKIN),s.ball(1.5,-1.42,d*.4,.27,'#ffb52e',{r:.3,b:.2});
    s.ball(0,.05,0,1.08,'#ffffff',{...SKIN,q:16},.98,1,.92);s.ball(.95,-.38,0,.68,'#ffe3f1',{...SKIN,q:12},1,.8,.9);for(const d of[-1,1])s.ball(1.55,-.3,d*.22,.08,'#c9648f',{r:.5,b:0});eyes('#8a4dff',.78,.22,.55);
    for(const d of[-1,1])s.cone(-.1,1.1,d*.58,.26,.7,'#ffffff',SKIN,d*.3);s.cone(.55,1.75,0,.27,2.1,'#ffd84a',{r:.2,b:.2,e:.9,s:.4},0,0,-.32);
    [['#7a5cff',-.38],['#ff5fb8',0],['#4fe6ff',.38]].forEach(([c,z],i)=>{s.tube([[.5,1,z*.45],[-.5,1.25,z],[-1.25,.45,z*1.5+.1],[-1.1,-.6,z*1.8-.15],[-1.75,-1.7,z*2.3+.1]],.33,c,{...HAIR,s:.5,e:.12})})}
  if(e==='dragon'){s.ball(0,-1.75,0,.95,'#e0215f',{...SKIN,b:.8},.9,1.05,1);s.ball(.35,-1.75,0,.72,'#ffd9a0',SKIN,.8,1.05,.9);for(const d of[-1,1])s.tube([[0,-1.35,d*.75],[.7,-1.7,d*.95],[1.45,-1.45,d*.42]],.24,'#ff4568',SKIN);
    s.ball(0,.05,0,1.12,'#ff4568',{...SKIN,b:.8,q:16},1,.95,1);s.ball(.95,-.35,0,.7,'#ffd9a0',{...SKIN,q:12},.95,.72,1);for(const d of[-1,1]){s.ball(1.5,-.12,d*.25,.1,'#5a0d28',{r:.5,b:0});s.cone(-.25,1.15,d*.6,.24,1.1,'#fff3b8',{r:.35,b:.2,s:.5},d*.35,0,.35);s.cone(1.15,-.78,d*.35,.09,.28,'#ffffff',{r:.2,b:0},Math.PI);
      const w=new T.BufferGeometry(),q=[[-.6,-1.1,d*.5],[-1.5,1.1,d*2.5],[-1.7,-.1,d*2.9],[-1.6,-1,d*2.1],[-1.3,-1.7,d*1.2]],t=[];for(let i=1;i<4;i++){t.push(...q[0],...q[i],...q[i+1],...q[0],...q[i+1],...q[i])}w.setAttribute('position',new T.Float32BufferAttribute(t,3));w.computeVertexNormals();s.add(w,'#ffb52e',null,{r:.5,s:1,b:.3});s.tube([[-.6,-1.1,d*.5],[-1.1,.3,d*1.6],[-1.5,1.1,d*2.5]],.11,'#e0215f',SKIN)}
    eyes('#ffd84a',.8,.3,.52);for(let i=0;i<4;i++)s.cone(-.5-i*.28,.95-i*.62,0,.2,.55,'#ffb52e',{r:.4,s:.7,b:.2},0,0,.9+i*.25)}
  return s.geo()}
function kartBody(col){const s=new Sculpt,P={r:.28,b:.25},D={r:.5,b:.4},w=lin(col).lerp(lin('#ffffff'),.75).getStyle();
  s.box(-.1,.85,0,5.6,.62,2.7,col,{...P,f:.42,q:3});s.box(2.7,.8,0,2.2,.5,1.7,col,{...P,f:.45,q:3});s.box(3.55,.62,0,.7,.28,3.5,w,P);s.box(2.45,1.08,0,1.7,.12,.5,w,P);
  for(const d of[-1,1]){s.box(.1,.82,d*1.72,2.7,.7,.75,col,{...P,f:.45,q:3});s.box(.1,.58,d*2.05,2.6,.12,.16,w,{...GLOW,e:1.7});s.ball(3.65,.98,d*.72,.26,'#fff8dc',{...GLOW,e:5},.6,1,1);s.cyl(-3.15,1.05,d*.55,.2,.26,.8,'#cfd3ea',{r:.2,b:.1},0,0,Math.PI/2);s.box(-2.6,1.65,d*1.1,.2,1.1,.14,INK,D);s.box(-2.95,.98,d*1.05,.12,.22,.5,'#ff2d4a',{...GLOW,e:2.6})}
  s.box(-2.75,2.25,0,.95,.16,3.5,col,{...P,f:.45});s.box(-3.1,2.38,0,.16,.12,3.4,w,{...GLOW,e:1.4});s.box(-1.35,1.55,0,.5,1.5,1.7,INK,D,0,0,.18);s.torus(1.35,1.75,0,.48,.09,INK,D,0,Math.PI/2,0);
  return s.geo()}
const wheelG=(col)=>{const s=new Sculpt;s.cyl(0,0,0,.78,.78,.72,'#15131f',{r:.9,b:1,q:16},Math.PI/2);s.torus(0,0,0,.6,.2,'#1d1a2a',{r:.85,b:1});for(const d of[-1,1]){s.cyl(0,0,d*.34,.42,.42,.12,col,{r:.25,b:.1},Math.PI/2);s.torus(0,0,d*.39,.42,.05,col,{...GLOW,q:14});for(let i=0;i<5;i++)s.box(Math.cos(i*TAU/5)*.2,Math.sin(i*TAU/5)*.2,d*.42,.36,.08,.06,'#fff',{r:.3,b:0},0,0,i*TAU/5)}return s.geo()};
function monster(col){const s=new Sculpt,o={r:.4,s:.9,b:.3};s.ball(0,1.7,0,1.35,col,{...o,q:14});for(let i=0;i<14;i++){const y=1-2*(i+.5)/14,a=i*2.4,r=Math.sqrt(1-y*y);if(Math.cos(a)*r>.6)continue;O.position.set(Math.cos(a)*r*1.42,1.7+y*1.42,Math.sin(a)*r*1.42);O.quaternion.setFromUnitVectors(V3(0,1,0),V3(Math.cos(a)*r,y,Math.sin(a)*r));O.scale.set(1,1,1);O.updateMatrix();s.add(new T.ConeGeometry(.28,.75,7),col,O.matrix.clone(),o)}
  s.ball(1,1.85,0,.72,'#fff',{r:.15,b:0,q:12},.6,1,1);s.ball(1.35,1.85,0,.36,'#1b0f3d',{r:.1,b:0},.4,1,1);s.ball(1.45,2,.14,.12,'#fff',{r:.1,e:1,b:0});s.ball(1.18,1.02,0,.3,'#2a0f2c',{r:.6,b:0},.4,.5,1.4);s.tube([[0,3,0],[.1,3.6,0],[.5,3.9,0]],.09,col,o);s.ball(.55,3.95,0,.24,'#fff',GLOW);for(const d of[-1,1])s.ball(.3,.35,d*.55,.42,col,o,1.3,.7,1);return s.geo()}

/* ---------- Décors ---------- */
const rock={r:.75,b:1.1};
const DECO={
 blossom(){const s=new Sculpt;s.tube([[0,-.4,0],[.2,1.8,.1],[-.1,3.6,0]],.5,'#4a2a5c',{r:.9,b:1.4,n:5});s.tube([[.1,2,0],[1.2,3.4,.6]],.24,'#4a2a5c',{r:.9,b:1.2,n:2,q:5});const c=['#c13fd0','#f05fc6','#a433c6','#ff86d8','#d94fc9'];[[0,5.6,0,2],[1.7,4.6,.8,1.5],[-1.6,4.7,.7,1.5],[.4,4.6,-1.7,1.5],[-.6,6.6,-.5,1.35],[1,6.3,.6,1.2],[-.4,4.3,1.8,1.25]].forEach(([x,y,z,r],i)=>s.blob(x,y,z,r,c[i%5],{r:.8,s:.8,b:1.2},.85));return s},
 mush(){const s=new Sculpt;for(const[x,z,h,r]of[[0,0,3.2,1.7],[1.7,1,1.9,1],[-1.4,1.2,1.4,.8]]){s.cyl(x,h*.45,z,r*.22,r*.32,h,'#e6fff8',{r:.7,s:1,b:.5});s.add(new T.SphereGeometry(r,qq(12,6),qq(5,2),0,TAU,0,Math.PI*.5),'#17b9b4',M(x,h*.88,z,0,0,0,1,.8,1),{r:.35,s:1.2,b:.4,e:.12});s.cyl(x,h*.88,z,r*.97,r*.5,.14,'#7dffe9',{...GLOW,e:.9,q:12});for(let i=0;i<(LOW?0:5);i++){const a=i*TAU/5+h,t=.62;s.ball(x+Math.cos(a)*r*t,h*.88+r*.62,z+Math.sin(a)*r*t,r*.15,'#eafffb',{...GLOW,e:1.4,q:6})}}return s},
 fern(){const s=new Sculpt;for(let i=0;i<8;i++){const a=i*TAU/8,c=Math.cos(a),d=Math.sin(a);s.add(new T.ConeGeometry(.34,2.6,4),i%2?'#1f7f86':'#2ab59a',M(c*.9,1,d*.9,d*.85,0,-c*.85,1,1,1),{r:.7,s:1,b:.8})}return s},
 firefly(){return DECO.fern()},
 speaker(){const s=new Sculpt;for(const y of[1.6,4.7]){s.box(0,y,0,2.8,2.9,3.2,'#2a1f55',{r:.6,b:.7,f:.08});s.cyl(1.42,y-.3,0,.95,.95,.14,'#0d0820',{r:.7,q:18},0,0,Math.PI/2);s.torus(1.5,y-.3,0,.95,.1,'#ff4fa3',{...GLOW,e:2.4,q:22},0,Math.PI/2);s.cone(1.42,y-.3,0,.55,.4,'#5a45ad',{r:.4},0,0,-Math.PI/2);s.cyl(1.42,y+.95,0,.3,.3,.14,'#2fe0ff',GLOW,0,0,Math.PI/2)}return s},
 spot(){const s=new Sculpt;s.cyl(0,2.2,0,.14,.2,4.6,'#6a5ac0',{r:.3});s.cyl(.2,4.9,0,.55,.85,1.3,'#8a78e8',{r:.3},0,0,1.2);s.cyl(.85,5.12,0,.72,.72,.12,'#fffbe0',{...GLOW,e:6},0,0,1.2);return s},
 sticks(){const s=new Sculpt,c=['#ff4fa3','#2fe0ff','#ffd84a'];for(let i=0;i<9;i++){const x=(i%3-1)*1.7+(i*7%5)*.13,z=(Math.floor(i/3)-1)*1.7+(i*5%7)*.1;s.ball(x,.75,z,.5,['#33225f','#4a2a7c','#2b3a78'][i%3],{r:.8,b:.6,q:5},1,1.5,1);s.ball(x,1.85,z,.42,['#c98a66','#f0c8a8','#7d4a34'][(i*2)%3],{...SKIN,q:6});s.cyl(x+.2,2.7,z+.45,.07,.07,1.3,c[i%3],{...GLOW,e:3.5,q:5},.25,0,-.25+.06*(i%5))}return s},
 floorstar(){return DECO.sticks()},
 crystal(){const s=new Sculpt,c=['#6ff0ff','#4b7dff','#ff7de0','#b98cff'];[[0,0,5.6,1.05,0,0],[1.4,.5,3.6,.75,.2,-.35],[-1.3,.6,3.9,.8,.25,.35],[.3,-1.4,3,.7,-.4,0],[-.8,-1,2.2,.55,-.3,.3]].forEach(([x,z,h,r,rx,rz],i)=>{const o={r:.12,s:1.3,b:.35,e:.16,q:6};s.cyl(x,h*.38,z,r,r*.7,h*.76,c[i%4],o,rx,i,rz);const base=M(x,h*.38,z,rx,i,rz);s.add(new T.ConeGeometry(r,h*.3,6),c[i%4],M(0,h*.53,0).premultiply(base),o)});return s},
 cloud(){const s=new Sculpt;for(const[x,y,z,r]of[[0,1.6,0,1.9],[1.7,1.2,.5,1.4],[-1.8,1.2,-.3,1.5],[.4,1,1.5,1.2],[-.5,2.5,.2,1.2]])s.blob(x,y,z,r,'#aab8ff',{r:1,s:1,b:.5},.8);return s},
 shards(){const s=new Sculpt;[['#7fe9ff',-1.2,.3],['#ff9be8',.8,-.9],['#b9a4ff',1.2,1.1],['#7fe9ff',-.2,-1.3]].forEach(([c,x,z],i)=>s.add(new T.OctahedronGeometry(.6),c,M(x,.75,z,0,i,.2,.7,1.8,.7),{r:.1,s:1.2,e:.3,b:.2}));return s},
 rock(){const s=new Sculpt;s.blob(0,.5,0,1.6,'#4a4378',rock,.75);s.blob(1.3,.25,.6,.95,'#5b5290',rock,.7);return s}
};
const decoCache={},decoGeo=(k,low)=>{const c=k+(low?'-':'');if(!decoCache[c]){LOW=!!low;decoCache[c]=DECO[k]().geo();LOW=false}return decoCache[c]};

/* ---------- Ciel HDR calculé sur la carte graphique ---------- */
const scene=new T.Scene(),fsCam=new T.OrthographicCamera(-1,1,1,-1,0,1),fsScene=new T.Scene(),fsQuad=new T.Mesh(new T.BufferGeometry(),null);
fsQuad.geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));fsQuad.frustumCulled=false;fsScene.add(fsQuad);
const FSV='varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const pass=(fs,uniforms,defines={},extra={})=>new T.ShaderMaterial({vertexShader:FSV,fragmentShader:fs,uniforms,defines,depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false,...extra});
const skyRT=new T.WebGLRenderTarget(2048,1024,{type:T.HalfFloatType,depthBuffer:false,wrapS:T.RepeatWrapping,minFilter:T.LinearFilter});skyRT.texture.mapping=T.EquirectangularReflectionMapping;
const skyBake=pass(`varying vec2 vUv;uniform vec3 a,b,c,m;uniform float seed;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float s=0.,k=.5;for(int i=0;i<6;i++){s+=n3(p)*k;p=p*2.03+7.;k*=.5;}return s;}
void main(){float ph=(vUv.x-.5)*6.28318,th=(vUv.y-.5)*3.14159;vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
 float y=max(d.y,0.);vec3 col=.62*mix(a*.55+c*.10,vec3(.010,.012,.045)+a*.06,pow(y,.42));
 col+=(b*.9+c*.5)*exp(-y*11.)*.27;
 float q=fb(d*2.3+seed),r=fb(d*4.1+q*2.+seed);float band=exp(-pow(dot(d,normalize(vec3(.35,.55,.75)))*2.1,2.));
 col+=mix(b,c,r)*pow(max(q-.32,0.)*2.,2.)*band*.6;col+=mix(c,vec3(.5,.6,1.),.4)*pow(max(r-.42,0.)*2.2,2.)*.22*(1.-band*.5);
 for(int i=0;i<2;i++){float S=i==0?210.:120.;vec3 g=d*S,id=floor(g),f=fract(g)-.5;float k=h3(id+seed);if(k>.986){float s=exp(-dot(f,f)*(i==0?16.:20.));col+=mix(vec3(.6,.75,1.),vec3(1.,.8,.7),h3(id+3.))*s*(i==0?1.8:6.)*smoothstep(.02,.18,d.y);}}
 float md=acos(clamp(dot(d,m),-1.,1.)),R=.085;float cr=fb(d*26.);col+=vec3(.75,.85,1.)*(smoothstep(R,R-.004,md)*(3.4+3.6*cr)+.55*exp(-md*7.)+.12*exp(-md*2.2));
 float cl=smoothstep(.5,.78,fb(vec3(d.x*3.,d.y*13.,d.z*3.)+seed+4.))*smoothstep(.0,.06,d.y)*smoothstep(.55,.12,d.y);col=mix(col,(a+c)*.30+vec3(.10,.12,.22)*exp(-md*1.6)*1.6,cl*.5);
 if(d.y<0.)col=mix(col,a*.12,smoothstep(0.,-.12,d.y));gl_FragColor=vec4(col,1.);}`,{a:{value:lin('#000')},b:{value:lin('#000')},c:{value:lin('#000')},m:{value:U.uMoon.value},seed:{value:1}});
const skyM=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{t:{value:skyRT.texture},hd:{value:1},f:U.uFog,g:U.uG0},vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
  fragmentShader:'varying vec3 d;uniform sampler2D t;uniform float hd;uniform vec3 f,g;void main(){vec3 n=normalize(d);vec2 u=vec2(atan(n.z,n.x)/6.28318+.5,asin(clamp(n.y,-1.,1.))/3.14159+.5);vec3 h=textureLod(t,u,0.).rgb,p=mix(f*1.2,g*.25,smoothstep(0.,.5,n.y));gl_FragColor=vec4(mix(p,h,hd),1.);}'});
const sky=new T.Mesh(new T.SphereGeometry(1,32,16),skyM);sky.frustumCulled=false;sky.renderOrder=9;scene.add(sky);
const pmrem=new T.PMREMGenerator(renderer);let envRT=null;

const moon=new T.DirectionalLight('#b9ccff',2.6);moon.castShadow=true;moon.shadow.mapSize.set(2048,2048);moon.shadow.bias=-.0012;moon.shadow.normalBias=.12;moon.shadow.radius=2.6;moon.shadow.intensity=.92;
moon.position.copy(U.uMoon.value).multiplyScalar(150);Object.assign(moon.shadow.camera,{left:-104,right:104,top:74,bottom:-74,near:20,far:290});scene.add(moon,moon.target);
const hemi=new T.HemisphereLight('#8fa0ff','#3a1a5a',.5);scene.add(hemi);

/* ---------- Construction d'un circuit ---------- */
const flat=new T.Group,props=new T.Group,actors=new T.Group;scene.add(flat,props,actors);
const drop=g=>{for(const o of[...g.children]){g.remove(o);o.traverse(q=>{if(q.isInstancedMesh)q.dispose();if(q.userData.own)q.geometry.dispose()})}};
let track=null,HX=80,HZ=50;
function buildTrack(t){
  if(track===t)return;track=t;drop(flat);drop(props);
  const S=t.s,N=t.N;
  const GR=[['#12605e','#1d8a6c','#3a3a9c'],['#5a1f9e','#7a2ab0','#3a1a8c'],['#3f7fd8','#6fb0ee','#7a6ae0']][t.kind];U.uG0.value.set(GR[0]);U.uG1.value.set(GR[1]);U.uG2.value.set(GR[2]);U.uN1.value.set(t.n1);U.uN2.value.set(t.n2);U.uLake.value.set(t.lake);U.uRoad.value.set(t.road).lerp(lin('#8a88a8'),.05);
  U.uFog.value.set(t.g[0]).lerp(lin(t.n1),.10).multiplyScalar(.5);
  HX=t.W/20;HZ=t.H/20;U.uB.value.set(HX+24,HZ+24);
  { // distance à la route : chaque point de la piste marque son voisinage
    const w=2*HX+48,h=2*HZ+48,d=new Uint8Array(w*h).fill(255);
    for(let n=0;n<N;n+=2){const px=X(S[n].x)+w/2-.5,pz=Z(S[n].y)+h/2-.5,i0=Math.max(0,Math.ceil(px-25)),i1=Math.min(w-1,px+25),j1=Math.min(h-1,pz+25);
      for(let j=Math.max(0,Math.ceil(pz-25));j<=j1;j++)for(let i=i0;i<=i1;i++){const q=Math.hypot(i-px,j-pz)*10;if(q<d[j*w+i])d[j*w+i]=q}}
    U.uSdf.value?.dispose();const x=new T.DataTexture(d,w,h,T.RedFormat);x.magFilter=x.minFilter=T.LinearFilter;x.unpackAlignment=1;x.needsUpdate=true;U.uSdf.value=x}
  { // ombres : tout le circuit court, ou un carré qui suit chaque kart sur le grand
    const n=t.big?1408:2048,sh=moon.shadow;if(sh.mapSize.x!==n){sh.map?.dispose();sh.map=null;sh.mapSize.set(n,n)}
    Object.assign(sh.camera,t.big?{left:-66,right:66,top:66,bottom:-66,near:20,far:290}:{left:-104,right:104,top:74,bottom:-74,near:20,far:290});sh.camera.updateProjectionMatrix();
    moon.target.position.set(0,0,0);moon.position.copy(U.uMoon.value).multiplyScalar(150)}
  { // sol, avec des collines au loin
    const g=new T.PlaneGeometry(2*HX+480,2*HZ+540,t.big?110:80,t.big?90:80);g.rotateX(-Math.PI/2);const p=g.attributes.position;
    for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,hill(x,z))}g.computeVertexNormals();
    const m=new T.Mesh(g,groundM);m.userData.own=1;m.receiveShadow=true;m.frustumCulled=false;flat.add(m)}
  { // ruban de route
    const L=N*.8,per=Math.round(L/6.4),pos=[],uv=[],ix=[],lat=[-9.3,-7.8,0,7.8,9.3];U.uPer.value=per;
    for(let i=0;i<=N;i++){const p=S[i%N];for(const l of lat){pos.push(X(p.x)-Math.sin(p.a)*l,.03,Z(p.y)+Math.cos(p.a)*l);uv.push(l,i/N*per)}
      if(i<N)for(let k=0;k<4;k++){const a=i*5+k,b=a+5;ix.push(a,a+1,b,a+1,b+1,b)}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('normal',new T.Float32BufferAttribute(pos.map((_,i)=>i%3===1?1:0),3));g.setIndex(ix);
    const m=new T.Mesh(g,roadM);m.userData.own=1;m.receiveShadow=true;m.frustumCulled=false;flat.add(m)}
  const solid=(s,x,y,z,ry=0,mat=propM)=>{const m=new T.Mesh(s.geo(),mat);m.userData.own=1;m.position.set(x,y,z);m.rotation.y=ry;m.castShadow=m.receiveShadow=true;props.add(m);return m};
  for(const[x,y,a,b]of t.pond){
    if(t.kind===1){const s=new Sculpt,r=a/10,q=b/10,sc=q/r;s.add(new T.CylinderGeometry(r+1.2,r+1.6,1.5,40),'#3d2090',M(0,.7,0,0,0,0,1,1,sc),{r:.35,b:.3});s.add(new T.TorusGeometry(r+1.2,.18,6,48),'#ff4fa3',M(0,1.5,0,Math.PI/2,0,0,1,sc,1),{...GLOW,e:2.6});
      const st=new T.Shape;for(let i=0;i<10;i++){const R=(i%2?.42:1)*q*.72,k=i*Math.PI/5;st.lineTo(Math.cos(k)*R,Math.sin(k)*R)}s.add(new T.ExtrudeGeometry(st,{depth:.12,bevelEnabled:false}),'#ffd84a',M(0,1.47,0,-Math.PI/2),{...GLOW,e:1.1});
      for(const d of[-1,1]){s.cyl(d*r*.8,5,-q*.5,.18,.18,8,'#8a78e8',{r:.3});s.box(d*r*.55,5.2,-q*.55,r*.5,3.4,.3,d<0?'#ff4fa3':'#2fe0ff',{r:.3,e:1.1,f:.1})}s.cyl(0,9,-q*.5,.18,.18,r*1.6,'#8a78e8',{r:.3},0,0,Math.PI/2);for(let i=-3;i<4;i++)s.ball(i*r*.22,8.6,-q*.5,.35,i%2?'#ff7de0':'#fff6b8',{...GLOW,e:5,q:7});s.cyl(0,2.8,0,.07,.07,2.6,'#fff',{r:.2});s.ball(0,4.2,0,.28,'#ffd84a',GLOW);solid(s,X(x),0,Z(y))}
    else{const g=new T.CircleGeometry(1,56);g.rotateX(-Math.PI/2);const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i),p.getZ(i));const m=new T.Mesh(g,lakeM);m.userData.own=1;m.position.set(X(x),.05,Z(y));m.scale.set(a/10,1,b/10);m.receiveShadow=true;flat.add(m);
      const s=new Sculpt,n=Math.round((a+b)/9);for(let i=0;i<n;i++){const k=i*TAU/n,r=.5+.35*Math.abs(Math.sin(i*5.3));s.blob(Math.cos(k)*(a/10+.5),.12,Math.sin(k)*(b/10+.5),r,i%2?'#4a4378':'#6157a0',{...rock,d:0},.7)}solid(s,X(x),0,Z(y))}}
  { // arche de départ
    const s=new Sculpt,p=S[0];for(const d of[-1,1]){s.box(0,4.4,d*10.4,1.1,8.8,1.1,'#2a1f55',{r:.4,f:.15});s.box(.6,4.4,d*10.4,.12,8,.3,t.n1,{...GLOW,e:2.4});s.box(-.6,4.4,d*10.4,.12,8,.3,t.n2,{...GLOW,e:2.4});s.ball(0,9.4,d*10.4,.7,'#ffd84a',{...GLOW,e:2})}
    s.box(0,8.2,0,1,1.9,20.4,'#1b1140',{r:.4,f:.12});for(let i=0;i<14;i++)for(let j=0;j<2;j++)for(const d of[-1,1])s.box(d*.52,7.8+j*.8,(i-6.5)*1.3,.06,.76,1.24,(i+j)%2?'#ffffff':t.n1,{r:.5,e:(i+j)%2?.35:.9,f:.02,q:1});solid(s,X(p.x),0,Z(p.y),-p.a)}
  if(t.big)[.2,.4,.6,.8].forEach((f,n)=>{const s=new Sculpt,p=S[Math.round(f*N)],c=n%2?t.n2:t.n1,e=n%2?t.n1:t.n2;s.add(new T.TorusGeometry(10.6,.55,8,30,Math.PI),'#2a1f55',M(0,0,0,0,Math.PI/2),{r:.35,b:.3});for(const d of[-1,1])s.add(new T.TorusGeometry(10.6,.16,6,30,Math.PI),d<0?c:e,M(d*.55,0,0,0,Math.PI/2),{...GLOW,e:2.8});solid(s,X(p.x),0,Z(p.y),-p.a)});
  { // décor semé, mêmes emplacements qu'en 2D, puis un anneau lointain plus grand
    let seed=7+t.n.length*31;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,put=[];
    for(let i=0;i<(t.big?9000:1200)&&put.length<(t.big?430:120);i++){const x=380-t.W/2+rnd()*(t.W+840),y=80-t.H/2+rnd()*(t.H+840),r=28+rnd()*20,k=t.deco[Math.floor(rnd()*t.deco.length)];
      if(t.pond.some(p=>((x-p[0])/(p[2]+54))**2+((y-p[1])/(p[3]+54))**2<1)||put.some(q=>Math.hypot(q[0]-x,q[1]-y)<80)||S.some(p=>Math.hypot(p.x-x,p.y-y)<78+r+26))continue;put.push([x,y,r,k,1])}
    const far=t.big?110:64;for(let i=0;i<far;i++){const a=i*TAU/far+rnd()*.08,R=1+rnd()*(t.big?.3:.55);put.push([800+Math.cos(a)*(t.W/2+650)*(t.big?1.2:1)*R,500+Math.sin(a)*(t.H/2+620)*(t.big?1.2:1)*R,40,t.deco[i%2],2+rnd()*2.4])}
    for(let i=0;i<(t.big?90:26);i++){const x=800+(rnd()-.5)*t.W,y=500+(rnd()-.5)*t.H;if(!S.some(p=>Math.hypot(p.x-x,p.y-y)<112)&&!t.pond.some(p=>((x-p[0])/(p[2]+30))**2+((y-p[1])/(p[3]+30))**2<1))put.push([x,y,26,'rock',.7])}
    const by={},cell=t.big?800:700;put.forEach(p=>{const c=p[3]+'|'+Math.floor((p[0]+4000)/cell)+'|'+Math.floor((p[1]+4000)/cell);(by[c]=by[c]||[]).push(p)});
    for(const c in by){const l=by[c],k=c.split('|')[0],m=new T.InstancedMesh(decoGeo(k),propM,l.length);l.forEach(([x,y,r,,z],i)=>{const s=r/36*z,ry=k==='speaker'||k==='spot'?Math.atan2(-(500-y),800-x):rnd()*TAU;m.setMatrixAt(i,M(X(x),hill(X(x),Z(y)),Z(y),0,ry,0,s,s*(.9+rnd()*.25),s))});
      m.castShadow=!['shards','fern','firefly','rock'].includes(k);m.receiveShadow=true;m.computeBoundingSphere();m.userData.hi=m.geometry;m.userData.lo=decoGeo(k,true);m.userData.far=l.some(p=>p[4]>=2);m.userData.sm=['shards','fern','firefly','rock'].includes(k);props.add(m)}}
  // faisceaux propres à chaque circuit
  const BE={1:[['#ff4fa3',0],['#2fe0ff',1],['#ffd84a',2],['#b07bff',3]],2:[['#2fe0ff',0],['#b98cff',1]]}[t.kind]||[];
  for(let i=0;i<4;i++){U.uBC.value[i].set(0,0,0);if(BE[i]){const c=lin(BE[i][0]);U.uBC.value[i].set(c.r,c.g,c.b).multiplyScalar(t.kind===1?1.1:.55)}}
  // ciel et lumière ambiante
  const k=skyBake.uniforms;k.a.value.set(t.g[0]);k.b.value.set(t.n1);k.c.value.set(t.n2);k.seed.value=3+t.kind*11;
  fsQuad.material=skyBake;renderer.setScissorTest(false);renderer.setRenderTarget(skyRT);renderer.render(fsScene,fsCam);
  const old=envRT;envRT=pmrem.fromEquirectangular(skyRT.texture);old?.dispose();renderer.setRenderTarget(null);
  grade(t);applySky()}
const hill=(x,z)=>{const d=Math.max(Math.abs(x)/(HX+18),Math.abs(z)/(HZ+18))-1;if(d<=0)return 0;const e=Math.min(1,d*.9);return e*e*(9+7*Math.sin(x*.043+1)+6*Math.cos(z*.051)+4*Math.sin((x+z)*.09))};
function applySky(){scene.environment=on.sky&&envRT?envRT.texture:null;scene.environmentIntensity=1.15;hemi.intensity=on.sky?.55:1.5;skyM.uniforms.hd.value=on.sky?1:0}

/* ---------- Karts, objets ---------- */
let karts=[],W=null;const pool={};
const geoC={},cg=(k,f)=>geoC[k]||(geoC[k]=f());
const inked=(g,mat=propM,ink=true)=>{const q=new T.Group,m=new T.Mesh(g,mat);m.castShadow=m.receiveShadow=true;q.add(m);if(ink){const h=new T.Mesh(g,inkM);h.layers.set(1);q.add(h)}return q};
const blobM=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(0.,0.,.02,.6*smoothstep(1.,.2,length(v)));}'});
const bubM=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{t:U.uT},vertexShader:'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}',fragmentShader:'varying vec3 n,v;uniform float t;void main(){vec3 N=normalize(n);float f=pow(1.-abs(dot(N,normalize(v))),2.);vec3 c=.5+.5*cos(6.283*(f*1.2+N.y*.4+t*.2+vec3(0.,.33,.67)));gl_FragColor=vec4(c*1.5+vec3(.1,.4,.6),.02+f*.8);}'});
const flameM=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:U.uT},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;uniform float t;void main(){float a=(1.-v.y);a*=a*(.7+.3*sin(v.x*25.+t*60.));gl_FragColor=vec4(mix(vec3(1.,.18,.55),vec3(1.,.85,.4),a)*5.*a,1.);}'});
const softG=new T.PlaneGeometry(9,6);softG.rotateX(-Math.PI/2);
function setWorld(w){
  W=w;buildTrack(w.t);drop(actors);karts=[];for(const k in pool)delete pool[k];
  w.k.forEach((k,i)=>{const g=new T.Group,b=new T.Group,mk={g,b};g.add(b);
    b.add(inked(cg('b'+k.col,()=>kartBody(k.col)),metalM));mk.p=inked(cg('p'+k.ch.e,()=>pilot(k.ch.e)));mk.p.position.set(-.35,3.35,0);b.add(mk.p);
    mk.w=[[2.35,1.75],[2.35,-1.75],[-2.2,1.8],[-2.2,-1.8]].map(([x,z],j)=>{const h=new T.Group,q=inked(cg('w'+k.col,()=>wheelG(k.col)),propM,false);h.position.set(x,.78,z);h.scale.setScalar(j<2?.92:1.08);h.add(q);g.add(h);return{h,q}});
    mk.f=[-1,1].map(d=>{const f=new T.Mesh(cg('fl',()=>{const c=new T.ConeGeometry(.5,3.4,10,1,true);c.rotateZ(Math.PI/2);c.translate(-1.7,0,0);return c}),flameM);f.position.set(-3.5,1.05,d*.55);f.layers.set(1);b.add(f);return f});
    mk.bub=new T.Mesh(cg('bub',()=>new T.SphereGeometry(4.6,24,16)),bubM);mk.bub.position.y=2;mk.bub.layers.set(1);g.add(mk.bub);
    mk.s=new T.Mesh(softG,blobM);mk.s.position.y=.07;mk.s.layers.set(1);g.add(mk.s);
    mk.k=k;mk.px=X(k.x);mk.pz=Z(k.y);mk.d=V3();mk.lx=mk.px;mk.lz=mk.pz;mk.roll=0;mk.pitch=0;mk.pv=0;mk.ca=k.a;mk.cx=0;mk.spin=0;actors.add(g);karts.push(mk)});
  cams.forEach(c=>c.ready=false);
}
function sync(key,list,make,upd){const p=pool[key]=pool[key]||[];list.forEach((o,i)=>{if(!p[i]){p[i]=make(o,i);actors.add(p[i])}p[i].visible=true;upd(p[i],o,i)});for(let i=list.length;i<p.length;i++)p[i].visible=false}
const crateG=()=>cg('crate',()=>{const s=new Sculpt;s.add(new T.OctahedronGeometry(1.7),'#ffd84a',M(0,0,0),{r:.12,s:1,e:.7,b:.1});s.torus(0,0,0,1.75,.12,'#ff4fa3',{...GLOW,q:24},Math.PI/2);return s.geo()}),
 gooG=()=>cg('goo',()=>{const s=new Sculpt;[[0,0,2.2],[-1.8,.6,1.3],[1.8,.8,1.4],[1,-1.5,1.2],[-1.2,-1.3,1.1]].forEach(([x,z,r])=>s.ball(x,0,z,r,'#52e07a',{r:.08,s:1.4,b:.2,e:.1,q:14},1,.28,1));return s.geo()}),
 arrowG=()=>cg('arrow',()=>{const s=new Sculpt;s.cyl(0,0,0,.18,.18,4.4,'#fff',GLOW,0,0,Math.PI/2);s.cone(2.8,0,0,.8,1.8,'#ff4fa3',{...GLOW,e:3},0,0,-Math.PI/2);for(let i=0;i<3;i++)s.box(-2,Math.cos(i*TAU/3)*.4,Math.sin(i*TAU/3)*.4,1.3,.7,.1,'#2fe0ff',GLOW,i*TAU/3);return s.geo()});

/* ---------- Particules ---------- */
const PN=900,AMB=260,pt=Array.from({length:PN},()=>({l:0,m:1,x:0,y:0,z:0,vx:0,vy:0,vz:0,s:1,g:0,r:0,gg:0,b:0}));let pi=0;
const pg=new T.BufferGeometry(),pp=new Float32Array((PN+AMB)*3),pc=new Float32Array((PN+AMB)*4),ps=new Float32Array(PN+AMB);
pg.setAttribute('position',new T.BufferAttribute(pp,3).setUsage(T.DynamicDrawUsage));pg.setAttribute('c',new T.BufferAttribute(pc,4).setUsage(T.DynamicDrawUsage));pg.setAttribute('s',new T.BufferAttribute(ps,1).setUsage(T.DynamicDrawUsage));
const partM=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,uniforms:{h:{value:800}},vertexShader:'attribute vec4 c;attribute float s;uniform float h;varying vec4 k;void main(){k=c;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=s<=0.?0.:clamp(s*h*projectionMatrix[1][1]/max(-p.z,.1),1.5,h*.16);}',
 fragmentShader:'varying vec4 k;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float a=(1.-r);a*=a;float st=max(0.,1.-abs(q.x*q.y)*22.)*(1.-r);gl_FragColor=vec4(k.rgb*(a+st*.8*step(.99,1.-k.a)),a*k.a);}'});
const parts=new T.Points(pg,partM);parts.frustumCulled=false;parts.layers.set(1);parts.renderOrder=12;scene.add(parts);
const colC=new Map,rgb=h=>{if(!colC.has(h))colC.set(h,lin(h));return colC.get(h)};
// alpha 0 = lumineux (additif), alpha > 0 = fumée
function emit(x,y,z,vx,vy,vz,col,o={}){const p=pt[pi=(pi+1)%PN],c=rgb(col),i=o.i??3;p.l=p.m=o.l??.6;p.x=x;p.y=y;p.z=z;p.vx=vx;p.vy=vy;p.vz=vz;p.s=o.s??.35;p.g=o.g??0;p.gr=o.gr??0;p.r=c.r*i;p.gg=c.g*i;p.b=c.b*i;p.a=o.a??0}
const R=(a=1)=>(Math.random()-.5)*2*a,RAIN=['#ff5fb8','#ffd84a','#4fe6ff','#b98cff'];
let calm=false;
function particles(dt){
  parts.visible=on.part;if(!on.part)return;const t=U.uT.value;
  for(const m of karts){const k=m.k,c=Math.cos(k.a),s=Math.sin(k.a),v=k.v*.1,bx=m.px-c*3.3,bz=m.pz-s*3.3,go=n=>Math.random()<dt*n;
    if(k.boost)for(let i=0;i<3;i++)if(go(60))emit(bx+R(.4),1+R(.2),bz+R(.4),-c*9+R(3),R(1.5)+1,-s*9+R(3),RAIN[Math.floor(Math.random()*3)],{l:.45,s:.5,i:5});
    if(Math.abs(k.lat)>80&&v>6)for(let i=0;i<2;i++)if(go(45))emit(bx+R(1.6),.4,bz+R(1.6),R(2),2.5+R(1),R(2),track.g[1],{l:.8,s:1.1,gr:1.8,i:1.1,a:.5,g:-3});
    if(Math.abs(k.st)>.75&&v>14&&go(55)){const d=k.st>0?-1:1;emit(m.px-c*2.2+s*1.9*d,.3,m.pz-s*2.2-c*1.9*d,-c*5+R(3),3+R(2),-s*5+R(3),k.col,{l:.4,s:.22,g:-14,i:7})}
    if(v>11&&k.spin<=0&&go(16)){const h=k.ch.tr;emit(bx+R(1),1.6+R(.7),bz+R(1),R(1),1.2,R(1),h==='rain'?RAIN[Math.floor(Math.random()*4)]:h==='smoke'?'#ff8a4a':h==='gold'?'#ffb52e':h==='leaf'?'#8ff0d2':k.col,{l:.9,s:.34,i:3})}
    if(k.spin>0&&go(50))emit(m.px+Math.cos(t*14)*2.2,5.2,m.pz+Math.sin(t*14)*2.2,0,1,0,'#ffd84a',{l:.35,s:.55,i:4})}
  for(let i=0;i<PN;i++){const p=pt[i],o=i*3,q=i*4;if(p.l<=0){ps[i]=0;continue}p.l-=dt;p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;if(p.y<.1&&p.g<0){p.y=.1;p.vy*=-.4}
    const u=clamp(p.l/p.m,0,1);pp[o]=p.x;pp[o+1]=p.y;pp[o+2]=p.z;pc[q]=p.r*u;pc[q+1]=p.gg*u;pc[q+2]=p.b*u;pc[q+3]=p.a*u;ps[i]=p.s*(1+(1-u)*p.gr)}
  // ambiance : lucioles, confettis ou poussière de cristal
  const kd=track.kind,cl=[['#ffe97a','#8dffd8','#ff9be8'],['#ff4fa3','#2fe0ff','#ffd84a'],['#bfefff','#d9b8ff','#ffffff']][kd].map(rgb);
  for(let i=0;i<AMB;i++){const j=PN+i,o=j*3,q=j*4,a=i*12.9898,f=n=>{const v=Math.sin(a*n)*43758.5453;return v-Math.floor(v)},sp=.4+f(3),c=cl[i%3];let x=(f(1)-.5)*180,z=(f(2)-.5)*120;if(track.big&&karts.length){const m=karts[i%Math.min(2,karts.length)],w=(v,o)=>o+((v-o)%130+195)%130-65;x=w(f(1)*130,m.px);z=w(f(2)*130,m.pz)}
    pp[o]=x+Math.sin(t*sp*.7+a)*3;pp[o+2]=z+Math.cos(t*sp*.6+a)*3;const H=kd===1?16:kd===2?14:5;pp[o+1]=kd?H-((t*sp*1.4+f(4)*H)%H):.8+f(4)*H+Math.sin(t*sp+a);
    const b=(kd===1?1.6:3.5)*(.35+.65*Math.max(0,Math.sin(t*sp*2.4+a)));pc[q]=c.r*b;pc[q+1]=c.g*b;pc[q+2]=c.b*b;pc[q+3]=0;ps[j]=kd===1?.22:.2}
  for(const k in pg.attributes)pg.attributes[k].needsUpdate=true}
function burst(e,k){const m=karts.find(q=>q.k===k);if(!m||!on.part)return;const n={box:22,hunt:30,spin:26,pop:24,fin:90,turbo:26}[e]||0,c={box:['#ffd84a','#fff3b8'],hunt:RAIN,spin:['#ffd84a','#ff6a7f'],pop:['#7fd9ff','#ffffff'],fin:RAIN,turbo:['#ff4fa3','#ffd84a']}[e];
  for(let i=0;i<n;i++){const a=Math.random()*TAU,v=5+Math.random()*9;emit(m.px,2,m.pz,Math.cos(a)*v,4+Math.random()*8,Math.sin(a)*v,c[i%c.length],{l:.6+Math.random()*.6,s:.4,g:-16,i:5})}}

/* ---------- Caméras et cibles d'image ---------- */
const cams=[0,1].map(()=>({c:new T.PerspectiveCamera(58,1,.4,620),ready:false,prev:new T.Matrix4,vp:new T.Matrix4,inv:new T.Matrix4,pos:V3(),tg:V3()}));cams.forEach(c=>c.c.layers.enable(1));
const mirror=new T.PerspectiveCamera;
let rt,ldr,aoRT,vA,vB,reflRT,W0=2,H0=2,scale=1,hdrType=T.UnsignedInt101111Type;
function targets(w,h){W0=w;H0=h;[rt,ldr,aoRT,vA,vB,reflRT].forEach(r=>{r?.depthTexture?.dispose();r?.dispose()});
  const hdr=hdrType===T.HalfFloatType?{type:hdrType}:{type:hdrType,format:T.RGBFormat},half=n=>Math.max(1,n>>1),q=n=>Math.max(1,n>>2);
  rt=new T.WebGLRenderTarget(w,h,{...hdr,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)});ldr=new T.WebGLRenderTarget(w,h,{depthBuffer:false});
  aoRT=new T.WebGLRenderTarget(half(w),half(h),{depthBuffer:false});vA=new T.WebGLRenderTarget(q(w),q(h),{...hdr,depthBuffer:false});vB=vA.clone();
  reflRT=new T.WebGLRenderTarget(512,512,{...hdr,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});U.uRefl.value=reflRT.texture}
{ // le format compact n'est pas garanti partout : on vérifie, sinon demi-flottant
  const gl=renderer.getContext(),t=new T.WebGLRenderTarget(4,4,{type:hdrType,format:T.RGBFormat});try{renderer.setRenderTarget(t);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)hdrType=T.HalfFloatType}catch{hdrType=T.HalfFloatType}renderer.setRenderTarget(null);t.dispose()}

/* ---------- Passes d'image ---------- */
const PU={tD:{value:null},tC:{value:null},tA:{value:null},tV:{value:null},rect:{value:new T.Vector4(0,0,1,1)},px:{value:new T.Vector2},iVP:{value:new T.Matrix4},pVP:{value:new T.Matrix4},iP:{value:new T.Matrix4},cam:{value:V3()},ps:{value:1},shut:{value:1},t:U.uT,
  kP:U.uKP,kD:U.uKD,kC:U.uKC,bP:U.uBP,bD:U.uBD,bC:U.uBC,kV:{value:vec3s(4)},sh:{value:null},shM:{value:new T.Matrix4},moon:U.uMoon,moonC:U.uMoonC,amt:{value:1},dir:{value:new T.Vector2},g1:{value:lin('#000')},g2:{value:lin('#000')},sat:{value:1.1},expo:{value:1}};
const COMMON=`varying vec2 vUv;uniform vec4 rect;uniform vec2 px;
vec2 Rr(vec2 u){return rect.xy+clamp(u,vec2(.0015),vec2(.9985))*rect.zw;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
const aoM=pass(COMMON+`uniform sampler2D tD;uniform mat4 iP;uniform float ps;
vec3 vp(vec2 u){vec2 t=(floor(Rr(u)*px)+.5)/px;u=(t-rect.xy)/rect.zw;vec4 p=iP*vec4(u*2.-1.,texture2D(tD,t).r*2.-1.,1.);return p.xyz/p.w;}
void main(){float z=texture2D(tD,Rr(vUv)).r;if(z>.99999){gl_FragColor=vec4(1.);return;}vec3 p=vp(vUv),n=normalize(cross(dFdx(p),dFdy(p)));
 float r=clamp(1.9*ps/-p.z,.004,.12),a0=ign(gl_FragCoord.xy)*6.283,o=0.;float asp=rect.w*px.x/(rect.z*px.y);
 for(int i=0;i<10;i++){float f=(float(i)+.5)/10.,a=a0+f*15.7;vec2 d=vec2(cos(a)*asp,sin(a))*r*f;vec3 v=vp(vUv+d)-p;float l=dot(v,v);o+=max(0.,dot(v,n)-.02-.0012*-p.z)/(l+.12)*smoothstep(9.,1.,l);}
 float ao=clamp(1.-o*.30,0.,1.);gl_FragColor=vec4(vec3(mix(1.,ao*ao,smoothstep(330.,120.,-p.z))),1.);}`,PU);
const volM=pass(`precision highp sampler2DShadow;
`+COMMON+`uniform sampler2D tD,tC;uniform mat4 iVP,shM;uniform vec3 cam,moon,moonC;uniform vec4 kP[4],bP[4];uniform vec3 kD[4],kC[4],bD[4],bC[4];uniform float amt;
#ifdef SHD
uniform sampler2DShadow sh;
#endif
void main(){vec2 u=Rr(vUv);vec3 br=vec3(0.);vec2 o=1.5/px;
 for(int i=0;i<4;i++){vec3 c=min(texture2D(tC,Rr(vUv+vec2(i%2==0?-1.:1.,i<2?-1.:1.)*o/rect.zw)).rgb,vec3(12.));float l=max(c.r,max(c.g,c.b));br+=c*smoothstep(.8,2.2,l)*.25;}
 vec3 col=br*.34;
 #ifdef VOL
 vec4 q=iVP*vec4(vUv*2.-1.,texture2D(tD,u).r*2.-1.,1.);vec3 d=q.xyz/q.w-cam;float L=length(d);d/=L;L=min(L,cam.y>40.?260.:115.);float t0=(cam.y>20.&&d.y<0.)?(cam.y-20.)/-d.y:0.;
 if(L>t0){float st=(L-t0)/16.,j=ign(gl_FragCoord.xy);float mu=dot(d,moon),ph=.10+.85*pow(max(mu,0.),6.);vec3 acc=vec3(0.);
 for(int i=0;i<16;i++){vec3 p=cam+d*(t0+st*(float(i)+j));float den=exp(-max(p.y,0.)*.085);float s=1.;
  #ifdef SHD
  vec3 c=(shM*vec4(p,1.)).xyz;if(all(greaterThan(c.xy,vec2(0.)))&&all(lessThan(c.xy,vec2(1.))))s=texture(sh,vec3(c.xy,c.z-.002));
  #endif
  acc+=moonC*s*den*ph*.0036;
  for(int k=0;k<4;k++){vec3 v=p-kP[k].xyz;float l=length(v)+.01;float c1=smoothstep(.90,.995,dot(v/l,kD[k]));acc+=kC[k]*kP[k].w*c1*smoothstep(38.,0.,l)/(1.+l*.22)*.055;}
  for(int k=0;k<4;k++){vec3 v=p-bP[k].xyz;float l=length(v)+.01;acc+=bC[k]*smoothstep(bP[k].w,1.,dot(v/l,bD[k]))*.006;}
 }col+=acc*st*amt;}
 #endif
 gl_FragColor=vec4(col,1.);}`,PU);
const blurM=pass(COMMON+`uniform sampler2D tV;uniform vec2 dir;void main(){vec3 c=texture2D(tV,Rr(vUv)).rgb*.204;for(int i=1;i<5;i++){float f=float(i),w=i==1?.18:i==2?.123:i==3?.066:.029;vec2 d=dir*(f*1.45);c+=(texture2D(tV,Rr(vUv+d)).rgb+texture2D(tV,Rr(vUv-d)).rgb)*w;}gl_FragColor=vec4(c,1.);}`,PU);
const compM=pass(COMMON+`uniform sampler2D tC,tD,tA,tV;uniform mat4 iVP,pVP;uniform vec3 cam,g1,g2;uniform vec4 kP[4];uniform vec3 kV[4];uniform float shut,sat,expo,t;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 u=Rr(vUv);vec3 c=texture2D(tC,u).rgb;
 #ifdef BLUR
 {float z=texture2D(tD,u).r;vec4 q=iVP*vec4(vUv*2.-1.,z*2.-1.,1.);vec3 w=q.xyz/q.w,p=w;
  for(int i=0;i<4;i++){vec3 d=w-(kP[i].xyz-vec3(0.,1.,0.));if(w.y>.25&&dot(d.xz,d.xz)<20.&&w.y<7.){p=w-kV[i];break;}}
  vec4 o=pVP*vec4(p,1.);vec2 v=(vUv-(o.xy/o.w*.5+.5))*shut;float l=length(v);v*=min(1.,.055/max(l,1e-5));
  if(l>.0008){float j=ign(gl_FragCoord.xy+t)-.5;vec3 s=c;for(int i=0;i<8;i++)s+=min(texture2D(tC,Rr(vUv+v*((float(i)+.5+j)/8.-.5))).rgb,vec3(9.));c=s/9.;}}
 #endif
 #ifdef AO
 {vec2 h=1./(px*.5)/rect.zw;float a=0.;for(int i=0;i<9;i++)a+=texture2D(tA,Rr(vUv+vec2(float(i%3)-1.,float(i/3)-1.)*1.33*h)).r;a/=9.;c*=mix(vec3(a),vec3(1.),clamp(c*.35,0.,1.));}
 #endif
 c+=texture2D(tV,u).rgb;c*=expo;
 #ifdef GRADE
  c=aces(c*1.12);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);
  c+=g1*(1.-smoothstep(0.,.45,l))*.55;c*=mix(vec3(1.),g2,smoothstep(.35,1.,l)*.5);c=mix(c,c*c*(3.-2.*c),.35);
  vec2 q=vUv-.5;c*=1.-dot(q,q)*.75;
 #else
  c=c/(1.+max(0.,max(c.r,max(c.g,c.b))-1.)*.9);
 #endif
 c=max(c,0.);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));c+=(ign(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114)));}`,PU);
const fxaaM=pass(COMMON+`uniform sampler2D tC;void main(){vec2 u=vUv,p=1./px/rect.zw;vec4 M=texture2D(tC,Rr(u));
 float a=texture2D(tC,Rr(u+vec2(-1.,-1.)*p)).a,b=texture2D(tC,Rr(u+vec2(1.,-1.)*p)).a,c=texture2D(tC,Rr(u+vec2(-1.,1.)*p)).a,d=texture2D(tC,Rr(u+vec2(1.,1.)*p)).a;
 float mn=min(M.a,min(min(a,b),min(c,d))),mx=max(M.a,max(max(a,b),max(c,d)));if(mx-mn<max(.04,mx*.1)){gl_FragColor=vec4(M.rgb,1.);return;}
 vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float r=max((a+b+c+d)*.03125,.0078),k=1./(min(abs(g.x),abs(g.y))+r);g=clamp(g*k,-8.,8.)*p;
 vec3 A=.5*(texture2D(tC,Rr(u+g*(1./3.-.5))).rgb+texture2D(tC,Rr(u+g*(2./3.-.5))).rgb),B=A*.5+.25*(texture2D(tC,Rr(u-g*.5)).rgb+texture2D(tC,Rr(u+g*.5)).rgb);
 float lb=dot(B,vec3(.299,.587,.114));gl_FragColor=vec4(lb<mn||lb>mx?A:B,1.);}`,PU);
function grade(t){const g=[{a:'#0d1440',b:'#ffe9f4',s:1.12},{a:'#2a0838',b:'#fff0c8',s:1.16},{a:'#06254a',b:'#e6f4ff',s:1.08}][t.kind];PU.g1.value.set(g.a);PU.g2.value.set(g.b);PU.sat.value=g.s}
function apply(){
  const d=(m,k,v)=>{if(!!v===(k in m.defines))return;if(v)m.defines[k]='';else delete m.defines[k];m.needsUpdate=true};
  for(const m of mats)d(m,'FX_NOISE',on.noise),d(m,'FX_NORMAL',on.normal),d(m,'FX_ROUGH',on.rough),d(m,'FX_REFL',on.refl),d(m,'FX_SSS',on.sss);
  d(volM,'VOL',on.vol);d(volM,'SHD',on.shadow);d(compM,'BLUR',on.blur);d(compM,'AO',on.ao);d(compM,'GRADE',on.grade);moon.castShadow=on.shadow;applySky()}

function draw(mat,target,r){fsQuad.material=mat;if(target){const w=target.width,h=target.height;target.viewport.set(Math.round(r[0]*w),Math.round(r[1]*h),Math.max(1,Math.round(r[2]*w)),Math.max(1,Math.round(r[3]*h)));target.scissor.copy(target.viewport);target.scissorTest=true}renderer.setRenderTarget(target);renderer.autoClear=false;renderer.render(fsScene,fsCam);renderer.autoClear=true}
const vM4=new T.Matrix4,plane=new T.Plane,q4=new T.Vector4,nrm=V3(0,1,0),BIAS=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
function reflect(c){
  const f=V3();c.getWorldDirection(f);const p=c.position,tg=p.clone().add(f);
  mirror.position.set(p.x,-p.y,p.z);const up=V3(0,1,0).applyQuaternion(c.quaternion);mirror.up.set(up.x,-up.y,up.z);mirror.lookAt(tg.x,-tg.y,tg.z);mirror.near=c.near;mirror.far=c.far;mirror.updateMatrixWorld();mirror.projectionMatrix.copy(c.projectionMatrix);
  U.uReflM.value.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
  plane.setFromNormalAndCoplanarPoint(nrm,V3(0,.02,0)).applyMatrix4(mirror.matrixWorldInverse);const cl=new T.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant),e=mirror.projectionMatrix.elements;
  q4.set((Math.sign(cl.x)+e[8])/e[0],(Math.sign(cl.y)+e[9])/e[5],-1,(1+e[10])/e[14]);cl.multiplyScalar(2/cl.dot(q4));e[2]=cl.x;e[6]=cl.y;e[10]=cl.z+1;e[14]=cl.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  flat.visible=false; // les reflets n'affichent ni le sol ni les contours, et tout le décor en version légère
  const keep=[];for(const o of props.children)if(o.userData.lo){keep.push([o,o.geometry]);o.geometry=o.userData.lo}
  renderer.setRenderTarget(reflRT);renderer.render(scene,mirror);flat.visible=true;for(const[o,g]of keep)o.geometry=g}

/* ---------- Boucle ---------- */
const api={on,ok:true,fps:60,get scale(){return scale},info:renderer.info};
let ema=1/60,tick=0,cool=0,last=0;
api.resize=(w,h,d)=>{renderer.setPixelRatio(1);const W1=Math.max(2,Math.round(w*d)),H1=Math.max(2,Math.round(h*d));renderer.setSize(W1,H1,false);targets(W1,H1);cams.forEach(c=>c.ready=false)};
api.set=f=>{Object.assign(on,f);apply()};
api.world=setWorld;api.burst=burst;api.setScale=s=>{scale=s;api.lock=true};
api.adapt=raw=>{ // ajuste la finesse de l'image pour tenir la cadence
  if(raw>.25)return;ema+=(raw-ema)*.06;api.fps=1/ema;tick+=raw;cool-=raw;if(api.lock||tick<1.3)return;tick=0;
  if(ema>1/42&&scale>.5){scale=Math.max(.5,scale-(ema>1/30?.15:.08));cool=14}else if(ema<1/55&&scale<1&&cool<0){scale=Math.min(1,scale+.06);cool=4}};
api.slow=()=>scale<=.5&&ema>1/27;
/* mode : 'chase' (un écran par joueuse), 'top' (vue de dessus partagée), 'menu' (caméra qui tourne) */
api.render=(dt,mode,stack)=>{
  if(!W)return;const T0=U.uT.value+=dt,sdt=Math.max(dt,1/240);
  karts.forEach((m,i)=>{const k=m.k;m.px=X(k.x);m.pz=Z(k.y);m.d.set(m.px-m.lx,0,m.pz-m.lz);if(m.d.length()>8)m.d.set(0,0,0);m.lx=m.px;m.lz=m.pz;
    const v=k.v*.1,e=Math.min(1,dt*9);m.roll+=(k.st*Math.min(1,v/16)-m.roll)*e;m.pitch+=(clamp((v-m.pv)/sdt*.004,-.09,.12)-m.pitch)*e*.6;m.pv=v;m.spin=k.spin>0?(1-k.spin)*TAU*2:0;
    m.g.position.set(m.px,0,m.pz);m.g.rotation.y=-(k.a+m.spin+m.roll*.16);const big=mode==='chase'?1:1.12;m.g.scale.setScalar(big);
    m.b.position.y=.06*Math.sin(T0*31+i)*Math.min(1,v/12)+(k.spin>0?Math.sin((1-k.spin)*Math.PI)*1.1:0);m.b.rotation.set(-m.roll*.09,0,m.pitch);m.p.rotation.set(m.roll*.16,-m.roll*.35,-m.pitch*.6);
    m.w.forEach((w,j)=>{if(j<2)w.h.rotation.y=-k.st*.42;w.q.rotation.z-=v*dt/.78});m.f.forEach(f=>{f.visible=!!k.boost;f.scale.set(.8+.4*Math.random(),1,1)});m.bub.visible=k.bub>0;m.s.visible=!on.shadow;
    const c=Math.cos(k.a+m.spin),s=Math.sin(k.a+m.spin),C=rgb(k.col);U.uKP.value[i].set(m.px+c*3.4,1.15,m.pz+s*3.4,1);U.uKD.value[i].set(c,-.10,s).normalize();U.uKC.value[i].set(.55+C.r*.75,.5+C.g*.75,.45+C.b*.75).multiplyScalar(k.boost?1.7:1);PU.kV.value[i].copy(m.d)});
  for(let i=karts.length;i<4;i++)U.uKP.value[i].set(0,-99,0,0);
  for(let i=0;i<4;i++){const kd=track.kind,a=T0*.35+i*1.7,b=U.uBP.value[i],d=U.uBD.value[i];if(kd===1){const p=track.pond[i%(track.big?4:2)];b.set(X(p[0])+(i-1.5)*4,10,Z(p[1]),.985);d.set(Math.cos(a)*.8,-.16+.22*Math.sin(a*1.3),Math.sin(a)*.8).normalize()}else if(kd===2){const p=track.pond[i%2];b.set(X(p[0]),-60,Z(p[1]),.9955);d.set(0,1,0)}else b.set(0,-99,0,.999)}
  for(const o of pool.box||[])o.userData.near=false;sync('box',W.box.filter(b=>!b.off),()=>inked(crateG()),(o,b)=>{o.position.set(X(b.x),2.4+Math.sin(T0*2.4+b.x)*.3,Z(b.y));o.rotation.y=T0*1.8+b.y});
  sync('goo',W.goo,()=>{const m=new T.Mesh(gooG(),propM);m.receiveShadow=true;return m},(o,g)=>{o.position.set(X(g.x),.1,Z(g.y));o.scale.setScalar(Math.min(1,.2+g.t*4)*.95)});
  sync('ball',W.ball,()=>inked(arrowG(),propM,false),(o,b)=>{const p=W.t.at(Math.floor(b.i));o.position.set(X(b.x),1.9,Z(b.y));o.rotation.set(T0*9,-p.a,0,'YXZ');if(on.part)emit(X(b.x),1.9,Z(b.y),R(1),R(1),R(1),'#ff4fa3',{l:.4,s:.5,i:4})});
  W.mon.forEach((m,i)=>{const key='mon'+i;sync(key,m.off?[]:[m],()=>inked(cg('m'+m.c,()=>monster(m.c))),o=>{const j=Math.abs(Math.sin(m.ph*4));o.position.set(X(m.x),j*1.1,Z(m.y));o.scale.set(1.05-j*.08,.94+j*.14,1.05-j*.08);let b=1e9,a=0;for(const k of karts){const d=(k.px-o.position.x)**2+(k.pz-o.position.z)**2;if(d<b){b=d;a=Math.atan2(-(k.pz-o.position.z),k.px-o.position.x)}}o.rotation.y=a})});
  particles(dt);

  const big=!!track.big,n=mode==='chase'||(mode==='top'&&big)?2:1;renderer.info.reset();renderer.shadowMap.needsUpdate=on.shadow;
  const wS=Math.round(W0*scale),hS=Math.round(H0*scale);
  for(let v=0;v<n;v++){
    const C=cams[v],c=C.c;let r=[0,0,wS,hS],out=[0,0,W0,H0];
    if(n===2){if(stack){const h=hS>>1,H=H0>>1;r=[0,v?0:hS-h,wS,h];out=[0,v?0:H0-H,W0,H]}else{const w=wS>>1,Wd=W0>>1;r=[v?wS-w:0,0,w,hS];out=[v?W0-Wd:0,0,Wd,H0]}}
    c.aspect=r[2]/r[3];
    if(mode==='chase'){const m=karts[v],k=m.k;if(!C.ready){m.ca=k.a;C.fov=0}
      let da=(k.a-m.ca+Math.PI)%TAU;da=(da<0?da+TAU:da)-Math.PI;m.ca+=da*Math.min(1,dt*5.5);const co=Math.cos(m.ca),si=Math.sin(m.ca),v1=clamp(k.v/300,0,1.5);
      C.fov+=((k.boost?1:0)-C.fov)*Math.min(1,dt*4);const tall=c.aspect<1,back=(tall?12.5:11)+v1*1.5+C.fov*1.4;
      c.fov=(tall?60:46)+v1*5+C.fov*9;c.position.set(m.px-co*back,6.6+(k.boost&&!calm?R(.05):0),m.pz-si*back);c.lookAt(m.px+co*9,tall?.4:1.6,m.pz+si*9);U.uFogK.value=.0062}
    else if(mode==='top'&&big){const m=karts[v],e=C.ready?Math.min(1,dt*3):1,k=m.k;C.ax=(C.ax||0)*(1-e)+Math.cos(k.a)*k.v*.03*e;C.az=(C.az||0)*(1-e)+Math.sin(k.a)*k.v*.03*e;const x=m.px+C.ax,z=m.pz+C.az+4;c.fov=c.aspect<1?46:34;c.position.set(x,76,z+44);c.lookAt(x,0,z);U.uFogK.value=.0008}
    else if(mode==='top'){c.fov=26;const el=1.02,co=Math.cos(el),si=Math.sin(el);let d=60;const f=V3();c.updateProjectionMatrix();
      const test=D=>{c.position.set(0,si*D,co*D+1.5);c.lookAt(0,0,1.5);c.updateMatrixWorld();return[[-81,-46],[81,-46],[-81,49],[81,49]].every(([x,z])=>{f.set(x,0,z).project(c);return Math.abs(f.x)<1&&Math.abs(f.y)<1})};while(d<900&&!test(d))d*=1.03;U.uFogK.value=.0006;c.far=1200}
    else if(big){const a=T0*.13,m=karts[0];c.fov=44;c.position.set(m.px+Math.cos(a)*27,12+3*Math.sin(a*1.7),m.pz+Math.sin(a)*27);c.lookAt(m.px,1.5,m.pz);U.uFogK.value=.005}
    else{const a=T0*.11;c.fov=38;c.position.set(Math.cos(a)*74,30,Math.sin(a)*62);c.lookAt(0,-4,0);U.uFogK.value=.0028}
    if(mode!=='top'||big)c.far=620;c.updateProjectionMatrix();c.updateMatrixWorld();
    C.vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);C.inv.copy(C.vp).invert();if(!C.ready){C.prev.copy(C.vp);C.ready=true}
    if(big){const m=karts[mode==='menu'?0:v],f=mode==='chase'?26:0,L=U.uMoon.value,ca=m.ca;
      if(on.shadow){const rt1=V3(0,1,0).cross(L).normalize(),up1=L.clone().cross(rt1),q=132/moon.shadow.mapSize.x,t1=V3(m.px+(f?Math.cos(ca)*f:0),0,m.pz+(f?Math.sin(ca)*f:0)),a=Math.round(t1.dot(rt1)/q)*q,b=Math.round(t1.dot(up1)/q)*q;
        moon.target.position.copy(rt1).multiplyScalar(a).addScaledVector(up1,b).addScaledVector(L,t1.dot(L));moon.position.copy(moon.target.position).addScaledVector(L,150);renderer.shadowMap.needsUpdate=true}
      for(const o of props.children)if(o.isInstancedMesh){const s=o.boundingSphere,d=Math.hypot(s.center.x-c.position.x,s.center.z-c.position.z)-s.radius;o.visible=d<(o.userData.sm?70:o.userData.far?380:200);o.geometry=d<(mode==='top'?90:48)?o.userData.hi:o.userData.lo}}
    scene.updateMatrixWorld();partM.uniforms.h.value=r[3]*.5;
    for(const o of pool.box||[])if(o.visible||o.userData.near){const d=o.position.distanceToSquared(c.position)<64;o.userData.near=d;o.visible=!d}
    if(on.refl)reflect(c);
    rt.viewport.set(...r);rt.scissor.set(...r);rt.scissorTest=true;renderer.setRenderTarget(rt);renderer.render(scene,c);
    const u=[r[0]/W0,r[1]/H0,r[2]/W0,r[3]/H0];
    PU.rect.value.set(...u);PU.px.value.set(W0,H0);PU.tD.value=rt.depthTexture;PU.tC.value=rt.texture;PU.tA.value=aoRT.texture;PU.iVP.value.copy(C.inv);PU.pVP.value.copy(C.prev);PU.iP.value.copy(c.projectionMatrixInverse);PU.cam.value.copy(c.position);PU.ps.value=c.projectionMatrix.elements[5]*.5;PU.shut.value=clamp(.0115/sdt,.2,1.3);PU.amt.value=mode==='top'?.55:1;
    if(on.shadow&&moon.shadow.map){PU.sh.value=moon.shadow.map.depthTexture;PU.shM.value.copy(moon.shadow.matrix)}
    if(on.ao)draw(aoM,aoRT,u);
    draw(volM,vA,u);PU.tV.value=vA.texture;PU.dir.value.set(4/W0/u[2],0);draw(blurM,vB,u);PU.tV.value=vB.texture;PU.dir.value.set(0,4/H0/u[3]);draw(blurM,vA,u);PU.tV.value=vA.texture;
    draw(compM,ldr,u);PU.tC.value=ldr.texture;
    renderer.setRenderTarget(null);renderer.setScissorTest(true);renderer.setViewport(...out);renderer.setScissor(...out);draw(fxaaM,null);renderer.setScissorTest(false);
    C.prev.copy(C.vp)}
};
api.calm=v=>calm=v;api.lod=()=>Object.fromEntries(Object.keys(DECO).map(k=>[k,[decoGeo(k),decoGeo(k,true)].map(g=>g.attributes.position.count/3)]));api.weights=()=>{const o={};scene.traverse(q=>{if(q.geometry&&q.visible){const n=(q.geometry.index?.count||q.geometry.attributes.position.count)/3*(q.count||1),k=q.parent===props?'props':q.parent===flat?'flat':q.material===inkM?'ink':'actors';o[k]=(o[k]||0)+n}});return o};
apply();return api};
