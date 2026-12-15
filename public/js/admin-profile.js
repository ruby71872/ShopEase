import { apiFetch, escapeHtml, setSessionUser, showToast } from './api.js';
import { initAdminPage } from './admin-layout.js';

async function boot() {
  const admin = await initAdminPage('Administrator Profile');
  if (!admin) return;

  const root = document.getElementById('admin-profile-root');
  root.innerHTML = `
    <div class="admin-grid-2" style="align-items:start;">
      <section class="panel">
        <h2 style="font-family:var(--font-display);font-size:1.1rem;margin:0 0 14px;">Account Details</h2>
        <div id="adm-prof-fb"></div>
        <form id="adm-prof-form">
          <div class="form-group">
            <label class="form-label" for="ap-name">Full Name</label>
            <input type="text" id="ap-name" class="form-control" value="${escapeHtml(admin.full_name)}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-email">Email Address</label>
            <input type="email" id="ap-email" class="form-control" value="${escapeHtml(admin.email)}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-phone">Phone Number</label>
            <input type="tel" id="ap-phone" class="form-control" value="${escapeHtml(admin.phone)}" required />
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Update Profile</button>
        </form>
      </section>

      <section class="panel">
        <h2 style="font-family:var(--font-display);font-size:1.1rem;margin:0 0 14px;">Change Administrator Password</h2>
        <div id="adm-pw-fb"></div>
        <form id="adm-pw-form">
          <div class="form-group">
            <label class="form-label" for="apw-curr">Current Password</label>
            <input type="password" id="apw-curr" class="form-control" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="apw-new">New Password</label>
            <input type="password" id="apw-new" class="form-control" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="apw-conf">Confirm New Password</label>
            <input type="password" id="apw-conf" class="form-control" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-sm">Update Password</button>
        </form>
      </section>
    </div>
  `;

  document.getElementById('adm-prof-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('adm-prof-fb');
    fb.innerHTML = '';
    try {
      const res = await apiFetch('/api/admin/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: document.getElementById('ap-name').value.trim(),
          email: document.getElementById('ap-email').value.trim(),
          phone: document.getElementById('ap-phone').value.trim(),
        }),
      });
      setSessionUser(res.user);
      fb.innerHTML = `<div class="alert alert-success">${escapeHtml(res.message)}</div>`;
      showToast('Admin profile updated.');
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  });

  document.getElementById('adm-pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('adm-pw-fb');
    fb.innerHTML = '';
    try {
      const res = await apiFetch('/api/admin/profile/password', {
        method: 'PUT',
        body: JSON.stringify({
          current_password: document.getElementById('apw-curr').value,
          new_password: document.getElementById('apw-new').value,
          confirm_password: document.getElementById('apw-conf').value,
        }),
      });
      fb.innerHTML = `<div class="alert alert-success">${escapeHtml(res.message)}</div>`;
      e.target.reset();
      showToast('Password updated.');
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  });
}

boot();
