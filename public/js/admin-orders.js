import { apiFetch, escapeHtml, formatINR, showToast } from './api.js';
import { initAdminPage } from './admin-layout.js';

const STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
let ordersCache = [];

function openOrderModal(order) {
  const modal = document.getElementById('order-detail-modal');
  const body = document.getElementById('order-modal-body');
  document.getElementById('order-modal-title').textContent = `Order ${order.order_number}`;

  body.innerHTML = `
    <div class="form-row-2" style="margin-bottom:16px;">
      <div style="padding:14px;border:1px solid var(--border-color);border-radius:var(--radius-sm);font-size:0.9rem;">
        <strong>Customer &amp; Delivery</strong><br />
        ${escapeHtml(order.customer_name)}<br />
        ${escapeHtml(order.customer_email)} &middot; <span class="mono">${escapeHtml(order.customer_phone)}</span><br />
        ${escapeHtml(order.shipping_address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.state)} &ndash; <span class="mono">${escapeHtml(order.pin_code)}</span>
      </div>
      <div style="padding:14px;border:1px solid var(--border-color);border-radius:var(--radius-sm);font-size:0.9rem;">
        <strong>Billing &amp; Payment</strong><br />
        Method: ${escapeHtml(order.payment_method_label || order.payment_method)}<br />
        Payment Status: <strong>${escapeHtml(order.payment_status || 'COD_PENDING')}</strong><br />
        ${order.transaction_reference ? `Txn Ref: <span class="mono">${escapeHtml(order.transaction_reference)}</span><br />` : ''}
        Subtotal: <span class="mono">${formatINR(order.subtotal)}</span><br />
        Shipping: <span class="mono">${order.shipping_charge === 0 ? 'Free' : formatINR(order.shipping_charge)}</span><br />
        Total: <strong class="mono">${formatINR(order.total_amount)}</strong>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Product</th><th class="num">Unit Price</th><th class="num">Qty</th><th class="num">Subtotal</th></tr></thead>
        <tbody>
          ${(order.items || [])
            .map(
              (it) => `
            <tr>
              <td>${escapeHtml(it.product_name)}</td>
              <td class="num">${formatINR(it.unit_price)}</td>
              <td class="num">${it.quantity}</td>
              <td class="num">${formatINR(it.subtotal)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  modal.classList.add('open');
}

async function loadOrders() {
  const wrap = document.getElementById('adm-orders-table-wrap');
  const params = new URLSearchParams();
  const q = document.getElementById('adm-order-q').value.trim();
  const status = document.getElementById('adm-order-status').value;
  if (q) params.set('q', q);
  if (status) params.set('status', status);

  try {
    const data = await apiFetch(`/api/admin/orders?${params.toString()}`);
    ordersCache = data.orders || [];
    if (ordersCache.length === 0) {
      wrap.innerHTML = '<div class="empty-state" style="border:none;"><h3>No orders found</h3></div>';
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Order #</th>
            <th>Customer</th>
            <th>Payment</th>
            <th>Date</th>
            <th class="num">Total</th>
            <th>Status</th>
            <th class="num">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${ordersCache
            .map(
              (o) => `
            <tr>
              <td class="mono">${escapeHtml(o.order_number)}</td>
              <td>
                <div style="font-weight:600;">${escapeHtml(o.customer_name)}</div>
                <div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(o.customer_email)}</div>
              </td>
              <td>
                <div style="font-size:0.84rem;">${escapeHtml(o.payment_method)}</div>
                <div class="mono" style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(o.payment_status || 'COD_PENDING')}</div>
              </td>
              <td>${escapeHtml(new Date(o.created_at + 'Z').toLocaleDateString())}</td>
              <td class="num">${formatINR(o.total_amount)}</td>
              <td>
                <select class="form-control" data-status-select="${o.id}" style="min-height:36px;padding:4px 8px;max-width:150px;">
                  ${STATUSES.map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </td>
              <td class="num">
                <button type="button" class="btn btn-secondary btn-sm" data-view-order="${o.id}">View Details</button>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-view-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const order = ordersCache.find((o) => String(o.id) === btn.dataset.viewOrder);
        if (order) openOrderModal(order);
      });
    });

    wrap.querySelectorAll('[data-status-select]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const orderId = Number(sel.dataset.statusSelect);
        try {
          const res = await apiFetch(`/api/admin/orders/${orderId}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: sel.value }),
          });
          showToast(res.message);
          await loadOrders();
        } catch (err) {
          showToast(err.message, 'error');
          await loadOrders();
        }
      });
    });
  } catch (err) {
    wrap.innerHTML = `<div class="alert alert-error" style="margin:20px;">${escapeHtml(err.message)}</div>`;
  }
}

async function boot() {
  const admin = await initAdminPage('Order Management');
  if (!admin) return;

  document.getElementById('close-order-modal').addEventListener('click', () => {
    document.getElementById('order-detail-modal').classList.remove('open');
  });

  document.getElementById('adm-order-filter').addEventListener('submit', (e) => {
    e.preventDefault();
    loadOrders();
  });

  await loadOrders();
}

boot();
