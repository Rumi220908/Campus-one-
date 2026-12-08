# CampusOne

**The operations nervous system of a campus.**
Scan a QR code on a broken asset, report it in seconds with no login, watch it get triaged, fixed and independently verified, and earn small rewards for reports that actually led to a fix. Every ticket also feeds live analytics that show where the campus is quietly failing.

- **Vertical:** Campus
- **Live app:** `<add your deployed link here>`
- **Repository:** `<add your public GitHub link here>`
- **Offline demo:** a Windows `CampusOne.exe` build is available (see [Running it](#9-running-it))

![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)

---

## Table of contents

1. [The problem](#1-the-problem)
2. [The solution in one picture](#2-the-solution-in-one-picture)
3. [How it works, step by step](#3-how-it-works-step-by-step)
4. [CampusCredits: the reward system](#4-campuscredits-the-reward-system)
5. [The modules](#5-the-modules)
6. [Architecture and tech stack](#6-architecture-and-tech-stack)
7. [Security and abuse prevention](#7-security-and-abuse-prevention)
8. [Demo accounts and a 60-second tour](#8-demo-accounts-and-a-60-second-tour)
9. [Running it](#9-running-it)
10. [Testing](#10-testing)
11. [Project structure](#11-project-structure)
12. [Assumptions and known limitations](#12-assumptions-and-known-limitations)

---

## 1. The problem

Campus facilities fail in three disconnected places:

1. **Reporting is painful.** Students walk past a leaking water cooler or a broken lift because reporting needs a login, an asset serial number and a long form.
2. **Problems are invisible.** Paper registers and scattered emails hide repeat failures, overdue inspections and neglected buildings until something breaks badly.
3. **Nobody closes the loop.** Students never learn whether a ticket was fixed, and facilities teams have no trusted signal that a repair really worked, nor any reason for students to report early.

## 2. The solution in one picture

```mermaid
flowchart LR
    A[Scan QR on asset<br/>no login] --> B[Quick report<br/>photo + 1 line]
    B --> C{Duplicate?}
    C -- yes --> D[Confirm existing ticket<br/>priority goes up]
    C -- no --> E[AI + rule triage<br/>category, severity, department]
    E --> F[Technician repairs<br/>pending verification]
    F --> G{Independent<br/>verification}
    G -- approved --> H[Ticket closed<br/>+10 CampusCredits]
    G -- reopened --> F
    H --> I[Redeem drink voucher<br/>at vending machine]
    H --> J[CampusBlindspot analytics<br/>hotspots, recurrence, KPIs]
    D --> J
```

## 3. How it works, step by step

### Step 1: Scan (no login needed)
Every asset has a printable QR "passport". Scanning it opens `/scan/<token>` on any phone. The page shows the asset's current status, its maintenance history, whether it is accessibility-critical, and a warning if it is statistically likely to fail again soon. Viewing needs no account, so there is almost no friction.

### Step 2: Report in under 10 seconds
The student adds a photo and a one-line description. Drafts are kept on the device so a weak connection does not lose the report. Submitting requires signing in, because rewards and spam limits need an identity.

### Step 3: Duplicate detection
Before a new ticket is created, the app compares the report against open tickets on the same asset or room from the last 14 days, using category, location and text similarity. A strong match is shown to the student, who can **confirm the existing ticket** instead. That raises its priority without creating duplicate work for staff.

### Step 4: Triage (AI with a safe fallback)
- **Primary:** a Gemini multimodal call classifies the report (category, severity, responsible department) from the photo and text. It uses a strict JSON schema and a 3.5-second timeout.
- **Fallback:** if there is no API key, the call fails, or it times out, a deterministic keyword and asset-based router makes the decision. The app works fully with no AI configured.

### Step 5: Repair
Staff see their assigned tickets, log what they did, and move the ticket to `pending_verification`.

### Step 6: Independent verification
A repair only counts once someone other than the technician confirms it. Allowed verifiers are:
- the **original reporter**, after a staff repair, or
- an **independent manager or administrator**.

Technicians can never verify their own work. Managers and administrators can also reopen a ticket or mark it as spam.

### Step 7: Reward and learn
A verified ticket mints CampusCredits for the reporter and updates the analytics (section 5).

## 4. CampusCredits: the reward system

Students are rewarded for reports that **led to a verified fix**, not for submitting reports.

| Rule | Value |
|---|---|
| Points per verified report | 10 (admin-configurable) |
| Drink price | 50 to 60 points (about 5 to 6 verified reports) |
| Daily report limit | 2 per student per campus day |
| Voucher lifetime | 30 minutes (configurable) |
| Duplicates and spam | earn nothing |
| Same reporter and technician pair | rewarded at most 2 times per 7 days |

**How points are stored.** Balances are never a single editable number. Every change is a row in an **append-only ledger** (`earn`, `redeem`, `refund`, `reversal`), and a balance is the sum of the rows. That makes every point auditable and lets an admin reverse a mistake with a visible entry.

**How redemption works.**
1. The student picks a drink in the wallet. Stock and balance are checked inside one database transaction.
2. A single-use voucher code (`CC-XXXXXX-XXXXXX`) and QR payload are issued.
3. At the **vending machine** the code is validated and consumed in one atomic database update, so it can only ever dispense once.
4. If the voucher expires unused, a background sweep marks it expired, **refunds the points** to the ledger and **puts the drink back in stock**, exactly once.

**Vending hardware is simulated.** The `/vending` page and the `POST /api/vending/validate-consume` endpoint are the integration point for real machines. A real machine authenticates with a secret `X-Terminal-Key` header. In the simulator, the signed-in voucher owner confirms dispensing.

## 5. The modules

| Module | What it does |
|---|---|
| **FixTrace** | Assets and QR passports, issue reporting, duplicate detection, triage, assignment, repair logging and verification. This is the core loop. |
| **CampusBlindspot** | Analytics dashboard: building hotspot risk scores, neglected areas, recurring failures, overdue inspections, a predictive "likely to fail again within N days" estimate per asset, and a plain-language weekly digest. |
| **CampusCredits** | Wallet, ledger, beverage catalog, vouchers and the vending simulator. |
| **QueueLess** | Lightweight digital queue tokens for service desks. Wait time is estimated as `(people ahead + 1) x average service minutes`, and staff can call the next token. |
| **Admin and Settings** | User directory with roles, audit log, reward configuration, profile and password. |

### What is AI and what is plain logic

| Feature | Type |
|---|---|
| Photo and text triage | AI first, deterministic fallback |
| Duplicate detection | Deterministic scoring |
| Daily limit, ledger, anti-collusion cap | Deterministic, enforced in the database |
| Hotspot scores, recurrence prediction, overdue detection | Deterministic, explainable calculations |
| Queue wait estimate | Deterministic |

The AI never decides money, points or permissions. Those parts are all deterministic and tested.

### Impact metrics
The dashboard shows six KPIs: mean time to resolution, repeat-failure rate, verified-report rate, reports per active student, rewards redeemed, and average queue wait saved. The current values are computed from live data. The "before" baselines are an **illustrative seeded pre-CampusOne baseline** for the demo and are labelled that way in the app. They are not the result of a measured study.

## 6. Architecture and tech stack

```mermaid
flowchart TB
    subgraph Client["Client: React PWA"]
        P1["/scan/:token public QR passport"]
        P2["Dashboard, FixTrace, CampusCredits, QueueLess"]
    end
    subgraph Server["Express API (Node + TypeScript)"]
        M["Helmet, CORS, rate limits, CSRF check, Zod validation, RBAC"]
        S1[Triage service]
        S2[Duplicate service]
        S3[Reward and ledger service]
        S4[Blindspot analytics service]
        S5[Queue service]
    end
    DB[("PostgreSQL via Drizzle ORM<br/>or embedded PGlite")]
    AI[Gemini API optional]
    Client -- "HTTPS JSON, HttpOnly cookie" --> M
    M --> S1 & S2 & S3 & S4 & S5
    S1 -.-> AI
    S1 & S2 & S3 & S4 & S5 --> DB
```

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4, Recharts, `qrcode`, installable PWA (`vite-plugin-pwa`), route-level code splitting |
| Backend | Node.js, Express, Zod, Helmet, `express-rate-limit`, `multer` |
| Database | PostgreSQL with Drizzle ORM. It uses `DATABASE_URL` when set, and otherwise an embedded PGlite database (zero configuration for local runs, tests and the Windows build) |
| AI | `@google/genai` (optional, model configurable with `GEMINI_MODEL`) |
| Testing and CI | Vitest, Supertest, GitHub Actions |

## 7. Security and abuse prevention

- **Authentication.** Passwords are hashed with scrypt. Session tokens are random and stored only as HMAC hashes. Cookies are `HttpOnly` and `SameSite=Lax` (plus `Secure` on HTTPS).
- **CSRF.** Mutating requests need the `X-Requested-With` header and an allowed Origin.
- **Authorization (RBAC).** Four roles: student, maintenance staff, department manager, administrator. Every check is enforced on the server, not just hidden in the UI.
- **Validation.** All request bodies are validated with Zod schemas shared by client and server. Uploaded images are checked by their file signature (JPEG, PNG or WebP, up to 5 MB).
- **Rate limiting.** Tiered limits protect login and the vending endpoint.
- **Spam and gaming of rewards.**
  - Two reports per day per student, enforced with a row lock inside a database transaction, so parallel requests cannot bypass it.
  - A reliability score drops when reports are rejected as spam, and low-reliability users get a lower daily cap.
  - A database constraint prevents paying out the same ticket twice.
  - Technicians cannot verify their own repairs.
  - A reporter and technician pair that repeatedly earns together is capped, and the capped event is written to the audit log.
- **Vending security.** Voucher codes have 48 bits of randomness. Only the voucher owner, an admin or a machine holding the terminal key can consume a code, and anyone else just sees "not found", so codes cannot be probed.
- **Audit log.** Sensitive actions (spam rejection, point reversal, collusion cap) are recorded.

## 8. Demo accounts and a 60-second tour

All demo accounts use the password `CampusDemo2026!`. The login page also has one-click demo buttons and a read-only guest mode.

| Role | Email | Seeded state |
|---|---|---|
| Student | `aarav.student@campusone.edu` | 40 points and one repair waiting for confirmation |
| Maintenance staff | `maya.tech@campusone.edu` | Assigned repairs and inspections |
| Department manager | `rohan.mgr@campusone.edu` | Triage, verification, queue control |
| Administrator | `priya.admin@campusone.edu` | Users, reward settings, audit log |

**Tour**
1. On the login page click **Test Public QR Scan** and look at the asset passport and its history.
2. Sign in as the **student**. The wallet shows 40 points and a pending repair.
3. In **FixTrace**, confirm the repair as the reporter. Points go from 40 to 50.
4. In **CampusCredits**, redeem a 50-point drink to receive a voucher code.
5. Open the **Vending Simulator** and enter the code. It dispenses once, and a second attempt is refused.
6. Sign in as the **administrator** and open the Blindspot dashboard for hotspots, predictions and KPIs.

## 9. Running it

**Requirements:** Node.js 20 or newer.

```bash
npm install          # an .npmrc sets legacy-peer-deps for the Vite peer range
npm run dev          # app on http://localhost:3000
npm run typecheck    # TypeScript check
npm test             # all unit and API tests
npm run build        # production client bundle into dist/
npm start            # production server
```

With no configuration the app uses an embedded database and seeds the demo data on first start.

**Environment variables** (see `.env.example`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | External PostgreSQL (Neon, Supabase, etc.). Leave empty for embedded PGlite. |
| `SESSION_SECRET` | Long random string used to hash session tokens. |
| `APP_URL` | Public address of the app, for example `https://your-app.onrender.com`. |
| `VENDING_TERMINAL_KEY` | Secret that real vending machines send as `X-Terminal-Key`. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional AI triage. Without them the rule-based triage is used. |
| `CLOUDINARY_*` | Optional image hosting. Without it, small validated images are stored inline. |
| `COOKIE_CROSS_SITE` | Set to `true` only if the app runs inside a cross-site iframe. |

**Deploying.** Use a Node host such as Render with an external Postgres such as Neon. A `render.yaml` blueprint is included, and `DEPLOY.md` has the step-by-step checklist. Free hosts sleep when idle, so point an uptime monitor at `/api/health`.

**Windows offline build.** `npm run build:exe` (requires Bun) produces a single `CampusOne.exe` containing the server, the UI and an embedded database. Double-click it and it opens in your browser. Data is stored in a `CampusOne-data` folder next to the file.

## 10. Testing

`npm test` runs **29 tests** (unit tests plus Supertest API integration tests against a real database). They cover:

- the full hero loop and role-based access control
- the 2-per-day report limit and the self-verification block
- points awarded exactly once per ticket
- voucher redemption, single use, refund on expiry and stock restore
- vending terminal authentication and rejection of unsafe input
- the reporter and technician pair cap with its audit entry
- image signature validation and password hashing

GitHub Actions runs type-checking, the tests and a production build on every push.

## 11. Project structure

```text
server.ts                      Express entry point (dev and production)
src/
  shared/                      Types and Zod schemas used by client and server
  db/                          Drizzle schema, bootstrap and demo seed data
  server/
    middleware/                auth, rbac, security, validation, error handling
    services/                  triage, duplicates, rewards, blindspot, queue, uploads
    routes/                    auth, fixtrace, rewards, blindspot, queue, admin
  client/                      React pages, components, context and API helpers
tests/                         unit and integration tests
exe/                           Windows single-file build scripts
render.yaml  DEPLOY.md  DEMO.md
```

## 12. Assumptions and known limitations

- Vending machines are **simulated**. Real hardware would call the vending endpoint with the terminal key.
- Seeded before/after KPI baselines are illustrative demo data, not measured results.
- The reporter and technician cap is a simple, deterministic heuristic, not a fraud-detection system. A production version would add manager spot checks and delayed point release.
- Reports are not location-verified, so someone could submit a report for an asset they are not standing next to. The daily limit and the verification rule limit the damage.
- Without Cloudinary, images are kept inline in the database, which is fine for a demo but not for large scale.
- Free hosting tiers sleep after inactivity and may take about a minute to wake up.
- The Windows `.exe` is an unsigned demo build, so Windows SmartScreen may warn on first run.
