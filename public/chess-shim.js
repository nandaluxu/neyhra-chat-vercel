/* ===== chess-shim.js: global minimum supaya games.js + chessmp.js (+ chesssfx/chessmarks/chessan) jalan di halaman Catur sendiri =====
   Halaman: public/chess.html, alamat /games/chess, /games/chess/solo, /games/chess/multiplayer, /games/chess/multiplayer/<kode>, /games/chess/practice.
   Dimuat PALING AWAL (sebelum chesssfx.js ... games.js). Tidak ada logika game di sini: hanya identitas, penyimpanan, token akun,
   dompet, dan toast, yang di aplikasi utama disediakan index.html. Perilakunya disalin dari index.html (store, post, aApi,
   saveWallet/paintWallet, initAcct) supaya akun, token, dan saldo sama persis di kedua halaman (localStorage satu origin).
   Pola yang sama dengan music-shim.js. */

(() => {
'use strict';
window.CHESS_STANDALONE = true; // dibaca games.js: kartu Catur tidak lagi membuka halaman baru (kita sudah di sana)
window.$ = id => document.getElementById(id);

/* cid — id perangkat, identik index.html */
try { localStorage.cid = localStorage.cid || crypto.randomUUID(); } catch {}
window.cid = (localStorage && localStorage.cid) || crypto.randomUUID();

/* store — pembungkus localStorage, identik index.html */
window.store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
};

/* atok (token akun) & aOn (fitur akun aktif di server): games.js / chessmp.js membacanya sebagai global biasa */
let atokV = window.store.get('authtok') || '';
Object.defineProperty(window, 'atok', { configurable: true, get: () => atokV, set: v => { atokV = v || ''; } });
window.aOn = false;

window.devOn = () => { try { return window.store.get('devu') === '1' && window.store.get('dev') === '1'; } catch { return false; } };

/* daftar karakter (lawan "karakter" di Catur vs AI): /api/chars, sama seperti loadAllChars() di index.html */
window.allChars = [];
window.loadAllChars = () => fetch('/api/chars', atokV ? { headers: { Authorization: 'Bearer ' + atokV }, cache: 'no-store' } : { cache: 'no-store' })
  .then(r => r.json()).then(cs => { if (Array.isArray(cs)) { window.allChars = cs; if (window.GMX) GMX.render(); } }).catch(() => {});

/* post — identik index.html (token akun ikut dikirim) */
window.post = async function post(url, body, headers) {
  const hd = { 'Content-Type': 'application/json', ...headers };
  try { if (atokV && !(hd && hd.Authorization)) hd.Authorization = 'Bearer ' + atokV; } catch {}
  const r = await fetch(url, { method: 'POST', headers: hd, body: JSON.stringify(body) });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const e = new Error(j.error || 'Gagal terhubung'); e.status = r.status;
    if (j && j.cooldown) e.cooldown = j.cooldown; if (j && j.resendIn) e.resendIn = j.resendIn;
    throw e;
  }
  return r;
};

/* ---------- dompet (coin & gems & chip): cache localStorage `wallet`, sama dengan index.html ---------- */
const nfW = new Intl.NumberFormat('id-ID'), nfC = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const fmtW = n => n >= 10000 ? nfC.format(n) : nfW.format(n);
window.paintWallet = w => {
  const ok = !!(atokV && w && Number.isFinite(w.coins) && Number.isFinite(w.gems));
  document.querySelectorAll('[data-w]').forEach(box => {
    box.classList.toggle('off', !ok);
    box.title = ok ? 'Coin ' + nfW.format(w.coins) + ' · Gems ' + nfW.format(w.gems) + (Number.isFinite(w.tickets) ? ' · Tiket ' + nfW.format(w.tickets) : '') + (Number.isFinite(w.chips) ? ' · Chip ' + nfW.format(w.chips) : '') : 'Masuk untuk punya coin & gems';
    box.querySelectorAll('.w-cur').forEach(el => {
      const k = el.dataset.k;
      el.querySelector('.w-n').textContent = ok && (k === 'tickets' ? Number.isFinite(w.tickets) : k === 'chips' ? Number.isFinite(w.chips) : true) ? fmtW(w[k] || 0) : '–';
    });
  });
};
window.loadWallet = () => { try { const w = JSON.parse(window.store.get('wallet') || 'null'); return w && Number.isFinite(w.coins) && Number.isFinite(w.gems) ? w : null; } catch { return null; } };
window.saveWallet = w => {
  try { const lvn = !w ? null : (Number.isFinite(w.level) ? w.level : undefined); if (lvn !== undefined) window.store.set('acclv', lvn == null ? null : String(lvn)); } catch {}
  window.store.set('wallet', w ? JSON.stringify({ coins: w.coins, gems: w.gems, tickets: Number.isFinite(w.tickets) ? w.tickets : 0, chips: Number.isFinite(w.chips) ? w.chips : 0 }) : null);
  window.paintWallet(w);
};

/* aApi — identik index.html: 401 = sesi berakhir -> token dibuang */
window.aApi = async (path, body) => {
  try { return await (await window.post('/api/auth/' + path, body || {}, atokV ? { Authorization: 'Bearer ' + atokV } : undefined)).json(); }
  catch (e) {
    if (e.status === 401 && atokV && path !== 'login' && path !== 'google' && path !== 'delete') {
      atokV = ''; window.store.set('authtok', null); window.store.set('authname', null); window.store.set('authav', null); window.saveWallet(null);
      window.dispatchEvent(new Event('acct'));
    }
    throw e;
  }
};

/* initAcct — versi ringkas dari index.html: apakah fitur akun aktif + token masih berlaku. Dipanggil chess-page.js sebelum rute dibuka. */
window.initAcct = async () => {
  try {
    const resp = await fetch('/api/auth/me', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(atokV ? { Authorization: 'Bearer ' + atokV } : {}) }, body: JSON.stringify({ clientId: window.cid }) });
    const r = await resp.json().catch(() => ({}));
    if (r.enabled === false) { window.aOn = false; return; }
    if (!r.ok && resp.status !== 401) { window.aOn = !!atokV; return; } // error sementara bukan tanda sesi berakhir: jangan logout
    window.aOn = true;
    if (r.ok) {
      window.store.set('authname', r.name); window.store.set('gid', r.gid || null); window.store.set('gu', r.username || null); window.store.set('authav', r.avatar || null);
      window.saveWallet(r);
    } else if (atokV) {
      atokV = ''; window.store.set('authtok', null); window.store.set('authname', null); window.store.set('gid', null); window.store.set('gu', null); window.store.set('authav', null); window.saveWallet(null);
    }
  } catch { window.aOn = !!atokV; }
};

/* toast */
let toastT = 0;
window.toast = t => { const e = window.$('toast'); if (!e) return; e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 1800); };

/* copyText — identik index.html */
window.copyText = async t => {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); }
};

/* openLogin — login ada di aplikasi utama; kembali ke halaman catur yang sama sesudah masuk (?next=, dibaca router.js) */
window.openLogin = () => { location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search); };

/* masuk di tab lain -> ambil token terbaru saat tab ini kembali terlihat */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = window.store.get('authtok') || '';
  if (t !== atokV) { atokV = t; window.initAcct().then(() => window.dispatchEvent(new Event('acct'))); }
});
})();
