/* Ball sounds, made in code: no audio files. Browsers only allow sound after a tap, so wake() runs from one. */
const sound = (() => {
  let ctx = null, noise = null, level = 1;       // level: the volume from Settings, 0 to 1
  function wake() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        noise = ctx.createBuffer(1, ctx.sampleRate * .2, ctx.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { ctx = null; }
  }
  // tone: pitch in Hz, len: seconds, hiss: how much noise is mixed in, band: the noise's pitch
  const KINDS = {
    hit:    { tone: 780,  len: .075, gain: .5,  hiss: .55, band: 1500 },   // rubber and wood
    bounce: { tone: 1450, len: .045, gain: .34, hiss: .3,  band: 3200 },   // table top
    floor:  { tone: 420,  len: .06,  gain: .16, hiss: .3,  band: 700 },    // carpet
    slam:   { tone: 85,   len: .32,  gain: .9,  hiss: .8,  band: 380 },    // the ban hammer
    net:    { tone: 170,  len: .11,  gain: .3,  hiss: .9,  band: 900 }
  };
  // far: 0 at your end to 1 at the bot's end. pan: -1 left to 1 right. force: 0 to 1
  function play(kind, { far = 0, pan = 0, force = 1 } = {}) {
    if (!ctx || ctx.state !== 'running' || !level) return;
    const k = KINDS[kind], t = ctx.currentTime, vary = .95 + Math.random() * .1, vol = level * k.gain * force * (1 - far * .5);
    const out = ctx.createGain(); let end = out;
    out.gain.setValueAtTime(vol, t); out.gain.exponentialRampToValueAtTime(.0005, t + k.len);
    if (ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = Math.max(-.7, Math.min(.7, pan)); out.connect(end); }
    end.connect(ctx.destination);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(k.tone * vary * 1.25, t); o.frequency.exponentialRampToValueAtTime(k.tone * vary, t + k.len * .4);
    o.connect(out); o.start(t); o.stop(t + k.len);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noise; f.type = 'bandpass'; f.frequency.value = k.band * vary; f.Q.value = .9;
    g.gain.setValueAtTime(k.hiss, t); g.gain.exponentialRampToValueAtTime(.001, t + k.len * .5);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + k.len);
  }
  return { wake, play, volume: v => { level = v; } };
})();
