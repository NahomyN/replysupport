# ReplySupport Database Schema

## Overview

This document defines the database schema for ReplySupport, a Gmail/Workspace customer service automation application. The schema is designed to support customer management, email processing, action workflows, and audit trails.

> **Implementation Status (2026-02-08):** No database layer is connected to the application. No Prisma ORM is installed. No application code reads from or writes to PostgreSQL. The SQL definitions below exist only in `scripts/init-db.sql` as a reference design. All current data lives in external services (Stripe for customers/subscriptions, OpenAI for knowledge/drafts, Redis for short-lived OAuth handles). Implementing the database layer is a prerequisite for audit logging, action persistence, and customer data management.

## Database Technology

- **Database**: PostgreSQL 14+ (planned; not connected)
- **ORM**: Prisma (recommended) -- **not installed**
- **Connection Pooling**: PgBouncer for production (planned)
- **Backup**: Automated daily backups with point-in-time recovery (planned)

## Core Tables (MVP Design)

> **Note:** These table definitions are from the design document and `scripts/init-db.sql`. The `init-db.sql` script contains simpler versions of `users`, `customers`, `email_threads`, and `actions` tables. The `audit_logs` and `stripe_events` tables below are not in `init-db.sql` and exist only in this design document.

### 1. Actions Table
Stores suggested and executed actions.

```sql
CREATE TABLE actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type VARCHAR(100) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending',
  priority VARCHAR(20) DEFAULT 'medium',
  title VARCHAR(255) NOT NULL,
  description TEXT,
  parameters JSONB DEFAULT '{}'::jsonb,
  source_email VARCHAR(255),
  source_thread_id VARCHAR(255),
  suggested_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  approved_at TIMESTAMP WITH TIME ZONE,
  executed_at TIMESTAMP WITH TIME ZONE,
  error_message TEXT,
  result_data JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX idx_actions_status ON actions(status);
CREATE INDEX idx_actions_action_type ON actions(action_type);
CREATE INDEX idx_actions_suggested_at ON actions(suggested_at);
```

-- Omitted: action_templates (can be added later if needed)

### 7. Audit Logs Table
Stores comprehensive audit trail for all actions and changes.

```sql
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  action_type VARCHAR(100) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id UUID NOT NULL,
  old_values JSONB,
  new_values JSONB,
  description TEXT,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_action_type ON audit_logs(action_type);
CREATE INDEX idx_audit_logs_entity_type ON audit_logs(entity_type);
CREATE INDEX idx_audit_logs_entity_id ON audit_logs(entity_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
```

-- Omitted: settings (the extension holds local settings in chrome.storage)

### 9. Stripe Integration Table
Stores Stripe-related data and webhooks.

```sql
CREATE TABLE stripe_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_event_id VARCHAR(255) UNIQUE NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  data JSONB NOT NULL,
  processed BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  processed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_stripe_events_stripe_event_id ON stripe_events(stripe_event_id);
CREATE INDEX idx_stripe_events_event_type ON stripe_events(event_type);
CREATE INDEX idx_stripe_events_processed ON stripe_events(processed);
```

## Relationships

Keep relationships minimal for MVP. Use Stripe as source of truth for customer data; link by `source_email` or `source_thread_id` when needed.

## Data Types and Constraints

### Common Patterns:
- **UUIDs**: Used for all primary keys for security and scalability
- **Timestamps**: All tables include `created_at` and `updated_at`
- **JSONB**: Used for flexible data storage (parameters, metadata)
- **Indexes**: Strategic indexing for query performance
- **Foreign Keys**: Proper referential integrity

### Security Considerations:
- **Row Level Security**: Implement RLS for multi-tenant data isolation
- **Encryption**: Sensitive data encrypted at rest
- **Audit Trail**: Comprehensive logging of all changes
- **Data Retention**: Automated cleanup of old audit logs

## Performance Optimizations

### Indexing Strategy:
- Primary key indexes on all tables
- Foreign key indexes for join performance
- Composite indexes for common query patterns
- Partial indexes for filtered queries

### Query Optimization:
- Use EXPLAIN ANALYZE for query optimization
- Implement connection pooling
- Consider read replicas for reporting
- Use materialized views for complex aggregations

## Migration Strategy

### Version Control:
- All schema changes tracked in migration files
- Backward compatibility maintained during transitions
- Rollback procedures documented and tested

### Deployment:
- Blue-green deployments for zero-downtime updates
- Schema changes applied during maintenance windows
- Data migration scripts tested in staging environment

## Backup and Recovery

### Backup Strategy:
- Daily full backups
- Continuous WAL archiving
- Point-in-time recovery capability
- Cross-region backup replication

### Monitoring:
- Start with application logs; DB monitoring can be added when needed.

## Sample Queries

### Common Queries (MVP):

```sql
-- Get pending actions
SELECT * FROM actions WHERE status = 'pending' ORDER BY suggested_at ASC;

-- Get actions by thread id (when present)
SELECT * FROM actions WHERE source_thread_id = $1 ORDER BY suggested_at DESC;
```

This minimal schema focuses on actions first and defers broader relational modeling until needed.
