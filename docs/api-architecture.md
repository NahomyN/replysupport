# ReplySupport API Architecture

## Overview

This document defines the backend API architecture for ReplySupport. The API powers a Gmail-first Chrome extension UI. There is no agent-facing web dashboard; only a minimal founder admin view may be provided for analytics and health.

> **Implementation Status (2026-02-08):** Many endpoints and features documented below are **planned but not yet implemented**. The currently implemented endpoints are listed in the [Implemented Endpoints](#implemented-endpoints) section. Items marked **(PLANNED)** do not exist in the codebase yet.

## Technology Stack

- **Framework**: NextJS API Routes (implemented)
- **Authentication**: JWT tokens with refresh mechanism **(PLANNED -- not implemented)**
- **Validation**: Zod for request/response validation **(PLANNED -- Zod is not installed)**
- **Rate Limiting**: Upstash Redis for rate limiting **(PLANNED -- not implemented)**
- **Monitoring**: Sentry for error tracking **(PLANNED -- not configured)**
- **Documentation**: OpenAPI/Swagger **(PLANNED -- not implemented)**

## Base Configuration

```typescript
// Base API configuration
const API_CONFIG = {
  baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api',
  version: 'v1',
  timeout: 30000,
  retries: 3
};
```

## Implemented Endpoints

The following endpoints currently exist in the codebase (under `web-app/src/app/api/`):

| Endpoint | Method | Description | Auth | CORS |
|----------|--------|-------------|------|------|
| `/api/health` | GET | Basic health check (status + timestamp) | None | None |
| `/api/generate-draft` | POST | AI draft generation via OpenAI Responses API | None | Yes |
| `/api/actions/execute` | POST | Execute an action (MVP stub, no persistence) | None | Yes* |
| `/api/approvals/log` | POST | Log an approval (MVP stub, no persistence) | None | Yes* |
| `/api/stripe/oauth/authorize` | GET | Initiate Stripe OAuth flow | None | Yes |
| `/api/stripe/oauth/callback` | GET | Stripe OAuth callback handler | None | None |
| `/api/stripe/oauth/complete` | POST | Exchange OAuth handle for tokens | None | Yes |
| `/api/stripe/oauth/refresh` | POST | Refresh Stripe OAuth token | None | **No** |
| `/api/stripe/customers/search` | POST | Search Stripe customers by email | None | Yes* |
| `/api/stripe/refund` | POST | Process Stripe refund | None | **No** |
| `/api/stripe/change-plan` | POST | Change subscription plan | None | **No** |
| `/api/stripe/subscriptions/cancel` | POST | Cancel subscription | None | **No** |
| `/api/knowledge/upload` | POST | Upload file to OpenAI | None | **No** |
| `/api/knowledge/assistant/init` | POST | Initialize OpenAI assistant | None | **No** |
| `/api/knowledge/vector-store/init` | POST | Initialize OpenAI vector store | None | **No** |
| `/api/stripe/test` | GET | Test Stripe connectivity (debug) | None | **No** |
| `/api/stripe/oauth/test-config` | GET | Test OAuth configuration (debug) | None | **No** |
| `/api/stripe/customers/search/test` | GET | Mock customer search (debug) | None | **No** |

\* Some routes call `buildCorsHeaders()` with only 1 argument instead of the required 2, resulting in malformed CORS headers.

**Key gaps:** No authentication on any endpoint. No rate limiting. Inconsistent CORS. Test endpoints accessible in production. See `audit-results/` for full details.

---

## Authentication & Authorization (PLANNED)

### JWT Token Structure
```typescript
interface JWTPayload {
  userId: string;
  email: string;
  role: 'admin' | 'manager' | 'viewer';
  permissions: string[];
  iat: number;
  exp: number;
}
```

### Authentication Endpoints (PLANNED -- none of these exist yet)

#### POST /api/auth/login
```typescript
// Request
interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

// Response
interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
  expiresIn: number;
}
```

#### POST /api/auth/refresh
```typescript
// Request
interface RefreshRequest {
  refreshToken: string;
}

// Response
interface RefreshResponse {
  accessToken: string;
  expiresIn: number;
}
```

#### POST /api/auth/logout
```typescript
// Request
interface LogoutRequest {
  refreshToken: string;
}

// Response
interface LogoutResponse {
  success: boolean;
}
```

## Core API Endpoints (PLANNED)

> **Note:** The endpoints in this section are design specifications. They are **not yet implemented** unless noted otherwise. See the [Implemented Endpoints](#implemented-endpoints) table above for what currently exists.

### Email Management (PLANNED -- none of these exist yet)

#### GET /api/emails/threads
```typescript
// Query Parameters
interface GetThreadsQuery {
  page?: number;
  limit?: number;
  status?: 'open' | 'closed' | 'archived';
  priority?: 'low' | 'medium' | 'high';
  customerId?: string;
  assignedTo?: string;
  search?: string;
}

// Response
interface GetThreadsResponse {
  threads: EmailThread[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
```

#### GET /api/emails/threads/:id
```typescript
// Response
interface GetThreadResponse {
  thread: EmailThread;
  emails: Email[];
  customer: Customer;
  actions: Action[];
}
```

#### POST /api/emails/analyze
```typescript
// Request
interface AnalyzeEmailRequest {
  emailContent: {
    subject: string;
    body: string;
    from: string;
    to: string;
    receivedAt: string;
  };
  threadId?: string;
}

// Response
interface AnalyzeEmailResponse {
  analysis: {
    intent: 'refund' | 'plan_change' | 'support' | 'billing' | 'other';
    confidence: number;
    sentiment: 'positive' | 'neutral' | 'negative';
    urgency: 'low' | 'medium' | 'high';
    suggestedActions: SuggestedAction[];
  };
  customer: Customer | null;
}
```

### Action Management

> **Partially implemented:** `POST /api/actions/execute` exists as an MVP stub (no persistence). `GET /api/actions` and `PUT /api/actions/:id/approve` are not implemented.

#### GET /api/actions (PLANNED)
```typescript
// Query Parameters
interface GetActionsQuery {
  page?: number;
  limit?: number;
  status?: 'pending' | 'approved' | 'executed' | 'rejected';
  actionType?: string;
  userId?: string;
  threadId?: string;
}

// Response
interface GetActionsResponse {
  actions: Action[];
  pagination: PaginationInfo;
}
```

#### POST /api/actions/execute
```typescript
// Request
interface ExecuteActionRequest {
  action: {
    type: 'refund' | 'plan_change' | 'support_response' | 'custom';
    parameters: Record<string, any>;
  };
  emailContent: EmailContent;
  threadId?: string;
}

// Response
interface ExecuteActionResponse {
  actionId: string;
  status: 'pending' | 'approved' | 'executed' | 'rejected';
  message: string;
  requiresApproval: boolean;
}
```

#### PUT /api/actions/:id/approve (PLANNED)
```typescript
// Request
interface ApproveActionRequest {
  approved: boolean;
  notes?: string;
}

// Response
interface ApproveActionResponse {
  success: boolean;
  action: Action;
}
```

### Customer Management (PLANNED -- none of these exist yet)

> **Note:** Customer search by email is implemented via `POST /api/stripe/customers/search`, which queries Stripe directly. The CRUD endpoints below are not implemented and require the database layer.

#### GET /api/customers
```typescript
// Query Parameters
interface GetCustomersQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: 'active' | 'inactive' | 'suspended';
  plan?: string;
}

// Response
interface GetCustomersResponse {
  customers: Customer[];
  pagination: PaginationInfo;
}
```

#### GET /api/customers/:id
```typescript
// Response
interface GetCustomerResponse {
  customer: Customer;
  threads: EmailThread[];
  actions: Action[];
  subscription: StripeSubscription | null;
}
```

#### PUT /api/customers/:id
```typescript
// Request
interface UpdateCustomerRequest {
  name?: string;
  company?: string;
  notes?: string;
  status?: 'active' | 'inactive' | 'suspended';
}

// Response
interface UpdateCustomerResponse {
  customer: Customer;
}
```

### Stripe Integration

#### POST /api/stripe/refund
```typescript
// Request
interface ProcessRefundRequest {
  customerId: string;
  amount: number;
  reason: string;
  refundType: 'full' | 'partial';
  metadata?: Record<string, string>;
}

// Response
interface ProcessRefundResponse {
  refundId: string;
  status: 'succeeded' | 'pending' | 'failed';
  amount: number;
  stripeRefundId: string;
}
```

#### POST /api/stripe/change-plan
```typescript
// Request
interface ChangePlanRequest {
  customerId: string;
  newPlan: string;
  prorationBehavior?: 'create_prorations' | 'none' | 'always_invoice';
  metadata?: Record<string, string>;
}

// Response
interface ChangePlanResponse {
  subscriptionId: string;
  status: 'active' | 'past_due' | 'canceled';
  currentPeriodEnd: string;
  plan: string;
}
```

#### POST /api/stripe/webhook (PLANNED -- not implemented)
```typescript
// Request (Stripe webhook payload)
interface StripeWebhookRequest {
  id: string;
  object: 'event';
  type: string;
  data: {
    object: any;
  };
  created: number;
}

// Response
interface StripeWebhookResponse {
  received: boolean;
}
```

## Data Models

### Core Types

```typescript
interface EmailThread {
  id: string;
  gmailThreadId: string;
  subject: string;
  customerId: string;
  userId: string;
  status: 'open' | 'closed' | 'archived';
  priority: 'low' | 'medium' | 'high';
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
  lastEmailAt: string;
  isArchived: boolean;
}

interface Email {
  id: string;
  gmailMessageId: string;
  threadId: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  receivedAt: string;
  createdAt: string;
  isRead: boolean;
  isImportant: boolean;
  attachments: Attachment[];
}

interface Customer {
  id: string;
  email: string;
  name?: string;
  company?: string;
  stripeCustomerId?: string;
  subscriptionId?: string;
  currentPlan?: string;
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
  updatedAt: string;
  lastInteractionAt?: string;
  totalSpent: number;
  notes?: string;
}

interface Action {
  id: string;
  threadId: string;
  userId: string;
  actionType: string;
  status: 'pending' | 'approved' | 'executed' | 'rejected';
  priority: 'low' | 'medium' | 'high';
  title: string;
  description?: string;
  parameters: Record<string, any>;
  suggestedAt: string;
  approvedAt?: string;
  executedAt?: string;
  approvedBy?: string;
  executedBy?: string;
  errorMessage?: string;
  resultData: Record<string, any>;
}

interface SuggestedAction {
  type: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  parameters: Record<string, any>;
  confidence: number;
}
```

## Error Handling

> **Current State:** No route follows the `APIError` format below. Error responses vary by route: some return `{ error: 'string' }`, others `{ error: { message: 'string' } }`, and others `{ found: false, error: 'string' }`. Standardization is needed.

### Error Response Format (TARGET -- not yet implemented)
```typescript
interface APIError {
  error: {
    code: string;
    message: string;
    details?: Record<string, any>;
    timestamp: string;
    requestId: string;
  };
}
```

### Common Error Codes
- `AUTHENTICATION_REQUIRED` (401)
- `INVALID_CREDENTIALS` (401)
- `INSUFFICIENT_PERMISSIONS` (403)
- `RESOURCE_NOT_FOUND` (404)
- `VALIDATION_ERROR` (400)
- `RATE_LIMIT_EXCEEDED` (429)
- `INTERNAL_SERVER_ERROR` (500)
- `STRIPE_ERROR` (502)
- `GMAIL_API_ERROR` (502)

## Rate Limiting (PLANNED -- not implemented)

### Rate Limit Configuration (TARGET)
```typescript
const RATE_LIMITS = {
  'auth/login': { requests: 5, window: '15m' },
  'auth/refresh': { requests: 10, window: '1h' },
  'emails/analyze': { requests: 100, window: '1h' },
  'actions/execute': { requests: 50, window: '1h' },
  'stripe/refund': { requests: 20, window: '1h' },
  'stripe/change-plan': { requests: 20, window: '1h' },
  'default': { requests: 1000, window: '1h' }
};
```

## Security (PLANNED -- not implemented)

> **Current State:** `next.config.ts` is empty. No security headers are configured. No Next.js middleware exists.

### Security Headers (TARGET)
```typescript
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'self'",
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};
```

### Input Validation (TARGET)
- All inputs validated using Zod schemas **(Zod not installed)**
- SQL injection prevention through parameterized queries **(no database queries yet)**
- XSS protection through input sanitization **(minimal; manual checks only)**
- CSRF protection for state-changing operations **(OAuth flow only)**

## Monitoring & Logging (PLANNED)

> **Current State:** All logging uses `console.log`/`console.error` with inconsistent formats. No structured logging, no request ID tracking, no Sentry integration. Customer emails are logged in plaintext (PII concern).

### Logging Strategy (TARGET)
```typescript
interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context: {
    userId?: string;
    requestId: string;
    endpoint: string;
    method: string;
    statusCode: number;
    duration: number;
  };
  error?: {
    name: string;
    message: string;
    stack: string;
  };
}
```

### Metrics
- Request count and duration
- Error rates by endpoint
- Authentication success/failure rates
- Stripe API call success rates
- Database query performance

## Testing Strategy

### Test Types
1. **Unit Tests**: Individual function testing
2. **Integration Tests**: API endpoint testing
3. **E2E Tests**: Full workflow testing
4. **Load Tests**: Performance and scalability testing

### Test Data
- Mock Stripe API responses
- Sample Gmail email data
- Test customer and user data
- Edge case scenarios

## Deployment

### Environment Configuration
```typescript
const ENV_CONFIG = {
  development: {
    apiUrl: 'http://localhost:3000/api',
    stripeKey: 'sk_test_...',
    gmailCredentials: './credentials-dev.json'
  },
  staging: {
    apiUrl: 'https://staging-api.replysupport.com/api',
    stripeKey: 'sk_test_...',
    gmailCredentials: process.env.GMAIL_CREDENTIALS
  },
  production: {
    apiUrl: 'https://api.replysupport.com/api',
    stripeKey: 'sk_live_...',
    gmailCredentials: process.env.GMAIL_CREDENTIALS
  }
};
```

### Health Checks

> **Current implementation** returns only `{ status: 'healthy', timestamp: string }`. The rich response below is a target.

```typescript
// GET /api/health
// CURRENT: returns { status: 'healthy', timestamp: string }
// TARGET:
interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  services: {
    database: 'up' | 'down';
    stripe: 'up' | 'down';
    gmail: 'up' | 'down';
    redis: 'up' | 'down';
  };
  version: string;
  uptime: number;
}
```

This API architecture provides a robust foundation for the ReplySupport application with proper authentication, error handling, rate limiting, and monitoring capabilities.
