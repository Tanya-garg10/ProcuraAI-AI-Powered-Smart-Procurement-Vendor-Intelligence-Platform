import { useState, type FormEvent } from 'react';
import type { WorkspaceSnapshot } from '../shared/types.ts';
import { api } from '../lib/api.ts';

interface OnboardingModalProps {
  snapshot: WorkspaceSnapshot;
  onComplete: (next: WorkspaceSnapshot) => void;
  onSkip: () => void;
}

export function OnboardingModal({ snapshot, onComplete, onSkip }: OnboardingModalProps) {
  const [name, setName] = useState(snapshot.organization.name);
  const [industry, setIndustry] = useState(snapshot.organization.industry);
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'EUR'>(snapshot.organization.currency);
  const [annualBudget, setAnnualBudget] = useState(snapshot.organization.annualBudget);
  const [country, setCountry] = useState(snapshot.organization.country);
  const [gstOrTaxId, setGstOrTaxId] = useState(snapshot.organization.gstOrTaxId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const next = await api.updateOrganization({
        name,
        industry,
        currency,
        annualBudget: Number(annualBudget),
        country,
        gstOrTaxId,
        onboardingComplete: true,
      });
      onComplete(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-white border border-[#E5E3DC] rounded-2xl p-8 space-y-6">
        <div>
          <p className="text-sm font-medium text-[#1D4ED8]">Organization Onboarding</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#0F2342]">
            Configure your procurement workspace
          </h1>
          <p className="mt-2 text-sm text-[#64748B]">
            Confirm your currency, annual spend baseline, and organization profile before entering
            ProcuraAI.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Organization Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Industry Sector</label>
              <input
                required
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Primary Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD' | 'EUR')}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Annual Spend Budget</label>
              <input
                type="number"
                required
                min={0}
                value={annualBudget}
                onChange={(e) => setAnnualBudget(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Country</label>
              <input
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">GST / Tax ID (Optional)</label>
            <input
              value={gstOrTaxId}
              onChange={(e) => setGstOrTaxId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="pt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onSkip}
              className="text-sm font-medium text-[#64748B] hover:text-[#0F2342] cursor-pointer"
            >
              Skip for now
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Enter Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
