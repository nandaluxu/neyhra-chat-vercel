// Profil akun: nama tampilan, bio, foto, ikuti/diikuti, pencarian akun. Dipakai tab Profil (public/profile.js).
// Dipasang ke router auth (lib/auth.js) lewat mountProfile, jadi semua endpoint ada di /api/auth/* dan memakai token Bearer yang sama.
//
// Data di MongoDB:
//   users    + name (boleh diubah), bio (maks 120), av (angka versi foto; tidak ada = belum punya foto),
//              avatarUrl (alamat foto di Cloudflare R2) dan avKey (nama objek di bucket, untuk menghapus yang lama)

//
// Foto profil: 256x256 JPEG, maks 100 KB (dikecilkan di browser). Disimpan ke data/media/pfp/ (lib/localmedia.js),
// alamat publik /media/pfp/... disimpan di users.avatarUrl. Client selalu memakai
// kolom `avatar` (alamat lengkap) dari respons profil, jadi tidak perlu tahu foto ada di mana.
//   follows  { _id: "<pengikut>:<diikuti>", follower, followee, createdAt }   _id gabungan = satu pasangan tidak bisa dobel
//   pstats   { _id: userId, sent, days: [7 angka], chars: [{id,lv,e,m}], at }   statistik profil publik (tab Ringkasan/Karakter
//              di profil yang dilihat orang lain): snapshot kecil yang dikirim browser pemiliknya lewat profile/stats.
//              users.hideStats = true -> statistik tidak pernah dikirim ke orang lain (aturan di Pengaturan; default terlihat).
//
// Endpoint (POST kecuali dicatat):
//   profile        { username? }                          profil sendiri / akun lain
//   profile/edit   { name?, bio?, avatar?, hideStats? }   avatar = data URL JPEG, atau null untuk menghapus; hideStats = sembunyikan statistik
//   profile/stats  { sent, days, chars }                  simpan snapshot statistik profil milik sendiri (dipakai profil yang dilihat orang lain)
//   follow         { username, on }                       ikuti / berhenti mengikuti
//   follows        { username?, kind, before? }           daftar pengikut / mengikuti, 20 per halaman (kursor `before` = ms)
//   users          { q? }                                 cari username (awalan), kosong = akun terbaru
//   GET avatar/:username?v=                               foto profil (JPEG) untuk foto yang masih di MongoDB; yang di R2 dialihkan ke alamat R2

import crypto from 'node:crypto'
import { levelOfUser } from './leveling.js'
import { r2Put, r2Delete, r2PublicUrl } from './localmedia.js'

const USER_RE = /^[a-z0-9_.-]{3,20}$/
const NAME_MAX = 20, BIO_MAX = 120, AV_MAX = 100 * 1024, PAGE = 20

export const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
export const cleanBio = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, BIO_MAX)

// data URL JPEG -> Buffer, atau null kalau bukan JPEG yang wajar
export function avatarBuffer(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl ?? ''))
  if (!m) return null
  const b = Buffer.from(m[1], 'base64')
  if (b.length < 200 || b.length > AV_MAX) return null
  if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return null // tanda awal JPEG
  if (!(b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9)) return null // tanda akhir JPEG
  return b
}

// alamat foto untuk client: /media/... (data/media, lib/localmedia.js); kalau tidak ada '' (pakai huruf awal nama)
// Fallback pfp/<userId>.jpg: foto base64 lama dari koleksi avatars yang dipindah migrasi (scripts/migrate-cloud-to-local.mjs langkah 4)
export const avatarOf = u => u.avatarUrl || (u.av ? `/media/pfp/${encodeURIComponent(u._id)}.jpg?v=${u.av}` : '')

const esc = s => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')

// Hapus data profil milik satu akun (dipanggil saat akun dihapus)
export async function purgeProfile(col, userId, avKey) {
  if (avKey) await r2Delete(avKey).catch(e => console.error('[media] hapus foto gagal:', e.message))
  await Promise.all([
    (await col('follows')).deleteMany({ $or: [{ follower: userId }, { followee: userId }] }),
    (await col('pstats')).deleteOne({ _id: userId })
  ])
}

export function mountProfile(router, { wrap, userFromReq, allow, col, ensureIndexes }) {
  let ready
  const init = () => ready ??= ensureIndexes('follows', [[{ follower: 1, createdAt: -1 }], [{ followee: 1, createdAt: -1 }]]).catch(e => { ready = null; throw e })
  const noAuth = res => res.status(401).json({ error: 'Sesi berakhir, masuk lagi.' })

  const view = async (target, meId) => {
    const follows = await col('follows'), isMe = target._id === meId
    const [followers, following, a, b] = await Promise.all([
      follows.countDocuments({ followee: target._id }),
      follows.countDocuments({ follower: target._id }),
      isMe ? null : follows.findOne({ _id: `${meId}:${target._id}` }, { projection: { _id: 1 } }),
      isMe ? null : follows.findOne({ _id: `${target._id}:${meId}` }, { projection: { _id: 1 } })
    ])
    // Statistik profil publik (tab Ringkasan/Karakter di profil yang dilihat orang lain): dibaca dari koleksi pstats dan TIDAK ikut
    // dikirim kalau pemiliknya menyembunyikannya (users.hideStats). Profil sendiri tidak membutuhkannya (client menghitung dari data
    // lokal), tapi tetap menerima `hideStats` supaya kotak centang di Pengaturan selalu sesuai kondisi sebenarnya.
    let stats = null, statsAt = 0
    if (!isMe && !target.hideStats) {
      const ps = await (await col('pstats')).findOne({ _id: target._id })
      if (ps) { stats = { sent: ps.sent || 0, days: ps.days || [], chars: ps.chars || [] }; statsAt = ps.at ? ps.at.getTime() : 0 }
    }
    const level = await levelOfUser(col, target._id) // badge level di samping nama profil
    return { username: target.username, name: target.name, level, bio: target.bio || '', av: target.av || 0, joined: target.createdAt, avatar: avatarOf(target), invited: target.invited || 0, followers, following, isMe, isFollowing: !!a, followsMe: !!b, hideStats: !!target.hideStats, stats, statsAt }
  }
  // akun yang dimaksud body.username (kosong = diri sendiri); null = tidak ada
  const targetOf = async (me, name) => {
    const un = String(name ?? '').trim().toLowerCase()
    if (!un || un === me.username) return me
    if (!USER_RE.test(un)) return null
    return (await col('users')).findOne({ username: un })
  }
  const flags = async (meId, ids) => {
    if (!ids.length) return new Set()
    const rows = await (await col('follows')).find({ follower: meId, followee: { $in: ids } }, { projection: { followee: 1 } }).toArray()
    return new Set(rows.map(r => r.followee))
  }
  const item = (u, meId, mine) => ({ username: u.username, name: u.name, av: u.av || 0, avatar: avatarOf(u), isMe: u._id === meId, isFollowing: mine.has(u._id) })

  // buang foto lama milik user (file di data/media)
  async function dropAvatar(u) {
    if (u.avKey) await r2Delete(u.avKey).catch(e => console.error('[media] hapus foto gagal:', e.message))
  }

  router.post('/api/auth/profile', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('prof:' + a.user._id, 120, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await init()
    const t = await targetOf(a.user, req.body?.username)
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    res.json({ ok: true, profile: await view(t, a.user._id) })
  }))

  router.post('/api/auth/profile/edit', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('pedit:' + a.user._id, 20, 3600))) return res.status(429).json({ error: 'Terlalu sering mengubah profil, coba lagi nanti.' })
    await init()
    const b = req.body || {}, set = {}, unset = {}
    const oldKey = a.user.avKey // foto lama, dicatat sebelum diubah
    if ('name' in b) {
      const n = cleanName(b.name)
      if (!n) return res.status(400).json({ error: 'Nama tidak boleh kosong.' })
      set.name = n
    }
    if ('bio' in b) { const bio = cleanBio(b.bio); if (bio) set.bio = bio; else unset.bio = '' }
    if ('hideStats' in b) { if (b.hideStats === true) set.hideStats = true; else unset.hideStats = '' } // sembunyikan Ringkasan/Karakter dari orang lain (default: terlihat)
    let newKey = ''
    if ('avatar' in b) {
      if (b.avatar === null) {
        await dropAvatar(a.user); unset.av = ''; unset.avatarUrl = ''; unset.avKey = ''
      } else {
        if (!(await allow('pav:' + a.user._id, 10, 3600))) return res.status(429).json({ error: 'Terlalu sering mengganti foto, coba lagi nanti.' })
        const buf = avatarBuffer(b.avatar)
        if (!buf) return res.status(400).json({ error: 'Foto tidak valid (harus JPEG, maks 100 KB).' })
        const v = Date.now()
        newKey = `pfp/${crypto.randomBytes(12).toString('hex')}.jpg` // nama acak: alamat tidak bisa ditebak dan tidak perlu cache-busting
        try { await r2Put(newKey, buf, 'image/jpeg') }
        catch (e) { console.error('[media] unggah foto gagal:', e.message); return res.status(502).json({ error: 'Gagal menyimpan foto (disk server bermasalah).' }) }
        set.avatarUrl = r2PublicUrl(newKey); set.avKey = newKey; set.av = v
      }
    }
    const upd = {}; if (Object.keys(set).length) upd.$set = set; if (Object.keys(unset).length) upd.$unset = unset
    const users = await col('users')
    try { if (upd.$set || upd.$unset) await users.updateOne({ _id: a.user._id }, upd) }
    catch (e) { if (newKey) await r2Delete(newKey).catch(() => {}); throw e } // database gagal: jangan tinggalkan objek yatim di bucket
    if (newKey) { // foto baru sudah tercatat: buang file lama, kegagalan di sini tidak mengganggu
      if (oldKey && oldKey !== newKey) await r2Delete(oldKey).catch(e => console.error('[media] hapus foto lama gagal:', e.message))
    }
    const fresh = await users.findOne({ _id: a.user._id })
    res.json({ ok: true, profile: await view(fresh, a.user._id) })
  }))

  // ---- Statistik profil publik ----
  // Snapshot kecil dari browser pemiliknya (lihat pushStats di index.html): total pesan terkirim, pesan 7 hari terakhir,
  // dan maks 20 karakter yang paling sering diajak ngobrol. Semua angka divalidasi dan dibatasi di sini (state browser = data tak tepercaya).
  const num = (x, max) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0 }
  const cleanStats = b => {
    const raw = Array.isArray(b?.days) ? b.days : [], days = []
    for (let i = 0; i < 7; i++) days.push(num(raw[i], 1e6))
    const chars = (Array.isArray(b?.chars) ? b.chars : []).slice(0, 20)
      .map(c => ({ id: String(c?.id ?? '').toLowerCase().slice(0, 32), lv: Math.max(1, num(c?.lv, 100) || 1), e: num(c?.e, 999999), m: num(c?.m, 999999) }))
      .filter(c => /^[a-z0-9_-]{1,32}$/.test(c.id))
    return { sent: num(b?.sent, 1e9), days, chars }
  }
  router.post('/api/auth/profile/stats', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('pstats:' + a.user._id, 30, 3600))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await init()
    await (await col('pstats')).updateOne({ _id: a.user._id }, { $set: { ...cleanStats(req.body), at: new Date() } }, { upsert: true })
    res.json({ ok: true })
  }))

  router.post('/api/auth/follow', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('follow:' + a.user._id, 60, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await init()
    const un = String(req.body?.username ?? '').trim().toLowerCase()
    const t = USER_RE.test(un) ? await (await col('users')).findOne({ username: un }) : null
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    if (t._id === a.user._id) return res.status(400).json({ error: 'Tidak bisa mengikuti diri sendiri.' })
    const follows = await col('follows'), id = `${a.user._id}:${t._id}`, on = req.body?.on === true
    if (on) {
      try { await follows.insertOne({ _id: id, follower: a.user._id, followee: t._id, createdAt: new Date() }) }
      catch (e) { if (e?.code !== 11000) throw e } // sudah mengikuti: tidak apa-apa
    } else await follows.deleteOne({ _id: id })
    res.json({ ok: true, isFollowing: on, followers: await follows.countDocuments({ followee: t._id }) })
  }))

  router.post('/api/auth/follows', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('flist:' + a.user._id, 120, 60))) return res.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' })
    await init()
    const kind = req.body?.kind === 'following' ? 'following' : req.body?.kind === 'followers' ? 'followers' : ''
    if (!kind) return res.status(400).json({ error: 'Permintaan tidak valid.' })
    const t = await targetOf(a.user, req.body?.username)
    if (!t) return res.status(404).json({ error: 'Akun tidak ditemukan.' })
    const q = kind === 'followers' ? { followee: t._id } : { follower: t._id }
    const before = Number(req.body?.before)
    if (Number.isFinite(before) && before > 0) q.createdAt = { $lt: new Date(before) }
    const docs = await (await col('follows')).find(q).sort({ createdAt: -1 }).limit(PAGE + 1).toArray()
    const more = docs.length > PAGE, page = docs.slice(0, PAGE)
    const ids = page.map(d => kind === 'followers' ? d.follower : d.followee)
    const us = ids.length ? await (await col('users')).find({ _id: { $in: ids } }, { projection: { username: 1, name: 1, av: 1, avatarUrl: 1 } }).toArray() : []
    const byId = new Map(us.map(u => [u._id, u])), mine = await flags(a.user._id, ids)
    res.json({ ok: true, items: ids.map(id => byId.get(id)).filter(Boolean).map(u => item(u, a.user._id, mine)), more, next: more ? page[page.length - 1].createdAt.getTime() : 0 })
  }))

  router.post('/api/auth/users', wrap(async (req, res) => {
    const a = await userFromReq(req); if (!a) return noAuth(res)
    if (!(await allow('usearch:' + a.user._id, 90, 60))) return res.status(429).json({ error: 'Terlalu sering mencari, tunggu sebentar.' })
    await init()
    const q = String(req.body?.q ?? '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 20)
    const users = await col('users')
    const cur = q
      ? users.find({ username: { $regex: '^' + esc(q) } }, { projection: { username: 1, name: 1, av: 1, avatarUrl: 1 } }).sort({ username: 1 })
      : users.find({ _id: { $ne: a.user._id } }, { projection: { username: 1, name: 1, av: 1, avatarUrl: 1 } }).sort({ createdAt: -1 })
    const rows = await cur.limit(PAGE).toArray(), mine = await flags(a.user._id, rows.map(u => u._id))
    res.json({ ok: true, items: rows.map(u => item(u, a.user._id, mine)) })
  }))

  router.get('/api/auth/avatar/:username', wrap(async (req, res) => {
    // Kompatibilitas alamat lama: foto kini selalu di data/media (avatarUrl /media/pfp/...). Alihkan ke sana.
    const un = String(req.params.username ?? '').toLowerCase()
    if (!USER_RE.test(un)) return res.status(404).end()
    const u = await (await col('users')).findOne({ username: un }, { projection: { avatarUrl: 1 } })
    if (u?.avatarUrl) return res.redirect(302, u.avatarUrl)
    res.status(404).end()
  }))
}
