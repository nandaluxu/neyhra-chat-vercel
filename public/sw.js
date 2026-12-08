/* ===== sw.js: Service Worker — aset & dokumen tetap hidup tanpa internet =====
   Tujuan (lihat juga tombol "Segarkan aplikasi" di Pengaturan yang menghapus semuanya ini):
   1. Navigasi (buka/refresh halaman) dijawab DARI CACHE dulu -> situs terasa instan di koneksi
      lambat, lalu versi terbaru diambil di belakang layar (stale-while-revalidate) untuk
      kunjungan berikutnya. Semua alamat SPA (/games, /profile, dst.) berbagi SATU salinan
      index.html; keluarga /games/chess* berbagi SATU salinan chess.html.
   2. Aset statis (js/css/svg/png/ogg/mp3/font) sama: tampil dari cache, diperbarui di belakang.
      /media/* (unggahan, nama file unik) di-cache permanen (immutable).
   3. /api/* TIDAK PERNAH di-cache: data selalu segar dari server; kegagalan jaringan
      ditangani tampilannya masing-masing (cache localStorage data penting di index.html).
   Versi baru sw.js -> skipWaiting supaya langsung aktif tanpa menunggu tab ditutup. */

const VERSION = 'neyhra-sw-1'
const NAV = 'nav'      // dokumen: index.html + chess.html + music.html
const ASSET = 'asset'  // js/css/svg/png/ogg/mp3/woff2 + lainnya
const MEDIA = 'media'  // /media/* (nama file unik per unggahan, aman permanen)
const MAX_ASSET = 260  // batas jumlah entri cache aset (buang yang paling lama tak dipakai)

const CHESS_FAM = /^\/games\/(?:chess(?:\/(?:solo|practice|multiplayer(?:\/[\w-]{1,12})?))?|solo|practice|multiplayer(?:\/[\w-]{1,12})?)\/?$/

const lastUse = new Map()   // url -> waktu terakhir dipakai (untuk trim LRU)
const touch = k => lastUse.set(k, Date.now())

/* dokumen SPA: semua alamat aplikasi = index.html; keluarga catur = chess.html; dokumen .html lain (music.html) = dirinya sendiri */
const navKey = u => {
  const p = u.pathname.replace(/\/+$/, '') || '/'
  if (p === '/chess.html' || CHESS_FAM.test(p)) return new URL('/chess.html', u)
  if (/\.html$/i.test(p)) return u
  return new URL('/index.html', u)
}

const isAsset = u => /\.(?:js|mjs|css|svg|png|jpe?g|webp|gif|ico|ogg|mp3|wav|woff2?|ttf|json)$/i.test(u.pathname)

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
  try { const c = await caches.open(name); await c.put(req, res.clone()); touch(req.url) } catch {}
  return res
}

/* cache -> tampil sekarang; jaringan -> perbarui cache untuk nanti */
async function staleWhileRevalidate(req, name, { revalidate = true } = {}) {
  const c = await caches.open(name)
  const hit = await c.match(req, { ignoreVary: true })
  if (hit) touch(req.url)
  if (!revalidate) return hit || null
  const net = fetch(req).then(res => res && res.ok ? put(name, req, res) : null).catch(() => null)
  if (hit) { net.catch(() => {}); return hit }        // instan; pembaruan jalan di belakang
  const fresh = await net
  return fresh || null
}

self.addEventListener('install', () => { self.skipWaiting() })

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    /* buang cache versi lama (nama lain dari skema ini), klaim semua klien */
    const ks = await caches.keys()
    await Promise.all(ks.filter(k => k !== NAV && k !== ASSET && k !== MEDIA).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting() })

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url)
  if (u.origin !== location.origin) return                    // font Google dll.: urusan HTTP cache browser
  if (req.method !== 'GET') return                             // POST/PUT: selalu ke server
  if (u.pathname === '/api/' || u.pathname.startsWith('/api/')) return  // data: selalu segar

  /* --- navigasi halaman: cache dulu (instan), perbarui di belakang --- */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const key = navKey(u)                                   // /games, /profile, dst. -> salinan index.html
      const c = await caches.open(NAV)
      const hit = await c.match(key, { ignoreVary: true })
      const net = fetch(key, { redirect: 'follow' })
        .then(res => res && res.ok ? put(NAV, key, res) : null)
        .catch(() => null)
      if (hit) { net.catch(() => {}); return hit }
      const fresh = await net
      if (fresh) return fresh
      /* tidak ada salinan & offline: halaman sederhana dengan tombol coba lagi */
      return offlineDoc('Tidak ada koneksi', 'Halaman ini belum pernah dibuka di perangkat ini,<br>jadi belum ada yang bisa ditampilkan.')
    })())
    return
  }

  /* --- aset & media --- */
  const immutable = u.pathname.startsWith('/media/')
  const name = immutable ? MEDIA : ASSET
  if (!immutable && !isAsset(u)) return                        // lainnya: jaringan biasa
  e.respondWith((async () => {
    const hit = await staleWhileRevalidate(req, name, { revalidate: !immutable })
    if (hit) { if (!immutable) trimCache(name, MAX_ASSET).catch(() => {}); return hit }
    try { const res = await fetch(req); if (res && res.ok) return put(name, req, res); return res } catch {}
    return new Response('', { status: 504, statusText: 'Offline' })
  })())
})
