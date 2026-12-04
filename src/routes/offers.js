import { Router } from 'express';
import { z } from 'zod';
import { one, many, db } from '../db.js';
import { parse, notFound, forbidden, conflict } from '../lib/http.js';
import { comparePrice } from '../lib/prices.js';
import { notify } from '../lib/notify.js';

const r = Router();

// Buyers see the offers they made; workers see offers received on their listings.
r.get('/', async (req, res) => {
  const f = parse(z.object({ status: z.enum(['pending', 'accepted', 'rejected', 'withdrawn']).optional() }), req.query);
  const offers = await many(`SELECT o.*, l.crop, l.quantity_kg AS listing_quantity_kg, l.status AS listing_status,
      CASE WHEN o.buyer_id = $1 THEN 'made' ELSE 'received' END AS direction,
      coalesce(bp.company, ub.name) AS buyer_name
    FROM offers o JOIN listings l ON l.id = o.listing_id
    JOIN users ub ON ub.id = o.buyer_id LEFT JOIN buyer_profiles bp ON bp.user_id = o.buyer_id
    WHERE (o.buyer_id = $1 OR l.seller_id = $1) AND ($2::text IS NULL OR o.status = $2)
    ORDER BY o.created_at DESC`, [req.user.id, f.status ?? null]);
  res.json({ offers });
});

async function load(id) {
  const o = await one(`SELECT o.*, l.seller_id, l.crop, l.status AS listing_status
    FROM offers o JOIN listings l ON l.id = o.listing_id WHERE o.id = $1`, [id]);
  if (!o) throw notFound('Offer');
  return o;
}

// How the offer compares with today's market prices, shown to the worker before she answers.
r.get('/:id/compare', async (req, res) => {
  const o = await load(req.params.id);
  if (o.seller_id !== req.user.id && o.buyer_id !== req.user.id) throw notFound('Offer');
  res.json({ comparison: await comparePrice(o.crop, o.price_tnd) });
});

// The seller accepts: the listing is reserved and a transaction waits for the buyer's confirmation.
r.post('/:id/accept', async (req, res) => {
  const out = await db().tx(async t => {
    const o = (await t.query(`SELECT o.*, l.seller_id, l.crop, l.status AS listing_status FROM offers o
      JOIN listings l ON l.id = o.listing_id WHERE o.id = $1 FOR UPDATE OF o, l`, [req.params.id])).rows[0];
    if (!o) throw notFound('Offer');
    if (o.seller_id !== req.user.id) throw forbidden('Only the seller can accept this offer');
    if (o.status !== 'pending') throw conflict(`This offer is already ${o.status}`);
    if (o.listing_status !== 'open') throw conflict(`The listing is ${o.listing_status}`);
    const offer = (await t.query(`UPDATE offers SET status = 'accepted', responded_at = now() WHERE id = $1 RETURNING *`, [o.id])).rows[0];
    await t.query(`UPDATE offers SET status = 'rejected', responded_at = now()
      WHERE listing_id = $1 AND id <> $2 AND status = 'pending'`, [o.listing_id, o.id]);
    await t.query(`UPDATE listings SET status = 'reserved' WHERE id = $1`, [o.listing_id]);
    const transaction = (await t.query(`INSERT INTO transactions
      (offer_id, listing_id, seller_id, buyer_id, crop, quantity_kg, price_tnd)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [o.id, o.listing_id, o.seller_id, o.buyer_id, o.crop, o.quantity_kg, o.price_tnd])).rows[0];
    return { offer, transaction };
  });
  await notify(out.offer.buyer_id, { type: 'sale', title_ar: 'البائعة قبلت عرضك',
    body_ar: `${out.transaction.quantity_kg} كغ بـ ${out.transaction.price_tnd.toFixed(3)} د.ت / كغ. أكّد الشراء باش يتصدر الوصل.`,
    link: { screen: 'transaction', transaction_id: out.transaction.id } });
  res.json(out);
});

r.post('/:id/reject', async (req, res) => {
  const o = await load(req.params.id);
  if (o.seller_id !== req.user.id) throw forbidden('Only the seller can reject this offer');
  if (o.status !== 'pending') throw conflict(`This offer is already ${o.status}`);
  const offer = await one(`UPDATE offers SET status = 'rejected', responded_at = now() WHERE id = $1 RETURNING *`, [o.id]);
  await notify(o.buyer_id, { type: 'offer', title_ar: 'عرضك ما تقبلش', body_ar: 'تنجم تبعث عرض جديد على نفس المنتوج.', link: { screen: 'listing', listing_id: o.listing_id } });
  res.json({ offer });
});

r.post('/:id/withdraw', async (req, res) => {
  const o = await load(req.params.id);
  if (o.buyer_id !== req.user.id) throw forbidden('Only the buyer can withdraw this offer');
  if (o.status !== 'pending') throw conflict(`This offer is already ${o.status}`);
  res.json({ offer: await one(`UPDATE offers SET status = 'withdrawn', responded_at = now() WHERE id = $1 RETURNING *`, [o.id]) });
});

export default r;
