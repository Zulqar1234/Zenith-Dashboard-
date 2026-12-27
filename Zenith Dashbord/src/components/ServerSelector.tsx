import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  Database,
  LogOut,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import type { GuildSummary, UserProfile } from '../types/zenith';
import { UserMenu } from './UiPrimitives';
import { ServerEmblem, ZenithLogo } from './ZenithLogo';

interface ServerSelectorProps {
  user: UserProfile;
  guilds: GuildSummary[];
  refreshing: boolean;
  onRefresh: () => void;
  onSelectGuild: (guildId: string) => void;
  onInviteGuild: (guildName?: string) => void;
  onOpenPremium: () => void;
  onLogout: () => void;
  onBackHome: () => void;
}

export const ServerSelector: React.FC<ServerSelectorProps> = ({
  user,
  guilds,
  refreshing,
  onRefresh,
  onSelectGuild,
  onInviteGuild,
  onOpenPremium,
  onLogout,
  onBackHome,
}) => {
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<'members' | 'alpha' | 'online'>('members');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const { available, invitable } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filterFn = (g: GuildSummary) => !q || g.name.toLowerCase().includes(q);
    const sortFn = (a: GuildSummary, b: GuildSummary) => {
      if (sortMode === 'alpha') return a.name.localeCompare(b.name);
      if (sortMode === 'online') return b.onlineCount - a.onlineCount;
      return b.memberCount - a.memberCount;
    };
    return {
      available: guilds.filter((g) => g.hasBot && filterFn(g)).sort(sortFn),
      invitable: guilds
        .filter((g) => !g.hasBot && (g.owner || g.admin) && filterFn(g))
        .sort(sortFn),
    };
  }, [guilds, search, sortMode]);

  const sortLabel =
    sortMode === 'alpha'
      ? 'Sort Alphabetically'
      : sortMode === 'online'
        ? 'Sort by Online Count'
        : 'Sort by Member Count';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0a0a0c] text-white flex">
      {/* Left Sidebar */}
      <aside className="hidden md:flex flex-col w-[250px] shrink-0 bg-[#101013] border-r border-[#1c1c23] fixed inset-y-0 left-0 z-30">
        <button
          type="button"
          onClick={onBackHome}
          className="px-6 pt-7 pb-8 flex items-center gap-3.5 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-[#0e0e13] border border-white/10 zenith-icon-glow flex items-center justify-center shrink-0">
            <ZenithLogo size={28} />
          </div>
          <span className="text-[20px] font-extrabold tracking-tight text-white">Zenith</span>
        </button>

        <nav className="px-[27px] flex flex-col gap-[10px]">
          <div
            aria-current="page"
            className="w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl nav-active-burgundy text-[15px] font-bold text-white"
          >
            <Database className="w-5 h-5 text-white" />
            Select Server
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-12 flex items-center gap-3 px-3.5 py-3.5 rounded-xl text-[15px] font-medium text-[#9e9ea9] hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            Logout
          </button>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:ml-[250px] min-h-screen flex flex-col min-w-0">
        {/* Top bar user pill */}
        <div className="px-4 sm:px-6 xl:px-10 pt-6 pb-2 flex items-center justify-between md:justify-end gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="flex md:hidden items-center gap-2.5 cursor-pointer"
          >
            <ZenithLogo size={26} />
            <span className="font-extrabold text-lg">Zenith</span>
          </button>
          <UserMenu
            user={user}
            showSelectServer={false}
            onOpenPremium={onOpenPremium}
            onLogout={onLogout}
          />
        </div>

        <main className="flex-1 w-full min-w-0 px-4 sm:px-6 xl:px-10 pt-10 pb-20">
          {/* Kicker + Heading */}
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#241013] border border-[#4a1c22] text-[10px] font-extrabold tracking-[0.12em] uppercase text-[#ff585d]">
              Select Server
            </span>
            <h1 className="mt-4 text-[34px] sm:text-[42px] font-extrabold tracking-[-0.025em] leading-tight text-white">
              Welcome back, <span className="text-[#ff4d52]">{user.username}</span>
            </h1>
          </div>

          {/* Recommended Setup Alert */}
          <div className="mt-7 rounded-2xl bg-[#190d0f] border border-[#4e1b21] px-5 py-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-[#2a1216] border border-[#5a2027] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#ff5358]" />
            </div>
            <div>
              <p className="text-[12px] font-extrabold tracking-[0.06em] uppercase text-white">
                Recommended Setup
              </p>
              <p className="text-[13.5px] text-[#c3a9ac] mt-0.5">
                You having the <strong className="text-[#ff5358] font-bold">Administrator</strong> permission is highly recommended for best experience.
              </p>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="mt-7 bg-[#111115] border border-[#1d1d24] rounded-2xl p-3 flex flex-wrap items-center gap-3">
            {/* Sort dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSortMenuOpen((v) => !v)}
                className="h-10 px-4 rounded-xl bg-[#211114] border border-[#5a2228] text-white text-[13px] font-semibold inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4 text-[#ff6065]" />
                {sortLabel}
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              </button>
              {sortMenuOpen && (
                <div className="absolute left-0 mt-2 w-52 rounded-xl bg-[#15151a] border border-[#2a2a35] shadow-2xl p-1.5 z-30">
                  {[
                    { id: 'members' as const, label: 'Sort by Member Count' },
                    { id: 'alpha' as const, label: 'Sort Alphabetically' },
                    { id: 'online' as const, label: 'Sort by Online Count' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortMode(opt.id);
                        setSortMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg text-[13px] font-medium cursor-pointer ${
                        sortMode === opt.id
                          ? 'bg-[#281317] text-white'
                          : 'text-zinc-300 hover:bg-[#1f1f27]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSortMode(sortMode === 'alpha' ? 'members' : 'alpha')}
              className={`h-10 px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                sortMode === 'alpha'
                  ? 'bg-[#1c1c23] border-[#383846] text-white'
                  : 'bg-[#15151a] border-[#25252f] text-zinc-300 hover:text-white hover:bg-[#1b1b22]'
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Sort Alphabetically
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="h-10 px-4 rounded-xl bg-[#241114] hover:bg-[#2f1519] border border-[#562026] text-[#ff5a5f] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Servers
            </button>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#7d7d88] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search for a server..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#0d0d11] border border-[#22222b] focus:border-[#ff4d52]/60 focus:outline-none text-[13px] text-white placeholder:text-[#6f6f7a]"
              />
            </div>
          </div>

          {/* Available Servers Section */}
          <section className="mt-10">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2.5 text-[#8d8d98]">
                <Shield className="w-4.5 h-4.5" />
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#1a1a22] border border-[#2b2b35] text-xs font-bold text-zinc-200 tabular-nums">
                  {available.length}
                </span>
                <h2 className="text-[19px] font-extrabold text-white tracking-tight">
                  Your Available Servers
                </h2>
              </div>
            </div>

            {available.length === 0 ? (
              <div className="rounded-2xl bg-[#111115] border border-[#1d1d24] p-12 text-center text-[#8a8a95] text-sm">
                {search ? `No servers match “${search}”.` : 'No available servers were found.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {available.map((guild) => (
                  <button
                    key={guild.id}
                    type="button"
                    onClick={() => onSelectGuild(guild.id)}
                    className="group bg-[#101014] hover:bg-[#141419] border border-[#1c1c23] hover:border-[#ff4d52]/55 rounded-2xl px-5 py-8 flex flex-col items-center text-center transition-all duration-150 cursor-pointer"
                  >
                    <div className="transition-transform duration-150 group-hover:scale-105">
                      <ServerEmblem
                        iconKey={guild.iconKey}
                        iconUrl={guild.iconUrl}
                        name={guild.name}
                        size="md"
                      />
                    </div>
                    <h3 className="mt-4 text-[14.5px] font-extrabold text-white w-full truncate">
                      {guild.name}
                    </h3>
                    <span className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#18181f] border border-[#262630] text-[11px] font-semibold text-[#9e9ea9] tabular-nums">
                      <Users className="w-3 h-3" />
                      {guild.memberCount} Members
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Add Bot to Other Servers Section */}
          <section className="mt-14 pt-10 border-t border-[#18181f]">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2.5 text-[#8d8d98]">
                <PlusCircle className="w-4.5 h-4.5" />
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#1a1a22] border border-[#2b2b35] text-xs font-bold text-zinc-200 tabular-nums">
                  {invitable.length}
                </span>
                <h2 className="text-[19px] font-extrabold text-white tracking-tight">
                  Add Bot to Other Servers
                </h2>
              </div>
            </div>

            {invitable.length === 0 ? (
              <div className="rounded-2xl bg-[#111115] border border-[#1d1d24] p-12 text-center text-[#8a8a95] text-sm">
                {search ? `No servers match “${search}”.` : 'No other servers are available to invite.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {invitable.map((guild) => (
                  <button
                    key={guild.id}
                    type="button"
                    onClick={() => onInviteGuild(guild.name)}
                    className="group bg-[#101014] hover:bg-[#141419] border border-[#1c1c23] hover:border-[#ff4d52]/55 rounded-2xl px-5 py-8 flex flex-col items-center text-center transition-all duration-150 cursor-pointer"
                  >
                    <div className="transition-transform duration-150 group-hover:scale-105">
                      <ServerEmblem
                        iconKey={guild.iconKey}
                        iconUrl={guild.iconUrl}
                        name={guild.name}
                        size="md"
                      />
                    </div>
                    <h3 className="mt-4 text-[14.5px] font-extrabold text-white w-full truncate">
                      {guild.name}
                    </h3>
                    <span className="mt-1.5 text-[12px] font-medium text-[#8a8a96]">
                      Ready to Invite
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
};
