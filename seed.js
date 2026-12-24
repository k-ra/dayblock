/* Preview only: made-up entries, kept in this page's own storage. */
(() => {
  const KEY = 'spread-planner.v1';
  const VIEW = 'dayblock.preview-view';
  const params = (() => { try { return sessionStorage.getItem(VIEW) || ''; } catch (_) { return ''; } })();
  // Pretend it is midday or evening, so both can be looked at any time.
  const at = { midday: [12, 38], evening: [19, 10] }[params];
  if (at) { const R = Date, n = new R(), t = new R(n); t.setHours(at[0], at[1], 0, 0); const o = t - n;
    window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + o); } static now() { return R.now() + o; } }; }
  try {
    if (localStorage.getItem(KEY)) {
      window.__seedRepeat = true;
      if (params === 'entrance') { const s = JSON.parse(localStorage.getItem(KEY)); s.onboarded = false; localStorage.setItem(KEY, JSON.stringify(s)); localStorage.removeItem('dayblock.welcomed.v1'); }
      if (['hello', 'midday', 'evening'].includes(params)) { const s = JSON.parse(localStorage.getItem(KEY)); s.onboarded = true; localStorage.setItem(KEY, JSON.stringify(s)); }
    }
  } catch (_) { return; }
  const pad = n => String(n).padStart(2, '0'), key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return key(d); };
  const h = Math.min(20, Math.max(9, new Date().getHours()));
  const id = (() => { let n = 0; return () => `s${++n}`; })();
  const block = (start, end, title, color, tasks) => ({ id: id(), start, end, title, color, ...(tasks ? { tasks: tasks.map(([text, done]) => ({ id: id(), text, done })) } : {}) });
  const mood = {}; for (let i = 1; i < 120; i++) mood[day(-i)] = Array.from({ length: 5 }, (_, j) => (i * 7 + j * 3 + (i % 4) * j) % 5 % (i % 9 ? 3 : 5));
  const T = day(0);
  // One made-up weekly event, so the repeating kind can be tried.
  const REPEAT = 'dayblock.preview-repeat';
  const addRepeat = st => {
    for (let i = 0; i < 13; i++) { const k = day(1 + i * 7); const d = (st.days[k] ||= { title: '', blocks: [], todos: [], notes: '', done: '' }); d.blocks.push({ id: `rep${i}`, start: 9, end: 9.5, title: 'studio standup', color: 'peri', series: 'rep' }); }
    localStorage.setItem(REPEAT, '1'); return st;
  };
  mood[T] = [2, 0, -1, -1, -1];
  if (window.__seedRepeat) { try { if (!localStorage.getItem(REPEAT)) localStorage.setItem(KEY, JSON.stringify(addRepeat(JSON.parse(localStorage.getItem(KEY))))); } catch (_) { /* preview only */ } return; }
  const state = {
    settings: { view: 'all', workStart: 9, workEnd: 18, color: 'rose', mode: 'day', paperPreferences: { desktop: 'spread', phone: 'page', margin: false } },
    days: {
      [T]: { title: '', blocks: [block(h - 1, h - .5, 'coffee + sketchbook', 'butter'), block(h, h + 1, 'plan the pottery shelf', 'rose', [['measure the wall', true], ['pick a wood', false], ['draw it', false]]), block(h + 1, h + 2, 'walk to the market', 'seafoam')],
        todos: [{ id: id(), text: 'reply to the framer', done: false, color: 'none', from: day(-1) }, { id: id(), text: 'water the ferns', done: true, color: 'none' }, { id: id(), text: 'find the blue thread', done: false, color: 'butter' }], notes: '', done: 'swept the studio floor' },
      [day(1)]: { title: '', blocks: [block(10, 11.5, 'glaze test', 'peri'), block(15, 16, 'library', 'moss')], todos: [], notes: '', done: '' },
      [day(-1)]: { title: 'studio day', blocks: [block(9, 12, 'throwing bowls', 'clay')], todos: [], notes: 'the wide rim works better', done: 'three bowls' },
    },
    habits: [{ id: 'h1', name: 'water' }, { id: 'h2', name: 'stretch' }], habitLog: { [T]: { h1: true }, [day(-1)]: { h1: true, h2: true } },
    desk: { items: [] }, moodBar: mood,
    gratitude: { [T]: { grateful: ['the window seat being free this morning', 'a long phone call with an old friend that made the whole afternoon feel lighter', 'new pencils'], today: ['one hour with no screen at all', 'cooking something with too much lemon'], good: [], learned: [] } },
    morningPages: { [T]: { pages: ['woke up before the alarm and lay there listening to the street. there was a delivery truck and then nothing.\n\ni keep thinking about the shelf. it wants to be shallower than i drew it, more like a ledge for small things that get moved around. a stone, a spool of thread, the postcard with the lighthouse on it. i like that nothing on it is permanent and that it changes with whoever walks past.\n\ntoday the light came in sideways and landed on the bowl that cracked in the kiln. i had meant to throw it out but it looks better broken, or at least more honest about what it is. maybe that is the first thing that goes on the ledge.\n\ni want to make something with my hands before noon.', ''], startedAt: new Date().toISOString(), lastAt: new Date().toISOString() } },
    trackers: {
      ideas: [{ id: id(), title: 'a lamp that dims with the tide', detail: 'paper shade, slow motor', notes: 'try rice paper first.\ntide table is public.', status: 'exploring', date: T }, { id: id(), title: 'stamp set of kitchen tools', detail: '', notes: '', status: 'captured', date: T }],
      reading: [{ id: id(), title: 'The Sample Atlas', author: 'A. Writer', status: 'reading', date: '', notes: 'lovely first chapter' }],
      recipes: [{ id: id(), title: 'lemon beans', group: 'dinner', ingredients: [{ id: id(), text: 'white beans', done: false }, { id: id(), text: 'two lemons', done: false }], method: ['warm the oil', 'add beans and zest'], notes: '' }],
    },
    stickers: [{ id: id(), art: 'boba', place: `day:${T}`, x: .84, y: .8, r: -6 }],
    onboarded: false, user: { name: '' }, ai: { enabled: false, chosen: true }, quickNotes: [], quickDraft: '',
  };
  localStorage.setItem(KEY, JSON.stringify(addRepeat(state)));
  localStorage.setItem('dayblock.stay-local.v1', '1');
})();
