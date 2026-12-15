import {
  apiFetch,
  escapeHtml,
  setSessionUser,
  showToast,
  syncGuestCartIfAny,
} from './api.js';
import { initStorefrontPage } from './layout.js';

function showFeedback(message, type = 'error') {
  const el = document.getElementById('auth-feedback');
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${escapeHtml(message)}</div>`;
}

function getSafeRedirect(user = null) {
  const raw = new URLSearchParams(window.location.search).get('redirect');
  if (
    raw &&
    raw.startsWith('/') &&
    !raw.startsWith('//') &&
    raw !== '/login.html' &&
    raw !== '/register.html'
  ) {
    return raw;
  }
  if (user && user.role === 'admin') {
    return '/admin/dashboard.html';
  }
  return '/index.html';
}

function validateRegisterClient(fields) {
  const errors = {};
  if (!/^[A-Za-z\s]{2,80}$/.test(fields.full_name)) {
    errors.full_name = 'Full name must contain only alphabetic characters and spaces.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    errors.email = 'Please enter a valid email address.';
  }
  const digits = fields.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    errors.phone = 'Phone number must contain 10 to 15 digits.';
  }
  if (
    fields.password.length < 8 ||
    !/[A-Z]/.test(fields.password) ||
    !/[a-z]/.test(fields.password) ||
    !/[0-9]/.test(fields.password)
  ) {
    errors.password = 'Use at least 8 chars with uppercase, lowercase, and a number.';
  }
  if (fields.confirm_password !== fields.password) {
    errors.confirm_password = 'Passwords do not match.';
  }
  return errors;
}

async function boot() {
  let existingUser = null;
  try {
    existingUser = await initStorefrontPage();
  } catch {
    existingUser = null;
  }

  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const forgotForm = document.getElementById('forgot-form');
  const resetForm = document.getElementById('reset-form');

  if (existingUser && (loginForm || registerForm)) {
    window.location.href = getSafeRedirect(existingUser);
    return;
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const feedbackEl = document.getElementById('auth-feedback');
      if (feedbackEl) feedbackEl.innerHTML = '';

      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const remember_me = document.getElementById('login-remember').checked;

      if (!email || !password) {
        showFeedback('Please enter both email and password.');
        return;
      }

      const btn = loginForm.querySelector('button[type="submit"]');
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      try {
        const data = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, remember_me }),
        });
        setSessionUser(data.user);
        await syncGuestCartIfAny();
        showToast('Signed in successfully.');
        window.location.href = getSafeRedirect(data.user);
      } catch (err) {
        showFeedback(err.message || 'Unable to sign in. Please try again.', 'error');
        btn.disabled = false;
        btn.textContent = originalText;
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      document.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));

      const payload = {
        full_name: document.getElementById('reg-name').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        phone: document.getElementById('reg-phone').value.trim(),
        password: document.getElementById('reg-password').value,
        confirm_password: document.getElementById('reg-confirm').value,
      };

      const clientErrors = validateRegisterClient(payload);
      if (Object.keys(clientErrors).length > 0) {
        for (const [k, msg] of Object.entries(clientErrors)) {
          const slot = document.getElementById(`err-${k}`);
          if (slot) slot.textContent = msg;
        }
        showFeedback('Please correct the highlighted fields.');
        return;
      }

      const btn = registerForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSessionUser(data.user);
        await syncGuestCartIfAny();
        showToast('Account created successfully.');
        window.location.href = getSafeRedirect(data.user);
      } catch (err) {
        showFeedback(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  if (forgotForm) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('forgot-email').value.trim();
      const btn = forgotForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await apiFetch('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        showFeedback(
          `${data.message} In local development without an email server, check the server console for the reset link.`,
          'success'
        );
      } catch (err) {
        showFeedback(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  if (resetForm) {
    const tokenParam = new URLSearchParams(window.location.search).get('token');
    if (tokenParam) {
      document.getElementById('reset-token').value = tokenParam;
    }

    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        token: document.getElementById('reset-token').value.trim(),
        password: document.getElementById('reset-password').value,
        confirm_password: document.getElementById('reset-confirm').value,
      };

      const btn = resetForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const data = await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showFeedback(data.message, 'success');
        setTimeout(() => {
          window.location.href = '/login.html';
        }, 1400);
      } catch (err) {
        showFeedback(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }
}

boot();
