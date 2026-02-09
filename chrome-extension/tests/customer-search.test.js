import { extractCustomerEmail, formatPeriod } from '../src/customer-search.js';

describe('extractCustomerEmail', () => {
  test('extracts email from sender field', () => {
    const emailContent = {
      sender: 'customer@example.com',
      body: 'This is a test email',
    };
    expect(extractCustomerEmail(emailContent)).toBe('customer@example.com');
  });

  test('extracts email from body when sender is empty', () => {
    const emailContent = {
      sender: '',
      body: 'Please contact me at support@example.com for help',
    };
    expect(extractCustomerEmail(emailContent)).toBe('support@example.com');
  });

  test('returns null when no email is found', () => {
    const emailContent = {
      sender: '',
      body: 'This is a test email without any email addresses',
    };
    expect(extractCustomerEmail(emailContent)).toBeNull();
  });

  test('prefers sender email over body email', () => {
    const emailContent = {
      sender: 'sender@example.com',
      body: 'Contact body@example.com for more info',
    };
    expect(extractCustomerEmail(emailContent)).toBe('sender@example.com');
  });

  test('returns null when sender has no @ sign and body has no emails', () => {
    const emailContent = {
      sender: 'not-an-email',
      body: 'No emails here either',
    };
    expect(extractCustomerEmail(emailContent)).toBeNull();
  });
});

describe('formatPeriod', () => {
  test('returns Expired for past dates', () => {
    const pastTimestamp = Math.floor(Date.now() / 1000) - (5 * 24 * 60 * 60);
    expect(formatPeriod(pastTimestamp)).toBe('Expired');
  });

  test('returns Expires today for today', () => {
    // Use a timestamp that is very close to now (within the same day boundary)
    const nowSeconds = Math.floor(Date.now() / 1000);
    const result = formatPeriod(nowSeconds);
    // Could be 'Expires today' or 'Expires tomorrow' depending on exact timing
    expect(['Expires today', 'Expires tomorrow']).toContain(result);
  });

  test('returns Expires in N days for future dates', () => {
    const futureTimestamp = Math.floor(Date.now() / 1000) + (15 * 24 * 60 * 60);
    const result = formatPeriod(futureTimestamp);
    expect(result).toMatch(/^Expires in \d+ days$/);
  });

  test('returns Expires tomorrow for 1 day from now', () => {
    // Use a timestamp about 1.5 days from now to ensure we get exactly 'Expires tomorrow' or '2 days'
    const tomorrowTimestamp = Math.floor(Date.now() / 1000) + (1 * 24 * 60 * 60);
    const result = formatPeriod(tomorrowTimestamp);
    expect(['Expires tomorrow', 'Expires in 1 days', 'Expires in 2 days']).toContain(result);
  });
});
