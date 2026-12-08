import crypto from 'node:crypto'
import { ensureIndexes } from './localdb.js'
import { dayNum } from './bonus.js'
import { track } from './quests.js'
import { bump } from './leaderboard.js'
import { award, mulOf, prizeWith, XP } from './leveling.js'

// Minigame Block Blast. Papan, isi tray (3 balok acak), skor, dan hadiah diputuskan di sini; client (public/blockblast.js)
// hanya menampilkan dan mengirim "balok ke-i ditaruh di kotak (r,c)". Dipasang ke router auth (lib/auth.js) lewat mountBlockBlast(),
// jadi memakai sesi/token, pembatas laju, dan koleksi `users` yang sama dengan game lain.
//
// Aturan: papan 8x8. Tray berisi 3 balok. Taruh balok di kotak kosong (tidak boleh diputar). Baris / kolom yang penuh
// otomatis terhapus. Kalau ketiga balok sudah terpakai, tray diisi 3 balok baru. Selesai kalau tidak ada balok di tray yang muat.
//
// Skor: jumlah kotak balok yang ditaruh + bonus hapus garis (10 x garis x garis) + bonus beruntun (10 x beruntun, naik tiap
// penempatan berturut-turut yang menghapus garis) + 150 kalau papan jadi kosong total.
//
// Isi tray dibuat adil: server berusaha mencari 3 balok yang SEMUANYA bisa ditaruh (urutan bebas). Kalau papan terlalu penuh
// dan tidak ada, minimal satu yang muat dipilih.
//
// Hadiah: tiap skor target (500, 1.200, ...) yang BARU pertama kali tercapai dalam satu permainan memberi coin sekali.
//   Total coin dari Block Blast dibatasi per hari (WIB) supaya tidak bisa di-farm lewat skrip.
//
// Endpoint (POST, token Bearer, jawaban JSON):
//   /api/auth/bb        -> { ok, cfg, daily:{coins,cap}, best, game|null, coins, gems }   keadaan terakhir (pulihkan layar)
//   /api/auth/bb/start  -> { ok, ... }  permainan baru (yang belum selesai dibuang)
//   /api/auth/bb/move   -> { ok, moved, gain:[{score,coin}], capped, ... }   body { i: 0|1|2, r: 0-7, c: 0-7 } (r,c = pojok kiri-atas balok)
//
// Koleksi `game_state`  { _id: "<userId>:bb", userId, b:[64 angka 0=kosong 1-7=warna], tray:[id|null x3], score, moves, streak, lines, over, won, claimed:[skor...], earned, exp }  (TTL 24 jam)
// Field tambahan di `users`  bbDay, bbCoins (coin dari Block Blast di hari itu), bbBest (skor terbaik)
// Penghitung leaderboard (lb_stats)  bbPlayed, bbWon, bbLines

// ===== Atur permainan & hadiah di sini =====
export const BB = {
  size: 8,
  rewards: { 500: 5, 1200: 12, 2500: 30, 5000: 70, 10000: 150 }, // coin sekali per skor target per permainan
  winScore: 1200,                                                  // skor ini dihitung "menang" (misi + XP + peringkat), sekali per permainan
  dailyCoins: 300                                                  // batas total coin dari Block Blast per hari (WIB). Lewat itu tetap bisa main, tanpa coin
}
const N = BB.size, CELLS = N * N, TTL_MS = 24 * 3600e3

// ---------- daftar balok ----------
// Tiap balok: { k: nomor warna 1-7, w: bobot kemunculan, c: [[r,c], ...] } dengan pojok kiri-atas di (0,0). Tidak ada rotasi saat bermain,
// jadi semua rotasi didaftarkan sebagai balok sendiri.
const norm = cells => {
  const mr = Math.min(...cells.map(x => x[0])), mc = Math.min(...cells.map(x => x[1]))
  return cells.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
}
const rot = cells => norm(cells.map(([r, c]) => [c, -r]))
const rect = (h, w) => { const a = []; for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) a.push([r, c]); return a }
const rots = (cells, n = 4) => { const seen = new Set(), out = []; let x = norm(cells); for (let i = 0; i < n; i++) { const key = JSON.stringify(x); if (!seen.has(key)) { seen.add(key); out.push(x) } x = rot(x) } return out }
const FAMILIES = [ // [warna, bobot, bentuk dasar, jumlah rotasi]
  [1, 2, [[0, 0]], 1],                                                // titik
  [2, 3, rect(1, 2), 2], [2, 3, rect(1, 3), 2], [2, 2, rect(1, 4), 2], [2, 1, rect(1, 5), 2], // garis
  [3, 4, rect(2, 2), 1], [3, 2, rect(3, 3), 1], [3, 3, rect(2, 3), 2], // kotak & persegi panjang
  [4, 4, [[0, 0], [1, 0], [1, 1]], 4], [4, 3, [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], 4], // siku kecil & siku besar
  [5, 4, [[0, 0], [1, 0], [2, 0], [2, 1]], 4], [5, 4, [[0, 1], [1, 1], [2, 1], [2, 0]], 4], // L dan J
  [6, 3, [[0, 0], [0, 1], [0, 2], [1, 1]], 4],                         // T
  [7, 3, [[0, 1], [0, 2], [1, 0], [1, 1]], 2], [7, 3, [[0, 0], [0, 1], [1, 1], [1, 2]], 2] // S dan Z
]
export const PIECES = []
for (const [k, w, base, n] of FAMILIES) for (const c of rots(base, n)) PIECES.push({ k, w: w / (n === 1 ? 1 : n === 2 ? 2 : 4) * 2, c })
const TOTAL_W = PIECES.reduce((a, p) => a + p.w, 0)
const dimsOf = p => ({ h: Math.max(...p.c.map(x => x[0])) + 1, w: Math.max(...p.c.map(x => x[1])) + 1 })
const DIMS = PIECES.map(dimsOf)

// ---------- logika papan (murni, dipakai juga oleh tes) ----------
export const canPlace = (b, pid, r, c) => {
  const p = PIECES[pid]; if (!p) return false
  const d = DIMS[pid]
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r + d.h > N || c + d.w > N) return false
  return p.c.every(([pr, pc]) => !b[(r + pr) * N + c + pc])
}
export const fits = (b, pid) => {
  const d = DIMS[pid]
  for (let r = 0; r + d.h <= N; r++) for (let c = 0; c + d.w <= N; c++) if (canPlace(b, pid, r, c)) return true
  return false
}
// taruh balok, hapus baris/kolom penuh. Mengembalikan { b, lines, cleared:[indeks sel] }
export function place(b, pid, r, c) {
  const nb = b.slice(), p = PIECES[pid]
  p.c.forEach(([pr, pc]) => { nb[(r + pr) * N + c + pc] = p.k })
  const rows = [], cols = []
  for (let i = 0; i < N; i++) {
    let rf = true, cf = true
    for (let j = 0; j < N; j++) { if (!nb[i * N + j]) rf = false; if (!nb[j * N + i]) cf = false }
    if (rf) rows.push(i)
    if (cf) cols.push(i)
  }
  const cleared = new Set()
  rows.forEach(i => { for (let j = 0; j < N; j++) cleared.add(i * N + j) })
  cols.forEach(i => { for (let j = 0; j < N; j++) cleared.add(j * N + i) })
  cleared.forEach(i => { nb[i] = 0 })
  return { b: nb, lines: rows.length + cols.length, cleared: [...cleared] }
}
// skor satu penempatan. streak = beruntun SEBELUM penempatan ini. Mengembalikan { gain, streak }
export function scoreOf(cells, lines, streak, empty) {
  if (!lines) return { gain: cells, streak: 0 }
  const s = streak + 1
  return { gain: cells + 10 * lines * lines + 10 * s + (empty ? 150 : 0), streak: s }
}
// apakah ketiga balok bisa ditaruh semuanya (urutan bebas). Dibatasi jumlah langkah supaya tidak berat.
function solvable(b, ids) {
  let budget = 6000
  const go = (bd, left) => {
    if (!left.length) return true
    for (let a = 0; a < left.length; a++) {
      const pid = left[a], d = DIMS[pid], rest = left.filter((_, j) => j !== a)
      for (let r = 0; r + d.h <= N; r++) for (let c = 0; c + d.w <= N; c++) {
        if (--budget < 0) return false
        if (canPlace(bd, pid, r, c) && go(place(bd, pid, r, c).b, rest)) return true
      }
    }
    return false
  }
  return go(b, ids)
}
function pick() {
  let x = crypto.randomInt(1e6) / 1e6 * TOTAL_W
  for (let i = 0; i < PIECES.length; i++) { x -= PIECES[i].w; if (x <= 0) return i }
  return PIECES.length - 1
}
export function newTray(b) {
  let fallback = null
  for (let t = 0; t < 14; t++) {
    const ids = [pick(), pick(), pick()]
    if (solvable(b, ids)) return ids
    if (!fallback && ids.some(id => fits(b, id))) fallback = ids
  }
  if (fallback) return fallback
  for (let t = 0; t < 60; t++) { const ids = [pick(), pick(), pick()]; if (ids.some(id => fits(b, id))) return ids } // papan hampir penuh: cari yang masih muat
  return [pick(), pick(), pick()]
}
export const isOver = (b, tray) => !tray.some(id => id != null && fits(b, id))

export function mountBlockBlast(router, { wrap, userFromReq, allow, col, ensureWallet, ensureIndexes: ensureIdx = ensureIndexes }) { // ensureIdx bisa disuntik (tes tanpa MongoDB)
  const doc = r => (r && r.value !== undefined ? r.value : r) // findOneAndUpdate: driver baru mengembalikan dokumen, driver lama { value }
  let idx
  const ready = () => idx ??= ensureIdx('game_state', [[{ exp: 1 }, { expireAfterSeconds: 0 }]]).catch(e => { idx = null; throw e })
  const need = async (req, res) => {
    const a = await userFromReq(req)
    if (!a) { res.status(401).json({ error: 'Sesi berakhir, masuk lagi.' }); return null }
    await ready()
    return a.user
  }
  const sid = u => u._id + ':bb'
  const coinsToday = u => (u.bbDay === dayNum(Date.now()) ? u.bbCoins || 0 : 0)
  const CFG = { size: N, rewards: BB.rewards, winScore: BB.winScore, pieces: PIECES.map(p => ({ k: p.k, c: p.c })) }

  const gameView = s => s ? { active: !s.over, over: !!s.over, b: s.b, tray: s.tray, score: s.score || 0, moves: s.moves || 0, streak: s.streak || 0, lines: s.lines || 0, earned: s.earned || 0 } : null
  async function view(u, s) {
    const w = await ensureWallet(u)
    return {
      ok: true,
      cfg: CFG,
      mul: await mulOf(col, u),
      daily: { coins: coinsToday(u), cap: BB.dailyCoins },
      best: u.bbBest || 0,
      game: gameView(s), coins: w.coins, gems: w.gems
    }
  }

  router.post('/api/auth/bb', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('bb:' + u._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    res.json(await view(u, await (await col('game_state')).findOne({ _id: sid(u) })))
  }))

  router.post('/api/auth/bb/start', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('bbs:' + u._id, 20, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const b = new Array(CELLS).fill(0)
    const s = { _id: sid(u), userId: u._id, b, tray: newTray(b), score: 0, moves: 0, streak: 0, lines: 0, over: false, won: false, claimed: [], earned: 0, exp: new Date(Date.now() + TTL_MS) }
    await (await col('game_state')).replaceOne({ _id: s._id }, s, { upsert: true })
    res.json(await view(u, s))
  }))

  router.post('/api/auth/bb/move', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('bbm:' + u._id, 300, 60))) return res.status(429).json({ error: 'Terlalu cepat, tunggu sebentar.' })
    const i = Number(req.body?.i), r = Number(req.body?.r), c = Number(req.body?.c)
    if (![0, 1, 2].includes(i) || !Number.isInteger(r) || !Number.isInteger(c)) return res.status(400).json({ error: 'Gerakan tidak valid.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!s || s.over) return res.status(409).json({ error: 'Mulai permainan baru dulu.' })
    const pid = s.tray[i]
    if (pid == null || !canPlace(s.b, pid, r, c)) return res.json({ ...(await view(u, s)), moved: false, gain: [], capped: false }) // tidak bisa ditaruh di situ: tidak ada yang berubah

    const m = place(s.b, pid, r, c), cells = PIECES[pid].c.length
    const sc = scoreOf(cells, m.lines, s.streak || 0, m.b.every(v => !v))
    const score = (s.score || 0) + sc.gain
    let tray = s.tray.slice(); tray[i] = null
    if (tray.every(x => x == null)) tray = newTray(m.b)
    const over = isOver(m.b, tray)
    const won = !!s.won || score >= BB.winScore
    const fresh = Object.keys(BB.rewards).map(Number).filter(t => score >= t && !(s.claimed || []).includes(t))
    // penjaga atomik: hanya satu penempatan yang lolos untuk tiap nomor langkah, jadi dua permintaan bersamaan tidak bisa mengklaim ganda
    const ns = doc(await states.findOneAndUpdate(
      { _id: s._id, over: false, moves: s.moves || 0 },
      { $set: { b: m.b, tray, score, streak: sc.streak, over, won }, $inc: { moves: 1, lines: m.lines }, $addToSet: { claimed: { $each: fresh } } },
      { returnDocument: 'after' }
    ))
    if (!ns) return res.status(409).json({ error: 'Permainan berubah, coba lagi.' })

    const users = await col('users'), today = dayNum(Date.now())
    let cu = u, gain = [], capped = false
    if (fresh.length) {
      const mul = await mulOf(col, u) // pengali hadiah level akun (lib/leveling.js)
      await ensureWallet(u)
      await users.updateOne({ _id: u._id, bbDay: { $ne: today } }, { $set: { bbDay: today, bbCoins: 0 } }) // hari baru: reset hitungan
      let left = BB.dailyCoins
      const now = doc(await users.findOne({ _id: u._id })); if (now && now.bbDay === today) left = Math.max(0, BB.dailyCoins - (now.bbCoins || 0))
      for (const t of fresh) {
        const prize = Math.min(prizeWith(BB.rewards[t], mul), left)
        if (prize <= 0) { capped = true; continue }
        // batas harian dijaga atomik di filter: dua skor target bersamaan / dua perangkat tidak bisa melewati batas
        const nu = doc(await users.findOneAndUpdate(
          { _id: u._id, bbDay: today, bbCoins: { $lte: BB.dailyCoins - prize } },
          { $inc: { coins: prize, bbCoins: prize } }, { returnDocument: 'after' }
        ))
        if (nu) { cu = nu; left -= prize; gain.push({ score: t, coin: prize }); ns.earned = (ns.earned || 0) + prize } else capped = true
      }
      if (gain.length) await states.updateOne({ _id: s._id }, { $set: { earned: ns.earned } })
    }

    // skor terbaik (hanya naik)
    if (score > (cu.bbBest || 0)) { await users.updateOne({ _id: u._id }, { $set: { bbBest: score } }); cu = { ...cu, bbBest: score } }

    // peringkat + misi + XP level akun: permainan selesai tercatat sekali; garis terhapus dihitung per langkah; "menang" (skor winScore) sekali per permainan
    const inc = {}
    if (over) inc.bbPlayed = 1
    if (m.lines) inc.bbLines = m.lines
    const justWon = won && !s.won
    if (justWon) inc.bbWon = 1
    if (Object.keys(inc).length) await bump(col, u._id, inc)
    const nq = justWon ? [...await track(col, cu, 'win'), ...(await award(col, cu, 'win', XP.win)).notes] : []

    res.json({ ...(await view(cu, ns)), moved: true, cleared: m.cleared, lines: m.lines, got: sc.gain, streak: sc.streak, gain, capped, ...(nq.length ? { nq } : {}) })
  }))
}
