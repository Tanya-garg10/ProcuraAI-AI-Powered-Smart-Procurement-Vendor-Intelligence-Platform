import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUpDown, Plus, Search, Upload, X } from 'lucide-react';
import type { Vendor, VendorStatus, WorkspaceSnapshot } from '../../shared/types.ts';
import { formatCompactCurrency } from '../../shared/scoring.ts';
import { api } from '../../lib/api.ts';

interface VendorsViewProps {
  snapshot: WorkspaceSnapshot;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
}

const CATEGORIES = [
  'All Categories',
  'Industrial Electronics',
  'Packaging & Logistics',
  'Raw Materials',
  'IT & Cloud Hardware',
];

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  category: 'Industrial Electronics',
  address: '',
  city: '',
  productsText: '',
  qualityRating: 82,
  deliveryReliability: 85,
  orderCompletionRate: 88,
  defectRate: 1.5,
  priceConsistency: 84,
  complianceScore: 82,
  status: 'Active' as VendorStatus,
  notes: '',
};

export function VendorsView({ snapshot, onSnapshotUpdate }: VendorsViewProps) {
  const canEdit = snapshot.user.role === 'admin' || snapshot.user.role === 'procurement_manager';
  const currency = snapshot.organization.currency;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [statusFilter, setStatusFilter] = useState<'All' | VendorStatus>('All');
  const [sortBy, setSortBy] = useState<'name' | 'qualityRating' | 'deliveryReliability' | 'annualSpend'>('qualityRating');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [docForm, setDocForm] = useState({ name: '', type: 'ISO', expiryDate: '' });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedVendor = snapshot.vendors.find((v) => v.id === selectedVendorId) || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...snapshot.vendors]
      .filter((v) => {
        if (categoryFilter !== 'All Categories' && v.category !== categoryFilter) return false;
        if (statusFilter !== 'All' && v.status !== statusFilter) return false;
        if (q) {
          const hay = `${v.name} ${v.city} ${v.category} ${v.products.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
        return (a[sortBy] - b[sortBy]) * dir;
      });
  }, [snapshot.vendors, search, categoryFilter, statusFilter, sortBy, sortDir]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setModalMode('create');
    setFeedback(null);
  }

  function openEdit(v: Vendor) {
    setForm({
      name: v.name,
      email: v.email,
      phone: v.phone,
      category: v.category,
      address: v.address,
      city: v.city,
      productsText: v.products.join(', '),
      qualityRating: v.qualityRating,
      deliveryReliability: v.deliveryReliability,
      orderCompletionRate: v.orderCompletionRate,
      defectRate: v.defectRate,
      priceConsistency: v.priceConsistency,
      complianceScore: v.complianceScore,
      status: v.status,
      notes: v.notes,
    });
    setModalMode('edit');
    setSelectedVendorId(v.id);
    setFeedback(null);
  }

  async function handleSaveVendor(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const payload = {
      name: form.name,
      email: form.email,
      phone: form.phone,
      category: form.category,
      address: form.address,
      city: form.city,
      products: form.productsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      qualityRating: Number(form.qualityRating),
      deliveryReliability: Number(form.deliveryReliability),
      orderCompletionRate: Number(form.orderCompletionRate),
      defectRate: Number(form.defectRate),
      priceConsistency: Number(form.priceConsistency),
      complianceScore: Number(form.complianceScore),
      status: form.status,
      notes: form.notes,
    };
    try {
      const res =
        modalMode === 'edit' && selectedVendorId
          ? await api.updateVendor(selectedVendorId, payload)
          : await api.createVendor(payload);
      onSnapshotUpdate(res.snapshot);
      setModalMode(null);
      setFeedback({ type: 'ok', text: modalMode === 'edit' ? 'Vendor profile updated.' : 'New vendor registered.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddDoc(e: FormEvent) {
    e.preventDefault();
    if (!selectedVendor) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.addVendorDoc(selectedVendor.id, docForm);
      onSnapshotUpdate(res.snapshot);
      setDocForm({ name: '', type: 'ISO', expiryDate: '' });
      setFeedback({ type: 'ok', text: 'Compliance document recorded and vendor score updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  function toggleSort(col: typeof sortBy) {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('desc');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#64748B]">
            {snapshot.vendors.length} registered vendors · {snapshot.vendors.filter((v) => v.status === 'Active').length} active
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F2342]">
            Supplier directory
          </h2>
        </div>
        {canEdit && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Register Vendor
          </button>
        )}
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

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor name, city, or product..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-[#E5E3DC] bg-white focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-[#E5E3DC] bg-white focus:outline-none focus:border-[#1D4ED8]"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | VendorStatus)}
            className="px-3 py-2 text-sm rounded-lg border border-[#E5E3DC] bg-white focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Under Review">Under Review</option>
            <option value="Onboarding">Onboarding</option>
            <option value="Suspended">Suspended</option>
          </select>
        </div>
      </div>

      {/* Table + Side Detail Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={`${selectedVendor ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-[#E5E3DC] rounded-xl overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E3DC] text-xs font-medium text-[#64748B] bg-[#FAF9F7]">
                  <th className="py-3 px-4">
                    <button onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-[#0F2342] cursor-pointer">
                      Vendor <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">
                    <button onClick={() => toggleSort('qualityRating')} className="inline-flex items-center gap-1 hover:text-[#0F2342] cursor-pointer">
                      Quality <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <button onClick={() => toggleSort('deliveryReliability')} className="inline-flex items-center gap-1 hover:text-[#0F2342] cursor-pointer">
                      On-Time <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <button onClick={() => toggleSort('annualSpend')} className="inline-flex items-center gap-1 hover:text-[#0F2342] cursor-pointer">
                      Annual Spend <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E3DC] text-sm">
                {filtered.map((vendor) => {
                  const active = vendor.id === selectedVendorId;
                  return (
                    <tr
                      key={vendor.id}
                      onClick={() => setSelectedVendorId(vendor.id)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#EFF6FF]' : 'hover:bg-[#FAF9F7]'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[#0F2342]">{vendor.name}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">{vendor.city}</p>
                      </td>
                      <td className="py-3.5 px-4 text-[#475569]">{vendor.category}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F2342]">
                        {vendor.qualityRating}/100
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums ${
                          vendor.deliveryReliability < 80 ? 'text-amber-700 font-medium' : 'text-[#0F2342]'
                        }`}
                      >
                        {vendor.deliveryReliability}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F2342]">
                        {formatCompactCurrency(vendor.annualSpend, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#475569]">
                        {vendor.status} · {vendor.riskLevel} Risk
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#64748B]">
                      No vendors match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Profile Inspector */}
        {selectedVendor && (
          <aside className="xl:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#64748B]">
                  {selectedVendor.category} · {selectedVendor.city} · Data: {selectedVendor.dataQuality}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-[#0F2342]">
                  {selectedVendor.name}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canEdit && (
                  <button
                    onClick={() => openEdit(selectedVendor)}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F2342] border border-[#CBD5E1] rounded-lg hover:border-[#0F2342] cursor-pointer"
                  >
                    Edit
                  </button>
                )}
                <button
                  onClick={() => setSelectedVendorId(null)}
                  className="p-1.5 text-[#64748B] hover:text-[#0F2342] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 py-4 border-y border-[#E5E3DC]">
              <div>
                <p className="text-xs text-[#64748B]">Completion</p>
                <p className="font-mono text-lg font-semibold text-[#0F2342] tabular-nums mt-0.5">
                  {selectedVendor.orderCompletionRate}%
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Defect Rate</p>
                <p className="font-mono text-lg font-semibold text-[#0F2342] tabular-nums mt-0.5">
                  {selectedVendor.defectRate}%
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Compliance</p>
                <p className="font-mono text-lg font-semibold text-[#0F2342] tabular-nums mt-0.5">
                  {selectedVendor.complianceScore}/100
                </p>
              </div>
            </div>

            <div className="text-sm space-y-2 text-[#475569]">
              <p>
                <span className="font-medium text-[#0F2342]">Contact:</span> {selectedVendor.email} ·{' '}
                {selectedVendor.phone}
              </p>
              <p>
                <span className="font-medium text-[#0F2342]">Address:</span> {selectedVendor.address}
              </p>
              <p>
                <span className="font-medium text-[#0F2342]">Products:</span>{' '}
                {selectedVendor.products.join(', ') || 'Not specified'}
              </p>
              {selectedVendor.notes && (
                <p className="pt-1 text-[#64748B]">{selectedVendor.notes}</p>
              )}
            </div>

            {/* Compliance Documents */}
            <div className="pt-4 border-t border-[#E5E3DC]">
              <h4 className="text-sm font-semibold text-[#0F2342] mb-3">
                Compliance documents ({selectedVendor.documents.length})
              </h4>
              <div className="divide-y divide-[#E5E3DC]">
                {selectedVendor.documents.map((doc) => (
                  <div key={doc.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-[#0F2342]">{doc.name}</p>
                      <p className="text-[#64748B]">
                        {doc.type} {doc.expiryDate ? `· Expires ${doc.expiryDate}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-medium ${
                        doc.status === 'Expiring'
                          ? 'text-amber-700'
                          : doc.status === 'Pending'
                            ? 'text-[#64748B]'
                            : 'text-emerald-700'
                      }`}
                    >
                      {doc.status}
                    </span>
                  </div>
                ))}
                {selectedVendor.documents.length === 0 && (
                  <p className="text-xs text-[#64748B] py-2">No compliance documents attached yet.</p>
                )}
              </div>

              {canEdit && (
                <form onSubmit={handleAddDoc} className="mt-4 pt-3 border-t border-[#E5E3DC] space-y-2.5">
                  <p className="text-xs font-medium text-[#475569]">Attach supporting document record</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      type="text"
                      value={docForm.name}
                      onChange={(e) => setDocForm((d) => ({ ...d, name: e.target.value }))}
                      placeholder="e.g. ISO 9001 Cert 2027.pdf"
                      className="px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <select
                      value={docForm.type}
                      onChange={(e) => setDocForm((d) => ({ ...d, type: e.target.value }))}
                      className="px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option value="ISO">ISO Certification</option>
                      <option value="Tax">Tax / GST</option>
                      <option value="Insurance">Insurance</option>
                      <option value="ESG">ESG / Sustainability</option>
                      <option value="NDA">NDA</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={docForm.expiryDate}
                      onChange={(e) => setDocForm((d) => ({ ...d, expiryDate: e.target.value }))}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#CBD5E1] focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Add Record
                    </button>
                  </div>
                </form>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40">
          <div className="bg-white border border-[#E5E3DC] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-xl font-bold text-[#0F2342]">
                {modalMode === 'edit' ? 'Edit vendor profile' : 'Register new vendor'}
              </h3>
              <button onClick={() => setModalMode(null)} className="p-1.5 text-[#64748B] hover:text-[#0F2342] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveVendor} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Company Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Business Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  >
                    {CATEGORIES.slice(1).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Company Email</label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Contact Number</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">City</label>
                  <input
                    required
                    value={form.city}
                    onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as VendorStatus }))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  >
                    <option value="Active">Active</option>
                    <option value="Onboarding">Onboarding</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Suspended">Suspended</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Street Address</label>
                <input
                  required
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Products & Services (comma-separated)
                </label>
                <input
                  value={form.productsText}
                  onChange={(e) => setForm((f) => ({ ...f, productsText: e.target.value }))}
                  placeholder="Servo Drives, Control Panels, Sensors"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Quality (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.qualityRating}
                    onChange={(e) => setForm((f) => ({ ...f, qualityRating: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Delivery %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.deliveryReliability}
                    onChange={(e) => setForm((f) => ({ ...f, deliveryReliability: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Completion %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.orderCompletionRate}
                    onChange={(e) => setForm((f) => ({ ...f, orderCompletionRate: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Defect Rate %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={form.defectRate}
                    onChange={(e) => setForm((f) => ({ ...f, defectRate: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Compliance (0–100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.complianceScore}
                    onChange={(e) => setForm((f) => ({ ...f, complianceScore: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Price Consistency</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.priceConsistency}
                    onChange={(e) => setForm((f) => ({ ...f, priceConsistency: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E5E3DC]">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : modalMode === 'edit' ? 'Save Changes' : 'Register Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
