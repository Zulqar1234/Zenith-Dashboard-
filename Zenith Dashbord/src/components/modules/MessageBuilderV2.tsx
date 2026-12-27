import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  AtSign,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  DoorClosed,
  Download,
  ExternalLink,
  FileCode2,
  FileImage,
  FileText,
  FolderOpen,
  Hand,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Mail,
  MessageSquare,
  Minus,
  MousePointerClick,
  Palette,
  Pencil,
  Plus,
  Redo2,
  Reply,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Send,
  Smile,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { zenithApi } from '../../lib/api';
import { copyToClipboard } from '../../lib/clipboard';
import type {
  CV2Block,
  CV2SelectOption,
  EmbedField,
  GuildConfig,
  GuildSummary,
  MessageBuilderDraft,
  MessageButtonItem,
  SavedTemplate,
  TemplateStructureType,
  UserProfile,
  WelcomeCardConfig,
} from '../../types/zenith';
import { Modal, ToggleSwitch } from '../UiPrimitives';

interface MsgBuilderProps {
  guild: GuildSummary;
  user: UserProfile | null;
  config: GuildConfig;
  onUpdate: (updater: (prev: GuildConfig) => GuildConfig) => void;
  onQuickSave: (nextConfig: GuildConfig, moduleName: string, summary: string) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface VariableSection {
  id: string;
  title: string;
  icon: React.FC<{ className?: string }>;
  iconColor: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  fullWidth?: boolean;
  items: [string, string][];
}

const VARIABLE_SECTIONS: VariableSection[] = [
  {
    id: 'levelup',
    title: 'Level-Up Notification',
    icon: Star,
    iconColor: 'text-amber-400',
    badgeBg: 'bg-[#2a1518]',
    badgeText: 'text-[#ff6b70]',
    badgeBorder: 'border-[#5a252a]',
    items: [
      ['{user}', 'Mentions the user who leveled up.'],
      ['{username}', 'The plain text username of the user.'],
      ['{level}', 'The new level reached.'],
      ['{previous_level}', 'The previous level before leveling up.'],
      ['{type}', 'XP category (e.g. Text or Voice).'],
      ['{server}', 'Name of the Discord server.'],
      ['{membercount}', 'Total members in the server.'],
      ['{avatar}', 'User avatar URL (use in Canvas Image/Shape).'],
    ],
  },
  {
    id: 'autoresponder',
    title: 'Autoresponder Response',
    icon: Reply,
    iconColor: 'text-sky-400',
    badgeBg: 'bg-[#112233]',
    badgeText: 'text-[#60a5fa]',
    badgeBorder: 'border-[#1d3e5e]',
    items: [
      ['{user}', 'Mentions the author of the trigger message.'],
      ['{username}', 'The plain text username of the author.'],
      ['{channel}', 'Mentions the channel where message was sent.'],
      ['{channel_name}', 'The plain text channel name.'],
      ['{guild}', 'Name of the Discord server.'],
      ['{membercount}', 'Total members in the server.'],
      ['{avatar}', 'Author avatar URL (use in Canvas Image/Shape).'],
    ],
  },
  {
    id: 'welcome',
    title: 'Welcome Notification',
    icon: Hand,
    iconColor: 'text-emerald-400',
    badgeBg: 'bg-[#10261b]',
    badgeText: 'text-[#4ade80]',
    badgeBorder: 'border-[#1e4a34]',
    items: [
      ['{user}', 'Mentions the joining member.'],
      ['{username}', 'Username of the member.'],
      ['{usertag}', 'Username or tag of the member.'],
      ['{userid}', 'User ID of the member.'],
      ['{avatar}', 'Avatar URL of the member.'],
      ['{server}', 'Name of the Discord server.'],
      ['{membercount}', 'Total members in the server.'],
      ['{ordinal}', 'Member count with suffix (1st, 2nd, 72nd...).'],
      ['{createdat}', 'Account creation date.'],
      ['{invitedby}', 'Mentions or shows the inviter.'],
      ['{inviter_invites}', 'Current invites count of the inviter.'],
    ],
  },
  {
    id: 'tickets',
    title: 'Ticket Messages',
    icon: Ticket,
    iconColor: 'text-purple-400',
    badgeBg: 'bg-[#221633]',
    badgeText: 'text-[#c084fc]',
    badgeBorder: 'border-[#402660]',
    items: [
      ['{ticket_number}', 'Ticket number or ID.'],
      ['{TICKET_NUMBER}', 'Ticket number (uppercase).'],
      ['{count}', 'Alias for ticket number.'],
      ['{ticket_id}', 'Ticket database ID.'],
      ['{ticket_channel_id}', 'Ticket channel ID.'],
      ['{channel_id}', 'Alias for ticket channel ID.'],
      ['{ticket_owner}', 'Mentions the ticket owner.'],
      ['{owner}', 'Alias for ticket owner mention.'],
      ['{user}', 'Alias for ticket owner mention.'],
      ['{ticket_owner_id}', 'Ticket owner user ID.'],
      ['{ticket_owner_name}', 'Ticket owner username.'],
      ['{username}', 'Alias for ticket owner username.'],
      ['{ticket_owner_tag}', 'Ticket owner username with tag.'],
      ['{ticket_owner_nickname}', 'Ticket owner server nickname.'],
      ['{ticket_owner_avatar_url}', 'Ticket owner avatar URL.'],
      ['{owner_avatar_url}', 'Alias for ticket owner avatar URL.'],
      ['{user_avatar_url}', 'Alias for ticket owner avatar URL.'],
      ['{ticket_close_reason}', 'Reason the ticket was closed.'],
      ['{ticket_created_at}', 'Ticket created date/time.'],
      ['{ticket_created_timestamp}', 'Ticket created (relative time).'],
      ['{ticket_closed_at}', 'Ticket closed date/time.'],
      ['{ticket_closed_timestamp}', 'Ticket closed (relative time).'],
      ['{ticket_status}', 'Current ticket status (open/closed).'],
      ['{panel_name}', 'Ticket panel name.'],
      ['{PANEL_NAME}', 'Ticket panel name (uppercase).'],
      ['{panel_id}', 'Ticket panel ID.'],
      ['{PANEL_ID}', 'Ticket panel ID (uppercase).'],
      ['{panel_description}', 'Ticket panel description.'],
      ['{PANEL_DESCRIPTION}', 'Ticket panel description (uppercase).'],
      ['{server}', 'Name of the Discord server.'],
      ['{guild}', 'Alias for server name.'],
      ['{server_id}', 'Server ID.'],
      ['{guild_id}', 'Alias for server ID.'],
      ['{server_icon_url}', 'Server icon URL.'],
      ['{guild_icon_url}', 'Alias for server icon URL.'],
      ['{server_member_count}', 'Total members in server.'],
      ['{guild_member_count}', 'Alias for server member count.'],
      ['{membercount}', 'Alias for server member count.'],
      ['{staff_username}', 'Staff member username.'],
      ['{STAFF_USERNAME}', 'Staff username (uppercase).'],
      ['{staff_mention}', 'Mentions the staff member.'],
      ['{STAFF_MENTION}', 'Staff mention (uppercase).'],
      ['{staff_id}', 'Staff member user ID.'],
      ['{STAFF_ID}', 'Staff ID (uppercase).'],
      ['{staff_nickname}', 'Staff server nickname.'],
      ['{STAFF_NICKNAME}', 'Staff nickname (uppercase).'],
      ['{staff_avatar_url}', 'Staff avatar URL.'],
      ['{STAFF_AVATAR_URL}', 'Staff avatar URL (uppercase).'],
    ],
  },
  {
    id: 'leave',
    title: 'Leave Notification',
    icon: DoorClosed,
    iconColor: 'text-[#ff5a5f]',
    badgeBg: 'bg-[#2a1518]',
    badgeText: 'text-[#f87171]',
    badgeBorder: 'border-[#5a252a]',
    items: [
      ['{user}', 'Mentions the leaving member.'],
      ['{username}', 'Username of the member.'],
      ['{usertag}', 'Username or tag of the member.'],
      ['{userid}', 'User ID of the member.'],
      ['{avatar}', 'Avatar URL of the member.'],
      ['{server}', 'Name of the Discord server.'],
      ['{membercount}', 'Total members in the server.'],
      ['{ordinal}', 'Member count with suffix (1st, 2nd...).'],
      ['{createdat}', 'Account creation date.'],
      ['{joindate}', 'When the member joined the server.'],
      ['{duration}', 'Time spent in the server.'],
      ['{invitedby}', 'Mentions or shows the inviter.'],
      ['{inviter_invites}', 'Current invites count of the inviter.'],
    ],
  },
  {
    id: 'boost',
    title: 'Boost Notification',
    icon: Rocket,
    iconColor: 'text-fuchsia-400',
    badgeBg: 'bg-[#29152e]',
    badgeText: 'text-[#e879f9]',
    badgeBorder: 'border-[#53265e]',
    items: [
      ['{user}', 'Mentions the member who boosted.'],
      ['{username}', 'Username of the member who boosted.'],
      ['{userid}', 'User ID of the member who boosted.'],
      ['{avatar}', 'Avatar URL of the member.'],
      ['{server}', 'Name of the Discord server.'],
      ['{boosts}', 'Total number of boosts in the server.'],
      ['{level}', 'Current boost tier/level of the server.'],
    ],
  },
  {
    id: 'events',
    title: 'Events & Tournaments',
    icon: Trophy,
    iconColor: 'text-violet-400',
    badgeBg: 'bg-[#201638]',
    badgeText: 'text-[#a78bfa]',
    badgeBorder: 'border-[#3e2a6e]',
    fullWidth: true,
    items: [
      ['{event_name}', 'Name of the event or tournament.'],
      ['{event_type}', 'Type of event (Tournament, Scrims, etc).'],
      ['{event_format}', 'Format (Single Elimination, Round Robin, etc).'],
      ['{event_status}', 'Current status (Open, In Progress, Completed).'],
      ['{registered_count}', 'Number of registered participants.'],
      ['{max_players}', 'Maximum participant capacity.'],
      ['{bracket_url}', 'Link to the public live bracket webpage.'],
      ['{champion}', 'Mention/name of the tournament winner.'],
      ['{round_num}', 'Current active tournament round number.'],
      ['{player1}', 'First participant in a match.'],
      ['{player2}', 'Second participant in a match.'],
      ['{userid}', 'User ID of current user/winner in context.'],
      ['{answer.1}', 'Answer to Form Question #1 for user in context.'],
    ],
  },
];

const QUICK_VARIABLES = ['{user}', '{username}', '{userid}', '{server}', '{membercount}', '{ordinal}', '{date}', '{time}', '{avatar}'];
const EMOJI_CHOICES = ['🎉', '👋', '✨', '🔥', '📜', '🏆', '🎵', '🛡️', '💎', '🚀', '📢', '🧭', '💬', '⚙️', '⭐', '❤️'];

const STRUCTURE_META: {
  id: TemplateStructureType;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
  iconColor: string;
  cardBorder: string;
  badgeCls: string;
}[] = [
  {
    id: 'embed',
    label: 'Embed',
    desc: 'Rich classic Discord embed card with author, fields, images, and buttons.',
    icon: Layers,
    iconColor: 'text-[#60a5fa]',
    cardBorder: 'border-[#2563eb]/60 bg-[#101c30]',
    badgeCls: 'bg-[#1d4ed8] text-white border-[#3b82f6]/50',
  },
  {
    id: 'cv2',
    label: 'CV2 Message',
    desc: 'Discord-native Components V2 with containers, sections, galleries, dropdowns, and buttons.',
    icon: LayoutGrid,
    iconColor: 'text-[#4ade80]',
    cardBorder: 'border-[#16a34a]/60 bg-[#0d2217]',
    badgeCls: 'bg-[#2563eb] text-white border-[#60a5fa]/40',
  },
  {
    id: 'canvas',
    label: 'Visual Canvas',
    desc: 'Server-rendered 1024×420 PNG welcome card with avatar glow and 3 custom text lines.',
    icon: Palette,
    iconColor: 'text-[#c084fc]',
    cardBorder: 'border-[#9333ea]/60 bg-[#1c122d]',
    badgeCls: 'bg-[#7c3aed] text-white border-[#a855f7]/50',
  },
  {
    id: 'embed-canvas',
    label: 'Embed Canvas',
    desc: 'Combine a rich Discord welcome embed with a live server-rendered 1024×420 PNG welcome card.',
    icon: FileCode2,
    iconColor: 'text-[#fbbf24]',
    cardBorder: 'border-[#d97706]/60 bg-[#261c0c]',
    badgeCls: 'bg-[#d97706] text-white border-[#fbbf24]/40',
  },
];

const DEFAULT_WELCOME_CARD: WelcomeCardConfig = {
  bgType: 'gradient',
  bgColor1: '#110d1b',
  bgColor2: '#7c2ae8',
  bgImageUrl: '',
  showAvatar: true,
  avatarShape: 'circle',
  avatarSize: 142,
  glowColor: '#a855f7',
  line1: { text: '{username}', size: 42, color: '#ffffff' },
  line2: { text: 'Welcome to the server!', size: 32, color: '#f3f4f6' },
  line3: { text: '{ordinal} member!', size: 30, color: '#e9d5ff' },
};

interface PreviewContext {
  username: string;
  userId: string;
  memberCount: number;
  ordinal: string;
}

function formatOrdinal(value: number): string {
  const remainder = value % 100;
  const suffix = remainder >= 11 && remainder <= 13
    ? 'th'
    : value % 10 === 1
      ? 'st'
      : value % 10 === 2
        ? 'nd'
        : value % 10 === 3
          ? 'rd'
          : 'th';
  return `${value}${suffix}`;
}
const MAX_TEMPLATES = 25;
const MAX_CV2_COMPONENTS = 40;
const MAX_FIELDS = 25;
const MAX_BUTTONS = 25;

let uidCounter = 1;
const nextId = (prefix: string) => `${prefix}-${Date.now()}-${uidCounter++}`;

function getStructureMeta(type?: TemplateStructureType) {
  return STRUCTURE_META.find((s) => s.id === (type || 'embed')) || STRUCTURE_META[0];
}

function normalizeWelcomeCard(draft: MessageBuilderDraft): WelcomeCardConfig {
  if (draft.welcomeCard) {
    return {
      ...DEFAULT_WELCOME_CARD,
      ...draft.welcomeCard,
      line1: { ...DEFAULT_WELCOME_CARD.line1, ...(draft.welcomeCard.line1 || {}) },
      line2: { ...DEFAULT_WELCOME_CARD.line2, ...(draft.welcomeCard.line2 || {}) },
      line3: { ...DEFAULT_WELCOME_CARD.line3, ...(draft.welcomeCard.line3 || {}) },
    };
  }
  return { ...DEFAULT_WELCOME_CARD };
}

function normalizeCv2Block(raw: CV2Block): CV2Block {
  if (raw.type === 'heading') {
    const content = raw.content.startsWith('## ') ? raw.content : `## ${raw.content}`;
    return { ...raw, type: 'text', content };
  }
  if (raw.type === 'divider') {
    return { ...raw, type: 'separator', showDivider: true, spacing: raw.spacing || 'small' };
  }
  if (raw.type === 'banner') {
    return { ...raw, type: 'media-gallery', images: raw.images?.length ? raw.images : raw.imageUrl ? [raw.imageUrl] : [] };
  }
  return {
    ...raw,
    children: raw.children ? raw.children.map(normalizeCv2Block) : undefined,
    images: raw.images ? [...raw.images] : raw.imageUrl ? [raw.imageUrl] : undefined,
  };
}

function countCv2Components(blocks: CV2Block[]): number {
  let count = 0;
  for (const b of blocks) {
    count += 1;
    if (b.children?.length) count += countCv2Components(b.children);
  }
  return count;
}

function makeCv2Block(type: CV2Block['type']): CV2Block {
  if (type === 'container') {
    return {
      id: nextId('cv-ct'),
      type: 'container',
      content: '',
      accentColor: '#9333ea',
      spoiler: false,
      children: [
        {
          id: nextId('cv-tx'),
          type: 'text',
          content: '## Welcome to Zenith\n> Add headings, quotes, bullets, separators, buttons, or dropdowns inside this container.',
        },
      ],
    };
  }
  if (type === 'separator') {
    return { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' };
  }
  if (type === 'section') {
    return {
      id: nextId('cv-sc'),
      type: 'section',
      title: 'Section Title',
      content: 'Write a short highlight or description here.',
      imageUrl: '',
    };
  }
  if (type === 'media-gallery') {
    return { id: nextId('cv-mg'), type: 'media-gallery', content: '', images: [] };
  }
  if (type === 'buttons') {
    return {
      id: nextId('cv-bt'),
      type: 'buttons',
      content: '',
      buttons: [{ id: nextId('btn'), label: 'Website', emoji: '🌐', url: 'https://discord.com', style: 'link' }],
    };
  }
  if (type === 'select-menu') {
    return {
      id: nextId('cv-sm'),
      type: 'select-menu',
      content: '',
      placeholder: 'Tap to expand details',
      options: [
        { id: nextId('opt'), label: 'Server Info', description: 'Quick overview and links', emoji: '📌' },
        { id: nextId('opt'), label: 'Support', description: 'How to contact staff', emoji: '💬' },
      ],
    };
  }
  return { id: nextId('cv-tx'), type: 'text', content: '## New Heading\nWrite your Discord markdown text here.' };
}

function makeStarterCv2Rules(): CV2Block[] {
  return [
    {
      id: nextId('cv-ct'),
      type: 'container',
      content: '',
      accentColor: '#9333ea',
      spoiler: false,
      children: [
        {
          id: nextId('cv-tx'),
          type: 'text',
          content:
            '## 📜 Zenith • Community Guidelines 📜\n> These guidelines keep our community safe, friendly, and well organized. Please read them carefully before chatting.',
        },
        {
          id: nextId('cv-bt'),
          type: 'buttons',
          content: '',
          buttons: [
            { id: nextId('btn'), label: 'Zenith Terms', emoji: '✨', url: 'https://discord.com/terms', style: 'link' },
            { id: nextId('btn'), label: 'Zenith Policy', emoji: '✨', url: 'https://discord.com/guidelines', style: 'link' },
          ],
        },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **Be Kind & Respectful**\n> Treat everyone with courtesy. Insults, hate speech, harassment, or targeting other members will not be tolerated.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **No Spam or Flooding**\n> Avoid repeating messages, excessive emojis, all-caps text, or unnecessary pings. Keep the chat clean and readable.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **Keep It Clean (No NSFW)**\n> Adult, graphic, or disturbing content is strictly prohibited and may lead to an immediate ban.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **Use the Right Channels**\n> Every topic has its own channel. Keep music talk in music channels and bot commands in bot channels.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **No Self-Promotion**\n> Do not advertise your server, channel, product, or any links without permission from the staff.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **Follow Staff Instructions**\n> Respect the decisions of moderators and admins. If you have a concern, open a support ticket instead of arguing in public.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '• **Protect Privacy**\n> Never share personal information such as real names, addresses, phone numbers, or private conversations without consent.' },
        { id: nextId('cv-sp'), type: 'separator', content: '', showDivider: true, spacing: 'small' },
        { id: nextId('cv-tx'), type: 'text', content: '-# Breaking these rules may result in a warning, mute, or ban. — Zenith Team' },
      ],
    },
  ];
}

function makeStarterCv2Showcase(): CV2Block[] {
  return [
    {
      id: nextId('cv-mg'),
      type: 'media-gallery',
      content: '',
      images: ['/assets/aistudio/zenith_logo_512.png'],
    },
    {
      id: nextId('cv-ct'),
      type: 'container',
      content: '',
      accentColor: '#a855f7',
      spoiler: false,
      children: [
        {
          id: nextId('cv-tx'),
          type: 'text',
          content:
            '## Welcome To Your Server! 🎉\nJoin our community powered by **Zenith**. Dive into events, music rooms, and friendly chats. 🔥\n\n🎮 **[ What We Offer ]**\n• 🛡️ 24/7 AutoMod Protection\n• 🎵 Hi-Fi Music & Request Channel\n• 🏆 Events & Tournaments\n• 🎫 Ticket Support System\n• ✨ Leveling & Custom Roles\n\n**Server:** {server}\n**Members:** {membercount}',
        },
        {
          id: nextId('cv-sm'),
          type: 'select-menu',
          content: '',
          placeholder: 'Tap to expand details',
          options: [
            { id: nextId('opt'), label: 'Getting Started', description: 'Verify, pick roles, and introduce yourself', emoji: '🧭' },
            { id: nextId('opt'), label: 'Community Rules', description: 'Read our safety guidelines before chatting', emoji: '📜' },
            { id: nextId('opt'), label: 'Need Help?', description: 'Open a private support ticket anytime', emoji: '💬' },
          ],
        },
      ],
    },
    {
      id: nextId('cv-bt'),
      type: 'buttons',
      content: '',
      buttons: [
        { id: nextId('btn'), label: 'Website', emoji: '🌐', url: 'https://discord.com', style: 'link' },
        { id: nextId('btn'), label: 'Server Info', emoji: '📜', url: 'https://discord.com', style: 'link' },
      ],
    },
  ];
}

function makeStarterTemplate(
  preset: 'welcome' | 'cv2-rules' | 'cv2-showcase' | 'server-info' | 'announcement' | 'support-info',
  defaultChannelId: string
): SavedTemplate {
  const now = new Date().toISOString();
  const base = {
    channelId: defaultChannelId,
    authorIconUrl: '',
    thumbnailUrl: '',
    imageUrl: '',
    footerIconUrl: '',
    standaloneBannerUrl: '',
    titleUrl: '',
    includeTimestamp: true,
    allowMentions: false,
    multiMessage: false,
    parts: [],
    welcomeCard: { ...DEFAULT_WELCOME_CARD },
  };

  if (preset === 'cv2-rules') {
    return {
      id: nextId('tpl-rules'),
      name: 'Server Rules.',
      structureType: 'cv2',
      updatedAt: now,
      draft: {
        ...base,
        structureType: 'cv2',
        content: '',
        authorName: '',
        title: 'Server Rules.',
        description: '',
        color: '#9333ea',
        footerText: '',
        fields: [],
        buttons: [],
        cv2Blocks: makeStarterCv2Rules(),
      },
    };
  }

  if (preset === 'cv2-showcase') {
    return {
      id: nextId('tpl-show'),
      name: 'Server Showcase',
      structureType: 'cv2',
      updatedAt: now,
      draft: {
        ...base,
        structureType: 'cv2',
        content: '',
        authorName: '',
        title: 'Server Showcase',
        description: '',
        color: '#a855f7',
        footerText: '',
        fields: [],
        buttons: [],
        cv2Blocks: makeStarterCv2Showcase(),
      },
    };
  }

  if (preset === 'welcome') {
    return {
      id: nextId('tpl-welcome'),
      name: 'Welcome',
      structureType: 'embed-canvas',
      updatedAt: now,
      draft: {
        ...base,
        structureType: 'embed-canvas',
        content: 'Welcome {user} to **{server}**!',
        authorName: '{username}',
        authorIconUrl: '/assets/aistudio/zenith_logo_512.png',
        title: 'A new user has arrived!',
        description:
          'Hey {user}!\n\nPlease make sure to check out:\n> {channel:server-rules}\n> {channel:information}\n> {channel:announcement}\n\nThank you for joining us! We hope you enjoy your stay and have a great time in the server.',
        color: '#facc15',
        footerText: 'You are {ordinal} member!',
        thumbnailUrl: '/assets/aistudio/zenith_logo_512.png',
        fields: [],
        buttons: [
          { id: nextId('btn'), label: 'Information', emoji: '🧭', url: 'https://discord.com', row: 1, style: 'link' },
          { id: nextId('btn'), label: 'Rules', emoji: '📜', url: 'https://discord.com', row: 1, style: 'link' },
          { id: nextId('btn'), label: 'Announcement', emoji: '📢', url: 'https://discord.com', row: 1, style: 'link' },
        ],
      },
    };
  }

  if (preset === 'server-info') {
    return {
      id: nextId('tpl-info'),
      name: 'Server Info',
      structureType: 'embed',
      updatedAt: now,
      draft: {
        ...base,
        structureType: 'embed',
        content: '',
        authorName: '{server}',
        title: 'Server Information & Directory',
        description: 'Everything you need to navigate **{server}** and get started with **Zenith**.',
        color: '#3b82f6',
        footerText: 'Total members: {membercount} • Updated {date}',
        thumbnailUrl: '/assets/aistudio/zenith_logo_512.png',
        fields: [
          { id: nextId('f'), name: '💬 General Chat', value: 'Say hello in {channel:general}', inline: true },
          { id: nextId('f'), name: '🎵 Music Zone', value: 'Use `.play` to queue songs instantly.', inline: true },
          { id: nextId('f'), name: '🛡️ Moderation', value: 'Contact {role:Moderator} for assistance.', inline: false },
        ],
        buttons: [{ id: nextId('btn'), label: 'Open Website', emoji: '🚀', url: 'https://discord.com', row: 1, style: 'link' }],
      },
    };
  }

  if (preset === 'announcement') {
    return {
      id: nextId('tpl-ann'),
      name: 'Announcement',
      structureType: 'embed',
      updatedAt: now,
      draft: {
        ...base,
        structureType: 'embed',
        content: 'New update from **{server}**!',
        authorName: 'Zenith Announcements',
        title: 'Major Community Update',
        description: 'We have launched new features powered by **Zenith**! Check out the highlights below and share feedback in {channel:general}.',
        color: '#ff4d52',
        footerText: 'Posted on {date} at {time}',
        fields: [
          { id: nextId('f'), name: '✨ What Changed', value: 'Improved moderation speed, refreshed music cards, and updated leveling rewards.', inline: false },
          { id: nextId('f'), name: '📅 Live Date', value: '{date}', inline: true },
          { id: nextId('f'), name: '👥 Community Size', value: '{membercount} members', inline: true },
        ],
        buttons: [{ id: nextId('btn'), label: 'Read More', emoji: '📢', url: 'https://discord.com', row: 1, style: 'link' }],
      },
    };
  }

  return {
    id: nextId('tpl-sup'),
    name: 'Support Info',
    structureType: 'embed',
    updatedAt: now,
    draft: {
      ...base,
      structureType: 'embed',
      content: '',
      authorName: 'Zenith Support',
      title: 'Need Help? Here Is How To Reach Us',
      description: 'Our staff team ({role:Support Team}) is happy to help with server questions, bug reports, or bot setup.',
      color: '#22c55e',
      footerText: 'Average response time: under 15 minutes',
      fields: [
        { id: nextId('f'), name: '1. Check Channels', value: 'Review {channel:information} for quick answers.', inline: true },
        { id: nextId('f'), name: '2. Open a Ticket', value: 'Use the Ticket System panel to message staff privately.', inline: true },
      ],
      buttons: [
        { id: nextId('btn'), label: 'Support Guide', emoji: '💬', url: 'https://discord.com', row: 1, style: 'link' },
        { id: nextId('btn'), label: 'Status', emoji: '✅', url: 'https://discord.com', row: 1, style: 'link' },
      ],
    },
  };
}

function createEmptyDraft(type: TemplateStructureType, name: string, channelId: string): MessageBuilderDraft {
  return {
    channelId,
    structureType: type,
    content: type === 'canvas' || type === 'embed-canvas' ? 'Welcome {user} to **{server}**!' : '',
    multiMessage: false,
    parts: [],
    authorName: type === 'canvas' || type === 'cv2' ? '' : '{username}',
    authorIconUrl: type === 'embed-canvas' ? '/assets/aistudio/zenith_logo_512.png' : '',
    title: type === 'canvas' || type === 'cv2' ? name : type === 'embed-canvas' ? 'A new user has arrived!' : name,
    titleUrl: '',
    description:
      type === 'canvas' || type === 'cv2'
        ? ''
        : type === 'embed-canvas'
          ? 'Hey :: {user}!\n\nwelcome\nPlease make sure to check out:\n{channel:server.rules}\n{channel:information}\n{channel:announcement}\n\nThank you for joining us!'
          : 'Write your Discord message here. Supports **bold**, *italic*, `code`, and variables!',
    color: type === 'cv2' ? '#9333ea' : type === 'embed-canvas' ? '#FEE75C' : '#ff4d52',
    footerText: type === 'canvas' || type === 'cv2' ? '' : 'You are {ordinal} member!',
    footerIconUrl: '',
    includeTimestamp: true,
    thumbnailUrl: type === 'embed-canvas' ? '/assets/aistudio/zenith_logo_512.png' : '',
    imageUrl: '',
    standaloneBannerUrl: '',
    fields: [],
    buttons:
      type === 'embed-canvas'
        ? [
            { id: nextId('btn'), label: 'Information', emoji: '🧭', url: '', row: 1, style: 'link' },
            { id: nextId('btn'), label: 'Rules', emoji: '📖', url: '', row: 1, style: 'link' },
            { id: nextId('btn'), label: 'Announcement', emoji: '📣', url: '', row: 1, style: 'link' },
          ]
        : [],
    allowMentions: false,
    welcomeBannerEnabled: type === 'canvas' || type === 'embed-canvas',
    welcomeCard: { ...DEFAULT_WELCOME_CARD },
    cv2Blocks:
      type === 'cv2'
        ? [
            {
              id: nextId('cv-ct'),
              type: 'container',
              content: '',
              accentColor: '#9333ea',
              spoiler: false,
              children: [
                {
                  id: nextId('cv-tx'),
                  type: 'text',
                  content: `## ✨ ${name}\n> Use the toolbar above to add headings, quotes, separators, media galleries, dropdowns, and link buttons.`,
                },
              ],
            },
          ]
        : [],
  };
}

function isValidHttpsUrl(url: string): boolean {
  if (!url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidImageRef(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/')) return !trimmed.includes('..');
  return isValidHttpsUrl(trimmed);
}

function renderInlineDiscord(raw: string, guildName: string, preview: PreviewContext): React.ReactNode[] {
  const now = new Date();
  const replaced = String(raw || '')
    .replace(/\{username\}/gi, preview.username)
    .replace(/\{usertag\}/gi, preview.username)
    .replace(/\{userid\}/gi, preview.userId)
    .replace(/\{server\}/gi, guildName)
    .replace(/\{guild\}/gi, guildName)
    .replace(/\{membercount\}/gi, String(preview.memberCount))
    .replace(/\{ordinal\}/gi, preview.ordinal)
    .replace(/\{date\}/gi, now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
    .replace(/\{time\}/gi, now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));

  const tokenRegex = /(\{user\}|\{channel:[^}]+\}|\{role:[^}]+\}|<#[0-9]+>|<@&[0-9]+>|<@!?[0-9]+>|<a?:[a-zA-Z0-9_]+:[0-9]+>|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/gi;
  const parts = replaced.split(tokenRegex);

  return parts.map((seg, i) => {
    if (!seg) return null;
    if (/^\{user\}$/i.test(seg)) {
      return (
        <span key={i} className="inline-flex items-center px-1 rounded bg-[#5865f2]/30 text-[#c9cdfb] font-medium">
          @{preview.username}
        </span>
      );
    }
    const chMatch = seg.match(/^\{channel:([^}]+)\}$/i);
    if (chMatch) {
      return (
        <span key={i} className="inline-flex items-center px-1 rounded bg-[#5865f2]/30 text-[#c9cdfb] font-medium">
          #{chMatch[1].trim()}
        </span>
      );
    }
    const roleMatch = seg.match(/^\{role:([^}]+)\}$/i);
    if (roleMatch) {
      return (
        <span key={i} className="inline-flex items-center px-1 rounded bg-[#5865f2]/30 text-[#c9cdfb] font-medium">
          @{roleMatch[1].trim()}
        </span>
      );
    }
    if (/^<#[0-9]+>$/.test(seg) || /^<@&?[0-9]+>$/.test(seg) || /^<@![0-9]+>$/.test(seg)) {
      return (
        <span key={i} className="inline-flex items-center px-1 rounded bg-[#5865f2]/30 text-[#c9cdfb] font-medium font-mono text-[11px]">
          {seg.startsWith('<#') ? '#channel' : seg.startsWith('<@&') ? '@role' : `@user-${seg.replace(/\D/g, '').slice(-4)}`}
        </span>
      );
    }
    const emojiMatch = seg.match(/^<a?:([a-zA-Z0-9_]+):[0-9]+>$/);
    if (emojiMatch) {
      return (
        <span key={i} className="inline-flex items-center px-1 rounded bg-[#2b2d31] text-[#dbdee1] text-[10px] font-semibold">
          :{emojiMatch[1]}:
        </span>
      );
    }
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return <strong key={i} className="font-bold text-white">{seg.slice(2, -2)}</strong>;
    }
    if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
      return <em key={i} className="italic">{seg.slice(1, -1)}</em>;
    }
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return <code key={i} className="px-1 py-0.5 rounded bg-[#1e1f22] text-[#e6e7ea] text-[11.5px] font-mono">{seg.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{seg}</React.Fragment>;
  });
}

function renderMarkdownDiscord(raw: string, guildName: string, preview: PreviewContext): React.ReactNode {
  const lines = String(raw || '').split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        const h2 = line.match(/^##\s+(.*)/);
        if (h2) {
          return <h3 key={i} className="text-[15px] font-bold text-white leading-snug">{renderInlineDiscord(h2[1], guildName, preview)}</h3>;
        }
        const h3 = line.match(/^###\s+(.*)/);
        if (h3) {
          return <h4 key={i} className="text-[13.5px] font-bold text-white leading-snug">{renderInlineDiscord(h3[1], guildName, preview)}</h4>;
        }
        const sub = line.match(/^-#\s+(.*)/);
        if (sub) {
          return <div key={i} className="text-[11px] text-[#949ba4] leading-snug">{renderInlineDiscord(sub[1], guildName, preview)}</div>;
        }
        const quote = line.match(/^>\s?(.*)/);
        if (quote) {
          return (
            <div key={i} className="border-l-2 border-[#4e5058] pl-2.5 text-[12.5px] text-[#dbdee1] leading-relaxed">
              {renderInlineDiscord(quote[1], guildName, preview)}
            </div>
          );
        }
        return (
          <div key={i} className="text-[12.5px] text-[#dbdee1] leading-relaxed whitespace-pre-wrap break-words">
            {renderInlineDiscord(line, guildName, preview)}
          </div>
        );
      })}
    </div>
  );
}

const CV2PreviewSelect: React.FC<{ placeholder: string; options: CV2SelectOption[] }> = ({ placeholder, options }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3 rounded-lg bg-[#1e1f22] border border-[#3a3c42] text-[12.5px] text-[#dbdee1] flex items-center justify-between cursor-pointer hover:border-[#52555d]"
      >
        <span className="truncate">{placeholder || 'Select an option...'}</span>
        <ChevronDown className={`w-4 h-4 text-[#949ba4] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-1 rounded-lg bg-[#1e1f22] border border-[#3a3c42] divide-y divide-[#2b2d31] overflow-hidden">
          {options.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-[#949ba4]">No options configured</div>
          ) : (
            options.map((o) => (
              <div key={o.id} className="px-3 py-2 hover:bg-[#2b2d31]">
                <div className="text-[12px] font-semibold text-white">
                  {o.emoji ? `${o.emoji} ` : ''}
                  {o.label || 'Untitled option'}
                </div>
                {o.description && <div className="text-[11px] text-[#949ba4]">{o.description}</div>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

const CV2PreviewBlock: React.FC<{ block: CV2Block; guildName: string; preview: PreviewContext }> = ({ block, guildName, preview }) => {
  if (block.type === 'separator') {
    return (
      <div className={block.spacing === 'large' ? 'py-2.5' : 'py-1'}>
        {block.showDivider !== false && <div className="h-px bg-[#3f4147]" />}
      </div>
    );
  }
  if (block.type === 'text' || block.type === 'heading') {
    return <div>{renderMarkdownDiscord(block.content, guildName, preview)}</div>;
  }
  if (block.type === 'section') {
    return (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          {block.title && <div className="text-[13px] font-bold text-white">{renderInlineDiscord(block.title, guildName, preview)}</div>}
          <div className="text-[12.5px] text-[#dbdee1]">{renderMarkdownDiscord(block.content, guildName, preview)}</div>
        </div>
        {block.imageUrl && isValidImageRef(block.imageUrl) && (
          <img src={block.imageUrl} alt={block.title || 'Section'} className="w-16 h-16 rounded-lg object-cover shrink-0 border border-white/10" />
        )}
      </div>
    );
  }
  if (block.type === 'media-gallery' || block.type === 'banner') {
    const imgs = (block.images?.length ? block.images : block.imageUrl ? [block.imageUrl] : []).filter((u) => u.trim() && isValidImageRef(u));
    if (imgs.length === 0) {
      return (
        <div className="rounded-lg border border-dashed border-[#3f4147] px-3 py-4 text-center text-[11px] text-[#949ba4]">
          Add an HTTPS image URL or upload an image to preview this Media Gallery.
        </div>
      );
    }
    return (
      <div className={`grid gap-1.5 ${imgs.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {imgs.slice(0, 10).map((url, idx) => (
          <img key={`${url}-${idx}`} src={url} alt={`Gallery ${idx + 1}`} className="w-full max-h-48 object-cover rounded-lg border border-white/5" />
        ))}
      </div>
    );
  }
  if (block.type === 'buttons') {
    const btns = block.buttons || [];
    return (
      <div className="flex flex-wrap gap-2 pt-0.5">
        {btns.map((b) => (
          <a
            key={b.id}
            href={b.url && isValidHttpsUrl(b.url) ? b.url : undefined}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => { if (!b.url || !isValidHttpsUrl(b.url)) e.preventDefault(); }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#4e5058] hover:bg-[#5c5f67] text-white text-[12px] font-medium"
          >
            {b.emoji && <span>{b.emoji}</span>}
            <span>{b.label || 'Link'}</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        ))}
      </div>
    );
  }
  if (block.type === 'select-menu') {
    return <CV2PreviewSelect placeholder={block.placeholder || 'Tap to expand details'} options={block.options || []} />;
  }
  if (block.type === 'container') {
    return (
      <div
        className={`rounded-lg bg-[#2b2d31] border border-[#3a3c42] border-l-4 p-3.5 space-y-2.5 ${block.spoiler ? 'relative overflow-hidden' : ''}`}
        style={{ borderLeftColor: block.accentColor || '#9333ea' }}
      >
        {block.spoiler && (
          <span className="inline-block px-1.5 py-0.5 rounded bg-[#1e1f22] text-[10px] font-bold text-[#949ba4] uppercase tracking-wider">
            Spoiler Container
          </span>
        )}
        {(block.children || []).map((child) => (
          <CV2PreviewBlock key={child.id} block={child} guildName={guildName} preview={preview} />
        ))}
      </div>
    );
  }
  return null;
};

interface ImageSlotProps {
  label: string;
  hint: string;
  value: string;
  uploading: boolean;
  error?: string;
  onChange: (val: string) => void;
  onUploadFile: (file: File) => void;
}

const ImageSlotEditor: React.FC<ImageSlotProps> = ({ label, hint, value, uploading, error, onChange, onUploadFile }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className={`rounded-xl bg-[#0e0e14] border p-3 ${error ? 'border-[#ff4d52]/70' : 'border-[#22222d]'}`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white">{label}</div>
          <div className="text-[11px] text-[#7f8091]">{hint}</div>
        </div>
        {value && isValidImageRef(value) && (
          <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#2c2c38] bg-[#16161f] shrink-0">
            <img src={value} alt={label} className="w-full h-full object-cover" />
          </div>
        )}
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://... or upload an image"
          className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222d] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="h-9 px-3 rounded-lg bg-[#1a1a24] hover:bg-[#242432] border border-[#2d2d3d] text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-[#ff5a5f]" />
            {uploading ? 'Uploading...' : 'Upload'}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="h-9 w-9 rounded-lg bg-[#241215] hover:bg-[#35181d] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
              title="Remove image"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      {error && <div className="mt-1.5 text-[11px] text-[#ff6b70]">{error}</div>}
    </div>
  );
};

const Accordion: React.FC<{
  title: string;
  subtitle?: string;
  icon: React.FC<{ className?: string }>;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, subtitle, icon: Icon, badge, open, onToggle, children }) => (
  <div className="rounded-xl bg-[#0e0e13] border border-[#1f1f2a] overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#15151d] transition-colors cursor-pointer text-left"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-[#1a1a24] text-[#ff5a5f] flex items-center justify-center shrink-0">
          <Icon className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold text-white">{title}</span>
            {badge && <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#1c1c28] border border-[#2d2d3d] text-[#a7a8b8]">{badge}</span>}
          </div>
          {subtitle && <div className="text-[11px] text-[#7a7b8c] truncate">{subtitle}</div>}
        </div>
      </div>
      {open ? <ChevronDown className="w-4 h-4 text-[#8c8d9e] shrink-0" /> : <ChevronRight className="w-4 h-4 text-[#8c8d9e] shrink-0" />}
    </button>
    {open && <div className="px-4 pb-4 pt-2 border-t border-[#1c1c26] space-y-3">{children}</div>}
  </div>
);

interface CV2ToolbarBtnProps {
  icon: React.FC<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

const CV2ToolbarBtn: React.FC<CV2ToolbarBtnProps> = ({ icon: Icon, label, onClick, disabled }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="h-8 px-2.5 rounded-lg bg-[#1b1114] hover:bg-[#2a161a] border border-[#5a252a] text-[11px] font-bold text-[#ff7b7f] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
  >
    <Icon className="w-3.5 h-3.5" />
    {label}
  </button>
);

export const MessageBuilderModule: React.FC<MsgBuilderProps> = ({
  guild,
  user,
  config,
  onUpdate,
  onQuickSave,
  onToast,
}) => {
  const preview: PreviewContext = {
    username: user?.username || 'Discord user',
    userId: user?.id || 'Unavailable',
    memberCount: guild.memberCount,
    ordinal: formatOrdinal(guild.memberCount),
  };
  const textChannels = useMemo(() => guild.channels.filter((c) => c.type === 'text'), [guild.channels]);
  const defaultChannelId = textChannels[0]?.id || '';

  const [activeTplId, setActiveTplId] = useState<string | null>(config.savedTemplates[0]?.id || null);
  const initialTemplate = config.savedTemplates[0] || null;
  const [editingName, setEditingName] = useState<string>(initialTemplate?.name || 'Welcome');
  const [draft, setDraftState] = useState<MessageBuilderDraft>(() => {
    const src = initialTemplate?.draft || config.messageBuilder;
    return {
      ...src,
      structureType: initialTemplate?.structureType || src.structureType || 'embed',
      authorIconUrl: src.authorIconUrl || src.authorAvatarUrl || '',
      footerIconUrl: src.footerIconUrl || '',
      standaloneBannerUrl: src.standaloneBannerUrl || '',
      titleUrl: src.titleUrl || '',
      buttons: (src.buttons || []).map((b) => ({ ...b, row: b.row || 1 })),
      cv2Blocks: (src.cv2Blocks || []).map(normalizeCv2Block),
      welcomeCard: normalizeWelcomeCard(src),
      allowMentions: Boolean(src.allowMentions),
    };
  });
  const draftRef = useRef(draft);

  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(draft));
  const [undoStack, setUndoStack] = useState<MessageBuilderDraft[]>([]);
  const [redoStack, setRedoStack] = useState<MessageBuilderDraft[]>([]);
  const [searchTpl, setSearchTpl] = useState('');

  // Modals
  const [varsOpen, setVarsOpen] = useState(false);
  const [copiedVar, setCopiedVar] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplType, setNewTplType] = useState<TemplateStructureType>('embed');
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameVal, setRenameVal] = useState('');

  // Mention inserter controls
  const [mentionPick, setMentionPick] = useState('');
  const [userIdInput, setUserIdInput] = useState('');
  const lastFocusedRef = useRef<
    | { kind: 'draft'; key: 'content' | 'title' | 'description' | 'footerText' | 'authorName' }
    | { kind: 'wc'; key: 'line1' | 'line2' | 'line3' }
    | { kind: 'cv2'; blockId: string; field: 'content' | 'title' }
  >({ kind: 'draft', key: 'description' });

  // Accordion state for Embed / Canvas studios
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    message: true,
    embed: true,
    images: false,
    fields: false,
    welcome: draft.structureType === 'canvas' || draft.structureType === 'embed-canvas',
    buttons: false,
    send: true,
  });

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [sendingMode, setSendingMode] = useState<'send' | 'update' | 'test-dm' | null>(null);
  const [welcomePreviewUrl, setWelcomePreviewUrl] = useState<string | null>(null);
  const [welcomePreviewLoading, setWelcomePreviewLoading] = useState(false);
  const [welcomePreviewError, setWelcomePreviewError] = useState<string | null>(null);
  const prevObjectUrlRef = useRef<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeStructure: TemplateStructureType = draft.structureType || 'embed';
  const structMeta = getStructureMeta(activeStructure);
  const welcomeCard = useMemo(() => normalizeWelcomeCard(draft), [draft]);
  const isDirty = JSON.stringify(draft) !== savedSnapshot;
  const cv2Blocks = useMemo(() => draft.cv2Blocks || [], [draft.cv2Blocks]);
  const cv2Count = useMemo(() => countCv2Components(cv2Blocks), [cv2Blocks]);

  const activeTemplate = useMemo(
    () => config.savedTemplates.find((t) => t.id === activeTplId) || null,
    [config.savedTemplates, activeTplId]
  );

  const isLinkedAsWelcome = Boolean(activeTplId && config.welcomer.welcomeTemplateId === activeTplId && config.welcomer.welcomeMessageType === 'template');

  const lastSentForActive = useMemo(() => {
    const list = activeTemplate?.sentMessages || [];
    return (draft.channelId ? list.find((s) => s.channelId === draft.channelId) : undefined) || list[0] || null;
  }, [activeTemplate, draft.channelId]);

  const filteredTemplates = useMemo(
    () =>
      config.savedTemplates.filter(
        (t) =>
          t.name.toLowerCase().includes(searchTpl.toLowerCase()) ||
          (t.draft.title || '').toLowerCase().includes(searchTpl.toLowerCase())
      ),
    [config.savedTemplates, searchTpl]
  );

  const commitDraft = useCallback(
    (updater: (prev: MessageBuilderDraft) => MessageBuilderDraft) => {
      const prev = draftRef.current;
      const next = updater(prev);
      draftRef.current = next;
      setDraftState(next);
      setUndoStack((s) => [...s.slice(-24), prev]);
      setRedoStack([]);
      onUpdate((cfg) => ({ ...cfg, messageBuilder: next }));
    },
    [onUpdate]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-24), draft]);
    draftRef.current = prev;
    setDraftState(prev);
    onUpdate((cfg) => ({ ...cfg, messageBuilder: prev }));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-24), draft]);
    draftRef.current = next;
    setDraftState(next);
    onUpdate((cfg) => ({ ...cfg, messageBuilder: next }));
  };

  // Real @napi-rs/canvas 1024x420 PNG preview
  const welcomeCardJson = JSON.stringify(welcomeCard);
  const welcomeBannerOn = draft.welcomeBannerEnabled !== false;
  const shouldRenderWelcome =
    activeTplId !== null &&
    (activeStructure === 'canvas' ||
      (activeStructure === 'embed-canvas' && welcomeBannerOn) ||
      (activeStructure === 'embed' && openSections.welcome));

  useEffect(() => {
    if (!shouldRenderWelcome) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setWelcomePreviewLoading(true);
      setWelcomePreviewError(null);
      try {
        const blob = await zenithApi.fetchWelcomePreviewBlob(
          guild.id,
          JSON.parse(welcomeCardJson) as Record<string, unknown>,
          controller.signal
        );
        const url = URL.createObjectURL(blob);
        if (prevObjectUrlRef.current) URL.revokeObjectURL(prevObjectUrlRef.current);
        prevObjectUrlRef.current = url;
        setWelcomePreviewUrl(url);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setWelcomePreviewError((err as Error).message || 'Could not render preview.');
        }
      } finally {
        setWelcomePreviewLoading(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [guild.id, welcomeCardJson, shouldRenderWelcome]);

  useEffect(() => {
    return () => {
      if (prevObjectUrlRef.current) URL.revokeObjectURL(prevObjectUrlRef.current);
    };
  }, []);

  const uploadToSlot = async (slotKey: string, file: File, onUrl: (url: string) => void) => {
    if (file.size > 8 * 1024 * 1024) {
      onToast('error', 'Image must be 8 MB or smaller.');
      return;
    }
    setUploadingSlot(slotKey);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const res = await zenithApi.uploadImage(guild.id, { dataUrl, filename: file.name });
      onUrl(res.url);
      onToast('success', `Uploaded ${res.filename} (${Math.round(res.size / 1024)} KB).`);
    } catch (err) {
      onToast('error', (err as Error).message || 'Upload failed.');
    } finally {
      setUploadingSlot(null);
    }
  };

  // Recursive CV2 update helper
  const mapCv2Blocks = (blocks: CV2Block[], fn: (b: CV2Block) => CV2Block): CV2Block[] =>
    blocks.map((b) => {
      const updated = fn(b);
      if (updated.children?.length) {
        return { ...updated, children: mapCv2Blocks(updated.children, fn) };
      }
      return updated;
    });

  const updateCv2Block = (blockId: string, updater: (b: CV2Block) => CV2Block) => {
    commitDraft((prev) => ({
      ...prev,
      cv2Blocks: mapCv2Blocks(prev.cv2Blocks || [], (b) => (b.id === blockId ? updater(b) : b)),
    }));
  };

  const insertTextToken = (token: string) => {
    const target = lastFocusedRef.current;
    if (target.kind === 'cv2') {
      updateCv2Block(target.blockId, (b) => ({
        ...b,
        [target.field]: `${String(b[target.field] || '')}${token}`,
      }));
    } else if (target.kind === 'wc') {
      commitDraft((prev) => {
        const wc = normalizeWelcomeCard(prev);
        return { ...prev, welcomeCard: { ...wc, [target.key]: { ...wc[target.key], text: `${wc[target.key].text}${token}` } } };
      });
    } else {
      commitDraft((prev) => ({ ...prev, [target.key]: `${String(prev[target.key] || '')}${token}` }));
    }
    onToast('info', `Inserted ${token}`);
  };

  const handleInsertMentionSelect = () => {
    if (!mentionPick) {
      onToast('error', 'Choose a channel or role first.');
      return;
    }
    insertTextToken(mentionPick);
  };

  const handleInsertUserId = () => {
    const cleaned = userIdInput.replace(/\D/g, '');
    if (!cleaned || cleaned.length < 5) {
      onToast('error', 'Enter a valid numeric Discord user ID.');
      return;
    }
    insertTextToken(`<@${cleaned}>`);
    setUserIdInput('');
  };

  const loadTemplate = (tpl: SavedTemplate) => {
    const hydrated: MessageBuilderDraft = {
      ...tpl.draft,
      structureType: tpl.structureType || tpl.draft.structureType || 'embed',
      authorIconUrl: tpl.draft.authorIconUrl || tpl.draft.authorAvatarUrl || '',
      footerIconUrl: tpl.draft.footerIconUrl || '',
      standaloneBannerUrl: tpl.draft.standaloneBannerUrl || '',
      titleUrl: tpl.draft.titleUrl || '',
      buttons: (tpl.draft.buttons || []).map((b) => ({ ...b, row: b.row || 1 })),
      cv2Blocks: (tpl.draft.cv2Blocks || []).map(normalizeCv2Block),
      welcomeCard: normalizeWelcomeCard(tpl.draft),
      allowMentions: Boolean(tpl.draft.allowMentions),
    };
    draftRef.current = hydrated;
    setDraftState(hydrated);
    setSavedSnapshot(JSON.stringify(hydrated));
    setUndoStack([]);
    setRedoStack([]);
    setActiveTplId(tpl.id);
    setEditingName(tpl.name);
    setOpenSections((prev) => ({
      ...prev,
      welcome: hydrated.structureType === 'canvas' || hydrated.structureType === 'embed-canvas',
    }));
    onUpdate((cfg) => ({ ...cfg, messageBuilder: hydrated }));
  };

  const handleCreateTemplate = async () => {
    const name = newTplName.trim();
    if (!name) {
      onToast('error', 'Please enter a template name.');
      return;
    }
    if (config.savedTemplates.length >= MAX_TEMPLATES) {
      onToast('error', `Maximum ${MAX_TEMPLATES} templates per server.`);
      return;
    }
    const starter = createEmptyDraft(newTplType, name, draft.channelId || defaultChannelId);
    const tpl: SavedTemplate = {
      id: nextId('tpl'),
      name,
      structureType: newTplType,
      draft: starter,
      updatedAt: new Date().toISOString(),
      sentMessages: [],
    };
    const nextConfig: GuildConfig = {
      ...config,
      messageBuilder: starter,
      savedTemplates: [tpl, ...config.savedTemplates],
    };
    await onQuickSave(nextConfig, 'Message Builder', `Created ${getStructureMeta(newTplType).label} template "${name}".`);
    loadTemplate(tpl);
    setCreateOpen(false);
    setNewTplName('');
  };

  const handleAddPreset = async (preset: 'welcome' | 'cv2-rules' | 'cv2-showcase' | 'server-info' | 'announcement' | 'support-info') => {
    if (config.savedTemplates.length >= MAX_TEMPLATES) {
      onToast('error', `Maximum ${MAX_TEMPLATES} templates per server.`);
      return;
    }
    const tpl = makeStarterTemplate(preset, draft.channelId || defaultChannelId);
    const nextConfig: GuildConfig = {
      ...config,
      messageBuilder: tpl.draft,
      savedTemplates: [tpl, ...config.savedTemplates],
    };
    await onQuickSave(nextConfig, 'Message Builder', `Added starter template "${tpl.name}".`);
    loadTemplate(tpl);
  };

  const handleSaveTemplate = async () => {
    if (!activeTplId) return;
    const now = new Date().toISOString();
    const targetName = editingName.trim() || draft.title.trim() || 'Untitled Template';
    const nextTemplates = config.savedTemplates.map((t) =>
      t.id === activeTplId
        ? { ...t, name: targetName, structureType: activeStructure, draft: { ...draft, structureType: activeStructure }, updatedAt: now }
        : t
    );
    await onQuickSave({ ...config, messageBuilder: draft, savedTemplates: nextTemplates }, 'Message Builder', `Saved template "${targetName}".`);
    setEditingName(targetName);
    setSavedSnapshot(JSON.stringify(draft));
  };

  const handleDeleteTemplate = async (id: string) => {
    const remaining = config.savedTemplates.filter((t) => t.id !== id);
    await onQuickSave({ ...config, savedTemplates: remaining }, 'Message Builder', 'Deleted saved template.');
    if (activeTplId === id) {
      if (remaining[0]) loadTemplate(remaining[0]);
      else setActiveTplId(null);
    }
  };

  const handleConfirmRename = async () => {
    const trimmed = renameVal.trim();
    if (!trimmed || !activeTplId) return;
    const nextTemplates = config.savedTemplates.map((t) => (t.id === activeTplId ? { ...t, name: trimmed } : t));
    await onQuickSave({ ...config, savedTemplates: nextTemplates }, 'Message Builder', `Renamed template to "${trimmed}".`);
    setEditingName(trimmed);
    setRenameOpen(false);
  };

  const handleUseAsWelcome = async () => {
    if (!activeTplId) {
      onToast('error', 'Save or select a template first.');
      return;
    }
    const targetName = editingName.trim() || 'Welcome';
    const nextTemplates = config.savedTemplates.map((t) =>
      t.id === activeTplId
        ? { ...t, name: targetName, structureType: activeStructure, draft: { ...draft, structureType: activeStructure }, updatedAt: new Date().toISOString() }
        : t
    );
    const nextConfig: GuildConfig = {
      ...config,
      messageBuilder: draft,
      savedTemplates: nextTemplates,
      welcomer: {
        ...config.welcomer,
        welcomeEnabled: true,
        welcomeMessageType: 'template',
        welcomeTemplateId: activeTplId,
        welcomeChannelId: config.welcomer.welcomeChannelId || draft.channelId || defaultChannelId,
      },
    };
    await onQuickSave(nextConfig, 'Welcomer', `Connected "${targetName}" as the server welcome message.`);
    setSavedSnapshot(JSON.stringify(draft));
  };

  const handleExport = () => {
    const payload = JSON.stringify({ zenithTemplate: true, name: editingName, structureType: activeStructure, draft }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${editingName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'zenith-template'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('info', 'Exported template JSON.');
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; structureType?: TemplateStructureType; draft?: MessageBuilderDraft };
      if (!parsed?.draft || typeof parsed.draft !== 'object') {
        onToast('error', 'Invalid Zenith template JSON file.');
        return;
      }
      const hydrated: MessageBuilderDraft = {
        ...parsed.draft,
        structureType: parsed.structureType || parsed.draft.structureType || activeStructure,
        cv2Blocks: (parsed.draft.cv2Blocks || []).map(normalizeCv2Block),
        welcomeCard: normalizeWelcomeCard(parsed.draft),
      };
      commitDraft(() => hydrated);
      if (parsed.name) setEditingName(parsed.name);
      onToast('success', 'Imported template JSON. Click Save Template to keep it.');
    } catch {
      onToast('error', 'Could not parse JSON file.');
    }
  };

  const handleSend = async (mode: 'send' | 'update' | 'test-dm') => {
    if (mode !== 'test-dm' && !draft.channelId) {
      onToast('error', 'Select a target text channel first.');
      return;
    }
    if (mode === 'update' && !lastSentForActive) {
      onToast('error', 'Send this template once before updating.');
      return;
    }
    setSendingMode(mode);
    try {
      const res = await zenithApi.sendEmbedMessage(
        guild.id,
        { ...draft, structureType: activeStructure },
        {
          mode,
          templateId: activeTplId || undefined,
          targetMessageId: mode === 'update' ? lastSentForActive?.messageId : undefined,
          allowMentions: Boolean(draft.allowMentions),
        }
      );
      if (!res.ok || !/^\d{15,22}$/.test(res.messageId)) {
        throw new Error('Discord did not confirm the message with a real message ID.');
      }
      if (activeTplId && mode !== 'test-dm') {
        const prevSent = activeTemplate?.sentMessages || [];
        const record = { channelId: draft.channelId, messageId: res.messageId, sentAt: res.sentAt };
        const nextSent = [record, ...prevSent.filter((s) => s.messageId !== res.messageId)].slice(0, 10);
        const nextTemplates = config.savedTemplates.map((t) => (t.id === activeTplId ? { ...t, sentMessages: nextSent } : t));
        await onQuickSave({ ...config, savedTemplates: nextTemplates }, 'Message Builder', `${mode === 'update' ? 'Updated' : 'Sent'} Discord message ${res.messageId}.`);
      } else {
        onToast('success', mode === 'test-dm' ? `Test DM sent (message ID: ${res.messageId}).` : `Message sent to Discord (message ID: ${res.messageId}).`);
      }
    } catch (err) {
      onToast('error', (err as Error).message || 'Send failed.');
    } finally {
      setSendingMode(null);
    }
  };

  // Block list editor (reusable for root AND nested inside Container)
  const renderCv2List = (blocks: CV2Block[], onChangeList: (next: CV2Block[]) => void, insideContainer = false) => {
    const move = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= blocks.length) return;
      const copy = [...blocks];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      onChangeList(copy);
    };
    const remove = (idx: number) => onChangeList(blocks.filter((_, i) => i !== idx));
    const replaceAt = (idx: number, nextBlock: CV2Block) => onChangeList(blocks.map((b, i) => (i === idx ? nextBlock : b)));

    if (blocks.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-[#2a2a38] bg-[#0b0b10] py-6 text-center text-xs text-[#7c7d8e]">
          {insideContainer ? 'This container is empty. Use the toolbar above to add blocks.' : 'Click a component button above to start building your message.'}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {blocks.map((block, idx) => {
          const isContainer = block.type === 'container';
          const blockLabel =
            block.type === 'container'
              ? 'Container'
              : block.type === 'text' || block.type === 'heading'
                ? 'Text'
                : block.type === 'separator' || block.type === 'divider'
                  ? 'Separator'
                  : block.type === 'section'
                    ? 'Section'
                    : block.type === 'media-gallery' || block.type === 'banner'
                      ? 'Gallery'
                      : block.type === 'buttons'
                        ? 'Action'
                        : 'Select Menu';

          return (
            <div
              key={block.id}
              className={`rounded-xl border p-3.5 space-y-3 ${
                isContainer ? 'bg-[#0b0b10] border-[#292936]' : 'bg-[#101016] border-[#22222f]'
              }`}
            >
              {/* Block header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  {block.type === 'container' && <Box className="w-3.5 h-3.5 text-[#c084fc]" />}
                  {(block.type === 'text' || block.type === 'heading') && <AlignLeft className="w-3.5 h-3.5 text-zinc-300" />}
                  {(block.type === 'separator' || block.type === 'divider') && <Minus className="w-3.5 h-3.5 text-zinc-400" />}
                  {block.type === 'section' && <Layers className="w-3.5 h-3.5 text-sky-400" />}
                  {(block.type === 'media-gallery' || block.type === 'banner') && <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />}
                  {block.type === 'buttons' && <MousePointerClick className="w-3.5 h-3.5 text-amber-400" />}
                  {block.type === 'select-menu' && <List className="w-3.5 h-3.5 text-fuchsia-400" />}
                  <span>{blockLabel}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => move(idx, -1)}
                    className="w-6 h-6 rounded bg-[#181822] hover:bg-[#232331] border border-[#2c2c3a] text-zinc-300 inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === blocks.length - 1}
                    onClick={() => move(idx, 1)}
                    className="w-6 h-6 rounded bg-[#181822] hover:bg-[#232331] border border-[#2c2c3a] text-zinc-300 inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    className="w-6 h-6 rounded bg-[#231215] hover:bg-[#35181d] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                    title="Remove block"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Container editor */}
              {isContainer && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1.5">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={block.accentColor || '#9333ea'}
                          onChange={(e) => replaceAt(idx, { ...block, accentColor: e.target.value })}
                          className="flex-1 h-8 rounded-lg bg-[#09090d] border border-[#2a2a38] cursor-pointer p-0.5"
                        />
                        <input
                          value={block.accentColor || '#9333ea'}
                          onChange={(e) => replaceAt(idx, { ...block, accentColor: e.target.value })}
                          className="w-24 h-8 px-2 rounded-lg bg-[#09090d] border border-[#2a2a38] text-[11px] font-mono text-white"
                        />
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-300 h-8 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(block.spoiler)}
                        onChange={(e) => replaceAt(idx, { ...block, spoiler: e.target.checked })}
                        className="accent-[#ff4d52]"
                      />
                      Mark container as spoiler
                    </label>
                  </div>

                  <div className="rounded-lg bg-[#14172b]/80 border border-[#2a3566] px-3 py-2 text-[11px] text-[#9fb2ff]">
                    Add text, separators, images, sections, dropdowns, and buttons inside this card. Discord supports up to 40 total components per message.
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(['text', 'separator', 'section', 'media-gallery', 'buttons', 'select-menu'] as CV2Block['type'][]).map((t) => {
                      const labelMap: Record<string, string> = {
                        text: 'Text Display',
                        separator: 'Separator',
                        section: 'Section',
                        'media-gallery': 'Media Gallery',
                        buttons: 'Link Buttons',
                        'select-menu': 'Select Menu',
                      };
                      const iconMap: Record<string, React.FC<{ className?: string }>> = {
                        text: AlignLeft,
                        separator: Minus,
                        section: Layers,
                        'media-gallery': ImageIcon,
                        buttons: Link2,
                        'select-menu': List,
                      };
                      return (
                        <CV2ToolbarBtn
                          key={t}
                          icon={iconMap[t]}
                          label={labelMap[t]}
                          disabled={cv2Count >= MAX_CV2_COMPONENTS}
                          onClick={() => replaceAt(idx, { ...block, children: [...(block.children || []), makeCv2Block(t)] })}
                        />
                      );
                    })}
                  </div>

                  {renderCv2List(
                    block.children || [],
                    (nextChildren) => replaceAt(idx, { ...block, children: nextChildren }),
                    true
                  )}
                </div>
              )}

              {/* Text Display */}
              {(block.type === 'text' || block.type === 'heading') && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Text Display</label>
                  <textarea
                    rows={3}
                    value={block.content}
                    onFocus={() => { lastFocusedRef.current = { kind: 'cv2', blockId: block.id, field: 'content' }; }}
                    onChange={(e) => replaceAt(idx, { ...block, content: e.target.value })}
                    placeholder="## Heading&#10;> Quote line&#10;• Bullet item&#10;-# Small muted subtext"
                    className="w-full px-3 py-2 rounded-lg bg-[#08080c] border border-[#22222f] text-xs font-mono text-white focus:border-[#ff4d52]/60 focus:outline-none resize-y"
                  />
                </div>
              )}

              {/* Separator */}
              {(block.type === 'separator' || block.type === 'divider') && (
                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={block.showDivider !== false}
                      onChange={(e) => replaceAt(idx, { ...block, showDivider: e.target.checked })}
                      className="accent-[#ff4d52]"
                    />
                    Show divider line
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#8a8a9c]">Spacing:</span>
                    {(['small', 'large'] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => replaceAt(idx, { ...block, spacing: sp })}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold capitalize cursor-pointer border ${
                          (block.spacing || 'small') === sp
                            ? 'bg-[#2a1518] border-[#ff4d52]/60 text-[#ff6b70]'
                            : 'bg-[#15151e] border-[#262634] text-zinc-400'
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Section */}
              {block.type === 'section' && (
                <div className="space-y-2">
                  <input
                    value={block.title || ''}
                    onFocus={() => { lastFocusedRef.current = { kind: 'cv2', blockId: block.id, field: 'title' }; }}
                    onChange={(e) => replaceAt(idx, { ...block, title: e.target.value })}
                    placeholder="Section title"
                    className="w-full h-9 px-3 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={block.content}
                    onFocus={() => { lastFocusedRef.current = { kind: 'cv2', blockId: block.id, field: 'content' }; }}
                    onChange={(e) => replaceAt(idx, { ...block, content: e.target.value })}
                    placeholder="Section body text..."
                    className="w-full px-3 py-2 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                  />
                  <ImageSlotEditor
                    label="Thumbnail (optional)"
                    hint="Displayed on the right side of this section."
                    value={block.imageUrl || ''}
                    uploading={uploadingSlot === `cv2-${block.id}`}
                    onChange={(val) => replaceAt(idx, { ...block, imageUrl: val })}
                    onUploadFile={(file) => uploadToSlot(`cv2-${block.id}`, file, (url) => replaceAt(idx, { ...block, imageUrl: url }))}
                  />
                </div>
              )}

              {/* Media Gallery */}
              {(block.type === 'media-gallery' || block.type === 'banner') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#9090a2]">Image URLs (one per line)</label>
                    <label className="h-7 px-2.5 rounded-lg bg-[#1a1a24] hover:bg-[#242432] border border-[#2d2d3d] text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3 h-3 text-[#ff5a5f]" />
                      {uploadingSlot === `mg-${block.id}` ? 'Uploading...' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadToSlot(`mg-${block.id}`, f, (url) =>
                              replaceAt(idx, { ...block, images: [...(block.images || []), url] })
                            );
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    value={(block.images || []).join('\n')}
                    onChange={(e) =>
                      replaceAt(idx, {
                        ...block,
                        images: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="https://example.com/banner.png"
                    className="w-full px-3 py-2 rounded-lg bg-[#08080c] border border-[#22222f] text-xs font-mono text-white focus:border-[#ff4d52]/60 focus:outline-none"
                  />
                  <div className="rounded-lg bg-[#14172b]/80 border border-[#2a3566] px-3 py-1.5 text-[11px] text-[#9fb2ff]">
                    Use public HTTPS image URLs or upload images above. Each line becomes one image in Discord&apos;s Media Gallery.
                  </div>
                </div>
              )}

              {/* Link Buttons */}
              {block.type === 'buttons' && (
                <div className="space-y-2">
                  {(block.buttons || []).map((btn, bi) => (
                    <div key={btn.id} className="grid grid-cols-[54px_1fr_1.4fr_32px] gap-1.5 items-center">
                      <input
                        value={btn.emoji || ''}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            buttons: (block.buttons || []).map((x, j) => (j === bi ? { ...x, emoji: e.target.value } : x)),
                          })
                        }
                        placeholder="✨"
                        className="h-8 px-2 rounded-lg bg-[#08080c] border border-[#22222f] text-center text-xs text-white"
                      />
                      <input
                        value={btn.label}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            buttons: (block.buttons || []).map((x, j) => (j === bi ? { ...x, label: e.target.value } : x)),
                          })
                        }
                        placeholder="Button label"
                        className="h-8 px-2.5 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white"
                      />
                      <input
                        value={btn.url}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            buttons: (block.buttons || []).map((x, j) => (j === bi ? { ...x, url: e.target.value } : x)),
                          })
                        }
                        placeholder="https://..."
                        className="h-8 px-2.5 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          replaceAt(idx, { ...block, buttons: (block.buttons || []).filter((_, j) => j !== bi) })
                        }
                        className="h-8 w-8 rounded-lg bg-[#231215] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {(block.buttons || []).length < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        replaceAt(idx, {
                          ...block,
                          buttons: [...(block.buttons || []), { id: nextId('btn'), label: 'New Link', emoji: '🔗', url: 'https://discord.com', style: 'link' }],
                        })
                      }
                      className="h-7 px-2.5 rounded-lg bg-[#1a1a24] hover:bg-[#252534] border border-[#2d2d3d] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Link Button
                    </button>
                  )}
                </div>
              )}

              {/* Select Menu */}
              {block.type === 'select-menu' && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Placeholder Text</label>
                    <input
                      value={block.placeholder || ''}
                      onChange={(e) => replaceAt(idx, { ...block, placeholder: e.target.value })}
                      placeholder="Tap to expand details"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white"
                    />
                  </div>
                  {(block.options || []).map((opt, oi) => (
                    <div key={opt.id} className="grid grid-cols-[50px_1fr_1.4fr_32px] gap-1.5 items-center">
                      <input
                        value={opt.emoji || ''}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            options: (block.options || []).map((x, j) => (j === oi ? { ...x, emoji: e.target.value } : x)),
                          })
                        }
                        placeholder="📌"
                        className="h-8 px-2 rounded-lg bg-[#08080c] border border-[#22222f] text-center text-xs text-white"
                      />
                      <input
                        value={opt.label}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            options: (block.options || []).map((x, j) => (j === oi ? { ...x, label: e.target.value } : x)),
                          })
                        }
                        placeholder="Option label"
                        className="h-8 px-2.5 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white"
                      />
                      <input
                        value={opt.description || ''}
                        onChange={(e) =>
                          replaceAt(idx, {
                            ...block,
                            options: (block.options || []).map((x, j) => (j === oi ? { ...x, description: e.target.value } : x)),
                          })
                        }
                        placeholder="Short description"
                        className="h-8 px-2.5 rounded-lg bg-[#08080c] border border-[#22222f] text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          replaceAt(idx, { ...block, options: (block.options || []).filter((_, j) => j !== oi) })
                        }
                        className="h-8 w-8 rounded-lg bg-[#231215] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {(block.options || []).length < 25 && (
                    <button
                      type="button"
                      onClick={() =>
                        replaceAt(idx, {
                          ...block,
                          options: [...(block.options || []), { id: nextId('opt'), label: 'New Option', description: '', emoji: '✨' }],
                        })
                      }
                      className="h-7 px-2.5 rounded-lg bg-[#1a1a24] hover:bg-[#252534] border border-[#2d2d3d] text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Option
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportFile(f);
          e.target.value = '';
        }}
      />

      {/* Main 2-column layout matching reference screenshots */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4 items-start">
        {/* Left Sidebar: Templates */}
        <aside className="bg-[#101014] border border-[#1f1f28] rounded-2xl p-3 space-y-2.5 lg:sticky lg:top-4">
          <button
            type="button"
            onClick={() => {
              setNewTplName('');
              setNewTplType('embed');
              setCreateOpen(true);
            }}
            className="w-full h-9 rounded-lg bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-[0_0_16px_rgba(255,77,82,0.22)]"
          >
            <Plus className="w-3.5 h-3.5" /> New Template
          </button>

          <button
            type="button"
            onClick={() => setVarsOpen(true)}
            className="w-full h-8 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#63262b] text-[#ff6b70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" /> Variables
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6e6f80] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchTpl}
              onChange={(e) => setSearchTpl(e.target.value)}
              placeholder="Search templates..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#09090d] border border-[#22222d] text-[11.5px] text-white placeholder-[#68697a] focus:border-[#ff4d52]/60 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1 px-0.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9090a2]">
              <FolderOpen className="w-3 h-3" /> Your Templates
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#181822] border border-[#292938] text-[10px] font-bold text-zinc-300">
              {config.savedTemplates.length} / {MAX_TEMPLATES}
            </span>
          </div>

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
            {filteredTemplates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#262634] px-2.5 py-4 text-center text-[11px] text-[#77788a]">
                No saved templates yet. Click above to create one!
              </div>
            ) : (
              filteredTemplates.map((tpl) => {
                const active = tpl.id === activeTplId;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => loadTemplate(tpl)}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#201114] border-[#6a282e] text-white'
                        : 'bg-[#0b0b10] border-[#1c1c26] text-zinc-300 hover:bg-[#14141c]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#ff5a5f]' : 'text-[#6c6d7e]'}`} />
                      <span className="text-[11.5px] font-semibold truncate">{tpl.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteTemplate(tpl.id);
                      }}
                      title="Delete template"
                      className="text-[#77788a] hover:text-[#ff5a5f] p-0.5 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Area */}
        <div className="space-y-4 min-w-0">
          {!activeTplId ? (
            /* Clean empty canvas matching screenshot with subtle 1-click quick starts */
            <div className="bg-[#101014] border border-[#1f1f28] rounded-2xl min-h-[540px] flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#1f1215] border border-[#52242a] flex items-center justify-center mb-4">
                <Mail className="w-6 h-6 text-[#ff5a5f]" />
              </div>
              <h2 className="text-xl font-extrabold text-white">Message Builder</h2>
              <p className="text-xs text-[#8a8a9c] max-w-md mt-1.5">
                Design high-quality, reusable message templates, Components V2 cards, and welcome banners for your server. 100% free.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() => handleAddPreset('welcome')}
                  className="h-9 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Start Welcome Embed
                </button>
                <button
                  type="button"
                  onClick={() => handleAddPreset('cv2-rules')}
                  className="h-9 px-4 rounded-lg bg-[#161621] hover:bg-[#1e1e2c] border border-[#2c2c3d] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#4ade80]" /> Server Rules (CV2)
                </button>
                <button
                  type="button"
                  onClick={() => handleAddPreset('cv2-showcase')}
                  className="h-9 px-4 rounded-lg bg-[#161621] hover:bg-[#1e1e2c] border border-[#2c2c3d] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Box className="w-3.5 h-3.5 text-[#c084fc]" /> Server Showcase (CV2)
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Top Action Bar matching screenshots */}
              <div className="bg-[#101014] border border-[#1f1f28] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9a9aad]">Template Type:</span>
                  <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${structMeta.badgeCls}`}>
                    {structMeta.label}
                  </span>
                  {isDirty && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#2c1f0e] border border-[#664b19] text-[#fbbf24]">
                      Unsaved
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={draft.channelId}
                    onChange={(e) => commitDraft((prev) => ({ ...prev, channelId: e.target.value }))}
                    className="h-8 px-2.5 rounded-lg bg-[#09090d] border border-[#262634] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none max-w-[190px]"
                  >
                    <option value="">Select channel...</option>
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={sendingMode !== null}
                    onClick={() => handleSend('send')}
                    className="h-8 px-3 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3 h-3" /> {sendingMode === 'send' ? 'Sending...' : 'Send'}
                  </button>

                  <button
                    type="button"
                    onClick={handleExport}
                    className="h-8 px-2.5 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#5a252a] text-[#ff7b7f] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> Export
                  </button>

                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="h-8 px-2.5 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#5a252a] text-[#ff7b7f] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> Import
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveTemplate}
                    className="h-8 px-3 rounded-lg bg-[#ff4d52] hover:bg-[#ff5f64] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3 h-3" /> Save Template
                  </button>

                  <button
                    type="button"
                    disabled={undoStack.length === 0}
                    onClick={handleUndo}
                    title="Undo"
                    className="h-8 w-8 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#5a252a] text-[#ff7b7f] inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={redoStack.length === 0}
                    onClick={handleRedo}
                    title="Redo"
                    className="h-8 w-8 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#5a252a] text-[#ff7b7f] inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRenameVal(editingName);
                      setRenameOpen(true);
                    }}
                    title="Rename template"
                    className="h-8 w-8 rounded-lg bg-[#181013] hover:bg-[#241519] border border-[#5a252a] text-[#ff7b7f] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(activeTplId)}
                    title="Delete template"
                    className="h-8 w-8 rounded-lg bg-[#231215] hover:bg-[#35181d] border border-[#63262b] text-[#ff5a5f] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Studio Body: Editor + Sticky Live Preview */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
                {/* LEFT EDITOR */}
                <div className="bg-[#101014] border border-[#1f1f28] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
                  {activeStructure === 'cv2' ? (
                    /* ================= COMPONENTS V2 STUDIO ================= */
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h2 className="text-lg font-extrabold text-white">Components V2 Studio</h2>
                          <p className="text-xs text-[#8a8a9c] mt-0.5">
                            Build a Discord-native message with text, containers, sections, galleries, dropdowns, and buttons. Preview every change before sending.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: makeStarterCv2Rules() }))}
                            className="h-7 px-2.5 rounded-lg bg-[#161621] hover:bg-[#202030] border border-[#2c2c3d] text-[10.5px] font-bold text-zinc-200 cursor-pointer"
                          >
                            Load Rules Preset
                          </button>
                          <button
                            type="button"
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: makeStarterCv2Showcase() }))}
                            className="h-7 px-2.5 rounded-lg bg-[#161621] hover:bg-[#202030] border border-[#2c2c3d] text-[10.5px] font-bold text-zinc-200 cursor-pointer"
                          >
                            Load Showcase Preset
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Template Name</label>
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          placeholder="e.g. Server Rules."
                          className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs font-semibold text-white focus:border-[#ff4d52]/60 focus:outline-none"
                        />
                      </div>

                      <div className="rounded-xl bg-[#14172b]/80 border border-[#2a3566] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-[#9fb2ff]">
                        <span className="inline-flex items-center gap-2">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          Add blocks and use the arrows to reorder them. Discord supports up to 40 components per message; image URLs must be publicly accessible.
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#0c0e1c] border border-[#32407c] font-bold shrink-0">
                          {cv2Count} / {MAX_CV2_COMPONENTS}
                        </span>
                      </div>

                      {/* Mention & User ID Inserters */}
                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Insert a Channel or Role Mention</label>
                          <div className="flex gap-2">
                            <select
                              value={mentionPick}
                              onChange={(e) => setMentionPick(e.target.value)}
                              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            >
                              <option value="">Choose a channel or role</option>
                              <optgroup label="Channels">
                                {guild.channels.map((c) => (
                                  <option key={c.id} value={`{channel:${c.name}}`}># {c.name}</option>
                                ))}
                              </optgroup>
                              <optgroup label="Roles">
                                {guild.roles.map((r) => (
                                  <option key={r.id} value={`{role:${r.name}}`}>@ {r.name}</option>
                                ))}
                              </optgroup>
                            </select>
                            <button
                              type="button"
                              onClick={handleInsertMentionSelect}
                              className="h-9 px-3 rounded-lg bg-[#241215] hover:bg-[#35181d] border border-[#63262b] text-[#ff6b70] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <AtSign className="w-3.5 h-3.5" /> Insert mention
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Insert a User by ID</label>
                          <div className="flex gap-2">
                            <input
                              value={userIdInput}
                              onChange={(e) => setUserIdInput(e.target.value)}
                              placeholder="Discord user ID"
                              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs font-mono text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleInsertUserId}
                              className="h-9 px-3 rounded-lg bg-[#241215] hover:bg-[#35181d] border border-[#63262b] text-[#ff6b70] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <UserPlus className="w-3.5 h-3.5" /> Insert user
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#7c7d8e]">
                          Focus a text field first. Mentions display normally but will not ping members when a template is sent from the dashboard.
                        </p>
                      </div>

                      {/* Add a component toolbar */}
                      <div className="space-y-2.5 pt-1 border-t border-[#1c1c28]">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">Add a component</span>
                          <span className="text-[11px] text-[#7c7d8e]">Choose a block to start building your message</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <CV2ToolbarBtn
                            icon={AlignLeft}
                            label="Text Display"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('text')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={Minus}
                            label="Separator"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('separator')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={Layers}
                            label="Section"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('section')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={Box}
                            label="Container"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('container')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={ImageIcon}
                            label="Media Gallery"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('media-gallery')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={Link2}
                            label="Link Buttons"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('buttons')] }))}
                          />
                          <CV2ToolbarBtn
                            icon={List}
                            label="Select Menu"
                            disabled={cv2Count >= MAX_CV2_COMPONENTS}
                            onClick={() => commitDraft((p) => ({ ...p, cv2Blocks: [...(p.cv2Blocks || []), makeCv2Block('select-menu')] }))}
                          />
                        </div>
                      </div>

                      {renderCv2List(cv2Blocks, (next) => commitDraft((p) => ({ ...p, cv2Blocks: next })))}
                    </>
                  ) : activeStructure === 'embed-canvas' ? (
                    /* ================= EMBED CANVAS STUDIO (EXACT SCREENSHOT LAYOUT) ================= */
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-extrabold text-white">Embed Canvas Studio</h2>
                          <p className="text-xs text-[#8a8a9c] mt-0.5">
                            Configure your welcome embed and live 1024×420 PNG banner (<span className="font-mono text-zinc-300">welcome-card.png</span>).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleUseAsWelcome}
                          className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                            isLinkedAsWelcome
                              ? 'bg-[#10261b] border-[#1f5e3b] text-[#4ade80]'
                              : 'bg-[#1f1215] hover:bg-[#2c171b] border-[#63262b] text-[#ff6b70]'
                          }`}
                        >
                          {isLinkedAsWelcome ? <Check className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
                          {isLinkedAsWelcome ? 'Active Server Welcome' : 'Use as Server Welcome'}
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-zinc-200 mb-1.5">Template Name</label>
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          placeholder="e.g. Welcome Embed Canvas"
                          className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs font-semibold text-white focus:border-[#ff4d52]/60 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-4 rounded-xl bg-[#0e0e13] border border-[#1f1f28] p-4">
                        <div>
                          <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">
                            Message Content (Plain Text)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.content}
                            onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'content' }; }}
                            onChange={(e) => commitDraft((p) => ({ ...p, content: e.target.value }))}
                            placeholder="Welcome {user.mention} to **{server.name}**!"
                            className="w-full px-3 py-2 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">
                            Embed Color
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={/^#[0-9a-fA-F]{6}$/.test(draft.color || '') ? draft.color : '#FEE75C'}
                              onChange={(e) => commitDraft((p) => ({ ...p, color: e.target.value.toUpperCase() }))}
                              className="w-9 h-9 rounded-lg bg-[#121218] border border-[#262633] cursor-pointer p-0.5 shrink-0"
                            />
                            <input
                              value={draft.color || '#FEE75C'}
                              onChange={(e) => commitDraft((p) => ({ ...p, color: e.target.value }))}
                              placeholder="#FEE75C"
                              className="w-28 h-9 px-2.5 rounded-lg bg-[#121218] border border-[#262633] text-xs font-mono text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Author Name</label>
                            <input
                              value={draft.authorName}
                              onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'authorName' }; }}
                              onChange={(e) => commitDraft((p) => ({ ...p, authorName: e.target.value }))}
                              placeholder="{user.name}"
                              className="w-full h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Author Icon URL</label>
                            <input
                              value={draft.authorIconUrl || ''}
                              onChange={(e) => commitDraft((p) => ({ ...p, authorIconUrl: e.target.value }))}
                              placeholder="{user.avatar}"
                              className="w-full h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Embed Title</label>
                            <input
                              value={draft.title}
                              onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'title' }; }}
                              onChange={(e) => commitDraft((p) => ({ ...p, title: e.target.value }))}
                              placeholder="A new user has arrived!"
                              className="w-full h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Thumbnail URL</label>
                            <input
                              value={draft.thumbnailUrl || ''}
                              onChange={(e) => commitDraft((p) => ({ ...p, thumbnailUrl: e.target.value }))}
                              placeholder="{server.icon}"
                              className="w-full h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Description</label>
                          <textarea
                            rows={6}
                            value={draft.description}
                            onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'description' }; }}
                            onChange={(e) => commitDraft((p) => ({ ...p, description: e.target.value }))}
                            placeholder={'Hey :: {user.mention}!\nwelcome\nPlease make sure to check out:\n{channel:#server.rules}\n{channel:#information}\n{channel:#announcement}\n\nThank you for joining us!'}
                            className="w-full px-3 py-2.5 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white leading-relaxed focus:border-[#ff4d52]/60 focus:outline-none"
                          />
                        </div>

                        {/* Welcome Card Image (Banner) toggle + controls */}
                        <div className="space-y-3 pt-1 border-t border-[#1e1e28]">
                          <div className="flex items-center justify-between gap-3 pt-2">
                            <div>
                              <p className="text-[12.5px] font-bold text-white">Welcome Card Image (Banner)</p>
                              <p className="text-[10.5px] text-[#8a8a9c]">
                                Dynamic <span className="font-mono text-zinc-300">1024×420 PNG</span> attached as <span className="font-mono text-zinc-300">attachment://welcome-card.png</span>
                              </p>
                            </div>
                            <ToggleSwitch
                              checked={welcomeBannerOn}
                              onChange={(next) => commitDraft((p) => ({ ...p, welcomeBannerEnabled: next }))}
                              label="Toggle Welcome Card Image (Banner)"
                            />
                          </div>

                          {welcomeBannerOn && (
                            <div className="rounded-xl bg-[#09090d] border border-[#232332] p-3.5 space-y-3">
                              <ImageSlotEditor
                                label="Background Image URL / Upload"
                                hint="Fallback: dark #110d1b with neon purple geometric edges. Recommended: 1024×420."
                                value={welcomeCard.bgImageUrl}
                                uploading={uploadingSlot === 'wc-bg'}
                                onChange={(val) =>
                                  commitDraft((p) => ({
                                    ...p,
                                    welcomeCard: {
                                      ...normalizeWelcomeCard(p),
                                      bgType: val.trim() ? 'image' : 'gradient',
                                      bgImageUrl: val,
                                    },
                                  }))
                                }
                                onUploadFile={(f) =>
                                  uploadToSlot('wc-bg', f, (url) =>
                                    commitDraft((p) => ({
                                      ...p,
                                      welcomeCard: {
                                        ...normalizeWelcomeCard(p),
                                        bgType: 'image',
                                        bgImageUrl: url,
                                      },
                                    }))
                                  )
                                }
                              />

                              <div className="flex items-center justify-between rounded-lg bg-[#121218] border border-[#262633] px-3 py-2">
                                <span className="text-xs font-semibold text-zinc-200">Show Avatar (centered with purple glow ring)</span>
                                <ToggleSwitch
                                  checked={welcomeCard.showAvatar}
                                  onChange={(next) =>
                                    commitDraft((p) => ({
                                      ...p,
                                      welcomeCard: { ...normalizeWelcomeCard(p), showAvatar: next },
                                    }))
                                  }
                                  label="Show Avatar"
                                />
                              </div>

                              <div className="space-y-2">
                                {([
                                  ['line1', 'Line 1 (bold, large)', '{username}'],
                                  ['line2', 'Line 2 (medium)', 'Welcome to the server!'],
                                  ['line3', 'Line 3 (ordinal count)', '{ordinal} member!'],
                                ] as const).map(([lineKey, lbl, placeholder]) => (
                                  <div key={lineKey} className="grid grid-cols-[128px_1fr] gap-2 items-center">
                                    <span className="text-[11px] font-semibold text-[#9a9aad]">{lbl}</span>
                                    <input
                                      value={welcomeCard[lineKey].text}
                                      onFocus={() => { lastFocusedRef.current = { kind: 'wc', key: lineKey }; }}
                                      onChange={(e) =>
                                        commitDraft((p) => {
                                          const wc = normalizeWelcomeCard(p);
                                          return {
                                            ...p,
                                            welcomeCard: { ...wc, [lineKey]: { ...wc[lineKey], text: e.target.value } },
                                          };
                                        })
                                      }
                                      placeholder={placeholder}
                                      className="h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-[12px] font-bold text-zinc-100 mb-1.5">Footer Text</label>
                          <input
                            value={draft.footerText}
                            onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'footerText' }; }}
                            onChange={(e) => commitDraft((p) => ({ ...p, footerText: e.target.value }))}
                            placeholder="You are {ordinal} member!"
                            className="w-full h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                          />
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[12.5px] font-bold text-white">Include Timestamp</span>
                          <ToggleSwitch
                            checked={draft.includeTimestamp}
                            onChange={(next) => commitDraft((p) => ({ ...p, includeTimestamp: next }))}
                            label="Include Timestamp"
                          />
                        </div>

                        {/* Link Buttons (URL) */}
                        <div className="space-y-2.5 pt-2 border-t border-[#1e1e28]">
                          <div className="flex items-center justify-between">
                            <span className="text-[12.5px] font-bold text-white">Link Buttons (URL)</span>
                            {(draft.buttons || []).length < MAX_BUTTONS && (
                              <button
                                type="button"
                                onClick={() =>
                                  commitDraft((p) => ({
                                    ...p,
                                    buttons: [
                                      ...(p.buttons || []),
                                      { id: nextId('btn'), label: 'New Link', emoji: '🔗', url: '', row: 1, style: 'link' },
                                    ],
                                  }))
                                }
                                className="h-7 px-2.5 rounded-lg bg-[#181822] hover:bg-[#232332] border border-[#2d2d3d] text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> Add Button
                              </button>
                            )}
                          </div>
                          {(draft.buttons || []).length === 0 ? (
                            <p className="text-[11px] text-[#7c7c8e]">No link buttons added yet. Click &quot;Add Button&quot; to add Information, Rules, or Announcement links.</p>
                          ) : (
                            <div className="space-y-2">
                              {(draft.buttons || []).map((btn: MessageButtonItem, bi) => (
                                <div key={btn.id} className="grid grid-cols-[120px_1fr_32px] gap-2 items-center">
                                  <input
                                    value={btn.label}
                                    onChange={(e) =>
                                      commitDraft((p) => ({
                                        ...p,
                                        buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, label: e.target.value } : x)),
                                      }))
                                    }
                                    placeholder="Label"
                                    className="h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs font-semibold text-white"
                                  />
                                  <input
                                    value={btn.url}
                                    onChange={(e) =>
                                      commitDraft((p) => ({
                                        ...p,
                                        buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, url: e.target.value } : x)),
                                      }))
                                    }
                                    placeholder="https://..."
                                    className="h-9 px-3 rounded-lg bg-[#121218] border border-[#262633] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      commitDraft((p) => ({
                                        ...p,
                                        buttons: (p.buttons || []).filter((_, j) => j !== bi),
                                      }))
                                    }
                                    className="h-9 w-8 rounded-lg bg-[#231215] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                                    aria-label="Remove button"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1e1e28]">
                          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(draft.allowMentions)}
                              onChange={(e) => commitDraft((p) => ({ ...p, allowMentions: e.target.checked }))}
                              className="accent-[#ff4d52]"
                            />
                            Allow mentions to ping
                          </label>
                          <div className="flex items-center gap-2">
                            {lastSentForActive && (
                              <button
                                type="button"
                                disabled={sendingMode !== null}
                                onClick={() => handleSend('update')}
                                className="h-8 px-3 rounded-lg bg-[#161621] hover:bg-[#202030] border border-[#2d2d3d] text-xs font-bold text-white cursor-pointer"
                              >
                                {sendingMode === 'update' ? 'Updating...' : 'Update sent'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={sendingMode !== null}
                              onClick={() => handleSend('test-dm')}
                              className="h-8 px-3 rounded-lg bg-[#1f1215] hover:bg-[#2e181d] border border-[#63262b] text-xs font-bold text-[#ff6b70] cursor-pointer"
                            >
                              {sendingMode === 'test-dm' ? 'Sending...' : 'Send Test DM'}
                            </button>
                            {isDirty && (
                              <button
                                type="button"
                                onClick={() => {
                                  const restored = JSON.parse(savedSnapshot) as MessageBuilderDraft;
                                  draftRef.current = restored;
                                  setDraftState(restored);
                                  onUpdate((cfg) => ({ ...cfg, messageBuilder: restored }));
                                }}
                                className="h-8 px-2.5 rounded-lg bg-[#161621] border border-[#2c2c3d] text-xs text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> Revert
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* ================= WELCOME / EMBED / CANVAS STUDIO ================= */
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-extrabold text-white">{structMeta.label} Studio</h2>
                          <p className="text-xs text-[#8a8a9c] mt-0.5">
                            Easy all-in-one editor — customize text, images, buttons, and a real 1024×420 PNG welcome card. Connect straight to Welcomer in one click.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleUseAsWelcome}
                          className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                            isLinkedAsWelcome
                              ? 'bg-[#10261b] border-[#1f5e3b] text-[#4ade80]'
                              : 'bg-[#1f1215] hover:bg-[#2c171b] border-[#63262b] text-[#ff6b70]'
                          }`}
                        >
                          {isLinkedAsWelcome ? <Check className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
                          {isLinkedAsWelcome ? 'Active Server Welcome' : 'Use as Server Welcome'}
                        </button>
                      </div>

                      {/* Quick Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          ['welcome', 'Welcome Embed'],
                          ['server-info', 'Server Info'],
                          ['announcement', 'Announcement'],
                          ['support-info', 'Support Info'],
                        ] as const).map(([presetId, label]) => (
                          <button
                            key={presetId}
                            type="button"
                            onClick={() => handleAddPreset(presetId)}
                            className="h-7 px-2.5 rounded-lg bg-[#161621] hover:bg-[#202030] border border-[#2c2c3d] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                          >
                            + {label}
                          </button>
                        ))}
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Template Name</label>
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          placeholder="e.g. Welcome Card"
                          className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs font-semibold text-white focus:border-[#ff4d52]/60 focus:outline-none"
                        />
                      </div>

                      {/* Mention / Variable quick insert */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="flex gap-1.5">
                            <select
                              value={mentionPick}
                              onChange={(e) => setMentionPick(e.target.value)}
                              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#09090d] border border-[#22222f] text-[11.5px] text-white"
                            >
                              <option value="">Channel or role...</option>
                              <optgroup label="Channels">
                                {guild.channels.map((c) => (
                                  <option key={c.id} value={`{channel:${c.name}}`}># {c.name}</option>
                                ))}
                              </optgroup>
                              <optgroup label="Roles">
                                {guild.roles.map((r) => (
                                  <option key={r.id} value={`{role:${r.name}}`}>@ {r.name}</option>
                                ))}
                              </optgroup>
                            </select>
                            <button
                              type="button"
                              onClick={handleInsertMentionSelect}
                              className="h-8 px-2.5 rounded-lg bg-[#241215] border border-[#63262b] text-[#ff6b70] text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              @ Insert
                            </button>
                          </div>
                          <div className="flex gap-1.5">
                            <input
                              value={userIdInput}
                              onChange={(e) => setUserIdInput(e.target.value)}
                              placeholder="Discord user ID"
                              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#09090d] border border-[#22222f] text-[11.5px] font-mono text-white"
                            />
                            <button
                              type="button"
                              onClick={handleInsertUserId}
                              className="h-8 px-2.5 rounded-lg bg-[#241215] border border-[#63262b] text-[#ff6b70] text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              Insert user
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_VARIABLES.map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => insertTextToken(v)}
                              className="px-2 py-0.5 rounded bg-[#181822] hover:bg-[#251519] border border-[#2c2c3c] hover:border-[#63262b] text-[10.5px] font-mono font-bold text-[#ff7b7f] cursor-pointer"
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 1. Message */}
                      <Accordion
                        title="Message Content"
                        subtitle="Plain text shown above the embed card (max 2000 chars)."
                        icon={MessageSquare}
                        badge={`${(draft.content || '').length}/2000`}
                        open={openSections.message}
                        onToggle={() => setOpenSections((p) => ({ ...p, message: !p.message }))}
                      >
                        <textarea
                          rows={2}
                          value={draft.content}
                          onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'content' }; }}
                          onChange={(e) => commitDraft((p) => ({ ...p, content: e.target.value }))}
                          placeholder="Welcome {user} to **{server}**!"
                          className="w-full px-3 py-2 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                        />
                      </Accordion>

                      {/* 2. Embed */}
                      {activeStructure !== 'canvas' && (
                        <Accordion
                          title="Embed"
                          subtitle="Author, title, description, accent color, footer, and timestamp."
                          icon={Layers}
                          open={openSections.embed}
                          onToggle={() => setOpenSections((p) => ({ ...p, embed: !p.embed }))}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Author Name</label>
                              <input
                                value={draft.authorName}
                                onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'authorName' }; }}
                                onChange={(e) => commitDraft((p) => ({ ...p, authorName: e.target.value }))}
                                placeholder="{username}"
                                className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Left Bar Color</label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="color"
                                  value={draft.color || '#facc15'}
                                  onChange={(e) => commitDraft((p) => ({ ...p, color: e.target.value }))}
                                  className="w-9 h-9 rounded-lg bg-[#09090d] border border-[#22222f] cursor-pointer p-0.5 shrink-0"
                                />
                                <input
                                  value={draft.color || '#facc15'}
                                  onChange={(e) => commitDraft((p) => ({ ...p, color: e.target.value }))}
                                  className="w-full h-9 px-2 rounded-lg bg-[#09090d] border border-[#22222f] text-[11px] font-mono text-white"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Title</label>
                              <input
                                value={draft.title}
                                onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'title' }; }}
                                onChange={(e) => commitDraft((p) => ({ ...p, title: e.target.value }))}
                                placeholder="A new user has arrived!"
                                className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Title Link (HTTPS)</label>
                              <input
                                value={draft.titleUrl || ''}
                                onChange={(e) => commitDraft((p) => ({ ...p, titleUrl: e.target.value }))}
                                placeholder="https://..."
                                className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Description</label>
                            <textarea
                              rows={4}
                              value={draft.description}
                              onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'description' }; }}
                              onChange={(e) => commitDraft((p) => ({ ...p, description: e.target.value }))}
                              placeholder="Write your embed description..."
                              className="w-full px-3 py-2 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white focus:border-[#ff4d52]/60 focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 items-end">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Footer Text</label>
                              <input
                                value={draft.footerText}
                                onFocus={() => { lastFocusedRef.current = { kind: 'draft', key: 'footerText' }; }}
                                onChange={(e) => commitDraft((p) => ({ ...p, footerText: e.target.value }))}
                                placeholder="You are {ordinal} member!"
                                className="w-full h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                              />
                            </div>
                            <label className="h-9 inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.includeTimestamp}
                                onChange={(e) => commitDraft((p) => ({ ...p, includeTimestamp: e.target.checked }))}
                                className="accent-[#ff4d52]"
                              />
                              Timestamp
                            </label>
                          </div>
                        </Accordion>
                      )}

                      {/* 3. Images (5 separate slots) */}
                      <Accordion
                        title="Images"
                        subtitle="Separate upload/URL slots for Author Icon, Thumbnail, Main Image, Footer Icon & Banner."
                        icon={ImageIcon}
                        open={openSections.images}
                        onToggle={() => setOpenSections((p) => ({ ...p, images: !p.images }))}
                      >
                        <ImageSlotEditor
                          label="Author Icon"
                          hint="Small circular icon beside the author name."
                          value={draft.authorIconUrl || ''}
                          uploading={uploadingSlot === 'authorIcon'}
                          onChange={(val) => commitDraft((p) => ({ ...p, authorIconUrl: val }))}
                          onUploadFile={(f) => uploadToSlot('authorIcon', f, (url) => commitDraft((p) => ({ ...p, authorIconUrl: url })))}
                        />
                        <ImageSlotEditor
                          label="Thumbnail (Top Right)"
                          hint="Square icon shown on the top right of the embed."
                          value={draft.thumbnailUrl || ''}
                          uploading={uploadingSlot === 'thumbnail'}
                          onChange={(val) => commitDraft((p) => ({ ...p, thumbnailUrl: val }))}
                          onUploadFile={(f) => uploadToSlot('thumbnail', f, (url) => commitDraft((p) => ({ ...p, thumbnailUrl: url })))}
                        />
                        <ImageSlotEditor
                          label="Main Image"
                          hint="Large image inside the embed (used if Welcome Card is not active)."
                          value={draft.imageUrl || ''}
                          uploading={uploadingSlot === 'image'}
                          onChange={(val) => commitDraft((p) => ({ ...p, imageUrl: val }))}
                          onUploadFile={(f) => uploadToSlot('image', f, (url) => commitDraft((p) => ({ ...p, imageUrl: url })))}
                        />
                        <ImageSlotEditor
                          label="Footer Icon"
                          hint="Small circular icon beside the footer text."
                          value={draft.footerIconUrl || ''}
                          uploading={uploadingSlot === 'footerIcon'}
                          onChange={(val) => commitDraft((p) => ({ ...p, footerIconUrl: val }))}
                          onUploadFile={(f) => uploadToSlot('footerIcon', f, (url) => commitDraft((p) => ({ ...p, footerIconUrl: url })))}
                        />
                        <ImageSlotEditor
                          label="Standalone Banner"
                          hint="Separate wide image posted cleanly below the message."
                          value={draft.standaloneBannerUrl || ''}
                          uploading={uploadingSlot === 'banner'}
                          onChange={(val) => commitDraft((p) => ({ ...p, standaloneBannerUrl: val }))}
                          onUploadFile={(f) => uploadToSlot('banner', f, (url) => commitDraft((p) => ({ ...p, standaloneBannerUrl: url })))}
                        />
                      </Accordion>

                      {/* 4. Fields */}
                      {activeStructure !== 'canvas' && (
                        <Accordion
                          title="Fields"
                          subtitle="Add structured columns inside your embed (max 25)."
                          icon={Layers}
                          badge={`${(draft.fields || []).length}/${MAX_FIELDS}`}
                          open={openSections.fields}
                          onToggle={() => setOpenSections((p) => ({ ...p, fields: !p.fields }))}
                        >
                          {(draft.fields || []).map((f: EmbedField, fi) => (
                            <div key={f.id} className="rounded-lg bg-[#09090d] border border-[#22222f] p-2.5 space-y-2">
                              <div className="flex items-center gap-2">
                                <input
                                  value={f.name}
                                  onChange={(e) =>
                                    commitDraft((p) => ({ ...p, fields: p.fields.map((x, j) => (j === fi ? { ...x, name: e.target.value } : x)) }))
                                  }
                                  placeholder="Field name"
                                  className="flex-1 h-8 px-2.5 rounded bg-[#101016] border border-[#262634] text-xs text-white"
                                />
                                <label className="text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={f.inline}
                                    onChange={(e) =>
                                      commitDraft((p) => ({ ...p, fields: p.fields.map((x, j) => (j === fi ? { ...x, inline: e.target.checked } : x)) }))
                                    }
                                    className="accent-[#ff4d52]"
                                  />
                                  Inline
                                </label>
                                <button
                                  type="button"
                                  onClick={() => commitDraft((p) => ({ ...p, fields: p.fields.filter((_, j) => j !== fi) }))}
                                  className="h-8 w-8 rounded bg-[#231215] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <textarea
                                rows={2}
                                value={f.value}
                                onChange={(e) =>
                                  commitDraft((p) => ({ ...p, fields: p.fields.map((x, j) => (j === fi ? { ...x, value: e.target.value } : x)) }))
                                }
                                placeholder="Field value"
                                className="w-full px-2.5 py-1.5 rounded bg-[#101016] border border-[#262634] text-xs text-white"
                              />
                            </div>
                          ))}
                          {(draft.fields || []).length < MAX_FIELDS && (
                            <button
                              type="button"
                              onClick={() =>
                                commitDraft((p) => ({
                                  ...p,
                                  fields: [...(p.fields || []), { id: nextId('f'), name: 'New Field', value: 'Details here', inline: true }],
                                }))
                              }
                              className="h-8 px-3 rounded-lg bg-[#1a1a24] hover:bg-[#242432] border border-[#2d2d3d] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add Field
                            </button>
                          )}
                        </Accordion>
                      )}

                      {/* 5. Welcome Image (Real 1024x420 PNG via @napi-rs/canvas) */}
                      <Accordion
                        title="Welcome Image (1024×420 PNG)"
                        subtitle="Server-rendered PNG banner — avatar strictly above 3 text lines with zero overlap."
                        icon={FileImage}
                        badge="FREE"
                        open={openSections.welcome}
                        onToggle={() => setOpenSections((p) => ({ ...p, welcome: !p.welcome }))}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Background Type</label>
                            <select
                              value={welcomeCard.bgType}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), bgType: e.target.value as WelcomeCardConfig['bgType'] } }))
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            >
                              <option value="gradient">Angular Gradient</option>
                              <option value="solid">Solid Color</option>
                              <option value="image">Custom Image</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Base Color</label>
                            <input
                              type="color"
                              value={welcomeCard.bgColor1}
                              onChange={(e) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), bgColor1: e.target.value } }))}
                              className="w-full h-9 rounded-lg bg-[#09090d] border border-[#22222f] p-0.5 cursor-pointer"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Accent Color</label>
                            <input
                              type="color"
                              value={welcomeCard.bgColor2}
                              onChange={(e) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), bgColor2: e.target.value } }))}
                              className="w-full h-9 rounded-lg bg-[#09090d] border border-[#22222f] p-0.5 cursor-pointer"
                            />
                          </div>
                        </div>

                        {welcomeCard.bgType === 'image' && (
                          <ImageSlotEditor
                            label="Welcome Card Background Image"
                            hint="Best at 1024×420 or 16:9."
                            value={welcomeCard.bgImageUrl}
                            uploading={uploadingSlot === 'wc-bg'}
                            onChange={(val) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), bgImageUrl: val } }))}
                            onUploadFile={(f) => uploadToSlot('wc-bg', f, (url) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), bgImageUrl: url } })))}
                          />
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                          <label className="h-9 inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={welcomeCard.showAvatar}
                              onChange={(e) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), showAvatar: e.target.checked } }))}
                              className="accent-[#ff4d52]"
                            />
                            Show Avatar
                          </label>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Shape</label>
                            <select
                              value={welcomeCard.avatarShape}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), avatarShape: e.target.value as WelcomeCardConfig['avatarShape'] } }))
                              }
                              className="w-full h-9 px-2 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            >
                              <option value="circle">Circle</option>
                              <option value="rounded">Rounded</option>
                              <option value="square">Square</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Size ({welcomeCard.avatarSize}px)</label>
                            <input
                              type="range"
                              min={64}
                              max={192}
                              value={welcomeCard.avatarSize}
                              onChange={(e) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), avatarSize: Number(e.target.value) } }))}
                              className="w-full accent-[#ff4d52]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9090a2] mb-1">Glow Color</label>
                            <input
                              type="color"
                              value={welcomeCard.glowColor}
                              onChange={(e) => commitDraft((p) => ({ ...p, welcomeCard: { ...normalizeWelcomeCard(p), glowColor: e.target.value } }))}
                              className="w-full h-9 rounded-lg bg-[#09090d] border border-[#22222f] p-0.5 cursor-pointer"
                            />
                          </div>
                        </div>

                        {(['line1', 'line2', 'line3'] as const).map((lineKey, li) => (
                          <div key={lineKey} className="grid grid-cols-[1fr_72px_42px] gap-2 items-center">
                            <input
                              value={welcomeCard[lineKey].text}
                              onFocus={() => { lastFocusedRef.current = { kind: 'wc', key: lineKey }; }}
                              onChange={(e) =>
                                commitDraft((p) => {
                                  const wc = normalizeWelcomeCard(p);
                                  return { ...p, welcomeCard: { ...wc, [lineKey]: { ...wc[lineKey], text: e.target.value } } };
                                })
                              }
                              placeholder={`Line ${li + 1} text`}
                              className="h-9 px-3 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            />
                            <input
                              type="number"
                              min={16}
                              max={72}
                              value={welcomeCard[lineKey].size}
                              onChange={(e) =>
                                commitDraft((p) => {
                                  const wc = normalizeWelcomeCard(p);
                                  return { ...p, welcomeCard: { ...wc, [lineKey]: { ...wc[lineKey], size: Number(e.target.value) || 30 } } };
                                })
                              }
                              className="h-9 px-2 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white text-center"
                            />
                            <input
                              type="color"
                              value={welcomeCard[lineKey].color}
                              onChange={(e) =>
                                commitDraft((p) => {
                                  const wc = normalizeWelcomeCard(p);
                                  return { ...p, welcomeCard: { ...wc, [lineKey]: { ...wc[lineKey], color: e.target.value } } };
                                })
                              }
                              className="h-9 w-full rounded-lg bg-[#09090d] border border-[#22222f] p-0.5 cursor-pointer"
                            />
                          </div>
                        ))}
                      </Accordion>

                      {/* 6. Link Buttons */}
                      <Accordion
                        title="Buttons"
                        subtitle="Link buttons shown under your message (max 25 across rows 1–5)."
                        icon={Link2}
                        badge={`${(draft.buttons || []).length}/${MAX_BUTTONS}`}
                        open={openSections.buttons}
                        onToggle={() => setOpenSections((p) => ({ ...p, buttons: !p.buttons }))}
                      >
                        {(draft.buttons || []).map((btn: MessageButtonItem, bi) => (
                          <div key={btn.id} className="grid grid-cols-[50px_1fr_1.4fr_62px_32px] gap-1.5 items-center">
                            <input
                              value={btn.emoji || ''}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, emoji: e.target.value } : x)) }))
                              }
                              placeholder="🧭"
                              className="h-8 px-1.5 rounded-lg bg-[#09090d] border border-[#22222f] text-center text-xs text-white"
                            />
                            <input
                              value={btn.label}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, label: e.target.value } : x)) }))
                              }
                              placeholder="Label"
                              className="h-8 px-2.5 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            />
                            <input
                              value={btn.url}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, url: e.target.value } : x)) }))
                              }
                              placeholder="https://..."
                              className="h-8 px-2.5 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            />
                            <select
                              value={btn.row || 1}
                              onChange={(e) =>
                                commitDraft((p) => ({ ...p, buttons: (p.buttons || []).map((x, j) => (j === bi ? { ...x, row: Number(e.target.value) } : x)) }))
                              }
                              className="h-8 px-1.5 rounded-lg bg-[#09090d] border border-[#22222f] text-xs text-white"
                            >
                              {[1, 2, 3, 4, 5].map((r) => (
                                <option key={r} value={r}>R{r}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => commitDraft((p) => ({ ...p, buttons: (p.buttons || []).filter((_, j) => j !== bi) }))}
                              className="h-8 w-8 rounded-lg bg-[#231215] border border-[#52242a] text-[#ff6b70] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                        {(draft.buttons || []).length < MAX_BUTTONS && (
                          <button
                            type="button"
                            onClick={() =>
                              commitDraft((p) => ({
                                ...p,
                                buttons: [...(p.buttons || []), { id: nextId('btn'), label: 'New Link', emoji: '🔗', url: 'https://discord.com', row: 1, style: 'link' }],
                              }))
                            }
                            className="h-8 px-3 rounded-lg bg-[#1a1a24] hover:bg-[#242432] border border-[#2d2d3d] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Button
                          </button>
                        )}
                      </Accordion>

                      {/* 7. Send Options */}
                      <Accordion
                        title="Send & Sync Controls"
                        subtitle="Control mention pings, update a sent message, or test via DM."
                        icon={Send}
                        open={openSections.send}
                        onToggle={() => setOpenSections((p) => ({ ...p, send: !p.send }))}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(draft.allowMentions)}
                              onChange={(e) => commitDraft((p) => ({ ...p, allowMentions: e.target.checked }))}
                              className="accent-[#ff4d52]"
                            />
                            Allow mentions to ping members when sent
                          </label>
                          <div className="flex items-center gap-2">
                            {lastSentForActive && (
                              <button
                                type="button"
                                disabled={sendingMode !== null}
                                onClick={() => handleSend('update')}
                                className="h-8 px-3 rounded-lg bg-[#161621] hover:bg-[#202030] border border-[#2d2d3d] text-xs font-bold text-white cursor-pointer"
                              >
                                {sendingMode === 'update' ? 'Updating...' : 'Update sent message'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={sendingMode !== null}
                              onClick={() => handleSend('test-dm')}
                              className="h-8 px-3 rounded-lg bg-[#1f1215] hover:bg-[#2e181d] border border-[#63262b] text-xs font-bold text-[#ff6b70] cursor-pointer"
                            >
                              {sendingMode === 'test-dm' ? 'Sending...' : 'Send Test DM'}
                            </button>
                            {isDirty && (
                              <button
                                type="button"
                                onClick={() => {
                                  const restored = JSON.parse(savedSnapshot) as MessageBuilderDraft;
                                  draftRef.current = restored;
                                  setDraftState(restored);
                                  onUpdate((cfg) => ({ ...cfg, messageBuilder: restored }));
                                }}
                                className="h-8 px-2.5 rounded-lg bg-[#161621] border border-[#2c2c3d] text-xs text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> Revert
                              </button>
                            )}
                          </div>
                        </div>
                      </Accordion>
                    </>
                  )}
                </div>

                {/* RIGHT STICKY: DISCORD LIVE MESSAGE PREVIEW */}
                <aside className="bg-[#101014] border border-[#1f1f28] rounded-2xl p-4 xl:sticky xl:top-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#9090a2]">
                      <MessageSquare className="w-3.5 h-3.5 text-[#60a5fa]" /> Discord Live Message Preview
                    </span>
                    {welcomePreviewLoading && <span className="text-[10px] text-[#c084fc]">Rendering PNG...</span>}
                  </div>

                  <div className="rounded-xl bg-[#313338] border border-[#3f4147] p-4 space-y-2.5">
                    {/* Bot author header */}
                    <div className="flex items-center gap-2.5">
                      <img
                        src={config.customBot.avatarUrl || '/assets/aistudio/zenith_logo_512.png'}
                        alt="Zenith"
                        className="w-8 h-8 rounded-full object-cover shrink-0 bg-[#1e1f22]"
                      />
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[13.5px] font-bold text-[#ff5a5f] truncate">{config.customBot.name || 'Zenith'}</span>
                        <span className="px-1.5 py-[1px] rounded bg-[#5865f2] text-white text-[9.5px] font-bold uppercase inline-flex items-center gap-0.5">
                          <Check className="w-2.5 h-2.5" /> {activeStructure === 'cv2' ? 'BOT' : 'APP'}
                        </span>
                        <span className="text-[11px] text-[#949ba4]">Today at 12:06 AM</span>
                      </div>
                    </div>

                    {activeStructure === 'cv2' ? (
                      <div className="space-y-2.5 pl-10">
                        {cv2Blocks.length === 0 ? (
                          <div className="text-xs text-[#949ba4] italic">Add blocks on the left to preview your Components V2 message.</div>
                        ) : (
                          cv2Blocks.map((b) => <CV2PreviewBlock key={b.id} block={b} guildName={guild.name} preview={preview} />)
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5 pl-10">
                        {draft.content && <div>{renderMarkdownDiscord(draft.content, guild.name, preview)}</div>}

                        {activeStructure !== 'canvas' && (
                          <div
                            className="rounded-md bg-[#2b2d31] border-l-4 p-3.5 space-y-2.5"
                            style={{ borderLeftColor: draft.color || '#facc15' }}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1.5">
                                {draft.authorName && (
                                  <div className="flex items-center gap-2">
                                    {draft.authorIconUrl && isValidImageRef(draft.authorIconUrl) && (
                                      <img src={draft.authorIconUrl} alt="Author" className="w-5 h-5 rounded-full object-cover" />
                                    )}
                                    <span className="text-xs font-bold text-white">{renderInlineDiscord(draft.authorName, guild.name, preview)}</span>
                                  </div>
                                )}
                                {draft.title && (
                                  <div className="text-[14px] font-bold text-white">
                                    {draft.titleUrl && isValidHttpsUrl(draft.titleUrl) ? (
                                      <a href={draft.titleUrl} target="_blank" rel="noopener noreferrer" className="text-[#00a8fc] hover:underline">
                                        {renderInlineDiscord(draft.title, guild.name, preview)}
                                      </a>
                                    ) : (
                                      renderInlineDiscord(draft.title, guild.name, preview)
                                    )}
                                  </div>
                                )}
                                {draft.description && <div>{renderMarkdownDiscord(draft.description, guild.name, preview)}</div>}
                              </div>
                              {draft.thumbnailUrl && isValidImageRef(draft.thumbnailUrl) && (
                                <img src={draft.thumbnailUrl} alt="Thumbnail" className="w-16 h-16 rounded-lg object-cover shrink-0" />
                              )}
                            </div>

                            {(draft.fields || []).length > 0 && (
                              <div className="grid grid-cols-12 gap-2.5 pt-1">
                                {(draft.fields || []).map((f) => (
                                  <div key={f.id} className={f.inline ? 'col-span-6' : 'col-span-12'}>
                                    <div className="text-[12px] font-bold text-white">{renderInlineDiscord(f.name, guild.name, preview)}</div>
                                    <div className="text-[12px] text-[#dbdee1]">{renderMarkdownDiscord(f.value, guild.name, preview)}</div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Real 1024x420 PNG Welcome Card OR Main Image */}
                            {shouldRenderWelcome ? (
                              <div className="space-y-1">
                                <div className="rounded-lg overflow-hidden border border-white/10 bg-[#110d1b]">
                                  {welcomePreviewUrl ? (
                                    <img src={welcomePreviewUrl} alt="Welcome Card Preview" className="w-full h-auto block" />
                                  ) : welcomePreviewError ? (
                                    <div className="p-4 text-[11px] text-[#ff6b70]">{welcomePreviewError}</div>
                                  ) : (
                                    <div className="aspect-[1024/420] flex items-center justify-center text-xs text-[#a7a8b8]">
                                      Rendering 1024×420 PNG...
                                    </div>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-[#949ba4]">
                                  welcome-card.png • 1024×420 • attachment://welcome-card.png
                                </div>
                              </div>
                            ) : draft.imageUrl && isValidImageRef(draft.imageUrl) ? (
                              <img src={draft.imageUrl} alt="Embed" className="w-full rounded-lg object-cover max-h-56" />
                            ) : null}

                            {(draft.footerText || draft.includeTimestamp) && (
                              <div className="flex items-center gap-1.5 text-[11px] text-[#b5bac1] pt-0.5">
                                {draft.footerIconUrl && isValidImageRef(draft.footerIconUrl) && (
                                  <img src={draft.footerIconUrl} alt="Footer" className="w-4 h-4 rounded-full object-cover" />
                                )}
                                <span>
                                  {draft.footerText ? renderInlineDiscord(draft.footerText, guild.name, preview) : null}
                                  {draft.footerText && draft.includeTimestamp ? ' • ' : ''}
                                  {draft.includeTimestamp ? 'Today at 12:06 AM' : ''}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {activeStructure === 'canvas' && (
                          <div className="space-y-1">
                            <div className="rounded-lg overflow-hidden border border-white/10 bg-[#110d1b]">
                              {welcomePreviewUrl ? (
                                <img src={welcomePreviewUrl} alt="Welcome Card" className="w-full h-auto block" />
                              ) : (
                                <div className="aspect-[1024/420] flex items-center justify-center text-xs text-[#a7a8b8]">
                                  {welcomePreviewError || 'Rendering 1024×420 PNG...'}
                                </div>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-[#949ba4]">
                              welcome-card.png • 1024×420 • attachment://welcome-card.png
                            </div>
                          </div>
                        )}

                        {draft.standaloneBannerUrl && isValidImageRef(draft.standaloneBannerUrl) && (
                          <img src={draft.standaloneBannerUrl} alt="Banner" className="w-full rounded-lg object-cover max-h-48" />
                        )}

                        {/* Button rows */}
                        {(draft.buttons || []).length > 0 && (
                          <div className="space-y-1.5 pt-0.5">
                            {[1, 2, 3, 4, 5].map((rowNum) => {
                              const rowBtns = (draft.buttons || []).filter((b) => (b.row || 1) === rowNum);
                              if (rowBtns.length === 0) return null;
                              return (
                                <div key={rowNum} className="flex flex-wrap gap-1.5">
                                  {rowBtns.map((b) => (
                                    <a
                                      key={b.id}
                                      href={b.url && isValidHttpsUrl(b.url) ? b.url : undefined}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => { if (!b.url || !isValidHttpsUrl(b.url)) e.preventDefault(); }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#4e5058] hover:bg-[#5c5f67] text-white text-[12px] font-medium"
                                    >
                                      {b.emoji && <span>{b.emoji}</span>}
                                      <span>{b.label || 'Button'}</span>
                                      <ExternalLink className="w-3 h-3 opacity-80" />
                                    </a>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Choose Template Config Modal (ALL 4 TYPES 100% FREE) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Choose Template Config"
        subtitle="Select a name and structure type to create a new template. All types are 100% free."
        maxWidth="max-w-[540px]"
      >
        <div className="space-y-4">
          <div className="relative">
            <label className="block text-[10.5px] font-bold uppercase tracking-wider text-[#9a9aad] mb-1.5">Template Name</label>
            <div className="relative">
              <input
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleCreateTemplate(); }}
                placeholder="e.g. Welcome Board Card"
                className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#09090d] border border-[#242430] text-sm text-white focus:border-[#ff4d52]/70 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setEmojiMenuOpen((v) => !v)}
                className="w-7 h-7 rounded-lg hover:bg-[#1e1e28] text-zinc-400 hover:text-white inline-flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                title="Insert emoji"
              >
                <Smile className="w-4 h-4" />
              </button>
            </div>
            {emojiMenuOpen && (
              <div className="mt-2 p-2 rounded-xl bg-[#0e0e14] border border-[#262634] flex flex-wrap gap-1">
                {EMOJI_CHOICES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setNewTplName((prev) => `${prev}${em}`);
                      setEmojiMenuOpen(false);
                    }}
                    className="w-8 h-8 rounded-lg hover:bg-[#1e1e2a] text-base cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[10.5px] font-bold uppercase tracking-wider text-[#9a9aad] mb-2">Select Structure Type</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STRUCTURE_META.map((item) => {
                const Icon = item.icon;
                const selected = newTplType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNewTplType(item.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? `${item.cardBorder} shadow-lg`
                        : 'bg-[#0b0b10] border-[#22222f] hover:border-[#343446]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <Icon className={`w-5 h-5 ${item.iconColor}`} />
                      <span className="px-1.5 py-0.5 rounded bg-[#10261b] border border-[#1e4a34] text-[9.5px] font-bold text-[#4ade80] uppercase">
                        Free
                      </span>
                    </div>
                    <div className="text-[13px] font-bold text-white">{item.label}</div>
                    <div className="text-[11px] text-[#8a8a9c] leading-snug mt-0.5">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 px-4 rounded-lg bg-[#1a1a22] hover:bg-[#24242f] border border-[#2d2d3a] text-xs font-bold text-zinc-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateTemplate}
              className="h-9 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff5f64] text-xs font-bold text-white cursor-pointer"
            >
              Create Template
            </button>
          </div>
        </div>
      </Modal>

      {/* Rename Modal */}
      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title="Rename Template" maxWidth="max-w-[400px]">
        <div className="space-y-4">
          <input
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleConfirmRename(); }}
            className="w-full h-10 px-3 rounded-xl bg-[#09090d] border border-[#242430] text-sm text-white focus:border-[#ff4d52]/70 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRenameOpen(false)} className="h-9 px-4 rounded-lg bg-[#1a1a22] border border-[#2d2d3a] text-xs font-bold text-zinc-200 cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={handleConfirmRename} className="h-9 px-4 rounded-lg bg-[#ff4d52] hover:bg-[#ff5f64] text-xs font-bold text-white cursor-pointer">
              Save Name
            </button>
          </div>
        </div>
      </Modal>

      {/* Variables Modal */}
      <Modal
        open={varsOpen}
        onClose={() => setVarsOpen(false)}
        title="Variables"
        subtitle="Click any variable badge to copy it into your clipboard."
        maxWidth="max-w-[820px]"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {VARIABLE_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.id}
                className={`rounded-xl bg-[#0b0b10] border border-[#1f1f2b] p-3.5 space-y-2.5 ${sec.fullWidth ? 'md:col-span-2' : ''}`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Icon className={`w-4 h-4 ${sec.iconColor}`} />
                  {sec.title}
                </div>
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                  {sec.items.map(([token, desc]) => (
                    <div key={`${sec.id}-${token}`} className="flex items-start gap-2.5 text-[11.5px]">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await copyToClipboard(token);
                            setCopiedVar(token);
                            onToast('info', `Copied ${token}`);
                            window.setTimeout(() => setCopiedVar((p) => (p === token ? null : p)), 1200);
                          } catch (error) {
                            onToast('error', error instanceof Error ? error.message : 'Could not copy the variable.');
                          }
                        }}
                        className={`shrink-0 px-2 py-0.5 rounded border font-mono text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${sec.badgeBg} ${sec.badgeText} ${sec.badgeBorder}`}
                      >
                        {copiedVar === token ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5 opacity-70" />}
                        {token}
                      </button>
                      <span className="text-[#8a8a9c] leading-snug">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
};
