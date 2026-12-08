export default class QuickViewDrawer {
    constructor() {
        this.el = null;
        this.product = null;
        this.selectedColor = '';
        this.selectedSize = '';
        this.quantity = 1;

        // Global listener to trigger opening
        window.addEventListener('quickview:open', (e) => {
            this.open(e.detail.handle);
        });

        this.init();
    }

    init() {
        // Look for existing quickview panel
        let panel = document.querySelector('.js-quickview-panel');
        if (!panel) {
            // Create and append dynamically so it works on all pages
            panel = document.createElement('div');
            panel.className = 'offCanvas__quickview js-quickview-panel';
            document.body.appendChild(panel);
        }
        this.el = panel;
        this.renderEmpty();
    }

    renderEmpty() {
        this.el.innerHTML = `
            <div class="quickview__header">
                <h3 class="quickview__title">Choose options</h3>
                <button type="button" class="quickview__close--btn js-quickview-close" aria-label="close quickview">&times;</button>
            </div>
            <div class="quickview__body">
                <div class="quickview__loading">
                    Loading product options...
                </div>
            </div>
        `;

        const closeBtn = this.el.querySelector('.js-quickview-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => this.close());
        }
    }

    async open(handle) {
        this.renderEmpty();
        this.el.classList.add('open');
        document.body.classList.add('offCanvas__quickview_active');

        // Add backdrop overlay if not present
        let backdrop = document.getElementById('quickview-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.id = 'quickview-backdrop';
            backdrop.style = 'position:fixed; top:0; left:0; width:100%; height:100vh; background:rgba(0,0,0,0.5); z-index:9998; display:block;';
            backdrop.addEventListener('click', () => this.close());
            document.body.appendChild(backdrop);
        } else {
            backdrop.style.display = 'block';
        }

        try {
            const response = await fetch(`/api/products/${handle}`);
            if (!response.ok) throw new Error('Failed to fetch product details');
            this.product = await response.json();
            
            // Set defaults
            this.selectedColor = (this.product.colors && this.product.colors.length > 0) ? this.product.colors[0].label : '';
            this.selectedSize = (this.product.sizes && this.product.sizes.length > 0) ? this.product.sizes[0] : 'M';
            this.quantity = 1;

            this.renderProduct();
        } catch (error) {
            console.error('Error loading quickview:', error);
            const loadingEl = this.el.querySelector('.quickview__loading');
            if (loadingEl) loadingEl.textContent = 'Failed to load product details.';
        }
    }

    close() {
        this.el.classList.remove('open');
        document.body.classList.remove('offCanvas__quickview_active');
        const backdrop = document.getElementById('quickview-backdrop');
        if (backdrop) backdrop.style.display = 'none';
    }

    formatPrice(num) {
        if (window.AnkaraCurrency) {
            return window.AnkaraCurrency.convertAndFormat(num);
        }
        return parseFloat(num).toFixed(2);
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

    findVariant(size, color) {
        const variants = Array.isArray(this.product?.variants) ? this.product.variants : [];
        if (!variants.length) return null;
        const s = String(size || '').trim().toLowerCase();
        const c = String(color || '').trim().toLowerCase();
        return variants.find(v => {
            const parts = String(v.title || '').toLowerCase().split(/\s*\/\s*/).map(x => x.trim()).filter(Boolean);
            const tokens = new Set([String(v.option1 || '').toLowerCase(), String(v.option2 || '').toLowerCase(), ...parts].filter(Boolean));
            return (!s || tokens.has(s)) && (!c || tokens.has(c));
        }) || null;
    }

    getSelectionStock() {
        const product = this.product;
        if (!product) return { available: false, maxStock: 0, variant: null };
        const variants = Array.isArray(product.variants) ? product.variants : [];
        if (variants.length > 0) {
            const matched = this.findVariant(this.selectedSize, this.selectedColor);
            if (matched) {
                const stock = Math.max(0, parseInt(matched.stock, 10) || 0);
                return { available: stock > 0, maxStock: stock, variant: matched };
            }
        }
        const inStock = product.in_stock !== false;
        const inv = parseInt(product.inventory_quantity, 10);
        const maxStock = Number.isFinite(inv) && inv > 0 ? inv : null;
        return { available: inStock, maxStock, variant: null };
    }

    renderProduct() {
        const product = this.product;
        this.el.innerHTML = '';

        const stockInfo = this.getSelectionStock();
        if (stockInfo.maxStock && this.quantity > stockInfo.maxStock) {
            this.quantity = Math.max(1, stockInfo.maxStock);
        }

        // 1. Header (Fixed top)
        const header = this.createEl('div', 'quickview__header');
        const titleHeader = this.createEl('h3', 'quickview__title', {}, 'Choose options');
        const closeBtn = this.createEl('button', 'quickview__close--btn js-quickview-close', {
            'type': 'button',
            'aria-label': 'close quickview'
        });
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', () => this.close());
        header.append(titleHeader, closeBtn);

        // 2. Scrollable Body Container
        const body = this.createEl('div', 'quickview__body');

        // Product Summary (Image + Details)
        const infoWrap = this.createEl('div', 'quickview__product-info');
        const imgWrap = this.createEl('div', 'quickview__img-wrap');

        const activeColorObj = product.colors ? product.colors.find(c => c.label === this.selectedColor) : null;
        const mainImageUrl = (activeColorObj && activeColorObj.image) || (product.images && product.images.length > 0 ? product.images[0] : 'assets/placeholder.webp');

        const img = this.createEl('img', 'quickview__img', {
            src: mainImageUrl,
            alt: product.title
        });
        imgWrap.appendChild(img);

        const details = this.createEl('div', 'quickview__details');
        const brand = this.createEl('div', 'quickview__brand-label', {}, product.vendor || 'MARY HUMPHREY');
        const productTitle = this.createEl('div', 'quickview__product-title', {}, product.title);

        const priceWrap = this.createEl('div', 'quickview__price-wrap');
        const priceSpan = this.createEl('span', 'quickview__price', {}, this.formatPrice(product.price));
        const viewDetailsLink = this.createEl('a', 'quickview__details-link', {
            href: `/product/${product.handle}${this.selectedColor ? `?color=${encodeURIComponent(this.selectedColor)}` : ''}`
        }, 'View details');
        priceWrap.append(priceSpan, viewDetailsLink);

        const stockLine = this.createEl('div', 'quickview__stock-line', {
            style: `margin-top:0.6rem;font-size:1.25rem;font-weight:600;color:${!stockInfo.available ? '#b91c1c' : (stockInfo.maxStock && stockInfo.maxStock <= 5 ? '#b45309' : '#15803d')};`
        }, !stockInfo.available ? 'Sold out' : (stockInfo.maxStock && stockInfo.maxStock <= 5 ? `Only ${stockInfo.maxStock} left in stock` : 'In stock'));

        details.append(brand, productTitle, priceWrap, stockLine);
        infoWrap.append(imgWrap, details);

        // Color Swatches (Fabric swatch image first, hex fallback second, gallery image last)
        const colorWrap = this.createEl('div', 'quickview__color-wrap', { style: 'margin-bottom: 2rem;' });
        const colorLabel = this.createEl('div', 'quickview__color-label', { style: 'font-size:1.4rem; color:var(--primary-color); font-weight:600; margin-bottom:1rem;' }, 'Colour: ');
        const colorVal = this.createEl('span', 'quickview__color-value', { style: 'font-weight:400; color:var(--foreground-sub-color);' }, this.selectedColor || 'As Shown');
        colorLabel.appendChild(colorVal);
        colorWrap.appendChild(colorLabel);

        if (product.colors && product.colors.length > 0) {
            const swatches = this.createEl('div', 'quickview__swatches', { style: 'display:flex; gap:1rem; flex-wrap:wrap;' });
            product.colors.forEach(color => {
                const isActive = color.label === this.selectedColor;
                const swatch = this.createEl('button', 'swatch-btn', {
                    'aria-label': color.label,
                    'aria-pressed': isActive ? 'true' : 'false',
                    'title': color.label,
                    'type': 'button',
                    'style': `width:3.8rem; height:3.8rem; border-radius:50%; overflow:hidden; border: 2px solid ${isActive ? 'var(--burgundy-color, #800020)' : 'var(--border-color, #ddd)'}; box-shadow: ${isActive ? '0 0 0 2px #fff, 0 0 0 4px #800020' : 'none'}; cursor: pointer; padding:0; background:${color.hex || 'none'}; transition: all 0.2s;`
                });

                if (color.swatch_image) {
                    const swatchImg = this.createEl('img', 'swatch-img', {
                        src: color.swatch_image,
                        alt: color.label,
                        style: 'width:100%; height:100%; object-fit:cover;'
                    });
                    swatch.appendChild(swatchImg);
                } else if (!color.hex) {
                    const swatchImg = this.createEl('img', 'swatch-img', {
                        src: color.image || mainImageUrl,
                        alt: color.label,
                        style: 'width:100%; height:100%; object-fit:cover;'
                    });
                    swatch.appendChild(swatchImg);
                }

                swatch.addEventListener('click', () => {
                    this.selectedColor = color.label;
                    this.quantity = 1;
                    this.renderProduct();
                });
                swatches.appendChild(swatch);
            });
            colorWrap.appendChild(swatches);
        }

        // Size Swatch Pills (with sold-out strikethrough per selected colour)
        const sizeWrap = this.createEl('div', 'quickview__size-wrap', { style: 'margin-bottom: 2rem;' });
        const sizeLabel = this.createEl('div', 'quickview__size-label', { style: 'font-size:1.4rem; color:var(--primary-color); font-weight:600; margin-bottom:1rem;' }, 'Size: ');
        const sizeVal = this.createEl('span', 'quickview__size-value', { style: 'font-weight:400; color:var(--foreground-sub-color);' }, this.selectedSize);
        sizeLabel.appendChild(sizeVal);
        sizeWrap.appendChild(sizeLabel);

        const sizePills = this.createEl('div', 'quickview__size-pills', { style: 'display:flex; gap:0.8rem; flex-wrap:wrap;' });
        const sizesList = (product.sizes && product.sizes.length > 0) ? product.sizes : ['S', 'M', 'L', 'XL'];
        sizesList.forEach(size => {
            const isActive = size === this.selectedSize;
            const vMatch = this.findVariant(size, this.selectedColor);
            const isSizeSoldOut = vMatch ? (parseInt(vMatch.stock, 10) || 0) <= 0 : product.in_stock === false;
            const pill = this.createEl('button', `quickview-size-pill${isSizeSoldOut ? ' is-sold-out' : ''}`, {
                'type': 'button',
                'title': isSizeSoldOut ? `${size} — Sold out` : size,
                'style': `min-width:4.2rem; height:4rem; padding:0 1.4rem; border-radius:4px; font-size:1.3rem; font-weight:600; cursor:pointer; transition:all 0.2s ease; border: 1.5px solid ${isActive ? 'var(--primary-color, #1a1a1a)' : '#ddd'}; background: ${isActive ? 'var(--primary-color, #1a1a1a)' : (isSizeSoldOut ? '#f5f5f5' : '#fff')}; color: ${isActive ? '#fff' : (isSizeSoldOut ? '#999' : '#333')}; text-decoration: ${isSizeSoldOut ? 'line-through' : 'none'}; opacity: ${isSizeSoldOut && !isActive ? '0.65' : '1'};`
            }, size);

            pill.addEventListener('click', () => {
                this.selectedSize = size;
                this.quantity = 1;
                this.renderProduct();
            });
            sizePills.appendChild(pill);
        });
        sizeWrap.appendChild(sizePills);

        // Quantity Selector
        const qtyWrap = this.createEl('div', 'quickview__qty-wrap', { style: 'margin-bottom: 2.5rem;' });
        const qtyLabel = this.createEl('div', 'quickview__qty-label', { style: 'font-size:1.4rem; color:var(--primary-color); font-weight:600; margin-bottom:1rem;' }, 'Quantity:');

        const qtySelector = this.createEl('div', 'quickview__qty-selector', { style: 'display:inline-flex; align-items:center; border:1px solid var(--border-color, #ddd); border-radius:4px; background:#fff; overflow:hidden;' });

        const minusBtn = this.createEl('button', 'qty-btn qty-minus', { type: 'button', style: 'width:3.6rem; height:3.6rem; border:none; background:#f8f8f8; font-size:1.6rem; cursor:pointer;' });
        minusBtn.innerHTML = '&minus;';
        minusBtn.addEventListener('click', () => {
            if (this.quantity > 1) {
                this.quantity--;
                qtyInput.value = this.quantity;
            }
        });

        const qtyInput = this.createEl('input', 'qty-input', {
            type: 'text',
            value: this.quantity,
            readonly: true,
            style: 'width:4rem; text-align:center; border:none; font-size:1.4rem; font-weight:600; color:var(--primary-color); outline:none;'
        });

        const plusBtn = this.createEl('button', 'qty-btn qty-plus', { type: 'button', style: 'width:3.6rem; height:3.6rem; border:none; background:#f8f8f8; font-size:1.6rem; cursor:pointer;' });
        plusBtn.innerHTML = '+';
        plusBtn.addEventListener('click', () => {
            if (stockInfo.maxStock && this.quantity >= stockInfo.maxStock) return;
            this.quantity++;
            qtyInput.value = this.quantity;
        });

        qtySelector.append(minusBtn, qtyInput, plusBtn);
        qtyWrap.append(qtyLabel, qtySelector);

        // Brand Action Buttons (Matching site primary styling)
        const actionsWrap = this.createEl('div', 'quickview__actions', { style: 'display:flex; flex-direction:column; gap:1.2rem; margin-top:2rem;' });

        const addToCartBtn = this.createEl('button', 'quickview__btn quickview__btn--cart', {
            type: 'button',
            ...(stockInfo.available ? {} : { disabled: '' }),
            style: `width:100%; padding:1.6rem; background:${stockInfo.available ? 'var(--primary-color, #1a1a1a)' : '#ccc'}; color:${stockInfo.available ? '#fff' : '#666'}; font-size:1.3rem; letter-spacing:0.15em; text-transform:uppercase; font-weight:600; border:none; border-radius:4px; cursor:${stockInfo.available ? 'pointer' : 'not-allowed'}; transition:all 0.3s ease;`
        }, stockInfo.available ? 'ADD TO BAG' : 'SOLD OUT');

        if (stockInfo.available) {
            addToCartBtn.addEventListener('click', () => {
                window.dispatchEvent(new CustomEvent('cart:add', {
                    detail: {
                        id: product.handle,
                        title: product.title,
                        price: product.price,
                        image: mainImageUrl,
                        qty: this.quantity,
                        size: this.selectedSize,
                        color: this.selectedColor,
                        variantId: stockInfo.variant?.id || null,
                        maxStock: stockInfo.maxStock
                    }
                }));
                this.close();
            });
        }

        const buyNowBtn = this.createEl('button', 'quickview__btn quickview__btn--buy', {
            type: 'button',
            ...(stockInfo.available ? {} : { disabled: '' }),
            style: `width:100%; padding:1.6rem; background:${stockInfo.available ? 'var(--bg-black-color, #800020)' : '#e5e5e5'}; color:${stockInfo.available ? '#fff' : '#888'}; font-size:1.3rem; letter-spacing:0.15em; text-transform:uppercase; font-weight:600; border:none; border-radius:4px; cursor:${stockInfo.available ? 'pointer' : 'not-allowed'}; transition:all 0.3s ease;`
        }, stockInfo.available ? 'BUY IT NOW' : 'UNAVAILABLE');

        if (stockInfo.available) {
            buyNowBtn.addEventListener('click', () => {
                window.dispatchEvent(new CustomEvent('cart:add', {
                    detail: {
                        id: product.handle,
                        title: product.title,
                        price: product.price,
                        image: mainImageUrl,
                        qty: this.quantity,
                        size: this.selectedSize,
                        color: this.selectedColor,
                        variantId: stockInfo.variant?.id || null,
                        maxStock: stockInfo.maxStock
                    }
                }));
                setTimeout(() => {
                    window.location.href = '/checkout';
                }, 100);
            });
        }

        actionsWrap.append(addToCartBtn, buyNowBtn);

        // Append to Body
        body.append(infoWrap, colorWrap, sizeWrap, qtyWrap, actionsWrap);

        // Append Header and Body to drawer container
        this.el.append(header, body);
    }
}
