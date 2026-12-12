/* ===== theme.js (v5): Pengalih Tema (Default vs Showcase) + Tombol Mode Tampilan Katalog =====
   Disimpan di localStorage ('theme': 'default' | 'swiss', 'sw_dens': 'std' | 'compact' | 'list').
   Tersedia di Pengaturan > Tampilan (#seg-theme). Tidak menyentuh fitur atau data obrolan apa pun. */
(() => {
  'use strict';

  const root = document.documentElement;
  const seg = document.getElementById('seg-theme');
  const menu = document.getElementById('menu');

  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };

  let cur = (get('theme') === 'swiss' || get('theme') === 'showcase') ? 'swiss' : 'default';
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

  /* ---------- Tombol Mode Tampilan (Ikon + Istilah Umum) di Header Katalog ---------- */
  const ICON_GRID =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="1.75" y="1.75" width="5.25" height="5.25" rx="1.2"/>' +
      '<rect x="9" y="1.75" width="5.25" height="5.25" rx="1.2"/>' +
      '<rect x="1.75" y="9" width="5.25" height="5.25" rx="1.2"/>' +
      '<rect x="9" y="9" width="5.25" height="5.25" rx="1.2"/>' +
    '</svg>';

  const ICON_COMPACT =
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' +
      '<rect x="1.75" y="1.75" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="6.4" y="1.75" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="11.05" y="1.75" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="1.75" y="6.4" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="6.4" y="6.4" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="11.05" y="6.4" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="1.75" y="11.05" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="6.4" y="11.05" width="3.2" height="3.2" rx=".8"/>' +
      '<rect x="11.05" y="11.05" width="3.2" height="3.2" rx=".8"/>' +
    '</svg>';

  const ICON_LIST =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M2.25 4h11.5M2.25 8h11.5M2.25 12h11.5"/>' +
    '</svg>';

  if (menu) {
    const catHead = menu.querySelector('.m-main > .b-head');
    if (catHead) {
      const sw = document.createElement('div');
      sw.className = 'sc-view';
      sw.setAttribute('role', 'group');
      sw.setAttribute('aria-label', 'Mode tampilan');
      sw.innerHTML =
        '<button type="button" data-d="std" title="Tampilan Grid">' + ICON_GRID + '<span>Grid</span></button>' +
        '<button type="button" data-d="compact" title="Tampilan Compact">' + ICON_COMPACT + '<span>Compact</span></button>' +
        '<button type="button" data-d="list" title="Tampilan List">' + ICON_LIST + '<span>List</span></button>';
      catHead.appendChild(sw);

      const syncDens = () => {
        sw.querySelectorAll('button').forEach(b => {
          const on = b.dataset.d === dens;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      };

      sw.addEventListener('click', e => {
        const b = e.target.closest('button[data-d]');
        if (!b || b.dataset.d === dens) return;
        dens = b.dataset.d;
        put('sw_dens', dens === 'std' ? null : dens);
        if (dens === 'std') root.removeAttribute('data-sw-dens');
        else root.dataset.swDens = dens;
        syncDens();
      });
      syncDens();
    }
  }

  applyTheme(false);
})();
