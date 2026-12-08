const { supabaseAnon, supabaseAdmin } = require('../config/supabase');
const fs = require('fs');
const path = require('path');

const THEME_FILE = path.join(__dirname, '..', '..', 'data', 'theme-sections.json');

const DEFAULT_METAFIELD_DEFINITIONS = [
    {
        id: 'def-custom-material',
        owner_type: 'product',
        namespace: 'custom',
        key: 'material',
        name: 'Material / Fabric',
        value_type: 'single_line_text_field',
        description: 'Fabric composition or material (e.g. 100% Cotton Ankara Wax Print)',
        sort_order: 0
    }
];

function isPubliclyActiveProduct(p) {
    if (!p) return false;
    const st = String(p.status || 'active').toLowerCase().trim();
    return st !== 'draft' && st !== 'archived';
}

function computeProductStockState(product, variants = []) {
    const validVariants = Array.isArray(variants) ? variants : [];
    if (validVariants.length > 0) {
        const totalVariantStock = validVariants.reduce((sum, v) => sum + Math.max(0, parseInt(v.stock, 10) || 0), 0);
        return {
            in_stock: product.in_stock === false ? false : totalVariantStock > 0,
            inventory_quantity: totalVariantStock,
            has_variants: true
        };
    }
    const rawQty = product.inventory_quantity !== null && product.inventory_quantity !== undefined
        ? parseInt(product.inventory_quantity, 10)
        : null;
    return {
        in_stock: product.in_stock !== false,
        inventory_quantity: Number.isFinite(rawQty) ? rawQty : null,
        has_variants: false
    };
}

class ProductService {
    /**
     * Fetch products and compute facets dynamically based on filters.
     */
    async getProducts(filters = {}) {
        // Fast path for simple product_type + pagination (e.g. fabrics page)
        // This avoids pulling every row into memory just to slice the first few.
        if (filters.product_type && filters.limit) {
            const page = parseInt(filters.page) || 1;
            const limit = parseInt(filters.limit) || 12;
            const start = (page - 1) * limit;
            const end = start + limit - 1;
            const { data, count, error } = await supabaseAnon
                .from('products')
                .select('id,title,handle,price,compare_at_price,images,order_method,status,in_stock,inventory_quantity', { count: 'exact' })
                .eq('product_type', filters.product_type)
                .neq('status', 'draft')
                .neq('status', 'archived')
                .order('title', { ascending: true })
                .range(start, end);
            if (error) throw new Error(error.message);
            return {
                products: data || [],
                facets: { colors: [], sizes: [], vendor: [], availability: [] },
                pagination: {
                    total: count || 0,
                    page,
                    totalPages: Math.ceil((count || 0) / limit) || 1
                }
            };
        }

        let query = supabaseAnon.from('products').select('*');

        // We fetch all products and perform collection filtering in memory to support tag-based and sale collections robustly.

        // Filter by product_type if specified
        if (filters.product_type) {
            query = query.eq('product_type', filters.product_type);
        } else if (filters.collection && filters.collection.toLowerCase() === 'fabrics') {
            query = query.eq('product_type', 'fabric');
        } else {
            query = query.neq('product_type', 'fabric');
        }

        let { data: rawProducts, error } = await query;
        if (error) throw new Error(error.message);

        // Strictly hide draft and archived products from storefront listings
        let allProducts = (rawProducts || []).filter(isPubliclyActiveProduct);

        // Hydrate variant stock summary so cards & availability facets stay accurate
        const productIds = allProducts.map(p => p.id).filter(Boolean);
        const variantsByProduct = new Map();
        if (productIds.length > 0) {
            try {
                const { data: allVariants } = await supabaseAnon
                    .from('product_variants')
                    .select('id,product_id,title,option1,option2,stock,sku,image')
                    .in('product_id', productIds);
                for (const v of (allVariants || [])) {
                    if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
                    variantsByProduct.get(v.product_id).push(v);
                }
            } catch (_) { /* product_variants optional */ }
        }

        allProducts = allProducts.map(p => {
            const pVariants = variantsByProduct.get(p.id) || [];
            const stockState = computeProductStockState(p, pVariants);
            return {
                ...p,
                in_stock: stockState.in_stock,
                inventory_quantity: stockState.inventory_quantity,
                variants: pVariants
            };
        });

        // Robust image extractor
        const getFirstImg = (p) => {
            if (!p) return '';
            if (Array.isArray(p.images) && p.images.length > 0) return p.images[0];
            if (typeof p.images === 'string') {
                if (p.images.startsWith('[')) {
                    try {
                        const parsed = JSON.parse(p.images);
                        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
                    } catch (e) { }
                }
                return p.images;
            }
            return p.image || '';
        };



        // Normalize filters
        const appliedColors = filters.colors ? (Array.isArray(filters.colors) ? filters.colors : [filters.colors]) : [];
        const appliedSizes = filters.sizes ? (Array.isArray(filters.sizes) ? filters.sizes : [filters.sizes]) : [];
        const appliedVendors = filters.vendor ? (Array.isArray(filters.vendor) ? filters.vendor : [filters.vendor]) : [];
        const appliedAvailability = filters.availability ? (Array.isArray(filters.availability) ? filters.availability : [filters.availability]) : [];
        const minPrice = filters.priceGte ? parseFloat(filters.priceGte) : 0;
        const maxPrice = filters.priceLte ? parseFloat(filters.priceLte) : Infinity;

        // Helper to check if a product passes a specific filter
        const passesColor = (p) => {
            if (appliedColors.length === 0) return true;
            if (!p.colors || !Array.isArray(p.colors)) return false;
            return p.colors.some(c => appliedColors.includes(c.label));
        };
        const passesSize = (p) => {
            if (appliedSizes.length === 0) return true;
            if (!p.sizes || !Array.isArray(p.sizes)) return false;
            return p.sizes.some(s => appliedSizes.includes(s));
        };
        const passesVendor = (p) => {
            if (appliedVendors.length === 0) return true;
            return appliedVendors.includes(p.vendor);
        };
        const passesAvailability = (p) => {
            if (appliedAvailability.length === 0) return true;
            const status = p.in_stock ? 'in_stock' : 'out_of_stock';
            return appliedAvailability.includes(status);
        };
        const passesPrice = (p) => {
            return p.price >= minPrice && p.price <= maxPrice;
        };
        const passesSearch = (p) => {
            if (!filters.q) return true;
            const search = filters.q.toLowerCase().trim();
            const title = (p.title || '').toLowerCase();
            const desc = (p.description || '').toLowerCase();
            return title.includes(search) || desc.includes(search);
        };

        const passesCollection = (p) => {
            if (!filters.collection || filters.collection === 'all') return true;
            if (filters.collection === 'sale') {
                const price = parseFloat(p.price) || 0;
                const compareAt = parseFloat(p.compare_at_price) || 0;
                return compareAt > price && price > 0;
            }
            const colLower = filters.collection.toLowerCase();
            const pTags = (p.tags || []).map(t => t.toLowerCase());
            return (p.collection && p.collection.toLowerCase() === colLower) ||
                pTags.includes(colLower);
        };

        // Filter the final products list
        const filteredProducts = allProducts.filter(p =>
            passesCollection(p) &&
            passesColor(p) &&
            passesSize(p) &&
            passesVendor(p) &&
            passesAvailability(p) &&
            passesPrice(p) &&
            passesSearch(p)
        );

        // Sort
        if (filters.sort) {
            if (filters.sort === 'price_asc') filteredProducts.sort((a, b) => a.price - b.price);
            if (filters.sort === 'price_desc') filteredProducts.sort((a, b) => b.price - a.price);
            // newness could rely on id or created_at
            if (filters.sort === 'newest') filteredProducts.sort((a, b) => b.id - a.id);
        } else {
            // Default sort: alphabetical by title
            filteredProducts.sort((a, b) => a.title.localeCompare(b.title));
        }

        // Facet computation
        // Rule: When computing counts for a specific facet category (e.g. colors), 
        // we exclude the currently applied color filters, but keep all OTHER applied filters.
        const facets = {
            colors: {},
            sizes: {},
            vendor: {},
            availability: {
                in_stock: { value: 'in_stock', label: 'In Stock', count: 0 },
                out_of_stock: { value: 'out_of_stock', label: 'Out of Stock', count: 0 }
            }
        };

        allProducts.forEach(p => {
            // Check if product passes all filters EXCEPT the one we are aggregating
            const baseMatchesForColor = passesCollection(p) && passesSize(p) && passesVendor(p) && passesAvailability(p) && passesPrice(p) && passesSearch(p);
            const baseMatchesForSize = passesCollection(p) && passesColor(p) && passesVendor(p) && passesAvailability(p) && passesPrice(p) && passesSearch(p);
            const baseMatchesForVendor = passesCollection(p) && passesColor(p) && passesSize(p) && passesAvailability(p) && passesPrice(p) && passesSearch(p);
            const baseMatchesForAvailability = passesCollection(p) && passesColor(p) && passesSize(p) && passesVendor(p) && passesPrice(p) && passesSearch(p);

            if (baseMatchesForColor && Array.isArray(p.colors)) {
                p.colors.forEach(c => {
                    if (!facets.colors[c.label]) {
                        facets.colors[c.label] = {
                            value: c.label,
                            count: 0,
                            hex: c.hex || '',
                            swatch_image: c.swatch_image || '',
                            image: c.image || ''
                        };
                    }
                    facets.colors[c.label].count++;
                });
            }

            if (baseMatchesForSize && Array.isArray(p.sizes)) {
                p.sizes.forEach(s => {
                    if (!facets.sizes[s]) facets.sizes[s] = { value: s, count: 0 };
                    facets.sizes[s].count++;
                });
            }

            if (baseMatchesForVendor && p.vendor) {
                if (!facets.vendor[p.vendor]) facets.vendor[p.vendor] = { value: p.vendor, count: 0 };
                facets.vendor[p.vendor].count++;
            }

            if (baseMatchesForAvailability) {
                if (p.in_stock) {
                    facets.availability.in_stock.count++;
                } else {
                    facets.availability.out_of_stock.count++;
                }
            }
        });

        const page = parseInt(filters.page) || 1;
        const limit = 12;
        const total = filteredProducts.length;
        const totalPages = Math.ceil(total / limit) || 1;
        const startIndex = (page - 1) * limit;
        const endIndex = startIndex + limit;
        const paginatedProducts = filteredProducts.slice(startIndex, endIndex).map(p => {
            const price = parseFloat(p.price) || 0;
            const compareAt = parseFloat(p.compare_at_price) || 0;
            const discountPercent = (compareAt > price && price > 0)
                ? Math.round(((compareAt - price) / compareAt) * 100)
                : 0;
            return {
                ...p,
                discount_percent: (discountPercent > 0 && discountPercent < 100) ? discountPercent : 0
            };
        });

        // Convert facets maps to arrays
        return {
            products: paginatedProducts,
            facets: {
                colors: Object.values(facets.colors),
                sizes: Object.values(facets.sizes),
                vendor: Object.values(facets.vendor),
                availability: Object.values(facets.availability).filter(f => f.count > 0)
            },
            pagination: {
                total,
                page,
                totalPages
            }
        };
    }

    async getCollections() {
        const { data, error } = await supabaseAnon.from('collections').select('*').order('sort_order', { ascending: true });
        if (error) throw new Error(error.message);
        return data || [];
    }

    async getProductByHandle(handle, { includeDrafts = false } = {}) {
        const { data: product, error } = await supabaseAnon
            .from('products')
            .select('*')
            .eq('handle', handle)
            .maybeSingle();
        if (error) throw new Error(error.message);
        if (!product) return null;
        if (!includeDrafts && !isPubliclyActiveProduct(product)) {
            return null;
        }

        // Fetch variants and metafields in parallel
        const [variantsRes, metafields] = await Promise.all([
            supabaseAnon
                .from('product_variants')
                .select('*')
                .eq('product_id', product.id)
                .order('id', { ascending: true }),
            this.getProductMetafields(product.id).catch(() => [])
        ]);

        if (variantsRes.error) {
            console.error(`product_variants fetch failed for product ${product.id}:`, variantsRes.error.message);
        }
        const variants = variantsRes.data || [];
        const stockState = computeProductStockState(product, variants);

        product.variants = variants;
        product.in_stock = stockState.in_stock;
        product.inventory_quantity = stockState.inventory_quantity;
        product.metafields = metafields;

        return product;
    }

    // ── Shopify-style Metafield Definitions & Product Values ────────────────
    async getMetafieldDefinitions() {
        try {
            const { data, error } = await supabaseAdmin
                .from('metafield_definitions')
                .select('*')
                .eq('owner_type', 'product')
                .order('sort_order', { ascending: true })
                .order('id', { ascending: true });
            if (!error && Array.isArray(data)) {
                return data.length > 0 ? data : DEFAULT_METAFIELD_DEFINITIONS;
            }
        } catch (_) { /* table may not be migrated yet; fallback to theme_sections */ }

        try {
            const theme = await this.getTheme();
            const stored = theme?.sections?.metafield_definitions?.settings?.definitions;
            if (Array.isArray(stored) && stored.length > 0) return stored;
        } catch (_) { /* ignore */ }

        return DEFAULT_METAFIELD_DEFINITIONS;
    }

    async saveMetafieldDefinition(input) {
        const name = String(input?.name || '').trim();
        if (!name) throw new Error('Metafield name is required');
        const key = String(input?.key || name)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 60);
        if (!key) throw new Error('Valid metafield key is required');

        const allowedTypes = new Set([
            'single_line_text_field',
            'multi_line_text_field',
            'number_integer',
            'boolean',
            'url',
            'list.single_line_text_field'
        ]);
        const value_type = allowedTypes.has(input?.value_type) ? input.value_type : 'single_line_text_field';
        const namespace = String(input?.namespace || 'custom').toLowerCase().replace(/[^a-z0-9_]+/g, '') || 'custom';
        const description = String(input?.description || '').trim().slice(0, 240);

        // Try dedicated table first
        try {
            const { data, error } = await supabaseAdmin
                .from('metafield_definitions')
                .upsert([{
                    owner_type: 'product',
                    namespace,
                    key,
                    name,
                    value_type,
                    description
                }], { onConflict: 'owner_type,namespace,key' })
                .select()
                .single();
            if (!error && data) return data;
        } catch (_) { /* fall back to theme_sections */ }

        // Fallback storage in theme_sections so feature works immediately before SQL migration
        const theme = await this.getTheme();
        if (!theme.sections) theme.sections = {};
        const existing = await this.getMetafieldDefinitions();
        const filtered = existing.filter(d => !(d.namespace === namespace && d.key === key));
        const record = {
            id: `def-${namespace}-${key}`,
            owner_type: 'product',
            namespace,
            key,
            name,
            value_type,
            description,
            sort_order: filtered.length
        };
        filtered.push(record);
        theme.sections.metafield_definitions = {
            type: 'metafield_definitions',
            enabled: true,
            settings: { definitions: filtered }
        };
        await this.updateTheme(theme);
        return record;
    }

    async deleteMetafieldDefinition(idOrKey) {
        const target = String(idOrKey || '').trim();
        if (!target) throw new Error('Definition ID is required');

        try {
            const isNumeric = /^\d+$/.test(target);
            const q = supabaseAdmin.from('metafield_definitions').delete();
            const { error } = isNumeric ? await q.eq('id', Number(target)) : await q.eq('key', target);
            if (!error) return { success: true };
        } catch (_) { /* fall back to theme_sections */ }

        const theme = await this.getTheme();
        const existing = await this.getMetafieldDefinitions();
        const next = existing.filter(d => String(d.id) !== target && d.key !== target);
        if (!theme.sections) theme.sections = {};
        theme.sections.metafield_definitions = {
            type: 'metafield_definitions',
            enabled: true,
            settings: { definitions: next }
        };
        await this.updateTheme(theme);
        return { success: true };
    }

    async getProductMetafields(productId) {
        const numericId = Number(productId);
        if (!Number.isInteger(numericId) || numericId <= 0) return [];

        const [defs, rowsRes] = await Promise.all([
            this.getMetafieldDefinitions(),
            supabaseAdmin
                .from('metafields')
                .select('*')
                .eq('owner_type', 'product')
                .eq('owner_id', numericId)
        ]);

        const rows = (!rowsRes.error && Array.isArray(rowsRes.data)) ? rowsRes.data : [];
        const defMap = new Map(defs.map(d => [`${d.namespace}.${d.key}`, d]));

        return rows
            .filter(r => r && r.value !== null && r.value !== undefined && String(r.value).trim() !== '')
            .map(r => {
                const def = defMap.get(`${r.namespace || 'custom'}.${r.key}`);
                return {
                    id: r.id,
                    namespace: r.namespace || 'custom',
                    key: r.key,
                    name: def ? def.name : r.key.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase()),
                    value: r.value,
                    value_type: r.value_type || (def ? def.value_type : 'single_line_text_field')
                };
            });
    }

    async saveProductMetafields(productId, entries) {
        const numericId = Number(productId);
        if (!Number.isInteger(numericId) || numericId <= 0) {
            throw new Error('Valid product ID is required');
        }
        const list = Array.isArray(entries) ? entries : [];
        const toUpsert = [];
        const toDeleteKeys = [];

        for (const item of list) {
            const namespace = String(item?.namespace || 'custom').trim() || 'custom';
            const key = String(item?.key || '').trim();
            if (!key) continue;
            const value = item?.value === null || item?.value === undefined ? '' : String(item.value).trim();
            if (value === '') {
                toDeleteKeys.push({ namespace, key });
            } else {
                toUpsert.push({
                    owner_type: 'product',
                    owner_id: numericId,
                    namespace,
                    key,
                    value,
                    value_type: item?.value_type || 'single_line_text_field'
                });
            }
        }

        if (toUpsert.length > 0) {
            const { error } = await supabaseAdmin
                .from('metafields')
                .upsert(toUpsert, { onConflict: 'owner_type,owner_id,namespace,key' });
            if (error) throw new Error('Failed to save metafields: ' + error.message);
        }

        for (const d of toDeleteKeys) {
            await supabaseAdmin
                .from('metafields')
                .delete()
                .eq('owner_type', 'product')
                .eq('owner_id', numericId)
                .eq('namespace', d.namespace)
                .eq('key', d.key);
        }

        return this.getProductMetafields(numericId);
    }

    async getTheme() {
        let fileTheme = { sections: {}, order: [] };
        try {
            const raw = fs.readFileSync(THEME_FILE, 'utf-8');
            fileTheme = JSON.parse(raw);
        } catch (e) {
            console.error('Failed to read theme-sections.json:', e.message);
        }

        try {
            // Try Supabase first (works on Vercel and locally)
            const { data, error } = await supabaseAdmin.from('settings').select('theme_sections').eq('id', 1).single();
            if (!error && data && data.theme_sections && Object.keys(data.theme_sections).length > 0) {
                const dbTheme = data.theme_sections;
                let changed = false;
                if (!dbTheme.sections) dbTheme.sections = {};
                if (!dbTheme.order) dbTheme.order = [];

                // Sync new keys from fileTheme
                if (fileTheme && fileTheme.order) {
                    for (const key of fileTheme.order) {
                        if (!dbTheme.sections[key]) {
                            dbTheme.sections[key] = fileTheme.sections[key];
                            changed = true;
                        }
                        if (!dbTheme.order.includes(key)) {
                            dbTheme.order.push(key);
                            changed = true;
                        }
                    }
                }

                // Always ensure footer social URLs are populated from fallback
                const fileSocial = fileTheme?.sections?.footer?.settings?.social;
                const dbSocial = dbTheme?.sections?.footer?.settings?.social;
                if (fileSocial) {
                    if (!dbSocial) {
                        dbTheme.sections.footer.settings.social = { ...fileSocial };
                        changed = true;
                    } else {
                        for (const [network, url] of Object.entries(fileSocial)) {
                            if (!dbSocial[network] || dbSocial[network].trim() === '') {
                                dbSocial[network] = url;
                                changed = true;
                            }
                        }
                    }
                }

                if (changed) {
                    console.log('Syncing new theme sections to database...');
                    await this.updateTheme(dbTheme);
                }
                return dbTheme;
            }
        } catch (e) {
            console.error('Supabase theme read failed, falling back to file:', e.message);
        }
        return fileTheme;
    }

    async updateTheme(themeSections) {
        // Write to Supabase (works on Vercel's read-only filesystem)
        const { data, error } = await supabaseAdmin
            .from('settings')
            .update({ theme_sections: themeSections, updated_at: new Date().toISOString() })
            .eq('id', 1)
            .select('theme_sections')
            .single();
        if (error) throw new Error('Failed to save theme to database: ' + error.message);
        if (!data || !data.theme_sections) {
            throw new Error('Theme settings row (id=1) was not updated in database');
        }

        const savedTheme = data.theme_sections;

        // Also sync to local file for local dev convenience (ignore errors on Vercel)
        try {
            fs.writeFileSync(THEME_FILE, JSON.stringify(savedTheme, null, 2), 'utf-8');
        } catch (e) {
            // Expected to fail on Vercel (read-only filesystem) — that's fine
        }
        return savedTheme;
    }

    async getSaleStats() {
        const { data, error } = await supabaseAnon
            .from('products')
            .select('id, compare_at_price, price, product_type, status')
            .gt('compare_at_price', 0);

        if (error) throw new Error(error.message);

        const saleProducts = [];
        const discountPercents = [];

        for (const p of (data || [])) {
            if (!isPubliclyActiveProduct(p)) continue;
            if ((p.product_type || '').toLowerCase() === 'fabric') continue;
            const price = parseFloat(p.price) || 0;
            const compareAt = parseFloat(p.compare_at_price) || 0;
            if (compareAt > price && price > 0) {
                const pct = Math.round(((compareAt - price) / compareAt) * 100);
                if (pct > 0 && pct < 100) {
                    saleProducts.push(p);
                    discountPercents.push(pct);
                } else {
                    saleProducts.push(p);
                    discountPercents.push(1);
                }
            }
        }

        const maxDiscountPercent = discountPercents.length > 0 ? Math.max(...discountPercents) : 0;
        const minDiscountPercent = discountPercents.length > 0 ? Math.min(...discountPercents) : 0;
        const avgDiscountPercent = discountPercents.length > 0
            ? Math.round(discountPercents.reduce((sum, v) => sum + v, 0) / discountPercents.length)
            : 0;

        return {
            hasSale: saleProducts.length > 0,
            saleCount: saleProducts.length,
            maxDiscountPercent,
            minDiscountPercent,
            avgDiscountPercent
        };
    }

    async hasSaleProducts() {
        const stats = await this.getSaleStats();
        return stats.hasSale;
    }
}

module.exports = new ProductService();
