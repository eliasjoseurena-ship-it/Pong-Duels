/* The basements in the TV's catalog. Each one is colors for the room, plus things painted on the walls and floor and decorations (built with `kit`,
   see dressRoom in game.js). To add one, copy a theme and give it a new id: friends' phones find it by that id.
   Keep tables and far walls darker than the ball, so it's always easy to see. */
const THEMES = (() => {
  const rnd = (a, b) => a + Math.random() * (b - a), many = (n, f) => { for (let i = 0; i < n; i++) f(i); };
  const disc = (x, cx, cy, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
  const fill = (x, w, h, ...c) => { const g = x.createLinearGradient(0, 0, 0, h); c.forEach((k, i) => g.addColorStop(i / Math.max(1, c.length - 1), k)); x.fillStyle = g; x.fillRect(0, 0, w, h); };
  const grid = (x, w, h, n, m, c, l) => { x.strokeStyle = c; x.lineWidth = l; x.beginPath(); for (let i = 0; i <= n; i++) { x.moveTo(i * w / n, 0); x.lineTo(i * w / n, h); } for (let j = 0; j <= m; j++) { x.moveTo(0, j * h / m); x.lineTo(w, j * h / m); } x.stroke(); };
  const stars = (x, w, h, n) => many(n, () => { x.globalAlpha = rnd(.35, 1); disc(x, rnd(0, w), rnd(0, h), rnd(.6, 2.6), Math.random() < .2 ? '#ffe3a8' : '#dfe8ff'); x.globalAlpha = 1; });
  // Where things can stand without being in the way: the corner left of the portrait, and by the right wall
  const A = [-3.4, -3.85], B = [3.52, -.75], SPOTS = [[-3.95, -2.95, -4.4, -3.4], [3.15, 4, -1.25, -.25]];     // SPOTS: the same two as walls you can't walk through

  return [
    { id: 'cozy', name: 'Cozy', dots: ['#bab7b2', '#ffb84d', '#1550b4'] },

    { id: 'arcade', name: 'Arcade', dots: ['#1b1238', '#ff3fa4', '#21d4fd'],
      wall: '#ffffff', ceil: '#453678', trim: '#ff3fa4', floor: '#ffffff', wood: '#6a5a9a', couch: '#5b2a9a', pillows: ['#21d4fd', '#ff3fa4'], rug: ['#1b1238', '#21d4fd', '#0c0820', '#ff3fa4'],
      table: ['#3a1a78', '#1d0c42'], spot: ['#c79bff', 15], hemi: ['#a58bff', '#4a2a8a', 1.5], lamp: '#21d4fd', bulbs: ['#ff3fa4', '#21d4fd', '#ffe14d'], glow: '#c9a4ff',
      paintWall(x, w, h) { fill(x, w, h, '#1f1542', '#33205f'); x.globalAlpha = .5; grid(x, w, h, 24, 8, '#4a3290', 2); x.globalAlpha = 1; x.lineWidth = 7; for (const [y, c] of [[h * .2, '#ff3fa4'], [h * .245, '#21d4fd']]) { x.strokeStyle = c; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); } }, wallGlow: .75,
      paintFloor(x, w, h) { x.fillStyle = '#1a1238'; x.fillRect(0, 0, w, h); many(26, () => { x.strokeStyle = ['#ff3fa4', '#21d4fd', '#ffe14d'][Math.random() * 3 | 0]; x.lineWidth = 5; const a = rnd(20, w - 20), b = rnd(20, h - 20); x.beginPath(); if (Math.random() < .5) x.arc(a, b, 13, 0, 7); else { x.moveTo(a - 14, b); x.lineTo(a - 4, b - 14); x.lineTo(a + 6, b + 2); x.lineTo(a + 16, b - 12); } x.stroke(); }); }, floorRepeat: [4, 4.5],
      decor(k) {
        const cabinet = (body, glow, x, z, ry) => k.at(x, 0, z, ry, () => {
          k.box(.66, 1.0, .62, body, 0, .5, 0); k.box(.66, .72, .3, body, 0, 1.36, -.16); k.box(.66, .22, .5, '#15101f', 0, 1.8, -.06);
          k.box(.56, .5, .02, glow, 0, 1.4, .0, { rx: -.12, lit: 1 }); k.box(.6, .16, .02, '#ffe14d', 0, 1.8, .2, { lit: 1 }); k.box(.6, .05, .3, '#15101f', 0, 1.03, .16, { rx: .15 });
          k.cyl(.012, .012, .12, '#d8d8e0', -.15, 1.1, .17); k.ball(.032, '#e5262f', -.15, 1.17, .17); for (const i of [0, 1, 2]) k.cyl(.022, .022, .02, ['#ff3fa4', '#21d4fd', '#ffe14d'][i], .02 + i * .08, 1.075, .17, { lit: 1 });
          k.box(.4, .035, .02, '#0b0814', 0, 1.5, .02, { rx: -.12 }); for (const i of [0, 1, 2]) for (const j of [0, 1]) k.box(.05, .035, .02, '#ffffff', -.14 + i * .14, 1.4 - j * .08, .015, { rx: -.12, lit: 1 });
        });
        cabinet('#c01c6e', '#21d4fd', A[0], A[1], .5); cabinet('#1668c9', '#ff3fa4', B[0] + .02, B[1], -Math.PI / 2);
        // Neon signs on the right wall: a star and a lightning bolt
        const sign = (pts, c, z, y) => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; k.rod([3.96, y + p[1], z - p[0]], [3.96, y + q[1], z - q[0]], .014, c, { lit: 1 }); });
        sign(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .13 : .3, a = Math.PI / 2 + i * Math.PI / 5; return [Math.cos(a) * r, Math.sin(a) * r]; }), '#ffe14d', 1.2, 1.65);
        sign([[.08, .34], [-.17, -.03], [-.02, -.03], [-.1, -.34], [.17, .07], [.02, .07]], '#21d4fd', 2.3, 1.65);
      } },

    { id: 'space', name: 'Space', dots: ['#0d1238', '#8fb4ff', '#ff8a3d'],
      wall: '#ffffff', ceil: '#ffffff', trim: '#8d9bc4', floor: '#9aa0b8', wood: '#8f9ac0', couch: '#3c4a86', pillows: ['#ff8a3d', '#c9d6ff'], rug: ['#232c62', '#8fb4ff', '#10153a', '#ff8a3d'],
      table: ['#17307c', '#0c1a48'], spot: ['#b9ccff', 15], hemi: ['#9db4ff', '#4a5698', 1.5], lamp: '#8fb4ff', bulbs: ['#ffffff', '#9fc0ff'], glow: '#a9c4ff',
      paintWall(x, w, h) { fill(x, w, h, '#070a24', '#141a4c', '#241d5c'); many(9, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 130); g.addColorStop(0, Math.random() < .5 ? 'rgba(150,70,200,.35)' : 'rgba(50,110,220,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(rnd(0, w), rnd(0, h)); x.scale(2, 1); x.fillStyle = g; x.fillRect(-130, -130, 260, 260); x.restore(); }); stars(x, w, h, 420); }, wallGlow: .9,
      paintCeil(x, w, h) { x.fillStyle = '#0a0e2e'; x.fillRect(0, 0, w, h); stars(x, w, h, 260); },
      paintFloor(x, w, h) { x.fillStyle = '#b9bdd0'; x.fillRect(0, 0, w, h); many(26, () => { const a = rnd(0, w), b = rnd(0, h), r = rnd(7, 30); disc(x, a, b, r, '#8d92aa'); disc(x, a + r * .12, b + r * .14, r * .82, '#a5aac0'); }); }, floorRepeat: [2, 2.2],
      decor(k) {
        k.at(A[0], 0, A[1], .4, () => {                      // rocket
          k.cyl(.24, .28, 1.0, '#eef1fa', 0, .85, 0); k.cyl(0, .24, .5, '#e5383b', 0, 1.6, 0); k.cyl(.17, .24, .16, '#55597a', 0, .29, 0); k.cyl(.13, .02, .24, '#ffb23d', 0, .12, 0, { lit: 1 });
          k.ball(.1, '#6fd0ff', 0, 1.08, .22, { sz: .6, lit: 1 }); k.ring(.105, .022, '#8d9bc4', 0, 1.08, .25);
          many(3, i => { const a = i * Math.PI * 2 / 3 + .5; k.box(.03, .42, .24, '#e5383b', Math.sin(a) * .33, .42, Math.cos(a) * .33, { ry: a }); });
        });
        const planet = (r, c, x, y, z, ring) => { k.ball(r, c, x, y, z, { air: 1 }); k.rod([x, y + r, z], [x, 2.6, z], .003, '#c9d6ff', { air: 1 }); if (ring) k.ring(r * 1.55, r * .13, ring, x, y, z, { rx: 1.25, ry: .3, sz: .3, air: 1 }); };
        planet(.17, '#e9a15b', .1, 2.24, 1.3, '#f3dcae'); planet(.1, '#5fb7e8', .5, 2.36, 3.1); planet(.12, '#d8563f', -.35, 2.34, 2.4); planet(.13, '#8a6be0', 3.1, 2.3, -1.6, '#c9b6ff'); planet(.09, '#7fd08a', -2.4, 1.95, -2.4);
        k.at(B[0], 0, B[1], -Math.PI / 2, () => {           // little alien
          k.cap(.15, .2, '#58c46b', 0, .42, 0); k.ball(.24, '#6fdc82', 0, .86, 0, { sy: .85 }); for (const s of [-1, 1]) { k.ball(.066, '#10142c', s * .095, .89, .19, { sy: 1.3, sz: .5 }); k.rod([s * .09, 1.03, 0], [s * .16, 1.24, 0], .012, '#58c46b'); k.ball(.036, '#ffe14d', s * .16, 1.26, 0, { lit: 1 }); k.cap(.045, .16, '#58c46b', s * .2, .46, .04, { rz: s * .5 }); k.cap(.055, .06, '#58c46b', s * .08, .12, .02); }
          k.ring(.055, .011, '#10142c', 0, .775, .215, { arc: Math.PI, rz: Math.PI });
        });
      } },

    { id: 'ocean', name: 'Ocean', dots: ['#0e6f9e', '#7ff0e4', '#ff7a59'],
      wall: '#ffffff', ceil: '#2b8fb8', trim: '#bdeef0', floor: '#e2cd9c', wood: '#b9d2d0', couch: '#ff7a59', pillows: ['#ffd46b', '#7ff0e4'], rug: ['#0f6a86', '#f3e2b3', '#0a4056', '#ff7a59'],
      table: ['#0b4d7e', '#06304f'], spot: ['#a6f0ff', 15], hemi: ['#9ce8ff', '#3b8f9e', 1.4], lamp: '#8ff5e8', bulbs: ['#d8fff8', '#7ff0e4'], glow: '#a8f4ff',
      paintWall(x, w, h) {
        fill(x, w, h, '#1d94c4', '#0f6c9c', '#0a4a74'); x.fillStyle = 'rgba(190,245,255,.08)'; many(9, () => { const a = rnd(-60, w); x.beginPath(); x.moveTo(a, 0); x.lineTo(a + 70, 0); x.lineTo(a - 40, h); x.lineTo(a - 190, h); x.fill(); });
        many(60, () => { x.strokeStyle = 'rgba(210,250,255,.5)'; x.lineWidth = 2; x.beginPath(); x.arc(rnd(0, w), rnd(0, h), rnd(3, 11), 0, 7); x.stroke(); });
        many(26, i => { const a = (i + rnd(.1, .9)) * w / 26, t = rnd(70, 190); x.strokeStyle = ['#1f9a72', '#157a5e', '#2bb089'][i % 3]; x.lineWidth = rnd(7, 13); x.lineCap = 'round'; x.beginPath(); x.moveTo(a, h); x.bezierCurveTo(a - 28, h - t * .35, a + 28, h - t * .65, a + rnd(-10, 10), h - t); x.stroke(); });
      }, wallGlow: .25,
      decor(k) {
        const fish = (x, y, z, ry, c, d, s = 1) => k.at(x, y, z, ry, () => { k.ball(.12 * s, c, 0, 0, 0, { sx: 1.45, sy: .85, sz: .5, air: 1 }); k.cone(.1 * s, .14 * s, d, -.22 * s, 0, 0, { rz: -Math.PI / 2, sz: .3, air: 1 }); k.cone(.05 * s, .09 * s, d, 0, .11 * s, 0, { sz: .3, air: 1 }); for (const q of [-1, 1]) { k.ball(.024 * s, '#ffffff', .1 * s, .025 * s, q * .045 * s, { air: 1 }); k.ball(.013 * s, '#0b1a26', .115 * s, .025 * s, q * .06 * s, { air: 1 }); } });
        fish(.1, 2.28, 1.4, .3, '#ff8a3d', '#ffd46b', 1.2); fish(-.4, 2.36, 2.6, 2.6, '#ffd93d', '#3d7bff'); fish(.6, 2.32, 3.0, .8, '#e85aa0', '#ffc2de'); fish(3.1, 2.2, -1.7, 3.3, '#ffd93d', '#3d7bff', 1.1); fish(-2.5, 1.92, -2.6, .1, '#5de0c8', '#ff7a59', 1.1);
        const coral = (x, z, c, s) => k.at(x, 0, z, rnd(0, 6), () => many(7, i => { const a = i * .9, r = i ? .16 * s : 0, t = (i ? rnd(.35, .6) : .8) * s; k.rod([Math.cos(a) * r * .4, 0, Math.sin(a) * r * .4], [Math.cos(a) * r * 1.5, t, Math.sin(a) * r * 1.5], .035 * s, c); k.ball(.055 * s, c, Math.cos(a) * r * 1.5, t, Math.sin(a) * r * 1.5); }));
        coral(A[0], A[1], '#ff5f7e', 1.35); coral(A[0] + .38, A[1] + .28, '#ffb13d', .75); coral(A[0] - .28, A[1] + .42, '#a86be8', .8);
        k.at(B[0], 0, B[1], -Math.PI / 2, () => {           // treasure chest
          k.box(.8, .34, .5, '#8a5327', 0, .17, 0); k.cyl(.25, .25, .8, '#9c6130', 0, .5, -.2, { rz: Math.PI / 2, sx: .8 }); for (const s of [-.3, .3]) k.box(.07, .36, .52, '#e8b93c', s, .175, 0); k.box(.12, .14, .02, '#e8b93c', 0, .28, .26);
          many(26, () => k.ball(rnd(.03, .05), '#ffd23d', rnd(-.33, .33), rnd(.33, .4), rnd(-.05, .2), { sy: .5 })); k.ball(.05, '#e5383b', .12, .41, .12); k.ball(.045, '#4de08a', -.16, .41, .1);
        });
      } },

    { id: 'jungle', name: 'Jungle', dots: ['#2f6b38', '#ffe08a', '#e8553d'],
      wall: '#ffffff', ceil: '#3f7a45', trim: '#7a5430', floor: '#6f9f4a', wood: '#c99a68', couch: '#8a5a30', pillows: ['#ffb13d', '#e8553d'], rug: ['#c98f3d', '#3f2a18', '#8a5a28', '#ffe08a'],
      table: ['#145a4a', '#0b3a30'], spot: ['#ffe6a0', 16], hemi: ['#e2f5b0', '#5f8a48', 1.4], lamp: '#ffcf6b', bulbs: ['#ffe08a', '#c8ff8a'], glow: '#ffe9a0',
      paintWall(x, w, h) {
        fill(x, w, h, '#1f5a34', '#2f7a40', '#245a30'); const leaf = (a, b, r, t, c) => { x.save(); x.translate(a, b); x.rotate(t); x.fillStyle = c; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(r * .42, r * .5, 0, r); x.quadraticCurveTo(-r * .42, r * .5, 0, 0); x.fill(); x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, r); x.stroke(); x.restore(); };
        many(230, i => { const c = ['#2c7a3c', '#3a9148', '#1f6636', '#4ea052'][i % 4]; leaf(rnd(0, w), rnd(-40, h), rnd(50, 130), rnd(-.9, .9), c); });
      },
      decor(k) {
        const palm = (x, z, t) => k.at(x, 0, z, rnd(0, 6), () => { k.cyl(.2, .15, .28, '#b5653a', 0, .14, 0); many(6, i => k.cyl(.05, .062, t / 6, i % 2 ? '#8a6238' : '#7a5430', 0, .26 + t / 12 + i * t / 6, 0)); many(9, i => { const a = i * Math.PI * 2 / 9, l = .52; many(3, j => { const u = [.24, .6, .92][j]; k.ball(.13, i % 2 ? '#4fb85c' : '#35964a', Math.cos(a) * l * u, .3 + t + [.05, .04, -.1][j], Math.sin(a) * l * u, { sx: 1.15, sy: .2, sz: [.55, .75, .45][j], ry: -a, rz: [.35, -.25, -.85][j] }); }); }); });
        palm(A[0], A[1], 1.35); palm(B[0], B[1], 1.05);
        many(16, i => { const x = i % 2 ? 3.92 : -2.86, z = -3.9 + (i >> 1) * 1.08, n = 3 + i % 4; many(n, j => { k.ball(.055, j % 2 ? '#4fb05a' : '#3a9148', x + Math.sin(j * 2) * .03, 2.5 - j * .1 - (i % 2 ? 0 : .42), z + Math.cos(j * 2.4) * .04, { sy: 1.2, sx: .5, air: 1 }); }); });
        k.at(3.86, 1.55, 1.5, -Math.PI / 2, () => {         // parrot on a perch
          k.rod([-.22, -.2, 0], [.22, -.2, 0], .014, '#7a5430'); k.rod([0, -.2, -.14], [0, -.2, 0], .012, '#7a5430'); k.cap(.075, .13, '#e5383b', 0, 0, 0); k.ball(.075, '#e5383b', 0, .15, .015); k.cone(.032, .07, '#ffcf3d', 0, .14, .095, { rx: 2 }); for (const s of [-1, 1]) { k.ball(.018, '#ffffff', s * .045, .17, .065); k.ball(.01, '#101010', s * .05, .17, .08); k.ball(.07, '#2067c9', s * .075, -.01, -.02, { sx: .35, sy: 1.5 }); } k.box(.05, .22, .02, '#ffcf3d', 0, -.2, -.05, { rx: .2 });
        });
      } },

    { id: 'winter', name: 'Winter', dots: ['#8a5a36', '#f4f8ff', '#c22a32'],
      wall: '#ffffff', ceil: '#a98262', trim: '#f4f8ff', floor: '#e3ebf5', wood: '#ffffff', couch: '#a8262e', pillows: ['#f4f8ff', '#2e7a48'], rug: ['#a8262e', '#f4f8ff', '#6e151b', '#2e7a48'],
      table: ['#1d5a3a', '#0f3a24'], spot: ['#ffc777', 16], hemi: ['#ffe9cc', '#a8b4c8', 1.25], lamp: '#ffb04d', bulbs: ['#ff4d4d', '#5be37d', '#ffd23d', '#5fb0ff'], glow: '#ffd9a0',
      paintWall(x, w, h) { const n = 10, t = h / n; for (let i = 0; i < n; i++) { const g = x.createLinearGradient(0, i * t, 0, i * t + t); g.addColorStop(0, '#6a4226'); g.addColorStop(.35, '#a06c42'); g.addColorStop(.75, '#84552f'); g.addColorStop(1, '#4a2c17'); x.fillStyle = g; x.fillRect(0, i * t, w, t); x.strokeStyle = 'rgba(60,34,16,.35)'; x.lineWidth = 2; many(7, () => { const a = rnd(0, w), y = i * t + rnd(8, t - 8); x.beginPath(); x.moveTo(a, y); x.lineTo(a + rnd(60, 260), y + rnd(-2, 2)); x.stroke(); }); } },
      decor(k) {
        k.at(A[0], 0, A[1], 0, () => {                       // tree with lights
          k.cyl(.08, .09, .3, '#6a4226', 0, .15, 0); [[.56, .7, .55], [.46, .6, .95], [.34, .52, 1.32], [.2, .4, 1.66]].forEach(([r, t, y], i) => { k.cone(r, t, i % 2 ? '#2a7a46' : '#236a3c', 0, y, 0); many(9 - i * 2, j => { const a = j * 6.283 / (9 - i * 2) + i, q = r * .82; k.ball(.036, ['#ff4d4d', '#ffd23d', '#5fb0ff', '#ffffff'][(i + j) % 4], Math.cos(a) * q, y - t * .3, Math.sin(a) * q, { lit: 1 }); }); });
          k.star(.12, '#ffe14d', 0, 1.95, 0);
        });
        k.at(B[0], 0, B[1], -Math.PI / 2 - .3, () => {       // snowman
          k.ball(.32, '#f4f8ff', 0, .28, 0); k.ball(.23, '#f4f8ff', 0, .72, 0); k.ball(.165, '#f4f8ff', 0, 1.05, 0); k.cone(.03, .18, '#ff8a2d', 0, 1.05, .22, { rx: Math.PI / 2 }); for (const s of [-1, 1]) { k.ball(.02, '#15171c', s * .06, 1.1, .145); k.rod([s * .2, .76, 0], [s * .44, .95, .05], .013, '#5a3a20'); } for (const y of [.64, .74, .84]) k.ball(.022, '#15171c', 0, y, .22);
          k.ring(.15, .035, '#c22a32', 0, .92, 0, { rx: Math.PI / 2 }); k.cyl(.2, .2, .02, '#1c1e26', 0, 1.18, 0); k.cyl(.12, .13, .2, '#1c1e26', 0, 1.28, 0); k.cyl(.133, .133, .045, '#c22a32', 0, 1.22, 0);
        });
        const flake = (x, y, z, r) => { many(3, i => { const a = i * Math.PI / 3; k.rod([x - Math.cos(a) * r, y - Math.sin(a) * r, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], .01, '#ffffff', { air: 1 }); }); k.rod([x, y + r * .8, z], [x, 2.6, z], .002, '#dfe8f5', { air: 1 }); };
        flake(.1, 2.3, 1.2, .14); flake(-.4, 2.36, 2.3, .1); flake(.55, 2.34, 2.9, .12); flake(3.0, 2.3, -1.7, .13); flake(-2.5, 1.92, -2.5, .11);
      } },

    { id: 'spooky', name: 'Spooky', dots: ['#3a2350', '#ff8a1f', '#7dff6b'],
      wall: '#ffffff', ceil: '#6a4c88', trim: '#1c1424', floor: '#6a5a72', wood: '#6a5468', couch: '#7a3fb0', pillows: ['#ff8a1f', '#7dff6b'], rug: ['#2a1838', '#ff8a1f', '#140b1e', '#7a3fb0'],
      table: ['#3a1758', '#210b36'], spot: ['#ffab66', 14], hemi: ['#c9a2f0', '#8a5aa0', 1.9], lamp: '#7dff6b', bulbs: ['#ff8a1f', '#a45cff'], glow: '#ffb277',
      paintWall(x, w, h) {
        x.fillStyle = '#38224e'; x.fillRect(0, 0, w, h); const n = 13, t = h / n; for (let j = 0; j < n; j++) for (let i = -1; i < 24; i++) { x.fillStyle = ['#6a4a8a', '#75539a', '#5f427d'][Math.random() * 3 | 0]; x.fillRect((i + (j % 2) / 2) * w / 24 + 3, j * t + 3, w / 24 - 6, t - 6); }
        const bat = (a, b, s) => { x.save(); x.translate(a, b); x.scale(s, s); x.fillStyle = '#120a1a'; x.beginPath(); x.moveTo(0, -8); x.lineTo(5, -14); x.lineTo(8, -5); x.quadraticCurveTo(24, -20, 48, -8); x.quadraticCurveTo(38, -4, 36, 8); x.quadraticCurveTo(28, 0, 22, 9); x.quadraticCurveTo(12, 4, 0, 18); x.quadraticCurveTo(-12, 4, -22, 9); x.quadraticCurveTo(-28, 0, -36, 8); x.quadraticCurveTo(-38, -4, -48, -8); x.quadraticCurveTo(-24, -20, -8, -5); x.lineTo(-5, -14); x.fill(); x.restore(); };
        many(15, () => bat(rnd(60, w - 60), rnd(40, h * .5), rnd(.6, 1.25)));
      }, wallGlow: .22,
      decor(k) {
        const pumpkin = (x, z, s, ry) => k.at(x, 0, z, ry, () => { many(8, i => { const a = i * Math.PI / 4; k.ball(.2 * s, i % 2 ? '#f07a18' : '#e06a10', Math.cos(a) * .12 * s, .19 * s, Math.sin(a) * .12 * s, { sy: .95 }); }); k.cyl(.025 * s, .035 * s, .12 * s, '#4d7a34', 0, .42 * s, 0, { rz: .2 }); for (const q of [-1, 1]) k.cone(.055 * s, .09 * s, '#ffe14d', q * .1 * s, .25 * s, .3 * s, { sz: .3, lit: 1 }); k.box(.2 * s, .035 * s, .02, '#ffe14d', 0, .12 * s, .315 * s, { lit: 1 }); for (const q of [-.06, .06]) k.box(.03 * s, .045 * s, .02, '#ffe14d', q * s, .145 * s, .315 * s, { lit: 1 }); });
        pumpkin(A[0], A[1], 1.5, .6); pumpkin(A[0] + .5, A[1] - .1, .8, .2); pumpkin(A[0] - .2, A[1] + .62, .9, 1.0); pumpkin(B[0], B[1], 1.25, -Math.PI / 2); pumpkin(B[0] + .1, B[1] + .48, .7, -1.2);
        const ghost = (x, y, z, ry, s = 1) => k.at(x, y, z, ry, () => { k.ball(.13 * s, '#f1eefa', 0, .06 * s, 0, { air: 1 }); k.cyl(.13 * s, .17 * s, .2 * s, '#f1eefa', 0, -.04 * s, 0, { air: 1 }); many(6, i => k.ball(.05 * s, '#f1eefa', Math.cos(i * 1.047) * .125 * s, -.14 * s, Math.sin(i * 1.047) * .125 * s, { air: 1 })); for (const q of [-1, 1]) k.ball(.024 * s, '#17101f', q * .045 * s, .07 * s, .118 * s, { sy: 1.5, air: 1 }); k.ball(.02 * s, '#17101f', 0, .0, .128 * s, { sy: 1.4, air: 1 }); });
        ghost(.1, 2.3, 1.3, 0, 1.1); ghost(-.4, 2.36, 2.6, .5, .8); ghost(3.1, 2.15, -1.6, -.6, 1.15); ghost(-2.5, 1.86, -2.6, .3);
        const web = (x, y, z, sx, sz) => { many(5, i => { const a = i / 4 * Math.PI / 2; k.rod([x, y, z], [x + sx * Math.cos(a) * .7, y - Math.sin(a) * .7, z + sz], .003, '#d9d2e6', { air: 1 }); }); for (const r of [.2, .38, .56]) many(4, i => { const a = i / 4 * Math.PI / 2, b = (i + 1) / 4 * Math.PI / 2; k.rod([x + sx * Math.cos(a) * r, y - Math.sin(a) * r, z + sz], [x + sx * Math.cos(b) * r, y - Math.sin(b) * r, z + sz], .003, '#d9d2e6', { air: 1 }); }); };
        web(3.99, 2.58, -4.47, -1, .01); web(-3.99, 2.13, -4.47, 1, .01);
      } },

    { id: 'candy', name: 'Candy', dots: ['#f08abf', '#fff0f6', '#58d6c9'],
      wall: '#ffffff', ceil: '#f7c9de', trim: '#ffffff', floor: '#ffffff', wood: '#ffd0a0', couch: '#e8589c', pillows: ['#58d6c9', '#ffe08a'], rug: ['#c9447f', '#fff0f6', '#8a2a58', '#58d6c9'],
      table: ['#6a1f78', '#43124c'], spot: ['#ffd9ec', 14], hemi: ['#ffe6f2', '#d890b8', 1.3], lamp: '#ff9fd0', bulbs: ['#ff6fb0', '#58d6c9', '#ffe08a', '#b48aff'], glow: '#ffd0e6',
      paintWall(x, w, h) { const n = 26; for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? '#dd76ac' : '#e88fbe'; x.fillRect(i * w / n, 0, w / n + 1, h); } x.fillStyle = '#fff0f6'; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, h * .1); for (let i = 26; i > 0; i--) x.quadraticCurveTo((i - .5) * w / 26, h * (.13 + (i * 7 % 5) * .025), (i - 1) * w / 26, h * .1); x.fill(); },
      paintFloor(x, w, h) { x.fillStyle = '#d68cb0'; x.fillRect(0, 0, w, h); x.fillStyle = '#c87aa2'; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i + j) % 2) x.fillRect(i * w / 4, j * h / 4, w / 4, h / 4); many(70, () => { x.save(); x.translate(rnd(0, w), rnd(0, h)); x.rotate(rnd(0, 3)); x.fillStyle = ['#ffffff', '#58d6c9', '#ffe08a', '#b48aff', '#ff5f9e'][Math.random() * 5 | 0]; x.fillRect(-9, -2.5, 18, 5); x.restore(); }); }, floorRepeat: [3, 3.4],
      decor(k) {
        const pop = (x, z, y, r, c, d, ry) => k.at(x, 0, z, ry, () => { k.cyl(.022, .022, y, '#ffffff', 0, y / 2, 0); k.cyl(r, r, .07, c, 0, y + r * .85, 0, { rx: Math.PI / 2 }); for (const s of [-1, 1]) for (const q of [.28, .56, .84]) k.ring(r * q, r * .065, d, 0, y + r * .85, s * .035); k.ball(r * .12, d, 0, y + r * .85, .035); });
        pop(A[0], A[1], 1.15, .34, '#ff5f9e', '#ffffff', .5); pop(A[0] + .5, A[1] - .2, .75, .22, '#58d6c9', '#ffffff', .2); pop(A[0] - .3, A[1] + .55, .8, .24, '#ffe08a', '#ff8a3d', .9); pop(B[0] + .1, B[1] + .35, .95, .26, '#b48aff', '#ffffff', -Math.PI / 2);
        many(5, i => k.ball([.17, .13, .15, .11, .12][i], ['#58d6c9', '#ffe08a', '#ff5f9e', '#b48aff', '#7fe08a'][i], B[0] + [0, -.2, .15, -.05, .2][i], [.13, .1, .11, .08, .09][i], B[1] + [-.1, .15, -.4, -.45, .1][i], { sy: 1.15 }));
        const cane = (x, z, ry) => k.at(x, 0, z, ry, () => { many(12, i => k.cyl(.045, .045, .1, i % 2 ? '#ffffff' : '#e5262f', 0, .05 + i * .1, 0)); many(8, i => { const a = Math.PI - (i + .5) * Math.PI / 8; k.cyl(.045, .045, .085, i % 2 ? '#ffffff' : '#e5262f', .16 + Math.cos(a) * .16, 1.2 + Math.sin(a) * .16, 0, { rz: a }); }); });
        cane(3.8, 4.3, Math.PI); cane(-3.8, 4.3, 0); cane(3.8, -4.3, Math.PI);
        const sweet = (x, y, z, c) => { k.ball(.09, c, x, y, z, { air: 1 }); for (const s of [-1, 1]) k.cone(.07, .1, '#ffffff', x + s * .125, y, z, { rz: s * Math.PI / 2, air: 1 }); k.rod([x, y + .08, z], [x, 2.6, z], .002, '#ffffff', { air: 1 }); };
        sweet(.1, 2.3, 1.3, '#58d6c9'); sweet(-.4, 2.36, 2.4, '#b48aff'); sweet(.55, 2.34, 3.0, '#ff5f9e'); sweet(3.0, 2.3, -1.7, '#ffe08a'); sweet(-2.5, 1.92, -2.5, '#ff5f9e');
      } }
  ].map(t => ({ solids: t.decor ? SPOTS : [], ...t }));
})();
