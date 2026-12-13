import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  AIExplanationResult,
  PruneReceipt,
  PurchaseRequest,
  RankedVendorResult,
  ScoringWeights,
  Vendor,
} from '../src/shared/types.ts';
import { generateId } from './store.ts';

const RECEIPT_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const MODEL_NAME = process.env.GEMINI_MODEL?.trim() || 'gemini-flash-latest';

interface CacheEntry {
  value: string;
  createdAt: number;
  estimatedCostUsd: number;
}

const semanticCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

export function getGatewayCapabilities() {
  const pruneConfigured = Boolean(process.env.PRUNE_API_KEY?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const mode: 'live-prune' | 'gemini-direct-metered' | 'unconfigured' = pruneConfigured
    ? 'live-prune'
    : geminiConfigured
      ? 'gemini-direct-metered'
      : 'unconfigured';
  return { pruneConfigured, geminiConfigured, mode };
}

/**
 * PII shielding before prompts leave the server toward any LLM gateway.
 * Redacts emails, phone numbers, GSTIN/tax identifiers, and long digit runs.
 */
export function redactPII(input: string): { sanitized: string; count: number } {
  let count = 0;
  let sanitized = input;

  const patterns = [
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, // email
    /\+?\d[\d\s\-()]{8,16}\d/g, // phone
    /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, // GSTIN
    /\b[A-Z]{5}\d{4}[A-Z]\b/g, // PAN
  ];

  for (const regex of patterns) {
    sanitized = sanitized.replace(regex, (match) => {
      // Avoid masking simple prices or dates
      if (match.startsWith('202') && match.includes('-')) return match;
      count += 1;
      return '[REDACTED_PII]';
    });
  }

  return { sanitized, count };
}

function signReceipt(payload: string): string {
  return crypto.createHmac('sha256', RECEIPT_SECRET).update(payload).digest('hex').slice(0, 24);
}

interface GatewayCallOptions {
  task: string;
  systemInstruction: string;
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  bypassCache?: boolean;
}

interface GatewayCallResult {
  text: string;
  receipt: PruneReceipt;
}

export async function runThroughGateway(opts: GatewayCallOptions): Promise<GatewayCallResult> {
  const startedAt = Date.now();
  const { sanitized: cleanPrompt, count: piiCount } = redactPII(opts.prompt);
  const { sanitized: cleanSystem, count: sysPiiCount } = redactPII(opts.systemInstruction);
  const totalPiiRedacted = piiCount + sysPiiCount;

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${opts.task}::${cleanSystem}::${cleanPrompt}::${JSON.stringify(opts.jsonSchema || null)}`)
    .digest('hex');

  const caps = getGatewayCapabilities();
  const existing = !opts.bypassCache ? semanticCache.get(cacheKey) : undefined;
  if (existing && Date.now() - existing.createdAt < CACHE_TTL_MS) {
    const receiptId = generateId('rcp');
    const latencyMs = Math.max(4, Date.now() - startedAt);
    const provider: 'prune' | 'gemini' = caps.pruneConfigured ? 'prune' : 'gemini';
    const payload = `${receiptId}|${provider}|${opts.task}|cache|0|${latencyMs}`;
    const receipt: PruneReceipt = {
      id: receiptId,
      provider,
      gatewayMode: caps.pruneConfigured ? 'live-prune' : 'gemini-direct-metered',
      endpoint: caps.pruneConfigured
        ? (process.env.PRUNE_BASE_URL || 'https://api.prune.ai/v1')
        : 'gemini-server-side',
      model: MODEL_NAME,
      task: opts.task,
      promptTokensEst: Math.ceil((cleanPrompt.length + cleanSystem.length) / 4),
      completionTokensEst: Math.ceil(existing.value.length / 4),
      estimatedCostUsd: 0,
      cacheHit: true,
      piiRedactedCount: totalPiiRedacted,
      latencyMs,
      signature: signReceipt(payload),
      createdAt: new Date().toISOString(),
    };
    return { text: existing.value, receipt };
  }

  let outputText = '';
  let provider: 'prune' | 'gemini' = 'gemini';
  let endpoint = 'gemini-server-side';
  let modelUsed = MODEL_NAME;

  // 1. Live Prune LLM Gateway (OpenAI-compatible endpoint) if PRUNE_API_KEY is configured
  let usePrune = caps.pruneConfigured;
  if (usePrune) {
    try {
      const baseUrl = (process.env.PRUNE_BASE_URL || 'https://api.prune.ai/v1').replace(/\/+$/, '');
      endpoint = `${baseUrl}/chat/completions`;
      provider = 'prune';

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.PRUNE_API_KEY!.trim()}`,
        },
        body: JSON.stringify({
          model: process.env.PRUNE_MODEL || MODEL_NAME,
          messages: [
            { role: 'system', content: cleanSystem },
            { role: 'user', content: cleanPrompt },
          ],
          ...(opts.jsonSchema ? { response_format: { type: 'json_object' } } : {}),
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'Prune gateway request failed');
        throw new Error(`Prune Gateway HTTP ${resp.status}: ${errText.slice(0, 200)}`);
      }

      const data = (await resp.json()) as {
        model?: string;
        choices?: { message?: { content?: string } }[];
      };
      outputText = data.choices?.[0]?.message?.content?.trim() || '';
      if (data.model) modelUsed = data.model;
      if (!outputText) throw new Error('Prune Gateway returned an empty response.');
    } catch (err) {
      // Fall back to direct Gemini when Prune fails and a Gemini key is available.
      if (!caps.geminiConfigured) throw err;
      console.warn('Prune gateway failed, falling back to Gemini:', (err as Error).message);
      usePrune = false;
      provider = 'gemini';
      endpoint = 'gemini-server-side';
      modelUsed = MODEL_NAME;
      outputText = '';
    }
  }

  if (!usePrune) {
    // 2. Direct server-side Gemini API (@google/genai) with local gateway metering & receipts
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error(
        'AI provider is not configured. Add GEMINI_API_KEY (or PRUNE_API_KEY) in Settings > Secrets to enable live AI generation.'
      );
    }
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: cleanPrompt,
      config: {
        systemInstruction: cleanSystem,
        ...(opts.jsonSchema
          ? {
            responseMimeType: 'application/json',
            responseSchema: opts.jsonSchema,
          }
          : {}),
      },
    });
    outputText = (response.text || '').trim();
  }

  if (!outputText) {
    throw new Error('The AI provider returned an empty response. Please try again.');
  }

  const promptTokensEst = Math.ceil((cleanPrompt.length + cleanSystem.length) / 4);
  const completionTokensEst = Math.ceil(outputText.length / 4);
  const estimatedCostUsd = Number(
    ((promptTokensEst * 0.0000003) + (completionTokensEst * 0.0000012)).toFixed(6)
  );
  const latencyMs = Date.now() - startedAt;

  semanticCache.set(cacheKey, {
    value: outputText,
    createdAt: Date.now(),
    estimatedCostUsd,
  });

  const receiptId = generateId('rcp');
  const payload = `${receiptId}|${provider}|${opts.task}|live|${estimatedCostUsd}|${latencyMs}`;
  const receipt: PruneReceipt = {
    id: receiptId,
    provider,
    gatewayMode: provider === 'prune' ? 'live-prune' : 'gemini-direct-metered',
    endpoint,
    model: modelUsed,
    task: opts.task,
    promptTokensEst,
    completionTokensEst,
    estimatedCostUsd,
    cacheHit: false,
    piiRedactedCount: totalPiiRedacted,
    latencyMs,
    signature: signReceipt(payload),
    createdAt: new Date().toISOString(),
  };

  return { text: outputText, receipt };
}

export async function generateVendorExplanation(
  pr: PurchaseRequest,
  ranked: RankedVendorResult[],
  weights: ScoringWeights
): Promise<{ explanation: AIExplanationResult; receipt: PruneReceipt }> {
  const top = ranked[0];
  const compactData = ranked.map((r) => ({
    rank: r.rank,
    vendorId: r.vendorId,
    vendorName: r.vendorName,
    totalScore: r.breakdown.totalScore,
    priceScore: r.breakdown.priceScore,
    qualityScore: r.breakdown.qualityScore,
    deliveryScore: r.breakdown.deliveryScore,
    historyScore: r.breakdown.historyScore,
    complianceScore: r.breakdown.complianceScore,
    totalValue: r.totalValue,
    deliveryDays: r.deliveryDays,
    warrantyMonths: r.warrantyMonths,
    paymentTerms: r.paymentTerms,
    riskLevel: r.riskLevel,
    highlights: r.highlights,
    savingsVsHighest: r.savingsVsHighest,
    missingFields: r.missingFields,
    dataQuality: r.dataQuality,
  }));

  const schema = {
    type: Type.OBJECT,
    properties: {
      headline: { type: Type.STRING },
      executiveSummary: { type: Type.STRING },
      vendorRationales: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            vendorId: { type: Type.STRING },
            vendorName: { type: Type.STRING },
            verdict: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            riskNote: { type: Type.STRING },
          },
        },
      },
      dataCaveats: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
  };

  const { text, receipt } = await runThroughGateway({
    task: 'vendor_evaluation_explanation',
    systemInstruction:
      'You are ProcuraAI, an enterprise procurement decision analyst. Explain the deterministic scoring results provided to you clearly, concisely, and objectively. NEVER invent vendor scores, prices, or records that are not in the supplied JSON. Explicitly highlight missing or estimated fields. Return strict JSON matching the requested schema.',
    prompt: `Purchase Request: ${pr.code} — ${pr.title} (Budget: ${pr.estimatedBudget}, Qty: ${pr.quantity} ${pr.unit}).
Active Scoring Weights: Price ${weights.price}%, Quality ${weights.quality}%, Delivery ${weights.delivery}%, Historical Performance ${weights.history}%, Compliance & Risk ${weights.compliance}%.
Deterministic Ranked Results (source of truth):
${JSON.stringify(compactData, null, 2)}

Write:
1. A crisp 1-sentence headline naming the #1 recommended vendor (${top.vendorName}) and why balanced value wins over price alone.
2. A 2-3 sentence executive summary comparing the top vendor against alternatives with exact numeric differences.
3. Concise rationales for every ranked vendor (use the exact vendorId and vendorName).
4. Any missing data or compliance caveats.`,
    jsonSchema: schema,
  });

  const parsed = JSON.parse(text) as {
    headline?: string;
    executiveSummary?: string;
    vendorRationales?: AIExplanationResult['vendorRationales'];
    dataCaveats?: string[];
  };

  const explanation: AIExplanationResult = {
    id: generateId('exp'),
    prId: pr.id,
    recommendedVendorId: top.vendorId,
    recommendedVendorName: top.vendorName,
    headline: parsed.headline || `${top.vendorName} leads overall value at ${top.breakdown.totalScore}/100`,
    executiveSummary: parsed.executiveSummary || '',
    vendorRationales: Array.isArray(parsed.vendorRationales) ? parsed.vendorRationales : [],
    dataCaveats: Array.isArray(parsed.dataCaveats) ? parsed.dataCaveats : [],
    modelUsed: receipt.model,
    provider: receipt.provider,
    receiptId: receipt.id,
    cacheHit: receipt.cacheHit,
    generatedAt: new Date().toISOString(),
  };

  return { explanation, receipt };
}

export async function extractQuotationFromText(rawText: string, vendorNames: string[]): Promise<{
  extracted: {
    vendorName: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    taxPercent: number;
    additionalCharges: number;
    deliveryDays: number;
    warrantyMonths: number;
    paymentTerms: string;
    missingFields: string[];
    notes: string;
  };
  receipt: PruneReceipt;
}> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      vendorName: { type: Type.STRING },
      productName: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      unitPrice: { type: Type.NUMBER },
      taxPercent: { type: Type.NUMBER },
      additionalCharges: { type: Type.NUMBER },
      deliveryDays: { type: Type.NUMBER },
      warrantyMonths: { type: Type.NUMBER },
      paymentTerms: { type: Type.STRING },
      missingFields: { type: Type.ARRAY, items: { type: Type.STRING } },
      notes: { type: Type.STRING },
    },
  };

  const { text, receipt } = await runThroughGateway({
    task: 'quotation_extraction',
    systemInstruction:
      'Extract structured procurement quotation fields from pasted quote text, email snippets, or CSV lines. List any field that was not explicitly present in missingFields (do not guess silently). Return strict JSON.',
    prompt: `Known vendors in workspace: ${vendorNames.join(', ')}.
Raw quotation document text:
${rawText.slice(0, 6000)}`,
    jsonSchema: schema,
  });

  const parsed = JSON.parse(text) as {
    vendorName?: string;
    productName?: string;
    quantity?: number;
    unitPrice?: number;
    taxPercent?: number;
    additionalCharges?: number;
    deliveryDays?: number;
    warrantyMonths?: number;
    paymentTerms?: string;
    missingFields?: string[];
    notes?: string;
  };

  return {
    extracted: {
      vendorName: parsed.vendorName || '',
      productName: parsed.productName || '',
      quantity: Number(parsed.quantity) || 1,
      unitPrice: Number(parsed.unitPrice) || 0,
      taxPercent: Number(parsed.taxPercent) || 0,
      additionalCharges: Number(parsed.additionalCharges) || 0,
      deliveryDays: Number(parsed.deliveryDays) || 14,
      warrantyMonths: Number(parsed.warrantyMonths) || 12,
      paymentTerms: parsed.paymentTerms || 'Net 30',
      missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
      notes: parsed.notes || '',
    },
    receipt,
  };
}

export async function extractContractTermsFromText(rawText: string): Promise<{
  extracted: {
    title: string;
    vendorName: string;
    value: number;
    startDate: string;
    expiryDate: string;
    paymentTerms: string;
    keyTerms: string[];
  };
  receipt: PruneReceipt;
}> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      vendorName: { type: Type.STRING },
      value: { type: Type.NUMBER },
      startDate: { type: Type.STRING },
      expiryDate: { type: Type.STRING },
      paymentTerms: { type: Type.STRING },
      keyTerms: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
  };

  const { text, receipt } = await runThroughGateway({
    task: 'contract_extraction',
    systemInstruction:
      'Extract key procurement contract metadata and concise SLA/renewal/liability bullet clauses from contract text. Dates must use YYYY-MM-DD when identifiable. Return strict JSON.',
    prompt: `Contract text:\n${rawText.slice(0, 8000)}`,
    jsonSchema: schema,
  });

  const parsed = JSON.parse(text) as {
    title?: string;
    vendorName?: string;
    value?: number;
    startDate?: string;
    expiryDate?: string;
    paymentTerms?: string;
    keyTerms?: string[];
  };

  return {
    extracted: {
      title: parsed.title || 'Supplier Agreement',
      vendorName: parsed.vendorName || '',
      value: Number(parsed.value) || 0,
      startDate: parsed.startDate || '',
      expiryDate: parsed.expiryDate || '',
      paymentTerms: parsed.paymentTerms || 'Net 30',
      keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms.slice(0, 6) : [],
    },
    receipt,
  };
}

export async function answerProcurementAssistant(
  question: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  contextSummary: {
    orgName: string;
    currency: string;
    weights: ScoringWeights;
    vendors: Vendor[];
    purchaseRequests: PurchaseRequest[];
    rankedByPR: { prCode: string; prTitle: string; topRanked: RankedVendorResult[] }[];
    expiringContracts: { title: string; vendorName: string; expiryDate: string; value: number }[];
  }
): Promise<{ answer: string; receipt: PruneReceipt }> {
  const vendorDigest = contextSummary.vendors.map((v) => ({
    name: v.name,
    category: v.category,
    status: v.status,
    qualityRating: v.qualityRating,
    deliveryReliability: v.deliveryReliability,
    orderCompletionRate: v.orderCompletionRate,
    defectRate: v.defectRate,
    complianceScore: v.complianceScore,
    riskLevel: v.riskLevel,
    annualSpend: v.annualSpend,
  }));

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Manager' : 'ProcuraAI'}: ${m.content}`)
    .join('\n');

  const { text, receipt } = await runThroughGateway({
    task: 'procurement_assistant_qa',
    systemInstruction:
      'You are ProcuraAI Procurement Assistant for enterprise sourcing teams. Answer strictly using the live workspace JSON provided below. Cite concrete figures, vendor names, scores, and savings. If a fact is absent from the data, clearly state it is not recorded in the workspace. Keep answers concise, structured with clean plain-text bullets where helpful, and avoid markdown fluff or robotic headers.',
    prompt: `Organization: ${contextSummary.orgName} (Currency: ${contextSummary.currency})
Active Evaluation Weights: Price ${contextSummary.weights.price}%, Quality ${contextSummary.weights.quality}%, Delivery ${contextSummary.weights.delivery}%, History ${contextSummary.weights.history}%, Compliance ${contextSummary.weights.compliance}%.

Vendors:
${JSON.stringify(vendorDigest)}

Evaluated Purchase Requests:
${JSON.stringify(
      contextSummary.rankedByPR.map((item) => ({
        prCode: item.prCode,
        prTitle: item.prTitle,
        rankings: item.topRanked.map((r) => ({
          rank: r.rank,
          vendor: r.vendorName,
          totalScore: r.breakdown.totalScore,
          totalValue: r.totalValue,
          deliveryDays: r.deliveryDays,
          warrantyMonths: r.warrantyMonths,
          riskLevel: r.riskLevel,
          savingsVsHighest: r.savingsVsHighest,
          highlights: r.highlights,
        })),
      }))
    )}

Expiring Contracts:
${JSON.stringify(contextSummary.expiringContracts)}

Conversation History:
${recentHistory}

Current Question: ${question}`,
  });

  return { answer: text, receipt };
}
