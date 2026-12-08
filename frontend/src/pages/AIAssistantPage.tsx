import React, { useState, useEffect, useRef } from 'react';
import { 
  Bot, 
  Send, 
  Sparkles, 
  User, 
  CheckCircle, 
  ArrowRight,
  ShieldAlert,
  Briefcase,
  FileCheck,
  Users,
  Calendar,
  Mail,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  Activity,
  MessageCircleHeart
} from 'lucide-react';
import api from '../services/api';
import { ChatMessage } from '../types';
import { MarkdownContent } from '../components/MarkdownContent';
import { StructuredJobCard, StructuredJob } from '../components/StructuredJobCard';
import { StructuredCandidateCard, StructuredCandidate } from '../components/StructuredCandidateCard';
import { StructuredInterviewCard, StructuredInterview } from '../components/StructuredInterviewCard';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { Avatar } from '../components/Avatar';
import { getErrorMessage } from '../utils/formatters';

const AGENT_NAMES: Record<string, string> = {
  'Job Management Agent': 'Jobs helper',
  'Resume Screening Agent': 'Screening helper',
  'Candidate Management Agent': 'Candidates helper',
  'Interview Scheduling Agent': 'Scheduling helper',
  'Candidate Communication Agent': 'Email helper',
  'Recruitment Analytics Agent': 'Insights helper',
};
const friendlyAgent = (name?: string) => (name ? AGENT_NAMES[name] ?? name : 'HirePilot');

export const AIAssistantPage: React.FC = () => {
  const { notify } = useToast();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: "Hi! I'm **HirePilot**, your hiring sidekick. 👋\n\nI can draft job posts, find your strongest candidates, line up interviews and write friendly emails. Pick one of the ideas above or just tell me what you need, in your own words. I'll always check with you before anything is sent or published.",
      agent_name: 'HirePilot',
      created_at: new Date().toISOString()
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [approvedActionId, setApprovedActionId] = useState<string | null>(null);
  const [expandedTraceId, setExpandedTraceId] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const sendPromptText = async (textToSend: string) => {
    if (!textToSend.trim() || loading) return;

    const newMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content: textToSend, created_at: new Date().toISOString() }
    ];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await api.post('/assistant/chat', {
        session_id: sessionId,
        message: textToSend
      });
      setSessionId(res.data.session_id);

      setMessages([
        ...newMessages,
        {
          role: 'assistant',
          content: res.data.message || res.data.reply,
          response_type: res.data.response_type || 'text',
          agent_name: res.data.agent_name || res.data.agent_used,
          structured_data: res.data.structured_data,
          action_required: res.data.action_required,
          approval_required: res.data.approval_required,
          approval_id: res.data.approval_id,
          metadata: res.data.metadata,
          created_at: new Date().toISOString()
        }
      ]);
    } catch (err) {
      setMessages([
        ...newMessages,
        {
          role: 'assistant',
          content: `Sorry, I couldn't finish that one. ${getErrorMessage(err)}`,
          agent_name: 'HirePilot',
          created_at: new Date().toISOString()
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPromptText(input);
    }
  };

  const handleApprove = async (approvalId: string) => {
    try {
      await api.post(`/approvals/${approvalId}/approve`);
      setApprovedActionId(approvalId);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: "Done! ✅ I've taken care of it. You can see the details any time on the Approvals page.",
          agent_name: 'HirePilot',
          created_at: new Date().toISOString()
        }
      ]);
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to process approval.'), 'error');
    }
  };

  const workflowScenarios = [
    {
      title: "Post a job",
      icon: Briefcase,
      color: "border-brand-200 text-brand-700 bg-brand-50 hover:bg-brand-100",
      prompt: "Create a job opening for a Backend Developer with 2 years of experience and skills in Python, FastAPI and PostgreSQL."
    },
    {
      title: "Find top matches",
      icon: FileCheck,
      color: "border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100",
      prompt: "Find the best candidates for the Backend Developer position."
    },
    {
      title: "Who's shortlisted?",
      icon: Users,
      color: "border-sky-200 text-sky-700 bg-sky-50 hover:bg-sky-100",
      prompt: "Show all shortlisted candidates."
    },
    {
      title: "Line up interviews",
      icon: Calendar,
      color: "border-amber-200 text-amber-700 bg-amber-50 hover:bg-amber-100",
      prompt: "Prepare interviews for the top three candidates."
    },
    {
      title: "Write invites",
      icon: Mail,
      color: "border-violet-200 text-violet-700 bg-violet-50 hover:bg-violet-100",
      prompt: "Draft interview invitations for the shortlisted candidates."
    }
  ];

  return (
    <div className="h-[calc(100dvh-5.5rem)] sm:h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-5rem)] max-w-5xl mx-auto flex flex-col bg-white border border-stone-200/80 rounded-2xl shadow-card overflow-hidden">
      {/* Header */}
      <div className="h-16 px-4 sm:px-6 border-b border-stone-200 flex items-center justify-between bg-white/90 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-400 flex items-center justify-center text-white">
            <MessageCircleHeart className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold text-stone-900">Ask HirePilot</h2>
            <p className="text-xs text-stone-500">Tell me what you need, in plain words</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
          <span className="text-xs font-medium text-emerald-700">Ready to help</span>
        </div>
      </div>

      {/* Quick Workflow Buttons */}
      <div className="px-4 sm:px-6 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center gap-2 overflow-x-auto">
        <span className="text-xs font-semibold text-stone-500 shrink-0 pr-1">Try:</span>
        {workflowScenarios.map((sc, idx) => (
          <button
            key={idx}
            onClick={() => sendPromptText(sc.prompt)}
            className={`px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0 ${sc.color}`}
          >
            <sc.icon className="w-3.5 h-3.5" />
            <span>{sc.title}</span>
          </button>
        ))}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 space-y-5 bg-stone-50/60">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex gap-2 sm:gap-3.5 min-w-0 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role !== 'user' && (
              <div className="hidden sm:flex w-8 h-8 rounded-full bg-accent-400 items-center justify-center shrink-0 text-white mt-1">
                <MessageCircleHeart className="w-4 h-4" />
              </div>
            )}

            <div className={`min-w-0 max-w-full sm:max-w-2xl rounded-2xl px-4 py-3 sm:px-5 sm:py-4 break-words text-sm leading-relaxed ${
              msg.role === 'user'
                ? 'bg-brand-600 text-white rounded-br-md [&_*]:!text-white'
                : 'bg-white border border-stone-200 text-stone-800 rounded-bl-md shadow-card'
            }`}>
              {msg.agent_name && (
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-xs font-bold text-brand-700">
                    {friendlyAgent(msg.agent_name)}
                  </span>
                  
                  {/* Expandable Execution Details Toggle */}
                  <button
                    onClick={() => setExpandedTraceId(expandedTraceId === idx ? null : idx)}
                    className="text-[10px] text-stone-600 hover:text-stone-900 flex items-center gap-1 transition-colors"
                  >
                    <span>Details</span>
                    {expandedTraceId === idx ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>
              )}

              {/* Technical Execution Details (Hidden by default) */}
              {expandedTraceId === idx && (
                <div className="mb-3 p-2.5 rounded-lg bg-white border border-stone-200 text-[11px] text-stone-600 space-y-1 font-mono break-words">
                  <div><strong>Handled by:</strong> {msg.agent_name}</div>
                  {msg.metadata?.routing_method && (
                    <div>
                      <strong>Routing:</strong>{' '}
                      {msg.metadata.routing_method === 'llm' ? 'LLM intent classification' : 'Keyword rules (no LLM key configured)'}
                    </div>
                  )}
                  {msg.response_type && <div><strong>Result type:</strong> {msg.response_type}</div>}
                  {msg.metadata?.reused_pending_approval && <div><strong>Approval:</strong> reused an identical pending request</div>}
                </div>
              )}

              {/* Markdown Rendered Content */}
              <MarkdownContent content={msg.content} />

              {/* Structured Job Cards */}
              {msg.structured_data?.jobs && (
                <div className="mt-4 space-y-2.5">
                  {(msg.structured_data.jobs as StructuredJob[]).map((job) => (
                    <StructuredJobCard key={job.id} job={job} />
                  ))}
                </div>
              )}

              {/* Structured Candidate Cards */}
              {msg.structured_data?.candidates && (
                <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                  {(msg.structured_data.candidates as StructuredCandidate[]).map((cand) => (
                    <StructuredCandidateCard key={cand.id} candidate={cand} />
                  ))}
                </div>
              )}

              {/* Structured Interview Cards */}
              {msg.structured_data?.interviews && (
                <div className="mt-4 space-y-2.5">
                  {(msg.structured_data.interviews as StructuredInterview[]).map((iv) => (
                    <StructuredInterviewCard key={iv.id} interview={iv} />
                  ))}
                </div>
              )}

              {/* Action Approval Card */}
              {(msg.action_required || msg.approval_required) && (
                <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold mb-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Waiting for your OK</span>
                  </div>
                  <p className="text-xs text-stone-700 mb-3">
                    {msg.action_required?.description || "I'll only go ahead once you approve this."}
                  </p>
                  
                  {approvedActionId === (msg.action_required?.approval_id || msg.approval_id) ? (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                      <Check className="w-3.5 h-3.5" />
                      <span>Approved and done</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleApprove(msg.action_required?.approval_id || msg.approval_id!)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all flex items-center gap-1.5  shadow-emerald-900/10"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>Looks good, go ahead</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {msg.role === 'user' && (
              <Avatar name={user?.full_name} size="sm" className="hidden sm:inline-flex mt-1" />
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex w-8 h-8 rounded-full bg-accent-400 items-center justify-center shrink-0 text-white">
              <MessageCircleHeart className="w-4 h-4" />
            </div>
            <div className="bg-white border border-stone-200 shadow-card rounded-2xl rounded-bl-md px-5 py-3 text-sm text-stone-600 flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce" />
              <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce [animation-delay:0.2s]" />
              <div className="w-2 h-2 rounded-full bg-brand-400 animate-bounce [animation-delay:0.4s]" />
              <span className="text-xs font-medium text-stone-500 ml-1">Thinking…</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 bg-white border-t border-stone-200">
        <div className="flex gap-3 items-end">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            disabled={loading}
            placeholder="Ask HirePilot… (Enter to send, Shift+Enter for a new line)"
            aria-label="Message the AI assistant"
            className="flex-1 max-h-32 min-h-[46px] resize-none bg-stone-50 border border-stone-300 rounded-xl px-4 py-3 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 transition-colors disabled:opacity-50"
          />
          <button
            onClick={() => sendPromptText(input)}
            disabled={!input.trim() || loading}
            aria-label="Send message"
            className="px-4 sm:px-5 py-3 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-medium transition-all shadow-lg shadow-brand-900/10 disabled:opacity-50 flex items-center gap-2 shrink-0 h-[46px]"
          >
            <span className="hidden sm:inline">Send</span>
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
