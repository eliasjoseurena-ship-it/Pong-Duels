/* Badges: small pictures next to a player's name. Each player wears one at a time, picked under Customize.
   Every phone checks for itself who may wear the check mark, OG and #1 (see badgeOf in board.js). The rest are earned by playing. */
const BADGES = (() => {
  const disc = (x, c) => { x.fillStyle = c; x.beginPath(); x.arc(21, 21, 21, 0, 7); x.fill(); };
  const pill = (x, c, ink, text) => {
    x.fillStyle = c; x.beginPath(); x.roundRect(0, 0, 63, 42, 12); x.fill();
    x.fillStyle = ink; x.font = '29px "Lilita One", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 31.5, 23);
  };
  // Drawn 42 high, and 42 or 63 wide. how: what to do to unlock it
  return {
    check: { name: 'Verified', how: 'Only for the owner', w: 42, draw(x) {
      disc(x, '#2f9bff'); x.strokeStyle = '#fff'; x.lineWidth = 6; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(12, 22); x.lineTo(19, 29); x.lineTo(31, 14); x.stroke(); } },
    og: { name: 'OG', how: "Can't be earned", w: 63, draw(x) { pill(x, '#ffc93c', '#4a2600', 'OG'); } },
    first: { name: 'Number 1', how: 'Be #1 on the leaderboard', w: 63, draw(x) { pill(x, '#ff3d4a', '#fff', '#1'); } },
    slayer: { name: 'On Fire', how: 'Beat the Extreme bot', w: 42, draw(x) {
      disc(x, '#5b1408'); for (const [c, k] of [['#ff7a1a', 1], ['#ffd84a', .55]]) {
        x.save(); x.translate(21, 36); x.scale(k, k); x.fillStyle = c; x.beginPath(); x.moveTo(1, -31); x.bezierCurveTo(4, -22, 14, -19, 12, -8); x.bezierCurveTo(11, -2, 6, 1, 0, 1); x.bezierCurveTo(-7, 1, -12, -3, -12, -10); x.bezierCurveTo(-12, -15, -9, -18, -7, -21); x.bezierCurveTo(-6, -17, -5, -16, -3, -15); x.bezierCurveTo(-4, -21, -3, -27, 1, -31); x.fill(); x.restore(); } } },
    duel: { name: 'Duelist', how: 'Win 5 online matches', w: 42, draw(x) {
      disc(x, '#1c7a45'); for (const [s, c] of [[1, '#ff4a4a'], [-1, '#fff']]) {
        x.save(); x.translate(21, 22); x.rotate(s * .7); x.fillStyle = '#e0a868'; x.fillRect(-2.5, 2, 5, 14); x.fillStyle = c; x.strokeStyle = '#1c7a45'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(0, -6, 8, 9.5, 0, 0, 7); x.fill(); x.stroke(); x.restore(); } } },
    star: { name: 'Rising Star', how: 'Reach level 5', w: 42, draw(x) {
      disc(x, '#6a35c9'); x.fillStyle = '#ffe27a'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 6.5 : 15; x.lineTo(21 + Math.cos(a) * r, 21 + Math.sin(a) * r); } x.fill(); } },
    rich: { name: 'Collector', how: 'Unlock every paddle', w: 42, draw(x) {
      disc(x, '#0d3b66'); const at = (c, ...p) => { x.fillStyle = c; x.beginPath(); for (const [a, b] of p) x.lineTo(a, b); x.fill(); };
      at('#5fd8ff', [8, 17], [14, 9], [28, 9], [34, 17], [21, 34]); at('#c6f4ff', [14, 17], [21, 9], [28, 17]); at('#2fa8e0', [28, 17], [34, 17], [21, 34]); at('#9be9ff', [14, 17], [28, 17], [21, 34]); } }
  };
})();
// Draws one with its left edge at x0, h pixels high around cy. Returns how wide it is
const badgeWidth = (id, h) => BADGES[id].w * h / 42;
function drawBadge(x, id, x0, cy, h) { x.save(); x.translate(x0, cy - h / 2); x.scale(h / 42, h / 42); BADGES[id].draw(x); x.restore(); return badgeWidth(id, h); }
// The same as a picture for menus
const badgePics = {};
function badgeImg(id, h) {
  const img = document.createElement('img'); let src = badgePics[id];
  if (!src) {
    const c = document.createElement('canvas'); c.width = badgeWidth(id, 126); c.height = 126; drawBadge(c.getContext('2d'), id, 0, 63, 126); src = c.toDataURL();
    if (!document.fonts || document.fonts.check('29px "Lilita One"')) badgePics[id] = src;       // not kept while the font is still loading
  }
  img.src = src; img.alt = BADGES[id].name; img.className = 'badge'; img.width = badgeWidth(id, h); img.height = h; return img;
}
