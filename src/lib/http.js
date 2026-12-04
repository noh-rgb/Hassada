import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`);
export const forbidden = (msg = 'You do not have access to this') => new HttpError(403, 'forbidden', msg);
export const badRequest = (msg, details) => new HttpError(400, 'bad_request', msg, details);
export const conflict = msg => new HttpError(409, 'conflict', msg);

// Parse request input with a zod schema; throws a 400 with field errors.
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(400, 'validation_error', 'Some fields are missing or invalid',
      r.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })));
  }
  return r.data;
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON' } });
  }
  // PostgreSQL constraint errors
  if (err?.code === '23505') return res.status(409).json({ error: { code: 'duplicate', message: 'This already exists' } });
  if (err?.code === '23503') return res.status(400).json({ error: { code: 'bad_reference', message: 'A referenced record does not exist' } });
  if (err?.code === '23514') return res.status(400).json({ error: { code: 'invalid_value', message: 'A value breaks a rule (for example tare larger than gross weight)' } });
  console.error(err);
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on the server' } });
}

// Shared field schemas
export const kg = z.coerce.number().min(0).max(100000);
export const tnd = z.coerce.number().positive().max(100000);
export const uuid = z.string().uuid();
export const crop = z.string().trim().min(1).max(40).transform(s => s.toLowerCase());
