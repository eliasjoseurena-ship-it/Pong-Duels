/* Match rules and ball physics. No drawing in here, so it can be tested on its own.
   You are at the +Z end of the table, the bot is at the -Z end. Metres and seconds. */
const ROOM = { w: 8, l: 9 };
const COUCH_X = .1;
const TABLE = { x: -1.5, z: 2.1, w: 1.525, l: 2.74, h: .76, net: .1525 };
const LEVELS = [
  // speed: how fast it moves, react: delay before it reads your shot, noise: how badly it misjudges,
  // err: chance of a bad shot, t: flight time of its shots (lower is faster), wide: how far from centre it aims,
  // reach: how close your paddle has to be to the ball to hit it
  { name: 'Easy',   speed: .75, react: .36, noise: .08, err: .14, t: .88, wide: .34, reach: .22 },
  { name: 'Normal', speed: 1.25, react: .27, noise: .05, err: .10, t: .68, wide: .56, reach: .18 },
  { name: 'Hard',   speed: 1.9, react: .19, noise: .03, err: .06, t: .53, wide: .68, reach: .16 }
];
function createMatch({ seconds, level, you = 0, bot = 0, on = () => {}, rng = Math.random }) {
  const L = LEVELS[level], T = TABLE, G = 9.8, R = .024, STEP = 1 / 200;
  const PZ = T.z + T.l / 2 + .15, BZ = T.z - T.l / 2 - .15;       // where each paddle meets the ball
  const REACH = L.reach, BOT_REACH = .11;
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  const ball = { x: T.x, y: 1, z: PZ, vx: 0, vy: 0, vz: 0 };
  const m = {
    you, bot, left: seconds, level, phase: 'ready', wait: 1.4, server: 'you', ball, PZ, BZ, R,
    aim: T.x, px: T.x, py: 1, pvx: 0, power: 0, bx: T.x, by: 1, step, serve
  };
  let last = null, bounces = 0, tossed = false, goal = T.x, react = 0, plan = T.x, over = 0;

  // Send the ball so it lands on (tx, tz) after t seconds, slowing it down until it clears the net
  function launch(tx, tz, t, clear = true) {
    const y1 = T.h + R; let vy;
    for (let i = 0; i < 30; i++, t += .03) {
      vy = (y1 - ball.y + G / 2 * t * t) / t;
      const k = t * (T.z - ball.z) / (tz - ball.z);
      if (!clear || k <= 0 || k >= t || ball.y + vy * k - G / 2 * k * k > T.h + T.net + R + .03) break;
    }
    ball.vx = (tx - ball.x) / t; ball.vz = (tz - ball.z) / t; ball.vy = vy;
  }
  const xAt = z => ball.x + ball.vx / ball.vz * (z - ball.z);

  function botReads() { react = L.react; plan = lim(xAt(BZ) + (rng() - .5) * 2 * L.noise, T.x - 1.15, T.x + 1.15); }
  function struck(who) { last = who; bounces = 0; on('hit', who); if (who === 'you') botReads(); }

  function youHit() {
    const off = (ball.x - m.px) / REACH;
    // Where you go: which side of the paddle you hit with, plus how you're swiping
    const tx = T.x + lim((ball.x - T.x) * .3 + off * .32 + m.pvx * .22, -.7, .7);
    ball.z = PZ;
    launch(tx, T.z - .72 - .3 * m.power - rng() * .15, .72 - .25 * m.power);
    struck('you');
  }
  function botHit() {
    ball.z = BZ;
    let tx = (rng() * 2 - 1) * L.wide;
    if (level === 2 && rng() < .55) tx = -Math.sign(m.px - T.x || 1) * (.35 + rng() * .3);   // Hard plays away from you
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
    m.phase = 'rally'; tossed = true; last = who; bounces = 0;
    const s = who === 'you' ? 1 : -1;
    ball.z = who === 'you' ? PZ : BZ;
    launch(ball.x + (T.x - ball.x) * .3, T.z + s * .95, .3, false);
    on('hit', who);
  }
  function point(who, why) {
    if (m.phase !== 'rally') return;
    m[who]++; m.phase = 'point'; m.wait = 1.35; on('point', who, why);
  }
  function next() {
    if (m.left <= 0) { m.phase = 'over'; on('over'); return; }
    m.server = (m.you + m.bot) % 4 < 2 ? 'you' : 'bot';
    m.phase = 'serve'; m.wait = m.server === 'you' ? 4 : .9; goal = T.x; on('serve', m.server);
  }

  function fly(dt) {
    const oz = ball.z, oy = ball.y;
    ball.vy -= G * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    const rally = m.phase === 'rally', dx = Math.abs(ball.x - T.x), dz = Math.abs(ball.z - T.z);
    // Net
    if ((oz - T.z) * (ball.z - T.z) < 0 && ball.y > T.h - .05 && ball.y < T.h + T.net + R * .4 && dx < T.w / 2 + .15) {
      ball.z = oz; ball.vz *= -.1; ball.vx *= .3; ball.vy *= .4; on('net');
    }
    // Table top
    if (ball.vy < 0 && oy >= T.h + R - .02 && ball.y < T.h + R && dx < T.w / 2 + R && dz < T.l / 2 + R) {
      const hard = ball.vy < -.45;      // a ball settling on the table goes quiet
      ball.y = T.h + R; ball.vy = Math.min(-ball.vy * .82, 2.9); if (hard) on('bounce');
      const side = ball.z > T.z ? 'you' : 'bot';
      if (rally && tossed) {            // first bounce of a serve, on the server's own side
        tossed = false;
        if (last === 'you') { launch(T.x + lim(m.pvx * .2 + (rng() - .5) * .4, -.55, .55), T.z - .85, .52); botReads(); }
        else launch(T.x + (rng() * 2 - 1) * L.wide * .8, T.z + .85 + rng() * .2, .4 + L.t * .2);
      } else if (rally) {
        if (side === last) point(last === 'you' ? 'bot' : 'you', 'net');
        else if (++bounces === 2) point(last, 'win');
      }
    }
    if (rally && m.phase === 'rally') {
      if (last === 'bot' && bounces === 1 && ball.vz > 0 && oz < PZ && ball.z >= PZ && Math.abs(ball.x - m.px) < REACH) return youHit();
      if (last === 'you' && bounces === 1 && ball.vz < 0 && oz > BZ && ball.z <= BZ && Math.abs(ball.x - m.bx) < BOT_REACH) return botHit();
      if (ball.y < T.h - .12 || ball.z > PZ + .45 || ball.z < BZ - .45)
        bounces ? point(last, 'win') : point(last === 'you' ? 'bot' : 'you', 'out');
    }
    // Room: carpet, side walls, end wall, back of the couch
    if (ball.y < R) { if (ball.vy < -.7) on('floor'); ball.y = R; ball.vy *= -.55; ball.vx *= .8; ball.vz *= .8; }
    const wx = ROOM.w / 2 - .05, wz = ROOM.l / 2 - .05;
    if (Math.abs(ball.x) > wx) { ball.x = wx * Math.sign(ball.x); ball.vx *= -.6; }
    if (Math.abs(ball.z) > wz) { ball.z = wz * Math.sign(ball.z); ball.vz *= -.5; }
    if (ball.z < -.08 && ball.z > -.4 && ball.vz < 0 && ball.y < .9 && Math.abs(ball.x - COUCH_X) < 1.24) { ball.z = -.08; ball.vz *= -.3; }
  }

  function tick(dt) {
    // Your paddle: follows your finger sideways, and lines its height up with the ball for you
    const o = m.px;
    m.aim = lim(m.aim, T.x - 1.05, T.x + 1.05);
    m.px += (m.aim - m.px) * (1 - Math.exp(-28 * dt));
    m.pvx += ((m.px - o) / dt - m.pvx) * (1 - Math.exp(-16 * dt)); m.pvx = lim(m.pvx, -3, 3);
    const coming = m.phase === 'rally' && last === 'bot' && bounces === 1 && ball.vz > 0;
    m.py += ((coming ? lim(ball.y, .85, 1.25) : .98) - m.py) * (1 - Math.exp(-14 * dt));
    // The bot
    if (m.phase === 'rally' && last === 'you' && !tossed) { if ((react -= dt) <= 0) goal = plan; }
    else if (m.phase === 'rally' && last === 'bot') goal = T.x + (m.bx - T.x) * .3;
    m.bx += lim(goal - m.bx, -L.speed * dt, L.speed * dt);
    const theirs = m.phase === 'rally' && last === 'you' && bounces === 1;
    m.by += ((theirs ? lim(ball.y, .85, 1.3) : 1) - m.by) * (1 - Math.exp(-12 * dt));

    if (m.phase === 'over') return;
    if (m.phase !== 'ready' && m.left > 0) m.left = Math.max(0, m.left - dt);
    if (m.phase === 'ready' || m.phase === 'serve') {
      const mine = m.server === 'you';
      Object.assign(ball, { x: mine ? m.px : m.bx, y: (mine ? m.py : m.by) + .04, z: mine ? PZ - .07 : BZ + .07, vx: 0, vy: 0, vz: 0 });
    } else fly(dt);
    if (m.phase !== 'rally') {
      m.wait -= dt;
      if (m.wait <= 0) m.phase === 'serve' ? begin(m.server) : next();
    }
  }
  function step(dt) { over += dt; while (over >= STEP) { over -= STEP; tick(STEP); } }
  return m;
}
if (typeof module !== 'undefined') module.exports = { createMatch, LEVELS, TABLE, ROOM };
