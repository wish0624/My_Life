import * as THREE from 'three';

/* Logical storeys stay in the save file. The first course is a floorboard/plinth. */
export function storey(y,baseType){
  const first=baseType&&!['oak','stone'].includes(baseType)?.85:.26;
  return y<=1?y*first:first+(y-1)*.85;
}
export const roomHome={x:6,y:2.16,z:4.65,yaw:.16,pitch:.48};
export const roomHalf=aspect=>Math.max(6.82,8.16/aspect);

export function makeCottage(world){
  const T=THREE, box=new T.BoxGeometry(1,1,1),plane=new T.PlaneGeometry(1,1);
  const oval=new T.SphereGeometry(.5,14,10),drum=new T.CylinderGeometry(.5,.5,1,16);
  const pot=new T.CylinderGeometry(.50,.33,1,16),slate=new T.CylinderGeometry(.5,.5,1,8);
  const pull=new T.TorusGeometry(.5,.105,6,20,Math.PI);
  const loader=new T.TextureLoader(), loads=[],colors=new Map();
  const painted=new Set();
  const paint=(map,options={})=>{
    const material=new T.MeshBasicMaterial({map,...options});
    painted.add(material);return material;
  };
  const color=hex=>{
    if(!colors.has(hex))colors.set(hex,new T.MeshLambertMaterial({color:hex}));
    return colors.get(hex);
  };
  function picture(name,cut=false){
    let complete,fail;
    loads.push(new Promise((ok,no)=>{complete=ok;fail=no}));
    const tex=loader.load('/assets/home-storage/'+name+'.webp',complete,undefined,fail);
    tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.NearestFilter;
    return paint(tex,{side:T.DoubleSide,alphaTest:cut?.36:0});
  }
  const wallArt=picture('wall'),floorArt=picture('floor'),wood=picture('wood'),fabric=picture('runner');
  const books=picture('shelf',true),desk=picture('desk',true),plantArt=picture('plant',true),lanternArt=picture('lantern',true);
  const fronts={sage:picture('sage'),cherry:picture('cherry'),honey:picture('panel')};
  const sash=picture('sash');sash.transparent=true;sash.depthWrite=false;
  const shadedWood=wood.clone();shadedWood.color.setHex(0xae8264);
  function paintedPattern(kind){
    const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d');
    const rect=(x,y,w,h,col)=>{g.fillStyle=col;g.fillRect(x,y,w,h)};
    rect(0,0,48,48,kind==='paper'?'#f1d8ae':'#a5b0a5');
    let seed=247;function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
    for(let i=0;i<95;i++)rect(rand()*48|0,rand()*48|0,2+2*rand()|0,1,i%2?'#66593b24':'#fff3c237');
    if(kind==='paper'){
      for(const [x,y] of [[8,13],[31,33]]){
        for(let j=0;j<6;j++)rect(x+j,y-j,2,2,'#a7a471');
        rect(x+1,y-4,3,2,'#92a07c');rect(x+4,y-6,2,3,'#95a47e');rect(x+5,y-2,4,2,'#a8a476');
        rect(x+7,y-8,2,2,'#c18c70');
      }
    }else{
      for(const [x,y,w] of [[5,7,11],[12,8,6],[30,33,9],[34,32,7],[4,27,5],[8,26,7]])rect(x,y,w,1,'#6f897e');
      for(const [x,y] of [[8,10],[10,11],[33,34],[14,28]])rect(x,y,4,1,'#ddddbd');
      for(const [x,y] of [[3,19],[6,17],[38,7],[41,9]]){rect(x,y,3,2,'#8fa577');rect(x+2,y+1,2,2,'#acb78b')}
    }
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter;return paint(map);
  }
  const wallpaper=paintedPattern('paper'),stoneTop=paintedPattern('stone');
  const glazing=new T.MeshLambertMaterial({color:0xa4d7ca,transparent:true,opacity:.52,depthWrite:false,side:T.DoubleSide});
  const gold=color(0xc58d49),paleGold=color(0xffdda0),dark=color(0x654534),caramel=color(0xaa714b);
  const green=color(0x849d73),trim=color(0xe1b27b),cream=color(0xeddbb5),teal=color(0x637f72);
  function mesh(parent,geom,mat,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const m=new T.Mesh(geom,mat);m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.set(rx,ry,rz);parent.add(m);return m;
  }
  const daylight=new T.HemisphereLight(0xfff4dc,0xd0b39c,1.62);
  const sun=new T.DirectionalLight(0xffedce,1.6);sun.position.set(-6,12,9);world.add(daylight,sun);
  const shadowMats=new Map();
  function shadowMat(strength){
    if(shadowMats.has(strength))return shadowMats.get(strength);
    const c=document.createElement('canvas');c.width=c.height=64;
    const g=c.getContext('2d'),r=g.createRadialGradient(32,32,3,32,32,32);
    r.addColorStop(0,'rgba(74,45,32,'+strength+')');r.addColorStop(.62,'rgba(77,51,38,'+strength*.54+')');r.addColorStop(1,'rgba(77,51,38,0)');
    g.fillStyle=r;g.fillRect(0,0,64,64);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const m=paint(map,{transparent:true,depthWrite:false});shadowMats.set(strength,m);return m;
  }
  function contactShadow(parent,x,y,z,w,d,strength){
    const shadow=mesh(parent,plane,shadowMat(strength),x,y,z,w,d,1,-Math.PI/2);
    shadow.raycast=()=>{};return shadow;
  }
  contactShadow(world,6,-.45,4.85,18.5,15,.35);
  const left=-1.02,right=13.02,back=-1.05,front=10.55;
  const shell=new T.Group();world.add(shell);
  mesh(world,box,dark,6,-.26,(back+front)/2,right-left+.12,.32,front-back+.12);
  mesh(world,box,shadedWood,6,-.105,(back+front)/2,right-left,.17,front-back);
  mesh(world,box,trim,6,-.045,front+.025,right-left+.035,.065,.09);
  mesh(world,plane,floorArt,6,-.008,(back+front)/2,right-left,front-back,1,-Math.PI/2);
  mesh(shell,box,dark,6,2.81,back-.15,right-left+.08,5.65,.29);
  mesh(shell,plane,wallArt,6,2.8,back+.008,right-left,5.6,1);
  mesh(shell,box,shadedWood,6,5.60,back-.08,right-left+.19,.13,.42);
  const wallEnds=new T.Group();shell.add(wallEnds);
  for(const x of [left-.025,right+.025]){
    mesh(wallEnds,box,dark,x,2.79,back-.055,.13,5.65,.34);
    mesh(wallEnds,box,trim,x,5.58,back-.065,.18,.16,.46);
  }
  // Paper cut-outs have their own positions in front of the wall. They follow the camera in parallax.
  const furnishings=new T.Group();world.add(furnishings);
  function furnishing(mat,x,z,w,h){
    const f=mesh(furnishings,plane,mat,x,h/2,z,w,h,1);
    contactShadow(furnishings,x,.007,z+.04,w*1.15,.85,.38);return f;
  }
  furnishing(books,10.93,-.62,3.04,5.28);
  furnishing(desk,1.45,-.32,2.86,3.20);
  furnishing(plantArt,-.34,-.14,1.43,2.80);
  const guidePts=[];
  for(let x=0;x<=12;x++)guidePts.push(x,.009,0,x,.009,10);
  for(let z=0;z<=10;z++)guidePts.push(0,.009,z,12,.009,z);
  const gridGeo=new T.BufferGeometry();gridGeo.setAttribute('position',new T.Float32BufferAttribute(guidePts,3));
  const guides=new T.LineSegments(gridGeo,new T.LineBasicMaterial({color:0xffe4ad,transparent:true,opacity:.19,depthWrite:false}));world.add(guides);
  const ground=new T.Mesh(box,color(0x000000));ground.position.set(6,-.10,5);ground.scale.set(12,.20,10);ground.updateMatrixWorld();
  function updateShell(camera){
    const inside=camera.position.z>back+.15;shell.visible=inside;furnishings.visible=inside;
  }
  function boards(add,h){
    add(box,shadedWood,0,h*.45,0,.996,h*.90,.996);
    add(box,wood,0,h*.94,0,.992,h*.12,.992);
    add(box,trim,0,h*.82,.498,.985,Math.min(.04,h*.10),.009);
  }
  function paving(add,h){
    const rocks=h<.5?[[-.21,-.04,.62,.88,.20],[.24,.16,.47,.61,-.18],[.29,-.28,.34,.30,.12]]:[[0,0,1.04,1.04,.24]];
    for(const [x,z,w,d,angle] of rocks){
      add(slate,teal,x,h*.43,z,w,h*.86,d,0,angle);
      add(slate,stoneTop,x,h*.89,z,w*.95,h*.22,d*.95,0,angle);
    }
  }
  function panel(add,h,window){
    const thin=.21,rail=Math.min(.08,h*.15);
    if(!window){
      add(box,wallpaper,0,h*.51,0,.95,h*.91,thin);
      add(box,fronts.honey,0,h*.17,0,.98,h*.27,thin+.045);
      add(box,trim,0,h*.29,0,.99,rail*.65,thin+.07);
    }else{
      add(box,glazing,0,h*.52,0,.90,h*.88,.05);
      add(box,trim,0,h*.52,0,.046,h*.87,.10);
      add(box,trim,0,h*.52,0,.92,rail*.62,.10);
      add(box,paleGold,-.426,h*.53,.07,.022,h*.69,.018);
      add(plane,sash,0,h*.50,.14,.93,h*.94,1);
    }
    for(const x of [-.466,.466])add(box,caramel,x,h*.50,0,.063,h,thin+.055);
    add(box,dark,0,rail*.51,0,1,rail,thin+.077);
    add(box,trim,0,h-rail*.51,0,1,rail,thin+.085);
  }
  function houseplant(add,h){
    add(plane,shadowMat(.49),0,.009,0,.78,.49,1,-Math.PI/2);
    add(pot,cream,0,h*.115,0,h*.30,h*.21,h*.26);
    add(plane,plantArt,0,h*.51,0,h*.61,h,1);
  }
  function lamp(add,h){
    add(plane,shadowMat(.49),0,.009,0,.68,.39,1,-Math.PI/2);
    add(drum,dark,0,h*.047,0,h*.32,h*.075,h*.25);
    add(plane,lanternArt,0,h*.507,0,h*.55,h,1);
  }
  const formNames={oak:boards,stone:paving,leaf:houseplant,light:lamp};
  const translation=new T.Object3D();
  function build(blocks){
    const groups=new Map(),individual=new Map(),picks=[],columns=new Map(),sprites=[];
    for(const c of blocks)columns.set(c.slice(0,3).join(','),c[3]);
    const matrices=[],cells=[];
    blocks.forEach(cell=>{
      const [x,y,z,type]=cell,first=columns.get([x,0,z].join(','));
      const base=storey(y,first),step=storey(y+1,first)-base;
      const prop=type==='light'||type==='leaf',wall=type==='glass'||type==='brick';
      const above=columns.has([x,y+1,z].join(','));
      const h=prop&&!above?Math.max(step,.85):step;
      const isPanel=(dx,dz)=>['brick','glass'].includes(columns.get([x+dx,y,z+dz].join(',')));
      const alongZ=wall&&(isPanel(0,-1)||isPanel(0,1))&&!(isPanel(-1,0)||isPanel(1,0));
      const turn=alongZ?Math.PI/2:0;
      function add(geom,mat,dx,dy,dz,w,height,d,rx=0,ry=0,rz=0){
        const key=geom.uuid+mat.uuid;
        if(!groups.has(key))groups.set(key,{geom,mat,parts:[]});
        translation.position.set(x+.5+dx*Math.cos(turn)+dz*Math.sin(turn),base+dy,z+.5-dx*Math.sin(turn)+dz*Math.cos(turn));
        translation.rotation.set(rx,ry+turn,rz);translation.scale.set(w,height,d);translation.updateMatrix();
        groups.get(key).parts.push({cell,matrix:translation.matrix.clone()});
      }
      if(wall)panel(add,h,type==='glass');else formNames[type](add,h);
      const width=prop?.50:wall&&alongZ?.30:1,depth=prop?.50:wall&&!alongZ?.30:1;
      translation.position.set(x+.5,base+h/2,z+.5);translation.scale.set(width,h,depth);translation.rotation.set(0,0,0);translation.updateMatrix();
      matrices.push(translation.matrix.clone());cells.push(cell);
    });
    const visible=[];
    for(const {geom,mat,parts} of groups.values()){
      const m=new T.InstancedMesh(geom,mat,parts.length);
      parts.forEach(({cell,matrix},i)=>{
        const p={m,i,matrix};m.setMatrixAt(i,matrix);if(!individual.has(cell))individual.set(cell,[]);individual.get(cell).push(p);
        if(geom===plane&&(mat===plantArt||mat===lanternArt)){
          const pos=new T.Vector3(),q=new T.Quaternion(),scale=new T.Vector3();matrix.decompose(pos,q,scale);
          sprites.push({part:p,cell,pos,scale});
        }
      });
      world.add(m);visible.push(m);
    }
    if(cells.length){
      const m=new T.InstancedMesh(box,dark,cells.length);m.userData.cells=cells;
      matrices.forEach((mat,i)=>m.setMatrixAt(i,mat));m.updateMatrixWorld();picks.push(m);
    }
    return {visible,picks,individual,sprites};
  }
  function faceProps(build,yaw,covered){
    if(build.spriteYaw===yaw)return;build.spriteYaw=yaw;
    for(const {part,cell,pos,scale} of build.sprites||[]){
      translation.position.copy(pos);translation.position.x+=Math.sin(yaw)*.085;translation.position.z+=Math.cos(yaw)*.085;
      translation.scale.copy(scale);translation.rotation.set(0,yaw,0);translation.updateMatrix();part.matrix.copy(translation.matrix);
      if(!covered.has(cell)){part.m.setMatrixAt(part.i,part.matrix);part.m.instanceMatrix.needsUpdate=true}
    }
  }
  function cabinet(chest,c,w){
    chest.clear();const drawers=[],h=1.07,d=.76;
    const faceColor={honey:color(0xb78152),sage:green,cherry:color(0xad6c60)}[c.finish||'honey'];
    const foot=.105,step=(h-.20)/c.bays;
    contactShadow(chest,0,.009,0,w*1.23,1.16,.49);
    mesh(chest,box,dark,0,(h+foot)/2,0,w-.065,h-foot,d);
    for(const direction of [-1,1])mesh(chest,plane,shadedWood,direction*(w-.063)/2,h*.52,0,d*.95,h*.79,1,0,direction*Math.PI/2);
    mesh(chest,box,wood,0,h-.026,0,w+.085,.10,d+.08);
    mesh(chest,box,trim,0,h-.064,.012,w+.11,.033,d+.09);
    mesh(chest,box,trim,0,foot+.02,0,w+.025,.07,d+.02);
    for(const x of [-w*.39,w*.39])for(const z of [-.27,.27])mesh(chest,oval,caramel,x,.066,z,.13,.16,.13);
    for(const x of [-w*.462,w*.462])mesh(chest,box,caramel,x,h*.51,.39,.07,h-.16,.065);
    const textile=mesh(chest,plane,fabric,w*.27,h+.026,.01,w*.21,.73,1,-Math.PI/2);
    textile.material.side=T.DoubleSide;
    for(let i=0;i<c.bays;i++){
      const g=new T.Group();g.userData.bay=i;g.position.y=h-.106-step*(i+.5);chest.add(g);drawers.push(g);
      mesh(g,box,wood,0,-step*.38,.18,w-.17,.034,.53);
      mesh(g,box,teal,0,-step*.32,.19,w-.22,.012,.43);
      for(const x of [-(w-.19)/2,(w-.19)/2])mesh(g,box,caramel,x,0,.19,.044,step*.70,.51);
      mesh(g,box,dark,0,0,.40,w-.14,step-.018,.068);
      mesh(g,box,faceColor,0,.004,.431,w-.17,step-.045,.043);
      mesh(g,plane,fronts[c.finish]||fronts.honey,0,.004,.455,w-.185,step-.055,1);
      mesh(g,box,trim,0,step*.36,.457,w-.23,.018,.012);
      for(const x of [-w*.31,w*.31])mesh(g,oval,gold,x,.008,.458,.041,.042,.02);
      for(const x of [-.105,.105])mesh(g,oval,gold,x,step*.02,.48,.065,.067,.045);
      mesh(g,pull,paleGold,0,step*.03,.493,.210,Math.min(.13,step*.57),.11,0,0,Math.PI);
      const contents=new T.Group();g.add(contents);g.userData.contents=contents;
      mesh(contents,box,cream,-w*.15,-step*.24,.23,w*.19,.018,.20,0,.18);
      mesh(contents,box,color(0xc08362),-w*.15,-step*.21,.23,w*.18,.013,.19,0,.18);
    }
    return drawers;
  }
  function dispose(){
    const maps=new Set();
    for(const material of [...painted,...colors.values(),glazing,shadedWood,guides.material]){
      if(material.map)maps.add(material.map);
      material.dispose();
    }
    for(const map of maps)map.dispose();
    for(const geometry of [box,plane,oval,drum,pot,slate,pull,gridGeo])geometry.dispose();
  }
  return {ground,guides,updateShell,faceProps,build,cabinet,ready:Promise.all(loads),dispose};
}
