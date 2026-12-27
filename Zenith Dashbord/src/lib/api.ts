import type {
  AuditLogEntry,
  BotStatus,
  ChangelogItem,
  DiscordChannel,
  GuildConfig,
  GuildSummary,
  MessageBuilderDraft,
  ModlogEntry,
  MusicPlayerState,
  MusicQueueTrack,
  UserProfile,
} from '../types/zenith';

function isChangelogItem(item: unknown): item is ChangelogItem {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.version === 'string' &&
    typeof candidate.date === 'string' &&
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.changes) &&
    candidate.changes.every((change) => typeof change === 'string')
  );
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    if (res.ok) throw new Error(`Dashboard returned an invalid JSON response (${res.status}).`);
    data = null;
  }
  if (!res.ok) {
    const error =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as { error?: unknown }).error
        : null;
    throw new Error(typeof error === 'string' ? error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const zenithApi = {
  getCurrentUser: (): Promise<{ user: UserProfile | null }> =>
    requestJson('/api/auth/me'),
  logout: (): Promise<{ ok: boolean }> =>
    requestJson('/api/auth/logout', { method: 'POST' }),
  getStats: (): Promise<BotStatus> => requestJson('/api/stats'),
  getChangelogs: async (): Promise<ChangelogItem[]> => {
    const items = await requestJson<unknown>('/api/changelogs');
    if (!Array.isArray(items)) throw new Error('Dashboard returned an invalid changelog response.');
    return items.map((item) => {
      if (!isChangelogItem(item)) throw new Error('Dashboard returned an invalid changelog response.');
      return item;
    });
  },
  getGuilds: (): Promise<GuildSummary[]> => requestJson('/api/guilds'),
  getGuildDetail: (guildId: string): Promise<{ guild: GuildSummary; config: GuildConfig }> =>
    requestJson(`/api/guilds/${guildId}`),
  getGuildOverview: (guildId: string): Promise<{ guild: GuildSummary }> =>
    requestJson(`/api/guilds/${guildId}/overview`),
  saveGuildConfig: (
    guildId: string,
    config: GuildConfig,
    moduleName: string,
    summary: string
  ): Promise<{
    ok: boolean;
    config: GuildConfig;
    auditEntry: AuditLogEntry;
    webhookDelivered: boolean;
    savedAt: string;
    customBotResult?: {
      ok?: boolean;
      appliedFields?: string[];
      failedFields?: { field: string; error: string }[];
      unsupportedFields?: string[];
    };
  }> =>
    requestJson(`/api/guilds/${guildId}/config`, {
      method: 'PUT',
      body: JSON.stringify({ config, moduleName, summary }),
    }),
  publishTicketPanel: (
    guildId: string,
    panelId: string
  ): Promise<{ ok: boolean; channelId: string; messageId: string; auditEntry: AuditLogEntry; webhookDelivered: boolean }> =>
    requestJson(`/api/guilds/${guildId}/tickets/panels/${encodeURIComponent(panelId)}/send`, {
      method: 'POST',
    }),
  createChannel: (
    guildId: string,
    payload: { name: string; type: DiscordChannel['type']; category: string; slowmode?: number; nsfw?: boolean; topic?: string }
  ): Promise<{ channel: DiscordChannel; channels: DiscordChannel[] }> =>
    requestJson(`/api/guilds/${guildId}/channels`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateChannel: (
    guildId: string,
    channelId: string,
    patch: Partial<DiscordChannel>
  ): Promise<{ channel: DiscordChannel; channels: DiscordChannel[] }> =>
    requestJson(`/api/guilds/${guildId}/channels/${channelId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteChannel: (guildId: string, channelId: string): Promise<{ ok: boolean; channels: DiscordChannel[] }> =>
    requestJson(`/api/guilds/${guildId}/channels/${channelId}`, {
      method: 'DELETE',
    }),
  getMusicState: (guildId: string): Promise<MusicPlayerState> =>
    requestJson(`/api/guilds/${guildId}/music`),
  queueMusicTrack: (
    guildId: string,
    query: string
  ): Promise<{ state: MusicPlayerState; track: MusicQueueTrack; webhookDelivered: boolean }> =>
    requestJson(`/api/guilds/${guildId}/music/queue`, {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),
  controlMusic: (
    guildId: string,
    payload: { action: 'toggle-pause' | 'skip' | 'stop' | 'cycle-loop' | 'volume' | 'remove'; volume?: number; trackId?: string }
  ): Promise<MusicPlayerState> =>
    requestJson(`/api/guilds/${guildId}/music/control`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAuditLogs: (guildId: string): Promise<AuditLogEntry[]> => requestJson(`/api/guilds/${guildId}/audit-logs`),
  getModlogs: (guildId: string): Promise<ModlogEntry[]> => requestJson(`/api/guilds/${guildId}/modlogs`),
  createModlog: (guildId: string, payload: { userTag: string; userId: string; action: ModlogEntry['action']; reason: string }): Promise<ModlogEntry> =>
    requestJson(`/api/guilds/${guildId}/modlogs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateModlogStatus: (guildId: string, caseId: string, active: boolean): Promise<ModlogEntry> =>
    requestJson(`/api/guilds/${guildId}/modlogs/${caseId}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  deleteModlog: (guildId: string, caseId: string): Promise<{ ok: boolean }> =>
    requestJson(`/api/guilds/${guildId}/modlogs/${caseId}`, {
      method: 'DELETE',
    }),
  sendEmbedMessage: (
    guildId: string,
    draft: MessageBuilderDraft,
    options?: { mode?: 'send' | 'update' | 'test-dm' | 'welcome-test'; templateId?: string; targetMessageId?: string; allowMentions?: boolean }
  ): Promise<{ ok: boolean; id: string; messageId: string; webhookDelivered: boolean; mode: string; sentAt: string }> =>
    requestJson(`/api/guilds/${guildId}/messages/send`, {
      method: 'POST',
      body: JSON.stringify({
        ...draft,
        draft,
        mode: options?.mode || 'send',
        templateId: options?.templateId,
        targetMessageId: options?.targetMessageId,
        allowMentions: options?.allowMentions ?? Boolean(draft.allowMentions),
      }),
    }),
  uploadImage: (
    guildId: string,
    payload: { dataUrl: string; filename: string }
  ): Promise<{ url: string; size: number; mime: string; filename: string }> =>
    requestJson(`/api/guilds/${guildId}/uploads`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  fetchWelcomePreviewBlob: async (
    guildId: string,
    welcomeCard: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<Blob> => {
    const res = await fetch(`/api/guilds/${guildId}/welcome-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ welcomeCard }),
      signal,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error((errData as { error?: string }).error || `Preview failed (${res.status})`);
    }
    return res.blob();
  },
  testWebhook: (guildId: string, webhookUrl: string): Promise<{ ok: boolean }> =>
    requestJson(`/api/guilds/${guildId}/test-webhook`, {
      method: 'POST',
      body: JSON.stringify({ webhookUrl }),
    }),
};
