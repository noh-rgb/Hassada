import { many } from '../db.js';

// Arabic number style used in the app: 2,40
export const fmtAr = n => Number(n).toFixed(2).replace('.', ',');
const round1 = n => Math.round(n * 10) / 10;
const round3 = n => Math.round(n * 1000) / 1000;

// Latest lowest / average / highest price per market, crop and quality,
// with the change of the average since that market's previous price.
export async function latestPrices({ crop, marketId, marketIds, category, q, governorate, quality = 'medium' } = {}) {
  const params = [quality];
  const where = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (crop) add('a.crop = ?', crop);
  if (marketId) add('a.market_id = ?', marketId);
  if (marketIds?.length) add('a.market_id = ANY(?::uuid[])', marketIds);
  if (category) add('c.category = ?', category);
  if (governorate) add('m.governorate = ?', governorate);
  if (q) add(`(c.name_ar ILIKE ? OR c.key ILIKE $${params.length} OR c.name_fr ILIKE $${params.length})`, `%${q}%`);
  const rows = await many(`
    WITH ranked AS (
      SELECT *, row_number() OVER (PARTITION BY market_id, crop, quality ORDER BY price_date DESC) AS rn
      FROM market_prices WHERE quality = $1
    )
    SELECT a.market_id, m.short_name_ar AS market, m.name_ar AS market_full_name, m.governorate,
           a.crop, c.name_ar AS crop_ar, c.category, c.image_url, a.quality,
           a.price_min, a.price_avg, a.price_max, a.price_date, b.price_avg AS previous_avg
    FROM ranked a
    JOIN markets m ON m.id = a.market_id
    JOIN crops c ON c.key = a.crop
    LEFT JOIN ranked b ON b.market_id = a.market_id AND b.crop = a.crop AND b.rn = 2
    WHERE a.rn = 1 ${where.length ? 'AND ' + where.join(' AND ') : ''}
    ORDER BY c.category, c.key, m.short_name_ar`, params);
  return rows.map(r => ({
    ...r,
    change_pct: r.previous_avg ? round1(((r.price_avg - r.previous_avg) / r.previous_avg) * 100) : null,
  }));
}

// "Where should I sell?" One crop across markets, best average first, with a short insight
// comparing the best market with the user's own market (or the second best).
export async function compareMarkets(crop, { quality = 'medium', myMarketIds = [] } = {}) {
  const rows = (await latestPrices({ crop, quality })).sort((a, b) => b.price_avg - a.price_avg);
  if (!rows.length) return { crop, quality, markets: [], insight: null };
  const best = rows[0];
  const ref = rows.find(r => r.market_id !== best.market_id && myMarketIds.includes(r.market_id)) || rows[1];
  const insight = ref && {
    best_market_id: best.market_id,
    best_market: best.market,
    reference_market: ref.market,
    diff_tnd: round3(best.price_avg - ref.price_avg),
    title_ar: `${best.market}: أعلى متوسط سعر`,
    body_ar: `${fmtAr(best.price_avg)} د.ت / كغ، أعلى بـ ${fmtAr(best.price_avg - ref.price_avg)} د.ت من ${ref.market}. قارني أيضًا كلفة النقل والعمولة قبل القرار.`,
  };
  return {
    crop, crop_ar: best.crop_ar, quality,
    price_date: rows.map(r => r.price_date).sort().at(-1),
    market_count: rows.length,
    scale_max_tnd: Math.ceil(Math.max(...rows.map(r => r.price_max))),
    markets: rows.map(({ market_id, market, governorate, price_min, price_avg, price_max, price_date, change_pct }) =>
      ({ market_id, market, governorate, price_min, price_avg, price_max, price_date, change_pct })),
    insight,
    note_ar: 'بيانات توضيحية، وليست أسعارًا أو توقعات مباشرة.',
  };
}

// Compares one offered or asked price with current market averages for the same crop.
// Plain statistics the worker can check, not a prediction.
export async function comparePrice(crop, priceTnd, quality = 'medium') {
  const latest = await latestPrices({ crop, quality });
  if (!latest.length) return { crop, price_tnd: priceTnd, markets: [], verdict: 'no_data', message: 'No market prices for this crop yet' };
  const values = latest.map(r => r.price_avg);
  const avg = values.reduce((s, v) => s + v, 0) / values.length;
  const diffPct = round1(((priceTnd - avg) / avg) * 100);
  const verdict = diffPct <= -10 ? 'below_market' : diffPct >= 10 ? 'above_market' : 'fair';
  const messages = {
    below_market: [`This price is ${Math.abs(diffPct)}% below the market average`, `السوم هذا أقل بـ ${Math.abs(diffPct)}% من متوسط السوق`],
    fair: ['This price is close to the market average', 'السوم هذا قريب من متوسط السوق'],
    above_market: [`This price is ${diffPct}% above the market average`, `السوم هذا أعلى بـ ${diffPct}% من متوسط السوق`],
  };
  return {
    crop, quality, price_tnd: priceTnd,
    market_avg_tnd: round3(avg),
    market_min_tnd: Math.min(...latest.map(r => r.price_min)),
    market_max_tnd: Math.max(...latest.map(r => r.price_max)),
    diff_pct: diffPct, verdict,
    message: messages[verdict][0], message_ar: messages[verdict][1],
    markets: latest,
    note: 'Indicative only: based on the latest recorded market prices, not a forecast.',
  };
}
