/* ===== Halaman Masuk / Daftar (layar penuh) + pilih username =====
   Dimuat setelah semua tab, sebelum router.js. Dipanggil lewat openLogin() dari halaman yang butuh akun (Profil, Bonus, Minigame, Toko, Chat Global, Skrip).
   Tampilan: halaman penuh yang menutupi seluruh #app (tanpa rail navigasi). Desktop: form Masuk di kiri; pindah ke Daftar = form bergeser ke kanan
   dan panel brand bergeser ke kiri. Mobile: tab Masuk | Daftar. Tombol "Beranda" menutup halaman dan membuka Beranda. Alamat: /login (router.js).
   Memakai global index.html: $, store, atok, aApi, authGo, initAcct, setA, Shell (let/const/function global, akses langsung).
   Google: Google Identity Services (token ID dikirim ke /api/auth/google atau /api/auth/google/link, diverifikasi server di lib/google.js).
   Tombol Google hanya muncul kalau server punya env GOOGLE_CLIENT_ID (dibaca dari /api/auth/config).
   WhatsApp: overlay 2 langkah. (1) kode negara (+62) dan nomor di dua kotak terpisah — angka 0 di depan tidak bisa diketik dan hilang kalau ditempel;
   (2) kode 6 angka, satu angka per kotak (bisa ditempel / isi otomatis). POST /api/auth/wa/request lalu /api/auth/wa, lib/walogin.js. Overlay yang sama dipakai
   untuk menautkan nomor di Pengaturan > Akun (mode 'link': wa/request lalu wa/link).
   Tombol WhatsApp hanya muncul kalau server punya WASEND_URL + WASEND_KEY (dibaca dari /api/auth/wa/config).
   API global: openLogin() | openLogin('register') | openLogin(2) (pilih username), closeLogin(), isLoginOpen(). */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const app = $('app');

const I = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  phone: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/></svg>',
  user: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>',
  lock: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/></svg>',
  at: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.4a2.6 2.6 0 005.2 0V12a8.8 8.8 0 10-3.4 6.9"/></svg>',
  eye: '<svg class="see" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><svg class="off" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A9.7 9.7 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4M6.7 6.7A17 17 0 002 12s3.6 7 10 7c1.5 0 2.9-.3 4.1-.8M9.9 9.9a3 3 0 004.2 4.2"/></svg>',
};
const waLogo = () => '<img class="lwi" src="/whatsapp.svg" alt="" width="24" height="24" draggable="false">'; // logo = file public/whatsapp.svg
let waN = 0;
const pwField = (id, label, auto, ph) => `<label class="lfld"><span>${label}</span><div class="lin pw">${I.lock}<input id="${id}" type="password" autocomplete="${auto}" maxlength="100" placeholder="${ph}"><button class="leye" type="button" data-eye="${id}" aria-label="Tampilkan password" aria-pressed="false">${I.eye}</button></div></label>`;

const page = document.createElement('div');
page.id = 'lpage'; page.className = 'hide'; page.dataset.mode = 'login';
page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Masuk');
page.innerHTML = `
<button class="lback" id="lback" type="button" aria-label="Kembali ke beranda">${I.back}<span class="lb-short">Beranda</span><span class="lb-long">Kembali ke beranda</span></button>

<aside class="lbrand" aria-hidden="false">
  <div class="lb-in">
    <div class="lb-logo"><img src="/icon.svg" alt="" draggable="false"><span>Neyhra Chat</span></div>
    <div class="lb-mob lm-login"><h2>Selamat datang kembali</h2><p>Lanjutkan obrolanmu di mana saja.</p></div>
    <div class="lb-mob lm-reg"><h2>Buat akunmu</h2><p>Gratis, dan obrolanmu ikut tersimpan.</p></div>
    <div class="lb-mob lm-name"><h2>Satu langkah lagi</h2><p>Pilih username untuk akunmu.</p></div>
    <div class="lb-stage">
      <div class="lb-copy lb-to-reg">
        <h2>Baru di Neyhra Chat?</h2>
        <p>Buat akun gratis. Obrolan, coin, dan bonus harianmu tersimpan dan ikut ke perangkat mana pun.</p>
        <button class="lb-cta" id="lctareg" type="button">Daftar sekarang ${I.arrow}</button>
      </div>
      <div class="lb-copy lb-to-login">
        <h2>Sudah punya akun?</h2>
        <p>Masuk untuk melanjutkan obrolan, klaim bonus, dan lihat peringkatmu.</p>
        <button class="lb-cta" id="lctalogin" type="button">Masuk ${I.arrow}</button>
      </div>
      <div class="lb-bubbles" aria-hidden="true">
        <div class="lbb">Kamu datang lagi! Aku udah nungguin dari tadi~</div>
        <div class="lbb me">Maaf telat, ada yang mau aku ceritain nih</div>
        <div class="lbb">Ayo, cerita aja. Aku dengerin.</div>
      </div>
    </div>
  </div>
</aside>

<section class="lform">
  <div class="ltabs" role="tablist" aria-label="Masuk atau daftar">
    <button type="button" role="tab" data-go="login">Masuk</button>
    <button type="button" role="tab" data-go="register">Daftar</button>
  </div>
  <div class="lf-scroll" id="lscroll"><div class="lf-wrap">

    <form class="lf lf-login" id="lstep1" novalidate>
      <h1>Masuk</h1>
      <p class="lsub">Masuk untuk memakai profil, bonus, coin, dan memindahkan obrolan ke perangkat lain.</p>
      <div id="lgwrap" class="lgw hide"><div id="lgbtn" class="lgb"></div><div class="lor"><span>atau pakai username</span></div></div>
      <label class="lfld first"><span>Username</span><div class="lin">${I.user}<input id="auser" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="username kamu"></div></label>
      ${pwField('apass', 'Password', 'current-password', 'password kamu')}
      <button class="lprimary" id="alogin" type="submit"><i class="sp"></i><span>Masuk</span></button>
      <div class="lwwrap hide" data-wawrap><div class="lor"><span>atau</span></div><button class="lwa" type="button" data-wa>${waLogo()}<span>Lanjut dengan WhatsApp</span></button></div>
      <p id="lstat" class="lstat" role="status" aria-live="polite"></p>
      <p class="lswap">Belum punya akun? <button type="button" data-go="register">Daftar</button></p>
    </form>

    <form class="lf lf-reg" id="lreg" novalidate>
      <h1>Daftar</h1>
      <p class="lsub">Buat akun gratis supaya obrolan, coin, dan bonusmu tersimpan dan ikut ke perangkat lain.</p>
      <div id="rgwrap" class="lgw hide"><div id="rgbtn" class="lgb"></div><div class="lor"><span>atau buat dengan username</span></div></div>
      <label class="lfld first"><span>Username</span><div class="lin">${I.at}<input id="ruser" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="pilih username"></div><p class="lhint">3-20 karakter: huruf, angka, titik, strip, atau garis bawah.</p></label>
      ${pwField('rpass', 'Password', 'new-password', 'minimal 6 karakter')}
      ${pwField('rpass2', 'Ulangi password', 'new-password', 'ketik lagi passwordnya')}
      <button class="lprimary" id="rdo" type="submit"><i class="sp"></i><span>Buat akun</span></button>
      <div class="lwwrap hide" data-wawrap><div class="lor"><span>atau</span></div><button class="lwa" type="button" data-wa>${waLogo()}<span>Lanjut dengan WhatsApp</span></button></div>
      <p id="rstat" class="lstat" role="status" aria-live="polite"></p>
      <p class="lswap">Sudah punya akun? <button type="button" data-go="login">Masuk</button></p>
    </form>

    <form class="lf lf-name" id="lstep2" novalidate>
      <h1>Pilih username</h1>
      <p class="lsub">Akunmu sudah dibuat. Pilih username unik (3-20 karakter: huruf, angka, titik, strip, garis bawah). Ini tidak bisa diganti lagi, nama tampilan tetap bisa diubah di Profil.</p>
      <label class="lfld first"><span>Username</span><div class="lin">${I.at}<input id="lun" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="username" enterkeyhint="done"></div></label>
      <button class="lprimary" id="lunok" type="submit"><i class="sp"></i><span>Simpan</span></button>
      <button class="llink" id="lunskip" type="button">Lewati dulu</button>
      <p id="lstat2" class="lstat" role="status" aria-live="polite"></p>
    </form>

  </div></div>
</section>`;
app.append(page);

const f1 = $('lstep1'), f2 = $('lreg'), f3 = $('lstep2');
const forms = { login: f1, register: f2, username: f3 };
const say = (id, t, err) => { const el = $(id); el.textContent = t || ''; el.classList.toggle('err', !!err); };
const mkUi = (form, statId) => ({ set: (t, e) => say(statId, t, e), busy: on => form.classList.toggle('sbusy', on), ok: r => { if (!(r && r.needUsername)) close(); } }); /* ok: dipanggil authGo begitu login sukses — halaman menutup sendiri, sinkron lanjut di belakang layar (akun Google baru tetap dibuka untuk langkah pilih username) */
const uiLogin = mkUi(f1, 'lstat'), uiReg = mkUi(f2, 'rstat');
const uiCur = () => (mode === 'register' ? uiReg : uiLogin);
const isOpen = () => !page.classList.contains('hide');
const hover = () => matchMedia('(hover:hover)').matches;
const USER_RE = /^[a-z0-9_.-]{3,20}$/i;
const TITLES = { login: 'Masuk', register: 'Daftar', username: 'Pilih username' };
let mode = 'login', lastFocus = null, inerted = [];

/* ---------- mode: login | register | username ---------- */
function setMode(m, instant) {
  if (!forms[m]) m = 'login';
  const was = mode; mode = m;
  page.dataset.mode = m;
  page.setAttribute('aria-label', TITLES[m]);
  page.querySelectorAll('.ltabs [data-go]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.go === m)));
  $('lscroll').scrollTop = 0;
  if (m !== was || instant) {
    say('lstat', ''); say('rstat', ''); say('lstat2', '');
    for (const k in forms) forms[k].classList.remove('sbusy');
  }
  if (m === 'username') { say('lstat2', ''); setTimeout(() => { if (mode === 'username') $('lun').focus(); }, instant ? 60 : 520); }
  else if (hover() && isOpen()) setTimeout(() => { if (mode === m) $(m === 'login' ? 'auser' : 'ruser').focus(); }, instant ? 60 : 650);
  if (isOpen()) { paintGoogle(); paintWa(); }
}

/* seluruh isi #app lain dibuat inert selama halaman terbuka: Tab tidak menembus ke rail/chat di belakang */
function lock(on) {
  if (on) { inerted = [...app.children].filter(el => el !== page && !el.inert); inerted.forEach(el => { el.inert = true; }); }
  else { inerted.forEach(el => { el.inert = false; }); inerted = []; }
}
function open(n) {
  if (typeof atok !== 'undefined' && atok && n !== 2) return; // sudah masuk
  const first = !isOpen();
  if (first) lastFocus = document.activeElement;
  setMode(n === 2 ? 'username' : n === 'register' ? 'register' : 'login', true);
  page.classList.remove('hide');
  app.classList.add('login-open'); // dibaca router.js (alamat /login)
  if (first) lock(true);
  paintWa(); // tombol WhatsApp (config server dicek sekali, lalu di-cache)
  if (n === 2) say('lstat2', '');
}
function close(opts) {
  if (!isOpen()) return;
  page.classList.add('hide');
  app.classList.remove('login-open');
  lock(false);
  wsClose({ noFocus: true });
  for (const id of ['apass', 'rpass', 'rpass2']) { const el = $(id); el.value = ''; el.type = 'password'; }
  page.querySelectorAll('.leye').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
  if (!(opts && opts.noFocus)) { try { if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus(); } catch {} }
}
function home() { // tombol "Beranda": tutup halaman, lalu tampilkan Beranda
  if (mode === 'username') { $('lunskip').click(); return; } // akun sudah ada: cukup lewati pilih username
  close({ noFocus: true });
  try { if (window.Shell && Shell.setTab) Shell.setTab('home'); } catch {}
}
window.openLogin = n => open(n === 2 ? 2 : n === 'register' ? 'register' : 1);
window.closeLogin = () => close();
window.isLoginOpen = isOpen;

/* ---------- pindah Masuk <-> Daftar ---------- */
page.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => setMode(b.dataset.go); });
$('lctareg').onclick = () => setMode('register');
$('lctalogin').onclick = () => setMode('login');
$('lback').onclick = home;

/* tombol mata (lihat/sembunyikan password) */
page.addEventListener('click', e => {
  const b = e.target.closest('.leye'); if (!b) return;
  const inp = $(b.dataset.eye), on = inp.type === 'password';
  inp.type = on ? 'text' : 'password'; b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Sembunyikan password' : 'Tampilkan password');
  inp.focus();
});

/* ---------- Masuk ---------- */
f1.addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('auser').value.trim(), password = $('apass').value;
  if (!username || !password) { uiLogin.set('Isi username dan password dulu.', true); return; }
  const r = await authGo('login', { username, password }, uiLogin);
  if (r) { $('apass').value = ''; if (!(r.needUsername)) close(); }
});
$('auser').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('apass').value) { e.preventDefault(); $('apass').focus(); } });

/* ---------- Daftar ---------- */
f2.addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('ruser').value.trim(), password = $('rpass').value, again = $('rpass2').value;
  if (!username || !password) { uiReg.set('Isi username dan password dulu.', true); return; }
  if (!USER_RE.test(username)) { uiReg.set('Username 3-20 karakter: huruf, angka, titik, strip, atau garis bawah.', true); $('ruser').focus(); return; }
  if (password.length < 6) { uiReg.set('Password minimal 6 karakter.', true); $('rpass').focus(); return; }
  if (password !== again) { uiReg.set('Password dan ulangi password belum sama.', true); $('rpass2').focus(); return; }
  const r = await authGo('register', { username, password }, uiReg);
  if (r) { $('rpass').value = ''; $('rpass2').value = ''; if (!(r.needUsername)) close(); }
});
$('ruser').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('rpass').value) { e.preventDefault(); $('rpass').focus(); } });

/* ---------- username (setelah daftar lewat Google) ---------- */
const skipKey = 'unskip';
async function saveName() {
  const username = $('lun').value.trim();
  if (!username) { say('lstat2', 'Isi username dulu.', true); return; }
  f3.classList.add('sbusy'); say('lstat2', 'Menyimpan…');
  try {
    const r = await aApi('username', { username });
    store.set('gu', r.username || null);
    await initAcct();
    close();
  } catch (e) { say('lstat2', e.message, true); }
  f3.classList.remove('sbusy');
}
f3.addEventListener('submit', e => { e.preventDefault(); saveName(); });
$('lunskip').onclick = () => { try { sessionStorage.setItem(skipKey, '1'); } catch {} close(); };

/* ---------- Esc = kembali ---------- */
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (W.open) { e.preventDefault(); e.stopImmediatePropagation(); if (!W.busy) wsClose(); return; } /* overlay WhatsApp ditutup dulu, halaman login tetap */
  if (isOpen()) { e.preventDefault(); e.stopImmediatePropagation(); home(); }
}, true);

/* ---------- WhatsApp: overlay (kode negara + nomor) -> kode 6 kotak -> masuk / tautkan ---------- */
let waOn = null;
async function waEnabled() { /* config server dicek sekali lalu di-cache; gagal jaringan = null (coba lagi nanti) */
  waOn = false; // Login WhatsApp dihapus
  return waOn;
}
async function paintWa() { /* tombol WhatsApp hanya tampil kalau server mengaktifkannya */
  const on = await waEnabled(); if (on === null) return;
  page.querySelectorAll('[data-wawrap]').forEach(w => w.classList.toggle('hide', !on));
}

const CC = { '62': 'Indonesia', '60': 'Malaysia', '65': 'Singapura', '673': 'Brunei', '63': 'Filipina', '66': 'Thailand', '84': 'Vietnam', '91': 'India', '92': 'Pakistan', '880': 'Bangladesh', '81': 'Jepang', '82': 'Korea Selatan', '86': 'Tiongkok', '852': 'Hong Kong', '886': 'Taiwan', '61': 'Australia', '64': 'Selandia Baru', '44': 'Inggris', '49': 'Jerman', '33': 'Prancis', '31': 'Belanda', '39': 'Italia', '34': 'Spanyol', '90': 'Turki', '966': 'Arab Saudi', '971': 'Uni Emirat Arab', '974': 'Qatar', '20': 'Mesir', '27': 'Afrika Selatan', '55': 'Brasil', '52': 'Meksiko', '7': 'Rusia', '1': 'AS / Kanada' };
const digits = v => String(v == null ? '' : v).replace(/\D/g, '');
const cleanNum = v => digits(v).replace(/^0+/, '').slice(0, 13); /* angka 0 di depan selalu dibuang */
const cleanCc = v => digits(v).replace(/^0+/, '').slice(0, 4);
const grp = d => [d.slice(0, 3), d.slice(3, 7), d.slice(7)].filter(Boolean).join(' ');
const ccOf = d => { for (const n of [3, 2, 1]) if (CC[d.slice(0, n)]) return d.slice(0, n); return ''; };

const W = { el: null, open: false, mode: 'login', step: 'phone', busy: false, cc: '', num: '', phone: '', timer: 0, opener: null, lastErr: false };
const wq = s => W.el.querySelector(s);
const wsBoxes = () => [...W.el.querySelectorAll('.wsh-d')];
const wsCode = () => wsBoxes().map(b => digits(b.value)).join('');
const wsStat = (t, err) => { const s = wq('#wstat'); s.textContent = t || ''; s.classList.toggle('err', !!err); };
const wsBusy = on => { W.busy = on; wq('.wsh-card').classList.toggle('sbusy', on); };

function wsBuild() {
  if (W.el) return;
  const el = document.createElement('div');
  el.id = 'wsheet'; el.className = 'wsh hide';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'wsh-t1');
  el.innerHTML = `
<div class="wsh-back" data-wsx></div>
<div class="wsh-card" data-step="phone">
  <div class="wsh-grab" aria-hidden="true"><i></i></div>
  <button class="wsh-ib wsh-bk" id="wbk" type="button" aria-label="Ganti nomor">${I.back}</button>
  <button class="wsh-ib wsh-x" type="button" data-wsx aria-label="Tutup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  <div class="wsh-body">
    <section class="wsh-pane wsh-p1">
      <div class="wsh-badge">${waLogo()}</div>
      <h2 id="wsh-t1">Masuk dengan WhatsApp</h2>
      <p class="wsh-sub" id="wsub"></p>
      <div class="wsh-phone">
        <label class="wsh-f wsh-cc"><span class="wsh-l">Kode</span><div class="wsh-box"><b aria-hidden="true">+</b><input id="wcc" type="text" inputmode="numeric" autocomplete="tel-country-code" maxlength="4" value="62" spellcheck="false" aria-label="Kode negara"></div></label>
        <label class="wsh-f wsh-num"><span class="wsh-l">Nomor WhatsApp</span><div class="wsh-box"><input id="wnum" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="852 1234 5678" enterkeyhint="send" spellcheck="false" aria-describedby="wshint"></div></label>
      </div>
      <p class="wsh-hint" id="wshint"></p>
      <button class="lprimary" id="wsend" type="button" disabled><i class="sp"></i><span>Kirim kode</span></button>
    </section>
    <section class="wsh-pane wsh-p2">
      <div class="wsh-badge">${waLogo()}</div>
      <h2 id="wsh-t2">Masukkan kode</h2>
      <p class="wsh-sub" id="wsentto"></p>
      <div class="wsh-otp" id="wotp" role="group" aria-label="Kode verifikasi 6 angka">${[0, 1, 2, 3, 4, 5].map(i => (i === 3 ? '<i class="wsh-dash" aria-hidden="true"></i>' : '') + `<input class="wsh-d" type="text" inputmode="numeric" autocomplete="${i ? 'off' : 'one-time-code'}" spellcheck="false" aria-label="Angka ${i + 1} dari 6">`).join('')}</div>
      <button class="lprimary" id="wverify" type="button"><i class="sp"></i><span>Verifikasi dan masuk</span></button>
      <div class="wsh-row"><button class="llink" id="wresend" type="button">Kirim ulang kode</button><span class="wsh-dot" aria-hidden="true">·</span><button class="llink" id="wchange" type="button">Ganti nomor</button></div>
    </section>
  </div>
  <p class="lstat" id="wstat" role="status" aria-live="polite"></p>
</div>`;
  document.body.append(el); W.el = el;
  wsWire();
}

/* hint + status tombol "Kirim kode" (true kalau nomor sudah layak dikirim) */
function wsPaint() {
  const c = cleanCc(wq('#wcc').value), n = cleanNum(wq('#wnum').value), tot = c.length + n.length;
  const ok = c.length > 0 && n.length >= 6 && tot >= 8 && tot <= 15;
  wq('#wsend').disabled = !ok;
  const h = wq('#wshint'); h.classList.toggle('ok', ok);
  h.textContent = !c ? 'Isi kode negara dulu, mis. 62 untuk Indonesia.'
    : !n ? (CC[c] ? CC[c] + ' · ' : '') + 'Tulis nomor tanpa angka 0 di depan.'
    : tot > 15 ? 'Nomor terlalu panjang.'
    : ok ? 'Kode dikirim ke WhatsApp +' + c + ' ' + grp(n)
    : 'Nomor masih terlalu pendek.';
  return ok;
}
function wsNumSet(raw, caretDigits) { /* isi kolom nomor: buang 0 di depan, rapikan spasi, jaga posisi kursor */
  const num = wq('#wnum'); num.value = grp(cleanNum(raw));
  if (caretDigits != null && document.activeElement === num) {
    let pos = 0, seen = 0; const v = num.value;
    while (pos < v.length && seen < caretDigits) { if (/\d/.test(v[pos])) seen++; pos++; }
    num.setSelectionRange(pos, pos);
  }
  wsPaint();
}
function wsPaste(text, fromCc) { /* tempel nomor utuh: 0852…, 62852…, +62 852…, +60 12… → kode negara & nomor terpisah, 0 depan hilang */
  const t = String(text || '').trim(), cc = wq('#wcc');
  let d = digits(t);
  if (fromCc && d.length <= 4) { cc.value = cleanCc(d); wsPaint(); return; }
  let c = cleanCc(cc.value), n;
  const intl = /^(\+|00)/.test(t);
  if (/^00/.test(t)) d = d.slice(2);
  if (intl) { const k = ccOf(d); if (k) { c = k; n = d.slice(k.length); } else if (c && d.startsWith(c)) n = d.slice(c.length); else n = d; }
  else if (d.startsWith('0')) n = d;
  else if (c === '62' && d.startsWith('62')) n = d.slice(2);
  else if (c.length >= 2 && d.startsWith(c) && d.length - c.length >= 7) n = d.slice(c.length);
  else n = d;
  cc.value = c; wsNumSet(n); wq('#wnum').focus(); wsPaint();
}

function wsWire() {
  const el = W.el, cc = wq('#wcc'), num = wq('#wnum'), card = wq('.wsh-card');
  el.querySelectorAll('[data-wsx]').forEach(b => { b.onclick = () => { if (!W.busy) wsClose(); }; });
  wq('#wbk').onclick = () => wsShow('phone');
  wq('#wchange').onclick = () => wsShow('phone');
  wq('#wsend').onclick = wsRequest;
  wq('#wverify').onclick = wsVerify;
  wq('#wresend').onclick = () => { if (W.phone) wsRequest(); };

  /* kode negara: hanya angka, tidak bisa diawali 0 */
  cc.addEventListener('beforeinput', e => {
    if (e.inputType && e.inputType.startsWith('insert') && e.data != null && !e.isComposing) {
      if (!/^\d+$/.test(e.data) || (e.data[0] === '0' && digits(cc.value.slice(0, cc.selectionStart)).length === 0)) e.preventDefault();
    }
  });
  cc.addEventListener('input', () => { cc.value = cleanCc(cc.value); wsPaint(); });
  cc.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); num.focus(); } });
  cc.addEventListener('paste', e => { e.preventDefault(); wsPaste((e.clipboardData || window.clipboardData).getData('text'), true); });

  /* nomor: angka 0 di depan tidak bisa diketik; kalau ditempel, 0-nya langsung hilang */
  num.addEventListener('beforeinput', e => {
    if (e.inputType && e.inputType.startsWith('insert') && e.data != null && !e.isComposing) {
      if (!/^\d+$/.test(e.data)) { e.preventDefault(); return; }
      if (e.data[0] === '0' && digits(num.value.slice(0, num.selectionStart)).length === 0) e.preventDefault();
    }
  });
  num.addEventListener('input', () => {
    const before = digits(num.value.slice(0, num.selectionStart)).length;
    const raw = digits(num.value), lead = raw.length - raw.replace(/^0+/, '').length;
    wsNumSet(num.value, Math.max(0, before - lead));
  });
  num.addEventListener('keydown', e => {
    const s = num.selectionStart;
    if (e.key === 'Enter') { e.preventDefault(); if (wsPaint()) wsRequest(); }
    else if (s === num.selectionEnd && e.key === 'Backspace' && s > 0 && num.value[s - 1] === ' ') num.setSelectionRange(s - 1, s - 1); /* spasi otomatis dilewati */
    else if (s === num.selectionEnd && e.key === 'Delete' && num.value[s] === ' ') num.setSelectionRange(s + 1, s + 1);
  });
  num.addEventListener('paste', e => { e.preventDefault(); wsPaste((e.clipboardData || window.clipboardData).getData('text')); });

  /* kode verifikasi: satu angka per kotak */
  const bs = wsBoxes();
  const mark = () => { bs.forEach(b => b.classList.toggle('f', !!b.value)); wq('#wotp').classList.remove('err'); };
  const auto = () => setTimeout(() => { if (W.open && W.step === 'code' && !W.busy && wsCode().length === 6) wsVerify(); }, 140);
  const put = (i, ch) => { bs[i].value = ch; mark(); if (i < 5) bs[i + 1].focus(); auto(); };
  const fill = (start, str) => { /* tempel / isi otomatis dari keyboard: sebar ke kotak-kotak berikutnya */
    let i = start; for (const ch of str) { if (i > 5) break; bs[i++].value = ch; }
    mark(); const k = Math.min(i, 5); bs[k].focus(); bs[k].select(); auto();
  };
  bs.forEach((b, i) => {
    b.addEventListener('focus', () => b.select());
    b.addEventListener('beforeinput', e => {
      if (e.inputType === 'deleteContentBackward' && !b.value && i > 0) { e.preventDefault(); bs[i - 1].value = ''; mark(); bs[i - 1].focus(); }
    });
    b.addEventListener('input', e => {
      const d = digits(b.value);
      if (!d) { b.value = ''; mark(); return; }
      if (d.length === 1) { put(i, d); return; }
      if (e.inputType === 'insertText' && /^\d$/.test(e.data || '')) { put(i, e.data); return; }
      fill(d.length >= 6 ? 0 : i, d);
    });
    b.addEventListener('keydown', e => {
      const k = e.key;
      if (/^\d$/.test(k) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); put(i, k); }
      else if (k === 'Backspace') { e.preventDefault(); if (b.value) { b.value = ''; mark(); } else if (i > 0) { bs[i - 1].value = ''; mark(); bs[i - 1].focus(); } }
      else if (k === 'ArrowLeft' && i > 0) { e.preventDefault(); bs[i - 1].focus(); }
      else if (k === 'ArrowRight' && i < 5) { e.preventDefault(); bs[i + 1].focus(); }
      else if (k === 'Enter') { e.preventDefault(); wsVerify(); }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); /* huruf & simbol tidak masuk */
    });
    b.addEventListener('paste', e => {
      e.preventDefault(); const d = digits((e.clipboardData || window.clipboardData).getData('text'));
      if (d) fill(d.length >= 6 ? 0 : i, d);
    });
  });

  /* Tab tidak keluar dari overlay */
  el.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('button:not([disabled]),input')].filter(x => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });

  /* HP: tarik gagang ke bawah untuk menutup; keyboard virtual mengangkat sheet */
  const g = wq('.wsh-grab'); let y0 = null;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; try { g.setPointerCapture(e.pointerId); } catch {} card.style.transition = 'none'; });
  g.addEventListener('pointermove', e => { if (y0 != null) card.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)'; });
  const end = e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; card.style.transition = ''; card.style.transform = ''; if (dy > 90 && !W.busy) wsClose(); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  if (window.visualViewport) {
    const vv = window.visualViewport, k = () => el.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
    vv.addEventListener('resize', k); vv.addEventListener('scroll', k);
  }
}

const fmtCd = s => { /* 45 dtk / 4 mnt 30 dtk / 2 j 15 mnt — akurat, bukan dibulatkan kasar */
  s = Math.max(0, Math.ceil(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), d = s % 60;
  if (h) return h + ' j ' + (m ? m + ' mnt' : '').trim();
  if (m) return m + ' mnt ' + (d ? d + ' dtk' : '').trim();
  return d + ' dtk';
};
function wsCount(sec) { /* hitung mundur tombol "Kirim ulang kode" — akurat terhadap waktu nyata,
                          bukan jumlah tick interval (biar tidak melenceng saat tab di-background) */
  clearInterval(W.timer);
  const b = wq('#wresend');
  const end = Date.now() + Math.max(0, Math.round(sec) || 0) * 1000;
  const paint = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    b.disabled = left > 0;
    b.textContent = left > 0 ? `Kirim ulang kode (${fmtCd(left)})` : 'Kirim ulang kode';
    if (left <= 0) { clearInterval(W.timer); }
  };
  paint(); W.timer = setInterval(paint, 1000);
}
function wsShow(step) {
  W.step = step; wq('.wsh-card').dataset.step = step;
  W.el.setAttribute('aria-labelledby', step === 'phone' ? 'wsh-t1' : 'wsh-t2');
  wsStat('');
  if (step === 'code') {
    wq('#wsentto').textContent = 'Kami kirim 6 angka ke WhatsApp +' + W.cc + ' ' + grp(W.num) + '. Berlaku 5 menit.';
    wsBoxes().forEach(b => { b.value = ''; b.classList.remove('f'); }); wq('#wotp').classList.remove('err');
    setTimeout(() => { if (W.open && W.step === 'code') wsBoxes()[0].focus(); }, 380);
  } else {
    clearInterval(W.timer);
    setTimeout(() => { if (W.open && W.step === 'phone') wq('#wnum').focus(); }, 380);
  }
}
function wsOpen(mode) {
  wsBuild(); if (W.open) return;
  W.open = true; W.mode = mode === 'link' ? 'link' : 'login'; W.opener = document.activeElement; W.phone = '';
  const link = W.mode === 'link';
  wq('#wsh-t1').textContent = link ? 'Hubungkan WhatsApp' : 'Masuk dengan WhatsApp';
  wq('#wsub').textContent = link ? 'Kami kirim kode verifikasi 6 angka ke chat WhatsApp itu. Setelah terhubung, kamu bisa masuk ke akun ini lewat nomor tersebut.' : 'Kami kirim kode verifikasi 6 angka ke chat WhatsApp-mu. Belum punya akun? Akun dibuat otomatis.';
  wq('#wverify span').textContent = link ? 'Hubungkan' : 'Verifikasi dan masuk';
  wsBusy(false); wsShow('phone'); wsPaint();
  W.el.classList.remove('hide'); void W.el.offsetWidth; W.el.classList.add('on');
  app.inert = true;
}
function wsClose(o) {
  if (!W.el || !W.open) return;
  W.open = false; clearInterval(W.timer); wsBusy(false);
  const el = W.el; el.classList.remove('on'); setTimeout(() => { if (!W.open) el.classList.add('hide'); }, 340);
  app.inert = false;
  wq('#wcc').value = '62'; wq('#wnum').value = ''; W.phone = W.cc = W.num = '';
  wsBoxes().forEach(b => { b.value = ''; b.classList.remove('f'); });
  if (!(o && o.noFocus)) { try { const f = W.opener; if (f && f.focus && document.contains(f) && f.getClientRects().length) f.focus(); } catch {} }
}
function wsFail(msg) { /* kode salah: getar, kosongkan kotak, fokus ke kotak pertama */
  if (msg) wsStat(msg, true);
  wq('#wotp').classList.add('err');
  setTimeout(() => { if (!W.open || W.step !== 'code') return; wsBoxes().forEach(b => { b.value = ''; b.classList.remove('f'); }); wq('#wotp').classList.remove('err'); wsBoxes()[0].focus(); }, 480);
}

async function wsRequest() {
  if (W.busy || !wsPaint()) return;
  const c = cleanCc(wq('#wcc').value), n = cleanNum(wq('#wnum').value), phone = c + n;
  wsBusy(true); wsStat('Mengirim kode ke WhatsApp…');
  const go = () => { W.cc = c; W.num = n; W.phone = phone; wsShow('code'); };
  try {
    const r = await aApi('wa/request', { phone });
    go(); wsCount(r.resendIn || 60);
  } catch (e) {
    // 429 = cooldown bertingkat server (30 dtk -> 5 mnt -> 30 mnt -> 8 jam). Sisa detik datang
    // di e.cooldown (dibaca dari body JSON oleh post()) — fallback regex pesan kalau field tidak ada.
    const m = /(\d+)\s*detik/.exec(e.message || '');
    const cd = e.cooldown || e.resendIn || (m ? +m[1] : 0);
    if (e.status === 429 && cd > 0) {
      go(); wsCount(cd);
      wsStat(cd > 300 ? 'Batas keamanan per nomor: kode berikutnya bisa diminta dalam ' + fmtCd(cd) + '.' : 'Kode sebelumnya masih berlaku — tunggu ' + fmtCd(cd) + ' untuk minta yang baru.');
    }
    else wsStat(e.message, true);
  }
  wsBusy(false);
}
async function wsVerify() {
  if (W.busy) return;
  const code = wsCode();
  if (code.length !== 6) { wsStat('Masukkan 6 angka kode dari WhatsApp.', true); const bs = wsBoxes(); (bs.find(b => !b.value) || bs[5]).focus(); return; }
  wsBusy(true);
  if (W.mode === 'link') { /* Pengaturan > Akun: tautkan nomor ke akun yang sedang masuk */
    wsStat('Menghubungkan WhatsApp…');
    try {
      const r = await aApi('wa/link', { phone: W.phone, code });
      wsClose(); await initAcct();
      setA('WhatsApp (' + (r.phone || 'nomormu') + ') terhubung. Sekarang kamu bisa masuk dengan WhatsApp ke akun ini.');
    } catch (e) { wsBusy(false); wsFail(e.message); }
    return;
  }
  W.lastErr = false;
  const ui = { set: (t, e) => { W.lastErr = !!e; wsStat(t, e); }, busy: wsBusy, ok: x => { wsClose({ noFocus: true }); if (!(x && x.needUsername)) close(); } };
  const r = await authGo('wa', { phone: W.phone, code }, ui);
  if (!r) { wsBusy(false); wsFail(); return; }
  welcomeToast(r);
  if (r.needUsername) { open(2); try { sessionStorage.removeItem(skipKey); } catch {} } /* akun baru: pilih username (overlay & halaman sudah ditutup oleh ui.ok) */
}
page.querySelectorAll('[data-wa]').forEach(b => { b.onclick = () => wsOpen('login'); });

/* ---------- Google ---------- */
let gcid = null, gisP = null, gInit = false;
async function clientId() {
  if (gcid !== null) return gcid;
  try { gcid = (await (await fetch('/api/auth/config')).json()).google || ''; } catch { gcid = ''; return ''; }
  return gcid;
}
function loadGis() {
  return gisP ??= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = res; s.onerror = () => { gisP = null; rej(new Error('gis')); };
    document.head.append(s);
  });
}
async function gisReady() {
  const id = await clientId(); if (!id) return false;
  try { await loadGis(); } catch { return false; }
  if (!window.google || !google.accounts || !google.accounts.id) return false;
  if (!gInit) { google.accounts.id.initialize({ client_id: id, callback: onCredential, use_fedcm_for_prompt: true }); gInit = true; }
  return true;
}
const dark = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
function drawBtn(el, text) {
  el.textContent = '';
  const w = Math.max(200, Math.min(380, Math.round(el.parentElement.clientWidth || el.clientWidth || 300)));
  google.accounts.id.renderButton(el, { type: 'standard', theme: dark() ? 'filled_black' : 'outline', size: 'large', text, shape: 'pill', width: w, logo_alignment: 'left' });
}
async function paintGoogle() {
  const ok = await gisReady();
  $('lgwrap').classList.toggle('hide', !ok);
  $('rgwrap').classList.toggle('hide', !ok);
  if (ok && isOpen() && mode !== 'username') { drawBtn($('lgbtn'), 'continue_with'); drawBtn($('rgbtn'), 'signup_with'); }
}
/* Satu callback untuk dua keperluan: belum masuk (atok kosong) = login/daftar, sudah masuk = tautkan ke akun ini. */
async function onCredential(resp) {
  const credential = resp && resp.credential; if (!credential) return;
  if (typeof atok !== 'undefined' && atok) return link(credential);
  const r = await authGo('google', { credential }, uiCur());
  if (!r) return;
  if (r.needUsername) { open(2); try { sessionStorage.removeItem(skipKey); } catch {} } /* halaman sudah ditutup oleh ui.ok untuk yang tidak perlu username */
}

/* ---------- Pengaturan: hubungkan / lepas Google (akun lama) ---------- */
async function link(credential) {
  setA('Menghubungkan Google…');
  try {
    const r = await aApi('google/link', { credential });
    await initAcct();
    setA('Google (' + (r.email || 'akun') + ') terhubung. Sekarang kamu bisa masuk dengan Google ke akun ini.');
  } catch (e) { setA(e.message, true); }
}
async function paintLink() {
  const row = $('grow'); if (!row) return;
  const g = window.__gacct;
  if (!atok || !g) { row.classList.add('hide'); return; }
  const id = await clientId();
  if (!id) { row.classList.add('hide'); return; }
  row.classList.remove('hide');
  $('gtxt').textContent = g.linked ? (g.email || 'Terhubung') : 'Belum terhubung';
  $('gunl').classList.toggle('hide', !(g.linked && g.hasPassword));
  const holder = $('gbtn');
  if (g.linked) { holder.textContent = ''; return; }
  if (await gisReady() && !holder.firstChild) drawBtn(holder, 'signin_with');
}
$('gunl').onclick = async () => {
  if (!confirm('Lepas Google dari akun ini? Kamu tetap bisa masuk dengan username dan password.')) return;
  try { await aApi('google/unlink'); await initAcct(); setA('Google dilepas dari akun ini.'); } catch (e) { setA(e.message, true); }
};

/* ---------- Pengaturan: hubungkan / lepas WhatsApp (akun lama) — pakai overlay yang sama (mode 'link') ---------- */
async function paintWaRow() { /* baris tampil untuk semua akun yang sedang masuk; kalau server belum diaktifkan, tampil keterangannya (bukan menghilang) */
  const row = $('wrow'); if (!row) return;
  const g = window.__gacct;
  if (!atok || !g || !g.wa) { row.classList.add('hide'); return; }
  row.classList.remove('hide');
  const on = await waEnabled(), linked = g.wa.linked;
  row.title = on === false ? 'Isi WASEND_URL dan WASEND_KEY di .env server lalu mulai ulang.' : '';
  $('wtxt').textContent = on === false ? 'Belum aktif di server' : on === null ? 'Server tidak terjangkau' : linked ? (g.wa.phone || 'Terhubung') : 'Belum terhubung';
  $('wunl').classList.toggle('hide', !(on && linked));
  $('wlink').classList.toggle('hide', !(on && !linked));
}
$('wlopen').onclick = () => wsOpen('link');
window.openWaLink = () => wsOpen('link'); // dipakai tools.js: tool yang butuh nomor WhatsApp tertaut (mis. Kirim Video)
$('wunl').onclick = async () => {
  if (!confirm('Lepas WhatsApp dari akun ini? Kamu tetap bisa masuk dengan cara lain.')) return;
  try { await aApi('wa/unlink'); await initAcct(); setA('WhatsApp dilepas dari akun ini.'); } catch (e) { setA(e.message, true); }
};

/* ---------- reaksi status akun ---------- */
addEventListener('acct', () => {
  paintLink(); paintWaRow();
  const g = window.__gacct;
  if (g && g.pendingName && !isOpen()) { // login Google sebelumnya belum memilih username (mis. halaman dimuat ulang)
    let skipped = false; try { skipped = !!sessionStorage.getItem(skipKey); } catch {}
    if (!skipped) open(2);
  } else if (g && !g.pendingName && mode === 'username' && isOpen()) close();
});
if (window.__acctSeen) paintWaRow(); /* acct sudah terjadi sebelum file ini dimuat */
})();
