/* A second copy of the player's account on the same phone. Browsers sometimes throw localStorage away; when it's gone but
   the copy (in IndexedDB) isn't, this puts everything back and reloads once. Has to load before the other scripts. */
{
  const KEYS = ['pong-duels-player', 'pong-duels-record', 'pong-duels-coins', 'pong-duels-style', 'pong-duels-settings', 'pong-duels-theme'];
  const read = () => { try { return Object.fromEntries(KEYS.map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null)); } catch { return {}; } };
  const real = all => { try { return !!JSON.parse(all[KEYS[0]]).id; } catch { return false; } };      // an account has an id from its first win or room
  const gone = !read()[KEYS[0]];                          // checked now, before the game makes a new player
  const done = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  if (window.indexedDB && !window.claude) (async () => {
    const open = indexedDB.open('pong-duels', 1); open.onupgradeneeded = () => open.result.createObjectStore('keep');
    const db = await done(open), box = mode => db.transaction('keep', mode).objectStore('keep');
    const copy = await done(box('readonly').get('all'));
    if (gone && copy && real(copy) && !document.body?.classList.contains('duel')) {
      for (const [k, v] of Object.entries(copy)) localStorage.setItem(k, v);
      location.reload(); return;
    }
    let last = '';
    const save = () => { const all = read(), text = JSON.stringify(all); if (text === last || !real(all)) return; last = text; box('readwrite').put(all, 'all'); };
    save(); setInterval(save, 5000); document.addEventListener('visibilitychange', save); addEventListener('pagehide', save);
    // Asks the browser not to clean this up. Firefox would show a question for it, so not there
    if (!/firefox/i.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {});
  })().catch(() => {});
}
