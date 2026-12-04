import { Router } from 'express';
import { z } from 'zod';
import { one, many } from '../db.js';
import { parse } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';

// Workers search buyers. Contact details stay private: a worker makes contact by listing harvest
// and receiving offers, so her phone number is never shown to buyers she did not choose.
export const buyers = Router();

buyers.get('/', async (req, res) => {
  const f = parse(z.object({ crop: z.string().toLowerCase().optional(), governorate: z.string().toLowerCase().optional() }), req.query);
  const rows = await many(`SELECT u.id, coalesce(bp.company, u.name) AS name, bp.crops, bp.regions, bp.verified,
      (SELECT count(*)::int FROM transactions t WHERE t.buyer_id = u.id AND t.status = 'confirmed') AS completed_purchases
    FROM users u JOIN buyer_profiles bp ON bp.user_id = u.id
    WHERE u.role = 'buyer' AND ($1::text IS NULL OR $1 = ANY(bp.crops)) AND ($2::text IS NULL OR $2 = ANY(bp.regions))
    ORDER BY bp.verified DESC, completed_purchases DESC LIMIT 100`, [f.crop ?? null, f.governorate ?? null]);
  res.json({ buyers: rows });
});

// The buyer's own side: profile and the web dashboard.
export const buyer = Router();
buyer.use(requireRole('buyer'));

buyer.put('/profile', async (req, res) => {
  const b = parse(z.object({
    company: z.string().trim().max(120).nullable().optional(),
    crops: z.array(z.string().trim().toLowerCase()).max(20).default([]),
    regions: z.array(z.string().trim().toLowerCase()).max(24).default([]),
  }), req.body);
  const profile = await one(`INSERT INTO buyer_profiles (user_id, company, crops, regions) VALUES ($1,$2,$3,$4)
    ON CONFLICT (user_id) DO UPDATE SET company = EXCLUDED.company, crops = EXCLUDED.crops, regions = EXCLUDED.regions
    RETURNING *`, [req.user.id, b.company ?? null, b.crops, b.regions]);
  res.json({ profile });
});

buyer.get('/dashboard', async (req, res) => {
  const id = req.user.id;
  const profile = await one('SELECT * FROM buyer_profiles WHERE user_id = $1', [id]);
  const [offers, transactions, matching, deliveries, spend] = await Promise.all([
    many(`SELECT status, count(*)::int AS n FROM offers WHERE buyer_id = $1 GROUP BY status`, [id]),
    many(`SELECT t.id, t.crop, t.quantity_kg, t.price_tnd, t.total_tnd, t.status, t.created_at
      FROM transactions t WHERE t.buyer_id = $1 ORDER BY t.created_at DESC LIMIT 20`, [id]),
    many(`SELECT l.id, l.crop, l.quantity_kg, l.asking_price_tnd, l.governorate, l.created_at
      FROM listings l WHERE l.status = 'open'
        AND (cardinality($2::text[]) = 0 OR l.crop = ANY($2::text[]))
        AND (cardinality($3::text[]) = 0 OR l.governorate = ANY($3::text[]))
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.listing_id = l.id AND o.buyer_id = $1 AND o.status = 'pending')
      ORDER BY l.created_at DESC LIMIT 20`, [id, profile?.crops || [], profile?.regions || []]),
    many(`SELECT d.* FROM deliveries d JOIN transactions t ON t.id = d.transaction_id
      WHERE t.buyer_id = $1 AND d.status IN ('planned','picked_up') ORDER BY d.scheduled_for`, [id]),
    one(`SELECT coalesce(sum(total_tnd),0) AS total_tnd, coalesce(sum(quantity_kg),0) AS total_kg
      FROM transactions WHERE buyer_id = $1 AND status = 'confirmed'`, [id]),
  ]);
  res.json({
    profile,
    offers_by_status: Object.fromEntries(offers.map(o => [o.status, o.n])),
    awaiting_my_confirmation: transactions.filter(t => t.status === 'awaiting_buyer'),
    recent_transactions: transactions,
    matching_listings: matching,
    open_deliveries: deliveries,
    totals: spend,
  });
});
