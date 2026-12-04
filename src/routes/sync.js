// Offline sync. The phone keeps batches in local storage while there is no signal, then sends them here.
// Each batch carries its own id (made on the phone) and client_updated_at; the newest edit wins.
import { Router } from 'express';
import { z } from 'zod';
import { one, many } from '../db.js';
import { parse } from '../lib/http.js';
import { batchInput, checkBatch, hasReceipt } from './batches.js';

const r = Router();

const syncSchema = z.object({
  since: z.coerce.date().nullable().optional(),
  batches: z.array(batchInput.extend({
    id: z.string().uuid(),
    client_updated_at: z.coerce.date(),
    deleted: z.boolean().optional(),
  })).max(500).default([]),
});

r.post('/', async (req, res) => {
  const body = parse(syncSchema, req.body);
  const serverTime = new Date();
  const applied = [];
  const conflicts = [];

  for (const b of body.batches) {
    try {
      const cur = await one('SELECT * FROM batches WHERE id = $1', [b.id]);
      if (cur && cur.owner_id !== req.user.id) { conflicts.push({ id: b.id, reason: 'not_yours' }); continue; }
      if (cur && new Date(cur.client_updated_at) >= b.client_updated_at) {
        conflicts.push({ id: b.id, reason: 'server_is_newer' }); continue;
      }
      if (b.deleted) {
        if (cur) await one('UPDATE batches SET deleted_at = now(), updated_at = now(), client_updated_at = $2 WHERE id = $1 RETURNING id', [b.id, b.client_updated_at]);
        applied.push(b.id); continue;
      }
      await checkBatch(b, req.user.id);
      const weightChanged = cur && (cur.gross_kg !== b.gross_kg || cur.tare_kg !== b.tare_kg);
      if (weightChanged && await hasReceipt(b.id)) { conflicts.push({ id: b.id, reason: 'weight_locked_by_receipt' }); continue; }
      await one(`INSERT INTO batches
        (id, owner_id, cart_id, crop, field, gross_kg, tare_kg, source, corners_kg, recorded_at, note, client_updated_at, quality)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET cart_id = EXCLUDED.cart_id, crop = EXCLUDED.crop, field = EXCLUDED.field, quality = EXCLUDED.quality,
          gross_kg = EXCLUDED.gross_kg, tare_kg = EXCLUDED.tare_kg, source = EXCLUDED.source,
          corners_kg = EXCLUDED.corners_kg, recorded_at = EXCLUDED.recorded_at, note = EXCLUDED.note,
          client_updated_at = EXCLUDED.client_updated_at, updated_at = now(), deleted_at = NULL
        RETURNING id`,
      [b.id, req.user.id, b.cart_id ?? null, b.crop, b.field ?? null, b.gross_kg, b.tare_kg, b.source,
        b.corners_kg ?? null, b.recorded_at || b.client_updated_at, b.note ?? null, b.client_updated_at, b.quality]);
      applied.push(b.id);
    } catch (e) {
      conflicts.push({ id: b.id, reason: e.code || 'invalid', message: e.message });
    }
  }

  // Everything that changed on the server since the phone last synced (deleted batches included).
  const changes = await many(`SELECT *, deleted_at IS NOT NULL AS deleted FROM batches
    WHERE owner_id = $1 AND ($2::timestamptz IS NULL OR updated_at > $2) ORDER BY updated_at`,
  [req.user.id, body.since ?? null]);
  res.json({ server_time: serverTime.toISOString(), applied, conflicts, changes });
});

export default r;
