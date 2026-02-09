import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { performStripeCallWithToken } from '@/lib/stripe-oauth'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req, 'POST, OPTIONS')
  try {
    const { access_token, refresh_token, chargeId, customerId, amount, reason } = await req.json()

    if (!access_token || !refresh_token) {
      return NextResponse.json(
        { error: { message: 'Missing required fields: access_token, refresh_token' } },
        { status: 400, headers: cors },
      )
    }

    // Resolve target charge: prefer provided chargeId; otherwise try to find latest paid charge for the customer
    const resolveChargeId = async (): Promise<string> => {
      if (chargeId) return chargeId
      if (!customerId) {
        throw new Error('Missing required field: chargeId or customerId')
      }
      // Fetch latest invoice for the customer and take its charge
      const { result: invoices } = await performStripeCallWithToken(access_token, refresh_token, async (stripe) => {
        return await stripe.invoices.list({ customer: customerId, limit: 1 })
      })
      const invoice = invoices.data?.[0] as unknown as Record<string, unknown> | undefined
      const candidateCharge = invoice?.charge
      if (typeof candidateCharge === 'string' && candidateCharge) return candidateCharge
      // Fallback: get latest payment intent and use its latest charge
      if (invoice?.payment_intent) {
        const rawPi = invoice.payment_intent
        const piId = typeof rawPi === 'string' ? rawPi : (rawPi as Record<string, unknown>).id
        const { result: piResult } = await performStripeCallWithToken(access_token, refresh_token, async (stripe) => {
          return await stripe.paymentIntents.retrieve(piId as string, { expand: ['latest_charge'] })
        })
        const lc = piResult.latest_charge
        if (typeof lc === 'string') return lc
        if (lc && typeof lc === 'object' && 'id' in lc) return (lc as Stripe.Charge).id
      }
      throw new Error('Could not resolve a charge for refund')
    }

    const targetChargeId = await resolveChargeId()

    const { result: refund, newTokens } = await performStripeCallWithToken(access_token, refresh_token, async (stripe) => {
      return await stripe.refunds.create({
        charge: targetChargeId,
        amount: typeof amount === 'number' ? Math.round(amount * 100) : undefined,
        reason: reason as Stripe.RefundCreateParams.Reason,
      })
    })

    return NextResponse.json({
      refundId: refund.id,
      status: refund.status,
      amount: refund.amount,
      chargeId: refund.charge,
      reason: refund.reason,
      newTokens,
    }, { headers: cors })
  } catch (error: unknown) {
    logger.error('Stripe refund error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json(
      { error: { message: 'Failed to process refund' } },
      { status: 500, headers: cors },
    )
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
