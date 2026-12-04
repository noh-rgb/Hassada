import { Router } from 'express';
import { z } from 'zod';
import { one, many } from '../db.js';
import { parse, notFound } from '../lib/http.js';
import { notify } from '../lib/notify.js';

const r = Router();

r.get('/', async (req, res) => {
  const deliveries = await many(`SELECT d.*, t.crop, t.quantity_kg, t.seller_id, t.buyer_id
    FROM deliveries d JOIN transactions t ON t.id = d.transaction_id
    WHERE t.seller_id = $1 OR t.buyer_id = $1 ORDER BY d.scheduled_for`, [req.user.id]);
  res.json({ deliveries });
});

r.patch('/:id', async (req, res) => {
  const d = await one(`SELECT d.*, t.seller_id, t.buyer_id FROM deliveries d JOIN transactions t ON t.id = d.transaction_id
    WHERE d.id = $1 AND (t.seller_id = $2 OR t.buyer_id = $2)`, [req.params.id, req.user.id]);
  if (!d) throw notFound('Delivery');
  const b = parse(z.object({
    status: z.enum(['planned', 'picked_up', 'delivered', 'cancelled']).optional(),
    scheduled_for: z.coerce.date().optional(),
    pickup_place: z.string().trim().max(160).optional(),
    dropoff_place: z.string().trim().max(160).optional(),
    driver_name: z.string().trim().max(80).optional(),
    driver_phone: z.string().trim().max(20).optional(),
  }), req.body);
  const delivery = await one(`UPDATE deliveries SET status = COALESCE($2,status), scheduled_for = COALESCE($3,scheduled_for),
    pickup_place = COALESCE($4,pickup_place), dropoff_place = COALESCE($5,dropoff_place),
    driver_name = COALESCE($6,driver_name), driver_phone = COALESCE($7,driver_phone), updated_at = now()
    WHERE id = $1 RETURNING *`,
  [d.id, b.status ?? null, b.scheduled_for ?? null, b.pickup_place ?? null, b.dropoff_place ?? null, b.driver_name ?? null, b.driver_phone ?? null]);
  const STATUS_AR = { planned: 'مبرمج', picked_up: 'المحصول خرج', delivered: 'وصل', cancelled: 'ملغى' };
  if (b.status && b.status !== d.status) {
    await notify(req.user.id === d.seller_id ? d.buyer_id : d.seller_id, { type: 'delivery',
      title_ar: `التوصيل: ${STATUS_AR[b.status]}`, body_ar: `${delivery.pickup_place} ← ${delivery.dropoff_place}`,
      link: { screen: 'delivery', delivery_id: delivery.id } });
  }
  res.json({ delivery });
});

export default r;
