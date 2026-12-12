/* ===== theme.js: Pengalih Tema Tampilan (Default vs Swiss Design) + Utility Bar Beranda Swiss =====
   Disimpan di localStorage ('theme': 'default' | 'swiss', 'sw_dens': 'std' | 'compact' | 'list').
   Tersedia di Pengaturan > Tampilan (#seg-theme). Tidak menyentuh fitur atau data obrolan apa pun. */
(() => {
  'use strict';

  const root = document.documentElement;
  const seg = document.getElementById('seg-theme');
  const menu = document.getElementById('menu');

  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };

  let cur = get('theme') === 'swiss' ? 'swiss' : 'default';
  let dens = get('sw_dens');
  if (dens !== 'compact' && dens !== 'list') dens = 'std';

  function applyTheme(animate) {
    if (animate) {
      root.classList.remove('theme-switching');
      void root.offsetWidth;
      root.classList.add('theme-switching');
      setTimeout(() => root.classList.remove('theme-switching'), 300);
    }
    if (cur === 'swiss') {
      root.dataset.theme = 'swiss';
      if (dens === 'std') root.removeAttribute('data-sw-dens');
      else root.dataset.swDens = dens;
    } else {
      root.removeAttribute('data-theme');
      root.removeAttribute('data-sw-dens');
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

  /* ---------- Swiss Unified Utility Strip (menggabungkan status online + jam WIB + density toggle) ---------- */
  if (menu) {
    const mTop = menu.querySelector('.m-top');
    const bar = document.createElement('div');
    bar.className = 'sw-spec';
    bar.setAttribute('aria-label', 'Info edisi dan kerapatan katalog');
    bar.innerHTML =
      '<div class="sw-spec-l">' +
        '<span class="sw-tag">SWISS // 02</span>' +
        '<span class="sw-on hide" id="sw-on"><span id="sw-onum">0</span> online</span>' +
        '<span class="sw-clk" id="sw-clk">--:-- WIB</span>' +
      '</div>' +
      '<div class="sw-dens" role="group" aria-label="Kerapatan grid">' +
        '<button type="button" data-d="std">Bento</button>' +
        '<button type="button" data-d="compact">Padat</button>' +
        '<button type="button" data-d="list">Daftar</button>' +
      '</div>';

    if (mTop && mTop.parentNode) mTop.insertAdjacentElement('afterend', bar);
    else menu.prepend(bar);

    // Sinkronkan jumlah online dari #online / #onum ke pill menyatu di sw-spec
    const srcOnline = document.getElementById('online');
    const srcNum = document.getElementById('onum');
    const dstOnline = bar.querySelector('#sw-on');
    const dstNum = bar.querySelector('#sw-onum');
    const syncOnline = () => {
      if (!srcOnline || !srcNum || !dstOnline || !dstNum) return;
      dstNum.textContent = srcNum.textContent || '0';
      dstOnline.classList.toggle('hide', srcOnline.classList.contains('hide'));
    };
    syncOnline();
    if (srcOnline && typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncOnline).observe(srcOnline, {
        attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true
      });
    }

    const syncDens = () => {
      bar.querySelectorAll('.sw-dens button').forEach(b => {
        const on = b.dataset.d === dens;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    };

    bar.querySelector('.sw-dens').addEventListener('click', e => {
      const b = e.target.closest('button[data-d]');
      if (!b || b.dataset.d === dens) return;
      dens = b.dataset.d;
      put('sw_dens', dens === 'std' ? null : dens);
      if (dens === 'std') root.removeAttribute('data-sw-dens');
      else root.dataset.swDens = dens;
      syncDens();
    });
    syncDens();

    const clk = bar.querySelector('#sw-clk');
    const tickClock = () => {
      if (!clk || cur !== 'swiss' || document.hidden) return;
      try {
        const t = new Intl.DateTimeFormat('id-ID', {
          hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta'
        }).format(new Date());
        clk.textContent = t.replace('.', ':') + ' WIB';
      } catch {
        const d = new Date();
        clk.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      }
    };
    tickClock();
    setInterval(tickClock, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tickClock(); });
  }

  applyTheme(false);
})();
