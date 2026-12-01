// api/me.js — lets your app confirm who is signed in and with what role.
// Call it with:  fetch('/api/me', { headers: { Authorization: 'Bearer ' + session.token } })
// The BitForge app calls it with the handoff token issued by /api/handoff.
const { verify } = require('./_auth');

module.exports = (req, res) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let p = null;
  try { p = verify(token); } catch (e) { return res.status(500).json({ ok: false, message: 'SESSION_SECRET is not set on the server.' }); }
  if (!p) return res.status(401).json({ ok: false, message: 'Not signed in, or the session has expired.' });
  return res.status(200).json({ ok: true, userId: p.sub, role: p.role, name: p.name || p.sub, email: p.email || null, category: p.category || null });
};
