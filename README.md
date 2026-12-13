# ProcuraAI

**Smarter Vendor Decisions. Transparent Procurement. Zero Guesswork.**

ProcuraAI is an enterprise AI procurement and vendor intelligence platform built for HackOdisha 6.0. It combines a deterministic weighted scoring engine, interactive What-If Procurement Simulator, normalized quotation comparison (manual, CSV, and AI text extraction), role-based approval workflows, contract lifecycle management, supplier analytics, a grounded AI Procurement Assistant, and a modular Prune LLM Gateway layer.

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, PapaParse
- **Backend:** Express (`server.ts`) with Zod validation, scrypt password hashing, HMAC-signed Bearer session tokens, and audit logging
- **Persistence:** Atomic JSON file store (`data/procura_store.json`) with seeded demo data (zero external DB setup required to run locally). Note: Firebase setup was declined during provisioning; a MongoDB URI placeholder is included in `.env.example` if you migrate persistence later.
- **AI Gateway:** Server-side `@google/genai` (`gemini-4-hydrogen`) + optional live **Prune LLM Gateway** (`PRUNE_API_KEY` + `PRUNE_BASE_URL`), with PII redaction, SHA-256 semantic caching, spend estimation, and HMAC-signed receipts.

## Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting panel):

- `GEMINI_API_KEY` — Server-side Gemini API key
- `PRUNE_API_KEY` — Optional live Prune LLM Gateway key (leave blank for Gemini Direct with local gateway metering)
- `PRUNE_BASE_URL` — Optional Prune OpenAI-compatible base URL (defaults to `https://api.prune.ai/v1`)
- `SESSION_SECRET` — Optional secret for signing session tokens and AI gateway receipts

## Running Locally

```bash
npm install
npm run dev
```

For production:

```bash
npm run build
npm start
```

## Demo Walkthrough

Click **Open Live Demo** (or select any role on the Sign In screen: Admin, Procurement Manager, Finance Manager, or Approver) to enter **BharatPrecision Industries**:

1. Review **Dashboard** metrics, monthly spend, and pending approvals.
2. Open **Quotations** for `PR-2026-041` (50 Industrial Servo Drives) to compare 3 normalized bids or import a CSV.
3. Open **AI Evaluation** to inspect the 5-pillar deterministic breakdown and generate an AI explanation with a signed receipt.
4. Open **What-If Simulator** to adjust vendor quotes, lead times, quality scores, and policy weights in real time.
5. Submit an approval and generate a Purchase Order inside **Approval Workflow**.
6. Inspect **Contracts**, **Supplier Analytics** (including the local Graphify relationship map), **AI Assistant**, and **Settings & Integrations**.

## API Endpoints

- `POST /api/auth/demo` | `POST /api/auth/register` | `POST /api/auth/login`
- `GET /api/workspace` | `POST /api/workspace/reset-demo`
- `PUT /api/organization` | `PUT /api/weights`
- `POST /api/vendors` | `PUT /api/vendors/:id` | `POST /api/vendors/:id/documents`
- `POST /api/purchase-requests` | `POST /api/purchase-requests/:id/decision`
- `POST /api/quotations` | `DELETE /api/quotations/:id`
- `PATCH /api/purchase-orders/:id/status`
- `POST /api/contracts` | `PATCH /api/contracts/:id/verify`
- `PATCH /api/integrations/:id`
- `POST /api/ai/explain-evaluation` | `POST /api/ai/extract-quotation` | `POST /api/ai/extract-contract` | `POST /api/ai/assistant`

## Sponsor Integration Status

- **Prune LLM Gateway:** Live when `PRUNE_API_KEY` is configured; otherwise transparently operates in metered Gemini Direct demo mode with real PII redaction, caching, and signed receipts.
- **Graphify:** Local SVG relationship map rendered from live workspace records; external API sync requires credentials.
- **Adaption / ArgosX / Teamski / Gnani.ai:** Modular adapter cards documented in Settings & Integrations; marked *Adapter Ready — Requires Credentials* until live endpoints are verified.
