# BitForge — project files

```
bitforge-gateway/
├── index.html          bridge page: after sign-in, requests a handoff token and opens the BitForge app (set APP_URL here)
├── login.html          entry page: Visitor (name, email, category + location) and Admin / Developer sign-in
├── vercel.json         lets /login open login.html
├── api/                server functions that run on Vercel
│   ├── visit.js        saves each visitor to Supabase (adds IP, checks location)
│   ├── staff-login.js  admin / developer sign-in
│   ├── handoff.js      issues a 2-minute token for opening the app (visitor visit check or staff session)
│   ├── me.js           validates a token and returns the user (role, name, email, category)
│   └── _auth.js        helper used by the others (keep the underscore)
└── setup/              only for you
    ├── supabase.sql    create the database tables (run once)
    └── make-hash.js    turns a password into a safe hash for STAFF_ACCOUNTS
```

## Setup (about 20 minutes)

1. **Supabase** — create a free project. SQL Editor > New query > paste `setup/supabase.sql` > Run.
   Then Project Settings > API: copy the Project URL and the `service_role` (or secret) key.
2. **GitHub** — new repository > "uploading an existing file" > drag in everything in this folder (including `api/`) > Commit.
3. **Vercel** — sign in with GitHub > Add New > Project > import the repository. Before deploying, add Environment Variables:
   - `SUPABASE_URL` = your Project URL
   - `SUPABASE_SERVICE_KEY` = the service_role / secret key
   - `STAFF_ACCOUNTS` and `SESSION_SECRET` (see below) for admin / developer login
   Click Deploy.
4. **Test** — open `your-link/api/visit` (should say "Everything is connected"), then `your-link/login`.
   Visits appear in Supabase > Table Editor > visitors.

## Admin / developer accounts

Choose your own IDs and passwords. For each password run (on your computer, Node.js installed):

    node setup/make-hash.js "YourPassword"

Then set `STAFF_ACCOUNTS` in Vercel to (use your own IDs and the printed hashes):

    [{"id":"your-admin-id","role":"Admin","hash":"scrypt:..."},{"id":"your-dev-id","role":"Developer","hash":"scrypt:..."}]

and `SESSION_SECRET` to a long random string (30+ characters). Redeploy after changing variables.

## Opening the BitForge app after sign-in

The application is a separate repository (`bitforge`, a Streamlit app). The gateway hands the signed-in user over to it:

    login.html -> index.html -> POST /api/handoff -> <APP_URL>/?t=<2-minute token> -> app calls GET /api/me -> app opens

- `index.html` reads the session created by `login.html`, asks `/api/handoff` for a short-lived token and redirects to `APP_URL`.
- `/api/handoff` accepts an Admin / Developer session token, or a visitor's `visitId`. A visitId is accepted only if that visit exists in Supabase and is under 12 hours old.
- The app validates the token with `/api/me`. `SESSION_SECRET` stays on the gateway only.
- Sign-out: the app links to `/?signout=1`, which clears the gateway session and shows the sign-in page.

Setup:

1. Deploy the `bitforge` repository (see its README) and copy the app URL.
2. In `index.html`, set `APP_URL` to that URL (no trailing slash) and commit.
3. `SESSION_SECRET` must be set in Vercel (it signs the handoff tokens), then redeploy.

## Good to know

- Opening `login.html` from your computer runs in demo mode (saved in the browser only). Use the Vercel link for the real thing.
- Visitors can't enter without allowing location. Staff sign-in doesn't ask for location.
- Change the app name, the "Who is using it?" options and the page after login in the `CONFIG` block at the top of the script in `login.html`. If you change the category list, change `CATEGORIES` in `api/visit.js` to match.
- `login.html` opens `index.html` after entry; `index.html` forwards to the app, so `CONFIG.appUrl` in `login.html` stays `index.html`.
- Never put the Supabase service key or any password in a file you upload to GitHub. They belong in Vercel's Environment Variables only.
