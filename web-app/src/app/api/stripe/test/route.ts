import { NextRequest, NextResponse } from 'next/server'
import { getStripeClient, isTestMode } from '@/lib/stripe'
import { logger } from '@/lib/logger'

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function GET(_req: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: { message: 'Not available in production' } }, { status: 404 })
  }

  try {
    // Check if Stripe key is configured
    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json({
        success: false,
        testMode: true,
        message: 'Stripe client initialized but no API key configured',
        error: 'STRIPE_SECRET_KEY environment variable not set',
      })
    }

    const stripe = getStripeClient()
    const testMode = isTestMode()

    // Test basic Stripe connection by listing customers (limit 1)
    const customers = await stripe.customers.list({ limit: 1 })

    return NextResponse.json({
      success: true,
      testMode,
      message: 'Stripe client initialized successfully',
      customerCount: customers.data.length,
    })
  } catch (error: unknown) {
    logger.error('Stripe test error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json(
      {
        success: false,
        testMode: isTestMode(),
        error: {
          message: 'Failed to initialize Stripe client',
          details: error instanceof Error ? error.message : 'Unknown error',
        },
      },
      { status: 500 },
    )
  }
}
