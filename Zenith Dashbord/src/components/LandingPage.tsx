import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Menu,
  Music2,
  PieChart,
  Settings,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import type { BotStatus, ChangelogItem } from '../types/zenith';
import { Modal } from './UiPrimitives';
import { DiscordIcon, ZenithLogo } from './ZenithLogo';

interface LandingPageProps {
  stats: BotStatus | null;
  changelogs: ChangelogItem[];
  onOpenDashboard: () => void;
  onOpenChangelogs: () => void;
  onOpenInvite: () => void;
  onOpenPremium: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  stats,
  changelogs,
  onOpenDashboard,
  onOpenChangelogs,
  onOpenInvite,
  onOpenPremium,
}) => {
  const [infoModal, setInfoModal] = useState<'changelogs' | 'terms' | 'privacy' | 'support' | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = () => setMobileNavOpen(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0a0a0c] text-white flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 h-[72px] bg-[#0a0a0c]/92 backdrop-blur-md border-b border-white/[0.04]">
        <div className="max-w-[1600px] h-full mx-auto px-6 sm:px-10 flex items-center justify-between gap-6">
          <a
            href="/"
            className="flex items-center gap-3 shrink-0 group focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-[#101015] border border-white/10 flex items-center justify-center zenith-icon-glow">
              <ZenithLogo size={24} />
            </div>
            <span className="text-[19px] font-extrabold tracking-tight text-white">
              Zenith
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-[14px] font-medium text-[#b4b4bf]">
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#stats" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Stats
            </a>
            <button
              type="button"
              onClick={onOpenChangelogs}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Changelogs
            </button>
            <button
              type="button"
              onClick={onOpenInvite}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Invite
            </button>
            <button
              type="button"
              onClick={onOpenPremium}
              className="inline-flex items-center gap-1.5 text-[#facc15] hover:text-[#fde047] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              Premium
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="ml-1 px-5 py-2.5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[14px] font-bold shadow-[0_0_24px_rgba(255,77,82,0.28)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          {/* Mobile navigation */}
          <div className="relative flex lg:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              className="p-2 rounded-lg text-[#b4b4bf] hover:bg-white/5 cursor-pointer"
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-4 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              Dashboard
            </button>
            {mobileNavOpen && (
              <nav className="absolute right-0 top-full mt-3 w-52 rounded-xl border border-[#282832] bg-[#101015] p-2 shadow-2xl">
                <a href="#features" onClick={closeMobileNav} className="block rounded-lg px-3 py-2.5 text-sm text-[#b4b4bf] hover:bg-white/5 hover:text-white">
                  Features
                </a>
                <a href="#stats" onClick={closeMobileNav} className="block rounded-lg px-3 py-2.5 text-sm text-[#b4b4bf] hover:bg-white/5 hover:text-white">
                  Stats
                </a>
                <button type="button" onClick={() => { closeMobileNav(); onOpenChangelogs(); }} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-[#b4b4bf] hover:bg-white/5 hover:text-white cursor-pointer">
                  Changelogs
                </button>
                <button type="button" onClick={() => { closeMobileNav(); onOpenInvite(); }} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-[#b4b4bf] hover:bg-white/5 hover:text-white cursor-pointer">
                  Invite
                </button>
                <button type="button" onClick={() => { closeMobileNav(); onOpenPremium(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#facc15] hover:bg-white/5 cursor-pointer">
                  <Crown className="w-4 h-4" />
                  Premium
                </button>
              </nav>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main id="top" className="flex-1">
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute top-1/2 right-[18%] -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-[#ff4d52]/[0.07] blur-[120px]" />
          <div className="w-full max-w-[1600px] mx-auto px-6 sm:px-10 pt-20 sm:pt-24 lg:pt-[145px] pb-20 lg:pb-28">
            <div className="w-full min-w-0 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] 2xl:grid-cols-[1.1fr_0.9fr] gap-10 sm:gap-14 lg:gap-16 items-start">
              <div className="min-w-0 xl:pt-[15px]">
                <h1 className="text-[46px] sm:text-[60px] lg:text-[60px] xl:text-[68px] 2xl:text-[74px] font-extrabold tracking-[-0.03em] leading-[1.04] 2xl:leading-[80px] text-white text-balance">
                  The Ultimate Music
                  <br />
                  Experience
                  <br />
                  Zenith
                </h1>
                <p className="mt-6 text-[17px] sm:text-[18px] 2xl:text-[19px] leading-[1.6] text-[#9696a3] max-w-[490px]">
                  Elevate your Discord experience with the ultimate music system and advanced administrative tools.
                </p>
                <div className="mt-9 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onOpenInvite}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 2xl:w-[192px] 2xl:h-[55px] 2xl:justify-center 2xl:px-0 2xl:py-0 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-[15px] font-bold shadow-[0_0_28px_rgba(255,77,82,0.3)] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <DiscordIcon className="w-4.5 h-4.5" />
                    Invite Bot
                  </button>
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 2xl:w-[204px] 2xl:h-[55px] 2xl:justify-center 2xl:px-0 2xl:py-0 rounded-lg bg-[#16161b] hover:bg-[#1e1e25] border border-[#282832] text-white text-[15px] font-bold transition-all cursor-pointer whitespace-nowrap"
                  >
                    <PieChart className="w-4.5 h-4.5 text-white" />
                    Dashboard
                  </button>
                </div>
              </div>

              <div className="flex min-w-0 justify-center lg:justify-center">
                <div className="zenith-hero-float">
                  <div className="w-[240px] h-[240px] sm:w-[290px] sm:h-[290px] lg:w-[340px] lg:h-[340px] rounded-[55px] bg-[#0b0b0f] zenith-hero-glow flex items-center justify-center p-8 transition-transform duration-300 hover:scale-[1.02]">
                    <ZenithLogo size={185} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="py-24 sm:py-28 border-t border-white/[0.03]">
          <div className="max-w-[1600px] mx-auto px-6 sm:px-10">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="text-[40px] sm:text-[48px] font-extrabold tracking-[-0.025em] text-white">
                Features
              </h2>
              <p className="mt-4 text-[16px] text-[#8d8d9a]">
                Engineered for melody and built for total community protection.
              </p>
            </div>

            <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  icon: Music2,
                  title: 'Premium Music System',
                  body: 'Experience high-fidelity audio with support for all major sources, crystal-clear playback, and 24/7 reliability.',
                },
                {
                  icon: Shield,
                  title: 'Advanced Automod',
                  body: 'Sophisticated protection with granular enforcement: Mute, Kick, or Ban with precision-tuned detection thresholds.',
                },
                {
                  icon: Settings,
                  title: 'Interactive Dashboard',
                  body: 'Seamlessly manage your server through a high-end, intuitive control panel designed for total oversight.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    onClick={onOpenDashboard}
                    className="group bg-[#121216] border border-[#1e1e25] hover:border-[#ff4d52] hover:-translate-y-2.5 hover:shadow-[0_18px_42px_rgba(255,77,82,0.14)] rounded-[20px] px-8 py-12 text-center transition-all duration-300 ease-out cursor-pointer"
                  >
                    <div className="w-12 h-12 mx-auto flex items-center justify-center text-[#ff4d52] mb-6 transition-transform duration-300 ease-out group-hover:scale-110">
                      <Icon className="w-10 h-10" strokeWidth={2.2} />
                    </div>
                    <h3 className="text-[20px] font-bold text-white tracking-tight">
                      {feat.title}
                    </h3>
                    <p className="mt-3.5 text-[14px] leading-[1.65] text-[#8e8e9b]">
                      {feat.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Stats Band */}
        <section id="stats" className="bg-[#0d0d10] border-y border-[#1a1a21] py-20 sm:py-24">
          <div className="max-w-[1600px] mx-auto px-6 sm:px-10 grid grid-cols-1 sm:grid-cols-3 gap-12 text-center">
            <div>
              <p className="text-[48px] sm:text-[54px] font-extrabold text-[#ff4d52] tracking-tight tabular-nums leading-none">
                {stats ? stats.totalServers : '—'}
              </p>
              <p className="mt-3 text-[12px] font-bold tracking-[0.16em] uppercase text-[#888894]">
                Servers
              </p>
            </div>
            <div>
              <p className="text-[48px] sm:text-[54px] font-extrabold text-[#ff4d52] tracking-tight tabular-nums leading-none">
                {stats ? stats.totalUsers : '—'}
              </p>
              <p className="mt-3 text-[12px] font-bold tracking-[0.16em] uppercase text-[#888894]">
                Users
              </p>
            </div>
            <div>
              <p className="text-[48px] sm:text-[54px] font-extrabold text-[#ff4d52] tracking-tight tabular-nums leading-none">
                {stats ? stats.uptimeFormatted : '—'}
              </p>
              <p className="mt-3 text-[12px] font-bold tracking-[0.16em] uppercase text-[#888894]">
                Uptime
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#0a0a0c] py-9 border-t border-white/[0.03]">
        <div className="max-w-[1600px] mx-auto px-6 sm:px-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <ZenithLogo size={22} />
            <span className="text-[15px] font-extrabold text-white">Zenith</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-[13px] font-medium text-[#8d8d9a]">
            <button type="button" onClick={() => setInfoModal('terms')} className="hover:text-white transition-colors cursor-pointer">
              Terms
            </button>
            <button type="button" onClick={() => setInfoModal('privacy')} className="hover:text-white transition-colors cursor-pointer">
              Privacy
            </button>
            <button type="button" onClick={onOpenPremium} className="hover:text-white transition-colors cursor-pointer">
              Premium
            </button>
            <button type="button" onClick={onOpenChangelogs} className="hover:text-white transition-colors cursor-pointer">
              Changelogs
            </button>
            <button type="button" onClick={() => setInfoModal('support')} className="hover:text-white transition-colors cursor-pointer">
              Support
            </button>
          </div>

          <p className="text-[12px] text-[#6d6d78]">
            © 2026 Team Zenith. All rights reserved.
          </p>
        </div>
      </footer>

      {/* Info Modals */}
      <Modal
        open={infoModal === 'changelogs'}
        title="Zenith Changelogs"
        subtitle="Latest releases, security updates, and dashboard enhancements."
        onClose={() => setInfoModal(null)}
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          {changelogs.map((log) => (
            <div key={log.version} className="bg-[#0b0b0f] border border-[#202029] rounded-xl p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono font-semibold text-[#ff4d52]">{log.version}</span>
                <span className="text-xs text-[#80808c]">{log.date}</span>
              </div>
              <h3 className="text-base font-bold text-white mt-1.5">{log.title}</h3>
              <ul className="mt-3 space-y-2">
                {log.changes.map((c) => (
                  <li key={c} className="flex items-start gap-2 text-[13px] text-zinc-300">
                    <CheckCircle2 className="w-4 h-4 text-[#ff4d52] shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={infoModal === 'terms'}
        title="Terms of Service"
        subtitle="Guidelines for using the Zenith Discord bot and dashboard."
        onClose={() => setInfoModal(null)}
      >
        <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
          <p>By inviting Zenith or using this administration dashboard, you agree to comply with Discord&apos;s Terms of Service and Community Guidelines.</p>
          <p>Server administrators are responsible for configuring Automod thresholds, logging channels, and moderation punishments appropriate for their community.</p>
          <p>Configuration changes saved inside the dashboard are written persistently to your guild configuration store and dispatched through your connected bot bridge.</p>
        </div>
      </Modal>

      <Modal
        open={infoModal === 'privacy'}
        title="Privacy Policy"
        subtitle="How Zenith handles server configuration and moderation data."
        onClose={() => setInfoModal(null)}
      >
        <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
          <p>Zenith stores only the guild settings you explicitly configure: command prefixes, automod rules, log channel IDs, embed templates, and moderation cases.</p>
          <p>Bot tokens and private API keys are never exposed in the browser or stored inside client-side configuration payloads.</p>
        </div>
      </Modal>

      <Modal
        open={infoModal === 'support'}
        title="Zenith Support"
        subtitle="Connect your local Zenith bot or reach the team."
        onClose={() => setInfoModal(null)}
      >
        <div className="space-y-4 text-sm text-zinc-300">
          <div className="bg-[#0b0b0f] border border-[#202029] rounded-xl p-4 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#ff4d52] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Bot Integration Bridge</p>
              <p className="text-xs text-[#90909d] mt-1">
                Open any server → <strong className="text-[#facc15]">Custom Bot</strong> to view the live REST endpoint and webhook configuration for connecting your <code className="font-mono text-zinc-200">G:\Zenith</code> Discord bot.
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setInfoModal(null);
                onOpenDashboard();
              }}
              className="px-5 py-2.5 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold cursor-pointer"
            >
              Open Dashboard
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
