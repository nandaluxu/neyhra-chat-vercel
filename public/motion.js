/* ===== motion.js: Koreografi pembuka, transisi tab halus, scroll memory, indikator rail, & prefetch cache =====
   Dimuat setelah shell.js. Tidak mengubah kontrak global apa pun; hanya menyempurnakan rasa perpindahan
   halaman dan pemanasan cache di belakang layar supaya tiap tab terasa instan dan mulus. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const app = $('app');
  const rail = $('rail');
  if (!app) return;

  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAB_ORDER = ['home', 'recent', 'games', 'shop', 'wallet', 'bonus', 'leaderboard', 'tools', 'profile'];
  const TAB_CONTAINER = {
    home: '#menu',
    recent: '#lpanel',
    games: '#games',
    shop: '#shop',
    wallet: '#wallet',
    bonus: '#bonus',
    leaderboard: '#leaderboard',
    tools: '#tools',
    profile: '#profile'
  };
  const TAB_INNER = {
    home: '#menu',
    recent: '#lpanel',
    games: '#games .gm-in',
    shop: '#shop .bn-in',
    wallet: '#wallet .bn-in',
    bonus: '#bonus .bn-in',
    leaderboard: '#leaderboard .lb-in',
    tools: '#tools .tl-in',
    profile: '#profile .pf-in'
  };

  /* ---------- 1. Boot Veil / Opening Reveal ---------- */
  const veil = $('boot-veil');
  let bootDone = false;
  function finishBoot() {
    if (bootDone) return;
    bootDone = true;
    document.body.classList.remove('app-booting');
    document.body.classList.add('app-ready');
    if (veil) {
      veil.classList.add('out');
      setTimeout(() => { try { veil.remove(); } catch {} }, 480);
    }
    requestAnimationFrame(() => moveIndicator(false));
  }

  if (REDUCED || !veil) {
    finishBoot();
  } else {
    const startTs = performance.now();
    const MIN_MS = 280; // cukup singkat biar terasa snappy, tapi animasi logo tetap terbaca halus
    const reveal = () => {
      const wait = Math.max(0, MIN_MS - (performance.now() - startTs));
      setTimeout(() => requestAnimationFrame(finishBoot), wait);
    };
    if (document.readyState === 'complete') reveal();
    else {
      window.addEventListener('DOMContentLoaded', reveal, { once: true });
      setTimeout(finishBoot, 950); // jaring pengaman kalau ada resource lambat
    }
  }

  /* ---------- 2. Hairline Top Navigation Progress Bar ---------- */
  const navBar = document.createElement('div');
  navBar.id = 'nav-bar';
  navBar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(navBar);

  function pulseNavBar() {
    if (REDUCED) return;
    navBar.classList.remove('run');
    void navBar.offsetWidth;
    navBar.classList.add('run');
  }

  /* ---------- 3. Sliding Rail Indicator ---------- */
  let ind = null;
  if (rail) {
    ind = document.createElement('span');
    ind.id = 'rail-ind';
    ind.setAttribute('aria-hidden', 'true');
    rail.appendChild(ind);
    rail.classList.add('has-ind');
  }

  function moveIndicator(animate = true) {
    if (!rail || !ind) return;
    const activeBtn = rail.querySelector('.r-item.on');
    if (!activeBtn || activeBtn.offsetParent === null) {
      ind.classList.remove('vis');
      return;
    }
    const rRect = rail.getBoundingClientRect();
    const bRect = activeBtn.getBoundingClientRect();
    if (!bRect.width || !bRect.height) {
      ind.classList.remove('vis');
      return;
    }
    if (!animate) ind.style.transition = 'none';
    const isDesk = matchMedia('(min-width:800px)').matches;
    if (isDesk) {
      const h = Math.max(20, bRect.height - 20);
      const y = (bRect.top - rRect.top) + (bRect.height - h) / 2;
      ind.style.width = '3px';
      ind.style.height = h + 'px';
      ind.style.transform = `translate3d(0, ${Math.round(y)}px, 0)`;
    } else {
      const w = Math.min(34, Math.max(22, bRect.width * 0.42));
      const x = (bRect.left - rRect.left) + (bRect.width - w) / 2;
      ind.style.height = '2.5px';
      ind.style.width = Math.round(w) + 'px';
      ind.style.transform = `translate3d(${Math.round(x)}px, 0, 0)`;
    }
    ind.classList.add('vis');
    if (!animate) {
      void ind.offsetWidth;
      ind.style.transition = '';
    }
  }

  /* ---------- 4. Directional Tab Transitions + Scroll Memory ---------- */
  const scrollMem = new Map();
  let lastTab = app.dataset.tab || 'home';

  function getScrollEl(t) {
    const sel = TAB_CONTAINER[t];
    return sel ? document.querySelector(sel) : null;
  }

  function triggerTabMotion(nextTab) {
    if (nextTab === lastTab) {
      moveIndicator(true);
      return;
    }

    // Simpan posisi scroll tab sebelumnya
    const prevEl = getScrollEl(lastTab);
    if (prevEl) scrollMem.set(lastTab, prevEl.scrollTop);

    // Tentukan arah transisi berdasarkan urutan tab di rail
    const iPrev = TAB_ORDER.indexOf(lastTab);
    const iNext = TAB_ORDER.indexOf(nextTab);
    app.dataset.dir = (iPrev >= 0 && iNext >= 0) ? (iNext > iPrev ? 'fwd' : 'bwd') : 'fade';
    lastTab = nextTab;

    // Jalankan progress line tipis & geser indikator rail
    pulseNavBar();
    requestAnimationFrame(() => moveIndicator(true));

    // Pulihkan posisi scroll tab tujuan
    const nextScrollEl = getScrollEl(nextTab);
    if (nextScrollEl && scrollMem.has(nextTab)) {
      const saved = scrollMem.get(nextTab);
      requestAnimationFrame(() => { nextScrollEl.scrollTop = saved; });
    }

    // Terapkan animasi masuk halus pada konten tab tujuan
    if (!REDUCED) {
      const innerSel = TAB_INNER[nextTab];
      const target = (innerSel && document.querySelector(innerSel)) || nextScrollEl;
      if (target) {
        target.classList.remove('pg-enter');
        void target.offsetWidth;
        target.classList.add('pg-enter');
      }
      if (nextTab === 'recent') {
        const rightPane = app.classList.contains('open') ? $('chatview') : $('cempty');
        if (rightPane) {
          rightPane.classList.remove('pg-enter');
          void rightPane.offsetWidth;
          rightPane.classList.add('pg-enter');
        }
      }
    }
  }

  window.addEventListener('shell:tab', e => triggerTabMotion(e.detail || app.dataset.tab || 'home'));
  window.addEventListener('resize', () => moveIndicator(false), { passive: true });

  // Saat rail desktop dilebarkan/diciutkan (klik logo), sesuaikan posisi indikator
  const rlogo = $('rlogo');
  if (rlogo) rlogo.addEventListener('click', () => setTimeout(() => moveIndicator(true), 40));

  /* ---------- 5. Smooth Image Reveal (tanpa kedip untuk gambar dari cache) ---------- */
  function bindImgFade(imgEl) {
    if (!imgEl || imgEl.dataset.fadeBound) return;
    imgEl.dataset.fadeBound = '1';
    if (imgEl.complete && imgEl.naturalWidth > 0) return; // sudah ada di cache -> langsung tampil
    imgEl.classList.add('img-fade');
    const done = () => imgEl.classList.add('img-loaded');
    imgEl.addEventListener('load', done, { once: true });
    imgEl.addEventListener('error', done, { once: true });
  }

  if (!REDUCED && typeof MutationObserver !== 'undefined') {
    const imgMo = new MutationObserver(muts => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'IMG') bindImgFade(n);
          else if (n.querySelectorAll) {
            const imgs = n.querySelectorAll('img');
            for (let i = 0; i < imgs.length; i++) bindImgFade(imgs[i]);
          }
        }
      }
    });
    imgMo.observe(app, { childList: true, subtree: true });
  }

  /* ---------- 6. Smart Hover & Idle Cache Prefetcher ---------- */
  const prefetched = new Map(); // key -> timestamp
  const PREFETCH_TTL = 45000;
  let chessPrefetched = false;

  function canPrefetch(key) {
    if (navigator.onLine === false) return false;
    const conn = navigator.connection;
    if (conn && (conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g')) return false;
    const last = prefetched.get(key) || 0;
    return Date.now() - last > PREFETCH_TTL;
  }

  function warmApi(key, ep, body, cacheKeyFn) {
    if (!canPrefetch(key)) return;
    if (typeof aApi !== 'function' || typeof GCACHE === 'undefined') return;
    const tok = typeof atok === 'string' ? atok : '';
    if (ep !== 'lb' && !tok) return;
    prefetched.set(key, Date.now());
    aApi(ep, body).then(r => {
      if (r && r.ok) {
        const ck = cacheKeyFn(tok);
        if (ck) GCACHE.set(ck, r);
      }
    }).catch(() => {});
  }

  function warmChess() {
    if (chessPrefetched || navigator.onLine === false) return;
    chessPrefetched = true;
    try {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = '/chess.html';
      document.head.appendChild(link);
    } catch {}
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'PREFETCH', urls: ['/chess.html'] });
    }
  }

  function prefetchTab(t) {
    const tok = typeof atok === 'string' ? atok : '';
    const tk = tok ? tok.slice(0, 8) : '';
    if (t === 'shop' && tok) {
      warmApi('shop:' + tk, 'shop', undefined, () => 'shop:' + tk);
    } else if (t === 'profile' && tok) {
      warmApi('pf:' + tk, 'profile', undefined, () => 'pf:' + tk);
    } else if (t === 'wallet' && tok) {
      warmApi('wt-tr:' + tk, 'transfer', undefined, () => 'wt-tr:' + tk);
      warmApi('wt-bk:' + tk, 'bank', undefined, () => 'wt-bk:' + tk);
    } else if (t === 'leaderboard') {
      const lbKey = ['chat', '', '', tk].join('|');
      if (canPrefetch('lb:' + lbKey) && typeof aApi === 'function' && typeof GCACHE !== 'undefined') {
        prefetched.set('lb:' + lbKey, Date.now());
        aApi('lb', { cat: 'chat', sub: '', metric: '' }).then(r => {
          if (r && r.ok) {
            const dk = [r.cat, r.sub, r.metric, tk].join('|');
            GCACHE.set('lb:' + dk, { at: Date.now(), data: r });
          }
        }).catch(() => {});
      }
    } else if (t === 'games') {
      warmChess();
    }
  }

  // Hover / fokus intent prefetch pada tombol navigasi rail (debounce 110ms)
  const NAV_PREFETCH = [
    ['rshop', 'shop'],
    ['rprofile', 'profile'],
    ['rwallet', 'wallet'],
    ['rlb', 'leaderboard'],
    ['rgames', 'games']
  ];
  for (const [id, tabName] of NAV_PREFETCH) {
    const btn = $(id);
    if (!btn) continue;
    let tmr = 0;
    const arm = () => {
      if (app.dataset.tab === tabName) return;
      clearTimeout(tmr);
      tmr = setTimeout(() => prefetchTab(tabName), 110);
    };
    const cancel = () => clearTimeout(tmr);
    btn.addEventListener('pointerenter', arm, { passive: true });
    btn.addEventListener('focus', arm, { passive: true });
    btn.addEventListener('pointerleave', cancel, { passive: true });
    btn.addEventListener('blur', cancel, { passive: true });
  }

  // Idle background warm-up (setelah aplikasi tenang ~2.2 detik): panaskan tab paling sering dibuka
  const scheduleIdle = window.requestIdleCallback || (fn => setTimeout(fn, 1800));
  window.addEventListener('load', () => {
    setTimeout(() => {
      scheduleIdle(() => {
        if (document.hidden) return;
        prefetchTab('profile');
        prefetchTab('shop');
        prefetchTab('leaderboard');
      }, { timeout: 3500 });
    }, 1800);
  }, { once: true });

  // Reset cooldown prefetch saat akun berganti
  window.addEventListener('acct', () => prefetched.clear());
})();
