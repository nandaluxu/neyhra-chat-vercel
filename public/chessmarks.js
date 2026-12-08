/* ===== Chess Marks — panah, tanda kotak (klik kanan) & tampilan premove ala chess.com / lichess =====
   Modul ini murni visual & LOKAL (lawan tidak melihatnya). Bekerja langsung di DOM papan (`.ch-board` / `.ch-sq[data-i]`),
   jadi dipakai bersama oleh Catur Multiplayer (chessmp.js), Catur vs AI (games.js), serta papan review/replay.

   Panah & kotak (desktop, mouse):
     klik kanan di satu kotak            -> kotak diwarnai (klik kanan lagi di kotak itu = hapus)
     klik kanan + seret ke kotak lain    -> panah (ulangi panah yang sama = hapus)
     warna: biasa = hijau · Shift = merah · Ctrl = biru · Alt = kuning
     hilang bila klik kiri di papan, atau saat posisi papan berubah (ada langkah)

   Premove (tampilan + generator target; aturan kapan boleh/dijalankan ada di chessmp.js & games.js):
     CHMARK.preTargets(board, from, white) -> kotak tujuan premove (pseudo-legal, abaikan penghalang & skak)
     CHMARK.setPremove({f,t}|null|[{f,t}..]) -> sorotan kotak asal+tujuan (satu: + bayangan bidak; array = antrean, tanpa bayangan)
     CHMARK.clear()                        -> hapus semua panah/tanda

   Acara: klik kanan sekali (tanpa seret) mengirim 'chmark:rclick' (cancelable, detail:{sq}). Kalau di-preventDefault
   (mis. untuk membatalkan premove) kotak TIDAK diberi tanda. */
(() => {
'use strict';
if (window.CHMARK) return;

const COL = { g: '#2f9e44', r: '#d63b3b', b: '#2f6fd6', y: '#e8a200' };
const S = { sq: new Map(), arrows: new Map(), sig: '', pre: null };   // sq: indeks -> warna · arrows: 'f-t' -> {f,t,c}
let R = null;                                                          // gestur klik kanan yang sedang jalan {id,from,color,cur}

/* ---------- papan di bawah titik ---------- */
const boards = () => Array.from(document.querySelectorAll('.ch-board'));
const visible = b => { const r = b.getBoundingClientRect(); return r.width > 20 && r.height > 20; };
const curBoard = () => boards().find(visible) || null;
function boardAt(x, y) {
  for (const b of boards()) {
    const r = b.getBoundingClientRect();
    if (r.width > 20 && x >= r.left && x < r.right && y >= r.top && y < r.bottom) return b;
  }
  return null;
}
const isFlipped = b => { const q = b.querySelector('.ch-sq'); return !!q && q.dataset.i === '63'; };   // kotak pertama di DOM = h1 -> papan diputar
function sqAt(b, x, y) {
  const r = b.getBoundingClientRect();
  const gx = Math.floor((x - r.left) / (r.width / 8)), gy = Math.floor((y - r.top) / (r.height / 8));
  if (gx < 0 || gx > 7 || gy < 0 || gy > 7) return -1;
  const g = gy * 8 + gx;
  return isFlipped(b) ? 63 - g : g;
}
function sigOf(b) {   // isi papan menurut indeks kotak (bukan urutan DOM), supaya memutar papan tidak menghapus tanda
  const a = new Array(64).fill('.');
  b.querySelectorAll('.ch-sq').forEach(sq => {
    const p = sq.querySelector('.ch-p:not(.ch-ghost)');
    if (p) a[+sq.dataset.i] = p.textContent + (p.classList.contains('ch-w') ? 'w' : 'b');
  });
  return a.join('');
}

/* ---------- gambar ---------- */
function arrowPoly(f, t, flip, c, op) {
  const d = i => (flip ? 63 - i : i), cx = i => (d(i) & 7) + .5, cy = i => (d(i) >> 3) + .5;
  const x1 = cx(f), y1 = cy(f), x2 = cx(t), y2 = cy(t);
  const dx = x2 - x1, dy = y2 - y1;
  if (!dx && !dy) return '';
  const sw = .085, hw = .22, hl = .34;                      // setengah lebar batang, setengah lebar kepala, panjang kepala
  const knight = (Math.abs(dx) === 2 && Math.abs(dy) === 1) || (Math.abs(dx) === 1 && Math.abs(dy) === 2);
  // kuda = panah L seperti chess.com: lurus sejauh sumbu panjang (2 kotak), lalu belok 1 kotak ke tujuan
  const kx = knight ? (Math.abs(dx) === 2 ? x2 : x1) : x1, ky = knight ? (Math.abs(dx) === 2 ? y1 : y2) : y1;   // sudut belokan
  const ex = knight ? x2 - kx : dx, ey = knight ? y2 - ky : dy;                                                  // arah ruas terakhir (menuju kepala)
  const L2 = Math.hypot(ex, ey), ux = ex / L2, uy = ey / L2, px = -uy, py = ux;
  const tx = x2 - ux * .06, ty = y2 - uy * .06, bx = tx - ux * hl, by = ty - uy * hl;                            // ujung & pangkal kepala
  const f3 = n => n.toFixed(3), P = (x, y, k, w) => f3(x + px * k * w) + ',' + f3(y + py * k * w);
  const head = '<polygon points="' + [P(bx, by, 1, hw), f3(tx) + ',' + f3(ty), P(bx, by, -1, hw)].join(' ') + '" fill="' + COL[c] + '" stroke="none"/>';
  let shaft;
  if (!knight) {
    const sx = x1 + ux * .22, sy = y1 + uy * .22;
    shaft = '<polygon points="' + [P(sx, sy, 1, sw), P(bx, by, 1, sw), P(bx, by, -1, sw), P(sx, sy, -1, sw)].join(' ') + '" fill="' + COL[c] + '" stroke="none"/>';
  } else {
    const fx = Math.sign(kx - x1), fy = Math.sign(ky - y1);   // arah ruas pertama
    shaft = '<polyline points="' + [f3(x1 + fx * .22) + ',' + f3(y1 + fy * .22), f3(kx) + ',' + f3(ky), f3(bx) + ',' + f3(by)].join(' ') +
      '" fill="none" stroke="' + COL[c] + '" stroke-width="' + f3(sw * 2) + '" stroke-linejoin="miter" stroke-linecap="butt"/>';
  }
  return '<g opacity="' + op + '">' + shaft + head + '</g>';   // satu grup = transparansi rata di sambungan batang & kepala
}
function paint() {
  const b = curBoard();
  if (!b) return;
  const flip = isFlipped(b);
  const pres = S.pres || [], pre = S.virtual ? null : S.pre;   // virtual: papan sudah menampilkan posisi setelah premove, jadi tanpa bayangan bidak
  // tanda kotak + sorotan premove: cukup atribut/kelas (tidak memicu observer)
  b.querySelectorAll('.ch-sq').forEach(sq => {
    const i = +sq.dataset.i, c = S.sq.get(i);
    if (c) { if (sq.dataset.chm !== c) sq.dataset.chm = c; } else if (sq.dataset.chm) delete sq.dataset.chm;
    sq.classList.toggle('chm-pre', pres.some(m => i === m.f || i === m.t));
  });
  // bayangan bidak premove di kotak tujuan
  let gh = b.querySelector('.chm-ghost');
  const src = pre && b.querySelector('.ch-sq[data-i="' + pre.f + '"] .ch-p:not(.ch-ghost)');
  const dst = pre && b.querySelector('.ch-sq[data-i="' + pre.t + '"]');
  if (gh && !(src && dst && gh.parentNode === dst && gh.textContent === src.textContent)) { gh.remove(); gh = null; }
  if (!gh && src && dst) {
    gh = document.createElement('span');
    gh.className = 'chm-ghost ' + (src.classList.contains('ch-w') ? 'w' : 'b');
    gh.setAttribute('aria-hidden', 'true'); gh.textContent = src.textContent;
    dst.appendChild(gh);
  }
  // panah (+ pratinjau saat menyeret)
  let svg = null;
  for (const ch of b.children) if (ch.classList && ch.classList.contains('chm-svg')) { svg = ch; break; }
  let h = '';
  for (const a of S.arrows.values()) h += arrowPoly(a.f, a.t, flip, a.c, .82);
  if (R && R.cur >= 0 && R.cur !== R.from) h += arrowPoly(R.from, R.cur, flip, R.color, .55);
  if (!svg && !h) { try { mo.takeRecords(); } catch {} return; }
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'chm-svg'); svg.setAttribute('viewBox', '0 0 8 8'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    b.appendChild(svg);
  }
  if (svg.__h !== h) { svg.innerHTML = h; svg.__h = h; }
  try { mo.takeRecords(); } catch {}   // mutasi buatan sendiri jangan memicu sync lagi
}

/* ---------- sinkron dengan DOM (papan dibangun ulang tiap render) ---------- */
function clearState() { S.sq.clear(); S.arrows.clear(); }
function sync() {
  const b = curBoard();
  if (!b) { if (S.sq.size || S.arrows.size || S.sig) { clearState(); S.sig = ''; } return; }
  const sg = sigOf(b);
  if (sg !== S.sig) { if (S.sig) clearState(); S.sig = sg; }   // posisi berubah (ada langkah) -> tanda lama dibuang
  paint();
}
const mo = new MutationObserver(() => { if (document.querySelector('.ch-board')) sync(); else if (S.sig) { clearState(); S.sig = ''; } });
mo.observe(document.body, { childList: true, subtree: true });

/* ---------- gestur klik kanan ---------- */
const colorKey = e => (e.shiftKey ? 'r' : (e.ctrlKey || e.metaKey) ? 'b' : e.altKey ? 'y' : 'g');

document.addEventListener('pointerdown', e => {
  const b = boardAt(e.clientX, e.clientY);
  if (!b) return;
  if (e.button === 2) {
    const s = sqAt(b, e.clientX, e.clientY);
    if (s < 0) return;
    e.preventDefault();
    R = { id: e.pointerId, from: s, cur: -1, color: colorKey(e) };
  } else if (e.button === 0) {
    if (S.sq.size || S.arrows.size) { clearState(); paint(); }   // klik kiri di papan: tanda hilang
  }
}, true);

document.addEventListener('pointermove', e => {
  if (!R || e.pointerId !== R.id) return;
  const b = curBoard();
  const s = b ? sqAt(b, e.clientX, e.clientY) : -1;
  const c = colorKey(e);
  if (s !== R.cur || (c !== 'g' && c !== R.color)) { R.cur = s; if (c !== 'g') R.color = c; paint(); }
}, true);

function endGesture(e) {
  if (!R || e.pointerId !== R.id) return;
  const g = R; R = null;
  const b = curBoard();
  if (!b || e.type === 'pointercancel') { paint(); return; }
  const to = sqAt(b, e.clientX, e.clientY);
  const k = colorKey(e), c = k !== 'g' ? k : g.color;
  if (to < 0) { paint(); return; }
  if (to === g.from) {
    const ev = new CustomEvent('chmark:rclick', { cancelable: true, detail: { sq: to } });
    if (document.dispatchEvent(ev)) {
      if (S.sq.get(to) === c) S.sq.delete(to); else S.sq.set(to, c);
    }
  } else {
    const key = g.from + '-' + to, old = S.arrows.get(key);
    if (old && old.c === c) S.arrows.delete(key); else S.arrows.set(key, { f: g.from, t: to, c });
  }
  paint();
}
document.addEventListener('pointerup', endGesture, true);
document.addEventListener('pointercancel', endGesture, true);

// menu klik kanan bawaan browser tidak boleh muncul di atas papan
document.addEventListener('contextmenu', e => { if (R || boardAt(e.clientX, e.clientY)) e.preventDefault(); }, true);

/* ---------- premove: target pseudo-legal ----------
   Papan: string 64, indeks = (8 - rank) * 8 + file (baris 0 = rank 8). Seperti chessground (lichess): pemain boleh meng-premove
   ke kotak yang BARU sah setelah lawan melangkah, jadi penghalang & skak diabaikan dan kotak berisi bidak sendiri pun boleh
   (recapture). Legalitas sebenarnya diperiksa saat premove dijalankan (terhadap langkah sah dari server / engine). */
function preTargets(board, from, white) {
  const p = board && board[from];
  if (!p || p === '.') return [];
  const q = p.toLowerCase(), r = from >> 3, f = from & 7, out = [];
  const add = (rr, ff) => { if (rr >= 0 && rr <= 7 && ff >= 0 && ff <= 7) out.push(rr * 8 + ff); };
  const ray = dirs => { for (const [dr, df] of dirs) for (let k = 1; k < 8; k++) add(r + dr * k, f + df * k); };
  const D = [[1, 1], [1, -1], [-1, 1], [-1, -1]], O = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (q === 'n') for (const [a, c] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(r + a, f + c);
  else if (q === 'b') ray(D);
  else if (q === 'r') ray(O);
  else if (q === 'q') ray(D.concat(O));
  else if (q === 'k') {
    for (const [a, c] of D.concat(O)) add(r + a, f + c);
    if (from === (white ? 60 : 4)) { add(r, f + 2); add(r, f - 2); }   // rokade
  } else if (q === 'p') {
    const dir = white ? -1 : 1;
    add(r + dir, f); if (r === (white ? 6 : 1)) add(r + 2 * dir, f);
    add(r + dir, f - 1); add(r + dir, f + 1);
  }
  return out.filter(i => i !== from);
}

window.CHMARK = {
  preTargets,
  clear() { clearState(); paint(); },
  /* setPremove({f,t}|null): satu premove (+ bayangan bidak, dipakai Catur vs AI)
     setPremove([{f,t}, ...]): antrean premove; papan sudah menampilkan posisi bayangan, jadi hanya sorotan kotak (dipakai Multiplayer) */
  setPremove(pm) {
    const list = (Array.isArray(pm) ? pm : pm ? [pm] : []).filter(m => m && m.f != null && m.t != null).map(m => ({ f: m.f, t: m.t }));
    S.pres = list; S.virtual = Array.isArray(pm); S.pre = list.length ? list[0] : null; paint();
  },
  premove() { return S.pre; }
};
})();
