import Stripe from 'stripe'
import { STRIPE_API_VERSION } from './constants'

// Lazy singleton - only created when first accessed
let stripeInstance: Stripe | null = null

// Helper function to get Stripe client
export const getStripeClient = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not configured')
  }
  if (!stripeInstance) {
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: STRIPE_API_VERSION,
      typescript: true,
    })
  }
  return stripeInstance
}

// Helper function to check if we're in test mode
export const isTestMode = () => {
  return process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ?? true
}

// Helper function to get publishable key
export const getPublishableKey = () => {
  return process.env.STRIPE_PUBLISHABLE_KEY || ''
}

// Export types for use in other files
export type StripeCustomer = Stripe.Customer
export type StripeSubscription = Stripe.Subscription
export type StripeRefund = Stripe.Refund
export type StripeCharge = Stripe.Charge
export type StripePrice = Stripe.Price
export type StripeProduct = Stripe.Product

export default getStripeClient
