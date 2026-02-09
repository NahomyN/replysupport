import { NextRequest, NextResponse } from 'next/server'
import { buildCorsHeaders } from '@/lib/utils'
import { RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS, BODY_SIZE_LIMIT_BYTES } from '@/lib/constants'
import { logger } from '@/lib/logger'

// In-memory rate limit store
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()

function getRateLimitKey(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || 'unknown'
}

function checkRateLimit(key: string): { allowed: boolean; remaining: number } {
  const now = Date.now()
  const entry = rateLimitMap.get(key)

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 }
  }

  entry.count++
  if (entry.count > RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0 }
  }

  return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - entry.count }
}

// Paths that skip auth (used when HMAC_SECRET is set)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const AUTH_SKIP_PATHS = [
  '/api/health',
  '/api/stripe/oauth/callback',
  '/api/stripe/oauth/authorize',
  '/api/stripe/test',
  '/api/stripe/oauth/test-config',
  '/api/stripe/customers/search/test',
]

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Only apply to API routes
  if (!pathname.startsWith('/api/')) {
    return NextResponse.next()
  }

  // Handle OPTIONS preflight globally
  if (request.method === 'OPTIONS') {
    const corsHeaders = buildCorsHeaders(request)
    return new NextResponse(null, { status: 204, headers: corsHeaders })
  }

  // Rate limiting
  const rateLimitKey = getRateLimitKey(request)
  const { allowed, remaining } = checkRateLimit(rateLimitKey)
  if (!allowed) {
    logger.warn('Rate limit exceeded', { ip: rateLimitKey, path: pathname })
    return NextResponse.json(
      { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests' } },
      { status: 429 },
    )
  }

  // Body size limit check
  const contentLength = request.headers.get('content-length')
  if (contentLength && parseInt(contentLength, 10) > BODY_SIZE_LIMIT_BYTES) {
    return NextResponse.json(
      { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } },
      { status: 413 },
    )
  }

  // Add CORS headers to response
  const response = NextResponse.next()
  const corsHeaders = buildCorsHeaders(request)
  corsHeaders.forEach((value, key) => {
    response.headers.set(key, value)
  })

  // Add rate limit headers
  response.headers.set('X-RateLimit-Remaining', String(remaining))

  return response
}

export const config = {
  matcher: '/api/:path*',
}
