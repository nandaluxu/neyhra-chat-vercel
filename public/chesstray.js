/* Catur di HP: tombol dock "Langkah & menu" membuka / menutup panel samping (daftar langkah, navigasi, menyerah, dll.)
   supaya papan tampil utuh tanpa scroll. Keadaan buka/tutup = kelas "ch-tray-open" di #games, jadi tidak ikut hilang saat
   games.js / chessmp.js menggambar ulang layar. Tombolnya bertanda [data-tray] (dibuat games.js & chessmp.js); gayanya di chessfit.css. */
(function () {
  'use strict';
  const OPEN = 'ch-tray-open';
  const host = () => document.getElementById('games');
  function sync() {
    const g = host(); if (!g) return;
    const on = g.classList.contains(OPEN) ? 'true' : 'false';
    document.querySelectorAll('[data-tray]').forEach(b => { if (b.getAttribute('aria-expanded') !== on) b.setAttribute('aria-expanded', on); });
  }
  function set(open) { const g = host(); if (!g) return; g.classList.toggle(OPEN, open); sync(); }

  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-tray]'); if (!b) return;
    const g = host(); if (!g) return;
    set(!g.classList.contains(OPEN));
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && host() && host().classList.contains(OPEN)) set(false); });

  function watch() {
    const g = host(); if (!g) return;
    // layar digambar ulang -> tombol baru, sinkronkan aria-expanded; keluar dari permainan -> panel tertutup lagi untuk game berikutnya
    new MutationObserver(() => { if (!g.classList.contains('ch-ingame') && g.classList.contains(OPEN)) g.classList.remove(OPEN); sync(); })
      .observe(g, { attributes: true, attributeFilter: ['class'] });
    const body = document.getElementById('gmbody');
    if (body) new MutationObserver(sync).observe(body, { childList: true, subtree: true });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
