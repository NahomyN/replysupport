-- ReplySupport Database Initialization Script

-- Create development database
CREATE DATABASE replysupport_dev;
CREATE DATABASE replysupport_test;

-- Create user for development
CREATE USER replysupport WITH PASSWORD 'replysupport_password';

-- Grant privileges
GRANT ALL PRIVILEGES ON DATABASE replysupport_dev TO replysupport;
GRANT ALL PRIVILEGES ON DATABASE replysupport_test TO replysupport;

-- Connect to development database
\c replysupport_dev;

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create basic tables (simplified version for development)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  role VARCHAR(50) DEFAULT 'manager',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255),
  company VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_threads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gmail_thread_id VARCHAR(255) UNIQUE NOT NULL,
  subject VARCHAR(500),
  customer_id UUID REFERENCES customers(id),
  user_id UUID REFERENCES users(id),
  status VARCHAR(50) DEFAULT 'open',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS actions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  thread_id UUID REFERENCES email_threads(id),
  user_id UUID REFERENCES users(id),
  action_type VARCHAR(100) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending',
  title VARCHAR(255) NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_email_threads_gmail_thread_id ON email_threads(gmail_thread_id);
CREATE INDEX IF NOT EXISTS idx_actions_status ON actions(status);

-- Insert sample data for development
INSERT INTO users (email, name, role) VALUES 
  ('admin@replysupport.com', 'Admin User', 'admin'),
  ('manager@replysupport.com', 'Manager User', 'manager')
ON CONFLICT (email) DO NOTHING;

INSERT INTO customers (email, name, company) VALUES 
  ('customer1@example.com', 'John Doe', 'Example Corp'),
  ('customer2@example.com', 'Jane Smith', 'Test Inc')
ON CONFLICT (email) DO NOTHING;

-- Grant table privileges
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO replysupport;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO replysupport;

-- Connect to test database and create same structure
\c replysupport_test;

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create same tables for test database
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  role VARCHAR(50) DEFAULT 'manager',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255),
  company VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_threads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gmail_thread_id VARCHAR(255) UNIQUE NOT NULL,
  subject VARCHAR(500),
  customer_id UUID REFERENCES customers(id),
  user_id UUID REFERENCES users(id),
  status VARCHAR(50) DEFAULT 'open',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS actions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  thread_id UUID REFERENCES email_threads(id),
  user_id UUID REFERENCES users(id),
  action_type VARCHAR(100) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending',
  title VARCHAR(255) NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for test database
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_email_threads_gmail_thread_id ON email_threads(gmail_thread_id);
CREATE INDEX IF NOT EXISTS idx_actions_status ON actions(status);

-- Grant table privileges for test database
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO replysupport;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO replysupport;

-- Return to development database
\c replysupport_dev;

-- Print success message
DO $$
BEGIN
    RAISE NOTICE 'ReplySupport database initialization completed successfully!';
    RAISE NOTICE 'Development database: replysupport_dev';
    RAISE NOTICE 'Test database: replysupport_test';
    RAISE NOTICE 'User: replysupport';
    RAISE NOTICE 'Password: replysupport_password';
END $$;
