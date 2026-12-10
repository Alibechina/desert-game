// Общий 3D-код: карта, предметы, персонажи. Используется и хостом, и игроками.
import * as THREE from 'three';

export const CFG = window.GAME_CONFIG;
export { THREE };

// ---------- мелочи ----------
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function ar(n) { return String(n).replace(/[0-9]/g, d => AR_DIGITS[d]); }

const matCache = new Map();
export function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {})));
  return matCache.get(key);
}
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }

export async function loadFonts() {
  try { await Promise.race([document.fonts.load('700 48px Cairo'), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
}

// ---------- рендерер ----------
export function makeRenderer(canvas, isHost) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const maxPR = isHost ? 2 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPR));
  renderer.setClearColor(0xf3dfb4);
  return renderer;
}

export function makeIsoCamera(viewHeight) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  cam.userData.viewHeight = viewHeight;
  cam.userData.offset = new THREE.Vector3(1, 1.25, 1).normalize().multiplyScalar(120);
  return cam;
}
export function resizeCamera(cam, renderer) {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const vh = cam.userData.viewHeight; const aspect = w / h;
  let halfH = vh / 2, halfW = halfH * aspect;
  // на узком экране (телефон вертикально) не даём картинке стать слишком мелкой
  cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH;
  cam.updateProjectionMatrix();
}
export function placeCamera(cam, target) {
  cam.position.copy(target).add(cam.userData.offset);
  cam.lookAt(target);
}

// Перевод джойстика (вправо, вверх по экрану) в направление в мире
export function screenToWorld(jx, jy) {
  const s = Math.SQRT1_2;
  return { x: (jx - jy) * s, z: (-jx - jy) * s };
}

export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0xb08850, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(20, 40, 10);
  scene.add(sun);
}

// ---------- текст на табличках ----------
export function textSprite(text, opts = {}) {
  const fontSize = opts.fontSize || 64;
  const pad = 24;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `700 ${fontSize}px Cairo, "Noto Naskh Arabic", Tahoma, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = Math.ceil(fontSize * 1.6);
  c.width = w; c.height = h;
  ctx.font = font; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (opts.bg !== null) {
    ctx.fillStyle = opts.bg || 'rgba(255,255,255,0.92)';
    roundRect(ctx, 2, 2, w - 4, h - 4, h * 0.3); ctx.fill();
    if (opts.border) { ctx.strokeStyle = opts.border; ctx.lineWidth = 6; ctx.stroke(); }
  }
  ctx.fillStyle = opts.color || '#2b1d0e';
  ctx.fillText(text, w / 2, h / 2 + fontSize * 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== false, transparent: true }));
  const scale = opts.scale || 1;
  sp.scale.set((w / h) * scale, scale, 1);
  sp.renderOrder = opts.renderOrder || 1;
  return sp;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- модели предметов (из простых фигур) ----------
const G = {
  sphere: new THREE.SphereGeometry(1, 14, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.CylinderGeometry(0.45, 1, 1, 14),
  torus: new THREE.TorusGeometry(1, 0.25, 6, 14),
  square: new THREE.TorusGeometry(1, 0.14, 4, 4),
  star: new THREE.OctahedronGeometry(1, 0),
  smile: new THREE.TorusGeometry(1, 0.22, 5, 12, Math.PI),
};
// part: [geometry, color, position[x,y,z], scale[x,y,z], rotation[x,y,z]]
export function itemParts(model, color) {
  const dark = shade(color, 0.7), light = shade(color, 1.2);
  switch (model) {
    case 'teapot': return [
      [G.sphere, color, [0, 0.28, 0], [0.3, 0.26, 0.3]],
      [G.cyl, color, [0.3, 0.33, 0], [0.05, 0.3, 0.05], [0, 0, -0.9]],
      [G.torus, dark, [-0.28, 0.3, 0], [0.12, 0.12, 0.12]],
      [G.sphere, '#f1c40f', [0, 0.55, 0], [0.08, 0.06, 0.08]]];
    case 'bread': return [
      [G.cyl, color, [0, 0.05, 0], [0.4, 0.1, 0.4]],
      [G.cyl, light, [0, 0.1, 0], [0.3, 0.02, 0.3]]];
    case 'sweets': return [
      [G.cyl, '#c0c0c0', [0, 0.03, 0], [0.42, 0.06, 0.42]],
      [G.box, color, [0.13, 0.12, 0.13], [0.17, 0.12, 0.17], [0, 0.78, 0]],
      [G.box, '#7fb800', [-0.13, 0.12, 0.13], [0.17, 0.12, 0.17], [0, 0.78, 0]],
      [G.box, light, [0.13, 0.12, -0.13], [0.17, 0.12, 0.17], [0, 0.78, 0]],
      [G.box, '#8e44ad', [-0.13, 0.12, -0.13], [0.17, 0.12, 0.17], [0, 0.78, 0]]];
    case 'juice': return [
      [G.box, color, [0, 0.25, 0], [0.3, 0.5, 0.2]],
      [G.box, '#ffffff', [0, 0.25, 0.101], [0.22, 0.2, 0.01]],
      [G.cyl, '#ffffff', [0.07, 0.58, 0], [0.02, 0.2, 0.02]]];
    case 'dallah': return [
      [G.cone, color, [0, 0.2, 0], [0.22, 0.4, 0.22]],
      [G.cone, dark, [0, 0.47, 0], [0.1, 0.16, 0.1]],
      [G.sphere, color, [0, 0.58, 0], [0.05, 0.05, 0.05]],
      [G.cyl, color, [0.22, 0.35, 0], [0.035, 0.32, 0.035], [0, 0, -0.7]],
      [G.torus, dark, [-0.2, 0.28, 0], [0.11, 0.13, 0.11]]];
    case 'meat': return [
      [G.sphere, color, [0, 0.2, 0], [0.34, 0.2, 0.26]],
      [G.sphere, '#f6d6c8', [0, 0.25, 0.08], [0.22, 0.12, 0.15]],
      [G.cyl, '#fbf3e4', [0.38, 0.2, 0], [0.05, 0.22, 0.05], [0, 0, 1.57]],
      [G.sphere, '#fbf3e4', [0.5, 0.2, 0], [0.07, 0.07, 0.07]]];
    case 'sugar': return [
      [G.box, color, [-0.12, 0.09, 0], [0.18, 0.18, 0.18]],
      [G.box, color, [0.12, 0.09, 0.03], [0.18, 0.18, 0.18], [0, 0.4, 0]],
      [G.box, color, [0, 0.27, 0], [0.18, 0.18, 0.18], [0, 0.8, 0]]];
    case 'water': { // прозрачная пластиковая бутылка с синей крышкой
      const clear = { transparent: true, opacity: 0.45 }, ridge = { transparent: true, opacity: 0.7 };
      return [
      [G.cyl, '#7fc4ee', [0, 0.22, 0], [0.12, 0.36, 0.12], null, { transparent: true, opacity: 0.55 }],
      [G.cyl, '#dff1fb', [0, 0.24, 0], [0.145, 0.44, 0.145], null, clear],
      [G.cyl, '#b4dcf3', [0, 0.1, 0], [0.15, 0.025, 0.15], null, ridge],
      [G.cyl, '#b4dcf3', [0, 0.2, 0], [0.15, 0.025, 0.15], null, ridge],
      [G.cyl, '#b4dcf3', [0, 0.38, 0], [0.15, 0.025, 0.15], null, ridge],
      [G.cone, '#dff1fb', [0, 0.53, 0], [0.145, 0.14, 0.145], null, clear],
      [G.cyl, '#dff1fb', [0, 0.63, 0], [0.06, 0.06, 0.06], null, clear],
      [G.cyl, '#1f6fd1', [0, 0.68, 0], [0.068, 0.07, 0.068]]]; }
    case 'pot': return [
      [G.cyl, color, [0, 0.17, 0], [0.33, 0.34, 0.33]],
      [G.cyl, light, [0, 0.36, 0], [0.34, 0.04, 0.34]],
      [G.sphere, '#222', [0, 0.41, 0], [0.06, 0.05, 0.06]],
      [G.box, '#222', [0.38, 0.26, 0], [0.12, 0.05, 0.08]],
      [G.box, '#222', [-0.38, 0.26, 0], [0.12, 0.05, 0.08]]];
    case 'milk': return [
      [G.box, '#ffffff', [0, 0.22, 0], [0.24, 0.44, 0.24]],
      [G.box, color, [0, 0.16, 0.121], [0.2, 0.14, 0.01]],
      [G.box, color, [0.121, 0.16, 0], [0.01, 0.14, 0.2]],
      [G.box, '#f2f2f2', [0, 0.47, 0], [0.17, 0.17, 0.24], [0, 0, Math.PI / 4]],
      [G.box, color, [0, 0.6, 0], [0.04, 0.06, 0.24]]];
    case 'chicken': return [
      [G.sphere, color, [0, 0.18, -0.05], [0.22, 0.18, 0.3]],
      [G.sphere, light, [0.05, 0.27, -0.08], [0.12, 0.06, 0.16]],
      [G.cyl, '#fbf3e4', [0, 0.18, 0.33], [0.04, 0.22, 0.04], [Math.PI / 2, 0, 0]],
      [G.sphere, '#fbf3e4', [0.03, 0.18, 0.46], [0.06, 0.06, 0.06]],
      [G.sphere, '#fbf3e4', [-0.03, 0.18, 0.46], [0.06, 0.06, 0.06]]];
    case 'fruits': return [
      [G.sphere, color, [-0.13, 0.13, 0], [0.13, 0.13, 0.13]],
      [G.cyl, '#5a3d2b', [-0.13, 0.28, 0], [0.012, 0.06, 0.012]],
      [G.sphere, '#f39c12', [0.13, 0.13, 0.04], [0.13, 0.13, 0.13]],
      [G.sphere, '#8e44ad', [0.02, 0.1, -0.17], [0.07, 0.07, 0.07]],
      [G.sphere, '#8e44ad', [0.1, 0.1, -0.16], [0.07, 0.07, 0.07]],
      [G.sphere, '#8e44ad', [0.06, 0.18, -0.17], [0.07, 0.07, 0.07]],
      [G.smile, '#f7d21b', [0, 0.1, 0.2], [0.2, 0.17, 0.3], [-Math.PI / 2, 0, Math.PI]]];
    case 'book': return [
      [G.box, color, [0, 0.015, 0], [0.42, 0.03, 0.56]],
      [G.box, '#f7f3e8', [0.01, 0.075, 0], [0.39, 0.09, 0.53]],
      [G.box, color, [0, 0.135, 0], [0.42, 0.03, 0.56]],
      [G.box, dark, [-0.2, 0.075, 0], [0.03, 0.15, 0.56]],
      [G.box, '#f1c40f', [0.02, 0.152, 0], [0.22, 0.005, 0.05]]];
    case 'pen': return [
      [G.cyl, color, [0, 0.05, 0], [0.045, 0.55, 0.045], [0, 0, Math.PI / 2]],
      [G.cone, '#dddddd', [0.32, 0.05, 0], [0.045, 0.1, 0.045], [0, 0, -Math.PI / 2]],
      [G.cyl, '#222', [0.39, 0.05, 0], [0.012, 0.04, 0.012], [0, 0, Math.PI / 2]],
      [G.cyl, dark, [-0.2, 0.05, 0], [0.05, 0.18, 0.05], [0, 0, Math.PI / 2]],
      [G.box, dark, [-0.17, 0.1, 0], [0.14, 0.02, 0.02]]];
    case 'notebook': return [
      [G.box, color, [0, 0.025, 0], [0.38, 0.05, 0.5]],
      [G.box, '#ffffff', [0.02, 0.051, 0], [0.3, 0.004, 0.44]],
      [G.box, '#9cc3e6', [0.02, 0.054, 0.05], [0.3, 0.003, 0.012]],
      [G.box, '#9cc3e6', [0.02, 0.054, -0.07], [0.3, 0.003, 0.012]],
      [G.cyl, '#555', [-0.19, 0.055, 0], [0.025, 0.5, 0.025], [Math.PI / 2, 0, 0]]];
    case 'clock': return [
      [G.cyl, color, [0, 0.27, 0], [0.22, 0.12, 0.22], [Math.PI / 2, 0, 0]],
      [G.cyl, '#ffffff', [0, 0.27, 0.06], [0.18, 0.01, 0.18], [Math.PI / 2, 0, 0]],
      [G.box, '#222', [0, 0.32, 0.07], [0.02, 0.1, 0.01]],
      [G.box, '#222', [0.04, 0.27, 0.07], [0.08, 0.02, 0.01]],
      [G.sphere, '#f1c40f', [0.14, 0.47, 0], [0.07, 0.06, 0.07]],
      [G.sphere, '#f1c40f', [-0.14, 0.47, 0], [0.07, 0.06, 0.07]],
      [G.box, dark, [0, 0.04, 0], [0.3, 0.04, 0.08]]];
    case 'chair': return [
      [G.box, color, [0, 0.3, 0], [0.4, 0.05, 0.4]],
      [G.box, color, [0, 0.55, -0.18], [0.4, 0.45, 0.05]],
      [G.cyl, dark, [0.17, 0.15, 0.17], [0.025, 0.3, 0.025]],
      [G.cyl, dark, [-0.17, 0.15, 0.17], [0.025, 0.3, 0.025]],
      [G.cyl, dark, [0.17, 0.15, -0.17], [0.025, 0.3, 0.025]],
      [G.cyl, dark, [-0.17, 0.15, -0.17], [0.025, 0.3, 0.025]]];
    case 'ball': return [[G.sphere, color, [0, 0.25, 0], [0.25, 0.25, 0.25]]];
    default: return [[G.box, color, [0, 0.2, 0], [0.4, 0.4, 0.4]], [G.box, dark, [0, 0.41, 0], [0.42, 0.04, 0.12]]];
  }
}
export function itemMesh(item) {
  const g = new THREE.Group();
  for (const [geo, col, p, s, r, ex] of itemParts(item.model, item.color)) {
    const m = new THREE.Mesh(geo, mat(col, ex));
    m.position.set(...p); m.scale.set(...s); if (r) m.rotation.set(...r);
    g.add(m);
  }
  return g;
}
// Куча одинаковых предметов — одним вызовом отрисовки на каждую деталь (быстро на телефонах)
function itemPile(item, count, radius, seed) {
  const group = new THREE.Group();
  const parts = itemParts(item.model, item.color);
  const rnd = mulberry(seed);
  const transforms = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = (1 - r / radius) * 0.9 + rnd() * 0.15;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.4, rnd() * 6.28, (rnd() - 0.5) * 0.4)),
      new THREE.Vector3(1.25, 1.25, 1.25));
    transforms.push(m);
  }
  const local = new THREE.Matrix4(), out = new THREE.Matrix4();
  for (const [geo, col, p, s, r, ex] of parts) {
    const inst = new THREE.InstancedMesh(geo, mat(col, ex), count);
    local.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new THREE.Vector3(...s));
    transforms.forEach((t, i) => { out.multiplyMatrices(t, local); inst.setMatrixAt(i, out); });
    group.add(inst);
  }
  return group;
}
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- карта ----------
export function itemPos(i) {
  const n = CFG.items.length; const ang = (i / n) * Math.PI * 2;
  const r = CFG.map.leafLength + CFG.map.centerRadius;
  return { x: Math.cos(ang) * r, z: Math.sin(ang) * r, ang };
}

function leafGeometry(length, width) {
  // лист пальмы: зубчатые края, как у пальмовой ветви
  const s = new THREE.Shape();
  const steps = 14;
  s.moveTo(0, 0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps; const x = t * length;
    const w = Math.sin(Math.PI * Math.pow(t, 0.8)) * width * (i % 2 ? 1 : 0.72);
    s.lineTo(x, w);
  }
  for (let i = steps - 1; i >= 1; i--) {
    const t = i / steps; const x = t * length;
    const w = Math.sin(Math.PI * Math.pow(t, 0.8)) * width * (i % 2 ? 1 : 0.72);
    s.lineTo(x, -w);
  }
  s.lineTo(0, 0);
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}
export function arrowGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.35); s.lineTo(1.2, -0.35); s.lineTo(1.2, -0.8); s.lineTo(2.2, 0); s.lineTo(1.2, 0.8); s.lineTo(1.2, 0.35); s.lineTo(0, 0.35); s.lineTo(0, -0.35);
  const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g;
}

export function buildWorld(scene) {
  const M = CFG.map;
  const world = new THREE.Group(); scene.add(world);
  const outer = M.centerRadius + M.leafLength + 10;

  const ground = new THREE.Mesh(new THREE.CircleGeometry(outer + 40, 48), mat(M.groundColor));
  ground.rotation.x = -Math.PI / 2; world.add(ground);
  const sand = new THREE.Mesh(new THREE.CircleGeometry(M.centerRadius, 40), mat(M.sandColor));
  sand.rotation.x = -Math.PI / 2; sand.position.y = 0.03; world.add(sand);
  const ring = new THREE.Mesh(new THREE.RingGeometry(M.backpackRadius - 0.15, M.backpackRadius, 40), mat('#ffffff', { transparent: true, opacity: 0.7 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; world.add(ring);

  // ствол пальмы в центре (вид сверху — коричневый круг под рюкзаком)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 0.25, 16), mat('#8b5a2b'));
  trunk.position.y = 0.12; world.add(trunk);

  const nItems = CFG.items.length;
  // ширина листа подстраивается под количество листьев, чтобы они не налезали друг на друга
  const leafW = Math.min(2.1, Math.PI * (M.centerRadius + M.leafLength * 0.35) / nItems * 0.75);
  const leafGeo = leafGeometry(M.leafLength + 1.5, leafW);
  const ribGeo = new THREE.BoxGeometry(M.leafLength + 1.2, 0.04, 0.18); ribGeo.translate((M.leafLength + 1.2) / 2, 0, 0);
  const arrowGeo = arrowGeometry();
  const piles = [];
  CFG.items.forEach((item, i) => {
    const { x, z, ang } = itemPos(i);
    const holder = new THREE.Group(); holder.rotation.y = -ang; world.add(holder);
    const leaf = new THREE.Mesh(leafGeo, mat(i % 2 ? M.leafColor : shade(M.leafColor, 1.12)));
    leaf.position.set(M.centerRadius - 1.2, 0.02, 0); holder.add(leaf);
    const rib = new THREE.Mesh(ribGeo, mat(shade(M.leafColor, 0.65)));
    rib.position.set(M.centerRadius - 1, 0.06, 0); holder.add(rib);
    const arrow = new THREE.Mesh(arrowGeo, mat('#fff4c2'));
    arrow.position.set(M.centerRadius + (nItems > 10 && i % 2 ? 3.8 : 1.2), 0.08, 0); holder.add(arrow);
    if (nItems > 10) arrow.scale.set(1, 1, Math.min(1, leafW / 2));

    // табличка у основания листа
    // (стрелка нарисована на земле и всегда смотрит вдоль листа к предметам)
    const sign2 = textSprite(item.word, { fontSize: 64, scale: 1.35, border: item.color });
    // таблички через одну — ближе и дальше от центра, чтобы при многих листьях они не перекрывались
    const sr = M.centerRadius + 0.6 + (nItems > 10 && i % 2 ? 2.6 : 0);
    const sx = Math.cos(ang) * sr, sz = Math.sin(ang) * sr;
    sign2.position.set(sx, 1.4, sz); world.add(sign2);
    const post = new THREE.Mesh(G.cyl, mat('#7a5230')); post.scale.set(0.07, 1.2, 0.07); post.position.set(sx, 0.6, sz); world.add(post);

    // куча предметов на конце листа
    const pile = itemPile(item, 16, M.pileRadius, 1000 + i * 77);
    pile.position.set(x, 0.05, z); world.add(pile);
    const label = textSprite(item.word, { fontSize: 56, scale: 1.1, bg: 'rgba(43,29,14,0.85)', color: '#fff' });
    label.position.set(x, 2.6, z); world.add(label);
    piles.push({ item, x, z });
  });

  // декор: дюны и камни за пределами
  const rnd = mulberry(42);
  const dunes = new THREE.InstancedMesh(G.sphere, mat(shade(M.groundColor, 1.05)), 14);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.28, r = outer + 2 + rnd() * 20;
    m4.compose(new THREE.Vector3(Math.cos(a) * r, -1, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(5 + rnd() * 6, 2 + rnd() * 2, 4 + rnd() * 5));
    dunes.setMatrixAt(i, m4);
  }
  world.add(dunes);

  // рюкзак в центре
  const bp = new THREE.Group();
  const bpBody = new THREE.Mesh(G.box, mat(CFG.backpack.color)); bpBody.scale.set(1.6, 1.9, 1.1); bpBody.position.y = 1.2; bp.add(bpBody);
  const bpFlap = new THREE.Mesh(G.box, mat(CFG.backpack.flap)); bpFlap.scale.set(1.65, 0.7, 1.15); bpFlap.position.y = 2.0; bp.add(bpFlap);
  const bpPocket = new THREE.Mesh(G.box, mat(CFG.backpack.flap)); bpPocket.scale.set(1.1, 0.7, 0.3); bpPocket.position.set(0, 0.8, 0.65); bp.add(bpPocket);
  const strap1 = new THREE.Mesh(G.torus, mat(CFG.backpack.flap)); strap1.scale.set(0.35, 0.35, 0.35); strap1.position.set(0, 2.45, 0); bp.add(strap1);
  bp.rotation.y = Math.PI / 4; world.add(bp);

  // Мохаммед
  const T = CFG.teacher;
  const teacher = makeCharacter({ skin: T.skin, hair: T.hairStyle, hairColor: T.hair, top: 1, topColor: T.top, pants: T.pants, shoes: T.shoes, glasses: T.glasses, smile: T.smile, collar: T.collar });
  teacher.position.set(-2.1, 0.2, -2.1); teacher.rotation.y = Math.PI / 4; teacher.scale.setScalar(1.35);
  world.add(teacher);
  const tName = textSprite(CFG.texts.teacherName, { fontSize: 48, scale: 0.8, bg: 'rgba(255,255,255,0.9)' });
  tName.position.set(-2.1, 3.9, -2.1); world.add(tName);

  return { world, piles, teacher };
}

// Скруглённый «кубик» (суперэллипсоид): голова и тело в стиле funko pop, мало полигонов, гладкий свет
const blobCache = new Map();
function blob(w, h, d, e = 0.45) {
  const key = [w, h, d, e].join(',');
  if (blobCache.has(key)) return blobCache.get(key);
  const g = new THREE.SphereGeometry(1, 18, 12);
  const p = g.attributes.position;
  const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)) * w / 2, f(p.getY(i)) * h / 2, f(p.getZ(i)) * d / 2);
  g.computeVertexNormals();
  blobCache.set(key, g);
  return g;
}
const FG = {
  rect: (() => { const g = new THREE.TorusGeometry(1, 0.14, 4, 4); g.rotateZ(Math.PI / 4); return g; })(),
  brow: new THREE.TorusGeometry(1, 0.3, 4, 8, Math.PI * 0.6),
  happy: new THREE.TorusGeometry(1, 0.32, 4, 10, Math.PI),
};

// ---------- персонаж в стиле funko pop ----------
export function makeCharacter(look) {
  const L = Object.assign({ skin: '#e0ac83', hair: 0, hairColor: '#222', top: 0, topColor: '#3498db', pants: '#34495e', shoes: '#111' }, look || {});
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const add = (geo, col, p, s, r, parent = body) => { const m = new THREE.Mesh(geo, mat(col)); m.position.set(...p); m.scale.set(...s); if (r) m.rotation.set(...r); parent.add(m); return m; };
  const one = [1, 1, 1];

  // ноги и обувь
  const legL = new THREE.Group(); legL.position.set(-0.15, 0.42, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.15, 0.42, 0); body.add(legR);
  for (const leg of [legL, legR]) {
    add(G.cyl, L.pants, [0, -0.15, 0], [0.13, 0.32, 0.13], null, leg);
    add(blob(0.25, 0.14, 0.34), L.shoes, [0, -0.33, 0.04], one, null, leg);
  }
  // туловище
  add(blob(0.64, 0.22, 0.44), L.pants, [0, 0.47, 0], one);
  add(blob(0.68, 0.6, 0.46), L.topColor, [0, 0.74, 0], one);
  add(G.cyl, L.skin, [0, 1.07, 0], [0.12, 0.14, 0.12]); // шея
  if (L.collar) { // воротник рубашки и пуговицы
    add(G.box, shade(L.topColor, 1.1), [-0.1, 1.0, 0.19], [0.2, 0.07, 0.12], [0.35, 0, -0.5]);
    add(G.box, shade(L.topColor, 1.1), [0.1, 1.0, 0.19], [0.2, 0.07, 0.12], [0.35, 0, 0.5]);
    add(G.box, shade(L.topColor, 0.78), [0, 0.74, 0.232], [0.025, 0.42, 0.01]);
  }
  if (L.top === 2) { // худи: капюшон и карман
    add(G.torus, shade(L.topColor, 0.85), [0, 1.02, -0.14], [0.3, 0.3, 0.45], [1.3, 0, 0]);
    add(G.box, shade(L.topColor, 0.85), [0, 0.62, 0.225], [0.34, 0.15, 0.03]);
  }
  // руки
  const armL = new THREE.Group(); armL.position.set(-0.42, 0.96, 0); body.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.42, 0.96, 0); body.add(armR);
  for (const arm of [armL, armR]) {
    if (L.top === 0) { add(G.cyl, L.topColor, [0, -0.08, 0], [0.11, 0.18, 0.11], null, arm); add(G.cyl, L.skin, [0, -0.27, 0], [0.085, 0.24, 0.085], null, arm); }
    else add(G.cyl, L.topColor, [0, -0.18, 0], [0.1, 0.42, 0.1], null, arm);
    add(G.sphere, L.skin, [0, -0.42, 0], [0.095, 0.095, 0.095], null, arm);
  }
  // большая голова: скруглённый куб
  const head = new THREE.Group(); head.position.set(0, 1.64, 0); body.add(head);
  add(blob(1.16, 1.0, 1.0), L.skin, [0, 0, 0], one, null, head);
  // глаза 🙂: круглые, небольшие, с бликом
  const eyes = new THREE.Group(); head.add(eyes);
  for (const x of [-0.24, 0.24]) {
    add(G.sphere, '#151515', [x, -0.02, 0.49], [0.085, 0.095, 0.04], null, eyes);
    add(G.sphere, '#ffffff', [x + 0.03, 0.02, 0.525], [0.022, 0.022, 0.01], null, eyes);
  }
  // глаза-улыбки 😊 (для катсцены)
  const happy = new THREE.Group(); happy.visible = false; head.add(happy);
  for (const x of [-0.24, 0.24]) add(FG.happy, '#151515', [x, -0.06, 0.5], [0.085, 0.085, 0.085], null, happy);
  // добрые брови ☺️ (внутренние концы чуть выше)
  const browCol = L.hair === 3 ? '#3a2618' : shade(L.hairColor, 0.85);
  add(FG.brow, browCol, [-0.24, 0.05, 0.495], [0.12, 0.12, 0.1], [0, 0, Math.PI * 0.2 + 0.22], head);
  add(FG.brow, browCol, [0.24, 0.05, 0.495], [0.12, 0.12, 0.1], [0, 0, Math.PI * 0.2 - 0.22], head);
  // маленький нос
  add(G.sphere, shade(L.skin, 0.9), [0, -0.15, 0.5], [0.07, 0.055, 0.05], null, head);
  if (L.glasses) { // прямоугольные очки в тёмной оправе
    add(FG.rect, '#1a1a1a', [-0.24, -0.02, 0.53], [0.17, 0.13, 0.1], null, head);
    add(FG.rect, '#1a1a1a', [0.24, -0.02, 0.53], [0.17, 0.13, 0.1], null, head);
    add(G.box, '#1a1a1a', [0, 0.0, 0.535], [0.14, 0.03, 0.03], null, head);
  }
  // причёски: 0 короткие, 1 длинные, 2 пучок, 3 лысый, 4 кудрявые
  const hc = L.hairColor;
  if (L.hair !== 3) {
    add(blob(1.22, 0.36, 1.08), hc, [0, 0.42, -0.03], one, null, head);
    add(blob(1.2, 0.72, 0.4), hc, [0, 0.12, -0.33], one, null, head);
    if (L.hair === 1) {
      add(blob(1.24, 1.1, 0.42), hc, [0, -0.08, -0.36], one, null, head);
      add(blob(0.16, 0.85, 0.75), hc, [-0.59, -0.02, -0.06], one, null, head);
      add(blob(0.16, 0.85, 0.75), hc, [0.59, -0.02, -0.06], one, null, head);
    }
    if (L.hair === 2) add(G.sphere, hc, [0, 0.72, -0.14], [0.24, 0.22, 0.24], null, head);
    if (L.hair === 4) {
      for (const [x, y, z] of [[-0.36, 0.56, 0.22], [0, 0.6, 0.26], [0.36, 0.56, 0.22], [-0.2, 0.64, -0.05], [0.2, 0.64, -0.05], [-0.48, 0.45, -0.12], [0.48, 0.45, -0.12], [0, 0.6, -0.3]])
        add(G.sphere, hc, [x, y, z], [0.18, 0.15, 0.18], null, head);
    }
  }
  // тень-пятно (дешевле настоящих теней)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), mat('#000000', { transparent: true, opacity: 0.18 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.04; g.add(shadow);

  // предметы над головой
  const carry = new THREE.Group(); carry.position.set(0, 2.5, 0); g.add(carry);
  // звёздочки над головой, когда игрока оглушили
  const stars = new THREE.Group(); stars.position.set(0, 2.55, 0); stars.visible = false; g.add(stars);
  for (let i = 0; i < 5; i++) { const st = new THREE.Mesh(G.star, mat('#ffd400')); const a = i / 5 * Math.PI * 2; st.position.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); st.scale.set(0.12, 0.16, 0.05); stars.add(st); }
  g.userData = { body, legL, legR, armL, armR, head, carry, stars, eyes, happy, carryKey: '', phase: 0, wave: false,
    setFace(f) { eyes.visible = f !== 'happy'; happy.visible = f === 'happy'; } };
  return g;
}

export function animateCharacter(ch, moving, dt, stunned) {
  const u = ch.userData;
  u.stars.visible = !!stunned;
  u.armL.rotation.z = -0.12; u.armR.rotation.z = 0.12;
  if (stunned) { // сидит на земле, звёзды кружатся
    u.phase += dt * 4;
    u.legL.rotation.x = -Math.PI / 2; u.legR.rotation.x = -Math.PI / 2;
    u.armL.rotation.x = -0.4; u.armR.rotation.x = -0.4;
    u.body.position.y = -0.3; u.head.rotation.z = Math.sin(u.phase) * 0.15;
    u.stars.rotation.y += dt * 4;
    return;
  }
  u.head.rotation.z = 0;
  u.phase += dt * (moving ? 12 : 3);
  const sw = moving ? Math.sin(u.phase) * 0.6 : 0;
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
  if (u.carry.children.length) { u.armL.rotation.x = Math.PI; u.armR.rotation.x = Math.PI; u.armL.rotation.z = 0; u.armR.rotation.z = 0; }
  else { u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8; }
  if (u.wave) { // машет рукой, как в Roblox
    u.armR.rotation.x = 0; u.armR.rotation.z = 2.55 + Math.sin(u.phase * 3.2) * 0.35;
    u.head.rotation.z = Math.sin(u.phase * 1.6) * 0.05;
  }
  u.body.position.y = moving ? Math.abs(Math.sin(u.phase)) * 0.12 : Math.sin(u.phase) * 0.02;
}

const itemById = () => Object.fromEntries(CFG.items.map(i => [i.id, i]));
let ITEMS = null;
export function setCarry(ch, carryId, count) {
  ITEMS = ITEMS || itemById();
  const key = (carryId || '') + ':' + (count || 0);
  const u = ch.userData; if (u.carryKey === key) return; u.carryKey = key;
  u.carry.clear();
  if (!carryId || !ITEMS[carryId]) return;
  const n = Math.min(count, 5);
  for (let i = 0; i < n; i++) { const m = itemMesh(ITEMS[carryId]); m.position.y = i * 0.45; m.rotation.y = i * 0.5; u.carry.add(m); }
}

// ---------- летящие предметы ----------
export function makeProjectiles(scene) {
  const list = new Map();
  ITEMS = ITEMS || itemById();
  return {
    spawn(m) {
      const it = ITEMS[m.item]; if (!it) return;
      const mesh = itemMesh(it); mesh.scale.setScalar(1.3); scene.add(mesh);
      list.set(m.id, { mesh, x: m.x, z: m.z, dx: m.dx, dz: m.dz, dist: 0 });
    },
    hit(id) { const p = list.get(id); if (p) { scene.remove(p.mesh); list.delete(id); } },
    update(dt) {
      const T = CFG.throwing;
      for (const [id, p] of list) {
        const st = T.speed * dt; p.x += p.dx * st; p.z += p.dz * st; p.dist += st;
        const t = Math.min(1, p.dist / T.range);
        p.mesh.position.set(p.x, 1.3 + Math.sin(t * Math.PI) * 1.2 - t * 0.8, p.z);
        p.mesh.rotation.x += dt * 10; p.mesh.rotation.y += dt * 6;
        if (p.dist > T.range + 2) { scene.remove(p.mesh); list.delete(id); }
      }
    },
  };
}

// ---------- музыка и звуки ----------
// Если файла нет или он не загрузился — просто тишина, игра работает дальше.
const tracks = {};
let curTrack = null;
function track(file) {
  if (!file) return null;
  if (!tracks[file]) {
    const a = new Audio(); a.preload = 'none'; a.loop = true; a.src = file;
    a.addEventListener('error', () => { a._bad = true; });
    tracks[file] = a;
  }
  return tracks[file];
}
export function musicPlay(file, volume) {
  try {
    const a = track(file); if (!a || a._bad) return;
    if (curTrack === a && !a.paused) return;
    musicStop(true);
    curTrack = a; clearInterval(a._fade);
    a.volume = volume != null ? volume : (CFG.music.volume || 0.5);
    try { a.currentTime = 0; } catch (e) {}
    const pr = a.play(); if (pr) pr.catch(() => {});
  } catch (e) {}
}
export function musicStop(immediate) {
  const a = curTrack; if (!a) return; curTrack = null;
  try {
    clearInterval(a._fade);
    if (immediate) { a.pause(); return; }
    a._fade = setInterval(() => { a.volume = Math.max(0, a.volume - 0.05); if (a.volume <= 0.001) { a.pause(); clearInterval(a._fade); } }, 70);
  } catch (e) {}
}
export function musicUnlock() {} // оставлено для совместимости
export function sfx(file, volume = 0.9) {
  if (!file) return;
  try { const a = new Audio(file); a.volume = volume; const pr = a.play(); if (pr) pr.catch(() => {}); } catch (e) {}
}

// ---------- голос ----------
let audioCache = {};
// Возвращает Audio, если играет запись (чтобы можно было дождаться конца), иначе null
export function hasVoice(audioFile) { return CFG.voice.enabled && (!!audioFile || !!CFG.voice.tts); }
export function say(text, audioFile) {
  if (!CFG.voice.enabled) return null;
  if (audioFile) {
    try { const a = audioCache[audioFile] || (audioCache[audioFile] = new Audio(audioFile)); a.currentTime = 0; a.play().catch(() => {}); return a; } catch (e) { return null; }
  }
  if (!CFG.voice.tts) return null;
  try {
    if (!window.speechSynthesis) return null;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = CFG.voice.lang; u.rate = CFG.voice.rate;
    const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('ar'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {}
  return null;
}
export function lineText(l) { return typeof l === 'string' ? l : (l && l.text) || ''; }
export function lineAudio(l) { return typeof l === 'string' ? '' : (l && l.audio) || ''; }
export function unlockAudio() {
  // разблокировать записи (iPhone разрешает звук только после нажатия)
  try { for (const l of [...(CFG.texts.intro || []), CFG.texts.timeUp, CFG.texts.winner, ...CFG.items]) { const f = lineAudio(l); if (f && !audioCache[f]) { const a = new Audio(f); a.preload = 'auto'; audioCache[f] = a; a.muted = true; a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; }); } } } catch (e) {}
  if (!CFG.voice.tts) return;
  try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
}

// ---------- сеть ----------
export function connect(onMsg, onOpen) {
  let ws, closedByUs = false;
  const api = { send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }, close() { closedByUs = true; ws && ws.close(); } };
  function open() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    ws.onopen = () => onOpen && onOpen(api);
    ws.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = () => { if (!closedByUs) api.onDisconnect && api.onDisconnect(); };
  }
  open();
  return api;
}
