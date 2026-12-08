/* ===== friends-panel.js: panel Teman (kanan) di beranda Catur (public/chess.html) =====
   Hanya UI. Backend: lib/friends.js (POST /api/auth/fr/*). Memakai window.post & window.atok dari chess-shim.js.
   - Presence + undangan lewat long-poll /fr/sync (sync = heartbeat juga). Loop jalan selama login & tab terlihat.
   - Undangan masuk/keluar butuh data lawan (fromView/toView) -> diambil dari /fr/list kalau daftar undangan berubah. */
(() => {
'use strict';
const app = document.getElementById('app'), host = document.querySelector('.chub-top');
if (!app || !host) return;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (path, body) => (await window.post('/api/auth/fr/' + path, body || {})).json();
const authed = () => !!window.atok;
const ICON_USERS = '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 5a3.5 3.5 0 010 6.6M17.5 14.7c2.3.7 3.8 2.5 4 5.3"/></svg>';
const ICON_LINK = '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>';

/* ---------- DOM ---------- */
const tog = document.createElement('button');
tog.type = 'button'; tog.className = 'fr-tog'; tog.id = 'frTog';
tog.setAttribute('aria-expanded', 'false'); tog.setAttribute('aria-controls', 'frP');
tog.innerHTML = ICON_USERS + '<span>Teman</span><span class="fr-badge" id="frBadge" hidden></span>';
host.appendChild(tog);

const scrim = document.createElement('div'); scrim.className = 'fr-scrim';
const panel = document.createElement('aside');
panel.className = 'fr-panel'; panel.id = 'frP'; panel.setAttribute('aria-label', 'Teman'); panel.setAttribute('aria-hidden', 'true');
panel.innerHTML = '<div class="fr-hd"><div><h2>Teman</h2><small id="frSub"></small></div>'
  + '<button type="button" class="fr-x" id="frX" aria-label="Tutup panel teman"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
  + '<div class="fr-body" id="frBody"></div>';
app.append(scrim, panel);
const body = panel.querySelector('#frBody'), badge = tog.querySelector('#frBadge'), sub = panel.querySelector('#frSub');

/* ---------- state ---------- */
const S = { friends: [], incoming: [], outgoing: [], link: null, msg: '', msgCls: '', busy: false, confirmRm: '', sig: '' };
let open = false;
try { open = localStorage.getItem('frOpen') === '1' && matchMedia('(min-width:1100px)').matches; } catch {}

function setOpen(v) {
  open = !!v;
  panel.classList.toggle('open', open); scrim.classList.toggle('open', open);
  app.classList.toggle('fr-open', open);
  tog.setAttribute('aria-expanded', String(open)); panel.setAttribute('aria-hidden', String(!open));
  try { localStorage.setItem('frOpen', open ? '1' : '0'); } catch {}
  if (open) { render(); if (authed()) refresh(); }
}
tog.addEventListener('click', () => setOpen(!open));
scrim.addEventListener('click', () => setOpen(false));
panel.querySelector('#frX').addEventListener('click', () => setOpen(false));
addEventListener('keydown', e => { if (e.key === 'Escape' && open) { setOpen(false); tog.focus(); } });

/* ---------- render ---------- */
const avatar = (v, on) => '<span class="fr-av">' + (v && v.avatar ? '<img src="' + esc(v.avatar) + '" alt="" loading="lazy">' : esc(((v && (v.name || v.username)) || '?').trim().charAt(0)))
  + (on == null ? '' : '<i class="' + (on ? 'on' : '') + '" title="' + (on ? 'Online' : 'Offline') + '"></i>') + '</span>';
const nm = v => '<span class="fr-nm"><b>' + esc(v ? v.name : '?') + '</b><small>@' + esc(v ? v.username : '') + '</small></span>';

function paintBadge() {
  const n = S.incoming.length;
  badge.textContent = n > 9 ? '9+' : String(n || ''); badge.hidden = !n;
  const on = S.friends.filter(f => f.online).length;
  sub.textContent = authed() ? (S.friends.length ? on + ' dari ' + S.friends.length + ' teman online' : 'Belum ada teman') : '';
}

function render() {
  paintBadge();
  if (!authed()) {
    body.innerHTML = '<div class="fr-gate"><p>Masuk dulu untuk menambah teman dan mengundang mereka main catur.</p>'
      + '<a href="/login?next=' + encodeURIComponent(location.pathname + location.search) + '">Masuk</a></div>';
    return;
  }
  const keep = body.querySelector('#frU'), val = keep ? keep.value : '', had = keep && document.activeElement === keep;
  let h = '<div class="fr-h" style="margin-top:4px">Undang teman</div>'
    + '<div class="fr-inv"><input id="frU" type="text" placeholder="username teman" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="20" aria-label="Username teman">'
    + '<button type="button" class="fr-btn" id="frSend"' + (S.busy ? ' disabled' : '') + '>Undang</button></div>'
    + '<button type="button" class="fr-btn ghost fr-link" id="frMk"' + (S.busy ? ' disabled' : '') + '>' + ICON_LINK + 'Buat link undangan</button>'
    + '<div class="fr-msg ' + S.msgCls + '" id="frMsg" role="status">' + esc(S.msg) + '</div>';
  if (S.link) {
    h += '<div class="fr-lk"><code>' + esc(S.link.full) + '</code><div class="row">'
      + '<button type="button" class="fr-btn sm" id="frCopy">Salin</button>'
      + '<button type="button" class="fr-btn sm ghost" id="frWa">WhatsApp</button>'
      + (navigator.share ? '<button type="button" class="fr-btn sm ghost" id="frShare">Bagikan</button>' : '')
      + '<button type="button" class="fr-btn sm ghost" id="frRev">Matikan</button></div>'
      + '<small>Sekali pakai · berlaku ' + esc(S.link.hours) + ' jam</small></div>';
  }
  if (S.incoming.length) {
    h += '<div class="fr-h">Permintaan masuk <b>' + S.incoming.length + '</b></div>';
    for (const x of S.incoming) h += '<div class="fr-row">' + avatar(x.fromView) + nm(x.fromView)
      + '<span class="fr-act"><button type="button" class="fr-btn sm" data-ac="accept" data-id="' + esc(x.id) + '">Terima</button>'
      + '<button type="button" class="fr-btn sm ghost" data-ac="decline" data-id="' + esc(x.id) + '">Tolak</button></span></div>';
  }
  if (S.outgoing.length) {
    h += '<div class="fr-h">Menunggu jawaban <b>' + S.outgoing.length + '</b></div>';
    for (const x of S.outgoing) h += '<div class="fr-row">' + avatar(x.toView) + nm(x.toView)
      + '<span class="fr-act"><button type="button" class="fr-btn sm ghost" data-ac="cancel" data-id="' + esc(x.id) + '">Batal</button></span></div>';
  }
  h += '<div class="fr-h">Daftar teman <b>' + S.friends.length + '</b></div>';
  if (!S.friends.length) h += '<div class="fr-empty">Belum ada teman. Undang lewat username atau bagikan link ke WhatsApp.</div>';
  const fs = [...S.friends].sort((a, b) => (b.online - a.online) || String(a.name).localeCompare(String(b.name)));
  for (const f of fs) {
    const ask = S.confirmRm === f.username;
    h += '<div class="fr-row">' + avatar(f, !!f.online) + nm(f)
      + '<span class="fr-act"><button type="button" class="fr-btn sm ghost' + (ask ? ' danger' : '') + '" data-ac="remove" data-un="' + esc(f.username) + '">' + (ask ? 'Yakin?' : 'Hapus') + '</button></span></div>';
  }
  body.innerHTML = h;
  const u = body.querySelector('#frU'); u.value = val; if (had) u.focus();
}

function say(msg, cls) { S.msg = msg || ''; S.msgCls = cls || ''; const m = body.querySelector('#frMsg'); if (m) { m.textContent = S.msg; m.className = 'fr-msg ' + S.msgCls; } }

/* ---------- aksi ---------- */
async function run(fn) {
  if (S.busy) return; S.busy = true; render();
  try { await fn(); } catch (e) { say(e.message || 'Gagal terhubung', 'err'); }
  S.busy = false; render();
}
const fullUrl = l => location.origin + l.url;

body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'frU') { e.preventDefault(); body.querySelector('#frSend').click(); } });
body.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'frSend') {
    const un = body.querySelector('#frU').value.trim().replace(/^@/, '').toLowerCase();
    if (!un) return say('Isi username temanmu dulu.', 'err');
    return run(async () => { await api('invite', { username: un }); say('Undangan terkirim ke @' + un + '.', 'ok'); body.querySelector('#frU').value = ''; await refresh(); });
  }
  if (b.id === 'frMk') return run(async () => {
    const j = await api('link', { hours: 24 });
    S.link = { token: j.token, hours: j.hours, full: fullUrl(j), wa: String(j.waText || '').replace('{URL}', fullUrl(j)) };
    say('Link dibuat. Kirim ke temanmu.', 'ok');
  });
  if (b.id === 'frCopy') { navigator.clipboard.writeText(S.link.full).then(() => say('Link disalin.', 'ok'), () => say('Gagal menyalin, salin manual dari kotak.', 'err')); return; }
  if (b.id === 'frWa') { window.open('https://wa.me/?text=' + encodeURIComponent(S.link.wa), '_blank', 'noopener'); return; }
  if (b.id === 'frShare') { navigator.share({ text: S.link.wa }).catch(() => {}); return; }
  if (b.id === 'frRev') return run(async () => { await api('link/revoke', { token: S.link.token }); S.link = null; say('Link dimatikan.', 'ok'); });
  const ac = b.dataset.ac; if (!ac) return;
  if (ac === 'remove') {
    if (S.confirmRm !== b.dataset.un) { S.confirmRm = b.dataset.un; render(); setTimeout(() => { if (S.confirmRm === b.dataset.un) { S.confirmRm = ''; render(); } }, 3000); return; }
    const un = S.confirmRm; S.confirmRm = '';
    return run(async () => { await api('remove', { username: un }); say('@' + un + ' dihapus dari teman.', 'ok'); await refresh(); });
  }
  const id = b.dataset.id;
  run(async () => { await api(ac, { id }); say(ac === 'accept' ? 'Sekarang kalian berteman.' : ac === 'decline' ? 'Permintaan ditolak.' : 'Undangan dibatalkan.', 'ok'); await refresh(); });
});

/* ---------- data: list + long-poll sync ---------- */
const sigOf = (inc, out) => inc.map(x => x.id).sort().join() + '|' + out.map(x => x.id).sort().join();
async function refresh() {
  const j = await api('list');
  S.friends = j.friends || []; S.incoming = j.incoming || []; S.outgoing = j.outgoing || [];
  S.sig = sigOf(S.incoming, S.outgoing);
  if (!S.busy) render(); else paintBadge();
}

let v = 0, running = false, stopped = false;
async function loop() {
  if (running) return; running = true;
  try { await refresh(); } catch (e) { if (e.status === 401) { running = false; return; } }
  while (!stopped && authed()) {
    if (document.hidden) { await new Promise(r => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); }); }
    const t0 = Date.now();
    try {
      const j = await api('sync', { v, wait: true });
      v = j.v || 0;
      let need = false;
      for (const ev of j.events || []) {
        if (ev.t === 'friends') { S.friends = ev.friends || []; if (!S.busy) render(); else paintBadge(); }
        else if (ev.t === 'invites') { if (sigOf(ev.incoming || [], ev.outgoing || []) !== S.sig) need = true; }
      }
      if (need) await refresh();
    } catch (e) {
      if (e.status === 401) break;
      await new Promise(r => setTimeout(r, 5000));
    }
    if (Date.now() - t0 < 800) await new Promise(r => setTimeout(r, 1500));   // jaga-jaga respons instan beruntun
  }
  running = false;
}

render();
if (open) setOpen(true);
if (authed()) loop();
})();
