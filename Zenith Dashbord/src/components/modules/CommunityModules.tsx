import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Disc3,
  Eye,
  EyeOff,
  Filter,
  Gamepad2,
  GripVertical,
  Hash,
  Info,
  Languages,
  Layers,
  Lightbulb,
  Link2,
  List,
  ListMusic,
  Lock,
  Megaphone,
  Mic,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Reply,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  SkipForward,
  Smile,
  Square,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Ticket,
  Trash2,
  TrendingUp,
  Unlock,
  Users,
  UserX,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { COMMAND_CATEGORY_ORDER, type CommandCategory } from '../../data/zenithCatalog';
import { zenithApi } from '../../lib/api';
import { copyToClipboard } from '../../lib/clipboard';
import type {
  AutoresponderRule,
  DiscordChannel,
  GuildConfig,
  GuildSummary,
  ModlogEntry,
  MusicPlayerState,
} from '../../types/zenith';
import { Modal, MultiChipSelect, SectionCard, ToggleSwitch } from '../UiPrimitives';

interface ModProps {
  guild: GuildSummary;
  config: GuildConfig;
  onUpdate: (updater: (prev: GuildConfig) => GuildConfig) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface CustomBotProps extends ModProps {
  onQuickSave?: (nextConfig: GuildConfig, moduleName: string, summary: string) => Promise<void>;
}

export const CustomBotModule: React.FC<CustomBotProps> = ({ guild, config, onUpdate, onQuickSave, onToast }) => {
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const bridgeUrl = `${window.location.origin}/api/bot-bridge/${guild.id}/config`;

  const avatarSrc = config.customBot.avatarUrl || '/assets/aistudio/zenith_logo_512.png';
  const bannerSrc = config.customBot.bannerUrl || '';
  const accentColor = config.customBot.accentColor || '#ff4d52';

  const handleTest = async () => {
    setTesting(true);
    try {
      await zenithApi.testWebhook(guild.id, config.customBot.webhookUrl);
      onToast('success', 'Webhook bridge responded successfully!');
    } catch (err) {
      onToast('error', (err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!onQuickSave) return;
    setSaving(true);
    try {
      await onQuickSave(
        config,
        'Custom Bot',
        `Modified bot profile (${config.customBot.name || 'Zenith'}, ${config.customBot.status}).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetProfile = () => {
    onUpdate((p) => ({
      ...p,
      customBot: {
        ...p.customBot,
        name: 'Zenith',
        avatarUrl: '/assets/aistudio/zenith_logo_512.png',
        bannerUrl: '',
        accentColor: '#ff4d52',
        status: 'online',
        activityType: 'Listening',
        activityText: '~help | High-Fidelity Music',
        bio: 'Next-generation Discord music, automod, and server administration assistant.',
      },
    }));
    onToast('info', 'Reset bot profile fields to Zenith defaults.');
  };

  const handleImageFile = (file: File | undefined, field: 'avatarUrl' | 'bannerUrl') => {
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      onToast('error', 'Image must be under 2.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdate((p) => ({
          ...p,
          customBot: { ...p.customBot, [field]: reader.result as string },
        }));
        onToast('success', field === 'avatarUrl' ? 'Updated bot avatar preview!' : 'Updated bot banner preview!');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopy = async () => {
    try {
      await copyToClipboard(bridgeUrl);
      setCopied(true);
      onToast('info', 'Copied bot bridge endpoint URL.');
      setTimeout(() => setCopied(false), 1800);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Could not copy the bot bridge URL.');
    }
  };

  const statusColor =
    config.customBot.status === 'online'
      ? 'bg-emerald-500'
      : config.customBot.status === 'idle'
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const statusLabel =
    config.customBot.status === 'online'
      ? 'Online'
      : config.customBot.status === 'idle'
        ? 'Idle'
        : 'Do Not Disturb';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_0.75fr] gap-6 items-start">
        <SectionCard className="p-7 border-amber-400/25 bg-gradient-to-br from-[#16130d] via-[#111115] to-[#111115] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-amber-400/12 border border-amber-400/30 flex items-center justify-center text-[#facc15]">
                <Crown className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-[20px] font-extrabold text-white">Custom Bot Identity</h2>
                <p className="text-[13px] text-[#a09985] mt-0.5">
                  Customize bot avatar, banner, display name, bio, status, and activity for {guild.name}.
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center text-[10.5px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded bg-[#10261b] border border-[#1e4a34] text-[#4ade80]">
              100% Free
            </span>
          </div>

          {/* Avatar & Banner Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#0b0b0f] border border-[#22222c] p-4 space-y-3">
              <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894]">
                Bot Avatar
              </label>
              <div className="flex items-center gap-3">
                <img
                  src={avatarSrc}
                  alt="Bot Avatar"
                  className="w-14 h-14 rounded-full object-cover border-2 border-white/15 bg-[#121218] shrink-0"
                />
                <div className="flex flex-col gap-1.5 flex-1">
                  <label className="h-8 px-3 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center cursor-pointer transition-colors">
                    Upload Avatar
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageFile(e.target.files?.[0], 'avatarUrl')}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        customBot: { ...p.customBot, avatarUrl: '/assets/aistudio/zenith_logo_512.png' },
                      }))
                    }
                    className="h-7 px-2.5 rounded-lg bg-[#191922] hover:bg-[#232330] text-[11px] font-semibold text-zinc-300 cursor-pointer"
                  >
                    Use Default Logo
                  </button>
                </div>
              </div>
              <input
                type="url"
                value={config.customBot.avatarUrl || ''}
                onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, avatarUrl: e.target.value } }))}
                placeholder="Or paste avatar image URL..."
                className="w-full h-9 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div className="rounded-xl bg-[#0b0b0f] border border-[#22222c] p-4 space-y-3">
              <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894]">
                Profile Banner
              </label>
              <div
                className="h-14 rounded-lg border border-white/10 overflow-hidden flex items-center justify-center relative"
                style={{
                  background: bannerSrc
                    ? `url(${bannerSrc}) center/cover`
                    : `linear-gradient(120deg, ${accentColor}33, #171721 60%, ${accentColor}22)`,
                }}
              >
                {!bannerSrc && <span className="text-[11px] font-semibold text-zinc-400">No banner image set</span>}
              </div>
              <div className="flex gap-2">
                <label className="flex-1 h-8 px-3 rounded-lg bg-[#1a1a24] hover:bg-[#242432] border border-[#2e2e3d] text-white text-xs font-bold inline-flex items-center justify-center cursor-pointer">
                  Upload Banner
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFile(e.target.files?.[0], 'bannerUrl')}
                  />
                </label>
                {bannerSrc && (
                  <button
                    type="button"
                    onClick={() => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, bannerUrl: '' } }))}
                    className="h-8 px-3 rounded-lg bg-[#2a1216] border border-[#6e242b] text-[#ff6b70] text-xs font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="url"
                value={config.customBot.bannerUrl || ''}
                onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, bannerUrl: e.target.value } }))}
                placeholder="Or paste banner image URL..."
                className="w-full h-9 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Bot Display Name
              </label>
              <input
                type="text"
                value={config.customBot.name}
                onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, name: e.target.value } }))}
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Profile Accent Color
              </label>
              <div className="flex items-center gap-3 h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b]">
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, accentColor: e.target.value } }))}
                  className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                />
                <span className="text-xs font-mono text-zinc-200 uppercase">{accentColor}</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Presence Status
              </label>
              <select
                value={config.customBot.status}
                onChange={(e) =>
                  onUpdate((p) => ({
                    ...p,
                    customBot: { ...p.customBot, status: e.target.value as GuildConfig['customBot']['status'] },
                  }))
                }
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-amber-400/60 focus:outline-none"
              >
                <option value="online">Online</option>
                <option value="idle">Idle</option>
                <option value="dnd">Do Not Disturb</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Activity Type
              </label>
              <select
                value={config.customBot.activityType}
                onChange={(e) =>
                  onUpdate((p) => ({
                    ...p,
                    customBot: {
                      ...p.customBot,
                      activityType: e.target.value as GuildConfig['customBot']['activityType'],
                    },
                  }))
                }
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-amber-400/60 focus:outline-none"
              >
                <option value="Playing">Playing</option>
                <option value="Listening">Listening</option>
                <option value="Watching">Watching</option>
                <option value="Competing">Competing</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Activity Text
            </label>
            <input
              type="text"
              value={config.customBot.activityText}
              onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, activityText: e.target.value } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Bot Bio / About Me
            </label>
            <textarea
              rows={3}
              value={config.customBot.bio}
              onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, bio: e.target.value } }))}
              className="w-full p-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-amber-400/60 focus:outline-none resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={saving || !onQuickSave}
              className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Profile...' : 'Save Bot Profile'}
            </button>
            <button
              type="button"
              onClick={handleResetProfile}
              className="h-10 px-4 rounded-xl bg-[#181822] hover:bg-[#232331] border border-[#2c2c3c] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Reset Default
            </button>
          </div>
        </SectionCard>

        {/* Live Discord Bot Profile Preview */}
        <SectionCard className="p-5 sticky top-20">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#888894] mb-3.5">
            Live Bot Profile Preview
          </p>
          <div className="rounded-2xl overflow-hidden bg-[#111214] border border-white/10 shadow-2xl">
            <div
              className="h-28 w-full relative"
              style={{
                background: bannerSrc
                  ? `url(${bannerSrc}) center/cover`
                  : `linear-gradient(135deg, ${accentColor} 0%, #181822 75%)`,
              }}
            />
            <div className="px-4 pb-5 relative">
              <div className="relative -mt-11 mb-3 inline-block">
                <img
                  src={avatarSrc}
                  alt={config.customBot.name}
                  className="w-20 h-20 rounded-full object-cover border-[5px] border-[#111214] bg-[#1e1f22]"
                />
                <span
                  className={`absolute bottom-1 right-1 w-5 h-5 rounded-full border-[4px] border-[#111214] ${statusColor}`}
                  title={statusLabel}
                />
              </div>

              <div className="rounded-xl bg-[#1e1f22] p-4 space-y-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[17px] font-extrabold text-white">{config.customBot.name || 'Zenith'}</h3>
                    <span className="px-1.5 py-0.5 rounded bg-[#5865f2] text-[9.5px] font-extrabold text-white">
                      ✓ APP
                    </span>
                  </div>
                  <p className="text-xs text-[#949ba4] mt-0.5">
                    {config.customBot.activityType} <strong className="text-zinc-200">{config.customBot.activityText}</strong>
                  </p>
                </div>

                <hr className="border-white/10" />

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#b5bac1] mb-1">About Me</p>
                  <p className="text-xs text-[#dbdee1] leading-relaxed whitespace-pre-wrap">
                    {config.customBot.bio || 'No bio set.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#949ba4]">Status:</span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span className={`w-2 h-2 rounded-full ${statusColor}`} />
                    {statusLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* Real HTTP Bridge for Zenith Bot */}
      <SectionCard className="p-7">
        <div className="flex items-center gap-2.5">
          <Link2 className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">External Bot Bridge (Zenith)</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Every saved configuration writes persistently to disk and optionally pushes updates to your Discord bot&apos;s HTTP listener. No bot tokens are ever stored in the browser.
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Config Pull Endpoint (GET)
            </label>
            <div className="flex gap-2.5">
              <input
                type="text"
                readOnly
                value={bridgeUrl}
                className="flex-1 h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-zinc-200 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="h-11 px-4 rounded-xl bg-[#1a1a22] hover:bg-[#24242f] border border-[#2b2b36] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy URL'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Bot Webhook Push URL (Optional)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                value={config.customBot.webhookUrl}
                onChange={(e) => onUpdate((p) => ({ ...p, customBot: { ...p.customBot, webhookUrl: e.target.value } }))}
                placeholder="https://your-bot-host/webhooks/zenith"
                className="flex-1 h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !config.customBot.webhookUrl}
                className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {testing ? 'Pinging...' : 'Test Webhook'}
              </button>
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

const CATEGORY_ICONS: Record<CommandCategory, React.FC<{ className?: string }>> = {
  Filter,
  Spotify: Disc3,
  Utility: Wrench,
  Economy: Coins,
  Fun: Gamepad2,
  Information: Info,
  Leveling: TrendingUp,
  Management: Settings,
  Moderation: Shield,
  Music: Music2,
  Playlists: ListMusic,
  Settings,
  Sources: Link2,
  Stats: BarChart2,
  Tickets: Ticket,
  Voice: Mic,
};

export const CommandsModule: React.FC<ModProps> = ({ guild, config, onUpdate, onToast }) => {
  const [subTab, setSubTab] = useState<'commands' | 'levels' | 'ignore'>('commands');
  const [search, setSearch] = useState('');
  const [disabledOnly, setDisabledOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ Sources: true });

  // Level Requirements tab state
  const [lvlSearch, setLvlSearch] = useState('');
  const [withReqOnly, setWithReqOnly] = useState(false);
  const [lvlExpanded, setLvlExpanded] = useState<Record<string, boolean>>({});
  const [globalBypassType, setGlobalBypassType] = useState<'role' | 'user' | 'channel'>('role');
  const [globalBypassTargets, setGlobalBypassTargets] = useState<string[]>([]);
  const [globalBypassUserInput, setGlobalBypassUserInput] = useState('');

  // Ignore Channel tab state (3 separate cards matching screenshots)
  const [selectedIgnoreChannels, setSelectedIgnoreChannels] = useState<string[]>([]);
  const [entityBypassType, setEntityBypassType] = useState<'role' | 'user'>('role');
  const [entityBypassTargets, setEntityBypassTargets] = useState<string[]>([]);
  const [entityBypassUserInput, setEntityBypassUserInput] = useState('');
  const [selectedBypassCommands, setSelectedBypassCommands] = useState<string[]>([]);

  const textChannels = guild.channels.filter((c) => c.type === 'text');

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COMMAND_CATEGORY_ORDER.map((category) => {
      const items = config.commands.filter((cmd) => {
        if (cmd.category !== category) return false;
        if (disabledOnly && cmd.enabled) return false;
        if (
          q &&
          !cmd.name.toLowerCase().includes(q) &&
          !(cmd.aliases || '').toLowerCase().includes(q) &&
          !cmd.description.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      return { category, items };
    }).filter((g) => g.items.length > 0);
  }, [config.commands, search, disabledOnly]);

  const lvlGrouped = useMemo(() => {
    const q = lvlSearch.trim().toLowerCase();
    return COMMAND_CATEGORY_ORDER.map((category) => {
      const items = config.commands.filter((cmd) => {
        if (cmd.category !== category) return false;
        if (withReqOnly && (cmd.minLevel ?? 0) <= 0) return false;
        if (
          q &&
          !cmd.name.toLowerCase().includes(q) &&
          !(cmd.aliases || '').toLowerCase().includes(q) &&
          !cmd.description.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      return { category, items };
    }).filter((g) => g.items.length > 0);
  }, [config.commands, lvlSearch, withReqOnly]);

  const toggleCategory = (cat: string) => {
    setExpanded((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const toggleLvlCategory = (cat: string) => {
    setLvlExpanded((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const globalBypasses = config.globalLevelBypasses || [];
  const entityBypasses = config.commandEntityBypasses || [];
  const commandBypasses = config.commandBypassCommands || [];

  const handleAddGlobalBypass = () => {
    if (globalBypassType === 'user') {
      const ids = globalBypassUserInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        onToast('error', 'Enter at least one Discord user ID.');
        return;
      }
      onUpdate((p) => {
        const existing = new Set((p.globalLevelBypasses || []).map((b) => `${b.type}:${b.targetId}`));
        const additions = ids
          .filter((id) => !existing.has(`user:${id}`))
          .map((id) => ({ id: `glb-${Date.now()}-${id}`, type: 'user' as const, targetId: id }));
        return { ...p, globalLevelBypasses: [...(p.globalLevelBypasses || []), ...additions] };
      });
      setGlobalBypassUserInput('');
      return;
    }
    if (globalBypassTargets.length === 0) {
      onToast('error', `Select at least one ${globalBypassType} to bypass.`);
      return;
    }
    onUpdate((p) => {
      const existing = new Set((p.globalLevelBypasses || []).map((b) => `${b.type}:${b.targetId}`));
      const additions = globalBypassTargets
        .filter((id) => !existing.has(`${globalBypassType}:${id}`))
        .map((id) => ({
          id: `glb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: globalBypassType,
          targetId: id,
        }));
      return { ...p, globalLevelBypasses: [...(p.globalLevelBypasses || []), ...additions] };
    });
    setGlobalBypassTargets([]);
  };

  const handleAddIgnoredChannels = () => {
    if (selectedIgnoreChannels.length === 0) {
      onToast('error', 'Select at least one text channel to ignore.');
      return;
    }
    onUpdate((p) => {
      const existingIds = new Set(p.commandIgnoredChannels.map((r) => r.channelId));
      const additions = selectedIgnoreChannels
        .filter((id) => !existingIds.has(id))
        .map((id) => ({
          id: `ign-${Date.now()}-${id}`,
          channelId: id,
          bypassRoleIds: [],
          bypassUserIds: [],
        }));
      return { ...p, commandIgnoredChannels: [...p.commandIgnoredChannels, ...additions] };
    });
    setSelectedIgnoreChannels([]);
  };

  const handleAddEntityBypasses = () => {
    if (entityBypassType === 'user') {
      const ids = entityBypassUserInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        onToast('error', 'Enter at least one Discord user ID.');
        return;
      }
      onUpdate((p) => {
        const existing = new Set((p.commandEntityBypasses || []).map((b) => `${b.type}:${b.targetId}`));
        const additions = ids
          .filter((id) => !existing.has(`user:${id}`))
          .map((id) => ({ id: `ceb-${Date.now()}-${id}`, type: 'user' as const, targetId: id }));
        return { ...p, commandEntityBypasses: [...(p.commandEntityBypasses || []), ...additions] };
      });
      setEntityBypassUserInput('');
      return;
    }
    if (entityBypassTargets.length === 0) {
      onToast('error', 'Select at least one role to bypass.');
      return;
    }
    onUpdate((p) => {
      const existing = new Set((p.commandEntityBypasses || []).map((b) => `${b.type}:${b.targetId}`));
      const additions = entityBypassTargets
        .filter((id) => !existing.has(`role:${id}`))
        .map((id) => ({
          id: `ceb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'role' as const,
          targetId: id,
        }));
      return { ...p, commandEntityBypasses: [...(p.commandEntityBypasses || []), ...additions] };
    });
    setEntityBypassTargets([]);
  };

  const handleAddCommandBypasses = () => {
    if (selectedBypassCommands.length === 0) {
      onToast('error', 'Select at least one command to bypass.');
      return;
    }
    onUpdate((p) => {
      const merged = Array.from(new Set([...(p.commandBypassCommands || []), ...selectedBypassCommands]));
      return { ...p, commandBypassCommands: merged };
    });
    setSelectedBypassCommands([]);
  };

  const formatTargetLabel = (type: 'role' | 'user' | 'channel', targetId: string) => {
    if (type === 'role') return `@${guild.roles.find((r) => r.id === targetId)?.name || targetId}`;
    if (type === 'channel') return `#${guild.channels.find((c) => c.id === targetId)?.name || targetId}`;
    return `User: ${targetId}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[22px] font-extrabold text-white">Command Management</h2>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Manage command availability, level requirements, and ignored channels.
        </p>
      </div>

      {/* 3 Sub-Tabs matching screenshots */}
      <div className="flex flex-wrap items-center gap-2.5">
        {[
          { id: 'commands' as const, label: 'Commands', icon: Terminal },
          { id: 'levels' as const, label: 'Level Requirements', icon: Layers },
          { id: 'ignore' as const, label: 'Ignore Channel', icon: Ban },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#261215] border-[#ff4d52] text-[#ff5a5f]'
                  : 'bg-[#121216] border-[#22222b] text-[#a5a5b2] hover:text-white hover:bg-[#191920]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#ff4d52]' : 'text-[#848492]'}`} />
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'commands' && (
        <SectionCard className="p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <p className="text-[13px] text-[#8a8a95]">
              Enable or disable commands across all {COMMAND_CATEGORY_ORDER.length} categories ({config.commands.length} total).
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setDisabledOnly((v) => !v)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  disabledOnly
                    ? 'bg-[#261215] border-[#ff4d52]/60 text-[#ff6b70]'
                    : 'bg-[#0b0b0f] border-[#24242d] text-zinc-300 hover:text-white hover:border-[#373744]'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                Disabled Only
              </button>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#777782] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search commands..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#09090c] border border-[#22222b] text-xs text-white placeholder:text-[#6f6f7b] focus:border-[#ff4d52]/65 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {grouped.length === 0 ? (
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] py-10 text-center text-sm text-[#7f7f8c]">
                No commands match the current filter.
              </div>
            ) : (
              grouped.map(({ category, items }) => {
                const Icon = CATEGORY_ICONS[category] || Terminal;
                const isOpen = Boolean(expanded[category] || search.trim() || disabledOnly);
                return (
                  <div
                    key={category}
                    className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleCategory(category)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 text-[#ff4d52] shrink-0" />
                        <span className="text-[15px] font-bold text-white">{category}</span>
                        <span className="text-xs font-medium text-[#7e7e8c]">
                          {items.length} {items.length === 1 ? 'command' : 'commands'}
                        </span>
                      </div>
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[#8c8c99] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#8c8c99] shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="border-t border-[#181820] divide-y divide-[#15151d]">
                        {items.map((cmd) => (
                          <div
                            key={cmd.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.015] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="text-[14px] font-bold text-white">
                                  {cmd.name}
                                </span>
                                {cmd.aliases && (
                                  <span className="text-[12px] italic text-[#7d7d8a]">
                                    {cmd.aliases}
                                  </span>
                                )}
                              </div>
                              <p className="text-[12.5px] text-[#8a8a96] mt-0.5 leading-snug">
                                {cmd.description}
                              </p>
                            </div>
                            <ToggleSwitch
                              checked={cmd.enabled}
                              onChange={(v) =>
                                onUpdate((p) => ({
                                  ...p,
                                  commands: p.commands.map((item) =>
                                    item.id === cmd.id ? { ...item, enabled: v } : item
                                  ),
                                }))
                              }
                              label={`Toggle ${cmd.name}`}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </SectionCard>
      )}

      {subTab === 'levels' && (
        <div className="space-y-5">
          {/* Controls row matching image_e6ca30f2.png */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <p className="text-[13px] text-[#8a8a95]">
              Set minimum leveling requirements per command. Add bypasses for users, roles, or channels.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setWithReqOnly((v) => !v)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  withReqOnly
                    ? 'bg-[#261215] border-[#ff4d52]/65 text-[#ff6b70]'
                    : 'bg-[#121216] border-[#22222b] text-zinc-200 hover:bg-[#1a1a22]'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                With Requirement Only
              </button>
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-[#777782] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lvlSearch}
                  onChange={(e) => setLvlSearch(e.target.value)}
                  placeholder="Search commands..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#09090c] border border-[#22222b] text-xs text-white placeholder:text-[#6f6f7b] focus:border-[#ff4d52]/65 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Global Level Requirement Bypasses card */}
          <SectionCard className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14px] font-bold text-[#ff5a5f]">
                <Lock className="w-4 h-4 shrink-0" />
                Global Level Requirement Bypasses
              </div>
              <p className="text-[12px] text-[#7f7f8c]">
                These users, roles, or channels bypass all command level requirements.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[200px_1fr_auto] gap-3 items-start">
              <select
                value={globalBypassType}
                onChange={(e) => {
                  setGlobalBypassType(e.target.value as 'role' | 'user' | 'channel');
                  setGlobalBypassTargets([]);
                  setGlobalBypassUserInput('');
                }}
                className="h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="role">Role</option>
                <option value="user">User</option>
                <option value="channel">Channel</option>
              </select>

              {globalBypassType === 'user' ? (
                <input
                  type="text"
                  value={globalBypassUserInput}
                  onChange={(e) => setGlobalBypassUserInput(e.target.value)}
                  placeholder="Enter user IDs (comma-separated)..."
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm placeholder:text-zinc-500 focus:border-[#ff4d52]/65 focus:outline-none"
                />
              ) : (
                <MultiChipSelect
                  placeholder="Select targets..."
                  options={
                    globalBypassType === 'role'
                      ? guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))
                      : textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))
                  }
                  selected={globalBypassTargets}
                  onChange={setGlobalBypassTargets}
                />
              )}

              <button
                type="button"
                onClick={handleAddGlobalBypass}
                className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {globalBypasses.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {globalBypasses.map((bp) => (
                  <span
                    key={bp.id}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#191921] border border-[#2b2b36] text-xs font-medium text-zinc-100"
                  >
                    <span className="text-[10px] uppercase font-bold text-[#ff5a5f]">{bp.type}</span>
                    <span>{formatTargetLabel(bp.type, bp.targetId)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          globalLevelBypasses: (p.globalLevelBypasses || []).filter((x) => x.id !== bp.id),
                        }))
                      }
                      className="text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Remove bypass"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Collapsible Category Accordions matching image_e6ca30f2.png */}
          <div className="space-y-3">
            {lvlGrouped.length === 0 ? (
              <SectionCard className="py-10 text-center text-sm text-[#7f7f8c]">
                No commands match the current level requirement filter.
              </SectionCard>
            ) : (
              lvlGrouped.map(({ category, items }) => {
                const Icon = CATEGORY_ICONS[category] || Terminal;
                const isOpen = Boolean(lvlExpanded[category] || lvlSearch.trim() || withReqOnly);
                const configuredCount = items.filter((i) => (i.minLevel ?? 0) > 0).length;
                return (
                  <div
                    key={category}
                    className="rounded-2xl bg-[#111115] border border-[#1d1d24] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleLvlCategory(category)}
                      className="w-full px-6 py-4.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4.5 h-4.5 text-[#ff4d52] shrink-0" />
                        <span className="text-[15.5px] font-bold text-white">{category}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1a1a22] border border-[#262632] text-[11px] font-semibold text-[#8c8c99]">
                          {items.length} {items.length === 1 ? 'command' : 'commands'}
                        </span>
                        {configuredCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#261215] border border-[#ff4d52]/40 text-[10.5px] font-bold text-[#ff5a5f]">
                            {configuredCount} set
                          </span>
                        )}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[#8c8c99] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="border-t border-[#1c1c24] divide-y divide-[#17171f] bg-[#0b0b0f]">
                        {items.map((cmd) => (
                          <div
                            key={cmd.id}
                            className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.015]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="text-sm font-bold text-white">{cmd.name}</span>
                                {cmd.aliases && (
                                  <span className="text-[11.5px] italic text-[#7d7d8a]">{cmd.aliases}</span>
                                )}
                              </div>
                              <p className="text-xs text-[#858592] mt-0.5">{cmd.description}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#7f7f8c]">
                                Min Lvl
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={cmd.minLevel ?? 0}
                                onChange={(e) =>
                                  onUpdate((p) => ({
                                    ...p,
                                    commands: p.commands.map((item) =>
                                      item.id === cmd.id
                                        ? {
                                            ...item,
                                            minLevel: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                className="w-20 h-9 px-2.5 rounded-lg bg-[#070709] border border-[#24242e] text-white text-xs font-mono tabular-nums text-center focus:border-[#ff4d52]/65 focus:outline-none"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'ignore' && (
        <div className="space-y-5">
          <p className="text-[13px] text-[#8a8a95]">
            Channels where the bot will not respond to commands, with optional bypasses.
          </p>

          {/* Card 1: # Ignored Channels */}
          <SectionCard className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14.5px] font-bold text-[#ff5a5f]">
                <Hash className="w-4 h-4 shrink-0" />
                Ignored Channels
              </div>
              <p className="text-[12px] text-[#7f7f8c]">
                The bot will not respond to commands in these text channels.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-start">
              <MultiChipSelect
                placeholder="Select channels..."
                options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                selected={selectedIgnoreChannels}
                onChange={setSelectedIgnoreChannels}
              />
              <button
                type="button"
                onClick={handleAddIgnoredChannels}
                className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {config.commandIgnoredChannels.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {config.commandIgnoredChannels.map((rule) => {
                  const ch = guild.channels.find((c) => c.id === rule.channelId);
                  return (
                    <span
                      key={rule.id}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#191921] border border-[#2b2b36] text-xs font-medium text-white"
                    >
                      <Hash className="w-3 h-3 text-[#ff5a5f]" />
                      {ch?.name || rule.channelId}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((p) => ({
                            ...p,
                            commandIgnoredChannels: p.commandIgnoredChannels.filter((x) => x.id !== rule.id),
                          }))
                        }
                        className="text-zinc-400 hover:text-white cursor-pointer"
                        aria-label="Remove ignored channel"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </SectionCard>

          {/* Card 2: Entity Bypasses */}
          <SectionCard className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14.5px] font-bold text-[#ff5a5f]">
                <Lock className="w-4 h-4 shrink-0" />
                Entity Bypasses
              </div>
              <p className="text-[12px] text-[#7f7f8c]">
                Users or roles that can still use commands in ignored channels.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[200px_1fr_auto] gap-3 items-start">
              <select
                value={entityBypassType}
                onChange={(e) => {
                  setEntityBypassType(e.target.value as 'role' | 'user');
                  setEntityBypassTargets([]);
                  setEntityBypassUserInput('');
                }}
                className="h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="role">Role</option>
                <option value="user">User</option>
              </select>

              {entityBypassType === 'user' ? (
                <input
                  type="text"
                  value={entityBypassUserInput}
                  onChange={(e) => setEntityBypassUserInput(e.target.value)}
                  placeholder="Enter user IDs (comma-separated)..."
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm placeholder:text-zinc-500 focus:border-[#ff4d52]/65 focus:outline-none"
                />
              ) : (
                <MultiChipSelect
                  placeholder="Select roles..."
                  options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                  selected={entityBypassTargets}
                  onChange={setEntityBypassTargets}
                />
              )}

              <button
                type="button"
                onClick={handleAddEntityBypasses}
                className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {entityBypasses.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {entityBypasses.map((bp) => (
                  <span
                    key={bp.id}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#191921] border border-[#2b2b36] text-xs font-medium text-white"
                  >
                    <span className="text-[10px] uppercase font-bold text-[#ff5a5f]">{bp.type}</span>
                    <span>{formatTargetLabel(bp.type, bp.targetId)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          commandEntityBypasses: (p.commandEntityBypasses || []).filter((x) => x.id !== bp.id),
                        }))
                      }
                      className="text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Remove entity bypass"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Card 3: >_ Command Bypasses */}
          <SectionCard className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14.5px] font-bold text-[#ff5a5f]">
                <Terminal className="w-4 h-4 shrink-0" />
                Command Bypasses
              </div>
              <p className="text-[12px] text-[#7f7f8c]">
                Commands that still work in ignored channels.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-start">
              <MultiChipSelect
                placeholder="Select commands..."
                options={config.commands.map((c) => ({ id: c.name, label: `${c.name} (${c.category})` }))}
                selected={selectedBypassCommands}
                onChange={setSelectedBypassCommands}
              />
              <button
                type="button"
                onClick={handleAddCommandBypasses}
                className="h-11 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {commandBypasses.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {commandBypasses.map((cmdName) => (
                  <span
                    key={cmdName}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#191921] border border-[#2b2b36] text-xs font-mono font-semibold text-white"
                  >
                    .{cmdName}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          commandBypassCommands: (p.commandBypassCommands || []).filter((x) => x !== cmdName),
                        }))
                      }
                      className="text-zinc-400 hover:text-white cursor-pointer"
                      aria-label="Remove command bypass"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
};

const LEVEL_EMOJIS = ['🎉', '🔥', '⭐', '👑', '🚀', '✨', '🏆', '💎'];

export const LevelingModule: React.FC<ModProps> = ({ guild, config, onUpdate }) => {
  const [newTextLevel, setNewTextLevel] = useState('5');
  const [newTextRoleId, setNewTextRoleId] = useState('');
  const [newVoiceLevel, setNewVoiceLevel] = useState('5');
  const [newVoiceRoleId, setNewVoiceRoleId] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const msgType = config.leveling.messageType || 'simple';

  const addTextReward = () => {
    const lvl = Math.max(1, Number(newTextLevel) || 0);
    if (!lvl || !newTextRoleId) return;
    onUpdate((p) => ({
      ...p,
      leveling: {
        ...p.leveling,
        rewards: [...p.leveling.rewards, { id: `rew-${Date.now()}`, level: lvl, roleId: newTextRoleId }].sort(
          (a, b) => a.level - b.level
        ),
      },
    }));
    setNewTextRoleId('');
  };

  const addVoiceReward = () => {
    const lvl = Math.max(1, Number(newVoiceLevel) || 0);
    if (!lvl || !newVoiceRoleId) return;
    onUpdate((p) => ({
      ...p,
      leveling: {
        ...p.leveling,
        voiceRewards: [
          ...p.leveling.voiceRewards,
          { id: `vrew-${Date.now()}`, level: lvl, roleId: newVoiceRoleId },
        ].sort((a, b) => a.level - b.level),
      },
    }));
    setNewVoiceRoleId('');
  };

  return (
    <div className="space-y-6">
      {/* Leveling System toggle card with subtle coral-red active border */}
      <SectionCard
        className={`p-7 flex items-center justify-between gap-4 transition-colors ${
          config.leveling.enabled ? 'border-[#ff4d52]/40' : ''
        }`}
      >
        <div>
          <div className="flex items-center gap-2.5">
            <Zap className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Leveling System</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Enable or disable the entire XP leveling system for this server.
          </p>
        </div>
        <ToggleSwitch
          checked={config.leveling.enabled}
          onChange={(v) => onUpdate((p) => ({ ...p, leveling: { ...p.leveling, enabled: v } }))}
          label="Enable Leveling System"
        />
      </SectionCard>

      {/* Level-Up Notification Card */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <h2 className="text-[19px] font-extrabold text-white">Level-Up Notification</h2>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Customize where and how Zenith announces member level-ups.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Notification Channel
            </label>
            <select
              value={config.leveling.announceChannelId}
              onChange={(e) =>
                onUpdate((p) => ({ ...p, leveling: { ...p.leveling, announceChannelId: e.target.value } }))
              }
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="">Same Channel (Default)</option>
              {textChannels.map((c) => (
                <option key={c.id} value={c.id}># {c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Level-Up Message Type
            </label>
            <select
              value={msgType}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  leveling: { ...p.leveling, messageType: e.target.value as 'simple' | 'template' | 'both' },
                }))
              }
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="simple">Simple Text</option>
              <option value="template">Use Saved Template</option>
              <option value="both">Both Text &amp; Template</option>
            </select>
          </div>
        </div>

        {(msgType === 'simple' || msgType === 'both') && (
          <div className="relative">
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Level-Up Message Text
            </label>
            <div className="relative">
              <textarea
                rows={3}
                value={config.leveling.levelUpMessage}
                onChange={(e) =>
                  onUpdate((p) => ({ ...p, leveling: { ...p.leveling, levelUpMessage: e.target.value } }))
                }
                className="w-full p-4 pr-12 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none resize-y"
              />
              <button
                type="button"
                onClick={() => setEmojiOpen((v) => !v)}
                className="absolute right-3 top-3 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Insert emoji"
              >
                <Smile className="w-4 h-4" />
              </button>
              {emojiOpen && (
                <div className="absolute right-3 top-12 z-20 flex items-center gap-1 p-2 rounded-xl bg-[#15151c] border border-[#2a2a36] shadow-2xl">
                  {LEVEL_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        onUpdate((p) => ({
                          ...p,
                          leveling: { ...p.leveling, levelUpMessage: `${p.leveling.levelUpMessage} ${em}` },
                        }));
                        setEmojiOpen(false);
                      }}
                      className="w-7 h-7 rounded hover:bg-white/10 text-base cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-[#7c7c89] mt-2">
              Variables:{' '}
              <span className="font-mono text-zinc-300">
                {'{user}, {level}, {previous_level}, {username}, {server}, {membercount}'}
              </span>
            </p>
          </div>
        )}

        {(msgType === 'template' || msgType === 'both') && (
          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Saved Template
            </label>
            {config.savedTemplates.length === 0 ? (
              <div className="rounded-xl bg-[#09090c] border border-dashed border-[#2c2c38] px-4 py-3.5 text-xs text-[#8f8f9d]">
                No templates created yet. Create one in Message Builder!
              </div>
            ) : (
              <select
                value={config.leveling.savedTemplateId}
                onChange={(e) =>
                  onUpdate((p) => ({ ...p, leveling: { ...p.leveling, savedTemplateId: e.target.value } }))
                }
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="">Select a saved template...</option>
                {config.savedTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </SectionCard>

      {/* No-XP Exclusions Card */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <h2 className="text-[19px] font-extrabold text-white">No-XP Exclusions</h2>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Members with these roles or chatting in these channels will not earn XP.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              <Crown className="w-3.5 h-3.5 text-[#facc15]" />
              No-XP Roles
            </label>
            <MultiChipSelect
              placeholder="Select lvl noxp roles..."
              options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
              selected={config.leveling.noXpRoles}
              onChange={(next) =>
                onUpdate((p) => ({ ...p, leveling: { ...p.leveling, noXpRoles: next } }))
              }
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              No-XP Channels
            </label>
            <MultiChipSelect
              placeholder="Select lvl noxp channels..."
              options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
              selected={config.leveling.noXpChannels}
              onChange={(next) =>
                onUpdate((p) => ({ ...p, leveling: { ...p.leveling, noXpChannels: next } }))
              }
            />
          </div>
        </div>
      </SectionCard>

      {/* Text Level Rewards Card */}
      <SectionCard className="p-7 space-y-4">
        <div>
          <h2 className="text-[19px] font-extrabold text-white">Text Level Rewards</h2>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Automatically grant roles when members reach text chat levels.
          </p>
        </div>

        <div className="space-y-2.5">
          {config.leveling.rewards.map((rew) => {
            const role = guild.roles.find((r) => r.id === rew.roleId);
            return (
              <div
                key={rew.id}
                className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-5 py-3 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 text-sm">
                  <span className="font-bold text-[#ff4d52] tabular-nums">Level {rew.level}</span>
                  <span className="text-[#6e6e7a]">→</span>
                  <span className="font-semibold text-white">{role?.name || rew.roleId}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((p) => ({
                      ...p,
                      leveling: { ...p.leveling, rewards: p.leveling.rewards.filter((r) => r.id !== rew.id) },
                    }))
                  }
                  className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer p-1"
                  aria-label="Remove text level reward"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="number"
            min={1}
            max={200}
            value={newTextLevel}
            onChange={(e) => setNewTextLevel(e.target.value)}
            placeholder="Level"
            className="w-24 h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
          />
          <select
            value={newTextRoleId}
            onChange={(e) => setNewTextRoleId(e.target.value)}
            className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
          >
            <option value="">Select role...</option>
            {guild.roles.map((r) => (
              <option key={r.id} value={r.id}>@{r.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={addTextReward}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </SectionCard>

      {/* Voice Level Rewards Card */}
      <SectionCard className="p-7 space-y-4">
        <div>
          <h2 className="text-[19px] font-extrabold text-white">Voice Level Rewards</h2>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Automatically grant roles when members reach voice channel levels.
          </p>
        </div>

        <div className="space-y-2.5">
          {config.leveling.voiceRewards.map((rew) => {
            const role = guild.roles.find((r) => r.id === rew.roleId);
            return (
              <div
                key={rew.id}
                className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-5 py-3 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 text-sm">
                  <span className="font-bold text-[#ff4d52] tabular-nums">Level {rew.level}</span>
                  <span className="text-[#6e6e7a]">→</span>
                  <span className="font-semibold text-white">{role?.name || rew.roleId}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((p) => ({
                      ...p,
                      leveling: {
                        ...p.leveling,
                        voiceRewards: p.leveling.voiceRewards.filter((r) => r.id !== rew.id),
                      },
                    }))
                  }
                  className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer p-1"
                  aria-label="Remove voice level reward"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="number"
            min={1}
            max={200}
            value={newVoiceLevel}
            onChange={(e) => setNewVoiceLevel(e.target.value)}
            placeholder="Level"
            className="w-24 h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
          />
          <select
            value={newVoiceRoleId}
            onChange={(e) => setNewVoiceRoleId(e.target.value)}
            className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
          >
            <option value="">Select role...</option>
            {guild.roles.map((r) => (
              <option key={r.id} value={r.id}>@{r.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={addVoiceReward}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </SectionCard>
    </div>
  );
};

export const ChannelsModule: React.FC<{
  guild: GuildSummary;
  onChannelsChange: (channels: DiscordChannel[]) => void;
  onToast: ModProps['onToast'];
}> = ({ guild, onChannelsChange, onToast }) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<DiscordChannel['type']>('text');
  const [newCategory, setNewCategory] = useState('');
  const [newSlowmode, setNewSlowmode] = useState('0');
  const [newTopic, setNewTopic] = useState('');

  const [renameTarget, setRenameTarget] = useState<DiscordChannel | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [settingsTarget, setSettingsTarget] = useState<DiscordChannel | null>(null);
  const [editSlowmode, setEditSlowmode] = useState('0');
  const [editTopic, setEditTopic] = useState('');
  const [editNsfw, setEditNsfw] = useState(false);
  const [editCategory, setEditCategory] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DiscordChannel | null>(null);
  const [busy, setBusy] = useState(false);

  const channelCategories = useMemo(
    () =>
      guild.channels
        .filter((channel) => channel.type === 'category')
        .map((channel) => channel.name)
        .sort((a, b) => a.localeCompare(b)),
    [guild.channels]
  );

  const groupedCategories = useMemo(() => {
    const order = ['UNCATEGORIZED', 'TEXT CHANNELS', 'VOICE CHANNELS', 'ZENITH LOGS'];
    const map = new Map<string, DiscordChannel[]>();
    for (const ch of guild.channels.filter((channel) => channel.type !== 'category')) {
      const cat = (ch.category || 'UNCATEGORIZED').toUpperCase();
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(ch);
    }
    const keys = Array.from(map.keys()).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return keys.map((category) => ({ category, items: map.get(category)! }));
  }, [guild.channels]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onToast('error', 'Please enter a channel name.');
      return;
    }
    setBusy(true);
    try {
      const res = await zenithApi.createChannel(guild.id, {
        name: newName.trim(),
        type: newType,
        category: newCategory.trim() || 'TEXT CHANNELS',
        slowmode: Number(newSlowmode) || 0,
        topic: newTopic.trim(),
      });
      onChannelsChange(res.channels);
      setNewName('');
      setNewTopic('');
      setNewSlowmode('0');
      setNewCategory('');
      setCreateOpen(false);
      onToast('success', `Created ${res.channel.type === 'voice' ? '' : '#'}${res.channel.name}.`);
    } catch (err) {
      onToast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePatch = async (
    channelId: string,
    patch: Partial<DiscordChannel>,
    msg: string
  ): Promise<boolean> => {
    try {
      const res = await zenithApi.updateChannel(guild.id, channelId, patch);
      onChannelsChange(res.channels);
      onToast('success', msg);
      return true;
    } catch (err) {
      onToast('error', (err as Error).message);
      return false;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await zenithApi.deleteChannel(guild.id, deleteTarget.id);
      onChannelsChange(res.channels);
      onToast('success', `Deleted ${deleteTarget.type === 'voice' ? '' : '#'}${deleteTarget.name}.`);
      setDeleteTarget(null);
    } catch (err) {
      onToast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header matching image_e89d138e.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <List className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[22px] font-extrabold text-white">Channel Management</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-0.5">
            Manage permissions, rename, or delete channels.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141418] hover:bg-[#1e1e26] border border-[#2a2a35] text-white text-[13px] font-semibold transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Create
        </button>
      </div>

      {/* Red-tinted reorder notice matching image_e89d138e.png */}
      <div className="rounded-xl bg-[#220e10] border border-[#4a1c20] px-4 py-3 flex items-center gap-2.5 text-[13px] font-medium text-[#ff6b70]">
        <AlertTriangle className="w-4 h-4 text-[#ff4d52] shrink-0" />
        <span>
          Notice: Channel &amp; category reorder dragging feature has been temporarily disabled due to some internal issues.
        </span>
      </div>

      {/* Category Accordions */}
      <div className="space-y-4">
        {groupedCategories.map(({ category, items }) => {
          const isCollapsed = Boolean(collapsed[category]);
          const isUncategorized = category === 'UNCATEGORIZED';
          return (
            <div
              key={category}
              className="rounded-2xl bg-[#111115] border border-[#1d1d24] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setCollapsed((p) => ({ ...p, [category]: !p[category] }))}
                className="w-full px-4 py-3 flex items-center gap-2 text-left bg-[#14141a] hover:bg-[#181820] border-b border-[#1d1d24] transition-colors cursor-pointer"
              >
                {!isUncategorized && (
                  <GripVertical className="w-3.5 h-3.5 text-[#5a5a66] shrink-0" />
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#8a8a97] shrink-0 transition-transform ${
                    isCollapsed ? '-rotate-90' : ''
                  }`}
                />
                <span className="text-[11px] font-bold tracking-[0.09em] uppercase text-[#a3a3b0]">
                  {category}
                </span>
              </button>

              {!isCollapsed && (
                <div className="divide-y divide-[#17171f]">
                  {items.map((ch) => (
                    <div
                      key={ch.id}
                      className="group px-4 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <GripVertical className="w-3.5 h-3.5 text-[#5a5a66] shrink-0" />
                        {ch.type === 'voice' ? (
                          <Volume2 className="w-4 h-4 text-[#7d7d8c] shrink-0" />
                        ) : (
                          <Hash className="w-4 h-4 text-[#7d7d8c] shrink-0" />
                        )}
                        <span
                          className={`text-[14px] font-bold truncate ${
                            ch.hidden ? 'text-zinc-500 line-through' : 'text-white'
                          }`}
                        >
                          {ch.name}
                        </span>
                        {ch.hidden && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                            Hidden
                          </span>
                        )}
                      </div>

                      {/* Exact hover action icons order: Pencil, Settings, Lock/Unlock, EyeOff/Eye, Trash2 */}
                      <div className="flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(ch);
                            setRenameValue(ch.name);
                          }}
                          className="p-1.5 rounded-md text-[#9a9aa6] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                          title="Rename channel"
                          aria-label={`Rename ${ch.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSettingsTarget(ch);
                            setEditSlowmode(String(ch.slowmode || 0));
                            setEditTopic(ch.topic || '');
                            setEditNsfw(Boolean(ch.nsfw));
                            setEditCategory(ch.category === 'UNCATEGORIZED' ? '' : ch.category);
                          }}
                          className="p-1.5 rounded-md text-[#9a9aa6] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                          title="Channel settings"
                          aria-label={`Settings for ${ch.name}`}
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handlePatch(
                              ch.id,
                              { locked: !ch.locked },
                              `${ch.locked ? 'Unlocked' : 'Locked'} ${ch.type === 'voice' ? '' : '#'}${ch.name}.`
                            )
                          }
                          className={`p-1.5 rounded-md hover:bg-white/[0.08] cursor-pointer ${
                            ch.locked ? 'text-[#ff5a5f]' : 'text-[#9a9aa6] hover:text-white'
                          }`}
                          title={ch.locked ? 'Unlock channel' : 'Lock channel'}
                          aria-label={`${ch.locked ? 'Unlock' : 'Lock'} ${ch.name}`}
                        >
                          {ch.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handlePatch(
                              ch.id,
                              { hidden: !ch.hidden },
                              `${ch.hidden ? 'Unhid' : 'Hid'} ${ch.type === 'voice' ? '' : '#'}${ch.name}.`
                            )
                          }
                          className={`p-1.5 rounded-md hover:bg-white/[0.08] cursor-pointer ${
                            ch.hidden ? 'text-amber-300' : 'text-[#9a9aa6] hover:text-white'
                          }`}
                          title={ch.hidden ? 'Show channel' : 'Hide channel'}
                          aria-label={`${ch.hidden ? 'Show' : 'Hide'} ${ch.name}`}
                        >
                          {ch.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ch)}
                          className="p-1.5 rounded-md text-[#9a9aa6] hover:text-[#ff4d52] hover:bg-white/[0.08] cursor-pointer"
                          title="Delete channel"
                          aria-label={`Delete ${ch.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Create Channel Modal */}
      <Modal
        open={createOpen}
        title="Create Channel"
        subtitle={`Add a new channel to ${guild.name}.`}
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#888894] mb-1.5">
                Channel Type
              </label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as DiscordChannel['type'])}
                className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
              >
                <option value="text">Text Channel</option>
                <option value="voice">Voice Channel</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#888894] mb-1.5">
                Category
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm uppercase"
              >
                <option value="">Uncategorized</option>
                {channelCategories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#888894] mb-1.5">
              Channel Name
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={newType === 'voice' ? 'e.g. Squad VC' : 'e.g. bot-updates'}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          {newType === 'text' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#888894] mb-1.5">
                  Slowmode (Seconds)
                </label>
                <input
                  type="number"
                  min={0}
                  max={21600}
                  value={newSlowmode}
                  onChange={(e) => setNewSlowmode(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#888894] mb-1.5">
                  Topic (Optional)
                </label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="Channel description..."
                  className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Creating...' : 'Create Channel'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Modal */}
      <Modal
        open={Boolean(renameTarget)}
        title="Rename Channel"
        onClose={() => setRenameTarget(null)}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!renameTarget || !renameValue.trim()) return;
            await handlePatch(
              renameTarget.id,
              { name: renameValue.trim() },
              `Renamed channel to ${renameValue.trim()}.`
            );
            setRenameTarget(null);
          }}
          className="space-y-4"
        >
          <input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
          />
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setRenameTarget(null)} className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer">
              Save Name
            </button>
          </div>
        </form>
      </Modal>

      {/* Channel Settings Modal */}
      <Modal
        open={Boolean(settingsTarget)}
        title={`Channel Settings — ${settingsTarget?.name || ''}`}
        onClose={() => setSettingsTarget(null)}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!settingsTarget) return;
            const patch: Partial<DiscordChannel> = {
              category: editCategory.trim(),
            };
            if (settingsTarget.type === 'text') {
              patch.slowmode = Math.max(0, Number(editSlowmode) || 0);
              patch.topic = editTopic;
              patch.nsfw = editNsfw;
            }
            const saved = await handlePatch(
              settingsTarget.id,
              patch,
              `Updated settings for ${settingsTarget.name}.`
            );
            if (saved) setSettingsTarget(null);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[11px] font-bold uppercase text-[#888894] mb-1.5">Category</label>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm uppercase"
            >
              <option value="">Uncategorized</option>
              {channelCategories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>
          {settingsTarget?.type === 'text' && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#888894] mb-1.5">Slowmode (Seconds)</label>
                <input
                  type="number"
                  min={0}
                  max={21600}
                  value={editSlowmode}
                  onChange={(e) => setEditSlowmode(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-[#888894] mb-1.5">Topic</label>
                <textarea
                  rows={2}
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
                />
              </div>
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Age-Restricted (NSFW)</span>
                <ToggleSwitch checked={editNsfw} onChange={setEditNsfw} />
              </div>
            </>
          )}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setSettingsTarget(null)} className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer">
              Save Settings
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Channel"
        onClose={() => setDeleteTarget(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-300">
            Are you sure you want to delete <strong className="text-white">{deleteTarget?.type === 'voice' ? '' : '#'}{deleteTarget?.name}</strong>? This action removes it from the dashboard list.
          </p>
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmDelete}
              className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

function formatTrackTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type MusicModuleProps = Omit<ModProps, 'config'> & {
  config: GuildConfig | null;
  canManageSettings?: boolean;
};

export const MusicModule: React.FC<MusicModuleProps> = ({
  guild,
  config,
  canManageSettings = false,
  onUpdate,
  onToast,
}) => {
  const [player, setPlayer] = useState<MusicPlayerState | null>(null);
  const [playerError, setPlayerError] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [trackQuery, setTrackQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    let active = true;
    const refreshPlayer = async () => {
      try {
        const state = await zenithApi.getMusicState(guild.id);
        if (active) {
          setPlayer(state);
          setPlayerError('');
        }
      } catch (err) {
        if (active) setPlayerError((err as Error).message);
      }
    };
    void refreshPlayer();
    const timer = window.setInterval(() => void refreshPlayer(), 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [guild.id]);

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = trackQuery.trim();
    if (!q) {
      onToast('error', 'Please enter a track name or direct URL!');
      return;
    }
    setSubmitting(true);
    try {
      const res = await zenithApi.queueMusicTrack(guild.id, q);
      setPlayer(res.state);
      setPlayerError('');
      setTrackQuery('');
      setAddModalOpen(false);
      onToast('success', `Queued "${res.track.title}" (${res.track.source})`);
    } catch (err) {
      onToast('error', `Failed to add track: ${(err as Error).message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleControl = async (
    action: 'toggle-pause' | 'skip' | 'stop' | 'cycle-loop' | 'volume' | 'remove',
    extra?: { volume?: number; trackId?: string }
  ) => {
    try {
      const next = await zenithApi.controlMusic(guild.id, { action, ...extra });
      setPlayer(next);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  };

  if (!player) {
    return (
      <SectionCard className="px-6 py-16 text-center">
        <p className="text-sm font-semibold text-white">
          {playerError ? 'Live music player is unavailable.' : 'Loading live music player...'}
        </p>
        {playerError && (
          <p className="mt-2 text-xs text-[#ff8b8f]" role="alert">
            {playerError}
          </p>
        )}
      </SectionCard>
    );
  }

  const currentTrack = player.queue[0] || null;

  return (
    <div className="space-y-6">
      {/* Header matching image_9a0fe17f.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Music2 className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[22px] font-extrabold text-white">Music Controller</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-0.5">
            Live playback and queue controls. Join Zenith&apos;s voice channel to control music.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="self-start sm:self-center inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13px] font-bold shadow-[0_0_24px_rgba(255,77,82,0.28)] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Add to Queue
        </button>
      </div>

      {/* Main Player Card matching image_9a0fe17f.png */}
      {!currentTrack ? (
        <SectionCard className="px-6 py-24 flex flex-col items-center justify-center text-center">
          {/* 4 red waveform bars icon matching screenshot */}
          <div className="flex items-center gap-[5px] h-10 mb-5" aria-hidden="true">
            <span className="w-[3.5px] h-4 rounded-full bg-[#ff4d52]" />
            <span className="w-[3.5px] h-8 rounded-full bg-[#ff4d52]" />
            <span className="w-[3.5px] h-6 rounded-full bg-[#ff4d52]" />
            <span className="w-[3.5px] h-4 rounded-full bg-[#ff4d52]" />
          </div>
          <h3 className="text-[22px] font-extrabold text-white">Zenith Player is Idle</h3>
          <p className="text-[13.5px] text-[#8a8a95] max-w-md mt-2 leading-relaxed">
            The bot is currently inactive. Join a voice channel and add a track to start playing high-quality music stream!
          </p>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold shadow-[0_0_28px_rgba(255,77,82,0.3)] transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Add Song &amp; Start Stream
          </button>
        </SectionCard>
      ) : (
        <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-5">
          <SectionCard className="min-w-0 p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#241114] border border-[#ff4d52]/40 flex items-center justify-center shrink-0">
                  <Music2 className="w-5 h-5 text-[#ff4d52]" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#ff5a5f]">
                    {player.paused ? 'Paused' : 'Now Playing'} · {currentTrack.source}
                  </span>
                  <h3 className="text-lg font-extrabold text-white truncate">{currentTrack.title}</h3>
                  <p className="text-xs text-[#8a8a95] truncate">Requested by {currentTrack.requestedBy}</p>
                </div>
              </div>
              <span className="text-xs font-mono text-zinc-400 tabular-nums shrink-0">
                {formatTrackTime(currentTrack.durationSec)}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="h-1.5 rounded-full bg-[#1e1e26] overflow-hidden">
                <div className={`h-full bg-[#ff4d52] rounded-full transition-all ${player.paused ? 'w-1/3 opacity-60' : 'w-1/2'}`} />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[#7c7c89] tabular-nums">
                <span>0:00</span>
                <span>{formatTrackTime(currentTrack.durationSec)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleControl('toggle-pause')}
                  className="w-10 h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white flex items-center justify-center cursor-pointer"
                  aria-label={player.paused ? 'Resume' : 'Pause'}
                >
                  {player.paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleControl('skip')}
                  className="w-10 h-10 rounded-xl bg-[#191921] hover:bg-[#23232e] border border-[#2a2a36] text-white flex items-center justify-center cursor-pointer"
                  aria-label="Skip track"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleControl('stop')}
                  className="w-10 h-10 rounded-xl bg-[#191921] hover:bg-[#23232e] border border-[#2a2a36] text-zinc-300 flex items-center justify-center cursor-pointer"
                  aria-label="Stop playback"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleControl('cycle-loop')}
                  className={`h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    player.loopMode !== 'off'
                      ? 'bg-[#261215] border-[#ff4d52]/60 text-[#ff5a5f]'
                      : 'bg-[#191921] border-[#2a2a36] text-zinc-300'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  {player.loopMode === 'off' ? 'Loop Off' : player.loopMode === 'track' ? 'Loop Track' : 'Loop Queue'}
                </button>
              </div>

              <div className="flex items-center gap-2.5 min-w-[160px]">
                <Volume2 className="w-4 h-4 text-[#ff4d52] shrink-0" />
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={player.volume}
                  onChange={(e) => {
                    const vol = Number(e.target.value);
                    setPlayer((p) => (p ? { ...p, volume: vol } : p));
                  }}
                  onMouseUp={(e) => handleControl('volume', { volume: Number((e.target as HTMLInputElement).value) })}
                  onTouchEnd={(e) => handleControl('volume', { volume: Number((e.target as HTMLInputElement).value) })}
                  className="w-full accent-[#ff4d52] cursor-pointer"
                />
                <span className="text-xs font-mono text-zinc-300 w-9 text-right tabular-nums">{player.volume}%</span>
              </div>
            </div>
          </SectionCard>

          <SectionCard className="min-w-0 overflow-hidden p-6 space-y-3">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h3 className="min-w-0 text-[15px] font-bold text-white flex items-center gap-2 truncate">
                <ListMusic className="w-4 h-4 text-[#ff4d52]" />
                Up Next
              </h3>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-[#1a1a22] border border-[#282834] text-[11px] font-semibold text-zinc-300 tabular-nums">
                {player.queue.length} queued
              </span>
            </div>
            <div className="min-w-0 space-y-2 max-h-56 overflow-y-auto">
              {player.queue.map((trk, idx) => (
                <div
                  key={trk.id}
                  className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {idx === 0 ? '▶ ' : `${idx + 1}. `}{trk.title}
                    </p>
                    <p className="truncate text-[11px] text-[#7c7c89]">{trk.source} · {formatTrackTime(trk.durationSec)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleControl('remove', { trackId: trk.id })}
                    className="p-1 text-zinc-500 hover:text-[#ff4d52] cursor-pointer"
                    aria-label={`Remove ${trk.title}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}

      {/* Collapsible Music Engine Settings so nothing is lost while keeping screenshot clean */}
      {canManageSettings && config && <SectionCard className="overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-2.5">
            <Settings className="w-4 h-4 text-[#ff4d52]" />
            <span className="text-sm font-bold text-white">Audio Engine &amp; 24/7 Settings</span>
          </div>
          <ChevronDown className={`w-4 h-4 text-[#8c8c99] transition-transform ${showSettings ? 'rotate-180' : ''}`} />
        </button>

        {showSettings && (
          <div className="px-6 pb-6 pt-2 border-t border-[#1c1c24] space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  Default Volume ({config.music.defaultVolume}%)
                </label>
                <input
                  type="range"
                  min={10}
                  max={150}
                  value={config.music.defaultVolume}
                  onChange={(e) => onUpdate((p) => ({ ...p, music: { ...p.music, defaultVolume: Number(e.target.value) } }))}
                  className="w-full accent-[#ff4d52] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  Vote Skip Threshold ({config.music.voteSkipPercent}%)
                </label>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={config.music.voteSkipPercent}
                  onChange={(e) => onUpdate((p) => ({ ...p, music: { ...p.music, voteSkipPercent: Number(e.target.value) } }))}
                  className="w-full accent-[#ff4d52] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  Max Queue Size
                </label>
                <input
                  type="number"
                  min={10}
                  max={1000}
                  value={config.music.maxQueueSize}
                  onChange={(e) => onUpdate((p) => ({ ...p, music: { ...p.music, maxQueueSize: Number(e.target.value) || 250 } }))}
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  DJ Role
                </label>
                <select
                  value={config.music.djRoleId}
                  onChange={(e) => onUpdate((p) => ({ ...p, music: { ...p.music, djRoleId: e.target.value } }))}
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
                >
                  <option value="">Everyone</option>
                  {guild.roles.map((r) => (
                    <option key={r.id} value={r.id}>@{r.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { key: 'twentyFourSeven' as const, label: '24/7 Voice Mode', desc: 'Keep Zenith connected inside voice.' },
                { key: 'autoPlay' as const, label: 'Autoplay Queue', desc: 'Queue similar songs when empty.' },
                { key: 'bassBoostDefault' as const, label: 'Bass Boost Filter', desc: 'Apply warm low-end boost by default.' },
              ].map((item) => (
                <div key={item.key} className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-white">{item.label}</p>
                    <p className="text-xs text-[#80808e] mt-0.5">{item.desc}</p>
                  </div>
                  <ToggleSwitch
                    checked={config.music[item.key]}
                    onChange={(v) => onUpdate((p) => ({ ...p, music: { ...p.music, [item.key]: v } }))}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>}

      {/* Add Track or URL Modal matching image_358e27ba.png */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-[440px] bg-[#121216] border border-[#24242d] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Play className="w-4 h-4 text-[#ff4d52] fill-[#ff4d52]" />
                <h3 className="text-[16px] font-bold text-white">Add Track or URL</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1d1d24] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddTrack} className="px-6 pb-6 pt-2 space-y-4">
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                  Track Name or Direct URL
                </label>
                <input
                  type="text"
                  autoFocus
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  placeholder="e.g. Astronomia, Spotify track URL, etc."
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#4a2024] focus:border-[#ff4d52] text-sm text-white placeholder:text-[#6f6f7b] focus:outline-none transition-colors"
                />
                <p className="text-[11.5px] text-[#7c7c89] mt-2 leading-relaxed">
                  Supports YouTube, Spotify, SoundCloud, Deezer, Apple Music, and direct audio streams.
                </p>
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-6 py-2.5 rounded-xl bg-[#191920] hover:bg-[#22222c] border border-[#272732] text-sm font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-sm font-bold text-white shadow-[0_0_24px_rgba(255,77,82,0.3)] cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Adding...' : 'Play Track'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const AR_EMOJIS = ['👋', '🔥', '🎉', '⭐', '❤️', '😂', '🚀', '✨'];

const EMPTY_AR_FORM: Omit<AutoresponderRule, 'id' | 'enabled'> = {
  trigger: '',
  replyType: 'simple',
  matchType: 'exact',
  triggerPosition: 'anywhere',
  response: '',
  savedTemplateId: '',
  responseDelaySec: 0,
  caseSensitive: false,
  directReplyPing: false,
  replyToRepliedMessage: false,
  filterMode: 'disabled',
  filterChannels: [],
  filterRoles: [],
  autoDeleteEnabled: false,
  autoDeleteSeconds: 5,
  autoDeleteWhat: 'bot',
  cooldownEnabled: false,
  cooldownSeconds: 5,
  cooldownMode: 'user',
  cooldownBypassRoles: [],
  cooldownBypassChannels: [],
  cooldownBypassUsers: [],
  isEmbed: false,
  reply: false,
};

export const AutoresponderModule: React.FC<ModProps> = ({ guild, config, onUpdate, onToast }) => {
  const [form, setForm] = useState(EMPTY_AR_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bypassUsersInput, setBypassUsersInput] = useState('');
  const [triggerEmojiOpen, setTriggerEmojiOpen] = useState(false);
  const [replyEmojiOpen, setReplyEmojiOpen] = useState(false);

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const activeCount = config.autoresponders.filter((r) => r.enabled).length;

  const resetForm = () => {
    setForm(EMPTY_AR_FORM);
    setEditingId(null);
    setBypassUsersInput('');
  };

  const handleEdit = (rule: AutoresponderRule) => {
    setEditingId(rule.id);
    setForm({
      trigger: rule.trigger,
      replyType: rule.replyType || (rule.isEmbed ? 'embed' : 'simple'),
      matchType: rule.matchType,
      triggerPosition: rule.triggerPosition || 'anywhere',
      response: rule.response,
      savedTemplateId: rule.savedTemplateId || '',
      responseDelaySec: rule.responseDelaySec ?? 0,
      caseSensitive: Boolean(rule.caseSensitive),
      directReplyPing: Boolean(rule.directReplyPing),
      replyToRepliedMessage: Boolean(rule.replyToRepliedMessage),
      filterMode: rule.filterMode || 'disabled',
      filterChannels: rule.filterChannels || [],
      filterRoles: rule.filterRoles || [],
      autoDeleteEnabled: Boolean(rule.autoDeleteEnabled),
      autoDeleteSeconds: rule.autoDeleteSeconds ?? 5,
      autoDeleteWhat: rule.autoDeleteWhat || 'bot',
      cooldownEnabled: Boolean(rule.cooldownEnabled),
      cooldownSeconds: rule.cooldownSeconds ?? 5,
      cooldownMode: rule.cooldownMode || 'user',
      cooldownBypassRoles: rule.cooldownBypassRoles || [],
      cooldownBypassChannels: rule.cooldownBypassChannels || [],
      cooldownBypassUsers: rule.cooldownBypassUsers || [],
      isEmbed: rule.replyType === 'embed' || rule.replyType === 'both' || rule.isEmbed,
      reply: Boolean(rule.directReplyPing),
    });
    setBypassUsersInput((rule.cooldownBypassUsers || []).join(', '));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const needsResponseText = form.replyType !== 'embed';
    const needsSavedTemplate = form.replyType !== 'simple';
    const hasSavedTemplate = config.savedTemplates.some((template) => template.id === form.savedTemplateId);
    if (!form.trigger.trim() || (needsResponseText && !form.response.trim())) {
      onToast('error', 'Trigger text and required reply text are required!');
      return;
    }
    if (needsSavedTemplate && !hasSavedTemplate) {
      onToast('error', 'Select a saved Message Builder template for this reply type.');
      return;
    }
    const bypassUsers = bypassUsersInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: Omit<AutoresponderRule, 'id' | 'enabled'> = {
      ...form,
      trigger: form.trigger.trim(),
      response: form.response.trim(),
      savedTemplateId: needsSavedTemplate ? form.savedTemplateId : '',
      autoDeleteSeconds: Math.max(1, Math.min(86400, Number(form.autoDeleteSeconds) || 5)),
      cooldownSeconds: Math.max(1, Math.min(86400, Number(form.cooldownSeconds) || 5)),
      cooldownBypassUsers: bypassUsers,
      isEmbed: form.replyType === 'embed' || form.replyType === 'both',
      reply: form.directReplyPing,
    };

    if (editingId) {
      onUpdate((p) => ({
        ...p,
        autoresponders: p.autoresponders.map((r) => (r.id === editingId ? { ...r, ...payload } : r)),
      }));
      onToast('success', `Updated autoresponder "${payload.trigger}".`);
    } else {
      onUpdate((p) => ({
        ...p,
        autoresponders: [
          ...p.autoresponders,
          { id: `ar-${Date.now()}`, ...payload, enabled: true },
        ],
      }));
      onToast('success', `Created autoresponder "${payload.trigger}".`);
    }
    resetForm();
  };

  return (
    <div className="space-y-6">
      {/* Header matching image_59d3921b.png */}
      <div>
        <div className="flex items-center gap-2.5">
          <Reply className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[22px] font-extrabold text-white">Autoresponder Management</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-0.5">
          Automate chat interactions by setting up custom triggers and custom matching replies.
        </p>
      </div>

      {/* Exact 2-column layout matching image_59d3921b.png */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_1fr] gap-6 items-start">
        {/* Left: Create Autoresponder Rule Form */}
        <SectionCard className="p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <Pencil className="w-4 h-4 text-[#ff4d52]" />
            <h3 className="text-[16px] font-bold text-white">
              {editingId ? 'Edit Autoresponder Rule' : 'Create Autoresponder Rule'}
            </h3>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Trigger Text */}
            <div className="relative">
              <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                Trigger Text <span className="text-[#ff4d52]">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={form.trigger}
                  onChange={(e) => setForm((f) => ({ ...f, trigger: e.target.value }))}
                  placeholder="e.g. !hello"
                  className="w-full h-11 px-4 pr-11 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm placeholder:text-[#6f6f7b] focus:border-[#ff4d52]/65 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setTriggerEmojiOpen((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  aria-label="Insert emoji into trigger"
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>
              {triggerEmojiOpen && (
                <div className="absolute right-0 top-[76px] z-20 flex items-center gap-1 p-2 rounded-xl bg-[#15151c] border border-[#2a2a36] shadow-2xl">
                  {AR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setForm((f) => ({ ...f, trigger: `${f.trigger}${em}` }));
                        setTriggerEmojiOpen(false);
                      }}
                      className="w-7 h-7 rounded hover:bg-white/10 text-base cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reply Type */}
            <div>
              <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                Reply Type
              </label>
              <select
                value={form.replyType}
                onChange={(e) => setForm((f) => ({ ...f, replyType: e.target.value as AutoresponderRule['replyType'] }))}
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="simple">Simple Text</option>
                <option value="embed">Use Saved Template</option>
                <option value="both">Both Text &amp; Template</option>
              </select>
            </div>

            {form.replyType !== 'embed' && (
              <div className="relative">
                <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                  Reply Text <span className="text-[#ff4d52]">*</span>
                </label>
                <div className="relative">
                  <textarea
                    rows={3}
                    value={form.response}
                    onChange={(e) => setForm((f) => ({ ...f, response: e.target.value }))}
                    placeholder="e.g. Hello there, friend! (You can use {user}, {username}, {channel}, {channel_name}, {guild}, {membercount})"
                    className="w-full p-4 pr-11 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm placeholder:text-[#6f6f7b] focus:border-[#ff4d52]/65 focus:outline-none resize-y"
                  />
                  <button
                    type="button"
                    onClick={() => setReplyEmojiOpen((v) => !v)}
                    className="absolute right-3 top-3 text-zinc-400 hover:text-white cursor-pointer"
                    aria-label="Insert emoji into reply"
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                </div>
                {replyEmojiOpen && (
                  <div className="absolute right-0 top-[76px] z-20 flex items-center gap-1 p-2 rounded-xl bg-[#15151c] border border-[#2a2a36] shadow-2xl">
                    {AR_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setForm((f) => ({ ...f, response: `${f.response}${em}` }));
                          setReplyEmojiOpen(false);
                        }}
                        className="w-7 h-7 rounded hover:bg-white/10 text-base cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {form.replyType !== 'simple' && (
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                  Saved Template <span className="text-[#ff4d52]">*</span>
                </label>
                {config.savedTemplates.length === 0 ? (
                  <div className="rounded-xl bg-[#09090c] border border-dashed border-[#2c2c38] px-4 py-3.5 text-xs text-[#8f8f9d]">
                    No templates created yet. Create one in Message Builder.
                  </div>
                ) : (
                  <select
                    value={form.savedTemplateId}
                    onChange={(e) => setForm((f) => ({ ...f, savedTemplateId: e.target.value }))}
                    className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                  >
                    <option value="">Select a saved template...</option>
                    {config.savedTemplates.map((template) => (
                      <option key={template.id} value={template.id}>{template.name}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Match Type + Trigger Position */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                  Match Type
                </label>
                <select
                  value={form.matchType}
                  onChange={(e) => setForm((f) => ({ ...f, matchType: e.target.value as AutoresponderRule['matchType'] }))}
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                >
                  <option value="exact">Exact Match</option>
                  <option value="contains">Contains</option>
                  <option value="startsWith">Starts With</option>
                  <option value="endsWith">Ends With</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-2">
                  Trigger Position
                </label>
                <select
                  value={form.triggerPosition}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, triggerPosition: e.target.value as AutoresponderRule['triggerPosition'] }))
                  }
                  className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                >
                  <option value="anywhere">Anywhere in message</option>
                  <option value="start">Start of message</option>
                  <option value="end">End of message</option>
                </select>
              </div>
            </div>

            {/* Response Delay Slider */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-2">
                <label className="text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#8a8a97]">
                  Response Delay
                </label>
                <span className="text-[12px] font-bold text-[#ff4d52] tabular-nums">
                  {form.responseDelaySec === 0 ? 'Instant' : `${form.responseDelaySec}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={30}
                value={form.responseDelaySec}
                onChange={(e) => setForm((f) => ({ ...f, responseDelaySec: Number(e.target.value) }))}
                className="w-full accent-[#ff4d52] cursor-pointer"
              />
            </div>

            {/* 3 Toggle Cards matching image_2cd7bf92.png */}
            <div className="space-y-2.5 pt-1">
              <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[13px] font-bold text-white">Case Sensitive Match</span>
                <ToggleSwitch
                  checked={form.caseSensitive}
                  onChange={(v) => setForm((f) => ({ ...f, caseSensitive: v }))}
                />
              </div>
              <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[13px] font-bold text-white">Direct Reply (Ping)</span>
                <ToggleSwitch
                  checked={form.directReplyPing}
                  onChange={(v) => setForm((f) => ({ ...f, directReplyPing: v }))}
                />
              </div>
              <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-bold text-white">Reply to Replied Message</p>
                  <p className="text-[11px] text-[#7c7c89] mt-0.5">
                    If triggered in a reply, reply directly to the original author.
                  </p>
                </div>
                <ToggleSwitch
                  checked={form.replyToRepliedMessage}
                  onChange={(v) => setForm((f) => ({ ...f, replyToRepliedMessage: v }))}
                />
              </div>
            </div>

            {/* Whitelist / Blacklist Settings */}
            <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] p-4 space-y-3">
              <p className="text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#a3a3b0]">
                Whitelist / Blacklist Settings
              </p>
              <div>
                <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#7f7f8c] mb-1.5">
                  Filter Mode
                </label>
                <select
                  value={form.filterMode}
                  onChange={(e) => setForm((f) => ({ ...f, filterMode: e.target.value as AutoresponderRule['filterMode'] }))}
                  className="w-full h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                >
                  <option value="disabled">Disabled</option>
                  <option value="whitelist">Whitelist Only</option>
                  <option value="blacklist">Blacklist</option>
                </select>
              </div>
              {form.filterMode !== 'disabled' && (
                <div className="grid grid-cols-1 gap-3 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#7f7f8c] mb-1.5">
                      Channels
                    </label>
                    <MultiChipSelect
                      placeholder="Select channels..."
                      options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                      selected={form.filterChannels}
                      onChange={(next) => setForm((f) => ({ ...f, filterChannels: next }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#7f7f8c] mb-1.5">
                      Roles
                    </label>
                    <MultiChipSelect
                      placeholder="Select roles..."
                      options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                      selected={form.filterRoles}
                      onChange={(next) => setForm((f) => ({ ...f, filterRoles: next }))}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Enable Auto-Delete matching image_54189e1c.png */}
            <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] p-4 space-y-3.5">
              <div
                className={`rounded-xl px-4 py-3 flex items-center justify-between gap-3 border transition-colors ${
                  form.autoDeleteEnabled
                    ? 'bg-[#1a0d0f] border-[#522026]'
                    : 'bg-[#0c0c10] border-transparent px-1 py-1'
                }`}
              >
                <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#c4c4d0]">
                  Enable Auto-Delete
                </span>
                <ToggleSwitch
                  checked={form.autoDeleteEnabled}
                  onChange={(v) => setForm((f) => ({ ...f, autoDeleteEnabled: v }))}
                />
              </div>

              {form.autoDeleteEnabled && (
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                      Delete After Time (Seconds)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min={1}
                        max={86400}
                        value={form.autoDeleteSeconds}
                        onChange={(e) => setForm((f) => ({ ...f, autoDeleteSeconds: Number(e.target.value) || 5 }))}
                        className="flex-1 h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
                      />
                      <span className="text-[11.5px] font-medium text-[#7c7c89] whitespace-nowrap">Max: 24h</span>
                    </div>
                    <p className="text-[11px] text-[#70707c] mt-1.5">Maximum 86400 seconds (24 hours)</p>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                      Delete What
                    </label>
                    <select
                      value={form.autoDeleteWhat}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, autoDeleteWhat: e.target.value as AutoresponderRule['autoDeleteWhat'] }))
                      }
                      className="w-full h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                    >
                      <option value="bot">Bot Response Only</option>
                      <option value="trigger">Trigger Message Only</option>
                      <option value="both">Both Messages</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Enable Use Delay (Cooldown) matching image_81772d83.png */}
            <div className="rounded-xl bg-[#0c0c10] border border-[#1d1d26] p-4 space-y-3.5">
              <div
                className={`rounded-xl px-4 py-3 flex items-center justify-between gap-3 border transition-colors ${
                  form.cooldownEnabled
                    ? 'bg-[#1a0d0f] border-[#522026]'
                    : 'bg-[#0c0c10] border-transparent px-1 py-1'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#c4c4d0]">
                    Enable Use Delay (Cooldown)
                  </p>
                  <p className="text-[11px] text-[#7c7c89] mt-0.5">
                    Set a delay before this autoresponder can be triggered again.
                  </p>
                </div>
                <ToggleSwitch
                  checked={form.cooldownEnabled}
                  onChange={(v) => setForm((f) => ({ ...f, cooldownEnabled: v }))}
                />
              </div>

              {form.cooldownEnabled && (
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                      Cooldown Time (Seconds)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={86400}
                      value={form.cooldownSeconds}
                      onChange={(e) => setForm((f) => ({ ...f, cooldownSeconds: Number(e.target.value) || 5 }))}
                      className="w-full h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                      Cooldown Mode
                    </label>
                    <select
                      value={form.cooldownMode}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, cooldownMode: e.target.value as AutoresponderRule['cooldownMode'] }))
                      }
                      className="w-full h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                    >
                      <option value="user">Single User</option>
                      <option value="channel">Channel</option>
                      <option value="global">Global</option>
                    </select>
                  </div>

                  <div className="pt-1 space-y-3">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.08em] uppercase text-[#ff4d52]">
                      <Shield className="w-3.5 h-3.5" />
                      Cooldown Bypass Settings
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                        Bypass Roles
                      </label>
                      <MultiChipSelect
                        placeholder="Select bypass roles..."
                        options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                        selected={form.cooldownBypassRoles}
                        onChange={(next) => setForm((f) => ({ ...f, cooldownBypassRoles: next }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                        Bypass Channels
                      </label>
                      <MultiChipSelect
                        placeholder="Select bypass channels..."
                        options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                        selected={form.cooldownBypassChannels}
                        onChange={(next) => setForm((f) => ({ ...f, cooldownBypassChannels: next }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a97] mb-1.5">
                        Bypass Users (IDs)
                      </label>
                      <input
                        type="text"
                        value={bypassUsersInput}
                        onChange={(e) => setBypassUsersInput(e.target.value)}
                        placeholder="e.g. ID1, ID2 (comma-separated)"
                        className="w-full h-11 px-4 rounded-xl bg-[#070709] border border-[#22222b] text-white text-sm placeholder:text-[#6f6f7b] focus:border-[#ff4d52]/65 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Submit Row matching image_2cd7bf92.png */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_0_24px_rgba(255,77,82,0.28)] cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                {editingId ? 'Update Rule' : 'Create Rule'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="h-11 px-5 rounded-xl bg-[#191920] hover:bg-[#23232e] border border-[#272732] text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Cancel Edit
              </button>
            </div>
          </form>
        </SectionCard>

        {/* Right: Active Rules Panel matching image_59d3921b.png */}
        <SectionCard className="p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <List className="w-4 h-4 text-[#ff4d52]" />
              <h3 className="text-[16px] font-bold text-white">Active Rules</h3>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#1a1a22] border border-[#272732] text-[11.5px] font-semibold text-[#9a9aa8] tabular-nums">
              {activeCount} active
            </span>
          </div>

          {config.autoresponders.length === 0 ? (
            <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-6 py-16 flex flex-col items-center justify-center text-center">
              <Reply className="w-8 h-8 text-[#52525e] mb-3" />
              <p className="text-[15px] font-bold text-white">No Autoresponders</p>
              <p className="text-[12.5px] text-[#7c7c89] mt-1">
                Create a rule on the left to start automating your server chat!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {config.autoresponders.map((ar) => (
                <div
                  key={ar.id}
                  className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#ff5a5f] text-sm">{ar.trigger}</span>
                        <span className="px-2 py-0.5 rounded bg-[#191921] border border-[#262632] text-[10px] font-semibold uppercase text-zinc-300">
                          {ar.matchType}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#191921] border border-[#262632] text-[10px] font-semibold uppercase text-zinc-400">
                          {ar.replyType === 'embed'
                            ? 'Saved Template'
                            : ar.replyType === 'both'
                              ? 'Text + Template'
                              : 'Simple Text'}
                        </span>
                        {ar.autoDeleteEnabled && (
                          <span className="text-[10px] font-semibold text-amber-300">
                            Auto-del {ar.autoDeleteSeconds}s
                          </span>
                        )}
                        {ar.cooldownEnabled && (
                          <span className="text-[10px] font-semibold text-sky-300">
                            CD {ar.cooldownSeconds}s
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-300 mt-1.5 line-clamp-2">
                        {ar.response || config.savedTemplates.find((template) => template.id === ar.savedTemplateId)?.name || 'Saved template'}
                      </p>
                      {ar.savedTemplateId && ar.response && (
                        <p className="text-[11px] text-zinc-500 mt-1">
                          Template: {config.savedTemplates.find((template) => template.id === ar.savedTemplateId)?.name || 'Unavailable'}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <ToggleSwitch
                        checked={ar.enabled}
                        onChange={(v) =>
                          onUpdate((p) => ({
                            ...p,
                            autoresponders: p.autoresponders.map((x) => (x.id === ar.id ? { ...x, enabled: v } : x)),
                          }))
                        }
                      />
                      <button
                        type="button"
                        onClick={() => handleEdit(ar)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                        aria-label={`Edit ${ar.trigger}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdate((p) => ({
                            ...p,
                            autoresponders: p.autoresponders.filter((x) => x.id !== ar.id),
                          }));
                          if (editingId === ar.id) resetForm();
                        }}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-[#ff4d52] hover:bg-white/[0.06] cursor-pointer"
                        aria-label={`Delete ${ar.trigger}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export const SuggestionsModule: React.FC<
  ModProps & { onQuickSave?: (nextConfig: GuildConfig, moduleName: string, summary: string) => Promise<void> }
> = ({ guild, config, onUpdate, onToast, onQuickSave }) => {
  const [saving, setSaving] = useState(false);
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const channelIds = config.suggestions.channelIds || (config.suggestions.channelId ? [config.suggestions.channelId] : []);
  const blacklistedRoleIds = config.suggestions.blacklistedRoleIds || [];
  const adminRoleIds = config.suggestions.adminRoleIds || [];
  const allowImages = config.suggestions.allowImages ?? true;
  const allowLinks = config.suggestions.allowLinks ?? true;
  const adminUserIds = config.suggestions.adminUserIds || '';

  const handleSave = async () => {
    setSaving(true);
    try {
      if (onQuickSave) {
        await onQuickSave(config, 'Suggestions', 'Saved suggestion settings.');
      } else {
        onToast('success', 'Suggestion settings updated. Click Save Changes to persist.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Card 1: Suggestion Channels */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <Megaphone className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Suggestion Channels</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Select the channel(s) where members can send suggestions.
          </p>
        </div>

        <div>
          <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
            Channels
          </label>
          <MultiChipSelect
            placeholder="Select sg channels..."
            options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
            selected={channelIds}
            onChange={(next) =>
              onUpdate((p) => ({
                ...p,
                suggestions: { ...p.suggestions, channelIds: next, channelId: next[0] || '' },
              }))
            }
          />
        </div>
      </SectionCard>

      {/* Card 2: Blacklisted Roles */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <UserX className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Blacklisted Roles</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Members with any of these roles will be restricted from submitting suggestions.
          </p>
        </div>

        <div>
          <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
            Roles
          </label>
          <MultiChipSelect
            placeholder="Select sg blacklist roles..."
            options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
            selected={blacklistedRoleIds}
            onChange={(next) =>
              onUpdate((p) => ({
                ...p,
                suggestions: { ...p.suggestions, blacklistedRoleIds: next },
              }))
            }
          />
        </div>
      </SectionCard>

      {/* Card 3: Allowed Content */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Allowed Content</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Configure which attachment and link options are permitted inside suggestions.
          </p>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-white">Allow Images</p>
              <p className="text-xs text-[#858592] mt-0.5">
                Permit users to attach images to their suggestions.
              </p>
            </div>
            <ToggleSwitch
              checked={allowImages}
              onChange={(v) =>
                onUpdate((p) => ({ ...p, suggestions: { ...p.suggestions, allowImages: v } }))
              }
              label="Allow Images"
            />
          </div>

          <div className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-white">Allow Links</p>
              <p className="text-xs text-[#858592] mt-0.5">
                Permit users to include URLs in their suggestions.
              </p>
            </div>
            <ToggleSwitch
              checked={allowLinks}
              onChange={(v) =>
                onUpdate((p) => ({ ...p, suggestions: { ...p.suggestions, allowLinks: v } }))
              }
              label="Allow Links"
            />
          </div>
        </div>
      </SectionCard>

      {/* Card 4: Suggestion Administrators */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Suggestion Administrators</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Roles and specific users authorized to accept or reject suggestions in this server.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Admin Roles
            </label>
            <MultiChipSelect
              placeholder="Select sg admin roles..."
              options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
              selected={adminRoleIds}
              onChange={(next) =>
                onUpdate((p) => ({ ...p, suggestions: { ...p.suggestions, adminRoleIds: next } }))
              }
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Admin User IDs (Comma-Separated)
            </label>
            <input
              type="text"
              value={adminUserIds}
              onChange={(e) =>
                onUpdate((p) => ({ ...p, suggestions: { ...p.suggestions, adminUserIds: e.target.value } }))
              }
              placeholder="e.g. 1563219028483977288, 1473921028483977288"
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm font-mono placeholder:text-[#666672] focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Suggestion Settings'}
          </button>
        </div>
      </SectionCard>

      {/* Only show community queue when items exist so initial state matches screenshot */}
      {config.suggestions.items.length > 0 && (
        <SectionCard className="p-7 space-y-3">
          <h3 className="text-base font-bold text-white mb-2">Community Queue</h3>
          {config.suggestions.items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <p className="text-sm font-medium text-white">{item.content}</p>
                <div className="flex items-center gap-3 text-xs text-[#858593] mt-1.5">
                  <span>By {item.author}</span>
                  <span className="inline-flex items-center gap-1"><ThumbsUp className="w-3 h-3" /> {item.upvotes}</span>
                  <span className="inline-flex items-center gap-1"><ThumbsDown className="w-3 h-3" /> {item.downvotes}</span>
                  <span
                    className={`uppercase font-bold ${
                      item.status === 'approved'
                        ? 'text-emerald-400'
                        : item.status === 'denied'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((p) => ({
                      ...p,
                      suggestions: {
                        ...p.suggestions,
                        items: p.suggestions.items.map((s) => (s.id === item.id ? { ...s, status: 'approved' } : s)),
                      },
                    }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold cursor-pointer"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate((p) => ({
                      ...p,
                      suggestions: {
                        ...p.suggestions,
                        items: p.suggestions.items.map((s) => (s.id === item.id ? { ...s, status: 'denied' } : s)),
                      },
                    }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold cursor-pointer"
                >
                  Deny
                </button>
              </div>
            </div>
          ))}
        </SectionCard>
      )}
    </div>
  );
};

const TARGET_LANGUAGES = [
  'English',
  'Urdu',
  'Hindi',
  'Arabic',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Russian',
  'Japanese',
  'Korean',
  'Chinese (Simplified)',
  'Turkish',
  'Italian',
  'Indonesian',
  'Filipino',
  'Bengali',
  'Punjabi',
  'Polish',
  'Dutch',
];

export const TranslatorModule: React.FC<ModProps> = ({ guild, config, onUpdate, onToast }) => {
  const [channelId, setChannelId] = useState('');
  const [lang, setLang] = useState('');
  const textChannels = guild.channels.filter((c) => c.type === 'text');

  const handleAdd = () => {
    if (!channelId) {
      onToast('error', 'Please select a source channel.');
      return;
    }
    if (!lang) {
      onToast('error', 'Please select a target language.');
      return;
    }
    if (config.translator.mappings.some((m) => m.channelId === channelId)) {
      onToast('error', 'That channel already has an auto-translation rule.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      translator: {
        ...p.translator,
        enabled: true,
        mappings: [
          ...p.translator.mappings,
          { id: `tr-${Date.now()}`, channelId, targetLanguage: lang },
        ],
      },
    }));
    const chName = textChannels.find((c) => c.id === channelId)?.name || channelId;
    setChannelId('');
    setLang('');
    onToast(
      'info',
      `Added #${chName} → ${lang} to unsaved settings. Click Save to enable it in the bot.`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Card 1: Add Auto-Translation Channel — 100% FREE & UNLOCKED */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <Languages className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Add Auto-Translation Channel</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Messages in enabled channels are sent to Google Translate and posted back in the channel.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Source Channel
            </label>
            <select
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="">Select a text channel...</option>
              {textChannels.map((c) => (
                <option key={c.id} value={c.id}># {c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Target Language
            </label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="">Select target language...</option>
              {TARGET_LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={handleAdd}
            className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Auto-Translation Channel
          </button>
        </div>
      </SectionCard>

      {/* Card 2: Active Translation Channels */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <List className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Active Translation Channels</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Channels configured for automatic translation.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#1d1d26] bg-[#0b0b0f]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1d1d26] text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#7f7f8c]">
                <th className="px-5 py-3.5">Source Channel</th>
                <th className="px-5 py-3.5">Target Language</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {config.translator.mappings.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-10 text-center text-[13px] text-[#7d7d8a]">
                    No auto-translation channels configured.
                  </td>
                </tr>
              ) : (
                config.translator.mappings.map((m) => (
                  <tr key={m.id} className="border-b border-[#17171f] last:border-b-0 text-sm">
                    <td className="px-5 py-3.5 font-semibold text-white">
                      #{guild.channels.find((c) => c.id === m.channelId)?.name || m.channelId}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[#ff5a5f]">
                      {m.targetLanguage}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((p) => ({
                            ...p,
                            translator: {
                              ...p.translator,
                              mappings: p.translator.mappings.filter((x) => x.id !== m.id),
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191922] hover:bg-[#2a1316] border border-[#282834] hover:border-[#ff4d52]/50 text-xs font-semibold text-zinc-300 hover:text-[#ff5a5f] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};

export const ModlogsModule: React.FC<{
  guild: GuildSummary;
  modlogs: ModlogEntry[];
  onRefreshModlogs: () => void;
  onToast: ModProps['onToast'];
}> = ({ guild, modlogs, onRefreshModlogs, onToast }) => {
  const [searchId, setSearchId] = useState('');
  const [queriedId, setQueriedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [userTag, setUserTag] = useState('');
  const [userId, setUserId] = useState('');
  const [action, setAction] = useState<ModlogEntry['action']>('Warn');
  const [reason, setReason] = useState('');

  const handleFetch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchId.trim();
    if (!trimmed) {
      onToast('error', 'Please enter a Discord User ID to fetch logs.');
      return;
    }
    setQueriedId(trimmed);
    const count = modlogs.filter((m) => m.userId === trimmed || m.userTag.toLowerCase().includes(trimmed.toLowerCase())).length;
    onToast(count > 0 ? 'success' : 'info', count > 0 ? `Found ${count} moderation case(s) for ${trimmed}.` : `No moderation logs found for ${trimmed}.`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await zenithApi.createModlog(guild.id, { userTag, userId, action, reason });
      onToast('success', 'Moderation case saved.');
      setUserTag('');
      setUserId('');
      setReason('');
      setOpen(false);
      onRefreshModlogs();
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  };

  const visibleLogs = queriedId
    ? modlogs.filter((m) => m.userId === queriedId || m.userTag.toLowerCase().includes(queriedId.toLowerCase()))
    : [];

  return (
    <div className="space-y-6">
      {/* Primary Card matching image_60dae8da.png 100% */}
      <SectionCard className="p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <Search className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Search Moderation Logs</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Search and manage moderation history for any member in this server.
          </p>
        </div>

        <form onSubmit={handleFetch}>
          <label className="block text-[11px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
            Enter User ID
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="e.g. 1563219028483977288"
              className="flex-1 h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm font-mono placeholder:text-[#666672] focus:border-[#ff4d52]/65 focus:outline-none"
            />
            <button
              type="submit"
              className="h-11 px-6 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              Fetch Logs
            </button>
          </div>
        </form>
      </SectionCard>

      {/* Results table only appears after clicking Fetch Logs */}
      {queriedId !== null && (
        <SectionCard className="p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-extrabold text-white">
                Results for <span className="font-mono text-[#ff5a5f]">{queriedId}</span>
              </h3>
              <p className="text-xs text-[#8a8a95] mt-0.5">
                {visibleLogs.length} moderation case(s) found.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setUserId(queriedId);
                  setOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Case
              </button>
              <button
                type="button"
                onClick={() => {
                  setQueriedId(null);
                  setSearchId('');
                }}
                className="px-3.5 py-2 rounded-lg bg-[#191922] border border-[#2a2a36] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          {visibleLogs.length === 0 ? (
            <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-10 text-center text-sm text-[#848492]">
              No moderation cases logged for user ID <span className="font-mono text-zinc-300">{queriedId}</span>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1d1d25] text-[10.5px] font-bold uppercase tracking-wider text-[#80808e]">
                    <th className="py-3 pr-4">Case</th>
                    <th className="py-3 pr-4">Member</th>
                    <th className="py-3 pr-4">Action</th>
                    <th className="py-3 pr-4">Reason</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLogs.map((entry) => (
                    <tr key={entry.id} className="border-b border-[#16161d] text-sm">
                      <td className="py-3.5 pr-4 font-mono text-[#ff4d52] font-bold">#{entry.caseNumber}</td>
                      <td className="py-3.5 pr-4 text-white font-semibold">{entry.userTag}</td>
                      <td className="py-3.5 pr-4 text-zinc-200">{entry.action}</td>
                      <td className="py-3.5 pr-4 text-[#9595a3] max-w-xs truncate">{entry.reason}</td>
                      <td className="py-3.5 pr-4">
                        <span className={`text-xs font-bold ${entry.active ? 'text-amber-300' : 'text-zinc-500'}`}>
                          {entry.active ? 'Active' : 'Appealed'}
                        </span>
                      </td>
                      <td className="py-3.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await zenithApi.updateModlogStatus(guild.id, entry.id, !entry.active);
                            onRefreshModlogs();
                          }}
                          className="text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                        >
                          {entry.active ? 'Appeal' : 'Reopen'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await zenithApi.deleteModlog(guild.id, entry.id);
                            onRefreshModlogs();
                          }}
                          className="text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <Modal open={open} title="Create Moderation Case" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={userTag}
              onChange={(e) => setUserTag(e.target.value)}
              placeholder="Username (e.g. rogue_user)"
              className="h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
            />
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="Discord User ID"
              className="h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm font-mono"
            />
          </div>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as ModlogEntry['action'])}
            className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
          >
            <option value="Warn">Warn</option>
            <option value="Mute">Mute</option>
            <option value="Kick">Kick</option>
            <option value="Ban">Ban</option>
          </select>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for moderation action..."
            className="w-full p-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg bg-[#ff4d52] text-white text-sm font-bold cursor-pointer">
              Create Case
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
