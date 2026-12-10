// Обучающая катсцена на экране хоста (9 сцен). Тексты сцен — в config.js → tutorial.
import { THREE, CFG, makeCharacter, animateCharacter, itemMesh, textSprite, mat, arrowGeometry, addLights, sfx } from './game.js';

const S2 = Math.SQRT1_2;
// Экранные координаты → мир: x — вправо по экрану, d — к зрителю, y — вверх
const P = (x, d = 0, y = 0) => new THREE.Vector3((x + d) * S2, y, (d - x) * S2);
const FACE_CAM = Math.PI / 4, FACE_RIGHT = Math.PI * 3 / 4, FACE_LEFT = -Math.PI / 4;
const HALF_W = 6.2;            // половина ширины кадра в метрах: объекты по краям стоят на ±4.9 (≈80% кадра)
const SKIP = new Error('skip');

const ease = {
  inOut: t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  out: t => 1 - Math.pow(1 - t, 3),
  bounce: t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
  back: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};

function makeCactus() {
  const g = new THREE.Group();
  const green = '#3fa34d', dark = '#2f7d3a';
  const add = (geo, col, p, s) => { const m = new THREE.Mesh(geo, mat(col)); m.position.set(...p); m.scale.set(...s); g.add(m); return m; };
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10), sph = new THREE.SphereGeometry(1, 10, 8);
  add(cyl, green, [0, 1.1, 0], [0.38, 2.2, 0.38]); add(sph, green, [0, 2.2, 0], [0.38, 0.32, 0.38]);
  add(cyl, green, [-0.55, 1.05, 0], [0.18, 0.7, 0.18]).rotation.z = Math.PI / 2;
  add(cyl, green, [-0.85, 1.45, 0], [0.18, 0.8, 0.18]); add(sph, green, [-0.85, 1.85, 0], [0.18, 0.15, 0.18]);
  add(cyl, green, [0.55, 1.35, 0], [0.18, 0.7, 0.18]).rotation.z = Math.PI / 2;
  add(cyl, green, [0.85, 1.7, 0], [0.18, 0.7, 0.18]); add(sph, green, [0.85, 2.05, 0], [0.18, 0.15, 0.18]);
  for (const [x, y] of [[0, 0.6], [0, 1.5], [-0.85, 1.6], [0.85, 1.85]]) add(cyl, dark, [x, y, 0.2], [0.03, 0.5, 0.03]);
  add(sph, '#ff6fa8', [0, 2.5, 0], [0.16, 0.12, 0.16]);
  g.rotation.y = FACE_CAM;
  return g;
}
function makeBackpack() {
  const bp = new THREE.Group();
  const B = CFG.backpack;
  const box = new THREE.BoxGeometry(1, 1, 1), tor = new THREE.TorusGeometry(1, 0.25, 6, 14);
  const m = (geo, col, p, s) => { const x = new THREE.Mesh(geo, mat(col)); x.position.set(...p); x.scale.set(...s); bp.add(x); };
  m(box, B.color, [0, 1.2, 0], [1.6, 1.9, 1.1]); m(box, B.flap, [0, 2.0, 0], [1.65, 0.7, 1.15]);
  m(box, B.flap, [0, 0.8, 0.65], [1.1, 0.7, 0.3]); m(tor, B.flap, [0, 2.45, 0], [0.35, 0.35, 0.35]);
  bp.rotation.y = FACE_CAM; bp.scale.setScalar(0.85);
  return bp;
}

export function createTutorial(renderer) {
  const T = CFG.tutorial || {};
  const scene = new THREE.Scene();
  addLights(scene);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(CFG.map.groundColor));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  // дюны на заднем плане
  const dunes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8), mat('#e2c48c'), 14);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) { m4.compose(P(-8 + i * 6, -9 - (i % 3) * 2, -1.2), new THREE.Quaternion(), new THREE.Vector3(4 + (i % 4), 2.2 + (i % 3) * 0.5, 3)); dunes.setMatrixAt(i, m4); }
  scene.add(dunes);

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const camOffset = new THREE.Vector3(1, 1.25, 1).normalize().multiplyScalar(120);
  let camX = 0;
  function placeCam() { const t = P(camX).add(new THREE.Vector3(0, 1.25, 0)); cam.position.copy(t).add(camOffset); cam.lookAt(t); }
  function resize() {
    const aspect = window.innerWidth / window.innerHeight;
    const halfH = Math.max(HALF_W / aspect, 3.3);
    const halfW = halfH * aspect >= HALF_W ? halfH * aspect : HALF_W;
    cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH; cam.updateProjectionMatrix();
  }
  resize(); placeCam();

  // ---------- таймеры и анимации ----------
  const tweens = []; const actors = new Set(); const spinners = new Set();
  let cancelled = false;
  function tween(ms, fn, ez = ease.inOut) {
    return new Promise((res, rej) => { if (cancelled) return rej(SKIP); tweens.push({ t: 0, ms, fn, ez, res, rej }); });
  }
  const wait = (ms) => tween(ms, () => {}, t => t);
  // ждём пробел: сцена не перелистывается сама
  let keyWaiter = null, onWaiting = () => {};
  const nextScene = () => new Promise((res, rej) => {
    if (cancelled) return rej(SKIP);
    keyWaiter = { res, rej }; onWaiting(true);
  });
  function advance() { if (!keyWaiter) return false; const k = keyWaiter; keyWaiter = null; onWaiting(false); k.res(); return true; }
  function update(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      if (cancelled) { tweens.splice(i, 1); tw.rej(SKIP); continue; }
      tw.t += dt * 1000; const k = Math.min(1, tw.t / tw.ms);
      tw.fn(tw.ez(k), k);
      if (k >= 1) { tweens.splice(i, 1); tw.res(); }
    }
    if (cancelled && keyWaiter) { const k = keyWaiter; keyWaiter = null; onWaiting(false); k.rej(SKIP); }
    for (const a of actors) animateCharacter(a, a.userData.moving, dt, a.userData.stunned);
    for (const s of spinners) s.rotation.y += dt * 1.2;
    placeCam();
  }
  const render = () => renderer.render(scene, cam);

  // ---------- актёры ----------
  const playerLook = Object.assign({ skin: '#e8b58e', hair: 0, hairColor: '#2a1a12', top: 0, topColor: '#7ec8f2', pants: '#1f4e9c', shoes: '#222222' }, T.playerLook || {});
  const teacherLook = () => { const t = CFG.teacher; return { skin: t.skin, hair: t.hairStyle, hairColor: t.hair, top: 1, topColor: t.top, pants: t.pants, shoes: t.shoes, glasses: t.glasses, collar: t.collar }; };
  function addActor(look, x, d = 0) { const c = makeCharacter(look); c.position.copy(P(x, d)); c.rotation.y = FACE_CAM; scene.add(c); actors.add(c); return c; }
  const teapotItem = CFG.items.find(i => i.model === 'teapot') || { model: 'teapot', color: '#c0392b' };
  function teapot(scale = 1.8) { const t = itemMesh(teapotItem); t.scale.setScalar(scale); return t; }
  const dropIn = (obj, x, d = 0, ms = 900, h = 9) => { obj.position.copy(P(x, d, h)); scene.add(obj); return tween(ms, k => { obj.position.y = h * (1 - k); }, ease.bounce); };
  const popIn = (obj, ms = 450) => { const s = obj.scale.x || 1; obj.scale.setScalar(0.001); scene.add(obj); return tween(ms, k => obj.scale.setScalar(Math.max(0.001, s * k)), ease.back); };
  const pan = (to, ms = 1200) => { const from = camX; return tween(ms, k => { camX = from + (to - from) * k; }); };
  const walk = (ch, toX, ms) => { const from = ch.position.clone(), to = P(toX, 0); ch.rotation.y = toX < from.x * S2 - from.z * S2 ? FACE_LEFT : FACE_RIGHT; ch.userData.moving = true;
    return tween(ms, k => ch.position.lerpVectors(from, to, k), t => t).then(() => { ch.userData.moving = false; }); };

  async function script(caption) {
    const C = (i) => { const c = (T.captions || [])[i]; if (c) caption(c.ar, c.en); };
    // Сцена 1: Мохаммед машет рукой и улыбается
    const teacher = addActor(teacherLook(), 0);
    teacher.userData.wave = true; teacher.userData.setFace('happy');
    C(0); await wait(1200); await nextScene();
    // Сцена 2: спускается кактус, Мохаммед в обычной позе
    teacher.userData.wave = false; teacher.userData.setFace('normal');
    const cactus = makeCactus();
    C(1); await dropIn(cactus, 3.2); await nextScene();
    // Сцена 3: кактус исчезает, спускается рюкзак
    await tween(450, k => { cactus.scale.setScalar(Math.max(0.001, 1 - k)); cactus.position.y = k * 3; });
    scene.remove(cactus);
    const bp = makeBackpack();
    C(2); await dropIn(bp, 2.6); await nextScene();
    // Сцена 4: всё уезжает влево, справа чайник, стрелки от чайника к рюкзаку
    await pan(4.4, 1100);
    const tp = teapot(); tp.position.copy(P(9.3)); tp.rotation.y = FACE_CAM; spinners.add(tp);
    C(3); await popIn(tp);
    const arrowGeo = arrowGeometry();
    for (const x of [8.0, 6.85, 5.7, 4.55]) {
      const a = new THREE.Mesh(arrowGeo, mat('#f1c40f')); a.position.copy(P(x, 0, 0.06)); a.rotation.y = -Math.PI * 3 / 4; a.scale.set(0.5, 1, 0.5);
      await popIn(a, 200);
    }
    await nextScene();
    // Сцена 5: всё уезжает влево, появляются два игрока
    await pan(18, 1400);
    const A = addActor(playerLook, 13.2), B = addActor(Object.assign({}, playerLook, { hair: 2 }), 22.8);
    A.scale.setScalar(0.001); B.scale.setScalar(0.001);
    C(4);
    await Promise.all([tween(500, k => A.scale.setScalar(Math.max(0.001, k)), ease.back), tween(500, k => B.scale.setScalar(Math.max(0.001, k)), ease.back)]);
    await nextScene();
    // Сцена 6: левый игрок берёт чайник и бросает в правого — тот оглушён
    A.rotation.y = FACE_RIGHT;
    const held = teapot(1); A.userData.carry.add(held);
    await tween(500, k => { held.position.y = 3 * (1 - k); });
    await wait(500);
    A.userData.carry.remove(held);
    const proj = teapot(1.2); scene.add(proj);
    const from = A.position.clone().add(new THREE.Vector3(0, 2.5, 0)), to = B.position.clone().add(new THREE.Vector3(0, 1.6, 0));
    await tween(700, (k) => { proj.position.lerpVectors(from, to, k); proj.position.y += Math.sin(k * Math.PI) * 1.6; proj.rotation.x += 0.3; proj.rotation.z += 0.2; }, t => t);
    scene.remove(proj);
    B.userData.stunned = true; sfx(CFG.sfx && CFG.sfx.hit);
    C(5); await wait(1500); await nextScene();
    // Сцена 7: игроки уходят влево; Мохаммед, рюкзак, игрок, чайник; «شاي!» — игрок приносит чайник, получает очки
    B.userData.stunned = false;
    // справа уже стоят (справа налево): Мохаммед, рюкзак, игрок, чайник — они въезжают в кадр, пока игроки уходят влево
    const t2 = addActor(teacherLook(), 35.9);
    const bp2 = makeBackpack(); bp2.position.copy(P(33.3)); scene.add(bp2);
    const pc = addActor(playerLook, 30.0);
    const tp2 = teapot(); tp2.position.copy(P(26.4)); tp2.rotation.y = FACE_CAM; scene.add(tp2); spinners.add(tp2);
    await Promise.all([walk(A, 8, 1500), walk(B, 14, 1500), pan(31, 1500)]);
    scene.remove(A); scene.remove(B); actors.delete(A); actors.delete(B);
    C(6); await wait(1000);
    const bubble = textSprite((T.teacherSays) || 'شاي!', { fontSize: 80, scale: 0.95, border: '#c0392b' });
    bubble.position.copy(P(35.9, 0, 3.7)); await popIn(bubble, 350);
    await wait(900);
    await walk(pc, 27.2, 1000);
    spinners.delete(tp2); scene.remove(tp2);
    const tp3 = teapot(1); pc.userData.carry.add(tp3);
    await wait(250);
    await walk(pc, 32.0, 1300);
    pc.userData.carry.remove(tp3);
    await tween(300, k => { bp2.scale.setScalar(0.85 * (1 + Math.sin(k * Math.PI) * 0.12)); });
    t2.userData.setFace('happy'); t2.userData.wave = true; scene.remove(bubble);
    const pts = textSprite(T.pointsText || '+١٠٠ ⭐', { fontSize: 64, scale: 0.75, bg: 'rgba(39,174,96,0.95)', color: '#ffffff' });
    pts.position.copy(P(32.0, 0, 3.2)); scene.add(pts);
    await tween(1300, k => { pts.position.y = 3.2 + k * 1.2; pts.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; }, ease.out);
    scene.remove(pts);
    await nextScene();
    // Сцена 8: пьедестал с тремя учениками
    await pan(44, 1200);
    const podium = [[41.6, 1.4, '#bdc3c7', 1], [44, 2.0, '#f1c40f', 0], [46.4, 1.0, '#cd7f32', 2]];
    const names = T.podiumNames || ['طالب ١', 'طالب ٢', 'طالب ٣'];
    const looks = [{ topColor: '#e74c3c', hair: 4 }, { topColor: '#7ec8f2', hair: 0 }, { topColor: '#2ecc71', hair: 1 }];
    C(7);
    const jobs = [];
    for (const [x, h, col, place] of [podium[2], podium[0], podium[1]]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1, 1.9), mat(col));
      blk.position.copy(P(x)); blk.rotation.y = FACE_CAM; blk.scale.y = 0.001; scene.add(blk);
      await tween(450, k => { blk.scale.y = Math.max(0.001, h * k); blk.position.y = h * k / 2; }, ease.out);
      const num = textSprite(['١', '٢', '٣'][place], { fontSize: 110, scale: 0.85, bg: null, color: '#ffffff' });
      num.position.copy(P(x, 1.0, h * 0.5)); scene.add(num);
      const ch = addActor(Object.assign({}, playerLook, looks[place]), x); ch.position.y = h; ch.userData.wave = place === 0;
      const nm = textSprite(names[place], { fontSize: 56, scale: 0.6, bg: 'rgba(255,255,255,0.92)', border: col });
      nm.position.copy(P(x, 0, h + 3.0)); jobs.push(popIn(nm, 300));
      await wait(250);
    }
    await Promise.all(jobs); await nextScene();
    // Сцена 9: всё уезжает влево → экран лобби
    await pan(58, 1200);
  }

  return {
    resize, update, render,
    async run(caption, waitingCb) { cancelled = false; onWaiting = waitingCb || (() => {}); try { await script(caption); } catch (e) { if (e !== SKIP) console.error(e); } onWaiting(false); },
    advance,
    skip() { cancelled = true; },
  };
}
