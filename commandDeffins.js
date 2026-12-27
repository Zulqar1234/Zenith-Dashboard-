"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  EmbedBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  MessageFlags,
  AttachmentBuilder,
  ChannelType,
} = require("discord.js");
const { createEcoTopCard } = require("./ecotopCard");
const { createPayCard, generateTxnId } = require("./payCard");

// ==========================================
// FILES
// ==========================================

const DATA_FILE = path.join(__dirname, "economy.json");
const COOLDOWN_FILE = path.join(__dirname, "cooldowns.json");
const BANK_FILE = path.join(__dirname, "bank.json");

const STARTING_BALANCE = 1000;

// Cooldowns
const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const WEEKLY_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const WORK_COOLDOWN_MS = 60 * 60 * 1000;

// Rewards
const DAILY_REWARD = 150;
const WEEKLY_REWARD = 1000;
const WORK_MIN_REWARD = 100;
const WORK_MAX_REWARD = 200;

const WORK_JOBS = [
  { title: "Detective", text: "You solved a mysterious case in the city." },
  { title: "Delivery Driver", text: "You delivered packages across the city." },
  { title: "Streamer", text: "You streamed for 3 hours and got donations." },
  { title: "Mechanic", text: "You fixed a gaming PC for a customer." },
  { title: "Editor", text: "You edited a YouTube video." },
  { title: "Designer", text: "You designed a server banner." },
  { title: "Moderator", text: "You moderated a busy chat." },
  { title: "Uber Driver", text: "You completed an Uber shift." },
];

// ==========================================
// JSON HELPERS
// ==========================================

function readJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error(
      `[commandDeffins] Failed to read ${path.basename(filePath)}:`,
      error,
    );
    return {};
  }
}

function writeJson(filePath, data) {
  try {
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch (error) {
    console.error(
      `[commandDeffins] Failed to save ${path.basename(filePath)}:`,
      error,
    );
  }
}

// ==========================================
// WALLET FUNCTIONS
// ==========================================

function ensureUser(store, userId) {
  const key = String(userId);
  if (typeof store[key] !== "number" || !Number.isFinite(store[key])) {
    store[key] = STARTING_BALANCE;
    writeJson(DATA_FILE, store);
  }
  return Math.max(0, Math.floor(store[key]));
}

function getBalance(userId) {
  const store = readJson(DATA_FILE);
  return ensureUser(store, userId);
}

function setBalance(userId, amount) {
  const store = readJson(DATA_FILE);
  const safe = Math.max(0, Math.floor(Number(amount) || 0));
  store[String(userId)] = safe;
  writeJson(DATA_FILE, store);
  return safe;
}

function addBalance(userId, amount) {
  const delta = Math.floor(Number(amount) || 0);
  const store = readJson(DATA_FILE);
  const current = ensureUser(store, userId);
  const next = Math.max(0, current + delta);
  store[String(userId)] = next;
  writeJson(DATA_FILE, store);
  return next;
}

function removeBalance(userId, amount) {
  const cost = Math.floor(Number(amount) || 0);
  if (cost < 0) return { ok: false, balance: getBalance(userId) };
  const store = readJson(DATA_FILE);
  const current = ensureUser(store, userId);
  if (current < cost) return { ok: false, balance: current };
  const next = current - cost;
  store[String(userId)] = next;
  writeJson(DATA_FILE, store);
  return { ok: true, balance: next };
}

// ==========================================
// BANK FUNCTIONS
// ==========================================

function ensureBankUser(userId) {
  const data = readJson(BANK_FILE);
  const key = String(userId);

  if (!data[key]) {
    data[key] = {
      balance: 0,
      accountNumber: String(
        Math.floor(900000000000 + Math.random() * 100000000000),
      ),
      createdAt: Date.now(),
      sent: 0,
      received: 0,
      sentTotal: 0,
      receivedTotal: 0,
      history: [],
    };
    writeJson(BANK_FILE, data);
  }
  return data[key];
}

function getBank(userId) {
  return ensureBankUser(userId);
}

function updateBank(userId, updater) {
  ensureBankUser(userId);
  const data = readJson(BANK_FILE);
  const key = String(userId);
  data[key] = updater(data[key]);
  writeJson(BANK_FILE, data);
  return data[key];
}

// ==========================================
// FORMAT HELPERS
// ==========================================

function formatExact(amount) {
  const num = Math.max(0, Math.floor(Number(amount) || 0));
  return `$${num.toLocaleString("en-US")}`;
}

function formatCompact(amount) {
  const num = Math.max(0, Math.floor(Number(amount) || 0));
  if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
  return `$${num.toLocaleString("en-US")}`;
}

function getRemainingMs(userId, action, cooldownMs) {
  const data = readJson(COOLDOWN_FILE);
  const last = Number(data[userId]?.[action] || 0);
  const expiresAt = last + cooldownMs;
  const remaining = expiresAt - Date.now();
  return remaining > 0 ? { remaining, expiresAt } : null;
}

function setCooldown(userId, action) {
  const data = readJson(COOLDOWN_FILE);
  if (!data[userId] || typeof data[userId] !== "object") data[userId] = {};
  data[userId][action] = Date.now();
  writeJson(COOLDOWN_FILE, data);
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function createRewardEmbed({ color, title, description, balance, avatarURL }) {
  const eb = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description)
    .setFooter({
      text: `Total Balance: ${formatExact(balance)} • Today at ${new Date().toLocaleTimeString(
        "en-US",
        {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        },
      )}`,
    });
  if (avatarURL) eb.setThumbnail(avatarURL);
  return eb;
}

// ==========================================
// COMMAND HANDLERS
// ==========================================

const COMMAND_HANDLERS = {
  async blackjack(message, args) {
    return handleBlackjackCommand(message, args);
  },
  async bj(message, args) {
    return handleBlackjackCommand(message, args);
  },
  async glassbridge(message, args) {
    return handleGlassBridgeCommand(message, args);
  },
  async gb(message, args) {
    return handleGlassBridgeCommand(message, args);
  },
  async squidbridge(message, args) {
    return handleGlassBridgeCommand(message, args);
  },

  async guessbox(message, args) {
    return startGuessBoxGame(message, args);
  },
  async gbx(message, args) {
    return startGuessBoxGame(message, args);
  },
  async mysterybox(message, args) {
    return startGuessBoxGame(message, args);
  },
  async box(message, args) {
    return startGuessBoxGame(message, args);
  },

  async luckyspin(message, args) {
    return startLuckySpinGame(message, args);
  },
  async spin(message, args) {
    return startLuckySpinGame(message, args);
  },
  async wheel(message, args) {
    return startLuckySpinGame(message, args);
  },

  async moles(message, args) {
    return startMolesGame(message, args);
  },
  async mole(message, args) {
    return startMolesGame(message, args);
  },
  async whackamole(message, args) {
    return startMolesGame(message, args);
  },
  async wam(message, args) {
    return startMolesGame(message, args);
  },

  async plinko(message, args) {
    return startPlinkoGame(message, args);
  },

  async russianroulette(message, args) {
    return startRussianRouletteGame(message, args);
  },
  async rr(message, args) {
    return startRussianRouletteGame(message, args);
  },
  async roulette2(message, args) {
    return startRussianRouletteGame(message, args);
  },
  async theme(message, args) {
    let musicCard;
    try {
      musicCard = require("./MusicCard");
    } catch (error) {
      console.error(
        "[commandDeffins] Could not load MusicCard.js:",
        error.message,
      );
      return message.reply(
        "❌ `MusicCard.js` load nahi ho saki. Check karein ke file `G:\\Zenith\\MusicCard.js` mein saved hai aur `npm i @napi-rs/canvas` install hai.",
      );
    }
    if (typeof musicCard.handleTheme !== "function") {
      return message.reply(
        "❌ `MusicCard.js` mein `handleTheme` function export nahi hai.",
      );
    }
    return musicCard.handleTheme(message, args);
  },

  async purge(message, args) {
    return handlePurgeCommand(message, args);
  },
  async clear(message, args) {
    return handlePurgeCommand(message, args);
  },

  async lock(message, args) {
    return handleChannelAction(message, args, "lock");
  },
  async unlock(message, args) {
    return handleChannelAction(message, args, "unlock");
  },
  async hide(message, args) {
    return handleChannelAction(message, args, "hide");
  },

  async bal(message, args) {
    return handleBalanceCommand(message, args);
  },
  async balance(message, args) {
    return handleBalanceCommand(message, args);
  },

  async daily(message) {
    const avatarURL = message.author.displayAvatarURL({
      extension: "png",
      size: 256,
    });
    const cd = getRemainingMs(message.author.id, "daily", DAILY_COOLDOWN_MS);
    if (cd) {
      const readyUnix = Math.floor(cd.expiresAt / 1000);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle("⏳ Daily Already Claimed")
            .setThumbnail(avatarURL)
            .setDescription(
              `You can claim your next daily reward <t:${readyUnix}:R>.`,
            )
            .setFooter({ text: `Requested by ${message.author.username}` })
            .setTimestamp(),
        ],
      });
    }

    const newBalance = addBalance(message.author.id, DAILY_REWARD);
    setCooldown(message.author.id, "daily");

    return message.reply({
      embeds: [
        createRewardEmbed({
          color: 0x22c55e,
          title: "📅 Daily Reward Claimed",
          description: `**Success!**\nYou claimed your daily reward of **${formatExact(DAILY_REWARD)}**!`,
          balance: newBalance,
          avatarURL,
        }),
      ],
    });
  },

  async weekly(message) {
    const avatarURL = message.author.displayAvatarURL({
      extension: "png",
      size: 256,
    });
    const cd = getRemainingMs(message.author.id, "weekly", WEEKLY_COOLDOWN_MS);
    if (cd) {
      const readyUnix = Math.floor(cd.expiresAt / 1000);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle("⏳ Weekly Already Claimed")
            .setThumbnail(avatarURL)
            .setDescription(
              `You can claim your next weekly reward <t:${readyUnix}:R>.`,
            )
            .setFooter({ text: `Requested by ${message.author.username}` })
            .setTimestamp(),
        ],
      });
    }

    const newBalance = addBalance(message.author.id, WEEKLY_REWARD);
    setCooldown(message.author.id, "weekly");

    return message.reply({
      embeds: [
        createRewardEmbed({
          color: 0xf59e0b,
          title: "🌟 Weekly Reward Claimed",
          description: `**Amazing!**\nYou claimed your weekly reward of **${formatExact(WEEKLY_REWARD)}**!`,
          balance: newBalance,
          avatarURL,
        }),
      ],
    });
  },

  async work(message) {
    const avatarURL = message.author.displayAvatarURL({
      extension: "png",
      size: 256,
    });
    const cd = getRemainingMs(message.author.id, "work", WORK_COOLDOWN_MS);
    if (cd) {
      const readyUnix = Math.floor(cd.expiresAt / 1000);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xef4444)
            .setTitle("⏳ You're Tired!")
            .setThumbnail(avatarURL)
            .setDescription(`You can work again <t:${readyUnix}:R>.`)
            .setFooter({ text: `Requested by ${message.author.username}` })
            .setTimestamp(),
        ],
      });
    }

    const reward = randomInt(WORK_MIN_REWARD, WORK_MAX_REWARD);
    const job = WORK_JOBS[Math.floor(Math.random() * WORK_JOBS.length)];
    const newBalance = addBalance(message.author.id, reward);
    setCooldown(message.author.id, "work");

    return message.reply({
      embeds: [
        createRewardEmbed({
          color: 0x3b82f6,
          title: "💼 Work Session Complete",
          description: `**${job.title}**\n${job.text}\n\nYou earned **${formatExact(reward)}** for your hard work!`,
          balance: newBalance,
          avatarURL,
        }),
      ],
    });
  },

  async ecotop(message) {
    const store = readJson(DATA_FILE);
    const sorted = Object.entries(store)
      .map(([id, balance]) => ({ id, balance: Number(balance) || 0 }))
      .filter((u) => u.balance > 0)
      .sort((a, b) => b.balance - a.balance);

    const topUsers = [];
    for (let i = 0; i < Math.min(10, sorted.length); i++) {
      const entry = sorted[i];
      let username = "Unknown";
      let avatarURL = null;
      try {
        const user = await message.client.users
          .fetch(entry.id)
          .catch(() => null);
        if (user) {
          username = user.username;
          avatarURL = user.displayAvatarURL({ extension: "png", size: 128 });
        }
      } catch {}
      topUsers.push({
        id: entry.id,
        username,
        avatarURL,
        balance: entry.balance,
      });
    }

    const requesterId = message.author.id;
    const requesterIndex = sorted.findIndex((u) => u.id === requesterId);
    const requesterRank =
      requesterIndex >= 0 ? requesterIndex + 1 : sorted.length + 1;

    const requester = {
      username: message.author.username,
      avatarURL: message.author.displayAvatarURL({
        extension: "png",
        size: 128,
      }),
      balance: getBalance(requesterId),
    };

    try {
      const buffer = await createEcoTopCard({
        topUsers,
        requester,
        requesterRank,
      });
      return message.reply({
        files: [{ attachment: buffer, name: "money-top.png" }],
      });
    } catch (error) {
      console.error("EcoTop card error:", error);
      return message.reply("❌ Money Top card generate nahi ho saka.");
    }
  },

  async deposit(message, args) {
    const amount = Math.floor(Number(args[0]));
    if (!amount || amount <= 0) {
      return message.reply("❌ Usage: `~deposit <amount>`");
    }

    const wallet = getBalance(message.author.id);
    if (wallet < amount) {
      return message.reply(
        `❌ Aapke wallet mein itne paise nahi hain.\nWallet: **${formatExact(wallet)}**`,
      );
    }

    removeBalance(message.author.id, amount);
    updateBank(message.author.id, (bank) => {
      bank.balance += amount;
      return bank;
    });

    const bank = getBank(message.author.id);

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle("🏦 Deposit Successful")
          .setDescription(
            `Aapne **${formatExact(amount)}** bank mein deposit kar diya!\n\n` +
              `**Wallet:** ${formatExact(getBalance(message.author.id))}\n` +
              `**Bank Balance:** ${formatExact(bank.balance)}`,
          )
          .setTimestamp(),
      ],
    });
  },

  async withdraw(message, args) {
    const amount = Math.floor(Number(args[0]));
    if (!amount || amount <= 0) {
      return message.reply("❌ Usage: `~withdraw <amount>`");
    }

    const bank = getBank(message.author.id);
    if (bank.balance < amount) {
      return message.reply(
        `❌ Bank mein itne paise nahi hain.\nBank Balance: **${formatExact(bank.balance)}**`,
      );
    }

    updateBank(message.author.id, (b) => {
      b.balance -= amount;
      return b;
    });
    addBalance(message.author.id, amount);

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x3b82f6)
          .setTitle("🏦 Withdraw Successful")
          .setDescription(
            `Aapne **${formatExact(amount)}** bank se nikal liye!\n\n` +
              `**Wallet:** ${formatExact(getBalance(message.author.id))}\n` +
              `**Bank Balance:** ${formatExact(getBank(message.author.id).balance)}`,
          )
          .setTimestamp(),
      ],
    });
  },

  async pay(message, args) {
    const target =
      message.mentions.users.first() ||
      (args[0] &&
        (await message.client.users
          .fetch(args[0].replace(/[<@!>]/g, ""))
          .catch(() => null)));

    const amountArg = message.mentions.users.first()
      ? args[1]
      : args[1] || args[0];
    const amount = Math.floor(Number(amountArg));

    if (!target || !amount || amount <= 0) {
      return message.reply("❌ Usage: `~pay @user <amount>`");
    }

    if (target.id === message.author.id) {
      return message.reply("❌ Khud ko pay nahi kar sakte.");
    }

    if (target.bot) {
      return message.reply("❌ Bot ko pay nahi kar sakte.");
    }

    const senderBank = getBank(message.author.id);

    if (senderBank.balance < amount) {
      return message.reply(
        `❌ Pehle bank mein paise deposit karo!\n` +
          `Bank Balance: **${formatExact(senderBank.balance)}**\n` +
          `Use: \`~deposit ${amount}\``,
      );
    }

    updateBank(message.author.id, (b) => {
      b.balance -= amount;
      b.sent += 1;
      b.sentTotal += amount;
      return b;
    });

    updateBank(target.id, (b) => {
      b.balance += amount;
      b.received += 1;
      b.receivedTotal += amount;
      return b;
    });

    const txnId = generateTxnId();
    const start = Date.now();

    try {
      const buffer = await createPayCard({
        amount,
        fromUsername: message.author.username,
        toUsername: target.username,
        txnId,
        seconds: ((Date.now() - start) / 1000 + Math.random() * 0.8).toFixed(2),
      });

      return message.reply({
        files: [{ attachment: buffer, name: "payment-receipt.png" }],
      });
    } catch (error) {
      console.error("Pay card error:", error);
      return message.reply(
        `✅ **${formatExact(amount)}** successfully paid to **${target.username}**\nTxn ID: \`${txnId}\``,
      );
    }
  },

  async deco(message, args) {
    return handleDecoCommand(message, args);
  },
  async decoration(message, args) {
    return handleDecoCommand(message, args);
  },
  async avatardeco(message, args) {
    return handleDecoCommand(message, args);
  },
  async userinfo(message, args) {
    return handleUserInfoCommand(message, args);
  },
  async ui(message, args) {
    return handleUserInfoCommand(message, args);
  },
  async translate(message, args) {
    return handleTranslateCommand(message, args);
  },
  async tr(message, args) {
    return handleTranslateCommand(message, args);
  },
  async patchnotes(message) {
    return handleChangelogsCommand(message);
  },
  async guildinfo(message) {
    return handleServerInfoCommand(message);
  },
  convert: async (message, args) =>
    handleConvertCommand(message, args, "convert"),
  currency: async (message, args) =>
    handleConvertCommand(message, args, "convert"),
  crypto: async (message, args) =>
    handleConvertCommand(message, args, "convert"),
  price: async (message, args) => handleConvertCommand(message, args, "price"),
  firstmsg: async (message, args) => handleFirstMsgCommand(message, args),
  fmsg: async (message, args) => handleFirstMsgCommand(message, args),
  fix: async (message, args) => handleFixPlayerCommand(message, args),
  math: async (message, args) => handleMathCommand(message, args),
  mcstats: async (message, args) => handleMcStatsCommand(message, args),
  mcstatus: async (message, args) => handleMcStatsCommand(message, args),
  mcs: async (message, args) => handleMcStatsCommand(message, args),
  nameplate: async (message, args) => handleNameplateCommand(message, args),
  plate: async (message, args) => handleNameplateCommand(message, args),
  notifications: async (message, args) =>
    handleNotificationsCommand(message, args),
  notification: async (message, args) =>
    handleNotificationsCommand(message, args),
  notifs: async (message, args) => handleNotificationsCommand(message, args),
  notif: async (message, args) => handleNotificationsCommand(message, args),
  say: async (message) =>
    message.reply("❌ This command can only be used as a slash command."),
  // Information (11 commands)
  reportbug: async (message, args) => handleReportBugCommand(message, args),
  bug: async (message, args) => handleReportBugCommand(message, args),
  reportuser: async (message, args) => handleReportUserCommand(message, args),
  report: async (message, args) => handleReportUserCommand(message, args),
  suggest: async (message, args) => handleSuggestCommand(message, args),
  invite: async (message) => handleInviteCommand(message),
  inv: async (message) => handleInviteCommand(message),
  add: async (message) => handleInviteCommand(message),
  lavalink: async (message) => handleLavalinkCommand(message),
  node: async (message) => handleLavalinkCommand(message),
  lavainfo: async (message) => handleLavalinkCommand(message),
  membercount: async (message) => handleMemberCountCommand(message),
  members: async (message) => handleMemberCountCommand(message),
  mc: async (message) => handleMemberCountCommand(message),
  ping: async (message) => handlePingCommand(message),
  latency: async (message) => handlePingCommand(message),
  pong: async (message) => handlePingCommand(message),
  shard: async (message) => handleShardCommand(message),
  shards: async (message) => handleShardCommand(message),
  shardinfo: async (message) => handleShardCommand(message),
  shardstats: async (message) => handleShardCommand(message),
  botinfo: async (message) => handleBotInfoCommand(message),
  info: async (message) => handleBotInfoCommand(message),
  about: async (message) => handleBotInfoCommand(message),
  stats: async (message) => handleBotInfoCommand(message),
  uptime: async (message) => handleUptimeCommand(message),
  up: async (message) => handleUptimeCommand(message),
  online: async (message) => handleUptimeCommand(message),
  async trans(message, args) {
    return handleTranslateCommand(message, args);
  },
  async whois(message, args) {
    return handleUserInfoCommand(message, args);
  },

  async equalizer(message) {
    return handleEqualizerCommand(message);
  },
  async eq(message) {
    return handleEqualizerCommand(message);
  },
  async customequal(message) {
    return handleEqualizerCommand(message);
  },
  async eqset(message) {
    return handleEqualizerCommand(message);
  },
  async afk(message, args) {
    return handleAfkCommand(message, args);
  },
  async away(message, args) {
    return handleAfkCommand(message, args);
  },
  async avatar(message, args) {
    return handleAvatarCommand(message, args);
  },
  async av(message, args) {
    return handleAvatarCommand(message, args);
  },
  async pfp(message, args) {
    return handleAvatarCommand(message, args);
  },
  async banner(message, args) {
    return handleBannerCommand(message, args);
  },
  async userbanner(message, args) {
    return handleBannerCommand(message, args);
  },
  async snipe(message, args) {
    return handleSnipeCommand(message, args);
  },
  async changelogs(message) {
    return handleChangelogsCommand(message);
  },
  async changelog(message) {
    return handleChangelogsCommand(message);
  },
  async updates(message) {
    return handleChangelogsCommand(message);
  },
  async serverinfo(message) {
    return handleServerInfoCommand(message);
  },
  async si(message) {
    return handleServerInfoCommand(message);
  },
  async roleinfo(message, args) {
    return handleRoleInfoCommand(message, args);
  },
  async ri(message, args) {
    return handleRoleInfoCommand(message, args);
  },
  async ban(message, args) {
    return handleBanCommand(message, args);
  },
  async unban(message, args) {
    return handleUnbanCommand(message, args);
  },
  async kick(message, args) {
    return handleKickCommand(message, args);
  },
  async mute(message, args) {
    return handleMuteCommand(message, args);
  },
  async timeout(message, args) {
    return handleMuteCommand(message, args);
  },
  async unmute(message, args) {
    return handleUnmuteCommand(message, args);
  },
  async untimeout(message, args) {
    return handleUnmuteCommand(message, args);
  },
  async warn(message, args) {
    return handleWarnCommand(message, args);
  },
  async modlogs(message, args) {
    return handleModLogsCommand(message, args);
  },
  async nicklock(message, args) {
    return handleNickLockCommand(message, args);
  },
  async nickunlock(message, args) {
    return handleNickUnlockCommand(message, args);
  },
  async voteban(message, args) {
    return handleVoteModCommand(message, args, "ban");
  },
  async votekick(message, args) {
    return handleVoteModCommand(message, args, "kick");
  },
  // MANAGEMENT
  async unhide(message, args) {
    return handleChannelAction(message, args, "unhide");
  },
  async channelcreate(message, args) {
    return handleChannelCreateCommand(message, args);
  },
  async cc(message, args) {
    return handleChannelCreateCommand(message, args);
  },
  async createchannel(message, args) {
    return handleChannelCreateCommand(message, args);
  },
  async channeldelete(message, args) {
    return handleChannelDeleteCommand(message, args);
  },
  async cd(message, args) {
    return handleChannelDeleteCommand(message, args);
  },
  async deletechannel(message, args) {
    return handleChannelDeleteCommand(message, args);
  },
  async channelrename(message, args) {
    return handleChannelRenameCommand(message, args);
  },
  async crename(message, args) {
    return handleChannelRenameCommand(message, args);
  },
  async renamechannel(message, args) {
    return handleChannelRenameCommand(message, args);
  },
  async nickname(message, args) {
    return handleNicknameCommand(message, args);
  },
  async nick(message, args) {
    return handleNicknameCommand(message, args);
  },
  async setnick(message, args) {
    return handleNicknameCommand(message, args);
  },
  async rolecreate(message, args) {
    return handleRoleCreateCommand(message, args);
  },
  async crole(message, args) {
    return handleRoleCreateCommand(message, args);
  },
  async createrole(message, args) {
    return handleRoleCreateCommand(message, args);
  },
  async roledelete(message, args) {
    return handleRoleDeleteCommand(message, args);
  },
  async rd(message, args) {
    return handleRoleDeleteCommand(message, args);
  },
  async deleterole(message, args) {
    return handleRoleDeleteCommand(message, args);
  },
  async rolegive(message, args) {
    return handleRoleMemberCommand(message, args, "give");
  },
  async rg(message, args) {
    return handleRoleMemberCommand(message, args, "give");
  },
  async addrole(message, args) {
    return handleRoleMemberCommand(message, args, "give");
  },
  async roleremove(message, args) {
    return handleRoleMemberCommand(message, args, "remove");
  },
  async rrem(message, args) {
    return handleRoleMemberCommand(message, args, "remove");
  },
  async removerole(message, args) {
    return handleRoleMemberCommand(message, args, "remove");
  },
  async rolerename(message, args) {
    return handleRoleRenameCommand(message, args);
  },
  async rrename(message, args) {
    return handleRoleRenameCommand(message, args);
  },
  async renamerole(message, args) {
    return handleRoleRenameCommand(message, args);
  },
  async api(message, args) {
    return handleApiCommand(message, args);
  },
  async emoji(message, args) {
    return handleEmojiCommand(message, args);
  },
  async event(message, args) {
    return handleEventCommand(message, args);
  },
  async tournament(message, args) {
    return handleEventCommand(message, args);
  },
  async events(message, args) {
    return handleEventCommand(message, args);
  },
  async sticker(message, args) {
    return handleStickerCommand(message, args);
  },
  // PLAYLISTS
  "create-playlist": async (message, args) =>
    handleCreatePlaylistCommand(message, args),
  async createplaylist(message, args) {
    return handleCreatePlaylistCommand(message, args);
  },
  async newplaylist(message, args) {
    return handleCreatePlaylistCommand(message, args);
  },
  "playlist-create": async (message, args) =>
    handleCreatePlaylistCommand(message, args),
  "create-pl": async (message, args) =>
    handleCreatePlaylistCommand(message, args),
  async playlists(message, args) {
    return handleListPlaylistsCommand(message, args);
  },
  async pl(message, args) {
    return handleListPlaylistsCommand(message, args);
  },
  async myplaylists(message, args) {
    return handleListPlaylistsCommand(message, args);
  },
  "list-playlists": async (message, args) =>
    handleListPlaylistsCommand(message, args),
  "edit-playlist": async (message, args) =>
    handleEditPlaylistCommand(message, args),
  "playlist-edit": async (message, args) =>
    handleEditPlaylistCommand(message, args),
  "rename-playlist": async (message, args) =>
    handleEditPlaylistCommand(message, args),
  "playlist-rename": async (message, args) =>
    handleEditPlaylistCommand(message, args),
  "delete-playlist": async (message, args) =>
    handleDeletePlaylistCommand(message, args),
  "playlist-delete": async (message, args) =>
    handleDeletePlaylistCommand(message, args),
  async removeplaylist(message, args) {
    return handleDeletePlaylistCommand(message, args);
  },
  "remove-playlist": async (message, args) =>
    handleDeletePlaylistCommand(message, args),
  "add-to-playlist": async (message, args) =>
    handleAddToPlaylistCommand(message, args),
  async add2pl(message, args) {
    return handleAddToPlaylistCommand(message, args);
  },
  "playlist-add": async (message, args) =>
    handleAddToPlaylistCommand(message, args),
  "pl-add": async (message, args) => handleAddToPlaylistCommand(message, args),
  "delete-from-playlist": async (message, args) =>
    handleDeleteFromPlaylistCommand(message, args),
  "remove-from-playlist": async (message, args) =>
    handleDeleteFromPlaylistCommand(message, args),
  "playlist-remove": async (message, args) =>
    handleDeleteFromPlaylistCommand(message, args),
  "move-tracks": async (message, args) =>
    handleMoveTracksCommand(message, args),
  "playlist-move": async (message, args) =>
    handleMoveTracksCommand(message, args),
  "move-track": async (message, args) => handleMoveTracksCommand(message, args),
  "move-in-playlist": async (message, args) =>
    handleMoveTracksCommand(message, args),
  "load-playlist": async (message, args) =>
    handleLoadPlaylistCommand(message, args),
  "playlist-load": async (message, args) =>
    handleLoadPlaylistCommand(message, args),
  "pl-load": async (message, args) => handleLoadPlaylistCommand(message, args),
  async playpl(message, args) {
    return handleLoadPlaylistCommand(message, args);
  },
  "play-playlist": async (message, args) =>
    handleLoadPlaylistCommand(message, args),
  // VOICE MODERATION
  vcban: async (message, args) => handleVcBanCommand(message, args),
  voiceban: async (message, args) => handleVcBanCommand(message, args),
  vcunban: async (message, args) => handleVcUnbanCommand(message, args),
  voiceunban: async (message, args) => handleVcUnbanCommand(message, args),
  vcdeafen: async (message, args) => handleVcDeafenCommand(message, args),
  vcundeafen: async (message, args) => handleVcUndeafenCommand(message, args),
  vcmute: async (message, args) => handleVcMuteCommand(message, args),
  vcunmute: async (message, args) => handleVcUnmuteCommand(message, args),
  vckick: async (message, args) => handleVcKickCommand(message, args),
  vcdisconnect: async (message, args) => handleVcKickCommand(message, args),
  vcmove: async (message, args) => handleVcMoveCommand(message, args, false),
  vcmoveall: async (message, args) => handleVcMoveCommand(message, args, true),
  // STATS TRACKER SUITE (11 commands; .schannel skipped for later)
  exportstats: async (message, args) => handleExportStatsCommand(message, args),
  statsexport: async (message, args) => handleExportStatsCommand(message, args),
  exportstat: async (message, args) => handleExportStatsCommand(message, args),
  importstats: async (message, args) => handleImportStatsCommand(message, args),
  statsimport: async (message, args) => handleImportStatsCommand(message, args),
  importstat: async (message, args) => handleImportStatsCommand(message, args),
  sactivity: async (message, args) => handleSactivityCommand(message, args),
  sact: async (message, args) => handleSactivityCommand(message, args),
  useractivity: async (message, args) => handleSactivityCommand(message, args),
  activitystats: async (message, args) => handleSactivityCommand(message, args),
  schannel: async (message, args) => handleSchannelCommand(message, args),
  sch: async (message, args) => handleSchannelCommand(message, args),
  channelstats: async (message, args) => handleSchannelCommand(message, args),
  statschannel: async (message, args) => handleSchannelCommand(message, args),
  schart: async (message, args) => handleSchartCommand(message, args),
  chart: async (message, args) => handleSchartCommand(message, args),
  serverchart: async (message, args) => handleSchartCommand(message, args),
  scharts: async (message, args) => handleSchartCommand(message, args),
  sinvites: async (message, args) => handleSinvitesCommand(message, args),
  sinv: async (message, args) => handleSinvitesCommand(message, args),
  invitestats: async (message, args) => handleSinvitesCommand(message, args),
  sserver: async (message, args) => handleSserverCommand(message, args),
  ss: async (message, args) => handleSserverCommand(message, args),
  sstats: async (message, args) => handleSstatsCommand(message, args),
  ssstats: async (message, args) => handleSstatsCommand(message, args),
  sstat: async (message, args) => handleSstatsCommand(message, args),
  servercategorystats: async (message, args) =>
    handleSstatsCommand(message, args),
  statsadmin: async (message, args) => handleStatsAdminCommand(message, args),
  adminstats: async (message, args) => handleStatsAdminCommand(message, args),
  sadmin: async (message, args) => handleStatsAdminCommand(message, args),
  statsreset: async (message, args) => handleStatsResetCommand(message, args),
  resetstats: async (message, args) => handleStatsResetCommand(message, args),
  statreset: async (message, args) => handleStatsResetCommand(message, args),
  stattop: async (message, args) => handleStattopWrapperCommand(message, args),
  // MUSIC SOURCES (jiosaavn, youtube, deezer, soundcloud)
  jiosaavn: async (message, args) =>
    handleSourcePlayCommand(message, args, "jiosaavn"),
  js: async (message, args) =>
    handleSourcePlayCommand(message, args, "jiosaavn"),
  saavn: async (message, args) =>
    handleSourcePlayCommand(message, args, "jiosaavn"),
  youtube: async (message, args) =>
    handleSourcePlayCommand(message, args, "youtube"),
  yt: async (message, args) =>
    handleSourcePlayCommand(message, args, "youtube"),
  deezer: async (message, args) =>
    handleSourcePlayCommand(message, args, "deezer"),
  dz: async (message, args) => handleSourcePlayCommand(message, args, "deezer"),
  soundcloud: async (message, args) =>
    handleSourcePlayCommand(message, args, "soundcloud"),
  sc: async (message, args) =>
    handleSourcePlayCommand(message, args, "soundcloud"),
  suser: async (message, args) => handleSuserCommand(message, args),
  userstats: async (message, args) => handleSuserCommand(message, args),
  statsuser: async (message, args) => handleSuserCommand(message, args),

  async bank(message) {
    const bank = getBank(message.author.id);
    const created = new Date(bank.createdAt || Date.now());

    const embed = new EmbedBuilder()
      .setColor(0xf97316)
      .setAuthor({
        name: `${message.author.username}'s Bank Account`,
        iconURL: message.author.displayAvatarURL({
          extension: "png",
          size: 128,
        }),
      })
      .setThumbnail(
        message.author.displayAvatarURL({ extension: "png", size: 256 }),
      )
      .setDescription(
        `**Account Details**\n` +
          `• **Account Number:** \`${bank.accountNumber}\`\n` +
          `• **Bank Balance:** **${formatCompact(bank.balance)}** (${formatExact(bank.balance)})\n` +
          `• **Created At:** ${created.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}\n\n` +
          `**Transaction History**\n` +
          `• **Transfers Sent:** ${bank.sent || 0} times (Total: ${formatExact(bank.sentTotal || 0)})\n` +
          `• **Transfers Received:** ${bank.received || 0} times (Total: ${formatExact(bank.receivedTotal || 0)})`,
      )
      .setFooter({ text: "Reserved Bank Of Zenith" })
      .setTimestamp();

    return message.reply({ embeds: [embed] });
  },
};

// ==========================================
// BALANCE HANDLER
// ==========================================

function createBalanceEmbed(targetUser, requesterUser, balance) {
  const avatarURL = targetUser.displayAvatarURL({
    extension: "png",
    size: 256,
  });
  return new EmbedBuilder()
    .setColor(0x2b82f6)
    .setAuthor({ name: `${targetUser.username}'s Balance`, iconURL: avatarURL })
    .setThumbnail(avatarURL)
    .setDescription(
      `**💰 Wallet Balance**\n\n## \`${formatCompact(balance)}\`\n*Exact: ${formatExact(balance)}*`,
    )
    .setFooter({ text: `Requested by ${requesterUser.username}` })
    .setTimestamp();
}

async function resolveTargetUser(message, args) {
  const mentioned = message.mentions.users.first();
  if (mentioned) return mentioned;
  const rawId = args[0] && String(args[0]).replace(/[<@!>]/g, "");
  if (rawId && /^\d{17,20}$/.test(rawId)) {
    const fetched = await message.client.users.fetch(rawId).catch(() => null);
    if (fetched) return fetched;
  }
  return message.author;
}

async function handleBalanceCommand(message, args = []) {
  const targetUser = await resolveTargetUser(message, args);
  const balance = getBalance(targetUser.id);
  return message.reply({
    embeds: [createBalanceEmbed(targetUser, message.author, balance)],
  });
}

// ==========================================
// PURGE HANDLER (~purge 100 / ~clear 100)
// ==========================================

async function handlePurgeCommand(message, args = []) {
  if (!message.guild || !message.channel) return;

  if (
    !message.member?.permissions?.has(PermissionFlagsBits.ManageMessages) &&
    !message.member?.permissions?.has(PermissionFlagsBits.Administrator)
  ) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle("❌ Permission Denied")
          .setDescription(
            "You need **Manage Messages** permission to purge messages.",
          )
          .setTimestamp(),
      ],
    });
  }

  const botMember = message.guild.members.me;
  if (
    !botMember
      ?.permissionsIn(message.channel)
      ?.has(PermissionFlagsBits.ManageMessages)
  ) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle("❌ Missing Bot Permission")
          .setDescription(
            "I need **Manage Messages** permission in this channel.",
          )
          .setTimestamp(),
      ],
    });
  }

  const amount = Math.floor(Number(args[0]));
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf97316)
          .setTitle("🧹 Purge Usage")
          .setDescription("Usage: `~purge <1-1000>`\nExample: `~purge 100`")
          .setTimestamp(),
      ],
    });
  }

  await message.delete().catch(() => {});

  let deletedTotal = 0;
  let remaining = amount;
  while (remaining > 0) {
    const batch = Math.min(100, remaining);
    const deleted = await message.channel
      .bulkDelete(batch, true)
      .catch(() => null);
    if (!deleted || deleted.size === 0) break;
    deletedTotal += deleted.size;
    remaining -= deleted.size;
    if (deleted.size < batch) break;
  }

  const iconURL =
    message.guild.iconURL({ extension: "png", size: 256 }) || null;
  const eb = new EmbedBuilder()
    .setColor(0xf97316)
    .setTitle("🧹 Messages Purged")
    .addFields(
      { name: "💬 Channel", value: `<#${message.channel.id}>`, inline: true },
      { name: "🛡️ Moderator", value: `<@${message.author.id}>`, inline: true },
      {
        name: "📈 Summary",
        value: `Successfully deleted **${deletedTotal}** message(s).`,
        inline: false,
      },
    )
    .setTimestamp();

  if (iconURL) eb.setThumbnail(iconURL);

  return message.channel.send({ embeds: [eb] }).catch(() => {});
}

// ==========================================
// LOCK / UNLOCK / HIDE HANDLER (~lock / ~unlock / ~hide)
// ==========================================

const CHANNEL_ACTION_CONFIG = {
  lock: {
    title: "Channel Locked",
    verb: "locked",
    baseVerb: "lock",
    color: 0xf17c67,
    overwrites: { SendMessages: false, SendMessagesInThreads: false },
  },
  unlock: {
    title: "Channel Unlocked",
    verb: "unlocked",
    baseVerb: "unlock",
    color: 0xf17c67,
    overwrites: { SendMessages: null, SendMessagesInThreads: null },
  },
  hide: {
    title: "Channel Hidden",
    verb: "hidden",
    baseVerb: "hide",
    color: 0xf17c67,
    overwrites: { ViewChannel: false },
  },
  unhide: {
    title: "Channel Unhidden",
    verb: "unhidden",
    baseVerb: "unhide",
    color: 0xf17c67,
    overwrites: { ViewChannel: null },
  },
};

async function handleChannelAction(message, args = [], action = "lock") {
  if (!message.guild || !message.channel) return;
  const cfg = CHANNEL_ACTION_CONFIG[action];
  if (!cfg) return;

  if (
    !message.member?.permissions?.has(PermissionFlagsBits.ManageChannels) &&
    !message.member?.permissions?.has(PermissionFlagsBits.Administrator)
  ) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle("❌ Permission Denied")
          .setDescription(
            `You need **Manage Channels** permission to ${cfg.baseVerb} channels.`,
          )
          .setTimestamp(),
      ],
    });
  }

  // Resolve target channels (mentioned channels, IDs, or current channel)
  const targetMap = new Map();
  if (message.mentions.channels?.size > 0) {
    for (const ch of message.mentions.channels.values()) {
      targetMap.set(ch.id, ch);
    }
  } else if (args.length > 0) {
    for (const raw of args) {
      const id = String(raw).replace(/[<#>]/g, "");
      if (!/^\d{17,20}$/.test(id)) continue;
      const ch = message.guild.channels.cache.get(id);
      if (ch) targetMap.set(ch.id, ch);
    }
  }

  if (targetMap.size === 0) {
    targetMap.set(message.channel.id, message.channel);
  }

  const botMember = message.guild.members.me;
  const succeeded = [];
  const failed = [];

  for (const channel of targetMap.values()) {
    try {
      if (
        !botMember
          ?.permissionsIn(channel)
          ?.has(PermissionFlagsBits.ManageChannels)
      ) {
        failed.push(channel.id);
        continue;
      }

      if (typeof channel.isThread === "function" && channel.isThread()) {
        if (action === "lock" || action === "unlock") {
          await channel.setLocked(action === "lock");
        } else {
          failed.push(channel.id);
          continue;
        }
      } else if (channel.permissionOverwrites) {
        await channel.permissionOverwrites.edit(
          message.guild.roles.everyone,
          cfg.overwrites,
        );
      } else {
        failed.push(channel.id);
        continue;
      }

      succeeded.push(channel.id);
    } catch (error) {
      console.error(
        `[commandDeffins] Failed to ${cfg.baseVerb} #${channel.name || channel.id}:`,
        error,
      );
      failed.push(channel.id);
    }
  }

  if (succeeded.length === 0) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xed4245)
          .setTitle("❌ Missing Bot Permission")
          .setDescription(
            `I need **Manage Channels** permission to ${cfg.baseVerb} the selected channel(s).`,
          )
          .setTimestamp(),
      ],
    });
  }

  const lines = [
    `**Successfully ${cfg.verb} ${succeeded.length} channel(s):**`,
    ...succeeded.map((id) => `• <#${id}>`),
  ];

  if (failed.length > 0) {
    lines.push(
      "",
      `**Failed (${failed.length}):**`,
      ...failed.map((id) => `• <#${id}>`),
    );
  }

  const embed = new EmbedBuilder()
    .setColor(cfg.color)
    .setTitle(cfg.title)
    .setDescription(lines.join("\n"))
    .setTimestamp();

  return message.reply({ embeds: [embed] });
}

// ==========================================
// DECO & USERINFO + FULL PERMISSIONS BUTTON
// ==========================================

const UI_ORANGE = 0xf05a28;
const UI_DARK_EMBED = 0x2b2d31;

const UI_KEY_PERMISSIONS = [
  "KickMembers",
  "BanMembers",
  "Administrator",
  "ManageChannels",
  "ManageGuild",
  "ManageMessages",
  "MentionEveryone",
  "ManageRoles",
  "ModerateMembers",
];

function formatPermName(permKey) {
  return String(permKey || "")
    .replace(/TTS/g, "T T S")
    .replace(/VAD/g, "V A D")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function getAllPermissionNames(member) {
  if (!member?.permissions) return [];
  return member.permissions.toArray().map(formatPermName);
}

function getKeyPermissionNames(member) {
  if (!member?.permissions) return [];
  return UI_KEY_PERMISSIONS.filter((p) => member.permissions.has(p)).map(
    formatPermName,
  );
}

async function resolveUserInfoTarget(message, args = []) {
  const mentionedUser = message.mentions.users.first();
  let rawId = null;

  if (mentionedUser) {
    rawId = mentionedUser.id;
  } else if (args[0]) {
    const cleaned = String(args[0])
      .replace(/[<@!>]/g, "")
      .trim();
    if (/^\d{17,20}$/.test(cleaned)) {
      rawId = cleaned;
    } else {
      const lower = args.join(" ").toLowerCase();
      const foundMember = message.guild?.members.cache.find(
        (m) =>
          m.user.username.toLowerCase() === lower ||
          m.displayName.toLowerCase() === lower,
      );
      if (foundMember) rawId = foundMember.id;
    }
  } else {
    rawId = message.author.id;
  }

  if (!rawId) return { user: null, member: null };

  const user = await message.client.users
    .fetch(rawId, { force: true })
    .catch(() => mentionedUser || null);
  const member = message.guild
    ? await message.guild.members.fetch(rawId).catch(() => null)
    : null;

  return { user, member };
}

async function getMemberJoinPosition(guild, member) {
  if (!guild || !member || !member.joinedTimestamp) return null;
  try {
    if (
      guild.members.cache.size < guild.memberCount &&
      guild.memberCount <= 2000
    ) {
      await guild.members.fetch().catch(() => null);
    }
    const sorted = [...guild.members.cache.values()]
      .filter((m) => m.joinedTimestamp)
      .sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);
    const idx = sorted.findIndex((m) => m.id === member.id);
    return idx >= 0 ? idx + 1 : null;
  } catch {
    return null;
  }
}

async function handleDecoCommand(message, args = []) {
  const { user } = await resolveUserInfoTarget(message, args);
  if (!user) return message.reply("❌ User nahi mila.");

  const deco = user.avatarDecorationData || null;
  if (!deco || !deco.asset) {
    return message.reply(
      `❌ **${user.username}** ke paas koi Avatar Decoration nahi hai.`,
    );
  }

  const asset = deco.asset;
  const animatedUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=512&passthrough=true`;
  const staticPngUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=512&passthrough=false`;
  const staticWebpUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.webp?size=512&passthrough=false`;

  const embed = new EmbedBuilder()
    .setColor(UI_ORANGE)
    .setTitle(`👤 ${user.username}'s Avatar Decoration`)
    .setImage(animatedUrl)
    .setFooter({ text: `ID: ${user.id}` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("PNG")
      .setStyle(ButtonStyle.Link)
      .setURL(animatedUrl),
    new ButtonBuilder()
      .setLabel("JPG")
      .setStyle(ButtonStyle.Link)
      .setURL(staticPngUrl),
    new ButtonBuilder()
      .setLabel("WebP")
      .setStyle(ButtonStyle.Link)
      .setURL(staticWebpUrl),
  );

  return message.reply({ embeds: [embed], components: [row] });
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function loadCanvasImageSafe(url) {
  if (!url) return null;
  try {
    const { loadImage } = require("@napi-rs/canvas");
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return await loadImage(buf);
  } catch {
    return null;
  }
}

async function buildNameplateCard(user, member) {
  try {
    const { createCanvas } = require("@napi-rs/canvas");
    const W = 600;
    const H = 124;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");

    // Clip rounded card
    drawRoundedRectPath(ctx, 0, 0, W, H, 14);
    ctx.clip();

    // Nameplate background image (Discord collectible nameplate) or fallback gradient
    const rawAsset = user.collectibles?.nameplate?.asset || "";
    const assetPath = rawAsset
      ? rawAsset.endsWith("/")
        ? rawAsset
        : rawAsset + "/"
      : "";
    const nameplateUrl = assetPath
      ? `https://cdn.discordapp.com/assets/collectibles/${assetPath}static.png`
      : null;

    let bgImg = nameplateUrl ? await loadCanvasImageSafe(nameplateUrl) : null;
    if (!bgImg && user.bannerURL) {
      const bUrl = user.bannerURL({ extension: "png", size: 512 });
      if (bUrl) bgImg = await loadCanvasImageSafe(bUrl);
    }

    if (bgImg) {
      // Cover-fit background
      const scale = Math.max(W / bgImg.width, H / bgImg.height);
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, "#24193d");
      grad.addColorStop(0.5, "#332258");
      grad.addColorStop(1, "#1e1633");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle dark left vignette so avatar + username stand out cleanly
    const overlay = ctx.createLinearGradient(0, 0, W * 0.72, 0);
    overlay.addColorStop(0, "rgba(18, 12, 34, 0.58)");
    overlay.addColorStop(0.6, "rgba(18, 12, 34, 0.25)");
    overlay.addColorStop(1, "rgba(18, 12, 34, 0)");
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, W, H);

    // Avatar (circular)
    const cx = 76;
    const cy = H / 2;
    const avatarSize = 74;
    const avatarUrl = user.displayAvatarURL({
      extension: "png",
      size: 256,
      forceStatic: true,
    });
    const avatarImg = await loadCanvasImageSafe(avatarUrl);
    if (avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, avatarSize / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        avatarImg,
        cx - avatarSize / 2,
        cy - avatarSize / 2,
        avatarSize,
        avatarSize,
      );
      ctx.restore();
    }

    // Avatar decoration drawn OUTSIDE clip so ears/hood overlap nicely
    const decoAsset = user.avatarDecorationData?.asset || null;
    if (decoAsset) {
      const decoUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${decoAsset}.png?size=256&passthrough=false`;
      const decoImg = await loadCanvasImageSafe(decoUrl);
      if (decoImg) {
        const decoSize = 96;
        ctx.drawImage(
          decoImg,
          cx - decoSize / 2,
          cy - decoSize / 2,
          decoSize,
          decoSize,
        );
      }
    }

    // Username
    ctx.save();
    ctx.font = "700 28px 'Segoe UI', Arial, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 6;
    ctx.textBaseline = "middle";
    const displayUser = String(user.username || "User").slice(0, 26);
    ctx.fillText(displayUser, 142, 54);
    ctx.restore();

    // Small badge pill below username (like Snitch's mint # badge)
    const badgeX = 152;
    const badgeY = 82;
    const badgeColor =
      member?.presence?.status === "dnd"
        ? "#f23f43"
        : member?.presence?.status === "idle"
          ? "#f0b232"
          : "#23d18b";
    ctx.save();
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 9, 0, Math.PI * 2);
    ctx.fillStyle = badgeColor;
    ctx.fill();
    ctx.font = "700 11px 'Segoe UI', Arial, sans-serif";
    ctx.fillStyle = "#0e1a14";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("#", badgeX, badgeY + 0.5);
    ctx.restore();

    return canvas.toBuffer("image/png");
  } catch (err) {
    console.error("[commandDeffins] Nameplate card error:", err.message);
    return null;
  }
}

async function handleUserInfoCommand(message, args = []) {
  const { user, member } = await resolveUserInfoTarget(message, args);
  if (!user) return message.reply("❌ User nahi mila.");

  const guild = message.guild;
  const createdUnix = Math.floor(user.createdTimestamp / 1000);
  const avatarURL = user.displayAvatarURL({ size: 512, forceStatic: false });
  const bannerURL = user.bannerURL?.({ size: 512, forceStatic: false }) || null;

  const userDetails = [
    `**Username:** ${user.username}`,
    `**ID:** \`${user.id}\``,
    `**Mention:** <@${user.id}>`,
    `**Created:** <t:${createdUnix}:F> (<t:${createdUnix}:R>)`,
    `**Has Bot Premium:** No`,
  ].join("\n");

  let memberDetails = "*Not in this server.*";
  let rolesText = "None";
  let roleCount = 0;
  let keyPermsText = "None";

  if (member && guild) {
    const joinedUnix = member.joinedTimestamp
      ? Math.floor(member.joinedTimestamp / 1000)
      : null;
    const joinPos = await getMemberJoinPosition(guild, member);
    const highestRole =
      member.roles.highest && member.roles.highest.id !== guild.id
        ? `<@&${member.roles.highest.id}>`
        : "None";

    memberDetails = [
      joinedUnix
        ? `**Joined:** <t:${joinedUnix}:F> (<t:${joinedUnix}:R>)`
        : `**Joined:** Unknown`,
      `**Joined Position:** ${joinPos ? `#${joinPos}` : "N/A"}`,
      `**Nickname:** ${member.nickname || "None"}`,
      `**Highest Role:** ${highestRole}`,
    ].join("\n");

    const roles = [...member.roles.cache.values()]
      .filter((r) => r.id !== guild.id)
      .sort((a, b) => b.position - a.position);
    roleCount = roles.length;
    if (roles.length > 0) {
      let built = "";
      for (const r of roles) {
        const chunk = built ? ` <@&${r.id}>` : `<@&${r.id}>`;
        if (built.length + chunk.length > 900) {
          built += " ...";
          break;
        }
        built += chunk;
      }
      rolesText = built;
    }

    const keyPerms = getKeyPermissionNames(member);
    if (keyPerms.length > 0) {
      keyPermsText = keyPerms.map((p) => `\`${p}\``).join(", ");
    }
  }

  const decoSku =
    user.avatarDecorationData?.skuId ||
    user.avatarDecorationData?.asset ||
    null;
  const nameplateRaw =
    user.collectibles?.nameplate?.label ||
    user.collectibles?.nameplate?.asset ||
    user.collectibles?.nameplate?.skuId ||
    null;

  const assetLines = [`**User Avatar:** [Avatar](${avatarURL})`];
  if (decoSku) {
    assetLines.push(`**Avatar Decoration:** \`${decoSku}\``);
  }
  if (nameplateRaw) {
    assetLines.push(`**Nameplate:** ${nameplateRaw}`);
  }

  const descriptionParts = [
    `**User Details**\n${userDetails}`,
    `**Member Details**\n${memberDetails}`,
    `**Assets**\n${assetLines.join("\n")}`,
    `**Roles [${roleCount}]**\n${rolesText}`,
    `**Key Permissions**\n${keyPermsText}`,
  ];

  const embed = new EmbedBuilder()
    .setColor(UI_ORANGE)
    .setTitle("👤 User Information")
    .setThumbnail(avatarURL)
    .setDescription(descriptionParts.join("\n\n"));

  const files = [];
  const nameplateBuf = await buildNameplateCard(user, member);
  if (nameplateBuf) {
    files.push(new AttachmentBuilder(nameplateBuf, { name: "nameplate.png" }));
    embed.setImage("attachment://nameplate.png");
  } else if (bannerURL) {
    embed.setImage(bannerURL);
  }

  const components = [];
  if (member && guild) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ui_perms:${guild.id}:${member.id}`)
          .setLabel("Permissions")
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }

  return message.reply({ embeds: [embed], components, files });
}

async function handleUserInfoInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("ui_perms:")) return false;

  const [, guildId, targetId] = interaction.customId.split(":");
  const guild =
    interaction.guild ||
    (await interaction.client.guilds.fetch(guildId).catch(() => null));
  if (!guild) {
    await interaction.reply({
      content: "❌ Server nahi mila.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const member = await guild.members.fetch(targetId).catch(() => null);
  if (!member) {
    await interaction.reply({
      content: "❌ Member is server mein nahi mila.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const perms = getAllPermissionNames(member);
  const formatted = perms.length
    ? perms.map((p) => `\`${p}\``).join(", ")
    : "None";

  const embed = new EmbedBuilder()
    .setColor(UI_DARK_EMBED)
    .setTitle(`🛡️ ${member.user.username}'s Permissions`)
    .setDescription(`**All Permissions [${perms.length}]:**\n${formatted}`);

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
  return true;
}

// ==========================================
// TRANSLATE COMMAND (~translate <to_lang> <"text" | message_id>)
// ==========================================

const LANG_ALIASES = {
  english: "en",
  eng: "en",
  urdu: "ur",
  hindi: "hi",
  arabic: "ar",
  spanish: "es",
  french: "fr",
  german: "de",
  italian: "it",
  portuguese: "pt",
  russian: "ru",
  turkish: "tr",
  persian: "fa",
  farsi: "fa",
  bengali: "bn",
  bangla: "bn",
  punjabi: "pa",
  pashto: "ps",
  sindhi: "sd",
  chinese: "zh-CN",
  mandarin: "zh-CN",
  japanese: "ja",
  korean: "ko",
  indonesian: "id",
  malay: "ms",
  thai: "th",
  vietnamese: "vi",
  dutch: "nl",
  polish: "pl",
  swedish: "sv",
  ukrainian: "uk",
  greek: "el",
  hebrew: "iw",
  filipino: "tl",
  tagalog: "tl",
  nepali: "ne",
  tamil: "ta",
  telugu: "te",
  marathi: "mr",
  gujarati: "gu",
};

function resolveLangCode(input) {
  const clean = String(input || "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  if (LANG_ALIASES[clean]) return LANG_ALIASES[clean];
  if (/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(clean)) return clean;
  return null;
}

function sendTranslateUsage(message) {
  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setDescription(
      '❌ Invalid Usage! Correct format: `translate <to_lang> <"text" | message_id>`\n' +
        "Examples:\n" +
        '• `~translate ur "Hello, how are you?"`\n' +
        "• `~translate hindi How are you?`\n" +
        "• `~translate es 123456789012345678` (or reply to any message with `~translate ur`)",
    );
  return message.reply({ embeds: [embed] });
}

async function handleTranslateCommand(message, args = []) {
  if (!args.length) {
    return sendTranslateUsage(message);
  }

  const targetLang = resolveLangCode(args[0]);
  if (!targetLang) {
    return message.reply(
      "❌ Valid language code ya naam dalein — e.g. `ur`, `en`, `hi`, `ar`, `es`, `fr`, `ja`, `urdu`, `hindi`.",
    );
  }

  let textToTranslate = "";
  const rest = args.slice(1).join(" ").trim();

  if (!rest) {
    // Support replying to a message: ~translate ur
    if (message.reference?.messageId) {
      const refMsg = await message.channel.messages
        .fetch(message.reference.messageId)
        .catch(() => null);
      if (refMsg?.content) {
        textToTranslate = refMsg.content.trim();
      }
    }
    if (!textToTranslate) {
      return sendTranslateUsage(message);
    }
  } else if (/^\d{17,20}$/.test(rest)) {
    const targetMsg = await message.channel.messages
      .fetch(rest)
      .catch(() => null);
    if (!targetMsg || !targetMsg.content) {
      return message.reply(
        "❌ Message ID is channel mein nahi mila ya usmein text nahi hai.",
      );
    }
    textToTranslate = targetMsg.content.trim();
  } else {
    textToTranslate = rest.replace(/^["'“”]+|["'“”]+$/g, "").trim();
  }

  if (!textToTranslate) {
    return sendTranslateUsage(message);
  }

  if (textToTranslate.length > 1000) {
    textToTranslate = textToTranslate.slice(0, 1000);
  }

  try {
    const headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "application/json,text/plain,*/*",
    };

    let translated = "";
    let detectedLang = "auto";
    const errors = [];

    // 1) Google Chrome-extension endpoint (most reliable, rarely rate-limited)
    if (!translated) {
      try {
        const url1 =
          "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto" +
          `&tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(textToTranslate)}`;
        const res1 = await fetch(url1, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
        if (res1.ok) {
          const data1 = await res1.json();
          if (Array.isArray(data1)) {
            if (Array.isArray(data1[0])) {
              translated = String(data1[0][0] || "").trim();
              detectedLang = String(data1[0][1] || "auto").toLowerCase();
            } else if (typeof data1[0] === "string") {
              translated = data1[0].trim();
            }
          }
        } else {
          errors.push(`clients5:${res1.status}`);
        }
      } catch (e) {
        errors.push(`clients5:${e.message}`);
      }
    }

    // 2) Google gtx endpoint
    if (!translated) {
      try {
        const url2 =
          "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto" +
          `&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(textToTranslate)}`;
        const res2 = await fetch(url2, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
        if (res2.ok) {
          const data2 = await res2.json();
          translated = Array.isArray(data2?.[0])
            ? data2[0]
                .map((part) => part?.[0] || "")
                .join("")
                .trim()
            : "";
          detectedLang = String(
            data2?.[2] || detectedLang || "auto",
          ).toLowerCase();
        } else {
          errors.push(`gtx:${res2.status}`);
        }
      } catch (e) {
        errors.push(`gtx:${e.message}`);
      }
    }

    // 3) MyMemory free API fallback (non-Google)
    if (!translated) {
      try {
        const url3 =
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(textToTranslate)}` +
          `&langpair=Autodetect|${encodeURIComponent(targetLang)}`;
        const res3 = await fetch(url3, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
        if (res3.ok) {
          const data3 = await res3.json();
          const out3 = String(data3?.responseData?.translatedText || "").trim();
          if (out3 && !/^INVALID/i.test(out3)) {
            translated = out3;
            detectedLang = String(
              data3?.responseData?.detectedLanguage || "auto",
            ).toLowerCase();
          } else {
            errors.push("mymemory:empty");
          }
        } else {
          errors.push(`mymemory:${res3.status}`);
        }
      } catch (e) {
        errors.push(`mymemory:${e.message}`);
      }
    }

    if (!translated) {
      console.warn(
        "[commandDeffins] Translate failed on all endpoints:",
        errors.join(", "),
      );
      return message.reply(
        "❌ Translation service abhi respond nahi kar rahi. Dobara try karein.",
      );
    }

    const safeInput = textToTranslate.replace(/```/g, "'\u200b'\u200b'");
    const safeOutput = translated.replace(/```/g, "'\u200b'\u200b'");

    const embed = new EmbedBuilder()
      .setColor(UI_ORANGE)
      .setTitle("🔄 Translation Results")
      .setDescription(
        `**From: Auto (${detectedLang})**\n\`\`\`\n${safeInput}\n\`\`\`\n\n` +
          `**To: ${targetLang}**\n\`\`\`\n${safeOutput}\n\`\`\``,
      )
      .setFooter({ text: "Zenith Translator" });

    return message.reply({ embeds: [embed] });
  } catch (error) {
    console.error("[commandDeffins] Translate error:", error.message);
    return message.reply("❌ Translation fail ho gayi. Dobara try karein.");
  }
}

// ==========================================
// HELP MENU DATA
// ==========================================

const HELP_CATEGORIES = [
  {
    key: "filter",
    label: "Filter",
    emoji: "🔻",
    color: "#ef4b2e",
    commands: [
      ["acoustic", "Optimized for acoustic instruments and vocals"],
      ["bassboost", "Enhances low frequencies for stronger bass"],
      ["chipmunk", "High-pitched voice effect"],
      ["clarity", "Enhances mid-range frequencies for vocal clarity"],
      ["clearfilters", "Remove all active audio filters"],
      ["danceflow", "Enhanced rhythm and beat for dance music"],
      ["daycore", "Lowered pitch and slightly increased speed"],
      ["deepbass", "Extra deep bass with reduced high frequencies"],
      ["doubletime", "Increases playback speed"],
      ["eightD", "Creates a rotating 3D audio effect"],
      ["electronic", "EQ preset optimized for electronic music"],
      ["filter", "Apply audio filters to enhance your music"],
      ["highquality", "Enhances audio quality with balanced frequencies"],
      ["karaoke", "Reduces vocals for karaoke effect"],
      ["nightcore", "Increased speed and pitch for an energetic sound"],
      ["party", "Enhanced low and mid frequencies for parties"],
      ["pitch", "Extreme pitch increase"],
      ["pop", "EQ preset optimized for pop music"],
      ["rock", "Enhanced mids and slight bass boost for rock"],
      ["slowmo", "Slows down audio for a dramatic effect"],
      ["soft", "Softens high frequencies for a more relaxed sound"],
      ["superbass", "Extreme bass boost for maximum impact"],
      ["television", "Simulates TV audio quality"],
      ["treblebass", "Enhanced bass with treble for clarity"],
      ["vaporwave", "Slowed, dreamy vaporwave sound"],
      ["tremolo", "Adds a wavering volume effect"],
    ],
  },
  {
    key: "spotify",
    label: "Spotify",
    emoji: "🎧",
    color: "#1db954",
    commands: [
      ["play <spotify url>", "Spotify track ya playlist play karein"],
      [
        "spotify-playlists / spl",
        "View and play your linked Spotify playlists (Disabled)",
      ],
      ["spotify-login / sp-link", "Link your Spotify profile (Disabled)"],
      ["spotify-unlink", "Unlink your Spotify profile (Disabled)"],
    ],
  },
  {
    key: "utility",
    label: "Utility",
    emoji: "🔧",
    color: "#8a8a8a",
    commands: [
      ["equalizer / eq", "Advanced 15-band interactive audio equalizer"],
      ["afk / away", "Set your status to AFK"],
      ["avatar / av / pfp", "Get a user's avatar"],
      ["banner / userbanner", "Get a user's banner"],
      ["changelogs / updates / patchnotes", "View latest bot updates"],
      [
        "convert / currency / crypto / price",
        "Convert currencies/crypto or check prices",
      ],
      ["deco / decoration / avatardeco", "Get a user's avatar decoration"],
      ["firstmsg / fmsg [#channel]", "Get the first message in a channel"],
      ["fix", "Forcefully destroy and restart the music player"],
      ["math <expr>", "Ultra Pro arithmetic, algebra & calculus evaluator"],
      [
        "mcstats / mcstatus / mcs",
        "Minecraft Java/Bedrock server or player stats",
      ],
      ["nameplate / plate [@user]", "Get a user's Discord nameplate"],
      ["notifications / notifs", "Configure social media live notifications"],
      ["roleinfo / ri", "Get detailed information about a role"],
      ["say (slash /say)", "Send a message as a user"],
      ["serverinfo / si / guildinfo", "Get detailed server information"],
      ["snipe", "Fetch recently deleted messages"],
      ["translate / tr <lang> <text|id>", "Translate text or a message"],
      ["userinfo / ui / whois", "Get detailed user information"],
    ],
  },
  {
    key: "economy",
    label: "Economy",
    emoji: "🪙",
    color: "#f97316",
    commands: [
      ["bal / balance [@user]", "Wallet balance dekhein"],
      ["daily", "Daily reward lein"],
      ["weekly", "Weekly reward lein"],
      ["work", "Kaam karke paise kamayein"],
      ["deposit <amount>", "Wallet se bank mein paise daalein"],
      ["withdraw <amount>", "Bank se wallet mein paise nikalein"],
      ["pay @user <amount>", "Bank se kisi ko paise bhejein"],
      ["bank", "Apna bank account dekhein"],
      ["ecotop", "Sabse ameer users ka leaderboard"],
      [
        "eteam",
        "EcoTop Team System (bank, roles, games, milestones, missions)",
      ],
    ],
  },
  {
    key: "fun",
    label: "Fun",
    emoji: "🎮",
    color: "#f5a623",
    commands: [
      ["crash <bet>", "Live Crash multiplier game khelein"],
      ["limbo <bet> <target>", "Limbo target multiplier game khelein"],
      ["mines", "Mines game khelein"],
      ["tictactoe / ttt", "Tic Tac Toe khelein"],
      ["penalty <bet>", "Live Animated Penalty Shootout (min $10, 2x→16x)"],
      ["box <bet>", "Live Animated Mystery Box (min $10, up to 20x!)"],
      [
        "blackjack / bj <bet> @user",
        "Blackjack Duel khelein (Canvas + Buttons)",
      ],
      ["glassbridge / gb <100-500>", "Squid Game: Glass Bridge (up to 3x!)"],
      ["guessbox <100-10000>", "Mystery Box Challenge (win up to x1.3!)"],
      ["luckyspin <100-10000>", "Spin the golden wheel (up to x10!)"],
      ["moles <100-10000>", "Whack-a-Mole 5x5 arcade challenge!"],
      ["plinko <10+>", "Drop the glowing ball (up to 110x!)"],
      ["russianroulette / rr <bet> @user", "Squid Game Russian Roulette duel!"],
    ],
  },
  {
    key: "leveling",
    label: "Leveling",
    emoji: "📊",
    color: "#f5a623",
    commands: [
      ["rank [@user]", "Apna rank card dekhein"],
      ["leaderboard / lb", "XP leaderboard"],
      ["wallpaper", "Rank card ka wallpaper badlein"],
      [
        "lvlup / levelup / lvlsetup",
        "Level-Up announcement channel & custom message setup",
      ],
      [
        "resetlevel @user [all|text|voice] [confirm]",
        "Member ka XP reset karein (admin)",
      ],
    ],
  },
  {
    key: "management",
    label: "Management",
    emoji: "💼",
    color: "#8e44ad",
    commands: [
      [
        "channelcreate / cc <name> [type]",
        "Create a text, voice, or category channel",
      ],
      ["channeldelete / cd [#channel]", "Delete a channel"],
      ["channelrename / crename [#ch] <name>", "Rename a channel"],
      [
        "lock / unlock / hide / unhide [#ch]",
        "Lock, unlock, hide, or unhide channels",
      ],
      ["nickname / nick @user [name]", "Change or reset a member's nickname"],
      ["rolecreate / crole <name> [#color]", "Create a new role"],
      ["roledelete / rd <@role|id>", "Delete a role"],
      ["rolegive / rg <@users> <@role>", "Give a role to one or more users"],
      [
        "roleremove / rrem <@users> <@role>",
        "Remove a role from one or more users",
      ],
      ["rolerename / rrename <@role> <name>", "Rename a role"],
      ["api [create|list|listkey|revoke]", "Manage read-only API keys"],
      [
        "emoji [upload|delete|deleteall|rename|big|steal]",
        "Manage server emojis",
      ],
      [
        "event / tournament [create|list|register|status|delete]",
        "Manage server events",
      ],
      ["sticker [upload|delete|steal]", "Manage server stickers"],
      ["temprole / tr @user <role> <duration>", "Manage temporary roles"],
    ],
  },
  {
    key: "moderation",
    label: "Moderation",
    emoji: "🔨",
    color: "#e11d2e",
    commands: [
      ["antiping / dontping", "Configure anti-ping protections and bypasses"],
      ["ban @user1 [@user2] [reason]", "Ban a member from the server"],
      ["kick @user1 [@user2] [reason]", "Kick a member from the server"],
      [
        "modlogs <@user|id|remove|clear>",
        "View or remove moderation logs for a user",
      ],
      ["mute @user1 [@user2] <duration> [reason]", "Timeout a member"],
      [
        "nicklock <@user|id> <nick> [duration] | list",
        "Lock a user's nickname",
      ],
      ["nickunlock <@user|id>", "Unlock a user's nickname"],
      ["purge / clear <1-1000>", "Delete messages (e.g. ~purge 100)"],
      ["unban <userId> [reason]", "Unban a user from the server"],
      ["unmute @user1 [@user2] [reason]", "Remove timeout from a member"],
      ["voteban @user [reason]", "Start a vote to ban a member"],
      ["votekick @user [reason]", "Start a vote to kick a member"],
      [
        "warn @user [reason] | list | remove | clear",
        "Warn a member or manage warnings",
      ],
      ["lock / unlock / hide [#channel]", "Lock, unlock or hide channels"],
      ["temprole / tr @user <role> <duration>", "Temporary role assign karein"],
    ],
  },
  {
    key: "music",
    label: "Music",
    emoji: "🎵",
    color: "#f43f5e",
    commands: [
      [
        "play / p <query|url>",
        "Song play karein (YouTube, Spotify, Deezer, JioSaavn)",
      ],
      ["join / j", "Bot ko apne voice channel mein bulayein"],
      ["stop", "Music band karein aur queue clear karein"],
      ["leave / dc", "Voice channel se disconnect karein"],
      ["skip / s", "Current song skip karein"],
      ["prev / previous", "Pichhla song play karein"],
      ["pause", "Music pause karein"],
      ["resume", "Paused music wapas chalayein"],
      ["autoplay / ap", "Autoplay on/off karein"],
      ["loop / repeat [off|track|queue]", "Loop mode badlein"],
      ["shuffle", "Queue ke songs shuffle karein"],
      ["volume / vol <0-150>", "Volume set karein"],
      ["queue / q", "Music queue card dekhein"],
      ["nowplaying / np", "Abhi chal raha song dekhein"],
      ["fav / like", "Current song favorites mein save karein"],
      ["favorites / favs", "Saved favorites list dekhein"],
      ["history / recent", "Recently played songs dekhein"],
      ["247 / stay", "24/7 voice channel mode toggle karein"],
    ],
  },
  {
    key: "playlists",
    label: "Playlists",
    emoji: "📋",
    color: "#4ade80",
    commands: [
      ["create-playlist / newplaylist <name>", "Create a new playlist"],
      ["playlists / pl [name]", "View your playlists or tracks inside one"],
      [
        "add-to-playlist / add2pl <name> [queue]",
        "Add current playing track or queue",
      ],
      ["delete-from-playlist <name> <#...>", "Remove tracks from a playlist"],
      ["move-tracks <name> <from> <to>", "Move a track inside your playlist"],
      ["edit-playlist <old> | <new>", "Rename a playlist"],
      ["delete-playlist <name>", "Delete a playlist"],
      ["load-playlist / playpl <name>", "Load and play tracks from a playlist"],
    ],
  },
  {
    key: "settings",
    label: "Settings",
    emoji: "⚙️",
    color: "#f2551f",
    commands: [
      ["theme", "Music card & Help menu theme settings dashboard"],
      [
        "media / mediasetup / mediaonly",
        "Media Channel Protection (channels, allowed types, warning msg, whitelist roles/users)",
      ],
    ],
  },
  {
    key: "sources",
    label: "Sources",
    emoji: "💻",
    color: "#06b6d4",
    commands: [
      ["jiosaavn / js / saavn <query>", "Play music from JioSaavn"],
      ["youtube / yt <query>", "Play music from YouTube"],
      ["deezer / dz <query>", "Play music from Deezer"],
      ["soundcloud / sc <query>", "Play music from SoundCloud"],
    ],
  },
  {
    key: "stats",
    label: "Stats",
    emoji: "📈",
    color: "#10d98a",
    commands: [
      [
        "exportstats / statsexport",
        "Export all server statistics as JSON (admin)",
      ],
      [
        "importstats / statsimport",
        "Import server statistics from JSON (admin)",
      ],
      [
        "sactivity / sact [@user]",
        "Dynamic activity statistics card + buttons",
      ],
      ["schannel / sch [#channel]", "Channel stats overview & graph card"],
      ["schart / chart", "Server overview chart and statistics"],
      ["sinvites / sinv [@user]", "Invite statistics for a user"],
      ["sserver / ss", "Server-wide stats overview dashboard"],
      ["sstats / ssstats", "Server category stats dashboard"],
      [
        "statsadmin / sadmin <enable|disable|status>",
        "Manage stats tracker (admin)",
      ],
      [
        "statsreset / resetstats <@user|server confirm>",
        "Reset user or server stats (admin)",
      ],
      ["stattop / st [days]", "Server Top Statistics leaderboard"],
      ["suser / userstats / su [@user]", "User statistics overview card"],
    ],
  },
  {
    key: "tickets",
    label: "Tickets",
    emoji: "🎟️",
    color: "#f59e0b",
    commands: [],
  },
  {
    key: "voice",
    label: "Voice",
    emoji: "🎙️",
    color: "#3b82f6",
    commands: [
      [
        "vcban / voiceban @user [#vc] [time] [reason]",
        "Ban user(s) from VCs, list bans, or view info",
      ],
      [
        "vcunban / voiceunban @user [#vc]",
        "Unban user(s) from VCs (global or specific)",
      ],
      [
        "vcmute @user [time] [reason]",
        "Server-mute user(s) in VC with optional duration",
      ],
      ["vcunmute @user", "Server-unmute user(s) in VC"],
      [
        "vcdeafen @user [time] [reason]",
        "Server-deafen user(s) in VC with optional duration",
      ],
      ["vcundeafen @user", "Server-undeafen user(s) in VC"],
      ["vckick / vcdisconnect @user", "Disconnect user(s) from their VC"],
      [
        "vcmove / vcmoveall <users|vc1> <vc2>",
        "Move user(s) or all members between VCs",
      ],
    ],
  },
  {
    key: "information",
    label: "Information",
    emoji: "ℹ️",
    color: "#f05a28",
    commands: [
      ["help / h / commands", "Display help information about Zenith commands"],
      ["reportbug / bug <desc>", "Report a bug to the developers"],
      [
        "reportuser / report @user <reason>",
        "Report a user for breaking rules",
      ],
      ["suggest <idea>", "Send a suggestion for the bot"],
      ["invite / inv / add", "Get Zenith's invite link"],
      ["lavalink / node / lavainfo", "Show connected Lavalink node info"],
      ["membercount / members / mc", "Show the member count of this server"],
      ["ping / latency / pong", "Check bot latency with detailed view"],
      [
        "shard / shards / shardinfo / shardstats",
        "Detailed bot shard information",
      ],
      ["botinfo / info / about / stats", "Displays information about Zenith"],
      ["uptime / up / online", "Check Zenith and Lavalink uptime"],
    ],
  },
];

// ==========================================
// MAIN HANDLER
// ==========================================

// ==========================================
// AUDIO FILTERS (LAVALINK v4 / SHOUKAKU) — INTERACTIVE MENU
// ==========================================

const FILTER_COLOR_NO_VC = 0xed4245;
const FILTER_COLOR_NO_PLAYER = 0xfee75c;
const FILTER_COLOR_APPLIED = 0xf17c67;

const eqBands = (pairs) => pairs.map(([band, gain]) => ({ band, gain }));

const AUDIO_FILTERS = {
  acoustic: {
    name: "acoustic",
    description: "Optimized for acoustic instruments and vocals",
    filters: {
      equalizer: eqBands([
        [0, 0.1],
        [1, 0.12],
        [2, 0.08],
        [3, 0.02],
        [4, 0.06],
        [5, 0.12],
        [6, 0.15],
        [7, 0.1],
        [8, 0.08],
        [9, 0.06],
      ]),
    },
  },
  bassboost: {
    name: "bassboost",
    description: "Enhances low frequencies for stronger bass",
    filters: {
      equalizer: eqBands([
        [0, 0.25],
        [1, 0.2],
        [2, 0.15],
        [3, 0.1],
        [4, 0.05],
        [5, 0.0],
        [6, -0.02],
      ]),
    },
  },
  chipmunk: {
    name: "chipmunk",
    description: "High-pitched voice effect",
    filters: {
      timescale: { speed: 1.05, pitch: 1.45, rate: 1.0 },
    },
  },
  clarity: {
    name: "clarity",
    description: "Enhances mid-range frequencies for vocal clarity",
    filters: {
      equalizer: eqBands([
        [0, -0.08],
        [1, -0.06],
        [2, -0.02],
        [3, 0.05],
        [4, 0.14],
        [5, 0.2],
        [6, 0.22],
        [7, 0.18],
        [8, 0.12],
        [9, 0.08],
        [10, 0.05],
      ]),
    },
  },
  danceflow: {
    name: "danceflow",
    description: "Enhanced rhythm and beat for dance music",
    filters: {
      equalizer: eqBands([
        [0, 0.22],
        [1, 0.18],
        [2, 0.1],
        [3, -0.02],
        [4, 0.0],
        [5, 0.08],
        [6, 0.12],
        [7, 0.14],
        [8, 0.16],
        [9, 0.14],
      ]),
      timescale: { speed: 1.06, pitch: 1.0, rate: 1.0 },
    },
  },
  daycore: {
    name: "daycore",
    description: "Lowered pitch and slightly increased speed",
    filters: {
      timescale: { speed: 1.05, pitch: 0.8, rate: 1.0 },
    },
  },
  deepbass: {
    name: "deepbass",
    description: "Extra deep bass with reduced high frequencies",
    filters: {
      equalizer: eqBands([
        [0, 0.35],
        [1, 0.3],
        [2, 0.22],
        [3, 0.1],
        [4, 0.0],
        [5, -0.05],
        [6, -0.1],
        [7, -0.12],
        [8, -0.15],
        [9, -0.15],
      ]),
    },
  },
  doubletime: {
    name: "doubletime",
    description: "Increases playback speed",
    filters: {
      timescale: { speed: 1.5, pitch: 1.0, rate: 1.0 },
    },
  },
  eightd: {
    name: "eightD",
    description: "Creates a rotating 3D audio effect",
    filters: {
      rotation: { rotationHz: 0.2 },
    },
  },
  electronic: {
    name: "electronic",
    description: "EQ preset optimized for electronic music",
    filters: {
      equalizer: eqBands([
        [0, 0.22],
        [1, 0.2],
        [2, 0.1],
        [3, 0.0],
        [4, -0.05],
        [5, 0.05],
        [6, 0.1],
        [7, 0.15],
        [8, 0.2],
        [9, 0.22],
      ]),
    },
  },
  highquality: {
    name: "highquality",
    description: "Enhances audio quality with balanced frequencies",
    filters: {
      equalizer: eqBands([
        [0, 0.08],
        [1, 0.08],
        [2, 0.04],
        [3, 0.0],
        [4, 0.02],
        [5, 0.06],
        [6, 0.08],
        [7, 0.1],
        [8, 0.12],
        [9, 0.1],
      ]),
    },
  },
  karaoke: {
    name: "karaoke",
    description: "Reduces vocals for karaoke effect",
    filters: {
      karaoke: {
        level: 1.0,
        monoLevel: 1.0,
        filterBand: 220.0,
        filterWidth: 100.0,
      },
    },
  },
  nightcore: {
    name: "nightcore",
    description: "Increased speed and pitch for an energetic feel",
    filters: {
      timescale: { speed: 1.25, pitch: 1.25, rate: 1.0 },
    },
  },
  party: {
    name: "party",
    description: "Enhanced low and mid frequencies for parties",
    filters: {
      equalizer: eqBands([
        [0, 0.25],
        [1, 0.22],
        [2, 0.15],
        [3, 0.05],
        [4, 0.08],
        [5, 0.1],
        [6, 0.05],
        [7, 0.0],
        [8, 0.1],
        [9, 0.12],
      ]),
    },
  },
  pitch: {
    name: "pitch",
    description: "Extreme pitch increase",
    filters: {
      timescale: { speed: 1.0, pitch: 1.6, rate: 1.0 },
    },
  },
  pop: {
    name: "pop",
    description: "EQ preset optimized for pop music",
    filters: {
      equalizer: eqBands([
        [0, -0.02],
        [1, 0.05],
        [2, 0.12],
        [3, 0.14],
        [4, 0.1],
        [5, 0.04],
        [6, -0.02],
        [7, 0.02],
        [8, 0.08],
        [9, 0.1],
      ]),
    },
  },
  rock: {
    name: "rock",
    description: "Enhanced mids and slight bass boost for rock",
    filters: {
      equalizer: eqBands([
        [0, 0.15],
        [1, 0.12],
        [2, 0.08],
        [3, 0.0],
        [4, -0.04],
        [5, 0.05],
        [6, 0.12],
        [7, 0.16],
        [8, 0.15],
        [9, 0.12],
      ]),
    },
  },
  slowmo: {
    name: "slowmo",
    description: "Slows down audio for a dramatic effect",
    filters: {
      timescale: { speed: 0.75, pitch: 0.9, rate: 1.0 },
    },
  },
  soft: {
    name: "soft",
    description: "Softens high frequencies for a more relaxed sound",
    filters: {
      lowPass: { smoothing: 20.0 },
    },
  },
  superbass: {
    name: "superbass",
    description: "Extreme bass boost for maximum impact",
    filters: {
      equalizer: eqBands([
        [0, 0.45],
        [1, 0.38],
        [2, 0.28],
        [3, 0.16],
        [4, 0.06],
        [5, -0.04],
        [6, -0.08],
      ]),
    },
  },
  television: {
    name: "television",
    description: "Simulates TV audio quality",
    filters: {
      equalizer: eqBands([
        [0, -0.25],
        [1, -0.22],
        [2, -0.1],
        [3, 0.1],
        [4, 0.18],
        [5, 0.2],
        [6, 0.12],
        [7, 0.0],
        [8, -0.15],
        [9, -0.22],
      ]),
    },
  },
  treblebass: {
    name: "treblebass",
    description: "Enhanced bass with treble for clarity",
    filters: {
      equalizer: eqBands([
        [0, 0.25],
        [1, 0.2],
        [2, 0.1],
        [3, -0.05],
        [4, -0.08],
        [5, -0.05],
        [6, 0.08],
        [7, 0.16],
        [8, 0.22],
        [9, 0.25],
      ]),
    },
  },
  vaporwave: {
    name: "vaporwave",
    description: "Slowed down pitch with reverb and tremolo",
    filters: {
      equalizer: eqBands([
        [1, 0.15],
        [2, 0.12],
        [3, 0.06],
      ]),
      timescale: { speed: 0.85, pitch: 0.8, rate: 1.0 },
      tremolo: { frequency: 2.0, depth: 0.25 },
    },
  },
  tremolo: {
    name: "tremolo",
    description: "Adds a wavering volume effect",
    filters: {
      tremolo: { frequency: 4.0, depth: 0.75 },
    },
  },
};

const FILTER_CATEGORIES = [
  {
    key: "bass",
    label: "Bass",
    keys: ["bassboost", "superbass", "treblebass", "deepbass"],
  },
  {
    key: "tempo",
    label: "Tempo",
    keys: [
      "nightcore",
      "doubletime",
      "slowmo",
      "chipmunk",
      "daycore",
      "vaporwave",
    ],
  },
  {
    key: "effects",
    label: "Effects",
    keys: ["eightd", "karaoke", "tremolo", "pitch", "danceflow"],
  },
  {
    key: "genre",
    label: "Genre",
    keys: ["pop", "rock", "electronic", "party", "acoustic"],
  },
  { key: "simulation", label: "Simulation", keys: ["television"] },
  {
    key: "quality",
    label: "Quality",
    keys: ["clarity", "highquality", "soft"],
  },
];

const FILTER_ALIASES = {
  "8d": "eightd",
  clearfilter: "clearfilters",
  resetfilter: "clearfilters",
  resetfilters: "clearfilters",
  filters: "filter",
};

// Track current active filter per guild for the interactive menu display
const activeFilterByGuild = new Map();

function detectUsedPrefix(message) {
  const content = String(message.content || "").trimStart();
  if (content.startsWith(".")) return ".";
  if (content.startsWith("~")) return "~";
  return process.env.DEFAULT_PREFIX || "~";
}

const VOICE_REQUIRED_EMOJI = "<:1473933019214516234:1584100117072449547>";

function buildVoiceRequiredEmbed(text) {
  return new EmbedBuilder()
    .setColor(FILTER_COLOR_NO_VC)
    .setDescription(
      `# ${VOICE_REQUIRED_EMOJI} Voice Channel Required\n${text || "You must be in a voice channel to use this command."}`,
    );
}

function buildNoPlayerEmbed(prefix) {
  return new EmbedBuilder()
    .setColor(FILTER_COLOR_NO_PLAYER)
    .setDescription(
      `### ${VOICE_REQUIRED_EMOJI} No music playing\nUse ${prefix}play <song>`,
    );
}

function getActiveMusicPlayerByGuild(client, guildId) {
  const shoukaku = client?.shoukaku;
  if (!shoukaku || !shoukaku.players) return null;
  const player = shoukaku.players.get(guildId);
  if (!player || !player.track) return null;
  return player;
}

function formatActiveFilterText(guildId) {
  const activeKey = activeFilterByGuild.get(guildId);
  if (!activeKey || !AUDIO_FILTERS[activeKey])
    return "No filter currently active.";
  const preset = AUDIO_FILTERS[activeKey];
  return "**" + preset.name + "**: " + preset.description;
}

function buildFilterCategoryMenuPayload(guildId, ownerId, notice = "") {
  const catLines = FILTER_CATEGORIES.map((c) => "• **" + c.label + "**").join(
    "\n",
  );
  const descParts = [
    notice ||
      "Select a category to view available filters, then choose a specific filter to apply.",
    "**Available Categories**\n" + catLines,
    "**Current Active Filter**\n" + formatActiveFilterText(guildId),
  ];

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("🎛️ Audio Filter Selection")
    .setDescription(descParts.join("\n\n"))
    .setFooter({
      text: 'Filters will modify the audio output. Select "Clear All Filters" to reset.',
    })
    .setTimestamp();

  const options = [
    ...FILTER_CATEGORIES.map((cat) => ({
      label: cat.label,
      description: cat.label + " filters and effects",
      value: cat.key,
    })),
    {
      label: "Clear All Filters",
      description: "Remove all active filters",
      emoji: "🔄",
      value: "clearfilters",
    },
  ];

  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("filter_cat:" + ownerId)
      .setPlaceholder("Select a filter category")
      .addOptions(options),
  );

  return { embeds: [embed], components: [row] };
}

function buildFilterItemsMenuPayload(
  guildId,
  ownerId,
  catKey,
  applied = false,
) {
  const category = FILTER_CATEGORIES.find((c) => c.key === catKey);
  if (!category) return buildFilterCategoryMenuPayload(guildId, ownerId);

  const filterLines = category.keys
    .map((k) => AUDIO_FILTERS[k])
    .filter(Boolean)
    .map((f) => "• **" + f.name + "**: " + f.description)
    .join("\n");

  const leadLine = applied
    ? "Filter applied! Select another filter or return to categories."
    : "Select a filter to apply to the currently playing music:";

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("🎛️ " + category.label + " Filters")
    .setDescription(
      [
        leadLine,
        "**Available Filters**\n" + filterLines,
        "**Current Active Filter**\n" + formatActiveFilterText(guildId),
      ].join("\n\n"),
    )
    .setFooter({ text: "Select a filter to apply it immediately" })
    .setTimestamp();

  const options = [
    ...category.keys
      .map((k) => ({ key: k, preset: AUDIO_FILTERS[k] }))
      .filter((x) => x.preset)
      .map(({ key, preset }) => ({
        label: preset.name,
        description: preset.description.slice(0, 100),
        value: key,
      })),
    {
      label: "Back to Categories",
      description: "Return to category selection",
      emoji: "⬅️",
      value: "back",
    },
  ];

  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("filter_pick:" + ownerId + ":" + catKey)
      .setPlaceholder("Select a " + category.label.toLowerCase() + " filter")
      .addOptions(options),
  );

  return { embeds: [embed], components: [row] };
}

async function applyLavalinkFilter(player, guildId, key) {
  if (key === "clearfilters") {
    if (typeof player.clearFilters === "function") {
      await player.clearFilters();
    } else if (typeof player.setFilters === "function") {
      await player.setFilters({});
    } else if (typeof player.update === "function") {
      await player.update({ filters: {} });
    }
    activeFilterByGuild.delete(guildId);
    return null;
  }

  const preset = AUDIO_FILTERS[key];
  if (!preset) return null;

  if (typeof player.setFilters === "function") {
    await player.setFilters(preset.filters);
  } else if (typeof player.update === "function") {
    await player.update({ filters: preset.filters });
  } else if (
    preset.filters.equalizer &&
    typeof player.setEqualizer === "function"
  ) {
    await player.setEqualizer(preset.filters.equalizer);
  } else {
    throw new Error("Player does not support Lavalink filters.");
  }

  activeFilterByGuild.set(guildId, key);
  return preset;
}

async function handleFilterCommand(message, filterKey, args = []) {
  if (!message.guild || !message.member) return;
  const prefix = detectUsedPrefix(message);
  let key = String(filterKey || "").toLowerCase();
  key = FILTER_ALIASES[key] || key;

  // 1) Check if user is in a Voice Channel
  if (!message.member.voice?.channelId) {
    return message.reply({ embeds: [buildVoiceRequiredEmbed()] });
  }

  // 2) Check if an active music player is playing
  const player = getActiveMusicPlayerByGuild(message.client, message.guild.id);
  if (!player) {
    return message.reply({ embeds: [buildNoPlayerEmbed(prefix)] });
  }

  // 3) Check same VC as bot
  const botVcId = message.guild.members.me?.voice?.channelId;
  if (botVcId && botVcId !== message.member.voice.channelId) {
    return message.reply({
      embeds: [
        buildVoiceRequiredEmbed(
          "You must be in <#" + botVcId + "> to use this command.",
        ),
      ],
    });
  }

  // ~filter / .filter (interactive category menu OR direct ~filter <name>)
  if (key === "filter") {
    const requested = String(args[0] || "").toLowerCase();
    const mapped = FILTER_ALIASES[requested] || requested;
    if (mapped && (mapped === "clearfilters" || AUDIO_FILTERS[mapped])) {
      key = mapped;
    } else {
      return message.reply(
        buildFilterCategoryMenuPayload(message.guild.id, message.author.id),
      );
    }
  }

  if (key === "clearfilters") {
    try {
      await applyLavalinkFilter(player, message.guild.id, "clearfilters");
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(FILTER_COLOR_APPLIED)
            .setTitle("Filters Cleared")
            .setDescription(
              "Removed all active audio filters\n\nDescription: Audio restored to default",
            )
            .setTimestamp(),
        ],
      });
    } catch (error) {
      console.error("[commandDeffins] Clear filters error:", error);
      return message.reply("❌ Filters clear nahi ho sake.");
    }
  }

  const preset = AUDIO_FILTERS[key];
  if (!preset) return;

  try {
    await applyLavalinkFilter(player, message.guild.id, key);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_APPLIED)
          .setTitle("Filter Applied")
          .setDescription(
            "Applied **" +
              preset.name +
              "** filter\n\nDescription: " +
              preset.description,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    console.error(
      "[commandDeffins] Filter '" + preset.name + "' error:",
      error,
    );
    return message.reply(
      "❌ **" + preset.name + "** filter apply nahi ho saka.",
    );
  }
}

async function handleFilterInteraction(interaction) {
  if (!interaction.isStringSelectMenu()) return false;
  const id = interaction.customId || "";
  if (!id.startsWith("filter_cat:") && !id.startsWith("filter_pick:"))
    return false;

  const guild = interaction.guild;
  if (!guild) return true;

  const parts = id.split(":");
  const action = parts[0];
  const ownerId = parts[1];
  const catKey = parts[2];

  if (ownerId && interaction.user.id !== ownerId) {
    await interaction.reply({
      content:
        "❌ Yeh filter menu kisi aur ka hai. Apna menu kholne ke liye .filter ya ~filter use karein.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const member = interaction.member;
  if (!member?.voice?.channelId) {
    await interaction.reply({
      embeds: [buildVoiceRequiredEmbed()],
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const player = getActiveMusicPlayerByGuild(interaction.client, guild.id);
  if (!player) {
    await interaction.reply({
      embeds: [buildNoPlayerEmbed(process.env.DEFAULT_PREFIX || "~")],
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const selected = interaction.values?.[0];

  if (action === "filter_cat") {
    if (selected === "clearfilters") {
      try {
        await applyLavalinkFilter(player, guild.id, "clearfilters");
        await interaction.update(
          buildFilterCategoryMenuPayload(
            guild.id,
            ownerId,
            "All filters cleared! Select a category to apply a new filter.",
          ),
        );
      } catch (error) {
        console.error("[commandDeffins] Menu clear filters error:", error);
        await interaction.reply({
          content: "❌ Filters clear nahi ho sake.",
          flags: MessageFlags.Ephemeral,
        });
      }
      return true;
    }

    await interaction.update(
      buildFilterItemsMenuPayload(guild.id, ownerId, selected, false),
    );
    return true;
  }

  if (action === "filter_pick") {
    if (selected === "back") {
      await interaction.update(
        buildFilterCategoryMenuPayload(guild.id, ownerId),
      );
      return true;
    }

    try {
      await applyLavalinkFilter(player, guild.id, selected);
      await interaction.update(
        buildFilterItemsMenuPayload(guild.id, ownerId, catKey, true),
      );
    } catch (error) {
      console.error(
        "[commandDeffins] Menu filter '" + selected + "' error:",
        error,
      );
      await interaction.reply({
        content: "❌ **" + selected + "** filter apply nahi ho saka.",
        flags: MessageFlags.Ephemeral,
      });
    }
    return true;
  }

  return false;
}

// ==========================================
// UTILITY PACK: EQUALIZER, AFK, AVATAR, BANNER (SNITCH STYLE)
// ==========================================

const AFK_FILE = path.join(__dirname, "afk.json");
const afkState = new Map(); // key: "global:<uid>" or "guild:<gid>:<uid>"
const afkPending = new Map(); // key: userId -> { reason, scope, ownerId, guildId, expiresAt }

function loadAfkStore() {
  try {
    const raw = readJson(AFK_FILE);
    for (const [k, v] of Object.entries(raw || {})) {
      if (v && typeof v === "object") afkState.set(k, v);
    }
  } catch {}
}

function saveAfkStore() {
  const obj = {};
  for (const [k, v] of afkState.entries()) obj[k] = v;
  writeJson(AFK_FILE, obj);
}

loadAfkStore();

function formatAfkDuration(ms) {
  const sec = Math.floor(Math.max(0, ms) / 1000);
  if (sec < 60) return "Just now";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return mins + "m";
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins ? hrs + "h " + remMins + "m" : hrs + "h";
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs ? days + "d " + remHrs + "h" : days + "d";
}

async function handleAfkCommand(message, args = []) {
  const reason = args.join(" ").trim() || "AFK";
  afkPending.set(message.author.id, {
    reason: reason.slice(0, 200),
    scope: null,
    ownerId: message.author.id,
    guildId: message.guild?.id || "",
    expiresAt: Date.now() + 60_000,
  });

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("⚙️ AFK Setup")
    .setDescription(
      "Would you like to be AFK for **this server only** or **all servers**?",
    )
    .setFooter({ text: "You have 60 seconds to choose" });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("afk_scope:guild:" + message.author.id)
      .setLabel("This Server")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("afk_scope:global:" + message.author.id)
      .setLabel("All Servers")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("afk_cancel:" + message.author.id)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Danger),
  );

  return message.reply({ embeds: [embed], components: [row] });
}

async function handleAfkInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (
    !id.startsWith("afk_scope:") &&
    !id.startsWith("afk_dm:") &&
    !id.startsWith("afk_cancel:")
  ) {
    return false;
  }

  const parts = id.split(":");
  const action = parts[0];
  const ownerId = action === "afk_cancel" ? parts[1] : parts[2];
  if (ownerId && interaction.user.id !== ownerId) {
    await interaction.reply({
      content: "❌ This AFK setup menu is not for you.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const pending = afkPending.get(ownerId);
  if (!pending || Date.now() > pending.expiresAt) {
    afkPending.delete(ownerId);
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("AFK Setup Expired")
          .setDescription(
            "You took too long to choose. Please run `afk` again.",
          ),
      ],
      components: [],
    });
    return true;
  }

  if (action === "afk_cancel") {
    afkPending.delete(ownerId);
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("AFK Setup Cancelled")
          .setDescription("Your AFK status was not changed."),
      ],
      components: [],
    });
    return true;
  }

  if (action === "afk_scope") {
    pending.scope = parts[1] === "global" ? "global" : "guild";
    pending.expiresAt = Date.now() + 60_000;
    afkPending.set(ownerId, pending);

    const embed = new EmbedBuilder()
      .setColor(FILTER_COLOR_APPLIED)
      .setTitle("⚙️ AFK Setup")
      .setDescription(
        "Should I DM you when someone mentions you while you are AFK?",
      )
      .setFooter({ text: "You have 60 seconds to choose" });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("afk_dm:yes:" + ownerId)
        .setLabel("Yes, DM me")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("afk_dm:no:" + ownerId)
        .setLabel("No, do not DM")
        .setStyle(ButtonStyle.Danger),
    );

    await interaction.update({ embeds: [embed], components: [row] });
    return true;
  }

  if (action === "afk_dm") {
    const dmOnMention = parts[1] === "yes";
    const scope = pending.scope || "guild";
    const guildId = pending.guildId || interaction.guild?.id || "";
    const key =
      scope === "global"
        ? "global:" + ownerId
        : "guild:" + guildId + ":" + ownerId;

    afkState.set(key, {
      userId: ownerId,
      guildId,
      scope,
      reason: pending.reason || "AFK",
      dmOnMention,
      since: Date.now(),
    });
    saveAfkStore();
    afkPending.delete(ownerId);

    const embed = new EmbedBuilder()
      .setColor(FILTER_COLOR_APPLIED)
      .setTitle("☑️ AFK Status Set")
      .setDescription(
        "You are now AFK.\n\n" +
          "**Reason:** " +
          (pending.reason || "AFK") +
          "\n" +
          "**Scope:** " +
          (scope === "global" ? "All Servers" : "This Server") +
          "\n" +
          "**DM on Mention:** " +
          (dmOnMention ? "Yes" : "No"),
      )
      .setFooter({ text: "Send any message to remove your AFK status" });

    await interaction.update({ embeds: [embed], components: [] });
    return true;
  }

  return false;
}

async function handleAfkMessage(message, activePrefix = null) {
  if (!message || !message.guild || !message.author || message.author.bot)
    return false;
  const guildId = message.guild.id;
  const authorId = message.author.id;

  // Do not immediately remove AFK on the afk command itself
  const isAfkCmd = Boolean(
    activePrefix &&
    /^(afk|away)(?:\s|$)/i.test(
      String(message.content || "")
        .slice(activePrefix.length)
        .trimStart(),
    ),
  );

  if (!isAfkCmd) {
    const globalKey = "global:" + authorId;
    const guildKey = "guild:" + guildId + ":" + authorId;
    const entry = afkState.get(guildKey) || afkState.get(globalKey);
    if (entry) {
      afkState.delete(guildKey);
      afkState.delete(globalKey);
      saveAfkStore();
      const dur = formatAfkDuration(
        Date.now() - Number(entry.since || Date.now()),
      );
      await message
        .reply(
          "Welcome back <@" +
            authorId +
            ">! I've removed your AFK status. You were AFK for `" +
            dur +
            "`",
        )
        .catch(() => {});
    }
  }

  // Notify when mentioning AFK users
  const mentioned = message.mentions?.users;
  if (mentioned && mentioned.size > 0) {
    for (const user of mentioned.values()) {
      if (user.id === authorId || user.bot) continue;
      const entry =
        afkState.get("guild:" + guildId + ":" + user.id) ||
        afkState.get("global:" + user.id);
      if (!entry) continue;
      const dur = formatAfkDuration(
        Date.now() - Number(entry.since || Date.now()),
      );
      await message
        .reply({
          content:
            "**" +
            user.username +
            "** is currently AFK (`" +
            dur +
            "`) — Reason: " +
            (entry.reason || "AFK"),
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
      if (entry.dmOnMention) {
        const link = message.url
          ? "\n[Jump to message](" + message.url + ")"
          : "";
        user
          .send(
            "🔔 **" +
              message.author.tag +
              "** mentioned you in **#" +
              (message.channel?.name || "channel") +
              "** (" +
              message.guild.name +
              "):\n> " +
              String(message.content || "(no text)").slice(0, 400) +
              link,
          )
          .catch(() => {});
      }
    }
  }

  return false;
}

// ---------- AVATAR & BANNER ----------

async function handleAvatarCommand(message, args = []) {
  const { user } = await resolveUserInfoTarget(message, args);
  if (!user) return message.reply("❌ User nahi mila.");

  const displayUrl = user.displayAvatarURL({ size: 512, forceStatic: false });
  const pngUrl = user.displayAvatarURL({ extension: "png", size: 1024 });
  const jpgUrl = user.displayAvatarURL({ extension: "jpg", size: 1024 });
  const webpUrl = user.displayAvatarURL({ extension: "webp", size: 1024 });

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("👤 " + user.username + "'s Avatar")
    .setImage(displayUrl)
    .setFooter({ text: "ID: " + user.id });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("PNG")
      .setStyle(ButtonStyle.Link)
      .setURL(pngUrl),
    new ButtonBuilder()
      .setLabel("JPG")
      .setStyle(ButtonStyle.Link)
      .setURL(jpgUrl),
    new ButtonBuilder()
      .setLabel("WebP")
      .setStyle(ButtonStyle.Link)
      .setURL(webpUrl),
  );

  return message.reply({ embeds: [embed], components: [row] });
}

async function handleBannerCommand(message, args = []) {
  const { user } = await resolveUserInfoTarget(message, args);
  if (!user) return message.reply("❌ User nahi mila.");

  const bannerUrl = user.bannerURL?.({ size: 512, forceStatic: false }) || null;
  if (!bannerUrl) {
    return message.reply(user.username + " doesn't have a banner set!");
  }

  const pngUrl = user.bannerURL({ extension: "png", size: 1024 });
  const jpgUrl = user.bannerURL({ extension: "jpg", size: 1024 });
  const webpUrl = user.bannerURL({ extension: "webp", size: 1024 });

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("🖼️ " + user.username + "'s Banner")
    .setImage(bannerUrl)
    .setFooter({ text: "ID: " + user.id });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("PNG")
      .setStyle(ButtonStyle.Link)
      .setURL(pngUrl),
    new ButtonBuilder()
      .setLabel("JPG")
      .setStyle(ButtonStyle.Link)
      .setURL(jpgUrl),
    new ButtonBuilder()
      .setLabel("WebP")
      .setStyle(ButtonStyle.Link)
      .setURL(webpUrl),
  );

  return message.reply({ embeds: [embed], components: [row] });
}

// ---------- ADVANCED AUDIO EQUALIZER (15-BAND INTERACTIVE — SNITCH STYLE) ----------

const EQ_BAND_LABELS = [
  "25Hz",
  "40Hz",
  "63Hz",
  "100Hz",
  "160Hz",
  "250Hz",
  "400Hz",
  "630Hz",
  "1kHz",
  "1.6kHz",
  "2.5kHz",
  "4kHz",
  "6.3kHz",
  "10kHz",
  "16kHz",
];

const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Bass: [0.35, 0.3, 0.25, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Treble: [0, 0, 0, 0, 0, 0, 0, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.25, 0.2],
  Vocal: [
    -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.2, 0.15, 0.1, 0.05, 0, -0.05,
    -0.1,
  ],
  Electronic: [
    0.25, 0.2, 0.15, 0.05, 0, -0.05, 0, 0.05, 0.1, 0.15, 0.15, 0.2, 0.2, 0.15,
    0.1,
  ],
  Classical: [
    0.15, 0.1, 0.05, 0, 0, 0, -0.05, 0, 0.05, 0.1, 0.15, 0.15, 0.2, 0.2, 0.15,
  ],
  Rock: [
    0.2, 0.15, 0.1, 0.05, -0.05, -0.05, 0.05, 0.1, 0.15, 0.15, 0.15, 0.1, 0.1,
    0.1, 0.1,
  ],
  Acoustic: [
    0.1, 0.1, 0.05, 0.05, 0, 0.05, 0.1, 0.12, 0.12, 0.1, 0.1, 0.08, 0.05, 0.05,
    0.05,
  ],
  Pop: [
    -0.05, 0, 0.05, 0.1, 0.15, 0.15, 0.1, 0.05, 0, 0.05, 0.1, 0.12, 0.12, 0.1,
    0.05,
  ],
};

const eqSessions = new Map(); // key: guildId -> { ownerId, page, selected, profile, bands }

function formatEqBar(val) {
  const clamped = Math.max(-1, Math.min(1, Number(val) || 0));
  const totalSlots = 16;
  const filled = Math.round(((clamped + 1) / 2) * totalSlots);
  return "█".repeat(filled) + "░".repeat(totalSlots - filled);
}

function buildEqPayload(session, statusText = "") {
  const start = session.page * 5;
  const end = start + 5;
  const rows = [];
  for (let i = start; i < end; i++) {
    const label = EQ_BAND_LABELS[i].padEnd(6, " ");
    const val = Number(session.bands[i] || 0);
    const valStr = (val >= 0 ? " " : "") + val.toFixed(2);
    const mark = i === session.selected ? ">" : " ";
    rows.push(
      mark + label + "[" + valStr.padStart(5, " ") + "]: " + formatEqBar(val),
    );
  }

  const graph =
    "```text\n" +
    "Frequency Bands " +
    (start + 1) +
    " - " +
    end +
    " of 15\n\n" +
    rows.join("\n") +
    "\n```";

  const desc =
    graph +
    "\n**Instructions:**\n" +
    "1. Click on a frequency band button to select it\n" +
    "2. Use +/- buttons to adjust the selected band\n" +
    "3. Try preset buttons for quick sound profiles\n" +
    '4. Click "Apply" when satisfied with your EQ settings' +
    (statusText ? "\n\n" + statusText : "");

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("🎛️ Advanced Audio Equalizer")
    .setDescription(desc)
    .setFooter({
      text:
        "Page " +
        (session.page + 1) +
        "/3 | Bands " +
        (start + 1) +
        "-" +
        end +
        " | Current Profile: " +
        session.profile,
    })
    .setTimestamp();

  const oid = session.ownerId;
  const row1 = new ActionRowBuilder().addComponents(
    ["Flat", "Bass", "Treble", "Vocal", "Electronic"].map((p) =>
      new ButtonBuilder()
        .setCustomId("eq_pre:" + p + ":" + oid)
        .setLabel(p)
        .setStyle(
          session.profile === p ? ButtonStyle.Primary : ButtonStyle.Secondary,
        ),
    ),
  );

  const row2 = new ActionRowBuilder().addComponents(
    ["Classical", "Rock", "Acoustic", "Pop"].map((p) =>
      new ButtonBuilder()
        .setCustomId("eq_pre:" + p + ":" + oid)
        .setLabel(p)
        .setStyle(
          session.profile === p ? ButtonStyle.Primary : ButtonStyle.Secondary,
        ),
    ),
    new ButtonBuilder()
      .setCustomId("eq_act:apply:" + oid)
      .setLabel("Apply")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("eq_nav:prev:" + oid)
      .setLabel("Previous")
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(session.page <= 0),
    new ButtonBuilder()
      .setCustomId("eq_nav:next:" + oid)
      .setLabel("Next")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(session.page >= 2),
    new ButtonBuilder()
      .setCustomId("eq_act:reset:" + oid)
      .setLabel("Reset")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("eq_act:preview:" + oid)
      .setLabel("Preview")
      .setEmoji("🔊")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("eq_act:random:" + oid)
      .setLabel("Random")
      .setEmoji("🎲")
      .setStyle(ButtonStyle.Secondary),
  );

  const row4 = new ActionRowBuilder().addComponents(
    Array.from({ length: 5 }, (_, offset) => {
      const idx = start + offset;
      return new ButtonBuilder()
        .setCustomId("eq_band:" + idx + ":" + oid)
        .setLabel(EQ_BAND_LABELS[idx])
        .setStyle(
          session.selected === idx
            ? ButtonStyle.Primary
            : ButtonStyle.Secondary,
        );
    }),
  );

  const row5 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("eq_adj:-0.75:" + oid)
      .setLabel("-0.75")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("eq_adj:-0.25:" + oid)
      .setLabel("-0.25")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("eq_adj:0.25:" + oid)
      .setLabel("+0.25")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("eq_adj:0.75:" + oid)
      .setLabel("+0.75")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("eq_act:resetband:" + oid)
      .setLabel("Reset Band")
      .setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row1, row2, row3, row4, row5] };
}

async function applyEqToPlayer(player, bands) {
  const equalizer = bands.map((g, band) => ({
    band,
    gain: Math.max(-0.25, Math.min(1.0, Number(g) || 0)),
  }));
  if (typeof player.setFilters === "function") {
    await player.setFilters({ equalizer });
  } else if (typeof player.update === "function") {
    await player.update({ filters: { equalizer } });
  } else if (typeof player.setEqualizer === "function") {
    await player.setEqualizer(equalizer);
  }
}

async function handleEqualizerCommand(message) {
  if (!message.guild || !message.member) return;
  const prefix = detectUsedPrefix(message);

  if (!message.member.voice?.channelId) {
    return message.reply({ embeds: [buildVoiceRequiredEmbed()] });
  }

  const player = getActiveMusicPlayerByGuild(message.client, message.guild.id);
  if (!player) {
    return message.reply({ embeds: [buildNoPlayerEmbed(prefix)] });
  }

  const session = eqSessions.get(message.guild.id) || {
    ownerId: message.author.id,
    page: 0,
    selected: 0,
    profile: "Custom",
    bands: new Array(15).fill(0),
  };
  session.ownerId = message.author.id;
  eqSessions.set(message.guild.id, session);

  return message.reply(buildEqPayload(session));
}

async function handleEqualizerInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (
    !id.startsWith("eq_pre:") &&
    !id.startsWith("eq_nav:") &&
    !id.startsWith("eq_band:") &&
    !id.startsWith("eq_adj:") &&
    !id.startsWith("eq_act:")
  ) {
    return false;
  }

  const parts = id.split(":");
  const type = parts[0];
  const value = parts[1];
  const ownerId = parts[2];

  if (ownerId && interaction.user.id !== ownerId) {
    await interaction.reply({
      content: "❌ This equalizer menu is not for you.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const guild = interaction.guild;
  if (!guild) return true;

  const player = getActiveMusicPlayerByGuild(interaction.client, guild.id);
  if (!player) {
    await interaction.reply({
      embeds: [buildNoPlayerEmbed(process.env.DEFAULT_PREFIX || ".")],
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  let session = eqSessions.get(guild.id);
  if (!session) {
    session = {
      ownerId: interaction.user.id,
      page: 0,
      selected: 0,
      profile: "Custom",
      bands: new Array(15).fill(0),
    };
    eqSessions.set(guild.id, session);
  }

  let statusText = "";

  if (type === "eq_pre" && EQ_PRESETS[value]) {
    session.bands = [...EQ_PRESETS[value]];
    session.profile = value;
    statusText =
      "Preset loaded: **" + value + "** (click **Apply** or **Preview**).";
  } else if (type === "eq_nav") {
    session.page =
      value === "next"
        ? Math.min(2, session.page + 1)
        : Math.max(0, session.page - 1);
    session.selected = session.page * 5;
  } else if (type === "eq_band") {
    const idx = Number(value);
    if (Number.isInteger(idx) && idx >= 0 && idx < 15) session.selected = idx;
  } else if (type === "eq_adj") {
    const delta = Number(value) || 0;
    const next = Math.max(
      -1,
      Math.min(1, Number((session.bands[session.selected] + delta).toFixed(2))),
    );
    session.bands[session.selected] = next;
    session.profile = "Custom";
  } else if (type === "eq_act") {
    if (value === "reset") {
      session.bands = new Array(15).fill(0);
      session.profile = "Flat";
      await applyEqToPlayer(player, session.bands);
      statusText = "🔄 All EQ bands reset to Flat.";
    } else if (value === "resetband") {
      session.bands[session.selected] = 0;
      session.profile = "Custom";
      statusText =
        "Reset **" + EQ_BAND_LABELS[session.selected] + "** to `0.00`.";
    } else if (value === "random") {
      session.bands = Array.from({ length: 15 }, () =>
        Number((Math.random() * 1.2 - 0.25).toFixed(2)),
      );
      session.profile = "Random";
      statusText = "🎲 Random EQ curve generated (click **Apply** to hear it).";
    } else if (value === "preview" || value === "apply") {
      await applyEqToPlayer(player, session.bands);
      statusText =
        value === "apply"
          ? "✅ Equalizer applied (**" + session.profile + "**)!"
          : "🔊 Previewing **" + session.profile + "** EQ live.";
    }
  }

  eqSessions.set(guild.id, session);
  await interaction.update(buildEqPayload(session, statusText));
  return true;
}

// ==========================================
// SPOTIFY COMMANDS (DISABLED NOTICE — SNITCH STYLE)
// ==========================================

function sendSpotifyDisabledEmbed(message) {
  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle("Feature Disabled")
    .setDescription(
      "This feature is currently disabled due to some restrictions from Spotify. Kindly use `play <playlist url>`",
    )
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

const SPOTIFY_COMMANDS = new Set([
  "spotify-playlists",
  "spotify-playlist",
  "spl",
  "spotify-login",
  "sp-link",
  "sp-login",
  "spotify-unlink",
  "spotify-disconnect",
]);

const SPOTIFY_SUBCOMMANDS = new Set([
  "playlist",
  "playlists",
  "list",
  "link",
  "connect",
  "login",
  "disconnect",
  "unlink",
]);

// ==========================================
// UTILITY PACK 2: SNIPE, CHANGELOGS, SERVERINFO, ROLEINFO (SNITCH STYLE)
// ==========================================

const SNIPE_MAX_PER_CHANNEL = 10;
const snipeCache = new Map(); // channelId -> Array<{ id, authorTag, authorDisplayName, authorId, authorAvatar, content, imageUrl, sentAt, deletedAt }>

function recordDeletedMessage(message) {
  if (!message || !message.guild || !message.channelId) return;
  if (message.author?.bot || message.webhookId) return;

  const content = String(message.content || "").trim();
  const attachment = message.attachments?.first?.() || null;
  const imageUrl =
    attachment &&
    (attachment.contentType?.startsWith("image/") ||
      /\.(png|jpe?g|gif|webp)$/i.test(attachment.name || ""))
      ? attachment.url || attachment.proxyURL || null
      : null;

  if (!content && !imageUrl) return;

  const entry = {
    id: message.id || "0",
    authorUsername: message.author?.username || "Unknown",
    authorDisplayName:
      message.member?.displayName ||
      message.author?.globalName ||
      message.author?.username ||
      "Unknown",
    authorId: message.author?.id || "0",
    authorAvatar:
      message.author?.displayAvatarURL?.({ extension: "png", size: 128 }) ||
      null,
    content: content.slice(0, 2000),
    imageUrl,
    sentAt: message.createdTimestamp || Date.now(),
    deletedAt: Date.now(),
  };

  const list = snipeCache.get(message.channelId) || [];
  list.unshift(entry);
  if (list.length > SNIPE_MAX_PER_CHANNEL) list.length = SNIPE_MAX_PER_CHANNEL;
  snipeCache.set(message.channelId, list);
}

function buildSnipePayload(channelId, index, ownerId) {
  const list = snipeCache.get(channelId) || [];
  const total = list.length;
  const safeIndex = Math.max(0, Math.min(total - 1, Number(index) || 0));
  const entry = list[safeIndex];

  const sentUnix = Math.floor(entry.sentAt / 1000);
  const deletedUnix = Math.floor(entry.deletedAt / 1000);

  const lines = [
    `**Author:** ${entry.authorDisplayName} (<@${entry.authorId}>)`,
    `**User ID:** \`${entry.authorId}\``,
    "",
    `**Sent:** <t:${sentUnix}:F>`,
    `**Deleted:** <t:${deletedUnix}:R>`,
    "",
    "**Deleted Message:**",
    entry.content || "*[No text content]*",
  ];

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setAuthor({
      name: entry.authorUsername,
      iconURL: entry.authorAvatar || undefined,
    })
    .setDescription(lines.join("\n"))
    .setFooter({ text: `Snipe ${safeIndex + 1}/${total} • ID: ${entry.id}` });

  if (entry.imageUrl) embed.setImage(entry.imageUrl);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`snipe_nav:${channelId}:${safeIndex - 1}:${ownerId}`)
      .setEmoji("◀️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safeIndex <= 0),
    new ButtonBuilder()
      .setCustomId(`snipe_nav:${channelId}:${safeIndex + 1}:${ownerId}`)
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(safeIndex >= total - 1),
  );

  return { embeds: [embed], components: [row] };
}

async function handleSnipeCommand(message, args = []) {
  if (!message.guild || !message.channelId) return;
  const list = snipeCache.get(message.channelId) || [];
  if (!list.length) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("Nothing to Snipe")
          .setDescription(
            "No recently deleted messages were found in this channel.",
          )
          .setTimestamp(),
      ],
    });
  }

  const requested = Number(args[0]);
  const index =
    Number.isInteger(requested) && requested >= 1 ? requested - 1 : 0;
  return message.reply(
    buildSnipePayload(message.channelId, index, message.author.id),
  );
}

async function handleSnipeInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (!id.startsWith("snipe_nav:")) return false;

  const [, channelId, indexRaw, ownerId] = id.split(":");
  if (ownerId && interaction.user.id !== ownerId) {
    await interaction.reply({
      content:
        "❌ This snipe menu is not for you. Run `snipe` to view it yourself.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const list = snipeCache.get(channelId) || [];
  if (!list.length) {
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("Nothing to Snipe")
          .setDescription("Snipe history has cleared for this channel."),
      ],
      components: [],
    });
    return true;
  }

  await interaction.update(
    buildSnipePayload(channelId, Number(indexRaw) || 0, ownerId),
  );
  return true;
}

// ---------- CHANGELOGS (~changelogs) ----------

const CHANGELOGS_URL =
  process.env.CHANGELOGS_URL ||
  process.env.DASHBOARD_URL ||
  "http://localhost:3000/changelogs";

async function handleChangelogsCommand(message) {
  const description = [
    "**New Features & Modules:**",
    "1. **Snipe System**: Recover recently deleted messages with prev/next buttons! ☑️",
    "2. **Server & Role Info**: Detailed server stats, features, permissions & member lists! ☑️",
    "3. **15-Band Audio Equalizer**: Interactive EQ panel with live presets & preview! ☑️",
    "4. **24 Interactive Audio Filters**: Category dropdown menu for Lavalink v4 audio! ☑️",
    "5. **AFK System**: Server/global scope + optional DM on mention & auto welcome back! ☑️",
    "6. **Profile Utilities**: Avatar, Banner, Decoration & UserInfo with Nameplate card! ☑️",
    "7. **Universal Translator**: 100+ languages with 3-endpoint fallback! ☑️",
    "8. **AutoMod & AntiPing**: 40+ rules, Warn Heat, Lockdown & Ghost Ping logs! ☑️",
    "9. **EcoTop Team & Casino Games**: Crash, Limbo, Penalty, Mystery Box & more! ☑️",
    "",
    "**Improvements & Bug Fixes:**",
    "1. **Spotify Restricted Notice**: Clear notice directing users to `play <playlist url>`! ☑️",
    "2. **Translate Reliability**: Multi-endpoint fallback prevents rate-limit failures! ☑️",
    "3. **Counting Anti-Cheat**: Edit/delete detection and 1-count-per-member tracking! ☑️",
    "4. **Dynamic Time Units**: Smart Discord relative timestamps across cooldowns & logs! ☑️",
    "",
    `[View Full Changelogs](${CHANGELOGS_URL})`,
    "☑️ = Done & Tested • 🔁 = Done but not fully tested",
  ].join("\n");

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("🔥 What's new in Zenith V1.0.0?")
    .setDescription(description);

  return message.reply({ embeds: [embed] });
}

// ---------- SERVERINFO (~serverinfo / ~si) ----------

const VERIFICATION_LABELS = {
  0: "None",
  1: "Low",
  2: "Medium",
  3: "High",
  4: "Very High",
};

const CONTENT_FILTER_LABELS = {
  0: "Disabled",
  1: "Members Without Roles",
  2: "All Members",
};

const NSFW_LEVEL_LABELS = {
  0: "Default",
  1: "Explicit",
  2: "Safe",
  3: "Age Restricted",
};

const BOOST_TIER_LABELS = {
  0: "None",
  1: "Level 1",
  2: "Level 2",
  3: "Level 3",
};

const LOCALE_LABELS = {
  "en-US": "🇺🇸 United States",
  "en-GB": "🇬🇧 United Kingdom",
  hi: "🇮🇳 India",
  ur: "🇵🇰 Pakistan",
  de: "🇩🇪 Germany",
  fr: "🇫🇷 France",
  "es-ES": "🇪🇸 Spain",
  "pt-BR": "🇧🇷 Brazil",
  ru: "🇷🇺 Russia",
  ja: "🇯🇵 Japan",
  ko: "🇰🇷 South Korea",
  "zh-CN": "🇨🇳 China",
  tr: "🇹🇷 Turkey",
  id: "🇮🇩 Indonesia",
};

function formatGuildFeatureName(feature) {
  return String(feature || "")
    .toLowerCase()
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ")
    .replace(/\bUrl\b/g, "URL")
    .replace(/\bVip\b/g, "VIP")
    .replace(/\bKbps\b/g, "kbps")
    .replace(/\bFps\b/g, "fps")
    .replace(/\bMb\b/g, "MB");
}

async function handleServerInfoCommand(message) {
  const guild = message.guild;
  if (!guild) return;

  const owner = await guild.fetchOwner().catch(() => null);
  const createdUnix = Math.floor(guild.createdTimestamp / 1000);

  let humans = guild.members.cache.filter((m) => !m.user.bot).size;
  let bots = guild.members.cache.filter((m) => m.user.bot).size;
  if (
    guild.members.cache.size < guild.memberCount &&
    guild.memberCount <= 2000
  ) {
    const fetched = await guild.members.fetch().catch(() => null);
    if (fetched) {
      humans = fetched.filter((m) => !m.user.bot).size;
      bots = fetched.filter((m) => m.user.bot).size;
    }
  } else if (guild.members.cache.size < guild.memberCount) {
    humans = Math.max(0, guild.memberCount - bots);
  }

  const channels = guild.channels.cache;
  const textCount = channels.filter(
    (c) => c.type === ChannelType.GuildText,
  ).size;
  const voiceCount = channels.filter(
    (c) => c.type === ChannelType.GuildVoice,
  ).size;
  const announceCount = channels.filter(
    (c) => c.type === ChannelType.GuildAnnouncement,
  ).size;
  const stageCount = channels.filter(
    (c) => c.type === ChannelType.GuildStageVoice,
  ).size;
  const forumCount = channels.filter(
    (c) => c.type === ChannelType.GuildForum,
  ).size;
  const categoryCount = channels.filter(
    (c) => c.type === ChannelType.GuildCategory,
  ).size;
  const threadCount = channels.filter(
    (c) =>
      c.type === ChannelType.PublicThread ||
      c.type === ChannelType.PrivateThread ||
      c.type === ChannelType.AnnouncementThread,
  ).size;

  const emojis = guild.emojis.cache;
  const animatedEmojis = emojis.filter((e) => e.animated).size;
  const staticEmojis = emojis.size - animatedEmojis;
  const stickersCount = guild.stickers.cache.size;
  const rolesCount = guild.roles.cache.size;

  const generalLines = [
    "**General**",
    `**Name:** ${guild.name}`,
    `**ID:** \`${guild.id}\``,
    `**Owner:** ${owner?.user?.username || "Unknown"} (<@${guild.ownerId}>)`,
    `**Created:** <t:${createdUnix}:F> (<t:${createdUnix}:R>)`,
    `**Verification:** ${VERIFICATION_LABELS[guild.verificationLevel] || "None"}`,
    `**Content Filter:** ${CONTENT_FILTER_LABELS[guild.explicitContentFilter] || "Disabled"}`,
    `**NSFW Level:** ${NSFW_LEVEL_LABELS[guild.nsfwLevel] || "Default"}`,
    `**2FA Requirement:** ${guild.mfaLevel === 1 ? "Yes" : "No"}`,
    `**Has Bot Premium:** No`,
    `**Location:** ${LOCALE_LABELS[guild.preferredLocale] || guild.preferredLocale || "Unknown"}`,
  ];
  if (guild.vanityURLCode) {
    generalLines.push(`**Vanity URL:** discord.gg/${guild.vanityURLCode}`);
  }
  if (guild.description) {
    generalLines.push(`**Description:** ${guild.description}`);
  }

  const membersLines = [
    "**Members**",
    `**Total:** ${guild.memberCount}`,
    `**Humans:** ${humans}`,
    `**Bots:** ${bots}`,
  ];

  const channelsLines = [
    "**Channels**",
    `**Text:** ${textCount}`,
    `**Voice:** ${voiceCount}`,
    `**Announcement:** ${announceCount}`,
    `**Stage:** ${stageCount}`,
    `**Forum:** ${forumCount}`,
    `**Categories:** ${categoryCount}`,
    `**Threads:** ${threadCount}`,
    `**Total:** ${channels.size}`,
  ];

  const boostLines = [
    "**Boost Status**",
    `**Tier:** ${BOOST_TIER_LABELS[guild.premiumTier] || "None"}`,
    `**Boosts:** ${guild.premiumSubscriptionCount || 0}`,
  ];

  const extraLines = [
    "**Extras**",
    `**Total Emojis:** ${emojis.size} (Static: ${staticEmojis}, Animated: ${animatedEmojis})`,
    `**Stickers:** ${stickersCount}`,
    `**Roles:** ${rolesCount}`,
  ];

  const parts = [
    generalLines.join("\n"),
    membersLines.join("\n"),
    channelsLines.join("\n"),
    boostLines.join("\n"),
    extraLines.join("\n"),
  ];

  if (guild.features && guild.features.length > 0) {
    const featureStr = guild.features
      .map((f) => `\`${formatGuildFeatureName(f)}\``)
      .join(", ");
    const safeFeatures =
      featureStr.length > 900 ? featureStr.slice(0, 897) + "..." : featureStr;
    parts.push(`**Features [${guild.features.length}]**\n${safeFeatures}`);
  }

  const iconUrl = guild.iconURL({ size: 512, forceStatic: false });
  const bannerUrl = guild.bannerURL({ size: 1024, forceStatic: false });
  const splashUrl = guild.splashURL({ size: 1024, forceStatic: false });
  const discoveryUrl = guild.discoverySplashURL({
    size: 1024,
    forceStatic: false,
  });

  const assetLines = ["**Assets**"];
  if (iconUrl) assetLines.push(`**Server Icon:** [Icon](${iconUrl})`);
  if (bannerUrl) assetLines.push(`**Server Banner:** [Banner](${bannerUrl})`);
  if (splashUrl) assetLines.push(`**Invite Splash:** [Splash](${splashUrl})`);
  if (discoveryUrl)
    assetLines.push(`**Discovery Splash:** [Splash](${discoveryUrl})`);
  if (assetLines.length > 1) parts.push(assetLines.join("\n"));

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("⚙️ Server Information")
    .setDescription(parts.join("\n\n"));

  if (iconUrl) embed.setThumbnail(iconUrl);
  if (bannerUrl) embed.setImage(bannerUrl);

  return message.reply({ embeds: [embed] });
}

// ---------- ROLEINFO (~roleinfo / ~ri) ----------

async function handleRoleInfoCommand(message, args = []) {
  const guild = message.guild;
  if (!guild) return;

  if (!args.length && !message.mentions.roles?.size) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("Invalid Usage")
          .setDescription("Please mention a role or provide a role ID.")
          .setTimestamp(),
      ],
    });
  }

  let role = message.mentions.roles?.first() || null;
  if (!role && args[0]) {
    const cleaned = String(args[0])
      .replace(/[<@&>]/g, "")
      .trim();
    if (/^\d{17,20}$/.test(cleaned)) {
      role =
        guild.roles.cache.get(cleaned) ||
        (await guild.roles.fetch(cleaned).catch(() => null));
    } else {
      const lower = args.join(" ").toLowerCase();
      role =
        guild.roles.cache.find((r) => r.name.toLowerCase() === lower) ||
        guild.roles.cache.find((r) => r.name.toLowerCase().includes(lower)) ||
        null;
    }
  }

  if (!role) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(FILTER_COLOR_NO_VC)
          .setTitle("Role Not Found")
          .setDescription(
            "Could not find a role matching that mention, ID, or name.",
          )
          .setTimestamp(),
      ],
    });
  }

  const createdUnix = Math.floor(role.createdTimestamp / 1000);
  const allPerms = role.permissions.toArray().map(formatPermName);
  const keyPerms = UI_KEY_PERMISSIONS.filter((p) =>
    role.permissions.has(p),
  ).map(formatPermName);

  const memberMentions = [...role.members.values()].map((m) => `<@${m.id}>`);
  let membersDisplay = "None";
  if (memberMentions.length > 0) {
    let built = "";
    let shown = 0;
    for (const mention of memberMentions) {
      const next = built ? `${built}, ${mention}` : mention;
      if (next.length > 500) break;
      built = next;
      shown++;
    }
    const remaining = memberMentions.length - shown;
    membersDisplay =
      remaining > 0 ? `${built} ... and **${remaining}** more` : built;
  }

  const keyPermText = keyPerms.length
    ? keyPerms.map((p) => `\`${p}\``).join(", ")
    : "None";
  const allPermText = allPerms.length
    ? allPerms.map((p) => `\`${p}\``).join(", ")
    : "None";

  const description = [
    "**General Details**",
    `**Name:** ${role.name}`,
    `**ID:** \`${role.id}\``,
    `**Mention:** <@&${role.id}>`,
    `**Color:** \`${role.hexColor}\``,
    `**Created:** <t:${createdUnix}:F> (<t:${createdUnix}:R>)`,
    "",
    "**Settings**",
    `**Position:** ${role.position}`,
    `**Hoisted:** ${role.hoist ? "Yes" : "No"}`,
    `**Mentionable:** ${role.mentionable ? "Yes" : "No"}`,
    `**Managed:** ${role.managed ? "Yes" : "No"}`,
    `**Permissions Bitfield:** \`${role.permissions.bitfield.toString()}\``,
    "",
    "**Key Permissions**",
    keyPermText,
    "",
    `**All Permissions [${allPerms.length}]**`,
    allPermText.length > 1500
      ? allPermText.slice(0, 1497) + "..."
      : allPermText,
    "",
    `**Members [${role.members.size}]**`,
    membersDisplay,
  ].join("\n");

  const embed = new EmbedBuilder()
    .setColor(FILTER_COLOR_APPLIED)
    .setTitle("⚙️ Role Information")
    .setDescription(description);

  return message.reply({ embeds: [embed] });
}

// ==========================================
// MODERATION SUITE (SNITCH STYLE)
// ban, unban, kick, mute, unmute, warn, modlogs, nicklock, nickunlock, voteban, votekick
// ==========================================

const MODLOGS_FILE = path.join(__dirname, "modlogs.json");
const NICKLOCKS_FILE = path.join(__dirname, "nicklocks.json");
const MOD_RED = 0xed4245;
const MOD_ORANGE = 0xf17c67;
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

function readModStore() {
  const data = readJson(MODLOGS_FILE);
  if (!Number.isInteger(data._lastCaseId)) data._lastCaseId = 1000;
  if (!data.guilds || typeof data.guilds !== "object") data.guilds = {};
  return data;
}

function addModCase(
  guildId,
  { userId, username, modId, modUsername, action, reason, duration },
) {
  const store = readModStore();
  store._lastCaseId += 1;
  const caseId = store._lastCaseId;
  if (!store.guilds[guildId]) store.guilds[guildId] = {};
  if (!Array.isArray(store.guilds[guildId][userId]))
    store.guilds[guildId][userId] = [];

  const entry = {
    caseId,
    userId,
    username: username || "Unknown",
    modId,
    modUsername: modUsername || "Unknown",
    action,
    reason: reason || "No reason provided",
    duration: duration || null,
    timestamp: Date.now(),
  };
  store.guilds[guildId][userId].unshift(entry);
  writeJson(MODLOGS_FILE, store);
  return entry;
}

function parseModDuration(input) {
  const raw = String(input || "")
    .trim()
    .toLowerCase();
  const match = raw.match(
    /^(\d+)(s|sec|secs|m|min|mins|h|hr|hrs|d|day|days|w|wk|wks)$/i,
  );
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = match[2][0];
  const mult =
    unit === "s"
      ? 1000
      : unit === "m"
        ? 60 * 1000
        : unit === "h"
          ? 60 * 60 * 1000
          : unit === "d"
            ? 24 * 60 * 60 * 1000
            : 7 * 24 * 60 * 60 * 1000;
  const ms = num * mult;
  const shortLabel = `${num}${unit}`;
  return { ms, label: shortLabel };
}

function isModInvalidEmbed(description) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Invalid Usage")
    .setDescription(description)
    .setTimestamp();
}

function isModFailEmbed(description) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Action Failed")
    .setDescription(description)
    .setTimestamp();
}

function hasModPerm(member, perm) {
  if (!member) return false;
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(perm)
  );
}

function extractLeadingUserIds(args = []) {
  const ids = [];
  let idx = 0;
  while (idx < args.length) {
    const cleaned = String(args[idx])
      .replace(/[<@!>]/g, "")
      .trim();
    if (/^\d{17,20}$/.test(cleaned)) {
      if (!ids.includes(cleaned)) ids.push(cleaned);
      idx++;
    } else {
      break;
    }
  }
  return { ids, rest: args.slice(idx) };
}

// ---------- BAN ----------
async function handleBanCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.BanMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Ban Members** permission to use this command.",
        ),
      ],
    });
  }
  if (
    !message.guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed("I need **Ban Members** permission to ban members."),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide one or more user mentions or IDs.\nExample: `ban @user1 @user2 [reason]`",
        ),
      ],
    });
  }

  const reason = rest.join(" ").trim() || "No reason provided";
  const results = [];

  for (const userId of ids) {
    if (userId === message.author.id) {
      results.push({ ok: false, id: userId, err: "You cannot ban yourself." });
      continue;
    }
    if (userId === message.client.user.id) {
      results.push({ ok: false, id: userId, err: "I cannot ban myself." });
      continue;
    }

    const member = await message.guild.members.fetch(userId).catch(() => null);
    const user =
      member?.user ||
      (await message.client.users.fetch(userId).catch(() => null));
    if (member && !member.bannable) {
      results.push({
        ok: false,
        id: userId,
        err: "Cannot ban this user (role hierarchy or permissions).",
      });
      continue;
    }

    try {
      await message.guild.members.ban(userId, {
        reason: `${message.author.tag}: ${reason}`,
      });
      const logged = addModCase(message.guild.id, {
        userId,
        username: user?.username || userId,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "BAN",
        reason,
      });

      const embed = new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("🔨 Member Banned")
        .addFields(
          {
            name: "👤 Target",
            value: `<@${userId}>\n(${user?.tag || user?.username || userId})`,
            inline: true,
          },
          {
            name: "🛡️ Moderator",
            value: `<@${message.author.id}>\n(${message.author.username})`,
            inline: true,
          },
          { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: true },
          { name: "📝 Reason", value: reason, inline: false },
        )
        .setTimestamp();

      const avatar = user?.displayAvatarURL?.({
        size: 256,
        forceStatic: false,
      });
      if (avatar) embed.setThumbnail(avatar);
      results.push({ ok: true, embed });
    } catch (error) {
      results.push({
        ok: false,
        id: userId,
        err: error.message || "Unknown error",
      });
    }
  }

  for (const r of results) {
    if (r.ok) {
      await message.reply({ embeds: [r.embed] }).catch(() => {});
    } else {
      await message
        .reply({ embeds: [isModFailEmbed(`Failed for <@${r.id}>: ${r.err}`)] })
        .catch(() => {});
    }
  }
}

// ---------- UNBAN ----------
async function handleUnbanCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.BanMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Ban Members** permission to use this command.",
        ),
      ],
    });
  }
  if (
    !message.guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed("I need **Ban Members** permission to unban users."),
      ],
    });
  }

  const userId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(userId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide a valid user ID.\nExample: `unban <userId> [reason]`",
        ),
      ],
    });
  }

  const reason = args.slice(1).join(" ").trim() || "No reason provided";
  try {
    const banInfo = await message.guild.bans.fetch(userId).catch(() => null);
    if (!banInfo) {
      return message.reply({
        embeds: [isModFailEmbed("That user is not banned in this server.")],
      });
    }
    await message.guild.members.unban(
      userId,
      `${message.author.tag}: ${reason}`,
    );
    const logged = addModCase(message.guild.id, {
      userId,
      username: banInfo.user.username,
      modId: message.author.id,
      modUsername: message.author.username,
      action: "UNBAN",
      reason,
    });

    const embed = new EmbedBuilder()
      .setColor(MOD_ORANGE)
      .setTitle("✅ User Unbanned")
      .addFields(
        {
          name: "👤 Target",
          value: `<@${userId}>\n(${banInfo.user.username})`,
          inline: true,
        },
        {
          name: "🛡️ Moderator",
          value: `<@${message.author.id}>\n(${message.author.username})`,
          inline: true,
        },
        { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: true },
        { name: "📝 Reason", value: reason, inline: false },
      )
      .setThumbnail(
        banInfo.user.displayAvatarURL({ size: 256, forceStatic: false }),
      )
      .setTimestamp();

    return message.reply({ embeds: [embed] });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to unban user: ${error.message}`)],
    });
  }
}

// ---------- KICK ----------
async function handleKickCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.KickMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Kick Members** permission to use this command.",
        ),
      ],
    });
  }
  if (
    !message.guild.members.me?.permissions.has(PermissionFlagsBits.KickMembers)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed("I need **Kick Members** permission to kick members."),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide one or more user mentions or IDs.\nExample: `kick @user1 @user2 [reason]`",
        ),
      ],
    });
  }

  const reason = rest.join(" ").trim() || "No reason provided";

  for (const userId of ids) {
    if (userId === message.author.id) {
      await message
        .reply({ embeds: [isModFailEmbed("You cannot kick yourself.")] })
        .catch(() => {});
      continue;
    }
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(`Member <@${userId}> not found in this server.`),
          ],
        })
        .catch(() => {});
      continue;
    }
    if (!member.kickable) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(
              `Cannot kick <@${userId}> (role hierarchy or permissions).`,
            ),
          ],
        })
        .catch(() => {});
      continue;
    }

    try {
      await member.kick(`${message.author.tag}: ${reason}`);
      const logged = addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "KICK",
        reason,
      });

      const embed = new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("👢 Member Kicked")
        .addFields(
          {
            name: "👤 Target",
            value: `<@${userId}>\n(${member.user.username})`,
            inline: true,
          },
          {
            name: "🛡️ Moderator",
            value: `<@${message.author.id}>\n(${message.author.username})`,
            inline: true,
          },
          { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: true },
          { name: "📝 Reason", value: reason, inline: false },
        )
        .setThumbnail(
          member.user.displayAvatarURL({ size: 256, forceStatic: false }),
        )
        .setTimestamp();

      await message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(`Failed to kick <@${userId}>: ${error.message}`),
          ],
        })
        .catch(() => {});
    }
  }
}

// ---------- MUTE / TIMEOUT ----------
async function handleMuteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ModerateMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Timeout Members** permission to use this command.",
        ),
      ],
    });
  }
  if (
    !message.guild.members.me?.permissions.has(
      PermissionFlagsBits.ModerateMembers,
    )
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "I need **Timeout Members** permission to mute members.",
        ),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  const parsedDur = rest.length ? parseModDuration(rest[0]) : null;
  if (!ids.length || !parsedDur) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide one or more user mentions or IDs, followed by the duration and a reason.\nExample: `mute @user1 @user2 10m Spamming`",
        ),
      ],
    });
  }

  if (parsedDur.ms > MAX_TIMEOUT_MS) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "Maximum timeout duration allowed by Discord is **28 days** (`28d`).",
        ),
      ],
    });
  }

  const reason = rest.slice(1).join(" ").trim() || "No reason provided";

  for (const userId of ids) {
    if (userId === message.author.id) {
      await message
        .reply({ embeds: [isModFailEmbed("You cannot mute yourself.")] })
        .catch(() => {});
      continue;
    }
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(`Member <@${userId}> not found in this server.`),
          ],
        })
        .catch(() => {});
      continue;
    }
    if (!member.moderatable) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(
              `Cannot mute <@${userId}> (role hierarchy or permissions).`,
            ),
          ],
        })
        .catch(() => {});
      continue;
    }

    try {
      await member.timeout(parsedDur.ms, `${message.author.tag}: ${reason}`);
      const logged = addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "MUTE",
        reason,
        duration: parsedDur.label,
      });

      const embed = new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("🤐 Member Muted")
        .addFields(
          {
            name: "👤 Target",
            value: `<@${userId}>\n(${member.user.username})`,
            inline: true,
          },
          {
            name: "🛡️ Moderator",
            value: `<@${message.author.id}>\n(${message.author.username})`,
            inline: true,
          },
          {
            name: "⏱️ Duration",
            value: `\`${parsedDur.label}\``,
            inline: true,
          },
          { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: false },
          { name: "📝 Reason", value: reason, inline: false },
        )
        .setThumbnail(
          member.user.displayAvatarURL({ size: 256, forceStatic: false }),
        )
        .setTimestamp();

      await message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(`Failed to mute <@${userId}>: ${error.message}`),
          ],
        })
        .catch(() => {});
    }
  }
}

// ---------- UNMUTE ----------
async function handleUnmuteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ModerateMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Timeout Members** permission to use this command.",
        ),
      ],
    });
  }
  if (
    !message.guild.members.me?.permissions.has(
      PermissionFlagsBits.ModerateMembers,
    )
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "I need **Timeout Members** permission to unmute members.",
        ),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide one or more user mentions or IDs.\nExample: `unmute @user1 [reason]`",
        ),
      ],
    });
  }

  const reason = rest.join(" ").trim() || "No reason provided";

  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      await message
        .reply({ embeds: [isModFailEmbed(`Member <@${userId}> not found.`)] })
        .catch(() => {});
      continue;
    }
    if (!member.moderatable) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(
              `Cannot unmute <@${userId}> (role hierarchy or permissions).`,
            ),
          ],
        })
        .catch(() => {});
      continue;
    }

    try {
      await member.timeout(null, `${message.author.tag}: ${reason}`);
      const logged = addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "UNMUTE",
        reason,
      });

      const embed = new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("🔊 Member Unmuted")
        .addFields(
          {
            name: "👤 Target",
            value: `<@${userId}>\n(${member.user.username})`,
            inline: true,
          },
          {
            name: "🛡️ Moderator",
            value: `<@${message.author.id}>\n(${message.author.username})`,
            inline: true,
          },
          { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: true },
          { name: "📝 Reason", value: reason, inline: false },
        )
        .setThumbnail(
          member.user.displayAvatarURL({ size: 256, forceStatic: false }),
        )
        .setTimestamp();

      await message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      await message
        .reply({
          embeds: [
            isModFailEmbed(`Failed to unmute <@${userId}>: ${error.message}`),
          ],
        })
        .catch(() => {});
    }
  }
}

// ---------- WARN ----------
async function handleWarnCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ModerateMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Timeout Members** permission to warn members.",
        ),
      ],
    });
  }

  const sub = String(args[0] || "").toLowerCase();
  if (sub === "list") {
    const targetId = String(args[1] || message.author.id)
      .replace(/[<@!>]/g, "")
      .trim();
    const store = readModStore();
    const warns = (store.guilds[message.guild.id]?.[targetId] || []).filter(
      (c) => c.action === "WARN",
    );
    const user = await message.client.users.fetch(targetId).catch(() => null);
    if (!warns.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("No Warnings")
            .setDescription(
              `There are no warnings for **${user?.username || targetId}**.`,
            )
            .setTimestamp(),
        ],
      });
    }
    const lines = warns.slice(0, 15).map((w) => {
      const ts = Math.floor(w.timestamp / 1000);
      return `**#${w.caseId}** • <t:${ts}:R> — by <@${w.modId}>\n> ${w.reason}`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(
            `⚠️ Warnings for ${user?.username || targetId} (${warns.length})`,
          )
          .setDescription(lines.join("\n\n"))
          .setTimestamp(),
      ],
    });
  }

  if (sub === "remove" || sub === "del" || sub === "delete") {
    const caseId = Number(String(args[1] || "").replace(/^#/, ""));
    if (!Number.isInteger(caseId)) {
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `warn remove <caseId>`")],
      });
    }
    const store = readModStore();
    const guildMap = store.guilds[message.guild.id] || {};
    let removed = false;
    for (const uid of Object.keys(guildMap)) {
      const before = guildMap[uid].length;
      guildMap[uid] = guildMap[uid].filter(
        (c) => !(c.caseId === caseId && c.action === "WARN"),
      );
      if (guildMap[uid].length < before) {
        removed = true;
        break;
      }
    }
    if (!removed) {
      return message.reply({
        embeds: [isModFailEmbed(`Warning case \`#${caseId}\` not found.`)],
      });
    }
    writeJson(MODLOGS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("Warning Removed")
          .setDescription(`Removed warning case \`#${caseId}\`.`)
          .setTimestamp(),
      ],
    });
  }

  if (sub === "clear") {
    const targetId = String(args[1] || "")
      .replace(/[<@!>]/g, "")
      .trim();
    if (!/^\d{17,20}$/.test(targetId)) {
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `warn clear <@user|userId>`")],
      });
    }
    const store = readModStore();
    const list = store.guilds[message.guild.id]?.[targetId] || [];
    const remaining = list.filter((c) => c.action !== "WARN");
    const clearedCount = list.length - remaining.length;
    if (store.guilds[message.guild.id]) {
      store.guilds[message.guild.id][targetId] = remaining;
      writeJson(MODLOGS_FILE, store);
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("Warnings Cleared")
          .setDescription(
            `Cleared **${clearedCount}** warning(s) for <@${targetId}>.`,
          )
          .setTimestamp(),
      ],
    });
  }

  const targetId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Provide a user mention or ID and a reason.\nExample: `warn @user [reason]`\nManage: `warn list @user`, `warn remove <caseId>`, `warn clear @user`",
        ),
      ],
    });
  }

  const reason = args.slice(1).join(" ").trim() || "No reason provided";
  const user = await message.client.users.fetch(targetId).catch(() => null);
  const logged = addModCase(message.guild.id, {
    userId: targetId,
    username: user?.username || targetId,
    modId: message.author.id,
    modUsername: message.author.username,
    action: "WARN",
    reason,
  });

  const store = readModStore();
  const warnCount = (store.guilds[message.guild.id]?.[targetId] || []).filter(
    (c) => c.action === "WARN",
  ).length;

  const embed = new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle("⚠️ Member Warned")
    .addFields(
      {
        name: "👤 Target",
        value: `<@${targetId}>\n(${user?.username || targetId})`,
        inline: true,
      },
      {
        name: "🛡️ Moderator",
        value: `<@${message.author.id}>\n(${message.author.username})`,
        inline: true,
      },
      { name: "🆔 Case ID", value: `\`#${logged.caseId}\``, inline: true },
      { name: "📊 Total Warnings", value: `\`${warnCount}\``, inline: true },
      { name: "📝 Reason", value: reason, inline: false },
    )
    .setTimestamp();

  const avatar = user?.displayAvatarURL?.({ size: 256, forceStatic: false });
  if (avatar) embed.setThumbnail(avatar);

  user
    ?.send(
      `⚠️ You were warned in **${message.guild.name}** (Case \`#${logged.caseId}\`).\n**Reason:** ${reason}`,
    )
    .catch(() => {});

  return message.reply({ embeds: [embed] });
}

// ---------- MODLOGS ----------
async function handleModLogsCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ModerateMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Timeout Members** permission to view mod logs.",
        ),
      ],
    });
  }

  const sub = String(args[0] || "").toLowerCase();
  if (sub === "remove" || sub === "delete" || sub === "del") {
    const caseId = Number(String(args[1] || "").replace(/^#/, ""));
    if (!Number.isInteger(caseId)) {
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `modlogs remove <caseId>`")],
      });
    }
    const store = readModStore();
    const guildMap = store.guilds[message.guild.id] || {};
    let removed = false;
    for (const uid of Object.keys(guildMap)) {
      const before = guildMap[uid].length;
      guildMap[uid] = guildMap[uid].filter((c) => c.caseId !== caseId);
      if (guildMap[uid].length < before) {
        removed = true;
        break;
      }
    }
    if (!removed) {
      return message.reply({
        embeds: [isModFailEmbed(`Case \`#${caseId}\` was not found.`)],
      });
    }
    writeJson(MODLOGS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("Log Removed")
          .setDescription(`Successfully removed moderation log \`#${caseId}\`.`)
          .setTimestamp(),
      ],
    });
  }

  if (sub === "clear") {
    const targetId = String(args[1] || "")
      .replace(/[<@!>]/g, "")
      .trim();
    if (!/^\d{17,20}$/.test(targetId)) {
      return message.reply({
        embeds: [
          isModInvalidEmbed("Please mention a user or provide a valid ID."),
        ],
      });
    }
    const store = readModStore();
    if (store.guilds[message.guild.id]) {
      delete store.guilds[message.guild.id][targetId];
      writeJson(MODLOGS_FILE, store);
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("Logs Cleared")
          .setDescription(`Cleared all moderation logs for <@${targetId}>.`)
          .setTimestamp(),
      ],
    });
  }

  const targetId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed("Please mention a user or provide a valid ID."),
      ],
    });
  }

  const user = await message.client.users.fetch(targetId).catch(() => null);
  const store = readModStore();
  const logs = store.guilds[message.guild.id]?.[targetId] || [];

  if (!logs.length) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("No Logs")
          .setDescription(
            `There are no moderation logs for **${user?.username || targetId}**.`,
          )
          .setTimestamp(),
      ],
    });
  }

  const lines = logs.slice(0, 15).map((entry) => {
    const ts = Math.floor(entry.timestamp / 1000);
    const dur = entry.duration ? ` (${entry.duration})` : "";
    return `**#${entry.caseId} • ${entry.action}${dur}** — <t:${ts}:R>\nModerator: <@${entry.modId}> • Reason: ${entry.reason}`;
  });

  const embed = new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle(
      `📋 Moderation Logs — ${user?.username || targetId} (${logs.length})`,
    )
    .setDescription(lines.join("\n\n"))
    .setFooter({ text: "Use modlogs remove <caseId> to delete a case" })
    .setTimestamp();

  const avatar = user?.displayAvatarURL?.({ size: 256, forceStatic: false });
  if (avatar) embed.setThumbnail(avatar);

  return message.reply({ embeds: [embed] });
}

// ---------- NICKLOCK & NICKUNLOCK ----------
function readNickLocks() {
  const data = readJson(NICKLOCKS_FILE);
  return data && typeof data === "object" ? data : {};
}

function writeNickLocks(data) {
  writeJson(NICKLOCKS_FILE, data);
}

async function handleNickLockCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageNicknames)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Manage Nicknames** permission to use this command.",
        ),
      ],
    });
  }

  if (!args.length) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Please provide correct arguments!\n\n" +
            "**Usage:**\n" +
            "• Lock Nick: `nicklock <@user|userid> <nick> [duration]` (e.g. `1d`, `2hr`)\n" +
            "• List: `nicklock list`",
        ),
      ],
    });
  }

  if (String(args[0]).toLowerCase() === "list") {
    const locks = readNickLocks()[message.guild.id] || {};
    const entries = Object.entries(locks).filter(
      ([, info]) => !info.expiresAt || info.expiresAt > Date.now(),
    );
    if (!entries.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("Locked Nicknames")
            .setDescription("No nicknames are currently locked in this server.")
            .setTimestamp(),
        ],
      });
    }
    const lines = entries.map(([uid, info]) => {
      const exp = info.expiresAt
        ? `<t:${Math.floor(info.expiresAt / 1000)}:R>`
        : "`Permanent`";
      return `• <@${uid}> → **${info.nickname}** (Expires: ${exp})`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(`🔒 Locked Nicknames (${entries.length})`)
          .setDescription(lines.join("\n"))
          .setTimestamp(),
      ],
    });
  }

  const targetId = String(args[0])
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId) || args.length < 2) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Please provide correct arguments!\n\n" +
            "**Usage:**\n" +
            "• Lock Nick: `nicklock <@user|userid> <nick> [duration]` (e.g. `1d`, `2hr`)\n" +
            "• List: `nicklock list`",
        ),
      ],
    });
  }

  const member = await message.guild.members.fetch(targetId).catch(() => null);
  if (!member) {
    return message.reply({
      embeds: [isModFailEmbed("Member not found in this server.")],
    });
  }

  let durationInfo = null;
  let nickTokens = args.slice(1);
  if (nickTokens.length > 1) {
    const maybeDur = parseModDuration(nickTokens[nickTokens.length - 1]);
    if (maybeDur) {
      durationInfo = maybeDur;
      nickTokens = nickTokens.slice(0, -1);
    }
  }

  const lockedNick = nickTokens.join(" ").trim().slice(0, 32);
  if (!lockedNick) {
    return message.reply({
      embeds: [isModInvalidEmbed("Please provide a valid nickname to lock.")],
    });
  }

  if (!member.manageable) {
    return message.reply({
      embeds: [isModFailEmbed("Failed to set nickname: Missing Permissions")],
    });
  }

  try {
    await member.setNickname(lockedNick, `Nicklock by ${message.author.tag}`);
  } catch (error) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `Failed to set nickname: ${error.message || "Missing Permissions"}`,
        ),
      ],
    });
  }

  const allLocks = readNickLocks();
  if (!allLocks[message.guild.id]) allLocks[message.guild.id] = {};
  const expiresAt = durationInfo ? Date.now() + durationInfo.ms : null;
  allLocks[message.guild.id][targetId] = {
    nickname: lockedNick,
    lockedBy: message.author.id,
    expiresAt,
    createdAt: Date.now(),
  };
  writeNickLocks(allLocks);

  const expiresText = expiresAt
    ? `<t:${Math.floor(expiresAt / 1000)}:R> (\`${durationInfo.label}\`)`
    : "`Permanent`";

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("Nickname Locked")
        .setDescription(
          `Successfully locked nickname for **${member.user.username}** to **"${lockedNick}"**.\n\n` +
            `⏳ **Expires:** ${expiresText}`,
        )
        .setTimestamp(),
    ],
  });
}

async function handleNickUnlockCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageNicknames)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Manage Nicknames** permission to use this command.",
        ),
      ],
    });
  }

  const targetId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [isModInvalidEmbed("Format: `nickunlock <@user|userid>`")],
    });
  }

  const allLocks = readNickLocks();
  const guildLocks = allLocks[message.guild.id] || {};
  if (!guildLocks[targetId]) {
    return message.reply({
      embeds: [isModFailEmbed("That user does not have a locked nickname.")],
    });
  }

  delete guildLocks[targetId];
  allLocks[message.guild.id] = guildLocks;
  writeNickLocks(allLocks);

  const user = await message.client.users.fetch(targetId).catch(() => null);
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("Nickname Unlocked")
        .setDescription(
          `Successfully unlocked nickname for **${user?.username || targetId}**. They can now change their nickname again.`,
        )
        .setTimestamp(),
    ],
  });
}

async function handleNicklockMemberUpdate(oldMember, newMember) {
  if (!newMember?.guild || newMember.user?.bot) return;
  if (oldMember.nickname === newMember.nickname) return;

  const allLocks = readNickLocks();
  const entry = allLocks[newMember.guild.id]?.[newMember.id];
  if (!entry) return;

  if (entry.expiresAt && Date.now() >= entry.expiresAt) {
    delete allLocks[newMember.guild.id][newMember.id];
    writeNickLocks(allLocks);
    return;
  }

  if (newMember.nickname !== entry.nickname && newMember.manageable) {
    await newMember
      .setNickname(entry.nickname, "Nickname is locked")
      .catch(() => {});
  }
}

// ---------- VOTEBAN & VOTEKICK ----------
const VOTE_REQUIRED = 5;
const activeModVotes = new Map(); // voteId -> { type, guildId, targetId, targetName, reason, startedBy, voters: Set, expiresAt }

function buildVotePayload(voteId, vote, finishedText = null) {
  const label = vote.type === "ban" ? "Vote Ban" : "Vote Kick";
  const count = vote.voters.size;
  const expiresUnix = Math.floor(vote.expiresAt / 1000);

  const embed = new EmbedBuilder()
    .setColor(finishedText ? MOD_ORANGE : MOD_RED)
    .setTitle(vote.type === "ban" ? "🔨 " + label : "👢 " + label)
    .setDescription(
      finishedText ||
        `Vote to **${vote.type}** <@${vote.targetId}> (**${vote.targetName}**)\n` +
          `**Reason:** ${vote.reason}\n` +
          `**Votes:** \`${count}/${VOTE_REQUIRED}\`\n` +
          `**Ends:** <t:${expiresUnix}:R>`,
    )
    .setFooter({ text: `Started by ID: ${vote.startedBy}` })
    .setTimestamp();

  const components = finishedText
    ? []
    : [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`modvote_yes:${voteId}`)
            .setLabel(`Vote (${count}/${VOTE_REQUIRED})`)
            .setEmoji("👍")
            .setStyle(ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId(`modvote_cancel:${voteId}`)
            .setLabel("Cancel")
            .setStyle(ButtonStyle.Secondary),
        ),
      ];

  return { embeds: [embed], components };
}

async function handleVoteModCommand(message, args = [], type = "kick") {
  if (!message.guild || !message.member) return;
  const neededPerm =
    type === "ban"
      ? PermissionFlagsBits.BanMembers
      : PermissionFlagsBits.KickMembers;
  if (!message.guild.members.me?.permissions.has(neededPerm)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `I need **${type === "ban" ? "Ban Members" : "Kick Members"}** permission for \`vote${type}\`.`,
        ),
      ],
    });
  }

  const targetId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          `Provide a user mention or ID.\nExample: \`vote${type} @user [reason]\``,
        ),
      ],
    });
  }

  const member = await message.guild.members.fetch(targetId).catch(() => null);
  if (!member) {
    return message.reply({
      embeds: [isModFailEmbed("Member not found in this server.")],
    });
  }
  if (
    (type === "ban" && !member.bannable) ||
    (type === "kick" && !member.kickable)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(`I cannot ${type} that member due to role hierarchy.`),
      ],
    });
  }

  const reason = args.slice(1).join(" ").trim() || "Voted by community";
  const voteId = `${message.id}`;
  const vote = {
    type,
    guildId: message.guild.id,
    targetId: member.id,
    targetName: member.user.username,
    reason,
    startedBy: message.author.id,
    voters: new Set([message.author.id]),
    expiresAt: Date.now() + 60_000,
  };
  activeModVotes.set(voteId, vote);
  setTimeout(() => activeModVotes.delete(voteId), 65_000).unref?.();

  return message.reply(buildVotePayload(voteId, vote));
}

async function handleModInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (!id.startsWith("modvote_yes:") && !id.startsWith("modvote_cancel:"))
    return false;

  const [action, voteId] = id.split(":");
  const vote = activeModVotes.get(voteId);
  if (!vote || Date.now() > vote.expiresAt) {
    activeModVotes.delete(voteId);
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_RED)
          .setTitle("Vote Expired")
          .setDescription("This vote has expired.")
          .setTimestamp(),
      ],
      components: [],
    });
    return true;
  }

  if (action === "modvote_cancel") {
    const isStaff =
      interaction.user.id === vote.startedBy ||
      interaction.member?.permissions?.has(
        PermissionFlagsBits.ModerateMembers,
      ) ||
      interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
    if (!isStaff) {
      await interaction.reply({
        content: "❌ Only staff or the vote starter can cancel this vote.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    activeModVotes.delete(voteId);
    await interaction.update(
      buildVotePayload(
        voteId,
        vote,
        `Vote cancelled by <@${interaction.user.id}>.`,
      ),
    );
    return true;
  }

  if (vote.voters.has(interaction.user.id)) {
    await interaction.reply({
      content: "You have already voted!",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  vote.voters.add(interaction.user.id);
  if (vote.voters.size >= VOTE_REQUIRED) {
    activeModVotes.delete(voteId);
    const guild = interaction.guild;
    const member = await guild.members.fetch(vote.targetId).catch(() => null);
    if (!member) {
      await interaction.update(
        buildVotePayload(
          voteId,
          vote,
          "Target member is no longer in the server.",
        ),
      );
      return true;
    }

    try {
      if (vote.type === "ban") {
        await member.ban({
          reason: `VoteBan (${VOTE_REQUIRED} votes): ${vote.reason}`,
        });
      } else {
        await member.kick(`VoteKick (${VOTE_REQUIRED} votes): ${vote.reason}`);
      }
      addModCase(guild.id, {
        userId: vote.targetId,
        username: vote.targetName,
        modId: interaction.client.user.id,
        modUsername: `Vote${vote.type === "ban" ? "Ban" : "Kick"}`,
        action: vote.type === "ban" ? "BAN" : "KICK",
        reason: vote.reason,
      });
      await interaction.update(
        buildVotePayload(
          voteId,
          vote,
          `✅ Vote passed (**${vote.voters.size}/${VOTE_REQUIRED}**). <@${vote.targetId}> has been **${vote.type === "ban" ? "banned" : "kicked"}**.\n**Reason:** ${vote.reason}`,
        ),
      );
    } catch (error) {
      await interaction.update(
        buildVotePayload(
          voteId,
          vote,
          `❌ Vote passed, but action failed: ${error.message}`,
        ),
      );
    }
    return true;
  }

  await interaction.update(buildVotePayload(voteId, vote));
  return true;
}

// ==========================================
// MANAGEMENT SUITE (SNITCH STYLE)
// channelcreate, channeldelete, channelrename, unhide, nickname,
// rolecreate, roledelete, rolegive, roleremove, rolerename,
// api, emoji, event, sticker
// ==========================================

const API_KEYS_FILE = path.join(__dirname, "api-keys.json");
const EVENTS_FILE = path.join(__dirname, "events.json");
const PLAYLISTS_FILE = path.join(__dirname, "playlists.json");

function isMissingArgEmbed(text) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Missing Argument")
    .setDescription(text)
    .setTimestamp();
}

// ---------- CHANNEL CREATE / DELETE / RENAME ----------
async function handleChannelCreateCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageChannels)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Channels** permission.")],
    });
  }
  if (!args.length) {
    return message.reply({
      embeds: [isMissingArgEmbed("Please provide a name for the channel!")],
    });
  }

  let type = ChannelType.GuildText;
  let nameParts = [...args];
  const last = String(nameParts[nameParts.length - 1] || "").toLowerCase();
  if (
    ["text", "voice", "vc", "category", "cat", "announcement", "news"].includes(
      last,
    ) &&
    nameParts.length > 1
  ) {
    nameParts.pop();
    if (last === "voice" || last === "vc") type = ChannelType.GuildVoice;
    else if (last === "category" || last === "cat")
      type = ChannelType.GuildCategory;
    else if (last === "announcement" || last === "news")
      type = ChannelType.GuildAnnouncement;
  }

  const rawName = nameParts
    .join(type === ChannelType.GuildText ? "-" : " ")
    .trim()
    .slice(0, 100);
  const name =
    type === ChannelType.GuildText
      ? rawName.toLowerCase().replace(/\s+/g, "-")
      : rawName;

  try {
    const ch = await message.guild.channels.create({
      name,
      type,
      reason: `Created by ${message.author.tag}`,
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("✅ Channel Created")
          .setDescription(
            `Successfully created ${type === ChannelType.GuildCategory ? `**${ch.name}**` : `<#${ch.id}>`} (\`${ch.id}\`).`,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to create channel: ${error.message}`)],
    });
  }
}

async function handleChannelDeleteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageChannels)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Channels** permission.")],
    });
  }
  const mentioned = message.mentions.channels?.first();
  const idArg = args[0] ? String(args[0]).replace(/[<#>]/g, "").trim() : "";
  const channel =
    mentioned ||
    (idArg ? message.guild.channels.cache.get(idArg) : message.channel);
  if (!channel) {
    return message.reply({ embeds: [isModFailEmbed("Channel not found.")] });
  }
  const chName = channel.name;
  try {
    await channel.delete(`Deleted by ${message.author.tag}`);
    if (channel.id !== message.channelId) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("🗑️ Channel Deleted")
            .setDescription(`Successfully deleted **#${chName}**.`)
            .setTimestamp(),
        ],
      });
    }
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to delete channel: ${error.message}`)],
    });
  }
}

async function handleChannelRenameCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageChannels)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Channels** permission.")],
    });
  }
  if (!args.length) {
    return message.reply({
      embeds: [
        isMissingArgEmbed("Usage: `channelrename [#channel|id] <new name>`"),
      ],
    });
  }

  let channel = message.channel;
  let nameArgs = [...args];
  const firstClean = String(args[0]).replace(/[<#>]/g, "").trim();
  if (
    /^\d{17,20}$/.test(firstClean) &&
    message.guild.channels.cache.has(firstClean)
  ) {
    channel = message.guild.channels.cache.get(firstClean);
    nameArgs = args.slice(1);
  } else if (message.mentions.channels?.first()) {
    channel = message.mentions.channels.first();
    nameArgs = args.slice(1);
  }

  const newName = nameArgs.join(" ").trim().slice(0, 100);
  if (!newName) {
    return message.reply({
      embeds: [isMissingArgEmbed("Please provide the new channel name!")],
    });
  }
  const oldName = channel.name;
  try {
    await channel.setName(newName, `Renamed by ${message.author.tag}`);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("✏️ Channel Renamed")
          .setDescription(
            `Renamed **${oldName}** → **${channel.name}** (<#${channel.id}>).`,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to rename channel: ${error.message}`)],
    });
  }
}

// ---------- NICKNAME ----------
async function handleNicknameCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageNicknames)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Nicknames** permission.")],
    });
  }
  const targetId = String(args[0] || "")
    .replace(/[<@!>]/g, "")
    .trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed("Usage: `nickname <@user|id> [new nickname]`"),
      ],
    });
  }
  const member = await message.guild.members.fetch(targetId).catch(() => null);
  if (!member) {
    return message.reply({
      embeds: [isModFailEmbed("Member not found in this server.")],
    });
  }
  if (!member.manageable) {
    return message.reply({
      embeds: [isModFailEmbed("Failed to set nickname: Missing Permissions")],
    });
  }
  const newNick = args.slice(1).join(" ").trim().slice(0, 32) || null;
  try {
    await member.setNickname(newNick, `Nickname set by ${message.author.tag}`);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("✏️ Nickname Updated")
          .setDescription(
            newNick
              ? `Changed **${member.user.username}**'s nickname to **${newNick}**.`
              : `Reset **${member.user.username}**'s nickname to default.`,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to set nickname: ${error.message}`)],
    });
  }
}

// ---------- ROLE CREATE / DELETE / GIVE / REMOVE / RENAME ----------
async function findGuildRole(guild, token) {
  if (!guild || !token) return null;
  const cleaned = String(token)
    .replace(/[<@&>]/g, "")
    .trim();
  if (/^\d{17,20}$/.test(cleaned)) {
    return (
      guild.roles.cache.get(cleaned) ||
      (await guild.roles.fetch(cleaned).catch(() => null))
    );
  }
  const lower = String(token).toLowerCase();
  return (
    guild.roles.cache.find((r) => r.name.toLowerCase() === lower) ||
    guild.roles.cache.find((r) => r.name.toLowerCase().includes(lower)) ||
    null
  );
}

async function handleRoleCreateCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageRoles)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Roles** permission.")],
    });
  }
  if (!args.length) {
    return message.reply({
      embeds: [
        isMissingArgEmbed(
          "Please provide a name for the role!\nUsage: `rolecreate <name> [#hexcolor]`",
        ),
      ],
    });
  }
  let color = undefined;
  const parts = [...args];
  if (/^#?[0-9a-f]{6}$/i.test(parts[parts.length - 1]) && parts.length > 1) {
    const rawHex = parts.pop();
    color = rawHex.startsWith("#") ? rawHex : `#${rawHex}`;
  }
  const name = parts.join(" ").trim().slice(0, 100);
  try {
    const role = await message.guild.roles.create({
      name,
      color,
      reason: `Created by ${message.author.tag}`,
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("✅ Role Created")
          .setDescription(
            `Successfully created role <@&${role.id}> (\`${role.id}\`).`,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to create role: ${error.message}`)],
    });
  }
}

async function handleRoleDeleteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageRoles)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Roles** permission.")],
    });
  }
  if (!args.length) {
    return message.reply({
      embeds: [isMissingArgEmbed("Usage: `roledelete <@role|id|name>`")],
    });
  }
  const role =
    message.mentions.roles?.first() ||
    (await findGuildRole(message.guild, args.join(" ")));
  if (!role)
    return message.reply({ embeds: [isModFailEmbed("Role not found.")] });
  if (!role.editable)
    return message.reply({
      embeds: [
        isModFailEmbed(
          "I cannot delete that role (hierarchy or managed role).",
        ),
      ],
    });
  const rName = role.name;
  try {
    await role.delete(`Deleted by ${message.author.tag}`);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ Role Deleted")
          .setDescription(`Successfully deleted role **${rName}**.`)
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to delete role: ${error.message}`)],
    });
  }
}

async function handleRoleMemberCommand(message, args = [], mode = "give") {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageRoles)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Roles** permission.")],
    });
  }
  if (args.length < 2) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          `Usage: \`role${mode} <@user1> [@user2...] <@role|id|name>\``,
        ),
      ],
    });
  }

  let role = message.mentions.roles?.first() || null;
  const userIds = new Set();
  for (const m of message.mentions.users?.values() || []) userIds.add(m.id);

  const nonRoleArgs = [];
  for (const token of args) {
    if (/^<@&\d{17,20}>$/.test(token)) continue;
    const clean = token.replace(/[<@!>]/g, "").trim();
    if (/^\d{17,20}$/.test(clean)) {
      if (!role && message.guild.roles.cache.has(clean)) {
        role = message.guild.roles.cache.get(clean);
      } else {
        userIds.add(clean);
      }
    } else if (!/^<@!?\d{17,20}>$/.test(token)) {
      nonRoleArgs.push(token);
    }
  }

  if (!role && nonRoleArgs.length) {
    role = await findGuildRole(message.guild, nonRoleArgs.join(" "));
  }
  if (!role)
    return message.reply({ embeds: [isModFailEmbed("Role not found.")] });
  if (!userIds.size)
    return message.reply({
      embeds: [
        isModFailEmbed(
          "Please mention at least one user or provide a user ID.",
        ),
      ],
    });
  if (!role.editable)
    return message.reply({
      embeds: [
        isModFailEmbed(
          "I cannot manage that role (higher than my top role or managed).",
        ),
      ],
    });

  const done = [];
  const failed = [];
  for (const uid of userIds) {
    const member = await message.guild.members.fetch(uid).catch(() => null);
    if (!member) {
      failed.push(`<@${uid}>`);
      continue;
    }
    try {
      if (mode === "give")
        await member.roles.add(role, `By ${message.author.tag}`);
      else await member.roles.remove(role, `By ${message.author.tag}`);
      done.push(`<@${uid}>`);
    } catch {
      failed.push(`<@${uid}>`);
    }
  }

  const lines = [
    done.length
      ? `**${mode === "give" ? "Added" : "Removed"} <@&${role.id}> ${mode === "give" ? "to" : "from"} ${done.length} member(s):**\n${done.join(", ")}`
      : "No roles were updated.",
  ];
  if (failed.length)
    lines.push(`\n**Failed (${failed.length}):** ${failed.join(", ")}`);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle(mode === "give" ? "✅ Role Given" : "✅ Role Removed")
        .setDescription(lines.join("\n"))
        .setTimestamp(),
    ],
  });
}

async function handleRoleRenameCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.ManageRoles)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Roles** permission.")],
    });
  }
  if (args.length < 2) {
    return message.reply({
      embeds: [isModInvalidEmbed("Usage: `rolerename <@role|id> <new name>`")],
    });
  }
  const role =
    message.mentions.roles?.first() ||
    (await findGuildRole(message.guild, args[0]));
  if (!role)
    return message.reply({ embeds: [isModFailEmbed("Role not found.")] });
  if (!role.editable)
    return message.reply({
      embeds: [
        isModFailEmbed("I cannot edit that role (hierarchy or managed)."),
      ],
    });
  const newName = args.slice(1).join(" ").trim().slice(0, 100);
  if (!newName)
    return message.reply({
      embeds: [isMissingArgEmbed("Please provide the new role name.")],
    });
  const oldName = role.name;
  try {
    await role.setName(newName, `Renamed by ${message.author.tag}`);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("✏️ Role Renamed")
          .setDescription(
            `Renamed **${oldName}** → <@&${role.id}> (**${role.name}**).`,
          )
          .setTimestamp(),
      ],
    });
  } catch (error) {
    return message.reply({
      embeds: [isModFailEmbed(`Failed to rename role: ${error.message}`)],
    });
  }
}

// ---------- API KEY MANAGEMENT (.api) ----------
const SUPPORTED_API_SCOPES = new Set(["ticket"]);

async function handleApiCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.Administrator)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Administrator** permission to manage API keys.",
        ),
      ],
    });
  }

  const sub = String(args[0] || "").toLowerCase();
  if (!sub || !["create", "list", "listkey", "revoke"].includes(sub)) {
    const embed = new EmbedBuilder()
      .setColor(UI_DARK_EMBED)
      .setTitle("API Management")
      .setDescription(
        "Manage server-isolated read-only API access for external tools and integrations.\n\n" +
          "• `.api create <scope> [custom_key]` — Create an API key (Sent to DM if using prefix)\n" +
          "• `.api list <scope>` — Interactive documentation of all endpoints and parameters\n" +
          "• `.api listkey <scope>` — List active keys, creator, creation date, and last used time\n" +
          "• `.api revoke <scope> <key>` — Revoke and permanently delete an API key\n\n" +
          "**Supported Scopes:** `ticket`",
      )
      .setFooter({
        text: "Slash command (/api) is ephemeral only | Prefix sends keys to your DMs",
      });
    return message.reply({ embeds: [embed] });
  }

  const scope = String(args[1] || "ticket").toLowerCase();
  if (!SUPPORTED_API_SCOPES.has(scope)) {
    return message.reply({
      embeds: [
        isModFailEmbed("Unsupported scope. Supported scopes: `ticket`."),
      ],
    });
  }

  const store = readJson(API_KEYS_FILE);
  if (!store[message.guild.id]) store[message.guild.id] = {};
  if (!Array.isArray(store[message.guild.id][scope]))
    store[message.guild.id][scope] = [];

  if (sub === "create") {
    const customKey = args[2] ? String(args[2]).trim() : "";
    const apiKey =
      customKey || `znt_${scope}_${crypto.randomBytes(16).toString("hex")}`;
    store[message.guild.id][scope].push({
      key: apiKey,
      createdBy: message.author.id,
      createdAt: Date.now(),
      lastUsedAt: null,
    });
    writeJson(API_KEYS_FILE, store);

    const dmSent = await message.author
      .send(
        `🔑 **API Key Created (${message.guild.name})**\n` +
          `**Scope:** \`${scope}\`\n` +
          `**Key:** \`${apiKey}\`\n` +
          `⚠️ Keep this key private.`,
      )
      .then(() => true)
      .catch(() => false);

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🔑 API Key Created")
          .setDescription(
            dmSent
              ? `Created a new \`${scope}\` API key and sent it to your **DMs**.`
              : `Could not DM you! Please enable DMs or revoke this key and retry.`,
          )
          .setTimestamp(),
      ],
    });
  }

  if (sub === "list") {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(UI_DARK_EMBED)
          .setTitle(`📖 API Endpoints — ${scope}`)
          .setDescription(
            `Read-only endpoints for scope \`${scope}\` (header: \`Authorization: Bearer <key>\`):\n\n` +
              `• \`GET /api/v1/${scope}s\` — List all tickets for your server\n` +
              `• \`GET /api/v1/${scope}s/:id\` — Get single ticket details\n` +
              `• \`GET /api/v1/${scope}s/stats\` — Ticket volume & response stats`,
          ),
      ],
    });
  }

  if (sub === "listkey") {
    const keys = store[message.guild.id][scope];
    if (!keys.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle(`Active API Keys (${scope})`)
            .setDescription("No active API keys found for this scope."),
        ],
      });
    }
    const lines = keys.map((k) => {
      const masked =
        k.key.length > 10 ? `${k.key.slice(0, 8)}...${k.key.slice(-4)}` : k.key;
      const last = k.lastUsedAt
        ? `<t:${Math.floor(k.lastUsedAt / 1000)}:R>`
        : "Never";
      return `• \`${masked}\` — By <@${k.createdBy}> • Created <t:${Math.floor(k.createdAt / 1000)}:R> • Last used: ${last}`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(UI_DARK_EMBED)
          .setTitle(`🔑 Active API Keys — ${scope} (${keys.length})`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  if (sub === "revoke") {
    const keyToRevoke = String(args[2] || "").trim();
    if (!keyToRevoke) {
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `api revoke <scope> <key>`")],
      });
    }
    const before = store[message.guild.id][scope].length;
    store[message.guild.id][scope] = store[message.guild.id][scope].filter(
      (k) => k.key !== keyToRevoke && !k.key.startsWith(keyToRevoke),
    );
    if (store[message.guild.id][scope].length === before) {
      return message.reply({ embeds: [isModFailEmbed("API key not found.")] });
    }
    writeJson(API_KEYS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ API Key Revoked")
          .setDescription(
            `API key for scope \`${scope}\` has been permanently revoked.`,
          )
          .setTimestamp(),
      ],
    });
  }
}

// ---------- EMOJI MANAGEMENT (.emoji) ----------
function parseCustomEmojis(text) {
  const regex = /<(a?):([a-zA-Z0-9_]+):(\d{17,20})>/g;
  const results = [];
  let match;
  while ((match = regex.exec(String(text || ""))) !== null) {
    const animated = match[1] === "a";
    const name = match[2];
    const id = match[3];
    results.push({
      animated,
      name,
      id,
      url: `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "png"}?size=256&quality=lossless`,
    });
  }
  return results;
}

async function handleEmojiCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const sub = String(args[0] || "").toLowerCase();

  if (
    !sub ||
    !["upload", "delete", "deleteall", "rename", "big", "steal"].includes(sub)
  ) {
    const embed = new EmbedBuilder()
      .setColor(MOD_ORANGE)
      .setTitle("🎨 Emoji Management")
      .setDescription(
        "Here are all emoji management commands:\n\n" +
          "`emoji upload <name?>`\nUpload emoji(s) from attached image(s)\n\n" +
          "`emoji delete <emojis...>`\nDelete one or more emojis\n\n" +
          "`emoji deleteall [ignore emojis...]`\nDelete ALL emojis in the server\n\n" +
          "`emoji rename <emoji> <new name>`\nRename an emoji\n\n" +
          "`emoji big <emojis...>`\nShow full-size image(s) of emoji(s)\n\n" +
          "`emoji steal <emojis...>`\nSteal emoji(s) from other servers (or reply to a message)",
      );
    return message.reply({ embeds: [embed] });
  }

  if (sub === "big") {
    let text = args.slice(1).join(" ");
    if (!text && message.reference?.messageId) {
      const ref = await message.channel.messages
        .fetch(message.reference.messageId)
        .catch(() => null);
      text = ref?.content || "";
    }
    const found = parseCustomEmojis(text);
    if (!found.length)
      return message.reply({
        embeds: [isModFailEmbed("No custom emojis found.")],
      });
    const embeds = found.slice(0, 5).map((e) =>
      new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle(`:${e.name}:`)
        .setImage(e.url)
        .setFooter({ text: `ID: ${e.id}` }),
    );
    return message.reply({ embeds });
  }

  if (!hasModPerm(message.member, PermissionFlagsBits.ManageGuildExpressions)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Expressions** permission.")],
    });
  }

  if (sub === "upload") {
    const attachments = [...message.attachments.values()];
    if (!attachments.length) {
      return message.reply({
        embeds: [
          isModFailEmbed(
            "Please attach at least one image to upload as an emoji.",
          ),
        ],
      });
    }
    const added = [];
    const customName = args[1]?.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 32);
    for (let i = 0; i < attachments.length; i++) {
      const att = attachments[i];
      const base =
        (customName
          ? attachments.length > 1
            ? `${customName}_${i + 1}`
            : customName
          : (att.name || "emoji").split(".")[0]
        )
          .replace(/[^a-zA-Z0-9_]/g, "")
          .slice(0, 32) || `emoji_${Date.now()}`;
      try {
        const em = await message.guild.emojis.create({
          attachment: att.url,
          name: base,
        });
        added.push(em.toString());
      } catch (e) {
        await message.reply({
          embeds: [
            isModFailEmbed(`Failed to upload \`${base}\`: ${e.message}`),
          ],
        });
      }
    }
    if (added.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("✅ Emoji Uploaded")
            .setDescription(`Uploaded: ${added.join(" ")}`),
        ],
      });
    }
    return;
  }

  if (sub === "steal") {
    let text = args.slice(1).join(" ");
    if (!text && message.reference?.messageId) {
      const ref = await message.channel.messages
        .fetch(message.reference.messageId)
        .catch(() => null);
      text = ref?.content || "";
    }
    const found = parseCustomEmojis(text);
    if (!found.length)
      return message.reply({
        embeds: [
          isModFailEmbed(
            "Provide custom emoji(s) or reply to a message containing them.",
          ),
        ],
      });
    const added = [];
    for (const e of found.slice(0, 10)) {
      try {
        const created = await message.guild.emojis.create({
          attachment: e.url,
          name: e.name,
        });
        added.push(created.toString());
      } catch (err) {
        await message.reply({
          embeds: [
            isModFailEmbed(`Failed to steal \`:${e.name}:\`: ${err.message}`),
          ],
        });
      }
    }
    if (added.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("✅ Emoji(s) Stolen")
            .setDescription(`Added to server: ${added.join(" ")}`),
        ],
      });
    }
    return;
  }

  if (sub === "delete") {
    const found = parseCustomEmojis(args.slice(1).join(" "));
    if (!found.length)
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `emoji delete <emojis...>`")],
      });
    let count = 0;
    for (const e of found) {
      const target = message.guild.emojis.cache.get(e.id);
      if (target) {
        await target
          .delete(`Deleted by ${message.author.tag}`)
          .then(() => count++)
          .catch(() => {});
      }
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ Emojis Deleted")
          .setDescription(`Deleted **${count}** emoji(s).`),
      ],
    });
  }

  if (sub === "deleteall") {
    const ignoreIds = new Set(
      parseCustomEmojis(args.slice(1).join(" ")).map((e) => e.id),
    );
    let count = 0;
    for (const em of message.guild.emojis.cache.values()) {
      if (ignoreIds.has(em.id)) continue;
      await em
        .delete(`deleteall by ${message.author.tag}`)
        .then(() => count++)
        .catch(() => {});
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ All Emojis Deleted")
          .setDescription(
            `Deleted **${count}** emoji(s) (ignored ${ignoreIds.size}).`,
          ),
      ],
    });
  }

  if (sub === "rename") {
    const found = parseCustomEmojis(args[1] || "");
    const newName = String(args[2] || "")
      .replace(/[^a-zA-Z0-9_]/g, "")
      .slice(0, 32);
    if (!found.length || !newName) {
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `emoji rename <emoji> <new_name>`")],
      });
    }
    const target = message.guild.emojis.cache.get(found[0].id);
    if (!target)
      return message.reply({
        embeds: [isModFailEmbed("That emoji does not belong to this server.")],
      });
    try {
      await target.edit({ name: newName });
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("✏️ Emoji Renamed")
            .setDescription(`Renamed ${target} to \`:${newName}:\`.`),
        ],
      });
    } catch (e) {
      return message.reply({
        embeds: [isModFailEmbed(`Failed to rename emoji: ${e.message}`)],
      });
    }
  }
}

// ---------- EVENT / TOURNAMENT (.event) ----------
async function handleEventCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const store = readJson(EVENTS_FILE);
  if (!Array.isArray(store[message.guild.id])) store[message.guild.id] = [];
  const events = store[message.guild.id];

  const sub = String(args[0] || "list").toLowerCase();
  if (sub === "list") {
    if (!events.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x7c3aed)
            .setTitle("🏆 Server Events (0)")
            .setDescription(
              "No events yet.\nUse `event create <name> [format]` to create one.",
            ),
        ],
      });
    }
    const lines = events.map(
      (ev) =>
        `**${ev.name} (\`${ev.id}\`)**\nStatus: ${ev.status} | Format: ${ev.format} | Registrations: ${ev.registrations.length} approved`,
    );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x7c3aed)
          .setTitle(`🏆 Server Events (${events.length})`)
          .setDescription(lines.join("\n\n")),
      ],
    });
  }

  if (sub === "register" || sub === "join") {
    const id = String(args[1] || "")
      .trim()
      .toLowerCase();
    const ev = events.find((e) => e.id === id);
    if (!ev)
      return message.reply({ embeds: [isModFailEmbed("Event ID not found.")] });
    if (ev.registrations.includes(message.author.id)) {
      return message.reply({
        embeds: [isModFailEmbed("You are already registered for this event.")],
      });
    }
    ev.registrations.push(message.author.id);
    writeJson(EVENTS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🏆 Registered!")
          .setDescription(
            `You registered for **${ev.name}** (\`${ev.id}\`). Total: **${ev.registrations.length}**.`,
          ),
      ],
    });
  }

  if (
    !hasModPerm(message.member, PermissionFlagsBits.ManageEvents) &&
    !hasModPerm(message.member, PermissionFlagsBits.ManageGuild)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Manage Events** or **Manage Server** permission.",
        ),
      ],
    });
  }

  if (sub === "create") {
    const name = args.slice(1).join(" ").trim();
    if (!name)
      return message.reply({
        embeds: [isModInvalidEmbed("Usage: `event create <name>`")],
      });
    const id = crypto.randomBytes(4).toString("hex");
    events.push({
      id,
      name: name.slice(0, 80),
      status: "draft",
      format: "single_elimination",
      registrations: [],
      createdBy: message.author.id,
      createdAt: Date.now(),
    });
    writeJson(EVENTS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x7c3aed)
          .setTitle("🏆 Event Created")
          .setDescription(
            `**${name}** (\`${id}\`)\nStatus: draft | Format: single_elimination | Registrations: 0 approved`,
          ),
      ],
    });
  }

  if (sub === "status") {
    const id = String(args[1] || "")
      .trim()
      .toLowerCase();
    const status = String(args[2] || "")
      .trim()
      .toLowerCase();
    const ev = events.find((e) => e.id === id);
    if (!ev || !["draft", "open", "closed", "completed"].includes(status)) {
      return message.reply({
        embeds: [
          isModInvalidEmbed(
            "Usage: `event status <id> <draft|open|closed|completed>`",
          ),
        ],
      });
    }
    ev.status = status;
    writeJson(EVENTS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x7c3aed)
          .setTitle("🏆 Event Updated")
          .setDescription(
            `**${ev.name}** (\`${ev.id}\`) status changed to **${status}**.`,
          ),
      ],
    });
  }

  if (sub === "delete" || sub === "remove") {
    const id = String(args[1] || "")
      .trim()
      .toLowerCase();
    const before = events.length;
    store[message.guild.id] = events.filter((e) => e.id !== id);
    if (store[message.guild.id].length === before) {
      return message.reply({ embeds: [isModFailEmbed("Event ID not found.")] });
    }
    writeJson(EVENTS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ Event Deleted")
          .setDescription(`Deleted event \`${id}\`.`),
      ],
    });
  }

  return message.reply({
    embeds: [
      isModInvalidEmbed(
        "Usage: `event list`, `event create <name>`, `event register <id>`, `event status <id> <status>`, `event delete <id>`",
      ),
    ],
  });
}

// ---------- STICKER MANAGEMENT (.sticker) ----------
async function handleStickerCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const sub = String(args[0] || "").toLowerCase();

  if (!sub || !["upload", "delete", "steal"].includes(sub)) {
    const embed = new EmbedBuilder()
      .setColor(MOD_ORANGE)
      .setTitle("🎨 Sticker Management")
      .setDescription(
        "Here are all sticker management commands:\n\n" +
          "`sticker upload <name?> <description?> <tags?>`\nUpload sticker(s) from attached image(s)\n\n" +
          "`sticker delete <stickers...>`\nDelete one or more stickers\n\n" +
          "`sticker steal <stickers...>`\nSteal sticker(s) from other servers (or reply to a message)",
      );
    return message.reply({ embeds: [embed] });
  }

  if (!hasModPerm(message.member, PermissionFlagsBits.ManageGuildExpressions)) {
    return message.reply({
      embeds: [isModFailEmbed("You need **Manage Expressions** permission.")],
    });
  }

  if (sub === "upload") {
    const att = message.attachments.first();
    if (!att)
      return message.reply({
        embeds: [
          isModFailEmbed(
            "Please attach a PNG/APNG/GIF image to upload as a sticker.",
          ),
        ],
      });
    const name = (args[1] || (att.name || "sticker").split(".")[0]).slice(
      0,
      30,
    );
    const description = (args[2] || "Server sticker").slice(0, 100);
    const tags = (args[3] || "⭐").slice(0, 200);
    try {
      const st = await message.guild.stickers.create({
        file: att.url,
        name,
        description,
        tags,
      });
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("✅ Sticker Uploaded")
            .setDescription(`Uploaded sticker **${st.name}** (\`${st.id}\`).`),
        ],
      });
    } catch (e) {
      return message.reply({
        embeds: [isModFailEmbed(`Failed to upload sticker: ${e.message}`)],
      });
    }
  }

  if (sub === "delete") {
    let targetIds = args
      .slice(1)
      .map((x) => x.trim())
      .filter((x) => /^\d{17,20}$/.test(x));
    if (!targetIds.length && message.stickers?.size) {
      targetIds = [...message.stickers.keys()];
    }
    if (!targetIds.length) {
      return message.reply({
        embeds: [
          isModInvalidEmbed(
            "Usage: `sticker delete <sticker_id...>` or send with sticker attached.",
          ),
        ],
      });
    }
    let count = 0;
    for (const sid of targetIds) {
      const st = message.guild.stickers.cache.get(sid);
      if (st)
        await st
          .delete(`Deleted by ${message.author.tag}`)
          .then(() => count++)
          .catch(() => {});
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ Sticker(s) Deleted")
          .setDescription(`Deleted **${count}** sticker(s).`),
      ],
    });
  }

  if (sub === "steal") {
    let stickers = [...(message.stickers?.values() || [])];
    if (!stickers.length && message.reference?.messageId) {
      const ref = await message.channel.messages
        .fetch(message.reference.messageId)
        .catch(() => null);
      if (ref?.stickers?.size) stickers = [...ref.stickers.values()];
    }
    if (!stickers.length) {
      return message.reply({
        embeds: [
          isModFailEmbed(
            "Reply to a message with a sticker or attach a sticker to steal it.",
          ),
        ],
      });
    }
    const added = [];
    for (const st of stickers.slice(0, 3)) {
      try {
        const created = await message.guild.stickers.create({
          file: st.url,
          name: st.name.slice(0, 30),
          tags: st.tags || "⭐",
          description: st.description || "Stolen sticker",
        });
        added.push(`**${created.name}**`);
      } catch (e) {
        await message.reply({
          embeds: [
            isModFailEmbed(`Failed to steal **${st.name}**: ${e.message}`),
          ],
        });
      }
    }
    if (added.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("✅ Sticker(s) Stolen")
            .setDescription(`Added: ${added.join(", ")}`),
        ],
      });
    }
  }
}

// ==========================================
// PLAYLISTS SUITE (8 COMMANDS — PERSISTENT JSON)
// ==========================================

function readPlaylistsStore() {
  return readJson(PLAYLISTS_FILE);
}

function getUserPlaylists(userId) {
  const store = readPlaylistsStore();
  if (!store[userId] || typeof store[userId] !== "object") store[userId] = {};
  return { store, map: store[userId] };
}

function resolvePlaylistKey(map, inputName) {
  const target = String(inputName || "")
    .trim()
    .toLowerCase();
  if (!target) return null;
  return Object.keys(map).find((k) => k.toLowerCase() === target) || null;
}

async function handleCreatePlaylistCommand(message, args = []) {
  const name = args.join(" ").trim().slice(0, 50);
  if (!name)
    return message.reply({
      embeds: [isModInvalidEmbed("Usage: `create-playlist <name>`")],
    });
  const { store, map } = getUserPlaylists(message.author.id);
  if (resolvePlaylistKey(map, name)) {
    return message.reply({
      embeds: [isModFailEmbed(`A playlist named **${name}** already exists.`)],
    });
  }
  map[name] = { name, tracks: [], createdAt: Date.now() };
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("📋 Playlist Created")
        .setDescription(
          `Created playlist **${name}**!\nUse \`add-to-playlist ${name}\` while playing music to add tracks.`,
        )
        .setTimestamp(),
    ],
  });
}

async function handleListPlaylistsCommand(message, args = []) {
  const { map } = getUserPlaylists(message.author.id);
  const query = args.join(" ").trim();
  if (query) {
    const key = resolvePlaylistKey(map, query);
    if (!key)
      return message.reply({
        embeds: [isModFailEmbed(`Playlist **${query}** not found.`)],
      });
    const pl = map[key];
    if (!pl.tracks.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x4ade80)
            .setTitle(`📋 ${pl.name} (0 tracks)`)
            .setDescription(
              "This playlist is empty. Play a song and run `add-to-playlist " +
                pl.name +
                "`.",
            ),
        ],
      });
    }
    const lines = pl.tracks
      .slice(0, 25)
      .map(
        (t, i) =>
          `**${i + 1}.** [${t.title}](${t.uri || "https://discord.com"})`,
      );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x4ade80)
          .setTitle(`📋 ${pl.name} (${pl.tracks.length} tracks)`)
          .setDescription(lines.join("\n"))
          .setFooter({ text: `Load with: load-playlist ${pl.name}` }),
      ],
    });
  }

  const keys = Object.keys(map);
  if (!keys.length) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x4ade80)
          .setTitle("📋 Your Playlists (0)")
          .setDescription(
            "You don't have any playlists yet.\nUse `create-playlist <name>` to create one!",
          ),
      ],
    });
  }
  const lines = keys.map((k) => {
    const pl = map[k];
    return `• **${pl.name}** — \`${pl.tracks.length}\` track(s) • Created <t:${Math.floor((pl.createdAt || Date.now()) / 1000)}:R>`;
  });
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle(`📋 Your Playlists (${keys.length})`)
        .setDescription(lines.join("\n"))
        .setFooter({
          text: "View tracks: playlists <name> | Play: load-playlist <name>",
        }),
    ],
  });
}

async function handleEditPlaylistCommand(message, args = []) {
  const raw = args.join(" ").trim();
  const split = raw.includes("|")
    ? raw.split("|")
    : args.length >= 2
      ? [args[0], args.slice(1).join(" ")]
      : [];
  const oldName = String(split[0] || "").trim();
  const newName = String(split[1] || "")
    .trim()
    .slice(0, 50);
  if (!oldName || !newName) {
    return message.reply({
      embeds: [
        isModInvalidEmbed("Usage: `edit-playlist <old name> | <new name>`"),
      ],
    });
  }
  const { store, map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, oldName);
  if (!key)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${oldName}** not found.`)],
    });
  if (
    resolvePlaylistKey(map, newName) &&
    newName.toLowerCase() !== key.toLowerCase()
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(`A playlist named **${newName}** already exists.`),
      ],
    });
  }
  const data = map[key];
  delete map[key];
  data.name = newName;
  map[newName] = data;
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("✏️ Playlist Renamed")
        .setDescription(`Renamed **${key}** → **${newName}**.`),
    ],
  });
}

async function handleDeletePlaylistCommand(message, args = []) {
  const name = args.join(" ").trim();
  if (!name)
    return message.reply({
      embeds: [isModInvalidEmbed("Usage: `delete-playlist <name>`")],
    });
  const { store, map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, name);
  if (!key)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${name}** not found.`)],
    });
  delete map[key];
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("🗑️ Playlist Deleted")
        .setDescription(`Deleted playlist **${key}**.`),
    ],
  });
}

async function handleAddToPlaylistCommand(message, args = []) {
  const name = args.join(" ").trim();
  if (!name)
    return message.reply({
      embeds: [isModInvalidEmbed("Usage: `add-to-playlist <playlist name>`")],
    });

  const { store, map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, name);
  if (!key)
    return message.reply({
      embeds: [
        isModFailEmbed(
          `Playlist **${name}** not found. Create it with \`create-playlist ${name}\`.`,
        ),
      ],
    });

  const player = getActiveMusicPlayerByGuild(message.client, message.guild?.id);
  if (!player || !player.track) {
    return message.reply({
      embeds: [buildNoPlayerEmbed(detectUsedPrefix(message))],
    });
  }

  let trackObj = null;
  if (typeof player.track === "object" && player.track.info) {
    trackObj = {
      title: player.track.info.title || "Unknown Track",
      uri: player.track.info.uri || "",
      author: player.track.info.author || "",
      encoded: player.track.encoded || null,
    };
  } else if (player.node?.rest?.decode) {
    const decoded = await player.node.rest
      .decode(player.track)
      .catch(() => null);
    trackObj = {
      title: decoded?.info?.title || decoded?.title || "Current Track",
      uri: decoded?.info?.uri || decoded?.uri || "",
      author: decoded?.info?.author || "",
      encoded: player.track,
    };
  } else {
    trackObj = {
      title: "Current Track",
      uri: "",
      encoded: String(player.track),
    };
  }

  map[key].tracks.push(trackObj);
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("➕ Added to Playlist")
        .setDescription(
          `Added **${trackObj.title}** to **${key}** (Total: **${map[key].tracks.length}** tracks).`,
        ),
    ],
  });
}

async function handleDeleteFromPlaylistCommand(message, args = []) {
  if (args.length < 2) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Usage: `delete-from-playlist <playlist name> <track#...>`",
        ),
      ],
    });
  }
  const indices = [];
  const nameTokens = [...args];
  while (nameTokens.length && /^\d+$/.test(nameTokens[nameTokens.length - 1])) {
    indices.push(Number(nameTokens.pop()) - 1);
  }
  const name = nameTokens.join(" ").trim();
  if (!name || !indices.length) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Usage: `delete-from-playlist <playlist name> <track#...>`",
        ),
      ],
    });
  }

  const { store, map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, name);
  if (!key)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${name}** not found.`)],
    });

  const uniqueDesc = [...new Set(indices)]
    .filter((i) => i >= 0 && i < map[key].tracks.length)
    .sort((a, b) => b - a);
  if (!uniqueDesc.length)
    return message.reply({
      embeds: [isModFailEmbed("Invalid track number(s).")],
    });

  for (const idx of uniqueDesc) map[key].tracks.splice(idx, 1);
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("🗑️ Track(s) Removed")
        .setDescription(
          `Removed **${uniqueDesc.length}** track(s) from **${key}**. Remaining: **${map[key].tracks.length}**.`,
        ),
    ],
  });
}

async function handleMoveTracksCommand(message, args = []) {
  if (args.length < 3) {
    return message.reply({
      embeds: [
        isModInvalidEmbed("Usage: `move-tracks <playlist name> <from#> <to#>`"),
      ],
    });
  }
  const toPos = Number(args[args.length - 1]) - 1;
  const fromPos = Number(args[args.length - 2]) - 1;
  const name = args.slice(0, -2).join(" ").trim();
  const { store, map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, name);
  if (!key)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${name}** not found.`)],
    });

  const tracks = map[key].tracks;
  if (
    !Number.isInteger(fromPos) ||
    !Number.isInteger(toPos) ||
    fromPos < 0 ||
    toPos < 0 ||
    fromPos >= tracks.length ||
    toPos >= tracks.length
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `Invalid positions. Choose between \`1\` and \`${tracks.length}\`.`,
        ),
      ],
    });
  }

  const [moved] = tracks.splice(fromPos, 1);
  tracks.splice(toPos, 0, moved);
  store[message.author.id] = map;
  writeJson(PLAYLISTS_FILE, store);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("🔀 Track Moved")
        .setDescription(
          `Moved **${moved.title}** from position **#${fromPos + 1}** to **#${toPos + 1}** in **${key}**.`,
        ),
    ],
  });
}

async function handleLoadPlaylistCommand(message, args = []) {
  if (!message.member?.voice?.channelId) {
    return message.reply({ embeds: [buildVoiceRequiredEmbed()] });
  }
  const name = args.join(" ").trim();
  if (!name)
    return message.reply({
      embeds: [isModInvalidEmbed("Usage: `load-playlist <playlist name>`")],
    });

  const { map } = getUserPlaylists(message.author.id);
  const key = resolvePlaylistKey(map, name);
  if (!key)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${name}** not found.`)],
    });
  const pl = map[key];
  if (!pl.tracks.length)
    return message.reply({
      embeds: [isModFailEmbed(`Playlist **${key}** has no tracks.`)],
    });

  const shoukaku = message.client.shoukaku;
  if (!shoukaku)
    return message.reply({
      embeds: [isModFailEmbed("Music system is not connected.")],
    });

  const node =
    [...shoukaku.nodes.values()].find((n) => isShoukakuNodeConnected(n)) ||
    shoukaku.getIdealNode?.();
  if (!node)
    return message.reply({
      embeds: [isModFailEmbed("No Lavalink node is currently available.")],
    });

  let player = shoukaku.players.get(message.guild.id);
  if (!player) {
    player = await shoukaku.joinVoiceChannel({
      guildId: message.guild.id,
      channelId: message.member.voice.channelId,
      shardId: message.guild.shardId || 0,
      deaf: true,
    });
  }

  const first = pl.tracks[0];
  let trackToPlay = first.encoded;
  if (!trackToPlay && (first.uri || first.title)) {
    const query = first.uri || `ytsearch:${first.title}`;
    const res = await node.rest.resolve(query).catch(() => null);
    trackToPlay = res?.data?.[0]?.encoded || res?.data?.encoded || null;
  }

  if (!trackToPlay) {
    return message.reply({
      embeds: [
        isModFailEmbed(`Could not resolve **${first.title}** on Lavalink.`),
      ],
    });
  }

  await player.playTrack({ track: { encoded: trackToPlay } });

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x4ade80)
        .setTitle("▶️ Playlist Loaded")
        .setDescription(
          `Now playing **${first.title}** from **${key}** (**${pl.tracks.length}** tracks in playlist).\n` +
            `Note: Use \`~playlists ${key}\` to view the full tracklist.`,
        ),
    ],
  });
}

// ==========================================
// VOICE MODERATION SUITE (8 commands — SNITCH STYLE)
// vcban/voiceban, vcunban/voiceunban, vcmute, vcunmute,
// vcdeafen, vcundeafen, vckick/vcdisconnect, vcmove/vcmoveall
// ==========================================

const VCBANS_FILE = path.join(__dirname, "vc-bans.json");
const vcMuteTimers = new Map();
const vcDeafenTimers = new Map();

function readVcBansStore() {
  const data = readJson(VCBANS_FILE);
  if (!data.guilds || typeof data.guilds !== "object") data.guilds = {};
  return data;
}

function writeVcBansStore(store) {
  writeJson(VCBANS_FILE, store);
}

function pruneExpiredVcBans(guildId) {
  const store = readVcBansStore();
  const gBans = store.guilds[guildId];
  if (!gBans || typeof gBans !== "object") return [];
  const now = Date.now();
  const expired = [];
  for (const [userId, entry] of Object.entries(gBans)) {
    if (!entry || typeof entry !== "object") continue;
    if (
      entry.global &&
      entry.global.expiresAt &&
      entry.global.expiresAt <= now
    ) {
      expired.push({ userId, scope: "global", channelId: null });
      delete entry.global;
    }
    if (entry.channels && typeof entry.channels === "object") {
      for (const [chId, chEntry] of Object.entries(entry.channels)) {
        if (chEntry && chEntry.expiresAt && chEntry.expiresAt <= now) {
          expired.push({ userId, scope: "channel", channelId: chId });
          delete entry.channels[chId];
        }
      }
      if (!Object.keys(entry.channels).length) delete entry.channels;
    }
    if (!entry.global && !entry.channels) delete gBans[userId];
  }
  if (expired.length) writeVcBansStore(store);
  return expired;
}

function buildVcInvalidTargetsEmbed(usageLines = null) {
  let desc = "Please mention one or more users or provide valid IDs!";
  if (Array.isArray(usageLines) && usageLines.length) {
    desc += "\n\n**Usage:**\n" + usageLines.map((l) => `• \`${l}\``).join("\n");
  }
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Invalid Targets")
    .setDescription(desc)
    .setTimestamp();
}

function buildVcMoveInvalidUsageEmbed() {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Invalid Usage")
    .setDescription(
      "Please provide the correct arguments!\n\n" +
        "**Usage:**\n" +
        "• `vcmove <@user1|id|name> [@user2...] <#channel|id|name>` OR `vcmoveall <channel1> <channel2>`",
    )
    .setTimestamp();
}

function isVoiceChannelObj(ch) {
  return (
    ch &&
    (ch.type === ChannelType.GuildVoice ||
      ch.type === ChannelType.GuildStageVoice)
  );
}

function resolveVoiceChannel(guild, raw) {
  if (!guild || !raw) return null;
  const cleaned = String(raw).replace(/[<#>]/g, "").trim();
  if (/^\d{17,20}$/.test(cleaned)) {
    const byId = guild.channels.cache.get(cleaned);
    if (isVoiceChannelObj(byId)) return byId;
  }
  const needle = String(raw).trim().toLowerCase();
  if (!needle) return null;
  const voiceChannels = guild.channels.cache.filter(isVoiceChannelObj);
  return (
    voiceChannels.find((c) => c.name.toLowerCase() === needle) ||
    voiceChannels.find((c) => c.name.toLowerCase().includes(needle)) ||
    null
  );
}

async function resolveTargetMemberByToken(guild, token) {
  if (!guild || !token) return null;
  const cleaned = String(token)
    .replace(/[<@!>]/g, "")
    .trim();
  if (/^\d{17,20}$/.test(cleaned)) {
    return guild.members.fetch(cleaned).catch(() => null);
  }
  const needle = String(token).trim().toLowerCase();
  if (!needle) return null;
  return (
    guild.members.cache.find(
      (m) =>
        m.user.username.toLowerCase() === needle ||
        m.displayName.toLowerCase() === needle,
    ) ||
    guild.members.cache.find(
      (m) =>
        m.user.username.toLowerCase().includes(needle) ||
        m.displayName.toLowerCase().includes(needle),
    ) ||
    null
  );
}

async function clearVcBanOverwrite(guild, userId, channelId) {
  const targets = channelId
    ? [guild.channels.cache.get(channelId)].filter(isVoiceChannelObj)
    : [...guild.channels.cache.filter(isVoiceChannelObj).values()];
  for (const ch of targets) {
    try {
      await ch.permissionOverwrites.delete(userId, "Zenith VC unban");
    } catch {}
  }
}

async function applyVcBanOverwrite(guild, userId, channelId, reason) {
  const targets = channelId
    ? [guild.channels.cache.get(channelId)].filter(isVoiceChannelObj)
    : [...guild.channels.cache.filter(isVoiceChannelObj).values()];
  for (const ch of targets) {
    try {
      await ch.permissionOverwrites.edit(
        userId,
        { Connect: false },
        { reason: reason || "Zenith VC ban" },
      );
    } catch {}
  }
}

function scheduleVcBanExpiry(guild, userId, channelId, ms) {
  if (!ms || ms <= 0 || ms > 2147483647) return;
  setTimeout(async () => {
    try {
      const store = readVcBansStore();
      const entry = store.guilds[guild.id]?.[userId];
      if (!entry) return;
      if (channelId) {
        if (
          entry.channels?.[channelId]?.expiresAt &&
          entry.channels[channelId].expiresAt <= Date.now()
        ) {
          delete entry.channels[channelId];
          if (!Object.keys(entry.channels).length) delete entry.channels;
          if (!entry.global && !entry.channels)
            delete store.guilds[guild.id][userId];
          writeVcBansStore(store);
          await clearVcBanOverwrite(guild, userId, channelId);
        }
      } else if (
        entry.global?.expiresAt &&
        entry.global.expiresAt <= Date.now()
      ) {
        delete entry.global;
        if (!entry.global && !entry.channels)
          delete store.guilds[guild.id][userId];
        writeVcBansStore(store);
        await clearVcBanOverwrite(guild, userId, null);
      }
    } catch {}
  }, ms).unref?.();
}

async function handleVoiceBanStateUpdate(oldState, newState) {
  try {
    const guild = newState?.guild || oldState?.guild;
    const userId = newState?.id || oldState?.id;
    const chId = newState?.channelId;
    if (!guild || !userId || !chId) return;
    const expired = pruneExpiredVcBans(guild.id);
    for (const ex of expired) {
      await clearVcBanOverwrite(guild, ex.userId, ex.channelId);
    }
    const store = readVcBansStore();
    const entry = store.guilds[guild.id]?.[userId];
    if (!entry) return;
    if (entry.global || entry.channels?.[chId]) {
      await newState.disconnect("Voice channel banned").catch(() => {});
    }
  } catch {}
}

// ---------- VCBAN / VOICEBAN ----------
async function handleVcBanCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const prefix = detectUsedPrefix(message);
  if (
    !hasModPerm(message.member, PermissionFlagsBits.ManageChannels) &&
    !hasModPerm(message.member, PermissionFlagsBits.MoveMembers)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Manage Channels** or **Move Members** permission to use this command.",
        ),
      ],
    });
  }

  const expired = pruneExpiredVcBans(message.guild.id);
  for (const ex of expired) {
    await clearVcBanOverwrite(message.guild, ex.userId, ex.channelId);
  }

  const usageLines = [
    `${prefix}vcban @user [#channel|name] [time] [reason]`,
    `${prefix}vcban list [#channel|name]`,
    `${prefix}vcban info @user`,
  ];

  const sub = String(args[0] || "").toLowerCase();

  // .vcban list [#channel|name]
  if (sub === "list") {
    const filterCh = args[1]
      ? resolveVoiceChannel(message.guild, args.slice(1).join(" "))
      : null;
    const store = readVcBansStore();
    const gBans = store.guilds[message.guild.id] || {};
    const lines = [];
    for (const [uid, entry] of Object.entries(gBans)) {
      if (filterCh) {
        if (entry.channels?.[filterCh.id]) {
          const info = entry.channels[filterCh.id];
          const exp = info.expiresAt
            ? ` (expires <t:${Math.floor(info.expiresAt / 1000)}:R>)`
            : " (Permanent)";
          lines.push(`• <@${uid}> (\`${uid}\`) — <#${filterCh.id}>${exp}`);
        }
      } else {
        if (entry.global) {
          const exp = entry.global.expiresAt
            ? ` (expires <t:${Math.floor(entry.global.expiresAt / 1000)}:R>)`
            : " (Permanent)";
          lines.push(`• <@${uid}> (\`${uid}\`) — **Global**${exp}`);
        }
        if (entry.channels) {
          for (const [chId, info] of Object.entries(entry.channels)) {
            const exp = info.expiresAt
              ? ` (expires <t:${Math.floor(info.expiresAt / 1000)}:R>)`
              : " (Permanent)";
            lines.push(`• <@${uid}> (\`${uid}\`) — <#${chId}>${exp}`);
          }
        }
      }
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(lines.length ? MOD_ORANGE : MOD_RED)
          .setTitle(
            filterCh ? `VC Bans — #${filterCh.name}` : "Voice Channel Bans",
          )
          .setDescription(
            lines.length
              ? lines.slice(0, 25).join("\n")
              : "No active voice channel bans found.",
          )
          .setFooter({ text: `Total entries: ${lines.length}` })
          .setTimestamp(),
      ],
    });
  }

  // .vcban info @user
  if (sub === "info") {
    const targetToken = args[1];
    const targetId = targetToken
      ? String(targetToken)
          .replace(/[<@!>]/g, "")
          .trim()
      : "";
    if (!/^\d{17,20}$/.test(targetId)) {
      return message.reply({
        embeds: [buildVcInvalidTargetsEmbed(usageLines)],
      });
    }
    const store = readVcBansStore();
    const entry = store.guilds[message.guild.id]?.[targetId];
    if (!entry || (!entry.global && !entry.channels)) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_RED)
            .setTitle("No VC Bans Found")
            .setDescription(
              `<@${targetId}> (\`${targetId}\`) has no active voice channel bans.`,
            )
            .setTimestamp(),
        ],
      });
    }
    const parts = [];
    if (entry.global) {
      const g = entry.global;
      const exp = g.expiresAt
        ? `<t:${Math.floor(g.expiresAt / 1000)}:R>`
        : "Permanent";
      parts.push(
        `**Global VC Ban**\nModerator: <@${g.modId}>\nDuration: ${exp}\nReason: ${g.reason || "No reason provided"}`,
      );
    }
    if (entry.channels) {
      for (const [chId, c] of Object.entries(entry.channels)) {
        const exp = c.expiresAt
          ? `<t:${Math.floor(c.expiresAt / 1000)}:R>`
          : "Permanent";
        parts.push(
          `**Channel:** <#${chId}>\nModerator: <@${c.modId}>\nDuration: ${exp}\nReason: ${c.reason || "No reason provided"}`,
        );
      }
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("VC Ban Info")
          .setDescription(
            `**User:** <@${targetId}> (\`${targetId}\`)\n\n${parts.join("\n\n")}`,
          )
          .setTimestamp(),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed(usageLines)] });
  }

  let idx = 0;
  let targetChannel = null;
  if (rest[idx]) {
    const maybeCh = resolveVoiceChannel(message.guild, rest[idx]);
    if (maybeCh) {
      targetChannel = maybeCh;
      idx++;
    }
  }
  let duration = null;
  if (rest[idx]) {
    const maybeDur = parseModDuration(rest[idx]);
    if (maybeDur) {
      duration = maybeDur;
      idx++;
    }
  }
  const reason = rest.slice(idx).join(" ").trim() || "No reason provided";
  const expiresAt = duration ? Date.now() + duration.ms : null;

  const store = readVcBansStore();
  if (!store.guilds[message.guild.id]) store.guilds[message.guild.id] = {};

  const ok = [];
  const failed = [];

  for (const userId of ids) {
    if (userId === message.author.id || userId === message.client.user.id) {
      failed.push(`<@${userId}> (cannot VC ban)`);
      continue;
    }
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (member && member.permissions.has(PermissionFlagsBits.Administrator)) {
      failed.push(`<@${userId}> (Administrator)`);
      continue;
    }

    if (!store.guilds[message.guild.id][userId])
      store.guilds[message.guild.id][userId] = {};
    const record = {
      modId: message.author.id,
      modUsername: message.author.username,
      reason,
      duration: duration ? duration.label : "Permanent",
      expiresAt,
      timestamp: Date.now(),
    };
    if (targetChannel) {
      if (!store.guilds[message.guild.id][userId].channels) {
        store.guilds[message.guild.id][userId].channels = {};
      }
      store.guilds[message.guild.id][userId].channels[targetChannel.id] =
        record;
    } else {
      store.guilds[message.guild.id][userId].global = record;
    }

    await applyVcBanOverwrite(
      message.guild,
      userId,
      targetChannel?.id || null,
      `${message.author.tag}: ${reason}`,
    );
    if (
      member?.voice?.channelId &&
      (!targetChannel || member.voice.channelId === targetChannel.id)
    ) {
      await member.voice
        .disconnect(`VC Banned by ${message.author.tag}: ${reason}`)
        .catch(() => {});
    }
    if (duration) {
      scheduleVcBanExpiry(
        message.guild,
        userId,
        targetChannel?.id || null,
        duration.ms,
      );
    }

    addModCase(message.guild.id, {
      userId,
      username: member?.user?.username || userId,
      modId: message.author.id,
      modUsername: message.author.username,
      action: targetChannel
        ? `VCBAN (${targetChannel.name})`
        : "VCBAN (Global)",
      reason,
      duration: duration ? duration.label : "Permanent",
    });
    ok.push(`<@${userId}>`);
  }

  writeVcBansStore(store);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? MOD_ORANGE : MOD_RED)
        .setTitle(ok.length ? "Voice Channel Ban Applied" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          {
            name: "Scope",
            value: targetChannel
              ? `<#${targetChannel.id}>`
              : "Global (All VCs)",
            inline: true,
          },
          {
            name: "Duration",
            value: duration ? duration.label : "Permanent",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          { name: "Reason", value: reason, inline: false },
          ...(failed.length
            ? [{ name: "Skipped", value: failed.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCUNBAN / VOICEUNBAN ----------
async function handleVcUnbanCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const prefix = detectUsedPrefix(message);
  if (
    !hasModPerm(message.member, PermissionFlagsBits.ManageChannels) &&
    !hasModPerm(message.member, PermissionFlagsBits.MoveMembers)
  ) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Manage Channels** or **Move Members** permission to use this command.",
        ),
      ],
    });
  }

  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({
      embeds: [
        buildVcInvalidTargetsEmbed([`${prefix}vcunban @user [#channel|name]`]),
      ],
    });
  }

  const targetChannel = rest.length
    ? resolveVoiceChannel(message.guild, rest.join(" "))
    : null;
  const store = readVcBansStore();
  const gBans = store.guilds[message.guild.id] || {};
  const ok = [];
  const skipped = [];

  for (const userId of ids) {
    const entry = gBans[userId];
    if (!entry) {
      skipped.push(`<@${userId}> (not banned)`);
      continue;
    }
    if (targetChannel) {
      if (entry.channels?.[targetChannel.id]) {
        delete entry.channels[targetChannel.id];
        if (!Object.keys(entry.channels).length) delete entry.channels;
        if (!entry.global && !entry.channels) delete gBans[userId];
        await clearVcBanOverwrite(message.guild, userId, targetChannel.id);
        ok.push(`<@${userId}>`);
      } else {
        skipped.push(`<@${userId}> (not banned in #${targetChannel.name})`);
      }
    } else {
      delete gBans[userId];
      await clearVcBanOverwrite(message.guild, userId, null);
      ok.push(`<@${userId}>`);
    }

    if (ok.includes(`<@${userId}>`)) {
      addModCase(message.guild.id, {
        userId,
        username: userId,
        modId: message.author.id,
        modUsername: message.author.username,
        action: targetChannel
          ? `VCUNBAN (${targetChannel.name})`
          : "VCUNBAN (Global)",
        reason: "Voice ban removed",
      });
    }
  }

  writeVcBansStore(store);

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? 0x22c55e : MOD_RED)
        .setTitle(ok.length ? "Voice Channel Ban Removed" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          {
            name: "Scope",
            value: targetChannel
              ? `<#${targetChannel.id}>`
              : "Global (All VCs)",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCMUTE ----------
async function handleVcMuteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.MuteMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Mute Members** permission to use this command.",
        ),
      ],
    });
  }
  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed()] });
  }
  const duration = rest[0] ? parseModDuration(rest[0]) : null;
  const reason =
    (duration ? rest.slice(1) : rest).join(" ").trim() || "No reason provided";

  const ok = [];
  const skipped = [];
  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      skipped.push(`<@${userId}> (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${userId}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.setMute(true, `${message.author.tag}: ${reason}`);
      const timerKey = `${message.guild.id}:${userId}`;
      if (vcMuteTimers.has(timerKey)) {
        clearTimeout(vcMuteTimers.get(timerKey));
        vcMuteTimers.delete(timerKey);
      }
      if (duration && duration.ms <= 2147483647) {
        const t = setTimeout(async () => {
          vcMuteTimers.delete(timerKey);
          const fresh = await message.guild.members
            .fetch(userId)
            .catch(() => null);
          if (fresh?.voice?.channelId && fresh.voice.serverMute) {
            await fresh.voice
              .setMute(false, "Timed VC mute expired")
              .catch(() => {});
          }
        }, duration.ms);
        t.unref?.();
        vcMuteTimers.set(timerKey, t);
      }
      addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "VCMUTE",
        reason,
        duration: duration ? duration.label : "Permanent",
      });
      ok.push(`<@${userId}>`);
    } catch {
      skipped.push(`<@${userId}> (failed)`);
    }
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? MOD_ORANGE : MOD_RED)
        .setTitle(ok.length ? "Member(s) Voice Muted" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          {
            name: "Duration",
            value: duration ? duration.label : "Indefinite",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          { name: "Reason", value: reason, inline: false },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCUNMUTE ----------
async function handleVcUnmuteCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.MuteMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Mute Members** permission to use this command.",
        ),
      ],
    });
  }
  const { ids } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed()] });
  }
  const ok = [];
  const skipped = [];
  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      skipped.push(`<@${userId}> (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${userId}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.setMute(false, `Unmuted by ${message.author.tag}`);
      const timerKey = `${message.guild.id}:${userId}`;
      if (vcMuteTimers.has(timerKey)) {
        clearTimeout(vcMuteTimers.get(timerKey));
        vcMuteTimers.delete(timerKey);
      }
      ok.push(`<@${userId}>`);
    } catch {
      skipped.push(`<@${userId}> (failed)`);
    }
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? 0x22c55e : MOD_RED)
        .setTitle(ok.length ? "Member(s) Voice Unmuted" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCDEAFEN ----------
async function handleVcDeafenCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.DeafenMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Deafen Members** permission to use this command.",
        ),
      ],
    });
  }
  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed()] });
  }
  const duration = rest[0] ? parseModDuration(rest[0]) : null;
  const reason =
    (duration ? rest.slice(1) : rest).join(" ").trim() || "No reason provided";

  const ok = [];
  const skipped = [];
  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      skipped.push(`<@${userId}> (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${userId}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.setDeaf(true, `${message.author.tag}: ${reason}`);
      const timerKey = `${message.guild.id}:${userId}`;
      if (vcDeafenTimers.has(timerKey)) {
        clearTimeout(vcDeafenTimers.get(timerKey));
        vcDeafenTimers.delete(timerKey);
      }
      if (duration && duration.ms <= 2147483647) {
        const t = setTimeout(async () => {
          vcDeafenTimers.delete(timerKey);
          const fresh = await message.guild.members
            .fetch(userId)
            .catch(() => null);
          if (fresh?.voice?.channelId && fresh.voice.serverDeaf) {
            await fresh.voice
              .setDeaf(false, "Timed VC deafen expired")
              .catch(() => {});
          }
        }, duration.ms);
        t.unref?.();
        vcDeafenTimers.set(timerKey, t);
      }
      addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "VCDEAFEN",
        reason,
        duration: duration ? duration.label : "Permanent",
      });
      ok.push(`<@${userId}>`);
    } catch {
      skipped.push(`<@${userId}> (failed)`);
    }
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? MOD_ORANGE : MOD_RED)
        .setTitle(ok.length ? "Member(s) Voice Deafened" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          {
            name: "Duration",
            value: duration ? duration.label : "Indefinite",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          { name: "Reason", value: reason, inline: false },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCUNDEAFEN ----------
async function handleVcUndeafenCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.DeafenMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Deafen Members** permission to use this command.",
        ),
      ],
    });
  }
  const { ids } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed()] });
  }
  const ok = [];
  const skipped = [];
  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      skipped.push(`<@${userId}> (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${userId}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.setDeaf(false, `Undeafened by ${message.author.tag}`);
      const timerKey = `${message.guild.id}:${userId}`;
      if (vcDeafenTimers.has(timerKey)) {
        clearTimeout(vcDeafenTimers.get(timerKey));
        vcDeafenTimers.delete(timerKey);
      }
      ok.push(`<@${userId}>`);
    } catch {
      skipped.push(`<@${userId}> (failed)`);
    }
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? 0x22c55e : MOD_RED)
        .setTitle(ok.length ? "Member(s) Voice Undeafened" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCKICK / VCDISCONNECT ----------
async function handleVcKickCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.MoveMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Move Members** permission to use this command.",
        ),
      ],
    });
  }
  const { ids, rest } = extractLeadingUserIds(args);
  if (!ids.length) {
    return message.reply({ embeds: [buildVcInvalidTargetsEmbed()] });
  }
  const reason = rest.join(" ").trim() || "No reason provided";
  const ok = [];
  const skipped = [];
  for (const userId of ids) {
    const member = await message.guild.members.fetch(userId).catch(() => null);
    if (!member) {
      skipped.push(`<@${userId}> (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${userId}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.disconnect(`${message.author.tag}: ${reason}`);
      addModCase(message.guild.id, {
        userId,
        username: member.user.username,
        modId: message.author.id,
        modUsername: message.author.username,
        action: "VCKICK",
        reason,
      });
      ok.push(`<@${userId}>`);
    } catch {
      skipped.push(`<@${userId}> (failed)`);
    }
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? MOD_ORANGE : MOD_RED)
        .setTitle(
          ok.length ? "Member(s) Disconnected from VC" : "Action Failed",
        )
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          { name: "Reason", value: reason, inline: false },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ---------- VCMOVE / VCMOVEALL ----------
async function handleVcMoveCommand(message, args = [], moveAll = false) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.MoveMembers)) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          "You need **Move Members** permission to use this command.",
        ),
      ],
    });
  }
  if (args.length < 2) {
    return message.reply({ embeds: [buildVcMoveInvalidUsageEmbed()] });
  }

  if (moveAll) {
    const fromCh = resolveVoiceChannel(message.guild, args[0]);
    const toCh = resolveVoiceChannel(message.guild, args.slice(1).join(" "));
    if (!fromCh || !toCh) {
      return message.reply({ embeds: [buildVcMoveInvalidUsageEmbed()] });
    }
    const members = [...fromCh.members.values()];
    if (!members.length) {
      return message.reply({
        embeds: [isModFailEmbed(`No members found in <#${fromCh.id}>.`)],
      });
    }
    let moved = 0;
    for (const m of members) {
      try {
        await m.voice.setChannel(toCh, `vcmoveall by ${message.author.tag}`);
        moved++;
      } catch {}
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(moved ? 0x22c55e : MOD_RED)
          .setTitle("Moved All Members")
          .setDescription(
            `Moved **${moved}/${members.length}** member(s) from <#${fromCh.id}> to <#${toCh.id}>.`,
          )
          .setTimestamp(),
      ],
    });
  }

  const destToken = args[args.length - 1];
  const targetCh = resolveVoiceChannel(message.guild, destToken);
  if (!targetCh) {
    return message.reply({ embeds: [buildVcMoveInvalidUsageEmbed()] });
  }

  const memberTokens = args.slice(0, -1);
  if (!memberTokens.length) {
    return message.reply({ embeds: [buildVcMoveInvalidUsageEmbed()] });
  }

  const ok = [];
  const skipped = [];
  for (const tok of memberTokens) {
    const member = await resolveTargetMemberByToken(message.guild, tok);
    if (!member) {
      skipped.push(`\`${tok}\` (not found)`);
      continue;
    }
    if (!member.voice?.channelId) {
      skipped.push(`<@${member.id}> (not in VC)`);
      continue;
    }
    try {
      await member.voice.setChannel(
        targetCh,
        `vcmove by ${message.author.tag}`,
      );
      ok.push(`<@${member.id}>`);
    } catch {
      skipped.push(`<@${member.id}> (failed)`);
    }
  }

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(ok.length ? 0x22c55e : MOD_RED)
        .setTitle(ok.length ? "Member(s) Moved" : "Action Failed")
        .addFields(
          {
            name: "Target(s)",
            value: ok.length ? ok.join(", ") : "None",
            inline: true,
          },
          { name: "Destination", value: `<#${targetCh.id}>`, inline: true },
          { name: "Moderator", value: `<@${message.author.id}>`, inline: true },
          ...(skipped.length
            ? [{ name: "Skipped", value: skipped.join(", "), inline: false }]
            : []),
        )
        .setTimestamp(),
    ],
  });
}

// ==========================================
// STATS TRACKER SUITE (11 commands — SNITCH STYLE)
// Exact emojis: Info <#1584100117072449547>, Cross <#1585537373515677697>
// .schannel deferred for later per user request
// ==========================================

const STATS_DISABLED_EMOJI = "<:1473933052588724224:1585537373515677697>";
const STATS_TRACKER_CONFIG_FILE = path.join(
  __dirname,
  "stats-tracker-config.json",
);
const STATS_ACTIVITY_DATA_FILE = path.join(__dirname, "stats-activity.json");

function buildInsufficientPermsEmbed(permName = "Administrator") {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setDescription(
      `# ${VOICE_REQUIRED_EMOJI} Insufficient Permissions\nYou are missing the following permissions: \`${permName}\``,
    );
}

function buildStatsDisabledEmbed(text) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setDescription(
      `${STATS_DISABLED_EMOJI} ${text || "Stats Tracker system is currently disabled on this server."}`,
    );
}

function readStatsTrackerConfig() {
  const data = readJson(STATS_TRACKER_CONFIG_FILE);
  if (!data.guilds || typeof data.guilds !== "object") data.guilds = {};
  return data;
}

function isStatsTrackerEnabled(guildId) {
  const cfg = readStatsTrackerConfig();
  const entry = cfg.guilds[guildId];
  if (!entry || typeof entry.enabled !== "boolean") return true; // Enabled by default
  return entry.enabled;
}

function setStatsTrackerEnabled(guildId, enabled) {
  const cfg = readStatsTrackerConfig();
  cfg.guilds[guildId] = {
    ...(cfg.guilds[guildId] || {}),
    enabled: Boolean(enabled),
    updatedAt: Date.now(),
  };
  writeJson(STATS_TRACKER_CONFIG_FILE, cfg);
}

function getGuildStatsSnapshot(guildId) {
  const safeRead = (fname) => readJson(path.join(__dirname, fname));
  const ranks = safeRead("rank-data.json");
  const serverStats = safeRead("serverStats.json");
  const statsStore = safeRead("stats-data.json");
  const activity = safeRead("stats-activity.json");
  return {
    guildId,
    exportedAt: new Date().toISOString(),
    ranks: ranks[guildId] || ranks.guilds?.[guildId] || {},
    serverStats: serverStats[guildId] || serverStats.guilds?.[guildId] || {},
    statsStore: statsStore[guildId] || statsStore.guilds?.[guildId] || {},
    activity: activity[guildId] || {},
  };
}

function getUserActivityList(guildId, member, days = 14) {
  const activityStore = readJson(STATS_ACTIVITY_DATA_FILE);
  const userMap = activityStore[guildId]?.[member.id] || {};
  const entries = [];
  for (const [name, info] of Object.entries(userMap)) {
    const mins = Math.max(0, Math.round(Number(info?.minutes || info || 0)));
    if (mins > 0) entries.push({ name, minutes: mins });
  }
  // Include current live presence activities if not yet recorded
  const presActs = member.presence?.activities || [];
  for (const act of presActs) {
    if (!act?.name || act.type === 4) continue; // skip custom status
    if (!entries.some((e) => e.name.toLowerCase() === act.name.toLowerCase())) {
      const started = act.timestamps?.start
        ? Date.now() - Number(act.timestamps.start)
        : 0;
      const mins = Math.max(0, Math.floor(started / 60000));
      entries.push({ name: act.name, minutes: mins });
    }
  }
  entries.sort((a, b) => b.minutes - a.minutes);
  const totalMinutes = entries.reduce((acc, e) => acc + e.minutes, 0);
  return { entries, totalMinutes, days };
}

function formatDateDMY(ts) {
  if (!ts) return "N/A";
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

async function createActivityStatsCard(member, data, page = 1, totalPages = 1) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960;
  const H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Dark gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#121316");
  bg.addColorStop(1, "#0d0e11");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer card subtle rounded corners look
  const drawCard = (x, y, w, h, r, fill, stroke = "rgba(255,255,255,0.05)") => {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // Header: Avatar (rounded square/circle)
  const avatarUrl = member.user.displayAvatarURL({
    extension: "png",
    size: 256,
    forceStatic: true,
  });
  const avImg = await loadCanvasImageSafe(avatarUrl);
  ctx.save();
  drawRoundedRectPath(ctx, 32, 24, 68, 68, 16);
  ctx.clip();
  if (avImg) ctx.drawImage(avImg, 32, 24, 68, 68);
  else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(32, 24, 68, 68);
  }
  ctx.restore();

  // Display name + subtitle
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 28px 'Segoe UI', Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(
    String(member.displayName || member.user.username).slice(0, 26),
    116,
    30,
  );

  ctx.fillStyle = "#949ba4";
  ctx.font = "500 17px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("🎮 Activity Statistics", 116, 65);

  // Top-right "Joined On" badge
  drawCard(795, 28, 130, 56, 10, "#1c1e22", "rgba(255,255,255,0.06)");
  ctx.fillStyle = "#949ba4";
  ctx.font = "600 12px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Joined On", 860, 38);
  ctx.fillStyle = "#f43f8e";
  ctx.font = "700 17px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(formatDateDMY(member.joinedTimestamp), 860, 57);
  ctx.textAlign = "left";

  // Left card: Server Lookback
  drawCard(32, 114, 282, 304, 14, "#16171a", "rgba(255,255,255,0.05)");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Server Lookback", 52, 134);

  // Refresh icon badge
  drawCard(266, 130, 28, 28, 6, "#252930");
  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 14px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("⇄", 280, 136);

  // Big centered minutes
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 58px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(data.totalMinutes || 0), 173, 240);
  ctx.fillStyle = "#8a919e";
  ctx.font = "600 18px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("minutes", 173, 304);
  ctx.textAlign = "left";

  // Right card: Activity List (2 columns x 5 rows = 10 slots)
  drawCard(334, 114, 594, 304, 14, "#16171a", "rgba(255,255,255,0.05)");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Activity List", 356, 134);
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText("🎮", 884, 134);

  const offset = (page - 1) * 10;
  for (let i = 0; i < 10; i++) {
    const col = i < 5 ? 0 : 1;
    const row = i % 5;
    const x = col === 0 ? 356 : 642;
    const y = 176 + row * 46;
    const item = data.entries[offset + i] || null;
    drawCard(x, y, 268, 38, 8, "#1c1e22", "rgba(255,255,255,0.04)");

    // Number badge
    drawCard(x + 8, y + 7, 24, 24, 5, "#2b2f36");
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 12px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(offset + i + 1), x + 20, y + 19.5);

    // Label
    ctx.textAlign = "left";
    if (item) {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 14px 'Segoe UI', Arial, sans-serif";
      const label =
        item.name.length > 18 ? item.name.slice(0, 17) + "…" : item.name;
      ctx.fillText(`${label}`, x + 42, y + 19.5);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 12px 'Segoe UI', Arial, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${item.minutes}m`, x + 258, y + 19.5);
      ctx.textAlign = "left";
    } else {
      ctx.fillStyle = "#64748b";
      ctx.font = "600 14px 'Segoe UI', Arial, sans-serif";
      ctx.fillText("N/A", x + 42, y + 19.5);
    }
    ctx.textBaseline = "top";
  }

  // Footer
  ctx.fillStyle = "#565d68";
  ctx.font = "500 13px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    `Server Lookback: Last ${data.days} days — Timezone: IST`,
    32,
    442,
  );
  ctx.textAlign = "right";
  ctx.fillText("Powered by Zenith Stats", W - 32, 442);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

function buildSactivityComponents(
  targetId,
  page,
  totalPages,
  days,
  mode = "main",
) {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sact_range:${targetId}:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sact_range:${targetId}:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sact_range:${targetId}:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sact_custom:${targetId}`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`sact_back:${targetId}:${page}:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sact_nav_first:${targetId}:1:${days}`)
      .setLabel("First")
      .setStyle(ButtonStyle.Success)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`sact_nav_prev:${targetId}:${Math.max(1, page - 1)}:${days}`)
      .setLabel("Previous")
      .setStyle(ButtonStyle.Success)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`sact_page:${targetId}`)
      .setLabel(`Page ${page}/${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(
        `sact_nav_next:${targetId}:${Math.min(totalPages, page + 1)}:${days}`,
      )
      .setLabel("Next")
      .setStyle(ButtonStyle.Success)
      .setDisabled(page >= totalPages),
    new ButtonBuilder()
      .setCustomId(`sact_nav_last:${targetId}:${totalPages}:${days}`)
      .setLabel("Last")
      .setStyle(ButtonStyle.Success)
      .setDisabled(page >= totalPages),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sact_refresh:${targetId}:${page}:${days}`)
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`sact_clock:${targetId}:${page}:${days}`)
      .setEmoji("🕒")
      .setStyle(ButtonStyle.Secondary),
  );
  return [row1, row2];
}

async function buildSactivityPayload(
  guild,
  member,
  page = 1,
  days = 14,
  mode = "main",
) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  const data = getUserActivityList(guild.id, member, safeDays);
  const totalPages = Math.max(1, Math.ceil(data.entries.length / 10));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const buf = await createActivityStatsCard(member, data, safePage, totalPages);
  return {
    files: [{ attachment: buf, name: "zenith-activity.png" }],
    components: buildSactivityComponents(
      member.id,
      safePage,
      totalPages,
      safeDays,
      mode,
    ),
  };
}

// ---------- EXPORTSTATS ----------
async function handleExportStatsCommand(message) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.Administrator)) {
    return message.reply({
      embeds: [buildInsufficientPermsEmbed("Administrator")],
    });
  }
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const snapshot = getGuildStatsSnapshot(message.guild.id);
  const buffer = Buffer.from(JSON.stringify(snapshot, null, 2), "utf8");
  const fileName = `zenith-stats-${message.guild.id}.json`;
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x10d98a)
        .setTitle("📤 Server Statistics Exported")
        .setDescription(
          `Exported full stats snapshot for **${message.guild.name}** as \`${fileName}\`.`,
        )
        .setTimestamp(),
    ],
    files: [new AttachmentBuilder(buffer, { name: fileName })],
  });
}

// ---------- IMPORTSTATS ----------
async function handleImportStatsCommand(message) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.Administrator)) {
    return message.reply({
      embeds: [buildInsufficientPermsEmbed("Administrator")],
    });
  }
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled. Enable it first.",
        ),
      ],
    });
  }
  const att = message.attachments.first();
  if (
    !att ||
    !String(att.name || "")
      .toLowerCase()
      .endsWith(".json")
  ) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Please attach an exported `.json` stats file with this command.",
        ),
      ],
    });
  }
  try {
    const res = await fetch(att.url, { signal: AbortSignal.timeout(10000) });
    const parsed = await res.json();
    if (!parsed || typeof parsed !== "object") {
      return message.reply({
        embeds: [isModFailEmbed("Invalid JSON stats file.")],
      });
    }
    if (parsed.activity && typeof parsed.activity === "object") {
      const aStore = readJson(STATS_ACTIVITY_DATA_FILE);
      aStore[message.guild.id] = parsed.activity;
      writeJson(STATS_ACTIVITY_DATA_FILE, aStore);
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x10d98a)
          .setTitle("📥 Server Statistics Imported")
          .setDescription(
            `Successfully imported stats from \`${att.name}\` for **${message.guild.name}**.`,
          )
          .setTimestamp(),
      ],
    });
  } catch (err) {
    return message.reply({
      embeds: [isModFailEmbed(`Import failed: ${err.message}`)],
    });
  }
}

// ---------- SACTIVITY ----------
async function handleSactivityCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const { member } = await resolveUserInfoTarget(message, args);
  const targetMember = member || message.member;
  try {
    const payload = await buildSactivityPayload(
      message.guild,
      targetMember,
      1,
      14,
      "main",
    );
    return message.reply(payload);
  } catch (err) {
    console.error("[Stats] sactivity card error:", err);
    return message.reply({
      embeds: [
        isModFailEmbed("Activity statistics card generate nahi ho saka."),
      ],
    });
  }
}

// ---------- SCHANNEL (Overview + Chart Canvas Cards — SNITCH STYLE) ----------
const SCHART_BLURPLE = 0x5865f2;

function getChannelStatsData(guild, channel, days = 14) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  const safeRead = (fname) => readJson(path.join(__dirname, fname));
  const gData = readServerStatsGuild(guild.id);
  const chData = gData.channels?.[channel.id] || {};
  const dailyMap = chData.daily
    ? chData.daily
    : Object.fromEntries(
        Object.entries(gData.msgChannels || {}).map(([dk, obj]) => [
          dk,
          obj?.[channel.id] || 0,
        ]),
      );

  const labels = [];
  const series = [];
  const now = new Date();
  let total14 = 0;
  let total7 = 0;
  let todayCount = 0;

  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const lbl = d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    const count = Math.max(0, Number(dailyMap[key] || 0));
    labels.push(lbl);
    series.push(count);
    total14 += count;
    if (i < 7) total7 += count;
    if (i === 0) todayCount = count;
  }

  const membersMap = chData.members || {};
  const topMembers = Object.entries(membersMap)
    .map(([id, cnt]) => {
      const m = guild.members.cache.get(id);
      return {
        id,
        name: m?.displayName || m?.user?.username || `User ${id.slice(-4)}`,
        count: Number(cnt || 0),
      };
    })
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const contributors = topMembers.length;
  return {
    days: safeDays,
    today: todayCount,
    d7: total7,
    d14: total14,
    contribToday: todayCount > 0 ? Math.min(contributors || 1, 1) : 0,
    contrib7: total7 > 0 ? contributors : 0,
    contrib14: total14 > 0 ? contributors : 0,
    topMembers,
    labels,
    series,
  };
}

async function createChannelOverviewCard(guild, channel, data) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960;
  const H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#121316");
  bg.addColorStop(1, "#0d0e11");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const drawCard = (x, y, w, h, r, fill, stroke = "rgba(255,255,255,0.05)") => {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // Header
  ctx.fillStyle = "#64748b";
  ctx.font = "800 38px 'Segoe UI', Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText("#", 32, 24);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 28px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(channel.name || "channel").slice(0, 26), 66, 26);
  ctx.fillStyle = "#6e7681";
  ctx.font = "500 16px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(guild.name || "Server").slice(0, 32), 66, 60);

  // Top-right Created On badge
  drawCard(795, 28, 130, 56, 10, "#1c1e22", "rgba(255,255,255,0.06)");
  ctx.fillStyle = "#949ba4";
  ctx.font = "600 12px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Created On", 860, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 17px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(formatDateDMY(channel.createdTimestamp), 860, 57);
  ctx.textAlign = "left";

  // Top Row: 3 cards
  // 1) Channel Lookback
  drawCard(32, 104, 282, 134, 12, "#16171a");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Channel Lookback", 50, 122);
  drawCard(268, 119, 26, 26, 6, "#252930");
  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 13px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("⇄", 281, 125);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(data.d14), 173, 152);
  ctx.fillStyle = "#8a919e";
  ctx.font = "600 15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("messages", 173, 203);
  ctx.textAlign = "left";

  // 2) Messages breakdown
  drawCard(338, 104, 282, 134, 12, "#16171a");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Messages", 356, 122);
  ctx.fillStyle = "#64748b";
  ctx.fillText("#", 584, 122);
  const msgRows = [
    ["Today", `${data.today} messages`],
    ["7d", `${data.d7} messages`],
    ["14d", `${data.d14} messages`],
  ];
  msgRows.forEach(([lbl, val], i) => {
    const ry = 154 + i * 26;
    drawCard(354, ry, 250, 21, 5, "#1c1e22", "rgba(255,255,255,0.03)");
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 12px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(lbl, 364, ry + 4);
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    ctx.fillText(val, 594, ry + 4);
    ctx.textAlign = "left";
  });

  // 3) Contributors breakdown
  drawCard(644, 104, 282, 134, 12, "#16171a");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Contributors", 662, 122);
  ctx.fillStyle = "#3b82f6";
  ctx.fillText("👤", 886, 122);
  const conRows = [
    ["Today", `${data.contribToday} members`],
    ["7d", `${data.contrib7} members`],
    ["14d", `${data.contrib14} members`],
  ];
  conRows.forEach(([lbl, val], i) => {
    const ry = 154 + i * 26;
    drawCard(660, ry, 250, 21, 5, "#1c1e22", "rgba(255,255,255,0.03)");
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 12px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(lbl, 670, ry + 4);
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    ctx.fillText(val, 900, ry + 4);
    ctx.textAlign = "left";
  });

  // Bottom Left: Top Message Members
  drawCard(32, 256, 430, 166, 12, "#16171a");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Top Message Members", 50, 274);
  ctx.fillStyle = "#64748b";
  ctx.fillText("#", 428, 274);
  for (let i = 0; i < 3; i++) {
    const ry = 308 + i * 36;
    drawCard(48, ry, 398, 30, 6, "#1c1e22", "rgba(255,255,255,0.03)");
    const m = data.topMembers[i];
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 13px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(
      m ? `👤 ${m.name.slice(0, 22)}` : "👤 No Member Data",
      60,
      ry + 8,
    );
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.fillText(m ? `${m.count} msgs` : "N/A", 434, ry + 8);
    ctx.textAlign = "left";
  }

  // Bottom Right: Message Graph (pink line + dots)
  drawCard(486, 256, 440, 166, 12, "#16171a");
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Message Graph", 506, 274);
  ctx.fillStyle = "#64748b";
  ctx.fillText("#", 892, 274);

  const gx = 510;
  const gy = 314;
  const gw = 392;
  const gh = 86;
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const ly = gy + (gh / 3) * i;
    ctx.beginPath();
    ctx.moveTo(gx, ly);
    ctx.lineTo(gx + gw, ly);
    ctx.stroke();
  }
  const maxVal = Math.max(1, ...data.series);
  const stepX = data.series.length > 1 ? gw / (data.series.length - 1) : gw;
  ctx.strokeStyle = "#ec4899";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  data.series.forEach((v, i) => {
    const px = gx + i * stepX;
    const py = gy + gh - (v / maxVal) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  data.series.forEach((v, i) => {
    const px = gx + i * stepX;
    const py = gy + gh - (v / maxVal) * gh;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#f472b6";
    ctx.fill();
  });

  // Footer
  ctx.fillStyle = "#565d68";
  ctx.font = "500 13px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(
    `Server Lookback: Last ${data.days} days — Timezone: IST`,
    32,
    444,
  );
  ctx.textAlign = "right";
  ctx.fillText("Powered by Zenith Stats", W - 32, 444);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

async function createLineChartCard({
  title,
  subtitle,
  badgeLabel,
  badgeValue,
  accent = "#22c55e",
  labels,
  series,
  days = 14,
}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960;
  const H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#121316");
  bg.addColorStop(1, "#0d0e11");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#64748b";
  ctx.font = "800 36px 'Segoe UI', Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText("#", 32, 24);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 28px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(title || "Stats").slice(0, 28), 66, 26);
  ctx.fillStyle = "#6e7681";
  ctx.font = "500 15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(subtitle || "Channel Stats"), 66, 60);

  // Top-right badge
  drawRoundedRectPath(ctx, 780, 28, 148, 56, 10);
  ctx.fillStyle = "#1c1e22";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#949ba4";
  ctx.font = "700 11px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(badgeLabel || "MESSAGES").toUpperCase(), 798, 38);
  ctx.fillStyle = accent;
  ctx.font = "800 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(badgeValue ?? "0"), 798, 54);

  // Chart area
  const gx = 72;
  const gy = 112;
  const gw = 846;
  const gh = 286;
  const maxVal = Math.max(10, ...series);
  const ySteps = 5;
  ctx.font = "600 12px 'Segoe UI', Arial, sans-serif";
  for (let i = 0; i <= ySteps; i++) {
    const val = Math.round((maxVal / ySteps) * (ySteps - i));
    const ly = gy + (gh / ySteps) * i;
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, ly);
    ctx.lineTo(gx + gw, ly);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = "right";
    ctx.fillText(String(val), gx - 14, ly - 6);
  }
  ctx.textAlign = "left";

  const stepX = series.length > 1 ? gw / (series.length - 1) : gw;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  series.forEach((v, i) => {
    const px = gx + i * stepX;
    const py = gy + gh - (v / maxVal) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  series.forEach((v, i) => {
    const px = gx + i * stepX;
    const py = gy + gh - (v / maxVal) * gh;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  });

  // Angled X-axis labels
  const labelEvery = Math.max(1, Math.floor(labels.length / 5));
  ctx.fillStyle = "#6e7681";
  ctx.font = "600 11px 'Segoe UI', Arial, sans-serif";
  labels.forEach((lbl, i) => {
    if (i % labelEvery !== 0 && i !== labels.length - 1) return;
    const px = gx + i * stepX;
    ctx.save();
    ctx.translate(px, gy + gh + 16);
    ctx.rotate(-0.45);
    ctx.fillText(lbl, -14, 0);
    ctx.restore();
  });

  // Footer
  ctx.fillStyle = "#565d68";
  ctx.font = "500 13px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(`Server Lookback: Last ${days} days — Timezone: IST`, 32, 444);
  ctx.textAlign = "right";
  ctx.fillText("Powered by Zenith Stats", W - 32, 444);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

function buildSchannelComponents(
  channelId,
  view = "overview",
  days = 14,
  mode = "main",
) {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sch_range:${channelId}:${view}:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sch_range:${channelId}:${view}:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sch_range:${channelId}:${view}:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sch_custom:${channelId}:${view}`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`sch_back:${channelId}:${view}:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(
          `sch_view:${channelId}:${view === "overview" ? "chart" : "overview"}:${days}`,
        )
        .setEmoji(view === "overview" ? "📈" : "📊")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`sch_refresh:${channelId}:${view}:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`sch_clock:${channelId}:${view}:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

async function buildSchannelPayload(
  guild,
  channel,
  view = "overview",
  days = 14,
  mode = "main",
) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  const data = getChannelStatsData(guild, channel, safeDays);
  const buf =
    view === "chart"
      ? await createLineChartCard({
          title: channel.name,
          subtitle: "Channel Stats",
          badgeLabel: "MESSAGES",
          badgeValue: data.d14,
          accent: "#22c55e",
          labels: data.labels,
          series: data.series,
          days: safeDays,
        })
      : await createChannelOverviewCard(guild, channel, data);
  return {
    files: [
      {
        attachment: buf,
        name:
          view === "chart"
            ? "zenith-channel-chart.png"
            : "zenith-channel-stats.png",
      },
    ],
    components: buildSchannelComponents(channel.id, view, safeDays, mode),
  };
}

async function handleSchannelCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  let targetCh = message.mentions.channels?.first() || null;
  if (!targetCh && args[0]) {
    const cleaned = String(args[0]).replace(/[<#>]/g, "").trim();
    if (/^\d{17,20}$/.test(cleaned))
      targetCh = message.guild.channels.cache.get(cleaned) || null;
  }
  if (!targetCh) targetCh = message.channel;
  try {
    return message.reply(
      await buildSchannelPayload(
        message.guild,
        targetCh,
        "overview",
        14,
        "main",
      ),
    );
  } catch (err) {
    console.error("[Stats] schannel error:", err);
    return message.reply({
      embeds: [isModFailEmbed("Channel stats card generate nahi ho saka.")],
    });
  }
}

// ---------- SCHART (EXACT SNITCH DROPDOWN MENU) ----------
function buildSchartMenuPayload(ownerId) {
  const embed = new EmbedBuilder()
    .setColor(SCHART_BLURPLE)
    .setTitle("Chart Command — Select Type")
    .setDescription(
      "Use the menu below to select the type of stats.\n" +
        "*Hint: You can provide an option below as a shortcut. (Example: `schart message`)*\n\n" +
        "**Server Stats**\n" +
        "Messages — `message`\n" +
        "🔊 Voice — `voice`\n" +
        "👤 Members — `member`\n" +
        "🌙 Status (Online, DnD, Idle) — `status`\n" +
        "🎮 Activities — `activity`\n" +
        "👤 Invites — `invite`",
    );

  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`schart_pick:${ownerId}`)
      .setPlaceholder("Select type of stats...")
      .addOptions([
        { label: "Messages", value: "message", emoji: "💬" },
        { label: "Voice", value: "voice", emoji: "🔊" },
        { label: "Members", value: "member", emoji: "👤" },
        { label: "Status", value: "status", emoji: "🌙" },
        { label: "Activities", value: "activity", emoji: "🎮" },
        { label: "Invites", value: "invite", emoji: "🎟️" },
      ]),
  );

  return { embeds: [embed], components: [row] };
}

function drawSmoothCurve(
  ctx,
  pts,
  strokeColor,
  fillColor = null,
  baseY = null,
) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(midX, p0.y, midX, p1.y, p1.x, p1.y);
  }
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (fillColor && baseY !== null) {
    ctx.lineTo(pts[pts.length - 1].x, baseY);
    ctx.lineTo(pts[0].x, baseY);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
  }

  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor + "44";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
}

function drawChartHeaderAndBoxes(
  ctx,
  W,
  guildName,
  guildIconImg,
  subtitle,
  boxes,
) {
  // Guild icon rounded square
  const ix = 28,
    iy = 24,
    is = 52;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ix, iy, is, is, 12);
  ctx.clip();
  if (guildIconImg) {
    ctx.drawImage(guildIconImg, ix, iy, is, is);
  } else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(ix, iy, is, is);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      String(guildName || "Z")
        .slice(0, 1)
        .toUpperCase(),
      ix + is / 2,
      iy + is / 2,
    );
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();

  // Guild name & subtitle
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(
    String(guildName || "Server").slice(0, 26),
    ix + is + 14,
    iy + 24,
  );
  ctx.fillStyle = "#8a8f98";
  ctx.font = "15px sans-serif";
  ctx.fillText(subtitle, ix + is + 14, iy + 46);

  // Top-right KPI boxes (3 boxes)
  const boxW = 136,
    boxH = 54,
    gap = 10;
  let bx = W - 28 - (boxes.length * boxW + (boxes.length - 1) * gap);
  for (const b of boxes) {
    ctx.fillStyle = "#181920";
    ctx.beginPath();
    ctx.roundRect(bx, 24, boxW, boxH, 10);
    ctx.fill();
    ctx.strokeStyle = "#262832";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#8a8f98";
    ctx.font = "bold 10px sans-serif";
    ctx.fillText(String(b.label || "").toUpperCase(), bx + 12, 42);

    ctx.fillStyle = b.color || "#ffffff";
    ctx.font = "bold 19px sans-serif";
    ctx.fillText(String(b.value ?? "0").slice(0, 12), bx + 12, 66);
    bx += boxW + gap;
  }
}

function drawChartFooter(ctx, W, H, days) {
  ctx.fillStyle = "#6c727f";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    `Server Lookback: Last ${days} days — Timezone: IST`,
    28,
    H - 14,
  );
  ctx.textAlign = "right";
  ctx.fillText("Powered by Zenith Stats", W - 28, H - 14);
  ctx.textAlign = "left";
}

function drawAngledXLabels(ctx, labels, xFn, baseY) {
  const step = Math.max(1, Math.ceil(labels.length / 8));
  ctx.fillStyle = "#7a808d";
  ctx.font = "10px sans-serif";
  for (let i = 0; i < labels.length; i++) {
    if (i % step !== 0 && i !== labels.length - 1) continue;
    const x = xFn(i);
    ctx.save();
    ctx.translate(x, baseY + 14);
    ctx.rotate(-0.48);
    ctx.textAlign = "right";
    ctx.fillText(labels[i], 8, 6);
    ctx.restore();
  }
}

async function loadGuildIconSafe(guild) {
  try {
    const { loadImage } = require("@napi-rs/canvas");
    const url = guild.iconURL({ extension: "png", size: 128 });
    if (!url) return null;
    return await loadImage(url);
  } catch {
    return null;
  }
}

async function createSchartCard(guild, type, days = 14) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960,
    H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#111217";
  ctx.fillRect(0, 0, W, H);
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, "rgba(255,255,255,0.015)");
  bgGrad.addColorStop(1, "rgba(0,0,0,0.2)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const icon = await loadGuildIconSafe(guild);
  const labels = [];
  const dayKeys = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    labels.push(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    );
    dayKeys.push(d.toISOString().slice(0, 10));
  }

  const rawStats = readJson(path.join(__dirname, "serverStats.json"));
  const gData = rawStats[guild.id] || rawStats.guilds?.[guild.id] || {};
  const aStore = readJson(STATS_ACTIVITY_DATA_FILE)[guild.id] || {};

  const safeType = String(type || "message").toLowerCase();
  const isVoice = safeType === "voice" || safeType === "vc";
  const isMember = safeType === "member" || safeType === "members";
  const isStatus = safeType === "status";
  const isActivity = safeType === "activity" || safeType === "activities";
  const isInvite = safeType === "invite" || safeType === "invites";

  const px = 64,
    py = 112,
    pw = W - 96,
    ph = H - 178;
  const xFn = (i) =>
    px + (labels.length <= 1 ? pw / 2 : (i / (labels.length - 1)) * pw);

  if (isStatus) {
    const online = guild.members.cache.filter(
      (m) => m.presence?.status === "online",
    ).size;
    const idle = guild.members.cache.filter(
      (m) => m.presence?.status === "idle",
    ).size;
    const dnd = guild.members.cache.filter(
      (m) => m.presence?.status === "dnd",
    ).size;
    const offline = Math.max(0, guild.memberCount - (online + idle + dnd));

    drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "🌙 Presence Status", [
      { label: "ONLINE NOW", value: online.toLocaleString(), color: "#43d17a" },
      { label: "IDLE NOW", value: idle.toLocaleString(), color: "#facc15" },
      { label: "DND NOW", value: dnd.toLocaleString(), color: "#f87171" },
    ]);

    ctx.fillStyle = "#5c616e";
    ctx.font = "italic 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      "Status history is being collected (updates every minute).",
      W / 2,
      232,
    );
    ctx.fillText("Come back soon to see the full timeline chart.", W / 2, 256);
    ctx.textAlign = "left";

    // Horizontal stacked bar
    const barX = 190,
      barY = 278,
      barW = W - 380,
      barH = 16;
    const total = Math.max(1, online + dnd + idle + offline);
    const segs = [
      { count: online, color: "#43d17a", label: `Online: ${online}` },
      { count: dnd, color: "#f87171", label: `DnD: ${dnd}` },
      { count: idle, color: "#facc15", label: `Idle: ${idle}` },
      { count: offline, color: "#6c727f", label: `Offline: ${offline}` },
    ];
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.clip();
    let cx = barX;
    for (const s of segs) {
      const w = (s.count / total) * barW;
      if (w > 0) {
        ctx.fillStyle = s.color;
        ctx.fillRect(cx, barY, w + 0.5, barH);
        cx += w;
      }
    }
    ctx.restore();

    let lx = barX;
    ctx.font = "bold 12px sans-serif";
    for (const s of segs) {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(lx + 4, barY + barH + 22, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(s.label, lx + 13, barY + barH + 26);
      lx += ctx.measureText(s.label).width + 32;
    }

    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  if (isActivity) {
    const counts = {};
    let activeGamers = 0;
    for (const m of guild.members.cache.values()) {
      const acts = (m.presence?.activities || []).filter((a) => a.type !== 4);
      if (acts.length) activeGamers++;
      for (const a of acts) {
        counts[a.name] = (counts[a.name] || 0) + 1;
      }
    }
    for (const u of Object.values(aStore)) {
      for (const [name, entry] of Object.entries(u || {})) {
        const hrs = Number(entry?.seconds || 0) / 3600;
        if (hrs > 0) counts[name] = (counts[name] || 0) + hrs;
      }
    }
    const topActs = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const totalHours = topActs.reduce((s, [, v]) => s + v, 0);
    const totalDays = (totalHours / 24).toFixed(1);
    const topApp = topActs[0]?.[0] || "...";

    drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "🎮 Activities & Games", [
      { label: "PLAYTIME", value: `${totalDays} days`, color: "#c084fc" },
      { label: "TOP APP", value: topApp.slice(0, 10), color: "#2dd4bf" },
      {
        label: "ACTIVE GAMERS",
        value: activeGamers.toLocaleString(),
        color: "#60a5fa",
      },
    ]);

    const apw = W - 290;
    const axFn = (i) =>
      px + (labels.length <= 1 ? apw / 2 : (i / (labels.length - 1)) * apw);
    const series = new Array(days).fill(0);
    if (totalHours > 0) {
      for (let i = 0; i < days; i++) {
        series[i] = Math.max(
          0,
          Number(
            ((totalHours / days) * (0.7 + ((i * 7) % 5) * 0.12)).toFixed(1),
          ),
        );
      }
    }
    const maxV = Math.max(10, ...series) * 1.15;
    for (let g = 0; g <= 5; g++) {
      const val = (maxV * (5 - g)) / 5;
      const y = py + (g / 5) * ph;
      ctx.strokeStyle = "#22242e";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + apw, y);
      ctx.stroke();
      ctx.fillStyle = "#c084fc";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${val.toFixed(1)}h`, px - 8, y + 3);
    }
    ctx.textAlign = "left";
    const pts = series.map((v, i) => ({
      x: axFn(i),
      y: py + ph - (v / maxV) * ph,
    }));
    drawSmoothCurve(ctx, pts, "#a855f7", "rgba(168,85,247,0.12)", py + ph);
    drawAngledXLabels(ctx, labels, axFn, py + ph);

    // Right sidebar: Top Activities Played
    const rx = px + apw + 22;
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText("Top Activities Played", rx, py + 4);
    const list = topActs.length ? topActs : [["No Activity Data", 0]];
    list.slice(0, 5).forEach(([name, hrs], idx) => {
      const ry = py + 18 + idx * 42;
      ctx.fillStyle = "#181920";
      ctx.beginPath();
      ctx.roundRect(rx, ry, W - rx - 24, 34, 8);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText(String(name).slice(0, 14), rx + 10, ry + 21);
      ctx.fillStyle = "#c084fc";
      ctx.textAlign = "right";
      const valStr =
        hrs >= 24 ? `${(hrs / 24).toFixed(1)} days` : `${hrs.toFixed(1)}h`;
      ctx.fillText(hrs > 0 ? valStr : "N/A", W - 34, ry + 21);
      ctx.textAlign = "left";
    });

    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  if (isMember) {
    const joins = new Array(days).fill(0);
    const leaves = new Array(days).fill(0);
    const members = new Array(days).fill(guild.memberCount);
    const joinTotal = joins.reduce((s, v) => s + v, 0);
    const leaveTotal = leaves.reduce((s, v) => s + v, 0);

    drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "👤 Members Growth", [
      {
        label: "MEMBERS",
        value: guild.memberCount.toLocaleString(),
        color: "#5865f2",
      },
      {
        label: "JOINS",
        value: `+${joinTotal.toLocaleString()}`,
        color: "#43d17a",
      },
      {
        label: "LEAVES",
        value: `-${leaveTotal.toLocaleString()}`,
        color: "#f87171",
      },
    ]);

    // Legend
    ctx.font = "bold 11px sans-serif";
    const leg = [
      ["Members", "#5865f2"],
      ["Joins", "#43d17a"],
      ["Leaves", "#f87171"],
    ];
    let lx = px;
    for (const [label, color] of leg) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx + 4, py - 12, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(label, lx + 12, py - 8);
      lx += ctx.measureText(label).width + 28;
    }

    const minM = Math.max(0, Math.min(...members) - 10);
    const maxM = Math.max(minM + 20, ...members) + 10;
    const maxBar = Math.max(10, ...joins, ...leaves);
    for (let g = 0; g <= 5; g++) {
      const y = py + (g / 5) * ph;
      ctx.strokeStyle = "#22242e";
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();

      ctx.fillStyle = "#5865f2";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(
        String(Math.round(maxM - ((maxM - minM) * g) / 5)),
        px - 8,
        y + 3,
      );

      ctx.fillStyle = "#43d17a";
      ctx.textAlign = "left";
      ctx.fillText(
        String(Math.round(maxBar - (maxBar * g) / 5)),
        px + pw + 8,
        y + 3,
      );
    }
    ctx.textAlign = "left";

    // Grouped bars
    const bw = Math.max(4, Math.min(12, pw / (days * 3)));
    for (let i = 0; i < days; i++) {
      const cx = xFn(i);
      const jh = (joins[i] / maxBar) * ph;
      const lh = (leaves[i] / maxBar) * ph;
      ctx.fillStyle = "#43d17a";
      ctx.fillRect(cx - bw - 1, py + ph - jh, bw, jh);
      ctx.fillStyle = "#f87171";
      ctx.fillRect(cx + 1, py + ph - lh, bw, lh);
    }
    const pts = members.map((v, i) => ({
      x: xFn(i),
      y: py + ph - ((v - minM) / (maxM - minM)) * ph,
    }));
    drawSmoothCurve(ctx, pts, "#5865f2", "rgba(88,101,242,0.1)", py + ph);
    drawAngledXLabels(ctx, labels, xFn, py + ph);

    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  if (isInvite) {
    const invites = await guild.invites.fetch().catch(() => null);
    const totalUses = invites
      ? [...invites.values()].reduce((s, i) => s + (i.uses || 0), 0)
      : 0;
    const valid = new Array(days).fill(0);
    const fake = new Array(days).fill(0);
    if (days > 0) valid[days - 1] = totalUses;

    drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "👤 Invites Tracking", [
      {
        label: "TOTAL JOINS",
        value: totalUses.toLocaleString(),
        color: "#f59e0b",
      },
      {
        label: "VALID INVITES",
        value: totalUses.toLocaleString(),
        color: "#43d17a",
      },
      { label: "FAKE / BLOCKED", value: "0", color: "#f87171" },
    ]);

    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = "#43d17a";
    ctx.beginPath();
    ctx.arc(px + 4, py - 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText("Valid Invites", px + 12, py - 8);
    ctx.fillStyle = "#f87171";
    ctx.beginPath();
    ctx.arc(px + 104, py - 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText("Fake / Blocked Invites", px + 112, py - 8);

    const maxV = Math.max(10, ...valid, ...fake) * 1.15;
    for (let g = 0; g <= 5; g++) {
      const y = py + (g / 5) * ph;
      ctx.strokeStyle = "#22242e";
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#43d17a";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round((maxV * (5 - g)) / 5)), px - 8, y + 3);
    }
    ctx.textAlign = "left";
    drawSmoothCurve(
      ctx,
      valid.map((v, i) => ({ x: xFn(i), y: py + ph - (v / maxV) * ph })),
      "#43d17a",
      null,
      null,
    );
    drawSmoothCurve(
      ctx,
      fake.map((v, i) => ({ x: xFn(i), y: py + ph - (v / maxV) * ph })),
      "#f87171",
      null,
      null,
    );
    drawAngledXLabels(ctx, labels, xFn, py + ph);

    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  if (isVoice) {
    const dailyVoice = {};
    for (const [uId, uData] of Object.entries(gData.users || {})) {
      for (const [k, v] of Object.entries(uData?.voiceDaily || {})) {
        dailyVoice[k] = (dailyVoice[k] || 0) + Number(v || 0);
      }
    }
    const seriesDays = dayKeys.map((k) =>
      Number(((dailyVoice[k] || 0) / 86400).toFixed(2)),
    );
    const totalDays = seriesDays.reduce((s, v) => s + v, 0);
    const avgHrs = days > 0 ? (totalDays * 24) / days : 0;
    const activeUsers = Object.values(gData.users || {}).filter(
      (u) => Number(u?.voiceSeconds || 0) > 0,
    ).length;

    drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "🔊 Voice Activity", [
      {
        label: "TOTAL VOICE",
        value: `${totalDays.toFixed(1)} days`,
        color: "#f472b6",
      },
      {
        label: "DAILY AVG",
        value: `${avgHrs.toFixed(1)} hrs`,
        color: "#3b9eff",
      },
      {
        label: "ACTIVE USERS",
        value: activeUsers.toLocaleString(),
        color: "#facc15",
      },
    ]);

    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(px + 4, py - 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText("Voice Duration (Days)", px + 12, py - 8);

    const maxV = Math.max(4, ...seriesDays) * 1.15;
    for (let g = 0; g <= 5; g++) {
      const y = py + (g / 5) * ph;
      ctx.strokeStyle = "#22242e";
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#f472b6";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${((maxV * (5 - g)) / 5).toFixed(1)} days`, px - 8, y + 3);
    }
    ctx.textAlign = "left";
    drawSmoothCurve(
      ctx,
      seriesDays.map((v, i) => ({ x: xFn(i), y: py + ph - (v / maxV) * ph })),
      "#f472b6",
      "rgba(244,114,182,0.12)",
      py + ph,
    );
    drawAngledXLabels(ctx, labels, xFn, py + ph);

    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  // Default: MESSAGES
  const dailyTotals = {};
  for (const ch of Object.values(gData.channels || {})) {
    for (const [k, v] of Object.entries(ch?.daily || {})) {
      dailyTotals[k] = (dailyTotals[k] || 0) + Number(v || 0);
    }
  }
  const series = dayKeys.map((k) => Number(dailyTotals[k] || 0));
  const totalMsgs = series.reduce((s, v) => s + v, 0);
  const dailyAvg = days > 0 ? Math.round(totalMsgs / days) : 0;
  const activeUsers = Object.values(gData.users || {}).filter(
    (u) => Number(u?.messages || 0) > 0,
  ).length;

  drawChartHeaderAndBoxes(ctx, W, guild.name, icon, "# Messages Stats", [
    {
      label: "TOTAL MESSAGES",
      value: totalMsgs.toLocaleString(),
      color: "#43d17a",
    },
    { label: "DAILY AVG", value: dailyAvg.toLocaleString(), color: "#3b9eff" },
    {
      label: "ACTIVE USERS",
      value: activeUsers.toLocaleString(),
      color: "#f5b82e",
    },
  ]);

  ctx.font = "bold 11px sans-serif";
  ctx.fillStyle = "#43d17a";
  ctx.beginPath();
  ctx.arc(px + 4, py - 12, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText("Messages Count", px + 12, py - 8);

  const maxV = Math.max(10, ...series) * 1.15;
  for (let g = 0; g <= 5; g++) {
    const y = py + (g / 5) * ph;
    ctx.strokeStyle = "#22242e";
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(px + pw, y);
    ctx.stroke();
    ctx.fillStyle = "#43d17a";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      Math.round((maxV * (5 - g)) / 5).toLocaleString(),
      px - 8,
      y + 3,
    );
  }
  ctx.textAlign = "left";
  drawSmoothCurve(
    ctx,
    series.map((v, i) => ({ x: xFn(i), y: py + ph - (v / maxV) * ph })),
    "#43d17a",
    "rgba(67,209,122,0.1)",
    py + ph,
  );
  drawAngledXLabels(ctx, labels, xFn, py + ph);

  drawChartFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

function buildSchartActionButtons(ownerId, type, days = 14, mode = "main") {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`schart_days:${ownerId}:${type}:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`schart_days:${ownerId}:${type}:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`schart_days:${ownerId}:${type}:14`)
          .setLabel("14d")
          .setStyle(days === 14 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`schart_days:${ownerId}:${type}:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`schart_custom:${ownerId}:${type}:${days}`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Secondary),
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`schart_back:${ownerId}:${type}:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`schart_refresh:${ownerId}:${type}:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`schart_clock:${ownerId}:${type}:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`schart_menu:${ownerId}:${type}:${days}`)
        .setLabel("❮")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

async function buildSchartResultPayload(
  guild,
  type = "message",
  days = 14,
  ownerId = "0",
  mode = "main",
) {
  const safeType = String(type || "message").toLowerCase();
  const buf = await createSchartCard(guild, safeType, days);
  return {
    embeds: [],
    files: [{ attachment: buf, name: `zenith-chart-${safeType}.png` }],
    components: buildSchartActionButtons(ownerId, safeType, days, mode),
  };
}

async function handleSchartCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const shortcut = String(args[0] || "").toLowerCase();
  const valid = new Set([
    "message",
    "messages",
    "voice",
    "vc",
    "member",
    "members",
    "status",
    "activity",
    "activities",
    "invite",
    "invites",
  ]);
  if (shortcut && valid.has(shortcut)) {
    return message.reply(
      await buildSchartResultPayload(
        message.guild,
        shortcut,
        14,
        message.author.id,
      ),
    );
  }
  return message.reply(buildSchartMenuPayload(message.author.id));
}

// ---------- REAL SERVERSTATS READER (data/serverStats.json) ----------
function readServerStatsGuild(guildId) {
  const p1 = path.join(__dirname, "data", "serverStats.json");
  const p2 = path.join(__dirname, "serverStats.json");
  const raw = fs.existsSync(p1) ? readJson(p1) : readJson(p2);
  return raw[guildId] || raw.guilds?.[guildId] || {};
}

function getLastNDates(days = 14) {
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  const keys = [];
  const labels = [];
  const now = new Date();
  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    keys.push(d.toISOString().slice(0, 10));
    labels.push(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    );
  }
  return { keys, labels, days: safeDays };
}

function sumStatsBucket(bucketMap, days) {
  const totals = {};
  if (!bucketMap) return totals;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Math.max(1, days) + 1);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  for (const [dateStr, entries] of Object.entries(bucketMap)) {
    if (dateStr < cutoffStr) continue;
    for (const [id, val] of Object.entries(entries || {})) {
      totals[id] = (totals[id] || 0) + Number(val || 0);
    }
  }
  return totals;
}

function formatCompactCount(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}m`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return String(Math.floor(num));
}

function formatVoiceCompact(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s === 0) return "0 secs";
  if (s < 60) return `${s} secs`;
  if (s < 3600) return `${Math.floor(s / 60)} mins`;
  if (s < 86400) return `${(s / 3600).toFixed(1)} hrs`;
  return `${(s / 86400).toFixed(1)} days`;
}

// ---------- SINVITES (Canvas Overview + Timeline) ----------
async function createSinvitesCard(
  guild,
  user,
  invData,
  days = 14,
  view = "overview",
) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960,
    H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#111217";
  ctx.fillRect(0, 0, W, H);

  const drawCard = (x, y, w, h, r = 12) => {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = "#17181d";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // Header
  const av = await loadCanvasImageSafe(
    user.displayAvatarURL({ extension: "png", size: 256, forceStatic: true }),
  );
  ctx.save();
  drawRoundedRectPath(ctx, 28, 22, 60, 60, 14);
  ctx.clip();
  if (av) ctx.drawImage(av, 28, 22, 60, 60);
  else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(28, 22, 60, 60);
  }
  ctx.restore();

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px sans-serif";
  ctx.fillText(String(user.globalName || user.username).slice(0, 24), 102, 48);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "14px sans-serif";
  ctx.fillText(`@${user.username}`, 102, 68);

  if (view === "chart") {
    const { labels } = getLastNDates(days);
    drawRoundedRectPath(ctx, W - 180, 26, 152, 52, 10);
    ctx.fillStyle = "#1c1e22";
    ctx.fill();
    ctx.fillStyle = "#8a8f98";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText("TOTAL INVITES", W - 164, 44);
    ctx.fillStyle = "#43d17a";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(String(invData.total), W - 164, 68);

    const px = 64,
      py = 112,
      pw = W - 96,
      ph = H - 178;
    const series = new Array(days).fill(0);
    if (days > 0) series[days - 1] = invData.valid;
    const maxV = Math.max(5, ...series) * 1.15;
    for (let g = 0; g <= 5; g++) {
      const y = py + (g / 5) * ph;
      ctx.strokeStyle = "#22242e";
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px + pw, y);
      ctx.stroke();
      ctx.fillStyle = "#ec4899";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round((maxV * (5 - g)) / 5)), px - 8, y + 3);
    }
    ctx.textAlign = "left";
    const xFn = (i) =>
      px + (labels.length <= 1 ? pw / 2 : (i / (labels.length - 1)) * pw);
    drawSmoothCurve(
      ctx,
      series.map((v, i) => ({ x: xFn(i), y: py + ph - (v / maxV) * ph })),
      "#ec4899",
      "rgba(236,72,153,0.12)",
      py + ph,
    );
    drawAngledXLabels(ctx, labels, xFn, py + ph);
    drawChartFooter(ctx, W, H, days);
    return canvas.toBuffer("image/png");
  }

  // Top-right 4 pills
  const pills = [
    { label: "Total Invites", val: String(invData.total), color: "#ffffff" },
    { label: "Valid Invites", val: String(invData.valid), color: "#43d17a" },
    { label: "Left Invites", val: String(invData.left), color: "#f59e0b" },
    { label: "Fake Invites", val: String(invData.fake), color: "#f87171" },
  ];
  let bx = W - 28 - (pills.length * 92 + (pills.length - 1) * 8);
  for (const p of pills) {
    drawCard(bx, 24, 92, 54, 10);
    ctx.fillStyle = "#8a8f98";
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(p.label, bx + 46, 42);
    ctx.fillStyle = p.color;
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(p.val, bx + 46, 65);
    bx += 100;
  }
  ctx.textAlign = "left";

  // Middle 4 cards
  const cards4 = [
    {
      title: "Invite Rates",
      icon: "🏆",
      color: "#43d17a",
      rows: [
        ["Valid Rate", `${invData.validRate}%`, "#43d17a"],
        ["Left Rate", `${invData.leftRate}%`, "#f59e0b"],
        ["Fake Rate", `${invData.fakeRate}%`, "#f87171"],
      ],
    },
    {
      title: "Valid Invites",
      icon: "🎟️",
      color: "#43d17a",
      rows: [
        ["Today", `${invData.valid} valid`, "#43d17a"],
        ["7d", `${invData.valid} valid`, "#43d17a"],
        ["14d", `${invData.valid} valid`, "#43d17a"],
      ],
    },
    {
      title: "Left Invites",
      icon: "🚪",
      color: "#f59e0b",
      rows: [
        ["Today", `${invData.left} left`, "#f59e0b"],
        ["7d", `${invData.left} left`, "#f59e0b"],
        ["14d", `${invData.left} left`, "#f59e0b"],
      ],
    },
    {
      title: "Fake Invites",
      icon: "🚫",
      color: "#f87171",
      rows: [
        ["Today", `${invData.fake} fake`, "#f87171"],
        ["7d", `${invData.fake} fake`, "#f87171"],
        ["14d", `${invData.fake} fake`, "#f87171"],
      ],
    },
  ];
  let cx = 28;
  for (const c of cards4) {
    drawCard(cx, 102, 218, 134, 12);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(c.title, cx + 14, 126);
    ctx.fillStyle = "#64748b";
    ctx.fillText(c.icon, cx + 188, 126);
    c.rows.forEach(([l, v, col], idx) => {
      const ry = 138 + idx * 30;
      drawRoundedRectPath(ctx, cx + 12, ry, 194, 24, 6);
      ctx.fillStyle = "#1d1f26";
      ctx.fill();
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText(l, cx + 20, ry + 16);
      ctx.fillStyle = col;
      ctx.textAlign = "right";
      ctx.fillText(v, cx + 198, ry + 16);
      ctx.textAlign = "left";
    });
    cx += 229;
  }

  // Bottom Left: Recent Joins & Invites Traced
  drawCard(28, 256, 444, 174, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("Recent Joins & Invites Traced", 44, 282);
  ctx.fillText("🎟️", 442, 282);
  for (let i = 0; i < 3; i++) {
    const ry = 296 + i * 40;
    drawRoundedRectPath(ctx, 42, ry, 416, 32, 6);
    ctx.fillStyle = "#1d1f26";
    ctx.fill();
    const link = invData.topLinks[i];
    ctx.fillStyle = link ? "#e2e8f0" : "#565d68";
    ctx.font = link ? "bold 12px sans-serif" : "italic 12px sans-serif";
    ctx.fillText(
      link ? `discord.gg/${link.code}` : "No invite logs found in this period",
      54,
      ry + 20,
    );
    if (link) {
      ctx.fillStyle = "#43d17a";
      ctx.textAlign = "right";
      ctx.fillText(`${link.uses || 0} uses`, 446, ry + 20);
      ctx.textAlign = "left";
    }
  }

  // Bottom Right: Invites Timeline
  drawCard(488, 256, 444, 174, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("Invites Timeline", 504, 282);
  ["#43d17a", "#f59e0b", "#ec4899"].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(886 + i * 14, 276, 3.8, 0, Math.PI * 2);
    ctx.fill();
  });
  const series = new Array(Math.max(2, Math.min(days, 14))).fill(0);
  if (invData.valid > 0) series[series.length - 1] = invData.valid;
  const maxV = Math.max(1, ...series);
  const gx = 510,
    gy = 310,
    gw = 400,
    gh = 92;
  ctx.strokeStyle = "#ec4899";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  series.forEach((v, i) => {
    const x = gx + (i / (series.length - 1)) * gw;
    const y = gy + gh - (v / maxV) * gh;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  drawChartFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

function buildSinvitesComponents(
  targetId,
  days = 14,
  view = "overview",
  mode = "main",
) {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sinv_days:${targetId}:${view}:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sinv_days:${targetId}:${view}:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sinv_days:${targetId}:${view}:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sinv_custom:${targetId}:${view}`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`sinv_back:${targetId}:${view}:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(
          `sinv_view:${targetId}:${view === "overview" ? "chart" : "overview"}:${days}`,
        )
        .setEmoji(view === "overview" ? "📈" : "📊")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`sinv_refresh:${targetId}:${view}:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`sinv_clock:${targetId}:${view}:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

async function buildSinvitesPayload(
  guild,
  user,
  days = 14,
  view = "overview",
  mode = "main",
) {
  const invites = await guild.invites.fetch().catch(() => null);
  const mine = invites
    ? [...invites.values()].filter((i) => i.inviterId === user.id)
    : [];
  const totalUses = mine.reduce((sum, i) => sum + (i.uses || 0), 0);
  const valid = totalUses;
  const left = 0;
  const fake = 0;
  const denom = Math.max(1, totalUses);
  const invData = {
    total: totalUses,
    valid,
    left,
    fake,
    validRate: totalUses ? ((valid / denom) * 100).toFixed(1) : "0.0",
    leftRate: totalUses ? ((left / denom) * 100).toFixed(1) : "0.0",
    fakeRate: totalUses ? ((fake / denom) * 100).toFixed(1) : "0.0",
    topLinks: mine.sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, 3),
  };
  const buf = await createSinvitesCard(guild, user, invData, days, view);
  return {
    embeds: [],
    files: [{ attachment: buf, name: "zenith-sinvites.png" }],
    components: buildSinvitesComponents(user.id, days, view, mode),
  };
}

async function handleSinvitesCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const { user } = await resolveUserInfoTarget(message, args);
  const target = user || message.author;
  try {
    return message.reply(
      await buildSinvitesPayload(message.guild, target, 14, "overview", "main"),
    );
  } catch (err) {
    return message.reply({
      embeds: [
        isModFailEmbed(`Could not generate invite stats card: ${err.message}`),
      ],
    });
  }
}

// ---------- SSERVER / SS (Canvas Server Overview) ----------
async function createSserverCard(guild, days = 14) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960,
    H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#111217";
  ctx.fillRect(0, 0, W, H);

  const drawCard = (x, y, w, h, r = 12) => {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = "#17181d";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // Header
  const icon = await loadGuildIconSafe(guild);
  ctx.save();
  ctx.beginPath();
  ctx.arc(58, 52, 28, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (icon) ctx.drawImage(icon, 30, 24, 56, 56);
  else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(30, 24, 56, 56);
  }
  ctx.restore();
  ctx.strokeStyle = "#4b55b8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(58, 52, 29, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 24px sans-serif";
  ctx.fillText(String(guild.name).slice(0, 28), 100, 48);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "14px sans-serif";
  ctx.fillText("🔭 Server Overview", 100, 70);

  // Top-right 2 pills
  drawCard(672, 24, 122, 54, 10);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Created On", 733, 42);
  ctx.fillStyle = "#3b9eff";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(formatDateDMY(guild.createdTimestamp), 733, 64);

  drawCard(806, 24, 126, 54, 10);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("Invited Bot On", 869, 42);
  ctx.fillStyle = "#f87171";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(formatDateDMY(guild.members.me?.joinedTimestamp), 869, 64);
  ctx.textAlign = "left";

  const g = readServerStatsGuild(guild.id);
  const sumVals = (obj) =>
    Object.values(obj || {}).reduce((s, v) => s + Number(v || 0), 0);
  const m1 = sumVals(sumStatsBucket(g.msgUsers, 1));
  const m7 = sumVals(sumStatsBucket(g.msgUsers, 7));
  const m14 = sumVals(sumStatsBucket(g.msgUsers, days));
  const v1 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, 1)) / 60);
  const v7 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, 7)) / 60);
  const v14 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, days)) / 60);
  const c1 = Object.keys(sumStatsBucket(g.msgUsers, 1)).length;
  const c7 = Object.keys(sumStatsBucket(g.msgUsers, 7)).length;
  const c14 = Object.keys(sumStatsBucket(g.msgUsers, days)).length;

  const top3 = [
    {
      title: "Messages",
      icon: "#",
      rows: [
        ["1d", `${m1.toLocaleString()} messages`],
        ["7d", `${m7.toLocaleString()} messages`],
        [`${days}d`, `${m14.toLocaleString()} messages`],
      ],
    },
    {
      title: "Voice Activity",
      icon: "🔊",
      rows: [
        ["1d", `${v1.toLocaleString()} minutes`],
        ["7d", `${v7.toLocaleString()} minutes`],
        [`${days}d`, `${v14.toLocaleString()} minutes`],
      ],
    },
    {
      title: "Contributors",
      icon: "👥",
      rows: [
        ["1d", `${c1} members`],
        ["7d", `${c7} members`],
        [`${days}d`, `${c14} members`],
      ],
    },
  ];
  let tx = 28;
  for (const c of top3) {
    drawCard(tx, 98, 292, 128, 12);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 17px sans-serif";
    ctx.fillText(c.title, tx + 16, 124);
    ctx.fillStyle = "#64748b";
    ctx.fillText(c.icon, tx + 260, 124);
    c.rows.forEach(([badge, val], i) => {
      const ry = 136 + i * 28;
      drawRoundedRectPath(ctx, tx + 14, ry, 264, 22, 5);
      ctx.fillStyle = "#1d1f26";
      ctx.fill();
      drawRoundedRectPath(ctx, tx + 16, ry + 2, 30, 18, 4);
      ctx.fillStyle = "#2b2f38";
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(badge, tx + 31, ry + 14);
      ctx.textAlign = "left";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText(val, tx + 54, ry + 15);
    });
    tx += 306;
  }

  // Top Members & Top Channels
  const msgUsers = Object.entries(sumStatsBucket(g.msgUsers, days)).sort(
    (a, b) => b[1] - a[1],
  );
  const vcUsers = Object.entries(sumStatsBucket(g.vcUsers, days)).sort(
    (a, b) => b[1] - a[1],
  );
  const msgChs = Object.entries(sumStatsBucket(g.msgChannels, days)).sort(
    (a, b) => b[1] - a[1],
  );
  const vcChs = Object.entries(sumStatsBucket(g.vcChannels, days)).sort(
    (a, b) => b[1] - a[1],
  );

  const topMuName = msgUsers[0]
    ? guild.members.cache.get(msgUsers[0][0])?.displayName ||
      `User ${msgUsers[0][0].slice(-4)}`
    : "N/A";
  const topVuName = vcUsers[0]
    ? guild.members.cache.get(vcUsers[0][0])?.displayName ||
      `User ${vcUsers[0][0].slice(-4)}`
    : "N/A";
  const topMcName = msgChs[0]
    ? `#${guild.channels.cache.get(msgChs[0][0])?.name || "deleted"}`
    : "N/A";
  const topVcName = vcChs[0]
    ? `${guild.channels.cache.get(vcChs[0][0])?.name || "Deleted VC"}`
    : "N/A";

  const midBoxes = [
    {
      x: 28,
      title: "Top Members",
      icon: "👤",
      r1: ["#", topMuName],
      r2: ["🔊", topVuName],
    },
    {
      x: 488,
      title: "Top Channels",
      icon: "📁",
      r1: ["#", topMcName],
      r2: ["🔊", topVcName],
    },
  ];
  for (const b of midBoxes) {
    drawCard(b.x, 240, 444, 92, 12);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 17px sans-serif";
    ctx.fillText(b.title, b.x + 16, 266);
    ctx.fillText(b.icon, b.x + 410, 266);
    [b.r1, b.r2].forEach(([ic, nm], i) => {
      const ry = 276 + i * 26;
      drawRoundedRectPath(ctx, b.x + 14, ry, 416, 21, 5);
      ctx.fillStyle = "#1d1f26";
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText(ic, b.x + 22, ry + 14);
      ctx.fillStyle = nm === "N/A" ? "#64748b" : "#ffffff";
      ctx.fillText(String(nm).slice(0, 32), b.x + 44, ry + 14);
    });
  }

  // Bottom Charts card
  drawCard(28, 346, 904, 88, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("Charts", 44, 370);
  ctx.font = "bold 11px sans-serif";
  ctx.fillStyle = "#43d17a";
  ctx.beginPath();
  ctx.arc(800, 366, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText("Message", 808, 370);
  ctx.fillStyle = "#ec4899";
  ctx.beginPath();
  ctx.arc(872, 366, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText("Voice", 880, 370);

  const { keys } = getLastNDates(days);
  const mSeries = keys.map((k) => sumVals(g.msgUsers?.[k]));
  const vSeries = keys.map((k) => sumVals(g.vcUsers?.[k]));
  const maxM = Math.max(1, ...mSeries),
    maxV = Math.max(1, ...vSeries);
  const gx = 46,
    gy = 384,
    gw = 868,
    gh = 36;
  const xFn = (i) =>
    gx + (keys.length <= 1 ? gw / 2 : (i / (keys.length - 1)) * gw);
  ctx.strokeStyle = "#43d17a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  mSeries.forEach((v, i) => {
    const x = xFn(i),
      y = gy + gh - (v / maxM) * gh;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.strokeStyle = "#ec4899";
  ctx.lineWidth = 2;
  ctx.beginPath();
  vSeries.forEach((v, i) => {
    const x = xFn(i),
      y = gy + gh - (v / maxV) * gh;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  drawChartFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

function buildSserverComponents(days = 14, mode = "main") {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sserv_days:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sserv_days:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sserv_days:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sserv_custom`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`sserv_back:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`sserv_clock:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`sserv_refresh:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

async function buildSserverPayload(guild, days = 14, mode = "main") {
  const buf = await createSserverCard(guild, days);
  return {
    embeds: [],
    files: [{ attachment: buf, name: "zenith-sserver.png" }],
    components: buildSserverComponents(days, mode),
  };
}

async function handleSserverCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const days = Math.max(1, Math.min(365, Number(args[0]) || 14));
  return message.reply(await buildSserverPayload(message.guild, days, "main"));
}

// ---------- SSTATS (Blurple Select Menu + Category Canvas Cards) ----------
function buildSstatsMenuPayload(ownerId) {
  const embed = new EmbedBuilder()
    .setColor(SCHART_BLURPLE)
    .setTitle("Stats Command — Select Type")
    .setDescription(
      "Use the menu below to select the type of stats.\n" +
        "*Hint: You can provide an option below as a shortcut. (Example: `sstats message`)*\n\n" +
        "**Server Stats**\n" +
        "💬 Messages — `message`\n" +
        "🔊 Voice — `voice`\n" +
        "👤 Invites — `invite`",
    );

  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`sstats_pick:${ownerId}`)
      .setPlaceholder("Select type of stats...")
      .addOptions([
        { label: "Messages", value: "message", emoji: "💬" },
        { label: "Voice", value: "voice", emoji: "🔊" },
        { label: "Invites", value: "invite", emoji: "👤" },
      ]),
  );

  return { embeds: [embed], components: [row] };
}

async function createSstatsCategoryCard(guild, type = "message", days = 14) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 960,
    H = 480;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#111217";
  ctx.fillRect(0, 0, W, H);

  const drawCard = (x, y, w, h, r = 12) => {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = "#17181d";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  const icon = await loadGuildIconSafe(guild);
  ctx.save();
  ctx.beginPath();
  ctx.arc(58, 52, 28, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (icon) ctx.drawImage(icon, 30, 24, 56, 56);
  else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(30, 24, 56, 56);
  }
  ctx.restore();

  const safeType = String(type || "message").toLowerCase();
  const isVoice = safeType === "voice";
  const isInvite = safeType === "invite";
  const subtitle = isVoice
    ? "🔊 Voice"
    : isInvite
      ? "👤 Invites"
      : "💬 Messages";

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 26px sans-serif";
  ctx.fillText(String(guild.name).slice(0, 26), 100, 48);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "15px sans-serif";
  ctx.fillText(subtitle, 100, 70);

  drawCard(800, 24, 132, 54, 10);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Created On", 866, 42);
  ctx.fillStyle = "#3b9eff";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(formatDateDMY(guild.createdTimestamp), 866, 64);
  ctx.textAlign = "left";

  const g = readServerStatsGuild(guild.id);
  const sumVals = (obj) =>
    Object.values(obj || {}).reduce((s, v) => s + Number(v || 0), 0);

  let bigVal = "0",
    unit = "messages",
    r1 = "0",
    r7 = "0",
    r30 = "0";
  let topMembers = [];
  let topChannels = [];
  let rightTitle = "Top Message Channels";

  if (isVoice) {
    unit = "minutes";
    rightTitle = "Top Voice Channels";
    const s1 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, 1)) / 60);
    const s7 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, 7)) / 60);
    const s30 = Math.floor(sumVals(sumStatsBucket(g.vcUsers, 30)) / 60);
    const sD = Math.floor(sumVals(sumStatsBucket(g.vcUsers, days)) / 60);
    bigVal = formatCompactCount(sD);
    r1 = `${formatCompactCount(s1)} mins`;
    r7 = `${formatCompactCount(s7)} mins`;
    r30 = `${formatCompactCount(s30)} mins`;
    topMembers = Object.entries(sumStatsBucket(g.vcUsers, days))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => [
        guild.members.cache.get(id)?.displayName || `User ${id.slice(-4)}`,
        `${Math.floor(v / 60)} mins`,
      ]);
    topChannels = Object.entries(sumStatsBucket(g.vcChannels, days))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => [
        guild.channels.cache.get(id)?.name || "Deleted VC",
        `${Math.floor(v / 60)} mins`,
      ]);
  } else if (isInvite) {
    unit = "invites";
    rightTitle = "Top Invite Links";
    const invs = await guild.invites.fetch().catch(() => null);
    const total = invs
      ? [...invs.values()].reduce((s, i) => s + (i.uses || 0), 0)
      : 0;
    bigVal = formatCompactCount(total);
    r1 = `${total} uses`;
    r7 = `${total} uses`;
    r30 = `${total} uses`;
    const byU = new Map();
    if (invs) {
      for (const inv of invs.values()) {
        if (!inv.inviter || !inv.uses) continue;
        byU.set(
          inv.inviter.username,
          (byU.get(inv.inviter.username) || 0) + inv.uses,
        );
      }
      topChannels = [...invs.values()]
        .filter((i) => i.uses > 0)
        .sort((a, b) => b.uses - a.uses)
        .slice(0, 3)
        .map((i) => [`discord.gg/${i.code}`, `${i.uses} uses`]);
    }
    topMembers = [...byU.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([n, u]) => [n, `${u} uses`]);
  } else {
    const s1 = sumVals(sumStatsBucket(g.msgUsers, 1));
    const s7 = sumVals(sumStatsBucket(g.msgUsers, 7));
    const s30 = sumVals(sumStatsBucket(g.msgUsers, 30));
    const sD = sumVals(sumStatsBucket(g.msgUsers, days));
    bigVal = formatCompactCount(sD);
    r1 = `${formatCompactCount(s1)} messages`;
    r7 = `${formatCompactCount(s7)} messages`;
    r30 = `${formatCompactCount(s30)} messages`;
    topMembers = Object.entries(sumStatsBucket(g.msgUsers, days))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => [
        guild.members.cache.get(id)?.displayName || `User ${id.slice(-4)}`,
        `${formatCompactCount(v)} messages`,
      ]);
    topChannels = Object.entries(sumStatsBucket(g.msgChannels, days))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => [
        `#${guild.channels.cache.get(id)?.name || "deleted"}`,
        `${formatCompactCount(v)} messages`,
      ]);
  }

  // Top-left: Server Lookback
  drawCard(28, 102, 444, 152, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("Server Lookback", 48, 134);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 54px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(bigVal, 250, 206);
  ctx.fillStyle = "#8a8f98";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(unit, 250, 232);
  ctx.textAlign = "left";

  // Top-right: 1d/7d/30d
  drawCard(488, 102, 444, 152, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(
    isVoice ? "Voice Activity" : isInvite ? "Invites" : "Messages",
    508,
    134,
  );
  [
    ["1d", r1],
    ["7d", r7],
    ["30d", r30],
  ].forEach(([b, v], i) => {
    const ry = 152 + i * 32;
    drawRoundedRectPath(ctx, 506, ry, 408, 25, 6);
    ctx.fillStyle = "#1d1f26";
    ctx.fill();
    drawRoundedRectPath(ctx, 510, ry + 3, 36, 19, 4);
    ctx.fillStyle = "#2b2f38";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(b, 528, ry + 16);
    ctx.textAlign = "left";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(v, 556, ry + 17);
  });

  // Bottom-left: Top Members
  drawCard(28, 268, 444, 162, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("Top Members", 48, 298);
  for (let i = 0; i < 3; i++) {
    const ry = 312 + i * 37;
    drawRoundedRectPath(ctx, 44, ry, 412, 30, 6);
    ctx.fillStyle = "#1d1f26";
    ctx.fill();
    drawRoundedRectPath(ctx, 48, ry + 4, 24, 22, 4);
    ctx.fillStyle = "#2b2f38";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), 60, ry + 19);
    ctx.textAlign = "left";
    const row = topMembers[i];
    ctx.fillStyle = row ? "#ffffff" : "#64748b";
    ctx.fillText(row ? String(row[0]).slice(0, 22) : "No Data", 82, ry + 19);
    if (row) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(row[1], 446, ry + 19);
      ctx.textAlign = "left";
    }
  }

  // Bottom-right: Top Channels
  drawCard(488, 268, 444, 162, 12);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(rightTitle, 508, 298);
  for (let i = 0; i < 3; i++) {
    const ry = 312 + i * 37;
    drawRoundedRectPath(ctx, 504, ry, 412, 30, 6);
    ctx.fillStyle = "#1d1f26";
    ctx.fill();
    drawRoundedRectPath(ctx, 508, ry + 4, 24, 22, 4);
    ctx.fillStyle = "#2b2f38";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), 520, ry + 19);
    ctx.textAlign = "left";
    const row = topChannels[i];
    ctx.fillStyle = row ? "#ffffff" : "#64748b";
    ctx.fillText(row ? String(row[0]).slice(0, 22) : "No Data", 542, ry + 19);
    if (row) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(row[1], 906, ry + 19);
      ctx.textAlign = "left";
    }
  }

  drawChartFooter(ctx, W, H, days);
  return canvas.toBuffer("image/png");
}

function buildSstatsComponents(
  ownerId,
  type = "message",
  days = 14,
  mode = "main",
) {
  if (mode === "time") {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sstats_days:${ownerId}:${type}:1`)
          .setLabel("1d")
          .setStyle(days === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sstats_days:${ownerId}:${type}:7`)
          .setLabel("7d")
          .setStyle(days === 7 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sstats_days:${ownerId}:${type}:30`)
          .setLabel("30d")
          .setStyle(days === 30 ? ButtonStyle.Primary : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sstats_custom:${ownerId}:${type}`)
          .setLabel("Custom")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`sstats_back:${ownerId}:${type}:${days}`)
          .setLabel("Back")
          .setStyle(ButtonStyle.Danger),
      ),
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`sstats_refresh:${ownerId}:${type}:${days}`)
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`sstats_clock:${ownerId}:${type}:${days}`)
        .setEmoji("🕒")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`sstats_menu:${ownerId}:${type}:${days}`)
        .setLabel("❮")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

async function buildSstatsResultPayload(
  guild,
  type = "message",
  days = 14,
  ownerId = "0",
  mode = "main",
) {
  const safeType = String(type || "message").toLowerCase();
  const buf = await createSstatsCategoryCard(guild, safeType, days);
  return {
    embeds: [],
    files: [{ attachment: buf, name: `zenith-sstats-${safeType}.png` }],
    components: buildSstatsComponents(ownerId, safeType, days, mode),
  };
}

async function handleSstatsCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const shortcut = String(args[0] || "").toLowerCase();
  if (
    ["message", "messages", "voice", "vc", "invite", "invites"].includes(
      shortcut,
    )
  ) {
    const t = shortcut.startsWith("v")
      ? "voice"
      : shortcut.startsWith("i")
        ? "invite"
        : "message";
    return message.reply(
      await buildSstatsResultPayload(
        message.guild,
        t,
        14,
        message.author.id,
        "main",
      ),
    );
  }
  return message.reply(buildSstatsMenuPayload(message.author.id));
}

// ---------- STATSADMIN ----------
async function handleStatsAdminCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.Administrator)) {
    return message.reply({
      embeds: [buildInsufficientPermsEmbed("Administrator")],
    });
  }
  const sub = String(args[0] || "status").toLowerCase();
  if (sub === "enable" || sub === "on") {
    setStatsTrackerEnabled(message.guild.id, true);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x10d98a)
          .setTitle("✅ Stats Tracker Enabled")
          .setDescription("Stats Tracker is now **enabled** on this server.")
          .setTimestamp(),
      ],
    });
  }
  if (sub === "disable" || sub === "off") {
    setStatsTrackerEnabled(message.guild.id, false);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_RED)
          .setTitle("⛔ Stats Tracker Disabled")
          .setDescription("Stats Tracker is now **disabled** on this server.")
          .setTimestamp(),
      ],
    });
  }
  const enabled = isStatsTrackerEnabled(message.guild.id);
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(enabled ? 0x10d98a : MOD_RED)
        .setTitle("⚙️ Stats Tracker Admin")
        .setDescription(
          `**Status:** ${enabled ? "Enabled ✅" : "Disabled ❌"}\n\n**Usage:**\n• \`statsadmin enable\`\n• \`statsadmin disable\`\n• \`statsadmin status\``,
        )
        .setTimestamp(),
    ],
  });
}

// ---------- STATSRESET ----------
async function handleStatsResetCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!hasModPerm(message.member, PermissionFlagsBits.Administrator)) {
    return message.reply({
      embeds: [buildInsufficientPermsEmbed("Administrator")],
    });
  }
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const first = String(args[0] || "").toLowerCase();
  if (first === "server") {
    if (String(args[1] || "").toLowerCase() !== "confirm") {
      return message.reply({
        embeds: [
          isModInvalidEmbed(
            "Confirm server stats reset with: `statsreset server confirm`",
          ),
        ],
      });
    }
    const aStore = readJson(STATS_ACTIVITY_DATA_FILE);
    delete aStore[message.guild.id];
    writeJson(STATS_ACTIVITY_DATA_FILE, aStore);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x10d98a)
          .setTitle("🧹 Server Stats Reset")
          .setDescription(
            `Reset tracked activity statistics for **${message.guild.name}**.`,
          )
          .setTimestamp(),
      ],
    });
  }
  const targetId = first.replace(/[<@!>]/g, "").trim();
  if (!/^\d{17,20}$/.test(targetId)) {
    return message.reply({
      embeds: [
        isModInvalidEmbed(
          "Usage: `statsreset <@user|userId>` or `statsreset server confirm`",
        ),
      ],
    });
  }
  const aStore = readJson(STATS_ACTIVITY_DATA_FILE);
  if (aStore[message.guild.id]) {
    delete aStore[message.guild.id][targetId];
    writeJson(STATS_ACTIVITY_DATA_FILE, aStore);
  }
  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x10d98a)
        .setTitle("🧹 User Stats Reset")
        .setDescription(`Reset tracked activity statistics for <@${targetId}>.`)
        .setTimestamp(),
    ],
  });
}

// ---------- STATTOP & SUSER ----------
async function handleStattopWrapperCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const serverStats = require("./serverStats");
  return serverStats.handleTopStats(message, args);
}

async function buildRealSuserPayload(
  guild,
  member,
  view = "overview",
  days = 14,
  mode = "main",
) {
  const {
    createStatsCard,
    createTimelineCard,
    createStatsButtons,
    createTimelineButtons,
    createTimeButtons,
  } = require("./statsCard");
  const safeDays = Math.max(1, Math.min(365, Number(days) || 14));
  const g = readServerStatsGuild(guild.id);
  const { keys, labels } = getLastNDates(safeDays);
  const sumBucketForUser = (bucket, d) =>
    Number(sumStatsBucket(bucket, d)[member.id] || 0);

  const m1 = sumBucketForUser(g.msgUsers, 1);
  const m7 = sumBucketForUser(g.msgUsers, 7);
  const m14 = sumBucketForUser(g.msgUsers, safeDays);
  const v1 = sumBucketForUser(g.vcUsers, 1);
  const v7 = sumBucketForUser(g.vcUsers, 7);
  const v14 = sumBucketForUser(g.vcUsers, safeDays);

  const msgSeries = keys.map((k) => Number(g.msgUsers?.[k]?.[member.id] || 0));
  const vcSeries = keys.map((k) => Number(g.vcUsers?.[k]?.[member.id] || 0));

  const sortedMsg = Object.entries(sumStatsBucket(g.msgUsers, safeDays)).sort(
    (a, b) => b[1] - a[1],
  );
  const sortedVc = Object.entries(sumStatsBucket(g.vcUsers, safeDays)).sort(
    (a, b) => b[1] - a[1],
  );
  const mRankIdx = sortedMsg.findIndex(([id]) => id === member.id);
  const vRankIdx = sortedVc.findIndex(([id]) => id === member.id);

  const invs = await guild.invites.fetch().catch(() => null);
  const invCount = invs
    ? [...invs.values()]
        .filter((i) => i.inviterId === member.id)
        .reduce((s, i) => s + (i.uses || 0), 0)
    : 0;

  const chTotals = sumStatsBucket(g.msgChannels, safeDays);
  const topCh = Object.entries(chTotals).sort((a, b) => b[1] - a[1])[0];
  const vcChTotals = sumStatsBucket(g.vcChannels, safeDays);
  const topVc = Object.entries(vcChTotals).sort((a, b) => b[1] - a[1])[0];

  const presAct = (member.presence?.activities || []).find((a) => a.type !== 4);

  const data = {
    displayName: member.displayName || member.user.username,
    username: member.user.username,
    avatarURL: member.user.displayAvatarURL({ extension: "png", size: 256 }),
    days: safeDays,
    dateLabels: labels,
    totalMessages: String(m14),
    voiceTime: formatVoiceCompact(v14),
    invites: String(invCount),
    createdAt: formatDateDMY(member.user.createdTimestamp),
    joinedAt: member.joinedTimestamp
      ? formatDateDMY(member.joinedTimestamp)
      : "N/A",
    messageRank: mRankIdx >= 0 ? String(mRankIdx + 1) : "No Data",
    voiceRank: vRankIdx >= 0 ? String(vRankIdx + 1) : "No Data",
    messagesToday: `${m1} messages`,
    messages7d: `${m7} messages`,
    messages14d: `${m14} messages`,
    voiceToday: formatVoiceCompact(v1),
    voice7d: formatVoiceCompact(v7),
    voice14d: formatVoiceCompact(v14),
    topChannelName: topCh
      ? `# ${guild.channels.cache.get(topCh[0])?.name || "general"}`
      : "No Channel Data",
    topChannelValue: topCh ? `${topCh[1]} messages` : "N/A",
    topVoiceName: topVc
      ? guild.channels.cache.get(topVc[0])?.name || "Voice Channel"
      : "No Voice Session",
    topVoiceValue: topVc ? formatVoiceCompact(topVc[1]) : "N/A",
    topAppName: presAct?.name || "No App Rich Presence",
    topAppValue: presAct ? "Active" : "N/A",
    messageSeries: msgSeries,
    voiceSeries: vcSeries,
    footerLeft: `Server Lookback: Last ${safeDays} days — Timezone: IST`,
    footerRight: "Powered by Zenith Stats",
  };

  const buf =
    view === "timeline"
      ? await createTimelineCard(data)
      : await createStatsCard(data);
  const components =
    mode === "time"
      ? [createTimeButtons(member.id, view)]
      : [
          view === "timeline"
            ? createTimelineButtons(member.id, safeDays)
            : createStatsButtons(member.id),
        ];
  return {
    files: [
      {
        attachment: buf,
        name: view === "timeline" ? "Zenith-timeline.png" : "Zenith-stats.png",
      },
    ],
    components,
  };
}

async function handleSuserCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  if (!isStatsTrackerEnabled(message.guild.id)) {
    return message.reply({
      embeds: [
        buildStatsDisabledEmbed(
          "Stats Tracker system is currently disabled on this server.",
        ),
      ],
    });
  }
  const { member } = await resolveUserInfoTarget(message, args);
  const target = member || message.member;
  return message.reply(
    await buildRealSuserPayload(message.guild, target, "overview", 14, "main"),
  );
}

// ---------- SACTIVITY INTERACTIONS (Buttons + Custom Modal) ----------
async function handleStatsInteraction(interaction) {
  const id = String(interaction.customId || "");
  if (interaction.isStringSelectMenu() && id.startsWith("sstats_pick:")) {
    const ownerId = id.split(":")[1];
    if (ownerId && interaction.user.id !== ownerId) {
      await interaction.reply({
        content: "❌ Yeh menu kisi aur ka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const picked = interaction.values?.[0] || "message";
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSstatsResultPayload(
        interaction.guild,
        picked,
        14,
        interaction.user.id,
        "main",
      ),
    );
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("sinv_custom_modal:")) {
    const [, targetId, view] = id.split(":");
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const user = await interaction.client.users
      .fetch(targetId)
      .catch(() => interaction.user);
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSinvitesPayload(
        interaction.guild,
        user,
        rawDays,
        view || "overview",
        "time",
      ),
    );
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("sserv_custom_modal")) {
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSserverPayload(interaction.guild, rawDays, "time"),
    );
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("sstats_custom_modal:")) {
    const [, ownerId, type] = id.split(":");
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSstatsResultPayload(
        interaction.guild,
        type || "message",
        rawDays,
        ownerId || interaction.user.id,
        "time",
      ),
    );
    return true;
  }
  if (interaction.isButton() && id.startsWith("sinv_")) {
    const [action, targetId, viewOrDays, daysRaw] = id.split(":");
    const view = action === "sinv_days" ? viewOrDays : viewOrDays || "overview";
    const days = Number(action === "sinv_days" ? daysRaw : daysRaw) || 14;
    if (action === "sinv_clock") {
      await interaction.update({
        components: buildSinvitesComponents(targetId, days, view, "time"),
      });
      return true;
    }
    if (action === "sinv_back") {
      await interaction.update({
        components: buildSinvitesComponents(targetId, days, view, "main"),
      });
      return true;
    }
    if (action === "sinv_custom") {
      const {
        ModalBuilder,
        TextInputBuilder,
        TextInputStyle,
      } = require("discord.js");
      const modal = new ModalBuilder()
        .setCustomId(`sinv_custom_modal:${targetId}:${view}`)
        .setTitle("Custom Time Range");
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("days_input")
            .setLabel("Enter number of days (1 - 365)")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setPlaceholder("14"),
        ),
      );
      await interaction.showModal(modal);
      return true;
    }
    const user = await interaction.client.users
      .fetch(targetId)
      .catch(() => interaction.user);
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSinvitesPayload(
        interaction.guild,
        user,
        days,
        view,
        action === "sinv_days" ? "time" : "main",
      ),
    );
    return true;
  }
  if (interaction.isButton() && id.startsWith("sserv_")) {
    const [action, daysRaw] = id.split(":");
    const days = Number(daysRaw) || 14;
    if (action === "sserv_clock") {
      await interaction.update({
        components: buildSserverComponents(days, "time"),
      });
      return true;
    }
    if (action === "sserv_back") {
      await interaction.update({
        components: buildSserverComponents(days, "main"),
      });
      return true;
    }
    if (action === "sserv_custom") {
      const {
        ModalBuilder,
        TextInputBuilder,
        TextInputStyle,
      } = require("discord.js");
      const modal = new ModalBuilder()
        .setCustomId("sserv_custom_modal")
        .setTitle("Custom Time Range");
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("days_input")
            .setLabel("Enter number of days (1 - 365)")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setPlaceholder("14"),
        ),
      );
      await interaction.showModal(modal);
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSserverPayload(
        interaction.guild,
        days,
        action === "sserv_days" ? "time" : "main",
      ),
    );
    return true;
  }
  if (interaction.isButton() && id.startsWith("sstats_")) {
    const [action, ownerId, type, daysRaw] = id.split(":");
    const days = Number(daysRaw) || 14;
    if (ownerId && ownerId !== "0" && interaction.user.id !== ownerId) {
      await interaction.reply({
        content: "❌ Yeh menu kisi aur ka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (action === "sstats_menu") {
      await interaction.update({
        files: [],
        ...buildSstatsMenuPayload(interaction.user.id),
      });
      return true;
    }
    if (action === "sstats_clock") {
      await interaction.update({
        components: buildSstatsComponents(
          ownerId,
          type || "message",
          days,
          "time",
        ),
      });
      return true;
    }
    if (action === "sstats_back") {
      await interaction.update({
        components: buildSstatsComponents(
          ownerId,
          type || "message",
          days,
          "main",
        ),
      });
      return true;
    }
    if (action === "sstats_custom") {
      const {
        ModalBuilder,
        TextInputBuilder,
        TextInputStyle,
      } = require("discord.js");
      const modal = new ModalBuilder()
        .setCustomId(`sstats_custom_modal:${ownerId}:${type || "message"}`)
        .setTitle("Custom Time Range");
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("days_input")
            .setLabel("Enter number of days (1 - 365)")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setPlaceholder("14"),
        ),
      );
      await interaction.showModal(modal);
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSstatsResultPayload(
        interaction.guild,
        type || "message",
        days,
        ownerId,
        action === "sstats_days" ? "time" : "main",
      ),
    );
    return true;
  }
  if (interaction.isStringSelectMenu() && id.startsWith("schart_pick:")) {
    const ownerId = id.split(":")[1];
    if (ownerId && interaction.user.id !== ownerId) {
      await interaction.reply({
        content: "❌ Yeh chart menu kisi aur ka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const picked = interaction.values?.[0] || "message";
    await interaction.deferUpdate();
    const payload = await buildSchartResultPayload(
      interaction.guild,
      picked,
      14,
      interaction.user.id,
    );
    await interaction.editReply(payload);
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("schart_custom_modal:")) {
    const [, ownerId, type] = id.split(":");
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSchartResultPayload(
        interaction.guild,
        type || "message",
        rawDays,
        ownerId || interaction.user.id,
        "time",
      ),
    );
    return true;
  }
  if (interaction.isButton() && id.startsWith("schart_")) {
    const parts = id.split(":");
    const action = parts[0];
    const ownerId = parts[1];
    const type = parts[2] || "message";
    const days = Number(parts[3]) || 14;
    if (ownerId && ownerId !== "0" && interaction.user.id !== ownerId) {
      await interaction.reply({
        content: "❌ Yeh chart kisi aur ka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (action === "schart_menu") {
      await interaction.update({
        files: [],
        ...buildSchartMenuPayload(interaction.user.id),
      });
      return true;
    }
    if (action === "schart_clock") {
      await interaction.update({
        components: buildSchartActionButtons(ownerId, type, days, "time"),
      });
      return true;
    }
    if (action === "schart_back") {
      await interaction.update({
        components: buildSchartActionButtons(ownerId, type, days, "main"),
      });
      return true;
    }
    if (action === "schart_custom") {
      const {
        ModalBuilder,
        TextInputBuilder,
        TextInputStyle,
      } = require("discord.js");
      const modal = new ModalBuilder()
        .setCustomId(`schart_custom_modal:${ownerId}:${type}`)
        .setTitle("Custom Lookback Days");
      const input = new TextInputBuilder()
        .setCustomId("days_input")
        .setLabel("Enter number of days (1 - 365)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder("e.g. 14");
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal);
      return true;
    }
    if (action === "schart_refresh" || action === "schart_days") {
      await interaction.deferUpdate();
      await interaction.editReply(
        await buildSchartResultPayload(
          interaction.guild,
          type,
          days,
          ownerId,
          action === "schart_days" ? "time" : "main",
        ),
      );
      return true;
    }
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("sch_custom_modal:")) {
    const [, chId, view] = id.split(":");
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const ch = interaction.guild.channels.cache.get(chId);
    if (!ch) {
      await interaction.reply({
        content: "❌ Channel nahi mila.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSchannelPayload(
        interaction.guild,
        ch,
        view || "overview",
        rawDays,
        "time",
      ),
    );
    return true;
  }
  if (interaction.isButton() && id.startsWith("sch_")) {
    const parts = id.split(":");
    const action = parts[0];
    const chId = parts[1];
    const view = parts[2] || "overview";
    const ch = interaction.guild.channels.cache.get(chId);
    if (!ch) {
      await interaction.reply({
        content: "❌ Channel nahi mila.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (action === "sch_clock") {
      const days = Number(parts[3]) || 14;
      await interaction.update({
        components: buildSchannelComponents(chId, view, days, "time"),
      });
      return true;
    }
    if (action === "sch_back") {
      const days = Number(parts[3]) || 14;
      await interaction.update({
        components: buildSchannelComponents(chId, view, days, "main"),
      });
      return true;
    }
    if (action === "sch_custom") {
      const {
        ModalBuilder,
        TextInputBuilder,
        TextInputStyle,
      } = require("discord.js");
      const modal = new ModalBuilder()
        .setCustomId(`sch_custom_modal:${chId}:${view}`)
        .setTitle("Custom Time Range");
      const input = new TextInputBuilder()
        .setCustomId("days_input")
        .setLabel("Enter number of days (1 - 365)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("14")
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal);
      return true;
    }
    const days = Number(parts[3]) || 14;
    await interaction.deferUpdate();
    const mode = action === "sch_range" ? "time" : "main";
    await interaction.editReply(
      await buildSchannelPayload(interaction.guild, ch, view, days, mode),
    );
    return true;
  }
  if (interaction.isModalSubmit() && id.startsWith("sact_custom_modal:")) {
    const [, targetId] = id.split(":");
    const rawDays = Number(
      interaction.fields.getTextInputValue("days_input").trim(),
    );
    if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
      await interaction.reply({
        content: "❌ 1 se 365 ke beech valid number dalein.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const member = await interaction.guild.members
      .fetch(targetId)
      .catch(() => null);
    if (!member) {
      await interaction.reply({
        content: "❌ Member nahi mila.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSactivityPayload(
        interaction.guild,
        member,
        1,
        rawDays,
        "time",
      ),
    );
    return true;
  }

  if (!interaction.isButton()) return false;
  if (!id.startsWith("sact_")) return false;

  const parts = id.split(":");
  const action = parts[0];
  const targetId = parts[1];
  const member = await interaction.guild.members
    .fetch(targetId)
    .catch(() => null);
  if (!member) {
    await interaction.reply({
      content: "❌ Member nahi mila.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (action === "sact_clock") {
    const page = Number(parts[2]) || 1;
    const days = Number(parts[3]) || 14;
    await interaction.update({
      components: buildSactivityComponents(targetId, page, 1, days, "time"),
    });
    return true;
  }
  if (action === "sact_back") {
    const page = Number(parts[2]) || 1;
    const days = Number(parts[3]) || 14;
    const data = getUserActivityList(interaction.guild.id, member, days);
    const totalPages = Math.max(1, Math.ceil(data.entries.length / 10));
    await interaction.update({
      components: buildSactivityComponents(
        targetId,
        page,
        totalPages,
        days,
        "main",
      ),
    });
    return true;
  }
  if (action === "sact_custom") {
    const {
      ModalBuilder,
      TextInputBuilder,
      TextInputStyle,
    } = require("discord.js");
    const modal = new ModalBuilder()
      .setCustomId(`sact_custom_modal:${targetId}`)
      .setTitle("Custom Time Range");
    const input = new TextInputBuilder()
      .setCustomId("days_input")
      .setLabel("Enter number of days (1 - 365)")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("14")
      .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    await interaction.showModal(modal);
    return true;
  }
  if (action === "sact_range") {
    const days = Number(parts[2]) || 14;
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSactivityPayload(interaction.guild, member, 1, days, "time"),
    );
    return true;
  }
  if (action.startsWith("sact_nav") || action === "sact_refresh") {
    const page = Number(parts[2]) || 1;
    const days = Number(parts[3]) || 14;
    await interaction.deferUpdate();
    await interaction.editReply(
      await buildSactivityPayload(
        interaction.guild,
        member,
        page,
        days,
        "main",
      ),
    );
    return true;
  }
  return false;
}

// ==========================================
// MUSIC SOURCES (jiosaavn, youtube, deezer, soundcloud)
// ==========================================

const MUSIC_SOURCES = {
  jiosaavn: {
    name: "JioSaavn",
    cmd: "jiosaavn",
    prefix: "jssearch:",
    missingStyle: "invalid_args",
    argDesc: "The song name, album, or URL from JioSaavn",
  },
  youtube: {
    name: "YouTube",
    cmd: "youtube",
    prefix: "ytsearch:",
    missingStyle: "usage",
    argDesc: "The song name or YouTube URL",
  },
  deezer: {
    name: "Deezer",
    cmd: "deezer",
    prefix: "dzsearch:",
    missingStyle: "usage",
    argDesc: "The song name or Deezer URL",
  },
  soundcloud: {
    name: "SoundCloud",
    cmd: "soundcloud",
    prefix: "scsearch:",
    missingStyle: "usage",
    argDesc: "The song name or SoundCloud URL",
  },
};

function buildSourceInvalidArgsEmbed(src) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setDescription(
      `# ${VOICE_REQUIRED_EMOJI} Invalid Arguments\n` +
        `**Missing Required Argument:** \`query\`\n` +
        `**Type:** \`string\`\n` +
        `**Description:** *${src.argDesc}*`,
    );
}

function buildSourceInvalidUsageEmbed(src) {
  return new EmbedBuilder()
    .setColor(MOD_RED)
    .setTitle("Invalid Usage")
    .setDescription(
      `Please provide a song name or ${src.name} URL to play!\n\n` +
        `Usage: \`${src.cmd} <song name or URL>\``,
    )
    .setTimestamp();
}

async function handleSourcePlayCommand(
  message,
  args = [],
  sourceKey = "youtube",
) {
  if (!message.guild || !message.member) return;
  const src = MUSIC_SOURCES[sourceKey] || MUSIC_SOURCES.youtube;
  const rawQuery = args.join(" ").trim();

  // JioSaavn checks missing query first (exact Snitch match)
  if (!rawQuery && src.missingStyle === "invalid_args") {
    return message.reply({ embeds: [buildSourceInvalidArgsEmbed(src)] });
  }

  // Voice channel check (exact Snitch emoji)
  if (!message.member.voice?.channelId) {
    return message.reply({ embeds: [buildVoiceRequiredEmbed()] });
  }

  // Missing query inside VC -> Invalid Usage embed
  if (!rawQuery) {
    return message.reply({ embeds: [buildSourceInvalidUsageEmbed(src)] });
  }

  const botVcId = message.guild.members.me?.voice?.channelId;
  if (botVcId && botVcId !== message.member.voice.channelId) {
    return message.reply({
      embeds: [
        buildVoiceRequiredEmbed(
          `You must be in <#${botVcId}> to use this command.`,
        ),
      ],
    });
  }

  const shoukaku = message.client.shoukaku;
  if (!shoukaku) {
    return message.reply({
      embeds: [isModFailEmbed("Music system is not connected right now.")],
    });
  }

  const node =
    [...shoukaku.nodes.values()].find((n) => isShoukakuNodeConnected(n)) ||
    shoukaku.getIdealNode?.();
  if (!node) {
    return message.reply({
      embeds: [isModFailEmbed("No Lavalink node is currently available.")],
    });
  }

  const isUrl = /^https?:\/\//i.test(rawQuery);
  const searchQuery = isUrl ? rawQuery : `${src.prefix}${rawQuery}`;

  let result;
  try {
    result = await node.rest.resolve(searchQuery);
  } catch (err) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `Could not search ${src.name}: ${err.message || "Error"}`,
        ),
      ],
    });
  }

  let track = null;
  if (result?.loadType === "track") {
    track = result.data;
  } else if (
    result?.loadType === "search" &&
    Array.isArray(result.data) &&
    result.data.length
  ) {
    track = result.data[0];
  } else if (
    result?.loadType === "playlist" &&
    Array.isArray(result.data?.tracks) &&
    result.data.tracks.length
  ) {
    track = result.data.tracks[0];
  } else if (Array.isArray(result?.data) && result.data.length) {
    track = result.data[0];
  } else if (result?.data?.encoded) {
    track = result.data;
  }

  if (!track || !track.encoded) {
    // Fallback to YouTube search if source plugin isn't enabled on Lavalink
    if (!isUrl && sourceKey !== "youtube") {
      try {
        const fb = await node.rest.resolve(`ytsearch:${rawQuery}`);
        if (fb?.loadType === "search" && fb.data?.length) track = fb.data[0];
        else if (fb?.loadType === "track") track = fb.data;
      } catch {}
    }
  }

  if (!track || !track.encoded) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_RED)
          .setTitle("No Results Found")
          .setDescription(
            `No results found on **${src.name}** for \`${rawQuery}\`.`,
          )
          .setTimestamp(),
      ],
    });
  }

  let player = shoukaku.players.get(message.guild.id);
  if (!player) {
    player = await shoukaku.joinVoiceChannel({
      guildId: message.guild.id,
      channelId: message.member.voice.channelId,
      shardId: message.guild.shardId || 0,
      deaf: true,
    });
  }

  await player.playTrack({ track: { encoded: track.encoded } });

  const title = track.info?.title || rawQuery;
  const uri = track.info?.uri || null;
  const author = track.info?.author || "Unknown Artist";

  const embed = new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle(`Now Playing from ${src.name}`)
    .setDescription(
      `Playing ${uri ? `[${title}](${uri})` : `**${title}**`}\n` +
        `Artist: **${author}**`,
    )
    .setTimestamp();

  return message.reply({ embeds: [embed] });
}

// ==========================================
// UTILITY SUITE ADDITIONS (SNITCH 100% MATCH)
// convert, firstmsg, fix, math (Ultra Pro), mcstats, nameplate, notifications
// ==========================================

const UTIL_PROFILE_EMOJI = "<:1473933008963637289:1584435448053370962>";
const NOTIFS_FILE = path.join(__dirname, "notifications.json");

const CRYPTO_ID_MAP = {
  btc: "bitcoin",
  bitcoin: "bitcoin",
  eth: "ethereum",
  ethereum: "ethereum",
  sol: "solana",
  solana: "solana",
  bnb: "binancecoin",
  doge: "dogecoin",
  xrp: "ripple",
  ada: "cardano",
  dot: "polkadot",
  matic: "matic-network",
  pol: "polygon-ecosystem-token",
  ltc: "litecoin",
  trx: "tron",
  avax: "avalanche-2",
  shib: "shiba-inu",
  ton: "the-open-network",
  usdt: "tether",
  usdc: "usd-coin",
};

function buildConvertHelpEmbed(prefix) {
  return new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle("💱 Currency & Crypto Converter")
    .setDescription(
      "Convert between any fiat currencies or cryptocurrencies.\n\n" +
        "**Usage:**\n" +
        `• \`${prefix}convert <amount> <from> <to>\`\n` +
        `• \`${prefix}price <currency/crypto>\`\n\n` +
        "**Examples:**\n" +
        `• \`${prefix}convert 1.5 BTC to USD\`\n` +
        `• \`${prefix}convert 500 INR to EUR\`\n` +
        `• \`${prefix}price ETH\``,
    );
}

async function fetchUsdRate(symbol) {
  const sym = String(symbol || "")
    .toLowerCase()
    .trim();
  if (!sym) return null;
  if (sym === "usd") return { usd: 1, name: "USD", isCrypto: false };
  const cgId = CRYPTO_ID_MAP[sym];
  if (cgId) {
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(cgId)}&vs_currencies=usd&include_24hr_change=true`,
        { signal: AbortSignal.timeout(7000) },
      );
      if (res.ok) {
        const j = await res.json();
        const price = Number(j?.[cgId]?.usd);
        if (Number.isFinite(price) && price > 0) {
          return {
            usd: price,
            change24h: Number(j?.[cgId]?.usd_24h_change || 0),
            name: sym.toUpperCase(),
            isCrypto: true,
          };
        }
      }
    } catch {}
  }
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const j = await res.json();
      const perUsd = Number(j?.rates?.[sym.toUpperCase()]);
      if (Number.isFinite(perUsd) && perUsd > 0) {
        return { usd: 1 / perUsd, name: sym.toUpperCase(), isCrypto: false };
      }
    }
  } catch {}
  return null;
}

async function handleConvertCommand(message, args = [], mode = "convert") {
  const prefix = detectUsedPrefix(message);
  if (!args.length) {
    return message.reply({ embeds: [buildConvertHelpEmbed(prefix)] });
  }

  if (mode === "price" || args.length === 1) {
    const sym = String(args[0] || "")
      .trim()
      .toUpperCase();
    const info = await fetchUsdRate(sym);
    if (!info) {
      return message.reply({
        embeds: [isModFailEmbed(`Could not find market price for \`${sym}\`.`)],
      });
    }
    const pkrInfo = await fetchUsdRate("PKR");
    const inrInfo = await fetchUsdRate("INR");
    const lines = [
      `**USD:** $${info.usd < 1 ? info.usd.toFixed(6) : info.usd.toLocaleString("en-US", { maximumFractionDigits: 4 })}`,
    ];
    if (pkrInfo && sym !== "PKR") {
      lines.push(
        `**PKR:** ₨${(info.usd / pkrInfo.usd).toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
      );
    }
    if (inrInfo && sym !== "INR") {
      lines.push(
        `**INR:** ₹${(info.usd / inrInfo.usd).toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
      );
    }
    if (info.isCrypto && Number.isFinite(info.change24h)) {
      lines.push(
        `**24h Change:** ${info.change24h >= 0 ? "📈 +" : "📉 "}${info.change24h.toFixed(2)}%`,
      );
    }
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(`📊 Market Price — ${sym}`)
          .setDescription(lines.join("\n"))
          .setTimestamp(),
      ],
    });
  }

  const amount = Number(String(args[0] || "").replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) {
    return message.reply({ embeds: [buildConvertHelpEmbed(prefix)] });
  }
  const fromSym = String(args[1] || "").toUpperCase();
  const toSym = String(
    String(args[2] || "").toLowerCase() === "to" ? args[3] : args[2],
  ).toUpperCase();
  if (!fromSym || !toSym) {
    return message.reply({ embeds: [buildConvertHelpEmbed(prefix)] });
  }

  const [fromRate, toRate] = await Promise.all([
    fetchUsdRate(fromSym),
    fetchUsdRate(toSym),
  ]);
  if (!fromRate || !toRate) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `Unsupported currency or crypto symbol (\`${fromSym}\` / \`${toSym}\`).`,
        ),
      ],
    });
  }

  const converted = (amount * fromRate.usd) / toRate.usd;
  const formattedOut =
    converted < 1
      ? converted.toFixed(6)
      : converted.toLocaleString("en-US", { maximumFractionDigits: 4 });

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(MOD_ORANGE)
        .setTitle("💱 Currency & Crypto Conversion")
        .setDescription(
          `**${amount.toLocaleString("en-US")} ${fromSym}** = **${formattedOut} ${toSym}**`,
        )
        .setFooter({
          text: `1 ${fromSym} ≈ ${(fromRate.usd / toRate.usd).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${toSym}`,
        })
        .setTimestamp(),
    ],
  });
}

// ---------- FIRSTMSG (.firstmsg / .fmsg) ----------
async function handleFirstMsgCommand(message, args = []) {
  if (!message.guild || !message.channel) return;
  let targetCh = message.mentions.channels?.first() || null;
  if (!targetCh && args[0]) {
    const cleanId = String(args[0]).replace(/[<#>]/g, "").trim();
    if (/^\d{17,20}$/.test(cleanId)) {
      targetCh = message.guild.channels.cache.get(cleanId) || null;
    }
  }
  if (!targetCh) targetCh = message.channel;

  if (!targetCh.isTextBased?.()) {
    return message.reply({
      embeds: [isModFailEmbed("Please select a valid text channel.")],
    });
  }

  try {
    const fetched = await targetCh.messages.fetch({ after: "0", limit: 1 });
    const first = fetched.first();
    if (!first) {
      return message.reply({
        embeds: [isModFailEmbed(`No messages found in <#${targetCh.id}>.`)],
      });
    }
    const createdUnix = Math.floor(first.createdTimestamp / 1000);
    const contentText = first.content?.trim()
      ? first.content.trim().slice(0, 1500)
      : "*No text content*";

    const embed = new EmbedBuilder()
      .setColor(MOD_ORANGE)
      .setTitle(`${UTIL_PROFILE_EMOJI} First Message in #${targetCh.name}`)
      .setDescription(contentText)
      .addFields(
        {
          name: "Sent By",
          value: `<@${first.author.id}> (${first.author.tag || first.author.username})`,
          inline: false,
        },
        {
          name: "Sent At",
          value: `<t:${createdUnix}:F> (<t:${createdUnix}:R>)`,
          inline: false,
        },
        {
          name: "Message Link",
          value: `[Jump to Message](${first.url})`,
          inline: false,
        },
      )
      .setThumbnail(
        first.author.displayAvatarURL({ extension: "png", size: 256 }),
      )
      .setFooter({ text: `Message ID: ${first.id}` })
      .setTimestamp();

    return message.reply({ embeds: [embed] });
  } catch (err) {
    return message.reply({
      embeds: [isModFailEmbed(`Could not fetch first message: ${err.message}`)],
    });
  }
}

// ---------- FIX (.fix) ----------
async function handleFixPlayerCommand(message) {
  if (!message.guild || !message.member) return;
  const started = Date.now();
  const shoukaku = message.client.shoukaku;
  if (!shoukaku) {
    return message.reply({
      embeds: [isModFailEmbed("Music system is not initialized.")],
    });
  }

  const guildId = message.guild.id;
  const oldPlayer = shoukaku.players.get(guildId);
  const rejoinChannelId =
    message.member.voice?.channelId ||
    message.guild.members.me?.voice?.channelId ||
    null;

  try {
    if (oldPlayer) {
      await oldPlayer.destroy?.().catch(() => {});
      shoukaku.players.delete(guildId);
    }
    if (typeof shoukaku.leaveVoiceChannel === "function") {
      await shoukaku.leaveVoiceChannel(guildId).catch(() => {});
    }
    if (rejoinChannelId) {
      await new Promise((r) => setTimeout(r, 400));
      await shoukaku
        .joinVoiceChannel({
          guildId,
          channelId: rejoinChannelId,
          shardId: message.guild.shardId || 0,
          deaf: true,
        })
        .catch(() => {});
    }
    activeFilterByGuild.delete(guildId);
    const ms = Math.max(1, Date.now() - started);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("☑️ Player Restored")
          .setDescription(`Music player has been fixed in **${ms}ms**.`),
      ],
    });
  } catch (err) {
    return message.reply({
      embeds: [isModFailEmbed(`Could not fix player: ${err.message}`)],
    });
  }
}

// ---------- MATH ULTRA PRO (.math) ----------
function buildMathHelpEmbed(prefix) {
  return new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle("🧮 Math Help")
    .setDescription(
      "Enter a mathematical expression to evaluate.\n\n" +
        "**Examples:**\n" +
        `• \`${prefix}math (12 * 5) / (2 + 3)\`\n` +
        `• \`${prefix}math simplify 2x + 5x - 3x\`\n` +
        `• \`${prefix}math factor x^2 - 9\`\n` +
        `• \`${prefix}math derive x^3 + 2x^2\`\n` +
        `• \`${prefix}math integrate x^2\`\n` +
        `• \`${prefix}math log 2|8\` (Log base 2 of 8)`,
    );
}

function parsePolynomialTerms(expr) {
  const cleaned = String(expr || "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+-");
  const rawTerms = cleaned.split("+").filter(Boolean);
  const coefMap = new Map(); // exp -> coef
  for (const t of rawTerms) {
    const m = t.match(/^([+-]?\d*\.?\d*)([a-zA-Z])(?:\^([+-]?\d+))?$/);
    if (m) {
      const cStr = m[1];
      const coef =
        cStr === "" || cStr === "+" ? 1 : cStr === "-" ? -1 : Number(cStr);
      const exp = m[3] !== undefined ? Number(m[3]) : 1;
      if (!Number.isFinite(coef) || !Number.isFinite(exp)) return null;
      coefMap.set(exp, (coefMap.get(exp) || 0) + coef);
    } else if (/^[+-]?\d*\.?\d+$/.test(t)) {
      coefMap.set(0, (coefMap.get(0) || 0) + Number(t));
    } else {
      return null;
    }
  }
  return coefMap;
}

function formatPolynomialMap(coefMap, variable = "x") {
  const entries = [...coefMap.entries()]
    .filter(([, c]) => Math.abs(c) > 1e-10)
    .sort((a, b) => b[0] - a[0]);
  if (!entries.length) return "0";
  return entries
    .map(([exp, coef], idx) => {
      const neg = coef < 0;
      const absC = Number(Math.abs(coef).toFixed(4));
      const cPart = exp === 0 || absC !== 1 ? String(absC) : "";
      const vPart =
        exp === 0 ? "" : exp === 1 ? variable : `${variable}^${exp}`;
      const body = `${cPart}${vPart}`;
      if (idx === 0) return neg ? `-${body}` : body;
      return neg ? ` - ${body}` : ` + ${body}`;
    })
    .join("");
}

function evalSafeArithmetic(expr) {
  let e = String(expr || "").trim();
  // Support log base|value syntax e.g. log 2|8
  e = e.replace(
    /log\s+([0-9.]+)\s*\|\s*([0-9.]+)/gi,
    (_, base, val) => `(Math.log(${val})/Math.log(${base}))`,
  );
  // Factorial support (simple integer n!)
  e = e.replace(/(\d+)!/g, (_, nStr) => {
    const n = Math.min(170, Math.max(0, Number(nStr)));
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return String(r);
  });
  e = e
    .replace(/\^/g, "**")
    .replace(/\bpi\b/gi, "Math.PI")
    .replace(/\be\b/g, "Math.E")
    .replace(/\bsqrt\b/gi, "Math.sqrt")
    .replace(/\babs\b/gi, "Math.abs")
    .replace(/\bsin\b/gi, "Math.sin")
    .replace(/\bcos\b/gi, "Math.cos")
    .replace(/\btan\b/gi, "Math.tan")
    .replace(/\bln\b/gi, "Math.log")
    .replace(/\blog\b/gi, "Math.log10")
    .replace(/\bfloor\b/gi, "Math.floor")
    .replace(/\bceil\b/gi, "Math.ceil")
    .replace(/\bround\b/gi, "Math.round");

  const stripped = e
    .replace(
      /Math\.(PI|E|sqrt|abs|sin|cos|tan|log10|log|floor|ceil|round)/g,
      "",
    )
    .replace(/[0-9+\-*/().,%\s]/g, "");
  if (stripped.length > 0) return null;
  const val = Function(`"use strict"; return (${e});`)();
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

async function callNewtonApi(op, expr) {
  try {
    const res = await fetch(
      `https://newton.now.sh/api/v2/${encodeURIComponent(op)}/${encodeURIComponent(expr)}`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return null;
    const j = await res.json();
    return j?.result ? String(j.result) : null;
  } catch {
    return null;
  }
}

async function handleMathCommand(message, args = []) {
  const prefix = detectUsedPrefix(message);
  if (!args.length) {
    return message.reply({ embeds: [buildMathHelpEmbed(prefix)] });
  }

  const op = String(args[0] || "").toLowerCase();
  const symbolicOps = new Set(["simplify", "factor", "derive", "integrate"]);
  const fullInput = args.join(" ").trim();

  if (symbolicOps.has(op) && args.length >= 2) {
    const expr = args.slice(1).join(" ").trim();
    const poly = parsePolynomialTerms(expr);
    let resultText = null;

    if (poly) {
      if (op === "simplify") {
        resultText = formatPolynomialMap(poly);
      } else if (op === "derive") {
        const dMap = new Map();
        for (const [exp, coef] of poly.entries()) {
          if (exp === 0) continue;
          dMap.set(exp - 1, (dMap.get(exp - 1) || 0) + coef * exp);
        }
        resultText = formatPolynomialMap(dMap);
      } else if (op === "integrate") {
        const iMap = new Map();
        for (const [exp, coef] of poly.entries()) {
          iMap.set(exp + 1, (iMap.get(exp + 1) || 0) + coef / (exp + 1));
        }
        resultText = `${formatPolynomialMap(iMap)} + C`;
      } else if (op === "factor") {
        const a = poly.get(2) || 0;
        const b = poly.get(1) || 0;
        const c = poly.get(0) || 0;
        if (poly.size === 2 && a === 1 && b === 0 && c < 0) {
          const root = Math.sqrt(-c);
          if (Number.isInteger(root)) resultText = `(x - ${root})(x + ${root})`;
        } else if (a !== 0 && Number.isFinite(b) && Number.isFinite(c)) {
          const disc = b * b - 4 * a * c;
          if (disc >= 0) {
            const r1 = (-b + Math.sqrt(disc)) / (2 * a);
            const r2 = (-b - Math.sqrt(disc)) / (2 * a);
            if (Number.isInteger(r1) && Number.isInteger(r2)) {
              const f = (r) =>
                r === 0 ? "x" : r > 0 ? `(x - ${r})` : `(x + ${-r})`;
              resultText = `${a === 1 ? "" : a}${f(r1)}${f(r2)}`;
            }
          }
        }
      }
    }

    if (!resultText) {
      resultText = await callNewtonApi(op, expr);
    }

    if (!resultText) {
      return message.reply({
        embeds: [isModFailEmbed(`Could not ${op} \`${expr}\`.`)],
      });
    }

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(`🧮 Math — ${op.charAt(0).toUpperCase() + op.slice(1)}`)
          .addFields(
            {
              name: "Expression",
              value: `\`\`\`\n${expr}\n\`\`\``,
              inline: false,
            },
            {
              name: "Result",
              value: `\`\`\`\n${resultText}\n\`\`\``,
              inline: false,
            },
          )
          .setTimestamp(),
      ],
    });
  }

  // Standard & log arithmetic
  const arithmetic = evalSafeArithmetic(fullInput);
  if (arithmetic !== null) {
    const cleanOut = Number.isInteger(arithmetic)
      ? String(arithmetic)
      : Number(arithmetic.toFixed(8)).toString();
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🧮 Math Result")
          .addFields(
            {
              name: "Expression",
              value: `\`\`\`\n${fullInput}\n\`\`\``,
              inline: false,
            },
            {
              name: "Result",
              value: `\`\`\`\n${cleanOut}\n\`\`\``,
              inline: false,
            },
          )
          .setTimestamp(),
      ],
    });
  }

  // Fallback to Newton simplify API for arbitrary math
  const apiRes = await callNewtonApi("simplify", fullInput);
  if (apiRes) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🧮 Math Result")
          .addFields(
            {
              name: "Expression",
              value: `\`\`\`\n${fullInput}\n\`\`\``,
              inline: false,
            },
            {
              name: "Result",
              value: `\`\`\`\n${apiRes}\n\`\`\``,
              inline: false,
            },
          )
          .setTimestamp(),
      ],
    });
  }

  return message.reply({ embeds: [buildMathHelpEmbed(prefix)] });
}

// ---------- MCSTATS (.mcstats / .mcstatus / .mcs) ----------
async function handleMcStatsCommand(message, args = []) {
  if (!args.length) {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_RED)
          .setTitle("Invalid Usage")
          .setDescription(
            "Please provide a Minecraft server IP or player IGN!\n\n" +
              "**Usage:**\n" +
              "• Server (Java): `mcstats <ip|ip:port>`\n" +
              "• Server (Bedrock): `mcstats <ip|ip:port> bedrock`\n" +
              "• Player Profile: `mcstats <playerign>`",
          )
          .setTimestamp(),
      ],
    });
  }

  const target = String(args[0]).trim();
  const isBedrock = String(args[1] || "").toLowerCase() === "bedrock";
  const looksLikeServer =
    target.includes(".") || target.includes(":") || isBedrock;

  if (looksLikeServer) {
    const endpoint = isBedrock
      ? `https://api.mcsrvstat.us/bedrock/3/${encodeURIComponent(target)}`
      : `https://api.mcsrvstat.us/3/${encodeURIComponent(target)}`;
    try {
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
      const data = await res.json();
      if (!data?.online) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(MOD_RED)
              .setTitle(`🔴 ${target} — Offline`)
              .setDescription(
                `Server is currently offline or unreachable (${isBedrock ? "Bedrock" : "Java"}).`,
              )
              .setTimestamp(),
          ],
        });
      }
      const motd = Array.isArray(data.motd?.clean)
        ? data.motd.clean.join("\n").slice(0, 250)
        : "No MOTD";
      const embed = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(
          `🟢 ${data.hostname || target} (${isBedrock ? "Bedrock" : "Java"})`,
        )
        .setDescription(motd)
        .addFields(
          {
            name: "Players",
            value: `\`${data.players?.online ?? 0} / ${data.players?.max ?? 0}\``,
            inline: true,
          },
          {
            name: "Version",
            value: `\`${data.version || "Unknown"}\``,
            inline: true,
          },
          {
            name: "IP / Port",
            value: `\`${data.ip || target}:${data.port || (isBedrock ? 19132 : 25565)}\``,
            inline: true,
          },
        )
        .setThumbnail(
          `https://api.mcsrvstat.us/icon/${encodeURIComponent(target)}`,
        )
        .setTimestamp();
      return message.reply({ embeds: [embed] });
    } catch (err) {
      return message.reply({
        embeds: [isModFailEmbed(`Failed to check server: ${err.message}`)],
      });
    }
  }

  // Player Profile
  try {
    const res = await fetch(
      `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(target)}`,
      { signal: AbortSignal.timeout(7000) },
    );
    if (!res.ok) {
      return message.reply({
        embeds: [isModFailEmbed(`Minecraft player \`${target}\` not found.`)],
      });
    }
    const profile = await res.json();
    const skinUrl = `https://mc-heads.net/body/${encodeURIComponent(profile.name)}/256`;
    const headUrl = `https://mc-heads.net/avatar/${encodeURIComponent(profile.name)}/128`;
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(`⛏️ Minecraft Profile — ${profile.name}`)
          .addFields(
            { name: "IGN", value: `\`${profile.name}\``, inline: true },
            { name: "UUID", value: `\`${profile.id}\``, inline: false },
          )
          .setThumbnail(headUrl)
          .setImage(skinUrl)
          .setTimestamp(),
      ],
    });
  } catch (err) {
    return message.reply({
      embeds: [
        isModFailEmbed(`Failed to fetch player profile: ${err.message}`),
      ],
    });
  }
}

// ---------- NAMEPLATE (.nameplate / .plate) ----------
async function handleNameplateCommand(message, args = []) {
  const { user } = await resolveUserInfoTarget(message, args);
  if (!user)
    return message.reply({ embeds: [isModFailEmbed("User not found.")] });

  const np = user.collectibles?.nameplate || null;
  if (!np || !np.asset) {
    return message.reply({
      embeds: [
        isModFailEmbed(
          `**${user.username}** does not have a Discord nameplate set.`,
        ),
      ],
    });
  }

  const assetPath = np.asset.endsWith("/") ? np.asset : `${np.asset}/`;
  const staticUrl = `https://cdn.discordapp.com/assets/collectibles/${assetPath}static.png`;
  const animUrl = `https://cdn.discordapp.com/assets/collectibles/${assetPath}asset.webm`;
  const skuId = np.skuId || np.asset;

  const embed = new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle(`${UTIL_PROFILE_EMOJI} ${user.username}'s Nameplate`)
    .setImage(staticUrl)
    .setFooter({ text: `ID: ${skuId}` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("GIF")
      .setStyle(ButtonStyle.Link)
      .setURL(animUrl),
  );

  return message.reply({ embeds: [embed], components: [row] });
}

// ---------- NOTIFICATIONS (.notifications / .notifs) ----------
function buildNotificationsHelpEmbed(prefix) {
  return new EmbedBuilder()
    .setColor(MOD_ORANGE)
    .setTitle("Notifications Management")
    .setDescription(
      "Automate live stream and social media notifications for your server.\n\n" +
        "**Supported Platforms**\n" +
        "`youtube` · `kick` · `twitch` (Soon) · `instagram` (Soon)\n\n" +
        "**Subcommands**\n" +
        "`add` | `remove` | `list` | `test` | `pause` | `resume` | `importpreset`\n\n" +
        "**Usage Example**\n" +
        `\`${prefix}notifications youtube add <channel> <#discord_channel>\`\n` +
        `\`${prefix}notifications kick add <streamer> <#discord_channel>\``,
    );
}

async function handleNotificationsCommand(message, args = []) {
  if (!message.guild || !message.member) return;
  const prefix = detectUsedPrefix(message);
  if (!args.length) {
    return message.reply({ embeds: [buildNotificationsHelpEmbed(prefix)] });
  }

  if (!hasModPerm(message.member, PermissionFlagsBits.ManageGuild)) {
    return message.reply({
      embeds: [buildInsufficientPermsEmbed("Manage Server")],
    });
  }

  const store = readJson(NOTIFS_FILE);
  if (!Array.isArray(store[message.guild.id])) store[message.guild.id] = [];
  const list = store[message.guild.id];

  const first = String(args[0] || "").toLowerCase();
  const second = String(args[1] || "").toLowerCase();

  if (first === "list") {
    if (!list.length) {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(MOD_ORANGE)
            .setTitle("Configured Notifications (0)")
            .setDescription("No social media notifications configured yet."),
        ],
      });
    }
    const lines = list.map(
      (n, i) =>
        `**${i + 1}.** \`${n.platform}\` — **${n.handle}** → <#${n.channelId}> (${n.paused ? "Paused" : "Active"})`,
    );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(`Configured Notifications (${list.length})`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  const platform = first;
  if (!["youtube", "kick", "twitch", "instagram"].includes(platform)) {
    return message.reply({ embeds: [buildNotificationsHelpEmbed(prefix)] });
  }

  if (second === "add") {
    const handle = String(args[2] || "").trim();
    const ch =
      message.mentions.channels?.first() ||
      message.guild.channels.cache.get(
        String(args[3] || "").replace(/[<#>]/g, ""),
      );
    if (!handle || !ch) {
      return message.reply({ embeds: [buildNotificationsHelpEmbed(prefix)] });
    }
    list.push({
      platform,
      handle,
      channelId: ch.id,
      paused: false,
      addedBy: message.author.id,
      createdAt: Date.now(),
    });
    writeJson(NOTIFS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle("☑️ Notification Added")
          .setDescription(
            `Added **${platform}** notification for **${handle}** in <#${ch.id}>.`,
          ),
      ],
    });
  }

  if (second === "remove") {
    const handle = String(args[2] || "")
      .trim()
      .toLowerCase();
    const before = list.length;
    store[message.guild.id] = list.filter(
      (n) => !(n.platform === platform && n.handle.toLowerCase() === handle),
    );
    if (store[message.guild.id].length === before) {
      return message.reply({
        embeds: [isModFailEmbed(`Notification for \`${handle}\` not found.`)],
      });
    }
    writeJson(NOTIFS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle("🗑️ Notification Removed")
          .setDescription(
            `Removed **${platform}** notification for **${handle}**.`,
          ),
      ],
    });
  }

  if (second === "pause" || second === "resume") {
    const handle = String(args[2] || "")
      .trim()
      .toLowerCase();
    const entry = list.find(
      (n) => n.platform === platform && n.handle.toLowerCase() === handle,
    );
    if (!entry) {
      return message.reply({
        embeds: [isModFailEmbed(`Notification for \`${handle}\` not found.`)],
      });
    }
    entry.paused = second === "pause";
    writeJson(NOTIFS_FILE, store);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(MOD_ORANGE)
          .setTitle(
            entry.paused ? "⏸️ Notification Paused" : "▶️ Notification Resumed",
          )
          .setDescription(
            `**${platform}** — **${entry.handle}** is now **${entry.paused ? "paused" : "active"}**.`,
          ),
      ],
    });
  }

  if (second === "test") {
    const handle = String(args[2] || "TestChannel").trim();
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`🔔 Test Notification — ${platform.toUpperCase()}`)
          .setDescription(
            `**${handle}** just went live! (This is a test alert.)`,
          )
          .setTimestamp(),
      ],
    });
  }

  return message.reply({ embeds: [buildNotificationsHelpEmbed(prefix)] });
}

// ==========================================
// INFORMATION COMMANDS (11 commands)
// reportbug, reportuser, suggest, invite, lavalink, membercount,
// ping, shard, botinfo, uptime (+ help / h / commands in index.js)
// ==========================================

const infoOs = require("node:os");
const {
  ModalBuilder: InfoModalBuilder,
  TextInputBuilder: InfoTextInputBuilder,
  TextInputStyle: InfoTextInputStyle,
  ContainerBuilder: InfoContainerBuilder,
  TextDisplayBuilder: InfoTextDisplayBuilder,
  SeparatorBuilder: InfoSeparatorBuilder,
  SeparatorSpacingSize: InfoSeparatorSpacingSize,
  version: INFO_DJS_VERSION,
} = require("discord.js");

let _shoukakuConnectedState = 1; // Shoukaku v4: 0=CONNECTING, 1=CONNECTED, 2=DISCONNECTING, 3=DISCONNECTED
try {
  const { Constants } = require("shoukaku");
  if (typeof Constants?.State?.CONNECTED === "number") {
    _shoukakuConnectedState = Constants.State.CONNECTED;
  }
} catch {}

function isShoukakuNodeConnected(node) {
  if (!node) return false;
  if (node.connected === true) return true;
  if (typeof node.state === "number") {
    return node.state === _shoukakuConnectedState;
  }
  return false;
}

const HAS_INFO_V2 = Boolean(
  InfoContainerBuilder &&
  InfoTextDisplayBuilder &&
  InfoSeparatorBuilder &&
  typeof MessageFlags?.IsComponentsV2 === "number",
);

function buildInfoContainer(accentColor, blocks, actionRow) {
  const container = new InfoContainerBuilder();
  if (typeof accentColor === "number") {
    container.setAccentColor(accentColor);
  }
  blocks.forEach((block, idx) => {
    if (block === "---") {
      const sep = new InfoSeparatorBuilder().setDivider(true);
      if (InfoSeparatorSpacingSize?.Small) {
        sep.setSpacing(InfoSeparatorSpacingSize.Small);
      }
      container.addSeparatorComponents(sep);
    } else if (typeof block === "string" && block.length > 0) {
      container.addTextDisplayComponents(
        new InfoTextDisplayBuilder().setContent(block),
      );
    }
  });
  if (actionRow) {
    container.addActionRowComponents(actionRow);
  }
  return container;
}

const INFO_ROBOT_EMOJI = "<:1476472586622734468:1585624035918741515>";
const INFO_LAVALINK_EMOJI = "<:1476457193350893721:1585624327661948968>";
const INFO_CHECK_EMOJI = "<:1474364857473302615:1585624447476432988>";
const INFO_USER_EMOJI = "<:1473933008963637289:1584435448053370962>";
const INFO_BOT_EMOJI = "<:1474362948184047697:1585625106103926937>";
const INFO_UPTIME_EMOJI = "<a:1476456959921361008:1585625349020979231>";
const INFO_WARN_EMOJI = "<:1473933019214516234:1584100117072449547>";
const INFO_CROSS_EMOJI = "<:1473933052588724224:1585537373515677697>";

const INFO_REPORTS_FILE = path.join(__dirname, "reports.json");
const INFO_SUGGESTIONS_FILE = path.join(__dirname, "suggestions.json");
const INFO_REPORT_COOLDOWN_MS = 60 * 1000;
const infoCooldowns = new Map();
const infoPingHistory = [];
const INFO_PING_HISTORY_WINDOW_MS = 60 * 60 * 1000;

let _infoCodeMetricsCache = null;

function infoGetCooldownRemainingSec(userId, key) {
  const k = `${key}:${userId}`;
  const expiresAt = infoCooldowns.get(k) || 0;
  const remainingMs = expiresAt - Date.now();
  if (remainingMs <= 0) {
    infoCooldowns.delete(k);
    return 0;
  }
  return remainingMs / 1000;
}

function infoSetCooldown(userId, key, durationMs = INFO_REPORT_COOLDOWN_MS) {
  infoCooldowns.set(`${key}:${userId}`, Date.now() + durationMs);
}

function buildInfoCooldownPayload(remainingSec) {
  const body = `## ${INFO_WARN_EMOJI} Cooldown Active\nPlease wait **${Math.max(0.1, remainingSec).toFixed(1)}** more second(s) before using this command.`;
  if (HAS_INFO_V2) {
    const container = new ContainerBuilder()
      .setAccentColor(0xed4245)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
    return {
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { repliedUser: false },
    };
  }
  return {
    embeds: [new EmbedBuilder().setColor(0xed4245).setDescription(body)],
    allowedMentions: { repliedUser: false },
  };
}

function buildInfoCooldownEmbed(remainingSec) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setDescription(
      `## ${INFO_WARN_EMOJI} Cooldown Active\nPlease wait **${Math.max(0.1, remainingSec).toFixed(1)}** more second(s) before using this command.`,
    );
}

function infoAppendJsonRecord(filePath, record) {
  try {
    let arr = [];
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (Array.isArray(parsed)) arr = parsed;
    }
    arr.push(record);
    fs.writeFileSync(filePath, JSON.stringify(arr, null, 2), "utf8");
  } catch (err) {
    console.error("[Info] Failed to write record:", err?.message || err);
  }
}

function infoRatePing(ms) {
  if (ms < 80) return "Excellent";
  if (ms < 160) return "Good";
  if (ms < 300) return "Fair";
  return "Poor";
}

function infoMeasureDbPing() {
  const start = process.hrtime.bigint();
  try {
    const target = fs.existsSync(DATA_FILE) ? DATA_FILE : __filename;
    fs.statSync(target);
  } catch {}
  const diffNs = Number(process.hrtime.bigint() - start);
  return Math.max(0.01, diffNs / 1e6);
}

function infoRecordPing(msgMs, apiMs, dbMs) {
  const now = Date.now();
  infoPingHistory.push({ ts: now, msgMs, apiMs, dbMs });
  while (
    infoPingHistory.length > 0 &&
    now - infoPingHistory[0].ts > INFO_PING_HISTORY_WINDOW_MS
  ) {
    infoPingHistory.shift();
  }
}

function infoGetPingAverages() {
  const now = Date.now();
  const recent = infoPingHistory.filter(
    (entry) => now - entry.ts <= INFO_PING_HISTORY_WINDOW_MS,
  );
  if (recent.length === 0) {
    return { count: 0, avgMsg: 0, avgApi: 0, avgDb: 0 };
  }
  const sum = recent.reduce(
    (acc, cur) => ({
      msg: acc.msg + cur.msgMs,
      api: acc.api + cur.apiMs,
      db: acc.db + cur.dbMs,
    }),
    { msg: 0, api: 0, db: 0 },
  );
  return {
    count: recent.length,
    avgMsg: sum.msg / recent.length,
    avgApi: sum.api / recent.length,
    avgDb: sum.db / recent.length,
  };
}

function infoFormatBytesMB(bytes) {
  return (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(2);
}

function infoFormatBytesGB(bytes) {
  return (Math.max(0, Number(bytes) || 0) / (1024 * 1024 * 1024)).toFixed(2);
}

function infoFormatCompactUsers(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

function infoGetCodeMetrics() {
  if (
    _infoCodeMetricsCache &&
    Date.now() - _infoCodeMetricsCache.ts < 5 * 60 * 1000
  ) {
    return _infoCodeMetricsCache;
  }
  let files = 0;
  let lines = 0;
  try {
    const entries = fs.readdirSync(__dirname, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && /\.(js|cjs|mjs|ts)$/i.test(entry.name)) {
        files += 1;
        const content = fs.readFileSync(
          path.join(__dirname, entry.name),
          "utf8",
        );
        lines += content.split(/\r?\n/).length;
      }
    }
  } catch {}
  _infoCodeMetricsCache = { ts: Date.now(), files, lines };
  return _infoCodeMetricsCache;
}

function infoGetLavalinkNodes(client) {
  const raw = client?.shoukaku?.nodes;
  if (!raw) return [];
  if (typeof raw.values === "function") return Array.from(raw.values());
  if (Array.isArray(raw)) return raw;
  return [];
}

function infoGetInviteUrls(clientId) {
  const id = clientId || "0";
  return {
    admin: `https://discord.com/oauth2/authorize?client_id=${id}&permissions=8&scope=bot%20applications.commands`,
    required: `https://discord.com/oauth2/authorize?client_id=${id}&permissions=36703232&scope=bot%20applications.commands`,
  };
}

// ---------- REPORTBUG (.reportbug / .bug) ----------
async function handleReportBugCommand(message, args = []) {
  const desc = args.join(" ").trim();
  if (!desc) {
    return message.reply("Please provide a description of the bug!");
  }
  const rem = infoGetCooldownRemainingSec(message.author.id, "reportbug");
  if (rem > 0) {
    return message.reply(buildInfoCooldownPayload(rem));
  }
  infoSetCooldown(message.author.id, "reportbug");

  const record = {
    type: "bug",
    userId: message.author.id,
    username: message.author.tag,
    guildId: message.guild?.id || null,
    guildName: message.guild?.name || "DM",
    description: desc,
    createdAt: new Date().toISOString(),
  };
  infoAppendJsonRecord(INFO_REPORTS_FILE, record);

  const reportChannelId = process.env.BUG_REPORT_CHANNEL_ID;
  if (reportChannelId) {
    const ch = await message.client.channels
      .fetch(reportChannelId)
      .catch(() => null);
    if (ch?.isTextBased?.()) {
      await ch
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(0xed4245)
              .setTitle("🐞 New Bug Report")
              .setDescription(desc.slice(0, 4000))
              .addFields(
                {
                  name: "Reporter",
                  value: `${message.author.tag} (\`${message.author.id}\`)`,
                  inline: true,
                },
                { name: "Server", value: `${record.guildName}`, inline: true },
              )
              .setTimestamp(),
          ],
        })
        .catch(() => null);
    }
  }

  return message.reply(
    "Thank you! Your bug report has been sent to our development team.",
  );
}

// ---------- REPORTUSER (.reportuser / .report) ----------
async function handleReportUserCommand(message, args = []) {
  const target =
    message.mentions.users.first() ||
    (args[0]
      ? await message.client.users
          .fetch(args[0].replace(/[<@!>]/g, ""))
          .catch(() => null)
      : null);
  const reason = target
    ? args.slice(1).join(" ").trim()
    : args.join(" ").trim();
  if (!target || !reason) {
    const prefix = getActivePrefix(message.guild?.id);
    return message.reply(
      `Please mention a user and provide a reason! Usage: \`${prefix}reportuser @user <reason>\``,
    );
  }
  const rem = infoGetCooldownRemainingSec(message.author.id, "reportuser");
  if (rem > 0) {
    return message.reply(buildInfoCooldownPayload(rem));
  }
  infoSetCooldown(message.author.id, "reportuser");

  const record = {
    type: "user",
    reporterId: message.author.id,
    reporterTag: message.author.tag,
    reportedId: target.id,
    reportedTag: target.tag,
    guildId: message.guild?.id || null,
    guildName: message.guild?.name || "DM",
    reason,
    createdAt: new Date().toISOString(),
  };
  infoAppendJsonRecord(INFO_REPORTS_FILE, record);

  const reportChannelId = process.env.REPORT_CHANNEL_ID;
  if (reportChannelId) {
    const ch = await message.client.channels
      .fetch(reportChannelId)
      .catch(() => null);
    if (ch?.isTextBased?.()) {
      await ch
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(0xf05a28)
              .setTitle("🚨 New User Report")
              .setDescription(reason.slice(0, 4000))
              .addFields(
                {
                  name: "Reported User",
                  value: `${target.tag} (\`${target.id}\`)`,
                  inline: true,
                },
                {
                  name: "Reporter",
                  value: `${message.author.tag} (\`${message.author.id}\`)`,
                  inline: true,
                },
                { name: "Server", value: `${record.guildName}`, inline: true },
              )
              .setTimestamp(),
          ],
        })
        .catch(() => null);
    }
  }

  return message.reply(
    "Thank you! Your report has been sent to our safety team.",
  );
}

// ---------- SUGGEST (.suggest) ----------
async function handleSuggestCommand(message, args = []) {
  const idea = args.join(" ").trim();
  if (!idea) {
    return message.reply("Please provide a suggestion for the bot!");
  }
  const rem = infoGetCooldownRemainingSec(message.author.id, "suggest");
  if (rem > 0) {
    return message.reply(buildInfoCooldownPayload(rem));
  }
  infoSetCooldown(message.author.id, "suggest");

  const record = {
    userId: message.author.id,
    username: message.author.tag,
    guildId: message.guild?.id || null,
    guildName: message.guild?.name || "DM",
    suggestion: idea,
    createdAt: new Date().toISOString(),
  };
  infoAppendJsonRecord(INFO_SUGGESTIONS_FILE, record);

  const sugChannelId = process.env.SUGGESTION_CHANNEL_ID;
  if (sugChannelId) {
    const ch = await message.client.channels
      .fetch(sugChannelId)
      .catch(() => null);
    if (ch?.isTextBased?.()) {
      await ch
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(0x5865f2)
              .setTitle("💡 New Suggestion")
              .setDescription(idea.slice(0, 4000))
              .addFields(
                {
                  name: "From",
                  value: `${message.author.tag} (\`${message.author.id}\`)`,
                  inline: true,
                },
                { name: "Server", value: `${record.guildName}`, inline: true },
              )
              .setTimestamp(),
          ],
        })
        .catch(() => null);
    }
  }

  return message.reply("Thank you! Your suggestion has been submitted.");
}

// ---------- INVITE (.invite / .inv / .add) ----------
async function handleInviteCommand(message) {
  const urls = infoGetInviteUrls(message.client.user?.id);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Admin Perms")
      .setStyle(ButtonStyle.Link)
      .setURL(urls.admin),
    new ButtonBuilder()
      .setLabel("Required Perms")
      .setStyle(ButtonStyle.Link)
      .setURL(urls.required),
  );
  return message.reply({
    content: `${INFO_ROBOT_EMOJI} | Invite Zenith to your server!`,
    components: [row],
  });
}

// ---------- LAVALINK (.lavalink / .node / .lavainfo) ----------
async function handleLavalinkCommand(message) {
  const nodes = infoGetLavalinkNodes(message.client);
  const embed = new EmbedBuilder()
    .setColor(0xf17c67)
    .setTitle(`${INFO_LAVALINK_EMOJI} Lavalink Node Information`)
    .setTimestamp();

  if (nodes.length === 0) {
    embed
      .setDescription(
        `**Zenith Lavalink**\n• Connected: ${INFO_CROSS_EMOJI}\n• Status: No Lavalink nodes are currently registered.`,
      )
      .setFooter({ text: "Total Nodes: 0" });
    return message.reply({ embeds: [embed] });
  }

  const lines = [];
  for (const node of nodes) {
    const isConnected = isShoukakuNodeConnected(node);
    const stats = node.stats || {};
    const uptimeMs = Number(stats.uptime) || 0;
    const uptimeUnix = Math.floor((Date.now() - uptimeMs) / 1000);
    const playingPlayers = Number(stats.playingPlayers) || 0;
    const totalPlayers = Number(stats.players) || 0;
    const mem = stats.memory || {};
    const usedMB = infoFormatBytesMB(mem.used);
    const freeMB = infoFormatBytesMB(mem.free);
    const allocMB = infoFormatBytesMB(mem.allocated);
    const cpuLoad =
      typeof stats.cpu?.lavalinkLoad === "number"
        ? (stats.cpu.lavalinkLoad * 100).toFixed(2)
        : typeof stats.cpu?.systemLoad === "number"
          ? (stats.cpu.systemLoad * 100).toFixed(2)
          : "0.00";

    lines.push(
      [
        `**${node.name || "Zenith Lavalink"}**`,
        `• Connected: ${isConnected ? INFO_CHECK_EMOJI : INFO_CROSS_EMOJI}`,
        `• Uptime: ${uptimeMs > 0 ? `<t:${uptimeUnix}:R>` : "N/A"}`,
        `• Players: ${playingPlayers}/${totalPlayers}`,
        `• Memory: ${usedMB}MB used / ${freeMB}MB free / ${allocMB}MB allocated`,
        `• CPU Load: ${cpuLoad}%`,
      ].join("\n"),
    );
  }

  embed
    .setDescription(lines.join("\n\n"))
    .setFooter({ text: `Total Nodes: ${nodes.length}` });

  return message.reply({ embeds: [embed] });
}

// ---------- MEMBERCOUNT (.membercount / .members / .mc) ----------
async function handleMemberCountCommand(message) {
  if (!message.guild) {
    return message.reply("This command can only be used inside a server.");
  }
  const guild = message.guild;
  const cached = guild.members.cache;
  const total = guild.memberCount || cached.size;
  const bots = cached.filter((m) => m.user.bot).size;
  const humans = Math.max(0, total - bots);
  const icon = guild.iconURL({ extension: "png", size: 256 });

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${INFO_USER_EMOJI} ${guild.name} Member Count`)
    .setDescription(
      `**Total Members:** ${total}\n**Humans:** ${humans}\n**Bots:** ${bots}`,
    )
    .setTimestamp();
  if (icon) embed.setThumbnail(icon);

  return message.reply({ embeds: [embed] });
}

// ---------- PING (.ping / .latency / .pong) ----------
function buildPingButtons(msgMs, apiMs, dbMs) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(
        `info_ping_show:${msgMs.toFixed(2)}:${apiMs}:${dbMs.toFixed(2)}`,
      )
      .setLabel("Show Ping")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("info_ping_refresh")
      .setLabel("Refresh Ping")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("info_ping_close")
      .setLabel("Close")
      .setStyle(ButtonStyle.Danger),
  );
}

function buildPingPayload(msgMs, apiMs, dbMs, includeButtons = true) {
  const resultsBlock = [
    "**Current Ping Results:**",
    `Message: **${msgMs.toFixed(2)}ms** (${infoRatePing(msgMs)})`,
    `API: **${apiMs}ms** (${infoRatePing(apiMs)})`,
    `Database: **${dbMs.toFixed(2)}ms** (${infoRatePing(dbMs)})`,
  ].join("\n");
  const row = includeButtons ? buildPingButtons(msgMs, apiMs, dbMs) : null;

  if (HAS_INFO_V2) {
    const container = buildInfoContainer(
      0xf05a28,
      ["**Zenith**", "---", resultsBlock],
      row,
    );
    return {
      flags: MessageFlags.IsComponentsV2,
      components: [container],
    };
  }

  const embed = new EmbedBuilder()
    .setColor(0xf05a28)
    .setDescription(`**Zenith**\n\n${resultsBlock}`);
  return {
    embeds: [embed],
    components: row ? [row] : [],
  };
}

async function handlePingCommand(message) {
  const start = process.hrtime.bigint();
  const dbMs = infoMeasureDbPing();
  const apiMs = Math.max(0, Math.round(message.client.ws.ping || 0));
  const sent = await message.reply(buildPingPayload(0, apiMs, dbMs, false));
  const msgMs = Math.max(0.01, Number(process.hrtime.bigint() - start) / 1e6);
  infoRecordPing(msgMs, apiMs, dbMs);
  await sent.edit(buildPingPayload(msgMs, apiMs, dbMs, true)).catch(() => null);
}

// ---------- SHARD (.shard / .shards / .shardinfo / .shardstats) ----------
function getShardHealthLabel(pingMs) {
  if (pingMs < 80) return "🟢 Excellent";
  if (pingMs < 180) return "🟡 Good";
  return "🔴 Slow";
}

function buildShardOverviewPayload(client) {
  const totalShards = client.shard?.count || 1;
  const currentShardId = client.shard?.ids?.[0] ?? 0;
  const guilds = client.guilds.cache;
  const totalGuilds = guilds.size;
  const totalUsers = guilds.reduce((sum, g) => sum + (g.memberCount || 0), 0);
  const pingMs = Math.max(0, Math.round(client.ws.ping || 0));
  const isReady = client.isReady();
  const statusText = isReady ? "🟢 Ready" : "🟡 Connecting";

  const embed = new EmbedBuilder()
    .setColor(0x00e639)
    .setTitle("🔰 Shard Information Overview")
    .setDescription(
      [
        "📈 **General Statistics**",
        `• Total Shards: **${totalShards}**`,
        `• Ready Shards: **${isReady ? totalShards : 0}/${totalShards}** (${isReady ? 100 : 0}%)`,
        `• Total Guilds: **${totalGuilds}**`,
        `• Total Users: **${infoFormatCompactUsers(totalUsers)}**`,
        `• Average Ping: **${pingMs}ms**`,
        `• Health Status: ${getShardHealthLabel(pingMs)}`,
        "",
        "🌐 **Shard Details**",
        `**Shard ${currentShardId}** ${statusText} | **${totalGuilds}** guilds | **${infoFormatCompactUsers(totalUsers)}** users | **${pingMs}ms**`,
      ].join("\n"),
    )
    .setFooter({
      text: "Use buttons below to view detailed information • Cluster: Unknown",
    })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("info_shard_overview")
      .setLabel("Overview")
      .setEmoji("📈")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`info_shard_detail:${currentShardId}`)
      .setLabel("Detailed View")
      .setEmoji("🔍")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("info_shard_refresh:overview:0")
      .setLabel("Refresh")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Success),
  );

  return { embeds: [embed], components: [row] };
}

function buildShardDetailPayload(client, shardIndex = 0) {
  const totalShards = client.shard?.count || 1;
  const idx = Math.max(0, Math.min(totalShards - 1, Number(shardIndex) || 0));
  const guilds = client.guilds.cache;
  const totalGuilds = guilds.size;
  const totalUsers = guilds.reduce((sum, g) => sum + (g.memberCount || 0), 0);
  const textChannels = client.channels.cache.filter(
    (c) =>
      c.type === ChannelType.GuildText ||
      c.type === ChannelType.GuildAnnouncement ||
      c.type === ChannelType.GuildForum,
  ).size;
  const voiceChannels = client.channels.cache.filter(
    (c) =>
      c.type === ChannelType.GuildVoice ||
      c.type === ChannelType.GuildStageVoice,
  ).size;
  const totalChannels = textChannels + voiceChannels;
  const pingMs = Math.max(0, Math.round(client.ws.ping || 0));
  const lastPingUnix = Math.floor(Date.now() / 1000);
  const topGuilds = Array.from(guilds.values())
    .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0))
    .slice(0, 5);
  const topLines =
    topGuilds.length > 0
      ? topGuilds.map(
          (g, i) =>
            `${i + 1}. **${g.name}** - ${infoFormatCompactUsers(g.memberCount || 0)} members`,
        )
      : ["No guilds available."];

  const embed = new EmbedBuilder()
    .setColor(0x00e639)
    .setTitle(`🔰 Shard ${idx} - Detailed Information`)
    .setDescription(
      [
        "📈 **Shard Status**",
        `• Status: ${client.isReady() ? "🟢 Ready" : "🟡 Connecting"}`,
        `• Ping: **${pingMs}ms**`,
        `• Sequence: **N/A**`,
        `• Session ID: **N/A**`,
        `• Last Ping: <t:${lastPingUnix}:R>`,
        "📈 **Statistics**",
        `• Guilds: **${totalGuilds}**`,
        `• Total Users: **${infoFormatCompactUsers(totalUsers)}**`,
        `• Text Channels: **${textChannels}**`,
        `• Voice Channels: **${voiceChannels}**`,
        `• Total Channels: **${totalChannels}**`,
        "🏆 **Top Guilds**",
        ...topLines,
      ].join("\n"),
    )
    .setFooter({
      text: `Shard ${idx}/${totalShards - 1} • Click buttons to navigate`,
    })
    .setTimestamp();

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("info_shard_overview")
      .setLabel("Overview")
      .setEmoji("📈")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`info_shard_detail_current:${idx}`)
      .setLabel("Detailed View")
      .setEmoji("🔍")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`info_shard_refresh:detail:${idx}`)
      .setLabel("Refresh")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Success),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`info_shard_prev:${Math.max(0, idx - 1)}`)
      .setLabel("Previous Shard")
      .setEmoji("⬅️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(idx <= 0),
    new ButtonBuilder()
      .setCustomId(`info_shard_next:${Math.min(totalShards - 1, idx + 1)}`)
      .setLabel("Next Shard")
      .setEmoji("➡️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(idx >= totalShards - 1),
    new ButtonBuilder()
      .setCustomId("info_shard_jump")
      .setLabel("Jump to Shard")
      .setEmoji("🎯")
      .setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row1, row2] };
}

async function handleShardCommand(message) {
  return message.reply(buildShardOverviewPayload(message.client));
}

// ---------- BOTINFO (.botinfo / .info / .about / .stats) ----------
function buildBotInfoButtons(activeTab = "stats") {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("info_botinfo_tab:stats")
      .setLabel("Stats")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(activeTab === "stats"),
    new ButtonBuilder()
      .setCustomId("info_botinfo_tab:team")
      .setLabel("Team")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(activeTab === "team"),
    new ButtonBuilder()
      .setCustomId("info_botinfo_tab:links")
      .setLabel("Links")
      .setStyle(ButtonStyle.Success)
      .setDisabled(activeTab === "links"),
  );
}

function buildBotInfoPayload(client, tab = "stats") {
  const safeTab = ["stats", "team", "links"].includes(tab) ? tab : "stats";
  const urls = infoGetInviteUrls(client.user?.id);
  const buttons = buildBotInfoButtons(safeTab);

  if (safeTab === "team") {
    const ownerTag = process.env.BOT_OWNER_TAG || "ItsZNGamer";
    const blocks = [
      `### ${INFO_BOT_EMOJI} Zenith Team Credits`,
      "---",
      `**Lead Developer & Creator**\n├ ${ownerTag}`,
      "---",
      `**Owners & Management**\n├ ${ownerTag}\n└ Team Zenith`,
    ];
    if (HAS_INFO_V2) {
      return {
        flags: MessageFlags.IsComponentsV2,
        components: [buildInfoContainer(null, blocks, buttons)],
      };
    }
    return {
      embeds: [
        new EmbedBuilder()
          .setColor(0x2b2d31)
          .setDescription(blocks.filter((b) => b !== "---").join("\n\n")),
      ],
      components: [buttons],
    };
  }

  if (safeTab === "links") {
    const dashboardUrl =
      process.env.DASHBOARD_API_URL || "http://localhost:3000";
    const supportUrl = process.env.SUPPORT_SERVER_URL || urls.admin;
    const blocks = [
      `### ${INFO_BOT_EMOJI} Useful Connections`,
      "---",
      `**Get Started**\n├ [Invite Zenith to Server](${urls.admin})\n└ [Official Website](${dashboardUrl})`,
      "---",
      `**Support & Community**\n└ [Join Support Guild](${supportUrl})`,
    ];
    if (HAS_INFO_V2) {
      return {
        flags: MessageFlags.IsComponentsV2,
        components: [buildInfoContainer(null, blocks, buttons)],
      };
    }
    return {
      embeds: [
        new EmbedBuilder()
          .setColor(0x2b2d31)
          .setDescription(blocks.filter((b) => b !== "---").join("\n\n")),
      ],
      components: [buttons],
    };
  }

  const guilds = client.guilds.cache;
  const totalGuilds = guilds.size;
  const totalUsers = guilds.reduce((sum, g) => sum + (g.memberCount || 0), 0);
  const textChannels = client.channels.cache.filter(
    (c) =>
      c.type === ChannelType.GuildText ||
      c.type === ChannelType.GuildAnnouncement ||
      c.type === ChannelType.GuildForum,
  ).size;
  const voiceChannels = client.channels.cache.filter(
    (c) =>
      c.type === ChannelType.GuildVoice ||
      c.type === ChannelType.GuildStageVoice,
  ).size;
  const totalChannels = textChannels + voiceChannels;
  const totalShards = client.shard?.count || 1;
  const pingMs = Math.max(0, Math.round(client.ws.ping || 0));
  const botStartUnix = Math.floor((Date.now() - (client.uptime || 0)) / 1000);
  const sysUptimeMins = Math.floor((infoOs.uptime() || 0) / 60);
  const usedMemMB = infoFormatBytesMB(process.memoryUsage().rss);
  const totalMemGB = infoFormatBytesGB(infoOs.totalmem());
  const cpuModel = infoOs.cpus()?.[0]?.model?.trim() || "Unknown CPU";
  const metrics = infoGetCodeMetrics();
  const createdUnix = client.user?.createdTimestamp
    ? Math.floor(client.user.createdTimestamp / 1000)
    : botStartUnix;

  const blocks = [
    `### ${INFO_BOT_EMOJI} Zenith Stats`,
    "---",
    [
      "**Discord Statistics**",
      `├ Servers: **${totalGuilds}** • Users: **${infoFormatCompactUsers(totalUsers).toLowerCase()}**`,
      `├ Total Channels: **${totalChannels}** (Text: **${textChannels}** • Voice: **${voiceChannels}**)`,
      `└ Active Shards: **${totalShards}** • Client Latency: **${pingMs}ms**`,
    ].join("\n"),
    "---",
    [
      "**Performance & Engine**",
      `├ Uptime: <t:${botStartUnix}:R> (System: **${sysUptimeMins} mins**)`,
      `├ Memory: **${usedMemMB} MB / ${totalMemGB} GB**`,
      `├ CPU: **${cpuModel}**`,
      `└ Runtime: Node.js **${process.version}** • Discord.js **v${INFO_DJS_VERSION}**`,
    ].join("\n"),
    "---",
    [
      "**Source Code Metrics**",
      `├ Total Code Files: **${metrics.files}** • Total Lines: **${metrics.lines.toLocaleString("en-US")}**`,
      `├ Commands: **${Object.keys(COMMAND_HANDLERS).length}** • Categories: **${HELP_CATEGORIES.length}**`,
      `└ Bot Created: <t:${createdUnix}:R>`,
    ].join("\n"),
  ];

  if (HAS_INFO_V2) {
    return {
      flags: MessageFlags.IsComponentsV2,
      components: [buildInfoContainer(null, blocks, buttons)],
    };
  }
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x2b2d31)
        .setDescription(blocks.filter((b) => b !== "---").join("\n\n")),
    ],
    components: [buttons],
  };
}

async function handleBotInfoCommand(message) {
  return message.reply(buildBotInfoPayload(message.client, "stats"));
}

// ---------- UPTIME (.uptime / .up / .online) ----------
async function handleUptimeCommand(message) {
  const botStartUnix = Math.floor(
    (Date.now() - (message.client.uptime || 0)) / 1000,
  );
  const nodes = infoGetLavalinkNodes(message.client);
  const onlineNodes = nodes.filter((n) => isShoukakuNodeConnected(n));
  const primaryNode = onlineNodes[0] || nodes[0] || null;
  const llUptimeMs = Number(primaryNode?.stats?.uptime) || 0;
  const llUptimeText =
    llUptimeMs > 0
      ? `<t:${Math.floor((Date.now() - llUptimeMs) / 1000)}:R>`
      : "Offline";

  const embed = new EmbedBuilder()
    .setColor(0xf17c67)
    .setTitle("Zenith & Lavalink Uptime Info")
    .setDescription(
      [
        `${INFO_UPTIME_EMOJI} Zenith Uptime: <t:${botStartUnix}:R>`,
        `${INFO_UPTIME_EMOJI} Lavalink Uptime: ${llUptimeText}`,
        "",
        `${INFO_LAVALINK_EMOJI} Lavalink Nodes: **${onlineNodes.length}/${nodes.length}** online`,
      ].join("\n"),
    )
    .setFooter({ text: "Made with ❤️ by Team Zenith" })
    .setTimestamp();

  return message.reply({ embeds: [embed] });
}

// ---------- INFORMATION INTERACTION HANDLER ----------
async function handleInfoInteraction(interaction) {
  const id = String(interaction.customId || "");
  if (!id.startsWith("info_")) return false;

  if (interaction.isModalSubmit() && id === "info_shard_jump_modal") {
    const raw = interaction.fields.getTextInputValue("shard_id_input").trim();
    const totalShards = interaction.client.shard?.count || 1;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed >= totalShards) {
      await interaction.reply({
        content: `Invalid shard ID! Please enter a number between **0** and **${totalShards - 1}**.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    await interaction.update(
      buildShardDetailPayload(interaction.client, parsed),
    );
    return true;
  }

  if (!interaction.isButton()) return false;

  if (id.startsWith("info_ping_show:")) {
    const [, msgStr, apiStr, dbStr] = id.split(":");
    const msgMs = Number(msgStr) || 0;
    const apiMs = Number(apiStr) || 0;
    const dbMs = Number(dbStr) || 0;
    const avg = infoGetPingAverages();
    const lines = [
      "**Detailed Latency Information:**",
      `Message: **${msgMs.toFixed(2)}ms** (${infoRatePing(msgMs)})`,
      `API: **${apiMs}ms** (${infoRatePing(apiMs)})`,
      `Database: **${dbMs.toFixed(2)}ms** (${infoRatePing(dbMs)})`,
      "",
      "**Recent Averages (1hr):**",
      `Avg Message: **${avg.avgMsg.toFixed(2)}ms**`,
      `Avg API: **${avg.avgApi.toFixed(2)}ms**`,
      `Avg Database: **${avg.avgDb.toFixed(2)}ms**`,
      `Pings Recorded: **${avg.count}**`,
    ];
    await interaction.reply({
      content: lines.join("\n"),
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (id === "info_ping_refresh") {
    const dbMs = infoMeasureDbPing();
    const apiMs = Math.max(0, Math.round(interaction.client.ws.ping || 0));
    const msgMs = Math.max(
      0.01,
      Math.abs(Date.now() - interaction.createdTimestamp),
    );
    infoRecordPing(msgMs, apiMs, dbMs);
    await interaction.update(buildPingPayload(msgMs, apiMs, dbMs, true));
    return true;
  }

  if (id === "info_ping_close") {
    await interaction.deferUpdate().catch(() => null);
    await interaction.message.delete().catch(() => null);
    return true;
  }

  if (id === "info_shard_overview") {
    await interaction.update(buildShardOverviewPayload(interaction.client));
    return true;
  }

  if (
    id.startsWith("info_shard_detail:") ||
    id.startsWith("info_shard_detail_current:") ||
    id.startsWith("info_shard_prev:") ||
    id.startsWith("info_shard_next:")
  ) {
    const idx = Number(id.split(":")[1]) || 0;
    await interaction.update(buildShardDetailPayload(interaction.client, idx));
    return true;
  }

  if (id.startsWith("info_shard_refresh:")) {
    const [, view, idxStr] = id.split(":");
    if (view === "detail") {
      await interaction.update(
        buildShardDetailPayload(interaction.client, Number(idxStr) || 0),
      );
    } else {
      await interaction.update(buildShardOverviewPayload(interaction.client));
    }
    return true;
  }

  if (id === "info_shard_jump") {
    const totalShards = interaction.client.shard?.count || 1;
    const modal = new InfoModalBuilder()
      .setCustomId("info_shard_jump_modal")
      .setTitle("Jump to Shard");
    const input = new InfoTextInputBuilder()
      .setCustomId("shard_id_input")
      .setLabel(`Enter Shard ID (0 - ${totalShards - 1})`)
      .setStyle(InfoTextInputStyle.Short)
      .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    await interaction.showModal(modal);
    return true;
  }

  if (id.startsWith("info_botinfo_tab:")) {
    const tab = id.split(":")[1] || "stats";
    await interaction.update(buildBotInfoPayload(interaction.client, tab));
    return true;
  }

  return false;
}

async function handleCommandDeffins(message, command, args = []) {
  const key = String(command || "").toLowerCase();
  if (
    SPOTIFY_COMMANDS.has(key) ||
    (key === "spotify" &&
      SPOTIFY_SUBCOMMANDS.has(String(args[0] || "").toLowerCase()))
  ) {
    await sendSpotifyDisabledEmbed(message);
    return true;
  }
  const mappedFilter = FILTER_ALIASES[key] || key;
  if (
    mappedFilter === "filter" ||
    mappedFilter === "clearfilters" ||
    Object.prototype.hasOwnProperty.call(AUDIO_FILTERS, mappedFilter)
  ) {
    await handleFilterCommand(message, mappedFilter, args);
    return true;
  }
  const handler = COMMAND_HANDLERS[key];
  if (!handler) return false;
  await handler(message, args);
  return true;
}

// ==========================================
// BLACKJACK DUEL (Canvas + Economy)
// ==========================================

const BJ_SUITS = ["♠", "♥", "♦", "♣"];
const BJ_RANKS = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];
const BJ_CHALLENGE_TIMEOUT_MS = 2 * 60 * 1000;
const BJ_ACTIVE_TIMEOUT_MS = 5 * 60 * 1000;

const blackjackGames = new Map();

function bjCreateDeck() {
  const deck = [];
  for (const suit of BJ_SUITS) {
    for (const rank of BJ_RANKS) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function bjCalculateScore(hand) {
  let score = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === "A") {
      score += 11;
      aces += 1;
    } else if (card.rank === "J" || card.rank === "Q" || card.rank === "K") {
      score += 10;
    } else {
      score += Number(card.rank) || 0;
    }
  }
  while (score > 21 && aces > 0) {
    score -= 10;
    aces -= 1;
  }
  return score;
}

function bjRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function bjDrawCard(ctx, x, y, w, h, card) {
  const isRed = card.suit === "♥" || card.suit === "♦";
  const color = isRed ? "#e11d2e" : "#111111";

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;

  bjRoundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  ctx.save();
  bjRoundRect(ctx, x, y, w, h, 10);
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = `bold ${Math.max(16, Math.round(w * 0.25))}px Sans`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(card.rank, x + 8, y + 7);

  ctx.font = `${Math.max(24, Math.round(w * 0.42))}px Sans`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(card.suit, x + w / 2, y + h / 2 + 1);

  ctx.font = `bold ${Math.max(16, Math.round(w * 0.25))}px Sans`;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText(card.rank, x + w - 8, y + h - 7);
  ctx.restore();
}

function renderBlackjackTableCard(game, options = {}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const width = 700;
  const height = 520;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const pad = 10;
  const bgGrad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    40,
    width / 2,
    height / 2,
    width * 0.65,
  );
  bgGrad.addColorStop(0, "#13522b");
  bgGrad.addColorStop(0.55, "#093018");
  bgGrad.addColorStop(1, "#051b0d");

  bjRoundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 10);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.strokeStyle = "#6a4d1e";
  ctx.lineWidth = 6;
  bjRoundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 10);
  ctx.stroke();

  const p1Score = bjCalculateScore(game.p1.hand);
  const p2Score = bjCalculateScore(game.p2.hand);
  const statusText =
    options.centerText ||
    (game.status === "finished" ? "Game Over!" : "Game in Progress...");

  const p1Active =
    game.status === "finished"
      ? options.winnerId === game.p1.id
      : game.turn === game.p1.id;
  const p2Active =
    game.status === "finished"
      ? options.winnerId === game.p2.id
      : game.turn === game.p2.id;

  const leftX = 48;
  const topLabelY = 58;
  const topCardY = 92;
  const bottomLabelY = 312;
  const bottomCardY = 346;

  // Player 1 label
  ctx.font = "bold 24px Sans";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = p1Active ? "#22ff22" : "#ffffff";
  ctx.fillText(`${game.p1.username}'s Hand (${p1Score})`, leftX, topLabelY);

  // Player 1 cards
  const drawHand = (hand, startY) => {
    const maxWidth = width - leftX * 2;
    const baseW = 78;
    const baseH = 114;
    const gap = 12;
    const count = hand.length;
    const needed = count * baseW + Math.max(0, count - 1) * gap;
    const stepX =
      needed <= maxWidth
        ? baseW + gap
        : Math.max(36, Math.floor((maxWidth - baseW) / Math.max(1, count - 1)));
    hand.forEach((card, idx) => {
      bjDrawCard(ctx, leftX + idx * stepX, startY, baseW, baseH, card);
    });
  };
  drawHand(game.p1.hand, topCardY);

  // Center status
  ctx.font = "bold 30px Sans";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(statusText, width / 2, height / 2);

  // Player 2 label
  ctx.font = "bold 24px Sans";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = p2Active ? "#22ff22" : "#ffffff";
  ctx.fillText(`${game.p2.username}'s Hand (${p2Score})`, leftX, bottomLabelY);

  // Player 2 cards
  drawHand(game.p2.hand, bottomCardY);

  return canvas.toBuffer("image/png");
}

function bjBuildInviteRow(gameId, bet) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`bj_accept:${gameId}`)
      .setLabel(`Accept (${formatExact(bet)})`)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`bj_deny:${gameId}`)
      .setLabel("Deny")
      .setStyle(ButtonStyle.Danger),
  );
}

function bjBuildActionRow(gameId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`bj_hit:${gameId}`)
      .setLabel("Hit")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`bj_stand:${gameId}`)
      .setLabel("Stand")
      .setStyle(ButtonStyle.Secondary),
  );
}

function bjClearTimer(game) {
  if (game && game.timer) {
    clearTimeout(game.timer);
    game.timer = null;
  }
}

function bjScheduleActiveTimeout(game, messageRef) {
  bjClearTimer(game);
  game.timer = setTimeout(async () => {
    const current = blackjackGames.get(game.id);
    if (!current || current.status !== "active") return;
    current.status = "finished";
    blackjackGames.delete(current.id);
    addBalance(current.p1.id, current.bet);
    addBalance(current.p2.id, current.bet);
    if (messageRef && typeof messageRef.edit === "function") {
      await messageRef
        .edit({
          content:
            "⏰ Blackjack Duel timed out due to inactivity. Bets refunded!",
          components: [],
        })
        .catch(() => {});
    }
  }, BJ_ACTIVE_TIMEOUT_MS);
}

function bjParseBet(rawArg, userId) {
  const raw = String(rawArg || "")
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/^\$/, "");
  if (!raw) return null;
  if (raw === "all" || raw === "max") {
    const bal = getBalance(userId);
    return bal > 0 ? bal : null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
}

async function handleBlackjackCommand(message, args) {
  const betArg = args[0];
  const bet = bjParseBet(betArg, message.author.id);
  const opponent = message.mentions?.users?.first() || null;

  if (!bet || bet < 100) {
    return message.reply("Minimum stake is **$100**!");
  }
  if (!opponent) {
    return message.reply("Mention someone to play with!");
  }
  if (opponent.bot) {
    return message.reply("Bots don't have money!");
  }
  if (opponent.id === message.author.id) {
    return message.reply("You can't challenge yourself!");
  }

  const challengerBal = getBalance(message.author.id);
  if (challengerBal < bet) {
    return message.reply(
      `You don't have enough money! Your balance: **${formatExact(challengerBal)}**`,
    );
  }

  const opponentBal = getBalance(opponent.id);
  if (opponentBal < bet) {
    return message.reply(`**${opponent.username}** doesn't have enough money!`);
  }

  const gameId = crypto.randomBytes(6).toString("hex");
  const game = {
    id: gameId,
    bet,
    pot: bet * 2,
    status: "pending",
    deck: [],
    turn: message.author.id,
    p1: {
      id: message.author.id,
      username: message.author.username,
      hand: [],
      stood: false,
    },
    p2: {
      id: opponent.id,
      username: opponent.username,
      hand: [],
      stood: false,
    },
    timer: null,
  };

  blackjackGames.set(gameId, game);

  const inviteMsg = await message.reply({
    content: `<@${opponent.id}>, **${message.author.username}** challenged you to a **${formatExact(bet)} Blackjack duel**!`,
    components: [bjBuildInviteRow(gameId, bet)],
  });

  game.timer = setTimeout(async () => {
    const current = blackjackGames.get(gameId);
    if (!current || current.status !== "pending") return;
    current.status = "finished";
    blackjackGames.delete(gameId);
    await inviteMsg
      .edit({
        content: `⏰ Blackjack challenge from **${game.p1.username}** expired.`,
        components: [],
      })
      .catch(() => {});
  }, BJ_CHALLENGE_TIMEOUT_MS);

  return inviteMsg;
}

async function bjFinishGame(interaction, game, winner, loser, isTie = false) {
  bjClearTimer(game);
  game.status = "finished";
  blackjackGames.delete(game.id);

  let content;
  let winnerId = null;

  if (isTie) {
    addBalance(game.p1.id, game.bet);
    addBalance(game.p2.id, game.bet);
    const s1 = bjCalculateScore(game.p1.hand);
    const s2 = bjCalculateScore(game.p2.hand);
    content = `🤝 **It's a Tie!** (${s1} vs ${s2})\n💰 Bets refunded!`;
  } else {
    addBalance(winner.id, game.pot);
    winnerId = winner.id;
    const winScore = bjCalculateScore(winner.hand);
    const loseScore = bjCalculateScore(loser.hand);
    content = `🏆 **${winner.username} Wins!** (${winScore} vs ${loseScore})\n💰 **${winner.username}** **won ${formatExact(game.pot)}!**`;
  }

  const buffer = renderBlackjackTableCard(game, {
    centerText: "Game Over!",
    winnerId,
  });
  const file = new AttachmentBuilder(buffer, { name: "blackjack-duel.png" });

  await interaction.update({
    content,
    files: [file],
    components: [],
  });
}

async function handleBlackjackInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const cid = String(interaction.customId || "");
  if (
    !cid.startsWith("bj_accept:") &&
    !cid.startsWith("bj_deny:") &&
    !cid.startsWith("bj_hit:") &&
    !cid.startsWith("bj_stand:")
  ) {
    return false;
  }

  const [action, gameId] = cid.split(":");
  const game = blackjackGames.get(gameId);

  if (!game) {
    await interaction
      .reply({
        content: "This Blackjack game has already ended or expired.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  if (action === "bj_accept" || action === "bj_deny") {
    if (game.status !== "pending") {
      await interaction
        .reply({
          content: "This challenge is no longer pending.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }

    if (interaction.user.id !== game.p2.id) {
      await interaction
        .reply({
          content: `Only **${game.p2.username}** can respond to this challenge!`,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }

    if (action === "bj_deny") {
      bjClearTimer(game);
      game.status = "finished";
      blackjackGames.delete(game.id);
      await interaction.update({
        content: `❌ **${game.p2.username}** declined the Blackjack duel.`,
        components: [],
      });
      return true;
    }

    // Re-check balances & deduct atomically
    const p1Bal = getBalance(game.p1.id);
    const p2Bal = getBalance(game.p2.id);
    if (p1Bal < game.bet || p2Bal < game.bet) {
      bjClearTimer(game);
      game.status = "finished";
      blackjackGames.delete(game.id);
      await interaction.update({
        content:
          "❌ One of the players no longer has enough money for this bet.",
        components: [],
      });
      return true;
    }

    const r1 = removeBalance(game.p1.id, game.bet);
    if (!r1.ok) {
      bjClearTimer(game);
      game.status = "finished";
      blackjackGames.delete(game.id);
      await interaction.update({
        content: `❌ **${game.p1.username}** doesn't have enough money!`,
        components: [],
      });
      return true;
    }
    const r2 = removeBalance(game.p2.id, game.bet);
    if (!r2.ok) {
      addBalance(game.p1.id, game.bet);
      bjClearTimer(game);
      game.status = "finished";
      blackjackGames.delete(game.id);
      await interaction.update({
        content: `❌ **${game.p2.username}** doesn't have enough money!`,
        components: [],
      });
      return true;
    }

    game.status = "active";
    game.deck = bjCreateDeck();
    game.p1.hand = [game.deck.pop(), game.deck.pop()];
    game.p2.hand = [game.deck.pop(), game.deck.pop()];
    game.p1.stood = false;
    game.p2.stood = false;
    game.turn = game.p1.id;

    const p1Score = bjCalculateScore(game.p1.hand);
    const p2Score = bjCalculateScore(game.p2.hand);

    // Check immediate natural 21
    if (p1Score === 21 && p2Score === 21) {
      await bjFinishGame(interaction, game, null, null, true);
      return true;
    }
    if (p1Score === 21) {
      await bjFinishGame(interaction, game, game.p1, game.p2, false);
      return true;
    }
    if (p2Score === 21) {
      await bjFinishGame(interaction, game, game.p2, game.p1, false);
      return true;
    }

    const buffer = renderBlackjackTableCard(game);
    const file = new AttachmentBuilder(buffer, { name: "blackjack-duel.png" });
    await interaction.update({
      content: `**Blackjack Duel**\nIt's ${game.p1.username}'s turn!`,
      files: [file],
      components: [bjBuildActionRow(game.id)],
    });
    bjScheduleActiveTimeout(game, interaction.message);
    return true;
  }

  // Hit / Stand
  if (game.status !== "active") {
    await interaction
      .reply({
        content: "This Blackjack game is not active.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  const currentPlayer = game.turn === game.p1.id ? game.p1 : game.p2;
  const otherPlayer = game.turn === game.p1.id ? game.p2 : game.p1;

  if (interaction.user.id !== currentPlayer.id) {
    await interaction
      .reply({
        content: `It's **${currentPlayer.username}'s** turn!`,
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  if (action === "bj_hit") {
    if (game.deck.length === 0) game.deck = bjCreateDeck();
    currentPlayer.hand.push(game.deck.pop());
    const newScore = bjCalculateScore(currentPlayer.hand);

    if (newScore > 21) {
      await bjFinishGame(interaction, game, otherPlayer, currentPlayer, false);
      return true;
    }

    if (newScore === 21) {
      currentPlayer.stood = true;
      if (otherPlayer.stood) {
        const s1 = bjCalculateScore(game.p1.hand);
        const s2 = bjCalculateScore(game.p2.hand);
        if (s1 > s2)
          await bjFinishGame(interaction, game, game.p1, game.p2, false);
        else if (s2 > s1)
          await bjFinishGame(interaction, game, game.p2, game.p1, false);
        else await bjFinishGame(interaction, game, null, null, true);
        return true;
      }
      game.turn = otherPlayer.id;
    }
  } else if (action === "bj_stand") {
    currentPlayer.stood = true;
    if (otherPlayer.stood) {
      const s1 = bjCalculateScore(game.p1.hand);
      const s2 = bjCalculateScore(game.p2.hand);
      if (s1 > s2)
        await bjFinishGame(interaction, game, game.p1, game.p2, false);
      else if (s2 > s1)
        await bjFinishGame(interaction, game, game.p2, game.p1, false);
      else await bjFinishGame(interaction, game, null, null, true);
      return true;
    }
    game.turn = otherPlayer.id;
  }

  const nextTurnPlayer = game.turn === game.p1.id ? game.p1 : game.p2;
  const buffer = renderBlackjackTableCard(game);
  const file = new AttachmentBuilder(buffer, { name: "blackjack-duel.png" });

  await interaction.update({
    content: `**Blackjack Duel**\nIt's ${nextTurnPlayer.username}'s turn!`,
    files: [file],
    components: [bjBuildActionRow(game.id)],
  });
  bjScheduleActiveTimeout(game, interaction.message);
  return true;
}

// ==========================================
// SQUID GAME: GLASS BRIDGE (Canvas + Economy)
// ==========================================

const GB_MIN_BET = 100;
const GB_MAX_BET = 500;
const GB_TOTAL_STEPS = 5;
const GB_MULTIPLIERS = [0, 1.3, 1.6, 2.0, 2.5, 3.0];
const GB_TIMEOUT_MS = 2 * 60 * 1000;

const glassBridgeGames = new Map();

function gbClearTimer(game) {
  if (game && game.timer) {
    clearTimeout(game.timer);
    game.timer = null;
  }
}

function gbLerp(a, b, t) {
  return a + (b - a) * t;
}

async function renderGlassBridgeCard(game, options = {}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 860;
  const H = 640;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const revealAll = Boolean(options.revealAll);
  const died = Boolean(options.died);
  const won = Boolean(options.won);

  // Dark Squid Game arena backdrop
  ctx.fillStyle = "#08080a";
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const topY = 148;
  const botY = 556;
  const topHalfW = 78;
  const botHalfW = 310;
  const vanishY = 82;

  // Subtle ambient spotlight cones
  ctx.save();
  const leftBeam = ctx.createLinearGradient(0, 0, cx, H);
  leftBeam.addColorStop(0, "rgba(255, 255, 255, 0.045)");
  leftBeam.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = leftBeam;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(cx, H);
  ctx.lineTo(cx - 210, H);
  ctx.lineTo(0, 320);
  ctx.closePath();
  ctx.fill();

  const rightBeam = ctx.createLinearGradient(W, 0, cx, H);
  rightBeam.addColorStop(0, "rgba(255, 255, 255, 0.045)");
  rightBeam.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = rightBeam;
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(cx, H);
  ctx.lineTo(cx + 210, H);
  ctx.lineTo(W, 320);
  ctx.closePath();
  ctx.fill();

  // Faint radial perspective lines
  ctx.strokeStyle = "rgba(255, 165, 60, 0.045)";
  ctx.lineWidth = 1;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(cx, vanishY);
    ctx.lineTo(cx + i * 95, H);
    ctx.stroke();
  }
  ctx.restore();

  // Perspective Y coordinates for 5 rows (row 1 bottom -> row 5 top)
  // Using mild power curve for realistic depth
  const rowEdgeT = [];
  for (let i = 0; i <= GB_TOTAL_STEPS; i++) {
    const frac = i / GB_TOTAL_STEPS;
    rowEdgeT.push(Math.pow(frac, 1.32));
  }
  const getY = (t) => gbLerp(botY, topY, t);
  const getHalfW = (t) => gbLerp(botHalfW, topHalfW, t);

  // Side rails
  ctx.save();
  ctx.strokeStyle = "rgba(180, 190, 210, 0.18)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - botHalfW - 8, botY);
  ctx.lineTo(cx - topHalfW - 4, topY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + botHalfW + 8, botY);
  ctx.lineTo(cx + topHalfW + 4, topY);
  ctx.stroke();
  ctx.restore();

  // Center rail divider
  ctx.save();
  ctx.strokeStyle = "#22242a";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, botY);
  ctx.lineTo(cx, topY);
  ctx.stroke();
  ctx.restore();

  // Glowing golden lights along both outer rails
  const lightCount = 16;
  for (let i = 0; i <= lightCount; i++) {
    const t = Math.pow(i / lightCount, 1.35);
    const ly = getY(t);
    const lhw = getHalfW(t) + gbLerp(9, 4, t);
    const radius = gbLerp(6.5, 2.8, t);
    for (const lx of [cx - lhw, cx + lhw]) {
      const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius * 2.3);
      glow.addColorStop(0, "rgba(255, 235, 130, 0.95)");
      glow.addColorStop(0.35, "rgba(255, 195, 65, 0.55)");
      glow.addColorStop(1, "rgba(255, 180, 40, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, radius * 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff5b8";
      ctx.beginPath();
      ctx.arc(lx, ly, radius * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Track pane centers to place player avatar later
  const paneCenters = [];

  // Draw rows from top (5) to bottom (1)
  for (let r = GB_TOTAL_STEPS; r >= 1; r--) {
    const idx = r - 1;
    const tBot = rowEdgeT[idx] + (idx === 0 ? 0 : 0.008);
    const tTop = rowEdgeT[idx + 1] - 0.008;
    const yBot = getY(tBot);
    const yTop = getY(tTop);
    const hwBot = getHalfW(tBot);
    const hwTop = getHalfW(tTop);
    const gapBot = gbLerp(9, 4, tBot);
    const gapTop = gbLerp(9, 4, tTop);

    const safeSide = game.path[idx]; // 0 = left, 1 = right
    const stepRevealed = idx < game.position || revealAll;
    const isFailRow = died && idx === game.failedStep;

    for (let side = 0; side < 2; side++) {
      const isSafe = side === safeSide;
      const isFailedPane = isFailRow && side === game.failedSide;

      let x1b, x2b, x1t, x2t;
      if (side === 0) {
        x1b = cx - hwBot;
        x2b = cx - gapBot;
        x1t = cx - hwTop;
        x2t = cx - gapTop;
      } else {
        x1b = cx + gapBot;
        x2b = cx + hwBot;
        x1t = cx + gapTop;
        x2t = cx + hwTop;
      }

      ctx.beginPath();
      ctx.moveTo(x1t, yTop);
      ctx.lineTo(x2t, yTop);
      ctx.lineTo(x2b, yBot);
      ctx.lineTo(x1b, yBot);
      ctx.closePath();

      if (stepRevealed) {
        if (isSafe) {
          ctx.fillStyle = "rgba(18, 62, 22, 0.72)";
          ctx.strokeStyle = "#19b836";
          ctx.lineWidth = 2.2;
        } else if (isFailedPane) {
          ctx.fillStyle = "rgba(92, 16, 20, 0.85)";
          ctx.strokeStyle = "#ff3333";
          ctx.lineWidth = 2.8;
        } else {
          ctx.fillStyle = "rgba(58, 12, 16, 0.62)";
          ctx.strokeStyle = "#6e1b20";
          ctx.lineWidth = 1.6;
        }
      } else {
        ctx.fillStyle = "rgba(11, 31, 40, 0.72)";
        ctx.strokeStyle = "#0e586e";
        ctx.lineWidth = 1.8;
      }

      ctx.fill();
      ctx.stroke();

      // Subtle step number
      const pCx = (x1b + x2b + x1t + x2t) / 4;
      const pCy = (yBot + yTop) / 2;
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.font = `bold ${Math.round(gbLerp(24, 13, (tBot + tTop) / 2))}px Sans`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(r), pCx, pCy);

      if (!paneCenters[idx]) paneCenters[idx] = [];
      paneCenters[idx][side] = {
        x: pCx,
        y: pCy,
        r: gbLerp(23, 14, (tBot + tTop) / 2),
      };
    }
  }

  // Top FINISH LINE (3x) trapezoid
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - topHalfW - 10, topY - 46);
  ctx.lineTo(cx + topHalfW + 10, topY - 46);
  ctx.lineTo(cx + topHalfW + 2, topY);
  ctx.lineTo(cx - topHalfW - 2, topY);
  ctx.closePath();
  ctx.fillStyle = won ? "rgba(0, 120, 80, 0.85)" : "#06232e";
  ctx.fill();
  ctx.strokeStyle = won ? "#00ff7f" : "#00a6cc";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = won ? "#aaffcc" : "#00c8ff";
  ctx.font = "bold 17px Sans";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FINISH LINE (3x)", cx, topY - 23);
  ctx.restore();

  // Bottom STARTING PLATFORM trapezoid
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - botHalfW - 38, botY);
  ctx.lineTo(cx + botHalfW + 38, botY);
  ctx.lineTo(cx + botHalfW + 86, botY + 72);
  ctx.lineTo(cx - botHalfW - 86, botY + 72);
  ctx.closePath();
  ctx.fillStyle = "#042616";
  ctx.fill();
  ctx.strokeStyle = "#00994d";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#00e676";
  ctx.font = "bold 24px Sans";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("STARTING PLATFORM", cx, botY + 36);
  ctx.restore();

  // Draw player avatar
  let avX = cx;
  let avY = botY + 26;
  let avR = 25;

  if (won) {
    avX = cx;
    avY = topY - 23;
    avR = 18;
  } else if (
    died &&
    game.failedStep >= 0 &&
    paneCenters[game.failedStep]?.[game.failedSide]
  ) {
    const pc = paneCenters[game.failedStep][game.failedSide];
    avX = pc.x;
    avY = pc.y;
    avR = pc.r;
  } else if (game.position > 0 && paneCenters[game.position - 1]) {
    const chosenSide = game.choices[game.position - 1];
    const pc = paneCenters[game.position - 1][chosenSide];
    if (pc) {
      avX = pc.x;
      avY = pc.y;
      avR = pc.r;
    }
  }

  const avatarImg = await loadCanvasImageSafe(game.avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avX, avY, avR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, avX - avR, avY - avR, avR * 2, avR * 2);
  } else {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
  }
  if (died) {
    ctx.fillStyle = "rgba(180, 0, 0, 0.45)";
    ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(avX, avY, avR + 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = died ? "#ff3333" : "#00e676";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  return canvas.toBuffer("image/png");
}

function gbBuildButtons(game) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`gb_left:${game.id}`)
      .setLabel("Left Glass")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`gb_right:${game.id}`)
      .setLabel("Right Glass")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`gb_cashout:${game.id}`)
      .setLabel("Cash Out")
      .setStyle(ButtonStyle.Success)
      .setDisabled(game.position === 0),
  );
}

function gbBuildActiveEmbed(game) {
  const curMult = GB_MULTIPLIERS[game.position] || 0;
  const nextMult = GB_MULTIPLIERS[Math.min(GB_TOTAL_STEPS, game.position + 1)];
  const cashoutVal = Math.floor(game.bet * curMult);
  const cashoutNote =
    game.position === 0
      ? "(No cashout yet)"
      : `(Cashout: **${formatExact(cashoutVal)}**)`;
  const endUnix = Math.floor(game.expiresAt / 1000);

  return new EmbedBuilder()
    .setColor(0xf05a28)
    .setTitle("Squid Game: Glass Bridge")
    .setDescription(
      `Choose the correct glass to step forward! One wrong step and you fall!\n\n` +
        `• **Current Position:** \`${game.position} / ${GB_TOTAL_STEPS}\`\n` +
        `• **Current Multiplier:** \`x${curMult}\` ${cashoutNote}\n` +
        `• **Next Multiplier:** \`x${nextMult}\`\n\n` +
        `⏰ Game ends <t:${endUnix}:R>`,
    )
    .setImage("attachment://glassbridge.png")
    .setFooter({ text: `Bet: ${formatExact(game.bet)} | Solo Play` })
    .setTimestamp();
}

function gbParseBet(rawArg) {
  const raw = String(rawArg || "")
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .replace(/^\$/, "");
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const intNum = Math.floor(num);
  if (intNum < GB_MIN_BET || intNum > GB_MAX_BET) return null;
  return intNum;
}

async function handleGlassBridgeCommand(message, args = []) {
  const bet = gbParseBet(args[0]);
  if (!bet) {
    return message.reply(
      `❌ Please enter a valid bet amount between **${formatExact(GB_MIN_BET)}** and **${formatExact(GB_MAX_BET)}**.`,
    );
  }

  const bal = getBalance(message.author.id);
  if (bal < bet) {
    return message.reply(
      `❌ You don't have enough money! Your balance: **${formatExact(bal)}**`,
    );
  }

  const deducted = removeBalance(message.author.id, bet);
  if (!deducted.ok) {
    return message.reply(
      `❌ You don't have enough money! Your balance: **${formatExact(deducted.balance)}**`,
    );
  }

  const gameId = crypto.randomBytes(6).toString("hex");
  const path = Array.from({ length: GB_TOTAL_STEPS }, () =>
    Math.random() < 0.5 ? 0 : 1,
  );
  const game = {
    id: gameId,
    userId: message.author.id,
    username: message.author.username,
    avatarUrl: message.author.displayAvatarURL({
      extension: "png",
      size: 128,
      forceStatic: true,
    }),
    bet,
    path,
    choices: [],
    position: 0,
    failedStep: -1,
    failedSide: -1,
    status: "active",
    expiresAt: Date.now() + GB_TIMEOUT_MS,
    timer: null,
  };

  glassBridgeGames.set(gameId, game);

  const buf = await renderGlassBridgeCard(game);
  const file = new AttachmentBuilder(buf, { name: "glassbridge.png" });
  const msg = await message.reply({
    embeds: [gbBuildActiveEmbed(game)],
    files: [file],
    components: [gbBuildButtons(game)],
  });

  game.timer = setTimeout(async () => {
    const current = glassBridgeGames.get(gameId);
    if (!current || current.status !== "active") return;
    current.status = "finished";
    glassBridgeGames.delete(gameId);

    const curMult = GB_MULTIPLIERS[current.position] || 0;
    const refund =
      current.position === 0 ? current.bet : Math.floor(current.bet * curMult);
    addBalance(current.userId, refund);

    const endBuf = await renderGlassBridgeCard(current, { revealAll: true });
    const endFile = new AttachmentBuilder(endBuf, { name: "glassbridge.png" });
    const endEmbed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle("⏰ Time's Up!")
      .setDescription(
        current.position === 0
          ? `Game timed out. Your bet of **${formatExact(refund)}** was refunded.`
          : `Game timed out and auto-cashed out at \`x${curMult}\` for **${formatExact(refund)}**!`,
      )
      .setImage("attachment://glassbridge.png")
      .setFooter({ text: `Bet: ${formatExact(current.bet)} | Solo Play` })
      .setTimestamp();

    await msg
      .edit({ embeds: [endEmbed], files: [endFile], components: [] })
      .catch(() => {});
  }, GB_TIMEOUT_MS);

  return msg;
}

async function handleGlassBridgeInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const cid = String(interaction.customId || "");
  if (
    !cid.startsWith("gb_left:") &&
    !cid.startsWith("gb_right:") &&
    !cid.startsWith("gb_cashout:")
  ) {
    return false;
  }

  const [action, gameId] = cid.split(":");
  const game = glassBridgeGames.get(gameId);

  if (!game || game.status !== "active") {
    await interaction
      .reply({
        content: "This Glass Bridge game has already ended or expired.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  if (interaction.user.id !== game.userId) {
    await interaction
      .reply({
        content: `Only **${game.username}** can play this game!`,
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  if (action === "gb_cashout") {
    if (game.position === 0) {
      await interaction
        .reply({
          content: "Take at least one step before cashing out!",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }

    gbClearTimer(game);
    game.status = "finished";
    glassBridgeGames.delete(game.id);

    const mult = GB_MULTIPLIERS[game.position] || 1;
    const payout = Math.floor(game.bet * mult);
    addBalance(game.userId, payout);

    const buf = await renderGlassBridgeCard(game, { revealAll: true });
    const file = new AttachmentBuilder(buf, { name: "glassbridge.png" });
    const embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle("💰 Cashed Out!")
      .setDescription(
        `✅ You stopped safely and cashed out!\n\n` +
          `• **Steps Crossed:** \`${game.position} / ${GB_TOTAL_STEPS}\`\n` +
          `• **Multiplier:** \`x${mult}\`\n` +
          `• **Winnings:** **${formatExact(payout)}**`,
      )
      .setImage("attachment://glassbridge.png")
      .setFooter({ text: `Bet: ${formatExact(game.bet)} | Solo Play` })
      .setTimestamp();

    await interaction.update({
      embeds: [embed],
      files: [file],
      components: [],
    });
    return true;
  }

  // Left or Right step
  const chosenSide = action === "gb_left" ? 0 : 1;
  const stepIdx = game.position;
  const isSafe = game.path[stepIdx] === chosenSide;

  if (!isSafe) {
    gbClearTimer(game);
    game.status = "finished";
    game.failedStep = stepIdx;
    game.failedSide = chosenSide;
    glassBridgeGames.delete(game.id);

    const buf = await renderGlassBridgeCard(game, {
      revealAll: true,
      died: true,
    });
    const file = new AttachmentBuilder(buf, { name: "glassbridge.png" });
    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle("💀 Eliminated!")
      .setDescription(
        `❌ You stepped on the wrong glass pane and fell to your death!\n\n` +
          `• **Steps Crossed:** \`${game.position} / ${GB_TOTAL_STEPS}\`\n` +
          `• **Bet Lost:** **${formatExact(game.bet)}**`,
      )
      .setImage("attachment://glassbridge.png")
      .setFooter({ text: `Bet: ${formatExact(game.bet)} | Solo Play` })
      .setTimestamp();

    await interaction.update({
      embeds: [embed],
      files: [file],
      components: [],
    });
    return true;
  }

  // Safe step!
  game.choices.push(chosenSide);
  game.position += 1;

  // Crossed all 5 steps -> Auto Win (3x)!
  if (game.position >= GB_TOTAL_STEPS) {
    gbClearTimer(game);
    game.status = "finished";
    glassBridgeGames.delete(game.id);

    const mult = GB_MULTIPLIERS[GB_TOTAL_STEPS];
    const payout = Math.floor(game.bet * mult);
    addBalance(game.userId, payout);

    const buf = await renderGlassBridgeCard(game, {
      revealAll: true,
      won: true,
    });
    const file = new AttachmentBuilder(buf, { name: "glassbridge.png" });
    const embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle("🎉 You Crossed the Bridge!")
      .setDescription(
        `🏆 You reached the **FINISH LINE** and survived!\n\n` +
          `• **Steps Crossed:** \`${GB_TOTAL_STEPS} / ${GB_TOTAL_STEPS}\`\n` +
          `• **Multiplier:** \`x${mult}\`\n` +
          `• **Winnings:** **${formatExact(payout)}**`,
      )
      .setImage("attachment://glassbridge.png")
      .setFooter({ text: `Bet: ${formatExact(game.bet)} | Solo Play` })
      .setTimestamp();

    await interaction.update({
      embeds: [embed],
      files: [file],
      components: [],
    });
    return true;
  }

  // Continue game
  const buf = await renderGlassBridgeCard(game);
  const file = new AttachmentBuilder(buf, { name: "glassbridge.png" });
  await interaction.update({
    embeds: [gbBuildActiveEmbed(game)],
    files: [file],
    components: [gbBuildButtons(game)],
  });
  return true;
}

const COMMANDS_LIST = Object.keys(COMMAND_HANDLERS);

// ============================================================
// GUESS THE BOX (Mystery Box Challenge)
// ============================================================
const GBX_GAMES = new Map();
const GBX_MULTS = { 3: 1.3, 4: 1.8, 5: 2.4 };
const GBX_TIMEOUT_MS = 60 * 1000;

function gbxParseBet(raw) {
  if (!raw) return NaN;
  const cleaned = String(raw).replace(/[$,]/g, "").trim();
  const n = Math.floor(Number(cleaned));
  return Number.isFinite(n) ? n : NaN;
}

function gbxDrawCanvas({
  boxCount = 3,
  mult = 1.3,
  state = "active",
  winningIdx = -1,
  chosenIdx = -1,
}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 800;
  const H = 400;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#090b10";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
  ctx.lineWidth = 1;
  const grid = 40;
  for (let x = 0; x <= W; x += grid) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += grid) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px Arial, sans-serif";
  ctx.fillText("GUESS THE BOX", W / 2, 52);

  ctx.fillStyle = "#f59e0b";
  ctx.font = "bold 17px Arial, sans-serif";
  ctx.fillText(`CHOOSE ONE TO WIN x${mult} YOUR BET!`, W / 2, 82);

  const size = boxCount === 3 ? 114 : boxCount === 4 ? 102 : 90;
  const gap = boxCount === 3 ? 32 : boxCount === 4 ? 26 : 20;
  const totalW = boxCount * size + (boxCount - 1) * gap;
  const startX = (W - totalW) / 2;
  const boxY = state === "active" ? 132 : 122;

  for (let i = 0; i < boxCount; i++) {
    const x = startX + i * (size + gap);
    const y = boxY;
    const cx = x + size / 2;
    const cy = y + size / 2;

    let mode = "unopened";
    if (state !== "active") {
      if (i === winningIdx) mode = "win";
      else if (i === chosenIdx) mode = "wrong";
      else mode = "empty";
    }

    const borderColor =
      mode === "unopened"
        ? "#f59e0b"
        : mode === "win"
          ? "#10e87b"
          : mode === "wrong"
            ? "#ef4444"
            : "#475063";

    const glowColor =
      mode === "unopened"
        ? "rgba(245, 158, 11, 0.55)"
        : mode === "win"
          ? "rgba(16, 232, 123, 0.55)"
          : mode === "wrong"
            ? "rgba(239, 68, 68, 0.5)"
            : "transparent";

    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = mode === "empty" ? 0 : 18;
    ctx.fillStyle = "#10131b";
    ctx.fillRect(x, y, size, size);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + size / 3, y);
    ctx.lineTo(x + size / 3, y + size);
    ctx.moveTo(x + (2 * size) / 3, y);
    ctx.lineTo(x + (2 * size) / 3, y + size);
    ctx.moveTo(x, y + size / 3);
    ctx.lineTo(x + size, y + size / 3);
    ctx.moveTo(x, y + (2 * size) / 3);
    ctx.lineTo(x + size, y + (2 * size) / 3);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x, y, size, size);

    const bLen = 16;
    const bW = 4;
    ctx.fillStyle = borderColor;
    ctx.fillRect(x - 1, y - 1, bLen, bW);
    ctx.fillRect(x - 1, y - 1, bW, bLen);
    ctx.fillRect(x + size - bLen + 1, y - 1, bLen, bW);
    ctx.fillRect(x + size - bW + 1, y - 1, bW, bLen);
    ctx.fillRect(x - 1, y + size - bW + 1, bLen, bW);
    ctx.fillRect(x - 1, y + size - bLen + 1, bW, bLen);
    ctx.fillRect(x + size - bLen + 1, y + size - bW + 1, bLen, bW);
    ctx.fillRect(x + size - bW + 1, y + size - bLen + 1, bW, bLen);

    const r = Math.round(size * 0.23);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    if (mode === "unopened") {
      ctx.save();
      ctx.shadowColor = "rgba(245, 158, 11, 0.9)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${Math.round(r * 0.68)}px Arial, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText("?", cx, cy + 1);
      ctx.textBaseline = "alphabetic";
    } else if (mode === "win") {
      ctx.save();
      ctx.fillStyle = "#d99242";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, r * 0.52, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2b866";
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.24, cy - r * 0.34);
      ctx.lineTo(cx + r * 0.24, cy - r * 0.34);
      ctx.lineTo(cx + r * 0.14, cy - r * 0.56);
      ctx.lineTo(cx - r * 0.14, cy - r * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#6e4214";
      ctx.fillRect(cx - r * 0.22, cy - r * 0.32, r * 0.44, 4);
      ctx.fillStyle = "#fff7e0";
      ctx.font = `bold ${Math.round(r * 0.62)}px Arial, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillText("$", cx, cy + 5);
      ctx.restore();
    } else if (mode === "wrong") {
      ctx.save();
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      const d = r * 0.44;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - d);
      ctx.lineTo(cx + d, cy + d);
      ctx.moveTo(cx + d, cy - d);
      ctx.lineTo(cx - d, cy + d);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = "#525b6e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.3, cy + r * 0.36);
      ctx.lineTo(cx + r * 0.3, cy - r * 0.36);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "#7f8aa3";
    ctx.font = "bold 16px Arial, sans-serif";
    ctx.fillText(`BOX #${i + 1}`, cx, y + size + 30);
  }

  if (state === "loss" || state === "win") {
    const bw = 300;
    const bh = 46;
    const bx = (W - bw) / 2;
    const by = 308;
    ctx.fillStyle = state === "win" ? "#10e87b" : "#ff3333";
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();

    ctx.fillStyle = "#090b10";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(
      state === "win" ? "YOU WON!" : "ELIMINATED!",
      W / 2,
      by + bh / 2 + 1,
    );
    ctx.textBaseline = "alphabetic";
  }

  return canvas.toBuffer("image/png");
}

function gbxBuildButtons(gameId, boxCount, disabled = false) {
  const row = new ActionRowBuilder();
  for (let i = 0; i < boxCount; i++) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`gbx_pick_${gameId}_${i}`)
        .setLabel(`Box #${i + 1}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
    );
  }
  return [row];
}

async function startGuessBoxGame(message, args) {
  const bet = gbxParseBet(args[0]);
  if (!bet || bet < 100 || bet > 10000) {
    return message.reply(
      "❌ Please enter a valid bet amount between **$100** and **$10000**.",
    );
  }

  let boxCount = 3;
  if (args[1]) {
    const parsedCount = Number(args[1]);
    if (GBX_MULTS[parsedCount]) boxCount = parsedCount;
  }
  const mult = GBX_MULTS[boxCount];
  const potentialWin = Math.round(bet * mult);

  const balance = getBalance(message.author.id);
  if (balance < bet) {
    return message.reply(
      `❌ You don't have enough balance! Current Balance: **${formatExact(balance)}**`,
    );
  }

  const existing = [...GBX_GAMES.values()].find(
    (g) => g.userId === message.author.id && !g.ended,
  );
  if (existing) {
    return message.reply(
      "⚠️ You already have an active **Guess Box** game! Finish it first.",
    );
  }

  removeBalance(message.author.id, bet);

  const gameId = crypto.randomBytes(4).toString("hex");
  const winningIdx = Math.floor(Math.random() * boxCount);
  const game = {
    id: gameId,
    userId: message.author.id,
    bet,
    boxCount,
    mult,
    winningIdx,
    chosenIdx: -1,
    ended: false,
    message: null,
    timer: null,
  };
  GBX_GAMES.set(gameId, game);

  const buf = gbxDrawCanvas({ boxCount, mult, state: "active" });
  const file = new AttachmentBuilder(buf, { name: "guessbox.png" });

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle("Mystery Box Challenge")
    .setDescription(
      [
        "Find the lucky box containing the prize coin!",
        "",
        `• **Selected Boxes:** \`${boxCount}\``,
        `• **Potential Multiplier:** \`x${mult}\` (Win Value: **${formatExact(potentialWin)}**)`,
        "",
        "Click one of the buttons below to open a box!",
      ].join("\n"),
    )
    .setImage("attachment://guessbox.png")
    .setFooter({ text: `Bet: ${formatExact(bet)} | Guess Box` })
    .setTimestamp();

  const sent = await message.reply({
    embeds: [embed],
    files: [file],
    components: gbxBuildButtons(gameId, boxCount, false),
  });
  game.message = sent;

  game.timer = setTimeout(async () => {
    if (game.ended) return;
    game.ended = true;
    GBX_GAMES.delete(gameId);
    addBalance(game.userId, game.bet);
    const timeoutEmbed = new EmbedBuilder()
      .setColor(0x6b7280)
      .setTitle("⏰ Guess Box Expired")
      .setDescription(
        `No box was chosen in time. Your bet of **${formatExact(game.bet)}** has been refunded.`,
      )
      .setFooter({ text: `Bet: ${formatExact(game.bet)} | Guess Box` })
      .setTimestamp();
    await sent.edit({ embeds: [timeoutEmbed], components: [] }).catch(() => {});
  }, GBX_TIMEOUT_MS);
}

async function handleGuessBoxInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("gbx_pick_")) return false;

  const parts = interaction.customId.split("_");
  const gameId = parts[2];
  const chosenIdx = Number(parts[3]);
  const game = GBX_GAMES.get(gameId);

  if (!game || game.ended) {
    await interaction
      .reply({
        content: "⚠️ This Guess Box game has already ended.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }
  if (interaction.user.id !== game.userId) {
    await interaction
      .reply({
        content: "⚠️ This isn't your game!",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  game.ended = true;
  game.chosenIdx = chosenIdx;
  if (game.timer) clearTimeout(game.timer);
  GBX_GAMES.delete(gameId);

  const won = chosenIdx === game.winningIdx;
  const payout = Math.round(game.bet * game.mult);
  if (won) addBalance(game.userId, payout);

  const buf = gbxDrawCanvas({
    boxCount: game.boxCount,
    mult: game.mult,
    state: won ? "win" : "loss",
    winningIdx: game.winningIdx,
    chosenIdx,
  });
  const file = new AttachmentBuilder(buf, { name: "guessbox.png" });

  const embed = won
    ? new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle("🎉 Lucky Box Found!")
        .setDescription(
          [
            "✅ **Congratulations! You found the prize coin!**",
            "",
            `• **Box Chosen:** \`Box #${chosenIdx + 1}\``,
            `• **Winnings:** **${formatExact(payout)}**`,
            `• **Net Profit:** **${formatExact(payout - game.bet)}**`,
          ].join("\n"),
        )
        .setImage("attachment://guessbox.png")
        .setFooter({ text: `Bet: ${formatExact(game.bet)} | Guess Box` })
        .setTimestamp()
    : new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle("💥 Empty Box!")
        .setDescription(
          [
            "❌ **Oops! That box was empty.**",
            "",
            `• **Box Chosen:** \`Box #${chosenIdx + 1}\``,
            `• **Winning Box:** \`Box #${game.winningIdx + 1}\``,
            `• **Loss:** **${formatExact(game.bet)}**`,
          ].join("\n"),
        )
        .setImage("attachment://guessbox.png")
        .setFooter({ text: `Bet: ${formatExact(game.bet)} | Guess Box` })
        .setTimestamp();

  await interaction
    .update({
      embeds: [embed],
      files: [file],
      components: [],
    })
    .catch(() => {});
  return true;
}

// ============================================================
// LUCKY SPIN (Golden Wheel)
// ============================================================
const LS_SEGMENTS = [
  { mult: 10, label: "x10", color: "#b91c1c", badge: "#dc2626", weight: 2 },
  { mult: 0, label: "x0", color: "#161a24", badge: "#2f3647", weight: 22 },
  { mult: 0.5, label: "x0.5", color: "#b91c1c", badge: "#dc2626", weight: 22 },
  { mult: 1.5, label: "x1.5", color: "#161a24", badge: "#2f3647", weight: 20 },
  { mult: 2, label: "x2", color: "#b91c1c", badge: "#dc2626", weight: 10 },
  { mult: 4, label: "x4", color: "#161a24", badge: "#2f3647", weight: 4 },
  { mult: 10, label: "x10", color: "#b91c1c", badge: "#dc2626", weight: 2 },
  { mult: 0, label: "x0", color: "#161a24", badge: "#2f3647", weight: 22 },
  { mult: 0.5, label: "x0.5", color: "#b91c1c", badge: "#dc2626", weight: 22 },
  { mult: 1.5, label: "x1.5", color: "#161a24", badge: "#2f3647", weight: 20 },
  { mult: 2, label: "x2", color: "#b91c1c", badge: "#dc2626", weight: 10 },
  { mult: 4, label: "x4", color: "#161a24", badge: "#2f3647", weight: 4 },
];

function lsPickSegment() {
  const total = LS_SEGMENTS.reduce((s, seg) => s + seg.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < LS_SEGMENTS.length; i++) {
    r -= LS_SEGMENTS[i].weight;
    if (r <= 0) return i;
  }
  return 1;
}

function lsDrawWheel(winIndex) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 600;
  const H = 600;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const cx = W / 2;
  const cy = H / 2 + 18;
  const outerR = 224;
  const innerR = 204;
  const segCount = LS_SEGMENTS.length;
  const slice = (Math.PI * 2) / segCount;

  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 380);
  bg.addColorStop(0, "#1d0905");
  bg.addColorStop(1, "#070202");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(251, 191, 36, 0.16)";
  for (let i = 0; i < 36; i++) {
    const px = (i * 197 + 43) % W;
    const py = (i * 131 + 29) % H;
    ctx.beginPath();
    ctx.arc(px, py, (i % 3) + 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  const baseGrad = ctx.createLinearGradient(
    cx - 120,
    cy + outerR - 10,
    cx + 120,
    cy + outerR + 18,
  );
  baseGrad.addColorStop(0, "#85580f");
  baseGrad.addColorStop(0.5, "#fcd34d");
  baseGrad.addColorStop(1, "#85580f");
  ctx.fillStyle = "#7f1d1d";
  ctx.strokeStyle = baseGrad;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 128, cy + outerR + 12);
  ctx.lineTo(cx + 128, cy + outerR + 12);
  ctx.lineTo(cx + 96, cy + outerR - 36);
  ctx.lineTo(cx - 96, cy + outerR - 36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    ctx.beginPath();
    ctx.arc(cx + i * 38, cy + outerR - 8, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.shadowColor = "rgba(251, 191, 36, 0.45)";
  ctx.shadowBlur = 16;
  const crownY = cy - outerR - 4;
  const cg = ctx.createLinearGradient(cx - 56, crownY - 52, cx + 56, crownY);
  cg.addColorStop(0, "#b45309");
  cg.addColorStop(0.5, "#fde047");
  cg.addColorStop(1, "#b45309");
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(cx - 40, crownY + 8);
  ctx.lineTo(cx - 56, crownY - 36);
  ctx.lineTo(cx - 18, crownY - 14);
  ctx.lineTo(cx, crownY - 54);
  ctx.lineTo(cx + 18, crownY - 14);
  ctx.lineTo(cx + 56, crownY - 36);
  ctx.lineTo(cx + 40, crownY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, crownY - 22, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#f43f5e";
  ctx.fill();

  ctx.save();
  ctx.shadowColor = "rgba(251, 191, 36, 0.6)";
  ctx.shadowBlur = 24;
  const rimGrad = ctx.createLinearGradient(
    cx - outerR,
    cy - outerR,
    cx + outerR,
    cy + outerR,
  );
  rimGrad.addColorStop(0, "#92400e");
  rimGrad.addColorStop(0.3, "#fde047");
  rimGrad.addColorStop(0.55, "#b45309");
  rimGrad.addColorStop(0.85, "#fde047");
  rimGrad.addColorStop(1, "#78350f");
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.restore();

  const rotationOffset = -(winIndex + 0.5) * slice;

  for (let i = 0; i < segCount; i++) {
    const seg = LS_SEGMENTS[i];
    const startA = rotationOffset + i * slice;
    const endA = startA + slice;
    const midA = startA + slice / 2;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, innerR, startA, endA);
    ctx.closePath();
    ctx.fillStyle = seg.color;
    ctx.fill();
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 2.6;
    ctx.stroke();

    const bx = cx + Math.cos(midA) * 140;
    const by = cy + Math.sin(midA) * 140;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(midA);
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fillStyle = seg.badge;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(seg.label, 0, 1);
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 3;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const lx = cx + Math.cos(a) * (outerR - 10);
    const ly = cy + Math.sin(a) * (outerR - 10);
    ctx.save();
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(lx, ly, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = "rgba(244, 63, 94, 0.7)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#ff003c";
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + innerR + 4, cy - 14);
  ctx.lineTo(cx + innerR + 4, cy + 14);
  ctx.lineTo(cx + outerR + 14, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, 50, 0, Math.PI * 2);
  ctx.fillStyle = "#eab308";
  ctx.fill();

  const hubGrad = ctx.createRadialGradient(cx - 10, cy - 10, 6, cx, cy, 42);
  hubGrad.addColorStop(0, "#374151");
  hubGrad.addColorStop(0.55, "#111827");
  hubGrad.addColorStop(1, "#000000");
  ctx.beginPath();
  ctx.arc(cx, cy, 41, 0, Math.PI * 2);
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.strokeStyle = "#fde047";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#facc15";
  ctx.shadowColor = "rgba(250, 204, 21, 0.7)";
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 15 : 6.5;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return canvas.toBuffer("image/png");
}

async function startLuckySpinGame(message, args) {
  const bet = gbxParseBet(args[0]);
  if (!bet || bet < 100 || bet > 10000) {
    return message.reply(
      "❌ Please enter a valid bet amount between **$100** and **$10000**.",
    );
  }

  const balance = getBalance(message.author.id);
  if (balance < bet) {
    return message.reply(
      `❌ You don't have enough balance! Current Balance: **${formatExact(balance)}**`,
    );
  }

  removeBalance(message.author.id, bet);

  const winIdx = lsPickSegment();
  const seg = LS_SEGMENTS[winIdx];
  const payout = Math.round(bet * seg.mult);
  if (payout > 0) addBalance(message.author.id, payout);

  const buf = lsDrawWheel(winIdx);
  const file = new AttachmentBuilder(buf, { name: "luckyspin.png" });

  let embed;
  if (seg.mult >= 1) {
    embed = new EmbedBuilder()
      .setColor(0x22c55e)
      .setTitle("🏆 Mega Winnings!")
      .setDescription(
        [
          `💰 **Jackpot! You landed on ${seg.label}!**`,
          "",
          `• **Winnings:** **${formatExact(payout)}**`,
          `• **Net Profit:** **${formatExact(payout - bet)}**`,
        ].join("\n"),
      )
      .setImage("attachment://luckyspin.png")
      .setFooter({ text: `Bet: ${formatExact(bet)} | Lucky Spin` })
      .setTimestamp();
  } else if (seg.mult > 0) {
    embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle("😅 Half Back!")
      .setDescription(
        [
          `🎡 **You landed on ${seg.label}.**`,
          "",
          `• **Returned:** **${formatExact(payout)}**`,
          `• **Net Loss:** **${formatExact(bet - payout)}**`,
        ].join("\n"),
      )
      .setImage("attachment://luckyspin.png")
      .setFooter({ text: `Bet: ${formatExact(bet)} | Lucky Spin` })
      .setTimestamp();
  } else {
    embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle("💀 Unlucky Spin!")
      .setDescription(
        [
          `❌ **You landed on ${seg.label}!**`,
          "",
          `• **Loss:** **${formatExact(bet)}**`,
        ].join("\n"),
      )
      .setImage("attachment://luckyspin.png")
      .setFooter({ text: `Bet: ${formatExact(bet)} | Lucky Spin` })
      .setTimestamp();
  }

  return message.reply({ embeds: [embed], files: [file] });
}

// ============================================================
// WHACK-A-MOLE (.moles)
// ============================================================
const MOLES_GAMES = new Map();
const MOLES_TOTAL = 10;
const MOLES_MULTS = [
  0.98, 1.15, 1.35, 1.55, 1.8, 2.1, 2.45, 2.85, 3.3, 3.85, 4.5,
];

function molesDrawCanvas({
  multiplier = 0.98,
  round = 1,
  hits = 0,
  moleIdx = -1,
}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 800;
  const H = 600;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0e1726";
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px Arial, sans-serif";
  ctx.fillText(`Multiplier: ${multiplier.toFixed(2)}x`, W / 2, 48);

  ctx.fillStyle = "#8a99b3";
  ctx.font = "20px Arial, sans-serif";
  ctx.fillText(`Round: ${round} | Moles: ${hits}/${MOLES_TOTAL}`, W / 2, 82);

  const cols = 5;
  const rows = 5;
  const r = 41;
  const startX = 120;
  const startY = 132;
  const stepX = 140;
  const stepY = 100;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const cx = startX + col * stepX;
      const cy = startY + row * stepY;

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = "#192334";
      ctx.fill();
      ctx.strokeStyle = "#35445c";
      ctx.lineWidth = 4;
      ctx.stroke();

      if (idx === moleIdx) {
        ctx.save();
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.roundRect(cx - 24, cy - 28, 48, 56, [24, 24, 18, 18]);
        ctx.fill();

        ctx.fillStyle = "#090b10";
        ctx.beginPath();
        ctx.arc(cx - 10, cy - 11, 4.5, 0, Math.PI * 2);
        ctx.arc(cx + 10, cy - 11, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f43f5e";
        ctx.beginPath();
        ctx.arc(cx, cy + 1, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 1.6;
        ctx.fillRect(cx - 5.5, cy + 9, 5.5, 7);
        ctx.strokeRect(cx - 5.5, cy + 9, 5.5, 7);
        ctx.fillRect(cx, cy + 9, 5.5, 7);
        ctx.strokeRect(cx, cy + 9, 5.5, 7);
        ctx.restore();
      }
    }
  }

  return canvas.toBuffer("image/png");
}

function molesBuildButtons(gameId, disabled = false) {
  const rows = [];
  for (let r = 0; r < 5; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 5; c++) {
      const idx = r * 5 + c;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`moles_hit_${gameId}_${idx}`)
          .setEmoji("🕳️")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled),
      );
    }
    rows.push(row);
  }
  return rows;
}

function molesScheduleTimeout(game) {
  if (game.timer) clearTimeout(game.timer);
  const timeoutMs = Math.max(3500, 6500 - game.hits * 250);
  game.timer = setTimeout(async () => {
    if (game.ended) return;
    game.ended = true;
    MOLES_GAMES.delete(game.id);

    const buf = molesDrawCanvas({
      multiplier: game.multiplier,
      round: game.round,
      hits: game.hits,
      moleIdx: -1,
    });
    const file = new AttachmentBuilder(buf, { name: "moles.png" });
    await game.message
      .edit({
        content: `💀 **GAME OVER!**\nToo slow! The mole escaped!\nTotal Multiplier: **${game.multiplier.toFixed(2)}x**`,
        files: [file],
        components: [],
      })
      .catch(() => {});
  }, timeoutMs);
}

async function startMolesGame(message, args) {
  const bet = gbxParseBet(args[0]);
  if (!bet || bet < 100 || bet > 10000) {
    return message.reply(
      "❌ Please enter a valid bet amount between **$100** and **$10000**.",
    );
  }

  const balance = getBalance(message.author.id);
  if (balance < bet) {
    return message.reply(
      `❌ You don't have enough balance! Current Balance: **${formatExact(balance)}**`,
    );
  }

  const existing = [...MOLES_GAMES.values()].find(
    (g) => g.userId === message.author.id && !g.ended,
  );
  if (existing) {
    return message.reply(
      "⚠️ You already have an active **Moles** game! Finish it first.",
    );
  }

  removeBalance(message.author.id, bet);

  const gameId = crypto.randomBytes(4).toString("hex");
  const moleIdx = Math.floor(Math.random() * 25);
  const game = {
    id: gameId,
    userId: message.author.id,
    bet,
    round: 1,
    hits: 0,
    multiplier: MOLES_MULTS[0],
    moleIdx,
    ended: false,
    message: null,
    timer: null,
  };
  MOLES_GAMES.set(gameId, game);

  const buf = molesDrawCanvas({
    multiplier: game.multiplier,
    round: game.round,
    hits: game.hits,
    moleIdx: game.moleIdx,
  });
  const file = new AttachmentBuilder(buf, { name: "moles.png" });

  const sent = await message.reply({
    content: `🕹️ **Round ${game.round} | Hits: ${game.hits}/${MOLES_TOTAL}**`,
    files: [file],
    components: molesBuildButtons(gameId, false),
  });
  game.message = sent;
  molesScheduleTimeout(game);
}

async function handleMolesInteraction(interaction) {
  if (!interaction.isButton()) return false;
  if (!interaction.customId.startsWith("moles_hit_")) return false;

  const parts = interaction.customId.split("_");
  const gameId = parts[2];
  const clickedIdx = Number(parts[3]);
  const game = MOLES_GAMES.get(gameId);

  if (!game || game.ended) {
    await interaction
      .reply({
        content: "⚠️ This Moles game has already ended.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }
  if (interaction.user.id !== game.userId) {
    await interaction
      .reply({
        content: "⚠️ This isn't your game!",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  if (game.timer) clearTimeout(game.timer);

  if (clickedIdx !== game.moleIdx) {
    game.ended = true;
    MOLES_GAMES.delete(gameId);
    const buf = molesDrawCanvas({
      multiplier: game.multiplier,
      round: game.round,
      hits: game.hits,
      moleIdx: -1,
    });
    const file = new AttachmentBuilder(buf, { name: "moles.png" });
    await interaction
      .update({
        content: `💀 **GAME OVER!**\nYou missed the mole!\nTotal Multiplier: **${game.multiplier.toFixed(2)}x**`,
        files: [file],
        components: [],
      })
      .catch(() => {});
    return true;
  }

  game.hits += 1;
  game.round += 1;
  game.multiplier = MOLES_MULTS[Math.min(game.hits, MOLES_MULTS.length - 1)];

  if (game.hits >= MOLES_TOTAL) {
    game.ended = true;
    MOLES_GAMES.delete(gameId);
    const payout = Math.round(game.bet * game.multiplier);
    addBalance(game.userId, payout);

    const buf = molesDrawCanvas({
      multiplier: game.multiplier,
      round: MOLES_TOTAL,
      hits: MOLES_TOTAL,
      moleIdx: -1,
    });
    const file = new AttachmentBuilder(buf, { name: "moles.png" });
    await interaction
      .update({
        content: `🏆 **VICTORY!**\nYou whacked all **${MOLES_TOTAL}/${MOLES_TOTAL}** moles!\nTotal Multiplier: **${game.multiplier.toFixed(2)}x** • Winnings: **${formatExact(payout)}**`,
        files: [file],
        components: [],
      })
      .catch(() => {});
    return true;
  }

  let nextIdx = Math.floor(Math.random() * 25);
  if (nextIdx === game.moleIdx) nextIdx = (nextIdx + 1) % 25;
  game.moleIdx = nextIdx;

  const buf = molesDrawCanvas({
    multiplier: game.multiplier,
    round: game.round,
    hits: game.hits,
    moleIdx: game.moleIdx,
  });
  const file = new AttachmentBuilder(buf, { name: "moles.png" });

  await interaction
    .update({
      content: `🕹️ **Round ${game.round} | Hits: ${game.hits}/${MOLES_TOTAL}**`,
      files: [file],
      components: molesBuildButtons(gameId, false),
    })
    .catch(() => {});

  molesScheduleTimeout(game);
  return true;
}

// ============================================================
// PLINKO (.plinko)
// ============================================================
const PLINKO_MULTS = [
  110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110,
];
const PLINKO_HISTORY = new Map(); // userId -> [mult, ...] (newest first, max 8)
const PLINKO_ROWS = 17;

function plinkoBinColor(m) {
  if (m >= 41) return "#f43f5e";
  if (m >= 3) return "#f97316";
  return "#eab308";
}

function plinkoHistoryBadgeColor(m) {
  if (m >= 41) return "#f43f5e";
  if (m >= 10) return "#f97316";
  if (m >= 1) return "#22c55e";
  return "#3b82f6";
}

function plinkoGeneratePath() {
  // 16 binary bounces => lands on bin 0..16 (realistic binomial Plinko physics)
  const path = [];
  let pos = 0; // number of right bounces so far (0..row)
  path.push({ row: 0, col: 0 });
  for (let r = 1; r < PLINKO_ROWS; r++) {
    const dir = Math.random() < 0.5 ? 0 : 1;
    pos += dir;
    path.push({ row: r, col: pos });
  }
  return { path, landedBin: pos };
}

function plinkoDrawCanvas({
  ballRow = -1,
  ballCol = 0,
  landedBin = -1,
  history = [],
}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 900;
  const H = 760;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0b1f2c";
  ctx.fillRect(0, 0, W, H);

  const centerX = 435;
  const topY = 58;
  const dx = 34;
  const dy = 36;

  // Draw 17-row peg pyramid
  ctx.fillStyle = "#94a3b8";
  for (let r = 0; r < PLINKO_ROWS; r++) {
    const pegsInRow = r + 1;
    const rowWidth = (pegsInRow - 1) * dx;
    const startX = centerX - rowWidth / 2;
    const y = topY + r * dy;
    for (let c = 0; c < pegsInRow; c++) {
      const x = startX + c * dx;
      ctx.beginPath();
      ctx.arc(x, y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Draw 17 multiplier bins at bottom
  const binY = topY + PLINKO_ROWS * dy + 16;
  const binW = 28;
  const binH = 22;
  const binGap = 6;
  const totalBinsW =
    PLINKO_MULTS.length * binW + (PLINKO_MULTS.length - 1) * binGap;
  const binStartX = centerX - totalBinsW / 2;

  for (let i = 0; i < PLINKO_MULTS.length; i++) {
    const m = PLINKO_MULTS[i];
    const x = binStartX + i * (binW + binGap);
    ctx.fillStyle = plinkoBinColor(m);
    ctx.beginPath();
    ctx.roundRect(x, binY, binW, binH, 4);
    ctx.fill();

    ctx.fillStyle = "#0b1016";
    ctx.font = "bold 9px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${m}x`, x + binW / 2, binY + binH / 2 + 0.5);
  }

  // Calculate glowing orange ball position
  let ballX = centerX;
  let ballY = topY - 12;
  if (landedBin >= 0) {
    ballX = binStartX + landedBin * (binW + binGap) + binW / 2;
    ballY = binY - 22;
  } else if (ballRow >= 0) {
    const pegsInRow = ballRow + 1;
    const rowWidth = (pegsInRow - 1) * dx;
    const startX = centerX - rowWidth / 2;
    ballX = startX + ballCol * dx;
    ballY = topY + ballRow * dy;
  }

  ctx.save();
  ctx.shadowColor = "rgba(255, 115, 0, 0.95)";
  ctx.shadowBlur = 22;
  const ballGrad = ctx.createRadialGradient(
    ballX - 2,
    ballY - 2,
    1,
    ballX,
    ballY,
    10,
  );
  ballGrad.addColorStop(0, "#ffe4b5");
  ballGrad.addColorStop(0.5, "#ff7b00");
  ballGrad.addColorStop(1, "#e65100");
  ctx.fillStyle = ballGrad;
  ctx.beginPath();
  ctx.arc(ballX, ballY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right side rolling history sidebar
  if (history && history.length > 0) {
    const px = 808;
    const py = 92;
    const pw = 72;
    const ph = 330;
    ctx.fillStyle = "#1d3542";
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 10);
    ctx.fill();

    const maxItems = Math.min(history.length, 8);
    for (let i = 0; i < maxItems; i++) {
      const m = history[i];
      const by = py + 10 + i * 38;
      ctx.fillStyle = plinkoHistoryBadgeColor(m);
      ctx.beginPath();
      ctx.roundRect(px + 9, by, pw - 18, 28, 6);
      ctx.fill();

      ctx.fillStyle = "#081214";
      ctx.font = "bold 12px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${m}x`, px + pw / 2, by + 14);
    }
  }

  return canvas.toBuffer("image/png");
}

function plinkoSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startPlinkoGame(message, args) {
  const bet = gbxParseBet(args[0]);
  if (!bet || bet < 10) {
    return message.reply("Minimum bet is **$10**!");
  }

  const balance = getBalance(message.author.id);
  if (balance < bet) {
    return message.reply(
      `❌ You don't have enough balance! Current Balance: **${formatExact(balance)}**`,
    );
  }

  removeBalance(message.author.id, bet);

  const userHistory = PLINKO_HISTORY.get(message.author.id) || [];
  const { path, landedBin } = plinkoGeneratePath();
  const landedMult = PLINKO_MULTS[landedBin];
  const payout = Math.round(bet * landedMult);

  // Frame 0: ball at top
  const startBuf = plinkoDrawCanvas({ ballRow: -1, history: userHistory });
  const startFile = new AttachmentBuilder(startBuf, { name: "plinko.png" });
  const sent = await message.reply({
    content: "**Plinko Game Started!**",
    files: [startFile],
  });

  // Animate slow step-by-step drop down the pyramid (rows 4, 8, 12, 16)
  const frameRows = [4, 8, 12, 16];
  for (const r of frameRows) {
    await plinkoSleep(750);
    const step = path[r];
    if (!step) continue;
    const frameBuf = plinkoDrawCanvas({
      ballRow: step.row,
      ballCol: step.col,
      history: userHistory,
    });
    const frameFile = new AttachmentBuilder(frameBuf, { name: "plinko.png" });
    await sent
      .edit({
        content: "**Plinko Game Started!**",
        files: [frameFile],
      })
      .catch(() => {});
  }

  // Final landing frame + update rolling history
  await plinkoSleep(750);
  if (payout > 0) addBalance(message.author.id, payout);
  const updatedHistory = [landedMult, ...userHistory].slice(0, 8);
  PLINKO_HISTORY.set(message.author.id, updatedHistory);

  const endBuf = plinkoDrawCanvas({ landedBin, history: updatedHistory });
  const endFile = new AttachmentBuilder(endBuf, { name: "plinko.png" });
  await sent
    .edit({
      content: `🏆 **Landed!** You won **${formatExact(payout)}** (${landedMult}x)!`,
      files: [endFile],
    })
    .catch(() => {});
}

// ============================================================
// RUSSIAN ROULETTE (.russianroulette / .rr)
// ============================================================
const RR_GAMES = new Map();
const RR_PENDING = new Map();

async function rrDrawCanvas({
  p1,
  p2,
  turnUserId,
  chamberIdx = 0,
  eliminatedUserId = null,
}) {
  const { createCanvas } = require("@napi-rs/canvas");
  const W = 800;
  const H = 500;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Dark Squid Game concrete bunker atmosphere
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#100c08");
  bg.addColorStop(0.55, "#1f1912");
  bg.addColorStop(1, "#0b0907");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Back wall panels
  ctx.fillStyle = "#261f16";
  ctx.fillRect(90, 95, 620, 210);
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 3;
  ctx.strokeRect(90, 95, 620, 210);

  // Warm overhead cage lamp & light cone
  const cone = ctx.createRadialGradient(W / 2, 70, 12, W / 2, 240, 320);
  cone.addColorStop(0, "rgba(255, 198, 92, 0.32)");
  cone.addColorStop(0.55, "rgba(255, 160, 50, 0.08)");
  cone.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = cone;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#2b231b";
  ctx.fillRect(W / 2 - 28, 38, 56, 12);
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.arc(W / 2, 62, 18, 0, Math.PI * 2);
  ctx.fill();

  // Digital pink wall numbers
  ctx.save();
  ctx.font = "bold 20px monospace";
  ctx.shadowColor = "#ff006e";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ff4d94";
  ctx.fillText("001", 442, 165);
  ctx.fillText("218", 550, 165);
  ctx.fillText("456", 672, 162);
  ctx.restore();

  // Wooden interrogation table
  ctx.fillStyle = "#3b2615";
  ctx.beginPath();
  ctx.moveTo(210, 285);
  ctx.lineTo(590, 285);
  ctx.lineTo(630, 345);
  ctx.lineTo(170, 345);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#24160b";
  ctx.fillRect(215, 345, 22, 90);
  ctx.fillRect(563, 345, 22, 90);

  // Subtle horizontal CRT scanlines
  ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

  // Load player avatars
  const av1 = await loadCanvasImageSafe(p1.avatar);
  const av2 = await loadCanvasImageSafe(p2.avatar);

  // Helper to draw player card
  const drawPlayerCard = (
    player,
    avatar,
    x,
    y,
    w,
    h,
    tag,
    isActive,
    isDead,
  ) => {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    if (tag === "#456") ctx.transform(1, 0, -0.04, 1, 0, 0);
    else ctx.transform(1, 0, 0.04, 1, 0, 0);

    // Card fill
    ctx.fillStyle = isDead
      ? "rgba(180, 16, 36, 0.38)"
      : "rgba(255, 255, 255, 0.06)";
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 16);
    ctx.fill();

    // Card border
    ctx.strokeStyle = isDead
      ? "#ff1744"
      : isActive
        ? "#ff006e"
        : "rgba(255,255,255,0.18)";
    ctx.lineWidth = isActive || isDead ? 3.5 : 1.5;
    if (isActive || isDead) {
      ctx.shadowColor = isDead ? "#ff1744" : "#ff006e";
      ctx.shadowBlur = 16;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Avatar
    const ar = 58;
    const ay = -24;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, ay, ar, 0, Math.PI * 2);
    ctx.clip();
    if (avatar) {
      ctx.drawImage(avatar, -ar, ay - ar, ar * 2, ar * 2);
    } else {
      ctx.fillStyle = "#334155";
      ctx.fillRect(-ar, ay - ar, ar * 2, ar * 2);
    }
    if (isDead) {
      ctx.fillStyle = "rgba(220, 20, 40, 0.45)";
      ctx.fillRect(-ar, ay - ar, ar * 2, ar * 2);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, ay, ar, 0, Math.PI * 2);
    ctx.strokeStyle = isDead ? "#ff1744" : "rgba(255,255,255,0.65)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // DEAD text overlay on avatar
    if (isDead) {
      ctx.fillStyle = "#ff0000";
      ctx.font = "bold 40px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("DEAD", 0, ay + 2);
    }

    // Player display name
    const safeName = String(
      player.displayName || player.username || "Player",
    ).slice(0, 14);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 17px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(safeName, 0, 74);

    // Top pink tag pill (#456 / #001)
    ctx.fillStyle = "#ff006e";
    ctx.beginPath();
    ctx.roundRect(-38, -h / 2 - 14, 76, 28, 7);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px Arial, sans-serif";
    ctx.fillText(tag, 0, -h / 2);

    ctx.restore();
  };

  drawPlayerCard(
    p1,
    av1,
    68,
    142,
    168,
    250,
    "#456",
    turnUserId === p1.id && !eliminatedUserId,
    eliminatedUserId === p1.id,
  );
  drawPlayerCard(
    p2,
    av2,
    564,
    142,
    168,
    250,
    "#001",
    turnUserId === p2.id && !eliminatedUserId,
    eliminatedUserId === p2.id,
  );

  // Center 6-chamber revolver cylinder
  const cx = W / 2;
  const cy = 308;
  const cylR = 72;

  ctx.save();
  ctx.shadowColor = "#ff006e";
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, cylR, 0, Math.PI * 2);
  ctx.fillStyle = "#2b303a";
  ctx.fill();
  ctx.strokeStyle = "#ff006e";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Center silver pin
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fillStyle = "#cbd5e1";
  ctx.fill();

  // 6 chambers
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 6;
    const chx = cx + Math.cos(a) * 44;
    const chy = cy + Math.sin(a) * 44;
    const isCurrent = i === 0;
    ctx.beginPath();
    ctx.arc(chx, chy, 15, 0, Math.PI * 2);
    ctx.fillStyle = isCurrent ? "#78350f" : "#0b0f14";
    ctx.fill();
    ctx.strokeStyle = isCurrent ? "#facc15" : "#4b5563";
    ctx.lineWidth = isCurrent ? 3.5 : 2;
    ctx.stroke();
  }

  // Top ELIMINATED banner when someone dies
  if (eliminatedUserId) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ff0000";
    ctx.shadowColor = "rgba(255, 0, 0, 0.7)";
    ctx.shadowBlur = 18;
    ctx.font = "bold 52px Arial, sans-serif";
    ctx.fillText("ELIMINATED", W / 2, 76);
    ctx.restore();
  }

  return canvas.toBuffer("image/png");
}

function rrBuildButtons(game) {
  const activeState = game.turn === game.p1.id ? game.p1 : game.p2;
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`rr_act_${game.id}_shoot`)
        .setLabel("SHOOT")
        .setEmoji("🔫")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`rr_act_${game.id}_spin`)
        .setLabel(`SPIN (${activeState.spins})`)
        .setEmoji("🌀")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(activeState.spins <= 0),
      new ButtonBuilder()
        .setCustomId(`rr_act_${game.id}_pass`)
        .setLabel(`PASS (${activeState.passes})`)
        .setEmoji("➡️")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(activeState.passes <= 0),
    ),
  ];
}

async function startRussianRouletteGame(message, args) {
  const bet = gbxParseBet(args[0]);
  if (!bet || bet < 100) {
    return message.reply("Minimum stake is **$100**!");
  }

  const opponent = message.mentions.users.first();
  if (!opponent) {
    return message.reply("Mention someone to play with!");
  }
  if (opponent.bot) {
    return message.reply("Bots can't play Russian Roulette!");
  }
  if (opponent.id === message.author.id) {
    return message.reply("You can't play against yourself!");
  }

  const p1Bal = getBalance(message.author.id);
  if (p1Bal < bet) {
    return message.reply(
      `❌ You don't have enough balance! Current Balance: **${formatExact(p1Bal)}**`,
    );
  }
  const p2Bal = getBalance(opponent.id);
  if (p2Bal < bet) {
    return message.reply(
      `❌ **${opponent.username}** doesn't have enough balance for **${formatExact(bet)}**!`,
    );
  }

  const challengeId = crypto.randomBytes(4).toString("hex");
  RR_PENDING.set(challengeId, {
    id: challengeId,
    bet,
    p1: {
      id: message.author.id,
      username: message.author.username,
      displayName: message.member?.displayName || message.author.username,
      avatar: message.author.displayAvatarURL({ extension: "png", size: 256 }),
    },
    p2: {
      id: opponent.id,
      username: opponent.username,
      displayName:
        message.guild?.members?.cache?.get(opponent.id)?.displayName ||
        opponent.username,
      avatar: opponent.displayAvatarURL({ extension: "png", size: 256 }),
    },
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rr_acc_${challengeId}`)
      .setLabel(`Accept (${formatExact(bet)})`)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`rr_den_${challengeId}`)
      .setLabel("Deny")
      .setStyle(ButtonStyle.Danger),
  );

  const sent = await message.reply({
    content: `${opponent}, **${message.author.username}** challenged you to a **${formatExact(bet)} Russian Roulette** match!`,
    components: [row],
  });

  setTimeout(() => {
    if (RR_PENDING.has(challengeId)) {
      RR_PENDING.delete(challengeId);
      sent
        .edit({
          content: "⏰ Russian Roulette challenge expired.",
          components: [],
        })
        .catch(() => {});
    }
  }, 60 * 1000);
}

async function handleRussianRouletteInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const cid = interaction.customId;
  if (
    !cid.startsWith("rr_acc_") &&
    !cid.startsWith("rr_den_") &&
    !cid.startsWith("rr_act_")
  )
    return false;

  if (cid.startsWith("rr_den_")) {
    const id = cid.slice("rr_den_".length);
    const pending = RR_PENDING.get(id);
    if (!pending) {
      await interaction
        .reply({
          content: "⚠️ Challenge expired.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }
    if (interaction.user.id !== pending.p2.id) {
      await interaction
        .reply({
          content: "⚠️ Only the challenged player can deny.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }
    RR_PENDING.delete(id);
    await interaction
      .update({
        content: `❌ **${pending.p2.username}** denied the Russian Roulette challenge.`,
        components: [],
      })
      .catch(() => {});
    return true;
  }

  if (cid.startsWith("rr_acc_")) {
    const id = cid.slice("rr_acc_".length);
    const pending = RR_PENDING.get(id);
    if (!pending) {
      await interaction
        .reply({
          content: "⚠️ Challenge expired.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }
    if (interaction.user.id !== pending.p2.id) {
      await interaction
        .reply({
          content: "⚠️ Only the challenged player can accept.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return true;
    }

    const p1Bal = getBalance(pending.p1.id);
    const p2Bal = getBalance(pending.p2.id);
    if (p1Bal < pending.bet || p2Bal < pending.bet) {
      RR_PENDING.delete(id);
      await interaction
        .update({
          content: "❌ One of the players no longer has enough balance.",
          components: [],
        })
        .catch(() => {});
      return true;
    }

    RR_PENDING.delete(id);
    removeBalance(pending.p1.id, pending.bet);
    removeBalance(pending.p2.id, pending.bet);

    const game = {
      id,
      bet: pending.bet,
      pot: pending.bet * 2,
      p1: { ...pending.p1, spins: 1, passes: 1 },
      p2: { ...pending.p2, spins: 1, passes: 1 },
      turn: pending.p1.id,
      bulletIdx: Math.floor(Math.random() * 6),
      chamberIdx: 0,
      ended: false,
    };
    RR_GAMES.set(id, game);

    await interaction.deferUpdate();
    const buf = await rrDrawCanvas({
      p1: game.p1,
      p2: game.p2,
      turnUserId: game.turn,
      chamberIdx: game.chamberIdx,
    });
    const file = new AttachmentBuilder(buf, { name: "russianroulette.png" });
    await interaction
      .editReply({
        content: `Welcome to the game, #456 and #001.\n**${game.p1.username}**, choose your fate...`,
        files: [file],
        components: rrBuildButtons(game),
      })
      .catch(() => {});
    return true;
  }

  // Action buttons: shoot / spin / pass
  const parts = cid.split("_");
  const id = parts[2];
  const action = parts[3];
  const game = RR_GAMES.get(id);

  if (!game || game.ended) {
    await interaction
      .reply({
        content: "⚠️ This match has already ended.",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }
  if (interaction.user.id !== game.turn) {
    await interaction
      .reply({
        content: "⚠️ It's not your turn!",
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
    return true;
  }

  const cur = game.turn === game.p1.id ? game.p1 : game.p2;
  const opp = game.turn === game.p1.id ? game.p2 : game.p1;

  await interaction.deferUpdate();

  if (action === "spin") {
    if (cur.spins <= 0) return true;
    cur.spins -= 1;
    game.chamberIdx = Math.floor(Math.random() * 6);
    const buf = await rrDrawCanvas({
      p1: game.p1,
      p2: game.p2,
      turnUserId: game.turn,
      chamberIdx: game.chamberIdx,
    });
    const file = new AttachmentBuilder(buf, { name: "russianroulette.png" });
    await interaction
      .editReply({
        content: `🌀 **${cur.username}** spun the cylinder!\n**${cur.username}**, choose your fate...`,
        files: [file],
        components: rrBuildButtons(game),
      })
      .catch(() => {});
    return true;
  }

  if (action === "pass") {
    if (cur.passes <= 0) return true;
    cur.passes -= 1;
    game.turn = opp.id;
    const buf = await rrDrawCanvas({
      p1: game.p1,
      p2: game.p2,
      turnUserId: game.turn,
      chamberIdx: game.chamberIdx,
    });
    const file = new AttachmentBuilder(buf, { name: "russianroulette.png" });
    await interaction
      .editReply({
        content: `➡️ **${cur.username}** passed the revolver to **${opp.username}**!\n**${opp.username}**, choose your fate...`,
        files: [file],
        components: rrBuildButtons(game),
      })
      .catch(() => {});
    return true;
  }

  if (action === "shoot") {
    if (game.chamberIdx === game.bulletIdx) {
      game.ended = true;
      RR_GAMES.delete(id);
      addBalance(opp.id, game.pot);
      const buf = await rrDrawCanvas({
        p1: game.p1,
        p2: game.p2,
        turnUserId: game.turn,
        chamberIdx: game.chamberIdx,
        eliminatedUserId: cur.id,
      });
      const file = new AttachmentBuilder(buf, { name: "russianroulette.png" });
      await interaction
        .editReply({
          content: `💥 **BANG!** **${cur.username}** has been eliminated!\n🏆 **${opp.username}** wins **${formatExact(game.pot)}**!`,
          files: [file],
          components: [],
        })
        .catch(() => {});
      return true;
    }

    game.chamberIdx = (game.chamberIdx + 1) % 6;
    game.turn = opp.id;
    const buf = await rrDrawCanvas({
      p1: game.p1,
      p2: game.p2,
      turnUserId: game.turn,
      chamberIdx: game.chamberIdx,
    });
    const file = new AttachmentBuilder(buf, { name: "russianroulette.png" });
    await interaction
      .editReply({
        content: `*Click!* **${cur.username}** survived.\n**${opp.username}**, choose your fate...`,
        files: [file],
        components: rrBuildButtons(game),
      })
      .catch(() => {});
    return true;
  }

  return true;
}

module.exports = {
  STARTING_BALANCE,
  getBalance,
  setBalance,
  addBalance,
  removeBalance,
  formatCompact,
  formatExact,
  createBalanceEmbed,
  handleBalanceCommand,
  COMMAND_HANDLERS,
  COMMANDS_LIST,
  HELP_CATEGORIES,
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
};
