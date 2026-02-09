# Stripe OAuth Setup Epic

## Overview
Set up Stripe SDK and implement OAuth authentication flow for per-agent Stripe account connections.

## Epic Goals
- Install and configure Stripe SDK
- Implement OAuth flow for agent authentication
- Create secure token storage and management
- Build Chrome extension authentication UI

## Tasks
1. **Install Stripe SDK**
   - Add Stripe Node.js SDK to web-app
   - Configure environment variables
   - Set up test/live mode switching

2. **OAuth Flow Implementation**
   - Create Stripe Connect OAuth endpoints
   - Handle authorization code exchange
   - Implement token refresh mechanism

3. **Chrome Extension Auth UI**
   - Add "Connect Stripe" button to extension
   - Handle OAuth redirect flow
   - Display connection status

## Success Criteria
- [ ] Stripe SDK installed and configured
- [ ] OAuth flow works end-to-end
- [ ] Agents can connect their Stripe accounts
- [ ] Tokens stored securely
- [ ] Extension shows connection status

## Dependencies
- Stripe account setup
- Chrome extension manifest permissions

## Estimated Effort
Medium (1-2 weeks)

## Status
Pending
