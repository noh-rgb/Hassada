// Participatory prices: recalculating the daily statistics and reading them back.
import { many } from '../db.js';
import { config } from '../config.js';
import { summarize, iqrFences } from './priceStats.js';

export const NOTE_EN = 'Estimates calculated from prices declared by farmers. They are not official or guaranteed prices.';
export const NOTE_AR = 'تقديرات محسوبة من الأسعار التي صرّحت بها الفلاحات. ليست أسعارًا رسمية أو مضمونة.';

// Recompute one product's statistics for one day and unit, for Tunisia ('all') and for each governorate.
// Runs inside the caller's transaction (t). An advisory lock serialises recalculations of the same
// product-day, so two declarations arriving together cannot overwrite each other's result.
export async function recomputeDay(t, crop, unit, date) {
  await t.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`price:${crop}:${unit}:${date}`]);
  const rows = (await t.query(
    `SELECT id, price, governorate FROM price_contributions
     WHERE crop = $1 AND unit = $2 AND contribution_date = $3 AND status = 'valid'`, [crop, unit, date])).rows;
  const minCount = config.priceMinContributions;

  // Flag outliers against the national distribution (kept, never deleted).
  const sorted = rows.map(r => Number(r.price)).sort((a, b) => a - b);
  const fences = sorted.length >= minCount ? iqrFences(sorted) : null;
  for (const r of rows) {
    const flag = !!fences && (Number(r.price) < fences.low || Number(r.price) > fences.high);
    await t.query('UPDATE price_contributions SET is_outlier = $2 WHERE id = $1 AND is_outlier <> $2', [r.id, flag]);
  }

  const scopes = new Map([['all', rows]]);
  for (const r of rows) if (r.governorate) scopes.set(r.governorate, [...(scopes.get(r.governorate) || []), r]);

  const kept = [];
  for (const [scope, list] of scopes) {
    const s = summarize(list.map(r => r.price), { minCount });
    if (s.status === 'none') continue;
    kept.push(scope);
    await t.query(
      `INSERT INTO daily_price_stats (crop, unit, stat_date, scope, contributions, status, median, q1, q3, price_min, price_max, outliers, computed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
       ON CONFLICT (crop, unit, stat_date, scope) DO UPDATE SET
         contributions = EXCLUDED.contributions, status = EXCLUDED.status, median = EXCLUDED.median,
         q1 = EXCLUDED.q1, q3 = EXCLUDED.q3, price_min = EXCLUDED.price_min, price_max = EXCLUDED.price_max,
         outliers = EXCLUDED.outliers, computed_at = now()`,
      [crop, unit, date, scope, s.count, s.status, s.median ?? null, s.q1 ?? null, s.q3 ?? null,
        s.status === 'ok' ? s.min : null, s.status === 'ok' ? s.max : null, s.outliers ?? 0]);
  }
  // A scope left with no valid declaration (after a moderator rejects one) has no row for that day.
  await t.query(`DELETE FROM daily_price_stats WHERE crop = $1 AND unit = $2 AND stat_date = $3 AND NOT (scope = ANY($4::text[]))`,
    [crop, unit, date, kept]);
  return summarize(rows.map(r => r.price), { minCount });
}

const toStat = r => ({
  crop: r.crop,
  name_ar: r.name_ar, name_fr: r.name_fr, name_en: r.name_en,
  category: r.category, image_url: r.image_url,
  unit: r.unit,
  date: r.stat_date ?? null,
  status: r.status ?? 'none',
  contributions: r.contributions ?? 0,
  median: r.status === 'ok' ? r.median : null,
  q1: r.status === 'ok' ? r.q1 : null,
  q3: r.status === 'ok' ? r.q3 : null,
  min: r.status === 'ok' ? r.price_min : null,
  max: r.status === 'ok' ? r.price_max : null,
  outliers: r.outliers ?? 0,
  updated_at: r.computed_at ?? null,
});

// Every catalogue product with its statistics for one day (status 'none' when nobody declared).
// A product declared in several units appears once per unit; never mixed.
export async function communityPrices({ date, scope = 'all', category, q } = {}) {
  const params = [date, scope];
  const where = [];
  if (category) { params.push(category); where.push(`c.category = $${params.length}`); }
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    const p = `$${params.length}`;
    where.push(`(lower(c.key) LIKE ${p} OR lower(c.name_ar) LIKE ${p} OR lower(coalesce(c.name_fr,'')) LIKE ${p} OR lower(coalesce(c.name_en,'')) LIKE ${p})`);
  }
  const rows = await many(`
    SELECT c.key AS crop, c.name_ar, c.name_fr, c.name_en, c.category, c.image_url,
           coalesce(s.unit, c.unit) AS unit, s.stat_date, s.status, s.contributions, s.median, s.q1, s.q3,
           s.price_min, s.price_max, s.outliers, s.computed_at
    FROM crops c
    LEFT JOIN daily_price_stats s ON s.crop = c.key AND s.stat_date = $1 AND s.scope = $2
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY (s.status = 'ok') DESC NULLS LAST, s.contributions DESC NULLS LAST, c.category, c.key`, params);
  return rows.map(toStat);
}

// Daily history of one product and unit (median, Q1, Q3, count) for the chart.
export async function communityHistory({ crop, unit, days = 30, scope = 'all', until }) {
  const rows = await many(`
    SELECT c.key AS crop, c.name_ar, c.name_fr, c.name_en, c.category, c.image_url,
           s.unit, s.stat_date, s.status, s.contributions, s.median, s.q1, s.q3, s.price_min, s.price_max, s.outliers, s.computed_at
    FROM daily_price_stats s JOIN crops c ON c.key = s.crop
    WHERE s.crop = $1 AND s.unit = $2 AND s.scope = $3
      AND s.stat_date <= $4::date AND s.stat_date > ($4::date - $5::int)
    ORDER BY s.stat_date`, [crop, unit, scope, until, days]);
  return rows.map(toStat);
}
