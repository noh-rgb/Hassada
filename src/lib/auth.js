import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError, forbidden } from './http.js';
import { one } from '../db.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

const USER_FIELDS = `id, phone, name, role, governorate, delegation, activities, favorite_crops, farm_area_ha,
  avatar_url, notify_prices, notify_weather, language, created_at`;

async function load(req) {
  const h = req.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  let claims;
  try {
    claims = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'invalid_token', 'Your session has expired. Sign in again');
  }
  const user = await one(`SELECT ${USER_FIELDS},
      coalesce((SELECT array_agg(market_id ORDER BY position) FROM user_markets WHERE user_id = users.id), '{}') AS market_ids
    FROM users WHERE id = $1`, [claims.sub]);
  if (!user) throw new HttpError(401, 'invalid_token', 'This account no longer exists');
  return user;
}

// Requires "Authorization: Bearer <token>" and loads req.user.
export async function requireAuth(req, _res, next) {
  req.user = await load(req);
  if (!req.user) throw new HttpError(401, 'unauthenticated', 'Sign in first');
  next();
}

// Loads req.user when a token is sent; public screens still work without one.
export async function optionalAuth(req, _res, next) {
  req.user = await load(req);
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden(`Only ${roles.join(' or ')} accounts can do this`);
  next();
};
