import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WorkspaceSnapshot } from '../../shared/types.ts';
import { formatCompactCurrency } from '../../shared/scoring.ts';

interface AnalyticsViewProps {
  snapshot: WorkspaceSnapshot;
}

export function AnalyticsView({ snapshot }: AnalyticsViewProps) {
  const currency = snapshot.organization.currency;
  const [selectedMetric, setSelectedMetric] = useState<'onTimeDelivery' | 'qualityScore'>('onTimeDelivery');

  const topVendors = useMemo(
    () => snapshot.vendors.slice(0, 4),
    [snapshot.vendors]
  );

  const trendData = useMemo(() => {
    const months = Array.from(new Set(snapshot.performanceRecords.map((r) => r.month))).sort();
    return months.map((m) => {
      const records = snapshot.performanceRecords.filter((r) => r.month === m);
      const row: Record<string, string | number> = {
        month: records[0]?.label || m,
      };
      for (const v of topVendors) {
        const match = records.find((r) => r.vendorId === v.id);
        if (match) row[v.name.split(' ')[0]] = match[selectedMetric];
      }
      return row;
    });
  }, [snapshot.performanceRecords, topVendors, selectedMetric]);

  const defectData = useMemo(
    () =>
      snapshot.vendors.map((v) => ({
        name: v.name.split(' ')[0],
        defectRate: v.defectRate,
        priceConsistency: v.priceConsistency,
      })),
    [snapshot.vendors]
  );

  const categorySpend = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of snapshot.vendors) {
      map.set(v.category, (map.get(v.category) || 0) + v.annualSpend);
    }
    return Array.from(map.entries()).map(([category, spend]) => ({
      category: category.split('&')[0].trim(),
      spendLakhs: Number((spend / 100000).toFixed(1)),
      raw: spend,
    }));
  }, [snapshot.vendors]);

  const categories = useMemo(
    () => Array.from(new Set(snapshot.vendors.map((v) => v.category))),
    [snapshot.vendors]
  );

  const lineColors = ['#0F2342', '#1D4ED8', '#0D9488', '#D97706'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Historical delivery, defect rate, price consistency & supplier dependency graph
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Supplier performance analytics
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F2F1EC] rounded-lg">
          <button
            onClick={() => setSelectedMetric('onTimeDelivery')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              selectedMetric === 'onTimeDelivery'
                ? 'bg-white text-[#0F2342] shadow-sm'
                : 'text-[#64748B]'
            }`}
          >
            On-Time Delivery %
          </button>
          <button
            onClick={() => setSelectedMetric('qualityScore')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              selectedMetric === 'qualityScore'
                ? 'bg-white text-[#0F2342] shadow-sm'
                : 'text-[#64748B]'
            }`}
          >
            Quality Score
          </button>
        </div>
      </div>

      {/* Multi-vendor Trend & Defect Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            6-month {selectedMetric === 'onTimeDelivery' ? 'on-time delivery' : 'quality'} trends
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">
            Tracks monthly supplier consistency across top-volume vendors
          </p>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E3DC', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {topVendors.map((v, idx) => (
                  <Line
                    key={v.id}
                    type="monotone"
                    dataKey={v.name.split(' ')[0]}
                    stroke={lineColors[idx % lineColors.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            Defect rate comparison
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">
            Lower defect percentage indicates stronger batch QA
          </p>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={defectData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E3DC', fontSize: '12px' }} />
                <Bar dataKey="defectRate" name="Defect Rate (%)" fill="#0F2342" radius={[4, 4, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Category Spend + Graphify Local Relationship Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            Spend by category
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">Annual committed spend (₹ Lakhs)</p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categorySpend} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="category" width={120} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E3DC', fontSize: '12px' }} />
                <Bar dataKey="spendLakhs" name="Spend (L)" fill="#1D4ED8" radius={[0, 4, 4, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Local Graphify Relationship Map */}
        <section className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F2342]">
                Vendor relationship graph
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Graphify module (local preview over live org records · link external API in Settings)
              </p>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 680 260" className="w-full min-w-[520px] h-[240px]">
              {/* Org Center -> Categories */}
              {categories.map((cat, cIdx) => {
                const cy = 44 + cIdx * 58;
                const catVendors = snapshot.vendors.filter((v) => v.category === cat);
                return (
                  <g key={cat}>
                    <line x1={120} y1={130} x2={270} y2={cy} stroke="#CBD5E1" strokeWidth={1.5} />
                    {catVendors.map((v, vIdx) => {
                      const vy = Math.max(24, Math.min(236, cy + (vIdx - (catVendors.length - 1) / 2) * 32));
                      const strokeColor =
                        v.riskLevel === 'Low' ? '#1D4ED8' : v.riskLevel === 'Moderate' ? '#D97706' : '#DC2626';
                      return (
                        <g key={v.id}>
                          <line x1={380} y1={cy} x2={468} y2={vy} stroke={strokeColor} strokeWidth={1.4} strokeOpacity={0.7} />
                          <rect x={468} y={vy - 12} width={196} height={24} rx={6} fill="#FFFFFF" stroke="#E5E3DC" />
                          <text x={478} y={vy + 4} fontSize={11} fill="#0F2342" fontFamily="DM Sans, sans-serif" fontWeight={500}>
                            {v.name.slice(0, 22)} · {formatCompactCurrency(v.annualSpend, currency)}
                          </text>
                        </g>
                      );
                    })}
                    <rect x={240} y={cy - 14} width={140} height={28} rx={7} fill="#F2F1EC" stroke="#CBD5E1" />
                    <text x={310} y={cy + 4} textAnchor="middle" fontSize={11} fill="#0F2342" fontFamily="DM Sans, sans-serif" fontWeight={600}>
                      {cat.split('&')[0].trim().slice(0, 20)}
                    </text>
                  </g>
                );
              })}

              {/* Root Org Node */}
              <rect x={12} y={102} width={116} height={56} rx={10} fill="#0F2342" />
              <text x={70} y={126} textAnchor="middle" fontSize={11} fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight={700}>
                {snapshot.organization.name.split(' ')[0]}
              </text>
              <text x={70} y={142} textAnchor="middle" fontSize={10} fill="#CBD5E1" fontFamily="IBM Plex Mono, monospace">
                {snapshot.vendors.length} vendors
              </text>
            </svg>
          </div>
        </section>
      </div>

      {/* Scorecard Summary Table */}
      <section className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E3DC]">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            Supplier performance scorecard
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E5E3DC] bg-[#FAF9F7] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-4">Vendor</th>
                <th className="py-3 px-4 text-right">On-Time %</th>
                <th className="py-3 px-4 text-right">Completion %</th>
                <th className="py-3 px-4 text-right">Quality</th>
                <th className="py-3 px-4 text-right">Defect %</th>
                <th className="py-3 px-4 text-right">Price Consistency</th>
                <th className="py-3 px-4">Assessment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DC]">
              {snapshot.vendors.map((v) => {
                const flagged = v.deliveryReliability < 80 || v.defectRate > 3;
                return (
                  <tr key={v.id} className="hover:bg-[#FAF9F7]">
                    <td className="py-3.5 px-4 font-semibold text-[#0F2342]">{v.name}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">{v.deliveryReliability}%</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">{v.orderCompletionRate}%</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">{v.qualityRating}/100</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">{v.defectRate}%</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">{v.priceConsistency}/100</td>
                    <td className={`py-3.5 px-4 text-xs font-medium ${flagged ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {flagged ? 'Watchlist — Review SLA' : 'Meeting SLA targets'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
