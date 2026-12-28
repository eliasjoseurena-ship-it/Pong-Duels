/* Voice chat with the friends in your room, each over its own connection. The sound goes over the connections the phones already have: encrypted, never through a server,
   never recorded. The microphone is off until you tap it.
   Off always really closes it, so the phone's microphone light goes out too. So does going to the menu or leaving the app.
   It can be on before your friend comes in or after they leave: then nothing is sent anywhere until a friend is in the room.
   Nothing is set up until one of you turns a mic on. Then, of each two phones, the one with the lower number offers a sound channel and the other answers;
   after that, a mic going on or off only swaps what goes into that channel. */
const voice = (() => {
  const spare = Array.from({ length: 3 }, () => { const el = new Audio(); el.autoplay = true; el.setAttribute('playsinline', ''); return el; });      // a player for each friend
  const friends = new Map();     // number -> { id, host, el, them, pc, sender, timer } while they're here. host: you're the one who offers
  let mic = null, asking = false, ear = null, ctx = null, gain = null, talking = false, muted = false, volume = 1;
  const api = { onChange() {}, onNote() {}, friend: id => 'Your friend', supported: !!(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection) };
  const tell = (r, m) => online.send(r.id, { t: 'voice', ...m });
  const track = () => mic?.getAudioTracks()[0] || null;
  const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; };

  // iPhones don't let a page set the volume of a player, so there anything between off and full goes through a volume knob of our own
  function loud(r) {
    const { el } = r;
    const v = muted ? 0 : volume; el.volume = v;
    const knob = v > 0 && v < 1 && Math.abs(el.volume - v) > .01 && el.srcObject;
    r.from?.disconnect(); r.from = null; el.muted = !v || !!knob;
    if (knob) try { audio(); gain ||= ctx.createGain(); gain.connect(ctx.destination); gain.gain.value = v; r.from = ctx.createMediaStreamSource(el.srcObject); r.from.connect(gain); } catch { el.muted = false; }
  }
  const play = () => { for (const { el } of friends.values()) if (el.srcObject && el.paused) el.play().catch(() => {}); };
  for (const type of ['pointerup', 'keydown']) addEventListener(type, play);        // some browsers only start sound on a tap

  /* ----- the sound channel ----- */
  const here = r => friends.get(r.id) === r;
  function listen(r, t) { r.el.srcObject = new MediaStream([t.receiver.track]); loud(r); play(); }
  async function join(r, t) { r.sender = t.sender; listen(r, t); await t.sender.replaceTrack(track()); }
  async function offer(r) {
    if (!here(r) || r.pc) return;
    if (!r.host) { tell(r, { k: 'want' }); late(r); return; }
    late(r); r.pc = online.pc(r.id); if (!r.pc) return;
    const t = r.pc.addTransceiver('audio', { direction: 'sendrecv' }); await join(r, t);
    await r.pc.setLocalDescription(await r.pc.createOffer()); if (here(r)) tell(r, { k: 'offer', sdp: r.pc.localDescription.sdp });
  }
  const late = r => { r.timer ||= setTimeout(() => { if (here(r) && !r.ok) api.onNote(`Voice didn't connect. ${api.friend(r.id)} may need to close and reopen the game to update it`); }, 9000); };
  const done = r => { r.ok = true; clearTimeout(r.timer); };
  async function take(id, m) {
    const r = friends.get(id); if (!r) return;
    if (m.k === 'state') { const { them } = r; them.mic = m.mic === true; them.talk = them.mic && m.talk === true; api.onChange(); return; }
    try {
      if (m.k === 'want' && r.host) await offer(r);
      else if (m.k === 'offer' && !r.host && !r.pc && typeof m.sdp === 'string') {
        r.pc = online.pc(r.id); await r.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        const t = r.pc.getTransceivers().find(x => x.receiver.track.kind === 'audio'); t.direction = 'sendrecv'; await join(r, t);
        await r.pc.setLocalDescription(await r.pc.createAnswer()); if (here(r)) { tell(r, { k: 'answer', sdp: r.pc.localDescription.sdp }); done(r); }
      } else if (m.k === 'answer' && r.host && r.pc?.signalingState === 'have-local-offer' && typeof m.sdp === 'string') {
        await r.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); done(r); play();
      }
    } catch (e) { console.error(e); if (here(r)) api.onNote("Voice couldn't connect on this phone"); }
  }

  /* ----- your microphone ----- */
  const state = () => { for (const r of friends.values()) tell(r, { k: 'state', mic: !!mic, talk: talking }); api.onChange(); };
  function hear() {                                         // lights up while you talk
    const a = audio(), src = a.createMediaStreamSource(mic), an = a.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); src.connect(an); let until = 0;
    const id = setInterval(() => {
      an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v;
      if (Math.sqrt(s / buf.length) > .015) until = Date.now() + 500;
      if (talking !== Date.now() < until) { talking = !talking; state(); }
    }, 100);
    ear = () => { clearInterval(id); src.disconnect(); };
  }
  function off() {                                          // closes the microphone for real, it isn't just silenced
    const was = mic; asking = false; mic = null; talking = false;
    if (was) { for (const t of was.getTracks()) { t.enabled = false; t.stop(); } ear?.(); ear = null; for (const r of friends.values()) r.sender?.replaceTrack(null).catch(() => {}); }
    state();
  }
  async function toggle() {
    if (mic || asking) { off(); return; }
    const turn = asking = {}; api.onChange(); try { audio(); } catch {}      // the button shows it right away; phones take a moment to open a microphone
    let got; try { got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { if (asking === turn) { asking = false; api.onChange(); api.onNote(e.name === 'NotFoundError' ? 'No microphone found' : "The microphone is blocked. Allow it for this page in your phone or browser settings"); } return; }
    if (asking !== turn) { for (const t of got.getTracks()) t.stop(); return; }      // switched off or left while the phone was opening it
    asking = false; mic = got; track().addEventListener('ended', () => { if (mic === got) off(); });
    try { hear(); } catch {}
    state(); for (const r of friends.values()) send(r);
  }
  // Puts the microphone on the line to a friend
  function send(r) {
    r.sender?.replaceTrack(track()).catch(() => {});
    offer(r).catch(e => { console.error(e); api.onNote("Voice couldn't connect on this phone"); });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') off(); });      // never listens in the background
  addEventListener('pagehide', off);

  return Object.assign(api, {
    start(id, host) { api.stop(id); const r = { id, host, el: spare.shift(), them: { mic: false, talk: false } }; if (!r.el) return; friends.set(id, r); loud(r); state(); if (mic) send(r); },
    stop(id) { const r = friends.get(id); if (!r) return; friends.delete(id); clearTimeout(r.timer); r.from?.disconnect(); r.el.pause(); r.el.srcObject = null; spare.unshift(r.el); api.onChange(); },
    take, toggle, off, mute() { muted = !muted; for (const r of friends.values()) loud(r); play(); api.onChange(); }, volume(v) { volume = v; for (const r of friends.values()) loud(r); },
    now: () => ({ mic: !!mic, waiting: !!asking, talking, muted }), of: id => friends.get(id)?.them || { mic: false, talk: false }
  });
})();
