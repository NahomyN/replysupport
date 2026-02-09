import { NextRequest, NextResponse } from 'next/server'
import { performStripeCallWithToken } from '@/lib/stripe-oauth'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req, 'POST, OPTIONS')
  try {
    const { access_token, refresh_token, subscriptionId, cancelAtPeriodEnd = false } = await req.json()

    if (!access_token || !refresh_token) {
      return NextResponse.json(
        { error: { message: 'Missing required fields: access_token, refresh_token' } },
        { status: 400, headers: cors },
      )
    }

    if (!subscriptionId) {
      return NextResponse.json(
        { error: { message: 'Missing required field: subscriptionId' } },
        { status: 400, headers: cors },
      )
    }

    const { result, newTokens } = await performStripeCallWithToken(access_token, refresh_token, async (stripe) => {
      if (cancelAtPeriodEnd) {
        return await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true })
      }
      return await stripe.subscriptions.cancel(subscriptionId)
    })

    return NextResponse.json({
      subscriptionId: result.id,
      status: result.status,
      canceledAt: result.canceled_at,
      cancelAtPeriodEnd: result.cancel_at_period_end,
      currentPeriodEnd: (result as unknown as Record<string, unknown>).current_period_end,
      newTokens,
    }, { headers: cors })
  } catch (error: unknown) {
    logger.error('Stripe subscription cancel error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json(
      { error: { message: 'Failed to cancel subscription' } },
      { status: 500, headers: cors },
    )
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
