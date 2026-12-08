/* Web Worker: balasan AI Catur vs AI (solo) di luar thread UI, supaya animasi/tap tidak tersendat saat AI mikir (kedalaman 3 bisa ratusan ms).
   Masuk  { id, st:{b,t,c,e,h}, L:{depth,rand,near} }   Keluar { id, m: langkah | null }
   Modul worker (type:'module'): browser lama yang tidak mendukungnya otomatis jatuh ke AI di thread utama (lihat chAi di games.js). */
import { aiMove } from './chesscore.js';
self.onmessage = e => {
  const { id, st, L } = e.data || {};
  let m = null;
  try { m = aiMove(st, L) || null; } catch { m = undefined; }   // undefined = gagal -> client menghitung sendiri
  self.postMessage({ id, m });
};
