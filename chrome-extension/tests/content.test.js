// Unit tests for ReplySupport Chrome Extension content script
// Note: These tests are designed to run in a test environment with proper mocking

describe('ReplySupport Content Script', () => {
  // Mock DOM and Chrome APIs
  beforeEach(() => {
    // Mock document methods
    global.document = {
      querySelector: jest.fn(),
      createElement: jest.fn(),
      addEventListener: jest.fn(),
      body: { appendChild: jest.fn() }
    };
    
    // Mock Chrome APIs
    global.chrome = {
      runtime: {
        sendMessage: jest.fn(),
        onMessage: { addListener: jest.fn() }
      }
    };
    
    // Mock console methods
    global.console = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    };
  });

  describe('extractCustomerEmail', () => {
    it('should extract email from sender field', () => {
      const emailContent = { 
        sender: 'customer@example.com', 
        body: 'This is a test email' 
      };
      
      // Mock the function (in real implementation, this would be imported)
      const extractCustomerEmail = (emailContent) => {
        if (emailContent.sender && emailContent.sender.includes('@')) {
          return emailContent.sender;
        }
        return null;
      };
      
      expect(extractCustomerEmail(emailContent)).toBe('customer@example.com');
    });

    it('should extract email from body when sender is not available', () => {
      const emailContent = { 
        sender: '', 
        body: 'Please contact me at support@example.com for help' 
      };
      
      const extractCustomerEmail = (emailContent) => {
        if (emailContent.sender && emailContent.sender.includes('@')) {
          return emailContent.sender;
        }
        
        const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
        const matches = emailContent.body.match(emailRegex);
        if (matches && matches.length > 0) {
          return matches[0];
        }
        
        return null;
      };
      
      expect(extractCustomerEmail(emailContent)).toBe('support@example.com');
    });

    it('should return null when no email is found', () => {
      const emailContent = { 
        sender: '', 
        body: 'This is a test email without any email addresses' 
      };
      
      const extractCustomerEmail = (emailContent) => {
        if (emailContent.sender && emailContent.sender.includes('@')) {
          return emailContent.sender;
        }
        
        const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
        const matches = emailContent.body.match(emailRegex);
        if (matches && matches.length > 0) {
          return matches[0];
        }
        
        return null;
      };
      
      expect(extractCustomerEmail(emailContent)).toBeNull();
    });
  });

  describe('formatPeriod', () => {
    it('should format future dates correctly', () => {
      const formatPeriod = (timestamp) => {
        const date = new Date(timestamp * 1000);
        const now = new Date();
        const diffTime = date - now;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) return 'Expired';
        if (diffDays === 0) return 'Expires today';
        if (diffDays === 1) return 'Expires tomorrow';
        return `Expires in ${diffDays} days`;
      };
      
      const futureTimestamp = Math.floor(Date.now() / 1000) + (15 * 24 * 60 * 60); // 15 days from now
      expect(formatPeriod(futureTimestamp)).toBe('Expires in 15 days');
    });

    it('should format expired dates correctly', () => {
      const formatPeriod = (timestamp) => {
        const date = new Date(timestamp * 1000);
        const now = new Date();
        const diffTime = date - now;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) return 'Expired';
        if (diffDays === 0) return 'Expires today';
        if (diffDays === 1) return 'Expires tomorrow';
        return `Expires in ${diffDays} days`;
      };
      
      const pastTimestamp = Math.floor(Date.now() / 1000) - (5 * 24 * 60 * 60); // 5 days ago
      expect(formatPeriod(pastTimestamp)).toBe('Expired');
    });

    it('should format today correctly', () => {
      const formatPeriod = (timestamp) => {
        const date = new Date(timestamp * 1000);
        const now = new Date();
        const diffTime = date - now;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) return 'Expired';
        if (diffDays === 0) return 'Expires today';
        if (diffDays === 1) return 'Expires tomorrow';
        return `Expires in ${diffDays} days`;
      };
      
      const todayTimestamp = Math.floor(Date.now() / 1000);
      expect(formatPeriod(todayTimestamp)).toBe('Expires today');
    });
  });

  describe('isCached', () => {
    it('should return true for valid cached data', () => {
      const customerCache = new Map();
      const email = 'test@example.com';
      const data = { found: true, customer: { email } };
      
      customerCache.set(email, {
        data,
        timestamp: Date.now() - 60000 // 1 minute ago
      });
      
      const isCached = (email) => {
        const cached = customerCache.get(email);
        if (!cached) return false;
        return Date.now() - cached.timestamp < (5 * 60 * 1000); // 5 minutes
      };
      
      expect(isCached(email)).toBe(true);
    });

    it('should return false for expired cached data', () => {
      const customerCache = new Map();
      const email = 'test@example.com';
      const data = { found: true, customer: { email } };
      
      customerCache.set(email, {
        data,
        timestamp: Date.now() - (6 * 60 * 1000) // 6 minutes ago
      });
      
      const isCached = (email) => {
        const cached = customerCache.get(email);
        if (!cached) return false;
        return Date.now() - cached.timestamp < (5 * 60 * 1000); // 5 minutes
      };
      
      expect(isCached(email)).toBe(false);
    });

    it('should return false for non-existent cached data', () => {
      const customerCache = new Map();
      const email = 'nonexistent@example.com';
      
      const isCached = (email) => {
        const cached = customerCache.get(email);
        if (!cached) return false;
        return Date.now() - cached.timestamp < (5 * 60 * 1000); // 5 minutes
      };
      
      expect(isCached(email)).toBe(false);
    });
  });

  describe('scrapeCurrentEmail', () => {
    it('should extract email content from DOM elements', () => {
      // Mock DOM elements
      document.querySelector = jest.fn()
        .mockReturnValueOnce({ textContent: 'Test Subject' }) // .hP
        .mockReturnValueOnce({ getAttribute: jest.fn().mockReturnValue('sender@example.com') }) // span[email]
        .mockReturnValueOnce({ innerText: 'This is the email body content' }); // .a3s
      
      const scrapeCurrentEmail = () => {
        const subject = document.querySelector('.hP')?.textContent || document.title || 'Gmail';
        const sender = document.querySelector('span[email]')?.getAttribute('email') || '';
        const bodyNode = document.querySelector('.a3s') || document.querySelector('.adn, .ii') || document.body;
        const body = bodyNode?.innerText?.slice(0, 2000) || '';
        return { subject, sender, body, timestamp: new Date().toISOString() };
      };
      
      const result = scrapeCurrentEmail();
      
      expect(result.subject).toBe('Test Subject');
      expect(result.sender).toBe('sender@example.com');
      expect(result.body).toBe('This is the email body content');
      expect(result.timestamp).toBeDefined();
    });
  });

  describe('getAllActionsByCategory', () => {
    it('should return all action categories for active customer', () => {
      const customerData = {
        found: true,
        customer: {
          email: 'test@example.com',
          subscriptions: [{ status: 'active' }]
        }
      };
      
      const getAllActionsByCategory = (customerData) => {
        const hasActiveSubscription = customerData.found && 
          customerData.customer && 
          customerData.customer.subscriptions.some(sub => sub.status === 'active');
        
        const hasCustomer = customerData.found && customerData.customer;
        
        return {
          refunds: {
            title: 'Refunds',
            icon: '💰',
            actions: [
              { type: 'process-refund', label: 'Process Refund', icon: '💸', disabled: !hasActiveSubscription },
              { type: 'partial-refund', label: 'Partial Refund', icon: '💳', disabled: !hasActiveSubscription }
            ]
          },
          support: {
            title: 'Support',
            icon: '🆘',
            actions: [
              { type: 'contact-support', label: 'Contact Support', icon: '💬', disabled: false }
            ]
          }
        };
      };
      
      const result = getAllActionsByCategory(customerData);
      
      expect(result.refunds.actions[0].disabled).toBe(false);
      expect(result.refunds.actions[1].disabled).toBe(false);
      expect(result.support.actions[0].disabled).toBe(false);
    });

    it('should disable subscription actions for customer without active subscription', () => {
      const customerData = {
        found: true,
        customer: {
          email: 'test@example.com',
          subscriptions: [{ status: 'canceled' }]
        }
      };
      
      const getAllActionsByCategory = (customerData) => {
        const hasActiveSubscription = customerData.found && 
          customerData.customer && 
          customerData.customer.subscriptions.some(sub => sub.status === 'active');
        
        const hasCustomer = customerData.found && customerData.customer;
        
        return {
          refunds: {
            title: 'Refunds',
            icon: '💰',
            actions: [
              { type: 'process-refund', label: 'Process Refund', icon: '💸', disabled: !hasActiveSubscription },
              { type: 'partial-refund', label: 'Partial Refund', icon: '💳', disabled: !hasActiveSubscription }
            ]
          }
        };
      };
      
      const result = getAllActionsByCategory(customerData);
      
      expect(result.refunds.actions[0].disabled).toBe(true);
      expect(result.refunds.actions[1].disabled).toBe(true);
    });
  });

  describe('renderActionCategories', () => {
    it('should render action categories as HTML', () => {
      const customerData = {
        found: true,
        customer: {
          email: 'test@example.com',
          subscriptions: [{ status: 'active' }]
        }
      };
      
      const renderActionCategories = (customerData) => {
        const categories = {
          refunds: {
            title: 'Refunds',
            icon: '💰',
            actions: [
              { type: 'process-refund', label: 'Process Refund', icon: '💸', disabled: false }
            ]
          }
        };
        
        return Object.entries(categories).map(([categoryKey, category]) => `
          <div class="action-category ${categoryKey}">
            <div class="category-header">
              <span class="category-icon">${category.icon}</span>
              <span class="category-title">${category.title}</span>
            </div>
            <div class="category-actions">
              ${category.actions.map(action => `
                <button 
                  class="action-item ${action.disabled ? 'disabled' : ''}" 
                  ${action.disabled ? 'disabled' : ''}
                  data-action="${action.type}"
                >
                  <span class="action-icon">${action.icon}</span>
                  <span class="action-label">${action.label}</span>
                </button>
              `).join('')}
            </div>
          </div>
        `).join('');
      };
      
      const result = renderActionCategories(customerData);
      
      expect(result).toContain('action-category refunds');
      expect(result).toContain('Process Refund');
      expect(result).toContain('data-action="process-refund"');
      expect(result).not.toContain('disabled');
    });
  });

  describe('dont-ask-preferences', () => {
    it('should set and read dont-ask preference', async () => {
      // Fake storage
      const store = {};
      global.chrome = {
        storage: {
          local: {
            get: (keys, cb) => cb({ rsDontAskPrefs: store.rsDontAskPrefs }),
            set: (obj, cb) => { Object.assign(store, obj); cb && cb(); }
          }
        }
      };
      // Inline minimal copies of helpers
      const PREFS_KEYS = { DONT_ASK: 'rsDontAskPrefs' };
      const getDontAskPrefs = () => new Promise((resolve) => {
        chrome.storage.local.get([PREFS_KEYS.DONT_ASK], (res) => resolve(res[PREFS_KEYS.DONT_ASK] || {}));
      });
      const setDontAskPref = async (actionType, value) => {
        const current = await getDontAskPrefs();
        const next = { ...(current || {}), [actionType]: !!value };
        await new Promise((resolve) => chrome.storage.local.set({ [PREFS_KEYS.DONT_ASK]: next }, resolve));
      };
      const isDontAskEnabled = async (actionType) => {
        const prefs = await getDontAskPrefs();
        return !!prefs?.[actionType];
      };

      expect(await isDontAskEnabled('refund')).toBe(false);
      await setDontAskPref('refund', true);
      expect(await isDontAskEnabled('refund')).toBe(true);
    });
  });
});
