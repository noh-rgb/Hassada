// Lists the app needs before sign-in: governorates, delegations, crops, activities, quality grades.
import { Router } from 'express';
import { many } from '../db.js';
import { GOVERNORATES, DELEGATIONS, ACTIVITIES, QUALITIES } from '../lib/geo.js';

const r = Router();

r.get('/', async (_req, res) => {
  res.json({
    governorates: GOVERNORATES.map(({ key, name_ar }) => ({ key, name_ar, delegations: DELEGATIONS[key] || [] })),
    activities: ACTIVITIES,
    qualities: QUALITIES,
    crops: await many('SELECT key, name_ar, name_fr, category, image_url FROM crops ORDER BY category, name_ar'),
    password_rule_ar: 'استعملي 8 أحرف على الأقل، مع أرقام.',
  });
});

export default r;
