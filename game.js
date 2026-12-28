{
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;

// Room size in metres. The far (TV) wall is at -Z, the player starts near +Z.
const W = ROOM.w, L = ROOM.l, H = 2.6;
const ONLINE_X = 1.7;                       // the second table. The Bot table is at TABLE.x
const SOFFIT_W = 1.1, SOFFIT_H = 2.15;      // lowered ceiling along the left wall
const EYE = 1.6, SPEED = 2.6, BODY = 0.28;

// Settings from the main menu, kept on this device. look, paddle: 1 is normal speed. graphics: 0 auto, 1 sharp, 2 fast
const NORMAL = { volume: 1, voice: 1, look: 1, paddle: 1, fov: 62, graphics: 0, bob: !calm, invert: false, names: true };
const RANGES = { volume: [0, 1], voice: [0, 1], look: [.4, 2.5], paddle: [.5, 2], fov: [50, 90], graphics: [0, 2] }, SET_KEY = 'pong-duels-settings';
const set = { ...NORMAL };
try {
  const s = JSON.parse(localStorage.getItem(SET_KEY)) || {};
  for (const k in NORMAL) if (typeof s[k] === typeof NORMAL[k] && (!RANGES[k] || (s[k] >= RANGES[k][0] && s[k] <= RANGES[k][1]))) set[k] = s[k];
  if (![0, 1, 2].includes(set.graphics)) set.graphics = 0;
} catch {}

const REACH = .4, BACK = .18;                // looking down: how far your legs reach forward and how far behind your eyes your body is, so your shirt doesn't hide them
let room = 1;                               // 1: free floor ahead. Lower: up against something, so the feet pull in instead of going through it
// The stands behind the left wall, open while you're in an online room. Two rows, level with the match table. SEATS: x, floor height, z
const STANDS = { z0: TABLE.z - 1.5, z1: TABLE.z + 1.5, rows: [[-W / 2 - .5, .18], [-W / 2 - 1.32, .48]] };
const SEATS = STANDS.rows.flatMap(([x, y]) => [-1, 1].map(i => ({ x, y, z: TABLE.z + i * .75 })));
let seat = -1, settled = false;             // seat: where you're sitting, -1 when you're up. settled: the walk keys were let go since you sat down
const SPAWN = { x: 0.1, z: 4.15, yaw: 0, pitch: -0.14 };   // between the two tables
const me = { ...SPAWN };
let world = null, playing = false;
// Solid furniture as floor rectangles: [minX, maxX, minZ, maxZ]
const solids = [];
const BOARD_Z = -2.75;                      // the leaderboard, on the left wall near the corner
const RACK_Z = -2.85;                       // the clothes rack on the right wall
const COLORS = [['#d2232c', 'Red'], ['#2067c9', 'Blue'], ['#1f9d55', 'Green'], ['#f2b705', 'Yellow'], ['#f0701a', 'Orange'], ['#7b3fc4', 'Purple'], ['#ec5fa0', 'Pink'], ['#17a9ad', 'Teal'], ['#22252d', 'Black'], ['#f4efe6', 'White']];
const HAIRS = [['#231815', 'Black'], ['#4a2a17', 'Dark brown'], ['#8a5a2b', 'Brown'], ['#d9a441', 'Blond'], ['#b5432a', 'Ginger'], ['#8d8d92', 'Grey'], ['#f4efe6', 'White'], ['#ec5fa0', 'Pink'], ['#2067c9', 'Blue'], ['#1f9d55', 'Green']];
const SKINS = [['#f3cfb3', 'Skin tone 1'], ['#e0ac84', 'Skin tone 2'], ['#c98d63', 'Skin tone 3'], ['#a56a42', 'Skin tone 4'], ['#7d4c2d', 'Skin tone 5'], ['#54321f', 'Skin tone 6']];
const CUTS = ['Short', 'Long', 'Curly', 'Bald', 'Coily'], WEARS = ['Headband', 'Cap', 'None'];
// Each pick is a position in the lists above. null: not picked yet
const STYLE = { shirt: null, shorts: 8, shoes: null, hair: 0, cut: 0, hat: 9, wear: 0, skin: 2, paddle: 0 };
const SIZES = { shirt: 10, shorts: 10, shoes: 10, hair: 10, cut: 5, hat: 10, wear: 3, skin: 6, paddle: PADDLES.length };
const tidyStyle = s => Object.fromEntries(Object.keys(STYLE).map(k => [k, Number.isInteger(s?.[k]) && s[k] >= 0 && s[k] < SIZES[k] ? s[k] : STYLE[k]]));
const STYLE_KEY = 'pong-duels-style';
let style = { ...STYLE }; try { style = tidyStyle(JSON.parse(localStorage.getItem(STYLE_KEY))); } catch {}
if (!wallet.owns(style.paddle)) style.paddle = 0;
const saveStyle = () => { try { localStorage.setItem(STYLE_KEY, JSON.stringify(style)); } catch {} };

/* ---------- textures drawn in code ---------- */
function tex(w, h, draw, rx = 1, ry = 1, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(x, w, h, lo, hi, size) {
  const d = x.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = (j * w + i) * 4, v = lo + Math.random() * (hi - lo);
    d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  if (size > 1) { x.imageSmoothingEnabled = true; x.globalAlpha = .55; x.drawImage(x.canvas, 0, 0, w / size, h / size, 0, 0, w, h); x.globalAlpha = 1; }
}

/* ---------- build the basement ---------- */
function build() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;    // nothing moves, so draw shadows once
  renderer.domElement.tabIndex = -1;
  renderer.domElement.setAttribute('aria-label', '3D basement');
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, .05, 40);
  camera.rotation.order = 'YXZ';

  // Matte things (walls, carpet, cloth) use the cheaper material: with this many lights it saves a lot
  const std = ({ roughness = .9, ...o }) => roughness >= .9 && !o.metalness ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial({ roughness, ...o });
  const add = (geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, s) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, s);
  // Box with soft rounded edges, for cushions
  const soft = (w, h, d, r, mat, x, y, z) => {
    const a = w / 2 - r, b = h / 2 - r, s = new THREE.Shape(), q = Math.min(r, .06);
    s.moveTo(-a, -b - r + q); s.lineTo(a, -b - r + q);
    s.quadraticCurveTo(a + r - q, -b - r + q, a + r - q, -b); s.lineTo(a + r - q, b);
    s.quadraticCurveTo(a + r - q, b + r - q, a, b + r - q); s.lineTo(-a, b + r - q);
    s.quadraticCurveTo(-a - r + q, b + r - q, -a - r + q, b); s.lineTo(-a - r + q, -b);
    s.quadraticCurveTo(-a - r + q, -b - r + q, -a, -b - r + q);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * q, bevelSize: q, bevelThickness: q, bevelSegments: 5, curveSegments: 8 });
    g.translate(0, 0, -d / 2 + q);
    return add(g, mat, x, y, z);
  };

  // Shell: grey painted walls, white trim, grey carpet. The stair opening is walled off.
  const paintBump = tex(256, 256, (x, w, h) => speckle(x, w, h, 110, 145, 3), 5, 3, false);
  const wall = std({ color: '#bab7b2', bumpMap: paintBump, bumpScale: .25 });
  const ceil = std({ color: '#d2cfc9', bumpMap: paintBump, bumpScale: .25 });
  const trim = std({ color: '#f1eee8', roughness: .55 });
  const carpet = std({
    color: '#a59f97', roughness: 1,
    map: tex(512, 512, (x, w, h) => speckle(x, w, h, 165, 255, 2), 8, 9),
    bumpMap: tex(256, 256, (x, w, h) => speckle(x, w, h, 0, 255, 2), 14, 16, false), bumpScale: 1.4
  });
  const T = .2;
  box(W + 2 * T, T, L + 2 * T, carpet, 0, -T / 2, 0, false);
  box(W + 2 * T, T, L + 2 * T, ceil, 0, H + T / 2, 0, false);
  box(W, H, T, wall, 0, H / 2, -L / 2 - T / 2, false);
  box(W, H, T, wall, 0, H / 2, L / 2 + T / 2, false);
  // The part of the left wall next to the match table opens up to the stands
  const { z0, z1 } = STANDS, midZ = (z0 + z1) / 2, wideZ = z1 - z0, pillows = std({ color: THEMES[0].bulb }), shut = new THREE.Group(), stands = new THREE.Group(); scene.add(shut, stands); stands.visible = false;
  for (const [a, b] of [[-L / 2, z0], [z1, L / 2]]) stands.add(box(T, H, b - a, wall, -W / 2 - T / 2, H / 2, (a + b) / 2, false));
  shut.add(box(T, H, L, wall, -W / 2 - T / 2, H / 2, 0, false));
  box(T, H, L, wall, W / 2 + T / 2, H / 2, 0, false);
  box(SOFFIT_W, H - SOFFIT_H, L, ceil, -W / 2 + SOFFIT_W / 2, (H + SOFFIT_H) / 2, 0);
  const bh = .11, bt = .018;
  for (const s of [-1, 1]) {
    box(W, bh, bt, trim, 0, bh / 2, s * (L / 2 - bt / 2), false);
  }
  box(bt, bh, L, trim, W / 2 - bt / 2, bh / 2, 0, false); for (const [a, b] of [[-L / 2, z0], [z1, L / 2]]) stands.add(box(bt, bh, b - a, trim, -W / 2 + bt / 2, bh / 2, (a + b) / 2, false));
  shut.add(box(bt, bh, L, trim, -W / 2 + bt / 2, bh / 2, 0, false));
  // Outlets and the ceiling vent
  const dark = std({ color: '#4b4845' });
  const outlet = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, .36, z); g.rotation.y = ry;
    const p = new THREE.Mesh(new THREE.BoxGeometry(.075, .12, .012), trim); g.add(p);
    for (const y of [-.028, .028]) for (const k of [-.011, .011]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(.004, .016, .002), dark); m.position.set(k, y, .007); g.add(m);
    }
    scene.add(g); return g;
  };
  outlet(W / 2 - .006, -3.9, -Math.PI / 2); outlet(W / 2 - .006, -.6, -Math.PI / 2);
  outlet(-W / 2 + .006, -3.6, Math.PI / 2); shut.add(outlet(-W / 2 + .006, 1.6, Math.PI / 2));
  box(.32, .012, .16, trim, W / 2 - .55, H - .006, -2.3, false);
  for (let i = 0; i < 6; i++) box(.27, .004, .009, dark, W / 2 - .55, H - .013, -2.36 + i * .024, false);

  /* ----- yellow lights ----- */
  const YEL = '#ffb84d';
  let paintGlow; const warm = ['255,205,110', '255,170,60', '255,150,40'], glowTex = tex(128, 128, x => {
    paintGlow = c => {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); x.clearRect(0, 0, 128, 128);
      g.addColorStop(0, `rgba(${c[0]},.95)`); g.addColorStop(.25, `rgba(${c[1]},.35)`); g.addColorStop(1, `rgba(${c[2]},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    };
    paintGlow(warm);
  });
  // Every glow is collected here and drawn in one go at the end of build()
  const glows = []; let glowTone = null;      // glowTone: a color for each glow
  const glow = (x, y, z, size, o = .6) => glows.push([x, y, z, size, o]);
  const drawGlows = () => {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; g.instanceCount = glows.length;
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap(v => v.slice(0, 4))), 4));
    g.setAttribute('tone', glowTone = new THREE.InstancedBufferAttribute(new Float32Array(glows.length * 3).fill(1), 3));
    g.setAttribute('glowing', new THREE.InstancedBufferAttribute(new Float32Array(glows.map(v => v[4])), 1));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: glowTex } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      // Depth is tested a little nearer the camera, so walls and ceiling don't slice the glow
      vertexShader: `attribute vec4 spot; attribute float glowing; attribute vec3 tone; varying vec2 vUv; varying float vA; varying vec3 vT;
        void main() { vUv = uv; vA = glowing; vT = tone; vec4 p = viewMatrix * vec4(spot.xyz, 1.); p.xy += position.xy * spot.w;
          gl_Position = projectionMatrix * p; vec4 n = projectionMatrix * vec4(p.xy, min(p.z + .7, -.06), 1.); gl_Position.z = n.z / n.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vA; varying vec3 vT;
        void main() { gl_FragColor = texture2D(map, vUv); gl_FragColor.rgb *= vT; gl_FragColor.a *= vA;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    m.frustumCulled = false; scene.add(m);
  };
  const lit = new THREE.MeshBasicMaterial({ color: '#ffe0a0', toneMapped: false });
  const hemi = new THREE.HemisphereLight('#ffdcae', '#b98a5c', 1.25), pots = []; scene.add(hemi);
  // Pot lights in the same grid as the photo
  for (const z of [-2.6, .2, 3]) for (const x of [-1.8, 1.9]) {
    const ring = add(new THREE.TorusGeometry(.085, .012, 10, 32), trim, x, H - .004, z, false); ring.rotation.x = Math.PI / 2;
    const disc = add(new THREE.CircleGeometry(.078, 32), lit, x, H - .006, z, false); disc.rotation.x = Math.PI / 2;
    glow(x, H - .05, z, .55, .5);
    const s = new THREE.SpotLight(YEL, 17, 9, 1.26, .9, 1.6);
    s.position.set(x, H - .03, z); s.target.position.set(x, 0, z);
    if (z < 1) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = .1; s.shadow.bias = -.0006; s.shadow.normalBias = .02; s.shadow.radius = 5; }
    scene.add(s, s.target); pots.push(s);
  }
  // String lights: along the edge of the lowered ceiling, then the right wall
  const spots = [], wire = std({ color: '#2b221c' });
  const swag = (ax, az, bx, bz, y, n) => {
    for (let i = 0; i < n; i++) {
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const u = (i + k / 6) / n, d = .13 * 4 * (k / 6) * (1 - k / 6);
        const p = new THREE.Vector3(ax + (bx - ax) * u, y - d, az + (bz - az) * u); pts.push(p);
        if (k < 6 && k % 2 === 0) spots.push(p);
      }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, .004, 5), wire, 0, 0, 0, false);
    }
  };
  const sx = -W / 2 + SOFFIT_W + .025;
  swag(sx, L / 2 - .05, sx, -L / 2 + .05, H - .12, 8);
  swag(W / 2 - .025, L / 2 - .05, W / 2 - .025, -L / 2 + .05, H - .12, 8);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.021, 12, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), spots.length);
  spots.forEach((p, i) => { bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y - .03, p.z)); glow(p.x, p.y - .03, p.z, .24, .55); });
  spots.forEach((p, i) => bulbs.setColorAt(i, new THREE.Color('#ffc861')));
  bulbs.frustumCulled = false; scene.add(bulbs);

  /* ----- the stands: two rows of seats where the wall was ----- */
  {
    const deep = 1.75, x0 = -W / 2, xm = x0 - deep / 2, own = (...a) => { const m = box(...a); stands.add(m); return m; };
    own(T, H, wideZ + 2 * T, wall, x0 - deep - T / 2, H / 2, midZ, false);
    for (const z of [z0 - T / 2, z1 + T / 2]) own(deep - .02, H, T, wall, xm - .01, H / 2, z, false);
    own(deep, T, wideZ, ceil, xm, H + T / 2, midZ, false); for (const z of [z0 - .02, z1 + .02]) own(.07, SOFFIT_H, .09, trim, x0 - .02, SOFFIT_H / 2, z, false);
    const step = std({ color: '#5a3a26' }), [[, low], [, high]] = STANDS.rows, edge = x0 - .86;
    own(deep, low, wideZ, step, xm, low / 2, midZ); own(deep - .86, high - low, wideZ, step, (edge + x0 - deep) / 2, (low + high) / 2, midZ);
    for (const [x, y] of [[x0, low], [edge, high]]) { own(.03, .02, wideZ, trim, x - .015, y - .005, midZ, false); own(.012, .018, wideZ, lit, x + .002, y - .045, midZ, false); }      // lit edges, in the theme's color
    // Four seats made of pillows: two stacked and one to lean on, in the theme's color. All drawn in one go
    const many = (geo, mat, dx, dy) => {
      const m = new THREE.InstancedMesh(geo, mat, SEATS.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; stands.add(m);
      SEATS.forEach((p, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x + dx, p.y + dy, p.z)));
    };
    const pillow = (w, h, d) => {               // a ball pulled out into four soft corners
      const g = new THREE.SphereGeometry(1, 40, 24), p = g.attributes.position, out = (v, e) => Math.sign(v) * Math.abs(v) ** e;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), m = Math.hypot(x, z) || 1, a = out(x / m, .5), b = out(z / m, .34), wide = Math.min(1, m) ** .6; p.setXYZ(i, a * wide * w / 2, out(y, .8) * h / 2, b * wide * d / 2); }
      g.computeVertexNormals(); return g;
    };
    const flat = pillow(.56, .24, 1.49), tall = pillow(.52, .2, 1.46); tall.applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 + .1));
    many(flat, pillows, 0, .11); many(flat, pillows, .01, .295); many(tall, pillows, -.29, .6);
  }

  /* ----- TV wall ----- */
  const wood = std({
    roughness: .55, map: tex(512, 256, (x, w, h) => {
      x.fillStyle = '#7a4a28'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 130; i++) {
        x.strokeStyle = Math.random() < .5 ? '#4e2b14' : '#9a6539'; x.globalAlpha = .08 + Math.random() * .22; x.lineWidth = .5 + Math.random() * 2;
        const y = Math.random() * h, a = Math.random() * 6, p = Math.random() * 6; x.beginPath();
        for (let u = 0; u <= w; u += 16) x.lineTo(u, y + a * Math.sin(u / 90 + p)); x.stroke();
      }
    })
  });
  const black = std({ color: '#131212', roughness: .35 });
  const back = -L / 2, tvX = COUCH_X, tvY = 1.38, tw = 1.9, th = tw * 9 / 16;
  const scr = document.createElement('canvas'); scr.width = 1280; scr.height = 720;
  const tvTex = new THREE.CanvasTexture(scr); tvTex.colorSpace = THREE.SRGBColorSpace; tvTex.anisotropy = 8;
  box(tw + .05, th + .05, .05, black, tvX, tvY, back + .06);
  add(new THREE.PlaneGeometry(tw, th), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }), tvX, tvY, back + .0865, false);
  const tvGlow = new THREE.PointLight('#ff9a6a', 1.6, 5, 1.8); tvGlow.position.set(tvX, tvY, back + .7); scene.add(tvGlow);
  // Low console underneath
  box(2.3, .34, .42, wood, tvX, .32, back + .24);
  for (const k of [-1, 0, 1]) {
    box(.72, .28, .014, wood, tvX + k * .75, .32, back + .455);
    box(.12, .012, .016, black, tvX + k * .75, .41, back + .468, false);
  }
  for (const a of [-1, 1]) for (const b of [.08, .4]) box(.04, .15, .04, black, tvX + a * 1.05, .075, back + b);
  solids.push([tvX - 1.15, tvX + 1.15, back, back + .47]);
  // Plant on the console
  const leaf = std({ color: '#4f7a3a', side: THREE.DoubleSide, roughness: .7 });
  const px = tvX - .98, pz = back + .24;
  add(new THREE.CylinderGeometry(.075, .055, .13, 24), std({ color: '#c8552f' }), px, .555, pz);
  for (let i = 0; i < 16; i++) {
    const g = new THREE.SphereGeometry(.1, 10, 8); g.scale(.22, 1, .07); g.translate(0, .1, 0);
    const m = add(g, leaf, px, .6, pz); m.rotation.set(0, i * 2.4, 0); m.rotateX(.25 + (i % 4) * .2);
  }

  /* ----- live leaderboard on the left wall ----- */
  const BW = 2.3, BH = 1.35, bz = BOARD_Z, by = 1.3;
  box(.05, BH + .08, BW + .08, black, -W / 2 + .025, by, bz);
  const boardTex = tex(1150, 675, () => {});
  const panel = add(new THREE.PlaneGeometry(BW, BH), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false }), -W / 2 + .052, by, bz, false);
  panel.rotation.y = Math.PI / 2; panel.receiveShadow = false;
  let shown = null;
  const paintBoard = v => {
    shown = v; const x = boardTex.image.getContext('2d'), title = '"Lilita One", "Arial Black", sans-serif', text = '800 46px Nunito, system-ui, sans-serif';
    const put = (t, px, py, font, col, al = 'left') => { x.font = font; x.fillStyle = col; x.textAlign = al; x.fillText(t, px, py); };
    const fit = (t, max) => { if (x.measureText(t).width <= max) return t; while (t && x.measureText(t + '\u2026').width > max) t = t.slice(0, -1); return t + '\u2026'; };
    x.textBaseline = 'middle'; x.fillStyle = '#2a0f13'; x.fillRect(0, 0, 1150, 675);
    x.fillStyle = '#d9161f'; x.fillRect(0, 0, 1150, 130);
    put('Leaderboard', 44, 68, '82px ' + title, '#fff');
    if (v.state === 'live') { put('Live', 1106, 68, text, '#fff', 'right'); x.beginPath(); x.arc(984, 66, 13, 0, 7); x.fill(); }
    const note = { wait: 'Loading scores\u2026', slow: "Can't reach the scores yet", off: 'Scores show when you play signed in', away: "Live scores aren't on this version yet" }[v.state];
    if (note || !v.top.length) { put(note || 'No wins yet. Be the first!', 575, 400, '800 52px Nunito, system-ui, sans-serif', '#f3dcd9', 'center'); }
    else {
      put('Wins', 900, 164, '800 32px Nunito, system-ui, sans-serif', '#cfa9a6', 'right'); put('Points', 1106, 164, '800 32px Nunito, system-ui, sans-serif', '#cfa9a6', 'right');
      v.top.forEach((r, i) => {
        const y = 224 + i * 80;
        if (r.me) { x.fillStyle = '#6b1c22'; x.beginPath(); x.roundRect(22, y - 37, 1106, 74, 18); x.fill(); }
        put(r.rank, 72, y + 2, '56px ' + title, ['#ffd257', '#dfe3ea', '#e59a5b'][i] || '#cfa9a6', 'center');
        x.font = text; const name = fit(r.name, r.badge ? 510 : 610); put(name, 128, y + 2, text, '#fff'); if (r.badge) drawBadge(x, r.badge, 128 + x.measureText(name).width + 18, y, 48); put(r.wins, 900, y + 2, text, '#f3dcd9', 'right'); put(r.pts, 1106, y + 2, '56px ' + title, '#fff', 'right');
      });
      if (v.mine && v.mine.rank > 5) put(`You're #${v.mine.rank} with ${v.mine.pts}`, 575, 640, '800 34px Nunito, system-ui, sans-serif', '#ffd257', 'center');
    }
    boardTex.needsUpdate = true;
  };
  board.onChange(v => { paintBoard(v); badgesChanged(); });
  Promise.all(['82px "Lilita One"', '800 46px Nunito'].map(f => document.fonts?.load(f))).then(() => paintBoard(shown), () => {});

  /* ----- mirror on the TV wall, to the right of the TV ----- */
  const mirror = makeMirror(2.75, 1.12, back + .05, 1.15, 1.95);
  box(1.27, 2.07, .04, wood, 2.75, 1.12, back + .02);
  scene.add(mirror.mesh);
  const player = makePlayer(2); scene.add(player.root);

  /* ----- how many people have the game open, to the left of the TV ----- */
  {
    const x = -1.95, w = 1, h = 1.92, y = .11 + h / 2, pic = tex(600, 1152, () => {}), title = '"Lilita One", "Arial Black", sans-serif', text = 'Nunito, system-ui, sans-serif';
    box(w + .1, h + .1, .04, wood, x, y, back + .02);
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: pic, color: '#e6dccb', toneMapped: false }), x, y, back + .045, false);
    let now = { state: 'off' };
    const paint = v => {
      now = v; const c = pic.image.getContext('2d'), live = v.state === 'live', put = (t, py, font, col) => { c.font = font; c.fillStyle = col; c.fillText(t, 300, py); };
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#2a0f13'; c.fillRect(0, 0, 600, 1152); c.fillStyle = '#d9161f'; c.fillRect(0, 0, 600, 170);
      put('Active now', 90, '100px ' + title, '#fff');
      if (live) {
        put(v.n, 430, `${v.n < 100 ? 380 : v.n < 1000 ? 290 : 220}px ${title}`, '#ffd257');
        put(v.n === 1 ? 'player' : 'players', 680, '92px ' + title, '#fff');
        // A little person for everyone, up to ten
        const n = Math.min(10, v.n);
        for (let i = 0; i < n; i++) {
          const row = i / 5 | 0, inRow = Math.min(5, n - row * 5), px = 300 + (i % 5 - (inRow - 1) / 2) * 104, py = 830 + row * 150;
          c.fillStyle = '#4fdc7c'; c.beginPath(); c.arc(px, py, 27, 0, 7); c.fill(); c.beginPath(); c.roundRect(px - 38, py + 34, 76, 62, [38, 38, 12, 12]); c.fill();
        }
        if (v.n > 10) put(`+${v.n - 10} more`, 1108, `800 48px ${text}`, '#f3dcd9');
      } else ({ wait: ['Counting\u2026'], slow: ["Can't reach", 'the counter yet'] }[v.state] || ['Counts on the', 'web link only']).forEach((t, i) => put(t, 590 + i * 74, `800 58px ${text}`, '#f3dcd9'));
      pic.needsUpdate = true;
    };
    paint(now); board.active?.onChange(paint);
    Promise.all(['100px "Lilita One"', '800 58px Nunito'].map(f => document.fonts?.load(f))).then(() => paint(now), () => {});
  }
  // Your own arm in a match: reaches in from the lower right and follows the paddle
  const own = new THREE.Group(), ownBone = (color, w1, w2) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(w1, w2, 1, 20), new THREE.MeshLambertMaterial({ color })); own.add(m); return m; };
  const fist = new THREE.Mesh(new THREE.SphereGeometry(.036, 20, 16), new THREE.MeshLambertMaterial({ color: '#c98d63' })); fist.scale.set(1, 1.1, .95); own.add(fist);
  Object.assign(own.userData, { fist, fore: ownBone('#c98d63', .036, .024), sleeve: ownBone(RED, .062, .056) });
  own.visible = false; own.traverse(o => o.layers.set(1)); camera.add(own);
  // The other players in your room. One is ready from the start, the others are made when they're needed
  const friends = [], newFriend = () => { const f = makePlayer(0); f.root.visible = false; scene.add(f.root); friends.push(f); return f; }; newFriend();

  /* ----- clothes rack on the right wall: where you customize your character ----- */
  {
    const rx = W / 2 - .2, rz = RACK_Z, metal = std({ color: '#2a2a2e', roughness: .4 });
    const rail = add(new THREE.CylinderGeometry(.014, .014, 1.5, 14), metal, rx, 1.6, rz); rail.rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) box(.2, .03, .03, metal, W / 2 - .1, 1.6, rz + s * .72);
    box(.32, .035, 1.5, wood, W / 2 - .16, .42, rz);
    const tee = new THREE.Shape([[-.07, .25], [-.13, .25], [-.235, .14], [-.18, .07], [-.135, .11], [-.135, -.26], [.135, -.26], [.135, .11], [.18, .07], [.235, .14], [.13, .25], [.07, .25], [.035, .215], [-.035, .215]].map(p => new THREE.Vector2(...p)));
    const teeGeo = new THREE.ExtrudeGeometry(tee, { depth: .03, bevelSize: .012, bevelThickness: .012, bevelSegments: 3 });
    const shoeGeo = new THREE.CapsuleGeometry(.045, .13, 6, 14);
    [1, 3, 2].forEach((c, i) => {
      const z = rz + (i - 1) * .47, cloth = std({ color: COLORS[c][0] });
      const t = add(teeGeo, cloth, rx + .02, 1.3, z); t.rotation.y = -Math.PI / 2;
      box(.062, .06, .29, std({ color: '#f4efe6' }), rx, 1.27, z, false);
      const hook = add(new THREE.TorusGeometry(.03, .005, 8, 18, Math.PI * 1.5), metal, rx, 1.59, z, false); hook.rotation.y = Math.PI / 2;
      for (const s of [-1, 1]) {
        const shoe = add(shoeGeo, std({ color: COLORS[[0, 8, 5][i]][0] }), rx - .01, .487, z + s * .065); shoe.rotation.z = Math.PI / 2;
        const sole = add(shoeGeo, std({ color: '#f4efe6' }), rx - .01, .455, z + s * .065, false); sole.rotation.z = Math.PI / 2; sole.scale.set(.45, 1.03, 1.05);
      }
    });
    solids.push([W / 2 - .34, W / 2, rz - .78, rz + .78]);
  }


  /* ----- rug, couch, lamp ----- */
  const rug = add(new THREE.PlaneGeometry(3.1, 2.3), std({
    roughness: 1, bumpMap: carpet.bumpMap, bumpScale: 1,
    map: tex(1024, 760, (x, w, h) => {
      x.fillStyle = '#74302a'; x.fillRect(0, 0, w, h);
      [['#c9ad80', 26, 12], ['#421a18', 52, 22], ['#c9ad80', 86, 5]].forEach(([c, i, l]) => { x.strokeStyle = c; x.lineWidth = l; x.strokeRect(i, i, w - 2 * i, h - 2 * i); });
      const dia = (cx, cy, a, b, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(cx - a, cy); x.lineTo(cx, cy - b); x.lineTo(cx + a, cy); x.lineTo(cx, cy + b); x.fill(); };
      for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
        const cx = 192 + i * 160, cy = 190 + j * 190;
        dia(cx, cy, 70, 82, '#421a18'); dia(cx, cy, 50, 58, '#b98745'); dia(cx, cy, 28, 34, '#74302a');
      }
    })
  }), tvX, .008, -2.1, false);
  rug.rotation.x = -Math.PI / 2;

  const cloth = std({ color: '#8a5a3c', roughness: 1, bumpMap: tex(256, 256, (x, w, h) => speckle(x, w, h, 60, 200, 2), 3, 3, false), bumpScale: .6 });
  const cz = -.65; // couch faces the TV
  soft(2.2, .37, .92, .05, cloth, tvX, .2, cz);
  soft(2.2, .84, .24, .1, cloth, tvX, .44, cz + .4);
  for (const s of [-1, 1]) {
    soft(.24, .63, .95, .1, cloth, tvX + s * 1.1, .33, cz);
    soft(.95, .19, .72, .08, cloth, tvX + s * .485, .47, cz - .1);
    const c = soft(.92, .44, .2, .1, cloth, tvX + s * .485, .73, cz + .22); c.rotation.x = .14;
  }
  const pillow = (x, col, r) => { const p = soft(.42, .4, .16, .1, std({ color: col, roughness: 1 }), x, .74, cz + .02); p.rotation.set(.3, r, r * .4); };
  pillow(tvX - .74, '#e0a23c', .35); pillow(tvX + .76, '#b8362a', -.35);
  solids.push([tvX - 1.24, tvX + 1.24, cz - .48, cz + .54]);

  const lx = COUCH_X + 1.62, lz = -.55;
  add(new THREE.CylinderGeometry(.14, .15, .025, 32), black, lx, .013, lz);
  add(new THREE.CylinderGeometry(.012, .012, 1.45, 12), black, lx, .74, lz);
  const shade = add(new THREE.CylinderGeometry(.13, .2, .26, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#ffc66b', side: THREE.DoubleSide, toneMapped: false }), lx, 1.5, lz, false);
  shade.receiveShadow = false; glow(lx, 1.5, lz, 1.25, .45);
  const lamp = new THREE.PointLight('#ffa83c', 5, 6, 1.8); lamp.position.set(lx, 1.5, lz); scene.add(lamp);
  solids.push([lx - .15, lx + .15, lz - .15, lz + .15]);

  /* ----- ping pong table, real size: 2.74 x 1.525 m, 76 cm high ----- */
  const TZ = TABLE.z, TL = TABLE.l, TW = TABLE.w, TH = TABLE.h;
  const top = tex(763, 1370, (x, w, h) => {
    x.fillStyle = '#1550b4'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#fff'; x.lineWidth = 20; x.strokeRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.fillRect(w / 2 - 1.5, 0, 3, h);
  });
  const edge = std({ color: '#0e2f6b', roughness: .5 }), steel = std({ color: '#26282c', roughness: .4, metalness: .4 });
  const face = std({ map: top, roughness: .42 });
  const NW = TW + .3, NH = .1525;
  const mesh = tex(64, 64, x => { x.clearRect(0, 0, 64, 64); x.strokeStyle = '#10151c'; x.lineWidth = 9; x.strokeRect(0, 0, 64, 64); }, NW / .018, NH / .018);
  const shadeTex = tex(128, 192, (x, w, h) => { x.filter = 'blur(12px)'; x.fillStyle = '#1c0f04'; x.fillRect(26, 26, w - 52, h - 52); });
  const netMat = std({ map: mesh, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const underMat = new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, opacity: .6, depthWrite: false });
  const buildTable = TX => {
    box(TW, .025, TL, [edge, edge, face, edge, edge, edge], TX, TH - .0125, TZ);
    for (const s of [-1, 1]) {
      box(.03, .05, TL - .16, steel, TX + s * (TW / 2 - .06), TH - .05, TZ);
      box(TW - .12, .05, .03, steel, TX, TH - .05, TZ + s * (TL / 2 - .08));
      box(TW - .3, .035, .035, steel, TX, .2, TZ + s * .95);
      for (const k of [-1, 1]) {
        box(.045, TH - .03, .045, steel, TX + k * (TW / 2 - .15), (TH - .03) / 2, TZ + s * .95);
        box(.06, .03, .06, black, TX + k * (TW / 2 - .15), .015, TZ + s * .95);
      }
    }
    // Net with its white top tape, clamped on both sides
    add(new THREE.PlaneGeometry(NW, NH), netMat, TX, TH + NH / 2, TZ, false);
    box(NW, .015, .008, trim, TX, TH + NH - .006, TZ);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(.01, .01, NH + .05, 12), steel, TX + s * NW / 2, TH + NH / 2 - .02, TZ);
      box(.19, .025, .05, steel, TX + s * (TW / 2 + .07), TH - .04, TZ);
    }
    // Soft shade on the carpet below
    add(new THREE.PlaneGeometry(TW * 1.55, TL * 1.3), underMat, TX, .006, TZ, false).rotation.x = -Math.PI / 2;
    solids.push([TX - TW / 2, TX + TW / 2, TZ - TL / 2, TZ + TL / 2]);
  };
  buildTable(TABLE.x); buildTable(ONLINE_X);
  const tables = [['Bot', TABLE.x], ['Online', ONLINE_X]].map(([name, x]) => ({ name, area: [x - TW / 2, x + TW / 2, TZ - TL / 2, TZ + TL / 2] }));
  tables.push({ name: 'Customize', area: [W / 2 - .34, W / 2, RACK_Z - .75, RACK_Z + .75] });
  tables.push({ name: 'Themes', area: [tvX - 1.05, tvX + 1.05, back, back + 1.1] }, { name: 'Sit', area: [-W / 2 - .3, -W / 2, z0 + .2, z1 - .2], off: true });        // the TV, reachable from the rug

  /* ----- names floating over the nets, in the menu's lettering ----- */
  const makeSign = (text, x0, z0 = TZ, px = 290) => {
    let word = text;
    const signTex = tex(1024, 384, () => {});
    const letter = () => {
      const x = signTex.image.getContext('2d'); x.clearRect(0, 0, 1024, 384);
      x.font = px + 'px "Lilita One", "Arial Black", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#8c0910'; x.fillText(word, 512, 214, 1000); x.fillStyle = '#fff'; x.fillText(word, 512, 194, 1000);
      signTex.needsUpdate = true;
    };
    letter(); document.fonts?.load('290px "Lilita One"').then(letter, () => {});
    const m = add(new THREE.PlaneGeometry(.96, .36), new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, toneMapped: false }), x0, 1.86, z0, false);
    m.receiveShadow = false; m.renderOrder = 2; m.userData.write = w => { word = w; letter(); }; return m;
  };
  const signs = [makeSign('Bot', TABLE.x), makeSign('Online', ONLINE_X), makeSign('Customize', W / 2 - .5, RACK_Z, 215), makeSign('Themes', tvX, back + .3, 215)];
  signs[3].userData.y = 2.2;

  /* ----- match things, hidden until a match starts ----- */
  const ball = add(new THREE.SphereGeometry(.026, 20, 16), new THREE.MeshBasicMaterial({ color: '#fff6e2', toneMapped: false, transparent: true }), 0, 1, 0, false);
  const dotTex = tex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(8,10,20,.85)'); g.addColorStop(.45, 'rgba(8,10,20,.6)'); g.addColorStop(1, 'rgba(8,10,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const dot = add(new THREE.PlaneGeometry(.1, .1), new THREE.MeshBasicMaterial({ map: dotTex, transparent: true, depthWrite: false }), 0, TH + .003, 0, false);
  dot.rotation.x = -Math.PI / 2;
  const fire = makeFire(renderer); scene.add(fire.points);
  const robot = makeRobot(dotTex); scene.add(robot.root);
  ball.visible = dot.visible = robot.root.visible = false;

  /* ----- your paddle: drawn last, on its own layer, so it never pokes into walls ----- */
  const paddle = makePaddle(); camera.add(paddle); scene.add(camera);
  // The paddle you're looking at in the shop, held up in front of you
  const sample = makePaddle(); sample.scale.setScalar(1.55); sample.visible = false; camera.add(sample);
  for (const g of [paddle, sample]) g.traverse(o => o.layers.set(1));
  scene.traverse(o => { if (o.isLight) o.layers.enable(1); });
  renderer.autoClear = false;

  drawGlows();

  /* ----- themes: the color of the walls and the lights. Everything else stays the same ----- */
  const setTheme = id => {
    const t = THEMES.find(v => v.id === id) || THEMES[0], cozy = t === THEMES[0], c = new THREE.Color();
    wall.color.set(t.wall); pillows.color.set(t.bulb); lit.color.set(t.lit); hemi.color.set(t.sky); hemi.groundColor.set(t.ground);
    for (const s of pots) s.color.set(t.light);
    lamp.color.set(t.lamp); shade.material.color.set(t.shade); tvGlow.color.set(cozy ? '#ff9a6a' : t.light);
    paintGlow(cozy ? warm : ['255,255,255', '255,255,255', '255,255,255']); glowTex.needsUpdate = true;
    for (let i = 0; i < spots.length; i++) bulbs.setColorAt(i, c.set(t.bulb));
    c.set(cozy ? '#ffffff' : t.bulb); for (let i = 0; i < glows.length; i++) glowTone.setXYZ(i, c.r, c.g, c.b);
    bulbs.instanceColor.needsUpdate = glowTone.needsUpdate = true;
  };
  const openStands = on => { stands.visible = on; shut.visible = !on; tables.find(t => t.name === 'Sit').off = !on; renderer.shadowMap.needsUpdate = true; };
  renderer.shadowMap.needsUpdate = true;
  const resize = () => {
    const w = renderer.domElement.clientWidth || innerWidth, h = renderer.domElement.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix();
  };
  const sizer = new ResizeObserver(() => { resize(); if (playing) draw(); });
  resize(); sizer.observe(renderer.domElement);
  return { renderer, scene, camera, paddle, signs, tables, mirror, player, friends, newFriend, openStands, own, ball, dot, fire, robot, sample, setTheme, scr: scr.getContext('2d'), tvTex };
}

/* ---------- the red paddle from the picture, as a 3D model ---------- */
const paddleArt = [];                         // the painted fronts, made once and shared
function artOf(i) {
  const p = PADDLES[i]; if (!p.art) return null;
  if (!paddleArt[i]) { const t = paddleArt[i] = tex(256, 256, x => { x.fillStyle = p.front; x.fillRect(0, 0, 256, 256); p.art(x); }, 6.25, 6.25); t.offset.set(.5, -.25); }
  return paddleArt[i];
}
let grainTex = null, gripTex = null;
function makePaddle() {
  const g = new THREE.Group(), M = o => new THREE.MeshStandardMaterial({ roughness: .5, ...o });
  const put = (geo, mat, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; g.add(m); };
  const grain = grainTex ||= tex(512, 512, (x, w, h) => {
    x.fillStyle = '#d2a468'; x.fillRect(0, 0, w, h); x.strokeStyle = '#6b3d16';
    for (let i = 0; i < 200; i++) {
      const u = Math.random() * w, a = Math.random() * 7, p = Math.random() * 6;
      x.globalAlpha = .05 + Math.random() * .17; x.lineWidth = .5 + Math.random() * 2; x.beginPath();
      for (let y = 0; y <= h; y += 16) x.lineTo(u + a * Math.sin(y / 100 + p), y); x.stroke();
    }
  }, 5, 5);
  // Blade outline in metres; the origin is where the hand holds it
  const CY = .118, A = .0755, B = .08, CUT = .058, out = [], RIM = 160;
  for (let i = 0; i <= RIM; i++) {
    const t = -Math.PI / 2 + i / RIM * 2 * Math.PI, S = Math.sin(t), C = Math.cos(t);
    out.push([A * Math.sign(C) * Math.abs(C) ** .93, CY + B * Math.sign(S) * Math.abs(S) ** .93]);
  }
  const plate = (pts, z, th, bev, mat) => {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
    put(new THREE.ExtrudeGeometry(s, { depth: th - 2 * bev, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 3 }), mat, z + bev);
  };
  plate(out.slice(0, -1), -.0033, .0066, .0006, M({ map: grain }));
  const arc = out.filter(p => p[1] > CUT), rub = arc.map(([x, y]) => [x * .985, CY + (y - CY) * .985]);
  const a = rub[rub.length - 1], b = rub[0];
  for (let i = 1; i < 20; i++) { const k = i / 20; rub.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + .0025 * Math.sin(Math.PI * k)]); }
  const rubber = [];
  for (const [s, col] of [[1, '#d81e2a'], [-1, '#151619']]) {
    plate(rub, s > 0 ? .0033 : -.0053, .002, .0002, M({ color: '#d9a233', roughness: .9 }));
    plate(rub, s > 0 ? .0053 : -.0073, .002, .0005, rubber[s > 0 ? 0 : 1] = M({ color: col, roughness: .55, emissive: col, emissiveIntensity: .2 }));
  }
  // Black edge tape
  const P = [], I = [];
  arc.forEach(([x, y], i) => { P.push(x * 1.007, CY + (y - CY) * 1.007, -.0055, x * 1.007, CY + (y - CY) * 1.007, .0055); if (i) { const k = 2 * i; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  const tape = new THREE.BufferGeometry(); tape.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tape.setIndex(I); tape.computeVertexNormals();
  put(tape, M({ color: '#17191f', side: THREE.DoubleSide }));
  // Flared handle with the red stripe
  const V = [], U = [], F = [], N = 40, K = 64, y0 = -.066, y1 = .046;
  for (let i = 0; i <= N; i++) {
    const v = i / N, fl = Math.max(0, 1 - v / .45) ** 2, w = .0155 + .0035 * fl, d = (.0115 + .002 * fl) * (v > .8 ? 1 - (v - .8) * 2.2 : 1);
    for (let k = 0; k <= K; k++) {
      const t = k / K * 2 * Math.PI, q = n => Math.sign(n) * Math.abs(n) ** .55;
      V.push(w * q(Math.cos(t)), y0 + (y1 - y0) * v, d * q(Math.sin(t))); U.push(.5 + V[V.length - 3] / .04, v);
      if (i && k) { const n = i * (K + 1) + k, m = n - K - 1; F.push(m - 1, n - 1, m, m, n - 1, n); }
    }
  }
  const grip = new THREE.BufferGeometry(); grip.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); grip.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); grip.setIndex(F); grip.computeVertexNormals();
  put(grip, M({ side: THREE.DoubleSide, map: gripTex ||= tex(256, 512, (x, w, h) => {
    x.drawImage(grain.image, 0, 0, w, h); x.fillStyle = '#2c1a10'; x.fillRect(96, 0, 64, h); x.fillStyle = '#7d1f17'; x.fillRect(102, 0, 52, h);
  }) }));
  // Which paddle from the shop it looks like
  g.userData.paint = i => {
    if (g.userData.look === i) return; g.userData.look = i;
    const p = PADDLES[i], art = artOf(i), [f, b] = rubber;
    f.map = f.emissiveMap = art; f.color.set(art ? '#ffffff' : p.front); f.emissive.set(art ? '#ffffff' : p.front); f.needsUpdate = true;
    b.color.set(p.back); b.emissive.set(p.back);
  };
  return g;
}

/* ---------- name tags ---------- */
// Floats over a player's head and always faces whoever is looking. Hidden until it has a name
const tags = [];
// The Impossible bot's fire: sparks left along the ball's path that swell, rise and burn out. One draw call for all of them
function makeFire(renderer) {
  const N = 150, LIFE = .3, pos = new Float32Array(N * 3), age = new Float32Array(N * 2).fill(1), up = new Float32Array(N * 3), from = new THREE.Vector3(), size = new THREE.Vector2();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('age', new THREE.BufferAttribute(age, 2));      // age: 0 new to 1 gone, and how big
  const mat = new THREE.ShaderMaterial({
    uniforms: { high: { value: 400 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec2 age; uniform float high; varying float a;
      void main() { a = age.x; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p;
        gl_PointSize = a >= 1. ? 0. : age.y * (.65 + .9 * a) * (1. - a * a * .6) * projectionMatrix[1][1] * high * .5 / max(.3, -p.z); }`,
    fragmentShader: `varying float a;
      void main() { if (a >= 1.) discard; float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
        float s = (1. - d) * (1. - d) * (3. - 2. * (1. - d)) * (1. - a);
        vec3 c = mix(mix(vec3(1., .93, .55), vec3(1., .5, .05), smoothstep(0., .3, a + d * .25)), vec3(.85, .1, .02), smoothstep(.3, .9, a + d * .2));
        gl_FragColor = vec4(c * s, s * .55); }`
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false; points.renderOrder = 3; points.visible = false;
  let next = 0, going = false;
  function step(dt, at, on) {
    if (!points.visible) return;
    for (let i = 0; i < N; i++) if (age[i * 2] < 1) { age[i * 2] = Math.min(1, age[i * 2] + dt / LIFE); for (let k = 0; k < 3; k++) pos[i * 3 + k] += up[i * 3 + k] * dt; }
    if (on) {
      if (!going) from.copy(at);
      const n = Math.min(24, Math.max(1, Math.ceil(from.distanceTo(at) / .035)));
      for (let j = 1; j <= n; j++) {
        const f = j / n, i = next; next = (next + 1) % N;
        pos[i * 3] = from.x + (at.x - from.x) * f + (Math.random() - .5) * .025; pos[i * 3 + 1] = from.y + (at.y - from.y) * f + (Math.random() - .5) * .025; pos[i * 3 + 2] = from.z + (at.z - from.z) * f;
        up[i * 3] = (Math.random() - .5) * .25; up[i * 3 + 1] = .12 + Math.random() * .35; up[i * 3 + 2] = .5;
        age[i * 2] = Math.min(.9, (1 - f) * dt / LIFE); age[i * 2 + 1] = .16 + Math.random() * .13;
      }
      from.copy(at);
    }
    going = on; mat.uniforms.high.value = renderer.getDrawingBufferSize(size).y;
    g.attributes.position.needsUpdate = g.attributes.age.needsUpdate = true;
  }
  return { points, step, reset(on) { age.fill(1); going = false; points.visible = on; g.attributes.age.needsUpdate = true; } };
}
function makeTag() {
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 80;
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  // Depth is tested a little nearer the camera, so a wall next to someone doesn't slice their name
  s.material.onBeforeCompile = k => { k.vertexShader = k.vertexShader.replace('#include <logdepthbuf_vertex>', 'vec4 nearer = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + .9, -.06), 1.); gl_Position.z = nearer.z / nearer.w * gl_Position.w;\n#include <logdepthbuf_vertex>'); };
  s.center.set(.5, 0); s.position.y = 1.9; s.visible = false; let name = '', badge = '', mic = 0;      // mic: 1 on, 2 talking
  const write = () => {
    const x = cv.getContext('2d'); x.clearRect(0, 0, 640, 80); x.font = '800 46px Nunito, system-ui, sans-serif'; x.textBaseline = 'middle';
    const wide = x.measureText(name).width; const most = 520 - (badge ? 70 : 0); if (wide > most) x.font = `800 ${46 * most / wide | 0}px Nunito, system-ui, sans-serif`;
    const t = x.measureText(name).width, w = t + (badge ? 12 + badgeWidth(badge, 44) : 0) + (mic ? 44 : 0), left = 320 - w / 2;
    x.fillStyle = 'rgba(32,11,14,.8)'; x.beginPath(); x.roundRect(left - 26, 4, w + 52, 72, 36); x.fill();
    x.fillStyle = '#fff'; x.fillText(name, left, 43); if (badge) drawBadge(x, badge, left + t + 12, 40, 44);
    if (mic) {
      const c = left + w - 14; x.fillStyle = x.strokeStyle = mic > 1 ? '#5be37d' : '#cfa9a6'; x.lineWidth = 5; x.lineCap = 'round';
      x.beginPath(); x.roundRect(c - 8, 16, 16, 28, 8); x.fill(); x.beginPath(); x.arc(c, 36, 15, 0, Math.PI); x.moveTo(c, 51); x.lineTo(c, 60); x.stroke();
    }
    map.needsUpdate = true;
  };
  document.fonts?.load('800 46px Nunito').then(() => name && write(), () => {});
  const tag = {
    sprite: s,
    set(n, b = '', m = 0) { s.visible = !!n; if (n && (n !== name || b !== badge || m !== mic)) { name = n; badge = b; mic = m; write(); } },
    // Grows a little with distance, so it can be read from across the room
    size(d) { const k = Math.max(1, d / 2.4) * .16; s.scale.set(k * 8, k, 1); },
    flip(on) { map.repeat.x = on ? -1 : 1; map.offset.x = on ? 1 : 0; }      // the mirror swaps left and right, so this keeps names readable in it
  };
  tag.size(0); tags.push(tag); return tag;
}

/* ---------- mirror ---------- */
// Draws the room as seen from your eye's reflection behind the wall, looking out through the glass.
// The glass itself is the near plane, so nothing behind it can get in the way.
function makeMirror(x, y, z, w, h) {
  // A sharp picture for up close and a small one for across the room, where the mirror is only a few pixels wide
  const [sharp, small] = [[448, 760], [224, 380]].map(([a, b]) => {
    const t = new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType });
    t.texture.wrapS = THREE.RepeatWrapping; t.texture.repeat.x = -1; t.texture.offset.x = 1;   // left and right swap
    return t;
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: sharp.texture, color: '#eef1f0' }));
  mesh.position.set(x, y, z);
  const cam = new THREE.PerspectiveCamera(); cam.rotation.y = Math.PI; cam.layers.enable(2);
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(); let n = 0, seen = '';
  return {
    mesh,
    update(renderer, scene, eye, force, other = '') {
      eye.updateMatrixWorld();
      const d = eye.position.z - z;
      if (d < .05 || !fr.setFromProjectionMatrix(pm.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)).intersectsObject(mesh)) return;
      // Redraw only when something moved, and only every other frame (every third from across the room)
      const far = d > 4.2;
      const now = [eye.position.x, eye.position.y, d, eye.rotation.y, eye.rotation.x].map(v => v.toFixed(3)).join() + other;
      if (!force && seen && (n++ % (far ? 3 : 2) || now === seen)) return;
      seen = now;
      const ex = eye.position.x, ey = eye.position.y;
      cam.position.set(ex, ey, z - d); cam.updateMatrixWorld();
      cam.projectionMatrix.makePerspective(ex - x - w / 2, ex - x + w / 2, y + h / 2 - ey, y - h / 2 - ey, d, d + 20);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const target = far ? small : sharp; mesh.material.map = target.texture;
      for (const t of tags) t.flip(true);
      mesh.visible = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
      renderer.setRenderTarget(null); mesh.visible = true; for (const t of tags) t.flip(false);
    }
  };
}

/* ---------- players: yours is on layer 2, which only the mirror sees, and its body and legs also on 3, for looking down. A friend is on layer 0, which everyone sees ---------- */
const RED = '#d2232c', BLUE = '#2067c9';      // until you pick a shirt: whoever made the room is red, the first to join is blue, then green and yellow
const TOPS = [RED, BLUE, COLORS[2][0], COLORS[3][0]];
// Joins the pieces that share a material, so a whole player takes a few draws instead of fifty
function fuse(group) {
  const by = new Map();
  for (const m of [...group.children]) if (m.isMesh) { m.updateMatrix(); by.set(m.material, [...(by.get(m.material) || []), m]); }
  for (const [mat, list] of by) {
    const parts = list.map(m => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); return g.applyMatrix4(m.matrix); });
    const g = new THREE.BufferGeometry(), n = parts.reduce((a, p) => a + p.attributes.position.count, 0);
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const all = new Float32Array(n * size); let at = 0;
      for (const p of parts) { if (p.attributes[name]) all.set(p.attributes[name].array, at); at += p.attributes.position.count * size; }
      g.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    for (const m of list) { group.remove(m); m.geometry.dispose(); }
    group.add(new THREE.Mesh(g, mat));
  }
}
// Legs with hips, knees and ankles, shared by the players and the bot. Everyone faces -Z.
// style(hip, knee, ankle) adds the meshes. up and low are the thigh and shin lengths.
function makeLegs(body, gap, height, up, low, style) {
  const legs = [-1, 1].map(s => {
    const [hip, knee, ankle] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    hip.position.set(s * gap, height, 0); knee.position.y = -up; ankle.position.y = -low;
    body.add(hip); hip.add(knee); knee.add(ankle); style(hip, knee, ankle); return { hip, knee, ankle, s };
  });
  // fwd and side: which way they're stepping, -1 to 1. march: stepping on the spot. bend: ready stance. Returns how far the body sinks
  legs.step = (phase, fwd, side, march, bend) => {
    let reach = 0; const amp = Math.min(1, Math.hypot(fwd, side) + march);
    for (const { hip, knee, ankle, s } of legs) {
      const p = phase + (s > 0 ? Math.PI : 0), lift = Math.max(0, Math.cos(p)) * amp;
      const h = fwd * .62 * Math.sin(p) + lift * .35 + bend, k = -(lift * .95 + bend * 2), z = side * .2 * Math.sin(p) + s * bend * .3;
      hip.rotation.set(h, 0, z); knee.rotation.x = k; ankle.rotation.set(-h - k, 0, -z);
      reach = Math.max(reach, (up * Math.cos(h) + low * Math.cos(h + k)) * Math.cos(z));
    }
    return reach - up - low;
  };
  return legs;
}
function makePlayer(layer) {
  const root = new THREE.Group(), M = color => new THREE.MeshLambertMaterial({ color });
  const skin = M('#c98d63'), hair = M('#231815'), shirt = M(RED), white = M('#f4efe6'), shorts = M('#22252d'), eye = M('#17120f');
  const stripes = M('#f4efe6'), hat = M('#f4efe6'), kicks = M(RED);
  const put = (geo, mat, x, y, z, to = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const up = new THREE.Vector3(0, 1, 0);
  const limb = (a, b, r, mat, to = root) => {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CapsuleGeometry(r, p.distanceTo(q), 6, 16), mat);
    m.position.copy(p).lerp(q, .5); m.quaternion.setFromUnitVectors(up, q.sub(p).normalize()); to.add(m); return m;
  };
  // Faces -Z, like the camera does
  const body = new THREE.Group(); root.add(body);
  const torso = put(new THREE.CapsuleGeometry(.175, .3, 8, 28), shirt, 0, 1.13, 0, body); torso.scale.set(1.08, 1, .74);
  const stripe = put(new THREE.CylinderGeometry(.177, .177, .07, 32, 1, true), stripes, 0, 1.16, 0, body); stripe.scale.set(1.08, 1, .74);
  const hips = put(new THREE.CapsuleGeometry(.165, .08, 6, 24), shorts, 0, .86, 0, body); hips.scale.set(1.05, 1, .78);
  put(new THREE.CylinderGeometry(.055, .065, .12, 20), skin, 0, 1.44, 0, body);
  const head = new THREE.Group(); head.position.set(0, 1.5, 0); body.add(head);
  const skull = put(new THREE.SphereGeometry(.135, 32, 24), skin, 0, .11, 0, head); skull.scale.set(.95, 1.1, 1);
  // Hair and headwear: every choice is built once, and wear() shows the right ones
  const [cut, tufts, long, curls, coils, sweat, cap1] = Array.from({ length: 7 }, () => { const g = new THREE.Group(); head.add(g); return g; });
  const cap = put(new THREE.SphereGeometry(.146, 32, 20, 0, Math.PI * 2, 0, Math.PI * .5), hair, 0, .135, .012, cut); cap.scale.set(.98, 1.05, 1.02); cap.rotation.x = .28;
  for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * 2.2, t = put(new THREE.SphereGeometry(.045, 14, 10), hair, Math.sin(a) * .1, .245 - Math.abs(a) * .018, -Math.cos(a) * .085, tufts); t.scale.set(1, .8, 1); }
  const band = put(new THREE.TorusGeometry(.137, .016, 10, 40), hat, 0, .165, -.002, sweat); band.rotation.x = Math.PI / 2; band.scale.set(.98, 1.02, 1.5);
  const mane = put(new THREE.CapsuleGeometry(.12, .2, 8, 24), hair, 0, .0, .075, long); mane.scale.set(1.08, 1, .55);
  for (const s of [-1, 1]) { const lock = put(new THREE.CapsuleGeometry(.032, .2, 6, 14), hair, s * .128, .03, .02, long); lock.scale.z = 1.5; }
  for (let i = 0; i < 46; i++) {               // spread evenly over the top and back of the head
    const y = 1 - i / 45 * 1.25, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z < -.25 && y < .55) continue;
    put(new THREE.SphereGeometry(.05, 10, 8), hair, x * .14, .13 + y * .15, z * .14 + .012, curls);
  }
  // Short and coily: a close layer of tiny rings, each turned its own way
  for (let i = 0; i < 380; i++) {
    const y = 1 - i / 379 * 1.18, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if ((z < -.2 && y < .5) || (z < .3 && y < .04)) continue;          // clear of the face and the ears
    const c = put(new THREE.TorusGeometry(.0155, .009, 5, 8), hair, x * .163, .13 + y * .182, z * .163 + .014, coils); c.rotation.set(i * 1.7, i * 2.3, i * .9);
  }
  const dome = put(new THREE.SphereGeometry(.158, 32, 18, 0, Math.PI * 2, 0, Math.PI * .5), hat, 0, .15, .006, cap1); dome.scale.set(1, .98, 1.04);
  const peak = put(new THREE.CylinderGeometry(.105, .105, .014, 32), hat, 0, .158, -.165, cap1); peak.scale.z = 1.05; peak.rotation.x = -.12;
  put(new THREE.SphereGeometry(.016, 12, 10), hat, 0, .305, .006, cap1);
  for (const s of [-1, 1]) {
    put(new THREE.SphereGeometry(.028, 14, 10), skin, s * .13, .1, .005, head);
    const e = put(new THREE.SphereGeometry(.017, 14, 12), eye, s * .048, .108, -.126, head); e.scale.set(.85, 1.25, .5);
  }
  put(new THREE.SphereGeometry(.017, 14, 10), skin, 0, .075, -.138, head);
  const smile = put(new THREE.TorusGeometry(.036, .0055, 8, 20, Math.PI * .8), eye, 0, .058, -.121, head); smile.rotation.set(.2, 0, Math.PI * 1.1);
  // Arms: shoulder and elbow. The right hand holds the paddle
  const arms = [-1, 1].map(s => {
    const shoulder = new THREE.Group(), elbow = new THREE.Group();
    shoulder.position.set(s * .2, 1.32, 0); elbow.position.y = -.22; body.add(shoulder); shoulder.add(elbow);
    limb([0, 0, 0], [0, -.2, 0], .062, shirt, shoulder); limb([0, 0, 0], [0, -.25, 0], .042, skin, elbow);
    put(new THREE.SphereGeometry(.052, 16, 12), skin, 0, -.29, 0, elbow);
    return { shoulder, elbow };
  });
  const [left, right] = arms, bat = makePaddle(); bat.position.set(0, -.3, -.035); bat.rotation.x = -1.55; right.elbow.add(bat);
  const legs = makeLegs(body, .09, .84, .35, .38, (hip, knee, ankle) => {
    limb([0, 0, 0], [0, -.24, 0], .085, shorts, hip); limb([0, -.2, 0], [0, -.35, 0], .052, skin, hip);
    limb([0, 0, 0], [0, -.31, 0], .05, skin, knee); put(new THREE.CylinderGeometry(.056, .056, .1, 18), white, 0, -.35, 0, knee);
    const shoe = put(new THREE.CapsuleGeometry(.05, .11, 6, 16), kicks, 0, -.055, -.045, ankle); shoe.rotation.x = Math.PI / 2;
    const sole = put(new THREE.CapsuleGeometry(.053, .12, 4, 16), white, 0, -.085, -.045, ankle); sole.rotation.x = Math.PI / 2; sole.scale.z = .5;
    for (const [y, z] of [[-.0065, -.052], [-.0065, -.076], [-.0065, -.1]]) { const lace = put(new THREE.CapsuleGeometry(.0055, .042, 3, 8), white, 0, y, z, ankle); lace.rotation.z = Math.PI / 2; }
  });
  const under = new THREE.Mesh(new THREE.CircleGeometry(.24, 28), new THREE.MeshBasicMaterial({ color: '#1c0f04', transparent: true, opacity: .35, depthWrite: false }));
  under.rotation.x = -Math.PI / 2; under.position.y = .01; root.add(under);
  for (const g of [body, head, bat, ...arms.flatMap(a => [a.shoulder, a.elbow]), ...legs.flatMap(l => [l.hip, l.knee, l.ankle])]) fuse(g);
  for (const g of [cut, tufts, long, curls, coils, sweat, cap1]) fuse(g);
  const tag = makeTag(); root.add(tag.sprite);
  root.traverse(o => o.layers.set(layer));
  // What you see of yourself when you look down: everything but the head, neck, arms and paddle
  if (layer === 2) for (const o of [under, ...body.children.filter(m => m.isMesh && m.material !== skin), ...legs.flatMap(l => [l.hip, l.knee, l.ankle]).flatMap(g => g.children.filter(m => m.isMesh))]) o.layers.enable(3);
  const was = { x: 0, z: 0, yaw: 0, t: 0 }, go = { f: 0, s: 0, m: 0, r: 0, p: 0 }; let busy = false;
  return {
    root, tag,
    // s: the picks from STYLE. plain: shirt color for someone who hasn't picked one
    wear(s, plain) {
      const top = s.shirt === null ? plain : COLORS[s.shirt][0];
      shirt.color.set(top); stripes.color.set(s.shirt === 9 ? RED : '#f4efe6'); shorts.color.set(COLORS[s.shorts][0]);
      kicks.color.set(s.shoes === null ? top : COLORS[s.shoes][0]); hat.color.set(COLORS[s.hat][0]);
      hair.color.set(HAIRS[s.hair][0]); skin.color.set(SKINS[s.skin][0]);
      cut.visible = s.cut === 0 || s.cut === 1 || s.cut === 4; coils.visible = s.cut === 4; tufts.visible = s.cut === 0 && s.wear !== 1; long.visible = s.cut === 1; curls.visible = s.cut === 2;
      for (const [g, k] of [[curls, .95], [coils, .76]]) if (s.wear === 1) g.scale.set(k, .62, k); else g.scale.set(1, 1, 1); coils.position.y = s.wear === 1 ? .05 : 0;      // squashed under a cap
      bat.userData.paint(s.paddle || 0); sweat.visible = s.wear === 0; cap1.visible = s.wear === 1;
      return top;
    },
    // Works out the steps from how the player moved since last time. swing: 0 to 1 just after a hit. ready: playing a match
    pose(x, z, yaw, pitch, swing = 0, ready = false) {
      const now = performance.now(), dt = Math.max(.001, Math.min(.5, (now - was.t) / 1000)), dx = x - was.x, dz = z - was.z;
      const spin = Math.atan2(Math.sin(yaw - was.yaw), Math.cos(yaw - was.yaw)) / dt, far = Math.hypot(dx, dz) > .9;    // far: just placed there
      const k = 1 - Math.exp(-12 * dt), sin = Math.sin(yaw), cos = Math.cos(yaw), lim = v => Math.max(-1, Math.min(1, v));
      const f = far ? 0 : lim((-sin * dx - cos * dz) / dt / SPEED), d = far ? 0 : lim((cos * dx - sin * dz) / dt / (ready ? 1.6 : SPEED));
      go.f += (f - go.f) * k; go.s += (d - go.s) * k; go.m += (Math.min(.5, Math.abs(spin) / 5) - go.m) * k; go.r += ((ready ? .38 : 0) - go.r) * k;
      const amp = Math.min(1, Math.hypot(go.f, go.s) + go.m);
      go.p += dt * (5 + 5.5 * amp) * Math.min(1, amp * 6);
      Object.assign(was, { x, z, yaw, t: now });
      root.position.set(x, 0, z); root.rotation.y = yaw; head.rotation.set(pitch * .6, 0, 0); tag.sprite.position.y = 1.9;
      body.position.y = legs.step(go.p, go.f, go.s, go.m, go.r);
      const a = Math.sin(go.p) * amp * (go.f < -.2 ? -1 : 1), idle = calm ? 0 : Math.sin(now / 900) * .05, w = ready ? 1 : 0;
      left.shoulder.rotation.set(a * .75 + idle + w * .35, 0, -.22 - w * .35 - Math.abs(go.s) * .25); left.elbow.rotation.x = .3 + amp * .8 + w * .8;
      right.shoulder.rotation.set(-a * .45 - idle + .05 + swing * .9, 0, .4 - swing * .5); right.elbow.rotation.x = 1.4 + a * .2 + idle - swing * .45;
      body.rotation.set(0, swing * .45 - a * .06, 0); for (const { ankle } of legs) ankle.scale.z = 1; under.position.z = 0;
      busy = amp > .03 || swing > .03;
    },
    // In the stands, facing the match table. The head turns with your look
    sit(p, yaw, pitch) {
      root.position.set(p.x, p.y, p.z); root.rotation.y = -Math.PI / 2; body.position.y = -.35; body.rotation.set(0, 0, 0); under.position.z = 0;
      head.rotation.set(pitch * .6, Math.max(-1.3, Math.min(1.3, Math.atan2(Math.sin(yaw + Math.PI / 2), Math.cos(yaw + Math.PI / 2)))), 0);
      for (const { hip, knee, ankle, s } of legs) { hip.rotation.set(Math.PI / 2, 0, s * .06); knee.rotation.x = -Math.PI / 2; ankle.rotation.set(0, 0, 0); ankle.scale.z = 1; }
      left.shoulder.rotation.set(.45, 0, -.1); left.elbow.rotation.x = .75; right.shoulder.rotation.set(.3, 0, .22); right.elbow.rotation.x = 1.25;
      tag.sprite.position.y = 1.5; Object.assign(was, { x: p.x, z: p.z, yaw: -Math.PI / 2, t: performance.now() }); busy = false;
    },
    // For looking down at yourself, until the next pose(). The body stays upright and the feet flat on the floor
    look(reach, back) {
      root.position.x += Math.sin(root.rotation.y) * back; root.position.z += Math.cos(root.rotation.y) * back;
      body.position.y -= .73 * (1 - Math.cos(reach)); under.position.z = -.73 * Math.sin(reach);
      for (const { hip, ankle, s } of legs) { hip.rotation.x += reach; ankle.rotation.x -= reach; ankle.rotation.y = -s * .16; ankle.scale.z = 1.45; }     // longer feet: from straight above they look short
    },
    moving: () => busy
  };
}

/* ---------- the bot ---------- */
function makeRobot(dotTex) {
  const root = new THREE.Group(), M = o => new THREE.MeshStandardMaterial({ roughness: .45, ...o });
  const shell = M({ color: '#f3ece0' }), red = M({ color: '#c81822' }), dark = M({ color: '#24262b', roughness: .5 });
  const body = new THREE.Group(); root.add(body);
  const put = (geo, mat, x, y, z, to = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  put(new THREE.CapsuleGeometry(.17, .3, 8, 28), shell, 0, .86, 0);
  put(new THREE.CylinderGeometry(.173, .173, .07, 32), red, 0, .84, 0);
  put(new THREE.CapsuleGeometry(.1, .1, 6, 24), dark, 0, .6, 0).rotation.z = Math.PI / 2;
  const legs = makeLegs(body, .1, .58, .25, .25, (hip, knee, ankle) => {
    put(new THREE.CylinderGeometry(.045, .04, .24, 18), dark, 0, -.12, 0, hip); put(new THREE.SphereGeometry(.055, 18, 14), red, 0, 0, 0, knee);
    put(new THREE.CylinderGeometry(.04, .055, .22, 18), shell, 0, -.13, 0, knee);
    const foot = put(new THREE.CapsuleGeometry(.055, .1, 6, 18), red, 0, -.03, .03, ankle); foot.rotation.x = Math.PI / 2; foot.scale.z = .85;
  });
  put(new THREE.CylinderGeometry(.045, .045, .1, 16), dark, 0, 1.21, 0);
  const head = new THREE.Group(); head.position.y = 1.39; body.add(head);
  const hs = new THREE.Mesh(new THREE.SphereGeometry(.2, 32, 24), shell); hs.scale.set(1.1, .8, .85); head.add(hs);
  for (const s of [-1, 1]) { const e = put(new THREE.CylinderGeometry(.055, .055, .05, 24), red, s * .215, 0, 0, head); e.rotation.z = Math.PI / 2; }
  put(new THREE.CylinderGeometry(.007, .007, .1, 8), dark, 0, .2, 0, head); put(new THREE.SphereGeometry(.024, 16, 12), red, 0, .26, 0, head);
  // Face screen, wrapped onto the head
  const faceTex = tex(512, 288, () => {});
  const f = new THREE.Mesh(new THREE.SphereGeometry(.204, 32, 20, Math.PI / 2 - .85, 1.7, Math.PI / 2 - .56, 1.12), new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false }));
  f.scale.set(1.1, .8, .87); head.add(f);
  const face = (level, mood = '') => {
    const x = faceTex.image.getContext('2d'); x.clearRect(0, 0, 512, 288);
    x.fillStyle = '#17181d'; x.beginPath(); x.roundRect(6, 6, 500, 276, 110); x.fill();
    x.fillStyle = x.strokeStyle = ['#ffd257', '#ffffff', '#ff4a40', '#ff9a1f', '#c35bff'][level]; x.lineWidth = 22; x.lineCap = 'round';
    for (const s of [-1, 1]) {
      const cx = 256 + s * 92;
      if (mood === 'glad') { x.beginPath(); x.arc(cx, 150, 40, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }
      else if (mood === 'sad') { x.beginPath(); x.moveTo(cx - 34, 140 + s * 8); x.lineTo(cx + 34, 140 - s * -8); x.stroke(); }
      else {
        x.beginPath(); x.ellipse(cx, 134, 27, 40, 0, 0, 7); x.fill();
        if (level >= 2) { x.save(); x.fillStyle = '#17181d'; x.beginPath(); x.moveTo(cx - 50, 134 - (s < 0 ? 62 : 6)); x.lineTo(cx + 50, 134 - (s < 0 ? 6 : 62)); x.lineTo(cx + 50, 60); x.lineTo(cx - 50, 60); x.fill(); x.restore(); }
      }
    }
    x.lineWidth = 14; x.beginPath();
    if (mood === 'sad') x.arc(256, 246, 34, Math.PI * 1.2, Math.PI * 1.8);
    else if (level >= 2 && !mood) { x.moveTo(226, 218); x.lineTo(286, 218); }
    else x.arc(256, 192, 36, Math.PI * .2, Math.PI * .8);
    x.stroke(); faceTex.needsUpdate = true;
  };
  const bat = makePaddle(); bat.rotation.order = 'YXZ'; root.add(bat);
  const bones = [dark, shell].map(m => { const o = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, 1, 14), m); root.add(o); return o; });
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(.045, 18, 14), red); root.add(elbow);
  const joint = new THREE.Mesh(new THREE.SphereGeometry(.052, 18, 14), red); root.add(joint);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(.045, 18, 14), shell); root.add(hand);
  // The free arm: swings as it steps and flies out on a hit
  const free = new THREE.Group(), fore = new THREE.Group(); free.position.set(.2, 1.04, .02); fore.position.y = -.2; body.add(free); free.add(fore);
  put(new THREE.SphereGeometry(.052, 18, 14), red, 0, 0, 0, free); put(new THREE.CylinderGeometry(.032, .032, .2, 14), dark, 0, -.1, 0, free);
  put(new THREE.SphereGeometry(.045, 18, 14), red, 0, 0, 0, fore); put(new THREE.CylinderGeometry(.032, .032, .2, 14), shell, 0, -.1, 0, fore); put(new THREE.SphereGeometry(.045, 18, 14), shell, 0, -.21, 0, fore);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(.75, .75), new THREE.MeshBasicMaterial({ map: dotTex, transparent: true, opacity: .7, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = .007; body.add(sh);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), e = new THREE.Vector3(), q = new THREE.Vector3(); let phase = 0, pace = 0;
  const bone = (m, p, r) => { m.position.copy(p).lerp(r, .5); m.scale.y = p.distanceTo(r); m.quaternion.setFromUnitVectors(up, q.copy(r).sub(p).normalize()); };
  return {
    root, face,
    // x, y, z: where the blade is. swing: 0 to 1 just after a hit
    pose(x, y, z, swing, now, dt) {
      const bx = Math.max(TABLE.x - .95, Math.min(TABLE.x + .95, x + .3)), v = (bx - body.position.x) * (1 - Math.exp(-10 * dt));
      pace += (Math.max(-1, Math.min(1, v / dt / 1.1)) - pace) * (1 - Math.exp(-12 * dt)); phase += dt * (5 + 7 * Math.abs(pace)) * Math.min(1, Math.abs(pace) * 6);
      // Knees bent and bouncing, ready for the next ball
      const sink = legs.step(phase, 0, pace, Math.abs(pace) * .5, -.3 - (calm ? 0 : Math.sin(now / 210) * .05));
      body.position.set(body.position.x + v, sink, .3);
      free.rotation.set(-.35 - swing * .5 + Math.sin(phase) * pace * .5, 0, .35 + swing * .7 + Math.abs(pace) * .3); fore.rotation.x = -.9 + swing * .4;
      body.rotation.z += (Math.max(-.16, Math.min(.16, -v / dt * .09)) - body.rotation.z) * .15;
      head.rotation.y = (x - bx) * .5;
      b.set(x, y - .115, z + swing * .1); hand.position.copy(b);
      bat.position.copy(b); bat.rotation.set(-swing * .35, 0, 0);
      a.set(-.19, 1.04, .02).applyMatrix4((body.updateMatrix(), body.matrix)); joint.position.copy(a);
      // Elbow hangs down and out, and straightens when the arm has to reach
      const len = a.distanceTo(b), drop = Math.sqrt(Math.max(0, .29 * .29 - len * len / 4));
      e.copy(a).lerp(b, .5); e.y -= drop * .9; e.x -= drop * .43; elbow.position.copy(e); bone(bones[0], a, e); bone(bones[1], e, b);
    }
  };
}

/* ---------- the TV: the color themes, readable from across the room ---------- */
function drawTV() {
  if (!world) return;
  const x = world.scr; x.fillStyle = '#35161a'; x.fillRect(0, 0, 1280, 720); x.textAlign = 'center';
  THEMES.forEach((t, i) => {
    const cx = 24 + i % 4 * 312, cy = 24 + (i >> 2) * 342, w = 296, h = 330, on = t.id === theme();
    x.fillStyle = on ? '#ffd257' : '#200b0e'; x.beginPath(); x.roundRect(cx, cy, w, h, 34); x.fill();
    t.dots.forEach((c, k) => { x.fillStyle = c; x.fillRect(cx + 16 + k * 132, cy + 18, 132, 212); });
    x.fillStyle = on ? '#35161a' : '#fff'; x.font = '76px "Lilita One", "Arial Black", sans-serif'; x.fillText(t.name, cx + w / 2, cy + 304);
  });
  world.tvTex.needsUpdate = true;
}

/* ---------- moving and looking ---------- */
const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 };
const vel = { x: 0, z: 0 }; let bob = 0;
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const blocked = (x, z) =>
  Math.abs(x) > W / 2 - BODY || Math.abs(z) > L / 2 - BODY ||
  solids.some(([a, b, c, d]) => Math.hypot(x - Math.max(a, Math.min(b, x)), z - Math.max(c, Math.min(d, z))) < BODY);
const sway = { x: 0, y: 0 };
const turn = (dx, dy, k) => {
  k *= set.look; if (set.invert) dy = -dy;
  sway.x = Math.max(-.12, Math.min(.12, sway.x + dx * k * .35)); sway.y = Math.max(-.12, Math.min(.12, sway.y + dy * k * .35));
  me.yaw -= dx * k; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - dy * k));
};
function walk(dt) {
  const on = (...c) => c.some(k => keys.has(k)) ? 1 : 0;
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - stick.y, s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + stick.x;
  if (seat >= 0) {                              // sitting: only your head moves. Walking off gets you up
    const push = Math.hypot(f, s); if (push < .2) settled = true; if (push > .6 && settled) standUp(); else f = s = 0;
  }
  const n = Math.max(1, Math.hypot(f, s)); f /= n; s /= n;
  const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), e = 1 - Math.exp(-12 * dt);
  vel.x += ((-sin * f + cos * s) * SPEED - vel.x) * e;
  vel.z += ((-cos * f - sin * s) * SPEED - vel.z) * e;
  // Each axis on its own, so you slide along walls and furniture
  if (seat >= 0) vel.x = vel.z = 0;
  else if (!blocked(me.x + vel.x * dt, me.z)) me.x += vel.x * dt; else vel.x = 0;
  if (seat < 0) if (!blocked(me.x, me.z + vel.z * dt)) me.z += vel.z * dt; else vel.z = 0;
  const v = Math.hypot(vel.x, vel.z); bob += v * dt * 5;
  const c = world.camera;
  c.position.set(me.x, EYE + (!set.bob ? 0 : Math.sin(bob) * .018 * v / SPEED), me.z);
  if (seat >= 0) c.position.set(SEATS[seat].x + .14, SEATS[seat].y + 1.28, SEATS[seat].z);
  c.rotation.set(me.pitch, me.yaw, 0);
  // Paddle sits at the lower right, trails a little behind your look, and bobs as you walk
  if (!set.bob) sway.x = sway.y = 0; else { const k = Math.exp(-9 * dt); sway.x *= k; sway.y *= k; }
  const amp = !set.bob ? 0 : v / SPEED, D = .4, half = D * Math.tan(c.fov * Math.PI / 360);
  world.paddle.position.set(Math.min(.245, half * c.aspect * .74) - sway.x * .25 + Math.cos(bob / 2) * .006 * amp, -half * .84 + sway.y * .25 + Math.sin(bob) * .005 * amp, -D);
  world.paddle.rotation.set(-.22 + sway.y, -.3 - sway.x, .34 - sway.x * .8);
}
function draw() {
  const { renderer, scene, camera, mirror, player } = world;
  camera.layers.set(0);
  // The field of view setting is for walking around. Matches and the customize view are framed for the normal one
  const fov = innerWidth < innerHeight ? 74 : match || $('dress').open || $('themes').open || $('shop').open ? NORMAL.fov : set.fov;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if ($('dress').open && !match) {              // customizing: look at your character in front of the clothes rack, right of the panel
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    player.pose(2.75, RACK_Z, Math.PI / 2 + Math.sin(performance.now() / 1400) * .55, 0);
    camera.position.set(.72, 1.08, RACK_Z); camera.rotation.set(-.07, -Math.PI / 2, 0); camera.setViewOffset(w, h, -w * .25, 0, w, h);
    camera.layers.enable(2); world.signs[2].visible = false; renderer.clear(); renderer.render(scene, camera); world.signs[2].visible = true;
    return;
  }
  if ($('shop').open && !match) {               // the paddle shop: the one you tapped turns in front of you, right of the panel
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight, g = world.sample, t = performance.now();
    if (g.userData.is !== shown) { g.userData.is = shown; g.userData.paint(shown); }
    g.position.set(0, -.1, -.62); g.rotation.set(0, calm ? 0 : Math.sin(t / 800) * .7, 0); camera.setViewOffset(w, h, -w * .25, 0, w, h);
    renderer.clear(); renderer.render(scene, camera); renderer.clearDepth();
    g.visible = true; world.paddle.visible = false; camera.layers.set(1); renderer.render(scene, camera); g.visible = false; world.paddle.visible = seat < 0; return;
  }
  for (const f of world.friends) if (f.root.visible) f.tag.size(camera.position.distanceTo(f.root.position));
  if ($('themes').open && !match) {             // picking a theme: look across the whole room, right of the panel
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    camera.position.set(.1, 1.6, 4.25); camera.rotation.set(-.1, calm ? 0 : Math.sin(performance.now() / 2600) * .16, 0); camera.setViewOffset(w, h, -w * .22, 0, w, h);
    mirror.update(renderer, scene, camera, false, themed); renderer.clear(); renderer.render(scene, camera); return;
  }
  if (camera.view?.enabled) { camera.clearViewOffset(); if (!match) walk(0); }
  if (!match) {
    if (seat >= 0) player.sit(SEATS[seat], me.yaw, me.pitch); else player.pose(me.x, me.z, me.yaw, me.pitch);
    // Arms and legs keep going a moment after you stop. Standing still, the mirror refreshes about 8 times a second
    const t = performance.now() | 0;
    mirror.update(renderer, scene, camera, false, player.moving() || world.friends.some(f => f.root.visible && f.moving()) ? t : t / 125 | 0);
  } else if (match.mirror !== true) {          // too far off to matter in a match, so it is drawn just once
    match.mirror = true; player.pose(TABLE.x, 4.05, 0, 0); mirror.update(renderer, scene, camera, true);
  }
  // Looking down shows your own body
  if (!match && me.pitch < -.25) {
    camera.layers.enable(3); if (seat < 0) room += ((blocked(me.x - Math.sin(me.yaw) * .24, me.z - Math.cos(me.yaw) * .24) ? .45 : 1) - room) * .2;
    if (seat < 0) player.look(REACH * room, BACK);
  }
  renderer.clear();
  renderer.render(scene, camera);
  renderer.clearDepth();
  camera.layers.set(1); renderer.render(scene, camera);
}
/* ---------- friends in your basement ---------- */
// Each phone sends where its player is about 20 times a second. A pal glides between those updates.
// pals: number in the room -> { id, seen, x, z, yaw, pitch, to, swing, style, name, badge, q: what we asked them, asked: what they asked us, f: their figure }
const pals = new Map(), lob = { on: false, host: false, theme: '', placed: false };      // theme: the room's, which everyone in it sees. placed: you've been put next to the others
const newPal = id => ({ id, seen: false, x: 0, z: 0, yaw: 0, pitch: 0, to: null, swing: 0, style: { ...STYLE }, name: '', badge: () => '', q: Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-'), asked: null, f: null });
const figure = p => p.f ||= world.friends.find(f => ![...pals.values()].some(q => q.f === f)) || world.newFriend();
function movePals(dt) {
  for (const p of pals.values()) movePal(p, figure(p), dt);
}
function movePal(p, f, dt) {
  if (match?.remote && p === rival) { f.root.visible = true; f.pose(match.bx + .3, match.BZ - .42, Math.PI, -.2, botSwing, true); return; }     // across the table
  const t = p.to; f.root.visible = p.seen && !(t.duel && (match || table && !atTable(p.id))); if (!f.root.visible) return;
  p.swing *= Math.exp(-6 * dt); const k = 1 - Math.exp(-11 * dt); p.pitch += (t.pitch - p.pitch) * k;
  p.yaw += Math.atan2(Math.sin(t.yaw - p.yaw), Math.cos(t.yaw - p.yaw)) * k;      // the short way round
  if (t.sit >= 0) { const c = SEATS[t.sit]; p.x = c.x; p.z = c.z; f.sit(c, p.yaw, p.pitch); return; }
  if (Math.hypot(t.x - p.x, t.z - p.z) > 1.5 || p.x < -W / 2) { p.x = t.x; p.z = t.z; }      // sat down, got up or started a match
  p.x += (t.x - p.x) * k; p.z += (t.z - p.z) * k;
  f.pose(p.x, p.z, p.yaw, p.pitch, p.swing, t.duel);
  // No walking through each other
  const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
  if (!match && seat < 0 && d < .55 && d > .001) { const x = p.x + dx / d * .55, z = p.z + dz / d * .55; if (!blocked(x, z)) { me.x = x; me.z = z; } }
}
// Whoever joins appears in front of the one who made the room, face to face
function standBy(t) {
  for (const far of [1.9, 1.4, 2.6, 1, 3.4]) for (const a of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
    const x = t.x - Math.sin(t.yaw + a) * far, z = t.z - Math.cos(t.yaw + a) * far;
    if (!blocked(x, z) && ![...pals.values()].some(p => p.seen && Math.hypot(p.x - x, p.z - z) < .6)) { Object.assign(me, { x, z, yaw: Math.atan2(x - t.x, z - t.z), pitch: -.08 }); vel.x = vel.z = 0; return; }
  }
}
/* ----- sitting in the stands ----- */
const taken = i => [...pals.values()].some(p => p.seen && p.to.sit === i);
// The free seat you're looking at, or the nearest one when you're looking away from the stands
function sitDown() {
  const fx = -Math.sin(me.yaw) * Math.cos(me.pitch), fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * Math.cos(me.pitch); let best = -1, low = Infinity;
  SEATS.forEach((p, i) => {
    if (taken(i)) return;
    const x = p.x - me.x, y = p.y + .6 - EYE, z = p.z - me.z, d = Math.hypot(x, y, z), c = fx < -.3 ? 1 - (x * fx + y * fy + z * fz) / d + d * .01 : d;
    if (c < low) { low = c; best = i; }
  });
  if (best < 0) return;
  seat = best; settled = false; vel.x = vel.z = 0; me.yaw = -Math.PI / 2; me.pitch = -.14; me.x = -W / 2 + BODY + .05; me.z = SEATS[best].z;
  world.paddle.visible = world.signs[1].visible = false;       // nothing in the way of the match
}
function standUp() { seat = -1; world.paddle.visible = world.signs[1].visible = true; if (blocked(me.x, me.z)) Object.assign(me, SPAWN); }
// Puts everyone's clothes on: you, your arm in a match, and your friends
function dress() {
  if (!world) return;
  const top = world.player.wear(style, TOPS[online.me]), { fist, fore, sleeve } = world.own.userData;
  sleeve.material.color.set(top); for (const m of [fist, fore]) m.material.color.set(SKINS[style.skin][0]);
  for (const p of pals.values()) figure(p).wear(p.style, TOPS[p.id]);
  world.paddle.userData.paint(style.paddle);
  $('bats').style.setProperty('--c', PADDLES[style.paddle].front);
  if (match?.remote) $('foe').textContent = foe();
  nameTags();
}
function nameTags() {
  if (!world) return;
  const v = voice.now(), level = (on, talk) => on ? talk ? 2 : 1 : 0;
  if (board.name) world.player.tag.set(set.names && board.name(), board.badge(), level(v.mic, v.talking));
  for (const p of pals.values()) { const t = voice.of(p.id); figure(p).tag.set(set.names && p.name, p.badge(), level(t.mic, t.talk)); }
  showGuests(); const names = [...pals.values()].map(who); online.crowd?.(names.length ? `In here with you: ${names.join(', ')} (${names.length + 1}/${online.MAX})` : '');
}
// Who's in your room, on the Online panel, with a Kick button for each. Only for the one who made it
let kickSure = null, kickTimer, guestsNow = '';
function showGuests() {
  const all = lob.host ? [...pals.values()] : [], now = JSON.stringify([kickSure, ...all.map(p => [p.id, who(p), p.badge()])]); if (now === guestsNow) return; guestsNow = now;
  $('guests').replaceChildren(...all.map(p => {
    const row = document.createElement('div'), name = document.createElement('span'), b = document.createElement('button'), ask = kickSure === p.q; row.setAttribute('role', 'listitem'); name.textContent = who(p);
    b.type = 'button'; b.textContent = ask ? 'Sure?' : 'Kick'; b.classList.toggle('sure', ask); b.setAttribute('aria-label', `${b.textContent} ${who(p)}`);
    b.addEventListener('click', () => { clearTimeout(kickTimer); if (ask) { kickSure = null; online.kick(p.id); } else { kickSure = p.q; kickTimer = setTimeout(() => { kickSure = null; showGuests(); }, 3000); showGuests(); } });
    row.append(name); if (p.badge()) row.append(badgeImg(p.badge(), 20)); row.append(b); return row;
  }));
}
// Your basement's theme. In a room everyone sees the same one: the host's, until someone picks another
const THEME_KEY = 'pong-duels-theme'; let myTheme = THEMES[0].id;
const isTheme = id => THEMES.some(t => t.id === id), theme = () => lob.on && lob.theme || myTheme;
try { const t = localStorage.getItem(THEME_KEY); if (isTheme(t)) myTheme = t; } catch {}
let themed = '';
function showTheme() {
  [...$('themeList').children].forEach((b, i) => b.setAttribute('aria-pressed', THEMES[i].id === theme()));
  if (!world || themed === theme()) return;
  themed = theme(); world.setTheme(themed); drawTV(); if (match) match.mirror = false;
}
function pickTheme(id) {
  if (lob.on) { lob.theme = id; online.all({ t: 'theme', id }); }
  if (!lob.on || lob.host) { myTheme = id; try { localStorage.setItem(THEME_KEY, id); } catch {} }      // a guest only changes the room, not their own basement
  showTheme();
}
// While a friend is in the room, the Bot table is the Play table
function lobby(on) { if (world) { world.tables[0].name = on ? 'Play' : 'Bot'; tableSign(); } }

/* ----- who plays at the Play table -----
   The phone that made the room decides, so two matches never start at once: anyone asks it, and it tells everybody who plays.
   table: the match going on, { a, b, n }. a stands at the near end, b across. n counts the matches in this room.
   The others see it from a's phone, which sends them the ball about 20 times a second. */
let table = null, rival = null, count = 0, early = [], shows = [], score = [0, 0], tally = null;      // early: words from a match we haven't been told about yet. shows: the last few moments of the match we're watching
const atTable = id => !!table && (table.a === id || table.b === id), nameOf = id => id === online.me ? 'You' : who(pals.get(id));
function askFor(id) { if (lob.host) decide(0, id); else online.send(0, { t: 'ask', vs: id }); }
function decide(from, vs) {                   // only on the phone that made the room
  const here = id => id === 0 || pals.has(id);
  if (!here(from) || !here(vs) || from === vs || atTable(from)) return;
  if (table) { if (from) online.send(from, { t: 'taken' }); else tableTaken(); return; }
  const d = { t: 'duel', a: from, b: vs, n: count + 1 }; online.all(d); setTable(d);
}
function tableTaken() {
  if (match?.remote && match.phase !== 'over') return;
  const text = table ? `${nameOf(table.a)} and ${nameOf(table.b)} are playing. You're next!` : 'The table is taken'; if ($('over').open) $('overNote').textContent = text; else call(text, 1800);
}
function setTable({ a, b, n }) {
  if (!Number.isInteger(n) || n <= count || a === b || ![a, b].every(id => id === online.me || pals.has(id))) return;
  count = n; table = { a, b, n }; shows = []; score = [0, 0]; tally = null; tableSign(); if ($('vs').open) $('vs').close();
  if (a !== online.me && b !== online.me) return;
  rival = pals.get(a === online.me ? b : a); startDuo(a === online.me);
  for (const [id, m] of early.splice(0)) if (id === rival.id && m.n === n) match?.receive(m);
}
function freeTable(n) { if (table?.n !== n) return; table = null; shows = []; if (world && !match) world.ball.visible = world.dot.visible = false; tableSign(); }
// Over the table: the score while others play, with the player on your right on the right
function tableSign() {
  if (!world) return; const watching = table && !atTable(online.me), [a, b] = score;
  const text = watching ? me.x < TABLE.x ? `${b} - ${a}` : `${a} - ${b}` : world.tables[0].name; if (world.signs[0].userData.says !== text) { world.signs[0].userData.says = text; world.signs[0].userData.write(text); world.signs[0].scale.setScalar(watching ? 1.35 : 1); }
}
// The ball of a match you're watching, shown a blink late so it moves smoothly
function watch(now) {
  const { ball, dot } = world; if (match || !table || atTable(online.me) || !shows.length) { if (!match) ball.visible = dot.visible = false; return; }
  const t = now - 110; while (shows.length > 2 && shows[1].at <= t) shows.shift();
  const p = shows[0], q = shows[1] || p, k = q.at > p.at ? Math.max(0, Math.min(1, (t - p.at) / (q.at - p.at))) : 0, [x, y, z] = p.b.map((v, i) => v + (q.b[i] - v) * k);
  ball.visible = true; ball.layers.set(0); ball.position.set(x, y, z); ball.material.color.set(p.s ? ABILITIES[p.s].color : '#fff6e2'); ball.material.opacity = p.g ? .5 : 1;
  const over = Math.abs(x - TABLE.x) < TABLE.w / 2 && Math.abs(z - TABLE.z) < TABLE.l / 2;
  dot.position.set(x, over ? TABLE.h + .003 : .009, z); dot.scale.setScalar(1 + Math.max(0, y - TABLE.h) * .8); dot.visible = y > (over ? TABLE.h : 0);
  if (!tally) tally = p.c; else if (p.c.some((v, i) => v !== tally[i])) {
    const far = Math.min(1, Math.hypot(me.x - x, me.z - z) / 5), side = Math.max(-1, Math.min(1, ((x - me.x) * Math.cos(me.yaw) - (z - me.z) * Math.sin(me.yaw)) / 2));
    p.c.forEach((v, i) => { if (v !== tally[i]) sound.play(i < 1 ? 'hit' : 'bounce', { far, pan: side, force: .7 }); }); tally = p.c;
  }
  if (p.y[0] !== score[0] || p.y[1] !== score[1]) score = p.y; tableSign();
}
function startDuo(first) {
  seat >= 0 && standUp();
  if (!playing) start(false);
  if (!world) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close(d.id === 'over' ? 'again' : '');
  document.exitPointerLock?.(); Object.assign(stick, { id: null, x: 0, y: 0 }); look.id = null; $('stick').style.display = 'none';
  const { id } = rival, { n } = table; startMatch(null, { first, send: m => online.send(id, { t: 'm', ...m, n }) });
  match.n = n; match.a = first; match.count = [0, 0];
}
function showVs() {
  $('vsL').replaceChildren(...[...pals.values()].map(p => {
    const b = document.createElement('button'), name = document.createElement('span'), go = document.createElement('i'); b.type = 'button'; name.textContent = who(p); go.textContent = 'Play';
    b.append(name); if (p.badge()) b.append(badgeImg(p.badge(), 24)); b.append(go); b.addEventListener('click', () => { sound.wake(); $('vs').close(); askFor(p.id); }); return b;
  }));
}
function wantPlay() { if (table) tableTaken(); else if (pals.size > 1) { showVs(); $('vs').showModal(); } else for (const id of pals.keys()) askFor(id); }

/* ----- people coming and going ----- */
online.onOpen = host => {
  Object.assign(lob, { on: true, host, theme: host ? myTheme : '', placed: host }); count = 0; early = [];
  world?.openStands(true); dress();
};
online.onJoin = (id, fresh) => {
  const p = newPal(id); pals.set(id, p); if (world) figure(p).root.visible = false;
  dress(); lobby(true); online.send(id, { t: 'style', style }); online.send(id, { t: 'who', q: p.q });
  if (lob.host) { online.send(id, { t: 'theme', id: lob.theme }); if (table) online.send(id, { t: 'duel', ...table }); }
  if ($('vs').open) showVs();
  // Says who it is once their name is in, which takes a blink. Phones that don't send one get the plain words
  p.greet = () => {
    p.greet = null; if (id === 0) $('inText').textContent = p.name ? `You're in ${p.name}'s room.` : "You're in your friend's room.";
    if (fresh) call(`${who(p)} joined!`, 1600); else if (id === 0) call(p.name ? `You're in ${p.name}'s room!` : "You're in!", 1600);
  };
  setTimeout(() => { if (pals.get(id) === p) p.greet?.(); }, 1500);
};
online.onLine = (id, on) => { if (on) voice.start(id, online.me < id); else voice.stop(id); };
// A player's name, for messages. foe: short, for the score
const who = p => p?.name || 'Your friend', foe = () => match?.remote ? rival?.name || 'Friend' : 'Bot';
voice.friend = id => who(pals.get(id));
// Tells your friends your name, once they've asked and again when you change it
function sayName() { if (board.hello) for (const p of pals.values()) { const q = p.asked; if (q !== null) board.hello(q).then(m => { if (p.asked === q && pals.get(p.id) === p) online.send(p.id, { t: 'name', ...m }); }, () => {}); } }
function goodbye(p) {
  pals.delete(p.id); voice.stop(p.id); if (p.f) { p.f.root.visible = false; p.f.tag.set(''); }
  if (match?.remote && rival === p) { if (match.phase === 'over') $('again').hidden = true; else endMatch(); }
  if (atTable(p.id)) freeTable(table.n);
}
online.onLeave = (id, kicked) => {
  const p = pals.get(id); if (!p) return;
  goodbye(p); call(`${who(p)} ${kicked ? 'got kicked' : 'left'}`, 1600); if (!pals.size) lobby(false); dress();
  if ($('vs').open) { if (pals.size) showVs(); else $('vs').close(); }
};
online.onClose = lost => {
  const host = pals.get(0); lob.on = lob.host = false; for (const p of [...pals.values()]) goodbye(p);
  if ($('vs').open) $('vs').close();
  if (table) freeTable(table.n); if (seat >= 0) standUp(); world?.openStands(false); lobby(false); lob.theme = ''; showTheme(); dress();
  if (lost === 'kicked') call('You got kicked from the room', 2500); else if (lost && host) call(`${who(host)} left`, 1600);
};
online.onData = (id, m) => {
  const p = pals.get(id); if (!m || !p) return;
  if (m.t === 'at') { placeAt(p, m); return; }
  if (m.t === 'live') {
    const ok = (a, n) => Array.isArray(a) && a.length === n && a.every(v => Number.isFinite(v) && Math.abs(v) < 1e4);
    if (table?.n !== m.n || table.a !== id || !ok(m.b, 3) || !ok(m.c, 2) || !ok(m.y, 2)) return;
    shows.push({ at: performance.now(), b: m.b, c: m.c, y: m.y, g: m.g === true, s: typeof m.s === 'string' && Object.hasOwn(ABILITIES, m.s) ? m.s : null }); if (shows.length > 30) shows.shift(); return;
  }
  if (m.t === 'm') { if (match?.remote && p === rival && m.n === match.n) match.receive(m); else if (m.n > count && early.length < 40) early.push([id, m]); return; }
  if (m.t === 'ask') { if (lob.host) decide(id, m.vs); return; }
  if (m.t === 'taken') { if (!id) tableTaken(); return; }
  if (m.t === 'duel') { if (!id) setTable(m); return; }
  if (m.t === 'done') {
    if (!atTable(id)) return;
    if (m.quit && match?.remote && p === rival && match.n === m.n && match.phase !== 'over') { endMatch(); call(`${who(p)} quit the match`, 1600); }
    freeTable(m.n); return;
  }
  if (m.t === 'style') { p.style = tidyStyle(m.style); dress(); return; }
  if (m.t === 'theme') { if (isTheme(m.id)) { lob.theme = m.id; showTheme(); } return; }
  if (m.t === 'voice') { voice.take(id, m); return; }
  if (m.t === 'who') { p.asked = m.q; sayName(); return; }
  if (m.t === 'name') board.meet?.(m, p.q).then(r => { if (r && pals.get(id) === p) { Object.assign(p, r); dress(); p.greet?.(); if ($('vs').open) showVs(); } }, () => {});
};
// Where a friend is standing, sitting or playing
function placeAt(p, m) {
  if (![m.x, m.z, m.yaw, m.pitch].every(Number.isFinite)) return;
  const lim = (n, a) => Math.max(-a, Math.min(a, n)), sit = Number.isInteger(m.sit) && SEATS[m.sit] ? m.sit : -1;
  p.to = { x: lim(m.x, W / 2 - BODY), z: lim(m.z, L / 2 - BODY), yaw: m.yaw % (2 * Math.PI), pitch: lim(m.pitch, 1.5), duel: m.duel === true, sit };
  if (m.hits !== p.hits) { if (p.seen) p.swing = 1; p.hits = m.hits; }
  if (sit >= 0 && sit === seat && p.id < online.me) sitDown();         // two sat down on the same seat at once: one moves over
  if (!p.seen) Object.assign(p, { x: p.to.x, z: p.to.z, yaw: p.to.yaw, pitch: p.to.pitch, seen: true, swing: 0 });
  if (!p.id && !lob.placed) { lob.placed = true; if (!match) standBy(sit >= 0 ? { ...p.to, yaw: -Math.PI / 2 } : p.to); }
}
setInterval(() => {
  if (!pals.size) return;
  const duel = match?.remote ? rival?.id : undefined;
  if (duel !== undefined) {
    online.send(duel, { t: 'm', k: 'p', x: match.px, n: match.n }); if (pals.size < 2) return;
    const b = match.ball; if (match.a) online.all({ t: 'live', n: match.n, b: [b.x, b.y, b.z], s: match.phase === 'rally' ? match.shot : null, g: b.ghost && match.phase === 'rally', c: match.count, y: [match.you, match.bot] }, duel);
  }
  // Whoever joins stays unseen until they've been placed next to the others
  if (!lob.placed) return;
  const far = duel !== undefined && !match.a, x = match ? match.px - .3 : me.x, z = match ? match.PZ + .45 : me.z;       // far: across the table, as the others see it
  online.all(match ? { t: 'at', x: far ? 2 * TABLE.x - x : x, z: far ? 2 * TABLE.z - z : z, yaw: far ? Math.PI : 0, pitch: -.2, duel: true, hits } : { t: 'at', x: me.x, z: me.z, yaw: me.yaw, pitch: me.pitch, sit: seat, hits }, duel);
}, 50);

let last = 0;
// If the phone can't keep up, draw slightly less sharp. If that doesn't help (a phone in Low Power Mode
// is held to 30 frames a second whatever we do), put the sharpness back and stop trying.
const pace = { n: 0, sum: 0, before: 0, ratio: 0, done: false };
function keepPace(ms) {
  if (pace.done || ms > 250) return;
  pace.sum += ms; if (++pace.n < 45) return;
  const avg = pace.sum / pace.n, r = world.renderer; pace.n = pace.sum = 0;
  if (pace.before && avg > pace.before * .93) { r.setPixelRatio(pace.ratio); pace.done = true; return; }
  const now = r.getPixelRatio();
  if (avg < 19 || now <= .9) { pace.before = 0; return; }
  pace.before = avg; pace.ratio = now; r.setPixelRatio(Math.max(.9, now * .82));
}
function frame(now) {
  if (!playing) return;
  if (last) keepPace(now - last);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (match) duel(dt, now); else walk(dt);
  movePals(dt); watch(now);
  // Table button: named after the table you're at. On within 1 m of its edge, off past 1.15 m so it doesn't flicker
  const mb = $('match'), on = mb.classList.contains('near');
  const [gap, name] = seat >= 0 ? [0, 'Stand'] : world.tables.filter(t => !t.off).map(({ name, area: [a, b, c, d] }) =>
    [Math.hypot(me.x - Math.max(a, Math.min(b, me.x)), me.z - Math.max(c, Math.min(d, me.z))) - (on && mb.textContent === name ? .15 : 0), name]).sort((p, q) => p[0] - q[0])[0];
  if (gap < 1 && mb.textContent !== name) mb.textContent = name;
  mb.classList.toggle('near', !match && gap < 1);
  // The signs turn to face you and drift gently up and down
  const eye = world.camera.position;
  for (const sg of world.signs) {
    sg.rotation.y = Math.atan2(eye.x - sg.position.x, eye.z - sg.position.z);
    sg.position.y = sg.userData.y || 1.86; if (!calm) sg.position.y += Math.sin(now / 900 + sg.position.x) * .025;
  }
  draw();
  requestAnimationFrame(frame);
}

/* ---------- the match ---------- */
let match = null, big = 1, hits = 0, swing = 0, botSwing = 0, camX = 0, callTimer;
const pad = { id: null, x: 0, y: 0, t: 0, moved: 0, up: 0 }, tmp = window.THREE ? new THREE.Vector3() : null;
const upright = matchMedia('(orientation: portrait) and (pointer: coarse)');
const GOALS = [3, 5, 10, 15, 20, 25], SLOT = [3, 0, 1, 2, 4, 5], KEY = 'pong-duels-record';
// d: draws from when matches were timed. bestTo: best score for each goal, at the place SLOT gives (5, 10 and 15 came first)
let rec = { w: 0, d: 0, l: 0, online: 0, extreme: 0, bestTo: [null, null, null] };
try { const r = JSON.parse(localStorage.getItem(KEY)); if (r) rec = { ...rec, ...r }; } catch {}
const num = (n, w) => `${n} ${w[n === 1 ? 0 : 1]}`;
// Your level comes from all your wins, bot and online. Level 2 takes 1 win, level 3 takes 2 more, level 4 takes 3 more, and so on
function myLevel() {
  const wins = rec.w + rec.online, n = Math.floor((1 + Math.sqrt(1 + 8 * wins)) / 2);
  return { n, got: wins - n * (n - 1) / 2, need: n };
}
function showLevel() { const { n, got, need } = myLevel(); $('lvlN').textContent = n; $('lvlBar').style.width = got / need * 100 + '%'; $('lvlWins').textContent = `${got}/${need} ${need === 1 ? 'win' : 'wins'}`; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch {} };
// After a match: did this win move you up?
function sayLevel(before) {
  const { n, got, need } = myLevel(), left = need - got; showLevel();
  $('overLvl').textContent = n > before ? `Level up! You're lvl ${n}` : `Lvl ${n}. ${left} more ${left === 1 ? 'win' : 'wins'} to lvl ${n + 1}`; $('overLvl').classList.toggle('up', n > before);
}
function showRecord() {
  const b = rec.bestTo[SLOT[choice.goal]];
  $('best').textContent = b ? `Best: ${b[0]}\u2013${b[1]}` : 'No best yet';
  $('record').textContent = `Record: ${num(rec.w, ['win', 'wins'])} \u00b7 ${rec.d ? `${num(rec.d, ['draw', 'draws'])} \u00b7 ` : ''}${num(rec.l, ['loss', 'losses'])}`;
}
function call(text, ms = 1100) { $('call').textContent = text; $('call').classList.add('on'); clearTimeout(callTimer); callTimer = setTimeout(() => $('call').classList.remove('on'), ms); }
const DUO_GOAL = 5;
function startMatch(from, remote = null) {
  const level = remote ? 1 : choice.level, target = remote ? DUO_GOAL : GOALS[choice.goal];
  match = createMatch({ size: perk().size,
    target, level, you: from?.you, bot: from?.bot, remote,
    on(type, who, why) {
      const b = match?.ball;
      if (b && (type === 'hit' || type === 'bounce' || type === 'net' || type === 'floor'))
        sound.play(type, { far: Math.max(0, Math.min(1, (match.PZ - b.z) / (match.PZ - match.BZ))), pan: (b.x - TABLE.x) * .5, force: type === 'hit' && who === 'you' ? .75 + .25 * match.power : type === 'floor' ? .7 : 1 });
      if (match?.count && (type === 'hit' || type === 'bounce')) match.count[type === 'hit' ? 0 : 1]++;
      if (type === 'hit') { $('call').classList.remove('on'); if (who === 'you') { swing = 1; hits++; if (why !== undefined) charge(why); } else botSwing = 1; world.robot.face(level); }
      if (type === 'serve') { world.robot.face(level); if (who === 'you') call('Tap to serve', 4000); else call(`${foe()}'s serve`, 800); }
      if (type === 'point') {
        call(why === 'out' ? (who === 'you' ? `${foe()} hit it out!` : 'Out!') : why === 'net' ? 'Net!' : who === 'you' ? 'Your point!' : `${foe()}'s point`);
        world.robot.face(level, who === 'bot' ? 'glad' : 'sad');
      }
      if (type === 'over') finish();
    }
  });
  match.goal = choice.goal; $('clock').textContent = `First to ${target}`;
  Object.assign(pad, { id: null, up: 0 }); swing = botSwing = 0; camX = 0;
  keys.clear(); world.robot.face(level);
  document.body.classList.add('duel'); $('back').textContent = 'Quit';
  for (const o of [world.ball, world.dot, world.own]) o.visible = true;
  world.fire.reset(!!LEVELS[match.level].perfect && !remote); world.robot.root.visible = !remote; $('foe').textContent = foe(); setSkills();
  for (const g of world.signs) g.visible = false;
  hint(touch ? 'Drag to move your paddle. Swipe up as you hit for more power' : 'Move the mouse to move your paddle. Flick up as you hit for more power', 3000);
  call('Get ready', 1300);
}
function endMatch() {
  if (match?.remote && match.phase !== 'over') { online.all({ t: 'done', n: match.n, quit: true }); freeTable(match.n); }
  match = null; world.fire.reset(false); document.body.classList.remove('duel'); $('back').textContent = 'Menu'; $('call').classList.remove('on'); $('tip').classList.add('off');
  for (const o of [world.ball, world.dot, world.robot.root, world.own]) o.visible = false; world.paddle.scale.setScalar(big = 1);
  for (const g of world.signs) g.visible = true; keys.clear();
}
// Puts the match on the leaderboard and says so. level: null for a match against a friend
function sayBoard(won, level) {
  const gain = won ? pointsFor(level) : 0, line = !board.hosted || board.owner?.() ? '' : gain ? `+${gain} leaderboard ${gain === 1 ? 'point' : 'points'}` : 'Win to earn leaderboard points';
  $('overBoard').textContent = line;
  board.add(won ? 'w' : 'l', level).then(ok => { if (!ok && gain && board.hosted && $('overBoard').textContent === line) $('overBoard').textContent = "This win couldn't be saved to the leaderboard"; });
}
function finish() {
  const { you, bot, goal, target, level } = match, won = you > bot, before = myLevel().n;
  $('again').hidden = !!match.remote && !pals.has(rival.id);
  if (match.remote) { online.all({ t: 'done', n: match.n }); freeTable(match.n);                          // friend matches count for your level and the leaderboard, not for the bot record
    $('overT').textContent = won ? 'You win!' : `${foe()} wins`;
    $('final').textContent = `${you}\u2013${bot}`; $('overNote').textContent = `Online match, first to ${target}`; sayBoard(won, null);
    if (won) { rec.online++; save(); } sayLevel(before); payOut(matchCoins(you, won, null, target));
    $('call').classList.remove('on'); $('over').showModal(); return;
  }
  rec[won ? 'w' : 'l']++; if (won && LEVELS[level].name === 'Extreme') rec.extreme++;
  const b = rec.bestTo[SLOT[goal]], best = !b || you - bot > b[0] - b[1];
  if (best) rec.bestTo[SLOT[goal]] = [you, bot];
  save(); sayLevel(before); payOut(matchCoins(you, won, level, target)); showRecord(); world.robot.face(level, won ? 'sad' : 'glad');
  $('overT').textContent = won ? 'You win!' : 'Bot wins';
  $('final').textContent = `${you}\u2013${bot}`;
  $('overNote').textContent = `${LEVELS[level].name}, first to ${target}${best && b ? '. New best!' : ''}`;
  sayBoard(won, level);
  $('call').classList.remove('on'); $('over').showModal();
}
const armA = tmp && new THREE.Vector3(), armB = tmp && new THREE.Vector3(), armC = tmp && new THREE.Vector3(), UP = tmp && new THREE.Vector3(0, 1, 0);
function moveOwnArm(p) {
  const { fist, fore, sleeve } = world.own.userData;
  const lay = (m, from, to) => { m.position.copy(from).lerp(to, .5); m.scale.y = from.distanceTo(to); m.quaternion.setFromUnitVectors(UP, tmp.copy(from).sub(to).normalize()); };
  armA.set(0, -.03, 0).applyEuler(p.rotation).add(p.position); fist.position.copy(armA);
  // The shoulder stays by your side; the elbow sits between it and the hand, low and outside
  armC.set(.24, -.42, .02); armB.copy(armA).lerp(armC, .52); armB.x += .07; armB.y -= .1;
  lay(fore, armB, armA); lay(sleeve, armC, armB);
}
function duel(dt, now) {
  const m = match, { camera: c, paddle: p, ball, dot, robot } = world;
  const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  m.aim += side * 2.4 * dt;
  pad.up *= Math.exp(-5 * dt); m.power = Math.min(1, Math.max(pad.up / 1.6, keys.has('KeyW') || keys.has('ArrowUp') ? .8 : 0));
  if (m.remote || !upright.matches) m.step(dt);            // a friend's match can't be paused
  if (m.remote && m.quiet > 5) call(`Waiting for ${rival?.name || 'your friend'}\u2026`, 400);
  $('sYou').textContent = m.you; $('sBot').textContent = m.bot;
  // Camera stands behind your end and leans with the paddle
  camX += ((m.px - TABLE.x) * .4 - camX) * (1 - Math.exp(-8 * dt));
  c.position.set(TABLE.x + camX, 1.5, 4.3); c.rotation.set(-.27, 0, 0); c.updateMatrixWorld();
  // The paddle is drawn meeting the ball, even when you catch it with the edge
  const near = m.ball.vz > 0 && m.phase === 'rally' ? Math.max(0, 1 - Math.abs(m.ball.z - m.PZ) / .5) : 0;
  const px = m.px + Math.max(-.12, Math.min(.12, m.ball.x - m.px)) * (Math.abs(m.ball.x - m.px) < LEVELS[m.level].reach * perk().size * (m.armed === 'giant' ? 1.9 : 1) ? near : 0);
  swing *= Math.exp(-7 * dt); botSwing *= Math.exp(-7 * dt);
  big += ((m.armed === 'giant' ? 1.7 : 1) * (1 + (perk().size - 1) * .6) - big) * (1 - Math.exp(-12 * dt)); p.scale.setScalar(big);
  p.rotation.set(.27 - swing * .5, -.1, Math.max(-.5, Math.min(.5, .25 - (m.px - TABLE.x) * .35 - m.pvx * .06)));
  tmp.set(0, .118 * big, 0).applyEuler(p.rotation);
  const w = new THREE.Vector3(px, m.py, m.PZ + .02 - swing * .12); c.worldToLocal(w); p.position.copy(w).sub(tmp);
  moveOwnArm(p);
  // The ball takes the color of the ability on it. A ghost ball fades, most of all for the one who has to hit it
  const look = ball.material, theirs = m.ball.vz > 0; look.color.set(m.shot && m.phase === 'rally' ? ABILITIES[m.shot].color : '#fff6e2');
  look.opacity = m.ball.ghost && m.phase === 'rally' ? theirs ? .22 : .5 : 1;
  const b = m.ball; ball.position.set(b.x, b.y, b.z); ball.layers.set(b.z > m.PZ - .1 && m.phase !== 'serve' ? 1 : 0);
  const lit = world.fire.points.visible && theirs && m.phase === 'rally'; if (lit) look.color.set('#ffd23c');
  world.fire.step(dt, ball.position, lit);
  if (m.phase === 'serve' || m.phase === 'ready') ball.layers.set(1);
  if (b.z < 1) ball.layers.set(0);
  const over = Math.abs(b.x - TABLE.x) < TABLE.w / 2 && Math.abs(b.z - TABLE.z) < TABLE.l / 2;
  dot.position.set(b.x, over ? TABLE.h + .003 : .009, b.z); dot.scale.setScalar(1 + Math.max(0, b.y - TABLE.h) * .8);
  dot.visible = b.y > (over ? TABLE.h : 0);
  if (!m.remote) robot.pose(m.bx, m.by, m.BZ, botSwing, now, Math.max(dt, .001));
}
function padDown(e) {
  if (pad.id !== null && e.pointerType !== 'mouse') return;
  Object.assign(pad, { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0 });
}
function padMove(e) {
  const mouse = e.pointerType === 'mouse';
  if (!mouse && e.pointerId !== pad.id) return;
  const dx = e.clientX - pad.x, dy = e.clientY - pad.y, dt = Math.max(4, e.timeStamp - pad.t) / 1000;
  if (mouse) match.aim = TABLE.x + (e.clientX / innerWidth - .5) * 2.3 * set.paddle; else match.aim += dx / innerHeight * 1.5 * set.paddle;
  pad.moved += Math.hypot(dx, dy);
  const v = -dy / innerHeight / dt; if (v > pad.up && dt < .2) pad.up += (v - pad.up) * .5;
  Object.assign(pad, { x: e.clientX, y: e.clientY, t: e.timeStamp });
}
function padUp(e) {
  sound.wake();   // phones pause sound after a call or an app switch
  if (e.pointerId !== pad.id) return;
  pad.id = null; if (pad.moved < 14 || pad.up > .8) match.serve();
}

function controls(cv) {
  const lock = () => { try { const p = cv.requestPointerLock?.(); p?.catch?.(() => {}); } catch {} };
  cv.addEventListener('pointerdown', e => {
    cv.focus({ preventScroll: true });
    if (match) { padDown(e); try { cv.setPointerCapture(e.pointerId); } catch {} return; }
    if (e.pointerType === 'mouse' && !document.pointerLockElement) lock();
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && stick.id === null) {
      Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY });
      $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
    } else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    try { cv.setPointerCapture(e.pointerId); } catch {}
  });
  cv.addEventListener('pointermove', e => {
    if (match) return padMove(e);
    if (document.pointerLockElement) return;
    if (e.pointerId === stick.id) {
      let x = (e.clientX - stick.ox) / 55, y = (e.clientY - stick.oy) / 55; const n = Math.max(1, Math.hypot(x, y));
      stick.x = x / n; stick.y = y / n;
      $('stick').firstElementChild.style.transform = `translate(${stick.x * 40}px,${stick.y * 40}px)`;
    } else if (e.pointerId === look.id) { turn(e.clientX - look.x, e.clientY - look.y, .005); look.x = e.clientX; look.y = e.clientY; }
  });
  const up = e => {
    if (match) return padUp(e);
    if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; }
    if (e.pointerId === look.id) look.id = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  document.addEventListener('mousemove', e => { if (playing && !match && document.pointerLockElement === cv) turn(e.movementX, e.movementY, .0022); });
  addEventListener('keydown', e => { if (playing && !document.querySelector('dialog[open]') && MOVE.includes(e.code) && !e.ctrlKey && !e.metaKey) { keys.add(e.code); e.preventDefault(); }
    if (match && e.code === 'Space' && e.target === cv) { match.serve(); e.preventDefault(); } });
  // E does whatever the button in the corner does
  addEventListener('keydown', e => {
    if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !playing || match || document.querySelector('dialog[open]') || !$('match').classList.contains('near')) return;
    e.preventDefault(); $('match').click();
  });
  // P: the paddle shop
  addEventListener('keydown', e => { if (e.code === 'KeyP' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && playing && !match && !document.querySelector('dialog[open]')) $('bats').click(); });
  // B: the owner's ban hammer
  addEventListener('keydown', e => { if (e.code === 'KeyB' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && playing && !match && !$('hammer').hidden && !document.querySelector('dialog[open]')) { e.preventDefault(); $('hammer').click(); } });
  // M: your mic. N: mute your friend
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !playing || !canTalk || document.querySelector('dialog[open]')) return;
    if (e.code === 'KeyM') $('mic').click(); else if (e.code === 'KeyN') $('hush').click();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  return lock;
}

let lock, tipTimer;
// A short note at the bottom. It never stays long
function hint(text, ms = 2500) { $('tip').textContent = text; $('tip').classList.remove('off'); clearTimeout(tipTimer); tipTimer = setTimeout(() => $('tip').classList.add('off'), ms); }
document.body.classList.toggle('pc', !touch);
// Back to the game after a panel closes. On a computer the mouse goes straight back to looking around
function resume() { if (!world) return; world.renderer.domElement.focus({ preventScroll: true }); if (playing && !match && !touch && !document.querySelector('dialog[open]')) lock(); }
function start(fromClick) {
  if (playing) return;
  try {
    if (!world) { world = build(); lock = controls(world.renderer.domElement); dress(); sharpness(); showTheme(); document.fonts?.load('76px "Lilita One"').then(drawTV, () => {}); }
  } catch (err) {
    console.error(err);
    $('msg').textContent = window.THREE ? "This browser couldn't start 3D graphics." : "The 3D engine didn't load. Check your connection and reload.";
    return;
  }
  if (blocked(me.x, me.z)) Object.assign(me, SPAWN);   // an older saved spot may be where the table is now
  playing = true; last = performance.now(); document.body.classList.add('playing');
  world.renderer.domElement.focus({ preventScroll: true });
  if (fromClick && !touch) lock();
  hint(touch ? 'Drag on the left to walk, on the right to look' : 'WASD to walk, mouse to look, E to interact, Esc to free the mouse', touch ? 2500 : 3500); sayLost();
  requestAnimationFrame(frame);
}
$('play').addEventListener('click', () => { sound.wake(); start(true); });
$('back').addEventListener('click', () => {
  if (match) { endMatch(); resume(); return; }
  voice.off(); playing = false; keys.clear(); document.exitPointerLock?.(); document.body.classList.remove('playing'); $('play').focus();
});

// Match options: opens over the game and holds you still. Start match begins the duel.
const opts = $('options');
function holdStill() {
  keys.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); look.id = null; $('stick').style.display = 'none';
  document.exitPointerLock?.(); $('tip').classList.add('off');
}
$('bats').addEventListener('click', () => { if (!world || match) return; holdStill(); shown = style.paddle; showShop(); document.body.classList.add('dressing'); $('shop').showModal(); });
$('match').addEventListener('click', () => {
  holdStill();
  if ($('match').textContent === 'Play') { sound.wake(); wantPlay(); }
  else if ($('match').textContent === 'Sit') { sitDown(); resume(); }
  else if ($('match').textContent === 'Stand') { standUp(); resume(); }
  else if ($('match').textContent === 'Online') openOnline();
  else if ($('match').textContent === 'Themes') { showTheme(); document.body.classList.add('dressing'); $('themes').showModal(); }
  else if ($('match').textContent === 'Customize') { showTab(tab); document.body.classList.add('dressing'); $('dress').showModal(); }
  else opts.showModal();
});
// Pick one per row: the tapped choice turns red, the others go back to normal
const choice = { goal: 2, level: 1 };       // positions: first to 3, 5, 10, 15, 20, 25 and Easy, Normal, Hard, Extreme, Impossible
const NOTES = ['A relaxed warm-up.', 'An even match.', 'No mercy.', 'Harder than Hard. 4 points a win.', 'Never been beaten. Good luck!'];
function pick(row, i) {
  choice[row] = i;
  [...$(row).children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  if (row === 'goal') showRecord();
  if (row === 'level') $('levelNote').textContent = NOTES[i];
}
for (const row of ['goal', 'level']) $(row).addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) pick(row, [...$(row).children].indexOf(b));
});
$('go').addEventListener('click', () => { sound.wake(); opts.close(); startMatch(); });
$('again').addEventListener('click', () => { sound.wake(); if (match?.remote) askFor(rival.id); else { $('over').close('again'); startMatch(); } });
$('vsShut').addEventListener('click', () => $('vs').close()); $('vs').addEventListener('close', () => resume());
$('leave').addEventListener('click', () => $('over').close());
$('over').addEventListener('close', () => { if ($('over').returnValue !== 'again') endMatch(); $('over').returnValue = ''; resume(); });
showRecord(); showLevel();
// Turning the phone drops any finger that was steering
matchMedia('(orientation: portrait)').addEventListener('change', () => {
  keys.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); look.id = pad.id = null; $('stick').style.display = 'none';
});
$('shut').addEventListener('click', () => opts.close());
opts.addEventListener('click', e => { if (e.target !== opts) return; const r = opts.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) opts.close(); });
// Customize panel: a tab per thing, tap a color or a style and it's on right away
const TABS = { Shirt: ['shirt', COLORS], Shorts: ['shorts', COLORS], Shoes: ['shoes', COLORS], Hair: ['hair', HAIRS, 'cut', CUTS], Hat: ['hat', COLORS, 'wear', WEARS], Skin: ['skin', SKINS] };
if (board.name) TABS.Name = [];           // only where the leaderboard gives out names
let tab = 'Shirt';
function wearing(k) {                         // what's on now, also when it hasn't been picked
  if (style[k] !== null) return style[k];
  const top = style.shirt ?? online.me; return top;
}
function showTab(name) {
  tab = name; $('badges').hidden = true; $('dots').hidden = false; $('toBadges').setAttribute('aria-pressed', false); const [k, colors = [], k2, kinds] = TABS[name];
  $('naming').hidden = name !== 'Name'; if (name === 'Name') showName();
  const button = (on, click) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', on); b.addEventListener('click', click); return b; };
  const set = (key, i, box) => () => { style[key] = i; [...box.children].forEach((b, n) => b.setAttribute('aria-pressed', n === i)); saveStyle(); dress(); online.all({ t: 'style', style }); };
  [...$('tabs').children].forEach(b => b.setAttribute('aria-pressed', b.textContent === name));
  $('kinds').hidden = !kinds; $('kinds').style.gridTemplateColumns = `repeat(${kinds?.length || 1},1fr)`;
  $('kinds').replaceChildren(...(kinds || []).map((t, i) => { const b = button(style[k2] === i, set(k2, i, $('kinds'))); b.textContent = t; return b; }));
  $('dots').replaceChildren(...colors.map(([c, label], i) => { const b = button(wearing(k) === i, set(k, i, $('dots'))); b.style.setProperty('--c', c); b.setAttribute('aria-label', label); return b; }));
}
// Which badges this player has. #1 leaves again when they lose the spot
const HAVE = { check: () => board.owner(), og: () => board.og(), first: () => board.first(), slayer: () => rec.extreme > 0, duel: () => rec.online >= 5, star: () => myLevel().n >= 5, rich: () => PADDLES.every((p, i) => wallet.owns(i)) };
const hasBadge = id => HAVE[id]() || (id !== 'first' && board.owner());      // the owner has them all, but #1 has to be won
let badgesDrawn = '';
function showBadges() {
  $('naming').hidden = $('kinds').hidden = $('dots').hidden = true; $('badges').hidden = false; $('toBadges').setAttribute('aria-pressed', true);
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', false);
  const on = board.badge(), ids = Object.keys(BADGES).filter(id => id !== 'check' || board.owner()), have = ids.filter(hasBadge);       // nobody else sees the owner's check mark in here
  badgesDrawn = on + have;
  const tile = (id, el, says) => { const t = document.createElement(el), s = document.createElement('small'); s.textContent = says; t.append(badgeImg(id, 30), BADGES[id].name, s); return t; };
  $('haveB').replaceChildren(...have.map(id => {
    const b = tile(id, 'button', on === id ? 'Wearing' : 'Tap to wear'); b.type = 'button'; b.setAttribute('aria-pressed', on === id);
    b.addEventListener('click', () => { board.wear(board.badge() === id ? '' : id); showBadges(); nameTags(); sayName(); }); return b;
  }));
  if (!have.length) { const p = document.createElement('p'); p.className = 'none'; p.textContent = 'None yet. Unlock one below!'; $('haveB').append(p); }
  $('lockB').replaceChildren(...ids.filter(id => !have.includes(id)).map(id => { const t = tile(id, 'div', BADGES[id].how); t.setAttribute('role', 'listitem'); return t; }));
}
function myBadge() { const id = board.badge(); $('myBadge').replaceChildren(...(id ? [badgeImg(id, 26)] : [])); }
// The leaderboard or an OG badge changed: that can change who wears what
function badgesChanged() {
  if (!board.badge) return;
  nameTags(); if (!$('naming').hidden) myBadge(); if ($('bans').open) showBans();
  if (!$('badges').hidden && badgesDrawn !== board.badge() + Object.keys(HAVE).filter(hasBadge)) showBadges();
}
if (board.badge) $('toBadges').addEventListener('click', showBadges); else $('toBadges').hidden = true;      // only where the leaderboard gives out names
$('tabs').style.gridTemplateColumns = `repeat(${Object.keys(TABS).length},1fr)`;
$('tabs').append(...Object.keys(TABS).map(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', () => showTab(t)); return b; }));
// The owner's name is fixed, so there is nothing to roll or type once it's on
function showName() { showHammer(); $('myTag').textContent = board.name(); $('fName').hidden = $('reroll').hidden = $('hasCode').hidden = board.owner(); myBadge(); $('fCode').hidden = true; $('codeSays').textContent = ''; }
$('hasCode').addEventListener('click', () => { $('fName').hidden = $('reroll').hidden = $('hasCode').hidden = true; $('fCode').hidden = false; $('code').focus(); });
$('fCode').addEventListener('submit', async e => {
  e.preventDefault(); if (!$('code').value.trim()) return;
  $('codeSays').textContent = 'Checking...';
  if (await board.claim($('code').value)) { $('code').value = ''; $('code').blur(); showName(); dress(); sayName(); } else $('codeSays').textContent = "That code didn't work";
});
const renamed = r => { $('codeSays').textContent = r.error || ''; if (r.error) return false; $('myTag').textContent = r.name; myBadge(); dress(); sayName(); return true; };
$('reroll').addEventListener('click', () => renamed(board.rename()));
$('fName').addEventListener('submit', e => { e.preventDefault(); if ($('newTag').value.trim() && renamed(board.rename($('newTag').value))) { $('newTag').value = ''; $('newTag').blur(); $('codeSays').textContent = 'Saved!'; } });
$('dressed').addEventListener('click', () => $('dress').close());
$('dress').addEventListener('close', () => document.body.classList.remove('dressing'));
$('themeList').append(...THEMES.map(t => {
  const b = document.createElement('button'), i = document.createElement('i'); b.type = 'button'; i.style.background = `linear-gradient(90deg,${t.dots.map((c, n) => `${c} ${n * 50}% ${n * 50 + 50}%`).join()})`;
  b.append(i, t.name); b.addEventListener('click', () => pickTheme(t.id)); return b;
}));
showTheme();
$('themed').addEventListener('click', () => $('themes').close());
$('themes').addEventListener('close', () => document.body.classList.remove('dressing'));
/* ---------- coins, the paddle shop, and abilities in a match ---------- */
const COIN = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ffd257"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#b97a10" stroke-width="2.6"/></svg>';
function showCoins() { for (const c of document.querySelectorAll('.coins')) c.innerHTML = `${COIN}<span>${wallet.coins()}</span>`; }
function payOut(n) { wallet.add(n); showCoins(); $('overCoins').innerHTML = `${COIN}<span>+${n} ${n === 1 ? 'coin' : 'coins'}</span>`; }
let shown = 0;                                 // the paddle you're looking at in the shop
function showShop(note = '') {
  const p = PADDLES[shown], own = wallet.owns(shown), on = style.paddle === shown; showCoins();
  $('shelf').replaceChildren(...SHELF.map(i => {
    const q = PADDLES[i], b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', i === shown); b.style.setProperty('--c', q.front); b.textContent = q.name;
    b.classList.toggle('locked', !wallet.owns(i)); b.addEventListener('click', () => { shown = i; showShop(); }); return b;
  }));
  $('padName').textContent = p.name; if (p.perk) { const s = document.createElement('small'); s.textContent = p.perk.says; $('padName').append(s); }
  const g = $('padGet'); g.innerHTML = on ? 'Using' : own ? 'Use' : `Unlock ${COIN}${p.price}`; g.disabled = on; g.classList.toggle('poor', !own && wallet.coins() < p.price);
  $('padSkills').replaceChildren(...p.has.map(a => {
    const s = ABILITIES[a], knows = wallet.knows(shown, a), row = document.createElement('div'), text = document.createElement('p'), b = document.createElement('button');
    text.innerHTML = `<b>${s.name}</b>${s.says}`; b.type = 'button'; b.innerHTML = knows ? 'Unlocked' : `${COIN}${s.price}`; b.disabled = knows || !own; b.classList.toggle('poor', own && !knows && wallet.coins() < s.price);
    b.setAttribute('aria-label', knows ? `${s.name} unlocked` : `Unlock ${s.name} for ${s.price} coins`);
    b.addEventListener('click', () => { if (wallet.learn(shown, a)) bought(`${s.name} unlocked!`); else short(s.price); }); row.append(text, b); return row;
  }));
  $('padSays').classList.toggle('quiet', !note); $('padSays').textContent = note || (own ? 'Win matches to earn coins' : 'Unlock the paddle first, then its abilities');
}
const short = price => showShop(`You need ${price - wallet.coins()} more ${price - wallet.coins() === 1 ? 'coin' : 'coins'}. Play matches to earn them!`);
function bought(note) { sound.play('hit'); showShop(note); }
function hold(i) { style.paddle = i; saveStyle(); dress(); online.all({ t: 'style', style }); }
$('padGet').addEventListener('click', () => {
  if (wallet.owns(shown)) { hold(shown); showShop(); }
  else if (wallet.buy(shown)) { hold(shown); bought(`${PADDLES[shown].name} unlocked!`); }
  else short(PADDLES[shown].price);
});
$('shopped').addEventListener('click', () => $('shop').close());
$('shop').addEventListener('close', () => { document.body.classList.remove('dressing'); });
// The first time, wins from before there were coins are paid too
if (wallet.isNew()) wallet.add(10 * (rec.w + rec.online));
showCoins();

const perk = () => ({ warm: WARM_UP, recharge: RECHARGE, size: 1, ...PADDLES[style.paddle].perk });
let skills = [];                               // this match's abilities: { id, left, need, b }. left: hits until it's ready
function setSkills() {
  skills = PADDLES[style.paddle].has.filter(a => wallet.knows(style.paddle, a)).map((id, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span>${ABILITIES[id].name}</span><i></i>`; if (!touch) b.dataset.key = 'QE'[i];
    const s = { id, left: perk().warm, need: perk().warm, b };
    b.addEventListener('pointerdown', e => { e.preventDefault(); useSkill(s); }); b.addEventListener('click', e => { if (!e.detail) useSkill(s); }); return s;
  });
  $('skills').replaceChildren(...skills.map(s => s.b)); paintSkills();
}
function useSkill(s) {
  if (!s || !match || match.phase === 'over' || s.left) return;
  match.armed = match.armed === s.id ? null : s.id; paintSkills();      // tap again to take it back
}
function charge(used) {
  for (const s of skills) if (s.id === used) s.left = s.need = perk().recharge; else if (s.left) s.left--;
  paintSkills();
}
function paintSkills() {
  for (const s of skills) {
    const on = match?.armed === s.id; s.b.className = on ? 'on' : s.left ? '' : 'ready'; s.b.firstElementChild.nextElementSibling.style.width = (1 - s.left / s.need) * 100 + '%';
    s.b.setAttribute('aria-label', `${ABILITIES[s.id].name}, ${on ? 'on for your next hit' : s.left ? `ready in ${s.left} ${s.left === 1 ? 'hit' : 'hits'}` : 'ready'}`);
  }
}
addEventListener('keydown', e => { if (match && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]') && (e.code === 'KeyQ' || e.code === 'KeyE')) useSkill(skills[e.code === 'KeyQ' ? 0 : 1]); });

for (const d of [opts, $('net'), $('dress'), $('themes'), $('shop'), $('bans')]) d.addEventListener('close', resume);

/* ---------- settings, from the main menu ---------- */
const SLIDERS = { volume: v => v ? Math.round(v * 100) + '%' : 'Off', voice: v => v ? Math.round(v * 100) + '%' : 'Off', look: v => Math.round(v * 100) + '%', paddle: v => Math.round(v * 100) + '%', fov: v => v + '\u00b0' };
function sharpness() {
  if (!world) return;
  const d = devicePixelRatio; Object.assign(pace, { n: 0, sum: 0, before: 0, ratio: 0, done: set.graphics !== 0 });
  world.renderer.setPixelRatio([Math.min(d, 1.75), Math.max(1.5, Math.min(d, 2.5)), Math.min(d, 1) * .8][set.graphics]);
}
function showSettings() {
  for (const k in SLIDERS) { const i = $('s-' + k); i.value = set[k]; const t = SLIDERS[k](set[k]); i.setAttribute('aria-valuetext', t); $('v-' + k).textContent = t; }
  for (const k of ['bob', 'invert', 'names']) $('s-' + k).checked = set[k];
  [...$('s-graphics').children].forEach((b, i) => b.setAttribute('aria-pressed', i === set.graphics));
}
function change(o) {
  const g = set.graphics; Object.assign(set, o); showSettings(); sound.volume(set.volume); voice.volume(set.voice); dress(); if (set.graphics !== g) sharpness();
  try { localStorage.setItem(SET_KEY, JSON.stringify(set)); } catch {}
}
for (const k in SLIDERS) $('s-' + k).addEventListener('input', e => change({ [k]: +e.target.value }));
$('s-volume').addEventListener('change', () => { sound.wake(); sound.play('hit'); });      // hear how loud it is
for (const k of ['bob', 'invert', 'names']) $('s-' + k).addEventListener('change', e => change({ [k]: e.target.checked }));
$('s-graphics').addEventListener('click', e => { const b = e.target.closest('button'); if (b) change({ graphics: [...$('s-graphics').children].indexOf(b) }); });
$('s-reset').addEventListener('click', () => change(NORMAL));
$('gear').addEventListener('click', () => { sound.wake(); showSettings(); $('settings').showModal(); });
$('setShut').addEventListener('click', () => $('settings').close());
sound.volume(set.volume); voice.volume(set.voice);

/* ---------- voice chat: a mic button and a mute button while a friend is here ---------- */
let asked = false, told = false;
const canTalk = voice.supported && !!board.rooms; document.body.classList.toggle('canTalk', canTalk);      // no rooms where Claude hosts the game
voice.onChange = () => {
  const v = voice.now(), b = $('mic'), h = $('hush');
  b.setAttribute('aria-pressed', v.mic || v.waiting); b.classList.toggle('wait', v.waiting); b.classList.toggle('talk', v.talking); b.setAttribute('aria-label', v.mic || v.waiting ? 'Turn your microphone off' : 'Turn your microphone on');
  h.setAttribute('aria-pressed', v.muted); h.setAttribute('aria-label', (v.muted ? 'Unmute ' : 'Mute ') + (pals.size > 1 ? 'your friends' : pals.size ? who([...pals.values()][0]).replace(/^Your/, 'your') : 'your friend'));
  nameTags();
};
voice.onNote = text => hint(text, 4000);
$('mic').addEventListener('click', async () => {
  sound.wake(); const first = !asked && !touch && !voice.now().mic; if (first) document.exitPointerLock?.();      // the browser's question needs the mouse
  await voice.toggle(); asked ||= voice.now().mic;
  if (voice.now().mic && !pals.size && !told) { told = true; hint('Your mic is on. Friends hear you as soon as they join'); }
  if (!voice.now().mic && /^Your mic is on/.test($('tip').textContent)) $('tip').classList.add('off');
  sound.wake(); if (first) resume(); else world.renderer.domElement.focus({ preventScroll: true });
});
$('hush').addEventListener('click', () => { voice.mute(); world.renderer.domElement.focus({ preventScroll: true }); });

// Told once they're in the basement: someone else had their name first, or they got coins
let news = '';
const sayLost = () => { if (news && playing && !match) { hint(news, 5000); news = ''; } };
board.onLost?.((old, now) => { news = `Someone already had the name ${old}. You're ${now} now`; showName(); dress(); sayName(); sayLost(); });
board.onMe?.(() => { dress(); sayName(); badgesChanged(); });
// Banned players get a sign instead of the game. Reloading ends whatever they were in the middle of: match, room and mic
/* ---------- the owner's ban hammer ---------- */
// A ban is signed by the owner's phone (see board.js), so for anyone else these buttons would do nothing
function showHammer() { $('hammer').hidden = !board.owner?.() || !board.players; }
let sure = null, sureTimer, moving = null;     // sure: the player whose button was tapped once. moving: the lost account that goes to someone's new one
function showBans() {
  const q = $('bansQ').value.trim().toLowerCase(), all = board.players(), some = all.filter(p => p.name.toLowerCase().includes(q)), at = $('bans').scrollTop;
  if (!some.length) $('bansSay').textContent = all.length ? 'No player with that name' : 'No players found yet. Give it a few seconds';
  else if (!moving && /^No /.test($('bansSay').textContent)) $('bansSay').textContent = '';
  $('bansL').replaceChildren(...[...some.filter(p => !p.banned), ...some.filter(p => p.banned)].slice(0, 60).map(p => {
    const row = document.createElement('div'), name = document.createElement('span'), pts = document.createElement('small'), b = document.createElement('button');
    row.setAttribute('role', 'listitem'); row.classList.toggle('out', p.banned); name.textContent = p.name; pts.textContent = p.pts ? `${p.pts} ${p.pts === 1 ? 'point' : 'points'}` : '';
    b.type = 'button'; b.textContent = p.banned ? 'Unban' : sure === p.id ? 'Sure?' : 'Ban'; b.classList.toggle('sure', sure === p.id); b.setAttribute('aria-label', `${b.textContent} ${p.name}`);
    b.addEventListener('click', () => useHammer(p)); row.append(name); if (p.badge) row.append(badgeImg(p.badge, 22)); row.append(pts);
    const v = document.createElement('button'); v.type = 'button'; v.className = 'move'; v.textContent = !moving ? 'Move' : moving.id === p.id ? 'Cancel' : sure === 'to' + p.id ? 'Sure?' : 'To this one';
    v.classList.toggle('sure', sure === 'to' + p.id); v.setAttribute('aria-label', `${v.textContent} ${p.name}`); v.addEventListener('click', () => moveAccount(p));
    if (!p.banned) row.append(v); if (!moving) row.append(b); return row;
  }));
  $('bans').scrollTop = at;
}
async function useHammer(p) {
  clearTimeout(sureTimer);
  if (!p.banned && sure !== p.id) { sure = p.id; sureTimer = setTimeout(() => { sure = null; showBans(); }, 4000); showBans(); return; }      // the first tap only asks
  sure = null;
  if (!await board.ban(p.id, !p.banned).catch(() => false)) { $('bansSay').textContent = "That didn't work. Try again"; return; }
  $('bansSay').textContent = p.banned ? `${p.name} can play again` : `${p.name} is banned`; showBans();
  if (p.banned) return;
  $('slam').classList.remove('on'); $('bansL').classList.remove('hit'); void $('slam').offsetWidth; $('slam').classList.add('on');
  setTimeout(() => { sound.play('slam'); $('bansL').classList.add('hit'); }, calm ? 0 : 440); setTimeout(() => $('slam').classList.remove('on'), 1300);
}
// For a player whose phone lost their account: pick the old one, then the new one
async function moveAccount(p) {
  clearTimeout(sureTimer); const say = t => { $('bansSay').textContent = t; };
  if (!moving) { moving = p; sure = null; $('bansQ').value = ''; say(`Which one is ${p.name}'s new account?`); }
  else if (moving.id === p.id) { moving = sure = null; say(''); }
  else if (sure !== 'to' + p.id) { sure = 'to' + p.id; say(`Everything ${moving.name} had goes to ${p.name}. This can't be undone`); }
  else { const from = moving; moving = sure = null; say(await board.move(from.id, p.id).catch(() => false) ? `Done! ${p.name} gets ${from.name}'s account back` : "That didn't work. Try again"); }
  showBans();
}
board.onMoved?.(({ pts, wins }) => {
  rec.w += wins; save(); wallet.add(10 * wins); showCoins(); showLevel(); showRecord();      // nobody knows how many coins they had: 10 for each win
  news = `Your account is back! ${wins} ${wins === 1 ? 'win' : 'wins'}, ${pts} ${pts === 1 ? 'point' : 'points'}`; showName(); dress(); sayName(); sayLost();
});
$('hammer').addEventListener('click', () => { if (!world || match) return; holdStill(); sound.wake(); sure = moving = null; $('bansQ').value = $('bansSay').textContent = ''; showBans(); $('bans').showModal(); $('bansX').focus(); });
$('bansQ').addEventListener('input', showBans);
$('bansX').addEventListener('click', () => $('bans').close());
showHammer();
document.body.classList.toggle('banned', !!board.banned?.()); board.onBan?.(() => location.reload());
if (board.isCalled) { const got = wallet.open(board.isCalled); if (got) { news = `You got ${got} coins from Elias!`; showCoins(); } }
board.connect();

// Keep your spot when a new version of the page loads
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ playing, me: { ...me }, choice: { ...choice }, duel: match && !match.remote && match.phase !== 'over' ? { you: match.you, bot: match.bot } : null }));
const boot = d => { if (d?.me) Object.assign(me, d.me); for (const k in choice) if ((k === 'level' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5]).includes(d?.choice?.[k])) pick(k, d.choice[k]); if (d?.playing) { start(false); if (d.duel && world) startMatch(d.duel); } };
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
