import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import type { PruneReceipt, WorkspaceSnapshot } from '../../shared/types.ts';
import { api } from '../../lib/api.ts';

interface AssistantViewProps {
  snapshot: WorkspaceSnapshot;
  onSnapshotUpdate: (next: WorkspaceSnapshot) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  receipt?: PruneReceipt;
  error?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Which vendor offers the best overall value for PR-2026-041?',
  'Compare all quotations for the servo drive purchase request.',
  'Which suppliers currently have poor delivery performance?',
  'What are our potential procurement savings right now?',
  'Which contracts are expiring soon and need attention?',
];

export function AssistantView({ snapshot, onSnapshotUpdate }: AssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        `Hello ${snapshot.user.name.split(' ')[0]}. I answer procurement questions using only ${snapshot.organization.name}'s live vendor, quotation, contract, and evaluation records. Ask me to compare bids, explain a ranking, or flag supplier delivery risks.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg]
      .filter((m) => m.id !== 'welcome' && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);

    try {
      const res = await api.askAssistant(trimmed, nextHistory.slice(0, -1));
      onSnapshotUpdate(res.snapshot);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          receipt: res.receipt,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: (err as Error).message,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleVoiceToggle() {
    type SpeechRecognitionLike = {
      lang: string;
      interimResults: boolean;
      onresult: (event: { results: { 0: { 0: { transcript: string } } } }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setMessages((prev) => [
        ...prev,
        {
          id: `v_${Date.now()}`,
          role: 'assistant',
          content:
            'Browser speech recognition is unavailable here. For live voice procurement queries, configure the Gnani.ai server adapter in Settings & Integrations.',
          error: true,
        },
      ]);
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Prompt Library */}
      <aside className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
        <div>
          <p className="text-xs font-medium text-[#5B21B6]">Grounded Workspace Assistant</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[#0F2342]">
            Suggested questions
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Every query passes through the server PII shield and logs a signed gateway receipt.
          </p>
        </div>

        <div className="space-y-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              disabled={loading}
              onClick={() => void sendQuestion(q)}
              className="w-full text-left p-3 text-xs font-medium text-[#334155] bg-[#F8F7F4] border border-[#E5E3DC] rounded-lg hover:border-[#1D4ED8] hover:text-[#0F2342] transition-colors cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="pt-4 border-t border-[#E5E3DC] text-xs text-[#64748B] space-y-1">
          <p className="font-medium text-[#0F2342]">Gateway status</p>
          <p className="font-mono tabular-nums">
            Mode: {snapshot.gatewayStatus.mode === 'live-prune' ? 'Live Prune Gateway' : snapshot.gatewayStatus.mode === 'gemini-direct-metered' ? 'Gemini Server (Metered)' : 'Not configured'}
          </p>
          <p className="font-mono tabular-nums">
            Cache hits: {snapshot.gatewayStatus.cacheHits} / {snapshot.gatewayStatus.totalRequests}
          </p>
        </div>
      </aside>

      {/* Right Chat Stream */}
      <section className="lg:col-span-8 bg-white border border-[#E5E3DC] rounded-xl flex flex-col h-[calc(100vh-11rem)] min-h-[520px]">
        <div className="px-6 py-4 border-b border-[#E5E3DC]">
          <h3 className="font-display text-base font-semibold text-[#0F2342]">
            ProcuraAI Assistant
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Answers strictly from current vendors, quotations, contracts, and scoring weights
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'bg-[#0F2342] text-white'
                    : msg.error
                      ? 'bg-red-50 text-red-900 border border-red-200'
                      : 'bg-[#F8F7F4] text-[#0F172A] border border-[#E5E3DC]'
                }`}
              >
                {msg.content}
              </div>
              {msg.receipt && (
                <p className="mt-1.5 text-[11px] font-mono text-[#64748B]">
                  {msg.receipt.provider === 'prune' ? 'Prune' : 'Gemini'} · Receipt {msg.receipt.id} ·{' '}
                  {msg.receipt.latencyMs}ms
                  {msg.receipt.cacheHit ? ' · Cache Hit' : ''}
                  {msg.receipt.piiRedactedCount > 0
                    ? ` · ${msg.receipt.piiRedactedCount} PII masked`
                    : ''}
                </p>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-start">
              <div className="bg-[#F8F7F4] border border-[#E5E3DC] rounded-xl px-4 py-3 text-sm text-[#64748B]">
                Querying procurement records...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="p-4 border-t border-[#E5E3DC] flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleVoiceToggle}
            title="Voice input (Browser speech fallback for Gnani.ai adapter)"
            className={`p-2.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'border-red-400 bg-red-50 text-red-700'
                : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#0F2342]'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about vendor rankings, savings, risks, or contract renewals..."
            className="flex-1 px-4 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2342] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
