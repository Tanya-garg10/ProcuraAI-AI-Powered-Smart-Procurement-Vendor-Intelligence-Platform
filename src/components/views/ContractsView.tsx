import { useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, Wand2, X } from 'lucide-react';
import type { ContractStatus, WorkspaceSnapshot } from '../../shared/types.ts';
import { formatCurrency } from '../../shared/scoring.ts';
import { api } from '../../lib/api.ts';

interface ContractsViewProps {
  snapshot: WorkspaceSnapshot;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
}

export function ContractsView({ snapshot, onSnapshotUpdate }: ContractsViewProps) {
  const currency = snapshot.organization.currency;
  const canEdit = snapshot.user.role !== 'approver';

  const [statusFilter, setStatusFilter] = useState<'All' | ContractStatus>('All');
  const [showAdd, setShowAdd] = useState(false);
  const [rawContractText, setRawContractText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [form, setForm] = useState({
    vendorId: snapshot.vendors[0]?.id || '',
    title: '',
    contractNumber: '',
    value: 5000000,
    startDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    renewalReminderDays: 45,
    autoRenew: false,
    paymentTerms: 'Net 30',
    keyTermsText: '',
    aiExtracted: false,
  });

  const filtered = useMemo(() => {
    return snapshot.contracts.filter((c) => statusFilter === 'All' || c.status === statusFilter);
  }, [snapshot.contracts, statusFilter]);

  const totalContractValue = snapshot.contracts.reduce((acc, c) => acc + c.value, 0);
  const expiringCount = snapshot.contracts.filter((c) => c.status === 'Expiring Soon').length;
  const unverifiedCount = snapshot.contracts.filter((c) => c.aiExtracted && !c.verifiedByUser).length;

  async function handleExtract() {
    if (!rawContractText.trim()) return;
    setExtracting(true);
    setFeedback(null);
    try {
      const res = await api.extractContract(rawContractText);
      onSnapshotUpdate(res.snapshot);
      const matched = snapshot.vendors.find((v) =>
        v.name.toLowerCase().includes((res.extracted.vendorName || '').toLowerCase())
      );
      setForm({
        vendorId: matched?.id || form.vendorId,
        title: res.extracted.title || form.title,
        contractNumber: form.contractNumber,
        value: res.extracted.value || form.value,
        startDate: res.extracted.startDate || form.startDate,
        expiryDate: res.extracted.expiryDate || form.expiryDate,
        renewalReminderDays: 45,
        autoRenew: false,
        paymentTerms: res.extracted.paymentTerms || 'Net 30',
        keyTermsText: res.extracted.keyTerms.join('\n'),
        aiExtracted: true,
      });
      setFeedback({
        type: 'ok',
        text: 'Contract clauses extracted. Please verify dates, value, and SLA clauses before saving.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setExtracting(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.createContract({
        vendorId: form.vendorId,
        title: form.title,
        contractNumber: form.contractNumber || undefined,
        value: Number(form.value),
        startDate: form.startDate,
        expiryDate: form.expiryDate,
        renewalReminderDays: Number(form.renewalReminderDays),
        autoRenew: form.autoRenew,
        paymentTerms: form.paymentTerms,
        keyTerms: form.keyTermsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        aiExtracted: form.aiExtracted,
        verifiedByUser: true,
      });
      onSnapshotUpdate(res.snapshot);
      setShowAdd(false);
      setFeedback({ type: 'ok', text: 'Contract saved and renewal reminders scheduled.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify(id: string) {
    try {
      const res = await api.verifyContract(id);
      onSnapshotUpdate(res.snapshot);
      setFeedback({ type: 'ok', text: 'AI-extracted contract terms marked as verified.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Total committed value {formatCurrency(totalContractValue, currency)} · {expiringCount} expiring soon · {unverifiedCount} awaiting term verification
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Contract lifecycle management
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | ContractStatus)}
            className="px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
          >
            <option value="All">All Contracts</option>
            <option value="Active">Active</option>
            <option value="Expiring Soon">Expiring Soon</option>
            <option value="Expired">Expired</option>
          </select>
          {canEdit && (
            <button
              onClick={() => {
                setRawContractText('');
                setFeedback(null);
                setShowAdd(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Contract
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filtered.map((contract) => {
          const daysLeft = Math.ceil(
            (new Date(contract.expiryDate).getTime() - Date.now()) / 86400000
          );
          return (
            <article
              key={contract.id}
              className="bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-[#64748B]">
                      {contract.contractNumber} · {contract.status}
                      {contract.aiExtracted ? ' · AI Extracted' : ''}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#0F2342]">
                      {contract.title}
                    </h3>
                    <p className="text-sm text-[#475569] mt-0.5">{contract.vendorName}</p>
                  </div>
                  <p className="font-mono text-base font-bold text-[#0F2342] tabular-nums shrink-0">
                    {formatCurrency(contract.value, currency)}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#E5E3DC] grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-[#64748B]">Start</p>
                    <p className="font-mono text-[#0F2342] mt-0.5">{contract.startDate}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Expiry</p>
                    <p
                      className={`font-mono mt-0.5 ${
                        daysLeft <= 45 ? 'text-amber-700 font-semibold' : 'text-[#0F2342]'
                      }`}
                    >
                      {contract.expiryDate} ({daysLeft > 0 ? `${daysLeft}d` : 'Expired'})
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Terms</p>
                    <p className="text-[#0F2342] mt-0.5">
                      {contract.paymentTerms} · {contract.autoRenew ? 'Auto-renew' : 'Manual'}
                    </p>
                  </div>
                </div>

                {contract.keyTerms.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-xs text-[#475569]">
                    {contract.keyTerms.map((term, i) => (
                      <li key={i}>• {term}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-[#E5E3DC] flex items-center justify-between text-xs">
                <span className="text-[#64748B]">
                  Reminder: {contract.renewalReminderDays} days prior to expiry
                </span>
                {contract.verifiedByUser ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <Check className="w-3.5 h-3.5" /> Terms verified
                  </span>
                ) : (
                  canEdit && (
                    <button
                      onClick={() => handleVerify(contract.id)}
                      className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Verify extracted terms
                    </button>
                  )
                )}
              </div>
            </article>
          );
        })}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#0F2342]">Add supplier contract</h3>
              <button onClick={() => setShowAdd(false)} className="p-1.5 text-[#64748B] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[#F8F7F4] border border-[#E5E3DC] space-y-2.5">
              <label className="text-xs font-semibold text-[#0F2342] block">
                Paste agreement excerpt for AI clause extraction (optional)
              </label>
              <textarea
                rows={3}
                value={rawContractText}
                onChange={(e) => setRawContractText(e.target.value)}
                placeholder="Paste key contract paragraphs containing vendor name, total value, start/expiry dates, payment terms, and SLA clauses..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CBD5E1] bg-white"
              />
              <button
                type="button"
                disabled={extracting || !rawContractText.trim()}
                onClick={handleExtract}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#1D4ED8] disabled:opacity-50 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#5B21B6]" />
                {extracting ? 'Extracting terms...' : 'Extract Contract Terms'}
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Vendor</label>
                  <select
                    value={form.vendorId}
                    onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  >
                    {snapshot.vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Contract Number</label>
                  <input
                    value={form.contractNumber}
                    onChange={(e) => setForm((f) => ({ ...f, contractNumber: e.target.value }))}
                    placeholder="Auto-generated if blank"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Contract Title</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Value</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.value}
                    onChange={(e) => setForm((f) => ({ ...f, value: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={form.expiryDate}
                    onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Payment Terms</label>
                  <input
                    value={form.paymentTerms}
                    onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-[#334155] pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.autoRenew}
                    onChange={(e) => setForm((f) => ({ ...f, autoRenew: e.target.checked }))}
                  />
                  Auto-renew on expiry
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Key Clauses / SLAs (one per line)
                </label>
                <textarea
                  rows={3}
                  value={form.keyTermsText}
                  onChange={(e) => setForm((f) => ({ ...f, keyTermsText: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-[#E5E3DC]">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Contract'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
