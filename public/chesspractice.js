/* ===== chesspractice.js: Mode Practice (/games/chess/practice) =====
   Papan bebas: kamu menjalankan KEDUA pihak sendiri, tanpa AI, tanpa timer, tanpa hadiah, tanpa server.
   Bisa maju / mundur langkah (tombol, klik daftar langkah, atau panah kiri/kanan di keyboard).
   Jalan dari posisi lama = langkah setelahnya diganti (seperti papan analisis biasa).

   Tidak menulis ulang aturan catur: memakai chesscore.js yang sama dengan Solo (import('/chesscore.js?v=1')).
   Tampilan papan memakai kelas .ch-board / .ch-sq / .ch-p dari games.css (tema papan cm_bt ikut berlaku).
   Disimpan di localStorage `cprac1` (daftar langkah + posisi yang sedang dilihat + papan dibalik) supaya reload tidak menghilangkan latihanmu.

   API (window.CPRACT): open() dipanggil chess-page.js saat masuk /games/chess/practice, close() saat keluar. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'cprac1';
const G = { k: '\u265A\uFE0E', q: '\u265B\uFE0E', r: '\u265C\uFE0E', b: '\u265D\uFE0E', n: '\u265E\uFE0E', p: '\u265F\uFE0E' };
const NAME = { k: 'raja', q: 'ratu', r: 'benteng', b: 'gajah', n: 'kuda', p: 'pion' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const isW = p => p >= 'A' && p <= 'Z';
const sq2 = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));
const ICON = {
  first: '<svg viewBox="0 0 24 24"><path d="M6 5v14M18 6l-8 6 8 6z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  last: '<svg viewBox="0 0 24 24"><path d="M18 5v14M6 6l8 6-8 6z"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M7 4v13M3.5 13.5L7 17l3.5-3.5M17 20V7M13.5 10.5L17 7l3.5 3.5"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/></svg>'
};

let C = null, loading = null;
let hist = [], ptr = 0, sel = -1, promo = null, flip = false, armAt = 0, armTimer = 0, active = false, ready = false;

const loadCore = () => loading || (loading = import('/chesscore.js?v=1').then(m => (C = m)).catch(() => { loading = null; return null; }));
const root = () => $('cprBody');
const toast = t => { if (window.toast) window.toast(t); };

/* ---------- keadaan ---------- */
function fresh() { hist = [{ st: C.newState(), mv: null, s: '', cap: null }]; ptr = 0; sel = -1; promo = null; }
const keysTo = i => hist.slice(0, i + 1).map(h => C.posKey(h.st));
const endAt = i => C.endOf(hist[i].st, keysTo(i));
const checkAt = i => C.inCheck(hist[i].st.b, hist[i].st.t === 'w');

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify({ m: hist.slice(1).map(h => [h.mv.f, h.mv.t, h.mv.pr || '']), p: ptr, f: flip ? 1 : 0 })); } catch {}
}
function restore() {
  fresh();
  let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!o || !Array.isArray(o.m)) return;
  for (const x of o.m) {
    if (!Array.isArray(x)) break;
    const m = C.legal(hist[hist.length - 1].st).find(q => q.f === x[0] && q.t === x[1] && (q.pr || '') === (x[2] || ''));
    if (!m) break;                       // data rusak / aturan berubah: pakai langkah valid yang sempat terbaca
    push(m);
  }
  ptr = Math.max(0, Math.min(hist.length - 1, Number(o.p) || 0));
  flip = o.f === 1;
}

/* tambahkan langkah m di UJUNG hist (hist sudah dipotong oleh pemanggil bila perlu) */
function push(m) {
  const cur = hist[hist.length - 1], b = cur.st.b;
  const cap = m.ep ? (isW(b[m.f]) ? 'p' : 'P') : (b[m.t] !== '.' ? b[m.t] : null);
  const nst = C.apply(cur.st, m);
  let s = C.note(cur.st, m);
  const e = C.endOf(nst, hist.map(h => C.posKey(h.st)).concat(C.posKey(nst)));
  if (e && e.reason === 'mate') s += '#'; else if (C.inCheck(nst.b, nst.t === 'w')) s += '+';
  hist.push({ st: nst, mv: m, s, cap });
  ptr = hist.length - 1;
}

/* ---------- suara (CHSFX milik Solo/Multiplayer; diam kalau tidak ada / dimatikan) ---------- */
function sound(i) {
  try {
    if (!window.CHSFX || !CHSFX.on() || i < 1) return;
    const h = hist[i], e = endAt(i);
    CHSFX.move(CHSFX.kind(hist[i - 1].st.b, h.mv.f, h.mv.t));
    if (e) CHSFX.end(e.reason === 'mate' ? 'win' : 'draw', e.reason);
    else if (checkAt(i)) CHSFX.check();
  } catch {}
}

/* ---------- aksi ---------- */
function tos(from) { return from < 0 ? [] : C.legal(hist[ptr].st).filter(m => m.f === from).map(m => m.t); }

function play(f, t, pr) {
  const ms = C.legal(hist[ptr].st).filter(m => m.f === f && m.t === t);
  if (!ms.length) return false;
  let m = ms[0];
  if (ms.length > 1) {                    // promosi: ada empat pilihan bidak
    if (!pr) { promo = { f, t }; sel = -1; render(); return true; }
    m = ms.find(q => q.pr === pr); if (!m) return false;
  }
  const replaced = ptr < hist.length - 1;
  hist = hist.slice(0, ptr + 1);
  push(m);
  sel = -1; promo = null;
  persist(); render(); sound(ptr);
  if (replaced) toast('Langkah setelahnya diganti');
  return true;
}

function go(i) {
  i = Math.max(0, Math.min(hist.length - 1, i));
  if (i === ptr) return;
  const fwd = i === ptr + 1;
  ptr = i; sel = -1; promo = null;
  persist(); render();
  if (fwd) sound(ptr);
}

function reset() {
  fresh(); persist(); render();
  toast('Papan diulang dari awal');
}

function onSq(i) {
  if (promo) return;
  const st = hist[ptr].st;
  if (sel >= 0 && tos(sel).includes(i)) { play(sel, i); return; }
  const p = st.b[i];
  sel = (p !== '.' && isW(p) === (st.t === 'w') && tos(i).length) ? i : -1;
  render();
}

/* ---------- gambar ---------- */
function capsHtml(white) {   // bidak yang DIAMBIL pihak tsb (sampai posisi yang sedang dilihat)
  const got = [];
  let diff = 0;
  for (let i = 1; i <= ptr; i++) {
    const c = hist[i].cap; if (!c) continue;
    const mover = hist[i - 1].st.t === 'w';
    if (mover === white) got.push(c);
  }
  got.sort((a, b) => VAL[b.toLowerCase()] - VAL[a.toLowerCase()]);
  for (let i = 1; i <= ptr; i++) { const c = hist[i].cap; if (c) diff += (isW(c) ? -1 : 1) * VAL[c.toLowerCase()]; }
  const lead = white ? diff : -diff;
  return '<span class="cpr-cap" aria-label="Bidak yang diambil ' + (white ? 'Putih' : 'Hitam') + '">' +
    (got.length ? got.map(p => '<i class="' + (isW(p) ? 'w' : 'b') + '">' + G[p.toLowerCase()] + '</i>').join('') : '<em>belum ada</em>') +
    (lead > 0 ? '<b>+' + lead + '</b>' : '') + '</span>';
}

function statusText() {
  const e = endAt(ptr), st = hist[ptr].st;
  if (e) {
    if (e.reason === 'mate') return { t: 'Skakmat. ' + (e.won === 'w' ? 'Putih' : 'Hitam') + ' menang.', cls: 'end' };
    return { t: 'Seri: ' + ({ stale: 'pat (tidak ada langkah sah, tidak skak)', 50: 'aturan 50 langkah', rep: 'posisi berulang 3 kali', material: 'material tidak cukup' }[e.reason] || 'seri') + '.', cls: 'end' };
  }
  return { t: 'Giliran ' + (st.t === 'w' ? 'Putih' : 'Hitam') + (checkAt(ptr) ? ' \u00b7 Skak!' : ''), cls: checkAt(ptr) ? 'chk' : '' };
}

function render() {
  const el = root(); if (!el || !C) return;
  const cur = hist[ptr], st = cur.st, last = cur.mv;
  const e = endAt(ptr), to = tos(sel), stuck = !C.legal(st).length;
  const kingChk = checkAt(ptr) ? C.kingSq(st.b, st.t === 'w') : -1;
  const total = hist.length - 1;

  let board = '<div class="ch-board cpr-board" role="grid" aria-label="Papan catur latihan">';
  for (let d = 0; d < 64; d++) {
    const i = flip ? 63 - d : d, p = st.b[i];
    const cls = ['ch-sq', ((i >> 3) + (i & 7)) % 2 ? 'ch-d' : 'ch-l'];
    if (last && (last.f === i || last.t === i)) cls.push('ch-last');
    if (sel === i) cls.push('ch-sel');
    if (kingChk === i) cls.push('ch-chk');
    if (to.includes(i)) cls.push(p !== '.' ? 'ch-cap' : 'ch-dot');
    const dc = d & 7, dr = d >> 3;
    const rank = flip ? dr + 1 : 8 - dr, file = (flip ? 'hgfedcba' : 'abcdefgh')[dc];
    board += '<button type="button" class="' + cls.join(' ') + '" data-a="sq" data-i="' + i + '" aria-label="' + sq2(i) + ', ' +
      (p !== '.' ? NAME[p.toLowerCase()] + ' ' + (isW(p) ? 'putih' : 'hitam') : 'kosong') + '"' + (stuck ? ' disabled' : '') + '>' +
      (dc === 0 ? '<i class="ch-co r" aria-hidden="true">' + rank + '</i>' : '') + (dr === 7 ? '<i class="ch-co f" aria-hidden="true">' + file + '</i>' : '') +
      (p !== '.' ? '<span class="ch-p ' + (isW(p) ? 'ch-w' : 'ch-b') + '" aria-hidden="true">' + G[p.toLowerCase()] + '</span>' : '') + '</button>';
  }
  board += '</div>';

  // daftar langkah: satu baris per pasangan (putih, hitam)
  let rows = '';
  for (let n = 1; n <= total; n += 2) {
    const a = hist[n], b = hist[n + 1];
    rows += '<div class="cpr-row"><span class="cpr-n">' + ((n + 1) / 2) + '</span>' +
      '<button type="button" class="cpr-m' + (ptr === n ? ' on' : '') + '" data-a="go" data-i="' + n + '">' + a.s + '</button>' +
      (b ? '<button type="button" class="cpr-m' + (ptr === n + 1 ? ' on' : '') + '" data-a="go" data-i="' + (n + 1) + '">' + b.s + '</button>' : '<span></span>') + '</div>';
  }
  const stat = statusText();
  const btn = (a, ic, label, dis) => '<button type="button" class="cpr-b" data-a="' + a + '" aria-label="' + label + '" title="' + label + '"' + (dis ? ' disabled' : '') + '>' + ic + '</button>';
  const armed = armAt && Date.now() - armAt < 3000;
  const snd = window.CHSFX ? CHSFX.btn('data-a="snd"').replace('gm-ghost cm-flip', 'cpr-b') : '';

  let promoHtml = '';
  if (promo) {
    const white = st.t === 'w';
    promoHtml = '<div class="cpr-promo" role="dialog" aria-label="Pilih bidak promosi"><div class="cpr-promo-box"><b>Promosi jadi apa?</b><div class="cpr-promo-row">' +
      ['Q', 'R', 'B', 'N'].map(x => '<button type="button" data-a="promo" data-p="' + x + '" aria-label="' + NAME[x.toLowerCase()] + '"><span class="ch-p ' + (white ? 'ch-w' : 'ch-b') + '" style="position:static">' + G[x.toLowerCase()] + '</span></button>').join('') +
      '</div><button type="button" class="cpr-cancel" data-a="pcancel">Batal</button></div></div>';
  }

  el.innerHTML =
    '<div class="cpr-grid">' +
      '<div class="cpr-bcol">' +
        '<div class="cpr-pl"><span class="cpr-dot k"></span><b>' + (flip ? 'Putih' : 'Hitam') + '</b>' + capsHtml(flip) + '</div>' +
        '<div class="cpr-bw">' + board + promoHtml + '</div>' +
        '<div class="cpr-pl"><span class="cpr-dot ' + (flip ? 'k' : 'w') + '"></span><b>' + (flip ? 'Hitam' : 'Putih') + '</b>' + capsHtml(!flip) + '</div>' +
      '</div>' +
      '<aside class="cpr-side" aria-label="Kontrol latihan">' +
        '<div class="cpr-stat ' + stat.cls + '" role="status" aria-live="polite">' + stat.t + '</div>' +
        '<div class="cpr-pos">Langkah <b>' + ptr + '</b> dari <b>' + total + '</b></div>' +
        '<div class="cpr-ctl" role="group" aria-label="Maju mundur langkah">' +
          btn('first', ICON.first, 'Ke posisi awal', ptr === 0) + btn('prev', ICON.prev, 'Mundur satu langkah', ptr === 0) +
          btn('next', ICON.next, 'Maju satu langkah', ptr === total) + btn('last', ICON.last, 'Ke langkah terakhir', ptr === total) +
        '</div>' +
        (ptr < total ? '<p class="cpr-note">Kamu sedang melihat posisi lama. Jalan dari sini akan mengganti ' + (total - ptr) + ' langkah setelahnya.</p>' : '') +
        '<div class="cpr-moves" id="cprMoves" tabindex="0" aria-label="Daftar langkah">' + (rows || '<p class="cpr-empty">Belum ada langkah. Ketuk bidak lalu kotak tujuan; Putih dan Hitam kamu jalankan sendiri.</p>') + '</div>' +
        '<div class="cpr-ctl cpr-ctl2">' + btn('flip', ICON.flip, 'Balik papan') + snd +
          '<button type="button" class="cpr-b cpr-reset' + (armed ? ' arm' : '') + '" data-a="reset" aria-label="Ulang dari awal"' + (total === 0 ? ' disabled' : '') + '>' + ICON.reset + '<span>' + (armed ? 'Yakin? Ketuk lagi' : 'Ulang') + '</span></button>' +
        '</div>' +
        '<p class="cpr-key">Keyboard: \u2190 \u2192 maju/mundur, Home/End awal/akhir, F balik papan.</p>' +
      '</aside>' +
    '</div>';

  const mv = $('cprMoves'), on = mv && mv.querySelector('.cpr-m.on');   // geser daftar (bukan halaman) supaya langkah aktif terlihat
  if (mv) { if (on) { const t = on.offsetTop - mv.clientHeight / 2 + on.offsetHeight / 2; mv.scrollTop = Math.max(0, t); } else mv.scrollTop = ptr === total ? mv.scrollHeight : 0; }
}

/* ---------- input ---------- */
document.addEventListener('click', e => {
  if (!active) return;
  const b = e.target.closest && e.target.closest('#cpr [data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'sq') return onSq(Number(b.dataset.i));
  if (a === 'go') return go(Number(b.dataset.i));
  if (a === 'first') return go(0);
  if (a === 'prev') return go(ptr - 1);
  if (a === 'next') return go(ptr + 1);
  if (a === 'last') return go(hist.length - 1);
  if (a === 'flip') { flip = !flip; persist(); return render(); }
  if (a === 'snd') { if (window.CHSFX) CHSFX.toggle(); return render(); }
  if (a === 'promo') return promo && play(promo.f, promo.t, b.dataset.p);
  if (a === 'pcancel') { promo = null; return render(); }
  if (a === 'reset') {
    if (armAt && Date.now() - armAt < 3000) { armAt = 0; clearTimeout(armTimer); return reset(); }   // dua ketukan: cegah terhapus tak sengaja
    armAt = Date.now(); clearTimeout(armTimer); armTimer = setTimeout(() => { armAt = 0; if (active) render(); }, 3000); render();
  }
});

function onKey(e) {
  if (!active || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (promo) { if (e.key === 'Escape') { promo = null; render(); } return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(ptr - 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); go(ptr + 1); }
  else if (e.key === 'Home') { e.preventDefault(); go(0); }
  else if (e.key === 'End') { e.preventDefault(); go(hist.length - 1); }
  else if (e.key === 'f' || e.key === 'F') { flip = !flip; persist(); render(); }
  else if (e.key === 'Escape' && sel >= 0) { sel = -1; render(); }
}
document.addEventListener('keydown', onKey);
window.addEventListener('chess:theme', () => { if (active) render(); });

/* ---------- siklus layar ---------- */
async function open() {
  active = true;
  const el = root(); if (el && !ready) el.innerHTML = '<div class="cpr-load">Memuat papan\u2026</div>';
  const core = await loadCore();
  if (!active) return;                    // sudah pindah layar selagi memuat
  if (!core) { if (el) el.innerHTML = '<div class="cpr-load">Gagal memuat mesin catur. Muat ulang halaman.</div>'; return; }
  if (!ready) { restore(); ready = true; }
  render();
  const sc = $('cpr'); if (sc) sc.scrollTop = 0;
}
function close() { active = false; sel = -1; promo = null; armAt = 0; clearTimeout(armTimer); }

window.CPRACT = { open, close };
})();
