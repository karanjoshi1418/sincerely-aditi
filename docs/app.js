// Sincerely Aditi: a shelf for books. Everything is kept on the device (IndexedDB).

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ---------- storage ---------- */
const openDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('sincerely-aditi', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
let dbp;
async function tx(mode, run) {
  const db = await (dbp ??= openDb().then((d) => { d.onclose = () => { dbp = null; }; return d; }));
  return new Promise((ok, no) => {
    const t = db.transaction('books', mode);
    const req = run(t.objectStore('books'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
const store = {
  all: () => tx('readonly', (s) => s.getAll()),
  put: (b) => tx('readwrite', (s) => s.put(b)),
  putMany: (list) => tx('readwrite', (s) => { list.forEach((b) => s.put(b)); }),
  del: (id) => tx('readwrite', (s) => s.delete(id)),
};

/* ---------- small helpers ---------- */
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const niceDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};
const plural = (n) => `${n} ${n === 1 ? 'book' : 'books'}`;

const HEART = 'M12 20.6C7.2 17.2 2.6 13.6 2.6 8.9 2.6 6 4.8 3.8 7.5 3.8c1.8 0 3.5 1 4.5 2.6 1-1.6 2.7-2.6 4.5-2.6 2.7 0 4.9 2.2 4.9 5.1 0 4.7-4.6 8.3-9.4 11.7z';
function svg(viewBox, inner) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', viewBox);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = inner; // only ever fixed drawings from this file
  return s;
}
const heart = () => svg('0 0 24 24', `<path d="${HEART}"/>`);

/* ---------- covers ---------- */
// Plain covers for books without a photo: background, title, author
const INKS = [
  ['#d1336b', '#ffffff', '#ffdce8'],
  ['#ffc7d9', '#7d1340', '#7d1340'],
  ['#5a1636', '#ffd3e1', '#f3a9c4'],
  ['#f58fb0', '#4d0f2c', '#4d0f2c'],
  ['#f3dbe4', '#8e1546', '#8e1546'],
];
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };

function coverEl(book) {
  const c = el('span', 'cover');
  if (book.cover) {
    const img = new Image();
    img.src = book.cover;
    img.alt = '';
    img.decoding = 'async';
    c.append(img);
    return c;
  }
  const h = hash(book.title.trim().toLowerCase());
  const [bg, ink, by] = INKS[h % INKS.length];
  const d = el('span', 'drawn');
  d.style.setProperty('--c-bg', bg);
  d.style.setProperty('--c-ink', ink);
  d.style.setProperty('--c-by', by);
  const longest = Math.max(...book.title.split(/\s+/).map((w) => w.length), 1);
  const size = Math.min(16, 130 / longest, book.title.length > 34 ? 12 : 16);
  d.style.setProperty('--c-size', `${Math.max(size, 9)}cqw`);
  d.append(el('b', '', book.title), el('i', '', book.author));
  c.append(d);
  return c;
}

// Shrinks a camera photo so hundreds of them fit comfortably on the phone.
async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- hearts ---------- */
function drawHearts(host, value, onPick) {
  if (host.children.length !== 5) {
    host.replaceChildren(...[1, 2, 3, 4, 5].map((n) => {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', `${n} out of 5`);
      b.append(heart());
      return b;
    }));
  }
  [...host.children].forEach((b, i) => {
    b.classList.toggle('on', i < value);
    b.setAttribute('aria-pressed', String(i + 1 === value));
    b.onclick = () => onPick(i + 1 === value ? 0 : i + 1);
  });
}

/* ---------- shelf ---------- */
let books = [];
let shelf = 'read';

const byFinished = (a, b) => (b.finished || '').localeCompare(a.finished || '') || b.added - a.added;

function bookCard(book) {
  const li = el('li');
  const b = el('button', 'book');
  b.type = 'button';
  b.append(coverEl(book), el('div', 'book-title', book.title));
  if (book.author) b.append(el('div', 'book-author', book.author));
  if (book.status === 'read' && book.rating) {
    const m = el('div', 'mini-hearts');
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', `${book.rating} out of 5 hearts`);
    for (let i = 0; i < book.rating; i++) m.append(heart());
    b.append(m);
  }
  b.onclick = () => openDetail(book.id);
  li.append(b);
  return li;
}

function emptyShelf() {
  const box = el('div', 'empty');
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
  if (shelf === 'read') box.append(el('h2', '', 'Your shelf is empty'), el('p', '', 'Start with the last book you finished.'));
  else box.append(el('h2', '', 'Nothing waiting'), el('p', '', 'Add a book you want to read next.'));
  if (!books.length) {
    const b = el('button', 'text-btn', 'Restore a saved list');
    b.type = 'button';
    b.onclick = openBackup;
    box.append(b);
  }
  return box;
}

function render() {
  const read = books.filter((b) => b.status === 'read').sort(byFinished);
  const tbr = books.filter((b) => b.status === 'tbr').sort((a, b) => b.added - a.added);
  $('n-read').textContent = read.length;
  $('n-tbr').textContent = tbr.length;
  document.querySelectorAll('[data-shelf]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shelf === shelf)));

  const out = [];
  if (shelf === 'read' && read.length) {
    const years = Map.groupBy ? Map.groupBy(read, (b) => b.finished.slice(0, 4)) : read.reduce((m, b) => {
      const y = b.finished.slice(0, 4);
      return m.set(y, [...(m.get(y) || []), b]);
    }, new Map());
    for (const [year, list] of years) {
      const s = el('section');
      const head = el('div', 'year');
      head.append(el('h2', '', year || 'Some time ago'), el('span', '', plural(list.length)));
      const ul = el('ul', 'grid');
      ul.append(...list.map(bookCard));
      s.append(head, ul);
      out.push(s);
    }
  } else if (shelf === 'tbr' && tbr.length) {
    const ul = el('ul', 'grid plain');
    ul.append(...tbr.map(bookCard));
    out.push(ul);
  } else out.push(emptyShelf());
  $('shelf').replaceChildren(...out);
  drawReminder();
}

async function save(book) {
  book.updated = Date.now();
  await store.put(book);
  const i = books.findIndex((b) => b.id === book.id);
  if (i < 0) books.push(book); else books[i] = book;
  render();
}
const failed = () => toast('That didn’t save. Your phone may be out of space.');

/* ---------- toast ---------- */
let toastTimer;
function toast(text, undo) {
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !undo;
  $('toast-undo').onclick = () => { $('toast').hidden = true; undo?.(); };
  $('toast').style.paddingRight = undo ? '' : '18px';
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 7000 : 3500);
}

/* ---------- one book ---------- */
let current = null;
function openDetail(id) {
  current = books.find((b) => b.id === id);
  if (!current) return;
  fillDetail();
  if (!$('detail').open) $('detail').showModal();
  $('detail').querySelector('.sheet-scroll').scrollTop = 0;
  $('d-title').focus({ preventScroll: true });
}
function fillDetail() {
  const b = current;
  $('d-cover').replaceChildren(coverEl(b));
  $('d-title').textContent = b.title;
  $('d-author').textContent = b.author;
  $('d-author').hidden = !b.author;
  const isRead = b.status === 'read';
  $('d-hearts').hidden = !isRead;
  drawHearts($('d-hearts'), b.rating, (r) => update({ rating: r }));
  $('d-when').textContent = b.finished ? `Finished on ${niceDate(b.finished)}` : '';
  $('d-when').hidden = !isRead || !b.finished;
  $('d-note').textContent = b.note;
  $('d-note').hidden = !b.note;
  $('d-finish').hidden = isRead;
}
async function update(changes) {
  const next = { ...current, ...changes };
  try { await save(next); current = next; fillDetail(); } catch { failed(); }
}
$('d-close').onclick = () => $('detail').close();
$('d-edit').onclick = () => { $('detail').close(); openEditor(current); };
$('d-finish').onclick = () => { shelf = 'read'; update({ status: 'read', finished: today() }); };
$('d-delete').onclick = async () => {
  const gone = current;
  try {
    await store.del(gone.id);
  } catch { return failed(); }
  books = books.filter((b) => b.id !== gone.id);
  $('detail').close();
  render();
  toast('Book deleted', () => save({ ...gone }).catch(failed));
};

/* ---------- add or edit ---------- */
let draft = null;
let before = '';
const snapshot = () => JSON.stringify([$('f-title').value, $('f-author').value, $('f-date').value, $('f-note').value, draft.status, draft.rating, draft.cover]);

function openEditor(book) {
  draft = book ? { ...book } : { id: newId(), title: '', author: '', status: shelf, finished: shelf === 'read' ? today() : '', rating: 0, note: '', cover: '', added: Date.now() };
  $('e-heading').textContent = book ? 'Edit book' : 'Add a book';
  $('f-title').value = draft.title;
  $('f-author').value = draft.author;
  $('f-date').value = draft.finished;
  $('f-date').max = today();
  $('f-note').value = draft.note;
  $('f-photo').value = '';
  titleError(false);
  drawPhoto();
  drawStatus();
  drawRating();
  before = snapshot();
  $('editor').showModal();
  $('form').scrollTop = 0;
}
function titleError(show) {
  $('title-error').hidden = !show;
  $('f-title').setAttribute('aria-invalid', String(show));
}
function drawPhoto() {
  if (draft.cover) $('photo-frame').replaceChildren(coverEl(draft));
  else {
    const c = el('span', 'cover blank');
    c.append(svg('0 0 24 24', '<path d="M4 8.2h3.1l1.5-2.4h6.8l1.5 2.4H20a1.2 1.2 0 0 1 1.2 1.2v8.4A1.2 1.2 0 0 1 20 19H4a1.2 1.2 0 0 1-1.2-1.2V9.4A1.2 1.2 0 0 1 4 8.2z"/><circle cx="12" cy="13.2" r="3.3"/>'));
    $('photo-frame').replaceChildren(c);
  }
  $('photo-label').textContent = draft.cover ? 'Change photo' : 'Add a photo';
  $('photo-remove').hidden = !draft.cover;
}
function drawStatus() {
  document.querySelectorAll('[data-status]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.status === draft.status)));
  $('read-fields').hidden = draft.status !== 'read';
}
const drawRating = () => drawHearts($('f-hearts'), draft.rating, (r) => { draft.rating = r; drawRating(); });

document.querySelectorAll('[data-status]').forEach((b) => {
  b.onclick = () => {
    draft.status = b.dataset.status;
    if (draft.status === 'read' && !$('f-date').value && !draft.finished) $('f-date').value = today();
    drawStatus();
  };
});
$('f-title').oninput = () => titleError(false);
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

function leaveEditor() {
  if (snapshot() === before || confirm('Leave without saving this book?')) $('editor').close();
}
$('e-cancel').onclick = leaveEditor;
$('editor').addEventListener('cancel', (e) => { e.preventDefault(); leaveEditor(); });

$('form').onsubmit = async (e) => {
  e.preventDefault();
  const title = $('f-title').value.trim();
  if (!title) {
    titleError(true);
    $('f-title').focus();
    return;
  }
  const isRead = draft.status === 'read';
  const book = {
    ...draft, title,
    author: $('f-author').value.trim(),
    note: $('f-note').value.trim(),
    finished: isRead ? $('f-date').value : '',
    rating: isRead ? draft.rating : 0,
  };
  const isNew = !books.some((b) => b.id === book.id);
  shelf = book.status;
  try { await save(book); } catch { return failed(); }
  $('editor').close();
  if (isNew) { scrollTo({ top: 0 }); navigator.storage?.persist?.(); }
};

/* ---------- save and restore the whole list ---------- */
const lastSaved = {
  get: () => { try { return Number(localStorage.getItem('sincerely-aditi:last-saved')) || 0; } catch { return 0; } },
  set: (t) => { try { localStorage.setItem('sincerely-aditi:last-saved', String(t)); } catch { /* only affects the reminder */ } },
};
const unsaved = () => books.filter((b) => (b.updated || b.added) > lastSaved.get()).length;
const DAY = 864e5;

function drawReminder() {
  $('open-backup').hidden = !books.length;
  const n = unsaved();
  const due = n >= 3 || (n > 0 && lastSaved.get() > 0 && Date.now() - lastSaved.get() > 30 * DAY);
  $('remind').hidden = !due;
  $('remind-text').textContent = `${plural(n)} not in your saved list yet`;
}
function openBackup() {
  const t = lastSaved.get();
  $('b-last').textContent = t ? `Last saved ${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  $('b-last').hidden = !t;
  $('b-save').hidden = !books.length;
  $('b-title').textContent = books.length ? 'Save your list' : 'Restore your list';
  $('backup').showModal();
  $('b-title').focus({ preventScroll: true });
}
$('open-backup').onclick = openBackup;
$('remind-save').onclick = openBackup;
$('b-close').onclick = () => $('backup').close();
$('b-save').onclick = async () => {
  const at = Date.now();
  const file = new File([JSON.stringify({ app: 'sincerely-aditi', version: 1, books })], `Sincerely Aditi ${today()}.json`, { type: 'application/json' });
  const done = () => { lastSaved.set(at); $('backup').close(); drawReminder(); toast('List saved'); };
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return done(); } catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = el('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  done();
};
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function cleanBook(b) {
  if (!b || typeof b !== 'object' || !str(b.title, 200).trim()) return null;
  const isRead = b.status !== 'tbr';
  return {
    id: str(b.id, 80) || newId(),
    title: str(b.title, 200), author: str(b.author, 200), note: str(b.note, 4000),
    status: isRead ? 'read' : 'tbr',
    finished: isRead && /^\d{4}-\d{2}-\d{2}$/.test(b.finished) ? b.finished : '',
    rating: isRead ? Math.min(5, Math.max(0, Math.round(Number(b.rating)) || 0)) : 0,
    cover: /^data:image\/(jpeg|png|webp);base64,/.test(b.cover) ? b.cover : '',
    added: Number(b.added) || Date.now(),
    updated: Number(b.updated) || Number(b.added) || Date.now(),
  };
}
$('b-restore').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('backup').close();
  let list;
  try {
    const data = JSON.parse(await file.text());
    list = data.books.map(cleanBook).filter(Boolean);
  } catch { return toast('That isn’t a saved Sincerely Aditi list.'); }
  // Never let an older copy overwrite a newer edit made on this phone.
  const here = new Map(books.map((b) => [b.id, b.updated || b.added]));
  const bring = list.filter((b) => !(here.get(b.id) > b.updated));
  try { await store.putMany(bring); } catch { return failed(); }
  if (!books.length) lastSaved.set(Date.now());
  books = await store.all();
  render();
  toast(bring.length ? `${plural(bring.length)} restored` : 'Everything in that file is already here');
};

/* ---------- start ---------- */
document.querySelectorAll('[data-shelf]').forEach((b) => { b.onclick = () => { shelf = b.dataset.shelf; render(); scrollTo({ top: 0 }); }; });
$('add').onclick = () => openEditor();
for (const id of ['detail', 'backup']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// Safari on iPhone keeps separate storage for the Home Screen app, so say so up front.
$('install').hidden = !('standalone' in navigator) || navigator.standalone || matchMedia('(display-mode: standalone)').matches;

try { books = await store.all(); } catch { toast('Your books couldn’t be opened. Close the app and open it again.'); }
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
