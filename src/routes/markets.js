// Markets map (خريطة الأسواق) and market cards. Reading is public; following needs an account.
import { Router } from 'express';
import { z } from 'zod';
import { one, many, q } from '../db.js';
import { parse, notFound, uuid } from '../lib/http.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { governorate } from '../lib/geo.js';
import { latestPrices } from '../lib/prices.js';
import { notify } from '../lib/notify.js';

const r = Router();
const CAT_AR = { vegetables: 'خضر', fruits: 'غلال', olives: 'زيتون', grains: 'حبوب' };
const HOURS_NOTE = 'توقيت توضيحي؛ تأكّدي من الإدارة قبل التنقّل.';

function km(aLat, aLng, bLat, bLng) {
  const rad = x => (x * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

function card(m, user, price) {
  return {
    id: m.id, name_ar: m.name_ar, short_name_ar: m.short_name_ar,
    governorate: m.governorate, governorate_ar: governorate(m.governorate)?.name_ar ?? null, city_ar: m.city_ar,
    location_ar: [m.city_ar, `ولاية ${governorate(m.governorate)?.name_ar ?? m.governorate}`].filter(Boolean).join('، '),
    lat: m.lat, lng: m.lng, interest: m.interest ?? null, // 'national' or 'regional' (official list)
    hours: { opens_at: m.opens_at, closes_at: m.closes_at, confirmed: m.hours_confirmed, note_ar: m.hours_confirmed ? null : HOURS_NOTE },
    categories: m.categories, categories_ar: m.categories.map(c => CAT_AR[c] || c).join(' و'),
    is_followed: user ? user.market_ids.includes(m.id) : false,
    directions_url: `https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lng}`,
    contact_url: m.contact_url,
    price: price ? { crop: price.crop, crop_ar: price.crop_ar, price_avg: price.price_avg, change_pct: price.change_pct, price_date: price.price_date } : null,
    ...(m.distance_km !== undefined ? { distance_km: m.distance_km } : {}),
  };
}

// Map and list. ?crop picks the price shown on each card (default: the user's first favourite, else tomato).
r.get('/', async (req, res) => {
  const f = parse(z.object({
    governorate: z.string().toLowerCase().optional(),
    near: z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/).optional(),
    crop: z.string().toLowerCase().optional(),
  }), req.query);
  let markets = await many(`SELECT * FROM markets WHERE ($1::text IS NULL OR governorate = $1) ORDER BY short_name_ar`, [f.governorate ?? null]);
  if (f.near) {
    const [lat, lng] = f.near.split(',').map(Number);
    markets = markets.map(m => ({ ...m, distance_km: km(lat, lng, m.lat, m.lng) })).sort((a, b) => a.distance_km - b.distance_km);
  }
  const crop = f.crop || req.user?.favorite_crops?.[0] || 'tomato';
  const prices = await latestPrices({ crop });
  res.json({
    crop,
    markets: markets.map(m => card(m, req.user, prices.find(p => p.market_id === m.id))),
    map_note_ar: 'أسواق جملة · خريطة توضيحية',
  });
});

r.get('/:id', async (req, res) => {
  const id = parse(uuid, req.params.id);
  const m = await one('SELECT * FROM markets WHERE id = $1', [id]);
  if (!m) throw notFound('Market');
  const crop = parse(z.string().toLowerCase().optional(), req.query.crop) || req.user?.favorite_crops?.[0] || 'tomato';
  const prices = await latestPrices({ marketId: m.id });
  res.json({ market: card(m, req.user, prices.find(p => p.crop === crop)), prices });
});

r.post('/:id/follow', requireAuth, async (req, res) => {
  const id = parse(uuid, req.params.id);
  if (!(await one('SELECT 1 FROM markets WHERE id = $1', [id]))) throw notFound('Market');
  await q(`INSERT INTO user_markets (user_id, market_id, position)
    VALUES ($1, $2, (SELECT coalesce(max(position) + 1, 0) FROM user_markets WHERE user_id = $1)) ON CONFLICT DO NOTHING`, [req.user.id, id]);
  res.json({ followed: true });
});

r.delete('/:id/follow', requireAuth, async (req, res) => {
  await q('DELETE FROM user_markets WHERE user_id = $1 AND market_id = $2', [req.user.id, parse(uuid, req.params.id)]);
  res.json({ followed: false });
});

const marketInput = z.object({
  name_ar: z.string().trim().min(2), short_name_ar: z.string().trim().min(2),
  governorate: z.string().toLowerCase(), city_ar: z.string().trim().optional(),
  lat: z.coerce.number().min(30).max(38), lng: z.coerce.number().min(7).max(12),
  opens_at: z.string().regex(/^\d{2}:\d{2}$/).optional(), closes_at: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  hours_confirmed: z.boolean().optional(), categories: z.array(z.enum(['vegetables', 'fruits', 'olives', 'grains'])).optional(),
  contact_url: z.string().url().nullable().optional(),
});

r.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  const b = parse(marketInput, req.body);
  const m = await one(`INSERT INTO markets (name_ar, short_name_ar, governorate, city_ar, lat, lng, opens_at, closes_at,
      hours_confirmed, categories, contact_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9,false),coalesce($10,'{vegetables,fruits}'),$11) RETURNING *`,
  [b.name_ar, b.short_name_ar, b.governorate, b.city_ar ?? null, b.lat, b.lng, b.opens_at ?? null, b.closes_at ?? null,
    b.hours_confirmed ?? null, b.categories ?? null, b.contact_url ?? null]);
  res.status(201).json({ market: card(m, null) });
});

// Updating a market card tells its followers ("تحديث بطاقة سوق بئر القصعة").
r.patch('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = parse(uuid, req.params.id);
  const b = parse(marketInput.partial(), req.body);
  const keys = Object.keys(b);
  if (!keys.length) throw notFound('Changes');
  const m = await one(`UPDATE markets SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now()
    WHERE id = $1 RETURNING *`, [id, ...keys.map(k => b[k])]);
  if (!m) throw notFound('Market');
  const followers = (await many('SELECT user_id FROM user_markets WHERE market_id = $1', [id])).map(x => x.user_id);
  await notify(followers, { type: 'market', title_ar: `تحديث بطاقة سوق ${m.short_name_ar}`,
    body_ar: 'تفاصيل الموقع والتوقيت التوضيحي موجودة في بطاقة السوق. تأكّدي قبل التنقّل.',
    link: { screen: 'market', market_id: m.id } });
  res.json({ market: card(m, req.user) });
});

export default r;
