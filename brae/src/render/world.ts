/** The moor itself: ground, grass, water, sky, and the things that stand on it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRID_HALF, terrain, WATER_Y, WORLD_R } from '../sim/terrain.ts';
import type { Place } from '../sim/terrain.ts';
import { cloudy, LOOKUP, MoorMap } from './bake.ts';
import { burns, gates, plan, verge } from './tracks.ts';
import { HEIGHT, heightTexture, lin, NOISE, PAINT, shared } from './glsl.ts';
import { Heap, shape } from './heap.ts';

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

// Broken shoulders on the hill behind the title. Both the grass roots and the
// ground use this relief. Keep the summit, the runner and all playable heights fixed.
const SHOULDERS = /* glsl */ `
  uniform float uTitle;
  float shoulders(vec2 p) {
    if (uTitle < 0.5) return 0.0;
    vec2 q = p - uHill[0].xy;
    float r = length(q);
    float rim = smoothstep(2.0, 4.6, r) * (1.0 - smoothstep(0.56, 0.92, r / max(uHill[0].z, 0.01)));
    rim *= smoothstep(2.0, 4.5, length(p - uPlay[0].xz));
    return rim * (0.48*sin(q.x*0.8 + q.y*0.61) + 0.27*cos(q.x*1.54 - q.y*0.4) + 0.15*sin(q.y*2.3));
  }
`;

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
    // Break the distant skyline into crags. Keep every playable height
    // and the approaches to the gates on the simulation's exact grid.
    const edge = Math.max(0, Math.min(1, (Math.sqrt(x * x + z * z) - WORLD_R - 8) / 26));
    const ridge = edge > 0 ? 3.5 * Math.sin(x * 0.21 + z * 0.33)
      + 1.6 * Math.sin(z * 0.47 - x * 0.63) + 0.6 * Math.sin(x * 1.9 + z * 1.4) : 0;
    p.setY(i, g.height(x, z) + ridge * edge * edge);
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
      .replace('#include <common>', `#include <common>
        attribute float aSlope; varying vec3 vW; varying float vSlope;
        uniform vec4 uHill[2], uPlay[2];
        ${SHOULDERS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += shoulders(position.xz); vW = transformed; vSlope = aSlope;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vSlope; uniform vec3 uMist; uniform float uWinter, uTidal, uSea, uTitle;\n${NOISE}\n${LOOKUP}\n${PAINT}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec4 turf = moorAt(vW.xz);
        diffuseColor.rgb = turf.rgb;
        // Close-up velvety peat/turf micro-grain so hills never look blurry-plastic up close.
        float grain = cloudy(vW.xz * 4.8) * 0.55 + cloudy(vW.xz * 14.5) * 0.45;
        float fine = cloudy(vW.xz * 29.0);
        diffuseColor.rgb *= 0.85 + 0.28 * grain + (fine - 0.5) * (0.08 + uTitle * 0.14);
        // Subtle warm sunlit ridge lift vs cooler valley hollows so elevation reads intuitively.
        if (uWinter < 0.5 && uTidal < 0.5) {
          float hi = smoothstep(2.0, 7.8, vW.y);
          float lo = 1.0 - smoothstep(-0.5, 1.8, vW.y);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.07, 1.03, 0.94), hi * 0.55);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.91, 0.94, 1.04), lo * 0.45);
        }
        // Fine gravel in the wheel tracks, softer at a distance.
        if (turf.a < 0.2) {
          float stone = cloudy(vW.xz*8.0);
          diffuseColor.rgb *= 0.75 + 0.5*stone + 0.3*smoothstep(0.72, 0.83, stone);
        }
        // The sand stays wet a while after the sea has been over it, with fine damp shingle grain.
        if (uTidal > 0.5) {
          float damp = (1.0 - smoothstep(uSea + 0.05, uSea + 0.52, vW.y)) * (1.0 - smoothstep(0.8, 1.35, vW.y));
          float shingle = 0.88 + 0.24 * cloudy(vW.xz * 10.5);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.64, 0.64, 0.66) * shingle, damp);
        }
        // Where it is too steep for grass, the bare side of the hill: worn into shelves, with loose bits showing.
        float bare = smoothstep(0.5, 0.85, vSlope) * step(0.4, vW.y);
        if (bare > 0.0) {
          float shelf = cloudy(vec2((vW.x + vW.z)*0.12, vW.y*1.5 + cloudy(vW.xz*0.35)*1.2));
          float grit = cloudy(vW.xz*2.3 + vW.y);
          diffuseColor.rgb *= 1.0 + bare*((shelf - 0.5)*0.75 + (grit - 0.5)*0.5);
        }
        if (uTitle > 0.5) {
          float fleck = cloudy(vW.xz * 2.2);
          float ribs = cloudy(vW.xz * vec2(0.52,0.28) + vW.y * 0.36);
          float rock = smoothstep(0.66, 0.84, ribs + fleck*0.22) * smoothstep(0.32,0.6,vSlope);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19,0.165,0.16) * (0.52 + fleck), rock*0.78);
        }
        // Contour lines, as on an Ordnance Survey map: crisp 5m index contours + finer 1m lines.
        float hl = vW.y, fw = max(fwidth(hl), 1e-4);
        float line = 1.0 - smoothstep(0.55, 1.5, abs(fract(hl - 0.5) - 0.5) / fw);
        float bold = 1.0 - smoothstep(0.75, 2.0, abs(fract(hl/5.0 - 0.5) - 0.5)*5.0 / fw);
        float show = (1.0 - uTitle) * smoothstep(0.11, 0.28, vSlope) * step(0.5, hl);
        vec3 contourCol = uWinter > 0.5 ? ${lin(0x406ea8)} : ${lin(0xf6cf92)};
        diffuseColor.rgb = mix(diffuseColor.rgb, contourCol, (line*0.22 + bold*0.32) * show);`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= overcast(vW.xz);
        // Subtle sunlit snow crystal sparkle in the corrie.
        if (uWinter > 0.5) {
          float sp = smoothstep(0.92, 0.99, cloudy(vW.xz * 19.0 + uTime * 0.04) * cloudy(vW.xz * 27.0 - 3.0));
          reflectedLight.directDiffuse += vec3(0.55, 0.65, 0.8) * sp * (1.0 - uTitle * 0.5);
        }`)
      .replace('#include <emissivemap_fragment>', 'if (uTitle < 0.5 && vW.y > uSea - 0.35) totalEmissiveRadiance += paint(vW, vSlope);')
      .replace('#include <fog_fragment>', /* glsl */ `
        float low = (1.0 - smoothstep(-0.9, 1.45, vW.y)) * smoothstep(0.32, 0.74, cloudy(vW.xz*0.048 + vec2(uTime*0.02, uTime*0.011)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, low*(uTidal > 0.5 ? 0.12 : uWinter > 0.5 ? 0.28 : 0.38));
        #include <fog_fragment>
        // Layered Highland bens: misty violet-slate valley skirts rising to cool ridge silhouettes.
        float distRim = smoothstep(95.0, 124.0, length(vW.xz));
        float crag = smoothstep(8.0, 28.0, vW.y) * distRim;
        float ridgeSun = smoothstep(14.0, 30.0, vW.y) * distRim * cloudy(vW.xz * 0.09);
        gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.64, 0.71, 0.92), crag);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist * 1.05, ridgeSun * 0.22);`);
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
      // Each corner once, not once for each of the six triangles round it.
      for (let j = tj * side; j <= (tj + 1) * side; j++) for (let i = ti * side; i <= (ti + 1) * side; i++) box.expandByPoint(v.fromBufferAttribute(p, j * (n + 1) + i));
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
      attribute float aTip; uniform vec2 uFocus; uniform vec4 uPlots[${plots.length}]; uniform int uPer; uniform float uWinter, uTidal; uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vCol;
      #if NUM_DIR_LIGHT_SHADOWS > 0
        struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
        uniform DirectionalLightShadow directionalLightShadows[NUM_DIR_LIGHT_SHADOWS];
        uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
        uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
      #endif
      ${NOISE}\n${HEIGHT}\n${LOOKUP}\n${PAINT}
      ${SHOULDERS}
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

        // Off the edge of the screen? Then stop here.
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0);
        vec2 ed = abs(gp - uFocus) / ${(PATCH / 2).toFixed(1)};
        float perimeter = max(ed.x, ed.y);
        if (perimeter >= 1.0) return;
        vec3 root = vec3(gp.x, groundAt(gp), gp.y);
        vec4 at = projectionMatrix * viewMatrix * vec4(root, 1.0);
        if (at.w < -1.0 || abs(at.x) > at.w + 3.0 || at.y > at.w + 3.0 || at.y < -at.w - 5.0) return;

        vec4 moor = moorAt(gp);
        float grows = smoothstep(0.04, 0.22, moor.a);
        // Bare track and water. Skip two height samples and the wind field.
        if (grows == 0.0) return;
        moor.a = max(0.0, moor.a - 0.25) / 0.75;
        float dx = groundAt(gp + vec2(0.5, 0.0)) - root.y, dz = groundAt(gp + vec2(0.0, 0.5)) - root.y;
        float slope = length(vec2(dx, dz)) * 2.0;
        float heath = uWinter > 0.5 ? 0.0 : moor.a;
        float size = (0.62 + luck.z*0.75) * mix(0.75, 1.25, cloudy(gp*0.23 + 2.0));
        size *= (uTidal > 0.5 ? smoothstep(0.8, 1.35, root.y) * 1.12 : smoothstep(-0.62, -0.3, root.y)) * (1.0 - smoothstep(0.62, 0.85, slope));
        if (uWinter > 0.5) size *= 0.25 + 0.95*moor.a * step(-0.6, root.y);
        size *= grows * (1.0 - smoothstep(0.86, 1.0, perimeter));
        if (uTitle > 0.5) {
          root.y += shoulders(gp);
          // Leave short turf in the sightline to his feet and loose tussocks either side.
          vec2 ray = uPlay[0].xz - cameraPosition.xz;
          vec2 fromEye = gp - cameraPosition.xz;
          float along = clamp(dot(fromEye, ray) / max(dot(ray, ray), 0.01), 0.0, 1.0);
          float gap = length(fromEye - ray * along);
          float tuft = smoothstep(0.23, 0.74, cloudy(gp * 1.4));
          size *= mix(0.39, 1.08, smoothstep(0.46, 1.62, gap)) * (0.45 + 0.72*tuft);
        }
        if (size < 0.02) return;

        // Lay down the grass along each active lap so tall heather cannot
        // hide an arrow. Use the same contour distance as the ground paint.
        float lane = 0.0;
        for (int i = 0; i < 2; i++) {
          if (i == 1 && uPair < 0.5) break;
          vec4 hill = uHill[i];
          if (hill.w < 0.01) continue;
          vec2 gap = gp - hill.xy;
          float edge = dot(gap,gap) / (hill.z*hill.z);
          if (edge > 1.28) continue;
          float off = abs(root.y-uPlay[i].y) / max(slope, 0.16);
          lane = max(lane, hill.w * (1.0-smoothstep(0.75,1.32,off)) * (1.0-smoothstep(0.98,1.28,edge)));
        }
        // A fully trodden lane is bare. A tiny surviving tuft still got
        // the full shove from the runner and streaked across the arrows.
        if (lane > .975) return;
        size *= 1.0 - lane;
        float ca = cos(luck.z*40.0), sa = sin(luck.z*40.0);
        vec3 b = position; b.xz = mat2(ca, -sa, sa, ca) * b.xz;
        b.xz *= mix(1.0, 1.7, heath); b.y *= mix(1.0, 0.72, heath);
        b *= size;
        float gust = sin(gp.x*0.32 + gp.y*0.21 + uTime*1.7) * 0.5 + sin(gp.x*0.9 - uTime*2.6)*0.25;
        b.xz += (vec2(0.16, 0.07) * (gust + 0.5) + uGust.xy * uGust.w * (0.3 + 0.12*gust)) * aTip * size;
        vec2 away = gp - uPlay[0].xz; float ad = length(away), by = uPlay[0].y;
        if (uPair > 0.0) { vec2 a2 = gp - uPlay[1].xz; float d2 = length(a2); if (d2 < ad) { away = a2; ad = d2; by = uPlay[1].y; } }
        float press = (1.0 - smoothstep(0.3, 1.7, ad)) * step(abs(root.y - by), 0.9);
        b.xz += normalize(away + 1e-3) * press * aTip * 0.5 * min(size, 1.0); b.y *= 1.0 - press*0.6;

        vec3 base = moor.rgb * (1.0 - 0.36 * lane);
        vec3 heathTip = mix(mix(${lin(0x744094)}, ${lin(0xb26ec8)}, luck.z), ${lin(0xdba0e4)}, smoothstep(0.6, 0.95, luck.x));
        vec3 top = mix(base*1.55 + ${lin(0x2e3916)}, heathTip, heath*0.86);
        if (uTidal > 0.5) top = mix(base*1.4 + ${lin(0x2c3010)}, ${lin(0xd8cf94)}, luck.z*luck.z*0.7);
        if (uWinter > 0.5) top = mix(${lin(0xc9a964)}, ${lin(0xf2f0e6)}, luck.z);
        else {
          // Bog cotton where it lies wet, and delicate yellow and cream flowers elsewhere.
          float bog = (1.0 - smoothstep(0.0, 0.35, root.y)) * smoothstep(0.52, 0.66, cloudy(gp*0.11 + 5.0)) * (1.0 - uTidal);
          float bloom = fract(luck.x*91.7 + luck.y*57.3);
          if (heath < 0.3 && bloom < 0.022 + bog*0.11) { top = mix(bloom < 0.015 ? ${lin(0xf4c436)} : ${lin(0xf2e8d4)}, ${lin(0xfcf6e8)}, bog); b.y *= 1.04 + bog*0.22; b.xz *= 0.72 - bog*0.2; }
        }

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
        light += directionalLights[0].color * sun * overcast(gp);
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
            if (pointLights[i].color == vec3(0.0)) continue;
            vec3 to = pointLights[i].position - mv.xyz;
            float far = length(to), cut = pointLights[i].distance;
            float fall = 1.0 / max(pow(far, pointLights[i].decay), 0.01);
            if (cut > 0.0) fall *= pow2(saturate(1.0 - pow4(far / cut)));
            light += pointLights[i].color * fall * max(dot(n, to / max(far, 0.001)), 0.0);
          }
        #endif
        // A thin blade catches light at the tip; its root shades its neighbours.
        // Never paint gameplay rings onto grass on the title screen.
        float sheen = aTip * sun * (0.04 + 0.1*luck.z);
        vCol = mix(base*0.43, top*(1.0 + sheen) * (0.76 + 0.34*luck.z), aTip) * light * RECIPROCAL_PI + (1.0 - uTitle) * min(paint(root, slope), vec3(1.6)) * (0.4 + 0.45*aTip);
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
  const { loch, tidal } = place;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uSky: { value: new THREE.Color() }, uSunny: { value: new THREE.Color() }, uFogC: { value: new THREE.Color() }, uFar: { value: new THREE.Vector2(40, 125) }, uHeight: { value: heightTexture(place) }, uCloudy: { value: cloudy } },
    transparent: true,
    vertexShader: 'varying vec3 vW; varying float vD; void main(){ vW = (modelMatrix*vec4(position,1.0)).xyz; vec4 mv = viewMatrix*vec4(vW,1.0); vD = -mv.z; gl_Position = projectionMatrix*mv; }',
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying float vD; uniform vec3 uSky; uniform vec3 uSunny; uniform vec3 uFogC; uniform vec2 uFar; uniform vec3 uRim; uniform float uWinter;
      ${NOISE}\n${HEIGHT}\n${LOOKUP}\n${PAINT}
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
          c += ${lin(0xdff4ff)} * ((1.0 - smoothstep(0.0, 0.05, crack(p*0.23 + n)))*0.55 + (1.0 - smoothstep(0.0, 0.035, crack(p*0.8 + 5.0)))*0.16);
          c += uRim * smoothstep(0.66, 0.9, vnoise(p*vec2(0.6, 2.2)))*0.18;
          c = mix(c, ${lin(0xe6edf4)}, smoothstep(0.52, 0.72, fbm(p*0.2 + 9.0))*0.6);
          // Ice is opaque. Draw the hail warnings, frost rings and each
          // player's own colour here too or the ice hides them.
          c += min(paint(vW, 0.0), vec3(1.6)) * 0.85;
          gl_FragColor = vec4(mix(c, uFogC, smoothstep(uFar.x, uFar.y, vD)), 1.0);
          ${GRADE}
          return;
        }
        float deep = vW.y - groundAt(p);
        // Two swells crossing. Where they meet there is a glint, and at the edge they push the foam about.
        float a = cloudy(p*0.8 + vec2(uTime*0.42, uTime*0.16)), b = cloudy(p*1.15 - vec2(uTime*0.25, uTime*0.36) + 7.0);
        float swell = a + b - 1.0;
        float body = smoothstep(0.0, 1.5, deep);
        vec3 c = mix(${lin(0x4eb9ad)}, ${lin(0x0b364d)}, body) * (0.35 + 0.65*dot(uSunny, vec3(0.33)));
        vec3 eye = normalize(cameraPosition - vW);
        float fresnel = pow(1.0 - clamp(eye.y, 0.0, 1.0), 3.0);
        c = mix(c, uSky, clamp(0.08 + fresnel*0.78 + swell*0.13, 0.0, 1.0));
        // Fine bright threads where the two are level, broken up so they twinkle.
        float glint = (1.0 - smoothstep(0.0, 0.05, abs(a - b))) * smoothstep(0.46, 0.66, cloudy(p*vec2(1.3, 2.9) + vec2(uTime*0.5, 0.0)));
        // And where the light catches the chop, a scatter of sparks.
        float chop = cloudy(p*vec2(2.1, 3.7) + vec2(uTime*0.35, -uTime*0.22)) * cloudy(p*vec2(3.3, 2.3) - vec2(uTime*0.28, uTime*0.4) + 3.0);
        c += (uRim*0.6 + uSunny*0.4) * smoothstep(0.4, 0.56, chop) * (0.15 + 0.35*body);
        c += uRim * glint * (0.05 + 0.13*body) + uSky * smoothstep(0.1, 0.3, swell) * 0.06;
        // How far off the edge is. Over flat sand the same inch of water goes a long way.
        vec2 fall = vec2(groundAt(p + vec2(0.7, 0.0)), groundAt(p + vec2(0.0, 0.7))) - groundAt(p);
        float out1 = deep / max(length(fall)/0.7, 0.05);
        // Foam: a lacy line at the edge, and another on its way in.
        float reach = out1*0.17 + swell*0.32;
        float lace = cloudy(p*3.1 + vec2(0.0, uTime*0.2));
        float foam = (1.0 - smoothstep(0.02, 0.13, reach)) * smoothstep(0.35, 0.62, lace + 0.05);
        float come = fract(deep*1.5 + uTime*0.16 + a*0.35);
        foam += smoothstep(0.86, 0.97, come) * (1.0 - smoothstep(0.985, 1.0, come)) * (1.0 - smoothstep(0.1, 0.75, deep)) * (1.0 - smoothstep(1.2, 3.2, out1)) * smoothstep(0.42, 0.62, lace) * 0.7;
        float d = length(p - uPlay[0].xz);
        float wade = step(uPlay[0].y, vW.y - 0.08);
        if (uPair > 0.0 && length(p - uPlay[1].xz) < d) { d = length(p - uPlay[1].xz); wade = step(uPlay[1].y, vW.y - 0.08); }
        foam += wade * (1.0 - smoothstep(0.7, 4.2, d)) * (1.0 - smoothstep(0.0, 0.1, abs(fract(d*0.75 - uTime*1.5) - 0.5) - 0.03)) * 0.7;
        c = mix(c, (uSky*0.35 + uSunny*0.35 + 0.32) * vec3(0.98, 1.0, 0.98), clamp(foam, 0.0, 0.9));
        float alpha = clamp(mix(0.4, 0.93, smoothstep(0.0, 0.95, deep)) + foam*0.6, 0.0, 1.0);
        vec3 lit = min(paint(vW, 0.0), vec3(1.6));
        c += lit * 0.75;
        c = mix(c, uFogC, smoothstep(uFar.x, uFar.y, vD));
        gl_FragColor = vec4(c, clamp(alpha + dot(lit, vec3(0.3)), 0.0, 1.0));
        ${GRADE}
      }`,
  });
  const geo = tidal ? new THREE.CircleGeometry(118, 64) : new THREE.CircleGeometry(loch.r + (place.winter ? 0 : 3), 48);
  const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat);
  if (place.winter) m.scale.set(1, 1, 1 / 1.15);
  m.position.set(tidal ? 0 : loch.x, WATER_Y + (place.winter ? 0.02 : 0), tidal ? 0 : loch.z);
  m.renderOrder = 4;
  return m;
}

function sky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() },
      uSunC: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: shared.uTime, uCloudy: { value: cloudy },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vD; uniform vec3 uTop, uLow, uSun, uSunC; uniform float uNight, uTime;
      uniform sampler2D uCloudy;
      ${NOISE}
      void main(){
        vec3 d = normalize(vD); float h = max(d.y, 0.0);
        vec3 c = mix(uLow, uTop, pow(smoothstep(0.0, 0.64, h), 0.68));
        float s = max(dot(d, normalize(uSun)), 0.0);
        // Warm atmospheric horizon scatter catching the Highland sun.
        float glowBand = (1.0 - smoothstep(0.0, 0.24, h)) * (0.28 + 0.72 * pow(s, 2.2)) * (1.0 - min(uNight, 1.0));
        c += uSunC * (glowBand * 0.22 + pow(s, 6.0)*0.38 + pow(s, 60.0)*0.65 + smoothstep(0.9988, 0.9993, s)*3.0);
        vec2 q = d.xz/(h + 0.14);
        // Multi-layered Highland cloud banks: cool heather bellies and warm sunlit lips.
        vec2 sky = q*vec2(0.075, 0.17) + vec2(uTime*0.0009, uTime*0.0003);
        float veil = texture2D(uCloudy, sky*2.6 + vec2(0.17, 0.31)).r;
        float wisp = texture2D(uCloudy, q*vec2(0.14, 0.26) - vec2(uTime*0.0005, 0.0)).r;
        float cl = texture2D(uCloudy, sky).r + (veil - 0.5)*0.3 + (wisp - 0.5)*0.14;
        float shade = smoothstep(0.49, 0.69, cl);
        float edge = smoothstep(0.38, 0.54, cl) * (1.0 - shade);
        float openSky = smoothstep(0.015, 0.15, h);
        c = mix(c, uTop*0.8 + uLow*0.16, shade*openSky*0.56);
        c += (uLow*0.2 + uSunC*(0.18 + pow(s, 2.5)*0.38))*edge*openSky*(1.0 - min(uNight, 1.0));
        float st = step(0.996, hash21(floor(q*76.0))) * smoothstep(0.1, 0.48, h);
        c += st * (0.7 + 0.3*sin(uTime*2.3 + q.x*19.0)) * uNight * 0.95;
        float au = fbm(vec2(q.x*0.95 + sin(q.y*0.65 + uTime*0.06), uTime*0.05));
        float curtain = smoothstep(0.4, 0.7, au) * smoothstep(0.08, 0.24, h) * (1.0 - smoothstep(0.32, 0.85, h));
        c += mix(${lin(0x2ee4a8)}, ${lin(0x9566f6)}, smoothstep(0.18, 0.6, h)) * curtain * uNight * 0.62;
        gl_FragColor = vec4(c, 1.0);
        ${GRADE}
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = ORDER.sky;
  return m;
}

/** One of each shape that a moor has hundreds or thousands of. */
const BALL = shape(new THREE.IcosahedronGeometry(1, 1));
const CONE = shape(new THREE.ConeGeometry(1, 1, 3, 1, true));
const BOX = shape(new THREE.BoxGeometry());
const FLOWER = shape(new THREE.TetrahedronGeometry(1));
const TRUNK = shape(new THREE.CylinderGeometry(0.14, 0.3, 1, 6).translate(0, 0.5, 0));
const POLE = shape(new THREE.CylinderGeometry(0.07, 0.08, 1, 5));
const BAND = shape(new THREE.CylinderGeometry(0.085, 0.085, 1, 5));
/** For what is made where it stands. */
const STILL = new THREE.Matrix4();
const [here, step] = [new THREE.Matrix4(), new THREE.Matrix4()];
/** Where a thing goes: grown, tipped, turned, then moved. */
function spot(x: number, y: number, z: number, wide: number, high: number, deep: number, turn = 0, lean = 0): THREE.Matrix4 {
  here.makeTranslation(x, y, z);
  if (lean) here.multiply(step.makeRotationZ(lean));
  if (turn) here.multiply(step.makeRotationY(turn));
  return here.multiply(step.makeScale(wide, high, deep));
}

/** A spike from the middle of a plant at `x y z` out past its edge. `up` is how steeply it points, `wide` and `long` are its size, and `squash` flattens it. */
function spike(x: number, y: number, z: number, a: number, up: number, from: number, wide: number, long: number, squash = 1): THREE.Matrix4 {
  here.makeTranslation(x, y, z).multiply(step.makeScale(1, squash, 1)).multiply(step.makeRotationY(a)).multiply(step.makeRotationZ(up - Math.PI / 2));
  return here.multiply(step.makeTranslation(0, from + long / 2, 0)).multiply(step.makeScale(wide, long, wide));
}
/** Whin: thorny olive-green dome dotted with clustered golden blossoms. Or snow-dusted juniper. */
function bush(heap: Heap, x: number, y: number, z: number, r: number, seed: number, snow: boolean): void {
  y += r * 0.34;
  heap.cap(BALL, spot(x, y, z, r * 0.84, r * 0.66, r * 0.84), snow ? 0x3b5b54 : 0x355324, snow ? 0xeaf1f8 : 0x4b6b2b, snow ? 0.52 : 0.28);
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4 + seed;
    // Evenly all over a dome.
    const up = Math.asin((i + 0.6) / 22);
    heap.add(CONE, spike(x, y, z, a, up, r * 0.5, r * 0.16, r * (0.5 + ((i * 7 + seed) % 5) * 0.06)), snow ? (i % 4 ? 0x567b74 : 0xf0f5fa) : i % 3 ? 0x45632a : 0x5f7f35);
    if (snow || i % 4 === 3) continue;
    const d = r * (0.86 + (i % 3) * 0.05);
    const big = r * (0.14 + (i % 3) * 0.025);
    heap.cap(BALL, spot(x + Math.cos(a) * Math.cos(up) * d, y + Math.sin(up) * d, z - Math.sin(a) * Math.cos(up) * d, big * 1.1, big * 0.9, big * 1.1, a), i % 3 ? 0xd8961c : 0xeab424, 0xffe464, 0.25);
  }
}
/** Bracken on the turn: fronds arching out of the one spot. */
function bracken(heap: Heap, x: number, y: number, z: number, r: number, seed: number): void {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed;
    const up = 0.35 + (i % 3) * 0.32;
    const long = r * (1.5 - (i % 3) * 0.2);
    const tone = [0xb9793a, 0x9a5c26, 0xc98f3e, 0x7c7a34][(i + seed) % 4]!;
    heap.add(CONE, spike(x, y, z, a, up, 0, r * 0.06, long), 0x6e4420);
    // Leaves in pairs, shorter all the way up.
    for (let k = 1; k < 4; k++) for (const side of [-1, 1]) {
      const at = (long * k) / 4.3;
      here.makeTranslation(x, y, z).multiply(step.makeRotationY(a)).multiply(step.makeRotationZ(up)).multiply(step.makeTranslation(at, 0, 0)).multiply(step.makeRotationY(side > 0 ? 0.5 : Math.PI - 0.5)).multiply(step.makeRotationX(Math.PI / 2));
      here.multiply(step.makeTranslation(0, r * (0.29 - k * 0.055), 0)).multiply(step.makeScale(r * 0.13, r * (0.58 - k * 0.11), r * 0.13 * 0.35));
      heap.add(CONE, here, tone);
    }
  }
}

/** Authentic Scottish thistle: slender spiny stem, splayed leaf rosette, bulbous green calyx and feathery heather crown. */
function thistle(heap: Heap, x: number, y: number, z: number, h: number, seed: number): void {
  const lean = Math.sin(seed * 3.1) * 0.08;
  heap.add(POLE, spot(x, y + h * 0.46, z, 0.36, h * 0.92, 0.36, seed, lean), 0x436d45);
  // Basal serrated leaf rosette hugging the stem.
  for (let i = 0; i < 5; i++) {
    const a = seed + i * 1.26;
    heap.add(CONE, spike(x, y + h * (0.14 + (i % 3) * 0.12), z, a, 0.34 + (i % 2) * 0.2, 0, 0.085, 0.36), i % 2 ? 0x5a8955 : 0x3a6741);
  }
  // Rounded green spiny calyx bulb beneath the purple bloom.
  const topX = x - Math.sin(lean) * h * 0.44;
  const topY = y + h * 0.88;
  heap.cap(BALL, spot(topX, topY, z, 0.12, 0.13, 0.12, seed), 0x2f5e3b, 0x567f48, 0.35);
  // Feathery three-tiered heather-purple thistle tuft bursting out of the calyx.
  for (let i = 0; i < 7; i++) {
    const a = seed + i * 0.9;
    const lift = i < 4 ? 1.15 : 1.38;
    const len = i < 4 ? 0.19 : 0.23;
    heap.add(CONE, spike(topX, topY + 0.05, z, a, lift, 0.04, 0.052, len), i % 3 === 0 ? 0xd696e8 : i % 2 ? 0xb072c8 : 0x864ea8);
  }
}

function skyline(place: Place, stand: (x: number, z: number) => Heap): void {
  const g = terrain(place);
  const { winter: snow, tidal } = place;
  // Beyond the dyke, Caledonian woodland climbs in irregular organic groves
  // rather than a uniform picket fence. Leave the shore open to the sea.
  if (!tidal) {
    const fir = shape(new THREE.ConeGeometry(1, 1, 6));
    for (let i = 0; i < 640; i++) {
      const a = i * 2.39996;
      const grove = Math.sin(a * 5 + 0.7) * 0.65 + Math.cos(a * 13 - 1.2) * 0.45 + Math.sin(a * 23) * 0.25;
      if (grove < -0.18) continue;
      const jitter = Math.sin(i * 19.3) * 0.5 + 0.5;
      const distance = WORLD_R + 4.5 + ((i * 7) % 17) + jitter * 4.5;
      const x = Math.cos(a) * distance;
      const z = Math.sin(a) * distance;
      const base = g.height(x, z) - 1.2;
      const heap = stand(x, z);
      const h = 3.6 + 3.4 * Math.max(0, grove + 0.3) + (i % 5) * 0.75 + jitter * 1.4;
      const lean = (Math.sin(i * 11.7) * 0.07);
      heap.add(BOX, spot(x, base + h * 0.28, z, 0.28, h * 0.58, 0.28, a, lean), 0x4b332e);
      const tiers = h > 6.5 ? 4 : 3;
      for (let j = 0; j < tiers; j++) {
        const frac = j / (tiers - 1);
        const w = h * (0.26 - 0.095 * frac) * (0.85 + 0.25 * jitter);
        const shade = snow
          ? (j === tiers - 1 ? 0xdbe6f4 : j === tiers - 2 ? 0x8ea8c0 : j === 1 ? 0x3b5b6c : 0x223b4a)
          : (j === 0 ? 0x162e36 : j === 1 ? 0x20443e : j === 2 ? 0x2d5846 : 0x3b6a4e);
        heap.add(fir, spot(x - lean * j * 0.4, base + h * (0.42 + frac * 0.36), z, w, h * (0.42 - frac * 0.06), w, a + j * 0.7, lean), shade);
      }
    }
  }
  // The keep sits on the far side of the valley. Round watchtowers,
  // crenellations, lit slit windows and a red pennant break the skyline.
  if (!snow && !tidal) {
    const x = 95, z = 18;
    const heap = stand(x, z);
    const base = g.height(x, z);
    const ashlar = 0x756c72;
    const tower = shape(new THREE.CylinderGeometry(1, 1.12, 1, 10));
    const roof = shape(new THREE.ConeGeometry(1, 1, 10));
    heap.add(BOX, spot(x, base + 3, z, 7.5, 12, 12), ashlar);
    for (let k = -2; k <= 2; k++) {
      heap.add(BOX, spot(x - 3.25, base + 9.5, z + k * 2, 1.1, 1.3, 1), ashlar);
    }
    for (let i = 0; i < 3; i++) {
      const tx = x + (i === 2 ? 2.5 : -3.4), tz = z + (i === 2 ? 0 : i === 1 ? 5.4 : -5.4);
      const height = 11 + i * 2.2;
      heap.add(tower, spot(tx, base + height / 2 - 2, tz, 2, height + 4, 2), ashlar);
      heap.add(tower, spot(tx, base + height, tz, 2.2, 0.8, 2.2), 0x988785);
      heap.add(roof, spot(tx, base + height + 3.2, tz, 2.7, 6, 2.7), 0x2f3856);
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5;
        heap.add(BOX, spot(tx + Math.cos(a) * 2, base + height - 2, tz + Math.sin(a) * 2, 0.36, 1.5, 0.36), k % 2 ? 0xfcbd57 : 0x282239);
      }
      if (i === 2) {
        heap.add(BOX, spot(tx, base + height + 7, tz, 0.14, 4, 0.14), 0x332539);
        heap.add(CONE, spike(tx, base + height + 8, tz, 1.5, -0.1, 0, 1, 4), 0xc31c37);
      }
    }
  }
}

/** A saltire in six folds. Each panel and both arms of the cross bend
 * together. The pole and its stones sit in the same batch as the verge. */
function saltire(heap: Heap, x: number, y: number, z: number, wind: number): void {
  heap.add(POLE, spot(x, y + 1.55, z, 1, 3.5, 1), 0x593729);
  heap.add(BAND, spot(x, y + 3.24, z, 1.25, .22, 1.25), 0xe5a04b);
  heap.add(FLOWER, spot(x, y + 3.48, z, .18, .31, .18, .7), 0xffcb54);
  for (let i = 0; i < 6; i++) {
    const u = i / 6, v = (i + 1) / 6;
    const wave = (t: number) => Math.sin(t * 7.8 + wind) * .19;
    const a = wave(u) - wave(0), b = wave(v) - wave(0);
    const w = Math.hypot(.39, b - a);
    const panel = (up: number, slope: number, thickness: number, color: number): void => {
      here.makeTranslation(x + (i + .5) * .39, y + 2.52 + up, z + (a + b) / 2)
        .multiply(step.makeRotationY(-Math.atan2(b - a, .39)))
        .multiply(step.makeRotationZ(Math.atan2(slope, w)))
        .multiply(step.makeScale(Math.hypot(w, slope) + .008, thickness, slope ? .055 : .032));
      heap.add(BOX, here, color);
    };
    panel(0, 0, 1.34, i < 3 ? 0x195aa9 : 0x174f9e);
    for (const sign of [-1, 1]) panel((i - 2.5) * .21 * sign, .21 * sign, .18, 0xfffaed);
  }
  for (let j = 0; j < 3; j++) {
    heap.rock(BALL, .62 - j * .13, j + 7, .48, spot(x, y + j * .29 + .12, z, 1, 1, 1, j * 1.4), 0x66585c, 0xaea57b);
  }
}

function standing(place: Place): THREE.Group {
  const g = terrain(place);
  const { winter: snow, tidal } = place;
  // Keep whole plants together. Skip distant stands in the camera and
  // shadow passes instead of drawing the entire moor to see one pine.
  const stands = new Map<number, Heap>();
  const stand = (x: number, z: number): Heap => {
    const id = Math.floor(x / 32) + 16 * Math.floor(z / 32);
    let heap = stands.get(id);
    if (!heap) stands.set(id, (heap = new Heap(1 << 12)));
    return heap;
  };
  skyline(place, stand);
  for (const [i, o] of place.obstacles.entries()) {
    const heap = stand(o.x, o.z);
    const y = g.height(o.x, o.z);
    if (o.kind === 'stone') {
      const h = 3 + (i % 3) * 0.7;
      heap.rock(BALL, 0.85, i, 1, spot(o.x, y + h * 0.42, o.z, 0.95, h / 1.5, 0.55, i * 1.7, ((i % 3) - 1) * 0.07), snow ? 0xb4bac8 : i % 2 ? 0xaaa69e : 0x9b9ba0, snow ? 0xf2f6fa : 0x8f9a58, 0.5);
    } else if (o.kind === 'pine') {
      const h = 6.5 + ((i * 7) % 5) * 0.7;
      const lean = ((i * 13) % 7) / 7 - 0.4;
      const bark = snow ? 0xb88468 : 0xa8653f;
      heap.add(TRUNK, spot(o.x, y - 0.2, o.z, 1, h, 1, 0, lean * 0.12), bark);
      for (let k = 0; k < 6; k++) {
        const a = k * 2.4 + i;
        const rr = 1.55 - k * 0.16;
        const [x, up, z] = [o.x + Math.cos(a) * 0.95 - lean * h * 0.1, y + h * (0.6 + k * 0.09), o.z + Math.sin(a) * 0.95];
        // The top boughs used to float clear of the leaning trunk.
        const rise = .65 + k * .1;
        const rootX = o.x - Math.tan(lean * .12) * (up - rise - y + .2);
        const dx = x - rootX, dz = z - o.z;
        heap.add(CONE, spike(rootX, up - rise, o.z, -Math.atan2(dz, dx),
          Math.atan2(rise, Math.hypot(dx, dz)), 0, .19, Math.hypot(dx, dz, rise) * 1.15), bark);
        // Needles, in bunches, all round the edge of each layer.
        for (let n = 0; n < 16; n++) {
          heap.add(CONE, spike(x, up + 0.1, z, n * 2.4 + k, 0.15 + (n % 4) * 0.28, rr * 0.55, rr * 0.13, rr * 0.75, 0.62), snow ? (n % 3 ? 0x6f9088 : 0xf0f5fa) : n % 3 ? 0x56803f : 0x86a052);
        }
        heap.rock(BALL, rr * 0.86, i + k, 0.42, spot(x, up, z, 1, 1, 1), snow ? (k % 2 ? 0x6f9088 : 0x7d9c8c) : k % 2 ? 0x47704a : 0x567e4a, snow ? 0xf0f5fa : k % 2 ? 0x6f8c48 : 0x86a052, snow ? 0.3 : 0.55);
      }
    }
  }
  const post = (x: number, z: number, h: number, c: number, top: number): void => {
    const heap = stand(x, z);
    const y = g.height(x, z);
    heap.add(POLE, spot(x, y + h / 2, z, 1, h, 1), c);
    heap.add(BAND, spot(x, y + h * .8, z, 1, h * .24, 1), top);
  };
  const clear = (x: number, z: number, r: number): boolean => Math.hypot(x, z) < WORLD_R - 3 && !place.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
  if (place.id === 'brae') {
    // The old drove road at the foot of the Wee Brae. The gap between
    // the two broken dykes leaves the approach and its arrows open.
    for (const [x, z, a] of [[-12.6, 2.1, .2], [7.4, 4.7, -.2], [-28, -.25, .06], [39.5, -5, -.16]] as const) {
      const heap = stand(x, z);
      saltire(heap, x, g.height(x, z), z, x);
      for (let j = -3; j <= 4; j++) {
        if (!j) continue;
        const px = x + j * .96, pz = z + j * a;
        const base = g.height(px, pz);
        const h = .54 + .11 * Math.sin(j + x);
        heap.cap(BOX, spot(px, base + .15, pz, .95, h, .69, -a, .08 * Math.sin(j)), 0x796b63, 0xa99e7c);
        if (j === -3 || j === 4) continue;
        heap.rock(BALL, .49, j + 4, .51, spot(px + .17, base + h, pz, 1.18, 1, .76, -a), 0x978c82, 0x87944f, .42);
      }
    }
  }
  // Snow poles up here, so the plough can find the road. Down there, a diamond for every passing place.
  verge(place, snow ? 9 : 23, snow ? 0.7 : 1).forEach((v, i) => {
    if (!clear(v.x, v.z, 1)) return;
    if (snow) return post(v.x, v.z, 2.3, 0xd23a34, 0xf6f4ee);
    const heap = stand(v.x, v.z);
    post(v.x, v.z, 2, 0xe8e4da, 0x2b2028);
    const yaw = i % 2 ? 0.25 : -0.25;
    const y = g.height(v.x, v.z) + 2.25;
    // Enamel rim and a pair of opposing arrows on the passing-place sign.
    const panel = (w: number, h: number, depth: number, dx: number, dy: number, tilt: number, color: number): void => {
      here.makeTranslation(v.x, y, v.z).multiply(step.makeRotationY(yaw));
      here.multiply(step.makeTranslation(dx, dy, 0)).multiply(step.makeRotationZ(tilt)).multiply(step.makeScale(w, h, depth));
      heap.add(BOX, here, color);
    };
    panel(0.85, 0.85, 0.07, 0, 0, Math.PI / 4, 0x252c48);
    panel(0.73, 0.73, 0.09, 0, 0, Math.PI / 4, 0xf8f6f0);
    for (const side of [-1, 1]) {
      const ink = side === 1 ? 0xb52727 : 0x203464;
      panel(0.065, 0.45, 0.11, side * 0.1, 0, 0, ink);
      for (const dir of [-1, 1]) panel(0.065, 0.19, 0.11, side * 0.1 + dir * 0.055, side * 0.16, side * dir * 0.7, ink);
    }
  });
  // Patches of thistles and fallen, moss-capped stones along the old road.
  if (!snow && !tidal) verge(place, 5.5, 0.85).forEach(({ x, z, a }, i) => {
    if (!clear(x, z, 1.6)) return;
    const heap = stand(x, z);
    const dx = Math.cos(a), dz = Math.sin(a);
    for (let k = 0; k < 8; k++) {
      const u = (k - 3.5) * 0.41;
      const v = 0.42 * Math.sin(k * 1.8 + i);
      const px = x + u * dx - v * dz, pz = z + u * dz + v * dx;
      const y = g.height(px, pz);
      if (k % 3 === 1 || i % 4 === 0) {
        heap.rock(BALL, 0.21 + 0.11 * Math.sin(k + i), i + k, 0.62, spot(px, y + 0.06, pz, 1.35, 1, 1, -a), 0x726857, 0x9caa53, 0.5);
      } else thistle(heap, px, y, pz, 0.69 + 0.25 * Math.cos(i + k), k + i);
    }
  });
  // Reeds and flecks of stone follow the height of the loch shore.
  if (!tidal && !snow) {
    const { x, z, r } = place.loch;
    for (let i = 0; i < 126; i++) {
      const a = i * 2.4;
      if (Math.cos(a * 7) < -0.3) continue;
      const d = r * (0.75 + 0.06 * Math.sin(i));
      const u = x + Math.cos(a) * d, v = z + Math.sin(a) * d / 1.15;
      const y = g.height(u, v);
      if (y < WATER_Y - 0.4 || y > WATER_Y + 0.4) continue;
      const heap = stand(u, v);
      if (i % 3 === 0) heap.rock(BALL, 0.49, i, 0.7, spot(u, y + 0.05, v, 1.4, 1, 1, a), 0x49515a, 0x85925c);
      else {
        for (let k = 0; k < 7; k++) heap.add(CONE, spike(u, y, v, k * 2.4, 1 + k * 0.07, 0, 0.06, 0.78 + 0.06 * k), k % 2 ? 0x729244 : 0x3b6942);
        heap.add(BOX, spot(u, y + 0.64, v, 0.03, 1.28, 0.03), 0x98b257);
        heap.add(BOX, spot(u, y + 1.28, v, 0.095, 0.28, 0.095), 0x804527);
      }
    }
  }
  let s = 99;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  // Whin and bracken in clumps on the low ground, or juniper with snow on it. Soft enough to run through.
  for (let i = 0; i < (tidal ? 26 : 46); i++) {
    const a = rnd() * 6.283;
    const d = 14 + Math.sqrt(rnd()) * 68;
    const [cx, cz] = [Math.cos(a) * d, Math.sin(a) * d];
    const many = 3 + Math.floor(rnd() * 4);
    const whin = rnd() < 0.55;
    if (g.height(cx, cz) > 1.6 && Math.hypot(g.gradX(cx, cz), g.gradZ(cx, cz)) > 0.3) continue;
    for (let k = 0; k < many; k++) {
      const x = cx + (rnd() - 0.5) * 4.2;
      const z = cz + (rnd() - 0.5) * 3.4;
      const y = g.height(x, z);
      const r = 0.34 + rnd() * 0.4;
      if (y < (tidal ? 1.1 : -0.35) || !clear(x, z, 1.2) || place.tracks.some((t) => t.along.some(([px, pz]) => Math.hypot(px - x, pz - z) < t.wide * 0.8))) continue;
      const heap = stand(x, z);
      if (snow || whin) bush(heap, x, y, z, r, i * 7 + k, snow);
      else bracken(heap, x, y, z, r * 1.25, i * 7 + k);
    }
  }
  for (let i = 0; i < 170; i++) {
    const a = rnd() * 6.283;
    const d = Math.sqrt(rnd()) * 96;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const y = g.height(x, z);
    const big = rnd();
    const dark = rnd() < 0.5;
    if (y < -1.1) continue;
    const heap = stand(x, z);
    const r = 0.18 + big ** 3 * 0.75;
    if (tidal && y < 0.9) {
      // On the sand: starfish, driftwood, and rocks with weed on.
      const kind = i % 4;
      if (kind === 0) {
        const star = Array.from({ length: 5 }, (_, k) => new THREE.ConeGeometry(0.11, 0.42, 4).scale(1, 1, 0.5).translate(0, 0.19, 0).rotateX(Math.PI / 2).rotateY((k / 5) * 6.283));
        heap.add(shape(mergeGeometries(star)!.rotateY(i).translate(x, y + 0.06, z)), STILL, dark ? 0xe0683a : 0xb8486a);
      } else if (kind === 1) heap.add(shape(new THREE.CylinderGeometry(0.06, 0.1, 1.1 + big, 5).rotateZ(1.5).rotateY(i).translate(x, y + 0.1, z)), STILL, 0xb7a58c);
      else heap.rock(BALL, r, i, 0.7, spot(x, y + r * 0.12, z, 1, 1, 1), dark ? 0x7d7a74 : 0x6e6c6a, 0x5f7034, 0.6);
      continue;
    }
    heap.rock(BALL, r, i, 0.7, spot(x, y + r * 0.15, z, 1, 1, 1), snow ? (dark ? 0xc0c6d2 : 0xaeb4c2) : dark ? 0x9a958a : 0x878279, snow ? 0xf4f8fc : 0x8a9350, snow ? 0.35 : 0.7);
  }
  const root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  for (const heap of stands.values()) {
    const geo = heap.geometry();
    if (!geo.attributes.position!.count) continue;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  return root;
}

/** Where the moor stops. A dry-stone dyke all the way round, with a gate wherever a road or a burn goes through. */
const EDGE = WORLD_R - 1.4;
const ARCS = 10;
function dyke(place: Place): THREE.Group {
  const g = terrain(place);
  const { winter: snow } = place;
  const root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const open = gates(place, EDGE);
  const gap = (a: number): number => Math.min(9, ...open.map((o) => Math.abs(Math.atan2(Math.sin(a - o), Math.cos(a - o))) * EDGE));
  const grey = snow ? [0xb9bfcb, 0xa4abb9, 0xc6c8d0] : [0x9d968a, 0x878279, 0xaaa294];
  const cap = snow ? 0xf4f8fc : 0x8f9a58;
  const n = 360;
  for (let arc = 0; arc < ARCS; arc++) {
    const heap = new Heap();
    for (let i = (arc * n) / ARCS; i < ((arc + 1) * n) / ARCS; i++) {
      const a = (i / n) * Math.PI * 2;
      const near = gap(a);
      if (near < 2.9) continue;
      const wild = Math.sin(i * 12.9) * 0.5 + 0.5;
      const luck = Math.sin(i * 78.2) * 0.5 + 0.5;
      if (place.tidal) {
        // Down here it is old posts, to hold the beach where it is.
        if (i % 2 || luck > 0.86) continue;
        const [x, z] = [Math.cos(a) * EDGE, Math.sin(a) * EDGE];
        const h = 1.7 + wild * 0.8;
        heap.cap(shape(new THREE.CylinderGeometry(0.17, 0.2, h, 6).rotateX((wild - 0.5) * 0.2)), spot(x, g.height(x, z) + h / 2 - 0.2, z, 1, 1, 1, 0, (luck - 0.5) * 0.2), 0x6d5a48, 0x9b8a72, 0.5);
        continue;
      }
      // A bit has come down here and there, as they do.
      const fallen = near > 5 && Math.sin(i * 0.31) + Math.sin(i * 0.113) > 1.5;
      const stone = (along: number, out: number, up: number, long: number, high: number, deep: number, turn: number, c: number, on = c): void => {
        const at = a + along / EDGE;
        const r = EDGE + out;
        const [x, z] = [Math.cos(at) * r, Math.sin(at) * r];
        here.makeTranslation(x, g.height(x, z) + up, z).multiply(step.makeRotationY(-at)).multiply(step.makeRotationX(turn)).multiply(step.makeScale(deep, high, long));
        heap.cap(BOX, here, c, on, 0.4);
      };
      const hue = (k: number): number => grey[Math.floor(Math.abs(Math.sin(i * 3.7 + k * 9.1)) * 2.99)]!;
      if (fallen) {
        stone(0, wild * 1.4 - 0.7, 0.16, 0.9, 0.4, 0.6, wild, hue(0), cap);
        stone(0.7, 0.5 - luck, 0.12, 0.6, 0.34, 0.5, luck, hue(1), cap);
        continue;
      }
      // Two courses, each stone over the gap below, then the cope standing up along the top.
      stone(0, 0, 0.2, 1.42 + wild * 0.08, 0.5, 0.86, (wild - 0.5) * 0.05, hue(0));
      stone(0.75, 0, 0.64, 0.86 + luck * 0.6, 0.42, 0.7, (luck - 0.5) * 0.08, hue(1));
      stone(-0.05 + wild * 0.2, 0, 0.62, 0.4, 0.36, 0.66, 0, hue(2));
      for (const k of [0, 1, 2]) stone(k * 0.5, 0, 1.02, 0.36, 0.44 + ((wild * 7 + k * 0.37) % 1) * 0.16, 0.62, 0.16, hue(3 + k), cap);
    }
    for (const o of open) for (const k of [-1, 1]) {
      const at = o + (k * 2.7) / EDGE;
      if (Math.floor((((at / (Math.PI * 2)) % 1 + 1) % 1) * ARCS) !== arc) continue;
      const x = Math.cos(at) * EDGE;
      const z = Math.sin(at) * EDGE;
      heap.rock(BALL, 0.55, arc + k, 1, spot(x, g.height(x, z) + 0.8, z, 0.8, 1.9, 0.8), grey[0]!, cap, 0.5);
    }
    const m = new THREE.Mesh(heap.geometry(), mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  return root;
}

/** A but-and-ben: thick white walls, thatch held down with rope and stones, and somebody at the door. */
export interface Croft { root: THREE.Group; arm: THREE.Mesh; gran: THREE.Group; lum: THREE.Vector3; lamp: THREE.Group | null }
function croft(place: Place): Croft {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const heap = new Heap();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number): void => heap.add(BOX, spot(x, y, z, w, h, d), c);
  /** A long roof shape: half as wide as `w`, from `y` up to `y + h`, `l` long. */
  const ridge = (w: number, h: number, l: number, y: number, c: number, cap: number): void => {
    const s = new THREE.Shape([new THREE.Vector2(-w, 0), new THREE.Vector2(-w * 0.94, -0.24), new THREE.Vector2(w * 0.94, -0.24), new THREE.Vector2(w, 0), new THREE.Vector2(w * 0.55, h * 0.62), new THREE.Vector2(0, h), new THREE.Vector2(-w * 0.55, h * 0.62)]);
    heap.cap(shape(new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false }).translate(0, 0, -l / 2)), spot(0, y, 0, 1, 1, 1, Math.PI / 2), c, cap, 0.86);
  };
  const thatch = place.winter ? 0xe4ebf2 : 0x9a8048;
  box(6.4, 2.5, 3.5, 0, 1.0, 0, 0xf0e9da);
  box(6.6, 0.5, 3.7, 0, 0.05, 0, 0x8a857c);
  ridge(1.72, 1.55, 6.0, 2.2, 0xe4dccb, 0xe4dccb);
  ridge(2.25, 1.75, 6.9, 2.3, thatch, place.winter ? 0xfafcff : 0xb89a58);
  box(0.8, 1.1, 0.8, -2.5, 4.35, 0, 0xcfc6b4);
  box(0.95, 0.18, 0.95, -2.5, 4.92, 0, 0x8a857c);
  box(0.8, 0.9, 0.8, 2.5, 4.25, 0, 0xcfc6b4);
  box(1.15, 1.95, 0.12, 0, 0.88, 1.76, 0x8f8a80);
  box(0.92, 1.75, 0.16, 0, 0.8, 1.79, 0xb3224a);
  box(0.08, 0.08, 0.1, 0.32, 0.8, 1.9, 0xffc840);
  box(1.7, 0.14, 0.9, 0, 0.02, 2.3, 0x9a948a);
  for (const x of [-1.95, 1.95]) {
    box(1.1, 1.05, 0.1, x, 1.3, 1.75, 0x6a4a30);
    box(1.2, 0.12, 0.3, x, 0.74, 1.84, 0x8f8a80);
  }
  for (const k of [0, 1, 2, 3]) {
    const x = -2.4 + k * 1.6;
    // Rope over the thatch, with a stone on the end of it.
    for (const s of [-1, 1]) {
      heap.add(shape(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 4).rotateX(s * 0.88)), spot(x, 3.42, s * 1.3, 1, 1, 1), 0x5a4a34);
      heap.rock(BALL, 0.17, k, 1, spot(x, 2.25, s * 2.24, 1, 1, 1), 0x86827a, 0x86827a);
    }
  }
  // Peats stacked for the winter, and a dyke round the front.
  for (let i = 0; i < 18; i++) box(0.5, 0.2, 0.34, 3.75 + (i % 3) * 0.1, 0.1 + Math.floor(i / 6) * 0.21, -1.1 + (i % 6) * 0.38, i % 2 ? 0x3a2818 : 0x4a2e18);
  for (let i = 0; i < 14; i++) if (i !== 6 && i !== 7) heap.rock(BALL, 0.45, i, 0.8, spot(-5.4 + i * 0.86, 0.15, 4.2 + Math.sin(i) * 0.12, 1, 1, 1), place.winter ? 0xb8bcc6 : 0x968f84, place.winter ? 0xf4f8fc : 0x8a9350, 0.6);
  if (place.tidal) {
    for (let i = 0; i < 4; i++) heap.add(shape(new THREE.CylinderGeometry(1.2 - i * 0.12, 1.32 - i * 0.12, 2.1, 12)), spot(-2.2, 1 + i * 2.1, -2.9, 1, 1, 1), i % 2 ? 0xc42a34 : 0xf6f2e8);
    heap.add(shape(new THREE.CylinderGeometry(1.15, 1.0, 0.25, 12)), spot(-2.2, 8.5, -2.9, 1, 1, 1), 0x2b2830);
    heap.add(shape(new THREE.ConeGeometry(0.95, 0.9, 10)), spot(-2.2, 10.15, -2.9, 1, 1, 1), 0xc42a34);
    for (let i = 0; i < 3; i++) heap.add(shape(new THREE.TorusGeometry(0.34, 0.05, 5, 10)), spot(3.4 + i * 0.32, 0.35, 1.9, 1, 1, 1, 1.5), i % 2 ? 0xe08a24 : 0x2f6f8f);
  }
  const m = new THREE.Mesh(heap.geometry(), mat);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc36b).multiplyScalar(1.9) });
  const panes = new THREE.Mesh(mergeGeometries([-1.95, 1.95].flatMap((x) => [-0.23, 0.23].flatMap((a) => [-0.21, 0.21].map((b) => new THREE.PlaneGeometry(0.38, 0.35).translate(x + a, 1.32 + b, 1.82)))))!, lit);
  g.add(panes);
  const lamp = new THREE.PointLight(0xffa850, 30, 14, 1.8);
  lamp.position.set(0, 2, 4);
  g.add(lamp);

  // Gran. Wee, round, and not to be argued with.
  const gran = new THREE.Group();
  const round = (r: number, x: number, y: number, z: number, c: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => paintedGeometry(new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z), c);
  const her = new THREE.Mesh(mergeGeometries([
    paintedGeometry(new THREE.CylinderGeometry(0.34, 0.6, 1.0, 12).translate(0, 0.55, 0), 0x6a3a72),
    paintedGeometry(new THREE.BoxGeometry(0.62, 0.72, 0.1).translate(0, 0.52, 0.5), 0xf4f0e4),
    round(0.42, 0, 1.15, 0, 0x8a5aa0, 1.05, 0.85, 0.9), round(0.29, 0, 1.62, 0.04, 0xf2b89a),
    round(0.32, 0, 1.75, -0.07, 0xe8e6ea, 1.05, 0.85, 1), round(0.17, 0, 2.03, -0.12, 0xe8e6ea),
    round(0.07, 0, 1.6, 0.32, 0xe08a70), round(0.045, -0.1, 1.67, 0.29, 0x2b2028), round(0.045, 0.1, 1.67, 0.29, 0x2b2028),
    paintedGeometry(new THREE.TorusGeometry(0.3, 0.07, 5, 12).rotateX(1.5).translate(0, 1.4, 0.03), 0xc4283c),
    paintedGeometry(new THREE.CylinderGeometry(0.09, 0.11, 0.6, 6).rotateZ(0.25).translate(0.48, 0.98, 0.1), 0x8a5aa0),
  ])!, mat);
  // In her other hand, the broom.
  const arm = new THREE.Mesh(mergeGeometries([
    paintedGeometry(new THREE.CylinderGeometry(0.09, 0.11, 0.62, 6).translate(0, 0.28, 0), 0x8a5aa0), round(0.1, 0, 0.62, 0, 0xf2b89a),
    paintedGeometry(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 5).translate(0, 0.9, 0.05), 0x8a5a30), paintedGeometry(new THREE.ConeGeometry(0.24, 0.5, 7).rotateX(Math.PI).translate(0, 1.9, 0.05), 0xd9b25c),
  ])!, mat);
  arm.position.set(-0.4, 1.2, 0.05);
  her.castShadow = arm.castShadow = true;
  gran.add(her, arm);
  gran.position.set(-1.25, 0.05, 2.75);
  gran.scale.setScalar(1.15);
  g.add(gran);

  let beam: THREE.Group | null = null;
  if (place.tidal) {
    beam = new THREE.Group();
    beam.position.set(-2.2, 9.2, -2.9);
    beam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2a0).multiplyScalar(1.6) })));
    const ray = new THREE.Mesh(new THREE.ConeGeometry(4.2, 46, 18, 1, true).translate(0, -23, 0).rotateZ(Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT = uv.y; vec4 m = modelViewMatrix*vec4(position,1.0); vN = normalMatrix*normal; vV = -m.xyz; gl_Position = projectionMatrix*m; }',
      fragmentShader: 'varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * e * vT * vT * 0.16, 1.0); }',
    }));
    ray.renderOrder = 6;
    beam.add(ray);
    g.add(beam);
  }
  g.position.set(place.croft.x, terrain(place).height(place.croft.x, place.croft.z), place.croft.z);
  g.rotation.y = place.croft.angle;
  g.updateMatrixWorld();
  return { root: g, arm, gran, lum: g.localToWorld(new THREE.Vector3(-2.5, 5.1, 0)), lamp: beam };
}

export interface Cairn { flame: THREE.Mesh; beam: THREE.Mesh; top: THREE.Vector3 }
function cairns(place: Place, root: THREE.Group): Cairn[] {
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        vUv = uv;
        vec4 m = modelViewMatrix*vec4(position,1.0);
        vN = normalMatrix*normal; vV = -m.xyz; gl_Position = projectionMatrix*m;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main(){
        float h = vUv.y;
        float e = abs(dot(normalize(vN), normalize(vV)));
        // Two fine copper helices carry the eye from the basket to the sky.
        float turn = vUv.x*2.0 - h*9.0 + uTime*0.32;
        float cord = abs(fract(turn)-0.5);
        float ribbon = 1.0-smoothstep(0.012, 0.04 + fwidth(turn)*0.5, cord);
        float fade = (1.0-h)*(1.0-h);
        float pool = e*e*e * (0.3 + 0.085*sin(uTime*2.0-h*9.0));
        vec3 shaft = vec3(1.0,0.61,0.27)*pool + vec3(1.0,0.76,0.32)*ribbon*0.36*e;
        gl_FragColor = vec4(shaft*fade,1.0);
      }`,
  });
  // Tongues that climb and tear, brightest where you look straight into them.
  const fire = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      uniform float uTime; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float h = position.y / 2.0, an = atan(position.z, position.x), off = modelMatrix[3].x;
        vec3 p = position;
        float lick = sin(an*3.0 + uTime*5.0 - h*7.0 + off)*0.5 + sin(an*5.0 - uTime*7.0 - h*5.0)*0.35;
        p.xz *= 1.0 + lick*0.5*h;
        p.x += sin(uTime*4.1 + h*5.0 + off)*0.2*h*h; p.z += cos(uTime*3.3 + h*4.0)*0.2*h*h;
        p.y *= 1.0 + 0.22*sin(an*2.0 + uTime*6.0)*h;
        vP = position; vH = h; vec4 m = modelViewMatrix*vec4(p, 1.0); vN = normalMatrix*normal; vV = -m.xyz; gl_Position = projectionMatrix*m;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      ${NOISE}
      // Comes round again every so often. Left to climb, the numbers get too big to be random, and the fire goes smooth.
      float fhash(vec2 p){ return hash21(mod(p, 97.0)); }
      float fnoise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(fhash(i), fhash(i+vec2(1,0)), f.x), mix(fhash(i+vec2(0,1)), fhash(i+vec2(1,1)), f.x), f.y);
      }
      void main(){
        float an = atan(vP.z, vP.x);
        float n = fnoise(vec2(an*2.2, vH*3.2 - uTime*2.6)) * 0.65 + fnoise(vec2(an*4.6 + 3.0, vH*6.0 - uTime*4.2)) * 0.35;
        float body = smoothstep(vH*0.95 - 0.12, vH*0.95 + 0.2, n + 0.18);
        float face = pow(abs(dot(normalize(vN), normalize(vV))), 1.3);
        float heat = body * face * (1.0 - vH*0.55);
        vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.1), smoothstep(0.1, 0.5, heat));
        c = mix(c, vec3(1.0, 0.86, 0.45), smoothstep(0.42, 0.85, heat));
        gl_FragColor = vec4(c * heat * 1.7, 1.0);
      }`,
  });
  const blaze = new THREE.LatheGeometry([[0.02, 0], [0.42, 0.12], [0.6, 0.45], [0.52, 0.9], [0.3, 1.4], [0.02, 2]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const bowl = shape(new THREE.CylinderGeometry(0.66, 0.34, 0.33, 12));
  const rim = shape(new THREE.TorusGeometry(0.65, 0.054, 5, 24).rotateX(Math.PI / 2));
  const beamShape = new THREE.CylinderGeometry(0.8, 0.8, 26, 24, 1, true).translate(0, 13, 0);
  return place.hills.map((h, i) => {
    const y = terrain(place).height(h.x, h.z);
    const heap = new Heap();
    let at = 0;
    // Flat stones, laid by hand, each a bit off the one below.
    for (let k = 0; k < 9; k++) {
      const r = 1.18 - k * 0.095;
      const tall = 0.26 + ((k * 5 + i) % 3) * 0.045;
      const n = k < 3 ? 4 - k : 1;
      for (let j = 0; j < n; j++) {
        const a = (j / n) * 6.283 + k * 1.3 + i;
        const d = n > 1 ? r * 0.52 : 0.09;
        const lie = spot(Math.cos(a) * d, at + tall * 0.45, Math.sin(a) * d, n > 1 ? r * 0.66 : r, tall * 0.62, (n > 1 ? r * 0.6 : r) * 0.86, a * 2, Math.sin(k * 2 + j + i) * 0.07);
        heap.rock(BALL, 1, i * 9 + k * 3 + j, 1, lie, (place.winter ? [0xc4c8d4, 0xb2b8c6, 0xd0ccd0] : [0xb4ad9e, 0x9c958c, 0xaa9c8c])[(j + k + i) % 3]!, place.winter ? 0xeef3f8 : k < 3 ? 0x98a060 : 0xb4ada0, 0.75);
      }
      at += tall;
    }
    // A blackened copper fire basket and stone kerb on each summit.
    // The outer stones follow the slope and stay below the runner's feet.
    heap.add(bowl, spot(0, at, 0, 1, 1, 1), 0x744333);
    heap.add(rim, spot(0, at + 0.16, 0, 1, 1, 1), 0xe9ac52);
    heap.add(rim, spot(0, at - 0.21, 0, 0.72, 0.6, 0.72), 0xb76032);
    // Four curled uprights above the fire bowl, all in the existing batch.
    for (let arm = 0; arm < 4; arm++) {
      const a = arm * Math.PI / 2 + 0.52;
      const x = Math.sin(a), z = Math.cos(a);
      heap.add(BOX, spot(x*.65, at+.33, z*.65, .085, .42, .075, a), 0x542f2a);
      heap.add(FLOWER, spot(x*.65, at+.58, z*.65, .13,.22,.13,a), 0xe9ac52);
    }
    for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6;
      const x = Math.sin(a), z = Math.cos(a);
      heap.add(BOX, spot(x * 0.52, at + 0.03, z * 0.52, 0.085, 0.44, 0.075, a, 0), 0x392835);
      heap.add(BOX, spot(x * 0.34, at + 0.195, z * 0.34, 0.22, 0.12, 0.35, a + 0.27), 0x352733);
      const r = 1.64 + 0.055 * Math.sin(j * 8);
      const foot = terrain(place).height(h.x + x * r, h.z + z * r) - y;
      heap.rock(BALL, 1, 40 + j + i, 1, spot(x * r, foot, z * r, 0.41, j % 3 ? 0.2 : 0.34, 0.32, a), 0x645968, place.winter ? 0xe5edf6 : 0xb2ad89, 0.65);
    }
    at += 0.24;
    const m = new THREE.Mesh(heap.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.position.set(h.x, y, h.z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    const flame = new THREE.Mesh(blaze, fire);
    flame.position.set(h.x, y + at - 0.1, h.z);
    flame.visible = false;
    flame.renderOrder = 6;
    root.add(flame);
    const beam = new THREE.Mesh(beamShape, beamMat);
    beam.position.set(h.x, y + at - 0.3, h.z);
    root.add(beam);
    return { flame, beam, top: new THREE.Vector3(h.x, y + at + 0.6, h.z) };
  });
}

interface Mood { sun: number; power: number; dir: [number, number, number]; high: number; low: number; fill: number; fog: number; top: number; rim: number; mist: number; night: number }
const MOODS: readonly Mood[] = [
  { sun: 0xffd294, power: 3.85, dir: [-0.8, 0.62, 0.42], high: 0xabc7ee, low: 0x725460, fill: 1.75, fog: 0xe7b58c, top: 0x6f93c4, rim: 0xffd39a, mist: 0xf0c6a4, night: 0 },
  { sun: 0xff8f52, power: 3.9, dir: [-0.88, 0.4, 0.3], high: 0x9a8fd0, low: 0x7a5660, fill: 2.0, fog: 0xd08a80, top: 0x4d5a9c, rim: 0xffb070, mist: 0xdf9d96, night: 0.05 },
  { sun: 0xe8748a, power: 2.6, dir: [-0.8, 0.36, 0.1], high: 0x9296d4, low: 0x64566c, fill: 2.5, fog: 0x86689a, top: 0x2b3170, rim: 0xff9db0, mist: 0x9a78a6, night: 0.45 },
  { sun: 0xbccfff, power: 2.8, dir: [0.45, 0.8, -0.35], high: 0x8aa0e0, low: 0x46506a, fill: 2.1, fog: 0x3c4d78, top: 0x0f1a42, rim: 0xb9d2ff, mist: 0x5d78a8, night: 1 },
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

/** Down at the shore the light is clean, then peach, and then the moon is on the water. */
const SHORE: readonly Mood[] = [
  { sun: 0xfff0d0, power: 3.7, dir: [-0.7, 0.72, 0.42], high: 0xa9cbea, low: 0x8f8668, fill: 1.6, fog: 0xc4dde6, top: 0x4a95cc, rim: 0xfff2d0, mist: 0xe6f0f0, night: 0 },
  { sun: 0xffbe84, power: 3.6, dir: [-0.88, 0.42, 0.3], high: 0xa3aede, low: 0x8a7068, fill: 1.8, fog: 0xf0bfa0, top: 0x5a86c0, rim: 0xffd6a0, mist: 0xf4d0b8, night: 0 },
  { sun: 0xff9a68, power: 3.2, dir: [-0.8, 0.36, 0.1], high: 0x7f92e2, low: 0x5c5c84, fill: 2.0, fog: 0xa47c9c, top: 0x35458c, rim: 0xffb0b0, mist: 0xc09ab4, night: 0.4 },
  { sun: 0xc4dcff, power: 2.7, dir: [0.45, 0.8, -0.35], high: 0x7fa6e4, low: 0x40546e, fill: 1.9, fog: 0x35557e, top: 0x0e2350, rim: 0xcfe6ff, mist: 0x6a8cb4, night: 1.1 },
  { sun: 0xffe2b0, power: 4.0, dir: [0.85, 0.5, 0.3], high: 0xb4d4f2, low: 0x8f866c, fill: 1.6, fog: 0xf0dcc4, top: 0x68aedc, rim: 0xfff0cc, mist: 0xfaeadc, night: 0 },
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
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5)*2.0; gl_FragColor = vec4(vec3(1.05), vA*(1.0 - smoothstep(0.3, 1.0, d))); }',
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 7;
  return pts;
}

/** What takes long to work out for a moor. */
export interface Parts { land: ReturnType<typeof ground>; wall: THREE.Group; things: THREE.Group; home: Croft; cairns: Cairn[] }
export function* moor(place: Place): Generator<void, Parts> {
  yield;
  terrain(place);
  yield;
  const land = ground(place);
  yield;
  const wall = dyke(place);
  yield;
  const things = standing(place);
  yield;
  const home = croft(place);
  yield;
  return { land, wall, things, home, cairns: cairns(place, wall) };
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
  readonly croft: Croft;
  private readonly streams: THREE.Mesh | null;
  private readonly grass: Grass;
  private readonly map: MoorMap;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly fires = [0, 1].map(() => new THREE.PointLight(0xff8a30, 0, 26, 1.6));
  readonly fog = new THREE.Fog(0xffffff, 40, 125);
  readonly dir = new THREE.Vector3();

  /** The first world of all has no shader for its map yet. It waits for `warm` with the map. */
  constructor(place: Place, renderer: THREE.WebGLRenderer, { land, wall, things, home, cairns }: Parts, first = false) {
    this.place = place;
    this.renderer = renderer;
    this.map = new MoorMap(land.whole, matchMedia('(pointer: coarse)').matches ? 1024 : 2048, plan(place));
    land.map.value = this.map.target.texture;
    if (!first) this.bake();
    this.grass = grass(place, land.map);
    this.loch = water(place);
    this.snow = place.winter ? snowfall(1500) : null;
    if (this.snow) this.root.add(this.snow);
    this.croft = home;
    this.streams = burns(place);
    if (this.streams) this.root.add(this.streams);
    this.root.add(wall, land.tiles, this.grass.mesh, this.loch, this.dome, things, this.croft.root, this.fill, this.sun, this.sun.target, ...this.fires);
    this.cairns = cairns;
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

  /** Nobody is here. Keep the picture of the ground, which is slow to make, and give back the shadows, which aren't. */
  rest(): void {
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  async warm(): Promise<void> {
    await this.map.warm(this.renderer);
    this.bake();
  }

  /** Has to be done again if the graphics card forgets everything. */
  bake(): void {
    this.map.draw(this.renderer, this.place.winter, this.place.tidal);
  }

  /** `mood` runs 0 (golden hour) to 3 (night), and 4 is the morning after. */
  setMood(mood: number): void {
    const all = this.place.winter ? COLD : this.place.tidal ? SHORE : MOODS;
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
    shared.uCloud.value = (this.place.winter ? 0.3 : 0.44) * (1 - 0.5 * Math.min(1, u.uNight!.value as number));
    for (const m of [this.loch, this.streams]) if (m) this.wash((m.material as THREE.ShaderMaterial).uniforms, u.uTop!.value as THREE.Color);
  }
  /** Water takes its colours from the sky. */
  private wash(w: Record<string, THREE.IUniform>, top: THREE.Color): void {
    (w.uSky!.value as THREE.Color).copy(top).lerp(this.fog.color, 0.5);
    (w.uFogC!.value as THREE.Color).copy(this.fog.color);
    (w.uSunny!.value as THREE.Color).copy(this.fill.color).multiplyScalar(this.fill.intensity * 0.3).add(tmp.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.1));
  }

  /** `blow` is how far the wind has carried things so far. */
  flakes(at: THREE.Vector3, blow: THREE.Vector2, px: number): void {
    if (!this.snow) return;
    const u = (this.snow.material as THREE.ShaderMaterial).uniforms;
    (u.uAt!.value as THREE.Vector3).copy(at).y += 8;
    (u.uBlow!.value as THREE.Vector2).copy(blow);
    u.uPx!.value = px;
  }

  /** Haze starts beyond him, however far back the picture is taken from. */
  haze(back: number): void {
    const k = Math.max(1, back / 1.12);
    this.fog.near = 40 * k;
    this.fog.far = 125 * k;
    for (const m of [this.loch, this.streams]) if (m) ((m.material as THREE.ShaderMaterial).uniforms.uFar!.value as THREE.Vector2).set(this.fog.near, this.fog.far);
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

  /** `ready` is whether there is a pie out, `sea` where the water stands. */
  live(time: number, ready: boolean, sea: number): void {
    if (this.place.tidal) this.loch.position.y = sea;
    const { arm, gran, lamp } = this.croft;
    arm.rotation.z = ready ? 0.35 + Math.sin(time * 5) * 0.5 : 0.12;
    gran.position.y = 0.05 + (ready ? Math.abs(Math.sin(time * 5)) * 0.08 : 0);
    gran.rotation.y = Math.sin(time * 0.7) * 0.25;
    if (lamp) lamp.rotation.y = time * 0.4;
  }

  /** `reel` is the hills he has already been round on this one. The rest light up for him to run to. */
  burn(lit: readonly boolean[], heat: readonly number[], reel: readonly number[], time: number, x: number, z: number): void {
    const hot: { d: number; i: number }[] = [];
    this.cairns.forEach((c, i) => {
      const k = lit[i] ? 0.55 + Math.min(1, heat[i]! / 6) * 0.9 : 0;
      c.flame.visible = k > 0;
      c.beam.visible = !lit[i] || (reel.length > 0 && !reel.includes(i));
      c.flame.scale.set(k * 1.25, k * (1.25 + 0.12 * Math.sin(time * 5 + i * 2)), k * 1.25);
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
