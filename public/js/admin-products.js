import {
  apiFetch,
  confirmDialog,
  escapeHtml,
  formatINR,
  safeImageUrl,
  showToast,
  attachImageFallback,
} from './api.js';
import { initAdminPage } from './admin-layout.js';

async function loadCategoriesIntoSelect(selectEl) {
  if (!selectEl) return;
  const data = await apiFetch('/api/admin/categories');
  for (const cat of data.categories || []) {
    const opt = document.createElement('option');
    opt.value = String(cat.id);
    opt.textContent = cat.name;
    selectEl.appendChild(opt);
  }
}

async function initProductListPage() {
  const wrap = document.getElementById('adm-products-table-wrap');
  if (!wrap) return;

  await loadCategoriesIntoSelect(document.getElementById('adm-prod-cat'));

  async function loadTable() {
    const params = new URLSearchParams();
    const q = document.getElementById('adm-prod-q').value.trim();
    const category = document.getElementById('adm-prod-cat').value;
    const stock = document.getElementById('adm-prod-stock').value;
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (stock) params.set('stock', stock);

    try {
      const data = await apiFetch(`/api/admin/products?${params.toString()}`);
      const products = data.products || [];
      if (products.length === 0) {
        wrap.innerHTML = '<div class="empty-state" style="border:none;"><h3>No products match your filter</h3></div>';
        return;
      }

      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th class="num">Price</th>
              <th class="num">Stock</th>
              <th>Status</th>
              <th class="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${products
              .map(
                (p) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px;">
                    <img src="${escapeHtml(safeImageUrl(p.image_url))}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" data-fallback="1" style="width:44px;height:33px;object-fit:cover;border-radius:6px;background:var(--bg-subtle);" />
                    <div>
                      <div style="font-weight:600;">${escapeHtml(p.name)}</div>
                      <div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(p.brand)}</div>
                    </div>
                  </div>
                </td>
                <td class="mono">${escapeHtml(p.sku)}</td>
                <td>${escapeHtml(p.category_name)}</td>
                <td class="num">
                  ${p.discount_price !== null ? `<strong>${formatINR(p.discount_price)}</strong><br/><span style="font-size:0.76rem;color:var(--text-muted);text-decoration:line-through;">${formatINR(p.price)}</span>` : formatINR(p.price)}
                </td>
                <td class="num" style="color:${p.stock_quantity <= 10 ? 'var(--danger)' : 'inherit'};font-weight:600;">${p.stock_quantity}</td>
                <td style="color:${p.is_active ? 'var(--success)' : 'var(--text-muted)'};font-weight:600;">${p.is_active ? 'Active' : 'Archived'}</td>
                <td class="num">
                  <a href="/admin/edit-product.html?id=${p.id}" class="btn btn-secondary btn-sm">Edit</a>
                  <button type="button" class="btn btn-danger btn-sm" data-del-prod="${p.id}" data-prod-name="${escapeHtml(p.name)}">Delete</button>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;

      attachImageFallback(wrap);

      wrap.querySelectorAll('[data-del-prod]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: `Delete "${btn.dataset.prodName}"?`,
            message: 'Products without order history are permanently deleted; products with existing orders are safely archived.',
            confirmText: 'Delete Product',
            danger: true,
          });
          if (!ok) return;

          try {
            const res = await apiFetch(`/api/admin/products/${Number(btn.dataset.delProd)}`, { method: 'DELETE' });
            showToast(res.message);
            await loadTable();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="alert alert-error" style="margin:20px;">${escapeHtml(err.message)}</div>`;
    }
  }

  document.getElementById('adm-prod-filter').addEventListener('submit', (e) => {
    e.preventDefault();
    loadTable();
  });

  await loadTable();
}

async function initProductFormPage() {
  const form = document.getElementById('product-form');
  if (!form) return;

  const mode = form.dataset.mode;
  const catSelect = document.getElementById('p-cat');
  await loadCategoriesIntoSelect(catSelect);

  const productId = new URLSearchParams(window.location.search).get('id');
  if (mode === 'edit') {
    if (!productId) {
      window.location.href = '/admin/products.html';
      return;
    }
    try {
      const data = await apiFetch(`/api/admin/products/${encodeURIComponent(productId)}`);
      const p = data.product;
      document.getElementById('p-name').value = p.name;
      document.getElementById('p-brand').value = p.brand;
      document.getElementById('p-sku').value = p.sku;
      document.getElementById('p-cat').value = String(p.category_id);
      document.getElementById('p-rating').value = p.rating;
      document.getElementById('p-price').value = p.price;
      document.getElementById('p-discount').value = p.discount_price !== null ? p.discount_price : '';
      document.getElementById('p-stock').value = p.stock_quantity;
      document.getElementById('p-desc').value = p.description;
      document.getElementById('p-img-url').value = p.image_url;
      document.getElementById('p-specs').value = JSON.stringify(p.specifications || {}, null, 2);
      document.getElementById('p-featured').checked = p.is_featured;
      document.getElementById('p-trending').checked = p.is_trending;
      document.getElementById('p-bestseller').checked = p.is_bestseller;
      const activeBox = document.getElementById('p-active');
      if (activeBox) activeBox.checked = p.is_active;

      const preview = document.getElementById('edit-img-preview');
      if (preview) {
        preview.innerHTML = `<img src="${escapeHtml(safeImageUrl(p.image_url))}" alt="${escapeHtml(p.name)}" data-fallback="1" style="width:140px;height:105px;object-fit:cover;border-radius:8px;border:1px solid var(--border-color);" />`;
        attachImageFallback(preview);
      }
    } catch (err) {
      document.getElementById('prod-form-feedback').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fb = document.getElementById('prod-form-feedback');
    fb.innerHTML = '';

    const fd = new FormData();
    fd.append('name', document.getElementById('p-name').value.trim());
    fd.append('brand', document.getElementById('p-brand').value.trim());
    fd.append('sku', document.getElementById('p-sku').value.trim());
    fd.append('category_id', document.getElementById('p-cat').value);
    fd.append('rating', document.getElementById('p-rating').value);
    fd.append('price', document.getElementById('p-price').value);
    fd.append('discount_price', document.getElementById('p-discount').value);
    fd.append('stock_quantity', document.getElementById('p-stock').value);
    fd.append('description', document.getElementById('p-desc').value.trim());
    fd.append('image_url', document.getElementById('p-img-url').value.trim());
    fd.append('specifications', document.getElementById('p-specs').value.trim() || '{}');
    fd.append('is_featured', document.getElementById('p-featured').checked ? 'true' : 'false');
    fd.append('is_trending', document.getElementById('p-trending').checked ? 'true' : 'false');
    fd.append('is_bestseller', document.getElementById('p-bestseller').checked ? 'true' : 'false');
    const activeBox = document.getElementById('p-active');
    if (activeBox) {
      fd.append('is_active', activeBox.checked ? 'true' : 'false');
    }

    const fileInput = document.getElementById('p-file');
    if (fileInput?.files?.[0]) {
      fd.append('image_file', fileInput.files[0]);
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const endpoint = mode === 'edit' ? `/api/admin/products/${encodeURIComponent(productId)}` : '/api/admin/products';
      const method = mode === 'edit' ? 'PUT' : 'POST';
      const res = await apiFetch(endpoint, { method, body: fd });
      showToast(res.message);
      window.location.href = '/admin/products.html';
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

async function boot() {
  const isAdd = window.location.pathname.includes('add-product');
  const isEdit = window.location.pathname.includes('edit-product');
  const title = isAdd ? 'Add New Product' : isEdit ? 'Edit Product' : 'Product Management';

  const admin = await initAdminPage(title);
  if (!admin) return;

  await initProductListPage();
  await initProductFormPage();
}

boot();
