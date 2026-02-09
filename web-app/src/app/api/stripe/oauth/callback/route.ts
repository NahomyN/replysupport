import { NextRequest, NextResponse } from 'next/server'
import { verifyState } from '@/lib/oauth-state'
import crypto from 'crypto'
import { putHandle } from '@/lib/handle-store'
import { logger } from '@/lib/logger'

// Safe error redirect - always goes to a known safe page, never to user-supplied state
function safeErrorRedirect(message: string): NextResponse {
  const url = new URL('/oauth-error', process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  url.searchParams.set('error', message)
  return NextResponse.redirect(url.toString())
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    const error = searchParams.get('error')

    // FINDING-03: Verify state FIRST before using it for any redirect
    // On error paths, redirect to safe error page, not to unverified state URL
    if (error) {
      logger.error('Stripe OAuth error from provider', { error })
      return safeErrorRedirect(error)
    }

    if (!code) {
      return safeErrorRedirect('No authorization code received')
    }

    if (!state) {
      return safeErrorRedirect('No state parameter received')
    }

    // Validate signed state and cookie nonce
    const parsed = verifyState(state)
    if (!parsed) {
      return safeErrorRedirect('Invalid state')
    }
    const cookie = req.headers.get('cookie') || ''
    const m = /(?:^|;\s*)rs_oauth_nonce=([^;]+)/.exec(cookie)
    const cookieNonce = m && m[1]
    if (!cookieNonce || cookieNonce !== parsed.nonce) {
      return safeErrorRedirect('State mismatch')
    }

    // Exchange authorization code for access token
    const tokenResponse = await fetch('https://connect.stripe.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_secret: process.env.STRIPE_SECRET_KEY!,
        code: code,
        grant_type: 'authorization_code',
      }),
    })

    if (!tokenResponse.ok) {
      await tokenResponse.json() // consume body
      logger.error('Stripe token exchange error', { status: tokenResponse.status })
      return safeErrorRedirect('Failed to exchange authorization code')
    }

    const tokenData = await tokenResponse.json()

    // Create opaque UUID handle and store tokens in Redis for 2 minutes
    const handle = crypto.randomUUID()
    await putHandle(handle, {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      stripe_user_id: tokenData.stripe_user_id,
      scope: tokenData.scope,
    }, 120)

    // FINDING-07: Pass handle via URL fragment instead of query param to prevent server-side logging
    const redirectUrl = new URL(parsed.returnTo)
    const res = NextResponse.redirect(`${redirectUrl.toString()}#oauth_handle=${handle}`)

    // Clear nonce cookie
    res.headers.append('Set-Cookie', 'rs_oauth_nonce=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0')
    return res
  } catch (error: unknown) {
    logger.error('Stripe OAuth callback error', {
      message: error instanceof Error ? error.message : 'Unknown error',
    })
    return safeErrorRedirect('OAuth callback failed')
  }
}
