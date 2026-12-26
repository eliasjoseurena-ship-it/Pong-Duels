/* After Hours: the lobby. Walking, looking and the thumb stick work the same as in Pong Duels. Units are meters. */
{
const $ = id => document.getElementById(id);
const W = 6.4, L = 8.4, H = 3.5;                       // the room
const EYE = 1.6, SPEED = 2.6, BODY = .28;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const COUCH = { w: 2.7, d: 1.02, z: -L / 2 + .6 };     // on the far wall, facing you as you come in
const SOLID = [[-COUCH.w / 2, COUCH.w / 2, COUCH.z - COUCH.d / 2, COUCH.z + COUCH.d / 2]];   // x from, to, z from, to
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
  const paint = matte({ color: '#1cc2e2', map: shade, emissive: '#00b8dc', emissiveMap: wash, emissiveIntensity: .55 });
  for (const [w, x, z, turn] of [[W, 0, -L / 2, 0], [W, 0, L / 2, Math.PI], [L, -W / 2, 0, Math.PI / 2], [L, W / 2, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), paint); m.position.set(x, H / 2, z); m.rotation.y = turn; m.receiveShadow = true; scene.add(m);
  }
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W, L), matte({ color: '#54c8de', emissive: '#0a8aa6', emissiveIntensity: .3 }));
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
    if (side < 1) frame(side, -W / 2 + .3, W / 2 - .3, .42, H - .58);                                                            // the big far panel
    else {
      const n = side < 2 ? 3 : 4, gap = .24, pw = (len - .3 * 2 - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) { const u = -len / 2 + .3 + i * (pw + gap); frame(side, u, u + pw, .38, .98); frame(side, u, u + pw, 1.16, H - .58); }
    }
    // The light strip lies on top of the crown and shines up
    const k = .1, bar = side < 2 ? new THREE.BoxGeometry(len - .2, .03, .05) : new THREE.BoxGeometry(.05, .03, len - .2);
    const m = new THREE.Mesh(bar, glowMat); m.position.set(side < 2 ? 0 : side === 2 ? -W / 2 + k : W / 2 - k, H - .215, side > 1 ? 0 : side ? L / 2 - k : -L / 2 + k); scene.add(m);
  }
  // Ceiling beams, like shallow panels
  for (const x of [-W / 6, W / 6]) block(x, H - .02, 0, .12, .04, L);
  for (const z of [-L / 6, L / 6]) block(0, H - .02, z, W, .04, .12);
  const mould = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), matte({ color: '#58dbf0', emissive: '#008fae', emissiveIntensity: .22 }), strips.length);
  const mx = new THREE.Matrix4(); strips.forEach(([x, y, z, w, h, d], i) => mould.setMatrixAt(i, mx.makeScale(w, h, d).setPosition(x, y, z)));
  mould.receiveShadow = true; mould.frustumCulled = false; scene.add(mould);

  // Cyan light: from the strip all around, and from round lights in the ceiling
  scene.add(new THREE.HemisphereLight('#9defff', '#2b6f86', .75));
  for (const z of [-L / 4, L / 4]) { const p = new THREE.PointLight('#44e6ff', 9, 0, 1.6); p.position.set(0, H - .6, z); scene.add(p); }
  const ring = new THREE.TorusGeometry(.085, .014, 8, 28), disc = new THREE.CircleGeometry(.08, 24), rim = matte({ color: '#d5f7ff' });
  for (const x of [-W / 3, 0, W / 3]) for (const z of [-L / 3, 0, L / 3]) {
    for (const [geo, mat] of [[ring, rim], [disc, glowMat]]) { const m = new THREE.Mesh(geo, mat); m.rotation.x = Math.PI / 2; m.position.set(x, H - .006, z); scene.add(m); }
  }
  for (const [x, z, aim, shadow] of [[0, -L / 3 + .5, -L / 3 - .5, true], [-W / 3, 0, 0], [W / 3, 0, 0], [0, L / 3, L / 3]]) {
    const s = new THREE.SpotLight('#a5f1ff', shadow ? 42 : 26, 0, .72, .85, 1.8); s.position.set(x, H - .03, z); s.target.position.set(x, 0, aim);
    if (shadow) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = .2; s.shadow.bias = -.0005; s.shadow.normalBias = .02; s.shadow.radius = 5; }
    scene.add(s, s.target);
  }

  // The couch
  const couch = new THREE.Group(); couch.position.set(0, 0, COUCH.z); scene.add(couch);
  const soft = (w, h, d, r, mat, x, y, z) => {          // a box with round edges
    const q = r * .6, a = w / 2 - q, b = h / 2 - q, c = r - q || .01, s = new THREE.Shape();
    s.moveTo(-a + c, -b); s.lineTo(a - c, -b); s.quadraticCurveTo(a, -b, a, -b + c); s.lineTo(a, b - c); s.quadraticCurveTo(a, b, a - c, b);
    s.lineTo(-a + c, b); s.quadraticCurveTo(-a, b, -a, b - c); s.lineTo(-a, -b + c); s.quadraticCurveTo(-a, -b, -a + c, -b);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * q, bevelSize: q, bevelThickness: q, bevelSegments: 5, curveSegments: 6 }); g.translate(0, 0, -d / 2 + q);
    return add(g, mat, x, y, z, couch);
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

  const size = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix();
    if (!playing) renderer.render(scene, camera);
  };
  addEventListener('resize', size); size();
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;   // nothing moves, so draw shadows once
  return { renderer, scene, camera };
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
