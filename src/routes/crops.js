// Product catalogue (crops). Farmers search it before declaring a price and can add a missing product.
// There is one catalogue for the whole platform: the same table the market prices already use.
import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { many, one } from '../db.js';
import { parse, HttpError } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';

const r = Router();

export const CATEGORIES = ['vegetables', 'fruits', 'olives', 'grains', 'dairy', 'herbs', 'other'];
export const UNITS = ['kg', 'L', 'pcs'];
const FIELDS = 'key, name_ar, name_fr, name_en, category, unit, image_url, created_by IS NOT NULL AS added_by_farmer';

// Comparable form of a product name: no accents or Arabic diacritics, one spelling of alef / taa marbuta,
// lower case, single spaces, and no French/English plural "s".
export function normName(s = '') {
  return String(s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .split(' ').map(w => (w.length > 3 && /[a-z]s$/.test(w) ? w.slice(0, -1) : w)).join(' ');
}

const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

async function findSame(names) {
  const wanted = new Set(names.filter(Boolean).map(normName).filter(Boolean));
  const all = await many(`SELECT ${FIELDS} FROM crops`);
  return all.find(c => [c.key, c.name_ar, c.name_fr, c.name_en].some(n => n && wanted.has(normName(n)))) || null;
}

// Search (use it before creating a product, to avoid duplicates).
r.get('/', async (req, res) => {
  const f = parse(z.object({
    q: z.string().trim().max(40).optional(),
    category: z.enum(CATEGORIES).optional(),
  }), req.query);
  let rows = await many(`SELECT ${FIELDS} FROM crops ${f.category ? 'WHERE category = $1' : ''} ORDER BY category, name_ar`,
    f.category ? [f.category] : []);
  if (f.q) {
    const needle = normName(f.q);
    rows = rows.filter(c => [c.key, c.name_ar, c.name_fr, c.name_en].some(n => n && normName(n).includes(needle)));
  }
  res.json({ count: rows.length, crops: rows });
});

// Add a missing product. Farmers (worker accounts) and admins only.
r.post('/', requireRole('worker', 'admin'), async (req, res) => {
  const b = parse(z.object({
    // Optional stable key, used by the mobile app for its own products (e.g. "onion").
    key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,29}$/, 'Use lowercase letters, digits and _').optional(),
    name: z.string().trim().min(2).max(40),
    name_ar: z.string().trim().min(2).max(40).optional(),
    name_fr: z.string().trim().min(2).max(40).optional(),
    category: z.enum(CATEGORIES),
    unit: z.enum(UNITS).default('kg'),
    image_url: z.string().trim().url().max(500).refine(u => /^https:\/\//.test(u), 'Use an https address').optional(),
  }), req.body);

  const same = await findSame([b.name, b.name_ar, b.name_fr]);
  if (same) throw new HttpError(409, 'crop_exists', 'This product is already in the catalogue', { crop: same });

  let key = b.key || slug(b.name_fr || b.name) || `p_${crypto.randomBytes(3).toString('hex')}`;
  if (await one('SELECT 1 FROM crops WHERE key = $1', [key])) key = `${key.slice(0, 24)}_${crypto.randomBytes(2).toString('hex')}`;
  const isArabic = /[؀-ۿ]/.test(b.name);
  const crop = await one(
    `INSERT INTO crops (key, name_ar, name_fr, name_en, category, unit, image_url, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${FIELDS}`,
    [key, b.name_ar || b.name, b.name_fr || (isArabic ? null : b.name), isArabic ? null : b.name,
      b.category, b.unit, b.image_url ?? null, req.user.id]);
  res.status(201).json({ crop });
});

export default r;
