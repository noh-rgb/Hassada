// Farm weather screen (الطقس الفلاحي · طقس أرضك).
import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/http.js';
import { weatherFor } from '../lib/weather.js';

const r = Router();

r.get('/', async (req, res) => {
  const f = parse(z.object({ governorate: z.string().toLowerCase().optional(), delegation: z.string().optional() }), req.query);
  const gov = f.governorate || req.user.governorate || 'tunis';
  const w = await weatherFor(gov, f.delegation ?? (gov === req.user.governorate ? req.user.delegation : null));
  if (!w) return res.status(503).json({ error: { code: 'weather_unavailable', message: 'Weather is not available right now' } });
  res.json({ weather: w });
});

export default r;
