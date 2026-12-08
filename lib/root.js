// Lokasi root proyek (folder yang berisi char/, data/, public/) untuk server VPS jalan-lurus.
// Normalnya root = satu tingkat di atas lib/; process.cwd() dipakai kalau server dijalankan
// dari folder lain (mis. systemd WorkingDirectory). Kandidat lain hanya cadangan aman.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const cands = [
  path.join(here, '..'),
  process.cwd(),
  path.join(here, '..', '..'),
  path.join(here, '..', '..', '..')
].filter(Boolean)

export const ROOT = cands.find(d => { try { return fs.statSync(path.join(d, 'char')).isDirectory() } catch { return false } }) || cands[0]
