# Enhanced Customer Search API

## Overview
Enhanced customer search API that returns structured subscription data with clear status indicators for the ReplySupport Chrome extension.

## Endpoint
```
GET /api/stripe/customers/search
```

## Parameters
- `email` (required): Customer email address to search for
- `access_token` (required): Stripe OAuth access token
- `refresh_token` (required): Stripe OAuth refresh token

## Response Structure

### Success Response (Customer Found)
```json
{
  "found": true,
  "searchParams": {
    "email": "customer@example.com"
  },
  "customer": {
    "id": "cus_1234567890",
    "email": "customer@example.com",
    "name": "John Doe",
    "created": 1640995200,
    "subscriptions": [
      {
        "id": "sub_1234567890",
        "status": "active",
        "type": "monthly",
        "current_period_start": 1640995200,
        "current_period_end": 1643587200,
        "cancel_at_period_end": false,
        "items": [
          {
            "id": "si_1234567890",
            "price": {
              "id": "price_1234567890",
              "amount": 2900,
              "currency": "usd",
              "interval": "month"
            },
            "product": {
              "id": "prod_1234567890",
              "name": "Premium Plan"
            }
          }
        ]
      }
    ]
  }
}
```

### Not Found Response
```json
{
  "found": false,
  "searchParams": {
    "email": "nonexistent@example.com"
  },
  "customer": null
}
```

### Error Response
```json
{
  "found": false,
  "searchParams": {
    "email": "customer@example.com"
  },
  "customer": null,
  "error": "Missing required parameter: email"
}
```

## Subscription Status Logic

### Status Values
- `active`: Subscription is currently active
- `inactive`: Subscription is paused or has issues
- `expired`: Subscription has been canceled or expired

### Type Values
- `monthly`: Billed monthly
- `yearly`: Billed yearly
- `unknown`: Unable to determine billing interval

### Status Determination
- **Active**: `status === 'active'` OR (`status === 'canceled'` AND `current_period_end > now`)
- **Expired**: `status === 'canceled'` OR `status === 'incomplete_expired'`
- **Inactive**: All other statuses

## Performance
- Response time target: < 2 seconds
- Includes performance logging
- Handles Stripe API rate limiting
- Automatic token refresh on expiration

## Error Handling
- Missing parameters return 400 with structured error
- Stripe API errors return 500 with error details
- Token refresh handled automatically
- All errors include search parameters for debugging

## Testing
Test endpoint available at:
```
GET /api/stripe/customers/search/test?email=test@example.com
```

## Usage Example
```javascript
const response = await fetch('/api/stripe/customers/search?email=customer@example.com&access_token=xxx&refresh_token=xxx');
const data = await response.json();

if (data.found) {
  console.log(`Customer found: ${data.customer.email}`);
  console.log(`Active subscriptions: ${data.customer.subscriptions.filter(s => s.status === 'active').length}`);
} else {
  console.log(`Customer not found: ${data.searchParams.email}`);
}
```

## Changes from Previous Version
1. **Structured Response**: Clear `found` boolean and `searchParams` tracking
2. **Subscription Status**: Normalized status values (active/inactive/expired)
3. **Subscription Type**: Billing interval detection (monthly/yearly/unknown)
4. **Error Handling**: Consistent error structure across all responses
5. **Performance**: Response time logging and monitoring
6. **Type Safety**: Full TypeScript interfaces for all data structures
