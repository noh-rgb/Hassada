// Home screen (الرئيسية), mobile and desktop: everything in one request.
import { Router } from 'express';
import { one, many } from '../db.js';
import { weatherFor, dateLabelAr } from '../lib/weather.js';
import { latestPrices } from '../lib/prices.js';
import { governorate } from '../lib/geo.js';
import { shapeTip } from './tips.js';

const r = Router();

r.get('/', async (req, res) => {
  const u = req.user;
  const month = new Date().getMonth() + 1;
  const g = governorate(u.governorate);
  const [weather, cart, allPrices, tip, unread, inventory] = await Promise.all([
    weatherFor(u.governorate, u.delegation),
    one(`SELECT id, name, capacity_kg, last_reading, last_reading_at FROM carts WHERE owner_id = $1
      ORDER BY last_reading_at DESC NULLS LAST LIMIT 1`, [u.id]),
    latestPrices(),
    one(`SELECT t.*, EXISTS (SELECT 1 FROM saved_tips s WHERE s.tip_id = t.id AND s.user_id = $1) AS saved
      FROM tips t WHERE $2 = ANY(t.months)
      ORDER BY (t.crop = ANY($3::text[])) DESC NULLS LAST, t.published_at DESC LIMIT 1`, [u.id, month, u.favorite_crops]),
    one('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]),
    many(`SELECT crop, sum(net_kg) AS net_kg FROM batches WHERE owner_id = $1 AND deleted_at IS NULL
      GROUP BY crop ORDER BY net_kg DESC LIMIT 5`, [u.id]),
  ]);

  // Main market: the first one she follows, else the market with the most prices.
  const byMarket = new Map();
  for (const p of allPrices) byMarket.set(p.market_id, [...(byMarket.get(p.market_id) || []), p]);
  const mainId = u.market_ids.find(id => byMarket.has(id))
    || [...byMarket.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  const mainPrices = byMarket.get(mainId) || [];
  const fav = u.favorite_crops.length ? mainPrices.filter(p => u.favorite_crops.includes(p.crop)) : [];
  const items = (fav.length ? fav.sort((a, b) => u.favorite_crops.indexOf(a.crop) - u.favorite_crops.indexOf(b.crop)) : mainPrices).slice(0, 3);
  const firstCrop = items[0];

  res.json({
    greeting: {
      name: u.name.split(' ')[0],
      title_ar: `عسلامة يا ${u.name.split(' ')[0]}`,
      subtitle_ar: 'نهارك مبروك، وخير أرضك بين يديك.',
    },
    location: { governorate: u.governorate, governorate_ar: g?.name_ar ?? null, delegation: u.delegation,
      label_ar: [g?.name_ar, u.delegation].filter(Boolean).join(' · ') || null },
    date_label_ar: dateLabelAr(),
    weather: weather && {
      ...weather.current, max_c: weather.today.max_c, min_c: weather.today.min_c,
      short_advice_ar: weather.short_advice_ar,
    },
    weather_alert: weather?.alerts[0] ?? null,
    shortcuts: { alerts_unread: unread.n },
    stats: {
      // "↑ 8% الطماطم مقارنة بالأمس"
      favorite_change: firstCrop ? { crop: firstCrop.crop, crop_ar: firstCrop.crop_ar, change_pct: firstCrop.change_pct, market: firstCrop.market } : null,
      // "4 أسواق للمقارنة قبل البيع"
      markets_to_compare: firstCrop ? allPrices.filter(p => p.crop === firstCrop.crop).length : 0,
      // "العربة الذكية: الوزن الحالي للمحصول"
      cart: cart && { id: cart.id, name: cart.name, capacity_kg: cart.capacity_kg,
        current_net_kg: cart.last_reading?.net_kg ?? null, reading_at: cart.last_reading_at },
    },
    today_prices: {
      market_id: mainId ?? null, market: mainPrices[0]?.market ?? null,
      price_date: mainPrices.map(p => p.price_date).sort().at(-1) ?? null,
      items: items.map(({ crop, crop_ar, image_url, quality, price_min, price_avg, price_max, change_pct }) =>
        ({ crop, crop_ar, image_url, quality, price_min, price_avg, price_max, change_pct })),
    },
    seasonal_tip: tip ? shapeTip(tip, false) : null,
    inventory,
    note_ar: 'بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.',
  });
});

export default r;
