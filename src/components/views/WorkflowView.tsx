import { useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { WorkspaceSnapshot } from '../../shared/types.ts';
import { evaluateQuotations, formatCurrency } from '../../shared/scoring.ts';
import { api } from '../../lib/api.ts';
import type { PageId } from '../AppShell.tsx';

interface WorkflowViewProps {
  mode: 'requests' | 'approvals';
  snapshot: WorkspaceSnapshot;
  selectedPrId: string;
  onSelectPr: (id: string) => void;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
  onNavigate: (page: PageId, prId?: string) => void;
}

export function WorkflowView({
  mode,
  snapshot,
  selectedPrId,
  onSelectPr,
  onSnapshotUpdate,
  onNavigate,
}: WorkflowViewProps) {
  const currency = snapshot.organization.currency;
  const canCreatePR = snapshot.user.role !== 'finance_manager';
  const activePr = snapshot.purchaseRequests.find((p) => p.id === selectedPrId) || snapshot.purchaseRequests[0];

  const [showCreatePR, setShowCreatePR] = useState(false);
  const [decisionComment, setDecisionComment] = useState('');
  const [issuePo, setIssuePo] = useState(snapshot.user.role === 'admin');
  const [chosenQuoteId, setChosenQuoteId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [prForm, setPrForm] = useState({
    title: '',
    category: 'Industrial Electronics',
    productName: '',
    quantity: 25,
    unit: 'Units',
    estimatedBudget: 1200000,
    requiredByDate: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10),
    department: 'Plant Operations',
    description: '',
  });

  const activeQuotes = useMemo(() => {
    if (!activePr) return [];
    return snapshot.quotations.filter((q) => q.prId === activePr.id);
  }, [activePr, snapshot.quotations]);

  const rankedQuotes = useMemo(
    () => evaluateQuotations(activeQuotes, snapshot.vendors, snapshot.weights),
    [activeQuotes, snapshot.vendors, snapshot.weights]
  );

  const effectiveQuoteId =
    chosenQuoteId && activeQuotes.some((q) => q.id === chosenQuoteId)
      ? chosenQuoteId
      : rankedQuotes[0]?.quotationId || '';

  const prHistory = useMemo(() => {
    if (!activePr) return [];
    return snapshot.approvals.filter((a) => a.prId === activePr.id);
  }, [activePr, snapshot.approvals]);

  async function handleCreatePR(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.createPR({
        ...prForm,
        quantity: Number(prForm.quantity),
        estimatedBudget: Number(prForm.estimatedBudget),
      });
      onSnapshotUpdate(res.snapshot);
      onSelectPr(res.pr.id);
      setShowCreatePR(false);
      setPrForm({
        title: '',
        category: 'Industrial Electronics',
        productName: '',
        quantity: 25,
        unit: 'Units',
        estimatedBudget: 1200000,
        requiredByDate: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10),
        department: 'Plant Operations',
        description: '',
      });
      setFeedback({ type: 'ok', text: `Created ${res.pr.code}. Ready to collect vendor quotations.` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(decision: 'Approved' | 'Rejected' | 'Requested Changes') {
    if (!activePr) return;
    if (!decisionComment.trim()) {
      setFeedback({ type: 'err', text: 'Please add an approval comment for the audit log.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const selectedQuote = activeQuotes.find((q) => q.id === effectiveQuoteId);
      const res = await api.submitDecision(activePr.id, {
        decision,
        comment: decisionComment.trim(),
        selectedVendorId: selectedQuote?.vendorId,
        selectedQuotationId: selectedQuote?.id,
        issuePo: decision === 'Approved' && issuePo && Boolean(selectedQuote),
      });
      onSnapshotUpdate(res.snapshot);
      setDecisionComment('');
      setFeedback({
        type: 'ok',
        text:
          decision === 'Approved' && issuePo && selectedQuote
            ? `Approved ${activePr.code} and issued Purchase Order to ${selectedQuote.vendorName}.`
            : `Recorded "${decision}" decision on ${activePr.code}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePoStatus(poId: string, status: string) {
    try {
      const res = await api.updatePOStatus(poId, status);
      onSnapshotUpdate(res.snapshot);
      setFeedback({ type: 'ok', text: `Purchase order status updated to ${status}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Active role: {snapshot.user.role.replace('_', ' ')} · Full audit trail preserved
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            {mode === 'requests' ? 'Purchase requests & orders' : 'Approval workflow queue'}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          {canCreatePR && (
            <button
              onClick={() => setShowCreatePR(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Purchase Request
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-sm border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Split: Request List + Action / History Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E3DC] bg-[#FAF9F7]">
            <h3 className="text-sm font-semibold text-[#0F2342]">
              Purchase requests ({snapshot.purchaseRequests.length})
            </h3>
          </div>
          <div className="divide-y divide-[#E5E3DC]">
            {snapshot.purchaseRequests.map((pr) => {
              const quoteCount = snapshot.quotations.filter((q) => q.prId === pr.id).length;
              const active = pr.id === activePr?.id;
              return (
                <button
                  key={pr.id}
                  onClick={() => {
                    onSelectPr(pr.id);
                    setChosenQuoteId('');
                    setFeedback(null);
                  }}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#EFF6FF]' : 'hover:bg-[#FAF9F7]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#64748B]">
                        {pr.code} · {pr.status}
                      </p>
                      <p className="text-sm font-semibold text-[#0F2342] mt-0.5 truncate">
                        {pr.title}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0F2342] tabular-nums shrink-0">
                      {formatCurrency(pr.estimatedBudget, currency)}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1.5">
                    {pr.department} · {quoteCount} quotation(s) · Due {pr.requiredByDate}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {activePr && (
          <section className="xl:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
              <div>
                <p className="text-xs font-mono text-[#1D4ED8] font-medium">
                  {activePr.code} · Status: {activePr.status}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-[#0F2342]">
                  {activePr.title}
                </h3>
                <p className="mt-2 text-sm text-[#475569]">{activePr.description || activePr.productName}</p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className="text-xs text-[#64748B]">Budget</p>
                <p className="font-mono text-lg font-bold text-[#0F2342] tabular-nums">
                  {formatCurrency(activePr.estimatedBudget, currency)}
                </p>
                <button
                  onClick={() => onNavigate('quotations', activePr.id)}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline mt-1 cursor-pointer"
                >
                  Compare {activeQuotes.length} quotes
                </button>
              </div>
            </div>

            {/* Decision Form */}
            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-[#0F2342]">
                Submit review decision
              </h4>

              {rankedQuotes.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1.5">
                    Select vendor quotation for award
                  </label>
                  <select
                    value={effectiveQuoteId}
                    onChange={(e) => setChosenQuoteId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {rankedQuotes.map((r) => (
                      <option key={r.quotationId} value={r.quotationId}>
                        Rank #{r.rank}: {r.vendorName} — {formatCurrency(r.totalValue, currency)} (Score {r.breakdown.totalScore}/100)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Review comment (recorded in audit log)
                </label>
                <textarea
                  rows={2}
                  value={decisionComment}
                  onChange={(e) => setDecisionComment(e.target.value)}
                  placeholder="Document rationale for vendor selection, budget fit, or required revisions..."
                  className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              {rankedQuotes.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={issuePo}
                    onChange={(e) => setIssuePo(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  Automatically generate a Purchase Order upon approval
                </label>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('Approved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  Approve
                </button>
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('Requested Changes')}
                  className="px-4 py-2 text-sm font-medium text-[#0F2342] border border-[#CBD5E1] bg-white rounded-lg hover:border-[#0F2342] cursor-pointer disabled:opacity-60"
                >
                  Request Changes
                </button>
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('Rejected')}
                  className="px-4 py-2 text-sm font-medium text-red-700 border border-red-200 bg-white rounded-lg hover:bg-red-50 cursor-pointer disabled:opacity-60"
                >
                  Reject
                </button>
              </div>
            </div>

            {/* Approval History */}
            <div className="pt-5 border-t border-[#E5E3DC]">
              <h4 className="text-sm font-semibold text-[#0F2342] mb-3">
                Approval & decision history ({prHistory.length})
              </h4>
              {prHistory.length === 0 ? (
                <p className="text-xs text-[#64748B]">No review actions recorded yet.</p>
              ) : (
                <div className="divide-y divide-[#E5E3DC]">
                  {prHistory.map((item) => (
                    <div key={item.id} className="py-3 first:pt-0 last:pb-0 text-sm">
                      <p className="font-medium text-[#0F2342]">
                        {item.stage} · {item.decision}{' '}
                        {item.selectedVendorName ? `— ${item.selectedVendorName}` : ''}
                      </p>
                      <p className="text-xs text-[#475569] mt-0.5">{item.comment}</p>
                      <p className="text-xs text-[#64748B] mt-1">
                        {item.actorName} ({item.actorRole.replace('_', ' ')}) ·{' '}
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Purchase Orders Tracker */}
      <section className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E3DC]">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            Issued purchase orders ({snapshot.purchaseOrders.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E5E3DC] bg-[#FAF9F7] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">PO Number</th>
                <th className="py-3 px-4">Vendor</th>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4 text-right">Value</th>
                <th className="py-3 px-4">Expected Delivery</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DC]">
              {snapshot.purchaseOrders.map((po) => (
                <tr key={po.id} className="hover:bg-[#FAF9F7]">
                  <td className="py-3.5 px-4 font-mono font-medium text-[#0F2342]">
                    {po.poNumber}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-[#0F2342]">{po.vendorName}</td>
                  <td className="py-3.5 px-4 text-[#475569]">
                    {po.productName} (×{po.quantity})
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F2342]">
                    {formatCurrency(po.totalValue, currency)}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#64748B]">
                    {po.expectedDeliveryDate}
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={po.status}
                      disabled={snapshot.user.role !== 'admin' && snapshot.user.role !== 'procurement_manager'}
                      onChange={(e) => handlePoStatus(po.id, e.target.value)}
                      className="px-2.5 py-1 text-xs border border-[#CBD5E1] rounded-md bg-white disabled:opacity-70"
                    >
                      <option value="Issued">Issued</option>
                      <option value="Acknowledged">Acknowledged</option>
                      <option value="In Transit">In Transit</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* New Purchase Request Modal */}
      {showCreatePR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 sm:p-8">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-xl font-bold text-[#0F2342]">
                Create purchase request
              </h3>
              <button onClick={() => setShowCreatePR(false)} className="p-1.5 text-[#64748B] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePR} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Request Title</label>
                <input
                  required
                  value={prForm.title}
                  onChange={(e) => setPrForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Assembly Line 4 — 30 PLC Controllers"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Product / Specification</label>
                  <input
                    required
                    value={prForm.productName}
                    onChange={(e) => setPrForm((f) => ({ ...f, productName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Category</label>
                  <select
                    value={prForm.category}
                    onChange={(e) => setPrForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  >
                    <option value="Industrial Electronics">Industrial Electronics</option>
                    <option value="Packaging & Logistics">Packaging & Logistics</option>
                    <option value="Raw Materials">Raw Materials</option>
                    <option value="IT & Cloud Hardware">IT & Cloud Hardware</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Quantity</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={prForm.quantity}
                    onChange={(e) => setPrForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Unit</label>
                  <input
                    required
                    value={prForm.unit}
                    onChange={(e) => setPrForm((f) => ({ ...f, unit: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Estimated Budget</label>
                  <input
                    type="number"
                    required
                    min={100}
                    value={prForm.estimatedBudget}
                    onChange={(e) => setPrForm((f) => ({ ...f, estimatedBudget: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Required By</label>
                  <input
                    type="date"
                    required
                    value={prForm.requiredByDate}
                    onChange={(e) => setPrForm((f) => ({ ...f, requiredByDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Department</label>
                <input
                  required
                  value={prForm.department}
                  onChange={(e) => setPrForm((f) => ({ ...f, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Description & Technical Requirements</label>
                <textarea
                  rows={3}
                  value={prForm.description}
                  onChange={(e) => setPrForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#E5E3DC]">
                <button
                  type="button"
                  onClick={() => setShowCreatePR(false)}
                  className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Creating...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
