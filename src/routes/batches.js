import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { one, many, db } from '../db.js';
import { parse, notFound, conflict, badRequest, kg, uuid, crop } from '../lib/http.js';
import { cornersMatch } from '../lib/weighing.js';
import { issueBatchReceipt, withQr } from '../lib/issue.js';

const r = Router();

// The same shape is used by POST /batches and by offline sync.
export const batchInput = z.object({
  id: uuid.optional(),
  cart_id: uuid.nullable().optional(),
  crop,
  // "جودة المحصول" on the add-harvest screen
  quality: z.enum(['excellent', 'good', 'medium']).default('good'),
  field: z.string().trim().max(80).nullable().optional(),
  gross_kg: kg,
  tare_kg: kg.default(0),
  source: z.enum(['cart', 'manual']).default('cart'),
  corners_kg: z.array(z.coerce.number().min(-5).max(1000)).length(4).nullable().optional(),
  // Set by the phone: true only when the motion sensor showed the cart still and level.
  stable: z.boolean().optional(),
  recorded_at: z.coerce.date().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  client_updated_at: z.coerce.date().optional(),
});

// Rules a cart weighing must pass before it can become a batch slip.
export async function checkBatch(b, userId) {
  const warnings = [];
  if (b.tare_kg > b.gross_kg) throw badRequest('Tare cannot be larger than the gross weight');
  if (b.source === 'cart') {
    if (b.stable === false) {
      throw Object.assign(badRequest('The cart was moving or tilted. Stop, keep it level and weigh again'), { code: 'unstable_reading' });
    }
    if (b.corners_kg && !cornersMatch(b.corners_kg, b.gross_kg)) {
      throw Object.assign(badRequest('The four corner readings do not add up to the gross weight'), { code: 'corner_mismatch' });
    }
    if (b.corners_kg && b.corners_kg.some(c => c < -0.05)) warnings.push('negative_corner');
  }
  if (b.cart_id) {
    const cart = await one('SELECT id FROM carts WHERE id = $1 AND owner_id = $2', [b.cart_id, userId]);
    if (!cart) throw notFound('Cart');
  }
  return warnings;
}

export async function hasReceipt(batchId) {
  return !!(await one('SELECT 1 FROM receipts WHERE batch_id = $1 AND revoked_at IS NULL', [batchId]));
}

r.post('/', async (req, res) => {
  const b = parse(batchInput, req.body);
  const warnings = await checkBatch(b, req.user.id);
  const batch = await one(`INSERT INTO batches
    (id, owner_id, cart_id, crop, quality, field, gross_kg, tare_kg, source, corners_kg, recorded_at, note, client_updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
  [b.id || crypto.randomUUID(), req.user.id, b.cart_id ?? null, b.crop, b.quality, b.field ?? null, b.gross_kg, b.tare_kg,
    b.source, b.corners_kg ?? null, b.recorded_at || new Date(), b.note ?? null, b.client_updated_at || new Date()]);
  res.status(201).json({ batch, warnings });
});

r.get('/', async (req, res) => {
  const f = parse(z.object({
    crop: z.string().toLowerCase().optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
  }), req.query);
  const batches = await many(`SELECT * FROM batches WHERE owner_id = $1 AND deleted_at IS NULL
    AND ($2::text IS NULL OR crop = $2) AND ($3::timestamptz IS NULL OR recorded_at >= $3)
    AND ($4::timestamptz IS NULL OR recorded_at <= $4) ORDER BY recorded_at DESC LIMIT $5`,
  [req.user.id, f.crop ?? null, f.from ?? null, f.to ?? null, f.limit]);
  res.json({ batches });
});

async function myBatch(req) {
  const b = await one('SELECT * FROM batches WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL', [req.params.id, req.user.id]);
  if (!b) throw notFound('Batch');
  return b;
}

r.get('/:id', async (req, res) => res.json({ batch: await myBatch(req) }));

// Crop, field and note can change at any time. The weight is locked once a receipt exists.
r.patch('/:id', async (req, res) => {
  const cur = await myBatch(req);
  const b = parse(z.object({
    crop: crop.optional(), quality: z.enum(['excellent', 'good', 'medium']).optional(), field: z.string().trim().max(80).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(), tare_kg: kg.optional(),
  }), req.body);
  if (b.tare_kg !== undefined && b.tare_kg !== cur.tare_kg && await hasReceipt(cur.id)) {
    throw conflict('This batch already has a receipt, so its weight cannot change');
  }
  const batch = await one(`UPDATE batches SET crop = COALESCE($2,crop), quality = COALESCE($8,quality), field = CASE WHEN $6 THEN $3 ELSE field END,
    note = CASE WHEN $7 THEN $4 ELSE note END, tare_kg = COALESCE($5,tare_kg), updated_at = now(), client_updated_at = now()
    WHERE id = $1 RETURNING *`,
  [cur.id, b.crop ?? null, b.field ?? null, b.note ?? null, b.tare_kg ?? null, 'field' in b, 'note' in b, b.quality ?? null]);
  res.json({ batch });
});

r.delete('/:id', async (req, res) => {
  const cur = await myBatch(req);
  const listed = await one(`SELECT 1 FROM listing_batches lb JOIN listings l ON l.id = lb.listing_id
    WHERE lb.batch_id = $1 AND l.status IN ('open','reserved','sold')`, [cur.id]);
  if (listed) throw conflict('This batch is part of a listing. Close the listing first');
  await one('UPDATE batches SET deleted_at = now(), updated_at = now() WHERE id = $1 RETURNING id', [cur.id]);
  res.status(204).end();
});

// The batch slip: a signed receipt with a QR code that the worker can choose to share.
r.post('/:id/receipt', async (req, res) => {
  const batch = await myBatch(req);
  const receipt = await db().tx(t => issueBatchReceipt(t, batch, req.user));
  res.status(201).json({ receipt: await withQr(receipt) });
});

export default r;
