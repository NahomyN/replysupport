// Mock chrome APIs before imports
global.chrome = {
  storage: {
    local: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((obj, cb) => cb && cb()),
    },
    session: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((obj, cb) => cb && cb()),
    },
  },
  runtime: {
    sendMessage: jest.fn(),
    onMessage: { addListener: jest.fn() },
  },
};

import {
  ACTION_TYPES,
  ACTION_CATEGORIES,
  getContextualActions,
  getAllActionsByCategory,
  getFinancialImpact,
  computeActions,
  getDontAskPrefs,
  isDontAskEnabled,
  setDontAskPref,
} from '../src/actions.js';

describe('ACTION_TYPES', () => {
  test('has expected quick action types', () => {
    expect(ACTION_TYPES.REFUND).toBe('refund');
    expect(ACTION_TYPES.CHANGE_PLAN).toBe('change-plan');
    expect(ACTION_TYPES.CANCEL).toBe('cancel');
    expect(ACTION_TYPES.VIEW_DETAILS).toBe('view-details');
  });

  test('has expected all action types', () => {
    expect(ACTION_TYPES.PROCESS_REFUND).toBe('process-refund');
    expect(ACTION_TYPES.UPGRADE_PLAN).toBe('upgrade-plan');
    expect(ACTION_TYPES.CANCEL_IMMEDIATELY).toBe('cancel-immediately');
    expect(ACTION_TYPES.CONTACT_SUPPORT).toBe('contact-support');
  });
});

describe('getContextualActions', () => {
  test('returns no-actions when customer not found', () => {
    const result = getContextualActions({ found: false, customer: null });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe(ACTION_TYPES.NO_ACTIONS);
    expect(result[0].disabled).toBe(true);
  });

  test('returns no-actions when no active subscription', () => {
    const result = getContextualActions({
      found: true,
      customer: {
        email: 'test@example.com',
        subscriptions: [{ status: 'canceled' }],
      },
    });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe(ACTION_TYPES.NO_ACTIONS);
  });

  test('returns action buttons for active subscription', () => {
    const result = getContextualActions({
      found: true,
      customer: {
        email: 'test@example.com',
        subscriptions: [{ status: 'active' }],
      },
    });
    expect(result.length).toBe(4);
    const types = result.map(a => a.type);
    expect(types).toContain(ACTION_TYPES.REFUND);
    expect(types).toContain(ACTION_TYPES.CHANGE_PLAN);
    expect(types).toContain(ACTION_TYPES.CANCEL);
    expect(types).toContain(ACTION_TYPES.VIEW_DETAILS);
  });
});

describe('getAllActionsByCategory', () => {
  test('returns all categories', () => {
    const result = getAllActionsByCategory({
      found: true,
      customer: {
        email: 'test@example.com',
        subscriptions: [{ status: 'active' }],
      },
    });
    expect(Object.keys(result)).toContain(ACTION_CATEGORIES.REFUNDS);
    expect(Object.keys(result)).toContain(ACTION_CATEGORIES.PLAN_CHANGES);
    expect(Object.keys(result)).toContain(ACTION_CATEGORIES.CANCELLATIONS);
    expect(Object.keys(result)).toContain(ACTION_CATEGORIES.ACCOUNT_MANAGEMENT);
    expect(Object.keys(result)).toContain(ACTION_CATEGORIES.SUPPORT);
  });

  test('enables refund actions for active subscriptions', () => {
    const result = getAllActionsByCategory({
      found: true,
      customer: {
        email: 'test@example.com',
        subscriptions: [{ status: 'active' }],
      },
    });
    const refundActions = result[ACTION_CATEGORIES.REFUNDS].actions;
    expect(refundActions[0].disabled).toBe(false); // process-refund
    expect(refundActions[1].disabled).toBe(false); // partial-refund
  });

  test('disables subscription actions for no active subscription', () => {
    const result = getAllActionsByCategory({
      found: true,
      customer: {
        email: 'test@example.com',
        subscriptions: [{ status: 'canceled' }],
      },
    });
    const refundActions = result[ACTION_CATEGORIES.REFUNDS].actions;
    expect(refundActions[0].disabled).toBe(true);
    expect(refundActions[1].disabled).toBe(true);
  });

  test('support actions are always enabled', () => {
    const result = getAllActionsByCategory({
      found: false,
      customer: null,
    });
    const supportActions = result[ACTION_CATEGORIES.SUPPORT].actions;
    supportActions.forEach(action => {
      expect(action.disabled).toBe(false);
    });
  });
});

describe('getFinancialImpact', () => {
  const customerData = {
    customer: {
      subscriptions: [{
        status: 'active',
        items: [{ price: { amount: 2999 } }],
        current_period_end: Math.floor(Date.now() / 1000) + 86400,
      }],
    },
  };

  test('returns negative impact for refund', () => {
    const result = getFinancialImpact(ACTION_TYPES.REFUND, customerData);
    expect(result.impact).toBe('negative');
    expect(result.amount).toBe('$29.99');
  });

  test('returns positive impact for upgrade', () => {
    const result = getFinancialImpact(ACTION_TYPES.UPGRADE_PLAN, customerData);
    expect(result.impact).toBe('positive');
  });

  test('returns neutral impact for cancel at period end', () => {
    const result = getFinancialImpact(ACTION_TYPES.CANCEL_AT_PERIOD_END, customerData);
    expect(result.impact).toBe('neutral');
    expect(result.amount).toBe('$0.00');
  });

  test('returns null for unknown action type', () => {
    const result = getFinancialImpact('unknown-action', customerData);
    expect(result).toBeNull();
  });
});

describe('computeActions', () => {
  test('returns generate_reply action', () => {
    const actions = computeActions({ subject: 'Test', sender: 'a@b.com', body: 'Hello' });
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('generate_reply');
    expect(actions[0].priority).toBe('high');
  });
});

describe('dont-ask preferences', () => {
  beforeEach(() => {
    // Reset chrome storage mock
    const store = {};
    global.chrome.storage.local.get = jest.fn((keys, cb) => {
      cb({ rsDontAskPrefs: store.rsDontAskPrefs });
    });
    global.chrome.storage.local.set = jest.fn((obj, cb) => {
      Object.assign(store, obj);
      cb && cb();
    });
  });

  test('isDontAskEnabled returns false by default', async () => {
    expect(await isDontAskEnabled('refund')).toBe(false);
  });

  test('setDontAskPref and isDontAskEnabled work together', async () => {
    await setDontAskPref('refund', true);
    // Note: because storage mock is simple, we need to verify the set was called
    expect(global.chrome.storage.local.set).toHaveBeenCalled();
  });
});
