/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import type { UserRole, WorkspaceSnapshot } from './shared/types.ts';
import { api, setAuthToken } from './lib/api.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthView } from './components/AuthView.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { AppShell, type PageId } from './components/AppShell.tsx';
import { DashboardView } from './components/views/DashboardView.tsx';
import { VendorsView } from './components/views/VendorsView.tsx';
import { QuotationsView } from './components/views/QuotationsView.tsx';
import { AIEvaluationView } from './components/views/AIEvaluationView.tsx';
import { WhatIfSimulatorView } from './components/views/WhatIfSimulatorView.tsx';
import { WorkflowView } from './components/views/WorkflowView.tsx';
import { ContractsView } from './components/views/ContractsView.tsx';
import { AnalyticsView } from './components/views/AnalyticsView.tsx';
import { AssistantView } from './components/views/AssistantView.tsx';
import { SettingsIntegrationsView } from './components/views/SettingsIntegrationsView.tsx';

type Screen = 'landing' | 'auth' | 'onboarding' | 'app';

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedPrId, setSelectedPrId] = useState<string>('pr_servo_2026');
  const [launching, setLaunching] = useState(false);

  async function handleLaunchDemo() {
    setLaunching(true);
    try {
      const res = await api.demoLogin('admin');
      setAuthToken(res.token);
      setSnapshot(res.snapshot);
      setSelectedPrId(res.snapshot.purchaseRequests[0]?.id || '');
      setActivePage('dashboard');
      setScreen('app');
    } catch {
      setAuthMode('login');
      setScreen('auth');
    } finally {
      setLaunching(false);
    }
  }

  async function handleSwitchRole(role: UserRole) {
    try {
      const res = await api.demoLogin(role);
      setAuthToken(res.token);
      setSnapshot(res.snapshot);
    } catch (err) {
      console.error('Role switch failed:', err);
    }
  }

  function handleNavigate(page: PageId, prId?: string) {
    if (prId) setSelectedPrId(prId);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSignOut() {
    setAuthToken(null);
    setSnapshot(null);
    setScreen('landing');
  }

  if (launching) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold text-[#0F2342]">ProcuraAI</p>
          <p className="text-sm text-[#64748B]">Loading demo procurement workspace...</p>
        </div>
      </div>
    );
  }

  if (screen === 'landing') {
    return (
      <LandingPage
        onLaunchDemo={() => void handleLaunchDemo()}
        onOpenAuth={(mode) => {
          setAuthMode(mode);
          setScreen('auth');
        }}
      />
    );
  }

  if (screen === 'auth') {
    return (
      <AuthView
        initialMode={authMode}
        onBack={() => setScreen('landing')}
        onAuthenticated={(nextSnapshot, needsOnboarding) => {
          setSnapshot(nextSnapshot);
          setSelectedPrId(nextSnapshot.purchaseRequests[0]?.id || '');
          setActivePage('dashboard');
          setScreen(needsOnboarding ? 'onboarding' : 'app');
        }}
      />
    );
  }

  if (screen === 'onboarding' && snapshot) {
    return (
      <OnboardingModal
        snapshot={snapshot}
        onComplete={(next) => {
          setSnapshot(next);
          setScreen('app');
        }}
        onSkip={() => setScreen('app')}
      />
    );
  }

  if (!snapshot) {
    return (
      <LandingPage
        onLaunchDemo={() => void handleLaunchDemo()}
        onOpenAuth={(mode) => {
          setAuthMode(mode);
          setScreen('auth');
        }}
      />
    );
  }

  return (
    <AppShell
      activePage={activePage}
      onNavigate={handleNavigate}
      snapshot={snapshot}
      onSwitchRole={(role) => void handleSwitchRole(role)}
      onSignOut={handleSignOut}
    >
      {activePage === 'dashboard' && (
        <DashboardView snapshot={snapshot} onNavigate={handleNavigate} />
      )}
      {activePage === 'vendors' && (
        <VendorsView snapshot={snapshot} onSnapshotUpdate={setSnapshot} />
      )}
      {activePage === 'quotations' && (
        <QuotationsView
          snapshot={snapshot}
          selectedPrId={selectedPrId}
          onSelectPr={setSelectedPrId}
          onSnapshotUpdate={setSnapshot}
          onNavigate={handleNavigate}
        />
      )}
      {activePage === 'evaluation' && (
        <AIEvaluationView
          snapshot={snapshot}
          selectedPrId={selectedPrId}
          onSelectPr={setSelectedPrId}
          onSnapshotUpdate={setSnapshot}
          onNavigate={handleNavigate}
        />
      )}
      {activePage === 'simulator' && (
        <WhatIfSimulatorView
          snapshot={snapshot}
          selectedPrId={selectedPrId}
          onSelectPr={setSelectedPrId}
          onNavigate={handleNavigate}
        />
      )}
      {(activePage === 'requests' || activePage === 'approvals') && (
        <WorkflowView
          mode={activePage}
          snapshot={snapshot}
          selectedPrId={selectedPrId}
          onSelectPr={setSelectedPrId}
          onSnapshotUpdate={setSnapshot}
          onNavigate={handleNavigate}
        />
      )}
      {activePage === 'contracts' && (
        <ContractsView snapshot={snapshot} onSnapshotUpdate={setSnapshot} />
      )}
      {activePage === 'analytics' && <AnalyticsView snapshot={snapshot} />}
      {activePage === 'assistant' && (
        <AssistantView snapshot={snapshot} onSnapshotUpdate={setSnapshot} />
      )}
      {activePage === 'settings' && (
        <SettingsIntegrationsView snapshot={snapshot} onSnapshotUpdate={setSnapshot} />
      )}
    </AppShell>
  );
}
