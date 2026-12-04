// Account screen (حسابي): profile, land, favourite products, followed markets, alert settings.
import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { one, many, q, db } from '../db.js';
import { parse, HttpError, uuid } from '../lib/http.js';
import { password, governorateKey, activity, setFollowedMarkets } from './auth.js';
import { governorate, ACTIVITIES } from '../lib/geo.js';
import { notify } from '../lib/notify.js';

const r = Router();

export async function profile(user) {
  const [crops, markets, buyer, coops] = await Promise.all([
    many('SELECT key, name_ar, category, image_url FROM crops WHERE key = ANY($1::text[])', [user.favorite_crops]),
    many(`SELECT m.id, m.short_name_ar, m.name_ar, m.governorate FROM user_markets um JOIN markets m ON m.id = um.market_id
      WHERE um.user_id = $1 ORDER BY um.position`, [user.id]),
    one('SELECT company, crops, regions, verified FROM buyer_profiles WHERE user_id = $1', [user.id]),
    many(`SELECT c.id, c.name, m.role, m.share_totals FROM coop_members m JOIN cooperatives c ON c.id = m.coop_id
      WHERE m.user_id = $1`, [user.id]),
  ]);
  const g = governorate(user.governorate);
  const { market_ids, ...u } = user;
  return {
    user: u,
    // "فلاحة من قربة، نابل"
    subtitle_ar: (() => {
      const place = [user.delegation, g?.name_ar].filter(Boolean).join('، ');
      const who = user.role === 'buyer' ? 'مشتري' : 'فلاحة';
      return place ? `${who} من ${place}` : who;
    })(),
    member_since: user.created_at,
    land: {
      governorate: user.governorate, governorate_ar: g?.name_ar ?? null, delegation: user.delegation,
      activities: user.activities.map(k => ACTIVITIES.find(a => a.key === k) || { key: k, name_ar: k }),
      farm_area_ha: user.farm_area_ha,
    },
    favorite_crops: user.favorite_crops.map(k => crops.find(c => c.key === k) || { key: k, name_ar: k }),
    followed_markets: markets,
    alerts: { prices: user.notify_prices, weather_and_seasons: user.notify_weather },
    buyer_profile: buyer,
    cooperatives: coops,
  };
}

r.get('/', async (req, res) => res.json(await profile(req.user)));

r.patch('/', async (req, res) => {
  const b = parse(z.object({
    name: z.string().trim().min(2).max(80).optional(),
    governorate: governorateKey.optional(),
    delegation: z.string().trim().max(60).nullable().optional(),
    activities: z.array(activity).max(4).optional(),
    favorite_crops: z.array(z.string().trim().toLowerCase().max(40)).max(20).optional(),
    followed_market_ids: z.array(uuid).max(10).optional(),
    farm_area_ha: z.coerce.number().min(0).max(100000).nullable().optional(),
    avatar_url: z.string().url().max(500).nullable().optional(),
    notify_prices: z.boolean().optional(),
    notify_weather: z.boolean().optional(),
    language: z.enum(['ar-TN', 'fr', 'en']).optional(),
    current_password: z.string().optional(),
    new_password: password.optional(),
  }), req.body);

  if (b.new_password) {
    const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!b.current_password || !(await bcrypt.compare(b.current_password, u.password_hash))) {
      throw new HttpError(403, 'wrong_password', 'Your current password is wrong');
    }
    await q('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await bcrypt.hash(b.new_password, 10)]);
  }
  const fields = ['name', 'governorate', 'delegation', 'activities', 'favorite_crops', 'farm_area_ha', 'avatar_url',
    'notify_prices', 'notify_weather', 'language'].filter(k => k in b);
  await db().tx(async t => {
    if (fields.length) {
      await t.query(`UPDATE users SET ${fields.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [req.user.id, ...fields.map(k => b[k])]);
    }
    if (b.followed_market_ids) await setFollowedMarkets(t, req.user.id, b.followed_market_ids);
  }).catch(e => {
    if (e.code === '23503') throw new HttpError(400, 'unknown_market', 'One of the chosen markets does not exist');
    throw e;
  });
  // "البطاطا في قائمة متابعتك": one alert per newly added favourite
  if (b.favorite_crops) {
    const added = b.favorite_crops.filter(c => !req.user.favorite_crops.includes(c));
    for (const c of await many('SELECT key, name_ar FROM crops WHERE key = ANY($1::text[])', [added])) {
      await notify(req.user.id, { type: 'favorite', title_ar: `${c.name_ar} في قائمة متابعتك`,
        body_ar: `أضفنا ${c.name_ar} لمنتوجاتك المفضّلة. تلقاي أسعارها في الرئيسية وفي قائمة الأسعار.`,
        link: { screen: 'prices', crop: c.key } });
    }
  }
  const fresh = await one(`SELECT id, phone, name, role, governorate, delegation, activities, favorite_crops, farm_area_ha,
    avatar_url, notify_prices, notify_weather, language, created_at FROM users WHERE id = $1`, [req.user.id]);
  res.json(await profile(fresh));
});

// Data ownership: everything the app holds about this person, in one download.
r.get('/export', async (req, res) => {
  const id = req.user.id;
  const [batches, carts, listings, offers, transactions, receipts, coops, alerts] = await Promise.all([
    many('SELECT * FROM batches WHERE owner_id = $1 ORDER BY recorded_at', [id]),
    many('SELECT * FROM carts WHERE owner_id = $1', [id]),
    many('SELECT * FROM listings WHERE seller_id = $1', [id]),
    many('SELECT * FROM offers WHERE buyer_id = $1', [id]),
    many('SELECT * FROM transactions WHERE seller_id = $1 OR buyer_id = $1', [id]),
    many('SELECT id, code, payload, created_at, revoked_at FROM receipts WHERE owner_id = $1', [id]),
    many('SELECT coop_id, role, share_totals, joined_at FROM coop_members WHERE user_id = $1', [id]),
    many('SELECT type, title_ar, body_ar, created_at, read_at FROM notifications WHERE user_id = $1', [id]),
  ]);
  res.set('Content-Disposition', 'attachment; filename="hassada-my-data.json"');
  res.json({ exported_at: new Date().toISOString(), ...(await profile(req.user)), batches, carts, listings, offers,
    transactions, receipts, cooperatives: coops, alerts });
});

r.delete('/', async (req, res) => {
  const b = parse(z.object({ password: z.string() }), req.body);
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(b.password, u.password_hash))) throw new HttpError(403, 'wrong_password', 'Password is wrong');
  await q('DELETE FROM users WHERE id = $1', [req.user.id]);
  res.status(204).end();
});

export default r;
