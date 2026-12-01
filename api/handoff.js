// api/handoff.js — issues a short-lived (2 minute) token for opening the BitForge app.
// The gateway's index.html calls this after sign-in and redirects the browser to the app with the token.
// The app validates the token through /api/me, so the app never needs SESSION_SECRET.
//
// Accepts POST { token } for admin / developer sessions, or POST { visitId } for visitors.
// A visitId is the random UUID created by /api/visit; it is accepted only if that visit exists in Supabase
// and is less than 12 hours old.
const { sign, verify, sbHeaders } = require('./_auth');

const HANDOFF_TTL_SEC = 120;
const VISIT_MAX_AGE_MS = 12 * 3600 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const parse = s => { try { return JSON.parse(s); } catch (e) { return {}; } };

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  const b = typeof req.body === 'string' ? parse(req.body) : (req.body || {});

  try {
    // Admin / developer: the 8-hour session token from /api/staff-login
    if (typeof b.token === 'string' && b.token) {
      const p = verify(b.token);
      if (p && p.sub && (p.role === 'Admin' || p.role === 'Developer')) {
        return res.status(200).json({ ok: true, handoff: sign({ sub: p.sub, role: p.role, name: p.sub }, HANDOFF_TTL_SEC) });
      }
    }

    // Visitor: confirm the visit exists on the server
    if (typeof b.visitId === 'string' && UUID.test(b.visitId)) {
      const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
      if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
        return res.status(500).json({ ok: false, message: 'Storage isn’t set up on the server.' });
      }
      const url = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/visitors?select=name,email,category,created_at&limit=1&id=eq.' + b.visitId;
      const r = await fetch(url, { headers: sbHeaders(SUPABASE_SERVICE_KEY) });
      if (!r.ok) return res.status(502).json({ ok: false, message: 'Couldn’t verify the visit right now. Try again.' });
      const row = (await r.json())[0];
      if (row && Date.now() - Date.parse(row.created_at) < VISIT_MAX_AGE_MS) {
        return res.status(200).json({
          ok: true,
          handoff: sign({ sub: 'visitor:' + b.visitId, role: 'Visitor', name: row.name, email: row.email, category: row.category }, HANDOFF_TTL_SEC)
        });
      }
    }
  } catch (e) {
    console.error('handoff error:', e);
    return res.status(500).json({ ok: false, message: 'SESSION_SECRET is not set on the server.' });
  }
  return res.status(401).json({ ok: false, message: 'Not signed in, or the session has expired.' });
};
