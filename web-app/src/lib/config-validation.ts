// Configuration validation utility for OAuth and Stripe setup

export interface ConfigValidation {
  isValid: boolean
  errors: string[]
  warnings: string[]
  config: Record<string, string>
}

function maskPresence(value: string | undefined): string {
  return value ? '***set***' : 'missing'
}

export const validateOAuthConfig = (): ConfigValidation => {
  const errors: string[] = []
  const warnings: string[] = []

  // Required environment variables
  const requiredVars = {
    STRIPE_CLIENT_ID: process.env.STRIPE_CLIENT_ID,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  }

  // Optional environment variables with defaults
  const optionalVars = {
    STRIPE_REDIRECT_URI: process.env.STRIPE_REDIRECT_URI,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  }

  // Check required variables
  Object.entries(requiredVars).forEach(([key, value]) => {
    if (!value) {
      errors.push(`${key} is required but not set`)
    }
  })

  // Check optional variables and provide warnings
  if (!optionalVars.NEXT_PUBLIC_APP_URL) {
    warnings.push('NEXT_PUBLIC_APP_URL not set, using default: http://localhost:3000')
  }

  if (!optionalVars.STRIPE_REDIRECT_URI) {
    warnings.push('STRIPE_REDIRECT_URI not set, using default callback path')
  }

  // Validate Stripe client ID format
  if (requiredVars.STRIPE_CLIENT_ID && !requiredVars.STRIPE_CLIENT_ID.startsWith('ca_')) {
    errors.push('STRIPE_CLIENT_ID should start with "ca_" (Connect app client ID)')
  }

  // Validate Stripe secret key format
  if (requiredVars.STRIPE_SECRET_KEY) {
    if (!requiredVars.STRIPE_SECRET_KEY.startsWith('sk_')) {
      errors.push('STRIPE_SECRET_KEY should start with "sk_" (secret key)')
    }
    if (requiredVars.STRIPE_SECRET_KEY.startsWith('sk_live_') && process.env.NODE_ENV !== 'production') {
      warnings.push('Using live Stripe secret key in non-production environment')
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    config: {
      STRIPE_CLIENT_ID: maskPresence(requiredVars.STRIPE_CLIENT_ID),
      STRIPE_SECRET_KEY: maskPresence(requiredVars.STRIPE_SECRET_KEY),
      STRIPE_REDIRECT_URI: maskPresence(optionalVars.STRIPE_REDIRECT_URI),
      NEXT_PUBLIC_APP_URL: maskPresence(optionalVars.NEXT_PUBLIC_APP_URL),
    }
  }
}

export const getOAuthConfig = () => {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const redirectUri = process.env.STRIPE_REDIRECT_URI || `${baseUrl}/api/stripe/oauth/callback`

  return {
    clientId: process.env.STRIPE_CLIENT_ID!,
    secretKey: process.env.STRIPE_SECRET_KEY!,
    redirectUri,
    baseUrl,
  }
}
