# CampusOne

**The operations nervous system of a campus** — unifying zero-login QR asset reporting, hybrid Gemini AI triage, verified student incentives (**CampusCredits**), predictive failure analytics (**CampusBlindspot**), and digital service queues (**QueueLess**) into a single installable PWA.

![CI](https://img.shields.io/badge/CI-Vitest_%2B_Supertest-0F766E)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F172A)
![PWA](https://img.shields.io/badge/PWA-Installable-0D9488)

---

## 1. The Problem & Campus Vertical

Campus infrastructure management fails in three disconnected places:
1. **High Reporting Friction:** Students walk past leaking water coolers or broken accessible lifts because portals require logins, asset serial lookups, and long forms.
2. **Maintenance Blindspots:** Paper registers and siloed emails hide repeat asset failures, overdue inspections, and building-level neglect until major outages happen.
3. **Zero Feedback & Verification Loop:** Students never know if a ticket was fixed, and facilities teams lack verified closure signals or incentives for early reporting.

---

## 2. The Solution: 10-Second QR Hero Loop

1. **Scan QR (Zero Login Required):** Any phone camera opens `/scan/:qrToken` in under a second, displaying the asset's live status, accessibility priority, predictive recurrence warning, and maintenance history.
2. **Quick Report (<10s):** Snap a photo + add a 1-line note (drafts auto-save offline).
3. **Hybrid AI + Rule Triage:** Gemini `gemini-4-hydrogen` (multimodal photo + text, 3.5s timeout) classifies category, severity, and routing department, seamlessly falling back to deterministic rules if offline or unconfigured.
4. **Duplicate Detection:** Matches open tickets in the past 14 days on the same asset/room; confirming an existing issue boosts priority (`+0 pts`) instead of spawning duplicate work orders.
5. **Staff Fix & Independent Verification:** Technicians log parts & repair notes (`pending_verification`). Only the reporter (after staff fix) or an independent Manager/Admin can verify closure—never self-verification.
6. **CampusCredits & Vending Simulator:** Verified fixes mint `+10` points into an **append-only `points_ledger`**. At `50–60 pts` (5–6 verified reports), students redeem a single-use QR beverage voucher and test dispensing at `/vending`.
7. **CampusBlindspot Learns:** Every ticket feeds live Before/After KPIs, Building Hotspot Risk scores, deterministic MTBF failure-window predictions, and plain-language weekly executive digests.

---

## 3. Architecture Diagram

```text
Client PWA (React 19 + TypeScript + Tailwind + Recharts + QRCode)
  ├── /scan/:qrToken (Public QR Passport + <10s Report Sheet + Offline Draft)
  ├── / (CampusBlindspot Before/After KPIs, Hotspots, MTBF Predictions, Digest)
  ├── /issues & /assets (FixTrace Triage, Staff Repair, Independent Verification)
  ├── /rewards & /vending (CampusCredits Ledger Wallet + Vending Simulator)
  └── /queue & /settings (Lightweight QueueLess + Profile/Admin Controls)
          │  HTTPS JSON + HttpOnly Cookie + X-Requested-With CSRF Guard
          ▼
Express API Server (Node.js + TypeScript, Port 3000)
  ├── Helmet + Strict CORS + Tiered Rate Limiters + Zod Validators + RBAC
  ├── Hybrid Triage (Gemini 4 Hydrogen -> 3.5s timeout -> Deterministic Rules)
  ├── Duplicate Detector + Transactional 2/Day Quota Lock + Append-Only Ledger
  └── Magic-Byte Image Validator (<=5MB) -> Cloudinary / Verified Fallback
          │  Drizzle ORM (Single Source of Truth)
          ▼
PostgreSQL (Managed PG via DATABASE_URL, or Embedded PGlite for Zero-Config Preview/Tests)
```

---

## 4. Tech Stack & Intelligence Approach

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, `qrcode`, `vite-plugin-pwa`, Lucide Icons.
- **Backend:** Node.js, Express, Zod, Helmet, CORS, `express-rate-limit`, `multer`.
- **Database:** PostgreSQL + Drizzle ORM (`src/db/schema.ts` as single source of truth). Automatically connects via `pg.Pool` when `DATABASE_URL` is configured, or embedded `@electric-sql/pglite` PostgreSQL 16 when running locally/in CI without external credentials.
- **AI vs. Deterministic Split:**
  - *AI Primary + Rule Fallback:* Multimodal issue classification (`gemini-4-hydrogen` via `@google/genai`, strict JSON `responseSchema`, 3.5s timeout -> deterministic keyword/asset router).
  - *100% Deterministic:* Duplicate detection, append-only points ledger, daily 2-report transactional cap, MTBF predictive failure days, and SQL-backed hotspot scoring.

---

## 5. Measurable Impact (Seeded Before/After Story)

CampusOne seeds pre-deployment baseline records alongside post-deployment verified flows so judges can inspect 6 live operational KPIs immediately on `/`:
- **Mean Time to Resolution (MTTR)**
- **Repeat-Failure Rate**
- **Verified-Report Rate**
- **Reports per Active Student**
- **Rewards Redeemed**
- **Average Queue Wait Saved**

---

## 6. Frictionless Demo Credentials & Guest Mode

On `/login`, click **Continue as Guest (Read-Only)**, **Test Public QR Scan**, or any **1-Click Instant Demo** button:

| Role | Email | Password | Seeded State |
| :--- | :--- | :--- | :--- |
| **Student** | `aarav.student@campusone.edu` | `CampusDemo2026!` | 40 CampusCredits (1 verified fix away from 50-pt drink!) + 1 pending-verification fix |
| **Maintenance Staff** | `maya.tech@campusone.edu` | `CampusDemo2026!` | Assigned Facilities repairs & inspections |
| **Department Manager** | `rohan.mgr@campusone.edu` | `CampusDemo2026!` | Triage, verification & QueueLess Call Next |
| **Administrator** | `priya.admin@campusone.edu` | `CampusDemo2026!` | User directory, reward economy config & ledger audit |

---

## 7. Security Notes & Assumptions

- **Simulated Hardware:** Physical vending machines are simulated via `/vending` (`POST /api/vending/validate-consume`), which executes an atomic conditional SQL update (`WHERE status = 'active' AND expires_at > NOW()`) to enforce single-use dispensing.
- **RBAC & Anti-Abuse:** Authorization is enforced strictly on the Express server (`requireAuth`, `requireRole`). Daily 2-report limits lock the user row inside a PostgreSQL transaction (`SELECT ... FOR UPDATE`), and a partial unique index on `points_ledger(issue_id, entry_type)` prevents double-awarding any issue.
- **Session & CSRF Protection:** Sessions use CSPRNG tokens stored as HMAC-SHA256 hashes in DB (`HttpOnly; SameSite=None; Secure; Partitioned`), guarded by Origin checks and `X-Requested-With`.
- **Upload Validation:** Images are checked by binary magic bytes (`JPEG`, `PNG`, `WebP` <= 5MB) with zero local disk storage.

---

## 8. Running Locally & Tests

```bash
npm install
npm run dev          # Starts Express + Vite PWA on http://localhost:3000
npm run lint         # TypeScript check
npm test             # Runs 20+ Vitest unit & Supertest API integration tests
npm run build        # Builds production client bundle into dist/
npm start            # Runs production server (Render / Railway / Fly)
```

---

## 9. Known Limitations

- Vending hardware dispensing is simulated through `/vending` rather than wired to physical MDB serial hardware.
- Without `CLOUDINARY_*` environment variables, validated images under 900 KB are stored safely as inline verified data URIs rather than external CDN URLs.
- Free-tier cloud hosts (e.g. Render) spin down after inactivity; `/api/health` is provided for 10-minute keep-warm pings.
