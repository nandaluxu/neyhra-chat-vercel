/* ===== chess-page.js: router mini halaman Catur (public/chess.html) =====
   Dimuat PALING AKHIR (setelah chess-shim.js, chesssfx, chessmarks, chessan, chessmp, games.js).
   Satu file HTML, empat alamat (server menjawab semuanya dengan chess.html, lihat lib/app.js):
     /games/chess                  beranda: Timer + tingkat AI (kiri), papan Solo / Multiplayer (kanan)
     /games/chess/solo             Catur vs AI (tanpa layar pembuka: dimulai dari beranda; dibuka tanpa permainan berjalan -> kembali ke /games/chess)
     /games/chess/multiplayer      Catur vs teman (buat ruangan / masuk lewat kode / daftar permainan)
     /games/chess/multiplayer/<kode> langsung masuk ruangan dengan kode itu (kode 6 karakter, huruf besar & angka 2-9)
     /games/chess/practice         Practice: papan bebas dua pihak + maju/mundur langkah (chesspractice.js; tanpa server, tanpa hadiah)
   Alamat LAMA (/games/solo, /games/multiplayer, /games/multiplayer/<kode>, /games/practice) tetap dikenali
   (server mengalihkannya 301 ke alamat baru; bila hosting masih menyajikannya langsung, alamat dirapikan saat termuat).
   Layar permainannya sendiri TIDAK ditulis ulang: memakai games.js (Catur vs AI) dan chessmp.js (Multiplayer) lewat GMX.open().
   Tombol "Semua game" di dalam permainan (data-act="hub") diarahkan ke /games/chess lewat GMX.onHub.

   DUA MODE berjalan di file ini:
   - STANDALONE: chess.html dibuka sebagai dokumen sendiri (alamat diketik langsung, /login?next=).
     go() memakai history milik jendela sendiri seperti biasa.
   - OVERLAY (iframe di index.html, lihat public/spa-nav.js): kartu Catur dari aplikasi utama
     membuka halaman ini di iframe same-origin DI ATAS aplikasi — dokumen host (berisi audio musik)
     tidak pernah diganti -> musik terus berjalan tanpa putus. go() meneruskan alamatnya ke HOST
     lewat postMessage ('__spaNav') supaya URL & riwayat browser tetap dikelola host (History API),
     dan host memanggil kembali __SPA_SET(path) untuk pindah sub-halaman tanpa reload iframe. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const app = $('app');
const norm = p => (p.length > 1 ? p.replace(/\/+$/, '') : p) || '/';

/* mode overlay? iframe same-origin dgn parent yang memasang SPA_NAV */
const IN_SP = (() => { try { return window.parent !== window && window.parent.SPA_NAV } catch { return false } })();
window.__SPA_SET = p => { go(p, { spa: true }) };   // host minta pindah sub-halaman (back/forward browser)
/* host membalas __spaNav kita dengan __spaSet (bukan postMessage-loop: balasan berisi alamat final) */
addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return
  if (e.data.__spaSet && e.source === parent) go(e.data.__spaSet, { spa: true })
})

const SUB = {
  hub: 'Pilih cara mainmu.',
  solo: 'Lawan AI. Menang, dapat coin.',
  multi: 'Lawan temanmu lewat kode ruangan.',
  practice: 'Papan bebas. Maju mundur langkah sesukamu.'
};
const TITLE = { hub: 'Catur', solo: 'Catur · Solo', multi: 'Catur · Multiplayer', practice: 'Catur · Practice' };

/* alamat catur: baru (/games/chess/solo dll.) + lama (/games/solo dll. — tautan/undangan lama) */
const FAMILY = /^\/games\/(?:chess(?:\/(?:solo|practice|multiplayer(?:\/[A-Za-z0-9]{1,12})?))?|solo|practice|multiplayer(?:\/[A-Za-z0-9]{1,12})?)\/?$/
function parse(path) {
  path = norm(path);
  if (path === '/games/chess/solo' || path === '/games/solo') return { v: 'solo' };
  if (path === '/games/chess/multiplayer' || path === '/games/multiplayer') return { v: 'multi' };
  if (path === '/games/chess/practice' || path === '/games/practice') return { v: 'practice' };
  const m = /^\/games\/(?:chess\/)?multiplayer\/([A-Za-z0-9]{1,12})$/.exec(path);
  if (m) return { v: 'multi', code: m[1].toUpperCase() };
  return { v: 'hub' }; // /games/chess dan alamat lain yang nyasar ke sini
}
/* alamat lama -> baru (dipakai sekali saat termuat supaya URL yang tampil selalu alamat baru) */
function modernize(path) {
  path = norm(path);
  if (path === '/games/solo') return '/games/chess/solo';
  if (path === '/games/practice') return '/games/chess/practice';
  if (path === '/games/multiplayer') return '/games/chess/multiplayer';
  const m = /^\/games\/multiplayer\/([A-Za-z0-9]{1,12})$/.exec(path);
  if (m) return '/games/chess/multiplayer/' + m[1];
  return path;
}

let cur = null; // layar yang tampil: 'hub' | 'solo' | 'multi' | 'practice' (Pengaturan = panel di dalam hub, lihat setPane)
let pendingLv = 0; // dari beranda, dipakai sekali saat masuk /games/chess/solo: 1-3 = permainan baru dengan tingkat itu, 'resume' = lanjutkan

/* ---------- beranda: Timer + tingkat AI, lalu Solo / Multiplayer ----------
   Memilih tingkat TIDAK langsung masuk permainan: harus menekan tombol Solo. Pilihan tersimpan di localStorage (chessTc = menit, chessLv = 1-3). */
const TC_LABEL = { 10: '10 min', 30: '30 min', 60: '1 hour' }, LV_LABEL = { 1: 'Mudah', 2: 'Sedang', 3: 'Sulit' };
const num = (k, ok, def) => { try { const v = Number(localStorage.getItem(k)); return ok.includes(v) ? v : def; } catch { return def; } };
let hubTc = num('chessTc', [10, 30, 60], 10), hubLv = num('chessLv', [1, 2, 3], 1);
window.CHESS_TC = hubTc; // menit; dibaca layar permainan

function paintHub() {
  document.querySelectorAll('.chub-tc [data-tc]').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.tc) === hubTc)));
  document.querySelectorAll('.chub-lvs [data-lv]').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.lv) === hubLv)));
  const sub = $('chubSoloSub'); if (sub) sub.textContent = LV_LABEL[hubLv] + ' \u00b7 ' + TC_LABEL[hubTc];
}
function pick(key, val) { try { localStorage.setItem(key, String(val)); } catch {} }

document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('.chub-tc [data-tc]');
  if (t) { hubTc = Number(t.dataset.tc); window.CHESS_TC = hubTc; pick('chessTc', hubTc); paintHub(); return; }
  const l = e.target.closest && e.target.closest('.chub-lvs [data-lv]');
  if (l) { hubLv = Number(l.dataset.lv); pick('chessLv', hubLv); paintHub(); return; }
  if (e.target.closest && e.target.closest('#chubSolo')) { pendingLv = hubLv; go('/games/chess/solo'); return; }
  if (e.target.closest && e.target.closest('#chubResume')) { pendingLv = 'resume'; go('/games/chess/solo'); }
});
paintHub();

/* tombol Lanjutkan di bawah Timer: hanya tampil kalau ada permainan Solo yang belum selesai */
async function refreshLive() {
  const btn = $('chubResume'); if (!btn || !window.GMX || !GMX.live) return;
  let g = null; try { g = await GMX.live(); } catch {}
  if (cur !== 'hub') return;
  btn.classList.toggle('hide', !g);
  if (g) $('chubResumeSub').textContent = LV_LABEL[g.level] + ' \u00b7 ' + Math.max(1, Math.ceil(g.ply / 2)) + ' langkah';
}


/* ---------- Pengaturan Catur: tema papan (perangkat) + izinkan undangan (akun, server) ----------
   Tema: localStorage cm_bt (kunci yang sama dipakai tombol palet di dalam permainan); chessmp.js diberi tahu lewat event 'chess:theme'.
   Undangan: POST /api/auth/fr/prefs { allowInv } -> { allowInv }; false = teman tidak bisa mengirim undangan ruangan (aplikasi & WhatsApp). */
const BT = ['kayu', 'hijau', 'biru', 'abu'];
const curBt = () => { let t = ''; try { t = localStorage.getItem('cm_bt') || ''; } catch {} return BT.includes(t) ? t : 'hijau'; };
function paintBt() {
  const t = curBt();
  app.dataset.bt = t;
  document.querySelectorAll('#csetThemes [data-bt]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.bt === t)));
}
let invOn = true, invReady = false, invBusy = false;
const invErr = (e, base) => e && e.status === 404 ? base + ' Server belum punya endpoint pengaturan (perbarui lib/friends.js, lalu restart server).'
  : e && e.status === 401 ? base + ' Sesimu berakhir, masuk lagi.' : e && e.status === 429 ? base + ' Terlalu sering, tunggu sebentar.' : base + ' Periksa koneksi lalu buka Pengaturan lagi.';
function paintInv(note) {
  const sw = $('csetInv'); if (!sw) return;
  sw.setAttribute('aria-checked', String(invOn));
  sw.disabled = !invReady || invBusy;
  const n = $('csetInvNote'); if (n) n.textContent = note != null ? note : (!window.atok ? 'Masuk ke akunmu dulu untuk mengatur undangan.' : (invOn ? '' : 'Undangan dimatikan: teman tidak bisa mengajakmu main.'));
}
async function loadInv() {
  invReady = false; paintInv();
  if (!window.atok) return;
  try { const j = await window.aApi('fr/prefs', {}); invOn = j.allowInv !== false; invReady = true; }
  catch (e) { paintInv(invErr(e, 'Gagal memuat pengaturan undangan.')); return; }
  paintInv();
}
async function setInv(v) {
  if (!invReady || invBusy) return;
  const prev = invOn; invOn = v; invBusy = true; paintInv();
  try { const j = await window.aApi('fr/prefs', { allowInv: v }); invOn = j.allowInv !== false; if (window.toast) window.toast(invOn ? 'Undangan diizinkan' : 'Undangan dimatikan'); }
  catch (e) { invOn = prev; invBusy = false; paintInv(invErr(e, 'Gagal menyimpan.')); return; }
  invBusy = false; paintInv();
}
/* ---------- akun di panel kiri + tab Teman ----------
   Undang: room dibuat otomatis di Multiplayer (CHMP.inviteFriend memakai room yang sudah ada kalau ada) lalu server mengirim undangan
   (muncul di aplikasi temanmu + chat WhatsApp berisi tautan /games/chess/multiplayer/<kode> kalau ia menautkan WA dan mengizinkan undangan). */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initialOf = n => (String(n || '?').trim().charAt(0) || '?').toUpperCase();
let cfr = { list: null, err: '' }, cfrTimer = 0, pendingInvite = null;
function paintMe() {
  const on = !!window.atok;
  let nm = '', un = ''; try { nm = localStorage.getItem('authname') || ''; un = localStorage.getItem('gu') || ''; } catch {}
  const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  const avEl = $('chubMeAv'); if (avEl) { let av = ''; try { av = localStorage.getItem('authav') || ''; } catch {} avEl.innerHTML = on ? (window.avIn ? window.avIn(av, nm || un) : esc(initialOf(nm || un))) : '?'; }
  set('chubMeName', on ? (nm || un || 'Akunku') : 'Tamu');
  set('chubMeU', on ? (un ? '@' + un : 'Sudah masuk') : 'Masuk untuk main bareng');
}
function paintFriends() {
  const box = $('cfrList'); if (!box) return;
  if (!window.atok) { box.innerHTML = '<div class="cfr-empty">Masuk dulu untuk melihat dan mengundang temanmu.<button type="button" class="cfr-inv" data-login>Masuk</button></div>'; return; }
  if (cfr.list == null) { box.innerHTML = '<div class="cfr-empty">' + esc(cfr.err || 'Memuat teman\u2026') + '</div>'; return; }
  if (!cfr.list.length) { box.innerHTML = '<div class="cfr-empty">Belum ada teman. Tambahkan lewat Multiplayer \u203a Teman, atau bagikan tautan undangan pertemanan.</div>'; return; }
  box.innerHTML = cfr.list.slice().sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0)).map(f =>
    '<div class="cfr-row"><span class="cfr-av" aria-hidden="true">' + (window.avIn ? window.avIn(f.avatar, f.name || f.username) : esc(initialOf(f.name || f.username))) + '</span>' +
    '<span class="cfr-m"><b>' + esc(f.name || f.username) + '</b><small><span class="cfr-pres' + (f.online ? ' on' : '') + '"></span>' + (f.online ? 'online' : 'offline') + ' \u00b7 @' + esc(f.username) + (f.inv === false ? ' \u00b7 undangan dimatikan' : '') + '</small></span>' +
    '<button type="button" class="cfr-inv" data-inv="' + esc(f.username) + '"' + (f.inv === false ? ' disabled title="Temanmu sedang tidak menerima undangan"' : '') + '>Undang</button></div>').join('');
}
async function loadFriends() {
  if (!window.atok) { cfr.list = null; paintFriends(); return; }
  try { const j = await window.aApi('fr/list', {}); cfr.list = j.friends || []; cfr.err = ''; }
  catch (e) { if (cfr.list == null) cfr.err = e && e.status === 404 ? 'Server belum punya fitur teman (perbarui lib/friends.js, lalu restart server).' : 'Gagal memuat teman. Coba buka tab ini lagi.'; }
  if (app.dataset.pane === 'friends') paintFriends();
}
function stopFr() { clearInterval(cfrTimer); cfrTimer = 0; }
function startFr() { stopFr(); cfrTimer = setInterval(() => { if (!document.hidden && cur === 'hub' && app.dataset.pane === 'friends') loadFriends(); }, 8000); } // status online ikut segar
function startInvite(un) {
  if (!un) return;
  if (!window.CHMP || !CHMP.inviteFriend) { if (window.toast) window.toast('Multiplayer belum siap, coba lagi'); return; }
  pendingInvite = un; go('/games/chess/multiplayer');
}
window.addEventListener('acct', () => { paintMe(); if (cur === 'hub' && app.dataset.pane === 'friends') loadFriends(); });
paintMe();

function paintNav() { // tandai menu aktif di panel kiri
  const on = app.dataset.pane || 'home';
  document.querySelectorAll('.chub-nv[data-nv]').forEach(a => { const is = a.dataset.nv === on; a.classList.toggle('on', is); if (is) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
const PANE_TITLE = { home: 'Catur', friends: 'Catur \u00b7 Teman', settings: 'Catur \u00b7 Pengaturan' };
function setPane(p) { // Beranda / Teman / Pengaturan: tiga panel di halaman yang sama, tanpa pindah alamat
  if (!PANE_TITLE[p]) p = 'home';
  app.dataset.pane = p;
  document.title = PANE_TITLE[p] + ' \u00b7 neyhra chat';
  const hubEl = $('chub'); if (hubEl) hubEl.scrollTop = 0;
  paintNav(); stopFr();
  if (p === 'settings') { paintBt(); loadInv(); }
  else if (p === 'friends') { paintFriends(); loadFriends(); startFr(); }
  else refreshLive();
}
document.addEventListener('click', e => {
  const nv = e.target.closest && e.target.closest('.chub-nv[data-nv]');
  if (nv && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); if (cur === 'hub') setPane(nv.dataset.nv); return; }
  const iv = e.target.closest && e.target.closest('.cfr-inv[data-inv]');
  if (iv) { iv.disabled = true; startInvite(iv.dataset.inv); return; }
  if (e.target.closest && e.target.closest('[data-login],#chubMe')) { if (!window.atok && window.openLogin) window.openLogin(); return; }
  const b = e.target.closest && e.target.closest('#csetThemes [data-bt]');
  if (b) { try { localStorage.setItem('cm_bt', b.dataset.bt); } catch {} paintBt(); window.dispatchEvent(new Event('chess:theme')); return; }
  if (e.target.closest && e.target.closest('#csetInv')) setInv(!invOn);
});
paintBt();

function leaveGame() { // sama seperti menekan "Semua game": simpan catur lokal, hentikan polling multiplayer
  if (window.GMX) GMX.hub();
}

function show(r) {
  stopFr();
  if (cur === 'solo' || cur === 'multi') leaveGame();
  if (cur === 'practice' && r.v !== 'practice' && window.CPRACT) CPRACT.close();
  cur = r.v;
  app.dataset.mode = r.v;
  document.title = TITLE[r.v] + ' · neyhra chat';
  const sub = $('gmsub'); if (sub) sub.textContent = SUB[r.v];

  if (r.v === 'hub') {
    app.dataset.view = 'hub';
    app.dataset.pane = 'home';
    app.dataset.tab = 'chesshub'; // bukan 'games': games.js / chessmp.js diam (tidak memuat data, tidak polling) selama di pilihan mode
    window.scrollTo(0, 0);
    const hubEl = $('chub'); if (hubEl) hubEl.scrollTop = 0;
    paintNav();
    refreshLive();
    return;
  }

  if (r.v === 'practice') { // layar sendiri (#cpr): tanpa games.js / chessmp.js, tab tetap 'chesshub' supaya keduanya diam
    app.dataset.view = 'practice';
    app.dataset.tab = 'chesshub';
    window.scrollTo(0, 0);
    if (window.CPRACT) CPRACT.open();
    return;
  }
  app.dataset.view = 'game';
  app.dataset.tab = 'games';
  window.dispatchEvent(new CustomEvent('shell:tab', { detail: 'games' })); // sama seperti masuk tab Minigame di aplikasi utama: games.js memuat data
  const g = $('games'); if (g) g.scrollTop = 0;
  if (r.v === 'solo') {
    const lv = pendingLv; pendingLv = 0;
    GMX.start(lv >= 1 ? lv : 0); // tanpa layar pembuka: 1-3 = permainan baru; selain itu (Lanjutkan, reload, alamat diketik) = lanjutkan, atau kembali ke /games/chess kalau tidak ada permainan berjalan
    return;
  }
  GMX.open('chessmp');
  if (pendingInvite) { const un = pendingInvite; pendingInvite = null; if (window.CHMP && CHMP.inviteFriend) CHMP.inviteFriend(un); } // dari tab Teman: buat room + kirim undangan
  if (r.code && window.CHMP && CHMP.joinCode(r.code)) history.replaceState(history.state, '', '/games/chess/multiplayer'); // kode sudah dipakai: rapikan alamat (reload tidak mencoba masuk lagi)
}

function go(path, opts) {
  path = norm(path);
  const inner = path === norm(location.pathname) && !(opts && opts.force);   // sama dengan alamat iframe sendiri?
  if (IN_SP && !(opts && opts.spa)) {                                        // mode overlay: riwayat = milik HOST
    try { parent.postMessage({ __spaNav: path, r: !!(opts && opts.replace) }, location.origin) } catch {}
    if (inner) show(parse(path));                                             // tetap perbarui layar bila perlu
    return
  }
  if (inner) { show(parse(path)); return }
  history[opts && opts.replace ? 'replaceState' : 'pushState']({ chess: 1 }, '', path);
  show(parse(path));
}

/* tautan antar-halaman di dalam situs ini (kartu mode, dll.): tanpa muat ulang */
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-go]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});

/* "Semua game" dari dalam permainan -> pilihan mode */
if (window.GMX) { GMX.onHub = () => go('/games/chess'); GMX.noGame = () => go('/games/chess', { replace: true }); }

addEventListener('popstate', () => { if (!IN_SP) show(parse(location.pathname)) });   // mode overlay: riwayat dimainkan HOST lewat __SPA_SET

/* mulai: pastikan status akun sudah diketahui (aOn / token) sebelum layar permainan membacanya, lalu buka rute dari alamat */
(async () => {
  window.paintWallet(window.loadWallet());
  const start = parse(location.pathname), p = norm(location.pathname);
  const known = FAMILY.test(p);   // keluarga alamat catur (baru / lama); yang lain dirapikan ke beranda Catur
  history.replaceState({ chess: 1 }, '', known ? modernize(p) + location.search : '/games/chess');
  if (start.v === 'hub') show(start);
  else if (start.v === 'practice') { app.dataset.view = 'practice'; app.dataset.tab = 'chesshub'; app.dataset.mode = 'practice'; const sub = $('gmsub'); if (sub) sub.textContent = SUB.practice; } // langsung kerangka Practice, jangan sempat kedip beranda
  else { app.dataset.view = 'game'; app.dataset.tab = 'games'; app.dataset.mode = start.v; const sub = $('gmsub'); if (sub) sub.textContent = SUB[start.v]; } // langsung tampil kerangka permainan (isi "Memuat…"), jangan sempat kedip pilihan mode
  await window.initAcct();
  window.dispatchEvent(new Event('acct')); // games.js: ready = true
  if (cur === 'hub') refreshLive();
  if (app.dataset.pane === 'settings') loadInv(); // token/akun sudah siap
  window.loadAllChars();
  if (start.v !== 'hub') show(start);
})();
})();
