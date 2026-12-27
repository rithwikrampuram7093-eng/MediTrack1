# MediTrack Backend

Express and Mongoose API for MediTrack. This directory is self-contained and can be cloned and run independently from the frontend.

## Requirements

- Node.js 20 or newer
- MongoDB for local development, or a MongoDB Atlas database you are authorized to use

## Setup

```sh
npm install
```

Copy `.env.example` to `.env` and set `MONGO_URI` and a private `JWT_SECRET` of at least 32 characters. Keep `.env` out of Git. Use a development or test database for local work.

Start the API with `npm start`, or use `npm run dev` for automatic restarts. The default port is 5000 and the default allowed frontend origin is `http://localhost:5173`.

## Commands

- `npm test` runs backend API and seeder safety tests against disposable in-memory MongoDB instances.
- `npm run seed-demo -- --confirm-target=<database>` seeds demo records only after displaying the selected MongoDB host and database. The database name must end in `_demo` or `_test`. The command does not run automatically.
- `npm run provision-admin` creates the initial administrator using `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from `.env`.

## API

The API is mounted under `/api`. `GET /api/health` reports service and database connection status. Authentication uses secure, HTTP-only cookies. Patient and staff routes require authenticated accounts with the appropriate role.

The backend tests use only their disposable test database. Do not point test or demo commands at a production database.
