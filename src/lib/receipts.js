// Signed receipts: the server signs the receipt content with a secret key (HMAC-SHA256),
// so anyone who scans the QR code can check that the weight was not changed after it was issued.
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { config } from '../config.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L

export function newCode(len = 10) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

// Stable JSON: keys sorted so the same content always gives the same signature.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sign(code, payload) {
  return crypto.createHmac('sha256', config.receiptSecret).update(`${code}.${canonical(payload)}`).digest('base64url');
}

export function verify(code, payload, signature) {
  const expected = Buffer.from(sign(code, payload));
  const given = Buffer.from(String(signature));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export const verifyUrl = code => `${config.publicBaseUrl}/api/receipts/verify/${code}`;

export const qrPng = code => QRCode.toBuffer(verifyUrl(code), { type: 'png', margin: 1, width: 360 });
export const qrDataUrl = code => QRCode.toDataURL(verifyUrl(code), { margin: 1, width: 360 });
