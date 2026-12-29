/** Builds shaders before they are needed. three builds each one as it is first drawn, and the page stops until it is done. */
import * as THREE from 'three';

/** Queue the same shaders on renderers that cannot report parallel compilation progress. */
export async function compile(renderer: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene): Promise<void> {
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(what, camera, scene);
  else renderer.compile(what, camera, scene);
}

type Drawn = THREE.Mesh | THREE.Points;
const isDrawn = (o: THREE.Object3D): o is Drawn => o instanceof THREE.Mesh || o instanceof THREE.Points;
const all = (o: Drawn): THREE.Material[] => [o.material].flat();
/** The same thing in all but what it is made of, and without what hangs from it. */
const like = (o: Drawn, material: THREE.Material): THREE.Object3D => Object.create(o, { material: { value: material }, children: { value: [] } }) as THREE.Object3D;
const build = (renderer: THREE.WebGLRenderer, stands: THREE.Object3D[], scene: THREE.Scene, camera: THREE.Camera): Promise<unknown> => {
  const some = new THREE.Group();
  some.children = stands;
  return compile(renderer, some, camera, scene);
};

/** The side of a thing that three draws into a shadow map, for the side it shows. */
const AWAY = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
/** Kept, because three throws a shader away with the last material that uses it. */
const depth = new Map<string, THREE.MeshDepthMaterial>();
const target = new THREE.WebGLRenderTarget(1, 1);

/** The ones for shadows, which `compileAsync` leaves out. */
export async function warmShadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const stands: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.castShadow || !(o instanceof THREE.Mesh)) return;
    for (const m of all(o)) {
      const side = m.shadowSide ?? AWAY[m.side];
      // One for each shader, because three only waits for the last shader of a material.
      const kind = `${side} ${o instanceof THREE.InstancedMesh ? (o.instanceColor ? 'coloured' : 'many') : 'one'}`;
      let material = depth.get(kind);
      if (!material) depth.set(kind, (material = new THREE.MeshDepthMaterial({ side })));
      stands.push(like(o, material));
    }
  });
  // Shadows are drawn to a target, not to the screen, and without fog. Both make another shader.
  const { fog } = scene;
  const was = renderer.getRenderTarget();
  scene.fog = null;
  renderer.setRenderTarget(target);
  const built = build(renderer, stands, scene, camera);
  renderer.setRenderTarget(was);
  scene.fog = fog;
  await built;
}

/**
 * The ones that change when `who` comes in and brings lamps: his own, and all that the light falls on.
 * Anything else would change over to a new shader that does the same, and wait for it.
 */
export async function warmLit(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, who: THREE.Object3D): Promise<void> {
  const his = new Set<THREE.Object3D>();
  who.traverse((o) => his.add(o));
  const stands: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (isDrawn(o)) for (const m of all(o)) if (his.has(o) || m instanceof THREE.MeshLambertMaterial) stands.push(like(o, m));
  });
  await build(renderer, stands, scene, camera);
}
