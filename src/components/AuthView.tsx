import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import type { UserRole, WorkspaceSnapshot } from '../shared/types.ts';
import { api, setAuthToken } from '../lib/api.ts';

interface AuthViewProps {
  initialMode: 'login' | 'register';
  onBack: () => void;
  onAuthenticated: (snapshot: WorkspaceSnapshot, needsOnboarding?: boolean) => void;
}

const DEMO_ROLES: { role: UserRole; name: string; title: string; scope: string }[] = [
  {
    role: 'admin',
    name: 'Priya Sharma',
    title: 'Admin',
    scope: 'Full platform, weights, integrations & executive approval',
  },
  {
    role: 'procurement_manager',
    name: 'Arjun Mehta',
    title: 'Procurement Manager',
    scope: 'Vendors, quotations, AI ranking & purchase requests',
  },
  {
    role: 'finance_manager',
    name: 'Ananya Verma',
    title: 'Finance Manager',
    scope: 'Budget review, contract oversight & financial approval',
  },
  {
    role: 'approver',
    name: 'Rohan Kulkarni',
    title: 'Approver',
    scope: 'Review purchase requirements & submit approval decisions',
  },
];

export function AuthView({ initialMode, onBack, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('admin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleDemoRole(targetRole: UserRole) {
    setError('');
    setLoading(true);
    try {
      const res = await api.demoLogin(targetRole);
      setAuthToken(res.token);
      onAuthenticated(res.snapshot, false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await api.register({
          name,
          email,
          password,
          role,
          orgName: orgName.trim() || undefined,
        });
        setAuthToken(res.token);
        onAuthenticated(res.snapshot, Boolean(orgName.trim()));
      } else {
        const res = await api.login(email, password);
        setAuthToken(res.token);
        onAuthenticated(res.snapshot, false);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
      <header className="border-b border-[#E5E3DC] bg-white">
        <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#475569] hover:text-[#0F2342] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to ProcuraAI
          </button>
          <span className="font-display text-lg font-bold text-[#0F2342]">ProcuraAI</span>
        </div>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left: Instant Demo Workspace Personas */}
        <section className="lg:col-span-6">
          <p className="text-sm font-medium text-[#1D4ED8]">HackOdisha 6.0 Demo Workspace</p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F2342]">
            Explore BharatPrecision Industries as any procurement role.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#475569]">
            Pre-loaded with 6 suppliers, 7 normalized vendor quotations, approval histories, 4
            contracts, and the flagship Servo Drive evaluation scenario. Switch roles anytime inside
            the workspace.
          </p>

          <div className="mt-8 space-y-3">
            {DEMO_ROLES.map((item) => (
              <button
                key={item.role}
                disabled={loading}
                onClick={() => handleDemoRole(item.role)}
                className="w-full text-left p-4 rounded-xl bg-white border border-[#E5E3DC] hover:border-[#1D4ED8] transition-colors flex items-center justify-between gap-4 cursor-pointer disabled:opacity-60"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F2342]">
                    {item.name} <span className="font-normal text-[#64748B]">· {item.title}</span>
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">{item.scope}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </button>
            ))}
          </div>

          <div className="mt-6 flex items-center gap-2 text-xs text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#0F2342] shrink-0" />
            <span>
              Sessions use signed server-side Bearer tokens held in memory. Passwords are hashed
              with scrypt.
            </span>
          </div>
        </section>

        {/* Right: Standard Email / Password Auth */}
        <section className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-2xl p-8">
          <div className="flex items-center gap-1 p-1 bg-[#F2F1EC] rounded-lg w-fit mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#0F2342] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#0F2342] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="font-display text-xl font-semibold text-[#0F2342]">
            {mode === 'login' ? 'Sign in to your account' : 'Create a ProcuraAI account'}
          </h2>
          <p className="text-sm text-[#64748B] mt-1">
            {mode === 'login'
              ? 'Use the email and password registered in this workspace.'
              : 'Register your user account and optionally name your organization to launch onboarding.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1.5">Full Name</label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Tanya Garg"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1.5">
                      Organization Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="e.g. Kalinga Robotics"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#475569] mb-1.5">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option value="admin">Admin</option>
                      <option value="procurement_manager">Procurement Manager</option>
                      <option value="finance_manager">Finance Manager</option>
                      <option value="approver">Approver</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">Work Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">Password</label>
              <input
                required
                type="password"
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account & Continue'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
