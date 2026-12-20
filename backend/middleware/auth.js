import crypto from 'crypto';
import mongoose from 'mongoose';

const TOKEN_SECRET =
  process.env.JWT_SECRET ||
  process.env.SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');

const TOKEN_HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

export const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));

export const hashPassword = (plain) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
};

export const verifyPassword = (plain, stored) => {
  if (!plain || !stored) return false;
  if (typeof stored === 'string' && stored.startsWith('scrypt:')) {
    const [, salt, hexHash] = stored.split(':');
    if (!salt || !hexHash) return false;
    const derived = crypto.scryptSync(String(plain), salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  // Constant-time comparison for legacy plaintext records (upgraded on login)
  const a = Buffer.from(String(plain), 'utf8');
  const b = Buffer.from(String(stored), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

export const signToken = (payload, ttlSeconds = 12 * 3600) => {
  const now = Math.floor(Date.now() / 1000);
  const body = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds
  };
  const encodedBody = Buffer.from(JSON.stringify(body)).toString('base64url');
  const signingInput = `${TOKEN_HEADER}.${encodedBody}`;
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
};

export const verifyToken = (token) => {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, encodedBody, sig] = parts;
  const signingInput = `${header}.${encodedBody}`;
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedBody, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
};

export const requireAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload || !payload.id) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
  req.user = payload;
  return next();
};

export const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }
  return next();
};

export const requireSelfOrAdmin = (paramName = 'id') => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role === 'Admin' || String(req.user.id) === String(req.params[paramName])) {
    return next();
  }
  return res.status(403).json({ error: 'You are not authorized to access this resource' });
};
