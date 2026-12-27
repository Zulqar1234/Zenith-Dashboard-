import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crown,
  Info,
  LayoutGrid,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react';
import type { GuildSummary, UserProfile } from '../types/zenith';
import { copyToClipboard } from '../lib/clipboard';
import { ServerEmblem } from './ZenithLogo';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailedId, setCopyFailedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed top-4 right-5 z-[100] flex flex-col gap-2.5 max-w-[380px] w-[calc(100%-2.5rem)] pointer-events-none">
      {toasts.map((t) => {
        const isErr = t.type === 'error';
        const isOk = t.type === 'success';
        return (
          <div
            key={t.id}
            role="status"
            onClick={() => onDismiss(t.id)}
            className="pointer-events-auto relative overflow-hidden flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#111115]/95 border border-[#24242d] shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md text-[13px] font-semibold text-white cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {isErr ? (
                <AlertCircle className="w-4.5 h-4.5 text-white shrink-0 fill-white/15" />
              ) : isOk ? (
                <CheckCircle2 className="w-4.5 h-4.5 text-white shrink-0" />
              ) : (
                <Info className="w-4.5 h-4.5 text-zinc-200 shrink-0" />
              )}
              <span className="leading-snug truncate">{t.text}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  try {
                    await copyToClipboard(t.text);
                    setCopiedId(t.id);
                    setCopyFailedId(null);
                  } catch (error) {
                    setCopiedId(null);
                    setCopyFailedId(t.id);
                    setCopyError(error instanceof Error ? error.message : 'Could not copy notification.');
                  }
                  setTimeout(() => {
                    setCopiedId((current) => (current === t.id ? null : current));
                    setCopyFailedId((current) => (current === t.id ? null : current));
                    setCopyError(null);
                  }, 1400);
                }}
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                aria-label={copyFailedId === t.id ? `Copy failed: ${copyError}` : 'Copy notification'}
              >
                {copiedId === t.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : copyFailedId === t.id ? (
                  <AlertCircle className="w-3.5 h-3.5 text-[#ff4d52]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <span
              className={`absolute left-0 bottom-0 h-[3px] toast-progress-bar ${
                isErr ? 'bg-[#ff4d52]' : isOk ? 'bg-[#22c55e]' : 'bg-zinc-400'
              }`}
            />
          </div>
        );
      })}
    </div>
  );
};

export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label || 'Toggle setting'}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff4d52] ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    } ${checked ? 'bg-[#ff4d52]' : 'bg-[#272730]'}`}
  >
    <span
      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform duration-200 ${
        checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

export const SectionCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const compact =
    /(?:^|\s)(?:p|px|py)-[0-4](?:\s|$)/.test(className) ||
    className.includes('overflow-hidden');
  return (
    <div
      className={`section-card bg-[#111115] border border-[#1d1d24] rounded-[20px] transition-colors ${className}`}
      style={{
        borderRadius: 20,
        ...(compact ? {} : { padding: 'clamp(20px, 1.875vw, 36px)' }),
      }}
    >
      {children}
    </div>
  );
};

export const GuildBanner: React.FC<{
  guild: GuildSummary;
  onRefresh: () => void;
  refreshing?: boolean;
}> = ({ guild, onRefresh, refreshing }) => (
  <div className="bg-[#111115] border border-[#1d1d24] rounded-[20px] px-5 py-6 sm:px-7 xl:px-9 xl:min-h-[210px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
    <div className="flex items-center gap-5 min-w-0">
      <ServerEmblem
        iconKey={guild.iconKey}
        iconUrl={guild.iconUrl}
        name={guild.name}
        size="xl"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-[24px] sm:text-[30px] xl:text-[36px] font-extrabold tracking-tight text-white italic leading-tight truncate">
            {guild.name}
          </h1>
          <span
            className={`px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded border ${
              guild.tier === 'PREMIUM'
                ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                : 'bg-[#1a1a21] border-[#2c2c36] text-zinc-400'
            }`}
          >
            {guild.tier}
          </span>
        </div>
        <p className="text-sm text-[#8a8a95] mt-1">
          {guild.admin || guild.owner ? 'Administration Dashboard' : 'User Dashboard'}
        </p>
      </div>
    </div>
    <button
      type="button"
      onClick={onRefresh}
      disabled={refreshing}
      className="self-start sm:self-center inline-flex min-h-[42px] items-center gap-2 px-5 rounded-lg bg-[#1e1013] hover:bg-[#2a1418] border border-[#4a1d24] text-[#ff5a5f] text-[14px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      Refresh
    </button>
  </div>
);

export const UserMenu: React.FC<{
  user: UserProfile;
  onSelectServer?: () => void;
  showSelectServer?: boolean;
  onOpenPremium: () => void;
  onLogout: () => void;
}> = ({ user, onSelectServer, showSelectServer = true, onOpenPremium, onLogout }) => {
  const [open, setOpen] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full bg-[#121216]/95 border border-[#ff4d52]/40 hover:border-[#ff4d52]/75 transition-colors shadow-lg cursor-pointer"
      >
        {!imgErr ? (
          <img
            src={user.avatarUrl}
            alt={user.username}
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
            className="w-7 h-7 rounded-full object-cover border border-white/15"
          />
        ) : (
          <div className="w-7 h-7 rounded-full bg-[#ff4d52]/20 text-[#ff4d52] text-xs font-bold flex items-center justify-center">
            {user.username[0]?.toUpperCase()}
          </div>
        )}
        <span className="text-[13px] font-semibold text-white whitespace-nowrap">
          {user.username}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2.5 w-[240px] rounded-2xl bg-[#131317] border border-[#24242c] shadow-2xl overflow-hidden z-50">
          <div className="px-4 py-4 flex items-center gap-3 border-b border-[#1f1f27]">
            {!imgErr ? (
              <img
                src={user.avatarUrl}
                alt={user.username}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-[#ff4d52]/30"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#ff4d52]/20 text-[#ff4d52] font-bold flex items-center justify-center">
                {user.username[0]?.toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{user.username}</p>
              <p className="text-[11px] font-mono text-[#82828d] truncate">ID: {user.id}</p>
            </div>
          </div>
          <div className="p-2 flex flex-col gap-0.5">
            {showSelectServer && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelectServer?.();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-zinc-200 hover:bg-[#1c1c23] hover:text-white transition-colors cursor-pointer text-left"
              >
                <LayoutGrid className="w-4 h-4 text-zinc-400" />
                Select Server
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenPremium();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-zinc-200 hover:bg-[#1c1c23] hover:text-white transition-colors cursor-pointer text-left"
            >
              <Crown className="w-4 h-4 text-[#facc15]" />
              Premium
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[#ff5a5f] hover:bg-[#231215] transition-colors cursor-pointer text-left"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, title, subtitle, onClose, children, maxWidth = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} bg-[#121216] border border-[#24242d] rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-[#1f1f27] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">{title}</h2>
            {subtitle && <p className="text-xs text-[#8a8a95] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1d1d24] transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const UnsavedChangesBar: React.FC<{
  visible: boolean;
  saving: boolean;
  message?: string;
  onReset: () => void;
  onSave: () => void;
}> = ({ visible, saving, message = 'You have unsaved changes!', onReset, onSave }) => {
  if (!visible) return null;
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 lg:left-[calc(50%+116px)] z-50 w-[calc(100%-2rem)] max-w-[540px]">
      <div className="bg-[#141419]/95 backdrop-blur-xl border border-[#292933] rounded-2xl px-5 py-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.75)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="text-sm font-semibold text-white">{message}</span>
        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <button
            type="button"
            onClick={onReset}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#1d1d24] hover:bg-[#26262f] border border-[#2d2d38] text-[13px] font-semibold text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-[13px] font-bold text-white shadow-[0_0_20px_rgba(255,77,82,0.3)] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const MultiChipSelect: React.FC<{
  placeholder: string;
  options: { id: string; label: string; color?: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
}> = ({ placeholder, options, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((s) => s !== id));
    else onChange([...selected, id]);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#09090c] border border-[#22222b] hover:border-[#32323e] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
      >
        <div className="flex flex-wrap gap-1.5 min-w-0">
          {selected.length === 0 ? (
            <span className="text-[13px] text-zinc-400">{placeholder}</span>
          ) : (
            selected.map((id) => {
              const opt = options.find((o) => o.id === id);
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1a1a22] border border-[#2d2d39] text-xs font-medium text-white"
                >
                  {opt?.color && (
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: opt.color }} />
                  )}
                  {opt?.label || id}
                </span>
              );
            })
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full rounded-xl bg-[#141419] border border-[#272731] shadow-2xl max-h-56 overflow-y-auto p-1.5">
          {options.length === 0 ? (
            <div className="px-3 py-2 text-xs text-zinc-500">No items available</div>
          ) : (
            options.map((opt) => {
              const active = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggle(opt.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                    active ? 'bg-[#261417] text-white' : 'text-zinc-300 hover:bg-[#1e1e26]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {opt.color && (
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                    )}
                    {opt.label}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-[#ff4d52] shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
