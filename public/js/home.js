import { apiFetch, attachImageFallback, escapeHtml, getCatalogMetadata, safeImageUrl, showToast } from './api.js';
import { initStorefrontPage, renderProductCard } from './layout.js';

const COLLECTION_TITLES = {
  featured: 'Featured Products',
  trending: 'Trending Now',
  bestseller: 'Best Sellers',
  newest: 'New Arrivals',
  offers: 'Special Offers',
};

let collectionController = null;

async function loadCategories() {
  const grid = document.getElementById('home-categories-grid');
  if (!grid) return;

  try {
    const data = await getCatalogMetadata();
    const categories = data.categories || [];
    if (categories.length === 0) {
      grid.innerHTML = '<p style="color:var(--text-muted);">No categories available yet.</p>';
      return;
    }

    grid.innerHTML = categories
      .map(
        (cat) => `
      <a href="/products.html?category=${encodeURIComponent(cat.slug)}" class="category-card">
        <div class="category-thumb">
          <img src="${escapeHtml(safeImageUrl(cat.image_url))}" alt="${escapeHtml(cat.name)}" referrerpolicy="no-referrer" data-fallback="1" loading="lazy" decoding="async" />
        </div>
        <div class="category-body">
          <h3 class="category-name">${escapeHtml(cat.name)}</h3>
          <span class="category-count tabular-nums">${cat.product_count} product${cat.product_count === 1 ? '' : 's'}</span>
        </div>
      </a>
    `
      )
      .join('');
    attachImageFallback(grid);
  } catch (err) {
    grid.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function loadCollection(key = 'featured') {
  const grid = document.getElementById('home-products-grid');
  const heading = document.getElementById('collection-heading');
  if (!grid) return;

  if (collectionController) {
    collectionController.abort();
  }
  collectionController = new AbortController();

  if (heading) heading.textContent = COLLECTION_TITLES[key] || 'Featured Products';
  grid.innerHTML = `
    <div class="skeleton" style="height:360px;"></div>
    <div class="skeleton" style="height:360px;"></div>
    <div class="skeleton" style="height:360px;"></div>
  `;

  const query = new URLSearchParams({ limit: '6' });
  if (key === 'featured') query.set('featured', 'true');
  else if (key === 'trending') query.set('trending', 'true');
  else if (key === 'bestseller') query.set('bestseller', 'true');
  else if (key === 'offers') query.set('offers', 'true');
  else query.set('sort', 'newest');

  try {
    const data = await apiFetch(`/api/products?${query.toString()}`, { signal: collectionController.signal });
    const products = data.products || [];
    grid.innerHTML = '';
    if (products.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>No products in this collection</h3><p>Explore our complete catalog to view all available items.</p></div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const product of products) {
      fragment.appendChild(renderProductCard(product));
    }
    grid.appendChild(fragment);
  } catch (err) {
    if (err.name === 'AbortError') return;
    grid.innerHTML = `<div class="alert alert-error" style="grid-column:1/-1;">${escapeHtml(err.message)}</div>`;
  }
}

function bindTabs() {
  const buttons = document.querySelectorAll('.tab-btn[data-collection]');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      loadCollection(btn.dataset.collection);
    });
  });
}

function bindNewsletter() {
  const form = document.getElementById('newsletter-form');
  const emailInput = document.getElementById('newsletter-email');
  if (!form || !emailInput) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();
    if (!email) return;

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const data = await apiFetch('/api/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      showToast(data.message || 'Subscribed to ShopEase.');
      emailInput.value = '';
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
}

async function boot() {
  await initStorefrontPage();
  bindTabs();
  bindNewsletter();
  await Promise.all([loadCategories(), loadCollection('featured')]);
}

boot();
