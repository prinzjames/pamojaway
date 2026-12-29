# PamojaWay

A community web app for finding local services, browsing or posting local jobs, and sharing member reviews. Built with a Node.js backend, MongoDB Atlas, and a plain HTML/CSS/JavaScript frontend.

**Live demo:** https://pamojaway.onrender.com/

## Features

- Responsive layout for desktop and mobile with Auto / Light / Dark theme switching
- English (`EN`) and Kiswahili (`SW`) language toggle *(saved per device)*
- Local place search with optional live Google Places (New) lookup when location permission is granted
- Local job board with keyword, area, and work-type filters, plus an employer submission form
- Member accounts with email verification (Resend) and optional Google sign-in
- Editable user profiles with photos and member-submitted star reviews (create, edit, delete)
- Help center linking users to local services, jobs, profiles, and reviews
- Automatic one-time migration from `data/pamojaway.sqlite` into MongoDB Atlas on first run

## Quick start (local)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your values (at minimum `MONGODB_URI`).
3. Start the server:
   ```bash
   node server.js
   ```
4. Open `http://localhost:3000`. Press `Ctrl+C` in the terminal to stop the server.

## Environment variables

Keep `.env` out of Git and set production values in your host's environment settings (e.g., Render).

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string (uses the `pamojaway` database by default) |
| `GOOGLE_MAPS_API_KEY` | Optional — enables live Google Places (New) nearby and text search |
| `GOOGLE_OAUTH_CLIENT_ID` | Optional — Web application OAuth client ID for Google sign-in |
| `RESEND_API_KEY` | API key for sending account verification emails |
| `RESEND_FROM_EMAIL` | Sender address (must be a verified domain to email users other than your Resend account) |
| `APP_BASE_URL` | Base URL for verification links (e.g. `http://localhost:3000` locally) |

## Project structure

- `index.html` — main page, account dialog, and help center
- `styles.css` — layout, themes, and responsive styles
- `app.js` — search, places, jobs, accounts, profiles, reviews, theme, and language state
- `dashboard.js` — member dashboard logic and profile/location display
- `server.js` — Node.js HTTP server and API endpoints (`/api/places`, jobs, auth, reviews)
- `mongo-database.js` — MongoDB Atlas connection, indexes, CRUD, and one-time SQLite import
- `database.js` — legacy SQLite module retained for one-time migration
- `data/places.json` — starter example listings used when collections are empty
- `data/pamojaway.sqlite` — local only (gitignored), not committed to this repo
- `favicon.svg`, `sitemap.xml` — site icon and search indexing

## Notes & roadmap

- The 5 starter listings in `data/places.json` and the first 4 seeded jobs are sample entries, not verified businesses or active openings.
- Member reviews are user-submitted and not independently verified.
- Search queries and precise GPS coordinates are not saved as user content.
- Verification links are single-use and expire after 30 minutes.
- Before opening to wide public use: verify a custom sending domain in Resend, restrict MongoDB Atlas IP access, add persistent rate limiting, add password reset/account recovery, and add moderation/reporting tools.
