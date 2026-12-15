import {
  apiFetch,
  attachImageFallback,
  confirmDialog,
  escapeHtml,
  formatINR,
  getGuestCart,
  safeImageUrl,
  saveGuestCart,
  showToast,
} from './api.js';
import { initStorefrontPage, refreshCartCount } from './layout.js';

let currentUser = null;
let cachedCartData = null;

function computeGuestSummary(items) {
  let mrpTotal = 0;
  let subtotal = 0;
  let totalItems = 0;

  for (const item of items) {
    const itemSub = item.unit_price * item.quantity;
    item.item_subtotal = itemSub;
    mrpTotal += item.price * item.quantity;
    subtotal += itemSub;
    totalItems += item.quantity;
  }

  const shippingCharge = items.length === 0 ? 0 : subtotal >= 999 ? 0 : 79;
  return {
    total_items: totalItems,
    mrp_total: mrpTotal,
    subtotal,
    discount_amount: Math.max(0, mrpTotal - subtotal),
    shipping_charge: shippingCharge,
    free_shipping_threshold: 999,
    total_amount: subtotal + shippingCharge,
  };
}

async function loadGuestCartDetails() {
  const guest = getGuestCart();
  if (guest.length === 0) {
    return {
      items: [],
      summary: {
        total_items: 0,
        mrp_total: 0,
        subtotal: 0,
        discount_amount: 0,
        shipping_charge: 0,
        free_shipping_threshold: 999,
        total_amount: 0,
      },
    };
  }

  const results = await Promise.all(
    guest.map(async (entry) => {
      try {
        const data = await apiFetch(`/api/products/${entry.product_id}`);
        const p = data.product;
        const qty = Math.min(Math.max(1, Number(entry.quantity || 1)), Math.max(1, p.stock_quantity));
        const unitPrice = p.discount_price !== null ? p.discount_price : p.price;
        return {
          id: p.id,
          product_id: p.id,
          name: p.name,
          brand: p.brand,
          category_name: p.category_name,
          image_url: p.image_url,
          price: p.price,
          discount_price: p.discount_price,
          unit_price: unitPrice,
          quantity: qty,
          stock_quantity: p.stock_quantity,
          item_subtotal: unitPrice * qty,
        };
      } catch {
        return null;
      }
    })
  );

  const resolved = results.filter(Boolean);
  return {
    items: resolved,
    summary: computeGuestSummary(resolved),
  };
}

function renderCart(cartData) {
  cachedCartData = cartData;
  const root = document.getElementById('cart-root');
  const subtitle = document.getElementById('cart-subtitle');
  const items = cartData.items || [];
  const summary = cartData.summary || {};

  subtitle.textContent = `${summary.total_items || 0} item${summary.total_items === 1 ? '' : 's'} in your cart`;

  if (items.length === 0) {
    root.innerHTML = `
      <div class="empty-state">
        <h3>Your shopping cart is empty</h3>
        <p>Browse our catalog to add electronics, apparel, homeware, and skincare to your cart.</p>
        <a href="/products.html" class="btn btn-primary">Explore Products</a>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div class="two-col-summary">
      <div class="panel" style="padding:0;overflow:hidden;">
        <div id="cart-items-list">
          ${items
            .map(
              (item) => `
            <div class="cart-row" data-cart-id="${item.id}" style="display:flex;gap:16px;padding:18px 20px;border-bottom:1px solid var(--border-color);align-items:center;flex-wrap:wrap;">
              <a href="/product-details.html?id=${item.product_id}" style="width:96px;height:72px;border-radius:8px;overflow:hidden;background:var(--bg-subtle);flex-shrink:0;">
                <img src="${escapeHtml(safeImageUrl(item.image_url))}" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" data-fallback="1" decoding="async" style="width:100%;height:100%;object-fit:cover;" />
              </a>
              <div style="flex:1;min-width:190px;">
                <div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(item.brand)} &middot; ${escapeHtml(item.category_name)}</div>
                <a href="/product-details.html?id=${item.product_id}" style="font-family:var(--font-display);font-weight:600;display:block;margin:2px 0 6px;">${escapeHtml(item.name)}</a>
                <div style="display:flex;align-items:baseline;gap:8px;">
                  <span class="mono" style="font-weight:700;">${formatINR(item.unit_price)}</span>
                  ${item.discount_price !== null ? `<span class="mono" style="font-size:0.82rem;color:var(--text-muted);text-decoration:line-through;">${formatINR(item.price)}</span>` : ''}
                </div>
                ${item.stock_quantity < item.quantity ? `<div style="color:var(--danger);font-size:0.8rem;margin-top:4px;">Only ${item.stock_quantity} left in stock</div>` : ''}
              </div>
              <div class="qty-stepper">
                <button type="button" data-qty-delta="-1" data-item-id="${item.id}" data-curr-qty="${item.quantity}" aria-label="Decrease quantity">-</button>
                <span class="tabular-nums">${item.quantity}</span>
                <button type="button" data-qty-delta="1" data-item-id="${item.id}" data-curr-qty="${item.quantity}" data-stock="${item.stock_quantity}" aria-label="Increase quantity">+</button>
              </div>
              <div style="min-width:96px;text-align:right;">
                <div class="mono" style="font-weight:700;">${formatINR(item.item_subtotal)}</div>
                <button type="button" class="btn btn-ghost btn-sm" data-remove-id="${item.id}" style="color:var(--danger);padding:2px 8px;min-height:28px;margin-top:4px;">Remove</button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>

      <aside class="panel">
        <h2 style="font-family:var(--font-display);font-size:1.15rem;margin:0 0 16px;">Order Summary</h2>
        <div class="summary-row">
          <span style="color:var(--text-secondary);">Price (${summary.total_items} items)</span>
          <span class="mono">${formatINR(summary.mrp_total)}</span>
        </div>
        <div class="summary-row">
          <span style="color:var(--text-secondary);">Product Discount</span>
          <span class="mono" style="color:var(--success);">- ${formatINR(summary.discount_amount)}</span>
        </div>
        <div class="summary-row">
          <span style="color:var(--text-secondary);">Subtotal</span>
          <span class="mono">${formatINR(summary.subtotal)}</span>
        </div>
        <div class="summary-row">
          <span style="color:var(--text-secondary);">Delivery Charge</span>
          <span class="mono">${summary.shipping_charge === 0 ? 'Free' : formatINR(summary.shipping_charge)}</span>
        </div>
        ${
          summary.shipping_charge > 0
            ? `<p style="font-size:0.82rem;color:var(--text-muted);margin:6px 0 0;">Add ${formatINR(999 - summary.subtotal)} more for free shipping.</p>`
            : ''
        }
        <div class="summary-row total">
          <span>Final Payable</span>
          <span class="mono">${formatINR(summary.total_amount)}</span>
        </div>
        <div style="margin-top:20px;">
          <button type="button" id="proceed-checkout-btn" class="btn btn-primary btn-block">
            ${currentUser ? 'Proceed to Checkout' : 'Sign In to Checkout'}
          </button>
        </div>
      </aside>
    </div>
  `;

  attachImageFallback(root);

  root.querySelectorAll('[data-qty-delta]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      const id = Number(btn.dataset.itemId);
      const curr = Number(btn.dataset.currQty);
      const delta = Number(btn.dataset.qtyDelta);
      const stock = Number(btn.dataset.stock || 99);
      const next = curr + delta;

      if (next < 1) {
        await removeCartItem(id, btn);
        return;
      }
      if (delta > 0 && next > stock) {
        showToast(`Maximum available stock is ${stock}.`, 'error');
        return;
      }

      if (currentUser) {
        const row = btn.closest('.cart-row');
        row?.querySelectorAll('button').forEach((b) => (b.disabled = true));
        try {
          const updated = await apiFetch(`/api/cart/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ quantity: next }),
          });
          renderCart(updated);
          const countEl = document.getElementById('header-cart-count');
          if (countEl) countEl.textContent = String(updated.summary?.total_items || 0);
        } catch (err) {
          row?.querySelectorAll('button').forEach((b) => (b.disabled = false));
          showToast(err.message, 'error');
        }
      } else {
        const guest = getGuestCart();
        const target = guest.find((g) => Number(g.product_id) === id);
        if (target) target.quantity = next;
        saveGuestCart(guest);

        const nextItems = (cachedCartData?.items || []).map((it) =>
          Number(it.id) === id ? { ...it, quantity: next } : it
        );
        renderCart({ items: nextItems, summary: computeGuestSummary(nextItems) });
        await refreshCartCount(null);
      }
    });
  });

  root.querySelectorAll('[data-remove-id]').forEach((btn) => {
    btn.addEventListener('click', () => removeCartItem(Number(btn.dataset.removeId), btn));
  });

  document.getElementById('proceed-checkout-btn')?.addEventListener('click', () => {
    if (!currentUser) {
      window.location.href = '/login.html?redirect=/checkout.html';
    } else {
      window.location.href = '/checkout.html';
    }
  });
}

async function removeCartItem(id, triggerBtn = null) {
  if (triggerBtn?.dataset.busy === '1') return;
  const confirmed = await confirmDialog({
    title: 'Remove item from cart?',
    message: 'This product will be removed from your shopping bag.',
    confirmText: 'Remove',
    danger: true,
  });
  if (!confirmed) return;

  if (triggerBtn) {
    triggerBtn.dataset.busy = '1';
    triggerBtn.disabled = true;
  }

  if (currentUser) {
    try {
      const updated = await apiFetch(`/api/cart/${id}`, { method: 'DELETE' });
      renderCart(updated);
      const countEl = document.getElementById('header-cart-count');
      if (countEl) countEl.textContent = String(updated.summary?.total_items || 0);
      showToast('Item removed from cart.');
    } catch (err) {
      if (triggerBtn) {
        delete triggerBtn.dataset.busy;
        triggerBtn.disabled = false;
      }
      showToast(err.message, 'error');
    }
  } else {
    const filtered = getGuestCart().filter((g) => Number(g.product_id) !== id);
    saveGuestCart(filtered);
    const nextItems = (cachedCartData?.items || []).filter((it) => Number(it.id) !== id);
    renderCart({ items: nextItems, summary: computeGuestSummary(nextItems) });
    await refreshCartCount(null);
    showToast('Item removed from cart.');
  }
}

async function loadAndRender() {
  try {
    const data = currentUser ? await apiFetch('/api/cart') : await loadGuestCartDetails();
    renderCart(data);
  } catch (err) {
    document.getElementById('cart-root').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function boot() {
  currentUser = await initStorefrontPage();
  await loadAndRender();
}

boot();
