/* ===== spa-nav.js: HOST PERSISTEN — halaman Catur jadi overlay iframe TANPA reload =====
   Masalah lama: kartu Catur memuat dokumen baru (location.href -> /games/chess) = dokumen host
   diganti seluruhnya -> elemen <audio> musik (dan seluruh konteks JS) hancur bersama dokumen
   -> musik berhenti setiap pindah halaman. mubridge lama hanya menyimpan posisi lalu memutar
   ulang (workaround), bukan musik yang benar-benar tanpa putus.

   Solusi (lihat juga chess-page.js bawah):
   - index.html tetap sebagai HOST PERSISTEN: audio + music.js + mubridge hidup selama situs
     terbuka. Tidak pernah dibongkar.
   - Klik kartu Catur -> SPA_NAV.open('/games/chess'): halaman chess.html dimuat di IFRAME
     fullscreen same-origin DI ATAS host (position:fixed). Host tidak pernah reload -> audio
     terus berjalan tanpa putus.
   - URL & riwayat browser tetap benar: entri riwayat milik jendela HOST (bukan iframe):
     tiap sub-halaman catur = satu pushState di host, back/forward dimainkan host ke iframe
     lewat window.__SPA_SET (same-origin, langsung panggil fungsi).
   - Tautan yang KELUAR dari keluarga catur (mis. "Semua game" -> /games) di-intersep host
     (click listener di dokumen iframe): overlay disembunyikan, aplikasi utama kembali tampil
     TANPA reload, alamat dirapikan lewat replaceState + popstate sintetis untuk router.js.
   - Musik tetap bisa dikontrol dari dalam overlay: mubridge.js termuat di chess.html juga,
     jadi window.MUB + BroadcastChannel 'mubridge' otomatis tersambung ke pemilik audio host.
   Dimuat di index.html SEBELUM router.js: listener popstate spa-nav harus terpasang lebih
   dulu supaya bisa memilah peristiwa riwayat overlay (stopImmediatePropagation) vs aplikasi. */

(() => {
'use strict'
if (window.__SPA_NAV) return                 // sudah terpasang (dimuat dua kali = aman)

/* keluarga alamat yang dijawab chess.html oleh server (lihat lib/app.js) — alamat baru
   (/games/chess/solo, /games/chess/multiplayer/<kode>, dst.) DAN alamat lama
   (/games/solo, /games/multiplayer, dst.) supaya tautan/undangan lama tetap dibuka sebagai overlay */
const FAM = /^\/games\/(?:chess(?:\/(?:solo|practice|multiplayer(?:\/[\w-]{1,12})?))?|solo|practice|multiplayer(?:\/[\w-]{1,12})?)\/?$/
const SUBTITLE = {
  '/games/chess': 'Catur',
  '/games/chess/solo': 'Catur · Solo', '/games/solo': 'Catur · Solo',
  '/games/chess/multiplayer': 'Catur · Multiplayer', '/games/multiplayer': 'Catur · Multiplayer',
  '/games/chess/practice': 'Catur · Practice', '/games/practice': 'Catur · Practice'
}
const titleOf = p => (SUBTITLE[p] || 'Catur') + ' · neyhra chat'
window.__SPA_FAM = FAM   // dibaca router.js: alamat catur = urusan overlay, router jangan memprosesnya

/* CSS overlay: iframe menutup seluruh layar; host #app cukup visibility:hidden
   (BUKAN display:none — keduanya tidak menghentikan audio; visibility lebih ringan) */
const st = document.createElement('style')
st.textContent =
  '#spa-ov{position:fixed;inset:0;z-index:90;width:100%;height:100%;border:0;display:block;background:var(--bg,#fff);opacity:0;transform:scale(.988);transition:opacity .24s cubic-bezier(.22,1,.36,1),transform .26s cubic-bezier(.22,1,.36,1);will-change:opacity,transform}' +
  '#spa-ov.spa-in{opacity:1;transform:none}' +
  '#spa-ov[hidden]{display:none!important}' +
  'body.spa-ov-on #app{visibility:hidden}'
document.head.appendChild(st)

let f = null            // elemen iframe overlay (sekali dibuat, disembunyikan saat kembali ke aplikasi)
let path = null         // alamat catur yang aktif di riwayat HOST
let want = null         // alamat catur yang diminta untuk iframe (diingat untuk jaring pengaman di bawah)
let homeTitle = null    // judul jendela host sebelum overlay dibuka

const overlay = () => !!(f && !f.hidden)
let hideT = 0
const show = () => { clearTimeout(hideT); f.hidden = false; requestAnimationFrame(() => { f.classList.add('spa-in'); document.body.classList.add('spa-ov-on') }) }
const hide = () => { if (!f) return; clearTimeout(hideT); document.body.classList.remove('spa-ov-on'); f.classList.remove('spa-in'); if (homeTitle) document.title = homeTitle; hideT = setTimeout(() => { if (f && !f.classList.contains('spa-in')) f.hidden = true }, 240) }

/* intersep tautan di dalam dokumen iframe (same-origin): tautan keluar keluarga catur
   = kembali ke aplikasi host TANPA reload; tautan data-go sudah di-preventDefault oleh
   chess-page.js sendiri (defaultPrevented -> diabaikan di sini) */
function hook(fr) {
  try {
    const doc = fr.contentDocument
    if (!doc || doc.__spaHooked) return
    doc.__spaHooked = 1
    doc.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]')
      if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      if (a.target === '_blank' || a.hasAttribute('download')) return
      const href = a.getAttribute('href') || ''
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || /^(https?|javascript|tel):/i.test(href)) return
      const u = new URL(href, location.href)
      if (u.origin !== location.origin) return
      e.preventDefault()
      hostNav(u.pathname + u.search)
    })
  } catch { }
}

function ensure(src) {
  if (f) return f
  f = document.createElement('iframe')
  f.id = 'spa-ov'
  f.title = 'Catur'
  if (src) f.src = src
  homeTitle = document.title
  document.body.appendChild(f)
  f.addEventListener('load', () => {           /* mirror judul + pasang intersep tiap kali iframe dimuat */
    try { document.title = (f.contentDocument && f.contentDocument.title) || titleOf(want || path || '/games/chess') } catch { }
    hook(f)
    /* jaring pengaman: bila yang termuat di alamat catur BUKAN chess.html (mis. aturan SPA fallback
       hosting menangkap /games/chess/* dan menyajikan index.html), muat file catur langsung lalu
       set layarnya — supaya overlay tetap halaman Catur, bukan aplikasi yang bersarang di iframe. */
    const direct = /\/chess\.html(\?|#|$)/.test(String(f.src || ''))
    if (want && !direct && !(f.contentWindow && f.contentWindow.__SPA_SET)) f.src = '/chess.html'
    else if (want && direct && f.contentWindow && f.contentWindow.__SPA_SET) {
      try { f.contentWindow.__SPA_SET(want) } catch { }
      setTimeout(() => { try { document.title = (f.contentDocument && f.contentDocument.title) || titleOf(want) } catch { } }, 60) // judul layar sudah tahu alamatnya
    } else if (want && !direct && f.contentWindow && f.contentWindow.__SPA_SET) {
      /* open() dipanggil ketika iframe masih memuat alamat lama (host sudah pindah ke alamat baru):
         samakan layarnya sekarang tanpa muat ulang — tanpa ini host dan iframe bisa tidak sinkron */
      try { const ip = String(f.contentWindow.location.pathname).replace(/\/+$/, '') || '/'; if (ip !== want) f.contentWindow.__SPA_SET(want) } catch { }
    }
  })
  return f
}

/* entri riwayat host untuk alamat catur */
function push(p, replace) {
  path = p
  history[replace ? 'replaceState' : 'pushState']({ spa: 1, p }, '', p)
  document.title = titleOf(p)
}

/* ===== API publik (dipakai games.js: kartu Catur -> SPA_NAV.open) ===== */
function open(p, initial) {
  if (!FAM.test(p)) { location.href = p; return }          // bukan keluarga catur: muat seperti biasa
  const fr = ensure(p)
  want = p
  if (!fr.src && (!fr.contentWindow || !fr.contentWindow.__SPA_SET)) fr.src = p
  else if (fr.contentWindow && fr.contentWindow.__SPA_SET) { try { fr.contentWindow.__SPA_SET(p) } catch { fr.src = p } }
  show()
  push(p, !!initial)                                        // initial (muat ulang di alamat catur): ganti entri, jangan menumpuk riwayat
}
window.SPA_NAV = { open, close: () => { hide(); if (path) { history.back() } }, nav: p => hostNav(p) }

/* ===== tautan keluar dari overlay -> kembali ke aplikasi host tanpa reload ===== */
function hostNav(p) {
  if (!FAM.test(p)) {
    hide()
    /* entri overlay diganti menjadi alamat aplikasi (riwayat tetap masuk akal:
       kembali = layar aplikasi sebelumnya), lalu router.js menggambar layarnya
       lewat popstate sintetis (isTrusted=false -> diabaikan handler ini) */
    history.replaceState(null, '', p)
    setTimeout(() => { try { dispatchEvent(new PopStateEvent('popstate', { state: null })) } catch { } }, 0)
    return
  }
  open(p)                                                    // tautan sesama halaman catur: tetap overlay
}

/* ===== sub-halaman catur dari dalam iframe (chess-page.js go() -> postMessage) ===== */
addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return
  const d = e.data
  if (d.__spaNav && FAM.test(d.__spaNav)) {
    const same = d.__spaNav === path && !d.force       // sama dengan sub-halaman aktif: cukup pastikan tampil
    if (!same) push(d.__spaNav, !!d.r)
    e.source && e.source.postMessage({ __spaSet: d.__spaNav }, location.origin)   // balas: minta iframe pindah layar sendiri (tanpa reload)
  }
})

/* ===== riwayat browser: back/forward =====
   Terpasang SEBELUM router.js (spa-nav.js lebih dulu di index.html) supaya entri overlay
   bisa dipilah: alamat catur = urusan overlay (router.js tidak boleh ikut campur);
   alamat aplikasi = biarkan router.js memproses sendiri. */
addEventListener('popstate', e => {
  if (!e.isTrusted || !f) return                // popstate sintetis (dari hostNav) / tanpa overlay: bukan urusan ini
  if (e.state && e.state.spa) {                 // maju/mundur menuju entri halaman catur
    e.stopImmediatePropagation()                // router.js tidak boleh menganggapnya alamat aplikasi
    show()
    path = e.state.p || '/games/chess'
    if (f.contentWindow && f.contentWindow.__SPA_SET) { try { f.contentWindow.__SPA_SET(path) } catch { f.src = path } }
    else f.src = path
    document.title = titleOf(path)
  } else if (overlay()) {
    hide()                                      // mundur melewati entri overlay -> aplikasi host lagi
    /* TIDAK dihentikan: router.js memproses popstate yang sama untuk layar aplikasi */
  }
})

/* ===== muat ulang / alamat langsung: dokumen host termuat di alamat catur =====
   Bila index.html disajikan di alamat catur (mis. aturan SPA fallback hosting, atau refresh ketika
   URL sedang /games/chess/*), JANGAN jatuh ke layar aplikasi — buka overlay Catur pada alamat itu lagi.
   router.js ikut diam untuk alamat catur (lihat __SPA_FAM di atas). Hanya di jendela paling atas
   (bukan iframe), supaya tidak bersarang bila hosting memang salah menyajikan index.html. */
const BOOT = location.pathname.replace(/\/+$/, '') || '/'
if (window.parent === window && FAM.test(BOOT) && BOOT !== '/games') open(BOOT, true)
})();
