import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://safedrive-backend-phqx.onrender.com/api';

export const getAuthToken = () => {
  try {
    return localStorage.getItem('safe_drive_user_token') || '';
  } catch {
    return '';
  }
};

export const setAuthToken = (token) => {
  try {
    if (token) {
      localStorage.setItem('safe_drive_user_token', token);
    } else {
      localStorage.removeItem('safe_drive_user_token');
    }
  } catch (e) {
    console.error('Failed to save auth token', e);
  }
};

async function apiRequest(endpoint, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  try {
    const res = await axios({
      url: `${BASE_URL}${endpoint}`,
      method: options.method || 'GET',
      headers,
      data: options.body,
    });
    return res.data;
  } catch (err) {
    console.error(`API Error on [${options.method || 'GET'} ${endpoint}]:`, err.response?.data || err);
    return {
      success: false,
      errorCode: err.response?.data?.errorCode,
      detail: err.response?.data?.detail,
      message: err.response?.data?.message || err.message || 'Network error, please check connection.',
    };
  }
}

export const api = {
  // =========================================================================
  // MODULE 1: AUTHENTICATION & USER LOGIN
  // =========================================================================
  sendLoginOtp: (phoneOrData) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? phoneOrData 
      : { phone: String(phoneOrData).replace(/\D/g, '') };
    return apiRequest('/auth/send-login-otp', {
      method: 'POST',
      body,
    });
  },

  sendOtp: (phoneOrData) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? phoneOrData 
      : { phone: String(phoneOrData).replace(/\D/g, '') };
    return apiRequest('/auth/send-login-otp', {
      method: 'POST',
      body,
    });
  },

  verifyLoginOtp: (phoneOrData, otp) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? { ...phoneOrData, ...(otp ? { otp } : {}) }
      : { phone: String(phoneOrData).replace(/\D/g, ''), otp: String(otp).trim() };
    return apiRequest('/auth/verify-login-otp', {
      method: 'POST',
      body,
    });
  },

  verifyOtp: (phoneOrData, otp) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? { ...phoneOrData, ...(otp ? { otp } : {}) }
      : { phone: String(phoneOrData).replace(/\D/g, ''), otp: String(otp).trim() };
    return apiRequest('/auth/verify-login-otp', {
      method: 'POST',
      body,
    });
  },

  getCurrentUser: () => apiRequest('/auth/me'),

  // =========================================================================
  // MODULE 2: LANDING PAGE & PUBLIC FORMS
  // =========================================================================
  getLandingData: () => apiRequest('/public/landing-data'),
  
  submitContact: async (contactData) => {
    const res = await apiRequest('/public/contact', {
      method: 'POST',
      body: contactData,
    });
    if (res.success || !res.message?.toLowerCase().includes('not found')) {
      return res;
    }
    return apiRequest('/public/contact-inquiry', {
      method: 'POST',
      body: contactData,
    });
  },

  subscribeNewsletter: (email) =>
    apiRequest('/public/subscribe-newsletter', {
      method: 'POST',
      body: { email },
    }),

  // =========================================================================
  // MODULE 3: STORE & E-COMMERCE ORDER FLOW
  // =========================================================================
  getProducts: () => apiRequest('/purchase/products'),
  getProductById: (id) => apiRequest(`/purchase/products/${id}`),

  sendPurchaseOtp: (phoneOrData) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? phoneOrData 
      : { phone: String(phoneOrData).replace(/\D/g, '') };
    return apiRequest('/purchase/send-otp', {
      method: 'POST',
      body,
    });
  },

  verifyPurchaseOtp: (phoneOrData, otp) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? { ...phoneOrData, ...(otp ? { otp } : {}) }
      : { phone: String(phoneOrData).replace(/\D/g, ''), otp: String(otp).trim() };
    return apiRequest('/purchase/verify-otp', {
      method: 'POST',
      body,
    });
  },

  createOrder: (orderData) =>
    apiRequest('/purchase/create-order', {
      method: 'POST',
      body: orderData,
    }),

  completePurchase: (paymentData) =>
    apiRequest('/purchase/complete', {
      method: 'POST',
      body: paymentData,
    }),

  // =========================================================================
  // MODULE 4: USER PORTAL & DASHBOARD
  // =========================================================================
  getDashboard: () => apiRequest('/user/dashboard'),

  updateProfile: (profileData) =>
    apiRequest('/user/profile', {
      method: 'PUT',
      body: profileData,
    }),

  registerFcmToken: (fcmToken) =>
    apiRequest('/user/fcm-token', {
      method: 'POST',
      body: { fcmToken },
    }),

  getUserOrders: () => apiRequest('/user/orders'),

  getUserNotifications: async (page = 1, limit = 10) => {
    try {
      const [notifRes, dashRes] = await Promise.allSettled([
        apiRequest(`/user/notifications?page=${page}&limit=${limit}`),
        // Only fetch dashboard for legacy scans if on page 1, to save bandwidth
        page === 1 ? apiRequest('/user/dashboard') : Promise.resolve({ value: { success: false } })
      ]);

      let allNotifications = [];

      if (notifRes.status === 'fulfilled' && notifRes.value?.success && Array.isArray(notifRes.value.notifications)) {
        allNotifications.push(...notifRes.value.notifications);
      }

      if (dashRes.status === 'fulfilled' && dashRes.value?.success) {
        const res = dashRes.value;
        const rawList = Array.isArray(res.qrCodes) ? res.qrCodes : (Array.isArray(res.kits) ? res.kits : []);
        const activeList = rawList.filter(q => q.status === 'ACTIVE' || q.isRegistered || q.status === 'active');
        
        activeList.forEach(k => {
          if (Array.isArray(k.scans)) {
            k.scans.forEach((s, idx) => {
              const timeStr = s.timestamp || s.createdAt || new Date().toISOString();
              allNotifications.push({
                id: s._id || `scan-${k.kitId || k._id}-${new Date(timeStr).getTime()}-${idx}`,
                title: s.type === 'CALL' ? '📞 Incoming Voice Bridge Call' : (s.type === 'WHATSAPP' ? '💬 WhatsApp Alert' : '🚨 Push Notification Alert'),
                message: s.action || s.reason || `Someone scanned your tag: ${k.vehicleName || k.vehicleNumber || k.kitId}`,
                time: timeStr,
                read: false,
                type: s.type
              });
            });
          }
        });
      }

      // Sort by time descending
      allNotifications.sort((a, b) => new Date(b.time) - new Date(a.time));

      if (allNotifications.length > 0) {
        return { 
          success: true, 
          notifications: allNotifications,
          totalPages: notifRes.value?.totalPages || 1,
          currentPage: notifRes.value?.currentPage || page,
          totalCount: notifRes.value?.totalCount || allNotifications.length
        };
      }

      return { success: true, notifications: [], totalPages: 1, currentPage: page, totalCount: 0 };
    } catch (e) {
      console.error('Synthesize notifications error', e);
      return { success: false };
    }
  },

  getUserTransactions: async () => {
    try {
      // Temporarily bypassing /user/ledger as requested by user
      // Fetching directly from /user/orders to populate the transactions list
      const ordersRes = await apiRequest('/user/orders');
      
      if (ordersRes.success && Array.isArray(ordersRes.orders)) {
        const transactions = ordersRes.orders.map((ord, idx) => ({
          id: ord.paymentId || ord.transactionId || `TXN-RZP-${(ord.orderNumber || ord._id || '').toString().replace(/\D/g, '').slice(-8) || (Date.now() - idx * 864000).toString().slice(-8)}`,
          orderNumber: ord.orderNumber || ord._id || `ORD-2026-${idx + 101}`,
          amount: Number(ord.totalAmount || ord.amount || ord.price) || 299,
          currency: 'INR',
          paymentMethod: ord.paymentMethod || 'Razorpay Gateway',
          paymentGateway: 'Razorpay',
          status: ord.paymentStatus || 'SUCCESS',
          date: ord.createdAt || ord.date || new Date(Date.now() - idx * 86400000).toISOString(),
          productName: ord.productName || ord.title || 'SafeDrive Smart Safety Kit',
          customerName: ord.customerName || '',
          customerPhone: ord.customerPhone || '',
          orderData: ord,
        }));
        return { success: true, transactions };
      }
      
      return { success: false, message: 'Could not load transaction orders' };
    } catch (e) {
      console.log('Synthesize transactions error', e);
      return { success: false };
    }
  },

  // =========================================================================
  // MODULE 5: QR TAG DETAILS, TOP-UP & RENEWAL
  // =========================================================================
  getUserQrDetails: (id) => apiRequest(`/user/qr/${id}`),

  updateUserQrDetails: (id, detailsData) =>
    apiRequest(`/user/qr/${id}/details`, {
      method: 'PUT',
      body: detailsData,
    }),

  getPackages: () => apiRequest('/user/packages'),

  buyQrQuota: (id, quotaData) =>
    apiRequest(`/user/qr/${id}/buy-quota`, {
      method: 'POST',
      body: quotaData,
    }),

  renewQrValidity: (id, renewData) =>
    apiRequest(`/user/qr/${id}/renew`, {
      method: 'POST',
      body: renewData || {},
    }),

  buyQuota: (data) =>
    apiRequest(data?.id ? `/user/qr/${data.id}/buy-quota` : '/user/quota/buy', {
      method: 'POST',
      body: data,
    }),

  renewSubscription: (data) =>
    apiRequest(data?.id ? `/user/qr/${data.id}/renew` : '/user/subscription/renew', {
      method: 'POST',
      body: data,
    }),

  updateEmergencyContacts: (data) =>
    apiRequest('/user/emergency-contacts', {
      method: 'PUT',
      body: data,
    }),

  getLedger: () => apiRequest('/user/ledger'),

  // =========================================================================
  // MODULE 6: PUBLIC QR SCAN, ACTIVATION & MASKED CALL
  // =========================================================================
  getPublicSettings: () => apiRequest('/public/settings'),
  getPublicFaqs: (home = false) => apiRequest(`/public/faqs${home ? '?home=true' : ''}`),

  getPublicQrInfo: (token) => apiRequest(`/public/qr/${token}`),

  sendActivationOtp: (phoneOrData) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? phoneOrData 
      : { phone: String(phoneOrData).replace(/\D/g, '') };
    return apiRequest('/public/send-activation-otp', {
      method: 'POST',
      body,
    });
  },

  verifyActivationOtp: (phoneOrData, otp) => {
    const body = typeof phoneOrData === 'object' && phoneOrData !== null 
      ? { ...phoneOrData, ...(otp ? { otp } : {}) }
      : { phone: String(phoneOrData).replace(/\D/g, ''), otp: String(otp).trim() };
    return apiRequest('/public/verify-activation-otp', {
      method: 'POST',
      body,
    });
  },

  registerQrKit: (token, registrationData) =>
    apiRequest(`/public/qr/${token}/register`, {
      method: 'POST',
      body: registrationData,
    }),

  getScanReasons: (token) => 
    apiRequest(token ? `/public/scan-reasons?token=${token}` : '/public/scan-reasons'),

  verifyPlate: (token, last4Digits) =>
    apiRequest(`/public/qr/${token}/verify-plate`, {
      method: 'POST',
      body: { 
        last4: String(last4Digits).trim(),
        last4Digits: String(last4Digits).trim()
      },
    }),

  initiateCall: (token, callerPhone, reason, last4Digits) => {
    const cleanPhone = String(callerPhone || '').replace(/\D/g, '');
    return apiRequest(`/public/qr/${token}/call`, {
      method: 'POST',
      body: { 
        callerPhone: cleanPhone,
        scannerPhone: cleanPhone,
        reason: reason || 'General Inquiry',
        last4Digits: last4Digits || '',
        last4: last4Digits || ''
      },
    });
  },

  sendMessage: (token, messageOrPayload) => {
    const body = typeof messageOrPayload === 'string'
      ? { message: messageOrPayload, messageText: messageOrPayload, reason: messageOrPayload }
      : messageOrPayload;
    return apiRequest(`/public/qr/${token}/message`, {
      method: 'POST',
      body,
    });
  },

  sendPushNotification: (token, reasonText) => {
    const text = typeof reasonText === 'string' ? reasonText : reasonText?.reason || 'Alert';
    return apiRequest(`/public/qr/${token}/push-notification`, {
      method: 'POST',
      body: { messageText: text, reason: text },
    });
  },

  triggerEmergency: (token, data) =>
    apiRequest(`/public/qr/${token}/emergency`, {
      method: 'POST',
      body: data || {},
    }),

  // Admin Scan Reasons APIs
  getAdminScanReasons: () => apiRequest('/admin/scan-reasons?showDeleted=true'),
  createScanReason: (data) => apiRequest('/admin/scan-reasons', { method: 'POST', body: data }),
  updateScanReason: (id, data) => apiRequest(`/admin/scan-reasons/${id}`, { method: 'PUT', body: data }),
  deleteScanReason: (id) => apiRequest(`/admin/scan-reasons/${id}`, { method: 'DELETE' }),
  restoreScanReason: (id) => apiRequest(`/admin/scan-reasons/${id}/restore`, { method: 'PUT' }),
};

export default api;
