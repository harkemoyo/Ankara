export default class ProductCard {
    constructor(product) {
        this.product = product;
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

    render() {
        const product = this.product;
        const card = this.createEl('article', 'product__card js-product-card', {
            'data-handle': product.handle
        });

        if (!product.in_stock) {
            card.classList.add('out-of-stock');
        }

        // 1. Thumbnail Wrap
        const thumbnailWrap = this.createEl('div', 'product__card--thumbnail');
        
        const thumbnailLink = this.createEl('a', 'product__card--thumbnail__link', {
            href: `/product/${product.handle}`
        });

        const validImages = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
        const primaryImage = validImages.length > 0 ? validImages[0] : 'assets/placeholder.webp';
        const hoverImage = validImages.length > 1 ? validImages[1] : primaryImage;

        const mainImg = this.createEl('img', 'product__card--thumbnail__img product__primary--img', {
            src: primaryImage,
            alt: product.title,
            loading: 'lazy'
        });
        const secondaryImg = this.createEl('img', 'product__card--thumbnail__img product__secondary--img', {
            src: hoverImage,
            alt: product.title,
            loading: 'lazy'
        });
        secondaryImg.onerror = () => {
            if (secondaryImg.src !== mainImg.src) {
                secondaryImg.src = primaryImage;
            }
        };

        thumbnailLink.append(mainImg, secondaryImg);
        thumbnailWrap.appendChild(thumbnailLink);

        // Badges — strictly for Sale items only (stock status is shown inside the product page)
        const isSalePage = window.location.pathname.includes('/sale') || window.location.pathname === '/sale' || window.location.pathname.endsWith('/sale') || window.location.search.includes('collection=sale');
        const priceNum = parseFloat(product.price) || 0;
        const compareAtNum = parseFloat(product.compare_at_price) || 0;
        const discountPct = Number(product.discount_percent) || ((compareAtNum > priceNum && priceNum > 0) ? Math.round(((compareAtNum - priceNum) / compareAtNum) * 100) : 0);
        const hasDiscount = discountPct > 0 && discountPct < 100;
        const invQty = (product.inventory_quantity !== null && product.inventory_quantity !== undefined) ? parseInt(product.inventory_quantity, 10) : null;

        if (hasDiscount) {
            const badge = this.createEl('span', 'product__card--badge sale-badge', {
                style: 'background-color: #ED1D24; color: #fff;'
            }, `-${discountPct}%`);
            thumbnailWrap.appendChild(badge);
        } else if (isSalePage) {
            const badge = this.createEl('span', 'product__card--badge sale-badge', {
                style: 'background-color: #ED1D24; color: #fff;'
            }, 'Sale');
            thumbnailWrap.appendChild(badge);
        }

        // Action overlay buttons on hover
        if (product.in_stock) {
            // Pick first in-stock variant when product uses size x colour variants
            const variants = Array.isArray(product.variants) ? product.variants : [];
            const firstInStockVar = variants.find(v => (parseInt(v.stock, 10) || 0) > 0) || null;
            const defaultSize = firstInStockVar?.option1 || (product.sizes && product.sizes.length > 0 ? product.sizes[0] : 'M');
            const defaultColor = firstInStockVar?.option2 || (product.colors && product.colors.length > 0 ? product.colors[0].label : '');
            const defaultMaxStock = firstInStockVar
                ? parseInt(firstInStockVar.stock, 10)
                : (invQty && invQty > 0 ? invQty : null);

            // Quick Add to Cart button
            const addBtn = this.createEl('button', 'product__card--action-btn js-cart-add-btn', {
                'type': 'button',
                'aria-label': 'Add to cart',
                'title': 'Add to Cart'
            });
            addBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"/></svg>`;
            addBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();

                window.dispatchEvent(new CustomEvent('cart:add', {
                    detail: {
                        id: product.handle,
                        title: product.title,
                        price: product.price,
                        image: firstInStockVar?.image || primaryImage,
                        qty: 1,
                        size: defaultSize,
                        color: defaultColor,
                        variantId: firstInStockVar?.id || null,
                        maxStock: defaultMaxStock
                    }
                }));
            });

            // Quick View button
            const quickBtn = this.createEl('button', 'product__card--action-btn js-quickview-btn', {
                'type': 'button',
                'aria-label': 'Quick view',
                'title': 'Quick View'
            });
            quickBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"/><circle cx="12" cy="12" r="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
            quickBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                window.dispatchEvent(new CustomEvent('quickview:open', {
                    detail: { handle: product.handle }
                }));
            });

            thumbnailWrap.append(addBtn, quickBtn);
        }

        // 2. Card Content (Grouped tightly for Gestalt Law of Proximity)
        const content = this.createEl('div', 'product__card--content');

        const titleLink = this.createEl('a', 'product__card--title-link', {
            href: `/product/${product.handle}`
        });
        const title = this.createEl('h3', 'product__card--title', {}, product.title);
        titleLink.appendChild(title);

        // Color Swatches (Shopify-style: dedicated fabric swatch image, else hex colour, else gallery photo)
        let swatchesContainer = null;
        if (product.colors && Array.isArray(product.colors) && product.colors.length > 0) {
            swatchesContainer = this.createEl('div', 'product-card__swatches');
            product.colors.forEach((color, index) => {
                const swatch = this.createEl('button', 'swatch-btn js-swatch-btn', {
                    'aria-label': color.label,
                    'aria-pressed': index === 0 ? 'true' : 'false',
                    'title': color.label,
                    'type': 'button'
                });

                const linkedPhotoUrl = color.image || color.swatch_image || primaryImage;
                if (color.swatch_image) {
                    const swatchImg = this.createEl('img', 'swatch-img', {
                        src: color.swatch_image,
                        alt: color.label
                    });
                    swatch.appendChild(swatchImg);
                } else if (color.hex) {
                    const dot = this.createEl('span', 'swatch-hex-dot', {
                        style: `display:block;width:100%;height:100%;border-radius:50%;background:${color.hex};`
                    });
                    swatch.appendChild(dot);
                } else {
                    const swatchImg = this.createEl('img', 'swatch-img', {
                        src: linkedPhotoUrl,
                        alt: color.label
                    });
                    swatch.appendChild(swatchImg);
                }

                swatch.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();

                    Array.from(swatchesContainer.children).forEach(btn => {
                        btn.setAttribute('aria-pressed', 'false');
                        btn.classList.remove('is-active');
                    });
                    swatch.setAttribute('aria-pressed', 'true');
                    swatch.classList.add('is-active');

                    mainImg.src = linkedPhotoUrl;
                    thumbnailLink.href = `/product/${product.handle}?color=${encodeURIComponent(color.label)}`;
                    titleLink.href = `/product/${product.handle}?color=${encodeURIComponent(color.label)}`;
                });

                if (index === 0) swatch.classList.add('is-active');
                swatchesContainer.appendChild(swatch);
            });
        }

        // Price Wrapper
        const priceWrapper = this.createEl('div', 'product__card--price');
        const currentPrice = this.createEl('span', 'current__price', {}, this.formatPrice(product.price));
        priceWrapper.appendChild(currentPrice);

        if (compareAtNum > priceNum) {
            const oldPrice = this.createEl('span', 'old__price', {}, this.formatPrice(product.compare_at_price));
            priceWrapper.appendChild(oldPrice);
        }

        content.append(titleLink);
        if (swatchesContainer) {
            content.appendChild(swatchesContainer);
        }
        content.appendChild(priceWrapper);

        card.append(thumbnailWrap, content);
        return card;
    }
}
