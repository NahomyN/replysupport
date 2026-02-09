import { NextRequest, NextResponse } from 'next/server'
import { validateOAuthConfig, getOAuthConfig } from '@/lib/config-validation'

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function GET(_req: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: { message: 'Not available in production' } }, { status: 404 })
  }

  try {
    const configValidation = validateOAuthConfig()
    const oauthConfig = getOAuthConfig()

    const config = {
      STRIPE_CLIENT_ID: process.env.STRIPE_CLIENT_ID ? 'Set' : 'Missing',
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ? 'Set' : 'Missing',
      STRIPE_REDIRECT_URI: oauthConfig.redirectUri,
      NEXT_PUBLIC_APP_URL: oauthConfig.baseUrl,
    }

    return NextResponse.json({
      status: configValidation.isValid ? 'Ready for OAuth testing' : 'Configuration issues found',
      isValid: configValidation.isValid,
      config,
      errors: configValidation.errors,
      warnings: configValidation.warnings,
      recommendations: configValidation.isValid ? [] : [
        'Fix the configuration errors listed above',
        'Ensure STRIPE_CLIENT_ID is set to your Connect app client ID',
        'Ensure STRIPE_SECRET_KEY is set to your Stripe secret key',
        'Configure redirect URI in Stripe Connect app dashboard',
      ],
    })
  } catch (error: unknown) {
    return NextResponse.json(
      { error: 'Failed to check configuration', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    )
  }
}
