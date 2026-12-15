import { apiFetch, escapeHtml, getSessionUser, setSessionUser, showToast } from './api.js';

async function boot() {
  const panel = document.getElementById('admin-auth-panel');

  try {
    const existing = await getSessionUser(true);
    if (existing && existing.role === 'admin') {
      window.location.href = '/admin/dashboard.html';
      return;
    }

    const status = await apiFetch('/api/admin/setup-status');
    if (status.needsSetup) {
      renderSetupForm(panel);
    } else {
      renderLoginForm(panel);
    }
  } catch (err) {
    panel.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function renderLoginForm(panel) {
  panel.innerHTML = `
    <h1 style="font-family:var(--font-display);font-size:1.35rem;margin:0 0 6px;">Administrator Sign In</h1>
    <p style="color:var(--text-muted);font-size:0.9rem;margin:0 0 20px;">Authorized administrators only.</p>
    <div id="admin-login-feedback"></div>
    <form id="admin-login-form">
      <div class="form-group">
        <label class="form-label" for="adm-email">Admin Email</label>
        <input type="email" id="adm-email" class="form-control" required autocomplete="email" />
      </div>
      <div class="form-group">
        <label class="form-label" for="adm-password">Password</label>
        <input type="password" id="adm-password" class="form-control" required autocomplete="current-password" />
      </div>
      <button type="submit" class="btn btn-primary btn-block">Sign In to Console</button>
    </form>
  `;

  document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('admin-login-feedback');
    fb.innerHTML = '';
    const email = document.getElementById('adm-email').value.trim();
    const password = document.getElementById('adm-password').value;
    if (!email || !password) {
      fb.innerHTML = '<div class="alert alert-error">Please enter both admin email and password.</div>';
      return;
    }

    const btn = e.target.querySelector('button[type="submit"]');
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const res = await apiFetch('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSessionUser(res.user);
      showToast('Signed in to Admin Console.');
      window.location.href = '/admin/dashboard.html';
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = originalText;
    }
  });
}

function renderSetupForm(panel) {
  panel.innerHTML = `
    <div class="alert alert-info" style="margin-bottom:16px;">
      No administrator account exists yet. Complete this one-time setup to claim the admin console.
    </div>
    <h1 style="font-family:var(--font-display);font-size:1.35rem;margin:0 0 6px;">Initial Admin Setup</h1>
    <p style="color:var(--text-muted);font-size:0.9rem;margin:0 0 20px;">Once claimed, this setup route locks permanently.</p>
    <div id="admin-setup-feedback"></div>
    <form id="admin-setup-form">
      <div class="form-group">
        <label class="form-label" for="setup-name">Full Name</label>
        <input type="text" id="setup-name" class="form-control" required placeholder="ShopEase Admin" />
      </div>
      <div class="form-group">
        <label class="form-label" for="setup-email">Admin Email</label>
        <input type="email" id="setup-email" class="form-control" required placeholder="admin@shopease.local" />
      </div>
      <div class="form-group">
        <label class="form-label" for="setup-phone">Phone Number</label>
        <input type="tel" id="setup-phone" class="form-control" required placeholder="10-digit number" />
      </div>
      <div class="form-group">
        <label class="form-label" for="setup-password">Password</label>
        <input type="password" id="setup-password" class="form-control" required placeholder="Min 8 chars, upper, lower &amp; number" />
      </div>
      <div class="form-group">
        <label class="form-label" for="setup-confirm">Confirm Password</label>
        <input type="password" id="setup-confirm" class="form-control" required />
      </div>
      <button type="submit" class="btn btn-primary btn-block">Create Admin Account</button>
    </form>
  `;

  document.getElementById('admin-setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('admin-setup-feedback');
    fb.innerHTML = '';
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      const res = await apiFetch('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({
          full_name: document.getElementById('setup-name').value.trim(),
          email: document.getElementById('setup-email').value.trim(),
          phone: document.getElementById('setup-phone').value.trim(),
          password: document.getElementById('setup-password').value,
          confirm_password: document.getElementById('setup-confirm').value,
        }),
      });
      setSessionUser(res.user);
      showToast('Admin account configured.');
      window.location.href = '/admin/dashboard.html';
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

boot();
