// Issues signed receipts for batches and transactions.
import { newCode, sign, verifyUrl, qrDataUrl } from './receipts.js';

export async function issueBatchReceipt(t, batch, owner) {
  const existing = (await t.query(
    'SELECT * FROM receipts WHERE batch_id = $1 AND transaction_id IS NULL AND revoked_at IS NULL', [batch.id])).rows[0];
  if (existing) return existing;
  const payload = {
    type: 'batch',
    batch_id: batch.id,
    worker: owner.name,
    crop: batch.crop,
    field: batch.field,
    gross_kg: batch.gross_kg,
    tare_kg: batch.tare_kg,
    net_kg: batch.net_kg,
    weighed_by: batch.source === 'cart' ? 'HASSADA cart' : 'entered by hand',
    recorded_at: new Date(batch.recorded_at).toISOString(),
  };
  return insertReceipt(t, { ownerId: owner.id, batchId: batch.id, transactionId: null, payload });
}

export async function issueTransactionReceipt(t, tr, seller, buyer) {
  const payload = {
    type: 'sale',
    transaction_id: tr.id,
    seller: seller.name,
    buyer: buyer.company || buyer.name,
    crop: tr.crop,
    quantity_kg: tr.quantity_kg,
    price_tnd_per_kg: tr.price_tnd,
    total_tnd: tr.total_tnd,
    confirmed_at: new Date(tr.confirmed_at).toISOString(),
  };
  return insertReceipt(t, { ownerId: seller.id, batchId: null, transactionId: tr.id, payload });
}

async function insertReceipt(t, { ownerId, batchId, transactionId, payload }) {
  const code = newCode();
  return (await t.query(
    `INSERT INTO receipts (owner_id, batch_id, transaction_id, code, payload, signature)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6) RETURNING *`,
    [ownerId, batchId, transactionId, code, JSON.stringify(payload), sign(code, payload)])).rows[0];
}

export async function withQr(receipt) {
  return { ...receipt, verify_url: verifyUrl(receipt.code), qr_data_url: await qrDataUrl(receipt.code) };
}
