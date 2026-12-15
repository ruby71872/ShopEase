// Core API, CSRF, Formatting, Scroll-Lock, Navigation, Modal, and Guest Cart Utilities

const GUEST_CART_KEY = 'shopease_guest_cart';

const state = {
  csrfToken: null,
  user: null,
  userLoaded: false,
  catalogPromise: null,
};

const activeScrollLocks = new Set();
let savedScrollY = 0;

export function lockBodyScroll(lockKey = 'default') {
  const hadLocks = activeScrollLocks.size > 0;
  activeScrollLocks.add(lockKey);
  if (hadLocks) return;

  savedScrollY = window.scrollY || window.pageYOffset || 0;
  document.body.style.top = `-${savedScrollY}px`;
  document.body.classList.add('scroll-locked');
}

export function unlockBodyScroll(lockKey = 'default') {
  activeScrollLocks.delete(lockKey);
  if (activeScrollLocks.size > 0) return;

  const html = document.documentElement;
  const prevBehavior = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto';
  document.body.classList.remove('scroll-locked');
  document.body.style.top = '';
  window.scrollTo(0, savedScrollY);
  requestAnimationFrame(() => {
    html.style.scrollBehavior = prevBehavior;
  });
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return '\u20B9' + num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeImageUrl(url) {
  const s = String(url || '').trim();
  if (s.startsWith('/') || /^https?:\/\//i.test(s)) {
    return s;
  }
  return '/images/products/default-product.svg';
}

export function formatCustomerPaymentMethod(orderOrMethod, submethod = '') {
  const method =
    typeof orderOrMethod === 'object' && orderOrMethod !== null
      ? orderOrMethod.payment_method
      : orderOrMethod;
  const sub =
    typeof orderOrMethod === 'object' && orderOrMethod !== null
      ? orderOrMethod.payment_submethod
      : submethod;

  const labels = {
    UPI: 'UPI',
    DEBIT_CARD: 'Debit Card',
    CREDIT_CARD: 'Credit Card',
    NET_BANKING: 'Net Banking',
    WALLET: 'Digital Wallet',
    COD: 'Cash on Delivery / Pay on Delivery',
    PAY_ON_DELIVERY: 'Cash on Delivery / Pay on Delivery',
  };
  const base = labels[method] || (typeof orderOrMethod === 'object' ? orderOrMethod?.payment_method_label : '') || method || 'Cash on Delivery / Pay on Delivery';
  return sub ? `${base} (${sub})` : base;
}

export function isOfflineOrderPayment(orderOrMethod) {
  const method =
    typeof orderOrMethod === 'object' && orderOrMethod !== null
      ? orderOrMethod.payment_method
      : orderOrMethod;
  return method === 'COD' || method === 'PAY_ON_DELIVERY';
}

export function formatCustomerPaymentStatus(rawStatus, _paymentMethod = '') {
  const status = String(rawStatus || '').toUpperCase();
  if (!status || status === 'COD_PENDING' || status === 'UNPAID') {
    return 'Cash on Delivery / Pay on Delivery';
  }
  const map = {
    PAID: 'Paid',
    SUCCESS: 'Paid',
    CREATED: 'Awaiting Payment',
    PENDING: 'Verification Pending',
    FAILED: 'Payment Failed',
    CANCELLED: 'Cancelled',
    REFUNDED: 'Refunded',
  };
  return map[status] || status;
}

export function getCustomerPaymentSubtitle(rawStatus, paymentMethod = '') {
  const status = String(rawStatus || '').toUpperCase();
  if (!status || status === 'COD_PENDING' || status === 'UNPAID' || isOfflineOrderPayment(paymentMethod)) {
    if (status === 'PAID' || status === 'SUCCESS') return 'Paid';
    if (status === 'CANCELLED') return 'Order cancelled';
    if (status === 'REFUNDED') return 'Refunded';
    return 'Payment due on delivery';
  }
  return '';
}

export function formatLocalDateTime(sqliteTimestamp) {
  if (!sqliteTimestamp) return '';
  const str = String(sqliteTimestamp).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str) ? `${str.replace(' ', 'T')}Z` : str;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return str;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function navigateBackOrFallback(fallbackUrl = '/index.html') {
  try {
    if (document.referrer) {
      const ref = new URL(document.referrer);
      const currPath = window.location.pathname;
      const unsafePrev = ['/login.html', '/register.html', '/forgot-password.html', '/reset-password.html'];
      if (
        ref.origin === window.location.origin &&
        ref.pathname !== currPath &&
        !unsafePrev.includes(ref.pathname) &&
        window.history.length > 1
      ) {
        window.history.back();
        return;
      }
    }
  } catch {
    // Fallback cleanly
  }
  window.location.href = fallbackUrl;
}

export async function ensureCsrfToken(forceRefresh = false) {
  if (!forceRefresh && state.csrfToken) return state.csrfToken;
  const res = await fetch('/api/csrf-token', {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (res.ok) {
    const data = await res.json();
    state.csrfToken = data.csrfToken;
  }
  return state.csrfToken;
}

export async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const token = await ensureCsrfToken(Boolean(options._csrfRetried));
    if (token) {
      headers.set('X-CSRF-Token', token);
    }
  }

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();

  if (data && typeof data === 'object' && data.csrfToken) {
    state.csrfToken = data.csrfToken;
  }

  if (!response.ok) {
    const isCsrfFailure =
      response.status === 419 ||
      (response.status === 403 &&
        (typeof data !== 'object' ||
          data?.code === 'CSRF_EXPIRED' ||
          (typeof data?.error === 'string' && data.error.toLowerCase().includes('security token'))));

    if (isCsrfFailure && !options._csrfRetried && method !== 'GET' && method !== 'HEAD') {
      state.csrfToken = null;
      return apiFetch(url, { ...options, _csrfRetried: true });
    }

    const fallbackMsg =
      response.status === 403
        ? 'Access denied or session verification failed. Please refresh the page and sign in again.'
        : `Request failed (${response.status})`;
    const err = new Error((data && typeof data === 'object' && data.error) || fallbackMsg);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export async function getCatalogMetadata(forceRefresh = false) {
  if (!forceRefresh && state.catalogPromise) {
    return state.catalogPromise;
  }
  state.catalogPromise = apiFetch('/api/categories').catch((err) => {
    state.catalogPromise = null;
    throw err;
  });
  return state.catalogPromise;
}

export async function getSessionUser(forceRefresh = false) {
  if (!forceRefresh && state.userLoaded) {
    return state.user;
  }
  const data = await apiFetch('/api/auth/me');
  state.user = data.user || null;
  state.userLoaded = true;
  if (data.csrfToken) state.csrfToken = data.csrfToken;
  return state.user;
}

export function setSessionUser(user) {
  state.user = user || null;
  state.userLoaded = true;
}

export function getGuestCart() {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestCart(items) {
  try {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage error
  }
}

export function clearGuestCart() {
  try {
    localStorage.removeItem(GUEST_CART_KEY);
  } catch {
    // Ignore
  }
}

export async function syncGuestCartIfAny() {
  const guestItems = getGuestCart();
  if (guestItems.length === 0) return;
  try {
    await apiFetch('/api/cart/sync', {
      method: 'POST',
      body: JSON.stringify({ items: guestItems }),
    });
    clearGuestCart();
  } catch {
    // Keep guest cart if sync fails
  }
}

export function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const msgSpan = document.createElement('span');
  msgSpan.textContent = message;
  toast.appendChild(msgSpan);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost btn-sm';
  closeBtn.style.minHeight = '28px';
  closeBtn.style.padding = '2px 8px';
  closeBtn.textContent = 'Dismiss';
  closeBtn.addEventListener('click', () => toast.remove());
  toast.appendChild(closeBtn);

  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4200);
}

export function confirmDialog({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let backdrop = document.getElementById('confirm-modal-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'confirm-modal-backdrop';
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
          <h3 id="confirm-modal-title" style="margin:0 0 8px;font-family:var(--font-display)"></h3>
          <p id="confirm-modal-message" style="margin:0;color:var(--text-secondary)"></p>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="confirm-modal-cancel">Cancel</button>
            <button type="button" class="btn btn-sm" id="confirm-modal-ok"></button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
    }

    const titleEl = backdrop.querySelector('#confirm-modal-title');
    const msgEl = backdrop.querySelector('#confirm-modal-message');
    const okBtn = backdrop.querySelector('#confirm-modal-ok');
    const cancelBtn = backdrop.querySelector('#confirm-modal-cancel');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmText;
    okBtn.className = `btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`;

    const freshOk = okBtn.cloneNode(true);
    const freshCancel = cancelBtn.cloneNode(true);
    okBtn.replaceWith(freshOk);
    cancelBtn.replaceWith(freshCancel);

    const prevFocus = document.activeElement;
    let settled = false;

    const cleanup = (result) => {
      if (settled) return;
      settled = true;
      backdrop.classList.remove('open');
      backdrop.removeEventListener('click', onBackdropClick);
      document.removeEventListener('keydown', onKeyDown);
      unlockBodyScroll('confirm-modal');
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
      resolve(result);
    };

    const onBackdropClick = (e) => {
      if (e.target === backdrop) cleanup(false);
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') cleanup(false);
    };

    freshOk.addEventListener('click', () => cleanup(true));
    freshCancel.addEventListener('click', () => cleanup(false));
    backdrop.addEventListener('click', onBackdropClick);
    document.addEventListener('keydown', onKeyDown);

    lockBodyScroll('confirm-modal');
    backdrop.classList.add('open');
    requestAnimationFrame(() => freshCancel.focus());
  });
}

export function attachImageFallback(root = document) {
  root.querySelectorAll('img[data-fallback]').forEach((img) => {
    if (img.dataset.fallbackBound) return;
    img.dataset.fallbackBound = '1';
    img.addEventListener('error', () => {
      if (img.dataset.fallbackApplied) return;
      img.dataset.fallbackApplied = '1';
      img.src = '/images/products/default-product.svg';
    });
  });
}
