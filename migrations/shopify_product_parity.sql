-- =============================================================================
-- Mary Humphrey Wear — Shopify-Style Products, Variants & Metafields Migration
-- Run in Supabase Dashboard -> SQL Editor (100% safe & non-destructive)
-- =============================================================================

-- 1. Metafield Definitions (Shopify "Custom Data" schema)
CREATE TABLE IF NOT EXISTS public.metafield_definitions (
    id          BIGSERIAL PRIMARY KEY,
    owner_type  TEXT NOT NULL DEFAULT 'product',
    namespace   TEXT NOT NULL DEFAULT 'custom',
    key         TEXT NOT NULL,
    name        TEXT NOT NULL,
    value_type  TEXT NOT NULL DEFAULT 'single_line_text_field',
    description TEXT DEFAULT '',
    sort_order  INT DEFAULT 0,
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (owner_type, namespace, key)
);

-- Seed starter metafield definition: Material / Fabric
INSERT INTO public.metafield_definitions (owner_type, namespace, key, name, value_type, description, sort_order)
VALUES (
    'product',
    'custom',
    'material',
    'Material / Fabric',
    'single_line_text_field',
    'Fabric composition or material (e.g. 100% Cotton Ankara Wax Print)',
    0
)
ON CONFLICT (owner_type, namespace, key) DO NOTHING;

-- 2. Ensure metafields table exists with unique constraint for upserts
CREATE TABLE IF NOT EXISTS public.metafields (
    id          BIGSERIAL PRIMARY KEY,
    owner_type  TEXT NOT NULL DEFAULT 'product',
    owner_id    BIGINT NOT NULL,
    namespace   TEXT NOT NULL DEFAULT 'custom',
    key         TEXT NOT NULL,
    value       TEXT NOT NULL,
    value_type  TEXT DEFAULT 'single_line_text_field',
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    updated_at  TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (owner_type, owner_id, namespace, key)
);

CREATE INDEX IF NOT EXISTS idx_metafields_owner ON public.metafields (owner_type, owner_id);

-- 3. Ensure product_variants table & indexes exist for Size × Colour stock matrix
CREATE TABLE IF NOT EXISTS public.product_variants (
    id               BIGSERIAL PRIMARY KEY,
    product_id       BIGINT REFERENCES public.products(id) ON DELETE CASCADE,
    title            TEXT NOT NULL,
    option1          TEXT,
    option2          TEXT,
    option3          TEXT,
    sku              TEXT UNIQUE,
    price            NUMERIC(10,2),
    compare_at_price NUMERIC(10,2),
    stock            INT DEFAULT 0,
    image            TEXT,
    created_at       TIMESTAMPTZ DEFAULT NOW(),
    updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);

-- 4. Row Level Security (public read on storefront metadata, admin-only write)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

ALTER TABLE public.metafield_definitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS metafield_definitions_public_read ON public.metafield_definitions;
DROP POLICY IF EXISTS metafield_definitions_admin_all ON public.metafield_definitions;
CREATE POLICY metafield_definitions_public_read ON public.metafield_definitions
    FOR SELECT USING (true);
CREATE POLICY metafield_definitions_admin_all ON public.metafield_definitions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.metafields ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS metafields_admin_only ON public.metafields;
DROP POLICY IF EXISTS metafields_public_read ON public.metafields;
DROP POLICY IF EXISTS metafields_admin_all ON public.metafields;
CREATE POLICY metafields_public_read ON public.metafields
    FOR SELECT USING (owner_type = 'product');
CREATE POLICY metafields_admin_all ON public.metafields
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_variants_public_read ON public.product_variants;
DROP POLICY IF EXISTS product_variants_admin_write ON public.product_variants;
DROP POLICY IF EXISTS product_variants_admin_all ON public.product_variants;
CREATE POLICY product_variants_public_read ON public.product_variants
    FOR SELECT USING (true);
CREATE POLICY product_variants_admin_all ON public.product_variants
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
