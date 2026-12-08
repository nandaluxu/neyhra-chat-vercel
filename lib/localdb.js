import { MongoClient } from 'mongodb'

/* ===== MongoDB adapter (menggantikan localdb untuk Vercel serverless & dev) =====
   Nama file dipertahankan (lib/localdb.js) supaya semua modul di lib/ tidak perlu
   mengubah path import. Koneksi di-cache di globalThis agar warm invocation Vercel
   memakai ulang pool koneksi yang sama. */

export const mongoEnabled = () => !!String(process.env.MONGODB_URI || '').trim()

function getClientPromise() {
  const uri = String(process.env.MONGODB_URI || '').trim()
  if (!uri) throw new Error('MONGODB_URI belum diatur')
  if (!globalThis.__neyhraMongo) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    })
    globalThis.__neyhraMongo = client.connect().catch(e => {
      globalThis.__neyhraMongo = null
      throw e
    })
  }
  return globalThis.__neyhraMongo
}

export async function getDb() {
  const client = await getClientPromise()
  return client.db()
}

export async function col(name) {
  const db = await getDb()
  return db.collection(name)
}

export async function pingDb() {
  const t = Date.now()
  const db = await getDb()
  await db.command({ ping: 1 })
  return Date.now() - t
}

const done = new Set()
export async function ensureIndexes(name, specs) {
  if (done.has(name)) return
  const c = await col(name)
  for (const [keys, opts = {}] of specs) {
    try {
      await c.createIndex(keys, opts)
    } catch (e) {
      // Abaikan konflik opsi/nama index yang sudah ada di MongoDB (kode 85/86)
      if (e?.code !== 85 && e?.code !== 86) throw e
    }
  }
  done.add(name)
}

// No-op: TTL index ditangani langsung oleh MongoDB.
export function startSweeper() { return null }
