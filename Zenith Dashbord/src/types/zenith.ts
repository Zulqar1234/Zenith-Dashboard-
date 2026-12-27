import type { AutomodAction, CommandCategory } from '../data/zenithCatalog';

export type PageView = 'landing' | 'changelogs' | 'servers' | 'dashboard';

export type DashboardTab =
  | 'overview'
  | 'custom-bot'
  | 'general'
  | 'automod'
  | 'logging'
  | 'commands'
  | 'leveling'
  | 'channels'
  | 'music'
  | 'autoresponder'
  | 'suggestions'
  | 'translator'
  | 'modlogs'
  | 'auto-role'
  | 'media-channels'
  | 'welcomer'
  | 'stats-tracker'
  | 'events'
  | 'ticket-system'
  | 'temp-voice'
  | 'notifications'
  | 'role-sync'
  | 'message-builder'
  | 'audit-logs';

export interface DiscordChannel {
  id: string;
  name: string;
  type: 'text' | 'voice' | 'category';
  category: string;
  locked: boolean;
  hidden?: boolean;
  topic?: string;
  nsfw: boolean;
  slowmode: number;
}

export interface DiscordRole {
  id: string;
  name: string;
  color: string;
  position: number;
}

export interface GuildSummary {
  id: string;
  name: string;
  memberCount: number;
  onlineCount: number;
  boostCount: number;
  tier: 'FREE' | 'PREMIUM';
  hasBot: boolean;
  iconKey: string;
  iconUrl?: string;
  owner: boolean;
  admin: boolean;
  usersPunished: number;
  violationsStopped?: number;
  channelCount?: number;
  roleCount?: number;
  botCount?: number;
  topMembers?: {
    rank: number;
    username: string;
    level: number;
    avatarUrl?: string;
  }[];
  channels: DiscordChannel[];
  roles: DiscordRole[];
}

export interface AutomodBypass {
  id: string;
  type: 'user' | 'role' | 'channel' | 'content';
  target: string;
  whitelist: string[];
}

export interface AutomodRuleConfig {
  enabled: boolean;
  action: AutomodAction;
  threshold?: number;
  windowSec?: number;
  muteDuration: string;
  warningMessage: string;
  strikePoints: number;
  logChannel: string;
  dmUser: boolean;
  sendLog: boolean;
  ignoredChannels: string[];
  ignoredRoles: string[];
  bypasses: AutomodBypass[];
  allowedDomains?: string[];
  allowedDomainPresets?: string[];
  words?: string[];
  wordlists?: string[];
  blockedExtensions?: string[];
  allowedExtensions?: string[];
  protectedDomains?: string[];
}

export interface StrikeLadderEntry {
  id: string;
  points: number;
  action: 'timeout' | 'kick' | 'ban';
  duration: string;
}

export interface AntiPingTarget {
  id: string;
  type: 'user' | 'role';
  targetId: string;
}

export interface AntiPingBypass {
  id: string;
  actorType: 'user' | 'role';
  actorId: string;
  targetType: 'all' | 'user' | 'role';
  targetId: string;
}

export interface AutomodConfig {
  global: {
    enabled: boolean;
    ignoreAdmins: boolean;
    debug: boolean;
    logChannel: string;
    deleteWarnAfter: number;
    ignoredChannels: string[];
    ignoredRoles: string[];
  };
  rules: Record<string, AutomodRuleConfig>;
  warnHeat: {
    enabled: boolean;
    threshold: number;
    action: 'timeout' | 'kick' | 'ban';
    muteDuration: string;
    logChannel: string;
    dmUser: boolean;
    sendLog: boolean;
  };
  raid: {
    lockdownMinutes: number;
  };
  allowedInviteCodes: string[];
  antiPing: {
    targets: AntiPingTarget[];
    bypasses: AntiPingBypass[];
  };
  strikes: {
    enabled: boolean;
    decayHours: number;
    ladder: StrikeLadderEntry[];
  };
}

export interface LogActionItem {
  id: string;
  name: string;
  description: string;
  channelId: string;
  enabled: boolean;
}

export interface CommandItem {
  id: string;
  name: string;
  aliases: string;
  category: CommandCategory;
  description: string;
  enabled: boolean;
  cooldown: number;
  allowedRole: string;
  minLevel?: number;
}

export interface CommandIgnoreRule {
  id: string;
  channelId: string;
  bypassRoleIds: string[];
  bypassUserIds: string[];
}

export interface GlobalLevelBypass {
  id: string;
  type: 'role' | 'user' | 'channel';
  targetId: string;
}

export interface CommandEntityBypass {
  id: string;
  type: 'role' | 'user';
  targetId: string;
}

export interface LevelReward {
  id: string;
  level: number;
  roleId: string;
}

export interface AutoresponderRule {
  id: string;
  trigger: string;
  replyType: 'simple' | 'embed' | 'both';
  matchType: 'exact' | 'contains' | 'startsWith' | 'endsWith';
  triggerPosition: 'anywhere' | 'start' | 'end';
  response: string;
  savedTemplateId?: string;
  responseDelaySec: number;
  caseSensitive: boolean;
  directReplyPing: boolean;
  replyToRepliedMessage: boolean;
  filterMode: 'disabled' | 'whitelist' | 'blacklist';
  filterChannels: string[];
  filterRoles: string[];
  autoDeleteEnabled: boolean;
  autoDeleteSeconds: number;
  autoDeleteWhat: 'bot' | 'trigger' | 'both';
  cooldownEnabled: boolean;
  cooldownSeconds: number;
  cooldownMode: 'user' | 'channel' | 'global';
  cooldownBypassRoles: string[];
  cooldownBypassChannels: string[];
  cooldownBypassUsers: string[];
  isEmbed: boolean;
  reply: boolean;
  enabled: boolean;
}

export interface MusicQueueTrack {
  id: string;
  title: string;
  query: string;
  source: 'YouTube' | 'Spotify' | 'SoundCloud' | 'Deezer' | 'Apple Music' | 'Stream';
  durationSec: number;
  requestedBy: string;
  addedAt: string;
}

export interface MusicPlayerState {
  paused: boolean;
  loopMode: 'off' | 'track' | 'queue';
  currentIndex: number;
  volume: number;
  queue: MusicQueueTrack[];
}

export interface SuggestionItem {
  id: string;
  author: string;
  content: string;
  upvotes: number;
  downvotes: number;
  status: 'pending' | 'approved' | 'denied';
  createdAt: string;
}

export interface TranslatorMapping {
  id: string;
  channelId: string;
  targetLanguage: string;
}

export interface ModlogEntry {
  id: string;
  caseNumber: number;
  userTag: string;
  userId: string;
  moderator: string;
  action: 'Warn' | 'Mute' | 'Kick' | 'Ban';
  reason: string;
  createdAt: string;
  active: boolean;
}

export interface EventQuestion {
  id: string;
  label: string;
  type: 'Short Text' | 'Paragraph' | 'Select' | 'Number';
  placeholder: string;
  required: boolean;
}

export interface EventItem {
  id: string;
  title: string;
  type: 'Tournament' | 'Scrims' | 'Clan War' | 'Giveaway' | 'Custom Event' | 'Community' | 'Game Night';
  format?: 'Single Elimination' | 'Double Elimination' | 'Round Robin' | 'Free For All';
  status?: 'DRAFT' | 'REGISTRATION OPEN' | 'LIVE' | 'ENDED';
  date: string;
  maxParticipants: number;
  participants: number;
  prize: string;
  channelId: string;
  announcementChannelId?: string;
  staffApprovalChannelId?: string;
  registrationTemplate?: string;
  bracketTemplate?: string;
  championTemplate?: string;
  formMode?: 'Discord Modal (Pop-up modal)' | 'Web Form' | 'Both';
  buttonLabel?: string;
  buttonEmoji?: string;
  buttonStyle?: 'Green (Success)' | 'Blue (Primary)' | 'Grey (Secondary)' | 'Red (Danger)';
  webResponseMessage?: string;
  webLinkLabel?: string;
  webLinkEmoji?: string;
  closedMessage?: string;
  webFormCss?: string;
  bracketCss?: string;
  requireStaffApproval?: boolean;
  questions?: EventQuestion[];
}

export interface TicketType {
  id: string;
  name: string;
  description: string;
  emoji: string;
  categoryId: string;
}

export interface TicketQuestionItem {
  id: string;
  label: string;
  placeholder: string;
  style: 'short' | 'paragraph';
  required: boolean;
}

export interface TicketPanel {
  id: string;
  name: string;
  ticketCount: number;
  supportRoleIds: string[];
  openCategoryId: string;
  closedCategoryId: string;
  ticketNameFormat: string;
  buttonLabel: string;
  buttonEmoji: string;
  buttonStyle: 'Primary' | 'Success' | 'Secondary' | 'Danger';
  embedTitle: string;
  embedDescription: string;
  embedColor: string;
  welcomeMessage: string;
  panelChannelId: string;
  commandEnabled: boolean;
  commandName: string;
  dropdownEnabled: boolean;
  dropdownPlaceholder: string;
  threadStyleEnabled: boolean;
  questionsEnabled: boolean;
  questions: TicketQuestionItem[];
  transcriptEnabled: boolean;
  transcriptChannelId: string;
  loggingChannelId: string;
  escalationRoleId: string;
  escalationCategoryId: string;
  allowAddRemoveMembers: boolean;
  allowCloseButton: boolean;
  allowClaimButton: boolean;
  allowRenameButton: boolean;
  autoCloseHours: number;
  maxTicketsPerUser: number;
  cooldownSeconds: number;
  claimingEnabled: boolean;
  aiEnabled: boolean;
  aiSystemPrompt: string;
  // Extended panel options matching all 18 panel modals
  additionalRoleIds?: string[];
  twoStepClose?: boolean;
  twoStepTicket?: boolean;
  autoPinTicket?: boolean;
  pingCreator?: boolean;
  pingRole?: boolean;
  pingAdditionalRole?: boolean;
  ticketPadding?: number;
  categoryOverrideMode?: 'default' | 'custom';
  pingOverrideMode?: 'default' | 'custom';
  useTicketRolesAsPing?: boolean;
  claimedNameFormat?: string;
  closedNameFormat?: string;
  openAddRoleIds?: string[];
  openRemoveRoleIds?: string[];
  closeAddRoleIds?: string[];
  closeRemoveRoleIds?: string[];
  attachPrivateThread?: boolean;
  privateThreadName?: string;
  threadAddSupportRoles?: boolean;
  threadAddAdditionalRoles?: boolean;
  threadNonModsInvite?: boolean;
  showStaffControlsButton?: boolean;
  nonStaffCanClose?: boolean;
  closeRequestRequired?: boolean;
  requiredRolesMode?: 'default' | 'custom';
  requiredRoleIds?: string[];
  blockedRolesMode?: 'default' | 'custom';
  blockedRoleIds?: string[];
  panelStatus?: 'enabled' | 'disabled';
  customTicketMsgMode?: 'default' | 'custom' | 'template';
  customTicketMsgText?: string;
  customTicketMsgTemplateId?: string;
  closeConfirmMsgMode?: 'default' | 'custom' | 'template';
  closeConfirmMsgText?: string;
  closeConfirmMsgTemplateId?: string;
  adminThreadMsgMode?: 'default' | 'custom' | 'template';
  adminThreadMsgText?: string;
  adminThreadMsgTemplateId?: string;
  escalationEnabled?: boolean;
  panelContentMode?: 'plain' | 'template' | 'combined';
  panelPlainMessage?: string;
  panelTemplateId?: string;
  includedPanelIds?: string[];
  commandShortDesc?: string;
  deleteCommandTrigger?: boolean;
  threadOpenChannelId?: string;
  threadCloseMethod?: 'delete' | 'archive';
  questionOpenLabel?: string;
  questionOpenDescription?: string;
  attachedConditionBlockIds?: string[];
  transcriptAllowedRoleIds?: string[];
  ticketLogsEnabled?: boolean;
  logOverrides?: Record<string, string>;
  autoClaimOnFirstStaffMsg?: boolean;
  autoRenameToClaimed?: boolean;
  claimingModeOverride?: string;
}

export interface TicketCustomVariable {
  id: string;
  name: string;
  type: 'String' | 'Number' | 'Boolean';
  value: string;
  description: string;
}

export interface TicketConditionBlock {
  id: string;
  name: string;
  variable: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than';
  value: string;
  action: string;
  enabled: boolean;
}

export interface TicketGlobalSettings {
  openedLogChannel: string;
  closedLogChannel: string;
  claimLogChannel: string;
  renameLogChannel: string;
  addMemberLogChannel: string;
  removeMemberLogChannel: string;
  escalateLogChannel: string;
  deescalateLogChannel: string;
  shiftCategoryLogChannel: string;
  deleteLogChannel: string;
  enableCategoryShift: boolean;
  supportRoleIds: string[];
  mainCategoryIds: string[];
  maxActiveTickets: number;
  maxActivePerUser: number;
  claimingMode: string;
  pingAuthorOnClaim: boolean;
  claimAddRoleIds: string[];
  continuousNumbering: boolean;
  globalNumbering: boolean;
  closeRequiresReason: boolean;
  hideClosingUser: boolean;
  dmCloseMessage: boolean;
  roleSpecificTranscriptViewing: boolean;
  defaultCloseReason: string;
  autocloseLeave: boolean;
  autoCloseInactivity: boolean;
  autoCloseInactivityDays: number;
  inactivityCountingMode: string;
  closeRequestTimer: string;
  ticketRatingEnabled: boolean;
  ticketRatingMode: string;
  ticketRatingLogChannel: string;
  blockedRoleIds: string[];
  customVariables: TicketCustomVariable[];
  conditionBlocks: TicketConditionBlock[];
  ai: {
    enabled: boolean;
    defaultProvider: string;
    defaultModelPreset: string;
    defaultModelId: string;
    assistantName: string;
    temperature: number;
    maxOutputTokens: number;
    maxRequestsPerMin: number;
    maxRequestsPerHour: number;
    maxRequestsPerDay: number;
    ticketCooldownSec: number;
    dailyTokenBudget: number;
    dailyCostLimitUsd: number;
    credentials: {
      openai: string;
      gemini: string;
      openrouter: string;
    };
  };
}

export interface TempVoiceGenerator {
  id: string;
  voiceChannelId: string;
  controlPanelChannelId: string;
  targetCategoryId: string;
  nameTemplate: string;
  defaultLimit: number;
  bitrate: number;
  themePreset: string;
  enabled: boolean;
}

export interface SocialNotification {
  id: string;
  platform: 'YouTube' | 'Twitch' | 'Kick' | 'Instagram' | 'TikTok' | 'Reddit';
  account: string;
  channelId: string;
  pingRoleId: string;
  message: string;
  enabled: boolean;
}

export interface RoleSyncRule {
  id: string;
  sourceGuildName: string;
  sourceRole: string;
  targetRoleId: string;
  enabled: boolean;
}

export interface RoleSyncSender {
  id: string;
  name: string;
  connectionCode: string;
  monitoredRoleIds: string[];
  connectedCount: number;
  createdAt: string;
}

export interface RoleSyncReceiver {
  id: string;
  name: string;
  connectedCode: string;
  status: 'disconnected' | 'connected';
  mappings: { id: string; sourceRoleName: string; targetRoleId: string }[];
  createdAt: string;
}

export interface RoleSyncActivity {
  id: string;
  type: 'info' | 'success' | 'error';
  message: string;
  timestamp: string;
}

export interface StatsCounter {
  id: string;
  label: string;
  template: string;
  channelId: string;
  enabled: boolean;
}

export interface EmbedField {
  id: string;
  name: string;
  value: string;
  inline: boolean;
}

export type TemplateStructureType = 'embed' | 'cv2' | 'canvas' | 'embed-canvas';

export interface MessageButtonItem {
  id: string;
  label: string;
  emoji?: string;
  url: string;
  row?: number;
  style?: 'link' | 'primary' | 'secondary' | 'success' | 'danger';
}

export interface CV2SelectOption {
  id: string;
  label: string;
  description?: string;
  emoji?: string;
}

export interface CV2Block {
  id: string;
  type: 'banner' | 'heading' | 'text' | 'divider' | 'separator' | 'section' | 'container' | 'media-gallery' | 'buttons' | 'select-menu';
  title?: string;
  content: string;
  imageUrl?: string;
  images?: string[];
  accentColor?: string;
  spoiler?: boolean;
  spacing?: 'small' | 'large';
  showDivider?: boolean;
  children?: CV2Block[];
  buttons?: MessageButtonItem[];
  placeholder?: string;
  options?: CV2SelectOption[];
}

export interface WelcomeTextLine {
  text: string;
  size: number;
  color: string;
}

export interface WelcomeCardConfig {
  bgType: 'solid' | 'gradient' | 'image';
  bgColor1: string;
  bgColor2: string;
  bgImageUrl: string;
  showAvatar: boolean;
  avatarShape: 'circle' | 'rounded' | 'square';
  avatarSize: number;
  glowColor: string;
  line1: WelcomeTextLine;
  line2: WelcomeTextLine;
  line3: WelcomeTextLine;
}

export interface MessagePartEmbed {
  authorName?: string;
  authorIconUrl?: string;
  title?: string;
  titleUrl?: string;
  description?: string;
  color?: string;
  footerText?: string;
  footerIconUrl?: string;
  includeTimestamp?: boolean;
  thumbnailUrl?: string;
  imageUrl?: string;
  fields?: EmbedField[];
}

export interface MessagePart {
  id: string;
  type: 'text' | 'image' | 'embed';
  content?: string;
  imageUrl?: string;
  embed?: MessagePartEmbed;
}

export interface SentMessageRecord {
  channelId: string;
  messageId: string;
  sentAt: string;
}

export interface CanvasConfig {
  width: number;
  height: number;
  bgType: 'gradient' | 'solid' | 'image';
  bgColor1: string;
  bgColor2: string;
  bgImageUrl: string;
  showAvatar: boolean;
  avatarShape: 'circle' | 'rounded' | 'square';
  avatarX: number;
  avatarY: number;
  avatarSize: number;
  titleText: string;
  subtitleText: string;
  footerText: string;
  textColor: string;
  accentColor: string;
  borderRadius: number;
}

export interface MessageBuilderDraft {
  channelId: string;
  structureType?: TemplateStructureType;
  content: string;
  multiMessage?: boolean;
  parts?: MessagePart[];
  authorName: string;
  authorAvatarUrl?: string;
  authorIconUrl?: string;
  title: string;
  titleUrl?: string;
  description: string;
  color: string;
  footerText: string;
  footerIconUrl?: string;
  includeTimestamp: boolean;
  thumbnailUrl: string;
  imageUrl: string;
  standaloneBannerUrl?: string;
  fields: EmbedField[];
  buttons?: MessageButtonItem[];
  cv2Blocks?: CV2Block[];
  canvas?: CanvasConfig;
  welcomeCard?: WelcomeCardConfig;
  welcomeBannerEnabled?: boolean;
  allowMentions?: boolean;
}

export interface SavedTemplate {
  id: string;
  name: string;
  structureType?: TemplateStructureType;
  draft: MessageBuilderDraft;
  updatedAt: string;
  sentMessages?: SentMessageRecord[];
}

export interface CardThemeConfig {
  general: string;
  music: string;
  queue: string;
  search: string;
  help: string;
}

export interface GuildConfig {
  prefix: string;
  language: string;
  timezone: string;
  embedColor: string;
  botNickname: string;
  musicRequest: {
    enabled: boolean;
    channelId: string;
    cleanAllMessages: boolean;
    djRoleId: string;
    defaultVolume: number;
  };
  cardThemes: CardThemeConfig;
  customBot: {
    name: string;
    avatarUrl?: string;
    bannerUrl?: string;
    accentColor?: string;
    status: 'online' | 'idle' | 'dnd';
    activityType: 'Playing' | 'Listening' | 'Watching' | 'Competing';
    activityText: string;
    bio: string;
    webhookUrl: string;
  };
  automod: AutomodConfig;
  logging: {
    enabled: boolean;
    globalChannelId: string;
    actions: LogActionItem[];
  };
  commands: CommandItem[];
  commandIgnoredChannels: CommandIgnoreRule[];
  globalLevelBypasses: GlobalLevelBypass[];
  commandEntityBypasses: CommandEntityBypass[];
  commandBypassCommands: string[];
  leveling: {
    enabled: boolean;
    xpPerMessage: number;
    cooldownSeconds: number;
    announceChannelId: string;
    messageType: 'simple' | 'template' | 'both';
    savedTemplateId: string;
    levelUpMessage: string;
    noXpRoles: string[];
    noXpChannels: string[];
    rewards: LevelReward[];
    voiceRewards: LevelReward[];
  };
  music: {
    twentyFourSeven: boolean;
    defaultVolume: number;
    maxQueueSize: number;
    voteSkipPercent: number;
    djRoleId: string;
    bassBoostDefault: boolean;
    autoPlay: boolean;
  };
  autoresponders: AutoresponderRule[];
  suggestions: {
    enabled: boolean;
    channelId: string;
    channelIds: string[];
    blacklistedRoleIds: string[];
    allowImages: boolean;
    allowLinks: boolean;
    adminRoleIds: string[];
    adminUserIds: string;
    autoThread: boolean;
    anonymous: boolean;
    upvoteEmoji: string;
    downvoteEmoji: string;
    items: SuggestionItem[];
  };
  translator: {
    enabled: boolean;
    flagReactions: boolean;
    defaultLanguage: string;
    mappings: TranslatorMapping[];
  };
  autoRole: {
    enabled: boolean;
    humanRoleIds: string[];
    botRoleIds: string[];
    vcRoles: {
      id: string;
      roleId: string;
      event: 'join' | 'leave';
      action: 'add' | 'remove';
    }[];
    stickyRoles: boolean;
    reassignBlacklistRoleIds: string[];
    verificationRoleId: string;
  };
  mediaChannels: {
    channelIds: string[];
    enforcedChannels: {
      id: string;
      channelId: string;
      allowImages: boolean;
      allowVideos: boolean;
      allowFiles: boolean;
    }[];
    bypassRules: {
      id: string;
      scope: string;
      type: 'role' | 'user';
      targetId: string;
    }[];
    deleteTextOnly: boolean;
    autoThread: boolean;
    autoReact: boolean;
  };
  welcomer: {
    welcomeEnabled: boolean;
    welcomeChannelId: string;
    welcomeChannelIds: string[];
    welcomeMessageType: 'simple' | 'template' | 'both';
    welcomeTemplateId: string;
    welcomeTitle: string;
    welcomeMessage: string;
    welcomeColor: string;
    welcomeDelaySec: number;
    welcomeDeleteAfterSec: number;
    welcomeDmEnabled: boolean;
    welcomeDmType: 'simple' | 'template' | 'both';
    welcomeDmTemplateId: string;
    welcomeDmDelaySec: number;
    welcomeDmDeleteAfterSec: number;
    welcomeDmText: string;
    leaveEnabled: boolean;
    leaveChannelId: string;
    leaveChannelIds: string[];
    leaveMessageType: 'simple' | 'template' | 'both';
    leaveTemplateId: string;
    leaveMessage: string;
    leaveDelaySec: number;
    leaveDeleteAfterSec: number;
    leaveDmEnabled: boolean;
    leaveDmType: 'simple' | 'template' | 'both';
    leaveDmTemplateId: string;
    leaveDmDelaySec: number;
    leaveDmDeleteAfterSec: number;
    leaveDmText: string;
    boostEnabled: boolean;
    boostChannelIds: string[];
    boostMessageType: 'simple' | 'template' | 'both';
    boostTemplateId: string;
    boostDelaySec: number;
    boostDeleteAfterSec: number;
    boostText: string;
  };
  statsTracker: {
    enabled: boolean;
    refreshMinutes: number;
    lookbackMode: 'days' | 'date' | 'all';
    lookbackDays: number;
    intervalPrecision: 'hours' | 'days' | 'weeks' | 'months';
    displayTimeUnit: 'minutes' | 'hours' | 'days';
    timezone: string;
    logUsers: boolean;
    logBots: boolean;
    voiceStates: {
      normal: boolean;
      selfMute: boolean;
      serverMute: boolean;
      afk: boolean;
      selfDeaf: boolean;
      serverDeaf: boolean;
    };
    textChannelsFilter: string[];
    textChannelsBlacklist: boolean;
    voiceChannelsFilter: string[];
    voiceChannelsBlacklist: boolean;
    membersFilter: string;
    membersBlacklist: boolean;
    rolesFilter: string[];
    rolesBlacklist: boolean;
    messageTrackingMode: 'normal' | 'spam';
    inviteRequiredAccountAge: number;
    inviteRequiredJoinAge: number;
    inviteFakeMatchType: 'any' | 'all';
    inviteBlacklistedReasons: string[];
    inviteDeductLeft: boolean;
    customInviteLabels: {
      id: string;
      code: string;
      label: string;
    }[];
    activityTrackingEnabled: boolean;
    activitiesFilter: string[];
    activitiesBlacklist: boolean;
    counters: StatsCounter[];
  };
  events: EventItem[];
  tickets: {
    enabled: boolean;
    panelChannelId: string;
    transcriptChannelId: string;
    supportRoleId: string;
    panelTitle: string;
    panelDescription: string;
    maxOpenPerUser: number;
    types: TicketType[];
    panels: TicketPanel[];
    global: TicketGlobalSettings;
  };
  tempVoice: {
    enabled: boolean;
    hubChannelId: string;
    categoryId: string;
    defaultLimit: number;
    bitrate: number;
    namingTemplate: string;
    allowRename: boolean;
    allowLock: boolean;
    allowKick: boolean;
    generators: TempVoiceGenerator[];
  };
  notifications: SocialNotification[];
  roleSync: RoleSyncRule[];
  roleSyncState: {
    senders: RoleSyncSender[];
    receivers: RoleSyncReceiver[];
    activity: RoleSyncActivity[];
  };
  messageBuilder: MessageBuilderDraft;
  savedTemplates: SavedTemplate[];
}

export interface AuditLogEntry {
  id: string;
  guildId: string;
  actor: string;
  actorId: string;
  module: string;
  actionType?: string;
  action: string;
  details?: Record<string, unknown>;
  timestamp: string;
}

export interface BotStatus {
  uptimeSeconds: number;
  uptimeFormatted: string;
  latencyMs: number;
  database: 'OPERATIONAL' | 'DEGRADED';
  totalServers: number;
  totalUsers: string;
  uptimePercent: string;
  webhookConnected: boolean;
}

export interface ChangelogItem {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export interface UserProfile {
  username: string;
  id: string;
  avatarUrl: string;
  discriminator: string;
}
