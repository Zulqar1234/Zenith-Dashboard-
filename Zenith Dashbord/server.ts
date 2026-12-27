import crypto from "crypto";
import compression from "compression";
import dotenv from "dotenv";
import express, { type Request, type RequestHandler, type Response } from "express";
import fs from "fs";
import type { Server } from "node:http";
import path from "path";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import type { Client, Guild } from "discord.js";
import { build as buildVite } from "vite";
import {
  formatOrdinal,
  isAllowedLocalAssetPath,
  isSafeHttpsUrlSyntax,
  renderWelcomeCardPng,
} from "./server/welcomeCanvas.ts";
import type {
  AuditLogEntry,
  AutomodConfig,
  AutomodRuleConfig,
  AutoresponderRule,
  ChangelogItem,
  CommandItem,
  DiscordChannel,
  GuildConfig,
  GuildSummary,
  LogActionItem,
  ModlogEntry,
  MusicPlayerState,
  MusicQueueTrack,
  UserProfile,
} from "./src/types/zenith.ts";
import {
  AUTOMOD_RULES_CATALOG,
  COMMAND_CATALOG,
  DEFAULT_BLOCKED_EXTENSIONS,
  DEFAULT_LOGGING_ACTIONS,
} from "./src/data/zenithCatalog.ts";
import {
  canManageGuild,
  canMemberAccessGuildRoute,
  filterVisibleGuilds,
} from "./src/serverAccess.ts";
const session = require("express-session") as (
  options: {
    secret: string;
    resave: boolean;
    saveUninitialized: boolean;
    cookie: {
      httpOnly: boolean;
      sameSite: "lax";
      secure: boolean;
      maxAge: number;
    };
  },
) => RequestHandler;

dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DASHBOARD_ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(DASHBOARD_ROOT, "data");
const GUILDS_DIR = path.join(DATA_DIR, "guilds");
const MODLOGS_FILE = path.join(DATA_DIR, "modlogs.json");
const AUDIT_FILE = path.join(DATA_DIR, "audit-logs.json");
const SENT_MESSAGES_FILE = path.join(DATA_DIR, "sent-messages.json");
const BUILD_FINGERPRINT_FILE = path.join(__dirname, "dist", ".source-fingerprint");

const UPLOADS_DIR = path.join(DASHBOARD_ROOT, "uploads");
const DISCORD_CALLBACK_URL = "http://localhost:3000/auth/discord/callback";
const DISCORD_API_URL = "https://discord.com/api/v10";
let discordClient: Client | null = null;
let dashboardRankStore: {
  getLeaderboard: (
    guildId: string,
    type: "text" | "voice",
    limit?: number,
  ) => { username: string; level: number; avatarURL?: string }[];
} | null = null;
let CONNECTED_GUILDS: GuildSummary[] = [];
const botGuildSummaryCache = new Map<
  string,
  { updatedAt: number; summary: Omit<GuildSummary, "owner" | "admin"> }
>();
const guildMemberFetches = new Map<string, { fetchedAt: number; pending?: Promise<void> }>();
const discordGuildRefreshes = new Map<
  string,
  Promise<DiscordGuildAccessSnapshot>
>();
const GUILD_SUMMARY_TTL_MS = 15_000;
const GUILD_MEMBER_FETCH_TTL_MS = 15_000;
const OAUTH_GUILD_PERMISSION_TTL_MS = 10_000;
let modlogCountCache: {
  modifiedAt: number;
  size: number;
  counts: Map<string, number>;
} | null = null;

interface DiscordOAuthGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
  permissions_new?: string;
  approximate_member_count?: number;
  approximate_presence_count?: number;
}

interface DiscordGuildAccessSnapshot {
  guilds: DiscordOAuthGuild[];
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  fetchedAt: number;
}

interface DashboardSession {
  oauthState?: string;
  dashboardUser?: UserProfile;
  oauthGuilds?: DiscordOAuthGuild[];
  oauthGuildsFetchedAt?: number;
  discordAccessToken?: string;
  discordRefreshToken?: string;
  discordTokenExpiresAt?: number;
  save(callback: (error?: Error) => void): void;
  destroy(callback: (error?: Error) => void): void;
}

declare global {
  namespace Express {
    interface Request {
      sessionID: string;
      session: DashboardSession;
    }
  }
}
fs.mkdirSync(GUILDS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function getDashboardBuildFingerprint(): string {
  const hash = crypto.createHash("sha256");
  const files: string[] = [];
  const collectFiles = (directory: string): void => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) collectFiles(fullPath);
      else if (entry.isFile()) files.push(fullPath);
    }
  };
  collectFiles(path.join(__dirname, "src"));
  collectFiles(path.join(__dirname, "public"));
  files.push(
    path.join(__dirname, "index.html"),
    path.join(__dirname, "package.json"),
    path.join(__dirname, "package-lock.json"),
    path.join(__dirname, "vite.config.ts"),
  );

  for (const filePath of [...new Set(files)].sort()) {
    try {
      const stat = fs.statSync(filePath);
      hash.update(
        `${path.relative(__dirname, filePath)}:${stat.size}:${stat.mtimeMs}\n`,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return hash.digest("hex");
}

async function ensureProductionBuild(): Promise<string> {
  const distDir = path.join(__dirname, "dist");
  const indexFile = path.join(distDir, "index.html");
  const fingerprint = getDashboardBuildFingerprint();
  let currentFingerprint = "";
  try {
    currentFingerprint = fs.readFileSync(BUILD_FINGERPRINT_FILE, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  if (fs.existsSync(indexFile) && currentFingerprint === fingerprint) {
    return distDir;
  }

  console.log("[Dashboard] Source changed; building the production website.");
  await buildVite({ root: __dirname });
  fs.writeFileSync(BUILD_FINGERPRINT_FILE, fingerprint, "utf8");
  console.log("[Dashboard] Production build is ready.");
  return distDir;
}

app.use(compression());
app.use("/api", (_req: Request, res: Response, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
app.use(express.json({ limit: "12mb" }));
app.use(
  session({
    secret:
      process.env.CLIENT_SECRET ||
      process.env.DISCORD_TOKEN ||
      crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  }),
);
app.use(
  "/uploads",
  express.static(UPLOADS_DIR, { dotfiles: "ignore", fallthrough: true }),
);

const RATE_BUCKETS = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const entry = RATE_BUCKETS.get(key);
  if (!entry || entry.resetAt <= now) {
    RATE_BUCKETS.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function isSafeGuildId(guildId: string): boolean {
  return /^\d{10,22}$/.test(guildId);
}

app.get("/auth/discord", (req: Request, res: Response) => {
  const clientId = process.env.CLIENT_ID;
  if (!clientId || !process.env.CLIENT_SECRET) {
    res.status(503).send("Discord OAuth is not configured.");
    return;
  }

  const state = crypto.randomBytes(24).toString("hex");
  req.session.oauthState = state;
  const authorizeUrl = new URL("https://discord.com/oauth2/authorize");
  authorizeUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: DISCORD_CALLBACK_URL,
    response_type: "code",
    scope: "identify guilds",
    state,
  }).toString();
  res.redirect(authorizeUrl.toString());
});

app.get("/auth/discord/invite", (_req: Request, res: Response) => {
  const clientId = process.env.CLIENT_ID;
  if (!clientId || !/^\d{15,22}$/.test(clientId)) {
    res.status(503).send("Discord bot invitation is not configured.");
    return;
  }

  const inviteUrl = new URL("https://discord.com/oauth2/authorize");
  inviteUrl.search = new URLSearchParams({
    client_id: clientId,
    scope: "bot applications.commands",
    permissions: "8",
  }).toString();
  res.redirect(inviteUrl.toString());
});

app.get(
  "/auth/discord/callback",
  async (req: Request, res: Response): Promise<void> => {
    const state = String(req.query.state || "");
    const expectedState = req.session.oauthState || "";
    delete req.session.oauthState;
    if (
      !state ||
      state.length !== expectedState.length ||
      !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expectedState))
    ) {
      res.status(400).send("Discord authorization state is invalid.");
      return;
    }

    const code = String(req.query.code || "");
    if (!code || req.query.error) {
      res.status(400).send("Discord authorization was not completed.");
      return;
    }

    try {
      const tokenResponse = await fetchDiscordApi(`${DISCORD_API_URL}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.CLIENT_ID || "",
          client_secret: process.env.CLIENT_SECRET || "",
          grant_type: "authorization_code",
          code,
          redirect_uri: DISCORD_CALLBACK_URL,
        }),
      });
      if (!tokenResponse.ok) {
        res.status(502).send("Discord sign-in could not be completed.");
        return;
      }
      const tokenData = (await tokenResponse.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        token_type?: string;
      };
      if (!tokenData.access_token) {
        res.status(502).send("Discord did not return an access token.");
        return;
      }

      const authorization = `${tokenData.token_type || "Bearer"} ${tokenData.access_token}`;
      const [userResponse, guildResponse] = await Promise.all([
        fetchDiscordApi(`${DISCORD_API_URL}/users/@me`, {
          headers: { Authorization: authorization },
        }),
        fetchDiscordApi(`${DISCORD_API_URL}/users/@me/guilds?with_counts=true`, {
          headers: { Authorization: authorization },
        }),
      ]);
      if (!userResponse.ok || !guildResponse.ok) {
        res.status(502).send("Discord account data could not be loaded.");
        return;
      }

      const user = (await userResponse.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
        discriminator?: string;
      };
      const oauthGuilds = (await guildResponse.json()) as DiscordOAuthGuild[];
      req.session.dashboardUser = {
        id: user.id,
        username: user.global_name || user.username,
        discriminator: user.discriminator || "0",
        avatarUrl: user.avatar
          ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
          : `https://cdn.discordapp.com/embed/avatars/${Number(user.discriminator || "0") % 5}.png`,
      };
      req.session.oauthGuilds = oauthGuilds.map((guild) => ({
        id: guild.id,
        name: guild.name,
        icon: guild.icon,
        owner: Boolean(guild.owner),
        permissions: String(guild.permissions || "0"),
        permissions_new: guild.permissions_new,
        approximate_member_count: guild.approximate_member_count,
        approximate_presence_count: guild.approximate_presence_count,
      }));
      req.session.discordAccessToken = tokenData.access_token;
      req.session.discordRefreshToken = tokenData.refresh_token;
      req.session.discordTokenExpiresAt =
        Date.now() + Math.max(0, Number(tokenData.expires_in) || 0) * 1000;
      req.session.oauthGuildsFetchedAt = Date.now();
      req.session.save((error) => {
        if (error) {
          console.error("[Dashboard] Could not save the Discord session:", error);
          res.status(500).send("Discord sign-in could not be saved.");
          return;
        }
        res.redirect("/?view=servers");
      });
    } catch (error) {
      console.error("[Dashboard] Discord OAuth callback failed:", error);
      res.status(502).send("Discord sign-in failed. Please try again.");
    }
  },
);

app.get("/api/auth/me", (req: Request, res: Response) => {
  res.json({ user: req.session.dashboardUser || null });
});

app.post("/api/auth/logout", (req: Request, res: Response) => {
  req.session.destroy((error) => {
    if (error) {
      console.error("[Dashboard] Could not end the Discord session:", error);
      res.status(500).json({ error: "Could not sign out." });
      return;
    }
    res.clearCookie("connect.sid", { httpOnly: true, sameSite: "lax" });
    res.json({ ok: true });
  });
});

function toDiscordChannelSummary(guild: Guild): DiscordChannel[] {
  return guild.channels.cache.filter((channel) => !channel.isThread()).map((channel) => {
    const isVoice =
      channel.type === ChannelType.GuildVoice ||
      channel.type === ChannelType.GuildStageVoice;
    const isCategory = channel.type === ChannelType.GuildCategory;
    const textChannel =
      channel.type === ChannelType.GuildText ||
      channel.type === ChannelType.GuildAnnouncement;
    const everyonePermissions = channel.permissionsFor(guild.roles.everyone);
    return {
      id: channel.id,
      name: channel.name,
      type: isCategory ? "category" : isVoice ? "voice" : "text",
      category: channel.parent?.name || "UNCATEGORIZED",
      locked: Boolean(
        everyonePermissions &&
          !everyonePermissions.has(
            isVoice
              ? PermissionFlagsBits.Connect
              : PermissionFlagsBits.SendMessages,
          ),
      ),
      hidden: Boolean(
        everyonePermissions &&
          !everyonePermissions.has(PermissionFlagsBits.ViewChannel),
      ),
      topic: "topic" in channel ? channel.topic || "" : "",
      nsfw: "nsfw" in channel ? Boolean(channel.nsfw) : false,
      slowmode:
        textChannel && "rateLimitPerUser" in channel
          ? Number(channel.rateLimitPerUser) || 0
          : 0,
    };
  });
}

function toGuildSummary(
  oauthGuild: DiscordOAuthGuild,
  guild?: Guild,
): GuildSummary {
  if (guild) {
    const cached = botGuildSummaryCache.get(guild.id);
    if (cached && Date.now() - cached.updatedAt < GUILD_SUMMARY_TTL_MS) {
      return {
        ...cached.summary,
        owner: oauthGuild.owner,
        admin: canManageGuild(oauthGuild),
      };
    }
  }

  const iconUrl =
    guild?.iconURL({ size: 256 }) ||
    (oauthGuild.icon
      ? `https://cdn.discordapp.com/icons/${oauthGuild.id}/${oauthGuild.icon}.png?size=256`
      : undefined);
  const guildMembers = guild ? [...guild.members.cache.values()] : [];
  const topMembers = guild
    ? (dashboardRankStore?.getLeaderboard(guild.id, "text", 10) || []).map(
        (member, index) => ({
          rank: index + 1,
          username: member.username,
          level: member.level,
          avatarUrl: member.avatarURL,
        }),
      )
    : [];
  const channels = guild ? toDiscordChannelSummary(guild) : [];
  const summary: Omit<GuildSummary, "owner" | "admin"> = {
    id: oauthGuild.id,
    name: guild?.name || oauthGuild.name,
    memberCount: guild?.memberCount ?? oauthGuild.approximate_member_count ?? 0,
    onlineCount:
      guild?.members.cache.size
        ? guildMembers.filter(
            (member) => member.presence && member.presence.status !== "offline",
          ).length
        : oauthGuild.approximate_presence_count ?? 0,
    boostCount: guild?.premiumSubscriptionCount || 0,
    tier: "FREE",
    hasBot: Boolean(guild),
    iconKey: oauthGuild.id,
    iconUrl,
    usersPunished: getModlogCounts().get(oauthGuild.id) || 0,
    channelCount: channels.filter((channel) => channel.type !== "category")
      .length,
    roleCount:
      guild?.roles.cache.filter((role) => role.id !== guild.id).size || 0,
    botCount: guildMembers.filter((member) => member.user.bot).length,
    topMembers,
    channels,
    roles: guild
      ? guild.roles.cache
          .filter((role) => role.id !== guild.id)
          .map((role) => ({
            id: role.id,
            name: role.name,
            color: role.hexColor,
            position: role.position,
          }))
      : [],
  };
  if (guild) {
    botGuildSummaryCache.set(guild.id, { updatedAt: Date.now(), summary });
  }
  return {
    ...summary,
    owner: oauthGuild.owner,
    admin: canManageGuild(oauthGuild),
  };
}

function getModlogCounts(): Map<string, number> {
  let modifiedAt = 0;
  let size = 0;
  try {
    const stat = fs.statSync(MODLOGS_FILE);
    modifiedAt = stat.mtimeMs;
    size = stat.size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (
    modlogCountCache &&
    modlogCountCache.modifiedAt === modifiedAt &&
    modlogCountCache.size === size
  ) {
    return modlogCountCache.counts;
  }
  const counts = new Map<string, number>();
  for (const entry of readJson<(ModlogEntry & { guildId?: string })[]>(
    MODLOGS_FILE,
    [],
  )) {
    if (typeof entry.guildId !== "string") continue;
    counts.set(entry.guildId, (counts.get(entry.guildId) || 0) + 1);
  }
  modlogCountCache = { modifiedAt, size, counts };
  return counts;
}

function invalidateGuildSummary(guildId: string): void {
  botGuildSummaryCache.delete(guildId);
}

function refreshConnectedGuilds(): void {
  CONNECTED_GUILDS = (discordClient ? [...discordClient.guilds.cache.values()] : [])
    .map((guild) =>
      toGuildSummary(
        {
          id: guild.id,
          name: guild.name,
          icon: guild.icon,
          owner: false,
          permissions: "0",
        },
        guild,
      ),
    );
}

function getUserGuildSummaries(req: Request): GuildSummary[] {
  const oauthGuilds = req.session.oauthGuilds || [];
  const botGuildIds = new Set(
    discordClient ? [...discordClient.guilds.cache.keys()] : [],
  );
  return filterVisibleGuilds(oauthGuilds, botGuildIds)
    .map((oauthGuild) =>
      toGuildSummary(
        oauthGuild,
        discordClient?.guilds.cache.get(oauthGuild.id),
      ),
    );
}

function discordRequestError(message: string, status: number): Error & {
  status: number;
} {
  return Object.assign(new Error(message), { status });
}

async function fetchDiscordApi(
  url: string,
  options?: RequestInit,
): Promise<globalThis.Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, options);
    if (response.status !== 429 || attempt >= 2) return response;

    const body = (await response.clone().json().catch(() => null)) as
      | { retry_after?: number }
      | null;
    const retryAfterHeader = Number(response.headers.get("retry-after"));
    const retryAfterSeconds =
      Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
        ? retryAfterHeader
        : Number(body?.retry_after) || 0;
    if (retryAfterSeconds <= 0) return response;
    await new Promise((resolve) =>
      setTimeout(resolve, Math.ceil(retryAfterSeconds * 1000)),
    );
  }
}

async function fetchDiscordGuildAccess(
  req: Request,
): Promise<DiscordGuildAccessSnapshot> {
  let accessToken = req.session.discordAccessToken;
  let refreshToken = req.session.discordRefreshToken;
  let tokenExpiresAt = req.session.discordTokenExpiresAt;
  if (!accessToken) {
    throw discordRequestError("Please sign in with Discord again.", 401);
  }

  const refreshAccessToken = async (): Promise<void> => {
    if (!refreshToken) {
      throw discordRequestError("Please sign in with Discord again.", 401);
    }
    const clientId = process.env.CLIENT_ID;
    const clientSecret = process.env.CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw discordRequestError("Discord OAuth is not configured.", 503);
    }
    const tokenResponse = await fetchDiscordApi(
      `${DISCORD_API_URL}/oauth2/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        }),
      },
    );
    if (!tokenResponse.ok) {
      throw discordRequestError(
        "Please sign in with Discord again.",
        tokenResponse.status === 429 ? 429 : 401,
      );
    }
    const tokenData = (await tokenResponse.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokenData.access_token) {
      throw discordRequestError("Discord did not refresh the login token.", 502);
    }
    accessToken = tokenData.access_token;
    refreshToken = tokenData.refresh_token || refreshToken;
    tokenExpiresAt =
      Date.now() + Math.max(0, Number(tokenData.expires_in) || 0) * 1000;
  };

  if (tokenExpiresAt && tokenExpiresAt <= Date.now() + 30_000) {
    await refreshAccessToken();
  }

  const loadGuilds = () =>
    fetchDiscordApi(`${DISCORD_API_URL}/users/@me/guilds?with_counts=true`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  let guildResponse = await loadGuilds();
  if (guildResponse.status === 401) {
    await refreshAccessToken();
    guildResponse = await loadGuilds();
  }
  if (!guildResponse.ok) {
    throw discordRequestError(
      "Discord server permissions could not be refreshed.",
      guildResponse.status === 429 ? 429 : 502,
    );
  }
  const responseGuilds = (await guildResponse.json()) as DiscordOAuthGuild[];
  if (!Array.isArray(responseGuilds)) {
    throw discordRequestError("Discord returned invalid server permissions.", 502);
  }
  return {
    guilds: responseGuilds.map((guild) => ({
      id: guild.id,
      name: guild.name,
      icon: guild.icon,
      owner: Boolean(guild.owner),
      permissions: String(guild.permissions || "0"),
      permissions_new: guild.permissions_new,
      approximate_member_count: guild.approximate_member_count,
      approximate_presence_count: guild.approximate_presence_count,
    })),
    accessToken,
    refreshToken,
    tokenExpiresAt,
    fetchedAt: Date.now(),
  };
}

async function refreshDiscordGuildAccess(req: Request): Promise<void> {
  if (
    req.session.oauthGuildsFetchedAt &&
    Date.now() - req.session.oauthGuildsFetchedAt <
      OAUTH_GUILD_PERMISSION_TTL_MS
  ) {
    return;
  }

  const sessionId = req.sessionID || crypto.randomBytes(12).toString("hex");
  let pending = discordGuildRefreshes.get(sessionId);
  if (!pending) {
    pending = fetchDiscordGuildAccess(req);
    discordGuildRefreshes.set(sessionId, pending);
  }

  try {
    const snapshot = await pending;
    req.session.oauthGuilds = snapshot.guilds;
    req.session.oauthGuildsFetchedAt = snapshot.fetchedAt;
    req.session.discordAccessToken = snapshot.accessToken;
    req.session.discordRefreshToken = snapshot.refreshToken;
    req.session.discordTokenExpiresAt = snapshot.tokenExpiresAt;
  } finally {
    if (discordGuildRefreshes.get(sessionId) === pending) {
      discordGuildRefreshes.delete(sessionId);
    }
  }
}

function hasBotBridgeAuthorization(req: Request): boolean {
  const secret = process.env.BOT_API_SECRET || process.env.DISCORD_TOKEN;
  if (!secret) return false;
  const authHeader = req.header("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  return (
    req.header("x-zenith-secret") === secret || bearerToken === secret
  );
}

app.use(
  "/api/guilds/:guildId",
  async (req: Request, res: Response, next): Promise<void> => {
    const guildId = String(req.params.guildId);
    if (!req.session.dashboardUser) {
      res.status(401).json({ error: "Sign in with Discord to continue." });
      return;
    }
    if (!isSafeGuildId(guildId)) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    try {
      await refreshDiscordGuildAccess(req);
    } catch (error) {
      const status = (error as Error & { status?: number }).status || 502;
      res.status(status).json({
        error:
          error instanceof Error
            ? error.message
            : "Discord server permissions could not be refreshed.",
      });
      return;
    }
    const oauthGuild = req.session.oauthGuilds?.find(
      (guild) => guild.id === guildId,
    );
    if (!oauthGuild) {
      res.status(403).json({ error: "You do not have access to this guild." });
      return;
    }
    if (
      !canManageGuild(oauthGuild) &&
      !canMemberAccessGuildRoute(
        req.method,
        req.originalUrl,
        guildId,
      )
    ) {
      res
        .status(403)
        .json({ error: "Only the owner, an Administrator, or a Manage Server user can access settings." });
      return;
    }
    if (!CONNECTED_GUILDS.some((guild) => guild.id === guildId)) {
      res.status(404).json({ error: "Zenith is not in this guild." });
      return;
    }
    next();
  },
);

function detectImageMagicBytes(
  buf: Buffer,
): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { mime: "image/gif", ext: "gif" };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

function validateImageRef(url: string | undefined): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();
  if (isAllowedLocalAssetPath(trimmed) && !trimmed.includes("..")) return null;
  if (isSafeHttpsUrlSyntax(trimmed)) return null;
  return "Image URL must be an uploaded file or a valid public https:// URL.";
}

function validateMessageDraft(
  draft: Record<string, unknown>,
  mode: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (
    mode !== "test-dm" &&
    mode !== "welcome-test" &&
    (!draft.channelId || typeof draft.channelId !== "string")
  ) {
    errors.channelId = "Please select a target text channel before sending.";
  }

  const content = String(draft.content || "");
  if (content.length > 2000)
    errors.content = `Message text exceeds 2000 chars (${content.length}/2000).`;

  const authorName = String(draft.authorName || "");
  if (authorName.length > 256)
    errors.authorName = `Author name exceeds 256 chars (${authorName.length}/256).`;

  const title = String(draft.title || "");
  if (title.length > 256)
    errors.title = `Title exceeds 256 chars (${title.length}/256).`;

  const titleUrl = String(draft.titleUrl || "").trim();
  if (titleUrl && !isSafeHttpsUrlSyntax(titleUrl)) {
    errors.titleUrl = "Title URL must be a valid public https:// link.";
  }

  const description = String(draft.description || "");
  if (description.length > 4096)
    errors.description = `Description exceeds 4096 chars (${description.length}/4096).`;

  const footerText = String(draft.footerText || "");
  if (footerText.length > 2048)
    errors.footerText = `Footer exceeds 2048 chars (${footerText.length}/2048).`;

  const fields = Array.isArray(draft.fields)
    ? (draft.fields as Array<{ name?: string; value?: string }>)
    : [];
  if (fields.length > 25)
    errors.fields = `Too many embed fields (${fields.length}/25 max).`;

  let totalEmbedChars =
    authorName.length + title.length + description.length + footerText.length;
  fields.forEach((f, idx) => {
    const fn = String(f?.name || "");
    const fv = String(f?.value || "");
    if (fn.length > 256)
      errors[`field_${idx}_name`] = `Field #${idx + 1} name exceeds 256 chars.`;
    if (fv.length > 1024)
      errors[`field_${idx}_value`] =
        `Field #${idx + 1} value exceeds 1024 chars.`;
    totalEmbedChars += fn.length + fv.length;
  });

  if (totalEmbedChars > 6000) {
    errors.embedTotal = `Total embed characters exceed Discord's 6000 limit (${totalEmbedChars}/6000).`;
  }

  const buttons = Array.isArray(draft.buttons)
    ? (draft.buttons as Array<{ label?: string; url?: string; row?: number }>)
    : [];
  if (buttons.length > 25)
    errors.buttons = `Too many buttons (${buttons.length}/25 max across 5 rows).`;
  buttons.forEach((btn, idx) => {
    const label = String(btn?.label || "").trim();
    const url = String(btn?.url || "").trim();
    if (label.length > 80)
      errors[`button_${idx}_label`] =
        `Button #${idx + 1} label exceeds 80 chars.`;
    if (url && !isSafeHttpsUrlSyntax(url)) {
      errors[`button_${idx}_url`] =
        `Button #${idx + 1} URL must use a public https:// address.`;
    }
    const row = Number(btn?.row ?? 1);
    if (Number.isNaN(row) || row < 1 || row > 5) {
      errors[`button_${idx}_row`] =
        `Button #${idx + 1} row must be between 1 and 5.`;
    }
  });

  const imageChecks: Array<[string, string | undefined]> = [
    [
      "authorIconUrl",
      (draft.authorIconUrl || draft.authorAvatarUrl) as string | undefined,
    ],
    ["thumbnailUrl", draft.thumbnailUrl as string | undefined],
    ["imageUrl", draft.imageUrl as string | undefined],
    ["footerIconUrl", draft.footerIconUrl as string | undefined],
    ["standaloneBannerUrl", draft.standaloneBannerUrl as string | undefined],
  ];
  for (const [key, val] of imageChecks) {
    const err = validateImageRef(val);
    if (err) errors[key] = err;
  }

  if (draft.multiMessage && Array.isArray(draft.parts)) {
    const parts = draft.parts as Array<{
      type?: string;
      content?: string;
      imageUrl?: string;
      embed?: Record<string, unknown>;
    }>;
    if (parts.length > 10)
      errors.parts = `Maximum 10 message parts allowed (${parts.length}/10).`;
    parts.forEach((p, idx) => {
      if (p?.type === "text" && String(p.content || "").length > 2000) {
        errors[`part_${idx}`] = `Part #${idx + 1} text exceeds 2000 chars.`;
      }
      if (p?.type === "image") {
        const err = validateImageRef(p.imageUrl);
        if (err) errors[`part_${idx}`] = `Part #${idx + 1}: ${err}`;
      }
      if (p?.type === "embed" && p.embed) {
        const em = p.embed;
        const sum =
          String(em.authorName || "").length +
          String(em.title || "").length +
          String(em.description || "").length +
          String(em.footerText || "").length +
          (Array.isArray(em.fields)
            ? (em.fields as Array<{ name?: string; value?: string }>).reduce(
                (a, f) =>
                  a +
                  String(f?.name || "").length +
                  String(f?.value || "").length,
                0,
              )
            : 0);
        if (sum > 6000)
          errors[`part_${idx}`] =
            `Part #${idx + 1} embed exceeds 6000 total chars (${sum}/6000).`;
      }
    });
  }

  if (Array.isArray(draft.cv2Blocks)) {
    let componentCount = 0;
    const walkCv2 = (
      blocks: Array<Record<string, unknown>>,
      pathPrefix: string,
    ) => {
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (!b || typeof b !== "object") continue;
        componentCount++;
        const imgErr = validateImageRef(
          typeof b.imageUrl === "string" ? b.imageUrl : undefined,
        );
        if (imgErr) errors[`${pathPrefix}_${i}_image`] = imgErr;
        if (Array.isArray(b.images)) {
          b.images.forEach((u, j) => {
            const e = validateImageRef(typeof u === "string" ? u : undefined);
            if (e) errors[`${pathPrefix}_${i}_img_${j}`] = e;
          });
        }
        if (Array.isArray(b.buttons)) {
          b.buttons.forEach((btn, j) => {
            const rec = btn as Record<string, unknown>;
            const u = String(rec?.url || "").trim();
            if (u && !isSafeHttpsUrlSyntax(u)) {
              errors[`${pathPrefix}_${i}_btn_${j}`] =
                `CV2 button URL must use a public https:// address.`;
            }
          });
        }
        if (Array.isArray(b.children)) {
          walkCv2(
            b.children as Array<Record<string, unknown>>,
            `${pathPrefix}_${i}_c`,
          );
        }
      }
    };
    walkCv2(draft.cv2Blocks as Array<Record<string, unknown>>, "cv2");
    if (componentCount > 40) {
      errors.cv2Blocks = `Discord Components V2 supports up to 40 components (${componentCount}/40).`;
    }
  }

  return errors;
}

const CHANGELOGS: ChangelogItem[] = [
  {
    version: "v3.4.0",
    date: "December 20, 2026",
    title: "Automod v3 & Granular Bypass Engine",
    changes: [
      "Added per-rule exclusions and regex whitelist tables for every Automod filter.",
      "Added global fallback log channel and auto-delete timers for warning messages.",
      "Introduced real-time webhook bridge endpoint for external Discord bot synchronization.",
    ],
  },
  {
    version: "v3.3.2",
    date: "December 04, 2026",
    title: "Message Builder & Rich Logging",
    changes: [
      "Launched live Discord Embed preview inside Message Builder and Welcomer.",
      "Expanded Logging module with independent channel overrides per event type.",
      "Improved dashboard responsiveness and added unsaved-changes confirmation bar.",
    ],
  },
  {
    version: "v3.2.0",
    date: "November 18, 2026",
    title: "High-Fidelity Music Request Channel",
    changes: [
      "Added dedicated Music Request channel system with DJ role enforcement.",
      "Introduced 24/7 lounge mode, vote-skip threshold sliders, and bass boost defaults.",
    ],
  },
];

function createDefaultAutomodRule(key: string): AutomodRuleConfig {
  const meta = AUTOMOD_RULES_CATALOG.find((r) => r.key === key);
  const rule: AutomodRuleConfig = {
    enabled: meta?.defaultEnabled ?? false,
    action: meta?.defaultAction ?? "warn",
    muteDuration: "10m",
    warningMessage: "",
    strikePoints: 1,
    logChannel: "",
    dmUser: true,
    sendLog: true,
    ignoredChannels: [],
    ignoredRoles: [],
    bypasses: [],
  };
  if (meta?.thresholdDefault !== undefined) {
    rule.threshold = meta.thresholdDefault;
  }
  if (meta?.windowSecDefault !== undefined) {
    rule.windowSec = meta.windowSecDefault;
  }
  if (meta?.specialField === "allowedDomains") {
    rule.allowedDomains = [];
    rule.allowedDomainPresets = ["tenor", "giphy"];
  } else if (meta?.specialField === "words") {
    rule.words = [];
    rule.wordlists = [];
  } else if (meta?.specialField === "dangerousExtensions") {
    rule.blockedExtensions = [...DEFAULT_BLOCKED_EXTENSIONS];
    rule.allowedExtensions = [];
  } else if (meta?.specialField === "protectedDomains") {
    rule.protectedDomains = [
      "discord.com",
      "discord.gg",
      "discordapp.com",
      "steamcommunity.com",
      "steampowered.com",
      "roblox.com",
    ];
  }
  return rule;
}

function createDefaultAutomodConfig(): AutomodConfig {
  const rules: Record<string, AutomodRuleConfig> = {};
  for (const meta of AUTOMOD_RULES_CATALOG) {
    rules[meta.key] = createDefaultAutomodRule(meta.key);
  }
  return {
    global: {
      enabled: true,
      ignoreAdmins: true,
      debug: false,
      logChannel: "",
      deleteWarnAfter: 0,
      ignoredChannels: [],
      ignoredRoles: [],
    },
    rules,
    warnHeat: {
      enabled: false,
      threshold: 3,
      action: "timeout",
      muteDuration: "1h",
      logChannel: "",
      dmUser: true,
      sendLog: true,
    },
    raid: {
      lockdownMinutes: 10,
    },
    allowedInviteCodes: [],
    antiPing: {
      targets: [],
      bypasses: [],
    },
    strikes: {
      enabled: false,
      decayHours: 24,
      ladder: [
        { id: "st-3", points: 3, action: "timeout", duration: "10m" },
        { id: "st-5", points: 5, action: "timeout", duration: "1h" },
        { id: "st-8", points: 8, action: "kick", duration: "" },
      ],
    },
  };
}

function createDefaultCommands(): CommandItem[] {
  return COMMAND_CATALOG.map((entry) => ({
    id: entry.id,
    name: entry.name,
    aliases: entry.aliases,
    category: entry.category,
    description: entry.description,
    enabled: true,
    cooldown: 3,
    allowedRole: "",
    minLevel: 0,
  }));
}

function createDefaultLoggingActions(): LogActionItem[] {
  return DEFAULT_LOGGING_ACTIONS.map((a) => ({ ...a }));
}

function createDefaultConfig(guild: GuildSummary): GuildConfig {
  return {
    prefix: "~",
    language: "en-US",
    timezone: "UTC",
    embedColor: "#ff4d52",
    botNickname: "Zenith",
    musicRequest: {
      enabled: false,
      channelId: "",
      cleanAllMessages: false,
      djRoleId: "",
      defaultVolume: 80,
    },
    cardThemes: {
      general: "default",
      music: "inherit",
      queue: "inherit",
      search: "inherit",
      help: "inherit",
    },
    customBot: {
      name: "Zenith",
      avatarUrl: "/assets/aistudio/zenith_logo_512.png",
      bannerUrl: "",
      accentColor: "#ff4d52",
      status: "online",
      activityType: "Listening",
      activityText: "~help | High-Fidelity Music",
      bio: "Next-generation Discord music, automod, and server administration assistant.",
      webhookUrl: process.env.BOT_WEBHOOK_URL || "",
    },
    automod: createDefaultAutomodConfig(),
    logging: {
      enabled: true,
      globalChannelId: "",
      actions: createDefaultLoggingActions(),
    },
    commands: createDefaultCommands(),
    commandIgnoredChannels: [],
    globalLevelBypasses: [],
    commandEntityBypasses: [],
    commandBypassCommands: [],
    leveling: {
      enabled: true,
      xpPerMessage: 20,
      cooldownSeconds: 60,
      announceChannelId: "",
      messageType: "simple",
      savedTemplateId: "",
      levelUpMessage: "Congratulations {user}! You reached **Level {level}**!",
      noXpRoles: [],
      noXpChannels: [],
      rewards: [],
      voiceRewards: [],
    },
    music: {
      twentyFourSeven: true,
      defaultVolume: 80,
      maxQueueSize: 250,
      voteSkipPercent: 50,
      djRoleId: "role-dj",
      bassBoostDefault: false,
      autoPlay: true,
    },
    autoresponders: [],
    suggestions: {
      enabled: true,
      channelId: "",
      channelIds: [],
      blacklistedRoleIds: [],
      allowImages: true,
      allowLinks: true,
      adminRoleIds: [],
      adminUserIds: "",
      autoThread: true,
      anonymous: false,
      upvoteEmoji: "👍",
      downvoteEmoji: "👎",
      items: [],
    },
    translator: {
      enabled: true,
      flagReactions: true,
      defaultLanguage: "English",
      mappings: [],
    },
    autoRole: {
      enabled: true,
      humanRoleIds: [],
      botRoleIds: [],
      vcRoles: [],
      stickyRoles: false,
      reassignBlacklistRoleIds: [],
      verificationRoleId: "",
    },
    mediaChannels: {
      channelIds: [],
      enforcedChannels: [],
      bypassRules: [],
      deleteTextOnly: true,
      autoThread: false,
      autoReact: false,
    },
    welcomer: {
      welcomeEnabled: false,
      welcomeChannelId: "",
      welcomeChannelIds: [],
      welcomeMessageType: "simple",
      welcomeTemplateId: "",
      welcomeTitle: "Welcome to {server}!",
      welcomeMessage:
        "Welcome {user} to **{server}**! You are our {ordinal} member! 🎉",
      welcomeColor: "#ff4d52",
      welcomeDelaySec: 0,
      welcomeDeleteAfterSec: 0,
      welcomeDmEnabled: false,
      welcomeDmType: "simple",
      welcomeDmTemplateId: "",
      welcomeDmDelaySec: 0,
      welcomeDmDeleteAfterSec: 0,
      welcomeDmText: "Welcome to {server}, {username}! 🎉",
      leaveEnabled: false,
      leaveChannelId: "",
      leaveChannelIds: [],
      leaveMessageType: "simple",
      leaveTemplateId: "",
      leaveMessage:
        "{username} has left {server}. We now have {membercount} members. 😢",
      leaveDelaySec: 0,
      leaveDeleteAfterSec: 0,
      leaveDmEnabled: false,
      leaveDmType: "simple",
      leaveDmTemplateId: "",
      leaveDmDelaySec: 0,
      leaveDmDeleteAfterSec: 0,
      leaveDmText: "Sorry to see you go from {server}! 😢",
      boostEnabled: false,
      boostChannelIds: [],
      boostMessageType: "simple",
      boostTemplateId: "",
      boostDelaySec: 0,
      boostDeleteAfterSec: 0,
      boostText: "Thank you for boosting **{server}**, {user}! 🚀",
    },
    statsTracker: {
      enabled: false,
      refreshMinutes: 10,
      lookbackMode: "days",
      lookbackDays: 14,
      intervalPrecision: "days",
      displayTimeUnit: "hours",
      timezone: "UTC",
      logUsers: true,
      logBots: false,
      voiceStates: {
        normal: true,
        selfMute: true,
        serverMute: true,
        afk: true,
        selfDeaf: true,
        serverDeaf: true,
      },
      textChannelsFilter: [],
      textChannelsBlacklist: false,
      voiceChannelsFilter: [],
      voiceChannelsBlacklist: false,
      membersFilter: "",
      membersBlacklist: false,
      rolesFilter: [],
      rolesBlacklist: false,
      messageTrackingMode: "normal",
      inviteRequiredAccountAge: 4320,
      inviteRequiredJoinAge: 0,
      inviteFakeMatchType: "any",
      inviteBlacklistedReasons: [],
      inviteDeductLeft: false,
      customInviteLabels: [],
      activityTrackingEnabled: false,
      activitiesFilter: [],
      activitiesBlacklist: false,
      counters: [
        {
          id: "st-1",
          label: "Members",
          template: "Members: {count}",
          channelId: "",
          enabled: true,
        },
        {
          id: "st-2",
          label: "Online",
          template: "Online: {online}",
          channelId: "",
          enabled: true,
        },
        {
          id: "st-3",
          label: "Boosts",
          template: "Boosts: {boosts}",
          channelId: "",
          enabled: false,
        },
      ],
    },
    events: [],
    tickets: {
      enabled: false,
      panelChannelId:
        guild.channels.find((c) => c.name.includes("ticket"))?.id || "",
      transcriptChannelId:
        guild.channels.find((c) => c.name.includes("transcript"))?.id || "",
      supportRoleId:
        guild.roles.find((r) => r.name.toLowerCase().includes("support"))?.id ||
        "",
      panelTitle: "Need Support? Open a Ticket",
      panelDescription:
        "Select a category below to create a private support channel with the staff team.",
      maxOpenPerUser: 2,
      types: [
        {
          id: "tt-1",
          name: "General Support",
          description: "Questions about the server or bot commands.",
          emoji: "💬",
          categoryId: "cat-support",
        },
        {
          id: "tt-2",
          name: "Report a Member",
          description: "Submit evidence regarding rule violations.",
          emoji: "🛡️",
          categoryId: "cat-support",
        },
      ],
      panels: [],
      global: {
        openedLogChannel: "",
        closedLogChannel: "",
        claimLogChannel: "",
        renameLogChannel: "",
        addMemberLogChannel: "",
        removeMemberLogChannel: "",
        escalateLogChannel: "",
        deescalateLogChannel: "",
        shiftCategoryLogChannel: "",
        deleteLogChannel: "",
        enableCategoryShift: false,
        supportRoleIds: [],
        mainCategoryIds: [],
        maxActiveTickets: 500,
        maxActivePerUser: 1,
        claimingMode: "Enabled - Read-Only for Others",
        pingAuthorOnClaim: false,
        claimAddRoleIds: [],
        continuousNumbering: true,
        globalNumbering: false,
        closeRequiresReason: true,
        hideClosingUser: false,
        dmCloseMessage: true,
        roleSpecificTranscriptViewing: true,
        defaultCloseReason: "",
        autocloseLeave: true,
        autoCloseInactivity: false,
        autoCloseInactivityDays: 7,
        inactivityCountingMode: "Creator Inactive (Staff messages ignored)",
        closeRequestTimer: "",
        ticketRatingEnabled: false,
        ticketRatingMode: "Rating + Optional Comment",
        ticketRatingLogChannel: "",
        blockedRoleIds: [],
        customVariables: [],
        conditionBlocks: [],
        ai: {
          enabled: false,
          defaultProvider: "Google Gemini",
          defaultModelPreset: "Fast & Balanced",
          defaultModelId: "gemini-2.5-flash",
          assistantName: "Zenith Support Assistant",
          temperature: 0.4,
          maxOutputTokens: 1024,
          maxRequestsPerMin: 15,
          maxRequestsPerHour: 150,
          maxRequestsPerDay: 1000,
          ticketCooldownSec: 5,
          dailyTokenBudget: 0,
          dailyCostLimitUsd: 0,
          credentials: {
            openai: "",
            gemini: "",
            openrouter: "",
          },
        },
      },
    },
    tempVoice: {
      enabled: false,
      hubChannelId: guild.channels.find((c) => c.type === "voice")?.id || "",
      categoryId:
        guild.channels.find(
          (c) =>
            c.type === "category" && c.name.toLowerCase().includes("voice"),
        )?.id || "",
      defaultLimit: 0,
      bitrate: 64,
      namingTemplate: "{user}'s Channel",
      allowRename: true,
      allowLock: true,
      allowKick: true,
      generators: [],
    },
    notifications: [],
    roleSync: [],
    roleSyncState: {
      senders: [],
      receivers: [],
      activity: [],
    },
    messageBuilder: {
      channelId:
        guild.channels.find((c) => c.name.includes("announce"))?.id ||
        guild.channels[0]?.id ||
        "",
      content: "",
      authorName: "Zenith Announcements",
      title: "Server Update & Music Upgrade",
      description:
        "We have upgraded **Zenith** with new Automod rules, faster playback queues, and full dashboard controls.",
      color: "#ff4d52",
      footerText: "Powered by Zenith",
      includeTimestamp: true,
      thumbnailUrl: "",
      imageUrl: "",
      fields: [
        {
          id: "f-1",
          name: "Music System",
          value: "High-fidelity playback & 24/7 mode active.",
          inline: true,
        },
        {
          id: "f-2",
          name: "Automod",
          value: "Use `.help automod` to view active protections.",
          inline: true,
        },
      ],
    },
    savedTemplates: [],
  };
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
    }
  } catch (err) {
    console.error(`Failed reading ${filePath}:`, err);
  }
  return fallback;
}

function writeJson(filePath: string, data: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  if (path.resolve(filePath) === path.resolve(MODLOGS_FILE)) {
    modlogCountCache = null;
  }
}

const VALID_AUTOMOD_ACTIONS = new Set([
  "warn",
  "delete",
  "timeout",
  "kick",
  "ban",
  "alert",
  "lockdown",
]);

function normalizeAutomodRule(
  key: string,
  rawRule: Record<string, unknown> | undefined,
): AutomodRuleConfig {
  const def = createDefaultAutomodRule(key);
  if (!rawRule || typeof rawRule !== "object") return def;

  const rawAction = typeof rawRule.action === "string" ? rawRule.action : "";
  let action = def.action;
  if (VALID_AUTOMOD_ACTIONS.has(rawAction)) {
    action = rawAction as AutomodRuleConfig["action"];
  } else if (rawAction.toLowerCase().includes("delete")) action = "delete";
  else if (
    rawAction.toLowerCase().includes("timeout") ||
    rawAction.toLowerCase().includes("mute")
  )
    action = "timeout";
  else if (rawAction.toLowerCase().includes("kick")) action = "kick";
  else if (rawAction.toLowerCase().includes("ban")) action = "ban";
  else if (rawAction.toLowerCase().includes("warn")) action = "warn";

  const rawBypasses = Array.isArray(rawRule.bypasses) ? rawRule.bypasses : [];
  const bypasses = rawBypasses
    .filter((b): b is Record<string, unknown> =>
      Boolean(b && typeof b === "object"),
    )
    .map((b, idx) => {
      const t = String(b.type || "role").toLowerCase();
      const mappedType =
        t === "user" || t === "role" || t === "channel" || t === "content"
          ? t
          : t === "regex"
            ? "content"
            : "role";
      const wl = Array.isArray(b.whitelist)
        ? b.whitelist.map(String).filter(Boolean)
        : typeof b.whitelist === "string" && b.whitelist.trim()
          ? b.whitelist
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      return {
        id: String(b.id || `bp-${key}-${idx}`),
        type: mappedType as AutomodRuleConfig["bypasses"][number]["type"],
        target: String(b.target || ""),
        whitelist: wl,
      };
    });

  return {
    ...def,
    enabled:
      typeof rawRule.enabled === "boolean" ? rawRule.enabled : def.enabled,
    action,
    threshold:
      typeof rawRule.threshold === "number" ? rawRule.threshold : def.threshold,
    windowSec:
      typeof rawRule.windowSec === "number" ? rawRule.windowSec : def.windowSec,
    muteDuration:
      typeof rawRule.muteDuration === "string"
        ? rawRule.muteDuration
        : def.muteDuration,
    warningMessage:
      typeof rawRule.warningMessage === "string"
        ? rawRule.warningMessage
        : def.warningMessage,
    strikePoints:
      typeof rawRule.strikePoints === "number"
        ? rawRule.strikePoints
        : def.strikePoints,
    logChannel:
      typeof rawRule.logChannel === "string"
        ? rawRule.logChannel
        : typeof rawRule.customLogChannel === "string"
          ? rawRule.customLogChannel
          : def.logChannel,
    dmUser: typeof rawRule.dmUser === "boolean" ? rawRule.dmUser : def.dmUser,
    sendLog:
      typeof rawRule.sendLog === "boolean" ? rawRule.sendLog : def.sendLog,
    ignoredChannels: Array.isArray(rawRule.ignoredChannels)
      ? rawRule.ignoredChannels.map(String)
      : def.ignoredChannels,
    ignoredRoles: Array.isArray(rawRule.ignoredRoles)
      ? rawRule.ignoredRoles.map(String)
      : def.ignoredRoles,
    bypasses,
    ...(def.allowedDomains !== undefined
      ? {
          allowedDomains: Array.isArray(rawRule.allowedDomains)
            ? rawRule.allowedDomains.map(String)
            : def.allowedDomains,
          allowedDomainPresets: Array.isArray(rawRule.allowedDomainPresets)
            ? rawRule.allowedDomainPresets.map(String)
            : def.allowedDomainPresets,
        }
      : {}),
    ...(def.words !== undefined
      ? {
          words: Array.isArray(rawRule.words)
            ? rawRule.words.map(String)
            : def.words,
          wordlists: Array.isArray(rawRule.wordlists)
            ? rawRule.wordlists.map(String)
            : (def.wordlists ?? []),
        }
      : {}),
    ...(def.blockedExtensions !== undefined
      ? {
          blockedExtensions: Array.isArray(rawRule.blockedExtensions)
            ? rawRule.blockedExtensions.map(String)
            : def.blockedExtensions,
          allowedExtensions: Array.isArray(rawRule.allowedExtensions)
            ? rawRule.allowedExtensions.map(String)
            : def.allowedExtensions,
        }
      : {}),
    ...(def.protectedDomains !== undefined
      ? {
          protectedDomains: Array.isArray(rawRule.protectedDomains)
            ? rawRule.protectedDomains.map(String)
            : def.protectedDomains,
        }
      : {}),
  };
}

function normalizeGuildConfig(
  guild: GuildSummary,
  raw: Partial<GuildConfig> & Record<string, unknown>,
): { config: GuildConfig; migrated: boolean } {
  const def = createDefaultConfig(guild);
  let migrated = false;
  const rawPrefix = typeof raw.prefix === "string" ? raw.prefix : def.prefix;
  const normalizedPrefix =
    rawPrefix === "."
      ? "~"
      : rawPrefix.length > 0 &&
          rawPrefix.length <= 5 &&
          rawPrefix === rawPrefix.trim() &&
          !/\s/.test(rawPrefix)
        ? rawPrefix
        : def.prefix;
  if (normalizedPrefix !== raw.prefix) migrated = true;
  const savedActivityText = raw.customBot?.activityText;
  const normalizedActivityText =
    savedActivityText === ".help | High-Fidelity Music"
      ? "~help | High-Fidelity Music"
      : typeof savedActivityText === "string"
        ? savedActivityText
        : def.customBot.activityText;
  if (
    savedActivityText !== undefined &&
    normalizedActivityText !== savedActivityText
  ) {
    migrated = true;
  }

  const rawAutomod = (
    raw.automod && typeof raw.automod === "object" ? raw.automod : {}
  ) as Record<string, unknown>;
  const isLegacyAutomod =
    !rawAutomod.global || typeof rawAutomod.global !== "object";
  if (isLegacyAutomod) migrated = true;

  const rawRules = (
    rawAutomod.rules && typeof rawAutomod.rules === "object"
      ? rawAutomod.rules
      : {}
  ) as Record<string, Record<string, unknown>>;
  const normalizedRules: Record<string, AutomodRuleConfig> = {};
  for (const meta of AUTOMOD_RULES_CATALOG) {
    if (!rawRules[meta.key]) migrated = true;
    normalizedRules[meta.key] = normalizeAutomodRule(
      meta.key,
      rawRules[meta.key],
    );
  }

  const rawGlobal = (
    rawAutomod.global && typeof rawAutomod.global === "object"
      ? rawAutomod.global
      : {}
  ) as Record<string, unknown>;
  const automod: AutomodConfig = {
    global: {
      enabled:
        typeof rawGlobal.enabled === "boolean"
          ? rawGlobal.enabled
          : def.automod.global.enabled,
      ignoreAdmins:
        typeof rawGlobal.ignoreAdmins === "boolean"
          ? rawGlobal.ignoreAdmins
          : def.automod.global.ignoreAdmins,
      debug:
        typeof rawGlobal.debug === "boolean"
          ? rawGlobal.debug
          : def.automod.global.debug,
      logChannel:
        typeof rawGlobal.logChannel === "string"
          ? rawGlobal.logChannel
          : typeof rawAutomod.globalLogChannel === "string"
            ? rawAutomod.globalLogChannel
            : "",
      deleteWarnAfter:
        typeof rawGlobal.deleteWarnAfter === "number"
          ? rawGlobal.deleteWarnAfter
          : 0,
      ignoredChannels: Array.isArray(rawGlobal.ignoredChannels)
        ? rawGlobal.ignoredChannels.map(String)
        : Array.isArray(rawAutomod.ignoredChannels)
          ? rawAutomod.ignoredChannels.map(String)
          : [],
      ignoredRoles: Array.isArray(rawGlobal.ignoredRoles)
        ? rawGlobal.ignoredRoles.map(String)
        : Array.isArray(rawAutomod.ignoredRoles)
          ? rawAutomod.ignoredRoles.map(String)
          : [],
    },
    rules: normalizedRules,
    warnHeat:
      rawAutomod.warnHeat && typeof rawAutomod.warnHeat === "object"
        ? {
            ...def.automod.warnHeat,
            ...(rawAutomod.warnHeat as Partial<AutomodConfig["warnHeat"]>),
          }
        : def.automod.warnHeat,
    raid:
      rawAutomod.raid && typeof rawAutomod.raid === "object"
        ? {
            ...def.automod.raid,
            ...(rawAutomod.raid as Partial<AutomodConfig["raid"]>),
          }
        : def.automod.raid,
    allowedInviteCodes: Array.isArray(rawAutomod.allowedInviteCodes)
      ? rawAutomod.allowedInviteCodes.map(String)
      : def.automod.allowedInviteCodes,
    antiPing:
      rawAutomod.antiPing && typeof rawAutomod.antiPing === "object"
        ? {
            targets: Array.isArray(
              (rawAutomod.antiPing as Record<string, unknown>).targets,
            )
              ? ((rawAutomod.antiPing as Record<string, unknown>)
                  .targets as AutomodConfig["antiPing"]["targets"])
              : [],
            bypasses: Array.isArray(
              (rawAutomod.antiPing as Record<string, unknown>).bypasses,
            )
              ? ((rawAutomod.antiPing as Record<string, unknown>)
                  .bypasses as AutomodConfig["antiPing"]["bypasses"])
              : [],
          }
        : def.automod.antiPing,
    strikes:
      rawAutomod.strikes && typeof rawAutomod.strikes === "object"
        ? {
            ...def.automod.strikes,
            ...(rawAutomod.strikes as Partial<AutomodConfig["strikes"]>),
            ladder: Array.isArray(
              (rawAutomod.strikes as Record<string, unknown>).ladder,
            )
              ? ((rawAutomod.strikes as Record<string, unknown>)
                  .ladder as AutomodConfig["strikes"]["ladder"])
              : def.automod.strikes.ladder,
          }
        : def.automod.strikes,
  };

  // Logging: ensure exact 19 actions in exact order
  const rawActions = Array.isArray(raw.logging?.actions)
    ? raw.logging!.actions
    : [];
  const hasExact19 =
    rawActions.length === DEFAULT_LOGGING_ACTIONS.length &&
    DEFAULT_LOGGING_ACTIONS.every((d) => rawActions.some((a) => a.id === d.id));
  if (!hasExact19) migrated = true;
  const actions: LogActionItem[] = DEFAULT_LOGGING_ACTIONS.map((d) => {
    const existing = hasExact19
      ? rawActions.find((a) => a.id === d.id)
      : undefined;
    return existing
      ? {
          ...d,
          channelId: existing.channelId || "",
          enabled: Boolean(existing.enabled),
        }
      : { ...d };
  });

  // Commands: ensure all 266 commands exist, preserving user overrides
  const rawCmds = Array.isArray(raw.commands) ? raw.commands : [];
  if (rawCmds.length !== COMMAND_CATALOG.length) migrated = true;
  const cmdMap = new Map<string, Partial<CommandItem>>();
  for (const rc of rawCmds) {
    if (rc && typeof rc === "object") {
      if (rc.id) cmdMap.set(rc.id, rc);
      if (rc.name) cmdMap.set(`name:${rc.name.toLowerCase()}`, rc);
    }
  }
  const commands: CommandItem[] = COMMAND_CATALOG.map((entry) => {
    const prev =
      cmdMap.get(entry.id) || cmdMap.get(`name:${entry.name.toLowerCase()}`);
    return {
      id: entry.id,
      name: entry.name,
      aliases: entry.aliases,
      category: entry.category,
      description: entry.description,
      enabled: typeof prev?.enabled === "boolean" ? prev.enabled : true,
      cooldown: typeof prev?.cooldown === "number" ? prev.cooldown : 3,
      allowedRole:
        typeof prev?.allowedRole === "string" ? prev.allowedRole : "",
      minLevel: typeof prev?.minLevel === "number" ? prev.minLevel : 0,
    };
  });

  if (!raw.cardThemes) migrated = true;
  if (
    raw.musicRequest &&
    typeof raw.musicRequest.cleanAllMessages !== "boolean"
  )
    migrated = true;
  if (!raw.leveling || !Array.isArray(raw.leveling.voiceRewards))
    migrated = true;
  if (!Array.isArray(raw.savedTemplates)) migrated = true;
  if (!Array.isArray(raw.commandIgnoredChannels)) migrated = true;

  if (!Array.isArray(raw.globalLevelBypasses)) migrated = true;
  if (!Array.isArray(raw.commandEntityBypasses)) migrated = true;
  if (!Array.isArray(raw.commandBypassCommands)) migrated = true;

  const rawAutoresponders = Array.isArray(raw.autoresponders)
    ? raw.autoresponders
    : [];
  const autoresponders: AutoresponderRule[] = rawAutoresponders.map((ar) => {
    const r = (
      ar && typeof ar === "object" ? ar : {}
    ) as Partial<AutoresponderRule>;
    return {
      id: String(r.id || `ar-${Date.now()}`),
      trigger: String(r.trigger || ""),
      replyType:
        r.replyType === "embed" ||
        r.replyType === "both" ||
        r.replyType === "simple"
          ? r.replyType
          : r.isEmbed
            ? "embed"
            : "simple",
      matchType:
        r.matchType === "contains" ||
        r.matchType === "startsWith" ||
        r.matchType === "endsWith" ||
        r.matchType === "exact"
          ? r.matchType
          : "exact",
      triggerPosition:
        r.triggerPosition === "start" ||
        r.triggerPosition === "end" ||
        r.triggerPosition === "anywhere"
          ? r.triggerPosition
          : "anywhere",
      response: String(r.response || ""),
      savedTemplateId:
        typeof r.savedTemplateId === "string" ? r.savedTemplateId : "",
      responseDelaySec:
        typeof r.responseDelaySec === "number" ? r.responseDelaySec : 0,
      caseSensitive: Boolean(r.caseSensitive),
      directReplyPing:
        typeof r.directReplyPing === "boolean"
          ? r.directReplyPing
          : Boolean(r.reply ?? true),
      replyToRepliedMessage: Boolean(r.replyToRepliedMessage),
      filterMode:
        r.filterMode === "whitelist" ||
        r.filterMode === "blacklist" ||
        r.filterMode === "disabled"
          ? r.filterMode
          : "disabled",
      filterChannels: Array.isArray(r.filterChannels)
        ? r.filterChannels.map(String)
        : [],
      filterRoles: Array.isArray(r.filterRoles)
        ? r.filterRoles.map(String)
        : [],
      autoDeleteEnabled: Boolean(r.autoDeleteEnabled),
      autoDeleteSeconds:
        typeof r.autoDeleteSeconds === "number" ? r.autoDeleteSeconds : 5,
      autoDeleteWhat:
        r.autoDeleteWhat === "trigger" ||
        r.autoDeleteWhat === "both" ||
        r.autoDeleteWhat === "bot"
          ? r.autoDeleteWhat
          : "bot",
      cooldownEnabled: Boolean(r.cooldownEnabled),
      cooldownSeconds:
        typeof r.cooldownSeconds === "number" ? r.cooldownSeconds : 5,
      cooldownMode:
        r.cooldownMode === "channel" ||
        r.cooldownMode === "global" ||
        r.cooldownMode === "user"
          ? r.cooldownMode
          : "user",
      cooldownBypassRoles: Array.isArray(r.cooldownBypassRoles)
        ? r.cooldownBypassRoles.map(String)
        : [],
      cooldownBypassChannels: Array.isArray(r.cooldownBypassChannels)
        ? r.cooldownBypassChannels.map(String)
        : [],
      cooldownBypassUsers: Array.isArray(r.cooldownBypassUsers)
        ? r.cooldownBypassUsers.map(String)
        : [],
      isEmbed:
        typeof r.isEmbed === "boolean"
          ? r.isEmbed
          : r.replyType === "embed" || r.replyType === "both",
      reply: typeof r.reply === "boolean" ? r.reply : true,
      enabled: typeof r.enabled === "boolean" ? r.enabled : true,
    };
  });

  const config: GuildConfig = {
    ...def,
    ...raw,
    prefix: normalizedPrefix,
    musicRequest: {
      ...def.musicRequest,
      ...(raw.musicRequest || {}),
      cleanAllMessages: Boolean(raw.musicRequest?.cleanAllMessages),
    },
    cardThemes: {
      ...def.cardThemes,
      ...(raw.cardThemes || {}),
    },
    customBot: {
      ...def.customBot,
      ...(raw.customBot || {}),
      activityText: normalizedActivityText,
    },
    automod,
    logging: {
      enabled:
        typeof raw.logging?.enabled === "boolean"
          ? raw.logging.enabled
          : def.logging.enabled,
      globalChannelId:
        typeof raw.logging?.globalChannelId === "string"
          ? raw.logging.globalChannelId
          : "",
      actions,
    },
    commands,
    commandIgnoredChannels: Array.isArray(raw.commandIgnoredChannels)
      ? raw.commandIgnoredChannels
      : [],
    globalLevelBypasses: Array.isArray(raw.globalLevelBypasses)
      ? raw.globalLevelBypasses
      : [],
    commandEntityBypasses: Array.isArray(raw.commandEntityBypasses)
      ? raw.commandEntityBypasses
      : [],
    commandBypassCommands: Array.isArray(raw.commandBypassCommands)
      ? raw.commandBypassCommands.map(String)
      : [],
    autoresponders,
    leveling: {
      ...def.leveling,
      ...(raw.leveling || {}),
      messageType:
        raw.leveling?.messageType === "template" ||
        raw.leveling?.messageType === "both" ||
        raw.leveling?.messageType === "simple"
          ? raw.leveling.messageType
          : "simple",
      savedTemplateId:
        typeof raw.leveling?.savedTemplateId === "string"
          ? raw.leveling.savedTemplateId
          : "",
      noXpRoles: Array.isArray(raw.leveling?.noXpRoles)
        ? raw.leveling.noXpRoles.map(String)
        : [],
      noXpChannels: Array.isArray(raw.leveling?.noXpChannels)
        ? raw.leveling.noXpChannels.map(String)
        : [],
      rewards: Array.isArray(raw.leveling?.rewards) ? raw.leveling.rewards : [],
      voiceRewards: Array.isArray(raw.leveling?.voiceRewards)
        ? raw.leveling.voiceRewards
        : [],
    },
    suggestions: {
      ...def.suggestions,
      ...(raw.suggestions || {}),
      channelIds: Array.isArray(raw.suggestions?.channelIds)
        ? raw.suggestions.channelIds.map(String)
        : raw.suggestions?.channelId
          ? [String(raw.suggestions.channelId)]
          : [],
      blacklistedRoleIds: Array.isArray(raw.suggestions?.blacklistedRoleIds)
        ? raw.suggestions.blacklistedRoleIds.map(String)
        : [],
      allowImages:
        typeof raw.suggestions?.allowImages === "boolean"
          ? raw.suggestions.allowImages
          : true,
      allowLinks:
        typeof raw.suggestions?.allowLinks === "boolean"
          ? raw.suggestions.allowLinks
          : true,
      adminRoleIds: Array.isArray(raw.suggestions?.adminRoleIds)
        ? raw.suggestions.adminRoleIds.map(String)
        : [],
      adminUserIds:
        typeof raw.suggestions?.adminUserIds === "string"
          ? raw.suggestions.adminUserIds
          : "",
      items: Array.isArray(raw.suggestions?.items) ? raw.suggestions.items : [],
    },
    translator: {
      ...def.translator,
      ...(raw.translator || {}),
      mappings: Array.isArray(raw.translator?.mappings)
        ? raw.translator.mappings
        : [],
    },
    autoRole: {
      ...def.autoRole,
      ...(raw.autoRole || {}),
      humanRoleIds: Array.isArray(raw.autoRole?.humanRoleIds)
        ? raw.autoRole.humanRoleIds.map(String)
        : [],
      botRoleIds: Array.isArray(raw.autoRole?.botRoleIds)
        ? raw.autoRole.botRoleIds.map(String)
        : [],
      vcRoles: Array.isArray(raw.autoRole?.vcRoles) ? raw.autoRole.vcRoles : [],
      stickyRoles:
        typeof raw.autoRole?.stickyRoles === "boolean"
          ? raw.autoRole.stickyRoles
          : false,
      reassignBlacklistRoleIds: Array.isArray(
        raw.autoRole?.reassignBlacklistRoleIds,
      )
        ? raw.autoRole.reassignBlacklistRoleIds.map(String)
        : [],
    },
    mediaChannels: {
      ...def.mediaChannels,
      ...(raw.mediaChannels || {}),
      channelIds: Array.isArray(raw.mediaChannels?.channelIds)
        ? raw.mediaChannels.channelIds.map(String)
        : [],
      enforcedChannels: Array.isArray(raw.mediaChannels?.enforcedChannels)
        ? raw.mediaChannels.enforcedChannels
        : [],
      bypassRules: Array.isArray(raw.mediaChannels?.bypassRules)
        ? raw.mediaChannels.bypassRules
        : [],
    },
    welcomer: {
      ...def.welcomer,
      ...(raw.welcomer || {}),
      welcomeChannelIds: Array.isArray(raw.welcomer?.welcomeChannelIds)
        ? raw.welcomer.welcomeChannelIds.map(String)
        : raw.welcomer?.welcomeChannelId
          ? [String(raw.welcomer.welcomeChannelId)]
          : [],
      leaveChannelIds: Array.isArray(raw.welcomer?.leaveChannelIds)
        ? raw.welcomer.leaveChannelIds.map(String)
        : raw.welcomer?.leaveChannelId
          ? [String(raw.welcomer.leaveChannelId)]
          : [],
      boostChannelIds: Array.isArray(raw.welcomer?.boostChannelIds)
        ? raw.welcomer.boostChannelIds.map(String)
        : [],
    },
    statsTracker: {
      ...def.statsTracker,
      ...(raw.statsTracker || {}),
      voiceStates: {
        ...def.statsTracker.voiceStates,
        ...(raw.statsTracker?.voiceStates || {}),
      },
      textChannelsFilter: Array.isArray(raw.statsTracker?.textChannelsFilter)
        ? raw.statsTracker.textChannelsFilter.map(String)
        : [],
      voiceChannelsFilter: Array.isArray(raw.statsTracker?.voiceChannelsFilter)
        ? raw.statsTracker.voiceChannelsFilter.map(String)
        : [],
      rolesFilter: Array.isArray(raw.statsTracker?.rolesFilter)
        ? raw.statsTracker.rolesFilter.map(String)
        : [],
      inviteBlacklistedReasons: Array.isArray(
        raw.statsTracker?.inviteBlacklistedReasons,
      )
        ? raw.statsTracker.inviteBlacklistedReasons.map(String)
        : [],
      customInviteLabels: Array.isArray(raw.statsTracker?.customInviteLabels)
        ? raw.statsTracker.customInviteLabels
        : [],
      activitiesFilter: Array.isArray(raw.statsTracker?.activitiesFilter)
        ? raw.statsTracker.activitiesFilter.map(String)
        : [],
      counters: Array.isArray(raw.statsTracker?.counters)
        ? raw.statsTracker.counters
        : def.statsTracker.counters,
    },
    events: Array.isArray(raw.events) ? raw.events : [],
    tickets: {
      ...def.tickets,
      ...(raw.tickets || {}),
      types: Array.isArray(raw.tickets?.types)
        ? raw.tickets.types
        : def.tickets.types,
      panels: Array.isArray(raw.tickets?.panels) ? raw.tickets.panels : [],
      global: {
        ...def.tickets.global,
        ...(raw.tickets?.global || {}),
        supportRoleIds: Array.isArray(raw.tickets?.global?.supportRoleIds)
          ? raw.tickets.global.supportRoleIds.map(String)
          : [],
        mainCategoryIds: Array.isArray(raw.tickets?.global?.mainCategoryIds)
          ? raw.tickets.global.mainCategoryIds.map(String)
          : [],
        claimAddRoleIds: Array.isArray(raw.tickets?.global?.claimAddRoleIds)
          ? raw.tickets.global.claimAddRoleIds.map(String)
          : [],
        blockedRoleIds: Array.isArray(raw.tickets?.global?.blockedRoleIds)
          ? raw.tickets.global.blockedRoleIds.map(String)
          : [],
        customVariables: Array.isArray(raw.tickets?.global?.customVariables)
          ? raw.tickets.global.customVariables
          : [],
        conditionBlocks: Array.isArray(raw.tickets?.global?.conditionBlocks)
          ? raw.tickets.global.conditionBlocks
          : [],
        ai: {
          ...def.tickets.global.ai,
          ...(raw.tickets?.global?.ai || {}),
          credentials: {
            ...def.tickets.global.ai.credentials,
            ...(raw.tickets?.global?.ai?.credentials || {}),
          },
        },
      },
    },
    tempVoice: {
      ...def.tempVoice,
      ...(raw.tempVoice || {}),
      generators: Array.isArray(raw.tempVoice?.generators)
        ? raw.tempVoice.generators
        : [],
    },
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    roleSync: Array.isArray(raw.roleSync) ? raw.roleSync : [],
    roleSyncState: {
      senders: Array.isArray(raw.roleSyncState?.senders)
        ? raw.roleSyncState.senders
        : [],
      receivers: Array.isArray(raw.roleSyncState?.receivers)
        ? raw.roleSyncState.receivers
        : [],
      activity: Array.isArray(raw.roleSyncState?.activity)
        ? raw.roleSyncState.activity
        : [],
    },
    savedTemplates: Array.isArray(raw.savedTemplates) ? raw.savedTemplates : [],
  };

  if (
    !raw.tickets?.global ||
    !Array.isArray(raw.tickets?.panels) ||
    !Array.isArray(raw.tempVoice?.generators) ||
    !raw.roleSyncState
  ) {
    migrated = true;
  }

  return { config, migrated };
}

function getGuildConfig(guildId: string): GuildConfig {
  const guild = CONNECTED_GUILDS.find((g) => g.id === guildId);
  if (!guild) {
    throw new Error(`Cannot load configuration for unknown guild ${guildId}.`);
  }
  const filePath = path.join(GUILDS_DIR, `${guild.id}.json`);
  if (!fs.existsSync(filePath)) {
    const def = createDefaultConfig(guild);
    writeJson(filePath, def);
    return def;
  }
  const raw = readJson<Partial<GuildConfig> & Record<string, unknown>>(
    filePath,
    {},
  );
  const { config, migrated } = normalizeGuildConfig(guild, raw);
  if (migrated) {
    writeJson(filePath, config);
  }
  return config;
}

function saveGuildConfig(guildId: string, config: GuildConfig): void {
  const filePath = path.join(GUILDS_DIR, `${guildId}.json`);
  writeJson(filePath, config);
}

function resolveAuditActionType(moduleName: string, action: string): string {
  const m = moduleName.toLowerCase();
  const a = action.toLowerCase();
  if (
    m.includes("custom bot") ||
    a.includes("bot profile") ||
    a.includes("avatar") ||
    a.includes("identity")
  )
    return "Modify Bot Profile";
  if (a.includes("prefix")) return "Update Prefix";
  if (a.includes("card theme") || a.includes("theme")) return "Update Theme";
  if (m.includes("suggestion")) return "Update Suggestions Settings";
  if (m.includes("translator"))
    return a.includes("delete") || a.includes("remov")
      ? "Delete Translator Mapping"
      : "Add Translator Mapping";
  if (m.includes("modlog") && (a.includes("remov") || a.includes("delet")))
    return "Delete Modlog Case";
  if (m.includes("automod")) return "Update Automod Settings";
  if (m.includes("command")) return "Toggle Command State";
  if (m.includes("autoresponder"))
    return a.includes("delet") || a.includes("remov")
      ? "Delete Autoresponder"
      : "Create Autoresponder";
  if (m.includes("channel")) {
    if (a.includes("creat")) return "Create Channel";
    if (a.includes("delet")) return "Delete Channel";
    if (a.includes("renam")) return "Rename Channel";
    if (a.includes("reorder")) return "Reorder Channels";
    if (a.includes("permission")) return "Update Channel Permissions";
    return "Channel Quick Action";
  }
  if (m.includes("auto role")) return "Update Auto Role Settings";
  if (m.includes("media")) {
    if (a.includes("bypass") && (a.includes("remov") || a.includes("delet")))
      return "Remove Media Channel Bypass";
    if (a.includes("bypass")) return "Add Media Channel Bypass";
    if (a.includes("remov") || a.includes("delet"))
      return "Remove Media Channel";
    return "Add Media Channel";
  }
  if (m.includes("welcomer")) return "Update Welcomer Settings";
  if (m.includes("ticket")) {
    if (a.includes("create") && a.includes("panel"))
      return "Create Ticket Panel";
    if (a.includes("delete") && a.includes("panel"))
      return "Delete Ticket Panel";
    return "Update Global Ticket Settings";
  }
  if (m.includes("message builder")) return "Update Message Builder";
  if (m.includes("event")) return "Update Events";
  if (m.includes("temp voice")) return "Update Temp Voice";
  if (m.includes("notification")) return "Update Notifications";
  if (m.includes("role sync")) return "Update Role Sync";
  return `Update ${moduleName || "Dashboard"}`;
}

function appendAudit(
  guildId: string,
  moduleName: string,
  action: string,
  actor = "System",
  actionType?: string,
  details?: Record<string, unknown>,
  actorId = "",
): AuditLogEntry {
  const logs = readJson<AuditLogEntry[]>(AUDIT_FILE, []);
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    guildId,
    actor,
    actorId,
    module: moduleName,
    actionType: actionType || resolveAuditActionType(moduleName, action),
    action,
    details,
    timestamp: new Date().toISOString(),
  };
  logs.unshift(entry);
  writeJson(AUDIT_FILE, logs.slice(0, 200));
  return entry;
}

function appendRequestAudit(
  req: Request,
  guildId: string,
  moduleName: string,
  action: string,
): AuditLogEntry {
  const user = req.session.dashboardUser;
  return appendAudit(
    guildId,
    moduleName,
    action,
    user?.username || "System",
    undefined,
    undefined,
    user?.id || "",
  );
}

async function notifyBotWebhook(
  guildId: string,
  event: string,
  payload: unknown,
  customUrl?: string,
): Promise<boolean> {
  const webhookPort = Number(process.env.BOT_WEBHOOK_PORT || 8787);
  const targetUrl =
    customUrl ||
    process.env.BOT_WEBHOOK_URL ||
    `http://127.0.0.1:${webhookPort}/api/dashboard/webhook`;
  if (!targetUrl || !/^https?:\/\//.test(targetUrl)) {
    console.error(`[Dashboard] Bot webhook ${event} URL is invalid.`);
    return false;
  }
  try {
    await requestBotWebhook(guildId, event, payload, customUrl);
    return true;
  } catch (error) {
    console.error(
      `[Dashboard] Bot webhook ${event} request failed:`,
      error instanceof Error ? error.message : "Unknown network error.",
    );
    return false;
  }
}

async function requestBotWebhook(
  guildId: string,
  event: string,
  payload: unknown,
  customUrl?: string,
  timeoutMs = 4000,
): Promise<Record<string, unknown>> {
  const webhookPort = Number(process.env.BOT_WEBHOOK_PORT || 8787);
  const targetUrl =
    customUrl ||
    process.env.BOT_WEBHOOK_URL ||
    `http://127.0.0.1:${webhookPort}/api/dashboard/webhook`;
  if (!targetUrl || !/^https?:\/\//.test(targetUrl)) {
    throw new Error("Bot webhook URL must use HTTP or HTTPS.");
  }
  const sharedSecret =
    process.env.BOT_API_SECRET || process.env.DISCORD_TOKEN;
  if (!sharedSecret) {
    throw new Error("Bot bridge authentication is not configured.");
  }
  const messagePayload =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const traceId =
    typeof messagePayload.traceId === "string"
      ? messagePayload.traceId
      : "untracked";
  const isMessageEvent = [
    "SEND_EMBED",
    "UPDATE_EMBED",
    "TEST_DM_EMBED",
  ].includes(event);
  if (isMessageEvent) {
    console.info(
      `[MessageSend] stage=dashboard.webhook.request trace=${traceId} event=${event} guild=${guildId}`,
    );
  }
  const response = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Zenith-Secret": sharedSecret,
    },
    body: JSON.stringify({
      event,
      guildId,
      payload,
      timestamp: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const responseBody = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (isMessageEvent) {
      console.error(
        `[MessageSend] stage=dashboard.webhook.response trace=${traceId} event=${event} status=${response.status} result=failed`,
      );
    }
    const error = new Error(
      responseBody.error || `Bot webhook returned HTTP ${response.status}.`,
    ) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  if (!responseBody || typeof responseBody !== "object") {
    throw new Error("Bot webhook returned an invalid response.");
  }
  if (isMessageEvent) {
    console.info(
      `[MessageSend] stage=dashboard.webhook.response trace=${traceId} event=${event} status=${response.status} result=received`,
    );
  }
  return responseBody as Record<string, unknown>;
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return d > 0 ? `${d}d ${h}h ${m}m ${s}s` : `${h}h ${m}m ${s}s`;
}

if (!fs.existsSync(AUDIT_FILE)) {
  writeJson(AUDIT_FILE, []);
}
if (!fs.existsSync(MODLOGS_FILE)) {
  writeJson(MODLOGS_FILE, []);
}

// --- API Routes ---

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "zenith-dashboard-api",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/stats", (_req: Request, res: Response) => {
  const uptimeSeconds = Math.floor((discordClient?.uptime || 0) / 1000);
  const connectedGuilds = discordClient
    ? [...discordClient.guilds.cache.values()]
    : [];
  const totalUsers = connectedGuilds.reduce(
    (count, guild) => count + (guild.memberCount || 0),
    0,
  );
  res.json({
    uptimeSeconds,
    uptimeFormatted: formatUptime(uptimeSeconds),
    latencyMs: discordClient?.ws.ping ?? 0,
    database: fs.existsSync(DATA_DIR) ? "OPERATIONAL" : "DEGRADED",
    totalServers: connectedGuilds.length,
    totalUsers: String(totalUsers),
    uptimePercent: "—",
    webhookConnected: Boolean(discordClient?.isReady()),
  });
});

app.get("/api/changelogs", (_req: Request, res: Response) => {
  res.json(CHANGELOGS);
});

function getGuildChannels(guild: GuildSummary): DiscordChannel[] {
  return guild.channels;
}

app.get("/api/guilds", async (req: Request, res: Response): Promise<void> => {
  if (!req.session.dashboardUser) {
    res.status(401).json({ error: "Sign in with Discord to continue." });
    return;
  }
  try {
    await refreshDiscordGuildAccess(req);
  } catch (error) {
    const status = (error as Error & { status?: number }).status || 502;
    res.status(status).json({
      error:
        error instanceof Error
          ? error.message
          : "Discord server permissions could not be refreshed.",
    });
    return;
  }
  res.json(getUserGuildSummaries(req));
});

async function fetchAccurateGuildSummary(
  oauthGuild: DiscordOAuthGuild,
  guild: Guild,
): Promise<GuildSummary> {
  const now = Date.now();
  const cached = guildMemberFetches.get(guild.id);
  if (cached?.pending) {
    await cached.pending;
  } else if (!cached || now - cached.fetchedAt >= GUILD_MEMBER_FETCH_TTL_MS) {
    const pending = guild.members
      .fetch({ withPresences: true })
      .then(() => {
        invalidateGuildSummary(guild.id);
        guildMemberFetches.set(guild.id, { fetchedAt: Date.now() });
      });
    guildMemberFetches.set(guild.id, {
      fetchedAt: cached?.fetchedAt || 0,
      pending,
    });
    try {
      await pending;
    } catch (error) {
      if (guildMemberFetches.get(guild.id)?.pending === pending) {
        guildMemberFetches.delete(guild.id);
      }
      throw error;
    }
  }
  return toGuildSummary(oauthGuild, guild);
}

app.get(
  "/api/guilds/:guildId/overview",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const oauthGuild = req.session.oauthGuilds?.find(
      (entry) => entry.id === guildId,
    );
    const botGuild = discordClient?.guilds.cache.get(guildId);
    if (!oauthGuild || !botGuild) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    try {
      const guild = await fetchAccurateGuildSummary(oauthGuild, botGuild);
      res.json({ guild });
    } catch (error) {
      console.error(`[Dashboard] Could not load live overview for ${guildId}:`, error);
      res.status(502).json({
        error: "Discord server members could not be loaded for the overview.",
      });
    }
  },
);

app.get(
  "/api/guilds/:guildId",
  async (req: Request, res: Response): Promise<void> => {
  const guildId = String(req.params.guildId);
  const oauthGuild = req.session.oauthGuilds?.find(
    (entry) => entry.id === guildId,
  );
  const botGuild = discordClient?.guilds.cache.get(guildId);
  if (!oauthGuild) {
    res.status(404).json({ error: "Guild not found" });
    return;
  }
  const guild = toGuildSummary(oauthGuild, botGuild);
  try {
    const accurateGuild = botGuild
      ? await fetchAccurateGuildSummary(oauthGuild, botGuild)
      : guild;
    const config = getGuildConfig(guildId);
    const modlogs = readJson<ModlogEntry[]>(MODLOGS_FILE, []).filter(
      (m) => (m as ModlogEntry & { guildId?: string }).guildId === guildId,
    );
    res.json({
      guild: {
        ...accurateGuild,
        channels: getGuildChannels(accurateGuild),
        usersPunished: modlogs.length,
      },
      config,
    });
  } catch (error) {
    console.error(`[Dashboard] Could not load guild ${guildId}:`, error);
    res.status(502).json({
      error: "Discord server data could not be loaded.",
    });
  }
  },
);

app.get("/api/guilds/:guildId/config", (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  if (
    !isSafeGuildId(guildId) ||
    !discordClient?.guilds.cache.has(guildId)
  ) {
    res.status(404).json({ error: "Guild not found" });
    return;
  }
  res.json({ guildId, config: getGuildConfig(guildId) });
});

app.post(
  "/api/guilds/:guildId/channels",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const guild = discordClient?.guilds.cache.get(guildId);
    if (!guild) {
      res.status(404).json({ error: "Guild not found" });
      return;
    }
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      res.status(403).json({ error: "Zenith needs Manage Channels to create channels." });
      return;
    }
    const body = req.body as Partial<DiscordChannel>;
    const type =
      body.type === "voice" || body.type === "category" ? body.type : "text";
    const cleanName = String(body.name || "")
      .trim()
      .replace(/^#+/, "")
      .replace(/\s+/g, type === "text" ? "-" : " ");
    if (!cleanName) {
      res.status(400).json({ error: "Channel name is required." });
      return;
    }
    const categoryName = String(body.category || "").trim().toLowerCase();
    const parent = categoryName
      ? guild.channels.cache.find(
          (channel) =>
            channel.type === ChannelType.GuildCategory &&
            channel.name.toLowerCase() === categoryName,
        )
      : undefined;
    const channelType =
      type === "voice"
        ? ChannelType.GuildVoice
        : type === "category"
          ? ChannelType.GuildCategory
          : ChannelType.GuildText;
    const slowmode = Math.max(
      0,
      Math.min(21600, Number(body.slowmode) || 0),
    );

    try {
      const created = await guild.channels.create({
        name: type === "text" ? cleanName.toLowerCase() : cleanName,
        type: channelType,
        ...(parent && type !== "category" ? { parent: parent.id } : {}),
        ...(type === "text"
          ? {
              topic: String(body.topic || "").trim() || undefined,
              nsfw: Boolean(body.nsfw),
              rateLimitPerUser: slowmode,
            }
          : {}),
        reason: `Created through Zenith dashboard by ${req.session.dashboardUser?.username || "Discord user"}`,
      });
      refreshConnectedGuilds();
      const updatedGuild = CONNECTED_GUILDS.find(
        (entry) => entry.id === guildId,
      );
      const channelSummary = updatedGuild?.channels.find(
        (channel) => channel.id === created.id,
      );
      if (!updatedGuild || !channelSummary) {
        throw new Error("Discord created the channel but its details could not be refreshed.");
      }
      appendRequestAudit(
        req,
        guildId,
        "Channels",
        `Created ${channelSummary.type} channel "${channelSummary.name}".`,
      );
      res.status(201).json({
        channel: channelSummary,
        channels: getGuildChannels(updatedGuild),
      });
    } catch (error) {
      console.error(`[Dashboard] Could not create channel in ${guildId}:`, error);
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Discord did not create the channel.",
      });
    }
  },
);

app.patch(
  "/api/guilds/:guildId/channels/:channelId",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const channelId = String(req.params.channelId);
    const guild = discordClient?.guilds.cache.get(guildId);
    if (!guild) {
      res.status(404).json({ error: "Guild not found" });
      return;
    }
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      res.status(403).json({ error: "Zenith needs Manage Channels to edit channels." });
      return;
    }
    const channel = await guild.channels.fetch(channelId);
    if (!channel) {
      res.status(404).json({ error: "Channel not found" });
      return;
    }
    const patch = req.body as Partial<DiscordChannel>;
    if (
      typeof patch.name === "string" &&
      (!patch.name.trim() || !("setName" in channel))
    ) {
      res.status(400).json({ error: "This channel name is invalid." });
      return;
    }
    if (typeof patch.topic === "string" && !("setTopic" in channel)) {
      res.status(400).json({ error: "This channel does not support topics." });
      return;
    }
    if (typeof patch.nsfw === "boolean" && !("setNSFW" in channel)) {
      res.status(400).json({ error: "This channel does not support NSFW settings." });
      return;
    }
    if (
      typeof patch.slowmode === "number" &&
      !("setRateLimitPerUser" in channel)
    ) {
      res.status(400).json({ error: "This channel does not support slowmode." });
      return;
    }
    if (typeof patch.category === "string" && !("setParent" in channel)) {
      res.status(400).json({ error: "This channel cannot be moved between categories." });
      return;
    }
    if (
      (typeof patch.hidden === "boolean" || typeof patch.locked === "boolean") &&
      !("permissionOverwrites" in channel)
    ) {
      res.status(400).json({ error: "This channel does not support permission overrides." });
      return;
    }
    const categoryName = patch.category?.trim().toLowerCase();
    const parent = categoryName
      ? guild.channels.cache.find(
          (candidate) =>
            candidate.type === ChannelType.GuildCategory &&
            candidate.name.toLowerCase() === categoryName,
        )
      : undefined;
    if (categoryName && !parent) {
      res.status(400).json({ error: "Choose an existing Discord channel category." });
      return;
    }
    try {
      if (typeof patch.name === "string" && patch.name.trim()) {
        await channel.setName(patch.name.trim());
      }
      if (typeof patch.topic === "string") {
        if (!("setTopic" in channel)) {
          throw new Error("This channel does not support topics.");
        }
        await channel.setTopic(patch.topic);
      }
      if (typeof patch.nsfw === "boolean") {
        if (!("setNSFW" in channel)) {
          throw new Error("This channel does not support NSFW settings.");
        }
        await channel.setNSFW(patch.nsfw);
      }
      if (typeof patch.slowmode === "number") {
        if (!("setRateLimitPerUser" in channel)) {
          throw new Error("This channel does not support slowmode.");
        }
        await channel.setRateLimitPerUser(
          Math.max(0, Math.min(21600, patch.slowmode)),
        );
      }
      if (typeof patch.category === "string") {
        if (!("setParent" in channel)) {
          throw new Error("This channel cannot be moved between categories.");
        }
        await channel.setParent(parent?.id || null);
      }
      const overwrite: {
        ViewChannel?: boolean;
        SendMessages?: boolean;
        Connect?: boolean;
      } = {};
      if (typeof patch.hidden === "boolean") {
        overwrite.ViewChannel = !patch.hidden;
      }
      if (typeof patch.locked === "boolean") {
        if (
          channel.type === ChannelType.GuildVoice ||
          channel.type === ChannelType.GuildStageVoice
        ) {
          overwrite.Connect = !patch.locked;
        } else {
          overwrite.SendMessages = !patch.locked;
        }
      }
      if (Object.keys(overwrite).length > 0) {
        if (!("permissionOverwrites" in channel)) {
          throw new Error("This channel does not support permission overrides.");
        }
        await channel.permissionOverwrites.edit(
          guild.roles.everyone.id,
          overwrite,
        );
      }

      refreshConnectedGuilds();
      const updatedGuild = CONNECTED_GUILDS.find(
        (entry) => entry.id === guildId,
      );
      const updated = updatedGuild?.channels.find(
        (entry) => entry.id === channelId,
      );
      if (!updatedGuild || !updated) {
        res.status(404).json({ error: "Channel details could not be refreshed." });
        return;
      }
      appendRequestAudit(
        req,
        guildId,
        "Channels",
        `Updated channel "${updated.name}".`,
      );
      res.json({
        channel: updated,
        channels: getGuildChannels(updatedGuild),
      });
    } catch (error) {
      console.error(`[Dashboard] Could not update channel ${channelId}:`, error);
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Discord did not update the channel.",
      });
    }
  },
);

app.delete(
  "/api/guilds/:guildId/channels/:channelId",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const channelId = String(req.params.channelId);
    const guild = discordClient?.guilds.cache.get(guildId);
    if (!guild) {
      res.status(404).json({ error: "Guild not found" });
      return;
    }
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      res.status(403).json({ error: "Zenith needs Manage Channels to delete channels." });
      return;
    }
    const target = await guild.channels.fetch(channelId);
    if (!target) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    try {
      const targetName = target.name;
      await target.delete(
        `Deleted through Zenith dashboard by ${req.session.dashboardUser?.username || "Discord user"}`,
      );
      refreshConnectedGuilds();
      const updatedGuild = CONNECTED_GUILDS.find(
        (entry) => entry.id === guildId,
      );
      appendRequestAudit(
        req,
        guildId,
        "Channels",
        `Deleted channel "${targetName}".`,
      );
      res.json({
        ok: true,
        channels: updatedGuild ? getGuildChannels(updatedGuild) : [],
      });
    } catch (error) {
      console.error(`[Dashboard] Could not delete channel ${channelId}:`, error);
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "Discord did not delete the channel.",
      });
    }
  },
);

app.get(
  "/api/guilds/:guildId/music",
  async (req: Request, res: Response): Promise<void> => {
  const guildId = String(req.params.guildId);
    try {
      const result = await requestBotWebhook(
        guildId,
        "MUSIC_STATE",
        {},
        undefined,
        10000,
      );
      const state = result.state as MusicPlayerState | undefined;
      if (!state || !Array.isArray(state.queue)) {
        throw new Error("The bot returned an invalid music state.");
      }
      res.json(state);
    } catch (error) {
      res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : "The bot music service did not respond.",
      });
    }
  },
);

app.post(
  "/api/guilds/:guildId/music/queue",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const query = String((req.body as { query?: string })?.query || "").trim();
    if (!query || query.length > 1000) {
      res
        .status(400)
        .json({ error: "Enter a track name or URL under 1000 characters." });
      return;
    }
    try {
      const result = await requestBotWebhook(
        guildId,
        "MUSIC_QUEUE_ADD",
        {
          query,
          requester: {
            id: req.session.dashboardUser?.id || "",
            tag: req.session.dashboardUser?.username || "Discord user",
          },
        },
        undefined,
        30000,
      );
      const state = result.state as MusicPlayerState | undefined;
      const track = result.track as MusicQueueTrack | undefined;
      if (!state || !Array.isArray(state.queue) || !track?.id) {
        throw new Error("The bot returned an invalid queued-track result.");
      }
      appendAudit(guildId, "Music", `Queued "${track.title}" (${track.source}).`);
      res.status(201).json({ state, track, webhookDelivered: true });
    } catch (error) {
      console.error(`[Dashboard] Music queue request failed for ${guildId}:`, error);
      const status = (error as Error & { status?: number }).status;
      res.status(status === 400 ? 409 : 502).json({
        error:
          error instanceof Error
            ? error.message
            : "The bot music service did not accept the track.",
      });
    }
  },
);

app.post(
  "/api/guilds/:guildId/music/control",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const body = req.body as {
      action?: string;
      volume?: number;
      trackId?: string;
    };
    if (
      !["toggle-pause", "skip", "stop", "cycle-loop", "volume", "remove"].includes(
        String(body.action || ""),
      )
    ) {
      res.status(400).json({ error: "Unsupported music control action." });
      return;
    }
    if (body.action === "volume" && !Number.isFinite(body.volume)) {
      res.status(400).json({ error: "Volume must be a number." });
      return;
    }
    if (body.action === "remove" && !body.trackId) {
      res.status(400).json({ error: "A track ID is required for removal." });
      return;
    }
    try {
      const result = await requestBotWebhook(
        guildId,
        "MUSIC_CONTROL",
        {
          ...body,
          requester: {
            id: req.session.dashboardUser?.id || "",
            tag: req.session.dashboardUser?.username || "Discord user",
          },
        },
        undefined,
        10000,
      );
      const state = result.state as MusicPlayerState | undefined;
      if (!state || !Array.isArray(state.queue)) {
        throw new Error("The bot returned an invalid music state.");
      }
      res.json(state);
    } catch (error) {
      console.error(`[Dashboard] Music control failed for ${guildId}:`, error);
      const status = (error as Error & { status?: number }).status;
      res.status(status === 400 ? 409 : 502).json({
        error:
          error instanceof Error
            ? error.message
            : "The bot music service did not apply the control.",
      });
    }
  },
);

app.put("/api/guilds/:guildId/config", async (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  const guild = CONNECTED_GUILDS.find((g) => g.id === guildId);
  if (!guild) {
    res.status(404).json({ error: "Guild not found" });
    return;
  }
  const { config, moduleName, summary } = req.body as {
    config?: GuildConfig;
    moduleName?: string;
    summary?: string;
  };
  if (!config || typeof config !== "object") {
    res.status(400).json({ error: "Invalid configuration payload" });
    return;
  }
  if (
    typeof config.prefix !== "string" ||
    config.prefix.trim().length === 0 ||
    config.prefix.length > 5
  ) {
    res
      .status(400)
      .json({ error: "Prefix must be between 1 and 5 characters." });
    return;
  }

  const sanitized: GuildConfig = {
    ...config,
    prefix: config.prefix.trim(),
  };

  saveGuildConfig(guildId, sanitized);
  const auditEntry = appendAudit(
    guildId,
    moduleName || "Settings",
    summary || `Updated ${moduleName || "dashboard"} configuration.`,
    req.session.dashboardUser?.username || "System",
    undefined,
    undefined,
    req.session.dashboardUser?.id || "",
  );
  let webhookDelivered = false;
  let customBotResult: Record<string, unknown> | undefined;
  try {
    const webhookResult = await requestBotWebhook(
      guildId,
      "CONFIG_UPDATED",
      { moduleName: moduleName || "Settings" },
      undefined,
      moduleName === "Custom Bot" ? 30000 : 4000,
    );
    webhookDelivered =
      webhookResult.ok === true && webhookResult.refreshed === true;
    if (
      moduleName === "Custom Bot" &&
      webhookResult.customBotResult &&
      typeof webhookResult.customBotResult === "object"
    ) {
      customBotResult = webhookResult.customBotResult as Record<string, unknown>;
    }
  } catch (error) {
    console.error(
      `[Dashboard] Bot webhook CONFIG_UPDATED request failed for ${guildId}:`,
      error instanceof Error ? error.message : "Unknown network error.",
    );
  }

  res.json({
    ok: true,
    config: sanitized,
    auditEntry,
    webhookDelivered,
    ...(moduleName === "Custom Bot" ? { customBotResult } : {}),
    savedAt: new Date().toISOString(),
  });
});

app.post(
  "/api/guilds/:guildId/tickets/panels/:panelId/send",
  async (req: Request, res: Response): Promise<void> => {
    const guildId = String(req.params.guildId);
    const panelId = String(req.params.panelId || "").trim();
    if (!panelId || panelId.length > 100) {
      res.status(400).json({ error: "Select a valid ticket panel." });
      return;
    }
    if (!checkRateLimit(`ticket-panel:${guildId}:${req.ip || "local"}`, 10, 60_000)) {
      res.status(429).json({
        error: "Ticket panel send limit reached. Please wait a minute.",
      });
      return;
    }

    const config = getGuildConfig(guildId);
    if (config.tickets.enabled !== true) {
      res.status(409).json({ error: "Enable the Ticket System before sending a panel." });
      return;
    }
    const panel = config.tickets.panels.find((item) => item.id === panelId);
    if (!panel || panel.panelStatus === "disabled") {
      res.status(404).json({ error: "The selected ticket panel is not available." });
      return;
    }
    const channelId = panel.panelChannelId || config.tickets.panelChannelId;
    if (!/^\d{15,22}$/.test(String(channelId || ""))) {
      res.status(400).json({
        error: "Choose a Discord text channel in this panel's settings first.",
      });
      return;
    }

    console.info(
      `[Ticket] stage=dashboard.api.request guild=${guildId} panel=${panelId} channel=${channelId}`,
    );
    let webhookResult: Record<string, unknown>;
    try {
      webhookResult = await requestBotWebhook(
        guildId,
        "TICKET_PANEL_SEND",
        { panelId, channelId },
        undefined,
        15000,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown bot bridge error.";
      console.error(
        `[Ticket] stage=dashboard.api.delivery guild=${guildId} panel=${panelId} result=failed error=${message}`,
      );
      res.status(502).json({ error: `Ticket panel was not sent: ${message}` });
      return;
    }

    const messageId = webhookResult.messageId;
    if (
      webhookResult.ok !== true ||
      typeof messageId !== "string" ||
      !/^\d{15,22}$/.test(messageId) ||
      webhookResult.channelId !== channelId
    ) {
      console.error(
        `[Ticket] stage=dashboard.api.confirmation guild=${guildId} panel=${panelId} result=failed reason=invalid_discord_confirmation`,
      );
      res.status(502).json({
        error: "Discord did not confirm the ticket panel with a real message ID.",
      });
      return;
    }

    const auditEntry = appendRequestAudit(
      req,
      guildId,
      "Ticket System",
      `Sent ticket panel "${panel.name}" to Discord channel ${channelId} (message ${messageId}).`,
    );
    console.info(
      `[Ticket] stage=dashboard.api.confirmation guild=${guildId} panel=${panelId} channel=${channelId} message=${messageId} result=delivered`,
    );
    res.status(201).json({
      ok: true,
      channelId,
      messageId,
      auditEntry,
      webhookDelivered: true,
    });
  },
);

app.get("/api/guilds/:guildId/audit-logs", (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  const logs = readJson<AuditLogEntry[]>(AUDIT_FILE, []).filter(
    (l) => l.guildId === guildId,
  );
  res.json(logs);
});

app.get("/api/guilds/:guildId/modlogs", (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  const logs = readJson<(ModlogEntry & { guildId: string })[]>(
    MODLOGS_FILE,
    [],
  ).filter((l) => l.guildId === guildId);
  res.json(logs);
});

app.post("/api/guilds/:guildId/modlogs", (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  const { userTag, userId, action, reason } = req.body as Partial<ModlogEntry>;
  if (
    !userTag ||
    !action ||
    !reason ||
    !/^\d{15,22}$/.test(String(userId || ""))
  ) {
    res
      .status(400)
      .json({ error: "A valid user ID, user tag, action, and reason are required." });
    return;
  }
  const all = readJson<(ModlogEntry & { guildId: string })[]>(MODLOGS_FILE, []);
  const guildCount = all.filter((l) => l.guildId === guildId).length;
  const entry: ModlogEntry & { guildId: string } = {
    id: `case-${Date.now()}`,
    guildId,
    caseNumber: guildCount + 1,
    userTag: String(userTag).trim(),
    userId: String(userId).trim(),
    moderator: req.session.dashboardUser?.username || "System",
    action,
    reason: String(reason).trim(),
    createdAt: new Date().toISOString(),
    active: true,
  };
  all.unshift(entry);
  writeJson(MODLOGS_FILE, all);
  appendAudit(
    guildId,
    "Modlogs",
    `Created case #${entry.caseNumber} (${action}) for ${entry.userTag}.`,
  );
  res.status(201).json(entry);
});

app.patch(
  "/api/guilds/:guildId/modlogs/:caseId",
  (req: Request, res: Response) => {
    const guildId = String(req.params.guildId);
    const caseId = String(req.params.caseId);
    const all = readJson<(ModlogEntry & { guildId: string })[]>(
      MODLOGS_FILE,
      [],
    );
    const idx = all.findIndex((l) => l.guildId === guildId && l.id === caseId);
    if (idx === -1) {
      res.status(404).json({ error: "Modlog case not found." });
      return;
    }
    all[idx].active = Boolean(req.body.active);
    writeJson(MODLOGS_FILE, all);
    appendAudit(
      guildId,
      "Modlogs",
      `${all[idx].active ? "Reopened" : "Appealed"} case #${all[idx].caseNumber}.`,
    );
    res.json(all[idx]);
  },
);

app.delete(
  "/api/guilds/:guildId/modlogs/:caseId",
  (req: Request, res: Response) => {
    const guildId = String(req.params.guildId);
    const caseId = String(req.params.caseId);
    const all = readJson<(ModlogEntry & { guildId: string })[]>(
      MODLOGS_FILE,
      [],
    );
    const next = all.filter((l) => !(l.guildId === guildId && l.id === caseId));
    writeJson(MODLOGS_FILE, next);
    appendAudit(guildId, "Modlogs", `Removed moderation case ${caseId}.`);
    res.json({ ok: true });
  },
);

app.post("/api/guilds/:guildId/uploads", (req: Request, res: Response) => {
  const guildId = String(req.params.guildId);
  if (!isSafeGuildId(guildId) || !CONNECTED_GUILDS.some((g) => g.id === guildId)) {
    res.status(404).json({ error: "Guild not found." });
    return;
  }
  const rlKey = `upload:${guildId}:${req.ip || "local"}`;
  if (!checkRateLimit(rlKey, 25, 60_000)) {
    res
      .status(429)
      .json({ error: "Too many uploads. Please wait a minute and try again." });
    return;
  }

  const body = req.body as { dataUrl?: string; filename?: string };
  const dataUrl = String(body?.dataUrl || "");
  const match = dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    res.status(400).json({
      error:
        "Invalid upload payload. Please upload a PNG, JPG, GIF, or WEBP image.",
    });
    return;
  }

  const rawBase64 = match[2].replace(/\s+/g, "");
  let buffer: Buffer;
  try {
    buffer = Buffer.from(rawBase64, "base64");
  } catch {
    res.status(400).json({ error: "Could not decode image data." });
    return;
  }

  const MAX_BYTES = 8 * 1024 * 1024;
  if (buffer.length === 0) {
    res.status(400).json({ error: "Uploaded file is empty." });
    return;
  }
  if (buffer.length > MAX_BYTES) {
    res
      .status(400)
      .json({ error: "Image exceeds the 8 MB maximum file size." });
    return;
  }

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    res.status(400).json({
      error: "Only authentic PNG, JPG, GIF, or WEBP images are allowed.",
    });
    return;
  }

  const rawName = path.basename(
    String(body?.filename || `image.${detected.ext}`),
  );
  const safeBaseName =
    rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64) ||
    `image.${detected.ext}`;
  const fileName = `${crypto.randomBytes(12).toString("hex")}.${detected.ext}`;

  const guildUploadDir = path.resolve(UPLOADS_DIR, guildId);
  if (!guildUploadDir.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: "Invalid guild directory." });
    return;
  }
  fs.mkdirSync(guildUploadDir, { recursive: true });
  const targetPath = path.resolve(guildUploadDir, fileName);
  if (!targetPath.startsWith(guildUploadDir + path.sep)) {
    res.status(400).json({ error: "Invalid file destination." });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  const url = `/uploads/${guildId}/${fileName}`;
  appendAudit(
    guildId,
    "Message Builder",
    `Uploaded image "${safeBaseName}" (${Math.round(buffer.length / 1024)} KB).`,
  );
  res.status(201).json({
    url,
    size: buffer.length,
    mime: detected.mime,
    filename: safeBaseName,
  });
});

app.post(
  "/api/guilds/:guildId/welcome-preview",
  async (req: Request, res: Response) => {
    const guildId = String(req.params.guildId);
    if (!isSafeGuildId(guildId)) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    const guild = CONNECTED_GUILDS.find((g) => g.id === guildId);
    if (!guild) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    const rlKey = `welcome-preview:${guildId}:${req.ip || "local"}`;
    if (!checkRateLimit(rlKey, 120, 60_000)) {
      res
        .status(429)
        .json({ error: "Preview rate limit reached. Wait a moment." });
      return;
    }

    try {
      const body = req.body as {
        welcomeCard?: Record<string, unknown>;
      };
      const sampleMemberCount = guild.memberCount;
      const user = req.session.dashboardUser;
      if (!user) {
        res.status(401).json({ error: "Sign in with Discord to continue." });
        return;
      }
      const pngBuffer = await renderWelcomeCardPng(body?.welcomeCard, {
        username: user.username,
        userId: user.id,
        serverName: guild.name,
        memberCount: sampleMemberCount,
        ordinal: formatOrdinal(sampleMemberCount),
        avatarUrl: user.avatarUrl,
      });
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "no-store");
      res.send(pngBuffer);
    } catch (err) {
      console.error("Welcome preview render failed:", err);
      res
        .status(500)
        .json({ error: "Could not render welcome preview image." });
    }
  },
);

app.post(
  "/api/guilds/:guildId/messages/send",
  async (req: Request, res: Response) => {
    const guildId = String(req.params.guildId);
    if (!isSafeGuildId(guildId) || !CONNECTED_GUILDS.some((g) => g.id === guildId)) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    const rlKey = `send:${guildId}:${req.ip || "local"}`;
    if (!checkRateLimit(rlKey, 20, 60_000)) {
      res.status(429).json({
        error: "Rate limit reached for sending messages. Please wait a minute.",
      });
      return;
    }

    const rawBody = req.body as Record<string, unknown>;
    const draft = (
      rawBody?.draft && typeof rawBody.draft === "object"
        ? rawBody.draft
        : rawBody
    ) as Record<string, unknown>;
    const mode =
      rawBody?.mode === "update" ||
      rawBody?.mode === "test-dm" ||
      rawBody?.mode === "welcome-test"
        ? rawBody.mode
        : "send";
    const templateId =
      typeof rawBody?.templateId === "string" ? rawBody.templateId : "";
    const targetMessageId =
      typeof rawBody?.targetMessageId === "string"
        ? rawBody.targetMessageId
        : "";
    const allowMentions = Boolean(
      rawBody?.allowMentions ?? draft?.allowMentions,
    );

    const fieldErrors = validateMessageDraft(draft, mode);
    if (Object.keys(fieldErrors).length > 0) {
      res.status(400).json({
        error: Object.values(fieldErrors)[0],
        fieldErrors,
      });
      return;
    }

    const traceId = crypto.randomBytes(8).toString("hex");
    const sentAt = new Date().toISOString();
    const isWelcomeCanvas =
      draft.structureType === "canvas" ||
      draft.structureType === "embed-canvas" ||
      Boolean(draft.welcomeCard);
    const record = {
      id: mode === "update" ? targetMessageId : "",
      messageId: mode === "update" ? targetMessageId : "",
      guildId,
      templateId: templateId || null,
      channelId:
        mode === "test-dm" ? "dm-preview" : String(draft.channelId || ""),
      mode,
      traceId,
      ...(mode === "welcome-test"
        ? { memberId: String(req.session.dashboardUser?.id || "") }
        : {}),
      allowMentions,
      allowedMentions: allowMentions
        ? { parse: ["users", "roles", "everyone"] }
        : { parse: [] },
      ...(isWelcomeCanvas
        ? {
            attachmentName: "welcome-card.png",
            embedImageRef: "attachment://welcome-card.png",
            welcomeCardSize: "1024x420",
          }
        : {}),
      draft,
      sentAt,
    };

    const webhookEvent =
      mode === "update"
        ? "UPDATE_EMBED"
        : mode === "test-dm"
          ? "TEST_DM_EMBED"
          : "SEND_EMBED";
    console.info(
      `[MessageSend] stage=dashboard.api.received trace=${traceId} guild=${guildId} mode=${mode} channel=${record.channelId || "system"}`,
    );
    let webhookResult: Record<string, unknown>;
    try {
      webhookResult = await requestBotWebhook(
        guildId,
        webhookEvent,
        { ...record, allowedMentions: record.allowedMentions },
        `http://127.0.0.1:${Number(process.env.BOT_WEBHOOK_PORT || 8787)}/api/dashboard/webhook`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown bot bridge error.";
      console.error(
        `[MessageSend] stage=dashboard.api.delivery trace=${traceId} guild=${guildId} result=failed error=${message}`,
      );
      const status =
        typeof error === "object" &&
        error !== null &&
        "status" in error &&
        typeof error.status === "number" &&
        error.status >= 500 &&
        error.status <= 599
          ? error.status
          : 502;
      res.status(status).json({ error: `Discord delivery failed: ${message}` });
      return;
    }
    const messageId = webhookResult.messageId;
    const validMessageId =
      typeof messageId === "string" && /^\d{15,22}$/.test(messageId);
    if (
      webhookResult.ok !== true ||
      !validMessageId
    ) {
      console.error(
        `[MessageSend] stage=dashboard.api.confirmation trace=${traceId} guild=${guildId} result=failed reason=${webhookResult.ok !== true ? "bot_did_not_confirm" : "missing_discord_message_id"}`,
      );
      res.status(502).json({
        error: "Discord did not confirm delivery with a valid message ID.",
      });
      return;
    }
    const sent = readJson<Array<Record<string, unknown>>>(
      SENT_MESSAGES_FILE,
      [],
    );
    const confirmedRecord = { ...record, id: messageId, messageId };
    if (mode === "update" && targetMessageId) {
      const idx = sent.findIndex(
        (s) => s.messageId === targetMessageId || s.id === targetMessageId,
      );
      if (idx !== -1) sent[idx] = confirmedRecord;
      else sent.unshift(confirmedRecord);
    } else {
      sent.unshift(confirmedRecord);
    }
    writeJson(SENT_MESSAGES_FILE, sent.slice(0, 150));

    const auditVerb =
      mode === "update"
        ? "Updated sent message"
        : mode === "test-dm"
          ? "Sent test DM"
          : mode === "welcome-test"
            ? "Sent Welcomer test message"
            : "Sent message";
    appendAudit(
      guildId,
      mode === "welcome-test" ? "Welcomer" : "Message Builder",
      `${auditVerb} "${String(draft.title || "Untitled")}" ${mode === "test-dm" ? "to owner DM" : `to #${String(draft.channelId || "system")}`}. Message ID: ${messageId}.`,
    );
    console.info(
      `[MessageSend] stage=dashboard.api.confirmation trace=${traceId} guild=${guildId} message=${messageId} result=delivered`,
    );
    res.json({
      ok: true,
      id: messageId,
      messageId,
      webhookDelivered: true,
      mode,
      sentAt,
    });
  },
);

app.post(
  "/api/guilds/:guildId/test-webhook",
  async (req: Request, res: Response) => {
    const guildId = String(req.params.guildId);
    const { webhookUrl } = req.body as { webhookUrl?: string };
    if (!webhookUrl || !/^https?:\/\//.test(webhookUrl)) {
      res
        .status(400)
        .json({ error: "Enter a valid http:// or https:// webhook URL." });
      return;
    }
    const ok = await notifyBotWebhook(
      guildId,
      "PING",
      { message: "Zenith dashboard bridge test ping" },
      webhookUrl,
    );
    if (!ok) {
      res.status(502).json({
        error:
          "Endpoint did not respond with 2xx status. Verify your bot bridge is running.",
      });
      return;
    }
    appendAudit(
      guildId,
      "Custom Bot",
      `Verified webhook bridge connection to ${webhookUrl}.`,
    );
    res.json({ ok: true });
  },
);

// Public bot-pull endpoint for Zenith Discord bot to fetch latest saved config directly
app.get("/api/bot-bridge/:guildId/config", (req: Request, res: Response) => {
  if (!hasBotBridgeAuthorization(req)) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  refreshConnectedGuilds();
  const guildId = String(req.params.guildId);
  if (
    !isSafeGuildId(guildId) ||
    !CONNECTED_GUILDS.some((guild) => guild.id === guildId)
  ) {
    res.status(404).json({ error: "Guild not found" });
    return;
  }
  const config = getGuildConfig(guildId);
  const bridgeRules: Record<string, unknown> = {};
  for (const [k, rule] of Object.entries(config.automod.rules)) {
    bridgeRules[k] = {
      ...rule,
      bypass: (rule.bypasses || []).map((b) => ({
        type: b.type,
        id: b.target,
        whitelist: b.whitelist || [],
      })),
    };
  }
  const bridgeConfig = {
    ...config,
    automod: {
      ...config.automod,
      rules: bridgeRules,
      antiPing: {
        ...config.automod.antiPing,
        targets: (config.automod.antiPing.targets || []).map((t) => ({
          ...t,
          id: t.targetId || t.id,
        })),
      },
    },
  };
  res.json({
    guildId,
    config: bridgeConfig,
    pulledAt: new Date().toISOString(),
  });
});

app.post(
  "/api/bot-bridge/:guildId/modlogs",
  (req: Request, res: Response) => {
    if (!hasBotBridgeAuthorization(req)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const guildId = String(req.params.guildId);
    refreshConnectedGuilds();
    if (!isSafeGuildId(guildId) || !discordClient?.guilds.cache.has(guildId)) {
      res.status(404).json({ error: "Guild not found." });
      return;
    }
    const { userTag, userId, action, reason } = req.body as Partial<ModlogEntry>;
    if (
      !userTag ||
      !action ||
      !reason ||
      !/^\d{15,22}$/.test(String(userId || ""))
    ) {
      res
        .status(400)
        .json({ error: "A valid user ID, user tag, action, and reason are required." });
      return;
    }
    const all = readJson<(ModlogEntry & { guildId: string })[]>(MODLOGS_FILE, []);
    const guildCount = all.filter((entry) => entry.guildId === guildId).length;
    const entry: ModlogEntry & { guildId: string } = {
      id: `case-${Date.now()}`,
      guildId,
      caseNumber: guildCount + 1,
      userTag: String(userTag).trim(),
      userId: String(userId).trim(),
      moderator: discordClient.user?.username || "Zenith Bot",
      action,
      reason: String(reason).trim(),
      createdAt: new Date().toISOString(),
      active: true,
    };
    all.unshift(entry);
    writeJson(MODLOGS_FILE, all);
    appendAudit(
      guildId,
      "Modlogs",
      `Created case #${entry.caseNumber} (${action}) for ${entry.userTag}.`,
      discordClient.user?.username || "Zenith Bot",
      undefined,
      undefined,
      discordClient.user?.id || "",
    );
    res.status(201).json(entry);
  },
);

export async function startDashboard(
  client: Client,
  rankStore?: NonNullable<typeof dashboardRankStore>,
): Promise<Server> {
  if (discordClient) {
    throw new Error("The Zenith dashboard server has already been started.");
  }
  discordClient = client;
  dashboardRankStore = rankStore || null;
  refreshConnectedGuilds();
  client.on("guildCreate", refreshConnectedGuilds);
  client.on("guildDelete", (guild) => {
    invalidateGuildSummary(guild.id);
    guildMemberFetches.delete(guild.id);
    refreshConnectedGuilds();
  });
  client.once("ready", refreshConnectedGuilds);
  client.on("guildMemberAdd", (member) =>
    invalidateGuildSummary(member.guild.id),
  );
  client.on("guildMemberRemove", (member) =>
    invalidateGuildSummary(member.guild.id),
  );
  client.on("channelCreate", (channel) => {
    if ("guildId" in channel) invalidateGuildSummary(channel.guildId);
  });
  client.on("channelDelete", (channel) => {
    if ("guildId" in channel) invalidateGuildSummary(channel.guildId);
  });
  client.on("channelUpdate", (_oldChannel, channel) => {
    if ("guildId" in channel) invalidateGuildSummary(channel.guildId);
  });
  client.on("roleCreate", (role) => invalidateGuildSummary(role.guild.id));
  client.on("roleDelete", (role) => invalidateGuildSummary(role.guild.id));
  client.on("roleUpdate", (_oldRole, role) =>
    invalidateGuildSummary(role.guild.id),
  );
  client.on("guildUpdate", (_oldGuild, guild) =>
    invalidateGuildSummary(guild.id),
  );

  const distDir = await ensureProductionBuild();
  app.use(
    express.static(distDir, {
      maxAge: "1d",
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        const relativePath = path.relative(distDir, filePath);
        const isHashedAsset =
          relativePath.split(path.sep)[0] === "assets" &&
          /-[\w-]{8,}\./.test(path.basename(filePath));
        if (isHashedAsset) {
          res.setHeader(
            "Cache-Control",
            "public, max-age=31536000, immutable",
          );
        } else if (path.basename(filePath) === "index.html") {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(distDir, "index.html"));
  });

  return new Promise<Server>((resolve, reject) => {
    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`Zenith Dashboard running at http://localhost:${PORT}`);
      resolve(server);
    });
    server.once("error", reject);
  });
}
