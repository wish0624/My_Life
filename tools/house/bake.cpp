// Bake hemispherical openness and two separately controllable light channels.
// The resulting texture is independent of the viewpoint and never includes albedo.
#include <embree4/rtcore.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <vector>

struct V {
    float x,y,z;
    V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};}
    V operator*(float a)const{return{x*a,y*a,z*a};}
    float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
    V cross(V b)const{return{y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
    V unit()const{return *this * (1.f/std::sqrt(std::max(.0000001f,dot(*this))));}
};
struct Frame {
    V n,x,y;
    explicit Frame(V n):n(n),x(n.cross(std::abs(n.y)>.9f?V{0,0,1}:V{0,1,0}).unit()),y(n.cross(x)){}
    V toWorld(V v) const {return n*v.z+x*v.x+y*v.y;}
};
struct Vertex { V p,n; float red,green,blue,kind; };
struct Face { unsigned a,b,c; };
struct UV { float u,v; };
struct Rect {float x,y,w,h; V p,u,v,n;};
struct Lamp {V p; float strength,size;};
struct Pixel {uint8_t r,g,b;};
template<class T> std::vector<T> read(FILE* f,size_t n) {
    std::vector<T> b(n);
    if (fread(b.data(),sizeof(T),n,f)!=n) std::abort();
    return b;
}
template<class T> void write(const char* s,const std::vector<T>& d) {
    FILE* f=fopen(s,"wb");
    if(!f || fwrite(d.data(),sizeof(T),d.size(),f)!=d.size()) std::abort();
    fclose(f);
}
RTCScene world;
std::vector<Lamp> lamps;
V sun=V{-1.f,.782f,-.535f}.unit();
Frame sky(sun);
int rays;
float distance(V p,V d,float range=30) {
    RTCRayHit r{};
    r.ray.org_x=p.x; r.ray.org_y=p.y; r.ray.org_z=p.z;
    r.ray.dir_x=d.x; r.ray.dir_y=d.y; r.ray.dir_z=d.z;
    r.ray.tnear=.00038f; r.ray.tfar=range; r.ray.mask=~0u;
    r.hit.geomID=RTC_INVALID_GEOMETRY_ID;
    rtcIntersect1(world,&r);
    return r.ray.tfar;
}
uint32_t hash(uint32_t x){
    x ^= x >> 16; x *= 0x7feb352d; x ^= x >> 15; x *= 0x846ca68b; x ^= x >> 16;
    return x;
}
float clamp(float x){return std::clamp(x,0.f,1.f);}
uint8_t value(float x){return uint8_t(clamp(x)*255+.5f);}
std::vector<V> hemisphere;
Pixel irradiance(V p,V n,unsigned seed,int count){
    Frame basis(n);
    float aperture=0,ao=0,bounce=0,glow=0,light=0;
    float theta=hash(seed)*1.46291808e-9f;
    float st=std::sin(theta),ct=std::cos(theta);
    p=p+n*.0013f;
    float direct=std::max(n.dot(sun),0.f);
    for(int i=0;i<count;i++){
        V h=hemisphere[i];
        V disk={ct*h.x-st*h.y,ct*h.y+st*h.x,0};
        V d=basis.toWorld({disk.x,disk.y,h.z});
        float t=distance(p,d);
        ao+=t/(t+.225f);
        if(t>25) aperture+=.84f+.32f*d.y;
        else if(t>.02f && i%3==0){
            // A single bounce of the solar term softens the pool around the lit floor.
            if (distance(p+d*(t-.004f),sun)>25) bounce+=3.f/(.9f+.45f*t);
        }
        if (direct>0 && i%2==0 && distance(p,sun+sky.toWorld(disk)*.025f)>25) light+=2;
    }
    for(auto l:lamps){
        V diff=l.p-p;
        float sq=diff.dot(diff);
        if(sq>11.f || sq<.00001f) continue;
        float f=std::sqrt(sq);
        V d=diff*(1/f);
        float radiance=l.strength*std::max(0.f,n.dot(d))/(.16f+sq);
        if(radiance<.005f)continue;
        Frame lamp(d);
        for(int j=0;j<4;j++){
            float a=theta+j*1.57f;
            V target=diff+lamp.toWorld({std::cos(a),std::sin(a),0})*l.size;
            if(distance(p,target,1)>.985f)glow+=.25f*radiance;
        }
    }
    ao/=count;aperture/=count;bounce/=count;
    float ambient=.032f+.235f*ao+.453f*ao*ao+2.14f*aperture+.74f*bounce;
    return {value(std::sqrt(ambient*.38f)),value(direct*light/count),value(std::sqrt(glow*.41f))};
}

int main(int argc,char**argv){
    rays=argc==2?std::max(8,atoi(argv[1])):48;
    for(int i=0;i<rays;i++){
        float a=2.39996323f*i, t=(i+.5f)/rays;
        hemisphere.push_back({std::cos(a)*sqrtf(t),std::sin(a)*sqrtf(t),sqrtf(1-t)});
    }
    FILE* f=fopen("build/scene.bin","rb");
    if(!f)return 1;
    auto h=read<unsigned>(f,5);
    auto verts=read<Vertex>(f,h[0]); auto tris=read<Face>(f,h[1]);
    auto uv=read<UV>(f,h[0]); auto rects=read<Rect>(f,h[2]);
    lamps=read<Lamp>(f,h[3]); fclose(f);
    f=fopen("build/occluders.bin","rb");
    tris.resize(fread(tris.data(),sizeof(Face),tris.size(),f));
    fclose(f);
    RTCDevice device=rtcNewDevice("threads=4");
    world=rtcNewScene(device);
    auto geometry=rtcNewGeometry(device,RTC_GEOMETRY_TYPE_TRIANGLE);
    rtcSetSharedGeometryBuffer(geometry,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,verts.data(),0,sizeof(Vertex),verts.size());
    rtcSetSharedGeometryBuffer(geometry,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,tris.data(),0,sizeof(Face),tris.size());
    rtcCommitGeometry(geometry);rtcAttachGeometry(world,geometry);rtcReleaseGeometry(geometry);
    rtcCommitScene(world);
    int width=h[4];
    std::vector<Pixel> vertex(verts.size()),atlas(width*width);
    #pragma omp parallel for schedule(dynamic,128)
    for(int i=0;i<(int)verts.size();i++){
        auto v=verts[i];
        if(uv[i].u==0)vertex[i]=irradiance(v.p,v.n,i,rays);
    }
    write("build/vertex.rgb",vertex);
    printf("Vertex bounce done. Baking %u charts at %d rays.\n",h[2],rays);fflush(stdout);
    struct Row {int rect,y;};
    std::vector<Row> rows;
    for(int i=0;i<(int)rects.size();i++)
        for(int y=0;y<(int)rects[i].h;y++)rows.push_back({i,y});
    #pragma omp parallel for schedule(dynamic,4)
    for(int l=0;l<(int)rows.size();l++){
        auto row=rows[l];auto r=rects[row.rect];int y=row.y;
        for(int x=0;x<r.w;x++){
            int k=int(r.x)+x+(int(r.y)+y)*width;
            V p=r.p+r.u*((x+.06f)/(r.w-.88f))+r.v*((y+.06f)/(r.h-.88f));
            atlas[k]=irradiance(p,r.n,k,rays);
        }
    }
    // Small bilateral denoise and guard pixels on every chart.
    auto result=atlas;
    for(auto r:rects){
        int w=r.w,hg=r.h,base=int(r.x)+int(r.y)*width;
        for(int y=-2;y<hg+2;y++)for(int x=-2;x<w+2;x++){
            int i=std::clamp(x,0,w-1),j=std::clamp(y,0,hg-1);
            auto at=[&](int a,int b){return atlas[base+std::clamp(a,0,w-1)+std::clamp(b,0,hg-1)*width];};
            auto p=at(i,j);
            float sum=0,s=0;
            for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
                auto q=at(i+dx,j+dy);
                float d=int(q.r)-int(p.r);
                float weight=1.f/(1+dx*dx+dy*dy+d*d*.003f);
                sum+=q.r*weight;s+=weight;
            }
            p.r=uint8_t(sum/s+.5f); result[base+x+y*width]=p;
        }
    }
    write("build/irradiance.rgb",result);
    rtcReleaseScene(world);rtcReleaseDevice(device);
}
