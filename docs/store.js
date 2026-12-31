// Saving, loading, backups and spreadsheets. Everything lives in IndexedDB on the device.

// Opens a database when it is first needed, and again if the phone closes it.
const connect = (name, setUp) => {
  let opening;
  const opened = () => new Promise((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => setUp(r.result);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return async (stores, mode, run) => {
    const d = await (opening ??= opened().then((x) => { x.onclose = () => { opening = null; }; return x; }, (e) => { opening = null; throw e; }));
    return new Promise((ok, no) => {
      const t = d.transaction(stores, mode);
      const req = run(t);
      t.oncomplete = () => ok(req?.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  };
};

const tx = connect('sincerely-aditi', (d) => d.createObjectStore('books', { keyPath: 'id' }));
export const db = {
  all: () => tx('books', 'readonly', (t) => t.objectStore('books').getAll()),
  put: (list) => tx('books', 'readwrite', (t) => { list.forEach((b) => t.objectStore('books').put(b)); }),
  del: (ids) => tx('books', 'readwrite', (t) => { ids.forEach((id) => t.objectStore('books').delete(id)); }),
};

// Dated copies of the whole list, in a database of their own so they never touch the real one.
// info: { at, count, mark }, kept apart from the books so that listing copies doesn't load every photo.
const copyTx = connect('sincerely-aditi-copies', (d) => {
  d.createObjectStore('info', { keyPath: 'at' });
  d.createObjectStore('lists', { keyPath: 'at' });
});
export const copies = {
  list: async () => (await copyTx('info', 'readonly', (t) => t.objectStore('info').getAll())).reverse(),
  read: (at) => copyTx('lists', 'readonly', (t) => t.objectStore('lists').get(at)),
  // The new copy and the removal of the oldest happen together, or not at all.
  add: (info, data, keep) => copyTx(['info', 'lists'], 'readwrite', (t) => {
    const [a, b] = [t.objectStore('info'), t.objectStore('lists')];
    a.put(info);
    b.put({ at: info.at, ...data });
    const keys = a.getAllKeys();
    keys.onsuccess = () => keys.result.slice(0, -keep).forEach((at) => { a.delete(at); b.delete(at); });
  }),
  clear: () => copyTx(['info', 'lists'], 'readwrite', (t) => { t.objectStore('info').clear(); t.objectStore('lists').clear(); }),
};

/* ---------- settings ---------- */
const KEY = 'sincerely-aditi:';
export const settings = {
  get(name, fallback) {
    try { const v = localStorage.getItem(KEY + name); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(name, value) {
    try { localStorage.setItem(KEY + name, JSON.stringify(value)); } catch { /* a lost preference is not worth an error */ }
  },
};

/* ---------- one book ---------- */
export const SHELVES = { read: 'Read', reading: 'Reading', tbr: 'To be read' };
export const FORMATS = ['Paperback', 'Hardcover', 'E-book', 'Audiobook'];

export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
const whole = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v)) || 0));
const photo = (v) => (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');
const list = (v) => (Array.isArray(v) ? v : []);

// Turns anything saved by an older version, or read from a file, into a complete book.
export function clean(b) {
  if (!b || typeof b !== 'object' || !str(b.title, 200).trim()) return null;
  const status = b.status in SHELVES ? b.status : 'read';
  const pages = whole(b.pages, 99999);
  const added = Number(b.added) || Date.now();
  return {
    id: str(b.id, 80) || newId(),
    title: str(b.title, 200).trim(),
    author: str(b.author, 200).trim(),
    status,
    started: status === 'tbr' ? '' : day(b.started),
    finished: status === 'read' ? day(b.finished) : '',
    pastReads: list(b.pastReads).map(day).filter(Boolean),
    rating: whole(b.rating, 5),
    note: str(b.note, 8000),
    genres: [...new Set(list(b.genres).map((g) => str(g, 40).trim()).filter(Boolean))].slice(0, 12),
    pages,
    page: whole(b.page, pages || 99999),
    format: FORMATS.includes(b.format) ? b.format : '',
    lent: str(b.lent, 80).trim(),
    fav: b.fav === true,
    quotes: list(b.quotes).map((q) => ({ id: str(q?.id, 80) || newId(), text: str(q?.text, 4000).trim(), page: whole(q?.page, 99999) })).filter((q) => q.text),
    cover: photo(b.cover),
    photos: list(b.photos).map(photo).filter(Boolean).slice(0, 8),
    added,
    updated: Number(b.updated) || added,
    deleted: Number(b.deleted) || 0,
  };
}

export const sameBook = (a, b) => {
  const k = (x) => `${x.title}|${x.author}`.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}|]/gu, '');
  return k(a) === k(b);
};

/* ---------- files ---------- */
export const backupFile = (books, goals) => new File(
  [JSON.stringify({ app: 'sincerely-aditi', version: 2, goals, books })],
  `Sincerely Aditi ${today()}.json`, { type: 'application/json' },
);

const COLUMNS = {
  Title: (b) => b.title,
  Author: (b) => b.author,
  'Exclusive Shelf': (b) => ({ read: 'read', reading: 'currently-reading', tbr: 'to-read' })[b.status],
  'Date Started': (b) => b.started,
  'Date Read': (b) => b.finished,
  'My Rating': (b) => b.rating || '',
  'Number of Pages': (b) => b.pages || '',
  Binding: (b) => b.format,
  Genres: (b) => b.genres.join(', '),
  Favourite: (b) => (b.fav ? 'yes' : ''),
  'Lent To': (b) => b.lent,
  'My Review': (b) => b.note,
  Quotes: (b) => b.quotes.map((q) => (q.page ? `${q.text} (page ${q.page})` : q.text)).join('\n'),
};
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`; // keeps a spreadsheet from running a title as a formula
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const csvFile = (books) => new File(
  ['\uFEFF', [Object.keys(COLUMNS), ...books.map((b) => Object.values(COLUMNS).map((f) => f(b)))].map((r) => r.map(cell).join(',')).join('\r\n')],
  `Sincerely Aditi ${today()}.csv`, { type: 'text/csv' },
);

function parseCsv(text) {
  const rows = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(field); field = ''; } else if (c === '\n') { rows.at(-1).push(field); field = ''; rows.push([]); } else if (c !== '\r') field += c;
  }
  rows.at(-1).push(field);
  return rows.filter((r) => r.some((x) => x.trim()));
}

// Reads our own spreadsheet as well as Goodreads and StoryGraph exports.
function fromCsv(text) {
  const [head, ...rows] = parseCsv(text);
  const names = (head || []).map((h) => h.trim().toLowerCase());
  if (!names.includes('title')) return null;
  return rows.map((r) => {
    const get = (...keys) => {
      for (const k of keys) { const v = r[names.indexOf(k)]; if (names.includes(k) && v?.trim()) return v.trim().replace(/^'(?=[=+\-@])/, ''); }
      return '';
    };
    const date = (v) => {
      const m = v.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
    };
    const where = get('exclusive shelf', 'read status', 'shelf').toLowerCase();
    const binding = get('binding', 'format').toLowerCase();
    const shelves = get('bookshelves').split(',').map((s) => s.trim()).filter((s) => s && !['read', 'currently-reading', 'to-read'].includes(s));
    return clean({
      title: get('title'),
      author: get('author', 'authors'),
      status: /current/.test(where) ? 'reading' : /to-read|to be read|want|did-not-finish/.test(where) ? 'tbr' : 'read',
      started: date(get('date started')),
      finished: date(get('date read', 'last date read')),
      rating: get('my rating', 'star rating'),
      pages: get('number of pages', 'pages'),
      format: /hard/.test(binding) ? 'Hardcover' : /kindle|ebook|e-book|digital|nook/.test(binding) ? 'E-book' : /audi/.test(binding) ? 'Audiobook' : /paper/.test(binding) ? 'Paperback' : '',
      genres: get('genres', 'tags').split(',').concat(shelves),
      fav: get('favourite') === 'yes',
      lent: get('lent to'),
      note: get('my review', 'review').replace(/<br\s*\/?>/gi, '\n'),
      quotes: get('quotes').split('\n').map((t) => {
        const m = t.match(/^(.*) \(page (\d+)\)$/);
        return m ? { text: m[1], page: m[2] } : { text: t };
      }),
      added: Date.parse(date(get('date added'))) || Date.now(),
    });
  }).filter(Boolean);
}

// Returns { books, goals, exact } or null when the file isn't a book list.
export function readList(text) {
  const t = text.replace(/^\uFEFF/, '').trim();
  if (t.startsWith('{')) {
    try {
      const data = JSON.parse(t);
      if (!Array.isArray(data.books)) return null;
      return { books: data.books.map(clean).filter(Boolean), goals: data.goals && typeof data.goals === 'object' ? data.goals : {}, exact: true };
    } catch { return null; }
  }
  const books = fromCsv(t);
  return books && { books, goals: {}, exact: false };
}

/* ---------- photos ---------- */
// Shrinks a camera photo so hundreds of them fit comfortably on the phone. Redrawing it also drops its location data.
export async function readPhoto(file) {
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

/* ---------- online search ---------- */
export async function findOnline(query) {
  const u = new URL('https://openlibrary.org/search.json');
  u.search = new URLSearchParams({ q: query, limit: 12, fields: 'title,author_name,cover_i,number_of_pages_median,first_publish_year' });
  const r = await fetch(u, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`search ${r.status}`);
  return (await r.json()).docs.filter((d) => typeof d.title === 'string').map((d) => ({
    title: d.title.slice(0, 200),
    author: (d.author_name || []).slice(0, 2).join(', ').slice(0, 200),
    year: d.first_publish_year || '',
    pages: d.number_of_pages_median || 0,
    coverId: Number.isInteger(d.cover_i) && d.cover_i > 0 ? d.cover_i : 0,
  }));
}
export const coverUrl = (id, size) => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;
export async function fetchCover(id) {
  const r = await fetch(coverUrl(id, 'L'), { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`cover ${r.status}`);
  return readPhoto(await r.blob());
}
