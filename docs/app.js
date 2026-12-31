// Sincerely Aditi: a shelf for books. Everything is kept on the device.
import {
  db, copies, settings, SHELVES, FORMATS, newId, iso, today, clean, sameBook,
  backupFile, csvFile, readList, readPhoto, findOnline, coverUrl, fetchCover,
} from './store.js';

const APP_URL = new URL('./', location).href;
const DAY = 864e5;
const TRASH_DAYS = 30;
const KEEP_COPIES = 5;
const GENRES = ['Romance', 'Fantasy', 'Thriller', 'Mystery', 'Literary', 'Sci-fi', 'Historical', 'Young adult', 'Memoir', 'Self-help', 'Poetry', 'Classic'];

/* ---------- small helpers ---------- */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const button = (cls, text, run) => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (run) b.onclick = run;
  return b;
};
const SVG = 'http://www.w3.org/2000/svg';
const icon = (name) => {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(SVG, 'use');
  u.setAttribute('href', `#i-${name}`);
  s.append(u);
  return s;
};
const iconButton = (name, label, run) => {
  const b = button('icon-btn', null, run);
  b.setAttribute('aria-label', label);
  b.append(icon(name));
  return b;
};
const asDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const niceDate = (s, month = 'long') => asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric' });
const plural = (n, one = 'book', many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
const open = (id) => {
  const d = $(id);
  if (!d.open) d.showModal();
  const s = d.querySelector('.sheet-scroll');
  if (s) s.scrollTop = 0;
  d.querySelector('h2[tabindex]')?.focus({ preventScroll: true });
};
const shut = (id) => $(id).close();

/* ---------- covers ---------- */
// Plain covers for books without a photo: background, title, author
const INKS = [
  ['#d1336b', '#ffffff', '#ffdce8'],
  ['#ffc7d9', '#7d1340', '#7d1340'],
  ['#5a1636', '#ffd3e1', '#f3a9c4'],
  ['#f58fb0', '#4d0f2c', '#4d0f2c'],
  ['#f3dbe4', '#8e1546', '#8e1546'],
];
const inkFor = (title) => {
  let h = 7;
  for (const c of title.trim().toLowerCase()) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return INKS[h % INKS.length];
};
function coverEl(book) {
  const c = el('span', 'cover');
  if (book.cover) {
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    img.src = book.cover;
    c.append(img);
    return c;
  }
  const [bg, ink, by] = inkFor(book.title);
  const d = el('span', 'drawn');
  d.style.setProperty('--c-bg', bg);
  d.style.setProperty('--c-ink', ink);
  d.style.setProperty('--c-by', by);
  const longest = Math.max(...book.title.split(/\s+/).map((w) => w.length), 1);
  d.style.setProperty('--c-size', `${Math.max(9, Math.min(16, 130 / longest, book.title.length > 34 ? 12 : 16))}cqw`);
  d.append(el('b', '', book.title), el('i', '', book.author));
  c.append(d);
  return c;
}

/* ---------- reusable controls ---------- */
function drawHearts(host, value, onPick) {
  if (host.children.length !== 5) {
    host.replaceChildren(...[1, 2, 3, 4, 5].map((n) => {
      const b = button('');
      b.setAttribute('aria-label', `${n} out of 5`);
      b.append(icon('heart'));
      return b;
    }));
  }
  [...host.children].forEach((b, i) => {
    b.classList.toggle('on', i < value);
    b.setAttribute('aria-pressed', String(i + 1 === value));
    b.onclick = () => onPick(i + 1 === value ? 0 : i + 1);
  });
}
// options: [value, label]; isOn(value) says which are chosen
function drawChips(host, options, isOn, onPick) {
  host.replaceChildren(...options.map(([value, label]) => {
    const b = button('chip', label, () => onPick(value));
    b.setAttribute('aria-pressed', String(isOn(value)));
    return b;
  }));
}
function drawSegment(host, options, value, onPick) {
  if (host.children.length !== options.length) host.replaceChildren(...options.map(() => button('')));
  options.forEach(([v, label, n], i) => {
    const b = host.children[i];
    b.replaceChildren(label, ...(n == null ? [] : [' ', el('span', 'n', n)]));
    b.setAttribute('aria-pressed', String(v === value));
    b.onclick = () => onPick(v);
  });
}
// A short list of actions: { label, run, danger, on }
function menu(title, items) {
  $('m-title').textContent = title;
  $('m-items').replaceChildren(...items.filter(Boolean).map((it) => {
    const b = button(it.danger ? 'danger' : '', it.label, () => { shut('menu'); it.run(); });
    if (it.on) { b.append(icon('check')); b.setAttribute('aria-current', 'true'); }
    return b;
  }));
  open('menu');
}

let toastTimer;
function toast(text, action, label = 'Undo') {
  const t = $('toast');
  if (t.matches(':popover-open')) t.hidePopover();
  $('toast-text').textContent = text;
  $('toast-undo').textContent = label;
  $('toast-undo').hidden = !action;
  $('toast-undo').onclick = () => { t.hidePopover(); action?.(); };
  t.classList.toggle('plain', !action);
  t.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (t.matches(':popover-open')) t.hidePopover(); }, action ? 8000 : 3500);
}
const failed = () => toast('That didn’t save. Your phone may be out of space.');

/* ---------- books ---------- */
let all = []; // everything, including recently deleted
const live = () => all.filter((b) => !b.deleted);
const find = (id) => all.find((b) => b.id === id);

let shelf = 'read';
let query = '';
let sort = settings.get('sort', 'recent');
let view = settings.get('view', 'grid');
let only = '';
let genre = '';
let picked = null; // a Set of ids while selecting

async function save(books) {
  const now = Date.now();
  const next = books.map((b) => clean({ ...b, updated: now }));
  await db.put(next);
  for (const b of next) {
    const i = all.findIndex((x) => x.id === b.id);
    if (i < 0) all.push(b); else all[i] = b;
  }
  render();
  return next;
}
const change = async (ids, fn) => {
  try { return await save(ids.map(find).filter(Boolean).map((b) => ({ ...b, ...fn(b) }))); } catch { failed(); return null; }
};
async function remove(ids) {
  const done = await change(ids, () => ({ deleted: Date.now() }));
  if (done) toast(`${done.length === 1 ? 'Book' : plural(done.length)} deleted`, () => change(ids, () => ({ deleted: 0 })));
  return done;
}
// What changes on a book when it goes to another shelf
const moved = (b, to) => {
  if (to === b.status) return {};
  if (to === 'read') return { status: to, finished: today(), started: b.started };
  const again = b.status === 'read';
  const pastReads = again && b.finished ? [...b.pastReads, b.finished] : b.pastReads;
  if (to === 'reading') return { status: to, started: today(), page: again ? 0 : b.page, pastReads };
  return { status: to, pastReads };
};
async function move(ids, to) {
  const old = ids.map(find).map((b) => ({ ...b }));
  const done = await change(ids, (b) => moved(b, to));
  if (done) toast(`Moved to ${SHELVES[to]}`, () => save(old).catch(failed));
  return done;
}
const moveMenu = (ids, after) => {
  const now = ids.length === 1 ? find(ids[0]).status : '';
  menu(ids.length === 1 ? find(ids[0]).title : `Move ${plural(ids.length)}`, Object.entries(SHELVES).map(([k, label]) => ({
    label, on: k === now, run: async () => { if (k !== now) await move(ids, k); after?.(); },
  })));
};
function bookMenu(id) {
  const b = find(id);
  menu(b.title, [
    { label: 'Edit', run: () => openEditor(b) },
    { label: b.fav ? 'Remove from favourites' : 'Add to favourites', run: () => change([id], () => ({ fav: !b.fav })) },
    { label: 'Move to another shelf', run: () => moveMenu([id]) },
    { label: 'Share', run: () => shareBook(b) },
    { label: 'Delete', danger: true, run: () => remove([id]) },
  ]);
}

/* ---------- the shelf ---------- */
const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const newest = (a, b) => b.added - a.added;
const SORTS = {
  recent: ['Newest first', (a, b) => (a.status === 'read' ? (b.finished || '').localeCompare(a.finished || '') : a.status === 'reading' ? (b.started || '').localeCompare(a.started || '') : 0) || newest(a, b)],
  title: ['Title', (a, b) => byName(a.title.replace(/^(the|a|an)\s+/i, ''), b.title.replace(/^(the|a|an)\s+/i, ''))],
  author: ['Author', (a, b) => (!a.author - !b.author) || byName(a.author, b.author) || byName(a.title, b.title)],
  rating: ['Highest rated', (a, b) => b.rating - a.rating || newest(a, b)],
};
const ONLY = { fav: ['Favourites', (b) => b.fav], lent: ['Lent out', (b) => b.lent], quotes: ['With quotes', (b) => b.quotes.length], photo: ['No photo yet', (b) => !b.cover] };
if (!(sort in SORTS)) sort = 'recent';

const fold = (s) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
const matches = (b, words) => {
  const hay = fold([b.title, b.author, b.note, b.lent, ...b.genres, ...b.quotes.map((q) => q.text)].join(' '));
  return words.every((w) => hay.includes(w));
};

function miniHearts(n) {
  const m = el('span', 'mini-hearts');
  m.setAttribute('role', 'img');
  m.setAttribute('aria-label', `${n} out of 5 hearts`);
  for (let i = 0; i < n; i++) m.append(icon('heart'));
  return m;
}
function progressBar(b) {
  const p = el('span', 'bar');
  const i = el('i');
  i.style.width = `${b.pages ? Math.min(100, (b.page / b.pages) * 100) : 0}%`;
  p.append(i);
  return p;
}
function bookCard(b) {
  const li = el('li', 'item');
  const on = picked?.has(b.id);
  const main = button('book', null, () => {
    if (!picked) return openDetail(b.id);
    if (picked.has(b.id)) picked.delete(b.id); else picked.add(b.id);
    main.setAttribute('aria-pressed', String(picked.has(b.id)));
    drawPicking();
  });
  if (picked) main.setAttribute('aria-pressed', String(on));
  const cover = coverEl(b);
  if (b.fav) { const f = el('span', 'fav'); f.append(icon('star')); cover.append(f); }
  const tick = el('span', 'tick');
  tick.append(icon('check'));
  cover.append(tick);
  const words = el('span', 'words');
  words.append(el('span', 'book-title', b.title));
  if (b.author) words.append(el('span', 'book-author', b.author));
  if (b.status === 'read' && b.rating) words.append(miniHearts(b.rating));
  if (b.status === 'reading' && b.pages) words.append(progressBar(b));
  if (b.lent) words.append(el('span', 'book-author', `Lent to ${b.lent}`));
  main.append(cover, words);
  li.append(main);
  if (!picked) li.append(iconButton('dots', `Edit, move or delete ${b.title}`, () => bookMenu(b.id)));
  return li;
}
function shelfList(books) {
  const ul = el('ul', view === 'list' ? 'list' : 'grid');
  ul.append(...books.map(bookCard));
  return ul;
}
function group(title, books) {
  const s = el('section');
  const head = el('div', 'year');
  head.append(el('h2', '', title), el('span', '', plural(books.length)));
  s.append(head, shelfList(books));
  return s;
}
function empty(title, text, action) {
  const box = el('div', 'empty');
  if (!live().length) {
    const stack = el('div', 'stack');
    stack.setAttribute('aria-hidden', 'true');
    [1, 0, 4].forEach((ink) => {
      const c = el('span', 'cover');
      const d = el('span', 'drawn');
      d.style.setProperty('--c-bg', INKS[ink][0]);
      c.append(d);
      stack.append(c);
    });
    box.append(stack);
  }
  box.append(el('h2', '', title), el('p', '', text));
  if (action) box.append(action);
  return box;
}
function groupBy(list, key) {
  const m = new Map();
  for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

const EMPTY = {
  read: ['Your shelf is empty', 'Start with the last book you finished.'],
  reading: ['Nothing on the go', 'Add the book you’re in the middle of.'],
  tbr: ['Nothing waiting', 'Add a book you want to read next.'],
};

function render() {
  const books = live();
  const words = fold(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  if (genre && !books.some((b) => b.genres.includes(genre))) genre = '';
  const filtered = books.filter((b) => (!only || ONLY[only][1](b)) && (!genre || b.genres.includes(genre)) && (!searching || matches(b, words)));
  const compare = SORTS[sort][1];

  $('tools').hidden = !books.length;
  $('shelves').hidden = searching;
  drawSegment($('shelf-tabs'), Object.entries(SHELVES).map(([k, label]) => [k, label, books.filter((b) => b.status === k).length]), shelf, (k) => {
    shelf = k;
    picked?.clear();
    render();
    scrollTo({ top: 0 });
  });

  const filters = [only && [ONLY[only][0], () => { only = ''; }], genre && [genre, () => { genre = ''; }]].filter(Boolean);
  $('active-filters').hidden = !filters.length;
  $('active-filters').replaceChildren(...filters.map(([label, clear]) => {
    const b = button('chip', label, () => { clear(); render(); });
    b.setAttribute('aria-pressed', 'true');
    b.setAttribute('aria-label', `Stop showing only ${label}`);
    b.append(icon('x'));
    return b;
  }));

  const out = [];
  if (searching) {
    for (const [k, label] of Object.entries(SHELVES)) {
      const hits = filtered.filter((b) => b.status === k).sort(compare);
      if (hits.length) out.push(group(label, hits));
    }
    if (!out.length) out.push(empty('No books found', 'Try part of the title or the author’s name.'));
  } else {
    const here = filtered.filter((b) => b.status === shelf).sort(compare);
    if (!here.length) {
      if (filters.length) out.push(empty('No books match', `Nothing on this shelf is under ${filters.map((f) => f[0]).join(' and ')}.`));
      else out.push(empty(...EMPTY[shelf], books.length ? null : button('text-btn', 'Restore a saved list', openSettings)));
    } else if (shelf === 'read' && sort === 'recent') {
      for (const [year, list] of groupBy(here, (b) => b.finished.slice(0, 4))) out.push(group(year || 'Some time ago', list));
    } else out.push(shelfList(here));
  }
  $('shelf').classList.toggle('picking', !!picked);
  $('shelf').replaceChildren(...out);
  drawPicking();
  drawReminder();
}

/* ---------- selecting several ---------- */
function drawPicking() {
  $('pick-bar').hidden = !picked;
  $('add-bar').hidden = !!picked;
  if (!picked) return;
  $('pick-count').textContent = picked.size ? `${picked.size} selected` : 'Tap books to select';
  for (const id of ['pick-move', 'pick-delete']) $(id).disabled = !picked.size;
}
const stopPicking = () => { picked = null; render(); };
$('pick-done').onclick = stopPicking;
$('pick-all').onclick = () => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = live().filter((b) => (words.length ? matches(b, words) : b.status === shelf) && (!only || ONLY[only][1](b)) && (!genre || b.genres.includes(genre)));
  picked = picked.size === shown.length ? new Set() : new Set(shown.map((b) => b.id));
  render();
};
$('pick-move').onclick = () => moveMenu([...picked], stopPicking);
$('pick-delete').onclick = async () => { const ids = [...picked]; picked = null; await remove(ids); render(); };

/* ---------- search, sort and filter ---------- */
let searchTimer;
$('search').oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { query = $('search').value; render(); }, 140);
};
$('search').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };

function drawOptions() {
  const redo = (fn) => (v) => { fn(v); drawOptions(); render(); };
  drawChips($('o-sort'), Object.entries(SORTS).map(([k, [label]]) => [k, label]), (v) => v === sort, redo((v) => { sort = v; settings.set('sort', v); }));
  drawChips($('o-only'), Object.entries(ONLY).map(([k, [label]]) => [k, label]), (v) => v === only, redo((v) => { only = v === only ? '' : v; }));
  const used = [...new Set(live().flatMap((b) => b.genres))].sort(byName);
  $('o-genre-box').hidden = !used.length;
  drawChips($('o-genre'), used.map((g) => [g, g]), (v) => v === genre, redo((v) => { genre = v === genre ? '' : v; }));
  drawChips($('o-view'), [['grid', 'Covers'], ['list', 'List']], (v) => v === view, redo((v) => { view = v; settings.set('view', v); }));
}
$('open-options').onclick = () => { drawOptions(); open('options'); };
$('o-select').onclick = () => { shut('options'); picked = new Set(); render(); };

/* ---------- one book ---------- */
let current = null;
function openDetail(id) {
  current = find(id);
  if (!current) return;
  fillDetail();
  open('detail');
}
const spent = (b) => (b.started && b.finished ? Math.round((asDate(b.finished) - asDate(b.started)) / DAY) + 1 : 0);
function facts(host, rows) {
  const shown = rows.filter(([, v]) => v);
  host.hidden = !shown.length;
  host.replaceChildren(...shown.map(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); return d; }));
}
function thumb(src, run, label) {
  const b = button('thumb', null, run);
  b.setAttribute('aria-label', label);
  const i = new Image();
  i.src = src;
  i.alt = '';
  b.append(i);
  return b;
}
function fillDetail() {
  const b = current;
  $('d-cover').replaceChildren(b.cover ? (() => { const v = button('', null, () => showPhoto(b.cover)); v.setAttribute('aria-label', 'See the photo'); v.append(coverEl(b)); return v; })() : coverEl(b));
  $('d-fav').setAttribute('aria-pressed', String(b.fav));
  $('d-title').textContent = b.title;
  $('d-author').textContent = b.author;
  $('d-author').hidden = !b.author;
  $('d-hearts').hidden = b.status !== 'read';
  drawHearts($('d-hearts'), b.rating, (r) => update({ rating: r }));
  $('d-progress').hidden = b.status !== 'reading';
  $('d-bar').style.width = `${b.pages ? Math.min(100, (b.page / b.pages) * 100) : 0}%`;
  $('d-bar').parentElement.hidden = !b.pages;
  $('d-page').value = b.page || '';
  $('d-page').max = b.pages || 99999;
  $('d-of').textContent = b.pages ? `of ${b.pages}` : '';
  $('d-next').textContent = { tbr: 'Start reading', reading: 'I finished it', read: 'Read it again' }[b.status];
  $('d-next').className = `btn ${b.status === 'read' ? 'soft' : 'primary'}`;
  $('d-note').textContent = b.note;
  $('d-note').hidden = !b.note;
  const days = spent(b);
  facts($('d-facts'), [
    ['Finished', b.finished && niceDate(b.finished)],
    ['Started', b.started && niceDate(b.started)],
    ['Time taken', days > 0 && plural(days, 'day')],
    ['Read before', b.pastReads.map((d) => niceDate(d, 'short')).join(', ')],
    ['Pages', b.pages ? b.pages.toLocaleString('en-GB') : ''],
    ['Format', b.format],
    ['Genre', b.genres.join(', ')],
    ['Lent to', b.lent],
    ['Added', niceDate(iso(new Date(b.added)))],
  ]);
  $('d-photos').hidden = !b.photos.length;
  $('d-photos').replaceChildren(...b.photos.map((p, i) => thumb(p, () => showPhoto(p), `Photo ${i + 1}`)));
  $('d-quotes').replaceChildren(...b.quotes.map((q) => {
    const li = el('li');
    const t = button('', null, () => openQuote(q));
    t.append(el('q', '', q.text));
    if (q.page) t.append(el('span', '', `Page ${q.page}`));
    li.append(t);
    return li;
  }));
}
async function update(changes) {
  const done = await change([current.id], () => changes);
  if (done) [current] = done;
  fillDetail();
  return done;
}
$('d-close').onclick = () => shut('detail');
$('d-edit').onclick = () => { shut('detail'); openEditor(current); };
$('d-fav').onclick = () => update({ fav: !current.fav });
$('d-share').onclick = () => shareBook(current);
$('d-move').onclick = () => moveMenu([current.id], () => { current = find(current.id); fillDetail(); });
$('d-delete').onclick = () => { shut('detail'); remove([current.id]); };
$('d-next').onclick = async () => {
  const to = current.status === 'reading' ? 'read' : 'reading';
  if (await update(moved(current, to))) { shelf = to; render(); toast(to === 'read' ? 'Finished. How was it?' : 'Happy reading'); }
};
$('d-page').onchange = (e) => {
  const page = Math.max(0, Number(e.target.value) || 0);
  if (current.pages && page > current.pages) toast(`This book has ${current.pages} pages`);
  update({ page });
};
$('d-page').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };

function showPhoto(src) {
  $('viewer').querySelector('img').src = src;
  $('viewer').showModal();
}

/* ---------- quotes ---------- */
let quoteId = null;
function openQuote(q) {
  quoteId = q?.id ?? null;
  $('q-title').textContent = q ? 'Edit quote' : 'Add a quote';
  $('q-text').value = q?.text ?? '';
  $('q-page').value = q?.page || '';
  $('q-delete').hidden = !q;
  open('quote');
}
$('d-add-quote').onclick = () => openQuote();
$('q-form').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('q-text').value.trim();
  if (!text) { $('q-text').focus(); return; }
  const q = { id: quoteId ?? newId(), text, page: Number($('q-page').value) || 0 };
  if (await update({ quotes: quoteId ? current.quotes.map((x) => (x.id === quoteId ? q : x)) : [...current.quotes, q] })) shut('quote');
};
$('q-delete').onclick = async () => {
  shut('quote');
  if (await update({ quotes: current.quotes.filter((x) => x.id !== quoteId) })) toast('Quote deleted');
};

/* ---------- add or edit ---------- */
let draft = null;
let before = '';
const FIELDS = { title: 'f-title', author: 'f-author', started: 'f-started', finished: 'f-finished', pages: 'f-pages', page: 'f-page', note: 'f-note', lent: 'f-lent' };
const snapshot = () => JSON.stringify([Object.values(FIELDS).map((id) => $(id).value), draft]);

function openEditor(book) {
  draft = book ? structuredClone(book) : { ...clean({ title: '-', status: shelf, started: shelf === 'reading' ? today() : '', finished: shelf === 'read' ? today() : '' }), title: '' };
  $('e-heading').textContent = book ? 'Edit book' : 'Add a book';
  for (const [k, id] of Object.entries(FIELDS)) $(id).value = draft[k] || '';
  $('f-started').max = $('f-finished').max = today();
  $('f-photo').value = $('f-genre').value = '';
  $('f-delete').hidden = !book;
  $('f-more').open = !!book && !!(draft.genres.length || draft.format || draft.lent || draft.photos.length);
  $('authors').replaceChildren(...[...new Set(live().map((b) => b.author).filter(Boolean))].map((a) => { const o = el('option'); o.value = a; return o; }));
  $('title-error').hidden = $('date-error').hidden = true;
  $('f-title').removeAttribute('aria-invalid');
  drawPhoto();
  drawDraft();
  before = snapshot();
  open('editor');
}
function drawPhoto() {
  if (draft.cover) $('photo-frame').replaceChildren(coverEl(draft));
  else {
    const c = el('span', 'cover blank');
    c.append(icon('camera'));
    $('photo-frame').replaceChildren(c);
  }
  $('photo-label').textContent = draft.cover ? 'Change photo' : 'Add a photo';
  $('photo-remove').hidden = !draft.cover;
}
function drawDraft() {
  drawSegment($('f-status'), Object.entries(SHELVES), draft.status, (v) => {
    draft.status = v;
    if (v === 'read' && !$('f-finished').value) $('f-finished').value = today();
    if (v === 'reading' && !$('f-started').value) $('f-started').value = today();
    drawDraft();
  });
  $('date-fields').hidden = draft.status === 'tbr';
  $('field-finished').hidden = $('field-rating').hidden = draft.status !== 'read';
  $('field-page').hidden = draft.status !== 'reading';
  drawHearts($('f-hearts'), draft.rating, (r) => { draft.rating = r; drawDraft(); });
  const known = [...new Set([...GENRES, ...live().flatMap((b) => b.genres), ...draft.genres])];
  drawChips($('f-genres'), known.map((g) => [g, g]), (g) => draft.genres.includes(g), (g) => {
    draft.genres = draft.genres.includes(g) ? draft.genres.filter((x) => x !== g) : [...draft.genres, g];
    drawDraft();
  });
  drawChips($('f-format'), FORMATS.map((f) => [f, f]), (f) => f === draft.format, (f) => { draft.format = f === draft.format ? '' : f; drawDraft(); });
  const add = el('label', 'thumb add');
  const input = el('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.setAttribute('aria-label', 'Add more photos');
  input.onchange = () => addPhotos([...input.files]);
  add.append(icon('plus'), input);
  $('f-photos').replaceChildren(...draft.photos.map((p, i) => thumb(p, () => menu('Photo', [
    { label: 'Use as the cover', run: () => { const old = draft.cover; draft.cover = p; draft.photos = draft.photos.flatMap((x, j) => (j === i ? (old ? [old] : []) : [x])); drawPhoto(); drawDraft(); } },
    { label: 'Remove photo', danger: true, run: () => { draft.photos = draft.photos.filter((_, j) => j !== i); drawDraft(); } },
  ]), `Photo ${i + 1}`)), ...(draft.photos.length < 8 ? [add] : []));
}
async function addPhotos(files) {
  const mine = draft;
  let bad = 0;
  for (const f of files.slice(0, 8 - mine.photos.length)) {
    try { mine.photos = [...mine.photos, await readPhoto(f)]; } catch { bad++; }
  }
  if (draft === mine) drawDraft();
  if (bad) toast(bad === 1 ? 'One photo didn’t open' : `${bad} photos didn’t open`);
}
function addGenre() {
  const g = $('f-genre').value.trim();
  $('f-genre').value = '';
  if (!g) return;
  const known = [...GENRES, ...live().flatMap((b) => b.genres), ...draft.genres].find((x) => fold(x) === fold(g)) ?? g;
  if (!draft.genres.includes(known)) draft.genres = [...draft.genres, known];
  drawDraft();
}
$('f-genre-add').onclick = addGenre;
$('f-genre').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addGenre(); } };
$('f-title').oninput = () => { $('title-error').hidden = true; $('f-title').removeAttribute('aria-invalid'); };
$('f-started').onchange = $('f-finished').onchange = () => { $('date-error').hidden = true; };
$('f-photo').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const mine = draft;
  $('photo-label').textContent = 'Adding photo…';
  try {
    mine.cover = await readPhoto(file);
    if (draft === mine) drawPhoto();
  } catch {
    if (draft === mine) { drawPhoto(); $('photo-label').textContent = 'That photo didn’t open. Try another.'; }
  }
  e.target.value = '';
};
$('photo-remove').onclick = () => { draft.cover = ''; drawPhoto(); };
$('f-delete').onclick = () => { shut('editor'); remove([draft.id]); };

const leaveEditor = () => { if (snapshot() === before || confirm('Leave without saving your changes?')) shut('editor'); };
$('e-cancel').onclick = leaveEditor;
$('editor').addEventListener('cancel', (e) => { if (e.target === $('editor')) { e.preventDefault(); leaveEditor(); } });

$('form').onsubmit = async (e) => {
  e.preventDefault();
  const values = Object.fromEntries(Object.entries(FIELDS).map(([k, id]) => [k, $(id).value.trim()]));
  if (!values.title) {
    $('title-error').hidden = false;
    $('f-title').setAttribute('aria-invalid', 'true');
    $('f-title').focus();
    return;
  }
  if (draft.status === 'read' && values.started && values.finished && values.finished < values.started) {
    $('date-error').hidden = false;
    $('f-finished').focus();
    return;
  }
  addGenre();
  const book = { ...draft, ...values };
  const isNew = !find(book.id);
  const twin = isNew && live().find((b) => sameBook(b, book));
  if (twin && !confirm(`“${twin.title}” is already on your ${SHELVES[twin.status]} shelf. Add it again?`)) return;
  try { await save([book]); } catch { failed(); return; }
  shut('editor');
  if (!picked && !query) { shelf = book.status; render(); }
  if (isNew) { scrollTo({ top: 0 }); navigator.storage?.persist?.(); }
};

/* ---------- find a book online ---------- */
let search = 0;
$('f-find').onclick = () => {
  $('fi-q').value = [$('f-title').value, $('f-author').value].map((s) => s.trim()).filter(Boolean).join(' ');
  $('fi-results').replaceChildren();
  $('fi-status').textContent = 'Fills in the author, pages and cover. Searches Open Library, a free book catalogue.';
  open('finder');
  if ($('fi-q').value) runSearch(); else $('fi-q').focus();
};
$('fi-form').onsubmit = (e) => { e.preventDefault(); $('fi-q').blur(); runSearch(); };
async function runSearch() {
  const q = $('fi-q').value.trim();
  if (!q) return;
  const mine = ++search;
  $('fi-results').replaceChildren();
  $('fi-status').textContent = 'Searching…';
  try {
    const found = await findOnline(q);
    if (mine !== search) return;
    $('fi-status').textContent = found.length ? 'Tap your book' : 'Nothing found. Check the spelling, or add it by hand.';
    $('fi-results').replaceChildren(...found.map((f) => {
      const li = el('li');
      const b = button('row', null, () => useFound(f));
      const c = el('span', 'row-cover');
      if (f.coverId) { const i = new Image(); i.loading = 'lazy'; i.alt = ''; i.referrerPolicy = 'no-referrer'; i.src = coverUrl(f.coverId, 'M'); c.append(i); }
      const t = el('span', 'words');
      t.append(el('span', 'book-title', f.title), el('span', 'book-author', [f.author, f.year].filter(Boolean).join(', ')));
      b.append(c, t);
      li.append(b);
      return li;
    }));
  } catch {
    if (mine === search) $('fi-status').textContent = navigator.onLine === false ? 'You’re offline. Connect to search, or add the book by hand.' : 'The catalogue didn’t answer. Try again in a moment.';
  }
}
async function useFound(f) {
  const mine = draft;
  search++;
  shut('finder');
  $('f-title').value = f.title;
  $('f-title').oninput();
  $('f-author').value = f.author;
  if (f.pages) $('f-pages').value = f.pages;
  if (!f.coverId || mine.cover) return;
  $('photo-label').textContent = 'Getting the cover…';
  try {
    const cover = await fetchCover(f.coverId);
    if (!mine.cover) mine.cover = cover;
    if (draft === mine) drawPhoto();
  } catch {
    if (draft === mine) { drawPhoto(); $('photo-label').textContent = 'No cover found. Add a photo.'; }
  }
}

/* ---------- reading year ---------- */
let year = new Date().getFullYear();
const goals = () => settings.get('goals', {});
// Every time a book was finished, counting re-reads
const finishes = () => live().flatMap((b) => [...b.pastReads, ...(b.status === 'read' && b.finished ? [b.finished] : [])].map((date) => ({ b, date })));
const top = (values) => {
  const m = new Map();
  values.filter(Boolean).forEach((v) => m.set(v, (m.get(v) || 0) + 1));
  return [...m].sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
};
function drawStats(month = -1) {
  const now = new Date().getFullYear();
  const done = finishes();
  const first = Math.min(now, ...done.map((f) => Number(f.date.slice(0, 4))));
  const mine = done.filter((f) => f.date.startsWith(`${year}-`));
  const goal = Number(goals()[year]) || 0;
  $('s-title').textContent = year;
  $('s-prev').disabled = year <= first;
  $('s-next').disabled = year >= now;
  $('s-count').textContent = mine.length;
  $('s-unit').textContent = `${mine.length === 1 ? 'book' : 'books'} finished`;
  $('s-bar').parentElement.hidden = !goal;
  $('s-bar').style.width = `${goal ? Math.min(100, (mine.length / goal) * 100) : 0}%`;
  $('s-goal-text').textContent = !goal ? 'Set a goal for the year' : mine.length >= goal ? 'Goal reached' : `${goal - mine.length} to go`;
  $('s-goal').textContent = goal || 'None';
  $('s-less').disabled = !goal;

  const counts = Array.from({ length: 12 }, (_, i) => mine.filter((f) => Number(f.date.slice(5, 7)) === i + 1).length);
  const most = Math.max(...counts, 1);
  const name = (i, style) => new Date(2000, i, 1).toLocaleDateString('en-GB', { month: style });
  $('s-month').textContent = month < 0 ? 'Books each month' : `${name(month, 'long')}: ${plural(counts[month])}`;
  $('s-months').replaceChildren(...counts.map((n, i) => {
    const b = button(month === i ? 'on' : '', null, () => drawStats(month === i ? -1 : i));
    b.setAttribute('aria-label', `${name(i, 'long')}, ${plural(n)}`);
    b.setAttribute('aria-pressed', String(month === i));
    const col = el('span', 'col');
    const bar = el('i');
    bar.style.height = `${(n / most) * 100}%`;
    if (n && (month === i || (month < 0 && n === most && counts.indexOf(n) === i))) bar.append(el('em', '', n));
    col.append(bar);
    b.append(col, el('span', 'm', name(i, 'narrow')));
    return b;
  }));

  const pages = mine.reduce((s, f) => s + f.b.pages, 0);
  const rated = mine.filter((f) => f.b.rating);
  const longest = mine.filter((f) => f.b.pages).sort((a, b) => b.b.pages - a.b.pages)[0];
  const days = mine.map((f) => (f.date === f.b.finished ? spent(f.b) : 0)).filter((d) => d > 0);
  const [topGenre] = top(mine.flatMap((f) => f.b.genres));
  const [topAuthor] = top(mine.map((f) => f.b.author));
  facts($('s-facts'), [
    ['Pages read', pages ? pages.toLocaleString('en-GB') : ''],
    ['Average rating', rated.length ? `${(rated.reduce((s, f) => s + f.b.rating, 0) / rated.length).toFixed(1)} out of 5` : ''],
    ['Top genre', topGenre && `${topGenre[0]} (${topGenre[1]})`],
    ['Most-read author', topAuthor && topAuthor[1] > 1 ? `${topAuthor[0]} (${topAuthor[1]})` : ''],
    ['Longest book', longest && `${longest.b.title}, ${longest.b.pages} pages`],
    ['Usual time per book', days.length ? plural(Math.round(days.reduce((a, b) => a + b, 0) / days.length), 'day') : ''],
    ['Read in all years', plural(live().filter((b) => b.status === 'read').length)],
  ]);
  $('s-share').hidden = !mine.length;
}
const setGoal = (by) => {
  const g = goals();
  const now = Number(g[year]) || 0;
  g[year] = Math.max(0, Math.min(999, now === 0 && by > 0 ? 12 : now + by));
  settings.set('goals', g);
  drawStats();
};
$('open-stats').onclick = () => { year = new Date().getFullYear(); drawStats(); open('stats'); };
$('s-prev').onclick = () => { year--; drawStats(); };
$('s-next').onclick = () => { year++; drawStats(); };
$('s-less').onclick = () => setGoal(-1);
$('s-more').onclick = () => setGoal(1);

/* ---------- sharing ---------- */
// 'shared', 'downloaded' or 'cancelled'
async function giveFile(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (err) { if (err.name === 'AbortError') return 'cancelled'; }
  }
  const a = el('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'downloaded';
}
async function giveText(data) {
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n')); toast('Copied'); } catch { toast('This phone wouldn’t share it'); }
}
const line = (b) => `${b.title}${b.author ? ` by ${b.author}` : ''}`;
const shareBook = (b) => giveText({ text: [line(b), b.rating ? `${'♥'.repeat(b.rating)}${'♡'.repeat(5 - b.rating)}` : '', b.note].filter(Boolean).join('\n') });
const shareList = () => giveText({
  text: Object.entries(SHELVES).map(([k, label]) => {
    const l = live().filter((b) => b.status === k).sort(SORTS.recent[1]);
    return l.length ? `${label}\n${l.map((b) => `• ${line(b)}`).join('\n')}` : '';
  }).filter(Boolean).join('\n\n'),
});

function wrap(g, text, width, lines) {
  const out = [''];
  for (const w of text.split(/\s+/)) {
    const next = out.at(-1) ? `${out.at(-1)} ${w}` : w;
    if (g.measureText(next).width <= width || !out.at(-1)) out[out.length - 1] = next; else out.push(w);
  }
  return out.slice(0, lines);
}
async function yearPicture() {
  await Promise.all([document.fonts.load('500 80px "DM Sans"'), document.fonts.load('400 40px "DM Sans"')]);
  const mine = finishes().filter((f) => f.date.startsWith(`${year}-`)).sort((a, b) => b.date.localeCompare(a.date));
  const books = [...new Map(mine.map((f) => [f.b.id, f.b])).values()];
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  const g = c.getContext('2d');
  g.fillStyle = '#fff4f8';
  g.fillRect(0, 0, 1080, 1920);
  g.fillStyle = '#d1336b';
  g.font = '500 104px "DM Sans", sans-serif';
  g.letterSpacing = '-3px';
  g.fillText(`${year} in books`, 80, 270);
  g.fillStyle = '#85596d';
  g.font = '400 46px "DM Sans", sans-serif';
  g.letterSpacing = '0px';
  const pages = mine.reduce((s, f) => s + f.b.pages, 0);
  g.fillText(`${plural(mine.length)}${pages ? `, ${pages.toLocaleString('en-GB')} pages` : ''}`, 82, 350);
  const cols = books.length <= 4 ? 2 : books.length <= 9 ? 3 : 4;
  const rows = Math.min(Math.ceil(books.length / cols), { 2: 2, 3: 3, 4: 4 }[cols]);
  const gap = 34;
  const w = Math.min((920 - gap * (cols - 1)) / cols, (1290 - gap * (rows - 1)) / rows / 1.5);
  const h = w * 1.5;
  for (const [i, b] of books.slice(0, cols * rows).entries()) {
    const x = 80 + (i % cols) * (w + gap);
    const y = 430 + Math.floor(i / cols) * (h + gap);
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, [6, 18, 18, 6]);
    g.clip();
    const [bg, ink, by] = inkFor(b.title);
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    let drawn = false;
    if (b.cover) {
      const img = new Image();
      img.src = b.cover;
      try {
        await img.decode();
        const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        g.drawImage(img, x + (w - img.naturalWidth * k) / 2, y + (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
        drawn = true;
      } catch { /* fall back to the plain cover */ }
    }
    if (!drawn) {
      const size = w * 0.13;
      g.fillStyle = ink;
      g.font = `500 ${size}px "DM Sans", sans-serif`;
      wrap(g, b.title, w * 0.82, 5).forEach((t, n) => g.fillText(t, x + w * 0.1, y + size * 1.7 + n * size * 1.1, w * 0.84));
      g.fillStyle = by;
      g.font = `400 ${w * 0.075}px "DM Sans", sans-serif`;
      g.fillText(wrap(g, b.author, w * 0.82, 1)[0], x + w * 0.1, y + h - w * 0.1, w * 0.84);
    }
    g.restore();
  }
  g.fillStyle = '#d1336b';
  g.font = '500 44px "DM Sans", sans-serif';
  g.fillText('Sincerely Aditi', 80, 1830);
  const blob = await new Promise((ok) => { c.toBlob(ok, 'image/png'); });
  return new File([blob], `My ${year} in books.png`, { type: 'image/png' });
}
$('s-share').onclick = async () => {
  const b = $('s-share');
  b.disabled = true;
  try { const f = await yearPicture(); if (await giveFile(f) === 'downloaded') toast('Picture saved'); } catch { toast('The picture didn’t work. Try again.'); }
  b.disabled = false;
};

/* ---------- saving and restoring the whole list ---------- */
const lastSaved = () => Number(settings.get('last-saved', 0)) || 0;
const unsaved = () => live().filter((b) => b.updated > lastSaved()).length;

function drawReminder() {
  const n = unsaved();
  const due = n >= 3 || (n > 0 && lastSaved() > 0 && Date.now() - lastSaved() > 2 * DAY);
  $('remind').hidden = !due || !!picked || !!query;
  $('remind-text').textContent = `${plural(n)} not in a saved file yet`;
}
async function openSettings() {
  await drawSettings();
  open('settings');
}
async function drawSettings() {
  const made = await copies.list().catch(() => []);
  const t = lastSaved();
  const books = live();
  const gone = all.length - books.length;
  $('b-last').textContent = t ? `Last saved to a file ${when(t)}` : '';
  $('b-last').hidden = !t;
  $('b-save').hidden = !books.length;
  drawChips($('b-auto'), [[1, 'Every day'], [2, 'Every 2 days'], [0, 'Off']], (v) => v === autoDays(), async (v) => {
    settings.set('auto-days', v);
    await autoCopy();
    drawSettings();
  });
  $('b-auto-last').textContent = made.length ? `Last copy ${when(made[0].at)}, ${plural(made[0].count)}` : '';
  $('b-auto-last').hidden = !made.length;
  $('b-more').replaceChildren(...[
    made.length && [`Automatic copies (${made.length})`, openCopies],
    books.length && ['Export a spreadsheet', async () => { if (await giveFile(csvFile(books)) === 'downloaded') toast('Spreadsheet saved'); }],
    books.length && ['Send my list as text', shareList],
    ['Share this app with a friend', () => open('pass')],
    !installed && ['How to add it to the Home Screen', () => showInstall()],
    gone && [`Recently deleted (${gone})`, openTrash],
    books.length && ['Delete all books', deleteAll, true],
  ].filter(Boolean).map(([label, run, danger]) => button(danger ? 'danger' : '', label, run)));
}
$('open-settings').onclick = openSettings;
async function saveFile() {
  const at = Date.now();
  if (await giveFile(backupFile(live(), goals())) === 'cancelled') return;
  settings.set('last-saved', at);
  if ($('settings').open) shut('settings');
  drawReminder();
  toast('List saved');
}
$('remind-save').onclick = saveFile;
$('b-save').onclick = saveFile;
function deleteAll() {
  const ids = live().map((b) => b.id);
  if (!confirm(`Delete all ${plural(ids.length)}? They stay in Recently deleted for ${TRASH_DAYS} days.`)) return;
  shut('settings');
  remove(ids);
}
$('b-restore').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  shut('settings');
  let read = null;
  try { read = readList(await file.text()); } catch { /* handled below */ }
  if (!read?.books.length) { toast('That file isn’t a book list this app can read'); return; }
  const wasEmpty = !live().length;
  if (await bringIn(read, 'file') && wasEmpty && read.exact) { settings.set('last-saved', Date.now()); drawReminder(); }
};
// Adds a saved list to the shelves. Returns false if the phone couldn't store it.
async function bringIn(read, from) {
  const wasEmpty = !live().length;
  // An older copy never replaces a newer edit made here, and imported books are not added twice.
  const bring = read.books.filter((b) => {
    if (!read.exact) return !live().some((x) => sameBook(x, b));
    const here = find(b.id);
    return !here || here.deleted || here.updated < b.updated;
  });
  try {
    await db.put(bring);
    all = (await db.all()).map(clean).filter(Boolean);
  } catch { failed(); return false; }
  settings.set('goals', { ...read.goals, ...goals() });
  if (wasEmpty && bring.length && !bring.some((b) => b.status === shelf)) shelf = bring[0].status;
  render();
  toast(bring.length ? `${plural(bring.length)} added to your shelves` : `Everything in that ${from} is already here`);
  return true;
}

/* ---------- automatic copies ---------- */
// A web app can't put a file in iCloud Drive without a tap, so these stay in the app's own storage.
const autoDays = () => settings.get('auto-days', 1);
const daysAgo = (t) => Math.round((asDate(today()) - asDate(iso(new Date(t)))) / DAY);
const when = (t) => ['today', 'yesterday'][daysAgo(t)] ?? niceDate(iso(new Date(t)));
let copying = false;
async function autoCopy() {
  const books = live();
  if (!autoDays() || !books.length || copying) return;
  copying = true;
  try {
    const [last] = await copies.list();
    const mark = JSON.stringify([books.length, books.reduce((n, b) => n + b.updated, 0), goals()]);
    if (last && (last.mark === mark || Math.abs(daysAgo(last.at)) < autoDays())) return;
    // Copies must never crowd out the books themselves.
    const room = await navigator.storage?.estimate?.().catch(() => null);
    const tight = room?.quota && room.usage > room.quota / 2;
    await copies.add({ at: Date.now(), count: books.length, mark }, { books, goals: goals() }, tight ? 1 : KEEP_COPIES);
  } catch { /* the earlier copies are untouched, and the next opening tries again */ } finally { copying = false; }
}
async function openCopies() {
  const made = await copies.list().catch(() => []);
  $('c-list').replaceChildren(...made.map((c) => {
    const li = el('li');
    const row = el('div', 'row');
    const t = el('span', 'words');
    const day = when(c.at);
    t.append(el('span', 'book-title', day[0].toUpperCase() + day.slice(1)), el('span', 'book-author', plural(c.count)));
    const back = button('text-btn', 'Bring back', async () => {
      const data = await copies.read(c.at).catch(() => null);
      if (!data) { toast('That copy couldn’t be opened'); return; }
      shut('copies');
      shut('settings');
      await bringIn({ books: data.books.map(clean).filter(Boolean), goals: data.goals, exact: true }, 'copy');
    });
    back.setAttribute('aria-label', `Bring back the copy from ${day}`);
    row.append(t, back);
    li.append(row);
    return li;
  }));
  open('copies');
}
$('c-clear').onclick = async () => {
  if (!confirm('Delete every automatic copy? The books on your shelves stay.')) return;
  try { await copies.clear(); } catch { failed(); return; }
  shut('copies');
  drawSettings();
};

/* ---------- recently deleted ---------- */
function openTrash() { drawTrash(); open('trash'); }
function drawTrash() {
  const gone = all.filter((b) => b.deleted).sort((a, b) => b.deleted - a.deleted);
  if (!gone.length) { shut('trash'); shut('settings'); return; }
  $('t-list').replaceChildren(...gone.map((b) => {
    const li = el('li');
    const row = el('div', 'row');
    const c = el('span', 'row-cover');
    c.append(coverEl(b));
    const t = el('span', 'words');
    const left = Math.max(1, Math.ceil(TRASH_DAYS - (Date.now() - b.deleted) / DAY));
    t.append(el('span', 'book-title', b.title), el('span', 'book-author', `${plural(left, 'day')} left`));
    row.append(c, t, button('text-btn', 'Put back', async () => { await change([b.id], () => ({ deleted: 0 })); drawTrash(); toast(`Back on your ${SHELVES[b.status]} shelf`); }));
    li.append(row);
    return li;
  }));
}
async function erase(ids) {
  await db.del(ids);
  all = all.filter((b) => !ids.includes(b.id));
}
$('t-empty').onclick = async () => {
  const ids = all.filter((b) => b.deleted).map((b) => b.id);
  if (!confirm(`Delete ${plural(ids.length)} for good? This can’t be undone.`)) return;
  try { await erase(ids); } catch { failed(); return; }
  drawTrash();
};

/* ---------- putting the app on the phone ---------- */
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIphone = 'standalone' in navigator && navigator.maxTouchPoints > 0;
let installPrompt = null; // Android and desktop Chrome offer their own

async function showInstall() {
  if (installPrompt && !isIphone) { installPrompt.prompt(); return; }
  if (/android/i.test(navigator.userAgent)) { toast('Open your browser’s menu, then tap Add to Home screen'); return; }
  if (!isIphone) { open('pass'); return; }
  open('install');
  const { play } = await import('./demo.js');
  const stop = play($('demo'));
  $('install').addEventListener('close', stop, { once: true });
}
$('install-bar').onclick = showInstall;
$('p-link').onclick = () => giveText({ title: 'Sincerely Aditi', text: 'A little app for the books you’ve read', url: APP_URL });
window.addEventListener('beforeinstallprompt', (e) => {
  if (installed || isIphone) return;
  e.preventDefault();
  installPrompt = e;
  $('install-title').textContent = 'Add this to your Home Screen';
  $('install-sub').textContent = 'It opens like any other app.';
  $('install-bar').hidden = false;
});
window.addEventListener('appinstalled', () => { $('install-bar').hidden = true; });

/* ---------- start ---------- */
$('add').onclick = () => openEditor();
document.addEventListener('click', (e) => {
  const d = e.target.closest('dialog');
  if (e.target.closest('[data-close]')) d.close();
  else if (e.target === d && d.id === 'editor') leaveEditor();
  else if (e.target === d) d.close(); // the dimmed area around a sheet
});

try {
  all = (await db.all()).map(clean).filter(Boolean);
  const old = all.filter((b) => b.deleted && Date.now() - b.deleted > TRASH_DAYS * DAY).map((b) => b.id);
  if (old.length) await erase(old);
} catch { toast('Your books couldn’t be opened. Close the app and open it again.'); }
if (!live().some((b) => b.status === 'read') && live().some((b) => b.status === 'reading')) shelf = 'reading';
render();

if (isIphone && !installed) {
  $('install-bar').hidden = false;
  if (!live().length) showInstall();
}
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('A new version is ready', () => location.reload(), 'Update'); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// iPhones keep the app asleep in the background for days, so check on waking as well as on opening.
setTimeout(autoCopy, 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { autoCopy(); drawReminder(); } });
