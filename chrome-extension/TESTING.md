# ReplySupport Extension Testing Guide

## Universal Generate Reply Feature Testing

### Overview
The ReplySupport Chrome extension now includes a universal "Generate Reply" button that appears for every email in the Gmail inbox, not just support emails.

### Test Scenarios

#### 1. Basic Functionality Test
**Steps:**
1. Open Gmail in Chrome
2. Navigate to any email in your inbox
3. Look for the ReplySupport panel (floating panel with "RS" badge)
4. Click on the ReplySupport panel to open it
5. Verify that "Generate Reply" button is visible as the first action

**Expected Result:**
- ReplySupport panel appears for all emails
- "Generate Reply" button is always visible
- Button has high priority styling

#### 2. Generate Reply Test
**Steps:**
1. Open any email in Gmail
2. Open ReplySupport panel
3. Click "Generate Reply" button
4. Wait for reply compose box to open
5. Wait for AI-generated content to appear

**Expected Result:**
- Reply compose box opens automatically
- AI-generated response appears in the compose area
- "Delete draft" chip appears for easy removal
- Status updates show "Generating draft..." then "Draft ready in compose"

#### 3. Different Email Types Test
**Test with these email types:**
- Promotional emails
- Transactional emails (receipts, confirmations)
- Personal emails
- Support emails
- Newsletter emails

**Expected Result:**
- Generate Reply button appears for all email types
- AI generates appropriate responses for each type
- No errors or crashes

#### 4. Different Gmail Views Test
**Test in these Gmail views:**
- Inbox view
- Conversation view (opened email)
- Search results
- Different Gmail density settings (Compact, Comfortable, Cozy)

**Expected Result:**
- Generate Reply works consistently across all views
- Reply button detection works in all layouts
- No performance issues

#### 5. Edge Cases Test
**Test these scenarios:**
- Very short emails (1-2 words)
- Very long emails (1000+ words)
- Emails with attachments
- Emails with special characters
- Emails in different languages

**Expected Result:**
- Generate Reply works for all edge cases
- No crashes or errors
- Appropriate responses generated

### Troubleshooting

#### Generate Reply Button Not Appearing
1. Check if ReplySupport panel is visible
2. Refresh the Gmail page
3. Check browser console for errors
4. Ensure extension is properly loaded

#### Reply Box Not Opening
1. Check if email is properly selected
2. Try clicking the Reply button manually first
3. Check browser console for errors
4. Ensure Gmail is fully loaded

#### AI Generation Failing
1. Check if backend API is running (http://localhost:3000)
2. Check browser console for API errors
3. Verify OpenAI API key is configured
4. Check network connectivity

### Performance Expectations
- ReplySupport panel should appear within 1-2 seconds of page load
- Generate Reply button should be clickable immediately
- AI generation should complete within 10-30 seconds
- No noticeable impact on Gmail performance

### Browser Console Commands for Testing
```javascript
// Check if ReplySupport is loaded
console.log('ReplySupport loaded:', !!document.getElementById('replysupport-container'));

// Manually trigger email analysis
chrome.runtime.sendMessage({ type: 'ANALYZE_EMAIL' });

// Check current email content
const emailContent = {
  subject: document.querySelector('.hP')?.textContent || '',
  sender: document.querySelector('span[email]')?.getAttribute('email') || '',
  body: document.querySelector('.a3s')?.innerText?.slice(0, 2000) || ''
};
console.log('Current email:', emailContent);
```

### Success Criteria
- [ ] Generate Reply button appears for 100% of emails
- [ ] Reply box opens successfully for 95%+ of clicks
- [ ] AI generation works for all email types
- [ ] No performance degradation
- [ ] No crashes or errors in edge cases
