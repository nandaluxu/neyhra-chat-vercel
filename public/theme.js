/* ===== theme.js (v4): Pengalih Tema (Default vs Swiss Design) + Utility Strip + Smart Bento Packer =====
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

  /* ---------- Smart Bento Row Packer (tanpa blank space, tanpa fake featured di huruf pertama) ---------- */
  const parseNum = txt => {
    const s = String(txt || '').trim().toLowerCase().replace(',', '.');
    if (!s || s === '–' || s === '-') return 0;
    const m = s.match(/^([\d.]+)\s*([km])?$/);
    if (!m) return parseInt(s.replace(/\D/g, ''), 10) || 0;
    const v = parseFloat(m[1]) || 0;
    if (m[2] === 'm') return v * 1e6;
    if (m[2] === 'k') return v * 1e3;
    return v;
  };

  const nameHash = str => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  const getCols = () => {
    const w = window.innerWidth || 1280;
    if (w >= 1100) return 6;
    if (w >= 720) return 4;
    return 2;
  };

  let packRaf = 0;
  let lastCols = getCols();
  let obsMuted = false;

  function clearBento(grid) {
    if (!grid) return;
    grid.querySelectorAll('.b-tile.sw-wide, .b-tile.sw-wide-3, .b-tile[data-sw-top]').forEach(el => {
      el.classList.remove('sw-wide', 'sw-wide-3');
      el.removeAttribute('data-sw-top');
    });
  }

  function packBento() {
    const grid = document.getElementById('alllist');
    if (!grid) return;
    obsMuted = true;
    try {
      if (cur !== 'swiss' || dens !== 'std') {
        clearBento(grid);
        return;
      }
      const cols = getCols();
      lastCols = cols;

      // Kelompokkan .b-tile yang terlihat berdasarkan pembatas h3.b-letter
      const groups = [];
      let bucket = [];
      for (const ch of grid.children) {
        if (ch.classList.contains('hide') || ch.hidden || ch.style.display === 'none') continue;
        if (ch.classList.contains('b-letter')) {
          if (bucket.length) { groups.push(bucket); bucket = []; }
        } else if (ch.classList.contains('b-tile') && !ch.classList.contains('sk')) {
          bucket.push(ch);
        }
      }
      if (bucket.length) groups.push(bucket);

      for (const tiles of groups) {
        const n = tiles.length;
        for (const t of tiles) {
          t.classList.remove('sw-wide', 'sw-wide-3');
          t.removeAttribute('data-sw-top');
        }
        if (n === 0) continue;

        // Skor interaksi asli (likes * 2 + comments), tie-breaker hash nama agar tidak selalu nama pertama abjad
        const meta = tiles.map((el, idx) => {
          const likes = parseNum(el.querySelector('.b-sl')?.textContent);
          const cmts = parseNum(el.querySelector('.b-sc')?.textContent);
          const score = likes * 2 + cmts;
          return { el, idx, score, hash: nameHash(el.title || String(idx)) };
        });

        const ranked = meta.slice().sort((a, b) => (b.score - a.score) || (b.hash - a.hash));
        const topScore = ranked[0] ? ranked[0].score : 0;

        // Khusus 1 kartu di huruf tsb
        if (n === 1) {
          tiles[0].classList.add('sw-wide');
          if (topScore > 0) tiles[0].dataset.swTop = '1';
          continue;
        }

        // Khusus 2 kartu di desktop 6 kolom -> masing-masing span 3 (3+3=6, pas penuh)
        if (cols === 6 && n === 2) {
          tiles[0].classList.add('sw-wide-3');
          tiles[1].classList.add('sw-wide-3');
          if (topScore > 0) ranked[0].el.dataset.swTop = '1';
          continue;
        }
        // Khusus 2 kartu di tablet 4 kolom -> masing-masing span 2 (2+2=4, pas penuh)
        if (cols === 4 && n === 2) {
          tiles[0].classList.add('sw-wide');
          tiles[1].classList.add('sw-wide');
          if (topScore > 0) ranked[0].el.dataset.swTop = '1';
          continue;
        }

        // Hitung sisa kolom yang perlu ditutup agar baris terakhir rapat tanpa blank space
        let need = (cols - (n % cols)) % cols;
        if (need === 0) {
          // Sudah pas kelipatan kolom; tandai karakter paling populer (jika punya interaksi)
          if (topScore > 0) ranked[0].el.dataset.swTop = '1';
          continue;
        }

        // Tentukan rencana span (+2 untuk sw-wide-3, +1 untuk sw-wide) dari kandidat teratas
        const wantSpan = new Map();
        let remNeed = need;
        let rIdx = 0;

        // Jika butuh 4 atau 5 ekstra di 6-kolom dengan banyak kartu, pakai 1 kartu span-3 (+2) agar ritme bento bervariasi
        if (cols === 6 && remNeed >= 4 && n >= 7 && rIdx < ranked.length) {
          wantSpan.set(ranked[rIdx++].idx, 3);
          remNeed -= 2;
        }
        while (remNeed > 0 && rIdx < ranked.length) {
          wantSpan.set(ranked[rIdx++].idx, 2);
          remNeed -= 1;
        }

        // Terapkan berurutan sambil menjaga tidak ada celah di ujung baris (tanpa mengacak abjad)
        let col = 0;
        let carry2 = 0;
        let carry3 = 0;
        for (let i = 0; i < n; i++) {
          let sp = wantSpan.get(i) || 1;
          if (sp === 1) {
            if (carry3 > 0 && col + 3 <= cols) { sp = 3; carry3--; }
            else if (carry2 > 0 && col + 2 <= cols) { sp = 2; carry2--; }
          }
          if (sp === 3 && col + 3 > cols) {
            if (col + 2 <= cols) { sp = 2; carry2++; }
            else { sp = 1; carry3++; }
          } else if (sp === 2 && col + 2 > cols) {
            sp = 1;
            carry2++;
          }
          if (sp === 3) tiles[i].classList.add('sw-wide-3');
          else if (sp === 2) tiles[i].classList.add('sw-wide');
          col = (col + sp) % cols;
        }

        if (topScore > 0) ranked[0].el.dataset.swTop = '1';
      }
    } finally {
      obsMuted = false;
    }
  }

  function schedulePack() {
    if (packRaf) cancelAnimationFrame(packRaf);
    packRaf = requestAnimationFrame(() => {
      packRaf = 0;
      packBento();
    });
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
    schedulePack();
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

  /* ---------- Swiss Utility Strip (flat, tanpa pill berlebih, tombol tampilan pakai ikon + istilah umum) ---------- */
  const ICON_GRID =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="1.75" y="1.75" width="5.25" height="5.25" rx="1"/>' +
      '<rect x="9" y="1.75" width="5.25" height="5.25" rx="1"/>' +
      '<rect x="1.75" y="9" width="5.25" height="5.25" rx="1"/>' +
      '<rect x="9" y="9" width="5.25" height="5.25" rx="1"/>' +
    '</svg>';

  const ICON_COMPACT =
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' +
      '<rect x="1.75" y="1.75" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="6.4" y="1.75" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="11.05" y="1.75" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="1.75" y="6.4" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="6.4" y="6.4" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="11.05" y="6.4" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="1.75" y="11.05" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="6.4" y="11.05" width="3.2" height="3.2" rx=".7"/>' +
      '<rect x="11.05" y="11.05" width="3.2" height="3.2" rx=".7"/>' +
    '</svg>';

  const ICON_LIST =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M2.25 4h11.5M2.25 8h11.5M2.25 12h11.5"/>' +
    '</svg>';

  if (menu) {
    const mTop = menu.querySelector('.m-top');
    const bar = document.createElement('div');
    bar.className = 'sw-spec';
    bar.setAttribute('aria-label', 'Info status dan tampilan katalog');
    bar.innerHTML =
      '<div class="sw-spec-l">' +
        '<span class="sw-tag">SWISS // 02</span>' +
        '<span class="sw-sep" aria-hidden="true"></span>' +
        '<span class="sw-on hide" id="sw-on"><span id="sw-onum">0</span> online</span>' +
        '<span class="sw-clk" id="sw-clk">--:-- WIB</span>' +
      '</div>' +
      '<div class="sw-dens" role="group" aria-label="Mode tampilan">' +
        '<button type="button" data-d="std" title="Tampilan Grid">' + ICON_GRID + '<span>Grid</span></button>' +
        '<button type="button" data-d="compact" title="Tampilan Compact">' + ICON_COMPACT + '<span>Compact</span></button>' +
        '<button type="button" data-d="list" title="Tampilan List">' + ICON_LIST + '<span>List</span></button>' +
      '</div>';

    if (mTop && mTop.parentNode) mTop.insertAdjacentElement('afterend', bar);
    else menu.prepend(bar);

    // Sinkronkan jumlah online dari #online / #onum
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
      schedulePack();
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

    // Amati perubahan katalog (#alllist) saat render awal, filter, pencarian, atau statistik masuk
    const allList = document.getElementById('alllist');
    if (allList && typeof MutationObserver !== 'undefined') {
      new MutationObserver(() => {
        if (obsMuted || cur !== 'swiss' || dens !== 'std') return;
        schedulePack();
      }).observe(allList, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden']
      });
    }

    window.addEventListener('resize', () => {
      if (cur !== 'swiss' || dens !== 'std') return;
      const c = getCols();
      if (c !== lastCols) schedulePack();
    }, { passive: true });
  }

  applyTheme(false);
})();
