// src/services/paymentService.js
// Dedicated Paystack Payment Service, Verification, Idempotency & Volume Monitor
// ==============================================================================

const crypto = require('crypto');
const { supabaseAdmin } = require('../config/supabase');
const notificationService = require('./notificationService');

class PaymentService {
    constructor() {
        this.secretKey = process.env.PAYSTACK_SECRET_KEY;
        this.publicKey = process.env.PAYSTACK_PUBLIC_KEY;
        // In Paystack, webhooks are signed using the standard Secret Key
        this.webhookSecret = process.env.PAYSTACK_SECRET_KEY;
        this.warningThreshold = 445000; // KSh 445,000
        this.criticalThreshold = 480000; // KSh 480,000
    }

    /**
     * Verify Paystack Webhook HMAC SHA512 Signature (constant-time)
     */
    verifySignature(rawBody, headerSignature) {
        const secret = process.env.PAYSTACK_SECRET_KEY || this.webhookSecret;
        if (!secret || !headerSignature || typeof headerSignature !== 'string') return false;
        try {
            const payload = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody);
            const expectedHash = crypto
                .createHmac('sha512', secret)
                .update(payload)
                .digest('hex');
            const expectedBuf = Buffer.from(expectedHash, 'utf8');
            const receivedBuf = Buffer.from(headerSignature.trim().toLowerCase(), 'utf8');
            if (expectedBuf.length !== receivedBuf.length) return false;
            return crypto.timingSafeEqual(expectedBuf, receivedBuf);
        } catch (err) {
            console.error('[PaymentService] Signature verification error:', err.message);
            return false;
        }
    }

    /**
     * Process Paystack Webhook Event with Full Idempotency & Amount Verification
     */
    async handleWebhook(eventData, signature, rawBody) {
        // 1. Mandatory Signature Verification — reject missing or invalid signatures
        if (!signature || !this.verifySignature(rawBody || eventData, signature)) {
            const err = new Error('Unauthorized Paystack webhook signature');
            err.statusCode = 401;
            throw err;
        }

        const { event, data } = eventData || {};

        if (event !== 'charge.success') {
            console.log(`[PaymentService] Ignored non-charge event: ${event}`);
            return { success: true, ignored: true, event };
        }

        const reference = data?.reference;
        if (!reference) {
            console.error('[PaymentService] Webhook missing transaction reference');
            return { success: false, error: 'missing_reference' };
        }

        // 2. Fetch Existing Order from Supabase
        // References are unique per attempt (order_number + suffix), so resolve using
        // metadata.order_number first, then the stored payment_ref, then the raw
        // reference for older orders created before unique references were introduced.
        const metaOrderNumber = data?.metadata?.order_number;
        let order = null;
        let fetchErr = null;

        for (const [column, value] of [
            ['order_number', metaOrderNumber],
            ['payment_ref', reference],
            ['order_number', reference],
        ]) {
            if (!value) continue;
            const { data: found, error } = await supabaseAdmin
                .from('orders')
                .select('*, order_items(*)')
                .eq(column, value)
                .maybeSingle();
            if (error) fetchErr = error;
            if (found) {
                order = found;
                break;
            }
        }

        if (fetchErr || !order) {
            console.error(`[PaymentService] Order not found for reference: ${reference}`);
            return { success: false, error: 'order_not_found', reference };
        }

        // 3. Mandatory Idempotency Check
        // If order is already marked as paid, return HTTP 200 without duplicate actions
        if (order.status === 'paid') {
            console.log(`[PaymentService] Idempotency: Order #${reference} is already paid. Acknowledging.`);
            return { success: true, status: 'already_paid', reference };
        }

        // 4. Payment Amount Protection
        const paystackPaidAmount = (data.amount || 0) / 100;
        const expectedTotal = parseFloat(order.total);
        const tolerance = 0.50; // Currency conversion margin

        if (!Number.isFinite(paystackPaidAmount) || paystackPaidAmount <= 0 || !Number.isFinite(expectedTotal) || Math.abs(paystackPaidAmount - expectedTotal) > tolerance) {
            console.error(`[PaymentService] Amount mismatch for Order #${reference}: Paystack=${paystackPaidAmount}, Expected=${expectedTotal}`);
            await supabaseAdmin
                .from('orders')
                .update({
                    notes: `FLAGGED: Amount mismatch. Paystack paid: ${paystackPaidAmount}, Expected: ${expectedTotal}. Paystack ID: ${data.id}`
                })
                .eq('id', order.id);

            return { success: false, error: 'amount_mismatch', expectedTotal, paystackPaidAmount };
        }

        // 5. Update Existing Order to PAID
        const { error: updateErr } = await supabaseAdmin
            .from('orders')
            .update({
                status: 'paid',
                payment_provider: 'paystack',
                payment_ref: String(data.id || reference),
                paid_at: new Date().toISOString()
            })
            .eq('id', order.id);

        if (updateErr) {
            console.error(`[PaymentService] Failed to update order status to paid:`, updateErr);
            throw updateErr;
        }

        // 6. Safe Variant & Product Inventory Reduction
        if (order.order_items && Array.isArray(order.order_items)) {
            for (const item of order.order_items) {
                if (!item.product_handle && !item.product_id) continue;
                if (item.made_to_measure) continue; // Bespoke orders do not consume ready-made stock
                const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
                try {
                    const prodQuery = item.product_id
                        ? supabaseAdmin.from('products').select('id, handle, inventory_quantity, in_stock').eq('id', item.product_id).maybeSingle()
                        : supabaseAdmin.from('products').select('id, handle, inventory_quantity, in_stock').eq('handle', item.product_handle).maybeSingle();
                    const { data: prod } = await prodQuery;
                    if (!prod) continue;

                    // Try variant-level inventory decrement first
                    const { data: variants } = await supabaseAdmin
                        .from('product_variants')
                        .select('id, title, option1, option2, stock')
                        .eq('product_id', prod.id);

                    if (Array.isArray(variants) && variants.length > 0) {
                        const sizeLower = String(item.variant_size || '').trim().toLowerCase();
                        const colorLower = String(item.variant_color || '').trim().toLowerCase();
                        const matched = variants.find(v => {
                            const parts = String(v.title || '').toLowerCase().split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean);
                            const tokens = new Set([String(v.option1 || '').toLowerCase(), String(v.option2 || '').toLowerCase(), ...parts].filter(Boolean));
                            const sizeOk = !sizeLower || tokens.has(sizeLower);
                            const colorOk = !colorLower || tokens.has(colorLower);
                            return sizeOk && colorOk;
                        });

                        if (matched) {
                            const newVarStock = Math.max(0, (parseInt(matched.stock, 10) || 0) - qty);
                            await supabaseAdmin
                                .from('product_variants')
                                .update({ stock: newVarStock, updated_at: new Date().toISOString() })
                                .eq('id', matched.id);

                            // Sync total product inventory_quantity & in_stock from updated variants
                            const totalRemaining = variants.reduce((sum, v) => {
                                return sum + (v.id === matched.id ? newVarStock : Math.max(0, parseInt(v.stock, 10) || 0));
                            }, 0);
                            await supabaseAdmin
                                .from('products')
                                .update({ inventory_quantity: totalRemaining, in_stock: totalRemaining > 0 })
                                .eq('id', prod.id);
                            continue;
                        }
                    }

                    // Fallback: product-level inventory decrement
                    if (prod.inventory_quantity !== null && prod.inventory_quantity !== undefined) {
                        const prevQty = parseInt(prod.inventory_quantity, 10) || 0;
                        const newQty = Math.max(0, prevQty - qty);
                        const prodUpdate = { inventory_quantity: newQty };
                        if (prevQty > 0 && newQty === 0) prodUpdate.in_stock = false;
                        await supabaseAdmin
                            .from('products')
                            .update(prodUpdate)
                            .eq('id', prod.id);
                    }
                } catch (invErr) {
                    console.warn(`[PaymentService] Inventory adjustment note for ${item.product_handle}:`, invErr.message);
                }
            }
        }

        // 7. Emit Central PAYMENT_CONFIRMED Event
        notificationService.emitPaymentConfirmed({
            orderId: order.id,
            orderNumber: order.order_number,
            customer: {
                name: order.customer_name,
                email: order.customer_email,
                phone: order.customer_phone
            },
            amount: paystackPaidAmount,
            currency: order.currency || 'KES',
            subtotal: order.subtotal,
            shippingCost: order.shipping_cost,
            paymentMethod: 'paystack',
            paymentReference: String(data.id || reference),
            items: order.order_items || [],
            shippingAddress: order.shipping_address || {}
        });

        // 8. Check Paystack Volume Thresholds (Non-blocking)
        setImmediate(() => {
            this.checkVolumeThresholds();
        });

        return { success: true, status: 'paid', reference };
    }

    /**
     * Volume Monitoring (KSh 445,000 Warning / KSh 480,000 Critical)
     */
    async checkVolumeThresholds() {
        try {
            const { data: orders, error } = await supabaseAdmin
                .from('orders')
                .select('total, currency')
                .eq('status', 'paid')
                .eq('payment_provider', 'paystack');

            if (error || !orders) return null;

            const totalVolumeKes = orders.reduce((sum, o) => {
                const amt = parseFloat(o.total) || 0;
                return sum + (o.currency === 'USD' ? amt * 130 : amt);
            }, 0);

            let alertLevel = 'normal';
            if (totalVolumeKes >= this.criticalThreshold) {
                alertLevel = 'critical';
                console.warn(`[Paystack Volume CRITICAL ALERT]: Total volume reached KSh ${totalVolumeKes.toLocaleString()} (Threshold: KSh ${this.criticalThreshold.toLocaleString()})`);
            } else if (totalVolumeKes >= this.warningThreshold) {
                alertLevel = 'warning';
                console.warn(`[Paystack Volume WARNING]: Total volume reached KSh ${totalVolumeKes.toLocaleString()} (Threshold: KSh ${this.warningThreshold.toLocaleString()})`);
            }

            return { totalVolumeKes, alertLevel, count: orders.length };
        } catch (err) {
            console.error('[PaymentService] Volume calculation error:', err.message);
            return null;
        }
    }
}

module.exports = new PaymentService();
