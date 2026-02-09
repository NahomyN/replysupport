// TypeScript type definitions for ReplySupport Chrome Extension

// Stripe API Types
export interface StripePrice {
  id: string;
  amount: number;
  currency: string;
  interval: string | null;
}

export interface StripeProduct {
  id: string;
  name: string;
}

export interface StripeSubscriptionItem {
  id: string;
  price: StripePrice;
  product: StripeProduct;
}

export interface StripeSubscription {
  id: string;
  status: 'active' | 'canceled' | 'incomplete' | 'incomplete_expired' | 'past_due' | 'trialing' | 'unpaid';
  type: 'monthly' | 'yearly' | 'unknown';
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  items: StripeSubscriptionItem[];
}

export interface CustomerData {
  id: string;
  email: string;
  name: string | null;
  created: number;
  subscriptions: StripeSubscription[];
}

export interface EnhancedSearchResponse {
  found: boolean;
  searchParams: { email: string };
  customer: CustomerData | null;
  error?: string;
}

// Email Content Types
export interface EmailContent {
  subject: string;
  sender: string;
  body: string;
  timestamp: string;
}

// Action Types
export interface Action {
  type: string;
  priority: 'high' | 'medium' | 'low';
  description: string;
  buttonText: string;
}

// Cache Types
export interface CachedCustomerData {
  data: EnhancedSearchResponse;
  timestamp: number;
}

// Configuration Types
export interface ExtensionConfig {
  CACHE_DURATION_MINUTES: number;
  DEBOUNCE_DELAY_MS: number;
  API_TIMEOUT_MS: number;
  API_ENDPOINT: string;
}

// Message Types
export interface ChromeMessage {
  type: 'ANALYZE_EMAIL' | 'SEARCH_CUSTOMER' | 'GET_SETTINGS' | 'EXECUTE_ACTION' | 'GENERATE_DRAFT' | 'LOG_APPROVAL' | 'UPDATE_SETTINGS' | 'TELEMETRY_EVENT';
  email?: string;
  data?: any;
  action?: string;
  emailContent?: EmailContent;
  payload?: any;
  settings?: any;
}

export interface ChromeResponse {
  success: boolean;
  data?: any;
  error?: string;
}

// UI Element Types
export interface CustomerStatusElements {
  container: HTMLElement | null;
  email: HTMLElement | null;
  status: HTMLElement | null;
  details: HTMLElement | null;
}

// Logger Types
export interface Logger {
  enabled: boolean;
  info: (...args: any[]) => void;
  warn: (...args: any[]) => void;
  error: (...args: any[]) => void;
}
