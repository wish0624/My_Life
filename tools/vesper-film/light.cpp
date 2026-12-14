// Offline perspective renderer for the four Blender sets. Run via render.sh.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <vector>
#include <random>
#include <string>

using namespace std;
constexpr int W=1600,H=900,P=W*H,N=400,M=(N+1)*(N/2+1);
constexpr float pi=3.14159265f;
struct V {
    float x,y,z;
    V operator+(V b)const {return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const {return {x-b.x,y-b.y,z-b.z};}
    V operator*(float s)const {return {x*s,y*s,z*s};}
    V operator*(V s)const {return {x*s.x,y*s.y,z*s.z};}
    void operator+=(V b){x+=b.x;y+=b.y;z+=b.z;}
};
inline float sat(float a){return clamp(a,0.f,1.f);}
inline float ease(float a){a=sat(a);return a*a*(3-2*a);}
inline float smooth(float l,float r,float a){return ease((a-l)/(r-l));}
inline float sq(float a){return a*a;}
template<typename T> inline T mix(T a,T b,float t){return a+(b-a)*t;}
inline float fract(float a){return a-floorf(a);}
float grid[256*256];
float noise(float u,float v) {
    int x=int(floorf(u))&255,y=int(floorf(v))&255;
    int x1=(x+1)&255, y1=(y+1)&255;
    float a=ease(fract(u)),b=ease(fract(v));
    return mix(mix(grid[y*256+x],grid[y*256+x1],a),mix(grid[y1*256+x],grid[y1*256+x1],a),b);
}
float mist(float u,float v){
    float a=noise(u,v),b=noise(u*2+v*1.1f,v*2-u),c=noise(u*5,v*6);
    return a*.53f+b*.28f+c*.19f;
}
template<class T> void read(const string &file,T &data){
    if(!ifstream("build/"+file,ios::binary).read((char*)&data,sizeof(data))) {perror(file.c_str());exit(2);}
}
struct Cam { float x,y,z,roll,lens; };
struct Set {
    V points[M],guide[4097],map[1254*627];
    Cam camera[301];
    void load(int i){
        string n=to_string(i);
        read("set"+n+".mesh",points);read("guide"+n+".bin",guide);read("camera"+n+".bin",camera);
        static unsigned char plate[1254*1254*3];
        read(i<2?"dawn.rgb":"sky.rgb",plate);
        for(int p=0;p<1254*627;p++) {
            int k=(p+(i%2)*1254*627)*3;
            V c=V{float(plate[k]),float(plate[k+1]),float(plate[k+2])}*(1.f/255);
            float b=c.x*.28f+c.y*.56f+c.z*.16f;
            c=mix(V{b,b,b},c,i==3?.85f:.94f);
            V shadow={.014f,.036f,.062f};
            if(i==2)shadow={.015f,.025f,.04f};
            V albedo=c*c;
            albedo=albedo*(.83f+.27f*smooth(.13f,.78f,b));
            map[p]=albedo*(i==0?.94f:1.06f)+shadow*(.23f*sq(1-b));
        }
    }
    V tex(float u,float v)const{
        float x=sat(u)*1252+.5f,y=sat(v)*618+4;
        int k=int(y)*1254+int(x);
        return mix(mix(map[k],map[k+1],fract(x)),mix(map[k+1254],map[k+1255],fract(x)),fract(y));
    }
    V path(float u) const {
        float k=clamp((u+1)*2048,0.f,4095.999f);
        return mix(guide[int(k)],guide[int(k)+1],fract(k));
    }
} sets[4];

struct Seed {float x,y,z,w,a,b,c,d;};
constexpr int S=400000;
Seed seeds[S];
float filter[1024],display[65536];
void init(){
    mt19937 engine(127);
    auto rnd=[&](){return (engine()>>8)*(1.f/16777216);};
    for(auto &f:grid)f=rnd();
    for(auto &s:seeds)s={rnd(),rnd(),rnd(),rnd(),rnd(),rnd(),rnd(),rnd()};
    for(int i=0;i<4;i++) sets[i].load(i);
    for(int i=0;i<1024;i++)filter[i]=expf(-i*.0053f);
    for(int i=0;i<65536;i++) {
        float b=i/4096.f;
        float exposed=b<.72f?b:.72f+.28f*(1-expf(-3.57f*(b-.72f)));
        display[i]=sqrtf(exposed)*255;
    }
}

struct Frame {
    V color[P],light[P],proj[M],uv[P];
    float depth[P],edge[P];
    int shot,next;
    bool portrait;
    Cam cam;
    float t,clock,roll,cs,sn,phase;
    // A projected Gaussian footprint. The line integral is sampled along each
    // particle's projected shutter interval, preserving energy through defocus.
    inline void dot(float x,float y,float r,V rgb) {
        if(x<-r||x>=W+r||y<-r||y>=H+r)return;
        int left=max(0,int(x-r)),right=min(W-1,int(x+r));
        int top=max(0,int(y-r)),bottom=min(H-1,int(y+r));
        float f=1023/(r*r);
        for(int j=top;j<=bottom;j++) {
            float dy=sq(j-y)*f;
            for(int i=left;i<=right;i++){
                int k=int(dy+sq(i-x)*f);
                if(k<1024) light[j*W+i]+=rgb*filter[k];
            }
        }
    }
    void streak(float x,float y,float radius,float dx,float dy,V power){
        if(x<-80||x>W+80||y<-80||y>H+80)return;
        int count=clamp(int((abs(dx)+abs(dy))*1.3f/radius),1,30);
        power=power*(1.f/count);
        for(int i=0;i<count;i++){
            float s=(i+.5f)/count-.5f;
            dot(x+s*dx,y+s*dy,radius,power);
        }
    }
    // Camera-space Z is negative in Blender.
    V project(V v) const {
        float dx=v.x-cam.x,dy=v.y-cam.y;
        float z=-v.z-cam.z;
        float scale=W*cam.lens/z;
        return {W*.5f+(cs*dx+sn*dy)*scale,H*.5f+(sn*dx-cs*dy)*scale,z};
    }
    void tri(V a,V b,V c,float x,float y,float sx,float sy){
        int x0=max(0,(int)ceilf(min(a.x,min(b.x,c.x)))),x1=min(W-1,(int)max(a.x,max(b.x,c.x)));
        int y0=max(0,(int)ceilf(min(a.y,min(b.y,c.y)))),y1=min(H-1,(int)max(a.y,max(b.y,c.y)));
        if(x1<x0||y1<y0)return;
        V du=b-a,dv=c-a;
        float det=du.x*dv.y-du.y*dv.x;
        if(abs(det)<1e-7f)return;
        float r=1/det;
        for(int j=y0;j<=y1;j++)for(int i=x0;i<=x1;i++){
            float u=((i-a.x)*dv.y-(j-a.y)*dv.x)*r;
            float v=((j-a.y)*du.x-(i-a.x)*du.y)*r;
            if(u<-.0001f||v<-.0001f||u+v>1.0001f)continue;
            float d=a.z+u*du.z+v*dv.z;
            int k=j*W+i;
            if(d<depth[k]){uv[k]={x+u*sx,y+v*sy,0};depth[k]=d;}
        }
    }
    void mesh(){
        fill_n(depth,P,1000.f);
        for(int i=0;i<M;i++)proj[i]=project(sets[shot].points[i]);
        for(int j=0;j<N/2;j++)for(int i=0;i<N;i++){
            int k=j*(N+1)+i;
            tri(proj[k],proj[k+1],proj[k+N+1],float(i)/N,float(j)*2/N,1.f/N,2.f/N);
            tri(proj[k+N+2],proj[k+N+1],proj[k+1],float(i+1)/N,float(j+1)*2/N,-1.f/N,-2.f/N);
        }
    }
    // Local weather: shafts through fog, wind lifting spray, luminous auroral curtains.
    V weather(V base,float u,float v) const {
        float q=clock;
        switch(shot){
        case 0:{
            float sun=sq(u-.813f)+sq((v-.38f)*.5f);
            float cloud=smooth(.55f,.78f,v)*smooth(.39f,.61f,u);
            float haze=cloud*(mist(u*6+q*.093f,v*9)*.3f-.12f);
            return base*(1+haze)+V{1,.55f,.24f}*(.00095f/(sun+.0019f)) + V{.99f,.76f,.56f}*(.12f*haze);
        }
        case 1:{
            float ray=u-.47f*v;
            float spray=expf(-65*sq(u-.79f)-80*sq(v-.77f));
            float cloud=mist(5*u+q*.18f,9*v+q*.05f);
            float fog=cloud*cloud*(.09f+.94f*spray)*smooth(.91f,.70f,v);
            float beams=noise(ray*48+.12f*q,17)*noise(ray*15,5)*expf(-55*sq(ray-.119f)-2*v);
            return base*(1-.64f*fog)+V{.74f,.9f,1}*fog+V{1,.89f,.63f}*(beams*.6f);
        }
        case 2:{
            float h=(v-.16f)-(u-.205f)*1.25f;
            float cone=expf(-sq(h/(.1f+.18f*v)));
            return base+V{1,.71f,.38f}*(cone*(.035f+.071f*noise(h*18+q*.13f,1)));
        }
        default:{
            float m=u+.079f*sinf(v*6+u*5+q*.32f);
            float a=noise(m*21+q*.55f,q*.1f);
            float green=sat((base.y-base.x)*3.6f);
            return base*(1+green*(a-.47f)*.85f)+V{.05f,1,.79f}*(green*.12f*a*a);
        }}
    }
    // Optically continuous wavefront, attached to the geometry, with several scales of turbulence.
    float front(float u,float v,float d)const{
        float j=(mist(u*6+2*next,v*4)-.5f)*.36f+(noise(u*52,v*31)-.5f)*.045f;
        float side=0;
        switch(next){
          case 0:side=.87f-.91f*u+.2f*v+.099f*sinf(7*u+3*v);break;
          case 1:side=1.03f-.58f*u-.39f*v+.12f*cosf(7*u-3*v);break;
          case 2:side=sqrtf(sq(u-.208f)+sq(v*.57f-.07f))*1.17f;break;
          case 3:side=.94f-.77f*u-.12f*v+.21f*cosf(u*4+v*4);break;
        }
        return sat(side+j+.09f*(.5f-sat(6/d)));
    }
    void scene(){
        auto& set=sets[shot];
        mesh();
        for(int k=0;k<P;k++){
            float u=uv[k].x,v=uv[k].y;
            if(depth[k]>999){u=.5f+(k%W-W*.5f)/(W*1.2f);v=.5f+(k/W-H*.5f)/(H*1.2f);}
            V b=set.tex(u,v);
            // Ripples use the reflecting plane, never distort the shoreline or the ice.
            if((shot==1&&v>.817f&&u>.53f)||(shot==3&&v>.715f&&u>.29f)){
                float water=smooth(shot==1?.817f:.715f,.96f,v);
                if(shot==1)water*=smooth(.57f,.76f,u)*smooth(.007f,.034f,b.y-b.x);
                float wave=(noise(u*18,v*223+clock*.83f)-.5f)*.027f*water;
                b=mix(b,set.tex(u,v+wave),.64f);
            }
            b=weather(b,u,v);
            float p=0;
            if(phase>0){
                float f=front(u,v,depth[k]);
                p=sat((phase-(t<0?f:1-f)*.62f)/.38f);
            }
            edge[k]=p;
            float a=smooth(.01f,.88f,p);
            V abyss={.0005f,.0016f,.0045f};
            color[k]=mix(b,abyss,a);
            if(a>0&&a<1)light[k]+=tint()*(.11f*a*(1-a));
        }
    }
    V tint()const{
        const V keys[4]={{1.0f,.54f,.205f},{.34f,.82f,.94f},{1,.73f,.41f},{.12f,.93f,.86f}};
        return mix(keys[next],keys[(next+1)%4],smooth(-.8f,.8f,t));
    }
    void atmosphere(){
        // Sunlit motes in a box in world space, different shutter and focus at each distance.
        for(int n=0;n<3200;n++){
            auto s=seeds[n];
            float z=.38f+15*sq(s.z),q=clock;
            V at=project({(s.x-.5f)*z*2.3f+.06f*sinf(q*.54f+s.c*40),
                         (s.y-.5f)*z*1.36f+.067f*q*(s.w-.25f),-z});
            int x=int(at.x),y=int(at.y);
            if(x<0||y<0||x>=W||y>=H||at.z<.16f)continue;
            int k=y*W+x;
            if(at.z>depth[k])continue;
            float size=1.5f+min(40.f,abs(2.7f/at.z-.48f)*1.8f);
            float glow=.045f+sq(sq(s.b))*.82f;
            float f=1-phase;
            if(shot==2)glow*=.3f+2*expf(-15*sq(y/900.f-x/1600.f*1.36f));
            if(shot==3)glow*=.32f;
            dot(at.x,at.y,size,(shot==0||shot==2?V{1,.67f,.32f}:V{.54f,.89f,1})*(glow*f*(.7f+.29f*sinf(q*2+60*s.d))*3.9f/sq(size)));
        }
        if(shot!=1||phase>.99f)return;
        // Separate sheets of free-falling water and a cloud of spray at impact.
        for(int n=0;n<24000;n++){
            auto s=seeds[n];
            float u=fract(s.x+.43f*clock),h=u*u;
            float x=.86f-.082f*u+.078f*(s.z-.5f)+.015f*sinf(19*s.z+u*6);
            float y=-.045f+.86f*h;
            if(n>=18000){x=.79f+.28f*(s.z-.5f)*u;y=.82f-.72f*s.d*u*(1-u);}
            V at=project({(2*x-1)*12,(.5f-y)*12,-12});
            if(at.x<0||at.y<0||at.x>=W||at.y>=H)continue;
            float power=sq(1-edge[int(at.y)*W+int(at.x)])*sq(s.b)*.22f*smooth(.82f,.71f,y);
            if(n>=18000)dot(at.x,at.y,2+8*s.c,V{.6f,.84f,1}*(power*.09f));
            else streak(at.x,at.y,2+s.a*2,-2,15*u,V{.72f,.84f,1}*power);
        }
    }

    void erosion(){
        // Surface grains inherit albedo and leave the set only when the wave reaches them.
        auto tone=tint();
        float sign=t<0?1:-1;
        for(int n=0;n<S;n++){
            auto s=seeds[n];
            float x=s.x*(W-1),y=s.y*(H-1);
            int k=int(y)*W+int(x);
            float p=edge[k];
            if(p<=0||p>=1)continue;
            float r=ease((p-s.a*.28f)*1.38f);
            float weight=smooth(0,.27f,p)*smooth(1,.53f,p);
            float d=min(3.f,7.f/depth[k]);
            float a=noise(s.x*6+next,s.y*4)*7+s.c*.86f;
            float swirl=sin(2*a+4*r);
            float dx=sign*(cosf(a)-.44f)*r*(s.d+.06f)*(.13f+.1f*d);
            float dy=(sinf(a)+.53f*swirl-.2f)*r*(s.d+.06f)*(.09f+.075f*d);
            float scale=1+sq(r)*s.b*.54f;
            x=W*.5f+(x-W*.5f+W*dx)*scale;
            y=H*.5f+(y-H*.5f+H*dy)*scale;
            V hue=mix(color[k],tone,.20f+.46f*r);
            float rad=1.29f+sq(s.c)*1.35f+3*r*sq(s.b);
            float energy=weight*(.09f+1.43f*sq(sq(s.w)))*2.8f/sq(rad);
            streak(x,y,rad,dx*48,dy*33,hue*energy);
        }
    }
    // A braided 3D stream. Both ends travel through the focal plane; the projected
    // tangents give short shutter trails. Tight caustics sit inside diffuse, wide spray.
    V stream(const Seed &s,float age,float a,float band,float width,float twist)const{
        float h=a+age*(.19f+s.w*.075f);
        float b=band*7.6f+1.1f*sinf(h*5+age*1.45f+band*5);
        float arc=h*5.1f+age*2.05f+twist;
        float size=.195f+.092f*cosf(arc*1.23f+twist*.5f);
        float radius=size*(band-.4f)*1.9f;
        V c=sets[next].path(h);
        float theta=arc*.72f+band*3.8f+.63f*sinf(h*6+age*1.6f+6*band);
        float u=width*(s.a+s.b-1),v=width*(s.c+s.d-1);
        // Orbit about the guide with a long and short vortex component
        float curl=.18f*sinf(13*h+12*u+band*8+2*age);
        float ca=cosf(theta+curl),sa=sinf(theta+curl);
        float foreshorten=next==2?cosf(h*3.55f+1.15f):0;
        float lateral=next==2?sinf(h*3.55f+1.15f):1;
        float rise=(radius+u)*ca-v*sa+.026f*sinf(arc*1.78f+b);
        c.z*=1.18f-.32f*cosf(age*2.72f);
        c.z+=(radius+u)*sa+v*ca+.12f*cosf(b*.5f+h*3)-age*.185f;
        c.y+=lateral*rise+.017f*cosf(h*12+age*2+band*10);
        c.x+=foreshorten*rise+u*.32f+.025f*sinf(arc*1.3f+b);
        return c;
    }
    // Continuous line emission between the bright grains. Use the same guide,
    // then sweep a very fine pleated sheet across the camera at closest approach.
    void silk(float amount){
        V warm={1,.36f,.086f},cool={.032f,.56f,1};
        if(next==2)warm={1,.59f,.2f};
        if(next==3)cool={.025f,.91f,.76f};
        if(next==1||next==3)swap(warm,cool);
        const int folds=296;
        for(int j=0;j<folds;j++){
            auto s=seeds[j];
            float b=(j+s.w*.75f)/folds;
            float lane=2*b-1;
            bool spark=j%27==0;
            float energy=(spark?.7f:.21f*sq(s.w)+.032f)*amount;
            V hue=mix(warm,cool,smooth(-.26f,.23f,lane));
            float z0=1.18f-.26f*cosf(t*2.8f)+.1f*sinf(12*b);
            float px=0,py=0;
            for(int step=0;step<900;step++){
                float h=step/450.f-1;
                V c=sets[next].path(h);
                float a=4.35f*h+1.94f*t+1.1f*next;
                float th=a+2.1f*lane+.38f*sinf(2*a+lane*4)+.14f*sinf(a-14*lane);
                float rad=(.22f+.077f*cosf(3.6f*h+2.1f*t))*(lane+.12f*sinf(a+8*b));
                float offset=rad*cosf(th)+.09f*sinf(1.4f*a+3*lane);
                if(next==2){
                    c.x+=offset*cosf(3.55f*h+1.15f);
                    c.y+=offset*sinf(3.55f*h+1.15f);
                } else {
                    c.x+=.073f*cosf(th);
                    c.y+=offset;
                }
                c.z=c.z*z0+rad*sinf(th)+.062f*cosf(6*h+4*b)-t*.18f;
                float f=W*(next==2?.46f:.585f)/max(.21f,c.z);
                float x=W*.5f+f*c.x, y=H*.5f-f*c.y;
                if(step>0&&x>-35&&x<W+35&&y>-35&&y<H+35){
                    float pulse=sq(sq(.5f+.5f*cosf(6*h-t*5+lane*3)));
                    float falloff=smooth(1,.77f,abs(h))*smooth(.24f,.66f,c.z);
                    float r=1.4f+abs(1.f/c.z-1.18f)*5.1f+sq(s.a)*1.72f;
                    float power=falloff*energy*(.21f+1.65f*pulse)*(.62f+.36f*sinf(a*1.24f+lane*7));
                    power*=5.9f/sq(r);
                    streak((x+px)*.5f,(y+py)*.5f,r,x-px,y-py,hue*power);
                }
                px=x;py=y;
            }
        }
    }
    void nebula(){
        float p=smooth(1.49f,.22f,abs(t));
        if(p<=0)return;
        silk(p);
        V amber={1,.332f,.048f},ice={.046f,.5f,1},moon={.70f,.89f,1};
        V core=tint();
        float sign=next==1?-1:1;
        for(int n=0;n<S;n++){
            auto s=seeds[n];
            float seed=s.z;
            bool thin=n<215000;
            bool ember=n>396900;
            float band=thin?float(int(61*seed))/60:seed;
            float width=thin?.0008f+.009f*sq(s.y):.018f+.42f*sq(sq(s.y));
            if(ember)width=.86f;
            float u=2*s.x-1;
            float twist=.23f*sinf(band*17)+next;
            V cur=stream(s,t,u,band,width,twist);
            float z=cur.z;
            if(z<.19f||z>2.f)continue;
            float f=W*(next==2?.45f:.54f)/z;
            float x=W*.5f+f*cur.x, y=H*.5f-f*cur.y;
            if(x<-65||x>=W+65||y<-65||y>=H+65)continue;
            V before=stream(s,t-.0045f,u,band,width,twist);
            float dx=f*(cur.x-before.x*z/before.z),dy=f*(-cur.y+before.y*z/before.z);
            float l=abs(dx)+abs(dy);
            float weight=smooth(.2f,.47f,z)*smooth(1,.75f,abs(u))*smooth(1,.835f,abs(u+t*(.19f+s.w*.075f)));
            float fade=smooth(1.55f,.16f+(.34f*sign*(s.x-.5f)),abs(t));
            float focal=1.f-.19f*sinf(t*2.3f+next);
            float outOfFocus=abs(1/z-1/focal);
            float hero=sq(sq(sq(sq(s.w))));
            float r=1.4f+outOfFocus*(ember?11.f:1.26f)+hero*1.08f;
            float intensity=.146f*(thin?.9f:1.32f)*(.13f+3.43f*hero);
            if(ember)intensity=.18f+hero*3.8f;
            float glint=.52f+.48f*sinf(38*s.x+16*band+7*t+3*s.b);
            intensity*=.56f+glint*glint*1.87f;
            V warm=(next==3||next==0)?amber:mix(amber,moon,.15f);
            V cool=(next==1||next==2)?ice:V{.024f,.76f,.9f};
            float shift=smooth(.25f,.76f,band+.20f*sinf(u*5+next+t*.99f));
            if(next==1||next==3)shift=1-shift;
            V hue=mix(mix(warm,cool,shift),core,.18f);
            hue=mix(hue,moon,.21f*hero);
            float energy=intensity*fade*weight*(5.2f+min(25.f,l)*.19f)/sq(r);
            if(r>10&&!ember)continue;
            if(energy>.0001f)streak(x,y,r,dx,dy,hue*energy);
            if(ember&&hero>.81f)dot(x,y,14+17*glint,hue*(energy*.018f));
        }
        // Independent stars ride past the lens in the gaps between the folds.
        for(int n=0;n<2100;n++){
            auto s=seeds[n];
            float z=.14f+s.z*1.75f-t*.28f;
            if(z<.1f)continue;
            float r=1.29f+sq(s.b)*1.3f+1.8f*fabsf(1/z-1);
            float x=W*(s.x-.5f)*1.5f/z,y=H*(s.y-.5f)*1.5f/z;
            streak(W*.5f+x,H*.5f+y,r,x*.003f/z,y*.003f/z,mix(core,moon,s.c)*(p*sq(s.d)*2.2f/sq(r)));
        }
    }
    // Multi-scale optical diffusion on a linear light buffer.
    static constexpr int A=W/4,B=H/4;
    V small[A*B],temp[A*B],halo[A*B];
    void blur(int r){
        float div=1.f/(2*r+1);
        for(int y=0;y<B;y++){
            V sum={};
            for(int k=-r;k<=r;k++)sum+=small[y*A+max(0,k)];
            for(int x=0;x<A;x++){
                temp[y*A+x]=sum*div;
                sum+=small[y*A+min(A-1,x+r+1)]-small[y*A+max(0,x-r)];
            }
        }
        for(int x=0;x<A;x++){
            V sum={};
            for(int k=-r;k<=r;k++)sum+=temp[max(0,k)*A+x];
            for(int y=0;y<B;y++){
                small[y*A+x]=sum*div;
                sum+=temp[min(B-1,y+r+1)*A+x]-temp[max(0,y-r)*A+x];
            }
        }
    }
    void finish(unsigned char *rgb){
        fill_n(small,A*B,V{});
        fill_n(halo,A*B,V{});
        for(int k=0;k<P;k++){
            V c=color[k];
            float hot=smooth(.36f,.98f,c.x*.32f+c.y*.55f+c.z*.13f);
            small[k/W/4*A+k%W/4]+=(light[k]+c*(hot*.26f))*(1.f/16);
        }
        for(int r:{1,4,13,32}){
            blur(r);blur(r);
            for(int k=0;k<A*B;k++)halo[k]+=small[k]*(r==1?.19f:r==4?.27f:r==13?.31f:.36f);
        }
        for(int y=0;y<H;y++)for(int x=0;x<W;x++){
            int k=y*W+x;
            float u=sat((x-1.5f)/(W-4))*(A-1.001f),v=sat((y-1.5f)/(H-4))*(B-1.001f);
            int j=int(v)*A+int(u);
            V glow=mix(mix(halo[j],halo[j+1],fract(u)),mix(halo[j+A],halo[j+A+1],fract(u)),fract(v));
            float vig=1-.19f*(sq(2.f*x/W-1)+sq(2.f*y/H-1));
            V c=(color[k]+light[k]+glow)*vig;
            float d=grid[k&65535]-.5f;
            auto pack=[d](float b){return (unsigned char)clamp(display[clamp(int(b*4096),0,65535)]+.5f+d,0.f,255.f);};
            rgb[k*3]=pack(c.x);rgb[k*3+1]=pack(c.y);rgb[k*3+2]=pack(c.z);
        }
    }
    void render(int frame,unsigned char *rgb){
        int current=(frame+720+66)%720;
        shot=current/180;
        int age=current%180-90;
        clock=age/30.f;
        int tick=(frame+720+156)%720;
        next=(tick/180+3)%4;
        t=(tick%180-90)/30.f;
        phase=smooth(1.8f,.04f,abs(t));
        cam=sets[shot].camera[150+age];
        cs=cosf(cam.roll);sn=sinf(cam.roll);
        fill_n(light,P,V{});
        scene();atmosphere();
        if(phase>0)erosion();
        // A separate portrait camera gate keeps the subject of each shot in view.
        // Reframe the physical stage before drawing the continuous light trails.
        if(portrait){
            const int shift[]={-400,400,-400,180};
            int offset=shift[shot];
            for(int y=0;y<H;y++)for(auto buf:{color,light}){
                auto row=buf+y*W;
                if(offset<0){
                    copy_backward(row,row+W+offset,row+W);
                    fill(row,row-offset,* (row-offset));
                } else {
                    copy(row+offset,row+W,row);
                    fill(row+W-offset,row+W,row[W-offset-1]);
                }
            }
        }
        if(phase>0)nebula();
        finish(rgb);
    }
};
int main(int argc,char **argv){
    init();
    int start=argc>1?atoi(argv[1]):0,end=argc>2?atoi(argv[2]):720,step=argc>3?atoi(argv[3]):1;
    #pragma omp parallel
    {
        auto frame=new Frame;
        frame->portrait=argc>4;
        auto data=new unsigned char[P*3];
        #pragma omp for ordered schedule(dynamic,1)
        for(int i=start;i<end;i+=step){
            frame->render(i,data);
            #pragma omp ordered
            {
                if((i-start)%(step*30)==0)fprintf(stderr,"Frame %d\n",i);
                if(fwrite(data,1,P*3,stdout)!=P*3)exit(3);
            }
        }
        delete frame;
        delete[] data;
    }
}
