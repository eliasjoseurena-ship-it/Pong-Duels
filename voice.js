/* Voice chat with the friend in your room. The sound goes over the connection the two phones already have: encrypted, never through a server,
   never recorded. The microphone is off until you tap it.
   The first tap opens it. After that, off only silences it (your friend gets silence), so turning it on again is instant and the phone doesn't ask again.
   Closing the game lets go of it, and so does going to the menu or another app, except on iPhones (see rest).
   It can be on before your friend comes in or after they leave: then nothing is sent anywhere until a friend is in the room.
   Nothing is set up until one of you turns a mic on. Then the one who made the room offers a sound channel and the other answers;
   after that, a mic going on or off only swaps what goes into that channel. */
const voice = (() => {
  const el = new Audio(); el.autoplay = true; el.setAttribute('playsinline', '');      // plays your friend
  let room = null;               // { host, pc, sender, timer } while a friend is here
  let mic = null, line = null, asking = false,      // line: the open microphone, also while it's silenced. mic: the same, only while it's on
      ear = null, ctx = null, gain = null, from = null, talking = false, muted = false, volume = 1;
  const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const them = { mic: false, talk: false };
  const api = { onChange() {}, onNote() {}, supported: !!(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection) };
  const tell = m => online.send({ t: 'voice', ...m });
  const track = () => mic?.getAudioTracks()[0] || null;
  const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; };

  // iPhones don't let a page set the volume of a player, so there anything between off and full goes through a volume knob of our own
  function loud() {
    const v = muted ? 0 : volume; el.volume = v;
    const knob = v > 0 && v < 1 && Math.abs(el.volume - v) > .01 && el.srcObject;
    from?.disconnect(); from = null; el.muted = !v || !!knob;
    if (knob) try { audio(); gain ||= ctx.createGain(); gain.connect(ctx.destination); gain.gain.value = v; from = ctx.createMediaStreamSource(el.srcObject); from.connect(gain); } catch { el.muted = false; }
  }
  const play = () => { if (el.srcObject && el.paused) el.play().catch(() => {}); };
  for (const type of ['pointerup', 'keydown']) addEventListener(type, play);        // some browsers only start sound on a tap

  /* ----- the sound channel ----- */
  function listen(t) { el.srcObject = new MediaStream([t.receiver.track]); loud(); play(); }
  async function join(r, t) { r.sender = t.sender; listen(t); await t.sender.replaceTrack(track()); }
  async function offer() {
    const r = room; if (!r || r.pc) return;
    if (!r.host) { tell({ k: 'want' }); late(r); return; }
    late(r); r.pc = online.pc(); if (!r.pc) return;
    const t = r.pc.addTransceiver('audio', { direction: 'sendrecv' }); await join(r, t);
    await r.pc.setLocalDescription(await r.pc.createOffer()); if (room === r) tell({ k: 'offer', sdp: r.pc.localDescription.sdp });
  }
  const late = r => { r.timer ||= setTimeout(() => { if (room === r && !r.ok) api.onNote("Voice didn't connect. Your friend may need to close and reopen the game to update it"); }, 9000); };
  const done = r => { r.ok = true; clearTimeout(r.timer); };
  async function take(m) {
    const r = room; if (!r) return;
    if (m.k === 'state') { them.mic = m.mic === true; them.talk = them.mic && m.talk === true; api.onChange(); return; }
    try {
      if (m.k === 'want' && r.host) await offer();
      else if (m.k === 'offer' && !r.host && !r.pc && typeof m.sdp === 'string') {
        r.pc = online.pc(); await r.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        const t = r.pc.getTransceivers().find(x => x.receiver.track.kind === 'audio'); t.direction = 'sendrecv'; await join(r, t);
        await r.pc.setLocalDescription(await r.pc.createAnswer()); if (room === r) { tell({ k: 'answer', sdp: r.pc.localDescription.sdp }); done(r); }
      } else if (m.k === 'answer' && r.host && r.pc?.signalingState === 'have-local-offer' && typeof m.sdp === 'string') {
        await r.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); done(r); play();
      }
    } catch (e) { console.error(e); if (room === r) api.onNote("Voice couldn't connect on this phone"); }
  }

  /* ----- your microphone ----- */
  const state = () => { tell({ k: 'state', mic: !!mic, talk: talking }); api.onChange(); };
  function hear() {                                         // lights up while you talk
    const a = audio(), src = a.createMediaStreamSource(mic), an = a.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); src.connect(an); let until = 0;
    const id = setInterval(() => {
      an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v;
      if (Math.sqrt(s / buf.length) > .015) until = Date.now() + 500;
      if (talking !== Date.now() < until) { talking = !talking; state(); }
    }, 100);
    ear = () => { clearInterval(id); src.disconnect(); };
  }
  const live = () => line?.getAudioTracks()[0]?.readyState === 'live';
  function hush() {                                         // off, but kept ready
    asking = false; if (mic) { for (const t of mic.getTracks()) t.enabled = false; mic = null; }
    talking = false; state();
  }
  function off() {                                          // lets go of the microphone
    hush(); if (!line) return;
    for (const t of line.getTracks()) t.stop(); ear?.(); ear = line = null; room?.sender?.replaceTrack(null).catch(() => {});
  }
  async function toggle() {
    if (mic || asking) { hush(); return; }
    if (live()) { mic = line; track().enabled = true; try { audio(); } catch {} state(); send(); const t = track(); setTimeout(() => { if (t.muted && track() === t) { off(); toggle(); } }, 1500); return; }      // muted: the phone took it away meanwhile
    const turn = asking = {}; api.onChange(); try { audio(); } catch {}      // the button shows it right away; phones take a moment to open a microphone
    let got; try { got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { if (asking === turn) { asking = false; api.onChange(); api.onNote(e.name === 'NotFoundError' ? 'No microphone found' : "The microphone is blocked. Allow it for this page in your phone or browser settings"); } return; }
    if (asking !== turn) { for (const t of got.getTracks()) t.stop(); return; }      // switched off or left while the phone was opening it
    ear?.(); ear = null; asking = false; mic = line = got; track().addEventListener('ended', () => { if (line === got) off(); });
    try { hear(); } catch {}
    state(); send();
  }
  // Off when you leave the room or the app. iPhones ask again every time a microphone is opened after that, so there it's only silenced
  const rest = () => IPHONE ? hush() : off();
  // Puts the microphone on the line to your friend, if there is one
  function send() {
    if (!room) return;
    room.sender?.replaceTrack(track()).catch(() => {});
    offer().catch(e => { console.error(e); api.onNote("Voice couldn't connect on this phone"); });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') rest(); });      // never listens in the background. iPhones pause it themselves, and would ask again
  addEventListener('pagehide', off);

  return Object.assign(api, {
    start(host) { room = { host }; loud(); state(); if (mic) send(); },
    stop() { clearTimeout(room?.timer); room = null; from?.disconnect(); from = null; el.pause(); el.srcObject = null; them.mic = them.talk = false; api.onChange(); },
    take, toggle, off, rest, mute() { muted = !muted; loud(); play(); api.onChange(); }, volume(v) { volume = v; loud(); },
    now: () => ({ mic: !!mic, waiting: !!asking, talking, muted, them: { ...them } })
  });
})();
