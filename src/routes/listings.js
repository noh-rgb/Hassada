import { Router } from 'express';
import { z } from 'zod';
import { one, many, db } from '../db.js';
import { parse, notFound, forbidden, badRequest, conflict, kg, tnd, uuid, crop } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { availableKg } from './inventory.js';
import { notify } from '../lib/notify.js';

const r = Router();

// What buyers see about a listing: no phone number, first name only.
const PUBLIC = `l.id, l.crop, cr.name_ar AS crop_ar, l.quality, l.quantity_kg, l.asking_price_tnd, l.governorate,
  l.market_id, mk.name_ar AS market, l.description, l.status, l.created_at,
  split_part(u.name, ' ', 1) AS seller_first_name, c.name AS cooperative,
  (SELECT count(*)::int FROM listing_batches lb WHERE lb.listing_id = l.id) AS batch_count,
  (SELECT count(*)::int FROM listing_batches lb JOIN batches b ON b.id = lb.batch_id
     WHERE lb.listing_id = l.id AND b.source = 'cart') AS batches_weighed_by_cart`;
const FROM = `FROM listings l JOIN users u ON u.id = l.seller_id LEFT JOIN cooperatives c ON c.id = l.coop_id
  LEFT JOIN crops cr ON cr.key = l.crop LEFT JOIN markets mk ON mk.id = l.market_id`;

export const listingInput = z.object({
  crop,
  quantity_kg: kg.refine(v => v > 0, 'Must be more than 0').optional(),
  asking_price_tnd: tnd.optional(),          // "السعر المقترح"
  quality: z.enum(['excellent', 'good', 'medium']).default('good'),
  market_id: uuid.optional(),                 // "السوق المختار"
  governorate: z.string().trim().toLowerCase().max(40).optional(),
  description: z.string().trim().max(500).optional(),
  batch_ids: z.array(uuid).max(200).optional(),
});

// "أضيفي محصولك للبيع": a worker lists harvest from her stock, at a chosen market,
// optionally attaching the weighed batches (and their receipts) behind it.
r.post('/', requireRole('worker'), async (req, res) => {
  const b = parse(listingInput, req.body);
  const stock = await availableKg(req.user.id, b.crop); // read before the transaction (single-connection PGlite)
  const listing = await db().tx(async t => {
    let fromBatches = null;
    if (b.batch_ids?.length) {
      const rows = (await t.query(`SELECT id, crop, net_kg FROM batches
        WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND deleted_at IS NULL`, [b.batch_ids, req.user.id])).rows;
      if (rows.length !== new Set(b.batch_ids).size) throw badRequest('Some batches are not yours or do not exist');
      if (rows.some(x => x.crop !== b.crop)) throw badRequest('All batches must be the same crop as the listing');
      const busy = (await t.query(`SELECT 1 FROM listing_batches lb JOIN listings l ON l.id = lb.listing_id
        WHERE lb.batch_id = ANY($1::uuid[]) AND l.status IN ('open','reserved','sold') LIMIT 1`, [b.batch_ids])).rows[0];
      if (busy) throw conflict('Some batches are already in another listing');
      fromBatches = rows.reduce((s, x) => s + x.net_kg, 0);
    }
    const qty = b.quantity_kg ?? fromBatches;
    if (!qty) throw badRequest('Give a quantity or attach batches');
    if (fromBatches !== null && qty > fromBatches + 0.001) throw badRequest(`Quantity is more than the attached batches (${fromBatches} kg)`);
    if (qty > stock + 0.001) {
      throw Object.assign(badRequest(`You have ${stock} kg of ${b.crop} in stock. Add the harvest first`), { code: 'not_enough_stock' });
    }
    let gov = b.governorate || req.user.governorate || null;
    if (b.market_id) {
      const m = (await t.query('SELECT governorate FROM markets WHERE id = $1', [b.market_id])).rows[0];
      if (!m) throw badRequest('Unknown market');
      gov = b.governorate || m.governorate;
    }
    const l = (await t.query(`INSERT INTO listings (seller_id, crop, quality, market_id, quantity_kg, asking_price_tnd, governorate, description)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [req.user.id, b.crop, b.quality, b.market_id ?? null, qty, b.asking_price_tnd ?? null, gov, b.description ?? null])).rows[0];
    for (const id of b.batch_ids || []) await t.query('INSERT INTO listing_batches VALUES ($1,$2)', [l.id, id]);
    return l;
  });
  res.status(201).json({ listing });
});

// Buyer search: open listings, filtered.
r.get('/', async (req, res) => {
  const f = parse(z.object({
    crop: z.string().toLowerCase().optional(),
    governorate: z.string().toLowerCase().optional(),
    market_id: uuid.optional(),
    quality: z.enum(['excellent', 'good', 'medium']).optional(),
    min_kg: z.coerce.number().min(0).optional(),
    max_price_tnd: z.coerce.number().positive().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  }), req.query);
  const listings = await many(`SELECT ${PUBLIC} ${FROM}
    WHERE l.status = 'open' AND ($1::text IS NULL OR l.crop = $1) AND ($2::text IS NULL OR l.governorate = $2)
      AND ($3::numeric IS NULL OR l.quantity_kg >= $3)
      AND ($4::numeric IS NULL OR l.asking_price_tnd IS NULL OR l.asking_price_tnd <= $4)
      AND ($6::uuid IS NULL OR l.market_id = $6) AND ($7::text IS NULL OR l.quality = $7)
    ORDER BY l.created_at DESC LIMIT $5`,
  [f.crop ?? null, f.governorate ?? null, f.min_kg ?? null, f.max_price_tnd ?? null, f.limit, f.market_id ?? null, f.quality ?? null]);
  res.json({ listings });
});

r.get('/mine', async (req, res) => {
  const listings = await many(`SELECT ${PUBLIC},
      (SELECT count(*)::int FROM offers o WHERE o.listing_id = l.id AND o.status = 'pending') AS pending_offers
    ${FROM} WHERE l.seller_id = $1 ORDER BY l.created_at DESC`, [req.user.id]);
  res.json({ listings });
});

r.get('/:id', async (req, res) => {
  const listing = await one(`SELECT ${PUBLIC}, l.seller_id ${FROM} WHERE l.id = $1`, [req.params.id]);
  if (!listing) throw notFound('Listing');
  const isOwner = listing.seller_id === req.user.id;
  if (!isOwner && listing.status !== 'open' && req.user.role !== 'admin') {
    const party = await one('SELECT 1 FROM offers WHERE listing_id = $1 AND buyer_id = $2', [listing.id, req.user.id]);
    if (!party) throw notFound('Listing');
  }
  const offers = isOwner
    ? await many(`SELECT o.*, coalesce(bp.company, u.name) AS buyer_name, coalesce(bp.verified,false) AS buyer_verified
        FROM offers o JOIN users u ON u.id = o.buyer_id LEFT JOIN buyer_profiles bp ON bp.user_id = o.buyer_id
        WHERE o.listing_id = $1 ORDER BY o.created_at DESC`, [listing.id])
    : await many('SELECT * FROM offers WHERE listing_id = $1 AND buyer_id = $2 ORDER BY created_at DESC', [listing.id, req.user.id]);
  // Batch slips attached to the listing: proof of weight that the seller chose to show.
  const receipts = await many(`SELECT r.code, r.payload->>'net_kg' AS net_kg, r.created_at FROM listing_batches lb
    JOIN receipts r ON r.batch_id = lb.batch_id AND r.transaction_id IS NULL AND r.revoked_at IS NULL
    WHERE lb.listing_id = $1`, [listing.id]);
  delete listing.seller_id;
  res.json({ listing, offers, receipts, is_owner: isOwner });
});

r.patch('/:id', async (req, res) => {
  const cur = await one('SELECT * FROM listings WHERE id = $1', [req.params.id]);
  if (!cur) throw notFound('Listing');
  if (cur.seller_id !== req.user.id) throw forbidden();
  const b = parse(z.object({
    asking_price_tnd: tnd.nullable().optional(),
    description: z.string().trim().max(500).optional(),
    status: z.enum(['open', 'closed']).optional(),
  }), req.body);
  if (cur.status === 'sold' || cur.status === 'reserved') throw conflict(`This listing is ${cur.status} and cannot change`);
  const listing = await one(`UPDATE listings SET asking_price_tnd = CASE WHEN $5 THEN $2 ELSE asking_price_tnd END,
    description = COALESCE($3, description), status = COALESCE($4, status) WHERE id = $1 RETURNING *`,
  [cur.id, b.asking_price_tnd ?? null, b.description ?? null, b.status ?? null, 'asking_price_tnd' in b]);
  if (b.status === 'closed') await one(`UPDATE offers SET status = 'rejected', responded_at = now()
    WHERE listing_id = $1 AND status = 'pending' RETURNING id`, [cur.id]);
  res.json({ listing });
});

// A buyer makes an offer on an open listing.
r.post('/:id/offers', requireRole('buyer'), async (req, res) => {
  const l = await one('SELECT * FROM listings WHERE id = $1', [req.params.id]);
  if (!l || l.status !== 'open') throw notFound('Open listing');
  const b = parse(z.object({
    price_tnd: tnd,
    quantity_kg: kg.refine(v => v > 0).optional(),
    message: z.string().trim().max(500).optional(),
  }), req.body);
  const qty = b.quantity_kg ?? l.quantity_kg;
  if (qty > l.quantity_kg) throw badRequest(`Only ${l.quantity_kg} kg are listed`);
  const dup = await one(`SELECT 1 FROM offers WHERE listing_id = $1 AND buyer_id = $2 AND status = 'pending'`, [l.id, req.user.id]);
  if (dup) throw conflict('You already have a pending offer on this listing. Withdraw it first');
  const offer = await one(`INSERT INTO offers (listing_id, buyer_id, price_tnd, quantity_kg, message)
    VALUES ($1,$2,$3,$4,$5) RETURNING *`, [l.id, req.user.id, b.price_tnd, qty, b.message ?? null]);
  const crop = await one('SELECT name_ar FROM crops WHERE key = $1', [l.crop]);
  await notify(l.seller_id, { type: 'offer', title_ar: `عرض جديد على ${crop?.name_ar ?? l.crop}`,
    body_ar: `${qty} كغ بـ ${b.price_tnd.toFixed(3)} د.ت / كغ. قارني مع أسعار السوق قبل ما تجاوبي.`,
    link: { screen: 'offer', offer_id: offer.id } });
  res.status(201).json({ offer });
});

export default r;
