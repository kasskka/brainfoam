# Brainfoam

Your ideas as floating bubbles. This is the website version: it runs on GitHub Pages and uses
[Supabase](https://supabase.com) (free) for accounts, syncing, shared foams and files.

## Set it up (about 15 minutes, no coding)

You need two free accounts: GitHub (you have this) and Supabase.

### 1. Make a Supabase project
1. Go to https://supabase.com and click **Start your project**. Sign in with GitHub, the easiest way.
2. Click **New project**. Name it `brainfoam`, make up a database password (save it somewhere, you won't need it day to day), pick the region closest to you, and click **Create new project**.
3. Wait a minute or two while it sets up.

### 2. Create the database
1. In the left menu of your Supabase project, open **SQL Editor**.
2. Open the file [`supabase/setup.sql`](supabase/setup.sql) here on GitHub, click the **Copy raw file** button (two squares, top right of the file).
3. Paste it into the SQL Editor and click **Run**. It should say "Success. No rows returned".

### 3. Let people sign up with just a username
1. In Supabase, open **Authentication** → **Sign In / Providers** (on some versions: **Providers** → **Email**).
2. Turn **off** "Confirm email" and click **Save**.

Brainfoam uses usernames, not real emails, so there is no email to confirm.

### 4. Connect the website to Supabase
1. In Supabase, click **Connect** at the top of your project (or open **Project Settings** → **Data API**). Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
2. Open **Project Settings** → **API Keys**. Copy the **Publishable key** (starts with `sb_publishable_`).
   **Never use the Secret key** (`sb_secret_...`). It unlocks everything and this website is public.
3. Here on GitHub, open [`config.js`](config.js) and click the pencil icon to edit it.
4. Replace `YOUR_SUPABASE_PROJECT_URL` with the URL, and put the publishable key in the second line. Keep the quote marks, and delete the `YOUR_` part.
5. Click **Commit changes**. The site updates in about a minute.

The URL and the publishable key are meant to be public. The database rules from step 2 make sure people only see their own ideas.

### 5. Turn on the website
1. In this repository, open **Settings** → **General**, scroll to the bottom, **Change visibility** → **Make public**.
   (Free GitHub accounts can only host websites from public repositories. Your ideas are not in the repository, they live in Supabase.)
2. Open **Settings** → **Pages**. Under "Build and deployment", set Source to **Deploy from a branch**, Branch to **main** and folder **/ (root)**, then **Save**.
3. After a minute, your site is at `https://<your-github-name>.github.io/brainfoam/`.

### 6. Use it
- Open the link, tap **New here? Create an account**, pick a username and password. It remembers you after that.
- **Android:** open the link in Chrome, tap the ⋮ menu → **Add to Home screen** (or **Install app**).
- **Windows:** open the link in Chrome or Edge and click **Install Brainfoam as an app** in the sidebar (or the install icon in the address bar).
- **Shared foams:** tap **New shared**, then send your friend the website link and the 6-letter code. They make an account and tap **Join with code**.

## Good to know
- Files you attach are stored in Supabase with a long random link. Anyone who has that exact link can open the file, so don't attach anything secret.
- Supabase's free plan pauses a project after a week with nobody using it. If the site says it can't reach your ideas, open your Supabase dashboard and click **Restore project**.
- Passwords can't be reset by email, because accounts use usernames instead of emails. Pick one you'll remember. If someone is locked out for good, delete their user in Supabase under **Authentication** → **Users** so the username is free again (their old ideas go with it).
- Without the Supabase values in `config.js`, the app still works but only saves ideas in that one browser.

## What's inside
| File | What it is |
| --- | --- |
| `index.html` | The page and its look |
| `app.js` | Everything the app does |
| `config.js` | Your Supabase URL and key |
| `supabase/setup.sql` | Database tables and privacy rules (run once) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Lets you install it as an app |
| `vendor/supabase.js` | Supabase's own library (v2.119.0, MIT licence) |
