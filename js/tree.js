// The fractal pomegranate tree (three.js).
//
// - Geometry is generated from a fixed seed, so the tree is identical on every load.
// - Chapter branch points come from the chapter order in content.json (passed in as JSON).
// - The tree grows as the Journey chapters scroll past; fruits (projects, papers, awards)
//   and flowers (talks, community) are real links laid over the canvas, so keyboard and
//   screen-reader users reach them like any other link.
// - A chessboard corner with a knight and a pawn sits at the roots.
// - Reduced motion or "Skip animation": fully grown, no sway, rendered only when needed.

import * as THREE from "./vendor/three.module.min.js";

const CH = ["roots", "ada", "kaist", "space", "research", "industry", "startups", "merge"];
const SEED = 1579; // peak FIDE rating
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES = {
  dark: {
    fog: 0x0b1c26, barkLow: 0x3a5f8f, barkHigh: 0x5c8f8a, merge: 0x74bcd9, accent: 0xd9782d,
    leafA: 0x3e6e6a, leafB: 0x4f857f, fruit: 0x7a1a60, flower: 0xc77db0,
    sqDark: 0x163049, sqLight: 0x2a5d75, frame: 0x0f2333, knight: 0x2f8db3, pawn: 0x4a6f9e,
  },
  light: {
    fog: 0xf4f6f8, barkLow: 0x23426a, barkHigh: 0x3e6e6a, merge: 0x24799a, accent: 0xd9782d,
    leafA: 0x3e6e6a, leafB: 0x557f6f, fruit: 0x5c1149, flower: 0xb0558f,
    sqDark: 0x23426a, sqLight: 0xc9d6e0, frame: 0x0b1c26, knight: 0x24799a, pawn: 0x23426a,
  },
};

// ---------------------------------------------------------------------------
// 1. Generation (pure geometry data, computed once)
// ---------------------------------------------------------------------------
function generate(data) {
  const rnd = mulberry32(SEED);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const W = (id) => { const i = CH.indexOf(id); return [i / CH.length, (i + 1) / CH.length]; };
  const MERGE_WIN = W("merge");
  const M = V(0, 9.4, 0.1);
  const TOP = V(0, 11.6, 0);

  // Skeleton: one entry per chapter. Branches 4–7 converge at M during "the merge".
  const skeleton = [
    { ch: "roots", pts: [V(0, 0, 0), V(0.12, 0.9, 0.06), V(-0.06, 1.9, -0.04), V(0.12, 3, 0.02)], r: [0.24, 0.17] },
    { ch: "ada", pts: [V(0.12, 3, 0.02), V(-0.08, 3.9, 0.08), V(0.06, 5.0, -0.02), V(-0.05, 6.2, 0)], r: [0.17, 0.07] },
    { ch: "kaist", pts: [V(0.03, 4.15, 0.03), V(0.95, 4.75, -0.55), V(1.75, 5.25, -1.05)], r: [0.085, 0.03] },
    { ch: "space", merge: 0.7, pts: [V(0, 4.5, 0.05), V(-1.35, 5.45, 0.55), V(-2.25, 7.0, 0.45), V(-1.8, 8.4, 0.25), M], r: [0.13, 0.085] },
    { ch: "research", merge: 0.7, pts: [V(0, 4.85, 0.05), V(1.45, 5.95, 0.6), V(2.1, 7.55, 0.3), V(1.6, 8.65, 0.2), M], r: [0.13, 0.085] },
    { ch: "industry", merge: 0.72, pts: [V(0, 5.5, 0), V(-1.0, 6.6, -0.75), V(-1.25, 8.0, -0.5), V(-0.8, 8.95, -0.2), M], r: [0.12, 0.08] },
    { ch: "startups", merge: 0.72, pts: [V(0, 5.85, 0), V(0.95, 6.95, -0.7), V(1.1, 8.25, -0.45), V(0.7, 9.05, -0.15), M], r: [0.12, 0.08] },
    { ch: "merge", pts: [M, V(0.05, 10.5, 0.05), TOP], r: [0.22, 0.06] },
  ];

  const tubes = [];
  const leaves = [];
  const milestones = [];
  const chIndex = (id) => CH.indexOf(id);

  function addTube(curve, radiusAt, tAt, ch, rings) {
    const n = rings ?? Math.max(5, Math.ceil(curve.getLength() * 7));
    const pts = [], radii = [], ts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      pts.push(curve.getPointAt(u));
      radii.push(radiusAt(u));
      ts.push(tAt(u));
    }
    tubes.push({ pts, radii, ts, ch: chIndex(ch) });
  }

  function addLeaf(pos, dir, t, ch) {
    leaves.push({ pos: pos.clone(), dir: dir.clone().normalize(), t, roll: rnd() * Math.PI * 2, s: 0.75 + rnd() * 0.5, tone: rnd(), ch });
  }

  function randomPerp(dir) {
    const r = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    return r.sub(dir.clone().multiplyScalar(r.dot(dir))).normalize();
  }

  function twig(start, dir, len, rad, t0, depth, ch) {
    const end = start.clone().add(dir.clone().multiplyScalar(len));
    const mid = start.clone().lerp(end, 0.5).add(randomPerp(dir).multiplyScalar(len * 0.12));
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const t1 = Math.min(0.995, t0 + 0.03);
    addTube(curve, (u) => lerp(rad, rad * 0.55, u), (u) => lerp(t0, t1, u), ch, 3);
    if (depth <= 0) {
      const k = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < k; i++) {
        const d = dir.clone().add(randomPerp(dir).multiplyScalar(0.9 + rnd() * 0.6)).normalize();
        addLeaf(end, d, t1, ch);
      }
      return;
    }
    if (rnd() < 0.6) addLeaf(start.clone().lerp(end, 0.55), dir.clone().add(randomPerp(dir)).normalize(), t1, ch);
    const kids = rnd() < 0.25 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const axis = randomPerp(dir);
      const nd = dir.clone().applyAxisAngle(axis, 0.35 + rnd() * 0.4);
      nd.y += 0.22; nd.normalize();
      twig(end, nd, len * (0.66 + rnd() * 0.12), rad * 0.6, t1 - 0.004, depth - 1, ch);
    }
  }

  const branchByCh = {};
  for (const b of skeleton) {
    const curve = new THREE.CatmullRomCurve3(b.pts, false, "centripetal");
    const [w0, w1] = W(b.ch);
    const mf = b.merge ?? 1;
    const tAt = b.merge
      ? (u) => (u < mf ? lerp(w0, w1, u / mf) : lerp(MERGE_WIN[0], MERGE_WIN[0] + 0.045, (u - mf) / (1 - mf)))
      : b.ch === "merge"
        ? (u) => lerp(MERGE_WIN[0] + 0.04, 0.955, u)
        : (u) => lerp(w0, w1, u);
    const rAt = b.merge
      ? (u) => (u < mf ? lerp(b.r[0], b.r[1], u / mf) : lerp(b.r[1], 0.13, (u - mf) / (1 - mf)))
      : (u) => lerp(b.r[0], b.r[1], u);
    addTube(curve, rAt, tAt, b.ch);
    branchByCh[b.ch] = { curve, tAt, rAt, mf };

    // Fractal fill: side twigs along the branch (not on the lower trunk or the merge part).
    if (b.ch === "merge") continue;
    const len = curve.getLength();
    const uFrom = b.ch === "roots" ? 0.72 : 0.12;
    const uTo = Math.min(0.96, mf * 0.97);
    const step = 0.42 / len;
    for (let u = uFrom; u < uTo; u += step * (0.8 + rnd() * 0.5)) {
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      const out = V(p.x, 0, p.z);
      if (out.lengthSq() < 0.04) out.set(rnd() - 0.5, 0, rnd() - 0.5);
      out.normalize();
      const dir = tan.clone().multiplyScalar(0.35).add(out.multiplyScalar(0.85)).add(randomPerp(tan).multiplyScalar(0.55));
      dir.y += 0.3; dir.normalize();
      const depth = rnd() < 0.5 ? 2 : 3;
      twig(p, dir, 0.5 + rnd() * 0.3, Math.min(0.05, rAt(u) * 0.55), tAt(u) + 0.004, depth, b.ch);
    }
  }

  // Root flares over the board.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    const end = V(Math.cos(a) * (0.5 + rnd() * 0.25), 0.02, Math.sin(a) * (0.5 + rnd() * 0.25));
    const curve = new THREE.QuadraticBezierCurve3(V(0, 0.3, 0), V(end.x * 0.5, 0.12, end.z * 0.5), end);
    addTube(curve, (u) => lerp(0.1, 0.015, u), (u) => lerp(0, 0.04, u), "roots", 5);
  }

  // Crown of the merged branch.
  for (let i = 0; i < 14; i++) {
    const d = V(rnd() - 0.5, 0.6 + rnd() * 0.6, rnd() - 0.5).normalize();
    addLeaf(TOP.clone().add(V(0, -0.25 - rnd() * 0.6, 0)), d, 0.94 + rnd() * 0.02, "merge");
  }

  // Milestones: fruits and flowers on short stalks, spread around each chapter's branch.
  const byChapter = {};
  for (const m of data.milestones) (byChapter[m.chapter] ||= []).push(m);
  for (const [ch, items] of Object.entries(byChapter)) {
    const br = branchByCh[ch];
    if (!br) continue;
    const u0 = ch === "roots" ? 0.3 : 0.14;
    const u1 = ch === "roots" ? 0.92 : Math.min(0.9, br.mf * 0.92);
    items.forEach((m, j) => {
      const u = lerp(u0, u1, (j + 0.5) / items.length);
      const p = br.curve.getPointAt(u);
      const theta = j * 2.39996 + chIndex(ch) * 0.9;
      const out = V(Math.cos(theta), 0.45, Math.sin(theta));
      const radial = V(p.x, 0, p.z);
      if (radial.lengthSq() > 0.25) out.add(radial.normalize().multiplyScalar(0.9));
      out.normalize();
      const end = p.clone().add(out.multiplyScalar(0.62));
      const t0 = br.tAt(u) + 0.006;
      const t1 = Math.min(0.99, t0 + 0.035);
      const curve = new THREE.QuadraticBezierCurve3(p, p.clone().lerp(end, 0.5).add(V(0, 0.12, 0)), end);
      addTube(curve, (v) => lerp(0.04, 0.018, v), (v) => lerp(t0, t1, v), ch, 4);
      addLeaf(end, V(out.x, 0.8, out.z), t1, ch);
      addLeaf(end, V(-out.z, 0.6, out.x), t1, ch);
      milestones.push({ ...m, pos: end.clone().add(V(0, -0.13, 0)), t: t1, ch: chIndex(ch) });
    });
  }

  return { tubes, leaves, milestones, top: TOP, mergePoint: M };
}

// ---------------------------------------------------------------------------
// 2. Shader patch shared by all tree materials: growth, sway, current-chapter tint
// ---------------------------------------------------------------------------
function patchMaterial(mat, uniforms, { mode }) {
  mat.customProgramCacheKey = () => `tree-${mode}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const decl = `
      uniform float uProgress; uniform float uTime; uniform float uSway; uniform float uActive; uniform vec3 uAccent;
      attribute float aT;
      ${mode === "tube" ? "attribute vec3 aCenter; attribute float aCh; varying float vActive;" : ""}
    `;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${decl}`)
      .replace(
        "#include <begin_vertex>",
        mode === "tube"
          ? `#include <begin_vertex>
             float g = clamp((uProgress - aT) / 0.007, 0.0, 1.0);
             transformed = aCenter + (transformed - aCenter) * g;
             vActive = (1.0 - step(0.5, abs(aCh - uActive))) * step(1.5, aCh) * g;`
          : `#include <begin_vertex>
             transformed *= clamp((uProgress - aT) / 0.03, 0.0, 1.0);`
      )
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           mvPosition = instanceMatrix * mvPosition;
         #endif
         float hh = max(mvPosition.y - 2.0, 0.0);
         mvPosition.x += sin(uTime * 0.9 + mvPosition.y * 0.6) * 0.0011 * hh * hh * uSway;
         mvPosition.z += cos(uTime * 0.7 + mvPosition.y * 0.5) * 0.0008 * hh * hh * uSway;
         mvPosition = modelViewMatrix * mvPosition;
         gl_Position = projectionMatrix * mvPosition;`
      );
    if (mode === "tube") {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uAccent; varying float vActive;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uAccent, vActive * 0.38);");
    }
  };
}

// Same sway as the shader, so links stay on their fruit.
function sway(p, time, amount) {
  const hh = Math.max(p.y - 2, 0);
  return new THREE.Vector3(
    p.x + Math.sin(time * 0.9 + p.y * 0.6) * 0.0011 * hh * hh * amount,
    p.y,
    p.z + Math.cos(time * 0.7 + p.y * 0.5) * 0.0008 * hh * hh * amount
  );
}

// ---------------------------------------------------------------------------
// 3. Mesh builders
// ---------------------------------------------------------------------------
function buildTubes(tubes, pal) {
  const S = 7;
  let nv = 0, ni = 0;
  for (const t of tubes) { nv += t.pts.length * S; ni += (t.pts.length - 1) * S * 6; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), cen = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3), aT = new Float32Array(nv), aCh = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  const low = new THREE.Color(pal.barkLow), high = new THREE.Color(pal.barkHigh), merge = new THREE.Color(pal.merge);
  const c = new THREE.Color();
  let v = 0, k = 0;
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), n = new THREE.Vector3();
  for (const tube of tubes) {
    const base = v;
    const P = tube.pts;
    for (let i = 0; i < P.length; i++) {
      T.subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
      if (i === 0) {
        const helper = Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        N.crossVectors(T, helper).normalize();
      } else {
        N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
      }
      B.crossVectors(T, N).normalize();
      const y = P[i].y;
      c.copy(low).lerp(high, clamp01((y - 1) / 8));
      if (tube.ch === CH.indexOf("merge")) c.lerp(merge, clamp01((y - 9.2) / 1.5));
      for (let s = 0; s < S; s++) {
        const a = (s / S) * Math.PI * 2;
        n.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        const r = tube.radii[i];
        pos[v * 3] = P[i].x + n.x * r; pos[v * 3 + 1] = P[i].y + n.y * r; pos[v * 3 + 2] = P[i].z + n.z * r;
        nor[v * 3] = n.x; nor[v * 3 + 1] = n.y; nor[v * 3 + 2] = n.z;
        cen[v * 3] = P[i].x; cen[v * 3 + 1] = P[i].y; cen[v * 3 + 2] = P[i].z;
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
        aT[v] = tube.ts[i]; aCh[v] = tube.ch;
        v++;
      }
    }
    for (let i = 0; i < P.length - 1; i++) {
      for (let s = 0; s < S; s++) {
        const a = base + i * S + s, b = base + i * S + ((s + 1) % S);
        const d = a + S, e = b + S;
        idx[k++] = a; idx[k++] = b; idx[k++] = d;
        idx[k++] = b; idx[k++] = e; idx[k++] = d;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aCenter", new THREE.BufferAttribute(cen, 3));
  g.setAttribute("aT", new THREE.BufferAttribute(aT, 1));
  g.setAttribute("aCh", new THREE.BufferAttribute(aCh, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function leafGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.07, 0.1, 0.065, 0.28, 0, 0.44);
  s.bezierCurveTo(-0.065, 0.28, -0.07, 0.1, 0, 0);
  return new THREE.ShapeGeometry(s, 5);
}

function instanced(geo, mat, items, place, colorOf) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const aT = new Float32Array(items.length);
  const m = new THREE.Matrix4();
  items.forEach((it, i) => {
    place(it, m);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colorOf(it));
    aT[i] = it.t;
  });
  geo.setAttribute("aT", new THREE.InstancedBufferAttribute(aT, 1));
  mesh.frustumCulled = false;
  return mesh;
}

function knightGeometry() {
  // Stylised knight silhouette, extruded with a bevel.
  const pts = [
    [-0.45, 0], [0.45, 0], [0.45, 0.12], [0.32, 0.2], [0.3, 0.36], [0.4, 0.72], [0.37, 1.04], [0.26, 1.3],
    [0.1, 1.46], [0.04, 1.6], [-0.05, 1.45], [-0.26, 1.33], [-0.48, 1.06], [-0.52, 0.93], [-0.38, 0.86],
    [-0.13, 0.9], [-0.22, 0.6], [-0.31, 0.36], [-0.33, 0.2], [-0.45, 0.12],
  ];
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -0.21);
  g.scale(0.5, 0.5, 0.5);
  return g;
}

function pawnGeometry() {
  const prof = [
    [0, 0], [0.36, 0], [0.36, 0.07], [0.28, 0.12], [0.24, 0.17], [0.13, 0.26], [0.1, 0.5],
    [0.2, 0.55], [0.2, 0.59], [0.1, 0.62], [0, 0.62],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(prof, 28);
  const head = new THREE.SphereGeometry(0.15, 24, 16);
  head.translate(0, 0.74, 0);
  const group = new THREE.Group();
  return { body, head, group };
}

// ---------------------------------------------------------------------------
// 4. Scene
// ---------------------------------------------------------------------------
export function initTree({ stage, chapters, data, reduced }) {
  const canvas = stage.querySelector(".tree-canvas");
  const layer = stage.querySelector(".tree-leaves");
  const tip = stage.querySelector(".tree-tip");
  const label = stage.querySelector(".tree-label");
  let w = 1, h = 1, visible = false, raf = 0;

  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const pal = dark ? PALETTES.dark : PALETTES.light;
  const gen = generate(data);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(pal.fog, 14, 34);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight(dark ? 0x9ad0e6 : 0xffffff, dark ? 0x0b1c26 : 0x9fb3c2, dark ? 1.25 : 1.1));
  const sun = new THREE.DirectionalLight(0xffe4c8, dark ? 1.6 : 1.9);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x74bcd9, dark ? 1.1 : 0.5);
  rim.position.set(6, 6, -8);
  scene.add(rim);

  const uniforms = {
    uProgress: { value: 0 }, uTime: { value: 0 }, uSway: { value: reduced ? 0 : 1 },
    uActive: { value: -1 }, uAccent: { value: new THREE.Color(pal.accent) },
  };

  // Branches
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  patchMaterial(barkMat, uniforms, { mode: "tube" });
  scene.add(new THREE.Mesh(buildTubes(gen.tubes, pal), barkMat));

  // Leaves
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  patchMaterial(leafMat, uniforms, { mode: "instance" });
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion(), qr = new THREE.Quaternion(), sc = new THREE.Vector3();
  const leafA = new THREE.Color(pal.leafA), leafB = new THREE.Color(pal.leafB), tmpC = new THREE.Color();
  scene.add(instanced(leafGeometry(), leafMat, gen.leaves, (l, m) => {
    q.setFromUnitVectors(up, l.dir);
    qr.setFromAxisAngle(l.dir, l.roll);
    sc.setScalar(l.s);
    m.compose(l.pos, qr.multiply(q), sc);
  }, (l) => tmpC.copy(leafA).lerp(leafB, l.tone)));

  // Fruits and flowers
  const fruitItems = gen.milestones.filter((m) => m.kind === "fruit");
  const flowerItems = gen.milestones.filter((m) => m.kind !== "fruit");
  const fruitMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.05 });
  const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide });
  patchMaterial(fruitMat, uniforms, { mode: "instance" });
  patchMaterial(flowerMat, uniforms, { mode: "instance" });
  const fruitGeo = new THREE.SphereGeometry(0.13, 20, 14);
  const crown = new THREE.CylinderGeometry(0.035, 0.055, 0.08, 6, 1, true);
  crown.translate(0, 0.14, 0);
  const fruitColor = new THREE.Color(pal.fruit), flowerColor = new THREE.Color(pal.flower), accent = new THREE.Color(pal.accent);
  const one = new THREE.Vector3(1, 1, 1), noRot = new THREE.Quaternion();
  const fruits = instanced(fruitGeo, fruitMat, fruitItems, (f, m) => m.compose(f.pos, noRot, one), () => fruitColor);
  const crowns = instanced(crown, fruitMat.clone(), fruitItems, (f, m) => m.compose(f.pos, noRot, one), () => fruitColor);
  patchMaterial(crowns.material, uniforms, { mode: "instance" });
  const flowerGeo = new THREE.ConeGeometry(0.1, 0.17, 6, 1, true);
  flowerGeo.rotateX(Math.PI);
  const flowers = instanced(flowerGeo, flowerMat, flowerItems, (f, m) => m.compose(f.pos, noRot, one), () => flowerColor);
  scene.add(fruits, crowns, flowers);

  // Glowing tip of the merged branch
  const tipMat = new THREE.MeshBasicMaterial({ color: pal.accent });
  patchMaterial(tipMat, uniforms, { mode: "instance" });
  const tipMesh = instanced(new THREE.SphereGeometry(0.09, 16, 12), tipMat, [{ pos: gen.top, t: 0.955 }], (f, m) => m.compose(f.pos, noRot, one), () => accent);
  scene.add(tipMesh);

  // Chessboard corner and pieces at the roots
  const chess = new THREE.Group();
  const sq = 0.7;
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(sq * 3 + 0.16, 0.12, sq * 3 + 0.16), new THREE.MeshStandardMaterial({ color: pal.frame, roughness: 0.7 }));
  boardFrame.position.y = -0.11;
  chess.add(boardFrame);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sq, 0.08, sq), new THREE.MeshStandardMaterial({ color: (i + j) % 2 === 0 ? pal.sqDark : pal.sqLight, roughness: 0.55 }));
    m.position.set(i * sq, -0.04, j * sq);
    chess.add(m);
  }
  const knightMat = new THREE.MeshStandardMaterial({ color: pal.knight, roughness: 0.35, metalness: 0.1, emissive: pal.accent, emissiveIntensity: 0 });
  const knight = new THREE.Mesh(knightGeometry(), knightMat);
  knight.position.set(-sq, 0, sq);
  chess.add(knight);
  const pawnMat = new THREE.MeshStandardMaterial({ color: pal.pawn, roughness: 0.4, metalness: 0.1, emissive: pal.accent, emissiveIntensity: 0 });
  const { body, head } = pawnGeometry();
  const pawn = new THREE.Group();
  pawn.add(new THREE.Mesh(body, pawnMat), new THREE.Mesh(head, pawnMat));
  pawn.position.set(sq, 0, -sq);
  pawn.scale.setScalar(0.85);
  chess.add(pawn);
  scene.add(chess);
  const pieces = [knight, ...pawn.children];

  // ---------- links laid over the canvas ----------
  const items = gen.milestones;
  const links = items.map((m) => {
    const a = document.createElement("a");
    a.className = `tree-leaf tree-leaf--${m.kind === "fruit" ? "fruit" : "flower"}`;
    a.href = m.href;
    a.setAttribute("aria-label", m.label);
    a.dataset.label = m.label;
    layer.appendChild(a);
    return a;
  });
  label.textContent = data.mergeLabel;

  let hovered = -1;
  function highlight(i, on) {
    const it = items[i];
    const list = it.kind === "fruit" ? fruitItems : flowerItems;
    const k = list.indexOf(it);
    const mesh = it.kind === "fruit" ? fruits : flowers;
    mesh.setColorAt(k, on ? accent : it.kind === "fruit" ? fruitColor : flowerColor);
    mesh.instanceColor.needsUpdate = true;
    if (it.kind === "fruit") { crowns.setColorAt(k, on ? accent : fruitColor); crowns.instanceColor.needsUpdate = true; }
  }
  function showTip(i) {
    if (hovered >= 0) highlight(hovered, false);
    hovered = i;
    if (i < 0) { tip.hidden = true; invalidate(); return; }
    highlight(i, true);
    tip.textContent = items[i].label;
    tip.hidden = false;
    placeTip();
    invalidate();
  }
  function placeTip() {
    if (hovered < 0) return;
    const a = links[hovered];
    tip.style.transform = `translate(${a._x}px, ${a._y}px) translate(-50%, calc(-100% - 18px))`;
  }
  links.forEach((a, i) => {
    a.addEventListener("pointerenter", () => showTip(i));
    a.addEventListener("pointerleave", () => showTip(-1));
    a.addEventListener("focus", () => { if (!a.classList.contains("is-grown")) setFull(true); showTip(i); });
    a.addEventListener("blur", () => showTip(-1));
  });

  // ---------- chess hover ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let pieceHover = false;
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(pieces, false).length > 0;
    if (hit !== pieceHover) {
      pieceHover = hit;
      knightMat.emissiveIntensity = pawnMat.emissiveIntensity = hit ? 0.55 : 0;
      invalidate();
    }
  });
  canvas.addEventListener("pointerleave", () => {
    if (pieceHover) { pieceHover = false; knightMat.emissiveIntensity = pawnMat.emissiveIntensity = 0; invalidate(); }
  });

  // ---------- scroll → growth ----------
  let target = 0, shown = 0, full = reduced, active = -1;
  function readScroll() {
    const mid = window.innerHeight * 0.55;
    let p = 0, act = -1;
    chapters.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.top < mid) { act = i; p = (i + clamp01((mid - r.top) / Math.max(r.height, 1))) / chapters.length; }
    });
    target = p;
    if (act !== active) {
      chapters.forEach((el, i) => el.classList.toggle("is-active", i === act));
      active = act;
      uniforms.uActive.value = act;
    }
    invalidate();
  }
  addEventListener("scroll", readScroll, { passive: true });
  readScroll();

  function setFull(on) {
    full = on || reduced;
    uniforms.uSway.value = full ? 0 : 1;
    stage.classList.toggle("is-full", full);
    invalidate();
  }
  document.addEventListener("animpref", (e) => setFull(e.detail.off));
  setFull(document.documentElement.classList.contains("anim-off"));

  // ---------- sizing & visibility ----------
  const ro = new ResizeObserver(() => {
    w = stage.clientWidth; h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  });
  ro.observe(stage);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) invalidate(); }).observe(stage);

  function invalidate() { if (visible && !raf) raf = requestAnimationFrame(frame); }

  // Height the tree has reached at a given progress (for camera framing).
  const heightAt = (p) => (p < 1 / 8 ? 3 * p * 8 : p < 7 / 8 ? 3 + ((p - 1 / 8) / (6 / 8)) * 6.3 : 9.3 + ((p - 7 / 8) * 8) * 2.3);

  const camPos = new THREE.Vector3(), look = new THREE.Vector3(), v = new THREE.Vector3();
  let camFocus = 0.8, camDist = 5, t0 = performance.now(), first = true;

  function frame(now) {
    raf = 0;
    const time = (now - t0) / 1000;
    const goal = full ? 1 : target;
    shown = first ? goal : lerp(shown, goal, 0.08);
    if (Math.abs(shown - goal) < 0.0005) shown = goal;
    first = false;
    uniforms.uProgress.value = Math.max(shown, 0.02);
    uniforms.uTime.value = time;

    const H = heightAt(full ? 1 : Math.max(shown, 0.02));
    const fGoal = Math.max(0.55, H * 0.5), dGoal = (4.4 + H * 1.95) * Math.max(1, 0.75 / camera.aspect) * (camera.aspect > 0.9 ? 1.2 : 1);
    camFocus = lerp(camFocus, fGoal, full ? 1 : 0.08);
    camDist = lerp(camDist, dGoal, full ? 1 : 0.08);
    const az = -0.55 + (full ? 0.5 : shown) * 0.9 + (reduced ? 0 : Math.sin(time * 0.15) * 0.06);
    camPos.set(Math.sin(az) * camDist, camFocus + camDist * 0.16, Math.cos(az) * camDist);
    camera.position.copy(camPos);
    look.set(0, camFocus, 0);
    camera.lookAt(look);
    scene.fog.near = camDist * 0.85;
    scene.fog.far = camDist * 2.4;

    if (!reduced) knight.rotation.y = 0.6 + Math.sin(time * 0.4) * 0.9;

    renderer.render(scene, camera);

    // Links follow their fruit
    const swayAmt = uniforms.uSway.value;
    items.forEach((m, i) => {
      const a = links[i];
      const grown = uniforms.uProgress.value >= m.t + 0.02;
      a.classList.toggle("is-grown", grown);
      v.copy(sway(m.pos, time, swayAmt)).project(camera);
      a._x = (v.x * 0.5 + 0.5) * w;
      a._y = (-v.y * 0.5 + 0.5) * h;
      a.style.transform = `translate(${a._x}px, ${a._y}px)`;
    });
    placeTip();
    v.copy(sway(gen.top, time, swayAmt)).project(camera);
    label.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px)`;
    label.classList.toggle("is-shown", uniforms.uProgress.value > 0.955);

    const settling = shown !== goal || Math.abs(camFocus - fGoal) > 0.002;
    if (visible && (settling || !full)) raf = requestAnimationFrame(frame);
  }

  stage.classList.add("is-ready");
  invalidate();
}
