/* Keeps the home screen app up to date. Each time the game is opened or comes back to the front it asks the
   site for the newest version number, and reloads once if this copy is older. Never during a match. */
{
  const mine = document.querySelector('meta[name="version"]')?.content;
  let busy = false;
  const inMatch = () => document.body.classList.contains('duel') || document.querySelector('dialog[open]') || window.pongOnline?.busy();
  async function check() {
    if (busy || !mine || window.claude || document.visibilityState !== 'visible') return;
    busy = true;
    try {
      const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      const newest = r.ok ? (await r.text()).trim() : '';
      if (/^[\w-]{4,40}$/.test(newest) && newest !== mine && sessionStorage.getItem('tried') !== newest) {
        while (inMatch()) await new Promise(ok => setTimeout(ok, 2000));
        sessionStorage.setItem('tried', newest);               // one try per version, so it can never loop
        await fetch(location.pathname, { cache: 'reload' });   // replace the phone's saved copy of the page
        location.reload();
      }
    } catch {}                                                  // offline: keep playing this copy
    busy = false;
  }
  document.addEventListener('visibilitychange', check);
  addEventListener('pageshow', check);
}
