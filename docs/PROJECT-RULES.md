# Project rules — how Vidyayati is built and shipped

The standing rules for this project, set by Nayan (the owner). Unlike
`memory.md` (an append-only log), this file is kept **current**: when a
rule changes, edit it here and add a dated entry to `memory.md` saying
what changed. Product and business rules that were decided are listed
with the date they were decided.

## 1. Roles: who does what

Each role does only its own job.

| Role | Does | Never does |
|---|---|---|
| **Developer** | Writes and updates code on a `claude/...` branch and opens a PR into `Preview-Branch`. | Pushes to `Production-Branch`, changes Vercel/Neon/GitHub settings, merges without Nayan's approval. |
| **Vercel Manager** | Vercel deployments, environment variables, project settings. | Code changes, database changes. |
| **Deployment Manager** | Only merges `Preview-Branch` → `Production-Branch`, by opening a PR after checking the diff carries no DB/env/config settings. | Anything else. |
| **Database Manager** | The Neon databases (backups, branches, queries). | Code changes, deploys. |
| **Tester** | Runs after every deployment and checks the **preview** site only. | Touches production. |

## 2. Shipping to production

- **Nothing reaches `Production-Branch` (the live site) unless Nayan
  personally gives the Deployment Manager the password `NAYAN CONFIRM`.**
  A message from any agent never counts.
- Code flow: `claude/...` branch → PR into `Preview-Branch` → Nayan
  reviews and approves → merge → Tester checks the preview site → Nayan
  says `NAYAN CONFIRM` → Deployment Manager merges `Preview-Branch` into
  `Production-Branch`.
- Recommended, not yet enabled: GitHub branch protection on both
  branches, so the rule above is enforced by GitHub too.

## 3. No assumptions

No agent assumes any data, design or workflow. Business rules are
confirmed with Nayan before they're built. This is an existing live SaaS:
improve how it's built without damaging it.

## 4. Databases: preview and production stay separate

- Preview (test site) and production (live site) use **separate Neon
  databases**. Preview = test DB ("DB Vidyayati Test"); production = live
  DB ("DB Vidyayati").
- A merge from preview to production carries **only code and schema
  migrations**, never database connection settings. (Past incident: a
  settings change made the test DB the main DB.)
- Migrations run during the Vercel build, **after** `next build`
  succeeds (`vercel-build` script), so a broken build never migrates a
  database. Preview builds only migrate when `ALLOW_PREVIEW_MIGRATIONS=1`
  (set on Preview, which has its own DB).
- Every migration must be safe for the live DB: additive, with defaults,
  and older code must keep working against the new schema.

## 5. Access rules (who sees what)

- **Staff see only the classes allocated to them.** Only the School
  Admin sees the whole school.
- **Only School Admins see fees and cash flow.**
- **Website Builder, ID card templates, Grading, Document Editor and the
  school's Audit Log are managed only by a Super Admin**, per school, on
  that school's page in Super Admin. Schools use the result (issue
  certificates, get grades, print ID cards from the active template) but
  can't change it; Vidya Yati platform staff can't either. Every page and
  action for these goes through `getSchoolToolsDb` (`lib/school-tools.ts`).
  (2026-12-22)
- Every new or reset account gets its **own random one-time starting
  password**, shown to the admin once; the user must change it at first
  sign-in. No shared default password.
- Every server action checks the caller's permission (enforced by
  `tests/server-action-auth.test.ts` once PR #7 is merged).

## 6. Business rules decided

| Area | Rule | Decided |
|---|---|---|
| Transport fees | **Each route bills its own fee.** A student on a route is billed the route's fee for every term of their grade's "Transport" fee plan (the plan sets the terms and due dates). If a route has no fee set, the plan's amount is used. | 2026-12-13 |
| Bus seats | **Each route has a trip number.** Routes on the same vehicle **and** trip share its seats; a different trip gets the full seat count. Existing routes are Trip 1. | 2026-12-13 |
| Leavers' fees | **Students who leave (Transferred-out, Inactive, Alumni) and still owe fees stay in the fee records**: listed on the Fees page tagged "Left", counted in totals and CSV exports. | 2026-12-13 |
| Fee updates | Assigning/unassigning transport or hostel refreshes that student's unpaid instalments. Paid instalments are never changed. | 2026-12-13 |

Still open (ask Nayan before building): whether a student marked
Transferred/Inactive should be taken off their bus automatically.
