import type { TwistyPlayer } from 'cubing/twisty';
import type { BoxGeometry, BufferGeometry, Mesh, MeshBasicMaterial, Object3D } from 'three';
import type { CubeFace } from './cubeControls';
import { puzzles, type PuzzleId } from './puzzles';

const directions = {
  U: ['y', 1],
  F: ['z', 1],
  R: ['x', 1],
  L: ['x', -1],
  B: ['z', -1],
  D: ['y', -1],
} as const;

const axes = ['x', 'y', 'z'] as const;
type CubieMesh = Mesh<BoxGeometry, MeshBasicMaterial>;

function isCubieFoundation(object: Object3D): object is CubieMesh {
  const mesh = object as CubieMesh;
  return mesh.isMesh && mesh.geometry.type === 'BoxGeometry' && mesh.material.isMeshBasicMaterial;
}

async function highlightGeometry(cube: Object3D, id: PuzzleId) {
  if (id === '3x3x3') {
    const template = cube.children.flatMap((cubie) => cubie.children).find(isCubieFoundation);
    if (!template) throw new Error('The 3×3 foundation geometry is unavailable.');
    return { template, halfWidth: 1.5 };
  }

  // The geometry also contains floating hint stickers even when their materials are hidden.
  let halfWidth = 0;
  for (const child of cube.children) {
    const mesh = child as Mesh<BufferGeometry>;
    if (!mesh.isMesh || !Array.isArray(mesh.material)) continue;

    const { geometry, material } = mesh;
    const positions = geometry.getAttribute('position');
    for (const group of geometry.groups) {
      if (!material[group.materialIndex ?? 0]?.visible) continue;
      for (let i = group.start; i < group.start + group.count; i++) {
        const index = geometry.index?.getX(i) ?? i;
        halfWidth = Math.max(halfWidth, Math.abs(positions.getX(index) * mesh.scale.x));
      }
    }
  }
  if (halfWidth === 0) throw new Error('Visible cube geometry is unavailable.');
  const [{ BoxGeometry }, { Mesh }, { MeshBasicMaterial }] = await Promise.all([
    import('three/src/geometries/BoxGeometry.js'),
    import('three/src/objects/Mesh.js'),
    import('three/src/materials/MeshBasicMaterial.js'),
  ]);
  const template = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  return {
    template, halfWidth,
    dispose: () => {
      template.geometry.dispose();
      template.material.dispose();
    },
  };
}

export async function addFaceHighlight(player: TwistyPlayer, id: PuzzleId, face: CubeFace): Promise<() => void> {
  const cube = await player.experimentalCurrentThreeJSPuzzleObject();
  const vantages = [...await player.experimentalCurrentVantages()];
  const { template, halfWidth, dispose } = await highlightGeometry(cube, id);

  const width = halfWidth * 2;
  const layerDepth = width / puzzles[id].layers;
  const padding = width * (0.07 / 3);
  const [axis, sign] = directions[face];
  const center = cube.position.clone().set(0, 0, 0);
  center[axis] = sign * (halfWidth - layerDepth / 2);
  const span = cube.scale.clone().setScalar(width + padding);
  span[axis] = layerDepth + padding;

  const theme = document.documentElement.dataset.theme;
  const light = theme === 'light' || (theme !== 'dark' && !matchMedia('(prefers-color-scheme: dark)').matches);
  const glow = template.material.clone();
  glow.color.setHex(light ? 0x629ce9 : 0xffeab0);
  glow.transparent = true;
  glow.opacity = 0.12;
  glow.depthWrite = false;
  const edge = glow.clone();
  edge.color.setHex(light ? 0x164c9c : 0xffeab0);
  edge.opacity = light ? 0.88 : 0.54;
  const edgeWidth = width * ((light ? 0.032 : 0.023) / 3);

  const shell = template.clone(false);
  shell.name = 'face-layer-highlight';
  shell.material = glow;
  shell.position.copy(center);
  shell.scale.copy(span);
  shell.renderOrder = 2;
  cube.add(shell);

  const rails = axes.flatMap((along) => {
    const [across, depth] = axes.filter((other) => other !== along);
    return [-1, 1].flatMap((side) => [-1, 1].map((level) => {
      const rail = template.clone(false);
      rail.material = edge;
      rail.position.copy(center);
      rail.position[across] += side * span[across] / 2;
      rail.position[depth] += level * span[depth] / 2;
      rail.scale.set(edgeWidth, edgeWidth, edgeWidth);
      rail.scale[along] = span[along];
      rail.renderOrder = 3;
      cube.add(rail);
      return rail;
    }));
  });

  const render = () => {
    for (const vantage of vantages) vantage.scheduleRender();
  };
  render();

  return () => {
    cube.remove(shell, ...rails);
    glow.dispose();
    edge.dispose();
    dispose?.();
    for (const vantage of vantages) {
      void vantage.render().catch(() => vantage.scheduleRender());
    }
  };
}
