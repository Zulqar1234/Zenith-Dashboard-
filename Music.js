"use strict";

const fs = require("node:fs");
const {
  EmbedBuilder,
  PermissionsBitField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags,
} = require("discord.js");
const path = require("node:path");

let musicCard = null;
try {
  musicCard = require("./MusicCard");
} catch (err) {
  console.warn(
    "[Music] MusicCard.js load nahi hui, embed fallback use hoga:",
    err.message,
  );
}

let musicStats = null;
try {
  musicStats = require("./musicStats");
} catch (err) {
  console.warn(
    "[Music] musicStats.js load nahi hui, listening stats disable rahenge:",
    err.message,
  );
}

const {
  isJsonObject,
  readJsonSync,
  updateJsonSync,
} = require("./src/utils/jsonPersistence");

const queues = new Map();
const joiningPromises = new Map();
const MUSIC_DATA_FILE = path.join(__dirname, "data", "music.json");
const MUSIC_DATA_OPTIONS = { defaultValue: {}, validate: isJsonObject };
const LOCAL_AUDIO_DIRECTORY = path.join(__dirname, "audio");
const LOCAL_AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".m4a",
  ".ogg",
  ".opus",
  ".wav",
  ".flac",
]);
const MAX_SAVED_TRACKS = 50;
const MAX_HISTORY_TRACKS = 20;
const MAX_PREVIOUS_TRACKS = 20;
const MAX_RECENT_AUTOPLAY = 20;
const MAX_AUTOPLAY_FAILURES = 5;
const DEFAULT_AUTOPLAY_SEED = "trending hindi english hit songs";
let musicData = readJsonSync(MUSIC_DATA_FILE, MUSIC_DATA_OPTIONS);

const DEFAULT_VOLUME = 70;
const MAX_QUEUE = 500;
const LIVE_PROGRESS_INTERVAL_MS = 10000;
const SNITCH_COLOR = "#F97316";

const BTN_EMOJIS = {
  prev: "⏮️",
  pause: "⏸️",
  play: "▶️",
  stop: "⏹️",
  skip: "⏭️",
  loop: "🔁",
  loopTrack: "🔂",
  queue: "📋",
  fav: "💜",
  shuffle: "🔀",
  volumeMute: "🔇",
  volumeLow: "🔉",
  volumeHigh: "🔊",
  autoplay: "🎵",
};

function detectSource(trackOrInfo) {
  const info = trackOrInfo?.info || trackOrInfo || {};
  const s = String(
    trackOrInfo?.originSource || info.originSource || info.sourceName || "",
  ).toLowerCase();
  const u = String(
    trackOrInfo?.originUri || info.originUri || info.uri || "",
  ).toLowerCase();

  if (
    s.includes("spotify") ||
    u.includes("spotify.com") ||
    u.includes("spotify.link") ||
    u.includes("spotify:")
  ) {
    return { key: "spotify", label: "Spotify" };
  }
  if (s.includes("deezer") || u.includes("deezer.com")) {
    return { key: "deezer", label: "Deezer" };
  }
  if (
    s.includes("jiosaavn") ||
    s.includes("saavn") ||
    u.includes("jiosaavn.com") ||
    u.includes("saavn.com")
  ) {
    return { key: "jiosaavn", label: "JioSaavn" };
  }
  if (s.includes("soundcloud") || u.includes("soundcloud.com")) {
    return { key: "soundcloud", label: "SoundCloud" };
  }
  return { key: "youtube", label: "YouTube" };
}

function updateMusicData(update) {
  musicData = updateJsonSync(MUSIC_DATA_FILE, MUSIC_DATA_OPTIONS, (latest) => {
    update(latest);
    return latest;
  });
}

function isAdminOrOwner(member, guild) {
  if (!member || !guild) return false;
  if (member.id === guild.ownerId) return true;
  return Boolean(
    member.permissions?.has(PermissionsBitField.Flags.Administrator),
  );
}

function countHumansInChannel(channel) {
  if (!channel?.isVoiceBased?.() || !channel.members) return 0;
  let count = 0;
  for (const member of channel.members.values()) {
    if (!member.user?.bot) count++;
  }
  return count;
}

function normalizeTitleKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function createMusic(client, shoukaku) {
  function getAutoplayConfig(guildId) {
    return musicData?.autoplayConfig?.[guildId] || null;
  }

  function saveAutoplayConfig(guildId, settings) {
    updateMusicData((data) => {
      data.autoplayConfig ||= {};
      if (settings) data.autoplayConfig[guildId] = settings;
      else delete data.autoplayConfig[guildId];
    });
    musicData = readJsonSync(MUSIC_DATA_FILE, MUSIC_DATA_OPTIONS);
  }

  function getQueue(guildId) {
    if (!queues.has(guildId)) {
      const cfg = getAutoplayConfig(guildId);
      queues.set(guildId, {
        tracks: [],
        previousTracks: [],
        recentAutoplay: [],
        current: null,
        currentStarted: false,
        currentStartMs: null,
        player: null,
        textChannel: null,
        voiceChannel: null,
        joinedAt: null,
        loop: "off",
        autoplay: Boolean(cfg?.enabled),
        autoplayFailures: 0,
        autoplayRetryTimer: null,
        volume: DEFAULT_VOLUME,
        filter: "off",
        keepAlive: Boolean(musicData?.keepAlive?.[guildId] || cfg?.enabled),
        failedTrackEncoded: null,
        failureHandlingEncoded: null,
        advancePending: false,
        starting: false,
        playerMessage: null,
        skipPreviousPush: false,
        progressTimer: null,
        refreshing: false,
      });
    }

    return queues.get(guildId);
  }

  function statusPayload(
    { type = "error", title = "Notice", subtitle = "", meta = "" },
    { ephemeral = false } = {},
  ) {
    const colors = {
      error: "#F04747",
      warning: "#F59E0B",
      success: "#22C55E",
      info: "#8B5CF6",
    };
    const eb = new EmbedBuilder()
      .setColor(colors[type] || "#F04747")
      .setTitle(title)
      .setDescription([subtitle, meta].filter(Boolean).join("\n\n"));
    const payload = { embeds: [eb] };
    if (ephemeral) payload.flags = MessageFlags.Ephemeral;
    return payload;
  }

  function voiceRequiredPayload(
    subtitle = "You must be in a voice channel to use this command.",
    opts = {},
  ) {
    return statusPayload(
      { type: "error", title: "Voice Channel Required", subtitle },
      opts,
    );
  }

  function adminOnlyPayload(
    subtitle = "Only the Server Owner or an Administrator can use this.",
    opts = {},
  ) {
    return statusPayload(
      { type: "error", title: "Permission Denied", subtitle },
      opts,
    );
  }

  function stopProgressTimer(guildId) {
    const queue = queues.get(guildId);
    if (queue?.progressTimer) {
      clearInterval(queue.progressTimer);
      queue.progressTimer = null;
    }
  }

  function stopAutoplayRetry(guildId) {
    const queue = queues.get(guildId);
    if (queue?.autoplayRetryTimer) {
      clearTimeout(queue.autoplayRetryTimer);
      queue.autoplayRetryTimer = null;
    }
  }

  function scheduleAutoplayRetry(guildId, delayMs = 4000) {
    const queue = queues.get(guildId);
    if (!queue) return;
    stopAutoplayRetry(guildId);
    const cfg = getAutoplayConfig(guildId);
    if (!queue.autoplay && !cfg?.enabled) return;

    queue.autoplayRetryTimer = setTimeout(() => {
      const q = queues.get(guildId);
      if (!q) return;
      q.autoplayRetryTimer = null;
      const latestCfg = getAutoplayConfig(guildId);
      if ((!q.autoplay && !latestCfg?.enabled) || q.current || q.starting) {
        return;
      }
      if (!hasLiveConnection(guildId, q)) return;
      const guild = client.guilds.cache.get(guildId);
      const vc = q.voiceChannel
        ? guild?.channels.cache.get(q.voiceChannel)
        : null;
      if (!vc || countHumansInChannel(vc) === 0) return;
      void playNext(guildId);
    }, delayMs);

    if (typeof queue.autoplayRetryTimer.unref === "function") {
      queue.autoplayRetryTimer.unref();
    }
  }

  function rememberAutoplayTrack(queue, track) {
    if (!queue || !track) return;
    const info = getInfo(track);
    const entry = {
      encoded: track.encoded || "",
      uri: String(info.uri || track.originUri || ""),
      titleKey: normalizeTitleKey(info.title),
    };
    queue.recentAutoplay ||= [];
    queue.recentAutoplay.push(entry);
    if (queue.recentAutoplay.length > MAX_RECENT_AUTOPLAY) {
      queue.recentAutoplay.shift();
    }
  }

  function isRecentlyPlayed(queue, candidate) {
    const info = getInfo(candidate);
    const uri = String(info.uri || candidate.originUri || "");
    const titleKey = normalizeTitleKey(info.title);
    const list = queue?.recentAutoplay || [];
    return list.some(
      (item) =>
        (candidate.encoded && item.encoded === candidate.encoded) ||
        (uri && item.uri && item.uri === uri) ||
        (titleKey && item.titleKey && item.titleKey === titleKey),
    );
  }

  function flushListenStat(guildId, queue) {
    if (!queue?.current || !queue?.currentStartMs) return;
    const elapsedSec = Math.floor((Date.now() - queue.currentStartMs) / 1000);
    queue.currentStartMs = null;
    if (elapsedSec <= 0) return;

    const reqId = queue.current?.requester?.id;
    if (
      !reqId ||
      reqId === client.user?.id ||
      typeof musicStats?.recordMusicListen !== "function"
    ) {
      return;
    }

    const info = getInfo(queue.current);
    const src = detectSource(queue.current);
    try {
      musicStats.recordMusicListen(guildId, reqId, elapsedSec, {
        title: String(info.title || "Unknown Track"),
        author: String(info.author || "Unknown Artist"),
        source: src.key,
      });
    } catch (err) {
      console.warn(
        "[Music] Could not record musicStats listen time:",
        err.message,
      );
    }
  }

  function startProgressTimer(guildId) {
    stopProgressTimer(guildId);
    const queue = queues.get(guildId);
    if (!queue) return;

    queue.progressTimer = setInterval(() => {
      const q = queues.get(guildId);
      if (
        !q ||
        !q.current ||
        !q.currentStarted ||
        !q.player ||
        !q.playerMessage
      ) {
        stopProgressTimer(guildId);
        return;
      }
      if (q.player.paused || q.refreshing) return;
      void refreshNowPlaying(guildId);
    }, LIVE_PROGRESS_INTERVAL_MS);

    if (typeof queue.progressTimer.unref === "function") {
      queue.progressTimer.unref();
    }
  }

  function embed(title, description, color = SNITCH_COLOR) {
    return new EmbedBuilder()
      .setColor(color)
      .setTitle(title)
      .setDescription(description)
      .setTimestamp();
  }

  function snitchEmbed(
    title,
    description,
    authorUsername = null,
    color = SNITCH_COLOR,
  ) {
    const eb = new EmbedBuilder()
      .setColor(color)
      .setTitle(title)
      .setDescription(description)
      .setTimestamp();
    if (authorUsername) {
      eb.setFooter({ text: `Requested by ${authorUsername}` });
    }
    return eb;
  }

  function snitchNowPlayingEmbed(track, joinedAt) {
    const info = getInfo(track);
    const title = String(info.title || "Unknown Track");
    const author = String(info.author || "Unknown Artist");
    const src = detectSource(track);
    const displayUri = track?.originUri || info.originUri || info.uri;
    const linkLine = displayUri
      ? `[${title}](${displayUri}) from ${src.label}`
      : `**${title}** from ${src.label}`;
    const joinTimestamp = Math.floor((joinedAt || Date.now()) / 1000);

    return new EmbedBuilder()
      .setColor(SNITCH_COLOR)
      .setTitle("▶️ Now Playing")
      .setDescription(
        `${linkLine}\n\n` +
          `Artist: **${author}**\n\n` +
          `Join Date: <t:${joinTimestamp}:R>`,
      );
  }

  function formatTime(ms) {
    if (!Number.isFinite(ms)) return "LIVE";

    const total = Math.floor(ms / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  function getInfo(track) {
    return track?.info || track?.track?.info || {};
  }

  function getRequester(track) {
    return track?.requester?.tag || "Unknown";
  }

  function toSavedTrack(track) {
    const info = getInfo(track);
    const src = detectSource(track);
    return {
      encoded: track?.encoded,
      originSource: src.key,
      originUri: String(track?.originUri || info.originUri || info.uri || ""),
      info: {
        title: String(info.title || "Unknown Track"),
        author: String(info.author || "Unknown Artist"),
        length: Number(info.length) || 0,
        uri: String(info.uri || ""),
        artworkUrl: String(info.artworkUrl || ""),
        sourceName: src.key,
      },
    };
  }

  function getSavedTracks(collection, guildId, userId) {
    return musicData?.[collection]?.[guildId]?.[userId] || [];
  }

  function saveTrack(collection, guildId, userId, track, limit) {
    const saved = toSavedTrack(track);
    if (!saved.encoded) {
      throw new Error(
        "This track cannot be saved because Lavalink did not return an encoded track.",
      );
    }
    updateMusicData((data) => {
      data[collection] ||= {};
      data[collection][guildId] ||= {};
      const tracks = (data[collection][guildId][userId] ||= []);
      if (
        collection === "favorites" &&
        tracks.some((item) => item.encoded === saved.encoded)
      ) {
        return;
      }
      tracks.unshift({ ...saved, savedAt: Date.now() });
      data[collection][guildId][userId] = tracks.slice(0, limit);
    });
    musicData = readJsonSync(MUSIC_DATA_FILE, MUSIC_DATA_OPTIONS);
  }

  function saveKeepAlive(guildId, settings) {
    updateMusicData((data) => {
      data.keepAlive ||= {};
      if (settings) data.keepAlive[guildId] = settings;
      else delete data.keepAlive[guildId];
    });
    musicData = readJsonSync(MUSIC_DATA_FILE, MUSIC_DATA_OPTIONS);
  }

  function savedTrackForRequester(track, message) {
    return {
      encoded: track.encoded,
      info: track.info,
      originSource: track.originSource || track.info?.sourceName || "youtube",
      originUri: track.originUri || track.info?.uri || "",
      requester: { id: message.author.id, tag: message.author.tag },
    };
  }

  function hasLiveConnection(guildId, queue) {
    if (!queue?.player || !shoukaku) return false;
    const conn = shoukaku.connections?.get?.(guildId);
    const player = shoukaku.players?.get?.(guildId);
    if (conn && player) return true;
    return false;
  }

  async function assertDashboardVoiceAccess(guildId, queue, requester) {
    const requesterId = String(requester?.id || "");
    if (!/^\d{10,22}$/.test(requesterId)) {
      const error = new TypeError("A signed-in Discord member is required.");
      error.code = "MUSIC_REQUESTER_REQUIRED";
      throw error;
    }
    if (!hasLiveConnection(guildId, queue)) {
      const error = new Error("Zenith is not connected to a voice channel.");
      error.code = "MUSIC_PLAYER_UNAVAILABLE";
      throw error;
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      const error = new Error("Zenith is not in this Discord server.");
      error.code = "MUSIC_GUILD_UNAVAILABLE";
      throw error;
    }

    const voiceState = guild.voiceStates?.cache?.get(requesterId);
    let member =
      voiceState?.member || guild.members.cache.get(requesterId);
    if (!member) member = await guild.members.fetch(requesterId);
    const memberChannelId = voiceState?.channelId || member?.voice?.channelId;
    const botChannelId =
      queue.voiceChannel ||
      shoukaku.connections?.get?.(guildId)?.channelId;
    if (!botChannelId || memberChannelId !== botChannelId) {
      const error = new Error(
        "Join the same voice channel as Zenith before controlling music.",
      );
      error.code = "MUSIC_SAME_VOICE_CHANNEL_REQUIRED";
      throw error;
    }
  }

  function clearStalePlayer(guildId, queue) {
    if (!queue) return;
    stopProgressTimer(guildId);
    queue.player = null;
    queue.voiceChannel = null;
    queue.current = null;
    queue.currentStarted = false;
    queue.currentStartMs = null;
    queue.playerMessage = null;
    queue.joinedAt = null;
    queue.failedTrackEncoded = null;
    queue.failureHandlingEncoded = null;
    queue.advancePending = false;
    queue.starting = false;
    queue.skipPreviousPush = false;
  }

  function playerButtons(queue) {
    const paused = Boolean(queue?.player?.paused);
    const loopMode = queue?.loop || "off";
    const autoplayOn = Boolean(queue?.autoplay);
    const volume = Number(queue?.volume ?? DEFAULT_VOLUME);

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("zenith_music:prev")
        .setEmoji(BTN_EMOJIS.prev)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!queue?.previousTracks?.length),
      new ButtonBuilder()
        .setCustomId("zenith_music:pause")
        .setEmoji(paused ? BTN_EMOJIS.play : BTN_EMOJIS.pause)
        .setStyle(paused ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:stop")
        .setEmoji(BTN_EMOJIS.stop)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId("zenith_music:skip")
        .setEmoji(BTN_EMOJIS.skip)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:loop")
        .setEmoji(loopMode === "track" ? BTN_EMOJIS.loopTrack : BTN_EMOJIS.loop)
        .setStyle(
          loopMode === "off" ? ButtonStyle.Secondary : ButtonStyle.Success,
        ),
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("zenith_music:queue")
        .setEmoji(BTN_EMOJIS.queue)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:fav")
        .setEmoji(BTN_EMOJIS.fav)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:shuffle")
        .setEmoji(BTN_EMOJIS.shuffle)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:volume")
        .setEmoji(
          volume === 0
            ? BTN_EMOJIS.volumeMute
            : volume < 50
              ? BTN_EMOJIS.volumeLow
              : BTN_EMOJIS.volumeHigh,
        )
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("zenith_music:autoplay")
        .setEmoji(BTN_EMOJIS.autoplay)
        .setStyle(autoplayOn ? ButtonStyle.Success : ButtonStyle.Secondary),
    );

    return [row1, row2];
  }

  function mapTrackForCard(track) {
    const ti = getInfo(track);
    const src = detectSource(track);
    return {
      title: String(ti.title || "Unknown Track"),
      author: String(ti.author || "Unknown Artist"),
      duration: Number(ti.length) || 0,
      artworkURL: ti.artworkUrl || null,
      sourceKey: src.key,
      sourceName: src.key,
      uri: track?.originUri || ti.originUri || ti.uri || "",
      isStream: Boolean(ti.isStream),
    };
  }

  async function buildNowPlayingPayload(guildId, track) {
    const info = getInfo(track);
    const src = detectSource(track);
    const title = String(info.title || "Unknown Track");
    const author = String(info.author || "Unknown Artist");
    const queue = queues.get(guildId);
    const guild =
      queue?.textChannel?.guild || client.guilds.cache.get(guildId) || null;
    const isPaused = Boolean(queue?.player?.paused);
    const duration = Number(info.length) || 0;
    const rawPosition = Number(queue?.player?.position) || 0;
    const position =
      duration > 0 ? Math.max(0, Math.min(duration, rawPosition)) : rawPosition;
    const upNextTitle = queue?.tracks?.[0]
      ? String(getInfo(queue.tracks[0]).title || "Unknown")
      : queue?.autoplay
        ? "Autoplay (Non-Stop)"
        : "None";

    if (musicCard?.createNowPlayingCard && musicCard?.getTheme) {
      try {
        const themeName = musicCard.getTheme(guildId, "music");
        const upcoming = (queue?.tracks || []).slice(0, 5).map(mapTrackForCard);
        const buffer = await musicCard.createNowPlayingCard(
          {
            title,
            author,
            duration,
            position,
            artworkURL: info.artworkUrl || null,
            sourceKey: src.key,
            sourceName: src.key,
            uri: track?.originUri || info.originUri || info.uri || "",
            isStream: Boolean(info.isStream),
            paused: isPaused,
            volume: Number(queue?.volume ?? DEFAULT_VOLUME),
            loop: queue?.loop || "off",
            queueCount: (queue?.tracks || []).length,
            upNextTitle,
            guildName: guild?.name || "Zenith",
            guildIconURL:
              guild?.iconURL({ extension: "png", size: 128 }) || null,
            requester: getRequester(track),
            upcoming,
          },
          themeName,
        );

        const attachment = new AttachmentBuilder(buffer, {
          name: `np-${Date.now()}.png`,
        });

        return {
          files: [attachment],
          components: playerButtons(queue),
        };
      } catch (err) {
        console.error(
          "[Music] MusicCard now-playing render failed, falling back to embed:",
          err,
        );
      }
    }

    const displayUri = track?.originUri || info.originUri || info.uri;
    const description = [
      displayUri
        ? `[${title}](${displayUri}) from ${src.label}`
        : `**${title}**`,
      `👤 ${author}`,
      `⏱️ ${formatTime(position)} / ${formatTime(info.length)}`,
      `🙋 Requested by: ${getRequester(track)}`,
    ].join("\n");
    const payload = {
      embeds: [embed("🎵 Now Playing", description)],
      components: playerButtons(queue),
    };
    if (info.artworkUrl) payload.embeds[0].setThumbnail(info.artworkUrl);
    return payload;
  }

  async function buildQueuePayload(guildId, queue, requesterTag) {
    if (musicCard?.createQueueCard && musicCard?.getTheme && queue?.current) {
      try {
        const themeName = musicCard.getTheme(guildId, "queue");
        const buffer = await musicCard.createQueueCard(
          {
            current: mapTrackForCard(queue.current),
            upcoming: (queue.tracks || []).map(mapTrackForCard),
            requester: requesterTag || getRequester(queue.current),
            page: 0,
          },
          themeName,
        );
        const attachment = new AttachmentBuilder(buffer, {
          name: `queue-${Date.now()}.png`,
        });
        return { files: [attachment] };
      } catch (err) {
        console.error(
          "[Music] MusicCard queue render failed, falling back to embed:",
          err,
        );
      }
    }

    const current = getInfo(queue.current);
    const upcoming = queue.tracks.slice(0, 10).map((track, i) => {
      const info = getInfo(track);
      return `**${i + 1}.** ${info.title || "Unknown"} — ${formatTime(info.length)}`;
    });
    const description =
      `${
        queue.currentStarted
          ? `🎶 **Now Playing:** ${current.title || "Unknown"}`
          : `⏳ **Loading:** ${current.title || "Unknown"}`
      }\n\n` +
      (upcoming.length ? upcoming.join("\n") : "No upcoming tracks.") +
      `\n\n**Remaining:** ${queue.tracks.length}`;
    return { embeds: [embed("📋 Zenith Music Queue", description)] };
  }

  async function sendNowPlaying(guildId, track) {
    const queue = queues.get(guildId);
    const payload = await buildNowPlayingPayload(guildId, track);
    const sent = await send(guildId, payload);
    if (queue && sent) {
      queue.playerMessage = sent;
      startProgressTimer(guildId);
    }
  }

  async function refreshNowPlaying(guildId) {
    const queue = queues.get(guildId);
    if (!queue?.current || !queue?.playerMessage || queue.refreshing) return;
    queue.refreshing = true;
    try {
      const payload = await buildNowPlayingPayload(guildId, queue.current);
      await queue.playerMessage.edit({
        ...payload,
        embeds: payload.embeds || [],
        attachments: [],
      });
    } catch (error) {
      if (error?.code === 10008) {
        queue.playerMessage = null;
        stopProgressTimer(guildId);
      } else {
        console.warn(
          `[Music] Could not refresh now-playing card in guild ${guildId}:`,
          error.message,
        );
      }
    } finally {
      queue.refreshing = false;
    }
  }

  function recordHistory(guildId, track) {
    const requesterId = track?.requester?.id;
    if (!requesterId || requesterId === client.user?.id) return;
    saveTrack("history", guildId, requesterId, track, MAX_HISTORY_TRACKS);
  }

  async function send(guildId, message) {
    const queue = queues.get(guildId);

    if (queue?.textChannel) {
      return queue.textChannel.send(message).catch((error) => {
        console.error(
          `[Music] Could not send player message in guild ${guildId}:`,
          error,
        );
        return null;
      });
    }
    return null;
  }

  async function tryPlaybackFallback(guildId, failedTrack) {
    const queue = queues.get(guildId);
    const player = queue?.player;
    const source = detectSource(failedTrack);
    const info = getInfo(failedTrack);
    if (
      !queue ||
      !player?.node?.rest?.resolve ||
      source.key !== "youtube" ||
      !info.title
    ) {
      return false;
    }

    const query = `scsearch:${[info.title, info.author].filter(Boolean).join(" ")}`;
    try {
      const result = await player.node.rest.resolve(query);
      if (result?.loadType !== "search" || !Array.isArray(result.data)) {
        return false;
      }
      const candidate = result.data.find(
        (track) => track?.encoded && track.encoded !== failedTrack.encoded,
      );
      if (!candidate) return false;

      const fallbackTrack = {
        ...candidate,
        originSource: "soundcloud",
        originUri: candidate.info?.uri || "",
        requester: failedTrack.requester || null,
      };
      queue.current = fallbackTrack;
      queue.currentStarted = false;
      queue.currentStartMs = null;
      queue.failedTrackEncoded = null;
      await player.playTrack({ track: { encoded: fallbackTrack.encoded } });
      console.warn(
        `[Music] Switched unavailable YouTube track "${info.title}" to a SoundCloud result in guild ${guildId}.`,
      );
      return true;
    } catch (error) {
      console.warn(
        `[Music] SoundCloud fallback failed for "${info.title}" in guild ${guildId}:`,
        error.message,
      );
      return false;
    }
  }

  async function announceUnavailable(guildId, failedTrack) {
    const title = getInfo(failedTrack).title || "Unknown track";
    const src = detectSource(failedTrack);
    await send(
      guildId,
      statusPayload({
        type: "error",
        title: "Track Unavailable",
        subtitle: `Couldn't play ${title} from ${src.label}. Skipping to the next track.`,
      }),
    );
  }

  async function skipFailedTrack(guildId, event) {
    const queue = queues.get(guildId);
    if (!queue?.current) return;

    const eventTrack = event?.track;
    const failedEncoded =
      typeof eventTrack === "string" ? eventTrack : eventTrack?.encoded;
    if (failedEncoded && failedEncoded !== queue.current.encoded) return;
    if (queue.failedTrackEncoded === queue.current.encoded) return;
    if (queue.failureHandlingEncoded === queue.current.encoded) return;

    const failedTrack = queue.current;
    queue.failedTrackEncoded = failedTrack.encoded;
    queue.currentStarted = false;
    queue.currentStartMs = null;
    queue.failureHandlingEncoded = failedTrack.encoded;
    const title = getInfo(failedTrack).title || "Unknown track";
    const exceptionText = [
      event?.exception?.message,
      event?.exception?.causeStackTrace,
    ]
      .filter(Boolean)
      .join("\n");
    const exceptionMessage =
      exceptionText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) || "Source unavailable";
    console.warn(
      `[Music] Skipping failed track "${title}" in guild ${guildId}: ${exceptionMessage}`,
    );
    try {
      if (await tryPlaybackFallback(guildId, failedTrack)) return;
      queue.current = null;
      await announceUnavailable(guildId, failedTrack);
    } finally {
      if (queue.failureHandlingEncoded === failedTrack.encoded) {
        queue.failureHandlingEncoded = null;
      }
    }
    await playNext(guildId);
  }

  function bindPlayerEvents(player, guildId) {
    player.on("start", async (event) => {
      const queue = queues.get(guildId);
      const startedEncoded = event?.track?.encoded;
      if (
        !queue?.current ||
        !startedEncoded ||
        startedEncoded !== queue.current.encoded
      ) {
        return;
      }
      queue.currentStarted = true;
      queue.currentStartMs = Date.now();
      queue.autoplayFailures = 0;
      stopAutoplayRetry(guildId);
      rememberAutoplayTrack(queue, queue.current);

      const cfg = getAutoplayConfig(guildId);
      if (cfg?.enabled) {
        const info = getInfo(queue.current);
        saveAutoplayConfig(guildId, {
          ...cfg,
          lastTrack: {
            title: String(info.title || ""),
            author: String(info.author || ""),
          },
        });
      }

      try {
        recordHistory(guildId, queue.current);
      } catch (error) {
        console.error("[Music] Could not save listening history:", error);
      }

      const reqId = queue.current?.requester?.id;
      if (
        reqId &&
        reqId !== client.user?.id &&
        typeof musicStats?.recordMusicRequest === "function"
      ) {
        const info = getInfo(queue.current);
        const src = detectSource(queue.current);
        try {
          musicStats.recordMusicRequest(guildId, reqId, {
            title: String(info.title || "Unknown Track"),
            author: String(info.author || "Unknown Artist"),
            source: src.key,
          });
        } catch (err) {
          console.warn(
            "[Music] Could not record musicStats request:",
            err.message,
          );
        }
      }

      try {
        if (queue.playerMessage) {
          await refreshNowPlaying(guildId);
          startProgressTimer(guildId);
        } else {
          await sendNowPlaying(guildId, queue.current);
        }
      } catch (error) {
        console.error(
          `[Music] Could not send/update now-playing message in guild ${guildId}:`,
          error,
        );
      }
    });

    player.on("end", async (event) => {
      const queue = queues.get(guildId);
      const reason = String(event?.reason || "").toLowerCase();
      const failureInProgress =
        queue?.failureHandlingEncoded === queue?.current?.encoded;

      if (
        !failureInProgress &&
        (reason === "finished" || (reason === "stopped" && queue?.current))
      ) {
        flushListenStat(guildId, queue);
        queue.currentStarted = false;
        await playNext(guildId);
      } else if (reason === "loadfailed") {
        await skipFailedTrack(guildId, event);
      }
    });

    player.on("exception", async (event) => {
      await skipFailedTrack(guildId, event);
    });

    player.on("stuck", async () => {
      await send(
        guildId,
        statusPayload({
          type: "warning",
          title: "Track Stuck",
          subtitle: "Playback froze on this track. Skipping to the next song.",
        }),
      );
      const queue = queues.get(guildId);
      if (queue) {
        flushListenStat(guildId, queue);
        queue.current = null;
        queue.currentStarted = false;
      }
      await player.stopTrack().catch((error) => {
        console.error(
          `[Music] Could not stop stuck track in guild ${guildId}:`,
          error,
        );
      });
      await playNext(guildId);
    });

    player.on("closed", () => {
      stopProgressTimer(guildId);
      stopAutoplayRetry(guildId);
      const queue = queues.get(guildId);
      if (queue) {
        flushListenStat(guildId, queue);
        clearStalePlayer(guildId, queue);
      }
    });
  }

  async function pickAutoplayTrack(guildId, queue) {
    const player = queue?.player;
    if (!player?.node?.rest?.resolve) return null;

    const cfg = getAutoplayConfig(guildId);
    const refInfo = queue.current
      ? getInfo(queue.current)
      : queue.previousTracks?.length
        ? getInfo(queue.previousTracks[queue.previousTracks.length - 1])
        : cfg?.lastTrack || null;

    const queries = [];
    if (refInfo?.author && refInfo?.title) {
      queries.push(`${refInfo.author} ${refInfo.title} similar songs`);
      queries.push(`${refInfo.author} best songs`);
    } else if (refInfo?.title) {
      queries.push(`${refInfo.title} similar songs`);
    }
    if (cfg?.seedQuery) {
      queries.push(cfg.seedQuery);
    }
    queries.push(DEFAULT_AUTOPLAY_SEED);
    queries.push("top bollywood english pop songs mix");

    const uniqueQueries = [
      ...new Set(queries.map((q) => q.trim()).filter(Boolean)),
    ];

    for (const q of uniqueQueries) {
      try {
        const res = await player.node.rest.resolve(`ytsearch:${q}`);
        if (res?.loadType !== "search" || !Array.isArray(res.data)) continue;

        const candidates = res.data.filter((track) => {
          const ti = track?.info || {};
          if (!track?.encoded || ti.isStream) return false;
          const len = Number(ti.length) || 0;
          if (len > 0 && (len < 30000 || len > 720000)) return false;
          return !isRecentlyPlayed(queue, track);
        });

        if (candidates.length > 0) {
          const pickPool = candidates.slice(0, Math.min(5, candidates.length));
          const chosen = pickPool[Math.floor(Math.random() * pickPool.length)];
          return {
            encoded: chosen.encoded,
            info: chosen.info,
            originSource: "youtube",
            originUri: chosen.info?.uri || "",
            requester: {
              id: client.user?.id || null,
              tag: "Autoplay",
            },
          };
        }
      } catch (err) {
        console.warn(`[Music] Autoplay search failed for "${q}":`, err.message);
      }
    }

    return null;
  }

  async function playNext(guildId) {
    const queue = queues.get(guildId);

    if (!queue) return;
    if (!hasLiveConnection(guildId, queue)) {
      clearStalePlayer(guildId, queue);
      return;
    }
    if (queue.starting) {
      queue.advancePending = true;
      return;
    }

    queue.starting = true;
    let continueAfterFailure = false;

    try {
      if (queue.loop === "track" && queue.current) {
        queue.currentStarted = false;
        queue.currentStartMs = null;
        queue.failedTrackEncoded = null;
        await queue.player.playTrack({
          track: {
            encoded: queue.current.encoded,
          },
        });
        return;
      }

      if (queue.current && !queue.skipPreviousPush) {
        queue.previousTracks.push(queue.current);
        if (queue.previousTracks.length > MAX_PREVIOUS_TRACKS) {
          queue.previousTracks.shift();
        }
      }
      queue.skipPreviousPush = false;

      if (queue.loop === "queue" && queue.current) {
        queue.tracks.push(queue.current);
      }

      let next = queue.tracks.shift();
      const cfg = getAutoplayConfig(guildId);
      const autoplayActive = Boolean(queue.autoplay || cfg?.enabled);

      if (!next && autoplayActive) {
        next = await pickAutoplayTrack(guildId, queue);
        if (!next) {
          queue.autoplayFailures = (queue.autoplayFailures || 0) + 1;
          queue.current = null;
          queue.currentStarted = false;
          queue.currentStartMs = null;
          if (queue.autoplayFailures <= MAX_AUTOPLAY_FAILURES) {
            scheduleAutoplayRetry(
              guildId,
              Math.min(20000, queue.autoplayFailures * 4000),
            );
          } else {
            queue.autoplayFailures = 0;
            scheduleAutoplayRetry(guildId, 30000);
          }
          return;
        }
      }

      if (!next) {
        stopProgressTimer(guildId);
        queue.current = null;
        queue.currentStarted = false;
        queue.currentStartMs = null;
        queue.playerMessage = null;
        queue.failedTrackEncoded = null;
        queue.failureHandlingEncoded = null;
        queue.skipPreviousPush = false;
        await send(
          guildId,
          statusPayload({
            type: "info",
            title: "Queue Finished",
            subtitle: "The music queue has ended. Use ~play to add more songs.",
          }),
        );
        return;
      }

      queue.current = next;
      queue.currentStarted = false;
      queue.currentStartMs = null;
      queue.failedTrackEncoded = null;

      await queue.player.playTrack({
        track: {
          encoded: next.encoded,
        },
      });
    } catch (error) {
      console.error("[Music] Playback error:", error);
      const failedTrack = queue.current;
      if (failedTrack && (await tryPlaybackFallback(guildId, failedTrack))) {
        return;
      }
      if (failedTrack) {
        queue.current = null;
        queue.currentStarted = false;
        queue.currentStartMs = null;
        await announceUnavailable(guildId, failedTrack);
        continueAfterFailure = true;
      }
    } finally {
      queue.starting = false;
      if (queue.advancePending) {
        queue.advancePending = false;
        if (!queue.current) await playNext(guildId);
      }
    }
    if (continueAfterFailure) await playNext(guildId);
  }

  async function applyVolume(player, volume) {
    if (!player) return;
    if (typeof player.setGlobalVolume === "function") {
      await player.setGlobalVolume(volume).catch(() => {});
    } else if (typeof player.setVolume === "function") {
      await player.setVolume(volume).catch(() => {});
    }
  }

  async function joinChannelDirect(
    guild,
    voiceChannel,
    textChannel = null,
    { forceMove = false } = {},
  ) {
    if (!shoukaku) {
      throw new Error(
        "Lavalink is not configured. Set LAVALINK_HOST and LAVALINK_PASSWORD, then restart the bot.",
      );
    }
    if (!guild || !voiceChannel?.isVoiceBased?.()) {
      throw new Error("Invalid voice channel.");
    }

    const guildId = guild.id;
    if (joiningPromises.has(guildId)) {
      return joiningPromises.get(guildId);
    }

    const task = (async () => {
      const queue = getQueue(guildId);
      const permissions = voiceChannel.permissionsFor(client.user);

      if (
        !permissions?.has(PermissionsBitField.Flags.Connect) ||
        !permissions?.has(PermissionsBitField.Flags.Speak)
      ) {
        const permErr = new Error(
          `I need Connect and Speak permissions in #${voiceChannel.name}.`,
        );
        permErr.code = "MISSING_VC_PERMS";
        throw permErr;
      }

      if (queue.player && !hasLiveConnection(guildId, queue)) {
        clearStalePlayer(guildId, queue);
      }

      if (textChannel) {
        queue.textChannel = textChannel;
      }

      if (queue.player && queue.voiceChannel === voiceChannel.id) {
        return queue.player;
      }

      if (
        queue.player &&
        queue.voiceChannel &&
        queue.voiceChannel !== voiceChannel.id
      ) {
        const oldChannel = guild.channels.cache.get(queue.voiceChannel);
        const humansInOld = countHumansInChannel(oldChannel);
        if (!forceMove && humansInOld > 0) {
          const busyErr = new Error(
            `I am already playing in <#${queue.voiceChannel}>.`,
          );
          busyErr.code = "BUSY_ANOTHER_VC";
          throw busyErr;
        }
        stopProgressTimer(guildId);
        stopAutoplayRetry(guildId);
        await shoukaku.leaveVoiceChannel(guildId).catch(() => {});
        clearStalePlayer(guildId, queue);
      }

      const player = await shoukaku.joinVoiceChannel({
        guildId,
        channelId: voiceChannel.id,
        shardId: guild.shardId ?? 0,
        deaf: true,
        mute: false,
      });

      queue.player = player;
      queue.voiceChannel = voiceChannel.id;
      queue.joinedAt = Date.now();
      bindPlayerEvents(player, guildId);
      await applyVolume(player, queue.volume);

      return player;
    })();

    joiningPromises.set(guildId, task);
    try {
      return await task;
    } finally {
      joiningPromises.delete(guildId);
    }
  }

  async function connect(message, queue, opts = {}) {
    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel) {
      const err = new Error(
        "You must be in a voice channel to use this command.",
      );
      err.code = "NO_VC";
      throw err;
    }
    return joinChannelDirect(
      message.guild,
      voiceChannel,
      message.channel,
      opts,
    );
  }

  async function handleVoiceStateUpdate(oldState, newState) {
    try {
      const member = newState.member || oldState.member;
      const guild = newState.guild || oldState.guild;
      if (!member || !guild) return;

      const guildId = guild.id;
      const queue = getQueue(guildId);

      // Handle bot itself being disconnected or moved
      if (member.id === client.user?.id) {
        if (!newState.channelId) {
          stopProgressTimer(guildId);
          stopAutoplayRetry(guildId);
          flushListenStat(guildId, queue);
          clearStalePlayer(guildId, queue);
          return;
        }
        if (newState.channelId !== oldState.channelId) {
          queue.voiceChannel = newState.channelId;
        }
        return;
      }

      if (member.user?.bot) return;

      const cfg = getAutoplayConfig(guildId);
      if (!cfg?.enabled) return;

      const joinedNewChannel =
        Boolean(newState.channelId) &&
        newState.channelId !== oldState.channelId;
      if (!joinedNewChannel) return;

      const targetChannel =
        newState.channel || guild.channels.cache.get(newState.channelId);
      if (!targetChannel?.isVoiceBased?.()) return;
      if (targetChannel.id === guild.afkChannelId) return;

      const textChannel =
        queue.textChannel ||
        (cfg.textChannelId
          ? guild.channels.cache.get(cfg.textChannelId)
          : null) ||
        guild.systemChannel ||
        null;

      queue.autoplay = true;
      queue.keepAlive = true;

      if (!hasLiveConnection(guildId, queue)) {
        clearStalePlayer(guildId, queue);
      }

      await joinChannelDirect(guild, targetChannel, textChannel, {
        forceMove: false,
      });

      if (!queue.current && !queue.starting) {
        await playNext(guildId);
      }
    } catch (error) {
      if (
        error?.code !== "BUSY_ANOTHER_VC" &&
        error?.code !== "MISSING_VC_PERMS"
      ) {
        console.error("[Music] Autoplay VoiceStateUpdate failed:", error);
      }
    }
  }

  async function restoreTwentyFourSeven() {
    if (!shoukaku) return;
    const savedKeepAlive = musicData?.keepAlive || {};
    const savedAutoplay = musicData?.autoplayConfig || {};
    const guildIds = new Set([
      ...Object.keys(savedKeepAlive),
      ...Object.keys(savedAutoplay),
    ]);

    for (const guildId of guildIds) {
      try {
        const ka = savedKeepAlive[guildId];
        const ap = savedAutoplay[guildId];
        if (!ka && !ap?.enabled) continue;

        const guild = client.guilds.cache.get(guildId);
        if (!guild) continue;

        const vcId = ap?.voiceChannelId || ka?.voiceChannelId;
        const tcId = ap?.textChannelId || ka?.textChannelId;
        const voiceChannel = vcId ? guild.channels.cache.get(vcId) : null;
        const textChannel = tcId ? guild.channels.cache.get(tcId) : null;
        const queue = getQueue(guildId);

        queue.keepAlive = Boolean(ka || ap?.enabled);
        queue.autoplay = Boolean(ap?.enabled);
        if (textChannel) queue.textChannel = textChannel;

        if (!voiceChannel?.isVoiceBased?.()) {
          console.warn(
            `[Music] Saved voice channel missing for guild ${guildId}; waiting for member join.`,
          );
          continue;
        }

        if (hasLiveConnection(guildId, queue)) continue;

        await joinChannelDirect(guild, voiceChannel, textChannel, {
          forceMove: true,
        });
        console.log(
          `[Music] Restored voice connection for guild ${guildId} (autoplay=${queue.autoplay}).`,
        );

        if (
          queue.autoplay &&
          countHumansInChannel(voiceChannel) > 0 &&
          !queue.current
        ) {
          void playNext(guildId);
        }
      } catch (error) {
        console.error(
          `[Music] Could not restore voice connection for guild ${guildId}:`,
          error,
        );
      }
    }
  }

  async function expandShortUrl(rawUrl, targetRegex) {
    let url = rawUrl;
    let match = url.match(targetRegex);
    for (let i = 0; i < 5 && !match; i++) {
      const res = await fetch(url, {
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      const loc = res.headers.get("location");
      if (!loc) break;
      url = new URL(loc, url).toString();
      match = url.match(targetRegex);
    }
    return match ? { url, match } : null;
  }

  async function resolveDeezerUrl(rawUrl) {
    const idRegex =
      /deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist)\/(\d+)/i;
    const expanded = await expandShortUrl(rawUrl, idRegex);
    if (!expanded) return [];

    const type = expanded.match[1].toLowerCase();
    const id = expanded.match[2];
    const apiRes = await fetch(`https://api.deezer.com/${type}/${id}`);
    if (!apiRes.ok) return [];
    const data = await apiRes.json();

    if (type === "track" && data?.title) {
      return [
        {
          query: `${data.title} ${data.artist?.name || ""}`.trim(),
          originUri: data.link || expanded.url || rawUrl,
        },
      ];
    }

    const items = data?.tracks?.data || [];
    return items
      .slice(0, 20)
      .map((t) => ({
        query: `${t.title || ""} ${t.artist?.name || ""}`.trim(),
        originUri: t.link || expanded.url || rawUrl,
      }))
      .filter((x) => x.query);
  }

  async function resolveSpotifyUrl(rawUrl) {
    const idRegex =
      /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]+)/i;
    const expanded = await expandShortUrl(rawUrl, idRegex);
    if (!expanded) return [];

    const type = expanded.match[1].toLowerCase();
    const id = expanded.match[2];
    const canonicalUrl = `https://open.spotify.com/${type}/${id}`;

    const embedRes = await fetch(
      `https://open.spotify.com/embed/${type}/${id}`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
      },
    );
    if (embedRes.ok) {
      const html = await embedRes.text();
      const nextData = html.match(
        /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i,
      );
      if (nextData?.[1]) {
        const json = JSON.parse(nextData[1]);
        const entity = json?.props?.pageProps?.state?.data?.entity;
        if (entity) {
          if (type === "track") {
            const title = entity.title || entity.name || "";
            const artist =
              (entity.artists || [])
                .map((a) => a.name)
                .filter(Boolean)
                .join(" ") ||
              entity.subtitle ||
              "";
            const q = `${title} ${artist}`.trim();
            if (q) return [{ query: q, originUri: canonicalUrl }];
          }
          const list = entity.trackList || [];
          const queries = list
            .slice(0, 20)
            .map((t) => {
              const title = t.title || t.name || "";
              const artist =
                t.subtitle ||
                (t.artists || [])
                  .map((a) => a.name)
                  .filter(Boolean)
                  .join(" ");
              const uriId = String(t.uri || "").split(":")[2];
              return {
                query: `${title} ${artist}`.trim(),
                originUri: uriId
                  ? `https://open.spotify.com/track/${uriId}`
                  : canonicalUrl,
              };
            })
            .filter((x) => x.query);
          if (queries.length) return queries;
        }
      }
    }

    const oembedRes = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
    );
    if (oembedRes.ok) {
      const data = await oembedRes.json();
      if (data?.title) {
        return [{ query: String(data.title).trim(), originUri: canonicalUrl }];
      }
    }

    return [];
  }

  function resolveLocalAudioPath(query) {
    if (!/^local:/i.test(query)) return null;

    const requestedPath = String(query).slice("local:".length).trim();
    const invalidPath = () => {
      const error = new Error(
        "Local audio files must be inside the Zenith audio folder.",
      );
      error.code = "INVALID_LOCAL_AUDIO";
      return error;
    };
    if (!requestedPath) throw invalidPath();

    let root;
    let candidate;
    let isFile = false;
    try {
      root = fs.realpathSync(LOCAL_AUDIO_DIRECTORY);
      candidate = fs.realpathSync(path.resolve(root, requestedPath));
      isFile = fs.statSync(candidate).isFile();
    } catch {
      throw invalidPath();
    }

    const relative = path.relative(root, candidate);
    if (
      !relative ||
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative) ||
      !LOCAL_AUDIO_EXTENSIONS.has(path.extname(candidate).toLowerCase()) ||
      !isFile
    ) {
      throw invalidPath();
    }
    return candidate;
  }

  async function resolveTracks(query, player) {
    const raw = String(query || "").trim();
    if (!raw) return [];
    const localAudioPath = resolveLocalAudioPath(raw);
    if (localAudioPath) {
      const result = await player.node.rest.resolve(localAudioPath);
      if (result?.loadType === "error") {
        throw new Error(
          result.data?.message || "Local audio could not be loaded.",
        );
      }
      if (result?.loadType === "track" && result.data) {
        return [
          {
            ...result.data,
            originSource: "local",
            originUri: localAudioPath,
          },
        ];
      }
      if (result?.loadType === "playlist") {
        return (result.data?.tracks || []).map((track) => ({
          ...track,
          originSource: "local",
          originUri: localAudioPath,
        }));
      }
      return [];
    }

    const isYouTubeURL =
      /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(
        raw,
      );
    const isDeezerURL = /^https?:\/\/(?:www\.|m\.|link\.)?deezer\.com\//i.test(
      raw,
    );
    const isSpotifyURL =
      /^https?:\/\/(?:open\.spotify\.com|spotify\.link)\//i.test(raw);
    const isSoundCloudURL = /^https?:\/\/(?:www\.|m\.)?soundcloud\.com\//i.test(
      raw,
    );

    if (isDeezerURL || isSpotifyURL) {
      const sourceKey = isDeezerURL ? "deezer" : "spotify";
      let items = [];
      try {
        items = isDeezerURL
          ? await resolveDeezerUrl(raw)
          : await resolveSpotifyUrl(raw);
      } catch (err) {
        console.warn("[Music] Link resolve failed:", err.message);
        return [];
      }

      if (!items.length) return [];

      const resolved = [];
      for (const item of items) {
        const res = await player.node.rest.resolve(`ytsearch:${item.query}`);
        if (res?.loadType === "search" && res.data?.[0]) {
          resolved.push({
            ...res.data[0],
            originSource: sourceKey,
            originUri: item.originUri || raw,
          });
        }
      }
      return resolved;
    }

    const cleaned = raw.replace(/^(?:yt|youtube)(?:search)?:\s*/i, "").trim();
    const searchQuery =
      isYouTubeURL || isSoundCloudURL ? raw : `ytsearch:${cleaned}`;
    const originSource = isSoundCloudURL ? "soundcloud" : "youtube";

    const result = await player.node.rest.resolve(searchQuery);

    if (!result || result.loadType === "empty") return [];
    if (result.loadType === "error") {
      throw new Error(result.data?.message || "YouTube loading failed.");
    }

    const tag = (t) => ({
      ...t,
      originSource,
      originUri: t?.info?.uri || (isYouTubeURL || isSoundCloudURL ? raw : ""),
    });

    if (result.loadType === "playlist") {
      return (result.data.tracks || []).map(tag);
    }
    if (result.loadType === "track") {
      return result.data ? [tag(result.data)] : [];
    }
    if (result.loadType === "search") {
      return (result.data || []).slice(0, 1).map(tag);
    }

    return [];
  }

  async function replyConnectionError(message, error) {
    if (error?.code === "NO_VC") {
      return message.reply(voiceRequiredPayload());
    }
    if (error?.code === "MISSING_VC_PERMS") {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Missing Permissions",
          subtitle: error.message,
        }),
      );
    }
    if (error?.code === "BUSY_ANOTHER_VC") {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Same Voice Channel Required",
          subtitle: "Join the voice channel where Zenith is already playing.",
        }),
      );
    }
    return message.reply(
      statusPayload({
        type: "error",
        title: "Voice Connection Failed",
        subtitle: error?.message || "Could not connect to the voice channel.",
      }),
    );
  }

  async function ensureUserInVoice(
    message,
    queue,
    { allowMoveIfEmpty = false } = {},
  ) {
    const vc = message.member?.voice?.channel;
    if (!vc) {
      await message.reply(voiceRequiredPayload());
      return null;
    }

    if (queue.player && !hasLiveConnection(message.guild.id, queue)) {
      clearStalePlayer(message.guild.id, queue);
    }

    if (queue.player && queue.voiceChannel && queue.voiceChannel !== vc.id) {
      const oldChannel = message.guild.channels.cache.get(queue.voiceChannel);
      const humansInOld = countHumansInChannel(oldChannel);
      if (!allowMoveIfEmpty || humansInOld > 0) {
        await message.reply(
          statusPayload({
            type: "error",
            title: "Same Voice Channel Required",
            subtitle: `Join #${oldChannel?.name || "the active voice channel"} to control music.`,
          }),
        );
        return null;
      }
    }

    return vc;
  }

  async function addTrack(message, query) {
    const queue = getQueue(message.guild.id);

    if (queue.tracks.length >= MAX_QUEUE) {
      return message.reply(
        statusPayload({
          type: "warning",
          title: "Queue Limit Reached",
          subtitle: `The queue can hold up to ${MAX_QUEUE} songs.`,
        }),
      );
    }

    const vc = await ensureUserInVoice(message, queue, {
      allowMoveIfEmpty: true,
    });
    if (!vc) return null;

    queue.textChannel = message.channel;

    let player;
    try {
      player = await connect(message, queue);
    } catch (err) {
      return replyConnectionError(message, err);
    }

    let tracks;
    try {
      tracks = await resolveTracks(query, player);
    } catch (error) {
      if (error?.code === "INVALID_LOCAL_AUDIO") {
        return message.reply(
          statusPayload({
            type: "error",
            title: "Invalid Local Audio",
            subtitle:
              "Local audio files must be inside the Zenith audio folder.",
          }),
        );
      }
      throw error;
    }

    if (!tracks.length) {
      return message.reply(
        statusPayload({
          type: "error",
          title: "No Results Found",
          subtitle: "No tracks found on YouTube, Spotify, or Deezer.",
        }),
      );
    }

    const remaining = MAX_QUEUE - queue.tracks.length;

    const accepted = tracks.slice(0, remaining).map((track) => ({
      encoded: track.encoded,
      info: track.info,
      originSource: track.originSource || track.info?.sourceName || "youtube",
      originUri: track.originUri || track.info?.uri || "",
      requester: {
        id: message.author.id,
        tag: message.author.tag,
      },
    }));

    const wasPlaying = Boolean(queue.current || queue.starting);
    queue.tracks.push(...accepted);

    const first = getInfo(accepted[0]);
    const src = detectSource(accepted[0]);

    if (!wasPlaying) {
      await message.reply({
        embeds: [snitchNowPlayingEmbed(accepted[0], queue.joinedAt)],
      });
      await playNext(message.guild.id);
      return null;
    }

    await refreshNowPlaying(message.guild.id);

    return message.reply({
      embeds: [
        embed(
          accepted.length > 1 ? "📚 Playlist Added" : "🎵 Added to Queue",
          `**${first.title || "Unknown Track"}** (${src.label})\n` +
            `👤 Requested by: ${message.author}\n` +
            `📦 Added: ${accepted.length} track(s)\n` +
            `📋 Queue: ${queue.tracks.length} remaining`,
        ),
      ],
    });
  }

  async function addSavedTrack(message, savedTrack) {
    const queue = getQueue(message.guild.id);
    if (queue.tracks.length >= MAX_QUEUE) {
      return message.reply(
        statusPayload({
          type: "warning",
          title: "Queue Limit Reached",
          subtitle: `The queue can hold up to ${MAX_QUEUE} songs.`,
        }),
      );
    }

    const vc = await ensureUserInVoice(message, queue, {
      allowMoveIfEmpty: true,
    });
    if (!vc) return null;

    queue.textChannel = message.channel;
    try {
      await connect(message, queue);
    } catch (err) {
      return replyConnectionError(message, err);
    }
    const wasPlaying = Boolean(queue.current || queue.starting);
    const wrapped = savedTrackForRequester(savedTrack, message);
    queue.tracks.push(wrapped);
    if (!wasPlaying) {
      await message.reply({
        embeds: [snitchNowPlayingEmbed(wrapped, queue.joinedAt)],
      });
      await playNext(message.guild.id);
      return null;
    }
    await refreshNowPlaying(message.guild.id);
    return message.reply(
      statusPayload({
        type: "success",
        title: "Added to Queue",
        subtitle: `Queued ${getInfo(savedTrack).title || "Saved track"}.`,
      }),
    );
  }

  function savedTracksEmbed(title, tracks) {
    const lines = tracks
      .slice(0, 10)
      .map(
        (track, index) =>
          `**${index + 1}.** ${track.info?.title || "Unknown Track"} — ${track.info?.author || "Unknown Artist"}`,
      );
    return embed(
      title,
      lines.length ? lines.join("\n") : "No saved tracks yet.",
    );
  }

  async function handleVoiceModeration(message, command, args, prefix) {
    const target = message.mentions.members?.first();
    const commandPermissions = {
      vcmute: PermissionsBitField.Flags.MuteMembers,
      vcunmute: PermissionsBitField.Flags.MuteMembers,
      vcdeafen: PermissionsBitField.Flags.DeafenMembers,
      vcundeafen: PermissionsBitField.Flags.DeafenMembers,
      vcmove: PermissionsBitField.Flags.MoveMembers,
      vckick: PermissionsBitField.Flags.MoveMembers,
    };
    const requiredPermission = commandPermissions[command];
    if (!message.member.permissions.has(requiredPermission)) {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Permission Denied",
          subtitle: "You need the matching voice moderation permission.",
        }),
      );
    }
    if (!target || !target.voice.channel) {
      return message.reply(
        statusPayload({
          type: "warning",
          title: "Invalid Usage",
          subtitle: `Usage: ${prefix}${command} @member${command === "vcmove" ? " #voice-channel" : ""}`,
        }),
      );
    }
    const botMember = message.guild.members.me;
    if (
      !botMember?.permissions.has(requiredPermission) ||
      botMember.roles.highest.comparePositionTo(target.roles.highest) <= 0 ||
      target.id === message.guild.ownerId
    ) {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Cannot Moderate Member",
          subtitle:
            "I cannot moderate that member or lack the required permission.",
        }),
      );
    }
    if (
      message.member.id !== message.guild.ownerId &&
      message.member.roles.highest.comparePositionTo(target.roles.highest) <= 0
    ) {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Role Hierarchy Error",
          subtitle:
            "You cannot moderate a member with an equal or higher role.",
        }),
      );
    }

    if (command === "vcmute" || command === "vcunmute") {
      await target.voice.setMute(
        command === "vcmute",
        `Requested by ${message.author.tag}`,
      );
      return message.reply({
        embeds: [
          snitchEmbed(
            command === "vcmute" ? "Voice Muted" : "Voice Unmuted",
            `${target} was ${command === "vcmute" ? "server-muted" : "unmuted"}.`,
            message.author.username,
          ),
        ],
      });
    }
    if (command === "vcdeafen" || command === "vcundeafen") {
      await target.voice.setDeaf(
        command === "vcdeafen",
        `Requested by ${message.author.tag}`,
      );
      return message.reply({
        embeds: [
          snitchEmbed(
            command === "vcdeafen" ? "Voice Deafened" : "Voice Undeafened",
            `${target} was ${command === "vcdeafen" ? "server-deafened" : "undeafened"}.`,
            message.author.username,
          ),
        ],
      });
    }
    if (command === "vckick") {
      await target.voice.disconnect(`Requested by ${message.author.tag}`);
      return message.reply({
        embeds: [
          snitchEmbed(
            "Disconnected",
            `${target} was disconnected from voice.`,
            message.author.username,
          ),
        ],
      });
    }

    const channel = message.mentions.channels?.first();
    if (!channel?.isVoiceBased()) {
      return message.reply(
        statusPayload({
          type: "warning",
          title: "Invalid Usage",
          subtitle: `Usage: ${prefix}vcmove @member #voice-channel`,
        }),
      );
    }
    if (
      !channel.permissionsFor(botMember)?.has(PermissionsBitField.Flags.Connect)
    ) {
      return message.reply(
        statusPayload({
          type: "error",
          title: "Missing Permissions",
          subtitle: "I need Connect permission in the target voice channel.",
        }),
      );
    }
    await target.voice.setChannel(
      channel,
      `Requested by ${message.author.tag}`,
    );
    return message.reply({
      embeds: [
        snitchEmbed(
          "Moved",
          `Moved ${target} to ${channel}.`,
          message.author.username,
        ),
      ],
    });
  }

  async function stopPlayback(guildId, queue, { forceLeave = false } = {}) {
    stopProgressTimer(guildId);
    stopAutoplayRetry(guildId);
    flushListenStat(guildId, queue);
    queue.tracks = [];
    queue.previousTracks = [];
    queue.current = null;
    queue.currentStarted = false;
    queue.currentStartMs = null;
    queue.loop = "off";
    queue.playerMessage = null;
    queue.failedTrackEncoded = null;
    queue.failureHandlingEncoded = null;
    queue.advancePending = false;
    queue.skipPreviousPush = false;

    if (queue.player) {
      await queue.player.stopTrack().catch(() => {});
    }

    const cfg = getAutoplayConfig(guildId);
    const shouldStay = !forceLeave && (queue.keepAlive || cfg?.enabled);
    if (!shouldStay && queue.player) {
      await shoukaku.leaveVoiceChannel(guildId).catch(() => {});
      clearStalePlayer(guildId, queue);
    }
  }

  async function handleInteraction(interaction) {
    if (!interaction.isButton()) return false;
    if (!interaction.customId.startsWith("zenith_music:")) return false;

    const action = interaction.customId.split(":")[1];
    const queue = queues.get(interaction.guildId);

    if (!queue?.player || !queue?.current) {
      await interaction.reply(
        statusPayload(
          {
            type: "error",
            title: "Nothing Playing",
            subtitle: "There is no active music playing right now.",
          },
          { ephemeral: true },
        ),
      );
      return true;
    }

    if (action === "queue") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const payload = await buildQueuePayload(
        interaction.guildId,
        queue,
        interaction.user.tag,
      );
      await interaction.editReply(payload);
      return true;
    }

    if (action === "fav") {
      try {
        saveTrack(
          "favorites",
          interaction.guildId,
          interaction.user.id,
          queue.current,
          MAX_SAVED_TRACKS,
        );
        await interaction.reply(
          statusPayload(
            {
              type: "success",
              title: "Saved to Favorites",
              subtitle: `${getInfo(queue.current).title || "Track"} has been added to your favorites.`,
            },
            { ephemeral: true },
          ),
        );
      } catch (err) {
        await interaction.reply(
          statusPayload(
            {
              type: "error",
              title: "Save Failed",
              subtitle: err.message,
            },
            { ephemeral: true },
          ),
        );
      }
      return true;
    }

    const userVc = interaction.member?.voice?.channelId;
    if (!userVc) {
      await interaction.reply(
        voiceRequiredPayload(
          "You must be in a voice channel to use this button.",
          { ephemeral: true },
        ),
      );
      return true;
    }
    if (queue.voiceChannel && userVc !== queue.voiceChannel) {
      await interaction.reply(
        statusPayload(
          {
            type: "error",
            title: "Same Voice Channel Required",
            subtitle:
              "Join the same voice channel as Zenith to use player controls.",
          },
          { ephemeral: true },
        ),
      );
      return true;
    }

    if (action === "pause") {
      const nextPaused = !queue.player.paused;
      await queue.player.setPaused(nextPaused);
      await interaction.deferUpdate();
      await refreshNowPlaying(interaction.guildId);
      return true;
    }

    if (action === "prev") {
      if (!queue.previousTracks.length) {
        await interaction.reply(
          statusPayload(
            {
              type: "warning",
              title: "No Previous Track",
              subtitle: "There is no previous song in this session.",
            },
            { ephemeral: true },
          ),
        );
        return true;
      }
      await interaction.deferUpdate();
      const prev = queue.previousTracks.pop();
      if (queue.current) queue.tracks.unshift(queue.current);
      queue.tracks.unshift(prev);
      queue.skipPreviousPush = true;
      await queue.player.stopTrack();
      return true;
    }

    if (action === "skip") {
      await interaction.deferUpdate();
      await queue.player.stopTrack();
      return true;
    }

    if (action === "stop") {
      const cfg = getAutoplayConfig(interaction.guildId);
      if (
        cfg?.enabled &&
        !isAdminOrOwner(interaction.member, interaction.guild)
      ) {
        await interaction.reply(
          adminOnlyPayload(
            "Autoplay is locked ON. Only the Server Owner or an Admin can stop playback.",
            { ephemeral: true },
          ),
        );
        return true;
      }
      await stopPlayback(interaction.guildId, queue, { forceLeave: false });
      await interaction.reply(
        statusPayload({
          type: "info",
          title: "Playback Stopped",
          subtitle: "Stopped playback and cleared the queue.",
        }),
      );
      return true;
    }

    if (action === "loop") {
      const order = ["off", "track", "queue"];
      queue.loop = order[(order.indexOf(queue.loop) + 1) % order.length];
      await interaction.update({ components: playerButtons(queue) });
      await refreshNowPlaying(interaction.guildId);
      return true;
    }

    if (action === "shuffle") {
      if (queue.tracks.length < 2) {
        await interaction.reply(
          statusPayload(
            {
              type: "warning",
              title: "Not Enough Tracks",
              subtitle: "Add at least 2 upcoming songs in queue to shuffle.",
            },
            { ephemeral: true },
          ),
        );
        return true;
      }
      for (let i = queue.tracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue.tracks[i], queue.tracks[j]] = [queue.tracks[j], queue.tracks[i]];
      }
      await interaction.deferUpdate();
      await refreshNowPlaying(interaction.guildId);
      return true;
    }

    if (action === "volume") {
      const steps = [25, 50, 70, 100];
      const currentIdx = steps.indexOf(queue.volume);
      const nextVol = steps[(currentIdx + 1) % steps.length];
      queue.volume = nextVol;
      await applyVolume(queue.player, nextVol);
      await interaction.reply(
        statusPayload(
          {
            type: "info",
            title: "Volume Updated",
            subtitle: `Playback volume set to ${nextVol}%.`,
          },
          { ephemeral: true },
        ),
      );
      await refreshNowPlaying(interaction.guildId);
      return true;
    }

    if (action === "autoplay") {
      if (!isAdminOrOwner(interaction.member, interaction.guild)) {
        await interaction.reply(
          adminOnlyPayload(
            "Only the Server Owner or an Administrator can toggle Autoplay.",
            { ephemeral: true },
          ),
        );
        return true;
      }
      const existing = getAutoplayConfig(interaction.guildId);
      const nextOn = !queue.autoplay;
      queue.autoplay = nextOn;
      if (nextOn) {
        queue.keepAlive = true;
        saveAutoplayConfig(interaction.guildId, {
          enabled: true,
          voiceChannelId: queue.voiceChannel || userVc,
          textChannelId: interaction.channelId,
          seedQuery: existing?.seedQuery || DEFAULT_AUTOPLAY_SEED,
          lastTrack: existing?.lastTrack || null,
        });
      } else {
        stopAutoplayRetry(interaction.guildId);
        saveAutoplayConfig(interaction.guildId, null);
        queue.keepAlive = Boolean(musicData?.keepAlive?.[interaction.guildId]);
      }
      await interaction.update({ components: playerButtons(queue) });
      return true;
    }

    return false;
  }

  async function enableAutoplayCommand(message, queue, seedText) {
    const vc = await ensureUserInVoice(message, queue, {
      allowMoveIfEmpty: true,
    });
    if (!vc) return true;

    const existing = getAutoplayConfig(message.guild.id);
    const seedQuery = seedText || existing?.seedQuery || DEFAULT_AUTOPLAY_SEED;

    queue.textChannel = message.channel;
    queue.autoplay = true;
    queue.keepAlive = true;
    queue.autoplayFailures = 0;

    try {
      await joinChannelDirect(message.guild, vc, message.channel, {
        forceMove: true,
      });
    } catch (err) {
      queue.autoplay = Boolean(existing?.enabled);
      await replyConnectionError(message, err);
      return true;
    }

    saveAutoplayConfig(message.guild.id, {
      enabled: true,
      voiceChannelId: vc.id,
      textChannelId: message.channel.id,
      seedQuery,
      lastTrack: existing?.lastTrack || null,
    });

    await message.reply(
      statusPayload({
        type: "success",
        title: "Autoplay Enabled",
        subtitle: `Joined #${vc.name} — non-stop music is now active.`,
        meta: `Seed: ${seedQuery} • Locked to Owner/Admins`,
      }),
    );

    if (queue.playerMessage) {
      await refreshNowPlaying(message.guild.id);
    }

    if (!queue.current && !queue.starting) {
      await playNext(message.guild.id);
    }
    return true;
  }

  async function handleMessage(message, options = {}) {
    if (!message.guild || message.author.bot) return false;

    const prefixOverride =
      typeof options === "string" ? options : options?.prefix;
    const requestQuery =
      typeof options === "object" && options
        ? String(options.requestQuery || "").trim()
        : "";
    const defaultPrefix = String(
      prefixOverride || process.env.DEFAULT_PREFIX || "~",
    ).trim();
    const prefix = requestQuery
      ? defaultPrefix
      : [defaultPrefix, "~", "."].find((candidate) =>
          candidate ? message.content.startsWith(candidate) : false,
        ) || null;

    if (!prefix && !requestQuery) return false;

    const withoutPrefix = requestQuery
      ? `play ${requestQuery}`
      : message.content.slice(prefix.length).trim();
    const [rawCmd, ...args] = withoutPrefix.split(/\s+/);
    const command = String(rawCmd || "").toLowerCase();
    const queue = getQueue(message.guild.id);
    const username = message.author.username;

    if (command === "play" || command === "p") {
      const query = args.join(" ").trim();
      if (!query) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Song Required",
            subtitle: `Usage: ${prefix}play <song name or YouTube / Spotify / Deezer link>`,
          }),
        );
        return true;
      }
      await addTrack(message, query);
      return true;
    }

    if (command === "join" || command === "connect" || command === "j") {
      const vc = await ensureUserInVoice(message, queue, {
        allowMoveIfEmpty: true,
      });
      if (!vc) return true;
      try {
        await connect(message, queue);
      } catch (err) {
        await replyConnectionError(message, err);
        return true;
      }
      await message.reply(
        statusPayload({
          type: "success",
          title: "Joined Voice Channel",
          subtitle: `Connected to #${vc.name}. Use ${prefix}play to start listening.`,
        }),
      );
      return true;
    }

    if (command === "stop") {
      const cfg = getAutoplayConfig(message.guild.id);
      if (cfg?.enabled && !isAdminOrOwner(message.member, message.guild)) {
        await message.reply(
          adminOnlyPayload(
            `Autoplay is locked ON. Only the Server Owner or an Admin can stop it.`,
          ),
        );
        return true;
      }
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (!queue.player && !queue.current) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Nothing Playing",
            subtitle: "There is no active playback to stop.",
          }),
        );
        return true;
      }
      await stopPlayback(message.guild.id, queue);
      await message.reply(
        statusPayload({
          type: "info",
          title: "Playback Stopped",
          subtitle: "Stopped playback and cleared the queue.",
        }),
      );
      return true;
    }

    if (command === "leave" || command === "disconnect" || command === "dc") {
      const cfg = getAutoplayConfig(message.guild.id);
      if (
        (cfg?.enabled || queue.keepAlive) &&
        !isAdminOrOwner(message.member, message.guild)
      ) {
        await message.reply(
          adminOnlyPayload(
            "Only the Server Owner or an Admin can disconnect while 24/7 or Autoplay is ON.",
          ),
        );
        return true;
      }
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      queue.keepAlive = false;
      saveKeepAlive(message.guild.id, null);
      if (cfg?.enabled) {
        queue.autoplay = false;
        saveAutoplayConfig(message.guild.id, null);
      }
      await stopPlayback(message.guild.id, queue, { forceLeave: true });
      await message.reply(
        statusPayload({
          type: "info",
          title: "Disconnected",
          subtitle: "Left the voice channel.",
        }),
      );
      return true;
    }

    if (command === "autoplay" || command === "ap") {
      const sub = String(args[0] || "").toLowerCase();
      const cfg = getAutoplayConfig(message.guild.id);

      // Status is readable by everyone
      if (sub === "status") {
        const savedVc = cfg?.voiceChannelId
          ? message.guild.channels.cache.get(cfg.voiceChannelId)
          : null;
        await message.reply(
          statusPayload({
            type: cfg?.enabled ? "success" : "info",
            title: cfg?.enabled
              ? "Autoplay Status: ON"
              : "Autoplay Status: OFF",
            subtitle: cfg?.enabled
              ? `Active in #${savedVc?.name || "any VC"} — auto-joins when members enter.`
              : `Autoplay is disabled. Admins can run ${prefix}autoplay on inside a VC.`,
            meta: cfg?.enabled
              ? `Seed: ${cfg.seedQuery || DEFAULT_AUTOPLAY_SEED} • Locked to Owner/Admins`
              : "",
          }),
        );
        return true;
      }

      // Admin / Owner check for all modifications
      if (!isAdminOrOwner(message.member, message.guild)) {
        await message.reply(
          adminOnlyPayload(
            "Only the Server Owner or an Administrator can manage Autoplay.",
          ),
        );
        return true;
      }

      if (sub === "off" || sub === "disable") {
        queue.autoplay = false;
        stopAutoplayRetry(message.guild.id);
        saveAutoplayConfig(message.guild.id, null);
        queue.keepAlive = Boolean(musicData?.keepAlive?.[message.guild.id]);
        if (queue.playerMessage) await refreshNowPlaying(message.guild.id);
        await message.reply(
          statusPayload({
            type: "info",
            title: "Autoplay Disabled",
            subtitle: "Non-stop autoplay has been turned off.",
          }),
        );
        return true;
      }

      if (sub === "seed") {
        const seedText = args.slice(1).join(" ").trim();
        if (!seedText) {
          await message.reply(
            statusPayload({
              type: "warning",
              title: "Seed Required",
              subtitle: `Usage: ${prefix}autoplay seed <song name or genre>`,
            }),
          );
          return true;
        }
        saveAutoplayConfig(message.guild.id, {
          enabled: Boolean(cfg?.enabled),
          voiceChannelId:
            cfg?.voiceChannelId || message.member?.voice?.channelId || null,
          textChannelId: cfg?.textChannelId || message.channel.id,
          seedQuery: seedText,
          lastTrack: cfg?.lastTrack || null,
        });
        await message.reply(
          statusPayload({
            type: "success",
            title: "Autoplay Seed Updated",
            subtitle: `Next autoplay picks will follow: ${seedText}`,
          }),
        );
        return true;
      }

      if (sub === "on" || sub === "enable") {
        const seedText = args.slice(1).join(" ").trim();
        return enableAutoplayCommand(message, queue, seedText);
      }

      // Plain `~autoplay` toggle — matches Snitch!
      if (!cfg?.enabled) {
        return enableAutoplayCommand(message, queue, args.join(" ").trim());
      }

      queue.autoplay = false;
      stopAutoplayRetry(message.guild.id);
      saveAutoplayConfig(message.guild.id, null);
      queue.keepAlive = Boolean(musicData?.keepAlive?.[message.guild.id]);
      if (queue.playerMessage) await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "info",
          title: "Autoplay Disabled",
          subtitle: "Non-stop autoplay has been turned off.",
        }),
      );
      return true;
    }

    if (command === "skip" || command === "s" || command === "next") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (!queue.current || !queue.player) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Nothing Playing",
            subtitle: "There is no song to skip.",
          }),
        );
        return true;
      }
      const skippedTitle = getInfo(queue.current).title || "Current track";
      await queue.player.stopTrack();
      await message.reply({
        embeds: [
          snitchEmbed("Skipped", `Skipped **${skippedTitle}**.`, username),
        ],
      });
      return true;
    }

    if (command === "prev" || command === "previous" || command === "back") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (!queue.previousTracks.length || !queue.player) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "No Previous Track",
            subtitle: "There is no previous song in history.",
          }),
        );
        return true;
      }
      const prev = queue.previousTracks.pop();
      if (queue.current) queue.tracks.unshift(queue.current);
      queue.tracks.unshift(prev);
      queue.skipPreviousPush = true;
      await queue.player.stopTrack();
      await message.reply({
        embeds: [
          snitchEmbed(
            "Previous Track",
            `Playing **${getInfo(prev).title || "Previous track"}**.`,
            username,
          ),
        ],
      });
      return true;
    }

    if (command === "pause") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (!queue.current || !queue.player) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Nothing Playing",
            subtitle: "There is no song playing.",
          }),
        );
        return true;
      }
      await queue.player.setPaused(true);
      await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "info",
          title: "Paused",
          subtitle: "Playback has been paused.",
        }),
      );
      return true;
    }

    if (command === "resume" || command === "unpause") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (!queue.current || !queue.player) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Nothing Playing",
            subtitle: "There is no song playing.",
          }),
        );
        return true;
      }
      await queue.player.setPaused(false);
      await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "success",
          title: "Resumed",
          subtitle: "Playback has resumed.",
        }),
      );
      return true;
    }

    if (command === "loop" || command === "repeat") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      const modeArg = String(args[0] || "").toLowerCase();
      if (["off", "track", "queue"].includes(modeArg)) {
        queue.loop = modeArg;
      } else {
        const order = ["off", "track", "queue"];
        queue.loop = order[(order.indexOf(queue.loop) + 1) % order.length];
      }
      await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "info",
          title: "Loop Mode Updated",
          subtitle: `Loop mode is now set to ${queue.loop.toUpperCase()}.`,
        }),
      );
      return true;
    }

    if (command === "shuffle") {
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      if (queue.tracks.length < 2) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Not Enough Tracks",
            subtitle: "Need at least 2 upcoming songs in queue to shuffle.",
          }),
        );
        return true;
      }
      for (let i = queue.tracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue.tracks[i], queue.tracks[j]] = [queue.tracks[j], queue.tracks[i]];
      }
      await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "success",
          title: "Queue Shuffled",
          subtitle: `Shuffled ${queue.tracks.length} tracks in the queue.`,
        }),
      );
      return true;
    }

    if (command === "volume" || command === "vol") {
      if (!args[0]) {
        await message.reply(
          statusPayload({
            type: "info",
            title: "Volume",
            subtitle: `Current volume is ${queue.volume}%.`,
          }),
        );
        return true;
      }
      const vc = await ensureUserInVoice(message, queue);
      if (!vc) return true;
      const nextVol = Math.floor(Number(args[0]));
      if (!Number.isFinite(nextVol) || nextVol < 0 || nextVol > 150) {
        await message.reply(
          statusPayload({
            type: "error",
            title: "Invalid Volume",
            subtitle: `Usage: ${prefix}volume <0-150>`,
          }),
        );
        return true;
      }
      queue.volume = nextVol;
      await applyVolume(queue.player, nextVol);
      await refreshNowPlaying(message.guild.id);
      await message.reply(
        statusPayload({
          type: "success",
          title: "Volume Updated",
          subtitle: `Volume set to ${nextVol}%.`,
        }),
      );
      return true;
    }

    if (command === "queue" || command === "q") {
      if (!queue.current) {
        await message.reply(
          statusPayload({
            type: "info",
            title: "Queue Empty",
            subtitle: "No songs are currently playing.",
          }),
        );
        return true;
      }
      const payload = await buildQueuePayload(
        message.guild.id,
        queue,
        message.author.tag,
      );
      await message.reply(payload);
      return true;
    }

    if (command === "nowplaying" || command === "np") {
      if (!queue.current) {
        await message.reply(
          statusPayload({
            type: "info",
            title: "Nothing Playing",
            subtitle: "No song is currently playing.",
          }),
        );
        return true;
      }
      if (!queue.currentStarted) {
        await message.reply(
          statusPayload({
            type: "info",
            title: "⏳ Track Loading",
            subtitle: `${getInfo(queue.current).title || "The selected track"} is waiting for Lavalink to start playback.`,
          }),
        );
        return true;
      }
      const payload = await buildNowPlayingPayload(
        message.guild.id,
        queue.current,
      );
      await message.reply(payload);
      return true;
    }

    if (command === "fav" || command === "favorite" || command === "like") {
      if (!queue.current) {
        await message.reply(
          statusPayload({
            type: "warning",
            title: "Nothing Playing",
            subtitle: "No song is currently playing.",
          }),
        );
        return true;
      }
      saveTrack(
        "favorites",
        message.guild.id,
        message.author.id,
        queue.current,
        MAX_SAVED_TRACKS,
      );
      await message.reply(
        statusPayload({
          type: "success",
          title: "Saved to Favorites",
          subtitle: `Saved ${getInfo(queue.current).title || "Track"} to your favorites.`,
        }),
      );
      return true;
    }

    if (command === "favorites" || command === "favs") {
      const favs = getSavedTracks(
        "favorites",
        message.guild.id,
        message.author.id,
      );
      await message.reply({
        embeds: [savedTracksEmbed("💜 Your Favorites", favs)],
      });
      return true;
    }

    if (command === "history" || command === "recent") {
      const hist = getSavedTracks(
        "history",
        message.guild.id,
        message.author.id,
      );
      await message.reply({
        embeds: [savedTracksEmbed("🕒 Recently Played", hist)],
      });
      return true;
    }

    if (command === "247" || command === "24/7" || command === "stay") {
      if (!isAdminOrOwner(message.member, message.guild)) {
        await message.reply(
          adminOnlyPayload(
            "Only the Server Owner or an Administrator can toggle 24/7 mode.",
          ),
        );
        return true;
      }
      const nextState = !queue.keepAlive;
      if (nextState) {
        const vc = await ensureUserInVoice(message, queue, {
          allowMoveIfEmpty: true,
        });
        if (!vc) return true;
        queue.textChannel = message.channel;
        try {
          await connect(message, queue);
        } catch (err) {
          await replyConnectionError(message, err);
          return true;
        }
        queue.keepAlive = true;
        saveKeepAlive(message.guild.id, {
          voiceChannelId: vc.id,
          textChannelId: message.channel.id,
        });
        await message.reply(
          statusPayload({
            type: "success",
            title: "24/7 Mode Enabled",
            subtitle: `Zenith will stay connected in #${vc.name}.`,
          }),
        );
      } else {
        queue.keepAlive = false;
        saveKeepAlive(message.guild.id, null);
        await message.reply(
          statusPayload({
            type: "info",
            title: "24/7 Mode Disabled",
            subtitle: "24/7 mode has been turned off.",
          }),
        );
      }
      return true;
    }

    if (
      [
        "vcmute",
        "vcunmute",
        "vcdeafen",
        "vcundeafen",
        "vcmove",
        "vckick",
      ].includes(command)
    ) {
      await handleVoiceModeration(message, command, args, prefix);
      return true;
    }

    return false;
  }

  function toDashboardTrack(track) {
    const info = getInfo(track);
    const detectedSource = detectSource(track).label;
    const source = [
      "YouTube",
      "Spotify",
      "SoundCloud",
      "Deezer",
      "Apple Music",
    ].includes(detectedSource)
      ? detectedSource
      : "Stream";
    return {
      id: String(track?.encoded || info.identifier || info.uri || ""),
      title: String(info.title || "Unknown Track"),
      query: String(track?.originUri || info.originUri || info.uri || ""),
      source,
      durationSec: Math.max(0, Math.ceil((Number(info.length) || 0) / 1000)),
      requestedBy: getRequester(track),
      addedAt: "",
    };
  }

  function getDashboardState(guildId) {
    const queue = getQueue(guildId);
    const tracks = [
      ...(queue.current ? [queue.current] : []),
      ...queue.tracks,
    ];
    return {
      paused: Boolean(queue.player?.paused),
      loopMode: queue.loop || "off",
      currentIndex: 0,
      volume: Number(queue.volume ?? DEFAULT_VOLUME),
      queue: tracks.map(toDashboardTrack),
    };
  }

  async function addDashboardTrack(guildId, query, requester = {}) {
    const queue = getQueue(guildId);
    await assertDashboardVoiceAccess(guildId, queue, requester);
    if (queue.tracks.length >= MAX_QUEUE) {
      throw new Error(`The music queue can hold up to ${MAX_QUEUE} tracks.`);
    }

    const tracks = await resolveTracks(String(query || "").trim(), queue.player);
    if (!tracks.length) {
      throw new Error("No tracks were found for that query.");
    }
    const requesterId = String(requester.id || "");
    const requesterTag = String(requester.tag || "Dashboard user").slice(0, 100);
    const accepted = tracks.slice(0, MAX_QUEUE - queue.tracks.length).map(
      (track) => ({
        encoded: track.encoded,
        info: track.info,
        originSource: track.originSource || track.info?.sourceName || "youtube",
        originUri: track.originUri || track.info?.uri || "",
        requester: { id: requesterId, tag: requesterTag },
      }),
    );
    if (!accepted.length || accepted.some((track) => !track.encoded)) {
      throw new Error("The music service returned an invalid track.");
    }

    const wasPlaying = Boolean(queue.current || queue.starting);
    queue.tracks.push(...accepted);
    if (!wasPlaying) {
      await playNext(guildId);
    } else {
      await refreshNowPlaying(guildId);
    }
    return {
      state: getDashboardState(guildId),
      track: toDashboardTrack(accepted[0]),
    };
  }

  async function controlDashboard(guildId, payload = {}) {
    const queue = getQueue(guildId);
    const action = String(payload.action || "");
    if (
      ![
        "toggle-pause",
        "skip",
        "stop",
        "cycle-loop",
        "volume",
        "remove",
      ].includes(action)
    ) {
      throw new TypeError("Unsupported music control action.");
    }
    await assertDashboardVoiceAccess(guildId, queue, payload.requester);
    if (action === "toggle-pause") {
      if (!queue.player || !queue.current) {
        throw new Error("There is no active track to pause or resume.");
      }
      await queue.player.setPaused(!queue.player.paused);
      await refreshNowPlaying(guildId);
    } else if (action === "skip") {
      if (!queue.player || !queue.current) {
        throw new Error("There is no active track to skip.");
      }
      await queue.player.stopTrack();
    } else if (action === "stop") {
      await stopPlayback(guildId, queue);
    } else if (action === "cycle-loop") {
      const modes = ["off", "track", "queue"];
      const current = modes.indexOf(queue.loop);
      queue.loop = modes[(current + 1) % modes.length];
      await refreshNowPlaying(guildId);
    } else if (action === "volume") {
      if (!queue.player) throw new Error("There is no active player to change volume.");
      const volume = Math.max(
        0,
        Math.min(150, Math.round(Number(payload.volume))),
      );
      if (!Number.isFinite(volume)) throw new TypeError("Volume must be a number.");
      const setter =
        queue.player.setGlobalVolume || queue.player.setVolume;
      if (typeof setter !== "function") {
        throw new Error("The active player does not support volume control.");
      }
      await setter.call(queue.player, volume);
      queue.volume = volume;
      await refreshNowPlaying(guildId);
    } else if (action === "remove") {
      const trackId = String(payload.trackId || "");
      if (queue.current && toDashboardTrack(queue.current).id === trackId) {
        if (!queue.player) throw new Error("The current player is unavailable.");
        await queue.player.stopTrack();
      } else {
        const trackIndex = queue.tracks.findIndex(
          (track) => toDashboardTrack(track).id === trackId,
        );
        if (trackIndex < 0) throw new Error("The requested track is not in the queue.");
        queue.tracks.splice(trackIndex, 1);
        await refreshNowPlaying(guildId);
      }
    } else {
      throw new TypeError("Unsupported music control action.");
    }
    return getDashboardState(guildId);
  }

  return {
    queues,
    getQueue,
    connect,
    joinChannelDirect,
    resolveTracks,
    addTrack,
    addSavedTrack,
    playNext,
    refreshNowPlaying,
    restoreTwentyFourSeven,
    handleVoiceStateUpdate,
    handleVoiceModeration,
    handleInteraction,
    handleMessage,
    getSavedTracks,
    saveKeepAlive,
    savedTracksEmbed,
    buildQueuePayload,
    getDashboardState,
    addDashboardTrack,
    controlDashboard,
  };
}

module.exports = {
  createMusic,
};
