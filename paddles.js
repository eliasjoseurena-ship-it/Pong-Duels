/* Paddles, their abilities, and the coins that unlock them. Everything is saved on this phone.
   Coins come from playing: one for each point you score, plus a bonus for winning. */
const ABILITIES = {
  // color: the ball while the ability is on it
  backhand: { name: 'Backhand', price: 15, color: '#ffd257', says: 'Snaps the ball sharply across the table' },
  smash: { name: 'Smash', price: 20, color: '#ff6a3d', says: 'Hits the ball super fast' },
  skid: { name: 'Skid', price: 25, color: '#ff9f2e', says: 'The ball speeds up when it bounces' },
  curve: { name: 'Curve', price: 25, color: '#5be37d', says: 'The ball bends through the air' },
  hop: { name: 'Hop', price: 25, color: '#c4f04a', says: 'The ball jumps sideways when it bounces' },
  giant: { name: 'Giant', price: 30, color: '#6fb4ff', says: 'Your paddle grows until your next hit' },
  ghost: { name: 'Ghost', price: 35, color: '#c99bff', says: 'The ball is hard for the other player to see' },
  magnet: { name: 'Magnet', price: 40, color: '#ffe9a0', says: 'Your paddle finds the next ball by itself' },
  zigzag: { name: 'Zigzag', price: 35, color: '#4af0ff', says: 'The ball darts from side to side' }
};
const WARM_UP = 2, RECHARGE = 5;             // hits before an ability is ready the first time, and after each use
// perk: what a paddle does all the time, for free. warm, recharge: used instead of WARM_UP and RECHARGE. size: how much bigger it is
// front, back: the two sides. art: what's painted on the front. To add a paddle, put it at the end: friends' phones know it by its place in the list
const PADDLES = [
  { id: 'classic', name: 'Classic', price: 0, front: '#d81e2a', back: '#151619', has: ['backhand'] },
  { id: 'blaze', name: 'Blaze', price: 60, front: '#f26a1b', back: '#7a1510', has: ['smash', 'skid'], art(x) {
    for (const [c, h, w] of [['#ffb02e', 150, 1], ['#ffe27a', 90, .62]]) { x.fillStyle = c; x.beginPath(); x.moveTo(0, 256); for (let i = 0; i < 5; i++) { const a = 128 + (i - 2.5) * 54 * (w + .25), b = 54 * (w + .25), t = h * [.7, 1, .8, 1.1, .65][i]; x.quadraticCurveTo(a + b * .1, 256 - t * .5, a + b * .5, 256 - t); x.quadraticCurveTo(a + b * .7, 256 - t * .5, a + b, 236); } x.lineTo(256, 256); x.fill(); } } },
  { id: 'viper', name: 'Viper', price: 100, front: '#1f9d4d', back: '#0d3b22', has: ['curve', 'hop'], art(x) {
    x.strokeStyle = '#0f6b32'; x.lineWidth = 5; for (let j = -1; j < 9; j++) for (let i = -1; i < 9; i++) { const a = i * 32 + (j % 2) * 16, b = j * 32; x.beginPath(); x.arc(a + 16, b, 18, 0, Math.PI); x.stroke(); }
    x.fillStyle = '#d6f53d'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(128 + s * 40, 110, 24, 14, s * .45, 0, 7); x.fill(); } x.fillStyle = '#0a1f10'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(128 + s * 40, 110, 5, 13, 0, 0, 7); x.fill(); } } },
  { id: 'titan', name: 'Titan', price: 150, front: '#2f6fd0', back: '#c3ccd8', has: ['giant', 'backhand'], art(x) {
    x.lineWidth = 26; x.lineJoin = 'round'; for (const [c, y] of [['#cfe0f7', 60], ['#8fb6ee', 112], ['#cfe0f7', 164]]) { x.strokeStyle = c; x.beginPath(); x.moveTo(40, y); x.lineTo(128, y + 48); x.lineTo(216, y); x.stroke(); } } },
  { id: 'phantom', name: 'Phantom', price: 220, front: '#5a2a9c', back: '#120a1e', has: ['ghost', 'curve'], art(x) {
    x.fillStyle = '#efe6ff'; x.beginPath(); x.arc(128, 104, 56, Math.PI, 0); x.lineTo(184, 190); for (let i = 0; i < 4; i++) x.quadraticCurveTo(177 - i * 28, 168 + (i % 2) * 6, 156 - i * 28, 190); x.fill();
    x.fillStyle = '#2a1250'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(128 + s * 21, 104, 10, 15, 0, 0, 7); x.fill(); } } },
  { id: 'champion', name: 'Champion', price: 350, front: '#e8b21e', back: '#a3121b', has: ['magnet', 'smash'], perk: { says: 'Bigger, and charges faster', warm: 1, recharge: 3, size: 1.25 }, art(x) {
    x.fillStyle = '#a3121b'; x.beginPath(); x.moveTo(58, 180); x.lineTo(44, 84); x.lineTo(92, 124); x.lineTo(128, 60); x.lineTo(164, 124); x.lineTo(212, 84); x.lineTo(198, 180); x.fill();
    x.fillStyle = '#fff3c4'; for (const [a, b] of [[44, 80], [128, 56], [212, 80]]) { x.beginPath(); x.arc(a, b, 11, 0, 7); x.fill(); } x.fillRect(62, 158, 132, 10); } },
  { id: 'frost', name: 'Frost', price: 130, front: '#7fd0f2', back: '#e9f8ff', has: ['hop', 'giant'], art(x) {
    x.strokeStyle = '#fff'; x.lineWidth = 13; x.lineCap = 'round'; x.save(); x.translate(128, 122);
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -84); x.moveTo(-22, -74); x.lineTo(0, -50); x.lineTo(22, -74); x.stroke(); x.rotate(Math.PI / 3); }
    x.fillStyle = '#2f8fc4'; x.beginPath(); x.arc(0, 0, 13, 0, 7); x.fill(); x.restore(); } },
  { id: 'bolt', name: 'Bolt', price: 180, front: '#1b2f86', back: '#f7d21e', has: ['zigzag', 'skid'], art(x) {
    x.lineJoin = 'round'; x.beginPath(); for (const [a, b] of [[152, 22], [66, 134], [118, 134], [92, 226], [192, 98], [136, 98]]) x.lineTo(a, b); x.closePath();
    x.strokeStyle = '#4af0ff'; x.lineWidth = 16; x.stroke(); x.fillStyle = '#ffe83d'; x.fill(); } },
  { id: 'galaxy', name: 'Galaxy', price: 280, front: '#24104f', back: '#e04fb0', has: ['ghost', 'backhand'], art(x) {
    x.lineCap = 'round'; for (const [turn, c] of [[0, '#ff6ad5'], [Math.PI, '#6ab8ff']]) for (let i = 0; i < 60; i++) { const a = turn + i * .085, r = 10 + i * 1.55; x.fillStyle = c; x.globalAlpha = 1 - i / 75; x.beginPath(); x.arc(128 + Math.cos(a) * r, 124 + Math.sin(a) * r * .8, 13 - i * .13, 0, 7); x.fill(); }
    x.globalAlpha = 1; x.fillStyle = '#fff6d6'; x.beginPath(); x.arc(128, 124, 17, 0, 7); x.fill(); for (const [a, b, r] of [[52, 60, 5], [200, 48, 6], [214, 170, 5], [48, 178, 6], [126, 30, 4], [90, 214, 5], [172, 214, 4]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } } }
];
// Coins from the owner. The player's own phone picks its gift up, once, the next time it opens the game. at: when it was given.
// Only someone who already had the name then gets it. To give another one, add a line with a new id
const GIFTS = [{ id: 'g1', to: 'BenNov 226', coins: 15, at: 1798482107156 }];
const wallet = (() => {
  const KEY = 'pong-duels-coins', w = { coins: 0, paddles: ['classic'], skills: [], gifts: [] };      // skills: 'paddle:ability'
  let isNew = true;
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) {
      isNew = false; w.coins = Math.max(0, Math.floor(+s.coins) || 0);
      w.gifts = GIFTS.map(g => g.id).filter(id => s.gifts?.includes?.(id));
      w.paddles = PADDLES.map(p => p.id).filter(id => id === 'classic' || s.paddles?.includes?.(id));
      w.skills = PADDLES.flatMap(p => p.has.map(a => `${p.id}:${a}`)).filter(k => s.skills?.includes?.(k));
    }
  } catch {}
  const save = () => { isNew = false; try { localStorage.setItem(KEY, JSON.stringify(w)); } catch {} };
  const pay = n => w.coins >= n && (w.coins -= n, true);
  const api = {
    coins: () => w.coins, isNew: () => isNew,
    add(n) { w.coins += n; save(); },
    owns: i => !!PADDLES[i] && (!!board.owner?.() || w.paddles.includes(PADDLES[i].id)),      // the owner has them all
    knows: (i, a) => w.skills.includes(`${PADDLES[i].id}:${a}`),
    // Opens this player's gifts and gives back how many coins were in them
    open(mine) { let n = 0; for (const g of GIFTS) if (!w.gifts.includes(g.id) && mine(g.to, g.at)) { w.gifts.push(g.id); n += g.coins; } if (n) api.add(n); return n; },
    // Both give back whether it worked. An ability can only be bought for a paddle you have
    buy(i) { if (api.owns(i) || !PADDLES[i] || !pay(PADDLES[i].price)) return false; w.paddles.push(PADDLES[i].id); save(); return true; },
    learn(i, a) { if (!api.owns(i) || !PADDLES[i].has.includes(a) || api.knows(i, a) || !pay(ABILITIES[a].price)) return false; w.skills.push(`${PADDLES[i].id}:${a}`); save(); return true; }
  };
  return api;
})();
// The order on the shop's shelf, worst to best: how many points each paddle won with both abilities in thousands of simulated rallies.
// The list above keeps its order, because saved picks and friends' phones go by the position in it
const SHELF = ['classic', 'titan', 'frost', 'bolt', 'blaze', 'galaxy', 'viper', 'phantom', 'champion'].map(id => PADDLES.findIndex(p => p.id === id));
PADDLES.forEach((p, i) => { if (!SHELF.includes(i)) SHELF.push(i); });      // a new one that isn't ranked yet
// What a finished match pays. level: Easy, Normal, Hard, Extreme, Impossible, or null for a match against a friend. goal: how many points it went to
const matchCoins = (points, won, level, goal) => points + (won ? level === null ? 20 : Math.round([5, 10, 20, 30, 40][level] * (goal + 5) / 10) : 0);
