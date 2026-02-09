import { NextRequest, NextResponse } from 'next/server'

// Simple test endpoint to verify the enhanced customer search API
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: { message: 'Not available in production' } }, { status: 404 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const email = searchParams.get('email') || 'test@example.com'

    // Test the enhanced API structure without making actual Stripe calls
    const mockResponse = {
      found: true,
      searchParams: { email },
      customer: {
        id: 'cus_test123',
        email: email,
        name: 'Test Customer',
        created: Math.floor(Date.now() / 1000) - 86400, // 1 day ago
        subscriptions: [
          {
            id: 'sub_test123',
            status: 'active' as const,
            type: 'monthly' as const,
            current_period_start: Math.floor(Date.now() / 1000) - 86400,
            current_period_end: Math.floor(Date.now() / 1000) + 2592000, // 30 days from now
            cancel_at_period_end: false,
            items: [
              {
                id: 'si_test123',
                price: {
                  id: 'price_test123',
                  amount: 2900, // $29.00
                  currency: 'usd',
                  interval: 'month',
                },
                product: {
                  id: 'prod_test123',
                  name: 'Test Product',
                },
              },
            ],
          },
        ],
      },
    }

    return NextResponse.json({
      message: 'Enhanced customer search API test',
      apiStructure: mockResponse,
      endpoints: {
        search: '/api/stripe/customers/search',
        test: '/api/stripe/customers/search/test',
      },
    })
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error: 'Test endpoint error',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    )
  }
}
