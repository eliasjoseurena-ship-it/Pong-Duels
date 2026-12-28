/* Online rooms, for up to four players. One player makes a room with a password, and it shows on everyone's list under that player's name
   (board.js keeps the list). A friend picks it and types the password. The phones are introduced by the free PeerJS service and then talk
   straight to each other. The room's address on that service is worked out from the password, so without it nobody can find or connect to it.
   Everyone has a number: 0 made the room, 1 to 3 joined. Each phone also connects to every other one; until that works, or if it
   can't, the messages between two who joined pass through the phone that made the room.
   game.js uses online.send and the on... functions to show everybody in everybody's basement. */
const online = { me: 0, MAX: 4, send() {}, all() {}, kick() {}, pc: () => null, onOpen() {}, onClose() {}, onJoin() {}, onLeave() {}, onLine() {}, onData() {}, busy: () => false };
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
  let live = false, peer = null, room = null, wait = 0, beat = 0, run = 0, hid = 0;   // room: { pass, salt } if you made it
  const links = new Map(), crowd = new Map(), strangers = new Set(), out = new Set(), ids = new Map();       // links: number -> { conn, heard } for open connections. crowd: number -> address of everyone else in the room. ids: number -> player id. out: ids kicked from this room

  const show = name => { for (const s of box.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== name; };
  const say = (text = '', bad = false) => { $('netMsg').textContent = text; $('netMsg').classList.toggle('bad', bad); };
  // Waiting in your own room: can friends see it?
  const waiting = () => { if (room) say(!rooms.live() ? "Can't reach the room list, so friends can't see your room yet." : crowd.size >= online.MAX - 1 ? 'Your room is full.' : crowd.size ? 'More friends can still join.' : 'Your room is on the list. Waiting for your friends\u2026', !rooms.live()); };
  const busy = on => { for (const b of box.querySelectorAll('.go,#noPass')) b.disabled = on; };

  let loading = null;
  const load = () => loading ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js';
    s.onload = ok; s.onerror = () => { loading = null; s.remove(); no(new Error('load')); };
    document.head.append(s);
  });

  online.send = (id, m) => {
    if (!live) return; const l = links.get(id);
    if (l?.conn.open) l.conn.send(m); else if (!room && id && crowd.has(id)) links.get(0)?.conn.send({ t: 'via', to: id, m });
  };
  online.all = (m, except) => { for (const id of crowd.keys()) if (id !== except) online.send(id, m); };
  online.pc = id => links.get(id)?.conn.peerConnection || null;       // voice.js adds sound to it
  online.busy = () => !!(room || live);   // update.js waits for this before reloading

  // The loading screen while your room is being made. It stays a moment, so it never just flashes by
  const screen = $('loading'); let since = 0;
  const making = on => { if (on) { since = Date.now(); if (!screen.open) screen.showModal(); return; } const mine = run; setTimeout(() => { if (mine === run) screen.close(); }, Math.max(0, 1200 - (Date.now() - since))); };
  screen.addEventListener('cancel', e => { e.preventDefault(); if (!live) home(); });

  function drop(lost = false) {           // forget everything and hang up
    const was = live; live = false; run++; clearTimeout(wait); clearInterval(beat); room = null; rooms?.close();
    const p = peer; peer = null; p?.destroy(); screen.close(); links.clear(); crowd.clear(); strangers.clear(); out.clear(); ids.clear(); online.me = 0; busy(false); if (was) online.onClose(lost);
  }
  function home(text, bad, lost) { drop(lost); show('home'); say(text, bad); paint(); }

  // You're in a room, your own or a friend's
  function enter(num) {
    online.me = num; live = true; clearTimeout(wait); clearInterval(beat); busy(false);
    beat = setInterval(() => {            // phones can vanish without saying goodbye
      const seen = document.visibilityState === 'visible';
      for (const [id, l] of links) { if (l.conn.open) l.conn.send({ t: 'ping' }); if (seen && Date.now() - l.heard > 45000) cut(id, l.conn); }
    }, 4000);
    online.onOpen(!!room, num);
  }
  // A connection to someone in the room works, or stopped working
  function wire(id, conn) { links.set(id, { conn, heard: Date.now() }); online.onLine(id, true); }
  function cut(id, conn) {
    if (links.get(id)?.conn !== conn) return;
    links.delete(id); online.onLine(id, false); conn.close();
    if (room) leave(id); else if (!id) home('The connection to the room ended.', true, true);
  }
  function leave(id, kicked = false) {
    if (!crowd.delete(id)) return; ids.delete(id);
    const l = links.get(id); if (l) { links.delete(id); online.onLine(id, false); l.conn.close(); }
    online.onLeave(id, kicked); if (room) { online.all({ t: 'gone', id, kicked }); rooms.open(room.salt, crowd.size + 1, !room.pass); waiting(); }
  }
  // Only the one who made the room can do this. The same player can't come back in until there's a new room
  online.kick = id => {
    const l = links.get(id); if (!room || !l) return; if (ids.get(id)) out.add(ids.get(id));
    l.conn.send({ t: 'out' }); links.delete(id); online.onLine(id, false); leave(id, true); setTimeout(() => l.conn.close(), 600);      // the word goes out before the line closes
  };
  const goodId = id => Number.isInteger(id) && id > 0 && id < online.MAX && id !== online.me;
  function got(id, conn, m) {
    const l = links.get(id); if (!m || typeof m !== 'object' || l?.conn !== conn) return;
    l.heard = Date.now(); if (m.t === 'ping') return;
    if (m.t === 'via') { if (room && m.to !== id && crowd.has(m.to) && m.m && typeof m.m === 'object') online.send(m.to, { t: 'from', id, m: m.m }); return; }      // passing it on
    if (!room && !id) {
      if (m.t === 'from') { if (goodId(m.id) && crowd.has(m.id) && m.m && typeof m.m === 'object') online.onData(m.id, m.m); return; }
      if (m.t === 'gone') { if (goodId(m.id)) leave(m.id, m.kicked === true); return; }
      if (m.t === 'out') { home('You got kicked from the room.', true, 'kicked'); return; }
      if (m.t === 'new') { if (goodId(m.id) && typeof m.peer === 'string') { leave(m.id); crowd.set(m.id, m.peer); online.onJoin(m.id, true); dial(m.id); } return; }
    }
    online.onData(id, m);
  }

  // Who else is in, by name, on the panel
  online.crowd = text => { for (const p of box.querySelectorAll('.crowd')) p.textContent = text; };

  /* ----- straight connections between two who joined. Whoever was there first calls ----- */
  function dial(id, tries = 3) {
    const to = crowd.get(id), mine = run; if (!to || !peer || peer.destroyed || links.has(id)) return;
    const again = () => { if (tries > 1) setTimeout(() => { if (mine === run && crowd.get(id) === to) dial(id, tries - 1); }, 4000); };
    if (peer.disconnected) { again(); return; }
    let over = false; const conn = peer.connect(to, { reliable: true }), end = () => { if (over) return; over = true; cut(id, conn); again(); };
    conn.on('open', () => { if (mine === run && crowd.get(id) === to && !links.has(id)) wire(id, conn); else conn.close(); });
    conn.on('data', m => got(id, conn, m)); conn.on('close', end); setTimeout(() => { if (!conn.open) { conn.close(); end(); } }, 12000);
  }
  // Someone calls: only people the room told us about get in
  function adopt(conn) {
    for (const [id, to] of crowd) if (id && to === conn.peer) { strangers.delete(conn); if (conn.open) { links.delete(id); wire(id, conn); } return; }
  }
  function called(conn) {
    if (!live) { conn.close(); return; }
    strangers.add(conn); conn.on('open', () => adopt(conn)); conn.on('data', m => { for (const [id, l] of links) if (l.conn === conn) { got(id, conn, m); return; } });
    conn.on('close', () => { strangers.delete(conn); for (const [id, l] of links) if (l.conn === conn) { cut(id, conn); return; } });
    setTimeout(() => { if (strangers.delete(conn)) conn.close(); }, 10000);
  }

  /* ----- making a room ----- */
  function greet(conn) {
    let wrong = 0, num = 0; const full = () => crowd.size >= online.MAX - 1;       // num: their number once they're in
    conn.on('open', () => conn.send(full() ? { t: 'full' } : { t: 'lock' }));
    conn.on('data', m => {
      if (!m || typeof m !== 'object' || !room) return;
      if (num) { got(num, conn, m); return; }
      if (m.t !== 'pass' || wrong >= TRIES) return;
      if (full()) { conn.send({ t: 'full' }); return; }
      if (out.has(m.id)) { conn.send({ t: 'out' }); setTimeout(() => conn.close(), 600); return; }
      if (typeof m.pass === 'string' && plain(m.pass) === plain(room.pass)) {
        for (num = 1; crowd.has(num);) num++;
        conn.send({ t: 'in', you: num, who: [...crowd] }); online.all({ t: 'new', id: num, peer: conn.peer });
        const first = !crowd.size; crowd.set(num, conn.peer); if (typeof m.id === 'string') ids.set(num, m.id.slice(0, 40)); rooms.open(room.salt, crowd.size + 1, !room.pass); waiting(); if (first) box.close();
        wire(num, conn); online.onJoin(num, true);
      }
      else { wrong++; conn.send({ t: 'no', left: TRIES - wrong }); if (wrong >= TRIES) setTimeout(() => conn.close(), 600); }
    });
    conn.on('close', () => { if (num) cut(num, conn); });
  }
  async function make(pass) {
    drop(); const mine = run; busy(true); say(); making(true);
    try { await load(); } catch { if (mine === run) { drop(); say("Couldn't load the online part. Check your connection.", true); } return; }
    if (mine !== run) return;
    const salt = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join(''), address = await addressOf(await board.id(), salt, pass);
    if (mine !== run) return;
    const p = peer = new Peer(address, { debug: 0, token: mineKey() });
    wait = setTimeout(() => { if (mine === run) { drop(); say("Couldn't reach the online service. Try again.", true); } }, 15000);
    p.on('open', () => {
      if (mine !== run || room) return;
      clearTimeout(wait); room = { pass, salt }; rooms.open(salt, 1, !pass); enter(0);
      $('myName').textContent = board.name(); $('myPass').textContent = pass || 'None'; $('tellPass').textContent = pass ? 'Tell your friends the password and keep the game open.' : 'Anyone can join from the list. Keep the game open.'; show('host'); waiting(); making(false);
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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hid = Date.now(); if (!crowd.size) rooms?.away(true); return; }       // off the list while nobody can join
    for (const l of links.values()) l.heard = Date.now(); rooms?.away(false);
    if (live && peer && !peer.destroyed && Date.now() - hid > 3000) { if (!peer.disconnected) peer.disconnect(); peer.reconnect(); }
  });

  addEventListener('pagehide', () => { if (live) for (const l of links.values()) l.conn.close(); rooms?.close(); });      // tell your friends right away

  /* ----- the list ----- */
  let pick = null, drawn = '';                            // pick: the room you're typing a password for
  const bare = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  function paint() {
    if (!rooms) return;
    const all = rooms.list(), q = bare($('name').value), some = all.filter(r => bare(r.name).includes(q));
    $('noRooms').textContent = some.length ? '' : all.length ? 'No room with that name.' : rooms.live() ? 'No rooms open right now. Make one!' : rooms.waiting() ? 'Looking for rooms\u2026' : "Can't reach the room list. Check your connection.";
    const now = JSON.stringify(some.map(r => [r.id, r.name, r.n, r.open, r.badge])); if (now === drawn) return;      // so a tap is never lost to a redraw
    drawn = now; const at = $('rooms').scrollTop;
    $('rooms').replaceChildren(...some.map(r => {
      const b = document.createElement('button'), name = document.createElement('span'), go = document.createElement('i'), row = document.createElement('div'), n = document.createElement('small');
      b.type = 'button'; b.disabled = r.full; name.textContent = r.name; go.textContent = r.full ? 'Full' : 'Join'; row.setAttribute('role', 'listitem');
      b.append(name); if (r.badge) b.append(badgeImg(r.badge, 22)); n.textContent = `${r.n}/${online.MAX}`; n.setAttribute('aria-label', `${r.n} of ${online.MAX} players`); if (r.open) { const free = document.createElement('em'); free.textContent = 'No password'; b.append(free); } b.append(n, go); row.append(b);
      b.addEventListener('click', () => { pick = r; if (r.open) { join(''); return; } $('found').textContent = r.name; $('pass').value = ''; show('pass'); say(); $('pass').focus(); });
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
    const now = rooms.get(id), open = pick.open; if (!now) { fail(gone); return; }
    if (now.full) { fail(name + "'s room is full."); return; }
    try { await load(); } catch { fail("Couldn't load the online part. Check your connection."); return; }
    const address = await addressOf(id, now.salt, pass), me = await board.id(); if (mine !== run) return;
    let reached = false, inside = false;
    const p = peer = new Peer({ debug: 0 });
    wait = setTimeout(() => fail(reached ? name + "'s phone isn't answering. Ask your friend to keep the game open on their screen." : "Couldn't reach the online service. Try again."), 15000);
    p.on('error', e => {
      if (mine !== run || inside) return;        // once you're in, a hiccup in the introducing doesn't matter
      if (e.type !== 'peer-unavailable') { fail("Couldn't connect. Try again."); return; }
      if (!open && rooms.get(id)) { fail('Wrong password. Try again.'); $('pass').value = ''; } else fail(gone);
    });
    p.on('connection', called);
    p.on('disconnected', () => setTimeout(() => { if (mine === run && inside && !p.destroyed && p.disconnected) p.reconnect(); }, 2000));
    p.on('open', () => {
      if (mine !== run || reached) return;
      reached = true; const conn = p.connect(address, { reliable: true });
      conn.on('data', m => {
        if (mine !== run || !m || typeof m !== 'object') return;
        if (inside) got(0, conn, m);
        else if (m.t === 'lock') conn.send({ t: 'pass', pass, id: me });
        else if (m.t === 'out') fail('You got kicked from this room.');
        else if (m.t === 'full') fail(name + "'s room is full.");
        else if (m.t === 'no') fail('Wrong password. Try again.');
        else if (m.t === 'in' && goodId(m.you) && Array.isArray(m.who)) {
          inside = true; crowd.set(0, ''); for (const v of m.who.slice(0, 2)) if (Array.isArray(v) && goodId(v[0]) && v[0] !== m.you && typeof v[1] === 'string') crowd.set(...v);
          show('in'); say(); box.close(); enter(m.you); wire(0, conn); for (const id of crowd.keys()) online.onJoin(id, false);
          for (const c of [...strangers]) adopt(c);
        }
      });
      conn.on('close', () => { if (inside) cut(0, conn); else fail('The room closed.'); });
    });
  }

  /* ----- the panel ----- */
  // It sits in the middle, and moves up while you type so the phone keyboard doesn't cover it
  if (matchMedia('(pointer: coarse)').matches) {
    box.addEventListener('focusin', e => { if (e.target.tagName === 'INPUT') box.classList.add('typing'); });
    box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') box.classList.remove('typing'); }, 350));      // not before the tap that ended the typing has landed
  }
  const form = (id, f) => $(id).addEventListener('submit', e => { e.preventDefault(); f(); });
  form('fPass', () => {
    const pass = $('pass').value.trim(); if (!pass) { say('Type the password your friend gave you.', true); return; }
    $('pass').blur(); join(pass);
  });
  form('fMake', () => {
    const pass = $('newPass').value.trim(); if (pass.length < 3) { say('Use at least 3 letters or numbers.', true); $('newPass').focus(); return; }
    $('newPass').blur(); make(pass);
  });
  $('noPass').addEventListener('click', () => { $('newPass').blur(); make(''); });
  $('toMake').addEventListener('click', () => { drop(); $('willBe').textContent = board.name(); show('make'); say(); });
  for (const b of box.querySelectorAll('.home')) b.addEventListener('click', () => home());
  $('netShut').addEventListener('click', () => box.close());
  box.addEventListener('close', () => { if (!live) home(); });     // an open room stays open while you walk around

  window.openOnline = () => {
    if (window.claude) { show('none'); say(); } else if (!live) { $('name').value = ''; home(); } else if (room) $('myName').textContent = board.name();
    box.showModal();
  };
}
