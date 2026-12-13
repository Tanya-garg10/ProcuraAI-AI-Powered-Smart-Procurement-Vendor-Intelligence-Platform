import type {
  AIExplanationResult,
  Organization,
  PruneReceipt,
  ScoringWeights,
  UserRole,
  WorkspaceSnapshot,
} from '../shared/types.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`);
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  demoLogin: (role: UserRole) =>
    request<{ token: string; snapshot: WorkspaceSnapshot }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; snapshot: WorkspaceSnapshot }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    department?: string;
    orgName?: string;
  }) =>
    request<{ token: string; snapshot: WorkspaceSnapshot }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchWorkspace: () => request<WorkspaceSnapshot>('/api/workspace'),

  resetDemo: () =>
    request<{ token: string; snapshot: WorkspaceSnapshot }>('/api/workspace/reset-demo', {
      method: 'POST',
    }),

  updateOrganization: (payload: Partial<Organization>) =>
    request<WorkspaceSnapshot>('/api/organization', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createVendor: (payload: Record<string, unknown>) =>
    request<{ snapshot: WorkspaceSnapshot }>('/api/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateVendor: (id: string, payload: Record<string, unknown>) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  addVendorDoc: (id: string, payload: { name: string; type: string; expiryDate?: string }) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/vendors/${id}/documents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createPR: (payload: Record<string, unknown>) =>
    request<{ pr: { id: string; code: string }; snapshot: WorkspaceSnapshot }>('/api/purchase-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createQuotation: (payload: Record<string, unknown>) =>
    request<{ snapshot: WorkspaceSnapshot }>('/api/quotations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteQuotation: (id: string) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/quotations/${id}`, {
      method: 'DELETE',
    }),

  updateWeights: (weights: ScoringWeights) =>
    request<{ snapshot: WorkspaceSnapshot }>('/api/weights', {
      method: 'PUT',
      body: JSON.stringify(weights),
    }),

  submitDecision: (
    prId: string,
    payload: {
      decision: 'Approved' | 'Rejected' | 'Requested Changes';
      comment: string;
      selectedVendorId?: string;
      selectedQuotationId?: string;
      issuePo?: boolean;
    }
  ) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/purchase-requests/${prId}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePOStatus: (poId: string, status: string) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/purchase-orders/${poId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  createContract: (payload: Record<string, unknown>) =>
    request<{ snapshot: WorkspaceSnapshot }>('/api/contracts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyContract: (contractId: string) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/contracts/${contractId}/verify`, {
      method: 'PATCH',
    }),

  toggleIntegration: (id: string, enabled: boolean) =>
    request<{ snapshot: WorkspaceSnapshot }>(`/api/integrations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),

  explainEvaluation: (prId: string, weights?: ScoringWeights) =>
    request<{
      explanation: AIExplanationResult;
      receipt: PruneReceipt;
      snapshot: WorkspaceSnapshot;
    }>('/api/ai/explain-evaluation', {
      method: 'POST',
      body: JSON.stringify({ prId, weights }),
    }),

  extractQuotation: (rawText: string) =>
    request<{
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
      snapshot: WorkspaceSnapshot;
    }>('/api/ai/extract-quotation', {
      method: 'POST',
      body: JSON.stringify({ rawText }),
    }),

  extractContract: (rawText: string) =>
    request<{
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
      snapshot: WorkspaceSnapshot;
    }>('/api/ai/extract-contract', {
      method: 'POST',
      body: JSON.stringify({ rawText }),
    }),

  askAssistant: (question: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
    request<{ answer: string; receipt: PruneReceipt; snapshot: WorkspaceSnapshot }>('/api/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question, history }),
    }),
};
