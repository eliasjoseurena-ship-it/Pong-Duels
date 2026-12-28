/* Match rules and ball physics. No drawing in here, so it can be tested on its own.
   You are at the +Z end of the table, the bot is at the -Z end. Metres and seconds.
   Online, remote = { first, send } replaces the bot with a friend. Both phones run this file and each sees itself at +Z,
   so everything received is turned half way round. The phone the ball is flying towards decides hit, miss and point.
   The phone with first = true runs the turns and ends the match. */
const ROOM = { w: 8, l: 9 };
const COUCH_X = .1;
const TABLE = { x: -1.5, z: 2.1, w: 1.525, l: 2.74, h: .76, net: .1525 };
const LEVELS = [
  // speed: how fast it moves, react: delay before it reads your shot, noise: how badly it misjudges,
  // err: chance of a bad shot, t: flight time of its shots (lower is faster), wide: how far from centre it aims,
  // spin: topspin that pulls its shots down onto the table, so they can fly fast and still clear the net,
  // reach: how close your paddle has to be to the ball to hit it
  { name: 'Easy',   speed: .75, react: .36, noise: .08, err: .14, t: .88, wide: .34, reach: .22 },
  { name: 'Normal', speed: 1.25, react: .27, noise: .05, err: .10, t: .68, wide: .56, reach: .18 },
  { name: 'Hard',   speed: 1.9, react: .19, noise: .03, err: .06, t: .53, wide: .68, reach: .16 },
  { name: 'Extreme', speed: 2.15, react: .165, noise: .026, err: .05, t: .48, wide: .7, reach: .158 },
  { name: 'Impossible', perfect: true, speed: 9, react: .05, noise: 0, err: 0, t: .24, spin: 4, wide: .72, reach: .155 }
];
// How often a special shot tricks the bot: Easy, Normal, Hard, Extreme, Impossible
const FOOLED = [.75, .6, .45, .38, 0], SPECIAL = ['backhand', 'smash', 'skid', 'curve', 'hop', 'giant', 'ghost', 'magnet', 'zigzag'];
// The first to reach `target` points wins
function createMatch({ target, level, you = 0, bot = 0, on = () => {}, rng = Math.random, remote = null, size = 1 }) {      // size: how big your paddle is, 1 is normal
  const L = LEVELS[level], T = TABLE, G = 9.8, R = .024, STEP = 1 / 200;
  const PZ = T.z + T.l / 2 + .15, BZ = T.z - T.l / 2 - .15;       // where each paddle meets the ball
  const REACH = L.reach, BOT_REACH = .11;
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  const ball = { x: T.x, y: 1, z: PZ, vx: 0, vy: 0, vz: 0, ax: 0, kick: 0, boost: 1, ghost: false, g: 1, zig: 0, zt: 0 };      // zig: how fast it darts from side to side, zt: for how long it has. ax: bends in the air. g: times normal gravity, until the bounce. kick, boost: sideways and forward push at the bounce
  const plain = () => Object.assign(ball, { ax: 0, kick: 0, boost: 1, ghost: false, g: 1, zig: 0, zt: 0 });
  const ZIG = .15, dart = (zig, t) => zig && (Math.floor(t / ZIG + .5) % 2 ? -zig : zig);      // sideways speed, turning around every ZIG seconds
  const m = {
    you, bot, target, level, phase: 'ready', wait: 1.4, server: 'you', ball, PZ, BZ, R,
    aim: T.x, px: T.x, py: 1, pvx: 0, power: 0, bx: T.x, by: 1, step, serve, receive, remote, rtt: .08, quiet: 0,
    armed: null, shot: null      // armed: the ability your next hit uses. shot: the one on the ball now
  };
  let last = null, bounces = 0, tossed = false, goal = T.x, react = 0, plan = T.x, over = 0;
  let passed = false, rate = 1, hits = 0, beat = 0;       // online only
  const tame = (v, a) => Number.isFinite(v) ? lim(v, -a, a) : 0;
  const flip = b => ({ x: 2 * T.x - b.x, y: b.y, z: 2 * T.z - b.z, vx: -b.vx, vy: b.vy, vz: -b.vz, ax: -tame(b.ax, 7), kick: -tame(b.kick, 2.5), boost: 1 + Math.max(0, tame(b.boost - 1, 1)), ghost: b.ghost === true, zig: -tame(b.zig || 0, 3), zt: 0 });
  const send = (k, o = {}) => remote?.send({ k, ...o });
  // From the 16th hit of an online rally the paddle has to be closer and closer to the ball, so no rally lasts forever
  const wide = () => size * (m.armed === 'giant' ? 1.9 : 1), reach = () => wide() * (remote ? REACH * Math.max(.2, 1 - .02 * Math.max(0, hits - 16)) : REACH);
  const judge = () => !remote || (last === 'bot' && !tossed);
  // The answer to your shot takes a round trip to arrive, so your outgoing ball flies a touch slower to hide the wait
  function away() { passed = false; const t = (BZ - ball.z) / ball.vz; rate = t > 0 ? t / (t + m.rtt) : 1; }

  // Send the ball so it lands on (tx, tz) after t seconds, slowing it down until it clears the net
  function launch(tx, tz, t, clear = true) {
    const y1 = T.h + R, F = G * ball.g; let vy;
    for (let i = 0; i < 30; i++, t += .03) {
      vy = (y1 - ball.y + F / 2 * t * t) / t;
      const k = t * (T.z - ball.z) / (tz - ball.z);
      if (!clear || k <= 0 || k >= t || ball.y + vy * k - F / 2 * k * k > T.h + T.net + R + .03) break;
    }
    ball.vx = (tx - ball.x) / t - ball.ax * t / 2; ball.vz = (tz - ball.z) / t; ball.vy = vy;
  }
  // Where a bending or hopping ball ends up, by flying a copy of it
  function lands(z) {
    let { x, y, z: bz, vx, vy, vz, zt } = ball, up = bounces === 0; const dir = Math.sign(vz);
    for (let i = 0; i < 500 && (z - bz) * dir > 0; i++) { vy -= G * STEP; vx += ball.ax * STEP; zt += STEP; x += (vx + dart(ball.zig, zt)) * STEP; y += vy * STEP; bz += vz * STEP; if (up && vy < 0 && y < T.h + R) { up = false; y = T.h + R; vy *= -.82; vx += ball.kick; vz *= ball.boost; } }
    return x;
  }
  const xAt = z => ball.x + ball.vx / ball.vz * (z - ball.z);

  function botReads() {
    if (L.perfect) { react = L.react; return; }      // follows the ball itself, see tick
    const trick = m.shot && m.shot !== 'giant' && m.shot !== 'magnet' && rng() < FOOLED[level];
    react = L.react * (trick ? level >= 2 || m.shot === 'skid' ? 3 : 1.6 : 1); plan = lim((trick ? m.shot === 'ghost' || m.shot === 'zigzag' ? xAt(BZ) + (rng() < .5 ? -.35 : .35) : xAt(BZ) : lands(BZ)) + (rng() - .5) * 2 * L.noise, T.x - 1.15, T.x + 1.15);
  }
  function struck(who, s = null) { m.shot = s; last = who; bounces = 0; on('hit', who, s); if (remote) { hits++; away(); send('hit', { b: { ...ball }, s }); } else if (who === 'you') botReads(); }

  function youHit() {
    const off = (ball.x - m.px) / REACH;
    // Where you go: which side of the paddle you hit with, plus how you're swiping
    let tx = lim((ball.x - T.x) * .3 + off * .32 + m.pvx * .22, -.7, .7), tz = T.z - .72 - .3 * m.power - rng() * .15;
    let t = (.72 - .25 * m.power) * (remote ? Math.max(.66, 1 - .025 * hits) : 1);      // long online rallies speed up
    const s = m.armed, away = m.bx > T.x + .05 ? -1 : m.bx < T.x - .05 ? 1 : rng() < .5 ? -1 : 1;      // away: the side the other player isn't on
    ball.z = PZ; plain(); m.armed = null;
    if (s === 'backhand') { tx = -(Math.sign(ball.x - T.x) || -away) * (.3 + rng() * .32); t = Math.min(t, .6); }
    if (s === 'smash') { tx = away * (.1 + rng() * .4); tz = T.z - 1.12; t = Math.min(t, .4); }
    if (s === 'skid') { tx = tx * .6 + away * .25; t = Math.min(t, .6); ball.boost = 2; }
    if (s === 'curve') { tx = away * .1; ball.ax = away * 5; t = Math.min(t, .62); }
    if (s === 'hop') { tx = away * .05; ball.kick = away * 1.9; t = Math.min(t, .62); }
    if (s === 'zigzag') { tx = away * .22; ball.zig = away * 2.5; t = Math.min(t, .6); }
    if (s === 'ghost') ball.ghost = true;
    launch(T.x + tx, tz, t);
    for (let i = 0; i < 8 && Math.abs(lands(BZ) - T.x) > .95; i++) { ball.ax *= .8; ball.kick *= .8; ball.zig *= .8; tx *= .85; launch(T.x + tx, tz, t); }      // always possible to return
    struck('you', s);
  }
  function botHit() {
    ball.z = BZ; plain(); ball.g = L.spin || 1;
    let tx = (rng() * 2 - 1) * L.wide;
    if (level >= 2 && rng() < [.55, .65, .75][level - 2]) tx = -Math.sign(m.px - T.x || 1) * (.35 + rng() * .3);   // Hard and up play away from you
    const deep = T.z + .72 + rng() * .4, t = L.t * (.92 + rng() * .16);
    if (rng() < L.err) {
      if (rng() < .5) launch(T.x + tx, T.z + T.l / 2 + .2 + rng() * .2, t);                // long
      else { launch(T.x + tx, deep, .5, false); ball.vy = Math.min(ball.vy - 1.1, .6); }     // into the net
    } else {
      for (let i = 0; i < 12; i++) { launch(T.x + tx, deep, t); if (Math.abs(xAt(PZ) - T.x) < .95) break; tx *= .85; }
    }
    struck('bot');
  }
  function serve() {
    if (m.phase !== 'serve' || m.server !== 'you') return;
    begin('you');
  }
  function begin(who) {
    plain(); m.shot = null; m.phase = 'rally'; tossed = true; last = who; bounces = 0; hits = 0; rate = 1; passed = false;
    const s = who === 'you' ? 1 : -1;
    ball.z = who === 'you' ? PZ : BZ;
    launch(ball.x + (T.x - ball.x) * .3, T.z + s * .95, who === 'bot' && L.perfect ? .16 : .3, false);
    send('serve', { b: { ...ball } }); on('hit', who);
  }
  function point(who, why) {
    if (m.phase !== 'rally') return;
    m[who]++; m.phase = 'point'; m.wait = 1.35; send('point', { who: who === 'you' ? 'bot' : 'you', why, you: m.bot, bot: m.you }); on('point', who, why);
  }
  function next() {
    if (remote && !remote.first) return;              // the other phone says when
    const done = Math.max(m.you, m.bot) >= m.target, server = (m.you + m.bot) % 4 < 2 ? 'you' : 'bot';
    send('next', { done, server: server === 'you' ? 'bot' : 'you', you: m.bot, bot: m.you });
    turn(done, server);
  }
  function turn(done, server) {
    if (done) { m.phase = 'over'; on('over'); return; }
    m.server = server; plain(); m.shot = null;
    m.phase = 'serve'; m.wait = m.server === 'you' ? 4 : .9; if (!remote) goal = T.x; on('serve', m.server);
  }

  // Something from the other phone
  function receive(d) {
    const nums = (o, ...k) => o && typeof o === 'object' && k.every(n => Number.isFinite(o[n]) && Math.abs(o[n]) < 1e4);
    m.quiet = 0;
    if (d.k === 'p' && nums(d, 'x')) goal = lim(2 * T.x - d.x, T.x - 1.05, T.x + 1.05);
    else if (d.k === 'q' && nums(d, 's')) send('a', { s: d.s });
    else if (d.k === 'a' && nums(d, 's')) { const r = clock - d.s; if (r >= 0) m.rtt += (Math.min(.5, r) - m.rtt) * .3; }
    else if (m.phase === 'over') return;
    else if ((d.k === 'hit' || d.k === 'serve' || d.k === 'go') && nums(d.b, 'x', 'y', 'z', 'vx', 'vy', 'vz')) {
      Object.assign(ball, flip(d.b)); m.phase = 'rally'; last = 'bot'; bounces = 0; tossed = d.k === 'serve'; rate = 1;
      if (d.k === 'serve') hits = 0; else if (d.k === 'hit') hits++;
      m.shot = d.k === 'hit' && SPECIAL.includes(d.s) ? d.s : null;
      if (d.k !== 'go') on('hit', 'bot', d.k === 'hit' ? m.shot : undefined);
    }
    else if (d.k === 'miss') passed = true;
    else if (d.k === 'point' && nums(d, 'you', 'bot')) {
      Object.assign(m, { you: d.you, bot: d.bot, phase: 'point', wait: 1.35 }); passed = true; rate = 1; on('point', d.who === 'you' ? 'you' : 'bot', d.why);
    }
    else if (d.k === 'next' && nums(d, 'you', 'bot')) { Object.assign(m, { you: d.you, bot: d.bot }); turn(d.done === true, d.server === 'you' ? 'you' : 'bot'); }
  }
  let clock = 0;

  function fly(dt) {
    // Your shot has reached your friend: hold it there until their phone says hit or miss
    if (remote && m.phase === 'rally' && last === 'you' && !tossed) { if (!passed && ball.z <= BZ && ball.vz < 0) return; dt *= rate; }
    const oz = ball.z, oy = ball.y;
    ball.vy -= G * ball.g * dt; ball.vx += ball.ax * dt; ball.zt += dt; ball.x += (ball.vx + (m.phase === 'rally' ? dart(ball.zig, ball.zt) : 0)) * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    const rally = m.phase === 'rally', dx = Math.abs(ball.x - T.x), dz = Math.abs(ball.z - T.z);
    // Net
    if ((oz - T.z) * (ball.z - T.z) < 0 && ball.y > T.h - .05 && ball.y < T.h + T.net + R * .4 && dx < T.w / 2 + .15) {
      ball.z = oz; ball.vz *= -.1; ball.vx *= .3; ball.vy *= .4; plain(); on('net');
    }
    // Table top
    if (ball.vy < 0 && oy >= T.h + R - .02 && ball.y < T.h + R && dx < T.w / 2 + R && dz < T.l / 2 + R) {
      const hard = ball.vy < -.45;      // a ball settling on the table goes quiet
      ball.y = T.h + R; ball.g = 1; ball.vy = Math.min(-ball.vy * .82, 2.9); if (hard) on('bounce');
      const side = ball.z > T.z ? 'you' : 'bot';
      if (side !== last) { ball.vx += ball.kick; ball.vz *= ball.boost; ball.kick = 0; ball.boost = 1; }
      if (rally && tossed) {            // first bounce of a serve, on the server's own side
        if (!remote || last === 'you') tossed = false;
        if (last === 'you') { launch(T.x + lim(m.pvx * .2 + (rng() - .5) * .4, -.55, .55), T.z - .85, .52); if (remote) { away(); send('go', { b: { ...ball } }); } else botReads(); }
        else if (!remote) { ball.g = L.spin || 1; launch(T.x + (rng() * 2 - 1) * L.wide * .8, T.z + .85 + rng() * .2, .4 * (L.perfect ? .5 : 1) + L.t * .2); }
      } else if (rally) {
        if (!judge()) bounces++;
        else if (side === last) point(last === 'you' ? 'bot' : 'you', 'net');
        else if (++bounces === 2) point(last, 'win');
      }
    }
    if (rally && m.phase === 'rally') {
      if (last === 'bot' && bounces === 1 && ball.vz > 0 && oz < PZ && ball.z >= PZ && Math.abs(ball.x - m.px) < reach()) return youHit();
      if (remote && last === 'bot' && ball.vz > 0 && oz < PZ && ball.z >= PZ) send('miss');
      if (!remote && last === 'you' && bounces === 1 && ball.vz < 0 && oz > BZ && ball.z <= BZ && (L.perfect || Math.abs(ball.x - m.bx) < BOT_REACH)) return botHit();      // perfect: never misses
      if (judge() && (ball.y < T.h - .12 || ball.z > PZ + .45 || ball.z < BZ - .45))
        bounces ? point(last, 'win') : point(last === 'you' ? 'bot' : 'you', 'out');
    }
    // Room: carpet, side walls, end wall, back of the couch
    if (ball.y < R) { ball.ax = 0; if (ball.vy < -.7) on('floor'); ball.y = R; ball.vy *= -.55; ball.vx *= .8; ball.vz *= .8; }
    const wx = ROOM.w / 2 - .05, wz = ROOM.l / 2 - .05;
    if (Math.abs(ball.x) > wx) { ball.x = wx * Math.sign(ball.x); ball.vx *= -.6; }
    if (Math.abs(ball.z) > wz) { ball.z = wz * Math.sign(ball.z); ball.vz *= -.5; }
    if (ball.z < -.08 && ball.z > -.4 && ball.vz < 0 && ball.y < .9 && Math.abs(ball.x - COUCH_X) < 1.24) { ball.z = -.08; ball.vz *= -.3; }
  }

  function tick(dt) {
    // Your paddle: follows your finger sideways, and lines its height up with the ball for you
    const o = m.px;
    if (m.armed === 'magnet' && m.phase === 'rally' && last === 'bot' && !tossed && ball.vz > 0 && ball.z < PZ) m.aim = lands(PZ);
    m.aim = lim(m.aim, T.x - 1.05, T.x + 1.05);
    m.px += (m.aim - m.px) * (1 - Math.exp(-28 * dt));
    m.pvx += ((m.px - o) / dt - m.pvx) * (1 - Math.exp(-16 * dt)); m.pvx = lim(m.pvx, -3, 3);
    const coming = m.phase === 'rally' && last === 'bot' && bounces === 1 && ball.vz > 0;
    m.py += ((coming ? lim(ball.y, .85, 1.25) : .98) - m.py) * (1 - Math.exp(-14 * dt));
    // The bot, or your friend's paddle gliding to where they last said it was
    clock += dt;
    if (remote) {
      m.quiet += dt; m.bx += (goal - m.bx) * (1 - Math.exp(-18 * dt));
      if ((beat -= dt) <= 0) { beat = 1; send('q', { s: clock }); }
    } else if (m.phase === 'rally' && last === 'you' && !tossed) { if ((react -= dt) <= 0) goal = L.perfect ? lim(bounces && !ball.zig ? xAt(BZ) : lands(BZ), T.x - 1.6, T.x + 1.6) : plan; }
    else if (m.phase === 'rally' && last === 'bot') goal = T.x + (m.bx - T.x) * .3;
    if (!remote) m.bx += lim(goal - m.bx, -L.speed * dt, L.speed * dt);
    const theirs = m.phase === 'rally' && last === 'you' && bounces === 1;
    m.by += ((theirs ? lim(ball.y, .85, 1.3) : 1) - m.by) * (1 - Math.exp(-12 * dt));

    if (m.phase === 'over') return;
    if (m.phase === 'ready' || m.phase === 'serve') {
      const mine = m.server === 'you';
      Object.assign(ball, { x: mine ? m.px : m.bx, y: (mine ? m.py : m.by) + .04, z: mine ? PZ - .07 : BZ + .07, vx: 0, vy: 0, vz: 0 });
    } else fly(dt);
    if (m.phase !== 'rally') {
      m.wait -= dt;
      if (m.wait <= 0) { if (m.phase !== 'serve') next(); else if (!remote || m.server === 'you') begin(m.server); }
    }
  }
  function step(dt) { over += dt; while (over >= STEP) { over -= STEP; tick(STEP); } }
  return m;
}
if (typeof module !== 'undefined') module.exports = { createMatch, SPECIAL, LEVELS, TABLE, ROOM };
