"use strict";

const http = require("node:http");
const crypto = require("node:crypto");
const dashboardSync = require("./dashboardSync");
const { sendDashboardMessage } = require("./dashboardMessages");
const automod = require("./automod");
const { applyCustomBotConfig } = require("./dashboardModules");
const ticketSystem = require("./ticketSystem");

const MAX_BODY_BYTES = 2 * 1024 * 1024;

function isAuthorized(request, secret) {
  const provided = Buffer.from(String(request.headers["x-zenith-secret"] || ""));
  const expected = Buffer.from(secret);
  return provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Webhook body exceeds the allowed size."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Webhook body must contain valid JSON."));
      }
    });
    request.on("error", reject);
  });
}

async function handleWebhook(client, body, music) {
  const guildId = String(body.guildId || "");
  const event = String(body.event || "");
  if (!/^\d{10,22}$/.test(guildId)) {
    throw new TypeError("Webhook guildId is invalid.");
  }
  if (event === "CONFIG_UPDATED") {
    const config = await dashboardSync.refreshGuild(guildId);
    if (!config) throw new Error("Dashboard config refresh returned no config.");
    if (config.automod) automod.setExternalConfig(guildId, config.automod);
    ticketSystem.syncTicketCounters(guildId, config);
    const payload =
      body.payload && typeof body.payload === "object" ? body.payload : {};
    const isCustomBotSave = payload.moduleName === "Custom Bot";
    const guild = client?.guilds?.cache?.get(guildId);
    if (isCustomBotSave && !guild) {
      throw new Error("Bot guild is not available to apply the saved profile.");
    }
    if (guild) {
      const botSettings = await applyCustomBotConfig(
        client,
        guild,
        config,
        { applyProfile: isCustomBotSave },
      );
      if (botSettings.failedFields.length > 0 && !isCustomBotSave) {
        for (const failure of botSettings.failedFields) {
          console.error(
            `[Dashboard] Could not apply ${failure.field} for guild ${guildId}: ${failure.error}`,
          );
        }
      }
      if (isCustomBotSave) {
        return { refreshed: true, customBotResult: botSettings };
      }
    }
    return { refreshed: true };
  }
  if (event === "TICKET_PANEL_SEND") {
    const payload = body.payload && typeof body.payload === "object"
      ? body.payload
      : {};
    const panelId = String(payload.panelId || "");
    const channelId = String(payload.channelId || "");
    if (!panelId || !/^\d{15,22}$/.test(channelId)) {
      throw new TypeError("Ticket panel and target channel are required.");
    }
    const config = await dashboardSync.refreshGuild(guildId);
    if (config?.tickets?.enabled !== true) {
      throw new Error("Ticket system is disabled or its latest settings are unavailable.");
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) throw new Error("The bot is not connected to this Discord server.");
    console.info(
      `[Ticket] stage=bot.send.request guild=${guildId} panel=${panelId} channel=${channelId}`,
    );
    const sent = await ticketSystem.sendTicketPanel(guild, panelId, channelId);
    if (!/^\d{15,22}$/.test(String(sent?.id || ""))) {
      throw new Error("Discord did not confirm the ticket panel with a real message ID.");
    }
    console.info(
      `[Ticket] stage=bot.send.confirmation guild=${guildId} panel=${panelId} channel=${channelId} message=${sent.id}`,
    );
    return { channelId, messageId: sent.id };
  }
  if (event === "SEND_EMBED" || event === "UPDATE_EMBED" || event === "TEST_DM_EMBED") {
    const record = body.payload && typeof body.payload === "object"
      ? body.payload
      : null;
    if (!record) throw new TypeError("Webhook message payload is missing.");
    if (event === "TEST_DM_EMBED") record.mode = "test-dm";
    if (event === "UPDATE_EMBED") record.mode = "update";
    const traceId = String(record.traceId || "untracked");
    console.info(
      `[MessageSend] stage=bot.handler trace=${traceId} event=${event} guild=${guildId} mode=${record.mode || "send"} channel=${record.channelId || "system"}`,
    );
    const sent = await sendDashboardMessage(client, guildId, record);
    if (!/^\d{15,22}$/.test(String(sent?.id || ""))) {
      throw new Error("Discord did not return a valid message ID.");
    }
    console.info(
      `[MessageSend] stage=bot.handler.confirmation trace=${traceId} guild=${guildId} message=${sent.id} result=delivered`,
    );
    return { messageId: sent.id };
  }
  if (event === "MUSIC_STATE") {
    if (typeof music?.getDashboardState !== "function") {
      throw new Error("The bot music service is not available.");
    }
    return { state: music.getDashboardState(guildId) };
  }
  if (event === "MUSIC_QUEUE_ADD") {
    const payload = body.payload && typeof body.payload === "object"
      ? body.payload
      : {};
    if (typeof music?.addDashboardTrack !== "function") {
      throw new Error("The bot music service is not available.");
    }
    const query = String(payload.query || "").trim();
    if (!query || query.length > 1000) {
      throw new TypeError("A music query between 1 and 1000 characters is required.");
    }
    const requester = payload.requester && typeof payload.requester === "object"
      ? payload.requester
      : {};
    const result = await music.addDashboardTrack(guildId, query, requester);
    return result;
  }
  if (event === "MUSIC_CONTROL") {
    const payload = body.payload && typeof body.payload === "object"
      ? body.payload
      : {};
    if (typeof music?.controlDashboard !== "function") {
      throw new Error("The bot music service is not available.");
    }
    const state = await music.controlDashboard(guildId, payload);
    return { state };
  }
  if (event === "PING") return { pong: true };
  throw new TypeError(`Unsupported dashboard webhook event: ${event}`);
}

function startDashboardWebhook(client, music) {
  const rawPort = String(process.env.BOT_WEBHOOK_PORT || "8787").trim();
  const secret = String(
    process.env.BOT_API_SECRET || process.env.DISCORD_TOKEN || "",
  );
  if (!rawPort) return null;
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("[Dashboard] Webhook listener disabled: BOT_WEBHOOK_PORT is invalid.");
    return null;
  }
  if (!secret) {
    console.error("[Dashboard] Webhook listener disabled: BOT_API_SECRET is unset.");
    return null;
  }

  const server = http.createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/api/dashboard/webhook") {
      response.writeHead(404).end();
      return;
    }
    if (!isAuthorized(request, secret)) {
      console.warn("[MessageSend] stage=bot.webhook.auth result=rejected");
      response.writeHead(401, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    try {
      const body = await readJson(request);
      if (
        ["SEND_EMBED", "UPDATE_EMBED", "TEST_DM_EMBED"].includes(
          String(body.event || ""),
        )
      ) {
        const record = body.payload && typeof body.payload === "object"
          ? body.payload
          : {};
        console.info(
          `[MessageSend] stage=bot.webhook.received trace=${String(record.traceId || "untracked")} event=${String(body.event)} guild=${String(body.guildId)}`,
        );
      }
      const result = await handleWebhook(client, body, music);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true, ...result }));
    } catch (error) {
      console.error("[Dashboard] Webhook event failed:", error);
      response.writeHead(400, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: error.message }));
    }
  });
  server.on("error", (error) => {
    console.error("[Dashboard] Webhook listener failed:", error);
  });
  server.listen(port, String(process.env.BOT_WEBHOOK_HOST || "127.0.0.1"), () => {
    console.log(`[Dashboard] Authenticated webhook listener is active on port ${port}.`);
  });
  return server;
}

module.exports = { handleWebhook, startDashboardWebhook };
