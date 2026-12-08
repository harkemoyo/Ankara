import ProductCard from './ProductCard.js';

export default class ProductGrid {
    constructor(el) {
        this.el = el;
        this.state = {
            loading: true,
            error: null,
            products: [],
            facets: {},
            pagination: null
        };
        this.collections = [];
        
        // Listen to global filter changes
        window.addEventListener('filter:changed', () => {
            this.fetchProducts();
        });

        // Listen for history popstate (browser back/forward)
        window.addEventListener('popstate', () => {
            this.fetchProducts();
        });

        // Listen for currency change to re-render prices
        window.addEventListener('currency:changed', () => {
            this.render();
        });
        
        // Listen for settings loaded (exchange rate) to re-render
        window.addEventListener('settings:loaded', () => {
            this.render();
        });

        this.init();
    }

    async init() {
        try {
            const res = await fetch('/api/collections');
            if (res.ok) {
                const data = await res.json();
                this.collections = data.collections || [];
            }
        } catch (e) {
            console.error('Failed to load collections metadata', e);
        }
        this.fetchProducts();
    }

    resolveCollectionHandle() {
        const pathParts = window.location.pathname.split('/').filter(Boolean);

        // 1. Resolve from /shop/:handle
        if (pathParts[0] === 'shop' && pathParts[1]) {
            return pathParts[1].replace('.html', '');
        }

        // 2. Resolve from any clean root handle (e.g. /menswear) as a tag-based collection
        const first = pathParts[0]?.replace('.html', '').toLowerCase() || '';
        if (first && !['shop', 'fabric', 'product', 'products', 'about', 'contact', 'sale'].includes(first)) {
            return first;
        }

        // 3. Fallback to ?collection= query parameter
        const params = new URLSearchParams(window.location.search);
        const handle = params.get('collection');
        if (handle) return handle;

        // 4. Fallback to sale page default
        if (window.location.pathname.includes('sale')) {
            return 'sale';
        }

        // 5. Default fallback to all
        return 'all';
    }

    async fetchProducts() {
        this.state.loading = true;
        this.state.error = null;
        this.render();

        try {
            const params = new URLSearchParams(window.location.search);
            const collectionHandle = this.resolveCollectionHandle();
            params.set('collection', collectionHandle);

            const response = await fetch(`/api/products?${params.toString()}`);
            if (!response.ok) throw new Error('Network response was not ok');

            const data = await response.json();
            this.state.products = data.products;
            this.state.facets = data.facets;
            this.state.pagination = data.pagination;
            
            // Update product count dynamically
            const countEl = document.querySelector('.product__count span');
            if (countEl && this.state.pagination) {
                const total = this.state.pagination.total;
                countEl.textContent = `${total} ${total === 1 ? 'product' : 'products'}`;
            }
            
            // Dispatch event to update filters with the new facet counts
            window.dispatchEvent(new CustomEvent('facets:updated', { detail: this.state.facets }));

            // Sync heading, page title and breadcrumbs
            this.updateTitleAndBreadcrumbs();
        } catch (error) {
            console.error('Error fetching products:', error);
            this.state.error = 'Failed to load products. Please try again.';
        } finally {
            this.state.loading = false;
            this.render();
        }
    }

    humanizeHandle(handle) {
        if (handle === 'nova' || handle === 'nova-collection') return 'Nova Collection';
        return handle
            .split(/[-_]/)
            .map(w => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
    }

    updateTitleAndBreadcrumbs() {
        const collectionHandle = this.resolveCollectionHandle();

        const titleEl = document.querySelector('.breadcrumb__title');
        const breadcrumbContentEl = document.querySelector('.breadcrumb--content');

        if (!titleEl || !breadcrumbContentEl) return;

        if (collectionHandle && collectionHandle !== 'all') {
            const collection = this.collections.find(c => c.handle === collectionHandle);
            const collectionTitle = collection ? collection.title : (collectionHandle === 'sale' ? 'Sale' : this.humanizeHandle(collectionHandle));

            // Update Page Heading
            titleEl.textContent = collectionTitle;

            // Update Document Title
            document.title = `${collectionTitle} – Mary Humphrey Wear`;

            // Update Breadcrumbs
            breadcrumbContentEl.innerHTML = `
                <li class="breadcrumb-item">
                    <a href="/">Home</a>
                </li>
                <div class="divider">/</div>
                <li class="breadcrumb-item">
                    <a href="/shop">Shop</a>
                </li>
                <div class="divider">/</div>
                <li class="breadcrumb-item active">${collectionTitle}</li>
            `;
        } else {
            document.title = 'Shop – Mary Humphrey Wear';
            breadcrumbContentEl.innerHTML = `
                <li class="breadcrumb-item">
                    <a href="/">Home</a>
                </li>
                <div class="divider">/</div>
                <li class="breadcrumb-item active">Shop</li>
            `;
        }
    }

    createEl(tag, classNames, attributes = {}, textContent = null) {
        const el = document.createElement(tag);
        if (classNames) el.className = classNames;
        for (const [key, value] of Object.entries(attributes)) {
            el.setAttribute(key, value);
        }
        if (textContent !== null) el.textContent = textContent;
        return el;
    }

    formatPrice(num) {
        if (window.AnkaraCurrency) {
            return window.AnkaraCurrency.convertAndFormat(num);
        }
        return parseFloat(num).toFixed(2);
    }

    renderSkeleton() {
        const skeletonCount = 8;
        const container = this.createEl('div', 'product-grid');
        for (let i = 0; i < skeletonCount; i++) {
            const card = this.createEl('article', 'product-card skeleton-card');
            const img = this.createEl('div', 'skeleton-img');
            const title = this.createEl('div', 'skeleton-text');
            const price = this.createEl('div', 'skeleton-text short');
            card.append(img, title, price);
            container.appendChild(card);
        }
        return container;
    }

    renderEmpty() {
        const collectionHandle = this.resolveCollectionHandle();
        const pathParts = window.location.pathname.split('/').filter(Boolean);
        const isKnownCollection = !collectionHandle ||
            collectionHandle === 'all' ||
            collectionHandle === 'sale' ||
            this.collections.some(c => c.handle === collectionHandle) ||
            (pathParts.length === 1 && !['shop','fabric','product','products','about','contact'].includes(pathParts[0]));

        const container = this.createEl('div', 'empty-state text-center');
        
        if (!isKnownCollection) {
            const msg = this.createEl('h3', '', {}, 'Collection Not Found');
            const sub = this.createEl('p', 'text-muted mt-2', {}, 'The collection you are looking for does not exist.');
            const btn = this.createEl('a', 'primary__btn mt-3', { href: '/shop' }, 'View All Products');
            container.append(msg, sub, btn);
        } else {
            const msg = this.createEl('h3', '', {}, 'No products match your filters');
            const btn = this.createEl('button', 'primary__btn mt-3', {}, 'Clear all filters');
            btn.addEventListener('click', () => {
                window.history.pushState({}, '', window.location.pathname);
                window.dispatchEvent(new Event('filter:changed'));
            });
            container.append(msg, btn);
        }

        return container;
    }

    renderError() {
        const container = this.createEl('div', 'error-state text-center');
        const msg = this.createEl('h3', 'text-danger', {}, this.state.error);
        const btn = this.createEl('button', 'primary__btn mt-3', {}, 'Retry');
        btn.addEventListener('click', () => this.fetchProducts());
        container.append(msg, btn);
        return container;
    }

    render() {
        this.el.innerHTML = ''; // Clear container

        if (this.state.loading) {
            this.el.appendChild(this.renderSkeleton());
            return;
        }

        if (this.state.error) {
            this.el.appendChild(this.renderError());
            const pg = document.getElementById('pagination-container');
            if (pg) { pg.innerHTML = ''; pg.style.display = 'none'; }
            return;
        }

        if (this.state.products.length === 0) {
            this.el.appendChild(this.renderEmpty());
            const pg = document.getElementById('pagination-container');
            if (pg) { pg.innerHTML = ''; pg.style.display = 'none'; }
            return;
        }

        this.state.products.forEach(product => {
            const cardComponent = new ProductCard(product);
            this.el.appendChild(cardComponent.render());
        });

        this.renderPagination();
    }

    getPageRange(current, total) {
        if (total <= 7) {
            return Array.from({ length: total }, (_, idx) => idx + 1);
        }
        const pages = [1];
        const start = Math.max(2, current - 1);
        const end = Math.min(total - 1, current + 1);
        if (start > 2) pages.push('...');
        for (let i = start; i <= end; i++) pages.push(i);
        if (end < total - 1) pages.push('...');
        pages.push(total);
        return pages;
    }

    renderPagination() {
        const container = document.getElementById('pagination-container');
        if (!container) return;

        container.innerHTML = '';

        const totalPages = Number(this.state.pagination?.totalPages) || 1;
        const page = Math.min(Math.max(Number(this.state.pagination?.page) || 1, 1), totalPages);
        const total = Number(this.state.pagination?.total) || 0;

        if (!this.state.pagination || totalPages <= 1) {
            container.style.display = 'none';
            return;
        }

        container.style.display = 'block';

        const nav = this.createEl('nav', 'pagination', { 'aria-label': 'Product pagination' });
        const ul = this.createEl('ul', 'pagination__wrapper');

        const isFirstPage = page <= 1;
        const isLastPage = page >= totalPages;

        // Prev Button
        const liPrev = this.createEl('li', 'pagination__list');
        const prevAttrs = {
            type: 'button',
            'aria-label': isFirstPage ? 'Previous page (unavailable on first page)' : `Go to page ${page - 1}`,
            title: isFirstPage ? 'You are on the first page' : `Previous page (Page ${page - 1})`
        };
        if (isFirstPage) {
            prevAttrs.disabled = '';
            prevAttrs['aria-disabled'] = 'true';
        }
        const aPrev = this.createEl(
            'button',
            `pagination__item pagination__item--arrow link${isFirstPage ? ' disabled' : ''}`,
            prevAttrs
        );
        aPrev.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg><span class="pagination__arrow-label">Prev</span>`;
        if (!isFirstPage) {
            aPrev.addEventListener('click', () => this.goToPage(page - 1));
        }
        liPrev.appendChild(aPrev);
        ul.appendChild(liPrev);

        // Page Numbers (with smart ellipsis)
        const pageItems = this.getPageRange(page, totalPages);
        pageItems.forEach(item => {
            const li = this.createEl('li', 'pagination__list');
            if (item === '...') {
                const dots = this.createEl('span', 'pagination__item pagination__item--ellipsis', { 'aria-hidden': 'true' }, '…');
                li.appendChild(dots);
            } else if (item === page) {
                const span = this.createEl(
                    'span',
                    'pagination__item pagination__item--current',
                    { 'aria-current': 'page', 'aria-label': `Current page, page ${item}` },
                    item.toString()
                );
                li.appendChild(span);
            } else {
                const a = this.createEl(
                    'button',
                    'pagination__item link',
                    { type: 'button', 'aria-label': `Go to page ${item}` },
                    item.toString()
                );
                a.addEventListener('click', () => this.goToPage(item));
                li.appendChild(a);
            }
            ul.appendChild(li);
        });

        // Next Button
        const liNext = this.createEl('li', 'pagination__list');
        const nextAttrs = {
            type: 'button',
            'aria-label': isLastPage ? 'Next page (unavailable on last page)' : `Go to page ${page + 1}`,
            title: isLastPage ? 'You are on the last page' : `Next page (Page ${page + 1})`
        };
        if (isLastPage) {
            nextAttrs.disabled = '';
            nextAttrs['aria-disabled'] = 'true';
        }
        const aNext = this.createEl(
            'button',
            `pagination__item pagination__item--arrow link${isLastPage ? ' disabled' : ''}`,
            nextAttrs
        );
        aNext.innerHTML = `<span class="pagination__arrow-label">Next</span><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
        if (!isLastPage) {
            aNext.addEventListener('click', () => this.goToPage(page + 1));
        }
        liNext.appendChild(aNext);
        ul.appendChild(liNext);

        nav.appendChild(ul);

        // Helpful status caption
        const perPage = 12;
        const startItem = total > 0 ? (page - 1) * perPage + 1 : 0;
        const endItem = Math.min(page * perPage, total);
        const summaryText = total > 0
            ? `Page ${page} of ${totalPages} · Showing ${startItem}–${endItem} of ${total} items`
            : `Page ${page} of ${totalPages}`;
        const summary = this.createEl('p', 'pagination__summary', {}, summaryText);
        nav.appendChild(summary);

        container.appendChild(nav);
    }

    goToPage(targetPage) {
        const currentPage = Number(this.state.pagination?.page) || 1;
        const totalPages = Number(this.state.pagination?.totalPages) || 1;
        const nextPage = Number(targetPage);
        if (!Number.isInteger(nextPage) || nextPage === currentPage || nextPage < 1 || nextPage > totalPages) {
            return;
        }
        const params = new URLSearchParams(window.location.search);
        if (nextPage === 1) {
            params.delete('page');
        } else {
            params.set('page', nextPage);
        }
        const qs = params.toString();
        const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        window.history.pushState({}, '', newUrl);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        this.fetchProducts();
    }
}
