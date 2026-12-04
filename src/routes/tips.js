// Farming tips (النصائح الفلاحية): home card, full article with steps, saved tips.
import { Router } from 'express';
import { z } from 'zod';
import { one, many, q } from '../db.js';
import { parse, notFound, uuid } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { notify } from '../lib/notify.js';

const r = Router();
const MONTHS = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DISCLAIMER = 'إرشادات عامة؛ عدّليها حسب أرضك والصنف واستشارة المرشدة الفلاحية.';
const COLS = `t.id, t.crop, t.title_ar, t.intro_ar, t.steps_ar, t.card_title_ar, t.card_body_ar, t.image_url, t.read_minutes,
  t.months, t.published_at, EXISTS (SELECT 1 FROM saved_tips s WHERE s.tip_id = t.id AND s.user_id = $1) AS saved`;

export const shapeTip = (t, full = true) => {
  const month = MONTHS[new Date(t.published_at).getMonth()];
  const base = {
    id: t.id, crop: t.crop, image_url: t.image_url, saved: t.saved,
    card_title_ar: t.card_title_ar || t.title_ar, card_body_ar: t.card_body_ar || t.intro_ar,
    label_ar: `نصيحة اليوم · ${month} · ${t.read_minutes} دقائق قراءة`, read_minutes: t.read_minutes,
  };
  return full ? { ...base, title_ar: t.title_ar, intro_ar: t.intro_ar, steps_ar: t.steps_ar, disclaimer_ar: DISCLAIMER } : base;
};

// Tips for this month, the user's favourite crops first.
r.get('/', async (req, res) => {
  const f = parse(z.object({ crop: z.string().toLowerCase().optional(), month: z.coerce.number().int().min(1).max(12).optional() }), req.query);
  const month = f.month ?? new Date().getMonth() + 1;
  const tips = await many(`SELECT ${COLS} FROM tips t WHERE $2 = ANY(t.months) AND ($3::text IS NULL OR t.crop = $3)
    ORDER BY (t.crop = ANY($4::text[])) DESC NULLS LAST, t.published_at DESC`,
  [req.user.id, month, f.crop ?? null, req.user.favorite_crops]);
  res.json({ tips: tips.map(t => shapeTip(t, false)) });
});

r.get('/saved', async (req, res) => {
  const tips = await many(`SELECT ${COLS} FROM tips t JOIN saved_tips s ON s.tip_id = t.id AND s.user_id = $1
    ORDER BY s.saved_at DESC`, [req.user.id]);
  res.json({ tips: tips.map(t => shapeTip(t, false)) });
});

r.get('/:id', async (req, res) => {
  const t = await one(`SELECT ${COLS} FROM tips t WHERE t.id = $2`, [req.user.id, parse(uuid, req.params.id)]);
  if (!t) throw notFound('Tip');
  res.json({ tip: shapeTip(t) });
});

// "احتفظي بالنصيحة"
r.post('/:id/save', async (req, res) => {
  const id = parse(uuid, req.params.id);
  if (!(await one('SELECT 1 FROM tips WHERE id = $1', [id]))) throw notFound('Tip');
  await q('INSERT INTO saved_tips (user_id, tip_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, id]);
  res.json({ saved: true });
});

r.delete('/:id/save', async (req, res) => {
  await q('DELETE FROM saved_tips WHERE user_id = $1 AND tip_id = $2', [req.user.id, parse(uuid, req.params.id)]);
  res.json({ saved: false });
});

// Admin publishes a tip; users who grow that crop get an alert ("موسم جني الزيتون بدا").
r.post('/', requireRole('admin'), async (req, res) => {
  const b = parse(z.object({
    crop: z.string().toLowerCase().nullable().optional(),
    months: z.array(z.number().int().min(1).max(12)).min(1).optional(),
    title_ar: z.string().trim().min(3), intro_ar: z.string().trim().optional(),
    steps_ar: z.array(z.string().trim().min(1)).max(12).default([]),
    card_title_ar: z.string().trim().optional(), card_body_ar: z.string().trim().optional(),
    image_url: z.string().url().optional(), read_minutes: z.number().int().min(1).max(30).default(2),
    alert_title_ar: z.string().trim().optional(),
  }), req.body);
  const t = await one(`INSERT INTO tips (crop, months, title_ar, intro_ar, steps_ar, card_title_ar, card_body_ar, image_url, read_minutes)
    VALUES ($1, coalesce($2::int[], '{1,2,3,4,5,6,7,8,9,10,11,12}'::int[]), $3,$4,$5::text[],$6,$7,$8,$9) RETURNING *`,
  [b.crop ?? null, b.months ?? null, b.title_ar, b.intro_ar ?? null, b.steps_ar, b.card_title_ar ?? null, b.card_body_ar ?? null, b.image_url ?? null, b.read_minutes]);
  const users = (await many(`SELECT id FROM users WHERE role = 'worker'
    AND ($1::text IS NULL OR $1 = ANY(favorite_crops) OR ($1 = 'olive' AND 'olives' = ANY(activities)))`, [t.crop])).map(x => x.id);
  const sent = await notify(users, { type: 'tip', title_ar: b.alert_title_ar || t.card_title_ar || t.title_ar,
    body_ar: t.card_body_ar || t.intro_ar, link: { screen: 'tip', tip_id: t.id }, dedupe_key: `tip:${t.id}` });
  res.status(201).json({ tip: shapeTip({ ...t, saved: false }), alerts_sent: sent });
});

export default r;
