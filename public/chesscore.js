/* ===== Inti catur MURNI (tanpa dependency, tanpa Node/DOM) =====
   SATU sumber kebenaran yang dipakai dua tempat:
     - server: lib/chess.js (re-export) -> lib/chessmp.js, validasi ulang permainan solo (chess/finish, chess/save)
     - browser: public/games.js memuatnya lewat import('/chesscore.js') dan menjalankan Catur vs AI LOKAL
       (AI-nya jalan di Web Worker: public/chesscore-worker.js), jadi tiap langkah solo tidak lagi menunggu server.
   Jangan menaruh import/akses `process`/`window` di file ini. Papan = array 64 karakter ('PNBRQK' putih, 'pnbrqk' hitam, '.' kosong),
   indeks 0 = a8 ... 63 = h1. */
export const MATE = 100000

export const isW = p => p >= 'A' && p <= 'Z'
const FILES = 'abcdefgh'
export const sqName = i => FILES[i & 7] + (8 - (i >> 3))
const START = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR'
export const newState = () => ({ b: [...START], t: 'w', c: 'KQkq', e: -1, h: 0 })
export function kingSq(b, white) { const k = white ? 'K' : 'k'; for (let i = 0; i < 64; i++) if (b[i] === k) return i; return -1 }

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]
const RD = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const BD = [[-1, -1], [-1, 1], [1, -1], [1, 1]]

/* apakah kotak sq diserang oleh pihak byWhite */
export function attacked(b, sq, byWhite) {
  const r = sq >> 3, c = sq & 7
  // pion: pion putih menyerang ke arah baris lebih kecil, jadi penyerang putih ada satu baris DI BAWAH kotak
  const pr = byWhite ? r + 1 : r - 1, pw = byWhite ? 'P' : 'p'
  if (pr >= 0 && pr < 8) {
    if (c > 0 && b[pr * 8 + c - 1] === pw) return true
    if (c < 7 && b[pr * 8 + c + 1] === pw) return true
  }
  for (const [dr, dc] of KN) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === (byWhite ? 'N' : 'n')) return true }
  for (const [dr, dc] of KG) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === (byWhite ? 'K' : 'k')) return true }
  for (const [dr, dc] of RD) {
    let rr = r + dr, cc = c + dc
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = b[rr * 8 + cc]
      if (p !== '.') { if (p === (byWhite ? 'R' : 'r') || p === (byWhite ? 'Q' : 'q')) return true; break }
      rr += dr; cc += dc
    }
  }
  for (const [dr, dc] of BD) {
    let rr = r + dr, cc = c + dc
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = b[rr * 8 + cc]
      if (p !== '.') { if (p === (byWhite ? 'B' : 'b') || p === (byWhite ? 'Q' : 'q')) return true; break }
      rr += dr; cc += dc
    }
  }
  return false
}
export const inCheck = (b, white) => { const k = kingSq(b, white); return k >= 0 ? attacked(b, k, !white) : false }

/* ---------- Pembangkit langkah ---------- */
/* pseudo-sah (belum menyaring raja jadi skak). m = { f, t, pr?, ep?, cs?, dbl? } */
export function pseudo(st) {
  const { b, t, c, e } = st, white = t === 'w', out = []
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (p === '.' || isW(p) !== white) continue
    const r = i >> 3, c0 = i & 7
    if (p === 'P' || p === 'p') {
      const dir = white ? -1 : 1, start = white ? 6 : 1, last = white ? 0 : 7, r1 = r + dir
      if (r1 >= 0 && r1 < 8 && b[r1 * 8 + c0] === '.') {
        if (r1 === last) for (const pr of 'QRBN') out.push({ f: i, t: r1 * 8 + c0, pr })
        else {
          out.push({ f: i, t: r1 * 8 + c0 })
          const r2 = r + 2 * dir
          if (r === start && b[r2 * 8 + c0] === '.') out.push({ f: i, t: r2 * 8 + c0, dbl: true })
        }
      }
      for (const dc of [-1, 1]) {
        const cc = c0 + dc
        if (cc < 0 || cc > 7 || r1 < 0 || r1 > 7) continue
        const q = r1 * 8 + cc, tp = b[q]
        if (tp !== '.' && isW(tp) !== white) {
          if (r1 === last) for (const pr of 'QRBN') out.push({ f: i, t: q, pr })
          else out.push({ f: i, t: q })
        } else if (tp === '.' && q === e) out.push({ f: i, t: q, ep: true })
      }
    } else if (p === 'N' || p === 'n' || p === 'K' || p === 'k') {
      for (const [dr, dc] of ((p === 'N' || p === 'n') ? KN : KG)) {
        const rr = r + dr, cc = c0 + dc
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue
        const tp = b[rr * 8 + cc]
        if (tp === '.' || isW(tp) !== white) out.push({ f: i, t: rr * 8 + cc })
      }
      if (p === 'K' || p === 'k') {
        const home = white ? 60 : 4 // e1 / e8
        if (i === home && !attacked(b, home, !white)) {
          const kr = white ? 'K' : 'k', qr = white ? 'Q' : 'q', rk = white ? 'R' : 'r'
          if (c.includes(kr) && b[home + 1] === '.' && b[home + 2] === '.' && b[home + 3] === rk
            && !attacked(b, home + 1, !white) && !attacked(b, home + 2, !white)) out.push({ f: i, t: home + 2, cs: 'K' })
          if (c.includes(qr) && b[home - 1] === '.' && b[home - 2] === '.' && b[home - 3] === '.' && b[home - 4] === rk
            && !attacked(b, home - 1, !white) && !attacked(b, home - 2, !white)) out.push({ f: i, t: home - 2, cs: 'Q' })
        }
      }
    } else {
      const dirs = (p === 'R' || p === 'r') ? RD : (p === 'B' || p === 'b') ? BD : [...RD, ...BD]
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c0 + dc
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const tp = b[rr * 8 + cc]
          if (tp === '.') out.push({ f: i, t: rr * 8 + cc })
          else { if (isW(tp) !== white) out.push({ f: i, t: rr * 8 + cc }); break }
          rr += dr; cc += dc
        }
      }
    }
  }
  return out
}

/* terapkan langkah -> keadaan baru (immutabel: papan disalin) */
export function apply(st, m) {
  const b = st.b.slice(), white = st.t === 'w', p = b[m.f]
  const cap = m.ep || b[m.t] !== '.' // ada tangkapan (jam 50 langkah kembali ke 0)
  b[m.f] = '.'
  if (m.ep) b[m.t + (white ? 8 : -8)] = '.' // pion yang dimakan en passang ada di belakang kotak tujuan
  b[m.t] = m.pr ? (white ? m.pr : m.pr.toLowerCase()) : p
  if (m.cs === 'K') { b[m.t + 1] = '.'; b[m.t - 1] = white ? 'R' : 'r' }      // rokade: benteng h -> f
  else if (m.cs === 'Q') { b[m.t - 2] = '.'; b[m.t + 1] = white ? 'R' : 'r' } // rokade: benteng a -> d
  let c = st.c
  if (p === 'K') c = c.replace(/[KQ]/g, '')
  if (p === 'k') c = c.replace(/[kq]/g, '')
  if (m.f === 63 || m.t === 63) c = c.replace('K', '')
  if (m.f === 56 || m.t === 56) c = c.replace('Q', '')
  if (m.f === 7 || m.t === 7) c = c.replace('k', '')
  if (m.f === 0 || m.t === 0) c = c.replace('q', '')
  return { b, t: white ? 'b' : 'w', c, e: m.dbl ? (m.f + m.t) / 2 : -1, h: (p === 'P' || p === 'p' || cap) ? 0 : st.h + 1 }
}

/* langkah sah: raja sendiri tidak boleh kena skak setelah langkah */
export function legal(st) {
  const white = st.t === 'w'
  return pseudo(st).filter(m => !inCheck(apply(st, m).b, white))
}

/* kunci posisi buat deteksi pengulangan (en passang hanya dihitung kalau memang bisa dimanfaatkan) */
export function posKey(st) {
  let e = -1
  if (st.e >= 0 && pseudo(st).some(m => m.ep)) e = st.e
  return st.b.join('') + st.t + st.c + e
}

/* material tidak cukup untuk skakmat: K vs K, K+B/N vs K, K+B vs K+B (gajah sewarna) */
export function insufficient(b) {
  const rest = []
  for (let i = 0; i < 64; i++) { const p = b[i]; if (p !== '.' && p !== 'K' && p !== 'k') rest.push({ p, i }) }
  if (!rest.length) return true
  if (rest.length === 1) { const q = rest[0].p.toLowerCase(); return q === 'b' || q === 'n' }
  if (rest.length === 2 && rest[0].p.toLowerCase() === 'b' && rest[1].p.toLowerCase() === 'b' && isW(rest[0].p) !== isW(rest[1].p))
    return ((rest[0].i >> 3) + (rest[0].i & 7)) % 2 === ((rest[1].i >> 3) + (rest[1].i & 7)) % 2
  return false
}

/* akhir permainan setelah langkah pihak `st.t` (yang sekarang giliran): null = masih lanjut */
export function endOf(st, keys) {
  if (!legal(st).length) return inCheck(st.b, st.t === 'w') ? { won: st.t === 'w' ? 'b' : 'w', reason: 'mate' } : { won: 'd', reason: 'stale' }
  if (st.h >= 100) return { won: 'd', reason: '50' }
  const k = keys[keys.length - 1]
  if (keys.filter(x => x === k).length >= 3) return { won: 'd', reason: 'rep' }
  if (insufficient(st.b)) return { won: 'd', reason: 'material' }
  return null
}

/* ---------- Notasi panjang (mudah dibaca): Nb1-c3, e2xe4, e7-e8=Q, O-O ---------- */
export function note(st, m) {
  if (m.cs) return m.cs === 'K' ? 'O-O' : 'O-O-O'
  const p = st.b[m.f], q = p.toLowerCase()
  const cap = m.ep ? 'p' : st.b[m.t].toLowerCase()
  let s = (q !== 'p' ? p.toUpperCase() : '') + sqName(m.f) + (cap !== '.' ? 'x' : '-') + sqName(m.t)
  if (m.pr) s += '=' + m.pr
  return s
}

/* ---------- AI: negamax alpha-beta + tabel posisi (evaluasi sederhana Michniewski) ---------- */
export const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
}
export function evaluate(b) { // skor dari sudut PUTIH
  let s = 0
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (p === '.') continue
    const white = isW(p), q = p.toLowerCase()
    s += (white ? 1 : -1) * (VAL[q] + PST[q][white ? i : (7 - (i >> 3)) * 8 + (i & 7)])
  }
  return s
}
function mScore(st, m) { // urutan eksplorasi: tangkapan paling mahal dulu (MVV-LVA) + promosi
  const victim = m.ep ? 'p' : st.b[m.t].toLowerCase()
  let s = victim === '.' ? 0 : VAL[victim] * 10 - VAL[st.b[m.f].toLowerCase()]
  if (m.pr) s += VAL[m.pr.toLowerCase()]
  return s
}
function negamaxRef(st, depth, alpha, beta, ply) {
  const ms = legal(st)
  if (!ms.length) return inCheck(st.b, st.t === 'w') ? -MATE + ply : 0
  if (st.h >= 100 || insufficient(st.b)) return 0
  if (depth <= 0) return st.t === 'w' ? evaluate(st.b) : -evaluate(st.b)
  ms.sort((x, y) => mScore(st, y) - mScore(st, x))
  let best = -Infinity
  for (const m of ms) {
    const v = -negamaxRef(apply(st, m), depth - 1, -beta, -alpha, ply + 1)
    if (v > best) best = v
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}
/* langkah AI (hitam). L = konfigurasi tingkat { depth, rand, near } (CHESS.levels di lib/chess.js; client menerimanya lewat cfg.levels) —
   kedalaman + keacakan supaya tiap permainan beda */
/* referensi LAMBAT (dipakai tes untuk memastikan mesin cepat memberi nilai yang sama persis): nilai tiap langkah sah di akar */
export function rootScoresRef(st, depth) {
  const ms = legal(st)
  return ms.map(m => ({ m, v: -negamaxRef(apply(st, m), depth - 1, -Infinity, Infinity, 1) }))
}

/* ---------- Mesin cepat (dipakai aiMove) ----------
   Hasilnya SAMA PERSIS dengan negamaxRef di atas (alpha-beta penuh per langkah akar, evaluasi, aturan seri, skor skakmat), tapi:
   papan Int8Array + make/unmake (tanpa menyalin papan/objek tiap node), langkah berupa int, evaluasi inkremental, tabel serangan
   pra-hitung, dan pengecekan "material tak cukup" hanya saat bidak tinggal sedikit. Kira-kira 10x lebih cepat. */
const CODE = {}; 'PNBRQK'.split('').forEach((c, i) => { CODE[c] = i + 1; CODE[c.toLowerCase()] = i + 9 })
const VT = [0, 100, 320, 330, 500, 900, 0]                  // nilai per jenis bidak (indeks 1..6)
const PSTT = [null, PST.p, PST.n, PST.b, PST.r, PST.q, PST.k]
const PV = Array.from({ length: 15 }, () => new Int32Array(64))   // PV[kode][kotak] = sumbangan ke skor dari sudut PUTIH
for (let t = 1; t <= 6; t++) for (let i = 0; i < 64; i++) {
  PV[t][i] = VT[t] + PSTT[t][i]
  PV[t + 8][i] = -(VT[t] + PSTT[t][(7 - (i >> 3)) * 8 + (i & 7)])
}
const T_KN = [], T_KG = [], T_RAY = [], T_PA = [[], []]   // T_PA[0][sq]: kotak tempat pion PUTIH menyerang sq; [1]: pion hitam
for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3, c = sq & 7, inb = (rr, cc) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8
  T_KN[sq] = KN.filter(([a, b]) => inb(r + a, c + b)).map(([a, b]) => (r + a) * 8 + c + b)
  T_KG[sq] = KG.filter(([a, b]) => inb(r + a, c + b)).map(([a, b]) => (r + a) * 8 + c + b)
  T_RAY[sq] = [...RD, ...BD].map(([a, b]) => { const o = []; let rr = r + a, cc = c + b; while (inb(rr, cc)) { o.push(rr * 8 + cc); rr += a; cc += b } return o })
  T_PA[0][sq] = [c - 1, c + 1].filter(cc => inb(r + 1, cc)).map(cc => (r + 1) * 8 + cc)
  T_PA[1][sq] = [c - 1, c + 1].filter(cc => inb(r - 1, cc)).map(cc => (r - 1) * 8 + cc)
}
const MAXD = 64
const FB = new Int8Array(64), MV = Array.from({ length: MAXD }, () => new Int32Array(256)), MS = Array.from({ length: MAXD }, () => new Int32Array(256))
const U_CAP = new Int8Array(MAXD), U_CAST = new Int8Array(MAXD), U_EP = new Int16Array(MAXD), U_HM = new Int16Array(MAXD), U_EV = new Int32Array(MAXD)
let fSide = 0, fCast = 0, fEp = -1, fHm = 0, fEv = 0, fNp = 0, fKing = [0, 0]

function fAttacked(sq, byWhite) {
  const o = byWhite ? 0 : 8
  for (const q of T_PA[byWhite ? 0 : 1][sq]) if (FB[q] === 1 + o) return true
  for (const q of T_KN[sq]) if (FB[q] === 2 + o) return true
  for (const q of T_KG[sq]) if (FB[q] === 6 + o) return true
  for (let d = 0; d < 8; d++) {
    const ray = T_RAY[sq][d], a = d < 4 ? 4 + o : 3 + o
    for (let k = 0; k < ray.length; k++) { const p = FB[ray[k]]; if (p) { if (p === a || p === 5 + o) return true; break } }
  }
  return false
}
// bangkitkan langkah pseudo-sah ke MV[d]/MS[d]; kembalikan jumlahnya. int: dari | ke<<6 | promosi<<12 | flag<<16 (1 ep, 2 rokade K, 4 rokade Q, 8 dua kotak)
let gMv = MV[0], gSc = MS[0], gN = 0
const PRS = [5, 4, 3, 2]
function add(f, t, pr, fl) {
  const cp = FB[t], pt = FB[f] & 7
  gMv[gN] = f | (t << 6) | (pr << 12) | (fl << 16)
  gSc[gN++] = (fl & 1 ? 1000 - 100 : cp ? VT[cp & 7] * 10 - VT[pt] : 0) + (pr ? VT[pr] : 0)
}
function fGen(d, lo = 0, hi = 64) {   // lo..hi = rentang kotak asal (fAnyLegal memakainya per bidak)
  const mv = MV[d], white = fSide === 0, o = white ? 0 : 8
  gMv = mv; gSc = MS[d]; gN = 0
  for (let i = lo; i < hi; i++) {
    const p = FB[i]; if (!p || (p > 7) === white) continue
    const t = p & 7, r = i >> 3, c0 = i & 7
    if (t === 1) {
      const dir = white ? -1 : 1, start = white ? 6 : 1, last = white ? 0 : 7, r1 = r + dir
      if (r1 >= 0 && r1 < 8 && !FB[r1 * 8 + c0]) {
        if (r1 === last) for (let k = 0; k < 4; k++) add(i, r1 * 8 + c0, PRS[k], 0)
        else { add(i, r1 * 8 + c0, 0, 0); const r2 = r + 2 * dir; if (r === start && !FB[r2 * 8 + c0]) add(i, r2 * 8 + c0, 0, 8) }
      }
      for (let dc = -1; dc <= 1; dc += 2) {
        const cc = c0 + dc; if (cc < 0 || cc > 7 || r1 < 0 || r1 > 7) continue
        const q = r1 * 8 + cc, tp = FB[q]
        if (tp && (tp > 7) === white) { if (r1 === last) for (let k = 0; k < 4; k++) add(i, q, PRS[k], 0); else add(i, q, 0, 0) }
        else if (!tp && q === fEp) add(i, q, 0, 1)
      }
    } else if (t === 2 || t === 6) {
      const tg = (t === 2 ? T_KN : T_KG)[i]
      for (let k = 0; k < tg.length; k++) { const q = tg[k], tp = FB[q]; if (!tp || (tp > 7) === white) add(i, q, 0, 0) }
      if (t === 6) {
        const home = white ? 60 : 4
        if (i === home && !fAttacked(home, !white)) {
          const kb = white ? 1 : 4, qb = white ? 2 : 8, rk = 4 + o
          if ((fCast & kb) && !FB[home + 1] && !FB[home + 2] && FB[home + 3] === rk && !fAttacked(home + 1, !white) && !fAttacked(home + 2, !white)) add(i, home + 2, 0, 2)
          if ((fCast & qb) && !FB[home - 1] && !FB[home - 2] && !FB[home - 3] && FB[home - 4] === rk && !fAttacked(home - 1, !white) && !fAttacked(home - 2, !white)) add(i, home - 2, 0, 4)
        }
      }
    } else {
      const d0 = t === 3 ? 4 : 0, d1 = t === 4 ? 4 : 8
      for (let dd = d0; dd < d1; dd++) {
        const ray = T_RAY[i][dd]
        for (let k = 0; k < ray.length; k++) { const q = ray[k], tp = FB[q]; if (!tp) add(i, q, 0, 0); else { if ((tp > 7) === white) add(i, q, 0, 0); break } }
      }
    }
  }
  return gN
}
function fMake(m, d) {
  const f = m & 63, t = (m >> 6) & 63, pr = (m >> 12) & 15, fl = m >> 16, white = fSide === 0, p = FB[f]
  U_CAST[d] = fCast; U_EP[d] = fEp; U_HM[d] = fHm; U_EV[d] = fEv
  let cap = FB[t]
  fEv -= PV[p][f]
  FB[f] = 0
  if (fl & 1) { const cs = t + (white ? 8 : -8); cap = FB[cs]; FB[cs] = 0; fEv -= PV[cap][cs] } else if (cap) fEv -= PV[cap][t]
  const np = pr ? pr + (white ? 0 : 8) : p
  FB[t] = np; fEv += PV[np][t]
  if (fl & 2) { const rk = FB[t + 1]; FB[t + 1] = 0; FB[t - 1] = rk; fEv += PV[rk][t - 1] - PV[rk][t + 1] }
  else if (fl & 4) { const rk = FB[t - 2]; FB[t - 2] = 0; FB[t + 1] = rk; fEv += PV[rk][t + 1] - PV[rk][t - 2] }
  U_CAP[d] = cap
  if (p === 6) { fCast &= ~3; fKing[0] = t } else if (p === 14) { fCast &= ~12; fKing[1] = t }
  if (f === 63 || t === 63) fCast &= ~1
  if (f === 56 || t === 56) fCast &= ~2
  if (f === 7 || t === 7) fCast &= ~4
  if (f === 0 || t === 0) fCast &= ~8
  fEp = fl & 8 ? (f + t) >> 1 : -1
  fHm = ((p & 7) === 1 || cap) ? 0 : fHm + 1
  if (cap) fNp--
  fSide ^= 1
}
function fUnmake(m, d) {
  const f = m & 63, t = (m >> 6) & 63, pr = (m >> 12) & 15, fl = m >> 16
  fSide ^= 1
  const white = fSide === 0, cap = U_CAP[d], p = pr ? (white ? 1 : 9) : FB[t]
  FB[f] = p
  if (fl & 1) { FB[t] = 0; FB[t + (white ? 8 : -8)] = cap } else FB[t] = cap
  if (fl & 2) { FB[t + 1] = FB[t - 1]; FB[t - 1] = 0 } else if (fl & 4) { FB[t - 2] = FB[t + 1]; FB[t + 1] = 0 }
  if (p === 6) fKing[0] = f; else if (p === 14) fKing[1] = f
  fCast = U_CAST[d]; fEp = U_EP[d]; fHm = U_HM[d]; fEv = U_EV[d]
  if (cap) fNp++
}
const fIllegal = () => fAttacked(fKing[(fSide ^ 1)], fSide === 0)   // setelah make: raja pihak yang baru melangkah diserang?
function fInsufficient() {   // sama dengan insufficient(b), hanya dijalankan saat bidak (selain raja) tinggal <= 2
  const rest = []
  for (let i = 0; i < 64; i++) { const p = FB[i]; if (p && (p & 7) !== 6) rest.push(i) }
  if (!rest.length) return true
  if (rest.length === 1) { const q = FB[rest[0]] & 7; return q === 3 || q === 2 }
  if (rest.length === 2 && (FB[rest[0]] & 7) === 3 && (FB[rest[1]] & 7) === 3 && (FB[rest[0]] > 7) !== (FB[rest[1]] > 7))
    return ((rest[0] >> 3) + (rest[0] & 7)) % 2 === ((rest[1] >> 3) + (rest[1] & 7)) % 2
  return false
}
function fAnyLegal(d) {   // ada langkah sah? berhenti begitu ketemu satu (per bidak, tanpa membangkitkan semua langkah)
  const white = fSide === 0, mv = MV[d]
  for (let i = 0; i < 64; i++) {
    const p = FB[i]; if (!p || (p > 7) === white) continue
    const n = fGen(d, i, i + 1)
    for (let k = 0; k < n; k++) { fMake(mv[k], d); const bad = fIllegal(); fUnmake(mv[k], d); if (!bad) return true }
  }
  return false
}
const fMate = ply => (fAttacked(fKing[fSide], fSide === 1) ? -MATE + ply : 0)
function fSearch(depth, alpha, beta, ply) {
  const dr = ply   // indeks buffer / undo = kedalaman dari akar
  if (fHm >= 100 || (fNp <= 2 && fInsufficient())) return fAnyLegal(dr) ? 0 : fMate(ply)
  if (depth <= 0) return fAnyLegal(dr) ? (fSide === 0 ? fEv : -fEv) : fMate(ply)
  const n = fGen(dr), mv = MV[dr], sc = MS[dr]
  for (let i = 1; i < n; i++) { const m = mv[i], s = sc[i]; let j = i - 1; while (j >= 0 && sc[j] < s) { mv[j + 1] = mv[j]; sc[j + 1] = sc[j]; j-- } mv[j + 1] = m; sc[j + 1] = s }   // urut MVV-LVA (stabil)
  let best = -1e9, any = false
  for (let i = 0; i < n; i++) {
    const m = mv[i]; fMake(m, dr)
    if (fIllegal()) { fUnmake(m, dr); continue }
    any = true
    const v = -fSearch(depth - 1, -beta, -alpha, ply + 1)
    fUnmake(m, dr)
    if (v > best) best = v
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return any ? best : fMate(ply)
}
// nilai tiap langkah sah st (ms = legal(st)) pada kedalaman `depth`; format sama dengan rootScoresRef
export function rootScores(st, ms, depth) {
  for (let i = 0; i < 64; i++) FB[i] = CODE[st.b[i]] || 0
  fSide = st.t === 'w' ? 0 : 1; fEp = st.e; fHm = st.h; fEv = 0; fNp = 0; fCast = 0
  for (const ch of st.c) fCast |= { K: 1, Q: 2, k: 4, q: 8 }[ch] || 0
  for (let i = 0; i < 64; i++) { const p = FB[i]; if (!p) continue; fEv += PV[p][i]; if ((p & 7) !== 6) fNp++; else fKing[p > 7 ? 1 : 0] = i }
  return ms.map(m => {
    const pr = m.pr ? 'NBRQ'.indexOf(m.pr) + 2 : 0, fl = (m.ep ? 1 : 0) | (m.cs === 'K' ? 2 : m.cs === 'Q' ? 4 : 0) | (m.dbl ? 8 : 0)
    const mi = m.f | (m.t << 6) | (pr << 12) | (fl << 16)
    fMake(mi, 0)
    const v = -fSearch(depth - 1, -1e9, 1e9, 1)
    fUnmake(mi, 0)
    return { m, v }
  })
}
/* langkah AI (hitam). L = konfigurasi tingkat { depth, rand, near } (CHESS.levels di lib/chess.js; client menerimanya lewat cfg.levels) —
   kedalaman + keacakan supaya tiap permainan beda */
export function aiMove(st, L) {
  const ms = legal(st)
  if (!ms.length) return null
  if (L.rand && Math.random() < L.rand) return ms[Math.floor(Math.random() * ms.length)]
  const scored = rootScores(st, ms, L.depth)
  scored.sort((a, b) => b.v - a.v)
  const top = scored.filter(s => s.v >= scored[0].v - L.near)
  return top[Math.floor(Math.random() * top.length)].m
}

/* ---------- Lawan karakter: kapan berbicara (dipakai client untuk menyaring panggilan /chess/say, dan server) ---------- */
const PN = { p: 'pion', n: 'kuda', b: 'gajah', r: 'benteng', q: 'ratu', k: 'raja' }
const matOf = arr => (arr || []).reduce((a, p) => a + ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }[p.toLowerCase()] || 0), 0)
// diff > 0: pemain (putih) unggul material; < 0: lawan (hitam) unggul
export const matDiff = s => matOf(s.capsW) - matOf(s.capsB)
export const pName = p => PN[String(p || '').toLowerCase()] || 'bidak'

// kejadian penting pada langkah terakhir, dipakai untuk menentukan peluang berbicara dan isi komentar
export function factsOf(s) {
  const h = s.hist || [], n = h.length
  const lastAi = n && n % 2 === 0 ? h[n - 1] : null            // hist genap = langkah terakhir adalah balasan hitam
  const lastUser = n % 2 === 0 ? h[n - 2] : h[n - 1]
  const st = { b: s.b }
  return {
    n, lastUser: lastUser || '', lastAi: lastAi || '',
    userCap: !!lastUser && lastUser.includes('x') ? (s.capsW || []).slice(-1)[0] || '' : '',   // bidak hitam yang kamu... (bidak lawan) ditangkap pemain
    aiCap: !!lastAi && lastAi.includes('x') ? (s.capsB || []).slice(-1)[0] || '' : '',         // bidak putih yang ditangkap lawan
    userInCheck: !s.done && inCheck(st.b, true),
    diff: matDiff(s)
  }
}
export function shouldSay(s, rnd = Math.random) {
  if (s.done) return true                                    // komentar penutup selalu ada
  const f = factsOf(s)
  if (f.n === 0) return rnd() < 0.8                           // sapaan di awal
  let p = 0.11                                                // ocehan santai dibuat jarang: lawan tidak cerewet
  if (f.aiCap) p = Math.max(p, 0.45)
  if (f.userCap) p = Math.max(p, 0.5)
  if (f.userInCheck) p = Math.max(p, 0.5)
  if (Math.abs(f.diff - (s.say?.diff ?? 0)) >= 3) p = Math.max(p, 0.6)  // keunggulan berubah banyak sejak ocehan terakhir
  const gap = (s.ply ?? 0) - (s.say?.ply ?? -99)
  if (gap < 6) p = p >= 0.45 ? p * 0.4 : 0                    // jangan cerewet: minimal 3 giliran antar ocehan (kejadian besar pun dikurangi)
  return rnd() < p
}

/* ---------- Putar ulang daftar langkah [[dari, ke, promo?], ...] dari posisi awal ----------
   Dipakai server untuk memvalidasi permainan yang dimainkan di browser (kedua pihak) dan menyusun ulang keadaan lengkap.
   Balikan null kalau ada langkah tidak sah / permainan sudah selesai tapi masih ada langkah. */
export function replayMoves(mv) {
  if (!Array.isArray(mv) || mv.length > 700) return null
  let st = newState()
  const keys = [posKey(st)], hist = [], capsW = [], capsB = [], out = []
  let lastMove = null, done = false, won = null, reason = null
  for (const x of mv) {
    if (done || !Array.isArray(x)) return null
    const f = Number(x[0]), t = Number(x[1]), pr = String(x[2] || 'Q').toUpperCase()
    if (!Number.isInteger(f) || !Number.isInteger(t) || f < 0 || f > 63 || t < 0 || t > 63 || !'QRBN'.includes(pr)) return null
    const m = legal(st).find(y => y.f === f && y.t === t && (y.pr ? y.pr === pr : !y.pr))
    if (!m) return null
    const white = st.t === 'w', victim = m.ep ? (white ? 'p' : 'P') : st.b[m.t]
    if (victim !== '.') (white ? capsW : capsB).push(victim)
    hist.push(note(st, m)); out.push([f, t, m.pr || ''])
    st = apply(st, m); keys.push(posKey(st)); lastMove = { f, t }
    const end = endOf(st, keys)
    if (end) ({ won, reason } = end, done = true)
  }
  return { st, keys, hist, capsW, capsB, lastMove, done, won, reason, ply: out.length, mv: out }
}

/* langkah dari catatan panjang (hist: Nb1-c3, e2xe4, e7-e8=Q, O-O) — untuk permainan lama yang belum menyimpan daftar langkah */
export function movesFromHist(hist) {
  let st = newState(); const out = []
  for (const h of hist || []) {
    const m = legal(st).find(x => note(st, x) === h)
    if (!m) return null
    out.push([m.f, m.t, m.pr || '']); st = apply(st, m)
  }
  return out
}
