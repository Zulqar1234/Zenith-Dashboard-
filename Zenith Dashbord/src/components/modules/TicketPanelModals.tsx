import React, { useState } from 'react';
import { Plus, Smile, Trash2, X } from 'lucide-react';
import type {
  GuildConfig,
  GuildSummary,
  TicketPanel,
} from '../../types/zenith';
import { MultiChipSelect, ToggleSwitch } from '../UiPrimitives';

export type TicketTileId =
  | 'general'
  | 'category'
  | 'ticket'
  | 'moderator'
  | 'permissions'
  | 'buttons'
  | 'messages'
  | 'escalate'
  | 'panel'
  | 'command'
  | 'dropdown'
  | 'thread'
  | 'questions'
  | 'transcript'
  | 'logging'
  | 'automation'
  | 'limits'
  | 'claiming';

interface TicketPanelModalProps {
  tile: TicketTileId | null;
  panel: TicketPanel | null;
  allPanels: TicketPanel[];
  guild: GuildSummary;
  config: GuildConfig;
  onClose: () => void;
  onPatch: (panelId: string, patch: Partial<TicketPanel>) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const EMOJI_SET = ['🎫', '💬', '🛡️', '⚠️', '📌', '✨', '🔥', '🎮', '🛠️', '❓', '📝', '🔒'];
const TICKET_VARS = ['{ticket_number}', '{ticket_owner}', '{ticket_owner_name}', '{panel_name}', '{server}', '{staff_mention}'];

const darkSelect =
  'w-full h-11 px-3.5 rounded-xl bg-[#070709] border border-[#23232d] text-white text-[13px] font-semibold focus:border-[#ff4d52]/65 focus:outline-none';
const darkInput =
  'w-full h-10 px-3.5 rounded-xl bg-[#070709] border border-[#23232d] text-white text-[13px] focus:border-[#ff4d52]/65 focus:outline-none';
const lblCls =
  'block text-[10.5px] font-extrabold tracking-[0.06em] uppercase text-[#a6a6b6] mb-1.5';

const StatusRow: React.FC<{
  label: string;
  sub?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, sub, checked, onChange }) => (
  <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between gap-3">
    <div className="min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[13px] font-bold text-white">{label}</span>
        <span
          className={`text-[10px] font-extrabold tracking-wider uppercase ${
            checked ? 'text-[#22c55e]' : 'text-[#ef4444]'
          }`}
        >
          {checked ? 'ACTIVE' : 'INACTIVE'}
        </span>
      </div>
      {sub && <p className="text-[11px] text-[#7c7c8c] mt-0.5 leading-snug">{sub}</p>}
    </div>
    <ToggleSwitch checked={checked} onChange={onChange} label={label} />
  </div>
);

const EmojiInput: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}> = ({ value, onChange, placeholder }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${darkInput} pr-10`}
      />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1a1a23] inline-flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
        aria-label="Insert emoji"
      >
        <Smile className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 z-50 p-2 rounded-xl bg-[#131319] border border-[#282834] shadow-xl flex flex-wrap gap-1 w-48">
          {EMOJI_SET.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onChange(`${value}${em}`);
                setOpen(false);
              }}
              className="w-7 h-7 rounded hover:bg-[#22222f] text-sm cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const TicketPanelModal: React.FC<TicketPanelModalProps> = ({
  tile,
  panel,
  allPanels,
  guild,
  config,
  onClose,
  onPatch,
  onToast,
}) => {
  const [varPickerKey, setVarPickerKey] = useState<string | null>(null);
  const [emojiMsgOpen, setEmojiMsgOpen] = useState<string | null>(null);
  const [attachCondOpen, setAttachCondOpen] = useState(false);

  if (!tile || !panel) return null;

  const textChannels = guild.channels.filter((c) => c.type === 'text');
  const categories = guild.channels.filter((c) => c.type === 'category');
  const roleOpts = guild.roles.map((r) => ({ id: r.id, label: r.name, color: r.color }));
  const catOpts = categories.map((c) => ({ id: c.id, label: c.name }));
  const otherPanels = allPanels.filter((p) => p.id !== panel.id);
  const savedTemplates = config.savedTemplates || [];
  const condBlocks = config.tickets.global.conditionBlocks || [];

  const patch = (next: Partial<TicketPanel>) => onPatch(panel.id, next);

  const applyAndClose = (msg: string) => {
    onToast('success', msg);
    onClose();
  };

  let modalTitle = '';
  let modalSubtitle = '';
  let modalWidth = 'max-w-[440px]';

  switch (tile) {
    case 'general': modalTitle = 'Menu > General'; break;
    case 'category': modalTitle = 'Support & Overrides Configuration'; modalWidth = 'max-w-[480px]'; break;
    case 'ticket': modalTitle = 'Menu > Ticket'; modalWidth = 'max-w-[460px]'; break;
    case 'moderator': modalTitle = 'Menu > Moderator'; break;
    case 'permissions': modalTitle = 'Permissions & Styles Options'; modalWidth = 'max-w-[480px]'; break;
    case 'buttons': modalTitle = 'Menu > Buttons'; break;
    case 'messages': modalTitle = 'Custom Messages Config'; modalWidth = 'max-w-[500px]'; break;
    case 'escalate': modalTitle = 'Menu > Escalation'; break;
    case 'panel': modalTitle = 'Panel Message Builder'; modalWidth = 'max-w-[740px]'; break;
    case 'command': modalTitle = 'Command Style'; break;
    case 'dropdown': modalTitle = 'DropDown Style'; break;
    case 'thread':
      modalTitle = 'Thread Ticket Style';
      modalSubtitle = 'Configure how thread-based tickets behave when they are created and closed.';
      break;
    case 'questions':
      modalTitle = 'Ticket Questions';
      modalSubtitle = 'Build the opening question form shown to users before a ticket is created.';
      modalWidth = 'max-w-[720px]';
      break;
    case 'transcript': modalTitle = 'Transcript Options'; break;
    case 'logging': modalTitle = 'Logging Channel Settings'; modalWidth = 'max-w-[460px]'; break;
    case 'automation': modalTitle = 'Menu > Automation'; break;
    case 'limits': modalTitle = 'Ticket Limits'; break;
    case 'claiming': modalTitle = 'Menu > Claiming'; break;
  }

  const logItems: Array<[string, string]> = [
    ['opened', 'Opened Tickets Log Channel'],
    ['closed', 'Closed Tickets Log Channel'],
    ['claim', 'Claim Log Channel'],
    ['rename', 'Rename Log Channel'],
    ['addMember', 'Add Member Log Channel'],
    ['removeMember', 'Remove Member Log Channel'],
    ['escalate', 'Escalate Log Channel'],
    ['deescalate', 'De-escalate Log Channel'],
    ['shiftCategory', 'Shift Category Log Channel'],
    ['delete', 'Delete Log Channel'],
  ];

  const renderCustomMessageBlock = (
    label: string,
    modeKey: 'customTicketMsgMode' | 'closeConfirmMsgMode' | 'adminThreadMsgMode',
    textKey: 'customTicketMsgText' | 'closeConfirmMsgText' | 'adminThreadMsgText',
    tplKey: 'customTicketMsgTemplateId' | 'closeConfirmMsgTemplateId' | 'adminThreadMsgTemplateId',
    defaultOptLabel: string
  ) => {
    const mode = panel[modeKey] || 'default';
    return (
      <div className="space-y-2.5">
        <div className="grid grid-cols-[120px_1fr] gap-3 items-center">
          <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#b4b4c4] leading-tight">
            {label}
          </span>
          <select
            value={mode}
            onChange={(e) => patch({ [modeKey]: e.target.value as 'default' | 'custom' | 'template' })}
            className={`${darkSelect} h-10`}
          >
            <option value="default">{defaultOptLabel}</option>
            <option value="custom">Custom Message</option>
            <option value="template">Message Builder Template</option>
          </select>
        </div>

        {mode === 'custom' && (
          <div className="rounded-xl bg-[#070709] border border-[#23232d] p-2.5 space-y-2">
            <div className="flex items-center justify-end gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setVarPickerKey(varPickerKey === modeKey ? null : modeKey)}
                  className="h-6 px-2.5 rounded bg-[#14141b] border border-[#282834] text-[10.5px] font-bold text-zinc-200 cursor-pointer"
                >
                  Add Variable...
                </button>
                {varPickerKey === modeKey && (
                  <div className="absolute right-0 mt-1 z-50 w-44 rounded-lg bg-[#14141c] border border-[#2c2c3a] p-1 shadow-xl">
                    {TICKET_VARS.map((tv) => (
                      <button
                        key={tv}
                        type="button"
                        onClick={() => {
                          patch({ [textKey]: `${panel[textKey] || ''}${tv}` });
                          setVarPickerKey(null);
                        }}
                        className="w-full text-left px-2 py-1.5 rounded text-[11px] font-mono text-[#ff7b7f] hover:bg-[#221417] cursor-pointer"
                      >
                        {tv}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEmojiMsgOpen(emojiMsgOpen === modeKey ? null : modeKey)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <Smile className="w-4 h-4" />
              </button>
            </div>
            {emojiMsgOpen === modeKey && (
              <div className="flex flex-wrap gap-1 pb-1">
                {EMOJI_SET.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      patch({ [textKey]: `${panel[textKey] || ''}${em}` });
                      setEmojiMsgOpen(null);
                    }}
                    className="w-7 h-7 rounded hover:bg-[#1e1e28] cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
            <textarea
              rows={2}
              value={panel[textKey] || ''}
              onChange={(e) => patch({ [textKey]: e.target.value })}
              placeholder={`Add your custom ${label.toLowerCase()} here...`}
              className="w-full bg-transparent text-xs text-white focus:outline-none resize-y"
            />
          </div>
        )}

        {mode === 'template' && (
          <select
            value={panel[tplKey] || ''}
            onChange={(e) => patch({ [tplKey]: e.target.value })}
            className={`${darkSelect} h-10`}
          >
            <option value="">-- No template selected --</option>
            {savedTemplates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`w-full ${modalWidth} bg-[#111115] border border-[#24242d] rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-[#1c1c25]">
          <div>
            <h2 className="text-[16px] font-extrabold text-white">{modalTitle}</h2>
            {modalSubtitle && <p className="text-xs text-[#8a8a9c] mt-1">{modalSubtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1e1e26] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-4">
          {/* 1. GENERAL */}
          {tile === 'general' && (
            <>
              <div>
                <label className={lblCls}>Support Team Roles</label>
                <MultiChipSelect
                  placeholder="Select support roles..."
                  options={roleOpts}
                  selected={panel.supportRoleIds || []}
                  onChange={(next) => patch({ supportRoleIds: next })}
                />
              </div>
              <div>
                <label className={lblCls}>Additional Roles</label>
                <MultiChipSelect
                  placeholder="Select additional roles..."
                  options={roleOpts}
                  selected={panel.additionalRoleIds || []}
                  onChange={(next) => patch({ additionalRoleIds: next })}
                />
              </div>
              <div className="space-y-2.5">
                <StatusRow label="Two step Close" checked={panel.twoStepClose ?? true} onChange={(v) => patch({ twoStepClose: v })} />
                <StatusRow label="Two step Ticket" checked={panel.twoStepTicket ?? false} onChange={(v) => patch({ twoStepTicket: v })} />
                <StatusRow label="Auto Pin Ticket" checked={panel.autoPinTicket ?? false} onChange={(v) => patch({ autoPinTicket: v })} />
                <StatusRow label="Ping Creator" checked={panel.pingCreator ?? true} onChange={(v) => patch({ pingCreator: v })} />
                <StatusRow label="Ping Role" checked={panel.pingRole ?? true} onChange={(v) => patch({ pingRole: v })} />
                <StatusRow label="Ping Additional Role" checked={panel.pingAdditionalRole ?? false} onChange={(v) => patch({ pingAdditionalRole: v })} />
              </div>
              <div>
                <label className={lblCls}>Ticket Padding</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => patch({ ticketPadding: Math.max(1, (panel.ticketPadding ?? 4) - 1) })}
                    className="w-10 h-10 rounded-xl bg-[#181820] hover:bg-[#22222d] border border-[#2a2a36] text-white font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={panel.ticketPadding ?? 4}
                    onChange={(e) => patch({ ticketPadding: Math.max(1, Math.min(8, Number(e.target.value) || 4)) })}
                    className="flex-1 h-10 rounded-xl bg-[#070709] border border-[#23232d] text-center text-white font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => patch({ ticketPadding: Math.min(8, (panel.ticketPadding ?? 4) + 1) })}
                    className="w-10 h-10 rounded-xl bg-[#181820] hover:bg-[#22222d] border border-[#2a2a36] text-white font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button type="button" onClick={onClose} className="h-10 rounded-xl bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="button" onClick={() => applyAndClose('Applied general options.')} className="h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                  Apply General Options
                </button>
              </div>
            </>
          )}

          {/* 2. CATEGORY */}
          {tile === 'category' && (
            <>
              <div className="grid grid-cols-[120px_1fr] gap-3 items-center">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#b4b4c4] leading-tight">
                  Custom Category Overrides
                </span>
                <select
                  value={panel.categoryOverrideMode || 'default'}
                  onChange={(e) => patch({ categoryOverrideMode: e.target.value as 'default' | 'custom' })}
                  className={darkSelect}
                >
                  <option value="default">Use Panel Defaults</option>
                  <option value="custom">Custom Overrides</option>
                </select>
              </div>
              {(panel.categoryOverrideMode || 'default') === 'custom' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className={lblCls}>Open Tickets Category</label>
                    <select
                      value={panel.openCategoryId}
                      onChange={(e) => patch({ openCategoryId: e.target.value })}
                      className={darkSelect}
                    >
                      <option value="">No Category / Root</option>
                      {catOpts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={lblCls}>Closed Tickets Category</label>
                    <select
                      value={panel.closedCategoryId}
                      onChange={(e) => patch({ closedCategoryId: e.target.value })}
                      className={darkSelect}
                    >
                      <option value="">No Category / Root</option>
                      {catOpts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div className="h-px bg-[#1e1e28]" />

              <div className="grid grid-cols-[120px_1fr] gap-3 items-center">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#b4b4c4]">
                  Custom Pings
                </span>
                <select
                  value={panel.pingOverrideMode || 'default'}
                  onChange={(e) => patch({ pingOverrideMode: e.target.value as 'default' | 'custom' })}
                  className={darkSelect}
                >
                  <option value="default">Use Panel Defaults</option>
                  <option value="custom">Custom Pings</option>
                </select>
              </div>
              {(panel.pingOverrideMode || 'default') === 'custom' && (
                <StatusRow
                  label="Use ticket roles as ping roles"
                  checked={panel.useTicketRolesAsPing ?? true}
                  onChange={(v) => patch({ useTicketRolesAsPing: v })}
                />
              )}
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button type="button" onClick={onClose} className="h-10 rounded-xl bg-[#1a1a22] text-zinc-200 text-xs font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="button" onClick={() => applyAndClose('Applied support & overrides.')} className="h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                  Apply Support &amp; Naming
                </button>
              </div>
            </>
          )}

          {/* 3. TICKET */}
          {tile === 'ticket' && (
            <>
              <div>
                <label className={lblCls}>Ticket Opened Channel Name</label>
                <input
                  value={panel.ticketNameFormat || 'ticket-{TICKET_NUMBER}'}
                  onChange={(e) => patch({ ticketNameFormat: e.target.value })}
                  className={darkInput}
                />
              </div>
              <div>
                <label className={lblCls}>Ticket Claimed Channel Name</label>
                <input
                  value={panel.claimedNameFormat || 'claimed-{TICKET_NUMBER}-by-{STAFF_USERNAME}'}
                  onChange={(e) => patch({ claimedNameFormat: e.target.value })}
                  className={darkInput}
                />
              </div>
              <div>
                <label className={lblCls}>Ticket Closed Channel Name</label>
                <input
                  value={panel.closedNameFormat || 'closed-{TICKET_NUMBER}'}
                  onChange={(e) => patch({ closedNameFormat: e.target.value })}
                  className={darkInput}
                />
              </div>

              <div className="rounded-xl bg-[#140d10] border border-[#4a1e24] p-4 space-y-3">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#ff5a5f]">
                  Ticket Opened Roles (Triggered on Open)
                </p>
                <div>
                  <label className={lblCls}>Roles to Add to Ticket Owner</label>
                  <MultiChipSelect placeholder="Select roles to add..." options={roleOpts} selected={panel.openAddRoleIds || []} onChange={(n) => patch({ openAddRoleIds: n })} />
                </div>
                <div>
                  <label className={lblCls}>Roles to Remove from Ticket Owner</label>
                  <MultiChipSelect placeholder="Select roles to remove..." options={roleOpts} selected={panel.openRemoveRoleIds || []} onChange={(n) => patch({ openRemoveRoleIds: n })} />
                </div>
              </div>

              <div className="rounded-xl bg-[#140d10] border border-[#4a1e24] p-4 space-y-3">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#ff5a5f]">
                  Ticket Closed Roles (Triggered on Close)
                </p>
                <div>
                  <label className={lblCls}>Roles to Add to Ticket Owner</label>
                  <MultiChipSelect placeholder="Select roles to add..." options={roleOpts} selected={panel.closeAddRoleIds || []} onChange={(n) => patch({ closeAddRoleIds: n })} />
                </div>
                <div>
                  <label className={lblCls}>Roles to Remove from Ticket Owner</label>
                  <MultiChipSelect placeholder="Select roles to remove..." options={roleOpts} selected={panel.closeRemoveRoleIds || []} onChange={(n) => patch({ closeRemoveRoleIds: n })} />
                </div>
              </div>

              <div className="rounded-xl bg-[#101014] border border-[#23232c] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-bold text-white">Attach a private thread to each ticket</p>
                    <p className="text-[11px] text-[#7c7c8c] mt-1 leading-relaxed">
                      * Make sure Zenith has permission &quot;Create Private Threads&quot;<br />
                      * Make sure Zenith has permission &quot;Send Messages in Threads&quot;<br />
                      * Threads are NOT saved in transcripts.
                    </p>
                  </div>
                  <ToggleSwitch checked={Boolean(panel.attachPrivateThread)} onChange={(v) => patch({ attachPrivateThread: v })} />
                </div>
                {panel.attachPrivateThread && (
                  <div className="space-y-3 pt-2 border-t border-[#1e1e28]">
                    <div>
                      <label className={lblCls}>Private Thread Name</label>
                      <EmojiInput value={panel.privateThreadName || 'Private'} onChange={(v) => patch({ privateThreadName: v })} placeholder="Private" />
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span>Add support team roles</span>
                      <ToggleSwitch checked={panel.threadAddSupportRoles ?? true} onChange={(v) => patch({ threadAddSupportRoles: v })} />
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span>Add additional roles</span>
                      <ToggleSwitch checked={Boolean(panel.threadAddAdditionalRoles)} onChange={(v) => patch({ threadAddAdditionalRoles: v })} />
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span>Can non-mods invite users?</span>
                      <ToggleSwitch checked={Boolean(panel.threadNonModsInvite)} onChange={(v) => patch({ threadNonModsInvite: v })} />
                    </div>
                  </div>
                )}
              </div>

              <button type="button" onClick={() => applyAndClose('Applied ticket configuration.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply Ticket Configuration
              </button>
            </>
          )}

          {/* 4. MODERATOR */}
          {tile === 'moderator' && (
            <>
              <div className="space-y-2.5">
                <StatusRow label="Show Close Button in Ticket" checked={panel.allowCloseButton} onChange={(v) => patch({ allowCloseButton: v })} />
                <StatusRow label="Show Claim Button in Ticket" checked={panel.allowClaimButton} onChange={(v) => patch({ allowClaimButton: v })} />
                <StatusRow label="Show Staff Controls Button" checked={panel.showStaffControlsButton ?? true} onChange={(v) => patch({ showStaffControlsButton: v })} />
                <StatusRow label="Can non-staff close ticket?" checked={Boolean(panel.nonStaffCanClose)} onChange={(v) => patch({ nonStaffCanClose: v })} />
                <StatusRow label="Is close request required?" checked={Boolean(panel.closeRequestRequired)} onChange={(v) => patch({ closeRequestRequired: v })} />
              </div>
              <button type="button" onClick={() => applyAndClose('Applied moderator options.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 5. PERMISSIONS */}
          {tile === 'permissions' && (
            <>
              <div className="space-y-3">
                <div className="grid grid-cols-[110px_1fr] gap-3 items-center">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#b4b4c4]">Required Roles</span>
                  <select
                    value={panel.requiredRolesMode || 'default'}
                    onChange={(e) => patch({ requiredRolesMode: e.target.value as 'default' | 'custom' })}
                    className={darkSelect}
                  >
                    <option value="default">Use Panel Defaults</option>
                    <option value="custom">Custom Roles</option>
                  </select>
                </div>
                {(panel.requiredRolesMode || 'default') === 'custom' && (
                  <MultiChipSelect placeholder="Select required roles..." options={roleOpts} selected={panel.requiredRoleIds || []} onChange={(n) => patch({ requiredRoleIds: n })} />
                )}

                <div className="grid grid-cols-[110px_1fr] gap-3 items-center">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#b4b4c4]">Blocked Roles</span>
                  <select
                    value={panel.blockedRolesMode || 'default'}
                    onChange={(e) => patch({ blockedRolesMode: e.target.value as 'default' | 'custom' })}
                    className={darkSelect}
                  >
                    <option value="default">Use Panel Defaults</option>
                    <option value="custom">Custom Roles</option>
                  </select>
                </div>
                {(panel.blockedRolesMode || 'default') === 'custom' && (
                  <MultiChipSelect placeholder="Select blocked roles..." options={roleOpts} selected={panel.blockedRoleIds || []} onChange={(n) => patch({ blockedRoleIds: n })} />
                )}
              </div>

              <div>
                <label className={lblCls}>Option Status</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['enabled', 'disabled'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => patch({ panelStatus: st })}
                      className={`h-10 rounded-xl border text-xs font-bold capitalize cursor-pointer ${
                        (panel.panelStatus || 'enabled') === st
                          ? 'bg-[#191922] border-[#3d3d50] text-white'
                          : 'bg-[#09090d] border-[#1f1f2a] text-[#808090]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <button type="button" onClick={() => applyAndClose('Applied permissions & styles.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply Permissions &amp; Styles
              </button>
            </>
          )}

          {/* 6. BUTTONS */}
          {tile === 'buttons' && (
            <>
              <div>
                <label className={lblCls}>Button Label Text</label>
                <EmojiInput value={panel.buttonLabel} onChange={(v) => patch({ buttonLabel: v })} placeholder="Create Ticket" />
              </div>
              <div>
                <label className={lblCls}>Button Emoji</label>
                <EmojiInput value={panel.buttonEmoji} onChange={(v) => patch({ buttonEmoji: v })} placeholder="🎫" />
              </div>
              <div>
                <label className={lblCls}>Button Color Style</label>
                <select
                  value={panel.buttonStyle}
                  onChange={(e) => patch({ buttonStyle: e.target.value as TicketPanel['buttonStyle'] })}
                  className={darkSelect}
                >
                  <option value="Primary">Blue (Primary)</option>
                  <option value="Secondary">Grey (Secondary)</option>
                  <option value="Success">Green (Success)</option>
                  <option value="Danger">Red (Danger)</option>
                </select>
              </div>
              <button type="button" onClick={() => applyAndClose('Applied button styling.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 7. MESSAGES */}
          {tile === 'messages' && (
            <>
              {renderCustomMessageBlock('Custom Ticket Message', 'customTicketMsgMode', 'customTicketMsgText', 'customTicketMsgTemplateId', 'Use Panel Defaults')}
              <div className="h-px bg-[#1e1e28]" />
              {renderCustomMessageBlock('Close Confirmation Ask', 'closeConfirmMsgMode', 'closeConfirmMsgText', 'closeConfirmMsgTemplateId', 'Use Panel Default')}
              <div className="h-px bg-[#1e1e28]" />
              {renderCustomMessageBlock('Admin Thread Message', 'adminThreadMsgMode', 'adminThreadMsgText', 'adminThreadMsgTemplateId', 'Use Panel Defaults')}
              <button type="button" onClick={() => applyAndClose('Applied custom messages.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply Custom Messages
              </button>
            </>
          )}

          {/* 8. ESCALATE */}
          {tile === 'escalate' && (
            <>
              <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Enable Escalation Actions</span>
                <ToggleSwitch checked={Boolean(panel.escalationEnabled)} onChange={(v) => patch({ escalationEnabled: v })} />
              </div>
              <div>
                <label className={lblCls}>Escalation Support Role</label>
                <select value={panel.escalationRoleId} onChange={(e) => patch({ escalationRoleId: e.target.value })} className={darkSelect}>
                  <option value="">No Role</option>
                  {roleOpts.map((r) => <option key={r.id} value={r.id}>@{r.label}</option>)}
                </select>
              </div>
              <div>
                <label className={lblCls}>Escalation Category Override</label>
                <select value={panel.escalationCategoryId} onChange={(e) => patch({ escalationCategoryId: e.target.value })} className={darkSelect}>
                  <option value="">No Category Override</option>
                  {catOpts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <button type="button" onClick={() => applyAndClose('Applied escalation options.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 9. PANEL MESSAGE BUILDER */}
          {tile === 'panel' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-4">
                <div className="space-y-3">
                  <div>
                    <label className={lblCls}>Message Content Mode</label>
                    <select
                      value={panel.panelContentMode || 'plain'}
                      onChange={(e) => patch({ panelContentMode: e.target.value as 'plain' | 'template' | 'combined' })}
                      className={darkSelect}
                    >
                      <option value="plain">Plain Text Only</option>
                      <option value="template">Template Only</option>
                      <option value="combined">Plain + Template Combined</option>
                    </select>
                  </div>

                  {(panel.panelContentMode || 'plain') !== 'template' && (
                    <div>
                      <label className={lblCls}>Message Content</label>
                      <textarea
                        rows={4}
                        value={panel.panelPlainMessage ?? 'Need help? Click the button below to open a ticket!'}
                        onChange={(e) => patch({ panelPlainMessage: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#070709] border border-[#23232d] text-white text-xs focus:border-[#ff4d52]/65 focus:outline-none"
                      />
                    </div>
                  )}

                  {(panel.panelContentMode || 'plain') !== 'plain' && (
                    <div>
                      <label className={lblCls}>Select Saved Template</label>
                      <select
                        value={panel.panelTemplateId || ''}
                        onChange={(e) => patch({ panelTemplateId: e.target.value })}
                        className={darkSelect}
                      >
                        <option value="">-- No template selected --</option>
                        {savedTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-[#0d0d12] border border-[#23232e] p-4 space-y-3">
                  <div>
                    <p className="text-[13px] font-bold text-white">Combined Panel Message</p>
                    <p className="text-[11px] text-[#7c7c8c] mt-0.5 leading-snug">
                      Send one polished panel message that can open this panel by itself or bundle extra panels into the same message.
                    </p>
                  </div>
                  <div>
                    <label className={lblCls}>Include Additional Panels</label>
                    <MultiChipSelect
                      placeholder="Select panel links..."
                      options={otherPanels.map((op) => ({ id: op.id, label: op.name }))}
                      selected={panel.includedPanelIds || []}
                      onChange={(next) => patch({ includedPanelIds: next })}
                    />
                  </div>
                  <div className="rounded-lg bg-[#09090d] border border-[#1d1d26] p-3 text-[11px] text-[#808090] leading-snug">
                    Buttons mode sends one button per included panel.<br />
                    Dropdown mode sends one menu with all included panel options.
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => applyAndClose('Applied panel message configuration.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 10. COMMAND STYLE */}
          {tile === 'command' && (
            <>
              <StatusRow
                label="Enable Panel Command Alias"
                checked={panel.commandEnabled}
                onChange={(v) => patch({ commandEnabled: v })}
              />
              {panel.commandEnabled && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={lblCls}>Command Alias</label>
                      <EmojiInput value={panel.commandName || 'support'} onChange={(v) => patch({ commandName: v })} placeholder="support" />
                    </div>
                    <div>
                      <label className={lblCls}>Short Description</label>
                      <EmojiInput value={panel.commandShortDesc || 'Open a support'} onChange={(v) => patch({ commandShortDesc: v })} placeholder="Open a support" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[13px] font-bold text-white">Delete The Trigger Message</p>
                      <p className="text-[11px] text-[#7c7c8c]">Keeps the channel clean after a user opens a ticket with the alias.</p>
                    </div>
                    <ToggleSwitch checked={Boolean(panel.deleteCommandTrigger)} onChange={(v) => patch({ deleteCommandTrigger: v })} />
                  </div>
                </div>
              )}
              <button type="button" onClick={() => applyAndClose('Applied command style.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 11. DROPDOWN STYLE */}
          {tile === 'dropdown' && (
            <>
              <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Enable Select Menu Dropdown Mode</span>
                <ToggleSwitch checked={panel.dropdownEnabled} onChange={(v) => patch({ dropdownEnabled: v })} />
              </div>
              <div>
                <label className={lblCls}>Select Placeholder Text</label>
                <EmojiInput
                  value={panel.dropdownPlaceholder || 'Select a ticket category to open...'}
                  onChange={(v) => patch({ dropdownPlaceholder: v })}
                  placeholder="Select a ticket category to open..."
                />
              </div>
              <button type="button" onClick={() => applyAndClose('Applied dropdown style.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 12. THREAD STYLE */}
          {tile === 'thread' && (
            <>
              <StatusRow
                label="Enable Thread-Based Ticket Style"
                sub="Turn this on to use thread-based ticket channels for this panel."
                checked={panel.threadStyleEnabled}
                onChange={(v) => patch({ threadStyleEnabled: v })}
              />
              {panel.threadStyleEnabled && (
                <div className="space-y-3">
                  <div>
                    <label className={lblCls}>Open Ticket In Channel</label>
                    <select
                      value={panel.threadOpenChannelId || ''}
                      onChange={(e) => patch({ threadOpenChannelId: e.target.value })}
                      className={darkSelect}
                    >
                      <option value="">Use the panel channel</option>
                      {textChannels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
                    </select>
                    <p className="text-[11px] text-[#7c7c8c] mt-1">If left empty, the thread is created in the same channel where the ticket panel is sent.</p>
                  </div>
                  <div>
                    <label className={lblCls}>Close Method</label>
                    <select
                      value={panel.threadCloseMethod || 'delete'}
                      onChange={(e) => patch({ threadCloseMethod: e.target.value as 'delete' | 'archive' })}
                      className={darkSelect}
                    >
                      <option value="archive">Archive Thread</option>
                      <option value="delete">Delete Thread</option>
                    </select>
                  </div>
                </div>
              )}
              <button type="button" onClick={() => applyAndClose('Applied thread ticket style.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 13. TICKET QUESTIONS */}
          {tile === 'questions' && (
            <>
              <StatusRow
                label="Enable Ticket Questions"
                sub="Turn this on to collect info before the ticket is opened."
                checked={panel.questionsEnabled}
                onChange={(v) => patch({ questionsEnabled: v })}
              />
              {panel.questionsEnabled && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#0d0d12] border border-[#23232e] p-4 space-y-3">
                    <div>
                      <p className="text-[13px] font-bold text-white">Open Option Text</p>
                      <p className="text-[11px] text-[#7c7c8c]">These labels are shown on the ticket button/dropdown entry used to open the form.</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={lblCls}>Option Button Label</label>
                        <EmojiInput value={panel.questionOpenLabel ?? panel.buttonLabel ?? 'Create Ticket'} onChange={(v) => patch({ questionOpenLabel: v })} />
                      </div>
                      <div>
                        <label className={lblCls}>Option Description (Select Menus)</label>
                        <EmojiInput value={panel.questionOpenDescription || ''} onChange={(v) => patch({ questionOpenDescription: v })} placeholder="e.g. Open this if you need help with the server..." />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0d0d12] border border-[#23232e] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-bold text-white">Question Builder</p>
                        <p className="text-[11px] text-[#7c7c8c]">Add up to 5 questions. Each one becomes a polished modal field in the ticket form.</p>
                      </div>
                      <button
                        type="button"
                        disabled={panel.questions.length >= 5}
                        onClick={() =>
                          patch({
                            questions: [
                              ...panel.questions,
                              { id: `tq-${Date.now()}`, label: 'How can we help?', placeholder: 'Describe your issue...', style: 'paragraph', required: true },
                            ],
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-[#191922] hover:bg-[#232330] border border-[#2c2c3a] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Question
                      </button>
                    </div>

                    {panel.questions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#262634] py-5 text-center text-xs text-[#7c7c8c]">
                        No questions defined. Click &quot;Add Question&quot; above.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {panel.questions.map((q) => (
                          <div key={q.id} className="rounded-lg bg-[#08080c] border border-[#20202b] p-3 grid grid-cols-1 sm:grid-cols-[1fr_1fr_110px_auto_auto] gap-2 items-center">
                            <input
                              value={q.label}
                              onChange={(e) => patch({ questions: panel.questions.map((x) => (x.id === q.id ? { ...x, label: e.target.value } : x)) })}
                              placeholder="Question label"
                              className={darkInput}
                            />
                            <input
                              value={q.placeholder}
                              onChange={(e) => patch({ questions: panel.questions.map((x) => (x.id === q.id ? { ...x, placeholder: e.target.value } : x)) })}
                              placeholder="Placeholder"
                              className={darkInput}
                            />
                            <select
                              value={q.style}
                              onChange={(e) => patch({ questions: panel.questions.map((x) => (x.id === q.id ? { ...x, style: e.target.value as 'short' | 'paragraph' } : x)) })}
                              className={`${darkSelect} h-10`}
                            >
                              <option value="short">Short</option>
                              <option value="paragraph">Paragraph</option>
                            </select>
                            <label className="inline-flex items-center gap-1 text-[11px] text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={q.required}
                                onChange={(e) => patch({ questions: panel.questions.map((x) => (x.id === q.id ? { ...x, required: e.target.checked } : x)) })}
                                className="accent-[#ff4d52]"
                              />
                              Req
                            </label>
                            <button
                              type="button"
                              onClick={() => patch({ questions: panel.questions.filter((x) => x.id !== q.id) })}
                              className="w-8 h-8 rounded-lg bg-[#231215] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#0d0d12] border border-[#23232e] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-bold text-white">Ticket Creation Condition Blocks</p>
                        <p className="text-[11px] text-[#7c7c8c]">Execute condition blocks in order when a user clicks to open this ticket.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachCondOpen((v) => !v)}
                        className="h-8 px-3 rounded-lg bg-[#191922] hover:bg-[#232330] border border-[#2c2c3a] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Attach Block
                      </button>
                    </div>
                    {attachCondOpen && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {condBlocks.length === 0 ? (
                          <span className="text-[11px] text-[#7c7c8c]">Create blocks first inside Global Settings → Universal Condition Builder.</span>
                        ) : (
                          condBlocks.map((cb) => {
                            const attached = (panel.attachedConditionBlockIds || []).includes(cb.id);
                            return (
                              <button
                                key={cb.id}
                                type="button"
                                onClick={() => {
                                  const curr = panel.attachedConditionBlockIds || [];
                                  patch({
                                    attachedConditionBlockIds: attached ? curr.filter((x) => x !== cb.id) : [...curr, cb.id],
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                  attached ? 'bg-[#10261b] border-[#1f5e3b] text-[#4ade80]' : 'bg-[#16161f] border-[#292938] text-zinc-300'
                                }`}
                              >
                                {cb.name}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                    {(panel.attachedConditionBlockIds || []).length === 0 && (
                      <p className="text-[11px] text-[#707080]">No condition blocks attached to this panel.</p>
                    )}
                  </div>
                </div>
              )}
              <button type="button" onClick={() => applyAndClose('Applied ticket questions.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply Ticket Questions
              </button>
            </>
          )}

          {/* 14. TRANSCRIPT */}
          {tile === 'transcript' && (
            <>
              <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Save Transcripts on Close</span>
                <ToggleSwitch checked={panel.transcriptEnabled} onChange={(v) => patch({ transcriptEnabled: v })} />
              </div>
              <div>
                <label className={lblCls}>Send Transcripts To</label>
                <select value={panel.transcriptChannelId} onChange={(e) => patch({ transcriptChannelId: e.target.value })} className={darkSelect}>
                  <option value="">Use Global Closed Logs Channel</option>
                  {textChannels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
                </select>
              </div>
              <div>
                <label className={lblCls}>Roles Allowed to View Transcript</label>
                <MultiChipSelect
                  placeholder="Select allowed transcript roles..."
                  options={roleOpts}
                  selected={panel.transcriptAllowedRoleIds || []}
                  onChange={(n) => patch({ transcriptAllowedRoleIds: n })}
                />
              </div>
              <button type="button" onClick={() => applyAndClose('Applied transcript options.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 15. LOGGING */}
          {tile === 'logging' && (
            <>
              <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between">
                <span className="text-[13px] font-bold text-white">Enable Ticket Logs</span>
                <ToggleSwitch checked={panel.ticketLogsEnabled ?? false} onChange={(v) => patch({ ticketLogsEnabled: v })} />
              </div>
              <div className="space-y-2.5">
                {logItems.map(([key, label]) => (
                  <div key={key}>
                    <label className={lblCls}>{label}</label>
                    <select
                      value={(panel.logOverrides || {})[key] || ''}
                      onChange={(e) => patch({ logOverrides: { ...(panel.logOverrides || {}), [key]: e.target.value } })}
                      className={`${darkSelect} h-10`}
                    >
                      <option value="">Use Global {label}</option>
                      {textChannels.map((c) => <option key={c.id} value={c.id}># {c.name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => applyAndClose('Applied logging channel settings.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 16. AUTOMATION */}
          {tile === 'automation' && (
            <>
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[13px] font-bold text-white">Auto-Claim Ticket on first Staff message</span>
                  <ToggleSwitch checked={Boolean(panel.autoClaimOnFirstStaffMsg)} onChange={(v) => patch({ autoClaimOnFirstStaffMsg: v })} />
                </div>
                <div className="rounded-xl bg-[#101014] border border-[#23232c] px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[13px] font-bold text-white">Auto-Rename Ticket to claimed format</span>
                  <ToggleSwitch checked={Boolean(panel.autoRenameToClaimed)} onChange={(v) => patch({ autoRenameToClaimed: v })} />
                </div>
              </div>
              <button type="button" onClick={() => applyAndClose('Applied automation options.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 17. LIMITS */}
          {tile === 'limits' && (
            <>
              <div>
                <label className={lblCls}>Maximum Active Open Tickets Per Member</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={panel.maxTicketsPerUser || 3}
                  onChange={(e) => patch({ maxTicketsPerUser: Math.max(1, Math.min(25, Number(e.target.value) || 1)) })}
                  className={darkInput}
                />
              </div>
              <button type="button" onClick={() => applyAndClose('Applied ticket limits.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}

          {/* 18. CLAIMING */}
          {tile === 'claiming' && (
            <>
              <div>
                <label className={lblCls}>Ticket Claiming Mode</label>
                <select
                  value={panel.claimingModeOverride || 'global'}
                  onChange={(e) => patch({ claimingModeOverride: e.target.value })}
                  className={darkSelect}
                >
                  <option value="global">Use Global Claiming Mode</option>
                  <option value="read-only">Enabled - Read-Only for Others</option>
                  <option value="hidden">Enabled - Hidden for Others</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <button type="button" onClick={() => applyAndClose('Applied claiming options.')} className="w-full h-10 rounded-xl bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold cursor-pointer">
                Apply
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
