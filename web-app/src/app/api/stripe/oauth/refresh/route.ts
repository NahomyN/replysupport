import { NextRequest, NextResponse } from 'next/server'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req)
  try {
    const { refreshToken } = await req.json()

    if (!refreshToken) {
      return NextResponse.json(
        { error: { message: 'Missing required field: refreshToken' } },
        { status: 400, headers: cors },
      )
    }

    // Exchange refresh token for new access token
    const tokenResponse = await fetch('https://connect.stripe.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_secret: process.env.STRIPE_SECRET_KEY!,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    })

    if (!tokenResponse.ok) {
      const errorData = await tokenResponse.json()
      // FINDING-09: Log details server-side only, return generic message to client
      logger.error('Stripe token refresh error', { status: tokenResponse.status, errorType: errorData?.error })
      return NextResponse.json(
        { error: { message: 'Failed to refresh token' } },
        { status: 500, headers: cors },
      )
    }

    const tokenData = await tokenResponse.json()

    return NextResponse.json({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      stripe_user_id: tokenData.stripe_user_id,
      scope: tokenData.scope,
    }, { headers: cors })
  } catch (error: unknown) {
    // FINDING-09: Log details server-side, return generic message
    logger.error('Stripe OAuth refresh error', {
      message: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json(
      { error: { message: 'Failed to refresh token' } },
      { status: 500, headers: cors },
    )
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
