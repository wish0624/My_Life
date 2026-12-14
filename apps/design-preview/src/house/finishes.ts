import * as T from 'three';

// The first set of UVs points to an irradiance atlas. The curved parts use
// baked vertex lighting instead. Neither representation locks the viewpoint.
const vertex = /* glsl */ `
  attribute vec4 _bake;
  varying vec3 vBase, vP, vN, vLocal;
  varying vec4 vBake;
  varying vec2 vUv;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vP = world.xyz;
    vLocal = position;
    vN = mat3(modelMatrix) * normal;
    vUv = uv;
    vBase = color.rgb;
    vBake = _bake;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D lightField, detail, lake;
  uniform float dusk, glass, overview, opened;
  varying vec3 vBase, vP, vN, vLocal;
  varying vec4 vBake;
  varying vec2 vUv;
  const float PI = 3.14159265;
  float hash(vec2 v) {
    vec3 p = fract(v.xyx * .1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  vec3 sky(vec3 d, vec3 pos) {
    // The lake is on a distant cylinder, outside the actual window reveals.
    vec3 r = normalize(d + (pos - vec3(4.3,1.55,3.3)) * .024);
    vec2 uv = vec2(atan(r.x, -r.z) * .52 + .49, .48 - asin(clamp(r.y, -.99,.99)) * .915);
    uv.x = 1. - abs(mod(uv.x, 2.) - 1.);
    // Avoid stretching the last scanline beneath high-angle window views.
    float edge=smoothstep(.93,1.12,uv.y);
    vec3 photo = mix(texture2D(lake, uv).rgb,vec3(.73,.78,.62),edge);
    vec3 day = pow(photo,vec3(1.62)) * 1.21 + .103;
    vec3 evening = pow(photo,vec3(3.6)) * vec3(.15,.26,.51) + vec3(.011,.018,.047);
    evening += pow(max(0.,1.-abs(uv.y-.46)*4.),2.)*vec3(.27,.086,.008);
    return mix(day,evening,dusk);
  }
  // GGX/Smith for the window and practical-light highlights.
  float ggx(vec3 n,vec3 v,vec3 l,float rough) {
    float nv = max(.02,dot(n,v)), nl=max(.001,dot(n,l));
    float nh=max(.0,dot(n,normalize(v+l)));
    float a=rough*rough, a2=a*a;
    float d=nh*nh*(a2-1.)+1.;
    float k=(rough+1.)*(rough+1.)*.125;
    return a2*nl/(4.*PI*d*d*(nv*(1.-k)+k)*(nl*(1.-k)+k)+.00001);
  }
  vec3 film(vec3 c) {
    // A gentle shoulder keeps linen, sun pools and brass from clipping together.
    c=max(vec3(.0),c);
    return c*(1.+.19*c)/(1.+.90*c);
  }
  void main() {
    int m=int(vBake.a*255.+.5);
    vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
    vec3 v=normalize(cameraPosition-vP);
    if(glass>.5) {
      vec3 scenery = sky(-v,vP);
      vec3 mirror = sky(reflect(-v,n),vP);
      vec3 pane=mix(scenery,mirror,.044+.09*dusk);
      vec3 tint=mix(vec3(.87,.93,.98),vec3(.07,.118,.18),dusk);
      pane=mix(pane,tint*(.82+vP.y*.084),overview*.76);
      gl_FragColor=vec4(film(pane*1.44),1.);
      #include <colorspace_fragment>
      return;
    }
    vec3 p=vLocal;
    vec2 q = abs(n.y)>.6 ? p.xz : abs(n.x)>.6 ? p.zy : p.xy;
    vec3 maps=texture2D(detail,q*.92).rgb;
    vec3 albedo=pow(vBase,vec3(2.2));
    float rough=.79, metal=0.;
    if(m==1 || m==7 || m==10 || m==13) {
      vec2 uv=q*vec2(.55,1.18);
      if(m==7) {
        vec2 pl=q/vec2(1.76,.177);
        pl.x+=hash(vec2(.41,floor(pl.y)));
        float board=hash(floor(pl));
        vec2 edge=min(fract(pl),1.-fract(pl))*vec2(1.76,.177);
        float gap=min(edge.x,edge.y);
        float aa=max(.00035,.5*fwidth(gap));
        albedo*= (.79+.29*board)*(1.-.42*(1.-smoothstep(.0,.0012+aa,gap))*.0012/max(.0012,aa));
        uv+=vec2(12.13,7.91)*board;
      } else if(m==10) {
        uv=uv.yx;
        float a=fract(q.x/.021);
        albedo*=.61+.39*smoothstep(.04,.46,a);
      }
      float grain=texture2D(detail,uv).r;
      albedo*=.44+1.10*grain;
      rough=.46-.16*grain;
      n=normalize(n+.024*vec3(grain-.5,.0,maps.g-.5));
      if(m==13){
        vec2 d=fract(q/.048)-.5;
        albedo*=.12+.88*smoothstep(.087,.151,length(d));
      }
    } else if(m==2 || m==8 || m==11) {
      vec3 weights=pow(abs(n),vec3(4.));
      weights/=max(.001,dot(weights,vec3(1.)));
      float weft=dot(vec3(texture2D(detail,p.zy*.97).g,texture2D(detail,p.xz*.97).g,texture2D(detail,p.xy*.97).g),weights);
      albedo*=(.237+1.52*weft)*(.899+.18*maps.b);
      albedo+=.058*pow(1.-abs(dot(v,n)),3.);
      if(m==8) {
        vec2 u=(p.xz-vec2(2.20,4.70));
        float edge=min(1.465-abs(u.x),1.65-abs(u.y));
        if(p.x<4.8 && edge<.112) albedo*=.80+.13*cos(edge*196.);
        albedo*=.918+.082*cos(p.z*106.)+.28*(texture2D(detail,p.xz*.37).g-.5);
      }
    } else if(m==3){
      albedo*=.56+.88*maps.b;
      rough=.35;
    } else if(m==4) {
      rough=.25; metal=.72;
    } else if(m==5) {
      rough=.29;
    } else if(m==9) {
      albedo*=.41+1.12*maps.b;
      rough=.49;
    } else if(m==12) {
      rough=.2; metal=.48;
    } else if(m==15) {
      // Pigment prints on cotton rag. Coordinates are in frame-local metres.
      vec2 u=abs(n.x)>.5 ? vec2((p.z-1.02)/1.08,(p.y-1.56)/1.37):vec2((p.x-7.146)/1.17,(p.y-1.907)/.885);
      float r=length((u-vec2(.091,.055))*vec2(1.,1.16));
      if(abs(u.x)<.422 && abs(u.y)<.411){
        if(r<.253)albedo=vec3(.60,.204,.074);
        if(u.y<.023+.111*sin(4.1*u.x+.19)-.246*abs(u.x+.23))albedo=vec3(.46,.36,.242);
        if(u.y<-.10+.113*cos(7.*u.x+2.3))albedo=vec3(.111,.168,.135);
        if(u.y<-.23+.079*sin(9.*u.x-2.))albedo=vec3(.032,.050,.037);
        albedo*=.83+.32*maps.g;
      }
    } else {
      albedo*=.957+.078*maps.g+.037*(maps.b-.5);
    }
    vec3 b=vUv.x>.00001 ? texture2D(lightField,vUv).rgb : vBake.rgb;
    float ambient=b.r*b.r/.38;
    float sun=b.g;
    float lamp=b.b*b.b/.41;
    vec3 daylight=mix(vec3(.98,.975,.967),vec3(.171,.227,.361),dusk);
    vec3 sunlight=mix(vec3(3.11,2.54,1.77),vec3(.067,.03,.018),dusk);
    vec3 bulb=vec3(1.,.58,.248)*mix(.43,2.82,dusk);
    vec3 light=ambient*daylight+sun*sunlight+lamp*bulb;
    light+=opened * vec3(.61,.42,.23);
    if(m==9) light+=daylight*.34;
    if(m==11)light+=daylight*.63;
    vec3 colorOut=albedo*light;
    if(m==6) {
      float fabric=.91+.1*maps.g+.034*cos(q.x*516.);
      float rim=.62+.58*pow(max(.0,dot(n,v)),.64);
      colorOut=mix(vec3(1.56,1.24,.88),vec3(3.19,1.93,.887),dusk)*fabric*rim;
    }
    if(rough<.72){
      vec3 reflected=reflect(-v,n);
      vec3 fresnel=mix(vec3(.034),albedo,metal);
      fresnel+=(1.-fresnel)*pow(1.-max(.0,dot(v,n)),5.);
      vec3 window=normalize(vec3(-1.,.782,-.535));
      float spec=ggx(n,v,window,rough);
      colorOut+= min(2.,spec)*fresnel*sunlight*(sun+.15)*.57;
      colorOut+=fresnel*lamp*bulb*.27;
      colorOut+=fresnel*(daylight+.1)*(.42*metal+.23)*ambient;
      if(m==12 || m==4){
        colorOut+=sky(reflected,vP)*fresnel*ambient*(m==12?.48:1.24);
      }
    }
    // Slight highlight rolloff and contact contrast in occluded corners.
    vec3 lit=film(colorOut * mix(1.235,1.17,dusk));
    gl_FragColor=vec4(pow(lit,vec3(1.071)),1.);
    #include <colorspace_fragment>
  }
`;

// During software-rendered motion use a compact approximation of the same
// material response. The full GGX pass is restored at rest.
const previewFragment = /* glsl */ `
  uniform sampler2D lightField, detail, lake;
  uniform float dusk, glass, overview, opened;
  varying vec3 vBase, vP, vN, vLocal;
  varying vec4 vBake;
  varying vec2 vUv;
  void main() {
    if(glass>.5) {
      vec3 d=normalize(vP-cameraPosition);
      vec2 uv=vec2(atan(d.x,-d.z)*.52+.49,.48-asin(clamp(d.y,-.99,.99))*.91);
      uv.x=1.-abs(mod(uv.x,2.)-1.);
      vec3 c=mix(texture2D(lake,uv).rgb,vec3(.73,.78,.62),smoothstep(.93,1.12,uv.y));
      gl_FragColor=vec4(mix(mix(.29+.74*c,vec3(.24,.34,.56)*c,dusk),mix(vec3(.91,.93,.94),vec3(.16,.25,.34),dusk),overview*.73),1.);
      return;
    }
    float m=floor(vBake.a*255.+.5);
    vec2 q=abs(vN.y)>.6 ? vLocal.xz : abs(vN.x)>.6 ? vLocal.zy : vLocal.xy;
    vec3 map=texture2D(detail,q).rgb;
    vec3 b=mix(vBake.rgb,texture2D(lightField,vUv).rgb,step(.0001,vUv.x));
    float lum=b.r*b.r*2.63;
    vec3 light=lum*mix(vec3(.98,.97,.94),vec3(.16,.212,.34),dusk)
      + b.g*vec3(3.11,2.54,1.77)*(1.-dusk)
      + b.b*b.b*vec3(1.,.58,.25)*mix(1.05,6.88,dusk)
      + opened * vec3(.61,.42,.23);
    float textureAmount=m==1.||m==7.||m==10. ? .64+.72*map.r : .91+.18*map.g;
    if(m==7.)textureAmount*=.89+.11*smoothstep(.0,.035,fract(q.y/.177));
    if(m==11.)light+=mix(.57,.13,dusk);
    vec3 c=vBase*vBase*light*textureAmount*1.13;
    if(m==6.)c=vec3(1.9,1.28,.75);
    if(m==15.){
      vec2 u=abs(vN.x)>.5?vec2((q.x-1.02)/1.08,(q.y-1.56)/1.37):vec2((q.x-7.146)/1.17,(q.y-1.907)/.885);
      if(abs(u.x)<.422&&abs(u.y)<.411){
        if(length((u-vec2(.09,.055))*vec2(1.,1.16))<.25)c*=vec3(.73,.26,.105);
        if(u.y<-.08+.096*cos(7.*u.x+2.3))c*=vec3(.15,.228,.16);
      }
    }
    gl_FragColor=vec4(sqrt(max(vec3(.0),c*(1.+.19*c)/(1.+.90*c))),1.);
  }`;

export function finishes(lightField: T.Texture, detail: T.Texture, lake: T.Texture) {
  const dusk = { value: 0 },
    overview = { value: 1 };
  const shared = {
    dusk,
    overview,
    lightField: { value: lightField },
    detail: { value: detail },
    lake: { value: lake },
  };
  const make = (glass = false, fast = false) =>
    new T.ShaderMaterial({
      uniforms: { ...shared, glass: { value: +glass }, opened: { value: 0 } },
      vertexShader: vertex,
      fragmentShader: fast ? previewFragment : fragment,
      vertexColors: true,
      side: T.DoubleSide,
    });
  return { dusk, overview, make };
}
