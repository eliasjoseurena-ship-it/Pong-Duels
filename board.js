/* Live leaderboard. One document per player at scores/<their id>: { pts, wins, draws, losses }.
   Names are never stored: they are looked up each time the board is drawn. */
const WIN_POINTS = [1, 2, 3];              // Easy, Normal, Hard
// The public link keeps its scores in a free Firebase project. The project and key are meant to be public: firestore.rules
// is what protects the scores. on: false turns the leaderboard off.
const CLOUD = { on: false, project: 'pong-duels', key: 'AIzaSyDo1c35mum2TTX_ekwdJPtKHaOpMbIYuxQ' };
// Players pick from these words, so nobody can put a real name or a bad word on the wall
const NAME_A = ['Turbo', 'Spicy', 'Sneaky', 'Mighty', 'Cosmic', 'Golden', 'Rapid', 'Lucky', 'Funky', 'Epic', 'Icy', 'Sleepy', 'Wild', 'Shadow', 'Neon', 'Thunder', 'Jumpy', 'Royal', 'Silent', 'Hyper', 'Crispy', 'Laser', 'Brave', 'Dizzy', 'Mega', 'Salty', 'Electric', 'Cheesy', 'Stormy', 'Ultra', 'Fuzzy', 'Magic', 'Swift', 'Grumpy', 'Super', 'Jolly', 'Atomic', 'Smooth', 'Chilly', 'Zesty'];
const NAME_B = ['Taco', 'Panda', 'Ninja', 'Paddle', 'Shark', 'Waffle', 'Falcon', 'Robot', 'Tiger', 'Pickle', 'Wizard', 'Dragon', 'Penguin', 'Comet', 'Nacho', 'Viper', 'Yeti', 'Llama', 'Rocket', 'Donut', 'Wolf', 'Gecko', 'Pirate', 'Noodle', 'Eagle', 'Burrito', 'Cobra', 'Koala', 'Pretzel', 'Phoenix', 'Bean', 'Raptor', 'Muffin', 'Otter', 'Titan', 'Mango', 'Moose', 'Knight', 'Cookie', 'Lizard'];
const board = window.claude?.use || !CLOUD.on ? (() => {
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
        if (result === 'w') d.pts += WIN_POINTS[level];
        await ref.set(d); return true;
      } catch { return false; }
    };
    return saving = saving.then(job, job);
  }
  return { hosted, connect, add, onChange(f) { draw = f; f(view()); } };
})() : (() => {
  // One document per player at scores/<their id>: { pts, wins, draws, losses, a, b, n, at }. a, b, n: the name. at: last match
  const API = `https://firestore.googleapis.com/v1/projects/${CLOUD.project}/databases/(default)/documents`, DOCS = API.split('/v1/')[1], KEY = 'pong-duels-player';
  const pick = n => Math.floor(Math.random() * n);
  let me = {}; try { me = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
  const roll = () => { me.a = pick(NAME_A.length); me.b = pick(NAME_B.length); me.n = 1 + pick(99); keep(); };
  if (!NAME_A[me.a] || !NAME_B[me.b] || !(me.n >= 1 && me.n <= 99)) roll();
  const nameOf = d => NAME_A[d.a] && NAME_B[d.b] ? `${NAME_A[d.a]} ${NAME_B[d.b]} ${d.n}` : 'Player';
  let state = 'wait', top = [], mine = null, draw = () => {}, token = null, until = 0, saving = Promise.resolve(), asked = 0;
  const view = () => ({ state, top: top.map((r, i) => ({ ...r, rank: i + 1, me: r.id === me.id, name: nameOf(r) })), mine });
  const send = async (url, body, auth) => {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(body && { 'Content-Type': 'application/json' }), ...(auth && { Authorization: 'Bearer ' + auth }) } });
    if (r.status === 404 && !body) return null;
    if (!r.ok) throw new Error(r.status); return r.json();
  };
  const read = doc => { const o = { id: doc.name.split('/').pop() }; for (const k of ['pts', 'wins', 'draws', 'losses', 'a', 'b', 'n']) o[k] = Math.max(0, Number(doc.fields?.[k]?.integerValue) || 0); return o; };

  // Everyone gets an anonymous player id the first time they finish a match: no email, no sign-up
  async function signIn() {
    if (token && Date.now() < until) return token;
    if (me.refresh) {
      const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + CLOUD.key, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: me.refresh }) });
      if (r.ok) { const d = await r.json(); me.id = d.user_id; me.refresh = d.refresh_token; keep(); until = Date.now() + (d.expires_in - 120) * 1000; return token = d.id_token; }
      if (r.status !== 400) throw new Error(r.status);          // 400: that id is gone, so start a new one
    }
    const d = await send('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + CLOUD.key, { returnSecureToken: true });
    me.id = d.localId; me.refresh = d.refreshToken; keep(); until = Date.now() + (d.expiresIn - 120) * 1000; return token = d.idToken;
  }
  async function load() {
    asked = Date.now();
    try {
      const from = [{ collectionId: 'scores' }], got = await send(API + ':runQuery', { structuredQuery: { from, orderBy: [{ field: { fieldPath: 'pts' }, direction: 'DESCENDING' }], where: { fieldFilter: { field: { fieldPath: 'pts' }, op: 'GREATER_THAN', value: { integerValue: 0 } } }, limit: 5 } });
      top = got.filter(r => r.document).map(r => read(r.document)); mine = null;
      if (me.id) try {
        const at = top.findIndex(r => r.id === me.id);
        if (at >= 0) mine = { ...top[at], rank: at + 1 };
        else {
          const d = await send(`${API}/scores/${me.id}`), row = d && read(d);
          if (row?.pts) {
            const c = await send(API + ':runAggregationQuery', { structuredAggregationQuery: { aggregations: [{ alias: 'ahead', count: {} }], structuredQuery: { from, where: { fieldFilter: { field: { fieldPath: 'pts' }, op: 'GREATER_THAN', value: { integerValue: row.pts } } }, limit: 500 } } });
            mine = { ...row, rank: Math.max(6, 1 + Number(c[0].result.aggregateFields.ahead.integerValue)) };
          }
        }
      } catch {}                                // the top 5 still shows without your own place
      state = 'live';
    } catch { if (state !== 'live') state = 'slow'; }
    draw(view());
  }
  function connect() {
    load();
    setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - asked > 85000) load(); }, 10000);   // keeps well inside the free daily limit
  }
  const write = async (d, match) => {
    const fields = {}; for (const k of ['pts', 'wins', 'draws', 'losses', 'a', 'b', 'n']) fields[k] = { integerValue: String(d[k]) };
    const w = { update: { name: `${DOCS}/scores/${me.id}`, fields }, updateMask: { fieldPaths: Object.keys(fields) } };
    if (match) w.updateTransforms = [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }];
    await send(API + ':commit', { writes: [w] }, await signIn());
  };
  const queue = job => saving = saving.then(job, job);
  const add = (result, level) => queue(async () => {
    try {
      await signIn();
      const old = await send(`${API}/scores/${me.id}`), d = { ...(old ? read(old) : { pts: 0, wins: 0, draws: 0, losses: 0 }), a: me.a, b: me.b, n: me.n };
      d[{ w: 'wins', d: 'draws', l: 'losses' }[result]]++; if (result === 'w') d.pts += WIN_POINTS[level];
      await write(d, true); load(); return true;
    } catch { return false; }
  });
  let timer;
  function rename() {
    roll(); clearTimeout(timer);
    timer = setTimeout(() => queue(async () => { try { if (!me.refresh) return; await signIn(); const old = await send(`${API}/scores/${me.id}`); if (old) { await write({ ...read(old), a: me.a, b: me.b, n: me.n }); load(); } } catch {} }), 1500);
    return nameOf(me);
  }
  return { hosted: true, connect, add, rename, name: () => nameOf(me), onChange(f) { draw = f; f(view()); } };
})();
