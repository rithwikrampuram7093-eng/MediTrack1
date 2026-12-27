# MediTrack

MediTrack is a role based healthcare management application for administration, clinical staff, reception teams, and patients. It uses a React and Vite client, an Express API, and MongoDB through Mongoose. The UI reads and writes the same API and database as the backend; dashboard figures are database queries.

## Architecture

```mermaid
flowchart LR
  Browser[React app / BrowserRouter] -->|Axios, same origin /api| API[Express API]
  API --> Auth[JWT authentication and role middleware]
  Auth --> Controllers[Resource handlers and validation]
  Controllers --> Models[Mongoose models]
  Models --> DB[(MongoDB)]
```

The browser uses an HttpOnly, SameSite cookie for the eight hour JWT session. The cookie is not readable by page JavaScript. Express validates the token and active user on each protected request. All role checks and patient ownership filters are applied by backend middleware and queries. Passwords are hashed with bcryptjs (12 rounds). Public registration always creates a Patient; only an Admin can create Doctor and Receptionist staff accounts. The app does not provide a public Admin signup.

## Project layout

```text
backend/       Express server, database setup, models, authorization, provisioning, demo seeder, API tests
frontend/      Vite React app, routes, API client, auth context, pages and styles
docs/          Reserved for additional project material
.env.example   Configuration names and safe placeholders
```

## Requirements and setup

Use Node.js 20 or later and a MongoDB database that the local machine can reach.

1. Copy `.env.example` to `.env` and set `MONGO_URI` to the supplied MongoDB URL.
2. Set `JWT_SECRET` to a private random value of at least 32 characters. For example, generate one with Node: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Keep `.env` private; it is ignored by Git.
3. Run `npm install` at the project root.
4. Start the API and client with `npm run dev`.
5. Open `http://localhost:5173`. The configured API health endpoint is `http://localhost:5001/api/health` in this workspace (`PORT=5001`).

`npm start` starts only the API. Use `npm run dev:server` and `npm run dev:client` to run each side separately. The frontend reads `PORT` or `API_PORT` from the root environment for its `/api` proxy. Port 5000 was occupied by another local server, so this workspace uses port 5001. For a production build, host the `frontend/dist` output behind a web server that serves `index.html` as the fallback for non-API routes. Set `CLIENT_ORIGIN` to the exact deployed client origin and use HTTPS in production.

## Database relationships

`User` stores identity, normalized unique email, role, active status, and the password hash. Patient, Doctor, and Receptionist profiles each reference one User. Doctor can reference a Department; Department can list Doctor references. Appointment joins Patient, Doctor, optional Department, and creator. MedicalRecord joins Patient, Doctor, and optional Appointment. Prescription and Report join Patient and Doctor and can reference a MedicalRecord. ActivityLog records actor, action, resource type, and resource identifier. Mongoose timestamps are enabled. Unique indexes protect emails, profile identifiers, department names/codes, and active appointment slot collisions.

## API contract

All JSON API routes are under `/api`; responses use `{ success, message, data }`, or `{ success: false, message, code }`. List resources return `data.items` and pagination metadata. API unknown routes return `API_NOT_FOUND` JSON. Frontend unknown routes render the React 404 page.

| Resource | Routes | Access |
| --- | --- | --- |
| Health | `GET /health` | Public; server and DB state reported separately |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/password`, `POST /auth/logout` | Public sign in/up; authenticated profile and password management |
| Patients | `GET /patients`, `GET /patients/:id`, `POST /patients`, `PUT /patients/:id`, `DELETE /patients/:id` | Admin, Doctor, Receptionist reads; Admin/Receptionist writes; public registration creates patient profile |
| Doctors | `GET /doctors`, `GET /doctors/:id`, `POST /doctors`, `PUT /doctors/:id`, `DELETE /doctors/:id` | Authenticated reads; Admin writes |
| Departments | `GET /departments`, `GET /departments/:id`, `POST /departments`, `PUT /departments/:id`, `DELETE /departments/:id` | Authenticated reads; Admin writes |
| Appointments | `GET /appointments`, `GET /appointments/:id`, `POST /appointments`, `PUT /appointments/:id`, `PATCH /appointments/:id/status`, `DELETE /appointments/:id` | Authenticated, scoped reads; permitted self booking and staff scheduling/status operations |
| Clinical data | `/medical-records`, `/prescriptions`, `/reports` support documented list/detail/create/update operations; records also support delete | Admin/Doctor clinical writes; patient reads are ownership scoped |
| Staff | `GET /staff`, `POST /staff`, `PUT /staff/:id`, `PATCH /staff/:id/status` | Admin only |
| Activity | `GET /activity-logs` | Admin only, paginated |
| Portal | `GET /patient-portal/overview`, `/profile`, `/history`, `/history/:recordId`, `/prescriptions`, `/reports`, `/appointments`; `PATCH /patient-portal/profile` | Patient only; server scopes by current profile |
| Analytics | `GET /analytics/dashboard` and `GET /analytics/overview?days=30` | Admin only; database-backed totals, trends, patient/department/doctor analytics, activity, and audit entries |

List endpoints accept `page`, `limit`, and `search`; appointments accept `status`. The analytics overview accepts `days` (1, 7, 30, 90). All endpoint strings live in `frontend/src/api/client.js`; `paths` are prefixed by the single Axios base `/api`, so calls never add a second `/api` prefix.

## Admin provisioning

An initial administrator must be created deliberately. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and a private `ADMIN_PASSWORD` (12+ characters) in `.env`, then run `node backend/scripts/provision-admin.js`. This command is never run by server startup, refuses to proceed if an Admin exists, and does not print credentials. Remove the temporary provisioning variables after use.

## MongoDB Atlas demo data

All application persistence uses the MongoDB database named in the root `.env` `MONGO_URI`. The optional demo seeder creates exactly eight fictional patients and linked accounts, five doctors, one receptionist, one demo administrator, five departments, sixteen appointments, sixteen medical records, eight prescriptions, eight reports, and activity log records. Every document has stable demo identifiers and ObjectId references. The admin overview loads the patient directory through `GET /api/patients`; patient overview/profile and portal lists are scoped to the authenticated Patient.

The seeder does not run at startup and does not delete or update existing documents. It displays the credential-free host identity and exact database name, refuses database names that do not end in `_demo` or `_test`, refuses production-like names, and requires the exact target database in an explicit confirmation flag. A unique deterministic key and ID are checked before every insert. A collision with a pre-existing unrelated account or identifier stops the transaction. Existing demo users keep their password hashes. Newly created account credentials are written once to an ignored local `.local/` report; passwords are not printed or returned by APIs.

First run the test suite, which seeds a separate disposable `meditrack_test` MongoDB replica set, checks relationship integrity and API retrieval, and runs the seeder a second time to verify idempotency and password preservation. Only after reviewing the target printed by the command, seed an approved Atlas database whose name ends with `_demo` or `_test`:

```sh
npm run seed-demo -- --confirm-target=meditrack_demo
```

Replace `meditrack_demo` with the exact database name in the root `.env` URI. The command prints per-collection document counts after successful verification. It never prints the connection URL or credentials. The seeder intentionally has no force, reset, or delete mode.

For a disposable demo database whose account passwords are unknown, reset the demo-only accounts with:

```sh
npm run reset-demo-passwords -- --confirm-target=meditrack_demo
``` The seeder intentionally has no force, reset, or delete mode.

## Commands

```sh
npm install
npm run dev
npm start
npm test
npm run lint
npm run build
```

The backend test config is `backend/jest.config.js`. Data-backed tests use an isolated disposable MongoDB replica set and never read the root Atlas URI.

## Troubleshooting

- Startup says `MONGO_URI is required`: create the root `.env` and set the MongoDB URI.
- Startup says `JWT_SECRET must be configured`: set a random secret of 32 or more characters; no insecure default is used.
- Health reports `database: disconnected`: check URI, network access, credentials, and MongoDB allowlist. The server refuses to start when the initial connection fails.
- Browser cannot reach API: use the configured `PORT`/`API_PORT`, start both processes with `npm run dev`, and inspect the matching API health route.
- Direct route refresh in production: configure the static host's SPA fallback to `frontend/dist/index.html` for frontend paths and leave `/api/*` routed to Express.
- Cookie session unavailable across origins: configure HTTPS, exact `CLIENT_ORIGIN`, credentialed CORS, and same-site deployment. Do not put database credentials in frontend variables.

## Current implementation notes

The core models, authentication, RBAC, patient scoping, appointment slot unique indexes, resource routes, admin metrics, role dashboards, frontend route guards, and unknown-route handling are implemented. File upload storage, richer report retrieval, date range chart series, custom date analytics, department/doctor aggregate analytics, and detailed inline edit workflows are not currently implemented. See endpoint permissions above before expanding roles. Any operational or academic evaluation should use an isolated database and real test accounts.
