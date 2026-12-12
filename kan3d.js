// 한 칸 건축 — 결과물 3D 렌더러 (블렌더 로우폴리 부품 + three.js)
// 2D 앱의 투시도 장면(scene)을 받아 시간 t의 한 장면을 그려 2D 캔버스에 붙인다. 화면 조작은 없고 PNG·영상 저장용.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const W = 1280, H = 720, FH = 0.8, TOP = 0.06, N = 8;
const P = {}, M = {}, BASE = {};
let R = null;
const world = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(24, W / H, 0.5, 200);
const hemi = new THREE.HemisphereLight(0xfff4e2, 0xb7c6a4, 1.3);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
sun.position.set(-7, 13, 6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
world.add(hemi, sun, sun.target);

// ── 외장(2D 재료 이름 → 3D 색) ──
const SKIN = {
  concrete: {},
  brick: { concrete: 0xece5d8, main_clad: 0xa4503a, entry_clad: 0xb9653f, sub_wall: 0x7e4334, wood: 0xf1ece2, roof_tile: 0x7c3326, roof_deck: 0xc9b8a6 },
  timber: { concrete: 0xf2ece0, main_clad: 0xb98352, entry_clad: 0xcf9a62, sub_wall: 0x8a6644, wood: 0x5b3a22, roof_tile: 0x5d5a52, roof_deck: 0xd8cdb8 },
  steel: { concrete: 0x3a3e45, concrete_dark: 0x2b2e33, main_clad: 0x24272c, entry_clad: 0xc79a4b, sub_wall: 0x4a4f57, wood: 0xc79a4b, roof_tile: 0x2f3238, roof_deck: 0x55595f },
  white: { concrete: 0xfbfaf6, main_clad: 0xf3f1ea, entry_clad: 0x2f6fb3, sub_wall: 0xe7e3da, wood: 0x2f6fb3, roof_tile: 0xc96a3c, roof_deck: 0xefe9dd, concrete_dark: 0xd9d4c8 },
  pastel: { concrete: 0xfbf6ef, concrete_dark: 0xe2d8cc, main_clad: 0xf2b8c6, entry_clad: 0x8fcfc0, sub_wall: 0xc4b3e2, wood: 0xf3dc8f, roof_tile: 0xe58f7a, roof_deck: 0xf3ece2 },
  blackbrick: { concrete: 0x3b3a3c, concrete_dark: 0x2a292b, main_clad: 0x2f2d30, entry_clad: 0x9a6a46, sub_wall: 0x474549, wood: 0xc28a55, roof_tile: 0x2b2a2c, roof_deck: 0x5a585b },
};
const SEASON = {
  spring: { leaf: 0xf2b8c6, leaf2: 0xf7d6de, grass: 0x9ccb8e, ground: 0xdfe6cf },
  summer: {},
  autumn: { leaf: 0xd9822b, leaf2: 0xeab04a, grass: 0xc9c07e, ground: 0xe1d6bf },
  winter: { leaf: 0xe6ecf0, leaf2: 0xf3f6f8, grass: 0xe9eef1, grass_dark: 0xd7dfe4, ground: 0xeef2f5, roof_deck: 0xf4f6f8 },
};
const std = (c, r = 0.95) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true });
const LOCAL = { ground: std(0xd6e2c6), plate: std(0xf2efe8), walk: std(0xe3ddcf), road: std(0x4a4d53, 0.9), line: std(0xf4f2ec),
  pit: std(0x6b5a48), found: std(0xb9b5ad), scaf: std(0xe2832b, 0.7), plank: std(0xc8a26b), crane: std(0xf2b01e, 0.6), dark: std(0x2b2e33),
  fConc: std(0xc4c0b8), fForm: std(0xb07a45), fSteel: std(0x2a2d32, 0.5), fBrace: std(0xa8442a), fWood: std(0xc9a26d) };
BASE.ground = 0xd6e2c6;

function part(name) {
  const o = P[name].clone(true);
  o.traverse((m) => { if (m.isMesh) { m.castShadow = !(m.material && m.material.transparent); m.receiveShadow = true; } });
  return o;
}
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const DIRS = { E: [1, 0, 0], N: [0, -1, Math.PI / 2], W: [-1, 0, Math.PI], S: [0, 1, -Math.PI / 2] };
const CORN = [['E', 'N', 0], ['N', 'W', Math.PI / 2], ['W', 'S', Math.PI], ['S', 'E', -Math.PI / 2]];
const add = (g, name, y, rot = 0) => { const o = part(name); o.position.y = y; o.rotation.y = rot; g.add(o); return o; };
const back = (t) => { t = Math.min(1, Math.max(0, t)); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const isB = (z) => z === 'entry' || z === 'main' || z === 'sub';

// ── 사람: 몸통 + 팔·다리(따로 흔들림) ──
function person(v, hat = false) {
  const g = new THREE.Group();
  g.add(part('person_' + v));
  const mk = (name, y, z) => { const o = part(name); o.position.set(0, y, z); g.add(o); return o; };
  g.userData.arms = [mk('arm_' + v, 0.305, 0.068), mk('arm_' + v, 0.305, -0.068)];
  g.userData.legs = [mk('leg_' + v, 0.19, 0.03), mk('leg_' + v, 0.19, -0.03)];
  if (hat) { const h = part('hardhat'); h.position.y = 0.43; g.add(h); }
  return g;
}
function pose(p, phase, amp = 1) {
  const s = Math.sin(phase) * 0.55 * amp;
  p.userData.legs[0].rotation.z = s; p.userData.legs[1].rotation.z = -s;
  p.userData.arms[0].rotation.z = -s * 0.8; p.userData.arms[1].rotation.z = s * 0.8;
}
const face = (o, dx, dz) => { o.rotation.y = Math.atan2(-dz, dx); };
// 꺾은선 경로 위 거리 d의 점과 방향
function along(path, d) {
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= L || i === path.length - 2) { const k = L ? Math.min(1, d / L) : 0; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, dx: b[0] - a[0], dz: b[1] - a[1], end: d >= L && i === path.length - 2 }; }
    d -= L;
  }
  return null;
}
const pathLen = (path) => path.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - path[i][0], b[1] - path[i][1]), 0);

// ── 장면 짓기(설계가 바뀔 때만) ──
let K = null; // 현재 지어 둔 장면
function key(sc) {
  return JSON.stringify([sc.list.map((c) => [c.r, c.c, c.floors, c.garden, c.tree, c.pond]), sc.roads, sc.roof, sc.door, sc.material]);
}
function build(sc) {
  if (K) world.remove(K.root);
  const root = new THREE.Group(); world.add(root);
  const k = { root, floors: new Map(), frames: new Map(), roofs: [], land: [], people: [], cars: [], workers: [] };
  const cell = new Map(sc.list.map((c) => [`${c.r},${c.c}`, c]));
  const z = (x, y, f) => cell.get(`${y},${x}`)?.floors[f] || null;
  const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;
  const bld = (x, y, f) => inside(x, y) && isB(z(x, y, f));
  const height = (x, y) => { let h = 0; for (let f = 0; f < 3; f++) if (isB(z(x, y, f))) h = f + 1; return h; };
  const roofGarden = (x, y) => { const h = height(x, y); return h > 0 && h < 3 && z(x, y, h) === 'garden'; };
  const roofKind = sc.roof || 'flat';
  const pos = (x, y) => new THREE.Vector3(x - N / 2 + 0.5, TOP, y - N / 2 + 0.5);
  // 땅 · 대지 · 보도 · 도로
  const ground = box(19, 0.3, 19, LOCAL.ground, 0.25, -0.15, 0.25); ground.castShadow = false; root.add(ground);
  root.add(box(10.4, 0.02, 10.4, LOCAL.walk, 0, 0.01, 0));
  const plate = box(8.4, TOP, 8.4, LOCAL.plate, 0, TOP / 2, 0); root.add(plate);
  const ROAD = { E: [5.2, -9, 7.6, 9.5], S: [-9, 5.2, 9.5, 7.6], W: [-7.6, -9, -5.2, 9.5], N: [-9, -7.6, 9.5, -5.2] };
  k.lanes = [];
  for (const d of sc.roads) {
    const [x0, z0, x1, z1] = ROAD[d], alongZ = d === 'E' || d === 'W';
    root.add(box(x1 - x0, 0.03, z1 - z0, LOCAL.road, (x0 + x1) / 2, 0.015, (z0 + z1) / 2));
    for (let s = -9; s < 9.5; s += 1.2) root.add(alongZ ? box(0.06, 0.035, 0.6, LOCAL.line, (x0 + x1) / 2, 0.02, s + 0.3) : box(0.6, 0.035, 0.06, LOCAL.line, s + 0.3, 0.02, (z0 + z1) / 2));
    // 가로등(대지 쪽 보도)
    for (let s = -4; s <= 4; s += 4) {
      const l = part('lamp'), edge = { E: [4.95, s, Math.PI], W: [-4.95, s, 0], S: [s, 4.95, Math.PI / 2], N: [s, -4.95, -Math.PI / 2] }[d];
      l.position.set(edge[0], 0.02, edge[1]); l.rotation.y = edge[2]; l.scale.setScalar(1.25); root.add(l);
    }
    for (const lane of [0, 1]) k.lanes.push({ d, alongZ, lane, off: alongZ ? x0 + (x1 - x0) * (lane ? 0.3 : 0.7) : z0 + (z1 - z0) * (lane ? 0.3 : 0.7), dir: lane ? 1 : -1 });
  }
  // 대지 밖 나무(도로와 겹치지 않는 곳)
  const onRoad = (x, zz) => sc.roads.some((d) => { const [a, b, c, e] = ROAD[d]; return x > a - 0.4 && x < c + 0.4 && zz > b - 0.4 && zz < e + 0.4; });
  [[-6.2, -6.4, 'tree_round', 1.3], [-7.4, -2.2, 'tree_pine', 1.4], [-7.2, 2.4, 'tree_round', 1.2], [-6.4, 6.6, 'tree_pine', 1.2],
   [-2.4, -7.3, 'tree_pine', 1.5], [2.2, -7.0, 'tree_round', 1.25], [6.4, -6.5, 'tree_pine', 1.3], [8.4, -2.0, 'tree_round', 1.2],
   [8.3, 3.0, 'tree_pine', 1.3], [6.8, 7.8, 'tree_round', 1.2], [2.6, 8.4, 'tree_pine', 1.2], [-2.6, 8.4, 'tree_round', 1.1]]
    .forEach(([x, zz, n, s]) => { if (onRoad(x, zz)) return; const o = part(n); o.position.set(x, 0, zz); o.scale.setScalar(s); o.rotation.y = x * 2; root.add(o); });
  // 칸마다 기둥 하나
  let minX = 9, maxX = -9, minZ = 9, maxZ = -9, topH = 0;
  for (const c of sc.list) {
    const x = c.c, y = c.r, g = new THREE.Group(); g.position.copy(pos(x, y)); root.add(g);
    if (c.tree) { const t = new THREE.Group(); add(t, 'garden_roof', -0.03); const tr = add(t, 'tree_round', 0); tr.scale.setScalar(1.35); tr.rotation.y = x; g.add(t); k.land.push(t); continue; }
    if (c.pond) { const t = add(g, 'pond', 0); k.land.push(t); continue; }
    const h = height(x, y);
    if (!h) { if (c.garden) k.land.push(add(g, 'garden', 0, ((x * 7 + y * 3) % 4) * Math.PI / 2)); continue; }
    minX = Math.min(minX, g.position.x); maxX = Math.max(maxX, g.position.x); minZ = Math.min(minZ, g.position.z); maxZ = Math.max(maxZ, g.position.z); topH = Math.max(topH, h);
    for (let f = 0; f < h; f++) {
      const zz = z(x, y, f); if (!isB(zz)) continue;
      const fg = new THREE.Group(); fg.position.y = f * FH; g.add(fg);
      add(fg, zz === 'sub' ? 'stair' : 'body_' + zz, 0);
      const exp = {};
      for (const [d, [dx, dy, r]] of Object.entries(DIRS)) { exp[d] = !bld(x + dx, y + dy, f); if (exp[d]) add(fg, 'fa_' + zz, 0, r); }
      for (const [a, b, r] of CORN) if (exp[a] && exp[b]) add(fg, 'corner_post', 0, r);
      if (zz === 'entry' && f === 0) for (const d of sc.roads) if (exp[d]) add(fg, 'canopy', 0, DIRS[d][2]);
      k.floors.set(`${y},${x},${f}`, fg);
      // 공사용 골조(재료마다 다르게)
      const fr = new THREE.Group(); fr.position.y = f * FH; g.add(fr); fr.visible = false;
      const m = sc.material === 'steel' ? LOCAL.fSteel : sc.material === 'timber' ? LOCAL.fWood : LOCAL.fConc;
      fr.add(box(1, 0.06, 1, LOCAL.fConc, 0, 0.03, 0));
      for (const [px, pz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) fr.add(box(0.07, FH, 0.07, m, px, FH / 2, pz));
      if (sc.material === 'timber') for (const s of [-0.15, 0.15]) { fr.add(box(0.04, FH, 0.04, m, s, FH / 2, -0.45)); fr.add(box(0.04, FH, 0.04, m, 0.45, FH / 2, s)); }
      fr.add(box(1, 0.07, 0.07, m, 0, FH - 0.035, -0.45)); fr.add(box(1, 0.07, 0.07, m, 0, FH - 0.035, 0.45));
      fr.add(box(0.07, 0.07, 1, m, -0.45, FH - 0.035, 0)); fr.add(box(0.07, 0.07, 1, m, 0.45, FH - 0.035, 0));
      const slab = box(1, 0.05, 1, LOCAL.fForm, 0, FH - 0.02, 0); fr.add(slab); fr.userData.slab = slab;
      if (sc.material === 'steel') { const br = box(0.03, 1.05, 0.03, LOCAL.fBrace, 0.46, FH / 2, 0); br.rotation.x = 0.85; fr.add(br); }
      k.frames.set(`${y},${x},${f}`, fr);
    }
    const rg = new THREE.Group(); rg.position.y = h * FH; g.add(rg);
    if (roofGarden(x, y)) add(rg, 'garden_roof', 0);
    else if (roofKind === 'gable') add(rg, 'roof_gable', 0);
    else if (roofKind === 'saw') add(rg, 'roof_saw', 0);
    else add(rg, 'roof_deck', 0);
    if (roofKind === 'flat' || roofGarden(x, y)) {
      const pe = {};
      for (const [d, [dx, dy, r]] of Object.entries(DIRS)) { pe[d] = !inside(x + dx, y + dy) || height(x + dx, y + dy) < h; if (pe[d]) add(rg, 'parapet', 0, r); }
      for (const [a, b, r] of CORN) if (pe[a] && pe[b]) add(rg, 'parapet_corner', 0, r);
      const sameCore = (xx, yy) => inside(xx, yy) && height(xx, yy) === h && z(xx, yy, h - 1) === 'sub' && !roofGarden(xx, yy);
      const tallerCore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => inside(x + a, y + b) && height(x + a, y + b) > h && z(x + a, y + b, h) === 'sub');
      if (z(x, y, h - 1) === 'sub' && !roofGarden(x, y) && !tallerCore && !sameCore(x - 1, y) && !sameCore(x, y - 1)) add(rg, 'penthouse', 0);
    }
    k.roofs.push({ g: rg, key: `${y},${x}`, h, garden: roofGarden(x, y), at: g.position });
  }
  k.bounds = { minX: minX - 0.5, maxX: maxX + 0.5, minZ: minZ - 0.5, maxZ: maxZ + 0.5, topH, any: topH > 0 };
  // 터파기 · 기초
  if (k.bounds.any) {
    const b = k.bounds, w = b.maxX - b.minX, d = b.maxZ - b.minZ, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    k.pit = box(w + 0.2, 0.02, d + 0.2, LOCAL.pit, cx, TOP + 0.005, cz); root.add(k.pit);
    k.found = box(w, 0.05, d, LOCAL.found, cx, TOP + 0.02, cz); root.add(k.found);
    // 비계: 건물 둘레 기둥·난간·발판
    const sc0 = new THREE.Group(), Hs = b.topH * FH + 0.35, m = 0.28;
    const xs = [b.minX - m, b.maxX + m], zs = [b.minZ - m, b.maxZ + m];
    for (let x = xs[0]; x <= xs[1] + 1e-6; x += (xs[1] - xs[0]) / Math.max(2, Math.round(w))) for (const zz of zs) sc0.add(box(0.035, Hs, 0.035, LOCAL.scaf, x, TOP + Hs / 2, zz));
    for (let zz = zs[0]; zz <= zs[1] + 1e-6; zz += (zs[1] - zs[0]) / Math.max(2, Math.round(d))) for (const x of xs) sc0.add(box(0.035, Hs, 0.035, LOCAL.scaf, x, TOP + Hs / 2, zz));
    for (let yy = 0.4; yy < Hs; yy += 0.4) {
      for (const zz of zs) { sc0.add(box(xs[1] - xs[0], 0.025, 0.025, LOCAL.scaf, (xs[0] + xs[1]) / 2, TOP + yy, zz)); sc0.add(box(xs[1] - xs[0], 0.02, 0.16, LOCAL.plank, (xs[0] + xs[1]) / 2, TOP + yy - 0.03, zz + (zz < 0 ? 0.08 : -0.08))); }
      for (const x of xs) { sc0.add(box(0.025, 0.025, zs[1] - zs[0], LOCAL.scaf, x, TOP + yy, (zs[0] + zs[1]) / 2)); sc0.add(box(0.16, 0.02, zs[1] - zs[0], LOCAL.plank, x + (x < 0 ? 0.08 : -0.08), TOP + yy - 0.03, (zs[0] + zs[1]) / 2)); }
    }
    root.add(sc0); k.scaffold = sc0;
    // 타워크레인(대지 뒤쪽 모서리)
    const cr = new THREE.Group(), Hc = Math.max(1.9, b.topH * FH + 0.7);
    cr.position.set(Math.max(-3.7, b.minX - 0.9), 0, Math.max(-3.7, b.minZ - 0.9));
    cr.add(box(0.7, 0.18, 0.7, LOCAL.found, 0, 0.09, 0));
    for (const [px, pz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) cr.add(box(0.045, Hc, 0.045, LOCAL.crane, px, Hc / 2, pz));
    for (let yy = 0.3; yy < Hc; yy += 0.3) { cr.add(box(0.28, 0.025, 0.025, LOCAL.crane, 0, yy, -0.12)); cr.add(box(0.28, 0.025, 0.025, LOCAL.crane, 0, yy, 0.12)); cr.add(box(0.025, 0.025, 0.28, LOCAL.crane, -0.12, yy, 0)); cr.add(box(0.025, 0.025, 0.28, LOCAL.crane, 0.12, yy, 0)); }
    const jib = new THREE.Group(); jib.position.y = Hc; cr.add(jib);
    jib.add(box(4.6, 0.12, 0.16, LOCAL.crane, 1.6, 0.06, 0), box(1.3, 0.1, 0.16, LOCAL.crane, -0.9, 0.05, 0), box(0.5, 0.36, 0.36, LOCAL.dark, -1.3, -0.1, 0), box(0.3, 0.3, 0.3, LOCAL.dark, 0.15, -0.2, 0.22), box(0.05, 0.6, 0.05, LOCAL.crane, 0, 0.36, 0));
    const cable = box(0.012, 1, 0.012, LOCAL.dark, 2.6, 0, 0); jib.add(cable); const hook = box(0.1, 0.1, 0.1, LOCAL.dark, 2.6, 0, 0); jib.add(hook);
    cr.userData = { jib, cable, hook, Hc };
    root.add(cr); k.crane = cr;
    // 안전모 쓴 작업자
    ['a', 'c', 'd', 'a'].forEach((v, i) => { const p = person(v, true); root.add(p); k.workers.push(p); p.userData.i = i; });
  }
  // 이용하는 사람들
  const door = sc.door ? { x: sc.door.x - 4, z: sc.door.y - 4, side: sc.door.side } : null;
  const walkPaths = [];
  if (door) {
    if (door.side === 'E') { const zz = door.z; walkPaths.push([[4.75, zz + 4.2], [4.75, zz], [door.x - 0.1, zz]], [[4.75, zz - 4.6], [4.75, zz + 0.12], [door.x - 0.1, zz + 0.12]], [[door.x - 0.1, zz - 0.12], [4.75, zz - 0.12], [4.75, zz - 4.4]]); }
    else { const xx = door.x; walkPaths.push([[xx + 4.2, 4.75], [xx, 4.75], [xx, door.z - 0.1]], [[xx - 4.6, 4.75], [xx + 0.12, 4.75], [xx + 0.12, door.z - 0.1]], [[xx - 0.12, door.z - 0.1], [xx - 0.12, 4.75], [xx - 4.4, 4.75]]); }
  }
  // 문이 없어도 보도를 걷는 사람
  walkPaths.push([[4.75, -4.8], [4.75, 4.75], [-4.8, 4.75]], [[-4.6, 4.9], [4.9, 4.9], [4.9, -4.6]]);
  k.walkers = [];
  const VAR = ['a', 'b', 'c', 'd'];
  walkPaths.forEach((path, i) => {
    const L = pathLen(path), n = i < walkPaths.length - 2 ? 3 : 2;
    for (let j = 0; j < n; j++) { const p = person(VAR[(i * 3 + j) % 4]); root.add(p); k.walkers.push({ p, path, L, off: j / n, speed: 0.55 + ((i + j) % 3) * 0.06 }); }
  });
  // 마당·옥상정원에 머무는 사람
  k.stayers = [];
  for (const c of sc.list) {
    const x = c.c, y = c.r, rgf = roofGarden(x, y), gg = c.garden && !height(x, y) && !c.tree && !c.pond;
    if (!(rgf || gg) || (x * 5 + y * 3) % 3 === 0 || k.stayers.length >= 9) continue;
    const p = person(VAR[(x + y) % 4]), q = pos(x, y);
    p.position.set(q.x + ((x * 7) % 3 - 1) * 0.16, q.y + (rgf ? height(x, y) * FH + 0.04 : 0.02), q.z + ((y * 5) % 3 - 1) * 0.16);
    p.rotation.y = x * 1.7 + y; root.add(p); k.stayers.push({ p, seed: x * 3 + y });
  }
  // 차
  const PAINT = [0xb8453a, 0xe8e6e0, 0x3d5a7a, 0x2f3338, 0xf2c14e, 0x5f8f7a];
  k.lanes.forEach((ln, li) => {
    for (let n = 0; n < 2; n++) {
      const car = part('car'), paint = M.car_paint.clone(); paint.color.setHex(PAINT[(n + li * 2) % PAINT.length]);
      car.traverse((m) => { if (m.isMesh && m.material && m.material.name === 'car_paint') m.material = paint; });
      root.add(car); k.cars.push({ car, ln, n });
    }
  });
  K = k;
}

// ── 색: 외장 · 계절 · 저녁빛 ──
let lastLook = '';
function look(sc) {
  const id = `${sc.material}|${sc.season}`;
  if (id === lastLook) return; lastLook = id;
  const s = SKIN[sc.material] || SKIN.concrete, se = SEASON[sc.season] || {};
  for (const [name, hex] of Object.entries(BASE)) if (M[name]) M[name].color.setHex(se[name] ?? s[name] ?? hex);
  LOCAL.ground.color.setHex(se.ground ?? 0xd6e2c6);
}
const C = (h) => new THREE.Color(h);
const warm = C(0xffc874);
function light(dusk) {
  sun.intensity = 2.3 * (1 - 0.78 * dusk); sun.color.copy(C(0xfff0d8).lerp(C(0xffb07a), dusk));
  hemi.intensity = 1.3 * (1 - 0.5 * dusk); hemi.color.copy(C(0xfff4e2).lerp(C(0x7480b8), dusk)); hemi.groundColor.copy(C(0xb7c6a4).lerp(C(0x4a4c5c), dusk));
  const glow = (m, k) => { if (m) { m.emissive = m.emissive || new THREE.Color(); m.emissive.copy(warm).multiplyScalar(k); } };
  glow(M.glass, dusk * 0.7); glow(M.entry_in, dusk * 0.45); glow(M.main_in, dusk * 0.4); glow(M.glass_core, dusk * 0.5);
  glow(M.lamp, 0.15 + dusk * 1.6); glow(M.headlight, dusk * 1.4);
}
function aim(low) {
  const el = low ? 0.2 : 0.52, az = Math.PI / 4, dist = low ? 18.5 : 21.5;
  const tgt = new THREE.Vector3(0.5, low ? 1.3 : 0.4, 0.5);
  camera.position.set(tgt.x + Math.cos(el) * Math.cos(az) * dist, tgt.y + Math.sin(el) * dist, tgt.z + Math.cos(el) * Math.sin(az) * dist);
  camera.lookAt(tgt);
}

// ── 한 장면 그리기 ──
// o: { build: 공사 시각(초) 또는 null, use: 이용 장면 시각(초), dusk: 0~0.9, crane: bool, pieces: [{cell:{r,c}, f, frameAt, doneAt}] }
function draw(ctx, sc, o) {
  const kk = key(sc);
  if (!K || K.k !== kk) { build(sc); K.k = kk; }
  look(sc); light(o.dusk || 0); aim(!!sc.low);
  const bt = o.build;
  const building = bt != null && bt < 8.6;
  // 층 · 골조
  if (bt != null && o.pieces) {
    const done = new Map();
    for (const p of o.pieces) {
      const id = `${p.cell.r},${p.cell.c},${p.f}`, fg = K.floors.get(id), fr = K.frames.get(id);
      if (!fg) continue;
      const st = bt >= p.doneAt ? 2 : bt >= p.frameAt ? 1 : 0;
      fg.visible = st === 2; if (fr) fr.visible = st === 1;
      if (st === 1 && fr) { const k = clamp01((bt - p.frameAt) / 0.35); fr.scale.set(1, Math.max(0.02, back(k)), 1); fr.userData.slab.material = (bt - p.frameAt) / (p.doneAt - p.frameAt) < 0.45 ? LOCAL.fForm : LOCAL.fConc; }
      if (st === 2) { const k = clamp01((bt - p.doneAt) / 0.3); fg.scale.setScalar(0.9 + 0.1 * back(k)); }
      const rk = `${p.cell.r},${p.cell.c}`; done.set(rk, Math.max(done.get(rk) || 0, p.doneAt));
    }
    for (const r of K.roofs) { const at = (done.get(r.key) || 0) + 0.05; r.g.visible = bt >= at; r.g.position.y = r.h * FH + (1 - back(clamp01((bt - at) / 0.35))) * 0.8; }
    K.land.forEach((l, i) => { const at = 6.5 + i * 0.04; l.visible = bt >= at; l.scale.setScalar(0.001 + back(clamp01((bt - at) / 0.35))); });
  } else {
    K.floors.forEach((fg) => { fg.visible = true; fg.scale.setScalar(1); });
    K.frames.forEach((fr) => { fr.visible = false; });
    K.roofs.forEach((r) => { r.g.visible = true; r.g.position.y = r.h * FH; });
    K.land.forEach((l) => { l.visible = true; l.scale.setScalar(1); });
  }
  // 공사 장비
  if (K.pit) {
    K.pit.visible = building && bt < 1.4; K.found.visible = building && bt >= 0.6 && bt < 8;
    K.scaffold.visible = building && bt >= 0.7 && bt < 7.0;
    if (K.scaffold.visible) K.scaffold.scale.y = clamp01((bt - 0.7) / 0.6);
    K.crane.visible = building && !!o.crane && bt < 7.6;
    if (K.crane.visible) {
      const u = K.crane.userData, rise = clamp01(bt / 0.6);
      K.crane.scale.y = Math.max(0.02, rise);
      u.jib.rotation.y = -0.55 + Math.sin(bt * 0.9) * 0.55;
      const drop = 1.0 + Math.sin(bt * 1.8) * 0.5 + 0.6; u.cable.scale.y = drop; u.cable.position.y = -drop / 2; u.hook.position.y = -drop;
    }
    K.workers.forEach((p, i) => {
      p.visible = building && bt < 7.2;
      if (!p.visible) return;
      const b = K.bounds, m = 0.65, path = [[b.maxX + m, b.minZ - m], [b.maxX + m, b.maxZ + m], [b.minX - m, b.maxZ + m], [b.minX - m, b.minZ - m], [b.maxX + m, b.minZ - m]];
      const L = pathLen(path), d = ((bt * 0.45 + i * L / 4) % L), q = along(path, d);
      p.position.set(q.x, TOP, q.z); face(p, q.dx, q.dz); pose(p, bt * 8 + i);
    });
  }
  // 사람: 공사 중에는 보도의 행인만
  const u = o.use || 0;
  K.walkers.forEach((w, i) => {
    const show = !building || i >= K.walkers.length - 4;
    const tt = building ? bt : u;
    const d = ((tt * w.speed + w.off * w.L) % (w.L + 1.2));
    w.p.visible = show && d <= w.L;
    if (!w.p.visible) return;
    const q = along(w.path, d); w.p.position.set(q.x, Math.abs(q.x) < 4.2 && Math.abs(q.z) < 4.2 ? TOP : 0.02, q.z);
    face(w.p, q.dx, q.dz); pose(w.p, tt * 9 * w.speed + i);
  });
  K.stayers.forEach((s) => {
    const at = 0.4 + (s.seed % 5) * 0.15;
    s.p.visible = !building && u >= at;
    if (!s.p.visible) return;
    s.p.scale.setScalar(0.001 + back(clamp01((u - at) / 0.35)));
    pose(s.p, 0, 0); s.p.userData.arms[0].rotation.x = s.seed % 2 ? Math.sin(u * 3 + s.seed) * 0.4 - 0.4 : 0;
    s.p.rotation.y = s.seed * 1.7 + Math.sin(u * 0.5 + s.seed) * 0.4;
  });
  // 차
  const tc = bt != null && bt < 8 ? bt : (bt != null ? 8 : 0) + u;
  K.cars.forEach(({ car, ln, n }) => {
    const span = 18.5, p = (((tc * 1.4 * ln.dir + n * span / 2 + ln.lane * 3.1) % span) + span) % span - 9;
    if (ln.alongZ) { car.position.set(ln.off, 0.03, p); face(car, 0, ln.dir); } else { car.position.set(p, 0.03, ln.off); face(car, ln.dir, 0); }
  });
  R.render(world, camera);
  ctx.drawImage(R.domElement, 0, 0, W, H);
}

async function init(opts = {}) {
  R = new THREE.WebGLRenderer({ canvas: opts.canvas, context: opts.context, antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(W, H, false);
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  R.setClearColor(0x000000, 0);
  const json = opts.json || await (await fetch(opts.url || 'models/1kan_parts_v3.gltf.json')).json();
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(toGLB(json), '', ok, no));
  gltf.scene.children.forEach((o) => { P[o.name] = o; });
  gltf.scene.traverse((m) => {
    if (m.isMesh && m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => { mt.flatShading = true; M[mt.name] = mt; mt.needsUpdate = true; });
  });
  for (const [k, m] of Object.entries(M)) if (m.color) BASE[k] = m.color.getHex();
  if (M.glass_core) Object.assign(M.glass_core, { transparent: true, opacity: 0.32, depthWrite: false });
  if (M.glass) { M.glass.roughness = 0.25; M.glass.metalness = 0.1; }
  if (M.water) { M.water.roughness = 0.15; M.water.metalness = 0.2; }
  return api;
}
// glTF JSON 안의 base64 버퍼를 GLB로 다시 묶음(페이지 보안 정책상 data: 주소 fetch가 막힘)
function toGLB(json) {
  const uri = json.buffers[0].uri, b64 = uri.slice(uri.indexOf(',') + 1);
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  json = { ...json, buffers: [{ byteLength: json.buffers[0].byteLength }] };
  const js = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (js.length % 4)) % 4, bpad = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + js.length + jpad + 8 + bin.length + bpad;
  const out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jpad, true); dv.setUint32(16, 0x4e4f534a, true);
  u8.set(js, 20); u8.fill(0x20, 20 + js.length, 20 + js.length + jpad);
  const o = 20 + js.length + jpad;
  dv.setUint32(o, bin.length + bpad, true); dv.setUint32(o + 4, 0x004e4942, true);
  u8.set(bin, o + 8);
  return out;
}
const api = { draw, W, H, skins: Object.keys(SKIN) };
export { init, draw, SKIN };
