/* Quiet music to write to, played live with Web Audio: no files to load, no
   recordings to license. It is made up as it goes, so it never loops exactly. */
(function (root) {
  'use strict';
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const near = (v, by) => v + (Math.random() * 2 - 1) * by;
  // Eight slow bars: a bass note, then three notes of the chord above it.
  const BARS = [
    [38, [57, 61, 66]], [35, [57, 62, 66]], [43, [59, 62, 66]], [45, [57, 62, 64]],
    [42, [57, 61, 64]], [35, [54, 57, 62]], [40, [55, 59, 66]], [45, [55, 59, 64]],
  ];
  const TUNE = [66, 69, 71, 74, 76, 78, 81];   // D major with nothing in it that can clash
  // Where the tune may sing in a bar, in beats. The empty ones are for breathing.
  const PHRASES = [[[0], [1, 2]], [[0, 2], []], [[1], [0, 1.5]], [[0], []], [[0, 1, 2], [0]], [[], [1, 2]]];

  function create(ctx, out) {
    const wet = ctx.createConvolver(), room = ctx.createGain(), dry = ctx.createGain();
    // A soft room: noise that dies away over a few seconds and loses its top first.
    const len = Math.floor(ctx.sampleRate * 3.2), impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        low += (Math.random() * 2 - 1 - low) * (.5 - .42 * t);
        d[i] = low * (1 - t) ** 3.2;
      }
    }
    wet.buffer = impulse;
    room.gain.value = .5; dry.gain.value = .8;
    wet.connect(room).connect(out); dry.connect(out);

    // One struck note. Each partial is [multiple, loudness, seconds it rings].
    function strike(at, midi, loud, partials, { soft = 1600, attack = .008, pan = 0 } = {}) {
      const f = hz(midi), body = ctx.createBiquadFilter(), side = ctx.createStereoPanner();
      body.type = 'lowpass'; body.frequency.value = soft + f; body.Q.value = .3;
      side.pan.value = pan;
      body.connect(side); side.connect(dry); side.connect(wet);
      partials.forEach(([times, level, ring], i) => {
        if (f * times > 9000) return;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f * times; o.detune.value = near(0, 3);
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(loud * level, at + attack);
        g.gain.setTargetAtTime(0, at + attack, ring / 4);
        o.connect(g).connect(body);
        o.start(at); o.stop(at + ring * 1.6);
        if (!i) o.onended = () => { body.disconnect(); side.disconnect(); };
      });
    }
    const FELT = [[1, 1, 4.2], [2, .28, 2.4], [3, .1, 1.5], [4.01, .035, .9]];
    const COMB = [[1, 1, 2.6], [3.01, .16, .8], [6.27, .05, .3]];

    // The tune wanders by step from where it was, and comes home at the phrase's end.
    let at = 2;
    const wander = (chord, home) => {
      const step = pick([-2, -1, -1, 0, 1, 1, 2]);
      at = Math.max(0, Math.min(TUNE.length - 1, at + step));
      if (home) {
        const tones = chord.map(n => n % 12), fits = TUNE.map((n, i) => i).filter(i => tones.includes(TUNE[i] % 12));
        at = fits.sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? at;
      }
      return TUNE[at];
    };
    let phrase = PHRASES[0];
    const SCORES = {
      piano: { bar: 3.6, play(t, n) {
        const [bass, chord] = BARS[n % 8], beat = 1.2;
        if (n % 2 === 0) phrase = pick(PHRASES);
        strike(near(t, .012), bass, near(.15, .02), FELT, { soft: 500, pan: -.15 });
        chord.forEach((note, i) => strike(t + beat * (i ? 1 + (i - 1) * .5 : .5) + Math.random() * .03, note, near(.062, .012), FELT, { soft: 700, pan: -.05 + i * .08 }));
        phrase[n % 2].forEach((b, i, all) => strike(t + b * beat + Math.random() * .025, wander(chord, b === 0 || i === all.length - 1), near(.12, .025), FELT, { soft: 1100, pan: .15 }));
      } },
      'music box': { bar: 4, play(t, n) {
        const chord = BARS[n % 8][1], up = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 24], beat = .5;
        [0, 1, 2, 3, 2, 1].forEach((k, i) => { if (Math.random() < (i ? .72 : 1)) strike(t + i * beat + near(.02, .015), up[k], near(.1, .02), COMB, { soft: 3000, attack: .002, pan: (k - 1.5) * .18 }); });
        if (n % 2 === 0) strike(t + 3 + Math.random() * .03, wander(chord, true) + 12, .085, COMB, { soft: 3000, attack: .002, pan: .3 });
      } },
      // Rain on the window: two soft washes that swell and ease, and a few near drops.
      rain: { bar: 2, start() {
        const secs = 7, noise = ctx.createBuffer(2, ctx.sampleRate * secs, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = noise.getChannelData(ch), fade = Math.floor(ctx.sampleRate * .5);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          for (let i = 0; i < fade; i++) { const k = i / fade, j = d.length - fade + i; d[j] = d[j] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); }
        }
        const nodes = [['lowpass', 520, .17, .07, 1], ['bandpass', 3000, .05, .11, .83]].map(([type, freq, level, speed, rate]) => {
          const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain();
          src.buffer = noise; src.loop = true; src.loopStart = .5; src.loopEnd = secs; src.playbackRate.value = rate;
          f.type = type; f.frequency.value = freq; f.Q.value = .4;
          g.gain.value = level; sway.frequency.value = speed; depth.gain.value = level * .3;
          sway.connect(depth).connect(g.gain);
          src.connect(f).connect(g).connect(out);
          src.start(); sway.start();
          return [src, sway];
        }).flat();
        return () => nodes.forEach(x => x.stop());
      }, play(t) {
        for (let i = 0; i < 34; i++) strike(t + Math.random() * 2, near(100, 12), .004 + Math.random() ** 3 * .03, [[1, 1, near(.07, .04)]], { soft: 3000, attack: .001, pan: near(0, .9) });
      } },
    };
    return SCORES;
  }

  // The player: writes a little ahead of the clock, and fades in and out.
  let kind = 'off', timer = 0, bus = null, halt = null;
  function stop() {
    clearInterval(timer);
    if (bus) {
      const { ctx, gain } = bus, end = halt;
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(0, ctx.currentTime, .25);
      setTimeout(() => { end?.(); gain.disconnect(); }, 1600);
    }
    bus = null; halt = null; kind = 'off';
  }
  function play(next) {
    if (next === kind) return;
    stop();
    const S = root.DayblockSounds, ctx = next !== 'off' && S?.context();
    if (!ctx) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ctx.currentTime, .5);
    gain.connect(S.output());
    const score = create(ctx, gain)[next];
    if (!score) return;
    kind = next; bus = { ctx, gain }; halt = score.start?.() || null;
    let bar = 0, at = ctx.currentTime + .15;
    const ahead = () => {
      // After the computer slept, pick up from now instead of rushing to catch up.
      if (at < ctx.currentTime) at = ctx.currentTime + .1;
      while (at < ctx.currentTime + 2.5) { score.play(at, bar++); at += score.bar; }
    };
    ahead(); timer = setInterval(ahead, 500);
  }
  root.DayblockMusic = { play, stop, playing: () => kind, kinds: ['piano', 'music box', 'rain'], create };
})(typeof window !== 'undefined' ? window : globalThis);
