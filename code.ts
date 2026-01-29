// IsoForge - Interactive Engine

console.log('IsoForge: Interactive Engine started');

// --- Interfaces ---
interface Point { x: number; y: number }
interface Dims { w: number; h: number; d: number }
interface IsoMeta {
  type: 'ISO_SHAPE';
  id: string;
  shape: string;
  dims: Dims;
  color: string;
  orient: number;
  facesVisible?: { top: boolean, left: boolean, right: boolean };
  shading?: { lightDir: 'TL' | 'TR', shadows: boolean };
}

// --- Helpers ---

function rgbToHex(rgb: { r: number, g: number, b: number }) {
  const toHex = (v: number) => {
    const hex = Math.round(v * 255).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };
  return '#' + toHex(rgb.r) + toHex(rgb.g) + toHex(rgb.b);
}

function hexToRgb(hex: string): { r: number, g: number, b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16) / 255,
    g: parseInt(result[2], 16) / 255,
    b: parseInt(result[3], 16) / 255
  } : { r: 0.5, g: 0.5, b: 0.5 };
}

function adjustBrightness(color: { r: number, g: number, b: number }, factor: number) {
  return {
    r: Math.max(0, Math.min(1, color.r * factor)),
    g: Math.max(0, Math.min(1, color.g * factor)),
    b: Math.max(0, Math.min(1, color.b * factor))
  };
}

function projectIso(x: number, y: number, z: number, orient: number): Point {
  let tx = x, ty = y;
  if (orient === 1) { tx = y; ty = -x; }
  else if (orient === 2) { tx = -y; ty = x; }
  else if (orient === 3) { tx = -x; ty = -y; }

  const u = (tx - ty);
  const v = (tx + ty) / 2 - z;
  return { x: u, y: v };
}

async function createPoly(points: Point[], color: any, name: string): Promise<VectorNode> {
  const node = figma.createVector();
  node.name = name;
  node.fills = [{ type: 'SOLID', color }];
  node.strokes = [];
  await node.setVectorNetworkAsync({
    vertices: points,
    segments: points.map((_, i) => ({ start: i, end: (i + 1) % points.length }))
  });
  return node;
}

// --- Shape Generators (Geometry Only) ---

async function generateCubeGeometry(dims: Dims, color: string, orient: number, faces: { top: boolean, left: boolean, right: boolean } = { top: true, left: true, right: true }, shading?: { lightDir: 'TL' | 'TR', shadows: boolean }): Promise<VectorNode[]> {
  const c = hexToRgb(color);

  // Dynamic Shading
  const light = shading?.lightDir || 'TL';
  const topC = c;
  const leftC = light === 'TL' ? adjustBrightness(c, 0.85) : adjustBrightness(c, 0.6);
  const rightC = light === 'TL' ? adjustBrightness(c, 0.6) : adjustBrightness(c, 0.85);

  const t1 = projectIso(0, 0, dims.h, orient);
  const t2 = projectIso(dims.w, 0, dims.h, orient);
  const t3 = projectIso(dims.w, dims.d, dims.h, orient);
  const t4 = projectIso(0, dims.d, dims.h, orient);

  const b2 = projectIso(dims.w, 0, 0, orient);
  const b3 = projectIso(dims.w, dims.d, 0, orient);
  const b4 = projectIso(0, dims.d, 0, orient);

  const nodes: VectorNode[] = [];

  if (faces.top) nodes.push(await createPoly([t1, t2, t3, t4], topC, 'Top'));
  if (faces.left) nodes.push(await createPoly([t4, t3, b3, b4], leftC, 'Left'));
  if (faces.right) nodes.push(await createPoly([t3, t2, b2, b3], rightC, 'Right'));

  // Shadow
  if (shading?.shadows) {
    // Ground Shadow: A flattened diamond shape at Z=0
    // We can simulate a "blur" by just using low opacity black for now, 
    // or properly using figma.createVector() with effects if we were not inside a node generator.
    // Since we are returning nodes to be grouped, we can return a VectorNode with effects.

    // Project shadow points (flat on ground)
    const s1 = projectIso(0, 0, 0, orient);
    const s2 = projectIso(dims.w, 0, 0, orient);
    const s3 = projectIso(dims.w, dims.d, 0, orient);
    const s4 = projectIso(0, dims.d, 0, orient);

    // Offset slightly to avoid z-fighting with bottom face if it exists
    // Actually, shadows should be *below* everything. The group order handles this if we push it first?
    // Current loop pushes it last, which puts it ON TOP. We should push it first.

    // Let's create it
    const shadNode = await createPoly([s1, s2, s3, s4], { r: 0, g: 0, b: 0 }, 'Shadow');
    shadNode.opacity = 0.2;
    shadNode.blendMode = 'MULTIPLY';

    // Add simple blur
    shadNode.effects = [{
      type: 'LAYER_BLUR',
      radius: 15,
      visible: true
    } as Effect];

    // Insert at START of array so it renders behind
    nodes.unshift(shadNode);
  }

  return nodes;
}

async function generatePyramidGeometry(dims: Dims, color: string, orient: number, faces?: { top: boolean, left: boolean, right: boolean }): Promise<VectorNode[]> {
  const c = hexToRgb(color);
  const apex = projectIso(dims.w / 2, dims.d / 2, dims.h, orient);
  const b2 = projectIso(dims.w, 0, 0, orient);
  const b3 = projectIso(dims.w, dims.d, 0, orient);
  const b4 = projectIso(0, dims.d, 0, orient);

  const nodes: VectorNode[] = [];
  // Pyramid "Faces" are slightly different mapping: 
  // Custom mapping: Face 1 (Front/Right) -> Right toggle?
  // Face 2 (Left) -> Left toggle?
  // No real "Top"

  const f = faces || { top: true, left: true, right: true };

  // Face 1 (Front-Rightish)
  if (f.right) nodes.push(await createPoly([apex, b2, b3], adjustBrightness(c, 0.9), 'Face Front'));

  // Face 2 (Front-Leftish)
  if (f.left) nodes.push(await createPoly([apex, b3, b4], adjustBrightness(c, 0.7), 'Face Side'));

  return nodes;
}

async function generateStairsGeometry(dims: Dims, color: string, orient: number, faces?: { top: boolean, left: boolean, right: boolean }): Promise<VectorNode[]> {
  const steps = 4;
  const nodes: VectorNode[] = [];
  const c = hexToRgb(color);
  const f = faces || { top: true, left: true, right: true };

  const stepW = dims.w;
  const stepD = dims.d / steps;
  const stepH = dims.h / steps;

  for (let i = 0; i < steps; i++) {
    const zBase = i * stepH;
    const yBase = i * stepD;

    const t1 = projectIso(0, yBase, zBase + stepH, orient);
    const t2 = projectIso(stepW, yBase, zBase + stepH, orient);
    const t3 = projectIso(stepW, yBase + stepD, zBase + stepH, orient);
    const t4 = projectIso(0, yBase + stepD, zBase + stepH, orient);
    const b2 = projectIso(stepW, yBase, zBase, orient);
    const b3 = projectIso(stepW, yBase + stepD, zBase, orient);
    const b4 = projectIso(0, yBase + stepD, zBase, orient);

    if (f.top) nodes.push(await createPoly([t1, t2, t3, t4], c, 'Step Top'));
    if (f.left) nodes.push(await createPoly([t4, t3, b3, b4], adjustBrightness(c, 0.8), 'Step Side'));
    if (f.right) nodes.push(await createPoly([t3, t2, b2, b3], adjustBrightness(c, 0.6), 'Step Front'));
  }
  return nodes;
}

// --- Conversion & Creation Logic ---

async function convertSelectionToIso(depth: number) {
  const sel = figma.currentPage.selection;
  const newSelection: SceneNode[] = [];
  for (const node of sel) {
    const w = node.width;
    const h = node.height;
    const dims: Dims = { w: w, h: depth, d: h };
    const orient = 0;
    let color = '#CCCCCC';
    if ('fills' in node && Array.isArray(node.fills)) {
      const fill = node.fills.find(f => f.type === 'SOLID');
      if (fill) color = rgbToHex(fill.color);
    }
    const nodes = await generateCubeGeometry(dims, color, orient);
    const group = figma.group(nodes, figma.currentPage);
    group.name = 'Iso ' + node.name;
    const meta: IsoMeta = { type: 'ISO_SHAPE', id: group.id, shape: 'slab', dims, color, orient, facesVisible: { top: true, left: true, right: true } };
    group.setPluginData('isoMeta', JSON.stringify(meta));
    group.x = node.x + node.width / 2 - group.width / 2;
    group.y = node.y + node.height / 2 - group.height / 2;
    node.visible = false;
    newSelection.push(group);
  }
  figma.currentPage.selection = newSelection;
}

async function createNewShape(shape: string, dims: Dims, color: string, orient: number) {
  const center = figma.viewport.center;
  // 1. Generate Nodes First
  let nodes: SceneNode[] = [];

  if (shape === 'pyramid') {
    nodes = await generatePyramidGeometry(dims, color, orient);
  } else if (shape === 'stairs') {
    nodes = await generateStairsGeometry(dims, color, orient);
  } else {
    // Default to Cube/Slab logic (handles highrise, road, water, park, etc.)
    nodes = await generateCubeGeometry(dims, color, orient);
  }

  if (nodes.length === 0) return null;
  const group = figma.group(nodes, figma.currentPage);
  group.name = 'Iso ' + shape;
  const meta: IsoMeta = { type: 'ISO_SHAPE', id: group.id, shape, dims, color, orient, facesVisible: { top: true, left: true, right: true } };
  group.setPluginData('isoMeta', JSON.stringify(meta));
  group.x = center.x - group.width / 2;
  group.y = center.y - group.height / 2;
  figma.currentPage.selection = [group];
  return group;
}

// --- Scene Logic ---
// --- Scene Logic ---

async function createCityScene() {
  const CELL = 120; // Size of a city block
  const ROAD_W = 40;
  const GAP = 10;

  // 1. Roads (Cross)
  // Horizontal Road
  await createNewShape('road_straight', { w: (CELL * 2 + ROAD_W), h: 5, d: ROAD_W }, '#2C3E50', 0);
  // Vertical Road (Split into two to avoid z-fighting or just one long crossing)
  const vRoad = await createNewShape('road_straight', { w: ROAD_W, h: 5, d: (CELL * 2 + ROAD_W) }, '#2C3E50', 0);
  if (vRoad) { vRoad.x += 0; vRoad.y += 0; } // Center it? Logic needs center ref.

  // Let's build relative to center (0,0)
  // We need a helper to place objects at Iso coordinates... 
  // For now, we utilize the fact that createNewShape centers at Viewport.
  // We will simple move the selection after creation.

  const move = (node: SceneNode, dx: number, dy: number) => {
    node.x += dx;
    node.y += dy;
  };

  // Block 1 (Top-Left): Skyscrapers
  const b1_x = -CELL / 1.5; const b1_y = -CELL / 1.5;
  const t1 = await createNewShape('highrise', { w: 40, h: 160, d: 40 }, '#34495E', 0);
  if (t1) move(t1, b1_x, b1_y);

  const t2 = await createNewShape('highrise', { w: 30, h: 120, d: 30 }, '#2E4053', 0);
  if (t2) move(t2, b1_x + 40, b1_y + 20);

  // Block 2 (Top-Right): Park
  const b2_x = CELL / 1.5; const b2_y = -CELL / 1.5;
  const park = await createNewShape('park', { w: 80, h: 5, d: 80 }, '#27AE60', 0);
  if (park) move(park, b2_x, b2_y);
  // Trees (Pyramids)
  const tree1 = await createNewShape('pyramid', { w: 20, h: 40, d: 20 }, '#2ECC71', 0);
  if (tree1) move(tree1, b2_x - 20, b2_y - 20);

  // Block 3 (Bottom-Left): Water
  const b3_x = -CELL / 1.5; const b3_y = CELL / 1.5;
  const river = await createNewShape('water', { w: 100, h: 2, d: 100 }, '#5DADE2', 0);
  if (river) move(river, b3_x, b3_y);

  // Block 4 (Bottom-Right): Commercial
  const b4_x = CELL / 1.5; const b4_y = CELL / 1.5;
  const mall = await createNewShape('slab', { w: 80, h: 40, d: 60 }, '#E67E22', 0);
  if (mall) move(mall, b4_x, b4_y);

  // Group all
  const selection = figma.currentPage.selection;
  if (selection.length > 0) {
    const cityGroup = figma.group(selection, figma.currentPage);
    cityGroup.name = "Micro City Block";
  }
}

async function createScene(sceneId: string) {
  if (sceneId === 'scene_3tier') {
    const s1 = await createNewShape('slab', { w: 160, h: 10, d: 160 }, '#333333', 0);
    const s2 = await createNewShape('pillar', { w: 40, h: 80, d: 40 }, '#007AFF', 0);
    const s3 = await createNewShape('pillar', { w: 40, h: 80, d: 40 }, '#007AFF', 0);

    if (s1) { s1.x -= 0; s1.y += 0; }
    if (s2) { s2.x -= 40; s2.y -= 40; }
    if (s3) { s3.x += 40; s3.y -= 20; }

    figma.currentPage.selection = [s1, s2, s3].filter(n => n !== null) as SceneNode[];
    figma.group(figma.currentPage.selection, figma.currentPage).name = "3-Tier Scene";
  } else if (sceneId === 'scene_city_micro') {
    await createCityScene();
  }
}

async function batchUpdate(settings: any) {
  const sel = figma.currentPage.selection;
  // If empty, define scope? For now, selection only.
  for (const node of sel) {
    const metaStr = node.getPluginData('isoMeta');
    if (metaStr) {
      const meta = JSON.parse(metaStr) as IsoMeta;
      meta.shading = settings;
      node.setPluginData('isoMeta', JSON.stringify(meta));
      // Trigger regen
      await updateShapeGeometry(node as GroupNode, meta.shape, meta.dims, meta.color, meta.orient, meta.facesVisible, meta.shading);
    }
  }
}

async function updateShapeGeometry(group: GroupNode, shape: string, dims: Dims, color: string, orient: number, faces?: any, shading?: any) {
  const oldChildren = [...group.children];
  let nodes: SceneNode[] = [];

  // Pass shading/faces to generators
  if (shape === 'pyramid') nodes = await generatePyramidGeometry(dims, color, orient);
  else if (shape === 'stairs') nodes = await generateStairsGeometry(dims, color, orient);
  else nodes = await generateCubeGeometry(dims, color, orient, faces, shading);

  for (const n of nodes) group.appendChild(n);
  for (const child of oldChildren) child.remove();
}

// --- Event Loops ---

try {
  figma.showUI(__html__, { width: 320, height: 600 });
  console.log('UI Shown');
} catch (e) {
  console.error('Failed to show UI:', e);
}

// Selection Listener
figma.on('selectionchange', async () => {
  try {
    const sel = figma.currentPage.selection;
    const uiData = [];

    for (const node of sel) {
      const metaStr = node.getPluginData('isoMeta');
      if (metaStr) {
        const meta = JSON.parse(metaStr);
        meta.id = node.id;
        uiData.push(meta);
      }
    }

    figma.ui.postMessage({ type: 'SELECTION_CHANGED', selection: uiData });
  } catch (err) {
    console.error('Selection Error:', err);
  }
});

// UI Message Listener
figma.ui.onmessage = async (msg) => {
  try {
    console.log('Msg:', msg.type);
    if (msg.type === 'CREATE') {
      await createNewShape(msg.shape, msg.dims, msg.color, msg.orient);
    }

    if (msg.type === 'UPDATE') {
      const node = await figma.getNodeByIdAsync(msg.id);
      if (node && node.type === 'GROUP') {
        const metaStr = node.getPluginData('isoMeta');
        if (metaStr) {
          const meta = JSON.parse(metaStr) as IsoMeta;
          if (msg.dims) meta.dims = msg.dims;
          if (msg.color) meta.color = msg.color;
          if (msg.facesVisible) meta.facesVisible = msg.facesVisible;

          node.setPluginData('isoMeta', JSON.stringify(meta));
          await updateShapeGeometry(node as GroupNode, meta.shape, meta.dims, meta.color, meta.orient, meta.facesVisible);
        }
      }
    }

    if (msg.type === 'CONVERT_SELECTION') {
      await convertSelectionToIso(msg.depth);
    }

    if (msg.type === 'CREATE_SCENE') {
      await createScene(msg.sceneId);
    }

    if (msg.type === 'BATCH_UPDATE') {
      await batchUpdate(msg.settings);
    }
  } catch (err) {
    console.error('Message Error:', err);
    figma.notify('Error: ' + err);
  }
};
