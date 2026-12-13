import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIExplanationResult,
  ApprovalRecord,
  AuditLog,
  Contract,
  IntegrationSetting,
  Organization,
  PerformanceRecord,
  PruneReceipt,
  PurchaseOrder,
  PurchaseRequest,
  Quotation,
  SafeUser,
  ScoringWeights,
  UserRole,
  Vendor,
} from '../src/shared/types.ts';
import { DEFAULT_WEIGHTS, computeQuotationTotal } from '../src/shared/scoring.ts';

export interface StoredUser extends SafeUser {
  passwordHash: string; // format: salt:derivedKeyHex
}

export interface StoreData {
  organization: Organization;
  users: StoredUser[];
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
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'procura_store.json');

function ensureSafePath(target: string, base: string): string {
  const resolvedBase = path.resolve(base);
  const resolvedTarget = path.resolve(target);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid store file path');
  }
  return resolvedTarget;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function toSafeUser(user: StoredUser): SafeUser {
  const { passwordHash: _omit, ...safe } = user;
  return safe;
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function buildSeedIntegrations(): IntegrationSetting[] {
  const pruneLive = Boolean(process.env.PRUNE_API_KEY && process.env.PRUNE_API_KEY.trim().length > 0);
  const geminiLive = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
  );
  const now = new Date().toISOString();

  return [
    {
      id: 'prune',
      name: 'Prune LLM Gateway',
      category: 'AI Gateway & FinOps',
      description:
        'OpenAI-compatible LLM routing gateway providing semantic caching, PII redaction, token spend tracking, and HMAC-signed decision receipts.',
      status: pruneLive ? 'Connected (Live)' : 'Active (Demo Metering)',
      enabled: true,
      requiresEnvVars: ['PRUNE_API_KEY', 'PRUNE_BASE_URL'],
      docsNote: pruneLive
        ? 'Live Prune gateway endpoint configured via server environment variables.'
        : geminiLive
          ? 'No PRUNE_API_KEY detected. AI calls run directly via Gemini server-side with local PII shielding, semantic caching, and signed demo receipts.'
          : 'Configure GEMINI_API_KEY or PRUNE_API_KEY in server secrets to activate live AI generation.',
      lastCheckedAt: now,
    },
    {
      id: 'adaption',
      name: 'Adaption',
      category: 'Vendor Intelligence Adapter',
      description:
        'Modular adapter slot for external supplier benchmarking, ESG screening, and automated risk intelligence enrichment.',
      status: 'Adapter Ready — Requires Credentials',
      enabled: false,
      requiresEnvVars: ['ADAPTION_API_KEY', 'ADAPTION_ENDPOINT'],
      docsNote:
        'No live Adaption credentials configured. Interface contract defined in /server/ai.ts; verify API schema before enabling.',
      lastCheckedAt: now,
    },
    {
      id: 'argosx',
      name: 'ArgosX',
      category: 'Procurement Security Adapter',
      description:
        'Integration hook for supplier document anomaly verification and procurement security policy auditing.',
      status: 'Adapter Ready — Requires Credentials',
      enabled: false,
      requiresEnvVars: ['ARGOSX_API_KEY', 'ARGOSX_WORKSPACE_ID'],
      docsNote:
        'No live ArgosX endpoint connected. Do not rely on live scan claims until credentials and webhook verification are wired.',
      lastCheckedAt: now,
    },
    {
      id: 'graphify',
      name: 'Graphify',
      category: 'Vendor Relationship Graph',
      description:
        'Interactive supplier-to-category dependency map rendered locally from workspace data, ready for external Graphify sync.',
      status: 'Active (Demo Metering)',
      enabled: true,
      requiresEnvVars: ['GRAPHIFY_API_KEY'],
      docsNote:
        'Local dependency view operates on real vendor/contract records. External Graphify API sync requires verified API access.',
      lastCheckedAt: now,
    },
    {
      id: 'teamski',
      name: 'Teamski',
      category: 'Team Collaboration',
      description:
        'Webhook notification adapter to dispatch purchase request submissions and approval escalations to team channels.',
      status: 'Adapter Ready — Requires Credentials',
      enabled: false,
      requiresEnvVars: ['TEAMSKI_WEBHOOK_URL'],
      docsNote:
        'In-app approval timeline is active. Configure a verified Teamski webhook URL to mirror approval events externally.',
      lastCheckedAt: now,
    },
    {
      id: 'gnani',
      name: 'Gnani.ai',
      category: 'Voice Procurement Queries',
      description:
        'Voice input adapter ready for Gnani.ai ASR credentials. Browser microphone dictation fallback works where supported.',
      status: 'Adapter Ready — Requires Credentials',
      enabled: false,
      requiresEnvVars: ['GNANI_API_KEY', 'GNANI_TOKEN'],
      docsNote:
        'Server speech adapter scaffolded. Verify Gnani.ai speech endpoint access before enabling live audio routing.',
      lastCheckedAt: now,
    },
  ];
}

export function createSeedData(): StoreData {
  const orgId = 'org_bharat_precision';
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000).toISOString().slice(0, 10);

  const organization: Organization = {
    id: orgId,
    name: 'BharatPrecision Industries',
    industry: 'Industrial Manufacturing & Electronics',
    currency: 'INR',
    annualBudget: 48000000,
    country: 'India',
    gstOrTaxId: '21AABCB4829K1Z4',
    onboardingComplete: true,
    createdAt: daysAgo(180),
  };

  const demoPassHash = hashPassword(crypto.randomBytes(24).toString('hex'));

  const users: StoredUser[] = [
    {
      id: 'usr_admin',
      orgId,
      name: 'Priya Sharma',
      email: 'priya.sharma@bharatprecision.demo',
      role: 'admin',
      department: 'Executive Operations',
      avatarUrl: '/src/assets/images/avatar_priya_sharma_1797097711266.jpg',
      createdAt: daysAgo(180),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_manager',
      orgId,
      name: 'Arjun Mehta',
      email: 'arjun.mehta@bharatprecision.demo',
      role: 'procurement_manager',
      department: 'Strategic Sourcing',
      avatarUrl: '/src/assets/images/avatar_arjun_mehta_1797097711614.jpg',
      createdAt: daysAgo(160),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_finance',
      orgId,
      name: 'Ananya Verma',
      email: 'ananya.verma@bharatprecision.demo',
      role: 'finance_manager',
      department: 'Finance & Treasury',
      avatarUrl: '/src/assets/images/avatar_ananya_verma_1797097711008.jpg',
      createdAt: daysAgo(150),
      passwordHash: demoPassHash,
    },
    {
      id: 'usr_approver',
      orgId,
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@bharatprecision.demo',
      role: 'approver',
      department: 'Plant Engineering',
      avatarUrl: '/src/assets/images/avatar_arjun_mehta_1797097711614.jpg',
      createdAt: daysAgo(120),
      passwordHash: demoPassHash,
    },
  ];

  const vendors: Vendor[] = [
    {
      id: 'vnd_kalinga',
      orgId,
      name: 'Kalinga ElectroSystems',
      email: 'sales@kalingaelectro.demo',
      phone: '+91 674 256 8901',
      category: 'Industrial Electronics',
      address: 'Plot 14, Mancheswar Industrial Estate, Bhubaneswar',
      city: 'Bhubaneswar',
      products: ['PLC Control Modules', 'Industrial Servo Drives', 'IoT Sensor Gateways', 'Power Distribution Units'],
      avgQuotedPriceIndex: 0.99,
      qualityRating: 94,
      deliveryReliability: 96,
      orderCompletionRate: 97,
      defectRate: 0.8,
      priceConsistency: 93,
      complianceScore: 95,
      riskLevel: 'Low',
      status: 'Active',
      totalOrders: 42,
      onTimeOrders: 40,
      annualSpend: 9200000,
      documents: [
        { id: 'doc_1', name: 'ISO 9001:2015 Certificate.pdf', type: 'ISO', status: 'Verified', uploadedAt: daysAgo(120), expiryDate: daysAhead(245) },
        { id: 'doc_2', name: 'GST & PAN Registration.pdf', type: 'Tax', status: 'Verified', uploadedAt: daysAgo(120) },
        { id: 'doc_3', name: 'Product Liability Policy.pdf', type: 'Insurance', status: 'Verified', uploadedAt: daysAgo(90), expiryDate: daysAhead(180) },
      ],
      notes: 'Primary strategic partner for automation control hardware. Strong SLA adherence across Odisha and Pune plants.',
      dataQuality: 'Verified',
      isDemoData: true,
      createdAt: daysAgo(240),
      updatedAt: daysAgo(6),
    },
    {
      id: 'vnd_apex_comp',
      orgId,
      name: 'Apex Components India',
      email: 'bids@apexcomponents.demo',
      phone: '+91 22 4091 3340',
      category: 'Industrial Electronics',
      address: 'Unit 8B, MIDC Andheri East, Mumbai',
      city: 'Mumbai',
      products: ['Industrial Servo Drives', 'Relay Panels', 'Control Cabinets', 'Step-Down Transformers'],
      avgQuotedPriceIndex: 0.91,
      qualityRating: 79,
      deliveryReliability: 74,
      orderCompletionRate: 83,
      defectRate: 3.6,
      priceConsistency: 76,
      complianceScore: 72,
      riskLevel: 'Moderate',
      status: 'Active',
      totalOrders: 28,
      onTimeOrders: 21,
      annualSpend: 6400000,
      documents: [
        { id: 'doc_4', name: 'ISO 9001:2015 Draft Renewal.pdf', type: 'ISO', status: 'Expiring', uploadedAt: daysAgo(310), expiryDate: daysAhead(22) },
        { id: 'doc_5', name: 'GST Filing Q3.pdf', type: 'Tax', status: 'Verified', uploadedAt: daysAgo(35) },
      ],
      notes: 'Aggressively priced bids but two late shipments in the past quarter caused assembly hold-ups.',
      dataQuality: 'Verified',
      isDemoData: true,
      createdAt: daysAgo(200),
      updatedAt: daysAgo(12),
    },
    {
      id: 'vnd_deccan_auto',
      orgId,
      name: 'Deccan Precision Tech',
      email: 'enterprise@deccanprecision.demo',
      phone: '+91 40 2784 6120',
      category: 'Industrial Electronics',
      address: 'Sector 4, Hi-Tech Industrial Park, Hyderabad',
      city: 'Hyderabad',
      products: ['Industrial Servo Drives', 'Smart Telemetry Nodes', 'Motion Controllers', 'Precision Encoders'],
      avgQuotedPriceIndex: 1.09,
      qualityRating: 96,
      deliveryReliability: 93,
      orderCompletionRate: 95,
      defectRate: 0.5,
      priceConsistency: 89,
      complianceScore: 92,
      riskLevel: 'Low',
      status: 'Active',
      totalOrders: 19,
      onTimeOrders: 18,
      annualSpend: 5100000,
      documents: [
        { id: 'doc_6', name: 'ISO 14001 & 9001 Bundle.pdf', type: 'ISO', status: 'Verified', uploadedAt: daysAgo(80), expiryDate: daysAhead(300) },
        { id: 'doc_7', name: 'Mutual NDA 2026.pdf', type: 'NDA', status: 'Verified', uploadedAt: daysAgo(80) },
      ],
      notes: 'Highest engineering build quality and extended warranty, typically priced 8–12% above Kalinga.',
      dataQuality: 'Verified',
      isDemoData: true,
      createdAt: daysAgo(170),
      updatedAt: daysAgo(4),
    },
    {
      id: 'vnd_zenith_pack',
      orgId,
      name: 'Zenith EcoPack Solutions',
      email: 'orders@zenithecopack.demo',
      phone: '+91 80 4120 7788',
      category: 'Packaging & Logistics',
      address: 'Peenya Industrial Area Phase II, Bengaluru',
      city: 'Bengaluru',
      products: ['Corrugated Export Crates', 'Recyclable ESD Trays', 'Pallet Stretch Film', 'Custom Foam Inserts'],
      avgQuotedPriceIndex: 0.96,
      qualityRating: 88,
      deliveryReliability: 91,
      orderCompletionRate: 94,
      defectRate: 1.4,
      priceConsistency: 90,
      complianceScore: 91,
      riskLevel: 'Low',
      status: 'Active',
      totalOrders: 54,
      onTimeOrders: 49,
      annualSpend: 4850000,
      documents: [
        { id: 'doc_8', name: 'FSC Sustainability Certificate.pdf', type: 'ESG', status: 'Verified', uploadedAt: daysAgo(60), expiryDate: daysAhead(310) },
      ],
      notes: 'Consistent ESD-safe packaging supply with verified recyclable material sourcing.',
      dataQuality: 'Verified',
      isDemoData: true,
      createdAt: daysAgo(290),
      updatedAt: daysAgo(9),
    },
    {
      id: 'vnd_utkal_metals',
      orgId,
      name: 'Utkal Specialty Alloys',
      email: 'commercial@utkalalloys.demo',
      phone: '+91 661 240 1982',
      category: 'Raw Materials',
      address: 'Rourkela Industrial Corridor, Sundargarh, Odisha',
      city: 'Rourkela',
      products: ['CNC Aluminum Billets', 'Stainless 316L Rods', 'Copper Busbars', 'Powder-Coated Enclosures'],
      avgQuotedPriceIndex: 1.02,
      qualityRating: 91,
      deliveryReliability: 89,
      orderCompletionRate: 92,
      defectRate: 1.1,
      priceConsistency: 82,
      complianceScore: 88,
      riskLevel: 'Low',
      status: 'Active',
      totalOrders: 31,
      onTimeOrders: 28,
      annualSpend: 8300000,
      documents: [
        { id: 'doc_9', name: 'Metallurgical Mill Cert Pack.pdf', type: 'ISO', status: 'Verified', uploadedAt: daysAgo(45), expiryDate: daysAhead(210) },
      ],
      notes: 'Strong regional proximity to Bhubaneswar plant reduces freight transit times.',
      dataQuality: 'Verified',
      isDemoData: true,
      createdAt: daysAgo(260),
      updatedAt: daysAgo(15),
    },
    {
      id: 'vnd_verve_it',
      orgId,
      name: 'Verve Cloud Hardware',
      email: 'quotes@vervecloudhw.demo',
      phone: '+91 124 490 5510',
      category: 'IT & Cloud Hardware',
      address: 'DLF Cyber Park Tower B, Gurugram',
      city: 'Gurugram',
      products: ['Edge Compute Servers', 'Managed PoE Switches', 'Rackmount UPS Units', 'Enterprise Workstations'],
      avgQuotedPriceIndex: 1.01,
      qualityRating: 85,
      deliveryReliability: 81,
      orderCompletionRate: 86,
      defectRate: 2.1,
      priceConsistency: 84,
      complianceScore: 77,
      riskLevel: 'Moderate',
      status: 'Under Review',
      totalOrders: 14,
      onTimeOrders: 11,
      annualSpend: 3900000,
      documents: [
        { id: 'doc_10', name: 'Vendor Security Questionnaire.pdf', type: 'Other', status: 'Pending', uploadedAt: daysAgo(10) },
      ],
      notes: 'Pending SOC 2 addendum before expanding annual hardware commitment.',
      dataQuality: 'Partial',
      isDemoData: true,
      createdAt: daysAgo(110),
      updatedAt: daysAgo(3),
    },
  ];

  const purchaseRequests: PurchaseRequest[] = [
    {
      id: 'pr_servo_2026',
      code: 'PR-2026-041',
      orgId,
      title: 'Q4 Automated Line — 50 Industrial Servo Drives',
      category: 'Industrial Electronics',
      productName: 'Industrial Servo Drive 2.4kW (EtherCAT)',
      quantity: 50,
      unit: 'Units',
      estimatedBudget: 3400000,
      requiredByDate: daysAhead(24),
      department: 'Plant Automation',
      description:
        'Replacement and capacity expansion for Assembly Line 3. Requires IP65 enclosure rating, EtherCAT fieldbus compatibility, minimum 18-month warranty, and on-site commissioning support.',
      requesterName: 'Arjun Mehta',
      requesterRole: 'procurement_manager',
      status: 'Under Review',
      isDemoData: true,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(1),
    },
    {
      id: 'pr_esd_pack',
      code: 'PR-2026-039',
      orgId,
      title: 'ESD-Safe Export Packaging Trays (Annual Lot)',
      category: 'Packaging & Logistics',
      productName: 'Recyclable ESD Thermoformed Tray',
      quantity: 4000,
      unit: 'Trays',
      estimatedBudget: 1650000,
      requiredByDate: daysAhead(32),
      department: 'Logistics & Dispatch',
      description:
        'RoHS-compliant recyclable ESD trays sized for sensor control boards with barcoded outer corrugated export crates.',
      requesterName: 'Priya Sharma',
      requesterRole: 'admin',
      status: 'Submitted',
      isDemoData: true,
      createdAt: daysAgo(9),
      updatedAt: daysAgo(2),
    },
    {
      id: 'pr_edge_servers',
      code: 'PR-2026-034',
      orgId,
      title: 'Factory Floor Edge Telemetry Servers',
      category: 'IT & Cloud Hardware',
      productName: 'Ruggedized Edge Compute Node (64GB RAM)',
      quantity: 12,
      unit: 'Nodes',
      estimatedBudget: 2100000,
      requiredByDate: daysAhead(14),
      department: 'IT Infrastructure',
      description:
        'On-premise telemetry aggregation nodes supporting dual PSU redundancy and 3-year next-business-day swap SLA.',
      requesterName: 'Rohan Kulkarni',
      requesterRole: 'approver',
      status: 'Approved',
      selectedVendorId: 'vnd_kalinga',
      selectedQuotationId: 'qt_edge_kalinga',
      isDemoData: true,
      createdAt: daysAgo(28),
      updatedAt: daysAgo(11),
    },
  ];

  const makeQuote = (
    id: string,
    prId: string,
    vendorId: string,
    vendorName: string,
    productName: string,
    quantity: number,
    unitPrice: number,
    taxPercent: number,
    additionalCharges: number,
    deliveryDays: number,
    warrantyMonths: number,
    paymentTerms: string,
    sourceFile: string,
    missingFields: string[],
    notes: string,
    daysAgoVal: number
  ): Quotation => {
    const { taxAmount, totalValue } = computeQuotationTotal(
      quantity,
      unitPrice,
      taxPercent,
      additionalCharges
    );
    return {
      id,
      orgId,
      prId,
      vendorId,
      vendorName,
      productName,
      quantity,
      unitPrice,
      taxPercent,
      taxAmount,
      additionalCharges,
      totalValue,
      deliveryDays,
      warrantyMonths,
      paymentTerms,
      validityDate: daysAhead(30),
      sourceFile,
      extractionConfidence: missingFields.length === 0 ? 98 : 86,
      verifiedByUser: true,
      missingFields,
      notes,
      createdAt: daysAgo(daysAgoVal),
    };
  };

  const quotations: Quotation[] = [
    // Flagship Demo Scenario: 3 quotations for PR-2026-041 (Servo Drives)
    makeQuote(
      'qt_servo_kalinga',
      'pr_servo_2026',
      'vnd_kalinga',
      'Kalinga ElectroSystems',
      'Industrial Servo Drive 2.4kW (EtherCAT)',
      50,
      53200,
      18,
      28000,
      12,
      24,
      'Net 45',
      'Kalinga_Quote_PR041.pdf',
      [],
      'Includes on-site commissioning for Assembly Line 3 and spare connector kit.',
      4
    ),
    makeQuote(
      'qt_servo_apex',
      'pr_servo_2026',
      'vnd_apex_comp',
      'Apex Components India',
      'Industrial Servo Drive 2.4kW (EtherCAT)',
      50,
      48900,
      18,
      52000,
      26,
      12,
      '50% Advance / Net 15',
      'Apex_Bid_2026_041.csv',
      ['On-site commissioning SLA'],
      'Lowest unit price; freight insurance billed separately. Shorter 12-month warranty.',
      4
    ),
    makeQuote(
      'qt_servo_deccan',
      'pr_servo_2026',
      'vnd_deccan_auto',
      'Deccan Precision Tech',
      'Industrial Servo Drive 2.4kW (EtherCAT)',
      50,
      59500,
      18,
      15000,
      15,
      36,
      'Net 60',
      'Deccan_Enterprise_Proposal_041.pdf',
      [],
      'Premium aerospace-grade thermal housing with 36-month comprehensive replacement warranty.',
      3
    ),
    // Quotations for PR-2026-039 (ESD Packaging)
    makeQuote(
      'qt_esd_zenith',
      'pr_esd_pack',
      'vnd_zenith_pack',
      'Zenith EcoPack Solutions',
      'Recyclable ESD Thermoformed Tray',
      4000,
      340,
      12,
      24000,
      10,
      12,
      'Net 30',
      'Zenith_ESD_2026.csv',
      [],
      'FSC certified outer cartons included at no extra cost.',
      6
    ),
    makeQuote(
      'qt_esd_utkal',
      'pr_esd_pack',
      'vnd_utkal_metals',
      'Utkal Specialty Alloys',
      'Recyclable ESD Thermoformed Tray',
      4000,
      355,
      12,
      18000,
      14,
      12,
      'Net 45',
      'Utkal_Packaging_Partner_Quote.pdf',
      ['RoHS recycle % certificate'],
      'Fulfilled via regional subcontracting partner.',
      5
    ),
    // Quotations for PR-2026-034 (Edge Servers)
    makeQuote(
      'qt_edge_kalinga',
      'pr_edge_servers',
      'vnd_kalinga',
      'Kalinga ElectroSystems',
      'Ruggedized Edge Compute Node (64GB RAM)',
      12,
      141000,
      18,
      22000,
      11,
      36,
      'Net 45',
      'Kalinga_Edge_034.pdf',
      [],
      'Dual redundant PSU and 4-hour response window in Bhubaneswar.',
      22
    ),
    makeQuote(
      'qt_edge_verve',
      'pr_edge_servers',
      'vnd_verve_it',
      'Verve Cloud Hardware',
      'Ruggedized Edge Compute Node (64GB RAM)',
      12,
      134500,
      18,
      46000,
      21,
      24,
      'Net 30',
      'Verve_HW_Bid_034.csv',
      ['SOC 2 security addendum'],
      'Extended freight lead time from Gurugram warehouse.',
      21
    ),
  ];

  const approvals: ApprovalRecord[] = [
    {
      id: 'apr_1',
      orgId,
      prId: 'pr_servo_2026',
      prCode: 'PR-2026-041',
      prTitle: 'Q4 Automated Line — 50 Industrial Servo Drives',
      actorName: 'Arjun Mehta',
      actorRole: 'procurement_manager',
      stage: 'Procurement Review',
      decision: 'Submitted',
      comment: 'Normalized all 3 vendor bids. Kalinga ranks #1 on balanced value; Apex is cheapest upfront but carries delivery and warranty risk.',
      amount: 3166800,
      createdAt: daysAgo(2),
    },
    {
      id: 'apr_2',
      orgId,
      prId: 'pr_edge_servers',
      prCode: 'PR-2026-034',
      prTitle: 'Factory Floor Edge Telemetry Servers',
      actorName: 'Ananya Verma',
      actorRole: 'finance_manager',
      stage: 'Finance Review',
      decision: 'Approved',
      comment: 'Within Q3 CapEx allocation. Kalinga Net 45 terms preserve working capital.',
      selectedVendorName: 'Kalinga ElectroSystems',
      amount: 2018560,
      createdAt: daysAgo(14),
    },
    {
      id: 'apr_3',
      orgId,
      prId: 'pr_edge_servers',
      prCode: 'PR-2026-034',
      prTitle: 'Factory Floor Edge Telemetry Servers',
      actorName: 'Priya Sharma',
      actorRole: 'admin',
      stage: 'Executive Approval',
      decision: 'Approved',
      comment: 'Approved based on 36-month SLA and pending SOC 2 gap on Verve.',
      selectedVendorName: 'Kalinga ElectroSystems',
      amount: 2018560,
      createdAt: daysAgo(11),
    },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po_1',
      poNumber: 'PO-2026-118',
      orgId,
      prId: 'pr_edge_servers',
      prCode: 'PR-2026-034',
      vendorId: 'vnd_kalinga',
      vendorName: 'Kalinga ElectroSystems',
      productName: 'Ruggedized Edge Compute Node (64GB RAM)',
      quantity: 12,
      totalValue: 2018560,
      deliveryDays: 11,
      paymentTerms: 'Net 45',
      status: 'In Transit',
      expectedDeliveryDate: daysAhead(4),
      createdAt: daysAgo(10),
    },
    {
      id: 'po_2',
      poNumber: 'PO-2026-109',
      orgId,
      prId: 'pr_hist_alloys',
      prCode: 'PR-2026-028',
      vendorId: 'vnd_utkal_metals',
      vendorName: 'Utkal Specialty Alloys',
      productName: 'CNC Aluminum Billets 6061-T6',
      quantity: 1200,
      totalValue: 2840000,
      deliveryDays: 9,
      paymentTerms: 'Net 30',
      status: 'Delivered',
      expectedDeliveryDate: daysAgo(3).slice(0, 10),
      createdAt: daysAgo(24),
    },
    {
      id: 'po_3',
      poNumber: 'PO-2026-102',
      orgId,
      prId: 'pr_hist_pack',
      prCode: 'PR-2026-021',
      vendorId: 'vnd_zenith_pack',
      vendorName: 'Zenith EcoPack Solutions',
      productName: 'Corrugated Export Crates (Heavy Duty)',
      quantity: 1500,
      totalValue: 960000,
      deliveryDays: 7,
      paymentTerms: 'Net 30',
      status: 'Completed',
      expectedDeliveryDate: daysAgo(18).slice(0, 10),
      createdAt: daysAgo(38),
    },
  ];

  const contracts: Contract[] = [
    {
      id: 'ctr_1',
      orgId,
      vendorId: 'vnd_kalinga',
      vendorName: 'Kalinga ElectroSystems',
      title: 'Master Automation Hardware Supply Agreement',
      contractNumber: 'MSA-2025-014',
      value: 14500000,
      startDate: '2025-04-01',
      expiryDate: daysAhead(142),
      renewalReminderDays: 60,
      autoRenew: true,
      status: 'Active',
      paymentTerms: 'Net 45',
      keyTerms: [
        'Guaranteed 95% on-time delivery SLA with 1.5% weekly delay rebate',
        'Annual price cap tied to WPI index within ±4% band',
        '24-month replacement warranty on all PLC and servo assemblies',
      ],
      aiExtracted: true,
      verifiedByUser: true,
      createdAt: daysAgo(220),
    },
    {
      id: 'ctr_2',
      orgId,
      vendorId: 'vnd_apex_comp',
      vendorName: 'Apex Components India',
      title: 'Secondary Component Supply Framework',
      contractNumber: 'SCF-2025-088',
      value: 7200000,
      startDate: '2025-01-15',
      expiryDate: daysAhead(24),
      renewalReminderDays: 30,
      autoRenew: false,
      status: 'Expiring Soon',
      paymentTerms: 'Net 30',
      keyTerms: [
        'Non-exclusive sourcing right for relay and cabinet components',
        'Quality rejection threshold capped at 2.0% per quarterly batch',
        'Requires ISO 9001 certificate renewal prior to extension',
      ],
      aiExtracted: true,
      verifiedByUser: true,
      createdAt: daysAgo(300),
    },
    {
      id: 'ctr_3',
      orgId,
      vendorId: 'vnd_zenith_pack',
      vendorName: 'Zenith EcoPack Solutions',
      title: 'Sustainable Packaging & ESD Rate Contract',
      contractNumber: 'PRC-2026-005',
      value: 5400000,
      startDate: '2026-02-01',
      expiryDate: daysAhead(275),
      renewalReminderDays: 45,
      autoRenew: true,
      status: 'Active',
      paymentTerms: 'Net 30',
      keyTerms: [
        'Minimum 75% post-industrial recycled content per crate batch',
        'Emergency 48-hour dispatch buffer for Bhubaneswar plant',
        'Fixed quarterly raw kraft rate review window',
      ],
      aiExtracted: false,
      verifiedByUser: true,
      createdAt: daysAgo(190),
    },
    {
      id: 'ctr_4',
      orgId,
      vendorId: 'vnd_utkal_metals',
      vendorName: 'Utkal Specialty Alloys',
      title: 'Annual Aluminum & Busbar Blanket Order',
      contractNumber: 'BLKT-2025-042',
      value: 9800000,
      startDate: '2025-03-01',
      expiryDate: daysAhead(38),
      renewalReminderDays: 45,
      autoRenew: false,
      status: 'Expiring Soon',
      paymentTerms: 'Net 30',
      keyTerms: [
        'LME-linked monthly surcharge transparency formula',
        'Mill test certificate required with every shipment lot',
        '30-day termination notice for material spec drift',
      ],
      aiExtracted: true,
      verifiedByUser: false,
      createdAt: daysAgo(250),
    },
  ];

  const months = [
    { month: '2026-07', label: 'Jul' },
    { month: '2026-08', label: 'Aug' },
    { month: '2026-09', label: 'Sep' },
    { month: '2026-10', label: 'Oct' },
    { month: '2026-11', label: 'Nov' },
    { month: '2026-12', label: 'Dec' },
  ];

  const performanceRecords: PerformanceRecord[] = [];
  const vendorPerfSeeds: Record<string, { onTime: number[]; completion: number[]; quality: number[]; defect: number[]; spend: number[] }> = {
    vnd_kalinga: {
      onTime: [94, 96, 95, 97, 96, 98],
      completion: [96, 97, 96, 98, 97, 98],
      quality: [92, 93, 94, 94, 95, 94],
      defect: [1.0, 0.9, 0.9, 0.7, 0.8, 0.6],
      spend: [1420000, 1580000, 1490000, 1610000, 1520000, 1580000],
    },
    vnd_apex_comp: {
      onTime: [82, 79, 73, 71, 70, 74],
      completion: [88, 86, 82, 81, 80, 83],
      quality: [83, 81, 79, 78, 77, 79],
      defect: [2.8, 3.1, 3.5, 4.1, 3.9, 3.6],
      spend: [980000, 1120000, 1050000, 1180000, 990000, 1080000],
    },
    vnd_deccan_auto: {
      onTime: [92, 91, 93, 94, 93, 95],
      completion: [94, 95, 94, 96, 95, 96],
      quality: [95, 96, 96, 97, 96, 97],
      defect: [0.6, 0.5, 0.5, 0.4, 0.5, 0.4],
      spend: [760000, 810000, 890000, 840000, 880000, 920000],
    },
    vnd_zenith_pack: {
      onTime: [89, 90, 92, 91, 93, 92],
      completion: [93, 94, 94, 95, 94, 95],
      quality: [86, 87, 88, 89, 88, 89],
      defect: [1.8, 1.6, 1.5, 1.3, 1.4, 1.2],
      spend: [740000, 790000, 810000, 830000, 820000, 860000],
    },
    vnd_utkal_metals: {
      onTime: [88, 87, 90, 88, 91, 90],
      completion: [91, 92, 92, 93, 92, 93],
      quality: [90, 90, 91, 92, 91, 92],
      defect: [1.3, 1.2, 1.1, 1.0, 1.1, 1.0],
      spend: [1310000, 1440000, 1380000, 1410000, 1360000, 1400000],
    },
    vnd_verve_it: {
      onTime: [84, 80, 79, 81, 82, 80],
      completion: [87, 86, 85, 86, 87, 86],
      quality: [84, 85, 85, 86, 84, 85],
      defect: [2.2, 2.3, 2.1, 2.0, 2.2, 2.0],
      spend: [590000, 620000, 680000, 650000, 660000, 700000],
    },
  };

  for (const v of vendors) {
    const s = vendorPerfSeeds[v.id];
    if (!s) continue;
    months.forEach((m, idx) => {
      performanceRecords.push({
        id: `perf_${v.id}_${idx}`,
        orgId,
        vendorId: v.id,
        vendorName: v.name,
        month: m.month,
        label: m.label,
        onTimeDelivery: s.onTime[idx],
        orderCompletion: s.completion[idx],
        qualityScore: s.quality[idx],
        defectRate: s.defect[idx],
        spend: s.spend[idx],
        priceVariance: Number(((idx % 3 === 0 ? -1.2 : 1.4) + (v.defectRate > 2 ? 2.1 : -0.4)).toFixed(1)),
      });
    });
  }

  const auditLogs: AuditLog[] = [
    {
      id: 'aud_1',
      orgId,
      actorName: 'Arjun Mehta',
      actorRole: 'procurement_manager',
      action: 'QUOTATIONS_NORMALIZED',
      entityType: 'PurchaseRequest',
      entityId: 'pr_servo_2026',
      summary: 'Normalized 3 vendor quotations for PR-2026-041 (Industrial Servo Drives).',
      createdAt: daysAgo(3),
    },
    {
      id: 'aud_2',
      orgId,
      actorName: 'Priya Sharma',
      actorRole: 'admin',
      action: 'PO_ISSUED',
      entityType: 'PurchaseOrder',
      entityId: 'po_1',
      summary: 'Issued PO-2026-118 to Kalinga ElectroSystems for ₹20,18,560.',
      createdAt: daysAgo(10),
    },
    {
      id: 'aud_3',
      orgId,
      actorName: 'Ananya Verma',
      actorRole: 'finance_manager',
      action: 'APPROVAL_GRANTED',
      entityType: 'PurchaseRequest',
      entityId: 'pr_edge_servers',
      summary: 'Approved finance stage for PR-2026-034 citing Net 45 terms.',
      createdAt: daysAgo(14),
    },
    {
      id: 'aud_4',
      orgId,
      actorName: 'Priya Sharma',
      actorRole: 'admin',
      action: 'CONTRACT_FLAGGED',
      entityType: 'Contract',
      entityId: 'ctr_2',
      summary: 'Renewal reminder triggered for Apex Components India (SCF-2025-088).',
      createdAt: daysAgo(1),
    },
  ];

  const receipts: PruneReceipt[] = [];

  return {
    organization,
    users,
    weights: { ...DEFAULT_WEIGHTS },
    vendors,
    purchaseRequests,
    quotations,
    approvals,
    purchaseOrders,
    contracts,
    performanceRecords,
    recommendations: [],
    auditLogs,
    receipts,
    integrations: buildSeedIntegrations(),
  };
}

let cachedStore: StoreData | null = null;

export function getStore(): StoreData {
  if (cachedStore) return cachedStore;
  try {
    const safePath = ensureSafePath(STORE_PATH, DATA_DIR);
    if (fs.existsSync(safePath)) {
      const raw = fs.readFileSync(safePath, 'utf-8');
      const parsed = JSON.parse(raw) as StoreData;
      // Always refresh environment-derived integration statuses on load
      const freshIntegrations = buildSeedIntegrations();
      parsed.integrations = freshIntegrations.map((fresh) => {
        const existing = parsed.integrations?.find((i) => i.id === fresh.id);
        return {
          ...fresh,
          enabled: fresh.id === 'prune' || fresh.id === 'graphify' ? true : (existing?.enabled ?? fresh.enabled),
        };
      });
      cachedStore = parsed;
      return cachedStore;
    }
  } catch (err) {
    console.warn('Could not read persisted store, initializing seed data:', (err as Error).message);
  }
  cachedStore = createSeedData();
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(data: StoreData): void {
  cachedStore = data;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const safePath = ensureSafePath(STORE_PATH, DATA_DIR);
    const tmpPath = ensureSafePath(path.resolve(DATA_DIR, 'procura_store.json.tmp'), DATA_DIR);
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, safePath);
  } catch (err) {
    console.warn('Failed to persist store file:', (err as Error).message);
  }
}

export function resetDemoStore(): StoreData {
  const seed = createSeedData();
  saveStore(seed);
  return seed;
}

export function appendAudit(
  store: StoreData,
  actor: SafeUser,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): void {
  store.auditLogs.unshift({
    id: generateId('aud'),
    orgId: store.organization.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    summary,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 200) {
    store.auditLogs = store.auditLogs.slice(0, 200);
  }
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  procurement_manager: 'Procurement Manager',
  finance_manager: 'Finance Manager',
  approver: 'Approver',
};
