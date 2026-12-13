# ProcuraAI

**Smarter Vendor Decisions. Transparent Procurement. Zero Guesswork.**

ProcuraAI is an AI-powered procurement and vendor intelligence platform, built for HackOdisha 6.0. It helps procurement teams compare supplier quotations, score vendors with a transparent formula, run approvals, and track contracts, all in one workspace.

## Features

- **Deterministic vendor scoring:** a 5-pillar weighted engine (price, delivery, quality, risk, compliance) with adjustable policy weights.
- **Quotation comparison:** enter quotes manually, import a CSV, or paste raw text and let AI extract the fields.
- **What-If Simulator:** change prices, lead times, quality scores and weights, and see the ranking update live.
- **AI evaluation:** Gemini-generated explanation of why a vendor was recommended, with an HMAC-signed receipt.
- **Approval workflow:** role-based approvals (Admin, Procurement Manager, Finance Manager, Approver) that end in a Purchase Order.
- **Contract management:** upload or paste contracts, extract key terms with AI, and verify them.
- **Supplier analytics:** spend, performance and risk charts, plus a vendor relationship graph.
- **AI Procurement Assistant:** answers questions grounded in your workspace data, with browser voice input.
- **Audit log:** every important action is recorded.

## Integrations

| Integration | What it does | Status |
|---|---|---|
| **Prune LLM Gateway** | OpenAI-compatible routing with PII redaction, semantic caching, spend tracking and signed receipts. | Live when `PRUNE_API_KEY` is set. Otherwise runs on Gemini directly with local PII redaction, caching and metering. |
| **ArgosX** | Independent security scanner for AI-built apps. Checks public surfaces for leaked API keys, open databases and missing security headers. | External tool, no API key. After deploying, run a free scan of the live URL at [getargosx.com](https://getargosx.com). |
| **Graphify** | Supplier-to-category dependency map in Analytics. | Rendered locally from your vendor and contract data, no API key. The [Graphify](https://docs.graphify.com) tool can also be run on this repo to build a code knowledge graph. |

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, PapaParse
- **Backend:** Express with Zod validation, scrypt password hashing, HMAC-signed session tokens
- **AI:** `@google/genai` (Gemini) with an optional Prune gateway
- **Storage:** JSON file store with seeded demo data, so no database is needed to run locally

## Getting Started

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env     # on Windows: copy .env.example .env
npm run dev
```

Open http://localhost:3000.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes, for AI features | Gemini API key. Get one at https://aistudio.google.com/apikey |
| `SESSION_SECRET` | Recommended | Secret used to sign session tokens and receipts |
| `GEMINI_MODEL` | No | Gemini model name (default `gemini-flash-latest`) |
| `PRUNE_API_KEY` | No | Turns on the live Prune gateway |
| `PRUNE_MODEL` | No | Model name sent to Prune (defaults to `GEMINI_MODEL`) |
| `PRUNE_BASE_URL` | No | Prune base URL (default `https://api.prune.ai/v1`) |

Never commit your `.env` file. It is already in `.gitignore`.

## Production

```bash
npm run build
NODE_ENV=production npm start
```

The server serves the built `dist/` folder. Use a host that runs Node, such as Render or Railway. Static-only hosts will not work, because the API runs on the Express server.

The JSON store is not durable on hosts with an ephemeral filesystem. Data resets on redeploy unless you attach a persistent disk or move to a database.

## Demo Walkthrough

Click **Open Live Demo**, or pick a role on the Sign In screen, to enter the sample company **BharatPrecision Industries**.

1. Review the **Dashboard**: monthly spend and pending approvals.
2. Open **Quotations** for `PR-2026-041` (50 Industrial Servo Drives) and compare 3 bids, or import a CSV.
3. Open **AI Evaluation** to see the score breakdown and generate an AI explanation with a signed receipt.
4. Open **What-If Simulator** and change quotes, lead times and weights.
5. Submit an approval and generate a Purchase Order in **Approval Workflow**.
6. Explore **Contracts**, **Analytics** (with the Graphify map), **AI Assistant**, and **Settings & Integrations**.

## API Overview

- Auth: `POST /api/auth/demo`, `/register`, `/login`
- Workspace: `GET /api/workspace`, `POST /api/workspace/reset-demo`, `PUT /api/organization`, `PUT /api/weights`
- Vendors: `POST /api/vendors`, `PUT /api/vendors/:id`, `POST /api/vendors/:id/documents`
- Purchasing: `POST /api/purchase-requests`, `POST /api/purchase-requests/:id/decision`, `POST /api/quotations`, `DELETE /api/quotations/:id`, `PATCH /api/purchase-orders/:id/status`
- Contracts: `POST /api/contracts`, `PATCH /api/contracts/:id/verify`
- Integrations: `PATCH /api/integrations/:id`
- AI: `POST /api/ai/explain-evaluation`, `/extract-quotation`, `/extract-contract`, `/assistant`

## Project Structure

```
server.ts          Express app and API routes
server/ai.ts       Gemini and Prune gateway logic
server/store.ts    JSON store and seed data
src/               React frontend (components, views, API client)
src/shared/        Types and scoring engine shared by client and server
```
