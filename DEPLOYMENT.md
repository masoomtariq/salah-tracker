# MIR ACADEMY — Salah Attendance & Student Monitoring System (Deployment & Operations Guide)

**Tagline:** We Build Confidence  
**Urdu Subtitle:** نظامِ پابندیِ نماز و نگرانیِ طلبہ  
**Official Contact:** `0349-4977739` / `0316-4018523`  
**Address:** R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.

## 1. Environment Variables

Configure the following environment variables before deploying to production (see `.env.example`):

- `PORT` — HTTP server port (default `3000`).
- `TZ` — Set to `Asia/Karachi` so server-side timestamps align with academy time.
- `APP_URL` — Public HTTPS origin of the deployed application (used for CSRF origin validation).
- `SESSION_SECRET` — Strong random secret string for signing/verifying session contexts.
- `OTP_DELIVERY_MODE` — Set to `preview` for local/demo OTP previews, or wire your SMS/WhatsApp provider webhook when moving to live carrier delivery.
- `HEAD_ADMIN_1_MOBILE` / `HEAD_ADMIN_1_PASSWORD` (optional) — Pre-provisions Head Administrator 1 using scrypt password hashing on startup. Supports `03XXXXXXXXX`, `923XXXXXXXXX`, or `+923XXXXXXXXX`.
- `HEAD_ADMIN_2_MOBILE` / `HEAD_ADMIN_2_PASSWORD` (optional) — Pre-provisions Head Administrator 2 using scrypt password hashing on startup.
- `HEAD_ADMIN_1_EMAIL` / `HEAD_ADMIN_2_EMAIL` (optional) — Optional legacy email login aliases for each slot.
- `HEAD_ADMIN_RECOVERY_KEY` (optional) — Server-side master recovery passkey allowing an administrator who forgot their password to reset access safely via the Admin Portal recovery form without tampering with SQLite directly.

> **Secure Administrator Setup & Password Recovery:** Never commit passwords, secrets, or public academy WhatsApp numbers as admin credentials into source control. When `HEAD_ADMIN_*` environment variables are omitted, each Head Administrator slot renders an initial setup form collecting a registered mobile number, strong password, and confidential recovery passkey. To reset a forgotten password later, click **Forgot Password / Reset Access** on the Head Administrator Portal and supply your registered mobile number + personal recovery passkey (or `HEAD_ADMIN_RECOVERY_KEY` configured on the server).

## 2. Database Schema, Non-Destructive Upgrades & Backups

The server initializes and safely migrates the relational SQLite schema (`data/salah_tracker.sqlite`, WAL mode with foreign keys enforced) in `src/server/db.ts` on startup:

- **Automatic Upgrade Protection**: Migration `002_mir_academy_upgrade` creates a backup snapshot under `data/backups/` before adding new columns so existing student records and attendance history remain completely intact.
- **Database Health & Live Sync**: `GET /api/health` and student attendance endpoints return verified SQLite write confirmation and `Asia/Karachi` timestamps.
- **Data Management & `.sqlite` Snapshots**: Head Administrators can inspect database health, table counts, monthly records, program archives, and trigger real `VACUUM INTO` `.sqlite` backups (`data/backups/`) with direct `.sqlite` downloads from **Admin Portal → Data Management**.

Firebase Firestore security rules (`firestore.rules`) and schema blueprint (`firebase-blueprint.json`) are also provisioned and validated via `npm run lint:rules`.

## 3. Build & Production Run

```bash
# Install dependencies
npm install

# Run unit tests (mobile normalization, timezone & Salah calculation rules)
npm test

# Type-check & validate Firestore security rules
npm run lint
npm run lint:rules

# Build frontend PWA & static bundle
npm run build

# Start production Express + API + SPA server on port 3000
npm start
```

## 4. Reverse Proxy Requirement

When nginx or another reverse proxy serves the public domain/IP, it must forward
both application and API traffic to the Node process. Serving static files with
one server while forwarding no `/api` routes will produce login/register 404s.

An nginx server block should contain:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Requested-With $http_x_requested_with;
}

location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

After updating nginx, validate and reload it:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

For the currently configured public IP, `APP_URL=http://130.210.12.83` requires
the public nginx server to proxy `/api/*` and `/` to Express. A port-only URL such
as `http://130.210.12.83:3000` is not an HTTPS production setup and is separate
from nginx routing.
