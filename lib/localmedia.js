import { r2Enabled, r2PublicUrl, r2Put, r2Delete } from './r2.js'

/* ===== Media storage adapter -> Cloudflare R2 (untuk Vercel serverless) =====
   Nama file & alias dipertahankan supaya semua pemanggil di lib/ tetap berjalan
   tanpa perlu mengubah import. */

export { r2Enabled, r2PublicUrl, r2Put, r2Delete }
export const mediaEnabled = r2Enabled
export const mediaUrl = r2PublicUrl
export const mediaPut = r2Put
export const mediaDelete = r2Delete
