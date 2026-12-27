import React from 'react';
import { Bug, CheckCircle2, Rocket } from 'lucide-react';
import { ZenithLogo } from './ZenithLogo';

interface ChangelogsPageProps {
  onGoHome: () => void;
  onOpenInvite: () => void;
  onOpenDashboard: () => void;
}

interface ChangeEntry {
  title: string;
  desc?: string;
}

interface ChangelogSection {
  title: string;
  icon: 'bug' | 'rocket';
  items: ChangeEntry[];
}

interface ReleaseBlock {
  version: string;
  isLatest?: boolean;
  sections: ChangelogSection[];
  footerNote: string;
}

const RELEASES: ReleaseBlock[] = [
  {
    version: 'V5.1.0 - Latest',
    isLatest: true,
    sections: [
      {
        title: 'Bug Fixes & Improvements',
        icon: 'bug',
        items: [
          {
            title: 'Dashboard Stability Patch',
            desc: 'Fixed dashboard server socket crashes/stops after 12-24 hours of continuous runtime.',
          },
          {
            title: 'Optimized Dashboard Speed',
            desc: 'Added backend data pre-fetching to fix long loading times.',
          },
          {
            title: 'Counting Game Anti-Cheat',
            desc: 'Added automatic message edit detection to prevent counting cheats.',
          },
          {
            title: 'Dynamic Time Units',
            desc: 'Added smart, dynamic time formatting in daily, weekly, work, and beg cooldown timers.',
          },
        ],
      },
      {
        title: 'New Features',
        icon: 'rocket',
        items: [
          {
            title: 'All-Free Access',
            desc: 'Every Zenith dashboard module, theme, and builder tool is unlocked free for all servers!',
          },
          {
            title: 'User Music Profile Tracking',
            desc: 'Full history and personal stats tracking for all songs played via the bot.',
          },
          {
            title: 'Rank Card Customizer',
            desc: '7 beautifully designed themes: default, pixel, purple, gradient, zenith, simple, and dark.',
          },
          {
            title: 'Public Wiki Portal',
            desc: 'A comprehensive public documentation portal explaining all bot features and configuration commands.',
          },
          {
            title: 'Interactive Ticket Analytics',
            desc: 'Rich web dashboard analyzing ticket volume, staff claims, response speeds, and user satisfaction surveys.',
          },
          {
            title: 'Honeypot System',
            desc: 'Create trap channels to automatically ban selfbots and raiders.',
          },
          {
            title: 'Minecraft Stats Checker (+mcstats)',
            desc: 'Command to retrieve and view Minecraft skin previews and detailed player history and also server info.',
          },
          {
            title: 'Nickname Locker (+nicklock)',
            desc: 'Force-lock member nicknames to prevent users from renaming themselves.',
          },
          {
            title: 'Voice Recorder V1',
            desc: 'Record voice channels into separate per-user multitracks.',
          },
        ],
      },
    ],
    footerNote: 'Tested and verified for production stability!',
  },
  {
    version: 'V5',
    sections: [
      {
        title: 'Bug Fixes',
        icon: 'bug',
        items: [
          { title: 'Fixed badges in userinfo canvas' },
          { title: 'Fixed RPS card (avatar decoration)' },
          { title: 'Fixed economy games getting stuck/crashed' },
          { title: 'Fixed dashboard, warn heat (2 modules)' },
          { title: 'Fixed duplicate message spam automod bulk logging' },
          { title: 'Fixed noprefix users able to use in ignorechannel' },
          { title: 'Fixed crash at 0.99x & lose on target' },
          { title: 'Fixed music player bugs & improve music room' },
          { title: "Global AFK now works in servers if user doesn't have level criteria but has lvlreq bypass" },
          { title: 'Performance cleanup' },
          { title: 'Rebranded from "Zenith V4" to "Zenith"' },
        ],
      },
      {
        title: 'New Features',
        icon: 'rocket',
        items: [
          {
            title: 'Economy System',
            desc: 'Bank, Tax, Team system & games like Russian Roulette, Blackjack, and more!',
          },
          {
            title: 'Fun Commands',
            desc: 'Gayrate, IQ, RPS, TicTacToe, Wordle, Guess the Country, Unscramble, and more!',
          },
          {
            title: 'Enhanced Dashboard',
            desc: 'Full web control over everything, embed/canvas builder, custom emoji picker!',
          },
          {
            title: 'Welcomer & Boost Notification',
            desc: 'Automatic welcome messages for new members and boosters!',
          },
          {
            title: 'Ticket System',
            desc: 'Support tickets for your server!',
          },
          {
            title: 'Auto Role',
            desc: 'Automatic role assignment to new members!',
          },
          {
            title: 'Media Channel System',
            desc: 'Ensure channels only have media content!',
          },
          {
            title: 'Counting System',
            desc: 'A fun counting game for your server!',
          },
          {
            title: 'Logging System',
            desc: 'Full audit logs, mod logs, exports, and filters!',
          },
          {
            title: 'Custom Bot Customization',
            desc: 'Change bot avatar, name, and status per server right from the dashboard!',
          },
          {
            title: 'Profile Commands',
            desc: 'Avatar, Banner, Deco, Nameplate commands!',
          },
          {
            title: 'TTS Command',
            desc: 'Text-to-speech!',
          },
          {
            title: 'Voice Recorder Beta',
            desc: 'Record voice clips!',
          },
        ],
      },
    ],
    footerNote: 'And many more!',
  },
  {
    version: 'V4.0.2',
    sections: [
      {
        title: '',
        icon: 'rocket',
        items: [
          {
            title: 'Snipe Command',
            desc: 'See the last deleted message in a channel!',
          },
          {
            title: 'Customizable Level Requirements',
            desc: 'Set level requirements for commands!',
          },
          {
            title: 'Fix Command',
            desc: 'Forcefully resolve and reboot bugged music player connections!',
          },
          {
            title: 'Ultimate Automod',
            desc: 'Advanced moderation tools!',
          },
          {
            title: 'Web Dashboard',
            desc: 'Control your bot from the web!',
          },
          {
            title: 'Universal Translator',
            desc: 'Translate messages to different languages!',
          },
          {
            title: 'Autoresponder',
            desc: 'Set up automatic responses!',
          },
          {
            title: 'Enhanced Moderation',
            desc: 'Better moderation tools and logs!',
          },
        ],
      },
    ],
    footerNote: 'And some minor changes and optimizations!',
  },
];

export const ChangelogsPage: React.FC<ChangelogsPageProps> = ({
  onGoHome,
  onOpenInvite,
  onOpenDashboard,
}) => (
  <div className="min-h-screen bg-[#0c0a0d] text-white flex flex-col relative overflow-x-hidden">
    {/* Subtle deep crimson ambient glows matching screenshot */}
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="absolute -top-24 left-1/4 w-[620px] h-[420px] rounded-full bg-[#ff4d52]/[0.055] blur-[140px]" />
      <div className="absolute top-1/3 right-1/4 w-[520px] h-[520px] rounded-full bg-[#9333ea]/[0.045] blur-[160px]" />
      <div className="absolute bottom-10 left-1/3 w-[600px] h-[360px] rounded-full bg-[#ff4d52]/[0.04] blur-[150px]" />
    </div>

    {/* Top Navbar — Home | Invite | Dashboard */}
    <header className="sticky top-0 z-40 h-[72px] bg-[#060608]/95 backdrop-blur-md border-b border-white/[0.04]">
      <div className="max-w-[1160px] h-full mx-auto px-6 sm:px-10 flex items-center justify-between">
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 cursor-pointer group focus:outline-none"
        >
          <ZenithLogo size={24} />
          <span className="text-[19px] font-extrabold tracking-tight text-white">Zenith</span>
        </button>

        <nav className="flex items-center gap-6 sm:gap-8 text-[14px] font-medium text-[#b8b8c4]">
          <button
            type="button"
            onClick={onGoHome}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Home
          </button>
          <button
            type="button"
            onClick={onOpenInvite}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Invite
          </button>
          <button
            type="button"
            onClick={onOpenDashboard}
            className="hover:text-white transition-colors cursor-pointer"
          >
            Dashboard
          </button>
        </nav>
      </div>
    </header>

    {/* Hero Title */}
    <main className="relative z-10 flex-1 w-full max-w-[760px] mx-auto px-5 sm:px-6 pt-16 pb-20">
      <div className="text-center mb-12">
        <h1 className="text-[44px] sm:text-[56px] font-extrabold tracking-[-0.03em] leading-tight bg-gradient-to-r from-[#ff5a5f] via-[#ff6584] to-[#e0569a] bg-clip-text text-transparent">
          Changelogs
        </h1>
        <p className="mt-2.5 text-[15px] text-[#9b9aa6]">
          Keep up with the latest improvements and features.
        </p>
      </div>

      {/* Release Cards */}
      <div className="space-y-10">
        {RELEASES.map((release) => (
          <article
            key={release.version}
            className="relative rounded-[18px] bg-[#121114]/92 border border-white/[0.06] overflow-hidden shadow-[0_18px_50px_rgba(0,0,0,0.45)]"
          >
            {/* Full-height coral → magenta → purple left accent bar */}
            <div className="pointer-events-none absolute inset-y-0 left-0 w-[4px] bg-gradient-to-b from-[#ff5258] via-[#d9468f] to-[#7c3aed]" />

            <div className="px-7 sm:px-10 py-8 sm:py-9">
              {/* Version Pill */}
              <div className="mb-6">
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#241317] border border-[#6e2430]/75 text-[12.5px] font-bold text-[#ff6168]">
                  <span className="w-2 h-2 rounded-full bg-[#22c55e] shadow-[0_0_8px_rgba(34,197,94,0.65)]" />
                  {release.version}
                </span>
              </div>

              {/* Sections */}
              <div className="space-y-8">
                {release.sections.map((section, si) => (
                  <div key={`${release.version}-${si}`}>
                    {section.title && (
                      <div className="flex items-center gap-3 mb-5">
                        <div className="w-8 h-8 rounded-lg bg-[#241724] border border-[#45243b]/60 flex items-center justify-center shrink-0">
                          {section.icon === 'bug' ? (
                            <Bug className="w-4 h-4 text-[#f5d0fe]" />
                          ) : (
                            <Rocket className="w-4 h-4 text-[#f5d0fe]" />
                          )}
                        </div>
                        <h2 className="text-[19px] font-extrabold tracking-tight text-white">
                          {section.title}
                        </h2>
                      </div>
                    )}

                    <ul className="space-y-4">
                      {section.items.map((item) => (
                        <li key={item.title} className="flex items-start gap-3">
                          <CheckCircle2 className="w-4 h-4 text-[#22c55e] shrink-0 mt-[3px]" strokeWidth={2.5} />
                          <div className="min-w-0">
                            <p
                              className={`text-[14px] leading-snug ${
                                item.desc ? 'font-bold text-white' : 'font-medium text-[#c5c4ce]'
                              }`}
                            >
                              {item.title}
                            </p>
                            {item.desc && (
                              <p className="mt-1 text-[12.5px] leading-relaxed text-[#7e7d8a]">
                                {item.desc}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {/* Card footer */}
              <div className="mt-8 pt-6 border-t border-white/[0.06] text-center">
                <p className="text-[12.5px] italic text-[#9b9aa6]">{release.footerNote}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>

    {/* Footer */}
    <footer className="relative z-10 py-8 border-t border-white/[0.05] text-center">
      <p className="text-[12.5px] text-[#7a7985]">© 2026 Team Zenith. All rights reserved.</p>
    </footer>
  </div>
);
