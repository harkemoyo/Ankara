// assets/storefront-api.js
// Fetches data from Supabase and renders storefront UI
// =============================================

// Global Filter & Sort State for the Shop Page
let filterState = {
    collection: 'all',
    productType: '',
    sizes: [],
    minPrice: 0,
    maxPrice: 250,
    sortBy: 'latest',
    search: ''
};

// Keep global settings synced once
window.addEventListener('settings:loaded', (e) => {
    if (e.detail) window.__ankaraSettings = e.detail;
});

function escapeInlineJs(str) {
    return String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function getWhatsAppNumber() {
    const settings = window.__ankaraSettings || {};
    return (settings.whatsapp || window.STORE_CONFIG?.WHATSAPP_NUMBER || window.WHATSAPP_NUMBER || '254715687280').replace(/\D/g, '');
}

function isWhatsAppEnabled() {
    const settings = window.__ankaraSettings || {};
    return settings.whatsapp_enabled !== false;
}

function buildTailorWhatsAppUrl(productName, selectedColor) {
    const phone = getWhatsAppNumber();
    let waMsg = `Hello Mary Humphrey African Wear! 👋\n\nI'd like to order the "${productName || 'this item'}" as Made-to-Measure (tailored to my exact measurements). Could you please guide me through the measurements and timeline?\n\nThank you!`;
    if (selectedColor) waMsg += `\nSelected Color: ${selectedColor}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(waMsg)}`;
}

// =============================================
// SHOP PAGE — Load and render product grid (AJAX filtering)
// =============================================
async function loadShopProducts() {
    const grid = document.querySelector('.shop-product-grid') || document.querySelector('.product-grid:not(#related-products-grid)');
    if (!grid) return;

    grid.innerHTML = '<p style="padding:2rem;text-align:center;">Loading products...</p>';

    let products = [];
    try {
        const params = new URLSearchParams();
        if (filterState.collection) params.set('collection', filterState.collection);
        if (filterState.sortBy) params.set('sort', filterState.sortBy);
        if (filterState.search) params.set('q', filterState.search);
        if (filterState.productType) params.set('product_type', filterState.productType);
        if (filterState.sizes && filterState.sizes.length > 0) params.set('sizes', filterState.sizes.join(','));
        if (filterState.minPrice) params.set('min_price', filterState.minPrice);
        if (filterState.maxPrice) params.set('max_price', filterState.maxPrice);

        // Handle sale page specifically if needed
        if (window.location.pathname.includes('/sale')) {
            params.set('collection', 'sale');
        }

        const res = await fetch(`/api/products?${params.toString()}`);
        if (res.ok) {
            const data = await res.json();
            products = data.products || [];
        }
    } catch (e) {
        console.error('Failed to load shop products via API:', e);
    }

    if (products.length === 0) {
        grid.innerHTML = '<div class="col-12 text-center" style="grid-column:1/-1;padding:3rem;"><p>No products found matching your filters.</p></div>';
        return;
    }
    grid.innerHTML = products.map((product) => {
        const primaryImage = (product.images && Array.isArray(product.images) && product.images[0]) ? product.images[0] : 'assets/DSC02676.jpg';
        const hoverImage = (product.images && Array.isArray(product.images) && product.images[1]) ? product.images[1] : primaryImage;
        const price = parseFloat(product.price);
        const isSalePage = window.location.pathname.includes('/sale') || window.location.pathname === '/sale' || window.location.pathname.endsWith('/sale') || window.location.search.includes('collection=sale');
        const comparePrice = (isSalePage && product.compare_at_price) ? parseFloat(product.compare_at_price) : null;
        let badgeHtml = '';
        if (isSalePage) {
            badgeHtml = `<span class="product__badge" style="top:10px; right:10px; left:auto; background:#ED1D24; color:#fff; width:auto; padding:0 8px; line-height:22px; height:22px; font-weight:600;">Sale</span>`;
        }
        const colors = product.colors || [];

        return `
        <article class="product__card clean-card" data-handle="${product.handle}">
            <div class="product__card--thumbnail clean-card-thumbnail">
                <a class="product__card--thumbnail__link display-block" href="/product/${product.handle}">
                    <img class="product__card--thumbnail__img product__primary--img" src="${primaryImage}" alt="${product.title}">
                    <img class="product__card--thumbnail__img product__secondary--img" src="${hoverImage}" alt="${product.title}">
                </a>
                ${badgeHtml}
                <a href="javascript:void(0)" class="clean-card-add" aria-label="Add to cart" onclick="quickAddToCart('${product.handle}', '${product.title.replace(/'/g, "\\'")}', ${product.price}, '${primaryImage}')">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"/></svg>
                </a>
            </div>
            <div class="product__card--content clean-card-content">
                <h3 class="product__card--title clean-title">
                    <a href="/product/${product.handle}">${product.title}</a>
                </h3>
                ${colors.length > 0 ? `
                <div class="card-color-swatches" style="display:flex;justify-content:center;gap:6px;margin:8px 0;">
                    ${colors.map((c, i) => {
                        const bgStyle = c.swatch_image
                            ? `background:url('${escapeInlineJs(c.swatch_image)}') center/cover no-repeat;`
                            : `background:${c.hex || '#800020'};`;
                        return `
                        <span 
                            class="card-swatch" 
                            title="${c.label}"
                            data-image="${c.image || ''}"
                            data-handle="${product.handle}"
                            style="width:18px;height:18px;border-radius:50%;${bgStyle}border:2px solid ${i === 0 ? '#1a1a1a' : '#ddd'};cursor:pointer;display:inline-block;"
                            onclick="swapCardImage(this, '${escapeInlineJs(c.image || '')}', '${product.handle}')"
                        ></span>`;
                    }).join('')}
                </div>` : ''}
                <div class="product__card--price clean-price" style="margin-top: 5px;">
                    <span class="current__price" data-raw-price="${product.price}">${window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(product.price) : price.toFixed(2)}</span>
                    ${comparePrice && product.compare_at_price ? `<span class="old__price" data-raw-price="${product.compare_at_price}" style="text-decoration:line-through;color:#999;margin-left:8px;">${window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(product.compare_at_price) : comparePrice.toFixed(2)}</span>` : ''}
                </div>
            </div>
        </article>`;
    }).join('');
}

// Swap image on product card when swatch is clicked
window.swapCardImage = function (swatchEl, imageSrc, handle) {
    const label = swatchEl.getAttribute('title');
    window.location.href = `/product/${handle}?color=${encodeURIComponent(label || '')}`;
};

// Quick add to cart from shop grid
window.quickAddToCart = function (handle, title, price, image) {
    if (typeof window.addToCart === 'function') {
        window.addToCart({
            id: handle,
            title: title,
            price: price,
            image: image,
            qty: 1,
            size: 'M'
        });
    }
};

// =============================================
// SHOP PAGE — Load collection tabs & sidebar categories
// =============================================
async function loadCollectionsData() {
    let collections = [];
    try {
        const res = await fetch('/api/collections');
        if (res.ok) {
            const data = await res.json();
            collections = data.collections || [];
        }
    } catch (e) {
        console.error('Failed to load collections via API:', e);
    }

    if (collections.length === 0) return;

    // Sort collections alphabetically
    collections.sort((a, b) => a.title.localeCompare(b.title));

    // 1. Populate top horizontal tabs
    const tabsContainer = document.getElementById('collection-tabs');
    if (tabsContainer) {
        tabsContainer.innerHTML = collections.map((c, i) => `
            <button
                class="collection-tab ${filterState.collection === c.handle ? 'active' : ''}"
                data-collection="${c.handle}"
                onclick="filterByCollection(this, '${c.handle}')"
                style="border:1px solid #ddd;background:${filterState.collection === c.handle ? '#1a1a1a' : '#fff'};color:${filterState.collection === c.handle ? '#fff' : '#333'};cursor:pointer;border-radius:2px;font-size:1.3rem;margin-right:8px;margin-bottom:8px;transition:all 0.2s;"
            >${c.title}</button>
        `).join('');
    }

    // 2. Populate sidebar categories menu
    const sidebarContainer = document.getElementById('sidebar-categories');
    if (sidebarContainer) {
        sidebarContainer.innerHTML = collections.map(c => `
            <li class="widget__categories--menu__list" style="margin-bottom:1rem;">
                <a href="javascript:void(0)"
                   onclick="filterByCollectionSidebar(this, '${c.handle}')"
                   style="font-size:1.4rem; color:${filterState.collection === c.handle ? '#1a1a1a' : '#555'}; font-weight:${filterState.collection === c.handle ? '600' : '400'}; text-decoration:none;"
                >
                   ${c.title}
                </a>
            </li>
        `).join('');
    }
}

window.filterByCollection = function (btn, collection) {
    filterState.collection = collection;

    // Sync top tabs UI
    document.querySelectorAll('.collection-tab').forEach(t => {
        t.style.background = '#fff';
        t.style.color = '#333';
    });
    if (btn) {
        btn.style.background = '#1a1a1a';
        btn.style.color = '#fff';
    }

    // Sync sidebar active links
    document.querySelectorAll('#sidebar-categories a').forEach(a => {
        a.style.color = '#555';
        a.style.fontWeight = '400';
    });
    const sidebarLink = Array.from(document.querySelectorAll('#sidebar-categories a')).find(a => a.textContent.trim() === (btn ? btn.textContent.trim() : ''));
    if (sidebarLink) {
        sidebarLink.style.color = '#1a1a1a';
        sidebarLink.style.fontWeight = '600';
    }

    const params = new URLSearchParams(window.location.search);
    if (collection && collection !== 'all') {
        params.set('collection', collection);
    } else {
        params.delete('collection');
    }
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.pushState({}, '', newUrl);
    window.dispatchEvent(new Event('filter:changed'));
};

window.filterByCollectionSidebar = function (linkEl, collection) {
    filterState.collection = collection;

    // Sync sidebar active links
    document.querySelectorAll('#sidebar-categories a').forEach(a => {
        a.style.color = '#555';
        a.style.fontWeight = '400';
    });
    if (linkEl) {
        linkEl.style.color = '#1a1a1a';
        linkEl.style.fontWeight = '600';
    }

    // Sync top tabs UI
    document.querySelectorAll('.collection-tab').forEach(t => {
        t.style.background = '#fff';
        t.style.color = '#333';
    });
    const topTab = Array.from(document.querySelectorAll('.collection-tab')).find(t => t.textContent.trim() === (linkEl ? linkEl.textContent.trim() : ''));
    if (topTab) {
        topTab.style.background = '#1a1a1a';
        topTab.style.color = '#fff';
    }

    const params = new URLSearchParams(window.location.search);
    if (collection && collection !== 'all') {
        params.set('collection', collection);
    } else {
        params.delete('collection');
    }
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.pushState({}, '', newUrl);
    window.dispatchEvent(new Event('filter:changed'));
};

// =============================================
// SHOP PAGE — Setup Event Listeners for Filters
// =============================================
function setupShopFilters() {
    // 1. Size Filters
    document.querySelectorAll('.size-filter').forEach(checkbox => {
        checkbox.addEventListener('change', () => {
            const checkedSizes = [];
            document.querySelectorAll('.size-filter:checked').forEach(cb => {
                checkedSizes.push(cb.value);
            });
            filterState.sizes = checkedSizes;
            loadShopProducts();
        });
    });

    // 2. Price Filter Form
    const priceForm = document.querySelector('.price__filter--form');
    if (priceForm) {
        priceForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const minInput = document.getElementById('Filter-Price-GTE2');
            const maxInput = document.getElementById('Filter-Price-LTE2');

            filterState.minPrice = minInput && minInput.value ? parseFloat(minInput.value) : 0;
            filterState.maxPrice = maxInput && maxInput.value ? parseFloat(maxInput.value) : 250;

            loadShopProducts();
        });
    }

    // 3. Sorting Dropdown
    const sortSelect = document.querySelector('.product__view--select');
    if (sortSelect) {
        sortSelect.addEventListener('change', (e) => {
            const val = e.target.value;
            let sortBy = 'newest';
            if (val === '1' || val === '2') {
                sortBy = 'newest';
            } else if (val === '3') {
                sortBy = 'popularity';
            } else if (val === '4') {
                sortBy = 'price_asc';
            } else if (val === '5') {
                sortBy = 'price_desc';
            }

            const params = new URLSearchParams(window.location.search);
            params.set('sort', sortBy);
            const newUrl = `${window.location.pathname}?${params.toString()}`;
            window.history.pushState({}, '', newUrl);
            window.dispatchEvent(new Event('filter:changed'));
        });

        // Add sorting options if they aren't fully in EJS/HTML
        if (sortSelect.options.length < 5) {
            const optPriceDesc = document.createElement('option');
            optPriceDesc.value = '5';
            optPriceDesc.textContent = 'Price: High to Low';
            sortSelect.appendChild(optPriceDesc);
            if (sortSelect.options[3]) {
                sortSelect.options[3].textContent = 'Price: Low to High';
            }
        }
    }
}

// =============================================
// VARIANT, STOCK, METAFIELD & RECENTLY VIEWED HELPERS
// =============================================
function escapeHtmlStr(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function findMatchingVariant(product, size, color) {
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    if (!variants.length) return null;
    const s = String(size || '').trim().toLowerCase();
    const c = String(color || '').trim().toLowerCase();

    return variants.find(v => {
        const opt1 = String(v.option1 || '').trim().toLowerCase();
        const opt2 = String(v.option2 || '').trim().toLowerCase();
        const parts = String(v.title || '').toLowerCase().split(/\s*\/\s*/).map(x => x.trim()).filter(Boolean);
        const tokens = new Set([opt1, opt2, ...parts].filter(Boolean));
        const sizeMatch = !s || s === 'made-to-measure' || tokens.has(s);
        const colorMatch = !c || tokens.has(c);
        return sizeMatch && colorMatch;
    }) || null;
}

function getSelectionStockState(product, size, color, isMadeToMeasure) {
    if (!product) return { available: false, maxStock: 0, variant: null, label: 'Sold out', statusClass: 'status-sold-out' };
    if (isMadeToMeasure) {
        return {
            available: true,
            maxStock: null,
            variant: null,
            label: 'Made-to-Measure — Custom tailored to order',
            statusClass: 'status-in-stock'
        };
    }

    const variants = Array.isArray(product.variants) ? product.variants : [];
    if (variants.length > 0) {
        const matched = findMatchingVariant(product, size, color);
        if (matched) {
            const stock = Math.max(0, parseInt(matched.stock, 10) || 0);
            if (stock <= 0) {
                return { available: false, maxStock: 0, variant: matched, label: 'Sold out in this option', statusClass: 'status-sold-out' };
            }
            if (stock <= 5) {
                return { available: true, maxStock: stock, variant: matched, label: `Only ${stock} left in stock`, statusClass: 'status-low-stock' };
            }
            return { available: true, maxStock: stock, variant: matched, label: 'In stock', statusClass: 'status-in-stock' };
        }
    }

    if (product.in_stock === false) {
        return { available: false, maxStock: 0, variant: null, label: 'Sold out', statusClass: 'status-sold-out' };
    }
    const invQty = parseInt(product.inventory_quantity, 10);
    if (Number.isFinite(invQty) && invQty > 0) {
        if (invQty <= 5) {
            return { available: true, maxStock: invQty, variant: null, label: `Only ${invQty} left in stock`, statusClass: 'status-low-stock' };
        }
        return { available: true, maxStock: invQty, variant: null, label: 'In stock', statusClass: 'status-in-stock' };
    }
    return { available: true, maxStock: null, variant: null, label: 'In stock', statusClass: 'status-in-stock' };
}

function syncProductUrlState(product, variant, colorLabel) {
    if (!product || !window.history || typeof window.history.replaceState !== 'function') return;
    try {
        const url = new URL(window.location.href);
        if (variant && variant.id) {
            url.searchParams.set('variant', String(variant.id));
            url.searchParams.delete('color');
        } else if (colorLabel) {
            url.searchParams.set('color', colorLabel);
            url.searchParams.delete('variant');
        }
        window.history.replaceState({}, '', url.pathname + url.search);
        const waShareEl = document.getElementById('product-share-whatsapp');
        if (waShareEl) {
            const shareText = `Check out ${product.title} from Mary Humphrey Wear: ${window.location.href}`;
            waShareEl.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
        }
    } catch (_) { /* ignore URL errors */ }
}

function updateProductVariantUI(updateUrl = true) {
    const product = window._currentProduct;
    if (!product) return;

    const selectedSize = window._selectedSize || '';
    const selectedColor = window._selectedColor || '';
    const isMtm = Boolean(window._madeToMeasure) || selectedSize === 'Made-to-Measure';
    const isFabricProduct = (product.product_type || '').toLowerCase() === 'fabric';
    const variants = Array.isArray(product.variants) ? product.variants : [];

    // 1. Mark sold-out sizes for the currently selected colour
    document.querySelectorAll('#size-options .size-btn:not(.size-btn--mtm)').forEach(btn => {
        const sz = btn.dataset.size || btn.textContent.trim();
        let soldOut = false;
        if (variants.length > 0) {
            const v = findMatchingVariant(product, sz, selectedColor);
            if (v) soldOut = (parseInt(v.stock, 10) || 0) <= 0;
        } else if (product.in_stock === false) {
            soldOut = true;
        }
        btn.classList.toggle('is-sold-out', soldOut);
        btn.title = soldOut ? `${sz} — Sold out` : `Select size ${sz}`;
    });

    // 2. Mark colours that are completely sold out across all standard sizes
    if (variants.length > 0) {
        document.querySelectorAll('#colour-options .swatch-btn').forEach(btn => {
            const colLabel = btn.getAttribute('aria-label') || btn.title || '';
            const colLower = colLabel.toLowerCase();
            const colVariants = variants.filter(v => {
                const opt2 = String(v.option2 || '').toLowerCase();
                const parts = String(v.title || '').toLowerCase().split(/\s*\/\s*/).map(x => x.trim());
                return opt2 === colLower || parts.includes(colLower);
            });
            const allOut = colVariants.length > 0 && colVariants.every(v => (parseInt(v.stock, 10) || 0) <= 0);
            btn.classList.toggle('is-sold-out', allOut);
        });
    }

    // 3. Resolve stock state for current selection
    const state = getSelectionStockState(product, selectedSize, selectedColor, isMtm);
    window._activeVariant = state.variant || null;
    window._activeMaxStock = state.maxStock;
    window._activeSelectionAvailable = state.available;

    // 4. Stock indicator badge
    const stockEl = document.getElementById('dyn-stock-status');
    if (stockEl) {
        let displayLabel = state.label;
        if (!state.available && !isFabricProduct) {
            displayLabel = `${state.label} — Made-to-Measure available`;
        }
        stockEl.className = `product-stock-status is-visible ${state.statusClass}`;
        stockEl.innerHTML = `<span class="product-stock-dot" aria-hidden="true"></span><span>${escapeHtmlStr(displayLabel)}</span>`;
    }

    // 5. Clamp quantity input to maxStock
    const qtyInput = document.getElementById('product-quantity-display');
    if (qtyInput && state.maxStock && !isMtm) {
        const curQty = parseInt(qtyInput.value, 10) || 1;
        if (curQty > state.maxStock) qtyInput.value = String(Math.max(1, state.maxStock));
    }

    // 6. Toggle Add to Bag / Buy It Now / Sticky buttons
    const addBtn = document.querySelector('.btn-add-to-cart');
    const buyBtn = document.querySelector('.btn-buy-now');
    const stickyBtn = document.querySelector('.sticky-add-btn');

    if (addBtn) {
        addBtn.disabled = !state.available;
        addBtn.textContent = state.available ? (isMtm ? 'Add Made-to-Measure to bag' : 'Add to bag') : 'Sold out';
    }
    if (buyBtn) {
        buyBtn.disabled = !state.available;
        buyBtn.textContent = state.available ? 'Buy it now' : 'Unavailable';
    }
    if (stickyBtn) {
        stickyBtn.disabled = !state.available;
        stickyBtn.textContent = state.available ? 'Add to Bag' : 'Sold Out';
    }

    // 7. Keep URL in sync with selected variant / colour
    if (updateUrl) {
        syncProductUrlState(product, state.variant, selectedColor);
    }
}

function recordRecentlyViewed(product) {
    if (!product || !product.handle) return;
    try {
        const key = 'mhw_recently_viewed';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        const entry = {
            handle: product.handle,
            title: product.title,
            price: product.price,
            compare_at_price: product.compare_at_price || null,
            image: (Array.isArray(product.images) && product.images[0]) || 'assets/DSC02676.jpg',
            hoverImage: (Array.isArray(product.images) && product.images[1]) || null,
            in_stock: product.in_stock !== false
        };
        const updated = [entry, ...existing.filter(x => x && x.handle !== product.handle)].slice(0, 8);
        localStorage.setItem(key, JSON.stringify(updated));
    } catch (_) { /* ignore storage errors */ }
}

function renderRecentlyViewed(currentHandle) {
    const section = document.getElementById('recently-viewed-section');
    const grid = document.getElementById('recently-viewed-grid');
    if (!section || !grid) return;
    try {
        const saved = JSON.parse(localStorage.getItem('mhw_recently_viewed') || '[]');
        const items = saved.filter(p => p && p.handle && p.handle !== currentHandle).slice(0, 4);
        if (!items.length) {
            section.style.display = 'none';
            return;
        }
        section.style.display = 'block';
        grid.innerHTML = items.map(p => {
            const hoverTag = p.hoverImage
                ? `<img class="product__card--thumbnail__img product__secondary--img" src="${escapeHtmlStr(p.hoverImage)}" alt="${escapeHtmlStr(p.title)}" loading="lazy">`
                : '';
            const priceStr = window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(p.price) : `KSh ${parseFloat(p.price || 0).toLocaleString()}`;
            return `
            <article class="product__card clean-card">
                <div class="product__card--thumbnail clean-card-thumbnail">
                    <a class="product__card--thumbnail__link display-block" href="/product/${encodeURIComponent(p.handle)}">
                        <img class="product__card--thumbnail__img product__primary--img" src="${escapeHtmlStr(p.image)}" alt="${escapeHtmlStr(p.title)}" loading="lazy">
                        ${hoverTag}
                    </a>
                </div>
                <div class="product__card--content clean-card-content">
                    <h3 class="product__card--title clean-title">
                        <a href="/product/${encodeURIComponent(p.handle)}">${escapeHtmlStr(p.title)}</a>
                    </h3>
                    <div class="product__card--price clean-price">
                        <span class="current__price" data-raw-price="${p.price}">${escapeHtmlStr(priceStr)}</span>
                    </div>
                </div>
            </article>`;
        }).join('');
    } catch (_) {
        section.style.display = 'none';
    }
}

function formatMetafieldValue(mf) {
    const raw = String(mf.value || '').trim();
    if (!raw) return '';
    if (mf.value_type === 'boolean') {
        return raw.toLowerCase() === 'true' ? 'Yes' : 'No';
    }
    if (mf.value_type === 'url' && /^https?:\/\//i.test(raw)) {
        return `<a href="${escapeHtmlStr(raw)}" target="_blank" rel="noopener noreferrer" style="color:#800020;text-decoration:underline;">${escapeHtmlStr(raw)}</a>`;
    }
    if (mf.value_type === 'multi_line_text_field') {
        return escapeHtmlStr(raw).replace(/\n/g, '<br>');
    }
    return escapeHtmlStr(raw);
}

// =============================================
// PRODUCT PAGE — Load single product details
// =============================================
async function loadProductDetails() {
    window.loadProductDetails = loadProductDetails;
    if (!document.getElementById('dyn-product-title')) return;

    const params = new URLSearchParams(window.location.search);
    let handle = params.get('handle');

    // Extract handle from pathname if clean URL like /product/:handle or /products/:handle is used
    if (!handle) {
        const pathSegments = window.location.pathname.split('/').filter(Boolean);
        const lastSeg = pathSegments[pathSegments.length - 1];
        if (lastSeg && lastSeg !== 'product.html' && lastSeg !== 'product' && lastSeg !== 'products') {
            handle = decodeURIComponent(lastSeg);
        }
    }

    let product = null;

    // 1. Use server-preloaded product immediately if available (zero extra round-trip)
    if (window.__PRELOADED_PRODUCT__ && (!handle || window.__PRELOADED_PRODUCT__.handle === handle)) {
        product = window.__PRELOADED_PRODUCT__;
    }

    // 2. Otherwise fetch from API by handle
    if (!product && handle) {
        try {
            const res = await fetch(`/api/products/${encodeURIComponent(handle)}`);
            if (res.ok) {
                product = await res.json();
            }
        } catch (e) {
            console.error('Failed to fetch product details via API:', e);
        }
    }

    // 3. Proper Shopify-style 404 state — never silently substitute a different product!
    if (!product) {
        document.title = 'Product Not Found – Mary Humphrey Wear';
        const wrapper = document.querySelector('.product__details--wrapper');
        if (wrapper) {
            wrapper.innerHTML = `
                <div class="product-not-found-state">
                    <h2>Product Not Found</h2>
                    <p>This piece may have sold out, been moved, or is no longer available.</p>
                    <a href="/shop" class="primary__btn" style="display:inline-flex;align-items:center;justify-content:center;padding:1.2rem 2.8rem;text-decoration:none;">Browse All Products</a>
                </div>`;
        }
        const bcActive = document.getElementById('dyn-product-title-bc-active');
        if (bcActive) bcActive.innerText = 'Not Found';
        const section = document.querySelector('.product__details--section');
        if (section) section.classList.remove('is-loading');
        return;
    }

    // Store product globally for add-to-cart
    window._currentProduct = product;
    window.dispatchEvent(new CustomEvent('productLoaded', { detail: product }));

    // Basic info & SEO title fallback
    document.title = product.seo_title || `${product.title} — Mary Humphrey Wear`;
    const titleEl = document.getElementById('dyn-product-title');
    if (titleEl) titleEl.innerText = product.title;
    const bcTitle = document.getElementById('dyn-product-title-bc');
    if (bcTitle) bcTitle.innerText = product.title;
    const bcActive = document.getElementById('dyn-product-title-bc-active');
    if (bcActive) bcActive.innerText = product.title;

    const renderPrice = () => {
        const priceNum = parseFloat(product.price) || 0;
        const compareNum = parseFloat(product.compare_at_price) || 0;
        const priceText = window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(priceNum) : `KSh ${priceNum.toLocaleString()}`;
        let html = `<span class="current-price-val">${priceText}</span>`;
        if (compareNum > priceNum && priceNum > 0) {
            const compareText = window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(compareNum) : `KSh ${compareNum.toLocaleString()}`;
            const pct = Math.round(((compareNum - priceNum) / compareNum) * 100);
            html += `<span class="compare-price-val">${compareText}</span>`;
            if (pct > 0 && pct < 100) {
                html += `<span class="product-sale-pill">-${pct}%</span>`;
            }
        }
        const priceBox = document.getElementById('dyn-product-price');
        if (priceBox) priceBox.innerHTML = html;

        // Also update sticky price
        const stickyPrice = document.getElementById('sticky-product-price');
        if (stickyPrice) stickyPrice.innerText = priceText;
    };
    renderPrice();
    window.addEventListener('currency:changed', renderPrice);
    window.addEventListener('settings:loaded', renderPrice);

    // Collection label above title (no Made to Measure badge)
    const badgeEl = document.getElementById('dyn-product-badge');
    if (badgeEl) {
        if (product.product_type || product.vendor) {
            badgeEl.textContent = product.product_type || product.vendor;
            badgeEl.style.display = 'block';
        } else {
            badgeEl.style.display = 'none';
        }
    }

    // Main image
    const mainImg = document.getElementById('dyn-product-image');
    if (mainImg && product.images && product.images.length > 0) {
        mainImg.src = product.images[0];
        mainImg.alt = product.title;
    }

    // Gallery thumbnails
    const gallery = document.getElementById('dyn-product-gallery');
    if (gallery && product.images) {
        gallery.innerHTML = product.images.map((img, i) => `
            <img 
                src="${img}" 
                alt="${escapeHtmlStr(product.title)} image ${i + 1}"
                class="${i === 0 ? 'active' : ''}"
                onclick="swapMainImage(this,'${escapeInlineJs(img)}')"
            >
        `).join('');
    }

    // Resolve initial ?variant= or ?color= or first in-stock variant
    const urlVariantId = params.get('variant');
    const urlColor = params.get('color');
    const variants = Array.isArray(product.variants) ? product.variants : [];
    let preselectedVariant = null;
    if (urlVariantId && variants.length) {
        preselectedVariant = variants.find(v => String(v.id) === String(urlVariantId)) || null;
    }
    if (!preselectedVariant && variants.length && !urlColor) {
        preselectedVariant = variants.find(v => (parseInt(v.stock, 10) || 0) > 0) || variants[0];
    }

    // Color swatches (Shopify-style: dedicated fabric swatch image first, hex colour fallback second)
    const colourContainer = document.getElementById('colour-options');
    const colourSection = colourContainer ? colourContainer.closest('.variant-section') : null;
    if (colourContainer && product.colors && product.colors.length > 0) {
        if (colourSection) colourSection.style.display = '';
        let initialColorIndex = 0;
        const targetColor = (preselectedVariant && preselectedVariant.option2) || urlColor;
        if (targetColor) {
            const foundIndex = product.colors.findIndex(c => c.label.toLowerCase() === String(targetColor).toLowerCase());
            if (foundIndex !== -1) initialColorIndex = foundIndex;
        }

        const fallbackImg = (product.images && product.images[0]) || '';
        colourContainer.innerHTML = product.colors.map((c, i) => {
            const linkedPhoto = c.image || c.swatch_image || fallbackImg;
            let swatchInner = '';
            if (c.swatch_image) {
                swatchInner = `<img src="${escapeHtmlStr(c.swatch_image)}" alt="${escapeHtmlStr(c.label)}" class="swatch-img">`;
            } else if (c.hex) {
                swatchInner = `<span class="swatch-hex-dot" style="background:${escapeHtmlStr(c.hex)};"></span>`;
            } else {
                swatchInner = `<img src="${escapeHtmlStr(linkedPhoto)}" alt="${escapeHtmlStr(c.label)}" class="swatch-img">`;
            }
            return `
            <button 
                type="button"
                class="swatch-btn ${i === initialColorIndex ? 'active' : ''}"
                aria-label="${escapeHtmlStr(c.label)}"
                aria-pressed="${i === initialColorIndex ? 'true' : 'false'}"
                onclick="selectColor(this,'${escapeInlineJs(linkedPhoto)}','${escapeInlineJs(c.label)}')"
                title="${escapeHtmlStr(c.label)}"
            >
                ${swatchInner}
            </button>`;
        }).join('');
        window._selectedColor = product.colors[initialColorIndex].label;

        // Update label text
        const activeLabel = document.getElementById('active-colour-label');
        if (activeLabel) activeLabel.innerText = product.colors[initialColorIndex].label;

        const stickyColor = document.getElementById('sticky-selection-color');
        if (stickyColor) stickyColor.innerText = `Colour: ${product.colors[initialColorIndex].label}`;

        // Ensure main image matches the selected color initially
        const initPhoto = product.colors[initialColorIndex].image;
        if (initPhoto) {
            const mainImgEl = document.getElementById('dyn-product-image');
            if (mainImgEl) mainImgEl.src = initPhoto;
        }
    } else if (colourSection) {
        colourSection.style.display = 'none';
        window._selectedColor = '';
    }

    // Reset made-to-measure state on product load
    const hasStandardSizes = Array.isArray(product.sizes) && product.sizes.length > 0;
    window._madeToMeasure = false;
    const initialSize = (preselectedVariant && preselectedVariant.option1 && hasStandardSizes && product.sizes.some(s => s.toLowerCase() === String(preselectedVariant.option1).toLowerCase()))
        ? product.sizes.find(s => s.toLowerCase() === String(preselectedVariant.option1).toLowerCase())
        : (hasStandardSizes ? product.sizes[0] : 'One Size');
    window._lastStandardSize = initialSize;
    const isFabricProduct = (product.product_type || '').toLowerCase() === 'fabric';

    // Size buttons
    const sizeContainer = document.getElementById('size-options');
    if (sizeContainer && (hasStandardSizes || !isFabricProduct)) {
        const standardBtns = hasStandardSizes ? product.sizes.map((size) => `
            <button 
                type="button"
                class="size-btn ${size === initialSize ? 'active' : ''}" 
                data-size="${escapeHtmlStr(size)}"
                onclick="selectSize(this,'${escapeInlineJs(size)}')"
            >${escapeHtmlStr(size)}</button>
        `).join('') : '';

        const mtmBtn = !isFabricProduct ? `
            <button
                type="button"
                class="size-btn size-btn--mtm ${!hasStandardSizes ? 'active' : ''}"
                data-size="Made-to-Measure"
                onclick="selectSize(this,'Made-to-Measure')"
                title="Custom tailored to your exact measurements"
            ><span class="mtm-pill-icon">✂</span> Made-to-Measure</button>
        ` : '';

        sizeContainer.innerHTML = standardBtns + mtmBtn;
        window._selectedSize = hasStandardSizes ? initialSize : 'Made-to-Measure';
        if (!hasStandardSizes && !isFabricProduct) {
            window._madeToMeasure = true;
        }

        // Update label text
        const activeSizeLabel = document.getElementById('active-size-label');
        if (activeSizeLabel) activeSizeLabel.innerText = window._selectedSize;

        const stickySize = document.getElementById('sticky-selection-size');
        if (stickySize) stickySize.innerText = `Size: ${window._selectedSize}`;
    }

    // Made-to-Measure Prominent Callout Card (visible on all garment products)
    const customCtaId = 'order-method-cta';
    document.getElementById(customCtaId)?.remove();

    if (!isFabricProduct) {
        const productName = product.title || 'this item';
        const selectedColor = window._selectedColor || '';
        const waUrl = buildTailorWhatsAppUrl(productName, selectedColor);

        const cta = document.createElement('div');
        cta.id = customCtaId;
        cta.className = `mtm-product-card${window._madeToMeasure ? ' is-active' : ''}`;
        cta.innerHTML = `
            <label class="mtm-product-card__header" for="made-to-measure-checkbox">
                <input type="checkbox" id="made-to-measure-checkbox" class="made-to-measure-checkbox" ${window._madeToMeasure ? 'checked' : ''} />
                <div class="mtm-product-card__copy">
                    <span class="mtm-product-card__badge">✂ We Do Made-to-Measure</span>
                    <strong class="mtm-product-card__title">Tailor this piece to my exact measurements</strong>
                    <small class="mtm-product-card__desc">Check this box for a custom bespoke fit — our Nairobi atelier will craft it to your body measurements.</small>
                </div>
            </label>
            <div class="mtm-product-card__actions">
                <button type="button" class="mtm-card-action-link" onclick="window.openMadeToMeasureModal && window.openMadeToMeasureModal()">
                    📏 How to Measure
                </button>
                <button type="button" class="mtm-card-action-link" onclick="window.openSizeGuide && window.openSizeGuide()">
                    📝 Enter Measurements
                </button>
                ${isWhatsAppEnabled() ? `<a id="mtm-card-wa-link" href="${waUrl}" target="_blank" rel="noopener noreferrer" class="mtm-card-action-link mtm-card-action-link--wa">💬 Ask Tailor</a>` : ''}
            </div>
        `;

        const buttonsContainer = document.querySelector('.buttons-container');
        if (buttonsContainer) buttonsContainer.before(cta);
        else if (sizeContainer) sizeContainer.after(cta);

        const checkbox = cta.querySelector('#made-to-measure-checkbox');
        if (checkbox) {
            checkbox.addEventListener('change', () => {
                const isChecked = checkbox.checked;
                window._madeToMeasure = isChecked;
                cta.classList.toggle('is-active', isChecked);

                const mtmPill = document.querySelector('.size-btn--mtm');
                if (isChecked) {
                    if (mtmPill) {
                        document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                        mtmPill.classList.add('active');
                    }
                    window._selectedSize = 'Made-to-Measure';
                    const activeSizeLabel = document.getElementById('active-size-label');
                    if (activeSizeLabel) activeSizeLabel.innerText = 'Made-to-Measure';
                    const stickySize = document.getElementById('sticky-selection-size');
                    if (stickySize) stickySize.innerText = 'Size: Made-to-Measure';
                } else {
                    const restoreSize = window._lastStandardSize || (hasStandardSizes ? product.sizes[0] : 'One Size');
                    const stdBtn = Array.from(document.querySelectorAll('.size-btn:not(.size-btn--mtm)')).find(b => b.dataset.size === restoreSize)
                        || document.querySelector('.size-btn:not(.size-btn--mtm)');
                    if (stdBtn) {
                        document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                        stdBtn.classList.add('active');
                    }
                    window._selectedSize = restoreSize;
                    const activeSizeLabel = document.getElementById('active-size-label');
                    if (activeSizeLabel) activeSizeLabel.innerText = restoreSize;
                    const stickySize = document.getElementById('sticky-selection-size');
                    if (stickySize) stickySize.innerText = `Size: ${restoreSize}`;
                }
                updateProductVariantUI(false);
            });
        }
    }

    // Apply initial variant stock badges, sold-out pills, and button states
    updateProductVariantUI(false);

    // Set sticky buy bar elements
    const stickyTitle = document.getElementById('sticky-product-title');
    if (stickyTitle) stickyTitle.innerText = product.title;

    const stickyImg = document.getElementById('sticky-product-img');
    if (stickyImg && product.images && product.images.length > 0) {
        stickyImg.src = product.images[0];
        stickyImg.alt = product.title;
    }

    // Populate Tab Panels (Description, Details + Metafields, Shipping)
    const tabDescription = document.getElementById('tab-description');
    if (tabDescription) {
        tabDescription.innerHTML = `
            <div>
                ${product.description ? `<p>${escapeHtmlStr(product.description).replace(/\n/g, '</p><p>')}</p>` : '<p>No description available.</p>'}
            </div>
        `;
    }

    const tabDetails = document.getElementById('tab-details');
    if (tabDetails) {
        const metafields = Array.isArray(product.metafields)
            ? product.metafields.filter(mf => mf && mf.value !== null && mf.value !== undefined && String(mf.value).trim() !== '')
            : [];

        let metafieldsHtml = '';
        if (metafields.length > 0) {
            metafieldsHtml = `
                <dl class="product-metafields-list">
                    ${metafields.map(mf => `
                        <div class="product-metafield-row">
                            <dt>${escapeHtmlStr(mf.name || mf.key)}</dt>
                            <dd>${formatMetafieldValue(mf)}</dd>
                        </div>
                    `).join('')}
                </dl>`;
        }

        const details = [];
        if (product.details && product.details.trim()) {
            product.details.trim().split(/\n/).map(line => line.trim()).filter(Boolean).forEach(line => {
                details.push(`<li style="margin-bottom:6px;">${escapeHtmlStr(line)}</li>`);
            });
        } else if (metafields.length === 0) {
            if (product.product_type) details.push(`<li><strong>Category:</strong> ${escapeHtmlStr(product.product_type)}</li>`);
            if (product.vendor) details.push(`<li><strong>Brand:</strong> ${escapeHtmlStr(product.vendor)}</li>`);
            if (product.sizes && product.sizes.length) details.push(`<li><strong>Available Sizes:</strong> ${escapeHtmlStr(product.sizes.join(', '))}</li>`);
            if (product.colors && product.colors.length) details.push(`<li><strong>Colours:</strong> ${escapeHtmlStr(product.colors.map(c => c.label).join(', '))}</li>`);
        }

        const listHtml = details.length > 0 ? `<ul>${details.join('')}</ul>` : '';
        tabDetails.innerHTML = (metafieldsHtml || listHtml)
            ? `${metafieldsHtml}${listHtml}`
            : '<p style="color:#777;">No additional product specifications listed.</p>';
    }

    // Load related products & recently viewed
    loadRelatedProducts(product);
    renderRecentlyViewed(product.handle);
    recordRecentlyViewed(product);

    // Setup Share & Social Links (WhatsApp share + Instagram, Facebook, TikTok)
    const waShareEl = document.getElementById('product-share-whatsapp');
    if (waShareEl) {
        const shareText = `Check out ${product.title} from Mary Humphrey Wear: ${window.location.href}`;
        waShareEl.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    }
    const defaultSocials = {
        instagram: 'https://www.instagram.com/maryhumphreywear?igsh=OWQyNW84cmpzeXNn',
        facebook: 'https://www.facebook.com/profile.php?id=100077341767677',
        tiktok: 'https://www.tiktok.com/@maryhumphreyafricanwear'
    };
    const liveSocials = window.ANKARA_SOCIAL || {};
    document.querySelectorAll('.product-share-box a[data-social]').forEach(link => {
        const key = link.dataset.social;
        const candidate = (liveSocials[key] && liveSocials[key] !== '#') ? liveSocials[key] : defaultSocials[key];
        if (candidate && candidate !== '#') {
            link.href = candidate;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
        } else {
            link.style.display = 'none';
        }
    });

    // Scroll listener for sticky buy bar
    window.addEventListener('scroll', () => {
        const buyBtn = document.querySelector('.product__card--btn');
        const stickyBar = document.getElementById('sticky-buy-bar');
        if (!buyBtn || !stickyBar) return;

        const buyBtnRect = buyBtn.getBoundingClientRect();
        if (buyBtnRect.bottom < 0) {
            stickyBar.classList.add('visible');
        } else {
            stickyBar.classList.remove('visible');
        }
    });

    // Remove skeleton loading state to reveal real product content
    const section = document.querySelector('.product__details--section');
    if (section) section.classList.remove('is-loading');
}

// Load related products from the same collection
async function loadRelatedProducts(product) {
    const grid = document.getElementById('related-products-grid');
    if (!grid) return;

    let items = [];
    try {
        // Fetch up to 5 products in the same collection
        if (product.collection) {
            const res = await fetch(`/api/products?collection=${encodeURIComponent(product.collection)}&limit=5`);
            if (res.ok) {
                const data = await res.json();
                items = (data.products || []).filter(p => p.id !== product.id).slice(0, 4);
            }
        }

        // If not enough items, fallback to fetching general products
        if (items.length < 4) {
            const res = await fetch(`/api/products?limit=5`);
            if (res.ok) {
                const data = await res.json();
                const fallbackItems = (data.products || []).filter(p => p.id !== product.id && !items.some(item => item.id === p.id));
                items = items.concat(fallbackItems).slice(0, 4);
            }
        }
    } catch (e) {
        console.error('Failed to load related products via API:', e);
    }

    if (items.length === 0) {
        grid.innerHTML = '<p style="text-align:center;color:#999;">No related products found.</p>';
        return;
    }

    grid.innerHTML = items.map(p => {
        const primaryImg = (p.images && p.images[0]) || 'assets/DSC02676.jpg';
        const hoverImg = (p.images && p.images[1]) || null;
        const hoverImgTag = hoverImg ? `<img class="product__card--thumbnail__img product__secondary--img" src="${hoverImg}" alt="${p.title}">` : '';
        const priceStr = window.AnkaraCurrency ? window.AnkaraCurrency.convertAndFormat(p.price) : `KSh ${parseFloat(p.price).toLocaleString()}`;
        return `
        <article class="product__card clean-card">
            <div class="product__card--thumbnail clean-card-thumbnail">
                <a class="product__card--thumbnail__link display-block" href="/product/${p.handle}">
                    <img class="product__card--thumbnail__img product__primary--img" src="${primaryImg}" alt="${p.title}">
                    ${hoverImgTag}
                </a>
            </div>
            <div class="product__card--content clean-card-content">
                <h3 class="product__card--title clean-title">
                    <a href="/product/${p.handle}">${p.title}</a>
                </h3>
                <div class="product__card--price clean-price">
                    <span class="current__price" data-raw-price="${p.price}">${priceStr}</span>
                </div>
            </div>
        </article>`;
    }).join('');
}

// Select a color swatch on product page
window.selectColor = function (btn, image, label) {
    window._selectedColor = label;
    if (typeof window.swapMainImage === 'function') {
        window.swapMainImage(null, image);
    }
    document.querySelectorAll('#colour-options .swatch-btn').forEach(s => {
        s.classList.remove('active');
        s.setAttribute('aria-pressed', 'false');
    });
    if (btn) {
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
    }

    // Update labels
    const activeLabel = document.getElementById('active-colour-label');
    if (activeLabel) activeLabel.innerText = label;

    const stickyColor = document.getElementById('sticky-selection-color');
    if (stickyColor) stickyColor.innerText = `Colour: ${label}`;

    // Keep Made-to-Measure WhatsApp tailor link updated with selected color
    const waLink = document.getElementById('mtm-card-wa-link');
    if (waLink && window._currentProduct) {
        waLink.href = buildTailorWhatsAppUrl(window._currentProduct.title, label);
    }

    // Refresh variant stock, sold-out size pills, and URL state
    updateProductVariantUI(true);
};

// Select a size on product page
window.selectSize = function (btn, size) {
    const isMtm = size === 'Made-to-Measure';
    window._selectedSize = size;
    window._madeToMeasure = isMtm;
    if (!isMtm) {
        window._lastStandardSize = size;
    }

    document.querySelectorAll('.size-btn').forEach(b => {
        b.classList.remove('active');
    });
    if (btn) {
        btn.classList.add('active');
    }

    // Sync Made-to-Measure callout card & checkbox
    const mtmCheckbox = document.getElementById('made-to-measure-checkbox');
    const mtmCard = document.getElementById('order-method-cta');
    if (mtmCheckbox) mtmCheckbox.checked = isMtm;
    if (mtmCard) mtmCard.classList.toggle('is-active', isMtm);

    // Update labels
    const activeSizeLabel = document.getElementById('active-size-label');
    if (activeSizeLabel) activeSizeLabel.innerText = size;

    const stickySize = document.getElementById('sticky-selection-size');
    if (stickySize) stickySize.innerText = `Size: ${size}`;
    updateProductVariantUI(true);
    window.dispatchEvent(new CustomEvent('sizeSelected', { detail: size }));
};

// Swap main product image
window.swapMainImage = function (thumbEl, src) {
    const mainImg = document.getElementById('dyn-product-image');
    if (mainImg) mainImg.src = src;
    const thumbs = Array.from(document.querySelectorAll('#dyn-product-gallery img'));
    thumbs.forEach((t, idx) => {
        t.classList.remove('active');
        if (thumbEl && t === thumbEl) {
            window._activeImageIndex = idx;
        } else if (!thumbEl && (t.src === src || t.getAttribute('src') === src)) {
            window._activeImageIndex = idx;
        }
    });
    if (thumbEl) {
        thumbEl.classList.add('active');
    } else {
        thumbs.forEach(t => {
            if (t.src && (t.src === src || t.getAttribute('src') === src)) {
                t.classList.add('active');
            }
        });
    }

    const stickyImg = document.getElementById('sticky-product-img');
    if (stickyImg) stickyImg.src = src;
};

// Shopify-style GLightbox Product Zoom Viewer (Exclusive to product detail page)
window.openProductZoom = function (e, indexOverride) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const product = window._currentProduct;
    let images = (product && product.images && product.images.length > 0) ? product.images : [];
    if (images.length === 0) {
        const mainImg = document.getElementById('dyn-product-image');
        if (mainImg && mainImg.src) images = [mainImg.src];
    }
    if (images.length === 0) return;

    let startIdx = 0;
    if (typeof indexOverride === 'number') {
        startIdx = indexOverride;
    } else if (typeof window._activeImageIndex === 'number') {
        startIdx = window._activeImageIndex;
    } else {
        const mainImg = document.getElementById('dyn-product-image');
        if (mainImg && mainImg.src) {
            const found = images.findIndex(img => img === mainImg.src || mainImg.src.includes(img));
            if (found !== -1) startIdx = found;
        }
    }
    if (startIdx < 0 || startIdx >= images.length) startIdx = 0;

    const elements = images.map((img) => ({
        href: img,
        type: 'image'
    }));

    if (typeof window.GLightbox === 'function') {
        if (window._productLightboxInstance && typeof window._productLightboxInstance.destroy === 'function') {
            try { window._productLightboxInstance.destroy(); } catch (err) { }
        }
        window._productLightboxInstance = window.GLightbox({
            elements: elements,
            startAt: startIdx,
            touchNavigation: true,
            loop: true,
            zoomable: true,
            draggable: true,
            openEffect: 'zoom',
            closeEffect: 'zoom',
            slideEffect: 'slide'
        });
        window._productLightboxInstance.open();
    }
};

// =============================================
// QUANTITY STEPPER (product page — respects variant/product stock cap)
// =============================================
window.changeQty = function (delta) {
    const input = document.getElementById('product-quantity-display');
    if (!input) return;
    let qty = parseInt(input.value, 10) || 1;
    const maxCap = (!window._madeToMeasure && window._activeMaxStock) ? window._activeMaxStock : 99;
    qty = Math.min(Math.max(1, qty + delta), maxCap);
    input.value = qty;
};

// =============================================
// ADD TO CART (overrides product.html's handler)
// =============================================
function buildActiveCartPayload(product) {
    const qtyInput = document.getElementById('product-quantity-display');
    const qty = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;
    const size = window._selectedSize || (product.sizes && product.sizes[0]) || 'M';
    const color = window._selectedColor || '';
    const madeToMeasure = Boolean(window._madeToMeasure) || size === 'Made-to-Measure';
    const colorObj = Array.isArray(product.colors)
        ? product.colors.find(c => c.label.toLowerCase() === color.toLowerCase())
        : null;
    const activeImg = (colorObj && colorObj.image) || (product.images && product.images[0]) || '';

    return {
        id: product.handle,
        title: product.title,
        price: product.price,
        image: activeImg,
        qty,
        size,
        color,
        variantId: window._activeVariant?.id || null,
        maxStock: madeToMeasure ? null : (window._activeMaxStock || null),
        madeToMeasure
    };
}

window.addProductToCart = function (e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const product = window._currentProduct;
    if (!product) return;
    if (window._activeSelectionAvailable === false) return;

    const payload = buildActiveCartPayload(product);

    if (typeof window.addToCart === 'function') {
        const btn = document.querySelector('[onclick*="addProductToCart"]');
        if (typeof window.simulateAdding === 'function') {
            window.simulateAdding(btn, () => {
                window.addToCart(payload);
            });
        } else {
            window.addToCart(payload);
        }
    }
};

window.buyProductNow = function (e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const product = window._currentProduct;
    if (!product) return;
    if (window._activeSelectionAvailable === false) return;

    const payload = buildActiveCartPayload(product);

    if (typeof window.addToCart === 'function') {
        window.addToCart(payload);
        window.location.href = '/checkout';
    }
};

function initStorefront() {
    // Shop page init
    if (document.querySelector('.shop-product-grid') || document.querySelector('[data-section="product-grid"]')) {
        const params = new URLSearchParams(window.location.search);
        const q = params.get('q');
        if (q) {
            filterState.search = q.trim();
            const breadcrumbTitle = document.querySelector('.breadcrumb__title');
            if (breadcrumbTitle) {
                breadcrumbTitle.textContent = `Search Results: "${q}"`;
            }
        }
        loadCollectionsData();
        setupShopFilters();
        loadShopProducts();
    }

    // Product page init
    if (document.getElementById('dyn-product-title')) {
        loadProductDetails();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStorefront);
} else {
    initStorefront();
}

// Live currency switching for grids
window.addEventListener('currency:changed', () => {
    if (document.querySelector('.shop-product-grid') || document.querySelector('[data-section="product-grid"]')) {
        loadShopProducts();
    }
});
