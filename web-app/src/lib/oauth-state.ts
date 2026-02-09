import crypto from 'crypto'
import { OAUTH_STATE_MAX_AGE_MS } from './constants'

type OAuthStatePayload = {
  nonce: string
  returnTo: string
  ts: number
}

const encoder = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
const decoder = (b64: string) => JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'))

function getSecret(): string {
  const secret = process.env.CSRF_SECRET || process.env.JWT_SECRET
  if (!secret) {
    throw new Error('CSRF_SECRET or JWT_SECRET environment variable is required')
  }
  return secret
}

export function createNonce(length = 16) {
  return crypto.randomBytes(length).toString('hex')
}

export function signState(payload: OAuthStatePayload): string {
  const secret = getSecret()
  const body = encoder(payload)
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyState(state: string): OAuthStatePayload | null {
  try {
    const secret = getSecret()
    const [body, sig] = state.split('.')
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url')
    if (!sig || Buffer.byteLength(sig) !== Buffer.byteLength(expected)) return null
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
    const parsed = decoder(body)
    if (!parsed || typeof parsed.nonce !== 'string' || typeof parsed.returnTo !== 'string') return null

    // Reject tokens older than the configured max age
    if (typeof parsed.ts !== 'number') return null
    const age = Date.now() - parsed.ts
    if (age > OAUTH_STATE_MAX_AGE_MS || age < -OAUTH_STATE_MAX_AGE_MS) return null

    return parsed as OAuthStatePayload
  } catch {
    return null
  }
}

export function isReturnToAllowed(url: string) {
  try {
    const u = new URL(url)
    const allowed = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean)

    // Allow Chrome Identity redirect origin only for the configured extension ID
    const chromiumAppOrg = '.chromiumapp.org'
    if (u.host.endsWith(chromiumAppOrg)) {
      const extensionId = process.env.EXTENSION_ID
      if (!extensionId) return false
      const expectedHost = `${extensionId}${chromiumAppOrg}`
      return u.host === expectedHost
    }

    if (allowed.length === 0) return false
    return allowed.some(origin => {
      try {
        const o = new URL(origin)
        return o.origin === u.origin
      } catch {
        return false
      }
    })
  } catch {
    return false
  }
}
