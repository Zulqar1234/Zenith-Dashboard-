"use strict";

const fs = require("node:fs");
const { format } = require("node:util");
const net = require("node:net");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");

for (const method of ["log", "info", "warn", "error", "debug"]) {
  const write = console[method].bind(console);
  console[method] = (...args) => {
    const lines = format(...args).split(/\r?\n/);
    write(lines.map((line) => `[ZENITH] ${line}`).join("\n"));
  };
}

require("dotenv").config({ path: path.join(__dirname, ".env") });

const {
  Client,
  GatewayIntentBits,
  Partials,
  Collection,
  Events,
  ActivityType,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  EmbedBuilder,
} = require("discord.js");
const { Shoukaku, Connectors } = require("shoukaku");
const { createRankCard } = require("./rankCard");
const {
  createLeaderboardCard,
  createLeaderboardButtons,
  PER_PAGE: LB_PER_PAGE,
} = require("./leaderboardCard");
const {
  createStatsCard,
  createTimelineCard,
  createStatsButtons,
  createTimelineButtons,
  createTimeButtons,
} = require("./statsCard");
const rankStore = require("./rankStore");
const automod = require("./automod");
const { createMusic } = require("./Music");
const { setupLogging } = require("./logs");
const {
  handleMusicRequest,
  setupMusicRequestCleanup,
} = require("./musicRequestSystem");
const { setupAutorole, handleMemberJoin } = require("./autorole");
const { createPersistentQueue } = require("./memberJoinQueue");
const { setupMedia } = require("./mediaSystem");
const { setupLevelUp, sendLevelUpAnnouncement } = require("./levelupSystem");
const { setupTempRole } = require("./tempRole");
const { setupCounting } = require("./countingSystem");
const { setupSuggestions } = require("./suggestionSystem");
const { setupAutoresponder } = require("./autoresponder");
const { sendLeave, sendWelcome } = require("./welcomer");
const dashboardSync = require("./dashboardSync");
const { createTranslator } = require("./translator");
const { getActivePrefix, isAutomodCommand } = require("./prefixTools");
const {
  applyCustomBotConfig,
  setupDashboardModules,
} = require("./dashboardModules");
const { startDashboardWebhook } = require("./dashboardWebhook");
const { setupTicketSystem } = require("./ticketSystem");
const translator = createTranslator({
  getGuildConfig: dashboardSync.getCachedGuildConfig,
});
const { startMines, handleMinesInteraction } = require("./Mines");
const {
  handleCommandDeffins,
  handleUserInfoInteraction,
  handleFilterInteraction,
  handleEqualizerInteraction,
  handleAfkInteraction,
  handleAfkMessage,
  recordDeletedMessage,
  handleSnipeInteraction,
  handleModInteraction,
  handleNicklockMemberUpdate,
  handleVoiceBanStateUpdate,
  handleStatsInteraction,
  handleInfoInteraction,
  handleBlackjackInteraction,
  handleGlassBridgeInteraction,
  handleGuessBoxInteraction,
  handleMolesInteraction,
  handleRussianRouletteInteraction,
} = require("./commandDeffins");
const { handleHelp } = require("./help");
const { startTicTacToe, handleTicTacToeInteraction } = require("./tictactoe");
const {
  startCrash,
  startLimbo,
  handleCasinoInteraction,
} = require("./casinoGames");
const { startTower, handleTowerInteraction } = require("./towerGame");
const {
  startLuckySpin,
  startDice,
  handleDiceInteraction,
} = require("./Luckyspindice");
const {
  recordMessage,
  recordVoiceSeconds,
  handleTopStats,
  handleTopStatsInteraction,
} = require("./serverStats");
const {
  handleMusicStats,
  handleMusicStatsInteraction,
} = require("./musicStats");
const {
  getSelectedWallpaperPath,
  showWallpaperMenu,
} = require("./wallpaperSystem");
const { handleEcoTeam, handleEcoTeamInteraction } = require("./ecoTeam");
const {
  startSoloPenalty,
  startSoloBox,
  handleSoloGamesInteraction,
} = require("./soloGames");
const dashboardEntryPath = path.join(__dirname, "Zenith Dashbord", "server.ts");
require(
  path.join(
    __dirname,
    "Zenith Dashbord",
    "node_modules",
    "tsx",
    "dist",
    "cjs",
    "index.cjs",
  ),
);
const { startDashboard } = require(dashboardEntryPath);

const LAVALINK_STARTUP_TIMEOUT_MS = 120000;
let lavalinkProcess = null;
let dashboardServer = null;
let dashboardWebhookServer = null;
let lavalinkReady = false;
let shutdownRequested = false;
let shutdownPromise = null;

// Track per-channel voice sessions for ~st Top Voice Channels
const activeVoiceJoinMap = new Map();

function forwardLavalinkOutput(stream, destination) {
  const lines = readline.createInterface({
    input: stream,
    crlfDelay: Infinity,
  });
  lines.on("line", (line) => {
    destination.write(`[LAVALINK] ${line}\n`);
  });
}

async function ensureLavalinkPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `Lavalink port ${port} is already in use. Stop the existing service before starting Zenith.`,
          ),
        );
        return;
      }
      reject(error);
    });
    server.listen(port, "127.0.0.1", () => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
}

async function waitForLavalink(child, port, password, secure, getSpawnError) {
  const protocol = secure ? "https" : "http";
  const url = `${protocol}://127.0.0.1:${port}/v4/info`;
  const deadline = Date.now() + LAVALINK_STARTUP_TIMEOUT_MS;
  let lastError = null;

  while (Date.now() < deadline && !shutdownRequested) {
    if (getSpawnError()) {
      throw new Error(
        `Could not start the Lavalink launcher: ${getSpawnError().message}`,
      );
    }
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Lavalink exited before becoming ready (code ${child.exitCode ?? "unknown"}).`,
      );
    }

    try {
      const response = await fetch(url, {
        headers: { Authorization: password },
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        await response.arrayBuffer();
        if (child.exitCode !== null || child.signalCode !== null) {
          throw new Error("Lavalink exited while becoming ready.");
        }
        return;
      }
      if (response.status === 401 || response.status === 403) {
        const error = new Error(
          "Lavalink rejected its configured password. Check application.yml and .env.",
        );
        error.code = "LAVALINK_AUTH_FAILED";
        throw error;
      }
      lastError = new Error(
        `Lavalink readiness endpoint returned HTTP ${response.status}.`,
      );
    } catch (error) {
      if (error.code === "LAVALINK_AUTH_FAILED") throw error;
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  if (shutdownRequested) {
    throw new Error("Lavalink startup was interrupted.");
  }
  throw new Error(
    `Lavalink did not become ready within ${LAVALINK_STARTUP_TIMEOUT_MS / 1000} seconds` +
      (lastError ? `: ${lastError.message}` : "."),
  );
}

async function startLavalink(port, password, secure) {
  await ensureLavalinkPortAvailable(port);

  let spawnError = null;
  const child = spawn(
    process.execPath,
    [path.join(__dirname, "Lavalink", "start-lavalink.js")],
    {
      cwd: __dirname,
      env: process.env,
      stdio: ["inherit", "pipe", "pipe"],
      windowsHide: true,
      detached: false,
    },
  );
  lavalinkProcess = child;
  forwardLavalinkOutput(child.stdout, process.stdout);
  forwardLavalinkOutput(child.stderr, process.stderr);
  child.once("error", (error) => {
    spawnError = error;
    process.stderr.write(`[LAVALINK] Launcher error: ${error.message}\n`);
  });
  child.once("exit", (code, signal) => {
    if (lavalinkReady && !shutdownRequested) {
      console.error(
        `[LAVALINK] Process exited unexpectedly (code ${code ?? "unknown"}, signal ${signal || "none"}).`,
      );
      void stopServices("SIGTERM", 1);
    }
  });

  await waitForLavalink(child, port, password, secure, () => spawnError);
  if (child.exitCode !== null || child.signalCode !== null) {
    throw new Error("Lavalink exited as startup completed.");
  }
  lavalinkReady = true;
}

function stopLavalink(signal) {
  const child = lavalinkProcess;
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(forceTerminate);
      clearTimeout(killTerminate);
      resolve();
    };
    const forceTerminate = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    }, 5000);
    const killTerminate = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }, 10000);
    child.once("close", finish);
    child.kill(signal);
  });
}

function stopServices(signal, exitCode = 0) {
  if (shutdownPromise) return shutdownPromise;
  shutdownRequested = true;
  console.log("Stopping the Discord bot and Lavalink.");
  if (dashboardServer) {
    dashboardServer.close();
    dashboardServer = null;
  }
  if (dashboardWebhookServer) {
    dashboardWebhookServer.close();
    dashboardWebhookServer = null;
  }
  const memberQueueFlush = memberJoinQueue.pauseAndFlush().catch((error) => {
    console.error("[MemberQueue] Could not flush the join journal:", error);
  });
  try {
    rankStore.flush();
  } catch (error) {
    console.error("[RankStore] Could not flush XP data:", error);
  }
  client.destroy();
  shutdownPromise = Promise.all([stopLavalink(signal), memberQueueFlush]).then(
    () => {
      process.exitCode = exitCode;
      const exitTimer = setTimeout(() => process.exit(exitCode), 1000);
      exitTimer.unref();
    },
  );
  return shutdownPromise;
}

// ==========================================
// ZENITH™ ALL-IN-ONE DISCORD BOT
// ==========================================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildWebhooks,
    GatewayIntentBits.GuildEmojisAndStickers,
  ],
  partials: [
    Partials.User,
    Partials.GuildMember,
    Partials.Message,
    Partials.Channel,
    Partials.Reaction,
  ],
});

const memberJoinQueue = createPersistentQueue({
  filePath: path.join(__dirname, "data", "member-join-queue.jsonl"),
  concurrency: 4,
  handler: async ({ guildId, memberId }) => {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      console.warn(
        `[MemberQueue] Skipping join for unavailable guild ${guildId}.`,
      );
      return;
    }
    let member = guild.members.cache.get(memberId);
    if (!member) {
      try {
        member = await guild.members.fetch(memberId);
      } catch (error) {
        if (error.code === 10007 || error.code === 10004) {
          console.warn(`[MemberQueue] Skipping departed member ${memberId}.`);
          return;
        }
        throw error;
      }
    }
    try {
      await automod.handleJoin(member);
    } catch (error) {
      console.error("[AutoMod] Join handling failed:", error);
    }
    await handleMemberJoin(member);
    await sendWelcome(member);
  },
});

const lavalinkHost = String(process.env.LAVALINK_HOST || "").trim();
const lavalinkPassword = process.env.LAVALINK_PASSWORD;
const lavalinkPort = Number(process.env.LAVALINK_PORT || 2333);
const lavalinkSecure =
  String(process.env.LAVALINK_SECURE || "false").toLowerCase() === "true";
let shoukaku = null;
let music = null;

function initializeMusicConnection() {
  shoukaku = new Shoukaku(
    new Connectors.DiscordJS(client),
    [
      {
        name: process.env.LAVALINK_NAME || "zenith-main",
        url: `${lavalinkHost}:${lavalinkPort}`,
        auth: lavalinkPassword,
        secure: lavalinkSecure,
      },
    ],
    {
      resume: true,
      resumeTimeout: 60,
      reconnectTries: 5,
      reconnectInterval: 5,
    },
  );
  shoukaku.on("ready", (name) => {
    console.log(`[Music] Lavalink node ready: ${name}`);
    if (music && client.isReady()) {
      music.restoreTwentyFourSeven().catch((error) => {
        console.error("Music 24/7 reconnect failed:", error);
      });
    }
  });
  shoukaku.on("error", (name, error) =>
    console.error(`[Music] Lavalink node ${name} error:`, error),
  );
  shoukaku.on("reconnecting", (name, tries, interval) => {
    console.warn(
      `[Music] Reconnecting to Lavalink node ${name}; ${tries} attempt(s) left, retrying in ${interval}s.`,
    );
  });
  shoukaku.on("close", (name, code, reason) => {
    console.warn(
      `[Music] Lavalink node ${name} closed (${code}): ${reason || "no reason provided"}`,
    );
  });

  client.shoukaku = shoukaku;
  music = createMusic(client, shoukaku);
}

client.shoukaku = null;
client.commands = new Collection();
automod.init(client).catch((error) => {
  console.error("AutoMod initialization failed:", error);
});

const PREFIX = (process.env.DEFAULT_PREFIX || "~").trim();
const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

// ========== GLOBAL ESCALATING COMMAND COOLDOWN (3s -> 9s) ==========
const CMD_COOLDOWN_WARN_EMOJI = "<:1473933019214516234:1584100117072449547>";
const CMD_BASE_COOLDOWN_MS = 3000;
const CMD_ESCALATED_COOLDOWN_MS = 9000;
const CMD_COOLDOWN_COLOR = 0xed4245;
const _globalCommandCooldowns = new Map();
const _hasCooldownV2 =
  typeof ContainerBuilder === "function" &&
  typeof TextDisplayBuilder === "function" &&
  Boolean(MessageFlags?.IsComponentsV2);

function buildCooldownActivePayload(remainingSec) {
  const secText = Math.max(0.1, remainingSec).toFixed(1);
  const body = `## ${CMD_COOLDOWN_WARN_EMOJI} Cooldown Active\nPlease wait **${secText}** more second(s) before using this command.`;
  if (_hasCooldownV2) {
    const container = new ContainerBuilder()
      .setAccentColor(CMD_COOLDOWN_COLOR)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
    return {
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { repliedUser: false },
    };
  }
  return {
    embeds: [
      new EmbedBuilder().setColor(CMD_COOLDOWN_COLOR).setDescription(body),
    ],
    allowedMentions: { repliedUser: false },
  };
}

function checkGlobalCommandCooldown(userId, commandName) {
  const now = Date.now();
  const key = `${userId}:${commandName}`;
  const entry = _globalCommandCooldowns.get(key);
  if (entry && entry.expiresAt > now) {
    // Har bar jab tak cooldown khatam na ho, +3s add ho jaye
    entry.expiresAt += CMD_BASE_COOLDOWN_MS;
    _globalCommandCooldowns.set(key, entry);
    return (entry.expiresAt - now) / 1000;
  }
  _globalCommandCooldowns.set(key, {
    expiresAt: now + CMD_BASE_COOLDOWN_MS,
  });
  if (_globalCommandCooldowns.size > 5000) {
    for (const [k, v] of _globalCommandCooldowns) {
      if (v.expiresAt <= now) _globalCommandCooldowns.delete(k);
    }
  }
  return 0;
}
const PREFIX_CONFIG_FILE = path.join(__dirname, "prefix-config.json");

function getGuildPrefix(guildId) {
  const livePrefix = dashboardSync.getCachedGuildConfig(guildId)?.prefix;
  if (
    typeof livePrefix === "string" &&
    livePrefix.length > 0 &&
    livePrefix.length <= 5 &&
    livePrefix === livePrefix.trim() &&
    !/\s/.test(livePrefix)
  ) {
    return livePrefix === "." ? PREFIX : livePrefix;
  }
  if (!fs.existsSync(PREFIX_CONFIG_FILE)) return PREFIX;
  try {
    const config = JSON.parse(fs.readFileSync(PREFIX_CONFIG_FILE, "utf8"));
    const prefix = config?.[guildId]?.prefix;
    if (
      typeof prefix === "string" &&
      prefix.length > 0 &&
      prefix.length <= 5 &&
      prefix === prefix.trim() &&
      !/\s/.test(prefix)
    ) {
      return prefix === "." ? PREFIX : prefix;
    }
    return PREFIX;
  } catch (error) {
    console.error("[Dashboard] Could not read prefix-config.json:", error);
    return PREFIX;
  }
}

function getRankProfile(member) {
  return {
    username: member.displayName || member.user.username,
    avatarURL: member.user.displayAvatarURL({
      extension: "png",
      size: 128,
    }),
  };
}

function canEarnVoiceXP(state) {
  return (
    Boolean(state.channelId) &&
    state.channelId !== state.guild.afkChannelId &&
    !state.selfMute &&
    !state.serverMute &&
    !state.selfDeaf &&
    !state.serverDeaf
  );
}

function formatShortDate(timestamp) {
  const d = new Date(timestamp);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function sliceSeries(base, days) {
  const count = Math.max(2, Math.min(365, Number(days) || 14));
  if (count === base.length) return base;
  if (count < base.length) return base.slice(base.length - count);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(base[Math.floor((i / count) * base.length)]);
  }
  return out;
}

function getMemberStatsData(member, days = 14) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  let store = {};
  try {
    const p = path.join(__dirname, "data", "serverStats.json");
    if (fs.existsSync(p))
      store = JSON.parse(fs.readFileSync(p, "utf8") || "{}");
  } catch {}
  const g = store[member.guild.id] || {};
  const sumFor = (bucket, d) => {
    const out = {};
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - Math.max(1, d) + 1);
    const cs = cutoff.toISOString().slice(0, 10);
    for (const [k, obj] of Object.entries(bucket || {})) {
      if (k < cs) continue;
      for (const [id, v] of Object.entries(obj || {}))
        out[id] = (out[id] || 0) + Number(v || 0);
    }
    return out;
  };
  const fmtVc = (s) => {
    const sec = Math.max(0, Math.floor(Number(s) || 0));
    if (sec === 0) return "0 secs";
    if (sec < 60) return `${sec} secs`;
    if (sec < 3600) return `${Math.floor(sec / 60)} mins`;
    return `${(sec / 3600).toFixed(1)} hrs`;
  };
  const m1 = sumFor(g.msgUsers, 1)[member.id] || 0;
  const m7 = sumFor(g.msgUsers, 7)[member.id] || 0;
  const m14 = sumFor(g.msgUsers, safeDays)[member.id] || 0;
  const v1 = sumFor(g.vcUsers, 1)[member.id] || 0;
  const v7 = sumFor(g.vcUsers, 7)[member.id] || 0;
  const v14 = sumFor(g.vcUsers, safeDays)[member.id] || 0;
  const now = new Date();
  const keys = [];
  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    keys.push(d.toISOString().slice(0, 10));
  }
  const msgSeries = keys.map((k) => Number(g.msgUsers?.[k]?.[member.id] || 0));
  const vcSeries = keys.map((k) => Number(g.vcUsers?.[k]?.[member.id] || 0));
  const sortedM = Object.entries(sumFor(g.msgUsers, safeDays)).sort(
    (a, b) => b[1] - a[1],
  );
  const sortedV = Object.entries(sumFor(g.vcUsers, safeDays)).sort(
    (a, b) => b[1] - a[1],
  );
  const mIdx = sortedM.findIndex(([id]) => id === member.id);
  const vIdx = sortedV.findIndex(([id]) => id === member.id);
  const topCh = Object.entries(sumFor(g.msgChannels, safeDays)).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const topVc = Object.entries(sumFor(g.vcChannels, safeDays)).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const act = (member.presence?.activities || []).find((a) => a.type !== 4);
  return {
    displayName: member.displayName || member.user.username,
    username: member.user.username,
    avatarURL: member.user.displayAvatarURL({ extension: "png", size: 256 }),
    days: safeDays,
    totalMessages: String(m14),
    voiceTime: fmtVc(v14),
    invites: "0",
    createdAt: formatShortDate(member.user.createdTimestamp),
    joinedAt: member.joinedTimestamp
      ? formatShortDate(member.joinedTimestamp)
      : "N/A",
    messageRank: mIdx >= 0 ? String(mIdx + 1) : "No Data",
    voiceRank: vIdx >= 0 ? String(vIdx + 1) : "No Data",
    messagesToday: `${m1} messages`,
    messages7d: `${m7} messages`,
    messages14d: `${m14} messages`,
    voiceToday: fmtVc(v1),
    voice7d: fmtVc(v7),
    voice14d: fmtVc(v14),
    topChannelName: topCh
      ? `# ${member.guild.channels.cache.get(topCh[0])?.name || "general"}`
      : "No Channel Data",
    topChannelValue: topCh ? `${topCh[1]} messages` : "N/A",
    topVoiceName: topVc
      ? member.guild.channels.cache.get(topVc[0])?.name || "Voice"
      : "No Voice Session",
    topVoiceValue: topVc ? fmtVc(topVc[1]) : "N/A",
    topAppName: act?.name || "No App Rich Presence",
    topAppValue: act ? "Active" : "N/A",
    messageSeries: msgSeries,
    voiceSeries: vcSeries,
    footerLeft: `Server Lookback: Last ${safeDays} days — Timezone: IST`,
    footerRight: "Powered by Zenith Stats",
  };
}

async function buildStatsPayload(
  member,
  view = "overview",
  days = 14,
  mode = "main",
) {
  const data = getMemberStatsData(member, days);
  const buffer =
    view === "timeline"
      ? await createTimelineCard(data)
      : await createStatsCard(data);

  const components =
    mode === "time"
      ? [createTimeButtons(member.id, view)]
      : view === "timeline"
        ? [createTimelineButtons(member.id, data.days)]
        : [createStatsButtons(member.id)];

  return {
    files: [
      {
        attachment: buffer,
        name: view === "timeline" ? "Zenith-timeline.png" : "Zenith-stats.png",
      },
    ],
    components,
  };
}

async function buildLeaderboardPayload(guild, page = 1, ownerId = "") {
  const textUsers = rankStore.getLeaderboard(guild.id, "text") || [];
  const voiceUsers = rankStore.getLeaderboard(guild.id, "voice") || [];
  const perPage = LB_PER_PAGE || 5;
  const maxUsers = Math.max(textUsers.length, voiceUsers.length);
  const totalPages = Math.max(1, Math.ceil(maxUsers / perPage));
  const safePage = Math.max(
    1,
    Math.min(totalPages, Math.floor(Number(page) || 1)),
  );

  const image = await createLeaderboardCard({
    textUsers,
    voiceUsers,
    page: safePage,
    guildName: guild.name,
    period: "All-Time",
  });

  return {
    files: [{ attachment: image, name: "zenith-leaderboard.png" }],
    components: [createLeaderboardButtons(safePage, totalPages, ownerId)],
  };
}

// ==========================================
// SLASH COMMANDS
// ==========================================

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Check Zenith bot latency"),
  new SlashCommandBuilder()
    .setName("server")
    .setDescription("Show server information"),
  new SlashCommandBuilder()
    .setName("userinfo")
    .setDescription("Show user information")
    .addUserOption((option) =>
      option.setName("user").setDescription("Select a user").setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Delete messages")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((option) =>
      option
        .setName("amount")
        .setDescription("Number of messages (1-100)")
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true),
    ),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a server member")
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((option) =>
      option.setName("user").setDescription("Member to kick").setRequired(true),
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason").setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName("say")
    .setDescription("Send a message as a user")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageWebhooks)
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("The user to impersonate")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("message")
        .setDescription("Message to send")
        .setRequired(true),
    )
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Channel to send in")
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a server member")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((option) =>
      option.setName("user").setDescription("Member to ban").setRequired(true),
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason").setRequired(false),
    ),
].map((command) => command.toJSON());

async function registerCommands() {
  if (!CLIENT_ID || !TOKEN) {
    console.log("⚠️ Missing CLIENT_ID or DISCORD_TOKEN");
    return;
  }
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log("✅ Zenith slash commands registered");
}

// ==========================================
// READY EVENT
// ==========================================

client.once(Events.ClientReady, async (readyClient) => {
  console.log("--------------------------------");
  console.log("⚡ ZENITH™ IS ONLINE");
  console.log("--------------------------------");
  console.log(`Bot: ${readyClient.user.tag}`);
  console.log(`Prefix: ${PREFIX}`);
  console.log(`Servers: ${readyClient.guilds.cache.size}`);
  await dashboardSync.startDashboardSync(
    readyClient,
    async (_guild, config) => {
      if (config.automod) {
        automod.setExternalConfig(_guild.id, config.automod);
      }
      const botSettings = await applyCustomBotConfig(
        readyClient,
        _guild,
        config,
        { applyProfile: false },
      );
      for (const failure of botSettings.failedFields) {
        console.error(
          `[CustomBot] Startup could not apply ${failure.field} in guild ${_guild.id}: ${failure.error}`,
        );
      }
    },
  );
  setupDashboardModules(readyClient);
  setupTicketSystem(readyClient);

  readyClient.user.setPresence({
    activities: [
      {
        name: "Zenith™ | All-in-One",
        type: ActivityType.Watching,
      },
    ],
    status: "online",
  });

  try {
    rankStore.resetVoiceSessions();
    for (const guild of readyClient.guilds.cache.values()) {
      for (const voiceState of guild.voiceStates.cache.values()) {
        const member = voiceState.member;
        if (!member || member.user.bot || !voiceState.channelId) continue;

        activeVoiceJoinMap.set(`${guild.id}:${member.id}`, {
          channelId: voiceState.channelId,
          joinedAt: Date.now(),
        });

        if (canEarnVoiceXP(voiceState)) {
          rankStore.startVoiceSession(
            guild.id,
            member.id,
            getRankProfile(member),
          );
        }
      }
    }
  } catch (error) {
    console.error("Voice XP recovery failed:", error);
  }

  try {
    await music?.restoreTwentyFourSeven();
  } catch (error) {
    console.error("Music 24/7 / Autoplay recovery failed:", error);
  }

  try {
    await registerCommands();
  } catch (error) {
    console.error("Command registration failed:", error);
  }
});

// ==========================================
// INTERACTIONS HANDLER
// ==========================================

client.on(Events.InteractionCreate, async (interaction) => {
  const ticketInteraction =
    /^(?:ticket|tickets)(?:[_:.-]|$)/i.test(
      String(interaction.customId || ""),
    ) ||
    (interaction.isChatInputCommand?.() &&
      /^(?:ticket|tickets)$/i.test(interaction.commandName));
  if (
    ticketInteraction &&
    interaction.guildId &&
    !dashboardSync.isTicketSystemEnabled(interaction.guildId)
  ) {
    return interaction.reply({
      content: "The ticket system is disabled for this server.",
      flags: MessageFlags.Ephemeral,
    });
  }

  // ========== TOP STATS (~st) ==========
  if (
    interaction.isButton() ||
    interaction.isStringSelectMenu() ||
    interaction.isModalSubmit()
  ) {
    try {
      if (
        await handleTopStatsInteraction(interaction, (member, days) =>
          buildStatsPayload(member, "overview", days, "main"),
        )
      ) {
        return;
      }
    } catch (error) {
      console.error("TopStats interaction failed:", error);
    }
  }
  // ========== AUDIO FILTER & SCHART DROPDOWNS ==========
  if (interaction.isStringSelectMenu()) {
    try {
      if (await handleStatsInteraction(interaction)) return;
    } catch (error) {
      console.error("Stats dropdown interaction failed:", error);
    }
    try {
      if (await handleFilterInteraction(interaction)) return;
    } catch (error) {
      console.error("Filter menu interaction failed:", error);
    }
  }

  if (interaction.isButton()) {
    // ========== STATS ACTIVITY CARD BUTTONS ==========
    try {
      if (await handleStatsInteraction(interaction)) return;
    } catch (error) {
      console.error("Stats interaction failed:", error);
    }
    // ========== INFORMATION BUTTONS (PING / SHARD / BOTINFO) ==========
    try {
      if (await handleInfoInteraction(interaction)) return;
    } catch (error) {
      console.error("Info interaction failed:", error);
    }

    // ========== MOD VOTE, SNIPE, AFK & EQUALIZER BUTTONS ==========
    try {
      if (await handleModInteraction(interaction)) return;
    } catch (error) {
      console.error("Mod vote interaction failed:", error);
    }
    try {
      if (await handleSnipeInteraction(interaction)) return;
    } catch (error) {
      console.error("Snipe interaction failed:", error);
    }
    try {
      if (await handleAfkInteraction(interaction)) return;
    } catch (error) {
      console.error("AFK interaction failed:", error);
    }
    try {
      if (await handleEqualizerInteraction(interaction)) return;
    } catch (error) {
      console.error("Equalizer interaction failed:", error);
    }

    // ========== USERINFO PERMISSIONS BUTTON ==========
    try {
      if (await handleUserInfoInteraction(interaction)) return;
    } catch (error) {
      console.error("UserInfo Permissions button failed:", error);
    }

    // ========== LEADERBOARD (~lb / .lb) ==========
    if (
      interaction.customId.startsWith("lb_prev:") ||
      interaction.customId.startsWith("lb_next:")
    ) {
      try {
        const [action, currentPageRaw, ownerId = ""] =
          interaction.customId.split(":");
        const currentPage = Math.max(1, Number(currentPageRaw) || 1);
        const targetPage =
          action === "lb_next" ? currentPage + 1 : currentPage - 1;
        await interaction.deferUpdate();
        const payload = await buildLeaderboardPayload(
          interaction.guild,
          targetPage,
          ownerId,
        );
        return await interaction.editReply({
          attachments: [],
          ...payload,
        });
      } catch (error) {
        console.error("Leaderboard pagination failed:", error);
        if (!interaction.replied && !interaction.deferred) {
          await interaction
            .reply({
              content: "❌ Leaderboard page load nahi ho saka.",
              flags: MessageFlags.Ephemeral,
            })
            .catch(() => {});
        }
        return;
      }
    }

    // ========== DICE (~dice) ==========
    try {
      if (await handleDiceInteraction(interaction)) return;
    } catch (error) {
      console.error("Dice interaction failed:", error);
    }

    // ========== MUSIC STATS (~musicstats) ==========
    try {
      if (await handleMusicStatsInteraction(interaction)) return;
    } catch (error) {
      console.error("MusicStats interaction failed:", error);
    }

    // ========== SOLO ANIMATED GAMES (~penalty / ~box) ==========
    try {
      if (await handleSoloGamesInteraction(interaction)) return;
    } catch (error) {
      console.error("SoloGames interaction failed:", error);
    }

    // ========== ECOTOP TEAM SYSTEM (~eteam) ==========
    try {
      if (await handleEcoTeamInteraction(interaction)) return;
    } catch (error) {
      console.error("EcoTeam interaction failed:", error);
    }

    // ========== TOWER (~tower) ==========
    try {
      if (await handleTowerInteraction(interaction)) return;
    } catch (error) {
      console.error("Tower interaction failed:", error);
    }

    // ========== CASINO (CRASH / LIMBO) ==========
    try {
      if (await handleCasinoInteraction(interaction)) return;
    } catch (error) {
      console.error("Casino interaction failed:", error);
    }

    // ========== BLACKJACK DUEL ==========
    try {
      if (await handleBlackjackInteraction(interaction)) return;
    } catch (error) {
      console.error("Blackjack interaction failed:", error);
    }

    // ========== GLASS BRIDGE ==========
    try {
      if (await handleGlassBridgeInteraction(interaction)) return;
    } catch (error) {
      console.error("GlassBridge interaction failed:", error);
    }

    // ========== GUESS BOX ==========
    try {
      if (await handleGuessBoxInteraction(interaction)) return;
    } catch (error) {
      console.error("GuessBox interaction failed:", error);
    }

    // ========== MOLES ==========
    try {
      if (await handleMolesInteraction(interaction)) return;
    } catch (error) {
      console.error("Moles interaction failed:", error);
    }

    // ========== RUSSIAN ROULETTE ==========
    try {
      if (await handleRussianRouletteInteraction(interaction)) return;
    } catch (error) {
      console.error("RussianRoulette interaction failed:", error);
    }

    // ========== TICTACTOE ==========
    try {
      if (await handleTicTacToeInteraction(interaction)) return;
    } catch (error) {
      console.error("TicTacToe interaction failed:", error);
    }

    // ========== MINES ==========
    try {
      if (await handleMinesInteraction(interaction)) return;
    } catch (error) {
      console.error("Mines button interaction failed:", error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Mines button failed.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
      return;
    }

    if (interaction.customId.startsWith("stats_")) {
      try {
        const parts = interaction.customId.split(":");
        const action = parts[0];
        const targetId = parts[1];
        const member = await interaction.guild.members
          .fetch(targetId)
          .catch(() => null);
        if (!member) {
          return interaction.reply({
            content: "❌ Member nahi mila.",
            flags: MessageFlags.Ephemeral,
          });
        }

        if (action === "stats_chart") {
          const days = Number(parts[2]) || 14;
          await interaction.deferUpdate();
          return interaction.editReply(
            await buildStatsPayload(member, "timeline", days, "main"),
          );
        }

        if (action === "stats_overview") {
          const days = Number(parts[2]) || 14;
          await interaction.deferUpdate();
          return interaction.editReply(
            await buildStatsPayload(member, "overview", days, "main"),
          );
        }

        if (action === "stats_refresh") {
          const days = Number(parts[2]) || 14;
          await interaction.deferUpdate();
          return interaction.editReply(
            await buildStatsPayload(member, "overview", days, "main"),
          );
        }

        if (action === "stats_refresh_tl") {
          const days = Number(parts[2]) || 14;
          await interaction.deferUpdate();
          return interaction.editReply(
            await buildStatsPayload(member, "timeline", days, "main"),
          );
        }

        if (action === "stats_clock") {
          const view = parts[2] === "14" || !parts[2] ? "overview" : parts[2];
          const resolvedView =
            interaction.message.attachments.first()?.name ===
            "Zenith-timeline.png"
              ? "timeline"
              : view;
          return interaction.update({
            components: [createTimeButtons(member.id, resolvedView)],
          });
        }

        if (action === "stats_back") {
          const view = parts[2] === "timeline" ? "timeline" : "overview";
          const row =
            view === "timeline"
              ? createTimelineButtons(member.id, 14)
              : createStatsButtons(member.id);
          return interaction.update({ components: [row] });
        }

        if (action === "stats_range") {
          const view = parts[2] === "timeline" ? "timeline" : "overview";
          const days = Number(parts[3]) || 14;
          await interaction.deferUpdate();
          return interaction.editReply(
            await buildStatsPayload(member, view, days, "time"),
          );
        }

        if (action === "stats_custom") {
          const view = parts[2] === "timeline" ? "timeline" : "overview";
          const modal = new ModalBuilder()
            .setCustomId(`stats_custom_modal:${member.id}:${view}`)
            .setTitle("Custom Time Range");
          const daysInput = new TextInputBuilder()
            .setCustomId("days_input")
            .setLabel("Enter number of days (1 - 365)")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("14")
            .setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(daysInput));
          return interaction.showModal(modal);
        }
      } catch (error) {
        console.error("Stats button interaction failed:", error);
        if (!interaction.replied && !interaction.deferred) {
          await interaction
            .reply({
              content: "❌ Stats button failed.",
              flags: MessageFlags.Ephemeral,
            })
            .catch(() => {});
        }
      }
      return;
    }

    try {
      if (await music?.handleInteraction(interaction)) return;
    } catch (error) {
      console.error("Music player interaction failed:", error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Music player control failed.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
      return;
    }
  }

  if (
    interaction.isModalSubmit() &&
    (interaction.customId.startsWith("sact_custom_modal:") ||
      interaction.customId.startsWith("sch_custom_modal:") ||
      interaction.customId.startsWith("schart_custom_modal:") ||
      interaction.customId.startsWith("sinv_custom_modal:") ||
      interaction.customId.startsWith("sserv_custom_modal") ||
      interaction.customId.startsWith("sstats_custom_modal:"))
  ) {
    try {
      if (await handleStatsInteraction(interaction)) return;
    } catch (error) {
      console.error("Stats activity modal failed:", error);
    }
    return;
  }

  if (
    interaction.isModalSubmit() &&
    interaction.customId === "info_shard_jump_modal"
  ) {
    try {
      if (await handleInfoInteraction(interaction)) return;
    } catch (error) {
      console.error("Info shard modal failed:", error);
    }
    return;
  }

  if (
    interaction.isModalSubmit() &&
    interaction.customId.startsWith("stats_custom_modal:")
  ) {
    try {
      const [, targetId, view] = interaction.customId.split(":");
      const rawDays = Number(
        interaction.fields.getTextInputValue("days_input").trim(),
      );
      if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
        return interaction.reply({
          content: "❌ 1 se 365 ke beech valid number dalein.",
          flags: MessageFlags.Ephemeral,
        });
      }
      const member = await interaction.guild.members
        .fetch(targetId)
        .catch(() => null);
      if (!member) {
        return interaction.reply({
          content: "❌ Member nahi mila.",
          flags: MessageFlags.Ephemeral,
        });
      }
      await interaction.deferUpdate();
      return interaction.editReply(
        await buildStatsPayload(
          member,
          view === "timeline" ? "timeline" : "overview",
          rawDays,
          "time",
        ),
      );
    } catch (error) {
      console.error("Stats custom range modal failed:", error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: "❌ Custom range apply nahi ho saka.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
      }
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;
  if (
    interaction.guildId &&
    !dashboardSync.isCommandEnabled(interaction.guildId, commandName)
  ) {
    return interaction.reply({
      content: "This command is disabled in this server.",
      flags: MessageFlags.Ephemeral,
    });
  }

  try {
    if (commandName === "ping") {
      return interaction.reply({
        content: `⚡ Pong! ${client.ws.ping}ms`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (commandName === "server") {
      const guild = interaction.guild;
      return interaction.reply({
        content:
          `**${guild.name}**\n` +
          `Members: ${guild.memberCount}\n` +
          `Owner: <@${guild.ownerId}>\n` +
          `Created: <t:${Math.floor(guild.createdTimestamp / 1000)}:R>`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (commandName === "userinfo") {
      const user = interaction.options.getUser("user") || interaction.user;
      return interaction.reply({
        content:
          `**User Information**\n` +
          `Username: ${user.tag}\n` +
          `ID: ${user.id}\n` +
          `Created: <t:${Math.floor(user.createdTimestamp / 1000)}:R>`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (commandName === "clear") {
      const amount = interaction.options.getInteger("amount");
      const messages = await interaction.channel.bulkDelete(amount, true);
      return interaction.reply({
        content: `✅ Deleted ${messages.size} messages.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (commandName === "kick") {
      const user = interaction.options.getUser("user");
      const reason =
        interaction.options.getString("reason") || "No reason provided";
      const member = await interaction.guild.members.fetch(user.id);
      if (!member.kickable) {
        return interaction.reply({
          content: "❌ This member cannot be kicked.",
          flags: MessageFlags.Ephemeral,
        });
      }
      await member.kick(reason);
      return interaction.reply({
        content: `✅ ${user.tag} has been kicked.\nReason: ${reason}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (commandName === "say") {
      const targetUser = interaction.options.getUser("user", true);
      const text = interaction.options.getString("message", true);
      const targetCh =
        interaction.options.getChannel("channel") || interaction.channel;
      if (!targetCh?.createWebhook) {
        return interaction.reply({
          content: "❌ I cannot use webhooks in that channel.",
          flags: MessageFlags.Ephemeral,
        });
      }
      const member = await interaction.guild.members
        .fetch(targetUser.id)
        .catch(() => null);
      const displayName =
        member?.displayName || targetUser.globalName || targetUser.username;
      const avatar = targetUser.displayAvatarURL({
        extension: "png",
        size: 256,
      });
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const webhook = await targetCh.createWebhook({
        name: displayName,
        avatar,
      });
      try {
        await webhook.send({ content: text, allowedMentions: { parse: [] } });
      } finally {
        await webhook.delete().catch(() => {});
      }
      return interaction.editReply({
        content: `✅ Message sent as **${displayName}** in <#${targetCh.id}>.`,
      });
    }

    if (commandName === "ban") {
      const user = interaction.options.getUser("user");
      const reason =
        interaction.options.getString("reason") || "No reason provided";
      const member = await interaction.guild.members.fetch(user.id);
      if (!member.bannable) {
        return interaction.reply({
          content: "❌ This member cannot be banned.",
          flags: MessageFlags.Ephemeral,
        });
      }
      await member.ban({ reason });
      return interaction.reply({
        content: `✅ ${user.tag} has been banned.\nReason: ${reason}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  } catch (error) {
    console.error(error);
    const reply = {
      content: "❌ Something went wrong while executing this command.",
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
  }
});

// ==========================================
// MESSAGE EVENTS
// ==========================================

client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
  if (!newMessage.guild || !newMessage.author) return;
  const sameCollection = (left, right) =>
    left?.size === right?.size &&
    [...(left?.keys?.() || [])].every((id) => right.has(id));
  if (
    !oldMessage.partial &&
    !newMessage.partial &&
    oldMessage.content === newMessage.content &&
    sameCollection(oldMessage.attachments, newMessage.attachments) &&
    sameCollection(oldMessage.stickers, newMessage.stickers)
  )
    return;
  try {
    await automod.handle(newMessage, true);
  } catch (error) {
    console.error("AutoMod message-edit handling failed:", error);
  }
});

client.on(Events.MessageDelete, (message) => {
  try {
    recordDeletedMessage(message);
  } catch (error) {
    console.error("Snipe message-delete tracking failed:", error);
  }
  automod.handleDelete(message).catch((error) => {
    console.error("AutoMod message-delete handling failed:", error);
  });
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || !message.author) return;
  const guildPrefix = getGuildPrefix(message.guild.id);

  const automodCommand = isAutomodCommand(message.content, guildPrefix);
  try {
    const handled = await automod.handle(message, false, guildPrefix);
    if (automodCommand || handled) return;
  } catch (error) {
    console.error("AutoMod message handling failed:", error);
    if (automodCommand) return;
  }

  if (message.author.bot || message.webhookId) return;

  // Record every non-bot message for ~st Top Statistics
  try {
    recordMessage(message.guild.id, message.channel.id, message.author.id);
  } catch {}

  const activePrefix = getActivePrefix(message.content, guildPrefix);
  translator.handleMessage(message, activePrefix);

  // ========== AFK CHECK (welcome back + mention notify) ==========
  try {
    await handleAfkMessage(message, activePrefix);
  } catch (error) {
    console.error("AFK check failed:", error);
  }

  try {
    const handledRequest = await handleMusicRequest(
      message,
      guildPrefix,
      music
        ? (requestMessage, options) =>
            music.handleMessage(requestMessage, options)
        : null,
    );
    if (handledRequest) return;
  } catch (error) {
    console.error("[Music Request] Request handling failed:", error);
    return message.reply(
      "Could not process this music request. Please try again.",
    );
  }

  if (!activePrefix) {
    try {
      const leveling = dashboardSync.getCachedGuildConfig(
        message.guild.id,
      )?.leveling;
      const excluded =
        leveling?.enabled === false ||
        leveling?.noXpChannels?.map(String).includes(message.channel.id) ||
        leveling?.noXpRoles?.some((roleId) =>
          message.member?.roles?.cache?.has(String(roleId)),
        );
      if (excluded) return;
      const beforeStats = rankStore.getUserStats(
        message.guild.id,
        message.author.id,
      );
      rankStore.recordTextMessage(
        message.guild.id,
        message.author.id,
        {
          username: message.member?.displayName || message.author.username,
          avatarURL: message.author.displayAvatarURL({
            extension: "png",
            size: 128,
          }),
        },
        message.content,
        Date.now(),
        {
          xpPerMessage: leveling?.xpPerMessage,
          cooldownSeconds: leveling?.cooldownSeconds,
        },
      );
      const afterStats = rankStore.getUserStats(
        message.guild.id,
        message.author.id,
      );
      if (afterStats.textLevel > beforeStats.textLevel) {
        void sendLevelUpAnnouncement(
          message.guild,
          message.member,
          message.channel,
          afterStats.textLevel,
          "Text",
        );
      }
    } catch (error) {
      console.error("Text XP tracking failed:", error);
    }
    return;
  }

  const args = message.content.slice(activePrefix.length).trim().split(/\s+/);
  const command = args.shift()?.toLowerCase();
  if (
    /^(?:ticket|tickets)$/i.test(command || "") &&
    !dashboardSync.isTicketSystemEnabled(message.guild.id)
  ) {
    return message.reply("The ticket system is disabled for this server.");
  }
  if (!dashboardSync.isCommandEnabled(message.guild.id, command)) return;

  // ========== GLOBAL COOLDOWN CHECK (3s -> 9s) ==========
  if (command) {
    const cdRemaining = checkGlobalCommandCooldown(message.author.id, command);
    if (cdRemaining > 0) {
      return message
        .reply(buildCooldownActivePayload(cdRemaining))
        .catch(() => null);
    }
  }

  // ========== HELP ==========
  if (command === "help" || command === "h" || command === "commands") {
    try {
      return await handleHelp(message, args, activePrefix);
    } catch (error) {
      console.error("Help command failed:", error);
      return message.reply("❌ Help menu load nahi ho saka.");
    }
  }
  // ========== ECOTOP TEAM SYSTEM (~eteam) ==========
  // ========== SOLO ANIMATED GAMES (NO TEAM, MIN $10) ==========
  if (command === "penalty" || command === "pen" || command === "football") {
    try {
      return await startSoloPenalty(message, args);
    } catch (error) {
      console.error("Solo Penalty error:", error);
      return message.reply("❌ Penalty game start nahi ho saka.");
    }
  }

  if (command === "box" || command === "mysterybox" || command === "mystery") {
    try {
      return await startSoloBox(message, args);
    } catch (error) {
      console.error("Solo Mystery Box error:", error);
      return message.reply("❌ Mystery Box start nahi ho saka.");
    }
  }

  if (command === "eteam" || command === "et" || command === "team") {
    try {
      return await handleEcoTeam(message, args, activePrefix);
    } catch (error) {
      console.error("EcoTeam error:", error);
      return message.reply("❌ EcoTeam command failed. Check the bot logs.");
    }
  }

  // ========== ECONOMY & THEME COMMANDS ==========
  try {
    if (await handleCommandDeffins(message, command, args)) return;
  } catch (error) {
    console.error("commandDeffins error:", error);
    return message.reply("❌ Command execute nahi ho saki.");
  }

  // ========== CASINO GAMES ==========
  if (command === "luckyspin" || command === "spin") {
    try {
      return await startLuckySpin(message, args);
    } catch (error) {
      console.error("LuckySpin command failed:", error);
      return message.reply("❌ Lucky Spin start nahi ho saka.");
    }
  }

  if (command === "dice") {
    try {
      return await startDice(message, args);
    } catch (error) {
      console.error("Dice command failed:", error);
      return message.reply("❌ Dice game start nahi ho saka.");
    }
  }

  if (command === "tower") {
    try {
      return await startTower(message, args);
    } catch (error) {
      console.error("Tower command failed:", error);
      return message.reply("❌ Tower game start nahi ho saka.");
    }
  }

  if (command === "crash") {
    try {
      return await startCrash(message, args);
    } catch (error) {
      console.error("Crash command failed:", error);
      return message.reply("❌ Crash game start nahi ho saki.");
    }
  }

  if (command === "limbo") {
    try {
      return await startLimbo(message, args);
    } catch (error) {
      console.error("Limbo command failed:", error);
      return message.reply("❌ Limbo game start nahi ho saki.");
    }
  }

  // ========== TICTACTOE ==========
  if (command === "tictactoe" || command === "ttt") {
    try {
      return await startTicTacToe(message, args);
    } catch (error) {
      console.error("TicTacToe command failed:", error);
      return message.reply("❌ Tic Tac Toe start nahi ho saka.");
    }
  }

  // ========== MINES ==========
  if (command === "mines") {
    try {
      return await startMines(message, args);
    } catch (error) {
      console.error("Mines command failed:", error);
      return message.reply("❌ Mines game start nahi ho saka.");
    }
  }

  // ========== MUSIC STATS (~musicstats) ==========
  if (command === "musicstats" || command === "mstats") {
    try {
      return await handleMusicStats(message);
    } catch (error) {
      console.error("MusicStats error:", error);
      return message.reply("❌ MusicStats card generate nahi ho saka.");
    }
  }

  // ========== TOP STATISTICS (~st) ==========
  if (command === "st" || command === "topstats" || command === "serverstats") {
    try {
      return await handleTopStats(message, args);
    } catch (error) {
      console.error("TopStats Card Error:", error);
      return message.reply("❌ Top Statistics card generate nahi ho saka.");
    }
  }

  // ========== PERSONAL STATS (~su) ==========
  if (command === "su") {
    try {
      const target = message.mentions.members.first() || message.member;
      return await message.reply(await buildStatsPayload(target));
    } catch (error) {
      console.error("Stats Card Error:", error);
      return message.reply("❌ Stats card generate nahi ho saka.");
    }
  }

  try {
    if (await music?.handleMessage(message, activePrefix)) return;
  } catch (error) {
    console.error("Music command dispatch failed:", error);
    return message.reply("❌ Music command failed. Check the bot logs.");
  }

  if (command === "wallpaper") {
    try {
      return await showWallpaperMenu(message);
    } catch (error) {
      console.error("Wallpaper command failed:", error);
      return message.reply("❌ Could not open the wallpaper gallery.");
    }
  }

  if (command === "leaderboard" || command === "lb") {
    try {
      const requestedPage = Math.max(1, Math.floor(Number(args[0]) || 1));
      const payload = await buildLeaderboardPayload(
        message.guild,
        requestedPage,
        message.author.id,
      );
      return await message.reply(payload);
    } catch (error) {
      console.error("Leaderboard Error:", error);
      return message.reply("❌ Leaderboard load nahi ho saka.");
    }
  }

  if (command === "rank") {
    try {
      const rawTarget = message.mentions.users.first() || message.author;
      const target = await message.client.users
        .fetch(rawTarget.id, { force: true })
        .catch(() => rawTarget);
      const targetMember =
        message.mentions.members.first() ||
        (target.id === message.author.id
          ? message.member
          : await message.guild.members.fetch(target.id).catch(() => null));
      const stats = rankStore.getUserStats(message.guild.id, target.id);
      let wallpaperPath = null;
      try {
        wallpaperPath = getSelectedWallpaperPath(target.id);
      } catch (error) {
        console.error(
          "Could not read wallpaper selection; using default background:",
          error,
        );
      }

      const image = await createRankCard({
        user: target,
        member: targetMember,
        wallpaperPath,
        textXP: stats.textXP,
        textRequiredXP: stats.textRequiredXP,
        textLevel: stats.textLevel,
        textMaxLevel: stats.textMaxLevel,
        textRank: stats.textRank,
        voiceXP: stats.voiceXP,
        voiceRequiredXP: stats.voiceRequiredXP,
        voiceLevel: stats.voiceLevel,
        voiceMaxLevel: stats.voiceMaxLevel,
        voiceRank: stats.voiceRank,
      });

      return message.reply({
        files: [{ attachment: image, name: "zenith-rank.png" }],
      });
    } catch (error) {
      console.error("Rank Command Error:", error);
      return message.reply("❌ Rank Card generation failed.");
    }
  }

  if (
    [
      "resetlevel",
      "resetlvl",
      "restartlevel",
      "restartlvl",
      "resetxp",
    ].includes(command)
  ) {
    const isGuildOwner = message.author.id === message.guild.ownerId;
    const isAdministrator = message.member?.permissions?.has(
      PermissionFlagsBits.Administrator,
    );
    if (!isGuildOwner && !isAdministrator) {
      return message.reply(
        "❌ Only the server owner or an administrator can reset a member's XP.",
      );
    }

    const target = message.mentions.users.first();
    const targetMember =
      message.mentions.members.first() ||
      (target && message.guild.members.cache.get(target.id));
    if (!target || !targetMember || target.bot) {
      return message.reply(
        "Mention a non-bot server member whose XP should be reset.",
      );
    }

    const options = args.slice(1).map((value) => value.toLowerCase());
    const requestedScopes = options.filter((value) =>
      ["all", "text", "voice"].includes(value),
    );
    const scope = requestedScopes[0] || "all";
    const hasInvalidOptions = options.some(
      (value) =>
        value !== "confirm" && !["all", "text", "voice"].includes(value),
    );
    if (hasInvalidOptions || requestedScopes.length > 1) {
      return message.reply(
        `Use \`${activePrefix}resetlevel @user [all|text|voice] [confirm]\`.`,
      );
    }

    const confirmation = `${activePrefix}resetlevel <@${target.id}> ${scope} confirm`;
    if (!options.includes("confirm")) {
      return message.reply({
        content: `⚠️ This will reset **${scope} XP** for **${target.tag}**. Confirm by running \`${confirmation}\`.`,
        allowedMentions: { parse: [] },
      });
    }

    try {
      const reset = rankStore.resetUserXP(message.guild.id, target.id, scope);
      if (!reset) {
        return message.reply(`${target.tag} has no saved XP record to reset.`);
      }
      return message.reply(
        `✅ Reset **${scope} XP** for **${target.tag}**. Their rank now starts at Level 0.`,
      );
    } catch (error) {
      console.error("Level reset failed:", error);
      return message.reply("❌ Could not reset XP. Check the bot logs.");
    }
  }

  if (command === "ping") {
    return message.reply(`⚡ Pong! ${client.ws.ping}ms`);
  }
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  // ===== VC BAN ENFORCEMENT =====
  void handleVoiceBanStateUpdate(oldState, newState);
  // ===== AUTOPLAY AUTO-JOIN + BOT DISCONNECT HANDLER =====
  void music?.handleVoiceStateUpdate?.(oldState, newState);

  const member = newState.member || oldState.member;
  if (!member || member.user.bot) return;

  const guildId = newState.guild.id;
  const key = `${guildId}:${member.id}`;

  // Track exact voice channel seconds for ~st
  try {
    const prev = activeVoiceJoinMap.get(key);
    const oldCh = oldState.channelId;
    const newCh = newState.channelId;
    if (prev && (!newCh || oldCh !== newCh)) {
      const elapsedSec = Math.floor((Date.now() - prev.joinedAt) / 1000);
      if (elapsedSec > 0) {
        recordVoiceSeconds(guildId, prev.channelId, member.id, elapsedSec);
      }
      activeVoiceJoinMap.delete(key);
    }
    if (newCh && (!prev || oldCh !== newCh)) {
      activeVoiceJoinMap.set(key, { channelId: newCh, joinedAt: Date.now() });
    }
  } catch {}

  try {
    const profile = getRankProfile(member);
    const wasEligible = canEarnVoiceXP(oldState);
    const isEligible = canEarnVoiceXP(newState);

    if (!wasEligible && isEligible) {
      rankStore.startVoiceSession(guildId, member.id, profile);
    } else if (wasEligible && !isEligible) {
      const beforeVoice = rankStore.getUserStats(guildId, member.id);
      rankStore.endVoiceSession(guildId, member.id, profile);
      const afterVoice = rankStore.getUserStats(guildId, member.id);
      if (afterVoice.voiceLevel > beforeVoice.voiceLevel) {
        void sendLevelUpAnnouncement(
          newState.guild,
          member,
          null,
          afterVoice.voiceLevel,
          "Voice",
        );
      }
    }
  } catch (error) {
    console.error("Voice XP tracking failed:", error);
  }
});

client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  await handleNicklockMemberUpdate(oldMember, newMember).catch((error) => {
    console.error("Nicklock enforce failed:", error);
  });
});

client.once("ready", () => {
  void memberJoinQueue.start().catch((error) => {
    console.error("[MemberQueue] Could not restore the join journal:", error);
  });
});

client.on(Events.GuildMemberAdd, (member) => {
  const job = {
    id: `${member.guild.id}:${member.id}:${member.joinedTimestamp || Date.now()}`,
    guildId: member.guild.id,
    memberId: member.id,
  };
  void memberJoinQueue.enqueue(job).catch((error) => {
    console.error(`[MemberQueue] Could not queue member ${member.id}:`, error);
  });
});

client.on(Events.GuildMemberRemove, async (member) => {
  await sendLeave(member);
});

client.on(Events.Error, (error) => {
  console.error("Discord Client Error:", error);
});

process.on("unhandledRejection", (error) => {
  console.error("Unhandled Rejection:", error);
});

if (!TOKEN) {
  console.error("❌ DISCORD_TOKEN missing in .env");
  process.exit(1);
} else {
  process.once("SIGINT", () => {
    void stopServices("SIGINT", 0);
  });
  process.once("SIGTERM", () => {
    void stopServices("SIGTERM", 0);
  });

  async function startZenith() {
    try {
      if (
        !lavalinkHost ||
        !lavalinkPassword ||
        !Number.isInteger(lavalinkPort) ||
        lavalinkPort <= 0 ||
        lavalinkPort > 65535
      ) {
        throw new Error(
          "LAVALINK_HOST, LAVALINK_PASSWORD, or LAVALINK_PORT is missing or invalid.",
        );
      }

      console.log("Starting local Lavalink...");
      await startLavalink(lavalinkPort, lavalinkPassword, lavalinkSecure);
      console.log(`Lavalink is ready on port ${lavalinkPort}.`);
      initializeMusicConnection();
      console.log("Connecting Zenith to Discord...");
      setupAutorole(client);
      setupMedia(client);
      setupLevelUp(client);
      setupTempRole(client);
      setupCounting(client);
      setupSuggestions(client);
      setupAutoresponder(client);
      setupLogging(client);
      setupMusicRequestCleanup(client);
      dashboardWebhookServer = startDashboardWebhook(client, music);
      dashboardServer = await startDashboard(client, rankStore);
      await client.login(TOKEN);
    } catch (error) {
      if (!shutdownRequested) {
        console.error("Startup failed:", error);
        await stopServices("SIGTERM", 1);
      } else {
        await stopServices("SIGTERM", 0);
      }
    }
  }

  void startZenith();
}
