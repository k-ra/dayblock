/* Dayblock — a planner shown as a desk of notebooks.
   Local-first notebooks with optional Google account sync; no build step. */
(() => {
'use strict';

const STORAGE_KEY = 'spread-planner.v1';
const SNAPSHOT_KEY = 'dayblock.before-redesign.v1';
const AI_KEY = 'dayblock.ai-key.v1';           // Legacy device key, migrated to the account once; never used for sorting here.
let account = null;
const DAY_START = 8;      // 8 am
const DAY_END = 24;       // midnight
const SNAP = 0.25;        // 15 minutes

const PENS = ['butter', 'rose', 'seafoam', 'peri', 'bone', 'clay', 'slate', 'moss'];
const PEN_NAMES = { butter: 'butter', rose: 'dust rose', seafoam: 'seafoam', peri: 'periwinkle', bone: 'bone', clay: 'clay', slate: 'slate', moss: 'moss', none: 'no highlight' };
const MOODS = [['great', '#f5d65e'], ['good', '#b7e2cf'], ['okay', '#eee9dc'], ['low', '#a9bcd9'], ['rough', '#d8bfc0']];
const PARTS = ['morning', 'midday', 'afternoon', 'evening', 'night'];
const BOOKS = {
  planner: { name: 'planner', cover: 'var(--cover-planner)', pen: 'peri', w: 230 },
  ideas: { name: 'ideas', cover: 'var(--cover-ideas)', pen: 'rose', w: 196 },
  reading: { name: 'book log', cover: 'var(--cover-reading)', pen: 'butter', w: 210 },
  morning: { name: 'morning pages', cover: 'var(--cover-morning)', pen: 'seafoam', w: 220 },
  gratitude: { name: 'gratitude', cover: 'var(--cover-gratitude)', pen: 'moss', w: 190 },
  recipes: { name: 'recipes', cover: 'var(--cover-recipes)', pen: 'clay', w: 200 },
  daybook: { name: 'day book', cover: 'var(--cover-binder)', pen: 'bone', w: 180 },
  catchall: { name: 'sticky file', cover: '#b9b6ae', pen: 'bone' },
};
const PILE = ['daybook', 'recipes', 'gratitude', 'morning', 'reading', 'ideas', 'planner'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const Q = window.DayblockQuickNotes;

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const snap = t => Math.round(t / SNAP) * SNAP;
// A click lands in the quarter hour under the pointer, not the nearest line.
const floorSnap = t => Math.floor(t / SNAP + 1e-6) * SNAP;
const ceilSnap = t => Math.ceil(t / SNAP - 1e-6) * SNAP;
const pad = n => String(n).padStart(2, '0');

// 12-hour clock: 8 … 12, 1 … 12. 24 is midnight.
const h12 = t => ((Math.floor(t) + 11) % 12) + 1;
const mins = t => Math.round((t - Math.floor(t)) * 60);
const ampm = t => (t % 24) < 12 ? 'am' : 'pm';
const fmtTime = t => `${h12(t)}:${pad(mins(t))}`;                                        // 12:30
const fmtHourBare = t => `${h12(t)}${mins(t) ? ':' + pad(mins(t)) : ''}`;              // 12:30
const fmtHour = t => `${fmtHourBare(t)} ${ampm(t)}`;                                     // 12:30 pm
const fmtRange = (a, b) => `${ampm(a) === ampm(b) ? fmtHourBare(a) : fmtHour(a)} – ${fmtHour(b)}`;
const fmtClock = date => `${h12(date.getHours())}:${pad(date.getMinutes())} ${date.getHours() < 12 ? 'AM' : 'PM'}`;

const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const todayKey = () => keyOf(new Date());
const nowHours = () => { const n = new Date(); return n.getHours() + n.getMinutes() / 60; };
// Days to step back from a date's weekday to reach the chosen first day.
const weekShift = () => ({ sun: 0, sat: 1 })[state.settings.weekStart] ?? 6;
const weekStart = k => addDays(k, -((fromKey(k).getDay() + weekShift()) % 7));
const weekOf = key => { const first = weekStart(key); return Array.from({ length: 7 }, (_, i) => addDays(first, i)); };
const monthStart = k => k.slice(0, 7) + '-01';
const mon3 = d => MONTHS[d.getMonth()].slice(0, 3);
const shortDate = k => { const d = fromKey(k); return `${mon3(d)} ${d.getDate()}`; };
const upperDate = k => shortDate(k).toUpperCase();
const dayLabel = k => { const d = fromKey(k); return `${DOW[d.getDay()]} ${d.getDate()}`; };  // TUE 22
const monthYear = k => { const d = fromKey(k); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`.toUpperCase(); };
// The month is only worth saying once you have turned away from this one.
const otherMonth = k => k.slice(0, 7) === todayKey().slice(0, 7) ? '' : k.slice(0, 4) === todayKey().slice(0, 4) ? MONTHS[fromKey(k).getMonth()].toUpperCase() : monthYear(k);
const isoWeek = k => {
  const d = fromKey(k); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - jan4) / 864e5 - 3 + (jan4.getDay() + 6) % 7) / 7);
};
const isWeek = () => state.settings.mode === 'week';
const isMonth = () => state.settings.mode === 'month';
const words = text => (text.trim().match(/\S+/g) || []).length;
// Small paper sounds for turning, ticking, peeling and sticking. Off in settings.
const sfx = name => { if (state?.settings?.sounds !== false) window.DayblockSounds?.play(name); };
const penOf = color => ({ yellow: 'butter', peach: 'clay', pink: 'rose', lilac: 'peri', blue: 'peri', sky: 'slate', mint: 'seafoam', green: 'moss', grey: 'bone' }[color] || color);

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c);
  return n;
}
const label = (text, extra = {}) => el('h3', { class: 'label', ...extra }, text);
function button(text, onclick, attrs = {}) { return el('button', { type: 'button', ...attrs, onclick }, text); }
function choice(options, current, onPick, attrs = {}) {
  const nav = el('div', { class: 'choice', role: 'group', ...attrs });
  for (const [value, text] of options) nav.append(button(text, () => onPick(value), { 'aria-pressed': String(value === current) }));
  return nav;
}

// Small line icons, drawn on a 20px square. Each one always carries its word as a label.
const petals = Array.from({ length: 5 }, (_, i) => { const t = (i * 72 - 90) * Math.PI / 180; return `<circle cx="${(10 + 3.1 * Math.cos(t)).toFixed(2)}" cy="${(6.7 + 3.1 * Math.sin(t)).toFixed(2)}" r="1.85"/>`; }).join('');
const BOX = '<path d="M3.5 4.5h13v3.2h-13zM4.6 7.7v7.8h10.8V7.7"/>';
const ICONS = {
  add: '<path d="M10 4.5v11M4.5 10h11"/>',
  archive: `${BOX}<path d="M8.2 10.7h3.6"/>`,
  restore: `${BOX}<path d="M10 13.5v-3.7M8.2 11.5 10 9.7l1.8 1.8"/>`,
  calendar: '<path d="M4 5.7h12v10.3H4zM4 9h12M7.3 3.7v3.2M12.7 3.7v3.2"/>',
  check: '<path d="M4.6 10.6l3.6 3.6 7.2-8"/>',
  trash: '<path d="M4.3 6h11.4M8 6V4.3h4V6M5.8 6l.7 10h7l.7-10M8.7 8.8l.2 4.7M11.3 8.8l-.2 4.7"/>',
  close: '<path d="M5.8 5.8l8.4 8.4M14.2 5.8l-8.4 8.4"/>',
  // The tools on the bottom bar: a sticker with its corner peeling, two sliders.
  sticker: '<path d="M16.3 9.8A6.3 6.3 0 1 0 9.8 16.3c.5 0 .9-.2 1.2-.5l4.8-4.8c.3-.3.5-.7.5-1.2ZM10.5 16.1c-.4-3.6 1.9-5.9 5.6-5.6M7.7 7.9v.5M11.5 7.9v.5"/>',
  // A speaker: two waves while something can be heard, a small cross when all is quiet.
  sound: '<path d="M3.6 8v4h2.700l3.700 3V5L6.300 8zM12.700 7.700a3.300 3.300 0 0 1 0 4.600M14.900 5.600a6.300 6.300 0 0 1 0 8.800"/>',
  quiet: '<path d="M3.600 8v4h2.700l3.700 3V5L6.300 8zM13 8.200l3.600 3.600M16.600 8.200 13 11.800"/>',
  sliders: '<path d="M3.8 6.6h5.9M13.7 6.6h2.5M3.8 13.4h2.5M10.3 13.4h5.9"/><circle cx="11.7" cy="6.6" r="2"/><circle cx="8.3" cy="13.4" r="2"/>',
  sun: '<circle cx="10" cy="10" r="3.4"/><path d="M10 2.8v1.7M10 15.5v1.7M2.8 10h1.7M15.5 10h1.7M4.9 4.9l1.2 1.2M13.9 13.9l1.2 1.2M4.9 15.1l1.2-1.2M13.9 6.1l1.2-1.2"/>',
  moon: '<path d="M15.8 11.9A6.3 6.3 0 0 1 8.1 4.2a6.3 6.3 0 1 0 7.7 7.7Z"/>',
  // An idea grows: a seed, a sprout, a plant, a flower.
  captured: '<path d="M10 5.5c2.8 2.5 4 4.5 4 6.5a4 4 0 0 1-8 0c0-2 1.2-4 4-6.5Z"/>',
  exploring: '<path d="M10 17v-6.5M10 11.3C10 8.2 7.7 6.3 4.2 6.3c0 3.3 2.3 5.2 5.8 5ZM10 9.3c.1-3 2.2-4.9 5.7-5 .1 3.3-2.1 5.2-5.7 5Z"/>',
  making: '<path d="M10 17.5V6.5M10 15.3c-3.2.1-5.2-1.5-5.3-4.3 3.1-.1 5.2 1.5 5.3 4.3ZM10 13.3c3.2.1 5.2-1.5 5.3-4.3-3.1-.1-5.2 1.5-5.3 4.3ZM10 8.2c-2.3 0-3.8-1.3-3.9-3.5C8.4 4.7 9.9 6 10 8.2ZM10 6.5c2.2 0 3.6-1.2 3.7-3.3-2.2 0-3.6 1.2-3.7 3.3Z"/>',
  done: `${petals}<circle cx="10" cy="6.7" r="1.2"/><path d="M10 11.7v5.8M10 16c2.6.1 4.2-1 4.5-3.1-2.5-.1-4.2 1-4.5 3.1Z"/>`,
};
function icon(name) {
  const box = el('span', { class: 'icon', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 20 20">${ICONS[name]}</svg>`;
  return box;
}
const iconButton = (name, text, onclick, attrs = {}) => button(icon(name), onclick, { class: 'icon-btn', 'aria-label': text, title: text, ...attrs });

/* ---------- state ---------- */
function defaultState() {
  return {
    settings: { view: 'all', workStart: 9, workEnd: 18, color: 'butter', mode: 'day' },
    days: {}, habits: [], habitLog: {}, desk: { items: [] },
  };
}
function migrate(s) {
  const st = s.settings ||= {};
  st.view ||= 'all'; st.workStart ??= 9; st.workEnd ??= 18; st.color ||= 'butter';
  if (!['day', 'week', 'month'].includes(st.mode)) st.mode = 'day';
  st.highlighters ||= 'chalk'; st.desk ||= 'paper grey'; st.ruling ||= 'lines'; st.weekStart ||= 'mon';
  // The day book is preset: every page, every day.
  st.dayBook = { morning: true, schedule: true, mood: true };
  const prefs = st.paperPreferences ||= {};
  if (!['page', 'spread'].includes(prefs.desktop)) prefs.desktop = 'spread';
  if (!['page', 'spread'].includes(prefs.phone)) prefs.phone = 'page';
  prefs.margin ??= true;
  s.days ||= {}; s.habits ||= []; s.habitLog ||= {};
  s.desk ||= { items: [] }; s.desk.items ||= [];
  s.months ||= {}; s.weeks ||= {};
  s.trackers ||= {}; s.trackers.ideas ||= []; s.trackers.reading ||= []; s.trackers.recipes ||= [];
  s.shopping ||= []; s.gratitude ||= {}; s.moodBar ||= {}; s.morningPages ||= {}; s.stickers ||= [];
  s.todoTombstones ||= {};
  s.quickNotes ||= []; s.quickDraft ??= '';
  // The shared catchall became the sticky file: its notes move there, unsorted.
  s.catchall ||= { draft: '', items: [] };
  s.catchall.items ||= [];
  for (const item of s.catchall.items) {
    if (s.quickNotes.some(n => n.id === item.id)) continue;
    s.quickNotes.push({ id: item.id, original: item.text || '', dest: 'catchall', section: 'unsorted', date: '', time: null,
      stored: item.text || '', note: 'from the catchall', at: item.createdAt || new Date().toISOString(), done: !!item.done, ref: null });
  }
  s.catchall.items = [];
  // Stickies once left loose beside the book join the sticky file too. The originals stay in the desk.
  for (const item of s.desk.items) {
    if (item.type !== 'sticky' || !item.text || item.filed) continue;
    item.filed = true;
    if (!s.quickNotes.some(n => n.id === item.id)) s.quickNotes.push({ id: item.id, original: item.text, dest: 'catchall', section: 'unsorted', date: '', time: null,
      stored: item.text, note: 'from beside the book', at: new Date().toISOString(), done: false, ref: null });
  }
  if (s.catchall.draft && !s.quickDraft) s.quickDraft = s.catchall.draft;
  s.catchall.draft = '';
  s.user ||= { name: '' };
  s.shelf ||= {};
  for (const key of PILE) s.shelf[key] ??= true;
  s.ai ||= {};
  // AI sorting is on unless someone switched it off themselves (free sorts cover it).
  if (!s.ai.chosen) s.ai.enabled = true;
  s.onboarded ??= false;
  s.favoriteColor ||= '';
  s.googleCalendar ||= { events: [], updatedAt: null };
  return window.DayblockCloudData.pruneDeletedTodos(window.DayblockCloudData.repairImportedTodoCopies(s));
}
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const s = JSON.parse(raw);
    if (s && s.settings && s.days) {
      // Keep one untouched copy of the notebooks from before the redesign.
      if (!s.quickNotes && !localStorage.getItem(SNAPSHOT_KEY)) {
        try { localStorage.setItem(SNAPSHOT_KEY, raw); } catch (_) { /* storage full: the live copy is still intact */ }
      }
      return migrate(s);
    }
  } catch (_) { /* fall through */ }
  return migrate(defaultState());
}
function save() {
  if (account) account.save(state);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function dayData(k) {
  const d = (state.days[k] ||= { title: '', blocks: [], todos: [], notes: '', done: '' });
  // older versions kept notes as positioned scraps; fold them into plain text
  if (Array.isArray(d.notes)) d.notes = d.notes.map(n => n.text).filter(Boolean).join('\n');
  d.done ??= '';
  return d;
}
const gratitudeDay = k => { const g = (state.gratitude[k] ||= {}); for (const f of ['grateful', 'today', 'good', 'learned']) g[f] ||= []; return g; };
const moodDay = k => state.moodBar[k] || [-1, -1, -1, -1, -1];
const morningDay = k => (state.morningPages[k] ||= { pages: ['', ''] });

let state = load();
let calendarClient = null;
let accountStatus = { phase: 'starting', user: null, available: false };
// Sign-in loads from Google after the page does. Until it has, it is on its way or
// out of reach, which is not the same as never having been set up (a preview).
const signInWord = () => ({ starting: 'one moment…', unreachable: 'google didn’t load · try again' })[accountStatus.phase] || 'sign-in is on the live site';
let calendarStatus = { phase: 'unconfigured', message: 'Your primary calendar · read-only' };

/* ---------- where we are ---------- */
let surface = 'shelf';        // shelf | planner | ideas | reading | journal | gratitude | recipes | morning | daybook | settings
let cursor = todayKey();      // planner: left page of the current spread
let bookDay = todayKey();     // gratitude, morning pages, day book
let lastToday = todayKey();
let journalId = null;
let showArchived = false;
let detail = false;           // single page: an entry instead of its index
let yearView = false;         // phone gratitude
let moodBrush = 0;
let unfoldNext = false;       // the planner unfolds when opened from the shelf
const selection = { ideas: null, recipes: null };
const fresh = new Set();      // ids of just-drawn blocks; they vanish if left untitled
const phone = matchMedia('(max-width: 700px)');
// The window decides: two facing pages wherever both have room to write, one where they don't.
const narrow = matchMedia('(max-width: 900px)');
const onePage = () => phone.matches || narrow.matches;
let bookFrame = null;
const gridLayouts = new WeakMap();
const calendarEvents = key => window.DayblockCalendar.eventsOnDate(state.googleCalendar.events, key);
const calendarWindow = () => window.DayblockCalendar.windowFor(cursor);
const refreshCalendar = () => calendarClient?.refresh(calendarWindow());
// Older versions saved a raw key here. Migrate it once after sign-in, then erase it.
function storedAiKey() {
  try {
    const saved = JSON.parse(localStorage.getItem(AI_KEY) || 'null');
    if (saved?.key) return saved;
    // Earlier versions kept a Claude key on its own.
    const older = localStorage.getItem('dayblock.claude-key.v1');
    if (older) return { provider: 'anthropic', key: older, account: null };
  } catch (_) { /* no key */ }
  return null;
}
let connectedAi = null; // Provider only; the raw key stays in the locked Firestore document.
function aiKey() {
  return connectedAi?.account === accountStatus.user?.uid ? connectedAi : null;
}
function clearLegacyAiKey() {
  try { localStorage.removeItem(AI_KEY); localStorage.removeItem('dayblock.claude-key.v1'); } catch (_) { /* private browsing */ }
}
const aiName = provider => Q.PROVIDERS[provider] || 'ai';
// Free sorts left for the signed-in person (null until known).
let freeLeft = null;
// With AI on, every note is sorted on the server, then by keywords if unavailable.
const canSort = () => state.ai.enabled;
async function refreshFreeSorts() {
  if (!account?.free.available()) { freeLeft = null; return; }
  try { const { used, free } = await account.free.usage(); freeLeft = Math.max(0, free - used); } catch (_) { /* unknown until the next sort */ }
  if (settingsOpen) renderSettings();
}

// Unchecked todos from earlier days roll forward to today, keeping their origin.
function carryOver() {
  const today = todayKey();
  const target = dayData(today);
  let moved = false;
  for (const k of Object.keys(state.days).sort()) {
    if (k >= today) continue;
    const d = state.days[k];
    const carry = d.todos.filter(t => !t.done);
    if (!carry.length) continue;
    for (const t of carry) {
      if (state.todoTombstones?.[t.id] || target.todos.some(item => item.id === t.id)) continue;
      t.from ||= k; target.todos.push(t);
    }
    d.todos = d.todos.filter(t => t.done);
    moved = true;
  }
  if (moved) save();
}

/* ---------- time layout (work / off / all hours) ---------- */
const PPH = { day: 40, week: 19, phone: 44 };   // a day's hour is two lines of the page
// Lines the fullest day's todos take under the week's hours. Three are always kept
// free, so the hours only draw closer together in a week that needs more.
function weekTodoRows(key) {
  const chars = Math.max(12, Math.floor((((bookFrame?.width || 1140) - 125) / 8 - 32) / 5.8));
  const rows = weekOf(key).map(k => {
    const todos = dayData(k).todos, shown = todos.length > 5 ? todos.slice(0, 4) : todos;
    return shown.reduce((n, t) => n + Math.max(1, Math.ceil(t.text.length / chars)), todos.length > 5 ? 1 : 0);
  });
  return clamp(Math.max(...rows), 3, 7);
}
function layout(key = cursor, kind = 'day') {
  const H = bookFrame?.height || Math.max(320, innerHeight - 140);
  const paperHeight = kind === 'week' ? H : 16 * PPH[kind] + 150;
  const L = window.DayblockLayout.timeline({ ...state.settings, hidePast: !!state.settings.hidePastHours,
    today: key === todayKey(), now: nowHours(), weekly: kind === 'week', paperHeight, maxPph: PPH[kind], todoRows: kind === 'week' ? weekTodoRows(key) : 0 });
  L.kind = kind;
  return L;
}
const { timeToY, yToTime } = window.DayblockLayout;
const hiddenIn = (b, L) => L.items.some(it => it.type !== 'seg' && b.start >= it.from && b.end <= it.to);

function positionBlock(node, start, end, L) {
  const top = timeToY(Math.max(start, L.start), L);
  const h = Math.max(timeToY(end, L) - top - 2, 2);
  // Short events keep a readable one-line height. The grid shows their time.
  const shown = node.classList.contains('ghost') ? h : Math.max(h, 18);
  node.style.top = `${top + 1}px`;
  node.style.height = `${shown}px`;
  node.classList.toggle('compact', h < 34);
  node.classList.toggle('tiny', h < 20);
  node.classList.toggle('roomy', h >= 56);
  node.classList.toggle('very-roomy', h >= 82);
}

// Overlapping blocks share the width, Google-Calendar style.
function lanes(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const res = {};
  let cluster = [], clusterEnd = -1;
  const flush = () => {
    const ends = [];
    for (const b of cluster) {
      let i = ends.findIndex(e => e <= b.start);
      if (i < 0) { i = ends.length; ends.push(0); }
      ends[i] = b.end;
      res[b.id] = { lane: i };
    }
    for (const b of cluster) res[b.id].count = ends.length;
    cluster = [];
  };
  for (const b of sorted) {
    if (cluster.length && b.start >= clusterEnd) flush();
    cluster.push(b);
    clusterEnd = cluster.length === 1 ? b.end : Math.max(clusterEnd, b.end);
  }
  flush();
  return res;
}

/* ---------- pointer tracking (drag vs click) ---------- */
function trackPointer(e, capEl, { move, end, click, cancel }) {
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  try { capEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  const onMove = ev => {
    if (ev.pointerId !== e.pointerId) return;
    if (!moved) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      document.body.classList.add('dragging');
      getSelection()?.removeAllRanges();
    }
    move(ev);
  };
  const onUp = ev => {
    if (ev.pointerId !== e.pointerId) return;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    try { capEl.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    document.body.classList.remove('dragging');
    if (ev.type === 'pointercancel') { cancel?.(); return; }
    if (moved) end(ev); else click?.(ev);
  };
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
}

/* ---------- editable text ---------- */
function bindEditable(node, commit, { multiline = false, onEnter, onEmptyBackspace, onBlur } = {}) {
  node.contentEditable = 'plaintext-only';
  if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
  const text = () => node.innerText.replace(/\n$/, '');
  node.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); node.blur(); }
    else if (e.key === 'Enter' && !e.shiftKey && (onEnter || !multiline)) {
      e.preventDefault();
      if (onEnter) onEnter(); else node.blur();
    }
    else if (e.key === 'Backspace' && onEmptyBackspace && text() === '') {
      e.preventDefault(); onEmptyBackspace();
    }
  });
  node.addEventListener('input', () => commit(text()));
  node.addEventListener('blur', () => { commit(text()); onBlur?.(); });
}
function editable(tag, cls, value, placeholder, commit, opts = {}) {
  const node = el(tag, { class: cls, 'data-placeholder': placeholder, role: 'textbox', 'aria-label': opts.label || placeholder || 'text', 'aria-multiline': String(!!opts.multiline) });
  if (opts.hint) node.classList.add('hint');   // says what it is for only when you reach for it
  node.textContent = value || '';
  bindEditable(node, commit, opts);
  return node;
}
function focusEditable(node, ev) {
  if (!node) return;
  node.focus();
  const sel = getSelection();
  let range = null;
  if (ev && document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(ev.clientX, ev.clientY);
    if (p && node.contains(p.offsetNode)) {
      range = document.createRange(); range.setStart(p.offsetNode, p.offset); range.collapse(true);
    }
  } else if (ev && document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(ev.clientX, ev.clientY);
    if (r && node.contains(r.startContainer)) range = r;
  }
  if (!range) { range = document.createRange(); range.selectNodeContents(node); range.collapse(false); }
  sel.removeAllRanges(); sel.addRange(range);
}
// A list of numbered ruled lines (gratitude, method). Enter moves down a line.
function numberedLines(list, count, commitAll, { placeholder = '' } = {}) {
  const wrap = el('div', { class: 'numbered-lines' });
  const row = i => {
    const line = editable('span', 'line', list[i] || '', i === 0 ? placeholder : '', v => { while (list.length < i) list.push(''); list[i] = v; commitAll(); }, {
      label: `line ${i + 1}`,
      onEnter() {
        const next = wrap.querySelectorAll('.line')[i + 1];
        if (next) { focusEditable(next); return; }
        while (list.length <= i) list.push('');
        list.push(''); commitAll();
        const added = row(i + 1);
        wrap.append(added); focusEditable(added.querySelector('.line'));
      },
    });
    return el('div', { class: 'numbered' }, el('span', { class: 'n' }, String(i + 1)), line);
  };
  for (let i = 0; i < Math.max(count, list.length); i++) wrap.append(row(i));
  return wrap;
}

/* ---------- the highlighter palette, beside what it colours ---------- */
const popover = $('#popover');
let closePopover = () => {};
function openPalette(anchor, current, onPick, { withNone = false } = {}) {
  closePopover();
  popover.replaceChildren();
  popover.classList.toggle('four', !withNone);   // three by three with "no highlight", else two rows of four
  for (const c of withNone ? [...PENS, 'none'] : PENS) {
    const b = el('button', { type: 'button', class: `sw hl-${c}${penOf(current) === c ? ' on' : ''}`, title: PEN_NAMES[c], 'aria-label': PEN_NAMES[c] });
    // Keep focus in the block title while choosing its colour.
    b.addEventListener('pointerdown', e => e.preventDefault());
    b.addEventListener('mousedown', e => e.preventDefault());
    b.onclick = () => { closePopover(); onPick(c); };
    popover.append(b);
  }
  popover.classList.add('open');
  const r = anchor.getBoundingClientRect();
  const pw = popover.offsetWidth, ph = popover.offsetHeight;
  // Off to the side, past the ×, so it never covers the writing. With no room
  // there (a phone), it hangs below instead.
  const past = r.right + (anchor.classList.contains('swatch-btn') ? 26 : 10), beside = past + pw <= innerWidth - 8;
  popover.style.left = `${beside ? past : clamp(r.right - pw, 8, innerWidth - pw - 8)}px`;
  popover.style.top = `${clamp(beside ? r.top + r.height / 2 - ph / 2 : r.bottom + 10, 8, innerHeight - ph - 8)}px`;
  const onDoc = ev => { if (!popover.contains(ev.target)) closePopover(); };
  const onKey = ev => { if (ev.key === 'Escape') closePopover(); };
  closePopover = () => {
    popover.classList.remove('open');
    document.removeEventListener('pointerdown', onDoc, true);
    document.removeEventListener('keydown', onKey, true);
    closePopover = () => {};
  };
  setTimeout(() => { document.addEventListener('pointerdown', onDoc, true); document.addEventListener('keydown', onKey, true); });
}
function swatchButton(current, onPick, opts) {
  const b = el('button', { type: 'button', class: `swatch-btn hl-${penOf(current || 'none')}`, title: 'highlighter', 'aria-label': 'Change highlighter' });
  b.addEventListener('pointerdown', e => e.stopPropagation());
  b.onclick = e => { e.stopPropagation(); openPalette(b, current, onPick, opts); };
  return b;
}
function delButton(onDel, what = 'remove') {
  const b = el('button', { type: 'button', class: 'del', title: what, 'aria-label': what }, '×');
  b.addEventListener('pointerdown', e => e.stopPropagation());
  b.onclick = e => { e.stopPropagation(); onDel(); };
  return b;
}

/* ---------- the one page head ---------- */
function head({ num, numClass = '', stack = [], focus = null, actions = [], ghost = false }) {
  const h = el('header', { class: `head${ghost ? ' ghost' : ''}` });
  h.append(typeof num === 'string' ? el('h1', { class: `num ${numClass}` }, num) : num);
  if (stack.length) h.append(el('div', { class: 'stack' }, stack.map(s => el('span', {}, s))));
  if (focus) h.append(focus);
  if (actions.length) h.append(el('div', { class: 'actions' }, actions));
  return h;
}
const archiveToggle = () => iconButton('archive', showArchived ? 'back to current' : 'archived', () => { showArchived = !showArchived; detail = false; render(); }, { 'aria-pressed': String(showArchived) });
const archiveButton = (item, onclick) => iconButton(item.archived ? 'restore' : 'archive', item.archived ? 'restore' : 'archive', onclick);
// An index says how much is in it, and only names itself when it holds the archive.
const indexStack = count => showArchived ? ['ARCHIVED', count] : [count];

/* ================= planner ================= */
const scene = $('#scene'), book = $('#book'), bar = $('#bar');

function setMode(mode, key = cursor) {
  surface = 'planner';
  cursor = key;
  state.settings.mode = mode;
  save(); render(); refreshCalendar();
}
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function navigate(direction) {
  if (surface === 'daybook') { flipDayBook(direction); return; }
  if (surface === 'morning') {
    if (!flowing?.turn(direction)) toast(direction < 0 ? 'the first morning' : 'that’s today');
    renderBar();
    return;
  }
  sfx('page');
  if (surface !== 'planner') { bookDay = addDays(bookDay, direction); render(); return; }
  if (isMonth()) {
    const d = fromKey(cursor);
    cursor = keyOf(new Date(d.getFullYear(), d.getMonth() + direction, 1));
  } else cursor = addDays(cursor, direction * (isWeek() ? 7 : onePage() ? 1 : 2));
  render(); refreshCalendar();
}
function goToday() {
  if (surface === 'planner') { cursor = todayKey(); refreshCalendar(); } else bookDay = todayKey();
  if (surface === 'morning') leafAt.delete('morning-book');
  render();
}
document.addEventListener('keydown', e => {
  if (e.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
  if (['ideas', 'journal'].includes(surface) && flowing) {
    if (e.key === 'ArrowLeft') flowing.turn(-1);
    if (e.key === 'ArrowRight') flowing.turn(1);
    return;
  }
  if (!['planner', 'gratitude', 'morning', 'daybook'].includes(surface)) return;
  if (e.key === 'ArrowLeft') navigate(-1);
  if (e.key === 'ArrowRight') navigate(1);
});
/* ---------- a day page ---------- */
// The day's one date: a large numeral with the weekday and month beside it.
function bigDate(key) {
  const date = fromKey(key);
  return el('div', { class: 'big-date' }, el('h1', { class: `num${key === todayKey() ? ' today' : ''}` }, String(date.getDate())),
    el('div', { class: 'stack' }, el('span', {}, WEEKDAYS[date.getDay()]), el('span', {}, otherMonth(key))));
}
// Where each day's schedule was scrolled to, so redraws don't jump.
const dayScroll = new Map();
function renderDayPage(key, { mini = false } = {}) {
  const d = dayData(key);
  const page = el('section', { class: 'page day-page', 'data-key': key, 'data-place': `day:${key}` });
  const timeline = el('div', { class: 'timeline' });
  const kind = phone.matches ? 'phone' : 'day';
  renderTimeline(timeline, key, kind);
  if (!phone.matches) {
    timeline.classList.add('scrolls');
    timeline.addEventListener('scroll', () => dayScroll.set(key, timeline.scrollTop), { passive: true });
    // Open near now on today, else at the first event (or 9 am).
    // Runs right after this render places the page, before anything is drawn.
    queueMicrotask(() => {
      if (!timeline.isConnected) return;
      const L = layout(key, kind);
      // The last scroll stop is a whole hour too.
      const over = (timeline.scrollHeight - timeline.clientHeight) % L.pph;
      if (over > 0) timeline.style.paddingBottom = `${parseFloat(getComputedStyle(timeline).paddingBottom) + L.pph - over}px`;
      if (dayScroll.has(key)) { timeline.scrollTop = dayScroll.get(key); return; }
      const first = [...d.blocks].sort((a, b) => a.start - b.start)[0]?.start;
      const at = key === todayKey() ? nowHours() - 1 : (first ?? 9) - .5;
      // Rest on a whole hour, so the hours sit on the same lines as the writing beside them.
      timeline.scrollTop = Math.max(0, Math.floor(timeToY(clamp(at, L.start, DAY_END), L) / L.pph) * L.pph);
    });
  }
  const aside = el('aside', { class: 'aside' });
  renderCalendarBanners(aside, key);
  const todo = el('div', { class: 'todo-section' }, label('todo'));
  renderTodos(todo, key);
  aside.append(todo,
    el('div', {}, label('done'), editable('div', 'ruled done-text', d.done, '', v => { d.done = v; save(); }, { multiline: true, label: 'Done' })),
    el('div', { class: 'notes' }, label('notes'), editable('div', 'ruled notes-text', d.notes, '', v => { d.notes = v; save(); }, { multiline: true, label: 'Notes' })));
  if (mini && !phone.matches) aside.append(miniCal(key));
  page.append(head({ num: bigDate(key) }), el('div', { class: 'day-body' }, timeline, aside), habitsFoot(key));
  return page;
}

/* ---------- timeline ---------- */
function renderTimeline(container, key, kind = 'day') {
  const d = dayData(key);
  const imported = calendarEvents(key).filter(event => !event.allDay && event.end > DAY_START && event.start < DAY_END)
    .map(event => ({ ...event, start: Math.max(DAY_START, event.start), end: Math.min(DAY_END, event.end) }));
  const blocks = [...d.blocks, ...imported];
  const L = layout(key, kind);
  const grid = el('div', { class: 'grid', 'data-day': key, style: `height:${L.height}px` });
  gridLayouts.set(grid, L);

  for (const it of L.items) {
    if (it.type !== 'seg') {
      const n = blocks.filter(b => hiddenIn(b, L) && b.start >= it.from && b.end <= it.to).length;
      const gap = el('button', { type: 'button', class: `gap${it.type === 'past' ? ' past-gap' : ''}`, style: `top:${it.y}px;height:${it.h - 2}px`, title: it.type === 'past' ? 'show past hours' : 'show all hours' },
        it.type === 'past' ? `earlier hours${n ? ` · ${n}` : ''} · show` : `${fmtRange(it.from, it.to)}${n ? ` · ${n} hidden` : ''}`);
      gap.onclick = e => {
        e.stopPropagation();
        if (it.type === 'past') state.settings.hidePastHours = false; else state.settings.view = 'all';
        save(); render();
      };
      grid.append(gap);
      continue;
    }
    for (let h = Math.ceil(it.from); h <= it.to; h++) {
      const line = el('div', { class: 'hour', style: `top:${timeToY(h, L)}px` });
      if (kind !== 'week') line.append(el('span', { class: 'hour-label mono' }, h === DAY_START || h % 12 === 0 || h === Math.ceil(it.from) ? fmtHour(h) : fmtHourBare(h)));
      grid.append(line);
    }
  }

  const layer = el('div', { class: 'blocks' });
  const ln = lanes(blocks.filter(b => !hiddenIn(b, L)));
  for (const b of blocks) {
    if (hiddenIn(b, L)) continue;
    const { lane, count } = ln[b.id];
    const place = node => { node.style.left = `${lane * 100 / count}%`; node.style.width = `calc(${100 / count}% - ${count > 1 ? 2 : 0}px)`; positionBlock(node, b.start, b.end, L); };
    if (b.readonly) {
      const node = el('button', { type: 'button', class: 'block calendar-block hl-peri', title: `Google Calendar · ${b.title} · ${fmtRange(b.start, b.end)} · read-only`, 'aria-label': `${b.title}, ${fmtRange(b.start, b.end)}, Google Calendar, read-only` },
        el('span', { class: 'block-title' }, b.title));
      node.addEventListener('pointerdown', e => e.stopPropagation());
      node.onclick = e => { e.stopPropagation(); openCalendarEvent(b.source || b); };
      place(node); layer.append(node); continue;
    }
    const tasks = Array.isArray(b.tasks) ? b.tasks : [];
    const done = tasks.filter(task => task.done).length;
    const node = el('div', { class: `block hl-${b.color}${tasks.length ? ' has-checklist' : ''}`, 'data-id': b.id, tabindex: 0,
      'aria-label': `${fmtRange(b.start, b.end)} · ${b.title || 'untitled block'}${tasks.length ? ` · ${done} of ${tasks.length} tasks done` : ''}` });
    node.addEventListener('keydown', e => { if (e.target === node && ['Enter', ' '].includes(e.key)) { e.preventDefault(); openBlockEditor(key, b); } });
    const t = editable('div', 'block-title', b.title, '', v => { b.title = v; save(); }, {
      label: 'Block title',
      onBlur() {
        if (!fresh.has(b.id)) return;
        // Choosing a colour keeps the caret here; any other exit settles the block.
        setTimeout(() => {
          if (document.activeElement === t) return;
          fresh.delete(b.id);
          if (!b.title.trim()) { d.blocks = d.blocks.filter(x => x !== b); save(); render(); }
        }, 0);
      },
    });
    const taskButton = tasks.length ? button(`${done}/${tasks.length}`, () => openBlockEditor(key, b),
      { class: 'block-task-open', 'aria-label': `Checklist for ${b.title || 'time block'}`, title: 'block checklist' }) : null;
    taskButton?.addEventListener('pointerdown', e => e.stopPropagation());
    const preview = tasks.length ? el('div', { class: 'block-task-preview' }, tasks.slice(0, 2).map(task => {
      const item = button([el('span', { class: 'box' }, task.done ? '✓' : ''), el('span', { class: 'text' }, task.text)], () => {
        task.done = !task.done; sfx(task.done ? 'tick' : 'untick'); save(); render();
      }, { class: `block-task-preview-row${task.done ? ' done' : ''}`, 'aria-label': `${task.done ? 'Mark not done' : 'Mark done'}: ${task.text}` });
      item.addEventListener('pointerdown', e => e.stopPropagation());
      item.addEventListener('click', e => e.stopPropagation());
      return item;
    })) : null;
    node.append(...[t, preview, taskButton].filter(Boolean),
      swatchButton(b.color, c => { b.color = c; state.settings.color = c; save(); render(); }),
      delButton(() => { d.blocks = d.blocks.filter(x => x !== b); sfx('erase'); save(); render(); }, 'delete block'),
      el('div', { class: 'block-resize' }));
    place(node);
    layer.append(node);
  }
  grid.append(layer);
  renderNow(grid, key, L);
  // A faint half hour follows the pointer, showing where a click will put a block.
  grid.addEventListener('pointermove', e => {
    let slot = grid.querySelector('.slot-preview');
    const over = e.target.closest('.block, .gap, .hour-label, button');
    if (e.pointerType !== 'mouse' || over || document.body.classList.contains('dragging')) { slot?.remove(); return; }
    const y = e.clientY - grid.getBoundingClientRect().top;
    const inGap = L.items.some(it => it.type !== 'seg' && y >= it.y && y <= it.y + it.h);
    if (inGap) { slot?.remove(); return; }
    const start = clamp(floorSnap(yToTime(y, L)), L.start, DAY_END - SNAP);
    if (slot?.dataset.start === String(start)) return;
    if (!slot) { slot = el('div', { class: 'slot-preview', 'aria-hidden': 'true' }, el('span', { class: 'mono' })); grid.append(slot); }
    slot.dataset.start = String(start);
    const top = timeToY(start, L), bottom = timeToY(Math.min(start + .5, DAY_END), L);
    slot.style.top = `${top + 1}px`; slot.style.height = `${Math.max(bottom - top - 2, 6)}px`;
    slot.firstChild.textContent = kind === 'week' ? '' : fmtTime(start);
  });
  grid.addEventListener('pointerleave', () => grid.querySelector('.slot-preview')?.remove());
  grid.addEventListener('pointerdown', e => onGridPointerDown(e, key));
  // Native touch scrolling owns swipes; a completed tap still edits or creates.
  grid.addEventListener('click', e => {
    if (e.pointerType !== 'touch') return;
    if (e.target.closest('.gap, .calendar-block, button')) return;
    const block = e.target.closest('.block');
    if (block) {
      if (document.activeElement !== $('.block-title', block)) openBlockEditor(key, d.blocks.find(b => b.id === block.dataset.id));
      return;
    }
    const start = clamp(floorSnap(yToTime(e.clientY - grid.getBoundingClientRect().top, L)), L.start, DAY_END - SNAP);
    addBlock(key, start, Math.min(start + .5, DAY_END), kind);
  });
  container.append(grid);
}

// The now line on today's page runs behind the blocks, never through their words;
// its dot stays in the margin, and blocks that are over fade back.
function renderNow(grid, key, L) {
  let line = grid.querySelector('.now');
  const today = key === todayKey(), t = nowHours();
  const y = timeToY(clamp(t, DAY_START, DAY_END), L);
  for (const b of grid.querySelectorAll('.block')) b.classList.toggle('past', today && parseFloat(b.style.top) + parseFloat(b.style.height) <= y);
  if (!today) { line?.remove(); return; }
  if (!line) { line = el('div', { class: 'now' }); grid.prepend(line); }
  line.style.top = `${y}px`;
  line.hidden = t < DAY_START || t > DAY_END;
}
function tick() {
  if (todayKey() !== lastToday) { lastToday = todayKey(); carryOver(); render(); return; }
  for (const g of document.querySelectorAll('.grid')) {
    const L = gridLayouts.get(g);
    if (!L) continue;
    const busy = document.activeElement?.isContentEditable || document.body.classList.contains('dragging') || document.querySelector('dialog[open]');
    if (layout(g.dataset.day, L.kind).start !== L.start && !busy) { render(); return; }
    renderNow(g, g.dataset.day, L);
  }
}
setInterval(tick, 30 * 1000);

function onGridPointerDown(e, key) {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  const grid = e.currentTarget;
  const d = dayData(key);
  const L = gridLayouts.get(grid) || layout(key);
  const blockEl = e.target.closest('.block');
  const weekly = !!grid.closest('.week-day');

  if (blockEl) {
    const b = d.blocks.find(x => x.id === blockEl.dataset.id);
    if (!b) return;
    const title = blockEl.querySelector('.block-title');
    if (document.activeElement === title) return;   // editing text: native behaviour
    e.preventDefault();
    const resize = !!e.target.closest('.block-resize');
    const grabOffset = e.clientY - blockEl.getBoundingClientRect().top;
    const dur = b.end - b.start;
    const cur = { day: key, start: b.start, end: b.end };
    let curGrid = grid, curLayout = L;
    trackPointer(e, blockEl, {
      move(ev) {
        if (resize) {
          const y = ev.clientY - curGrid.getBoundingClientRect().top;
          cur.end = clamp(snap(yToTime(y, L)), b.start + SNAP, DAY_END);
        } else {
          const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.grid');
          if (over && over !== curGrid) {
            curGrid = over; cur.day = over.dataset.day;
            curLayout = gridLayouts.get(over) || layout(cur.day);
            over.querySelector('.blocks').append(blockEl);
          }
          const y = ev.clientY - grabOffset - curGrid.getBoundingClientRect().top;
          cur.start = clamp(snap(yToTime(y, curLayout)), Math.min(curLayout.start, DAY_END - dur), DAY_END - dur);
          cur.end = cur.start + dur;
        }
        positionBlock(blockEl, cur.start, cur.end, curLayout);
      },
      end() {
        d.blocks = d.blocks.filter(x => x !== b);
        b.start = cur.start; b.end = cur.end;
        dayData(cur.day).blocks.push(b);
        save(); render();
      },
      cancel() { render(); },
      click() { openBlockEditor(key, b); },
    });
    return;
  }
  if (e.target.closest('.gap, .hour-label, button')) return;

  // empty paper: drag to draw a block (or click for a 30-minute one)
  e.preventDefault();
  const rect = grid.getBoundingClientRect();
  grid.querySelector('.slot-preview')?.remove();
  const anchor = clamp(floorSnap(yToTime(e.clientY - rect.top, L)), L.start, DAY_END - SNAP);
  let ghost = null;
  let cur = { start: anchor, end: anchor + SNAP };
  trackPointer(e, grid, {
    move(ev) {
      if (!ghost) {
        ghost = el('div', { class: `block ghost hl-${state.settings.color}` });
        grid.querySelector('.blocks').append(ghost);
      }
      // Dragging down includes the quarter under the pointer; dragging up starts at it.
      const raw = yToTime(ev.clientY - rect.top, L);
      cur = raw >= anchor
        ? { start: anchor, end: clamp(Math.max(ceilSnap(raw), anchor + SNAP), anchor + SNAP, DAY_END) }
        : { start: clamp(floorSnap(raw), L.start, anchor - SNAP), end: anchor + SNAP };
      positionBlock(ghost, cur.start, cur.end, L);
    },
    end() { addBlock(key, cur.start, cur.end, weekly ? 'week' : 'day'); },
    cancel() { ghost?.remove(); },
    click() { addBlock(key, anchor, Math.min(anchor + .5, DAY_END), weekly ? 'week' : 'day'); },
  });
}
function addBlock(key, start, end, kind = 'day', title = '') {
  const b = { id: uid(), start, end, title, color: state.settings.color };
  dayData(key).blocks.push(b);
  sfx('pop');
  if (!title) fresh.add(b.id);
  save(); render();
  if (title) return;
  const node = $(`.grid[data-day="${key}"] .block[data-id="${b.id}"]`);
  if (kind === 'week' || !node || node.classList.contains('tiny')) { openBlockEditor(key, b); return; }
  focusEditable($('.block-title', node));
  // The palette pops up beside the block you just made.
  openPalette(node, b.color, c => {
    b.color = c; state.settings.color = c; save();
    node.className = node.className.replace(/\bhl-\S+/, `hl-${c}`);
  });
}

// A time block opened up: title, hours, colour and small steps on one card. There is
// nothing to press: every change is kept as it is made, and the card is put away with
// enter, escape or a click beside it.
// Everything one repeating note put in the planner carries the same series id.
const seriesOf = block => block?.series ? Object.entries(state.days).flatMap(([day, d]) => (d.blocks || []).filter(b => b.series === block.series).map(b => ({ day, block: b }))) : [];
function removeBlocks(found) {
  const ids = new Set(found.map(({ block }) => block.id));
  for (const { day } of found) state.days[day].blocks = state.days[day].blocks.filter(b => !ids.has(b.id));
  // The sticky they came from counts only the days that are left.
  const notes = state.quickNotes.filter(n => n.ref?.kind === 'blocks' && n.ref.items?.some(i => ids.has(i.id))).map(n => [n.id, n.ref.items]);
  for (const [id, items] of notes) state.quickNotes.find(n => n.id === id).ref.items = items.filter(i => !ids.has(i.id));
  sfx('erase'); save();
  toast(found.length > 1 ? `${found.length} events deleted` : 'event deleted', () => {
    for (const { day, block } of found) { const list = dayData(day).blocks; if (!list.some(b => b.id === block.id)) list.push(block); }
    for (const [id, items] of notes) { const note = state.quickNotes.find(n => n.id === id); if (note?.ref) note.ref.items = items; }
    save(); render();
  });
}
function openBlockEditor(key, block, { kinds = false } = {}) {
  if (!block) return;
  closePopover();
  const id = block.id, firstTitle = block.title, wasFresh = fresh.has(id);
  // A sync can swap the stored block for a new object while the card is open.
  const live = () => dayData(key).blocks.find(b => b.id === id);
  let color = block.color, removed = false, kind = 'event';
  const tasks = Array.isArray(block.tasks) ? block.tasks.filter(task => task && typeof task.text === 'string').map(task => ({ ...task })) : [];
  const known = new Set(tasks.map(task => task.id));
  const write = ({ redraw = true } = {}) => {
    const b = live();
    if (!b || removed) return;
    b.title = title.value.trim() || firstTitle;
    b.start = +start.value; b.end = +end.value; b.color = color;
    b.tasks = tasks.map(task => ({ id: task.id, text: task.text.trim(), done: !!task.done })).filter(task => task.text);
    for (const task of b.tasks) known.add(task.id);
    save();
    if (redraw) render();
    else { const shown = $(`.block[data-id="${id}"] .block-title`); if (shown) shown.textContent = b.title; }
  };

  const dialog = el('dialog', { class: `block-card hl-${penOf(color)}`, 'aria-label': 'Time block' });
  const title = el('input', { class: 'block-card-title', 'aria-label': 'Title', placeholder: 'title', value: block.title });
  title.oninput = () => write({ redraw: false });
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); dialog.close(); } };

  const start = el('select', { 'aria-label': 'Starts at' }), end = el('select', { 'aria-label': 'Ends at' });
  for (let time = DAY_START; time <= DAY_END; time += SNAP) {
    if (time < DAY_END) start.append(el('option', { value: time }, fmtHour(time).toLowerCase()));
    if (time > DAY_START) end.append(el('option', { value: time }, fmtHour(time).toLowerCase()));
  }
  start.value = block.start; end.value = block.end;
  // Moving one end past the other carries it along, so the hours are never wrong.
  let length = block.end - block.start;
  start.onchange = () => { end.value = Math.min(DAY_END, +start.value + length); length = +end.value - +start.value; write(); };
  end.onchange = () => { if (+end.value <= +start.value) start.value = Math.max(DAY_START, +end.value - length); length = +end.value - +start.value; write(); };

  const swatches = el('div', { class: 'swatch-row', role: 'group', 'aria-label': 'Highlighter' });
  const drawSwatches = () => swatches.replaceChildren(...PENS.map(c => button('', () => {
    color = c; state.settings.color = c; dialog.className = `block-card hl-${c}`; drawSwatches(); write();
  }, { class: `sw hl-${c}${penOf(color) === c ? ' on' : ''}`, title: PEN_NAMES[c], 'aria-label': PEN_NAMES[c], 'aria-pressed': String(penOf(color) === c) })));
  drawSwatches();

  // The steps are a list with one empty line at its foot, like any list on paper.
  const steps = el('div', { class: 'block-steps', role: 'group', 'aria-label': 'Steps' });
  const next = el('input', { 'aria-label': 'New step', maxlength: 300 });
  const blank = el('label', { class: 'block-step blank' }, el('span', { class: 'block-check', 'aria-hidden': 'true' }), next);
  const addStep = () => {
    const text = next.value.trim();
    if (!text || tasks.length >= 20) return false;
    tasks.push({ id: uid(), text, done: false }); next.value = '';
    return true;
  };
  const drawSteps = () => {
    steps.replaceChildren(...tasks.map((task, i) => {
      const check = button(task.done ? '✓' : '', () => { task.done = !task.done; sfx(task.done ? 'tick' : 'untick'); drawSteps(); write(); },
        { class: 'block-check', role: 'checkbox', 'aria-checked': String(!!task.done), 'aria-label': `Done: ${task.text}` });
      const text = el('input', { 'aria-label': `Step ${i + 1}`, value: task.text, maxlength: 300 });
      text.oninput = () => { task.text = text.value; write({ redraw: false }); };
      text.onkeydown = e => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (steps.children[i + 1]?.querySelector('input') || next).focus(); }
        if (e.key === 'Backspace' && !text.value) { e.preventDefault(); tasks.splice(i, 1); drawSteps(); write(); (steps.children[i - 1]?.querySelector('input') || title).focus(); }
      };
      return el('div', { class: `block-step${task.done ? ' done' : ''}` }, check, text, delButton(() => { tasks.splice(i, 1); drawSteps(); write(); }, 'remove step'));
    }), ...(tasks.length < 20 ? [blank] : []));
  };
  next.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (addStep()) { drawSteps(); write(); next.focus(); } else dialog.close(); } };
  next.onchange = () => { if (dialog.open && addStep()) { drawSteps(); write(); } };
  drawSteps();

  // From the month, a new card can also be a todo or a line for the whole day.
  const kindRow = kinds ? el('div', { class: 'block-kinds' }) : null;
  const drawKinds = () => {
    kindRow.replaceChildren(choice([['event', 'event'], ['todo', 'todo'], ['all day', 'all day']], kind, v => { kind = v; dialog.dataset.kind = v; drawKinds(); title.focus(); }, { 'aria-label': 'Kind' }),
      phone.matches ? button('open day ›', () => { dialog.close(); setMode('day', key); }, { class: 'quiet' }) : '');
  };
  if (kinds) drawKinds();

  // One of a repeating set asks which: this one, or every one.
  const repeats = seriesOf(block).length > 1;
  const remove = found => { removed = true; dialog.close(); removeBlocks(found); render(); };
  const justThis = () => { const b = live(); remove(b ? [{ day: key, block: b }] : []); };
  const which = repeats ? el('div', { class: 'block-which', role: 'group', 'aria-label': 'Delete repeating event', hidden: true },
    button('delete just this one', justThis), button('delete all of them', () => remove(seriesOf(live() || block)))) : null;
  const other = otherMonth(key).toLowerCase();
  dialog.append(el('div', { class: 'block-card-body' },
    el('header', {}, el('h3', {}, `${WEEKDAYS[fromKey(key).getDay()]} ${fromKey(key).getDate()}${other ? `, ${other}` : ''}${repeats ? ' · repeats' : ''}`),
      iconButton('trash', 'remove block', () => { if (!repeats) { justThis(); return; } which.hidden = !which.hidden; if (!which.hidden) which.firstChild.focus(); }),
      iconButton('close', 'close', () => dialog.close())),
    which, title, kindRow, el('div', { class: 'block-card-row' }, el('div', { class: 'block-card-times' }, start, el('span', { class: 'ink-3' }, '–'), end), swatches), steps));
  // Only a press that both starts and ends beside the card puts it away.
  let beside = false;
  dialog.addEventListener('pointerdown', e => { beside = e.target === dialog; });
  dialog.addEventListener('click', e => { if (beside && e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    addStep(); write({ redraw: false });
    dialog.remove(); fresh.delete(id);
    const b = live();
    if (b && !removed) {
      const kept = new Set((b.tasks || []).map(task => task.id));
      for (const taskId of known) if (!kept.has(taskId)) (state.todoTombstones ||= {})[taskId] = true;
      const text = b.title.trim(), d = dayData(key);
      if (kind !== 'event') {
        d.blocks = d.blocks.filter(x => x.id !== id);
        if (text && kind === 'todo') d.todos.push({ id: uid(), text, done: false, color: 'none' });
        else if (text) d.title = d.title ? `${d.title} · ${text}` : text;
      } else if (wasFresh && !text && !b.tasks.length) dayData(key).blocks = dayData(key).blocks.filter(x => x.id !== id);
    }
    save(); render();
  }, { once: true });
  document.body.append(dialog); dialog.showModal(); title.focus(); title.setSelectionRange(title.value.length, title.value.length);
}

/* ---------- google calendar (read-only) ---------- */
function calendarButton(event, className = 'calendar-tag') {
  const node = el('button', { type: 'button', class: className, title: `Google Calendar · ${event.title} · read-only`, 'aria-label': `${event.title}, Google Calendar, read-only` }, event.title);
  node.addEventListener('pointerdown', e => e.stopPropagation());
  node.onclick = e => { e.stopPropagation(); openCalendarEvent(event.source || event); };
  return node;
}
function renderCalendarBanners(container, key) {
  const events = calendarEvents(key).filter(event => event.allDay || event.end <= DAY_START || event.start >= DAY_END);
  if (!events.length) return;
  container.append(el('div', { class: 'calendar-banners', 'aria-label': 'Google Calendar all-day and early events' }, events.map(e => calendarButton(e))));
}
// The same card for something from Google Calendar, which is only ever read here.
function cardDialog(attrs, ...body) {
  const dialog = el('dialog', attrs);
  dialog.append(el('div', { class: 'block-card-body' }, body));
  let beside = false;
  dialog.addEventListener('pointerdown', e => { beside = e.target === dialog; });
  dialog.addEventListener('click', e => { if (beside && e.target === dialog) dialog.close(); });
  return dialog;
}
function openCalendarEvent(event) {
  const day = d => `${WEEKDAYS[d.getDay()]} ${d.getDate()}${otherMonth(keyOf(d)) ? ` ${mon3(d).toLowerCase()}` : ''}`;
  const from = event.allDay ? fromKey(String(event.start).slice(0, 10)) : new Date(event.start), to = new Date(event.end);
  const hours = event.allDay ? 'all day' : `${fmtClock(from)} – ${keyOf(from) === keyOf(to) ? '' : `${day(to)}, `}${fmtClock(to)}`;
  const dialog = cardDialog({ class: 'block-card calendar-card hl-peri', 'aria-label': 'Google Calendar event' },
    el('header', {}, el('h3', {}, day(from)), iconButton('close', 'close', () => dialog.close())),
    el('h2', {}, event.title), el('p', {}, hours.toLowerCase()),
    event.url ? el('a', { href: event.url, target: '_blank', rel: 'noopener noreferrer' }, 'open in Google Calendar ↗') : el('p', { class: 'ink-3' }, 'from Google Calendar'));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); dialog.showModal();
}

/* ---------- todos ---------- */
function removeTodo(list, index) {
  const [todo] = list.splice(index, 1);
  if (todo?.id) (state.todoTombstones ||= {})[todo.id] = true;
}
// New lines start from the small + at the end of the list's heading, or from enter.
function todoList(list, container, { onChange, focusKey, limit = 0, more, heading = container.querySelector(':scope > .label') } = {}) {
  const ul = el('ul', { class: 'todos' });
  const focusItem = id => { const t = $(`.todos[data-list="${focusKey}"] [data-id="${id}"] .todo-text`); t && focusEditable(t); };
  ul.dataset.list = focusKey;
  const shown = limit && list.length > limit + 1 ? list.slice(0, limit) : list;
  shown.forEach(t => {
    const i = list.indexOf(t);
    const li = el('li', { class: `todo${t.done ? ' done' : ''}`, 'data-id': t.id });
    if (t.from && t.text) li.append(el('span', { class: 'carried', title: `carried from ${shortDate(t.from)}` }, '→'));
    li.append(button(t.done ? '✓' : '', () => { t.done = !t.done; sfx(t.done ? 'tick' : 'untick'); onChange(); void account?.syncNow(); render(); }, { class: 'check', 'aria-label': t.done ? 'Mark not done' : 'Mark done', 'aria-pressed': String(!!t.done) }));
    const txt = editable('span', `todo-text hl-${t.color || 'none'}${t.color && t.color !== 'none' ? ' hl' : ''}`, t.text, '', v => { t.text = v; onChange(); }, {
      label: 'Todo',
      onEnter() { const n = { id: uid(), text: '', done: false, color: 'none' }; list.splice(i + 1, 0, n); onChange(); render(); focusItem(n.id); },
      onEmptyBackspace() { removeTodo(list, i); onChange(); render(); const prev = list[i - 1]; prev && focusItem(prev.id); },
    });
    li.append(txt);
    if (t.color !== undefined) li.append(swatchButton(t.color, c => { t.color = c; onChange(); render(); }, { withNone: true }));
    li.append(delButton(() => { removeTodo(list, i); onChange(); render(); }));
    ul.append(li);
  });
  container.append(ul);
  if (shown.length < list.length) { container.append(button(`+ ${list.length - shown.length} more`, more, { class: 'add' })); return; }
  const add = () => { const n = { id: uid(), text: '', done: false, color: 'none' }; list.push(n); onChange(); render(); focusItem(n.id); };
  const name = heading.textContent;
  heading.setAttribute('aria-label', name);
  heading.classList.add('with-add');
  heading.append(iconButton('add', `add to ${name}`, add));
  // An empty list still offers its first line.
  if (!list.length && !limit) ul.append(el('li', { class: 'todo' }, button(el('span', { class: 'check', 'aria-hidden': 'true' }), add, { class: 'first-line', 'aria-label': `Start ${name}` })));
}
function renderTodos(container, key, opts = {}) {
  const d = dayData(key);
  todoList(d.todos, container, { onChange: save, focusKey: `day-${key}`, ...opts });
}

/* ---------- habits: a line at the foot of each day ---------- */
const HABIT_PENS = ['moss', 'peri', 'rose', 'clay', 'seafoam', 'butter', 'slate', 'bone'];
function habitStreak(id) {
  let k = todayKey();
  if (!state.habitLog[k]?.[id]) k = addDays(k, -1);   // today not marked yet still counts
  let n = 0;
  while (state.habitLog[k]?.[id]) { n++; k = addDays(k, -1); }
  return n;
}
function habitsFoot(key) {
  const log = state.habitLog[key] || {};
  const foot = el('footer', { class: 'day-foot' }, el('span', { class: 'label' }, 'habits'));
  state.habits.forEach((h, i) => {
    const on = !!log[h.id], streak = habitStreak(h.id);
    foot.append(button(h.name || 'habit', () => {
      const l = (state.habitLog[key] ||= {});
      if (on) delete l[h.id]; else l[h.id] = true;
      save(); render();
    }, { class: `habit hl-${HABIT_PENS[i % HABIT_PENS.length]}`, 'aria-pressed': String(on), title: streak ? `${streak} day${streak > 1 ? 's' : ''} in a row` : 'not held yet' }));
  });
  if (!state.habits.length) foot.append(el('span', { class: 'quiet ink-3' }, 'nothing tracked yet'));
  else if (state.habits.length > 3) foot.append(el('span', { class: 'count mono' }, `${state.habits.filter(h => log[h.id]).length} / ${state.habits.length}`));
  foot.append(button(state.habits.length ? 'edit' : '+ habit', () => openHabitEditor(key), { class: 'quiet foot-edit' }));
  return foot;
}
// The week's habits on one card: names are written in place, the empty line at the foot adds one.
function openHabitEditor(key) {
  const grid = el('div', { class: 'habit-grid' }), week = weekOf(key);
  const next = el('input', { 'aria-label': 'New habit', maxlength: 60 });
  const add = () => {
    const name = next.value.trim();
    if (!name) return false;
    state.habits.push({ id: uid(), name }); next.value = '';
    save(); draw();
    return true;
  };
  next.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (add()) next.focus(); else dialog.close(); } };
  next.onchange = () => { if (dialog.open) add(); };
  const draw = () => {
    grid.replaceChildren(el('span'), ...week.map(k => el('span', { class: `hday${k === todayKey() ? ' today' : ''}` }, DOW[fromKey(k).getDay()][0].toLowerCase())), el('span'),
      ...state.habits.flatMap((h, i) => {
        const name = el('input', { class: 'hname', 'aria-label': 'Habit name', value: h.name, maxlength: 60 });
        name.oninput = () => { h.name = name.value; save(); };
        name.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (grid.querySelectorAll('.hname')[i + 1] || next).focus(); } };
        return [name, ...week.map(k => {
          const on = !!state.habitLog[k]?.[h.id];
          return button('', () => { const l = (state.habitLog[k] ||= {}); if (on) delete l[h.id]; else l[h.id] = true; sfx(on ? 'untick' : 'tick'); save(); draw(); },
            { class: `hcell hl-${HABIT_PENS[i % HABIT_PENS.length]}${on ? ' on' : ''}`, 'aria-pressed': String(on), 'aria-label': `${h.name || 'habit'} on ${shortDate(k)}` });
        }), delButton(() => removeHabit(h, () => { if (dialog.open) draw(); }, dialog), 'remove habit')];
      }), next);
  };
  const first = fromKey(week[0]), last = fromKey(week[6]);
  const span = first.getMonth() === last.getMonth() ? `${first.getDate()} – ${last.getDate()}` : `${shortDate(week[0])} – ${shortDate(week[6])}`;
  const dialog = cardDialog({ class: 'block-card habit-card hl-moss', 'aria-label': 'Habits' },
    el('header', {}, el('h3', {}, span), iconButton('close', 'close', () => dialog.close())),
    el('div', { class: 'habit-title' }, el('h2', {}, 'habits'), iconButton('add', 'add a habit', () => next.focus())), grid);
  draw();
  dialog.addEventListener('close', () => { add(); state.habits = state.habits.filter(h => h.name.trim() || Object.values(state.habitLog).some(l => l[h.id])); save(); dialog.remove(); render(); }, { once: true });
  document.body.append(dialog); dialog.showModal();
  if (!state.habits.length) next.focus();
}
function removeHabit(h, redraw, dialog) {
  const at = state.habits.indexOf(h), days = Object.keys(state.habitLog).filter(k => state.habitLog[k][h.id]);
  state.habits = state.habits.filter(x => x !== h);
  for (const k of days) delete state.habitLog[k][h.id];
  save(); redraw(); sfx('erase');
  toast(`removed ${h.name || 'habit'}`, () => {
    state.habits.splice(Math.min(at, state.habits.length), 0, h);
    for (const k of days) (state.habitLog[k] ||= {})[h.id] = true;
    save(); if (dialog.open) redraw(); else render();
  }, dialog);
}

/* ---------- mini month ---------- */
function miniCal(key) {
  const d = fromKey(key), y = d.getFullYear(), m = d.getMonth();
  const first = (new Date(y, m, 1).getDay() + weekShift()) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const grid = el('div', { class: 'mc-grid' });
  for (let i = 0; i < 7; i++) grid.append(el('span', { class: 'mc-h' }, 'SMTWTFS'[(7 - weekShift() + i) % 7]));
  for (let i = 0; i < first; i++) grid.append(el('span'));
  for (let i = 1; i <= days; i++) {
    const k = keyOf(new Date(y, m, i));
    const on = k === cursor || (!onePage() && k === addDays(cursor, 1));
    grid.append(button(String(i), () => { cursor = k; render(); }, { class: `mc-d${on ? ' on' : ''}${k === todayKey() ? ' today' : ''}`, 'aria-label': `Open ${shortDate(k)}` }));
  }
  return el('div', { class: 'minical' }, label(MONTHS[m]), grid);
}

/* ---------- week ---------- */
function renderWeek() {
  const days = weekOf(cursor), start = days[0];
  const first = fromKey(start), last = fromKey(days[6]);
  const period = first.getFullYear() !== last.getFullYear()
    ? `${mon3(first)} ${first.getFullYear()} – ${mon3(last)} ${last.getFullYear()}`
    : `${MONTHS[first.getMonth()]}${first.getMonth() !== last.getMonth() ? ` – ${MONTHS[last.getMonth()]}` : ''} ${last.getFullYear()}`;
  const week = state.weeks[start] || { focus: '' };
  const focus = editable('div', 'focus', week.focus, 'a focus for the week', v => { (state.weeks[start] ||= { focus: '' }).focus = v; save(); }, { label: 'Focus for the week', hint: true });
  const page = el('section', { class: 'page week-sheet' }, head({ num: `${first.getDate()}–${last.getDate()}`, stack: [`WEEK ${isoWeek(start)}`, otherMonth(start) || otherMonth(days[6]) ? period.toUpperCase() : ''], focus }));
  if (phone.matches) { page.append(...days.map(weekListRow)); book.append(page); return; }
  const L = layout(start, 'week');
  const gutter = el('div', { class: 'week-gutter' });
  const labels = el('div', { style: `position:relative;margin-top:47px;height:${L.height}px` });
  for (const it of L.items) if (it.type === 'seg') for (let h = Math.ceil(it.from); h <= it.to; h++) if (h % 2 === 0) labels.append(el('span', { class: 'hour-label mono', style: `top:${timeToY(h, L)}px` }, String(h12(h))));
  gutter.append(labels);
  const grid = el('div', { class: 'week-grid' }, gutter);
  days.forEach((key, i) => {
    const d = dayData(key), date = fromKey(key), today = key === todayKey();
    // Three days on the left page, four on the right; nothing is written across the fold.
    const col = el('section', { class: `week-day${i === 0 || i === 3 ? ' page-first' : ''}`, 'data-key': key, style: `grid-column:${i < 3 ? i + 2 : i + 3}` });
    col.append(button([el('strong', { class: today ? 'today' : '' }, String(date.getDate())), el('span', { class: 'mono' }, DOW[date.getDay()])], () => setMode('day', key), { class: `week-day-head${today ? ' today' : ''}`, 'aria-label': `Open ${shortDate(key)}` }),
      editable('div', `week-title${d.title ? '' : ' ink-3'}`, d.title, 'a focus', v => { d.title = v; save(); }, { label: 'Focus for the day', hint: true }));
    const timeline = el('div', { class: 'timeline' });
    renderTimeline(timeline, key, 'week');
    const todos = el('div', { class: 'week-todos' });
    renderCalendarBanners(todos, key);
    const heading = label('todo');
    renderTodos(todos, key, { limit: 4, more: () => setMode('day', key), heading });
    col.append(timeline, heading, todos, label('notes'),
      editable('div', 'ruled notes-text', d.notes, '', v => { d.notes = v; save(); }, { multiline: true, label: `Notes for ${shortDate(key)}` }));
    grid.append(col);
  });
  page.append(grid);
  book.append(page);
}
function weekListRow(key) {
  const d = dayData(key), date = fromKey(key);
  const blocks = [...d.blocks].sort((a, b) => a.start - b.start);
  const open = d.todos.length;
  return button([
    el('div', {}, el('strong', { class: key === todayKey() ? 'today' : '' }, String(date.getDate())), el('div', { class: 'mono ink-3' }, DOW[date.getDay()])),
    el('div', { style: 'display:flex;flex-direction:column;gap:6px;min-width:0' },
      el('span', {}, d.title || ''),
      blocks.length ? el('div', { class: 'chips' }, blocks.map(b => el('span', { class: `chip hl-${b.color}` }, el('span', { class: 'mono' }, fmtTime(b.start)), b.title || '…'))) : null,
      open ? el('span', { class: 'mono ink-3' }, `${d.todos.filter(t => t.done).length} OF ${open} DONE`) : null),
  ], () => setMode('day', key), { class: 'week-list-row', 'aria-label': `Open ${shortDate(key)}` });
}

/* ---------- month ---------- */
function monthCells(first) {
  const date = fromKey(first);
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const offset = (date.getDay() + weekShift()) % 7;
  const weeks = Math.ceil((offset + count) / 7);
  const start = weekStart(first);
  return { count, weeks, keys: Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)) };
}
function renderMonth() {
  const first = monthStart(cursor), date = fromKey(first), monthKey = first.slice(0, 7);
  const { count, weeks, keys } = monthCells(first);
  const month = state.months[monthKey] || { notes: '' };
  const ensure = () => (state.months[monthKey] ||= { notes: '' });
  const focus = editable('div', 'focus', month.focus, 'a focus for the month', v => { ensure().focus = v; save(); }, { label: 'Focus for the month', hint: true });
  const page = el('section', { class: 'page month-sheet' }, head({ num: MONTHS[date.getMonth()].toLowerCase(), stack: [String(date.getFullYear())], focus }));
  if (phone.matches) { renderDotMonth(page, keys, monthKey); book.append(page); return; }
  const grid = el('div', { class: 'month-grid', style: `--weeks:${weeks}` });
  for (let i = 0; i < 7; i++) grid.append(el('div', { class: 'month-head label' }, DOW[fromKey(keys[i]).getDay()]));
  for (const key of keys) {
    const d = dayData(key);
    const cell = el('section', { class: `month-cell${key.slice(0, 7) !== monthKey ? ' outside' : ''}`, 'data-key': key });
    cell.onclick = e => { if (e.target === cell) addTo(key); };
    cell.append(button(String(fromKey(key).getDate()), () => setMode('day', key), { class: `n${key === todayKey() ? ' today' : ''}`, 'aria-label': `Open ${shortDate(key)}` }));
    if (d.title) cell.append(el('span', { class: 'month-item focus' }, d.title));
    for (const event of calendarEvents(key)) cell.append(calendarButton(event, 'month-item hl-peri'));
    for (const b of [...d.blocks].sort((a, b) => a.start - b.start)) cell.append(button(b.title || 'untitled', () => openBlockEditor(key, b), { class: `month-item hl-${b.color}`, title: `${fmtRange(b.start, b.end)} · ${b.title}` }));
    for (const t of d.todos) cell.append(button(`${t.done ? '✓' : '□'} ${t.text || '…'}`, () => { t.done = !t.done; sfx(t.done ? 'tick' : 'untick'); save(); render(); }, { class: `month-item todo-item${t.done ? ' done' : ''}`, 'aria-pressed': String(!!t.done), title: 'toggle done' }));
    if (d.notes) cell.append(button(d.notes.split('\n')[0], () => setMode('day', key), { class: 'month-item todo-item', title: 'open day notes' }));
    grid.append(cell);
  }
  const notes = el('aside', { class: 'month-notes' }, label('month notes'),
    editable('div', 'ruled', month.notes, '', v => { ensure().notes = v; save(); }, { multiline: true, label: 'Month notes' }));
  grid.append(notes);
  page.append(grid);
  book.append(page);
  // A full day says how much more it holds, rather than cutting a line in half.
  for (const cell of grid.querySelectorAll('.month-cell')) {
    if (cell.scrollHeight <= cell.clientHeight) continue;
    const lines = [...cell.querySelectorAll('.month-item')], more = button('', () => setMode('day', cell.dataset.key), { class: 'month-item todo-item month-more' });
    cell.append(more);
    let hidden = 0;
    while (lines.length && cell.scrollHeight > cell.clientHeight) { lines.pop().remove(); more.textContent = `+ ${++hidden} more`; }
  }
}
function renderDotMonth(page, keys, monthKey) {
  const grid = el('div', { class: 'dot-month' });
  for (let i = 0; i < 7; i++) grid.append(el('span', { class: 'mono' }, DOW[fromKey(keys[i]).getDay()][0]));
  for (const key of keys) {
    const d = dayData(key);
    const pens = [...d.blocks.map(b => penOf(b.color)), ...calendarEvents(key).map(() => 'peri'), ...(d.todos.length ? ['bone'] : [])].slice(0, 3);
    grid.append(button([el('span', { class: `n${key === todayKey() ? ' today' : ''}` }, String(fromKey(key).getDate())),
      el('span', { class: 'dots' }, pens.map(p => el('i', { class: `hl-${p}` })))], () => addTo(key),
      { class: `dot-day${key.slice(0, 7) !== monthKey ? ' outside' : ''}`, 'aria-label': `${shortDate(key)} · add` }));
  }
  const month = state.months[monthKey] || { notes: '' };
  page.append(grid, label('month notes'), editable('div', 'ruled', month.notes, '', v => { (state.months[monthKey] ||= { notes: '' }).notes = v; save(); }, { multiline: true, label: 'Month notes' }));
}

/* tap a day to add: the same card as an event, which can also become a todo or an all-day line */
function addTo(key) {
  const b = { id: uid(), start: 9, end: 10, title: '', color: state.settings.color };
  fresh.add(b.id); dayData(key).blocks.push(b);
  openBlockEditor(key, b, { kinds: true });
}

/* ================= notebooks ================= */
const entryDate = k => k ? upperDate(k) : '';
function openEntry(kind, id) { selection[kind] = id; detail = true; render(); }
function indexRow({ id, folio, title, by, heart, meta, stage, strong, current, pen, onclick }) {
  return button([folio ? el('span', { class: 'folio mono' }, folio) : null,
    el('span', { class: 'title' }, el('span', {}, title), by ? el('span', { class: 'by' }, by) : null, heart ? el('span', { class: 'heart', 'aria-label': 'liked' }, '♥') : null),
    stage ? el('span', { class: 'meta stage', role: 'img', 'aria-label': stage, title: stage }, icon(stage)) : el('span', { class: `meta mono${strong ? ' strong' : ''}` }, meta)], onclick,
  { class: `index-row${folio ? '' : ' plain'}${pen ? ` hl-${pen}` : ''}`, 'aria-current': String(!!current), 'data-entry': id });
}
// Typing a title updates its line in the index without redrawing the page.
const liveTitle = (id, text, fallback) => { const t = document.querySelector(`.index-row[data-entry="${id}"] .title > span`); if (t) t.textContent = text || fallback; };
function dateInput(value, onChange, labelText) {
  const shown = v => v ? upperDate(v) + (fromKey(v).getFullYear() !== new Date().getFullYear() ? ` ${fromKey(v).getFullYear()}` : '') : '';
  const text = el('span', { class: 'date-text' }, shown(value));
  if (!value) text.append(icon('calendar'));
  const input = el('input', { type: 'date', value: value || '', 'aria-label': labelText, tabindex: -1 });
  const field = el('button', { type: 'button', class: `date-field mono${value ? '' : ' empty'}`, 'aria-label': `${labelText}: ${value ? shortDate(value) : 'not set'}` }, text, input);
  field.onclick = () => { try { input.showPicker(); } catch (_) { input.focus(); input.click(); } };
  input.onchange = () => {
    text.replaceChildren(input.value ? shown(input.value) : icon('calendar'));
    field.classList.toggle('empty', !input.value);
    onChange(input.value);
  };
  return field;
}

/* ---------- ideas: index + entry ---------- */
const IDEA_STATUS = ['captured', 'exploring', 'making', 'done'];
function renderIdeas() {
  const rows = state.trackers.ideas;
  const visible = rows.filter(x => !!x.archived === showArchived);
  const blank = () => ({ id: uid(), title: '', detail: '', notes: '', status: 'captured', date: todayKey() });
  let item = visible.find(x => x.id === selection.ideas) || visible[0] || null;
  if (!item && !showArchived) item = blank();
  if (item) selection.ideas = item.id;

  const index = el('section', { class: 'page', 'aria-label': 'Ideas index' },
    head({ num: 'ideas', stack: indexStack(String(visible.length)), actions: [archiveToggle(), phone.matches ? null : iconButton('add', 'new idea', newIdea)] }));
  if (!visible.length) index.append(el('p', { class: 'empty-line' }, showArchived ? 'nothing archived.' : 'no ideas yet. the first one goes here.'));
  visible.forEach((x, i) => index.append(indexRow({ id: x.id, folio: pad(i + 1), title: x.title || (x.notes || '').split(/[\n\f]/)[0] || 'untitled idea', stage: IDEA_STATUS.includes(x.status) ? x.status : 'captured',
    current: !onePage() && x === item, pen: 'rose', onclick: () => openEntry('ideas', x.id) })));

  const entry = el('section', { class: 'page', 'aria-label': 'Idea' });
  if (item) {
    const persist = () => {
      if (!rows.includes(item)) { if (![item.title, item.detail, item.notes].some(v => v?.trim())) return; rows.push(item); }
      save();
    };
    const field = (key, cls, placeholder, multiline = false) => editable('div', cls, item[key], placeholder, v => {
      if ((item[key] || '') === v) return;
      item[key] = v; persist();
      if (key === 'title') liveTitle(item.id, v, 'untitled idea');
    }, { multiline, label: placeholder, hint: key === 'detail' });
    const stages = el('div', { class: 'stages', role: 'group', 'aria-label': 'Idea status' }, IDEA_STATUS.map(s =>
      iconButton(s, s, () => { item.status = s; persist(); render(); }, { 'aria-pressed': String((item.status || 'captured') === s) })));
    entry.append(head({ num: pad(Math.max(0, visible.indexOf(item)) + 1 || visible.length + 1), stack: [(item.status || 'captured').toUpperCase(), dateInput(item.date, v => { item.date = v; persist(); }, 'Captured on')],
      actions: [stages, rows.includes(item) && !phone.matches ? archiveButton(item, () => { item.archived = !item.archived; detail = false; save(); render(); }) : null] }),
    el('div', {}, field('title', 'entry-title', 'an idea'), field('detail', 'entry-detail', 'theme or project')));
    if (onePage() && !detail) { mountPages(index, entry, 'ideas'); return; }
    // The notes are real pages: a long idea runs on past this one.
    const body = el('div', { class: 'flow-body', 'aria-label': 'Idea notes' });
    entry.append(el('div', { class: 'section fill' }, body), el('footer', { class: 'page-foot mono turns' }));
    book.dataset.cover = 'ideas';
    book.className = onePage() ? 'book single' : 'book spread';
    flowing = flowBook({ key: `idea:${item.id}`, before: onePage() ? [] : [index], items: [{ text: item.notes || '' }],
      commit: (_, v) => { item.notes = v; persist(); },
      page: i => i ? flowLeaf((item.title || 'an idea').toUpperCase()) : { leaf: entry, body } });
    return;
  }
  entry.append(head({ num: '', ghost: true }));
  mountPages(index, entry, 'ideas');
}
function newIdea() {
  const rows = state.trackers.ideas;
  const next = rows.find(x => !x.archived && !x.title && !x.detail && !x.notes) || { id: uid(), title: '', detail: '', notes: '', status: 'captured', date: todayKey() };
  if (!rows.includes(next)) rows.push(next);
  showArchived = false; selection.ideas = next.id; detail = true; save(); render();
  focusEditable($('.entry-title'));
}
// Spread: index left, entry right. One page: the index, or the entry once opened.
function mountPages(left, right, kind) {
  book.dataset.cover = kind;
  if (onePage()) { book.className = 'book single'; book.append(detail ? right : left); }
  else { book.className = 'book spread'; book.append(left, right); }
}

/* ---------- book log: contents, then a journal per book ---------- */
const READ_STATUS = ['want to read', 'reading', 'finished', 'set aside'];
const readMeta = x => x.status === 'finished' ? `FINISHED${x.date ? ' ' + upperDate(x.date) : ''}` : (x.status || 'want to read').toUpperCase();
function renderReading() {
  const rows = state.trackers.reading;
  const visible = rows.filter(x => !!x.archived === showArchived);
  const finished = visible.filter(x => x.status === 'finished').length;
  const left = el('section', { class: 'page', 'aria-label': 'Book log contents' },
    head({ num: 'book log', stack: indexStack(`${visible.length} ${visible.length === 1 ? 'BOOK' : 'BOOKS'} · ${finished} FINISHED`), actions: [archiveToggle(), phone.matches ? null : iconButton('add', 'add book', addBook)] }));
  const right = el('section', { class: 'page', 'aria-label': 'Book log contents, continued' }, head({ num: 'book log', stack: ['CONTENTS', ''], ghost: true }));
  if (!visible.length) left.append(el('p', { class: 'empty-line' }, showArchived ? 'nothing archived.' : 'no books yet. add one you are reading now.'));
  const perPage = onePage() ? Infinity : Math.max(4, Math.floor(((bookFrame?.height || 700) - 130) / 40));
  visible.forEach((x, i) => (i < perPage ? left : right).append(indexRow({ folio: pad(i + 1), title: x.title || 'untitled book', by: x.detail, heart: x.liked,
    meta: readMeta(x), strong: x.status === 'reading', onclick: () => openJournal(x) })));
  book.dataset.cover = 'reading';
  book.className = onePage() ? 'book single' : 'book spread';
  book.append(left);
  if (!onePage()) book.append(right);
}
function openJournal(item) { journalId = item.id; surface = 'journal'; render(); }
function addBook() {
  const rows = state.trackers.reading;
  const keys = ['title', 'detail', 'notes', 'firstImpressions', 'summary', 'takeaways', 'finalThoughts', 'started', 'date'];
  let item = rows.find(x => !x.archived && keys.every(k => !x[k]) && !x.liked && x.recommend == null && x.reread == null);
  if (!item) { item = { id: uid(), title: '', detail: '', notes: '', status: 'want to read', date: '' }; rows.push(item); }
  showArchived = false; save(); openJournal(item);
  focusEditable($('.journal-title'));
}
function renderJournal() {
  const item = state.trackers.reading.find(x => x.id === journalId);
  if (!item) { journalId = null; surface = 'reading'; renderReading(); return; }
  const siblings = state.trackers.reading.filter(x => !!x.archived === !!item.archived);
  const index = siblings.indexOf(item);
  const field = (key, cls, name) => editable('div', cls, item[key], '', v => { item[key] = v; save(); }, { multiline: !cls.includes('title'), label: name });
  const section = (key, name, minH, rule = true) => el('div', { class: `section${rule ? ' rule' : ''}${minH > 100 ? ' tall' : ''}` }, label(name), editable('div', 'ruled', item[key], '', v => { item[key] = v; save(); }, { multiline: true, label: name }));
  const left = el('section', { class: 'page', 'aria-label': 'Book journal' });
  const title = editable('h1', 'num title journal-title', item.title, 'a book', v => { item.title = v; save(); }, { label: 'Book title' });
  left.append(head({ num: title, actions: [button(item.liked ? '♥' : '♡', () => { item.liked = !item.liked; save(); render(); }, { class: 'like', 'aria-label': 'Like this book', 'aria-pressed': String(!!item.liked) })] }));
  const yesNo = key => choice([[true, 'yes'], [false, 'no']], item[key], v => { item[key] = item[key] === v ? null : v; save(); render(); }, { 'aria-label': key });
  left.append(el('div', { class: 'facts' },
    el('span', { class: 'label' }, 'author'), field('detail', 'author', 'Author'),
    el('span', { class: 'label' }, 'status'), choice(READ_STATUS.map(s => [s, s]), item.status || 'want to read', v => {
      item.status = v;
      if (v === 'finished' && !item.date) item.date = todayKey();
      if (v === 'reading' && !item.started) item.started = todayKey();
      save(); render();
    }, { 'aria-label': 'Reading status' }),
    el('span', { class: 'label' }, 'dates'), el('span', { class: 'dates' }, dateInput(item.started, v => { item.started = v; save(); }, 'Started on'), el('span', { class: 'ink-3' }, '–'), dateInput(item.date, v => { item.date = v; save(); }, 'Finished on')),
    el('span', { class: 'label' }, 'recommend'), yesNo('recommend'),
    el('span', { class: 'label' }, 'reread'), yesNo('reread')));
  left.append(section('firstImpressions', 'first impressions'), section('summary', 'summary'), section('takeaways', 'takeaways'));
  const right = el('section', { class: 'page', 'aria-label': 'Book journal, final thoughts' });
  const go = step => { journalId = siblings[index + step].id; render(); };
  right.append(head({ num: el('span'), stack: [`BOOK ${pad(index + 1)}`, readMeta(item)], actions: [
    button('‹ previous', () => go(-1), { class: 'quiet', disabled: !siblings[index - 1] }),
    button('next ›', () => go(1), { class: 'quiet', disabled: !siblings[index + 1] }),
    archiveButton(item, () => { item.archived = !item.archived; showArchived = !item.archived; journalId = null; surface = 'reading'; save(); render(); })] }),
  section('finalThoughts', 'final thoughts', 144, false));
  // The notes are real pages: a long journal runs on past this spread.
  const body = el('div', { class: 'flow-body', 'aria-label': 'Notes' });
  right.append(el('div', { class: 'section rule fill' }, label('notes'), body), el('footer', { class: 'page-foot mono turns' }));
  if (onePage()) left.append(el('footer', { class: 'page-foot mono turns' }));
  book.dataset.cover = 'reading';
  book.className = onePage() ? 'book single' : 'book spread';
  flowing = flowBook({ key: `book:${item.id}`, before: [left], items: [{ text: item.notes || '' }],
    commit: (_, v) => { item.notes = v; save(); },
    page: i => i ? flowLeaf((item.title || 'a book').toUpperCase()) : { leaf: right, body } });
}

/* ---------- gratitude: the year in pixels and today ---------- */
const stripes = (bar, dir = 90) => `linear-gradient(${dir}deg, ${bar.map((v, i) => `${v >= 0 ? MOODS[v][1] : '#f5f4ef'} ${i * 20}% ${(i + 1) * 20}%`).join(', ')})`;
function moodPicker(key) {
  const wrap = el('div', { class: 'mood-picker' });
  const brush = (name, color, i) => button(i < 0 ? '' : name, () => { moodBrush = i; render(); },
    { 'aria-label': i < 0 ? name : null, title: i < 0 ? name : null, class: `mood${i < 0 ? ' eraser' : ''}`, style: `--mood:${color}`, 'aria-pressed': String(moodBrush === i) });
  const brushes = el('div', { class: 'moods', role: 'group', 'aria-label': 'Mood brush' },
    MOODS.map(([name, color], i) => brush(name, color, i)), brush('erase', 'transparent', -1));
  const barEl = el('div', { class: 'mood-bar', role: 'group', 'aria-label': 'Mood through the day' });
  const cells = PARTS.map((part, i) => {
    const cell = el('span', { role: 'button', tabindex: 0, 'aria-label': `${part}: ${moodDay(key)[i] >= 0 ? MOODS[moodDay(key)[i]][0] : 'blank'}` });
    const v = moodDay(key)[i];
    if (v >= 0) cell.style.background = MOODS[v][1];
    cell.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); paint(i); render(); } };
    return cell;
  });
  barEl.append(...cells);
  const paint = i => {
    if (i < 0 || i > 4) return;
    const bar = (state.moodBar[key] ||= [-1, -1, -1, -1, -1]);
    if (bar[i] === moodBrush) return;
    bar[i] = moodBrush;
    cells[i].style.background = moodBrush >= 0 ? MOODS[moodBrush][1] : '';
    if (bar.every(v => v < 0)) delete state.moodBar[key];
    save();
  };
  const at = e => Math.floor((e.clientX - barEl.getBoundingClientRect().left) / barEl.offsetWidth * 5);
  barEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    let last = at(e); paint(last);
    // Fill every slot between two pointer positions, however fast the stroke.
    const stroke = ev => { const i = clamp(at(ev), 0, 4); for (let j = Math.min(i, last); j <= Math.max(i, last); j++) paint(j); last = i; };
    trackPointer(e, barEl, { move: stroke, end: () => render(), click: () => render(), cancel: () => render() });
  });
  wrap.append(el('div', { class: 'mood-top' }, label('mood'), brushes),
    barEl, el('div', { class: 'mood-labels mono' }, PARTS.map((p, i) => el('span', {}, phone.matches ? ['morn', 'mid', 'aft', 'eve', 'night'][i] : p))));
  return wrap;
}
const DUSK = 17;
function gratitudeLists(key, { today = true } = {}) {
  const g = gratitudeDay(key);
  const commit = () => save();
  const part = (name, list, count) => el('div', { class: 'part' }, label(name), numberedLines(list, count, commit));
  const mark = name => el('span', { class: 'half-mark' }, icon(name));
  const morning = el('div', { class: 'parts' }, mark('sun'), part('grateful for', g.grateful, 3));
  if (today) morning.append(part('what would make today good', g.today, 2));
  // The evening half is plain paper until five, or until something is written there.
  const dusk = key !== todayKey() || nowHours() >= DUSK || [...g.good, ...g.learned].some(Boolean);
  const evening = el('div', { class: `evening parts${dusk ? ' dusk' : ''}` }, mark('moon'), part('good things today', g.good, 3), part('what i learned', g.learned, 1));
  return [morning, evening];
}
function yearPixels(year, selected) {
  const grid = el('div', { class: 'pixels' }, el('span'));
  for (let m = 0; m < 12; m++) grid.append(el('span', { class: 'm' }, MONTHS[m][0]));
  const today = todayKey();
  for (let d = 1; d <= 31; d++) {
    grid.append(el('span', { class: 'd' }, d === 1 || d % 5 === 0 || d === 31 ? String(d) : ''));
    for (let m = 0; m < 12; m++) {
      const date = new Date(year, m, d);
      if (date.getMonth() !== m) { grid.append(el('span', { class: 'pixel none' })); continue; }
      const k = keyOf(date), bar = state.moodBar[k];
      const cell = button('', () => { bookDay = k; yearView = false; render(); }, { class: `pixel${k === selected ? ' sel' : ''}`, 'aria-label': shortDate(k), disabled: k > today });
      if (bar) cell.style.background = stripes(bar);
      grid.append(cell);
    }
  }
  return grid;
}
// In the day book's spread the day page beside it already carries the date.
function gratitudeToday(key, { dated = true } = {}) {
  return el('section', { class: 'page mood-page flush-bottom', 'aria-label': 'Gratitude today', 'data-place': `gratitude:${key}` },
    dated ? head({ num: bigDate(key) }) : null, moodPicker(key), ...gratitudeLists(key));
}
function renderGratitude() {
  const key = bookDay, date = fromKey(key);
  const yearPage = el('section', { class: 'page', 'aria-label': 'Year in moods' },
    head({ num: String(date.getFullYear()), stack: ['GRATITUDE', 'ONE STRIPE PER PART OF THE DAY'] }), yearPixels(date.getFullYear(), key));
  const today = gratitudeToday(key);
  if (phone.matches) {
    // one month strip right under today's mood; "year view" shows the whole year
    const strip = el('div', { class: 'pixels month-strip' });
    const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= 31; d++) {
      if (d > days) { strip.append(el('span', { class: 'pixel none' })); continue; }
      const k = keyOf(new Date(date.getFullYear(), date.getMonth(), d)), bar = state.moodBar[k];
      const cell = button('', () => { bookDay = k; render(); }, { class: `pixel${k === key ? ' sel' : ''}`, 'aria-label': shortDate(k), disabled: k > todayKey() });
      if (bar) cell.style.background = stripes(bar, 180);
      strip.append(cell);
    }
    today.querySelector('.mood-picker').after(strip);
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', `Moods in ${MONTHS[date.getMonth()]}`);
  }
  book.dataset.cover = 'gratitude';
  if (onePage()) { book.className = 'book single'; book.append(phone.matches && yearView ? yearPage : today); }
  else { book.className = 'book spread'; book.append(yearPage, today); }
}

/* ---------- recipes: contents + a recipe ---------- */
function renderRecipes() {
  const rows = state.trackers.recipes;
  const visible = rows.filter(x => !!x.archived === showArchived);
  const item = visible.find(x => x.id === selection.recipes) || visible[0] || null;
  if (item) selection.recipes = item.id;
  const contents = el('section', { class: 'page', 'aria-label': 'Recipes contents' },
    head({ num: 'recipes', stack: indexStack(String(visible.length)), actions: [archiveToggle(), phone.matches ? null : iconButton('add', 'add recipe', addRecipe)] }));
  if (!visible.length) contents.append(el('p', { class: 'empty-line' }, showArchived ? 'nothing archived.' : 'no recipes yet. the first one goes here.'));
  // One book, one list.
  contents.append(el('div', {}, ...visible.map(r => indexRow({ id: r.id, title: r.title || 'untitled recipe', meta: r.lastMade ? `MADE ${upperDate(r.lastMade)}` : '',
    current: !onePage() && r === item, pen: 'clay', onclick: () => openEntry('recipes', r.id) }))));
  const shop = el('div', { class: 'section' }, label('shopping'));
  todoList(state.shopping, shop, { onChange: save, focusKey: 'shopping' });
  if (state.shopping.some(i => i.done)) shop.append(button('clear checked', () => { for (let i = state.shopping.length - 1; i >= 0; i--) if (state.shopping[i].done) removeTodo(state.shopping, i); save(); render(); }, { class: 'add' }));
  contents.append(shop);

  const page = el('section', { class: 'page', 'aria-label': 'Recipe' });
  if (item) {
    const text = (key, cls, name, multiline = false) => editable('div', cls, item[key], '', v => { item[key] = v; save(); }, { multiline, label: name });
    item.ingredients ||= []; item.method ||= [];
    page.append(head({ num: editable('h1', 'num title', item.title, 'a recipe', v => { item.title = v; save(); liveTitle(item.id, v, 'untitled recipe'); }, { label: 'Recipe title' }),
      actions: [archiveButton(item, () => { item.archived = !item.archived; detail = false; save(); render(); })] }),
    el('div', { class: 'recipe-meta' },
      el('div', {}, el('span', { class: 'label' }, 'serves'), text('serves', '', 'Serves')),
      el('div', {}, el('span', { class: 'label' }, 'time'), text('time', '', 'Time')),
      el('div', {}, el('span', { class: 'label' }, 'last made'), dateInput(item.lastMade, v => { item.lastMade = v; save(); }, 'Last made'))));
    const ingredients = el('div', {}, label('ingredients'));
    todoList(item.ingredients, ingredients, { onChange: save, focusKey: `recipe-${item.id}` });
    const method = el('div', {}, label('method'), numberedLines(item.method, 4, save));
    page.append(el('div', { class: 'recipe-cols' }, ingredients, method),
      el('div', { class: 'section rule fill' }, label('notes'), text('notes', 'ruled writing', 'Notes', true)));
  } else page.append(head({ num: '', ghost: true }), el('p', { class: 'empty-line' }, 'choose a recipe, or add one.'));
  mountPages(contents, page, 'recipes');
}
function addRecipe() {
  const rows = state.trackers.recipes;
  const next = rows.find(x => !x.archived && !x.title && !x.ingredients?.length && !x.method?.some(Boolean) && !x.notes)
    || { id: uid(), title: '', group: '', serves: '', time: '', lastMade: '', ingredients: [], method: [], notes: '' };
  if (!rows.includes(next)) rows.push(next);
  showArchived = false; selection.recipes = next.id; detail = true; save(); render();
  focusEditable($('.head .num.title'));
}

/* ---------- morning pages: two pages of plain lines ---------- */
/* ---------- flowing pages: fixed leaves that writing runs across ---------- */
// Morning pages, idea notes and book journals are real pages: they don't scroll.
// When one is full the words carry on at the top of the next, and an empty page
// pulls them back. ‹ › turn the leaves; + page starts a fresh one.
const Flow = window.DayblockPageFlow;
const leafAt = new Map();   // the leaf each flowing book is open to
let flowing = null;         // the flowing book on the desk now
// A trailing line break only shows with one more after it.
const domText = s => s.endsWith('\n') ? s + '\n' : s;
const slotText = node => node.innerText.replace(/\n$/, '');
function caretIn(node) {
  const sel = getSelection();
  if (!sel.rangeCount || !node.contains(sel.anchorNode)) return null;
  const r = document.createRange();
  r.selectNodeContents(node); r.setEnd(sel.anchorNode, sel.anchorOffset);
  return r.toString().length;
}
function placeCaret(node, n) {
  node.focus({ preventScroll: true });
  const t = node.firstChild, r = document.createRange();
  if (t?.nodeType === 3) r.setStart(t, Math.min(n, t.length)); else r.setStart(node, 0);
  r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
// A plain leaf that continues the writing: a small running head, the lines, a foot.
function flowLeaf(running) {
  const body = el('div', { class: 'flow-body' });
  return { leaf: el('section', { class: 'page flow-leaf' }, el('header', { class: 'head running mono' }, running), body, el('footer', { class: 'page-foot mono turns' })), body };
}
// items: the entries that run through the book, [{ text, head }], in order.
// before: leaves that stay put ahead of the writing (an index, a facts page).
// page(i) → { leaf, body, decorate?(i, n, pieces) } builds writing page i; the
// writing goes in body. heading(item) is the line an entry starts under.
// Leaves with a footer.turns get ‹ back, more › and + page in it.
function flowBook({ key, before = [], items, commit, page, min = 1, start = 0, slotClass = 'ruled writing',
  heading = () => null, placeholder = () => '', addPages = true, host = book, onTurn = null, facing = false }) {
  const per = onePage() ? 1 : 2;
  const built = [];
  let pages = [], at = leafAt.get(key) ?? start, composing = false, shown = null;
  const mirror = el('div', { 'aria-hidden': 'true' });
  host.classList.add('flowing');
  host.append(...before, mirror);
  const pageOf = i => {
    if (built[i]) return built[i];
    const b = built[i] = { ...page(i), slots: [], sig: null };
    b.leaf.classList.add('flow-leaf', 'off');
    b.leaf.dataset.place ||= `${key}:${i}`;
    mirror.before(b.leaf);
    return b;
  };
  const where = slot => {
    for (let i = 0; i < pages.length; i++) { const q = built[i]?.slots.indexOf(slot); if (q >= 0) return { i, q }; }
    return null;
  };
  // The mirror is laid out like the page's body; its pieces count as editable
  // so phones size their type the same.
  const fits = (i, pieces) => {
    const { body } = pageOf(i);
    mirror.className = `${body.className} flow-mirror`;
    mirror.style.width = `${body.clientWidth}px`;
    mirror.replaceChildren(...pieces.flatMap(p => [p.head ? heading(p.item) : null, el('div', { class: `${slotClass} piece`, contenteditable: 'false' }, domText(p.text))]).filter(Boolean));
    return mirror.scrollHeight <= body.clientHeight + 1;
  };
  const firstOf = (i, q) => { const p = pages[i][q]; return p.seg === 0 && !pages.slice(0, i).some(pg => pg.some(x => x.item === p.item)) && pages[i].findIndex(x => x.item === p.item) === q; };
  function fill(i) {
    const b = pageOf(i), list = pages[i];
    const sig = list.map(p => `${p.item}:${p.head}`).join('|');
    if (b.sig !== sig) {
      b.sig = sig;
      b.slots = list.map(() => bind(el('div', { class: `${slotClass} piece` })));
      b.body.replaceChildren(...list.flatMap((p, q) => [p.head ? heading(p.item) : null, b.slots[q]]).filter(Boolean));
    }
    list.forEach((p, q) => {
      const slot = b.slots[q];
      slot.dataset.placeholder = !p.text && firstOf(i, q) ? placeholder(p.item) : '';
      if (slot.textContent !== domText(p.text)) slot.textContent = domText(p.text);
    });
  }
  const leaves = () => [...before, ...built.slice(0, pages.length).map(b => b.leaf)];
  function layout(from = 0) {
    const keep = pages.slice(0, Math.max(0, from));
    pages = Flow.paginate(items, fits, { min, keep });
    // A last left-hand page gets its ruled facing page too.
    if (facing && pages.length % per) pages = Flow.paginate(items, fits, { min: pages.length + 1, keep });
    built.splice(pages.length).forEach(b => b.leaf.remove());
    pages.forEach((_, i) => { fill(i); built[i].leaf.classList.toggle('last-leaf', i === pages.length - 1); });
    mirror.replaceChildren();
    show();
    placeStickers();
  }
  function show() {
    const all = leaves();
    at = Math.max(0, Math.min(Math.floor(at / per) * per, Math.ceil(all.length / per) * per - per));
    leafAt.set(key, at);
    all.forEach((leaf, i) => leaf.classList.toggle('off', i < at || i >= at + per));
    const was = shown;
    shown = { at, count: all.length };
    if (onTurn && (was?.at !== at || was?.count !== all.length)) onTurn(was && was.at !== at ? all[at > was.at ? at : Math.min(at + per, all.length) - 1] : null, at > (was?.at ?? 0) ? 1 : -1);
    const n = pages.length;
    built.slice(0, n).forEach((b, i) => b.decorate?.(i, n, pages[i]));
    // Feet marked .turns carry the page turns: back on the first leaf showing,
    // more on the last, and + page at the very end.
    all.forEach((leaf, li) => {
      const foot = leaf.querySelector(':scope > footer.turns');
      if (!foot) return;
      const i = li - before.length, first = li === at, last = li === Math.min(at + per, all.length) - 1;
      foot.replaceChildren(
        el('span', {}, first && at > 0 ? button('‹ back', () => turn(-1), { class: 'quiet' }) : null),
        el('span', { class: 'folio' }, i >= 0 && all.length > per ? String(i + 1) : ''),
        el('span', { class: 'turn-next' }, last && li < all.length - 1 ? button('more ›', () => turn(1), { class: 'quiet' }) : null,
          addPages && li === all.length - 1 ? button('+ page', addPage, { class: 'quiet' }) : null));
    });
  }
  function turn(direction) {
    const next = at + direction * per;
    if (next < 0 || next >= leaves().length) return false;
    at = next; show(); sfx('page');
    return true;
  }
  function toEnd() { at = Infinity; show(); }
  function place(item, offset) {
    const { p, q, local } = Flow.locate(pages, item, offset);
    const li = before.length + p;
    if (li < at || li >= at + per) { at = li; show(); sfx('page'); }
    placeCaret(pageOf(p).slots[q], local);
  }
  function change(item, next, caret) {
    items[item].text = next; commit(item, next);
    layout(); place(item, caret);
  }
  function addPage() {
    const last = items.length - 1;
    change(last, items[last].text + '\f', items[last].text.length + 1);
  }
  function bind(slot) {
    slot.contentEditable = 'plaintext-only';
    if (slot.contentEditable !== 'plaintext-only') slot.contentEditable = 'true';
    slot.setAttribute('role', 'textbox'); slot.setAttribute('aria-multiline', 'true');
    const reflow = () => {
      const pos = where(slot);
      if (!pos) return;
      const { i, q } = pos, piece = pages[i][q] = { ...pages[i][q], text: slotText(slot) };
      const caret = Flow.offsetOf(pages, i, q, Math.min(caretIn(slot) ?? 0, piece.text.length));
      items[piece.item].text = Flow.join(pages, piece.item); commit(piece.item, items[piece.item].text);
      layout(i - 1);
      const now = Flow.locate(pages, piece.item, caret);
      if (pageOf(now.p).slots[now.q] !== slot || caretIn(slot) !== now.local) place(piece.item, caret);
    };
    slot.addEventListener('input', e => { if (!composing && !e.isComposing) reflow(); });
    slot.addEventListener('compositionstart', () => { composing = true; });
    slot.addEventListener('compositionend', () => { composing = false; reflow(); });
    slot.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); slot.blur(); return; }
      // Backspace at the top of a page reaches back onto the one before it.
      const pos = where(slot);
      if (e.key !== 'Backspace' || !pos || !getSelection().isCollapsed || caretIn(slot) !== 0) return;
      const { item } = pages[pos.i][pos.q], g = Flow.offsetOf(pages, pos.i, pos.q, 0);
      e.preventDefault();
      if (g > 0) change(item, items[item].text.slice(0, g - 1) + items[item].text.slice(g), g - 1);
    });
    // An empty page after unfinished writing sends the pen back to where it stopped.
    slot.addEventListener('focus', () => {
      const pos = where(slot);
      if (!pos || pages[pos.i][pos.q].text) return;
      const { item } = pages[pos.i][pos.q], end = Flow.locate(pages, item, items[item].text.length);
      if (end.p !== pos.i || end.q !== pos.q) queueMicrotask(() => place(item, items[item].text.length));
    });
    return slot;
  }
  // Lay out once the book has its size, before anything is drawn.
  pageOf(0);
  queueMicrotask(() => { if (mirror.isConnected) layout(); });
  // Whether there is a page to turn to that way.
  const can = direction => at + direction * per >= 0 && at + direction * per < leaves().length;
  return { turn, toEnd, can };
}

/* ---------- morning pages: one book of mornings, one after another ---------- */
// Every written morning, and today's, runs on from the one before under a small
// date line, so there are no half-empty pages between them.
const morningWritten = k => words((state.morningPages[k]?.pages || []).join(' ')) > 0;
const dayMark = k => { const d = fromKey(k); return `${DOW[d.getDay()]} · ${mon3(d)} ${d.getDate()}${d.getFullYear() !== new Date().getFullYear() ? `, ${d.getFullYear()}` : ''}`.toUpperCase(); };
function morningStats(k) {
  const mp = state.morningPages[k] || {};
  const total = words((mp.pages || []).join(' '));
  const minutes = mp.startedAt && mp.lastAt ? Math.max(1, Math.round((new Date(mp.lastAt) - new Date(mp.startedAt)) / 60000)) : 0;
  return [mp.startedAt ? fmtClock(new Date(mp.startedAt)) : '', total ? `${total} WORDS${minutes ? ` · ${minutes} MIN` : ''}` : ''].filter(Boolean).join(' · ');
}
function renderMorning() {
  const today = todayKey();
  book.dataset.cover = 'morning';
  book.className = onePage() ? 'book single' : 'book spread';
  const days = Object.keys(state.morningPages).filter(k => k !== today && morningWritten(k)).sort();
  if (today >= (days[days.length - 1] || '')) days.push(today);
  const items = days.map(k => ({ key: k, head: true, text: (state.morningPages[k]?.pages || []).filter(Boolean).join('\n\n') }));
  flowing = flowBook({
    key: 'morning-book', items, min: onePage() ? 1 : 2, start: Infinity, slotClass: 'ruled morning-text', addPages: false,
    heading: i => el('div', { class: `day-mark mono${days[i] === today ? ' today' : ''}`, 'data-day': days[i] },
      el('span', {}, dayMark(days[i])), el('span', { class: 'count' }, morningStats(days[i]))),
    commit: (i, text) => {
      const k = days[i], mp = morningDay(k), now = new Date().toISOString();
      mp.pages = [text];
      if (k === today) { mp.startedAt ||= now; mp.lastAt = now; }
      save();
      book.querySelectorAll(`.day-mark[data-day="${k}"] .count`).forEach(n => { n.textContent = morningStats(k); });
    },
    page: i => {
      const num = el('h1', { class: 'num' }), dow = el('span'), month = el('span');
      const body = el('div', { class: 'flow-body' });
      const leaf = el('section', { class: 'page', 'aria-label': 'Morning pages' },
        head({ num, stack: [dow, month] }), body, el('footer', { class: 'page-foot mono turns' }));
      return {
        leaf, body,
        // Each page is headed by the morning it opens on.
        decorate(i, n, list) {
          const k = days[list[0].item], d = fromKey(k);
          num.textContent = String(d.getDate()); num.classList.toggle('today', k === today);
          dow.textContent = WEEKDAYS[d.getDay()]; month.textContent = otherMonth(k);
        },
      };
    },
  });
}

// One day's morning in the day book. The same words as in the morning pages
// notebook, laid across facing pages: when one is full, the pen moves to the next.
function dayMorning(key, host, { onTurn, opens }) {
  const stats = el('span', { class: 'count' }, morningStats(key).toLowerCase());
  return flowBook({
    host, onTurn, key: `daybook-morning:${key}`, min: onePage() ? 1 : 2, slotClass: 'ruled morning-text', addPages: false, facing: true,
    items: [{ text: (state.morningPages[key]?.pages || []).filter(Boolean).join('\n\n') }],
    commit: (_, text) => {
      const mp = morningDay(key), now = new Date().toISOString();
      mp.pages = [text]; mp.startedAt ||= now; mp.lastAt = now;
      save();
      stats.textContent = morningStats(key).toLowerCase();
      host.closest('.binder').querySelector('.divider-tabs i').classList.toggle('written', words(text) > 0);
    },
    page: i => {
      const body = el('div', { class: 'flow-body' });
      const leaf = el('section', { class: 'page', 'aria-label': `Morning pages, page ${i + 1}`, 'data-place': `morning:${key}:${i}` },
        i ? null : head({ num: bigDate(key), actions: [stats] }), body, el('footer', { class: 'page-foot mono turns' }));
      return { leaf: i ? leaf : opens(leaf), body };
    },
  });
}

/* ---------- day book: a binder of today's pages from the real books ---------- */
let daybookAt = 'morning'; // the section the binder is open to
let daybookFlip = '';
let daybookChunks = [];    // the spreads (or single pages) as last laid out
// ‹ and › turn to the previous or next spread; the day book only has a few pages.
function flipDayBook(direction) {
  if (daybookAt === 'morning' && flowing?.turn(direction)) return;
  const at = daybookChunks.findIndex(c => c.includes(daybookAt));
  const next = daybookChunks[at + direction];
  if (!next) return;
  // Paging back into the morning lands on its last page, not its first.
  if (next[0] === 'morning') leafAt.set(`daybook-morning:${bookDay}`, Infinity);
  daybookFlip = direction > 0 ? 'flip-next' : 'flip-prev';
  daybookAt = next[0]; render();
}
function renderDayBook() {
  const key = bookDay, pages = state.settings.dayBook;
  const mp = state.morningPages[key];
  const done = { morning: !!mp && words(mp.pages.join(' ')) > 0, schedule: dayData(key).blocks.length > 0, mood: !!state.moodBar[key] || gratitudeDay(key).grateful.some(Boolean) };
  // Morning pages have as many pages as the writing needs. The rest follow two to
  // a spread, or one at a time on a single page, and a lone last page stands by itself.
  const rest = [pages.schedule && 'day', pages.mood && 'mood'].filter(Boolean);
  const order = [pages.morning && 'morning', ...rest].filter(Boolean);
  const per = onePage() ? 1 : 2;
  const chunks = pages.morning ? [['morning']] : [];
  for (let i = 0; i < rest.length; i += per) chunks.push(rest.slice(i, i + per));
  let at = chunks.findIndex(c => c.includes(daybookAt));
  if (at < 0) { at = 0; daybookAt = order[0]; }
  daybookChunks = chunks;
  const flipTo = id => {
    const to = chunks.findIndex(c => c.includes(id));
    if (to < 0 || to === at) return;
    daybookFlip = to > at ? 'flip-next' : 'flip-prev';
    daybookAt = id; render();
  };
  const surfaceEl = el('div', { class: 'binder-surface' });
  if (!order.length) { surfaceEl.append(el('p', { class: 'empty-line', style: 'width:min(1180px,100%);margin:0 auto' }, 'choose the day book pages in settings.')); book.className = 'book binder-host'; delete book.dataset.cover; book.append(surfaceEl); return; }
  // One set of tabs: where you are, and a dot that fills once a page has been written.
  const tabs = [[phone.matches ? 'morning' : 'morning pages', BOOKS.morning.cover, 'morning', done.morning], ['day', BOOKS.planner.cover, 'day', done.schedule], ['gratitude', BOOKS.gratitude.cover, 'mood', done.mood]]
    .filter(([, , id]) => order.includes(id));
  // The binder holds the books' own pages, at the planner's paper size.
  // A small arrow in the corner opens the book a page belongs to.
  const opens = (page, name, go) => { page.append(button([el('span', {}, name), '↗'], go, { class: 'open-book', 'aria-label': `Open ${name}`, title: `open ${name}` })); return page; };
  const shown = chunks[at];
  const morning = shown[0] === 'morning';
  const leaves = morning ? [] : shown.map(id => {
    if (id === 'day') return opens(renderDayPage(key, { mini: shown.length === 1 }), 'planner', () => setMode('day', key));
    return opens(gratitudeToday(key, { dated: shown.length === 1 }), 'gratitude', () => { surface = 'gratitude'; render(); });
  });
  const lone = morning ? per === 1 : leaves.length === 1;
  const binder = el('div', { class: `binder${lone && per === 2 ? ' half' : ''}` },
    el('div', { class: 'divider-tabs', role: 'tablist', 'aria-label': 'Day book sections' },
      tabs.map(([name, c, id, written]) => button([el('i', { class: written ? 'written' : '' }), name], () => flipTo(id), { role: 'tab', style: `--tab-c:${c}`, 'aria-label': written ? `${name}, written` : name, 'aria-selected': String(shown.includes(id)), 'aria-current': String(shown.includes(id)) }))),
    el('div', { class: `binder-leaves${lone ? ' one' : ''} ${daybookFlip}` }, ['18%', '50%', '82%'].map(top => el('span', { class: 'ring', style: `top:${top}` })), leaves));
  if (morning) flowing = dayMorning(key, binder.querySelector('.binder-leaves'), {
    opens: page => opens(page, 'morning pages', () => { surface = 'morning'; render(); }),
    // A page turned inside the morning swings over the rings like any other.
    onTurn(leaf, direction) {
      renderBar();
      if (!leaf || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const next = direction > 0 && per === 2;
      leaf.style.transformOrigin = next ? 'right center' : 'left center';
      leaf.animate([{ transform: `rotateY(${next ? 88 : -88}deg)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.3, .7, .2, 1)' });
    },
  });
  daybookFlip = '';
  surfaceEl.append(binder);
  book.className = 'book binder-host';
  delete book.dataset.cover;
  book.append(surfaceEl);
}

/* ================= the shelf and the sticky file ================= */
const shelfEl = $('#shelf');
function openBook(kind) {
  closeStack();
  detail = false; journalId = null; showArchived = false; yearView = false;
  if (kind === 'planner') { unfoldNext = !onePage() && state.settings.mode === 'day'; surface = 'planner'; }
  else { surface = kind; if (['gratitude', 'morning', 'daybook'].includes(kind)) bookDay = todayKey(); }
  sfx('open'); render();
}
function renderShelf() {
  shelfEl.replaceChildren();
  const pile = el('div', { class: 'pile' });
  const wide = phone.matches ? 30 : 0;
  for (const kind of PILE) {
    if (!state.shelf[kind]) continue;
    const b = BOOKS[kind];
    pile.append(button(el('span', { class: 'tag' }, b.name), () => openBook(kind),
      { class: `spine${kind === 'daybook' ? ' binder-spine' : ''}`, style: `--cover:${b.cover};--w:${b.w + wide}px`, 'aria-label': `Open ${b.name}` }));
  }
  shelfEl.append(el('h1', { class: 'shelf-title mono' }, 'dayblock'), pile, stickyFile());
}
function noteTint(note) { return note.dest === 'catchall' ? 'color-mix(in srgb, #fbea7e 55%, white)' : `color-mix(in oklch, var(--pen-${BOOKS[note.dest]?.pen || 'bone'}) 62%, rgba(255,255,255,.72))`; }
function stickyFile() {
  const file = el('div', { class: 'file' });
  const recent = state.quickNotes.slice(-5).reverse();
  recent.forEach((note, i) => file.append(el('span', { class: `peek${note.dest === 'catchall' ? ' clear' : ''}`, style: `--b:${-20 + (4 - i) * 3};--x:${8 + i * 2};--w:${134 - i * 4};--z:${100 - i};--r:${[-1.5, 1.2, -.8, 1.6, -1][i]}deg;--tint:${noteTint(note)}` })));
  const front = button(el('span', { class: 'tag' }, 'stickies'), () => {
    if (state.quickNotes.length) { openStack(); return; }
    file.querySelector('.file-note')?.remove();
    const msg = el('span', { class: 'file-note', role: 'status' }, 'no quick notes yet');
    file.after(msg);
    setTimeout(() => msg.remove(), 2200);
  }, { class: 'file-front', 'aria-label': `Sticky file, ${state.quickNotes.length} notes` });
  file.append(front);
  const wrap = el('div', { style: 'position:relative;display:flex;flex-direction:column;align-items:center' }, file);
  return wrap;
}

/* ---------- the stack: every quick note, oldest at the top ---------- */
const stackEl = $('#stickyStack');
let stackSel = null;
const noteAt = iso => {
  const d = new Date(iso), k = keyOf(d), today = todayKey();
  if (k === today) return fmtClock(d);
  if (k > addDays(today, -7)) return DOW[d.getDay()];
  return upperDate(k);
};
function whereOf(note) {
  if (note.sorting) return 'sorting…';
  if (note.dest === 'catchall') return '';
  const at = Number.isFinite(note.time) && note.section === 'time block' ? `${fmtTime(note.time)} ${note.time < 12 ? 'AM' : 'PM'}` : '';
  const count = note.ref?.items?.length;
  const when = count ? [repeatLabel(note), at, `${count} ${count === 1 ? 'DAY' : 'DAYS'}`].filter(Boolean).join(' · ')
    : note.date ? [dayLabel(note.date), at].filter(Boolean).join(' · ') : '';
  return [BOOKS[note.dest].name, note.section, when.toLowerCase()].filter(Boolean).join(' · ');
}
// "every wed until dec 31", "every other day from sep 24"
function repeatLabel(note) {
  const r = note.repeat;
  if (!r) return '';
  const every = r.interval > 1 ? (r.interval === 2 ? 'every other' : `every ${r.interval}`) : 'every';
  const what = r.frequency === 'daily' ? 'day' : r.frequency === 'monthly' ? 'month' : r.weekdays?.length ? r.weekdays.join(', ') : 'week';
  const last = note.ref?.items?.at(-1)?.day;
  return `${every} ${what}${last ? ` until ${shortDate(last)}` : ''}`;
}
function linkOf(note) {
  if (note.dest === 'planner') return `open ${dayLabel(note.date || todayKey()).toLowerCase()} ↗`;
  if (note.dest === 'catchall') return '';
  return `open ${BOOKS[note.dest].name} ↗`;
}
function openFiled(note) {
  closeStack(true);
  const ref = note.ref || {};
  detail = false; showArchived = false; journalId = null;
  if (note.dest === 'planner') { surface = 'planner'; state.settings.mode = 'day'; cursor = note.date || todayKey(); }
  else if (note.dest === 'ideas') { surface = 'ideas'; if (ref.id) { selection.ideas = ref.id; detail = true; } }
  else if (note.dest === 'reading') { if (ref.id && state.trackers.reading.some(x => x.id === ref.id)) { journalId = ref.id; surface = 'journal'; } else surface = 'reading'; }
  else if (note.dest === 'recipes') { surface = 'recipes'; if (ref.kind === 'recipe') { selection.recipes = ref.id; detail = true; } }
  else { surface = note.dest; bookDay = note.date || todayKey(); }
  render();
}
function openStack() {
  stackSel = null;
  stackEl.hidden = false;
  stackEl.classList.remove('closing');
  renderStack();
  const scroller = stackEl.querySelector('.stack-scroll');
  requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; });
}
function closeStack(instant = false) {
  if (stackEl.hidden) return;
  if (instant) { stackEl.hidden = true; return; }
  stackEl.classList.add('closing');
  setTimeout(() => { stackEl.hidden = true; stackEl.classList.remove('closing'); if (surface === 'shelf') render(); }, 480);
}
const MOVES = Object.entries(Q.DESTS).flatMap(([book, d]) => book === 'catchall' ? [] : d.sections.map(section => [`${book}|${section}`, `${d.name} · ${section}`]));
function renderStack() {
  const notes = [...state.quickNotes].sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  const last = notes.length - 1;
  const sel = stackSel ?? last;
  const PK = 64, H = 150, OPEN = 172;
  const extra = sel < last ? OPEN - PK : OPEN - H;
  const inner = el('div', { class: 'stack-inner', style: `height:${Math.max(0, last) * PK + OPEN + 20 + (sel < last ? extra - (OPEN - H) : 0)}px` });
  notes.forEach((note, i) => {
    const open = i === sel, filed = note.dest !== 'catchall';
    const card = el('article', { class: `stack-card${filed ? '' : ' unsorted'}${open ? ' open' : ''}${note.done ? ' done' : ''} hl-${BOOKS[note.dest]?.pen || 'bone'}`,
      style: `top:${i * PK + (i > sel ? extra : 0)}px;height:${open ? OPEN : H}px;z-index:${i + 1};--r:${open ? 0 : [-.6, .5, -.3, .7, -.5, .4][i % 6]}deg`,
      tabindex: 0, 'aria-label': `Quick note: ${note.original}` });
    card.onclick = e => { if (e.target.closest('button, select')) return; stackSel = open ? null : i; renderStack(); };
    card.onkeydown = e => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card.click(); } };
    const changed = filed && note.stored.trim().toLowerCase() !== note.original.trim().toLowerCase();
    const move = el('select', { 'aria-label': filed ? 'Move to another book' : 'File in a book' }, el('option', { value: '' }, filed ? 'move' : 'file in…'), MOVES.map(([v, t]) => el('option', { value: v }, t)));
    move.onchange = () => { const [bookKey, section] = move.value.split('|'); if (bookKey) moveNote(note, bookKey, section); };
    const actions = [move];
    if (filed) actions.push(button('take back out', () => restoreNote(note)));
    else {
      actions.push(iconButton('check', note.done ? 'not done after all' : 'done', () => { note.done = !note.done; sfx(note.done ? 'tick' : 'untick'); save(); renderStack(); }, { 'aria-pressed': String(!!note.done) }));
      if (canSort()) actions.push(button('sort', () => sortNote(note)));
    }
    actions.push(el('span', { class: 'grow' }), iconButton('trash', filed ? 'throw the sticky away, its entry stays' : 'throw away', () => deleteQuickNote(note)));
    card.append(el('div', { class: 'stack-top' }, el('span', { class: 'stack-text' }, note.original), el('span', { class: 'stack-at' }, noteAt(note.at))),
      el('div', { class: 'stack-meta' },
        whereOf(note) ? el('div', { class: 'stack-line' }, filed ? button(`${whereOf(note)} ↗`, () => openFiled(note), { class: 'open-link', title: linkOf(note).replace(' ↗', '') }) : whereOf(note),
          changed ? el('span', { class: 'saved' }, `as “${note.stored}”`) : null) : null,
        el('div', { class: 'stack-line stack-actions' }, actions)));
    inner.append(card);
  });
  const scroll = el('div', { class: 'stack-scroll' }, notes.length ? inner : el('p', { class: 'stack-empty' }, 'no quick notes yet'));
  let ty = 0;
  scroll.addEventListener('wheel', e => { if (e.deltaY < -8 && scroll.scrollTop <= 0) closeStack(); }, { passive: true });
  scroll.addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, { passive: true });
  scroll.addEventListener('touchmove', e => { if (scroll.scrollTop <= 0 && e.touches[0].clientY - ty > 60) closeStack(); }, { passive: true });
  const top = stackEl.querySelector('.stack-scroll')?.scrollTop;
  stackEl.replaceChildren(button('‹ shelf', () => closeStack(), { class: 'stack-handle', 'aria-label': 'Put stickies back' }), scroll);
  if (top != null) scroll.scrollTop = top;
}

/* ================= stickers: peel one off the sheet, press it onto a page ================= */
// Kyra's critters. Each placed sticker remembers its page and where on it, as a
// fraction of the page, so it stays put across screen sizes.
const STICKERS = [
  ['toast', 'bear with buttered toast'], ['coffee', 'otter with a big coffee'], ['noodles', 'bear eating noodles'], ['baking', 'beaver baking cookies'], ['boba', 'bear with boba'],
  ['work', 'koala at a laptop'], ['focus', 'koala at a desk'], ['meeting', 'otters in a meeting'], ['study', 'squirrel with a book'], ['hello', 'otter saying hi'],
  ['groceries', 'beaver with groceries'], ['shopping', 'cat with a tote bag'], ['cleaning', 'beaver sweeping'], ['laundry', 'bear in the laundry'], ['plants', 'otter watering a plant'],
  ['movie', 'raccoon watching a movie'], ['music', 'friends sharing headphones'], ['bike', 'squirrel on a bike'], ['lift', 'koala lifting'], ['stretch', 'koala stretching'],
  ['strawberry', 'otter with a strawberry'], ['acorn', 'squirrel with an acorn'], ['stump', 'beaver by a stump'], ['bedtime', 'bear in bed'], ['moon', 'koala asleep on the moon'],
];
const stickerSrc = art => `./stickers/${art}.webp`;
const stickerName = art => STICKERS.find(([a]) => a === art)?.[1] || 'sticker';
const stickerEl_ = $('#stickerSheet');
// Pages without a place of their own (week, month, recipes…) are known by where they sit.
function pagePlace(page, i) {
  if (page.dataset.place) return page.dataset.place;
  const where = surface === 'planner' ? `${state.settings.mode}:${cursor}` : surface === 'recipes' ? selection.recipes || '' : surface === 'gratitude' ? (yearView ? 'year' : bookDay) : '';
  return (page.dataset.place = `${surface}:${where}:${i}`);
}
// When writing takes fewer pages than it did, a sticker from a page that is gone
// waits on the last one. It keeps its own page, and goes back if the page returns.
function beyond(place, last) {
  const cut = last.lastIndexOf(':') + 1;
  return place.startsWith(last.slice(0, cut)) && /^\d+$/.test(place.slice(cut)) && +place.slice(cut) > +last.slice(cut);
}
function placeStickers() {
  book.querySelectorAll('.page').forEach((page, i) => {
    const place = pagePlace(page, i);
    page.querySelectorAll(':scope > .sticker').forEach(n => n.remove());
    // The end of the paper, before any sticker is on it: none may hang past it.
    const end = Math.max(page.scrollHeight, page.clientHeight) - 32;
    const here = s => s.place === place || (page.classList.contains('last-leaf') && beyond(s.place, place));
    for (const s of state.stickers) if (here(s)) {
      const node = stuckSticker(s);
      if (s.y * page.clientHeight > end) node.style.top = `${end}px`;
      page.append(node);
    }
  });
}
// A sticker's size is kept as a multiple of the usual one. None saved means 1.
const STICKER_MIN = .55, STICKER_MAX = 3;
const stickerSize = s => clamp(+s?.size || 1, STICKER_MIN, STICKER_MAX);
let pickedSticker = null;   // the one whose corner is showing, by id
function stuckSticker(s) {
  const node = el('div', { class: `sticker${pickedSticker === s.id ? ' picked' : ''}`, 'data-id': s.id, style: `left:${s.x * 100}%;top:${s.y * 100}%;--r:${s.r}deg;--size:${stickerSize(s)}`, title: 'drag to move · pull the corner to resize · drag off the book to peel it off' },
    el('img', { src: stickerSrc(s.art), alt: stickerName(s.art), draggable: 'false' }),
    el('button', { type: 'button', class: 'sticker-corner', 'aria-label': `Resize ${stickerName(s.art)}`, onkeydown(e) {
      const step = { ArrowUp: 1.1, ArrowRight: 1.1, ArrowDown: 1 / 1.1, ArrowLeft: 1 / 1.1 }[e.key], live = state.stickers.find(x => x.id === s.id);
      if (!step || !live) return;
      e.preventDefault(); e.stopPropagation();
      live.size = +clamp(stickerSize(live) * step, STICKER_MIN, STICKER_MAX).toFixed(3); node.style.setProperty('--size', live.size); save();
    } }));
  node.addEventListener('pointerdown', e => e.target.closest('.sticker-corner') ? sizeSticker(e, s, node) : dragSticker(e, { art: s.art, from: s, origin: node }));
  return node;
}
// The corner follows the pointer: twice as far from the middle is twice the size.
function sizeSticker(e, s, node) {
  if (e.button > 0) return;
  e.preventDefault(); e.stopPropagation();
  const box = node.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  const reach = ev => Math.max(1, Math.hypot(ev.clientX - cx, ev.clientY - cy));
  const from = reach(e), was = stickerSize(s);
  let size = was;
  node.classList.add('sizing');
  const move = ev => { size = clamp(was * reach(ev) / from, STICKER_MIN, STICKER_MAX); node.style.setProperty('--size', size); };
  const up = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    node.classList.remove('sizing');
    if (ev.type === 'pointercancel') { node.style.setProperty('--size', was); return; }
    // A sync may have swapped the saved sticker for a new object meanwhile.
    const live = state.stickers.find(x => x.id === s.id);
    if (live && size !== was) { live.size = +size.toFixed(3); save(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function pickSticker(id) {
  pickedSticker = id;
  book.querySelectorAll('.sticker').forEach(n => n.classList.toggle('picked', !!id && n.dataset.id === id));
}
function dragSticker(e, { art, from = null, origin }) {
  if (e.button > 0) return;
  e.preventDefault();
  const r = from ? from.r : Math.round(Math.random() * 18 - 9);
  const size = stickerSize(from);
  const ghost = el('div', { class: 'sticker ghost', style: `--r:${r}deg;--size:${size}` }, el('img', { src: stickerSrc(art), alt: '', draggable: 'false' }));
  const start = { x: e.clientX, y: e.clientY };
  let moved = false;
  const follow = ev => { ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; };
  // A placed sticker only lifts once it is really dragged; a sheet sticker peels at once.
  const lift = () => {
    if (moved) return;
    moved = true;
    follow(start);
    document.body.append(ghost);
    if (origin && from) origin.style.visibility = 'hidden';
    stickerEl_.classList.add('dragging');
    sfx('peel');
  };
  if (!from) lift();
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
    lift(); follow(ev);
  };
  const up = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    stickerEl_.classList.remove('dragging');
    // A tap shows the corner, for screens with no pointer to hover.
    if (!moved) { if (from && ev.type === 'pointerup') pickSticker(from.id); return; }
    const page = ev.type === 'pointerup' && document.elementsFromPoint(ev.clientX, ev.clientY)
      .map(n => n.closest?.('.page[data-place]')).find(p => p && book.contains(p) && !p.classList.contains('off'));
    if (page) {
      const box = page.getBoundingClientRect();
      const edge = (ghost.offsetWidth || 60) / 2;
      const half = Math.min(.5, edge / Math.max(1, page.clientWidth)), halfY = edge / Math.max(1, page.clientHeight);
      const x = clamp((ev.clientX - box.left) / page.clientWidth, half, 1 - half);
      const y = clamp((ev.clientY - box.top + page.scrollTop) / page.clientHeight, halfY, Math.max(halfY, page.scrollHeight / page.clientHeight - halfY));
      const s = from || { id: uid(), art };
      Object.assign(s, { place: page.dataset.place, x: +x.toFixed(4), y: +y.toFixed(4), r });
      if (!from) state.stickers.push(s);
      save(); ghost.remove(); placeStickers(); sfx('stick');
      book.querySelectorAll('.page:not(.off) > .sticker').forEach(n => { if (n.style.left === `${s.x * 100}%` && n.style.top === `${s.y * 100}%`) n.classList.add('landing'); });
      return;
    }
    if (from) {
      // Dropped off the book: the sticker comes off.
      state.stickers = state.stickers.filter(x => x !== from);
      save(); origin?.remove(); sfx('rustle');
      ghost.classList.add('gone'); setTimeout(() => ghost.remove(), 260);
      return;
    }
    // A fresh sticker let go of off the paper goes back on its sheet.
    const home = origin?.getBoundingClientRect();
    if (home) { ghost.classList.add('home'); ghost.style.left = `${home.left + home.width / 2}px`; ghost.style.top = `${home.top + home.height / 2}px`; }
    setTimeout(() => ghost.remove(), 240);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function openStickers() {
  closePopover(); closeQuickNote();
  stickerEl_.replaceChildren(
    el('div', { class: 'sheet-grid' }, STICKERS.map(([art, name]) => {
      const cell = el('button', { type: 'button', class: 'sheet-sticker', 'aria-label': `${name}: drag onto a page` }, el('img', { src: stickerSrc(art), alt: '', draggable: 'false' }));
      cell.addEventListener('pointerdown', e => dragSticker(e, { art, origin: cell }));
      return cell;
    })));
  stickerEl_.hidden = false;
  sfx('rustle');
}
function closeStickers() { stickerEl_.hidden = true; }
// A tap anywhere off the sheet puts it away.
document.addEventListener('pointerdown', e => {
  if (!stickerEl_.hidden && !stickerEl_.contains(e.target) && !e.target.closest?.('.sticker-pill, .sticker')) closeStickers();
});
document.addEventListener('pointerdown', e => { if (pickedSticker && !e.target.closest?.('.sticker')) pickSticker(null); });
const toggleStickers = () => (stickerEl_.hidden ? openStickers() : closeStickers());

/* ---------- quick note: a clear sticky from the bottom bar ---------- */
const quickEl = $('#quickNote'), quickText = $('#quickText'), quickPut = $('#quickPut');
function openQuickNote() {
  closePopover();
  closeStickers();
  quickEl.hidden = false;
  document.body.classList.add('noting');
  sfx('rustle');
  quickText.value = state.quickDraft || '';
  quickPut.classList.toggle('ready', !!quickText.value.trim());
  quickText.focus();
}
const toggleQuickNote = () => (quickEl.hidden ? openQuickNote() : closeQuickNote());
function closeQuickNote() { quickEl.hidden = true; document.body.classList.remove('noting'); }
quickText.oninput = () => { state.quickDraft = quickText.value; save(); quickPut.classList.toggle('ready', !!quickText.value.trim()); };
quickText.onkeydown = e => { if (e.key === 'Escape') closeQuickNote(); };
$('#quickClose').append(icon('close'));
$('#quickClose').onclick = closeQuickNote;
quickPut.onclick = putAway;
let toastTimer;
// A short word at the top of the page. With an undo it stays a little longer, and sits
// inside an open card, since nothing outside a card can be pressed.
function toast(text, undo, host) {
  const t = $('#toast');
  (host?.open ? host : document.body).append(t);
  host?.addEventListener('close', () => document.body.append(t), { once: true });
  const hide = () => { t.classList.remove('show', 'can-undo'); };
  t.replaceChildren(text, ...(undo ? [button('undo', () => { hide(); undo(); })] : []));
  t.classList.toggle('can-undo', !!undo);
  t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, undo ? 10000 : 1800);
}
function putAway() {
  const text = quickText.value.trim();
  if (!text) { quickText.focus(); return; }
  const note = { id: uid(), original: text, dest: 'catchall', section: 'unsorted', date: '', time: null, stored: text, note: '', at: new Date().toISOString(), done: false, ref: null };
  state.quickNotes.push(note);
  state.quickDraft = ''; quickText.value = '';
  closeQuickNote(); save(); sfx('whoosh');
  toast('in your stickies, on the shelf');
  if (canSort()) sortNote(note);
  else if (surface === 'shelf') render();
}
// The Firebase Function chooses the account's key or a free sort. No provider key enters this request.
async function sortNote(note) {
  note.sorting = true;
  if (!stackEl.hidden) renderStack();
  let result, by;
  try {
    if (!account?.free.available()) { result = Q.heuristic(note.original, new Date()); by = 'sorted by keywords'; }
    else {
      const reply = await account.free.sort(note.original, todayKey());
      result = reply.result; by = `sorted by ${aiName(reply.provider || 'anthropic')}`;
      if (!reply.personal) {
        freeLeft = reply.left;
        if (reply.left === 0) toast('that was your last free sort · add a key in settings');
        else if (reply.left <= 5) toast(`${reply.left} free ${reply.left === 1 ? 'sort' : 'sorts'} left`);
      }
    }
  } catch (error) {
    if (/resource-exhausted/.test(error?.code || '')) {
      if (/next month/.test(error.message || '')) toast('free sorting is resting until next month');
      else { freeLeft = 0; toast('free sorts used up · add a key in settings'); }
    }
    else { console.warn('AI sorting failed; using keywords.', error); toast('ai unavailable · filed by keywords'); }
    result = Q.heuristic(note.original, new Date()); by = 'sorted by keywords';
  }
  delete note.sorting;
  if (!state.quickNotes.includes(note)) return;
  // Once, the first time a note goes to AI: say so, and where to turn it off.
  if (by !== 'sorted by keywords' && !state.ai.told) { state.ai.told = true; setTimeout(() => toast(`${by} · turn off in settings`), 1900); }
  fileNote(note, result, by);
}
function fileNote(note, r, by) {
  Q.unfile(state, note);
  const section = r.book === 'planner' && r.section === 'time block' && !Number.isFinite(r.time) ? 'todo' : r.section;
  const repeat = r.book === 'planner' && r.repeat?.frequency && r.repeat.frequency !== 'none' ? r.repeat : null;
  Object.assign(note, { dest: r.book, section, date: r.date || '', time: Number.isFinite(r.time) ? r.time : null, duration: r.duration || 0, repeat, stored: r.text || note.original, note: by });
  if (['planner', 'gratitude', 'morning'].includes(note.dest) && !note.date) note.date = todayKey();
  if (!['planner', 'gratitude', 'morning'].includes(note.dest)) note.date = '';
  note.ref = Q.file(state, note, { uid, today: todayKey(), color: state.settings.color });
  save();
  if (!stackEl.hidden) renderStack();
  if (surface !== 'shelf' || stackEl.hidden) render();
}
function moveNote(note, bookKey, section) {
  const guess = Q.heuristic(note.original, new Date());
  fileNote(note, { book: bookKey, section, date: note.date || guess.date, time: note.time ?? guess.time, duration: note.duration || guess.duration, repeat: note.repeat || guess.repeat,
    text: note.dest === 'catchall' && guess.book === bookKey ? guess.text : note.stored }, 'moved by you');
}
function restoreNote(note) {
  Q.unfile(state, note);
  Object.assign(note, { dest: 'catchall', section: 'unsorted', date: '', time: null, stored: note.original, note: 'restored' });
  save(); renderStack(); render();
}
function deleteQuickNote(note) {
  toast(note.dest !== 'catchall' ? 'sticky thrown away · its entry stays' : 'sticky thrown away', () => {
    state.quickNotes.push(note); save();
    if (!stackEl.hidden) renderStack();
    if (surface === 'shelf') renderShelf();
  });
  state.quickNotes = state.quickNotes.filter(item => item.id !== note.id);
  stackSel = null;
  save();
  renderStack();
  if (surface === 'shelf') renderShelf();
}

/* ================= settings: a small notepad; your data and quick notes ai are its next sheets ================= */
const setAndRender = fn => () => { fn(); save(); render(); };
let settingsPage = 'main', lastSynced = null, tippedBook = null;
// A row: a quiet label on the left, the choice on the right.
const padRow = (name, ...right) => el('div', { class: 'pad-row' }, el('span', { class: 'pad-label' }, name), el('span', { class: 'pad-opts' }, right));
const padLink = (text, onclick, attrs = {}) => button(text, onclick, { ...attrs, class: `pad-link${attrs.class ? ' ' + attrs.class : ''}` });
const padQuiet = text => el('span', { class: 'pad-quiet' }, text);
// Plain words; the chosen one gets the butter highlighter, like today's date.
function padChoices(label, list, current, pick) {
  return el('span', { class: 'pad-choices', role: 'group', 'aria-label': label }, list.map(([value, text, mark]) =>
    button([mark, el('span', { class: 'hl' }, text)], setAndRender(() => pick(value)), { class: 'pad-choice', 'aria-pressed': String(current === value), 'data-k': `${label}:${value}` })));
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
function syncLine() {
  const { phase, user } = accountStatus;
  if (!user) return 'on this device only';
  if (['saving', 'pending', 'loading'].includes(phase)) return 'saving…';
  if (phase === 'error') return 'offline · safe on this device';
  return lastSynced ? `synced ${ago(lastSynced)}` : 'synced';
}
function accountLine(extra) {
  const user = accountStatus.user;
  return el('div', { class: 'pad-account' },
    el('span', { class: 'g-mark', 'aria-hidden': 'true' }, 'G'),
    el('span', { class: 'who' },
      el('strong', {}, user?.email || user?.displayName || 'not signed in'),
      el('span', {}, el('i', { class: `sync-dot${user && accountStatus.phase !== 'error' ? ' ok' : ''}`, 'aria-hidden': 'true' }), syncLine())),
    extra);
}
const turnTo = page => () => { settingsPage = page; renderSettings(); settingsBook.querySelector('.pad-sheet button, .pad-sheet input')?.focus({ preventScroll: true }); };
const padBack = () => padLink('‹ settings', turnTo('main'), { class: 'pad-back' });
function renderSettings() {
  // Keep focus and any half-typed key across redraws.
  const focusKey = document.activeElement?.dataset?.k, typed = settingsBook.querySelector('input.key')?.value;
  const sheet = el('section', { class: 'pad-sheet' },
    settingsPage === 'data' ? dataSheet() : settingsPage === 'ai' ? aiSheet() : mainSheet(state.settings));
  settingsBook.className = 'notepad';
  settingsBook.replaceChildren(el('div', { class: 'pad-top', 'aria-hidden': 'true' }), sheet);
  if (typed) { const input = settingsBook.querySelector('input.key'); if (input) input.value = typed; }
  if (focusKey) settingsBook.querySelector(`[data-k="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}
function mainSheet(s) {
  const hours = (field, delta) => setAndRender(() => {
    s[field] = clamp(s[field] + delta, field === 'workStart' ? DAY_START : DAY_START + 1, field === 'workStart' ? DAY_END - 1 : DAY_END);
    if (s.workEnd <= s.workStart) { if (field === 'workStart') s.workEnd = s.workStart + 1; else s.workStart = s.workEnd - 1; }
  });
  const step = (text, field, delta, label) => padLink(text, hours(field, delta), { class: 'quiet', 'aria-label': label, 'data-k': `${field}${delta}` });
  const paper = kind => el('i', { class: `paper-mark ${kind}`, 'aria-hidden': 'true' });
  return [
    el('h2', { class: 'pad-title' }, 'settings'),
    el('div', { class: 'pad-rows' },
      padRow('hours', padChoices('Hours shown', [['all', 'all day'], ['work', 'work'], ['off', 'after work']], s.view, v => { s.view = v; })),
      s.view === 'all' ? null : padRow('work hours',
        step('‹', 'workStart', -1, 'Start earlier'), el('span', { class: 'pad-hour' }, fmtHour(s.workStart)), step('›', 'workStart', 1, 'Start later'),
        el('span', { class: 'pad-sep' }, '–'),
        step('‹', 'workEnd', -1, 'End earlier'), el('span', { class: 'pad-hour' }, fmtHour(s.workEnd)), step('›', 'workEnd', 1, 'End later')),
      padRow('weeks start', padChoices('Week starts on', [['mon', 'mon'], ['sat', 'sat'], ['sun', 'sun']], s.weekStart, v => { s.weekStart = v; })),
      padRow('paper', padChoices('Writing paper', [['lines', 'lined'], ['dots', 'dots'], ['blank', 'blank']].map(([v, t]) => [v, t, paper(v)]), s.ruling, v => { s.ruling = v; }))),
    shelfPicker(),
    padRow('quick notes sort', padLink(quickSummary(), turnTo('ai'), { 'data-k': 'to-ai' })),
    accountLine(padLink('your data ›', turnTo('data'), { class: 'quiet', 'data-k': 'to-data' })),
  ];
}
function quickSummary() {
  if (!state.ai.enabled) return ['by hand', el('span', { class: 'pad-arrow' }, '›')];
  const key = aiKey();
  if (key) return [aiName(key.provider), el('span', { class: 'pad-arrow' }, '›')];
  if (!account?.free.available()) return ['keywords', el('span', { class: 'pad-arrow' }, '›')];
  return ['claude', freeLeft == null ? null : el('span', { class: 'pad-badge' }, freeLeft ? `${freeLeft} FREE` : 'ALL USED'), el('span', { class: 'pad-arrow' }, '›')];
}
function dataSheet() {
  const user = accountStatus.user, cal = calendarStatus, calConnected = !!state.googleCalendar.updatedAt;
  const signOut = async () => { try { await account.signOut(); } catch (error) { toast(String(error.message || 'could not sign out').toLowerCase()); } };
  const calendar = cal.phase === 'unconfigured' ? [padQuiet('not set up')]
    : ['signin', 'unavailable'].includes(cal.phase) ? [padQuiet('sign in first')]
    : [padLink(cal.phase === 'connected' ? 'refresh' : calConnected ? 'reconnect' : 'connect', connectCalendar, { disabled: ['loading', 'syncing'].includes(cal.phase) || undefined, 'data-k': 'cal' }),
      calConnected ? padLink('disconnect', disconnectCalendar, { class: 'quiet' }) : null];
  return [
    el('h2', { class: 'pad-title' }, 'your data'),
    el('div', { class: 'pad-rows' },
      user ? accountLine(padLink('sign out', signOut, { class: 'quiet' }))
        : padRow('account', accountStatus.available ? padLink('sign in with google', () => account.signIn()) : accountStatus.phase === 'unreachable' ? padLink(signInWord(), () => account.retry()) : padQuiet(signInWord())),
      padRow('google calendar', ...calendar),
      padRow('backups', padLink('download', () => $('#exportBackup').click()), el('span', { class: 'pad-sep' }, '·'), padLink('import', () => $('#importBackup').click())),
      account?.recoveryAvailable() ? padRow('recovery copy', padLink('download', () => account.downloadRecovery())) : null),
    padBack(),
  ];
}
function aiSheet() {
  const on = state.ai.enabled, key = aiKey(), signedIn = !!account?.secrets.available();
  const rows = [padRow('sort with ai', button('', setAndRender(() => { state.ai.enabled = !on; state.ai.chosen = true; }),
    { class: 'pad-switch', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Sort quick notes with ai', 'data-k': 'ai-switch' }))];
  if (on && !key && signedIn && freeLeft != null) {
    rows.push(el('div', { class: 'pad-meter' }, el('span', { class: 'bar' }, el('i', { style: `width:${freeLeft * 2}%` })),
      el('span', {}, freeLeft ? `${freeLeft} OF 50 FREE` : 'ALL 50 FREE USED')));
  }
  if (key) rows.push(padRow(`${aiName(key.provider)} key`, padLink('disconnect', disconnectAi, { class: 'quiet' })));
  else if (signedIn) {
    const input = el('input', { type: 'password', class: 'key', placeholder: 'claude or openai', 'aria-label': 'Claude or OpenAI API key', autocomplete: 'off' });
    const connect = () => connectAi(input.value, input);
    input.onkeydown = e => { if (e.key === 'Enter') connect(); };
    rows.push(padRow('your own key', input, padLink('save', connect)));
  } else rows.push(padRow('your own key', accountStatus.available ? padLink('sign in first', () => account.signIn()) : padQuiet('sign in on the live site')));
  return [el('h2', { class: 'pad-title' }, 'quick notes ai'), el('div', { class: 'pad-rows' }, rows), padBack()];
}
/* ---------- sound: a small card over its icon ---------- */
// Page sounds are a setting and follow the account. How loud it is belongs to this
// device, and music always waits to be asked, so opening Dayblock is never a surprise.
const VOLUME_KEY = 'dayblock.volume.v1';
const Music = window.DayblockMusic, soundCard = $('#soundCard');
let volume = 70;
try { const saved = localStorage.getItem(VOLUME_KEY); if (saved != null && saved !== '') volume = clamp(+saved || 0, 0, 100); } catch (_) { /* the usual */ }
window.DayblockSounds?.setVolume(volume / 100);
const audible = () => volume > 0 && (state.settings.sounds !== false || Music.playing() !== 'off');
function setVolume(v) {
  volume = clamp(Math.round(v), 0, 100);
  window.DayblockSounds?.setVolume(volume / 100);
  try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch (_) { /* lasts until you leave */ }
}
function renderSound() {
  const focusKey = document.activeElement?.dataset?.k, on = state.settings.sounds !== false, playing = Music.playing();
  const pick = kind => () => { Music.play(kind); renderSound(); };
  const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, value: volume, 'aria-label': 'Volume', 'data-k': 'volume', style: `--at:${volume}%` });
  slider.oninput = () => { setVolume(+slider.value); slider.style.setProperty('--at', `${volume}%`); soundIcon(); };
  slider.onchange = () => sfx('tick');
  soundCard.replaceChildren(
    padRow('page sounds', button('', () => { state.settings.sounds = !on; save(); sfx('tick'); renderSound(); },
      { class: 'pad-switch', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Page sounds', 'data-k': 'page-sounds' })),
    padRow('volume', slider),
    el('div', { class: 'sound-music', role: 'group', 'aria-label': 'Music' }, el('span', { class: 'pad-label' }, 'music'),
      el('div', { class: 'pad-choices' }, ['off', ...Music.kinds].map(kind =>
        button(el('span', { class: 'hl' }, kind), pick(kind), { class: 'pad-choice', 'aria-pressed': String(kind === playing), 'data-k': `music:${kind}` })))));
  if (focusKey) soundCard.querySelector(`[data-k="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  soundIcon();
}
function soundIcon() {
  const tab = bar.querySelector('.sound-tool');
  if (!tab) return;
  tab.replaceChildren(icon(audible() ? 'sound' : 'quiet'));
  tab.setAttribute('aria-expanded', String(!soundCard.hidden));
  // The card hangs over the icon that opened it.
  const r = tab.getBoundingClientRect(), w = soundCard.offsetWidth;
  if (w) soundCard.style.left = `${clamp(r.left + r.width / 2 - w / 2, 12, Math.max(12, innerWidth - w - 12))}px`;
}
function closeSound() { if (!soundCard.hidden) { soundCard.hidden = true; soundIcon(); } }
function toggleSound() {
  if (!soundCard.hidden) { closeSound(); return; }
  closePopover(); closeQuickNote(); closeStickers();
  soundCard.hidden = false; renderSound();
}
document.addEventListener('pointerdown', e => { if (!soundCard.hidden && !soundCard.contains(e.target) && !e.target.closest?.('.sound-tool')) closeSound(); });
/* settings rise from the bottom over whatever is open; click outside to put them away */
const settingsLayer = $('#settingsLayer'), settingsBook = $('#settingsBook');
let settingsOpen = false;
function openSettings() {
  closeQuickNote(); closeStack(true); closePopover();
  settingsPage = 'main';
  settingsOpen = true; settingsLayer.hidden = false; settingsLayer.classList.remove('closing');
  renderSettings(); renderBar();
  scene.inert = true; shelfEl.inert = true;
  settingsReturn = document.activeElement;
  settingsBook.querySelector('button, input, [contenteditable]')?.focus({ preventScroll: true });
}
let settingsReturn = null;
// Tab and shift-tab stay inside the settings book and its bar button.
settingsLayer.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const items = [...settingsBook.querySelectorAll('button:not([disabled]), input, [contenteditable]')].filter(n => n.offsetParent);
  if (!items.length) return;
  const first = items[0], last = items.at(-1);
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
function closeSettings(instant = false) {
  if (!settingsOpen) return;
  if (instant) { settingsOpen = false; scene.inert = false; shelfEl.inert = false; settingsLayer.hidden = true; return; }
  settingsOpen = false;
  scene.inert = false; shelfEl.inert = false;
  if (settingsReturn?.isConnected) settingsReturn.focus({ preventScroll: true });
  settingsLayer.classList.add('closing');
  renderBar();
  setTimeout(() => { if (!settingsOpen) { settingsLayer.hidden = true; settingsLayer.classList.remove('closing'); } }, 320);
  render();
}
const toggleSettings = () => { sfx('rustle'); settingsOpen ? closeSettings() : openSettings(); };
settingsLayer.addEventListener('pointerdown', e => { if (e.target === settingsLayer) closeSettings(); });
// The shelf as two columns of spines, named; tap one to put it away or bring it back.
function shelfPicker() {
  const light = new Set(['reading']);
  const grid = el('div', { class: 'pad-shelf', role: 'group', 'aria-label': 'Books on the shelf' },
    [...PILE].reverse().map(k => button(BOOKS[k].name, setAndRender(() => { state.shelf[k] = !state.shelf[k]; tippedBook = k; }), {
      class: `pad-book${state.shelf[k] ? '' : ' off'}${light.has(k) ? ' light' : ''}${tippedBook === k ? ' tipped' : ''}`,
      style: `--cover:${BOOKS[k].cover}`, 'aria-pressed': String(!!state.shelf[k]), 'data-k': `book:${k}`,
      title: state.shelf[k] ? `take ${BOOKS[k].name} off the shelf` : `put ${BOOKS[k].name} on the shelf`,
    })));
  tippedBook = null;
  return grid;
}
async function connectAi(value, input) {
  const key = (value || '').trim(), provider = Q.providerOf(key);
  if (!key) { input?.focus(); return; }
  if (!provider) { toast('that doesn’t look like a claude or openai key'); input?.focus(); return; }
  const secrets = account?.secrets;
  if (!secrets?.available()) { toast('sign in before adding a key'); return; }
  const accountId = secrets.uid();
  ++aiSyncEpoch;
  try {
    await secrets.save({ provider, key });
    if (accountStatus.user?.uid !== accountId) return;
    connectedAi = { provider, account: accountId };
    clearLegacyAiKey();
    if (input) input.value = '';
  } catch (_) { toast('could not save the key to your account; please try again'); return; }
  render();
}
async function disconnectAi() {
  if (!account?.secrets.available()) return;
  const accountId = account.secrets.uid();
  ++aiSyncEpoch;
  try { await account.secrets.clear(); }
  catch (_) { toast('could not disconnect; please try again'); return; }
  if (accountStatus.user?.uid === accountId) connectedAi = null;
  render();
}
// Signing in migrates an older device key once; thereafter only provider metadata is read.
let aiSyncEpoch = 0;
async function syncAiKey(user) {
  const epoch = ++aiSyncEpoch;
  const local = storedAiKey();
  connectedAi = null;
  if (!user) { if (local?.account) clearLegacyAiKey(); return; }
  const secrets = account?.secrets;
  if (!secrets?.available()) return;
  try {
    const saved = await secrets.load();
    if (epoch !== aiSyncEpoch || accountStatus.user?.uid !== user.uid) return;
    if (saved) { connectedAi = { provider: saved.provider, account: user.uid }; clearLegacyAiKey(); }
    else if (local?.key && (!local.account || local.account === user.uid)) {
      await secrets.save({ provider: local.provider, key: local.key });
      if (epoch !== aiSyncEpoch || accountStatus.user?.uid !== user.uid) return;
      connectedAi = { provider: local.provider, account: user.uid };
      clearLegacyAiKey();
    }
    else if (local?.account && local.account !== user.uid) clearLegacyAiKey();
  } catch (_) { /* offline: retry on the next sign-in */ }
  if (settingsOpen) renderSettings();
}
function connectCalendar() {
  if (!calendarClient) return;
  if (calendarClient.validToken()) calendarClient.refresh(calendarWindow(), true);
  else calendarClient.connect(calendarWindow());
}
function disconnectCalendar() {
  state.googleCalendar = { events: [], updatedAt: null }; save();
  calendarClient?.disconnect(); render();
}

/* ================= arriving: the first time, or welcome back ================= */
// The device remembers it has met you, whichever notebook copy is open, so the
// post-it appears once. Every visit after that is a quick hello, then the planner.
const WELCOME_KEY = 'dayblock.welcomed.v1';
const welcomed = () => { try { return JSON.parse(localStorage.getItem(WELCOME_KEY) || 'null'); } catch (_) { return null; } };
const rememberWelcome = name => { try { localStorage.setItem(WELCOME_KEY, JSON.stringify({ name: (name || '').trim() })); } catch (_) { /* the welcome simply shows again */ } };
const STAY_LOCAL = 'dayblock.stay-local.v1';     // chose "stay on this device" here
let onboarding = false, greeting = false, greetingRun = 0, nudgedOnOpen = false;
const onboardEl = $('#onboarding');
const onboard = { name: '', local: false, picked: '' };
// The entrance is a sheet of translucent note paper on a bare desk. The boxes are
// drawn and ticked by hand.
const penBox = (on = false, fresh = false) => {
  const n = el('span', { class: `pen-box${on ? ' on' : ''}${fresh ? ' fresh' : ''}`, 'aria-hidden': 'true' });
  n.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12.4 3.4C7 2.8 3.300 6.600 3.300 12c0 5.300 3.500 8.900 8.800 8.800 5.200-.1 8.700-3.800 8.600-9C20.600 6.900 17 3.200 11 3.700"/><path class="tick" pathLength="1" d="M7.400 12.200c1.700 1.200 2.900 2.600 3.800 4.400C13.200 11.400 16.900 6.600 22.600 2.600"/></svg>';
  return n;
};
const showNote = note => onboardEl.replaceChildren(note);
const longDay = date => `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()].toLowerCase()} ${date.getDate()}`;
function renderOnboarding() {
  document.body.classList.add('entering');
  onboardEl.hidden = false;
  const signed = !!accountStatus.user;
  const named = !!onboard.name.trim(), stored = signed || onboard.local, picked = !!onboard.picked;
  const ready = named && stored && picked;
  const focused = document.activeElement?.id === 'onboardName';
  // A tick is drawn once, when it is earned, not again on every keystroke.
  const ticked = onboard.ticked ||= {};
  const box = (what, on) => { const fresh = on && !ticked[what]; ticked[what] = on; return penBox(on, fresh); };
  const nameInput = el('input', { id: 'onboardName', value: onboard.name, placeholder: 'your name', 'aria-label': 'Your name', autocomplete: 'given-name' });
  nameInput.oninput = () => { onboard.name = nameInput.value; renderOnboarding(); };
  nameInput.onkeydown = e => { if (e.key === 'Enter' && !stored && accountStatus.available) account.signIn(); };
  const aside = accountStatus.available || accountStatus.phase === 'unconfigured' ? 'or keep it on this device'
    : accountStatus.phase === 'unreachable' ? 'google didn’t load · tap to try again' : onboard.asked ? 'one moment…' : 'or keep it on this device';
  const keepHere = () => { onboard.local = true; renderOnboarding(); };
  const signInTap = () => {
    if (signed) return;
    if (accountStatus.available) account.signIn();
    else if (accountStatus.phase === 'unconfigured') keepHere();
    else { onboard.asked = true; if (accountStatus.phase === 'unreachable') account.retry(); renderOnboarding(); }
  };
  const tasks = [
    el('div', { class: `task${named ? ' done' : ''}` }, box('name', named), el('span', { class: 'text' }, 'write your name')),
    button([box('stored', stored), el('span', { class: 'text' }, onboard.local && !signed ? 'keep it on this device' : 'sign in with Google')], signInTap, { class: `task${stored ? ' done' : ''}`, disabled: stored }),
    !signed && !onboard.local ? button(aside, accountStatus.phase === 'unreachable' ? signInTap : keepHere, { class: 'aside-link', disabled: aside === 'one moment…' }) : null,
    !signed && !onboard.local && accountStatus.phase === 'unreachable' ? button('or keep it on this device', keepHere, { class: 'aside-link' }) : null,
    el('div', { class: `task${picked ? ' done' : ''}` }, box('picked', picked), el('span', { class: 'text' }, 'pick a color'),
      el('span', { class: 'dots' }, ['butter', 'rose', 'seafoam', 'peri', 'clay', 'moss'].map(c => button('', () => { onboard.picked = c; renderOnboarding(); }, { class: `hl-${c}`, 'aria-pressed': String(onboard.picked === c), 'aria-label': PEN_NAMES[c], title: PEN_NAMES[c] })))),
    button('open your shelf →', finishOnboarding, { class: 'note-go', disabled: !ready }),
  ];
  // Keep the same post-it so it drops in once, not on every keystroke.
  let postit = onboardEl.querySelector('.postit:not(.welcome)');
  if (!postit) { postit = el('div', { class: 'postit', role: 'dialog', 'aria-label': 'Welcome to Dayblock' }); showNote(postit); }
  // The note takes on the colour you pick.
  postit.className = `postit${picked ? ` tinted hl-${onboard.picked}` : ''}`;
  postit.replaceChildren(el('label', { class: 'hi' }, el('span', {}, 'hi, i’m'), nameInput), ...tasks.filter(Boolean));
  if (focused || !onboard.name) { nameInput.focus(); nameInput.setSelectionRange(nameInput.value.length, nameInput.value.length); }
}
function finishOnboarding() {
  state.user.name = onboard.name.trim();
  state.favoriteColor = onboard.picked;
  state.settings.color = onboard.picked;
  state.onboarded = true;
  save();
  rememberWelcome(state.user.name);
  onboarding = false;
  onboardEl.classList.add('leaving');
  document.body.classList.remove('entering');   // the shelf appears as the note lifts away
  surface = 'shelf'; render();
  setTimeout(() => { onboardEl.hidden = true; onboardEl.classList.remove('leaving'); }, 820);
}
// Signing in on a new device to an account that already knows you: no post-it
// chores, just hello and the shelf.
function welcomeReturningAccount() {
  onboarding = false;
  document.body.classList.remove('entering');
  state.onboarded = true;
  rememberWelcome(state.user.name);
  showWelcomeBack({ to: 'shelf' });
}
// Welcome notes come in a different highlighter each time.
const welcomeTint = () => ['butter', 'rose', 'seafoam', 'peri', 'clay', 'moss'][Math.floor(Math.random() * 6)];
// A quick hello on the desk, then straight in. Tap anywhere to skip it.
function showWelcomeBack({ to = 'planner' } = {}) {
  const name = state.user.name || welcomed()?.name || '';
  const now = new Date();
  greeting = true;
  surface = to;
  if (to === 'planner') { cursor = todayKey(); state.settings.mode = 'day'; }
  render();
  onboardEl.hidden = false;
  onboardEl.classList.add('greeting');
  onboardEl.classList.remove('leaving');
  showNote(el('div', { class: `postit welcome tinted hl-${welcomeTint()}`, role: 'status' },
    el('p', { class: 'hello' }, name ? ['welcome back, ', el('strong', {}, name)] : 'welcome back'),
    el('p', { class: 'when' }, longDay(now))));
  const run = ++greetingRun;
  const leave = () => { if (run === greetingRun) closeGreeting(); };
  onboardEl.onclick = leave;
  setTimeout(leave, 1500);
}
function closeGreeting() {
  const run = ++greetingRun;
  onboardEl.classList.add('leaving');
  setTimeout(() => { if (run !== greetingRun) return; onboardEl.hidden = true; onboardEl.classList.remove('leaving', 'greeting'); onboardEl.onclick = null; greeting = false; }, 820);
}
// A browser that knows you but isn't signed in: say so, and offer sign-in.
function signInNudge() {
  if (onboarding || accountStatus.user || !accountStatus.available) return;
  try { if (localStorage.getItem(STAY_LOCAL)) return; } catch (_) { /* ask anyway */ }
  const name = state.user.name || welcomed()?.name || '';
  greetingRun++;
  greeting = true;
  onboardEl.hidden = false;
  onboardEl.classList.add('greeting');
  onboardEl.classList.remove('leaving');
  onboardEl.onclick = null;
  // A two-item to-do list: tap one and its little hole fills in, then it happens.
  const choose = (item, act) => {
    if (item.closest('.hole-list').classList.contains('chosen')) return;
    item.closest('.hole-list').classList.add('chosen');
    item.classList.add('filled');
    item.querySelector('.pen-box').classList.add('on', 'fresh');
    item.setAttribute('aria-checked', 'true');
    setTimeout(act, 620);
  };
  const hole = (text, act) => {
    const item = el('button', { type: 'button', class: 'hole', role: 'checkbox', 'aria-checked': 'false' }, penBox(), el('span', { class: 'text' }, text));
    item.onclick = () => choose(item, act);
    return el('li', {}, item);
  };
  showNote(el('div', { class: `postit welcome tinted hl-${welcomeTint()}`, role: 'dialog', 'aria-label': 'Sign in' },
    el('p', { class: 'hello' }, name ? ['welcome back, ', el('strong', {}, name)] : 'welcome back'),
    el('p', { class: 'sub' }, 'you’re signed out on this device.'),
    el('ul', { class: 'hole-list' },
      hole('sign in with Google', () => { closeGreeting(); account.signIn(); }),
      hole('stay on this device', () => { try { localStorage.setItem(STAY_LOCAL, '1'); } catch (_) { /* asks again next time */ } closeGreeting(); }))));
  onboardEl.querySelector('button').focus();
}
/* ================= the bottom bar ================= */
// "today" rests while today is already on the page.
function atToday() {
  if (surface !== 'planner') return bookDay === todayKey() && !(surface === 'morning' && flowing?.can(1));
  if (isMonth()) return cursor.slice(0, 7) === todayKey().slice(0, 7);
  return isWeek() ? weekStart(cursor) === weekStart(todayKey()) : cursor === todayKey();
}
function renderBar() {
  const items = [];
  const b = (text, fn, attrs = {}) => button(text, fn, attrs);
  const grow = () => el('span', { class: 'grow' });
  // Places on the left, in words. On the right two quiet icons that say their name when you reach for them, then the quick note.
  const tool = (name, text, fn, attrs = {}) => iconButton(name, text, fn, { class: 'icon-btn tool', title: null, 'data-tip': text, ...attrs });
  const quick = () => b(el('span', {}, 'quick note'), toggleQuickNote, { class: 'note-tab' });   // a real post-it, tucked into the corner
  const stickers = () => surface === 'shelf' ? null : tool('sticker', 'stickers', toggleStickers, { class: 'icon-btn tool sticker-pill' });
  const settings = () => phone.matches && surface !== 'shelf' ? null : tool('sliders', 'settings', toggleSettings, { 'aria-expanded': String(settingsOpen) });
  const sound = () => phone.matches && surface !== 'shelf' && Music.playing() === 'off' ? null : tool(audible() ? 'sound' : 'quiet', 'sound', toggleSound, { class: 'icon-btn tool sound-tool', 'aria-expanded': String(!soundCard.hidden) });
  const shelfBtn = () => b('shelf', () => { surface = 'shelf'; sfx('close'); render(); }, { class: 'first' });
  const dbAt = daybookChunks.findIndex(c => c.includes(daybookAt));
  const flipping = surface === 'daybook', inMorning = flipping && daybookAt === 'morning' ? flowing : null;
  const dates = () => [b('‹', () => navigate(-1), { class: 'arrow', 'aria-label': flipping ? 'Previous page' : 'Previous', title: flipping ? 'previous page (←)' : 'previous (←)', disabled: flipping && dbAt <= 0 && !inMorning?.can(-1) }), b('today', goToday, { class: 'strong', disabled: atToday() }),
    b('›', () => navigate(1), { class: 'arrow', 'aria-label': flipping ? 'Next page' : 'Next', title: flipping ? 'next page (→)' : 'next (→)', disabled: flipping && dbAt >= daybookChunks.length - 1 && !inMorning?.can(1) })];
  const primary = (text, fn) => phone.matches && text ? b(text, fn) : null;
  switch (surface) {
    case 'shelf':
      items.push(grow(), sound(), settings(), quick());
      break;
    case 'planner': items.push(shelfBtn(), ...dates(), grow(), stickers(), sound(), settings(), quick()); break;
    case 'ideas': case 'recipes': {
      const back = onePage() && detail ? b(`‹ ${BOOKS[surface].name}`, () => { detail = false; render(); }) : null;
      const item = surface === 'ideas' ? state.trackers.ideas.find(x => x.id === selection.ideas) : state.trackers.recipes.find(x => x.id === selection.recipes);
      const action = !detail ? primary(surface === 'ideas' ? '+ new idea' : '+ add recipe', surface === 'ideas' ? newIdea : addRecipe)
        : surface === 'recipes' ? null : item ? primary(item.archived ? 'restore' : 'archive', () => { item.archived = !item.archived; detail = false; save(); render(); }) : null;
      items.push(shelfBtn(), back, grow(), action, stickers(), sound(), settings(), quick()); break;
    }
    case 'reading': items.push(shelfBtn(), grow(), primary('+ add book', addBook), stickers(), sound(), settings(), quick()); break;
    case 'journal': {
      const item = state.trackers.reading.find(x => x.id === journalId);
      const siblings = state.trackers.reading.filter(x => !!x.archived === !!item?.archived);
      const next = siblings[siblings.indexOf(item) + 1];
      items.push(shelfBtn(), b('‹ book log', () => { journalId = null; surface = 'reading'; render(); }), grow(), next ? primary('next ›', () => { journalId = next.id; render(); }) : null, stickers(), sound(), settings(), quick()); break;
    }
    case 'gratitude': items.push(shelfBtn(), ...dates(), grow(), primary(yearView ? 'day' : 'year', () => { yearView = !yearView; render(); }), stickers(), sound(), settings(), quick()); break;
    case 'morning': items.push(shelfBtn(), ...dates(), grow(), stickers(), sound(), settings(), quick()); break;
    case 'daybook': items.push(shelfBtn(), ...dates(), grow(), stickers(), sound(), settings(), quick()); break;
  }
  bar.replaceChildren(...items.filter(Boolean));
}

/* ================= render ================= */
function frame() {
  const barH = phone.matches ? 56 : 52;
  const navH = phone.matches ? 48 : 30 + 16;
  const wide = surface === 'planner' && (isWeek() || isMonth());
  let height = Math.max(320, innerHeight - barH - (surface === 'daybook' && !phone.matches ? 44 : navH + 12));
  // One book, one size: a week or a month is written across the same two pages as a day.
  const fit = window.DayblockLayout.fitBook({ width: innerWidth, paperHeight: height, single: onePage() && !wide, phone: phone.matches });
  let width = phone.matches ? innerWidth - 20 : fit.width;
  // The day book binder's cloth needs 60px beside the same paper.
  if (surface === 'daybook' && !phone.matches) width = Math.min(width, innerWidth - 48 - 60);
  // Paper keeps the shape of paper: a very tall window leaves desk around it instead of stretching it.
  if (!phone.matches) height = Math.min(height, Math.round(width / (onePage() && !wide ? 1 : 2) / .6));
  bookFrame = { ...fit, width, height };
  scene.style.setProperty('--book-paper-width', `${width}px`);
  scene.style.setProperty('--book-paper-height', `${height}px`);
}
function render() {
  closePopover();
  const b = document.body;
  b.dataset.surface = surface;
  b.dataset.hl = state.settings.highlighters;
  b.dataset.ruling = state.settings.ruling;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(b).getPropertyValue('--desk').trim() || '#d9ddcf';
  if (onboarding) renderOnboarding(); else if (!greeting && !onboardEl.classList.contains('leaving')) onboardEl.hidden = true;
  renderBar();
  if (settingsOpen) renderSettings();
  const shelfOpen = surface === 'shelf';
  shelfEl.hidden = !shelfOpen;
  scene.hidden = shelfOpen;
  if (shelfOpen) { renderShelf(); return; }

  const planner = surface === 'planner';
  $('.book-navigation').hidden = !planner;
  document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === state.settings.mode)));
  frame();
  book.replaceChildren();
  flowing = null;
  book.removeAttribute('data-cover');
  switch (surface) {
    case 'planner':
      book.dataset.cover = 'planner';
      if (isWeek()) { book.className = 'book wide spread'; renderWeek(); }
      else if (isMonth()) { book.className = 'book wide spread'; renderMonth(); }
      else {
        book.className = `book ${onePage() ? 'single' : 'spread'}${unfoldNext ? ' unfold' : ''}`;
        book.append(renderDayPage(cursor, { mini: onePage() }));
        if (!onePage()) book.append(renderDayPage(addDays(cursor, 1), { mini: true }));
        unfoldNext = false;
      }
      break;
    case 'ideas': renderIdeas(); break;
    case 'reading': renderReading(); break;
    case 'journal': renderJournal(); break;
    case 'gratitude': renderGratitude(); break;
    case 'recipes': renderRecipes(); break;
    case 'morning': renderMorning(); renderBar(); break;
    case 'daybook': renderDayBook(); renderBar(); break;
  }
  placeStickers();
  if (surface === 'shelf') closeStickers();
}

/* ================= start ================= */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!soundCard.hidden) { closeSound(); return; }
  if (!stackEl.hidden) closeStack();
  else if (settingsOpen) closeSettings();
  else if (!quickEl.hidden) closeQuickNote();
});
phone.addEventListener('change', () => render());
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!document.activeElement?.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) render();
  }, 150);
});
carryOver();
// First time on this device: the post-it. Otherwise: hello, then the planner.
if (welcomed() || state.onboarded) {
  if (!welcomed()) rememberWelcome(state.user.name);
  showWelcomeBack();
} else { onboarding = true; render(); }
const calendarClientId = window.DAYBLOCK_CONFIG?.googleClientId || '';
calendarClient = window.DayblockCalendar.createClient({
  clientId: calendarClientId,
  // Without a separate client ID, calendar access comes with Google sign-in.
  tokenSource: calendarClientId ? null : { available: () => !!account?.calendar.available(), request: () => account.calendar.request() },
  onStatus({ phase, message }) {
    calendarStatus = { phase, message };
    if (settingsOpen && !document.activeElement?.isContentEditable) renderSettings();
  },
  onEvents(data) {
    state.googleCalendar = data; save();
    const focused = document.activeElement;
    if (focused?.isContentEditable && book.contains(focused)) focused.addEventListener('blur', () => setTimeout(render, 0), { once: true });
    else render();
  },
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCalendar(); });
window.addEventListener('pageshow', refreshCalendar);
calendarClient.prepare();
account = window.DayblockAccount.create({
  getState: () => state,
  blank: () => migrate({ ...defaultState(), onboarded: true }),
  notify: text => toast(text),
  onReport(status) {
    const changed = status.user?.uid !== accountStatus.user?.uid || status.available !== accountStatus.available
      || ['starting', 'unreachable', 'unconfigured'].some(p => (p === status.phase) !== (p === accountStatus.phase));
    accountStatus = { ...accountStatus, ...status };
    if (status.phase === 'synced') lastSynced = Date.now();
    if (!changed) {
      if (settingsOpen && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) renderSettings();
      return;
    }
    calendarClient?.prepare();
    syncAiKey(status.user);
    refreshFreeSorts();
    if (status.user) { try { localStorage.removeItem(STAY_LOCAL); } catch (_) { /* fine */ } }
    // Only as Dayblock opens; signing out on purpose later shouldn't ask again.
    else if (status.phase === 'local' && !onboarding && welcomed() && !nudgedOnOpen && performance.now() < 20000) { nudgedOnOpen = true; signInNudge(); }
    // An account that already knows your name skips the post-it chores.
    if (onboarding && status.user && state.user.name) welcomeReturningAccount();
    else if (onboarding) renderOnboarding();
    else if (settingsOpen && !document.activeElement?.isContentEditable) renderSettings();
  },
  apply(data) {
    // Cloud/guest switches must not retain a Google Calendar access token.
    if (calendarClient?.validToken()) calendarClient.disconnect();
    const onboarded = state.onboarded, user = state.user;
    state = migrate(window.DayblockCloudData.validate(data));
    // A fresh account inherits this device's welcome rather than asking again.
    if (!state.onboarded && onboarded) { state.onboarded = true; state.user = user; }
    journalId = null; detail = false;
    quickText.value = state.quickDraft || '';
    carryOver();
    render();
  },
});
// Signing in with Google also brings the calendar along; no second connect needed.
account.calendar.onToken(token => calendarClient.useToken(token, calendarWindow()));
})();
