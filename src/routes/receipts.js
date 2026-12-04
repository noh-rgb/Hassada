import { Router } from 'express';
import { one, many } from '../db.js';
import { notFound, forbidden } from '../lib/http.js';
import { verify, qrPng } from '../lib/receipts.js';
import { withQr } from '../lib/issue.js';
import { requireAuth } from '../lib/auth.js';

// Public: anyone who scans a receipt's QR code can check it. Mounted without sign-in.
export const publicReceipts = Router();

publicReceipts.get('/verify/:code', async (req, res) => {
  const r = await one('SELECT code, payload, signature, created_at, revoked_at FROM receipts WHERE code = $1',
    [String(req.params.code).toUpperCase()]);
  const result = !r
    ? { valid: false, reason: 'unknown_code' }
    : r.revoked_at
      ? { valid: false, reason: 'revoked', revoked_at: r.revoked_at }
      : verify(r.code, r.payload, r.signature)
        ? { valid: true, code: r.code, issued_at: r.created_at, receipt: r.payload }
        : { valid: false, reason: 'tampered' };
  if (req.accepts(['json', 'html']) === 'html') return res.type('html').send(page(result));
  res.json(result);
});

// Signed-in: the worker's own receipts and those of sales she is part of.
const r = Router();
r.use(requireAuth);

r.get('/', async (req, res) => {
  const receipts = await many(`SELECT r.id, r.code, r.payload, r.created_at, r.revoked_at, r.batch_id, r.transaction_id
    FROM receipts r LEFT JOIN transactions t ON t.id = r.transaction_id
    WHERE r.owner_id = $1 OR t.buyer_id = $1 ORDER BY r.created_at DESC`, [req.user.id]);
  res.json({ receipts });
});

async function visible(req) {
  const rc = await one(`SELECT r.*, t.buyer_id FROM receipts r LEFT JOIN transactions t ON t.id = r.transaction_id
    WHERE r.id = $1`, [req.params.id]);
  if (!rc || (rc.owner_id !== req.user.id && rc.buyer_id !== req.user.id)) throw notFound('Receipt');
  delete rc.buyer_id;
  return rc;
}

r.get('/:id', async (req, res) => res.json({ receipt: await withQr(await visible(req)) }));

r.get('/:id/qr.png', async (req, res) => {
  const rc = await visible(req);
  res.type('png').send(await qrPng(rc.code));
});

// Revoking makes the QR code show "revoked" from then on, for example after a mistake.
r.post('/:id/revoke', async (req, res) => {
  const rc = await visible(req);
  if (rc.owner_id !== req.user.id) throw forbidden('Only the owner can revoke a receipt');
  res.json({ receipt: await one('UPDATE receipts SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 RETURNING *', [rc.id]) });
});

export default r;

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function page(v) {
  const rows = v.valid
    ? Object.entries(v.receipt).filter(([k]) => !k.endsWith('_id')).map(([k, val]) => `<tr><th>${esc(k.replace(/_/g, ' '))}</th><td>${esc(val)}</td></tr>`).join('')
    : '';
  const head = v.valid ? 'Valid HASSADA receipt · وصل صحيح' : v.reason === 'revoked' ? 'Receipt revoked · وصل ملغى' : 'Receipt not valid · وصل غير صحيح';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HASSADA receipt</title><style>body{font:16px system-ui,sans-serif;max-width:520px;margin:24px auto;padding:0 16px;color:#18201a}
h1{font-size:20px;color:${v.valid ? '#2f6b3f' : '#b3261e'}}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 4px;border-bottom:1px solid #e2e6df}th{color:#5b665d;font-weight:500;text-transform:capitalize}</style>
<h1>${head}</h1>${v.valid ? `<p>Code ${esc(v.code)}, issued ${esc(new Date(v.issued_at).toISOString().slice(0, 16).replace('T', ' '))} UTC</p><table>${rows}</table>` : ''}
<p style="color:#5b665d;font-size:13px">The HASSADA server signed this receipt when it was issued. Any change to the weight or price would make it invalid.</p></html>`;
}
