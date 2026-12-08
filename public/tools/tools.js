/* ===== Tab Tools: hub + pemuat tool =====
   Dimuat setelah shell.js, sebelum router.js. Isi tab ini (#tlbody) dibuat di sini; tiap tool hidup di foldernya sendiri:
     public/tools/<id>/<id>.js   dan   public/tools/<id>/<id>.css   (hanya diunduh saat tool pertama kali dibuka)

   Menambah tool baru (cukup 2 langkah, index.html tidak perlu disentuh):
     1. Tambah satu entri di LIST di bawah  { id, title, desc, icon, css, js, need? }
        need:'wa' = tool terkunci sampai akun login DAN sudah menautkan nomor WhatsApp (lihat gateOf); server tetap memeriksa sendiri.
     2. Di <id>.js panggil  Tools.register('<id>', { mount(host, ctx) {...}, unmount() {...} })
        host = elemen kosong tempat tool menggambar UI; ctx = { toast, post, chars, store } (lihat catatan di bawah).
   Alamat: /tools (daftar) dan /tools/<id> (tool terbuka); router.js memakai Tools.path() dan Tools.open(id).

   ctx meminjam global index.html (let/const/function di script klasik bisa diakses langsung):
     toast(teks), post(url, body, headers) (lempar Error dengan .status kalau gagal), allChars (daftar karakter), store.get/set. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const app = $('app'), body = $('tlbody');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const WA_LOGO = '<img src="/whatsapp.svg" alt="" draggable="false">' // file public/whatsapp.svg

const LIST = [
  { id: 'voice', title: 'AI Voice', desc: 'Ketik teks, pilih karakter dan suaranya, langsung jadi audio.',
    icon: '<path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3z"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    css: '/tools/voice/voice.css', js: '/tools/voice/voice.js' },
  // ↑ tool berikutnya ditambah di sini
];

const impls = {}                 // id -> { mount, unmount } (diisi lewat Tools.register)
const loading = {}               // id -> Promise (cache pemuatan aset)
let curId = null, mounted = null, seq = 0, lastTab = app.dataset.tab

const ctx = () => ({
  toast: t => toast(t),
  post: (u, b, h) => post(u, b, h),
  chars: () => (typeof allChars !== 'undefined' ? allChars : []),
  store
})

const LOCK = '<path d="M7 11V8a5 5 0 0110 0v3"/><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M12 15.5v2"/>'
// null = boleh dibuka. Selain itu alasan terkunci: 'login' | 'link' | 'wait' (status akun belum termuat)
function gateOf(def) {
  if (!def || def.need !== 'wa') return null
  if (typeof atok !== 'string' || !atok) return 'login'
  const g = window.__gacct
  if (!g) return 'wait'
  return g.wa && g.wa.linked ? null : 'link'
}
const LOCKMSG = {
  login: ['Masuk dulu', 'Fitur ini hanya untuk akun yang sudah masuk dan menautkan nomor WhatsApp.', 'Masuk', 'login'],
  link: ['Tautkan WhatsApp dulu', 'Tool ini baru bisa dibuka setelah nomor WhatsApp ditautkan ke akunmu. Hasilnya otomatis dikirim ke nomor yang kamu tautkan.', 'Tautkan WhatsApp', 'link'],
  wait: ['Memeriksa akun…', 'Sebentar, status akunmu sedang dicek.', 'Coba lagi', 'retry']
}
function lockedView(def, k) {
  const m = LOCKMSG[k]
  body.innerHTML = `<div class="tl-head"><button class="tl-back" type="button" aria-label="Kembali ke Tools"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${esc(def.title)}</h1></div>
    <div class="tl-lock" data-lock="${k}"><span class="ic">${WA_LOGO}</span><b>${m[0]}</b><p>${m[1]}</p><button class="tl-btn pri" type="button" data-lockact="${m[3]}">${m[2]}</button></div>`
  $('tools').scrollTop = 0
}
const paintLocks = () => body.querySelectorAll('.tl-card[data-id]').forEach(b => b.classList.toggle('lock', !!gateOf(LIST.find(t => t.id === b.dataset.id))))

function load(def) {
  return loading[def.id] || (loading[def.id] = new Promise((ok, no) => {
    if (def.css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = def.css; document.head.append(l) }
    const s = document.createElement('script'); s.src = def.js
    s.onload = () => (impls[def.id] ? ok() : no(new Error('Tool tidak mendaftar')))
    s.onerror = () => no(new Error('Gagal memuat'))
    document.head.append(s)
  }).catch(e => { delete loading[def.id]; throw e }))
}

function unmountCur() {
  if (mounted) { try { impls[mounted.id]?.unmount?.() } catch {} mounted = null }
}

function hub() {
  unmountCur(); curId = null; delete app.dataset.tool; seq++
  body.innerHTML = `<div class="tl-top"><h1>Tools</h1><p class="tl-sub">Alat bantu kecil di luar obrolan.</p></div>
    <div class="tl-grid">${LIST.map(t => `<button class="tl-card" type="button" data-id="${esc(t.id)}">${t.need ? `<span class="lk"><svg viewBox="0 0 24 24">${LOCK}</svg></span>` : ''}<span class="ic"><svg viewBox="0 0 24 24">${t.icon}</svg></span><b>${esc(t.title)}</b><span class="d">${esc(t.desc)}</span></button>`).join('')}
    <div class="tl-card soon"><span class="ic"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span><b>Segera hadir</b><span class="d">Tool lain menyusul.</span></div></div>`
  $('tools').scrollTop = 0; paintLocks()
}

async function open(id) {
  const def = LIST.find(t => t.id === id)
  if (!def) { if (curId || !body.children.length) hub(); return }
  if (curId === id && mounted) return
  unmountCur(); curId = id; app.dataset.tool = id
  const my = ++seq
  const gk = gateOf(def)
  if (gk) { lockedView(def, gk); return } // terkunci: aset tool tidak diunduh sama sekali
  body.innerHTML = `<div class="tl-head"><button class="tl-back" type="button" aria-label="Kembali ke Tools"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${esc(def.title)}</h1></div><div id="tlhost"><p class="tl-load">Memuat…</p></div>`
  $('tools').scrollTop = 0
  try {
    await load(def)
    if (my !== seq) return // sudah pindah ke layar lain selagi memuat
    const host = $('tlhost'); host.textContent = ''
    impls[id].mount(host, ctx()); mounted = def
  } catch (e) {
    if (my !== seq) return
    $('tlhost').innerHTML = `<div class="tl-err">Tool gagal dimuat. Periksa koneksi lalu coba lagi.<br><button class="tl-btn" type="button" data-retry="${esc(id)}">Coba lagi</button></div>`
  }
}

body.addEventListener('click', e => {
  const card = e.target.closest('.tl-card[data-id]'); if (card) return open(card.dataset.id)
  if (e.target.closest('.tl-back')) return hub()
  const la = e.target.closest('[data-lockact]')
  if (la) {
    const a = la.dataset.lockact
    if (a === 'login') { if (typeof openLogin === 'function') openLogin() }
    else if (a === 'link') { if (typeof openWaLink === 'function') openWaLink() }
    else if (typeof initAcct === 'function') initAcct()
    return
  }
  const r = e.target.closest('[data-retry]'); if (r) { curId = null; open(r.dataset.retry) }
})

// klik "Tools" di navbar saat sudah di tab ini = kembali ke daftar
window.addEventListener('shell:tab', e => {
  const t = e.detail
  if (t === 'tools' && lastTab === 'tools' && curId) hub()
  lastTab = t
})

// status akun berubah (masuk/keluar, tautkan/lepas WhatsApp): kunci / buka tool yang butuh nomor tertaut
window.addEventListener('acct', () => {
  if (!curId) { paintLocks(); return }
  const def = LIST.find(t => t.id === curId)
  if (!def || !def.need) return
  const gk = gateOf(def), shown = body.querySelector('.tl-lock')?.dataset.lock || null
  if (gk === shown && (gk || mounted)) return // tidak ada perubahan
  curId = null; open(def.id) // terkunci -> tampil panel kunci; terbuka -> muat tool
})

window.Tools = {
  register(id, impl) { impls[id] = impl },
  open: id => open(id),
  path: () => (curId ? '/tools/' + curId : '/tools'),
  cur: () => curId
}
hub()
})()
