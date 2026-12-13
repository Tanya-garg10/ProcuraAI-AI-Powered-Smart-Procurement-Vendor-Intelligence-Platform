export type UserRole = 'admin' | 'procurement_manager' | 'finance_manager' | 'approver';

export interface Organization {
  id: string;
  name: string;
  industry: string;
  currency: 'INR' | 'USD' | 'EUR';
  annualBudget: number;
  country: string;
  gstOrTaxId: string;
  onboardingComplete: boolean;
  createdAt: string;
}

export interface SafeUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  avatarUrl: string;
  createdAt: string;
}

export type VendorStatus = 'Active' | 'Under Review' | 'Onboarding' | 'Suspended';

export interface ComplianceDoc {
  id: string;
  name: string;
  type: 'ISO' | 'Tax' | 'Insurance' | 'ESG' | 'NDA' | 'Other';
  status: 'Verified' | 'Pending' | 'Expiring';
  uploadedAt: string;
  expiryDate?: string;
}

export interface Vendor {
  id: string;
  orgId: string;
  name: string;
  email: string;
  phone: string;
  category: string;
  address: string;
  city: string;
  products: string[];
  avgQuotedPriceIndex: number; // relative index 1.0 = market avg
  qualityRating: number; // 0-100
  deliveryReliability: number; // 0-100 (%)
  orderCompletionRate: number; // 0-100 (%)
  defectRate: number; // % (lower is better)
  priceConsistency: number; // 0-100
  complianceScore: number; // 0-100
  riskLevel: 'Low' | 'Moderate' | 'High';
  status: VendorStatus;
  totalOrders: number;
  onTimeOrders: number;
  annualSpend: number;
  documents: ComplianceDoc[];
  notes: string;
  dataQuality: 'Verified' | 'Partial' | 'Estimated';
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PRStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Finance Approved'
  | 'Approved'
  | 'Rejected'
  | 'PO Issued';

export interface PurchaseRequest {
  id: string;
  code: string;
  orgId: string;
  title: string;
  category: string;
  productName: string;
  quantity: number;
  unit: string;
  estimatedBudget: number;
  requiredByDate: string;
  department: string;
  description: string;
  requesterName: string;
  requesterRole: UserRole;
  status: PRStatus;
  selectedVendorId?: string;
  selectedQuotationId?: string;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Quotation {
  id: string;
  orgId: string;
  prId: string;
  vendorId: string;
  vendorName: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  taxPercent: number;
  taxAmount: number;
  additionalCharges: number;
  totalValue: number;
  deliveryDays: number;
  warrantyMonths: number;
  paymentTerms: string;
  validityDate: string;
  sourceFile?: string;
  extractionConfidence?: number; // 0-100 if parsed from document/CSV
  verifiedByUser: boolean;
  missingFields: string[];
  notes: string;
  createdAt: string;
}

export interface ScoringWeights {
  price: number; // default 30
  quality: number; // default 25
  delivery: number; // default 20
  history: number; // default 15
  compliance: number; // default 10
}

export interface ScoreBreakdown {
  priceScore: number;
  qualityScore: number;
  deliveryScore: number;
  historyScore: number;
  complianceScore: number;
  totalScore: number;
}

export type QuoteBadge =
  | 'Best Overall Value'
  | 'Lowest Quotation'
  | 'Fastest Delivery'
  | 'Best Quality';

export interface RankedVendorResult {
  vendorId: string;
  vendorName: string;
  quotationId: string;
  category: string;
  rank: number;
  totalValue: number;
  unitPrice: number;
  deliveryDays: number;
  warrantyMonths: number;
  paymentTerms: string;
  qualityRating: number;
  deliveryReliability: number;
  orderCompletionRate: number;
  complianceScore: number;
  riskLevel: 'Low' | 'Moderate' | 'High';
  breakdown: ScoreBreakdown;
  highlights: QuoteBadge[];
  savingsVsHighest: number;
  savingsVsAverage: number;
  dataQuality: 'Verified' | 'Partial' | 'Estimated';
  missingFields: string[];
  strengths: string[];
  weaknesses: string[];
  riskIndicators: string[];
}

export interface WhatIfOverride {
  unitPrice?: number;
  deliveryDays?: number;
  qualityRating?: number;
  deliveryReliability?: number;
}

export interface AIExplanationResult {
  id: string;
  prId: string;
  recommendedVendorId: string;
  recommendedVendorName: string;
  headline: string;
  executiveSummary: string;
  vendorRationales: {
    vendorId: string;
    vendorName: string;
    verdict: string;
    strengths: string[];
    weaknesses: string[];
    riskNote: string;
  }[];
  dataCaveats: string[];
  modelUsed: string;
  provider: 'prune' | 'gemini';
  receiptId: string;
  cacheHit: boolean;
  generatedAt: string;
}

export interface ApprovalRecord {
  id: string;
  orgId: string;
  prId: string;
  prCode: string;
  prTitle: string;
  actorName: string;
  actorRole: UserRole;
  stage: 'Procurement Review' | 'Finance Review' | 'Executive Approval';
  decision: 'Approved' | 'Rejected' | 'Requested Changes' | 'Submitted';
  comment: string;
  selectedVendorName?: string;
  amount: number;
  createdAt: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  orgId: string;
  prId: string;
  prCode: string;
  vendorId: string;
  vendorName: string;
  productName: string;
  quantity: number;
  totalValue: number;
  deliveryDays: number;
  paymentTerms: string;
  status: 'Issued' | 'Acknowledged' | 'In Transit' | 'Delivered' | 'Completed';
  expectedDeliveryDate: string;
  createdAt: string;
}

export type ContractStatus = 'Active' | 'Expiring Soon' | 'Draft' | 'Expired' | 'Renewed';

export interface Contract {
  id: string;
  orgId: string;
  vendorId: string;
  vendorName: string;
  title: string;
  contractNumber: string;
  value: number;
  startDate: string;
  expiryDate: string;
  renewalReminderDays: number;
  autoRenew: boolean;
  status: ContractStatus;
  paymentTerms: string;
  keyTerms: string[];
  aiExtracted: boolean;
  verifiedByUser: boolean;
  createdAt: string;
}

export interface PerformanceRecord {
  id: string;
  orgId: string;
  vendorId: string;
  vendorName: string;
  month: string; // e.g., "2026-07"
  label: string; // e.g., "Jul"
  onTimeDelivery: number;
  orderCompletion: number;
  qualityScore: number;
  defectRate: number;
  spend: number;
  priceVariance: number;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface PruneReceipt {
  id: string;
  provider: 'prune' | 'gemini';
  gatewayMode: 'live-prune' | 'gemini-direct-metered';
  endpoint: string;
  model: string;
  task: string;
  promptTokensEst: number;
  completionTokensEst: number;
  estimatedCostUsd: number;
  cacheHit: boolean;
  piiRedactedCount: number;
  latencyMs: number;
  signature: string;
  createdAt: string;
}

export interface IntegrationSetting {
  id: 'prune' | 'adaption' | 'argosx' | 'graphify' | 'teamski' | 'gnani';
  name: string;
  category: string;
  description: string;
  status: 'Connected (Live)' | 'Active (Demo Metering)' | 'Adapter Ready — Requires Credentials';
  enabled: boolean;
  requiresEnvVars: string[];
  docsNote: string;
  lastCheckedAt: string;
}

export interface DashboardSummary {
  totalVendors: number;
  activeSuppliers: number;
  pendingRequests: number;
  totalExpenditure: number;
  avgPerformanceScore: number;
  potentialSavings: number;
  expiringContracts: number;
  monthlySpend: { month: string; spend: number; savings: number; budget: number }[];
  vendorScores: { name: string; score: number; quality: number; onTime: number }[];
  categorySpend: { category: string; value: number }[];
}

export interface WorkspaceSnapshot {
  organization: Organization;
  user: SafeUser;
  weights: ScoringWeights;
  vendors: Vendor[];
  purchaseRequests: PurchaseRequest[];
  quotations: Quotation[];
  approvals: ApprovalRecord[];
  purchaseOrders: PurchaseOrder[];
  contracts: Contract[];
  performanceRecords: PerformanceRecord[];
  recommendations: AIExplanationResult[];
  auditLogs: AuditLog[];
  receipts: PruneReceipt[];
  integrations: IntegrationSetting[];
  gatewayStatus: {
    pruneConfigured: boolean;
    geminiConfigured: boolean;
    mode: 'live-prune' | 'gemini-direct-metered' | 'unconfigured';
    totalSpendUsd: number;
    cacheHits: number;
    totalRequests: number;
    piiItemsShielded: number;
  };
}
