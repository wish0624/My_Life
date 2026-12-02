import * as THREE from 'three';
import { makeCottage, roomHome, roomHalf, storey } from './roomArt.js';
import { gridWidth, gridDepth, gridHeight } from './roomLayout';

export function makeRoomScene(canvas,pin,handlers){
  const T=THREE,renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));renderer.outputColorSpace=T.SRGBColorSpace;renderer.setClearColor(0x000000,0);
  const world=new T.Scene(),camera=new T.OrthographicCamera(-10,10,7,-7,.1,160),ray=new T.Raycaster();
  const stage=makeCottage(world),chest=new T.Group();world.add(chest);
  const target=new T.Vector3(roomHome.x,roomHome.y,roomHome.z);
  let yaw=roomHome.yaw,pitch=roomHome.pitch,zoom=1,beforeFocus=null;
  let model,selected,building,drawerOpen,tool='oak',drawers=[],lastBlocks='',lastChest='',frame=0,painted=false;
  let build={visible:[],picks:[],individual:new Map()},covered=new Set(),locations=new Map();
  let pointer=null,drag=null;
  const offscreen=new T.Matrix4().makeTranslation(0,-1000,0);
  const cube=new T.BoxGeometry(1,1,1);
  const ghost=new T.Mesh(cube,new T.MeshBasicMaterial({color:0xffdb8a,transparent:true,opacity:.20,depthWrite:false}));
  ghost.add(new T.LineSegments(new T.EdgesGeometry(cube),new T.LineBasicMaterial({color:0xffefb1})));world.add(ghost);ghost.visible=false;
  let disposed=false;
  function drawLater(){if(!disposed&&!frame)frame=requestAnimationFrame(draw)}
  stage.ready.then(()=>{painted=true;drawLater()}).catch(()=>{if(!disposed)handlers.error()});
  function displayCell(cell,show){
    for(const part of build.individual.get(cell)||[]){part.m.setMatrixAt(part.i,show?part.matrix:offscreen);part.m.instanceMatrix.needsUpdate=true}
  }
  function updateCover(){
    if(!drawerOpen&&!covered.size)return;
    const next=new Set();
    if(drawerOpen){
      for(const x of [-.38,0,.38])for(const y of [.20,.58,.90]){
        const face=chest.localToWorld(new T.Vector3(x,y,.48));
        ray.setFromCamera(face.clone().project(camera),camera);const d=ray.ray.origin.distanceTo(face);
        for(const h of ray.intersectObjects(build.picks,false)){
          if(h.distance>=d-.035)break;
          next.add(h.object.userData.cells[h.instanceId]);
        }
      }
    }
    for(const cell of covered)if(!next.has(cell))displayCell(cell,true);
    for(const cell of next)if(!covered.has(cell))displayCell(cell,false);
    covered=next;
  }
  function rebuild(blocks){
    for(const m of build.visible){world.remove(m);m.dispose()}for(const m of build.picks)m.dispose();
    covered.clear();build=stage.build(blocks);locations=new Map(blocks.map(c=>[c.slice(0,3).join(','),c[3]]));
  }
  function aim(x,y){
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera({x:(x-r.left)/r.width*2-1,y:1-(y-r.top)/r.height*2},camera);
    const hits=ray.intersectObjects([chest,...build.picks,stage.ground],true);
    const h=hits.find(v=>!v.object.isInstancedMesh||!covered.has(v.object.userData.cells[v.instanceId]));
    if(!h)return null;
    if(h.object!==stage.ground&&!h.object.isInstancedMesh){
      let p=h.object;while(p&&p.userData.bay===undefined)p=p.parent;
      return {cab:true,bay:p?.userData.bay??selected};
    }
    const cell=h.object.userData.cells?.[h.instanceId],n=h.face.normal;
    if(!cell&&(tool==='erase'||n.y<.5))return null;
    let [gx,gy,gz]=cell||[Math.floor(h.point.x),0,Math.floor(h.point.z)];
    if(cell&&tool!=='erase'){if(tool==='chest'&&n.y<.5)return null;gx+=Math.round(n.x);gy+=Math.round(n.y);gz+=Math.round(n.z)}
    if(gx<0||gx>=gridWidth||gz<0||gz>=gridDepth||gy<0||gy>=gridHeight)return null;
    return {xyz:[gx,gy,gz]};
  }
  function preview(){
    const hit=building&&pointer?aim(pointer.x,pointer.y):null;
    ghost.visible=!!hit?.xyz;if(!ghost.visible)return;
    const [x,y,z]=hit.xyz,w=model.world;
    if(x===w.chest[0]&&z===w.chest[1]&&(y===w.chestY||(tool==='erase'&&y===w.chestY-1))){ghost.visible=false;return}
    if(tool==='chest'&&locations.has(hit.xyz.join(','))){ghost.visible=false;return}
    const first=locations.get([x,0,z].join(','))||(y===0&&tool!=='erase'?tool:null);
    const base=storey(y,first),prop=tool==='leaf'||tool==='light'||tool==='chest';
    const height=prop?.85:storey(y+1,first)-base,depth=tool==='glass'||tool==='brick'?.31:prop?.62:1;
    ghost.scale.set(prop?.75:1,height,depth);ghost.position.set(x+.5,base+height*.5,z+.5);
    ghost.material.color.setHex(tool==='erase'?0xf88e75:0xffe59e);
  }
  function draw(){
    frame=0;if(!model)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
    const a=w/h,half=roomHalf(a)/zoom;Object.assign(camera,{left:-half*a,right:half*a,top:half,bottom:-half});camera.updateProjectionMatrix();
    camera.position.set(target.x+24*Math.sin(yaw)*Math.cos(pitch),target.y+24*Math.sin(pitch),target.z+24*Math.cos(yaw)*Math.cos(pitch));camera.lookAt(target);camera.updateMatrixWorld();
    stage.updateShell(camera);stage.faceProps(build,yaw,covered);world.updateMatrixWorld();updateCover();preview();renderer.render(world,camera);
    if(painted)canvas.dataset.rendered='cottage';
    const q=chest.localToWorld(new T.Vector3(0,1.20,0)).project(camera);
    const smallEntry=w<550&&zoom<=1.15&&!model.world.blocks.length&&tool==='oak';
    pin.hidden=(building&&!smallEntry)||drawerOpen||Math.abs(q.x)>.93||Math.abs(q.y)>.93;pin.style.left=(q.x*.5+.5)*w+'px';pin.style.top=(.5-q.y*.5)*h+'px';
  }

  const contacts=new Map();let pinch=null;
  function fingers(){
    const [a,b]=[...contacts.values()];
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function pan(origin,dx,dy){
    const units=2*camera.top/canvas.clientHeight,depth=dy/Math.max(.3,Math.sin(pitch));
    target.x=Math.max(-1,Math.min(gridWidth+1,origin.x-units*(Math.cos(yaw)*dx+Math.sin(yaw)*depth)));
    target.z=Math.max(-1,Math.min(gridDepth+1,origin.z-units*(-Math.sin(yaw)*dx+Math.cos(yaw)*depth)));
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(!model)return;contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
    if(contacts.size===2){pinch={...fingers(),zoom,origin:target.clone()};drag=null;pointer=null;drawLater();return}
    if(contacts.size>2||pinch)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,moved:false,pan:e.button!==0||e.shiftKey,origin:target.clone()};
  };
  canvas.onpointermove=e=>{
    if(contacts.has(e.pointerId))contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch){if(contacts.size>=2){const f=fingers();zoom=Math.max(.65,Math.min(3.6,pinch.zoom*f.d/pinch.d));pan(pinch.origin,f.x-pinch.x,f.y-pinch.y);drawLater()}return}
    pointer={x:e.clientX,y:e.clientY};
    if(drag&&drag.id===e.pointerId){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
      if(drag.moved){pointer=null;if(drag.pan)pan(drag.origin,dx,dy);else{yaw=drag.yaw-dx*.009;pitch=Math.max(.17,Math.min(1.35,drag.pitch+dy*.007))}}}
    drawLater();
  };
  canvas.onpointerup=e=>{
    contacts.delete(e.pointerId);if(pinch){if(!contacts.size)pinch=null;return}
    if(!drag||drag.id!==e.pointerId)return;
    const click=!drag.moved&&!drag.pan;drag=null;if(e.pointerType!=='mouse'){pointer=null;drawLater()}if(!click)return;
    const hit=aim(e.clientX,e.clientY);if(!hit)return;
    if(hit.cab){handlers.select(hit.bay);return}
    if(building&&hit.xyz)handlers.edit(tool,hit.xyz);
  };
  canvas.onpointercancel=e=>{contacts.delete(e.pointerId);drag=null;if(!contacts.size)pinch=null;pointer=null;drawLater()};
  canvas.onpointerleave=()=>{pointer=null;drawLater()};
  const wheel=e=>{e.preventDefault();zoom=Math.max(.65,Math.min(3.6,zoom*Math.exp(-Math.sign(e.deltaY)*.10)));drawLater()};
  canvas.addEventListener('wheel',wheel,{passive:false});
  const observer=new ResizeObserver(drawLater);observer.observe(canvas);
  return {
    show(m,i,l,open){
      model=m;selected=i;building=l;drawerOpen=open;
      const state=JSON.stringify(m.world.blocks);if(state!==lastBlocks){rebuild(m.world.blocks);lastBlocks=state}
      const [x,z]=m.world.chest,y=m.world.chestY,turn=m.cab.turn,alongX=turn%2===0;
      const crowded=[-1,1].some(s=>locations.has([x+(alongX?s:0),y,z+(alongX?0:s)].join(',')));
      const width=Math.min(crowded?.94:1.85,Math.max(.86,m.cab.width/132));
      const ck=[m.cab.bays,m.cab.finish,width].join('/');
      if(ck!==lastChest){drawers=stage.cabinet(chest,m.cab,width);lastChest=ck}
      const first=locations.get([x,0,z].join(','));
      chest.position.set(x+.5,storey(y,first),z+.5);chest.rotation.y=-turn*Math.PI/2;
      chest.scale.y=locations.has([x,y+1,z].join(','))?Math.min(1,(storey(y+1,first)-storey(y,first))/1.10):1;
      drawers.forEach((g,j)=>{const out=drawerOpen&&j===selected;g.position.z=out?.28:0;g.userData.contents.visible=out&&m.items.some(it=>it.bay===j)});
      stage.guides.visible=building;drawLater();
    },
    tool(t){tool=t;drawLater()},zoomBy(d){zoom=Math.max(.65,Math.min(3.8,zoom+d*.25));drawLater()},
    reset(){beforeFocus=null;target.set(roomHome.x,roomHome.y,roomHome.z);yaw=roomHome.yaw;pitch=roomHome.pitch;zoom=1;drawLater()},
    face(){
      if(!beforeFocus)beforeFocus={target:target.clone(),yaw,pitch,zoom};
      target.copy(chest.position);target.y+=.62*chest.scale.y;yaw=.17+chest.rotation.y;pitch=.32;zoom=3.55;drawLater();
    },
    back(){if(beforeFocus){target.copy(beforeFocus.target);({yaw,pitch,zoom}=beforeFocus);beforeFocus=null;drawLater()}},
    dispose(){
      disposed=true;cancelAnimationFrame(frame);observer.disconnect();
      canvas.removeEventListener('wheel',wheel);
      canvas.oncontextmenu=canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onpointerleave=null;
      for(const mesh of [...build.visible,...build.picks])mesh.dispose();
      ghost.children[0].geometry.dispose();ghost.children[0].material.dispose();ghost.material.dispose();cube.dispose();
      stage.dispose();world.clear();renderer.dispose();
      queueMicrotask(()=>{if(!canvas.isConnected)renderer.forceContextLoss()});
    }
  };
}
