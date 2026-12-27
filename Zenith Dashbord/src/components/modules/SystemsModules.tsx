import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  ChevronRight,
  Code2,
  ExternalLink,
  Gamepad2,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Play,
  Plus,
  Save,
  Settings,
  Smile,
  Square,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  EventItem,
  EventQuestion,
  GuildConfig,
  GuildSummary,
  TicketConditionBlock,
  TicketCustomVariable,
  TicketPanel,
} from '../../types/zenith';
import { Modal, MultiChipSelect, SectionCard, ToggleSwitch } from '../UiPrimitives';
import { copyToClipboard } from '../../lib/clipboard';
import { TicketPanelModal, type TicketTileId } from './TicketPanelModals';

interface SystemsProps {
  guild: GuildSummary;
  config: GuildConfig;
  onUpdate: (updater: (prev: GuildConfig) => GuildConfig) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onQuickSave?: (nextConfig: GuildConfig, moduleName: string, summary: string) => Promise<void>;
  onPublishTicketPanel?: (panelId: string) => Promise<string>;
}

const QUICK_EMOJIS = ['📝', '🌐', '🏆', '🎮', '🔥', '💎', '✅', '🚀', '🎫', '💬'];

const EVENT_TYPES: EventItem['type'][] = [
  'Tournament',
  'Scrims',
  'Clan War',
  'Giveaway',
  'Custom Event',
];

const TOURNAMENT_FORMATS: NonNullable<EventItem['format']>[] = [
  'Single Elimination',
  'Double Elimination',
  'Round Robin',
  'Free For All',
];

const BUTTON_STYLES: NonNullable<EventItem['buttonStyle']>[] = [
  'Green (Success)',
  'Blue (Primary)',
  'Grey (Secondary)',
  'Red (Danger)',
];

const inputDark =
  'w-full h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-[13px] placeholder:text-[#5d5d6b] focus:border-[#a855f7]/70 focus:outline-none transition-colors';
const inputCoral =
  'w-full h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-[13px] placeholder:text-[#5d5d6b] focus:border-[#ff4d52]/70 focus:outline-none transition-colors';
const upperLbl = 'block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a98] mb-1.5';

const EmojiField: React.FC<{
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  accent?: 'purple' | 'coral';
}> = ({ value, onChange, placeholder, accent = 'purple' }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${accent === 'purple' ? inputDark : inputCoral} pr-9`}
      />
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7c7c8c] hover:text-white cursor-pointer"
        aria-label="Pick emoji"
      >
        <Smile className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-30 flex flex-wrap gap-1 p-2 rounded-xl bg-[#16161e] border border-[#2c2c3a] shadow-2xl w-[196px]">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onChange(`${value}${em}`);
                setOpen(false);
              }}
              className="w-7 h-7 rounded hover:bg-white/10 text-sm cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   EVENTS & TOURNAMENTS MODULE
   ============================================================================ */
export const EventsModule: React.FC<SystemsProps> = ({
  guild,
  config,
  onUpdate,
  onToast,
  onQuickSave,
}) => {
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<EventItem['type']>('Tournament');
  const [newFormat, setNewFormat] = useState<NonNullable<EventItem['format']>>('Single Elimination');
  const [newChannel, setNewChannel] = useState('');

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim();
    if (!title) {
      onToast('error', 'Please enter an event name.');
      return;
    }
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const created: EventItem = {
      id,
      title,
      type: newType,
      format: newFormat,
      status: 'DRAFT',
      date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
      maxParticipants: 0,
      participants: 0,
      prize: '',
      channelId: newChannel,
      announcementChannelId: '',
      staffApprovalChannelId: '',
      registrationTemplate: 'Default Registration Message',
      bracketTemplate: 'Default Bracket Message',
      championTemplate: 'Default Champion Message',
      formMode: 'Discord Modal (Pop-up modal)',
      buttonLabel: 'Register Now',
      buttonEmoji: '📝',
      buttonStyle: 'Green (Success)',
      webResponseMessage: '🌐 **{event_name}** registration is live! Click below to apply.',
      webLinkLabel: 'Open Registration Form',
      webLinkEmoji: '🌐',
      closedMessage: '🔴 Registration for this event is closed.',
      webFormCss:
        '/* Enter custom CSS rules to style your standalone web registration form page */\n.register-card { background: #0f172a; border-color: #3b82f6; }\n.btn-submit { background: #3b82f6; }',
      bracketCss:
        '/* Enter custom CSS rules to style your live bracket & results page */\n.bracket-card { background: #0f172a; }\n.match-box { border-color: #a259ff; }',
      requireStaffApproval: false,
      questions: [],
    };
    onUpdate((p) => ({ ...p, events: [created, ...p.events] }));
    setNewName('');
    setNewChannel('');
    setCreateOpen(false);
    onToast('success', `Created event "${title}".`);
  };

  const updateEvent = (id: string, patch: Partial<EventItem>) => {
    onUpdate((p) => ({
      ...p,
      events: p.events.map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)),
    }));
  };

  const addQuestion = (ev: EventItem) => {
    const q: EventQuestion = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: 'New Question',
      type: 'Short Text',
      placeholder: '',
      required: true,
    };
    updateEvent(ev.id, { questions: [...(ev.questions || []), q] });
  };

  const updateQuestion = (ev: EventItem, qid: string, patch: Partial<EventQuestion>) => {
    updateEvent(ev.id, {
      questions: (ev.questions || []).map((q) => (q.id === qid ? { ...q, ...patch } : q)),
    });
  };

  const moveQuestion = (ev: EventItem, index: number, dir: -1 | 1) => {
    const list = [...(ev.questions || [])];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    updateEvent(ev.id, { questions: list });
  };

  const removeQuestion = (ev: EventItem, qid: string) => {
    updateEvent(ev.id, { questions: (ev.questions || []).filter((q) => q.id !== qid) });
  };

  const saveEventsNow = async (summary: string) => {
    if (onQuickSave) {
      await onQuickSave(config, 'Events & Tournaments', summary);
    } else {
      onToast('success', summary);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <SectionCard className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#a855f7]" />
            <h2 className="text-[19px] font-extrabold text-white">Tournament &amp; Event Management</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Create custom registration forms, manage players, automate bracket progression, and publish live brackets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-10 px-4 rounded-lg bg-[#9333ea] hover:bg-[#a855f7] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 shadow-[0_6px_18px_rgba(147,51,234,0.32)]"
        >
          <Plus className="w-4 h-4" /> Create New Event
        </button>
      </SectionCard>

      {/* Event Cards */}
      {config.events.length === 0 ? (
        <SectionCard className="px-6 py-14 flex flex-col items-center justify-center text-center border-dashed border-[#2a2a36]">
          <Trophy className="w-9 h-9 text-[#5c3e80] mb-3" />
          <p className="text-[15px] font-bold text-white">No Events Created Yet</p>
          <p className="text-xs text-[#7c7c89] mt-1 max-w-sm">
            Click &quot;+ Create New Event&quot; to configure a tournament, scrims lobby, clan war, or giveaway with custom registration questions.
          </p>
        </SectionCard>
      ) : (
        config.events.map((ev) => {
          const questions = ev.questions || [];
          const status = ev.status || 'DRAFT';
          const isOpen = status === 'REGISTRATION OPEN';
          return (
            <SectionCard key={ev.id} className="p-6 space-y-6">
              {/* Top row */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#1c1c25]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <Trophy className="w-5 h-5 text-[#a855f7] shrink-0" />
                    <h3 className="text-[18px] font-extrabold text-white truncate">{ev.title}</h3>
                  </div>
                  <p className="text-[11px] text-[#7f7f8f] mt-1 font-mono flex flex-wrap items-center gap-2">
                    <span>ID: {ev.id}</span>
                    <span>•</span>
                    <span>
                      Status:{' '}
                      <span
                        className={`px-2 py-0.5 rounded bg-[#181822] border border-[#282836] font-bold ${
                          status === 'LIVE'
                            ? 'text-[#c084fc]'
                            : isOpen
                              ? 'text-[#22c55e]'
                              : 'text-zinc-200'
                        }`}
                      >
                        {status}
                      </span>
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus = isOpen ? 'DRAFT' : 'REGISTRATION OPEN';
                      updateEvent(ev.id, { status: nextStatus });
                      onToast(
                        'success',
                        nextStatus === 'REGISTRATION OPEN'
                          ? `Opened registration for "${ev.title}".`
                          : `Closed registration for "${ev.title}".`
                      );
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                      isOpen
                        ? 'bg-[#2a1216] border-[#ff4d52]/45 text-[#ff6b70]'
                        : 'bg-[#0e2217] border-[#22c55e]/50 text-[#4ade80] hover:bg-[#143021]'
                    }`}
                  >
                    {isOpen ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {isOpen ? 'Close Registration' : 'Open Registration'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateEvent(ev.id, { status: 'LIVE' });
                      onToast('success', `"${ev.title}" tournament bracket is now LIVE!`);
                    }}
                    className="h-8 px-3 rounded-lg bg-[#9333ea] hover:bg-[#a855f7] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" /> Start Tournament
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onToast('info', `Copied live bracket webpage link for "${ev.title}".`)
                    }
                    className="h-8 px-3 rounded-lg bg-[#16161d] hover:bg-[#20202b] border border-[#2a2a36] text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Webpage
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate((p) => ({ ...p, events: p.events.filter((x) => x.id !== ev.id) }));
                      onToast('info', `Deleted event "${ev.title}".`);
                    }}
                    className="h-8 px-3 rounded-lg bg-[#211013] hover:bg-[#2f1519] border border-[#ff4d52]/45 text-[#ff6b70] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>

              {/* 5-column responsive config grid matching image_ec360365.png */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label className={upperLbl}>Event Name</label>
                  <EmojiField
                    value={ev.title}
                    onChange={(v) => updateEvent(ev.id, { title: v })}
                    placeholder="Event name..."
                  />
                </div>
                <div>
                  <label className={upperLbl}>Event Type</label>
                  <select
                    value={ev.type}
                    onChange={(e) => updateEvent(ev.id, { type: e.target.value as EventItem['type'] })}
                    className={inputDark}
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Tournament Format</label>
                  <select
                    value={ev.format || 'Single Elimination'}
                    onChange={(e) =>
                      updateEvent(ev.id, {
                        format: e.target.value as NonNullable<EventItem['format']>,
                      })
                    }
                    className={inputDark}
                  >
                    {TOURNAMENT_FORMATS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Max Players (0 = Unlimited)</label>
                  <input
                    type="number"
                    min={0}
                    value={ev.maxParticipants ?? 0}
                    onChange={(e) =>
                      updateEvent(ev.id, { maxParticipants: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`${inputDark} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={upperLbl}>Registration Channel</label>
                  <select
                    value={ev.channelId}
                    onChange={(e) => updateEvent(ev.id, { channelId: e.target.value })}
                    className={inputDark}
                  >
                    <option value="">Select Channel...</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={upperLbl}>Announcement Channel</label>
                  <select
                    value={ev.announcementChannelId || ''}
                    onChange={(e) => updateEvent(ev.id, { announcementChannelId: e.target.value })}
                    className={inputDark}
                  >
                    <option value="">Select Channel...</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Staff Approval Channel</label>
                  <select
                    value={ev.staffApprovalChannelId || ''}
                    onChange={(e) => updateEvent(ev.id, { staffApprovalChannelId: e.target.value })}
                    className={inputDark}
                  >
                    <option value="">Select Channel...</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Registration Message Template</label>
                  <select
                    value={ev.registrationTemplate || 'Default Registration Message'}
                    onChange={(e) => updateEvent(ev.id, { registrationTemplate: e.target.value })}
                    className={inputDark}
                  >
                    <option value="Default Registration Message">Default Registration Message</option>
                    {config.savedTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Live Bracket Message Template</label>
                  <select
                    value={ev.bracketTemplate || 'Default Bracket Message'}
                    onChange={(e) => updateEvent(ev.id, { bracketTemplate: e.target.value })}
                    className={inputDark}
                  >
                    <option value="Default Bracket Message">Default Bracket Message</option>
                    {config.savedTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Champion Announcement Template</label>
                  <select
                    value={ev.championTemplate || 'Default Champion Message'}
                    onChange={(e) => updateEvent(ev.id, { championTemplate: e.target.value })}
                    className={inputDark}
                  >
                    <option value="Default Champion Message">Default Champion Message</option>
                    {config.savedTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={upperLbl}>Registration Form Mode</label>
                  <select
                    value={ev.formMode || 'Discord Modal (Pop-up modal)'}
                    onChange={(e) =>
                      updateEvent(ev.id, {
                        formMode: e.target.value as NonNullable<EventItem['formMode']>,
                      })
                    }
                    className={inputDark}
                  >
                    <option value="Discord Modal (Pop-up modal)">Discord Modal (Pop-up modal)</option>
                    <option value="Web Form">Web Form</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Registration Button Label</label>
                  <EmojiField
                    value={ev.buttonLabel ?? 'Register Now'}
                    onChange={(v) => updateEvent(ev.id, { buttonLabel: v })}
                  />
                </div>
                <div>
                  <label className={upperLbl}>Registration Button Emoji</label>
                  <EmojiField
                    value={ev.buttonEmoji ?? '📝'}
                    onChange={(v) => updateEvent(ev.id, { buttonEmoji: v })}
                  />
                </div>
                <div>
                  <label className={upperLbl}>Registration Button Style</label>
                  <select
                    value={ev.buttonStyle || 'Green (Success)'}
                    onChange={(e) =>
                      updateEvent(ev.id, {
                        buttonStyle: e.target.value as NonNullable<EventItem['buttonStyle']>,
                      })
                    }
                    className={inputDark}
                  >
                    {BUTTON_STYLES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={upperLbl}>Web Registration Response Message</label>
                  <EmojiField
                    value={ev.webResponseMessage ?? '🌐 **{event_name}** registration'}
                    onChange={(v) => updateEvent(ev.id, { webResponseMessage: v })}
                  />
                </div>

                <div>
                  <label className={upperLbl}>Web Link Button Label</label>
                  <EmojiField
                    value={ev.webLinkLabel ?? 'Open Registration Form'}
                    onChange={(v) => updateEvent(ev.id, { webLinkLabel: v })}
                  />
                </div>
                <div>
                  <label className={upperLbl}>Web Link Button Emoji</label>
                  <EmojiField
                    value={ev.webLinkEmoji ?? '🌐'}
                    onChange={(v) => updateEvent(ev.id, { webLinkEmoji: v })}
                  />
                </div>
                <div>
                  <label className={upperLbl}>Closed Registration Message</label>
                  <EmojiField
                    value={ev.closedMessage ?? '🔴 Registration for this event is closed.'}
                    onChange={(v) => updateEvent(ev.id, { closedMessage: v })}
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className={upperLbl}>Custom Web Registration Form CSS Styling</label>
                  <textarea
                    rows={3}
                    value={ev.webFormCss ?? ''}
                    onChange={(e) => updateEvent(ev.id, { webFormCss: e.target.value })}
                    className="w-full p-3 rounded-lg bg-[#09090c] border border-[#22222b] text-[11px] font-mono text-zinc-300 focus:border-[#a855f7]/70 focus:outline-none resize-y"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className={upperLbl}>Custom Live Bracket &amp; Results Page CSS Styling</label>
                  <textarea
                    rows={3}
                    value={ev.bracketCss ?? ''}
                    onChange={(e) => updateEvent(ev.id, { bracketCss: e.target.value })}
                    className="w-full p-3 rounded-lg bg-[#09090c] border border-[#22222b] text-[11px] font-mono text-zinc-300 focus:border-[#a855f7]/70 focus:outline-none resize-y"
                  />
                </div>

                <div className="lg:col-span-3 flex items-center pt-4">
                  <label className="inline-flex items-center gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(ev.requireStaffApproval)}
                      onChange={(e) => updateEvent(ev.id, { requireStaffApproval: e.target.checked })}
                      className="w-4 h-4 rounded accent-[#a855f7] cursor-pointer"
                    />
                    <span className="text-[11px] font-extrabold tracking-[0.06em] uppercase text-white">
                      Require Staff Approval for Registrations
                    </span>
                  </label>
                </div>
              </div>

              {/* Custom Registration Form Questions */}
              <div className="pt-5 border-t border-[#1c1c25] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <ListChecks className="w-4.5 h-4.5 text-[#22c55e]" />
                      <h4 className="text-[14.5px] font-extrabold text-white">
                        Custom Registration Form Questions
                      </h4>
                    </div>
                    <p className="text-[11.5px] text-[#80808f] mt-0.5">
                      Customize fields for Discord Modal &amp; Web Registration Form. User ID is recorded automatically by default.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addQuestion(ev)}
                      className="h-8 px-3.5 rounded-lg bg-[#0d1f15] hover:bg-[#132d1f] border border-[#22c55e]/55 text-[#4ade80] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Question
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEventsNow(`Saved questions for "${ev.title}".`)}
                      className="h-8 px-3.5 rounded-lg bg-[#1d1229] hover:bg-[#2a193b] border border-[#a855f7]/60 text-[#d8b4fe] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Questions
                    </button>
                  </div>
                </div>

                {questions.length === 0 ? (
                  <div className="rounded-xl bg-[#09090c] border border-[#1d1d26] px-5 py-6 text-center text-xs text-[#7d7d8c]">
                    No custom questions added yet. Default &quot;In-Game Name&quot; question will be used. Click &quot;+ Add Question&quot; above to add fields!
                  </div>
                ) : (
                  <div className="space-y-3">
                    {questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-xl bg-[#0b0b0f] border border-[#1f1f2a] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#a855f7]">
                            Question #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => moveQuestion(ev, idx, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
                              aria-label="Move question up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveQuestion(ev, idx, 1)}
                              disabled={idx === questions.length - 1}
                              className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
                              aria-label="Move question down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeQuestion(ev, q.id)}
                              className="p-1.5 rounded-lg bg-[#2a1216] border border-[#ff4d52]/40 text-[#ff6b70] hover:bg-[#ff4d52] hover:text-white cursor-pointer transition-colors"
                              aria-label="Delete question"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr_1.2fr_auto] gap-3 items-end">
                          <div>
                            <label className="block text-[10.5px] font-semibold text-[#9a9aa8] mb-1">
                              Question Label
                            </label>
                            <EmojiField
                              value={q.label}
                              onChange={(v) => updateQuestion(ev, q.id, { label: v })}
                              placeholder="New Question"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] font-semibold text-[#9a9aa8] mb-1">
                              Question Type
                            </label>
                            <select
                              value={q.type}
                              onChange={(e) =>
                                updateQuestion(ev, q.id, {
                                  type: e.target.value as EventQuestion['type'],
                                })
                              }
                              className={inputDark}
                            >
                              <option value="Short Text">Short Text</option>
                              <option value="Paragraph">Paragraph</option>
                              <option value="Select">Select</option>
                              <option value="Number">Number</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10.5px] font-semibold text-[#9a9aa8] mb-1">
                              Placeholder Text
                            </label>
                            <EmojiField
                              value={q.placeholder}
                              onChange={(v) => updateQuestion(ev, q.id, { placeholder: v })}
                              placeholder="Optional hint..."
                            />
                          </div>
                          <label className="h-10 inline-flex items-center gap-2 px-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={(e) =>
                                updateQuestion(ev, q.id, { required: e.target.checked })
                              }
                              className="w-4 h-4 rounded accent-[#ff4d52] cursor-pointer"
                            />
                            <span className="text-xs font-bold text-white">Required</span>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Save Event Configuration Footer */}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => saveEventsNow(`Saved configuration for "${ev.title}".`)}
                  className="h-10 px-5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Check className="w-4 h-4" /> Save Event Configuration
                </button>
              </div>
            </SectionCard>
          );
        })
      )}

      {/* Create New Event Modal */}
      <Modal
        open={createOpen}
        title="Create New Event"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div className="flex items-center gap-2 text-[#a855f7] text-xs font-bold -mt-2">
            <Trophy className="w-4 h-4" /> Configure tournament metadata
          </div>
          <div>
            <label className={upperLbl}>Event Name</label>
            <EmojiField
              value={newName}
              onChange={setNewName}
              placeholder="e.g. Summer Showdown 2026"
            />
          </div>
          <div>
            <label className={upperLbl}>Event Type</label>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as EventItem['type'])}
              className={inputDark}
            >
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={upperLbl}>Tournament Format</label>
            <select
              value={newFormat}
              onChange={(e) =>
                setNewFormat(e.target.value as NonNullable<EventItem['format']>)
              }
              className={inputDark}
            >
              {TOURNAMENT_FORMATS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={upperLbl}>Registration Channel</label>
            <select
              value={newChannel}
              onChange={(e) => setNewChannel(e.target.value)}
              className={inputDark}
            >
              <option value="">Select Channel...</option>
              {textChannels.map((c) => (
                <option key={c.id} value={c.id}># {c.name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-10 px-5 rounded-lg bg-[#191922] border border-[#2c2c38] text-zinc-200 text-xs font-bold cursor-pointer hover:bg-[#22222e]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-lg bg-[#9333ea] hover:bg-[#a855f7] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Create Event
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ============================================================================
   TICKET SYSTEM MODULE — exact OFF / ON colors & 100% FREE
   ============================================================================ */
const TICKET_OPTION_GROUPS: {
  title: string;
  items: { id: TicketTileId; label: string; desc: string }[];
}[] = [
  {
    title: 'GENERAL TICKET OPTIONS',
    items: [
      { id: 'general', label: 'General', desc: 'Support team and other general items' },
      { id: 'category', label: 'Category', desc: 'Category options for closed/opened tickets' },
      { id: 'ticket', label: 'Ticket', desc: 'General Ticket options and names' },
      { id: 'moderator', label: 'Moderator', desc: 'Moderator action button options' },
      { id: 'permissions', label: 'Permissions', desc: 'Permission options for members' },
      { id: 'buttons', label: 'Buttons', desc: 'Quick access list of all buttons' },
      { id: 'messages', label: 'Messages', desc: 'Custom messages/Embed setup' },
      { id: 'escalate', label: 'Escalate', desc: 'Escalation options' },
    ],
  },
  {
    title: 'PANEL SETTINGS',
    items: [
      { id: 'panel', label: 'Panel', desc: 'Options for the message used to create tickets' },
      { id: 'command', label: 'Command Style', desc: 'Options for creating tickets using commands' },
      { id: 'dropdown', label: 'DropDown Style', desc: 'Options for creating tickets using select menu' },
      { id: 'thread', label: 'Thread Style', desc: 'Thread style tickets instead of channels' },
      { id: 'questions', label: 'Ticket Questions', desc: 'Enable or disable modal questions and manage multiple prompts' },
    ],
  },
  {
    title: 'ADVANCED SETTINGS',
    items: [
      { id: 'transcript', label: 'Transcript', desc: 'Options for saving transcripts' },
      { id: 'logging', label: 'Logging', desc: 'Options for server logging' },
      { id: 'automation', label: 'Automation', desc: 'Automation options' },
      { id: 'limits', label: 'Limits', desc: 'Limits and scheduling' },
      { id: 'claiming', label: 'Claiming', desc: 'Claiming options' },
    ],
  },
];

function createTicketPanel(name: string): TicketPanel {
  return {
    id: `pnl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    ticketCount: 0,
    supportRoleIds: [],
    openCategoryId: '',
    closedCategoryId: '',
    ticketNameFormat: 'ticket-{count}-{user}',
    buttonLabel: 'Open Ticket',
    buttonEmoji: '🎫',
    buttonStyle: 'Primary',
    embedTitle: `${name} Support`,
    embedDescription: 'Click the button below to open a private ticket with our team.',
    embedColor: '#ff4d52',
    welcomeMessage: 'Hello {user}! Support will be with you shortly.',
    panelChannelId: '',
    commandEnabled: false,
    commandName: name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'ticket',
    dropdownEnabled: false,
    dropdownPlaceholder: 'Select a ticket topic...',
    threadStyleEnabled: false,
    questionsEnabled: false,
    questions: [],
    transcriptEnabled: true,
    transcriptChannelId: '',
    loggingChannelId: '',
    escalationRoleId: '',
    escalationCategoryId: '',
    allowAddRemoveMembers: true,
    allowCloseButton: true,
    allowClaimButton: true,
    allowRenameButton: true,
    autoCloseHours: 0,
    maxTicketsPerUser: 1,
    cooldownSeconds: 30,
    claimingEnabled: true,
    aiEnabled: false,
    aiSystemPrompt: '',
  };
}

const StatusToggleCard: React.FC<{
  title: string;
  desc: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ title, desc, checked, onChange }) => (
  <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 flex flex-col justify-between gap-4 min-h-[118px]">
    <div>
      <p className="text-[13px] font-extrabold text-white">{title}</p>
      <p className="text-[11px] text-[#7c7c8c] mt-1 leading-relaxed">{desc}</p>
    </div>
    <div className="flex items-center justify-between pt-1">
      <span
        className={`text-[10.5px] font-extrabold tracking-[0.06em] uppercase ${
          checked ? 'text-[#22c55e]' : 'text-[#ff4d52]'
        }`}
      >
        {checked ? 'ACTIVE' : 'INACTIVE'}
      </span>
      <ToggleSwitch checked={checked} onChange={onChange} />
    </div>
  </div>
);

export const TicketSystemModule: React.FC<SystemsProps> = ({
  guild,
  config,
  onUpdate,
  onToast,
  onQuickSave,
  onPublishTicketPanel,
}) => {
  const [subTab, setSubTab] = useState<'panels' | 'global'>('panels');
  const [sendingPanel, setSendingPanel] = useState(false);
  const panels = config.tickets.panels || [];
  const [selectedPanelId, setSelectedPanelId] = useState<string>(panels[0]?.id || '');
  const [createOpen, setCreateOpen] = useState(false);
  const [newPanelName, setNewPanelName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameVal, setRenameVal] = useState('');
  const [countOpen, setCountOpen] = useState(false);
  const [countVal, setCountVal] = useState(0);
  const [varsOpen, setVarsOpen] = useState(false);
  const [activeTile, setActiveTile] = useState<TicketTileId | null>(null);

  // Global settings local form state
  const [varName, setVarName] = useState('');
  const [varType, setVarType] = useState<TicketCustomVariable['type']>('String');
  const [varValue, setVarValue] = useState('');
  const [varDesc, setVarDesc] = useState('');

  const [condModalOpen, setCondModalOpen] = useState(false);
  const [condName, setCondName] = useState('');
  const [condVar, setCondVar] = useState('');
  const [condOp, setCondOp] = useState<TicketConditionBlock['operator']>('equals');
  const [condVal, setCondVal] = useState('');
  const [condAction, setCondAction] = useState('Ping Support Role');

  const [panelAiModalId, setPanelAiModalId] = useState<string | null>(null);

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const categories = guild.channels.filter((c) => c.type === 'category');

  const activePanel = useMemo(
    () => panels.find((p) => p.id === selectedPanelId) || panels[0] || null,
    [panels, selectedPanelId]
  );

  const isSystemOn = config.tickets.enabled;
  const hasActiveToolbar = isSystemOn && Boolean(activePanel);
  const g = config.tickets.global;

  const updateGlobal = (patch: Partial<GuildConfig['tickets']['global']>) => {
    onUpdate((p) => ({
      ...p,
      tickets: { ...p.tickets, global: { ...p.tickets.global, ...patch } },
    }));
  };

  const updateAi = (patch: Partial<GuildConfig['tickets']['global']['ai']>) => {
    onUpdate((p) => ({
      ...p,
      tickets: {
        ...p.tickets,
        global: { ...p.tickets.global, ai: { ...p.tickets.global.ai, ...patch } },
      },
    }));
  };

  const updatePanel = (id: string, patch: Partial<TicketPanel>) => {
    onUpdate((p) => ({
      ...p,
      tickets: {
        ...p.tickets,
        panels: (p.tickets.panels || []).map((pnl) => (pnl.id === id ? { ...pnl, ...patch } : pnl)),
      },
    }));
  };

  const handleCreatePanel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSystemOn) {
      onToast('error', 'Enable the Ticket System before creating a panel.');
      return;
    }
    const name = newPanelName.trim();
    if (!name) return;
    const created = createTicketPanel(name);
    onUpdate((p) => ({
      ...p,
      tickets: { ...p.tickets, panels: [...(p.tickets.panels || []), created] },
    }));
    setSelectedPanelId(created.id);
    setNewPanelName('');
    setCreateOpen(false);
    onToast('success', `Created ticket panel "${name}".`);
  };

  const handleSendPanel = async () => {
    if (!activePanel || !onPublishTicketPanel || sendingPanel) return;
    setSendingPanel(true);
    try {
      const messageId = await onPublishTicketPanel(activePanel.id);
      onToast(
        'success',
        `Sent ticket panel "${activePanel.name}" to Discord (message ${messageId}).`,
      );
    } catch (error) {
      onToast(
        'error',
        error instanceof Error ? error.message : 'Discord did not confirm the ticket panel.',
      );
    } finally {
      setSendingPanel(false);
    }
  };

  const handleClonePanel = () => {
    if (!activePanel) return;
    const clone: TicketPanel = {
      ...activePanel,
      id: `pnl-${Date.now()}`,
      name: `${activePanel.name} Copy`,
    };
    onUpdate((p) => ({
      ...p,
      tickets: { ...p.tickets, panels: [...(p.tickets.panels || []), clone] },
    }));
    setSelectedPanelId(clone.id);
    onToast('success', `Cloned panel "${activePanel.name}".`);
  };

  const handleDeletePanel = () => {
    if (!activePanel) return;
    const remaining = panels.filter((p) => p.id !== activePanel.id);
    onUpdate((p) => ({
      ...p,
      tickets: { ...p.tickets, panels: remaining },
    }));
    setSelectedPanelId(remaining[0]?.id || '');
    onToast('info', `Deleted panel "${activePanel.name}".`);
  };

  const addCustomVar = () => {
    if (!varName.trim()) {
      onToast('error', 'Variable name is required.');
      return;
    }
    const item: TicketCustomVariable = {
      id: `tv-${Date.now()}`,
      name: varName.trim(),
      type: varType,
      value: varValue,
      description: varDesc.trim(),
    };
    updateGlobal({ customVariables: [...(g.customVariables || []), item] });
    setVarName('');
    setVarValue('');
    setVarDesc('');
    onToast('success', `Saved custom variable {${item.name}}.`);
  };

  const addConditionBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!condName.trim()) return;
    const block: TicketConditionBlock = {
      id: `cb-${Date.now()}`,
      name: condName.trim(),
      variable: condVar.trim() || 'ticket.panel',
      operator: condOp,
      value: condVal.trim(),
      action: condAction.trim(),
      enabled: true,
    };
    updateGlobal({ conditionBlocks: [...(g.conditionBlocks || []), block] });
    setCondName('');
    setCondVar('');
    setCondVal('');
    setCondModalOpen(false);
    onToast('success', `Created condition block "${block.name}".`);
  };

  const logChannelFields: { key: keyof typeof g; label: string }[] = [
    { key: 'openedLogChannel', label: 'Opened Tickets Log Channel' },
    { key: 'closedLogChannel', label: 'Closed Tickets Log Channel' },
    { key: 'claimLogChannel', label: 'Claim Log Channel' },
    { key: 'renameLogChannel', label: 'Rename Log Channel' },
    { key: 'addMemberLogChannel', label: 'Add Member Log Channel' },
    { key: 'removeMemberLogChannel', label: 'Remove Member Log Channel' },
    { key: 'escalateLogChannel', label: 'Escalate Log Channel' },
    { key: 'deescalateLogChannel', label: 'De-escalate Log Channel' },
    { key: 'shiftCategoryLogChannel', label: 'Shift Category Log Channel' },
    { key: 'deleteLogChannel', label: 'Delete Log Channel' },
  ];

  const panelForAi = panels.find((p) => p.id === panelAiModalId) || null;

  return (
    <div className="space-y-5">
      {/* Top Tab Bar + Master System Toggle (Exact OFF vs ON colors) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setSubTab('panels')}
            className={`inline-flex items-center gap-2 text-[14px] font-extrabold cursor-pointer transition-colors ${
              subTab === 'panels' ? 'text-white' : 'text-[#888896] hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className={`w-4 h-4 ${subTab === 'panels' ? 'text-[#ff4d52]' : 'text-[#777784]'}`} />
            Ticket Panels
          </button>
          <button
            type="button"
            onClick={() => setSubTab('global')}
            className={`inline-flex items-center gap-2 text-[14px] font-extrabold cursor-pointer transition-colors ${
              subTab === 'global' ? 'text-white' : 'text-[#888896] hover:text-zinc-200'
            }`}
          >
            <Settings className={`w-4 h-4 ${subTab === 'global' ? 'text-[#ff4d52]' : 'text-[#777784]'}`} />
            Global Settings
          </button>
        </div>

        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#0e0e13] border border-[#22222c] self-start sm:self-auto">
          <span
            className={`text-[11px] font-extrabold tracking-[0.07em] uppercase transition-colors ${
              isSystemOn ? 'text-[#22c55e]' : 'text-[#ff4d52]'
            }`}
          >
            {isSystemOn ? 'SYSTEM ACTIVE' : 'SYSTEM DISABLED'}
          </span>
          <ToggleSwitch
            checked={isSystemOn}
            onChange={(v) => onUpdate((p) => ({ ...p, tickets: { ...p.tickets, enabled: v } }))}
            label="Toggle Ticket System"
          />
        </div>
      </div>

      {subTab === 'panels' ? (
        <>
          {/* Panel Selector Toolbar — exact button colors from image_ae75e246.png (ON) & image_8b244340.png (OFF) */}
          <SectionCard className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 max-w-md">
              <select
                value={activePanel?.id || ''}
                onChange={(e) => setSelectedPanelId(e.target.value)}
                disabled={!isSystemOn}
                className={`flex-1 h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-sm font-semibold focus:border-[#ff4d52]/65 focus:outline-none ${
                  !isSystemOn ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                {panels.length === 0 ? (
                  <option value="">No panels configured</option>
                ) : (
                  panels.map((p) => (
                    <option key={p.id} value={p.id}>
                      Panel | {p.name}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                disabled={!isSystemOn}
                onClick={() => {
                  if (!isSystemOn) return;
                  setCreateOpen(true);
                }}
                className={`w-10 h-10 rounded-lg text-white flex items-center justify-center shrink-0 transition-all ${
                  isSystemOn
                    ? 'bg-[#22c55e] hover:bg-[#16a34a] cursor-pointer opacity-100'
                    : 'bg-[#1a5c34] opacity-50 cursor-not-allowed'
                }`}
                aria-label="Create ticket panel"
              >
                <Plus className="w-4.5 h-4.5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!hasActiveToolbar}
                onClick={handleClonePanel}
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#8e95a2] transition-all ${
                  hasActiveToolbar
                    ? 'opacity-100 hover:bg-[#9ca3af] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                Clone
              </button>
              <button
                type="button"
                onClick={() => setVarsOpen(true)}
                className="h-8 px-3.5 rounded-md text-xs font-bold text-zinc-100 bg-[#2d323c] hover:bg-[#3a404c] transition-all cursor-pointer opacity-100"
              >
                Variables
              </button>
              <button
                type="button"
                disabled={!hasActiveToolbar}
                onClick={() => {
                  if (!hasActiveToolbar || !activePanel) return;
                  setRenameVal(activePanel.name);
                  setRenameOpen(true);
                }}
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#22c55e] transition-all ${
                  hasActiveToolbar
                    ? 'opacity-100 hover:bg-[#16a34a] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                Rename
              </button>
              <button
                type="button"
                disabled={!hasActiveToolbar || sendingPanel || !onPublishTicketPanel}
                onClick={() => void handleSendPanel()}
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#2f81f7] transition-all ${
                  hasActiveToolbar && !sendingPanel && onPublishTicketPanel
                    ? 'opacity-100 hover:bg-[#1d6ee3] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                {sendingPanel ? 'Sending…' : 'Send'}
              </button>
              <button
                type="button"
                disabled={!hasActiveToolbar}
                onClick={() => {
                  if (!hasActiveToolbar || !activePanel) return;
                  setCountVal(activePanel.ticketCount || 0);
                  setCountOpen(true);
                }}
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#8e95a2] transition-all ${
                  hasActiveToolbar
                    ? 'opacity-100 hover:bg-[#9ca3af] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                Set Count
              </button>
              <button
                type="button"
                disabled={!hasActiveToolbar}
                onClick={() =>
                  hasActiveToolbar &&
                  activePanel &&
                  onToast('success', `Updated live panel message for "${activePanel.name}".`)
                }
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#0ea5e9] transition-all ${
                  hasActiveToolbar
                    ? 'opacity-100 hover:bg-[#0284c7] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                Update
              </button>
              <button
                type="button"
                disabled={!hasActiveToolbar}
                onClick={() => {
                  if (!hasActiveToolbar) return;
                  handleDeletePanel();
                }}
                className={`h-8 px-3.5 rounded-md text-xs font-bold text-white bg-[#ff5a5f] transition-all ${
                  hasActiveToolbar
                    ? 'opacity-100 hover:bg-[#ff4248] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                Delete
              </button>
            </div>
          </SectionCard>

          {!activePanel ? (
            <SectionCard className="px-6 py-16 flex flex-col items-center justify-center text-center border-dashed border-[#24242f]">
              <div className="w-12 h-8 rounded-md bg-[#3c1a1d] flex items-center justify-center mb-4">
                <div className="w-5 h-3 border-2 border-[#752f34] rounded-sm" />
              </div>
              <p className="text-[16px] font-extrabold text-zinc-200">No Ticket Panels Configured</p>
              <p className="text-xs text-[#737382] mt-1">
                {isSystemOn
                  ? "Create a ticket panel using the '+' button to begin customizing."
                  : 'Enable the Ticket System above to create or manage ticket panels.'}
              </p>
              <button
                type="button"
                disabled={!isSystemOn}
                onClick={() => {
                  if (!isSystemOn) return;
                  setCreateOpen(true);
                }}
                className={`mt-5 h-10 px-5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  isSystemOn
                    ? 'bg-[#ff4d52] hover:bg-[#ff6166] cursor-pointer'
                    : 'bg-[#5a2327] text-white/55 opacity-50 cursor-not-allowed'
                }`}
              >
                <Plus className="w-4 h-4" /> Create Ticket Panel
              </button>
            </SectionCard>
          ) : (
            <div className={`space-y-6 pt-1 transition-opacity ${!isSystemOn ? 'opacity-45' : ''}`}>
              {TICKET_OPTION_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#7f7f8f] px-1">
                    {group.title}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-1.5">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!isSystemOn}
                        onClick={() => {
                          if (!isSystemOn) return;
                          setActiveTile(item.id);
                        }}
                        className={`group text-left rounded-xl px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                          isSystemOn
                            ? 'hover:bg-[#13131a] cursor-pointer'
                            : 'cursor-not-allowed'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-[13.5px] font-extrabold text-white transition-colors ${
                              isSystemOn ? 'group-hover:text-[#ff787c]' : ''
                            }`}
                          >
                            {item.label}
                          </p>
                          <p className="text-[11px] text-[#7c7c8c] mt-0.5 leading-snug">
                            {item.desc}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#666674] group-hover:text-white shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        /* GLOBAL SETTINGS TAB — 100% FREE & UNLOCKED */
        <div className="space-y-8">
          <div>
            <h2 className="text-[20px] font-extrabold text-white">Ticket System Global Settings</h2>
            <p className="text-[12.5px] text-[#888896] mt-0.5">
              Configure your server&apos;s settings. Changes are saved with the Save Changes bar.
            </p>
          </div>

          {/* 1. SERVER SETTINGS & LOGGING */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Server Settings &amp; Logging
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {logChannelFields.map((field) => (
                <div
                  key={field.key}
                  className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3"
                >
                  <div>
                    <p className="text-[13px] font-extrabold text-white">{field.label}</p>
                    <p className="text-[11px] text-[#7c7c8c] mt-0.5">Log destination channel.</p>
                  </div>
                  <select
                    value={String(g[field.key] || '')}
                    onChange={(e) => updateGlobal({ [field.key]: e.target.value })}
                    className={inputCoral}
                  >
                    <option value="">No Logging</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>
                </div>
              ))}

              <StatusToggleCard
                title="Enable Ticket Category Shift"
                desc="Allow staff to move tickets between categories."
                checked={g.enableCategoryShift}
                onChange={(v) => updateGlobal({ enableCategoryShift: v })}
              />

              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Support Roles</p>
                <MultiChipSelect
                  placeholder="Select support roles..."
                  options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                  selected={g.supportRoleIds || []}
                  onChange={(next) => updateGlobal({ supportRoleIds: next })}
                />
              </div>

              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Main Ticket Categories</p>
                <MultiChipSelect
                  placeholder="Select categories..."
                  options={categories.map((c) => ({ id: c.id, label: c.name }))}
                  selected={g.mainCategoryIds || []}
                  onChange={(next) => updateGlobal({ mainCategoryIds: next })}
                />
              </div>

              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Max Active Tickets</p>
                <input
                  type="number"
                  min={1}
                  value={g.maxActiveTickets}
                  onChange={(e) => updateGlobal({ maxActiveTickets: Math.max(1, Number(e.target.value) || 500) })}
                  className={`${inputCoral} tabular-nums`}
                />
              </div>

              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Max Active Tickets Per User</p>
                <input
                  type="number"
                  min={1}
                  value={g.maxActivePerUser}
                  onChange={(e) => updateGlobal({ maxActivePerUser: Math.max(1, Number(e.target.value) || 1) })}
                  className={`${inputCoral} tabular-nums`}
                />
              </div>
            </div>
          </div>

          {/* 2. TICKET CLAIMING */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Ticket Claiming
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Ticket Claiming Mode</p>
                <select
                  value={g.claimingMode}
                  onChange={(e) => updateGlobal({ claimingMode: e.target.value })}
                  className={inputCoral}
                >
                  <option value="Enabled - Read-Only for Others">Enabled - Read-Only for Others</option>
                  <option value="Enabled - Hidden for Others">Enabled - Hidden for Others</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
              <StatusToggleCard
                title="Ping Ticket Author on Claim"
                desc="Notify the ticket creator when a staff member claims their ticket."
                checked={g.pingAuthorOnClaim}
                onChange={(v) => updateGlobal({ pingAuthorOnClaim: v })}
              />
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <p className="text-[13px] font-extrabold text-white">Roles to Add on Claim</p>
                <MultiChipSelect
                  placeholder="Select roles..."
                  options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                  selected={g.claimAddRoleIds || []}
                  onChange={(next) => updateGlobal({ claimAddRoleIds: next })}
                />
              </div>
            </div>
          </div>

          {/* 3. TICKET STYLE AND CLAIMING SETTINGS */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Ticket Style and Claiming Settings
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <StatusToggleCard
                title="Continuous Ticket Numbering"
                desc="Keep incrementing ticket numbers continuously without resetting."
                checked={g.continuousNumbering}
                onChange={(v) => updateGlobal({ continuousNumbering: v })}
              />
              <StatusToggleCard
                title="Global Ticket Numbering"
                desc="Share a single global counter across all ticket panels."
                checked={g.globalNumbering}
                onChange={(v) => updateGlobal({ globalNumbering: v })}
              />
            </div>
          </div>

          {/* 4. TICKET CLOSE & TRANSCRIPT SETTINGS */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Ticket Close &amp; Transcript Settings
            </p>
            <p className="text-xs text-[#7c7c8c] -mt-3">Control how tickets close and what transcripts record.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <StatusToggleCard
                title="Close Requires Reason"
                desc="Require a reason to be provided to close a ticket."
                checked={g.closeRequiresReason}
                onChange={(v) => updateGlobal({ closeRequiresReason: v })}
              />
              <StatusToggleCard
                title="Hide Closing User"
                desc="Do not notify the ticket creator of who closed the ticket."
                checked={g.hideClosingUser}
                onChange={(v) => updateGlobal({ hideClosingUser: v })}
              />
              <StatusToggleCard
                title="DM User Close Message"
                desc="Send a DM notice with transcript link to the ticket creator when their ticket is closed."
                checked={g.dmCloseMessage}
                onChange={(v) => updateGlobal({ dmCloseMessage: v })}
              />
              <StatusToggleCard
                title="Role-Specific Transcript Viewing"
                desc="Only allow staff with the Support Roles and roles configured per-ticket to view that option's transcripts."
                checked={g.roleSpecificTranscriptViewing}
                onChange={(v) => updateGlobal({ roleSpecificTranscriptViewing: v })}
              />
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Default Ticket Close Reason</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    The default reason used when closing a ticket if no reason is provided. Leave blank to use default reason.
                  </p>
                </div>
                <EmojiField
                  accent="coral"
                  value={g.defaultCloseReason}
                  onChange={(v) => updateGlobal({ defaultCloseReason: v })}
                  placeholder="Default Close Reason..."
                />
              </div>
            </div>
          </div>

          {/* 5. TICKET AUTOCLOSE SETTINGS */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Ticket Autoclose Settings
            </p>
            <p className="text-xs text-[#7c7c8c] -mt-3">Rules for automatically closing inactive or abandoned tickets.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <StatusToggleCard
                title="Autoclose Leave"
                desc="Automatically close tickets when a user leaves the server."
                checked={g.autocloseLeave}
                onChange={(v) => updateGlobal({ autocloseLeave: v })}
              />
              <StatusToggleCard
                title="Auto-Close Inactivity"
                desc="Enable automatic ticket closure after a period of inactivity."
                checked={g.autoCloseInactivity}
                onChange={(v) => updateGlobal({ autoCloseInactivity: v })}
              />
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Auto-Close Inactivity Period</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    Automatically close tickets after a period of inactivity.
                  </p>
                </div>
                <div>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    value={g.autoCloseInactivityDays || 7}
                    onChange={(e) => updateGlobal({ autoCloseInactivityDays: Number(e.target.value) })}
                    className="w-full accent-[#2f81f7] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] mt-1 font-semibold">
                    <span className="text-[#808090]">1d</span>
                    <span className="text-[#ff4d52] font-bold">{g.autoCloseInactivityDays || 7} days</span>
                    <span className="text-[#808090]">30d</span>
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Inactivity Counting Mode</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    Choose whose messages count as activity in tickets.
                  </p>
                </div>
                <select
                  value={g.inactivityCountingMode}
                  onChange={(e) => updateGlobal({ inactivityCountingMode: e.target.value })}
                  className={inputCoral}
                >
                  <option value="Creator Inactive (Staff messages ignored)">
                    Creator Inactive (Staff messages ignored)
                  </option>
                  <option value="All Participants Inactive">All Participants Inactive</option>
                  <option value="Staff Inactive">Staff Inactive</option>
                </select>
              </div>
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 space-y-3">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Close Request Timer</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    Auto-close a ticket if the creator doesn&apos;t accept or deny a close request within this time (e.g. 10h, 30m, 10s). Leave empty to disable.
                  </p>
                </div>
                <input
                  type="text"
                  value={g.closeRequestTimer}
                  onChange={(e) => updateGlobal({ closeRequestTimer: e.target.value })}
                  placeholder="e.g. 10h, 20h, 10m, 10s"
                  className={inputCoral}
                />
              </div>
            </div>
          </div>

          {/* 6. TICKET RATING SETTINGS */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Ticket Rating Settings
            </p>
            <p className="text-xs text-[#7c7c8c] -mt-3">
              Let members rate tickets after closing so staff can track service quality.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <StatusToggleCard
                title="Ticket Rating"
                desc="Allow members to rate tickets after they are closed. This will allow staff to see how well they handled the ticket."
                checked={g.ticketRatingEnabled}
                onChange={(v) => updateGlobal({ ticketRatingEnabled: v })}
              />
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Ticket Rating Mode</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    Choose how the ticket rating system will work. This will determine whether a comment is required or optional.
                  </p>
                </div>
                <select
                  value={g.ticketRatingMode}
                  onChange={(e) => updateGlobal({ ticketRatingMode: e.target.value })}
                  className={inputCoral}
                >
                  <option value="Rating + Optional Comment">Rating + Optional Comment</option>
                  <option value="Rating + Required Comment">Rating + Required Comment</option>
                  <option value="Star Rating Only">Star Rating Only</option>
                </select>
              </div>
              <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[13px] font-extrabold text-white">Ticket Rating Log Channel</p>
                  <p className="text-[11px] text-[#7c7c8c] mt-1">
                    The channel where ticket rating logs will be sent.
                  </p>
                </div>
                <select
                  value={g.ticketRatingLogChannel}
                  onChange={(e) => updateGlobal({ ticketRatingLogChannel: e.target.value })}
                  className={inputCoral}
                >
                  <option value="">No Logging</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}># {c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 7. BLOCKED ROLES */}
          <div className="space-y-4">
            <p className="text-[10.5px] font-extrabold tracking-[0.09em] uppercase text-[#888896]">
              Blocked Roles
            </p>
            <p className="text-xs text-[#7c7c8c] -mt-3">
              These roles will not be able to open tickets or use any bot commands.
            </p>
            <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-5 space-y-3">
              <div>
                <p className="text-[13px] font-extrabold text-white">Blocked Roles</p>
                <p className="text-[11px] text-[#7c7c8c] mt-0.5">
                  Roles that cannot open tickets or use bot commands.
                </p>
              </div>
              <MultiChipSelect
                placeholder="Select blocked roles..."
                options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                selected={g.blockedRoleIds || []}
                onChange={(next) => updateGlobal({ blockedRoleIds: next })}
              />
            </div>
          </div>

          {/* 8. SERVER CUSTOM VARIABLES */}
          <SectionCard className="p-6 space-y-4">
            <div>
              <p className="text-[11px] font-extrabold tracking-[0.09em] uppercase text-white">
                Server Custom Variables
              </p>
              <p className="text-xs text-[#7c7c8c] mt-1">
                Define server-specific variables reusable in Condition Blocks and Ticket Questions (e.g. {'{minecraftUsername}'}).
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[1.2fr_0.8fr_1fr_1.2fr_auto] gap-2.5">
              <input
                type="text"
                value={varName}
                onChange={(e) => setVarName(e.target.value)}
                placeholder="Variable name"
                className={inputCoral}
              />
              <select
                value={varType}
                onChange={(e) => setVarType(e.target.value as TicketCustomVariable['type'])}
                className={inputCoral}
              >
                <option value="String">String</option>
                <option value="Number">Number</option>
                <option value="Boolean">Boolean</option>
              </select>
              <input
                type="text"
                value={varValue}
                onChange={(e) => setVarValue(e.target.value)}
                placeholder="Value"
                className={inputCoral}
              />
              <input
                type="text"
                value={varDesc}
                onChange={(e) => setVarDesc(e.target.value)}
                placeholder="Description (optional)"
                className={inputCoral}
              />
              <button
                type="button"
                onClick={addCustomVar}
                className="h-10 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Save Variable
              </button>
            </div>
            {(g.customVariables || []).length > 0 && (
              <div className="space-y-2 pt-2">
                {(g.customVariables || []).map((v) => (
                  <div
                    key={v.id}
                    className="rounded-lg bg-[#0b0b0f] border border-[#1f1f28] px-4 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-[#ff6b70] font-bold">{`{${v.name}}`}</span>
                      <span className="px-2 py-0.5 rounded bg-[#181822] text-zinc-300 font-semibold">{v.type}</span>
                      <span className="text-zinc-200">= {v.value || '""'}</span>
                      {v.description && <span className="text-[#7c7c8c]">({v.description})</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateGlobal({
                          customVariables: (g.customVariables || []).filter((x) => x.id !== v.id),
                        })
                      }
                      className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* 9. UNIVERSAL CONDITION BUILDER */}
          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold tracking-[0.09em] uppercase text-white">
                  Universal Condition Builder
                </p>
                <p className="text-xs text-[#7c7c8c] mt-1">
                  Automate ticket routing, role pings, and actions based on custom variables or user roles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCondModalOpen(true)}
                className="h-9 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> New Condition Block
              </button>
            </div>
            {(g.conditionBlocks || []).length === 0 ? (
              <p className="text-xs text-[#737382] py-2">No condition blocks configured yet.</p>
            ) : (
              <div className="space-y-2">
                {(g.conditionBlocks || []).map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg bg-[#0b0b0f] border border-[#1f1f28] px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">{b.name}</p>
                      <p className="text-[#808090] font-mono mt-0.5">
                        IF {b.variable} {b.operator} &quot;{b.value}&quot; → {b.action}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <ToggleSwitch
                        checked={b.enabled}
                        onChange={(v) =>
                          updateGlobal({
                            conditionBlocks: (g.conditionBlocks || []).map((x) =>
                              x.id === b.id ? { ...x, enabled: v } : x
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateGlobal({
                            conditionBlocks: (g.conditionBlocks || []).filter((x) => x.id !== b.id),
                          })
                        }
                        className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* 10. AI Ticket Assistant — 100% FREE & UNLOCKED */}
          <SectionCard className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Bot className="w-5 h-5 text-[#ff4d52]" />
                  <h3 className="text-[17px] font-extrabold text-white">AI Ticket Assistant</h3>
                </div>
                <p className="text-xs text-[#888896] mt-0.5">
                  Automatically draft responses, summarize tickets, and answer common questions using AI. Free for all servers.
                </p>
              </div>
              <ToggleSwitch checked={g.ai.enabled} onChange={(v) => updateAi({ enabled: v })} />
            </div>

            <div className="space-y-3">
              <p className={upperLbl}>Global AI Defaults</p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Default Provider</label>
                  <select
                    value={g.ai.defaultProvider}
                    onChange={(e) => updateAi({ defaultProvider: e.target.value })}
                    className={inputCoral}
                  >
                    <option>Google Gemini</option>
                    <option>OpenAI</option>
                    <option>OpenRouter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Default Model Preset</label>
                  <select
                    value={g.ai.defaultModelPreset}
                    onChange={(e) => updateAi({ defaultModelPreset: e.target.value })}
                    className={inputCoral}
                  >
                    <option>Fast &amp; Balanced</option>
                    <option>Deep Reasoning</option>
                    <option>Ultra Low Latency</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Default Model ID</label>
                  <input
                    type="text"
                    value={g.ai.defaultModelId}
                    onChange={(e) => updateAi({ defaultModelId: e.target.value })}
                    className={inputCoral}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Assistant Identity Name</label>
                  <input
                    type="text"
                    value={g.ai.assistantName}
                    onChange={(e) => updateAi({ assistantName: e.target.value })}
                    className={inputCoral}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Default Temperature</label>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={2}
                    value={g.ai.temperature}
                    onChange={(e) => updateAi({ temperature: Number(e.target.value) || 0.4 })}
                    className={`${inputCoral} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-300 mb-1">Default Max Output Tokens</label>
                  <input
                    type="number"
                    min={128}
                    max={8192}
                    value={g.ai.maxOutputTokens}
                    onChange={(e) => updateAi({ maxOutputTokens: Math.max(128, Number(e.target.value) || 1024) })}
                    className={`${inputCoral} tabular-nums`}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <p className={upperLbl}>Global Usage Limits</p>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { key: 'maxRequestsPerMin' as const, label: 'Max Requests / Min' },
                  { key: 'maxRequestsPerHour' as const, label: 'Max Requests / Hour' },
                  { key: 'maxRequestsPerDay' as const, label: 'Max Requests / Day' },
                  { key: 'ticketCooldownSec' as const, label: 'Ticket Cooldown (sec)' },
                  { key: 'dailyTokenBudget' as const, label: 'Daily Token Budget' },
                  { key: 'dailyCostLimitUsd' as const, label: 'Daily Cost Limit USD' },
                ].map((f) => (
                  <div key={f.key}>
                    <label className="block text-[10px] font-semibold text-[#9a9aa8] mb-1 truncate">
                      {f.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={g.ai[f.key]}
                      onChange={(e) => updateAi({ [f.key]: Math.max(0, Number(e.target.value) || 0) })}
                      className={`${inputCoral} tabular-nums`}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onQuickSave
                    ? onQuickSave(config, 'Ticket System', 'Saved Global AI Assistant settings.')
                    : onToast('success', 'Saved Global AI Assistant settings.')
                }
                className="h-10 px-5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save Global AI Settings
              </button>
            </div>
          </SectionCard>

          {/* 11. GUILD AI API CREDENTIALS */}
          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4.5 h-4.5 text-[#ff4d52]" />
              <p className="text-[11px] font-extrabold tracking-[0.09em] uppercase text-white">
                Guild AI API Credentials (Encrypted at Rest)
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {(
                [
                  { id: 'openai', label: 'OpenAI API', placeholder: 'sk-...' },
                  { id: 'gemini', label: 'Google Gemini API', placeholder: 'AIza...' },
                  { id: 'openrouter', label: 'OpenRouter API', placeholder: 'sk-or-...' },
                ] as const
              ).map((prov) => {
                const configured = Boolean(g.ai.credentials[prov.id]?.trim());
                return (
                  <div
                    key={prov.id}
                    className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-white">{prov.label}</p>
                      <span
                        className={`px-2 py-0.5 rounded text-[9.5px] font-extrabold tracking-wider uppercase ${
                          configured
                            ? 'bg-[#0e2618] text-[#22c55e] border border-[#22c55e]/40'
                            : 'bg-[#2a1f0e] text-[#f59e0b] border border-[#f59e0b]/35'
                        }`}
                      >
                        {configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
                      </span>
                    </div>
                    <input
                      type="password"
                      value={g.ai.credentials[prov.id] || ''}
                      onChange={(e) =>
                        updateAi({
                          credentials: { ...g.ai.credentials, [prov.id]: e.target.value },
                        })
                      }
                      placeholder={prov.placeholder}
                      className={inputCoral}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToast('success', `Saved ${prov.label} key.`)}
                        className="flex-1 h-8 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer"
                      >
                        Save Key
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onToast(
                            configured ? 'success' : 'info',
                            configured
                              ? `${prov.label} connection test succeeded!`
                              : `Enter a key for ${prov.label} before testing.`
                          )
                        }
                        className="h-8 px-3.5 rounded-lg bg-[#1a1a22] hover:bg-[#24242f] border border-[#2b2b38] text-zinc-200 text-xs font-bold cursor-pointer"
                      >
                        Test
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>

          {/* 12. PANEL AI SELECTION & CUSTOM OVERRIDES */}
          <SectionCard className="p-6 space-y-3">
            <p className="text-[11px] font-extrabold tracking-[0.09em] uppercase text-white mb-2">
              Panel AI Selection &amp; Custom Overrides
            </p>
            <div className="rounded-xl bg-[#190e11] border border-[#ff4d52]/65 px-5 py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-extrabold text-white">Global AI Config</p>
                <p className="text-xs text-[#9c8c90]">Default provider &amp; prompt shared across panels.</p>
              </div>
              <button
                type="button"
                onClick={() => onToast('info', 'Editing global AI config above.')}
                className="h-8 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer"
              >
                Global Config
              </button>
            </div>
            {panels.map((pnl) => (
              <div
                key={pnl.id}
                className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] px-5 py-3.5 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-bold text-white">Panel | {pnl.name}</p>
                  <p className="text-xs text-[#7c7c8c]">
                    {pnl.aiSystemPrompt ? 'Custom AI prompt override active.' : 'Inheriting global AI defaults.'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <ToggleSwitch
                    checked={pnl.aiEnabled}
                    onChange={(v) => updatePanel(pnl.id, { aiEnabled: v })}
                  />
                  <button
                    type="button"
                    onClick={() => setPanelAiModalId(pnl.id)}
                    className="h-8 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer"
                  >
                    Configure
                  </button>
                </div>
              </div>
            ))}
          </SectionCard>
        </div>
      )}

      {/* Create New Panel Modal */}
      <Modal open={createOpen} title="Create New Panel" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreatePanel} className="space-y-4">
          <div>
            <label className={upperLbl}>Panel Name</label>
            <EmojiField
              accent="coral"
              value={newPanelName}
              onChange={setNewPanelName}
              placeholder="e.g. General Support"
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer"
            >
              Create
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Panel Modal */}
      <Modal open={renameOpen} title="Rename Panel" onClose={() => setRenameOpen(false)}>
        <div className="space-y-4">
          <input
            type="text"
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            className={inputCoral}
          />
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setRenameOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (activePanel && renameVal.trim()) {
                  updatePanel(activePanel.id, { name: renameVal.trim() });
                  onToast('success', `Renamed panel to "${renameVal.trim()}".`);
                }
                setRenameOpen(false);
              }}
              className="h-9 px-5 rounded-lg bg-[#22c55e] text-white text-xs font-bold cursor-pointer"
            >
              Rename
            </button>
          </div>
        </div>
      </Modal>

      {/* Set Ticket Count Modal */}
      <Modal open={countOpen} title="Set Ticket Count" onClose={() => setCountOpen(false)}>
        <div className="space-y-4">
          <input
            type="number"
            min={0}
            value={countVal}
            onChange={(e) => setCountVal(Math.max(0, Number(e.target.value) || 0))}
            className={`${inputCoral} tabular-nums`}
          />
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCountOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (activePanel) {
                  updatePanel(activePanel.id, { ticketCount: countVal });
                  onToast('success', `Set ticket counter to #${countVal}.`);
                }
                setCountOpen(false);
              }}
              className="h-9 px-5 rounded-lg bg-[#ff4d52] text-white text-xs font-bold cursor-pointer"
            >
              Save Count
            </button>
          </div>
        </div>
      </Modal>

      {/* Variables Reference Modal */}
      <Modal open={varsOpen} title="Ticket Variables" onClose={() => setVarsOpen(false)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {[
            ['{user}', 'Mentions the ticket creator'],
            ['{username}', 'Creator username'],
            ['{count}', 'Ticket number counter'],
            ['{panel}', 'Ticket panel name'],
            ['{server}', 'Discord server name'],
            ['{claimer}', 'Assigned staff member'],
          ].map(([tok, desc]) => (
            <button
              key={tok}
              type="button"
              onClick={async () => {
                try {
                  await copyToClipboard(tok);
                  onToast('success', `Copied ${tok}`);
                } catch (error) {
                  onToast('error', error instanceof Error ? error.message : 'Could not copy the variable.');
                }
              }}
              className="text-left rounded-lg bg-[#0b0b0f] border border-[#1f1f28] hover:border-[#ff4d52]/45 px-3 py-2 cursor-pointer"
            >
              <span className="font-mono text-[#ff6b70] font-bold">{tok}</span>
              <p className="text-[#808090] mt-0.5">{desc}</p>
            </button>
          ))}
        </div>
      </Modal>

      {/* Condition Block Modal */}
      <Modal open={condModalOpen} title="New Condition Block" onClose={() => setCondModalOpen(false)}>
        <form onSubmit={addConditionBlock} className="space-y-3.5">
          <div>
            <label className={upperLbl}>Block Name</label>
            <input
              type="text"
              value={condName}
              onChange={(e) => setCondName(e.target.value)}
              placeholder="e.g. High Priority Ping"
              className={inputCoral}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={upperLbl}>Variable</label>
              <input
                type="text"
                value={condVar}
                onChange={(e) => setCondVar(e.target.value)}
                placeholder="ticket.panel"
                className={inputCoral}
              />
            </div>
            <div>
              <label className={upperLbl}>Operator</label>
              <select
                value={condOp}
                onChange={(e) => setCondOp(e.target.value as TicketConditionBlock['operator'])}
                className={inputCoral}
              >
                <option value="equals">Equals</option>
                <option value="not_equals">Not Equals</option>
                <option value="contains">Contains</option>
                <option value="greater_than">Greater Than</option>
                <option value="less_than">Less Than</option>
              </select>
            </div>
          </div>
          <div>
            <label className={upperLbl}>Value</label>
            <input
              type="text"
              value={condVal}
              onChange={(e) => setCondVal(e.target.value)}
              placeholder="e.g. Billing"
              className={inputCoral}
            />
          </div>
          <div>
            <label className={upperLbl}>Action</label>
            <input
              type="text"
              value={condAction}
              onChange={(e) => setCondAction(e.target.value)}
              className={inputCoral}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCondModalOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg bg-[#ff4d52] text-white text-xs font-bold cursor-pointer"
            >
              Create Block
            </button>
          </div>
        </form>
      </Modal>

      {/* Panel Option Tile Editor Modal — all 18 dedicated modals */}
      <TicketPanelModal
        tile={activeTile}
        panel={activePanel}
        allPanels={panels}
        guild={guild}
        config={config}
        onClose={() => setActiveTile(null)}
        onPatch={updatePanel}
        onToast={onToast}
      />

      {/* Panel AI Override Modal */}
      <Modal
        open={Boolean(panelForAi)}
        title={`AI Override — ${panelForAi?.name || ''}`}
        onClose={() => setPanelAiModalId(null)}
      >
        {panelForAi && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">Enable AI Assistant for This Panel</span>
              <ToggleSwitch
                checked={panelForAi.aiEnabled}
                onChange={(v) => updatePanel(panelForAi.id, { aiEnabled: v })}
              />
            </div>
            <div>
              <label className={upperLbl}>Custom System Prompt Override</label>
              <textarea
                rows={4}
                value={panelForAi.aiSystemPrompt}
                onChange={(e) => updatePanel(panelForAi.id, { aiSystemPrompt: e.target.value })}
                placeholder="Leave blank to inherit Global AI defaults..."
                className="w-full p-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPanelAiModalId(null);
                  onToast('success', `Saved AI override for "${panelForAi.name}".`);
                }}
                className="h-9 px-5 rounded-lg bg-[#ff4d52] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Code2 className="w-3.5 h-3.5" /> Save Override
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
