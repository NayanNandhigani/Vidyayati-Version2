# Memory — sequential project log

Every meaningful change to this project, in order, oldest first. This file
is append-only — new entries go at the bottom; existing entries never get
rewritten or deleted, even if something they describe later changes (a
later entry records the change instead).

---

## 2026-09-18 — Phase 1: plan, and the rebuild's foundation

**Context.** Vidyayati 2.0 is a ground-up rebuild of an existing, working
product — `NayanNandhigani/Vidyayati` — reviewed in full (`CLAUDE.md`,
`ARCHITECTURE.md`, `prisma/schema.prisma`, `design-reference/`) to produce
this rebuild's plan. That plan was written up as a Project Proposal
document (charts, architecture, open decisions) and shared for review.

**Decisions made** (recorded in the proposal document; carried into this
repo):
- Database: provider-agnostic — standard `DATABASE_URL` Postgres via
  Prisma, documented for Neon, Railway Postgres, and Supabase in
  `Deployment.md`.
- File storage: AWS S3.
- App hosting: provider-agnostic Docker image, documented for Railway,
  Render, Fly.io, and Vercel in `Deployment.md`.
- Launch scope: full rebuild (all ~20 modules) to parity with the current
  product before go-live, not an MVP slice.

**What changed from the prior version, and why:**

1. **Removed the local-only development database.** The prior version ran
   Postgres locally via `embedded-postgres` (`scripts/local-db.ts`,
   `npm run db:local`) so local dev needed no hosted database. This
   version has no local-database code path at all — `DATABASE_URL` always
   points at a real cloud Postgres instance, dev environments included.
   `embedded-postgres` was removed from `package.json`.
2. **Removed all seed/demo data.** `prisma/seed.ts` (a deterministic
   single-school demo dataset, ~1000 lines) and the `npm run db:seed`
   script are gone. This removed the project's only source of a "first
   user" on a fresh database, so a replacement was needed —
   `scripts/bootstrap-admin.ts` (`npm run bootstrap-admin`) creates the
   first Super Admin account from `BOOTSTRAP_ADMIN_USERNAME`/`_NAME`/
   `_EMAIL` environment variables, through the same one-time
   `setupTokenHash` flow every other account already used (no password is
   ever hardcoded or seeded). Documented in `Architecture.md` →
   "Bootstrapping the first account".
3. **Moved file storage from local disk to AWS S3.** `lib/storage.ts`'s
   three exported functions (`saveUploadedFile`, `readUploadedFile`,
   `deleteUploadedFile`) kept their exact signatures — every one of the
   ~16 call sites across the app (certificate assets, ID cards, person
   documents, vehicle documents, website assets, school documents) needed
   zero changes. The implementation now uses `@aws-sdk/client-s3`, with a
   lazily-constructed client so importing the module never requires AWS
   credentials at build time.
4. **Five governing docs and a `memory.md`.** This is that file. The other
   four (`Architecture.md`, `claude.md`, `database.md`, `Deployment.md`)
   were written/regenerated for this rebuild — `database.md` is generated
   directly from `prisma/schema.prisma` rather than hand-maintained, so it
   can't silently drift from the schema.
5. **Everything else carried over unchanged**: the product itself (two
   portals, ~20 modules, multi-tenancy model, permission system, design
   system), the Prisma schema (107 models / 63 enums), the auth model
   (NextAuth Credentials provider), and the Dockerfile's multi-stage build
   approach (kept, generalized to stay host-agnostic).

**Repository setup.** GitHub repository `NayanNandhigani/Vidyayati-Version2`
created; this rebuild develops on branch
`claude/vidyayati-2-saas-rebuild-peufo9`.

**Status at end of this entry:** foundation in place (schema, auth,
multi-tenancy, permissions, all ~25 screens carried over from the working
prior version; storage layer rebuilt against S3; seed data and local-DB
tooling removed; bootstrap-admin flow added; all five docs plus Dockerfile
in the repo). `npx prisma validate`, `npm run lint`, `npm run typecheck`,
and `npm run build` all verified clean before the first commit
(`805bb22`), pushed to `claude/vidyayati-2-saas-rebuild-peufo9`.

---

## 2026-09-18 — First live deployment, on Railway Postgres

Stood up a real, working environment to smoke-test the rebuild end to end,
per your choice of Railway for the database:

- **Railway project:** `dazzling-benevolence` (an existing empty project —
  the account's free-tier project limit was already at capacity, so this
  one was reused rather than creating a new one).
- **Postgres service**, `postgres:16-alpine`, with a persistent volume
  (`postgres-data`, mounted at `/var/lib/postgresql/data`) so data survives
  restarts/redeploys.
- **App service** (`vidyayati-app`), deployed straight from
  `NayanNandhigani/Vidyayati-Version2` on
  `claude/vidyayati-2-saas-rebuild-peufo9`, with a generated
  `*.up.railway.app` domain.
- `DATABASE_URL` wired via Railway's private-network reference
  (`${{Postgres.DATABASE_URL}}`) — no credentials duplicated between
  services. `AWS_S3_BUCKET`/`AWS_*` were **not** set (no AWS credentials
  provided yet) — file-upload features (photos, certificates, documents,
  ID cards) will error until they are; everything else works.
- First deploy applied all 67 migrations cleanly (`prisma migrate deploy`
  via `scripts/migrate.sh`, Railway's pre-deploy step) and the app came up
  healthy.

**Change made as a direct result of this deploy:** `scripts/migrate.sh` now
also runs `npm run bootstrap-admin` automatically (guarded — only when
`BOOTSTRAP_ADMIN_USERNAME` is set, never fails the deploy) instead of that
being a documented-but-separate manual step. Reasoning: attempting to
override the pre-deploy command per-service via the Railway API for a
one-off run proved unreliable (the running container kept using the
previous command even after the service config visibly updated) —
folding it into the committed script sidesteps that entirely and is a
strictly better default for every provider in `Deployment.md`, not just
Railway. `Architecture.md` and `Deployment.md` updated to match: bootstrap
is now automatic-when-configured, with the manual `npm run bootstrap-admin`
path kept for hosts without a pre-deploy hook.

**Known gap carried over from the prior version, not yet fixed:** the
Docker image logs `prisma:warn Prisma failed to detect the libssl/openssl
version to use... Defaulting to "openssl-1.1.x"` on every startup
(`node:20-slim` ships OpenSSL 3.x). The app started and migrations ran
regardless, so this hasn't been confirmed to break anything yet, but it's
worth a real functional test (login, a few CRUD screens) before calling it
resolved — see the next entry.

**Verified working, same day:** pushed the `migrate.sh` change
(`980a1af`), Railway auto-deployed it, and the pre-deploy step's
`bootstrap-admin` run succeeded — it created the first Super Admin
(`vidyayati-admin`) and printed a working one-time `/setup-account`
link. That write went through Prisma → Postgres with no error, which
confirms the OpenSSL warning above is cosmetic, not fatal: real queries
work. Both services (`vidyayati-app`, `Postgres`) show `online`, 1/1
replica, zero issues.

The temporary public TCP proxy opened on the Postgres service (to attempt
running the bootstrap step from outside Railway's network, before
discovering the sandbox environment blocks raw outbound TCP entirely) was
removed by you directly, after the Railway MCP tool call to remove it
timed out repeatedly on this end. AWS S3 setup is intentionally deferred
until the project is otherwise confirmed live — file uploads remain the
one known gap until then.

---

## 2026-09-18 — `/signin` infinite redirect loop in production

You reported `https://vidyayati-app-production-8892.up.railway.app/signin`
failing with `ERR_TOO_MANY_REDIRECTS` in a fresh incognito window.

**Diagnosis.** Railway's HTTP logs confirmed every `GET /signin` returned
`307` (not `308`, ruling out `next.config.js`'s only `redirects()` rule,
which is `permanent: true`). Deploy logs showed the page's own debug
`console.log` firing on every single request — the component genuinely
renders — yet the response was still a redirect back to the same URL.
Middleware's debug log never fired (its `matcher` correctly excludes
`/signin`), and a full re-read of every file in the render path
(`app/layout.tsx`, `app/signin/page.tsx`, `app/signin/LoginForm.tsx`,
`app/signin/actions.ts`) turned up no `redirect()` call that could fire on
a plain `GET`.

This turned out to be a **known, previously-unresolved issue already
documented in the source project's own git history** (fetched from
`NayanNandhigani/Vidyayati` for context — not part of this repo's
history). Commits `e95cd67`, `b18cfe6`, and `e9a9722` show the original
team hit the exact same self-redirect symptom twice before (on `/login`,
fixed by renaming to `/signin`; on `/` , fixed by forcing
`dynamic = "force-dynamic"`), then hit it a third time on `/signin`
itself and left it unresolved — mid-investigation, with temporary debug
logging still in place (which is why our copy of the code had it too) and
a `Cache-Control: no-store` `headers()` block removed "to isolate the
cause," never restored.

**Fix applied:** set `AUTH_URL` to the app's exact public HTTPS domain.
This is Auth.js's own documented recommendation for self-hosted/non-Vercel
deployments — `trustHost: true` (already set) is necessary but not always
sufficient behind a reverse proxy; without `AUTH_URL`, NextAuth can
misconstruct absolute URLs it generates internally. Restored the
`Cache-Control: no-store` `headers()` block the prior team had pulled out
as a second line of defense against any caching layer. Documented `AUTH_URL`
as a required production variable in `Architecture.md`, `Deployment.md`,
and `.env.example` (it wasn't captured anywhere before — a real gap in the
original brief this project builds on, not something introduced by
cloud-only-izing it).

Left the temporary `[page-debug]`/`[middleware-debug]` console.log
statements in place for this one deploy, specifically to confirm the fix
before removing them — the next entry should confirm success and clean
those up.

---

## 2026-09-20 — Railway redirect loop: unresolved after four fix attempts; moving to Render

Continued the `/signin` investigation. In order, all deployed and
retested against the live URL:

1. **`AUTH_URL` set to the exact public domain** — no change.
2. **Restored `next.config.js`'s `Cache-Control: no-store` `headers()`**
   (had been pulled by the original team while debugging the same issue on
   the source project) — no change.
3. **Forced the Railway service off its default Railpack builder onto the
   project's actual `Dockerfile`** (`get-service-config` had shown
   `build.builder: RAILPACK` despite `railway.json` specifying
   `DOCKERFILE` — Railway's own service config silently overrides the
   repo file). Confirmed via build logs this genuinely built through
   BuildKit from the Dockerfile this time. No change.
4. **Changed the service's region** (dashboard, `sfo` → a different
   region) — no change; a `/diag` page that had briefly worked on one
   Railway deploy started looping too on the next.

**Decisive evidence this isn't application code:** checked
`vidyayati-app-fresh`, a completely unrelated Railway service in a
different project on the same account (from the *original* Vidyayati
repo, deployed a day earlier, never touched by anything in this session)
— it shows the identical `/signin` → 307-self-redirect pattern. Two
services, two projects, two domains, both on `sfo`: this is a Railway
account/region-level issue, not a bug in this codebase. (A fifth test —
whether `next/font/google` in the root layout was implicated — was queued
but never got real traffic before the decision below was made; the
change was reverted untested, see the cleanup entry below.)

Also confirmed directly: this sandbox's network egress policy blocks
`*.up.railway.app` and `api.render.com` entirely (`403` at the proxy),
for every tool including a real headless Chromium via Playwright — so
none of this could be verified by fetching the URL directly from here;
every test relied on Railway's own logs plus you reloading the page.

**Decision (yours): move off Railway entirely.** Postgres stays
provisioned on Railway for now but the app won't be re-deployed there.
Fresh deployment target: **Render**, both the app and a new Render
Postgres (free tier — you were told and acknowledged it auto-deletes
after 30 days; revisit before then).

**Cleanup done same day:** removed the `[page-debug]` /
`[middleware-debug]` / `[layout-debug]` console.log statements, deleted
the temporary `/diag` page, and reverted the untested `next/font/google`
removal (restored Fraunces/Plus Jakarta Sans/IBM Plex Mono — the
approved design system per `claude.md`). `AUTH_URL` and the restored
`Cache-Control: no-store` header stay in the codebase either way — both
are correct, documented NextAuth/self-hosting practice regardless of
which platform ends up running this.

**Revised same day: target changed again, to Vercel + Neon.** Asked for
other Railway alternatives; recommended Vercel as the platform built by
the Next.js team (removes the whole category of "generic reverse proxy
mishandles App Router streaming" risk this project hit on Railway) —
you agreed. You also asked to close the Railway project entirely; the
`delete-service` MCP tool timed out repeatedly (same pattern as the
TCP-proxy removal on 2026-09-18) so this is left for you to do from the
Railway dashboard directly (Settings → Delete Project).

Confirmed neither Render's nor Vercel's/Neon's APIs are reachable from
this sandbox either (same `403` policy denial as Railway's own domain),
and no MCP tool exists for any of them — every step from here needs you
to act in their dashboards and relay back what happens, the same as the
final Railway browser checks.

**Prep done for Vercel:** added a `vercel-build` script to
`package.json` (`npx prisma generate && bash scripts/migrate.sh && next
build`) — Vercel runs this in place of a plain `next build` automatically
when present, so migrations and the bootstrap-admin step happen during
every build, the same role `scripts/migrate.sh` already plays as a
pre-deploy step on every other host. Verified locally as far as possible
without a real database (generate succeeds, migrate.sh correctly attempts
the connection, `next build` alone already builds clean — the full chain
already proved itself against a real Postgres on Railway). Rewrote
`Deployment.md` with Vercel as the recommended option and an honest
account of what happened on Railway instead of presenting it as
zero-setup.

**Live.** You provisioned Neon (project "Vidyayati", `production` branch,
pooled connection string, `ap-southeast-2`) and a Vercel project from the
GitHub repo, set `DATABASE_URL`/`AUTH_SECRET`/`BOOTSTRAP_ADMIN_USERNAME`/
`BOOTSTRAP_ADMIN_NAME`/`BOOTSTRAP_ADMIN_EMAIL` (AWS S3 vars left blank —
still deferred), deployed, then added `AUTH_URL` and redeployed once the
domain was known. Both builds succeeded: the first applied all 67
migrations and bootstrapped the Super Admin (`vidyayati-admin`) via
`vercel-build`, exactly as designed; the `channel_binding=require` Neon
connection-string parameter some Prisma versions choke on was not an
issue here. Live at **https://vidyayati-version2.vercel.app**. This
sandbox still can't reach `*.vercel.app` to verify directly (same egress
policy as Railway/Render), so this is taken on your build-log report,
which showed no errors.

**Open items:** AWS S3 (file uploads — photos, certificates, documents,
ID cards — will error until `AWS_S3_BUCKET`/`AWS_REGION`/
`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` are set); the one-time
`/setup-account` link for `vidyayati-admin` still needs to be visited to
set a real password. `Deployment.md` §4 Option A (Vercel) reflects the
process that was actually used, end to end.

---

## 2026-09-24 — QA fix pass begins: fee instalments (blocker 1.1)

A full QA pass was run against the live app as School Admin on a test
tenant ("Nayan international"), producing a ~50-item fix list grouped into
9 priorities (blockers, data-correctness bugs, validation, safety/UX,
missing modules, security, audit log, plus test-data cleanup and a
definition of done). Working through it in the given priority order, one
issue group per commit, starting with the first blocker.

**1.1 — Fees: no instalments were ever created, so fees couldn't be
collected.** Root cause: Academic Management → Fee Structure only ever
wrote `ClassFeeDefault.actualFee` (the display total); `FeeStructure`, the
model `recordPayment` actually reads from, was never populated by
anything in the app — every student showed Due ₹0 regardless of what was
set. `FeeStructure.amount` was also class-wide, so it would have ignored
each student's own chargedFee/scholarship even once populated.

Fix (commit `9d84b8e`): added a `FeeInstalment` model — one row per
student per term, generated from a class's `FeeStructure` plan and that
student's chargedFee (falling back to the grade's actualFee), split
proportionally across each head's terms. `FeePayment` now links to
`FeeInstalment` instead of the class-wide `FeeStructure`; a hand-written
migration backfills an instalment for any pre-existing `FeePayment` so no
payment history is lost. `FeeStructure` gained a `head` field (default
"Tuition") so Transport/Hostel fees can be added as their own head, billed
flatly to students with a matching assignment. The Fee Structure screen
now lets the admin define an instalment plan (term/amount/due date) per
grade, applied across every section in that grade, with a "Save & generate
instalments" action that reports how many instalments were created/updated
and flags students skipped because they already have payments against a
changed amount — it never overwrites a paid instalment. Admitting a
student (either admit path) and editing a student's charged fee now
generate/refresh that student's instalments immediately. Reports' Fee
Collection % and the fee/report-builder CSV exports were repointed at
`FeeInstalment`/`FeePayment` instead of the old class-wide amount. Both
`FeeStructure` and `FeeInstalment` were added to the audit log's
`AUDITED_MODELS`.

**Verification done:** `npx prisma validate`, `npx tsc --noEmit`,
`npx next lint`, and `npx next build` all pass. **Not verified against a
real database** — this sandbox's `.env` has an empty `DATABASE_URL` (no
DB reachable from here at all, cloud-only per this project's own design),
so the migration SQL was hand-written to match this project's existing
migration conventions rather than generated via `prisma migrate dev`, and
will apply the same way every other migration here does — via
`scripts/migrate.sh` on the next deploy. You should run through this
fix's "how to verify" steps (in the QA prompt, §1.1) against a real
deploy before trusting it fully.

**1.2 — Payroll: a same-month re-run overwrote the payslip but duplicated
the Accounts entry.** Root cause: both `runPayroll` and
`runStructuredPayroll` correctly upserted `PayrollRun` (unique on
staffId+month) but always `create`d a new `AccountsTransaction` — a
second run for the same month left the payslip correct but the ledger
holding both the old and new amounts, permanently disagreeing.

Fix (commit `6f0a647`): `AccountsTransaction` gained a unique
`payrollRunId`; both payroll actions now run an interactive transaction
that upserts the Accounts row keyed by the run's id, so a re-run edits
the one linked ledger row instead of adding a second. `StaffDetailTabs`
shows an inline confirmation (old amount → new amount, no
`window.confirm`) before overwriting an existing month's payslip. The
migration links each existing AUTO_PAYROLL row to its `PayrollRun` by
matching description, leaving true duplicates (like the QA test tenant's
"QA Maths Teacher" September double-pay) unlinked rather than deleting
them; `scripts/dedupe-payroll-accounts.ts` (dry-run by default, `--apply`
to delete) is the one-off cleanup for those, meant to be run once after
this migration deploys.

**1.3 — Admissions: application stage missing, enquiry data lost.**
Investigation found this codebase already had almost everything the QA
pass expected — a full application-form data model on `AdmissionEnquiry`,
an admit-approval workflow, edit/reject actions — sitting behind a
feature flag, `admissions.detailedForm`, that defaults to **off** for
every school. The QA pass hit the other, bare-bones `admitEnquiry` path.
Asked you how to resolve the two-flows situation; you chose to retire the
simple path entirely and make the detailed flow the only one.

Fix (commit `00e58f2`): removed `admissions.detailedForm` gating
everywhere and deleted `admitEnquiry`/the board's simple-flow branch.
Enquiry form gained DOB, gender, validated email, enquiry source,
follow-up date, notes, and a real class dropdown (`lib/validation.ts` —
phone/email validators, reused from this fix, alongside its pre-existing
`newPasswordSchema`). Enquiry cards are now clickable (inline
Edit/Reject-with-reason/Delete-with-confirm); Application-stage cards use
the existing full form, now always reachable. Admit now pre-selects the
matching section. The one real gap in the existing approve flow — it
created the Student but never a Guardian/Parent — is fixed:
`approveAdmissionWithFee` now creates or reuses (by phone, so a sibling's
second enquiry links the same parent login) a Parent + User account via
the same setup-link mechanism Staff use, shown inline rather than in a
URL. Board gained Admitted/Rejected columns. `AdmissionEnquiry` and
`Parent` added to `AUDITED_MODELS`.

Deferred (noted in the commit, not silently dropped): document uploads at
the application stage, splitting applicant name into first/last, and a
dedicated per-enquiry "activity" feed (audit rows are captured, just not
yet surfaced inline).

**Process note:** while writing this fix, `lib/validation.ts` was
overwritten with `Write` without reading it first, destroying its
existing `newPasswordSchema` export. Caught immediately by `tsc` and
restored in the same commit — no functional change to that export, but
worth remembering: always Read before Write, even for a file that looks
like it should be new.

**1.4 — Students/Employees couldn't be edited after saving** (commit
`4c2694b`). Added: student profile edit (name/DOB/gender/address/blood
group/medical notes/roll number), status change (StudentStatus gained
TRANSFERRED/INACTIVE), transfer section, soft delete; guardian add/unlink
(`lib/guardian.ts`, factored out of 1.3's admissions-only version so both
reuse the same find-by-phone-or-create-login logic); bulk promote-to-
next-grade with hold-back selection (Academic Management → new "Promote
Students" tab) — pending fees carry forward automatically since
FeeInstalment is keyed by student, not class. Employees: core-field edit
(name/phone/designation/department/staffCategory/dateJoined — the
existing detailed-profile feature flag never covered these), Deactivate/
Reactivate (User.status, already enforced at login), Reset password/
Regenerate setup link (`lib/account-reset.ts`, shared with Super Admin's
existing school-admin-reset instead of duplicated), soft delete
(StaffProfile.deletedAt). Also fixed the admission-number duplicate error
to name the actual clashing student/class, and Employees' "teaching
staff" count to use staffCategory instead of a designation-string guess.

**Priority 2 — data correctness bugs**, worked in the same
investigate → fix → verify → commit rhythm, one commit per numbered item
(2.1 `e7afa00`; 2.2+2.3 combined `39a9a0d`; 2.4-2.8 combined `c8343c0`,
after this session survived a mid-work disconnect and directory-access
drop — recovered cleanly since everything through 2.3 was already
committed):

- **2.1 Timetable** — added the teacher-clash check the room-aware path
  already had to the plain (default) path too, with an explicit override;
  fixed the stale-grid bug (`key={classId}` — the grid's local state was
  only ever seeded once, so switching classes kept the old schedule until
  a reload).
- **2.2 Homework** — blocked past due dates on create (not edit); the
  real fix was a shared `classifyHomework()` (`lib/homework.ts`) so the
  board's columns and the page's tiles can't disagree the way they used
  to (no "Overdue" bucket existed at all); scoring now moves Pending →
  Submitted and validates against a new configurable `maxMarks` (was
  hardcoded to 10); added Edit/Delete, A–Z submission sort.
- **2.3 Exams** — blocked end-before-start; the real bug was three
  independent copies of "a student with no Mark row silently scores 0"
  (persisted `StudentResult`, the Report Card panel's inline calc, the PDF
  route's inline calc) — rewrote `calculateExamResults` as the one source
  of truth, all three now read it. Added Absent (`Mark.isAbsent`, marks
  nullable), per-subject pass marks + `StudentResult.resultStatus`
  (replacing the PDF's hardcoded "33% of total" pass/fail line, which
  ignored per-subject failure entirely), Delete exam.
- **2.4 Admission numbers** — one shared `lib/admission-number.ts`
  (highest existing numeric suffix, any prefix, + 1) replacing two
  independent schemes that both ignored the configured prefix.
- **2.5 Accounts** — Income/Expense now show separate category lists;
  added Edit/Delete for manual rows only. Currency-as-tenant-setting
  explicitly deferred (touches every ₹ in the app).
- **2.6 Transport** — the "raw server error"/"list doesn't refresh" bugs
  didn't reproduce against current code (already handled correctly) —
  verified rather than blindly "fixed" a non-bug. Compliance-date badges
  already existed per-vehicle too; added the missing fleet-wide Dashboard
  surface, a Cancel button, and an expired-date warning on save.
- **2.7 Dashboard** — "Net, last {period}" → "Net, this {period}" (label
  bug only, the figure was always the current period).
- **2.8 Attendance** — the real bug was data loss (no warning on
  navigating away mid-save), fixed with a `beforeunload` guard; half-day
  weighting is now `School.halfDayAttendanceWeight` (default 0.5) via one
  shared `lib/attendance.ts` helper, replacing ~6 independent copies of
  the same "half-day = 0" formula across student/staff profiles, the
  parent view, and Reports; added staff attendance marking (admin-only —
  there was no write path at all before, which is why Reports → Staff
  Attendance was always empty). True batch-upsert deferred — the audited-
  model system needs per-row upserts for its before/after diffing.

**Priority 3 — input validation sweep** (commit `dad9c85`): applied the
validation table across the forms it names, via lib/validation.ts's
shared validators (phone, email, and a new validateDob covering "in the
past" + a sensible age range). Class grade/section, fee amounts, event
cost, student/staff DOB, and phone numbers across staff/vehicle/emergency-
contact forms all gained real checks. Investigated "Add Student/Add Class
wipe fields on error" — both use the standard useActionState +
uncontrolled-input pattern, which doesn't clear values on a failed
submit; didn't reproduce.

**Priority 4 — safety, UX, performance** (commit `6b83d0b`): Class/Library-
book delete gained inline confirmation (the server already blocked both
correctly — Class via existing dependency counts, Library via existing
active-loan count — the gap was purely the missing confirm step). Library
book delete became a soft delete (was cascading LibraryCirculation,
wiping returned-copy history, not just blocking active loans). Added
Events edit/delete and Announcements edit-while-pending/withdraw-after-
publish (Announcement.withdrawnAt). Events' checklist had the exact same
stale-local-state bug as Timetable (2.1) — fixed the same way. Added
app/error.tsx, the first (and only) error boundary anywhere in this app —
the direct cause of every "raw server error" complaint across this whole
QA pass. Communication input sizing, Hostel colors/room-size labeling,
and the Certificates stray template didn't clearly reproduce or are
literal test data, not code — left alone. Performance profiling deferred
(needs a live database this sandbox has no access to).

**Priority 5 — missing modules** (commit `235664c`, bundled with
Priority 6): Teaching module hidden from the sidebar (was a bare
placeholder, no real functionality — QA's prompt explicitly offered
hiding as the alternative to building a first version). Everything else
in this section — staff leave (already fully built, just feature-flagged
off), guardians (already substantially fixed as a side effect of 1.3/
1.4), Communication SMS/WhatsApp (explicitly on hold per claude.md),
Library staff borrowers, Events multi-day, Settings General, Academic
year relocation — noted rather than built; genuine net-new scope this
pass didn't have room for.

**Priority 6 — security** (commit `235664c`): the setup-token-in-URL bug
existed in 5 places (both staff-creation flows, Super Admin's school and
platform-staff creation) — all fixed via lib/setup-token-flash.ts, a
short-lived httpOnly cookie read once by the destination page instead of
a `?setupToken=` query param landing in browser history/server logs.
Removed the literally-false "Default password: 12345" text from both Add
Staff forms (every account is setup-token-based; nothing has ever used
that password). Reset flows already force mustChangePassword=true, tenant
isolation is already centrally enforced, and server-side permission
checks were already present everywhere spot-checked — automated tests for
this weren't added since there's no test runner in this project at all,
and picking one is a bigger decision than this pass should make alone.

**Priority 7 — audit log** (commit `28f13e8`): rows showed a raw id and
nothing else — before→after diffing already existed (verified, not new).
New lib/audit-labels.ts resolves a batch of rows (one query per entity
type) into a human label + link for Student/Exam/FeePayment/PayrollRun/
AccountsTransaction/AdmissionEnquiry/Parent/StaffProfile, matching the
QA prompt's own example format exactly; a DELETEd row falls back to its
already-stored snapshot instead of a live lookup. Added the missing
audited modules named in the prompt (Class, Subject, Library, Events,
Announcements, Transport) — cheap, since AUDITED_MODELS is a plain list
the existing extension already handles generically. School settings
changes are flagged as NOT newly audited: School has no schoolId column,
so the tenant-scoping extension bails before its audit logic runs for it
at all — fixing that means touching the single most sensitive piece of
this codebase, which this pass deliberately left alone rather than risk
under time pressure.

Remaining: Priority 8 (test data cleanup — needs the live tenant, not
code) and Priority 9 (definition of done / changelog).

## 2026-09-30 — QA follow-ups on hold

On hold at the user's request (remind them when they ask what's pending):
every item marked Deferred / Not built / Partly fixed in QA-CHANGELOG.md —
currency setting, auditing School settings, performance work, timetable
period timings and teacher-dropdown ordering, per-subject exam times and
maker-checker, drivers linked to employees, class archiving, certificate
thumbnails, library staff borrowers, multi-day events, Settings → General,
moving academic years, an "On leave" dashboard tile, SMS/WhatsApp. Also
after deploy: `npm run dedupe-payroll-accounts [--apply]` and test-data
cleanup. The teacher timetable view was done on 2026-09-29 (`bcad8db`).

## 2026-09-30 — Fees (1.1) verified against a real database

User clarified that "priority 1" meant fees. A homepage AI chatbot had
been built by mistake (commit `4a96eee`); it was removed at the user's
request with a revert commit. If a chatbot is wanted later, that commit
is a working starting point (product Q&A only, Anthropic API, hidden
until ANTHROPIC_API_KEY is set).

This sandbox has PostgreSQL 16 installed, so fees were finally tested
against a real database: `initdb` into a postgres-owned dir, start on
port 5433, `prisma migrate deploy`. All migrations apply and
`prisma migrate diff` shows no drift. The fee migration's backfill was
tested on a pre-fee database with old-style payments (all kept). The fee
migration would fail on duplicate (class, year, term) FeeStructure rows,
but the old app never created FeeStructure rows at all, so live data
can't have them; the migration file was left untouched.

Five bugs found and fixed (see QA-CHANGELOG.md, Follow-ups): section
transfer double-billing, stale removed/renamed terms, actual-fee change
not flowing to instalments, rounding loss, and payments bigger than one
term being refused. Logic now lives in lib/fee-instalments.ts
(`applyFeePlan`, `regenerateInstalmentsForGrade`, `allocatePayment`,
`splitProportionally`). The 22-scenario test script was not committed:
it TRUNCATEs tables, so it must never run against a real DATABASE_URL.

## 2026-10-01 — QA pass BUG-01..28 (branch main-branch-15kxi1)

Five commits: P0 `1de9891`, P1 validation `d1febc5`, P1 results
`57b9d04`, P2 `bd318de`, P3 `9fcf790`, plus the cleanup script
`8a6e438`. Not merged to Main-branch yet; the user decides.

Live crashes (BUG-01/02) were old production code running against a
newer database schema. Production must deploy the current code;
`scripts/migrate.sh` now skips migrations on Vercel previews.

After deploying: `npm run recompute-exam-results`,
`npm run dedupe-payroll-accounts -- --apply`, then
`npm run qa-cleanup` (dry run) and `npm run qa-cleanup -- --apply`.
New migrations (20261001000000..050000) only add columns or tidy data.

Speed (BUG-28): live slowness is mostly distance and cold starts.
There is no vercel.json, so functions run in Vercel's default region
(US East). Put them in the same region as the Neon database, and use
Neon's pooled connection string. Prisma `relationJoins` is on (preview
feature); if a query ever misbehaves, that is the first thing to suspect.

Dates: always use `formatIST` (lib/ist.ts) for display, never
`toLocaleDateString` in client components (Node and Chromium format
"en-IN" differently, which caused React hydration error #418).

Deferred: phone layouts for Dashboard, Employees, Homework, Timetable,
Fees, Transport, Hostel, Library, Inventory and Certificates (they
scroll sideways at 390px; Accounts and Settings were fixed). Also the
earlier on-hold list above.

## 2026-10-09 — Branches, preview database, preview ribbon

- Git branches: `Production-Branch` (live site, Vercel production) and
  `Preview-Branch` (test site). Work goes to `Preview-Branch`; nothing is
  pushed to `Production-Branch` unless the user explicitly says so.
- Preview deployments must use their own Neon branch (`preview`, a copy of
  `production`) via a Preview-only `DATABASE_URL` plus
  `ALLOW_PREVIEW_MIGRATIONS=1`. Never point Preview at the production
  database with that flag on.
- "PREVIEW SITE" ribbon (user requirement: always on the preview site,
  never on the live site): shown by app/layout.tsx only when
  `VERCEL_ENV === "preview"` (lib/deploy-env.ts). Production deployments
  have `VERCEL_ENV=production`, so the ribbon can't appear on the live
  site even when this code is merged into `Production-Branch`. Do not
  change it to depend on the branch name or a hard-coded flag.

## 2026-11-28 — Sign-in lands on the right portal for the new account

Bug: signing in as a school account while a Super Admin session was still
open landed back on the Super Admin portal. `loginAction` picked the
destination from `auth()`, which inside the same request still reads the
browser's old session cookie. It now looks up the role of the account that
just signed in (`lib/home-for-role.ts`, same SUPER_ADMIN / PLATFORM_STAFF
split as middleware.ts) and returns it to `LoginForm`, which does a full
page load so the portal renders with the new session cookie only.

## 2026-12-13 — Project rules doc; ops fixes; transport fees, trips, leavers (PR #6)

New `docs/PROJECT-RULES.md`: the current roles, shipping, database,
access and business rules in one place. Keep it current; log changes here.

Ops fixes (V1 ops review):
- CI runs `npm test`.
- `vercel-build` is now `prisma generate && next build && migrate.sh`:
  migrations only run once the build has succeeded.
- Super Admin module toggles use one shared list (`lib/school-modules.ts`).
  Hostel was shown but rejected as "Unknown module"; Inventory was missing.
- Transport: rename/delete routes, edit/delete stops (refused while
  students are assigned or a route has attendance history).
- Transport/hostel assign and unassign refresh the student's unpaid
  instalments (`refreshInstalmentsForStudent` in lib/fee-instalments.ts).

Nayan's decisions, built in the same PR:
- Route fee is billed per term of the grade's Transport plan (falls back
  to the plan amount when a route has no fee). Changing a route fee
  refreshes its riders' unpaid instalments.
- `transport_routes.trip_number` (migration
  `20261213010000_transport_route_trip`, additive, default 1). Seats are
  shared by routes on the same vehicle and trip (`lib/transport.ts`).
- Leavers with unpaid fees stay on the Fees page, tagged "Left".

Security fixes are in a separate PR (#7: server-action permission checks,
random one-time passwords, sign-in lockout after 5 failures, sessions
re-checked for blocked schools/deactivated users, security headers,
package updates; migration `20261213000000_login_lockout`). Its migration
is ordered before this PR's, so they can merge in either order.

## 2026-12-14 — "Record payment" crashed on a wiped database

Bug: Super Admin > Schools > (school) > Billing & payments > Record payment
showed "Something went wrong". Vercel logs: Prisma P2003, foreign key
`ledger_entries_ledger_account_id_fkey`. `recordSubscriptionPayment` books
every payment into the platform ledger against the hard-coded ledger
account id `la-subscription-revenue`, a row that only ever came from old
seed data. After both databases were wiped on 2026-12-13 that row was
gone, so every payment failed (and the whole transaction rolled back, so
nothing was half-saved).

Fix (app/super-admin/subscriptions/actions.ts): the action now finds the
account by its fixed id, then by the name "Subscription Revenue", and
creates it (type INCOME) if neither exists. No migration or data change is
needed. Rule: never point code at a fixed database row id unless the code
also creates that row; the app must work on an empty database.

## 2026-12-14 — School Billing tab lists payments

Super Admin > Schools > (school) > Billing & payments now shows a
"Payments" list under "Invoices" (newest first: invoice period, reference,
amount, method, date). Clicking a payment selects its invoice in the
Record a payment panel. Requested by Nayan.

---

## 2026-12-14 — Super Admin "Onboard a school" form redesigned (Nayan's spec)

**What Nayan asked for.** Replace the onboarding form's fields with four
sections, removing the fields the form had before:

1. **School information** — School name (required), School code
   (auto-generated, unchanged: initials + 4 random digits, see
   `generateSchoolCode`), School type (Government / Private /
   International), Education board (CBSE / ICSE / State / Other; "State"
   is stored as `State Board` so it matches School settings), Year
   established (year picker), School email, Board affiliation number
   (digits only).
2. **Registered address** — Country, State (plain text), City,
   Address line 1 and PIN code (6 digits) required; Area optional.
3. **School management details** — Principal name and email required;
   School Admin name and email.
4. **Academic information** — Academic year (dropdown: running year and
   next), start date (required), classes offered (multi-select: Nursery,
   LKG, UKG, 1–12) and sections per class (a number per ticked class,
   sections named A, B, C…).

**Removed from the onboarding form** (still editable on the school's
page): Registration number, Mandal, District, Contact person.

**Open choice, made by default (Nayan can change it):** a school still
needs a School Admin login to be usable, so School Admin name is required
and an Admin username field stays; the admin email is saved on that login
(`users.email`).

**What onboarding now creates**, in one transaction: the school, its
School Admin login, its first academic year (set as current; ends the day
before the same date next year), and one class per ticked class and
section. Nothing uses fixed row ids, so it works on an empty database.

**Schema.** Additive, nullable columns on `schools`: `school_type`,
`year_established`, `area`, `principal_name`, `principal_email`
(migration `20261214000000_school_onboarding_fields`). Parsing and
validation: `lib/school-onboarding.ts`, tests in
`tests/school-onboarding.test.ts`. The onboarding action also now checks
the caller has Schools EDIT access (it had no check of its own before).

## 2026-12-14 — Downloadable subscription invoice PDF

Nayan chose one PDF per invoice that also shows payments (not a separate
receipt per payment). Route: `GET /api/subscriptions/invoices/[id]/pdf`
(Super Admin, or platform staff with VIEW on Subscriptions & Billing).
Layout in lib/subscription-invoice-pdf.tsx: seller block, billed-to school
(address/email/phone from the school record), invoice no., dates, line
item, total / paid / balance, payments table. Status reads UNPAID, PARTLY
PAID, or PAID (title becomes "INVOICE / RECEIPT"). Amounts print as "Rs."
because the PDF font has no rupee glyph. Invoice no. =
`INV-<school code>-<last 6 of id>` (lib/subscription-invoice-number.ts; no
sequence column exists). Seller details live in
lib/platform-billing-details.ts: only the name "Vidya Yati" is set; address,
email, phone, GSTIN wait for Nayan. Download links: after "Create invoice",
and in the Record a payment panel (Subscriptions page and school Billing tab).

---

## 2026-12-14 — Onboarding end date; Access tab layout (Nayan)

- **Onboarding, Academic information:** added "Academic year end date"
  (date, optional). Blank keeps the old default (the day before the same
  date next year); a given date must be after the start date and within
  2 years of it.
- **School page, Access management tab:** the School Admin login card
  now shows the password under the username (`LoginCredentials` gained a
  `stacked` option; other screens unchanged), and the Limits card (seat
  caps, branch group) sits beside it at the top instead of at the bottom
  of the tab. Layout only; no data or permission changes.
- Follow-up (same day, Nayan): Academic year end date is **required**;
  no default end date any more.

## 2026-12-14 — PDF downloads failed on Vercel (missing pdfkit fonts)

Invoice PDF download errored on the test site: "Cannot find module
.../pdfkit/js/standard-fonts/Helvetica.cjs". pdfkit loads its built-in fonts
via a package "imports" alias that Vercel's file tracing doesn't follow, so
the font files were left out of the function. Fix: next.config.js
`outputFileTracingIncludes` adds `node_modules/pdfkit/js/standard-fonts`
to every `/api/**` route (also covers certificate, hall-ticket and
report-card PDFs, which had the same gap). Also added a **Print** link
(`?view=1` opens the PDF inline in a new tab) next to Download, after
Create invoice and in the Record a payment panel (Nayan wanted a printable
receipt).

## 2026-12-21 — School staff application form = Vidya Yati staff form

Nayan: the school's **Add staff** form and the staff profile page must be the
same as the Vidya Yati (platform) staff form, for every school (no feature
switch), with all sections on **one form** using the full screen width.

- Add staff, Edit profile (`/app/employees/[id]/edit`) and the staff
  member's own **My profile** (`/app/my-profile`) all use
  `app/app/employees/StaffApplicationForm.tsx`: sections 1-7 match the
  platform form (personal, address, identification, employment, payroll,
  emergency contact, documents), plus **Staff type** and **Login username**
  in Employment, plus section 8 **Other details** (the fields the old
  school form had: blood group, qualifications, PF, ESI, reporting manager
  and so on), kept so nothing was removed.
- Validation is shared with the platform form (`lib/platform-staff-profile.ts`
  via `lib/school-staff-profile.ts`). Aadhaar keeps only the last 4 digits in
  `id_proof_number`; the old `aadhaar_number` column is left as it was.
- PAN, ID, bank, salary, the private section 8 fields and the ten documents
  are seen only by the School Admin and the staff member. Documents are in
  `staff_profile_documents`, served by `/api/staff-profile-documents/[id]`.
- Review: profile status Draft → Submitted → Verified / Changes requested;
  the School Admin verifies from the staff page.
- Migration `20261221010000_school_staff_application_profile` is additive
  only. The `employees.detailedProfile` feature flag is no longer used.

## 2026-12-21 — Sectioned student admission form and profile

Nayan specified the student details section by section and approved a
mockup first. Add student, Edit profile, the Admissions application form
and its printable copies now show seven sections (Student details,
Background, Parent details with Father/Guardian 1 and Mother/Guardian 2,
Residential address, Health/emergency, Education details, Identification
marks), then "Other details" for the older fields Nayan kept (admission
number/date, APAAR ID, category, RTE quota, previous school, annual
income, guardian name, primary mobile/email, correspondence address). One
field list drives all of them: `lib/student-profile.ts`.

Nayan's decisions: every field is optional, except first name, last name
and class on Add student (the app needs them). Age is worked out from date
of birth and shown only on the profile. Aadhaar numbers (student and both
parents) are stored and shown in full. Moving an enquiry to Applications
first shows its details in a read-only confirm popup. Approving an
admission now copies everything on the application onto the new Student.
Migration `20261221100000_student_admission_sections` only adds nullable
columns to `students` and `admission_enquiries`.

## 2026-12-22 — Holidays and weekly offs linked to attendance

Nayan's spec, built after approving a mockup. The School Admin manages
holidays in **Attendance → Holidays** (list, monthly calendar, Add Holiday
popup) and weekly offs in **Settings → Academic Calendar**.

- One `holidays` row per holiday, separate from attendance. No per-student
  rows are ever written. `lib/holidays.ts` decides if a date is closed and
  for whom; the save actions, percentages, reports, dashboards and
  profiles all use it.
- On a closed date the page shows the holiday, Mark All Present and Save
  Attendance are disabled, and the server refuses the save too. A
  students-only or one-class holiday closes only those people.
- Attendance % = present ÷ working days marked × 100, two decimals
  (21 of 23 = 91.30%). Holidays and weekly offs are left out.
- Half days and school events are working days; attendance stays open.
- A Special Working Day overrides a weekly off or holiday for its dates.
  "Reopen attendance for this date" adds one.
- Announced late, or weekly offs changed: the admin first reviews the
  attendance already saved. Records are kept but not counted.
- Holidays are cancelled and can be restored, never deleted.
- A school that has not saved its weekly holidays has every Sunday off.
- Campus: "All campuses" only until campuses exist (`campus_id` is ready).
- Reports → Attendance Summary is now a monthly class register (HL
  holiday, WO weekly off); the old list is under "Daily log".
- Migration `20261222000000_holidays` is additive only.

## 2026-12-22 — School fees: four billing gaps fixed

Nayan's decisions are in `docs/PROJECT-RULES.md` section 6. How it works:

- `lib/fee-dues.ts` (pure) turns a student's instalments and added fees
  into one list of dues. The Fees page, student
  profile, parent view, Reports and the payment action all use it, so
  they can't disagree. Don't total fees any other way.
- `lib/fee-sync.ts` stores each term's discount share. Call
  `syncStudentDiscounts` after any change to a discount, payment or
  instalment.
- Bus fees are set up only in Transport (Nayan, 2026-12-22): a yearly fee
  on each stop (`transport_stops.fee_amount`), split equally over one list
  of terms for the whole school (Transport → Bus fees). The terms are
  stored as `fee_structures` rows with head Transport on every class; a
  class added later gets a copy when its first student is billed.
  `transport_routes.fee_amount` is no longer read. Migration
  `20261222140000_transport_stop_fee` copies each route's fee to its stops.
- Fee Structure (Tuition) and Transport → Bus fees show the rupee price of
  every instalment, using the same split functions as billing.
- There are no automatic late fines (Nayan, 2026-12-22). The daily late
  fine and its settings are gone; a fine is added by hand as a fee.
  `schools.fee_late_fine_per_day` and `fee_late_fine_grace_days` remain
  in the database but nothing reads them.
- `lib/fee-discounts.ts` spreads a discount. A term already cleared keeps
  the discount it was cleared with; removing the discount makes the
  difference owed again.
- `fee_payments` rows are for a term or an added fee
  (`fee_adjustment_id`), so `fee_instalment_id` can now be null.
- A Tuition or Transport discount belongs to one academic year and does
  not carry into the next.
- Instalments from any other old plan head are left exactly as they are.
- Migration `20261222120000_fee_dues_payments_discounts` adds columns;
  `20261222130000_no_automatic_late_fines` drops the four late fine
  columns it added, which were never used. This is an exception to the
  additive-only rule: no released code or live data ever had those
  columns, and production gets both migrations together.

## 2026-12-22 — Staff access moves to the Super Admin (access presets)

Nayan's rule: **only a Super Admin manages what school staff can open.**
The School Admin's "Access & Permissions" tab is removed.

- **Super Admin → Access presets**: named presets (None / View / Edit per
  module), one list for all schools. A preset someone holds can't be deleted.
- **Schools → a school → Access management → Staff access**: tick one or
  more presets per employee and pick the classes. Platform staff can't see
  or save either screen.
- Students, Attendance, Exams, Homework and Timetable are always limited to
  the picked classes. Where presets overlap the higher level wins.
- `lib/access-presets.ts` works access out from the grants on every request,
  so editing a preset applies at once to everyone who holds it.
- `staff_permissions` is kept but **no longer read**: staff have no access
  until a Super Admin grants a preset.
- Making someone a class teacher or co-teacher no longer gives them
  attendance access by itself.
- Student, exam and homework pages now open for staff with class-only
  access (they used to demand school-wide access). Exams ignores a
  `?classId=` the person can't view. A student's fees show only to School
  Admins and staff with Fees access.
- Classes belong to an academic year, so class access is granted again when
  the new year's classes are created.
- Migration `20261222120000_access_presets` is additive (three new tables).

## 2026-12-22 — School staff form: old school-only fields removed
- Nayan: "remove the old school fields if are not used". Section 8 "Other details" is gone from the Add staff / Edit / My profile form and the staff profile view.
- Kept only Shift start (attendance uses it to mark late check-ins); it moved into Employment, set by the School Admin.
- Removed from the form: blood group, marital status, nationality, alternate mobile, reporting manager, work location, driving licence, qualifications, specialization, teaching certification, years of experience, previous employer/designation, pay grade, bank name, PF, ESI. None was read anywhere else in the app.
- Database columns were NOT dropped (additive-only rule); old saved values stay untouched and are no longer shown or edited.

## 2026-12-22 — Simpler menu and a home page for each kind of user

Nayan approved the menu mockup ("go with this menu").

- `components/sidebar-config.ts` holds one menu per role. `menuFor()`
  filters it by the school's switched-off modules and a staff member's
  granted accesses. An item can hold several pages, shown as tabs above the
  page: Fees (Student fees, Fee Structure), Students (Students,
  Certificates), Notices and Events, School Setup (Academic Management,
  Settings). Parents get the rarely used pages under More (`/app/more`).
- No page was removed and no address changed. Fee Structure moved from
  Academic Management to Fees. Pages took the menu's names: Staff
  (Employees), Income and Expenses (Accounts), Notices (Communication).
- The activity log keeps the old module names (`moduleLabelForPath`), so
  Super Admin usage reports stay continuous.
- Home (`/app/dashboard`) is `AdminHome`, `StaffHome` or `ParentHome`.
  Staff home is built from the person's accesses. Reminders, notes and the
  school-wide charts stay on the admin's home only, below the daily list.
- No database changes. Builds on PR 22 (fees) and PR 23 (staff access).

## 2026-12-22 — Library: automatic overdue-book fine removed
- Nayan: no automatic fines anywhere; a school adds a fine by hand with Fees → Add fee.
- Returning a book never charges anything now. Overdue books are still marked overdue.
- Unused but kept: `schools.library_fine_rate_per_day`, `library_fine_grace_days`, and `library_circulation.fine_amount` with any past fines. "Library fine" entries already in Accounts stay. The feature key `library.barcodesAndFines` keeps its name because schools' settings are stored under it; it now covers barcodes only.

## 2026-12-22 — School tools moved to Super Admin (Nayan)

Website Builder, ID card templates, Grading, Document Editor and the
school's Audit Log left the school portal's Settings. A Super Admin manages
them per school, as tabs on **Super Admin → Schools → [school]**.

- `lib/school-tools.ts` is the one guard: Super Admin only, then a client
  scoped to that school. School Admins and platform staff are refused on
  the server, not just hidden from the menu.
- `/site/[code]` opens as the editor for a Super Admin; everyone else,
  School Admins included, sees the published site.
- ID cards: the only Print button used to be inside the template editor.
  Nayan chose "School prints, Super Admin designs", so School Admins get
  **Print ID card** on student and staff profiles (`/id-card`), using the
  template the Super Admin set active. The editor and the print page share
  `components/IdCardFace.tsx`.
- The four standard certificates are also created when the Document Editor
  tab is first opened (`ensureStandardCertificateTemplates`).
- No database changes; each school's existing templates, scales, website
  and log are the same rows as before.
