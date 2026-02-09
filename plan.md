# ReplySupport Project Plan

## 🎯 Project Vision

**ReplySupport** is a Gmail/Workspace customer service application that integrates email workflows with automated actions, providing a human-in-the-loop approval system for common customer service tasks like Stripe refunds and plan changes.

**Mission**: Eliminate the friction in customer service email workflows by providing intelligent automation with human oversight, turning customer service into a scalable, efficient operation.

## 📊 Business Context

- **Target Market**: Small to medium businesses using Gmail/Workspace for customer service
- **Pain Point**: Manual processing of repetitive customer service requests (refunds, plan changes)
- **Opportunity**: 7-figure business potential as identified by user research
- **Competitive Advantage**: Email-integrated solution vs. real-time chat expectations

## 🏗️ Technical Architecture

### Core Components
1. **Chrome Extension (Primary UI)** - Gmail/Workspace integration layer. All agent-facing workflows happen inside Gmail.
2. **Backend API** - NextJS API routes powering actions, approvals, Stripe, and Gmail processing.
3. **Admin Analytics (Founder-only)** - Lightweight admin views to analyze ReplySupport usage and health. No agent dashboard.
4. **Database** - Customer data and workflow state management

### Tech Stack
- **Extension UI**: Chrome Extension (Manifest V3). Optional lightweight component library.
- **State Management (extension)**: Redux + redux-saga if needed for complex flows
- **Backend**: NextJS API routes
- **Database**: PostgreSQL (recommended)
- **Deployment**: Vercel (API) + Chrome Web Store (extension)

## 🎯 MVP Features (Phase 1)

### Core Functionality
1. **Gmail Integration (in-UI)**
   - Chrome extension adds a sidebar/panel inside Gmail
   - Email parsing and customer/query identification
   - Thread context preservation without leaving Gmail

2. **Automated Actions**
   - Stripe refund processing (full/partial)
   - Customer plan switching
   - Automated response generation (simple RAG?)

3. **Human-in-the-Loop Approval (in Gmail)**
   - Approve actions directly in the Gmail sidebar
   - Customizable approval rules
   - Audit trail and logging

4. **Customer Management** (Is this needed?)
   - Customer profile creation and updates
   - Interaction history tracking


   - Support ticket management

### Success Metrics
- [ ] Chrome extension successfully integrates with Gmail
- [ ] Email parsing accuracy > 90%
- [ ] Action processing time < 2 minutes
- [x] Create accurate draft responses to common customer queries
- [ ] Human approval workflow functional
- [ ] Stripe API integration working for refunds and plan changes

## 📋 Development Phases

### Phase 1: Foundation
**Goal**: Core infrastructure and basic Gmail integration (Gmail-first)

#### Project Setup
- [ ] NextJS project initialization
- [ ] Chrome extension boilerplate
- [ ] Redux store structure with Autodux (??)
- [ ] Shadcn UI component library setup
- [ ] Development environment configuration

#### Gmail Integration (Extension UI)
- [ ] Chrome extension Gmail API integration
- [ ] Email parsing and customer identification
- [ ] Gmail sidebar/panel for actions and approvals
- [ ] Authentication and permissions handling

### Phase 2: Core Features
**Goal**: Automated actions and approval workflow

#### Stripe Integration
- [ ] Stripe API integration setup
- [ ] Refund processing functionality
- [ ] Plan change automation
- [ ] Error handling and validation

#### Approval System (in Gmail)
- [ ] Human-in-the-loop approval workflow
- [ ] Action queue management
- [ ] Notification system
- [ ] Audit logging

### Phase 3: Polish & Scale
**Goal**: User experience optimization and scaling preparation

#### Extension UI/UX Enhancement
- [ ] Sidebar interaction polish and accessibility
- [ ] Quick actions and keyboard shortcuts
- [ ] Inline customer context in Gmail
- [ ] Extension settings panel

#### Testing & Deployment
- [ ] Comprehensive testing suite
- [ ] Performance optimization
- [ ] Security audit
- [ ] Production deployment setup

## 👥 User Stories & Personas

### Primary Persona: Customer Service Manager
**Name**: Sarah Chen
**Role**: Customer Service Manager at a SaaS company
**Pain Points**:
- High volume of repetitive refund requests
- Manual plan changes taking too long
- Inconsistent customer service quality
- Difficulty tracking customer interactions

### User Stories

#### Epic 1: Email Integration
- **As a** customer service manager, **I want** to manage requests directly inside Gmail, **so that** I never leave my existing workflow
- **As a** customer service manager, **I want** to automatically identify customers from their email addresses, **so that** I can quickly access their account information

#### Epic 2: Automated Actions
- **As a** customer service manager, **I want** to process Stripe refunds with one click, **so that** I can resolve customer issues faster
- **As a** customer service manager, **I want** to change customer plans automatically, **so that** I can reduce manual errors and processing time

#### Epic 3: Approval Workflow
- **As a** customer service manager, **I want** to approve high-value actions before they execute, **so that** I can maintain control over sensitive operations
- **As a** customer service manager, **I want** to see an audit trail of all actions, **so that** I can ensure compliance and accountability

## 🔧 Technical Requirements

### Functional Requirements

#### Email Integration
- **Given** a customer service email is received, **should** automatically parse customer query, draft a reply, and create a support ticket
- **Given** a customer email contains a refund request, **should** extract amount and reason for processing
- **Given** a customer email contains a plan change request, **should** identify the requested plan and current plan

#### Stripe Integration
- **Given** a refund action is approved, **should** process the refund through Stripe API
- **Given** a plan change is approved, **should** update the customer's subscription in Stripe
- **Given** an API error occurs, **should** log the error and notify the user

#### Approval Workflow
- **Given** a high-value action is triggered, **should** require human approval before execution
- **Given** an action is approved, **should** execute immediately and notify the customer
- **Given** an action is rejected, **should** log the rejection and notify the user

## 🚀 Success Criteria

### MVP Success Metrics
- [ ] Chrome extension installs and integrates with Gmail successfully
- [ ] Email parsing accuracy > 90% for customer identification
- [ ] Stripe refund processing time < 2 minutes
- [ ] Plan change processing time < 1 minute
- [ ] Human approval workflow reduces errors by 95%
- [ ] User can complete 10+ customer service actions per hour


## ✅ Completed Epics

### Universal Generate Reply Feature
**Status**: ✅ COMPLETED  
**File**: [`tasks/universal-generate-reply-epic.md`](./tasks/universal-generate-reply-epic.md)  
**Goal**: Add "Generate Reply" option to every email in the inbox  
**Result**: Universal Generate Reply button now appears for all emails, with robust reply box opening and AI-powered response generation

## 🔒 Security Remediation (PRIORITY TRACK)

A comprehensive audit was performed on 2026-02-08. Full reports in `audit-results/`. The following remediation is prioritized by severity and should be addressed before any new feature work.

### Immediate (Before Next Deploy)
- [ ] **Rotate exposed Stripe test key** (FINDING-01, CRITICAL)
- [ ] **Remove `'dev-secret'` fallback** in `oauth-state.ts` and require `CSRF_SECRET` env var (FINDING-02, CRITICAL)
- [ ] **Fix open redirect** in OAuth callback error paths -- redirect to safe fallback, not raw `state` (FINDING-03, HIGH)
- [ ] **Fix broken knowledge route imports** -- `@/src/lib/openai` should be `@/lib/openai` (B-1, BUG)
- [ ] **Add missing npm dependencies** to `package.json` (B-2, BUG)

### Short-Term (1-2 Weeks)
- [ ] **Add authentication** to token refresh endpoint (FINDING-04)
- [ ] **Implement auth layer** for all financial API routes (FINDING-05)
- [ ] **Fix `buildCorsHeaders`** -- make `methods` param optional with default, fix 1-arg call sites (B-3)
- [ ] **Use atomic `GETDEL`** for handle store to fix TOCTOU race (FINDING-06, B-6)
- [ ] **Add state timestamp expiry** validation in OAuth flow (FINDING-10)
- [ ] **Sanitize email** in Stripe search query to prevent injection (FINDING-11)
- [ ] **Gate or remove test endpoints** behind `NODE_ENV` check (FINDING-13)
- [ ] **Disconnect MutationObservers** on cleanup to fix memory leaks (BUG-1, BUG-2)
- [ ] **Replace `innerHTML`** with safe DOM APIs where API data is rendered (SEC-3)
- [ ] **Fix extension tests** to import and test actual code, not inline copies (TEST-1)

### Medium-Term (1 Month)
- [ ] **Add Next.js middleware** for global CORS, auth, rate limiting (FINDING-14, 15, 18)
- [ ] **Add security headers** in `next.config.ts` (FINDING-16)
- [ ] **Restrict `.chromiumapp.org`** wildcard to specific extension ID (FINDING-08)
- [ ] **Remove error details** from client-facing responses (FINDING-09)
- [ ] **Mask PII** in server logs (FINDING-12)
- [ ] **Standardize error response format** to match documented `APIError` schema (C-1)
- [ ] **Add CORS consistently** to all API routes (C-2)
- [ ] **Implement database layer** with Prisma ORM for action/audit persistence (A-4)
- [ ] **Add Zod** for request validation (A-2)

### Long-Term
- [ ] **Evaluate encrypted token storage** in extension (FINDING-19)
- [ ] **Add file upload validation** for knowledge endpoints (FINDING-21)
- [ ] **Implement comprehensive audit logging** (requires database)
- [ ] **Add accessibility improvements** to extension UI (A11Y-1 through A11Y-4)
- [ ] **Implement Stripe webhook endpoint** for real-time event processing

---

## 🎯 Next Steps

### Immediate Actions
1. **Security Remediation** -- Address critical and high-severity audit findings (see above)
2. **Fix Build-Breaking Bugs** -- Broken imports (B-1), missing dependencies (B-2)
3. **Database Layer** -- Set up Prisma ORM and connect to PostgreSQL

### Short-term Goals
1. **Authentication** -- Implement JWT-based auth for API routes
2. **Rate Limiting** -- Add rate limiting middleware
3. **Testing** -- Fix extension tests, add backend tests
4. **Stripe Integration Completion** -- Implement webhook endpoint

## 🎯 Active Epics

### Stripe Integration Epic
**Status**: 🚀 IN PROGRESS  
**File**: [`tasks/stripe-integration-epic.md`](./tasks/stripe-integration-epic.md)  
**Goal**: Implement comprehensive Stripe API integration with per-agent OAuth and universal approval workflow

### Stripe OAuth Setup Epic
**Status**: 📋 PENDING  
**File**: [`tasks/stripe-oauth-setup-epic.md`](./tasks/stripe-oauth-setup-epic.md)  
**Goal**: Set up Stripe SDK and implement OAuth authentication flow

### Stripe Customer Search Epic
**Status**: 📋 PENDING  
**File**: [`tasks/stripe-customer-search-epic.md`](./tasks/stripe-customer-search-epic.md)  
**Goal**: Implement customer search and data retrieval by email

### Stripe Actions Epic
**Status**: 📋 PENDING  
**File**: [`tasks/stripe-actions-epic.md`](./tasks/stripe-actions-epic.md)  
**Goal**: Implement refund, cancellation, and migration actions with explicit user approval

### Stripe Subscription Management Epic
**Status**: 📋 PENDING  
**File**: [`tasks/stripe-subscription-management-epic.md`](./tasks/stripe-subscription-management-epic.md)  
**Goal**: Implement comprehensive subscription management functionality within Gmail-integrated extension for SLO/lean founders

## 📁 Project Structure

```
replySupport/
├── chrome-extension/     # Chrome extension source
├── web-app/             # NextJS application
├── shared/              # Shared utilities and types
├── docs/                # Documentation
├── tasks/               # Task management
└── ai/                  # AI agent configurations
```

## 🔄 Review & Update Schedule

- **Daily**: Review progress against phase goals
- **Weekly**: Update user stories based on feedback

---

**Last Updated**: [Current Date]
**Next Review**: [Next Week]
**Status**: 🚀 Ready to Begin Development
