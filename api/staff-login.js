// api/staff-login.js — Admin / Developer sign-in.
// Accounts live in a Vercel environment variable (never in the page code), and passwords are stored only as hashes.

const { sign, checkPassword, sbHeaders } = require('./_auth');

// Used when the user ID doesn't exist, so a wrong ID takes as long to reject as a wrong password.
const DUMMY_HASH = 'scrypt:' + '00'.repeat(16) + ':' + '00'.repeat(32);

// Best-effort brute-force limiter: 5 wrong attempts per IP per 10 minutes.
// (Serverless instances don't share memory, so this slows attackers down but isn't a hard guarantee.)
const attempts = new Map();
const MAX_FAILS = 5, WINDOW_MS = 10 * 60 * 1000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
const parse = s => { try { return JSON.parse(s); } catch (e) { return {}; } };

// Optional audit trail in Supabase (table staff_logins). Skipped silently if Supabase isn't configured.
async function audit(row) {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return;
  try {
    await fetch(SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/staff_logins', {
      method: 'POST',
      headers: { ...sbHeaders(SUPABASE_SERVICE_KEY), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row)
    });
  } catch (e) { console.error('Staff audit log failed:', e); }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ message: 'Method not allowed.' });
  }

  const accounts = parse(process.env.STAFF_ACCOUNTS || '[]');
  if (!Array.isArray(accounts) || !accounts.length || !process.env.SESSION_SECRET) {
    return res.status(500).json({ message: 'Staff sign-in isn’t set up yet. Add STAFF_ACCOUNTS and SESSION_SECRET in your Vercel project settings.' });
  }

  const h = req.headers;
  const ip = clean(String(h['x-forwarded-for'] || '').split(',')[0] || h['x-real-ip'] || (req.socket && req.socket.remoteAddress), 64);
  const ua = clean(h['user-agent'], 300);
  const now = Date.now();

  const f = attempts.get(ip);
  if (f && now - f.first <= WINDOW_MS && f.count >= MAX_FAILS) {
    return res.status(429).json({ message: 'Too many wrong attempts. Wait 10 minutes and try again.' });
  }

  const b = typeof req.body === 'string' ? parse(req.body) : (req.body || {});
  const userId = clean(b.userId, 64);
  const password = String(b.password == null ? '' : b.password).slice(0, 200);
  const acct = accounts.find(a => a && String(a.id).toLowerCase() === userId.toLowerCase());

  let ok = false;
  try { ok = checkPassword(password, acct ? acct.hash : DUMMY_HASH) && !!acct; } catch (e) { ok = false; }

  if (!ok) {
    const rec = f && now - f.first <= WINDOW_MS ? f : { count: 0, first: now };
    rec.count++; attempts.set(ip, rec);
    await sleep(700); // slows down guessing
    await audit({ user_id: userId || null, role: null, success: false, ip, user_agent: ua });
    return res.status(401).json({ message: 'User ID or password is incorrect.' });
  }

  attempts.delete(ip);
  const user = { id: String(acct.id), role: String(acct.role || '').toLowerCase() === 'admin' ? 'Admin' : 'Developer' };
  await audit({ user_id: user.id, role: user.role, success: true, ip, user_agent: ua });
  return res.status(200).json({ ok: true, token: sign({ sub: user.id, role: user.role }), user });
};
