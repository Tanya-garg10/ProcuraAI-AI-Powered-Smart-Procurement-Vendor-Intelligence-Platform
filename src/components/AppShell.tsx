import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Scale,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { SafeUser, UserRole, WorkspaceSnapshot } from '../shared/types.ts';

export type PageId =
  | 'dashboard'
  | 'vendors'
  | 'quotations'
  | 'evaluation'
  | 'simulator'
  | 'requests'
  | 'approvals'
  | 'contracts'
  | 'analytics'
  | 'assistant'
  | 'settings';

interface AppShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  snapshot: WorkspaceSnapshot;
  onSwitchRole: (role: UserRole) => void;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_GROUPS: {
  label: string;
  items: { id: PageId; title: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard },
      { id: 'analytics', title: 'Supplier Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Sourcing & AI',
    items: [
      { id: 'vendors', title: 'Vendors', icon: Building2 },
      { id: 'quotations', title: 'Quotations', icon: FileSpreadsheet },
      { id: 'evaluation', title: 'AI Evaluation', icon: Scale },
      { id: 'simulator', title: 'What-If Simulator', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Governance',
    items: [
      { id: 'requests', title: 'Purchase Requests', icon: ClipboardCheck },
      { id: 'approvals', title: 'Approval Workflow', icon: ClipboardCheck },
      { id: 'contracts', title: 'Contracts', icon: FileText },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { id: 'assistant', title: 'AI Assistant', icon: MessageSquareText },
      { id: 'settings', title: 'Settings & Integrations', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Executive Dashboard',
  vendors: 'Vendor Management',
  quotations: 'Quotation Comparison',
  evaluation: 'AI Vendor Evaluation',
  simulator: 'What-If Procurement Simulator',
  requests: 'Purchase Requests',
  approvals: 'Approval Workflow',
  contracts: 'Contract Management',
  analytics: 'Supplier Analytics',
  assistant: 'AI Procurement Assistant',
  settings: 'Settings & Integrations',
};

const ROLE_TEXT: Record<UserRole, string> = {
  admin: 'Admin',
  procurement_manager: 'Procurement Manager',
  finance_manager: 'Finance Manager',
  approver: 'Approver',
};

function UserAvatar({ user }: { user: SafeUser }) {
  return (
    <div className="w-8 h-8 rounded-full overflow-hidden border border-[#E5E3DC] bg-[#E2E8F0] shrink-0">
      <img
        src={user.avatarUrl}
        alt={user.name}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export function AppShell({
  activePage,
  onNavigate,
  snapshot,
  onSwitchRole,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const pendingCount = snapshot.purchaseRequests.filter(
    (p) => p.status === 'Submitted' || p.status === 'Under Review' || p.status === 'Finance Approved'
  ).length;

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white border-r border-[#E5E3DC]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E5E3DC] shrink-0">
        <button
          onClick={() => onNavigate('dashboard')}
          className="font-display text-lg font-bold tracking-tight text-[#0F2342] whitespace-nowrap cursor-pointer"
        >
          ProcuraAI
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F2342]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-3 border-b border-[#E5E3DC]">
        <p className="text-xs font-medium text-[#64748B]">Organization</p>
        <p className="text-sm font-semibold text-[#0F2342] truncate mt-0.5">
          {snapshot.organization.name}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 text-[11px] font-medium text-[#64748B] mb-1.5">{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                const count = item.id === 'approvals' ? pendingCount : 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0F2342] text-white'
                        : 'text-[#475569] hover:bg-[#F2F1EC] hover:text-[#0F2342]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.title}</span>
                    </span>
                    {count > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-white/85' : 'text-[#1D4ED8]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-[#E5E3DC] shrink-0">
        <div className="flex items-center gap-2.5">
          <UserAvatar user={snapshot.user} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#0F2342] truncate">{snapshot.user.name}</p>
            <p className="text-xs text-[#64748B] truncate">{ROLE_TEXT[snapshot.user.role]}</p>
          </div>
          <button
            onClick={onSignOut}
            title="Sign out"
            className="p-1.5 text-[#64748B] hover:text-[#0F2342] rounded-md hover:bg-[#F2F1EC] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[272px] max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#F8F7F4]/95 backdrop-blur-md border-b border-[#E5E3DC] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-[#E5E3DC] bg-white text-[#0F2342]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#64748B] hidden sm:inline truncate">
                {snapshot.organization.name}
              </span>
              <span className="text-[#CBD5E1] hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-[#0F2342] truncate">
                {PAGE_TITLES[activePage]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <label className="hidden sm:flex items-center gap-2 text-xs text-[#64748B]">
              <span>Demo Role</span>
              <select
                value={snapshot.user.role}
                onChange={(e) => onSwitchRole(e.target.value as UserRole)}
                className="px-2.5 py-1.5 text-xs font-medium text-[#0F2342] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8] cursor-pointer"
              >
                <option value="admin">Admin</option>
                <option value="procurement_manager">Procurement Manager</option>
                <option value="finance_manager">Finance Manager</option>
                <option value="approver">Approver</option>
              </select>
            </label>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
