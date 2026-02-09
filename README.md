# ReplySupport

**Gmail/Workspace customer service automation with intelligent actions and human-in-the-loop approval**

ReplySupport is a comprehensive customer service automation platform that integrates with Gmail/Workspace to provide intelligent email processing, automated actions, and human-in-the-loop approval workflows.

## 🚀 Features

### Core Functionality
- **Gmail Integration**: Seamless integration with Gmail/Workspace via Chrome extension
- **Email Analysis**: AI-powered analysis of customer emails to identify intent and urgency
- **Automated Actions**: One-click processing of refunds, plan changes, and support responses
- **Human Approval**: Maintain control with human-in-the-loop approval for sensitive operations
- **Audit Trail**: Comprehensive logging and tracking of all actions and changes

### Key Capabilities
- **Stripe Integration**: Automated refund processing and subscription management
- **Customer Management**: Centralized customer profiles and interaction history
- **Workflow Automation**: Customizable approval workflows and action templates
- **Real-time Notifications**: Instant updates on action status and approvals
- **Analytics Dashboard**: Insights into customer service performance and trends

## 🏗️ Architecture

### Technology Stack
- **Frontend**: NextJS 14+ with TypeScript and Tailwind CSS
- **UI Library**: Shadcn UI components (partially set up; some dependencies missing from package.json)
- **State Management**: Redux scaffolded but **not connected** to any component
- **Backend**: NextJS API routes
- **Database**: PostgreSQL planned but **not yet connected** (no Prisma installed, no ORM)
- **Caching**: Redis for OAuth handle store only (rate limiting and session storage not yet implemented)
- **Extension**: Chrome Extension Manifest V3
- **Deployment**: Vercel (recommended)

### System Components
- **Chrome Extension (Primary UI)**: Gmail integration and in-Gmail UI (functional)
- **Backend API (No agent dashboard)**: Core business logic and endpoints (functional, no auth)
- **Founder Admin (Optional)**: Minimal analytics and system health views only (not implemented)
- **Database Layer**: Data persistence and management (**not implemented** -- SQL init script exists but no ORM/connection)
- **External Integrations**: Stripe (OAuth + API, functional), OpenAI (draft generation, functional), Gmail API (via extension only)

## 📋 Prerequisites

- **Node.js**: 18.0.0 or higher
- **npm**: 9.0.0 or higher
- **Docker**: For local development with PostgreSQL and Redis
- **Chrome Browser**: For extension development and testing
- **Git**: For version control

## 🚀 Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/your-org/replysupport.git
cd replysupport
```

### 2. Setup Development Environment
```bash
# Make setup script executable
chmod +x scripts/setup-dev.sh

# Run setup script
./scripts/setup-dev.sh
```

### 3. Configure Environment
```bash
# Copy environment template
cp env.example .env

# Edit .env file with your configuration
nano .env
```

**Required Environment Variables:**
- `STRIPE_CLIENT_ID`: Your Stripe Connect app client ID
- `STRIPE_SECRET_KEY`: Your Stripe secret key
- `STRIPE_REDIRECT_URI`: OAuth callback URL (defaults to http://localhost:3000/api/stripe/oauth/callback)
- `NEXT_PUBLIC_APP_URL`: Base URL for your application (defaults to http://localhost:3000)
- `REDIS_URL`: Redis connection string for OAuth handle store (e.g., redis://localhost:6379)

### 4. Start Development Servers
```bash
# Start backend API (Next.js)
cd web-app && npm run dev

# Load the Chrome extension
# Chrome → Extensions → Enable Developer Mode → Load unpacked → select chrome-extension/
```

#### Local Redis for OAuth handle store
- docker-compose includes Redis already. Start it with:
```bash
docker compose up -d redis
```
- Ensure `.env` has `REDIS_URL=redis://localhost:6379`.
- No production dependency on Vercel KV; any OSS-compatible Redis works.

### 5. Load Chrome Extension
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `chrome-extension` directory
4. The extension will be loaded and ready to use

## 📁 Project Structure

```
replySupport/
├── chrome-extension/     # Chrome extension source
│   ├── manifest.json     # Extension configuration (Manifest V3)
│   ├── content.js        # Gmail integration script (~2000 lines)
│   ├── background.js     # Background service worker
│   ├── popup.html/js     # Extension popup interface
│   ├── prefs.js          # Preferences management
│   ├── types.ts          # TypeScript type definitions (reference only, not compiled)
│   ├── tests/            # Extension tests (content.test.js)
│   └── icons/            # Extension icons
├── web-app/              # NextJS application
│   ├── src/
│   │   ├── app/          # NextJS app router (API routes)
│   │   ├── components/   # React components (UI primitives, providers)
│   │   └── lib/          # Utilities (Stripe, OpenAI, Redis, CORS, OAuth)
│   ├── public/           # Static assets
│   └── package.json      # Web app dependencies
├── docs/                 # Documentation
│   ├── database-schema.md
│   ├── api-architecture.md
│   └── technical-architecture.md
├── audit-results/        # Security and code audit reports
├── tasks/                # Task/epic tracking files
├── scripts/              # setup-dev.sh, init-db.sql
├── ai/                   # AI agent configurations
├── docker-compose.yml    # Docker services (PostgreSQL, Redis)
├── env.example           # Environment variable template
└── README.md
```

## 🛠️ Development

### Available Scripts

#### Root Level Commands
```bash
npm run dev              # Start web application
npm run build            # Build all applications
npm run test             # Run all tests
npm run lint             # Run linter on all code
npm run clean            # Clean all build artifacts
npm run setup            # Full setup and build
```

#### Web Application Commands
```bash
cd web-app
npm run dev              # Start development server
npm run build            # Build for production
npm run start            # Start production server
npm run test             # Run tests
npm run lint             # Run linter
npm run type-check       # Run TypeScript type checking
```

#### Chrome Extension Commands
```bash
cd chrome-extension
npm run dev              # Start extension development
npm run build            # Build extension for production
npm run lint             # Run linter
```

### Development Workflow

1. **Feature Development**:
   - Create feature branch from `main`
   - Implement changes following TDD approach
   - Write tests for new functionality
   - Update documentation as needed

2. **Testing**:
   - Run unit tests: `npm run test`
   - Run integration tests: `npm run test:integration`
   - Run E2E tests: `npm run test:e2e`

3. **Code Quality**:
   - Run linter: `npm run lint`
   - Fix any linting errors
   - Ensure all tests pass
   - Update type definitions if needed

4. **Deployment**:
   - Build application: `npm run build`
   - Test production build locally
   - Deploy to staging environment
   - Run smoke tests
   - Deploy to production

## 🗄️ Database

> **Not yet implemented.** The database layer is designed but not connected to the application. No Prisma ORM is installed, and no API route reads from or writes to PostgreSQL. An initialization SQL script exists at `scripts/init-db.sql`.

### Planned Schema
The database design includes tables for:
- **Users**: Customer service managers and their accounts
- **Customers**: End customers and their information
- **Email Threads**: Gmail conversation management
- **Actions**: Workflow actions and approvals

### Database Setup (when implemented)
```bash
# Start PostgreSQL with Docker
docker-compose up -d postgres

# Run the init script manually (no automated migrations yet)
psql -f scripts/init-db.sql
```

### Database Documentation
- [Database Schema](docs/database-schema.md)
- [API Architecture](docs/api-architecture.md)
- [Technical Architecture](docs/technical-architecture.md)

## 🔌 API Integration

### Stripe Integration
- **OAuth Authentication**: Per-agent Stripe account connection with secure token management
- **Customer Search**: Email-based customer lookup and subscription retrieval
- **Refund Processing**: Automated full and partial refunds with approval workflows
- **Subscription Management**: Plan changes, upgrades, and cancellations
- **Token Management**: Automatic token refresh and secure storage

<!-- Webhooks intentionally deferred for MVP. Enable and document later if needed. -->

#### OAuth Security
- Tokens are never placed in URLs. The callback stores tokens briefly in Redis under a one-time UUID handle (TTL ~2 minutes) and redirects with `oauth_handle` only. The extension then POSTs `/api/stripe/oauth/complete` to exchange the handle for tokens.
- State is signed and bound to a nonce cookie (HttpOnly, SameSite=Lax, Secure in production).
- CORS is restricted to your app and extension origins via `CORS_ORIGIN`.

### Gmail API Integration
- **Email Access**: Read and manage Gmail messages
- **Thread Management**: Track conversation history
- **Attachment Handling**: Process email attachments
- **Real-time Updates**: Monitor for new emails

## 🔒 Security

> **Important:** A comprehensive security audit was performed on 2026-02-08. See `audit-results/security-audit.md` for 23 findings (2 critical, 3 high). The items below describe the target security posture; most are **not yet implemented**.

### Authentication & Authorization (PLANNED)
- JWT-based authentication with refresh tokens -- **not implemented**
- Role-based access control (RBAC) -- **not implemented**
- All API endpoints are currently unauthenticated

### What IS Implemented
- OAuth CSRF protection via signed state + nonce cookie (for Stripe OAuth flow)
- CORS origin validation on some routes (inconsistent; see audit)
- Redis-based one-time OAuth handle exchange (with known TOCTOU race condition)

### Known Critical Issues
- Hardcoded `'dev-secret'` HMAC fallback in OAuth state signing (if `CSRF_SECRET` is not set)
- Stripe secret key present in `.env.local` (rotate immediately)
- Open redirect vulnerability in OAuth callback error paths
- No authentication on financial API endpoints (refund, cancel, plan change)
- No rate limiting on any endpoint

See `audit-results/security-audit.md` for the full list and remediation roadmap.

## 📊 Monitoring & Analytics

### Application Monitoring
- Error tracking with Sentry
- Performance monitoring
- Real-time alerting
- Custom metrics and dashboards

### Business Analytics
- Customer service metrics
- Action execution statistics
- User engagement tracking
- Revenue and conversion analytics

## 🚀 Deployment

### Environment Configuration
- **Development**: Local development with Docker
- **Staging**: Production-like environment for testing
- **Production**: High-availability production setup

### Deployment Options
- **Vercel**: Recommended for NextJS applications
- **AWS**: Full cloud infrastructure
- **Docker**: Containerized deployment
- **Self-hosted**: On-premises deployment

### CI/CD Pipeline
- Automated testing and quality checks
- Security scanning and vulnerability assessment
- Automated deployments with rollback capability
- Performance monitoring and alerting

## Known Issues & Security

A comprehensive audit was performed on 2026-02-08 covering security, backend code quality, and Chrome extension quality. The full reports are in `audit-results/`.

### Critical & High Priority Issues

| ID | Summary | Severity | Report |
|----|---------|----------|--------|
| FINDING-01 | Stripe secret key in `.env.local` (rotate immediately) | CRITICAL | security-audit.md |
| FINDING-02 | Hardcoded `'dev-secret'` HMAC fallback defeats CSRF protection | CRITICAL | security-audit.md |
| FINDING-03 | Open redirect in OAuth callback error handling | HIGH | security-audit.md |
| FINDING-04 | Token refresh endpoint has no authentication | HIGH | security-audit.md |
| FINDING-05 | All financial API routes lack authentication | HIGH | security-audit.md |
| B-1 | Knowledge routes use wrong import path (`@/src/lib/` instead of `@/lib/`) | BUG | backend-review.md |
| B-2 | 7 npm dependencies imported but not in package.json | BUG | backend-review.md |
| BUG-1/2 | MutationObservers never disconnected (memory leaks) | CRITICAL | extension-review.md |
| SEC-3 | XSS risk via `innerHTML` with API data | HIGH | extension-review.md |
| TEST-1 | Tests re-implement functions instead of importing them (zero coverage) | CRITICAL | extension-review.md |

### Architecture Gaps
- **No database layer** -- PostgreSQL is designed but not connected; no Prisma ORM installed
- **No authentication** on any API endpoint
- **No rate limiting** on any endpoint
- **No input validation framework** (Zod not installed)
- **No structured logging** (uses console.log/error)
- **No Next.js middleware** for global security enforcement
- **12 documented API endpoints do not exist** (auth, email, customer CRUD, webhook)
- **Redux store is dead code** (scaffolded but not connected)

### Audit Reports
- `audit-results/security-audit.md` -- 23 findings across OAuth, tokens, API security, CORS
- `audit-results/backend-review.md` -- 32 findings across bugs, code quality, performance, architecture
- `audit-results/extension-review.md` -- 37 findings across bugs, security, performance, accessibility

---

## 🤝 Contributing

### Development Guidelines
1. Follow the established code style and conventions
2. Write comprehensive tests for new features
3. Update documentation for any changes
4. Ensure all CI checks pass before merging
5. Use conventional commit messages

### Code Review Process
1. Create feature branch from `main`
2. Implement changes with tests
3. Create pull request with description
4. Address review feedback
5. Merge after approval and CI success

## 📚 Documentation

- [Database Schema](docs/database-schema.md)
- [API Architecture](docs/api-architecture.md)
- [Technical Architecture](docs/technical-architecture.md)
- [Chrome Extension Guide](chrome-extension/README.md)
- [API Documentation](http://localhost:3000/api/docs) (when running)

## 🐛 Troubleshooting

### Common Issues

#### Chrome Extension Not Loading
- Ensure developer mode is enabled
- Check for JavaScript errors in console
- Verify manifest.json syntax
- Reload the extension
- Confirm host permissions include your dev API host: localhost:3000 or 127.0.0.1:3000
- In the popup (when available), ensure API endpoint is http://localhost:3000/api

#### Stripe OAuth Issues
- Verify `STRIPE_CLIENT_ID` is set to your Connect app client ID (starts with `ca_`)
- Ensure `STRIPE_SECRET_KEY` is set to your secret key (starts with `sk_`)
- Check that redirect URI in Stripe Dashboard matches your configuration
- Test OAuth configuration: `GET http://localhost:3000/api/stripe/oauth/test-config`
- Ensure Chrome extension has `identity` permission for OAuth flow

#### Database Connection Issues
- Verify PostgreSQL is running
- Check connection string in .env
- Ensure database exists and user has permissions
- Check Docker container status

#### API Authentication Errors
- Verify JWT secret configuration
- Check token expiration
- Ensure proper headers are sent
- Validate user permissions

### Gmail Console Noise
- Gmail’s service worker often logs "navigation preload request was cancelled". This is normal and unrelated to the extension.
- Ad-blockers may block `mail-ads.google.com` requests; safe to ignore in development.

### Dev Hosts
- The extension allows http://localhost:3000, https://localhost:3000, and http://127.0.0.1:3000.
- Ensure your API runs on one of these hosts.

### Getting Help
- Check the [Issues](https://github.com/your-org/replysupport/issues) page
- Review the documentation
- Contact the development team
- Join our community Discord

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- NextJS team for the excellent framework
- Shadcn UI for beautiful components
- Redux team for state management
- Stripe for payment processing
- Google for Gmail API access

---

**Built with ❤️ by the ReplySupport Team**
