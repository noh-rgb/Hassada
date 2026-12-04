import { Router } from 'express';
import { z } from 'zod';
import { one, many, q } from '../db.js';
import { parse, notFound, kg } from '../lib/http.js';
import { weighCorners } from '../lib/weighing.js';

const r = Router();

async function myCart(req) {
  const c = await one('SELECT * FROM carts WHERE id = $1 AND owner_id = $2', [req.params.id, req.user.id]);
  if (!c) throw notFound('Cart');
  return c;
}

// Pair a cart: ble_id is the Bluetooth identifier the phone sees for the cart's ESP32.
r.post('/', async (req, res) => {
  const b = parse(z.object({
    ble_id: z.string().trim().min(3).max(64),
    name: z.string().trim().max(40).optional(),
    capacity_kg: kg.optional(),
  }), req.body);
  const cart = await one(`INSERT INTO carts (owner_id, ble_id, name, capacity_kg)
    VALUES ($1,$2,COALESCE($3,'HASSADA'),COALESCE($4,40)) RETURNING *`,
  [req.user.id, b.ble_id, b.name ?? null, b.capacity_kg ?? null]);
  res.status(201).json({ cart });
});

r.get('/', async (req, res) => {
  res.json({ carts: await many('SELECT * FROM carts WHERE owner_id = $1 ORDER BY created_at', [req.user.id]) });
});

r.patch('/:id', async (req, res) => {
  await myCart(req);
  const b = parse(z.object({ name: z.string().trim().max(40).optional(), capacity_kg: kg.optional() }), req.body);
  const cart = await one(`UPDATE carts SET name = COALESCE($2,name), capacity_kg = COALESCE($3,capacity_kg)
    WHERE id = $1 RETURNING *`, [req.params.id, b.name ?? null, b.capacity_kg ?? null]);
  res.json({ cart });
});

r.delete('/:id', async (req, res) => {
  await myCart(req);
  await q('DELETE FROM carts WHERE id = $1', [req.params.id]);
  res.status(204).end();
});

// Latest live reading from the cart (sent by the phone after reading it over Bluetooth).
// Shown on the home screen card; saving a batch is a separate step.
r.post('/:id/readings', async (req, res) => {
  const cart = await myCart(req);
  const b = parse(z.object({
    corners_kg: z.array(z.coerce.number().min(-5).max(1000)).length(4),
    tare_kg: kg.default(0),
    stable: z.boolean(),
  }), req.body);
  const w = weighCorners(b.corners_kg, b.tare_kg);
  if (w.gross_kg > cart.capacity_kg * 1.25) w.warnings.push('over_capacity');
  const reading = { ...w, corners_kg: b.corners_kg, stable: b.stable };
  await q('UPDATE carts SET last_reading = $2::jsonb, last_reading_at = now() WHERE id = $1', [cart.id, JSON.stringify(reading)]);
  res.json({ reading, over_capacity: w.gross_kg > cart.capacity_kg });
});

export default r;
