import { ArrowRight, Check, Scale, SlidersHorizontal, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { motion } from 'motion/react';

interface LandingPageProps {
  onLaunchDemo: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export function LandingPage({ onLaunchDemo, onOpenAuth }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F8F7F4]/92 backdrop-blur-md border-b border-[#E5E3DC]">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#0F2342] whitespace-nowrap shrink-0"
          >
            ProcuraAI
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#475569]">
            <a href="#engine" className="hover:text-[#0F2342] transition-colors whitespace-nowrap shrink-0">
              Decision Engine
            </a>
            <a href="#simulator" className="hover:text-[#0F2342] transition-colors whitespace-nowrap shrink-0">
              Simulator
            </a>
            <a href="#workflow" className="hover:text-[#0F2342] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#architecture" className="hover:text-[#0F2342] transition-colors whitespace-nowrap shrink-0">
              Integrations
            </a>
          </nav>

          <button
            onClick={onLaunchDemo}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Launch Workspace
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-[1280px] mx-auto px-6 lg:px-10 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between py-2"
            >
              <div>
                <p className="text-sm font-medium text-[#1D4ED8] mb-5">
                  Enterprise Procurement Intelligence · HackOdisha 6.0
                </p>
                <h1 className="font-display font-bold tracking-tight text-[#0F2342] leading-[1.08] text-[clamp(2.3rem,4.1vw,3.65rem)] max-w-xl">
                  Smarter vendor decisions with zero guesswork.
                </h1>
                <p className="mt-6 text-[17px] leading-relaxed text-[#475569] max-w-lg">
                  ProcuraAI compares vendor quotations, scores suppliers on price, quality, delivery,
                  and compliance, and explains every recommendation so sourcing and finance teams
                  approve with complete transparency.
                </p>
              </div>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Live Demo
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onOpenAuth('login')}
                  className="px-5 py-3 text-sm font-semibold text-[#0F2342] border border-[#CBD5E1] bg-white rounded-lg hover:border-[#0F2342] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In or Register
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#E5E3DC] bg-[#E2E8F0] min-h-[320px] lg:min-h-[430px]"
            >
              <img
                src="/src/assets/images/hero_procurement_studio_1797097709525.jpg"
                alt="Enterprise procurement team reviewing vendor evaluations around a modern oak table"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F2342]/75 via-[#0F2342]/15 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                <p className="text-xs font-medium text-white/80">
                  Flagship Demo Scenario · PR-2026-041
                </p>
                <p className="mt-1 font-display text-lg font-semibold leading-snug">
                  50 Industrial Servo Drives — 3 Normalized Bids Evaluated Live
                </p>
                <p className="mt-1.5 text-sm text-white/85 font-mono tabular-nums">
                  Kalinga ElectroSystems ranks #1 (93.8/100) ahead of lowest-price bid Apex (82.4/100)
                </p>
              </div>
            </motion.div>
          </div>

          {/* Full-width Proof Strip below hero split */}
          <div className="mt-14 pt-8 border-t border-[#E5E3DC] grid grid-cols-2 md:grid-cols-4 gap-8">
            <div>
              <p className="font-mono text-2xl lg:text-3xl font-semibold text-[#0F2342] tabular-nums">
                5 Pillars
              </p>
              <p className="mt-1 text-sm text-[#475569]">Deterministic weighted scoring model</p>
            </div>
            <div>
              <p className="font-mono text-2xl lg:text-3xl font-semibold text-[#0F2342] tabular-nums">
                0 ms
              </p>
              <p className="mt-1 text-sm text-[#475569]">Instant What-If Simulator recalculation</p>
            </div>
            <div>
              <p className="font-mono text-2xl lg:text-3xl font-semibold text-[#0F2342] tabular-nums">
                4 Roles
              </p>
              <p className="mt-1 text-sm text-[#475569]">Admin, Procurement, Finance & Approver</p>
            </div>
            <div>
              <p className="font-mono text-2xl lg:text-3xl font-semibold text-[#0F2342] tabular-nums">
                100%
              </p>
              <p className="mt-1 text-sm text-[#475569]">Explainable AI grounded in real records</p>
            </div>
          </div>
        </section>

        {/* Core Capabilities Asymmetric Bento */}
        <section id="engine" className="border-t border-[#E5E3DC] bg-white">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-20">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#1D4ED8]">Platform Capabilities</p>
              <h2 className="mt-2 font-display text-3xl lg:text-4xl font-bold tracking-tight text-[#0F2342]">
                Built for procurement decisions that must stand up to finance audits.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Wide Marquee Card */}
              <div className="lg:col-span-7 rounded-2xl border border-[#E5E3DC] bg-[#F8F7F4] p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-sm font-medium text-[#0F2342]">
                    <Scale className="w-4 h-4 text-[#1D4ED8]" />
                    <span>01. Explainable AI Procurement Decision Engine</span>
                  </div>
                  <h3 className="mt-4 font-display text-2xl font-semibold text-[#0F2342]">
                    Never choose a supplier on lowest sticker price alone.
                  </h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#475569] max-w-xl">
                    Every vendor score is calculated transparently using configurable weights across
                    price competitiveness, quality, delivery reliability, order history, and
                    compliance. AI explains the exact math and flags missing documents—never inventing
                    metrics.
                  </p>
                </div>

                <div className="mt-8 grid grid-cols-5 gap-3 pt-6 border-t border-[#E5E3DC]">
                  {[
                    ['Price', '30%'],
                    ['Quality', '25%'],
                    ['Delivery', '20%'],
                    ['History', '15%'],
                    ['Compliance', '10%'],
                  ].map(([label, weight]) => (
                    <div key={label}>
                      <p className="font-mono text-lg font-semibold text-[#0F2342] tabular-nums">
                        {weight}
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5">{label}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Supply Network Image Card */}
              <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#E5E3DC] bg-[#0F2342] relative min-h-[280px]">
                <img
                  src="/src/assets/images/showcase_supply_network_1797097710139.jpg"
                  alt="Automated precision electronics and industrial supply facility"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F2342]/80 via-[#0F2342]/20 to-transparent" />
                <div className="absolute bottom-6 left-6 right-6 text-white">
                  <p className="text-sm font-semibold">Supplier Performance & Contract Tracking</p>
                  <p className="text-xs text-white/80 mt-1">
                    Track on-time deliveries, defect rates, expiry reminders, and category risk in one
                    workspace.
                  </p>
                </div>
              </div>

              {/* Three Focused Capability Blocks */}
              <div id="simulator" className="lg:col-span-4 rounded-2xl border border-[#E5E3DC] bg-white p-7">
                <SlidersHorizontal className="w-5 h-5 text-[#5B21B6]" />
                <h3 className="mt-4 font-display text-lg font-semibold text-[#0F2342]">
                  02. What-If Procurement Simulator
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Adjust vendor quotes, lead times, quality scores, and policy weights in real time to
                  compare before-and-after rankings, cost shifts, and risk impact.
                </p>
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#E5E3DC] bg-white p-7">
                <FileSpreadsheet className="w-5 h-5 text-[#1D4ED8]" />
                <h3 className="mt-4 font-display text-lg font-semibold text-[#0F2342]">
                  03. Smart Quotation Normalization
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Import CSV files or extract structured line items from supplier emails. Compare
                  landed value including taxes, freight, warranty, and payment terms side by side.
                </p>
              </div>

              <div id="workflow" className="lg:col-span-4 rounded-2xl border border-[#E5E3DC] bg-white p-7">
                <ShieldCheck className="w-5 h-5 text-[#0F2342]" />
                <h3 className="mt-4 font-display text-lg font-semibold text-[#0F2342]">
                  04. Role-Based Approvals & POs
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Route requests through procurement review, finance sign-off, and executive approval
                  with immutable audit logs and one-click purchase order generation.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Modular Gateway & Sponsor Architecture */}
        <section id="architecture" className="max-w-[1280px] mx-auto px-6 lg:px-10 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <p className="text-sm font-medium text-[#1D4ED8]">Modular Integration Architecture</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F2342]">
                Honest, pluggable adapters with Prune gateway metering.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[#475569]">
                AI calls run strictly server-side with automatic PII redaction, SHA-256 semantic
                caching, spend estimation, and HMAC-signed decision receipts. Sponsor connectors
                clearly indicate live versus credential-pending status—no fabricated scans or mock
                success claims.
              </p>
              <button
                onClick={onLaunchDemo}
                className="mt-7 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer"
              >
                Explore the Full Platform
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 divide-y divide-[#E5E3DC] border-t border-b border-[#E5E3DC]">
              {[
                ['Prune LLM Gateway', 'OpenAI-compatible routing, PII shielding, caching & signed receipts'],
                ['Graphify', 'Vendor-to-category dependency map rendered from live org records'],
                ['Adaption', 'Modular adapter contract for external supplier risk intelligence'],
                ['ArgosX', 'Security verification hook ready for live API credentials'],
                ['Teamski', 'Webhook integration point for team approval alerts'],
                ['Gnani.ai', 'Voice procurement query adapter with browser dictation fallback'],
              ].map(([name, desc]) => (
                <div key={name} className="py-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#1D4ED8] mt-1 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-[#0F2342]">{name}</p>
                      <p className="text-sm text-[#64748B]">{desc}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E3DC] bg-white">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#64748B]">
          <p className="font-display font-semibold text-[#0F2342]">ProcuraAI</p>
          <p>Smarter Vendor Decisions. Transparent Procurement. Zero Guesswork.</p>
          <p>HackOdisha 6.0 Build</p>
        </div>
      </footer>
    </div>
  );
}
