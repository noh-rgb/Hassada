import { Router } from 'express';
import { z } from 'zod';
import { one, many, db } from '../db.js';
import { parse, notFound, forbidden, conflict } from '../lib/http.js';
import { issueTransactionReceipt, withQr } from '../lib/issue.js';
import { notify } from '../lib/notify.js';

const r = Router();

const SELECT = `SELECT tr.*, split_part(us.name,' ',1) AS seller_name, coalesce(bp.company, ub.name) AS buyer_name,
  (SELECT row_to_json(d) FROM deliveries d WHERE d.transaction_id = tr.id) AS delivery
  FROM transactions tr JOIN users us ON us.id = tr.seller_id JOIN users ub ON ub.id = tr.buyer_id
  LEFT JOIN buyer_profiles bp ON bp.user_id = tr.buyer_id`;

r.get('/', async (req, res) => {
  res.json({ transactions: await many(`${SELECT} WHERE tr.seller_id = $1 OR tr.buyer_id = $1 ORDER BY tr.created_at DESC`, [req.user.id]) });
});

async function mine(req) {
  const tr = await one(`${SELECT} WHERE tr.id = $1`, [req.params.id]);
  if (!tr || (tr.seller_id !== req.user.id && tr.buyer_id !== req.user.id)) throw notFound('Transaction');
  return tr;
}

r.get('/:id', async (req, res) => res.json({ transaction: await mine(req) }));

// The buyer confirms the deal: the sale is final, the listing is sold and a signed sale receipt is issued.
r.post('/:id/confirm', async (req, res) => {
  const out = await db().tx(async t => {
    const tr = (await t.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!tr || (tr.buyer_id !== req.user.id && tr.seller_id !== req.user.id)) throw notFound('Transaction');
    if (tr.buyer_id !== req.user.id) throw forbidden('Only the buyer confirms the transaction');
    if (tr.status !== 'awaiting_buyer') throw conflict(`This transaction is already ${tr.status}`);
    const done = (await t.query(`UPDATE transactions SET status = 'confirmed', confirmed_at = now() WHERE id = $1 RETURNING *`, [tr.id])).rows[0];
    await t.query(`UPDATE listings SET status = 'sold' WHERE id = $1`, [tr.listing_id]);
    const seller = (await t.query('SELECT id, name FROM users WHERE id = $1', [tr.seller_id])).rows[0];
    const buyer = (await t.query(`SELECT u.id, u.name, bp.company FROM users u
      LEFT JOIN buyer_profiles bp ON bp.user_id = u.id WHERE u.id = $1`, [tr.buyer_id])).rows[0];
    const receipt = await issueTransactionReceipt(t, done, seller, buyer);
    return { transaction: done, receipt };
  });
  await notify(out.transaction.seller_id, { type: 'sale', title_ar: 'البيع تأكّد',
    body_ar: `المشتري أكّد ${out.transaction.quantity_kg} كغ، المجموع ${out.transaction.total_tnd.toFixed(3)} د.ت. الوصل موجود في مخزونك.`,
    link: { screen: 'receipt', receipt_id: out.receipt.id } });
  res.json({ transaction: out.transaction, receipt: await withQr(out.receipt) });
});

r.post('/:id/cancel', async (req, res) => {
  const out = await db().tx(async t => {
    const tr = (await t.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!tr || (tr.buyer_id !== req.user.id && tr.seller_id !== req.user.id)) throw notFound('Transaction');
    if (tr.status !== 'awaiting_buyer') throw conflict('Only a transaction waiting for the buyer can be cancelled');
    await t.query(`UPDATE listings SET status = 'open' WHERE id = $1`, [tr.listing_id]);
    await t.query(`UPDATE offers SET status = 'withdrawn' WHERE id = $1`, [tr.offer_id]);
    return (await t.query(`UPDATE transactions SET status = 'cancelled' WHERE id = $1 RETURNING *`, [tr.id])).rows[0];
  });
  res.json({ transaction: out });
});

r.get('/:id/receipt', async (req, res) => {
  const tr = await mine(req);
  const receipt = await one('SELECT * FROM receipts WHERE transaction_id = $1 AND revoked_at IS NULL', [tr.id]);
  if (!receipt) throw notFound('Receipt (the buyer has not confirmed yet)');
  res.json({ receipt: await withQr(receipt) });
});

// Delivery coordination for a confirmed sale.
r.post('/:id/delivery', async (req, res) => {
  const tr = await mine(req);
  if (tr.status !== 'confirmed') throw conflict('Plan the delivery after the buyer confirms');
  const b = parse(z.object({
    pickup_place: z.string().trim().min(1).max(160),
    dropoff_place: z.string().trim().min(1).max(160),
    scheduled_for: z.coerce.date(),
    driver_name: z.string().trim().max(80).optional(),
    driver_phone: z.string().trim().max(20).optional(),
  }), req.body);
  const delivery = await one(`INSERT INTO deliveries (transaction_id, pickup_place, dropoff_place, scheduled_for, driver_name, driver_phone)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
  [tr.id, b.pickup_place, b.dropoff_place, b.scheduled_for, b.driver_name ?? null, b.driver_phone ?? null]);
  await notify(req.user.id === tr.seller_id ? tr.buyer_id : tr.seller_id, { type: 'delivery', title_ar: 'توصيل مبرمج',
    body_ar: `${b.pickup_place} ← ${b.dropoff_place}`, link: { screen: 'delivery', delivery_id: delivery.id } });
  res.status(201).json({ delivery });
});

export default r;
