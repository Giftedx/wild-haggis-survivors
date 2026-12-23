/** The moor itself: ground, grass, water, sky, and the things that stand on it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRID_HALF, terrain, WATER_Y } from '../sim/terrain.ts';
import type { Place } from '../sim/terrain.ts';
import { cloudy, LOOKUP, MoorMap } from './bake.ts';
import { HEIGHT, heightTexture, lin, NOISE, PAINT, shared } from './glsl.ts';

export function paintedGeometry(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position!.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

/** The quickest picture has no last pass to grade it, so everything solid has to grade itself. This does nothing in the others. */
const GRADE = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
/** Drawn in this order so that whatever is in front hides the dear stuff behind it: folk, grass, ground, then sky. */
const ORDER = { grass: 1, ground: 2, sky: 3 } as const;
/** The ground is cut into this many squares a side, so the ones out of sight cost nothing. */
const TILES = 6;

/** Colour comes from the baked map. Contours, light and mist are worked out here, because they have to be sharp or to move. */
function ground(place: Place): { whole: THREE.BufferGeometry; map: { value: THREE.Texture | null }; tiles: THREE.Group } {
  const g = terrain(place);
  const n = 300;
  const geo = new THREE.PlaneGeometry(GRID_HALF * 2 - 2, GRID_HALF * 2 - 2, n, n).rotateX(-Math.PI / 2);
  const p = geo.attributes.position!;
  const nor = geo.attributes.normal!;
  const slope = new Float32Array(p.count);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, g.height(x, z));
    const gx = g.gradX(x, z);
    const gz = g.gradZ(x, z);
    v.set(-gx, 1, -gz).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
    slope[i] = Math.hypot(gx, gz);
  }
  geo.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1));
  const mat = new THREE.MeshLambertMaterial();
  const map: { value: THREE.Texture | null } = { value: null };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { uMoor: map, uCloudy: { value: cloudy } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlope; varying vec3 vW; varying float vSlope;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vSlope = aSlope;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vSlope; uniform vec3 uMist; uniform float uWinter;\n${NOISE}\n${LOOKUP}\n${PAINT}`)
      .replace('#include <color_fragment>', /* glsl */ `
        diffuseColor.rgb = moorAt(vW.xz).rgb;
        // Contour lines, as on the map.
        float hl = vW.y, fw = max(fwidth(hl), 1e-4);
        float line = 1.0 - smoothstep(0.6, 1.6, abs(fract(hl - 0.5) - 0.5) / fw);
        float bold = 1.0 - smoothstep(0.8, 2.2, abs(fract(hl/5.0 - 0.5) - 0.5)*5.0 / fw);
        float show = smoothstep(0.12, 0.3, vSlope) * step(0.5, hl);
        diffuseColor.rgb = mix(diffuseColor.rgb, uWinter > 0.5 ? ${lin(0x5f86b4)} : ${lin(0xf2c48a)}, (line*0.2 + bold*0.22) * show);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += paint(vW, vSlope);')
      .replace('#include <fog_fragment>', /* glsl */ `
        float low = smoothstep(1.3, -0.9, vW.y) * smoothstep(0.35, 0.75, cloudy(vW.xz*0.05 + vec2(uTime*0.02, uTime*0.011)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, low*0.3);
        #include <fog_fragment>`);
  };
  const tiles = new THREE.Group();
  const side = n / TILES;
  const all = geo.index!.array;
  for (let tj = 0; tj < TILES; tj++) {
    for (let ti = 0; ti < TILES; ti++) {
      const index = new Uint32Array(side * side * 6);
      const box = new THREE.Box3();
      for (let j = 0; j < side; j++) {
        const from = ((tj * side + j) * n + ti * side) * 6;
        index.set(all.subarray(from, from + side * 6), j * side * 6);
      }
      for (const i of index) box.expandByPoint(v.fromBufferAttribute(p, i));
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'aSlope']) g.setAttribute(k, geo.attributes[k]!);
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = ORDER.ground;
      tiles.add(mesh);
    }
  }
  return { whole: geo, map, tiles };
}

const PATCH = 66;
/** Tufts grow in squares this big. Only the squares in sight are drawn. */
const PLOT = 6.6;
/** The most squares a patch can touch. */
const PLOTS = (Math.ceil(PATCH / PLOT) + 1) ** 2;
interface Grass { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; focus: THREE.Vector2; plots: THREE.Vector4[]; per: { value: number } }

/** Every tuft works out its own place, size and turn from the number of its square and its number in it, so none are stored. */
function grass(place: Place, map: { value: THREE.Texture | null }): Grass {
  const blades = 7;
  const pos: number[] = [];
  const tip: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.5;
    const lean = 0.12 + (i % 3) * 0.09;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const bx = c * 0.08;
    const bz = s * 0.08;
    const w = 0.055;
    const h = 0.42 + ((i * 37) % 10) * 0.028;
    pos.push(bx - s * w, 0, bz + c * w, bx + s * w, 0, bz - c * w, bx + c * lean, h, bz + s * lean);
    tip.push(0, 0, 1);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  geo.instanceCount = 0;
  const focus = new THREE.Vector2();
  const plots = Array.from({ length: Math.ceil(PLOTS / 2) }, () => new THREE.Vector4());
  const per = { value: 1 };

  // A blade is too thin to need lighting dot by dot, so it is lit at its corners and only filled in after that.
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, lights: true, fog: true,
    uniforms: {
      ...THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]), ...shared,
      uHeight: { value: heightTexture(place) }, uFocus: { value: focus }, uPlots: { value: plots }, uPer: per, uMoor: map, uCloudy: { value: cloudy },
    },
    vertexShader: /* glsl */ `
      #include <common>
      uniform vec3 ambientLightColor;
      struct DirectionalLight { vec3 direction; vec3 color; };
      uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
      struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
      uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
      #if NUM_POINT_LIGHTS > 0
        struct PointLight { vec3 position; vec3 color; float distance; float decay; };
        uniform PointLight pointLights[NUM_POINT_LIGHTS];
      #endif
      attribute float aTip; uniform vec2 uFocus; uniform vec4 uPlots[${plots.length}]; uniform int uPer; uniform float uWinter; uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vCol;
      #if NUM_DIR_LIGHT_SHADOWS > 0
        struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
        uniform DirectionalLightShadow directionalLightShadows[NUM_DIR_LIGHT_SHADOWS];
        uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
        uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
      #endif
      ${NOISE}\n${HEIGHT}\n${LOOKUP}\n${PAINT}
      vec3 scatter(uvec3 v){
        v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
        return vec3(v >> 8u) / 16777216.0;
      }
      void main(){
        int plotAt = gl_InstanceID / uPer;
        vec4 two = uPlots[plotAt / 2];
        vec2 plot = plotAt % 2 == 0 ? two.xy : two.zw;
        vec3 luck = scatter(uvec3(ivec3(ivec2(plot) + 512, gl_InstanceID % uPer)));
        vec2 gp = (plot + luck.xy) * ${PLOT.toFixed(1)};
        vec3 root = vec3(gp.x, groundAt(gp), gp.y);
        // Off the edge of the screen? Then stop here.
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0);
        vec4 at = projectionMatrix * viewMatrix * vec4(root, 1.0);
        if (at.w < -1.0 || abs(at.x) > at.w + 3.0 || at.y > at.w + 3.0 || at.y < -at.w - 5.0) return;

        vec4 moor = moorAt(gp);
        float dx = groundAt(gp + vec2(0.5, 0.0)) - root.y, dz = groundAt(gp + vec2(0.0, 0.5)) - root.y;
        float slope = length(vec2(dx, dz)) * 2.0;
        float heath = uWinter > 0.5 ? 0.0 : moor.a;
        float size = (0.62 + luck.z*0.75) * mix(0.75, 1.25, cloudy(gp*0.23 + 2.0));
        size *= smoothstep(-0.62, -0.3, root.y) * (1.0 - smoothstep(0.62, 0.85, slope));
        if (uWinter > 0.5) size *= 0.25 + 0.95*moor.a * step(-0.6, root.y);
        vec2 ed = abs(gp - uFocus) / ${(PATCH / 2).toFixed(1)};
        size *= smoothstep(1.0, 0.86, max(ed.x, ed.y));
        if (size < 0.02) return;

        float ca = cos(luck.z*40.0), sa = sin(luck.z*40.0);
        vec3 b = position; b.xz = mat2(ca, -sa, sa, ca) * b.xz;
        b.xz *= mix(1.0, 1.7, heath); b.y *= mix(1.0, 0.72, heath);
        b *= size;
        float gust = sin(gp.x*0.32 + gp.y*0.21 + uTime*1.7) * 0.5 + sin(gp.x*0.9 - uTime*2.6)*0.25;
        b.xz += (vec2(0.16, 0.07) * (gust + 0.5) + uGust.xy * uGust.w * (0.3 + 0.12*gust)) * aTip * size;
        vec2 away = gp - uPlay.xz; float ad = length(away);
        float press = smoothstep(1.7, 0.3, ad) * step(abs(root.y - uPlay.y), 0.9);
        b.xz += normalize(away + 1e-3) * press * aTip * 0.5; b.y *= 1.0 - press*0.6;

        vec3 base = moor.rgb;
        vec3 top = mix(base*1.55 + ${lin(0x3a3410)}, mix(${lin(0x8f6aa4)}, ${lin(0xb989bd)}, luck.z), heath*0.8);
        if (uWinter > 0.5) top = mix(${lin(0xc9a964)}, ${lin(0xf2f0e6)}, luck.z);

        // It takes the light of the ground it grows from, or it would stand out against it.
        vec3 up = normalize(vec3(-dx, 0.5, -dz));
        vec3 n = normalize((viewMatrix * vec4(up, 0.0)).xyz);
        vec4 mv = viewMatrix * vec4(root + b, 1.0);
        vec3 light = ambientLightColor + mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.5 * dot(n, hemisphereLights[0].direction) + 0.5);
        float sun = max(dot(n, directionalLights[0].direction), 0.0);
        #if NUM_DIR_LIGHT_SHADOWS > 0
          vec4 sh = directionalShadowMatrix[0] * vec4(root + b + up * directionalLightShadows[0].shadowNormalBias, 1.0);
          sh.xyz /= sh.w;
          if (sh.x > 0.0 && sh.x < 1.0 && sh.y > 0.0 && sh.y < 1.0 && sh.z < 1.0) sun *= texture(directionalShadowMap[0], vec3(sh.xy, sh.z + directionalLightShadows[0].shadowBias));
        #endif
        light += directionalLights[0].color * sun;
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
            vec3 to = pointLights[i].position - mv.xyz;
            float far = length(to), cut = pointLights[i].distance;
            float fall = 1.0 / max(pow(far, pointLights[i].decay), 0.01);
            if (cut > 0.0) fall *= pow2(saturate(1.0 - pow4(far / cut)));
            light += pointLights[i].color * fall * max(dot(n, to / far), 0.0);
          }
        #endif
        vCol = mix(base*0.62, top, aTip) * light * RECIPROCAL_PI + min(paint(root, slope), vec3(1.6)) * (0.4 + 0.45*aTip);
        vCol = mix(vCol, fogColor, smoothstep(fogNear, fogFar, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main(){
        gl_FragColor = vec4(vCol, 1.0);
        ${GRADE}
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = ORDER.grass;
  return { mesh, focus, plots, per };
}

function water(place: Place): THREE.Mesh {
  const { loch } = place;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uSky: { value: new THREE.Color() }, uFogC: { value: new THREE.Color() } },
    transparent: true,
    vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vW; uniform float uTime; uniform vec3 uSky; uniform vec3 uFogC; uniform vec3 uRim; uniform vec4 uPlay; uniform float uWinter; uniform vec4 uGust;
      ${NOISE}
      // Distance to the nearest crack: the seams between scattered points.
      float crack(vec2 p){
        vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y); vec2 q = o + vec2(hash21(i + o), hash21(i + o + 31.7)) - f;
          float d = dot(q, q); if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
        return sqrt(b) - sqrt(a);
      }
      void main(){
        vec2 p = vW.xz;
        if (uWinter > 0.5) {
          float n = fbm(p*0.35);
          vec3 c = mix(${lin(0x3f7ea6)}, ${lin(0xa9d3e6)}, smoothstep(0.3, 0.75, n));
          c = mix(c, uSky, 0.3);
          c += ${lin(0xdff4ff)} * (smoothstep(0.05, 0.0, crack(p*0.23 + n))*0.55 + smoothstep(0.035, 0.0, crack(p*0.8 + 5.0))*0.16);
          c += uRim * smoothstep(0.66, 0.9, vnoise(p*vec2(0.6, 2.2)))*0.18;
          c = mix(c, ${lin(0xe6edf4)}, smoothstep(0.52, 0.72, fbm(p*0.2 + 9.0))*0.6);
          float dd = length(p - uPlay.xz);
          c += ${lin(0xffe2a0)} * (smoothstep(0.16, 0.05, abs(dd - 1.55))*0.6 + smoothstep(1.7, 0.4, dd)*0.16);
          gl_FragColor = vec4(c, 1.0);
          ${GRADE}
          return;
        }
        float r = fbm(p*0.7 + vec2(uTime*0.12, uTime*0.07)) + 0.5*fbm(p*2.1 - vec2(uTime*0.2, 0.0));
        float bands = smoothstep(0.62, 0.95, vnoise(p*vec2(1.1, 3.4) + vec2(uTime*0.5, r*3.0))) * smoothstep(0.35, 0.8, r);
        vec3 c = mix(${lin(0x16303f)}, uSky, 0.35 + 0.35*r);
        c += uRim * bands * 0.42;
        float d = length(p - uPlay.xz);
        c += uRim * 0.35 * smoothstep(0.09, 0.0, abs(fract(d*0.7 - uTime*1.6) - 0.5) - 0.02) * smoothstep(4.5, 0.6, d) * step(uPlay.y, -0.6);
        gl_FragColor = vec4(c, 0.86);
        ${GRADE}
      }`,
  });
  const m = new THREE.Mesh(new THREE.CircleGeometry(loch.r + (place.winter ? 0 : 3), 48).rotateX(-Math.PI / 2), mat);
  if (place.winter) m.scale.set(1, 1, 1 / 1.15);
  m.position.set(loch.x, WATER_Y + (place.winter ? 0.02 : 0), loch.z);
  return m;
}

function sky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() },
      uSunC: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: shared.uTime,
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vD; uniform vec3 uTop, uLow, uSun, uSunC; uniform float uNight, uTime;
      ${NOISE}
      void main(){
        vec3 d = normalize(vD); float h = max(d.y, 0.0);
        vec3 c = mix(uLow, uTop, pow(smoothstep(0.0, 0.62, h), 0.7));
        float s = max(dot(d, normalize(uSun)), 0.0);
        c += uSunC * (pow(s, 6.0)*0.35 + pow(s, 60.0)*0.6 + smoothstep(0.9988, 0.9993, s)*3.0);
        vec2 q = d.xz/(h + 0.12);
        float cl = fbm(q*vec2(0.7, 1.6) + uTime*0.008);
        c = mix(c, uLow*1.25 + uSunC*0.18, smoothstep(0.5, 0.8, cl)*0.55*smoothstep(0.02, 0.2, h));
        float st = step(0.9965, hash21(floor(q*70.0))) * smoothstep(0.1, 0.5, h);
        c += st * uNight * 0.9;
        float au = fbm(vec2(q.x*0.9 + sin(q.y*0.6 + uTime*0.06), uTime*0.05));
        float curtain = smoothstep(0.42, 0.7, au) * smoothstep(0.08, 0.25, h) * smoothstep(0.85, 0.3, h);
        c += mix(${lin(0x2fd6a0)}, ${lin(0x8a5cf0)}, smoothstep(0.2, 0.6, h)) * curtain * uNight * 0.55;
        gl_FragColor = vec4(c, 1.0);
        ${GRADE}
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = ORDER.sky;
  return m;
}

function wobbleRock(r: number, seed: number, sy = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.16 * Math.sin(x * 5 / r + seed) * Math.cos(z * 4 / r + seed * 2) + 0.1 * Math.sin(y * 6 / r + seed);
    p.setXYZ(i, x * k, y * k * sy, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function standing(place: Place): THREE.Mesh {
  const g = terrain(place);
  const snow = place.winter;
  const parts: THREE.BufferGeometry[] = [];
  for (const [i, o] of place.obstacles.entries()) {
    const y = g.height(o.x, o.z);
    if (o.kind === 'stone') {
      const h = 3 + (i % 3) * 0.7;
      const s = wobbleRock(0.85, i, 1).scale(0.95, h / 1.5, 0.55).rotateY(i * 1.7).rotateZ(((i % 3) - 1) * 0.07);
      parts.push(paintedGeometry(s.translate(o.x, y + h * 0.42, o.z), i % 2 ? 0x8c8a86 : 0x7c7d80));
    } else if (o.kind === 'pine') {
      const h = 6.5 + ((i * 7) % 5) * 0.7;
      const lean = ((i * 13) % 7) / 7 - 0.4;
      parts.push(paintedGeometry(new THREE.CylinderGeometry(0.14, 0.3, h, 6).translate(0, h / 2, 0).rotateZ(lean * 0.12).translate(o.x, y - 0.2, o.z), 0x8a4f35));
      for (let k = 0; k < 5; k++) {
        const a = k * 2.4 + i;
        const rr = 1.5 - k * 0.16;
        parts.push(
          paintedGeometry(
            wobbleRock(rr, i + k, 0.42).translate(o.x + Math.cos(a) * 0.9 - lean * h * 0.1, y + h * (0.62 + k * 0.1), o.z + Math.sin(a) * 0.9),
            snow ? (k % 2 ? 0x3c5650 : 0xe8eef4) : k % 2 ? 0x2f4a33 : 0x3b5a38,
          ),
        );
      }
    }
  }
  let s = 99;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 170; i++) {
    const a = rnd() * 6.283;
    const d = Math.sqrt(rnd()) * 96;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const y = g.height(x, z);
    if (y < -1.1) continue;
    const r = 0.18 + rnd() ** 3 * 0.75;
    parts.push(paintedGeometry(wobbleRock(r, i, 0.7).translate(x, y + r * 0.15, z), rnd() < 0.5 ? 0x8a857c : 0x6f6c69));
  }
  const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

function croft(place: Place): THREE.Group {
  const g = new THREE.Group();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number): THREE.BufferGeometry =>
    paintedGeometry(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  const roof = new THREE.CylinderGeometry(0.01, 2.75, 2.1, 4, 1).rotateY(Math.PI / 4).scale(1.75, 1, 1.02).translate(0, 3.3, 0);
  const parts = [
    box(6.2, 2.5, 3.6, 0, 1.1, 0, 0xe9e2d2),
    paintedGeometry(roof, place.winter ? 0xeaf0f6 : 0x7c6a45),
    box(0.7, 1.7, 0.7, -2.6, 4, 0, 0xcfc6b4),
    box(0.7, 1.4, 0.7, 2.6, 3.9, 0, 0xcfc6b4),
    box(0.95, 1.8, 0.12, 0, 0.85, 1.83, 0xb3224a),
    box(0.3, 0.3, 3, 4.4, 0.4, 0.6, 0x6a4a30),
  ];
  for (let i = 0; i < 14; i++) parts.push(paintedGeometry(wobbleRock(0.45, i, 0.8).translate(-5.4 + i * 0.86, 0.15, 4.2 + Math.sin(i) * 0.12), 0x86827a));
  const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc36b).multiplyScalar(2.2) });
  for (const x of [-1.9, 1.9]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.8), lit);
    w.position.set(x, 1.35, 1.82);
    g.add(w);
  }
  const lamp = new THREE.PointLight(0xffa850, 30, 14, 1.8);
  lamp.position.set(0, 2, 4);
  g.add(lamp);
  g.position.set(place.croft.x, terrain(place).height(place.croft.x, place.croft.z), place.croft.z);
  g.rotation.y = place.croft.angle;
  return g;
}

export interface Cairn { flame: THREE.Mesh; beam: THREE.Mesh; top: THREE.Vector3 }
function cairns(place: Place, root: THREE.Group): Cairn[] {
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime },
    vertexShader: 'varying float vH; varying vec3 vN; varying vec3 vV; void main(){ vH = uv.y; vec4 m = modelViewMatrix*vec4(position,1.0); vN = normalMatrix*normal; vV = -m.xyz; gl_Position = projectionMatrix*m; }',
    fragmentShader: 'varying float vH; varying vec3 vN; varying vec3 vV; uniform float uTime; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 3.0); float a = pow(1.0 - vH, 2.0) * (0.8 + 0.2*sin(uTime*2.0 - vH*9.0)); gl_FragColor = vec4(vec3(1.0, 0.66, 0.28)*a*e*0.55, 1.0); }',
  });
  return place.hills.map((h, i) => {
    const y = terrain(place).height(h.x, h.z);
    const parts: THREE.BufferGeometry[] = [];
    let at = 0;
    for (let k = 0; k < 6; k++) {
      const r = 1.05 - k * 0.15;
      const n = k < 4 ? 5 - k : 1;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * 6.283 + k;
        const d = n > 1 ? r * 0.62 : 0;
        parts.push(paintedGeometry(wobbleRock(r * 0.62, i * 9 + k * 3 + j, 0.62).translate(Math.cos(a) * d, at + 0.2, Math.sin(a) * d), (j + k) % 2 ? 0xa09a8e : 0x827d76));
      }
      at += 0.44 - k * 0.02;
    }
    const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.position.set(h.x, y, h.z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 1.7, 7, 4).translate(0, 0.8, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a30).multiplyScalar(2.4), transparent: true, opacity: 0.9 }),
    );
    flame.position.set(h.x, y + at, h.z);
    flame.visible = false;
    root.add(flame);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 26, 24, 1, true).translate(0, 13, 0), beamMat);
    beam.position.set(h.x, y + at - 0.3, h.z);
    root.add(beam);
    return { flame, beam, top: new THREE.Vector3(h.x, y + at + 0.6, h.z) };
  });
}

interface Mood { sun: number; power: number; dir: [number, number, number]; high: number; low: number; fill: number; fog: number; top: number; rim: number; mist: number; night: number }
const MOODS: readonly Mood[] = [
  { sun: 0xffc27a, power: 4.1, dir: [-0.8, 0.62, 0.42], high: 0xa9b8e0, low: 0x6a5a3a, fill: 1.55, fog: 0xe7b58c, top: 0x6f93c4, rim: 0xffd39a, mist: 0xf0c6a4, night: 0 },
  { sun: 0xff8f52, power: 3.9, dir: [-0.88, 0.4, 0.3], high: 0x9a8fd0, low: 0x7a5660, fill: 2.0, fog: 0xd08a80, top: 0x4d5a9c, rim: 0xffb070, mist: 0xdf9d96, night: 0.05 },
  { sun: 0xe8748a, power: 2.6, dir: [-0.8, 0.36, 0.1], high: 0x7f86d8, low: 0x5a4c6c, fill: 2.2, fog: 0x7d5f8f, top: 0x2b3170, rim: 0xff9db0, mist: 0x9a78a6, night: 0.45 },
  { sun: 0xaac4ff, power: 2.5, dir: [0.45, 0.8, -0.35], high: 0x6f8be0, low: 0x33405c, fill: 1.8, fog: 0x34456f, top: 0x0f1a42, rim: 0xb9d2ff, mist: 0x5d78a8, night: 1 },
  { sun: 0xffd9a0, power: 4.4, dir: [0.85, 0.5, 0.3], high: 0xbcd0f2, low: 0x7a6a50, fill: 1.8, fog: 0xf4cfae, top: 0x7fb0dc, rim: 0xffe6b8, mist: 0xffdcc0, night: 0 },
];
/** Up in the corrie it starts pale, pinks, and goes blue. */
const COLD: readonly Mood[] = [
  { sun: 0xffdcb0, power: 3.0, dir: [-0.8, 0.55, 0.42], high: 0x9db8ea, low: 0x7f8ea8, fill: 1.5, fog: 0xc3d2e6, top: 0x5f8cc4, rim: 0xffe6c4, mist: 0xdfe8f2, night: 0 },
  { sun: 0xffab86, power: 2.7, dir: [-0.88, 0.36, 0.3], high: 0x8c9ce0, low: 0x7c7696, fill: 1.6, fog: 0xc4a6c0, top: 0x4a62a8, rim: 0xffc0a0, mist: 0xd9c0d2, night: 0.1 },
  { sun: 0xb58cd0, power: 1.7, dir: [-0.7, 0.42, 0.1], high: 0x6f80d2, low: 0x4c5a86, fill: 1.55, fog: 0x5c66a2, top: 0x222c6c, rim: 0xd0b4ff, mist: 0x8a94c8, night: 0.65 },
  { sun: 0xa8d0ff, power: 1.6, dir: [0.45, 0.8, -0.35], high: 0x5c84dc, low: 0x33507c, fill: 1.35, fog: 0x263a6a, top: 0x0a1440, rim: 0xb4e4ff, mist: 0x5a7cb4, night: 1.5 },
  { sun: 0xffe0b0, power: 3.4, dir: [0.85, 0.5, 0.3], high: 0xa8c6f4, low: 0x8c94a4, fill: 1.5, fog: 0xf2d9c4, top: 0x74a8dc, rim: 0xfff0cc, mist: 0xfbe8dc, night: 0 },
];

/** Falling snow: a box of flakes that goes wherever you do. */
function snowfall(n: number): THREE.Points {
  const p = new Float32Array(n * 3);
  let s = 3;
  for (let i = 0; i < p.length; i++) p[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: shared.uTime, uGust: shared.uGust, uAt: { value: new THREE.Vector3() }, uBlow: { value: new THREE.Vector2() }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uPx; uniform vec3 uAt; uniform vec2 uBlow; uniform vec4 uGust; varying float vA;
      void main(){
        const vec3 box = vec3(56.0, 24.0, 56.0);
        vec3 p = position * box;
        float sway = position.x*40.0 + uTime*(0.6 + position.y);
        p += vec3(uBlow.x + sin(sway)*0.6, -uTime*(1.6 + position.z*1.6), uBlow.y + cos(sway)*0.6);
        p = mod(p - uAt + box*0.5, box) - box*0.5 + uAt;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.09 + position.y*0.11) * uPx / -mv.z, 1.0, 14.0);
        vA = (0.4 + 0.5*position.x) * smoothstep(3.0, 9.0, -mv.z);
      }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5)*2.0; gl_FragColor = vec4(vec3(1.05), vA*smoothstep(1.0, 0.3, d)); }',
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 7;
  return pts;
}

export class World {
  readonly place: Place;
  private readonly snow: THREE.Points | null;
  readonly root = new THREE.Group();
  readonly cairns: Cairn[];
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private readonly dome = sky();
  private readonly loch: THREE.Mesh;
  private readonly grass: Grass;
  private readonly map: MoorMap;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly fires = [0, 1].map(() => new THREE.PointLight(0xff8a30, 0, 26, 1.6));
  readonly fog = new THREE.Fog(0xffffff, 40, 125);
  readonly dir = new THREE.Vector3();

  constructor(place: Place, renderer: THREE.WebGLRenderer) {
    this.place = place;
    this.renderer = renderer;
    const land = ground(place);
    this.map = new MoorMap(land.whole, matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
    land.map.value = this.map.target.texture;
    this.bake();
    this.grass = grass(place, land.map);
    this.loch = water(place);
    this.snow = place.winter ? snowfall(1500) : null;
    if (this.snow) this.root.add(this.snow);
    this.root.add(land.tiles, this.grass.mesh, this.loch, this.dome, standing(place), croft(place), this.fill, this.sun, this.sun.target, ...this.fires);
    this.cairns = cairns(place, this.root);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -34;
    c.right = c.top = 34;
    c.near = 1;
    c.far = 130;
  }

  setDetail(high: boolean): void {
    const across = high ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== across) {
      this.sun.shadow.mapSize.setScalar(across);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.grass.per.value = high ? 240 : 130;
  }

  /** Has to be done again if the graphics card forgets everything. */
  bake(): void {
    this.map.draw(this.renderer, this.place.winter);
  }

  /** `mood` runs 0 (golden hour) to 3 (night), and 4 is the morning after. */
  setMood(mood: number): void {
    const all = this.place.winter ? COLD : MOODS;
    const i = Math.min(all.length - 2, Math.floor(mood));
    const a = all[i]!;
    const b = all[i + 1]!;
    const f = mood - i;
    const mix = (t: THREE.Color, k: 'sun' | 'high' | 'low' | 'fog' | 'top' | 'rim' | 'mist'): THREE.Color => t.set(a[k]).lerp(tmp.set(b[k]), f);
    mix(this.sun.color, 'sun');
    this.sun.intensity = a.power + (b.power - a.power) * f;
    this.dir.set(a.dir[0] + (b.dir[0] - a.dir[0]) * f, a.dir[1] + (b.dir[1] - a.dir[1]) * f, a.dir[2] + (b.dir[2] - a.dir[2]) * f).normalize();
    mix(this.fill.color, 'high');
    mix(this.fill.groundColor, 'low');
    this.fill.intensity = a.fill + (b.fill - a.fill) * f;
    mix(this.fog.color, 'fog');
    mix(shared.uRim.value, 'rim');
    mix(shared.uMist.value, 'mist');
    const u = (this.dome.material as THREE.ShaderMaterial).uniforms;
    mix(u.uTop!.value as THREE.Color, 'top');
    (u.uLow!.value as THREE.Color).copy(this.fog.color);
    (u.uSunC!.value as THREE.Color).copy(this.sun.color);
    (u.uSun!.value as THREE.Vector3).copy(this.dir).setY(this.dir.y * 0.45);
    u.uNight!.value = a.night + (b.night - a.night) * f;
    const w = (this.loch.material as THREE.ShaderMaterial).uniforms;
    (w.uSky!.value as THREE.Color).copy(u.uTop!.value as THREE.Color).lerp(this.fog.color, 0.5);
  }

  /** `blow` is how far the wind has carried things so far. */
  flakes(at: THREE.Vector3, blow: THREE.Vector2, px: number): void {
    if (!this.snow) return;
    const u = (this.snow.material as THREE.ShaderMaterial).uniforms;
    (u.uAt!.value as THREE.Vector3).copy(at).y += 8;
    (u.uBlow!.value as THREE.Vector2).copy(blow);
    u.uPx!.value = px;
  }

  follow(x: number, y: number, z: number, camera: THREE.Vector3): void {
    this.dome.position.copy(camera);
    // Snap the shadow camera to its own texels, or every edge shimmers as you run.
    const step = 68 / this.sun.shadow.mapSize.x * 4;
    const sx = Math.round(x / step) * step;
    const sz = Math.round((z - 4) / step) * step;
    this.sun.target.position.set(sx, y, sz);
    this.sun.position.copy(this.dir).multiplyScalar(62).add(this.sun.target.position);
  }

  /** Picks out the squares of grass that `view` can see. */
  mow(x: number, z: number, view: THREE.Frustum): void {
    const { mesh, focus, plots, per } = this.grass;
    const g = terrain(this.place);
    focus.set(x, z - 5);
    let n = 0;
    const [i0, i1] = [Math.floor((focus.x - PATCH / 2) / PLOT), Math.floor((focus.x + PATCH / 2) / PLOT)];
    const [j0, j1] = [Math.floor((focus.y - PATCH / 2) / PLOT), Math.floor((focus.y + PATCH / 2) / PLOT)];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = (i + 0.5) * PLOT;
        const cz = (j + 0.5) * PLOT;
        // Wide enough to take in the slope across it and the grass on top.
        ball.center.set(cx, g.height(cx, cz), cz);
        ball.radius = PLOT * 0.71 * Math.hypot(1, g.gradX(cx, cz), g.gradZ(cx, cz)) + 1.6;
        if (!view.intersectsSphere(ball)) continue;
        const v = plots[n >> 1]!;
        if (n++ % 2) { v.z = i; v.w = j; } else { v.x = i; v.y = j; }
      }
    }
    mesh.geometry.instanceCount = n * per.value;
    mesh.visible = n > 0;
  }

  burn(lit: readonly boolean[], heat: readonly number[], time: number, x: number, z: number): void {
    const hot: { d: number; i: number }[] = [];
    this.cairns.forEach((c, i) => {
      const k = lit[i] ? 0.55 + Math.min(1, heat[i]! / 6) * 0.9 : 0;
      c.flame.visible = k > 0;
      c.beam.visible = !lit[i];
      c.flame.scale.set(k * (0.9 + 0.15 * Math.sin(time * 17 + i)), k * (1 + 0.2 * Math.sin(time * 11 + i * 2)), k);
      c.flame.rotation.y = time * 3;
      if (lit[i]) hot.push({ d: Math.hypot(c.top.x - x, c.top.z - z), i });
    });
    hot.sort((a, b) => a.d - b.d);
    this.fires.forEach((l, n) => {
      const h = hot[n];
      l.intensity = h ? 52 * (0.55 + Math.min(1, heat[h.i]! / 6)) * (0.9 + 0.1 * Math.sin(time * 19)) : 0;
      if (h) l.position.copy(this.cairns[h.i]!.top).y += 1.2;
    });
  }
}
const tmp = new THREE.Color();
const ball = new THREE.Sphere();
