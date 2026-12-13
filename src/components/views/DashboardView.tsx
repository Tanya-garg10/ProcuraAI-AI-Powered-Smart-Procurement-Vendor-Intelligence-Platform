import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { WorkspaceSnapshot } from '../../shared/types.ts';
import { evaluateQuotations, formatCompactCurrency, formatCurrency } from '../../shared/scoring.ts';
import type { PageId } from '../AppShell.tsx';

interface DashboardViewProps {
  snapshot: WorkspaceSnapshot;
  onNavigate: (page: PageId, prId?: string) => void;
}

export function DashboardView({ snapshot, onNavigate }: DashboardViewProps) {
  const currency = snapshot.organization.currency;

  const metrics = useMemo(() => {
    const totalVendors = snapshot.vendors.length;
    const activeSuppliers = snapshot.vendors.filter((v) => v.status === 'Active').length;
    const pendingRequests = snapshot.purchaseRequests.filter(
      (p) => p.status === 'Submitted' || p.status === 'Under Review' || p.status === 'Finance Approved'
    ).length;
    const totalExpenditure = snapshot.vendors.reduce((acc, v) => acc + v.annualSpend, 0);
    const avgPerformanceScore =
      snapshot.vendors.length > 0
        ? Math.round(
            snapshot.vendors.reduce(
              (acc, v) =>
                acc +
                v.qualityRating * 0.35 +
                v.deliveryReliability * 0.35 +
                v.orderCompletionRate * 0.3,
              0
            ) / snapshot.vendors.length
          )
        : 0;

    // Potential cost savings across active purchase requests (highest quote vs recommended/selected)
    let potentialSavings = 0;
    for (const pr of snapshot.purchaseRequests) {
      const qs = snapshot.quotations.filter((q) => q.prId === pr.id);
      if (qs.length >= 2) {
        const ranked = evaluateQuotations(qs, snapshot.vendors, snapshot.weights);
        if (ranked[0]) potentialSavings += ranked[0].savingsVsHighest;
      }
    }

    const monthlyMap = new Map<string, { month: string; spend: number; budget: number }>();
    for (const rec of snapshot.performanceRecords) {
      const prev = monthlyMap.get(rec.month) || {
        month: rec.label,
        spend: 0,
        budget: Math.round(snapshot.organization.annualBudget / 12) + 2100000,
      };
      prev.spend += rec.spend;
      monthlyMap.set(rec.month, prev);
    }
    const monthlySpend = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({
        month: v.month,
        spend: Number((v.spend / 100000).toFixed(1)),
        budget: Number((v.budget / 100000).toFixed(1)),
      }));

    const vendorScores = snapshot.vendors.map((v) => ({
      name: v.name.split(' ').slice(0, 2).join(' '),
      score: Math.round(
        v.qualityRating * 0.35 + v.deliveryReliability * 0.35 + v.orderCompletionRate * 0.3
      ),
      quality: v.qualityRating,
      onTime: v.deliveryReliability,
    }));

    return {
      totalVendors,
      activeSuppliers,
      pendingRequests,
      totalExpenditure,
      avgPerformanceScore,
      potentialSavings,
      monthlySpend,
      vendorScores,
    };
  }, [snapshot]);

  const flagshipPR = snapshot.purchaseRequests[0];
  const flagshipRanked = useMemo(() => {
    if (!flagshipPR) return [];
    const qs = snapshot.quotations.filter((q) => q.prId === flagshipPR.id);
    return evaluateQuotations(qs, snapshot.vendors, snapshot.weights);
  }, [flagshipPR, snapshot.quotations, snapshot.vendors, snapshot.weights]);

  const pendingApprovals = snapshot.purchaseRequests.filter(
    (p) => p.status === 'Submitted' || p.status === 'Under Review' || p.status === 'Finance Approved'
  );

  const expiringContracts = snapshot.contracts.filter((c) => c.status === 'Expiring Soon');
  const underperformers = snapshot.vendors.filter(
    (v) => v.deliveryReliability < 80 || v.defectRate > 3
  );

  return (
    <div className="space-y-8">
      {/* Top Context Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Demo workspace records · Weights: Price {snapshot.weights.price}% / Quality{' '}
            {snapshot.weights.quality}% / Delivery {snapshot.weights.delivery}%
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Procurement overview
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('simulator', flagshipPR?.id)}
            className="px-4 py-2 text-sm font-medium text-[#0F2342] border border-[#CBD5E1] bg-white rounded-lg hover:border-[#0F2342] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open What-If Simulator
          </button>
          <button
            onClick={() => onNavigate('evaluation', flagshipPR?.id)}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review AI Ranking
          </button>
        </div>
      </div>

      {/* 6-KPI Strip with hairline dividers */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white border border-[#E5E3DC] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#E5E3DC]">
        {[
          { label: 'Registered Vendors', value: String(metrics.totalVendors), sub: 'All categories' },
          { label: 'Active Suppliers', value: String(metrics.activeSuppliers), sub: 'Approved to bid' },
          { label: 'Pending Requests', value: String(metrics.pendingRequests), sub: 'Awaiting sign-off' },
          {
            label: 'Annual Spend',
            value: formatCompactCurrency(metrics.totalExpenditure, currency),
            sub: 'Tracked supplier base',
          },
          {
            label: 'Avg Performance',
            value: `${metrics.avgPerformanceScore}/100`,
            sub: 'Quality & delivery',
          },
          {
            label: 'Potential Savings',
            value: formatCompactCurrency(metrics.potentialSavings, currency),
            sub: 'Vs highest quote',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="p-5">
            <p className="text-xs font-medium text-[#64748B]">{kpi.label}</p>
            <p className="mt-2 font-mono text-xl font-semibold text-[#0F2342] tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Flagship AI Decision Brief */}
      {flagshipPR && flagshipRanked.length > 0 && (
        <section className="bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-[#1D4ED8]">
              Active Evaluation · {flagshipPR.code} · {flagshipRanked.length} Quotations Compared
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-[#0F2342]">
              {flagshipRanked[0].vendorName} ranks #1 for {flagshipPR.title} (Score{' '}
              <span className="font-mono tabular-nums">{flagshipRanked[0].breakdown.totalScore}</span>
              /100)
            </h3>
            <p className="mt-1.5 text-sm text-[#475569]">
              Total landed value {formatCurrency(flagshipRanked[0].totalValue, currency)} ·{' '}
              {flagshipRanked[0].deliveryDays}-day delivery · {flagshipRanked[0].warrantyMonths}m
              warranty · Saves {formatCurrency(flagshipRanked[0].savingsVsHighest, currency)} versus
              highest bid while avoiding schedule risk from lower-reliability bids.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('quotations', flagshipPR.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0F2342] border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] transition-colors cursor-pointer whitespace-nowrap"
            >
              Compare Quotes
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F2342]">
                Monthly procurement expenditure
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Actual supplier spend vs monthly allocation (in ₹ Lakhs)
              </p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.monthlySpend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E5E3DC',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="spend"
                  name="Actual Spend (L)"
                  stroke="#1D4ED8"
                  strokeWidth={2}
                  fill="url(#spendFill)"
                />
                <Area
                  type="monotone"
                  dataKey="budget"
                  name="Monthly Budget (L)"
                  stroke="#94A3B8"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="mb-5">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Supplier performance index
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Composite score from quality, on-time delivery & completion
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.vendorScores}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={105}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E5E3DC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="score" name="Overall Score" fill="#0F2342" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bottom Operational Lists */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending Approvals */}
        <div className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Pending approvals
            </h3>
            <button
              onClick={() => onNavigate('approvals')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Open queue
            </button>
          </div>
          {pendingApprovals.length === 0 ? (
            <p className="text-sm text-[#64748B]">All purchase requests are resolved.</p>
          ) : (
            <div className="divide-y divide-[#E5E3DC]">
              {pendingApprovals.map((pr) => (
                <button
                  key={pr.id}
                  onClick={() => onNavigate('approvals', pr.id)}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-[#F8F7F4] -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <p className="text-sm font-semibold text-[#0F2342] truncate">{pr.title}</p>
                  <p className="text-xs text-[#64748B] mt-1 font-mono tabular-nums">
                    {pr.code} · {formatCurrency(pr.estimatedBudget, currency)} · {pr.status}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* AI Insights (Grounded) */}
        <div className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Actionable insights
            </h3>
            <button
              onClick={() => onNavigate('assistant')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Ask Assistant
            </button>
          </div>
          <div className="space-y-3.5 text-sm text-[#334155]">
            <div className="pb-3 border-b border-[#E5E3DC]">
              <p className="font-medium text-[#0F2342]">Delivery risk watchlist</p>
              <p className="text-xs text-[#64748B] mt-1">
                {underperformers.length > 0
                  ? `${underperformers.map((u) => u.name).join(', ')} sit below 80% on-time delivery or above 3% defect rate.`
                  : 'All active suppliers meet delivery and quality thresholds.'}
              </p>
            </div>
            <div className="pb-3 border-b border-[#E5E3DC]">
              <p className="font-medium text-[#0F2342]">Upcoming contract renewals</p>
              <p className="text-xs text-[#64748B] mt-1">
                {expiringContracts.length} contract(s) expire within 45 days. Review SLA terms before
                renewing {expiringContracts[0]?.vendorName || 'agreements'}.
              </p>
            </div>
            <div>
              <p className="font-medium text-[#0F2342]">Gateway metering</p>
              <p className="text-xs text-[#64748B] mt-1 font-mono tabular-nums">
                {snapshot.gatewayStatus.totalRequests} AI calls · {snapshot.gatewayStatus.cacheHits}{' '}
                cache hits · {snapshot.gatewayStatus.piiItemsShielded} PII tokens shielded
              </p>
            </div>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-[#0F2342]">
              Recent activity
            </h3>
            <button
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Audit log
            </button>
          </div>
          <div className="divide-y divide-[#E5E3DC]">
            {snapshot.auditLogs.slice(0, 4).map((log) => (
              <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-sm text-[#0F2342] leading-snug">{log.summary}</p>
                <p className="text-xs text-[#64748B] mt-1">
                  {log.actorName} · {new Date(log.createdAt).toLocaleDateString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
