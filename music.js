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
      // Rain, drop by drop: thousands of tiny taps instead of hiss, which is what makes
      // it sound like water and not like static. Two layers of different lengths, so the
      // pattern doesn't come round, and now and then a drop lands close by.
      rain: { bar: 2, start() {
        const rate = ctx.sampleRate, shower = (secs, perSecond) => {
          const size = Math.floor(rate * secs), buf = ctx.createBuffer(2, size, rate);
          for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            for (let n = perSecond * secs; n > 0; n--) {
              const f = 800 * 9 ** Math.random(), ring = (.0007 + Math.random() * .0026) * rate;
              // Most are faint, a few stand out; the higher the softer. Each is a tap that
              // rings and dies, worked out from its last two samples to keep this quick.
              const loud = (.09 + Math.random() ** 7 * .8) * (800 / f) ** .45, turn = 2 * Math.PI * f / rate, fade = Math.exp(-1 / ring);
              const a = 2 * fade * Math.cos(turn), b = fade * fade;
              let at = Math.floor(Math.random() * size), y1 = 0, y = loud * fade * Math.sin(turn);
              for (let k = ring * 6; k > 0; k--) {
                d[at] += y;
                const next = a * y - b * y1;
                y1 = y; y = next;
                if (++at === size) at = 0;
              }
            }
          }
          return buf;
        };
        const soft = ctx.createBiquadFilter(), clear = ctx.createBiquadFilter();
        soft.type = 'lowpass'; soft.frequency.value = 6500; soft.Q.value = .3;
        clear.type = 'highpass'; clear.frequency.value = 450; clear.Q.value = .3;
        soft.connect(clear).connect(out);
        const nodes = [[9.1, 2200, .085], [6.7, 500, .13]].map(([secs, perSecond, level]) => {
          const src = ctx.createBufferSource(), g = ctx.createGain();
          src.buffer = shower(secs, perSecond); src.loop = true;
          g.gain.value = level; src.connect(g).connect(soft); src.start();
          return src;
        });
        return () => nodes.forEach(x => x.stop());
      }, play(t) {
        for (let i = 0; i < 3; i++) if (Math.random() < .55) {
          // A drop into water: a small round note that slides up as the bubble closes.
          const at = t + Math.random() * 2, o = ctx.createOscillator(), g = ctx.createGain(), side = ctx.createStereoPanner(), f = 520 + Math.random() * 700;
          o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * 1.5, at + .07);
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.012 + Math.random() * .022, at + .003); g.gain.setTargetAtTime(0, at + .003, .018);
          side.pan.value = near(0, .8);
          o.connect(g).connect(side); side.connect(dry); side.connect(wet);
          o.start(at); o.stop(at + .16); o.onended = () => side.disconnect();
        }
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
