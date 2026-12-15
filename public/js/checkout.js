import { apiFetch, escapeHtml, formatINR, showToast } from './api.js';
import { initStorefrontPage } from './layout.js';

const COD_DISPLAY_LABEL = 'Cash on Delivery / Pay on Delivery';

async function boot() {
  const user = await initStorefrontPage();
  const root = document.getElementById('checkout-root');

  if (!user) {
    window.location.href = '/login.html?redirect=/checkout.html';
    return;
  }

  try {
    const [cartData, profileData] = await Promise.all([
      apiFetch('/api/cart'),
      apiFetch('/api/profile'),
    ]);

    const items = cartData.items || [];
    const summary = cartData.summary || {};
    const addresses = profileData.addresses || [];
    const defaultAddr = addresses.find((a) => a.is_default) || addresses[0] || null;

    if (items.length === 0) {
      root.innerHTML = `
        <div class="empty-state">
          <h3>Your cart is empty</h3>
          <p>Add products to your cart before proceeding to checkout.</p>
          <a href="/products.html" class="btn btn-primary">Shop Products</a>
        </div>
      `;
      return;
    }

    root.innerHTML = `
      <div class="two-col-summary">
        <div class="panel">
          <h2 style="font-family:var(--font-display);font-size:1.15rem;margin:0 0 18px;">Delivery Information</h2>

          ${
            addresses.length > 0
              ? `
            <div class="form-group">
              <label for="saved-address-select" class="form-label">Use Saved Address</label>
              <select id="saved-address-select" class="form-control">
                <option value="">Choose a saved address or enter below</option>
                ${addresses
                  .map(
                    (a) =>
                      `<option value="${a.id}" ${defaultAddr && defaultAddr.id === a.id ? 'selected' : ''}>${escapeHtml(a.label)} — ${escapeHtml(a.address_line)}, ${escapeHtml(a.city)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          `
              : ''
          }

          <div id="checkout-error"></div>

          <form id="checkout-form" novalidate>
            <div class="form-row-2">
              <div class="form-group">
                <label for="co-name" class="form-label">Full Name</label>
                <input type="text" id="co-name" class="form-control" required value="${escapeHtml(defaultAddr?.full_name || user.full_name)}" />
              </div>
              <div class="form-group">
                <label for="co-phone" class="form-label">Phone Number</label>
                <input type="tel" id="co-phone" class="form-control" required value="${escapeHtml(defaultAddr?.phone || user.phone)}" />
              </div>
            </div>

            <div class="form-group">
              <label for="co-email" class="form-label">Email Address</label>
              <input type="email" id="co-email" class="form-control" required value="${escapeHtml(user.email)}" />
            </div>

            <div class="form-group">
              <label for="co-address" class="form-label">Street Address / House &amp; Locality</label>
              <textarea id="co-address" class="form-control" style="min-height:82px;" required>${escapeHtml(defaultAddr?.address_line || '')}</textarea>
            </div>

            <div class="form-row-3">
              <div class="form-group">
                <label for="co-city" class="form-label">City</label>
                <input type="text" id="co-city" class="form-control" required value="${escapeHtml(defaultAddr?.city || '')}" />
              </div>
              <div class="form-group">
                <label for="co-state" class="form-label">State</label>
                <input type="text" id="co-state" class="form-control" required value="${escapeHtml(defaultAddr?.state || '')}" />
              </div>
              <div class="form-group">
                <label for="co-pin" class="form-label">PIN Code</label>
                <input type="text" id="co-pin" class="form-control mono" required value="${escapeHtml(defaultAddr?.pin_code || '')}" placeholder="e.g. 560001" />
              </div>
            </div>

            <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;margin-bottom:24px;cursor:pointer;">
              <input type="checkbox" id="co-save-addr" ${addresses.length === 0 ? 'checked' : ''} />
              <span>Save this delivery address to my profile</span>
            </label>

            <h2 style="font-family:var(--font-display);font-size:1.15rem;margin:0 0 14px;">Payment Method</h2>

            <div class="payment-category" style="margin-bottom:24px;">
              <div class="payment-options-list">
                <label class="payment-option-card selected">
                  <div class="payment-option-head">
                    <input type="radio" name="payment_method" value="COD" checked />
                    <div>
                      <span class="payment-option-title">${COD_DISPLAY_LABEL}</span>
                      <span class="payment-option-desc">Pay in cash or via courier UPI scanner when your order arrives at your doorstep.</span>
                    </div>
                  </div>
                </label>
              </div>
            </div>

            <button type="submit" class="btn btn-primary btn-block" id="place-order-btn">
              Place Order (${formatINR(summary.total_amount)})
            </button>
          </form>
        </div>

        <aside class="panel">
          <h2 style="font-family:var(--font-display);font-size:1.15rem;margin:0 0 14px;">Order Summary</h2>
          <div style="border-bottom:1px solid var(--border-color);padding-bottom:12px;margin-bottom:12px;">
            ${items
              .map(
                (item) => `
              <div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:0.9rem;">
                <span>${escapeHtml(item.name)} &times; <strong class="mono">${item.quantity}</strong></span>
                <span class="mono">${formatINR(item.item_subtotal)}</span>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="summary-row">
            <span style="color:var(--text-secondary);">Subtotal</span>
            <span class="mono">${formatINR(summary.subtotal)}</span>
          </div>
          <div class="summary-row">
            <span style="color:var(--text-secondary);">Savings</span>
            <span class="mono" style="color:var(--success);">- ${formatINR(summary.discount_amount)}</span>
          </div>
          <div class="summary-row">
            <span style="color:var(--text-secondary);">Shipping Charges</span>
            <span class="mono">${summary.shipping_charge === 0 ? 'Free' : formatINR(summary.shipping_charge)}</span>
          </div>
          <div class="summary-row">
            <span style="color:var(--text-secondary);">Payment Method</span>
            <span id="summary-payment-method" style="font-weight:600;text-align:right;">${COD_DISPLAY_LABEL}</span>
          </div>
          <div class="summary-row total">
            <span>Total Payable</span>
            <span class="mono">${formatINR(summary.total_amount)}</span>
          </div>
        </aside>
      </div>
    `;

    const addrSelect = document.getElementById('saved-address-select');
    addrSelect?.addEventListener('change', () => {
      const selected = addresses.find((a) => String(a.id) === addrSelect.value);
      if (!selected) return;
      document.getElementById('co-name').value = selected.full_name;
      document.getElementById('co-phone').value = selected.phone;
      document.getElementById('co-address').value = selected.address_line;
      document.getElementById('co-city').value = selected.city;
      document.getElementById('co-state').value = selected.state;
      document.getElementById('co-pin').value = selected.pin_code;
    });

    const form = document.getElementById('checkout-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('place-order-btn');
      if (btn.disabled) return;

      const errSlot = document.getElementById('checkout-error');
      errSlot.innerHTML = '';

      const payload = {
        customer_name: document.getElementById('co-name').value.trim(),
        customer_email: document.getElementById('co-email').value.trim(),
        customer_phone: document.getElementById('co-phone').value.trim(),
        shipping_address: document.getElementById('co-address').value.trim(),
        city: document.getElementById('co-city').value.trim(),
        state: document.getElementById('co-state').value.trim(),
        pin_code: document.getElementById('co-pin').value.trim(),
        payment_method: 'COD',
        payment_submethod: '',
        save_address: document.getElementById('co-save-addr').checked,
      };

      btn.disabled = true;
      btn.textContent = 'Confirming Order...';

      try {
        const res = await apiFetch('/api/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Order confirmed successfully.');
        window.location.href = `/order-confirmation.html?order=${encodeURIComponent(res.order.order_number)}`;
      } catch (err) {
        errSlot.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = `Place Order (${formatINR(summary.total_amount)})`;
      }
    });
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

boot();
