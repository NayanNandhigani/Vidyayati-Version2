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
- **Only a Super Admin manages staff access** (2026-12-22). They define
  access presets and grant one or more to each school's staff, with the
  classes each person may open. School Admins and platform staff can't.
- **Only School Admins see fees and cash flow**, plus staff who were given
  Fees or Accounts access.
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
| Transport fees | **The bus fee is charged by stop, not by route, for the whole year.** It is set up only in the Transport section: a fee on each stop, and one list of bus fee terms for the whole school (Transport → Bus fees). The yearly fee is split equally over those terms. A stop with no fee bills nothing. | 2026-12-22 (replaces "each route bills its own fee", 2026-12-13) |
| Class fees | **Fee Structure in Academic Management has only Tuition.** The class fee is the yearly Tuition fee. | 2026-12-22 |
| Any other fee | **Added to the student by name and amount** (Fees → Add fee), for one student, several or a whole class. There are no preset heads such as Exam, Admission or Hostel. | 2026-12-22 |
| Payments | **Staff choose what each payment is for**: terms and added fees, in full or in part. | 2026-12-22 |
| Fines | **There are no automatic fines or late fees**, including for overdue library books. A school that wants to fine a student adds it by hand as a fee. | 2026-12-22 |
| Discounts | **The user picks which fee a discount reduces** (Tuition, Transport or an added fee). It is spread over that fee's unpaid terms and counts toward clearing them. | 2026-12-22 |
| Bus seats | **Each route has a trip number.** Routes on the same vehicle **and** trip share its seats; a different trip gets the full seat count. Existing routes are Trip 1. | 2026-12-13 |
| Leavers' fees | **Students who leave (Transferred-out, Inactive, Alumni) and still owe fees stay in the fee records**: listed on the Fees page tagged "Left", counted in totals and CSV exports. | 2026-12-13 |
| Fee updates | Assigning/unassigning transport, or changing a stop's fee, refreshes that student's unpaid instalments. Paid instalments are never changed. | 2026-12-13 |

| Menu | **Each kind of user has their own short menu** (`components/sidebar-config.ts`): School Admin, staff, parents. Daily work first, setup last. Staff see only the modules the Super Admin granted. New pages go inside an existing item where possible. | 2026-12-22 |
| Home pages | **Whole-school figures, fees collected and cash flow show on the School Admin's home only.** Staff home shows their own classes or fee collection, and the fee collection there never shows a student's name. | 2026-12-22 |

Still open (ask Nayan before building): whether a student marked
Transferred/Inactive should be taken off their bus automatically.
