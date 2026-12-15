import { apiFetch, confirmDialog, escapeHtml, formatINR, showToast } from './api.js';
import { initAdminPage } from './admin-layout.js';

let paymentsCache = [];

function formatStatusClass(status) {
  switch (status) {
    case 'SUCCESS':
    case 'PAID':
      return 'Delivered';
    case 'FAILED':
    case 'CANCELLED':
      return 'Cancelled';
    case 'REFUNDED':
      return 'Processing';
    default:
      return 'Pending';
  }
}

function renderSummary(summary) {
  const grid = document.getElementById('payment-kpi-grid');
  grid.innerHTML = `
    <div class="kpi-card">
    </div>
    <div class="kpi-card">
      <div class="kpi-label">COD / Pay on Delivery Collected</div>
      <div class="kpi-value">${formatINR(summary.cod_collected)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Pending COD Collections</div>
      <div class="kpi-value" style="color:var(--warning);">${formatINR(summary.cod_pending)}</div>
    </div>
    <div class="kpi-card">
    </div>
    <div class="kpi-card">
    </div>
    <div class="kpi-card">
    </div>
  `;
}

async function loadPayments() {
  const wrap = document.getElementById('adm-payments-table-wrap');
  const params = new URLSearchParams();
  const q = document.getElementById('adm-pay-q').value.trim();
  const method = document.getElementById('adm-pay-method').value;
  const status = document.getElementById('adm-pay-status').value;
  if (q) params.set('q', q);
  if (method) params.set('method', method);
  if (status) params.set('status', status);

  try {
    const data = await apiFetch(`/api/admin/payments?${params.toString()}`);
    renderSummary(data.summary || {});
    paymentsCache = data.payments || [];

    if (paymentsCache.length === 0) {
      wrap.innerHTML = '<div class="empty-state" style="border:none;"><h3>No payment transactions match your filters</h3></div>';
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Transaction Reference</th>
            <th>Order #</th>
            <th>Customer</th>
            <th>Method</th>
            <th>Gateway</th>
            <th class="num">Amount</th>
            <th>Status</th>
            <th>Date</th>
            <th class="num">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${paymentsCache
            .map((p) => {
              const isCollectable = p.payment_gateway === 'OFFLINE' && ['COD_PENDING', 'UNPAID'].includes(p.payment_status);
              return `
              <tr>
                <td>
                  <div class="mono" style="font-size:0.84rem;font-weight:600;">${escapeHtml(p.transaction_reference || p.gateway_payment_id || p.gateway_order_id || '—')}</div>
                  ${p.refund_id ? `<div class="mono" style="font-size:0.75rem;color:var(--accent);">Refund: ${escapeHtml(p.refund_id)}</div>` : ''}
                  ${p.failure_reason ? `<div style="font-size:0.75rem;color:var(--danger);max-width:220px;">${escapeHtml(p.failure_reason)}</div>` : ''}
                </td>
                <td class="mono">${escapeHtml(p.order_number)}</td>
                <td>
                  <div style="font-weight:600;">${escapeHtml(p.customer_name)}</div>
                  <div style="font-size:0.76rem;color:var(--text-muted);">${escapeHtml(p.customer_email)}</div>
                </td>
                <td>
                  <div>${escapeHtml(p.payment_method_label || p.payment_method)}</div>
                  ${p.payment_submethod ? `<div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(p.payment_submethod)}</div>` : ''}
                </td>
                <td class="mono" style="font-size:0.8rem;">${escapeHtml(p.payment_gateway)}</td>
                <td class="num">${formatINR(p.amount)}</td>
                <td>
                  <span class="status-text status-${formatStatusClass(p.payment_status)}">${escapeHtml(p.payment_status)}</span>
                </td>
                <td style="font-size:0.84rem;">${escapeHtml(new Date(p.created_at + 'Z').toLocaleDateString())}</td>
                <td class="num">
                  <div style="display:inline-flex;gap:6px;">
                    ${isCollectable ? `<button type="button" class="btn btn-secondary btn-sm" data-collect-cod="${p.id}">Mark Collected</button>` : ''}
                  </div>
                </td>
              </tr>
            `;
            })
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('[data-collect-cod]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Mark COD / Pay on Delivery Collected?',
          message: 'Confirm that payment has been received from the customer.',
          confirmText: 'Mark Paid',
        });
        if (!ok) return;
        try {
          const res = await apiFetch(`/api/admin/payments/${Number(btn.dataset.collectCod)}/collect-cod`, {
            method: 'POST',
          });
          showToast(res.message);
          await loadPayments();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });


  } catch (err) {
    wrap.innerHTML = `<div class="alert alert-error" style="margin:20px;">${escapeHtml(err.message)}</div>`;
  }
}

async function boot() {
  const admin = await initAdminPage('Payment Management');
  if (!admin) return;
  document.getElementById('adm-pay-filter').addEventListener('submit', (e) => {
    e.preventDefault();
    loadPayments();
  });
  await loadPayments();
}

boot();
