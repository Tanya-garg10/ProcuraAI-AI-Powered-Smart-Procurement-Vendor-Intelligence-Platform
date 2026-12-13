import { useMemo, useState } from 'react';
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
import { ArrowDown, ArrowRight, ArrowUp, Minus, RotateCcw } from 'lucide-react';
import type { ScoringWeights, WhatIfOverride, WorkspaceSnapshot } from '../../shared/types.ts';
import {
  DEFAULT_WEIGHTS,
  evaluateQuotations,
  formatCurrency,
  normalizeWeights,
} from '../../shared/scoring.ts';
import type { PageId } from '../AppShell.tsx';

interface WhatIfSimulatorViewProps {
  snapshot: WorkspaceSnapshot;
  selectedPrId: string;
  onSelectPr: (id: string) => void;
  onNavigate: (page: PageId, prId?: string) => void;
}

const PRESETS: { id: string; label: string; weights: ScoringWeights }[] = [
  { id: 'balanced', label: 'Balanced Policy', weights: DEFAULT_WEIGHTS },
  {
    id: 'cost',
    label: 'Cost Focus',
    weights: { price: 58, quality: 16, delivery: 12, history: 9, compliance: 5 },
  },
  {
    id: 'quality',
    label: 'Quality First',
    weights: { price: 15, quality: 45, delivery: 15, history: 15, compliance: 10 },
  },
  {
    id: 'urgent',
    label: 'Urgent Delivery',
    weights: { price: 15, quality: 20, delivery: 48, history: 12, compliance: 5 },
  },
];

export function WhatIfSimulatorView({
  snapshot,
  selectedPrId,
  onSelectPr,
  onNavigate,
}: WhatIfSimulatorViewProps) {
  const currency = snapshot.organization.currency;
  const activePr = snapshot.purchaseRequests.find((p) => p.id === selectedPrId) || snapshot.purchaseRequests[0];

  const [simWeights, setSimWeights] = useState<ScoringWeights>(snapshot.weights);
  const [overrides, setOverrides] = useState<Record<string, WhatIfOverride>>({});

  const prQuotes = useMemo(() => {
    if (!activePr) return [];
    return snapshot.quotations.filter((q) => q.prId === activePr.id);
  }, [activePr, snapshot.quotations]);

  const baselineRanked = useMemo(
    () => evaluateQuotations(prQuotes, snapshot.vendors, snapshot.weights),
    [prQuotes, snapshot.vendors, snapshot.weights]
  );

  const simulatedRanked = useMemo(
    () => evaluateQuotations(prQuotes, snapshot.vendors, simWeights, overrides),
    [prQuotes, snapshot.vendors, simWeights, overrides]
  );

  const baselineMap = useMemo(
    () => new Map(baselineRanked.map((r) => [r.quotationId, r])),
    [baselineRanked]
  );

  const normalizedSim = normalizeWeights(simWeights);
  const baseWinner = baselineRanked[0];
  const simWinner = simulatedRanked[0];
  const winnerChanged = baseWinner && simWinner && baseWinner.vendorId !== simWinner.vendorId;

  const costDiff =
    baseWinner && simWinner ? simWinner.totalValue - baseWinner.totalValue : 0;
  const deliveryDiff =
    baseWinner && simWinner ? simWinner.deliveryDays - baseWinner.deliveryDays : 0;

  const chartData = useMemo(() => {
    return simulatedRanked.map((sim) => {
      const base = baselineMap.get(sim.quotationId);
      return {
        name: sim.vendorName.split(' ').slice(0, 2).join(' '),
        Baseline: base?.breakdown.totalScore ?? 0,
        Simulated: sim.breakdown.totalScore,
      };
    });
  }, [simulatedRanked, baselineMap]);

  function setVendorOverride(quoteId: string, field: keyof WhatIfOverride, val: number) {
    setOverrides((prev) => ({
      ...prev,
      [quoteId]: {
        ...prev[quoteId],
        [field]: val,
      },
    }));
  }

  function resetAll() {
    setSimWeights({ ...snapshot.weights });
    setOverrides({});
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#5B21B6] font-medium">
            Interactive scenario modeling · Instant recalculation
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            What-If Procurement Simulator
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activePr?.id || ''}
            onChange={(e) => {
              onSelectPr(e.target.value);
              setOverrides({});
            }}
            className="px-3.5 py-2 text-sm font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg"
          >
            {snapshot.purchaseRequests.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.code} — {pr.title}
              </option>
            ))}
          </select>
          <button
            onClick={resetAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Scenario
          </button>
        </div>
      </div>

      {/* Scenario Presets */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#F2F1EC] rounded-xl w-fit">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            onClick={() => setSimWeights({ ...preset.weights })}
            className="px-3.5 py-1.5 text-xs font-semibold text-[#0F2342] bg-white rounded-lg border border-transparent hover:border-[#CBD5E1] transition-colors cursor-pointer whitespace-nowrap"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Outcome Impact Strip */}
      {baseWinner && simWinner && (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 bg-white border border-[#E5E3DC] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#E5E3DC]">
          <div className="p-5">
            <p className="text-xs font-medium text-[#64748B]">Recommended Winner</p>
            <p className="mt-1.5 font-display text-lg font-bold text-[#0F2342] truncate">
              {simWinner.vendorName}
            </p>
            <p className={`text-xs mt-1 font-medium ${winnerChanged ? 'text-[#5B21B6]' : 'text-[#64748B]'}`}>
              {winnerChanged
                ? `Switched from ${baseWinner.vendorName}`
                : 'Unchanged from baseline'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-[#64748B]">Cost Impact vs Baseline</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
              {costDiff > 0 ? `+${formatCurrency(costDiff, currency)}` : costDiff < 0 ? `-${formatCurrency(Math.abs(costDiff), currency)}` : '₹0'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              {costDiff < 0 ? 'Potential additional savings' : costDiff > 0 ? 'Higher spend for quality/speed' : 'Same landed cost'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-[#64748B]">Delivery Time Shift</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
              {deliveryDiff > 0 ? `+${deliveryDiff} days` : `${deliveryDiff} days`}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              New lead time: {simWinner.deliveryDays} days
            </p>
          </div>
          <div className="p-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#64748B]">Risk Profile Shift</p>
              <p className="mt-1.5 font-display text-base font-semibold text-[#0F2342]">
                {baseWinner.riskLevel} → {simWinner.riskLevel}
              </p>
            </div>
            <button
              onClick={() => onNavigate('approvals', activePr?.id)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Proceed to Approval <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Before / After Chart & Policy Weight Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            Baseline vs simulated ranking scores
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">
            Compare score shifts instantaneously as vendor quotes or policy weights move
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E3DC', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Baseline" fill="#CBD5E1" radius={[4, 4, 0, 0]} barSize={28} />
                <Bar dataKey="Simulated" fill="#1D4ED8" radius={[4, 4, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-3.5">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Policy weight assumptions
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">Adjust priorities for this simulation</p>
          </div>
          {(
            [
              ['price', 'Price competitiveness'],
              ['quality', 'Product quality'],
              ['delivery', 'Delivery reliability'],
              ['history', 'Historical performance'],
              ['compliance', 'Compliance & risk'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-[#334155]">{label}</span>
                <span className="font-mono font-semibold text-[#0F2342] tabular-nums">
                  {normalizedSim[key]}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={75}
                value={simWeights[key]}
                onChange={(e) => setSimWeights((w) => ({ ...w, [key]: Number(e.target.value) }))}
                className="w-full procura-slider"
              />
            </div>
          ))}
        </section>
      </div>

      {/* Per-Vendor Interactive Sliders + Live Rank Delta */}
      <section className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E3DC] flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Vendor quotation & performance assumptions
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Negotiate hypothetical price cuts, expedited delivery, or quality upgrades to see exact rank tipping points
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#E5E3DC]">
          {prQuotes.map((quote) => {
            const sim = simulatedRanked.find((r) => r.quotationId === quote.id);
            const base = baselineMap.get(quote.id);
            if (!sim || !base) return null;
            const rankDelta = base.rank - sim.rank; // positive = improved
            const scoreDelta = Number((sim.breakdown.totalScore - base.breakdown.totalScore).toFixed(1));
            const ov = overrides[quote.id] || {};
            const currentUnitPrice = ov.unitPrice ?? quote.unitPrice;
            const currentDays = ov.deliveryDays ?? quote.deliveryDays;
            const currentQuality = ov.qualityRating ?? base.qualityRating;
            const currentReliability = ov.deliveryReliability ?? base.deliveryReliability;

            return (
              <div key={quote.id} className="p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-[#0F2342] w-8">
                      #{sim.rank}
                    </span>
                    <div>
                      <p className="font-display text-base font-semibold text-[#0F2342]">
                        {quote.vendorName}
                      </p>
                      <p className="text-xs text-[#64748B] font-mono tabular-nums">
                        Landed Total: {formatCurrency(sim.totalValue, currency)} · Risk: {sim.riskLevel}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-5">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        rankDelta > 0
                          ? 'text-emerald-700'
                          : rankDelta < 0
                            ? 'text-red-700'
                            : 'text-[#64748B]'
                      }`}
                    >
                      {rankDelta > 0 ? (
                        <ArrowUp className="w-3.5 h-3.5" />
                      ) : rankDelta < 0 ? (
                        <ArrowDown className="w-3.5 h-3.5" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                      {rankDelta === 0
                        ? `Was #${base.rank}`
                        : `From #${base.rank} to #${sim.rank}`}
                    </span>
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-lg font-bold text-[#0F2342]">
                        {sim.breakdown.totalScore}
                      </span>
                      <span className="text-xs text-[#64748B] ml-1.5">
                        ({scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#475569]">Unit price</span>
                      <span className="font-mono font-medium text-[#0F2342] tabular-nums">
                        {formatCurrency(currentUnitPrice, currency)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.max(10, Math.round(quote.unitPrice * 0.65))}
                      max={Math.round(quote.unitPrice * 1.35)}
                      step={Math.max(10, Math.round(quote.unitPrice * 0.01))}
                      value={currentUnitPrice}
                      onChange={(e) => setVendorOverride(quote.id, 'unitPrice', Number(e.target.value))}
                      className="w-full procura-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#475569]">Delivery time</span>
                      <span className="font-mono font-medium text-[#0F2342] tabular-nums">
                        {currentDays} days
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={45}
                      value={currentDays}
                      onChange={(e) => setVendorOverride(quote.id, 'deliveryDays', Number(e.target.value))}
                      className="w-full procura-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#475569]">Quality score</span>
                      <span className="font-mono font-medium text-[#0F2342] tabular-nums">
                        {currentQuality}/100
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={100}
                      value={currentQuality}
                      onChange={(e) => setVendorOverride(quote.id, 'qualityRating', Number(e.target.value))}
                      className="w-full procura-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#475569]">Delivery reliability</span>
                      <span className="font-mono font-medium text-[#0F2342] tabular-nums">
                        {currentReliability}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={100}
                      value={currentReliability}
                      onChange={(e) =>
                        setVendorOverride(quote.id, 'deliveryReliability', Number(e.target.value))
                      }
                      className="w-full procura-slider"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
