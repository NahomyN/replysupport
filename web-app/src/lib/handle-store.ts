import { Redis } from '@upstash/redis'
import { logger } from './logger'

// Lightweight Redis-backed one-time handle store
// Uses Upstash HTTP-based Redis for Vercel serverless compatibility

let redis: Redis | null = null

function getRedis(): Redis {
  if (redis) return redis

  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN

  if (!url || !token) {
    if (process.env.REDIS_URL) {
      logger.warn('REDIS_URL is set but Upstash env vars are missing. ' +
        'ioredis has been replaced with @upstash/redis. ' +
        'Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN instead.')
    }
    throw new Error(
      'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required. ' +
      'Create a free Redis database at https://upstash.com and set these env vars.'
    )
  }

  redis = new Redis({ url, token })
  return redis
}

const keyOf = (h: string) => `oauth:handle:${h}`

export async function putHandle(handle: string, data: unknown, ttlSec = 120): Promise<void> {
  const r = getRedis()
  await r.set(keyOf(handle), JSON.stringify(data), { ex: ttlSec })
}

export async function takeHandle(handle: string): Promise<unknown | null> {
  const r = getRedis()
  const key = keyOf(handle)
  // Atomic get-and-delete: read then immediately delete
  const val = await r.get<string>(key)
  if (val === null) return null
  await r.del(key)
  // Upstash may return the value already parsed or as a string
  if (typeof val === 'string') {
    try { return JSON.parse(val) } catch { return val }
  }
  return val
}
