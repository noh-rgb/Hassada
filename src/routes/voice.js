import { Router } from 'express';
import { z } from 'zod';
import { one } from '../db.js';
import { parse } from '../lib/http.js';
import { parseIntent, cropAr } from '../lib/voice.js';
import { latestPrices, fmtAr } from '../lib/prices.js';

const r = Router();

// The phone turns speech into text (on-device speech recognition), sends the text here,
// and gets back an action to run plus a short reply in Tunisian Arabic to read aloud.
r.post('/', async (req, res) => {
  const b = parse(z.object({ text: z.string().trim().min(1).max(300) }), req.body);
  const out = parseIntent(b.text);

  if (out.intent === 'prices' && out.slots.crop) {
    const all = await latestPrices({ crop: out.slots.crop });
    const p = all.find(x => req.user.market_ids.includes(x.market_id)) || all[0];
    out.data = p || null;
    out.reply_ar = p
      ? `${cropAr(p.crop)} اليوم ب ${fmtAr(p.price_avg)} دينار للكيلو في ${p.market}`
      : `ما عناش سوم ${cropAr(out.slots.crop)} توّا`;
  }
  if (out.intent === 'read_weight') {
    const cart = await one(`SELECT name, last_reading, last_reading_at FROM carts WHERE owner_id = $1
      ORDER BY last_reading_at DESC NULLS LAST LIMIT 1`, [req.user.id]);
    out.data = cart?.last_reading ? { net_kg: cart.last_reading.net_kg, at: cart.last_reading_at } : null;
    // The phone reads the live value from the cart; this is the last value it reported.
  }
  res.json(out);
});

export default r;
