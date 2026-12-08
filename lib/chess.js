import crypto from 'node:crypto'
import { ensureIndexes } from './localdb.js'
import { dayNum } from './bonus.js'
import { loadChars } from './chars.js'
import { reply, normVoice, LANGS } from './sessions.js'
import { finalize } from './finalize.js'
import { track } from './quests.js'
import { bump } from './leaderboard.js'
import { award, mulOf, prizeWith, XP } from './leveling.js'

// Game CATUR melawan AI. Semua aturan (langkah sah, rokade, en passant, promosi, skakmat, seri) dan AI lawan
// dijalankan DI SINI; client (public/games.js) cuma menampilkan papan dan mengirim kotak asal/tujuan.
// Dipasang ke router auth (lib/auth.js) lewat mountChess(), jadi memakai sesi/token, pembatas laju, dan
// koleksi `users`/`game_state` yang sama dengan game lain.
//
// Pemain selalu PUTIH (bawah), AI selalu HITAM. Kotak = indeks 0..63, baris 0 = rank 8 (kiri atas a8),
// baris 7 = rank 1 (a1 = 56, e1 = 60). Papan = array 64 karakter: 'PNBRQK' putih, 'pnbrqk' hitam, '.' kosong.
//
// Endpoint (POST, token Bearer, jawaban JSON):
//   /api/auth/chess         -> { ok, cfg:{levels,drawPct}, daily:{wins,cap}, game|null, coins, gems }
//   /api/auth/chess/start   -> { ok, ... }  permainan baru. body { level: 1|2|3 } (yang belum selesai diganti)
//   /api/auth/chess/move    -> { ok, ... }  body { from, to, promo? }. Langkah pemain divalidasi, lalu AI membalas.
//   /api/auth/chess/resign  -> { ok, ... }  menyerah (kalah, tanpa hadiah)
//   /api/auth/chess/say     -> { ok, say: string|null }  lawan "mengoceh" (lihat bagian Lawan karakter). Dipanggil client setelah tiap langkah
//
// LAWAN KARAKTER: karakter yang di file char/<id>.js punya `chess: true` bisa dipilih jadi lawan (body start { opp: '<id>' }). Langkahnya tetap
// dihitung engine di sini (karakter tidak memilih langkah), tapi sesekali dia berkomentar sesuai kepribadiannya, dan komentarnya dibuat dengan
// memberi model keadaan papan nyata (papan ASCII, langkah terakhir, tangkapan, material, skak, hasil), jadi tidak mengarang. Opsional di file
// karakter: `chessStyle: '...'` = tambahan gaya bicara saat main catur (maks 300 karakter).
//
// Koleksi `game_state` (sama dengan game lain, TTL 24 jam): { _id:'<userId>:chess', b:[64], t, c, e, h, ply,
//   level, opp (id karakter lawan, boleh kosong), say:{t,ply,diff} (ocehan terakhir), sayKey (penjaga: satu kali ocehan per posisi), hist:[...], capsW:[], capsB:[], keys:[...], lastMove, done, won, reason, reward, exp }
// Field tambahan di `users`: chessDay, chessWins (kemenangan berhadiah hari itu, WIB)

// ===== Atur permainan & hadiah di sini =====
export const CHESS = {
  sayTextPct: 1,     // peluang teks ocehan ikut tampil di bubble saat suara menyala. 1 = teks SELALU tampil bersama suaranya (default). Nilai <1 tidak lagi menyembunyikan teks di client, hanya mengubah apa yang disimpan sebagai `say`
  sayMemory: 8,      // jumlah ocehan terakhir yang disimpan di game_state (termasuk yang cuma suara) dan diberikan ke model lagi sebagai konteks
  levels: {
    1: { name: 'Mudah', depth: 1, rand: 0.35, near: 30, prize: 100 },  // rand = peluang langkah acak; near = selisih skor (centipion) yang masih dianggap sama bagus
    2: { name: 'Sedang', depth: 2, rand: 0.08, near: 12, prize: 240 },
    3: { name: 'Sulit', depth: 3, rand: 0, near: 0, prize: 600 }
  },
  drawPct: 0.4,  // seri dapat 40% hadiah level (dibulatkan)
  drawMin: 20,
  minMsPerPly: 450, // permainan lokal yang selesai lebih cepat dari ini x jumlah ply (setengah-langkah) ditolak /chess/finish
  dailyWins: 6   // maksimal kemenangan BERHADIAH per hari (WIB). Setelah itu tetap bisa main tanpa hadiah
}
const TTL_MS = 24 * 3600e3

/* ---------- Dasar papan ---------- */
// Fungsi-fungsi berikut diekspor untuk dipakai fitur catur lain (lib/chessmp.js: multiplayer, review, replay).
// Murni pembacaan keadaan/tidak mengubah perilaku game vs AI di file ini.
import { isW, sqName, newState, kingSq, attacked, inCheck, pseudo, apply, legal, posKey, insufficient, endOf, note, VAL, evaluate, aiMove, factsOf, shouldSay, matDiff, pName, replayMoves, movesFromHist, MATE } from '../public/chesscore.js'
export { isW, sqName, newState, kingSq, attacked, inCheck, pseudo, apply, legal, posKey, insufficient, endOf, note, VAL, evaluate, factsOf, shouldSay, MATE }

export function sayPrompt(s, user, charName, style = '') {
  const f = factsOf(s), L = CHESS.levels[s.level]?.name || ''
  const rows = []
  for (let r = 0; r < 8; r++) rows.push((8 - r) + '  ' + s.b.slice(r * 8, r * 8 + 8).join(' '))
  const recent = (s.hist || []).slice(-6).map((m, i, a) => { const idx = s.hist.length - a.length + i; return `${idx % 2 === 0 ? user : 'kamu'}: ${m}` }).join(' | ')
  const ev = []
  if (f.n === 0) ev.push(`Permainan baru mulai. ${user} jalan duluan (putih).`)
  if (f.userCap) ev.push(`${user} baru menangkap ${pName(f.userCap)}mu.`)
  if (f.aiCap) ev.push(`Kamu baru menangkap ${pName(f.aiCap)} milik ${user}.`)
  if (f.userInCheck) ev.push(`Kamu sedang men-skak raja ${user}.`)
  const d = f.diff
  const mat = d === 0 ? 'Material seimbang.' : d > 0 ? `${user} unggul material ${d} poin.` : `Kamu unggul material ${-d} poin.`
  let end = ''
  if (s.done) {
    const why = { mate: 'skakmat', stale: 'pat', 50: 'aturan 50 langkah', rep: 'posisi berulang', material: 'material tidak cukup', resign: 'menyerah' }[s.reason] || s.reason
    end = s.won === 'b' ? (s.reason === 'resign' ? `PERMAINAN SELESAI: ${user} menyerah, kamu menang.` : `PERMAINAN SELESAI: kamu menang (${why}).`)
      : s.won === 'w' ? `PERMAINAN SELESAI: ${user} menang (${why}), kamu kalah.` : `PERMAINAN SELESAI: seri (${why}).`
  }
  return [
    `[Konteks game, bukan chat biasa: kamu sedang main catur melawan ${user}. Kamu memegang bidak HITAM, ${user} memegang PUTIH. Tingkat permainan: ${L}.`,
    'Papan sekarang (baris atas = rank 8, kolom kiri = a; HURUF BESAR = bidak putih milik ' + user + ', huruf kecil = bidak hitam milikmu, titik = kosong; K/k raja, Q/q ratu, R/r benteng, B/b gajah, N/n kuda, P/p pion):',
    rows.join('\n') + '\n   a b c d e f g h',
    recent ? 'Langkah terakhir (lama ke baru): ' + recent : 'Belum ada langkah.',
    ev.length ? 'Kejadian terbaru: ' + ev.join(' ') : '',
    mat, end,
    prevSays(s),
    `Tugasmu: balas dengan SATU komentar singkat (maksimal 2 kalimat, di bawah 200 karakter) tentang permainan ini, dalam bahasa Indonesia. Tetap sepenuhnya menjadi dirimu: kepribadian, gaya bicara, sapaan, dan sisi khasmu harus terasa di komentarnya (aturan karaktermu tetap berlaku, catur cuma medianya). Lawan mainmu bernama ${user}: kadang-kadang saja panggil dia dengan namanya (kurang lebih satu dari tiga komentar) supaya terasa personal, dan jangan mengulang komentar yang sudah pernah kamu ucapkan. Hanya bicara soal yang benar-benar ada di papan dan daftar langkah di atas; jangan menyebut langkah atau bidak yang tidak ada, jangan membuat analisis panjang, jangan menyebut kamu diberi prompt atau data.${style ? ' Gaya saat main catur: ' + style : ''}]`
  ].filter(Boolean).join('\n')
}
// Ocehan sebelumnya (termasuk yang cuma terdengar sebagai suara) dikirim lagi ke model tiap kali. Sesi model di memori instance serverless tidak bisa
// diandalkan (hilang saat instance berganti), jadi "ingatan" ocehannya disimpan di game_state dan dimasukkan ke prompt.
function prevSays(s) {
  const list = (s.says && s.says.length ? s.says : s.say?.t ? [{ t: s.say.t }] : []).slice(-4)
  if (!list.length) return ''
  return 'Yang sudah kamu ucapkan sebelumnya di game ini (lama ke baru; ' + 'jangan diulang, boleh dirujuk sekilas supaya nyambung): ' + list.map(x => '"' + String(x.t).replace(/\s+/g, ' ').slice(0, 160) + '"').join(' / ')
}
const cleanSay = t => String(t || '').replace(/<[^>]*>/g, '').replace(/\s+\n/g, '\n').trim().slice(0, 300)

/* ---------- Server ---------- */
export function mountChess(router, { wrap, userFromReq, allow, col, ensureWallet, ensureIndexes: ensureIx = ensureIndexes }) { // ensureIx: bisa disuntik (tes e2e tanpa MongoDB asli)
  const doc = r => (r && r.value !== undefined ? r.value : r)
  let idx
  const ready = () => idx ??= ensureIx('game_state', [[{ exp: 1 }, { expireAfterSeconds: 0 }]]).catch(e => { idx = null; throw e })
  const need = async (req, res) => {
    const a = await userFromReq(req)
    if (!a) { res.status(401).json({ error: 'Sesi berakhir, masuk lagi.' }); return null }
    await ready()
    return a.user
  }
  const sid = u => u._id + ':chess'
  // model kadang tidak menulis <vn>. Suara Indonesia: pakai ucapannya sendiri tanpa narasi *...*. Bahasa lain: minta model mengucapkan kalimat yang SAMA dalam bahasa voice itu (id/jp/en/ko/zh).
  async function ensureVn(u, oc, text, lang) {
    const plain = text.replace(/\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim()
    if (!plain) return ''
    if (lang === 'id') return plain.slice(0, 600)
    try {
      const voice = { on: true, lang }
      const out = await Promise.race([
        reply('chess:' + u._id, oc, `[Konteks game catur. Ucapkan PERSIS kalimat berikut sebagai ucapanmu dalam bahasa ${LANGS[lang] || 'Jepang'}, tanpa menambah atau mengubah isinya: "${plain}"]`, { user: String(u.name || '').slice(0, 24), history: [], voice, memory: [], rel: null }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))
      ])
      const fin = finalize(out, oc, voice)
      return fin.vn ? String(fin.vn).slice(0, 600) : ''
    } catch (e) { console.error('[chess] vn gagal:', e.message); return '' }
  }
  // daftar langkah permainan [[dari, ke, promo], ...]: yang tersimpan kalau sinkron, kalau tidak (permainan lama / lewat /chess/move) disusun dari catatan panjang
  const mvOf = s => (Array.isArray(s.mv) && s.mv.length === s.ply ? s.mv : movesFromHist(s.hist)) || []
  // field game_state dari hasil replayMoves (permainan yang dimainkan di browser)
  const adopt = rp => ({ b: rp.st.b, t: rp.st.t, c: rp.st.c, e: rp.st.e, h: rp.st.h, hist: rp.hist, keys: rp.keys, capsW: rp.capsW, capsB: rp.capsB, lastMove: rp.lastMove, mv: rp.mv, ply: rp.ply, exp: new Date(Date.now() + TTL_MS) })
  const winsToday = u => (u.chessDay === dayNum(Date.now()) ? u.chessWins || 0 : 0)
  const stOf = s => ({ b: s.b, t: s.t, c: s.c, e: s.e, h: s.h }) // keadaan papan yang dipakai engine

  // bentuk permainan untuk client. Kotak langkah sah pemain (moves) hanya dikirim saat giliran pemain;
  // client tidak perlu tahu aturan catur, dia cuma menandai kotak tujuan yang dikirim server.
  function gameView(s) {
    if (!s) return null
    const st = stOf(s)
    const yourTurn = !s.done && s.t === 'w'
    const moves = {}
    if (yourTurn) for (const m of legal(st)) (moves[m.f] ??= []).push(m.t)
    return {
      gid: s.gid || '', active: !s.done, level: s.level, turn: s.t, board: s.b.join(''), moves: yourTurn ? moves : null,
      opp: s.opp || '', say: s.say?.t || '', ply: s.ply,
      last: s.lastMove || null, hist: s.hist.slice(-60), capsW: s.capsW || [], capsB: s.capsB || [],
      check: yourTurn && inCheck(st.b, true) ? kingSq(st.b, true) : -1,
      ...(s.done ? { result: { won: s.won, reason: s.reason }, reward: s.reward || 0 } : { mv: mvOf(s) })
    }
  }
  async function view(u, s) {
    const w = await ensureWallet(u)
    return { ok: true, cfg: { levels: Object.fromEntries(Object.entries(CHESS.levels).map(([k, v]) => [k, { name: v.name, prize: v.prize, depth: v.depth, rand: v.rand, near: v.near }])), drawPct: CHESS.drawPct }, mul: await mulOf(col, u), daily: { wins: winsToday(u), cap: CHESS.dailyWins }, game: gameView(s), coins: w.coins, gems: w.gems }
  }

  // hadiah sekali di akhir permainan (menang = penuh, seri = persen; keduanya dikali pengali level akun, lib/leveling.js). Balikan: { cu, reward, capped }
  async function grant(u, states, ns) {
    const L = CHESS.levels[ns.level] || CHESS.levels[2]
    const prize = prizeWith(ns.won === 'w' ? L.prize : Math.max(CHESS.drawMin, Math.round(L.prize * CHESS.drawPct)), await mulOf(col, u))
    const users = await col('users'), today = dayNum(Date.now())
    await ensureWallet(u)
    await users.updateOne({ _id: u._id, chessDay: { $ne: today } }, { $set: { chessDay: today, chessWins: 0 } })
    const nu = doc(await users.findOneAndUpdate({ _id: u._id, chessDay: today, chessWins: { $lt: CHESS.dailyWins } }, { $inc: { coins: prize, chessWins: 1 } }, { returnDocument: 'after' }))
    if (nu) { await states.updateOne({ _id: sid(u) }, { $set: { reward: prize } }); return { cu: nu, reward: prize, capped: false } }
    return { cu: await users.findOne({ _id: u._id }) || u, reward: 0, capped: true }
  }

  // sesudah permainan selesai: statistik peringkat, hadiah (menang/seri), misi harian + piala + XP level akun. Dipanggil sekali per permainan.
  async function settle(u, states, ns, done, won) {
    if (done) await bump(col, u._id, { chessPlayed: 1, ...(won === 'w' ? { chessWon: 1 } : {}) }) // peringkat: permainan selesai / menang
    let reward = 0, capped = false, cu = u
    if (done && (won === 'w' || won === 'd')) {
      const g = await grant(u, states, ns)
      ;({ cu, reward, capped } = g) // titik koma wajib: tanpa ini baris atas terbaca sebagai pemanggilan fungsi (ASI)
      ns.reward = g.reward
    }
    // misi harian + piala + XP level akun: menang (bukan seri) tercatat walau hadiahnya mentok batas harian
    const nq = done && won === 'w' ? [...await track(col, cu, 'win'), ...(await award(col, cu, 'win', XP.win)).notes] : []
    return { cu, reward, capped, nq }
  }

  router.post('/api/auth/chess', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('ch:' + u._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    res.json(await view(u, await (await col('game_state')).findOne({ _id: sid(u) })))
  }))

  router.post('/api/auth/chess/start', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chs:' + u._id, 20, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const level = Number(req.body?.level)
    if (!CHESS.levels[level]) return res.status(400).json({ error: 'Pilih tingkat kesulitan 1-3.' })
    let opp = ''
    if (req.body?.opp) { // lawan karakter: hanya karakter yang punya `chess: true`
      const oc = (await loadChars()).find(c => c.id === String(req.body.opp))
      if (!oc || oc.chess !== true) return res.status(400).json({ error: 'Karakter itu belum bisa jadi lawan catur.' })
      opp = oc.id
    }
    const st = newState()
    const s = { _id: sid(u), gid: crypto.randomBytes(6).toString('hex'), t0: Date.now(), mv: [], userId: u._id, opp, b: st.b, t: st.t, c: st.c, e: st.e, h: st.h, ply: 0, level, hist: [], capsW: [], capsB: [], keys: [posKey(st)], lastMove: null, done: false, won: null, reason: null, reward: 0, exp: new Date(Date.now() + TTL_MS) }
    await (await col('game_state')).replaceOne({ _id: s._id }, s, { upsert: true })
    res.json(await view(u, s))
  }))

  router.post('/api/auth/chess/move', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chm:' + u._id, 90, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const f = Number(req.body?.from), t = Number(req.body?.to), pr = String(req.body?.promo || 'Q').toUpperCase()
    if (![f, t].every(Number.isInteger) || (f < 0 || f > 63 || t < 0 || t > 63) || !'QRBN'.includes(pr))
      return res.status(400).json({ error: 'Langkah tidak dikenal.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!s) return res.status(409).json({ error: 'Mulai permainan baru dulu.' })
    if (s.done) return res.status(409).json({ error: 'Permainan sudah selesai.' })
    if (s.t !== 'w') return res.status(409).json({ error: 'Bukan giliranmu.' })
    const st = stOf(s)
    const m = legal(st).find(x => x.f === f && x.t === t && (x.pr ? x.pr === pr : !x.pr))
    if (!m) return res.status(400).json({ error: 'Langkah itu tidak boleh.' })

    // 1) langkah pemain (putih)
    let st2 = apply(st, m), hist = [...s.hist, note(st, m)], keys = [...s.keys, posKey(st2)]
    let capsW = [...s.capsW], capsB = [...s.capsB]
    const victimP = m.ep ? 'p' : st.b[m.t]
    if (victimP !== '.') capsW.push(victimP)
    let lastMove = { f: m.f, t: m.t }, done = false, won = null, reason = null
    let end = endOf(st2, keys)
    if (end) ({ won, reason } = end, done = true)

    // 2) balasan AI (hitam), kalau permainan belum selesai
    let aiNote = ''
    if (!done) {
      const am = aiMove(st2, CHESS.levels[s.level] || CHESS.levels[2])
      if (am) {
        const victimA = am.ep ? 'P' : st2.b[am.t]
        if (victimA !== '.') capsB.push(victimA)
        aiNote = note(st2, am)
        st2 = apply(st2, am)
        hist.push(aiNote); keys.push(posKey(st2))
        lastMove = { f: am.f, t: am.t }
        end = endOf(st2, keys)
        if (end) ({ won, reason } = end, done = true)
      }
    }

    // tulis atomik: hanya kalau giliran/ply masih sama (dua permintaan bersamaan tidak bisa dobel). exp ikut diperbarui: permainan hangus 24 jam setelah langkah TERAKHIR
    const ns = doc(await states.findOneAndUpdate(
      { _id: sid(u), done: false, ply: s.ply },
      { $set: { b: st2.b, t: st2.t, c: st2.c, e: st2.e, h: st2.h, hist, keys, capsW, capsB, lastMove, done, won, reason, exp: new Date(Date.now() + TTL_MS) }, $inc: { ply: 2 } },
      { returnDocument: 'after' }
    ))
    if (!ns) return res.status(409).json({ error: 'Permainan berubah, coba lagi.' })

    const fin = await settle(u, states, ns, done, won)
    res.json({ ...(await view(fin.cu, ns)), ...(aiNote ? { aiNote } : {}), reward: fin.reward, capped: fin.capped, ...(fin.nq.length ? { nq: fin.nq } : {}) })
  }))

  /* ===== Permainan solo DIJALANKAN DI BROWSER =====
     Langkah pemain + balasan AI dihitung lokal (public/games.js + public/chesscore.js; AI di Web Worker), jadi tidak ada request per langkah.
     Server hanya dipakai: /chess/start (kuota + membuat permainan), /chess/save (simpan berkala, supaya bisa dilanjutkan di perangkat lain),
     /chess/finish (hasil akhir -> hadiah). Server TIDAK percaya hasil dari client: seluruh daftar langkah diputar ulang dari posisi awal
     dengan aturan yang sama (replayMoves), tiap langkah harus sah, hasilnya (skakmat/seri) dihitung ulang di sini, dan permainan harus
     cukup lama (CHESS.minMsPerPly). Yang TIDAK bisa dicek server: apakah balasan "AI" memang pilihan AI (AI-nya jalan di browser). */
  const sameGame = (s, req) => s && !s.done && String(req.body?.gid || '') === String(s.gid || '')

  router.post('/api/auth/chess/save', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chsv:' + u._id, 30, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!sameGame(s, req)) return res.status(409).json({ error: 'Permainan sudah berganti.' })
    const rp = replayMoves(req.body?.moves)
    if (!rp) return res.status(400).json({ error: 'Daftar langkah tidak sah.' })
    if (rp.done) return res.status(409).json({ error: 'Permainan sudah selesai, kirim lewat /chess/finish.' })
    if (rp.ply > (s.ply || 0)) await states.updateOne({ _id: s._id, gid: s.gid, done: false, ply: { $lt: rp.ply } }, { $set: adopt(rp) }) // tidak pernah mundur
    res.json({ ok: true, ply: Math.max(rp.ply, s.ply || 0) })
  }))

  router.post('/api/auth/chess/finish', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chfn:' + u._id, 20, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!s || String(req.body?.gid || '') !== String(s.gid || '')) return res.status(409).json({ error: 'Permainan sudah berganti.' })
    if (s.done) return res.json(await view(u, s)) // kiriman ganda (jaringan putus-sambung): hadiah tidak dobel
    const rp = replayMoves(req.body?.moves)
    if (!rp) return res.status(400).json({ error: 'Daftar langkah tidak sah.' })
    if (!rp.done) return res.status(400).json({ error: 'Permainan itu belum selesai.' })
    if (Date.now() - (s.t0 || 0) < CHESS.minMsPerPly * rp.ply) return res.status(400).json({ error: 'Permainan terlalu singkat untuk dihitung.' })
    const ns = doc(await states.findOneAndUpdate(
      { _id: s._id, gid: s.gid, done: false },
      { $set: { ...adopt(rp), done: true, won: rp.won, reason: rp.reason } },
      { returnDocument: 'after' }
    ))
    if (!ns) return res.json(await view(u, await states.findOne({ _id: sid(u) }))) // keduluan permintaan lain
    const fin = await settle(u, states, ns, true, rp.won)
    res.json({ ...(await view(fin.cu, ns)), reward: fin.reward, capped: fin.capped, ...(fin.nq.length ? { nq: fin.nq } : {}) })
  }))

  // Lawan "mengoceh". Client memanggil ini BEGITU langkahnya diterima (paralel dengan jeda "mikir" di client), jadi komentarnya
  // biasanya sudah siap begitu bidak AI meluncur. Aman dipanggil tiap langkah: kebanyakan panggilan selesai cepat tanpa memanggil
  // model (peluang & jeda di shouldSay — lawan tidak cerewet, minimal 3 giliran antar ocehan).
  router.post('/api/auth/chess/say', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chsay:' + u._id, 40, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const states = await col('game_state'), s0 = await states.findOne({ _id: sid(u) })
    if (!s0 || !s0.opp) return res.json({ ok: true, say: null })
    // permainan dijalankan di browser: client mengirim daftar langkah terkini (diputar ulang & divalidasi), jadi komentar memakai posisi yang BENAR
    // walaupun game_state belum disimpan. `g: 1` = client sudah menyaring peluang bicara (shouldSay jalan di browser), server tidak mengundi lagi.
    const rp = !s0.done && String(req.body?.gid || '') === String(s0.gid || '') && Array.isArray(req.body?.moves) ? replayMoves(req.body.moves) : null
    const sv0 = rp && rp.ply >= (s0.ply || 0) ? { ...s0, ...adopt(rp), ...(rp.done ? { done: true, won: rp.won, reason: rp.reason } : {}) } : s0
    const key = sv0.ply + (sv0.done ? ':end' : '')
    // penjaga atomik: satu kali percobaan per posisi (dua permintaan bersamaan atau muat ulang tidak memanggil model dua kali)
    const g0 = doc(await states.findOneAndUpdate({ _id: s0._id, sayKey: { $ne: key } }, { $set: { sayKey: key } }, { returnDocument: 'after' }))
    const s = g0 && (sv0 === s0 ? g0 : { ...g0, ...sv0, sayKey: key, says: g0.says, say: g0.say })
    if (!s || (req.body?.g !== 1 && !shouldSay(s))) return res.json({ ok: true, say: null })
    const oc = (await loadChars()).find(c => c.id === s.opp && c.chess === true)
    if (!oc) return res.json({ ok: true, say: null })
    let text = '', vn = '', show = true
    // suara ikut pengaturan bawaan chat: client mengirim { on, lang } sama seperti /api/chat (id/jp/en/ko/zh). Kalau mati, tidak ada <jp>/<vn> yang diminta.
    const vq = req.body?.voice, voice = vq?.on ? normVoice(vq) : { on: false }
    try {
      const style = String(oc.chessStyle || '').slice(0, 300)
      const out = await Promise.race([
        reply('chess:' + u._id, oc, sayPrompt(s, String(u.name || 'kamu').slice(0, 24), oc.name, style), { user: String(u.name || '').slice(0, 24), history: [], voice, memory: [], rel: null }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000))
      ])
      let fin; try { fin = finalize(out, oc, voice) } catch { fin = { id: out?.id } } // perapihan yang sama dengan chat biasa (tag ekspresi, bacaan nama, tawa)
      text = cleanSay(fin.id)
      if (voice.on && text) vn = fin.vn ? String(fin.vn).slice(0, 600) : await ensureVn(u, oc, text, voice.lang) // suara harus selalu ada kalau voice menyala
    } catch (e) { console.error('[chess] ocehan gagal:', e.message) }
    if (!text) return res.json({ ok: true, say: null })
    show = !vn || Math.random() < CHESS.sayTextPct // teks selalu tampil bersama suaranya (sayTextPct = 1)
    // hanya ditulis kalau permainan belum maju: kalau pemain sudah melangkah lagi (main cepat), komentar posisi lama tidak
    // boleh menimpa ocehan yang lebih baru, dan memang tidak akan ditampilkan client (tok-nya sudah basi)
    // SEMUA ocehan masuk ke `says` (konteks untuk ocehan berikutnya), walaupun teksnya tidak ditampilkan. `say` (yang tampil lagi setelah muat ulang) hanya diisi kalau teksnya tampil.
    await states.updateOne({ _id: s._id, ...(sv0 === s0 ? { ply: s.ply } : {}) }, { $set: { ...(show ? { say: { t: text, ply: s.ply, diff: matDiff(s) } } : { sayAt: { ply: s.ply, diff: matDiff(s) } }) }, $push: { says: { $each: [{ t: text, ply: s.ply, v: !!vn }], $slice: -CHESS.sayMemory } } })
    res.json({ ok: true, say: text, show, ...(vn && { vn }) })
  }))

  // Analisis pasca-permainan vs AI (UI sama dengan Catur Multiplayer). Memakai mesin review lib/chessmp.js
  // (import dinamis: chessmp.js sendiri mengimpor chess.js). Hasil disimpan di game_state.review; game_state
  // diganti saat main baru, jadi review harus diminta sebelum itu. Body: {} -> { ok, review, replay:{initial,positions} }
  router.post('/api/auth/chess/review', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chrv:' + u._id, 3, 60))) return res.status(429).json({ error: 'Analisis terlalu sering diminta, tunggu sebentar.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!s) return res.status(404).json({ error: 'Belum ada permainan.' })
    if (!s.done) return res.status(409).json({ error: 'Analisis hanya untuk permainan yang sudah selesai.' })
    if (!s.hist || s.hist.length < 2) return res.status(409).json({ error: 'Terlalu sedikit langkah untuk dianalisis.' })
    const X = await import('./chessmp.js')
    // susun ulang langkah dari catatan panjang (hist): cocokkan dengan langkah sah di tiap posisi
    let st = newState(); const moves = [], positions = [], initial = { board: st.b.join('') }
    for (let i = 0; i < s.hist.length; i++) {
      const m = legal(st).find(x => note(st, x) === s.hist[i])
      if (!m) break
      const san = X.sanOf(st, m), uci = X.uciOf(m)
      const st2 = apply(st, m)
      moves.push({ from: m.f, to: m.t, ...(m.pr ? { promo: m.pr } : {}), san, uci })
      positions.push({ ply: i + 1, color: i % 2 === 0 ? 'w' : 'b', san, uci, from: m.f, to: m.t, board: st2.b.join(''), lastMove: { f: m.f, t: m.t },
        ...(inCheck(st2.b, st2.t === 'w') ? { check: kingSq(st2.b, st2.t === 'w') } : {}) })
      st = st2
    }
    let review = s.review
    if (!review) {
      review = await X.buildReview({ moves })
      await states.updateOne({ _id: s._id, review: { $exists: false } }, { $set: { review } })
    }
    res.json({ ok: true, review, replay: { initial, positions } })
  }))

  router.post('/api/auth/chess/resign', wrap(async (req, res) => {
    const u = await need(req, res); if (!u) return
    if (!(await allow('chr:' + u._id, 20, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const states = await col('game_state'), s = await states.findOne({ _id: sid(u) })
    if (!s) return res.status(409).json({ error: 'Belum ada permainan.' })
    if (s.done) return res.json(await view(u, s))
    // permainan lokal: posisi terakhir dikirim client (divalidasi ulang); tanpa ini analisis pasca-game memakai papan lama
    const rp = String(req.body?.gid || '') === String(s.gid || '') && Array.isArray(req.body?.moves) ? replayMoves(req.body.moves) : null
    const keep = rp && !rp.done && rp.ply >= (s.ply || 0) ? adopt(rp) : {}
    const ns = doc(await states.findOneAndUpdate({ _id: sid(u), done: false }, { $set: { ...keep, done: true, won: 'b', reason: 'resign' } }, { returnDocument: 'after' }))
    if (ns) await bump(col, u._id, { chessPlayed: 1 }) // peringkat: menyerah = permainan selesai (kalah)
    res.json(await view(u, ns || s))
  }))
}
