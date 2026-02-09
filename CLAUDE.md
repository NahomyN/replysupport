# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ReplySupport is a Gmail/Workspace customer service automation platform. It consists of a **Chrome Extension** (Manifest V3) that injects a sidebar into Gmail, and a **Next.js API backend** that handles Stripe operations, OpenAI-powered draft generation, and knowledge management. The system provides automated actions (refunds, plan changes, cancellations) with human-in-the-loop approval workflows.

## Commands

```bash
# Development
npm run dev                  # Start web app (Next.js with Turbopack)
npm run dev:web              # Same as above
npm run dev:extension        # Start extension dev server

# Build
npm run build                # Build both web-app and chrome-extension
npm run build:web            # Build web-app only
npm run build:extension      # Build extension only

# Testing
npm run test                 # Run web-app tests
npm run test:web             # Same as above

# Linting & Type Checking
npm run lint                 # Lint both web-app and extension
npm run type-check           # TypeScript type checking (web-app)

# Infrastructure
docker-compose up -d postgres redis   # Start PostgreSQL + Redis
npm run install:all                    # Install all workspace dependencies
npm run setup                          # Full setup (install + build)
```

### Chrome Extension Loading
Load unpacked from the `chrome-extension/` directory in Chrome DevTools (Extensions > Developer Mode).

## Architecture

### Monorepo Structure

Two npm workspaces: `web-app` and `chrome-extension`.

**web-app** (Next.js 15.5, React 19): Serves only as an API backend. All routes are under `web-app/src/app/api/`. Uses `@/*` path alias mapping to `./src/*`.

**chrome-extension** (Manifest V3): Content scripts inject into Gmail (`mail.google.com`, `workspace.google.com`). The extension is plain JS (no build step for the extension code itself). Key files: `content.js` (Gmail DOM integration), `background.js` (service worker), `popup.html/js` (popup UI), `prefs.html/js` (settings).

### API Routes (`web-app/src/app/api/`)

- `stripe/oauth/*` - Stripe Connect OAuth flow (authorize -> callback -> complete -> refresh). Tokens stored temporarily in Redis via UUID handles.
- `stripe/refund/` - Refund processing with auto token refresh
- `stripe/change-plan/` - Subscription plan changes
- `stripe/subscriptions/cancel/` - Subscription cancellation
- `stripe/customers/search/` - Customer lookup by email
- `generate-draft/` - AI draft generation with 3-tier fallback: Responses API w/ vector store -> Assistants API -> basic Responses API
- `knowledge/upload/`, `knowledge/vector-store/init/`, `knowledge/assistant/init/` - RAG knowledge base management
- `actions/execute/` - Generic action execution endpoint
- `approvals/log/` - Approval decision logging
- `health/` - Health check

### Key Libraries (`web-app/src/lib/`)

- `stripe.ts` / `stripe-oauth.ts` - Stripe client initialization and OAuth token management. `performStripeCallWithToken()` wraps API calls with automatic 401 retry + token refresh.
- `openai.ts` - OpenAI client setup
- `utils.ts` - `cn()` (clsx + tailwind-merge) and `buildCorsHeaders()` (whitelist-based CORS)
- `handle-store.ts` - Redis-backed UUID handle storage for OAuth tokens
- `oauth-state.ts` - HMAC signing/verification of OAuth state parameters
- `config-validation.ts` - Environment variable validation

### API Route Pattern

Every API route follows this pattern: parse request, build CORS headers via `buildCorsHeaders(req, methods)`, execute logic, return `NextResponse.json()` with CORS headers. Each route exports an `OPTIONS` handler for preflight.

### Chrome Extension <-> API Communication

The extension calls the web-app API at `localhost:3000` (dev). Customer auto-detection extracts emails from Gmail DOM (`.hP` for subject, `span[email]` for sender, `.a3s` for body), searches Stripe via the API, and caches results for 5 minutes.

### State Management

Redux store is configured with Redux Saga middleware (thunks disabled). Currently scaffolded with no active slices/sagas.

## Development Conventions (from ai/rules/)

**Stack**: Next.js + React/Redux + Shadcn UI, deployed on Vercel. Functional programming: pure functions, immutability, composition. Use `const` over `let`/`var`.

**Redux**: Avoid Redux Toolkit. Use `redux/autodux` pattern. Build as `${slice}-dux.sudo`, transpile to `${slice}-dux.js`. Use `react-redux connect` (not hooks) with container/presentation pattern. Containers contain no UI markup or business logic.

**TDD**: Riteway + Vitest. Test-first, one requirement at a time. Tests colocated with source code. Each assertion uses `{ given, should, actual, expected }` format answering 5 questions (unit under test, expected behavior, actual output, expected output, how to find bug). Get user approval before moving to next requirement.

**Requirements**: Format as `"Given $situation, should $jobToDo"`. Focus on user journey, not UI specifics.

## External Services

- **Stripe** (API version `2024-12-18.acacia`): Connect OAuth for per-user accounts, refunds, subscriptions, customer search
- **OpenAI** (`gpt-4o-mini`): Draft generation, vector stores for RAG, Assistants API v2 fallback
- **PostgreSQL 15**: Primary database (Docker, port 5432, db: `replysupport_dev`)
- **Redis 7**: OAuth handle store, caching (Docker, port 6379)

## Environment

Copy `env.example` to `.env`. Key variables: `STRIPE_SECRET_KEY`, `STRIPE_CLIENT_ID`, `STRIPE_REDIRECT_URI`, `OPENAI_API_KEY`, `OPENAI_VECTOR_STORE_ID`, `REDIS_URL`, `DATABASE_URL`, `CORS_ORIGIN`, `JWT_SECRET`.
