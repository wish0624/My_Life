// Seamless procedural PBR detail atlas: veneered oak, irregular weave and porous stone.
#include <cmath>
#include <algorithm>
#include <cstdio>
#include <random>
float source[256][256];
float smooth(float f){return f*f*(3-2*f);}
float mix(float a,float b,float t){return a+t*(b-a);}
float noise(float u,float v,int w,int h) {
    float x=u*w,y=v*h;int i=floorf(x),j=floorf(y);
    auto get=[&](int x,int y){return source[(x%w+w)%w%256][(y%h+h)%h%256];};
    return mix(mix(get(i,j),get(i+1,j),smooth(x-i)),mix(get(i,j+1),get(i+1,j+1),smooth(x-i)),smooth(y-j));
}
void byte(float f){putchar((int)std::clamp(f,0.f,255.f));}
int main(){
    std::mt19937 gen(163);
    auto rand=[&](){return gen()/2147483648.f-1;};
    for(auto& row:source)for(auto& f:row)f=rand();
    constexpr int n=1024;
    for(int y=0;y<n;y++)for(int x=0;x<n;x++){
        float u=x*1.f/n,v=y*1.f/n;
        float t=v+.024f*noise(u,v,2,6)+.0064f*noise(u,v,5,16)+.001f*noise(u,v,12,57);
        float rings=.5f+.5f*sinf(6.283185f*(t*61+1.1f*noise(u,t,3,12)+.016f*noise(u,t,14,157)));
        float grain=134+28*noise(u,t,2,64)+24*noise(u,t,9,197)+14*noise(u,t,68,334)
                         +22*noise(u,t,4,457)-32*powf(rings,7)+11*rand()+35*noise(u,t,4,9);
        float weave=122+31*rand()+11*noise(u,v,92,7)+13*noise(u,v,3,132)+21*((x/2+y/2)%2)
                        +15*cosf((x+y)*1.5707963f)+14*noise(u,v,36,36);
        float a=u+noise(u,v,3,4)*.064f;
        float b=v+noise(u,v,5,3)*.142f;
        float stone=125+46*noise(a,b,4,4)+24*noise(a,b,5,16)+11*noise(a,b,46,88)+13*noise(a,b,107,146)
                        +12*rand()-74*powf(fmaxf(noise(a,b,251,313),0),6);
        byte(grain);byte(weave);byte(stone);
    }
}
