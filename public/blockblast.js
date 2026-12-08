/* ===== Minigame Block Blast (tab Minigame, layar 'bb') =====
   Dimuat setelah games.js. Papan, isi tray, skor, dan hadiah diputuskan SERVER (lib/blockblast.js) lewat /api/auth/bb*;
   file ini hanya menampilkan dan menganimasikan. Supaya terasa instan, penempatan balok + hapus garis dihitung lokal dan
   dianimasikan seketika, sementara tray baru + skor resmi datang dari respons server. Kalau papan lokal berbeda dari papan
   server, layar disinkronkan ke server (server selalu benar).

   Cara main: seret balok dari tray ke papan (HP: balok terangkat di atas jari supaya tidak tertutup).
   Dipanggil games.js: BLOCKBLAST.enter() (buka layar, ambil keadaan), BLOCKBLAST.render(body) (gambar ulang; NO-OP saat animasi
   berjalan), BLOCKBLAST.leave() (pulang ke hub / keluar tab).
   Kelas CSS berprefix bb-, aksi data-act berprefix bb- (handler klik games.js mengabaikannya).
   Global index.html yang dipakai: atok, aOn, aApi, toast, saveWallet. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('id-ID');
const lvChip = m => (window.LEVEL ? LEVEL.chip(m) : ''); // chip "Hadiah ×1,06" (pengali level akun dari server; level.js)
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const host = () => $('gmbody');
const N = 8, CLEAR_MS = 430;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICON = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6" stroke-dasharray="2.4 2.4"/></svg>';
const BACK = '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>';
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>';
const REDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 11-2.6-5.9M20 4v5h-5"/></svg>';

let on = false;            // layar Block Blast sedang dibuka
let intro = true;          // true = layar pembuka (aturan + tombol), false = papan
let st = null;             // keadaan terakhir dari server { cfg, daily, best, game, coins, gems }
let failed = '';           // pesan kalau gagal memuat
let lb = [];               // papan lokal (64 angka, 0 = kosong, 1-7 = warna)
let tray = [null, null, null]; // id balok di tray (null = sudah dipakai)
let lock = false;          // ada penempatan yang sedang dianimasikan / menunggu server
let armNew = 0;            // konfirmasi dua-tap "Game baru"
let msg = ['', ''];        // [teks, kelas] di bawah papan
let shown = 0;             // skor yang tampil (naik seketika saat menaruh, dikoreksi dari server)
let streak = 0;            // beruntun lokal (cermin server)
let drag = null;           // { i, pid, ghost, id, lift, tgt:{r,c}|null, marks:[el...] }

const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const game = () => (st && st.game) || null;
const live = () => { const g = game(); return !!(g && g.active); };
const PC = () => (st && st.cfg && st.cfg.pieces) || [];
const dims = pid => { const c = PC()[pid].c; return { h: Math.max(...c.map(x => x[0])) + 1, w: Math.max(...c.map(x => x[1])) + 1 }; };

/* ---------- Logika papan lokal (cermin lib/blockblast.js, hanya untuk animasi & pratinjau) ---------- */
function canPlace(b, pid, r, c) {
  const p = PC()[pid]; if (!p) return false;
  const d = dims(pid);
  if (r < 0 || c < 0 || r + d.h > N || c + d.w > N) return false;
  return p.c.every(([pr, pc]) => !b[(r + pr) * N + c + pc]);
}
function place(b, pid, r, c) {
  const nb = b.slice(), p = PC()[pid];
  p.c.forEach(([pr, pc]) => { nb[(r + pr) * N + c + pc] = p.k; });
  const rows = [], cols = [];
  for (let i = 0; i < N; i++) {
    let rf = true, cf = true;
    for (let j = 0; j < N; j++) { if (!nb[i * N + j]) rf = false; if (!nb[j * N + i]) cf = false; }
    if (rf) rows.push(i);
    if (cf) cols.push(i);
  }
  const cl = new Set();
  rows.forEach(i => { for (let j = 0; j < N; j++) cl.add(i * N + j); });
  cols.forEach(i => { for (let j = 0; j < N; j++) cl.add(j * N + i); });
  const after = nb.slice(); cl.forEach(i => { after[i] = 0; });
  return { placed: nb, b: after, lines: rows.length + cols.length, cleared: [...cl] };
}
function scoreOf(cells, lines, s, empty) {
  if (!lines) return { gain: cells, streak: 0 };
  const k = s + 1;
  return { gain: cells + 10 * lines * lines + 10 * k + (empty ? 150 : 0), streak: k };
}

/* ---------- Gambar ---------- */
const cellHtml = i => '<i class="bb-c' + (lb[i] ? ' bb-b k' + lb[i] : '') + '" data-i="' + i + '"></i>';
function pieceHtml(pid, u) { // u = ukuran kotak dalam satuan cqw (tray)
  const p = PC()[pid], d = dims(pid), on_ = new Set(p.c.map(([r, c]) => r * d.w + c));
  let h = '';
  for (let i = 0; i < d.h * d.w; i++) h += on_.has(i) ? '<i class="bb-b k' + p.k + '"></i>' : '<i></i>';
  return '<div class="bb-pc" style="--u:' + u + 'cqw;--cols:' + d.w + ';--rows:' + d.h + '">' + h + '</div>';
}
const trayU = pid => Math.min(7, 25 / Math.max(dims(pid).h, dims(pid).w));
function slotHtml(i) {
  const pid = tray[i];
  if (pid == null) return '<div class="bb-slot used" data-i="' + i + '"></div>';
  const d = dims(pid);
  return '<div class="bb-slot" data-i="' + i + '" role="img" aria-label="Balok ' + d.h + ' kali ' + d.w + '. Seret ke papan.">' + pieceHtml(pid, trayU(pid)) + '</div>';
}
const trayHtml = () => [0, 1, 2].map(slotHtml).join('');
function overlayHtml() {
  const g = game(); if (!g || !g.over) return '';
  const best = g.score >= (st.best || 0) && g.score > 0;
  return '<div class="bb-ov" role="dialog" aria-label="Permainan selesai"><h3>Game over</h3><p>Skor ' + nf.format(g.score) + (best ? ' · rekor baru!' : '') + ' · ' + nf.format(g.lines) + ' garis terhapus</p>' +
    (g.earned ? '<div class="gm-prize"><img src="/coin.svg" alt="">+' + nf.format(g.earned) + ' coin</div>' : '') +
    '<button class="gm-btn" type="button" data-act="bb-new">Main lagi</button></div>';
}
function boardHtml() {
  let cells = ''; for (let i = 0; i < N * N; i++) cells += cellHtml(i);
  return '<div class="bb-board" id="bbb" aria-label="Papan Block Blast 8 kali 8"><div class="bb-grid" id="bbg">' + cells + '</div><div id="bbo">' + overlayHtml() + '</div></div>';
}
const msgHtml = () => '<p class="gm-msg' + (msg[1] ? ' ' + msg[1] : '') + '" role="status">' + esc(msg[0]) + '</p>';

function introView() {
  const g = game(), rw = st.cfg.rewards, keys = Object.keys(rw), resume = !!(g && g.active && g.moves > 0);
  return '<button class="gm-back" type="button" data-act="hub">' + BACK + 'Semua game</button><div class="gm-panel"><div class="gm-intro"><span class="ic">' + ICON + '</span><h2>Block Blast</h2>' +
    '<p class="gm-hint">Susun balok di papan, penuhi baris atau kolom supaya terhapus.</p>' +
    '<div class="gm-facts"><span><b>8×8</b>papan</span><span><b>3</b>balok per giliran</span><span><b>+' + nf.format(rw[keys[keys.length - 1]]) + '</b>coin maksimal</span></div>' +
    '<ol class="gm-how"><li>Seret balok dari bawah ke papan. Balok tidak bisa diputar.</li><li>Baris atau kolom yang penuh terhapus. Hapus beberapa sekaligus atau berturut-turut untuk skor besar.</li><li>Game berakhir kalau tidak ada balok yang muat. Tiap skor target memberi coin, sekali per permainan.</li></ol>' +
    (resume ? '<p class="gm-resume">Ada permainan yang belum selesai (skor ' + nf.format(g.score) + ').</p>' : '') +
    '<button class="gm-btn full" type="button" data-act="' + (resume ? 'bb-play' : 'bb-new') + '">' + (resume ? 'Lanjutkan' : g ? 'Main lagi' : 'Mulai') + '</button>' + msgHtml() + '</div></div>' + infoView();
}
function infoView() {
  const g = game(), d = st.daily, rw = st.cfg.rewards, capped = d.coins >= d.cap;
  return '<div class="gm-info"><h3>Hadiah skor' + lvChip(st && st.mul) + '</h3><div class="gm-rw">' + Object.entries(rw).map(([t, c]) =>
    '<div' + (g && g.score >= Number(t) ? ' class="bb-got"' : '') + '>Skor ' + nf.format(t) + '<b><img src="/coin.svg" alt="">' + nf.format(c) + '</b></div>').join('') + '</div>' +
    '<p class="gm-cap">' + (capped ? 'Batas coin hari ini sudah tercapai (' + nf.format(d.coins) + '/' + nf.format(d.cap) + '). Kamu tetap bisa main buat skor, hadiah kembali besok pukul 00.00 WIB.'
      : 'Maksimal ' + nf.format(d.cap) + ' coin dari Block Blast per hari (sekarang ' + nf.format(d.coins) + '/' + nf.format(d.cap) + '). Hari berganti pukul 00.00 WIB.') + '</p></div>';
}
function gameView() {
  const best = Math.max(st.best || 0, shown);
  return '<button class="gm-back" type="button" data-act="hub">' + BACK + 'Semua game</button><div class="gm-panel bb-panel"><div class="bb-stage">' +
    '<div class="bb-hd"><span class="bb-best" title="Skor terbaik">' + CROWN + '<b id="bbr">' + nf.format(best) + '</b></span>' +
    '<button class="bb-newb" type="button" data-act="bb-ask" id="bbn">' + REDO + '<span>' + (armNew ? 'Yakin? Tap lagi' : 'Game baru') + '</span></button></div>' +
    '<div class="bb-score"><b id="bbs">' + nf.format(shown) + '</b></div>' +
    boardHtml() + '<div class="bb-tray" id="bbt">' + trayHtml() + '</div></div>' +
    '<div id="bbm">' + msgHtml() + '</div><p class="gm-hint bb-help">Seret balok ke papan. Hapus garis berturut-turut untuk bonus beruntun.</p></div>' + infoView();
}

function render() {
  const h = host(); if (!h || !on) return;
  if ((lock || drag) && h.querySelector('#bbg')) return;     // animasi / seretan berjalan: jangan hancurkan DOM
  if (!st) {
    h.innerHTML = '<button class="gm-back" type="button" data-act="hub">' + BACK + 'Semua game</button><div class="gm-panel"><h2>Block Blast</h2><p class="gm-hint">' + esc(failed || 'Memuat…') + '</p>' +
      (failed ? '<button class="gm-btn full" type="button" data-act="bb-retry">Coba lagi</button>' : '') + '</div>';
    return;
  }
  if (intro || !game()) { h.innerHTML = introView(); return; }
  h.innerHTML = gameView();
}

/* ---------- Server ---------- */
async function call(path, data) {
  const r = await aApi('bb' + path, data || {});
  if (!r || !r.ok) throw new Error('Gagal memuat Block Blast.');
  st = r; failed = ''; saveWallet(r);
  if (Array.isArray(r.nq)) { if (window.LEVEL) LEVEL.nq(r.nq); (window.LEVEL ? LEVEL.rest(r.nq) : r.nq).forEach((t, i) => setTimeout(() => toast(t), 500 + i * 2300)); } /* catatan level-up jadi toast level (level.js) */
  return r;
}
function syncLocal() { const g = game(); if (!g) return; lb = g.b.slice(); tray = g.tray.slice(); shown = g.score; streak = g.streak || 0; }
async function load() {
  try { await call(''); } catch (e) { failed = e && e.status === 401 ? '' : (e && e.message) || 'Tidak bisa terhubung ke server.'; }
  syncLocal(); render();
}
async function newGame() {
  if (lock) return;
  lock = true; msg = ['', '']; clearTimeout(armNew); armNew = 0;
  try { await call('/start'); syncLocal(); intro = false; }
  catch (e) { msg = [(e && e.message) || 'Gagal memulai, coba lagi.', 'err']; }
  lock = false; render();
}

/* ---------- Menaruh balok ---------- */
const cells = () => host() ? host().querySelectorAll('#bbg .bb-c') : [];
function paintMeta() {
  const g = game(); if (!g) return;
  const s = $('bbs'), r = $('bbr'), o = $('bbo'), m = $('bbm');
  if (s) s.textContent = nf.format(shown);
  if (r) r.textContent = nf.format(Math.max(st.best || 0, shown));
  if (o) o.innerHTML = overlayHtml();
  if (m) m.innerHTML = msgHtml();
}
function floatScore(add) {
  const box = $('bbs'); if (!box || !add || reduce()) return;
  const f = document.createElement('i'); f.className = 'bb-plus'; f.textContent = '+' + nf.format(add);
  box.parentNode.appendChild(f); setTimeout(() => f.remove(), 750);
}
function popup(lines, k, gain) { // teks kombo di tengah papan
  const b = $('bbb'); if (!b || reduce()) return;
  const el = document.createElement('div'); el.className = 'bb-pop' + (lines > 1 || k > 1 ? ' big' : '');
  el.innerHTML = (k > 1 ? '<em>Beruntun ×' + k + '</em>' : '') + '<strong>' + (lines > 1 ? lines + ' garis' : 'Garis!') + '</strong><span>+' + nf.format(gain) + '</span>';
  b.appendChild(el); setTimeout(() => el.remove(), 1000);
}
const paintCell = (el, v, extra) => { if (el) el.className = 'bb-c' + (v ? ' bb-b k' + v : '') + (extra ? ' ' + extra : ''); };
function paintTray(fresh) { const t = $('bbt'); if (!t) return; t.classList.remove('fresh'); t.innerHTML = trayHtml(); if (fresh && !reduce()) { void t.offsetWidth; t.classList.add('fresh'); } } // animasi masuk hanya saat tray diisi ulang; kalau tidak, slot yang tersisa berkedip tiap langkah

async function drop(i, r, c) {
  const g = game(); if (!g || !g.active || lock) return;
  const pid = tray[i]; if (pid == null || !canPlace(lb, pid, r, c)) return;
  lock = true; msg = ['', ''];
  const p = PC()[pid], m = place(lb, pid, r, c);
  const sc = scoreOf(p.c.length, m.lines, streak, m.b.every(v => !v));
  const els = cells();
  // 1) balok langsung tampil di papan (tanpa menunggu server)
  p.c.forEach(([pr, pc]) => paintCell(els[(r + pr) * N + c + pc], p.k, 'pop'));
  tray[i] = null; paintTray();
  shown += sc.gain; paintMeta(); floatScore(sc.gain);
  const req = call('/move', { i, r, c }).then(x => ({ x }), e => ({ e }));
  // 2) garis penuh: sel langsung jadi kotak kosong, balok "pecah" lewat lapisan di atasnya (tidak ada kedipan)
  if (m.cleared.length) {
    popup(m.lines, sc.streak, sc.gain);
    m.cleared.forEach(k => {
      const el = els[k]; if (!el) return;
      const d = Math.abs(((k / N) | 0) - r) + Math.abs((k % N) - c);
      el.className = 'bb-c clr k' + m.placed[k]; el.style.setProperty('--d', Math.min(d * 20, 160) + 'ms');
    });
    await sleep(reduce() ? 0 : CLEAR_MS);
    m.cleared.forEach(k => { const el = els[k]; if (el) { el.className = 'bb-c'; el.style.removeProperty('--d'); } });
  }
  lb = m.b; streak = sc.streak;
  // 3) jawaban server: tray baru + skor resmi
  const res = await req;
  if (res.e) { // gagal / ditolak: ikut keadaan server
    const e = res.e;
    msg = [e.status === 429 ? 'Terlalu cepat, tunggu sebentar.' : (e.message || 'Gagal mengirim langkah.'), 'err'];
    lock = false;
    try { await call(''); } catch {}
    syncLocal(); render(); return;
  }
  const r2 = res.x, sg = r2.game;
  if (!r2.moved || JSON.stringify(lb) !== JSON.stringify(sg.b)) { lock = false; syncLocal(); render(); return; } // papan lokal menyimpang dari server: tampilkan versi server
  const refill = tray.every(x => x == null);
  tray = sg.tray.slice(); shown = sg.score; streak = sg.streak || 0;
  if (r2.lines) msg = [(r2.lines > 1 ? r2.lines + ' garis! ' : 'Garis terhapus. ') + (r2.streak > 1 ? 'Beruntun ×' + r2.streak + '. ' : '') + '+' + nf.format(r2.got), 'ok'];
  if (r2.gain && r2.gain.length) {
    const tot = r2.gain.reduce((a, x) => a + x.coin, 0);
    msg = ['Skor ' + r2.gain.map(x => nf.format(x.score)).join(' & ') + ' tercapai! +' + nf.format(tot) + ' coin', 'ok'];
  } else if (r2.capped) msg = ['Batas coin harian tercapai, hadiah kembali besok pukul 00.00 WIB.', ''];
  paintTray(refill);
  paintMeta();
  const info = host() && host().querySelector('.gm-info'); if (info) info.outerHTML = infoView(); // tabel hadiah + batas harian ikut baru
  lock = false;
}

/* ---------- Seret & taruh ---------- */
function geom() { // asal & jarak antar kotak papan, dalam piksel layar
  const e = cells(); if (e.length < N + 1) return null;
  const a = e[0].getBoundingClientRect(), b = e[1].getBoundingClientRect(), c = e[N].getBoundingClientRect();
  return { ox: a.left, oy: a.top, px: b.left - a.left, py: c.top - a.top, cw: a.width };
}
function clearMarks() { if (drag) { drag.marks.forEach(el => el.classList.remove('pv', 'ln')); drag.marks = []; } }
function preview(t) {
  if (!drag) return;
  if (drag.tgt && t && drag.tgt.r === t.r && drag.tgt.c === t.c) return;
  clearMarks(); drag.tgt = t;
  drag.ghost.classList.toggle('ok', !!t);
  if (!t) return;
  const els = cells(), p = PC()[drag.pid], m = place(lb, drag.pid, t.r, t.c);
  p.c.forEach(([pr, pc]) => { const el = els[(t.r + pr) * N + t.c + pc]; if (el) { el.classList.add('pv'); el.dataset.pk = p.k; drag.marks.push(el); } });
  m.cleared.forEach(k => { const el = els[k]; if (el) { el.classList.add('ln'); drag.marks.push(el); } });
}
function moveGhost(e) {
  const gh = drag.ghost, w = gh.offsetWidth, h = gh.offsetHeight;
  const gx = e.clientX - w / 2, gy = e.clientY - h / 2 - drag.lift;
  gh.style.transform = 'translate(' + Math.round(gx) + 'px,' + Math.round(gy) + 'px)';
  const g = geom(); if (!g) return preview(null);
  const d = dims(drag.pid), r = Math.round((gy - g.oy) / g.py), c = Math.round((gx - g.ox) / g.px);
  preview(r >= 0 && c >= 0 && r + d.h <= N && c + d.w <= N && canPlace(lb, drag.pid, r, c) ? { r, c } : null);
}
function endDrag(e, cancel) {
  if (!drag) return;
  const d = drag, t = d.tgt; clearMarks();
  d.ghost.remove();
  const slot = $('bbt') && $('bbt').querySelector('[data-i="' + d.i + '"]'); if (slot) slot.classList.remove('lift');
  drag = null;
  if (!cancel && t) drop(d.i, t.r, t.c);
}
document.addEventListener('pointerdown', e => {
  if (!on || intro || lock || drag || e.button > 0) return;
  const s = e.target.closest && e.target.closest('#bbt .bb-slot'); if (!s) return;
  const g = game(); if (!g || !g.active) return;
  const i = Number(s.dataset.i), pid = tray[i], gm = geom(); if (pid == null || !gm) return;
  e.preventDefault();
  const p = PC()[pid], dm = dims(pid), u = gm.cw, gap = gm.px - gm.cw;
  const gh = document.createElement('div'); gh.className = 'bb-ghost';
  gh.style.cssText = 'grid-template-columns:repeat(' + dm.w + ',' + u + 'px);grid-template-rows:repeat(' + dm.h + ',' + u + 'px);gap:' + gap + 'px';
  const on_ = new Set(p.c.map(([r, c]) => r * dm.w + c)); let hh = '';
  for (let k = 0; k < dm.h * dm.w; k++) hh += on_.has(k) ? '<i class="bb-b k' + p.k + '"></i>' : '<i></i>';
  gh.innerHTML = hh; document.body.appendChild(gh);
  s.classList.add('lift');
  drag = { i, pid, ghost: gh, id: e.pointerId, lift: e.pointerType === 'mouse' ? 0 : dm.h * u / 2 + 44, tgt: null, marks: [] };
  moveGhost(e);
}, { passive: false });
window.addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { e.preventDefault(); moveGhost(e); } }, { passive: false });
window.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) endDrag(e, false); });
window.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) endDrag(e, true); });
window.addEventListener('blur', () => { if (drag) endDrag(null, true); });

/* ---------- Klik ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-act^="bb-"]'); if (!b || !on || b.disabled) return;
  const a = b.dataset.act;
  if (a === 'bb-new') { intro = false; newGame(); }
  else if (a === 'bb-play') { intro = false; msg = ['', '']; render(); }
  else if (a === 'bb-retry') { failed = ''; render(); load(); }
  else if (a === 'bb-ask') { // konfirmasi dua-tap supaya permainan berjalan tidak hilang karena salah sentuh
    const g = game();
    if (!g || !g.active || g.moves === 0) { newGame(); return; }
    const lab = () => { const n = $('bbn'); return n && n.querySelector('span'); };
    if (!armNew) { armNew = setTimeout(() => { armNew = 0; const l = lab(); if (l) l.textContent = 'Game baru'; }, 2600); const l = lab(); if (l) l.textContent = 'Yakin? Tap lagi'; }
    else { clearTimeout(armNew); armNew = 0; newGame(); }
  }
});

/* ---------- API publik (games.js) ---------- */
function enter() {
  on = true; intro = true; msg = ['', '']; lock = false;
  if (failed) st = null;
  render(); load();
}
function leave() { on = false; lock = false; if (drag) endDrag(null, true); clearTimeout(armNew); armNew = 0; }
window.addEventListener('shell:tab', e => { if (e.detail !== 'games') leave(); });
window.addEventListener('acct', () => { st = null; });
window.BLOCKBLAST = { enter, leave, active: () => on, render() { render(); } };
})();
