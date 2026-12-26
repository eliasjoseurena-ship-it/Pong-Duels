/* The main menu's background: a city street at night in the rain. The street is painted once per screen size,
   then only the rain and its splashes are drawn each frame. */
{
  const cv = document.getElementById('rain'), g = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const street = document.createElement('canvas');
  let w = 0, h = 0, ground = 0, drops = [], splashes = [], last = 0, running = false;

  function paint() {
    const d = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight; ground = h * .77;
    for (const c of [cv, street]) { c.width = w * d; c.height = h * d; }
    g.setTransform(d, 0, 0, d, 0, 0);
    const x = street.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;   // the same city every time
    const fade = (x0, y0, x1, y1, ...stops) => { const f = x.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c)); return f; };
    const glow = (cx, cy, r, color) => { const f = x.createRadialGradient(cx, cy, 0, cx, cy, r); f.addColorStop(0, color); f.addColorStop(1, color.slice(0, 7) + '00'); x.fillStyle = f; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); };
    const u = Math.min(h, w * 1.3) / 100;

    x.fillStyle = fade(0, 0, 0, ground, '#0a1822', '#173543', '#2f5a68'); x.fillRect(0, 0, w, h);
    // Three rows of buildings, the far ones paler
    [['#28505e', .5, 9, .05], ['#183643', .37, 13, .1], ['#0c1f29', .22, 19, .13]].forEach(([color, top, wide, lit], row) => {
      for (let bx = -rnd() * 10 * u; bx < w;) {
        const bw = (wide + rnd() * wide) * u, by = ground * (top + rnd() * .28), s = (.8 + row * .45) * u;
        x.fillStyle = color; x.fillRect(bx, by, bw + 1, ground - by);
        if (rnd() < .5) x.fillRect(bx + bw * .2, by - 3 * u, bw * .3, 3 * u);
        if (rnd() < .4) x.fillRect(bx + bw * .7, by - 7 * u, .4 * u, 7 * u);
        for (let wy = by + 2 * s; wy < ground - (row === 2 ? 20 * u : 3 * s); wy += 3 * s) for (let wx = bx + 1.5 * s; wx < bx + bw - 2 * s; wx += 2.6 * s) {
          x.fillStyle = rnd() < lit ? (rnd() < .75 ? '#f3c98b' : '#9fe9f5') : '#0000001f';
          x.fillRect(wx, wy, 1.2 * s, 1.7 * s);
        }
        bx += bw;
      }
      x.fillStyle = fade(0, ground * .5, 0, ground, '#2f5a6800', '#2f5a6838'); x.fillRect(0, 0, w, ground);   // mist between the rows
    });

    // The place that's still open: a cyan doorway
    const dx = w * (w > h ? .82 : .74), dw = 11 * u, dh = 21 * u;
    x.fillStyle = '#081821'; x.fillRect(dx - 19 * u, ground - 32 * u, 38 * u, 32 * u);
    x.fillStyle = '#123340'; x.fillRect(dx - 20 * u, ground - 33.5 * u, 40 * u, 2 * u);
    for (const s of [-1, 1]) { x.fillStyle = '#0f2a36'; x.fillRect(dx + s * 13 * u - 3.6 * u, ground - 24 * u, 7.2 * u, 20 * u); x.fillStyle = '#081821'; x.fillRect(dx + s * 13 * u - 3 * u, ground - 23.4 * u, 6 * u, 18.8 * u); }
    glow(dx, ground - dh * .55, 32 * u, '#22cfec66');
    x.fillStyle = '#0a2833'; x.fillRect(dx - dw / 2 - u, ground - dh - u, dw + 2 * u, dh + u);
    x.fillStyle = fade(0, ground - dh, 0, ground, '#b6f7ff', '#35dcf5', '#0f9fbe'); x.fillRect(dx - dw / 2, ground - dh, dw, dh);
    x.fillStyle = '#0a4a5c'; x.fillRect(dx - .25 * u, ground - dh, .5 * u, dh);
    for (const s of [-1, 1]) x.fillRect(dx + s * 1.1 * u - .2 * u, ground - dh * .55, .4 * u, 3.5 * u);
    x.fillStyle = '#071720'; x.beginPath(); x.moveTo(dx - 9 * u, ground - dh - .6 * u); x.lineTo(dx - 7 * u, ground - dh - 5 * u); x.lineTo(dx + 7 * u, ground - dh - 5 * u); x.lineTo(dx + 9 * u, ground - dh - .6 * u); x.fill();

    // A street lamp
    const lx = w * .13, ly = ground - 46 * u;
    glow(lx + 7 * u, ly + u, 24 * u, '#ffd9a055');
    x.strokeStyle = '#050f15'; x.lineWidth = u; x.lineCap = 'round';
    x.beginPath(); x.moveTo(lx, ground); x.lineTo(lx, ly + 5 * u); x.quadraticCurveTo(lx, ly, lx + 5 * u, ly); x.stroke();
    x.fillStyle = '#050f15'; x.fillRect(lx - 1.2 * u, ground - 5 * u, 2.4 * u, 5 * u); x.fillRect(lx + 4 * u, ly - .8 * u, 6 * u, 1.6 * u);
    x.fillStyle = '#ffe9c4'; x.fillRect(lx + 4.6 * u, ly + .8 * u, 4.8 * u, .8 * u);

    // Wet street: the scene upside down, broken up by ripples
    const copy = document.createElement('canvas'); copy.width = street.width; copy.height = street.height; copy.getContext('2d').drawImage(street, 0, 0);
    x.fillStyle = '#081821'; x.fillRect(0, ground, w, h - ground);
    x.globalAlpha = .6;
    for (let y = 0; y < h - ground; y += 2) {
      const from = ground - 2 - y * 1.9, off = Math.sin(y * .55) * (1 + y * .035) + (rnd() - .5) * 3;
      if (from > 0) x.drawImage(copy, 0, from * d, copy.width, 2 * d, off, ground + y, w, 2.5);
    }
    x.globalAlpha = 1;
    x.fillStyle = fade(0, ground, 0, h, '#08182100', '#081821cc'); x.fillRect(0, ground, w, h - ground);
    x.fillStyle = '#0d2732'; x.fillRect(0, ground, w, .9 * u);

    const n = Math.min(900, Math.round(w * h / 1050));
    drops = Array.from({ length: n }, (_, i) => { const z = .35 + .65 * (i / n); return { x: Math.random() * w * 1.2, y: Math.random() * h, z }; });
    splashes = Array.from({ length: Math.round(n / 7) }, () => ({ x: Math.random() * w, y: ground + Math.random() ** .7 * (h - ground), a: Math.random() }));
    draw(0);
  }

  function draw(dt) {
    g.drawImage(street, 0, 0, w, h);
    // Near drops are longer, brighter and faster
    for (const [lo, hi, color, width] of [[0, .6, '#bfeaf534', 1], [.6, .85, '#cdf3fc55', 1.2], [.85, 1.1, '#e2faff80', 1.7]]) {
      g.beginPath(); g.strokeStyle = color; g.lineWidth = width;
      for (const p of drops) if (p.z >= lo && p.z < hi) {
        p.y += p.z * 1150 * dt; p.x -= p.z * 150 * dt;
        if (p.y > h + 40) { p.y = -40 - Math.random() * 60; p.x = Math.random() * w * 1.2; }
        const len = 34 * p.z * p.z; g.moveTo(p.x, p.y); g.lineTo(p.x + len * .13, p.y - len);
      }
      g.stroke();
    }
    g.lineWidth = 1;
    for (const s of splashes) {
      s.a += dt * 2.4; if (s.a > 1) { s.a = 0; s.x = Math.random() * w; s.y = ground + 4 + Math.random() ** .7 * (h - ground); }
      const r = s.a * (3 + 13 * (s.y - ground) / (h - ground));
      g.strokeStyle = `rgba(200,244,255,${(.5 * (1 - s.a)).toFixed(2)})`; g.beginPath(); g.ellipse(s.x, s.y, r, r * .3, 0, 0, 7); g.stroke();
    }
  }
  function frame(now) {
    if (!running) return;
    draw(Math.min(.05, Math.max(0, now - last) / 1000)); last = now; requestAnimationFrame(frame);
  }
  window.rain = {
    start() { if (running || still.matches) return; running = true; last = performance.now(); requestAnimationFrame(frame); },
    stop() { running = false; }
  };
  addEventListener('resize', paint);
  paint(); rain.start();
}
