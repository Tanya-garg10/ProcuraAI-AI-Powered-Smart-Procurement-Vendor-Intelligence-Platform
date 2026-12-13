import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Papa from 'papaparse';
import { ArrowRight, Plus, Trash2, Upload, Wand2, X } from 'lucide-react';
import type { WorkspaceSnapshot } from '../../shared/types.ts';
import { computeQuotationTotal, evaluateQuotations, formatCurrency } from '../../shared/scoring.ts';
import { api } from '../../lib/api.ts';
import type { PageId } from '../AppShell.tsx';

interface QuotationsViewProps {
  snapshot: WorkspaceSnapshot;
  selectedPrId: string;
  onSelectPr: (id: string) => void;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
  onNavigate: (page: PageId, prId?: string) => void;
}

export function QuotationsView({
  snapshot,
  selectedPrId,
  onSelectPr,
  onSnapshotUpdate,
  onNavigate,
}: QuotationsViewProps) {
  const canEdit = snapshot.user.role === 'admin' || snapshot.user.role === 'procurement_manager';
  const currency = snapshot.organization.currency;
  const activePr = snapshot.purchaseRequests.find((p) => p.id === selectedPrId) || snapshot.purchaseRequests[0];

  const [showAdd, setShowAdd] = useState(false);
  const [rawText, setRawText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    vendorId: snapshot.vendors[0]?.id || '',
    productName: activePr?.productName || '',
    quantity: activePr?.quantity || 10,
    unitPrice: 50000,
    taxPercent: 18,
    additionalCharges: 15000,
    deliveryDays: 14,
    warrantyMonths: 24,
    paymentTerms: 'Net 30',
    sourceFile: 'Manual Entry',
    missingFields: [] as string[],
    notes: '',
  });

  const prQuotes = useMemo(() => {
    if (!activePr) return [];
    return snapshot.quotations.filter((q) => q.prId === activePr.id);
  }, [activePr, snapshot.quotations]);

  const ranked = useMemo(() => {
    return evaluateQuotations(prQuotes, snapshot.vendors, snapshot.weights);
  }, [prQuotes, snapshot.vendors, snapshot.weights]);

  const rankedMap = useMemo(() => new Map(ranked.map((r) => [r.quotationId, r])), [ranked]);

  const previewTotals = computeQuotationTotal(
    Number(form.quantity) || 0,
    Number(form.unitPrice) || 0,
    Number(form.taxPercent) || 0,
    Number(form.additionalCharges) || 0
  );

  function openAddModal() {
    setForm({
      vendorId: snapshot.vendors[0]?.id || '',
      productName: activePr?.productName || '',
      quantity: activePr?.quantity || 10,
      unitPrice: 50000,
      taxPercent: 18,
      additionalCharges: 15000,
      deliveryDays: 14,
      warrantyMonths: 24,
      paymentTerms: 'Net 30',
      sourceFile: 'Manual Entry',
      missingFields: [],
      notes: '',
    });
    setRawText('');
    setMessage(null);
    setShowAdd(true);
  }

  async function handleExtractFromText() {
    if (!rawText.trim()) return;
    setExtracting(true);
    setMessage(null);
    try {
      const res = await api.extractQuotation(rawText);
      onSnapshotUpdate(res.snapshot);
      const matchedVendor = snapshot.vendors.find((v) =>
        v.name.toLowerCase().includes((res.extracted.vendorName || '').toLowerCase())
      );
      setForm({
        vendorId: matchedVendor?.id || form.vendorId,
        productName: res.extracted.productName || form.productName,
        quantity: res.extracted.quantity || form.quantity,
        unitPrice: res.extracted.unitPrice || form.unitPrice,
        taxPercent: res.extracted.taxPercent || 18,
        additionalCharges: res.extracted.additionalCharges || 0,
        deliveryDays: res.extracted.deliveryDays || 14,
        warrantyMonths: res.extracted.warrantyMonths || 12,
        paymentTerms: res.extracted.paymentTerms || 'Net 30',
        sourceFile: `AI Extracted (${res.receipt.id})`,
        missingFields: res.extracted.missingFields,
        notes: res.extracted.notes,
      });
      setMessage({
        type: 'ok',
        text: `Extracted quotation fields via ${res.receipt.provider === 'prune' ? 'Prune Gateway' : 'Gemini Server'}. Please verify values before saving.`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setExtracting(false);
    }
  }

  function handleCSVUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activePr) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data;
        if (!rows || rows.length === 0) {
          setMessage({ type: 'err', text: 'CSV file appears empty or missing headers.' });
          return;
        }
        let imported = 0;
        let lastSnapshot = snapshot;
        for (const row of rows.slice(0, 10)) {
          const vendorName = (row.vendor || row.vendorName || row.Vendor || '').toLowerCase();
          const vendor =
            snapshot.vendors.find((v) => v.name.toLowerCase().includes(vendorName)) ||
            snapshot.vendors[0];
          const unitPrice = Number(row.unitPrice || row.price || row['Unit Price'] || 0);
          if (!vendor || unitPrice <= 0) continue;
          try {
            const res = await api.createQuotation({
              prId: activePr.id,
              vendorId: vendor.id,
              productName: row.productName || row.product || activePr.productName,
              quantity: Number(row.quantity || activePr.quantity) || activePr.quantity,
              unitPrice,
              taxPercent: Number(row.taxPercent || row.tax || 18),
              additionalCharges: Number(row.additionalCharges || row.charges || 0),
              deliveryDays: Number(row.deliveryDays || row.delivery || 14),
              warrantyMonths: Number(row.warrantyMonths || row.warranty || 12),
              paymentTerms: row.paymentTerms || row.terms || 'Net 30',
              sourceFile: file.name,
              missingFields: [],
              notes: row.notes || 'Imported from CSV',
            });
            lastSnapshot = res.snapshot;
            imported += 1;
          } catch {
            // continue with valid rows
          }
        }
        onSnapshotUpdate(lastSnapshot);
        setMessage({
          type: imported > 0 ? 'ok' : 'err',
          text:
            imported > 0
              ? `Imported ${imported} quotation(s) from ${file.name}.`
              : 'No valid quotation rows found. Expected columns: vendor, unitPrice, deliveryDays, taxPercent, additionalCharges.',
        });
      },
    });
    e.target.value = '';
  }

  async function handleSaveQuote(e: FormEvent) {
    e.preventDefault();
    if (!activePr) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.createQuotation({
        prId: activePr.id,
        ...form,
        quantity: Number(form.quantity),
        unitPrice: Number(form.unitPrice),
        taxPercent: Number(form.taxPercent),
        additionalCharges: Number(form.additionalCharges),
        deliveryDays: Number(form.deliveryDays),
        warrantyMonths: Number(form.warrantyMonths),
      });
      onSnapshotUpdate(res.snapshot);
      setShowAdd(false);
      setMessage({ type: 'ok', text: 'Quotation normalized and added to comparison matrix.' });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteQuote(id: string) {
    try {
      const res = await api.deleteQuotation(id);
      onSnapshotUpdate(res.snapshot);
      setMessage({ type: 'ok', text: 'Quotation removed.' });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            Side-by-side landed cost normalization · Never chooses price alone
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Smart quotation comparison
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activePr?.id || ''}
            onChange={(e) => onSelectPr(e.target.value)}
            className="px-3.5 py-2 text-sm font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          >
            {snapshot.purchaseRequests.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.code} — {pr.title}
              </option>
            ))}
          </select>
          {canEdit && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".csv"
                onChange={handleCSVUpload}
                className="hidden"
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Import CSV
              </button>
              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Quotation
              </button>
            </>
          )}
        </div>
      </div>

      {message && (
        <div
          className={`p-3 rounded-lg text-sm border ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Active Requirement Brief */}
      {activePr && (
        <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#64748B]">
              {activePr.code} · {activePr.department} · Required by {activePr.requiredByDate}
            </p>
            <p className="font-display text-base font-semibold text-[#0F2342] mt-0.5">
              {activePr.productName} ({activePr.quantity} {activePr.unit})
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div>
              <p className="text-xs text-[#64748B]">Estimated Budget</p>
              <p className="font-mono text-base font-semibold text-[#0F2342] tabular-nums">
                {formatCurrency(activePr.estimatedBudget, currency)}
              </p>
            </div>
            <button
              onClick={() => onNavigate('evaluation', activePr.id)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Run AI Evaluation
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Comparison Matrix */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E3DC] bg-[#FAF9F7] text-xs font-medium text-[#64748B]">
                <th className="py-3.5 px-4">Vendor & Standouts</th>
                <th className="py-3.5 px-4 text-right">Qty</th>
                <th className="py-3.5 px-4 text-right">Unit Price</th>
                <th className="py-3.5 px-4 text-right">Taxes</th>
                <th className="py-3.5 px-4 text-right">Charges</th>
                <th className="py-3.5 px-4 text-right">Total Landed</th>
                <th className="py-3.5 px-4 text-right">Delivery</th>
                <th className="py-3.5 px-4">Warranty / Terms</th>
                <th className="py-3.5 px-4 text-right">Score</th>
                {canEdit && <th className="py-3.5 px-3"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DC] text-sm">
              {prQuotes.map((q) => {
                const rankInfo = rankedMap.get(q.id);
                const isBest = rankInfo?.highlights.includes('Best Overall Value');
                return (
                  <tr key={q.id} className={isBest ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#FAF9F7]'}>
                    <td className="py-4 px-4">
                      <p className="font-semibold text-[#0F2342]">{q.vendorName}</p>
                      <p className="text-xs text-[#1D4ED8] mt-0.5 font-medium">
                        {rankInfo && rankInfo.highlights.length > 0
                          ? rankInfo.highlights.join(' · ')
                          : `Rank #${rankInfo?.rank ?? '-'}`}
                      </p>
                      {q.missingFields.length > 0 && (
                        <p className="text-xs text-amber-700 mt-0.5">
                          Missing: {q.missingFields.join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {q.quantity}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-[#0F2342]">
                      {formatCurrency(q.unitPrice, currency)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-[#64748B]">
                      {q.taxPercent}%
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-[#64748B]">
                      {formatCurrency(q.additionalCharges, currency)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono font-semibold tabular-nums text-[#0F2342]">
                      {formatCurrency(q.totalValue, currency)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-[#0F2342]">
                      {q.deliveryDays} days
                    </td>
                    <td className="py-4 px-4 text-xs text-[#475569]">
                      {q.warrantyMonths} mo · {q.paymentTerms}
                    </td>
                    <td className="py-4 px-4 text-right font-mono font-semibold tabular-nums text-[#0F2342]">
                      {rankInfo?.breakdown.totalScore ?? '—'}
                    </td>
                    {canEdit && (
                      <td className="py-4 px-3 text-right">
                        <button
                          onClick={() => handleDeleteQuote(q.id)}
                          title="Remove quotation"
                          className="p-1.5 text-[#94A3B8] hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {prQuotes.length === 0 && (
                <tr>
                  <td colSpan={canEdit ? 10 : 9} className="py-12 text-center text-sm text-[#64748B]">
                    No quotations uploaded for this purchase request yet. Add a quotation or import a CSV file to compare bids.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Quotation Modal with AI Extraction */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#0F2342]">
                Add & normalize quotation
              </h3>
              <button onClick={() => setShowAdd(false)} className="p-1.5 text-[#64748B] hover:text-[#0F2342] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* AI Extraction Helper */}
            <div className="p-4 rounded-xl bg-[#F8F7F4] border border-[#E5E3DC] space-y-2.5">
              <label className="text-xs font-semibold text-[#0F2342] block">
                Paste supplier quote email / PDF text for AI extraction (optional)
              </label>
              <textarea
                rows={3}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="e.g. Quote from Kalinga ElectroSystems for 50 Servo Drives @ ₹52,400/unit, 18% GST, ₹20,000 freight, 10 days delivery, 24-month warranty, Net 45..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="button"
                disabled={extracting || !rawText.trim()}
                onClick={handleExtractFromText}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#1D4ED8] disabled:opacity-50 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#5B21B6]" />
                {extracting ? 'Extracting fields...' : 'Extract & Pre-fill Form'}
              </button>
            </div>

            <form onSubmit={handleSaveQuote} className="space-y-4">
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
                  <label className="block text-xs font-medium text-[#475569] mb-1">Product Name</label>
                  <input
                    required
                    value={form.productName}
                    onChange={(e) => setForm((f) => ({ ...f, productName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Quantity</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Unit Price</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.unitPrice}
                    onChange={(e) => setForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Tax %</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={form.taxPercent}
                    onChange={(e) => setForm((f) => ({ ...f, taxPercent: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Additional Charges</label>
                  <input
                    type="number"
                    min={0}
                    value={form.additionalCharges}
                    onChange={(e) => setForm((f) => ({ ...f, additionalCharges: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Delivery (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.deliveryDays}
                    onChange={(e) => setForm((f) => ({ ...f, deliveryDays: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Warranty (Months)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.warrantyMonths}
                    onChange={(e) => setForm((f) => ({ ...f, warrantyMonths: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Payment Terms</label>
                  <input
                    value={form.paymentTerms}
                    onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div className="flex flex-col justify-center bg-[#F8F7F4] rounded-lg px-4 py-2 border border-[#E5E3DC]">
                  <span className="text-xs text-[#64748B]">Calculated Landed Total</span>
                  <span className="font-mono text-base font-semibold text-[#0F2342] tabular-nums">
                    {formatCurrency(previewTotals.totalValue, currency)}
                  </span>
                </div>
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
                  {saving ? 'Saving...' : 'Save Normalized Quotation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
