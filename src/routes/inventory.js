// Inventory screen (المخزون): "available in stock" and "sold products" tabs.
// Stock = harvested (batches) − listed for sale (open or reserved) − sold.
import { Router } from 'express';
import { z } from 'zod';
import { many, one } from '../db.js';
import { parse } from '../lib/http.js';
import { latestPrices } from '../lib/prices.js';

const r = Router();

export async function stockByCrop(userId, crop = null) {
  return many(`
    WITH harvested AS (
      SELECT crop, sum(net_kg) AS kg, max(recorded_at) AS last_harvest_at,
             (array_agg(quality ORDER BY recorded_at DESC))[1] AS quality, count(*)::int AS entries
      FROM batches WHERE owner_id = $1 AND deleted_at IS NULL GROUP BY crop),
    listed AS (
      SELECT crop, sum(quantity_kg) FILTER (WHERE status IN ('open','reserved')) AS for_sale_kg,
             sum(quantity_kg) FILTER (WHERE status = 'sold') AS sold_kg
      FROM listings WHERE seller_id = $1 AND coop_id IS NULL GROUP BY crop)
    SELECT h.crop, c.name_ar AS crop_ar, c.image_url, c.category, h.quality, h.entries, h.last_harvest_at,
           h.kg AS harvested_kg, coalesce(l.for_sale_kg, 0) AS for_sale_kg, coalesce(l.sold_kg, 0) AS sold_kg,
           h.kg - coalesce(l.for_sale_kg, 0) - coalesce(l.sold_kg, 0) AS available_kg
    FROM harvested h LEFT JOIN listed l ON l.crop = h.crop LEFT JOIN crops c ON c.key = h.crop
    WHERE ($2::text IS NULL OR h.crop = $2) ORDER BY h.last_harvest_at DESC`, [userId, crop]);
}

export async function availableKg(userId, crop) {
  return (await stockByCrop(userId, crop))[0]?.available_kg ?? 0;
}

r.get('/', async (req, res) => {
  const f = parse(z.object({ status: z.enum(['available', 'sold']).default('available') }), req.query);
  if (f.status === 'sold') {
    const sold = await many(`SELECT t.id AS transaction_id, t.crop, c.name_ar AS crop_ar, c.image_url, t.quantity_kg,
        t.price_tnd, t.total_tnd, t.confirmed_at, coalesce(bp.company, u.name) AS buyer_name,
        (SELECT r.id FROM receipts r WHERE r.transaction_id = t.id AND r.revoked_at IS NULL) AS receipt_id
      FROM transactions t LEFT JOIN crops c ON c.key = t.crop JOIN users u ON u.id = t.buyer_id
      LEFT JOIN buyer_profiles bp ON bp.user_id = t.buyer_id
      WHERE t.seller_id = $1 AND t.status = 'confirmed' ORDER BY t.confirmed_at DESC`, [req.user.id]);
    const totals = await one(`SELECT coalesce(sum(total_tnd),0) AS total_tnd, coalesce(sum(quantity_kg),0) AS total_kg
      FROM transactions WHERE seller_id = $1 AND status = 'confirmed'`, [req.user.id]);
    return res.json({ status: 'sold', items: sold, totals });
  }
  const stock = (await stockByCrop(req.user.id)).filter(s => s.available_kg > 0);
  // Price shown on each card: the user's main market if it has one, else the first market with a price.
  const prices = await latestPrices({ marketIds: req.user.market_ids.length ? req.user.market_ids : undefined });
  const order = id => { const i = req.user.market_ids.indexOf(id); return i < 0 ? 99 : i; };
  const items = stock.map(s => {
    const p = prices.filter(x => x.crop === s.crop).sort((a, b) => order(a.market_id) - order(b.market_id))[0];
    return { ...s, market_price: p ? { market: p.market, market_id: p.market_id, price_avg: p.price_avg, change_pct: p.change_pct } : null };
  });
  res.json({ status: 'available', items });
});

export default r;
