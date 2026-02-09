# ReplySupport Technical Architecture

## System Overview

ReplySupport is a customer service automation platform that integrates with Gmail/Workspace to provide intelligent email processing, automated actions, and human-in-the-loop approval workflows.

> **Current State (as of 2026-02-08):** The project is an early-stage MVP. The Chrome Extension and backend API routes are functional for Stripe OAuth, customer search, refunds, plan changes, subscription cancellation, and AI draft generation. Several components described in this document (database layer, JWT auth, rate limiting, webhooks, structured logging) are **planned but not yet implemented**. See the [Known Issues & Security](#known-issues--security) section in README.md and the audit reports in `audit-results/` for details.

## Architecture Diagram

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Gmail/Workspace│    │  Chrome Extension│    │   Backend API   │
│                 │    │                 │    │  (Next.js)      │
│  ┌─────────────┐│    │ ┌─────────────┐ │    │ ┌─────────────┐ │
│  │   Email UI  ││◄───┤ │ Content     │ │    │ │   API       │ │
│  │             ││    │ │ Script      │ │    │ │   Routes    │ │
│  └─────────────┘│    │ └─────────────┘ │    │ └─────────────┘ │
│                 │    │                 │    │                 │
│  ┌─────────────┐│    │ ┌─────────────┐ │    │ ┌─────────────┐ │
│  │   Gmail API ││◄───┤ │ Background  │ │◄───┤ │   Lib       │ │
│  │             ││    │ │ Script      │ │    │ │  (Stripe,   │ │
│  └─────────────┘│    │ └─────────────┘ │    │ │   OpenAI)   │ │
└─────────────────┘    └─────────────────┘    │ └─────────────┘ │
                                              └─────────────────┘
                                                       │
                                                       ▼
┌─────────────────┐                          ┌─────────────────┐
│   Stripe API    │                          │   Redis         │
│                 │                          │                 │
│  ┌─────────────┐│                          │ ┌─────────────┐ │
│  │  Payments   ││                          │ │  OAuth       │ │
│  │  Refunds    ││                          │ │  Handle      │ │
│  │  Subscriptions│                         │ │  Store       │ │
│  └─────────────┘│                          │ └─────────────┘ │
└─────────────────┘                          └─────────────────┘

┌─────────────────┐    ┌─────────────────┐
│   OpenAI API    │    │  PostgreSQL     │
│  (Draft Gen)    │    │  (PLANNED)      │
└─────────────────┘    └─────────────────┘
```

**Note:** PostgreSQL, webhooks, rate limiting, and session management are planned but not yet implemented. Redux store scaffolding exists but is not connected to any component. Redis is currently used only for the OAuth handle store.

## Component Architecture

### 1. Chrome Extension Layer

**Purpose**: Gmail/Workspace integration and user interface injection

**Components**:
- **Content Script** (`content.js`): Injects UI into Gmail interface
- **Background Script** (`background.js`): Handles API communication and background tasks
- **Popup Interface** (`popup.html/js`): Extension management and settings
- **Manifest** (`manifest.json`): Extension configuration and permissions

**Key Features**:
- Gmail DOM manipulation and email parsing
- Real-time email analysis and action suggestions
- Secure communication with web application
- User settings and preferences management

**Security Considerations**:
- Content Security Policy (CSP) compliance
- Secure message passing between scripts
- Minimal permissions for Gmail access
- Input sanitization and validation

### 2. Backend API Layer

**Purpose**: Core business logic and API endpoints (no agent-facing UI). A small founder-only admin view may exist for analytics and system health.

**Technology Stack**:
- **Runtime**: NextJS 14+ API Routes
- **Admin View (founder-only, optional)**: Minimal NextJS pages for analytics
- **TypeScript**: Full type safety throughout

**Key Components**:
- **API Routes**: RESTful endpoints for Stripe operations, AI draft generation, actions, and approvals
- **Authentication**: **Not yet implemented.** JWT-based auth is planned but no routes currently require authentication. Stripe operations use per-request OAuth tokens passed from the extension.

**Architecture Patterns (planned)**:
- **Repository Pattern**: Data access abstraction (requires database layer)
- **Middleware Pattern**: Global CORS, auth, rate limiting (not yet implemented)

> **Note:** The Saga Pattern and Redux store are scaffolded in `web-app/src/lib/store.ts` but not connected to any component or page. The ReduxProvider component exists but is not rendered in the app layout.

### 3. Database Layer

**Purpose**: Data persistence and management

**Technology**: PostgreSQL 14+ (planned). Prisma ORM listed as recommended but not installed.

> **Current State:** No database layer is implemented. No Prisma schema, no ORM, no application code connects to PostgreSQL. An initialization SQL script exists at `scripts/init-db.sql` with basic table definitions (users, customers, email_threads, actions) but is not used by the application. All data currently lives in external services (Stripe, OpenAI) or in-memory/Redis. The `actions/execute` and `approvals/log` routes are MVP stubs that return mock data without persistence.

**Planned Tables** (from `scripts/init-db.sql`):
- **Users**: Customer service managers (email, name, role)
- **Customers**: End customers (email, name, company)
- **Email Threads**: Gmail conversation tracking (gmail_thread_id, subject, status)
- **Actions**: Workflow actions (action_type, status, title)

### 4. External Integrations

#### Stripe Integration
**Purpose**: Payment processing and subscription management with per-agent OAuth authentication

**Key Features**:
- **OAuth Authentication**: Per-agent Stripe account connection with secure token management
- **Customer Search**: Email-based customer lookup and subscription retrieval
- **Refund Processing**: Automated full and partial refunds with approval workflows
- **Subscription Management**: Plan changes, upgrades, and cancellations
- **Webhook Handling**: **Planned but not yet implemented.** No webhook route exists.
- **Token Management**: Token refresh endpoint exists at `/api/stripe/oauth/refresh`

**Architecture**:
- **OAuth Flow**: Chrome extension initiates OAuth with Stripe Connect via `chrome.identity.launchWebAuthFlow`
- **Token Storage**: Tokens stored in `chrome.storage.local` (unencrypted; migration to `chrome.storage.session` recommended)
- **API Calls**: Stripe API calls use per-request access/refresh tokens sent from extension in POST body
- **Error Handling**: Basic error handling exists; error responses are inconsistent across routes

**Security Gaps (see audit reports)**:
- **No server-side authentication**: API routes accept Stripe tokens directly in request body with no server-side auth layer
- **Webhook Verification**: Not implemented (no webhook endpoint)
- **Audit Trail**: Not implemented (no database layer)
- **Token refresh endpoint is unauthenticated**: Anyone with a valid refresh token can obtain new access tokens

#### Gmail API Integration
**Purpose**: Email access and management

**Key Features**:
- Email thread and message retrieval
- Real-time email monitoring
- Attachment handling
- Label and folder management

**Security**:
- OAuth 2.0 authentication
- Minimal scope permissions
- Secure credential storage
- Rate limiting and quota management

## Data Flow Architecture

### 1. Email Processing Flow

```
Gmail Email → Chrome Extension → Content Script → Background Script → Web API → Database
     ↓
Email Analysis → AI Processing → Action Suggestions → User Interface → User Action
     ↓
Action Execution → Stripe API → Audit Logging → Customer Notification
```

### 2. Action Approval Flow

```
Action Suggestion → User Review → Approval/Rejection → Execution → Result Logging
     ↓
High-Value Actions → Manager Approval → Execution → Audit Trail
     ↓
Automated Actions → Direct Execution → Result Notification
```

### 3. Real-time Updates Flow

```
Database Changes → WebSocket/SSE → Redux Store → UI Updates
     ↓
Stripe Webhooks → API Processing → Database Updates → Real-time Notifications
     ↓
Gmail Changes → Extension Monitoring → UI Updates → Action Suggestions
```

## Security Architecture

### 1. Authentication & Authorization

> **Current State:** No authentication or authorization is implemented on any API endpoint. All routes are publicly accessible. The items below are planned, not implemented.

**JWT Token Strategy (PLANNED)**:
- Short-lived access tokens (15 minutes)
- Long-lived refresh tokens (7 days)
- Secure token storage and rotation
- Role-based access control (RBAC)

**Multi-factor Authentication (PLANNED)**:
- TOTP support for sensitive operations
- Email verification for new accounts
- Session management and timeout

### 2. Data Protection

**Encryption**:
- Data at rest: AES-256 encryption
- Data in transit: TLS 1.3
- Database encryption for sensitive fields
- Secure key management with AWS KMS

**Privacy Compliance**:
- GDPR compliance for EU customers
- CCPA compliance for California customers
- Data retention policies
- Right to be forgotten implementation

### 3. API Security

**Rate Limiting (NOT YET IMPLEMENTED)**:
- Per-user rate limits
- Per-endpoint rate limits
- IP-based rate limiting
- DDoS protection

**Input Validation (PARTIALLY IMPLEMENTED)**:
- Zod schema validation -- **not implemented** (Zod is not installed)
- SQL injection prevention -- N/A (no database queries yet)
- XSS protection -- basic input truncation in some routes; Chrome extension uses `innerHTML` in several places (security risk)
- CSRF token validation -- implemented for OAuth flow via signed state + nonce cookie; not applied elsewhere

## Scalability Architecture

### 1. Horizontal Scaling

**Load Balancing**:
- Application load balancer
- Database read replicas
- CDN for static assets
- Redis cluster for caching

**Microservices Preparation**:
- Modular API design
- Service boundary definition
- Event-driven architecture
- Container orchestration ready

### 2. Performance Optimization

**Caching Strategy**:
- Redis for session storage
- CDN for static assets
- Database query caching
- API response caching

**Database Optimization**:
- Query optimization and indexing
- Connection pooling
- Read/write splitting
- Automated scaling

### 3. Monitoring & Observability

**Application Monitoring**:
- Sentry for error tracking
- DataDog for performance monitoring
- Custom metrics and dashboards
- Real-time alerting

**Infrastructure Monitoring**:
- Server health monitoring
- Database performance tracking
- Network latency monitoring
- Resource utilization tracking

## Deployment Architecture

### 1. Environment Strategy

**Development**:
- Local development with Docker
- Hot reloading and debugging
- Mock external services
- Test data management

**Staging**:
- Production-like environment
- Integration testing
- Performance testing
- User acceptance testing

**Production**:
- High availability setup
- Automated deployments
- Blue-green deployments
- Rollback capabilities

### 2. CI/CD Pipeline

**Build Process**:
- Automated testing
- Code quality checks
- Security scanning
- Build optimization

**Deployment Process**:
- Automated deployments
- Health checks
- Rollback procedures
- Monitoring integration

### 3. Infrastructure

**Cloud Provider**: Vercel (recommended) or AWS
**Database**: PostgreSQL with managed service
**Caching**: Redis with managed service
**CDN**: CloudFlare or AWS CloudFront
**Monitoring**: Sentry + DataDog

## Development Workflow

### 1. Code Organization

```
replySupport/
├── chrome-extension/     # Chrome extension source
│   └── tests/           # Extension tests (content.test.js only)
├── web-app/             # NextJS application
├── docs/                # Documentation
├── audit-results/       # Security and code audit reports
├── tasks/               # Task/epic tracking files
├── scripts/             # Build and deployment scripts (setup-dev.sh, init-db.sql)
└── ai/                  # AI agent configurations
```

> **Note:** The `shared/` and root `tests/` directories listed in earlier versions of this doc do not exist. Extension tests are under `chrome-extension/tests/`. No web-app tests exist yet.

### 2. Testing Strategy

**Unit Tests**:
- Jest for JavaScript/TypeScript
- React Testing Library for components
- Redux testing utilities
- Chrome extension testing

**Integration Tests**:
- API endpoint testing
- Database integration tests
- External service mocking
- End-to-end workflow tests

**Performance Tests**:
- Load testing with Artillery
- Database performance testing
- API response time monitoring
- Memory and CPU profiling

### 3. Quality Assurance

**Code Quality**:
- ESLint for code linting
- Prettier for code formatting
- TypeScript for type safety
- Husky for pre-commit hooks

**Security**:
- OWASP dependency scanning
- Code security analysis
- Penetration testing
- Security audit reviews

This technical architecture provides a robust, scalable, and secure foundation for the ReplySupport application while maintaining flexibility for future enhancements and growth.
