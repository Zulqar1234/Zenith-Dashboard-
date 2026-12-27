import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  FileText,
  Flame,
  Globe,
  Hash,
  ListChecks,
  MailOpen,
  Music2,
  Palette,
  Plus,
  Save,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Trophy,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  AUTOMOD_PRESETS,
  AUTOMOD_RULES_CATALOG,
  CARD_THEMES,
  URL_DOMAIN_PRESETS,
  type AutomodAction,
  type AutomodRuleMeta,
} from '../../data/zenithCatalog';
import type {
  AntiPingBypass,
  AntiPingTarget,
  AutomodBypass,
  BotStatus,
  CardThemeConfig,
  GuildConfig,
  GuildSummary,
  StrikeLadderEntry,
} from '../../types/zenith';
import { Modal, MultiChipSelect, SectionCard, ToggleSwitch } from '../UiPrimitives';

interface CoreProps {
  guild: GuildSummary;
  config: GuildConfig;
  status: BotStatus | null;
  liveUptime: string;
  onUpdate: (updater: (prev: GuildConfig) => GuildConfig) => void;
  onQuickSave: (nextConfig: GuildConfig, moduleName: string, summary: string) => Promise<void>;
  onToast?: (type: 'success' | 'error' | 'info', text: string) => void;
}

const ACTION_LABELS: Record<AutomodAction, string> = {
  warn: 'Warn',
  delete: 'Delete Message',
  timeout: 'Timeout (Mute)',
  kick: 'Kick',
  ban: 'Ban',
  alert: 'Alert Staff',
  lockdown: 'Server Lockdown',
};

const AUTOMOD_GROUPS: Array<'All' | AutomodRuleMeta['group']> = [
  'All',
  'Core',
  'Security',
  'Content',
  'Formatting',
  'Files & Bots',
  'Join Protection',
];

const THEME_SLOTS: { key: keyof CardThemeConfig; label: string; allowInherit: boolean }[] = [
  { key: 'general', label: 'General Theme (Fallback)', allowInherit: false },
  { key: 'music', label: 'Music Card Theme', allowInherit: true },
  { key: 'queue', label: 'Queue Card Theme', allowInherit: true },
  { key: 'search', label: 'Search Card Theme', allowInherit: true },
  { key: 'help', label: 'Help Menu Theme', allowInherit: true },
];

const inputCls =
  'w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none transition-colors';

const labelCls = 'block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2';

const TagListEditor: React.FC<{
  label: string;
  placeholder: string;
  items: string[];
  onChange: (next: string[]) => void;
}> = ({ label, placeholder, items, onChange }) => {
  const [val, setVal] = useState('');
  const addItem = () => {
    const cleaned = val
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (cleaned.length === 0) return;
    const next = Array.from(new Set([...items, ...cleaned]));
    onChange(next);
    setVal('');
  };
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="flex-1 h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
        />
        <button
          type="button"
          onClick={addItem}
          className="h-10 px-4 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>
      {items.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#16161d] border border-[#272733] text-xs font-mono text-zinc-200"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(items.filter((x) => x !== item))}
                className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                aria-label={`Remove ${item}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const OverviewModule: React.FC<{
  guild: GuildSummary;
  status: BotStatus | null;
  liveUptime: string;
}> = ({ guild, status, liveUptime }) => (
  <div className="space-y-6">
    <div className="flex flex-wrap gap-5">
      <SectionCard className="w-full sm:w-[270px] px-7 py-6 hover:border-[#ff4d52]/35 transition-colors">
        <p className="text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894]">
          Users Punished
        </p>
        <p className="mt-3 text-[34px] font-extrabold text-white tabular-nums leading-none">
          {guild.usersPunished}
        </p>
      </SectionCard>
      <SectionCard className="w-full sm:w-[270px] px-7 py-6 hover:border-[#ff4d52]/35 transition-colors">
        <p className="text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894]">
          Violations Stopped
        </p>
        <p className="mt-3 text-[34px] font-extrabold text-white tabular-nums leading-none">
          {guild.violationsStopped ?? '—'}
        </p>
      </SectionCard>
    </div>

    <SectionCard className="px-7 py-7">
      <h2 className="text-[20px] font-extrabold tracking-tight text-white">BOT Status</h2>
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div>
          <p className="text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894]">
            Uptime
          </p>
          <p className="mt-2 text-[18px] font-bold text-white tabular-nums">
            {liveUptime || status?.uptimeFormatted || '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894]">
            Latency
          </p>
          <p className="mt-2 text-[18px] font-bold text-white tabular-nums">
            {status ? `${status.latencyMs}ms` : '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894]">
            Database
          </p>
          <p
            className={`mt-2 text-[18px] font-extrabold tracking-wide ${
              status?.database === 'DEGRADED' ? 'text-amber-400' : 'text-[#22c55e]'
            }`}
          >
            {status?.database || '—'}
          </p>
        </div>
      </div>
    </SectionCard>
  </div>
);

export const UserOverviewModule: React.FC<{ guild: GuildSummary }> = ({ guild }) => {
  const channels = guild.channelCount ?? guild.channels.length;
  const roles = guild.roleCount ?? guild.roles.length;
  const bots = guild.botCount ?? 0;
  const online = guild.onlineCount;
  const members = guild.memberCount;

  const topMembers = (guild.topMembers || []).slice(0, 10);

  // Pentagon Radar Chart geometry (Channels, Roles, Bots, Online, Members)
  const cx = 190;
  const cy = 148;
  const maxR = 104;
  const values = [channels, roles, bots, online, members];
  const maxVal = Math.max(...values, 1);
  // Subtle logarithmic/visual clamping so smaller metrics still appear clearly at center like the screenshot
  const norm = values.map((v) => Math.max(0.03, Math.min(1, v / maxVal)));
  const labels = ['Channels', 'Roles', 'Bots', 'Online', 'Members'];

  const getPoint = (idx: number, ratio: number) => {
    const angle = (-90 + idx * 72) * (Math.PI / 180);
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const rings = [0.2, 0.4, 0.6, 0.8, 1];
  const dataPoints = norm.map((r, i) => getPoint(i, r));
  const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const avatarGradients = [
    'from-[#7c2d6e] via-[#311b44] to-[#0f172a]',
    'from-[#1e4d4f] via-[#1b3a3a] to-[#0f172a]',
    'from-[#4a2b34] via-[#271b24] to-[#0f172a]',
  ];

  return (
    <div className="space-y-6">
      {/* 5 KPI Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { icon: Hash, label: 'CHANNELS', value: channels },
          { icon: Shield, label: 'ROLES', value: roles },
          { icon: Bot, label: 'BOTS', value: bots },
          { icon: Wifi, label: 'ONLINE', value: online },
          { icon: Users, label: 'MEMBERS', value: members },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <SectionCard
              key={kpi.label}
              className="px-6 py-5 flex flex-col justify-between min-h-[118px] hover:border-[#ff4d52]/35 transition-colors"
            >
              <Icon className="w-4 h-4 text-[#7c7c8c]" />
              <div className="mt-4">
                <p className="text-[30px] font-extrabold text-white tabular-nums leading-none tracking-tight">
                  {kpi.value}
                </p>
                <p className="mt-2 text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#7f7f8f]">
                  {kpi.label}
                </p>
              </div>
            </SectionCard>
          );
        })}
      </div>

      {/* Server Health Radar Card */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5">
        <SectionCard className="px-7 py-6">
          <div className="flex items-center gap-2.5 mb-2">
            <ShieldAlert className="w-4.5 h-4.5 text-[#ff4d52]" />
            <h2 className="text-[15.5px] font-extrabold text-white tracking-tight">
              Server Health Radar
            </h2>
          </div>

          <div className="w-full flex items-center justify-center py-2">
            <svg
              viewBox="0 0 380 296"
              className="w-full max-w-[400px] h-auto select-none"
              role="img"
              aria-label="Server Health Radar"
            >
              {/* Concentric pentagon rings */}
              {rings.map((ratio) => {
                const pts = labels
                  .map((_, i) => {
                    const p = getPoint(i, ratio);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={ratio}
                    points={pts}
                    fill="none"
                    stroke="rgba(255,255,255,0.065)"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Radial axis lines */}
              {labels.map((label, i) => {
                const p = getPoint(i, 1);
                return (
                  <line
                    key={label}
                    x1={cx}
                    y1={cy}
                    x2={p.x}
                    y2={p.y}
                    stroke="rgba(255,255,255,0.065)"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Data polygon */}
              <polygon
                points={dataPolygon}
                fill="rgba(255,77,82,0.18)"
                stroke="#ff4d52"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />

              {/* Data vertex dots */}
              {dataPoints.map((p, i) => (
                <circle
                  key={labels[i]}
                  cx={p.x}
                  cy={p.y}
                  r={norm[i] > 0.25 ? 4 : 3.2}
                  fill="#ff4d52"
                />
              ))}

              {/* Axis labels */}
              {labels.map((label, i) => {
                const p = getPoint(i, 1.22);
                const anchor =
                  i === 0 ? 'middle' : i === 1 || i === 2 ? 'start' : 'end';
                return (
                  <text
                    key={label}
                    x={p.x}
                    y={p.y + (i === 0 ? -4 : 4)}
                    textAnchor={anchor}
                    fill="#9090a0"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {label}
                  </text>
                );
              })}
            </svg>
          </div>
        </SectionCard>
      </div>

      {/* Most Active Members */}
      <SectionCard className="px-7 py-6">
        <div className="flex items-center gap-2.5 mb-5">
          <Trophy className="w-4.5 h-4.5 text-[#ff4d52]" />
          <h2 className="text-[15.5px] font-extrabold text-white tracking-tight">
            Most Active Members (Top 10)
          </h2>
        </div>

        {topMembers.length === 0 ? (
          <p className="rounded-xl bg-[#0e0e13] border border-[#1d1d26] px-4 py-8 text-center text-sm text-[#8a8a95]">
            No level activity has been recorded for this server yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {topMembers.map((m, idx) => (
              <div
                key={`${m.rank}-${m.username}`}
                className="rounded-xl bg-[#0e0e13] border border-[#1d1d26] hover:border-[#ff4d52]/40 px-4 py-3.5 flex items-center gap-3.5 transition-colors"
              >
                <span className="text-[15px] font-extrabold text-[#ff4d52] tabular-nums shrink-0 w-7">
                  #{m.rank}
                </span>
                {m.avatarUrl ? (
                  <img
                    src={m.avatarUrl}
                    alt={m.username}
                    className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/10"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-full shrink-0 border border-white/10 bg-gradient-to-br ${
                      avatarGradients[idx % avatarGradients.length]
                    } flex items-center justify-center text-xs font-extrabold text-white uppercase`}
                  >
                    {m.username.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[13.5px] font-extrabold text-white truncate">
                    {m.username}
                  </p>
                  <p className="text-[11px] font-medium text-[#7e7e8f] tabular-nums mt-0.5">
                    Level {m.level}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
};

export const GeneralModule: React.FC<Pick<CoreProps, 'guild' | 'config' | 'onUpdate' | 'onQuickSave'>> = ({
  guild,
  config,
  onUpdate,
  onQuickSave,
}) => {
  const [prefixInput, setPrefixInput] = useState(config.prefix);
  const [savingPrefix, setSavingPrefix] = useState(false);
  const [savingRequest, setSavingRequest] = useState(false);
  const [savingThemes, setSavingThemes] = useState(false);
  const textChannels = guild.channels.filter((c) => c.type === 'text');

  React.useEffect(() => {
    setPrefixInput(config.prefix);
  }, [config.prefix]);

  const handleSavePrefix = async () => {
    const trimmed = prefixInput.trim();
    if (!trimmed || trimmed.length > 5) return;
    setSavingPrefix(true);
    try {
      await onQuickSave({ ...config, prefix: trimmed }, 'General', `Updated command prefix to "${trimmed}".`);
    } finally {
      setSavingPrefix(false);
    }
  };

  const handleSaveRequest = async () => {
    setSavingRequest(true);
    try {
      await onQuickSave(config, 'General', 'Saved Music Request System settings.');
    } finally {
      setSavingRequest(false);
    }
  };

  const handleSaveThemes = async () => {
    setSavingThemes(true);
    try {
      await onQuickSave(config, 'General', 'Saved Card Theme settings.');
    } finally {
      setSavingThemes(false);
    }
  };

  const resolvedThemeId = (slot: keyof CardThemeConfig) =>
    config.cardThemes[slot] === 'inherit' ? config.cardThemes.general : config.cardThemes[slot];

  const resolveThemeMeta = (id: string) => CARD_THEMES.find((t) => t.id === id) || CARD_THEMES[0];

  return (
    <div className="space-y-6">
      {/* Command Prefix */}
      <SectionCard className="p-7">
        <div className="flex items-center gap-2.5">
          <Terminal className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">Command Prefix</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Set the prefix members use to run bot commands in this server.
        </p>

        <div className="mt-5">
          <label className={labelCls}>Prefix</label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              maxLength={5}
              value={prefixInput}
              onChange={(e) => setPrefixInput(e.target.value)}
              placeholder="~"
              className="flex-1 h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] focus:border-[#ff4d52]/65 focus:outline-none text-white font-mono text-sm"
            />
            <button
              type="button"
              onClick={handleSavePrefix}
              disabled={savingPrefix || !prefixInput.trim()}
              className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingPrefix ? 'Saving...' : 'Save Prefix'}
            </button>
          </div>
          <p className="mt-2.5 text-[12px] text-[#7c7c88]">
            Current: <span className="text-[#ff4d52] font-mono font-semibold">{config.prefix}</span>
            {' · '}Example: <span className="text-white font-mono font-semibold">{prefixInput.trim() || '.'}help</span>
            {' · '}Bot default: <span className="font-mono">.</span> · Max 5 characters
          </p>
        </div>
      </SectionCard>

      {/* Music Request System — matched 100% to image_9c343a70.png */}
      <SectionCard className="p-7">
        <div className="flex items-center gap-2.5">
          <MailOpen className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">Music Request System</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Configure a dedicated channel where members can send music requests directly.
        </p>

        <div className="mt-5 space-y-5">
          <div className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-white">Enable Request System</p>
              <p className="text-xs text-[#858592] mt-0.5">
                Activate the request-only text channel system.
              </p>
            </div>
            <ToggleSwitch
              checked={config.musicRequest.enabled}
              onChange={(v) =>
                onUpdate((prev) => ({ ...prev, musicRequest: { ...prev.musicRequest, enabled: v } }))
              }
              label="Enable Music Request System"
            />
          </div>

          {config.musicRequest.enabled && (
            <>
              <div>
                <label className={labelCls}>Request Text Channel</label>
                <select
                  value={config.musicRequest.channelId}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      musicRequest: { ...prev.musicRequest, channelId: e.target.value },
                    }))
                  }
                  className={inputCls}
                >
                  <option value="">Select a text channel...</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}># {c.name}</option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-white">Clean All Messages</p>
                  <p className="text-xs text-[#858592] mt-0.5">
                    Delete all user and bot messages except the current playing music card after 10 seconds.
                  </p>
                </div>
                <ToggleSwitch
                  checked={config.musicRequest.cleanAllMessages}
                  onChange={(v) =>
                    onUpdate((prev) => ({
                      ...prev,
                      musicRequest: { ...prev.musicRequest, cleanAllMessages: v },
                    }))
                  }
                  label="Clean All Messages"
                />
              </div>
            </>
          )}
        </div>

        <div className="mt-5">
          <button
            type="button"
            onClick={handleSaveRequest}
            disabled={savingRequest}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingRequest ? 'Saving...' : 'Save Request Settings'}
          </button>
        </div>
      </SectionCard>

      {/* Card Theme — COMPLETELY FREE, NO PREMIUM LOCK */}
      <SectionCard className="p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2.5">
              <Palette className="w-5 h-5 text-[#ff4d52]" />
              <h2 className="text-[19px] font-extrabold text-white">Card Theme</h2>
            </div>
            <p className="text-[13px] text-[#8a8a95] mt-1">
              Set the visual card style in this server.
            </p>
          </div>
          <span className="self-start sm:self-center text-[11px] font-bold tracking-[0.08em] uppercase text-[#22c55e]">
            Free for all servers
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {THEME_SLOTS.map((slot) => {
            const resolved = resolveThemeMeta(resolvedThemeId(slot.key));
            return (
              <div key={slot.key}>
                <label className="block text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-2 truncate">
                  {slot.label}
                </label>
                <select
                  value={config.cardThemes[slot.key]}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      cardThemes: { ...prev.cardThemes, [slot.key]: e.target.value },
                    }))
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-[13px] focus:border-[#ff4d52]/65 focus:outline-none cursor-pointer"
                >
                  {slot.allowInherit && <option value="inherit">Inherit (Follow General)</option>}
                  {CARD_THEMES.map((theme) => (
                    <option key={theme.id} value={theme.id}>
                      {theme.label}
                    </option>
                  ))}
                </select>
                <div
                  className="mt-2 h-8 rounded-lg border border-white/10 px-2.5 flex items-center gap-2 transition-colors"
                  style={{ backgroundColor: resolved.bg }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: resolved.accent }}
                  />
                  <span className="text-[11px] font-semibold text-zinc-200 truncate">
                    {resolved.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6">
          <button
            type="button"
            onClick={handleSaveThemes}
            disabled={savingThemes}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingThemes ? 'Saving...' : 'Save Theme Settings'}
          </button>
        </div>
      </SectionCard>

      {/* Server Preferences */}
      <SectionCard className="p-7">
        <h2 className="text-[19px] font-extrabold text-white">Server Preferences</h2>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Localization, nickname, and default embed styling for {guild.name}.
        </p>
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <label className={labelCls}>Language</label>
            <select
              value={config.language}
              onChange={(e) => onUpdate((prev) => ({ ...prev, language: e.target.value }))}
              className={inputCls}
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="ur">Urdu</option>
              <option value="hi">Hindi</option>
              <option value="es">Spanish</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Timezone</label>
            <select
              value={config.timezone}
              onChange={(e) => onUpdate((prev) => ({ ...prev, timezone: e.target.value }))}
              className={inputCls}
            >
              <option value="UTC">UTC</option>
              <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="America/New_York">America/New_York (EST)</option>
              <option value="Europe/London">Europe/London (GMT)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Bot Nickname</label>
            <input
              type="text"
              value={config.botNickname}
              onChange={(e) => onUpdate((prev) => ({ ...prev, botNickname: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Embed Accent</label>
            <div className="flex items-center gap-3 h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b]">
              <input
                type="color"
                value={config.embedColor}
                onChange={(e) => onUpdate((prev) => ({ ...prev, embedColor: e.target.value }))}
                className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
              />
              <span className="text-xs font-mono text-zinc-200 uppercase">{config.embedColor}</span>
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

export const AutomodModule: React.FC<Pick<CoreProps, 'guild' | 'config' | 'onUpdate' | 'onToast'>> = ({
  guild,
  config,
  onUpdate,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<string>('global');
  const [groupFilter, setGroupFilter] = useState<'All' | AutomodRuleMeta['group']>('All');
  const [ruleSearch, setRuleSearch] = useState('');
  const [bypassModalOpen, setBypassModalOpen] = useState(false);
  const [bypassType, setBypassType] = useState<AutomodBypass['type']>('role');
  const [bypassTarget, setBypassTarget] = useState('');
  const [bypassWhitelist, setBypassWhitelist] = useState('');

  // Strike ladder quick add state
  const [newStrikePts, setNewStrikePts] = useState(4);
  const [newStrikeAction, setNewStrikeAction] = useState<StrikeLadderEntry['action']>('timeout');
  const [newStrikeDuration, setNewStrikeDuration] = useState('30m');

  // AntiPing quick add state
  const [apTargetType, setApTargetType] = useState<AntiPingTarget['type']>('role');
  const [apTargetId, setApTargetId] = useState('');
  const [apBypassActorType, setApBypassActorType] = useState<AntiPingBypass['actorType']>('role');
  const [apBypassActorId, setApBypassActorId] = useState('');
  const [apBypassTargetType, setApBypassTargetType] = useState<AntiPingBypass['targetType']>('all');
  const [apBypassTargetId, setApBypassTargetId] = useState('');

  const stripRef = useRef<HTMLDivElement>(null);
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const scrollStrip = (dir: number) => stripRef.current?.scrollBy({ left: dir * 280, behavior: 'smooth' });

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return AUTOMOD_RULES_CATALOG.filter((r) => {
      if (groupFilter !== 'All' && r.group !== groupFilter) return false;
      if (q && !r.label.toLowerCase().includes(q) && !r.key.toLowerCase().includes(q) && !r.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [groupFilter, ruleSearch]);

  const currentRuleMeta = AUTOMOD_RULES_CATALOG.find((r) => r.key === activeTab) || null;
  const activeRule = activeTab !== 'global' ? config.automod.rules[activeTab] : null;

  const enabledRulesCount = useMemo(
    () => AUTOMOD_RULES_CATALOG.filter((r) => config.automod.rules[r.key]?.enabled).length,
    [config.automod.rules]
  );

  const applyPreset = (presetKey: 'light' | 'balanced' | 'strict') => {
    const preset = AUTOMOD_PRESETS[presetKey];
    onUpdate((prev) => {
      const nextRules = { ...prev.automod.rules };
      for (const meta of AUTOMOD_RULES_CATALOG) {
        const cur = nextRules[meta.key];
        if (!cur) continue;
        const shouldEnable = preset.enabled.includes(meta.key);
        let nextAction = cur.action;
        if (meta.key === 'antiRaid') {
          nextAction = preset.raidAction;
        } else if (meta.allowedActions.includes(preset.action)) {
          nextAction = preset.action;
        }
        nextRules[meta.key] = {
          ...cur,
          enabled: shouldEnable,
          action: nextAction,
          ...(preset.thresholds[meta.key] !== undefined ? { threshold: preset.thresholds[meta.key] } : {}),
          ...(meta.key === 'antiRaid' ? { windowSec: preset.raidWindowSec } : {}),
        };
      }
      return {
        ...prev,
        automod: {
          ...prev.automod,
          global: { ...prev.automod.global, enabled: true },
          rules: nextRules,
        },
      };
    });
    onToast?.('info', `Applied "${presetKey.toUpperCase()}" AutoMod preset — review and click Save Changes.`);
  };

  const updateRule = (key: string, patch: Partial<GuildConfig['automod']['rules'][string]>) => {
    onUpdate((prev) => ({
      ...prev,
      automod: {
        ...prev.automod,
        rules: {
          ...prev.automod.rules,
          [key]: { ...prev.automod.rules[key], ...patch },
        },
      },
    }));
  };

  const handleAddBypass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRule || activeTab === 'global' || !bypassTarget.trim()) return;
    const newItem: AutomodBypass = {
      id: `bp-${Date.now()}`,
      type: bypassType,
      target: bypassTarget.trim(),
      whitelist: bypassWhitelist
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    updateRule(activeTab, { bypasses: [...activeRule.bypasses, newItem] });
    setBypassTarget('');
    setBypassWhitelist('');
    setBypassModalOpen(false);
  };

  const handleRemoveBypass = (id: string) => {
    if (!activeRule || activeTab === 'global') return;
    updateRule(activeTab, { bypasses: activeRule.bypasses.filter((b) => b.id !== id) });
  };

  return (
    <div className="space-y-5">
      {/* Group Filter + Rule Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {AUTOMOD_GROUPS.map((grp) => (
            <button
              key={grp}
              type="button"
              onClick={() => setGroupFilter(grp)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                groupFilter === grp
                  ? 'bg-[#261215] border-[#c23b42] text-white'
                  : 'bg-[#121216] border-[#202029] text-[#a2a2ae] hover:text-white hover:border-[#353543]'
              }`}
            >
              {grp}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-[#8c8c99] whitespace-nowrap tabular-nums">
            {enabledRulesCount}/{AUTOMOD_RULES_CATALOG.length} active
          </span>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#777782] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              placeholder="Search 41 rules..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0b0b0f] border border-[#22222b] text-xs text-white placeholder:text-[#6e6e7b] focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Horizontal Scrollable Automod Sub-Tab Bar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => scrollStrip(-1)}
          className="w-8 h-8 rounded-full bg-[#131318] border border-[#24242e] text-zinc-400 hover:text-white hover:border-[#ff4d52]/40 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          aria-label="Scroll rules left"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div ref={stripRef} className="flex-1 overflow-x-auto no-scrollbar flex items-center gap-2 py-1">
          <button
            type="button"
            onClick={() => setActiveTab('global')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
              activeTab === 'global'
                ? 'bg-[#261215] border-[#c23b42] text-white'
                : 'bg-transparent border-transparent text-[#b1b1bc] hover:text-white hover:bg-[#141419]'
            }`}
          >
            <Globe className={`w-3.5 h-3.5 ${activeTab === 'global' ? 'text-[#ff4d52]' : 'text-[#8c8c98]'}`} />
            Global &amp; Ignored
          </button>

          {filteredRules.map((tab) => {
            const isActive = activeTab === tab.key;
            const ruleEnabled = config.automod.rules[tab.key]?.enabled;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  isActive
                    ? 'bg-[#261215] border-[#c23b42] text-white'
                    : 'bg-transparent border-transparent text-[#b1b1bc] hover:text-white hover:bg-[#141419]'
                }`}
              >
                <Shield
                  className={`w-3.5 h-3.5 ${
                    isActive ? 'text-[#ff4d52]' : ruleEnabled ? 'text-[#22c55e]' : 'text-[#6c6c78]'
                  }`}
                />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollStrip(1)}
          className="w-8 h-8 rounded-full bg-[#131318] border border-[#24242e] text-zinc-400 hover:text-white hover:border-[#ff4d52]/40 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          aria-label="Scroll rules right"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {activeTab === 'global' ? (
        <div className="space-y-6">
          {/* Global Configuration */}
          <SectionCard className="p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-[19px] font-extrabold text-white">Global Configuration</h2>
                <p className="text-[13px] text-[#8a8a95] mt-1">
                  Master switches and fallback defaults matching your automod.js configuration.
                </p>
              </div>
              <ToggleSwitch
                checked={config.automod.global.enabled}
                onChange={(v) =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: { ...prev.automod, global: { ...prev.automod.global, enabled: v } },
                  }))
                }
                label="Enable AutoMod Globally"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label className={labelCls}>Global Log Channel</label>
                <select
                  value={config.automod.global.logChannel}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, global: { ...prev.automod.global, logChannel: e.target.value } },
                    }))
                  }
                  className={inputCls}
                >
                  <option value="">Select log channel...</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}># {c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelCls}>Delete Warn After (s)</label>
                <select
                  value={config.automod.global.deleteWarnAfter}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: {
                        ...prev.automod,
                        global: { ...prev.automod.global, deleteWarnAfter: Number(e.target.value) },
                      },
                    }))
                  }
                  className={inputCls}
                >
                  <option value={0}>Off</option>
                  <option value={3}>After 3 seconds</option>
                  <option value={5}>After 5 seconds</option>
                  <option value={10}>After 10 seconds</option>
                  <option value={30}>After 30 seconds</option>
                </select>
              </div>

              <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Ignore Admins</span>
                <ToggleSwitch
                  checked={config.automod.global.ignoreAdmins}
                  onChange={(v) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, global: { ...prev.automod.global, ignoreAdmins: v } },
                    }))
                  }
                  label="Ignore Admins and Owner"
                />
              </div>

              <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Debug Logging</span>
                <ToggleSwitch
                  checked={config.automod.global.debug}
                  onChange={(v) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, global: { ...prev.automod.global, debug: v } },
                    }))
                  }
                  label="Debug Logging"
                />
              </div>
            </div>

            {/* Quick Presets */}
            <div className="pt-4 border-t border-[#1c1c24] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#ff4d52]" />
                <span className="text-sm font-bold text-white">Quick Presets</span>
                <span className="text-xs text-[#838391]">Apply instant protection profiles across all 41 rules.</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(['light', 'balanced', 'strict'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                      preset === 'strict'
                        ? 'bg-[#2a1216] border-[#ff4d52]/45 text-[#ff6b70] hover:bg-[#ff4d52] hover:text-white'
                        : 'bg-[#15151c] border-[#262632] text-zinc-200 hover:border-[#ff4d52]/45 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* Ignored */}
          <SectionCard className="p-7">
            <h2 className="text-[19px] font-extrabold text-white">Ignored</h2>
            <p className="text-[13px] text-[#8a8a95] mt-1">
              These channels and roles will bypass all protection rules.
            </p>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className={labelCls}>Ignored Channels</label>
                <MultiChipSelect
                  placeholder="Select channels..."
                  options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                  selected={config.automod.global.ignoredChannels}
                  onChange={(next) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, global: { ...prev.automod.global, ignoredChannels: next } },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Ignored Roles</label>
                <MultiChipSelect
                  placeholder="Select roles..."
                  options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                  selected={config.automod.global.ignoredRoles}
                  onChange={(next) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, global: { ...prev.automod.global, ignoredRoles: next } },
                    }))
                  }
                />
              </div>
            </div>
          </SectionCard>

          {/* Warn Heat Escalation */}
          <SectionCard className="p-7 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <Flame className="w-5 h-5 text-[#ff4d52]" />
                  <h2 className="text-[19px] font-extrabold text-white">Warn Heat Escalation</h2>
                </div>
                <p className="text-[13px] text-[#8a8a95] mt-1">
                  Automatically escalate punishment when a user accumulates repeated warnings.
                </p>
              </div>
              <ToggleSwitch
                checked={config.automod.warnHeat.enabled}
                onChange={(v) =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: { ...prev.automod, warnHeat: { ...prev.automod.warnHeat, enabled: v } },
                  }))
                }
                label="Toggle Warn Heat"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label className={labelCls}>Threshold (Warns)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.automod.warnHeat.threshold}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: {
                        ...prev.automod,
                        warnHeat: { ...prev.automod.warnHeat, threshold: Math.min(50, Math.max(1, Number(e.target.value) || 3)) },
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Escalation Action</label>
                <select
                  value={config.automod.warnHeat.action}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: {
                        ...prev.automod,
                        warnHeat: { ...prev.automod.warnHeat, action: e.target.value as 'timeout' | 'kick' | 'ban' },
                      },
                    }))
                  }
                  className={inputCls}
                >
                  <option value="timeout">Timeout</option>
                  <option value="kick">Kick</option>
                  <option value="ban">Ban</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Mute Duration</label>
                <input
                  type="text"
                  value={config.automod.warnHeat.muteDuration}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, warnHeat: { ...prev.automod.warnHeat, muteDuration: e.target.value } },
                    }))
                  }
                  placeholder="1h"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Log Channel</label>
                <select
                  value={config.automod.warnHeat.logChannel}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, warnHeat: { ...prev.automod.warnHeat, logChannel: e.target.value } },
                    }))
                  }
                  className={inputCls}
                >
                  <option value="">Use Global Fallback</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}># {c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-5 py-3.5 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">DM User on Warn Heat</span>
                <ToggleSwitch
                  checked={config.automod.warnHeat.dmUser}
                  onChange={(v) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, warnHeat: { ...prev.automod.warnHeat, dmUser: v } },
                    }))
                  }
                  label="DM User on Warn Heat"
                />
              </div>
              <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-5 py-3.5 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Send Warn Heat Log</span>
                <ToggleSwitch
                  checked={config.automod.warnHeat.sendLog}
                  onChange={(v) =>
                    onUpdate((prev) => ({
                      ...prev,
                      automod: { ...prev.automod, warnHeat: { ...prev.automod.warnHeat, sendLog: v } },
                    }))
                  }
                  label="Send Warn Heat Log"
                />
              </div>
            </div>
          </SectionCard>

          {/* Strike Ladder */}
          <SectionCard className="p-7 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <Zap className="w-5 h-5 text-[#ff4d52]" />
                  <h2 className="text-[19px] font-extrabold text-white">Strike Ladder &amp; Decay</h2>
                </div>
                <p className="text-[13px] text-[#8a8a95] mt-1">
                  Point-based escalation thresholds that automatically decay over time.
                </p>
              </div>
              <ToggleSwitch
                checked={config.automod.strikes.enabled}
                onChange={(v) =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: { ...prev.automod, strikes: { ...prev.automod.strikes, enabled: v } },
                  }))
                }
                label="Toggle Strike System"
              />
            </div>

            <div className="max-w-xs">
              <label className={labelCls}>Decay After (Hours)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={config.automod.strikes.decayHours}
                onChange={(e) =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: {
                      ...prev.automod,
                      strikes: { ...prev.automod.strikes, decayHours: Math.max(1, Number(e.target.value) || 24) },
                    },
                  }))
                }
                className={inputCls}
              />
            </div>

            <div className="space-y-2.5">
              {config.automod.strikes.ladder.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-5 py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-bold text-[#ff4d52] tabular-nums">{step.points} pts</span>
                    <span className="text-[#6f6f7b]">→</span>
                    <span className="font-semibold text-white uppercase text-xs tracking-wider">
                      {step.action}
                      {step.duration ? ` (${step.duration})` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((prev) => ({
                        ...prev,
                        automod: {
                          ...prev.automod,
                          strikes: {
                            ...prev.automod.strikes,
                            ladder: prev.automod.strikes.ladder.filter((s) => s.id !== step.id),
                          },
                        },
                      }))
                    }
                    className="p-1 text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                    aria-label="Remove strike threshold"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <input
                type="number"
                min={1}
                max={100}
                value={newStrikePts}
                onChange={(e) => setNewStrikePts(Math.max(1, Number(e.target.value) || 1))}
                placeholder="Points"
                className="w-24 h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums"
              />
              <select
                value={newStrikeAction}
                onChange={(e) => setNewStrikeAction(e.target.value as StrikeLadderEntry['action'])}
                className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
              >
                <option value="timeout">Timeout</option>
                <option value="kick">Kick</option>
                <option value="ban">Ban</option>
              </select>
              {newStrikeAction === 'timeout' && (
                <input
                  type="text"
                  value={newStrikeDuration}
                  onChange={(e) => setNewStrikeDuration(e.target.value)}
                  placeholder="30m"
                  className="w-24 h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: {
                      ...prev.automod,
                      strikes: {
                        ...prev.automod.strikes,
                        ladder: [
                          ...prev.automod.strikes.ladder,
                          {
                            id: `st-${Date.now()}`,
                            points: newStrikePts,
                            action: newStrikeAction,
                            duration: newStrikeAction === 'timeout' ? newStrikeDuration.trim() || '10m' : '',
                          },
                        ].sort((a, b) => a.points - b.points),
                      },
                    },
                  }))
                }
                className="h-10 px-4 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </SectionCard>

          {/* Allowed Invite Codes + Raid Lockdown */}
          <SectionCard className="p-7 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <TagListEditor
              label="Allowed Invite Codes"
              placeholder="e.g. zenith, myserver (comma-separated)"
              items={config.automod.allowedInviteCodes}
              onChange={(next) =>
                onUpdate((prev) => ({ ...prev, automod: { ...prev.automod, allowedInviteCodes: next } }))
              }
            />
            <div>
              <label className={labelCls}>Raid Lockdown Duration (Minutes)</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={config.automod.raid.lockdownMinutes}
                onChange={(e) =>
                  onUpdate((prev) => ({
                    ...prev,
                    automod: {
                      ...prev.automod,
                      raid: { lockdownMinutes: Math.min(1440, Math.max(0, Number(e.target.value) || 0)) },
                    },
                  }))
                }
                className={inputCls}
              />
              <p className="text-xs text-[#7c7c89] mt-2">
                Set to <code className="font-mono text-white">0</code> for manual unlock only, or 1–1440 minutes for auto-unlock.
              </p>
            </div>
          </SectionCard>

          {/* AntiPing Protection */}
          <SectionCard className="p-7 space-y-6">
            <div>
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5 text-[#ff4d52]" />
                <h2 className="text-[19px] font-extrabold text-white">AntiPing Protection</h2>
              </div>
              <p className="text-[13px] text-[#8a8a95] mt-1">
                Protect VIP users or staff roles from unwanted mentions, with role/user bypass rules.
              </p>
            </div>

            <div className="space-y-3">
              <label className={labelCls}>Protected Targets</label>
              <div className="flex flex-wrap gap-2.5">
                <select
                  value={apTargetType}
                  onChange={(e) => {
                    setApTargetType(e.target.value as AntiPingTarget['type']);
                    setApTargetId('');
                  }}
                  className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs"
                >
                  <option value="role">Role</option>
                  <option value="user">User ID</option>
                </select>
                {apTargetType === 'role' ? (
                  <select
                    value={apTargetId}
                    onChange={(e) => setApTargetId(e.target.value)}
                    className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs"
                  >
                    <option value="">Select role...</option>
                    {guild.roles.map((r) => (
                      <option key={r.id} value={r.id}>@{r.name}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={apTargetId}
                    onChange={(e) => setApTargetId(e.target.value)}
                    placeholder="Enter Discord User ID..."
                    className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs font-mono"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!apTargetId.trim()) return;
                    onUpdate((prev) => ({
                      ...prev,
                      automod: {
                        ...prev.automod,
                        antiPing: {
                          ...prev.automod.antiPing,
                          targets: [
                            ...prev.automod.antiPing.targets,
                            { id: `apt-${Date.now()}`, type: apTargetType, targetId: apTargetId.trim() },
                          ],
                        },
                      },
                    }));
                    setApTargetId('');
                  }}
                  className="h-10 px-4 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Target
                </button>
              </div>
              {config.automod.antiPing.targets.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {config.automod.antiPing.targets.map((t) => {
                    const roleName = t.type === 'role' ? guild.roles.find((r) => r.id === t.targetId)?.name : null;
                    return (
                      <span
                        key={t.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0b0b0f] border border-[#1f1f29] text-xs font-semibold text-white"
                      >
                        <span className="text-[#ff4d52] uppercase text-[10px]">{t.type}</span>
                        {roleName ? `@${roleName}` : t.targetId}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdate((prev) => ({
                              ...prev,
                              automod: {
                                ...prev.automod,
                                antiPing: {
                                  ...prev.automod.antiPing,
                                  targets: prev.automod.antiPing.targets.filter((x) => x.id !== t.id),
                                },
                              },
                            }))
                          }
                          className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#1c1c24] space-y-3">
              <label className={labelCls}>AntiPing Bypasses</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <select
                  value={apBypassActorType}
                  onChange={(e) => setApBypassActorType(e.target.value as AntiPingBypass['actorType'])}
                  className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs"
                >
                  <option value="role">Actor: Role</option>
                  <option value="user">Actor: User ID</option>
                </select>
                <input
                  type="text"
                  value={apBypassActorId}
                  onChange={(e) => setApBypassActorId(e.target.value)}
                  placeholder="Actor role/user ID..."
                  className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs"
                />
                <select
                  value={apBypassTargetType}
                  onChange={(e) => setApBypassTargetType(e.target.value as AntiPingBypass['targetType'])}
                  className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs"
                >
                  <option value="all">Target: All</option>
                  <option value="role">Target: Role</option>
                  <option value="user">Target: User</option>
                </select>
                <input
                  type="text"
                  value={apBypassTargetId}
                  disabled={apBypassTargetType === 'all'}
                  onChange={(e) => setApBypassTargetId(e.target.value)}
                  placeholder={apBypassTargetType === 'all' ? 'All targets' : 'Target ID...'}
                  className="h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs disabled:opacity-45"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!apBypassActorId.trim()) return;
                    onUpdate((prev) => ({
                      ...prev,
                      automod: {
                        ...prev.automod,
                        antiPing: {
                          ...prev.automod.antiPing,
                          bypasses: [
                            ...prev.automod.antiPing.bypasses,
                            {
                              id: `apb-${Date.now()}`,
                              actorType: apBypassActorType,
                              actorId: apBypassActorId.trim(),
                              targetType: apBypassTargetType,
                              targetId: apBypassTargetType === 'all' ? '' : apBypassTargetId.trim(),
                            },
                          ],
                        },
                      },
                    }));
                    setApBypassActorId('');
                    setApBypassTargetId('');
                  }}
                  className="h-10 px-4 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Bypass
                </button>
              </div>
              {config.automod.antiPing.bypasses.length > 0 && (
                <div className="space-y-2 pt-1">
                  {config.automod.antiPing.bypasses.map((bp) => (
                    <div
                      key={bp.id}
                      className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-4 py-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="text-zinc-200 font-mono">
                        {bp.actorType}:{bp.actorId} → {bp.targetType}{bp.targetId ? `:${bp.targetId}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((prev) => ({
                            ...prev,
                            automod: {
                              ...prev.automod,
                              antiPing: {
                                ...prev.automod.antiPing,
                                bypasses: prev.automod.antiPing.bypasses.filter((x) => x.id !== bp.id),
                              },
                            },
                          }))
                        }
                        className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      ) : activeRule && currentRuleMeta ? (
        <SectionCard className="p-7 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <ShieldAlert className="w-5 h-5 text-[#ff4d52]" />
                <h2 className="text-[20px] font-extrabold text-white">{currentRuleMeta.label}</h2>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#90909e]">
                  {currentRuleMeta.group}
                </span>
              </div>
              <p className="text-[13px] text-[#8a8a95] mt-1">{currentRuleMeta.description}</p>
            </div>
            <ToggleSwitch
              checked={activeRule.enabled}
              onChange={(v) => updateRule(currentRuleMeta.key, { enabled: v })}
              label={`Toggle ${currentRuleMeta.label}`}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <div>
              <label className={labelCls}>Action</label>
              <select
                value={activeRule.action}
                onChange={(e) => updateRule(currentRuleMeta.key, { action: e.target.value as AutomodAction })}
                className={inputCls}
              >
                {currentRuleMeta.allowedActions.map((act) => (
                  <option key={act} value={act}>
                    {ACTION_LABELS[act]}
                  </option>
                ))}
              </select>
            </div>

            {activeRule.action === 'timeout' && (
              <div>
                <label className={labelCls}>Mute Duration</label>
                <input
                  type="text"
                  value={activeRule.muteDuration}
                  onChange={(e) => updateRule(currentRuleMeta.key, { muteDuration: e.target.value })}
                  placeholder="10m"
                  className={inputCls}
                />
              </div>
            )}

            {currentRuleMeta.thresholdDefault !== undefined && (
              <div>
                <label className={labelCls}>{currentRuleMeta.thresholdLabel || 'THRESHOLD'}</label>
                <input
                  type="number"
                  min={currentRuleMeta.thresholdMin ?? 1}
                  max={currentRuleMeta.thresholdMax ?? 4000}
                  value={activeRule.threshold ?? currentRuleMeta.thresholdDefault}
                  onChange={(e) =>
                    updateRule(currentRuleMeta.key, {
                      threshold: Math.max(
                        currentRuleMeta.thresholdMin ?? 1,
                        Math.min(currentRuleMeta.thresholdMax ?? 4000, Number(e.target.value) || currentRuleMeta.thresholdDefault!)
                      ),
                    })
                  }
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            )}

            {currentRuleMeta.windowSecDefault !== undefined && (
              <div>
                <label className={labelCls}>Window (Sec)</label>
                <input
                  type="number"
                  min={1}
                  max={3600}
                  value={activeRule.windowSec ?? currentRuleMeta.windowSecDefault}
                  onChange={(e) =>
                    updateRule(currentRuleMeta.key, {
                      windowSec: Math.max(1, Number(e.target.value) || currentRuleMeta.windowSecDefault!),
                    })
                  }
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            )}

            <div>
              <label className={labelCls}>Strike Points</label>
              <input
                type="number"
                min={0}
                max={20}
                value={activeRule.strikePoints}
                onChange={(e) =>
                  updateRule(currentRuleMeta.key, { strikePoints: Math.max(0, Number(e.target.value) || 0) })
                }
                className={`${inputCls} tabular-nums`}
              />
            </div>

            <div>
              <label className={labelCls}>Custom Log Channel</label>
              <select
                value={activeRule.logChannel}
                onChange={(e) => updateRule(currentRuleMeta.key, { logChannel: e.target.value })}
                className={inputCls}
              >
                <option value="">Use Global Fallback</option>
                {textChannels.map((c) => (
                  <option key={c.id} value={c.id}># {c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Custom Warning Message (Optional)</label>
            <input
              type="text"
              value={activeRule.warningMessage}
              onChange={(e) => updateRule(currentRuleMeta.key, { warningMessage: e.target.value })}
              placeholder={`Leave blank for default ${currentRuleMeta.label} warning...`}
              className={inputCls}
            />
          </div>

          {/* Special rule fields */}
          {currentRuleMeta.specialField === 'allowedDomains' && (
            <div className="pt-4 border-t border-[#1e1e26] space-y-5">
              <div>
                <label className={labelCls}>Allowed Domain Presets</label>
                <div className="flex flex-wrap gap-2">
                  {URL_DOMAIN_PRESETS.map((preset) => {
                    const selected = (activeRule.allowedDomainPresets || []).includes(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          const cur = activeRule.allowedDomainPresets || [];
                          const next = selected ? cur.filter((x) => x !== preset) : [...cur, preset];
                          updateRule(currentRuleMeta.key, { allowedDomainPresets: next });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#261215] border-[#ff4d52]/60 text-white'
                            : 'bg-[#0b0b0f] border-[#22222b] text-[#9b9ba8] hover:text-white'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>
              <TagListEditor
                label="Custom Allowed Domains"
                placeholder="e.g. github.com, wikipedia.org"
                items={activeRule.allowedDomains || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { allowedDomains: next })}
              />
            </div>
          )}

          {currentRuleMeta.specialField === 'words' && (
            <div className="pt-4 border-t border-[#1e1e26] grid grid-cols-1 md:grid-cols-2 gap-6">
              <TagListEditor
                label="Blocked Words & Phrases"
                placeholder="Add word or phrase (comma-separated)..."
                items={activeRule.words || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { words: next })}
              />
              <TagListEditor
                label="Wordlist Files (.txt)"
                placeholder="e.g. profanity, slurs (from data/automod/wordlists)"
                items={activeRule.wordlists || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { wordlists: next })}
              />
            </div>
          )}

          {currentRuleMeta.specialField === 'dangerousExtensions' && (
            <div className="pt-4 border-t border-[#1e1e26] grid grid-cols-1 md:grid-cols-2 gap-6">
              <TagListEditor
                label="Blocked Extensions"
                placeholder="e.g. exe, bat, apk"
                items={activeRule.blockedExtensions || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { blockedExtensions: next })}
              />
              <TagListEditor
                label="Allowed Extensions (Overrides)"
                placeholder="e.g. zip, pdf"
                items={activeRule.allowedExtensions || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { allowedExtensions: next })}
              />
            </div>
          )}

          {currentRuleMeta.specialField === 'protectedDomains' && (
            <div className="pt-4 border-t border-[#1e1e26]">
              <TagListEditor
                label="Protected Brand Domains"
                placeholder="e.g. discord.com, steamcommunity.com"
                items={activeRule.protectedDomains || []}
                onChange={(next) => updateRule(currentRuleMeta.key, { protectedDomains: next })}
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-5 py-4 flex items-center justify-between">
              <span className="text-[13.5px] font-bold text-white">DM Punished User</span>
              <ToggleSwitch
                checked={activeRule.dmUser}
                onChange={(v) => updateRule(currentRuleMeta.key, { dmUser: v })}
                label="DM Punished User"
              />
            </div>
            <div className="rounded-xl bg-[#09090c] border border-[#1f1f27] px-5 py-4 flex items-center justify-between">
              <span className="text-[13.5px] font-bold text-white">Send Log</span>
              <ToggleSwitch
                checked={activeRule.sendLog}
                onChange={(v) => updateRule(currentRuleMeta.key, { sendLog: v })}
                label="Send Log"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className={labelCls}>Rule Ignored Channels</label>
              <MultiChipSelect
                placeholder="Select channels..."
                options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                selected={activeRule.ignoredChannels}
                onChange={(next) => updateRule(currentRuleMeta.key, { ignoredChannels: next })}
              />
            </div>
            <div>
              <label className={labelCls}>Rule Ignored Roles</label>
              <MultiChipSelect
                placeholder="Select roles..."
                options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                selected={activeRule.ignoredRoles}
                onChange={(next) => updateRule(currentRuleMeta.key, { ignoredRoles: next })}
              />
            </div>
          </div>

          {/* Rule-Specific Exclusions & Whitelists */}
          <div className="pt-6 border-t border-[#1e1e26]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4 text-[#ff4d52]" />
                <h3 className="text-[15px] font-bold text-white">
                  Rule-Specific Exclusions &amp; Whitelists
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBypassModalOpen(true)}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Bypass
              </button>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1d1d24] text-[10.5px] font-bold tracking-[0.08em] uppercase text-[#7f7f8c]">
                    <th className="py-3 pr-4">Bypass Type</th>
                    <th className="py-3 pr-4">Bypass Target</th>
                    <th className="py-3 pr-4">Whitelist Content / Regex (Comma-Separated, Optional)</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRule.bypasses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#6f6f7a]">
                        No exclusions added for {currentRuleMeta.label}. Click &ldquo;Add Bypass&rdquo; to whitelist a role, channel, user, or content pattern.
                      </td>
                    </tr>
                  ) : (
                    activeRule.bypasses.map((bp) => (
                      <tr key={bp.id} className="border-b border-[#17171e] text-sm">
                        <td className="py-3 pr-4 text-zinc-200 font-semibold uppercase text-xs">{bp.type}</td>
                        <td className="py-3 pr-4 text-white font-mono text-xs">{bp.target}</td>
                        <td className="py-3 pr-4 text-zinc-400 font-mono text-xs">
                          {bp.whitelist.length > 0 ? bp.whitelist.join(', ') : 'Full bypass'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveBypass(bp.id)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-[#ff4d52] hover:bg-[#241215] cursor-pointer"
                            aria-label="Delete bypass"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </SectionCard>
      ) : null}

      <Modal
        open={bypassModalOpen}
        title={`Add Bypass — ${currentRuleMeta?.label || ''}`}
        subtitle="Exclude a specific role, channel, user, or content/regex pattern from this rule."
        onClose={() => setBypassModalOpen(false)}
      >
        <form onSubmit={handleAddBypass} className="space-y-4">
          <div>
            <label className={labelCls}>Bypass Type</label>
            <select
              value={bypassType}
              onChange={(e) => setBypassType(e.target.value as AutomodBypass['type'])}
              className={inputCls}
            >
              <option value="role">Role</option>
              <option value="channel">Channel</option>
              <option value="user">User</option>
              <option value="content">Content / Regex</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Bypass Target</label>
            <input
              type="text"
              required
              value={bypassTarget}
              onChange={(e) => setBypassTarget(e.target.value)}
              placeholder={
                bypassType === 'role'
                  ? 'e.g. role ID or Moderator'
                  : bypassType === 'channel'
                    ? 'e.g. channel ID or #memes'
                    : bypassType === 'user'
                      ? 'e.g. Discord User ID'
                      : 'e.g. /^https:\\/\\/github\\.com/'
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Whitelist Content / Regex (Comma-Separated, Optional)</label>
            <input
              type="text"
              value={bypassWhitelist}
              onChange={(e) => setBypassWhitelist(e.target.value)}
              placeholder="e.g. youtube.com, github.com"
              className={inputCls}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setBypassModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-[#1c1c23] border border-[#2c2c37] text-zinc-200 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer"
            >
              Add Bypass
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const LoggingModule: React.FC<Pick<CoreProps, 'guild' | 'config' | 'onUpdate'>> = ({
  guild,
  config,
  onUpdate,
}) => {
  const textChannels = guild.channels.filter((c) => c.type === 'text');

  return (
    <div className="space-y-6">
      <SectionCard className="p-7 flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Enable Logging System</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Enable or disable logging of server events globally.
          </p>
        </div>
        <ToggleSwitch
          checked={config.logging.enabled}
          onChange={(v) =>
            onUpdate((prev) => ({ ...prev, logging: { ...prev.logging, enabled: v } }))
          }
          label="Enable Logging System"
        />
      </SectionCard>

      {config.logging.enabled && (
        <>
          <SectionCard className="p-7">
            <div className="flex items-center gap-2.5">
              <Hash className="w-5 h-5 text-[#ff4d52]" />
              <h2 className="text-[19px] font-extrabold text-white">Global Log Channel</h2>
            </div>
            <p className="text-[13px] text-[#8a8a95] mt-1">
              The default channel where logged events will be posted if no specific channel is set.
            </p>
            <div className="mt-5">
              <label className={labelCls}>Global Channel</label>
              <select
                value={config.logging.globalChannelId}
                onChange={(e) =>
                  onUpdate((prev) => ({
                    ...prev,
                    logging: { ...prev.logging, globalChannelId: e.target.value },
                  }))
                }
                className="w-full h-12 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm font-medium focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="">Select a global log channel...</option>
                {textChannels.map((c) => (
                  <option key={c.id} value={c.id}># {c.name}</option>
                ))}
              </select>
            </div>
          </SectionCard>

          <SectionCard className="p-7">
            <div className="flex items-center gap-2.5">
              <ListChecks className="w-5 h-5 text-[#ff4d52]" />
              <h2 className="text-[19px] font-extrabold text-white">Log Action Configuration</h2>
            </div>
            <p className="text-[13px] text-[#8a8a95] mt-1">
              Configure channels for individual log types. Disabled actions will not be logged.
            </p>

            <div className="mt-6 space-y-3.5">
              {config.logging.actions.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl bg-[#0b0b0f] border border-[#1d1d25] hover:border-[#2e2e3b] transition-colors px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                >
                  <div>
                    <h3 className="text-[15px] font-bold text-white">{act.name}</h3>
                    <p className="text-[12.5px] text-[#858592] mt-0.5">{act.description}</p>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap">
                    <div className="flex flex-col">
                      <span className="text-[9.5px] font-bold tracking-[0.08em] uppercase text-[#7f7f8c] mb-1">
                        Log Channel
                      </span>
                      <select
                        value={act.channelId}
                        onChange={(e) =>
                          onUpdate((prev) => ({
                            ...prev,
                            logging: {
                              ...prev.logging,
                              actions: prev.logging.actions.map((a) =>
                                a.id === act.id ? { ...a, channelId: e.target.value } : a
                              ),
                            },
                          }))
                        }
                        className="h-9 min-w-[175px] px-3 rounded-lg bg-[#070709] border border-[#24242e] text-xs font-semibold text-white focus:border-[#ff4d52]/65 focus:outline-none"
                      >
                        <option value="">Global Log Channel</option>
                        {textChannels.map((c) => (
                          <option key={c.id} value={c.id}># {c.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2.5 pt-4 md:pt-3 min-w-[116px] justify-end">
                      <span
                        className={`text-[10.5px] font-extrabold tracking-[0.08em] uppercase ${
                          act.enabled ? 'text-[#22c55e]' : 'text-[#848492]'
                        }`}
                      >
                        {act.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <ToggleSwitch
                        checked={act.enabled}
                        onChange={(v) =>
                          onUpdate((prev) => ({
                            ...prev,
                            logging: {
                              ...prev.logging,
                              actions: prev.logging.actions.map((a) =>
                                a.id === act.id ? { ...a, enabled: v } : a
                              ),
                            },
                          }))
                        }
                        label={`Toggle ${act.name}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
};
