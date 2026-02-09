import { NextRequest, NextResponse } from 'next/server'
import { validateOAuthConfig, getOAuthConfig } from '@/lib/config-validation'
import { createNonce, signState, isReturnToAllowed } from '@/lib/oauth-state'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const returnTo = searchParams.get('redirect_uri')

    if (!returnTo) {
      return NextResponse.json(
        { error: { message: 'Missing required parameter: redirect_uri' } },
        { status: 400 },
      )
    }

    if (!isReturnToAllowed(returnTo)) {
      return NextResponse.json(
        { error: { message: 'Invalid return URL' } },
        { status: 400 },
      )
    }

    // Validate OAuth configuration
    const configValidation = validateOAuthConfig()
    if (!configValidation.isValid) {
      return NextResponse.json(
        {
          error: {
            message: 'OAuth configuration invalid',
            details: configValidation.errors,
          },
        },
        { status: 500 },
      )
    }

    // Get validated OAuth configuration
    const { clientId, redirectUri: stripeRedirectUri } = getOAuthConfig()

    // Create nonce and set cookie for short TTL
    const nonce = createNonce()
    const state = signState({ nonce, returnTo, ts: Date.now() })
    const resHeaders = new Headers()
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
    resHeaders.append('Set-Cookie', `rs_oauth_nonce=${nonce}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`)

    // Build Stripe OAuth authorization URL
    const authUrl = new URL('https://connect.stripe.com/oauth/authorize')
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('scope', 'read_write')
    authUrl.searchParams.set('redirect_uri', stripeRedirectUri)
    authUrl.searchParams.set('state', state)

    const headers = buildCorsHeaders(req, 'GET, OPTIONS')
    return new NextResponse(JSON.stringify({
      authUrl: authUrl.toString(),
      clientId,
    }), { headers: new Headers([...Array.from(resHeaders.entries()), ...Array.from(headers.entries())]) })
  } catch (error: unknown) {
    logger.error('Stripe OAuth authorize error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json(
      { error: { message: 'Failed to generate authorization URL' } },
      { status: 500 },
    )
  }
}
