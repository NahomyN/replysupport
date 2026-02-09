import { NextRequest, NextResponse } from 'next/server'
import { performStripeCallWithToken } from '@/lib/stripe-oauth'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req, 'POST, OPTIONS')
  try {
    const { access_token, refresh_token, subscriptionId, subscriptionItemId, newPriceId, proration_behavior } = await req.json()

    if (!access_token || !refresh_token) {
      return NextResponse.json(
        { error: { message: 'Missing required fields: access_token, refresh_token' } },
        { status: 400, headers: cors },
      )
    }

    if (!subscriptionId || !subscriptionItemId || !newPriceId) {
      return NextResponse.json(
        { error: { message: 'Missing required fields: subscriptionId, subscriptionItemId, newPriceId' } },
        { status: 400, headers: cors },
      )
    }

    const { result, newTokens } = await performStripeCallWithToken(access_token, refresh_token, async (stripe) => {
      return await stripe.subscriptions.update(subscriptionId, {
        items: [{ id: subscriptionItemId, price: newPriceId }],
        proration_behavior: proration_behavior || 'create_prorations',
      })
    })

    return NextResponse.json({
      subscriptionId: result.id,
      status: result.status,
      currentPeriodEnd: new Date(((result as unknown as Record<string, number>).current_period_end || 0) * 1000).toISOString(),
      plan: newPriceId,
      newTokens,
    }, { headers: cors })
  } catch (error: unknown) {
    logger.error('Stripe change plan error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json(
      { error: { message: 'Failed to change plan' } },
      { status: 500, headers: cors },
    )
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
