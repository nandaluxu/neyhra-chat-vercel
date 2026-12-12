/* ===== theme.js (v10): Tema 2 "Lime Bento" (Beranda + Navbar 2 Posisi Atas/Kiri) =====
   Hanya aktif saat <html data-theme="swiss"> (diatur lewat Pengaturan > Tampilan > Tema tampilan).
   Seluruh data karakter, online, dompet, level, dan rekomendasi disinkronkan langsung dari aplikasi.
   Tema 1 (Default) tetap 100% utuh dan tidak disentuh. */
(() => {
  'use strict';

  const root = document.documentElement;
  const seg = document.getElementById('seg-theme');
  const rail = document.getElementById('rail');
  const menu = document.getElementById('menu');

  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };

  let cur = (get('theme') === 'swiss' || get('theme') === 'showcase') ? 'swiss' : 'default';
  let navPos = 'top'; // default atas, tidak disimpan antar sesi (sesuai spesifikasi)

  let selectedChar = null;
  let recOffset = 0;
  let syncTimer = 0;

  const esc = s => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  function timeGreet() {
    const h = new Date().getHours();
    if (h >= 4 && h < 11) return 'Pagi';
    if (h >= 11 && h < 15) return 'Siang';
    if (h >= 15 && h < 18) return 'Sore';
    return 'Malam';
  }

  function getUserName() {
    if (window.NC_LIME && typeof window.NC_LIME.userName === 'function') {
      const n = window.NC_LIME.userName();
      if (n) return n;
    }
    try { return localStorage.getItem('authname') || ''; } catch { return ''; }
  }

  function getLevel() {
    if (window.LEVEL && typeof window.LEVEL.level === 'function') {
      const lv = window.LEVEL.level();
      if (lv) return lv;
    }
    try {
      const n = parseInt(localStorage.getItem('acclv'), 10);
      return Number.isFinite(n) && n >= 1 ? n : null;
    } catch { return null; }
  }

  function getChars() {
    return (window.NC_LIME && typeof window.NC_LIME.chars === 'function') ? window.NC_LIME.chars() : [];
  }

  function imgOf(c) {
    if (!c) return '/icon.svg';
    if (window.NC_LIME && typeof window.NC_LIME.imgUrl === 'function') return window.NC_LIME.imgUrl(c) || '/icon.svg';
    return c.avatar || '/icon.svg';
  }

  function shortOf(c) {
    if (!c) return '';
    if (window.NC_LIME && typeof window.NC_LIME.shortName === 'function') return window.NC_LIME.shortName(c) || c.name || '';
    return c.name || '';
  }

  function applyTheme(animate) {
    if (animate) {
      root.classList.remove('theme-switching');
      void root.offsetWidth;
      root.classList.add('theme-switching');
      setTimeout(() => root.classList.remove('theme-switching'), 300);
    }
    if (cur === 'swiss') {
      root.dataset.theme = 'swiss';
      root.removeAttribute('data-sw-dens');
      if (navPos === 'left') root.dataset.lmNav = 'left';
      else root.removeAttribute('data-lm-nav');
      scheduleSync();
    } else {
      root.removeAttribute('data-theme');
      root.removeAttribute('data-sw-dens');
      root.removeAttribute('data-lm-nav');
    }
    if (seg) {
      seg.querySelectorAll('button').forEach(b => {
        const on = b.dataset.v === cur;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-pressed', String(on));
      });
    }
    window.dispatchEvent(new Event('resize'));
  }

  if (seg) {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (!b || b.dataset.v === cur) return;
      cur = b.dataset.v === 'swiss' ? 'swiss' : 'default';
      put('theme', cur === 'default' ? null : cur);
      applyTheme(true);
    });
  }

  let navAnimT = 0;
  function setNavPos(next) {
    const target = next === 'left' ? 'left' : 'top';
    if (target === navPos) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const commit = () => {
      navPos = target;
      if (cur === 'swiss') {
        if (navPos === 'left') root.dataset.lmNav = 'left';
        else root.removeAttribute('data-lm-nav');
      }
      window.dispatchEvent(new Event('resize'));
    };
    if (reduced || !rail || cur !== 'swiss') {
      commit();
      return;
    }
    clearTimeout(navAnimT);
    root.classList.remove('lm-nav-in');
    root.classList.add('lm-nav-out');
    navAnimT = setTimeout(() => {
      commit();
      root.classList.remove('lm-nav-out');
      void root.offsetWidth;
      root.classList.add('lm-nav-in');
      navAnimT = setTimeout(() => root.classList.remove('lm-nav-in'), 380);
    }, 130);
  }

  /* ---------- 1. Kontrol Navbar Khusus Tema 2 (Atas <-> Kiri, Search ⌘K, User + LV) ---------- */
  let navUserEl = null;
  if (rail) {
    const tools = document.createElement('div');
    tools.className = 'lm-nav-tools';
    tools.innerHTML =
      '<button type="button" class="lm-nav-srch" id="lm-nav-srch" title="Cari karakter (Ctrl/⌘K)">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
        '<span>Cari</span><kbd>⌘K</kbd>' +
      '</button>' +
      '<button type="button" class="lm-nav-user" id="lm-nav-user" title="Buka Profil">' +
        '<span class="lm-u-name">Akun</span><span class="lm-u-lv hide">LV 1</span>' +
      '</button>' +
      '<button type="button" class="lm-nav-pos" id="lm-nav-to-left" title="Pindahkan navbar ke sisi kiri">← Pindah ke kiri</button>';
    rail.appendChild(tools);
    navUserEl = tools.querySelector('#lm-nav-user');

    const topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.className = 'lm-nav-topbtn';
    topBtn.id = 'lm-nav-to-top';
    topBtn.title = 'Pindahkan navbar ke atas';
    topBtn.innerHTML = '<span>↑ Atas</span>';
    rail.appendChild(topBtn);

    tools.querySelector('#lm-nav-to-left').addEventListener('click', () => setNavPos('left'));
    topBtn.addEventListener('click', () => setNavPos('top'));

    const focusSearch = () => {
      const rhome = document.getElementById('rhome');
      if (rhome && document.getElementById('app')?.dataset.tab !== 'home') rhome.click();
      setTimeout(() => {
        const q = document.getElementById('q');
        if (q) {
          q.scrollIntoView({ behavior: 'smooth', block: 'center' });
          q.focus({ preventScroll: true });
        }
      }, 60);
    };
    tools.querySelector('#lm-nav-srch').addEventListener('click', focusSearch);
    navUserEl.addEventListener('click', () => {
      const rp = document.getElementById('rprofile');
      if (rp) rp.click();
    });

    document.addEventListener('keydown', e => {
      if (cur !== 'swiss') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusSearch();
      }
    });
  }

  /* ---------- 2. Elemen Beranda Tema 2 (Hero + 3 Kartu Angka, Dunia Header, Buat Kamu Malam Ini, Footer) ---------- */
  let topGrid = null;
  let worldsHead = null;
  let tonightSec = null;
  let footEl = null;

  if (menu) {
    const mBody = menu.querySelector('.m-body');
    const mMain = menu.querySelector('.m-main');
    const bcont = document.getElementById('bcont');
    const bchips = document.getElementById('bchips');

    // A. Hero + 3 Kartu Angka (Section 4.2)
    topGrid = document.createElement('section');
    topGrid.className = 'lm-topgrid';
    topGrid.setAttribute('aria-label', 'Mulai obrolan dan ringkasan');
    topGrid.innerHTML =
      '<div class="lm-hero">' +
        '<div class="lm-mono">MULAI OBROLAN — 001</div>' +
        '<h1 class="lm-h1"><span id="lm-greet">Malam.</span><span class="lm-h1-sub">Mau ngobrol sama siapa?</span></h1>' +
        '<div class="lm-pick">' +
          '<span class="lm-pick-lbl">Chat dengan</span>' +
          '<div class="lm-chips" id="lm-hero-chips"></div>' +
        '</div>' +
        '<form class="lm-comp" id="lm-comp">' +
          '<input type="text" id="lm-msg" autocomplete="off" placeholder="Ketik pesan pertamamu…">' +
          '<button type="submit" class="lm-go-btn">Mulai ↑</button>' +
        '</form>' +
        '<button type="button" class="lm-cont-link" id="lm-cont-link">Lanjut obrolan lama →</button>' +
      '</div>' +
      '<div class="lm-stats">' +
        '<div class="lm-stat lm-stat-lime">' +
          '<span class="lm-mono">TOTAL KARAKTER — 002</span>' +
          '<b class="lm-stat-val" id="lm-st-chars">–</b>' +
          '<small>Siap diajak ngobrol</small>' +
        '</div>' +
        '<div class="lm-stat">' +
          '<span class="lm-mono">LAGI ONLINE — 003</span>' +
          '<b class="lm-stat-val"><i class="lm-dot"></i><span id="lm-st-online">0</span></b>' +
          '<small>Pengguna aktif sekarang</small>' +
        '</div>' +
        '<button type="button" class="lm-stat lm-stat-btn" id="lm-st-wallet">' +
          '<span class="lm-mono">DOMPET — 004</span>' +
          '<b class="lm-stat-val lm-stat-val-sm" id="lm-st-bal">– · ✦ –</b>' +
          '<small>Koin &amp; gem akunmu</small>' +
        '</button>' +
      '</div>';

    if (mBody) mBody.prepend(topGrid);

    // Form submit: buka chat + kirim pesan pertama
    topGrid.querySelector('#lm-comp').addEventListener('submit', e => {
      e.preventDefault();
      const inp = topGrid.querySelector('#lm-msg');
      const txt = inp ? inp.value.trim() : '';
      const chars = getChars();
      const target = selectedChar || chars[0];
      if (!target) return;
      if (inp) inp.value = '';
      if (window.NC_LIME) window.NC_LIME.open(target.id, txt);
    });

    topGrid.querySelector('#lm-cont-link').addEventListener('click', () => {
      const chars = getChars();
      const target = selectedChar || chars[0];
      if (target && window.NC_LIME) window.NC_LIME.open(target.id);
    });

    topGrid.querySelector('#lm-st-wallet').addEventListener('click', () => {
      const rw = document.getElementById('rwallet');
      if (rw) rw.click();
    });

    // B. Tautan "Lihat semua →" di header Lanjut ngobrol (#bcont)
    if (bcont) {
      const bh = bcont.querySelector('.b-head');
      if (bh) {
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = 'lm-see-all';
        allBtn.textContent = 'Lihat semua →';
        allBtn.addEventListener('click', () => {
          const rr = document.getElementById('rrecent');
          if (rr) rr.click();
        });
        bh.appendChild(allBtn);
      }
    }

    // C. Header kartu Dunia tepat di atas #bchips (Section 4.4) + tombol Sembunyikan/Tampilkan
    if (mMain && bchips) {
      let worldsClosed = get('lm_worlds_hide') === '1';
      worldsHead = document.createElement('div');
      worldsHead.className = 'lm-worlds-head';
      worldsHead.innerHTML =
        '<div class="lm-worlds-top">' +
          '<div class="lm-worlds-meta">' +
            '<div class="lm-mono">DUNIA — 006</div>' +
            '<div class="lm-worlds-row">' +
              '<h2 id="lm-worlds-title">Dunia</h2>' +
              '<span id="lm-worlds-sub">Klik untuk filter karakter</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="lm-worlds-tog" id="lm-worlds-tog" aria-controls="bchips">' +
            '<span>Sembunyikan</span>' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>' +
          '</button>' +
        '</div>';
      bchips.parentNode.insertBefore(worldsHead, bchips);

      const togBtn = worldsHead.querySelector('#lm-worlds-tog');
      const applyWorldsVis = () => {
        worldsHead.classList.toggle('collapsed', worldsClosed);
        bchips.classList.toggle('lm-collapsed', worldsClosed);
        if (togBtn) {
          togBtn.setAttribute('aria-expanded', String(!worldsClosed));
          const sp = togBtn.querySelector('span');
          if (sp) sp.textContent = worldsClosed ? 'Tampilkan' : 'Sembunyikan';
        }
      };
      if (togBtn) {
        togBtn.addEventListener('click', () => {
          worldsClosed = !worldsClosed;
          put('lm_worlds_hide', worldsClosed ? '1' : null);
          applyWorldsVis();
        });
      }
      applyWorldsVis();
    }

    // D. Bagian "Buat kamu malam ini" (Section 4.6) + Footer (Section 4.7)
    tonightSec = document.createElement('section');
    tonightSec.className = 'lm-tonight';
    tonightSec.setAttribute('aria-label', 'Buat kamu malam ini');
    tonightSec.innerHTML =
      '<div class="lm-sec-head">' +
        '<span class="lm-mono">BUAT KAMU MALAM INI — 008</span>' +
      '</div>' +
      '<div class="lm-tonight-grid">' +
        '<div class="lm-card lm-rec-card">' +
          '<div class="lm-mono">REKOMENDASI</div>' +
          '<div class="lm-rec-body">' +
            '<img class="lm-rec-av" id="lm-rec-av" src="/icon.svg" alt="">' +
            '<div class="lm-rec-info">' +
              '<b id="lm-rec-name">Memuat…</b>' +
              '<p id="lm-rec-why">Populer minggu ini</p>' +
            '</div>' +
          '</div>' +
          '<div class="lm-rec-act">' +
            '<button type="button" class="lm-btn-lime" id="lm-rec-go">Kenalan</button>' +
            '<button type="button" class="lm-btn-out" id="lm-rec-skip">Lewati ↻</button>' +
          '</div>' +
        '</div>' +
        '<div class="lm-card lm-on-card">' +
          '<div class="lm-mono">LAGI ONLINE</div>' +
          '<h3 id="lm-on-title">Obrolan global aktif</h3>' +
          '<p class="lm-card-p" id="lm-on-sub">Ngobrol bareng pemain lain dan karakter favorit secara langsung.</p>' +
          '<div class="lm-av-stack" id="lm-on-avs"></div>' +
          '<button type="button" class="lm-link-btn" id="lm-gc-go">Buka chat global →</button>' +
        '</div>' +
        '<div class="lm-card lm-mis-card">' +
          '<div class="lm-mono">MISI HARIAN</div>' +
          '<h3 id="lm-mis-title">Bonus &amp; progres harian</h3>' +
          '<div class="lm-prog-list">' +
            '<div class="lm-prog-item"><div class="lm-prog-top"><span>Klaim bonus harian</span><b id="lm-p1-v">Aktif</b></div><div class="lm-prog-bar"><i style="width:68%"></i></div></div>' +
            '<div class="lm-prog-item"><div class="lm-prog-top"><span>Progres level akun</span><b id="lm-p2-v">LV 1</b></div><div class="lm-prog-bar"><i style="width:45%"></i></div></div>' +
          '</div>' +
          '<button type="button" class="lm-link-btn" id="lm-bonus-go">Buka misi &amp; bonus →</button>' +
        '</div>' +
      '</div>';

    footEl = document.createElement('footer');
    footEl.className = 'lm-foot';
    footEl.innerHTML = '<span>Neyhra Chat © 2026</span><i>·</i><a href="#privasi" id="lm-priv">Privasi</a><i>·</i><a href="#syarat" id="lm-terms">Syarat</a>';

    if (mBody) {
      mBody.appendChild(tonightSec);
      mBody.appendChild(footEl);
    }

    tonightSec.querySelector('#lm-rec-skip').addEventListener('click', () => {
      recOffset++;
      const mix = document.getElementById('brecmix');
      if (mix && recOffset % 4 === 0) mix.click();
      syncTonight();
    });
    tonightSec.querySelector('#lm-rec-go').addEventListener('click', () => {
      const id = tonightSec.dataset.recId;
      if (id && window.NC_LIME) window.NC_LIME.open(id);
    });
    tonightSec.querySelector('#lm-gc-go').addEventListener('click', () => {
      const gc = document.getElementById('gcbtn');
      if (gc) gc.click();
    });
    tonightSec.querySelector('#lm-bonus-go').addEventListener('click', () => {
      const rb = document.getElementById('rbonus');
      if (rb) rb.click();
    });
    footEl.querySelector('#lm-priv').addEventListener('click', e => {
      e.preventDefault();
      const sb = document.getElementById('setbtn');
      if (sb) sb.click();
    });
    footEl.querySelector('#lm-terms').addEventListener('click', e => {
      e.preventDefault();
      const sb = document.getElementById('setbtn');
      if (sb) sb.click();
    });
  }

  /* ---------- 3. Sinkronisasi Data Live ke Semua Modul Tema 2 ---------- */
  function pickHeroChars(chars) {
    const picks = [];
    const seen = new Set();
    // Prioritaskan karakter dari #bstrip (obrolan terakhir)
    const bstrip = document.getElementById('bstrip');
    if (bstrip) {
      bstrip.querySelectorAll('.b-cc b').forEach(b => {
        const nm = (b.textContent || '').trim().toLowerCase();
        const found = chars.find(c => shortOf(c).toLowerCase() === nm || (c.name || '').toLowerCase() === nm);
        if (found && !seen.has(found.id) && picks.length < 4) {
          seen.add(found.id);
          picks.push(found);
        }
      });
    }
    for (const c of chars) {
      if (picks.length >= 4) break;
      if (!seen.has(c.id)) { seen.add(c.id); picks.push(c); }
    }
    return picks;
  }

  function updateSelectedUI() {
    if (!topGrid || !selectedChar) return;
    const nm = shortOf(selectedChar);
    const inp = topGrid.querySelector('#lm-msg');
    const lnk = topGrid.querySelector('#lm-cont-link');
    if (inp) inp.placeholder = 'Ketik pesan pertamamu ke ' + nm + '…';
    if (lnk) lnk.textContent = 'Lanjut obrolan lama dengan ' + nm + ' →';
    topGrid.querySelectorAll('#lm-hero-chips .lm-chip[data-cid]').forEach(btn => {
      btn.classList.toggle('on', btn.dataset.cid === selectedChar.id);
    });
  }

  function syncHeroAndStats() {
    if (!topGrid) return;
    const uname = getUserName();
    const lv = getLevel();
    const greetEl = topGrid.querySelector('#lm-greet');
    if (greetEl) greetEl.textContent = uname ? (timeGreet() + ', ' + uname + '.') : (timeGreet() + '.');

    if (navUserEl) {
      const un = navUserEl.querySelector('.lm-u-name');
      const ul = navUserEl.querySelector('.lm-u-lv');
      if (un) un.textContent = uname || 'Profil';
      if (ul) {
        if (lv) { ul.textContent = 'LV ' + lv; ul.classList.remove('hide'); }
        else ul.classList.add('hide');
      }
    }

    const chars = getChars();
    const stChars = topGrid.querySelector('#lm-st-chars');
    if (stChars) stChars.textContent = chars.length ? String(chars.length) : '–';

    const onum = document.getElementById('onum');
    const stOn = topGrid.querySelector('#lm-st-online');
    if (stOn && onum) stOn.textContent = onum.textContent || '0';

    const coinEl = document.querySelector('.r-wallet .w-cur[data-k="coins"] .w-n, .m-wallet .w-cur[data-k="coins"] .w-n');
    const gemEl = document.querySelector('.r-wallet .w-cur[data-k="gems"] .w-n, .m-wallet .w-cur[data-k="gems"] .w-n');
    const stBal = topGrid.querySelector('#lm-st-bal');
    if (stBal) {
      const cVal = coinEl ? (coinEl.textContent || '–') : '–';
      const gVal = gemEl ? (gemEl.textContent || '–') : '–';
      stBal.textContent = cVal + ' · ✦ ' + gVal;
    }

    // Chip karakter di hero
    const chipBox = topGrid.querySelector('#lm-hero-chips');
    if (chipBox && chars.length) {
      const picks = pickHeroChars(chars);
      if (!selectedChar || !chars.some(c => c.id === selectedChar.id)) {
        selectedChar = picks[0] || chars[0];
      }
      const sig = picks.map(c => c.id).join(',') + '|' + (selectedChar ? selectedChar.id : '');
      if (chipBox.dataset.sig !== sig) {
        chipBox.dataset.sig = sig;
        const list = picks.slice();
        if (selectedChar && !list.some(c => c.id === selectedChar.id)) list.unshift(selectedChar);
        chipBox.innerHTML = list.slice(0, 4).map(c =>
          '<button type="button" class="lm-chip' + (selectedChar && c.id === selectedChar.id ? ' on' : '') + '" data-cid="' + esc(c.id) + '">' +
            '<img src="' + esc(imgOf(c)) + '" alt="" loading="lazy">' +
            '<span>' + esc(shortOf(c)) + '</span>' +
          '</button>'
        ).join('') +
        '<button type="button" class="lm-chip lm-chip-rnd" id="lm-rnd-char">+ Acak karakter</button>';

        chipBox.querySelectorAll('.lm-chip[data-cid]').forEach(btn => {
          btn.addEventListener('click', () => {
            const found = chars.find(x => x.id === btn.dataset.cid);
            if (found) { selectedChar = found; updateSelectedUI(); }
          });
        });
        const rndBtn = chipBox.querySelector('#lm-rnd-char');
        if (rndBtn) {
          rndBtn.addEventListener('click', () => {
            const pool = chars.filter(x => !selectedChar || x.id !== selectedChar.id);
            if (!pool.length) return;
            selectedChar = pool[Math.floor(Math.random() * pool.length)];
            chipBox.dataset.sig = '';
            syncHeroAndStats();
          });
        }
      }
      updateSelectedUI();
    }
  }

  function syncWorldsHead() {
    if (!worldsHead) return;
    const bchips = document.getElementById('bchips');
    const chars = getChars();
    const count = bchips ? Math.max(0, bchips.querySelectorAll('.b-chip').length - 1) : 0;
    const t = worldsHead.querySelector('#lm-worlds-title');
    const s = worldsHead.querySelector('#lm-worlds-sub');
    if (t) t.textContent = count ? (count + ' Dunia') : 'Dunia';
    if (s) s.textContent = (chars.length ? chars.length + ' karakter · ' : '') + 'klik untuk filter';
  }

  function syncTonight() {
    if (!tonightSec) return;
    const chars = getChars();
    const recStrip = document.getElementById('brecstrip');
    const recCards = recStrip ? [...recStrip.querySelectorAll('.b-cc')] : [];

    let recChar = null;
    let recReason = 'Populer minggu ini';

    if (recCards.length) {
      const card = recCards[recOffset % recCards.length];
      const nm = (card.querySelector('b')?.textContent || '').trim();
      const why = (card.querySelector('small')?.textContent || '').trim();
      recChar = chars.find(c => shortOf(c) === nm || c.name === nm) || null;
      if (why) recReason = why;
    }
    if (!recChar && chars.length) {
      recChar = chars[recOffset % chars.length];
      recReason = recChar.tagline ? ('Dari dunia ' + recChar.tagline) : 'Populer minggu ini';
    }

    if (recChar) {
      tonightSec.dataset.recId = recChar.id;
      const av = tonightSec.querySelector('#lm-rec-av');
      const nm = tonightSec.querySelector('#lm-rec-name');
      const wh = tonightSec.querySelector('#lm-rec-why');
      if (av) av.src = imgOf(recChar);
      if (nm) nm.textContent = shortOf(recChar);
      if (wh) wh.textContent = recReason;
    }

    // Kartu Lagi online
    const onum = document.getElementById('onum');
    const onCount = onum ? (onum.textContent || '0') : '0';
    const onTitle = tonightSec.querySelector('#lm-on-title');
    if (onTitle) onTitle.textContent = onCount + ' lagi online sekarang';
    const avBox = tonightSec.querySelector('#lm-on-avs');
    if (avBox && chars.length && !avBox.childElementCount) {
      avBox.innerHTML = chars.slice(0, 5).map(c =>
        '<img src="' + esc(imgOf(c)) + '" alt="' + esc(shortOf(c)) + '" loading="lazy">'
      ).join('');
    }

    // Kartu Misi harian
    const lv = getLevel();
    const p2 = tonightSec.querySelector('#lm-p2-v');
    if (p2) p2.textContent = lv ? ('LV ' + lv) : 'Masuk';
  }

  function syncAll() {
    if (cur !== 'swiss') return;
    syncHeroAndStats();
    syncWorldsHead();
    syncTonight();
  }

  function scheduleSync() {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(syncAll, 60);
  }

  // Amati perubahan DOM dinamis (karakter termuat, online berubah, dompet berubah, rekomendasi berubah)
  if (typeof MutationObserver !== 'undefined') {
    const watch = id => {
      const el = document.getElementById(id);
      if (!el) return;
      new MutationObserver(scheduleSync).observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
    };
    ['alllist', 'bstrip', 'brecstrip', 'bchips', 'onum', 'mtitle'].forEach(watch);
    const wEl = document.querySelector('.r-wallet');
    if (wEl) new MutationObserver(scheduleSync).observe(wEl, { childList: true, subtree: true, characterData: true });
  }
  window.addEventListener('acct', scheduleSync);

  applyTheme(false);
  setTimeout(scheduleSync, 350);
  setTimeout(scheduleSync, 1200);

  /* ---------- 4. HALAMAN CHAT FOKUS KHUSUS TEMA 2 (design-chat.md) ---------- */
  const CHAR_PALETTE = [
    '#8ec5ff', '#ff9e8a', '#c4a1ff', '#7ee8c8', '#ffd17a',
    '#ff9ed2', '#95d5ff', '#b8b5ff', '#ffb380', '#8ef0a8'
  ];
  const CHAR_PRESETS = {
    furina: '#8ec5ff', megumin: '#ff8e7a', reze: '#c89eff', robin: '#b6a8ff',
    raiden: '#ba9cff', acheron: '#a79bff', hutao: '#ff8f70', aether: '#ffd37d',
    lumine: '#9fd8ff', makima: '#ff9688', power: '#ffa3a3', asuka: '#ff8a6b',
    aqua: '#7fd4ff', arlecchino: '#ff8c99', alisa: '#b9d4ff'
  };
  function colorForChar(c) {
    if (!c) return '#8ec5ff';
    const key = String(c.id || c.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const k in CHAR_PRESETS) {
      if (key.includes(k)) return CHAR_PRESETS[k];
    }
    let h = 0;
    for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
    return CHAR_PALETTE[Math.abs(h) % CHAR_PALETTE.length];
  }

  const appEl = document.getElementById('app');
  const chatView = document.getElementById('chatview');
  const chatMain = document.getElementById('chat');
  const lpList = document.getElementById('lplist');

  let chatBar = null;
  if (appEl && chatView) {
    // Header 76px khusus halaman chat Tema 2
    chatBar = document.createElement('div');
    chatBar.className = 'lm-chat-bar';
    chatBar.setAttribute('aria-label', 'Navigasi obrolan fokus');
    chatBar.innerHTML =
      '<button type="button" class="lm-cb-logo" id="lm-cb-home" title="Kembali ke Beranda">' +
        '<span class="m-logo"><img src="/icon.svg" alt="" draggable="false"></span>' +
        '<span>Neyhra</span>' +
      '</button>' +
      '<i class="lm-cb-sep" aria-hidden="true"></i>' +
      '<div class="lm-cb-pills" id="lm-cb-pills" role="tablist" aria-label="Daftar obrolan"></div>' +
      '<div class="lm-cb-right">' +
        '<button type="button" class="lm-cb-new" id="lm-cb-new">+ Obrolan baru</button>' +
        '<button type="button" class="lm-cb-ico" id="lm-cb-find" title="Cari di obrolan" aria-label="Cari di obrolan">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
        '</button>' +
        '<button type="button" class="lm-cb-ico lm-cb-info" id="lm-cb-info" title="Detail karakter" aria-label="Detail karakter">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>' +
        '</button>' +
      '</div>';
    if (rail && rail.parentNode) rail.insertAdjacentElement('afterend', chatBar);
    else appEl.prepend(chatBar);

    const goHome = () => { const rh = document.getElementById('rhome'); if (rh) rh.click(); };
    chatBar.querySelector('#lm-cb-home').addEventListener('click', goHome);
    chatBar.querySelector('#lm-cb-new').addEventListener('click', goHome);
    chatBar.querySelector('#lm-cb-find').addEventListener('click', () => {
      const f = document.getElementById('find'); if (f) f.click();
    });
    chatBar.querySelector('#lm-cb-info').addEventListener('click', () => {
      const dt = document.getElementById('dtoggle'); if (dt) dt.click();
    });

    // Baris aksi di dalam kolom ketik mengambang (✱ Saran balasan, *Aksi*, ＋ Lampirkan, » Lanjutkan)
    const foot = chatView.querySelector('footer');
    if (foot) {
      const act = document.createElement('div');
      act.className = 'lm-c-acts';
      act.innerHTML =
        '<button type="button" data-ca="qr" title="Saran balasan cepat">✱ Saran balasan</button>' +
        '<button type="button" data-ca="star" title="Sisipkan aksi roleplay *…*"><i>*Aksi*</i></button>' +
        '<button type="button" data-ca="plus" title="Lampirkan / Inventory / Skenario">＋ Lampirkan</button>' +
        '<button type="button" data-ca="goon" title="Minta karakter melanjutkan balasan">» Lanjutkan</button>';
      foot.appendChild(act);

      act.addEventListener('click', e => {
        const b = e.target.closest('button[data-ca]');
        if (!b) return;
        const a = b.dataset.ca;
        if (a === 'qr') {
          if (window.NC_LIME && window.NC_LIME.toggleQR) window.NC_LIME.toggleQR();
        } else if (a === 'star') {
          const sb = document.getElementById('starbtn'); if (sb) sb.click();
        } else if (a === 'plus') {
          const pb = document.getElementById('plusbtn');
          if (pb) { pb.classList.remove('hide'); pb.click(); }
        } else if (a === 'goon') {
          if (window.NC_LIME && window.NC_LIME.goOn) window.NC_LIME.goOn();
        }
      });
    }
  }

  let lastPaintedCharId = '';
  function syncChatFocus() {
    if (cur !== 'swiss') return;
    const c = (window.NC_LIME && typeof window.NC_LIME.cur === 'function') ? window.NC_LIME.cur() : null;
    const col = colorForChar(c);
    root.style.setProperty('--char-color', col);

    if (c && c.id && c.id !== lastPaintedCharId) {
      lastPaintedCharId = c.id;
      if (window.NC_LIME && typeof window.NC_LIME.paintRel === 'function') {
        window.NC_LIME.paintRel();
      }
    }

    // Update placeholder input mengikuti karakter aktif
    const inp = document.getElementById('inp');
    if (inp && c) {
      inp.placeholder = 'Ketik pesan ke ' + shortOf(c) + '…';
    }

    // Sinkronkan pil obrolan dari #lplist (fallback ke #bstrip / daftar karakter) ke header 76px
    if (chatBar) {
      const box = chatBar.querySelector('#lm-cb-pills');
      if (box) {
        const items = lpList ? [...lpList.children].filter(el => !el.classList.contains('hide') && (el.querySelector('img') || el.textContent.trim())) : [];
        box.innerHTML = '';
        if (items.length) {
          items.slice(0, 18).forEach(src => {
            const imgEl = src.querySelector('img');
            const nameEl = src.querySelector('.lp-name') || src.querySelector('b') || src.querySelector('strong');
            const nm = (nameEl && nameEl.textContent.trim()) || src.getAttribute('title') || 'Obrolan';
            const isOn = src.classList.contains('on') || src.classList.contains('sel') || src.classList.contains('cur') || src.getAttribute('aria-current') === 'true' || (c && nm.toLowerCase() === shortOf(c).toLowerCase());
            const unread = !!src.querySelector('.lp-dot, .unread, .badge:not(.hide)');
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'lm-cb-pill' + (isOn ? ' on' : '');
            pill.innerHTML =
              (imgEl ? '<img src="' + esc(imgEl.src) + '" alt="">' : '') +
              '<span>' + esc(nm || 'Obrolan') + '</span>' +
              (unread ? '<i class="lm-cb-dot" aria-hidden="true"></i>' : '');
            pill.addEventListener('click', () => src.click());
            box.appendChild(pill);
          });
        } else {
          const fallback = pickHeroChars(getChars());
          if (c && !fallback.some(x => x.id === c.id)) fallback.unshift(c);
          fallback.slice(0, 8).forEach(chItem => {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'lm-cb-pill' + (c && chItem.id === c.id ? ' on' : '');
            pill.innerHTML = '<img src="' + esc(imgOf(chItem)) + '" alt=""><span>' + esc(shortOf(chItem)) + '</span>';
            pill.addEventListener('click', () => { if (window.NC_LIME) window.NC_LIME.open(chItem.id); });
            box.appendChild(pill);
          });
        }
      }
    }

    // Rapikan teks stepper Perjalanan menjadi 2 baris (Nama tahap + Lv) & pusatkan tahap aktif
    const rstepsEl = document.getElementById('rsteps');
    if (rstepsEl) {
      rstepsEl.querySelectorAll('li > div').forEach(d => {
        if (d.dataset.lmFmt) return;
        const raw = (d.firstChild && d.firstChild.nodeType === 3 ? d.firstChild.textContent : d.textContent || '').trim();
        const parts = raw.split(' · ');
        if (parts.length >= 2) {
          d.dataset.lmFmt = '1';
          d.innerHTML = '<span class="lm-st-n">' + esc(parts[0]) + '</span><span class="lm-st-l">' + esc(parts[1]) + '</span>';
        }
      });
      const curStep = rstepsEl.querySelector('li.cur');
      if (curStep) {
        const targetLeft = curStep.offsetLeft - (rstepsEl.clientWidth / 2) + (curStep.clientWidth / 2);
        if (Number.isFinite(targetLeft)) rstepsEl.scrollLeft = Math.max(0, targetLeft);
      }
    }

    // Pasang header avatar + nama di atas setiap pesan karakter (.row.them) agar tampil tanpa gelembung seperti AI chat
    if (chatMain && c) {
      const cName = shortOf(c);
      const cImg = imgOf(c);
      chatMain.querySelectorAll('.row.them').forEach(row => {
        if (row.classList.contains('grow') || row.querySelector('.typing-b')) return;
        let hd = row.querySelector('.lm-mhead');
        const tsText = row.querySelector('.ts')?.textContent || '';
        if (!hd) {
          hd = document.createElement('div');
          hd.className = 'lm-mhead';
          hd.innerHTML =
            '<img class="lm-mav" src="' + esc(cImg) + '" alt="">' +
            '<b class="lm-mnm">' + esc(cName) + '</b>' +
            '<span class="lm-mts">' + esc(tsText) + '</span>';
          row.prepend(hd);
        } else {
          const tsEl = hd.querySelector('.lm-mts');
          if (tsEl && tsText && tsEl.textContent !== tsText) tsEl.textContent = tsText;
        }
      });
    }
  }

  let chatSyncT = 0;
  function scheduleChatSync() {
    if (chatSyncT) clearTimeout(chatSyncT);
    chatSyncT = setTimeout(syncChatFocus, 45);
  }

  if (typeof MutationObserver !== 'undefined') {
    if (chatMain) new MutationObserver(scheduleChatSync).observe(chatMain, { childList: true });
    if (lpList) new MutationObserver(scheduleChatSync).observe(lpList, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    const hname = document.getElementById('hname');
    if (hname) new MutationObserver(scheduleChatSync).observe(hname, { childList: true, characterData: true, subtree: true });
    if (appEl) new MutationObserver(scheduleChatSync).observe(appEl, { attributes: true, attributeFilter: ['data-tab', 'class'] });
  }
  window.addEventListener('shell:tab', scheduleChatSync);
  setTimeout(scheduleChatSync, 400);
})();
