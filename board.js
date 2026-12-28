/* Live leaderboard. One document per player at scores/<their id>: { pts, wins, draws, losses }.
   Names are never stored: they are looked up each time the board is drawn. */
const WIN_POINTS = [1, 2, 3, 4, 5], ONLINE_POINTS = 3;              // Easy, Normal, Hard, Extreme, Impossible. ONLINE_POINTS: beating a friend
const pointsFor = level => level === null ? ONLINE_POINTS : WIN_POINTS[level], MOST = Math.max(...WIN_POINTS, ONLINE_POINTS);      // level null: online
// The public link has no server of its own. Scores travel through free public message servers (MQTT), which remember the
// last message of each player. Anyone can write to those servers, so every phone checks what it gets:
// - each player's row is signed with a key that never leaves their phone, so nobody can change someone else's row
// - phones remember the top rows and put them back if a server forgets or someone wipes them
// - points must fit the wins, and the matches must fit in the time since that player started
// A made-up score that passes those checks is still possible. Put its id in BANNED to take it off the wall.
const SERVERS = ['wss://mqtt.eclipseprojects.io/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'], ROOM_TOPIC = 'pong-duels-wall/v1/', LIST_TOPIC = 'pong-duels-rooms/v2/', BAN_TOPIC = 'pong-duels-bans/v2/', HERE_TOPIC = 'pong-duels-here/v1/', NAME_TOPIC = 'pong-duels-names/v1/', OG_TOPIC = 'pong-duels-og/v1/', MOVE_TOPIC = 'pong-duels-moves/v1/';
const BANNED = [], OPENED = Date.UTC(2026, 11, 25);
// Players banned from the whole game. A name here counts only for players who started before BAN_BEFORE, so someone new can use it.
// (lower case). The owner's phone turns it into a signed ban on that player's id, which stays when they change their name.
// To lift every ban so far, raise the numbers in BAN_TOPIC, banMarks and me.out2: phones forget the old ones
const BAN_NAMES = [], BAN_BEFORE = Date.UTC(2026, 11, 26, 20, 30);
// Players with the OG badge. Works the same way: the owner's phone signs it for the player's id, so it stays when they change their name
const OG_NAMES = ['dark prince'];
// Everyone starts with a random name from these words. They can type their own instead, which goes through the filter in names.js
const NAME_A = ['Turbo', 'Spicy', 'Sneaky', 'Mighty', 'Cosmic', 'Golden', 'Rapid', 'Lucky', 'Funky', 'Epic', 'Icy', 'Sleepy', 'Wild', 'Shadow', 'Neon', 'Thunder', 'Jumpy', 'Royal', 'Silent', 'Hyper', 'Crispy', 'Laser', 'Brave', 'Dizzy', 'Mega', 'Salty', 'Electric', 'Cheesy', 'Stormy', 'Ultra', 'Fuzzy', 'Magic', 'Swift', 'Grumpy', 'Super', 'Jolly', 'Atomic', 'Smooth', 'Chilly', 'Zesty'];
const NAME_B = ['Taco', 'Panda', 'Ninja', 'Paddle', 'Shark', 'Waffle', 'Falcon', 'Robot', 'Tiger', 'Pickle', 'Wizard', 'Dragon', 'Penguin', 'Comet', 'Nacho', 'Viper', 'Yeti', 'Llama', 'Rocket', 'Donut', 'Wolf', 'Gecko', 'Pirate', 'Noodle', 'Eagle', 'Burrito', 'Cobra', 'Koala', 'Pretzel', 'Phoenix', 'Bean', 'Raptor', 'Muffin', 'Otter', 'Titan', 'Mango', 'Moose', 'Knight', 'Cookie', 'Lizard'];
// One name isn't in the lists: the owner's. Typing the owner's code unlocks this key, which signs "this player is the owner". Every phone
// checks that signature, so the name can't be faked. The code itself is not in this file, and the box is useless without it
const OWNER = { name: 'Elias', pub: 'BNQkIZZAYvjk2kqZZ83IcgVfhdrDoVSb8zyg0cOmHYSynuk12MebJXYoPfikd2gsFyd4NRNeb9xaNqatCPyQhMI=', salt: 'ZDL0MN943E5Gf9JfYN4Fjw==', iv: 'qnxJfMauaNJYh76x', box: 'n5IaXaYgzfFJ2oRqm1cVyERypxgebsdKcbQNRyOKyY4cyBRj1SAA7DdwtaKYPR+Mm/3kwZpga5VXziC3/Ud7qNb/uOg+Unq4XLzXtIjR5ge2nLEuMm/dvbFxBBokgFiHMg3UqbBDbhy6F/235wJ1XNO7jkuqp9YowyZ7i6fmQIrqWYpY1u6gjoPpzN5VlMuLXhR1AYztSEf7MQ==' };
const board = window.claude?.use ? (() => {
  const hosted = !!window.claude?.use;      // the shared scores only exist where Claude hosts the game
  let db = null, user = null, myId = null, rows = [], names = {}, state = 'wait', draw = () => {}, saving = Promise.resolve();
  const n = v => Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  const clean = d => ({ pts: n(d?.pts), wins: n(d?.wins), draws: n(d?.draws), losses: n(d?.losses) });
  const view = () => {
    const mine = rows.findIndex(r => r.id === myId);
    return { state, top: rows.slice(0, 5).map((r, i) => ({ ...r, rank: i + 1, me: i === mine, name: names[r.id] || (i === mine ? 'You' : 'Player') })), mine: mine < 0 ? null : { ...rows[mine], rank: mine + 1 } };
  };
  async function connect() {
    if (!hosted) { state = 'away'; return draw(view()); }
    const slow = setTimeout(() => { if (state === 'wait') { state = 'slow'; draw(view()); } }, 10000);
    [db, user] = await Promise.all([claude.use('db'), claude.use('user')]).catch(() => [null, null]);
    if (!db) { clearTimeout(slow); state = 'off'; return draw(view()); }
    myId = await user?.id() ?? null;
    db.collection('scores').orderBy('pts', 'desc').limit(200).onSnapshot(async snap => {
      if (snap.empty && snap.metadata.fromCache) return;
      clearTimeout(slow); state = 'live';
      rows = snap.docs.map(d => ({ id: d.id, ...clean(d.data()) })).filter(r => r.pts).sort((a, b) => b.pts - a.pts || b.wins - a.wins);
      draw(view());
      const need = rows.slice(0, 5).map(r => r.id);
      if (user && need.length) {
        const ps = await user.profiles(need);
        for (const id of need) if (ps?.[id]?.name) names[id] = ps[id].name;
        draw(view());
      }
    }, () => { clearTimeout(slow); state = 'off'; draw(view()); });
  }
  // Add one finished match to your own row. Resolves to true if it was saved
  function add(result, level) {
    const job = async () => {
      if (!db || !myId) return false;
      try {
        const ref = db.doc('scores/' + myId), snap = await ref.get();
        if (!snap.exists && snap.metadata.fromCache) return false;
        const d = clean(snap.data());
        d[{ w: 'wins', d: 'draws', l: 'losses' }[result]]++;
        if (result === 'w') d.pts += pointsFor(level);
        await ref.set(d); return true;
      } catch { return false; }
    };
    return saving = saving.then(job, job);
  }
  return { hosted, connect, add, onChange(f) { draw = f; f(view()); } };
})() : (() => {
  const KEY = 'pong-duels-player', SEEN = 'pong-duels-wall', KEEP = 100, EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
  const enc = new TextEncoder(), dec = new TextDecoder(), pick = n => Math.floor(Math.random() * n), get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const idOf = async pub => [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw(pub)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  // me: { a, b, n: random name, w: typed name, if any, key, pub, id, pts, wins, draws, losses, born, row }. Your own phone keeps your score
  const me = { pts: 0, wins: 0, draws: 0, losses: 0, ...get(KEY) };
  const roll = () => { me.a = pick(NAME_A.length); me.b = pick(NAME_B.length); me.n = 1 + pick(99); delete me.w; delete me.since; put(KEY, me); };
  if (!NAME_A[me.a] || !NAME_B[me.b] || !(me.n >= 1 && me.n <= 99)) roll();
  if (me.w && names.check(me.w).name !== me.w) delete me.w;
  // A typed name shows only on the player it belongs to
  const nameOf = d => d.own ? OWNER.name : d.w && (d === me || claims.fits(d.w, d.id)) ? d.w : `${NAME_A[d.a]} ${NAME_B[d.b]} ${d.n}`;
  const rows = new Map(), links = new Map();                 // rows: id -> { pts, ..., t, text }. links: server -> open socket
  let draw = () => {}, state = 'wait', late = 0, started = false;

  /* ----- bans and OG badges: player id -> { t, on, text }, where text is { k: owner's public key, o: owner's stamp, d: [time, on], s: signature } -----
     Only the owner's phone can sign one. Phones remember them and put them back if a server forgets */
  function marks(keep, topic, word, after) {
    const map = new Map(), says = (id, d) => enc.encode(`${word}:${id}:${d}`);
    async function take(id, text) {
      if (text.length > 600 || map.get(id)?.text === text) return;
      try {
        const { k, o, d, s } = JSON.parse(text);
        if (!Array.isArray(d) || d.length !== 2 || !d.every(Number.isSafeInteger) || d[0] > Date.now() + 6e5 || d[0] <= map.get(id)?.t || !await isOwner(o, await idOf(k))) return;
        if (!await crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(k), EC, false, ['verify']), raw(s), says(id, d)) || d[0] <= map.get(id)?.t) return;
        map.set(id, { t: d[0], on: !!d[1], text }); put(keep, [...map].map(([id, b]) => [id, b.text])); show(); after(id);
      } catch {}
    }
    async function give(id, on = true) {
      if (!me.own || id === me.id) return false;
      const d = [Date.now(), on ? 1 : 0], key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']);
      const text = JSON.stringify({ k: me.pub, o: me.own, d, s: b64(await crypto.subtle.sign(SIGN, key, says(id, d))) });
      await take(id, text); for (const ws of links.values()) publish(ws, id, text, topic); return true;
    }
    return { map, topic, take, give, load() { for (const [id, text] of get(keep) || []) take(id, text); } };
  }
  const banMarks = marks('pong-duels-bans2', BAN_TOPIC, 'pong-duels-ban2', id => { judge(); rooms.drop(id); }), bans = banMarks.map, ban = banMarks.give;
  const ogMarks = marks('pong-duels-og', OG_TOPIC, 'pong-duels-og', () => onMe()), ogs = ogMarks.map;
  let onBan = () => {}, onMe = () => {}, was = false;      // onMe: something about how players show has changed
  const named = (r, list) => !r.own && !!r.w && r.born < BAN_BEFORE && list.includes(r.w.toLowerCase().replace(/[ _-]+/g, ' '));
  const banned = r => bans.has(r.id) ? bans.get(r.id).on : BANNED.includes(r.id) || named(r, BAN_NAMES);
  const isOg = r => !r.own && (ogs.has(r.id) ? ogs.get(r.id).on : ![...ogs.values()].some(b => b.on) && named(r, OG_NAMES) && claims.fits(r.w, r.id));      // by name only until it's signed
  // The badge a player shows. g: the one they picked, '' for none. Without a pick, the owner has the check mark and OGs have OG.
  // #1 only shows while they're at the top, so it goes away by itself, and comes back if they do
  const isFirst = d => { if (!d.id) return false; const r = rows.get(d.id); return !!r && onWall(r) && ![...rows.values()].some(o => o !== r && onWall(o) && rank(o, r) < 0); };
  const badgeOf = d => {
    const may = { check: () => !!d.own, og: () => !!d.own || isOg(d), first: () => isFirst(d) };
    if (d.g === '' || (d.g && Object.hasOwn(BADGES, d.g) && (!may[d.g] || may[d.g]()))) return d.g;
    return d.own ? 'check' : isOg(d) ? 'og' : '';
  };
  const picked = g => g === '' || (typeof g === 'string' && Object.hasOwn(BADGES, g)) ? g : undefined;
  // The answer is kept on the player's own phone (me.out2), so a new name doesn't lift it and it's known the moment the game opens
  const out = () => {
    if (me.own) return false;
    const now = bans.has(me.id) ? bans.get(me.id).on : me.out2 ?? banned(me);
    if (now !== !!me.out2 || (!now && bans.has(me.id) && me.out2 === undefined)) { me.out2 = now; put(KEY, me); }
    return now;
  };
  const judge = () => { const now = out(); if (now !== was) { was = now; onBan(now); } };
  const spot = r => {
    if (!me.own) return;
    if (named(r, BAN_NAMES) && !bans.has(r.id)) ban(r.id).catch(() => {});
    if (!ogs.has(r.id) && isOg(r)) ogMarks.give(r.id).catch(() => {});
  };

  /* ----- moved accounts: old player id -> { to: new id, t, text } -----
     For someone whose browser lost their account. The owner's phone signs { to, d: [time, points, wins, draws, losses, started, name since], w: name }.
     The new account adds those up once and gets the name; the old one leaves the wall */
  let onMoved = () => {};
  const moves = (() => {
    const KEPT = 'pong-duels-moves', map = new Map(), says = (from, to, d, w) => enc.encode(`pong-duels-move:${from}:${to}:${d}:${w}`), isId = v => /^[0-9a-f]{24}$/.test(v);
    async function take(from, text) {
      if (text.length > 700 || map.get(from)?.text === text) return;
      try {
        const { k, o, to, d, w, s } = JSON.parse(text);
        if (!isId(to) || to === from || !Array.isArray(d) || d.length !== 7 || !d.every(v => Number.isSafeInteger(v) && v >= 0) || typeof w !== 'string' || d[0] > Date.now() + 6e5 || d[0] <= map.get(from)?.t) return;
        if (!await isOwner(o, await idOf(k)) || !await crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(k), EC, false, ['verify']), raw(s), says(from, to, d, w)) || d[0] <= map.get(from)?.t) return;
        map.set(from, { to, t: d[0], text }); put(KEPT, [...map].map(([id, m]) => [id, m.text])); show(); onMe();
        if (to === me.id) queue(() => arrive(from, d, w).catch(() => {}));
      } catch {}
    }
    async function arrive(from, [, pts, wins, draws, losses, born, since], w) {
      if (me.got?.includes(from)) return;
      (me.got ||= []).push(from); me.pts += pts; me.wins += wins; me.draws += draws; me.losses += losses;
      if (born) me.born = Math.min(born, me.born || born);
      if (w && names.check(w).name === w) { me.w = w; me.since = Math.max(since || born, OPENED); }
      put(KEY, me); onMoved({ pts, wins }); await claims.tell(true); await sign(); rooms.refresh(); onMe();
    }
    async function give(from, to) {
      const r = rows.get(from), c = claims.get(from);
      if (!me.own || !isId(from) || !isId(to) || from === to || from === me.id || to === me.id || map.has(from) || (!r && !c)) return false;
      const d = [Date.now(), r?.pts || 0, r?.wins || 0, r?.draws || 0, r?.losses || 0, r?.born || 0, c?.t || 0], w = r?.w || (c && JSON.parse(c.text).w) || '';
      const key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']), text = JSON.stringify({ k: me.pub, o: me.own, to, d, w, s: b64(await crypto.subtle.sign(SIGN, key, says(from, to, d, w))) });
      const og = ogs.get(from)?.on;
      await take(from, text); for (const ws of links.values()) publish(ws, from, text, MOVE_TOPIC);
      if (og) { await ogMarks.give(to); await ogMarks.give(from, false); }
      return true;
    }
    return { map, topic: MOVE_TOPIC, take, give, load() { for (const [id, text] of get(KEPT) || []) take(id, text); } };
  })();

  /* ----- whose name is whose -----
     A player with a typed name claims it: { k: public key, d: [since when, last renewed], w: name ('' gives it back), s: signature }.
     Each player has one claim, so one name. If two claim the same name it belongs to whoever had it first, and the other
     one's phone goes back to their random name. A claim nobody has renewed for 60 days is over. */
  const claims = (() => {
    const KEPT = 'pong-duels-names', LONG = 60 * 864e5, all = new Map(); let onLost = () => {};       // all: player id -> { key, t, u, text }
    const says = (id, t, u, w) => enc.encode(`pong-duels-claim:${id}:${t}:${u}:${w}`), first = (a, b) => a.t - b.t || (a.id < b.id ? -1 : 1);
    const holder = key => { let best = null; if (key) for (const c of all.values()) if (c.key === key && !moves.map.has(c.id) && !me.got?.includes(c.id) && Date.now() - c.u < LONG && (!best || first(c, best) < 0)) best = c; return best; };
    const fits = (w, id) => { const h = holder(names.key(w)); return !h || h.id === id; };
    async function take(id, text) {
      if (text.length > 500 || all.get(id)?.text === text) return;
      try {
        const { k, d, w, s } = JSON.parse(text), [t, u] = d, now = Date.now();
        if (d.length !== 2 || !d.every(Number.isSafeInteger) || t < OPENED || t > u || u > now + 6e5 || now - u > LONG || u <= all.get(id)?.u || typeof w !== 'string' || (w && names.check(w).name !== w)) return;
        if ((all.size >= 2000 && !all.has(id)) || await idOf(k) !== id || !await crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(k), EC, false, ['verify']), raw(s), says(id, t, u, w)) || u <= all.get(id)?.u) return;
        all.set(id, { id, key: names.key(w), t, u, text }); put(KEPT, [...all.values()].sort((a, b) => b.u - a.u).slice(0, 300).map(c => [c.id, c.text]));
        show(); settle();
      } catch {}
    }
    // Did someone have my name before me?
    function settle() {
      if (!me.w || me.own || fits(me.w, me.id) || !me.id) return;
      const h = holder(names.key(me.w)); if (first({ t: me.since || Date.now(), id: me.id }, h) < 0) return;      // mine is older, they just haven't heard yet
      const lost = me.w; delete me.w; delete me.since; put(KEY, me); rooms.refresh(); queue(() => tell(true).then(sign).catch(() => {})); onLost(lost, nameOf(me));
    }
    // Tells everyone which name is mine. force: also when there's nothing new
    async function tell(force) {
      const w = me.own ? '' : me.w || '', mine = all.get(me.id);
      if (!w && !mine?.key) return;
      if (!force && mine && mine.key === names.key(w) && Date.now() - mine.u < 432e5) return;
      await ready(); if (w) me.since ||= me.born || Date.now();       // names from before there were claims count from the player's first win
      const u = Math.max(Date.now(), (mine?.u || 0) + 1), t = w ? Math.min(me.since, u) : u, key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']);
      const text = JSON.stringify({ k: me.pub, d: [t, u], w, s: b64(await crypto.subtle.sign(SIGN, key, says(me.id, t, u, w))) });
      put(KEY, me); await take(me.id, text); for (const ws of links.values()) publish(ws, me.id, text, NAME_TOPIC);
    }
    const RANDOM = new RegExp(`^(${NAME_A.join('|')}) ?(${NAME_B.join('|')}) ?\\d+$`, 'i');       // looks like a name the game gave someone
    return {
      take, tell, fits, settle, onLost(f) { onLost = f; },
      taken(w) { const key = names.key(w); return RANDOM.test(w) || !fits(w, me.id) || [...rows.values()].some(r => r.id !== me.id && !r.own && !moves.map.has(r.id) && r.w && names.key(r.w) === key && fits(r.w, r.id)); },
      load() { for (const [id, text] of get(KEPT) || []) take(id, text); }, list: () => [...all].map(([id, c]) => [id, c.text]), get: id => all.get(id), named: () => [...all].filter(([, c]) => c.key).map(([id, c]) => [id, JSON.parse(c.text).w])
    };
  })();

  const ownerText = id => enc.encode('pong-duels-owner:' + id);
  const isOwner = async (stamp, id) => crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(OWNER.pub), EC, false, ['verify']), raw(stamp), ownerText(id));

  // A typed name is signed together with the row's id and time, so nobody can stick a name on someone else
  const nameText = (id, t, w) => enc.encode(`pong-duels-name:${id}:${t}:${w}`);
  const badgeText = (id, t, g) => enc.encode(`pong-duels-badge:${id}:${t}:${g}`);
  // A row travels as { k: public key, d: [pts, wins, draws, losses, a, b, n, born, t], s: signature, w: typed name, z: its signature, o: owner's stamp, if any }
  // The owner isn't on the wall. Their row still travels, so phones know to hide it and an older copy of it can't come back
  async function check(text, id) {
    if (text.length > 600) return null;
    const m = JSON.parse(text), d = m.d;
    if (typeof m.k !== 'string' || typeof m.s !== 'string' || !Array.isArray(d) || d.length !== 9 || !d.every(v => Number.isSafeInteger(v) && v >= 0)) return null;
    const [pts, wins, draws, losses, a, b, n, born, t] = d, now = Date.now();
    if (!wins || pts < wins || pts > wins * MOST || !NAME_A[a] || !NAME_B[b] || n < 1 || n > 99 || born < OPENED || t < born || t > now + 6e5) return null;
    if ((wins + draws + losses - 1) * 12000 > t - born || await idOf(m.k) !== id) return null;    // even a perfect first-to-5 takes longer than 12 seconds
    const key = await crypto.subtle.importKey('raw', raw(m.k), EC, false, ['verify']);
    if (!await crypto.subtle.verify(SIGN, key, raw(m.s), enc.encode(JSON.stringify(d)))) return null;
    const own = typeof m.o === 'string' && await isOwner(m.o, id).catch(() => false);
    // A name that doesn't pass the filter is dropped, and the random one shows
    const w = typeof m.w === 'string' && names.check(m.w).name === m.w && await crypto.subtle.verify(SIGN, key, raw(m.z), nameText(id, t, m.w)).catch(() => false) ? m.w : undefined;
    const g = picked(m.g) !== undefined && await crypto.subtle.verify(SIGN, key, raw(m.h), badgeText(id, t, m.g)).catch(() => false) ? m.g : undefined;
    return { id, pts, wins, draws, losses, a, b, n, w, g, born, t, text, own };
  }
  const rank = (x, y) => y.pts - x.pts || y.wins - x.wins || x.t - y.t, onWall = r => !r.own && !banned(r) && !moves.map.has(r.id);
  const sorted = () => [...rows.values()].sort(rank);
  const view = () => {
    const all = sorted().filter(onWall), at = all.findIndex(r => r.id === me.id);
    return { state: state === 'live' ? (links.size ? 'live' : all.length ? 'saved' : 'slow') : all.length ? 'saved' : state, top: all.slice(0, 5).map((r, i) => ({ ...r, rank: i + 1, me: i === at, name: nameOf(r), badge: badgeOf(r) })), mine: at < 0 ? null : { ...all[at], rank: at + 1 } };
  };
  const show = () => { clearTimeout(late); late = setTimeout(() => { put(SEEN, sorted().slice(0, KEEP).map(r => [r.id, r.text])); draw(view()); active.tell(); }, 250); };
  async function take(id, text) {
    const old = rows.get(id); if (old?.text === text) return;
    const r = await check(text, id).catch(() => null), cur = rows.get(id);
    if (r) spot(r);
    if (r && (!cur || r.t > cur.t)) { rows.set(id, r); show(); }
  }

  /* ----- just enough MQTT 3.1.1 to listen and publish ----- */
  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const packet = (type, body) => { const len = []; let n = body.length; do { len.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return new Uint8Array([type, ...len, ...body]); };
  const publish = (ws, id, text, to = ROOM_TOPIC, type = 0x31) => { if (ws.readyState === 1) ws.send(packet(type, [...str(to + id), ...enc.encode(text)])); };   // 0x31: the server keeps the last one
  function link(url, wait = 3000) {
    let ws, buf = new Uint8Array(0), ping, got = new Map(), count = 0, extra = 0, beats = 0, since = 0;
    const again = () => { clearInterval(ping); if (links.get(url) === ws) { links.delete(url); show(); rooms.linked(); } setTimeout(() => { const go = () => link(url, Math.min(wait * 2, 60000)); if (document.visibilityState === 'visible') go(); else document.addEventListener('visibilitychange', go, { once: true }); }, wait); };
    try { ws = new WebSocket(url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('pd' + crypto.getRandomValues(new Uint32Array(2)).join(''))]));
    ws.onclose = again;
    ws.onmessage = e => {
      const more = new Uint8Array(e.data), all = new Uint8Array(buf.length + more.length); all.set(buf); all.set(more, buf.length); buf = all;
      for (;;) {
        let len = 0, i = 1, shift = 0, b;
        do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) << shift; shift += 7; } while (b & 128 && shift < 28);
        if (len > 200000) { ws.close(); return; }
        if (buf.length < i + len) return;
        const type = buf[0], body = buf.subarray(i, i + len); buf = buf.slice(i + len);
        if (type === 0x20) {
          if (body[1]) { ws.close(); return; }
          ws.send(packet(0x82, [0, 1, ...str(ROOM_TOPIC + '+'), 0, ...str(LIST_TOPIC + '+'), 0, ...str(BAN_TOPIC + '+'), 0, ...str(HERE_TOPIC + '+'), 0, ...str(NAME_TOPIC + '+'), 0, ...str(OG_TOPIC + '+'), 0, ...str(MOVE_TOPIC + '+'), 0])); ping = setInterval(() => ws.readyState === 1 && ws.send(packet(0xC0, [])), 45000);
        } else if (type === 0x90) {
          wait = 3000; links.set(url, ws); state = 'live'; show(); rooms.linked(ws); active.linked(ws);
          // Give the server a moment to send what it has, then put back anything it's missing. Random waits, so phones don't all do it at once
          setTimeout(() => {
            if (me.row && got.get(me.id) !== me.row) publish(ws, me.id, me.row);
            for (const { map, topic } of [banMarks, ogMarks, moves]) for (const [id, b] of map) if (got.get(topic + id) !== b.text) publish(ws, id, b.text, topic);
            for (const [id, text] of claims.list()) if (id === me.id && got.get(NAME_TOPIC + id) !== text) publish(ws, id, text, NAME_TOPIC);
            queue(() => claims.tell().catch(() => {}));
            setTimeout(() => { for (const r of sorted().slice(0, 25)) if (got.get(r.id) !== r.text) publish(ws, r.id, r.text); for (const [id, text] of claims.list().slice(0, 60)) if (got.get(NAME_TOPIC + id) !== text) publish(ws, id, text, NAME_TOPIC); }, 4000 + pick(20000));
          }, 2500);
        } else if (type >> 4 === 3) {
          const n = body[0] << 8 | body[1], topic = dec.decode(body.subarray(2, 2 + n)), text = dec.decode(body.subarray(2 + n + (type & 6 ? 2 : 0))), id = topic.slice(ROOM_TOPIC.length);
          if (topic.startsWith(LIST_TOPIC)) {
            if (Date.now() - since > 60000) { since = Date.now(); beats = 0; }
            if (beats++ < 1500) rooms.take(topic.slice(LIST_TOPIC.length), text, type & 1, ws);
          } else if (topic.startsWith(HERE_TOPIC)) {
            active.take(topic.slice(HERE_TOPIC.length), text);
          } else if (topic.startsWith(BAN_TOPIC) || topic.startsWith(OG_TOPIC) || topic.startsWith(NAME_TOPIC) || topic.startsWith(MOVE_TOPIC)) {
            const to = topic.startsWith(BAN_TOPIC) ? banMarks : topic.startsWith(OG_TOPIC) ? ogMarks : topic.startsWith(MOVE_TOPIC) ? moves : claims, who = topic.slice(topic.lastIndexOf('/') + 1);
            if (extra++ < 5000 && /^[0-9a-f]{24}$/.test(who)) { got.set(topic, text); if (text) to.take(who, text); }
          } else if (count++ < 3000 && topic.startsWith(ROOM_TOPIC) && /^[0-9a-f]{24}$/.test(id)) { got.set(id, text); if (text) take(id, text); }
        }
      }
    };
  }

  /* ----- your own row ----- */
  // Makes this phone's key the first time it's needed. One at a time, so it can't end up with two
  let making = null;
  const ready = () => me.key ? Promise.resolve() : making ||= (async () => {
    const k = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']), pub = b64(await crypto.subtle.exportKey('raw', k.publicKey));
    Object.assign(me, { id: await idOf(pub), pub, key: await crypto.subtle.exportKey('jwk', k.privateKey) });
  })().finally(() => { making = null; });
  async function sign() {
    await ready();
    if (!me.wins) { put(KEY, me); return; }                 // the wall is for people with a win
    const d = [me.pts, me.wins, me.draws, me.losses, me.a, me.b, me.n, me.born, Date.now()], key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']);
    const m = { k: me.pub, d, s: b64(await crypto.subtle.sign(SIGN, key, enc.encode(JSON.stringify(d)))) }, w = !me.own && me.w;
    if (me.own) m.o = me.own;
    if (w) Object.assign(m, { w, z: b64(await crypto.subtle.sign(SIGN, key, nameText(me.id, d[8], w))) });
    if (picked(me.g) !== undefined) Object.assign(m, { g: me.g, h: b64(await crypto.subtle.sign(SIGN, key, badgeText(me.id, d[8], me.g))) });
    me.row = JSON.stringify(m); put(KEY, me);
    await take(me.id, me.row); for (const ws of links.values()) publish(ws, me.id, me.row);
  }
  let saving = Promise.resolve(), timer;
  const queue = job => saving = saving.then(job, job);
  // Saved on this phone first. If it's offline now, link() sends it next time
  const add = (result, level) => queue(async () => {
    try {
      me.born ||= Date.now() - 180000; me[{ w: 'wins', d: 'draws', l: 'losses' }[result]]++; if (result === 'w') me.pts += pointsFor(level);
      await sign(); return true;
    } catch { return false; }
  });
  // A new random name, or the one the player typed. Gives { name }, or { error } if the filter says no
  function rename(text) {
    if (text === undefined) roll();
    else {
      const r = names.check(text); if (r.error) return r;
      if (claims.taken(r.name)) return { error: 'Someone already has that name' };
      if (!me.w || names.key(me.w) !== names.key(r.name)) me.since = Date.now();
      me.w = r.name; put(KEY, me);
    }
    clearTimeout(timer); timer = setTimeout(() => { rooms.refresh(); queue(() => claims.tell().then(sign).catch(() => {})); }, 1200); return { name: nameOf(me) };
  }
  // Is this player the one who had this name at that time?
  const isCalled = (name, at) => !me.own && !!me.w && names.key(me.w) === names.key(name) && claims.fits(me.w, me.id) && (me.since || me.born || 0) <= at;
  // Puts on a badge, or '' for none
  function wear(g) { me.g = g; put(KEY, me); clearTimeout(timer); timer = setTimeout(() => { rooms.refresh(); queue(() => claims.tell().then(sign).catch(() => {})); }, 1200); }
  // The owner's code. Resolves to true if it was right; from then on this phone plays under the owner's name
  const claim = code => queue(async () => {
    try {
      const base = await crypto.subtle.importKey('raw', enc.encode(code.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']);
      const lock = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: raw(OWNER.salt), iterations: 300000 }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const key = await crypto.subtle.importKey('pkcs8', await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(OWNER.iv) }, lock, raw(OWNER.box)), EC, false, ['sign']);
      await ready(); me.own = b64(await crypto.subtle.sign(SIGN, key, ownerText(me.id))); put(KEY, me);
    } catch { return false; }
    await sign().catch(() => {}); await claims.tell().catch(() => {}); for (const r of rows.values()) spot(r); judge(); return true;
  });
  // In a room, each phone asks the other for its name with a random question (q). The owner's phone signs that question,
  // so repeating something the owner said in another room doesn't work
  const answer = q => enc.encode('pong-duels-hello:' + q);
  async function hello(q) {
    const m = { d: [me.a, me.b, me.n], ...(me.w && !me.own && { w: me.w }), g: me.g };
    if (typeof q === 'string' && q.length < 80) {
      await ready(); put(KEY, me); const key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']);
      Object.assign(m, { k: me.pub, o: me.own, s: b64(await crypto.subtle.sign(SIGN, key, answer(q))) });
    }
    return m;
  }
  // Everyone the owner's phone knows by name, for the ban hammer: who has a win, typed a name, has a room open or was in a room with us
  const met = new Map();
  function players() {
    const all = new Map(claims.named().filter(([id, w]) => claims.fits(w, id)).map(([id, w]) => [id, { name: w, pts: 0, badge: '' }]));
    for (const [id, d] of met) all.set(id, { name: nameOf(d), pts: 0, badge: badgeOf(d) });
    for (const r of rooms.list()) all.set(r.id, { name: r.name, pts: 0, badge: r.badge });
    for (const r of rows.values()) all.set(r.id, { name: r.own ? '' : nameOf(r), pts: r.pts, badge: badgeOf(r) });
    for (const [id, b] of bans) if (b.on && !all.has(id)) all.set(id, { name: 'Someone', pts: 0, badge: '' });
    all.delete(me.id); for (const id of moves.map.keys()) all.delete(id);
    return [...all].filter(([, p]) => p.name && p.badge !== 'check').map(([id, p]) => ({ id, ...p, banned: bans.has(id) ? bans.get(id).on : rows.has(id) && banned(rows.get(id)) })).sort((p, q) => q.pts - p.pts || p.name.localeCompare(q.name));
  }
  // Reads a friend's answer: { name, badge() }, or null if it makes no sense
  async function meet(m, q) {
    const [a, b, n] = Array.isArray(m.d) ? m.d : [];
    if (![a, b, n].every(Number.isSafeInteger) || !NAME_A[a] || !NAME_B[b] || n < 1 || n > 99) return null;
    const prove = async () => await crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(m.k), EC, false, ['verify']), raw(m.s), answer(q)) ? idOf(m.k) : null;
    const id = m.k && m.s ? await prove().catch(() => null) : null, own = !!id && !!m.o && await isOwner(m.o, id).catch(() => false);
    const d = { id, a, b, n, own, w: typeof m.w === 'string' ? names.check(m.w).name : '', g: picked(m.g), born: rows.get(id)?.born };
    if (id && !own) met.set(id, d);
    return { name: nameOf(d), badge: () => badgeOf(d) };
  }
  /* ----- the list of open rooms -----
     A phone with an open room says so every 15 seconds: { k: public key, r: [time, how many are in (10 more without a password), a, b, n], x: the room's salt, w: typed name,
     o: owner's stamp, s: signature }. No word from it for a minute and the room is off the list. The password is never in there. */
  const rooms = (() => {
    const LIFE = 60000, all = new Map(); let mine = null, last = '', timer, changed = () => {};      // all: player id -> room
    const text = (r, x, w) => enc.encode('pong-duels-room:' + JSON.stringify([r, x, w || '']));
    const tell = () => { for (const [id, r] of all) if (Date.now() - r.at > LIFE) all.delete(id); changed(); };
    setInterval(() => { if (all.size) tell(); }, 5000);
    async function say() {
      clearTimeout(timer); const now = mine; if (!now) return;
      timer = setTimeout(say, 15000);
      await ready(); const r = [Date.now(), now.count + (now.open ? 10 : 0), me.a, me.b, me.n], w = me.own ? undefined : me.w;
      const key = await crypto.subtle.importKey('jwk', me.key, EC, false, ['sign']), s = b64(await crypto.subtle.sign(SIGN, key, text(r, now.salt, w)));
      if (mine !== now) return;
      last = JSON.stringify({ k: me.pub, r, x: now.salt, w, o: me.own, g: me.g, s }); for (const ws of links.values()) publish(ws, me.id, last, LIST_TOPIC);
    }
    const hush = () => { clearTimeout(timer); last = ''; if (me.id) for (const ws of links.values()) publish(ws, me.id, '', LIST_TOPIC); };
    async function take(id, body, kept, ws) {
      if (!/^[0-9a-f]{24}$/.test(id) || id === me.id) return;
      if (!body) { if (all.delete(id)) tell(); return; }
      try {
        if (body.length > 600 || (all.size > 300 && !all.has(id))) return;
        const { k, r, x, w, o, g, s } = JSON.parse(body), now = Date.now();
        if (!Array.isArray(r) || r.length !== 5 || !r.every(v => Number.isSafeInteger(v) && v >= 0) || !/^[0-9a-z]{8,40}$/.test(x)) return;
        const [t, size, a, b, n] = r, count = size % 10; if (count < 1 || count > 4 || size > 14) return;
        if (kept && now - t > 36e5) { publish(ws, id, '', LIST_TOPIC); return; }        // left behind by a phone that never said goodbye
        if (t > now + 6e5 || t < now - (kept ? LIFE : 6e5) || t <= all.get(id)?.t || !NAME_A[a] || !NAME_B[b] || n < 1 || n > 99 || bans.get(id)?.on || rows.has(id) && banned(rows.get(id)) || await idOf(k) !== id) return;
        if (!await crypto.subtle.verify(SIGN, await crypto.subtle.importKey('raw', raw(k), EC, false, ['verify']), raw(s), text(r, x, w))) return;
        const own = typeof o === 'string' && await isOwner(o, id).catch(() => false);
        if (t <= all.get(id)?.t) return;
        all.set(id, { id, salt: x, n: count, full: count >= 4, open: size > 10, own, t, at: Date.now(), who: { id, a, b, n, own, w: typeof w === 'string' ? names.check(w).name : '', g: picked(g) } }); tell();
      } catch {}
    }
    return {
      take, drop(id) { if (bans.get(id)?.on && all.delete(id)) tell(); }, linked(ws) { if (ws && last) publish(ws, me.id, last, LIST_TOPIC); changed(); }, refresh: () => say().catch(() => {}),
      open(salt, count, open) { mine = { salt, count, open }; say().catch(() => {}); }, close() { if (mine) { mine = null; hush(); } },
      away(on) { if (mine) on ? hush() : say().catch(() => {}); },
      list: () => [...all.values()].map(r => { const d = { ...r.who, born: rows.get(r.id)?.born }; return { ...r, name: nameOf(d), badge: badgeOf(d) }; }).sort((p, q) => p.full - q.full || p.name.localeCompare(q.name)), get: id => all.get(id),
      live: () => links.size > 0, waiting: () => state === 'wait', onChange(f) { changed = f; }
    };
  })();
  /* ----- how many people have the game open right now -----
     Each phone picks a random number once, so reopening the game doesn't count twice, and says it's here every 20 seconds: '1' just arrived, '2' still here,
     '0' leaving. No name or player id goes with it, and the servers don't keep it. Not heard for 50 seconds: gone. */
  const active = (() => {
    const LIFE = 50000, KNOWN = 1500, seen = new Map(), MARK = 'pong-duels-here', kept = get(MARK);
    const self = /^[0-9a-f]{24}$/.test(kept) ? kept : [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); put(MARK, self);
    let first = 0, beat, soon, last = '', heard = 0, since = 0, changed = () => {};
    const visible = () => document.visibilityState === 'visible' && !was;
    const say = (what, to = links.values()) => { for (const ws of to) publish(ws, self, what, HERE_TOPIC, 0x30); };
    const now = () => {
      for (const [id, at] of seen) if (Date.now() - at > LIFE) seen.delete(id);
      if (!links.size) return { state: state === 'wait' ? 'wait' : 'slow', n: 0 };
      return Date.now() - first < 3000 ? { state: 'wait', n: 0 } : { state: 'live', n: 1 + seen.size };      // the others need a moment to answer
    };
    const tell = () => { const v = now(), key = v.state + v.n; if (key !== last) { last = key; changed(v); } };
    const go = () => { clearInterval(beat); if (visible()) { say('1'); beat = setInterval(() => say('2'), 20000); } };
    setInterval(tell, 1000);
    document.addEventListener('visibilitychange', () => { if (visible()) go(); else { clearInterval(beat); say('0'); } });
    addEventListener('pagehide', () => say('0'));
    return {
      tell, onChange(f) { changed = f; f(now()); },
      linked(ws) { first ||= Date.now(); if (visible()) { say('1', [ws]); if (!beat) go(); } },
      take(id, text) {
        if (id === self || !/^[0-9a-f]{24}$/.test(id) || !/^[012]$/.test(text)) return;
        if (Date.now() - since > 60000) { since = Date.now(); heard = 0; }
        if (heard++ > 6000) return;
        if (text === '0') seen.delete(id); else if (seen.has(id) || seen.size < KNOWN) seen.set(id, Date.now());
        // Someone arrived: let them know we're here, at a random moment so not everyone answers at once
        if (text === '1' && !soon && visible()) soon = setTimeout(() => { soon = 0; if (visible()) say('2'); }, 200 + pick(1800));
        tell();
      }
    };
  })();
  function connect() {
    if (started) return; started = true;
    banMarks.load(); ogMarks.load(); moves.load(); claims.load();
    for (const [id, text] of get(SEEN) || []) take(id, text);
    if (me.row) take(me.id, me.row);
    setTimeout(() => { if (state === 'wait') { state = 'slow'; show(); } }, 10000);
    for (const url of SERVERS) link(url);
  }
  was = out();
  return { hosted: true, ban, players, move: moves.give, onMoved(f) { onMoved = f; }, banned: () => was, onBan(f) { onBan = f; }, og: () => isOg(me), first: () => isFirst(me), badge: () => badgeOf(me), wear, isCalled, onMe(f) { onMe = f; }, onLost: claims.onLost, giveOg: ogMarks.give, connect, add, rooms, active, rename, claim, hello, meet, id: async () => { await ready(); put(KEY, me); return me.id; }, owner: () => !!me.own, name: () => nameOf(me), onChange(f) { draw = f; f(view()); } };
})();
