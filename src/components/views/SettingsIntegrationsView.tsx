import { useState, type FormEvent } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { WorkspaceSnapshot } from '../../shared/types.ts';
import { api, setAuthToken } from '../../lib/api.ts';

interface SettingsIntegrationsViewProps {
  snapshot: WorkspaceSnapshot;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
}

export function SettingsIntegrationsView({
  snapshot,
  onSnapshotUpdate,
}: SettingsIntegrationsViewProps) {
  const isAdmin = snapshot.user.role === 'admin';
  const [tab, setTab] = useState<'integrations' | 'gateway' | 'org' | 'audit'>('integrations');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [orgForm, setOrgForm] = useState({
    name: snapshot.organization.name,
    industry: snapshot.organization.industry,
    currency: snapshot.organization.currency,
    annualBudget: snapshot.organization.annualBudget,
    country: snapshot.organization.country,
    gstOrTaxId: snapshot.organization.gstOrTaxId,
  });

  async function handleSaveOrg(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const next = await api.updateOrganization({
        ...orgForm,
        annualBudget: Number(orgForm.annualBudget),
        onboardingComplete: true,
      });
      onSnapshotUpdate(next);
      setFeedback({ type: 'ok', text: 'Organization profile updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(id: string, enabled: boolean) {
    setFeedback(null);
    try {
      const res = await api.toggleIntegration(id, enabled);
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    }
  }

  async function handleResetDemo() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.resetDemo();
      setAuthToken(res.token);
      onSnapshotUpdate(res.snapshot);
      setFeedback({ type: 'ok', text: 'Demo workspace restored to baseline dataset.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Modular sponsor connectors, Prune gateway receipts, organization settings & audit trail
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Settings & integrations
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2F1EC] rounded-lg">
          {(
            [
              ['integrations', 'Integrations'],
              ['gateway', 'Prune Receipts'],
              ['org', 'Organization'],
              ['audit', 'Audit Log'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${tab === id ? 'bg-white text-[#0F2342] shadow-sm' : 'text-[#64748B]'
                }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-sm border ${feedback.type === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-900'
            }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Sponsor Integrations Tab */}
      {tab === 'integrations' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {snapshot.integrations.map((item) => (
            <article key={item.id} className="bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#64748B]">{item.category}</p>
                    <h3 className="mt-0.5 font-display text-lg font-bold text-[#0F2342]">
                      {item.name}
                    </h3>
                  </div>
                  <button
                    disabled={!isAdmin}
                    onClick={() => handleToggle(item.id, !item.enabled)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${item.enabled
                      ? 'bg-[#0F2342] text-white border-[#0F2342]'
                      : 'bg-white text-[#475569] border-[#CBD5E1]'
                      }`}
                  >
                    {item.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <p className="mt-3 text-sm text-[#475569] leading-relaxed">{item.description}</p>
              </div>

              <div className="pt-3 border-t border-[#E5E3DC] space-y-1.5 text-xs">
                <p
                  className={`font-semibold ${item.status === 'Connected (Live)'
                    ? 'text-emerald-700'
                    : item.status === 'Active (Demo Metering)' || item.status === 'Active (Local)'
                      ? 'text-[#1D4ED8]'
                      : 'text-amber-700'
                    }`}
                >
                  {item.status}
                </p>
                <p className="text-[#64748B]">{item.docsNote}</p>
                {item.requiresEnvVars.length > 0 && (
                  <p className="font-mono text-[11px] text-[#64748B]">
                    Env vars: {item.requiresEnvVars.join(', ')}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Prune Gateway Receipts Ledger */}
      {tab === 'gateway' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 bg-white border border-[#E5E3DC] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#E5E3DC]">
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Gateway Mode</p>
              <p className="mt-1 font-display text-base font-semibold text-[#0F2342]">
                {snapshot.gatewayStatus.mode === 'live-prune'
                  ? 'Live Prune'
                  : snapshot.gatewayStatus.mode === 'gemini-direct-metered'
                    ? 'Gemini Metered'
                    : 'Unconfigured'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Total AI Requests</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
                {snapshot.gatewayStatus.totalRequests}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Semantic Cache Hits</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
                {snapshot.gatewayStatus.cacheHits}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Est. Spend (USD)</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
                ${snapshot.gatewayStatus.totalSpendUsd.toFixed(5)}
              </p>
            </div>
          </div>

          <section className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E3DC]">
              <h3 className="font-display text-base font-semibold text-[#0F2342]">
                Signed AI decision receipts
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Every AI call logs provider, cache status, redacted PII count, latency, and HMAC signature.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E3DC] bg-[#FAF9F7] text-[#64748B] font-medium">
                    <th className="py-3 px-4">Receipt ID</th>
                    <th className="py-3 px-4">Task</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4 text-right">Tokens (Est)</th>
                    <th className="py-3 px-4 text-right">PII Masked</th>
                    <th className="py-3 px-4">Cache</th>
                    <th className="py-3 px-4">HMAC Signature</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E3DC] font-mono">
                  {snapshot.receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 text-[#0F2342] font-medium">{r.id}</td>
                      <td className="py-3 px-4 font-sans text-[#334155]">{r.task}</td>
                      <td className="py-3 px-4">{r.provider}</td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {r.promptTokensEst + r.completionTokensEst}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{r.piiRedactedCount}</td>
                      <td className="py-3 px-4 font-sans">{r.cacheHit ? 'Hit' : 'Live'}</td>
                      <td className="py-3 px-4 text-[#64748B]">{r.signature}</td>
                    </tr>
                  ))}
                  {snapshot.receipts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center font-sans text-sm text-[#64748B]">
                        No AI gateway receipts yet. Run an AI Evaluation explanation, extract a quote, or ask the AI Assistant to generate your first signed receipt.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Organization Profile & Demo Reset */}
      {tab === 'org' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveOrg} className="lg:col-span-8 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Organization profile
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Organization Name</label>
                <input
                  disabled={!isAdmin}
                  value={orgForm.name}
                  onChange={(e) => setOrgForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Industry</label>
                <input
                  disabled={!isAdmin}
                  value={orgForm.industry}
                  onChange={(e) => setOrgForm((f) => ({ ...f, industry: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Currency</label>
                <select
                  disabled={!isAdmin}
                  value={orgForm.currency}
                  onChange={(e) =>
                    setOrgForm((f) => ({ ...f, currency: e.target.value as 'INR' | 'USD' | 'EUR' }))
                  }
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Annual Budget</label>
                <input
                  disabled={!isAdmin}
                  type="number"
                  value={orgForm.annualBudget}
                  onChange={(e) => setOrgForm((f) => ({ ...f, annualBudget: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Country</label>
                <input
                  disabled={!isAdmin}
                  value={orgForm.country}
                  onChange={(e) => setOrgForm((f) => ({ ...f, country: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">GST / Tax ID</label>
                <input
                  disabled={!isAdmin}
                  value={orgForm.gstOrTaxId}
                  onChange={(e) => setOrgForm((f) => ({ ...f, gstOrTaxId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F8F7F4]"
                />
              </div>
            </div>
            {isAdmin && (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  Save Organization
                </button>
              </div>
            )}
          </form>

          <aside className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Reset demo dataset
            </h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Restores all 6 sample vendors, 3 purchase requests, 7 quotations, approvals, contracts,
              and performance records to their original HackOdisha 6.0 baseline state.
            </p>
            <button
              disabled={busy || (!isAdmin && snapshot.user.role !== 'procurement_manager')}
              onClick={handleResetDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F2342] border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              Restore Demo Data
            </button>
          </aside>
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
        <section className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E3DC]">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Workspace audit log ({snapshot.auditLogs.length})
            </h3>
          </div>
          <div className="divide-y divide-[#E5E3DC]">
            {snapshot.auditLogs.map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="text-[#0F2342] font-medium">{log.summary}</p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {log.actorName} ({log.actorRole.replace('_', ' ')}) · {log.action}
                  </p>
                </div>
                <span className="text-xs font-mono text-[#64748B] shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
