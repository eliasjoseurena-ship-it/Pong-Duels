/* Online rooms. One player makes a room (name + password), the other searches the name and types the password.
   The two phones are introduced by the free PeerJS service and then talk straight to each other.
   The password only travels over that direct, encrypted link: the service never sees it.
   Once both are in, game.js uses online.send and online.onData to show each player in the other's basement. */
const online = { send() {}, onIn() {}, onOut() {}, onData() {}, busy: () => false };
window.pongOnline = online;
{
  const $ = id => document.getElementById(id), box = $('net');
  const TRIES = 5;
  const tidy = s => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
  // Capitals don't matter. The service only takes plain letters and digits, so the name is spelled out as numbers
  const idOf = name => 'pong-duels-name-' + Array.from(new TextEncoder().encode(name.toLowerCase()), b => b.toString(16).padStart(2, '0')).join('');
  // Lets this phone take its own room name back after the game was closed, instead of hearing "taken"
  const mineKey = () => {
    let k = null; try { k = localStorage.getItem('pong-duels-key'); } catch {}
    if (!k) { k = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join(''); try { localStorage.setItem('pong-duels-key', k); } catch {} }
    return k;
  };
  let live = false, peer = null, link = null, room = null, wait = 0, beat = 0, heard = 0, run = 0;   // room: { name, pass } if you made it

  const show = name => { for (const s of box.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== name; };
  const say = (text = '', bad = false) => { $('netMsg').textContent = text; $('netMsg').classList.toggle('bad', bad); };
  const busy = on => { for (const b of box.querySelectorAll('.go')) b.disabled = on; };

  let loading = null;
  const load = () => loading ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js';
    s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error('load')); };
    document.head.append(s);
  });

  online.send = m => { if (live && link?.open) link.send(m); };
  online.busy = () => !!(room || link);   // update.js waits for this before reloading
  const out = left => { if (live) { live = false; online.onOut(left); } };

  function drop() {                       // forget everything and hang up
    out(false);
    run++; clearTimeout(wait); clearInterval(beat); room = null; link = null;
    const p = peer; peer = null; p?.destroy(); busy(false);
  }
  function home(text, bad) { drop(); show('home'); say(text, bad); }

  function joined(conn, text) {
    link = conn; heard = Date.now(); clearTimeout(wait); clearInterval(beat); busy(false);
    beat = setInterval(() => {            // phones can vanish without saying goodbye
      if (conn.open) conn.send({ t: 'ping' });
      if (document.visibilityState === 'visible' && Date.now() - heard > 45000) lost(conn);
    }, 4000);
    $('inText').textContent = text; show('in'); say();
    live = true; box.close(); online.onIn(!!room);
  }
  function lost(conn) {
    if (link !== conn) return;
    out(true); clearInterval(beat); link = null; conn.close();
    if (room) { show('host'); say('Your friend left. The room is still open.'); } else home('The connection to the room ended.', true);
  }

  /* ----- making a room ----- */
  function greet(conn) {
    let wrong = 0, inside = false;
    conn.on('open', () => conn.send(link ? { t: 'full' } : { t: 'lock' }));
    conn.on('data', m => {
      if (!m || typeof m !== 'object' || !room) return;
      if (inside) { heard = Date.now(); if (link === conn) online.onData(m); return; }
      if (m.t !== 'pass' || wrong >= TRIES) return;
      if (link) { conn.send({ t: 'full' }); return; }
      if (m.pass === room.pass) { inside = true; conn.send({ t: 'in' }); joined(conn, 'Your friend is in the room.'); }
      else { wrong++; conn.send({ t: 'no', left: TRIES - wrong }); if (wrong >= TRIES) setTimeout(() => conn.close(), 600); }
    });
    conn.on('close', () => lost(conn));
  }
  async function make(name, pass) {
    drop(); const mine = run; busy(true); say('Making your room…');
    try { await load(); } catch { if (mine === run) { busy(false); say("Couldn't load the online part. Check your connection.", true); } return; }
    if (mine !== run) return;
    const p = peer = new Peer(idOf(name), { debug: 0, token: mineKey() });
    wait = setTimeout(() => { if (mine === run) { drop(); say("Couldn't reach the online service. Try again.", true); } }, 15000);
    p.on('open', () => {
      if (mine !== run || room) return;
      clearTimeout(wait); room = { name, pass }; busy(false);
      $('myName').textContent = name; $('myPass').textContent = pass; show('host'); say('Waiting for your friend…');
    });
    p.on('connection', greet);
    p.on('disconnected', () => setTimeout(() => { if (mine === run && !p.destroyed && p.disconnected) p.reconnect(); }, 2000));
    p.on('error', e => {
      if (mine !== run) return;
      if (!room && e.type === 'unavailable-id') { drop(); say('The name ' + name + ' is taken. Pick another one.', true); return; }
      if (!room) { drop(); say("Couldn't reach the online service. Try again.", true); }
      else if (p.destroyed) home('Your room closed. Make a new one.', true);
    });
  }
  // Leaving to text a friend the name cuts the phone off from the service, so check back in on return
  let hid = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hid = Date.now(); return; }
    heard = Date.now();
    if (room && peer && !peer.destroyed && Date.now() - hid > 3000) { if (!peer.disconnected) peer.disconnect(); peer.reconnect(); }
  });

  addEventListener('pagehide', () => { if (live) link?.close(); });      // tell your friend right away

  /* ----- searching for one ----- */
  async function search(name) {
    drop(); const mine = run; busy(true); say('Searching for ' + name + '…');
    const fail = text => { if (mine === run) { home(text, true); $('name').value = name; } };
    try { await load(); } catch { fail("Couldn't load the online part. Check your connection."); return; }
    if (mine !== run) return;
    let reached = false;
    const p = peer = new Peer({ debug: 0 });
    wait = setTimeout(() => fail(reached ? "Room " + name + " isn't answering. Ask your friend to keep the game open on their screen." : "Couldn't reach the online service. Try again."), 15000);
    p.on('error', e => fail(e.type === 'peer-unavailable' ? 'No room named ' + name + '.' : "Couldn't connect. Try again."));
    p.on('open', () => {
      if (mine !== run) return;
      reached = true; const conn = p.connect(idOf(name), { reliable: true });
      let inside = false, spent = false;
      conn.on('data', m => {
        if (mine !== run || !m || typeof m !== 'object') return;
        if (m.t === 'lock') { clearTimeout(wait); busy(false); $('found').textContent = name; $('pass').value = ''; show('pass'); say(); ask = pass => conn.send({ t: 'pass', pass }); }
        else if (m.t === 'full') fail('Room ' + name + ' is already full.');
        else if (m.t === 'no') {
          busy(false); $('pass').value = ''; spent = m.left <= 0;
          if (spent) fail('Too many wrong passwords. Search the room to try again.');
          else say('Wrong password. ' + m.left + (m.left === 1 ? ' try left.' : ' tries left.'), true);
        }
        else if (m.t === 'in') { inside = true; joined(conn, "You're in room " + name + '.'); }
        else if (inside) { heard = Date.now(); if (link === conn) online.onData(m); }
      });
      conn.on('close', () => { if (inside) lost(conn); else if (!spent) fail('The room closed.'); });
    });
  }
  let ask = () => {};

  /* ----- the panel ----- */
  const form = (id, f) => $(id).addEventListener('submit', e => { e.preventDefault(); f(); });
  form('fSearch', () => {
    const name = tidy($('name').value); if (!name) { say('Type the name of the room.', true); return; }
    $('name').blur(); search(name);
  });
  form('fPass', () => {
    const pass = $('pass').value.trim(); if (!pass) { say('Type the password your friend gave you.', true); return; }
    $('pass').blur(); busy(true); say('Checking…'); ask(pass);
  });
  form('fMake', () => {
    const name = tidy($('newName').value), pass = $('newPass').value.trim();
    if (!name || !pass) { say(name ? 'Pick a password too.' : 'Pick a name for your room.', true); $(name ? 'newPass' : 'newName').focus(); return; }
    document.activeElement?.blur(); make(name, pass);
  });
  $('toMake').addEventListener('click', () => { drop(); show('make'); say(); });
  for (const b of box.querySelectorAll('.home')) b.addEventListener('click', () => home());
  $('netShut').addEventListener('click', () => box.close());
  box.addEventListener('close', () => { if (!room && !link) home(); });     // an open room stays open while you walk around

  window.openOnline = () => {
    if (window.claude) { show('none'); say(); } else if (!room && !link) home();
    box.showModal();
  };
}
