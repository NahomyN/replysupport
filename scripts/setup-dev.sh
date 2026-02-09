#!/bin/bash

# ReplySupport Development Environment Setup Script

set -e

echo "🚀 Setting up ReplySupport development environment..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 18+ first."
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Node.js version 18+ is required. Current version: $(node -v)"
    exit 1
fi

echo "✅ Node.js $(node -v) detected"

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

echo "✅ Docker $(docker --version) detected"

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

echo "✅ Docker Compose $(docker-compose --version) detected"

# Create environment file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file from template..."
    cp env.example .env
    echo "⚠️  Please update .env file with your actual configuration values"
fi

# Install dependencies
echo "📦 Installing dependencies..."
npm run install:all

# Start Docker services
echo "🐳 Starting Docker services..."
docker-compose up -d postgres redis

# Wait for services to be ready
echo "⏳ Waiting for services to be ready..."
sleep 10

# Run database migrations (when available)
echo "🗄️  Setting up database..."
# TODO: Add database migration commands here

# Build the application
echo "🔨 Building application..."
npm run build

echo "✅ Development environment setup complete!"
echo ""
echo "🎉 Next steps:"
echo "1. Update .env file with your configuration"
echo "2. Run 'npm run dev' to start the development server"
echo "3. Load the Chrome extension from chrome-extension/ directory"
echo "4. Visit http://localhost:3000 to see the application"
echo ""
echo "📚 Documentation:"
echo "- API Documentation: http://localhost:3000/api/docs"
echo "- Database Schema: docs/database-schema.md"
echo "- Technical Architecture: docs/technical-architecture.md"
echo ""
echo "🛠️  Available commands:"
echo "- npm run dev          # Start development server"
echo "- npm run build        # Build for production"
echo "- npm run test         # Run tests"
echo "- npm run lint         # Run linter"
echo "- docker-compose up    # Start all services"
echo "- docker-compose down  # Stop all services"
