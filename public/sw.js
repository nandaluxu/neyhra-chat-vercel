/* ===== sw.js: Service Worker v2 — app shell pre-cache, aset & avatar eksternal instan =====
   Tujuan (lihat juga tombol "Segarkan aplikasi" di Pengaturan yang menghapus semuanya ini):
   1. Pre-cache app shell inti saat install supaya kunjungan ulang & pindah halaman terasa instan.
   2. Navigasi (buka/refresh halaman) dijawab DARI CACHE dulu -> situs terasa instan di koneksi
      lambat, lalu versi terbaru diambil di belakang layar (stale-while-revalidate) untuk
      kunjungan berikutnya. Semua alamat SPA (/games, /profile, dst.) berbagi SATU salinan
      index.html; keluarga /games/chess* berbagi SATU salinan chess.html.
   3. Aset statis (js/css/svg/png/ogg/mp3/font) sama: tampil dari cache, diperbarui di belakang.
      /media/* (unggahan, nama file unik) di-cache permanen (immutable).
   4. Avatar karakter eksternal (raw.githubusercontent.com) & Google Fonts di-cache dalam bucket
      LRU terpisah (ext) supaya pindah ke Beranda/Obrolan/Peringkat tidak memuat ulang gambar.
   5. /api/* TIDAK PERNAH di-cache: data selalu segar dari server; kegagalan jaringan
      ditangani tampilannya masing-masing (cache L1 RAM + localStorage di GCACHE).
   Versi baru sw.js -> skipWaiting supaya langsung aktif tanpa menunggu tab ditutup. */

const VERSION = 'neyhra-sw-16'
const NAV = 'nav-' + VERSION
const ASSET = 'asset-' + VERSION
const MEDIA = 'media-v2'  // /media/* (nama file unik per unggahan, aman permanen)
const EXT = 'ext-v2'      // avatar karakter eksternal + Google Fonts (LRU terbatas)
const MAX_ASSET = 280     // batas entri cache aset lokal
const MAX_EXT = 320       // batas entri cache avatar/font eksternal

const CORE_SHELL = [
  '/index.html',
  '/shell.css',
  '/home.css',
  '/motion.css?v=1',
  '/swiss.css?v=13',
  '/shell.js',
  '/motion.js?v=1',
  '/theme.js?v=10',
  '/router.js?v=2',
  '/spa-nav.js?v=2',
  '/icon.svg',
  '/coin.svg',
  '/gems.png'
]

const CHESS_FAM = /^\/games\/(?:chess(?:\/(?:solo|practice|multiplayer(?:\/[\w-]{1,12})?))?|solo|practice|multiplayer(?:\/[\w-]{1,12})?)\/?$/

const lastUse = new Map()   // url -> waktu terakhir dipakai (untuk trim LRU)
const touch = k => lastUse.set(k, Date.now())

/* dokumen SPA: semua alamat aplikasi = index.html; keluarga catur = chess.html; dokumen .html lain = dirinya sendiri */
const navKey = u => {
  const p = u.pathname.replace(/\/+$/, '') || '/'
  if (p === '/chess.html' || CHESS_FAM.test(p)) return new URL('/chess.html', u)
  if (/\.html$/i.test(p)) return u
  return new URL('/index.html', u)
}

const isAsset = u => /\.(?:js|mjs|css|svg|png|jpe?g|webp|gif|ico|ogg|mp3|wav|woff2?|ttf|json)$/i.test(u.pathname)
const isExtFont = u => u.hostname === 'fonts.gstatic.com' || u.hostname === 'fonts.googleapis.com'
const isExtAvatar = u => u.hostname === 'raw.githubusercontent.com' && /\.(?:png|jpe?g|webp|gif|avif)$/i.test(u.pathname)

const offlineDoc = (title, msg) => new Response(
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>' + title + '</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#141416;color:#eee;' +
  'font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;padding:24px}b{font-size:19px;display:block;margin-bottom:6px}' +
  'small{color:#9a9aa2}button{margin-top:18px;padding:11px 20px;border:0;border-radius:99px;background:#eee;color:#141416;font:600 14px inherit;cursor:pointer}</style>' +
  '<div><b>' + title + '</b>' + msg + '<br><small>Halaman yang pernah dibuka tetap bisa dipakai tanpa internet.</small>' +
  '<br><button onclick="location.reload()">Coba lagi</button></div>',
  { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })

async function trimCache(name, max) {
  const c = await caches.open(name), ks = await c.keys()
  if (ks.length <= max) return
  const old = ks.map(k => ({ k, t: lastUse.get(k.url) || 0 })).sort((a, b) => a.t - b.t).slice(0, ks.length - max)
  await Promise.all(old.map(({ k }) => { lastUse.delete(k.url); return c.delete(k) }))
}

async function put(name, req, res) {
  try {
    if (!res || (!res.ok && res.type !== 'opaque')) return res
    const c = await caches.open(name)
    await c.put(req, res.clone())
    touch(typeof req === 'string' ? req : req.url)
  } catch {}
  return res
}

/* cache -> tampil sekarang; jaringan -> perbarui cache untuk nanti */
async function staleWhileRevalidate(req, name, { revalidate = true } = {}) {
  const c = await caches.open(name)
  const hit = await c.match(req, { ignoreVary: true })
  if (hit) touch(typeof req === 'string' ? req : req.url)
  if (!revalidate) return hit || null
  const net = fetch(req).then(res => (res && (res.ok || res.type === 'opaque')) ? put(name, req, res) : null).catch(() => null)
  if (hit) { net.catch(() => {}); return hit }        // instan; pembaruan jalan di belakang
  const fresh = await net
  return fresh || null
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    try {
      const navC = await caches.open(NAV)
      const assetC = await caches.open(ASSET)
      await Promise.allSettled(CORE_SHELL.map(async url => {
        const res = await fetch(url, { cache: 'no-cache' })
        if (!res || !res.ok) return
        if (url === '/index.html') await navC.put(new URL(url, self.location.origin), res)
        else await assetC.put(new URL(url, self.location.origin), res)
      }))
    } catch {}
    self.skipWaiting()
  })())
})

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    /* buang cache versi lama, pertahankan bucket v2, klaim semua klien */
    const keep = new Set([NAV, ASSET, MEDIA, EXT])
    const ks = await caches.keys()
    await Promise.all(ks.filter(k => !keep.has(k)).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') { self.skipWaiting(); return }
  if (e.data && e.data.type === 'PREFETCH' && Array.isArray(e.data.urls)) {
    e.waitUntil((async () => {
      for (const raw of e.data.urls.slice(0, 8)) {
        try {
          const u = new URL(raw, self.location.origin)
          if (u.origin !== self.location.origin) continue
          const bucket = /\.html$/i.test(u.pathname) ? NAV : ASSET
          const c = await caches.open(bucket)
          if (await c.match(u, { ignoreVary: true })) continue
          const res = await fetch(u)
          if (res && res.ok) await put(bucket, u, res)
        } catch {}
      }
    })())
  }
})

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url)
  if (req.method !== 'GET') return                             // POST/PUT: selalu ke server

  /* --- aset eksternal terverifikasi: font Google & avatar karakter --- */
  if (u.origin !== location.origin) {
    if (isExtFont(u)) {
      const immutableFont = u.hostname === 'fonts.gstatic.com'
      e.respondWith((async () => {
        const hit = await staleWhileRevalidate(req, EXT, { revalidate: !immutableFont })
        if (hit) { trimCache(EXT, MAX_EXT).catch(() => {}); return hit }
        try { const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) return put(EXT, req, res); return res } catch {}
        return new Response('', { status: 504 })
      })())
      return
    }
    if (isExtAvatar(u)) {
      e.respondWith((async () => {
        const hit = await staleWhileRevalidate(req, EXT, { revalidate: true })
        if (hit) { trimCache(EXT, MAX_EXT).catch(() => {}); return hit }
        try { const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) return put(EXT, req, res); return res } catch {}
        return new Response('', { status: 504 })
      })())
      return
    }
    return
  }

  if (u.pathname === '/api/' || u.pathname.startsWith('/api/')) return  // data API: selalu segar

  /* --- navigasi halaman: network-first (timeout 1.2s -> fallback cache) agar deploy baru langsung tampil --- */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const key = navKey(u)
      const c = await caches.open(NAV)
      const hit = await c.match(key, { ignoreVary: true })
      const net = fetch(key, { cache: 'no-cache', redirect: 'follow' })
        .then(res => res && res.ok ? put(NAV, key, res) : null)
        .catch(() => null)
      if (hit) {
        const fast = await Promise.race([net, new Promise(r => setTimeout(() => r(null), 1200))])
        if (fast) return fast
        net.catch(() => {})
        return hit
      }
      const fresh = await net
      if (fresh) return fresh
      return offlineDoc('Tidak ada koneksi', 'Halaman ini belum pernah dibuka di perangkat ini,<br>jadi belum ada yang bisa ditampilkan.')
    })())
    return
  }

  /* --- aset lokal & media --- */
  const immutable = u.pathname.startsWith('/media/')
  const name = immutable ? MEDIA : ASSET
  if (!immutable && !isAsset(u)) return
  e.respondWith((async () => {
    const hit = await staleWhileRevalidate(req, name, { revalidate: !immutable })
    if (hit) { if (!immutable) trimCache(name, MAX_ASSET).catch(() => {}); return hit }
    try { const res = await fetch(req); if (res && res.ok) return put(name, req, res); return res } catch {}
    return new Response('', { status: 504, statusText: 'Offline' })
  })())
})
