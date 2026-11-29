// api/_auth.js — shared helpers (the leading underscore keeps Vercel from exposing this file as a public endpoint)
const crypto = require('crypto');

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is missing or too short (use at least 16 random characters).');
  return s;
}

// Creates a signed token like "payload.signature" that expires after ttlSec seconds (default 8 hours).
function sign(payload, ttlSec = 8 * 3600) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return body + '.' + sig;
}

// Returns the payload if the token is genuine and not expired, otherwise null.
function verify(token) {
  if (typeof token !== 'string' || token.indexOf('.') < 1) return null;
  const [body, sig] = token.split('.');
  const good = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(String(sig)), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch (e) { return null; }
}

// stored format: "scrypt:<saltHex>:<hashHex>" (create one with make-hash.js)
function checkPassword(password, stored) {
  const [alg, salt, hash] = String(stored || '').split(':');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'hex');
  if (!want.length) return false;
  const got = crypto.scryptSync(String(password), Buffer.from(salt, 'hex'), want.length);
  return got.length === want.length && crypto.timingSafeEqual(want, got);
}

// Supabase request headers. Legacy "service_role" keys are JWTs (start with "eyJ") and go in both headers;
// new "sb_secret_..." keys must only be sent in the apikey header.
function sbHeaders(key) {
  return String(key).startsWith('eyJ') ? { apikey: key, Authorization: 'Bearer ' + key } : { apikey: key };
}

module.exports = { sign, verify, checkPassword, sbHeaders };
