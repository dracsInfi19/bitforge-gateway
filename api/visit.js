// api/visit.js — Vercel serverless function (Node.js)
// Receives the entry form from login.html, adds the visitor's IP and network location
// (read on the server, so it can't be skipped from the browser), and saves one row per visit to Supabase.

const crypto = require('crypto');
const { sbHeaders } = require('./_auth');

// Keep in sync with CONFIG.categories in login.html
const CATEGORIES = ['Student', 'Faculty', 'Engineer', 'Recruiter', 'Other'];

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v)) ? null : +v;
const dec = v => { try { return decodeURIComponent(v || ''); } catch (e) { return v || ''; } };
const parse = s => { try { return JSON.parse(s); } catch (e) { return {}; } };

module.exports = async (req, res) => {
  // Setup check: open https://YOUR-SITE.vercel.app/api/visit in a browser to see what's wrong (shows no secrets).
  if (req.method === 'GET') {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
    const out = { SUPABASE_URL_set: !!url, SUPABASE_SERVICE_KEY_set: !!key, table: 'not checked', problem: null, fix: null };
    if (!url || !key) {
      out.problem = 'A Supabase setting is missing on the server.';
      out.fix = 'In Vercel: Project > Settings > Environment Variables, add SUPABASE_URL and SUPABASE_SERVICE_KEY, then redeploy (new variables only apply to new deployments).';
      return res.status(200).json(out);
    }
    let role = null;
    try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch (e) {}
    if (role === 'anon' || key.startsWith('sb_publishable_')) {
      out.problem = 'SUPABASE_SERVICE_KEY is the public (anon/publishable) key, which can’t write to the locked table.';
      out.fix = 'In Supabase: Project Settings > API, copy the service_role key (or the secret key), put it in SUPABASE_SERVICE_KEY, and redeploy.';
      return res.status(200).json(out);
    }
    try {
      const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/visitors?select=id&limit=1', { headers: sbHeaders(key) });
      out.table = r.ok ? 'ok' : 'error ' + r.status;
      if (r.status === 404) { out.problem = 'The visitors table wasn’t found.'; out.fix = 'In Supabase: SQL Editor > New query, paste supabase.sql, press Run. Also check SUPABASE_URL is your Project URL (https://xxxx.supabase.co).'; }
      else if (r.status === 401 || r.status === 403) { out.problem = 'Supabase rejected the key.'; out.fix = 'Copy the service_role (or secret) key again from Project Settings > API, with no spaces or quotes, then redeploy.'; }
      else if (!r.ok) { out.problem = 'Supabase answered with an error.'; out.fix = 'Check the function logs in Vercel (Project > Logs) for details.'; }
      else out.fix = 'Everything is connected. Visits will appear in Supabase > Table Editor > visitors.';
    } catch (e) {
      out.table = 'unreachable'; out.problem = 'Couldn’t reach Supabase.'; out.fix = 'Check that SUPABASE_URL is correct (https://xxxx.supabase.co) and that the project isn’t paused.';
    }
    return res.status(200).json(out);
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ message: 'Method not allowed.' });
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    return res.status(500).json({ message: 'Storage isn’t set up yet. Add SUPABASE_URL and SUPABASE_SERVICE_KEY in your Vercel project settings.' });
  }

  const b = typeof req.body === 'string' ? parse(req.body) : (req.body || {});
  if (b.website) return res.status(200).json({ ok: true, visitId: 'ignored' }); // hidden trap field: bots fill it, people don't

  const name = clean(b.name, 80);
  const email = clean(b.email, 254).toLowerCase();
  const category = clean(b.category, 40);
  if (name.length < 2) return res.status(400).json({ message: 'Enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (!CATEGORIES.includes(category)) return res.status(400).json({ message: 'Choose who is using the app.' });
  if (b.consent !== true) return res.status(400).json({ message: 'Consent is required to continue.' });

  const h = req.headers;
  const ip = clean(String(h['x-forwarded-for'] || '').split(',')[0] || h['x-real-ip'] || (req.socket && req.socket.remoteAddress), 64);
  const loc = b.location && typeof b.location === 'object' ? b.location : {};
  const lat = num(loc.lat), lng = num(loc.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return res.status(400).json({ message: 'Location is required to enter. Allow location and try again.' });
  }
  const device = b.device && typeof b.device === 'object' && JSON.stringify(b.device).length < 4000 ? b.device : null;

  const row = {
    id: crypto.randomUUID(),
    name, email, category, consent: true,
    // Read by the server from the request
    ip,
    ip_country: clean(h['x-vercel-ip-country'], 8),
    ip_region: clean(h['x-vercel-ip-country-region'], 40),
    ip_city: clean(dec(h['x-vercel-ip-city']), 80),
    ip_latitude: num(h['x-vercel-ip-latitude']),
    ip_longitude: num(h['x-vercel-ip-longitude']),
    ip_timezone: clean(h['x-vercel-ip-timezone'], 60),
    user_agent: clean(h['user-agent'], 400),
    accept_language: clean(h['accept-language'], 120),
    // Sent by the browser (the location only exists if the visitor allowed it)
    gps_lat: num(loc.lat),
    gps_lng: num(loc.lng),
    gps_accuracy_m: num(loc.accuracyM) === null ? null : Math.round(num(loc.accuracyM)),
    page: clean(b.page, 300),
    referrer: clean(b.referrer, 300),
    device
  };

  try {
    const r = await fetch(SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/visitors', {
      method: 'POST',
      headers: { ...sbHeaders(SUPABASE_SERVICE_KEY), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row)
    });
    if (!r.ok) {
      console.error('Supabase insert failed:', r.status, await r.text());
      return res.status(502).json({ message: 'Couldn’t save your visit right now. Try again in a moment.' });
    }
    return res.status(200).json({ ok: true, visitId: row.id });
  } catch (err) {
    console.error('Supabase request error:', err);
    return res.status(502).json({ message: 'Couldn’t reach storage. Check your connection and try again.' });
  }
};
