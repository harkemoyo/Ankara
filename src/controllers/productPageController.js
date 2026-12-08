// src/controllers/productPageController.js
// Server-renders /product/:handle and /products/:handle with real per-product
// SEO tags, Open Graph / WhatsApp link previews, Canonical URL, Product JSON-LD,
// HTTP 404 for unknown/draft handles, and preloaded JSON for instant paint.

const fs = require('fs');
const path = require('path');
const productService = require('../services/productService');

const ROOT_DIR = path.join(__dirname, '..', '..');

function getSiteOrigin() {
    const raw = process.env.PUBLIC_SITE_URL || process.env.BASE_URL || 'https://maryhumphreywear.org';
    if (/localhost|127\.0\.0\.1/i.test(raw) && !process.env.PUBLIC_SITE_URL) {
        return 'https://maryhumphreywear.org';
    }
    return raw.replace(/\/+$/, '');
}

let cachedProductHtml = null;
let cached404Html = null;

function readTemplate(fileName) {
    const fullPath = path.join(ROOT_DIR, fileName);
    return fs.readFileSync(fullPath, 'utf-8');
}

function getProductTemplate() {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        if (!cachedProductHtml) cachedProductHtml = readTemplate('product.html');
        return cachedProductHtml;
    }
    return readTemplate('product.html');
}

function get404Template() {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        if (!cached404Html) cached404Html = readTemplate('404.html');
        return cached404Html;
    }
    return readTemplate('404.html');
}

function escapeAttr(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function toAbsoluteUrl(url, origin) {
    if (!url) return `${origin}/og-image.jpg`;
    const clean = String(url).trim();
    if (/^https?:\/\//i.test(clean)) return clean;
    return `${origin}/${clean.replace(/^\/+/, '')}`;
}

function safeInlineJson(obj) {
    return JSON.stringify(obj)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

async function renderProductPage(req, res) {
    const rawHandle = req.params.handle || req.query.handle || '';
    const handle = decodeURIComponent(String(rawHandle)).trim();

    if (!handle) {
        return res.status(404).type('html').send(get404Template());
    }

    try {
        const product = await productService.getProductByHandle(handle);
        if (!product) {
            return res.status(404).type('html').send(get404Template());
        }

        const pageTitle = (product.seo_title && product.seo_title.trim())
            ? product.seo_title.trim()
            : `${product.title} – Mary Humphrey Wear`;

        const rawDesc = (product.seo_description && product.seo_description.trim())
            ? product.seo_description.trim()
            : (product.description && product.description.trim())
                ? product.description.trim().replace(/\s+/g, ' ').slice(0, 160)
                : `Shop ${product.title} handcrafted in Nairobi by Mary Humphrey African Wear.`;

        const siteOrigin = getSiteOrigin();
        const canonicalUrl = `${siteOrigin}/product/${encodeURIComponent(product.handle)}`;
        const primaryImage = toAbsoluteUrl((Array.isArray(product.images) && product.images[0]) || '', siteOrigin);
        const allImages = (Array.isArray(product.images) && product.images.length > 0)
            ? product.images.map(u => toAbsoluteUrl(u, siteOrigin))
            : [primaryImage];

        const priceNum = parseFloat(product.price) || 0;
        const availability = product.in_stock === false
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock';

        const firstSku = (Array.isArray(product.variants) && product.variants[0]?.sku) || product.sku || product.handle;

        const jsonLd = {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.title,
            image: allImages,
            description: rawDesc,
            sku: firstSku,
            brand: {
                '@type': 'Brand',
                name: product.vendor || 'Mary Humphrey African Wear'
            },
            offers: {
                '@type': 'Offer',
                url: canonicalUrl,
                priceCurrency: 'KES',
                price: priceNum.toFixed(2),
                availability,
                itemCondition: 'https://schema.org/NewCondition'
            }
        };

        let html = getProductTemplate();

        // Replace static <title>, meta description, Open Graph & Twitter tags with real product metadata
        html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(pageTitle)}</title>`);
        html = html.replace(
            /<meta\s+content="[^"]*"\s+name="description"\s*\/?>/i,
            `<meta name="description" content="${escapeAttr(rawDesc)}" />`
        );
        html = html.replace(
            /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:title" content="${escapeAttr(pageTitle)}" />`
        );
        html = html.replace(
            /<meta\s+property="og:description"[\s\S]*?content="[^"]*"\s*\/?>/i,
            `<meta property="og:description" content="${escapeAttr(rawDesc)}" />`
        );
        html = html.replace(
            /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:image" content="${escapeAttr(primaryImage)}" />`
        );
        html = html.replace(
            /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`
        );
        html = html.replace(
            /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
            `<meta property="og:type" content="product" />`
        );
        html = html.replace(
            /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:title" content="${escapeAttr(pageTitle)}" />`
        );
        html = html.replace(
            /<meta\s+name="twitter:description"[\s\S]*?content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:description" content="${escapeAttr(rawDesc)}" />`
        );
        html = html.replace(
            /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
            `<meta name="twitter:image" content="${escapeAttr(primaryImage)}" />`
        );

        // Inject canonical URL, product price OG tags, structured JSON-LD, and preloaded product payload
        const headInjection = [
            `    <link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
            `    <meta property="product:price:amount" content="${priceNum.toFixed(2)}" />`,
            `    <meta property="product:price:currency" content="KES" />`,
            `    <script type="application/ld+json">${safeInlineJson(jsonLd)}</script>`,
            `    <script>window.__PRELOADED_PRODUCT__ = ${safeInlineJson(product)};</script>`
        ].join('\n');

        html = html.replace('</head>', `${headInjection}\n</head>`);

        res.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        return res.status(200).type('html').send(html);
    } catch (err) {
        console.error('[ProductPageSSR] Error rendering product:', handle, err.message);
        // Graceful fallback to static template if DB is transiently unavailable
        try {
            return res.status(200).type('html').send(getProductTemplate());
        } catch (_) {
            return res.status(500).send('Unable to load product page');
        }
    }
}

module.exports = { renderProductPage };
