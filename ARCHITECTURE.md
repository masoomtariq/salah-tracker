# MIR Academy Technical Architecture

MIR Academy is a full-stack, bilingual Salah attendance and student monitoring PWA. The application uses a small monolithic Node.js process that serves both the React frontend and REST API.

```text
Browser / installed PWA
  -> React 19 client
  -> Express REST API
  -> SQLite application database
  -> Local SQLite backup snapshots
```

## System Components

### Frontend

- React 19, TypeScript, and Vite
- Tailwind CSS 4 for styling
- Recharts for attendance and dashboard charts
- Lucide React for icons
- Motion for interface animations
- React Context for authentication, language, academy settings, and application state
- English/Urdu localization with RTL support for Urdu

The main application entry points are:

- `src/main.tsx` - React bootstrap
- `src/App.tsx` - application shell and role-based routing
- `src/context/AppContext.tsx` - global state and API access
- `src/components/StudentPortal.tsx` - student attendance and reports
- `src/components/AdminPortal.tsx` - administrator dashboard and management
- `src/components/AuthPages.tsx` - student and administrator authentication
- `src/utils/salahLogic.ts` - shared dates, calculations, and attendance rules

### Progressive Web App

`vite.config.ts` generates the PWA service worker and install manifest. It includes offline asset caching, app icons, auto-updates, and an installable standalone mode. API routes are excluded from service-worker navigation fallbacks.

The UI provides an offline banner and install instructions for supported browsers and iOS. The PWA caches static assets, but attendance and account operations require the Express API and are not implemented as offline database synchronizers.

### Backend

`server.ts` is the combined Express application and HTTP server:

- Development mode uses Vite middleware and Hot Module Replacement.
- Production mode serves the compiled `dist/` directory and SPA fallback.
- API routes are exposed under `/api`.
- The HTTP server listens on `0.0.0.0:3000`.
- Express handles JSON requests, security headers, trusted proxy configuration, authentication guards, CSRF checks, and rate limiting.

Supporting server modules are:

- `src/server/auth.ts` - sessions, password hashing, OTP challenge helpers, account checks, and role guards
- `src/server/rateLimit.ts` - in-memory IP-based request throttling
- `src/server/db.ts` - SQLite initialization, migrations, seeding, and backups

## Authentication and Authorization

The system supports two roles:

- `student`
- `head_admin`

There are two independently configured Head Administrator slots: `head_admin_1` and `head_admin_2`.

Student authentication uses normalized Pakistani mobile numbers and one-time verification codes. OTP challenges are:

- Stored in SQLite with a salted hash
- Valid for 10 minutes
- Limited to five attempts
- Consumable once

OTP delivery is previewed in the API response when `OTP_DELIVERY_MODE=preview`. There is no live SMS or WhatsApp provider integration in the current implementation.

Head Administrators use mobile-number/email login aliases and salted `scrypt` passwords. Recovery passkeys are also salted and hashed.

Sessions use:

- A random bearer token
- An HMAC-SHA256 token hash stored in SQLite
- 12-hour expiration by default
- 30-day expiration for “remember me”
- HttpOnly, Secure, Partitioned cookies
- Bearer-token support for API clients
- Role and account-status validation on protected routes
- CSRF protection for cookie-based state-changing requests

In-memory rate limiters protect OTP requests and authentication verification requests.

## SQLite Database

The live application database is SQLite, located at:

```text
data/salah_tracker.sqlite
```

The database uses:

- WAL journal mode
- Foreign-key enforcement
- Startup migrations
- Initial academy and program seeding
- Indexed student and attendance lookups

Primary tables are:

- `users`
- `students`
- `administrators`
- `salah_programs`
- `program_enrollments`
- `prayer_attendance`
- `notifications`
- `audit_logs`
- `academy_settings`
- `otp_challenges`
- `sessions`
- `database_backups`
- `migrations`

The migration implementation in `src/server/db.ts` creates a pre-upgrade backup before applying the MIR Academy upgrade to an existing database containing student records.

## Core Data Model

### Students

Student records include the public student code, name, preferred language, guardian metadata, account status, reminder settings, masked/recoverable contact information, and recovery credentials.

### Programs

A Salah program represents a 30-day schedule with English and Urdu titles, start/end dates, active status, and past-edit policy.

### Enrollments

Enrollments connect students to one or more Salah programs. A student is automatically enrolled in the active program when first loading a dashboard and not already enrolled.

### Attendance

Each attendance record represents one of five prayers for one student on one date in one program:

- `fajr`
- `dhuhr`
- `asr`
- `maghrib`
- `isha`

Allowed stored statuses are:

- `performed`
- `missed` (presented to users as “Not-Performed / Missed”)
- `not_recorded`
- `not_applicable` (presented to users as “Excuse”, with “For Girls only” guidance)

The student and administrator correction interfaces expose the three actionable choices:
`performed`, `missed`, and `not_applicable`. `not_recorded` remains an internal
unrecorded state used for calculations and reporting.

### Program End Dates

The existing `salah_programs.end_date` column already stores the end date, so
adding an explicit end-date field does not require a new table or migration.
Existing programs retain their current `end_date` values. New and edited
programs require a valid end date that is not earlier than the start date.

The database enforces a unique record per student, program, date, and prayer.

## Data Flow

### Public and Session Initialization

1. The browser loads the React PWA.
2. `AppContext` requests `/api/public/context`.
3. The server returns the Karachi date, academy settings, database status, and active program.
4. `AppContext` requests `/api/auth/session`.
5. The server resolves the bearer token or cookie session and returns the role and session user.
6. The application router sends the user to the public page, student portal, or administrator portal.

### Student Attendance Flow

1. The student opens the dashboard.
2. `/api/student/dashboard` loads the selected program, enrolled programs, notifications, and attendance map.
3. The student edits one or more prayer statuses for an eligible date.
4. `/api/student/attendance` validates the date, prayers, statuses, program, and edit rules.
5. Express writes or updates attendance records in SQLite.
6. The dashboard reloads attendance and recalculates daily, weekly, and monthly statistics.

Future dates are excluded and locked. Past dates follow the active program’s past-edit policy.

### Administrator Flow

1. A Head Administrator authenticates through `/api/admin/login` or initial administrator claiming.
2. Protected `/api/admin/*` endpoints verify the Head Administrator role and active account status.
3. The administrator can:
   - View academy-wide KPIs
   - Search and filter students
   - Create or update students
   - Correct attendance
   - Create or update Salah programs
   - Update academy settings
   - View audit logs
   - Create and download SQLite backups
   - Preview and export reports

### Reporting Flow

1. The browser requests `/api/admin/reports/data` or a student-facing dashboard report.
2. Express reads SQLite attendance records and computes statistics.
3. The server performs date-range, weekly, monthly, individual, and academy aggregation.
4. The client renders charts and exports CSV or Excel files.
5. PDF output is generated in the browser from the rendered report element.

Calculations use the Asia/Karachi date, five prayers per elapsed day, `not_applicable` exclusions, and the 30-day program split of four seven-day weeks plus a final two-day period.

## API Areas

Representative route groups include:

- Public:
  - `/api/health`
  - `/api/public/context`
- Authentication:
  - `/api/auth/session`
  - `/api/auth/logout`
  - `/api/auth/request-otp`
  - `/api/auth/register`
  - `/api/auth/login-otp`
  - `/api/auth/recover`
- Student:
  - `/api/student/dashboard`
  - `/api/student/attendance`
  - `/api/student/profile`
  - `/api/student/notifications/read`
  - `/api/student/account`
- Head Administrator:
  - `/api/admin/overview`
  - `/api/admin/students`
  - `/api/admin/programs`
  - `/api/admin/settings`
  - `/api/admin/audit-logs`
  - `/api/admin/database/*`
  - `/api/admin/reports/data`

## Backups and Database Operations

The administrator Data Management view exposes database health, table counts, backup creation, and backup downloads.

Backups use SQLite’s transactional `VACUUM INTO` operation, producing a consistent snapshot even in WAL mode. Snapshot files are stored in:

```text
data/backups/
```

Backup metadata is also recorded in `database_backups`, and `academy_settings.last_backup_at` is updated after a successful backup.

## Firebase Configuration

The repository includes Firebase SDK initialization, an app configuration JSON, a Firestore schema blueprint, and Firestore security rules:

- `src/lib/firebase.ts`
- `firebase-applet-config.json`
- `firebase-blueprint.json`
- `firestore.rules`
- `security_spec.md`

No application component imports the Firebase module. The implemented runtime application does not read or write Firestore; SQLite is the active application database. Firebase artifacts should therefore be considered legacy or provisioning configuration unless the application is migrated to them.

## Build and Test

Available scripts:

- `npm run dev` - start Express and Vite development middleware
- `npm run build` - produce the production PWA bundle
- `npm start` - run the production Express and static SPA server
- `npm test` - run Salah logic and mobile-normalization tests
- `npm run lint` - run TypeScript validation
- `npm run lint:rules` - lint Firestore security rules

The unit tests cover Karachi timezone handling, Friday prayer labels, 30-day report structure, past/future edit rules, percentages, and Pakistani mobile-number normalization.

## Environment Configuration

Important environment variables include:

- `PORT` - documented in deployment documentation, although the current implementation is fixed at `3000`
- `TZ=Asia/Karachi`
- `APP_URL` - public HTTPS origin
- `SESSION_SECRET` - HMAC and session signing secret
- `OTP_DELIVERY_MODE=preview`
- `HEAD_ADMIN_1_MOBILE`
- `HEAD_ADMIN_1_EMAIL`
- `HEAD_ADMIN_1_PASSWORD`
- `HEAD_ADMIN_2_MOBILE`
- `HEAD_ADMIN_2_EMAIL`
- `HEAD_ADMIN_2_PASSWORD`
- `HEAD_ADMIN_RECOVERY_KEY`

Real passwords and secrets must be supplied through production environment configuration and not committed to source control.

## Deployment Model

The supported deployment shape is a single Node.js process:

1. Install dependencies.
2. Configure environment variables.
3. Run tests and validation.
4. Run `npm run build`.
5. Start `npm start`.
6. Serve the application and API through HTTPS on port `3000` or a platform reverse proxy.
7. Persist the `data/` directory across deployments, restarts, and container recreation.

The repository does not contain Docker, CI workflow, Terraform, or platform-specific deployment files. [DEPLOYMENT.md](DEPLOYMENT.md) is the operational deployment guide.
