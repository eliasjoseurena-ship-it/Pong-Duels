/* Online rooms. One player makes a room (code + password), the other searches the code and types the password.
   The two phones are introduced by the free PeerJS service and then talk straight to each other.
   The password only travels over that direct, encrypted link: the service never sees it.
   For now this stops once both players are in the room. */
{
  const $ = id => document.getElementById(id), box = $('net');
  const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', SIZE = 5, TRIES = 5;   // no 0/O or 1/I/L mix-ups
  const idOf = code => 'pong-duels-room-' + code.toLowerCase();
  let peer = null, link = null, room = null, wait = 0, beat = 0, heard = 0, run = 0;   // room: { code, pass } if you made it

  const show = name => { for (const s of box.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== name; };
  const say = (text = '', bad = false) => { $('netMsg').textContent = text; $('netMsg').classList.toggle('bad', bad); };
  const busy = on => { for (const b of box.querySelectorAll('.go')) b.disabled = on; };

  let loading = null;
  const load = () => loading ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js';
    s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error('load')); };
    document.head.append(s);
  });

  function drop() {                       // forget everything and hang up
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
  }
  function lost(conn) {
    if (link !== conn) return;
    clearInterval(beat); link = null; conn.close();
    if (room) { show('host'); say('Your friend left. The room is still open.'); } else home('The connection to the room ended.', true);
  }

  /* ----- making a room ----- */
  function greet(conn) {
    let wrong = 0, inside = false;
    conn.on('open', () => conn.send(link ? { t: 'full' } : { t: 'lock' }));
    conn.on('data', m => {
      if (!m || typeof m !== 'object' || !room) return;
      if (inside) { heard = Date.now(); return; }
      if (m.t !== 'pass' || wrong >= TRIES) return;
      if (link) { conn.send({ t: 'full' }); return; }
      if (m.pass === room.pass) { inside = true; conn.send({ t: 'in' }); joined(conn, 'Your friend is in the room.'); }
      else { wrong++; conn.send({ t: 'no', left: TRIES - wrong }); if (wrong >= TRIES) setTimeout(() => conn.close(), 600); }
    });
    conn.on('close', () => lost(conn));
  }
  async function make(pass) {
    drop(); const mine = run; busy(true); say('Making your room…');
    try { await load(); } catch { if (mine === run) { busy(false); say("Couldn't load the online part. Check your connection.", true); } return; }
    if (mine !== run) return;
    const code = Array.from(crypto.getRandomValues(new Uint32Array(SIZE)), n => LETTERS[n % LETTERS.length]).join('');
    const p = peer = new Peer(idOf(code), { debug: 0 });
    wait = setTimeout(() => { if (mine === run) { drop(); say("Couldn't reach the online service. Try again.", true); } }, 15000);
    p.on('open', () => {
      if (mine !== run || room) return;
      clearTimeout(wait); room = { code, pass }; busy(false);
      $('myCode').textContent = code; $('myPass').textContent = pass; show('host'); say('Waiting for your friend…');
    });
    p.on('connection', greet);
    p.on('disconnected', () => setTimeout(() => { if (mine === run && !p.destroyed && p.disconnected) p.reconnect(); }, 2000));
    p.on('error', e => {
      if (mine !== run) return;
      if (!room && e.type === 'unavailable-id') { make(pass); return; }        // that code is taken: roll another
      if (!room) { drop(); say("Couldn't reach the online service. Try again.", true); }
      else if (p.destroyed) home('Your room closed. Make a new one.', true);
    });
  }
  // Leaving to text a friend the code cuts the phone off from the service, so check back in on return
  let hid = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hid = Date.now(); return; }
    heard = Date.now();
    if (room && peer && !peer.destroyed && Date.now() - hid > 3000) { if (!peer.disconnected) peer.disconnect(); peer.reconnect(); }
  });

  /* ----- searching for one ----- */
  async function search(code) {
    drop(); const mine = run; busy(true); say('Searching for ' + code + '…');
    const fail = text => { if (mine === run) { home(text, true); $('code').value = code; } };
    try { await load(); } catch { fail("Couldn't load the online part. Check your connection."); return; }
    if (mine !== run) return;
    let reached = false;
    const p = peer = new Peer({ debug: 0 });
    wait = setTimeout(() => fail(reached ? "Room " + code + " isn't answering. Ask your friend to keep the game open on their screen." : "Couldn't reach the online service. Try again."), 15000);
    p.on('error', e => fail(e.type === 'peer-unavailable' ? 'No room with the code ' + code + '.' : "Couldn't connect. Try again."));
    p.on('open', () => {
      if (mine !== run) return;
      reached = true; const conn = p.connect(idOf(code), { reliable: true });
      let inside = false, out = false;
      conn.on('data', m => {
        if (mine !== run || !m || typeof m !== 'object') return;
        if (m.t === 'lock') { clearTimeout(wait); busy(false); $('found').textContent = code; $('pass').value = ''; show('pass'); say(); ask = pass => conn.send({ t: 'pass', pass }); }
        else if (m.t === 'full') fail('Room ' + code + ' is already full.');
        else if (m.t === 'no') {
          busy(false); $('pass').value = ''; out = m.left <= 0;
          if (out) fail('Too many wrong passwords. Search the code to try again.');
          else say('Wrong password. ' + m.left + (m.left === 1 ? ' try left.' : ' tries left.'), true);
        }
        else if (m.t === 'in') { inside = true; joined(conn, "You're in room " + code + '.'); }
        else if (inside) heard = Date.now();
      });
      conn.on('close', () => { if (inside) lost(conn); else if (!out) fail('The room closed.'); });
    });
  }
  let ask = () => {};

  /* ----- the panel ----- */
  $('code').addEventListener('input', () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, SIZE); });
  const form = (id, f) => $(id).addEventListener('submit', e => { e.preventDefault(); f(); });
  form('fSearch', () => {
    const code = $('code').value;
    if (code.length < SIZE) { say('Room codes have ' + SIZE + ' letters and numbers.', true); return; }
    $('code').blur(); search(code);
  });
  form('fPass', () => {
    const pass = $('pass').value.trim(); if (!pass) { say('Type the password your friend gave you.', true); return; }
    $('pass').blur(); busy(true); say('Checking…'); ask(pass);
  });
  form('fMake', () => {
    const pass = $('newPass').value.trim(); if (!pass) { say('Pick a password first.', true); return; }
    $('newPass').blur(); make(pass);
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
