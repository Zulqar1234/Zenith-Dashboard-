import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart2,
  Bell,
  ClipboardList,
  Crown,
  FileText,
  Hand,
  History,
  Images,
  Languages,
  Lightbulb,
  LineChart,
  List,
  LogOut,
  MailOpen,
  Menu,
  Mic,
  Music2,
  Network,
  Reply,
  Settings,
  Shield,
  Terminal,
  Ticket,
  TrendingUp,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import type { DashboardTab, GuildSummary, UserProfile } from '../types/zenith';
import { GuildBanner, UnsavedChangesBar, UserMenu } from './UiPrimitives';
import { ZenithLogo } from './ZenithLogo';

interface NavItem {
  id: DashboardTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  gold?: boolean;
}

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'custom-bot', label: 'Custom Bot', icon: Crown, gold: true },
  { id: 'general', label: 'General', icon: Settings },
  { id: 'automod', label: 'Automod', icon: Shield },
  { id: 'logging', label: 'Logging', icon: FileText },
  { id: 'commands', label: 'Commands', icon: Terminal },
  { id: 'leveling', label: 'Leveling', icon: LineChart },
  { id: 'channels', label: 'Channels', icon: List },
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'autoresponder', label: 'Autoresponder', icon: Reply },
  { id: 'suggestions', label: 'Suggestions', icon: Lightbulb },
  { id: 'translator', label: 'Translator', icon: Languages },
  { id: 'modlogs', label: 'Modlogs', icon: History },
  { id: 'auto-role', label: 'Auto Role', icon: UserPlus },
  { id: 'media-channels', label: 'Media Channels', icon: Images },
  { id: 'welcomer', label: 'Welcomer', icon: Hand },
  { id: 'stats-tracker', label: 'Stats Tracker', icon: BarChart2 },
  { id: 'events', label: 'Events & Tournaments', icon: Trophy },
  { id: 'ticket-system', label: 'Ticket System', icon: Ticket },
  { id: 'temp-voice', label: 'Temp Voice', icon: Mic },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'role-sync', label: 'Role Sync', icon: Network },
  { id: 'message-builder', label: 'Message Builder', icon: MailOpen },
  { id: 'audit-logs', label: 'Audit Logs', icon: ClipboardList },
];

interface DashboardShellProps {
  user: UserProfile;
  guild: GuildSummary;
  activeTab: DashboardTab;
  dirty: boolean;
  dirtyMessage?: string;
  saving: boolean;
  refreshing: boolean;
  onChangeTab: (tab: DashboardTab) => void;
  onBackToServers: () => void;
  onBackHome: () => void;
  onRefresh: () => void;
  onReset: () => void;
  onSave: () => void;
  onOpenPremium: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  user,
  guild,
  activeTab,
  dirty,
  dirtyMessage,
  saving,
  refreshing,
  onChangeTab,
  onBackToServers,
  onBackHome,
  onRefresh,
  onReset,
  onSave,
  onOpenPremium,
  onLogout,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = Boolean(guild.admin || guild.owner);
  const visibleSidebarItems = isAdmin
    ? SIDEBAR_ITEMS
    : SIDEBAR_ITEMS.filter((item) => item.id === 'overview' || item.id === 'music');

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <button
        type="button"
        onClick={() => {
          setMobileOpen(false);
          onBackHome();
        }}
        className="px-6 pt-7 pb-7 flex items-center gap-3.5 text-left shrink-0 cursor-pointer"
      >
        <div className="w-10 h-10 rounded-xl bg-[#0e0e13] border border-white/10 zenith-icon-glow flex items-center justify-center shrink-0">
          <ZenithLogo size={28} />
        </div>
        <span className="text-[20px] font-extrabold tracking-tight text-white">Zenith</span>
      </button>

      <div className="flex-1 overflow-y-auto sidebar-scroll px-[27px] pb-6 flex flex-col gap-[10px]">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onBackToServers();
          }}
          className="w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl text-[15px] font-medium text-[#9f9faa] hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5 shrink-0" />
          <span className="min-w-0 text-left">Server List</span>
        </button>

        {visibleSidebarItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          if (item.gold) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onChangeTab(item.id);
                }}
                className={`custom-bot-arc w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl text-[15px] font-bold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-amber-400/12 text-[#facc15]'
                    : 'text-[#facc15] hover:bg-amber-400/[0.07]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0 drop-shadow-[0_0_8px_rgba(250,204,21,0.55)]" />
                <span className="min-w-0 text-left leading-tight">{item.label}</span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onChangeTab(item.id);
              }}
              className={`w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl text-[15px] transition-colors cursor-pointer ${
                isActive
                  ? 'nav-active-burgundy font-bold text-white'
                  : 'font-medium text-[#9e9ea9] nav-hover-burgundy'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : ''}`} />
              <span className="min-w-0 text-left leading-tight">{item.label}</span>
            </button>
          );
        })}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onLogout();
            }}
            className="w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl text-[15px] font-medium text-[#9e9ea9] hover:text-[#ff5a5f] hover:bg-[#221215] transition-colors cursor-pointer"
          >
            <LogOut className="w-5 h-5 shrink-0" />
            <span className="min-w-0 text-left">Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0a0a0c] text-white flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex flex-col w-[250px] shrink-0 bg-[#101013] border-r border-[#1c1c23] fixed inset-y-0 left-0 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[min(250px,calc(100vw-1rem))] bg-[#101013] border-r border-[#1c1c23] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Region */}
      <div className="flex-1 lg:ml-[250px] min-h-screen flex flex-col min-w-0">
        {/* Top User Pill Row */}
        <header className="px-4 sm:px-6 xl:px-10 pt-5 pb-3 flex items-center justify-between lg:justify-end gap-4 sticky top-0 z-20 bg-[#0a0a0c]/88 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#131318] border border-[#23232c] text-zinc-200 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="w-4 h-4" />
            <span className="text-xs font-semibold">Menu</span>
          </button>

          <UserMenu
            user={user}
            onSelectServer={onBackToServers}
            onOpenPremium={onOpenPremium}
            onLogout={onLogout}
          />
        </header>

        <main className="flex-1 w-full min-w-0 px-4 sm:px-6 xl:px-10 pt-2 pb-28 space-y-[30px]">
          <GuildBanner guild={guild} onRefresh={onRefresh} refreshing={refreshing} />
          <div className="dashboard-module-content min-w-0">{children}</div>
        </main>
      </div>

      <UnsavedChangesBar
        visible={dirty}
        saving={saving}
        message={dirtyMessage}
        onReset={onReset}
        onSave={onSave}
      />
    </div>
  );
};
