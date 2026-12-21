// API Service - All backend communication
const getApiBase = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.onrender.com')) {
    return `${window.location.origin}/api`;
  }
  return 'https://jandj-family-sacco.onrender.com/api';
};

const API_BASE = getApiBase();

// Store token in sessionStorage (cleared on browser close)
const TOKEN_KEY = 'sacco_token';

export const getToken = () => sessionStorage.getItem(TOKEN_KEY);
export const setToken = (token) => sessionStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

// Helper for making authenticated requests
const fetchAPI = async (endpoint, options = {}) => {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  const token = getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    if (response.status === 401 && !endpoint.startsWith('/auth/login')) {
      clearToken();
    }
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `API Error: ${response.status}`);
  }

  return response.json();
};

// ==================== AUTH ENDPOINTS ====================

export const authAPI = {
  login: async (username, password) => {
    const data = await fetchAPI('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setToken(data.token);
    return data.user;
  },

  register: async (payload) => {
    return fetchAPI('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  me: async () => fetchAPI('/auth/me'),

  logout: async () => {
    clearToken();
    return fetchAPI('/auth/logout', { method: 'POST' });
  },

  changePassword: async (currentPassword, newPassword) => {
    return fetchAPI('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
};

// ==================== MEMBERS ENDPOINTS ====================

export const membersAPI = {
  getAll: async () => fetchAPI('/members'),

  getById: async (id) => fetchAPI(`/members/${id}`),

  create: async (name, role = 'Member', phoneNumber = '', extra = {}) => {
    return fetchAPI('/members', {
      method: 'POST',
      body: JSON.stringify({ name, role, phoneNumber, ...extra }),
    });
  },

  update: async (id, updates) => {
    return fetchAPI(`/members/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  updateKyc: async (id, kycData) => {
    return fetchAPI(`/members/${id}/kyc`, {
      method: 'PUT',
      body: JSON.stringify(kycData),
    });
  },

  approve: async (id) => fetchAPI(`/members/${id}/approve`, { method: 'PATCH' }),

  reject: async (id) => fetchAPI(`/members/${id}/reject`, { method: 'PATCH' }),

  delete: async (id) => fetchAPI(`/members/${id}`, { method: 'DELETE' }),
};

// ==================== SAVINGS ENDPOINTS ====================

export const savingsAPI = {
  getAll: async () => fetchAPI('/savings'),

  getByMember: async (memberId) => fetchAPI(`/savings/member/${memberId}`),

  create: async (memberId, amount, date, category = 'Savings') => {
    return fetchAPI('/savings', {
      method: 'POST',
      body: JSON.stringify({ memberId, amount, date, category }),
    });
  },

  getTotal: async () => fetchAPI('/savings/stats/total'),

  verify: async (id) => fetchAPI(`/savings/${id}/verify`, { method: 'PATCH' }),
};

// ==================== LOANS ENDPOINTS ====================

export const loansAPI = {
  getAll: async () => fetchAPI('/loans'),

  getByMember: async (memberId) => fetchAPI(`/loans/member/${memberId}`),

  getProducts: async () => fetchAPI('/loans/products'),

  createProduct: async (productData) => {
    return fetchAPI('/loans/products', {
      method: 'POST',
      body: JSON.stringify(productData),
    });
  },

  updateProduct: async (id, updates) => {
    return fetchAPI(`/loans/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  getGuarantorRequests: async (memberId) => fetchAPI(`/loans/guarantor-requests/${memberId}`),

  respondGuarantor: async (loanId, memberId, decision, note = '') => {
    return fetchAPI(`/loans/${loanId}/guarantor-respond`, {
      method: 'PATCH',
      body: JSON.stringify({ memberId, decision, note }),
    });
  },

  create: async (loanDataOrMemberId, principal, interestRate, repaymentMonths, reason = '', status = 'Active', guarantorIds = [], productId = null) => {
    const payload = typeof loanDataOrMemberId === 'object'
      ? loanDataOrMemberId
      : { memberId: loanDataOrMemberId, principal, interestRate, repaymentMonths, reason, status, guarantorIds, productId };
    return fetchAPI('/loans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  approve: async (id) => fetchAPI(`/loans/${id}/approve`, { method: 'PATCH' }),

  reject: async (id) => fetchAPI(`/loans/${id}/reject`, { method: 'PATCH' }),

  recordRepayment: async (loanId, amount, paymentMethod = 'Cash', transactionId = '') => {
    return fetchAPI(`/loans/${loanId}/repayment`, {
      method: 'POST',
      body: JSON.stringify({ amount, paymentMethod, transactionId }),
    });
  },

  getTotalIssued: async () => fetchAPI('/loans/stats/total-issued'),

  getTotalRepayments: async () => fetchAPI('/loans/stats/total-repayments'),
};

// ==================== MOBILE MONEY & FLUTTERWAVE ENDPOINTS ====================

export const airtelMoneyAPI = {
  processPayment: async (memberId, amount, memberPhoneNumber, transactionId, category = 'Savings') => {
    return fetchAPI('/members/airtel-money', {
      method: 'POST',
      body: JSON.stringify({
        memberId,
        amount,
        memberPhoneNumber,
        transactionId,
        category,
        targetNumber: '0754591456',
      }),
    });
  },
};

export const paymentsAPI = {
  getAll: async () => fetchAPI('/payments'),

  getByMember: async (memberId) => fetchAPI(`/payments/member/${memberId}`),

  initiateFlutterwave: async (payload) => {
    return fetchAPI('/payments/flutterwave/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyFlutterwave: async (txRef) => {
    return fetchAPI('/payments/flutterwave/verify', {
      method: 'POST',
      body: JSON.stringify({ txRef }),
    });
  },
};

// ==================== NOTIFICATIONS ENDPOINTS ====================

export const notificationsAPI = {
  getForRecipient: async (recipientId) => fetchAPI(`/notifications/${recipientId}`),

  markRead: async (id) => fetchAPI(`/notifications/${id}/read`, { method: 'PATCH' }),

  markAllRead: async (recipientId) => fetchAPI(`/notifications/read-all/${recipientId}`, { method: 'PATCH' }),

  runReminders: async () => fetchAPI('/notifications/run-reminders', { method: 'POST' }),
};

// ==================== AGM & DIVIDEND REPORTS ENDPOINTS ====================

export const reportsAPI = {
  getAgmReport: async (year, payoutRatio = 70) => {
    const params = new URLSearchParams({ year: String(year), payoutRatio: String(payoutRatio) });
    return fetchAPI(`/reports/agm?${params.toString()}`);
  },

  distributeDividends: async (year, distributions) => {
    return fetchAPI('/reports/dividends/distribute', {
      method: 'POST',
      body: JSON.stringify({ year, distributions }),
    });
  },
};

// ==================== WITHDRAWALS ENDPOINTS ====================

export const withdrawalsAPI = {
  getAll: async () => fetchAPI('/withdrawals'),

  create: async (payload) => {
    return fetchAPI('/withdrawals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  approve: async (id, adminNote = '') => {
    return fetchAPI(`/withdrawals/${id}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ adminNote }),
    });
  },

  reject: async (id, adminNote = '') => {
    return fetchAPI(`/withdrawals/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ adminNote }),
    });
  },
};

// ==================== CONTINGENT FUND ENDPOINTS ====================

export const contingentAPI = {
  getSummary: async () => fetchAPI('/contingent-fund'),

  contribute: async (amount, description = '', memberId = null) => {
    return fetchAPI('/contingent-fund/contribute', {
      method: 'POST',
      body: JSON.stringify({ amount, description, memberId }),
    });
  },

  withdraw: async (amount, description) => {
    return fetchAPI('/contingent-fund/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount, description }),
    });
  },

  runDeductions: async () => fetchAPI('/contingent-fund/run-deductions', { method: 'POST' }),
};
