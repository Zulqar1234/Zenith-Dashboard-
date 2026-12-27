import React, { useState } from 'react';
import {
  Ban,
  BarChart2,
  Bell,
  Bot,
  Check,
  Clock,
  Code2,
  Copy,
  DoorClosed,
  DoorOpen,
  FileText,
  Filter,
  FlaskConical,
  Folder,
  Gamepad2,
  Hand,
  History,
  Image as ImageIcon,
  Images,
  List,
  Mail,
  MailOpen,
  MessageSquare,
  Mic,
  Network,
  Palette,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Video,
  Volume2,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { zenithApi } from '../../lib/api';
import { copyToClipboard } from '../../lib/clipboard';
import type {
  GuildConfig,
  GuildSummary,
} from '../../types/zenith';
import { Modal, MultiChipSelect, SectionCard, ToggleSwitch } from '../UiPrimitives';

interface AdvProps {
  guild: GuildSummary;
  config: GuildConfig;
  onUpdate: (updater: (prev: GuildConfig) => GuildConfig) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AutoRoleModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const [humanPick, setHumanPick] = useState('');
  const [botPick, setBotPick] = useState('');
  const [vcPick, setVcPick] = useState('');
  const [vcEvent, setVcEvent] = useState<'join' | 'leave'>('join');
  const [vcAction, setVcAction] = useState<'add' | 'remove'>('add');
  const [blacklistPick, setBlacklistPick] = useState('');

  const humanRoleIds = config.autoRole.humanRoleIds || [];
  const botRoleIds = config.autoRole.botRoleIds || [];
  const vcRoles = config.autoRole.vcRoles || [];
  const blacklistIds = config.autoRole.reassignBlacklistRoleIds || [];

  const roleName = (id: string) => guild.roles.find((r) => r.id === id)?.name || id;
  const roleColor = (id: string) => guild.roles.find((r) => r.id === id)?.color || '#94a3b8';

  const addHumanRole = () => {
    if (!humanPick) return;
    if (humanRoleIds.includes(humanPick)) {
      onToast('error', 'That role is already in User Auto Roles.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      autoRole: { ...p.autoRole, enabled: true, humanRoleIds: [...(p.autoRole.humanRoleIds || []), humanPick] },
    }));
    setHumanPick('');
  };

  const addBotRole = () => {
    if (!botPick) return;
    if (botRoleIds.includes(botPick)) {
      onToast('error', 'That role is already in Bot Auto Roles.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      autoRole: { ...p.autoRole, enabled: true, botRoleIds: [...(p.autoRole.botRoleIds || []), botPick] },
    }));
    setBotPick('');
  };

  const addVcRole = () => {
    if (!vcPick) return;
    onUpdate((p) => ({
      ...p,
      autoRole: {
        ...p.autoRole,
        enabled: true,
        vcRoles: [
          ...(p.autoRole.vcRoles || []),
          { id: `vcrole-${Date.now()}`, roleId: vcPick, event: vcEvent, action: vcAction },
        ],
      },
    }));
    setVcPick('');
  };

  const addBlacklistRole = () => {
    if (!blacklistPick) return;
    if (blacklistIds.includes(blacklistPick)) {
      onToast('error', 'That role is already blacklisted.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      autoRole: {
        ...p.autoRole,
        reassignBlacklistRoleIds: [...(p.autoRole.reassignBlacklistRoleIds || []), blacklistPick],
      },
    }));
    setBlacklistPick('');
  };

  return (
    <div className="space-y-6">
      {/* Header Card — 100% FREE & UNLOCKED */}
      <SectionCard className="p-7">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">Auto Role System</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Automatically assign roles to users and bots upon joining the server. Configure individual role-level delays to avoid rate-limiting.
        </p>
      </SectionCard>

      {/* 2-Column Row: User Auto Roles & Bot Auto Roles */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard className="p-6 flex flex-col gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Users className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">User Auto Roles</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">
              Roles given to normal members when they join the server.
            </p>
          </div>

          <div className="min-h-[112px] rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 flex flex-col justify-center">
            {humanRoleIds.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-4 text-[#7c7c89]">
                <Users className="w-7 h-7 text-[#3f3f4c] mb-2" />
                <span className="text-[12.5px]">No user auto roles configured</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {humanRoleIds.map((rid) => (
                  <span
                    key={rid}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#16161e] border border-[#282834] text-xs font-semibold text-white"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: roleColor(rid) }} />
                    @{roleName(rid)}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          autoRole: { ...p.autoRole, humanRoleIds: p.autoRole.humanRoleIds.filter((x) => x !== rid) },
                        }))
                      }
                      className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Add Role to User List
            </label>
            <div className="flex gap-2.5">
              <select
                value={humanPick}
                onChange={(e) => setHumanPick(e.target.value)}
                className="flex-1 h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="">Choose a role to add...</option>
                {guild.roles.map((r) => (
                  <option key={r.id} value={r.id}>@{r.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={addHumanRole}
                className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </SectionCard>

        <SectionCard className="p-6 flex flex-col gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Bot className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Bot Auto Roles</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">
              Roles given to bot accounts when they join the server.
            </p>
          </div>

          <div className="min-h-[112px] rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 flex flex-col justify-center">
            {botRoleIds.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-4 text-[#7c7c89]">
                <Bot className="w-7 h-7 text-[#3f3f4c] mb-2" />
                <span className="text-[12.5px]">No bot auto roles configured</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {botRoleIds.map((rid) => (
                  <span
                    key={rid}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#16161e] border border-[#282834] text-xs font-semibold text-white"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: roleColor(rid) }} />
                    @{roleName(rid)}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          autoRole: { ...p.autoRole, botRoleIds: p.autoRole.botRoleIds.filter((x) => x !== rid) },
                        }))
                      }
                      className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Add Role to Bot List
            </label>
            <div className="flex gap-2.5">
              <select
                value={botPick}
                onChange={(e) => setBotPick(e.target.value)}
                className="flex-1 h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="">Choose a role to add...</option>
                {guild.roles.map((r) => (
                  <option key={r.id} value={r.id}>@{r.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={addBotRole}
                className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* VC Auto Roles */}
      <SectionCard className="p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Mic className="w-4.5 h-4.5 text-[#ff4d52]" />
            <h3 className="text-[17px] font-extrabold text-white">VC Auto Roles</h3>
          </div>
          <p className="text-[12.5px] text-[#8a8a95] mt-1">
            Automatically give or remove roles when members join or leave voice channels.
          </p>
        </div>

        <div className="min-h-[112px] rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 flex flex-col justify-center">
          {vcRoles.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-4 text-[#7c7c89]">
              <Mic className="w-7 h-7 text-[#3f3f4c] mb-2" />
              <span className="text-[12.5px]">No vc auto roles configured</span>
            </div>
          ) : (
            <div className="space-y-2">
              {vcRoles.map((vr) => (
                <div
                  key={vr.id}
                  className="rounded-lg bg-[#14141b] border border-[#242430] px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: roleColor(vr.roleId) }} />
                    <span className="font-bold text-white">@{roleName(vr.roleId)}</span>
                    <span className="text-[#80808e]">•</span>
                    <span className="text-zinc-300">{vr.event === 'join' ? 'On VC Join' : 'On VC Leave'}</span>
                    <span className="text-[#80808e]">•</span>
                    <span className={vr.action === 'add' ? 'text-emerald-400 font-semibold' : 'text-[#ff5a5f] font-semibold'}>
                      {vr.action === 'add' ? 'Give Role (+)' : 'Remove Role (-)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        autoRole: { ...p.autoRole, vcRoles: (p.autoRole.vcRoles || []).filter((x) => x.id !== vr.id) },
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

        <div>
          <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
            Add Role to VC List
          </label>
          <div className="grid grid-cols-1 md:grid-cols-[1.5fr_1fr_1fr_auto] gap-2.5">
            <select
              value={vcPick}
              onChange={(e) => setVcPick(e.target.value)}
              className="h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="">Choose a role to add...</option>
              {guild.roles.map((r) => (
                <option key={r.id} value={r.id}>@{r.name}</option>
              ))}
            </select>
            <select
              value={vcEvent}
              onChange={(e) => setVcEvent(e.target.value as 'join' | 'leave')}
              className="h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="join">On VC Join</option>
              <option value="leave">On VC Leave</option>
            </select>
            <select
              value={vcAction}
              onChange={(e) => setVcAction(e.target.value as 'add' | 'remove')}
              className="h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="add">Give Role (+)</option>
              <option value="remove">Remove Role (-)</option>
            </select>
            <button
              type="button"
              onClick={addVcRole}
              className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Add
            </button>
          </div>
        </div>
      </SectionCard>

      {/* Role Reassign on Rejoin (Rollback) */}
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <History className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Role Reassign on Rejoin (Rollback)</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">
              Automatically restore members&apos; previous roles when they rejoin the server. Blacklisted roles will not be restored.
            </p>
          </div>
          <ToggleSwitch
            checked={config.autoRole.stickyRoles}
            onChange={(v) => onUpdate((p) => ({ ...p, autoRole: { ...p.autoRole, stickyRoles: v } }))}
            label="Enable Role Reassign on Rejoin"
          />
        </div>

        <div className="space-y-3 pt-1">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.09em] uppercase text-[#c4c4d0]">
              <Ban className="w-3.5 h-3.5 text-[#ff4d52]" />
              Reassign Blacklist Roles
            </div>
            <p className="text-[12px] text-[#7c7c89] mt-1">
              Roles added to this blacklist will never be automatically reassigned to rejoining users.
            </p>
          </div>

          <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-4 py-3.5 min-h-[48px] flex items-center justify-center">
            {blacklistIds.length === 0 ? (
              <span className="text-xs text-[#737380]">No blacklisted roles configured for role reassignment.</span>
            ) : (
              <div className="w-full flex flex-wrap gap-2">
                {blacklistIds.map((rid) => (
                  <span
                    key={rid}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#191922] border border-[#2a2a36] text-xs font-semibold text-white"
                  >
                    @{roleName(rid)}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          autoRole: {
                            ...p.autoRole,
                            reassignBlacklistRoleIds: (p.autoRole.reassignBlacklistRoleIds || []).filter((x) => x !== rid),
                          },
                        }))
                      }
                      className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <select
              value={blacklistPick}
              onChange={(e) => setBlacklistPick(e.target.value)}
              className="flex-1 h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="">Choose a role to blacklist...</option>
              {guild.roles.map((r) => (
                <option key={r.id} value={r.id}>@{r.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={addBlacklistRole}
              className="h-10 px-5 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
            >
              Add to Blacklist
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

export const MediaChannelsModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const [selectedChannel, setSelectedChannel] = useState('');
  const [allowImages, setAllowImages] = useState(true);
  const [allowVideos, setAllowVideos] = useState(true);
  const [allowFiles, setAllowFiles] = useState(true);

  const [bypassScope, setBypassScope] = useState('all');
  const [bypassType, setBypassType] = useState<'role' | 'user'>('role');
  const [bypassTarget, setBypassTarget] = useState('');

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const enforcedChannels = config.mediaChannels.enforcedChannels || [];
  const bypassRules = config.mediaChannels.bypassRules || [];

  const handleConfigureChannel = () => {
    if (!selectedChannel) {
      onToast('error', 'Please choose a text channel to enforce.');
      return;
    }
    if (!allowImages && !allowVideos && !allowFiles) {
      onToast('error', 'Enable at least one allowed media format.');
      return;
    }
    onUpdate((p) => {
      const existing = (p.mediaChannels.enforcedChannels || []).find((e) => e.channelId === selectedChannel);
      const nextEnforced = existing
        ? (p.mediaChannels.enforcedChannels || []).map((e) =>
            e.channelId === selectedChannel ? { ...e, allowImages, allowVideos, allowFiles } : e
          )
        : [
            ...(p.mediaChannels.enforcedChannels || []),
            { id: `mc-${Date.now()}`, channelId: selectedChannel, allowImages, allowVideos, allowFiles },
          ];
      return {
        ...p,
        mediaChannels: {
          ...p.mediaChannels,
          enforcedChannels: nextEnforced,
          channelIds: nextEnforced.map((e) => e.channelId),
        },
      };
    });
    const chName = textChannels.find((c) => c.id === selectedChannel)?.name || selectedChannel;
    setSelectedChannel('');
    onToast('success', `Configured media enforcement for #${chName}.`);
  };

  const handleAddBypass = () => {
    if (!bypassTarget.trim()) {
      onToast('error', bypassType === 'role' ? 'Please choose a role.' : 'Please enter a Discord User ID.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      mediaChannels: {
        ...p.mediaChannels,
        bypassRules: [
          ...(p.mediaChannels.bypassRules || []),
          { id: `mbp-${Date.now()}`, scope: bypassScope || 'all', type: bypassType, targetId: bypassTarget.trim() },
        ],
      },
    }));
    setBypassTarget('');
    onToast('success', 'Added media bypass rule.');
  };

  const chName = (id: string) => (id === 'all' ? 'All Media Channels' : `#${guild.channels.find((c) => c.id === id)?.name || id}`);
  const roleName = (id: string) => guild.roles.find((r) => r.id === id)?.name || id;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <SectionCard className="p-7">
        <div className="flex items-center gap-2.5">
          <Images className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">Media Channels System</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Enforce media-only rules in specific channels. Automatically delete messages that do not contain images, videos, or files.
        </p>
      </SectionCard>

      {/* 2-Column Layout matching image_8c95af56.png */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left column */}
        <div className="space-y-6">
          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[16px] font-extrabold text-white">Configure Media Channel</h3>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Select Channel <span className="text-[#ff4d52]">*</span>
              </label>
              <select
                value={selectedChannel}
                onChange={(e) => setSelectedChannel(e.target.value)}
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="">Choose a text channel...</option>
                {textChannels.map((c) => (
                  <option key={c.id} value={c.id}># {c.name}</option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 space-y-3">
              <p className="text-[10.5px] font-bold tracking-[0.09em] uppercase text-[#888894]">
                Allowed Formats &amp; Media Types
              </p>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <ImageIcon className="w-4 h-4 text-[#60a5fa]" />
                  <span>Allow Images</span>
                </div>
                <ToggleSwitch checked={allowImages} onChange={setAllowImages} />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <Video className="w-4 h-4 text-[#a78bfa]" />
                  <span>Allow Videos</span>
                </div>
                <ToggleSwitch checked={allowVideos} onChange={setAllowVideos} />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <FileText className="w-4 h-4 text-[#fbbf24]" />
                  <span>Allow Files &amp; Documents</span>
                </div>
                <ToggleSwitch checked={allowFiles} onChange={setAllowFiles} />
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfigureChannel}
              className="w-full h-11 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              Configure Channel
            </button>
          </SectionCard>

          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[16px] font-extrabold text-white">Manage Bypass Rules</h3>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                Bypass Scope <span className="text-[#ff4d52]">*</span>
              </label>
              <select
                value={bypassScope}
                onChange={(e) => setBypassScope(e.target.value)}
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="all">All Media Channels</option>
                {enforcedChannels.map((ec) => (
                  <option key={ec.id} value={ec.channelId}>
                    # {guild.channels.find((c) => c.id === ec.channelId)?.name || ec.channelId}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[0.42fr_0.58fr] gap-3">
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  Bypass Type
                </label>
                <select
                  value={bypassType}
                  onChange={(e) => {
                    setBypassType(e.target.value as 'role' | 'user');
                    setBypassTarget('');
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                >
                  <option value="role">Role</option>
                  <option value="user">User</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
                  {bypassType === 'role' ? 'Select Role' : 'User ID'} <span className="text-[#ff4d52]">*</span>
                </label>
                {bypassType === 'role' ? (
                  <select
                    value={bypassTarget}
                    onChange={(e) => setBypassTarget(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
                  >
                    <option value="">Choose a role...</option>
                    {guild.roles.map((r) => (
                      <option key={r.id} value={r.id}>@{r.name}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={bypassTarget}
                    onChange={(e) => setBypassTarget(e.target.value)}
                    placeholder="Enter User ID..."
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm font-mono focus:border-[#ff4d52]/65 focus:outline-none"
                  />
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddBypass}
              className="w-full h-11 rounded-xl bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Bypass Rule
            </button>
          </SectionCard>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <List className="w-4.5 h-4.5 text-[#ff4d52]" />
                <h3 className="text-[16px] font-extrabold text-white">Enforced Channels</h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#1a1a22] border border-[#272732] text-[11px] font-semibold text-[#9a9aa8] tabular-nums">
                {enforcedChannels.length} active
              </span>
            </div>

            {enforcedChannels.length > 0 && (
              <div className="space-y-2.5">
                {enforcedChannels.map((ec) => (
                  <div
                    key={ec.id}
                    className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">{chName(ec.channelId)}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        {ec.allowImages && <span className="text-[#60a5fa]">Images</span>}
                        {ec.allowVideos && <span className="text-[#a78bfa]">Videos</span>}
                        {ec.allowFiles && <span className="text-[#fbbf24]">Files</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => {
                          const next = (p.mediaChannels.enforcedChannels || []).filter((x) => x.id !== ec.id);
                          return {
                            ...p,
                            mediaChannels: {
                              ...p.mediaChannels,
                              enforcedChannels: next,
                              channelIds: next.map((x) => x.channelId),
                            },
                          };
                        })
                      }
                      className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4.5 h-4.5 text-[#ff4d52]" />
                <h3 className="text-[16px] font-extrabold text-white">Active Bypasses</h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#1a1a22] border border-[#272732] text-[11px] font-semibold text-[#9a9aa8] tabular-nums">
                {bypassRules.length} active
              </span>
            </div>

            {bypassRules.length === 0 ? (
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-6 py-12 flex flex-col items-center justify-center text-center">
                <Shield className="w-8 h-8 text-[#464655] mb-3" />
                <p className="text-[14.5px] font-bold text-white">No Bypass Rules</p>
                <p className="text-[12px] text-[#7c7c89] mt-1 max-w-xs">
                  Add a user or role bypass on the left to exempt them from media enforcement.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {bypassRules.map((bp) => (
                  <div
                    key={bp.id}
                    className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#ff5a5f] mr-2">{bp.type}</span>
                      <span className="font-bold text-white">
                        {bp.type === 'role' ? `@${roleName(bp.targetId)}` : bp.targetId}
                      </span>
                      <span className="text-[#7c7c89] ml-2">({chName(bp.scope)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          mediaChannels: {
                            ...p.mediaChannels,
                            bypassRules: (p.mediaChannels.bypassRules || []).filter((x) => x.id !== bp.id),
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
          </SectionCard>
        </div>
      </div>
    </div>
  );
};

const WELCOME_EMOJIS = ['🎉', '👋', '🔥', '✨', '🚀', '😢', '❤️', '💎'];

interface WelcomerProps extends AdvProps {
  onTestWelcome: () => Promise<void>;
}

export const WelcomerModule: React.FC<WelcomerProps> = ({
  guild,
  config,
  onUpdate,
  onToast,
  onTestWelcome,
}) => {
  const [varsOpen, setVarsOpen] = useState(false);
  const [emojiSlot, setEmojiSlot] = useState<string | null>(null);
  const [sectionTab, setSectionTab] = useState<'all' | 'welcome' | 'welcome-dm' | 'leave' | 'leave-dm' | 'boost'>('all');
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const w = config.welcomer;

  const insertEmoji = (field: 'welcomeMessage' | 'welcomeDmText' | 'leaveMessage' | 'leaveDmText' | 'boostText', em: string) => {
    onUpdate((p) => ({
      ...p,
      welcomer: { ...p.welcomer, [field]: `${p.welcomer[field] || ''}${em}` },
    }));
    setEmojiSlot(null);
  };

  const renderTemplateSelect = (
    value: string,
    onChange: (val: string) => void
  ) => (
    <div>
      <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
        Saved Template
      </label>
      {config.savedTemplates.length === 0 ? (
        <div className="rounded-xl bg-[#09090c] border border-dashed border-[#2c2c38] px-4 py-3 text-xs text-[#8f8f9d]">
          No templates created yet. Create one in Message Builder!
        </div>
      ) : (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
        >
          <option value="">Select a saved template...</option>
          {config.savedTemplates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
          ))}
        </select>
      )}
    </div>
  );

  const renderEmojiTextarea = (
    slotId: string,
    label: string,
    field: 'welcomeMessage' | 'welcomeDmText' | 'leaveMessage' | 'leaveDmText' | 'boostText',
    value: string
  ) => (
    <div className="relative">
      <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
        {label}
      </label>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, [field]: e.target.value } }))}
        className="w-full p-4 pr-12 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none resize-y"
      />
      <button
        type="button"
        onClick={() => setEmojiSlot(emojiSlot === slotId ? null : slotId)}
        className="absolute right-3 top-9 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
        aria-label="Insert emoji"
      >
        <Smile className="w-4 h-4" />
      </button>
      {emojiSlot === slotId && (
        <div className="absolute right-3 top-18 z-20 flex items-center gap-1 p-2 rounded-xl bg-[#15151c] border border-[#2a2a36] shadow-2xl">
          {WELCOME_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => insertEmoji(field, em)}
              className="w-7 h-7 rounded hover:bg-white/10 text-base cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header row with Variables & Test buttons matching image_46cf6935.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Hand className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[22px] font-extrabold text-white">Welcomer</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-0.5">
            Configure welcome &amp; leave messages for your server.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setVarsOpen(true)}
            className="h-9 px-4 rounded-lg bg-[#141828] hover:bg-[#1b223a] border border-[#3b4cca]/60 text-[#8fa2ff] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Code2 className="w-3.5 h-3.5" /> Variables
          </button>
          <button
            type="button"
            onClick={() => void onTestWelcome()}
            className="h-9 px-4 rounded-lg bg-[#0d1f15] hover:bg-[#132d1f] border border-[#22c55e]/50 text-[#4ade80] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FlaskConical className="w-3.5 h-3.5" /> Test
          </button>
        </div>
      </div>

      {/* Separate Welcomer Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all' as const, label: 'All Sections' },
          { id: 'welcome' as const, label: 'Welcome Channel' },
          { id: 'welcome-dm' as const, label: 'Welcome DM' },
          { id: 'leave' as const, label: 'Leave Channel' },
          { id: 'leave-dm' as const, label: 'Leave DM' },
          { id: 'boost' as const, label: 'Boost Notification' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSectionTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              sectionTab === tab.id
                ? 'bg-[#261215] border-[#ff4d52] text-[#ff6b70]'
                : 'bg-[#121216] border-[#22222c] text-[#9b9baa] hover:text-white hover:border-[#38384a]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. Welcome Channel Message */}
      {(sectionTab === 'all' || sectionTab === 'welcome') && (
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <DoorOpen className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Welcome Channel Message</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">Send a message when a new member joins the server.</p>
          </div>
          <ToggleSwitch
            checked={w.welcomeEnabled}
            onChange={(v) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeEnabled: v } }))}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Welcome Channel(s)
            </label>
            <MultiChipSelect
              placeholder="Select channels..."
              options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
              selected={w.welcomeChannelIds || (w.welcomeChannelId ? [w.welcomeChannelId] : [])}
              onChange={(next) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, welcomeChannelIds: next, welcomeChannelId: next[0] || '' },
                }))
              }
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Message Type
            </label>
            <select
              value={w.welcomeMessageType || 'simple'}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, welcomeMessageType: e.target.value as 'simple' | 'template' | 'both' },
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

        {((w.welcomeMessageType || 'simple') === 'simple' || w.welcomeMessageType === 'both') && (
          <div>
            {renderEmojiTextarea('welcome', 'Welcome Message Text', 'welcomeMessage', w.welcomeMessage)}
            <p className="text-[11px] text-[#7c7c89] mt-2 font-mono">
              Variables: {'{user}, {username}, {server}, {membercount}, {ordinal}, {avatar}, {createdat}, {invitedby}, {inviter_invites}'}
            </p>
          </div>
        )}
        {(w.welcomeMessageType === 'template' || w.welcomeMessageType === 'both') &&
          renderTemplateSelect(w.welcomeTemplateId || '', (val) =>
            onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeTemplateId: val } }))
          )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delay (Seconds)
            </label>
            <input
              type="number"
              min={0}
              value={w.welcomeDelaySec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDelaySec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delete After (Seconds, 0 = Never)
            </label>
            <input
              type="number"
              min={0}
              value={w.welcomeDeleteAfterSec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDeleteAfterSec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>
      </SectionCard>
      )}

      {/* 2. Welcome DM — 100% FREE & UNLOCKED (No PREMIUM badge!) */}
      {(sectionTab === 'all' || sectionTab === 'welcome-dm') && (
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Mail className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Welcome DM</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">Send a private welcome message to the member (best-effort).</p>
          </div>
          <ToggleSwitch
            checked={Boolean(w.welcomeDmEnabled)}
            onChange={(v) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDmEnabled: v } }))}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              DM Message Type
            </label>
            <select
              value={w.welcomeDmType || 'simple'}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, welcomeDmType: e.target.value as 'simple' | 'template' | 'both' },
                }))
              }
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="simple">Simple Text</option>
              <option value="template">Use Saved Template</option>
              <option value="both">Both Text &amp; Template</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              DM Delay (Seconds)
            </label>
            <input
              type="number"
              min={0}
              value={w.welcomeDmDelaySec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDmDelaySec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delete After (Sec, 0=Never)
            </label>
            <input
              type="number"
              min={0}
              value={w.welcomeDmDeleteAfterSec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDmDeleteAfterSec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>

        {((w.welcomeDmType || 'simple') === 'simple' || w.welcomeDmType === 'both') &&
          renderEmojiTextarea('welcomeDm', 'DM Text', 'welcomeDmText', w.welcomeDmText || 'Welcome to {server}, {username}! 🎉')}
        {(w.welcomeDmType === 'template' || w.welcomeDmType === 'both') &&
          renderTemplateSelect(w.welcomeDmTemplateId || '', (val) =>
            onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, welcomeDmTemplateId: val } }))
          )}
      </SectionCard>
      )}

      {/* 3. Leave Channel Message */}
      {(sectionTab === 'all' || sectionTab === 'leave') && (
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <DoorClosed className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Leave Channel Message</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">Send a message when a member leaves the server.</p>
          </div>
          <ToggleSwitch
            checked={w.leaveEnabled}
            onChange={(v) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveEnabled: v } }))}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Leave Channel(s)
            </label>
            <MultiChipSelect
              placeholder="Select channels..."
              options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
              selected={w.leaveChannelIds || (w.leaveChannelId ? [w.leaveChannelId] : [])}
              onChange={(next) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, leaveChannelIds: next, leaveChannelId: next[0] || '' },
                }))
              }
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Message Type
            </label>
            <select
              value={w.leaveMessageType || 'simple'}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, leaveMessageType: e.target.value as 'simple' | 'template' | 'both' },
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

        {((w.leaveMessageType || 'simple') === 'simple' || w.leaveMessageType === 'both') && (
          <div>
            {renderEmojiTextarea('leave', 'Leave Message Text', 'leaveMessage', w.leaveMessage)}
            <p className="text-[11px] text-[#7c7c89] mt-2 font-mono">
              Extra variables: {'{joindate}, {duration}, {invitedby}, {inviter_invites}'}
            </p>
          </div>
        )}
        {(w.leaveMessageType === 'template' || w.leaveMessageType === 'both') &&
          renderTemplateSelect(w.leaveTemplateId || '', (val) =>
            onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveTemplateId: val } }))
          )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delay (Seconds)
            </label>
            <input
              type="number"
              min={0}
              value={w.leaveDelaySec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDelaySec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delete After (Seconds, 0 = Never)
            </label>
            <input
              type="number"
              min={0}
              value={w.leaveDeleteAfterSec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDeleteAfterSec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>
      </SectionCard>
      )}

      {/* 4. Leave DM — 100% FREE & UNLOCKED (No PREMIUM badge!) */}
      {(sectionTab === 'all' || sectionTab === 'leave-dm') && (
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <MailOpen className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Leave DM</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">Send a private message to the member when they leave (best-effort).</p>
          </div>
          <ToggleSwitch
            checked={Boolean(w.leaveDmEnabled)}
            onChange={(v) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDmEnabled: v } }))}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              DM Message Type
            </label>
            <select
              value={w.leaveDmType || 'simple'}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, leaveDmType: e.target.value as 'simple' | 'template' | 'both' },
                }))
              }
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="simple">Simple Text</option>
              <option value="template">Use Saved Template</option>
              <option value="both">Both Text &amp; Template</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              DM Delay (Seconds)
            </label>
            <input
              type="number"
              min={0}
              value={w.leaveDmDelaySec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDmDelaySec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delete After (Sec, 0=Never)
            </label>
            <input
              type="number"
              min={0}
              value={w.leaveDmDeleteAfterSec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDmDeleteAfterSec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>

        {((w.leaveDmType || 'simple') === 'simple' || w.leaveDmType === 'both') &&
          renderEmojiTextarea('leaveDm', 'DM Text', 'leaveDmText', w.leaveDmText || 'Sorry to see you go from {server}! 😢')}
        {(w.leaveDmType === 'template' || w.leaveDmType === 'both') &&
          renderTemplateSelect(w.leaveDmTemplateId || '', (val) =>
            onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, leaveDmTemplateId: val } }))
          )}
      </SectionCard>
      )}

      {/* 5. Boost Notification */}
      {(sectionTab === 'all' || sectionTab === 'boost') && (
      <SectionCard className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Rocket className="w-4.5 h-4.5 text-[#ff4d52]" />
              <h3 className="text-[17px] font-extrabold text-white">Boost Notification</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">Send a message when someone boosts the server.</p>
          </div>
          <ToggleSwitch
            checked={Boolean(w.boostEnabled)}
            onChange={(v) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, boostEnabled: v } }))}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Boost Channel(s)
            </label>
            <MultiChipSelect
              placeholder="Select channels..."
              options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
              selected={w.boostChannelIds || []}
              onChange={(next) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, boostChannelIds: next } }))}
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Message Type
            </label>
            <select
              value={w.boostMessageType || 'simple'}
              onChange={(e) =>
                onUpdate((p) => ({
                  ...p,
                  welcomer: { ...p.welcomer, boostMessageType: e.target.value as 'simple' | 'template' | 'both' },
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delay (Seconds)
            </label>
            <input
              type="number"
              min={0}
              value={w.boostDelaySec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, boostDelaySec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold tracking-[0.1em] uppercase text-[#888894] mb-2">
              Delete After (Sec, 0=Never)
            </label>
            <input
              type="number"
              min={0}
              value={w.boostDeleteAfterSec ?? 0}
              onChange={(e) => onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, boostDeleteAfterSec: Math.max(0, Number(e.target.value) || 0) } }))}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
        </div>

        {((w.boostMessageType || 'simple') === 'simple' || w.boostMessageType === 'both') &&
          renderEmojiTextarea('boost', 'Notification Message', 'boostText', w.boostText || 'Thank you for boosting **{server}**, {user}! 🚀')}
        {(w.boostMessageType === 'template' || w.boostMessageType === 'both') &&
          renderTemplateSelect(w.boostTemplateId || '', (val) =>
            onUpdate((p) => ({ ...p, welcomer: { ...p.welcomer, boostTemplateId: val } }))
          )}
      </SectionCard>
      )}

      {/* Variables Reference Modal */}
      <Modal
        open={varsOpen}
        title="Welcomer Template Variables"
        subtitle="Click any variable to copy it to your clipboard."
        onClose={() => setVarsOpen(false)}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            ['{user}', 'Mentions the member (@user)'],
            ['{username}', 'Member username'],
            ['{server}', 'Server name'],
            ['{membercount}', 'Total member count'],
            ['{ordinal}', 'Join number (e.g. 125th)'],
            ['{avatar}', 'Member avatar URL'],
            ['{createdat}', 'Account creation date'],
            ['{joindate}', 'Server join date (leave)'],
            ['{duration}', 'Time spent in server (leave)'],
            ['{invitedby}', 'Inviter username'],
            ['{inviter_invites}', 'Total inviter invites'],
          ].map(([token, desc]) => (
            <button
              key={token}
              type="button"
              onClick={async () => {
                try {
                  await copyToClipboard(token);
                  onToast('info', `Copied ${token}`);
                } catch (error) {
                  onToast('error', error instanceof Error ? error.message : 'Could not copy the variable.');
                }
              }}
              className="text-left rounded-xl bg-[#0b0b0f] hover:bg-[#17171f] border border-[#1f1f28] px-3.5 py-2.5 cursor-pointer transition-colors"
            >
              <span className="font-mono text-xs font-bold text-[#ff5a5f]">{token}</span>
              <p className="text-[11px] text-[#8a8a98] mt-0.5">{desc}</p>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
};

const INVITE_REASONS = ['self', 'no avatar', 'pending', 'already joined', 'member left', 'new account', 'temporary'];

export const StatsTrackerModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const [labelCode, setLabelCode] = useState('');
  const [labelName, setLabelName] = useState('');
  const [activityInput, setActivityInput] = useState('');

  const st = config.statsTracker;
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const voiceChannels = guild.channels.filter((c) => c.type === 'voice');
  const voiceStates = st.voiceStates || {
    normal: true,
    selfMute: true,
    serverMute: true,
    afk: true,
    selfDeaf: true,
    serverDeaf: true,
  };
  const cardBorder = st.enabled ? 'border-[#ff4d52]/30' : 'border-[#331a1d]';

  const toggleVoiceState = (key: keyof typeof voiceStates) => {
    onUpdate((p) => ({
      ...p,
      statsTracker: {
        ...p.statsTracker,
        voiceStates: {
          ...voiceStates,
          [key]: !voiceStates[key],
        },
      },
    }));
  };

  const toggleReason = (reason: string) => {
    const list = st.inviteBlacklistedReasons || [];
    const next = list.includes(reason) ? list.filter((r) => r !== reason) : [...list, reason];
    onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, inviteBlacklistedReasons: next } }));
  };

  const addInviteLabel = () => {
    if (!labelCode.trim() || !labelName.trim()) {
      onToast('error', 'Enter both an invite code and a label.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      statsTracker: {
        ...p.statsTracker,
        customInviteLabels: [
          ...(p.statsTracker.customInviteLabels || []),
          { id: `inv-${Date.now()}`, code: labelCode.trim(), label: labelName.trim() },
        ],
      },
    }));
    setLabelCode('');
    setLabelName('');
  };

  const addActivity = () => {
    const trimmed = activityInput.trim();
    if (!trimmed) return;
    if ((st.activitiesFilter || []).includes(trimmed)) {
      onToast('error', 'Activity is already in the filter list.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      statsTracker: {
        ...p.statsTracker,
        activitiesFilter: [...(p.statsTracker.activitiesFilter || []), trimmed],
      },
    }));
    setActivityInput('');
  };

  const CheckboxItem: React.FC<{ checked: boolean; onClick: () => void; label: string }> = ({ checked, onClick, label }) => (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer text-left"
    >
      <span
        className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
          checked
            ? 'bg-[#ff4d52] border-[#ff4d52] text-white'
            : 'bg-white border-white text-transparent'
        }`}
      >
        <Check className="w-3 h-3 stroke-[3]" />
      </span>
      <span>{label}</span>
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Header Card with SYSTEM ACTIVE / DISABLED toggle */}
      <SectionCard className={`p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${cardBorder}`}>
        <div>
          <div className="flex items-center gap-2.5">
            <BarChart2 className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[19px] font-extrabold text-white">Stats Tracker</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Configure server-wide logging for messages, voice time, and invites.
          </p>
        </div>

        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#0b0b0f] border border-[#1f1f28]">
          <span className={`text-[11px] font-extrabold tracking-[0.08em] uppercase ${st.enabled ? 'text-[#22c55e]' : 'text-[#ff4d52]'}`}>
            {st.enabled ? 'System Active' : 'System Disabled'}
          </span>
          <ToggleSwitch
            checked={st.enabled}
            onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, enabled: v } }))}
            label="Toggle Stats Tracker"
          />
        </div>
      </SectionCard>

      {/* Card 1: Time Range */}
      <SectionCard className={`p-6 space-y-5 ${cardBorder}`}>
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-4.5 h-4.5 text-[#8fa2ff]" />
            <h3 className="text-[16px] font-extrabold text-white">Time Range</h3>
          </div>
          <p className="text-[12.5px] text-[#8a8a95] mt-1">
            Set default lookback ranges and interval grouping precision.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Lookback Mode</label>
            <div className="grid grid-cols-3 p-1 rounded-xl bg-[#09090c] border border-[#22222b]">
              {(['days', 'date', 'all'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, lookbackMode: mode } }))}
                  className={`h-8 rounded-lg text-xs font-bold capitalize cursor-pointer transition-colors ${
                    (st.lookbackMode || 'days') === mode
                      ? 'bg-[#ff4d52] text-white'
                      : 'text-[#8c8c99] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Lookback Days</label>
            <input
              type="number"
              min={1}
              max={365}
              value={st.lookbackDays ?? 14}
              onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, lookbackDays: Number(e.target.value) || 14 } }))}
              className="w-full h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Interval Precision</label>
            <select
              value={st.intervalPrecision || 'days'}
              onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, intervalPrecision: e.target.value as 'hours' | 'days' | 'weeks' | 'months' } }))}
              className="w-full h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="hours">Hours</option>
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
              <option value="months">Months</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Display Time Unit</label>
            <select
              value={st.displayTimeUnit || 'hours'}
              onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, displayTimeUnit: e.target.value as 'minutes' | 'hours' | 'days' } }))}
              className="w-full h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Timezone</label>
            <select
              value={st.timezone || 'UTC'}
              onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, timezone: e.target.value } }))}
              className="w-full h-10 px-3 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="UTC">(UTC) Coordinated Universal Time</option>
              <option value="Asia/Karachi">(UTC+5) Pakistan Standard Time</option>
              <option value="Asia/Kolkata">(UTC+5:30) India Standard Time</option>
              <option value="America/New_York">(UTC-5) Eastern Time</option>
              <option value="Europe/London">(UTC+0) London</option>
            </select>
          </div>
        </div>
      </SectionCard>

      {/* Card 2: Filters & Targets */}
      <SectionCard className={`p-6 space-y-5 ${cardBorder}`}>
        <div>
          <div className="flex items-center gap-2">
            <Filter className="w-4.5 h-4.5 text-[#ff4d52]" />
            <h3 className="text-[16px] font-extrabold text-white">Filters &amp; Targets</h3>
          </div>
          <p className="text-[12.5px] text-[#8a8a95] mt-1">
            Control whose stats are logged and enable whitelist/blacklist filters.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Column 1 */}
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold text-zinc-300 mb-2">Log Members Types</p>
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-3.5 flex items-center gap-6">
                <CheckboxItem
                  checked={st.logUsers ?? true}
                  onClick={() => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, logUsers: !(st.logUsers ?? true) } }))}
                  label="Users"
                />
                <CheckboxItem
                  checked={Boolean(st.logBots)}
                  onClick={() => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, logBots: !st.logBots } }))}
                  label="Bots"
                />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-zinc-300 mb-2">Tracked Voice States</p>
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-3.5 grid grid-cols-2 gap-3">
                <CheckboxItem checked={voiceStates.normal} onClick={() => toggleVoiceState('normal')} label="Normal" />
                <CheckboxItem checked={voiceStates.selfMute} onClick={() => toggleVoiceState('selfMute')} label="Self Mute" />
                <CheckboxItem checked={voiceStates.serverMute} onClick={() => toggleVoiceState('serverMute')} label="Server Mute" />
                <CheckboxItem checked={voiceStates.afk} onClick={() => toggleVoiceState('afk')} label="AFK Channel" />
                <CheckboxItem checked={voiceStates.selfDeaf} onClick={() => toggleVoiceState('selfDeaf')} label="Self Deaf" />
                <CheckboxItem checked={voiceStates.serverDeaf} onClick={() => toggleVoiceState('serverDeaf')} label="Server Deaf" />
              </div>
            </div>
          </div>

          {/* Column 2 */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-zinc-300">Text Channels Filter</span>
                <div className="inline-flex items-center gap-2">
                  <span className="text-[9.5px] font-extrabold tracking-wider uppercase text-[#ff4d52]">Blacklist</span>
                  <ToggleSwitch
                    checked={Boolean(st.textChannelsBlacklist)}
                    onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, textChannelsBlacklist: v } }))}
                  />
                </div>
              </div>
              <MultiChipSelect
                placeholder="Select stats text channels..."
                options={textChannels.map((c) => ({ id: c.id, label: `#${c.name}` }))}
                selected={st.textChannelsFilter || []}
                onChange={(next) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, textChannelsFilter: next } }))}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-zinc-300">Voice Channels Filter</span>
                <div className="inline-flex items-center gap-2">
                  <span className="text-[9.5px] font-extrabold tracking-wider uppercase text-[#ff4d52]">Blacklist</span>
                  <ToggleSwitch
                    checked={Boolean(st.voiceChannelsBlacklist)}
                    onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, voiceChannelsBlacklist: v } }))}
                  />
                </div>
              </div>
              <MultiChipSelect
                placeholder="Select stats voice channels..."
                options={voiceChannels.map((c) => ({ id: c.id, label: c.name }))}
                selected={st.voiceChannelsFilter || []}
                onChange={(next) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, voiceChannelsFilter: next } }))}
              />
            </div>
          </div>

          {/* Column 3 */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-zinc-300">Members Filter</span>
                <div className="inline-flex items-center gap-2">
                  <span className="text-[9.5px] font-extrabold tracking-wider uppercase text-[#ff4d52]">Blacklist</span>
                  <ToggleSwitch
                    checked={Boolean(st.membersBlacklist)}
                    onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, membersBlacklist: v } }))}
                  />
                </div>
              </div>
              <input
                type="text"
                value={st.membersFilter || ''}
                onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, membersFilter: e.target.value } }))}
                placeholder="Enter User ID(s)... (space or comma separated)"
                className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs placeholder:text-[#666672] focus:border-[#ff4d52]/65 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-zinc-300">Roles Filter</span>
                <div className="inline-flex items-center gap-2">
                  <span className="text-[9.5px] font-extrabold tracking-wider uppercase text-[#ff4d52]">Blacklist</span>
                  <ToggleSwitch
                    checked={Boolean(st.rolesBlacklist)}
                    onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, rolesBlacklist: v } }))}
                  />
                </div>
              </div>
              <MultiChipSelect
                placeholder="Select stats roles..."
                options={guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }))}
                selected={st.rolesFilter || []}
                onChange={(next) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, rolesFilter: next } }))}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Card 3: Message Tracking Mode */}
      <SectionCard className={`p-6 space-y-5 ${cardBorder}`}>
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4.5 h-4.5 text-[#818cf8]" />
            <h3 className="text-[16px] font-extrabold text-white">Message Tracking Mode</h3>
          </div>
          <p className="text-[12.5px] text-[#8a8a95] mt-1">
            Switch between standard full tracking and highly filtered spam reduction.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              id: 'normal' as const,
              title: 'Normal Mode',
              desc: 'Track each and every message sent by your server members unless they or the channels are blacklisted.',
            },
            {
              id: 'spam' as const,
              title: 'Spam Filter Mode',
              desc: 'Actively filters out spammy messages (consecutive identical text, low-entropy random keys, frequency dumps) before saving stats.',
            },
          ].map((opt) => {
            const active = (st.messageTrackingMode || 'normal') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, messageTrackingMode: opt.id } }))}
                className={`text-left rounded-xl p-5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#170d10] border-[#ff4d52]/80'
                    : 'bg-[#0b0b0f] border-[#1f1f28] hover:border-[#323240]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center ${
                      active ? 'bg-[#ff4d52] text-white' : 'bg-[#2a2a36] text-[#7a7a88]'
                    }`}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span className="text-sm font-extrabold text-white">{opt.title}</span>
                </div>
                <p className="text-xs text-[#8a8a98] mt-2 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Card 4: Invite Quality Filter */}
      <SectionCard className={`p-6 space-y-5 ${cardBorder}`}>
        <div>
          <div className="flex items-center gap-2">
            <MailOpen className="w-4.5 h-4.5 text-[#facc15]" />
            <h3 className="text-[16px] font-extrabold text-white">Invite Quality Filter</h3>
          </div>
          <p className="text-[12.5px] text-[#8a8a95] mt-1">
            Define what invites are filtered, classified as fake joins, or tagged with labels.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Required Account Age (Minutes)</label>
              <input
                type="number"
                min={0}
                value={st.inviteRequiredAccountAge ?? 4320}
                onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, inviteRequiredAccountAge: Math.max(0, Number(e.target.value) || 0) } }))}
                className="w-full h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Required Join Age (Minutes)</label>
              <input
                type="number"
                min={0}
                value={st.inviteRequiredJoinAge ?? 0}
                onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, inviteRequiredJoinAge: Math.max(0, Number(e.target.value) || 0) } }))}
                className="w-full h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-2">Fake Reasons Match Type</label>
              <select
                value={st.inviteFakeMatchType || 'any'}
                onChange={(e) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, inviteFakeMatchType: e.target.value as 'any' | 'all' } }))}
                className="w-full h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
              >
                <option value="any">ANY fake reasons trigger</option>
                <option value="all">ALL fake reasons trigger</option>
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold text-zinc-300 mb-2">Invite Blacklisted Reasons</p>
              <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-4 grid grid-cols-2 gap-3">
                {INVITE_REASONS.map((reason) => (
                  <CheckboxItem
                    key={reason}
                    checked={(st.inviteBlacklistedReasons || []).includes(reason)}
                    onClick={() => toggleReason(reason)}
                    label={reason}
                  />
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <CheckboxItem
                checked={Boolean(st.inviteDeductLeft)}
                onClick={() => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, inviteDeductLeft: !st.inviteDeductLeft } }))}
                label="Deduct Left"
              />
              <p className="text-[11px] text-[#7c7c89] pl-6 leading-relaxed">
                If enabled, users who leave the server will be deducted from valid invites and shown in a separate left count.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-semibold text-zinc-300">Custom Invite Labels</p>
            <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-3.5 space-y-3">
              {(st.customInviteLabels || []).length === 0 ? (
                <p className="text-xs italic text-[#737380]">No custom labels set.</p>
              ) : (
                <div className="space-y-1.5">
                  {(st.customInviteLabels || []).map((lbl) => (
                    <div key={lbl.id} className="flex items-center justify-between text-xs bg-[#15151e] border border-[#242430] rounded-lg px-3 py-1.5">
                      <span className="text-white">
                        <span className="font-mono text-[#ff5a5f]">{lbl.code}</span> → {lbl.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((p) => ({
                            ...p,
                            statsTracker: {
                              ...p.statsTracker,
                              customInviteLabels: (p.statsTracker.customInviteLabels || []).filter((x) => x.id !== lbl.id),
                            },
                          }))
                        }
                        className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={labelCode}
                  onChange={(e) => setLabelCode(e.target.value)}
                  placeholder="Code (e.g. zenith)"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#5865f2] focus:outline-none"
                />
                <input
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Label (e.g. Partner)"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#5865f2] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addInviteLabel}
                  className="h-9 px-3.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-bold cursor-pointer shrink-0 transition-colors"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Card 5: Activity & App Tracking */}
      <SectionCard className={`p-6 space-y-4 ${cardBorder}`}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-4.5 h-4.5 text-[#818cf8]" />
              <h3 className="text-[16px] font-extrabold text-white">Activity &amp; App Tracking</h3>
            </div>
            <p className="text-[12.5px] text-[#8a8a95] mt-1">
              Optionally record games and rich presence applications played by members.
            </p>
          </div>
          <ToggleSwitch
            checked={Boolean(st.activityTrackingEnabled)}
            onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, activityTrackingEnabled: v } }))}
            label="Enable Activity Tracking"
          />
        </div>

        {st.activityTrackingEnabled && (
          <div className="pt-2 border-t border-[#1d1d26] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">Activities Filter</p>
                <p className="text-[11px] text-[#7c7c89] mt-0.5">
                  Type game/app names to add them to the filter list. Only exact name matches are tracked or excluded.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 shrink-0">
                <span className="text-[9.5px] font-extrabold tracking-wider uppercase text-[#ff4d52]">Blacklist</span>
                <ToggleSwitch
                  checked={Boolean(st.activitiesBlacklist)}
                  onChange={(v) => onUpdate((p) => ({ ...p, statsTracker: { ...p.statsTracker, activitiesBlacklist: v } }))}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0b0b0f] border border-[#1d1d26] p-3.5 space-y-3">
              {(st.activitiesFilter || []).length === 0 ? (
                <p className="text-xs italic text-[#737380]">No activities filtered.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(st.activitiesFilter || []).map((act) => (
                    <span
                      key={act}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#191922] border border-[#2a2a36] text-xs font-semibold text-white"
                    >
                      {act}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate((p) => ({
                            ...p,
                            statsTracker: {
                              ...p.statsTracker,
                              activitiesFilter: (p.statsTracker.activitiesFilter || []).filter((x) => x !== act),
                            },
                          }))
                        }
                        className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={activityInput}
                  onChange={(e) => setActivityInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addActivity();
                    }
                  }}
                  placeholder="Enter game/app name (e.g. Valorant, Spotify)..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#5865f2] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addActivity}
                  className="h-10 px-4 rounded-xl bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
};

export const TempVoiceModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const voiceChannels = guild.channels.filter((c) => c.type === 'voice');
  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const categories = guild.channels.filter((c) => c.type === 'category');
  const generators = config.tempVoice.generators || [];

  const [voiceChannelId, setVoiceChannelId] = useState('auto');
  const [controlPanelChannelId, setControlPanelChannelId] = useState('auto');
  const [targetCategoryId, setTargetCategoryId] = useState('default');
  const [nameTemplate, setNameTemplate] = useState("{user}'s Channel");
  const [defaultLimit, setDefaultLimit] = useState(0);
  const [bitrate, setBitrate] = useState(64);
  const [themePreset, setThemePreset] = useState('Dark Theme (Default)');

  const handleSaveGenerator = () => {
    const newGen = {
      id: `tvg-${Date.now()}`,
      voiceChannelId,
      controlPanelChannelId,
      targetCategoryId,
      nameTemplate: nameTemplate.trim() || "{user}'s Channel",
      defaultLimit: Math.max(0, Math.min(99, defaultLimit)),
      bitrate,
      themePreset,
      enabled: true,
    };
    onUpdate((p) => ({
      ...p,
      tempVoice: {
        ...p.tempVoice,
        enabled: true,
        generators: [...(p.tempVoice.generators || []), newGen],
      },
    }));
    onToast('success', `Saved TempVoice generator "${newGen.nameTemplate}".`);
  };

  const chLabel = (id: string, fallback: string) => {
    if (id === 'auto') return fallback;
    if (id === 'default') return 'Default Category';
    return guild.channels.find((c) => c.id === id)?.name || fallback;
  };

  return (
    <SectionCard className="p-7 space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <Mic className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">TempVoice System (Join-to-Create)</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95] mt-1">
          Configure automated temporary voice channels with persistent button control interfaces.
        </p>
      </div>

      {/* Active TempVoice Generators */}
      <div className="rounded-2xl bg-[#0e0e13] border border-[#1f1f28] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <List className="w-4 h-4 text-[#ff4d52]" />
            <h3 className="text-[14.5px] font-extrabold text-white">Active TempVoice Generators</h3>
          </div>
          <button
            type="button"
            onClick={() => document.getElementById('tempvoice-form')?.scrollIntoView({ behavior: 'smooth' })}
            className="h-8 px-3.5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> New Generator
          </button>
        </div>

        {generators.length === 0 ? (
          <div className="rounded-xl bg-[#09090c] border border-[#1c1c25] px-5 py-8 text-center text-xs text-[#7c7c8c]">
            No TempVoice generators configured yet. Create one using the form below!
          </div>
        ) : (
          <div className="space-y-2.5">
            {generators.map((g) => (
              <div
                key={g.id}
                className="rounded-xl bg-[#09090c] border border-[#1f1f2a] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-bold text-white flex items-center gap-2">
                    <Volume2 className="w-3.5 h-3.5 text-[#ff4d52]" />
                    <span>{g.nameTemplate}</span>
                    <span className="px-2 py-0.5 rounded bg-[#161620] text-[#a6a6b8] font-mono text-[10px]">
                      {g.bitrate} kbps
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#161620] text-[#a6a6b8] font-mono text-[10px]">
                      Limit: {g.defaultLimit === 0 ? '∞' : g.defaultLimit}
                    </span>
                  </p>
                  <p className="text-[#808090]">
                    Voice: <span className="text-zinc-200">{chLabel(g.voiceChannelId, 'Auto-Create')}</span> · Panel:{' '}
                    <span className="text-zinc-200">{chLabel(g.controlPanelChannelId, 'Auto-Create')}</span> · Theme:{' '}
                    <span className="text-zinc-200">{g.themePreset}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <ToggleSwitch
                    checked={g.enabled}
                    onChange={(v) =>
                      onUpdate((p) => ({
                        ...p,
                        tempVoice: {
                          ...p.tempVoice,
                          generators: (p.tempVoice.generators || []).map((x) =>
                            x.id === g.id ? { ...x, enabled: v } : x
                          ),
                        },
                      }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        tempVoice: {
                          ...p.tempVoice,
                          generators: (p.tempVoice.generators || []).filter((x) => x.id !== g.id),
                        },
                      }))
                    }
                    className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Join-to-Create Voice Generator Form */}
      <div id="tempvoice-form" className="rounded-2xl bg-[#0e0e13] border border-[#1f1f28] p-5 space-y-5">
        <div className="flex items-center gap-2">
          <span className="w-4.5 h-4.5 rounded-full bg-[#22c55e] text-black flex items-center justify-center">
            <Plus className="w-3 h-3 stroke-[3]" />
          </span>
          <h3 className="text-[14.5px] font-extrabold text-white">Add Join-to-Create Voice Generator</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <Volume2 className="w-3 h-3" /> Generator Voice Channel
            </label>
            <select
              value={voiceChannelId}
              onChange={(e) => setVoiceChannelId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="auto">+ Auto-Create New Voice Channel</option>
              {voiceChannels.map((c) => <option key={c.id} value={c.id}>🔊 {c.name}</option>)}
            </select>
            <p className="text-[10.5px] text-[#70707f] mt-1.5">Users join this channel to trigger temp VC creation.</p>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <MessageSquare className="w-3 h-3" /> Control Panel Text Channel
            </label>
            <select
              value={controlPanelChannelId}
              onChange={(e) => setControlPanelChannelId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="auto">+ Auto-Create Interface Text Channel</option>
              {textChannels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
            </select>
            <p className="text-[10.5px] text-[#70707f] mt-1.5">Channel where the persistent control panel interface is sent.</p>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <Folder className="w-3 h-3" /> Target Category
            </label>
            <select
              value={targetCategoryId}
              onChange={(e) => setTargetCategoryId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="default">Default (Same Category as Generator)</option>
              {categories.map((c) => <option key={c.id} value={c.id}>📁 {c.name}</option>)}
            </select>
            <p className="text-[10.5px] text-[#70707f] mt-1.5">Category where created temporary voice channels will be placed.</p>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              Channel Name Template
            </label>
            <input
              type="text"
              value={nameTemplate}
              onChange={(e) => setNameTemplate(e.target.value)}
              placeholder="{user}'s Channel"
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            />
            <p className="text-[10.5px] text-[#70707f] mt-1.5">Variables: {'{user}'}, {'{username}'}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <Users className="w-3 h-3" /> Default User Limit
            </label>
            <input
              type="number"
              min={0}
              max={99}
              value={defaultLimit}
              onChange={(e) => setDefaultLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs tabular-nums focus:border-[#ff4d52]/65 focus:outline-none"
            />
            <p className="text-[10.5px] text-[#70707f] mt-1.5">0 for unlimited user slots (0-99).</p>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <Radio className="w-3 h-3" /> Default Bitrate
            </label>
            <select
              value={bitrate}
              onChange={(e) => setBitrate(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value={64}>64 kbps (Standard)</option>
              <option value={96}>96 kbps (High)</option>
              <option value={128}>128 kbps (Crisp)</option>
              <option value={256}>256 kbps (Studio)</option>
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.08em] uppercase text-[#888894] mb-1.5">
              <Palette className="w-3 h-3" /> Control Panel Theme Preset
            </label>
            <select
              value={themePreset}
              onChange={(e) => setThemePreset(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option>Dark Theme (Default)</option>
              <option>Coral Red</option>
              <option>Midnight Blue</option>
              <option>Emerald</option>
            </select>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={handleSaveGenerator}
            className="h-10 px-5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Save className="w-3.5 h-3.5" /> Save Generator Setup
          </button>
        </div>
      </div>
    </SectionCard>
  );
};

const NOTIFICATION_PLATFORMS: {
  id: 'YouTube' | 'Kick' | 'Twitch' | 'Instagram';
  label: string;
  subTitle: string;
  emptyTitle: string;
  emptyDesc: string;
  addBtn: string;
  color: string;
  activeBg: string;
  activeBorder: string;
  btnBg: string;
}[] = [
  {
    id: 'YouTube',
    label: 'YouTube',
    subTitle: 'YouTube Channel Subscriptions',
    emptyTitle: 'No YouTube Channels Subscribed',
    emptyDesc: 'Add a YouTube channel to start sending automatic upload notifications to your Discord server.',
    addBtn: 'Add YouTube Channel',
    color: '#ef4444',
    activeBg: '#271113',
    activeBorder: '#ef4444',
    btnBg: '#ef0000',
  },
  {
    id: 'Kick',
    label: 'Kick',
    subTitle: 'Kick Stream Subscriptions',
    emptyTitle: 'No Kick Channels Subscribed',
    emptyDesc: 'Add a Kick creator to notify your Discord server whenever they go live.',
    addBtn: 'Add Kick Channel',
    color: '#53fc18',
    activeBg: '#122411',
    activeBorder: '#53fc18',
    btnBg: '#22c55e',
  },
  {
    id: 'Twitch',
    label: 'Twitch',
    subTitle: 'Twitch Stream Subscriptions',
    emptyTitle: 'No Twitch Channels Subscribed',
    emptyDesc: 'Add a Twitch streamer to post live alerts and custom embeds automatically.',
    addBtn: 'Add Twitch Channel',
    color: '#a855f7',
    activeBg: '#1e132b',
    activeBorder: '#a855f7',
    btnBg: '#9333ea',
  },
  {
    id: 'Instagram',
    label: 'Instagram',
    subTitle: 'Instagram Feed Subscriptions',
    emptyTitle: 'No Instagram Accounts Subscribed',
    emptyDesc: 'Add an Instagram handle to automatically share new posts and reels with your server.',
    addBtn: 'Add Instagram Account',
    color: '#ec4899',
    activeBg: '#281320',
    activeBorder: '#ec4899',
    btnBg: '#db2777',
  },
];

export const NotificationsModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const [platform, setPlatform] = useState<'YouTube' | 'Kick' | 'Twitch' | 'Instagram'>('YouTube');
  const [addOpen, setAddOpen] = useState(false);
  const [account, setAccount] = useState('');
  const [channelId, setChannelId] = useState('');
  const [pingRoleId, setPingRoleId] = useState('');
  const [message, setMessage] = useState('{account} just posted something new!');

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const meta = NOTIFICATION_PLATFORMS.find((p) => p.id === platform) || NOTIFICATION_PLATFORMS[0];
  const filteredSubs = config.notifications.filter((n) => n.platform === platform);
  const uniqueDestinations = new Set(config.notifications.map((n) => n.channelId).filter(Boolean)).size;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account.trim()) {
      onToast('error', 'Please enter a channel name or handle.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      notifications: [
        ...p.notifications,
        {
          id: `ntf-${Date.now()}`,
          platform,
          account: account.trim(),
          channelId: channelId || textChannels[0]?.id || '',
          pingRoleId,
          message: message.trim() || '{account} just went live!',
          enabled: true,
        },
      ],
    }));
    setAccount('');
    setAddOpen(false);
    onToast('success', `Subscribed to ${platform} account "${account.trim()}".`);
  };

  const renderPlatformIcon = (id: string, color: string) => {
    if (id === 'YouTube') return <Youtube className="w-3.5 h-3.5" style={{ color }} />;
    if (id === 'Kick') return <Zap className="w-3.5 h-3.5" style={{ color }} />;
    if (id === 'Twitch') return <Video className="w-3.5 h-3.5" style={{ color }} />;
    return <ImageIcon className="w-3.5 h-3.5" style={{ color }} />;
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <SectionCard className="p-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <Bell className="w-5 h-5 text-[#ff4d52]" />
          <h2 className="text-[19px] font-extrabold text-white">Notifications System</h2>
        </div>
        <p className="text-[13px] text-[#8a8a95]">
          Manage automated notification feeds, subscriptions, and target channels across platforms.
        </p>
      </SectionCard>

      {/* Platform Filter Pills — ALL 100% FREE & UNLOCKED (No Lock Icons!) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {NOTIFICATION_PLATFORMS.map((p) => {
          const active = platform === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlatform(p.id)}
              className="h-9 px-4 rounded-lg text-xs font-extrabold inline-flex items-center gap-2 border cursor-pointer transition-all"
              style={
                active
                  ? { backgroundColor: p.activeBg, borderColor: p.activeBorder, color: p.color }
                  : { backgroundColor: '#121218', borderColor: '#23232f', color: p.color }
              }
            >
              {renderPlatformIcon(p.id, p.color)}
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Active Subscriptions
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-white tabular-nums">
            {config.notifications.length}
          </p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Discord Destinations
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-[#2f81f7] tabular-nums">
            {uniqueDestinations}
          </p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            WebSub
          </p>
          <p className="mt-2 text-[15px] font-extrabold text-[#22c55e]">Active</p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Delivery Engine
          </p>
          <p className="mt-2 text-[15px] font-extrabold text-[#22c55e] inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]" /> Operational
          </p>
        </SectionCard>
      </div>

      {/* Subscriptions Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-extrabold text-white">{meta.subTitle}</h3>
            <p className="text-xs text-[#7c7c8c] mt-0.5">
              Monitored {meta.label} channels and their server notification destinations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="h-9 px-4 rounded-lg text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
            style={{ backgroundColor: meta.btnBg }}
          >
            <Plus className="w-3.5 h-3.5" /> {meta.addBtn}
          </button>
        </div>

        {filteredSubs.length === 0 ? (
          <SectionCard className="px-6 py-14 flex flex-col items-center justify-center text-center border-dashed border-[#24242f]">
            <div
              className="w-11 h-8 rounded-lg flex items-center justify-center mb-3"
              style={{ backgroundColor: meta.activeBg, border: `1px solid ${meta.activeBorder}55` }}
            >
              {renderPlatformIcon(meta.id, meta.color)}
            </div>
            <p className="text-[14.5px] font-extrabold text-white">{meta.emptyTitle}</p>
            <p className="text-xs text-[#7c7c8c] mt-1 max-w-md">{meta.emptyDesc}</p>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="mt-5 h-9 px-5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
              style={{ backgroundColor: meta.btnBg }}
            >
              <Plus className="w-3.5 h-3.5" /> {meta.addBtn}
            </button>
          </SectionCard>
        ) : (
          <div className="space-y-2.5">
            {filteredSubs.map((sub) => (
              <SectionCard
                key={sub.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: meta.activeBg }}
                  >
                    {renderPlatformIcon(meta.id, meta.color)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{sub.account}</p>
                    <p className="text-xs text-[#808090] truncate">
                      Channel: #{guild.channels.find((c) => c.id === sub.channelId)?.name || 'general'} ·{' '}
                      {sub.message}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <ToggleSwitch
                    checked={sub.enabled}
                    onChange={(v) =>
                      onUpdate((p) => ({
                        ...p,
                        notifications: p.notifications.map((x) =>
                          x.id === sub.id ? { ...x, enabled: v } : x
                        ),
                      }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        notifications: p.notifications.filter((x) => x.id !== sub.id),
                      }))
                    }
                    className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </SectionCard>
            ))}
          </div>
        )}
      </div>

      {/* Add Notification Subscription Modal */}
      <Modal open={addOpen} title={meta.addBtn} onClose={() => setAddOpen(false)}>
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a98] mb-1.5">
              {meta.label} Channel / Handle
            </label>
            <input
              type="text"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder={`e.g. @${meta.label.toLowerCase()}creator`}
              className="w-full h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a98] mb-1.5">
                Destination Channel
              </label>
              <select
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs"
              >
                <option value="">Default text channel</option>
                {textChannels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a98] mb-1.5">
                Ping Role (Optional)
              </label>
              <select
                value={pingRoleId}
                onChange={(e) => setPingRoleId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs"
              >
                <option value="">No ping</option>
                {guild.roles.map((r) => <option key={r.id} value={r.id}>@{r.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold tracking-[0.09em] uppercase text-[#8a8a98] mb-1.5">
              Alert Message
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg text-white text-xs font-bold cursor-pointer"
              style={{ backgroundColor: meta.btnBg }}
            >
              Subscribe
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const RoleSyncModule: React.FC<AdvProps> = ({ guild, config, onUpdate, onToast }) => {
  const [senderName, setSenderName] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});

  const rs = config.roleSyncState || { senders: [], receivers: [], activity: [] };
  const senders = rs.senders || [];
  const receivers = rs.receivers || [];
  const activity = rs.activity || [];
  const activeConnections = receivers.filter((r) => r.status === 'connected').length;
  const failedOps = activity.filter((a) => a.type === 'error').length;

  const generateCode = () => {
    const part = () => Math.random().toString(36).slice(2, 6).toUpperCase();
    return `ZN-${part()}-${part()}`;
  };

  const addActivity = (type: 'info' | 'success' | 'error', message: string) => ({
    id: `rsa-${Date.now()}`,
    type,
    message,
    timestamp: new Date().toISOString(),
  });

  const handleCreateSender = () => {
    const name = senderName.trim();
    if (!name) {
      onToast('error', 'Enter a Sender module name.');
      return;
    }
    const code = generateCode();
    onUpdate((p) => ({
      ...p,
      roleSyncState: {
        senders: [
          {
            id: `snd-${Date.now()}`,
            name,
            connectionCode: code,
            monitoredRoleIds: [],
            connectedCount: 0,
            createdAt: new Date().toISOString(),
          },
          ...(p.roleSyncState?.senders || []),
        ],
        receivers: p.roleSyncState?.receivers || [],
        activity: [
          addActivity('success', `Created Sender module "${name}" with code ${code}.`),
          ...(p.roleSyncState?.activity || []),
        ].slice(0, 30),
      },
    }));
    setSenderName('');
    onToast('success', `Created Sender "${name}". Code: ${code}`);
  };

  const handleCreateReceiver = () => {
    const name = receiverName.trim();
    if (!name) {
      onToast('error', 'Enter a Receiver module name.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      roleSyncState: {
        senders: p.roleSyncState?.senders || [],
        receivers: [
          {
            id: `rcv-${Date.now()}`,
            name,
            connectedCode: '',
            status: 'disconnected',
            mappings: [],
            createdAt: new Date().toISOString(),
          },
          ...(p.roleSyncState?.receivers || []),
        ],
        activity: [
          addActivity('info', `Created Receiver module "${name}".`),
          ...(p.roleSyncState?.activity || []),
        ].slice(0, 30),
      },
    }));
    setReceiverName('');
    onToast('success', `Created Receiver "${name}".`);
  };

  const connectReceiver = (id: string) => {
    const code = (codeInputs[id] || '').trim().toUpperCase();
    if (!code) {
      onToast('error', 'Paste a connection code first.');
      return;
    }
    onUpdate((p) => ({
      ...p,
      roleSyncState: {
        senders: (p.roleSyncState?.senders || []).map((s) =>
          s.connectionCode === code ? { ...s, connectedCount: s.connectedCount + 1 } : s
        ),
        receivers: (p.roleSyncState?.receivers || []).map((r) =>
          r.id === id ? { ...r, connectedCode: code, status: 'connected' } : r
        ),
        activity: [
          addActivity('success', `Connected Receiver to Sender code ${code}.`),
          ...(p.roleSyncState?.activity || []),
        ].slice(0, 30),
      },
    }));
    onToast('success', `Connected using code ${code}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-extrabold text-white">Role Sync</h2>
          <p className="text-[13px] text-[#8a8a95] mt-0.5">
            Cross-server role synchronization. Connect Sender and Receiver servers securely using one-time connection codes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToast('info', 'Refreshed Role Sync status.')}
          className="h-9 px-4 rounded-lg bg-[#14141b] hover:bg-[#1e1e28] border border-[#252532] text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Sender Modules
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-white tabular-nums">{senders.length}</p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Receiver Modules
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-white tabular-nums">{receivers.length}</p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Active Connections
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-[#22c55e] tabular-nums">{activeConnections}</p>
        </SectionCard>
        <SectionCard className="px-5 py-4">
          <p className="text-[10px] font-bold tracking-[0.09em] uppercase text-[#888894]">
            Failed Operations (Recent)
          </p>
          <p className="mt-2 text-[22px] font-extrabold text-[#ff4d52] tabular-nums">{failedOps}</p>
        </SectionCard>
      </div>

      {/* Sender Modules */}
      <SectionCard className="p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-extrabold text-white">Sender Modules (Source of Truth)</h3>
            <p className="text-xs text-[#808090] mt-0.5">
              Monitor roles in this server and generate connection codes for Receiver servers.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateSender()}
              placeholder="New Sender name..."
              className="w-56 h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateSender}
              className="h-10 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Create Sender
            </button>
          </div>
        </div>

        {senders.length === 0 ? (
          <div className="rounded-xl bg-[#09090c] border border-[#1d1d26] px-5 py-4 text-xs text-[#7c7c8c]">
            No Sender modules created in this server yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {senders.map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-[#0b0b0f] border border-[#1f1f2a] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-bold text-white text-sm">{s.name}</p>
                  <p className="text-[#808090] mt-0.5">
                    Connection Code:{' '}
                    <span className="font-mono text-[#ff6b70] font-bold">{s.connectionCode}</span> ·{' '}
                    {s.connectedCount} receiver(s) linked
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await copyToClipboard(s.connectionCode);
                        onToast('success', `Copied code ${s.connectionCode}`);
                      } catch (error) {
                        onToast('error', error instanceof Error ? error.message : 'Could not copy the connection code.');
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-[#16161f] hover:bg-[#222230] border border-[#2a2a38] text-zinc-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy Code
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        roleSyncState: {
                          ...p.roleSyncState,
                          senders: (p.roleSyncState?.senders || []).filter((x) => x.id !== s.id),
                        },
                      }))
                    }
                    className="p-1.5 text-zinc-400 hover:text-[#ff4d52] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Receiver Modules */}
      <SectionCard className="p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-extrabold text-white">Receiver Modules (Destination)</h3>
            <p className="text-xs text-[#808090] mt-0.5">
              Connect to a Sender server via connection code and map incoming source roles to this server&apos;s roles.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateReceiver()}
              placeholder="New Receiver name..."
              className="w-56 h-10 px-3.5 rounded-lg bg-[#09090c] border border-[#22222b] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateReceiver}
              className="h-10 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Create Receiver
            </button>
          </div>
        </div>

        {receivers.length === 0 ? (
          <div className="rounded-xl bg-[#09090c] border border-[#1d1d26] px-5 py-4 text-xs text-[#7c7c8c]">
            No Receiver modules created in this server yet.
          </div>
        ) : (
          <div className="space-y-3">
            {receivers.map((r) => (
              <div
                key={r.id}
                className="rounded-xl bg-[#0b0b0f] border border-[#1f1f2a] p-4 space-y-3 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-white text-sm">{r.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                        r.status === 'connected'
                          ? 'bg-[#0e2618] text-[#22c55e]'
                          : 'bg-[#1c1c26] text-[#9898a8]'
                      }`}
                    >
                      {r.status === 'connected' ? `Connected · ${r.connectedCode}` : 'Disconnected'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        roleSyncState: {
                          ...p.roleSyncState,
                          receivers: (p.roleSyncState?.receivers || []).filter((x) => x.id !== r.id),
                        },
                      }))
                    }
                    className="text-zinc-400 hover:text-[#ff4d52] cursor-pointer self-end sm:self-auto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {r.status !== 'connected' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={codeInputs[r.id] || ''}
                      onChange={(e) => setCodeInputs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder="Paste connection code (e.g. ZN-XXXX-XXXX)..."
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-[#09090c] border border-[#22222b] text-white font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => connectReceiver(r.id)}
                      className="h-9 px-4 rounded-lg bg-[#22c55e] hover:bg-[#16a34a] text-white font-bold cursor-pointer"
                    >
                      Connect
                    </button>
                  </div>
                )}
                {r.status === 'connected' && (
                  <p className="text-[#808090]">
                    Syncing into {guild.roles.length} available server roles.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Recent Role Sync Activity */}
      <SectionCard className="p-6 space-y-3">
        <h3 className="text-[16px] font-extrabold text-white">Recent Role Sync Activity</h3>
        {activity.length === 0 ? (
          <p className="text-xs text-[#7c7c8c]">No Role Sync activity recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {activity.map((a) => (
              <div
                key={a.id}
                className="rounded-lg bg-[#0b0b0f] border border-[#1d1d26] px-4 py-2.5 flex items-center justify-between text-xs"
              >
                <span className={a.type === 'error' ? 'text-[#ff6b70]' : a.type === 'success' ? 'text-[#4ade80]' : 'text-zinc-200'}>
                  {a.message}
                </span>
                <span className="font-mono text-[#70707f] text-[10px]">
                  {new Date(a.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
};

