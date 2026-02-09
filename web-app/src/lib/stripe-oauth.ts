import Stripe from 'stripe'
import { STRIPE_API_VERSION } from './constants'
import { logger } from './logger'

// Helper function to create Stripe client with user's access token
export const getStripeClientWithToken = (accessToken: string): Stripe => {
  return new Stripe(accessToken, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
  })
}

// Helper function to refresh access token by calling Stripe directly
export const refreshStripeToken = async (refreshToken: string) => {
  try {
    const clientSecret = process.env.STRIPE_SECRET_KEY
    if (!clientSecret) {
      throw new Error('STRIPE_SECRET_KEY is not configured')
    }

    const response = await fetch('https://connect.stripe.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_secret: clientSecret,
      }),
    })

    if (!response.ok) {
      const errorBody = await response.text()
      throw new Error(`Failed to refresh token: ${response.status} ${errorBody}`)
    }

    return await response.json()
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error('Failed to refresh Stripe token', { error: message })
    throw error
  }
}

// Helper function to make authenticated Stripe API calls
export const makeStripeApiCall = async <T>(
  accessToken: string,
  refreshToken: string,
  apiCall: (stripe: Stripe) => Promise<T>
): Promise<T> => {
  try {
    const stripe = getStripeClientWithToken(accessToken)
    return await apiCall(stripe)
  } catch (error: unknown) {
    const stripeError = error as { code?: string; statusCode?: number }
    // If the error is due to expired token, try to refresh
    if (stripeError.code === 'authentication_required' || stripeError.statusCode === 401) {
      try {
        const newTokens = await refreshStripeToken(refreshToken)
        const refreshedStripe = getStripeClientWithToken(newTokens.access_token)
        return await apiCall(refreshedStripe)
      } catch (refreshError: unknown) {
        const refreshMessage = refreshError instanceof Error ? refreshError.message : String(refreshError)
        logger.error('Failed to refresh token and retry API call', { error: refreshMessage })
        throw refreshError
      }
    }
    throw error
  }
}

// Helper function that returns both result and optionally new tokens if refresh was needed
export const performStripeCallWithToken = async <T>(
  accessToken: string,
  refreshToken: string,
  apiCall: (stripe: Stripe) => Promise<T>
): Promise<{ result: T; newTokens?: { access_token: string; refresh_token?: string; stripe_user_id?: string; scope?: string } }> => {
  try {
    const stripe = getStripeClientWithToken(accessToken)
    const result = await apiCall(stripe)
    return { result }
  } catch (error: unknown) {
    const stripeError = error as { code?: string; statusCode?: number }
    const isAuthError = stripeError?.code === 'authentication_required' || stripeError?.statusCode === 401
    if (!isAuthError) throw error

    // Attempt refresh once
    const newTokens = await refreshStripeToken(refreshToken)
    const refreshedStripe = getStripeClientWithToken(newTokens.access_token)
    const result = await apiCall(refreshedStripe)
    return { result, newTokens }
  }
}
