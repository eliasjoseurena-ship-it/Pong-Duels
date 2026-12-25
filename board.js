/* Live leaderboard. One document per player at scores/<their id>: { pts, wins, draws, losses }.
   Names are never stored: they are looked up each time the board is drawn. */
const WIN_POINTS = [1, 2, 3];              // Easy, Normal, Hard
const board = (() => {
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
})();
