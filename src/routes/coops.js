// Cooperative pooling. Members can combine their harvests into one larger listing.
// Privacy rule: the cooperative sees pooled totals only, never one woman's weights, and a crop
// with fewer than MIN_CONTRIBUTORS sharing members is hidden so no total can reveal one person.
import { Router } from 'express';
import { z } from 'zod';
import { one, many, db } from '../db.js';
import { parse, notFound, forbidden, badRequest, conflict, crop, kg, tnd } from '../lib/http.js';
import { newCode } from '../lib/receipts.js';

const r = Router();
const MIN_CONTRIBUTORS = 3;

r.post('/', async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(80), governorate: z.string().trim().max(40).optional() }), req.body);
  const coop = await db().tx(async t => {
    const c = (await t.query(`INSERT INTO cooperatives (name, governorate, join_code, created_by) VALUES ($1,$2,$3,$4) RETURNING *`,
      [b.name, b.governorate?.toLowerCase() ?? req.user.governorate ?? null, newCode(6), req.user.id])).rows[0];
    await t.query(`INSERT INTO coop_members (coop_id, user_id, role) VALUES ($1,$2,'admin')`, [c.id, req.user.id]);
    return c;
  });
  res.status(201).json({ cooperative: coop });
});

r.post('/join', async (req, res) => {
  const b = parse(z.object({ code: z.string().trim().toUpperCase() }), req.body);
  const c = await one('SELECT id, name, governorate FROM cooperatives WHERE join_code = $1', [b.code]);
  if (!c) throw notFound('Cooperative with this code');
  await one(`INSERT INTO coop_members (coop_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING coop_id`, [c.id, req.user.id]);
  res.json({ cooperative: c });
});

r.get('/', async (req, res) => {
  res.json({ cooperatives: await many(`SELECT c.id, c.name, c.governorate, m.role, m.share_totals,
      (SELECT count(*)::int FROM coop_members x WHERE x.coop_id = c.id) AS members
    FROM coop_members m JOIN cooperatives c ON c.id = m.coop_id WHERE m.user_id = $1`, [req.user.id]) });
});

async function membership(req) {
  const m = await one(`SELECT m.role, m.share_totals, c.* FROM coop_members m JOIN cooperatives c ON c.id = m.coop_id
    WHERE m.coop_id = $1 AND m.user_id = $2`, [req.params.id, req.user.id]);
  if (!m) throw notFound('Cooperative');
  return m;
}

r.get('/:id', async (req, res) => {
  const m = await membership(req);
  const members = await many(`SELECT u.name, m.role FROM coop_members m JOIN users u ON u.id = m.user_id
    WHERE m.coop_id = $1 ORDER BY u.name`, [m.id]);
  res.json({ cooperative: { id: m.id, name: m.name, governorate: m.governorate, join_code: m.role === 'admin' ? m.join_code : undefined },
    my_role: m.role, share_totals: m.share_totals, members });
});

async function pooled(coopId, { from, to } = {}) {
  const rows = await many(`SELECT b.crop, sum(b.net_kg) AS net_kg, count(DISTINCT b.owner_id)::int AS contributors,
      count(*)::int AS batches
    FROM coop_members m JOIN batches b ON b.owner_id = m.user_id AND b.deleted_at IS NULL
    WHERE m.coop_id = $1 AND m.share_totals AND ($2::timestamptz IS NULL OR b.recorded_at >= $2)
      AND ($3::timestamptz IS NULL OR b.recorded_at <= $3)
    GROUP BY b.crop ORDER BY net_kg DESC`, [coopId, from ?? null, to ?? null]);
  return rows.map(x => x.contributors >= MIN_CONTRIBUTORS ? x
    : { crop: x.crop, hidden: true, reason: `Shown once at least ${MIN_CONTRIBUTORS} members share this crop` });
}

r.get('/:id/summary', async (req, res) => {
  const m = await membership(req);
  const f = parse(z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }), req.query);
  res.json({ cooperative_id: m.id, totals: await pooled(m.id, f), min_contributors: MIN_CONTRIBUTORS });
});

r.patch('/:id/me', async (req, res) => {
  await membership(req);
  const b = parse(z.object({ share_totals: z.boolean() }), req.body);
  await one('UPDATE coop_members SET share_totals = $3 WHERE coop_id = $1 AND user_id = $2 RETURNING coop_id', [req.params.id, req.user.id, b.share_totals]);
  res.json({ share_totals: b.share_totals });
});

r.delete('/:id/me', async (req, res) => {
  const m = await membership(req);
  if (m.role === 'admin') {
    const admins = await one(`SELECT count(*)::int AS n FROM coop_members WHERE coop_id = $1 AND role = 'admin'`, [m.id]);
    if (admins.n === 1) throw conflict('Name another admin before you leave');
  }
  await one('DELETE FROM coop_members WHERE coop_id = $1 AND user_id = $2 RETURNING coop_id', [m.id, req.user.id]);
  res.status(204).end();
});

// Admin lists part of the pooled harvest as one cooperative listing.
r.post('/:id/listings', async (req, res) => {
  const m = await membership(req);
  if (m.role !== 'admin') throw forbidden('Only a cooperative admin can list the pooled harvest');
  const b = parse(z.object({
    crop, quantity_kg: kg.refine(v => v > 0), asking_price_tnd: tnd.optional(), description: z.string().trim().max(500).optional(),
  }), req.body);
  const total = (await pooled(m.id)).find(x => x.crop === b.crop && !x.hidden);
  if (!total) throw badRequest('Not enough pooled harvest of this crop yet');
  const listed = await one(`SELECT coalesce(sum(quantity_kg),0) AS kg FROM listings
    WHERE coop_id = $1 AND crop = $2 AND status IN ('open','reserved','sold')`, [m.id, b.crop]);
  if (b.quantity_kg > total.net_kg - listed.kg + 0.001) {
    throw badRequest(`Only ${Math.max(0, total.net_kg - listed.kg)} kg of pooled ${b.crop} are not yet listed`);
  }
  const listing = await one(`INSERT INTO listings (seller_id, coop_id, crop, quantity_kg, asking_price_tnd, governorate, description)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
  [req.user.id, m.id, b.crop, b.quantity_kg, b.asking_price_tnd ?? null, m.governorate, b.description ?? null]);
  res.status(201).json({ listing });
});

export default r;
