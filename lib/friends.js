import crypto from 'node:crypto'
import { push as notify } from './notify.js'
import { avatarOf } from './profile.js'   // URL foto profil yang benar (avatarUrl R2 ATAU /media/pfp/<id>.jpg?v=)

// ===== Teman: presence per-user + undangan (invitation) + undangan lewat link (WhatsApp-ready) =====
// Dipasang lib/auth.js: mountFriends(router, { wrap, userFromReq, allow, col, ensureIndexes }).
//
// ARSITEKTUR — mengikuti pola yang sudah ada di project ini (TIDAK menambah WebSocket server):
//   - "WebSocket events" digantai long-poll POST /api/auth/fr/sync (pola sama dengan /api/auth/mp/sync
//     catur multiplayer): client menahan permintaan sampai ada kejadian (undangan baru/status berubah/
//     presence berubah) atau timeout. Kliyan beri flag `lp:1` di respons supaya client tahu harus
//     langsung sync lagi. Ini identik secara semantik dengan event WS, tanpa memporakporandarkan
//     arsitektur (dev.js = satu proses Node tanpa WS upgrade; Vercel serverless tidak bisa WS).
//   - Presence per pengguna (bukan per clientId): heartbeat POST /api/auth/fr/beat digabung ke
//     /api/auth/fr/sync (satu permintaan = heartbeat + antrean kejadian, hemat request). Window
//     45 dtk sama dengan catur multiplayer. Online = per USER, satu user multi-tab tetap satu.
//
// KOLEKSI (localdb):
//   friends { _id, a, b, at, st }  a = pengirim undangan, b = penerima. st: 'pending' | 'accepted' | 'declined' | 'expired'
//          pending lewat 7 hari -> ditandai 'expired' saat dibaca (lazy, tidak ada timer).
//   fr_link { _id: token, uid, note?, exp, usedBy?, usedAt }  undangan lewat link (dibagikan WhatsApp dsb.),
//          token 43 char base64url (256 bit) tidak bisa ditebak, berlaku 3 hari (default), sekali pakai.
//
// API (semua POST, Bearer token, kecuali /fr/link/open yang publik):
//   POST /api/auth/fr/beat            { }                 -> { ok, count, online } (heartbeat + jumlah online + status teman yang online)
//   POST /api/auth/fr/online          { }                 -> { ok, online:[user], count } daftar user yang sedang online (bukan teman saja)
//   POST /api/auth/fr/invite          { username }         -> { ok, inv }  kirim undangan teman
//   POST /api/auth/fr/roominv         { username, code }   -> { ok }  undang TEMAN ke ruangan catur (kode room milik pengirim, masih open)
//   POST /api/auth/fr/roominv/clear   { code? }            -> { ok }  hapus undangan ruangan yang masuk (tolak / sudah dipakai)
//   POST /api/auth/fr/prefs           { allowInv? }        -> { ok, allowInv }  pengaturan Catur: izinkan undangan ruangan dari teman (tanpa body = baca saja; bawaan: diizinkan)
//   POST /api/auth/fr/accept          { id }               -> { ok, friend }  terima undangan (hanya penerima yang berhak)
//   POST /api/auth/fr/decline         { id }               -> { ok }          tolak undangan (hanya penerima yang berhak)
//   POST /api/auth/fr/cancel          { id }               -> { ok }          batalkan undangan yang saya kirim (hanya pengirim)
//   POST /api/auth/fr/remove         { username }         -> { ok }          hapus teman (dua arah)
//   POST /api/auth/fr/list            { }                 -> { ok, friends:[], incoming:[], outgoing:[] }
//   POST /api/auth/fr/sync            { v, wait? }         -> { ok, events:[], v } long-poll: undangan baru/berubah/presence
//   POST /api/auth/fr/link            { note?, hours? }   -> { ok, token, url, waText, exp }  buat undangan lewat link (WhatsApp-ready)
//   POST /api/auth/fr/link/list       { }                 -> { ok, links:[] }
//   POST /api/auth/fr/link/revoke     { token }           -> { ok }  matikan link (hanya pembuat)
//   POST /api/auth/fr/link/open        { token }           -> { ok, by }  validasi link (PUBLIK, tanpa login): masih berlaku? siapa pembuatnya?
//   POST /api/auth/fr/link/join       { token }           -> { ok, friend }  buka link yang sudah valid -> langsung berteman dengan pembuat
//
// KEJADIAN (event) di /fr/sync (pola nama kejadian WS, siap dipakai UI frontend):
//   { t: 'invite',  inv }            undangan baru masuk (aku = penerima)
//   { t: 'status',  inv }            undangan yang aku terkirim/kirim berubah status (accepted/declined/expired)
//   { t: 'accept',  friend }         undanganku diterima -> sekarang berteman
//   { t: 'friends', friends }        daftar teman berubah (hapus/dst.)
//   { t: 'presence', online, count } status online teman berubah
//
// ANTI-SPAM / KEAMANAN:
//   - undangan: max 5 pending keluar per pengirim (per target cuma 1 pending aktif),
//     rate-limit 'frinv' 10/jam; tidak bisa mengundang diri sendiri / non-akun / teman sendiri.
//   - link: max 5 link aktif per user, token 256-bit, exp wajib, sekali pakai, rate-limit 'frlink' 10/jam.
//   - accept/decline hanya penerima; cancel hanya pengirim; remove dua arah (salah satu pihak).
//   - presence heartbeat rate-limit longgar (1/dtk) — client memanggil tiap sync (±3 dtk).

const ONLINE_WIN = 45e3        // dianggap online kalau beat < 45 dtk lalu (sama dengan catur multiplayer)
const SYNC_HOLD = 20000        // lama maksimum /fr/sync menahan permintaan (long-poll)
const INV_TTL = 7 * 86400e3    // undangan pending hangus 7 hari
const LINK_TTL = 3 * 3600e3    // link undangan default berlaku 3 jam (client bisa minta lebih lama, maks 7 hari)
const LINK_MAX_LIVE = 5        // maks link aktif per pembuat
const INV_MAX_OUT = 5          // maks undangan pending yang saya kirim
const USERNAME_RE = /^[a-z0-9_.-]{3,20}$/

/* ---------- presence: uid -> waktu beat terakhir (RAM, sama seperti chessmp seenAt) ---------- */
const beats = new Map()
const beat = uid => { beats.set(uid, Date.now()); wake('presence') }
const isOn = uid => { const t = beats.get(uid); return t != null && Date.now() - t < ONLINE_WIN }
const onlineCount = () => { const now = Date.now(); let n = 0; for (const [k, t] of beats) { if (now - t < ONLINE_WIN) n++; else beats.delete(k) } return n }
const sweepPresence = () => { const now = Date.now(); for (const [k, t] of beats) if (now - t >= ONLINE_WIN) { beats.delete(k); wake('presence') } }

/* ---------- kejadian (long-poll), pola wake/waiters chessmp.js ---------- */
const waiters = new Map()   // kanal -> Set<fn>
const wake = ch => { const set = waiters.get(ch); if (!set) return; waiters.delete(ch); for (const f of [...set]) f() }
const waitChange = (ch, ms, req) => new Promise(resolve => {
  let set = waiters.get(ch); if (!set) waiters.set(ch, set = new Set())
  const done = () => { clearTimeout(t); set.delete(done); if (!set.size && waiters.get(ch) === set) waiters.delete(ch); req.off('close', done); resolve() }
  const t = setTimeout(done, ms); set.add(done); req.once('close', done)
})
const chan = u => 'fr:' + u     // kanal kejadian per user
setInterval(() => { sweepPresence() }, 15000).unref?.()

const view = u => ({ username: u.username, name: String(u.name || u.username || '').slice(0, 24), avatar: avatarOf(u) || null, inv: u.noRoomInv !== true })   // inv = menerima undangan ruangan (pengaturan Catur)
const invOut = d => ({ id: d._id, from: d.a, to: d.b, st: d.st, at: d.at })

/* ---------- notifikasi WhatsApp lewat bot (POST {WASEND_URL}/send-text, sama seperti lib/walogin.js) ---------- */
const waNotify = async (phone, text) => {
  const base = (process.env.WASEND_URL || '').trim().replace(/\/+$/, '')
  const key = (process.env.WASEND_KEY || '').trim()
  if (!phone || !base || !key) return
  try {
    await fetch(base + '/send-text', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ phone, text }),
      signal: AbortSignal.timeout(8000)
    })
  } catch { }   // gagal kirim WA tidak boleh menggagalkan undangan
}

export function mountFriends(router, { wrap, userFromReq, allow, col, ensureIndexes }) {
  const idx = () => ensureIndexes && ensureIndexes('friends', [[{ a: 1, b: 1 }, { unique: true }], [{ b: 1, st: 1 }], [{ a: 1, st: 1 }]])
    && ensureIndexes('fr_link', [[{ uid: 1 }, { exp: 1 }]])
  const F = () => col('friends')
  const L = () => col('fr_link')
  const U = () => col('users')
  const nm = u => String(u.name || u.username || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24)   // nama untuk teks notifikasi
  const noAuth = res => res.status(401).json({ error: 'Sesi berakhir, masuk lagi.' })

  /* ---------- cari target user + relasi ---------- */
  async function target(username) {
    const un = String(username || '').trim().toLowerCase()
    if (!USERNAME_RE.test(un)) return null
    return (await U()).findOne({ username: un })
  }
  async function relation(a, b) {  // dokumen 'friends' untuk pasangan a->b (a=pengirim)
    return (await F()).findOne({ a, b })
  }
  async function friendDoc(me, other) {   // relasi yang SUDAH diterima saja = benar-benar berteman
    const d = (await relation(me, other)) || (await relation(other, me))
    return d && d.st === 'accepted' ? d : null
  }
  /* kedua arah dijadikan 'expired' (lazy expiry; dipanggil saat daftar/sync dibaca) */
  async function expireOld() {
    const cutoff = new Date(Date.now() - INV_TTL)
    await (await F()).updateMany({ st: 'pending', at: { $lt: cutoff } }, { $set: { st: 'expired' } })
  }
  async function friendsOf(uid) {
    const out = []
    for (const st of ['accepted']) {
      const rows = await (await F()).find({ st, $or: [{ a: uid }, { b: uid }] }).toArray()
      for (const d of rows) out.push(d.a === uid ? d.b : d.a)
    }
    return out
  }
  async function userViews(uids) {
    if (!uids.length) return []
    const users = await U()
    const out = []
    for (const id of uids.slice(0, 100)) { const u = await users.findOne({ _id: id }); if (u) out.push(view(u)) }
    return out
  }

  /* ---------- heartbeat: catat kehadiran + balas jumlah & daftar teman yang online ---------- */
  router.post('/api/auth/fr/beat', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frbeat:' + a.user._id, 90, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    beat(a.user._id)
    const friends = await friendsOf(a.user._id)
    const online = (await userViews(friends)).filter(() => true)   // presence dihitung terpisah (isOn butuh uid, bukan view)
    res.set('Cache-Control', 'no-store')
    const onlineUids = friends.filter(isOn)
    res.json({ ok: true, count: onlineCount(), online: await userViews(onlineUids) })
  }))

  /* ---------- daftar user yang sedang online (untuk mengundang; tamu tetap 401) ---------- */
  router.post('/api/auth/fr/online', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('fron:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    res.set('Cache-Control', 'no-store')
    const now = Date.now(), uids = []
    for (const [k, t] of beats) if (now - t < ONLINE_WIN && k !== a.user._id) uids.push(k)
    res.json({ ok: true, count: uids.length + (isOn(a.user._id) ? 1 : 0), online: await userViews(uids) })
  }))

  /* ---------- kirim undangan ---------- */
  router.post('/api/auth/fr/invite', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frinv:' + a.user._id, 10, 3600))) return res.status(429).json({ error: 'Terlalu banyak undangan, coba lagi nanti.' })
    await idx(); await expireOld()
    const t = await target(req.body?.username)
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    if (t._id === a.user._id) return res.status(400).json({ error: 'Tidak bisa mengundang diri sendiri.' })
    const already = await friendDoc(a.user._id, t._id)
    if (already && already.st === 'accepted') return res.status(409).json({ error: 'Kalian sudah berteman.' })
    // 1 pending per arah; jika sudah pernah berinteraksi (declined/expired) dokumen lama dipakai ulang
    const doc = await relation(a.user._id, t._id)
    if (doc && doc.st === 'pending') return res.status(409).json({ error: 'Undangan untuk orang ini masih menunggu jawaban.' })
    // anti-spam: maks pending yang saya kirim
    const outN = await (await F()).countDocuments({ a: a.user._id, st: 'pending' })
    if (outN >= INV_MAX_OUT) return res.status(429).json({ error: `Maksimal ${INV_MAX_OUT} undangan menunggu jawaban sekaligus.` })
    const inv = { _id: doc ? doc._id : crypto.randomUUID(), a: a.user._id, b: t._id, st: 'pending', at: new Date() }
    if (doc) await (await F()).updateOne({ _id: doc._id }, { $set: { st: 'pending', at: inv.at } })   // dokumen lama dipakai ulang (_id tetap)
    else await (await F()).insertOne(inv)
    wake(chan(t._id)); wake(chan(a.user._id))   // penerima dapat 'invite', pengirim lihat outgoing berubah
    /* Pusat Notifikasi (lonceng di web): penerima + konfirmasi untuk pengirim */
    await notify(col, t._id, 'friend', `${nm(a.user)} mengajakmu berteman`, { u: a.user.username })
    await notify(col, a.user._id, 'friend-out', `Permintaan pertemanan ke ${nm(t)} terkirim`, { u: t.username })
    /* chat WhatsApp ke penerima (hanya kalau akunnya menautkan WA); maks 1 pesan per pasangan per 24 jam, tanpa await */
    if (t.waPhone && (await allow('frwa:' + a.user._id + ':' + t._id, 1, 86400))) {
      const by = String(a.user.name || a.user.username || '').replace(/[\u0000-\u001f*_~`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24)
      waNotify(t.waPhone, `*Neyhra Chat*\n${by} (@${a.user.username}) mengajakmu berteman. Buka Catur > Teman untuk menerima.`)
    }
    res.json({ ok: true, inv: invOut(inv) })
  }))

  /* ---------- undang teman ke ruangan catur (room multiplayer) ----------
     Koleksi fr_roominv { _id: 'from:to', from, to, code, at }: satu undangan aktif per pasangan (yang baru menimpa yang lama).
     Hanya teman (accepted), hanya untuk room milik pengirim yang masih 'open'. Penerima melihatnya lewat /fr/sync (event 'roominv'). */
  const RINV_TTL = 60 * 60e3
  const RI = () => col('fr_roominv')
  const allowsInv = u => !(u && u.noRoomInv === true)   // pengaturan Catur "Izinkan undangan" (bawaan: ya)
  async function roomInvitesFor(uid) {
    if (!allowsInv(await (await U()).findOne({ _id: uid }))) return []   // undangan dimatikan: tidak ada yang tampil
    const rows = await (await RI()).find({ to: uid, at: { $gt: new Date(Date.now() - RINV_TTL) } }).sort({ at: -1 }).limit(10).toArray()
    const rooms = await col('chess_rooms'), out = []
    for (const d of rows) {
      const r = await (await rooms).findOne({ _id: d.code })
      if (!r || r.status !== 'open' || r.hostId !== d.from) { (await RI()).deleteOne({ _id: d._id }).catch(() => { }); continue }
      const u = await (await U()).findOne({ _id: d.from })
      if (u) out.push({ code: d.code, at: d.at, by: view(u), color: r.hostColor === 'w' ? 'b' : 'w' })   // color = warna yang akan kamu mainkan
    }
    return out
  }
  router.post('/api/auth/fr/roominv', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frri:' + a.user._id, 30, 3600))) return res.status(429).json({ error: 'Terlalu banyak undangan, coba lagi nanti.' })
    await idx()
    const t = await target(req.body?.username)
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    if (t._id === a.user._id) return res.status(400).json({ error: 'Tidak bisa mengundang diri sendiri.' })
    if (!(await friendDoc(a.user._id, t._id))) return res.status(403).json({ error: 'Hanya teman yang bisa diundang ke ruangan.' })
    if (!allowsInv(t)) return res.status(403).json({ error: 'Temanmu sedang tidak menerima undangan main.' })
    const code = String(req.body?.code || '').trim().toUpperCase().slice(0, 12)
    const room = await (await col('chess_rooms')).findOne({ _id: code })
    if (!room || room.hostId !== a.user._id || room.status !== 'open') return res.status(404).json({ error: 'Ruanganmu tidak ditemukan atau sudah hangus.' })
    const _id = a.user._id + ':' + t._id
    await (await RI()).updateOne({ _id }, { $set: { from: a.user._id, to: t._id, code, at: new Date() } }, { upsert: true })
    wake(chan(t._id))
    await notify(col, t._id, 'game', `${nm(a.user)} mengajakmu main catur`, { u: a.user.username, code })
    await notify(col, a.user._id, 'game-out', `Undangan main ke ${nm(t)} terkirim`, { u: t.username })
    if (t.waPhone && (await allow('frriwa:' + _id, 1, 600))) {
      /* pesan WA = teks ajakan + tautan: <origin>/games/chess/multiplayer/<kode> (origin dari env SITE_URL/PUBLIC_URL, fallback header proxy; alamat lama /games/multiplayer/<kode> dialihkan 301 oleh server) */
      const envBase = (process.env.SITE_URL || process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '')
      const proto = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim()
      const base = envBase || (req.get('host') ? proto + '://' + req.get('host') : '')
      const by = String(a.user.name || a.user.username || '').replace(/[\u0000-\u001f*_~`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24)
      waNotify(t.waPhone, `*Neyhra Chat*\n${by} (@${a.user.username}) mengajakmu main catur.\n${base}/games/chess/multiplayer/${encodeURIComponent(code)}`)
    }
    res.json({ ok: true })
  }))
  /* pengaturan Catur: izinkan undangan ruangan (aplikasi + WhatsApp). Disimpan di dokumen user: noRoomInv=true berarti mati. */
  router.post('/api/auth/fr/prefs', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frpref:' + a.user._id, 30, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const u = await (await U()).findOne({ _id: a.user._id })
    let on = allowsInv(u)
    if (typeof req.body?.allowInv === 'boolean') {
      on = req.body.allowInv
      await (await U()).updateOne({ _id: a.user._id }, on ? { $unset: { noRoomInv: '' } } : { $set: { noRoomInv: true } })
      if (!on) await (await RI()).deleteMany({ to: a.user._id }).catch(() => { })   // undangan yang sudah menumpuk ikut dibersihkan
      wake(chan(a.user._id))
    }
    res.json({ ok: true, allowInv: on })
  }))
  router.post('/api/auth/fr/roominv/clear', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frrc:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const q = { to: a.user._id }
    const code = String(req.body?.code || '').trim().toUpperCase().slice(0, 12)
    if (code) q.code = code
    await (await RI()).deleteMany(q)
    res.json({ ok: true })
  }))

  /* ---------- terima / tolak / batalkan ---------- */
  router.post('/api/auth/fr/accept', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frst:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const d = await (await F()).findOne({ _id: String(req.body?.id || '').slice(0, 64) })
    if (!d) return res.status(404).json({ error: 'Undangan tidak ditemukan.' })
    if (d.b !== a.user._id) return res.status(403).json({ error: 'Undangan itu bukan untukmu.' })   // hanya penerima
    if (d.st !== 'pending') return res.status(409).json({ error: 'Undangan sudah tidak menunggu jawaban.' })
    await (await F()).updateOne({ _id: d._id }, { $set: { st: 'accepted', at: new Date() } })
    const u = await (await U()).findOne({ _id: d.a })
    wake(chan(d.a)); wake(chan(d.b))
    await notify(col, d.a, 'friend', `${nm(a.user)} menerima permintaan pertemananmu`, { u: a.user.username })
    res.json({ ok: true, friend: u ? view(u) : null })
  }))
  router.post('/api/auth/fr/decline', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frst:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const d = await (await F()).findOne({ _id: String(req.body?.id || '').slice(0, 64) })
    if (!d) return res.status(404).json({ error: 'Undangan tidak ditemukan.' })
    if (d.b !== a.user._id) return res.status(403).json({ error: 'Undangan itu bukan untukmu.' })   // hanya penerima
    if (d.st !== 'pending') return res.status(409).json({ error: 'Undangan sudah tidak menunggu jawaban.' })
    await (await F()).updateOne({ _id: d._id }, { $set: { st: 'declined', at: new Date() } })
    wake(chan(d.a)); wake(chan(d.b))
    res.json({ ok: true })
  }))
  router.post('/api/auth/fr/cancel', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frst:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const d = await (await F()).findOne({ _id: String(req.body?.id || '').slice(0, 64) })
    if (!d) return res.status(404).json({ error: 'Undangan tidak ditemukan.' })
    if (d.a !== a.user._id) return res.status(403).json({ error: 'Undangan itu bukan milikmu.' })   // hanya pengirim
    if (d.st !== 'pending') return res.status(409).json({ error: 'Undangan sudah diproses.' })
    await (await F()).updateOne({ _id: d._id }, { $set: { st: 'expired', at: new Date() } })
    wake(chan(d.a)); wake(chan(d.b))
    res.json({ ok: true })
  }))

  /* ---------- hapus teman ---------- */
  router.post('/api/auth/fr/remove', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frrm:' + a.user._id, 20, 3600))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const t = await target(req.body?.username)
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    const d = await friendDoc(a.user._id, t._id)
    if (!d) return res.status(404).json({ error: 'Kalian memang bukan teman.' })
    await (await F()).deleteOne({ _id: d._id })
    wake(chan(a.user._id)); wake(chan(t._id))
    res.json({ ok: true })
  }))

  /* ---------- daftar teman + undangan masuk/keluar ---------- */
  router.post('/api/auth/fr/list', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frls:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await idx(); await expireOld()
    res.set('Cache-Control', 'no-store')
    const me = a.user._id
    const friends = await friendsOf(me)
    const incoming = (await (await F()).find({ b: me, st: 'pending' }).sort({ at: -1 }).limit(30).toArray()).map(invOut)
    const outgoing = (await (await F()).find({ a: me, st: 'pending' }).sort({ at: -1 }).limit(30).toArray()).map(invOut)
    /* lengkapi data lawan untuk undangan masuk (from) dan keluar (to) */
    const need = new Set([...incoming.map(x => x.from), ...outgoing.map(x => x.to)])
    const views = new Map()
    const users = await U()
    for (const id of need) { const u = await users.findOne({ _id: id }); if (u) views.set(id, view(u)) }
    const online = new Set(friends.filter(isOn))
    res.json({
      ok: true,
      friends: (await userViews(friends)).map((v, i) => ({ ...v, online: online.has(friends[i]) })),
      incoming: incoming.map(x => ({ ...x, fromView: views.get(x.from) || null })),
      outgoing: outgoing.map(x => ({ ...x, toView: views.get(x.to) || null })),
      count: onlineCount()
    })
  }))

  /* ---------- long-poll: kejadian undangan + presence teman ---------- */
  router.post('/api/auth/fr/sync', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frsy:' + a.user._id, 240, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const me = a.user._id
    beat(me)   // sync = heartbeat juga (tiap sync ±3-20 dtk < window 45 dtk)
    res.set('Cache-Control', 'no-store')
    let v = Math.max(0, parseInt(req.body?.v) || 0)   // penanda versi terakhir yang dimiliki client
    /* kejadian baru? — bandingkan jumlah/status relasi saya dengan penanda (murah, tanpa simpan antrean) */
    const sigOf = async () => {
      const rels = await (await F()).find({ $or: [{ a: me }, { b: me }] }).toArray()
      let s = 0
      for (const d of rels) s += d.at?.getTime?.() || 0
      return { n: rels.length, s }
    }
    const cur = await sigOf()
    const changed = cur.n !== v
    if (req.body?.wait && !changed) await waitChange(chan(me), Math.min(SYNC_HOLD, 25000), req)
    if (res.writableEnded) return   // respons sudah terkirim (mis. double handler) — jangan tulis lagi
    const now = await sigOf()
    /* susun kejadian: cukup kirim snapshot — client membandingkan sendiri (sederhana & tahan serverless) */
    const friends = await friendsOf(me)
    const online = new Set(friends.filter(isOn))
    const incoming = (await (await F()).find({ b: me, st: 'pending' }).limit(30).toArray()).map(invOut)
    const outgoing = (await (await F()).find({ a: me, st: 'pending' }).limit(30).toArray()).map(invOut)
    res.json({
      ok: true, lp: 1, v: now.n,
      events: [{ t: 'friends', friends: (await userViews(friends)).map((x, i) => ({ ...x, online: online.has(friends[i]) })) },
      { t: 'invites', incoming, outgoing },
      { t: 'roominv', list: await roomInvitesFor(me) },
      { t: 'presence', online: online.size > 0, count: onlineCount() }]
    })
  }))

  /* ---------- undangan lewat link (dibagikan WhatsApp dsb.) ---------- */
  /* buat link: token base64url 256-bit, berlaku (default 3 jam, maks 7 hari), maks 5 aktif */
  router.post('/api/auth/fr/link', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frlink:' + a.user._id, 10, 3600))) return res.status(429).json({ error: 'Terlalu sering membuat link, coba lagi nanti.' })
    await idx()
    const b = req.body || {}
    const hours = Math.max(1, Math.min(168, parseInt(b.hours) || 3))   // 1 jam .. 7 hari
    const note = String(b.note || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
    await (await L()).deleteMany({ uid: a.user._id, exp: { $lt: new Date() } })   // bersihkan link kedaluwarsa milikku
    const live = await (await L()).countDocuments({ uid: a.user._id, usedBy: { $exists: false } })
    if (live >= LINK_MAX_LIVE) return res.status(429).json({ error: `Maksimal ${LINK_MAX_LIVE} link aktif. Matikan yang lama dulu.` })
    const token = crypto.randomBytes(32).toString('base64url')   // 256-bit, 43 char, tidak bisa ditebak
    const exp = new Date(Date.now() + hours * 3600e3)
    await (await L()).insertOne({ _id: token, uid: a.user._id, note, exp, createdAt: new Date() })
    const url = '/friends/join/' + token          // path relatif; frontend nanti menggabungkan dengan origin
    const by = String(a.user.name || a.user.username || '').slice(0, 24)
    const waText = `Hai! Aku ${by}. Tambahin aku jadi teman di neyhra chat yuk: {URL}`   // {URL} diganti frontend dengan link lengkap
    res.json({ ok: true, token, url, waText, exp, hours })
  }))

  /* daftar link milik saya */
  router.post('/api/auth/fr/link/list', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frlk:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await (await L()).deleteMany({ uid: a.user._id, exp: { $lt: new Date() } })
    const rows = await (await L()).find({ uid: a.user._id }).sort({ createdAt: -1 }).limit(20).toArray()
    res.json({ ok: true, links: rows.map(d => ({ token: d._id, note: d.note || '', exp: d.exp, usedBy: d.usedBy || null, usedAt: d.usedAt || null, createdAt: d.createdAt })) })
  }))

  /* matikan link milik saya */
  router.post('/api/auth/fr/link/revoke', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frlkr:' + a.user._id, 20, 3600))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const r = await (await L()).deleteOne({ _id: String(req.body?.token || '').slice(0, 64), uid: a.user._id })
    if (!r.deletedCount) return res.status(404).json({ error: 'Link tidak ditemukan.' })
    res.json({ ok: true })
  }))

  /* validasi link (PUBLIK — dipakai ketika link dibuka sebelum login; tidak membocorkan apa pun selain nama pembuat) */
  router.post('/api/auth/fr/link/open', wrap(async (req, res) => {
    const token = String(req.body?.token || '').slice(0, 64)
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return res.status(400).json({ error: 'Link tidak valid.' })
    if (!(await allow('frlo:' + (req.ip || 'x'), 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    const d = await (await L()).findOne({ _id: token })
    if (!d || d.usedBy) return res.status(404).json({ error: 'Undangan sudah dipakai atau tidak ada.' })
    if (d.exp < new Date()) return res.status(410).json({ error: 'Undangan sudah kedaluwarsa.' })
    const u = await (await U()).findOne({ _id: d.uid })
    if (!u) return res.status(404).json({ error: 'Pembuat undangan tidak ditemukan.' })
    res.json({ ok: true, by: view(u), note: d.note || '', exp: d.exp })
  }))

  /* buka link yang valid -> langsung berteman dengan pembuat (butuh login) */
  router.post('/api/auth/fr/link/join', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('frlj:' + a.user._id, 20, 3600))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await idx(); await expireOld()
    const token = String(req.body?.token || '').slice(0, 64)
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return res.status(400).json({ error: 'Link tidak valid.' })
    const d = await (await L()).findOne({ _id: token })
    if (!d || d.usedBy) return res.status(404).json({ error: 'Undangan sudah dipakai atau tidak ada.' })
    if (d.exp < new Date()) return res.status(410).json({ error: 'Undangan sudah kedaluwarsa.' })
    if (d.uid === a.user._id) return res.status(400).json({ error: 'Itu link undanganmu sendiri.' })
    if (await friendDoc(a.user._id, d.uid)) return res.status(409).json({ error: 'Kalian sudah berteman.' })
    /* tandai terpakai SEKALI (atomic claim) supaya dua orang tidak bisa memakai link yang sama */
    const claim = await (await L()).findOneAndUpdate(
      { _id: token, usedBy: { $exists: false } },
      { $set: { usedBy: a.user._id, usedAt: new Date() } },
      { returnDocument: 'after' }
    )
    if (!claim || (claim.usedBy !== a.user._id && claim.usedBy !== undefined)) return res.status(409).json({ error: 'Undangan barusan dipakai orang lain.' })
    /* hubungkan: pembuat = 'a' (undangan dari pembuat ke pembuka), diterima langsung */
    const old = await relation(d.uid, a.user._id)
    if (old) await (await F()).updateOne({ _id: old._id }, { $set: { st: 'accepted', at: new Date() } })  // _id tetap (jangan $set _id: duplikat index a,b)
    else await (await F()).insertOne({ _id: crypto.randomUUID(), a: d.uid, b: a.user._id, st: 'accepted', at: new Date() })
    /* lawan arah (kalau ada, mis. pembuka dulu mengundang pembuat) juga dianggap accepted */
    const rev = await relation(a.user._id, d.uid)
    if (rev) await (await F()).updateOne({ _id: rev._id }, { $set: { st: 'accepted', at: new Date() } })
    wake(chan(d.uid)); wake(chan(a.user._id))
    const u = await (await U()).findOne({ _id: d.uid })
    res.json({ ok: true, friend: u ? view(u) : null })
  }))
}

/* purge saat akun dihapus (dipanggil lib/auth.js seperti purgeMusicPl) */
export async function purgeFriends(col, uid) {
  try {
    await (await col('friends')).deleteMany({ $or: [{ a: uid }, { b: uid }] })
    await (await col('fr_link')).deleteMany({ uid })
    await (await col('fr_roominv')).deleteMany({ $or: [{ from: uid }, { to: uid }] })
  } catch { }
}
