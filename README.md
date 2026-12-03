# PamojaWay frontend

A responsive PamojaWay starter with a Node.js server and MongoDB Atlas persistence. The frontend uses plain HTML, CSS, and JavaScript.

## Open it

1. Install dependencies once with `npm.cmd install` in the VS Code terminal.
2. Copy `.env.example` to `.env` and add the MongoDB Atlas connection string as `MONGODB_URI`.
3. Start the app with `node server.js` and leave the terminal open.
4. Open `http://localhost:3000` in your browser.
5. To stop the server, return to the terminal and press **Ctrl+C**.

## What's included

- Responsive layouts for desktop, laptop, and phone screens.
- An Auto / Light / Dark appearance switch. Auto follows the device theme; the selected choice is remembered in the browser.
- A local server that serves the website and a `/api/places` endpoint.
- MongoDB Atlas storage for user accounts, jobs, reviews, profiles, sessions, and verification records.
- UTC creation and update timestamps for user registrations and saved submissions.
- A one-time import of existing records from `data/pamojaway.sqlite` when Atlas is connected, followed by cloud-only writes.
- Five starter example place listings and four marked example job posts when those MongoDB collections are empty.
- Optional live Google Places (New) text and nearby searches when a Maps Demo Key is added to `.env` and location is shared.
- A work board with keyword, area, and work-type filters, plus a form that saves employer posts to MongoDB.
- Email-verified password accounts, editable profiles with photos, and member-only star reviews of work.
- Optional Google sign-in integration, activated with a Google OAuth web client ID.
- PamojaWay browser-tab icon and a share-preview title/description.
- An expandable help center that routes people into local place searches, jobs, profiles, and reviews, with clear notes for country-specific or unfinished services.
- English and Kiswahili interface translations selected from the language menu and remembered on this device.
- A location button that asks the browser for permission only when the visitor presses it.
- Google Maps links on live Google Places results.
- English and Kiswahili as visible language choices; translations are not connected yet.

## Prototype boundaries

The five entries in `data/places.json` and first four jobs are marked examples, not verified businesses or real openings. New account registrations, profile changes, reviews, and job posts are stored in the configured MongoDB database with timestamps. The migration reads existing SQLite rows once and marks its completion in MongoDB; it does not delete the old file. Search queries and precise location are not saved as user content. Email verification links are single-use and expire after 30 minutes. The free Resend testing sender can deliver only to the address on the Resend account; sending to all new users requires a verified domain. Google sign-in needs a Google OAuth Web client ID in `GOOGLE_OAUTH_CLIENT_ID`; the Maps key is separate. This laptop-only server is not published online. Reviews are member-submitted and not independently verified.

## Security and launch readiness

The server now serves only the public page, its JavaScript/CSS, and the favicon. It does not expose project files such as `.env`, source files, the SQLite migration copy, or dependency folders over HTTP. It sends browser security headers, checks the origin on write requests, and limits repeated sign-in attempts per email in the running process. Keep `.env` out of Git and configure production secrets only in the hosting provider's private environment settings.

These protections are a starter baseline, not a guarantee against hacking. Before accepting real public accounts or job posts, configure MongoDB and production Google OAuth, use a verified email-sending domain, add persistent rate limiting and account recovery, backups, monitoring, moderation and abuse reporting, and review the privacy and data-retention rules for each country served. Never promise a service listing or review is verified unless PamojaWay has actually checked it.

## Connect MongoDB Atlas

Set `MONGODB_URI` to the connection string for the PamojaWay Atlas database user in `.env`, and keep that file private. The app uses the `pamojaway` database by default. Use a dedicated database user limited to read and write access for that database, and allow only the development computer's IP address in Atlas. Do not enable public access from every IP. The free Atlas cluster has a 512 MB storage limit; check the current [Atlas free-cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/).

The first server start imports old SQLite records once and creates MongoDB indexes. It preserves account password hashes and existing submitted content, but expires stale verification links and sessions. All new writes go to MongoDB.

## Add your no-billing Maps Demo Key

1. Open the `.env` file in this folder.
2. Put your key after `GOOGLE_MAPS_API_KEY=` and save the file. Do not put the key in `index.html` or send it in chat.
3. Restart the local server so it reads the key: press **Ctrl+C**, then run `node server.js` again.
4. Open the page, press **Use my location**, allow location in the browser, then search or choose a category.

## Turn on Google sign-in

The Google button uses Google Identity Services and requires an OAuth client ID for a web application. In Google Cloud Console, create/select an OAuth client of type **Web application**, add `http://localhost:3000` under Authorized JavaScript origins, and copy its client ID (it is not the Maps API key). Put it after `GOOGLE_OAUTH_CLIENT_ID=` in `.env`, save, and restart `node server.js`. Do not share a client secret or password. Google's [official client ID setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) has current console instructions.

The `.env` file is excluded by `.gitignore` so the key is not added to source control.

## Enable verified email sign-up

Password accounts stay inactive until the person opens the one-time verification link delivered after sign-up. For local testing, Resend permits `onboarding@resend.dev` only to the email address on your Resend account. For other recipients, verify a domain you control and use a sender address on that domain. Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_BASE_URL=http://localhost:3000` in `.env`. Keep the API key private. Marketing and product update emails should be optional, clearly consented to, and include unsubscribe controls; they are separate from account verification.

Files:

- `index.html` — page content, account dialog, and help center
- `styles.css` — colors, layout, and responsive styling
- `app.js` — theme and language selection, places search, jobs, accounts, profiles, and reviews
- `server.js` — local website server plus places and jobs endpoints
- `mongo-database.js` — connects to MongoDB, migrates existing SQLite records once, and stores application data
- `database.js` — legacy SQLite module used by the one-time migration source
- `data/places.json` — starter listing records used to fill a new database
- `data/pamojaway.sqlite` — existing local records retained as the one-time import source
