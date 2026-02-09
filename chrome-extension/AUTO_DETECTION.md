# Auto-Detection Feature Documentation

## Overview
The ReplySupport Chrome extension now automatically detects customer information when emails are opened in Gmail, displaying subscription status and details in real-time.

## How It Works

### 1. Email Detection
- **Trigger**: Automatically activates when Gmail email content changes
- **Debouncing**: 250ms delay to prevent excessive API calls
- **Email Extraction**: Extracts customer email from:
  - Sender field (`span[email]` attribute)
  - Email body content (regex pattern matching)

### 2. Customer Search
- **API Integration**: Calls enhanced customer search API
- **Caching**: 5-minute cache prevents duplicate searches
- **Error Handling**: Graceful fallback for API failures

### 3. Status Display
- **Found Status**: Shows customer email and subscription details
- **Not Found Status**: Shows search parameters and clear message
- **Loading State**: Visual feedback during search

## UI Components

### Customer Status Container
```html
<div id="replysupport-customer-status" class="replysupport-customer-status">
  <div class="customer-header">
    <span class="customer-email">customer@example.com</span>
    <span class="search-status found">Found</span>
  </div>
  <div class="subscription-details">
    <div class="subscription-item active">
      <span class="subscription-type">monthly</span>
      <span class="subscription-status">active</span>
      <span class="subscription-period">Expires in 15 days</span>
    </div>
  </div>
</div>
```

### Status Indicators
- **Found**: Green background with "Found" text
- **Not Found**: Red background with "Not Found" text  
- **Loading**: Blue background with "Searching..." text

## API Integration

### Customer Search Request
```javascript
GET /api/stripe/customers/search?email=customer@example.com
```

### Response Handling
```javascript
{
  "found": true,
  "searchParams": { "email": "customer@example.com" },
  "customer": {
    "id": "cus_1234567890",
    "email": "customer@example.com",
    "name": "John Doe",
    "subscriptions": [
      {
        "id": "sub_1234567890",
        "status": "active",
        "type": "monthly",
        "current_period_end": 1643587200,
        "cancel_at_period_end": false
      }
    ]
  }
}
```

## Caching System

### Cache Structure
```javascript
const customerCache = new Map();
// Key: email address
// Value: { data: customerData, timestamp: Date.now() }
```

### Cache Duration
- **5 minutes**: Prevents duplicate API calls
- **Automatic Expiry**: Cache entries expire after duration
- **Memory Efficient**: Map-based storage with timestamp validation

## Error Handling

### API Failures
- **Network Errors**: Shows "Not Found" with error message
- **Timeout**: Graceful fallback to cached data if available
- **Invalid Response**: Clear error indication

### Email Extraction Failures
- **No Email Found**: Hides customer status container
- **Invalid Email Format**: Ignores invalid patterns
- **Multiple Emails**: Uses first valid email found

## Performance Considerations

### Debouncing
- **250ms Delay**: Prevents excessive API calls during rapid email changes
- **Single Request**: Only one search per email change
- **Cache Hit**: Immediate display for cached data

### Memory Management
- **Cache Cleanup**: Automatic expiry prevents memory leaks
- **DOM Updates**: Efficient DOM manipulation
- **Event Listeners**: Proper cleanup and management

## Testing

### Manual Testing
1. Open `chrome-extension/test-gmail.html` in browser
2. Load extension in Chrome
3. Click on different email containers
4. Observe customer status display

### Test Scenarios
- **Valid Customer**: Email with existing customer data
- **New Customer**: Email with non-existent customer
- **No Email**: Email without extractable email address
- **API Error**: Simulated API failure
- **Cache Hit**: Repeated search for same email

## Configuration

### Settings
- **API Endpoint**: Configurable via extension settings
- **Cache Duration**: 5 minutes (hardcoded)
- **Debounce Delay**: 250ms (hardcoded)

### Message Types
- **SEARCH_CUSTOMER**: Manual customer search request
- **ANALYZE_EMAIL**: Existing email analysis (unchanged)

## Browser Compatibility

### Chrome Extension APIs
- **chrome.runtime.sendMessage**: For settings and communication
- **chrome.storage.local**: For settings storage
- **fetch**: For API calls

### DOM APIs
- **MutationObserver**: For Gmail DOM changes
- **querySelector**: For email content extraction
- **addEventListener**: For user interactions

## Security Considerations

### API Calls
- **No Sensitive Data**: Only email addresses are sent
- **HTTPS Required**: All API calls use HTTPS
- **Error Sanitization**: Error messages are sanitized

### Data Storage
- **Memory Only**: No persistent storage of customer data
- **Cache Expiry**: Automatic cleanup prevents data retention
- **No Logging**: Customer data not logged to console

## Troubleshooting

### Common Issues
1. **Customer Status Not Showing**
   - Check if email contains valid email address
   - Verify API endpoint configuration
   - Check browser console for errors

2. **API Calls Failing**
   - Verify API endpoint is accessible
   - Check network connectivity
   - Verify API authentication

3. **Cache Not Working**
   - Check if cache duration is appropriate
   - Verify email extraction is consistent
   - Clear browser cache if needed

### Debug Mode
Enable debug logging by setting `logger.enabled = true` in content script console.

## Future Enhancements

### Planned Features
- **OAuth Integration**: Proper Stripe OAuth token management
- **Real-time Updates**: WebSocket-based live updates
- **Bulk Operations**: Multiple customer search support
- **Advanced Caching**: Persistent cache with localStorage

### Performance Improvements
- **Request Batching**: Multiple email searches in single request
- **Predictive Loading**: Pre-load likely customer data
- **Background Sync**: Offline cache synchronization
