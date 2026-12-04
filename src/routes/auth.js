// Sign-up screen (التسجيل والتفضيلات): account + land + preferences in one step.
import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { one, db } from '../db.js';
import { parse, HttpError, uuid } from '../lib/http.js';
import { signToken } from '../lib/auth.js';
import { GOVERNORATES } from '../lib/geo.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: { code: 'too_many_attempts', message: 'Too many attempts. Wait 15 minutes and try again' } } });

// Tunisian mobile numbers: 8 digits, optionally written with +216 or 00216.
export const phone = z.string().trim().transform(s => s.replace(/[\s-]/g, ''))
  .refine(s => /^(\+216|00216)?\d{8}$/.test(s), 'Use an 8-digit Tunisian number')
  .transform(s => '+216' + s.slice(-8));
// "استعملي 8 أحرف على الأقل، مع أرقام"
export const password = z.string().min(8, 'At least 8 characters')
  .refine(s => /\d/.test(s) && /[^\d\s]/.test(s), 'Use letters and numbers');
export const governorateKey = z.string().trim().toLowerCase()
  .refine(v => GOVERNORATES.some(g => g.key === v), 'Unknown governorate');
export const activity = z.enum(['vegetables', 'olives', 'fruits', 'grains']);
const cropKey = z.string().trim().toLowerCase().max(40);

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone, password,
  role: z.enum(['worker', 'buyer']).default('worker'),
  governorate: governorateKey.optional(),
  delegation: z.string().trim().max(60).optional(),
  activities: z.array(activity).max(4).default([]),
  favorite_crops: z.array(cropKey).max(20).default([]),
  followed_market_ids: z.array(uuid).max(10).default([]),
  farm_area_ha: z.coerce.number().min(0).max(100000).optional(),
  language: z.enum(['ar-TN', 'fr', 'en']).default('ar-TN'),
  accept_terms: z.literal(true, { message: 'Accept the terms to create an account' }),
  // buyers only
  company: z.string().trim().max(120).optional(),
  regions: z.array(z.string().trim().toLowerCase()).max(24).optional(),
});

export async function setFollowedMarkets(t, userId, marketIds) {
  await t.query('DELETE FROM user_markets WHERE user_id = $1', [userId]);
  const unique = [...new Set(marketIds)];
  for (const [i, id] of unique.entries()) {
    await t.query('INSERT INTO user_markets (user_id, market_id, position) VALUES ($1,$2,$3)', [userId, id, i]);
  }
}

r.post('/register', limiter, async (req, res) => {
  const b = parse(registerSchema, req.body);
  const hash = await bcrypt.hash(b.password, 10);
  const user = await db().tx(async t => {
    const u = (await t.query(
      `INSERT INTO users (phone, name, password_hash, role, governorate, delegation, activities, favorite_crops,
         farm_area_ha, language, terms_accepted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
       RETURNING id, phone, name, role, governorate, delegation, activities, favorite_crops, farm_area_ha, language, created_at`,
      [b.phone, b.name, hash, b.role, b.governorate ?? null, b.delegation ?? null, b.activities, b.favorite_crops,
        b.farm_area_ha ?? null, b.language])).rows[0];
    await setFollowedMarkets(t, u.id, b.followed_market_ids);
    if (b.role === 'buyer') {
      await t.query('INSERT INTO buyer_profiles (user_id, company, crops, regions) VALUES ($1,$2,$3,$4)',
        [u.id, b.company || null, b.favorite_crops, b.regions || (b.governorate ? [b.governorate] : [])]);
    }
    return u;
  }).catch(e => {
    if (e.code === '23505') throw new HttpError(409, 'phone_taken', 'This phone number already has an account');
    if (e.code === '23503') throw new HttpError(400, 'unknown_market', 'One of the chosen markets does not exist');
    throw e;
  });
  res.status(201).json({ token: signToken(user), user });
});

r.post('/login', limiter, async (req, res) => {
  const b = parse(z.object({ phone, password: z.string() }), req.body);
  const u = await one('SELECT id, role, password_hash FROM users WHERE phone = $1', [b.phone]);
  if (!u || !(await bcrypt.compare(b.password, u.password_hash))) {
    throw new HttpError(401, 'wrong_credentials', 'Phone number or password is wrong');
  }
  const user = await one(`SELECT id, phone, name, role, governorate, delegation, language FROM users WHERE id = $1`, [u.id]);
  res.json({ token: signToken(user), user });
});

// Sign-out is done on the phone by deleting the token; this endpoint exists so the app has one to call.
r.post('/logout', (_req, res) => res.status(204).end());

export default r;
