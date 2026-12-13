import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { computeQuotationTotal, evaluateQuotations } from './src/shared/scoring.ts';
import type {
  ApprovalRecord,
  Contract,
  PurchaseOrder,
  PurchaseRequest,
  Quotation,
  SafeUser,
  UserRole,
  Vendor,
  WorkspaceSnapshot,
} from './src/shared/types.ts';
import {
  answerProcurementAssistant,
  extractContractTermsFromText,
  extractQuotationFromText,
  generateVendorExplanation,
  getGatewayCapabilities,
} from './server/ai.ts';
import {
  appendAudit,
  generateId,
  getStore,
  hashPassword,
  resetDemoStore,
  saveStore,
  toSafeUser,
  verifyPassword,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface AuthedRequest extends Request {
  authUser?: SafeUser;
}

function createSessionToken(user: SafeUser): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, role: user.role, exp: Date.now() + 1000 * 60 * 60 * 24 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; role: UserRole } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(sig);
  if (expectedBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expectedBuf, sigBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid, role: parsed.role };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const verified = verifySessionToken(match[1]);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  const store = getStore();
  const user = store.users.find((u) => u.id === verified.uid);
  if (!user) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }
  req.authUser = toSafeUser(user);
  next();
}

function requireRoles(allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !allowed.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Your role does not have permission for this action.' });
      return;
    }
    next();
  };
}

function buildSnapshot(user: SafeUser): WorkspaceSnapshot {
  const store = getStore();
  const caps = getGatewayCapabilities();
  const totalSpendUsd = store.receipts.reduce((acc, r) => acc + r.estimatedCostUsd, 0);
  const cacheHits = store.receipts.filter((r) => r.cacheHit).length;
  const piiItemsShielded = store.receipts.reduce((acc, r) => acc + r.piiRedactedCount, 0);

  return {
    organization: store.organization,
    user,
    weights: store.weights,
    vendors: store.vendors,
    purchaseRequests: store.purchaseRequests,
    quotations: store.quotations,
    approvals: store.approvals,
    purchaseOrders: store.purchaseOrders,
    contracts: store.contracts,
    performanceRecords: store.performanceRecords,
    recommendations: store.recommendations,
    auditLogs: store.auditLogs,
    receipts: store.receipts,
    integrations: store.integrations,
    gatewayStatus: {
      pruneConfigured: caps.pruneConfigured,
      geminiConfigured: caps.geminiConfigured,
      mode: caps.mode,
      totalSpendUsd: Number(totalSpendUsd.toFixed(6)),
      cacheHits,
      totalRequests: store.receipts.length,
      piiItemsShielded,
    },
  };
}

// Validation schemas
const DemoAuthSchema = z.object({
  role: z.enum(['admin', 'procurement_manager', 'finance_manager', 'approver']),
});

const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'procurement_manager', 'finance_manager', 'approver']).default('admin'),
  department: z.string().trim().min(2).max(60).optional(),
  orgName: z.string().trim().min(2).max(100).optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const OrgUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  industry: z.string().trim().min(2).max(100),
  currency: z.enum(['INR', 'USD', 'EUR']),
  annualBudget: z.number().min(0).max(1e12),
  country: z.string().trim().min(2).max(80),
  gstOrTaxId: z.string().trim().max(40).optional(),
  onboardingComplete: z.boolean().optional(),
});

const VendorInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(120),
  phone: z.string().trim().min(5).max(30),
  category: z.string().trim().min(2).max(80),
  address: z.string().trim().min(2).max(200),
  city: z.string().trim().min(2).max(80),
  products: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  qualityRating: z.number().min(0).max(100).default(80),
  deliveryReliability: z.number().min(0).max(100).default(82),
  orderCompletionRate: z.number().min(0).max(100).default(85),
  defectRate: z.number().min(0).max(50).default(1.8),
  priceConsistency: z.number().min(0).max(100).default(82),
  complianceScore: z.number().min(0).max(100).default(80),
  status: z.enum(['Active', 'Under Review', 'Onboarding', 'Suspended']).default('Onboarding'),
  notes: z.string().trim().max(600).default(''),
});

const PRInputSchema = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(80),
  productName: z.string().trim().min(2).max(140),
  quantity: z.number().positive().max(1e7),
  unit: z.string().trim().min(1).max(30).default('Units'),
  estimatedBudget: z.number().positive().max(1e12),
  requiredByDate: z.string().trim().min(6).max(30),
  department: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).default(''),
});

const QuotationInputSchema = z.object({
  prId: z.string().trim().min(1),
  vendorId: z.string().trim().min(1),
  productName: z.string().trim().min(2).max(140),
  quantity: z.number().positive().max(1e7),
  unitPrice: z.number().positive().max(1e10),
  taxPercent: z.number().min(0).max(50).default(18),
  additionalCharges: z.number().min(0).max(1e10).default(0),
  deliveryDays: z.number().int().min(1).max(365),
  warrantyMonths: z.number().int().min(0).max(120).default(12),
  paymentTerms: z.string().trim().min(2).max(60).default('Net 30'),
  validityDate: z.string().trim().max(30).optional(),
  sourceFile: z.string().trim().max(120).optional(),
  missingFields: z.array(z.string().trim().max(80)).default([]),
  notes: z.string().trim().max(600).default(''),
});

const WeightsSchema = z.object({
  price: z.number().min(0).max(100),
  quality: z.number().min(0).max(100),
  delivery: z.number().min(0).max(100),
  history: z.number().min(0).max(100),
  compliance: z.number().min(0).max(100),
});

const ApprovalActionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected', 'Requested Changes']),
  comment: z.string().trim().min(2).max(800),
  selectedVendorId: z.string().trim().optional(),
  selectedQuotationId: z.string().trim().optional(),
  issuePo: z.boolean().optional(),
});

const ContractInputSchema = z.object({
  vendorId: z.string().trim().min(1),
  title: z.string().trim().min(3).max(160),
  contractNumber: z.string().trim().min(2).max(60).optional(),
  value: z.number().positive().max(1e12),
  startDate: z.string().trim().min(6).max(30),
  expiryDate: z.string().trim().min(6).max(30),
  renewalReminderDays: z.number().int().min(7).max(180).default(45),
  autoRenew: z.boolean().default(false),
  paymentTerms: z.string().trim().min(2).max(60).default('Net 30'),
  keyTerms: z.array(z.string().trim().min(2).max(300)).max(10).default([]),
  aiExtracted: z.boolean().default(false),
  verifiedByUser: z.boolean().default(true),
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    const caps = getGatewayCapabilities();
    res.json({ ok: true, service: 'ProcuraAI', gatewayMode: caps.mode });
  });

  // Demo role sign-in (issues a real signed session token for one of the workspace personas)
  app.post('/api/auth/demo', (req, res) => {
    const parsed = DemoAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role selection' });
      return;
    }
    const store = getStore();
    const user = store.users.find((u) => u.role === parsed.data.role) || store.users[0];
    const safeUser = toSafeUser(user);
    const token = createSessionToken(safeUser);
    res.json({ token, user: safeUser, snapshot: buildSnapshot(safeUser) });
  });

  // Register account (real scrypt hashing)
  app.post('/api/auth/register', (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields with a password of at least 8 characters.' });
      return;
    }
    const store = getStore();
    const emailLower = parsed.data.email.toLowerCase();
    if (store.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const newUser = {
      id: generateId('usr'),
      orgId: store.organization.id,
      name: parsed.data.name,
      email: emailLower,
      role: parsed.data.role,
      department: parsed.data.department || 'Procurement',
      avatarUrl: '/src/assets/images/avatar_priya_sharma_1797097711266.jpg',
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(parsed.data.password),
    };
    store.users.push(newUser);
    if (parsed.data.orgName) {
      store.organization.name = parsed.data.orgName;
      store.organization.onboardingComplete = false;
    }
    const safeUser = toSafeUser(newUser);
    appendAudit(store, safeUser, 'USER_REGISTERED', 'User', safeUser.id, `Registered ${safeUser.email} as ${safeUser.role}.`);
    saveStore(store);
    const token = createSessionToken(safeUser);
    res.status(201).json({ token, user: safeUser, snapshot: buildSnapshot(safeUser) });
  });

  // Login account
  app.post('/api/auth/login', (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }
    const store = getStore();
    const user = store.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const safeUser = toSafeUser(user);
    const token = createSessionToken(safeUser);
    res.json({ token, user: safeUser, snapshot: buildSnapshot(safeUser) });
  });

  // Workspace snapshot
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    res.json(buildSnapshot(req.authUser!));
  });

  // Reset demo data (admin or procurement manager)
  app.post('/api/workspace/reset-demo', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const fresh = resetDemoStore();
    const user = fresh.users.find((u) => u.role === req.authUser!.role) || fresh.users[0];
    const safeUser = toSafeUser(user);
    const token = createSessionToken(safeUser);
    res.json({ token, user: safeUser, snapshot: buildSnapshot(safeUser) });
  });

  // Organization update / onboarding
  app.put('/api/organization', requireAuth, requireRoles(['admin']), (req: AuthedRequest, res) => {
    const parsed = OrgUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization details.' });
      return;
    }
    const store = getStore();
    store.organization = {
      ...store.organization,
      ...parsed.data,
      gstOrTaxId: parsed.data.gstOrTaxId ?? store.organization.gstOrTaxId,
      onboardingComplete: parsed.data.onboardingComplete ?? true,
    };
    appendAudit(store, req.authUser!, 'ORG_UPDATED', 'Organization', store.organization.id, `Updated organization settings for ${store.organization.name}.`);
    saveStore(store);
    res.json(buildSnapshot(req.authUser!));
  });

  // Vendors CRUD
  app.post('/api/vendors', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const parsed = VendorInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please verify all required vendor fields.' });
      return;
    }
    const store = getStore();
    const d = parsed.data;
    const riskLevel: 'Low' | 'Moderate' | 'High' =
      d.complianceScore >= 84 && d.deliveryReliability >= 86
        ? 'Low'
        : d.complianceScore >= 70 && d.deliveryReliability >= 72
          ? 'Moderate'
          : 'High';

    const vendor: Vendor = {
      id: generateId('vnd'),
      orgId: store.organization.id,
      name: d.name,
      email: d.email,
      phone: d.phone,
      category: d.category,
      address: d.address,
      city: d.city,
      products: d.products,
      avgQuotedPriceIndex: 1.0,
      qualityRating: d.qualityRating,
      deliveryReliability: d.deliveryReliability,
      orderCompletionRate: d.orderCompletionRate,
      defectRate: d.defectRate,
      priceConsistency: d.priceConsistency,
      complianceScore: d.complianceScore,
      riskLevel,
      status: d.status,
      totalOrders: 0,
      onTimeOrders: 0,
      annualSpend: 0,
      documents: [],
      notes: d.notes,
      dataQuality: 'Partial',
      isDemoData: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.vendors.unshift(vendor);
    appendAudit(store, req.authUser!, 'VENDOR_CREATED', 'Vendor', vendor.id, `Registered vendor ${vendor.name} (${vendor.category}).`);
    saveStore(store);
    res.status(201).json({ vendor, snapshot: buildSnapshot(req.authUser!) });
  });

  app.put('/api/vendors/:id', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const parsed = VendorInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid vendor update payload.' });
      return;
    }
    const store = getStore();
    const idx = store.vendors.findIndex((v) => v.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const current = store.vendors[idx];
    const updated: Vendor = { ...current, ...parsed.data, updatedAt: new Date().toISOString() };
    updated.riskLevel =
      updated.complianceScore >= 84 && updated.deliveryReliability >= 86
        ? 'Low'
        : updated.complianceScore >= 70 && updated.deliveryReliability >= 72
          ? 'Moderate'
          : 'High';
    store.vendors[idx] = updated;
    appendAudit(store, req.authUser!, 'VENDOR_UPDATED', 'Vendor', updated.id, `Updated vendor profile for ${updated.name}.`);
    saveStore(store);
    res.json({ vendor: updated, snapshot: buildSnapshot(req.authUser!) });
  });

  app.post('/api/vendors/:id/documents', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const docSchema = z.object({
      name: z.string().trim().min(2).max(120),
      type: z.enum(['ISO', 'Tax', 'Insurance', 'ESG', 'NDA', 'Other']),
      expiryDate: z.string().trim().max(30).optional(),
    });
    const parsed = docSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document metadata.' });
      return;
    }
    const store = getStore();
    const vendor = store.vendors.find((v) => v.id === req.params.id);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    vendor.documents.push({
      id: generateId('doc'),
      name: parsed.data.name,
      type: parsed.data.type,
      status: 'Verified',
      uploadedAt: new Date().toISOString(),
      expiryDate: parsed.data.expiryDate || undefined,
    });
    vendor.complianceScore = Math.min(100, vendor.complianceScore + 2);
    vendor.dataQuality = 'Verified';
    vendor.updatedAt = new Date().toISOString();
    appendAudit(store, req.authUser!, 'DOC_UPLOADED', 'Vendor', vendor.id, `Added ${parsed.data.type} document "${parsed.data.name}" for ${vendor.name}.`);
    saveStore(store);
    res.status(201).json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Purchase Requests
  app.post('/api/purchase-requests', requireAuth, requireRoles(['admin', 'procurement_manager', 'approver']), (req: AuthedRequest, res) => {
    const parsed = PRInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required purchase request fields.' });
      return;
    }
    const store = getStore();
    const seq = 42 + store.purchaseRequests.length;
    const pr: PurchaseRequest = {
      id: generateId('pr'),
      code: `PR-2026-0${seq}`,
      orgId: store.organization.id,
      ...parsed.data,
      requesterName: req.authUser!.name,
      requesterRole: req.authUser!.role,
      status: 'Submitted',
      isDemoData: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.purchaseRequests.unshift(pr);
    store.approvals.unshift({
      id: generateId('apr'),
      orgId: store.organization.id,
      prId: pr.id,
      prCode: pr.code,
      prTitle: pr.title,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      stage: 'Procurement Review',
      decision: 'Submitted',
      comment: 'New purchase requirement created and opened for vendor quotations.',
      amount: pr.estimatedBudget,
      createdAt: new Date().toISOString(),
    });
    appendAudit(store, req.authUser!, 'PR_CREATED', 'PurchaseRequest', pr.id, `Created ${pr.code}: ${pr.title}.`);
    saveStore(store);
    res.status(201).json({ pr, snapshot: buildSnapshot(req.authUser!) });
  });

  // Quotations
  app.post('/api/quotations', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const parsed = QuotationInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid numeric values for quotation pricing and delivery.' });
      return;
    }
    const store = getStore();
    const pr = store.purchaseRequests.find((p) => p.id === parsed.data.prId);
    const vendor = store.vendors.find((v) => v.id === parsed.data.vendorId);
    if (!pr || !vendor) {
      res.status(404).json({ error: 'Selected purchase request or vendor was not found.' });
      return;
    }
    const { taxAmount, totalValue } = computeQuotationTotal(
      parsed.data.quantity,
      parsed.data.unitPrice,
      parsed.data.taxPercent,
      parsed.data.additionalCharges
    );
    const quote: Quotation = {
      id: generateId('qt'),
      orgId: store.organization.id,
      prId: pr.id,
      vendorId: vendor.id,
      vendorName: vendor.name,
      productName: parsed.data.productName,
      quantity: parsed.data.quantity,
      unitPrice: parsed.data.unitPrice,
      taxPercent: parsed.data.taxPercent,
      taxAmount,
      additionalCharges: parsed.data.additionalCharges,
      totalValue,
      deliveryDays: parsed.data.deliveryDays,
      warrantyMonths: parsed.data.warrantyMonths,
      paymentTerms: parsed.data.paymentTerms,
      validityDate: parsed.data.validityDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      sourceFile: parsed.data.sourceFile || 'Manual Entry',
      verifiedByUser: true,
      missingFields: parsed.data.missingFields,
      notes: parsed.data.notes,
      createdAt: new Date().toISOString(),
    };
    store.quotations.unshift(quote);
    if (pr.status === 'Draft' || pr.status === 'Submitted') {
      pr.status = 'Under Review';
      pr.updatedAt = new Date().toISOString();
    }
    appendAudit(store, req.authUser!, 'QUOTE_ADDED', 'Quotation', quote.id, `Added quotation from ${vendor.name} for ${pr.code} (Total: ${totalValue}).`);
    saveStore(store);
    res.status(201).json({ quotation: quote, snapshot: buildSnapshot(req.authUser!) });
  });

  app.delete('/api/quotations/:id', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const store = getStore();
    const idx = store.quotations.findIndex((q) => q.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }
    const [removed] = store.quotations.splice(idx, 1);
    appendAudit(store, req.authUser!, 'QUOTE_DELETED', 'Quotation', removed.id, `Removed quotation from ${removed.vendorName}.`);
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Scoring Weights
  app.put('/api/weights', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const parsed = WeightsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid scoring weights.' });
      return;
    }
    const total =
      parsed.data.price +
      parsed.data.quality +
      parsed.data.delivery +
      parsed.data.history +
      parsed.data.compliance;
    if (total <= 0) {
      res.status(400).json({ error: 'At least one evaluation weight must be greater than zero.' });
      return;
    }
    const store = getStore();
    store.weights = parsed.data;
    appendAudit(
      store,
      req.authUser!,
      'WEIGHTS_UPDATED',
      'ScoringWeights',
      'org_weights',
      `Updated scoring weights: Price ${parsed.data.price}%, Quality ${parsed.data.quality}%, Delivery ${parsed.data.delivery}%, History ${parsed.data.history}%, Compliance ${parsed.data.compliance}%.`
    );
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Approvals & Purchase Order creation
  app.post('/api/purchase-requests/:id/decision', requireAuth, (req: AuthedRequest, res) => {
    const parsed = ApprovalActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please include a decision and comment.' });
      return;
    }
    const store = getStore();
    const pr = store.purchaseRequests.find((p) => p.id === req.params.id);
    if (!pr) {
      res.status(404).json({ error: 'Purchase request not found.' });
      return;
    }
    const prQuotes = store.quotations.filter((q) => q.prId === pr.id);
    const chosenQuote =
      prQuotes.find((q) => q.id === parsed.data.selectedQuotationId) ||
      prQuotes.find((q) => q.vendorId === parsed.data.selectedVendorId) ||
      prQuotes[0];

    const stage: ApprovalRecord['stage'] =
      req.authUser!.role === 'finance_manager'
        ? 'Finance Review'
        : req.authUser!.role === 'admin'
          ? 'Executive Approval'
          : 'Procurement Review';

    const record: ApprovalRecord = {
      id: generateId('apr'),
      orgId: store.organization.id,
      prId: pr.id,
      prCode: pr.code,
      prTitle: pr.title,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      stage,
      decision: parsed.data.decision,
      comment: parsed.data.comment,
      selectedVendorName: chosenQuote?.vendorName,
      amount: chosenQuote?.totalValue ?? pr.estimatedBudget,
      createdAt: new Date().toISOString(),
    };
    store.approvals.unshift(record);

    if (parsed.data.decision === 'Approved') {
      if (chosenQuote) {
        pr.selectedVendorId = chosenQuote.vendorId;
        pr.selectedQuotationId = chosenQuote.id;
      }
      if (req.authUser!.role === 'finance_manager') {
        pr.status = 'Finance Approved';
      } else {
        pr.status = 'Approved';
      }

      if (parsed.data.issuePo && chosenQuote) {
        const poNum = `PO-2026-${119 + store.purchaseOrders.length}`;
        const po: PurchaseOrder = {
          id: generateId('po'),
          poNumber: poNum,
          orgId: store.organization.id,
          prId: pr.id,
          prCode: pr.code,
          vendorId: chosenQuote.vendorId,
          vendorName: chosenQuote.vendorName,
          productName: chosenQuote.productName,
          quantity: chosenQuote.quantity,
          totalValue: chosenQuote.totalValue,
          deliveryDays: chosenQuote.deliveryDays,
          paymentTerms: chosenQuote.paymentTerms,
          status: 'Issued',
          expectedDeliveryDate: new Date(Date.now() + chosenQuote.deliveryDays * 86400000)
            .toISOString()
            .slice(0, 10),
          createdAt: new Date().toISOString(),
        };
        store.purchaseOrders.unshift(po);
        pr.status = 'PO Issued';
        appendAudit(store, req.authUser!, 'PO_ISSUED', 'PurchaseOrder', po.id, `Issued ${po.poNumber} to ${po.vendorName} (${po.totalValue}).`);
      }
    } else if (parsed.data.decision === 'Rejected') {
      pr.status = 'Rejected';
    } else {
      pr.status = 'Under Review';
    }
    pr.updatedAt = new Date().toISOString();

    appendAudit(
      store,
      req.authUser!,
      `DECISION_${parsed.data.decision.toUpperCase().replace(/\s+/g, '_')}`,
      'PurchaseRequest',
      pr.id,
      `${req.authUser!.name} (${stage}) marked ${pr.code} as ${parsed.data.decision}.`
    );
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Update PO status
  app.patch('/api/purchase-orders/:id/status', requireAuth, requireRoles(['admin', 'procurement_manager']), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['Issued', 'Acknowledged', 'In Transit', 'Delivered', 'Completed']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid purchase order status.' });
      return;
    }
    const store = getStore();
    const po = store.purchaseOrders.find((p) => p.id === req.params.id);
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    po.status = parsed.data.status;
    appendAudit(store, req.authUser!, 'PO_STATUS_UPDATED', 'PurchaseOrder', po.id, `Updated ${po.poNumber} status to ${po.status}.`);
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Contracts
  app.post('/api/contracts', requireAuth, requireRoles(['admin', 'procurement_manager', 'finance_manager']), (req: AuthedRequest, res) => {
    const parsed = ContractInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required contract fields.' });
      return;
    }
    const store = getStore();
    const vendor = store.vendors.find((v) => v.id === parsed.data.vendorId);
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const daysToExpiry = Math.ceil(
      (new Date(parsed.data.expiryDate).getTime() - Date.now()) / 86400000
    );
    const status: Contract['status'] =
      daysToExpiry < 0 ? 'Expired' : daysToExpiry <= 45 ? 'Expiring Soon' : 'Active';

    const contract: Contract = {
      id: generateId('ctr'),
      orgId: store.organization.id,
      vendorId: vendor.id,
      vendorName: vendor.name,
      title: parsed.data.title,
      contractNumber: parsed.data.contractNumber || `CTR-2026-0${15 + store.contracts.length}`,
      value: parsed.data.value,
      startDate: parsed.data.startDate,
      expiryDate: parsed.data.expiryDate,
      renewalReminderDays: parsed.data.renewalReminderDays,
      autoRenew: parsed.data.autoRenew,
      status,
      paymentTerms: parsed.data.paymentTerms,
      keyTerms: parsed.data.keyTerms,
      aiExtracted: parsed.data.aiExtracted,
      verifiedByUser: parsed.data.verifiedByUser,
      createdAt: new Date().toISOString(),
    };
    store.contracts.unshift(contract);
    appendAudit(store, req.authUser!, 'CONTRACT_CREATED', 'Contract', contract.id, `Added contract ${contract.contractNumber} with ${vendor.name}.`);
    saveStore(store);
    res.status(201).json({ contract, snapshot: buildSnapshot(req.authUser!) });
  });

  app.patch('/api/contracts/:id/verify', requireAuth, requireRoles(['admin', 'procurement_manager', 'finance_manager']), (req: AuthedRequest, res) => {
    const store = getStore();
    const contract = store.contracts.find((c) => c.id === req.params.id);
    if (!contract) {
      res.status(404).json({ error: 'Contract not found.' });
      return;
    }
    contract.verifiedByUser = true;
    appendAudit(store, req.authUser!, 'CONTRACT_VERIFIED', 'Contract', contract.id, `Verified extracted terms for ${contract.contractNumber}.`);
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // Sponsor Integrations Toggle
  app.patch('/api/integrations/:id', requireAuth, requireRoles(['admin']), (req: AuthedRequest, res) => {
    const schema = z.object({ enabled: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid integration toggle.' });
      return;
    }
    const store = getStore();
    const item = store.integrations.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Integration adapter not found.' });
      return;
    }
    item.enabled = parsed.data.enabled;
    item.lastCheckedAt = new Date().toISOString();
    appendAudit(store, req.authUser!, 'INTEGRATION_UPDATED', 'IntegrationSetting', item.id, `${item.enabled ? 'Enabled' : 'Disabled'} ${item.name} adapter.`);
    saveStore(store);
    res.json({ snapshot: buildSnapshot(req.authUser!) });
  });

  // AI Route 1: Explainable Vendor Evaluation
  app.post('/api/ai/explain-evaluation', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      prId: z.string().trim().min(1),
      weights: WeightsSchema.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid purchase request ID is required.' });
      return;
    }
    try {
      const store = getStore();
      const pr = store.purchaseRequests.find((p) => p.id === parsed.data.prId);
      if (!pr) {
        res.status(404).json({ error: 'Purchase request not found.' });
        return;
      }
      const prQuotes = store.quotations.filter((q) => q.prId === pr.id);
      if (prQuotes.length === 0) {
        res.status(400).json({ error: 'Add at least one quotation to generate an AI recommendation.' });
        return;
      }
      const activeWeights = parsed.data.weights || store.weights;
      const ranked = evaluateQuotations(prQuotes, store.vendors, activeWeights);
      const { explanation, receipt } = await generateVendorExplanation(pr, ranked, activeWeights);

      store.receipts.unshift(receipt);
      store.recommendations = [
        explanation,
        ...store.recommendations.filter((r) => r.prId !== pr.id),
      ].slice(0, 20);
      appendAudit(
        store,
        req.authUser!,
        'AI_EVALUATION_GENERATED',
        'AIRecommendation',
        explanation.id,
        `Generated explainable ranking for ${pr.code}; top pick: ${explanation.recommendedVendorName} (receipt ${receipt.id}).`
      );
      saveStore(store);
      res.json({ explanation, receipt, snapshot: buildSnapshot(req.authUser!) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'AI explanation request failed.' });
    }
  });

  // AI Route 2: Quotation text / CSV snippet extraction
  app.post('/api/ai/extract-quotation', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({ rawText: z.string().trim().min(10).max(12000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paste quotation text or CSV content (at least 10 characters).' });
      return;
    }
    try {
      const store = getStore();
      const { extracted, receipt } = await extractQuotationFromText(
        parsed.data.rawText,
        store.vendors.map((v) => v.name)
      );
      store.receipts.unshift(receipt);
      saveStore(store);
      res.json({ extracted, receipt, snapshot: buildSnapshot(req.authUser!) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Quotation extraction failed.' });
    }
  });

  // AI Route 3: Contract clause extraction
  app.post('/api/ai/extract-contract', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({ rawText: z.string().trim().min(15).max(15000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paste contract text to extract key clauses.' });
      return;
    }
    try {
      const store = getStore();
      const { extracted, receipt } = await extractContractTermsFromText(parsed.data.rawText);
      store.receipts.unshift(receipt);
      saveStore(store);
      res.json({ extracted, receipt, snapshot: buildSnapshot(req.authUser!) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Contract extraction failed.' });
    }
  });

  // AI Route 4: Procurement Assistant Chat
  app.post('/api/ai/assistant', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      question: z.string().trim().min(2).max(1200),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            content: z.string().max(4000),
          })
        )
        .max(12)
        .default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid procurement question.' });
      return;
    }
    try {
      const store = getStore();
      const rankedByPR = store.purchaseRequests.map((pr) => ({
        prCode: pr.code,
        prTitle: pr.title,
        topRanked: evaluateQuotations(
          store.quotations.filter((q) => q.prId === pr.id),
          store.vendors,
          store.weights
        ),
      }));
      const expiringContracts = store.contracts
        .filter((c) => c.status === 'Expiring Soon')
        .map((c) => ({
          title: c.title,
          vendorName: c.vendorName,
          expiryDate: c.expiryDate,
          value: c.value,
        }));

      const { answer, receipt } = await answerProcurementAssistant(
        parsed.data.question,
        parsed.data.history,
        {
          orgName: store.organization.name,
          currency: store.organization.currency,
          weights: store.weights,
          vendors: store.vendors,
          purchaseRequests: store.purchaseRequests,
          rankedByPR,
          expiringContracts,
        }
      );
      store.receipts.unshift(receipt);
      saveStore(store);
      res.json({ answer, receipt, snapshot: buildSnapshot(req.authUser!) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Assistant query failed.' });
    }
  });

  // Frontend serving (Vite middleware in dev, dist/ static in prod)
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const caps = getGatewayCapabilities();
    console.log(
      `ProcuraAI server listening on http://0.0.0.0:${PORT} (AI mode: ${caps.mode})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start ProcuraAI server:', err);
  process.exit(1);
});
