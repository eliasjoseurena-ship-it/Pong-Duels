/* After Hours: the lobby. Walking, looking and the thumb stick work the same as in Pong Duels. Units are meters. */
{
const $ = id => document.getElementById(id);
const W = 6.2, L = 7.4, H = 2.9;                       // the room
const EYE = 1.6, SPEED = 2.6, BODY = .28;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const COUCH = { w: 2.7, d: 1.02, z: -L / 2 + .6 };     // on the far wall, facing you as you come in
// Furniture you can't walk through: x from, to, z from, to
const SOLID = [
  [-COUCH.w / 2, COUCH.w / 2, COUCH.z - COUCH.d / 2, COUCH.z + COUCH.d / 2],
  [-.6, .6, -1.86, -1.3],                              // coffee table
  [1.6, 2.5, -1.75, -.8],                              // armchair
  [-W / 2, -W / 2 + .62, -2.15, -.25],                 // fireplace
  [W / 2 - .36, W / 2, .3, 2.3],                       // bookshelf
  [-W / 2, -W / 2 + .46, .9, 2.4],                     // record player
  [1.5, 1.98, -3.45, -2.97], [-1.95, -1.6, -3.4, -3.05],                     // side table, floor lamp
  [2.45, 2.9, -3.45, -3], [-2.9, -2.45, 2.95, 3.4]     // plants
];
const me = { x: 0, z: L / 2 - .75, yaw: 0, pitch: -.05 }, vel = { x: 0, z: 0 };
const keys = new Set(), stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0 };
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
let world = null, playing = false, last = 0, bob = 0, tipTimer;

/* ---------- the 3D engine ---------- */
let engine;
const loadEngine = () => engine ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
  s.onload = ok; s.onerror = () => { engine = null; s.remove(); no(new Error('engine')); }; document.head.append(s);
});
loadEngine().catch(() => {});                          // start early, so Play is quick

/* ---------- the room ---------- */
function build() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .92;                  // evening
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.tabIndex = -1;
  renderer.domElement.setAttribute('aria-label', '3D lobby');
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, .05, 40); camera.rotation.order = 'YXZ';

  const tex = (w, h, draw, color = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const matte = o => new THREE.MeshLambertMaterial(o);
  const add = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

  // Wood floor: long planks running away from the door, no two the same
  const floorArt = tex(1536, 2048, (x, w, h) => {
    const rows = 32, pw = w / rows, tones = ['#b58a5c', '#c39a6b', '#a87c50', '#cda67a', '#b9926a', '#9c7049'];
    for (let i = 0; i < rows; i++) for (let y = -Math.random() * 500; y < h;) {
      const len = 320 + Math.random() * 420, px = i * pw;
      x.save(); x.beginPath(); x.rect(px, y, pw, len); x.clip();
      x.fillStyle = tones[Math.random() * tones.length | 0]; x.fillRect(px, y, pw, len);
      for (let k = 0; k < 26; k++) {
        const gx = px + Math.random() * pw, bend = (Math.random() - .5) * 9;
        x.strokeStyle = Math.random() < .7 ? `rgba(74,42,18,${.05 + Math.random() * .16})` : 'rgba(255,232,196,.12)'; x.lineWidth = .6 + Math.random() * 1.6;
        x.beginPath(); x.moveTo(gx, y); x.bezierCurveTo(gx + bend, y + len * .3, gx - bend, y + len * .7, gx + bend / 2, y + len); x.stroke();
      }
      if (Math.random() < .35) { const kx = px + pw * (.25 + Math.random() * .5), ky = y + len * Math.random(); for (let r = 9; r > 1; r -= 2) { x.fillStyle = 'rgba(66,34,14,.17)'; x.beginPath(); x.ellipse(kx, ky, r * .7, r * 1.5, 0, 0, 7); x.fill(); } }
      x.fillStyle = 'rgba(38,20,8,.6)'; x.fillRect(px, y, 1.6, len); x.fillRect(px, y, pw, 2);
      x.restore(); y += len;
    }
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ map: floorArt, color: '#ffb08c', roughness: .42 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // Cyan walls. The picture adds the light strip's wash from above and soft dark corners
  const shade = tex(512, 256, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#0000'); v.addColorStop(.6, '#00141c26'); v.addColorStop(1, '#00141c80'); x.fillStyle = v; x.fillRect(0, 0, w, h);
    for (const [a, b] of [[0, 46], [w, w - 46]]) { const c = x.createLinearGradient(a, 0, b, 0); c.addColorStop(0, '#00141c70'); c.addColorStop(1, '#00141c00'); x.fillStyle = c; x.fillRect(0, 0, w, h); }
  });
  const wash = tex(8, 256, (x, w, h) => { const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#fff'); v.addColorStop(.16, '#8a8a8a'); v.addColorStop(.45, '#2c2c2c'); v.addColorStop(1, '#0c0c0c'); x.fillStyle = v; x.fillRect(0, 0, w, h); });
  const paint = matte({ color: '#1cc2e2', map: shade, emissive: '#00b8dc', emissiveMap: wash, emissiveIntensity: .3 });
  for (const [w, x, z, turn] of [[W, 0, -L / 2, 0], [W, 0, L / 2, Math.PI], [L, -W / 2, 0, Math.PI / 2], [L, W / 2, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), paint); m.position.set(x, H / 2, z); m.rotation.y = turn; m.receiveShadow = true; scene.add(m);
  }
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W, L), matte({ color: '#54c8de', emissive: '#0a8aa6', emissiveIntensity: .14 }));
  top.rotation.x = Math.PI / 2; top.position.y = H; scene.add(top);

  // Moulding: hundreds of thin strips, drawn as one object
  const strips = [], block = (x, y, z, w, h, d) => strips.push([x, y, z, w, h, d]);
  // On a wall: u runs along it, d is how far it sticks out
  const strip = (side, u, y, w, h, d, out = 0) => {
    const k = out + d / 2;
    if (side < 2) block(u, y, side ? L / 2 - k : -L / 2 + k, w, h, d); else block(side === 2 ? -W / 2 + k : W / 2 - k, y, u, d, h, w);
  };
  const frame = (side, u0, u1, y0, y1) => {
    for (const [inset, t, d] of [[0, .035, .032], [.035, .022, .016]]) {
      const a = u0 + inset, b = u1 - inset, lo = y0 + inset, hi = y1 - inset;
      for (const y of [lo + t / 2, hi - t / 2]) strip(side, (a + b) / 2, y, b - a, t, d);
      for (const u of [a + t / 2, b - t / 2]) strip(side, u, (lo + hi) / 2, t, hi - lo - 2 * t, d);
    }
  };
  const glowMat = new THREE.MeshBasicMaterial({ color: '#8df4ff' });
  for (let side = 0; side < 4; side++) {
    const len = side < 2 ? W : L;
    for (const [y, h, d] of [[.1, .2, .03], [.215, .03, .042], [.015, .03, .05]]) strip(side, 0, y, len, h, d);                 // baseboard
    for (const [y, h, d] of [[H - .4, .035, .035], [H - .33, .05, .06], [H - .285, .04, .12], [H - .25, .03, .16]]) strip(side, 0, y, len, h, d);   // crown
    if (side < 1) frame(side, -W / 2 + .3, W / 2 - .3, .42, H - .5);                                                            // the big far panel
    else {
      const n = side < 2 ? 3 : 4, gap = .24, pw = (len - .3 * 2 - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) { const u = -len / 2 + .3 + i * (pw + gap); frame(side, u, u + pw, .38, .98); frame(side, u, u + pw, 1.16, H - .5); }
    }
    // The light strip lies on top of the crown and shines up
    const k = .1, bar = side < 2 ? new THREE.BoxGeometry(len - .2, .03, .05) : new THREE.BoxGeometry(.05, .03, len - .2);
    const m = new THREE.Mesh(bar, glowMat); m.position.set(side < 2 ? 0 : side === 2 ? -W / 2 + k : W / 2 - k, H - .215, side > 1 ? 0 : side ? L / 2 - k : -L / 2 + k); scene.add(m);
  }
  const mould = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), matte({ color: '#58dbf0', emissive: '#008fae', emissiveIntensity: .1 }), strips.length);
  const mx = new THREE.Matrix4(); strips.forEach(([x, y, z, w, h, d], i) => mould.setMatrixAt(i, mx.makeScale(w, h, d).setPosition(x, y, z)));
  mould.receiveShadow = true; mould.frustumCulled = false; scene.add(mould);

  // Cyan light, soft and low: most of it comes from the lamps, the fire and the strings of bulbs
  scene.add(new THREE.HemisphereLight('#c9f6ff', '#5b7f86', .62));
  const lamp = (x, y, z, power, color = '#6ae6ff') => { const p = new THREE.PointLight(color, power, 0, 1.7); p.position.set(x, y, z); scene.add(p); return p; };
  const key = new THREE.SpotLight('#d2f7ff', 34, 0, 1.05, 1, 1.7); key.position.set(0, H - .75, -1.58); key.target.position.set(0, 0, -1.6);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = .15; key.shadow.bias = -.0005; key.shadow.normalBias = .02; key.shadow.radius = 7; scene.add(key, key.target);
  lamp(0, 2.1, 1.6, 4.5);

  // The couch
  const couch = new THREE.Group(); couch.position.set(0, 0, COUCH.z); scene.add(couch);
  const soft = (w, h, d, r, mat, x, y, z, parent = couch) => {          // a box with round edges
    const q = r * .6, a = w / 2 - q, b = h / 2 - q, c = r - q || .01, s = new THREE.Shape();
    s.moveTo(-a + c, -b); s.lineTo(a - c, -b); s.quadraticCurveTo(a, -b, a, -b + c); s.lineTo(a, b - c); s.quadraticCurveTo(a, b, a - c, b);
    s.lineTo(-a + c, b); s.quadraticCurveTo(-a, b, -a, b - c); s.lineTo(-a, -b + c); s.quadraticCurveTo(-a, -b, -a + c, -b);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * q, bevelSize: q, bevelThickness: q, bevelSegments: 5, curveSegments: 6 }); g.translate(0, 0, -d / 2 + q);
    return add(g, mat, x, y, z, parent);
  };
  const weave = tex(128, 128, (x, w, h) => { const p = x.createImageData(w, h); for (let i = 0; i < p.data.length; i += 4) { const v = 120 + Math.random() * 110; p.data.set([v, v, v, 255], i); } x.putImageData(p, 0, 0); }, false);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(5, 5);
  const cloth = new THREE.MeshStandardMaterial({ color: '#1b4264', roughness: .85, bumpMap: weave, bumpScale: .5 });
  const pillow = new THREE.MeshStandardMaterial({ color: '#d9f4f7', roughness: .9, bumpMap: weave, bumpScale: .5 });
  const { w: cw, d: cd } = COUCH, arm = .24, seat = (cw - 2 * arm) / 3;
  soft(cw - .06, .2, cd - .06, .03, cloth, 0, .23, 0);                                                    // base
  soft(cw - .1, .66, .22, .07, cloth, 0, .55, -cd / 2 + .13);                                              // back
  for (const s of [-1, 1]) soft(arm, .5, cd - .02, .08, cloth, s * (cw / 2 - arm / 2), .4, 0);             // arms
  for (const i of [-1, 0, 1]) {
    soft(seat - .012, .18, .76, .06, cloth, i * seat, .41, .1);
    soft(seat - .02, .46, .19, .08, cloth, i * seat, .7, -.22).rotation.x = -.16;
  }
  for (const s of [-1, 1]) { const p = soft(.42, .4, .15, .07, pillow, s * (cw / 2 - arm - .24), .68, .0); p.rotation.set(-.3, -s * .3, s * .1); }
  const wood = new THREE.MeshStandardMaterial({ color: '#4a2f1c', roughness: .5 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(new THREE.CylinderGeometry(.028, .018, .14, 12), wood, x * (cw / 2 - .14), .07, z * (cd / 2 - .13), couch);

  /* ----- the cozy things ----- */
  const cloth2 = color => new THREE.MeshStandardMaterial({ color, roughness: .95, bumpMap: weave, bumpScale: .6 });
  const walnut = new THREE.MeshStandardMaterial({ color: '#b04c26', roughness: .55 }), dark = matte({ color: '#1a1a1c' }), brass = new THREE.MeshStandardMaterial({ color: '#ffa05c', roughness: .35, metalness: .5 });
  const rust = cloth2('#d9633c'), cream = cloth2('#ffe6cf'), honey = cloth2('#ff9238');
  const box = (w, h, d, mat, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const tube = (r0, r1, h, mat, x, y, z, parent, open) => add(new THREE.CylinderGeometry(r0, r1, h, 28, 1, !!open), mat, x, y, z, parent);
  const group = (x, y, z, turn = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = turn; scene.add(g); return g; };
  const pick = a => a[Math.random() * a.length | 0];

  // Wood beams make the ceiling feel lower and warmer
  for (const z of [-2.75, -.9, .95, 2.8]) box(W, .15, .17, walnut, 0, H - .075, z);

  // A thick rug, with fringes
  const rug = tex(1024, 768, (x, w, h) => {
    x.fillStyle = '#c9512f'; x.fillRect(0, 0, w, h);
    for (const [i, c] of [[34, '#ffe3c4'], [48, '#7f2c22'], [100, '#ffd9b0'], [110, '#d96a3f']]) { x.fillStyle = c; x.fillRect(i, i, w - 2 * i, h - 2 * i); }
    const gem = (cx, cy, r, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.fill(); };
    for (let i = 74; i < w; i += 48.7) for (const y of [74, h - 74]) gem(i, y, 15, '#f2b46c');
    for (let i = 122; i < h - 90; i += 47.6) for (const q of [74, w - 74]) gem(q, i, 15, '#f2b46c');
    for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) { const cx = w / 2 + (a - 2) * 158, cy = h / 2 + (b - 1) * 172; gem(cx, cy, 74, '#7f2c22'); gem(cx, cy, 58, '#ffe3c4'); gem(cx, cy, 38, '#1c8fa8'); gem(cx, cy, 16, '#ffe3c4'); }
    for (let i = 0; i < 26000; i++) { x.fillStyle = Math.random() < .5 ? '#0000000f' : '#ffffff12'; x.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  });
  box(3.7, .022, 2.7, matte({ map: rug }), 0, .011, -1.45);
  const fringe = new THREE.InstancedMesh(new THREE.BoxGeometry(.075, .008, .012), matte({ color: '#ffe6cf' }), 180);
  for (let i = 0; i < 180; i++) fringe.setMatrixAt(i, mx.makeTranslation((i % 2 ? 1 : -1) * 1.885, .008, -1.45 - 1.33 + (i >> 1) * .0299)); scene.add(fringe);

  // Couch extras: a blanket over the arm and warm pillows
  const bx = cw / 2 - arm / 2;
  const bl = arm / 2 + .02, wrap = new THREE.Shape(); wrap.moveTo(-bl, .5); wrap.lineTo(-bl, .59); wrap.quadraticCurveTo(-bl, .675, -bl + .085, .675); wrap.lineTo(bl - .085, .675); wrap.quadraticCurveTo(bl, .675, bl, .59); wrap.lineTo(bl, .27);
  wrap.lineTo(bl - .02, .27); wrap.lineTo(bl - .02, .59); wrap.quadraticCurveTo(bl - .02, .655, bl - .085, .655); wrap.lineTo(-bl + .085, .655); wrap.quadraticCurveTo(-bl + .02, .655, -bl + .02, .59); wrap.lineTo(-bl + .02, .5);
  add(new THREE.ExtrudeGeometry(wrap, { depth: .46, bevelEnabled: false }), honey, bx, 0, -.12, couch);
  soft(.38, .36, .14, .06, rust, -.62, .67, .07).rotation.set(-.32, .15, -.12);
  soft(.38, .36, .14, .06, honey, .6, .67, .07).rotation.set(-.32, -.1, .1);

  // Armchair, turned to the fire
  const chair = group(2.05, 0, -1.28, -Math.PI / 2 - .25);
  soft(.86, .22, .8, .05, rust, 0, .26, 0, chair); soft(.56, .17, .62, .06, rust, 0, .44, .08, chair);
  soft(.8, .72, .2, .09, rust, 0, .68, -.32, chair).rotation.x = -.14;
  for (const k of [-1, 1]) soft(.17, .42, .78, .07, rust, k * .36, .46, .02, chair);
  for (const x of [-.34, .34]) for (const z of [-.3, .3]) tube(.024, .016, .16, wood, x, .08, z, chair);
  soft(.36, .32, .13, .055, cream, 0, .68, -.11, chair).rotation.x = -.3;

  // Coffee table with mugs, books and a candle
  soft(1.2, .06, .56, .025, walnut, 0, .4, -1.58, scene); box(1, .025, .42, walnut, 0, .17, -1.58);
  for (const x of [-.5, .5]) for (const z of [-.2, .2]) tube(.026, .018, .38, walnut, x, .19, -1.58 + z);
  const mug = (x, z, c) => { const m = matte({ color: c }); tube(.04, .036, .09, m, x, .475, z); const h = add(new THREE.TorusGeometry(.026, .007, 8, 16), m, x + .046, .475, z); h.rotation.y = .3; const tea = new THREE.Mesh(new THREE.CircleGeometry(.034, 20), matte({ color: '#6b3218' })); tea.rotation.x = -Math.PI / 2; tea.position.set(x, .521, z); scene.add(tea); };
  mug(-.34, -1.7, '#ffe6cf'); mug(.36, -1.45, '#ea7a4c');
  [['#1c8fa8', .3, .1], ['#ffd9b0', .27, -.12], ['#c9512f', .24, .22]].forEach(([c, w, t], i) => { box(w, .03, w * .72, matte({ color: c }), -.02, .446 + i * .031, -1.6).rotation.y = t; });
  const glass = new THREE.MeshBasicMaterial({ color: '#6ff0ff' });
  tube(.035, .035, .07, cream, .2, .465, -1.72); const wick = add(new THREE.SphereGeometry(.012, 10, 8), glass, .2, .525, -1.72); wick.scale.y = 2; wick.castShadow = false;

  // Lamps with glowing cyan shades
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#3fc4dc', emissive: '#12c4e6', emissiveIntensity: .75, side: THREE.DoubleSide });
  const shadeOn = (r0, r1, h, x, y, z) => { tube(r0, r1, h, shadeMat, x, y, z, scene, true).castShadow = false; add(new THREE.SphereGeometry(.045, 14, 10), glass, x, y, z).castShadow = false; };
  tube(.15, .17, .03, brass, -1.78, .015, -3.22); tube(.012, .012, 1.5, brass, -1.78, .76, -3.22); shadeOn(.13, .24, .3, -1.78, 1.6, -3.22); lamp(-1.78, 1.5, -2.95, 3.4);
  tube(.24, .24, .03, walnut, 1.74, .53, -3.2); tube(.02, .02, .5, walnut, 1.74, .27, -3.2); tube(.15, .17, .025, walnut, 1.74, .013, -3.2);
  add(new THREE.SphereGeometry(.085, 20, 14), matte({ color: '#ffe6cf' }), 1.74, .625, -3.2); tube(.01, .01, .12, brass, 1.74, .74, -3.2); shadeOn(.1, .18, .22, 1.74, .86, -3.2); lamp(1.74, 1, -2.95, 2.6);
  tube(.008, .008, .5, dark, 0, H - .25, -1.58); shadeOn(.07, .25, .2, 0, H - .58, -1.58);

  // Fireplace with cyan flames
  const fp = group(-W / 2, 0, -1.2, Math.PI / 2);        // its front faces the room
  const brick = tex(512, 512, (x, w, h) => { x.fillStyle = '#7c3f2c'; x.fillRect(0, 0, w, h); for (let j = 0; j < 12; j++) for (let i = -1; i < 6; i++) { x.fillStyle = pick(['#b8573a', '#a84c32', '#c66847', '#9b4630']); x.fillRect(i * 92 + (j % 2) * 46 + 3, j * 42.7 + 3, 86, 37); } });
  const bricks = matte({ color: '#ffc2ac', map: brick });
  for (const k of [-1, 1]) box(.44, 1.06, .42, bricks, k * .7, .53, .21, fp);
  box(.96, .3, .42, bricks, 0, .91, .21, fp); box(.96, .76, .03, dark, 0, .38, .02, fp); box(1.9, .05, .6, bricks, 0, .025, .3, fp);
  soft(2, .09, .52, .03, walnut, 0, 1.1, .25, fp);
  box(1.5, H - 1.14, .26, matte({ color: '#1cb0cc', emissive: '#00b8dc', emissiveIntensity: .06 }), 0, (H + 1.14) / 2, .13, fp);
  for (const [x, y, z, t] of [[-.08, .13, .2, .2], [.1, .13, .28, -.25], [0, .23, .24, .5]]) { const l = tube(.05, .055, .56, walnut, x, y, z, fp); l.rotation.set(0, t, Math.PI / 2); }
  const flameShape = new THREE.Shape(); flameShape.moveTo(0, 0); flameShape.bezierCurveTo(.13, 0, .13, .13, .06, .22); flameShape.bezierCurveTo(.03, .27, .02, .3, 0, .38); flameShape.bezierCurveTo(-.02, .28, -.13, .2, -.11, .1); flameShape.bezierCurveTo(-.1, .03, -.05, 0, 0, 0);
  const flameGeo = new THREE.ShapeGeometry(flameShape, 10), flames = [];
  for (const [color, scale, z] of [['#0793b8', 1.25, .2], ['#2fd6f0', .95, .25], ['#c8fbff', .55, .3]]) for (const x of [-.2, 0, .19]) {
    const m = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color })); m.position.set(x, .16, z); m.userData = { s: scale * (x ? .8 : 1.1), p: x * 17 + z * 40 }; m.scale.setScalar(m.userData.s); fp.add(m); flames.push(m);
  }
  const fire = lamp(-W / 2 + .75, .5, -1.2, 3.2, '#4fe3ff');
  // On the mantel: a clock, candles and a trailing plant
  const face = tex(256, 256, (x, w) => { x.fillStyle = '#fff1dd'; x.fillRect(0, 0, w, w); x.translate(128, 128); x.strokeStyle = '#3a1d10'; x.lineCap = 'round'; for (let i = 0; i < 12; i++) { x.lineWidth = 6; x.beginPath(); x.moveTo(0, -104); x.lineTo(0, -90); x.stroke(); x.rotate(Math.PI / 6); } x.lineWidth = 11; for (const [a, l] of [[.35, 56], [5.2, 82]]) { x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.sin(a) * l, -Math.cos(a) * l); x.stroke(); } });
  const clock = tube(.17, .17, .05, brass, 0, 1.33, .36, fp); clock.rotation.x = Math.PI / 2; const dial = new THREE.Mesh(new THREE.CircleGeometry(.15, 32), matte({ map: face })); dial.position.set(0, 1.33, .387); fp.add(dial);
  for (const [x, h] of [[.5, .2], [.62, .13], [.73, .17]]) { tube(.03, .03, h, cream, x, 1.145 + h / 2, .34, fp); const w = add(new THREE.SphereGeometry(.012, 10, 8), glass, x, 1.17 + h, .34, fp); w.scale.y = 2; w.castShadow = false; }

  // Plants
  const leafShape = new THREE.Shape(); leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(.1, .22, 0, .5); leafShape.quadraticCurveTo(-.1, .22, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 8), at = leafGeo.attributes.position; for (let i = 0; i < at.count; i++) at.setZ(i, -.7 * at.getY(i) ** 2 + Math.abs(at.getX(i)) * .4); leafGeo.computeVertexNormals();
  const greens = ['#4fa04a', '#6dbb52', '#3a8748'].map(color => matte({ color, side: THREE.DoubleSide }));
  const plant = (x, y, z, size, n, pot, parent = scene) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(size); parent.add(g);
    tube(.19, .14, .32, matte({ color: pot }), 0, .16, 0, g); tube(.175, .175, .01, dark, 0, .32, 0, g);
    for (let i = 0; i < n; i++) { const q = i / n, l = add(leafGeo, greens[i % 3], 0, .3 + q * .5, 0, g); l.rotation.order = 'YXZ'; l.rotation.set(-1.05 + q * .95, i * 2.4, 0); l.scale.setScalar(1.15 - q * .3); if (i % 2) tube(.006, .008, q * .5 + .02, greens[2], 0, .3 + q * .25, 0, g); }
  };
  plant(2.67, 0, -3.22, 1.15, 17, '#e2734a'); plant(-2.67, 0, 3.17, 1.2, 17, '#ffe0bd'); plant(-.6, 1.145, .3, .42, 11, '#ffe0bd', fp);

  // Bookshelf
  const shelf = group(W / 2, 0, 1.3, -Math.PI / 2), covers = ['#e07148', '#ffd9a8', '#1f8ea6', '#8f3a2c', '#f2a94f', '#2b5f86', '#f6ede0', '#5b8f4d'].map(color => matte({ color }));
  for (const k of [-1, 1]) box(.05, 2.05, .34, walnut, k * .975, 1.025, .17, shelf);
  box(1.95, 2.05, .02, walnut, 0, 1.025, .02, shelf);
  for (let i = 0; i < 6; i++) box(1.95, .035, .34, walnut, 0, .06 + i * .394, .17, shelf);
  for (let i = 0; i < 5; i++) {
    const y = .078 + i * .394, stop = i === 1 || i === 3 ? .25 : .9;
    for (let x = -.93; x < stop;) { const w = .025 + Math.random() * .035, h = .2 + Math.random() * .12; const b = box(w, h, .2 + Math.random() * .04, pick(covers), x + w / 2, y + h / 2, .17, shelf); if (x + w > stop) { b.rotation.z = .16; b.position.x += .03; } x += w + .003; }
  }
  plant(.6, .47, .19, .42, 9, '#e2734a', shelf);
  add(new THREE.SphereGeometry(.1, 20, 14), glass, .6, 1.36, .19, shelf).castShadow = false; tube(.05, .06, .03, brass, .6, 1.27, .19, shelf);   // a round night light
  lamp(W / 2 - .55, 1.4, 1.9, 1.3);

  // Record player on a low cabinet
  const cab = group(-W / 2, 0, 1.65, Math.PI / 2);
  soft(1.5, .5, .42, .03, walnut, 0, .42, .23, cab); for (const x of [-.65, .65]) for (const z of [.08, .36]) tube(.022, .015, .18, walnut, x, .09, z, cab);
  for (const x of [-.37, .37]) { box(.7, .4, .012, matte({ color: '#c85f34' }), x, .42, .442, cab); add(new THREE.SphereGeometry(.016, 12, 8), brass, x * .2, .42, .458, cab); }
  box(.46, .08, .35, cream, -.35, .71, .23, cab); const disk = tube(.145, .145, .01, dark, -.38, .757, .23, cab), label = tube(.045, .045, .012, matte({ map: rug }), 0, .001, 0, disk);
  label.castShadow = false; const needle = box(.012, .012, .2, brass, -.19, .775, .2, cab); needle.rotation.y = -.5;
  shadeOn(.09, .15, .2, -W / 2 + .23, .97, 1.25); tube(.05, .07, .19, matte({ color: '#ffe6cf' }), .4, .765, .23, cab); lamp(-W / 2 + .5, 1.15, 1.25, 1.8);

  // Pictures over the couch and on the other walls
  const art = (side, u, y, w, h, draw) => {
    const g = side < 2 ? group(u, y, side ? L / 2 : -L / 2, side ? Math.PI : 0) : group(side === 2 ? -W / 2 : W / 2, y, u, side === 2 ? Math.PI / 2 : -Math.PI / 2);
    box(w + .07, h + .07, .035, walnut, 0, 0, .02, g); const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matte({ color: '#ffb79c', map: tex(512, Math.round(512 * h / w), draw) })); c.position.z = .039; g.add(c);
  };
  const hills = (sky, sun, rows) => (x, w, h) => { x.fillStyle = sky; x.fillRect(0, 0, w, h); x.fillStyle = sun; x.beginPath(); x.arc(w * .64, h * .36, w * .17, 0, 7); x.fill(); rows.forEach((c, i) => { const y = h * (.52 + i * .15); x.fillStyle = c; x.beginPath(); x.moveTo(0, h); x.lineTo(0, y); x.bezierCurveTo(w * .3, y - h * (.16 - i * .1), w * .6, y + h * (.14 - i * .08), w, y - h * .05 * (i - 1)); x.lineTo(w, h); x.fill(); }); };
  const fern = (x, w, h) => { x.fillStyle = '#ffeeda'; x.fillRect(0, 0, w, h); x.strokeStyle = x.fillStyle = '#3f8a52'; x.lineWidth = 7; x.beginPath(); x.moveTo(w / 2, h * .9); x.lineTo(w / 2, h * .14); x.stroke(); for (let i = 0; i < 7; i++) for (const k of [-1, 1]) { x.beginPath(); x.ellipse(w / 2 + k * w * .15, h * (.24 + i * .085), w * .17 * (.55 + i * .09), h * .024, -k * .55, 0, 7); x.fill(); } };
  const cat = (x, w, h) => { x.fillStyle = '#f0a04b'; x.fillRect(0, 0, w, h); x.fillStyle = '#33201c'; x.beginPath(); x.ellipse(w * .5, h * .74, w * .25, h * .24, 0, 0, 7); x.fill(); x.beginPath(); x.arc(w * .5, h * .42, w * .17, 0, 7); x.fill(); for (const k of [-1, 1]) { x.beginPath(); x.moveTo(w * (.5 + k * .165), h * .4); x.lineTo(w * (.5 + k * .15), h * .22); x.lineTo(w * (.5 + k * .03), h * .32); x.fill(); } x.fillStyle = '#7cecff'; for (const k of [-1, 1]) { x.beginPath(); x.ellipse(w * (.5 + k * .07), h * .41, w * .028, w * .038, 0, 0, 7); x.fill(); } };
  art(0, 0, 1.66, .95, .68, hills('#ffd3a1', '#fff3df', ['#e2734a', '#a63f2e', '#1d6f86']));
  art(0, -.95, 1.66, .5, .68, fern); art(0, .95, 1.66, .5, .68, cat);
  art(1, 0, 1.68, 1.3, .8, hills('#1d5f7c', '#ffe9c9', ['#2b8ba3', '#d9683f', '#7f2c22']));
  art(2, 1.85, 1.72, .5, .62, hills('#f6b36a', '#d9512f', ['#8f3a2c', '#5b2a28', '#2c5f78']));

  // Strings of cyan bulbs along the walls
  const bulbs = [], wire = matte({ color: '#1d3a40' });
  const string = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) {
    const pts = []; for (let k = 0; k <= 14; k++) { const q = (i + k / 14) / n, u = k / 14; pts.push(new THREE.Vector3(x0 + (x1 - x0) * q, H - .36 - .62 * u * (1 - u), z0 + (z1 - z0) * q)); }
    const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, .004, 5), wire); scene.add(line); for (let k = 1; k < 14; k += 2) bulbs.push(pts[k]);
  } };
  const e = .16; string(-W / 2 + e, -L / 2 + e, W / 2 - e, -L / 2 + e, 4); string(W / 2 - e, -L / 2 + e, W / 2 - e, L / 2 - e, 5); string(W / 2 - e, L / 2 - e, -W / 2 + e, L / 2 - e, 4); string(-W / 2 + e, L / 2 - e, -W / 2 + e, -.1, 2);
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.021, 10, 8), glass, bulbs.length); bulbs.forEach((v, i) => lights.setMatrixAt(i, mx.makeTranslation(v.x, v.y - .02, v.z))); lights.frustumCulled = false; scene.add(lights);

  // The fire flickers and the record turns
  const live = t => {
    for (const f of flames) { const { s, p } = f.userData; f.scale.set(s * (1 + .1 * Math.sin(t * 7 + p)), s * (1 + .2 * Math.sin(t * 9 + p * 2) + .1 * Math.sin(t * 17 + p)), 1); f.rotation.z = .09 * Math.sin(t * 5 + p); }
    fire.intensity = 3.2 + .35 * Math.sin(t * 9) + .25 * Math.sin(t * 15.7); label.rotation.y = disk.rotation.y = t * 1.7;
  };

  const size = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix();
    if (!playing) renderer.render(scene, camera);
  };
  addEventListener('resize', size); size();
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;   // nothing moves, so draw shadows once
  return { renderer, scene, camera, live };
}

/* ---------- walking and looking ---------- */
const blocked = (x, z) => Math.abs(x) > W / 2 - BODY || Math.abs(z) > L / 2 - BODY ||
  SOLID.some(([a, b, c, d]) => x > a - BODY && x < b + BODY && z > c - BODY && z < d + BODY);
const turn = (dx, dy, k) => { me.yaw -= dx * k; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - dy * k)); };
function walk(dt) {
  const on = (...c) => c.some(k => keys.has(k)) ? 1 : 0;
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - stick.y, s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + stick.x;
  const n = Math.max(1, Math.hypot(f, s)); f /= n; s /= n;
  const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), e = 1 - Math.exp(-12 * dt);
  vel.x += ((-sin * f + cos * s) * SPEED - vel.x) * e;
  vel.z += ((-cos * f - sin * s) * SPEED - vel.z) * e;
  // Each axis on its own, so you slide along walls and the couch
  if (!blocked(me.x + vel.x * dt, me.z)) me.x += vel.x * dt; else vel.x = 0;
  if (!blocked(me.x, me.z + vel.z * dt)) me.z += vel.z * dt; else vel.z = 0;
  const v = Math.hypot(vel.x, vel.z); bob += v * dt * 5;
  world.camera.position.set(me.x, EYE + (calm ? 0 : Math.sin(bob) * .018 * v / SPEED), me.z);
  world.camera.rotation.set(me.pitch, me.yaw, 0);
}
function frame(now) {
  if (!playing) return;
  walk(Math.min(.05, Math.max(0, now - last) / 1000)); last = now;
  if (!calm) world.live(now / 1000);
  world.renderer.render(world.scene, world.camera);
  requestAnimationFrame(frame);
}
function letGo() { keys.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); look.id = null; $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; }

const lock = () => { try { world.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
function controls(cv) {
  cv.addEventListener('pointerdown', e => {
    cv.focus({ preventScroll: true });
    if (e.pointerType === 'mouse' && !document.pointerLockElement) lock();
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && stick.id === null) {
      Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY });
      $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
    } else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch {}
  });
  cv.addEventListener('pointermove', e => {
    if (document.pointerLockElement) return;
    if (e.pointerId === stick.id) {
      const x = (e.clientX - stick.ox) / 55, y = (e.clientY - stick.oy) / 55, n = Math.max(1, Math.hypot(x, y));
      stick.x = x / n; stick.y = y / n;
      $('stick').firstElementChild.style.transform = `translate(${stick.x * 40}px,${stick.y * 40}px)`;
    } else if (e.pointerId === look.id) { turn(e.clientX - look.x, e.clientY - look.y, .005); look.x = e.clientX; look.y = e.clientY; }
  });
  const up = e => {
    if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; }
    if (e.pointerId === look.id) look.id = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  document.addEventListener('mousemove', e => { if (playing && document.pointerLockElement === cv) turn(e.movementX, e.movementY, .0022); });
  addEventListener('keydown', e => { if (playing && MOVE.includes(e.code) && !e.ctrlKey && !e.metaKey) { keys.add(e.code); e.preventDefault(); } });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', letGo);
  matchMedia('(orientation: portrait)').addEventListener('change', letGo);
}

/* ---------- menu ---------- */
function hint(text, ms) { $('tip').textContent = text; $('tip').classList.remove('off'); clearTimeout(tipTimer); tipTimer = setTimeout(() => $('tip').classList.add('off'), ms); }
let starting = false;
async function start() {
  if (playing || starting) return;
  starting = true;
  try {
    if (!window.THREE) { $('msg').textContent = 'Loading…'; await loadEngine(); }
    if (!world) { world = build(); controls(world.renderer.domElement); }
  } catch (err) {
    console.error(err);
    $('msg').textContent = window.THREE ? "This browser couldn't start 3D graphics." : "The 3D engine didn't load. Check your connection and press Play again.";
    return;
  } finally { starting = false; }
  $('msg').textContent = ''; playing = true; last = performance.now(); document.body.classList.add('playing');
  setTimeout(() => { if (playing) rain.stop(); }, 1000);   // once the menu has faded out
  world.renderer.domElement.focus({ preventScroll: true });
  if (!touch) lock();
  hint(touch ? 'Drag on the left to walk, on the right to look' : 'WASD to walk, mouse to look, Esc to free the mouse', 3500);
  requestAnimationFrame(frame);
}
$('play').addEventListener('click', start);
$('back').addEventListener('click', () => {
  playing = false; letGo(); document.exitPointerLock?.(); document.body.classList.remove('playing'); rain.start(); $('play').focus();
});
}
