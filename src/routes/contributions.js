// Price declarations by farmers (prix participatifs).
// Rule: one declaration per farmer, product and day (Tunisia time). Enforced here, in the app,
// and by a unique index in the database (which also settles two requests sent at the same moment).
import { Router } from 'express';
import { z } from 'zod';
import { many, one, db } from '../db.js';
import { parse, tnd, uuid, HttpError, notFound } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { tunisDate } from '../lib/priceStats.js';
import { recomputeDay } from '../lib/communityPrices.js';
import { UNITS } from './crops.js';

const r = Router();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const FIELDS = `p.id, p.crop, c.name_ar, c.name_fr, c.name_en, p.unit, p.price, p.contribution_date, p.governorate,
  p.market_id, p.is_outlier, p.status, p.created_at`;

// Declare today's selling price. The farmer is always the signed-in account; the day is set by the server.
r.post('/', requireRole('worker'), async (req, res) => {
  const b = parse(z.object({
    crop: z.string().trim().toLowerCase().min(1).max(40),
    price: tnd,
    unit: z.enum(UNITS).optional(),
    market_id: uuid.optional(),
  }), req.body);
  const crop = await one('SELECT key, unit FROM crops WHERE key = $1', [b.crop]);
  if (!crop) throw notFound('Product');
  const unit = b.unit ?? crop.unit;
  const date = tunisDate();

  const out = await db().tx(async t => {
    const ins = await t.query(
      `INSERT INTO price_contributions (user_id, crop, unit, price, contribution_date, governorate, market_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [req.user.id, crop.key, unit, b.price, date, req.user.governorate ?? null, b.market_id ?? null]);
    const stats = await recomputeDay(t, crop.key, unit, date);
    return { id: ins.rows[0].id, stats };
  }).catch(e => {
    if (e.code === '23505') {
      throw new HttpError(409, 'already_declared', 'You already declared a price for this product today', { crop: crop.key, date });
    }
    throw e;
  });
  const contribution = await one(`SELECT ${FIELDS} FROM price_contributions p JOIN crops c ON c.key = p.crop WHERE p.id = $1`, [out.id]);
  res.status(201).json({ contribution, today: { date, unit, ...out.stats } });
});

// My declarations for one day (today by default), so the app can lock products already declared.
r.get('/mine', async (req, res) => {
  const f = parse(z.object({ date: isoDate.optional() }), req.query);
  const date = f.date ?? tunisDate();
  const rows = await many(`SELECT ${FIELDS} FROM price_contributions p JOIN crops c ON c.key = p.crop
    WHERE p.user_id = $1 AND p.contribution_date = $2 ORDER BY p.created_at DESC`, [req.user.id, date]);
  res.json({ date, contributions: rows });
});

// Moderation: declarations flagged as unusual (IQR rule) for a day.
r.get('/flagged', requireRole('admin'), async (req, res) => {
  const f = parse(z.object({ date: isoDate.optional() }), req.query);
  const date = f.date ?? tunisDate();
  const rows = await many(`SELECT ${FIELDS}, u.name AS farmer FROM price_contributions p
    JOIN crops c ON c.key = p.crop JOIN users u ON u.id = p.user_id
    WHERE p.contribution_date = $1 AND p.is_outlier ORDER BY p.crop, p.price`, [date]);
  res.json({ date, contributions: rows });
});

// Controlled correction: only a moderator can reject (or restore) a declaration, with a reason.
// The original price is never edited. A rejected declaration lets the farmer declare that product again that day.
r.patch('/:id/review', requireRole('admin'), async (req, res) => {
  const id = parse(uuid, req.params.id);
  const b = parse(z.object({ status: z.enum(['valid', 'rejected']), reason: z.string().trim().min(3).max(300) }), req.body);
  const row = await db().tx(async t => {
    const p = (await t.query(
      `UPDATE price_contributions SET status = $2, review_reason = $3, reviewed_by = $4, reviewed_at = now()
       WHERE id = $1 RETURNING crop, unit, contribution_date`, [id, b.status, b.reason, req.user.id])).rows[0];
    if (!p) throw notFound('Declaration');
    await recomputeDay(t, p.crop, p.unit, p.contribution_date);
    return p;
  }).catch(e => {
    if (e.code === '23505') throw new HttpError(409, 'already_declared', 'The farmer has already declared this product again that day');
    throw e;
  });
  res.json({ id, status: b.status, crop: row.crop, date: row.contribution_date });
});

export default r;
