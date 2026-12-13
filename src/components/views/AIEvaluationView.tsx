import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Check, RotateCcw, Save, Sparkles } from 'lucide-react';
import type { ScoringWeights, WorkspaceSnapshot } from '../../shared/types.ts';
import {
  DEFAULT_WEIGHTS,
  evaluateQuotations,
  formatCurrency,
  normalizeWeights,
} from '../../shared/scoring.ts';
import { api } from '../../lib/api.ts';
import type { PageId } from '../AppShell.tsx';

interface AIEvaluationViewProps {
  snapshot: WorkspaceSnapshot;
  selectedPrId: string;
  onSelectPr: (id: string) => void;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
  onNavigate: (page: PageId, prId?: string) => void;
}

const WEIGHT_FIELDS: { key: keyof ScoringWeights; label: string; color: string }[] = [
  { key: 'price', label: 'Price competitiveness', color: '#0F2342' },
  { key: 'quality', label: 'Product quality', color: '#1D4ED8' },
  { key: 'delivery', label: 'Delivery reliability', color: '#0D9488' },
  { key: 'history', label: 'Historical performance', color: '#5B21B6' },
  { key: 'compliance', label: 'Compliance & risk', color: '#64748B' },
];

export function AIEvaluationView({
  snapshot,
  selectedPrId,
  onSelectPr,
  onSnapshotUpdate,
  onNavigate,
}: AIEvaluationViewProps) {
  const canEditWeights = snapshot.user.role === 'admin' || snapshot.user.role === 'procurement_manager';
  const currency = snapshot.organization.currency;
  const activePr = snapshot.purchaseRequests.find((p) => p.id === selectedPrId) || snapshot.purchaseRequests[0];

  const [draftWeights, setDraftWeights] = useState<ScoringWeights>(snapshot.weights);
  const [savingWeights, setSavingWeights] = useState(false);
  const [generatingAI, setGeneratingAI] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDraftWeights(snapshot.weights);
  }, [snapshot.weights]);

  const normalized = useMemo(() => normalizeWeights(draftWeights), [draftWeights]);

  const prQuotes = useMemo(() => {
    if (!activePr) return [];
    return snapshot.quotations.filter((q) => q.prId === activePr.id);
  }, [activePr, snapshot.quotations]);

  const ranked = useMemo(
    () => evaluateQuotations(prQuotes, snapshot.vendors, draftWeights),
    [prQuotes, snapshot.vendors, draftWeights]
  );

  const chartData = useMemo(
    () =>
      ranked.map((r) => ({
        vendor: r.vendorName.split(' ').slice(0, 2).join(' '),
        Price: Number(((r.breakdown.priceScore * normalized.price) / 100).toFixed(1)),
        Quality: Number(((r.breakdown.qualityScore * normalized.quality) / 100).toFixed(1)),
        Delivery: Number(((r.breakdown.deliveryScore * normalized.delivery) / 100).toFixed(1)),
        History: Number(((r.breakdown.historyScore * normalized.history) / 100).toFixed(1)),
        Compliance: Number(((r.breakdown.complianceScore * normalized.compliance) / 100).toFixed(1)),
      })),
    [ranked, normalized]
  );

  const latestExplanation = snapshot.recommendations.find((r) => r.prId === activePr?.id) || null;

  async function handleSaveWeights() {
    setSavingWeights(true);
    setFeedback(null);
    try {
      const res = await api.updateWeights(normalized);
      onSnapshotUpdate(res.snapshot);
      setFeedback({ type: 'ok', text: 'Evaluation weights saved as organization defaults.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSavingWeights(false);
    }
  }

  async function handleGenerateExplanation() {
    if (!activePr) return;
    setGeneratingAI(true);
    setFeedback(null);
    try {
      const res = await api.explainEvaluation(activePr.id, normalized);
      onSnapshotUpdate(res.snapshot);
      setFeedback({
        type: 'ok',
        text: `Explanation generated via ${res.receipt.provider === 'prune' ? 'Prune Gateway' : 'Gemini Server'} (Receipt ${res.receipt.id}${res.receipt.cacheHit ? ' · Cache Hit' : ''}).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setGeneratingAI(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Deterministic weighted scoring · AI explains results without inventing records
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Explainable AI vendor evaluation
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activePr?.id || ''}
            onChange={(e) => onSelectPr(e.target.value)}
            className="px-3.5 py-2 text-sm font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg"
          >
            {snapshot.purchaseRequests.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.code} — {pr.title}
              </option>
            ))}
          </select>
          <button
            onClick={handleGenerateExplanation}
            disabled={generatingAI || ranked.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {generatingAI ? 'Analyzing...' : 'Generate AI Explanation'}
          </button>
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

      {/* Weights & Contribution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F2342]">
                Scoring weights
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">Auto-normalized to 100% total</p>
            </div>
            <button
              type="button"
              onClick={() => setDraftWeights({ ...DEFAULT_WEIGHTS })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F2342] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          <div className="space-y-3.5 pt-1">
            {WEIGHT_FIELDS.map((field) => (
              <div key={field.key}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#334155]">{field.label}</span>
                  <span className="font-mono font-semibold text-[#0F2342] tabular-nums">
                    {normalized[field.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  value={draftWeights[field.key]}
                  onChange={(e) =>
                    setDraftWeights((prev) => ({ ...prev, [field.key]: Number(e.target.value) }))
                  }
                  className="w-full procura-slider"
                />
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#E5E3DC] flex items-center justify-between gap-3">
            <button
              onClick={() => onNavigate('simulator', activePr?.id)}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Open What-If Simulator
            </button>
            {canEditWeights && (
              <button
                onClick={handleSaveWeights}
                disabled={savingWeights}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0F2342] border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingWeights ? 'Saving...' : 'Save as Default'}
              </button>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Weighted score breakdown
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Exact contribution from each criterion (sum equals total score out of 100)
            </p>
          </div>
          {chartData.length > 0 ? (
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="vendor" width={115} tick={{ fontSize: 12, fill: '#0F2342', fontWeight: 500 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E3DC', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Price" stackId="s" fill="#0F2342" barSize={26} />
                  <Bar dataKey="Quality" stackId="s" fill="#1D4ED8" />
                  <Bar dataKey="Delivery" stackId="s" fill="#0D9488" />
                  <Bar dataKey="History" stackId="s" fill="#5B21B6" />
                  <Bar dataKey="Compliance" stackId="s" fill="#94A3B8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-[#64748B] py-16 text-center">
              No quotations submitted for this purchase request yet.
            </p>
          )}
        </section>
      </div>

      {/* Live AI Explanation Panel */}
      {latestExplanation && (
        <section className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#5B21B6]">
                AI Procurement Decision Brief · {latestExplanation.provider === 'prune' ? 'Prune Gateway' : 'Gemini Server'} · {latestExplanation.modelUsed}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2342]">
                {latestExplanation.headline}
              </h3>
            </div>
            <p className="text-xs font-mono text-[#64748B] shrink-0">
              Receipt: {latestExplanation.receiptId} {latestExplanation.cacheHit ? '· Cached' : ''}
            </p>
          </div>
          <p className="text-sm leading-relaxed text-[#334155]">
            {latestExplanation.executiveSummary}
          </p>
          {latestExplanation.dataCaveats.length > 0 && (
            <div className="pt-3 border-t border-[#E5E3DC]">
              <p className="text-xs font-semibold text-amber-800 mb-1.5">Data & compliance caveats</p>
              <ul className="space-y-1 text-xs text-[#475569]">
                {latestExplanation.dataCaveats.map((c, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Ranked Vendor Cards */}
      <section className="space-y-4">
        {ranked.map((item) => {
          const rationale = latestExplanation?.vendorRationales.find(
            (v) => v.vendorId === item.vendorId
          );
          return (
            <div
              key={item.quotationId}
              className={`bg-white rounded-xl p-6 border ${
                item.rank === 1 ? 'border-[#1D4ED8]' : 'border-[#E5E3DC]'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">
                    Rank #{item.rank} · {item.highlights.join(' · ') || 'Evaluated Bid'} · Data:{' '}
                    {item.dataQuality}
                  </p>
                  <h4 className="mt-1 font-display text-xl font-bold text-[#0F2342]">
                    {item.vendorName}
                  </h4>
                  {rationale?.verdict && (
                    <p className="mt-1.5 text-sm text-[#475569]">{rationale.verdict}</p>
                  )}
                </div>

                <div className="flex items-center gap-6 shrink-0">
                  <div className="text-right">
                    <p className="text-xs text-[#64748B]">Total Landed</p>
                    <p className="font-mono text-base font-semibold text-[#0F2342] tabular-nums">
                      {formatCurrency(item.totalValue, currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#64748B]">Weighted Score</p>
                    <p className="font-mono text-2xl font-bold text-[#0F2342] tabular-nums">
                      {item.breakdown.totalScore}
                      <span className="text-sm font-normal text-[#64748B]">/100</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-[#E5E3DC] grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
                <div>
                  <p className="text-xs font-semibold text-[#0F2342] mb-2">Strengths</p>
                  <ul className="space-y-1.5 text-xs text-[#475569]">
                    {(rationale?.strengths?.length ? rationale.strengths : item.strengths).map(
                      (s, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                          <span>{s}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#0F2342] mb-2">Trade-offs & Weaknesses</p>
                  <ul className="space-y-1.5 text-xs text-[#475569]">
                    {(rationale?.weaknesses?.length ? rationale.weaknesses : item.weaknesses).length >
                    0 ? (
                      (rationale?.weaknesses?.length ? rationale.weaknesses : item.weaknesses).map(
                        (w, idx) => <li key={idx}>• {w}</li>
                      )
                    ) : (
                      <li className="text-[#64748B]">No major trade-offs flagged.</li>
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#0F2342] mb-2">
                    Risk Indicators ({item.riskLevel} Risk)
                  </p>
                  {item.riskIndicators.length > 0 ? (
                    <ul className="space-y-1.5 text-xs text-amber-800">
                      {item.riskIndicators.map((r, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-emerald-800">
                      Low compliance and delivery risk profile.
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
