/* ===== Catur Multiplayer — layar 'chessmp' (tab Minigame, dipanggil games.js) =====
   Kontrak API: CHESS_FRONTEND_SPEC.md (POST /api/auth/mp/*, 14 endpoint). Frontend TIDAK memvalidasi
   aturan catur — semua legalitas diputuskan server; data `moves` dari server hanya untuk highlight.
   Dipanggil games.js: CHMP.enter() (buka layar), CHMP.render(body) (gambar ulang), CHMP.leave()
   (pulang ke hub: hentikan polling & timer). Semua kelas CSS baru berprefix cm- (papan memakai kelas
   .ch-* dari games.css yang bentuk datanya identik). Aksi modul ini memakai atribut data-cm, bukan
   data-act, supaya handler klik games.js mengabaikannya (pola yang sama dengan slot.js).
   Global index.html yang dipakai: atok, aOn, aApi, app, toast, store, copyText. */

(() => {
'use strict';
const $ = id => document.getElementById(id);
const host = () => $('gmbody');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduceMo = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const vibrate = n => { if (navigator.vibrate) try { navigator.vibrate(n) } catch {} };
const inTab = () => app.dataset.tab === 'games';

/* ---------- konstanta catur (pola dari games.js game vs AI) ---------- */
const CH_G = { k: '\u265A\uFE0E', q: '\u265B\uFE0E', r: '\u265C\uFE0E', b: '\u265D\uFE0E', n: '\u265E\uFE0E', p: '\u265F\uFE0E' };
const CH_NAME = { k: 'raja', q: 'ratu', r: 'benteng', b: 'gajah', n: 'kuda', p: 'pion' };
const CH_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const isW = p => p >= 'A' && p <= 'Z';
const sqName = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));
const uci2sq = u => [(8 - Number(u[1])) * 8 + (u.charCodeAt(0) - 97), (8 - Number(u[3])) * 8 + (u.charCodeAt(2) - 97)];
const REASONS = { mate: 'skakmat', stale: 'pat', '50': 'aturan 50 langkah', rep: 'pengulangan posisi 3x', material: 'material tidak cukup', agreement: 'kesepakatan', resign: 'menyerah', time: 'waktu habis', abort: 'dibatalkan' };
const LABELS = [
  { k: 'best', n: 'Best' }, { k: 'great', n: 'Great' }, { k: 'excellent', n: 'Excellent' },
  { k: 'mistake', n: 'Mistake' }, { k: 'miss', n: 'Miss' }, { k: 'blunder', n: 'Blunder' }
];
const SVG = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 13l4 4 10-11"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0115.5-6.2M21 12a9 9 0 01-15.5 6.2M18 3v4h-4M6 21v-4h4"/></svg>',
  first: '<svg viewBox="0 0 24 24"><path d="M18 6l-6 6 6 6M7 5v14"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  last: '<svg viewBox="0 0 24 24"><path d="M6 6l6 6-6 6M17 5v14"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/></svg>',
  bulb: '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0012 3z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4m0 0h13l-2.5 4L18 12H5"/></svg>',
  half: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 109 9h-9z"/><path d="M12 3v9h9a9 9 0 00-9-9z" fill="currentColor" stroke="none" opacity=".45"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M8 11V5.5a1.5 1.5 0 013 0V11m0-.5v-6a1.5 1.5 0 013 0V11m0-.5v-5a1.5 1.5 0 013 0V13c0 4-2.5 7-6.5 7S6 17.5 6 14v-3a1.5 1.5 0 013 0"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 19V5m0 14h16M7 15l4-5 3 3 5-7"/></svg>',
  users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 5a3.5 3.5 0 010 6.6M17.5 14.7c2.3.7 3.8 2.5 4 5.3"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  palette: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="9" height="9"/><rect x="12" y="12" width="9" height="9"/></svg>',
  tv: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="13" rx="2.5"/><path d="M10 21h4M8 9.5l3.5 2L8 13.5z"/></svg>'
};

/* ---------- API ---------- */
async function api(name, body) {
  const r = await aApi('mp/' + name, body || {});
  if (r && r.ok) {
    const t = performance.now();                                   // jam dari server dihitung mundur di client mulai detik respons ini diterima
    if (r.clock) r.clock._at = t;
    if (r.game && r.game.clock) r.game.clock._at = t;
    return r;
  }
  const e = new Error((r && r.error) || 'Kesalahan tak dikenal');
  e.status = 200; /* HTTP 200 tapi bukan ok: perlakukan seperti error server */
  throw e;
}

/* ---------- state modul ---------- */
let view = 'lobby';                 // 'lobby' | 'host' | 'game' | 'review' | 'replay' | 'stats'
let lobby = { games: null, page: 0, more: false, active: 0, loading: false, err: '' };
let room = null;                    // { code, color, ttlMin, createdAt }
let game = null;                    // state penuh dari /mp/game
let myPly = 0;                      // ply terakhir yang sudah diketahui (untuk sync)
let sel = -1;                       // kotak asal yang dipilih
let flip = false;                   // orientasi papan (default: aku di bawah)
let promo = null;                   // { from, to } menunggu pilihan bidak promosi
let hint = null;                    // { best, engine, evalCp, mate } hint aktif
let hintBusy = false;
/* Hint hanya untuk Mode dev (devOn() dari index.html). User biasa: tombol & panah hint tidak ada. */
const hintOk = () => typeof devOn === 'function' && devOn();

/* ---------- Chat dalam permainan (server: /mp/chat; riwayat ikut /mp/game & /mp/sync) ---------- */
let chatList = [], chatGid = null, chatDraft = '', chatBusy = false, chatUntil = 0;
/* ---------- Panel kanan 2 tab (gaya chess.com): 'moves' = Langkah, 'chat' = Chat ---------- */
let sideTab = 'moves', chatSeen = -1;       // chatSeen: n pesan tertinggi yang sudah dilihat (-1 = belum diinisialisasi)
const chatMax = () => chatList.length ? chatList[chatList.length - 1].n : 0;
const unreadN = () => (game && chatSeen >= 0) ? chatList.filter(m => m.by !== game.you && m.n > chatSeen).length : 0;
const QUICK = ['Halo 👋', 'Good luck!', 'Langkah bagus!', 'Wah, hampir…', 'GG 🤝'];
/* tema papan (disimpan di perangkat): kayu (asli) | hijau (ala chess.com) | biru | abu */
const THEMES = [['kayu', 'Kayu'], ['hijau', 'Hijau'], ['biru', 'Biru'], ['abu', 'Abu-abu']];
let boardTheme = (store.get('cm_bt') || 'hijau');
if (!THEMES.some(t => t[0] === boardTheme)) boardTheme = 'hijau';
addEventListener('chess:theme', () => { const t = store.get('cm_bt'); if (THEMES.some(x => x[0] === t)) boardTheme = t; }); // tema diganti dari Pengaturan Catur (chess-page.js); render berikutnya memakainya
const chatKnown = () => { let c = chatList.length ? chatList[0].n - 1 : 0; for (const m of chatList) { if (m.n === c + 1) c = m.n; else if (m.n > c + 1) break; } return c; };   // n tertinggi tanpa celah (dikirim ke sync)
function chatItemsHtml(g) {
  if (!chatList.length) return '<p class="gm-cap">Belum ada pesan. Sapa lawanmu!</p>';
  return chatList.map(m => '<div class="cm-cm' + (m.by === g.you ? ' me' : '') + '"><span>' + esc(m.text) + '</span></div>').join('');
}
function chatHtml(g) {
  if (g.status === 'aborted') return '';
  return '<div class="cm-chatlog" id="cmchatlog" role="log" aria-live="polite">' + chatItemsHtml(g) + '</div>' +
    '<div class="cm-quick" aria-label="Pesan cepat">' + QUICK.map((t, i) => '<button type="button" data-cm="quick" data-q="' + i + '">' + esc(t) + '</button>').join('') + '</div>' +
    '<div class="cm-chatrow"><input id="cmchat" maxlength="200" autocomplete="off" autocapitalize="sentences" placeholder="Tulis pesan…" aria-label="Pesan chat" enterkeyhint="send" value="' + esc(chatDraft) + '">' +
    '<button class="gm-btn" type="button" data-cm="chatsend"' + (chatBusy ? ' disabled' : '') + '>Kirim</button></div>';
}
function resetChatFor(id) { if (chatGid !== id) { chatGid = id; chatList = []; chatDraft = ''; chatBusy = false; chatSeen = -1; sideTab = 'moves'; } }
function mergeChat(arr, notify) {
  if (!Array.isArray(arr) || !arr.length) return false;
  const seen = new Set(chatList.map(m => m.n)), added = [];
  for (const m of arr) if (m && Number.isInteger(m.n) && !seen.has(m.n)) { chatList.push({ n: m.n, by: m.by, text: String(m.text || ''), ts: m.ts }); added.push(m); seen.add(m.n); }
  if (!added.length) return false;
  chatList.sort((a, b) => a.n - b.n);
  if (chatList.length > 100) chatList = chatList.slice(-100);
  if (chatSeen < 0 && !notify) chatSeen = chatMax();            // riwayat lama saat membuka game tidak dihitung belum dibaca
  if (sideTab === 'chat' && chatSeen >= 0) chatSeen = chatMax();
  if (notify && game) { const o = added.filter(m => m.by !== game.you); if (o.length) onOppChat(o[o.length - 1]); }
  return true;
}
function onOppChat(m) {
  vibrate(10);
  const lg = document.getElementById('cmchatlog');
  const r = lg && lg.getBoundingClientRect();
  const visible = r && r.bottom > 0 && r.top < (window.innerHeight || 0);
  if (!visible && !document.hidden) toast('💬 ' + ((oppOf() && oppOf().name) || 'Lawan') + ': ' + String(m.text).slice(0, 60));
}
/* perbarui hanya daftar pesan (tanpa render ulang papan, supaya input tidak kehilangan fokus) */
function paintChat() {
  const lg = document.getElementById('cmchatlog'); if (!lg || !game) return false;
  const stick = lg.scrollHeight - lg.scrollTop - lg.clientHeight < 30;
  lg.innerHTML = chatItemsHtml(game);
  if (stick) lg.scrollTop = lg.scrollHeight;
  paintBadge();
  return true;
}
function paintBadge() {
  const n = unreadN(), txt = n > 9 ? '9+' : String(n);
  const d = host() && host().querySelector('[data-cm-dockbadge]'); if (d) { d.textContent = txt; d.hidden = n === 0; }   // lencana di tombol dock (HP)
  const t = host() && host().querySelector('[data-cm-badge]'); if (!t) return;
  t.textContent = txt; t.hidden = n === 0;
}
async function doChat() {
  if (chatBusy || !game) return;
  const text = chatDraft.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  const gid = game.id; chatBusy = true;
  const btn = () => host() && host().querySelector('[data-cm="chatsend"]');
  if (btn()) btn().disabled = true;
  try {
    const r = await api('chat', { id: gid, text });
    if (game && game.id === gid) { chatDraft = ''; mergeChat([r.msg]); }
  } catch (e) {
    toast(e.status === 429 ? 'Terlalu cepat, tunggu sebentar.' : (e.message || 'Pesan gagal terkirim.'));
  }
  chatBusy = false;
  if (btn()) btn().disabled = false;
  const ci = document.getElementById('cmchat');
  if (ci) { ci.value = chatDraft; paintChat(); const lg = document.getElementById('cmchatlog'); if (lg) lg.scrollTop = lg.scrollHeight; ci.focus(); }
}
let busyMove = false;               // request move sedang berjalan (jangan double-submit)
let msg = ['', ''];                 // [teks, kelas 'ok'|'err']
let drawShownFor = null;            // tawaran seri yang modalnya sudah pernah ditampilkan
let resultShown = false;            // modal hasil sudah ditutup untuk game ini
let resultAnim = '';                // id game yang animasi modalnya sudah diputar
let resCache = { id: '', loading: false, rv: null, rp: null, err: '' };   // analisis latar belakang untuk modal hasil
let gameFrom = 'lobby';             // asal saat membuka review/replay (tombol kembali)
let review = { loading: false, err: '', data: null, pos: null, ply: 0, gameId: '' };
let replay = { loading: false, err: '', data: null, idx: -1, playing: false, gameId: '' };
let stats = { loading: false, err: '', data: null, user: '' };
let drag = null;                    // drag & drop aktif
let viewPly = null;                 // menelusuri riwayat di game berjalan: posisi SETELAH langkah ke-N (null = posisi terkini)
let pendingPaint = false;           // render ditunda sampai drag selesai
let resignArm = 0;
let lastTok = '';
let pollT = 0, pollGen = 0, pollFast = 0;      // polling sync
let roomT = 0, roomGen = 0, ttlT = 0;          // polling ruang + countdown
let autoT = 0;                                  // autoplay replay
let attached = false;
let extBack = null;                 // callback tombol kembali saat review dibuka dari luar (games.js)

/* ---------- util kecil ---------- */
const legalOf = i => (game && game.moves && game.moves[i] && game.moves[i].length) ? game.moves[i] : null;
const canPlay = () => !!(game && game.status === 'active' && game.moves && game.yourTurn && !busyMove && !promo && view === 'game' && !drag && viewPly == null);
/* ---------- Premove: gerakkan bidak saat giliran lawan; dijalankan otomatis begitu lawan melangkah (kalau masih sah) ----------
   Bisa BERKALI-KALI (antrean, seperti chess.com): tiap premove baru dihitung dari posisi setelah premove sebelumnya, dan papan menampilkan
   posisi bayangan itu. Begitu giliranmu tiba, premove pertama dijalankan; sisanya menunggu langkah lawan berikutnya. Target dihitung lokal
   (CHMARK.preTargets: pseudo-legal, abaikan penghalang & skak); legalitas sebenarnya diperiksa terhadap `game.moves` dari server tepat saat
   premove itu dijalankan. Batal (semua sekaligus): klik kanan (tanpa seret), klik kotak kosong/lawan di papan, atau kalau ada langkah yang sudah tidak sah. */
let premoves = [];                  // [{ gid, from, to, promo }, ...] berurutan
const PRE_MAX = 16;
function syncPre() { if (window.CHMARK) CHMARK.setPremove(premoves.map(m => ({ f: m.from, t: m.to }))); }
function setPre(v) { premoves = v ? [v] : []; syncPre(); }   // setPre(null) = batalkan semua
function addPre(m) { if (premoves.length < PRE_MAX) premoves.push(m); syncPre(); }
/* terapkan satu premove ke papan (string 64): tangkap, en passant, rokade, promosi */
function applyPre(board, m, white) {
  const a = board.split(''), p = a[m.from];
  if (!p || p === '.' || isW(p) !== white) return board;   // bidaknya sudah ditangkap / diganti bidak lawan: premove ini tidak dihitung
  let pc = p;
  const isP = p === 'P' || p === 'p', isK = p === 'K' || p === 'k';
  if (isP && (m.from & 7) !== (m.to & 7) && a[m.to] === '.') a[white ? m.to + 8 : m.to - 8] = '.';   // en passant
  if (isK && Math.abs((m.to & 7) - (m.from & 7)) === 2) {                                            // rokade
    const rk = m.to > m.from ? m.from + 3 : m.from - 4, rt = m.to > m.from ? m.from + 1 : m.from - 1;
    if (a[rk] && a[rk] !== '.') { a[rt] = a[rk]; a[rk] = '.'; }
  }
  if (isP && (white ? m.to < 8 : m.to >= 56)) { const q = m.promo || 'Q'; pc = white ? q.toUpperCase() : q.toLowerCase(); }
  a[m.to] = pc; a[m.from] = '.';
  return a.join('');
}
/* papan untuk interaksi/tampilan: posisi nyata + semua premove yang mengantre */
function vBoard() {
  if (!game) return '';
  if (!premoves.length) return game.board;
  const white = game.you === 'w';
  return premoves.reduce((b, m) => applyPre(b, m, white), game.board);
}
const isPre = () => !!(game && game.status === 'active' && game.turn !== game.you && view === 'game' && viewPly == null && window.CHMARK);   // giliran lawan (termasuk saat langkahmu sedang dikirim ke server)
const canPre = () => isPre() && !promo && !drag;
const canAct = () => canPlay() || canPre();
function preTargetsOf(i) {
  const vb = vBoard(), p = vb[i];
  if (!p || p === '.' || isW(p) !== (game.you === 'w')) return null;
  const t = CHMARK.preTargets(vb, i, game.you === 'w');
  return t.length ? t : null;
}
const movesOf = i => (game && game.moves && game.yourTurn) ? legalOf(i) : (isPre() ? preTargetsOf(i) : null);
const youName = () => (game && game.white && game.black) ? (game.you === 'w' ? game.white : game.black) : null;
const oppOf = () => (game && game.opp) ? game.opp : (game ? (game.you === 'w' ? game.black : game.white) : null);
const capStr = arr => arr.slice().sort((a, b) => CH_VAL[b.toLowerCase()] - CH_VAL[a.toLowerCase()]).map(p => CH_G[p.toLowerCase()]).join('');
const matVal = arr => arr.reduce((s, p) => s + CH_VAL[p.toLowerCase()], 0);
/* bidak tertangkap diturunkan dari isi papan (16 bidak awal - yang tersisa).
   Respons /mp/sync tidak memuat capsW/capsB, jadi penurunan ini menjaga baris tetap benar
   setelah langkah lawan; promosi pion pun tetap masuk hitungan (pionnya memang hilang). */
function deriveCaps(board) {
  const cnt = {};
  for (const ch of board) if (ch !== '.') cnt[ch] = (cnt[ch] || 0) + 1;
  const miss = (p, n) => Math.max(0, n - (cnt[p] || 0));
  const w = [], b = []; // w = bidak HITAM yang sudah ditangkap putih, b = bidak PUTIH yang ditangkap hitam
  for (const [p, n] of [['p', 8], ['n', 2], ['b', 2], ['r', 2], ['q', 1]]) for (let k = 0; k < miss(p, n); k++) w.push(p);
  for (const [p, n] of [['P', 8], ['N', 2], ['B', 2], ['R', 2], ['Q', 1]]) for (let k = 0; k < miss(p, n); k++) b.push(p);
  return { w, b };
}
function ago(ts) {
  if (!ts) return '';
  const d = new Date(ts), s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'baru saja';
  if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
  if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
  if (s < 172800) return 'kemarin';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}
/* ---------- Live Move Analysis (public/chessan.js) — murni tampilan, tidak memengaruhi aturan/state permainan ---------- */
const CN = () => window.CHAN || null;
const uciPromo = u => (u && u.length > 4 ? u[4].toUpperCase() : '');
/* pastikan pelacak punya semua langkah game ini (ambil lewat /mp/replay hanya bila perlu: buka ulang di tengah game) */
function cnSync(showLast) {
  const C = CN(); if (!C || !game) return Promise.resolve();
  const id = game.id, ply = game.ply || 0;
  return C.ensure(id, ply, game.board, async () => {
    const r = await api('replay', { id });
    return (r.positions || []).map(p => [p.from, p.to, uciPromo(p.uci)]);
  }).then(ok => {
    if (!ok || view !== 'game' || !game || game.id !== id) return;
    if (showLast && ply > 0 && viewPly == null) C.show(id, ply); else C.attach();
  });
}
function hGo(p) {          // telusuri: tampilkan posisi setelah langkah ke-p (0 = awal)
  const C = CN(); if (!C || !game || !C.ok(game.id)) return;
  const n = game.ply || 0, cur = Math.max(0, Math.min(n, p)), prev = viewPly == null ? n : viewPly;
  viewPly = cur >= n ? null : cur; sel = -1;
  render();
  if (window.CHSFX && Math.abs(cur - prev) === 1) { const lo = Math.min(cur, prev), bb = C.board(game.id, lo), l = C.last(game.id, lo + 1); CHSFX.move(cur > prev && bb && l ? CHSFX.kind(bb, l.f, l.t) : 'move'); }
  if (cur >= 1) C.show(game.id, cur); else C.clear();
}
function hStep(v) {
  const n = game ? (game.ply || 0) : 0, cur = viewPly == null ? n : viewPly;
  hGo(v === 'first' ? 0 : v === 'prev' ? cur - 1 : v === 'next' ? cur + 1 : n);
}
const initial = (name) => (name || '?').trim().charAt(0).toUpperCase() || '?';

/* foto profil: <img> kalau ada URL, kalau tidak (atau gagal dimuat) huruf awal nama. Dipakai juga chess-page.js (window.avIn). */
const avIn = (url, name) => { const i = initial(name); return url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-i="' + esc(i) + '">' : esc(i); };
window.avIn = window.avIn || avIn;
if (!window.__avErr) { window.__avErr = 1; document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.dataset && t.dataset.i != null) t.replaceWith(document.createTextNode(t.dataset.i)); }, true); } // foto gagal dimuat -> inisial
const myAv = () => { try { return store.get('authav') || ''; } catch { return ''; } };

/* ---------- render papan (kelas .ch-* dari games.css; indeks tetap absolut 0..63) ---------- */
function boardHtml(board, o) {
  o = o || {};
  const flipOn = !!o.flip;
  const ranks = flipOn ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipOn ? 'hgfedcba'.split('') : 'abcdefgh'.split('');
  let h = '<div class="ch-bwrap cm-bwrap"><div class="ch-mid"><div class="ch-board cm-board" data-cm-board role="grid" aria-label="Papan catur">';
  const targets = o.targets || [];
  for (let g = 0; g < 64; g++) {
    const i = flipOn ? 63 - g : g;
    const p = board[i];
    const cls = ['ch-sq', ((i >> 3) + (i & 7)) % 2 ? 'ch-d' : 'ch-l'];
    if (o.last && (o.last.f === i || o.last.t === i)) cls.push('ch-last');
    if (o.sel === i) cls.push('ch-sel');
    if (o.mine && o.mine.has(i)) cls.push('ch-mine');
    if (o.check === i) cls.push('ch-chk');
    if (targets.includes(i)) cls.push(p !== '.' ? 'ch-cap' : 'ch-dot');
    const nm = p !== '.' ? CH_NAME[p.toLowerCase()] + ' ' + (isW(p) ? 'putih' : 'hitam') : 'kosong';
    h += '<button type="button" class="' + cls.join(' ') + '" data-cm-sq data-i="' + i + '" aria-label="' + sqName(i) + ', ' + nm + '"' + (o.interactive ? '' : ' disabled') + '>' +
      ((g & 7) === 0 ? '<i class="ch-co r" aria-hidden="true">' + ranks[g >> 3] + '</i>' : '') + ((g >> 3) === 7 ? '<i class="ch-co f" aria-hidden="true">' + files[g & 7] + '</i>' : '') + // koordinat mengikuti orientasi papan (g = urutan tampil)
      (p !== '.' ? '<span class="ch-p ' + (isW(p) ? 'ch-w' : 'ch-b') + '" aria-hidden="true">' + CH_G[p.toLowerCase()] + '</span>' : '') + '</button>';
  }
  h += (o.arrows || '') + '</div></div></div>';
  return h;
}

/* panah from -> to di atas papan (viewBox 8x8, ikut orientasi). Tipis & temaram supaya
   tetap terbaca tanpa menutupi bidak (pola lichess/chesscom). */
function arrowSvg(list) {
  const items = (list || []).filter(a => a && a.f != null && a.t != null && a.f !== a.t);
  if (!items.length) return '';
  const disp = i => flipNow() ? 63 - i : i;
  const cxy = i => [(disp(i) & 7) + .5, (disp(i) >> 3) + .5];
  let h = '<svg class="cm-arrow" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden="true">';
  for (const a of items) {
    const [x1, y1] = cxy(a.f), [x2, y2] = cxy(a.t);
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux;
    const col = a.color || '#2e7d46';
    const op = a.op || .55;
    h += '<line x1="' + (x1 + ux * .3) + '" y1="' + (y1 + uy * .3) + '" x2="' + (x2 - ux * .4) + '" y2="' + (y2 - uy * .4) + '" stroke="' + col + '" stroke-width=".16" stroke-linecap="round" opacity="' + op + '"/>' +
      '<polygon points="' + [x2 - ux * .08 + px * .17, y2 - uy * .08 + py * .17, x2 - ux * .42 + px * .17, y2 - uy * .42 + py * .17, x2 - ux * .25, y2 - uy * .25].join(' ') + '" fill="' + col + '" stroke="none" opacity="' + (op + .1) + '"/>';
  }
  return h + '</svg>';
}
const flipNow = () => (view === 'game' && game) ? ((game.you === 'b') !== flip) : !!flip;

/* ---------- daftar langkah SAN (penomoran aman untuk sans yang dipangkas 80 terakhir) ---------- */
function sanRowsHtml(sans, totalPly, selPly, withLabels, movesData, cnGid) {
  const n = sans.length;
  if (!n) return '';
  const firstPly = (totalPly || n) - n + 1;
  const rows = [];
  let cur = null;
  for (let k = 0; k < n; k++) {
    const ply = firstPly + k;
    const lab = withLabels && movesData ? labelOf(movesData, ply) : null;
    const btn = '<button type="button" class="cm-mvbtn' + (selPly === ply ? ' on' : '') + '" data-cm="selmove" data-ply="' + ply + '">' +
      (lab ? '<span class="cm-lab ' + lab.k + '">' + (lab.k === 'best' ? '★' : lab.k === 'miss' ? '⚠' : '') + '</span>' : '') +
      '<span>' + esc(sans[k]) + '</span>' + (cnGid && CN() ? CN().pill(cnGid, ply) : '') + (lab && lab.acc != null ? '<small>' + lab.acc.toFixed(0) + '</small>' : '') + '</button>';
    if (ply % 2 === 1) { cur = { no: (ply + 1) / 2, w: btn, b: '' }; rows.push(cur); }
    else if (cur) cur.b = btn;
    else rows.push({ no: (ply + 1) / 2, w: '', b: btn });
  }
  return rows.map(r => '<div class="cm-mvrow"><span class="no">' + r.no + '.</span>' + r.w + r.b + '</div>').join('');
}
function labelOf(movesData, ply) {
  const m = movesData && movesData.find ? movesData.find(x => x.ply === ply) : null;
  if (!m) return null;
  return { k: String(m.label || '').toLowerCase(), acc: m.acc };
}

/* ============================================================
   RENDER — dipanggil games.js tiap keadaan berubah
   ============================================================ */
function render() {
  if (!inTab()) return;
  if (drag) { pendingPaint = true; return; }
  const b = host();
  if (!b) return;
  clkWatch(view === 'game' && !!game && game.status === 'active'); // interval jam hanya saat papan berjalan (lihat clkArm)
  b.dataset.bt = boardTheme;
  const gm = $('games'); if (gm) gm.classList.toggle('ch-ingame', view === 'game' || view === 'review' || view === 'replay' || preOn()); // HP: header Minigame disembunyikan agar papan tampil utuh
  // chat: simpan fokus input & posisi gulir supaya render ulang (langkah lawan, dst.) tidak memutus pengetikan
  const ci0 = view === 'game' ? b.querySelector('#cmchat') : null, lg0 = view === 'game' ? b.querySelector('#cmchatlog') : null;
  const keep = ci0 ? { focus: document.activeElement === ci0, s: ci0.selectionStart, e: ci0.selectionEnd } : null;
  const stick = lg0 ? lg0.scrollHeight - lg0.scrollTop - lg0.clientHeight < 30 : true, top0 = lg0 ? lg0.scrollTop : 0;
  const pin = (view === 'lobby' || view === 'host') ? ['cmjoin', 'cmadd'].map(id => { const el = b.querySelector('#' + id); return el ? { id, v: el.value, f: document.activeElement === el, s: el.selectionStart, e: el.selectionEnd } : null; }).filter(Boolean) : [];
  b.innerHTML = view === 'game' ? gameScreen()
    : view === 'host' ? hostScreen()
    : view === 'review' ? reviewScreen()
    : view === 'replay' ? replayScreen()
    : view === 'stats' ? statsScreen()
    : lobbyScreen();
  afterPaint();
  for (const x of pin) { const el = b.querySelector('#' + x.id); if (el) { el.value = x.v; if (x.f) { el.focus(); try { el.setSelectionRange(x.s, x.e); } catch {} } } }
  frEnsure();
  if (view === 'game') {
    const lg = b.querySelector('#cmchatlog'); if (lg) lg.scrollTop = stick ? lg.scrollHeight : top0;
    if (keep && keep.focus) { const ci = b.querySelector('#cmchat'); if (ci) { ci.focus(); try { ci.setSelectionRange(keep.s, keep.e); } catch {} } }
  }
}

function afterPaint() {
  const b = host();
  if (view === 'game') {
    const ml = b.querySelector('.cm-mvl');
    if (ml) {
      const on = viewPly != null ? ml.querySelector('.cm-mvbtn.on') : null;
      if (on) ml.scrollTop = Math.max(0, on.offsetTop - ml.clientHeight / 2);   // telusur riwayat: langkah aktif tetap terlihat
      else if (viewPly == null) ml.scrollTop = ml.scrollHeight;
    }
  }
  if (CN()) CN().attach();     // render mengganti seluruh papan: pasang lagi indikator langkah yang masih aktif
}

/* ---------- lobby ---------- */
function lobbyScreen() {
  const back = '<button class="gm-back" type="button" data-act="hub">' + SVG.back + 'Semua game</button>';
  if (!atok || !aOn) {
    return back + '<div class="gm-panel"><h2>Catur Multiplayer</h2>' +
      '<p class="gm-hint">Lawan teman lewat kode ruangan: main bersamaan, lengkap dengan analisis permainan, statistik, dan replay.</p>' +
      '<button class="gm-btn full" type="button" data-act="login">Masuk dulu</button></div>';
  }
  return preScreen();
}
let pickColor = 'r';

/* ============================================================
   LAYAR SEBELUM MAIN (menggantikan lobi lama): langsung tampil seperti saat bermain, bidak lawan masih kosong.
   Panel kanan: "Info room" (buat room / masuk dengan kode / permainanmu) dan "Teman" (undang teman langsung ke room;
   belum punya room -> room dibuat otomatis saat menekan Undang). Daftar teman & undangan masuk dari long-poll /api/auth/fr/sync.
   ============================================================ */
let fr = { friends: null, incoming: [], outgoing: [], roomInv: [], err: '', add: '' };
let preTab = 'info', frLive = false, frV = 0, frSig = '', frIncSig = '', frSent = {}, frBusy = {}, frSeenInv = null;
const preOn = () => (view === 'lobby' || view === 'host') && inTab() && !!atok && !!aOn;
const START_BOARD = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';
const myName = () => { try { return store.get('authname') || 'Kamu'; } catch { return 'Kamu'; } };
const frBadge = () => (fr.incoming ? fr.incoming.length : 0) + (fr.roomInv ? fr.roomInv.length : 0);

function frApply(r) {
  for (const ev of r.events || []) {
    if (ev.t === 'friends') fr.friends = ev.friends || [];
    else if (ev.t === 'invites') fr._incIds = (ev.incoming || []).map(x => x.id).join(',') + '|' + (ev.outgoing || []).map(x => x.id).join(',');
    else if (ev.t === 'roominv') fr.roomInv = ev.list || [];
  }
}
async function frList() {   // permintaan pertemanan lengkap dengan nama (sync hanya memuat id)
  try { const r = await aApi('fr/list', {}); if (r && r.ok) { fr.friends = r.friends || []; fr.incoming = r.incoming || []; fr.outgoing = r.outgoing || []; fr.err = ''; } }
  catch (e) { fr.err = e.message || 'Gagal memuat teman.'; }
}
async function frLoop() {
  if (frLive) return;
  frLive = true;
  let first = true;
  try {
    while (preOn()) {
      if (document.hidden) { await sleep(3000); continue; }
      let r = null;
      try { r = await aApi('fr/sync', { v: frV, wait: first ? 0 : 1 }); }
      catch (e) { if (e.status === 401) break; fr.err = e.message || ''; await sleep(5000); continue; }
      if (!preOn()) break;
      if (!r || !r.ok) { await sleep(5000); continue; }
      frV = r.v || 0; frApply(r);
      if (first || fr._incIds !== frIncSig) { frIncSig = fr._incIds; await frList(); }
      first = false;
      const sig = JSON.stringify([fr.friends, fr.incoming, fr.outgoing, fr.roomInv]);
      if (sig !== frSig) {
        frSig = sig;
        const codes = (fr.roomInv || []).map(x => x.code);
        if (frSeenInv) for (const x of fr.roomInv || []) if (!frSeenInv.includes(x.code)) toast(x.by.name + ' mengajakmu main catur');
        frSeenInv = codes;
        render();
      }
    }
  } finally { frLive = false; }
}
function frEnsure() { if (!frLive && preOn()) frLoop(); }

async function inviteFriend(un) {
  if (!un || frBusy[un]) return;
  frBusy[un] = 1; render();
  try {
    if (!room) { const ok = await createRoom(); if (!ok) throw new Error(msg[0] || 'Gagal membuat room.'); }
    const r = await aApi('fr/roominv', { username: un, code: room.code });
    if (!r || !r.ok) throw new Error((r && r.error) || 'Gagal mengirim undangan.');
    frSent[un] = Date.now(); msg = ['', '']; toast('Undangan terkirim');
  } catch (e) { msg = [e.message || 'Gagal mengundang.', 'err']; toast(msg[0]); }
  delete frBusy[un]; render();
}
async function addFriend() {
  const inp = $('cmadd'), un = (inp ? inp.value : '').trim().toLowerCase().replace(/^@/, '');
  if (!un) return;
  try { const r = await aApi('fr/invite', { username: un }); if (r && r.ok) { fr.add = ''; msg = ['Permintaan pertemanan terkirim ke @' + un + '.', 'ok']; toast('Permintaan pertemanan terkirim'); await frList(); } else { msg = [(r && r.error) || 'Gagal.', 'err']; toast(msg[0]); } }
  catch (e) { msg = [e.message || 'Gagal mengirim permintaan.', 'err']; toast(msg[0]); }
  render();
}
async function frAnswer(id, accept) {
  try { await aApi(accept ? 'fr/accept' : 'fr/decline', { id }); } catch (e) { msg = [e.message || 'Gagal.', 'err']; }
  await frList(); render();
}
async function clearRoomInv(code) {
  fr.roomInv = (fr.roomInv || []).filter(x => x.code !== code); render();
  try { await aApi('fr/roominv/clear', { code }); } catch {}
}

function prePlayer(who, isMe, label) {
  return '<div class="cm-pl"><span class="cm-pl-av" aria-hidden="true">' + (isMe ? avIn(myAv(), who) : '?') + '</span>' +
    '<span class="cm-pl-m"><b>' + esc(who) + (isMe ? ' (kamu)' : '') + '</b></span>' +
    '<span class="cm-pp" style="display:flex;align-items:center;gap:8px"><span class="cm-turnchip">' + label + '</span></span></div>';
}
function infoPane() {
  let h = '';
  if (room) {
    h += '<div class="cm-room"><p class="gm-hint" style="margin:0 0 8px">Kamu main <b>' + (room.color === 'w' ? 'Putih' : 'Hitam') + '</b>. Bagikan kode ini ke lawanmu:</p>' +
      '<div class="cm-room-code"><b>' + esc(room.code) + '</b><button type="button" class="cm-copy" data-cm="copycode" aria-label="Salin kode">' + SVG.copy + '</button></div>' +
      '<button class="gm-ghost" type="button" data-cm="copylink">Salin tautan ajakan</button>' +
      '<div class="cm-room-wait"><span class="dot"></span>Menunggu lawan masuk…</div>' +
      '<p class="cm-ttl" id="cm-ttl" role="timer">Kode berlaku 60:00</p>' +
      '<button class="gm-ghost" type="button" data-cm="cancelroom">Batalkan room</button></div>';
  } else {
    h += '<div class="cm-pre-sec"><h4>Buat room</h4><div class="cm-colorpick" role="radiogroup" aria-label="Pilih warna">' +
      [['w', 'Putih'], ['b', 'Hitam'], ['r', 'Acak']].map(c => '<button type="button" class="cm-cbtn" role="radio" aria-checked="' + (pickColor === c[0]) + '" data-cm="pick" data-v="' + c[0] + '">' + c[1] + '</button>').join('') + '</div>' +
      '<button class="gm-btn full" type="button" data-cm="createroom">Buat kode room</button></div>' +
      '<div class="cm-pre-sec"><h4>Masuk dengan kode</h4><div class="cm-joinrow"><input class="cm-code" id="cmjoin" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABC234" aria-label="Kode room" enterkeyhint="go"><button class="gm-btn" type="button" data-cm="join">Masuk</button></div></div>';
  }
  const gl = (lobby.games || []).slice(0, 5);
  if (gl.length) h += '<div class="cm-pre-sec"><h4>Permainanmu' + (lobby.active ? ' · ' + lobby.active + ' aktif' : '') + '</h4><div class="cm-list">' + gl.map(rowHtml).join('') + '</div></div>';
  h += '<button class="cm-more" type="button" data-cm="openstats">Statistik caturku</button>';
  return h;
}
function friendsPane() {
  let h = '';
  const inv = fr.roomInv || [];
  if (inv.length) h += '<div class="cm-pre-sec"><h4>Diajak main</h4>' + inv.map(x => '<div class="cm-fr"><span class="cm-row-av" aria-hidden="true">' + avIn(x.by.avatar, x.by.name) + '</span><span class="cm-fr-m"><b>' + esc(x.by.name) + '</b><small>@' + esc(x.by.username) + ' · kamu ' + (x.color === 'w' ? 'Putih' : 'Hitam') + '</small></span>' +
    '<button class="gm-btn" type="button" data-cm="joininv" data-code="' + esc(x.code) + '">Gabung</button><button class="gm-ghost" type="button" data-cm="declineinv" data-code="' + esc(x.code) + '" aria-label="Abaikan">✕</button></div>').join('') + '</div>';
  const inc = fr.incoming || [];
  if (inc.length) h += '<div class="cm-pre-sec"><h4>Permintaan teman</h4>' + inc.map(x => {
    const v = x.fromView || {};
    return '<div class="cm-fr"><span class="cm-row-av" aria-hidden="true">' + avIn(v.avatar, v.name) + '</span><span class="cm-fr-m"><b>' + esc(v.name || 'Pengguna') + '</b><small>@' + esc(v.username || '') + '</small></span>' +
      '<button class="gm-btn" type="button" data-cm="fraccept" data-id="' + esc(x.id) + '">Terima</button><button class="gm-ghost" type="button" data-cm="frdecline" data-id="' + esc(x.id) + '" aria-label="Tolak">✕</button></div>';
  }).join('') + '</div>';
  h += '<div class="cm-pre-sec"><h4>Teman' + (room ? ' · undang ke room ' + esc(room.code) : '') + '</h4>';
  if (fr.friends == null) h += '<div class="cm-skel"><i></i><i></i></div>';
  else if (!fr.friends.length) h += '<div class="cm-empty-mini">Belum ada teman. Tambahkan lewat username di bawah.</div>';
  else {
    const fs = fr.friends.slice().sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
    h += fs.map(f => {
      const sent = frSent[f.username] && Date.now() - frSent[f.username] < 120000, busy = !!frBusy[f.username];
      return '<div class="cm-fr"><span class="cm-row-av" aria-hidden="true">' + avIn(f.avatar, f.name) + '</span><span class="cm-fr-m"><b>' + esc(f.name) + '</b><small><span class="cm-pres' + (f.online ? ' on' : '') + '"></span> ' + (f.online ? 'online' : 'offline') + ' · @' + esc(f.username) + '</small></span>' +
        '<button class="gm-ghost cm-inv" type="button" data-cm="invite" data-u="' + esc(f.username) + '"' + (busy || f.inv === false ? ' disabled' : '') + (f.inv === false ? ' title="Temanmu sedang tidak menerima undangan"' : '') + '>' + (busy ? '…' : f.inv === false ? 'Dimatikan' : sent ? 'Kirim lagi' : 'Undang') + '</button></div>';
    }).join('');
  }
  h += '</div><div class="cm-pre-sec"><h4>Tambah teman</h4><div class="cm-joinrow"><input class="cm-code" id="cmadd" maxlength="20" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="username" aria-label="Username teman" enterkeyhint="send" style="text-transform:none;letter-spacing:0"><button class="gm-btn" type="button" data-cm="addfriend">Kirim</button></div></div>';
  if (fr.err) h += '<div class="cm-empty-mini">' + esc(fr.err) + '</div>';
  return h;
}
function preScreen() {
  const back = '<button class="gm-back" type="button" data-act="hub">' + SVG.back + 'Semua game</button>';
  const my = room ? room.color : (pickColor === 'b' ? 'b' : 'w');
  const board = START_BOARD.split('').map(c => c !== '.' && isW(c) === (my === 'w') ? c : '.').join('');   // bidak lawan dikosongkan
  const eff = my === 'b';
  const bd = boardHtml(board, { flip: eff, interactive: false });
  const bn = frBadge();
  const tabs = '<div class="cm-tabs" role="tablist">' +
    '<button type="button" role="tab" class="cm-tab' + (preTab === 'info' ? ' on' : '') + '" aria-selected="' + (preTab === 'info') + '" data-cm="ptab" data-t="info">' + SVG.list + '<span>Info room</span></button>' +
    '<button type="button" role="tab" class="cm-tab' + (preTab === 'friends' ? ' on' : '') + '" aria-selected="' + (preTab === 'friends') + '" data-cm="ptab" data-t="friends">' + SVG.users + '<span>Teman</span><i class="cm-tb"' + (bn ? '' : ' hidden') + '>' + (bn > 9 ? '9+' : bn) + '</i></button></div>';
  const wait = room ? '<span class="dot"></span> menunggu' : 'kosong';
  return back + '<div class="cm-game cm-pre"><div class="cm-main">' +
    prePlayer('Menunggu lawan…', false, wait) + '<div class="cm-brow">' + bd + '</div>' + prePlayer(myName(), true, my === 'w' ? 'putih' : 'hitam') +
    '</div><div class="cm-side"><div class="cm-panel">' + tabs +
    '<div class="cm-pane cm-pane-pre" role="tabpanel">' + (preTab === 'friends' ? friendsPane() : infoPane()) + '</div>' +
    '<div class="cm-foot"><div class="cm-status' + (msg[1] ? ' ' + msg[1] : '') + '" role="status">' + esc(msg[0]) + '</div></div></div></div></div>';
}

function rowHtml(g) {
  const res = g.result;
  const isAborted = g.status === 'aborted';
  const mine = g.you === 'w' ? 'w' : 'b';
  let right = '', acts = '';
  if (g.status === 'active') {
    right = '<b>' + (g.yourTurn ? 'Giliranmu' : 'Menunggu') + '</b><span>' + g.ply + ' langkah</span>';
    acts = '<button class="gm-ghost" type="button" data-cm="open" data-id="' + esc(g.id) + '">Lanjutkan</button>';
  } else if (isAborted) {
    right = '<b>*</b><span>dibatalkan</span>';
  } else if (res) {
    const won = res.won === 'd' ? 'Seri' : res.won === mine ? 'Menang' : 'Kalah';
    right = '<b style="color:' + (res.won === 'd' ? 'var(--mut)' : res.won === mine ? 'var(--ok)' : 'var(--rec)') + '">' + esc(res.score) + '</b><span>' + esc(won) + ' · ' + esc(REASONS[res.reason] || res.reason) + '</span>';
    acts = '<button class="gm-ghost" type="button" data-cm="review" data-id="' + esc(g.id) + '">' + (g.reviewed ? 'Analisis' : 'Analisis ✦') + '</button>' +
      '<button class="gm-ghost" type="button" data-cm="replay" data-id="' + esc(g.id) + '">Replay</button>';
  }
  return '<div class="cm-row"><span class="cm-row-av" aria-hidden="true">' + avIn(g.opp && g.opp.avatar, g.opp && g.opp.name) + '</span>' +
    '<span class="cm-row-m"><b>' + esc((g.opp && g.opp.name) || 'Lawan') + '</b><small>' + (g.status === 'active' ? 'sedang berjalan' : isAborted ? 'dibatalkan' : 'selesai') + ' · ' + ago(g.updatedAt) + '</small></span>' +
    '<span class="cm-res">' + right + '</span>' + acts + '</div>';
}

/* ---------- host: menunggu lawan ---------- */
function hostScreen() { return lobbyScreen(); }   // room dibuat = layar yang sama (preScreen), hanya panel Info room yang berubah

/* ============================================================
   JAM CATUR: 10 menit per pemain (angka & aturan ada di server, lib/chessmp.js).
   Client hanya menghitung mundur dari angka terakhir yang dikirim server (game.clock = { w, b, run, tc, _at }),
   lalu menggambar dua bar vertikal di kiri papan. Yang sedang jalan menyusut, yang menunggu berhenti & redup.
   Bar/angka diperbarui langsung di DOM (tanpa render ulang), jadi tidak mengganggu drag bidak.
   ============================================================ */
function clkNow() {
  const c = game && game.clock; if (!c) return null;
  const el = c.run && game.status === 'active' ? Math.max(0, performance.now() - (c._at || 0)) : 0;
  return { w: Math.max(0, c.w - (c.run === 'w' ? el : 0)), b: Math.max(0, c.b - (c.run === 'b' ? el : 0)), run: c.run, tc: c.tc || 600000 };
}
function fmtClk(ms) {
  if (ms <= 0) return '0:00';
  if (ms < 10000) return '0:0' + (Math.floor(ms / 100) / 10).toFixed(1);      // < 10 dtk: tampil per sepersepuluh detik
  const t = Math.ceil(ms / 1000);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
const clkLv = ms => ms < 20000 ? 'crit' : ms < 60000 ? 'low' : 'ok';
function clkPaint() {
  if (view !== 'game' || !game || !game.clock) return;
  const n = clkNow(); if (!n) return;
  const live = game.status === 'active';
  document.querySelectorAll('[data-clk]').forEach(el => {
    const c = el.dataset.clk, v = n[c], t = fmtClk(v);
    if (el.textContent !== t) el.textContent = t;
    el.dataset.lv = live ? clkLv(v) : 'ok';
    el.classList.toggle('on', live && game.turn === c);
  });
  document.querySelectorAll('[data-clkbar]').forEach(el => {
    const c = el.dataset.clkbar, v = n[c], f = el.firstElementChild;
    if (f) f.style.transform = 'scaleY(' + Math.min(1, v / n.tc).toFixed(4) + ')';
    el.dataset.lv = live ? clkLv(v) : 'ok';
    el.classList.toggle('on', live && game.turn === c);
    el.classList.toggle('run', live && n.run === c);
  });
  // jam pemain yang jalan sudah 0 di layar ini: minta server memastikan (server yang memutuskan kalah-waktu)
  if (live && n.run && n[n.run] <= 0) {
    const key = game.id + ':' + game.ply;
    if (clkZeroKey !== key) { clkZeroKey = key; setTimeout(clkResolve, 700); }
  }
}
let clkZeroKey = '';
async function clkResolve() {
  if (!game || game.status !== 'active') return;
  await fetchGame(game.id, true);      // server menyelesaikan permainan kalau memang habis (fetchGame lalu memunculkan hasilnya)
  clkZeroKey = '';                     // masih aktif (selisih sepersekian detik)? biarkan tick berikutnya mencoba lagi
}
/* Jam pemain diperbarui 5x/dtk — HANYA selama layar permainan aktif & halaman kelihatan.
   (Dulu: interval jalan terus dari halaman dibuka, apa pun tabnya -> CPU terpakai terus.) */
let clkIv = 0, clkOn = false;
function clkArm() {
  const need = clkOn && !document.hidden;
  if (need && !clkIv) clkIv = setInterval(clkPaint, 200);
  else if (!need && clkIv) { clearInterval(clkIv); clkIv = 0; }
}
function clkWatch(on) { clkOn = !!on; clkArm(); }
document.addEventListener('visibilitychange', clkArm);
function clkBarsHtml(g, topColor, bottomColor) {
  const n = clkNow(); if (!n) return '';
  const bar = c => '<div class="cm-clk ' + c + (g.status === 'active' && g.turn === c ? ' on' : '') + (g.status === 'active' && n.run === c ? ' run' : '') + '" data-clkbar="' + c + '" data-lv="' + (g.status === 'active' ? clkLv(n[c]) : 'ok') + '" title="' + (c === 'w' ? 'Waktu Putih' : 'Waktu Hitam') + '"><i style="transform:scaleY(' + Math.min(1, n[c] / n.tc).toFixed(4) + ')"></i></div>';
  return '<div class="cm-clks" role="group" aria-label="Sisa waktu">' + bar(topColor) + bar(bottomColor) + '</div>';
}

/* ============================================================
   LAYAR PERMAINAN
   ============================================================ */
function gameScreen() {
  const back = '<button class="gm-back" type="button" data-act="hub">' + SVG.back + 'Semua game</button>';
  if (!game) return back + '<div class="gm-panel"><h2>Catur Multiplayer</h2><p class="gm-hint">Memuat permainan…</p></div>';
  const g = game;
  const yourTurn = g.status === 'active' && g.yourTurn;
  // orientasi efektif: pemain selalu di bawah saat mulai (hitam -> papan diputar); tombol putar membaliknya
  const eff = (g.you === 'b') !== flip;
  const bottomColor = eff ? (g.you === 'w' ? 'b' : 'w') : g.you;
  const topColor = bottomColor === 'w' ? 'b' : 'w';
  // kotak raja untuk indikator skak. Server mengirim check:-1 saat permainan SUDAH SELESAI (termasuk
  // skakmat), jadi raja yang mati diturunkan di sini hanya untuk tampilan (kebenaran aturan tetap server).
  let checkIdx = g.check == null ? -1 : g.check;
  if (checkIdx < 0 && g.status !== 'active' && g.result && g.result.reason === 'mate') {
    checkIdx = g.board.indexOf(g.result.won === 'w' ? 'k' : 'K');
  }
  // bidak tertangkap diturunkan dari papan (respons sync tidak memuat capsW/capsB; penurunan
  // otomatis benar lagi setelah promosi juga, pion yang "hilang" tetap terhitung)
  const dc = deriveCaps(g.board);
  const cn0 = clkNow();
  const pl = c => {
    const who = c === 'w' ? g.white : g.black;
    const isMe = c === g.you;
    const diff = matVal(dc.w) - matVal(dc.b);             // selisih material (putih di atas)
    const mine = c === 'w' ? dc.b : dc.w;                 // bidak musuh yang tertangkap pemain c
    const turn = g.status === 'active' && g.turn === c;
    const online = isMe ? true : (g.opp && g.opp.online !== undefined ? g.opp.online : true);
    return '<div class="cm-pl' + (turn ? ' turn' : '') + '">' +
      '<span class="cm-pl-av" aria-hidden="true">' + avIn(who && who.avatar, who && who.name) + '</span>' +
      '<span class="cm-pl-m"><b>' + esc((who && who.name) || (c === 'w' ? 'Putih' : 'Hitam')) + (isMe ? ' (kamu)' : '') + '</b>' +
      (isMe ? '' : '<span class="cm-pres' + (online ? ' on' : '') + '" title="' + (online ? 'Lawan online' : 'Lawan tampak offline') + '"></span>') + '</span>' +
      '<span class="cm-pp" style="display:flex;align-items:center;gap:8px">' +
      '<span class="cm-pc' + (c === 'b' ? ' w' : '') + '" style="font-family:' + "'Segoe UI Symbol','Noto Sans Symbols 2','DejaVu Sans',serif" + '">' + capStr(mine) + (diff !== 0 && (c === 'w' ? diff > 0 : diff < 0) ? ' <b>+' + Math.abs(diff) + '</b>' : '') + '</span>' +
      '<span class="cm-turnchip' + (turn ? (c === g.you ? ' me' : '') : '') + '">' + (turn ? (c === g.you ? 'Giliranmu' : 'Lawan') : (c === 'w' ? 'putih' : 'hitam')) + '</span></span>' +
      (cn0 ? '<span class="cm-tm' + (turn ? ' on' : '') + '" data-clk="' + c + '" data-lv="' + (g.status === 'active' ? clkLv(cn0[c]) : 'ok') + '" role="timer" aria-label="Sisa waktu ' + (c === 'w' ? 'Putih' : 'Hitam') + '">' + fmtClk(cn0[c]) + '</span>' : '') + '</div>';
  };
  const arrows = [];
  if (hintOk() && hint && hint.best) arrows.push({ f: hint.best.from, t: hint.best.to, color: hint.k === 'brilliant' ? '#26c2a3' : '#f5c542', op: .85 });
  // telusur riwayat (hanya tampilan): papan diambil dari pelacak analisis; interaksi dimatikan sampai kembali ke posisi terkini
  const C = CN();
  const vp = (viewPly != null && C && C.ok(g.id) && viewPly >= 0 && viewPly < (g.ply || 0) && C.board(g.id, viewPly)) ? viewPly : null;
  if (vp == null) viewPly = null;
  const shown = vp != null ? C.board(g.id, vp) : (premoves.length && isPre() ? vBoard() : g.board);
  const mine = new Set();   // bidakmu yang bisa jalan: kursor grab + boleh diseret (touch-action:none hanya di kotak ini)
  if (vp == null && canAct()) for (let k = 0; k < 64; k++) { const pc = shown[k]; if (pc && pc !== '.' && isW(pc) === (g.you === 'w') && movesOf(k)) mine.add(k); }
  const board = boardHtml(shown, {
    mine,
    flip: eff, last: vp != null ? C.last(g.id, vp) : (g.last || null), check: vp != null ? -1 : checkIdx, sel: vp != null ? -1 : sel,
    targets: vp == null && sel >= 0 ? (movesOf(sel) || []) : [],
    interactive: canAct(), arrows: vp != null ? '' : arrowSvg(arrows)
  });
  const hview = vp != null ? (() => {
    const rt = C.get(g.id, vp), sn = (g.sans && g.sans.length) ? g.sans[g.sans.length - (g.ply - vp) - 1] : '';
    return '<div class="cm-hview" role="status"><span>' + (vp === 0 ? 'Posisi awal' : 'Langkah <b>' + Math.ceil(vp / 2) + (vp % 2 ? '.' : '…') + ' ' + esc(sn || '') + '</b>' + (rt ? ' · ' + esc(C.META[rt.k].n) : '')) + '</span>' +
      '<button class="gm-ghost" type="button" data-cm="hstep" data-v="live">Posisi terkini</button></div>';
  })() : '';
  const histNav = (C && C.ok(g.id) && (g.ply || 0) > 0) ?
    '<button class="gm-ghost cm-flip" type="button" data-cm="hstep" data-v="prev" aria-label="Langkah sebelumnya">' + SVG.prev + '</button>' +
    '<button class="gm-ghost cm-flip" type="button" data-cm="hstep" data-v="next" aria-label="Langkah berikutnya"' + (vp == null ? ' disabled' : '') + '>' + SVG.next + '</button>' : '';
  const status = g.status !== 'active'
    ? '<span>' + (g.result ? esc(g.result.score) + ' · ' + esc(REASONS[g.result.reason] || g.result.reason) : 'selesai') + '</span>'
    : yourTurn
      ? '<span class="dot" style="background:var(--ok)"></span><span>' + (checkIdx >= 0 ? '<b style="color:var(--rec)">Skak! </b>' : '') + 'Giliranmu</span>'
      : '<span class="dot"></span><span>Menunggu lawan' + (checkIdx >= 0 ? ' · <b style="color:var(--rec)">kamu diskak!</b>' : '') + '</span>';
  const drawChip = g.draw ? (g.draw.mine ? '<span class="cm-turnchip">tawaran seri menunggu lawan…</span>' : '') : '';
  const acts = '<div class="cm-acts">' +
    (g.status === 'active' ?
    '<button class="gm-ghost" type="button" data-cm="resign"' + (resignArm ? ' data-arm="1"' : '') + '>' + (g.ply < 2 ? (resignArm ? 'Tap lagi: batalkan' : 'Batalkan') : (resignArm ? 'Tap lagi: menyerah' : 'Menyerah')) + '</button>' +
    '<button class="gm-ghost" type="button" data-cm="draw">' + SVG.half.replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px"') + ' Seri</button>' +
    (hintOk() ? '<button class="gm-ghost" type="button" data-cm="hint"' + (yourTurn ? '' : ' disabled') + '>' + (hintBusy ? 'Menghitung…' : 'Hint') + '</button>' : '') : '') +
    (window.CHSFX ? CHSFX.btn('data-cm="snd"') : '') + histNav + '<button class="gm-ghost cm-flip" type="button" data-cm="flip" aria-label="Putar papan">' + SVG.flip + '</button></div>';
  const done = g.status !== 'active' && g.result ? '<div class="cm-pgn">' +
    '<button class="gm-ghost" type="button" data-cm="copypgn">Salin PGN</button>' +
    (g.status === 'done' ? '<button class="gm-ghost" type="button" data-cm="review" data-id="' + esc(g.id) + '">Analisis</button><button class="gm-ghost" type="button" data-cm="replay" data-id="' + esc(g.id) + '">Replay</button>' : '') +
    '<button class="gm-ghost" type="button" data-cm="lobby">Ke lobby</button></div>' : '';
  const totalPly = g.ply || (g.sans ? g.sans.length : 0);
  const chatOn = g.status !== 'aborted';
  if (!chatOn) sideTab = 'moves';
  const un = unreadN();
  const cur = vp == null ? totalPly : vp;
  const navBtn = (v, ic, lab, dis) => '<button class="cm-nb" type="button" data-cm="hstep" data-v="' + v + '" aria-label="' + lab + '"' + (dis ? ' disabled' : '') + '>' + ic + '</button>';
  const canNav = !!(C && C.ok(g.id) && totalPly > 0);
  const navRow = '<div class="cm-nav">' +
    navBtn('first', SVG.first, 'Awal', !canNav || cur <= 0) + navBtn('prev', SVG.prev, 'Langkah sebelumnya', !canNav || cur <= 0) +
    navBtn('next', SVG.next, 'Langkah berikutnya', !canNav || vp == null) + navBtn('live', SVG.last, 'Posisi terkini', !canNav || vp == null) + '</div>';
  const acts2 = '<div class="cm-acts2">' +
    (g.status === 'active' ?
      '<button class="cm-ab' + (resignArm ? ' arm' : '') + '" type="button" data-cm="resign">' + SVG.flag + '<span>' + (g.ply < 2 ? (resignArm ? 'Tap lagi' : 'Batalkan') : (resignArm ? 'Tap lagi' : 'Menyerah')) + '</span></button>' +
      '<button class="cm-ab" type="button" data-cm="draw">' + SVG.half + '<span>Seri</span></button>' +
      (hintOk() ? '<button class="cm-ab" type="button" data-cm="hint"' + (yourTurn ? '' : ' disabled') + '>' + SVG.bulb + '<span>' + (hintBusy ? '…' : 'Hint') + '</span></button>' : '') : '') +
    '<button class="cm-ab" type="button" data-cm="flip" aria-label="Putar papan">' + SVG.flip + '<span>Putar</span></button>' +
    '<button class="cm-ab" type="button" data-cm="theme" aria-label="Ganti tema papan">' + SVG.palette + '<span>' + esc((THEMES.find(t => t[0] === boardTheme) || THEMES[0])[1]) + '</span></button>' +
    (window.CHSFX ? '<button class="cm-ab" type="button" data-cm="snd" aria-pressed="' + CHSFX.on() + '" aria-label="' + (CHSFX.on() ? 'Matikan suara' : 'Nyalakan suara') + '">' + CHSFX.icon(CHSFX.on()) + '<span>Suara</span></button>' : '') + '</div>';
  const tabs = '<div class="cm-tabs" role="tablist">' +
    '<button type="button" role="tab" class="cm-tab' + (sideTab === 'moves' ? ' on' : '') + '" aria-selected="' + (sideTab === 'moves') + '" data-cm="tab" data-t="moves">' + SVG.list + '<span>Langkah</span></button>' +
    (chatOn ? '<button type="button" role="tab" class="cm-tab' + (sideTab === 'chat' ? ' on' : '') + '" aria-selected="' + (sideTab === 'chat') + '" data-cm="tab" data-t="chat">' + SVG.chat + '<span>Chat</span><i class="cm-tb" data-cm-badge' + (un ? '' : ' hidden') + '>' + (un > 9 ? '9+' : un) + '</i></button>' : '') + '</div>';
  const moves = '<div class="cm-pane cm-pane-moves"' + (sideTab === 'moves' ? '' : ' hidden') + ' role="tabpanel">' +
    (g.sans && g.sans.length ? '<div class="cm-mvl">' + sanRowsHtml(g.sans, totalPly, vp == null ? -1 : vp, false, null, C && C.ok(g.id) ? g.id : null) + '</div>' : '<p class="gm-cap cm-nomv">Belum ada langkah.<br>Putih melangkah lebih dulu.</p>') +
    hview + '</div>';
  const chat = chatOn ? '<div class="cm-pane cm-pane-chat"' + (sideTab === 'chat' ? '' : ' hidden') + ' role="tabpanel">' + chatHtml(g) + '</div>' : '';
  // HP: panel samping (langkah, chat, tombol aksi) disembunyikan, dibuka lewat tombol dock (public/chesstray.js + chessfit.css); di layar lebar dock tidak tampil
  const dockSt = vp != null ? 'Melihat langkah lama' : (msg[0] ? esc(msg[0]) : status) + drawChip;
  const dock = '<div class="ch-dock"><span class="ch-dock-st" aria-hidden="true">' + dockSt + '</span>' +
    '<button type="button" class="ch-dock-btn" data-tray aria-expanded="false" aria-label="Buka atau tutup panel langkah, chat, dan menu">' + SVG.list + '<span class="on-closed">' + (chatOn ? 'Chat &amp; menu' : 'Menu') + '</span><span class="on-open">Tutup</span>' +
    (chatOn ? '<i class="cm-tb" data-cm-dockbadge' + (un ? '' : ' hidden') + '>' + (un > 9 ? '9+' : un) + '</i>' : '') + '</button></div>';
  return back + '<div class="cm-game"><div class="cm-main">' +
    pl(topColor) + '<div class="cm-brow">' + clkBarsHtml(g, topColor, bottomColor) + board + '</div>' + pl(bottomColor) + (promo ? promoHtml() : '') + dock +
    '</div><div class="cm-side"><div class="cm-panel">' + tabs + moves + chat +
    '<div class="cm-foot"><div class="cm-status' + (msg[1] ? ' ' + msg[1] : '') + '" role="status">' + (msg[0] ? esc(msg[0]) : status) + drawChip + '</div>' +
    navRow + acts2 + done + '</div></div></div></div>' + overlaysHtml();
}

function promoHtml() {
  const white = game && game.you === 'w';
  return '<div class="cm-promo" role="dialog" aria-label="Pilih bidak promosi"><span style="width:100%;text-align:center;font-size:13px;color:var(--mut)">Pionnya jadi apa?</span>' +
    ['Q', 'R', 'B', 'N'].map(x => '<button type="button" class="ch-pr" data-cm="pickpromo" data-p="' + x + '" aria-label="Promosi ' + CH_NAME[x.toLowerCase()] + '"><span class="ch-p ' + (white ? 'ch-w' : 'ch-b') + '" style="position:static;display:grid;place-items:center;font-size:30px">' + CH_G[x.toLowerCase()] + '</span></button>').join('') +
    '<button type="button" class="ch-prx" data-cm="cancelpromo">Batal</button></div>';
}

function overlaysHtml() {
  let h = '';
  if (game && game.status !== 'active' && !resultShown && game.result && view === 'game') {
    h += resultModalHtml();
    ensureResultReview();
  }
  if (game && game.draw && !game.draw.mine && drawShownFor !== game.draw.by + ':' + (game.draw.at || '') && game.status === 'active') {
    drawShownFor = game.draw.by + ':' + (game.draw.at || '');
    h += '<div class="cm-ovl" data-cm-ovl="draw" role="dialog" aria-modal="true"><div class="cm-modal">' +
      '<h3>Tawaran Seri</h3><p class="sub">' + esc((oppOf() && oppOf().name) || 'Lawan') + ' menawarkan hasil seri. Tawaran hangus otomatis setelah 90 detik; melangkah berarti menolak.</p>' +
      '<div class="row"><button class="gm-btn" type="button" data-cm="drawaccept">Terima seri</button><button class="gm-ghost" type="button" data-cm="drawdecline">Tolak</button></div></div></div>';
  }
  return h;
}

/* ============================================================
   MODAL HASIL + RINGKASAN REVIEW (gaya chess.com)
   ============================================================ */
const MARK = {
  great: { c: '#6b9bd1', g: '!' }, best: { c: '#81b64c', g: 'star' }, excellent: { c: '#81b64c', g: 'thumb' },
  mistake: { c: '#f0a037', g: '?' }, miss: { c: '#ee6b5e', g: 'x' }, blunder: { c: '#d93a32', g: '??' }
};
const MK_PATH = {
  star: '<path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.9-3.8 5.4-.8z" fill="#fff"/>',
  thumb: '<path d="M8 11v8H5v-8zM10 11l3-6c1.4 0 2.2 1.1 1.9 2.4L14.4 10H19a1.6 1.6 0 011.6 1.9l-1.1 6A1.8 1.8 0 0117.8 19H10z" fill="#fff"/>',
  x: '<path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/>'
};
function markIcon(k, size) {
  const m = MARK[k]; if (!m) return '';
  const body = MK_PATH[m.g] || '<text x="12" y="16.6" text-anchor="middle" font-size="' + (m.g.length > 1 ? 12 : 15) + '" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">' + m.g + '</text>';
  return '<svg class="cm-mk" viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="' + m.c + '"/>' + body + '</svg>';
}
const TROPHY = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M7 3h10v5a5 5 0 01-10 0z" fill="#f5c542"/><path d="M7 5H4v1.5A3.5 3.5 0 007.6 10M17 5h3v1.5A3.5 3.5 0 0116.4 10" fill="none" stroke="#f5c542" stroke-width="1.6"/><path d="M11 13h2v3h-2zM8 19.5h8M9 16h6v3.5H9z" fill="#c9972a" stroke="#c9972a" stroke-width="1"/></svg>';

/* estimasi rating permainan dari akurasi (perkiraan, bukan rating resmi) */
function gameRating(acc) {
  if (acc == null) return null;
  const t = Math.max(0, (acc - 45) / 55);
  return Math.max(100, Math.min(3200, Math.round((100 + 3100 * t * t) / 50) * 50));
}
const MAT_V = { n: 3, b: 3, r: 5, q: 9 };
function nonPawnMat(board) { let t = 0; for (const ch of board) t += MAT_V[ch.toLowerCase()] || 0; return t; }

/* fase permainan per langkah: Pembukaan (≤10 langkah), Endgame (material tinggal sedikit),
   sisanya Taktik (ada tangkapan/skak) atau Strategi (langkah tenang). Rating tiap fase = rata-rata akurasi. */
function phaseRatings(rv, rp) {
  const out = { w: {}, b: {} };
  const bucket = { w: { open: [], tact: [], strat: [], end: [] }, b: { open: [], tact: [], strat: [], end: [] } };
  const posBd = ply => ply <= 1 ? (rp && rp.initial && rp.initial.board) : (rp && rp.positions && rp.positions[ply - 2] ? rp.positions[ply - 2].board : null);
  for (const m of rv.moves) {
    if (m.acc == null) continue;
    const bd = rp ? posBd(m.ply) : null;
    let ph;
    if (m.ply <= 20) ph = 'open';
    else if (bd && nonPawnMat(bd) <= 26) ph = 'end';
    else ph = /[x+#]/.test(m.san || '') ? 'tact' : 'strat';
    bucket[m.color][ph].push(m);
  }
  for (const c of ['w', 'b']) for (const k of ['open', 'tact', 'strat', 'end']) {
    const arr = bucket[c][k];
    if (!arr.length) { out[c][k] = null; continue; }
    const avg = arr.reduce((a, m) => a + m.acc, 0) / arr.length;
    const bl = arr.some(m => String(m.label).toLowerCase() === 'blunder');
    out[c][k] = avg >= 75 && !(bl && avg < 85) ? 'ok' : avg >= 55 ? 'warn' : 'bad';
  }
  return out;
}
function phaseIcon(v) {
  if (!v) return '<span class="cm-ph na">–</span>';
  if (v === 'ok') return '<span class="cm-ph ok"><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg></span>';
  return '<span class="cm-ph ' + v + '">' + (v === 'warn' ? '?!' : '??') + '</span>';
}
const cntOf = (rv, c, k) => ((rv.counts && rv.counts[c]) || {})[k] || 0;

function avatarHtml(who, big) {
  return '<span class="cm-av' + (big ? ' big' : '') + '" aria-hidden="true">' + avIn(who && who.avatar, who && who.name) + '</span>';
}
function oppLine(win, draw, rv, me, rp) {
  if (!rv) return win ? 'Selamat! Permainan yang bagus.' : draw ? 'Seri yang adil. Mau coba lagi?' : 'Permainan yang seru. Rematch?';
  const ph = rp ? phaseRatings(rv, rp)[me] : null;
  const acc = rv.accuracy && rv.accuracy[me];
  if (win && ph && ph.end === 'ok') return 'Kamu tetap tenang di endgame, dan itu memberimu kemenangan.';
  if (win && cntOf(rv, me, 'blunder') === 0) return 'Nyaris tanpa blunder — permainan yang rapi!';
  if (win) return 'Kamu menang! Masih ada ruang untuk lebih akurat.';
  if (draw) return 'Seri. Akurasimu ' + (acc != null ? acc.toFixed(1) : '–') + ' — lumayan.';
  if (cntOf(rv, me, 'blunder') > 2) return 'Beberapa blunder menentukan hasilnya. Cek Game Review!';
  return 'Kamu sudah berusaha. Lihat di mana kuncinya lewat Game Review.';
}
/* ---------- animasi hasil: menang (konfeti + piala), kalah (raja tumbang + vinyet merah), seri (dua sisi bertemu) ----------
   Hero kecil ada di dalam modal (CSS saja, hanya saat modal pertama muncul: kelas .still mematikannya saat render ulang).
   Lapisan layar penuh (konfeti / vinyet) ditaruh di <body> sendiri supaya tidak ikut ter-render ulang bersama modal, lalu dihapus otomatis. */
const KING = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 1.5h2V4h2.5v2H13v2.3c3.2.9 5.3 3.5 5.3 6.5 0 1.3-.3 2.4-.9 3.4l1.3 2.8H5.3l1.3-2.8c-.6-1-.9-2.1-.9-3.4 0-3 2.1-5.6 5.3-6.5V6H8.5V4H11z" fill="currentColor"/><path d="M5 19.8h14v2.2H5z" fill="currentColor"/></svg>';
const HERO = {
  win: '<span class="rw-ring"></span><span class="rw-ring r2"></span>' + TROPHY +
    '<i class="sp" style="--x:-44px;--y:-26px;--d:.55s">✦</i><i class="sp" style="--x:34px;--y:-34px;--d:.8s">✦</i><i class="sp" style="--x:46px;--y:8px;--d:1.05s">✦</i><i class="sp" style="--x:-38px;--y:14px;--d:1.3s">✦</i>',
  lose: '<span class="rl-king">' + KING + '</span><span class="rl-dust"><i></i><i></i><i></i></span>',
  draw: '<span class="rd-ring"></span><span class="rd-d l"></span><span class="rd-d d"></span><span class="rd-half">½</span>'
};
function playResultFx(kind) {
  try {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const old = document.getElementById('cm-fx'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'cm-fx'; el.className = 'cm-fx ' + kind; el.setAttribute('aria-hidden', 'true');
    let h = '';
    if (kind === 'win') {
      const cols = ['#f5c542', '#ffffff', '#81b64c', '#5aa9ff', '#ff6b6b', '#c792ea'], R = Math.random;
      for (let i = 0; i < 54; i++) h += '<i style="--x:' + (R() * 100).toFixed(1) + 'vw;--w:' + ((R() - .5) * 140).toFixed(0) + 'px;--s:' + (6 + R() * 6).toFixed(1) + 'px;--t:' + (2.3 + R() * 1.7).toFixed(2) + 's;--d:' + (R() * .7).toFixed(2) + 's;--r:' + ((R() - .5) * 900).toFixed(0) + 'deg;--c:' + cols[i % cols.length] + '"></i>';
    }
    el.innerHTML = h; document.body.appendChild(el);
    setTimeout(() => el.remove(), kind === 'win' ? 5200 : 3600);
  } catch { }
}
/* Modal hasil generik (dipakai Multiplayer & Catur vs AI).
   o: { key, me, result:{won,reason,score?}, reasons (peta alasan), opp:{name,avatar?}, rv, rp, loading, canReview, aborted,
        extra (html tambahan), acts:{ review, close, again, newgame, replay?, pgn? } -> string atribut, mis. 'data-cm="review" data-id="x"' } */
function resultModalGeneric(o) {
  const r = o.result, me = o.me;
  const win = r.won === me, draw = r.won === 'd', aborted = !!o.aborted;
  const rv = o.rv, loading = !rv && o.loading;
  const title = aborted ? 'Permainan Dibatalkan' : win ? 'Kamu Menang!' : draw ? 'Seri' : 'Kamu Kalah';
  const why = (o.reasons || REASONS)[r.reason] || r.reason;
  const by = aborted ? 'Dibatalkan sebelum dua langkah' : (draw ? 'Karena ' : 'Oleh ') + why + (r.score ? ' · ' + r.score : '');
  const kind = aborted ? '' : win ? 'win' : draw ? 'draw' : 'lose';
  const hero = kind ? '<div class="cm-rhero ' + kind + '" aria-hidden="true">' + HERO[kind] + '</div>' : '';
  if (kind && !o.still) playResultFx(kind);   // sekali saja per hasil (still = render ulang modal yang sama)
  const stat = (k, n, label) => '<div class="cm-rs"><span class="ic">' + markIcon(k, 24) + '</span><b' + (n == null ? ' class="sk"' : '') + '>' + (n == null ? '' : n) + '</b><small>' + label + '</small></div>';
  const stats = aborted || o.noStats ? '' : '<div class="cm-rstats' + (loading ? ' load' : '') + '">' +
    stat('great', rv ? cntOf(rv, me, 'great') : null, 'Great') + stat('best', rv ? cntOf(rv, me, 'best') : null, 'Best') + stat('excellent', rv ? cntOf(rv, me, 'excellent') : null, 'Excellent') + '</div>';
  const av = o.opp && o.opp.avatar ? '<span class="cm-av big"><img src="' + esc(o.opp.avatar) + '" alt="" referrerpolicy="no-referrer"></span>' : avatarHtml(o.opp, true);
  const bubble = aborted ? '' : '<div class="cm-rbub"><div class="cm-rbav">' + av + '</div><div class="cm-bubble">' + esc(oppLine(win, draw, rv, me, o.rp)) + '</div></div>';
  const A = o.acts;
  const still = o.still ? ' still' : '';
  return '<div class="cm-ovl" data-cm-ovl="result" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="cm-rmod' + still + '">' +
    '<button class="cm-res-x" type="button" ' + A.close + ' aria-label="Tutup">×</button>' +
    '<div class="cm-res-top">' + hero + '<h3><span>' + esc(title) + '</span></h3><p>' + esc(by) + '</p></div>' +
    bubble + (o.extra || '') + stats +
    (o.canReview ? '<button class="cm-res-main" type="button" ' + A.review + '><span class="st">★</span>Game Review</button>' : '') +
    '<div class="cm-res-row"><button type="button" ' + A.newgame + '>' + (o.newLabel || 'Game Baru') + '</button><button type="button" ' + A.again + (aborted ? ' disabled' : '') + '>' + (o.againLabel || 'Rematch') + '</button></div>' +
    ((A.replay || A.pgn) ? '<div class="cm-res-row sm">' + (A.replay ? '<button type="button" ' + A.replay + '>Putar Ulang</button>' : '') + (A.pgn ? '<button type="button" ' + A.pgn + '>Salin PGN</button>' : '') + '</div>' : '') +
    '</div></div>';
}
function resultModalHtml() {
  const rv = resCache.id === game.id ? resCache.rv : null;
  const still = resultAnim === game.id;
  resultAnim = game.id;
  const aborted = game.result.reason === 'abort';
  return resultModalGeneric({
    me: game.you, result: game.result, opp: oppOf(), rv, rp: resCache.id === game.id ? resCache.rp : null,
    loading: resCache.id === game.id && resCache.loading, aborted, still,
    canReview: game.status === 'done' && !aborted,
    acts: { close: 'data-cm="closeovl"', review: 'data-cm="review" data-id="' + esc(game.id) + '"', newgame: 'data-cm="newgame"', again: 'data-cm="rematch"',
      replay: game.status === 'done' && !aborted ? 'data-cm="replay" data-id="' + esc(game.id) + '"' : '', pgn: game.pgn ? 'data-cm="copypgn"' : '' }
  });
}
/* ambil analisis di latar belakang agar angka Great/Best/Excellent muncul di modal */
function ensureResultReview() {
  if (!game || game.status !== 'done' || !game.result || game.result.reason === 'abort') return;
  const id = game.id;
  if (resCache.id === id) return;
  resCache = { id, loading: true, rv: null, rp: null, err: '' };
  Promise.allSettled([api('review', { id }), api('replay', { id })]).then(([rv, rp]) => {
    if (resCache.id !== id) return;
    resCache.loading = false;
    if (rv.status === 'fulfilled') resCache.rv = rv.value.review; else resCache.err = (rv.reason && rv.reason.message) || 'gagal';
    if (rp.status === 'fulfilled') resCache.rp = rp.value;
    if (view === 'game' && game && game.id === id && !resultShown) render();
  });
}
async function doRematch() {
  if (!game || busyMove) return;
  const color = game.you === 'w' ? 'b' : 'w';
  busyMove = true;
  try {
    const r = await api('room', { color });
    resultShown = true; game = null;
    room = { code: r.code, color: r.color, ttlMin: r.ttlMin || 60, createdAt: Date.now() };
    msg = ['', ''];
    view = 'host'; render(); startRoomPoll();
  } catch (e) { msg = [e.message || 'Gagal membuat rematch.', 'err']; render(); }
  busyMove = false;
}

/* kartu ringkasan Game Review */
function reviewSummaryHtml(rv, white, black) {
  const rp = review.pos;
  const acc = c => rv.accuracy && rv.accuracy[c] != null ? rv.accuracy[c] : null;
  const rate = c => gameRating(acc(c));
  const ph = rp ? phaseRatings(rv, rp) : null;
  const pcol = c => '<div class="c"><span class="cm-pav ' + c + '">' + (c === 'w' ? '♙' : '♟') + '</span><small>' + esc(((c === 'w' ? white : black) || {}).name || (c === 'w' ? 'Putih' : 'Hitam')) + '</small></div>';
  const row = (lab, a, b, mid) => '<div class="r"><span class="l">' + lab + '</span><b class="v ' + (mid || '') + '">' + a + '</b><span class="m">' + (mid ? markIcon(mid, 22) : '') + '</span><b class="v ' + (mid || '') + '">' + b + '</b></div>';
  const cnt = ['great', 'best', 'excellent', 'mistake', 'miss', 'blunder'].map(k => row(k[0].toUpperCase() + k.slice(1), cntOf(rv, 'w', k), cntOf(rv, 'b', k), k)).join('');
  const prow = (lab, k) => '<div class="r"><span class="l">' + lab + '</span><span class="v">' + phaseIcon(ph[ 'w'][k]) + '</span><span class="m"></span><span class="v">' + phaseIcon(ph['b'][k]) + '</span></div>';
  return '<div class="cm-sum" aria-label="Ringkasan Game Review">' +
    '<div class="cm-sum-h">' + markIcon('best', 26) + '<b>Game Review</b></div>' +
    '<div class="r"><span class="l">Pemain</span>' + pcol('w') + '<span class="m"></span>' + pcol('b') + '</div>' +
    '<div class="r"><span class="l">Akurasi</span><b class="v acc">' + (acc('w') != null ? acc('w').toFixed(1) : '–') + '</b><span class="m"></span><b class="v acc">' + (acc('b') != null ? acc('b').toFixed(1) : '–') + '</b></div>' +
    '<hr>' + cnt + '<hr>' +
    '<div class="r"><span class="l">Rating Game</span><b class="v acc">' + (rate('w') || '–') + '</b><span class="m"></span><b class="v acc">' + (rate('b') || '–') + '</b></div>' +
    (ph ? '<hr>' + prow('Pembukaan', 'open') + prow('Taktik', 'tact') + prow('Strategi', 'strat') + prow('Endgame', 'end') : '') +
    '<p class="cm-sum-n">Rating Game adalah perkiraan dari akurasi, bukan rating resmi.</p></div>';
}

/* ============================================================
   REVIEW (Chess Review)
   ============================================================ */
function reviewScreen() {
  const back = '<button class="gm-back" type="button" data-cm="back">' + SVG.back + (gameFrom === 'game' || gameFrom === 'ext' ? 'Ke permainan' : 'Semua game') + '</button>';
  if (review.loading) {
    return back + '<div class="gm-panel"><div class="cm-analyzing"><div class="spin" role="status" aria-label="Menganalisis"></div>' +
      '<b>Menganalisis permainan…</b><p>Engine menilai setiap langkah kedua pemain. Ini bisa memakan waktu beberapa detik hingga ±30 detik untuk permainan panjang — hasilnya tersimpan permanen, pembukaan berikutnya instan.</p></div></div>';
  }
  if (review.err) {
    return back + '<div class="gm-panel"><h2>Analisis</h2><div class="cm-empty-mini">' + esc(review.err) + '</div>' +
      '<button class="gm-btn full" type="button" data-cm="back">Kembali</button></div>';
  }
  const rv = review.data;
  if (!rv) return back + '<div class="gm-panel"><p class="gm-hint">Memuat…</p></div>';
  const meta = review.pos && review.pos.meta;
  const white = meta ? meta.white : (game ? game.white : null);
  const black = meta ? meta.black : (game ? game.black : null);
  const result = meta && meta.result;
  const N = rv.moves.length;

  const graph = evalGraphHtml(rv);
  const ply = review.ply;                       // 1..N langkah yang dipilih (0 = belum)
  const mv = ply >= 1 && ply <= N ? rv.moves[ply - 1] : null;
  const boardStr = posBefore(ply);
  const arrows = [];
  if (mv) {
    arrows.push({ f: mv.from, t: mv.to, color: '#e8a13a', op: .6 });
    if (mv.bestUci && mv.uci !== mv.bestUci) { const [bf, bt] = uci2sq(mv.bestUci); arrows.push({ f: bf, t: bt, color: '#4db56e', op: .65 }); }
  }
  const board = boardHtml(boardStr, {
    flip, last: mv ? { f: mv.from, t: mv.to } : null,
    check: posCheck(ply), sel: -1, targets: [], interactive: false, arrows: arrowSvg(arrows)
  });
  const nav = '<div class="cm-rp-ctrl">' +
    '<button type="button" class="cm-rpb" data-cm="rstep" data-v="first" aria-label="Langkah pertama">' + SVG.first + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="rstep" data-v="prev" aria-label="Sebelumnya">' + SVG.prev + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="rstep" data-v="next" aria-label="Berikutnya">' + SVG.next + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="rstep" data-v="last" aria-label="Terakhir">' + SVG.last + '</button></div>';

  const detail = mv ? '<div class="cm-detail">' +
    '<div class="dtop"><span class="san">' + esc(mv.san) + '</span>' +
    '<span class="cm-lab ' + String(mv.label).toLowerCase() + '">' + (mv.label === 'Best' ? '★ ' : mv.label === 'Miss' ? '⚠ ' : '') + esc(mv.label) + '</span>' +
    '<span style="color:var(--mut);font-size:12px">' + esc(((mv.color === 'w' ? white : black) || {}).name || '') + ' · langkah ke-' + Math.ceil(mv.ply / 2) + (mv.color === 'w' ? ' (putih)' : ' (hitam)') + '</span></div>' +
    '<div class="arrows"><span>dipilih:</span><span class="mv">' + esc(mv.san) + '</span>' + (mv.bestSan ? '<span>· terbaik:</span><span class="mv" style="color:var(--ok)">' + esc(mv.bestSan) + '</span>' : '') + '</div>' +
    '<div class="nums"><span>eval <b>' + fmtCp(mv.evalBefore) + '</b> → <b>' + fmtCp(mv.evalAfter) + '</b></span>' +
    '<span>kerugian <b>' + (mv.cpLoss >= 90000 ? 'mati' : '+' + Math.round(mv.cpLoss)) + '</b> cp</span>' +
    '<span>menang <b>' + (mv.winBefore == null ? '–' : mv.winBefore.toFixed(1) + '%') + '</b> → <b>' + (mv.winAfter == null ? '–' : mv.winAfter.toFixed(1) + '%') + '</b></span>' +
    '<span>akurasi <b>' + (mv.acc == null ? '–' : mv.acc.toFixed(1)) + '</b></span></div>' +
    (mv.label !== 'Best' && mv.bestSan ? '<p class="cm-hintline">Sebaiknya: <b>' + esc(mv.bestSan) + '</b> (' + esc(mv.bestUci) + ') — posisi sebelum langkahmu, bandingkan dengan panah kuning (langkahmu) dan hijau (terbaik).</p>' : '') +
    '</div>' : '<div class="cm-detail" style="text-align:center;color:var(--mut)">Pilih langkah pada grafik atau daftar untuk melihat detailnya.</div>';

  const sans = rv.moves.map(m => m.san);
  return back + '<div class="gm-panel"><h2>Analisis Permainan</h2>' +
    '<p class="gm-hint">' + esc((white && white.name) || 'Putih') + ' vs ' + esc((black && black.name) || 'Hitam') + (result ? ' · ' + esc(result.score) + ' (' + esc(REASONS[result.reason] || result.reason) + ')' : '') + '</p>' +
    reviewSummaryHtml(rv, white, black) +
    '<p class="cm-eng">Engine: ' + esc(rv.engine || '-') + (rv.depth ? ' · kedalaman ' + rv.depth : '') + (N ? ' · ' + N + ' langkah dianalisis' : '') + '</p>' +
    graph +
    '<div class="cm-rev-grid"><div class="cm-main">' + board + nav + '</div>' +
    '<div class="cm-rev-side">' + detail +
    '<div class="gm-info" style="margin-top:12px"><h3>Daftar langkah</h3><div class="cm-mvlist">' + sanRowsHtml(sans, N, ply, true, rv.moves) + '</div></div>' +
    '</div></div></div>';
}

/* posisi papan SEBELUM langkah ke-ply (untuk board + panah review) */
function posBefore(ply) {
  const rp = review.pos;
  if (!rp) { // tanpa data replay (gagal): pakai papan akhir — tetap berguna untuk label
    return game && game.board ? game.board : '........................................................';
  }
  if (ply <= 1) return rp.initial.board;
  const p = rp.positions[ply - 2];
  return p ? p.board : rp.initial.board;
}
function posCheck(ply) {
  const rp = review.pos;
  if (!rp || ply <= 1) return -1;
  const p = rp.positions[ply - 2];
  return p && p.check != null ? p.check : -1;
}
function fmtCp(cp) {
  if (cp == null) return '–';
  if (cp <= -90000) return 'M';
  if (cp >= 90000) return '+M';
  const v = cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

/* grafik evaluasi: ev[] (cp perspektif putih, panjang ply+1). ±99999/100000 = mate → clamp ±10 */
function evalGraphHtml(rv) {
  const ev = rv.ev || [];
  const n = ev.length;
  if (!n) return '';
  const W = 620, H = 132, mid = H / 2, sc = (H / 2 - 8) / 10;
  const clamp = v => Math.max(-10, Math.min(10, v));
  const X = i => n > 1 ? (i / (n - 1)) * W : 0;
  const Y = v => mid - clamp(v) * sc;
  let line = 'M' + X(0).toFixed(1) + ',' + Y(ev[0]).toFixed(1);
  for (let i = 1; i < n; i++) line += ' L' + X(i).toFixed(1) + ',' + Y(ev[i]).toFixed(1);
  const area = line + ' L' + W + ',' + mid + ' L0,' + mid + ' Z';
  let dots = '';
  for (let i = 0; i < n; i++) {
    if (rv.mates && rv.mates[i] != null) dots += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(ev[i]).toFixed(1) + '" r="3.2" fill="' + (rv.mates[i] > 0 ? '#f5f0e6' : '#2b2420') + '" stroke="' + (rv.mates[i] > 0 ? '#6b5136' : '#f5f0e6') + '" stroke-width="1.2"/>';
  }
  const cur = review.ply; // garis penanda ply terpilih
  const marker = cur >= 0 && cur < n ? '<line x1="' + X(cur).toFixed(1) + '" y1="4" x2="' + X(cur).toFixed(1) + '" y2="' + (H - 4) + '" stroke="currentColor" stroke-width="1.5" opacity=".55" stroke-dasharray="4 3"/>' : '';
  return '<div class="cm-graph-wrap"><svg class="cm-graph" data-cm-graph viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Grafik evaluasi per langkah">' +
    '<defs><clipPath id="cmgt"><rect x="0" y="0" width="' + W + '" height="' + mid + '"/></clipPath><clipPath id="cmgb"><rect x="0" y="' + mid + '" width="' + W + '" height="' + mid + '"/></clipPath></defs>' +
    '<line x1="0" y1="' + mid + '" x2="' + W + '" y2="' + mid + '" stroke="currentColor" opacity=".25" stroke-width="1"/>' +
    '<path d="' + area + '" clip-path="url(#cmgt)" fill="#f5f0e6" stroke="none" opacity=".92"/>' +
    '<path d="' + area + '" clip-path="url(#cmgb)" fill="#2b2420" stroke="none" opacity=".85"/>' +
    '<path d="' + line + '" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    dots + marker + '</svg>' +
    '<div class="cm-graph-tip" data-cm-tip></div>' +
    '<div class="cm-graph-x"><span>awal</span><span>+' + n / 2 + ' langkah</span><span>' + (n - 1) + ' ply</span></div></div>';
}

/* ============================================================
   REPLAY
   ============================================================ */
function replayScreen() {
  const back = '<button class="gm-back" type="button" data-cm="back">' + SVG.back + (gameFrom === 'game' ? 'Ke permainan' : 'Semua game') + '</button>';
  if (replay.loading) return back + '<div class="gm-panel"><div class="cm-skel"><i></i><i></i></div></div>';
  if (replay.err) return back + '<div class="gm-panel"><h2>Replay</h2><div class="cm-empty-mini">' + esc(replay.err) + '</div><button class="gm-btn full" type="button" data-cm="back">Kembali</button></div>';
  const rp = replay.data;
  if (!rp) return back + '<div class="gm-panel"><p class="gm-hint">Memuat…</p></div>';
  const meta = rp.meta, pos = rp.positions, N = pos.length;
  const idx = Math.max(-1, Math.min(replay.idx, N - 1));
  const cur = idx >= 0 ? pos[idx] : null;
  const boardStr = cur ? cur.board : rp.initial.board;
  const board = boardHtml(boardStr, {
    flip, last: cur && cur.lastMove ? cur.lastMove : null,
    check: cur && cur.check != null ? cur.check : -1, sel: -1, targets: [], interactive: false, arrows: ''
  });
  const playing = replay.playing;
  const ctr = '<div class="cm-rp-ctrl">' +
    '<button type="button" class="cm-rpb" data-cm="step" data-v="first" aria-label="Posisi awal"' + (idx <= -1 ? ' disabled' : '') + '>' + SVG.first + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="step" data-v="prev" aria-label="Sebelumnya"' + (idx <= -1 ? ' disabled' : '') + '>' + SVG.prev + '</button>' +
    '<button type="button" class="cm-rpb play" data-cm="play" aria-label="' + (playing ? 'Jeda' : 'Putar otomatis') + '">' + (playing ? SVG.pause : SVG.play) + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="step" data-v="next" aria-label="Berikutnya"' + (idx >= N - 1 ? ' disabled' : '') + '>' + SVG.next + '</button>' +
    '<button type="button" class="cm-rpb" data-cm="step" data-v="last" aria-label="Posisi akhir"' + (idx >= N - 1 ? ' disabled' : '') + '>' + SVG.last + '</button>' + (window.CHSFX ? CHSFX.btn('data-cm="snd"') : '') + '</div>';
  const slider = '<div class="cm-rp-slider"><span>awal</span><input type="range" min="0" max="' + N + '" value="' + (idx + 1) + '" data-cm-slider aria-label="Garis waktu permainan"><span>' + N + '</span></div>';
  const now = cur
    ? '<div class="cm-rp-now">' + Math.ceil(cur.ply / 2) + (cur.color === 'w' ? '. <b>' + esc(cur.san) + '</b> (putih)' : '… <b>' + esc(cur.san) + '</b> (hitam)') + '</div>'
    : '<div class="cm-rp-now">Posisi awal — putih jalan duluan</div>';
  const sans = pos.map(p => p.san);
  const r = meta.result;
  return back + '<div class="gm-panel"><h2>Putar Ulang</h2>' +
    '<p class="gm-hint">' + esc((meta.white && meta.white.name) || 'Putih') + ' vs ' + esc((meta.black && meta.black.name) || 'Hitam') + (r ? ' · ' + esc(r.score) + ' (' + esc(REASONS[r.reason] || r.reason) + ')' : '') + ' · ' + N + ' langkah</p>' +
    board + ctr + slider + now +
    '<div class="cm-pgn"><button class="gm-ghost" type="button" data-cm="copypgn">Salin PGN</button></div></div>' +
    '<div class="gm-info"><h3>Riwayat langkah</h3><div class="cm-mvlist">' + sanRowsHtml(sans, N, idx + 1, false, null, CN() && CN().ok(meta.id) ? meta.id : null) + '</div></div>';
}

/* ============================================================
   STATISTIK
   ============================================================ */
function statsScreen() {
  const back = '<button class="gm-back" type="button" data-cm="back">' + SVG.back + 'Kembali</button>';
  if (stats.loading) return back + '<div class="gm-panel"><div class="cm-skel"><i></i><i></i><i></i></div></div>';
  if (stats.err) return back + '<div class="gm-panel"><h2>Statistik</h2><div class="cm-empty-mini">' + esc(stats.err) + '</div><button class="gm-btn full" type="button" data-cm="back">Kembali</button></div>';
  const d = stats.data;
  if (!d) return back + '<div class="gm-panel"><p class="gm-hint">Memuat…</p></div>';
  const s = d.stats, who = d.user || {};
  const cards = [['played', s.played, 'dimainkan', ''], ['won', s.won, 'menang', 'hl'], ['drawn', s.drawn, 'seri', ''], ['lost', s.lost, 'kalah', ''], ['winRate', s.winRate + '%', 'rasio menang', s.winRate >= 50 ? 'hl' : '']]
    .map(c => '<div class="cm-stk ' + c[3] + '"><b>' + esc(String(c[1])) + '</b><small>' + c[2] + '</small></div>').join('');
  const labels = LABELS.map(l => '<div class="cm-lrow"><span class="cm-lab ' + l.k + '">' + l.n + '</span><b>' + (s.labels ? s.labels[l.k] || 0 : 0) + '</b></div>').join('');
  return back + '<div class="gm-panel"><h2>Statistik Catur <small class="ch-lv">' + esc(who.name || who.username || 'Pemain') + '</small></h2>' +
    '<p class="gm-hint">Statistik multiplayer: hasil permainan tercatat otomatis saat selesai; akurasi & label masuk setiap kali analisis dijalankan.</p>' +
    '<div class="cm-stats-grid">' + cards + '</div>' +
    '<div class="cm-lookup"><input id="cmuser" maxlength="20" placeholder="Lihat statistik pemain lain (username)" aria-label="Username pemain" enterkeyhint="go">' +
    '<button class="gm-btn" type="button" data-cm="lookup">Cari</button></div>' +
    '<div class="gm-info" style="margin-top:14px"><h3>Akurasi</h3>' +
    '<div class="cm-stats-grid"><div class="cm-stk"><b>' + (s.accuracy == null ? '–' : s.accuracy.toFixed(1)) + '</b><small>akurasi rata-rata</small></div>' +
    '<div class="cm-stk hl"><b>' + (s.bestAcc ? s.bestAcc.toFixed(1) : '–') + '</b><small>akurasi terbaik</small></div>' +
    '<div class="cm-stk"><b>' + s.accGames + '</b><small>game dianalisis</small></div></div>' +
    '<p class="cm-note">' + (s.accuracy == null ? 'Belum ada game yang dianalisis — buka "Analisis" pada permainan yang sudah selesai untuk menghitung akurasi dan label.' : 'Akurasi dihitung dari ' + s.accGames + ' game yang sudah dianalisis (rata-rata ala Lichess dari win% tiap langkah).') + '</p></div>' +
    '<div class="gm-info" style="margin-top:14px"><h3>Label langkah seumur hidup</h3><div class="cm-lgrid">' + labels + '</div></div></div>';
}

/* ============================================================
   INTERAKSI PAPAN: drag & drop (mouse + touchscreen) + klik-klik
   Pointer Events: pointerdown memilih bidak; gerak >7px = seret (bidak
   mengikuti pointer, kotak tujuan disorot); lepas di kotak sah = kirim
   langkah; lepas di luar = bidak kembali (snap-back + tetap terpilih).
   Klik biasa (tanpa seret) tetap bisa: pilih bidak lalu ketuk kotak
   tujuan. Keyboard: tombol kotak bisa difokus + Enter (rute click).
   ============================================================ */
function boardEl() { return host().querySelector('[data-cm-board]'); }
function squareAt(x, y) {
  const el = boardEl();
  if (!el) return null;
  const r = el.getBoundingClientRect(), s = r.width / 8;
  const gx = Math.floor((x - r.left) / s), gy = Math.floor((y - r.top) / s);
  if (gx < 0 || gx > 7 || gy < 0 || gy > 7) return null;
  const g = gy * 8 + gx;
  return flipNow() ? 63 - g : g;
}
function setSel(i) { if (sel !== i) { sel = i; render(); } }

function onPointerDown(e) {
  if (e.pointerType === 'keyboard') return;
  if (view !== 'game' || !canAct()) return;
  const sqEl = e.target.closest ? e.target.closest('[data-cm-sq]') : null;
  if (!sqEl || sqEl.disabled) return;
  const i = +sqEl.dataset.i;
  if (!(e.pointerType === 'mouse' ? e.button === 0 : true)) return;
  // klik-klik: kotak tujuan sah saat ada bidak terpilih
  if (sel >= 0 && i !== sel) {
    const ts = movesOf(sel);
    if (ts && ts.includes(i)) { e.preventDefault(); tryMove(sel, i); return; }
  }
  const p = (isPre() ? vBoard() : game.board)[i];
  const own = p !== '.' && isW(p) === (game.you === 'w');
  if (premoves.length && sel < 0 && !(own && movesOf(i))) { setPre(null); render(); return; }   // klik sembarang di papan: semua premove batal
  if (own && movesOf(i)) {
    e.preventDefault();
    const wasSel = sel === i;
    sel = i; render();                       // tampilkan titik tujuan dulu (render aman: belum menyeret)
    const el = boardEl();
    const piece = el && el.querySelector('.ch-sq[data-i="' + i + '"] .ch-p');
    if (!piece) { setSel(-1); return; }
    try { el.setPointerCapture(e.pointerId); } catch {}
    drag = { from: i, pid: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, wasSel, piece };
  } else if (sel !== -1) {
    setSel(-1);
  } else if (own) {
    // bidak sendiri tanpa langkah sah (mis. terkunci skak): tetap beri umpan balik singkat
    msg = ['Bidak itu tidak punya langkah sah.', '']; render();
  }
}

function onPointerMove(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 7) return;
    drag.moved = true;
    drag.piece.classList.add('cm-drag'); document.body.classList.add('ch-dragging');
    const be = boardEl();
    if (be) be.classList.add('cm-dragsrc');
    vibrate(5);
  }
  drag.piece.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.16)';
  // sorot kotak tujuan saat hover
  const be = boardEl();
  if (be) {
    const t = squareAt(e.clientX, e.clientY);
    be.querySelectorAll('.cm-sqhov').forEach(el => el.classList.remove('cm-sqhov'));
    if (t != null && t !== drag.from) {
      const ts = movesOf(drag.from);
      const el = be.querySelector('.ch-sq[data-i="' + t + '"]');
      if (el && ts && ts.includes(t)) el.classList.add('cm-sqhov');
    }
  }
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const d = drag; drag = null;
  document.body.classList.remove('ch-dragging');
  const be = boardEl();
  if (be) { be.classList.remove('cm-dragsrc'); be.querySelectorAll('.cm-sqhov').forEach(el => el.classList.remove('cm-sqhov')); }
  d.piece.classList.remove('cm-drag');
  d.piece.style.transform = '';
  if (d.moved) {
    const t = squareAt(e.clientX, e.clientY);
    if (t != null && t !== d.from) {
      const ts = movesOf(d.from);
      if (ts && ts.includes(t)) { finishDrag(); tryMove(d.from, t); return; }
      msg = ['Tidak bisa ke sana.', '']; render(); snapBack(d.from, t);
    } else if (t === d.from) {
      finishDrag(); setSel(-1);   // dilepas di kotak asalnya: batal pilih
      return;
    } else { finishDrag(); snapBack(d.from, null); }
  } else if (d.wasSel) {
    // ketuk bidak yang sudah terpilih: batal pilih (render sudah terjadi di pointerdown)
    setSel(-1);
  }
  finishDrag();
}
function finishDrag() {
  if (pendingPaint) { pendingPaint = false; render(); }
}
function snapBack(from, badTo) {
  if (badTo != null && reduceMo() === false) {
    const be = boardEl();
    const a = be && be.querySelector('.ch-sq[data-i="' + badTo + '"]');
    const b = be && be.querySelector('.ch-sq[data-i="' + from + '"]');
    const piece = b && b.querySelector('.ch-p');
    if (a && b && piece) {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      b.classList.add('ch-fly');
      const an = piece.animate([{ transform: 'translate(' + (ra.left - rb.left) + 'px,' + (ra.top - rb.top) + 'px) scale(1.12)' }, { transform: 'translate(0,0) scale(1)' }], { duration: 180, easing: 'ease-out' });
      an.onfinish = () => b.classList.remove('ch-fly');
    }
  }
}

/* ---------- kirim langkah ---------- */
function midBoard(old, from, to, promoP) {
  const b = old.split('');
  const p = promoP || b[from];
  b[to] = p; b[from] = '.';
  if ((p === 'P' || p === 'p') && old[to] === '.' && (to & 7) !== (from & 7)) b[p === 'P' ? to + 8 : to - 8] = '.';
  if ((p === 'K' || p === 'k') && Math.abs(to - from) === 2) {
    if (to > from) { b[from + 1] = b[from + 3]; b[from + 3] = '.'; } else { b[from - 1] = b[from - 4]; b[from - 4] = '.'; }
  }
  return b.join('');
}
function planAnim(old, from, to) {
  const steps = [{ f: from, t: to }], ghosts = [];
  const p = old[from], cap = old[to];
  if (cap !== '.') ghosts.push({ sq: to, p: cap });
  if ((p === 'P' || p === 'p') && cap === '.' && (to & 7) !== (from & 7)) ghosts.push({ sq: p === 'P' ? to + 8 : to - 8, p: p === 'P' ? 'p' : 'P' });
  if ((p === 'K' || p === 'k') && Math.abs(to - from) === 2) steps.push(to > from ? { f: from + 3, t: from + 1 } : { f: from - 4, t: from - 1 });
  return { steps, ghosts };
}
function runAnim(plan) {
  if (reduceMo()) return;
  const be = boardEl();
  if (!be) return;
  for (const g of plan.ghosts) {
    const host2 = be.querySelector('.ch-sq[data-i="' + g.sq + '"]');
    if (!host2) continue;
    const el = document.createElement('span');
    el.className = 'ch-p ch-ghost ' + (isW(g.p) ? 'ch-w' : 'ch-b');
    el.setAttribute('aria-hidden', 'true'); el.textContent = CH_G[g.p.toLowerCase()];
    host2.prepend(el);
    const an = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'both' });
    an.onfinish = () => el.remove();
  }
  for (const s of plan.steps) {
    const from = be.querySelector('.ch-sq[data-i="' + s.f + '"]'), to = be.querySelector('.ch-sq[data-i="' + s.t + '"]');
    const piece = to && to.querySelector('.ch-p:not(.ch-ghost)');
    if (!from || !to || !piece) continue;
    const ra = from.getBoundingClientRect(), rb = to.getBoundingClientRect();
    to.classList.add('ch-fly');
    const an = piece.animate([{ transform: 'translate(' + (ra.left - rb.left) + 'px,' + (ra.top - rb.top) + 'px) scale(1.06)' }, { transform: 'translate(0,0) scale(1)' }], { duration: 240, easing: 'cubic-bezier(.3,.7,.25,1)', fill: 'backwards' });
    an.onfinish = () => to.classList.remove('ch-fly');
  }
}

function tryMove(from, to) {
  const g = game;
  if (!g || g.status !== 'active') return;
  const pre = isPre();
  const p = (pre ? vBoard() : g.board)[from];
  const lastRow = g.you === 'w' ? to < 8 : to >= 56;                                            // giliran lawan: ini premove, bukan langkah langsung
  if ((p === 'P' || p === 'p') && lastRow) { promo = { from, to, pre }; sel = -1; msg = ['', '']; render(); return; }
  if (pre) { sel = -1; msg = ['', '']; addPre({ gid: g.id, from, to, promo: '' }); render(); return; }
  sendMove(from, to);
}

async function sendMove(from, to, promoP) {
  const g = game;
  if (!g || g.status !== 'active' || busyMove) return;
  busyMove = true; sel = -1; hint = null; promo = null;
  msg = ['', ''];
  const pre = g, oldBoard = pre.board;
  const vic = oldBoard[to] !== '.' ? oldBoard[to] : ((oldBoard[from] === 'P' || oldBoard[from] === 'p') && (to & 7) !== (from & 7) ? (pre.you === 'w' ? 'p' : 'P') : '');
  // tampilan optimistik: bidak langsung "terbang" ke kotak tujuan sambil menunggu server
  const mid = { ...pre, board: midBoard(oldBoard, from, to, promoP), turn: pre.you === 'w' ? 'b' : 'w', moves: null, check: -1, last: { f: from, t: to }, ply: (pre.ply || 0) + 1,
    ...(vic ? (pre.you === 'w' ? { capsW: [...pre.capsW, vic] } : { capsB: [...pre.capsB, vic] }) : {}) };
  mid.sans = [...(pre.sans || [])]; // sans diperbarui saat respons server datang
  { const cn = clkNow(); if (cn) mid.clock = { w: cn.w, b: cn.b, tc: cn.tc, run: mid.ply >= 2 ? mid.turn : null, _at: performance.now() }; } // jamku berhenti, jam lawan jalan (server mengoreksi di respons)
  game = mid; myPly = mid.ply;
  viewPly = null;
  // Live Move Analysis: catat langkah di pelacak (analisis jalan di worker; indikator muncul begitu ratingnya siap)
  const C = CN(); let cnAdded = false;
  if (C && C.ok(pre.id) && C.count(pre.id) === (pre.ply || 0)) cnAdded = C.add(pre.id, from, to, promoP || '');
  render();
  runAnim(planAnim(oldBoard, from, to));
  if (window.CHSFX) CHSFX.move(CHSFX.kind(oldBoard, from, to));
  if (cnAdded) C.show(pre.id, mid.ply);
  vibrate(10);
  try {
    const r = await api('move', { id: pre.id, from, to, ...(promoP ? { promo: promoP } : {}) });
    game = r.game; myPly = r.game.ply;
    msg = ['', ''];
    if (r.game.status === 'active' && r.game.check >= 0 && window.CHSFX) CHSFX.check();   // lawanmu sedang diskak
    if (r.game.status === 'done') { stopPoll(); onGameDone(); }
    render();
    cnSync(!cnAdded);             // sinkron dengan server (dan lengkapi bila pelacak belum punya riwayat)
    startPoll(true);              // mulai menunggu balasan lawan
  } catch (e) {
    if (cnAdded) C.undo(pre.id);  // langkah ditolak server: buang dari pelacak
    game = pre; myPly = pre.ply || 0;
    if (e.status === 400) { msg = [e.message || 'Langkah itu tidak boleh.', 'err']; }
    else if (e.status === 409) { msg = [e.message || 'Permainan berubah.', 'err']; await fetchGame(pre.id, true); }
    else if (e.status === 401) { msg = ['Sesi berakhir — masuk lagi untuk melanjutkan.', 'err']; }
    else { msg = [e.message || 'Gagal mengirim langkah, coba lagi.', 'err']; }
    render();
    snapBack(from, to);           // bidak kembali ke kotak asalnya
    if (e.status === 409) startPoll(true);
  }
  busyMove = false;
  if (premoves.length && game && game.status === 'active' && game.yourTurn && game.moves) runPremove();   // giliranku sudah tiba lagi (balasan lawan ikut di respons)
}

/* ---------- menyerah / batal / seri / hint ---------- */
async function doResign() {
  if (!game || game.status !== 'active' || busyMove) return;
  busyMove = true;
  try {
    const r = await api('resign', { id: game.id });
    game = r.game; myPly = r.game.ply || myPly;
    msg = ['', ''];
    stopPoll(); onGameDone(); render();
  } catch (e) { msg = [e.message || 'Gagal, coba lagi.', 'err']; render(); }
  busyMove = false;
}
async function doDraw(act) {
  if (!game || game.status !== 'active' || busyMove) return;
  busyMove = true;
  try {
    const r = await api('draw', { id: game.id, act });
    if (act === 'accept') { game = r.game; msg = ['', '']; stopPoll(); onGameDone(); }
    else { game.draw = r.draw; msg = act === 'offer' ? ['Tawaran seri dikirim — menunggu lawan.', 'ok'] : ['', '']; if (act === 'decline') drawShownFor = null; }
    render();
  } catch (e) { msg = [e.message || 'Gagal memproses tawaran.', 'err']; render(); }
  busyMove = false;
}
/* notasi ringkas dari papan: Nf3, Bxe5, exd5, e8=Q, O-O (tanpa disambiguasi / tanda skak) */
function sanLite(bd, from, to, promo) {
  const p = bd[from]; if (!p || p === '.') return sqName(from) + sqName(to);
  const q = p.toLowerCase(), cap = bd[to] !== '.' || (q === 'p' && (from & 7) !== (to & 7));
  if (q === 'k' && Math.abs((from & 7) - (to & 7)) === 2) return (to & 7) > (from & 7) ? 'O-O' : 'O-O-O';
  if (q === 'p') return (cap ? 'abcdefgh'[from & 7] + 'x' : '') + sqName(to) + (promo ? '=' + String(promo).toUpperCase() : '');
  return q.toUpperCase() + (cap ? 'x' : '') + sqName(to);
}
const evTxt = (cp, mate) => mate != null ? (mate > 0 ? 'menang dalam ' + mate : 'kalah dalam ' + (-mate)) : ((cp || 0) / 100).toFixed(2);
/* Hint dev: engine dalam di browser (CHAN.hint: pencarian ~700rb simpul, divalidasi penilai Best/Brilliant yang sama
   dengan Live Move Analysis). Kalau pelacak/engine tidak tersedia -> jatuh ke /mp/hint server. */
async function doHint() {
  if (!hintOk() || !game || game.status !== 'active' || hintBusy) return;
  hintBusy = true; msg = ['', '']; render();
  const gid = game.id, ply = game.ply || 0, bd0 = game.board;
  try {
    let done = false;
    const C = CN();
    if (C && C.hint && C.ok(gid) && C.count(gid) === ply) {
      const r = await C.hint(gid);
      if (!game || game.id !== gid || (game.ply || 0) !== ply) { hintBusy = false; render(); return; }   // posisi sudah berubah selagi menghitung
      if (r && r.from != null) {
        const san = sanLite(bd0, r.from, r.to, r.promo);
        hint = { best: { san, uci: r.uci, from: r.from, to: r.to, ...(r.promo ? { promo: r.promo } : {}), evalCp: r.cp, ...(r.mate != null ? { mate: r.mate } : {}) }, engine: 'neyhra-d' + r.depth, evalCp: r.cp, mate: r.mate, k: r.k };
        const tag = r.k === 'brilliant' ? 'Brilliant!! ' : 'Best ';
        msg = [tag + san + ' (' + sqName(r.from) + '→' + sqName(r.to) + ') · eval ' + evTxt(r.cp, r.mate) + ' · d' + r.depth + (r.s ? ' · korbankan ' + r.s + ' poin' : ''), 'ok'];
        done = true;
      }
    }
    if (!done) {
      const r = await api('hint', { id: gid });
      hint = r;
      const ev = r.best ? evTxt(r.best.evalCp, r.mate) : '';
      msg = [r.best ? 'Terbaik: ' + r.best.san + ' (' + sqName(r.best.from) + '→' + sqName(r.best.to) + ')' + (ev ? ' · eval ' + ev : '') : 'Tidak ada langkah.', 'ok'];
    }
  } catch (e) {
    msg = [e.status === 429 ? 'Terlalu sering minta hint — tunggu sebentar.' : (e.message || 'Gagal menghitung hint.'), 'err'];
  }
  hintBusy = false; render();
}
function onGameDone() {
  const rs = game && game.result;
  if (rs && rs.won && window.CHSFX) setTimeout(() => CHSFX.end(rs.won === 'd' ? 'draw' : rs.won === game.you ? 'win' : 'lose', rs.reason), 450);   // reason 'mate' → gameover3, 'stale' → gameover2, lainnya → gameover1
  resultShown = false;           // biarkan overlaysHtml menampilkan modal sekali untuk hasil ini
  hint = null; sel = -1; promo = null; setPre(null);
  vibrate([30, 60, 30]);
  stopPoll();
  chatUntil = Date.now() + 300000; startPoll(false);
}

/* ============================================================
   SINKRONISASI MULTIPLAYER — polling POST /mp/sync (kontrak §3)
   Server sendiri: LONG-POLL. Client mengirim `wait:1` + apa yang sudah diketahuinya (ply, chat, status, tawaran seri); server menahan
   permintaan sampai ada yang baru (langkah lawan, chat, seri, menyerah) atau ~20 dtk, lalu client langsung sync lagi — langkah lawan
   sampai dalam hitungan ms. Respons membawa `lp:1`; tanpa itu (serverless / MP_LONGPOLL=0) interval lama dipakai:
   2.5 dtk saat menunggu lawan, 4 dtk saat giliranmu. Berhenti saat game selesai atau tab tidak aktif. 429 -> mundur otomatis.
   ============================================================ */
/* polling berjalan saat game aktif, dan 5 menit setelah selesai supaya chat penutup ("gg") tetap sampai */
const pollWanted = () => !!game && (game.status === 'active' || (game.status === 'done' && Date.now() < chatUntil));
function stopPoll() { pollGen++; clearTimeout(pollT); pollT = 0; }
function startPoll(immediate) {
  stopPoll();
  const gen = ++pollGen;
  const tick = async () => {
    if (gen !== pollGen) return;
    if (view !== 'game' || !game || !inTab()) return;          // berhenti sendiri saat keluar layar
    if (!pollWanted()) return;
    if (document.hidden) { pollT = setTimeout(tick, 3000); return; }
    try {
      const r = await api('sync', { id: game.id, ply: myPly, chat: chatKnown(), wait: 1, st: game.status, dr: game.draw ? game.draw.by : '', nm: (game.yourTurn && game.status === 'active' && !game.moves) ? 1 : 0 });
      if (gen !== pollGen) return;
      await applySync(r);        // tunggu animasi/penerapan selesai dulu: sync berikutnya tidak boleh menimpa di tengah jalan
      if (gen !== pollGen || !game || !pollWanted()) return;
      pollT = setTimeout(tick, pollFast > Date.now() ? 5200 : r.lp ? 150 : (r.yourTurn ? 4000 : 2500));
    } catch (e) {
      if (gen !== pollGen) return;
      if (e.status === 404) { msg = ['Permainan tidak ditemukan.', 'err']; goLobby(); return; }
      if (e.status === 429) { pollFast = Date.now() + 20000; pollT = setTimeout(tick, 6000); return; }
      if (e.status === 401) { msg = ['Sesi berakhir — masuk lagi.', 'err']; render(); return; }
      pollT = setTimeout(tick, 4500);
    }
  };
  pollT = setTimeout(tick, immediate ? 350 : 2500);
}

async function applySync(r) {
  if (!game || r.id !== game.id) return;
  if (r.clock) game.clock = r.clock;     // jam selalu disegarkan (bar dihitung mundur dari angka ini)
  // tidak ada perubahan papan/status? cukup perbarui chat (tanpa render ulang: input chat tetap fokus)
  const sigOf = (b_, ply_, t_, st_, ck_, yt_, on_, dr_, rv_) => [b_, ply_, t_, st_, ck_, yt_, on_, dr_ ? dr_.by + ':' + dr_.mine : '', rv_ ? 1 : 0].join('|');
  const sigBefore = sigOf(game.board, game.ply, game.turn, game.status, game.check, game.yourTurn, game.opp && game.opp.online, game.draw, game.reviewed);
  const sigAfter = sigOf(r.board, r.ply != null ? r.ply : myPly, r.turn, r.status, r.check, r.yourTurn !== undefined ? r.yourTurn : game.yourTurn, r.oppOnline !== undefined ? r.oppOnline : (game.opp && game.opp.online), r.draw !== undefined ? r.draw : game.draw, r.reviewed !== undefined ? r.reviewed : game.reviewed);
  const gotChat = mergeChat(r.chat, true);
  if (sigBefore === sigAfter && !(Array.isArray(r.newMoves) && r.newMoves.length) && !(r.yourTurn && game.status === 'active' && !game.moves)) { if (gotChat) paintChat(); return; }
  const prevBoard = game.board;
  if (Array.isArray(r.newMoves) && r.newMoves.length) {
    const last = r.newMoves[r.newMoves.length - 1];
    myPly = last.n;
    hint = null; viewPly = null;
    const C = CN(), gid = game.id;
    if (C && C.ok(gid)) for (const m of r.newMoves) if (m.n === C.count(gid) + 1) C.add(gid, m.from, m.to, m.promo ? String(m.promo).toUpperCase() : uciPromo(m.uci));
    // animasikan berurutan (maks 3 langkah terakhir; lebih dari itu langsung final)
    const seq = r.newMoves.slice(-3);
    if (r.newMoves.length <= 3) {
      let b = prevBoard;
      for (const m of seq) {
        const plan = planAnim(b, m.from, m.to);
        if (window.CHSFX) CHSFX.move(CHSFX.kind(b, m.from, m.to));
        b = midBoard(b, m.from, m.to, m.promo);
        game.board = b; game.last = { f: m.from, t: m.to };
        render();
        runAnim(plan);
        if (m === last && C) C.show(gid, m.n);
        if (seq.indexOf(m) < seq.length - 1) await sleep(300);
      }
    } else {
      game.board = r.board; game.last = r.last;
      render();
      const m = seq[seq.length - 1];
      runAnim(planAnim(prevBoard, m.from, m.to));
      if (window.CHSFX) CHSFX.move(CHSFX.kind(prevBoard, m.from, m.to));
      if (C) C.show(gid, m.n);
    }
    vibrate(12);
    if (r.status === 'active' && r.check >= 0 && window.CHSFX) setTimeout(() => CHSFX.check(), 90);   // kamu diskak
  }
  game.board = r.board; game.last = r.last; game.check = r.check;
  game.turn = r.turn; game.ply = r.ply != null ? r.ply : myPly;
  if (r.yourTurn !== undefined) game.yourTurn = r.yourTurn;
  game.moves = null;                       // sync tidak memuat langkah sah: ambil lewat game bila giliranku
  if (r.draw !== undefined) game.draw = r.draw;
  if (r.oppOnline !== undefined && game.opp) game.opp = { ...game.opp, online: r.oppOnline };
  if (r.reviewed !== undefined) game.reviewed = r.reviewed;
  if (r.status && r.status !== game.status) {
    game.status = r.status;
    if (r.result) game.result = r.result;
    if (r.pgn) game.pgn = r.pgn;
    if (game.status !== 'active') { render(); onGameDone(); render(); return; }
  }
  if (r.yourTurn && game.status === 'active') {
    // dapatkan moves utk interaksi: server sendiri sudah menyertakan game lengkap di sync (r.game), jadi tidak perlu /mp/game lagi
    if (r.game && r.game.id === game.id) adoptGame(r.game);
    else await fetchGame(game.id, true);
    if (premoves.length) runPremove();
  } else render();
  if (Array.isArray(r.newMoves) && r.newMoves.length) cnSync(true);    // pelacak tertinggal (mis. buka di tengah game)? lengkapi + tampilkan langkah lawan
}

function runPremove() {
  const pm = premoves[0];
  if (!pm) return;
  if (!game || game.id !== pm.gid || game.status !== 'active') { setPre(null); return; }
  if (!game.yourTurn || !game.moves || busyMove) return;   // belum waktunya: antrean tetap
  const ts = legalOf(pm.from);
  if (!ts || !ts.includes(pm.to)) { setPre(null); msg = ['Premove dibatalkan: langkahnya sudah tidak sah.', '']; render(); return; }   // satu tidak sah -> semua batal (urutannya sudah tak berlaku)
  premoves.shift(); syncPre();   // sisanya menunggu langkah lawan berikutnya
  const pw = game.board[pm.from], promoMv = (pw === 'P' || pw === 'p') && (game.you === 'w' ? pm.to < 8 : pm.to >= 56);
  sel = -1;
  sendMove(pm.from, pm.to, promoMv ? (pm.promo || 'Q') : undefined);
}
document.addEventListener('chmark:rclick', e => {   // klik kanan sekali (tanpa seret) = batalkan semua premove (bukan beri tanda kotak)
  if (premoves.length) { e.preventDefault(); setPre(null); sel = -1; render(); }
});

function adoptGame(g) {   // sama dengan bagian akhir fetchGame, untuk game yang sudah di tangan (respons sync / langkah)
  game = g; myPly = g.ply;
  resetChatFor(game.id); mergeChat(game.chat, chatList.length > 0);
  cnSync();
  if (view === 'game') render();
}
async function fetchGame(id, quiet) {
  try {
    const r = await api('game', { id });
    if (r.game.id !== (game && game.id) && view === 'game' && game) { /* game sama saja */ }
    const wasLive = !!game && game.id === r.game.id && game.status === 'active';
    game = r.game; myPly = r.game.ply;
    resetChatFor(game.id); mergeChat(game.chat, chatList.length > 0);
    cnSync();
    if (wasLive && game.status !== 'active') { stopPoll(); onGameDone(); }   // berakhir di server selagi layar ini menunggu (waktu habis)
    if (view === 'game') render();
    return true;
  } catch (e) {
    if (e.status === 404) { toast('Permainan tidak ditemukan'); goLobby(); }
    else if (!quiet) { msg = [e.message || 'Gagal memuat permainan.', 'err']; render(); }
    return false;
  }
}

/* ---------- ruangan (host) ---------- */
function stopRoomPoll() { roomGen++; clearTimeout(roomT); clearTimeout(ttlT); roomT = 0; ttlT = 0; }
function startRoomPoll() {
  stopRoomPoll();
  const gen = ++roomGen;
  const code = room && room.code;
  if (!code) return;
  const tick = async () => {
    if (gen !== roomGen || !room || view !== 'host' || !inTab()) return;
    if (document.hidden) { roomT = setTimeout(tick, 3000); return; }
    try {
      const r = await api('room/status', { code });
      if (gen !== roomGen) return;
      if (r.status === 'matched' && r.gameId) {
        stopRoomPoll(); room = null;
        await fetchGame(r.gameId);
        if (game) { view = 'game'; gameFrom = 'lobby'; msg = ['', 'Permainan dimulai!']; render(); startPoll(true); if (window.CHSFX) CHSFX.start(); }
        return;
      }
      if (r.status === 'gone') { stopRoomPoll(); room = null; msg = ['Kode ruangan sudah hangus atau dibatalkan.', 'err']; view = 'lobby'; loadLobby(); return; }
    } catch (e) {
      if (gen !== roomGen) return;
      if (e.status === 401) { msg = ['Sesi berakhir — masuk lagi.', 'err']; render(); return; }
    }
    roomT = setTimeout(tick, 2500);
  };
  roomT = setTimeout(tick, 2000);
  const exp = room.createdAt + (room.ttlMin || 60) * 60000;
  const paintTtl = () => {
    if (gen !== roomGen) return;
    const el = $('cm-ttl');
    if (!el) return;
    const left = exp - Date.now();
    if (left <= 0) { el.textContent = 'Kode sedang hangus…'; return; }
    const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    el.textContent = 'Kode berlaku ' + m + ':' + String(s).padStart(2, '0');
    ttlT = setTimeout(paintTtl, 1000);
  };
  paintTtl();
}

async function createRoom() {
  if (busyMove) return false;
  busyMove = true; msg = ['', ''];
  try {
    const color = pickColor === 'r' ? (Math.random() < .5 ? 'w' : 'b') : pickColor;
    const r = await api('room', { color });
    room = { code: r.code, color: r.color, ttlMin: r.ttlMin || 60, createdAt: Date.now() };
    view = 'host'; render(); startRoomPoll();
    busyMove = false; return true;
  } catch (e) { msg = [e.message || 'Gagal membuat ruangan.', 'err']; render(); }
  busyMove = false; return false;
}
async function cancelRoom() {
  if (!room) return;
  const code = room.code;
  stopRoomPoll(); room = null; view = 'lobby'; msg = ['Ruangan dibatalkan.', ''];
  render();
  try { await api('cancel', { code }); } catch {}
  loadLobby();
}
async function joinRoom(codeArg) {
  const inp = $('cmjoin');
  const code = (typeof codeArg === 'string' ? codeArg : (inp ? inp.value : '')).trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) { msg = ['Kode ruangan 6 karakter (huruf & angka, tanpa 0/1/I/O).', 'err']; if (inp) inp.focus(); render(); return; }
  if (room) { const mine = room.code; stopRoomPoll(); room = null; api('cancel', { code: mine }).catch(() => {}); }   // masuk room orang lain: room sendiri dibatalkan
  msg = ['Mencari ruangan…', '']; render();
  try {
    const r = await api('join', { code });
    game = r.game; myPly = r.game.ply; view = 'game'; gameFrom = 'lobby';
    msg = ['', r.game.yourTurn ? 'Kamu melangkah duluan!' : 'Lawan melangkah duluan.'];
    sel = -1; hint = null; promo = null; setPre(null); resultShown = false; drawShownFor = null; viewPly = null;
    cnSync();
    render(); startPoll(true);
    if (window.CHSFX) CHSFX.start();
  } catch (e) {
    msg = [e.message || 'Gagal masuk ruangan.', 'err']; render();
  }
}

/* ---------- lobby ---------- */
async function loadLobby(page) {
  const p = page || 0;
  lobby.loading = true; if (p === 0) lobby.games = null;
  render();
  try {
    const r = await api('games', { page: p });
    lobby.games = p === 0 ? r.games : (lobby.games || []).concat(r.games);
    lobby.page = r.page || p; lobby.more = !!r.more; lobby.active = r.active || 0; lobby.err = '';
  } catch (e) {
    if (e.status === 401) lobby.err = 'Sesi berakhir — masuk lagi.';
    else lobby.err = e.message || 'Gagal memuat daftar permainan.';
  }
  lobby.loading = false; render();
  loadStatsQuiet();
  paintHubTag();
}
async function loadStatsQuiet() {
  try {
    const r = await api('stats', {});
    stats.data = r; stats.user = '';
    if (view === 'lobby') render();
  } catch {}
}
async function openStats(user) {
  view = 'stats'; stats = { loading: true, err: '', data: null, user: user || '' };
  render();
  try {
    const r = await api('stats', user ? { user } : {});
    stats.data = r; stats.err = '';
  } catch (e) {
    stats.err = e.status === 404 ? 'Pemain itu tidak ditemukan.' : (e.message || 'Gagal memuat statistik.');
  }
  stats.loading = false; render();
}

/* ---------- review & replay ---------- */
async function openReview(id) {
  view = 'review'; gameFrom = (game && game.id === id) ? 'game' : 'lobby';
  review = { loading: true, err: '', data: null, pos: null, ply: 1, gameId: id };
  render();
  if (resCache.id === id && resCache.rv) {   // sudah dianalisis di latar belakang (modal hasil)
    review.data = resCache.rv; review.pos = resCache.rp; review.loading = false; review.ply = 1; render(); return;
  }
  const [rv, rp] = await Promise.allSettled([api('review', { id }), api('replay', { id })]);
  if (rv.status === 'rejected') {
    const e = rv.reason;
    review.loading = false;
    review.err = e.status === 409 ? (e.message || 'Analisis hanya untuk permainan yang sudah selesai.') : (e.message || 'Gagal menganalisis.');
    render(); return;
  }
  review.data = rv.value.review;
  review.pos = rp.status === 'fulfilled' ? rp.value : null;
  review.ply = 1;
  review.loading = false;
  render();
}
async function openReplay(id) {
  view = 'replay'; gameFrom = (game && game.id === id) ? 'game' : 'lobby';
  replay = { loading: true, err: '', data: null, idx: -1, playing: false, gameId: id };
  stopAuto();
  render();
  try {
    const r = await api('replay', { id });
    replay.data = r; replay.idx = -1; replay.loading = false;
    if (CN() && r.meta) CN().track(r.meta.id, (r.positions || []).map(p => [p.from, p.to, uciPromo(p.uci)]), { board: r.positions && r.positions.length ? r.positions[r.positions.length - 1].board : undefined });
    render();
  } catch (e) {
    replay.loading = false; replay.err = e.message || 'Gagal memuat replay.'; render();
  }
}
function stopAuto() { clearTimeout(autoT); autoT = 0; if (replay) replay.playing = false; }
function cnReplayShow() {   // indikator + rating tersimpan untuk posisi replay yang sedang tampil
  const C = CN(), rp = replay.data; if (!C || !rp || !rp.meta) return;
  if (replay.idx >= 0) C.show(rp.meta.id, replay.idx + 1); else C.clear();
}
function replayStep(dir) {
  const rp = replay.data;
  if (!rp) return;
  const N = rp.positions.length;
  const old = replay.idx;
  let ni = old;
  if (dir === 'first') ni = -1;
  else if (dir === 'last') ni = N - 1;
  else if (dir === 'prev') ni = Math.max(-1, old - 1);
  else if (dir === 'next') ni = Math.min(N - 1, old + 1);
  if (ni === old) return;
  replay.idx = ni;
  render();
  // animasi FLIP antar posisi bersebelahan
  if (!reduceMo() && Math.abs(ni - old) === 1) {
    const cur = ni >= 0 ? rp.positions[ni] : null;
    const prv = old >= 0 ? rp.positions[old] : null;
    if (ni > old && cur) runAnim(planAnim(posBeforeReplay(rp, ni), cur.from, cur.to));
    else if (prv) runAnim({ steps: [{ f: prv.to, t: prv.from }], ghosts: [] });   // mundur: bidak "kembali"
  }
  if (window.CHSFX && Math.abs(ni - old) === 1) { const c2 = ni > old ? rp.positions[ni] : null; CHSFX.move(c2 ? CHSFX.kind(posBeforeReplay(rp, ni), c2.from, c2.to) : 'move'); }
  cnReplayShow();
  if (ni >= N - 1) stopAuto();
}
function posBeforeReplay(rp, idx) {
  if (idx <= 0) return rp.initial.board;
  return rp.positions[idx - 1] ? rp.positions[idx - 1].board : rp.initial.board;
}
function replayToggle() {
  const rp = replay.data;
  if (!rp) return;
  if (replay.playing) { stopAuto(); render(); return; }
  if (replay.idx >= rp.positions.length - 1) replay.idx = -1; // mulai lagi dari awal
  replay.playing = true; render();
  const step = () => {
    if (!replay.playing || !replay.data) return;
    if (replay.idx >= replay.data.positions.length - 1) { stopAuto(); render(); return; }
    replayStep('next');
    autoT = setTimeout(step, 950);
  };
  step();
}

/* ---------- navigasi ---------- */
function goLobby() {
  stopPoll(); stopRoomPoll(); stopAuto();
  view = 'lobby'; game = null; sel = -1; promo = null; hint = null; viewPly = null; setPre(null);
  if (CN()) CN().clear();
  resultShown = false; drawShownFor = null;
  loadLobby();   // selalu segarkan: hasil/daftar permainan bisa saja berubah
}
function goBack() {
  if (gameFrom === 'ext') { const f = extBack; extBack = null; gameFrom = 'lobby'; view = 'lobby'; if (f) f(); return; }
  if (gameFrom === 'game' && game) { view = 'game'; render(); if (game.status === 'active') startPoll(true); return; }
  goLobby();
}

/* ============================================================
   EVENT DELEGATION (data-cm; klik games.js mengabaikan atribut ini)
   ============================================================ */
function onHostClick(e) {
  const b = e.target.closest ? e.target.closest('[data-cm]') : null;
  if (!b || b.disabled) return;
  const a = b.dataset.cm;
  if (a === 'pick') { pickColor = b.dataset.v || 'r'; render(); }
  else if (a === 'ptab') { preTab = b.dataset.t === 'friends' ? 'friends' : 'info'; render(); }
  else if (a === 'invite') inviteFriend(b.dataset.u);
  else if (a === 'addfriend') addFriend();
  else if (a === 'fraccept') frAnswer(b.dataset.id, true);
  else if (a === 'frdecline') frAnswer(b.dataset.id, false);
  else if (a === 'joininv') { const c = b.dataset.code; clearRoomInv(c); joinRoom(c); }
  else if (a === 'declineinv') clearRoomInv(b.dataset.code);
  else if (a === 'createroom') createRoom();
  else if (a === 'cancelroom') cancelRoom();
  else if (a === 'join') joinRoom();
  else if (a === 'copycode') { copyText(room ? room.code : ''); toast('Kode disalin'); }
  else if (a === 'copylink') { if (room) { copyText(location.origin + '/games/chess/multiplayer/' + room.code); toast('Tautan disalin'); } }
  else if (a === 'copypgn') { if (view === 'replay' && replay.data && replay.data.meta) { copyText(replay.data.meta.pgn || ''); toast('PGN disalin'); } else if (game && game.pgn) { copyText(game.pgn); toast('PGN disalin'); } }
  else if (a === 'reloadlobby') { msg = ['', '']; loadLobby(0); }
  else if (a === 'moregames') loadLobby(lobby.page + 1);
  else if (a === 'open') { msg = ['', '']; fetchGame(b.dataset.id).then(ok => { if (ok) { view = 'game'; gameFrom = 'lobby'; sel = -1; resultShown = false; drawShownFor = null; render(); if (game.status === 'active') startPoll(true); else if (game.status === 'done' && game.chatN > 0) { chatUntil = Date.now() + 180000; startPoll(false); } } }); }
  else if (a === 'review') { msg = ['', '']; resultShown = true; openReview(b.dataset.id); }
  else if (a === 'replay') { msg = ['', '']; resultShown = true; openReplay(b.dataset.id); }
  else if (a === 'openstats') { msg = ['', '']; gameFrom = 'lobby'; openStats(''); }
  else if (a === 'lookup') { const inp = $('cmuser'); openStats((inp ? inp.value : '').trim().toLowerCase()); }
  else if (a === 'lobby') goLobby();
  else if (a === 'back') goBack();
  else if (a === 'resign') {
    if (!resignArm) { resignArm = setTimeout(() => { resignArm = 0; render(); }, 2600); render(); }
    else { clearTimeout(resignArm); resignArm = 0; doResign(); }
  }
  else if (a === 'draw') doDraw('offer');
  else if (a === 'drawaccept') doDraw('accept');
  else if (a === 'drawdecline') doDraw('decline');
  else if (a === 'chatsend') doChat();
  else if (a === 'quick') { const t = QUICK[+b.dataset.q]; if (t) { chatDraft = t; doChat(); } }
  else if (a === 'tab') {
    const t = b.dataset.t === 'chat' ? 'chat' : 'moves';
    if (t === sideTab) return;
    sideTab = t; if (t === 'chat' && chatSeen >= 0) chatSeen = chatMax();
    render();
    if (t === 'chat') { const lg = $('cmchatlog'); if (lg) lg.scrollTop = lg.scrollHeight; if (window.matchMedia && matchMedia('(min-width:900px)').matches) { const ci = $('cmchat'); if (ci) ci.focus(); } }
  }
  else if (a === 'theme') {
    const k = THEMES.findIndex(t => t[0] === boardTheme);
    boardTheme = THEMES[(k + 1) % THEMES.length][0]; store.set('cm_bt', boardTheme); render();
  }
  else if (a === 'hint') { if (hintOk()) doHint(); }
  else if (a === 'flip') { flip = !flip; render(); }
  else if (a === 'pickpromo') { if (promo) { const { from, to, pre } = promo; promo = null; if (pre && game) { addPre({ gid: game.id, from, to, promo: b.dataset.p }); render(); } else sendMove(from, to, b.dataset.p); } }
  else if (a === 'cancelpromo') { promo = null; render(); }
  else if (a === 'closeovl') { resultShown = true; render(); }
  else if (a === 'newgame') { resultShown = true; goLobby(); }
  else if (a === 'rematch') doRematch();
  else if (a === 'selmove') {
    const p = +b.dataset.ply;
    if (view === 'review') { review.ply = p; render(); }
    else if (view === 'replay' && replay.data) { replay.idx = p - 1; stopAuto(); render(); cnReplayShow(); }
    else if (view === 'game') hGo(p);
  }
  else if (a === 'hstep') hStep(b.dataset.v);
  else if (a === 'snd') { if (window.CHSFX) CHSFX.toggle(); render(); }
  else if (a === 'rstep') {
    const v = b.dataset.v;
    const N = review.data ? review.data.moves.length : 0;
    if (v === 'first') review.ply = 1;
    else if (v === 'last') review.ply = N;
    else if (v === 'prev') review.ply = Math.max(1, review.ply - 1);
    else if (v === 'next') review.ply = Math.min(N, review.ply + 1);
    render();
  }
  else if (a === 'step') replayStep(b.dataset.v);
  else if (a === 'play') replayToggle();
}
/* ← → ↑ ↓ menelusuri langkah (game berjalan, review, replay) — seperti chess.com */
function onArrowKey(e) {
  if (!inTab() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const k = e.key; if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (document.querySelector('.cm-ovl:not([hidden])')) return;
  const d = k === 'ArrowLeft' ? 'prev' : k === 'ArrowRight' ? 'next' : k === 'ArrowUp' ? 'first' : 'last';
  if (view === 'game' && game) hStep(d === 'last' ? 'live' : d);
  else if (view === 'replay' && replay.data) replayStep(d);
  else if (view === 'review' && review.data) {
    const N = review.data.moves.length;
    review.ply = d === 'first' ? 1 : d === 'last' ? N : d === 'prev' ? Math.max(1, review.ply - 1) : Math.min(N, review.ply + 1);
    render();
  } else return;
  e.preventDefault();
}
function onHostKey(e) {
  if (e.key !== 'Enter' || e.isComposing) return;
  const t = e.target;
  if (t && t.id === 'cmchat') { e.preventDefault(); chatDraft = t.value; doChat(); }
  else if (t && t.id === 'cmjoin') { e.preventDefault(); joinRoom(); }
  else if (t && t.id === 'cmadd') { e.preventDefault(); addFriend(); }
  else if (t && t.id === 'cmuser') { e.preventDefault(); openStats((t.value || '').trim().toLowerCase()); }
  else if (t && t.classList && t.classList.contains('cm-graph')) { /* grafik: biarkan click handler */ }
}

/* klik via keyboard (Enter di tombol kotak yang difokus): rute klik-klik */
function onHostKeyClick(e) {
  if (e.detail !== 0) return;                     // klik mouse/sentuhan sudah ditangani pointer events
  const sq = e.target.closest ? e.target.closest('[data-cm-sq]') : null;
  if (!sq || sq.disabled || view !== 'game' || !canAct()) return;
  const i = +sq.dataset.i;
  if (sel >= 0 && i !== sel) {
    const ts = movesOf(sel);
    if (ts && ts.includes(i)) { tryMove(sel, i); return; }
  }
  const p = (isPre() ? vBoard() : game.board)[i];
  if (p !== '.' && isW(p) === (game.you === 'w') && movesOf(i)) setSel(i); else setSel(-1);
}

/* grafik evaluasi: klik/tap memilih ply; hover menampilkan tooltip */
function graphAt(e, svg) {
  const r = svg.getBoundingClientRect();
  const ev = review.data && review.data.ev;
  if (!ev || !ev.length) return -1;
  const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
  const i = Math.round((x / r.width) * (ev.length - 1));
  return Math.max(0, Math.min(ev.length - 1, i));
}
function onGraph(e, svg) {
  if (view !== 'review' || !review.data) return;
  const i = graphAt(e, svg);
  if (i < 0) return;
  review.ply = Math.min(i, review.data.moves.length);   // index grafik = ply (0 = awal)
  render();
}
function onGraphMove(e, svg) {
  if (view !== 'review' || !review.data) return;
  const tip = host().querySelector('[data-cm-tip]');
  if (!tip) return;
  const i = graphAt(e, svg);
  if (i < 0) { tip.classList.remove('show'); return; }
  const ev = review.data.ev, mates = review.data.mates;
  const mv = i >= 1 ? review.data.moves[i - 1] : null;
  const val = ev[i] >= 90000 ? '+M' : ev[i] <= -90000 ? '-M' : (ev[i] / 100).toFixed(1);
  const mtxt = mates && mates[i] != null ? ' · mate ' + (mates[i] > 0 ? '+' : '') + mates[i] : '';
  tip.textContent = (mv ? mv.san + ' ' : (i === 0 ? 'awal ' : '')) + '(' + val + ')' + mtxt;
  const sr = svg.getBoundingClientRect(), wr = svg.parentElement.getBoundingClientRect();
  const px = Math.max(10, Math.min(sr.width - 10, e.clientX - sr.left));
  tip.style.left = (sr.left - wr.left + px) + 'px';
  tip.style.top = (sr.top - wr.top + 6) + 'px';
  tip.classList.add('show');
}
function onGraphLeave() { const tip = host().querySelector('[data-cm-tip]'); if (tip) tip.classList.remove('show'); }

/* slider replay */
function onSlider(e) {
  if (view !== 'replay' || !replay.data) return;
  const v = +e.target.value;
  stopAuto();
  replay.idx = v - 1;
  render(); cnReplayShow();
}

/* ============================================================
   LIFECYCLE
   ============================================================ */
function attachOnce() {
  if (attached) return;
  attached = true;
  const b = host();
  b.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  b.addEventListener('click', onHostClick);
  b.addEventListener('click', onHostKeyClick);
  b.addEventListener('keydown', onHostKey);
  document.addEventListener('keydown', onArrowKey);
  b.addEventListener('input', e => { if (e.target && e.target.id === 'cmchat') chatDraft = e.target.value; if (e.target && e.target.id === 'cmjoin') { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6); } });
  b.addEventListener('change', e => { if (e.target && e.target.dataset && e.target.dataset.cmSlider != null) onSlider(e); });
  b.addEventListener('pointermove', e => { const g = e.target && e.target.closest && e.target.closest('[data-cm-graph]'); if (g) onGraphMove(e, g); });
  b.addEventListener('click', e => { const g = e.target && e.target.closest && e.target.closest('[data-cm-graph]'); if (g) onGraph(e, g); });
  b.addEventListener('pointerleave', e => { const g = e.target && e.target.closest && e.target.closest('[data-cm-graph]'); if (g) onGraphLeave(); });
}
function resetAll() {
  stopPoll(); stopRoomPoll(); stopAuto();
  view = 'lobby'; lobby = { games: null, page: 0, more: false, active: 0, loading: false, err: '' };
  room = null; game = null; myPly = 0; sel = -1; promo = null; hint = null; setPre(null);
  review = { loading: false, err: '', data: null, pos: null, ply: 0, gameId: '' };
  replay = { loading: false, err: '', data: null, idx: -1, playing: false, gameId: '' };
  stats = { loading: false, err: '', data: null, user: '' };
  msg = ['', '']; resultShown = false; resultAnim = ''; resCache = { id: '', loading: false, rv: null, rp: null, err: '' }; drawShownFor = null; flip = false; resignArm = 0;
}
function suspend() { stopPoll(); stopRoomPoll(); stopAuto(); clkWatch(false); }   // keluar tab games / layar: timer berhenti, state tetap

/* Mode dev dimatikan: buang hint aktif & sembunyikan tombolnya */
window.addEventListener('devmode', () => { if (!hintOk()) hint = null; if (view === 'game') render(); });
window.addEventListener('shell:tab', e => {
  if (e.detail === 'games') { attachOnce(); if (view !== 'lobby' && view !== 'host') return; /* layar games.js di-set hub; pengguna menekan kartu untuk kembali */ }
  else suspend();
});
window.addEventListener('acct', () => {
  if (atok !== lastTok) { lastTok = atok; resetAll(); }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && inTab() && view === 'game' && game && game.status === 'active' && !pollT) startPoll(true);
});

/* badge jumlah game aktif pada kartu hub (games.js) */
function paintHubTag() {
  const card = document.querySelector('.gm-card[data-g="chessmp"]');
  if (!card) return;
  let tag = card.querySelector('.gm-tag');
  if (lobby.active > 0) {
    if (!tag) { tag = document.createElement('span'); tag.className = 'gm-tag'; card.append(tag); }
    tag.textContent = lobby.active + ' permainan aktif';
  } else if (tag) tag.remove();
}

/* API untuk games.js */
/* Pembukaan review dari luar (Catur vs AI di games.js): data {rv, rp:{initial,positions}} dari /api/auth/chess/review */
function openExtReview(o) {
  attachOnce(); stopPoll(); stopRoomPoll(); stopAuto();
  gameFrom = 'ext'; extBack = o.onBack || null;
  review = { loading: false, err: '', data: o.rv, pos: { initial: o.rp.initial, positions: o.rp.positions, meta: { white: o.white, black: o.black, result: o.result } }, ply: 1, gameId: 'ext' };
  view = 'review'; flip = o.flip != null ? !!o.flip : false; render();
}
window.CHMP = {
  ui: { resultModal: resultModalGeneric, summary: null },
  inviteFriend,   // dipakai tab Teman di beranda Catur (chess-page.js): buat room kalau belum ada, lalu kirim undangan ke @username
  openExtReview,
  /* state ringan (read-only) — dipakai alat uji & debugging; tidak bisa mengubah permainan */
  get g() { return game },
  get premove() { return premoves[0] || null },
  get premoves() { return premoves.slice() },
  get canPre() { return canPre() },
  get flip() { return flip },
  enter() {
    attachOnce();
    if (atok !== lastTok) { lastTok = atok; resetAll(); }
    if (!atok || !aOn) { view = 'lobby'; render(); return; }
    if (view === 'game' && game && game.status === 'active') { render(); fetchGame(game.id, true).then(() => startPoll(true)); return; } // lanjutkan game berjalan
    if (view === 'host' && room) { render(); startRoomPoll(); return; }
    if ((view === 'review' || view === 'replay' || view === 'stats') && !review.loading && !replay.loading && !stats.loading) { render(); return; }
    view = 'lobby';
    if (!lobby.games && !lobby.loading) loadLobby(); else render();
  },
  render() { render(); },
  leave() { suspend(); },
  /* Masuk ruangan langsung dari tautan /games/chess/multiplayer/<kode> (public/chess-shim.js; alamat lama /games/multiplayer/<kode> dialihkan server). Belum masuk akun: layar lobi menampilkan ajakan masuk
     (setelah masuk, halaman dimuat ulang di alamat yang sama dan kode ini dipakai lagi). Sedang ada permainan berjalan: tidak ditimpa. */
  joinCode(code) {
    attachOnce();
    code = String(code || '').trim().toUpperCase();
    if (!atok || !aOn || !code) return false;
    if (view === 'game' && game && game.status === 'active') return false;
    view = 'lobby'; render();
    joinRoom(code);
    return true; // true = sudah dicoba masuk (alamat boleh dirapikan ke /games/chess/multiplayer)
  }
};
})();
