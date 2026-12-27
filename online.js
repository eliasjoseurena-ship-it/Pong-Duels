/* Online rooms. One player makes a room with a password, and it shows on everyone's list under that player's name (board.js keeps the list).
   A friend picks it and types the password. The two phones are introduced by the free PeerJS service and then talk straight to each other.
   The room's address on that service is worked out from the password, so without it nobody can find or connect to the other phone.
   Once both are in, game.js uses online.send and online.onData to show each player in the other's basement. */
const online = { send() {}, onIn() {}, onOut() {}, onData() {}, busy: () => false };
window.pongOnline = online;
{
  const $ = id => document.getElementById(id), box = $('net');
  const TRIES = 5, rooms = board.rooms;                   // no rooms where Claude hosts the game
  const plain = pass => pass.normalize('NFKC').trim().toLowerCase();       // capitals don't matter
  const addressOf = async (id, salt, pass) => 'pong-duels-room-' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([id, salt, plain(pass)].join('\n'))))].slice(0, 20).map(b => b.toString(16).padStart(2, '0')).join('');
  // Lets this phone take its own room name back after the game was closed, instead of hearing "taken"
  const mineKey = () => {
    let k = null; try { k = localStorage.getItem('pong-duels-key'); } catch {}
    if (!k) { k = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join(''); try { localStorage.setItem('pong-duels-key', k); } catch {} }
    return k;
  };
  let live = false, peer = null, link = null, room = null, wait = 0, beat = 0, heard = 0, run = 0;   // room: { pass, salt } if you made it

  const show = name => { for (const s of box.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== name; };
  const say = (text = '', bad = false) => { $('netMsg').textContent = text; $('netMsg').classList.toggle('bad', bad); };
  // Waiting in your own room: can friends see it?
  const waiting = () => { if (room && !link) say(rooms.live() ? 'Your room is on the list. Waiting for your friend\u2026' : "Can't reach the room list, so your friend can't see your room yet.", !rooms.live()); };
  const busy = on => { for (const b of box.querySelectorAll('.go')) b.disabled = on; };

  let loading = null;
  const load = () => loading ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js';
    s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error('load')); };
    document.head.append(s);
  });

  online.send = m => { if (live && link?.open) link.send(m); };
  online.pc = () => link?.peerConnection || null;       // voice.js adds sound to it
  online.busy = () => !!(room || link);   // update.js waits for this before reloading
  const out = left => { if (live) { live = false; online.onOut(left); } };

  function drop() {                       // forget everything and hang up
    out(false);
    run++; clearTimeout(wait); clearInterval(beat); room = null; link = null; rooms?.close();
    const p = peer; peer = null; p?.destroy(); busy(false);
  }
  function home(text, bad) { drop(); show('home'); say(text, bad); paint(); }

  function joined(conn, text) {
    link = conn; heard = Date.now(); clearTimeout(wait); clearInterval(beat); busy(false);
    beat = setInterval(() => {            // phones can vanish without saying goodbye
      if (conn.open) conn.send({ t: 'ping' });
      if (document.visibilityState === 'visible' && Date.now() - heard > 45000) lost(conn);
    }, 4000);
    $('inText').textContent = text; show('in'); say();
    live = true; if (room) rooms.open(room.salt, true); box.close(); online.onIn(!!room);
  }
  function lost(conn) {
    if (link !== conn) return;
    out(true); clearInterval(beat); link = null; conn.close();
    if (room) { rooms.open(room.salt, false); show('host'); waiting(); } else home('The connection to the room ended.', true);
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
      if (typeof m.pass === 'string' && plain(m.pass) === plain(room.pass)) { inside = true; conn.send({ t: 'in' }); joined(conn, 'Your friend is in the room.'); }
      else { wrong++; conn.send({ t: 'no', left: TRIES - wrong }); if (wrong >= TRIES) setTimeout(() => conn.close(), 600); }
    });
    conn.on('close', () => lost(conn));
  }
  async function make(pass) {
    drop(); const mine = run; busy(true); say('Making your room…');
    try { await load(); } catch { if (mine === run) { busy(false); say("Couldn't load the online part. Check your connection.", true); } return; }
    if (mine !== run) return;
    const salt = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join(''), address = await addressOf(await board.id(), salt, pass);
    if (mine !== run) return;
    const p = peer = new Peer(address, { debug: 0, token: mineKey() });
    wait = setTimeout(() => { if (mine === run) { drop(); say("Couldn't reach the online service. Try again.", true); } }, 15000);
    p.on('open', () => {
      if (mine !== run || room) return;
      clearTimeout(wait); room = { pass, salt }; rooms.open(salt, false); busy(false);
      $('myName').textContent = board.name(); $('myPass').textContent = pass; show('host'); waiting();
    });
    p.on('connection', greet);
    p.on('disconnected', () => setTimeout(() => { if (mine === run && !p.destroyed && p.disconnected) p.reconnect(); }, 2000));
    p.on('error', e => {
      if (mine !== run) return;
      if (!room) { drop(); say("Couldn't reach the online service. Try again.", true); }
      else if (p.destroyed) home('Your room closed. Make a new one.', true);
    });
  }
  // Leaving to text a friend the password cuts the phone off from the service, so check back in on return
  let hid = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hid = Date.now(); if (!link) rooms?.away(true); return; }       // off the list while nobody can join
    heard = Date.now(); rooms?.away(false);
    if (room && peer && !peer.destroyed && Date.now() - hid > 3000) { if (!peer.disconnected) peer.disconnect(); peer.reconnect(); }
  });

  addEventListener('pagehide', () => { if (live) link?.close(); rooms?.close(); });      // tell your friend right away

  /* ----- the list ----- */
  let pick = null, drawn = '';                            // pick: the room you're typing a password for
  const TICK = '<svg viewBox="0 0 42 42" role="img" aria-label="Verified"><circle cx="21" cy="21" r="21" fill="#2f9bff"/><path d="M12 22l7 7 12-15" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const bare = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  function paint() {
    if (!rooms) return;
    const all = rooms.list(), q = bare($('name').value), some = all.filter(r => bare(r.name).includes(q));
    $('noRooms').textContent = some.length ? '' : all.length ? 'No room with that name.' : rooms.live() ? 'No rooms open right now. Make one!' : rooms.waiting() ? 'Looking for rooms\u2026' : "Can't reach the room list. Check your connection.";
    const now = JSON.stringify(some.map(r => [r.id, r.name, r.full, r.own, r.og])); if (now === drawn) return;      // so a tap is never lost to a redraw
    drawn = now; const at = $('rooms').scrollTop;
    $('rooms').replaceChildren(...some.map(r => {
      const b = document.createElement('button'), name = document.createElement('span'), go = document.createElement('i'), row = document.createElement('div');
      b.type = 'button'; b.disabled = r.full; name.textContent = r.name; go.textContent = r.full ? 'Full' : 'Join'; row.setAttribute('role', 'listitem');
      b.append(name); if (r.own) b.insertAdjacentHTML('beforeend', TICK); if (r.og) b.insertAdjacentHTML('beforeend', '<span class="og">OG</span>'); b.append(go); row.append(b);
      b.addEventListener('click', () => { pick = r; $('found').textContent = r.name; $('pass').value = ''; show('pass'); say(); $('pass').focus(); });
      return row;
    }));
    $('rooms').scrollTop = at;
  }
  rooms?.onChange(() => { paint(); waiting(); });
  $('name').addEventListener('input', paint);
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } });

  /* ----- joining one ----- */
  async function join(pass) {
    drop(); const mine = run, { id, name } = pick; busy(true); say('Joining\u2026');
    const fail = text => { if (mine === run) { drop(); say(text, true); } };
    const gone = name + "'s room isn't open right now. Ask your friend to keep the game open on their screen.";
    const now = rooms.get(id); if (!now) { fail(gone); return; }
    if (now.full) { fail(name + "'s room is full."); return; }
    try { await load(); } catch { fail("Couldn't load the online part. Check your connection."); return; }
    const address = await addressOf(id, now.salt, pass); if (mine !== run) return;
    let reached = false;
    const p = peer = new Peer({ debug: 0 });
    wait = setTimeout(() => fail(reached ? name + "'s phone isn't answering. Ask your friend to keep the game open on their screen." : "Couldn't reach the online service. Try again."), 15000);
    p.on('error', e => {
      if (mine !== run) return;
      if (e.type !== 'peer-unavailable') { fail("Couldn't connect. Try again."); return; }
      if (rooms.get(id)) { fail('Wrong password. Try again.'); $('pass').value = ''; } else fail(gone);
    });
    p.on('open', () => {
      if (mine !== run) return;
      reached = true; const conn = p.connect(address, { reliable: true });
      let inside = false;
      conn.on('data', m => {
        if (mine !== run || !m || typeof m !== 'object') return;
        if (m.t === 'lock') conn.send({ t: 'pass', pass });
        else if (m.t === 'full') fail(name + "'s room is full.");
        else if (m.t === 'no') fail('Wrong password. Try again.');
        else if (m.t === 'in') { inside = true; joined(conn, "You're in " + name + "'s room."); }
        else if (inside) { heard = Date.now(); if (link === conn) online.onData(m); }
      });
      conn.on('close', () => { if (inside) lost(conn); else fail('The room closed.'); });
    });
  }

  /* ----- the panel ----- */
  const form = (id, f) => $(id).addEventListener('submit', e => { e.preventDefault(); f(); });
  form('fPass', () => {
    const pass = $('pass').value.trim(); if (!pass) { say('Type the password your friend gave you.', true); return; }
    $('pass').blur(); join(pass);
  });
  form('fMake', () => {
    const pass = $('newPass').value.trim(); if (pass.length < 3) { say('Use at least 3 letters or numbers.', true); $('newPass').focus(); return; }
    $('newPass').blur(); make(pass);
  });
  $('toMake').addEventListener('click', () => { drop(); $('willBe').textContent = board.name(); show('make'); say(); });
  for (const b of box.querySelectorAll('.home')) b.addEventListener('click', () => home());
  $('netShut').addEventListener('click', () => box.close());
  box.addEventListener('close', () => { if (!room && !link) home(); });     // an open room stays open while you walk around

  window.openOnline = () => {
    if (window.claude) { show('none'); say(); } else if (!room && !link) { $('name').value = ''; home(); } else if (room) $('myName').textContent = board.name();
    box.showModal();
  };
}
