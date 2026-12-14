import * as T from 'three';
import { mediaUrl } from '../runtime';
import type { FloorPlan } from './floorPlan';
import { wallBlocks, type Wall } from './walls';

// Bake a small, bounded volume once per floor plan, in the local metric
// coordinates of the structure. R tracks nearby solid surfaces, G the daylight
// admitted by the actual exterior openings. This is independent of the camera.
function lightVolume(plan: FloorPlan, walls: Wall[], centre: T.Vector3) {
  const half = (plan.thickness ?? 0.12) / 2;
  const width = plan.width * plan.scale,
    depth = plan.height * plan.scale;
  const extent = new T.Vector3(width + 1.2, plan.ceiling + 1.2, depth + 1.2);
  // Bound the work for large or very detailed drawings as well as the GPU upload.
  const budget = Math.min(400000, 12e6 / (1 + walls.length + (plan.openings?.length ?? 0) * 3));
  const step = Math.max(
    0.075,
    extent.x / 135,
    extent.z / 135,
    Math.cbrt((extent.x * extent.y * extent.z) / budget),
  );
  const size = extent
    .clone()
    .divideScalar(step)
    .ceil()
    .max(new T.Vector3(2, 2, 2));
  const count = size.x * size.y * size.z;
  const shadeX = new Float32Array(count),
    shadeZ = new Float32Array(count),
    sky = new Float32Array(count);
  const scale = extent.clone().divide(size);
  for (const wall of walls) {
    const [ax, az] = wall.a;
    const dx = (wall.b[0] - ax) / wall.length,
      dz = (wall.b[1] - az) / wall.length;
    const blocks = wallBlocks(wall, plan.ceiling, 2 * half);
    const portals = wall.sides.length === 1 ? wall.holes : [];
    const range = portals.length ? 5 : 1.45;
    const spanX = Math.min(ax, wall.b[0]) - range,
      spanZ = Math.min(az, wall.b[1]) - range;
    const limitX = Math.max(ax, wall.b[0]) + range,
      limitZ = Math.max(az, wall.b[1]) + range;
    for (let iz = 0; iz < size.z; iz++) {
      const z = (iz + 0.5) * scale.z - 0.6;
      if (z < spanZ || z > limitZ) continue;
      for (let ix = 0; ix < size.x; ix++) {
        const x = (ix + 0.5) * scale.x - 0.6;
        if (x < spanX || x > limitX) continue;
        const u = (x - ax) * dx + (z - az) * dz;
        const v = Math.max(0, Math.abs((x - ax) * dz - (z - az) * dx) - half);
        if (v > range) continue;
        for (let iy = 0; iy < size.y; iy++) {
          const y = (iy + 0.5) * scale.y - 0.6;
          const index = ix + size.x * (iy + iz * size.y);
          if (v < 1.25) {
            let nearest = 1.25 ** 2;
            for (const b of blocks) {
              const a = Math.max(0, b.x0 - u, u - b.x1),
                h = Math.max(0, b.y0 - y, y - b.y1);
              nearest = Math.min(nearest, a * a + h * h + v * v);
            }
            // A T junction splits one surface into several wall segments.
            // Accumulate the nearest contribution per axis, not once per segment.
            const falloff = (1 - Math.sqrt(nearest) / 1.25) ** 3;
            shadeX[index] = Math.max(shadeX[index], falloff * dx * dx);
            shadeZ[index] = Math.max(shadeZ[index], falloff * dz * dz);
          }
          for (const { from, opening: o } of portals) {
            const a = Math.max(0, from - u, u - from - o.width),
              h = Math.max(0, o.sill - y, y - o.sill - o.height);
            const d = Math.sqrt(a * a + v * v + h * h);
            sky[index] += Math.min(1, Math.sqrt(o.width * o.height) * 0.5) * Math.max(0, 1 - d / 5) ** 3;
          }
        }
      }
    }
  }
  const bytes = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    bytes[i * 4] = Math.min(255, (shadeX[i] + shadeZ[i]) * 85);
    bytes[i * 4 + 1] = Math.min(255, sky[i] * 220);
  }
  const field = new T.Data3DTexture(bytes, size.x, size.y, size.z);
  field.minFilter = field.magFilter = T.LinearFilter;
  field.needsUpdate = true;
  const interior = { value: 0 };
  function apply(material: T.MeshStandardMaterial, wall: boolean) {
    material.customProgramCacheKey = () => (wall ? 'wall-daylight' : 'floor-daylight');
    material.onBeforeCompile = (shader) => {
      shader.uniforms.fpCenter = { value: centre };
      shader.uniforms.fpVolume = { value: field };
      shader.uniforms.fpExtent = { value: extent };
      shader.uniforms.fpInside = interior;
      shader.uniforms.fpHeight = { value: plan.ceiling };
      shader.vertexShader =
        'varying vec3 fpPosition; uniform vec3 fpCenter;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
       #include <project_vertex>
       vec4 fpLocal = vec4(transformed, 1.);
       #ifdef USE_INSTANCING
         fpLocal = instanceMatrix * fpLocal;
       #endif
       fpPosition = (modelMatrix * fpLocal).xyz + fpCenter;
      `,
        );
      shader.fragmentShader =
        `
        varying vec3 fpPosition;
        uniform highp sampler3D fpVolume;
        uniform vec3 fpExtent;
        uniform float fpInside, fpHeight;
      ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec3 fn = inverseTransformDirection(normal, viewMatrix);
        vec3 q = (fpPosition + .6 + fn * .14) / fpExtent;
        vec2 field = texture(fpVolume, q).rg;
        float contact = max(0., 3.*field.r - ${wall ? '0.70' : '0.'});
        float height = clamp(fpPosition.y/fpHeight,0.,1.);
        float vertical = min(fpPosition.y, (fpHeight - fpPosition.y) + 5.*(1.-fpInside));
        float base = (1.-abs(fn.y)) * exp(-max(0.,vertical)*5.);
        float ao = max(.48, 1.-.35*contact-.235*base);
        float windowLight = field.g;
        vec3 indirect = vec3(1.00,1.06,1.145)*(1.01+.18*height+.18*abs(fn.x)+.12*(fn.z-fn.x));
        indirect += vec3(.79,.87,.92)*windowLight;
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        outgoingLight *= mix(vec3(1.),indirect,fpInside)*mix(.48+.52*ao,ao,fpInside);
        outgoingLight += grain*.012;
        #include <opaque_fragment>
      `,
        );
    };
  }
  return { apply, interior, field };
}

// The same local panorama as the lakehouse provides a distant horizon only.
// The floor plan, wall reveals and all shadows remain live geometry.
export function daylight(plan: FloorPlan, walls: Wall[], centre: T.Vector3, draw: () => void) {
  const volume = lightVolume(plan, walls, centre);
  let disposed = false;
  const sky = new T.SphereGeometry(1, 40, 24);
  const lake = new T.TextureLoader().load(mediaUrl('/assets/house/view.webp'), () => {
    if (disposed) return;
    surface.uniforms.ready.value = 1;
    draw();
  });
  lake.flipY = false;
  const surface = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { panorama: { value: lake }, ready: { value: 0 } },
    vertexShader: `
    varying vec3 ray;
    void main(){
      ray=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `,
    fragmentShader: `
    varying vec3 ray;
    uniform float ready;
    uniform sampler2D panorama;
    void main(){
      vec3 r=normalize(ray);
      vec2 uv=vec2(atan(r.x,-r.z)*.52+.49,.50-asin(clamp(r.y,-.99,.99))*.93);
      uv.x=1.-abs(mod(uv.x,2.)-1.);
      vec3 environment=mix(texture2D(panorama,uv,1.6).rgb,vec3(.76,.76,.59),smoothstep(.89,1.04,uv.y));
      vec3 daylight=mix(vec3(.9,.93,.94),pow(environment,vec3(1.8))*.94+.105,ready);
      gl_FragColor=vec4(daylight,1.);
      #include <colorspace_fragment>
    }`,
  });
  const dome = new T.Mesh(sky, surface);
  dome.position.y = 1.6 - centre.y;
  dome.scale.setScalar(Math.max(44, Math.hypot(plan.width, plan.height) * plan.scale * 1.32));
  dome.visible = false;
  dome.renderOrder = -2;
  return {
    dome,
    apply: volume.apply,
    walk(yes: boolean) {
      dome.visible = yes;
      volume.interior.value = yes ? 1 : 0;
    },
    dispose() {
      disposed = true;
      sky.dispose();
      surface.dispose();
      volume.field.dispose();
      lake.dispose();
    },
  };
}
