# Patwari Practice Set

Bilingual (Hindi–English) HP Patwari exam preparation: authentic previous-year
questions, 120-question mock tests (40 English · 40 Mathematics · 40 others),
server-side evaluation, PDF import with OCR, and admin review.

**One project, one repository, one Vercel deployment.** Frontend pages and the
backend (Route Handlers + Server Actions) live in this single Next.js app.
PostgreSQL, private file storage and the OCR job runner are managed services
called from this codebase. They are not separate applications.

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components), React 19, TypeScript |
| UI | Tailwind CSS 4, shadcn/ui (new-york), Lucide icons, self-hosted Inter + Noto Sans Devanagari |
| Database | PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`) |
| Auth | Better Auth (email + password, Student/Admin roles) — Phase 3 |
| Validation | Zod |
| Files | S3-compatible private bucket (Cloudflare R2) — Phase 4 |
| PDF/OCR jobs | Trigger.dev tasks in `src/trigger/` with Tesseract (hin+eng) — Phase 4 |
| Tests | Vitest (unit + integration against a real database) |

## Getting started (local)

Requirements: Node.js 22+, PostgreSQL 15+ (local install or a free Neon project).
To import the question-bank PDF you also need **poppler** (`pdftotext`, `pdftoppm`, `pdfinfo`)
and **Tesseract** with Hindi data (`tesseract-ocr-hin`) on your PATH.

```bash
npm install                 # also runs `prisma generate` (works before .env exists)
cp .env.example .env        # set DATABASE_URL, DIRECT_URL, BETTER_AUTH_SECRET
npm run db:deploy           # apply migrations
npm run db:seed             # insert the examination subjects
npm run admin:create -- you@example.com "Your Name"   # prompts for a password (or set ADMIN_PASSWORD)
npm run dev                 # http://localhost:3000
```

Log in with the admin account and you land in `/admin`. Students register at `/register`.
Health check: `GET /api/health` returns `{"status":"ok","database":"ok"}`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Pooled Postgres URL used by the app (Neon: the `-pooler` host) |
| `DIRECT_URL` | yes for migrations | Direct (unpooled) URL used by Prisma CLI (`db:deploy`, `db:seed`) |
| `BETTER_AUTH_SECRET` | yes | ≥ 32 random chars: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `BETTER_AUTH_URL` | yes | `http://localhost:3000` locally, `https://your-domain` in production |
| `STORAGE_ENDPOINT` / `STORAGE_BUCKET` / `STORAGE_ACCESS_KEY_ID` / `STORAGE_SECRET_ACCESS_KEY` / `STORAGE_REGION` | production | Private S3-compatible bucket (Cloudflare R2: endpoint `https://<account>.r2.cloudflarestorage.com`, region `auto`) |
| `ALLOW_LOCAL_STORAGE` | optional | `true` lets a production build (`npm start`) store PDFs in `./.storage` instead of a bucket. For a single machine only; never on Vercel |
| `TRIGGER_SECRET_KEY` | production | Trigger.dev server key; PDF jobs run there. Without it, `npm run dev` processes uploads in the same process |
| `TRIGGER_PROJECT_REF` | for deploys | Trigger.dev project ref (`proj_…`), read by `trigger.config.ts` |
| `ADMIN_PASSWORD` | optional | Password for `npm run admin:create` without the interactive prompt (CI / scripts). Don't keep it in `.env` afterwards |

## Scripts

| Script | What it does |
| --- | --- |
| `dev` / `build` / `start` | Next.js development, production build, production server |
| `lint` / `typecheck` / `test` | ESLint, route-type generation + `tsc --noEmit`, Vitest |
| `db:migrate` | Create a new migration after editing `prisma/schema.prisma` (development only) |
| `db:deploy` | Apply pending migrations (used in Vercel builds) |
| `db:seed` | Upsert examination subjects (never creates questions) |
| `db:studio` | Browse the database |
| `admin:create` | Create the first admin, or promote an existing account: `npm run admin:create -- email "Name"` |
| `pdf:extract` | Offline page extraction (text layer + Hindi OCR), resumable: `npm run pdf:extract -- <pdf> <extractDir> --concurrency <cores>` |
| `pdf:subjects` | Suggest the PDF's subject page ranges from extracted pages: `npm run pdf:subjects -- <extractDir> --out subject-map.json` |
| `import:pdf` | Offline bulk import of extracted pages: `npm run import:pdf -- <pdf> <extractDir> --subject-map subject-map.json` |
| `trigger:dev` / `trigger:deploy` | Run / deploy the Trigger.dev tasks in `src/trigger/` |
| `vercel-build` | What Vercel runs: generate client → migrate → build |

## Project structure

```
prisma/                 schema.prisma, migrations/, seed.ts
prisma.config.ts        Prisma CLI config (uses DIRECT_URL)
scripts/                create-admin, pdf-extract, subject-ranges, import-pdf
src/app/(public)/       landing, login, register
src/app/(student)/      dashboard, practice sets, results, review, history, profile
src/app/examination/    full-screen test interface
src/app/admin/          dashboard, PDF management, question bank, subjects, practice sets
src/app/api/            Route Handlers (health, auth, attempts, admin PDF upload/jobs)
src/actions/            Server Actions (admin, student)
src/components/         ui/ (shadcn), admin/, examination/, layout/, student/
src/config/             env validation (server-only), subjects + 40/40/40 rule
src/lib/                prisma client, services, pdf (extract/parse), storage, validations
src/trigger/            Trigger.dev task: process-pdf
src/generated/prisma/   generated Prisma client (git-ignored)
tests/                  unit/, integration/
```

## Data rules (enforced in schema and services)

- **Admin review before anything goes live.** Imported questions enter only as `PENDING_REVIEW`
  (clean) or `NEEDS_CORRECTION` (parser flags such as missing answer, disputed/third-party answer,
  wrong option count, OCR doubt, duplicate). Students only ever see `APPROVED` questions, and only
  through a **published** practice set.
- A question can't be approved without a verified correct option. Missing answers and explanations
  are never invented; "Website answer", "Likely Answer" and "Source answer" lines in the PDF are
  treated as unverified and held for an admin.
- "Approve all clean" only approves pending questions with no blocking flag, confidence ≥ 0.9 and
  not a duplicate. Everything else needs a human edit/confirm in the question editor.
- Hindi or English content may be missing (the source has single-language sections), but at least one language must be complete.
- Each attempt stores a frozen copy of every question (`AttemptQuestion`), so later edits never change past results.
- Correct answers are never sent to the browser before submission.
- Submission is idempotent (`Attempt.submissionKey`) and runs in one transaction.

## Importing the question bank

### Option A — upload in the admin panel

Admin → **PDF management → Upload PDF**. The browser uploads straight to the private bucket
(presigned PUT), then a job extracts, parses and saves the questions. Progress is shown live;
**Retry / resume** continues from the last finished page. Locally (`npm run dev`, no Trigger.dev)
the job runs in the dev server process — keep the terminal open (2,516 pages ≈ 1–2 hours).

### Option B — offline import (recommended for the 2,516-page bank)

Runs the slow OCR on any machine with spare cores, then loads the result in one go.

```bash
# 1. Extract every page to JSON (resumable: re-run to continue, finished pages are skipped)
npm run pdf:extract -- "question-bank.pdf" ../extract --concurrency 4

# 2. Suggest subject page ranges, check them, edit subject-map.json if needed
npm run pdf:subjects -- ../extract --out subject-map.json

# 3. Import (rejects a PDF that was already imported; uploads it to storage)
npm run import:pdf -- "question-bank.pdf" ../extract --subject-map subject-map.json
```

The import prints total / flagged / duplicate counts and a per-subject table. To change the
ranges later: Admin → PDF management → *Subject page ranges* → **Save & re-classify**, or
`npm run import:pdf -- --reclassify <documentId> --subject-map subject-map.json`.
Questions an admin has already reviewed are never overwritten.

Then: **Question bank** → review (filter by status/flag, edit, approve) → **Approve all clean**
→ **Practice sets → Generate** (each set is exactly 40 English + 40 Mathematics + 40 others,
from approved questions only) → **Publish**.

## Cloudflare R2 (private storage)

1. R2 → **Create bucket** (e.g. `patwari-pdfs`). Leave public access **off**.
2. R2 → **Manage API tokens** → *Object Read & Write* for that bucket. Put the values in
   `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, and the S3 endpoint in `STORAGE_ENDPOINT`.
3. Bucket → **Settings → CORS policy**, so the admin's browser can PUT the PDF directly:

```json
[
  {
    "AllowedOrigins": ["https://your-domain", "http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

## Trigger.dev (background OCR jobs)

1. Create a project at trigger.dev; copy its ref (`proj_…`) into `TRIGGER_PROJECT_REF` and the
   **prod** secret key into `TRIGGER_SECRET_KEY` (in Vercel too).
2. In Trigger.dev → project → **Environment variables (prod)** add `DATABASE_URL` and the
   `STORAGE_*` values — the task reads the PDF from the bucket and writes to the database.
3. Deploy the task: `npm run trigger:deploy` (the image installs poppler + Tesseract hin/eng,
   see `trigger.config.ts`). Locally `npm run trigger:dev` runs tasks against the dev environment.
4. Automatic deploys: `.github/workflows/trigger.yml` deploys on every push to `main` that touches
   the task code. Add the repository secret **`TRIGGER_ACCESS_TOKEN`** (Trigger.dev → Account →
   Personal Access Tokens) and the repository variable `TRIGGER_PROJECT_REF`.

## Deploying to Vercel

1. Push this repository to GitHub.
2. In Vercel: **Add New → Project → Import** the repository. Framework preset: Next.js. Root directory: the repository root.
3. In the project: **Storage → Neon (Marketplace)** to create the database (sets `DATABASE_URL`;
   add `DIRECT_URL` with the unpooled string). Turn on preview branches so each preview deployment gets its own database branch.
4. Add the remaining variables (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `STORAGE_*`,
   `TRIGGER_SECRET_KEY`, `TRIGGER_PROJECT_REF`) for Production and Preview. Do **not** set
   `ALLOW_LOCAL_STORAGE` on Vercel.
5. Deploy. Vercel runs `npm run vercel-build`, which applies migrations before building.
6. Once against production: `DIRECT_URL=… npm run db:seed`, then
   `DATABASE_URL=… npm run admin:create -- you@example.com "Your Name"`.
7. Import the PDF (option A in the admin panel, or option B from your machine with the production
   `DATABASE_URL` and `STORAGE_*` values in `.env`).

## Backups

- **Neon point-in-time restore**: Neon keeps a history window (7 days on Free, longer on paid
  plans). Console → *Branches* → **Restore** (or create a branch from a past timestamp to inspect
  it first). Do this before risky bulk actions, e.g. note the time before a large import.
- **Manual dumps**: `pg_dump "$DIRECT_URL" -Fc -f patwari-$(date +%F).dump`, restore with
  `pg_restore --clean -d "$DIRECT_URL" patwari-YYYY-MM-DD.dump`. Keep copies off-site.
- The original PDFs stay in the private bucket; extracted page text is in `PdfPageText`, so
  parsing can be re-run without OCR.

## Testing

`npm test` runs unit tests and integration tests against the database in `DATABASE_URL`
(use a local or disposable database — the exam-flow test creates and removes its own rows).

## Progress

| Phase | Status |
| --- | --- |
| 1. Repository inspection & architecture | ✅ done |
| 2. Next.js foundation & Prisma database | ✅ done |
| 3. Authentication & roles | ✅ done |
| 4. PDF upload & extraction pipeline | ✅ done (admin upload, Trigger.dev task, offline extract + import) |
| 5. Question bank & admin management | ✅ done |
| 6. Practice set generation | ✅ done |
| 7. Examination interface | ✅ done |
| 8. Evaluation & results | ✅ done |
| 9. Attempt history & analytics | ✅ done |
| 10. Testing, security & deployment | ✅ done (CI deploy for Trigger.dev, production build verified) |
