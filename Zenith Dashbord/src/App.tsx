import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Crown, ExternalLink, LoaderCircle } from 'lucide-react';
import { Modal, ToastContainer, type ToastMessage } from './components/UiPrimitives';
import { zenithApi } from './lib/api';
import type {
  AuditLogEntry,
  BotStatus,
  ChangelogItem,
  DashboardTab,
  GuildConfig,
  GuildSummary,
  ModlogEntry,
  PageView,
  UserProfile,
} from './types/zenith';

const ChangelogsPage = lazy(() =>
  import('./components/ChangelogsPage').then((module) => ({ default: module.ChangelogsPage }))
);
const DashboardShell = lazy(() =>
  import('./components/DashboardShell').then((module) => ({ default: module.DashboardShell }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((module) => ({ default: module.LandingPage }))
);
const ServerSelector = lazy(() =>
  import('./components/ServerSelector').then((module) => ({ default: module.ServerSelector }))
);
const AutoresponderModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.AutoresponderModule }))
);
const ChannelsModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.ChannelsModule }))
);
const CommandsModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.CommandsModule }))
);
const CustomBotModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.CustomBotModule }))
);
const LevelingModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.LevelingModule }))
);
const ModlogsModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.ModlogsModule }))
);
const MusicModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.MusicModule }))
);
const SuggestionsModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.SuggestionsModule }))
);
const TranslatorModule = lazy(() =>
  import('./components/modules/CommunityModules').then((module) => ({ default: module.TranslatorModule }))
);
const AutoRoleModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.AutoRoleModule }))
);
const MediaChannelsModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.MediaChannelsModule }))
);
const NotificationsModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.NotificationsModule }))
);
const RoleSyncModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.RoleSyncModule }))
);
const StatsTrackerModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.StatsTrackerModule }))
);
const TempVoiceModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.TempVoiceModule }))
);
const WelcomerModule = lazy(() =>
  import('./components/modules/AdvancedModules').then((module) => ({ default: module.WelcomerModule }))
);
const AuditLogsModule = lazy(() =>
  import('./components/modules/MessageBuilderAndAudit').then((module) => ({ default: module.AuditLogsModule }))
);
const MessageBuilderModule = lazy(() =>
  import('./components/modules/MessageBuilderAndAudit').then((module) => ({ default: module.MessageBuilderModule }))
);
const EventsModule = lazy(() =>
  import('./components/modules/SystemsModules').then((module) => ({ default: module.EventsModule }))
);
const TicketSystemModule = lazy(() =>
  import('./components/modules/SystemsModules').then((module) => ({ default: module.TicketSystemModule }))
);
const AutomodModule = lazy(() =>
  import('./components/modules/CoreModules').then((module) => ({ default: module.AutomodModule }))
);
const GeneralModule = lazy(() =>
  import('./components/modules/CoreModules').then((module) => ({ default: module.GeneralModule }))
);
const LoggingModule = lazy(() =>
  import('./components/modules/CoreModules').then((module) => ({ default: module.LoggingModule }))
);
const OverviewModule = lazy(() =>
  import('./components/modules/CoreModules').then((module) => ({ default: module.OverviewModule }))
);
const UserOverviewModule = lazy(() =>
  import('./components/modules/CoreModules').then((module) => ({ default: module.UserOverviewModule }))
);

function PageLoadingFallback() {
  return (
    <main className="min-h-screen bg-[#0a0a0c] flex items-center justify-center" aria-label="Loading">
      <LoaderCircle className="h-5 w-5 animate-spin text-[#ff4d52]" aria-hidden="true" />
    </main>
  );
}

function formatUptime(totalSeconds: number): string {
  const d = Math.floor(totalSeconds / 86400);
  const h = Math.floor((totalSeconds % 86400) / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  return d > 0 ? `${d}d ${h}h ${m}m ${s}s` : `${h}h ${m}m ${s}s`;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface AppRoute {
  view: PageView;
  guildId: string;
  tab: DashboardTab;
}

const dashboardTabs: DashboardTab[] = [
  'overview',
  'custom-bot',
  'general',
  'automod',
  'logging',
  'commands',
  'leveling',
  'channels',
  'music',
  'autoresponder',
  'suggestions',
  'translator',
  'modlogs',
  'auto-role',
  'media-channels',
  'welcomer',
  'stats-tracker',
  'events',
  'ticket-system',
  'temp-voice',
  'notifications',
  'role-sync',
  'message-builder',
  'audit-logs',
];

function readRouteFromLocation(): AppRoute {
  const params = new URLSearchParams(window.location.search);
  const requestedView = params.get('view');
  const view: PageView =
    requestedView === 'servers' ||
    requestedView === 'dashboard' ||
    requestedView === 'changelogs'
      ? requestedView
      : 'landing';
  const requestedTab = params.get('tab') as DashboardTab | null;
  return {
    view,
    guildId: params.get('guildId') || '',
    tab: dashboardTabs.includes(requestedTab as DashboardTab)
      ? (requestedTab as DashboardTab)
      : 'overview',
  };
}

function getRouteUrl(route: AppRoute): string {
  if (route.view === 'landing') return '/';
  if (route.view === 'servers' || route.view === 'changelogs') {
    return `/?view=${route.view}`;
  }
  const params = new URLSearchParams({
    view: 'dashboard',
    guildId: route.guildId,
    tab: route.tab,
  });
  return `/?${params.toString()}`;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => readRouteFromLocation());
  const { view, guildId: selectedGuildId, tab: activeTab } = route;
  const [booting, setBooting] = useState(true);
  const [routeLoading, setRouteLoading] = useState(route.view === 'dashboard');
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [guildLoadError, setGuildLoadError] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [guilds, setGuilds] = useState<GuildSummary[]>([]);
  const guildsRef = useRef<GuildSummary[]>([]);
  const [savedConfig, setSavedConfig] = useState<GuildConfig | null>(null);
  const [draftConfig, setDraftConfig] = useState<GuildConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [modlogs, setModlogs] = useState<ModlogEntry[]>([]);
  const [status, setStatus] = useState<BotStatus | null>(null);
  const [uptimeSeconds, setUptimeSeconds] = useState<number>(0);
  const [changelogs, setChangelogs] = useState<ChangelogItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState<string | null>(null);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const loadGlobalData = useCallback(async () => {
    const [authResult, statsResult, changelogsResult] = await Promise.allSettled([
      zenithApi.getCurrentUser(),
      zenithApi.getStats(),
      zenithApi.getChangelogs(),
    ]);
    if (authResult.status === 'rejected') throw authResult.reason;
    const currentUser = authResult.value.user;
    const gList = currentUser ? await zenithApi.getGuilds() : [];
    guildsRef.current = gList;
    setUser(currentUser);
    setGuilds(gList);
    if (statsResult.status === 'fulfilled') {
      setStatus(statsResult.value);
      setUptimeSeconds(statsResult.value.uptimeSeconds);
    } else {
      pushToast('error', `Live bot stats could not be loaded: ${describeError(statsResult.reason)}`);
    }
    if (changelogsResult.status === 'fulfilled') {
      setChangelogs(changelogsResult.value);
    } else {
      pushToast('error', `Changelogs could not be loaded: ${describeError(changelogsResult.reason)}`);
    }
    return { user: currentUser, guilds: gList };
  }, [pushToast]);

  const loadGuildData = useCallback(
    async (guildId: string, showToast = false) => {
      setGuildLoadError(null);
      setRefreshing(true);
      try {
        const selected = guildsRef.current.find((guild) => guild.id === guildId);
        if (!selected) throw new Error('This server is no longer available to your Discord account.');
        const canManage = Boolean(selected.owner || selected.admin);
        const optionalErrors: string[] = [];
        const guildRequest = canManage
          ? zenithApi.getGuildDetail(guildId).then((detail) => ({
              guild: detail.guild,
              config: detail.config,
            }))
          : zenithApi.getGuildOverview(guildId).then((overview) => ({
              guild: overview.guild,
              config: null,
            }));
        const [guildResult, statsResult, auditResult, modlogsResult] =
          await Promise.allSettled([
            guildRequest,
            zenithApi.getStats(),
            canManage ? zenithApi.getAuditLogs(guildId) : Promise.resolve(null),
            canManage ? zenithApi.getModlogs(guildId) : Promise.resolve(null),
          ] as const);
        if (guildResult.status === 'rejected') throw guildResult.reason;

        const loadedGuild = guildResult.value.guild;
        setGuilds((prev) => {
          const next = prev.map((g) => (g.id === guildId ? loadedGuild : g));
          guildsRef.current = next;
          return next;
        });
        if (canManage) {
          if (!guildResult.value.config) throw new Error('Server settings were not returned.');
          setSavedConfig(guildResult.value.config);
          setDraftConfig(guildResult.value.config);
        } else {
          setSavedConfig(null);
          setDraftConfig(null);
        }
        setAuditLogs([]);
        setModlogs([]);

        if (statsResult.status === 'fulfilled') {
          setStatus(statsResult.value);
          setUptimeSeconds(statsResult.value.uptimeSeconds);
        } else {
          optionalErrors.push(`live bot stats: ${describeError(statsResult.reason)}`);
        }
        if (canManage) {
          if (auditResult.status === 'fulfilled') {
            setAuditLogs(auditResult.value || []);
          } else {
            optionalErrors.push(`audit logs: ${describeError(auditResult.reason)}`);
          }
          if (modlogsResult.status === 'fulfilled') {
            setModlogs(modlogsResult.value || []);
          } else {
            optionalErrors.push(`moderation logs: ${describeError(modlogsResult.reason)}`);
          }
        }
        if (optionalErrors.length > 0) {
          pushToast('error', `Server settings loaded, but ${optionalErrors.join(' and ')} could not be loaded.`);
        } else if (showToast) {
          pushToast('success', 'Synced latest server configuration.');
        }
      } catch (err) {
        const message = describeError(err);
        setGuildLoadError(message);
        pushToast('error', message);
      } finally {
        setRefreshing(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    let cancelled = false;
    const initialRoute = readRouteFromLocation();
    const canonicalUrl = getRouteUrl(initialRoute);
    if (`${window.location.pathname}${window.location.search}` !== canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
    const bootstrap = async () => {
      try {
        const result = await loadGlobalData();
        if (cancelled) return;
        if (
          (initialRoute.view === 'servers' || initialRoute.view === 'dashboard') &&
          !result.user
        ) {
          window.location.replace('/auth/discord');
          return;
        }
        if (initialRoute.view === 'dashboard') {
          const targetGuild = result.guilds.find((guild) => guild.id === initialRoute.guildId);
          if (!targetGuild) {
            const serversRoute: AppRoute = { view: 'servers', guildId: '', tab: 'overview' };
            window.history.replaceState(null, '', getRouteUrl(serversRoute));
            setRoute(serversRoute);
          } else {
            const targetRoute =
              !targetGuild.owner &&
              !targetGuild.admin &&
              initialRoute.tab !== 'overview' &&
              initialRoute.tab !== 'music'
                ? { ...initialRoute, tab: 'overview' as const }
                : initialRoute;
            if (targetRoute !== initialRoute) {
              window.history.replaceState(null, '', getRouteUrl(targetRoute));
              setRoute(targetRoute);
            }
            await loadGuildData(targetRoute.guildId);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const message = `Failed to load Zenith API: ${describeError(err)}`;
          setBootstrapError(message);
          pushToast('error', message);
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
          setRouteLoading(false);
        }
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [loadGlobalData, loadGuildData, pushToast]);

  // Live ticking uptime clock matching screenshots 4–7
  useEffect(() => {
    const timer = setInterval(() => setUptimeSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const selectedGuild = useMemo(
    () =>
      guilds.find((g) => g.id === selectedGuildId) ||
      (!selectedGuildId ? guilds[0] : null) ||
      null,
    [guilds, selectedGuildId]
  );

  const navigateTo = useCallback(
    (nextRoute: AppRoute, replace = false) => {
      const url = getRouteUrl(nextRoute);
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
      setRoute(nextRoute);
      setGuildLoadError(null);
      setBootstrapError(null);
      setRouteLoading(
        nextRoute.view === 'dashboard' &&
          nextRoute.guildId !== selectedGuildId
      );
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [selectedGuildId]
  );

  useEffect(() => {
    const handlePopState = () => {
      let nextRoute = readRouteFromLocation();
      const canonicalUrl = getRouteUrl(nextRoute);
      if (`${window.location.pathname}${window.location.search}` !== canonicalUrl) {
        window.history.replaceState(null, '', canonicalUrl);
      }
      if (nextRoute.view === 'dashboard') {
        if (!user) {
          window.location.replace('/auth/discord');
          return;
        }
        const targetGuild = guildsRef.current.find((guild) => guild.id === nextRoute.guildId);
        if (!targetGuild) {
          const serversRoute: AppRoute = { view: 'servers', guildId: '', tab: 'overview' };
          window.history.replaceState(null, '', getRouteUrl(serversRoute));
          setRoute(serversRoute);
          setRouteLoading(false);
          return;
        }
        if (
          !targetGuild.owner &&
          !targetGuild.admin &&
          nextRoute.tab !== 'overview' &&
          nextRoute.tab !== 'music'
        ) {
          nextRoute = { ...nextRoute, tab: 'overview' };
          window.history.replaceState(null, '', getRouteUrl(nextRoute));
        }
      }
      const needsGuildLoad =
        nextRoute.view === 'dashboard' && nextRoute.guildId !== selectedGuildId;
      setRoute(nextRoute);
      setGuildLoadError(null);
      setRouteLoading(needsGuildLoad);
      if (needsGuildLoad) {
        void loadGuildData(nextRoute.guildId).finally(() => setRouteLoading(false));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [guilds, loadGuildData, selectedGuildId, user]);

  const dirty = useMemo(() => {
    if (!savedConfig || !draftConfig) return false;
    return JSON.stringify(savedConfig) !== JSON.stringify(draftConfig);
  }, [savedConfig, draftConfig]);

  const handleOpenDashboard = () => {
    if (!user) {
      window.location.assign('/auth/discord');
      return;
    }
    navigateTo({ view: 'servers', guildId: '', tab: 'overview' });
  };

  const handleSelectGuild = async (guildId: string) => {
    const nextRoute: AppRoute = { view: 'dashboard', guildId, tab: 'overview' };
    navigateTo(nextRoute);
    await loadGuildData(guildId);
    setRouteLoading(false);
  };

  const handleSave = async () => {
    if (!selectedGuild || !draftConfig || !(selectedGuild.owner || selectedGuild.admin)) return;
    setSaving(true);
    try {
      const moduleLabel = activeTab.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      const res = await zenithApi.saveGuildConfig(
        selectedGuild.id,
        draftConfig,
        moduleLabel,
        `Saved ${moduleLabel} configuration changes.`
      );
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      setAuditLogs((prev) => [res.auditEntry, ...prev]);
      if (moduleName === 'Custom Bot') {
        const profile = res.customBotResult;
        if (!res.webhookDelivered || !profile) {
          pushToast(
            'info',
            `${summary} Saved, but the bot did not confirm profile application.`,
          );
          return;
        }
        const applied = profile.appliedFields || [];
        const failed = profile.failedFields || [];
        const unsupported = profile.unsupportedFields || [];
        const details = [
          applied.length ? `Applied: ${applied.join(', ')}.` : '',
          failed.length
            ? `Failed: ${failed.map((item) => `${item.field}: ${item.error}`).join('; ')}.`
            : '',
          unsupported.length
            ? `Discord bot profiles do not support: ${unsupported.join(', ')}.`
            : '',
          'Username, avatar, and presence are global to the bot, not separate per server.',
        ]
          .filter(Boolean)
          .join(' ');
        pushToast(
          failed.length > 0
            ? 'error'
            : unsupported.length > 0
              ? 'info'
              : 'success',
          `${summary} ${details}`,
        );
        return;
      }
      pushToast(
        res.webhookDelivered ? 'success' : 'info',
        res.webhookDelivered
          ? 'Changes saved & pushed to Zenith bot!'
          : 'Saved on disk, but the bot bridge did not confirm a live update.'
      );
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSave = async (nextConfig: GuildConfig, moduleName: string, summary: string) => {
    if (!selectedGuild || !(selectedGuild.owner || selectedGuild.admin)) return;
    try {
      const res = await zenithApi.saveGuildConfig(selectedGuild.id, nextConfig, moduleName, summary);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      setAuditLogs((prev) => [res.auditEntry, ...prev]);
      pushToast(
        res.webhookDelivered ? 'success' : 'info',
        res.webhookDelivered
          ? summary
          : `${summary} Saved on disk, but the bot bridge did not confirm a live update.`,
      );
    } catch (err) {
      pushToast('error', (err as Error).message);
    }
  };

  const handlePublishTicketPanel = async (panelId: string): Promise<string> => {
    if (!selectedGuild || !draftConfig) {
      throw new Error('Select a Discord server before publishing a ticket panel.');
    }
    if (!(selectedGuild.owner || selectedGuild.admin)) {
      throw new Error('Only the server owner or a server manager can publish ticket panels.');
    }
    const panel = draftConfig.tickets.panels.find((item) => item.id === panelId);
    if (!panel) throw new Error('The selected ticket panel is no longer available.');

    setSaving(true);
    try {
      const saved = await zenithApi.saveGuildConfig(
        selectedGuild.id,
        draftConfig,
        'Ticket System',
        `Saved ticket panel "${panel.name}" before publishing.`,
      );
      setSavedConfig(saved.config);
      setDraftConfig(saved.config);
      setAuditLogs((prev) => [saved.auditEntry, ...prev]);
      if (!saved.webhookDelivered) {
        throw new Error(
          'Ticket settings were saved, but the bot did not confirm the configuration update. Panel not sent.',
        );
      }

      const result = await zenithApi.publishTicketPanel(selectedGuild.id, panelId);
      if (
        !result.ok ||
        !result.webhookDelivered ||
        !/^\d{15,22}$/.test(result.messageId)
      ) {
        throw new Error('Discord did not confirm the ticket panel with a real message ID.');
      }
      setAuditLogs((prev) => [result.auditEntry, ...prev]);
      return result.messageId;
    } finally {
      setSaving(false);
    }
  };

  const updateDraft = useCallback((updater: (prev: GuildConfig) => GuildConfig) => {
    setDraftConfig((prev) => (prev ? updater(prev) : prev));
  }, []);

  const liveUptime = formatUptime(uptimeSeconds);
  const handleWelcomeTest = async () => {
    if (!selectedGuild || !draftConfig) return;
    try {
      const welcomer = draftConfig.welcomer;
      const messageType = welcomer.welcomeMessageType || 'simple';
      const needsTemplate = messageType === 'template' || messageType === 'both';
      const template = needsTemplate
        ? (draftConfig.savedTemplates || []).find((item) => item.id === welcomer.welcomeTemplateId)
        : undefined;
      if (needsTemplate && !template) {
        throw new Error('Select a saved welcome template first.');
      }
      const templateMessage = template?.draft.content || '';
      const content =
        messageType === 'template'
          ? templateMessage
          : messageType === 'both'
            ? [welcomer.welcomeMessage, templateMessage].filter(Boolean).join('\n')
            : welcomer.welcomeMessage;
      if (!content.trim()) {
        throw new Error('Add welcome text or select a template before testing.');
      }
      const channelId =
        welcomer.welcomeChannelIds?.[0] || welcomer.welcomeChannelId || '';
      const templateDraft = template?.draft || draftConfig.messageBuilder;
      const bannerEnabled =
        templateDraft.welcomeBannerEnabled !== false &&
        draftConfig.messageBuilder.welcomeBannerEnabled !== false;
      const result = await zenithApi.sendEmbedMessage(
        selectedGuild.id,
        {
          ...templateDraft,
          channelId,
          structureType: bannerEnabled ? 'embed-canvas' : 'embed',
          content,
          title: welcomer.welcomeTitle || templateDraft.title || 'Welcome!',
          description: templateDraft.description || content,
          color: welcomer.welcomeColor || templateDraft.color,
          welcomeCard:
            templateDraft.welcomeCard || draftConfig.messageBuilder.welcomeCard,
          welcomeBannerEnabled: bannerEnabled,
          allowMentions: false,
        },
        {
          mode: 'welcome-test',
          templateId: template?.id,
          allowMentions: false,
        },
      );
      if (!result.ok || !/^\d{15,22}$/.test(result.messageId)) {
        throw new Error('Discord did not confirm the welcome test with a real message ID.');
      }
      const targetChannel = selectedGuild.channels.find((channel) => channel.id === channelId);
      pushToast(
        'success',
        `Welcome test sent to ${targetChannel ? `#${targetChannel.name}` : 'the server system channel'} (message ID: ${result.messageId}).`,
      );
    } catch (err) {
      pushToast('error', describeError(err));
    }
  };

  const renderOverview = (guild: GuildSummary) => (
    <div className="space-y-6">
      <OverviewModule guild={guild} status={status} liveUptime={liveUptime} />
      <UserOverviewModule guild={guild} />
    </div>
  );

  const renderModule = () => {
    if (!selectedGuild) {
      return (
        <div className="rounded-2xl bg-[#111115] border border-[#1d1d24] p-12 text-center text-sm text-[#8a8a95]">
          Loading server configuration...
        </div>
      );
    }
    if (guildLoadError) {
      return (
        <div className="rounded-2xl bg-[#111115] border border-[#1d1d24] p-8 text-center">
          <p className="text-sm font-semibold text-white" role="alert">
            Server data could not be loaded.
          </p>
          <p className="mt-2 text-sm text-[#ff8b8f]">{guildLoadError}</p>
          <button
            type="button"
            onClick={() => void loadGuildData(selectedGuild.id, true)}
            className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#ff4d52] px-5 text-sm font-bold text-white hover:bg-[#ff6166]"
          >
            Retry
          </button>
        </div>
      );
    }
    const isAdmin = Boolean(selectedGuild.admin || selectedGuild.owner);
    if (!isAdmin) {
      if (activeTab === 'music') {
        return (
          <MusicModule
            guild={selectedGuild}
            config={null}
            canManageSettings={false}
            onUpdate={updateDraft}
            onToast={pushToast}
          />
        );
      }
      return renderOverview(selectedGuild);
    }
    if (!draftConfig) {
      return (
        <div className="rounded-2xl bg-[#111115] border border-[#1d1d24] p-12 text-center text-sm text-[#8a8a95]">
          Loading server configuration...
        </div>
      );
    }

    switch (activeTab) {
      case 'overview':
        return renderOverview(selectedGuild);
      case 'general':
        return (
          <GeneralModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onQuickSave={handleQuickSave}
          />
        );
      case 'automod':
        return (
          <AutomodModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onToast={pushToast}
          />
        );
      case 'logging':
        return <LoggingModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} />;
      case 'custom-bot':
        return (
          <CustomBotModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onQuickSave={handleQuickSave}
            onToast={pushToast}
          />
        );
      case 'commands':
        return <CommandsModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'leveling':
        return <LevelingModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'channels':
        return (
          <ChannelsModule
            guild={selectedGuild}
            onChannelsChange={(channels) =>
              setGuilds((prev) => {
                const next = prev.map((g) =>
                  g.id === selectedGuild.id ? { ...g, channels } : g
                );
                guildsRef.current = next;
                return next;
              })
            }
            onToast={pushToast}
          />
        );
      case 'music':
        return <MusicModule guild={selectedGuild} config={draftConfig} canManageSettings onUpdate={updateDraft} onToast={pushToast} />;
      case 'autoresponder':
        return <AutoresponderModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'suggestions':
        return (
          <SuggestionsModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onToast={pushToast}
            onQuickSave={handleQuickSave}
          />
        );
      case 'translator':
        return <TranslatorModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'modlogs':
        return (
          <ModlogsModule
            guild={selectedGuild}
            modlogs={modlogs}
            onRefreshModlogs={() => loadGuildData(selectedGuild.id)}
            onToast={pushToast}
          />
        );
      case 'auto-role':
        return <AutoRoleModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'media-channels':
        return <MediaChannelsModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'welcomer':
        return (
          <WelcomerModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onToast={pushToast}
            onTestWelcome={handleWelcomeTest}
          />
        );
      case 'stats-tracker':
        return <StatsTrackerModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'events':
        return (
          <EventsModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onToast={pushToast}
            onQuickSave={handleQuickSave}
          />
        );
      case 'ticket-system':
        return (
          <TicketSystemModule
            guild={selectedGuild}
            config={draftConfig}
            onUpdate={updateDraft}
            onToast={pushToast}
            onQuickSave={handleQuickSave}
            onPublishTicketPanel={handlePublishTicketPanel}
          />
        );
      case 'temp-voice':
        return <TempVoiceModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'notifications':
        return <NotificationsModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'role-sync':
        return <RoleSyncModule guild={selectedGuild} config={draftConfig} onUpdate={updateDraft} onToast={pushToast} />;
      case 'message-builder':
        return (
          <MessageBuilderModule
            guild={selectedGuild}
            user={user}
            config={draftConfig}
            onUpdate={updateDraft}
            onQuickSave={handleQuickSave}
            onToast={pushToast}
          />
        );
      case 'audit-logs':
        return (
          <AuditLogsModule
            logs={auditLogs}
            guildName={selectedGuild.name}
            onRefreshLogs={() => loadGuildData(selectedGuild.id, true)}
            onToast={pushToast}
          />
        );
      default:
        return <UserOverviewModule guild={selectedGuild} />;
    }
  };

  if (booting || routeLoading) {
    return <PageLoadingFallback />;
  }

  if (bootstrapError && (view === 'servers' || view === 'dashboard') && !user) {
    return (
      <main className="min-h-screen bg-[#0a0a0c] px-6 flex items-center justify-center text-center">
        <div className="max-w-md">
          <p className="text-base font-bold text-white">Zenith dashboard could not load.</p>
          <p className="mt-2 text-sm text-[#ff8b8f]" role="alert">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 min-h-[42px] rounded-lg bg-[#ff4d52] px-5 text-sm font-bold text-white hover:bg-[#ff6166]"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <>
      {view === 'landing' && (
        <Suspense fallback={<PageLoadingFallback />}>
          <LandingPage
            stats={status ? { ...status, uptimeFormatted: liveUptime } : null}
            changelogs={changelogs}
            onOpenDashboard={handleOpenDashboard}
            onOpenChangelogs={() =>
              navigateTo({ view: 'changelogs', guildId: '', tab: 'overview' })
            }
            onOpenInvite={() => setInviteOpen('Zenith')}
            onOpenPremium={() => setPremiumOpen(true)}
          />
        </Suspense>
      )}

      {view === 'changelogs' && (
        <Suspense fallback={<PageLoadingFallback />}>
          <ChangelogsPage
            onGoHome={() => navigateTo({ view: 'landing', guildId: '', tab: 'overview' })}
            onOpenInvite={() => setInviteOpen('Zenith')}
            onOpenDashboard={handleOpenDashboard}
          />
        </Suspense>
      )}

      {view === 'servers' && user && (
        <Suspense fallback={<PageLoadingFallback />}>
          <ServerSelector
            user={user}
            guilds={guilds}
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                const refreshed = await loadGlobalData();
                if (!refreshed.user) {
                  window.location.assign('/auth/discord');
                  return;
                }
                pushToast('success', 'Server list refreshed.');
              } catch (err) {
                pushToast('error', `Server list could not be refreshed: ${describeError(err)}`);
              } finally {
                setRefreshing(false);
              }
            }}
            onSelectGuild={handleSelectGuild}
            onInviteGuild={(name) => setInviteOpen(name || 'Zenith')}
            onOpenPremium={() => setPremiumOpen(true)}
            onLogout={async () => {
              try {
                await zenithApi.logout();
                setUser(null);
                guildsRef.current = [];
                setGuilds([]);
                navigateTo({ view: 'landing', guildId: '', tab: 'overview' });
              } catch (err) {
                pushToast('error', (err as Error).message);
              }
            }}
            onBackHome={() => navigateTo({ view: 'landing', guildId: '', tab: 'overview' })}
          />
        </Suspense>
      )}

      {view === 'dashboard' && user && selectedGuild && (
        <Suspense fallback={<PageLoadingFallback />}>
          <DashboardShell
            user={user}
            guild={selectedGuild}
            activeTab={activeTab}
            dirty={dirty}
            dirtyMessage={`${activeTab.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} configuration changed`}
            saving={saving}
            refreshing={refreshing}
            onChangeTab={(tab) =>
              navigateTo({ view: 'dashboard', guildId: selectedGuild.id, tab })
            }
            onBackToServers={() => navigateTo({ view: 'servers', guildId: '', tab: 'overview' })}
            onBackHome={() => navigateTo({ view: 'landing', guildId: '', tab: 'overview' })}
            onRefresh={() => loadGuildData(selectedGuild.id, true)}
            onReset={() => {
              setDraftConfig(savedConfig);
              pushToast('info', 'Reverted unsaved changes.');
            }}
            onSave={handleSave}
            onOpenPremium={() => setPremiumOpen(true)}
            onLogout={async () => {
              try {
                await zenithApi.logout();
                setUser(null);
                guildsRef.current = [];
                setGuilds([]);
                navigateTo({ view: 'landing', guildId: '', tab: 'overview' });
              } catch (err) {
                pushToast('error', (err as Error).message);
              }
            }}
          >
            <Suspense fallback={<PageLoadingFallback />}>{renderModule()}</Suspense>
          </DashboardShell>
        </Suspense>
      )}

      {/* Premium Modal */}
      <Modal
        open={premiumOpen}
        title="Zenith Premium"
        subtitle="Unlock custom whitelabel branding, 24/7 audio filters, and priority shards."
        onClose={() => setPremiumOpen(false)}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-gradient-to-br from-[#211a0d] to-[#111115] border border-amber-400/35 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#facc15] font-extrabold text-lg">
                <Crown className="w-5 h-5" />
                Pro Server Tier
              </div>
              <span className="text-xl font-extrabold text-white">$4.99<span className="text-xs font-medium text-zinc-400">/mo</span></span>
            </div>
            <ul className="mt-4 space-y-2.5 text-sm text-zinc-200">
              {[
                'Custom Bot Name, Status & Avatar',
                '24/7 High-Bitrate Music Node & Audio Filters',
                'Unlimited Automod Bypasses & Regex Rules',
                'Multi-Server Role Sync & Priority Support',
              ].map((perk) => (
                <li key={perk} className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#facc15] shrink-0" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setPremiumOpen(false)}
              className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm font-semibold cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                setPremiumOpen(false);
                pushToast('info', 'Contact Team Zenith to activate Premium for your guild ID.');
              }}
              className="px-5 py-2 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-black text-sm font-extrabold cursor-pointer"
            >
              Upgrade Server
            </button>
          </div>
        </div>
      </Modal>

      {/* Invite Bot Modal */}
      <Modal
        open={Boolean(inviteOpen)}
        title={`Invite ${inviteOpen || 'Zenith'} to Discord`}
        subtitle="Add Zenith to your Discord server with the permissions needed for its dashboard features."
        onClose={() => setInviteOpen(null)}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[#0b0b0f] border border-[#1f1f28] p-4 text-sm text-zinc-300 leading-relaxed">
            Discord will ask you to choose a server and approve the bot permissions. Once added, refresh the Server List to start configuring Zenith.
          </div>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setInviteOpen(null)}
              className="px-4 py-2 rounded-lg bg-[#1c1c23] text-zinc-200 text-sm font-semibold cursor-pointer"
            >
              Close
            </button>
            <a
              href="/auth/discord/invite"
              onClick={() => setInviteOpen(null)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#ff4d52] hover:bg-[#ff6166] text-white text-sm font-bold"
            >
              Add Zenith to Discord
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </Modal>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
