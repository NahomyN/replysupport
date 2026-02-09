import Redis from 'ioredis'

// Lightweight Redis-backed one-time handle store
// Uses a short TTL to keep OAuth handles ephemeral and single-use

let redis: Redis | null = null

function getRedis(): Redis {
  if (redis) return redis
  const url = process.env.REDIS_URL
  if (!url) {
    throw new Error('REDIS_URL is not configured')
  }
  redis = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
  })
  return redis
}

const keyOf = (h: string) => `oauth:handle:${h}`

async function ensureConnected(r: Redis): Promise<void> {
  if (r.status !== 'ready') {
    try { await r.connect() } catch { /* already connecting */ }
  }
}

export async function putHandle(handle: string, data: unknown, ttlSec = 120): Promise<void> {
  const r = getRedis()
  await ensureConnected(r)
  await r.set(keyOf(handle), JSON.stringify(data), 'EX', ttlSec)
}

export async function takeHandle(handle: string): Promise<unknown | null> {
  const r = getRedis()
  await ensureConnected(r)
  const key = keyOf(handle)
  // Atomic get-and-delete to prevent race conditions
  const val = await r.getdel(key)
  return val ? JSON.parse(val) : null
}
