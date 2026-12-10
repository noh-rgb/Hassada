// Market prices (أسعار السوق) and the market comparison screen (مقارنة الأسواق / وين تبيعي صابتك؟).
import { Router } from 'express';
import { z } from 'zod';
import { many, db } from '../db.js';
import { parse, tnd, crop, uuid } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { latestPrices, compareMarkets, comparePrice, fmtAr } from '../lib/prices.js';
import { notify } from '../lib/notify.js';
import { communityPrices, communityHistory, NOTE_EN, NOTE_AR } from '../lib/communityPrices.js';
import { tunisDate } from '../lib/priceStats.js';
import { config } from '../config.js';

const r = Router();
const quality = z.enum(['excellent', 'good', 'medium']).default('medium');

// List with search (لوّجي على منتوج), market / governorate filters and the All / Vegetables / Fruits tabs.
r.get('/', async (req, res) => {
  const f = parse(z.object({
    q: z.string().trim().max(40).optional(),
    crop: z.string().toLowerCase().optional(),
    market_id: uuid.optional(),
    governorate: z.string().toLowerCase().optional(),
    category: z.enum(['vegetables', 'fruits', 'olives', 'grains']).optional(),
    quality,
  }), req.query);
  const prices = await latestPrices({ ...f, marketId: f.market_id });
  res.json({
    price_date: prices.map(p => p.price_date).sort().at(-1) ?? null,
    count: prices.length,
    prices,
    note_ar: 'التغيّر مقارنة بالأمس. تختلف الأسعار حسب الجودة والكمية.',
  });
});

// Participatory prices: today's estimate per product (median, Q1–Q3, number of declarations).
// Products nobody declared today are listed with status 'none'; no price is ever invented.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const categoryFilter = z.enum(['vegetables', 'fruits', 'olives', 'grains', 'dairy', 'herbs', 'other']);
r.get('/community', async (req, res) => {
  const f = parse(z.object({
    date: isoDate.optional(),
    q: z.string().trim().max(40).optional(),
    category: categoryFilter.optional(),
    governorate: z.string().trim().toLowerCase().max(40).optional(),
  }), req.query);
  const date = f.date ?? tunisDate();
  const prices = await communityPrices({ date, scope: f.governorate || 'all', category: f.category, q: f.q });
  res.json({
    date, scope: f.governorate || 'all', min_contributions: config.priceMinContributions,
    count: prices.length, prices, note: NOTE_EN, note_ar: NOTE_AR,
  });
});

r.get('/community/history', async (req, res) => {
  const f = parse(z.object({
    crop: z.string().trim().toLowerCase().min(1).max(40),
    unit: z.enum(['kg', 'L', 'pcs']).default('kg'),
    days: z.coerce.number().int().min(1).max(365).default(30),
    governorate: z.string().trim().toLowerCase().max(40).optional(),
  }), req.query);
  const history = await communityHistory({ crop: f.crop, unit: f.unit, days: f.days, scope: f.governorate || 'all', until: tunisDate() });
  res.json({ crop: f.crop, unit: f.unit, days: f.days, min_contributions: config.priceMinContributions, history, note: NOTE_EN, note_ar: NOTE_AR });
});

r.get('/history', async (req, res) => {
  const f = parse(z.object({ crop, market_id: uuid.optional(), quality, days: z.coerce.number().int().min(1).max(365).default(30) }), req.query);
  const rows = await many(`SELECT m.short_name_ar AS market, p.market_id, p.price_date, p.price_min, p.price_avg, p.price_max
    FROM market_prices p JOIN markets m ON m.id = p.market_id
    WHERE p.crop = $1 AND p.quality = $2 AND ($3::uuid IS NULL OR p.market_id = $3) AND p.price_date >= current_date - $4::int
    ORDER BY p.price_date, m.short_name_ar`, [f.crop, f.quality, f.market_id ?? null, f.days]);
  res.json({ crop: f.crop, quality: f.quality, history: rows });
});

// "وين تبيعي صابتك؟": one product across all markets.
r.get('/markets', async (req, res) => {
  const f = parse(z.object({ crop, quality }), req.query);
  res.json(await compareMarkets(f.crop, { quality: f.quality, myMarketIds: req.user.market_ids }));
});

// "Is this a good price?" for one price per kg.
r.get('/compare', async (req, res) => {
  const f = parse(z.object({ crop, price: tnd, quality }), req.query);
  res.json({ comparison: await comparePrice(f.crop, f.price, f.quality) });
});

// Admins (or a scheduled import script) add the day's prices. Followers of a crop whose average moved
// by 5% or more get an alert ("الطماطم طلعت بـ 8%").
r.post('/', requireRole('admin'), async (req, res) => {
  const b = parse(z.object({
    prices: z.array(z.object({
      market_id: uuid, crop, quality,
      price_min: tnd, price_avg: tnd, price_max: tnd,
      price_date: z.coerce.date().default(() => new Date()),
      source: z.string().default('manual'),
    }).refine(p => p.price_min <= p.price_avg && p.price_avg <= p.price_max, 'Need min ≤ average ≤ max')).min(1).max(500),
  }), req.body);
  await db().tx(async t => {
    for (const p of b.prices) {
      await t.query(`INSERT INTO market_prices (market_id, crop, quality, price_min, price_avg, price_max, price_date, source)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (market_id, crop, quality, price_date)
        DO UPDATE SET price_min = EXCLUDED.price_min, price_avg = EXCLUDED.price_avg, price_max = EXCLUDED.price_max, source = EXCLUDED.source`,
      [p.market_id, p.crop, p.quality, p.price_min, p.price_avg, p.price_max, p.price_date.toISOString().slice(0, 10), p.source]);
    }
  });
  const alerts = await priceAlerts([...new Set(b.prices.map(p => p.crop))]);
  res.status(201).json({ saved: b.prices.length, alerts_sent: alerts });
});

async function priceAlerts(crops) {
  let sent = 0;
  for (const c of crops) {
    const rows = await latestPrices({ crop: c });
    const best = [...rows].sort((a, b) => b.price_avg - a.price_avg)[0];
    for (const p of rows.filter(x => x.change_pct !== null && Math.abs(x.change_pct) >= 5)) {
      const users = (await many(`SELECT u.id FROM users u WHERE $1 = ANY(u.favorite_crops)
        AND (EXISTS (SELECT 1 FROM user_markets um WHERE um.user_id = u.id AND um.market_id = $2)
          OR NOT EXISTS (SELECT 1 FROM user_markets um WHERE um.user_id = u.id))`, [c, p.market_id])).map(x => x.id);
      const up = p.change_pct > 0;
      const compare = best && best.market_id !== p.market_id ? ` قارني مع ${best.market}: ${fmtAr(best.price_avg)} د.ت / كغ.` : '';
      sent += await notify(users, {
        type: 'price',
        title_ar: `${p.crop_ar} ${up ? 'طلعت' : 'هبطت'} بـ ${Math.abs(Math.round(p.change_pct))}٪`,
        body_ar: `متوسط ${p.market} وصل ${fmtAr(p.price_avg)} د.ت / كغ.${compare}`,
        link: { screen: 'compare', crop: c },
        dedupe_key: `price:${c}:${p.market_id}:${p.price_date}`,
      });
    }
  }
  return sent;
}

export default r;
