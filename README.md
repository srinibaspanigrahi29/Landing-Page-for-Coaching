# Nexa Impact Solutions — Introduction to Product Management

A responsive, static landing page for **Introduction to Product Management**, taught by **Srinibas Panigrahi**. The frontend remains plain HTML, CSS, and JavaScript with no build step. Its registration form posts to a separate Cloudflare Worker backed by Cloudflare D1.

## Project structure

- `index.html` — Single-page course landing page and registration form.
- `css/styles.css` — Existing responsive styles and visual design.
- `js/main.js` — Navigation, scroll effects, frontend validation, and registration API integration.
- `assets/srinibas-panigrahi.jpg` — Instructor portrait.
- `worker/src/index.mjs` — Cloudflare Worker REST API (`POST /api/register` only).
- `worker/migrations/0001_create_registrations.sql` — D1 schema and indexes.
- `worker/wrangler.toml` — Worker and D1 binding configuration.
- `worker/tests/worker.test.mjs` — API validation and security tests.

The site remains static and should continue to use its existing frontend host and deployment process. Deploy only the `worker/` project to Cloudflare Workers.

## Cloudflare setup and deployment

1. Create or sign in to a Cloudflare account at [dash.cloudflare.com](https://dash.cloudflare.com/). The account's free plan is sufficient for this setup, subject to Cloudflare's current limits.
2. Install a supported Node.js LTS release and open a terminal in `worker/`.
3. Install Wrangler and the test runner dependencies:

   ```sh
   npm install
   ```

4. Create the D1 database. From `worker/`, run:

   ```sh
   npm run db:create
   ```

   Copy the `database_id` from Wrangler's output into `database_id` in `worker/wrangler.toml`, replacing `REPLACE_WITH_DATABASE_ID`.

   Alternatively, create a D1 database named `nexa_course_db` in the Cloudflare Dashboard (Workers & Pages → D1 → Create database), then copy its database ID into the same setting.

5. Apply the migration to the remote database:

   ```sh
   npm run db:migrate:remote
   ```

   For local development, use `npm run db:migrate:local`.

6. In `worker/wrangler.toml`, set `ALLOWED_ORIGIN` to the exact origin of the deployed landing page: scheme and hostname only, with no path or trailing slash (for example, `https://www.example.com`). This is the only browser origin the API will accept. Do not use `*`.
7. Run the Worker locally, if desired:

   ```sh
   npm run dev
   ```

   Local testing also requires a matching `Origin` header; if testing the frontend locally, temporarily set `ALLOWED_ORIGIN` to its local origin and restore the production origin before deployment.
8. Run the focused API tests:

   ```sh
   npm test
   ```

9. Deploy only the backend:

   ```sh
   npm run deploy
   ```

   On first use, Wrangler will ask you to authenticate. The deployment output includes the Worker URL, normally `https://nexa-course-registration-api.<your-workers-subdomain>.workers.dev`.
10. In `js/main.js`, set `REGISTRATION_CONFIG.apiEndpoint` to the full deployed endpoint, for example:

    ```js
    apiEndpoint: 'https://nexa-course-registration-api.<your-workers-subdomain>.workers.dev/api/register',
    ```

    Commit and publish this small JavaScript change using the existing frontend deployment process. No frontend hosting or URL changes are needed.

The Worker returns an error if its database binding or allowed origin is not configured. The origin restriction is a browser CORS control, not authentication: non-browser clients can forge an `Origin` header. The Worker accepts submissions only and has no endpoint for reading records. A small per-isolate IP rate limit is included as basic abuse protection; because Workers isolates can restart or scale independently, configure a Cloudflare edge rate-limiting rule as an additional production control if available for your zone.

## Registration API

`POST /api/register` accepts JSON:

```json
{
  "full_name": "Rahul Sharma",
  "email": "rahul@gmail.com",
  "phone": "9876543210",
  "current_profile": "Working Professional",
  "learning_goals": "I want to transition into Product Management."
}
```

The first four fields are required; `learning_goals` is optional. On successful insertion the API returns HTTP `201`:

```json
{
  "success": true,
  "message": "Registration submitted successfully."
}
```

Invalid input returns HTTP `400`; disallowed origins return `403`; oversized bodies return `413`; rate-limited requests return `429`; and database errors return `500`. SQL values are bound as prepared-statement parameters. The D1 binding and database ID exist only in Worker configuration and are never sent to the browser.

## Query registrations

No public read API is provided. Query the private D1 database from the Cloudflare Dashboard or Wrangler.

### Cloudflare Dashboard

1. Sign in to the Cloudflare Dashboard.
2. Open **Workers & Pages → D1** and select `nexa_course_db`.
3. Open its **Console** / SQL console and execute a query below.

### VS Code terminal with Wrangler

From `worker/`, execute a read-only query against the deployed database:

```sh
npx wrangler d1 execute nexa_course_db --remote --command "SELECT id, full_name, email, phone, current_profile, learning_goals, created_at FROM course_registrations ORDER BY created_at DESC"
```

Replace the SQL after `--command` with any of these examples:

```sql
-- All registrations
SELECT * FROM course_registrations;

-- Latest registrations first
SELECT * FROM course_registrations ORDER BY created_at DESC LIMIT 50;

-- Total registrations
SELECT COUNT(*) AS total_registrations FROM course_registrations;

-- Filter by current profile
SELECT * FROM course_registrations
WHERE current_profile = 'Working Professional'
ORDER BY created_at DESC;

-- Find an email address
SELECT * FROM course_registrations
WHERE email = 'rahul@gmail.com';

-- Registrations in a UTC date range (inclusive start, exclusive end)
SELECT * FROM course_registrations
WHERE created_at >= '2026-01-01T00:00:00Z'
  AND created_at < '2026-02-01T00:00:00Z'
ORDER BY created_at DESC;

-- Group registrations by profile
SELECT current_profile, COUNT(*) AS registrations
FROM course_registrations
GROUP BY current_profile
ORDER BY registrations DESC;
```

For a one-off query from VS Code, for example:

```sh
npx wrangler d1 execute nexa_course_db --remote --command "SELECT COUNT(*) AS total_registrations FROM course_registrations"
```

## Tests and deployment limits

Run `npm test` in `worker/` for the local API tests. These cover successful parameterized insertion, required fields, email and phone validation, exact-origin CORS/preflight, oversized bodies, rate limiting, database errors, and rejection of read/unknown routes. A real deployed D1 insert, Dashboard query, duplicate-click browser behavior, and browser cross-origin submission must be verified after configuring your Cloudflare account, live landing-page origin, database ID, and Worker URL; they cannot be confirmed from this repository alone.

The frontend's existing design, fields, labels, options, and CSS are intentionally unchanged.

## Course RAG chatbot

The optional FastAPI RAG chatbot lives in `course-rag-chatbot/`:

- `course_docs/` - approved course overview, syllabus, fees, and FAQ content.
- `backend/ingest.py` - offline Markdown chunking and local embedding ingestion.
- `backend/main.py` - FastAPI `/api/chat` and `/api/health` endpoints.
- `frontend/chat-widget.css` and `frontend/chat-widget.js` - embeddable landing-page widget.
- `.env.example` - environment variable template.
- `README.md` - local setup and deployment instructions.

The landing page uses `http://127.0.0.1:8000/api/chat` for local development. Replace it with the deployed HTTPS chat API URL before publishing the production landing page. Never put the Gemini API key in frontend code; configure it as a backend environment secret.
