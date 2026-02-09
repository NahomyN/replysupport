import { NextRequest, NextResponse } from 'next/server'
import { makeStripeApiCall } from '@/lib/stripe-oauth'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

// Types for enhanced response structure
interface SubscriptionStatus {
  id: string
  status: 'active' | 'inactive' | 'expired'
  type: 'monthly' | 'yearly' | 'unknown'
  current_period_start: number
  current_period_end: number
  cancel_at_period_end: boolean
  items: Array<{
    id: string
    price: {
      id: string
      amount: number
      currency: string
      interval: string | null
    }
    product: {
      id: string
      name: string
    }
  }>
}

interface CustomerData {
  id: string
  email: string
  name: string | null
  created: number
  subscriptions: SubscriptionStatus[]
}

// Simple email format validation
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// FINDING-12: Mask email in logs
function maskEmail(email: string): string {
  return email.replace(/^(.{2}).*(@.*)$/, '$1***$2')
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}

// Helper function to determine subscription status
function getSubscriptionStatus(subscription: Record<string, unknown>): 'active' | 'inactive' | 'expired' {
  const now = Math.floor(Date.now() / 1000)

  if (subscription.status === 'active') {
    return 'active'
  } else if (subscription.status === 'canceled' && (subscription.current_period_end as number) > now) {
    return 'active' // Still active until period end
  } else if (subscription.status === 'canceled' || subscription.status === 'incomplete_expired') {
    return 'expired'
  } else {
    return 'inactive'
  }
}

// Helper function to determine subscription type
function getSubscriptionType(subscription: Record<string, unknown>): 'monthly' | 'yearly' | 'unknown' {
  const items = subscription.items as Record<string, unknown> | undefined
  const data = items?.data as Array<Record<string, unknown>> | undefined
  const price = data?.[0]?.price as Record<string, unknown> | undefined
  const recurring = price?.recurring as Record<string, unknown> | undefined
  const interval = recurring?.interval
  if (interval === 'month') return 'monthly'
  if (interval === 'year') return 'yearly'
  return 'unknown'
}

// Helper function to format subscription data
function formatSubscriptionData(subscription: Record<string, unknown>): SubscriptionStatus {
  const items = subscription.items as Record<string, unknown>
  const itemsData = items.data as Array<Record<string, unknown>>
  return {
    id: subscription.id as string,
    status: getSubscriptionStatus(subscription),
    type: getSubscriptionType(subscription),
    current_period_start: subscription.current_period_start as number,
    current_period_end: subscription.current_period_end as number,
    cancel_at_period_end: subscription.cancel_at_period_end as boolean,
    items: itemsData.map((item: Record<string, unknown>) => {
      const price = item.price as Record<string, unknown>
      const recurring = price.recurring as Record<string, unknown> | undefined
      return {
        id: item.id as string,
        price: {
          id: price.id as string,
          amount: price.unit_amount as number,
          currency: price.currency as string,
          interval: (recurring?.interval as string) || null,
        },
        product: {
          id: price.product as string,
          name: price.product as string,
        },
      }
    }),
  }
}

export async function POST(req: NextRequest) {
  const startTime = Date.now()

  try {
    const { email, access_token: accessToken, refresh_token: refreshToken, debug } = await req.json()
    const debugFlag = (debug === true) || process.env.DEBUG_MODE === 'true'

    if (!email) {
      const cors = buildCorsHeaders(req, 'POST, OPTIONS')
      return NextResponse.json(
        {
          found: false,
          searchParams: { email: '' },
          customer: null,
          error: 'Missing required parameter: email',
        },
        { status: 400, headers: cors },
      )
    }

    // FINDING-11: Validate email format
    if (!EMAIL_REGEX.test(email)) {
      const cors = buildCorsHeaders(req, 'POST, OPTIONS')
      return NextResponse.json(
        {
          found: false,
          searchParams: { email },
          customer: null,
          error: 'Invalid email format',
        },
        { status: 400, headers: cors },
      )
    }

    if (!accessToken || !refreshToken) {
      const cors = buildCorsHeaders(req)
      return NextResponse.json(
        {
          found: false,
          searchParams: { email },
          customer: null,
          error: 'Missing required parameters: access_token, refresh_token',
        },
        { status: 400, headers: cors },
      )
    }

    // FINDING-11: Sanitize email - strip single quotes to prevent Stripe query injection
    const sanitizedEmail = email.replace(/'/g, '')

    // Search for customers by email using user's access token
    const customers = await makeStripeApiCall(accessToken, refreshToken, async (stripe) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const search = await (stripe.customers as any).search({
          query: `email:'${sanitizedEmail}'`,
          limit: 10,
        })
        return { data: search.data }
      } catch {
        // Fallback for accounts without search capability
        const list = await stripe.customers.list({ email: sanitizedEmail || undefined, limit: 10 })
        return { data: list.data }
      }
    })

    // Optional: surface account context for debugging
    const accountInfo = debugFlag
      ? await makeStripeApiCall(accessToken, refreshToken, async (stripe) => {
          try { return await stripe.accounts.retrieve() } catch { return null as unknown }
        })
      : null

    // If no customers found, return not found response
    if (!customers.data || customers.data.length === 0) {
      const cors = buildCorsHeaders(req, 'POST, OPTIONS')
      return NextResponse.json({
        found: false,
        searchParams: { email },
        customer: null,
        ...(debugFlag ? { debug: {
          account_id: (accountInfo as Record<string, unknown>)?.id,
          total_found: 0,
        } } : {}),
      }, { headers: cors })
    }

    // P-1: Only fetch subscriptions for the first customer match, not all via Promise.all
    const firstCustomer = customers.data[0] as Record<string, unknown>
    const subscriptions = await makeStripeApiCall(accessToken, refreshToken, async (stripe) => {
      return await stripe.subscriptions.list({
        customer: firstCustomer.id as string,
        limit: 10,
      })
    })

    const customer: CustomerData = {
      id: firstCustomer.id as string,
      email: firstCustomer.email as string,
      name: firstCustomer.name as string | null,
      created: firstCustomer.created as number,
      subscriptions: subscriptions.data.map((sub) => formatSubscriptionData(sub as unknown as Record<string, unknown>)),
    }

    const responseTime = Date.now() - startTime
    // FINDING-12: Mask email in logs
    logger.info('Customer search completed', { responseTimeMs: responseTime, email: maskEmail(email) })

    {
      const cors = buildCorsHeaders(req)
      return NextResponse.json({
        found: true,
        searchParams: { email },
        customer,
        ...(debugFlag ? { debug: {
          account_id: (accountInfo as Record<string, unknown>)?.id,
          total_found: customers.data.length,
          matched_customer_ids: customers.data.map((c: Record<string, unknown>) => c.id),
        } } : {}),
      }, { headers: cors })
    }
  } catch (error: unknown) {
    const responseTime = Date.now() - startTime
    logger.error('Stripe customer search error', {
      responseTimeMs: responseTime,
      message: error instanceof Error ? error.message : 'Unknown error',
    })

    const cors = buildCorsHeaders(req, 'POST, OPTIONS')
    return NextResponse.json(
      {
        found: false,
        searchParams: { email: '' },
        customer: null,
        error: 'Customer search failed',
      },
      { status: 500, headers: cors },
    )
  }
}
