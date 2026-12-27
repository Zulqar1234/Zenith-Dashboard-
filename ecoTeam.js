"use strict";

// ==========================================
// ZENITH™ — ECOTOP ADVANCED ECONOMY TEAM SYSTEM
// Prefix: ~eteam / .eteam (alias: ~et / .et)
//
// Integrates directly with ./commandDeffins wallet:
//   getBalance, addBalance, removeBalance, formatExact, formatCompact
// Persistent atomic JSON storage (15 collections) in ./data/eteam/
// ==========================================

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags,
} = require("discord.js");
const {
  getBalance,
  addBalance,
  removeBalance,
  formatExact,
  formatCompact,
} = require("./commandDeffins");

// ==========================================
// STORAGE (15 COLLECTIONS — ATOMIC JSON WRITES)
// ==========================================

const DATA_DIR = path.join(__dirname, "data", "eteam");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const FILES = {
  teams: path.join(DATA_DIR, "teams.json"),
  teamMembers: path.join(DATA_DIR, "teamMembers.json"),
  teamRoles: path.join(DATA_DIR, "teamRoles.json"),
  teamPermissions: path.join(DATA_DIR, "teamPermissions.json"),
  teamBank: path.join(DATA_DIR, "teamBank.json"),
  teamTransactions: path.join(DATA_DIR, "teamTransactions.json"),
  memberContributions: path.join(DATA_DIR, "memberContributions.json"),
  memberLosses: path.join(DATA_DIR, "memberLosses.json"),
  teamMilestones: path.join(DATA_DIR, "teamMilestones.json"),
  teamRewards: path.join(DATA_DIR, "teamRewards.json"),
  teamGames: path.join(DATA_DIR, "teamGames.json"),
  teamMissions: path.join(DATA_DIR, "teamMissions.json"),
  teamAchievements: path.join(DATA_DIR, "teamAchievements.json"),
  teamSettings: path.join(DATA_DIR, "teamSettings.json"),
  teamAuditLogs: path.join(DATA_DIR, "teamAuditLogs.json"),
  teamInvites: path.join(DATA_DIR, "teamInvites.json"),
  withdrawRequests: path.join(DATA_DIR, "withdrawRequests.json"),
  teamWars: path.join(DATA_DIR, "teamWars.json"),
  teamHeists: path.join(DATA_DIR, "teamHeists.json"),
};

function readStore(name, fallback = {}) {
  const filePath = FILES[name];
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch (error) {
    console.error(`[EcoTeam] Failed to read ${name}.json:`, error.message);
    return fallback;
  }
}

function writeStore(name, data) {
  const filePath = FILES[name];
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch (error) {
    console.error(`[EcoTeam] Failed to write ${name}.json:`, error.message);
  }
}

// ==========================================
// MUTEX LOCK (ANTI-RACE / ATOMIC FINANCIAL OPS)
// ==========================================

const teamLocks = new Map();
const usedIdempotencyKeys = new Set();

async function withTeamLock(lockKey, fn) {
  const key = String(lockKey || "global");
  const prev = teamLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  teamLocks.set(
    key,
    prev.then(() => next),
  );
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (teamLocks.get(key) === next) {
      teamLocks.delete(key);
    }
  }
}

function uid(prefix = "tx") {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

function claimTxKey(key) {
  if (usedIdempotencyKeys.has(key)) return false;
  usedIdempotencyKeys.add(key);
  if (usedIdempotencyKeys.size > 5000) {
    const first = usedIdempotencyKeys.values().next().value;
    usedIdempotencyKeys.delete(first);
  }
  return true;
}

// ==========================================
// DEFAULTS & CONSTANTS
// ==========================================

const DEFAULT_MILESTONES = [
  { key: "1M", threshold: 1_000_000, baseReward: 100_000 },
  { key: "10M", threshold: 10_000_000, baseReward: 750_000 },
  { key: "50M", threshold: 50_000_000, baseReward: 3_000_000 },
  { key: "100M", threshold: 100_000_000, baseReward: 7_500_000 },
  { key: "250M", threshold: 250_000_000, baseReward: 18_000_000 },
  { key: "500M", threshold: 500_000_000, baseReward: 35_000_000 },
  { key: "1B", threshold: 1_000_000_000, baseReward: 75_000_000 },
  { key: "5B", threshold: 5_000_000_000, baseReward: 350_000_000 },
  { key: "10B", threshold: 10_000_000_000, baseReward: 750_000_000 },
];

const SUPPORTED_GAMES = ["coinflip", "dice", "crash", "highlow"];
const MIN_TEAM_GAME_BET = 100_000; // Minimum 100K for play, war, and heist

const PERMISSION_KEYS = [
  "invite",
  "kick",
  "settings",
  "viewBank",
  "viewHistory",
  "manageMissions",
  "approveWithdraw",
  "playGames",
  "withdraw",
];

const MISSION_TEMPLATES = [
  {
    id: "d_deposit_1m",
    scope: "daily",
    title: "Daily Treasury Push",
    desc: "Deposit a total of $1,000,000 into the team bank today.",
    metric: "depositAmount",
    target: 1_000_000,
    rewardMoney: 150_000,
    rewardXp: 250,
  },
  {
    id: "d_games_10",
    scope: "daily",
    title: "Daily High Rollers",
    desc: "Play 10 team-funded games today.",
    metric: "gamesPlayed",
    target: 10,
    rewardMoney: 100_000,
    rewardXp: 200,
  },
  {
    id: "d_active_3",
    scope: "daily",
    title: "Daily Squad Check-In",
    desc: "Have 3 members perform a team action today.",
    metric: "activeMembers",
    target: 3,
    rewardMoney: 80_000,
    rewardXp: 150,
  },
  {
    id: "w_deposit_10m",
    scope: "weekly",
    title: "Vault Builder",
    desc: "Deposit $10,000,000 into the team bank this week.",
    metric: "depositAmount",
    target: 10_000_000,
    rewardMoney: 1_000_000,
    rewardXp: 1200,
  },
  {
    id: "w_games_100",
    scope: "weekly",
    title: "Casino Marathon",
    desc: "Complete 100 team games this week.",
    metric: "gamesPlayed",
    target: 100,
    rewardMoney: 1_250_000,
    rewardXp: 1500,
  },
  {
    id: "w_balance_50m",
    scope: "weekly",
    title: "Fifty Million Club",
    desc: "Reach a $50,000,000 team bank balance.",
    metric: "bankBalance",
    target: 50_000_000,
    rewardMoney: 2_500_000,
    rewardXp: 2000,
  },
];

const TAG_SHOP = [
  {
    id: "bronze",
    name: "Bronze Tag",
    emoji: "🥉",
    price: 1_000_000,
    extraMembers: 0,
    xpBoost: 0,
    milestoneBonus: 0,
    customEmoji: true,
    color: 0xcd7f32,
    perk: "Custom/Nitro emoji tag slot",
  },
  {
    id: "silver",
    name: "Silver Tag",
    emoji: "🥈",
    price: 10_000_000,
    extraMembers: 1,
    xpBoost: 0.03,
    milestoneBonus: 0,
    customEmoji: true,
    color: 0xc0c0c0,
    perk: "+1 Member Slot, +3% Team XP",
  },
  {
    id: "gold",
    name: "Gold Tag",
    emoji: "🥇",
    price: 50_000_000,
    extraMembers: 1,
    xpBoost: 0.05,
    milestoneBonus: 0.02,
    customEmoji: true,
    color: 0xffd700,
    perk: "+1 Member Slot, +5% XP, +2% Milestone",
  },
  {
    id: "platinum",
    name: "Platinum Tag",
    emoji: "💎",
    price: 250_000_000,
    extraMembers: 2,
    xpBoost: 0.08,
    milestoneBonus: 0.04,
    customEmoji: true,
    color: 0x38bdf8,
    perk: "+2 Member Slots, +8% XP, +4% Milestone",
  },
  {
    id: "diamond",
    name: "Diamond Tag",
    emoji: "💠",
    price: 1_000_000_000,
    extraMembers: 2,
    xpBoost: 0.12,
    milestoneBonus: 0.06,
    customEmoji: true,
    color: 0x818cf8,
    perk: "+2 Member Slots, +12% XP, +6% Milestone",
  },
  {
    id: "mythic",
    name: "Mythic Tag",
    emoji: "🔥",
    price: 5_000_000_000,
    extraMembers: 3,
    xpBoost: 0.18,
    milestoneBonus: 0.08,
    customEmoji: true,
    color: 0xf97316,
    perk: "+3 Member Slots, +18% XP, +8% Milestone",
  },
  {
    id: "titan",
    name: "Titan Tag",
    emoji: "⚡",
    price: 15_000_000_000,
    extraMembers: 4,
    xpBoost: 0.25,
    milestoneBonus: 0.1,
    customEmoji: true,
    color: 0xfacc15,
    perk: "+4 Member Slots, +25% XP, +10% Milestone",
  },
  {
    id: "emperor",
    name: "Emperor Tag",
    emoji: "<:Emperor Tag:1499756438120304852>",
    price: 30_000_000_000,
    extraMembers: 5,
    xpBoost: 0.5,
    milestoneBonus: 0.15,
    customEmoji: true,
    color: 0xec4899,
    perk: "ULTIMATE Prestige, +5 Slots, +50% XP, +15% Milestone",
  },
];

function getEquippedTagTier(team) {
  if (!team || !team.equippedTag) return null;
  return TAG_SHOP.find((t) => t.id === team.equippedTag) || null;
}

function getEffectiveMaxMembers(team, settings) {
  const tier = getEquippedTagTier(team);
  return settings.maxMembers + (tier ? tier.extraMembers : 0);
}

function formatTeamTagDisplay(team) {
  const tier = getEquippedTagTier(team);
  const icon = team.customEmoji || (tier ? tier.emoji : "");
  const tierLabel = tier ? ` • ${tier.name.toUpperCase()}` : "";
  return `${icon ? icon + " " : ""}[${team.tag}]${tierLabel}`;
}

function formatTeamTagShort(team) {
  const tier = getEquippedTagTier(team);
  const icon = team.customEmoji || (tier ? tier.emoji : "");
  return `${icon ? icon + " " : ""}\`[${team.tag}]\``;
}

const ACHIEVEMENTS = [
  {
    id: "first_team",
    name: "Squad Formed",
    desc: "Create your team",
    badge: "🛡️",
  },
  {
    id: "full_squad",
    name: "Full House",
    desc: "Reach 10 members",
    badge: "👥",
  },
  {
    id: "first_million",
    name: "First Million",
    desc: "Hold $1M in team bank",
    badge: "💰",
  },
  {
    id: "hundred_games",
    name: "High Rollers",
    desc: "Play 100 team games",
    badge: "🎲",
  },
  {
    id: "level_5",
    name: "Rising Empire",
    desc: "Reach Team Level 5",
    badge: "⭐",
  },
  {
    id: "level_10",
    name: "Eco Legends",
    desc: "Reach Team Level 10",
    badge: "👑",
  },
];

const DEFAULT_SETTINGS = {
  creationFee: 200_000,
  maxMembers: 10,
  inviteExpiryHours: 24,
  defaultBankLimit: 50_000_000_000,
  defaultWithdrawLimit: 10_000_000,
  gamesEnabled: true,
  milestones: DEFAULT_MILESTONES,
  // Loss penalty factor when computing adjusted milestone reward entitlement:
  // entitlement = baseReward * clamp(1 + netContribution / max(1, threshold), 0, 1.25)
  // If netContribution < 0, entitlement scales down proportionally (never below 0).
  negativePenaltyRatio: 1.0,
};

function getGlobalSettings(guildId) {
  const all = readStore("teamSettings", {});
  const g = all[String(guildId)] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...g,
    milestones:
      Array.isArray(g.milestones) && g.milestones.length
        ? g.milestones
        : DEFAULT_MILESTONES.map((m) => ({ ...m })),
  };
}

function saveGlobalSettings(guildId, patch) {
  const all = readStore("teamSettings", {});
  const current = getGlobalSettings(guildId);
  all[String(guildId)] = { ...current, ...patch };
  writeStore("teamSettings", all);
  return all[String(guildId)];
}

// ==========================================
// HELPERS
// ==========================================

function isServerAdmin(member, guild) {
  if (!member || !guild) return false;
  const envOwner = String(process.env.OWNER_ID || "").trim();
  if (envOwner && member.id === envOwner) return true;
  if (member.id === guild.ownerId) return true;
  return Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
}

function parseAmount(raw, available = 0) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim().toLowerCase().replace(/[$,_]/g, "");
  if (!s) return null;
  if (s === "all" || s === "max")
    return available > 0 ? Math.floor(available) : null;
  if (s === "half") return available >= 2 ? Math.floor(available / 2) : null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m|b)?$/);
  if (!m) return null;
  let val = Number(m[1]);
  if (m[2] === "k") val *= 1_000;
  if (m[2] === "m") val *= 1_000_000;
  if (m[2] === "b") val *= 1_000_000_000;
  val = Math.floor(val);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function parseUserId(raw, message) {
  const mentioned = message?.mentions?.users?.first?.();
  if (mentioned && (!raw || String(raw).includes(mentioned.id)))
    return mentioned.id;
  if (!raw) return null;
  const clean = String(raw)
    .replace(/[<@!>]/g, "")
    .trim();
  return /^\d{17,20}$/.test(clean) ? clean : null;
}

function progressBar(current, target, len = 12) {
  const ratio = Math.max(0, Math.min(1, target > 0 ? current / target : 0));
  const filled = Math.round(ratio * len);
  return `${"█".repeat(filled)}${"░".repeat(len - filled)} ${Math.round(ratio * 100)}%`;
}

function xpForLevel(level) {
  return Math.max(500, Math.floor(500 * Math.pow(Math.max(1, level), 1.45)));
}

function getLevelInfo(xp = 0) {
  let lvl = 1;
  let remaining = Math.max(0, Math.floor(Number(xp) || 0));
  while (remaining >= xpForLevel(lvl) && lvl < 100) {
    remaining -= xpForLevel(lvl);
    lvl++;
  }
  return {
    level: lvl,
    currentXp: remaining,
    neededXp: xpForLevel(lvl),
    totalXp: xp,
  };
}

function dateKey(scope) {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  if (scope === "daily") return `${y}-${m}-${d}`;
  // ISO week approximation
  const jan1 = new Date(Date.UTC(y, 0, 1));
  const week = Math.ceil(((now - jan1) / 86400000 + jan1.getUTCDay() + 1) / 7);
  return `${y}-W${String(week).padStart(2, "0")}`;
}

function defaultMemberPerms(role) {
  if (role === "owner") {
    return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
  }
  if (role === "admin") {
    return {
      invite: true,
      kick: false,
      settings: false,
      viewBank: true,
      viewHistory: true,
      manageMissions: true,
      approveWithdraw: false,
      playGames: true,
      withdraw: false,
    };
  }
  return {
    invite: false,
    kick: false,
    settings: false,
    viewBank: true,
    viewHistory: false,
    manageMissions: false,
    approveWithdraw: false,
    playGames: true,
    withdraw: false,
  };
}

function getTeamById(teamId) {
  const teams = readStore("teams", {});
  return teams[teamId] || null;
}

function findTeam(guildId, query) {
  if (!query) return null;
  const q = String(query).trim().toLowerCase();
  const teams = readStore("teams", {});
  return (
    Object.values(teams).find(
      (t) =>
        t.guildId === String(guildId) &&
        !t.disbanded &&
        (t.id.toLowerCase() === q ||
          t.name.toLowerCase() === q ||
          t.tag.toLowerCase() === q),
    ) || null
  );
}

function getUserTeam(guildId, userId) {
  const members = readStore("teamMembers", {});
  const rec = members[`${guildId}:${userId}`];
  if (!rec) return null;
  const team = getTeamById(rec.teamId);
  if (!team || team.disbanded) return null;
  return { team, member: rec };
}

function getTeamMembersList(teamId) {
  const members = readStore("teamMembers", {});
  return Object.values(members).filter((m) => m.teamId === teamId);
}

function getMemberRole(teamId, userId) {
  const roles = readStore("teamRoles", {});
  return roles[`${teamId}:${userId}`] || "member";
}

function getMemberPerms(teamId, userId) {
  const role = getMemberRole(teamId, userId);
  if (role === "owner") return defaultMemberPerms("owner");
  const perms = readStore("teamPermissions", {});
  return {
    ...defaultMemberPerms(role),
    ...(perms[`${teamId}:${userId}`] || {}),
  };
}

function hasTeamPerm(teamId, userId, permKey) {
  const role = getMemberRole(teamId, userId);
  if (role === "owner") return true;
  const p = getMemberPerms(teamId, userId);
  return Boolean(p[permKey]);
}

function getTeamBank(teamId) {
  const banks = readStore("teamBank", {});
  if (!banks[teamId]) {
    banks[teamId] = {
      teamId,
      balance: 0,
      peakBalance: 0,
      totalDeposits: 0,
      totalWithdrawals: 0,
      totalGameLosses: 0,
      totalGameWins: 0,
      totalGamesPlayed: 0,
      updatedAt: Date.now(),
    };
    writeStore("teamBank", banks);
  }
  return banks[teamId];
}

function saveTeamBank(teamId, bank) {
  const banks = readStore("teamBank", {});
  bank.updatedAt = Date.now();
  banks[teamId] = bank;
  writeStore("teamBank", banks);
}

function getContribution(teamId, userId) {
  const contribs = readStore("memberContributions", {});
  const key = `${teamId}:${userId}`;
  if (!contribs[key]) {
    contribs[key] = {
      teamId,
      userId: String(userId),
      deposits: 0,
      withdrawals: 0,
      losses: 0,
      wins: 0,
      gamesPlayed: 0,
      withdrawLimit: null,
      betLimit: null,
      canPlayGames: true,
      lastActiveAt: Date.now(),
    };
  }
  const c = contribs[key];
  c.netContribution = c.deposits - c.losses - c.withdrawals;
  return c;
}

function saveContribution(teamId, userId, record) {
  const contribs = readStore("memberContributions", {});
  record.netContribution = record.deposits - record.losses - record.withdrawals;
  record.lastActiveAt = Date.now();
  contribs[`${teamId}:${userId}`] = record;
  writeStore("memberContributions", contribs);
}

function addAuditLog(guildId, teamId, actorId, action, detail) {
  const logs = readStore("teamAuditLogs", {});
  const arr = Array.isArray(logs[guildId]) ? logs[guildId] : [];
  arr.push({
    id: uid("aud"),
    teamId: teamId || null,
    actorId: String(actorId),
    action,
    detail: String(detail || "").slice(0, 400),
    at: Date.now(),
  });
  logs[guildId] = arr.slice(-500);
  writeStore("teamAuditLogs", logs);
}

function addTransaction(teamId, entry) {
  const txs = readStore("teamTransactions", {});
  const arr = Array.isArray(txs[teamId]) ? txs[teamId] : [];
  const rec = {
    id: entry.id || uid("tx"),
    teamId,
    userId: String(entry.userId),
    type: entry.type, // deposit | withdraw | game_win | game_loss | milestone | mission | admin
    amount: Math.floor(Number(entry.amount) || 0),
    prevBalance: Math.floor(Number(entry.prevBalance) || 0),
    newBalance: Math.floor(Number(entry.newBalance) || 0),
    note: String(entry.note || "").slice(0, 240),
    at: Date.now(),
  };
  arr.push(rec);
  txs[teamId] = arr.slice(-400);
  writeStore("teamTransactions", txs);
  return rec;
}

function addTeamXp(guildId, teamId, amount) {
  const teams = readStore("teams", {});
  const team = teams[teamId];
  if (!team) return null;
  const oldLvl = getLevelInfo(team.xp || 0).level;
  const _tier = getEquippedTagTier(team);
  const _boosted = Math.floor(
    (Number(amount) || 0) * (1 + (_tier ? _tier.xpBoost : 0)),
  );
  team.xp = Math.max(0, (team.xp || 0) + _boosted);
  const info = getLevelInfo(team.xp);
  team.level = info.level;
  team.lastActiveAt = Date.now();
  teams[teamId] = team;
  writeStore("teams", teams);

  // Unlock level achievements
  if (info.level >= 5) unlockAchievement(teamId, "level_5");
  if (info.level >= 10) unlockAchievement(teamId, "level_10");

  return { oldLvl, newLvl: info.level, leveledUp: info.level > oldLvl, info };
}

function unlockAchievement(teamId, achievementId) {
  const store = readStore("teamAchievements", {});
  const list = Array.isArray(store[teamId]) ? store[teamId] : [];
  if (list.some((a) => a.id === achievementId)) return false;
  const meta = ACHIEVEMENTS.find((a) => a.id === achievementId);
  if (!meta) return false;
  list.push({
    id: meta.id,
    name: meta.name,
    badge: meta.badge,
    unlockedAt: Date.now(),
  });
  store[teamId] = list;
  writeStore("teamAchievements", store);
  return true;
}

function bumpMissionProgress(
  teamId,
  userId,
  metric,
  delta = 1,
  bankBalance = null,
) {
  const store = readStore("teamMissions", {});
  const tm = store[teamId] || {
    active: {},
    completed: {},
    dailyActive: {},
    weeklyActive: {},
  };
  const dk = dateKey("daily");
  const wk = dateKey("weekly");

  if (!tm.dailyActive[dk]) tm.dailyActive[dk] = [];
  if (!tm.dailyActive[dk].includes(String(userId)))
    tm.dailyActive[dk].push(String(userId));
  if (!tm.weeklyActive[wk]) tm.weeklyActive[wk] = [];
  if (!tm.weeklyActive[wk].includes(String(userId)))
    tm.weeklyActive[wk].push(String(userId));

  for (const tpl of MISSION_TEMPLATES) {
    const pKey = tpl.scope === "daily" ? `${tpl.id}:${dk}` : `${tpl.id}:${wk}`;
    if (tm.completed[pKey]) continue;
    const entry = tm.active[pKey] || {
      id: tpl.id,
      scope: tpl.scope,
      period: tpl.scope === "daily" ? dk : wk,
      progress: 0,
      accepted: true,
      readyToClaim: false,
    };
    if (tpl.metric === metric) {
      entry.progress = Math.min(tpl.target, entry.progress + delta);
    } else if (tpl.metric === "activeMembers") {
      entry.progress = Math.min(
        tpl.target,
        (tpl.scope === "daily" ? tm.dailyActive[dk] : tm.weeklyActive[wk])
          .length,
      );
    } else if (tpl.metric === "bankBalance" && bankBalance !== null) {
      entry.progress = Math.min(
        tpl.target,
        Math.max(entry.progress, bankBalance),
      );
    }
    if (entry.progress >= tpl.target) entry.readyToClaim = true;
    tm.active[pKey] = entry;
  }

  store[teamId] = tm;
  writeStore("teamMissions", store);
}

// ==========================================
// MILESTONE REWARD CALCULATION
// Equal base reward per member, transparently adjusted by individual
// Net Contribution = Deposits - Attributed Losses - Withdrawals.
// NEVER silently takes another member's share to cover someone's loss.
// ==========================================

function calculateMemberEntitlement(
  baseReward,
  milestoneThreshold,
  contrib,
  penaltyRatio = 1.0,
) {
  const net = contrib.deposits - contrib.losses - contrib.withdrawals;
  if (net >= 0) {
    return {
      baseReward,
      netContribution: net,
      multiplier: 1.0,
      finalReward: baseReward,
      reason: "Full equal base reward (no net loss/over-withdrawal)",
    };
  }
  const deficitRatio = Math.min(
    1,
    (Math.abs(net) / Math.max(1, milestoneThreshold)) * penaltyRatio,
  );
  const multiplier = Math.max(0, Number((1 - deficitRatio).toFixed(4)));
  const finalReward = Math.floor(baseReward * multiplier);
  return {
    baseReward,
    netContribution: net,
    multiplier,
    finalReward,
    reason: `Adjusted by net deficit (${formatCompact(net)})`,
  };
}

function checkAndAwardMilestones(guildId, teamId) {
  const settings = getGlobalSettings(guildId);
  const bank = getTeamBank(teamId);
  const msStore = readStore("teamMilestones", {});
  const rewardStore = readStore("teamRewards", {});
  const completed = msStore[teamId] || {};
  const newlyCompleted = [];

  for (const m of settings.milestones) {
    if (completed[m.key]) continue;
    // Anti-farming: milestone must be reached by real balance
    if (
      bank.balance >= m.threshold &&
      bank.totalDeposits >= m.threshold * 0.25
    ) {
      completed[m.key] = {
        key: m.key,
        threshold: m.threshold,
        baseReward: m.baseReward,
        completedAt: Date.now(),
        balanceAtCompletion: bank.balance,
      };
      newlyCompleted.push(m);

      // Build individual reward records for all current members
      const members = getTeamMembersList(teamId);
      const tRewards = Array.isArray(rewardStore[teamId])
        ? rewardStore[teamId]
        : [];
      const _msTeam = getTeamById(teamId);
      const _msTier = getEquippedTagTier(_msTeam);
      const _effectiveBaseReward = Math.floor(
        m.baseReward * (1 + (_msTier ? _msTier.milestoneBonus : 0)),
      );
      for (const mem of members) {
        const contrib = getContribution(teamId, mem.userId);
        const calc = calculateMemberEntitlement(
          _effectiveBaseReward,
          m.threshold,
          contrib,
          settings.negativePenaltyRatio,
        );
        tRewards.push({
          id: uid("rew"),
          teamId,
          userId: mem.userId,
          milestoneKey: m.key,
          baseReward: calc.baseReward,
          netContribution: calc.netContribution,
          multiplier: calc.multiplier,
          finalReward: calc.finalReward,
          reason: calc.reason,
          claimed: false,
          createdAt: Date.now(),
        });
      }
      rewardStore[teamId] = tRewards;

      addTransaction(teamId, {
        userId: "SYSTEM",
        type: "milestone",
        amount: m.baseReward,
        prevBalance: bank.balance,
        newBalance: bank.balance,
        note: `Milestone ${m.key} unlocked! Individual rewards generated.`,
      });
      addTeamXp(guildId, teamId, 500);
      addAuditLog(
        guildId,
        teamId,
        "SYSTEM",
        "MILESTONE_UNLOCKED",
        `${m.key} at ${formatExact(bank.balance)}`,
      );
    }
  }

  if (newlyCompleted.length > 0) {
    msStore[teamId] = completed;
    writeStore("teamMilestones", msStore);
    writeStore("teamRewards", rewardStore);
    if (bank.balance >= 1_000_000) unlockAchievement(teamId, "first_million");
  }

  return newlyCompleted;
}

// ==========================================
// DASHBOARD & EMBED BUILDERS
// ==========================================

function buildTeamDashboardEmbed(guild, team, members) {
  const settings = getGlobalSettings(guild.id);
  const bank = getTeamBank(team.id);
  const lvl = getLevelInfo(team.xp || 0);
  const msStore = readStore("teamMilestones", {});
  const completedKeys = Object.keys(msStore[team.id] || {});
  const nextMilestone = settings.milestones.find(
    (m) => !completedKeys.includes(m.key),
  );
  const lastMilestone = [...settings.milestones]
    .reverse()
    .find((m) => completedKeys.includes(m.key));
  const txs = (readStore("teamTransactions", {})[team.id] || [])
    .slice(-4)
    .reverse();

  const admins = [];
  const memberLines =
    members
      .map((m) => {
        const r = getMemberRole(team.id, m.userId);
        const badge =
          r === "owner" ? "👑 Owner" : r === "admin" ? "🛡️ Admin" : "👤 Member";
        if (r === "admin") admins.push(`<@${m.userId}>`);
        const c = getContribution(team.id, m.userId);
        return `${badge} • <@${m.userId}> — Net: \`${formatCompact(c.netContribution)}\``;
      })
      .join("\n") || "None";

  const recentTxText = txs.length
    ? txs
        .map((t) => {
          const who = t.userId === "SYSTEM" ? "SYSTEM" : `<@${t.userId}>`;
          return `• \`${t.type}\` **${formatCompact(t.amount)}** — ${who} (${t.note})`;
        })
        .join("\n")
    : "No transactions yet.";

  const nextTarget = nextMilestone
    ? nextMilestone.threshold
    : bank.balance || 1;
  const statusTag = team.banned
    ? "🚫 BANNED"
    : team.frozen
      ? "🧊 FROZEN"
      : team.visibility.toUpperCase();

  return new EmbedBuilder()
    .setColor(
      team.banned
        ? 0xef4444
        : team.frozen
          ? 0x38bdf8
          : getEquippedTagTier(team)?.color || 0xf59e0b,
    )
    .setTitle(
      `🏆 TEAM ${team.name.toUpperCase()} — ${formatTeamTagDisplay(team)}`,
    )
    .setDescription(
      `**Status:** \`${statusTag}\` • **Owner:** <@${team.ownerId}> • **Members:** \`${members.length}/${getEffectiveMaxMembers(team, settings)}\`\n` +
        `**Admins:** ${admins.length ? admins.join(", ") : "None"}`,
    )
    .addFields(
      {
        name: "🏦 Shared Team Bank",
        value:
          `**Balance:** \`${formatExact(bank.balance)}\` (${formatCompact(bank.balance)})\n` +
          `**Deposits:** \`${formatCompact(bank.totalDeposits)}\` • **Losses:** \`${formatCompact(bank.totalGameLosses)}\``,
        inline: true,
      },
      {
        name: "⭐ Level & XP",
        value:
          `**Level ${lvl.level}** (\`${lvl.currentXp}/${lvl.neededXp} XP\`)\n` +
          `\`${progressBar(lvl.currentXp, lvl.neededXp, 10)}\``,
        inline: true,
      },
      {
        name: "🎯 Milestone Progress",
        value:
          `**Current:** \`${lastMilestone ? lastMilestone.key : "None"}\` • **Next:** \`${nextMilestone ? nextMilestone.key : "MAXED"}\`\n` +
          `\`${progressBar(bank.balance, nextTarget, 16)}\``,
        inline: false,
      },
      {
        name: `👥 Members (${members.length})`,
        value: memberLines.slice(0, 1024),
        inline: false,
      },
      {
        name: "📜 Recent Transactions",
        value: recentTxText.slice(0, 1024),
        inline: false,
      },
    )
    .setFooter({ text: `Zenith EcoTop Team System • ID: ${team.id}` })
    .setTimestamp();
}

function buildHelpEmbed(prefix = "~") {
  return new EmbedBuilder()
    .setColor(0xf97316)
    .setTitle("🏆 EcoTop Team System — Commands")
    .setDescription(
      "Shared bank, roles, permissions, individual loss tracking, milestones, missions & leaderboards.",
    )
    .addFields(
      {
        name: "👥 Team Management",
        value:
          `\`${prefix}eteam create <name> <tag> <public|private>\`\n` +
          `\`${prefix}eteam list\` • \`${prefix}eteam info [team]\`\n` +
          `\`${prefix}eteam join <team>\` • \`${prefix}eteam leave\`\n` +
          `\`${prefix}eteam invite <@user>\` • \`${prefix}eteam accept|deny <team>\`\n` +
          `\`${prefix}eteam kick <@user>\` • \`${prefix}eteam transfer <@user>\` • \`${prefix}eteam disband\``,
      },
      {
        name: "🛡️ Roles & Permissions",
        value:
          `\`${prefix}eteam role [@user]\` • \`${prefix}eteam roles\`\n` +
          `\`${prefix}eteam promote|demote|admin <@user>\`\n` +
          `\`${prefix}eteam permissions [@user]\`\n` +
          `\`${prefix}eteam permission <@user> <perm> <on|off>\``,
      },
      {
        name: "🏦 Bank & Tracking",
        value:
          `\`${prefix}eteam bank\` • \`${prefix}eteam balance\`\n` +
          `\`${prefix}eteam deposit <amt>\` • \`${prefix}eteam withdraw <amt>\`\n` +
          `\`${prefix}eteam history\` • \`${prefix}eteam transactions\` • \`${prefix}eteam tracking\`\n` +
          `\`${prefix}eteam limits [set <@user> <withdraw|bet> <amt>]\``,
      },
      {
        name: "🎲 Games, Milestones & Missions",
        value:
          `\`${prefix}eteam box <bet>\` — Mystery Box (Min 100K, 5 boxes: 0x/2x/5x/20x!)\n` +
          `\`${prefix}eteam penalty <bet>\` — Animated Penalty Shootout (Min 100K, 2x→16x!)\n` +
          `\`${prefix}eteam bomb <bet>\` — Extreme Risk Bomb Wire (Min 100K, 3x → 9x → 27x!)\n` +
          `\`${prefix}eteam heist <bet>\` — Co-op Team Heist (Min 100K, more members = higher win!)\n` +
          `\`${prefix}eteam war <team> <bet>\` — 3-round Team War (Min 100K, winner takes 2× bet!)\n` +
          `\`${prefix}eteam play <coinflip|dice|crash|highlow> <bet> [choice]\`\n` +
          `\`${prefix}eteam games <on|off|maxbet|disable|enable|limit|allow>\`\n` +
          `\`${prefix}eteam milestones\` • \`${prefix}eteam rewards\` • \`${prefix}eteam claim\` • \`${prefix}eteam rewardinfo\`\n` +
          `\`${prefix}eteam missions\` • \`${prefix}eteam daily\` • \`${prefix}eteam weekly\` • \`${prefix}eteam mission claim\``,
      },
      {
        name: "📈 Levels, Leaderboards & Admin",
        value:
          `\`${prefix}eteam tags\` • \`${prefix}eteam buytag <tier>\` • \`${prefix}eteam equiptag <tier>\`\n` +
          `\`${prefix}eteam tag <newtag>\` • \`${prefix}eteam emoji <emoji|nitro>\`\n` +
          `\`${prefix}eteam level\` • \`${prefix}eteam xp\` • \`${prefix}eteam rank\` • \`${prefix}eteam achievements\`\n` +
          `\`${prefix}eteam top\` • \`${prefix}eteam richest\` • \`${prefix}eteam mostactive\` • \`${prefix}eteam leaderboard [type]\` • \`${prefix}eteam stats\`\n` +
          `\`${prefix}eteam config\` • \`${prefix}eteam freeze|unfreeze|ban <team>\` • \`${prefix}eteam logs\``,
      },
    )
    .setFooter({ text: "Zenith EcoTop Team System" });
}

// ==========================================
// MAIN COMMAND HANDLER
// ==========================================

async function handleEcoTeam(message, args = [], prefix = "~") {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const sub = String(args[0] || "help").toLowerCase();
  const rest = args.slice(1);
  const settings = getGlobalSettings(guildId);

  if (sub === "help" || sub === "menu") {
    return message.reply({ embeds: [buildHelpEmbed(prefix)] });
  }

  // ---------- 1. TEAM CREATION & MEMBERSHIP ----------
  if (sub === "create") {
    const [name, tag, visRaw = "public"] = rest;
    const visibility =
      String(visRaw).toLowerCase() === "private" ? "private" : "public";
    if (
      !name ||
      !tag ||
      name.length < 2 ||
      name.length > 24 ||
      tag.length < 2 ||
      tag.length > 6
    ) {
      return message.reply(
        `❌ Usage: \`${prefix}eteam create <name(2-24)> <tag(2-6)> <public|private>\`\nFee: **${formatExact(settings.creationFee)}**`,
      );
    }

    return withTeamLock(`guild:${guildId}:create`, async () => {
      if (getUserTeam(guildId, userId)) {
        return message.reply(
          "❌ Aap pehle se ek team me hain. Pehle `leave` ya `disband` karein.",
        );
      }
      if (findTeam(guildId, name) || findTeam(guildId, tag)) {
        return message.reply("❌ Yeh team name ya tag pehle se maujood hai.");
      }

      const deducted = removeBalance(userId, settings.creationFee);
      if (!deducted.ok) {
        return message.reply(
          `❌ Team banane ke liye **${formatExact(settings.creationFee)}** chahiye.\nWallet: **${formatExact(deducted.balance)}**`,
        );
      }

      const teamId = uid("team");
      const teams = readStore("teams", {});
      teams[teamId] = {
        id: teamId,
        guildId,
        name,
        tag: tag.toUpperCase(),
        visibility,
        ownerId: userId,
        xp: 0,
        level: 1,
        bankLimit: settings.defaultBankLimit,
        gamesEnabled: true,
        disabledGames: [],
        maxBet: 100_000_000,
        frozen: false,
        banned: false,
        disbanded: false,
        createdAt: Date.now(),
        lastActiveAt: Date.now(),
      };
      writeStore("teams", teams);

      const members = readStore("teamMembers", {});
      members[`${guildId}:${userId}`] = {
        teamId,
        userId,
        joinedAt: Date.now(),
      };
      writeStore("teamMembers", members);

      const roles = readStore("teamRoles", {});
      roles[`${teamId}:${userId}`] = "owner";
      writeStore("teamRoles", roles);

      const perms = readStore("teamPermissions", {});
      perms[`${teamId}:${userId}`] = defaultMemberPerms("owner");
      writeStore("teamPermissions", perms);

      getTeamBank(teamId);
      saveContribution(teamId, userId, getContribution(teamId, userId));
      unlockAchievement(teamId, "first_team");
      addAuditLog(
        guildId,
        teamId,
        userId,
        "TEAM_CREATED",
        `Created ${name} [${tag.toUpperCase()}] (${visibility}), fee ${formatExact(settings.creationFee)}`,
      );

      return message.reply({
        content: `✅ Team **${name} [${tag.toUpperCase()}]** ban gayi! Fee: **${formatExact(settings.creationFee)}**`,
        embeds: [
          buildTeamDashboardEmbed(
            message.guild,
            teams[teamId],
            getTeamMembersList(teamId),
          ),
        ],
      });
    });
  }

  if (sub === "list") {
    const teams = Object.values(readStore("teams", {})).filter(
      (t) => t.guildId === guildId && !t.disbanded,
    );
    if (!teams.length)
      return message.reply("📭 Abhi is server me koi team nahi bani.");
    const lines = teams.slice(0, 20).map((t, i) => {
      const b = getTeamBank(t.id);
      const count = getTeamMembersList(t.id).length;
      const flags = t.banned
        ? "🚫"
        : t.frozen
          ? "🧊"
          : t.visibility === "private"
            ? "🔒"
            : "🌐";
      return `**${i + 1}.** ${flags} **${t.name}** ${formatTeamTagShort(t)} — Bal: **${formatCompact(b.balance)}** • Lvl **${getLevelInfo(t.xp).level}** • \`${count}/${getEffectiveMaxMembers(t, settings)}\``;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x3b82f6)
          .setTitle(`📋 Server Teams (${teams.length})`)
          .setDescription(lines.join("\n"))
          .setTimestamp(),
      ],
    });
  }

  if (sub === "info" || sub === "dashboard") {
    const targetTeam = rest[0]
      ? findTeam(guildId, rest.join(" "))
      : getUserTeam(guildId, userId)?.team;
    if (!targetTeam)
      return message.reply("❌ Team nahi mili. `~eteam list` dekhein.");
    return message.reply({
      embeds: [
        buildTeamDashboardEmbed(
          message.guild,
          targetTeam,
          getTeamMembersList(targetTeam.id),
        ),
      ],
    });
  }

  if (sub === "join") {
    const targetTeam = findTeam(guildId, rest.join(" "));
    if (!targetTeam) return message.reply("❌ Team nahi mili.");
    return withTeamLock(targetTeam.id, async () => {
      if (targetTeam.banned || targetTeam.frozen)
        return message.reply("❌ Yeh team frozen/banned hai.");
      if (targetTeam.visibility !== "public") {
        return message.reply(
          "❌ Yeh private team hai. Invite accept karne ke liye `~eteam accept <team>` use karein.",
        );
      }
      if (getUserTeam(guildId, userId))
        return message.reply("❌ Aap pehle se ek team me hain.");
      const membersList = getTeamMembersList(targetTeam.id);
      const _maxM = getEffectiveMaxMembers(targetTeam, settings);
      if (membersList.length >= _maxM) {
        return message.reply(`❌ Team full hai (${_maxM}/${_maxM}).`);
      }

      const members = readStore("teamMembers", {});
      members[`${guildId}:${userId}`] = {
        teamId: targetTeam.id,
        userId,
        joinedAt: Date.now(),
      };
      writeStore("teamMembers", members);
      const roles = readStore("teamRoles", {});
      roles[`${targetTeam.id}:${userId}`] = "member";
      writeStore("teamRoles", roles);
      saveContribution(
        targetTeam.id,
        userId,
        getContribution(targetTeam.id, userId),
      );
      if (membersList.length + 1 >= 10)
        unlockAchievement(targetTeam.id, "full_squad");
      addAuditLog(
        guildId,
        targetTeam.id,
        userId,
        "MEMBER_JOINED",
        `Joined public team ${targetTeam.name}`,
      );
      return message.reply(
        `✅ Aap **${targetTeam.name} [${targetTeam.tag}]** me join ho gaye!`,
      );
    });
  }

  if (sub === "leave") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    return withTeamLock(ctx.team.id, async () => {
      if (ctx.team.ownerId === userId) {
        return message.reply(
          "❌ Owner team nahi chhod sakta. Pehle `transfer @user` ya `disband` karein.",
        );
      }
      const members = readStore("teamMembers", {});
      delete members[`${guildId}:${userId}`];
      writeStore("teamMembers", members);
      const roles = readStore("teamRoles", {});
      delete roles[`${ctx.team.id}:${userId}`];
      writeStore("teamRoles", roles);
      const perms = readStore("teamPermissions", {});
      delete perms[`${ctx.team.id}:${userId}`];
      writeStore("teamPermissions", perms);
      addAuditLog(guildId, ctx.team.id, userId, "MEMBER_LEFT", "Left the team");
      return message.reply(`👋 Aapne **${ctx.team.name}** chhod di.`);
    });
  }

  if (sub === "invite") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (!hasTeamPerm(ctx.team.id, userId, "invite")) {
      return message.reply(
        "❌ Aapke paas members invite karne ki permission nahi hai.",
      );
    }
    const targetId = parseUserId(rest[0], message);
    if (!targetId)
      return message.reply(`❌ Usage: \`${prefix}eteam invite <@user>\``);
    if (getUserTeam(guildId, targetId))
      return message.reply("❌ Yeh user pehle se kisi team me hai.");
    if (
      getTeamMembersList(ctx.team.id).length >=
      getEffectiveMaxMembers(ctx.team, settings)
    ) {
      return message.reply("❌ Team full hai.");
    }

    const invites = readStore("teamInvites", {});
    const expiresAt = Date.now() + settings.inviteExpiryHours * 3600_000;
    invites[`${guildId}:${targetId}:${ctx.team.id}`] = {
      teamId: ctx.team.id,
      userId: targetId,
      invitedBy: userId,
      createdAt: Date.now(),
      expiresAt,
    };
    writeStore("teamInvites", invites);
    addAuditLog(
      guildId,
      ctx.team.id,
      userId,
      "MEMBER_INVITED",
      `Invited ${targetId}`,
    );
    return message.reply(
      `📩 <@${targetId}> ko **${ctx.team.name} [${ctx.team.tag}]** ka invite bheja gaya!\nAccept: \`${prefix}eteam accept ${ctx.team.tag}\` (expires <t:${Math.floor(expiresAt / 1000)}:R>)`,
    );
  }

  if (sub === "accept" || sub === "deny") {
    const targetTeam = findTeam(guildId, rest.join(" "));
    if (!targetTeam) return message.reply("❌ Team nahi mili.");
    const invites = readStore("teamInvites", {});
    const key = `${guildId}:${userId}:${targetTeam.id}`;
    const inv = invites[key];
    if (!inv || inv.expiresAt < Date.now()) {
      delete invites[key];
      writeStore("teamInvites", invites);
      return message.reply(
        "❌ Koi valid invite nahi mila ya expire ho chuka hai.",
      );
    }
    delete invites[key];
    writeStore("teamInvites", invites);
    if (sub === "deny") {
      return message.reply(
        `❌ Aapne **${targetTeam.name}** ka invite reject kar diya.`,
      );
    }
    return withTeamLock(targetTeam.id, async () => {
      if (getUserTeam(guildId, userId))
        return message.reply("❌ Aap pehle se ek team me hain.");
      const list = getTeamMembersList(targetTeam.id);
      if (list.length >= getEffectiveMaxMembers(targetTeam, settings))
        return message.reply("❌ Team full hai.");
      const members = readStore("teamMembers", {});
      members[`${guildId}:${userId}`] = {
        teamId: targetTeam.id,
        userId,
        joinedAt: Date.now(),
      };
      writeStore("teamMembers", members);
      const roles = readStore("teamRoles", {});
      roles[`${targetTeam.id}:${userId}`] = "member";
      writeStore("teamRoles", roles);
      saveContribution(
        targetTeam.id,
        userId,
        getContribution(targetTeam.id, userId),
      );
      if (list.length + 1 >= 10) unlockAchievement(targetTeam.id, "full_squad");
      addAuditLog(
        guildId,
        targetTeam.id,
        userId,
        "INVITE_ACCEPTED",
        `Accepted invite to ${targetTeam.name}`,
      );
      return message.reply(
        `✅ Aapne **${targetTeam.name} [${targetTeam.tag}]** join kar li!`,
      );
    });
  }

  if (sub === "kick") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (!hasTeamPerm(ctx.team.id, userId, "kick")) {
      return message.reply(
        "❌ Aapke paas members kick karne ki permission nahi hai.",
      );
    }
    const targetId = parseUserId(rest[0], message);
    if (!targetId)
      return message.reply(`❌ Usage: \`${prefix}eteam kick <@user>\``);
    if (targetId === ctx.team.ownerId)
      return message.reply("❌ Team Owner ko kick nahi kar sakte.");
    if (
      getMemberRole(ctx.team.id, targetId) === "admin" &&
      ctx.team.ownerId !== userId
    ) {
      return message.reply(
        "❌ Sirf Owner ek Team Admin ko kick kar sakta hai.",
      );
    }
    return withTeamLock(ctx.team.id, async () => {
      const members = readStore("teamMembers", {});
      if (
        !members[`${guildId}:${targetId}`] ||
        members[`${guildId}:${targetId}`].teamId !== ctx.team.id
      ) {
        return message.reply("❌ Yeh user aapki team me nahi hai.");
      }
      delete members[`${guildId}:${targetId}`];
      writeStore("teamMembers", members);
      const roles = readStore("teamRoles", {});
      delete roles[`${ctx.team.id}:${targetId}`];
      writeStore("teamRoles", roles);
      const perms = readStore("teamPermissions", {});
      delete perms[`${ctx.team.id}:${targetId}`];
      writeStore("teamPermissions", perms);
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "MEMBER_KICKED",
        `Kicked ${targetId}`,
      );
      return message.reply(
        `👢 <@${targetId}> ko **${ctx.team.name}** se remove kar diya gaya.`,
      );
    });
  }

  if (sub === "transfer") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply(
        "❌ Sirf Team Owner ownership transfer kar sakta hai.",
      );
    const targetId = parseUserId(rest[0], message);
    if (!targetId || targetId === userId)
      return message.reply(`❌ Usage: \`${prefix}eteam transfer <@user>\``);
    return withTeamLock(ctx.team.id, async () => {
      const members = readStore("teamMembers", {});
      if (members[`${guildId}:${targetId}`]?.teamId !== ctx.team.id) {
        return message.reply("❌ Yeh user aapki team me nahi hai.");
      }
      const teams = readStore("teams", {});
      teams[ctx.team.id].ownerId = targetId;
      writeStore("teams", teams);
      const roles = readStore("teamRoles", {});
      roles[`${ctx.team.id}:${userId}`] = "admin";
      roles[`${ctx.team.id}:${targetId}`] = "owner";
      writeStore("teamRoles", roles);
      const perms = readStore("teamPermissions", {});
      perms[`${ctx.team.id}:${targetId}`] = defaultMemberPerms("owner");
      writeStore("teamPermissions", perms);
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "OWNERSHIP_TRANSFERRED",
        `Transferred to ${targetId}`,
      );
      return message.reply(`👑 Ownership ab <@${targetId}> ke paas hai!`);
    });
  }

  if (sub === "disband") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner team disband kar sakta hai.");
    return withTeamLock(ctx.team.id, async () => {
      const bank = getTeamBank(ctx.team.id);
      const refunded = bank.balance;
      if (refunded > 0) {
        addBalance(userId, refunded);
        bank.balance = 0;
        saveTeamBank(ctx.team.id, bank);
      }
      const teams = readStore("teams", {});
      teams[ctx.team.id].disbanded = true;
      writeStore("teams", teams);

      const members = readStore("teamMembers", {});
      for (const [k, v] of Object.entries(members)) {
        if (v.teamId === ctx.team.id) delete members[k];
      }
      writeStore("teamMembers", members);
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "TEAM_DISBANDED",
        `Refunded ${formatExact(refunded)} to owner`,
      );
      return message.reply(
        `💥 Team **${ctx.team.name}** disband ho gayi.${refunded > 0 ? ` Remaining **${formatExact(refunded)}** owner wallet me transfer ho gaye.` : ""}`,
      );
    });
  }

  // ---------- 2. ROLES & PERMISSIONS ----------
  if (sub === "role" || sub === "roles") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (sub === "role" && rest[0]) {
      const tid = parseUserId(rest[0], message) || userId;
      return message.reply(
        `🛡️ <@${tid}> ka team role: **${getMemberRole(ctx.team.id, tid).toUpperCase()}**`,
      );
    }
    const list = getTeamMembersList(ctx.team.id)
      .map(
        (m) =>
          `• <@${m.userId}> — **${getMemberRole(ctx.team.id, m.userId).toUpperCase()}**`,
      )
      .join("\n");
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x6366f1)
          .setTitle(`🛡️ ${ctx.team.name} Roles`)
          .setDescription(list),
      ],
    });
  }

  if (sub === "promote" || sub === "admin" || sub === "demote") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner roles change kar sakta hai.");
    const targetId = parseUserId(rest[0], message);
    if (!targetId || targetId === ctx.team.ownerId)
      return message.reply(`❌ Usage: \`${prefix}eteam ${sub} <@user>\``);
    const members = readStore("teamMembers", {});
    if (members[`${guildId}:${targetId}`]?.teamId !== ctx.team.id) {
      return message.reply("❌ Yeh user aapki team me nahi hai.");
    }
    const newRole = sub === "demote" ? "member" : "admin";
    const roles = readStore("teamRoles", {});
    roles[`${ctx.team.id}:${targetId}`] = newRole;
    writeStore("teamRoles", roles);
    const perms = readStore("teamPermissions", {});
    perms[`${ctx.team.id}:${targetId}`] = defaultMemberPerms(newRole);
    writeStore("teamPermissions", perms);
    addAuditLog(
      guildId,
      ctx.team.id,
      userId,
      `ROLE_${newRole.toUpperCase()}`,
      `Set ${targetId} to ${newRole}`,
    );
    return message.reply(
      `✅ <@${targetId}> ab **Team ${newRole.toUpperCase()}** hain.`,
    );
  }

  if (sub === "permissions") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const targetId = parseUserId(rest[0], message) || userId;
    const p = getMemberPerms(ctx.team.id, targetId);
    const lines = PERMISSION_KEYS.map(
      (k) => `${p[k] ? "✅" : "❌"} \`${k}\``,
    ).join("\n");
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x6366f1)
          .setTitle(`🔑 Permissions — ${ctx.team.name}`)
          .setDescription(
            `**Member:** <@${targetId}> (**${getMemberRole(ctx.team.id, targetId).toUpperCase()}**)\n\n${lines}`,
          ),
      ],
    });
  }

  if (sub === "permission") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply(
        "❌ Sirf Team Owner permissions manage kar sakta hai.",
      );
    const targetId = parseUserId(rest[0], message);
    const permKey = PERMISSION_KEYS.find(
      (k) => k.toLowerCase() === String(rest[1] || "").toLowerCase(),
    );
    const toggle = String(rest[2] || "").toLowerCase();
    if (!targetId || !permKey || !["on", "off"].includes(toggle)) {
      return message.reply(
        `❌ Usage: \`${prefix}eteam permission <@user> <perm> <on|off>\`\nPermissions: \`${PERMISSION_KEYS.join(", ")}\``,
      );
    }
    const perms = readStore("teamPermissions", {});
    const key = `${ctx.team.id}:${targetId}`;
    perms[key] = {
      ...getMemberPerms(ctx.team.id, targetId),
      [permKey]: toggle === "on",
    };
    writeStore("teamPermissions", perms);
    addAuditLog(
      guildId,
      ctx.team.id,
      userId,
      "PERM_UPDATED",
      `${targetId}: ${permKey}=${toggle}`,
    );
    return message.reply(
      `✅ <@${targetId}> ke liye \`${permKey}\` ab **${toggle.toUpperCase()}** hai.`,
    );
  }

  // ---------- 3. SHARED BANK & 4. INDIVIDUAL TRACKING ----------
  if (sub === "bank" || sub === "balance") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (!hasTeamPerm(ctx.team.id, userId, "viewBank")) {
      return message.reply(
        "❌ Aapke paas team bank dekhne ki permission nahi hai.",
      );
    }
    const bank = getTeamBank(ctx.team.id);
    const c = getContribution(ctx.team.id, userId);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`🏦 ${ctx.team.name} [${ctx.team.tag}] — Shared Bank`)
          .addFields(
            {
              name: "Balance",
              value: `\`${formatExact(bank.balance)}\``,
              inline: true,
            },
            {
              name: "Bank Limit",
              value: `\`${formatCompact(ctx.team.bankLimit)}\``,
              inline: true,
            },
            {
              name: "Total Deposits",
              value: `\`${formatCompact(bank.totalDeposits)}\``,
              inline: true,
            },
            {
              name: "Total Losses",
              value: `\`${formatCompact(bank.totalGameLosses)}\``,
              inline: true,
            },
            {
              name: "Your Net Contribution",
              value: `\`${formatExact(c.netContribution)}\``,
              inline: true,
            },
            {
              name: "Your Losses",
              value: `\`${formatExact(c.losses)}\``,
              inline: true,
            },
          )
          .setTimestamp(),
      ],
    });
  }

  if (sub === "deposit") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    return withTeamLock(ctx.team.id, async () => {
      if (ctx.team.banned || ctx.team.frozen)
        return message.reply("❌ Team frozen/banned hai.");
      const wallet = getBalance(userId);
      const amount = parseAmount(rest[0], wallet);
      if (!amount)
        return message.reply(
          `❌ Usage: \`${prefix}eteam deposit <amount|all|half>\`\nWallet: **${formatExact(wallet)}**`,
        );

      const bank = getTeamBank(ctx.team.id);
      if (bank.balance + amount > ctx.team.bankLimit) {
        return message.reply(
          `❌ Bank limit cross ho jayegi (\`${formatCompact(ctx.team.bankLimit)}\`).`,
        );
      }

      const txKey = `dep:${message.id}`;
      if (!claimTxKey(txKey)) return;

      const deducted = removeBalance(userId, amount);
      if (!deducted.ok) {
        return message.reply(
          `❌ Wallet me itne paise nahi hain. Wallet: **${formatExact(deducted.balance)}**`,
        );
      }

      const prev = bank.balance;
      bank.balance += amount;
      bank.totalDeposits += amount;
      if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
      saveTeamBank(ctx.team.id, bank);

      const c = getContribution(ctx.team.id, userId);
      c.deposits += amount;
      saveContribution(ctx.team.id, userId, c);

      addTransaction(ctx.team.id, {
        userId,
        type: "deposit",
        amount,
        prevBalance: prev,
        newBalance: bank.balance,
        note: "Member deposit",
      });
      addTeamXp(
        guildId,
        ctx.team.id,
        Math.max(5, Math.min(500, Math.floor(amount / 10_000))),
      );
      bumpMissionProgress(
        ctx.team.id,
        userId,
        "depositAmount",
        amount,
        bank.balance,
      );
      const unlocked = checkAndAwardMilestones(guildId, ctx.team.id);

      let extra = "";
      if (unlocked.length) {
        extra = `\n🎉 **Milestone Unlocked:** ${unlocked.map((m) => `\`${m.key}\``).join(", ")}! Use \`${prefix}eteam claim\`!`;
      }
      return message.reply(
        `✅ Aapne **${formatExact(amount)}** team bank me deposit kar diye!\nTeam Balance: **${formatExact(bank.balance)}** • Your Net: **${formatExact(c.netContribution)}**${extra}`,
      );
    });
  }

  if (sub === "withdraw") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    return withTeamLock(ctx.team.id, async () => {
      if (ctx.team.banned || ctx.team.frozen)
        return message.reply("❌ Team frozen/banned hai.");
      const bank = getTeamBank(ctx.team.id);
      const amount = parseAmount(rest[0], bank.balance);
      if (!amount)
        return message.reply(`❌ Usage: \`${prefix}eteam withdraw <amount>\``);
      if (bank.balance < amount) {
        return message.reply(
          `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
        );
      }

      const c = getContribution(ctx.team.id, userId);
      const limit = c.withdrawLimit ?? settings.defaultWithdrawLimit;
      const canDirect =
        hasTeamPerm(ctx.team.id, userId, "withdraw") && amount <= limit;

      if (!canDirect && ctx.team.ownerId !== userId) {
        const reqs = readStore("withdrawRequests", {});
        const reqId = uid("wr");
        reqs[reqId] = {
          id: reqId,
          teamId: ctx.team.id,
          guildId,
          userId,
          amount,
          status: "pending",
          createdAt: Date.now(),
        };
        writeStore("withdrawRequests", reqs);

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`eteam_wr_approve:${reqId}`)
            .setLabel("Approve")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`eteam_wr_reject:${reqId}`)
            .setLabel("Reject")
            .setStyle(ButtonStyle.Danger),
        );
        return message.reply({
          content: `⏳ Withdraw request **\`${reqId}\`** created for **${formatExact(amount)}** (awaiting Owner/Admin approval).`,
          components: [row],
        });
      }

      const prev = bank.balance;
      bank.balance -= amount;
      bank.totalWithdrawals += amount;
      saveTeamBank(ctx.team.id, bank);

      c.withdrawals += amount;
      saveContribution(ctx.team.id, userId, c);
      addBalance(userId, amount);

      addTransaction(ctx.team.id, {
        userId,
        type: "withdraw",
        amount,
        prevBalance: prev,
        newBalance: bank.balance,
        note: "Member withdrawal",
      });
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "WITHDRAWAL",
        `Withdrew ${formatExact(amount)}`,
      );
      return message.reply(
        `✅ **${formatExact(amount)}** aapke wallet me transfer ho gaye!\nTeam Balance: **${formatExact(bank.balance)}**`,
      );
    });
  }

  if (sub === "tracking" || sub === "contributions") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const members = getTeamMembersList(ctx.team.id);
    const lines = members.map((m) => {
      const c = getContribution(ctx.team.id, m.userId);
      return `<@${m.userId}>\nDeposit: \`${formatCompact(c.deposits)}\` | Loss: \`${formatCompact(c.losses)}\` | Withdraw: \`${formatCompact(c.withdrawals)}\` | **Net:** \`${formatCompact(c.netContribution)}\``;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x0ea5e9)
          .setTitle(`📊 ${ctx.team.name} — Individual Accounting`)
          .setDescription(lines.join("\n\n").slice(0, 4000))
          .setFooter({
            text: "Net Contribution = Deposits - Losses - Withdrawals",
          }),
      ],
    });
  }

  if (sub === "history" || sub === "transactions") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const canAll = hasTeamPerm(ctx.team.id, userId, "viewHistory");
    const allTxs = (readStore("teamTransactions", {})[ctx.team.id] || [])
      .filter((t) => canAll || t.userId === userId)
      .slice(-15)
      .reverse();
    const desc = allTxs.length
      ? allTxs
          .map(
            (t, i) =>
              `**${i + 1}.** \`${t.type}\` **${formatCompact(t.amount)}** — ${t.userId === "SYSTEM" ? "SYSTEM" : `<@${t.userId}>`} (${t.note}) • <t:${Math.floor(t.at / 1000)}:R>`,
          )
          .join("\n")
      : "No transactions found.";
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x8b5cf6)
          .setTitle(
            `📜 ${ctx.team.name} — ${canAll ? "Full" : "Personal"} History`,
          )
          .setDescription(desc.slice(0, 4000)),
      ],
    });
  }

  if (sub === "limits") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (rest[0]?.toLowerCase() === "set") {
      if (ctx.team.ownerId !== userId)
        return message.reply("❌ Sirf Owner limits set kar sakta hai.");
      const tid = parseUserId(rest[1], message);
      const kind = String(rest[2] || "").toLowerCase();
      const amt = parseAmount(rest[3]);
      if (!tid || !["withdraw", "bet"].includes(kind) || !amt) {
        return message.reply(
          `❌ Usage: \`${prefix}eteam limits set <@user> <withdraw|bet> <amount>\``,
        );
      }
      const c = getContribution(ctx.team.id, tid);
      if (kind === "withdraw") c.withdrawLimit = amt;
      else c.betLimit = amt;
      saveContribution(ctx.team.id, tid, c);
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "LIMIT_SET",
        `${tid}: ${kind}=${formatExact(amt)}`,
      );
      return message.reply(
        `✅ <@${tid}> ka **${kind} limit** set ho gaya: **${formatExact(amt)}**`,
      );
    }
    const members = getTeamMembersList(ctx.team.id);
    const lines = members.map((m) => {
      const c = getContribution(ctx.team.id, m.userId);
      return `<@${m.userId}> — Withdraw: \`${formatCompact(c.withdrawLimit ?? settings.defaultWithdrawLimit)}\` • Bet: \`${formatCompact(c.betLimit ?? ctx.team.maxBet)}\` • Games: ${c.canPlayGames === false ? "❌" : "✅"}`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle(`⚙️ ${ctx.team.name} Limits`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  // ---------- 5. TEAM GAMES & LOSS TRACKING ----------
  if (sub === "games") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner game controls badal sakta hai.");
    const action = String(rest[0] || "").toLowerCase();
    const teams = readStore("teams", {});
    const t = teams[ctx.team.id];
    if (action === "on" || action === "off") {
      t.gamesEnabled = action === "on";
      writeStore("teams", teams);
      return message.reply(
        `✅ Team games ab **${action.toUpperCase()}** hain.`,
      );
    }
    if (action === "maxbet") {
      const amt = parseAmount(rest[1]);
      if (!amt)
        return message.reply(
          `❌ Usage: \`${prefix}eteam games maxbet <amount>\``,
        );
      t.maxBet = amt;
      writeStore("teams", teams);
      return message.reply(`✅ Max team bet set to **${formatExact(amt)}**.`);
    }
    if (action === "disable" || action === "enable") {
      const g = String(rest[1] || "").toLowerCase();
      if (!SUPPORTED_GAMES.includes(g))
        return message.reply(`❌ Games: \`${SUPPORTED_GAMES.join(", ")}\``);
      t.disabledGames = Array.isArray(t.disabledGames) ? t.disabledGames : [];
      if (action === "disable" && !t.disabledGames.includes(g))
        t.disabledGames.push(g);
      if (action === "enable")
        t.disabledGames = t.disabledGames.filter((x) => x !== g);
      writeStore("teams", teams);
      return message.reply(
        `✅ Team game \`${g}\` ab **${action === "enable" ? "ENABLED" : "DISABLED"}** hai.`,
      );
    }
    if (action === "allow") {
      const tid = parseUserId(rest[1], message);
      const val = String(rest[2] || "").toLowerCase();
      if (!tid || !["on", "off"].includes(val))
        return message.reply(
          `❌ Usage: \`${prefix}eteam games allow <@user> <on|off>\``,
        );
      const c = getContribution(ctx.team.id, tid);
      c.canPlayGames = val === "on";
      saveContribution(ctx.team.id, tid, c);
      return message.reply(
        `✅ <@${tid}> ke liye team games ab **${val.toUpperCase()}** hain.`,
      );
    }
    if (action === "limit") {
      const tid = parseUserId(rest[1], message);
      const amt = parseAmount(rest[2]);
      if (!tid || !amt)
        return message.reply(
          `❌ Usage: \`${prefix}eteam games limit <@user> <amount>\``,
        );
      const c = getContribution(ctx.team.id, tid);
      c.betLimit = amt;
      saveContribution(ctx.team.id, tid, c);
      return message.reply(
        `✅ <@${tid}> ka max bet ab **${formatExact(amt)}** hai.`,
      );
    }
    return message.reply(
      `Usage: \`${prefix}eteam games <on|off|maxbet|disable|enable|limit|allow>\``,
    );
  }

  if (sub === "play") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const gameName = String(rest[0] || "").toLowerCase();
    if (!SUPPORTED_GAMES.includes(gameName)) {
      return message.reply(
        `❌ Usage: \`${prefix}eteam play <${SUPPORTED_GAMES.join("|")}> <bet> [choice]\``,
      );
    }
    return withTeamLock(ctx.team.id, async () => {
      if (ctx.team.banned || ctx.team.frozen)
        return message.reply("❌ Team frozen/banned hai.");
      if (!settings.gamesEnabled || !ctx.team.gamesEnabled)
        return message.reply("❌ Team gaming currently disabled hai.");
      if ((ctx.team.disabledGames || []).includes(gameName))
        return message.reply(`❌ Game \`${gameName}\` disabled hai.`);
      if (!hasTeamPerm(ctx.team.id, userId, "playGames"))
        return message.reply(
          "❌ Aapko team funds se game khelne ki permission nahi hai.",
        );

      const c = getContribution(ctx.team.id, userId);
      if (c.canPlayGames === false)
        return message.reply(
          "❌ Owner ne aapko team games se restrict kiya hai.",
        );

      const bank = getTeamBank(ctx.team.id);
      const bet = parseAmount(rest[1], bank.balance);
      if (!bet)
        return message.reply(
          `❌ Valid bet dalein. Team Balance: **${formatExact(bank.balance)}**`,
        );
      if (bet < MIN_TEAM_GAME_BET)
        return message.reply(
          `❌ Kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
        );
      if (bet > bank.balance)
        return message.reply(
          `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
        );
      const maxBet = Math.min(
        ctx.team.maxBet || Infinity,
        c.betLimit ?? Infinity,
      );
      if (bet > maxBet)
        return message.reply(
          `❌ Aapka max bet limit **${formatExact(maxBet)}** hai.`,
        );

      const prevBalance = bank.balance;
      let won = false;
      let mult = 0;
      let detail = "";

      if (gameName === "coinflip") {
        const pick = String(rest[2] || "heads")
          .toLowerCase()
          .startsWith("t")
          ? "tails"
          : "heads";
        const flip = Math.random() < 0.5 ? "heads" : "tails";
        won = pick === flip;
        mult = won ? 1.96 : 0;
        detail = `Picked **${pick}**, landed **${flip}**`;
      } else if (gameName === "dice") {
        const target = Math.max(5, Math.min(95, Number(rest[2]) || 50));
        const rolled = Math.floor(Math.random() * 10000) / 100;
        won = rolled < target;
        mult = won ? Number((99 / target).toFixed(4)) : 0;
        detail = `Rolled **${rolled.toFixed(2)}** (under **${target}**)`;
      } else if (gameName === "crash") {
        const target = Math.max(
          1.1,
          Math.min(50, Number(String(rest[2] || "2").replace(/x$/i, "")) || 2),
        );
        const r = Math.random();
        const crashedAt =
          r < 0.04
            ? 1.0
            : Math.min(100, Math.floor((0.96 / (1 - r)) * 100) / 100);
        won = crashedAt >= target;
        mult = won ? target : 0;
        detail = `Crashed at **${crashedAt.toFixed(2)}x** (target **${target.toFixed(2)}x**)`;
      } else if (gameName === "highlow") {
        const guess = String(rest[2] || "high")
          .toLowerCase()
          .startsWith("l")
          ? "low"
          : "high";
        const roll = Math.floor(Math.random() * 100) + 1;
        won = guess === "high" ? roll > 50 : roll <= 50;
        mult = won ? 1.94 : 0;
        detail = `Guessed **${guess}**, rolled **${roll}**`;
      }

      const payout = won ? Math.floor(bet * mult) : 0;
      const netDelta = payout - bet;
      bank.balance = Math.max(0, bank.balance + netDelta);
      bank.totalGamesPlayed += 1;
      if (won) bank.totalGameWins += netDelta;
      else bank.totalGameLosses += bet;
      if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
      saveTeamBank(ctx.team.id, bank);

      // STRICT INDIVIDUAL LOSS ATTRIBUTION
      c.gamesPlayed += 1;
      if (won) c.wins += Math.max(0, netDelta);
      else c.losses += bet;
      saveContribution(ctx.team.id, userId, c);

      if (!won) {
        const losses = readStore("memberLosses", {});
        const lk = `${ctx.team.id}:${userId}`;
        const larr = Array.isArray(losses[lk]) ? losses[lk] : [];
        larr.push({ game: gameName, bet, at: Date.now() });
        losses[lk] = larr.slice(-100);
        writeStore("memberLosses", losses);
      }

      const gamesStore = readStore("teamGames", {});
      const garr = Array.isArray(gamesStore[ctx.team.id])
        ? gamesStore[ctx.team.id]
        : [];
      garr.push({
        id: uid("gm"),
        playerId: userId,
        teamId: ctx.team.id,
        gameName,
        bet,
        outcome: won ? "win" : "loss",
        payout,
        prevBalance,
        newBalance: bank.balance,
        at: Date.now(),
      });
      gamesStore[ctx.team.id] = garr.slice(-200);
      writeStore("teamGames", gamesStore);

      addTransaction(ctx.team.id, {
        userId,
        type: won ? "game_win" : "game_loss",
        amount: won ? payout : bet,
        prevBalance,
        newBalance: bank.balance,
        note: `${gameName} (${detail.replace(/\*\*/g, "")})`,
      });
      addTeamXp(guildId, ctx.team.id, 15);
      bumpMissionProgress(ctx.team.id, userId, "gamesPlayed", 1, bank.balance);
      if (bank.totalGamesPlayed >= 100)
        unlockAchievement(ctx.team.id, "hundred_games");
      const unlocked = checkAndAwardMilestones(guildId, ctx.team.id);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(won ? 0x22c55e : 0xef4444)
            .setTitle(
              `🎲 Team ${gameName.toUpperCase()} — ${won ? "WIN!" : "LOSS!"}`,
            )
            .setDescription(
              `${detail}\n` +
                `**Bet:** \`${formatExact(bet)}\` • ${won ? `**Won:** \`${formatExact(payout)}\` (${mult}x)` : `**Lost:** \`${formatExact(bet)}\` *(charged to <@${userId}>'s record)*`}\n` +
                `**Team Balance:** \`${formatExact(prevBalance)}\` → \`${formatExact(bank.balance)}\`` +
                (unlocked.length
                  ? `\n🎉 **Milestone Unlocked:** ${unlocked.map((m) => m.key).join(", ")}!`
                  : ""),
            )
            .setTimestamp(),
        ],
      });
    });
  }

  // ---------- 6. MILESTONES & REWARDS ----------
  if (sub === "milestones" || sub === "progress") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const bank = getTeamBank(ctx.team.id);
    const completed = readStore("teamMilestones", {})[ctx.team.id] || {};
    const nextMs = settings.milestones.find((m) => !completed[m.key]);
    const doneCount = Object.keys(completed).length;
    const rewardPending = (
      readStore("teamRewards", {})[ctx.team.id] || []
    ).filter((r) => r.userId === userId && !r.claimed).length;

    const lines = settings.milestones.map((m) => {
      const done = Boolean(completed[m.key]);
      const icon = done ? "✅" : nextMs?.key === m.key ? "🔥" : "🔒";
      return `${icon} **${m.key}** (\`${formatCompact(m.threshold)}\`) — **${formatCompact(m.baseReward)}**/member`;
    });

    const nextText = nextMs
      ? `**Next Target:** \`${nextMs.key}\` (\`${formatCompact(bank.balance)} / ${formatCompact(nextMs.threshold)}\`)\n\`${progressBar(bank.balance, nextMs.threshold, 16)}\``
      : "👑 **ALL MILESTONES COMPLETED!**";

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle(
            `🎯 ${ctx.team.name.toUpperCase()} ${formatTeamTagShort(ctx.team)} — Team Milestones`,
          )
          .setDescription(
            `🎁 **Reward Claim:** \`${prefix}eteam claim\` ${rewardPending > 0 ? `(**${rewardPending} Ready!**)` : ""}\n` +
              `📊 **Check Pending:** \`${prefix}eteam rewards\``,
          )
          .addFields(
            {
              name: "🏦 Current Team Bank",
              value: `\`${formatExact(bank.balance)}\` (${formatCompact(bank.balance)})`,
              inline: true,
            },
            {
              name: "🏆 Completed",
              value: `\`${doneCount} / ${settings.milestones.length}\``,
              inline: true,
            },
            {
              name: "📈 Progress to Next Target",
              value: nextText,
              inline: false,
            },
            {
              name: "📋 Milestone Targets",
              value: lines.join("\n"),
              inline: false,
            },
          )
          .setFooter({
            text: `Use ${prefix}eteam claim once a milestone is unlocked • Zenith EcoTop`,
          })
          .setTimestamp(),
      ],
    });
  }

  if (sub === "rewards" || sub === "rewardinfo") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const rew = (readStore("teamRewards", {})[ctx.team.id] || []).filter(
      (r) => r.userId === userId,
    );
    if (!rew.length)
      return message.reply(
        "📭 Abhi aapke liye koi milestone reward record nahi hai.",
      );
    const lines = rew
      .slice(-10)
      .map(
        (r) =>
          `${r.claimed ? "✅ Claimed" : "🎁 Unclaimed"} **${r.milestoneKey}** — Base: \`${formatCompact(r.baseReward)}\` → Final: **\`${formatCompact(r.finalReward)}\`** (${Math.round(r.multiplier * 100)}%) • *${r.reason}*`,
      );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`🎁 Your Milestone Rewards — ${ctx.team.name}`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  if (sub === "claim") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    return withTeamLock(ctx.team.id, async () => {
      const rewardStore = readStore("teamRewards", {});
      const list = rewardStore[ctx.team.id] || [];
      let total = 0;
      let count = 0;
      for (const r of list) {
        if (r.userId === userId && !r.claimed) {
          r.claimed = true;
          r.claimedAt = Date.now();
          total += Math.max(0, r.finalReward);
          count++;
        }
      }
      if (!count)
        return message.reply(
          "📭 Claim karne ke liye koi pending milestone reward nahi hai.",
        );
      writeStore("teamRewards", rewardStore);
      if (total > 0) addBalance(userId, total);
      addAuditLog(
        guildId,
        ctx.team.id,
        userId,
        "REWARD_CLAIMED",
        `Claimed ${count} reward(s) = ${formatExact(total)}`,
      );
      return message.reply(
        `🎉 Aapne **${count}** milestone reward(s) claim kiye: **${formatExact(total)}** wallet me add ho gaye!`,
      );
    });
  }

  // ---------- 7. LEVELS, XP & ACHIEVEMENTS ----------
  if (sub === "level" || sub === "xp" || sub === "rank") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const lvl = getLevelInfo(ctx.team.xp || 0);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xa855f7)
          .setTitle(`⭐ ${ctx.team.name} — Level ${lvl.level}`)
          .setDescription(
            `**XP:** \`${lvl.currentXp} / ${lvl.neededXp}\` (Total: \`${lvl.totalXp}\`)\n\`${progressBar(lvl.currentXp, lvl.neededXp, 18)}\``,
          ),
      ],
    });
  }

  if (sub === "achievements") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const unlocked = (readStore("teamAchievements", {})[ctx.team.id] || []).map(
      (a) => a.id,
    );
    const lines = ACHIEVEMENTS.map(
      (a) =>
        `${unlocked.includes(a.id) ? "✅" : "🔒"} ${a.badge} **${a.name}** — ${a.desc}`,
    );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle(`🏅 ${ctx.team.name} Achievements`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  // ---------- 8. MISSIONS ----------
  if (
    sub === "missions" ||
    sub === "daily" ||
    sub === "weekly" ||
    sub === "mission"
  ) {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const tmStore = readStore("teamMissions", {});
    const tm = tmStore[ctx.team.id] || { active: {}, completed: {} };

    if (sub === "mission" && rest[0]?.toLowerCase() === "claim") {
      return withTeamLock(ctx.team.id, async () => {
        let money = 0;
        let xp = 0;
        let claimedCount = 0;
        for (const tpl of MISSION_TEMPLATES) {
          const pKey = `${tpl.id}:${dateKey(tpl.scope)}`;
          const entry = tm.active[pKey];
          if (entry && entry.readyToClaim && !tm.completed[pKey]) {
            tm.completed[pKey] = { at: Date.now(), claimedBy: userId };
            money += tpl.rewardMoney;
            xp += tpl.rewardXp;
            claimedCount++;
          }
        }
        if (!claimedCount)
          return message.reply(
            "📭 Koi mission claim karne ke liye ready nahi hai.",
          );
        tmStore[ctx.team.id] = tm;
        writeStore("teamMissions", tmStore);
        const bank = getTeamBank(ctx.team.id);
        const prev = bank.balance;
        bank.balance += money;
        saveTeamBank(ctx.team.id, bank);
        addTeamXp(guildId, ctx.team.id, xp);
        addTransaction(ctx.team.id, {
          userId,
          type: "mission",
          amount: money,
          prevBalance: prev,
          newBalance: bank.balance,
          note: `Claimed ${claimedCount} mission(s) (+${xp} XP)`,
        });
        return message.reply(
          `✅ **${claimedCount}** mission(s) claimed! Team Bank **+${formatExact(money)}** & **+${xp} XP**!`,
        );
      });
    }

    const filterScope =
      sub === "daily" ? "daily" : sub === "weekly" ? "weekly" : null;
    const lines = MISSION_TEMPLATES.filter(
      (t) => !filterScope || t.scope === filterScope,
    ).map((tpl) => {
      const pKey = `${tpl.id}:${dateKey(tpl.scope)}`;
      const entry = tm.active[pKey];
      const done = Boolean(tm.completed[pKey]);
      const prog = entry?.progress || 0;
      const status = done
        ? "✅ Claimed"
        : entry?.readyToClaim
          ? "🎁 Ready (`mission claim`)"
          : `\`${formatCompact(prog)} / ${formatCompact(tpl.target)}\``;
      return `**[${tpl.scope.toUpperCase()}] ${tpl.title}** — ${status}\n${tpl.desc}\nReward: **${formatCompact(tpl.rewardMoney)}** + **${tpl.rewardXp} XP**`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x10b981)
          .setTitle(`📋 ${ctx.team.name} Missions`)
          .setDescription(lines.join("\n\n")),
      ],
    });
  }

  // ---------- 9. LEADERBOARDS ----------
  if (["top", "richest", "mostactive", "leaderboard", "stats"].includes(sub)) {
    const teams = Object.values(readStore("teams", {})).filter(
      (t) => t.guildId === guildId && !t.disbanded,
    );
    if (!teams.length) return message.reply("📭 Abhi koi teams nahi hain.");
    const mode =
      sub === "mostactive"
        ? "active"
        : sub === "stats"
          ? "stats"
          : String(rest[0] || "richest").toLowerCase();

    if (mode === "stats") {
      const totalBal = teams.reduce((s, t) => s + getTeamBank(t.id).balance, 0);
      const totalGames = teams.reduce(
        (s, t) => s + getTeamBank(t.id).totalGamesPlayed,
        0,
      );
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x3b82f6)
            .setTitle("📊 EcoTop Team Stats")
            .addFields(
              {
                name: "Total Teams",
                value: `\`${teams.length}\``,
                inline: true,
              },
              {
                name: "Combined Bank",
                value: `\`${formatCompact(totalBal)}\``,
                inline: true,
              },
              {
                name: "Total Team Games",
                value: `\`${totalGames}\``,
                inline: true,
              },
            ),
        ],
      });
    }

    const msStore = readStore("teamMilestones", {});
    const achStore = readStore("teamAchievements", {});
    const scored = teams.map((t) => {
      const b = getTeamBank(t.id);
      let val = b.balance;
      let label = formatCompact(b.balance);
      if (mode === "level") {
        val = t.xp || 0;
        label = `Lvl ${getLevelInfo(val).level} (${val} XP)`;
      } else if (mode === "active") {
        val = b.totalGamesPlayed;
        label = `${val} games`;
      } else if (mode === "deposits") {
        val = b.totalDeposits;
        label = formatCompact(val);
      } else if (mode === "milestones") {
        val = Object.keys(msStore[t.id] || {}).length;
        label = `${val} milestones`;
      } else if (mode === "achievements") {
        val = (achStore[t.id] || []).length;
        label = `${val} badges`;
      } else if (mode === "wars" || mode === "war") {
        val = t.warWins || 0;
        label = `${val} wins (Streak: ${t.warStreak || 0})`;
      }
      return { t, val, label };
    });
    scored.sort((a, b) => b.val - a.val);

    const lines = scored
      .slice(0, 10)
      .map(
        (s, i) =>
          `**${i + 1}.** **${s.t.name}** ${formatTeamTagShort(s.t)} — **${s.label}**`,
      );
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle(`🏆 EcoTop Leaderboard — ${mode.toUpperCase()}`)
          .setDescription(lines.join("\n")),
      ],
    });
  }

  // ---------- 9.0A MYSTERY BOX (~eteam box <bet>) ----------
  if (sub === "box" || sub === "mystery" || sub === "mysterybox") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.banned || ctx.team.frozen)
      return message.reply("❌ Team frozen/banned hai.");
    if (!settings.gamesEnabled || !ctx.team.gamesEnabled)
      return message.reply("❌ Team gaming currently disabled hai.");
    if (!hasTeamPerm(ctx.team.id, userId, "playGames"))
      return message.reply(
        "❌ Aapko team funds se game khelne ki permission nahi hai.",
      );
    const c = getContribution(ctx.team.id, userId);
    if (c.canPlayGames === false)
      return message.reply(
        "❌ Owner ne aapko team games se restrict kiya hai.",
      );

    const bank = getTeamBank(ctx.team.id);
    const bet = parseAmount(rest[0], bank.balance);
    if (!bet)
      return message.reply(
        `❌ Usage: \`${prefix}eteam box <amount>\` (Min: **100K**)`,
      );
    if (bet < MIN_TEAM_GAME_BET)
      return message.reply(
        `❌ Kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
      );
    if (bank.balance < bet)
      return message.reply(
        `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
      );

    return withTeamLock(ctx.team.id, async () => {
      const freshBank = getTeamBank(ctx.team.id);
      if (freshBank.balance < bet)
        return message.reply(
          `❌ Team bank balance kam hai: **${formatExact(freshBank.balance)}**`,
        );
      const prevBal = freshBank.balance;
      freshBank.balance -= bet;
      saveTeamBank(ctx.team.id, freshBank);
      addTransaction(ctx.team.id, {
        userId,
        type: "box_bet",
        amount: bet,
        prevBalance: prevBal,
        newBalance: freshBank.balance,
        note: "Started Mystery Box",
      });

      // Shuffle 5 boxes: 2 empty (0x), 1x 2x, 1x 5x, 1x 20x
      const prizes = [0, 0, 2, 5, 20];
      for (let i = prizes.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [prizes[i], prizes[j]] = [prizes[j], prizes[i]];
      }

      const boxId = uid("box");
      activeBoxGames.set(boxId, {
        id: boxId,
        guildId,
        teamId: ctx.team.id,
        teamName: ctx.team.name,
        userId,
        bet,
        prizes,
        active: true,
      });

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xa855f7)
            .setTitle(`🎁 MYSTERY BOX — ${ctx.team.name.toUpperCase()}`)
            .setDescription(
              `<@${userId}> ne **${formatExact(bet)}** Team Bank se lagaye hain!\n\n` +
                `Inside 5 boxes: \`0x\` • \`0x\` • \`2x\` • \`5x\` • **\`20x JACKPOT\`**\n` +
                `Niche ek box chuno — instant reveal!`,
            )
            .setFooter({
              text: "Only starter can pick • Team Bank pays & receives wins",
            }),
        ],
        components: buildBoxButtons(boxId),
      });
    });
  }

  // ---------- 9.0B PENALTY SHOOTOUT (~eteam penalty <bet>) ----------
  if (sub === "penalty" || sub === "pen" || sub === "football") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.banned || ctx.team.frozen)
      return message.reply("❌ Team frozen/banned hai.");
    if (!settings.gamesEnabled || !ctx.team.gamesEnabled)
      return message.reply("❌ Team gaming currently disabled hai.");
    if (!hasTeamPerm(ctx.team.id, userId, "playGames"))
      return message.reply(
        "❌ Aapko team funds se game khelne ki permission nahi hai.",
      );
    const c = getContribution(ctx.team.id, userId);
    if (c.canPlayGames === false)
      return message.reply(
        "❌ Owner ne aapko team games se restrict kiya hai.",
      );

    const bank = getTeamBank(ctx.team.id);
    const bet = parseAmount(rest[0], bank.balance);
    if (!bet)
      return message.reply(
        `❌ Usage: \`${prefix}eteam penalty <amount>\` (Min: **100K**)`,
      );
    if (bet < MIN_TEAM_GAME_BET)
      return message.reply(
        `❌ Kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
      );
    if (bank.balance < bet)
      return message.reply(
        `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
      );

    return withTeamLock(ctx.team.id, async () => {
      const freshBank = getTeamBank(ctx.team.id);
      if (freshBank.balance < bet)
        return message.reply(
          `❌ Team bank balance kam hai: **${formatExact(freshBank.balance)}**`,
        );
      const prevBal = freshBank.balance;
      freshBank.balance -= bet;
      saveTeamBank(ctx.team.id, freshBank);
      addTransaction(ctx.team.id, {
        userId,
        type: "penalty_bet",
        amount: bet,
        prevBalance: prevBal,
        newBalance: freshBank.balance,
        note: "Started Penalty Shootout",
      });

      const penId = uid("pen");
      activePenaltyGames.set(penId, {
        id: penId,
        guildId,
        teamId: ctx.team.id,
        teamName: ctx.team.name,
        userId,
        bet,
        streak: 0,
        multiplier: 1,
        active: true,
        busy: false,
      });

      const frame = renderPenaltyFrame({
        phase: "idle",
        streak: 0,
        mult: 1,
        teamName: ctx.team.name,
      });
      const eb = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(`⚽ PENALTY SHOOTOUT — ${ctx.team.name.toUpperCase()}`)
        .setDescription(
          `<@${userId}> ne **${formatExact(bet)}** Team Bank se lagaye hain!\n` +
            `🎯 **Goal Streak:** \`2x → 4x → 8x → 16x\`\n` +
            `Kick direction chuno: **Left**, **Center**, ya **Right**!`,
        );

      const payload = {
        embeds: [eb],
        components: buildPenaltyButtons(penId, 0, bet),
      };
      if (frame) {
        eb.setImage("attachment://penalty.png");
        payload.files = [{ attachment: frame, name: "penalty.png" }];
      }
      return message.reply(payload);
    });
  }

  // ---------- 9.0 BOMB WIRE HIGH-RISK GAME (~eteam bomb <bet>) ----------
  if (sub === "bomb" || sub === "wire") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.banned || ctx.team.frozen)
      return message.reply("❌ Team frozen/banned hai.");
    if (!settings.gamesEnabled || !ctx.team.gamesEnabled)
      return message.reply("❌ Team gaming currently disabled hai.");
    if (!hasTeamPerm(ctx.team.id, userId, "playGames"))
      return message.reply(
        "❌ Aapko team funds se game khelne ki permission nahi hai.",
      );
    const c = getContribution(ctx.team.id, userId);
    if (c.canPlayGames === false)
      return message.reply(
        "❌ Owner ne aapko team games se restrict kiya hai.",
      );

    const bank = getTeamBank(ctx.team.id);
    const bet = parseAmount(rest[0], bank.balance);
    if (!bet)
      return message.reply(
        `❌ Usage: \`${prefix}eteam bomb <amount>\` (Min: **100K** — Team Bank use hota hai!)`,
      );
    if (bet < MIN_TEAM_GAME_BET)
      return message.reply(
        `❌ Bomb Wire start karne ke liye kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
      );
    if (bank.balance < bet)
      return message.reply(
        `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
      );
    const maxBet = Math.min(
      ctx.team.maxBet || Infinity,
      c.betLimit ?? Infinity,
    );
    if (bet > maxBet)
      return message.reply(
        `❌ Aapka max bet limit **${formatExact(maxBet)}** hai.`,
      );

    return withTeamLock(ctx.team.id, async () => {
      const freshBank = getTeamBank(ctx.team.id);
      if (freshBank.balance < bet)
        return message.reply(
          `❌ Team bank balance kam hai: **${formatExact(freshBank.balance)}**`,
        );

      const prevBal = freshBank.balance;
      freshBank.balance -= bet;
      saveTeamBank(ctx.team.id, freshBank);
      addTransaction(ctx.team.id, {
        userId,
        type: "bomb_bet",
        amount: bet,
        prevBalance: prevBal,
        newBalance: freshBank.balance,
        note: "Started Bomb Wire",
      });

      const bombId = uid("bmb");
      const wires = ["red", "blue", "green"];
      const safeWire = wires[Math.floor(Math.random() * wires.length)];
      activeBombGames.set(bombId, {
        id: bombId,
        guildId,
        teamId: ctx.team.id,
        teamName: ctx.team.name,
        userId,
        bet,
        stage: 0,
        multiplier: 1,
        safeWire,
        active: true,
        createdAt: Date.now(),
      });

      const topPlayers = await getTopTeamWinners(message.guild, ctx.team.id, 2);
      const bFrame = await renderBombFrame({
        teamName: ctx.team.name,
        stage: 0,
        multiplier: 1,
        bet,
        status: "idle",
        topPlayers,
      });
      const bEb = new EmbedBuilder()
        .setColor(0xef4444)
        .setTitle(`💣 BOMB WIRE — ${ctx.team.name.toUpperCase()} (LIVE)`)
        .setDescription(
          `<@${userId}> ne **${formatExact(bet)}** Team Bank se lagaye hain!\n` +
            `⚠️ **3 Wires:** 2 = **BOOM (0x)** • 1 = **SAFE (3x → 9x → 27x)**`,
        )
        .setFooter({
          text: "Only starter can click • Cash out anytime after surviving a cut!",
        });
      const bPayload = {
        embeds: [bEb],
        components: buildBombButtons(bombId, 0, bet),
      };
      if (bFrame) {
        bEb.setImage("attachment://bomb.png");
        bPayload.files = [{ attachment: bFrame, name: "bomb.png" }];
      }
      return message.reply(bPayload);
    });
  }

  // ---------- 9A. TEAM HEIST (~eteam heist <bet>) ----------
  if (sub === "heist") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.banned || ctx.team.frozen)
      return message.reply("❌ Team frozen/banned hai.");
    if (!settings.gamesEnabled || !ctx.team.gamesEnabled)
      return message.reply("❌ Team gaming currently disabled hai.");
    if (!hasTeamPerm(ctx.team.id, userId, "playGames"))
      return message.reply(
        "❌ Aapko team games khelne ki permission nahi hai.",
      );
    const c = getContribution(ctx.team.id, userId);
    if (c.canPlayGames === false)
      return message.reply(
        "❌ Owner ne aapko team games se restrict kiya hai.",
      );

    const bank = getTeamBank(ctx.team.id);
    const bet = parseAmount(rest[0], bank.balance);
    if (!bet)
      return message.reply(
        `❌ Usage: \`${prefix}eteam heist <amount>\` (Min: **100K**)`,
      );
    if (bet < MIN_TEAM_GAME_BET)
      return message.reply(
        `❌ Team Heist start karne ke liye kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
      );
    if (bank.balance < bet)
      return message.reply(
        `❌ Team bank me itne paise nahi hain. Balance: **${formatExact(bank.balance)}**`,
      );

    const activeHeist = Object.values(readStore("teamHeists", {})).find(
      (h) =>
        h.teamId === ctx.team.id &&
        h.status === "open" &&
        h.endsAt > Date.now(),
    );
    if (activeHeist)
      return message.reply(
        "❌ Aapki team ka ek Heist pehle se chal raha hai! **`Join Heist`** button dabayein.",
      );

    return withTeamLock(ctx.team.id, async () => {
      const freshBank = getTeamBank(ctx.team.id);
      if (freshBank.balance < bet)
        return message.reply(
          `❌ Team bank balance kam hai: **${formatExact(freshBank.balance)}**`,
        );

      // Lock bet immediately
      const prevBal = freshBank.balance;
      freshBank.balance -= bet;
      saveTeamBank(ctx.team.id, freshBank);
      addTransaction(ctx.team.id, {
        userId,
        type: "heist_bet",
        amount: bet,
        prevBalance: prevBal,
        newBalance: freshBank.balance,
        note: "Started Team Heist",
      });

      const heistId = uid("hst");
      const endsAt = Date.now() + 30_000;
      const heists = readStore("teamHeists", {});
      heists[heistId] = {
        id: heistId,
        guildId,
        teamId: ctx.team.id,
        teamName: ctx.team.name,
        startedBy: userId,
        bet,
        participants: [userId],
        status: "open",
        createdAt: Date.now(),
        endsAt,
      };
      writeStore("teamHeists", heists);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`eteam_heist_join:${heistId}`)
          .setLabel("💰 Join Heist")
          .setStyle(ButtonStyle.Success),
      );

      const sent = await message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(`🚨 TEAM HEIST — ${ctx.team.name.toUpperCase()}!`)
            .setDescription(
              `<@${userId}> ne **${formatExact(bet)}** ka Heist start kiya hai!\n\n` +
                `👥 **Joined (1):** <@${userId}>\n` +
                `🎯 **Win Chance:** \`40%\` *(1=40%, 2=52%, 3=65%, 4=72%, 5+=80%)*\n` +
                `💰 **Win Payout:** \`2x – 2.5x\` → Team Bank\n` +
                `⏳ **Starts:** <t:${Math.floor(endsAt / 1000)}:R>\n\n` +
                `Team members niche **Join Heist** button dabayein!`,
            )
            .setFooter({ text: `Heist ID: ${heistId} • Min Bet: $100,000` }),
        ],
        components: [row],
      });

      // Auto-resolve after 30 seconds
      setTimeout(() => {
        withTeamLock(ctx.team.id, async () => {
          const allH = readStore("teamHeists", {});
          const h = allH[heistId];
          if (!h || h.status !== "open") return;
          h.status = "done";

          const n = h.participants.length;
          const chance =
            n >= 5
              ? 0.8
              : n === 4
                ? 0.72
                : n === 3
                  ? 0.65
                  : n === 2
                    ? 0.52
                    : 0.4;
          const mult = n >= 5 ? 2.5 : n >= 3 ? 2.25 : 2.0;
          const won = Math.random() < chance;
          h.won = won;
          h.chance = Math.round(chance * 100);
          h.payout = won ? Math.floor(h.bet * mult) : 0;
          allH[heistId] = h;
          writeStore("teamHeists", allH);

          const b = getTeamBank(h.teamId);
          const pBal = b.balance;
          b.totalGamesPlayed += 1;
          if (won) {
            b.balance += h.payout;
            b.totalGameWins += h.payout - h.bet;
            if (b.balance > b.peakBalance) b.peakBalance = b.balance;
            saveTeamBank(h.teamId, b);
            addTransaction(h.teamId, {
              userId: "SYSTEM",
              type: "heist_win",
              amount: h.payout,
              prevBalance: pBal,
              newBalance: b.balance,
              note: `Heist won (${n} members, ${mult}x)`,
            });
            addTeamXp(h.guildId, h.teamId, 80 + n * 20);
          } else {
            b.totalGameLosses += h.bet;
            saveTeamBank(h.teamId, b);
            const shareLoss = Math.floor(h.bet / Math.max(1, n));
            for (const pid of h.participants) {
              const pc = getContribution(h.teamId, pid);
              pc.losses += shareLoss;
              pc.gamesPlayed += 1;
              saveContribution(h.teamId, pid, pc);
            }
            addTransaction(h.teamId, {
              userId: h.startedBy,
              type: "heist_loss",
              amount: h.bet,
              prevBalance: pBal,
              newBalance: b.balance,
              note: `Heist failed (${n} members)`,
            });
          }

          await sent
            .edit({
              embeds: [
                new EmbedBuilder()
                  .setColor(won ? 0x22c55e : 0xef4444)
                  .setTitle(
                    won
                      ? `💰 HEIST SUCCESS — ${h.teamName.toUpperCase()}!`
                      : `🚓 HEIST FAILED — ${h.teamName.toUpperCase()}!`,
                  )
                  .setDescription(
                    (won
                      ? `Team ne **${formatExact(h.payout)}** (${mult}x) loot kar **Team Bank** mein daal diya!`
                      : `Police ne pakad liya! **${formatExact(h.bet)}** ka loss hua.`) +
                      `\n\n👥 **Squad (${n}):** ${h.participants.map((id) => `<@${id}>`).join(", ")}\n` +
                      `🎯 **Win Chance tha:** \`${h.chance}%\`\n` +
                      `🏦 **Team Bank:** \`${formatExact(b.balance)}\``,
                  )
                  .setTimestamp(),
              ],
              components: [],
            })
            .catch(() => {});
        }).catch(() => {});
      }, 30_000);

      return;
    });
  }

  // ---------- 9B. TEAM WARS (~eteam war <team> <bet>) ----------
  if (sub === "war" || sub === "challenge") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    const isWarLead =
      ctx.team.ownerId === userId ||
      hasTeamPerm(ctx.team.id, userId, "approveWithdraw") ||
      hasTeamPerm(ctx.team.id, userId, "playGames");
    if (!isWarLead)
      return message.reply(
        "❌ Sirf Team Owner ya authorized Admin Team War start kar sakta hai.",
      );

    const opponentName = rest[0];
    const betArg = rest[1];
    if (!opponentName || !betArg) {
      return message.reply(
        `❌ Usage: \`${prefix}eteam war <team> <bet>\`\nExample: \`${prefix}eteam war VIPER 10M\``,
      );
    }

    const oppTeam = findTeam(guildId, opponentName);
    if (!oppTeam)
      return message.reply(
        `❌ Opponent team \`${opponentName}\` nahi mili. \`${prefix}eteam list\` dekhein.`,
      );
    if (oppTeam.id === ctx.team.id)
      return message.reply("❌ Apni hi team ko challenge nahi kar sakte.");
    if (
      ctx.team.banned ||
      ctx.team.frozen ||
      oppTeam.banned ||
      oppTeam.frozen
    ) {
      return message.reply("❌ Dono me se koi ek team frozen ya banned hai.");
    }

    const myBank = getTeamBank(ctx.team.id);
    const oppBank = getTeamBank(oppTeam.id);
    const bet = parseAmount(betArg, myBank.balance);
    if (!bet || bet <= 0)
      return message.reply(
        `❌ Valid bet dalein. Aapka Team Bank: **${formatExact(myBank.balance)}**`,
      );
    if (bet < MIN_TEAM_GAME_BET)
      return message.reply(
        `❌ Team War start karne ke liye kam se kam **${formatExact(MIN_TEAM_GAME_BET)} (100K)** lagana zaroori hai!`,
      );
    if (myBank.balance < bet) {
      return message.reply(
        `❌ Aapke Team Bank me itne paise nahi hain. Balance: **${formatExact(myBank.balance)}**`,
      );
    }
    if (oppBank.balance < bet) {
      return message.reply(
        `❌ **${oppTeam.name}** ke Team Bank me **${formatExact(bet)}** nahi hain (Balance: **${formatExact(oppBank.balance)}**).`,
      );
    }

    const wars = readStore("teamWars", {});
    const hasActive = Object.values(wars).some(
      (w) =>
        (w.status === "pending" || w.status === "active") &&
        w.expiresAt > Date.now() &&
        [w.teamAId, w.teamBId].some(
          (tid) => tid === ctx.team.id || tid === oppTeam.id,
        ),
    );
    if (hasActive)
      return message.reply(
        "❌ In dono me se kisi ek team ka already ek war chal raha hai ya pending hai.",
      );

    const warId = uid("war");
    wars[warId] = {
      id: warId,
      guildId,
      teamAId: ctx.team.id,
      teamBId: oppTeam.id,
      teamAName: ctx.team.name,
      teamBName: oppTeam.name,
      teamAOwner: ctx.team.ownerId,
      teamBOwner: oppTeam.ownerId,
      startedBy: userId,
      bet,
      pot: bet * 2,
      scoreA: 0,
      scoreB: 0,
      round: 1,
      moveA: null,
      moveB: null,
      history: [],
      status: "pending",
      createdAt: Date.now(),
      expiresAt: Date.now() + 2 * 60_000,
    };
    writeStore("teamWars", wars);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`eteam_war_accept:${warId}`)
        .setLabel("⚔️ Accept War")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`eteam_war_decline:${warId}`)
        .setLabel("❌ Decline")
        .setStyle(ButtonStyle.Danger),
    );

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xef4444)
          .setTitle(`⚔️ TEAM WAR CHALLENGE!`)
          .setDescription(
            `${formatTeamTagShort(ctx.team)} **${ctx.team.name}** ne ${formatTeamTagShort(oppTeam)} **${oppTeam.name}** ko challenge kiya hai!\n\n` +
              `💰 **Bet (per team):** \`${formatExact(bet)}\`\n` +
              `🏆 **Winner Prize (Total Pot):** **\`${formatExact(bet * 2)}\`**\n` +
              `🎯 **Format:** First to **2 wins** (3 buttons: Attack / Defend / Risk)\n\n` +
              `<@${oppTeam.ownerId}> (**${oppTeam.name}** Owner/Admin) niche se accept ya decline karein (<t:${Math.floor((Date.now() + 120_000) / 1000)}:R> expire).`,
          )
          .setFooter({ text: `War ID: ${warId} • Zenith EcoTop Team Wars` }),
      ],
      components: [row],
    });
  }

  // ---------- 10. TAG & PERKS SHOP (1M -> 30B) ----------
  if (sub === "tags" || sub === "tagshop" || sub === "shop") {
    const ctx = getUserTeam(guildId, userId);
    const owned = ctx?.team?.ownedTags || [];
    const equipped = ctx?.team?.equippedTag || null;
    const lines = TAG_SHOP.map((t) => {
      const status =
        equipped === t.id
          ? "✅ EQUIPPED"
          : owned.includes(t.id)
            ? "🎒 OWNED"
            : `💰 **${formatCompact(t.price)}**`;
      return `${t.emoji} **${t.name}** (\`${t.id}\`) — ${status}\n└ *${t.perk}*`;
    });
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle("🏷️ EcoTop Tag & Perks Shop (1M → 30B)")
          .setDescription(
            `Team Bank se tags aur perks khareedein:\n` +
              `• Buy: \`${prefix}eteam buytag <id>\`\n` +
              `• Equip: \`${prefix}eteam equiptag <id>\`\n` +
              `• Custom Emoji: \`${prefix}eteam emoji <emoji|nitro>\`\n` +
              `• Rename Tag: \`${prefix}eteam tag <2-6 chars>\`\n\n` +
              lines.join("\n\n"),
          )
          .setFooter({
            text: "Zenith EcoTop Tag Shop • Supports Unicode & Custom/Nitro Emojis",
          }),
      ],
    });
  }

  if (sub === "buytag") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner tag khareed sakta hai.");
    const tierId = String(rest[0] || "").toLowerCase();
    const tier = TAG_SHOP.find((t) => t.id === tierId);
    if (!tier) {
      return message.reply(
        `❌ Invalid tag. Use \`${prefix}eteam tags\` to see IDs: \`${TAG_SHOP.map((t) => t.id).join(", ")}\``,
      );
    }
    return withTeamLock(ctx.team.id, async () => {
      const teams = readStore("teams", {});
      const team = teams[ctx.team.id];
      team.ownedTags = Array.isArray(team.ownedTags) ? team.ownedTags : [];
      if (team.ownedTags.includes(tier.id)) {
        return message.reply(
          `ℹ️ **${tier.name}** pehle se owned hai. Equip karne ke liye: \`${prefix}eteam equiptag ${tier.id}\``,
        );
      }
      const bank = getTeamBank(team.id);
      if (bank.balance < tier.price) {
        return message.reply(
          `❌ Team Bank me itne paise nahi hain.\nNeeded: **${formatExact(tier.price)}** • Balance: **${formatExact(bank.balance)}**`,
        );
      }
      const prev = bank.balance;
      bank.balance -= tier.price;
      saveTeamBank(team.id, bank);

      team.ownedTags.push(tier.id);
      team.equippedTag = tier.id;
      writeStore("teams", teams);

      addTransaction(team.id, {
        userId,
        type: "tag_purchase",
        amount: tier.price,
        prevBalance: prev,
        newBalance: bank.balance,
        note: `Bought & equipped ${tier.name}`,
      });
      addAuditLog(
        guildId,
        team.id,
        userId,
        "TAG_PURCHASED",
        `${tier.name} for ${formatExact(tier.price)}`,
      );

      return message.reply(
        `🎉 **${tier.emoji} ${tier.name}** khareed kar equip ho gaya!\n**Perks Active:** ${tier.perk}\n**Team Balance:** \`${formatExact(bank.balance)}\``,
      );
    });
  }

  if (sub === "equiptag") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner tag equip kar sakta hai.");
    const tierId = String(rest[0] || "").toLowerCase();
    const tier = TAG_SHOP.find((t) => t.id === tierId);
    if (!tier)
      return message.reply(`❌ Usage: \`${prefix}eteam equiptag <id>\``);
    const owned = ctx.team.ownedTags || [];
    if (!owned.includes(tier.id)) {
      return message.reply(
        `❌ Yeh tag abhi owned nahi hai. Buy karne ke liye: \`${prefix}eteam buytag ${tier.id}\``,
      );
    }
    const teams = readStore("teams", {});
    teams[ctx.team.id].equippedTag = tier.id;
    writeStore("teams", teams);
    return message.reply(
      `✅ Equipped **${tier.emoji} ${tier.name}**! Active perk: *${tier.perk}*`,
    );
  }

  if (sub === "tag") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner tag change kar sakta hai.");
    const newTag = String(rest[0] || "")
      .trim()
      .toUpperCase();
    if (newTag.length < 2 || newTag.length > 6) {
      return message.reply(`❌ Usage: \`${prefix}eteam tag <2-6 chars>\``);
    }
    const existing = findTeam(guildId, newTag);
    if (existing && existing.id !== ctx.team.id) {
      return message.reply("❌ Yeh tag kisi aur team ke paas hai.");
    }
    const teams = readStore("teams", {});
    teams[ctx.team.id].tag = newTag;
    writeStore("teams", teams);
    addAuditLog(
      guildId,
      ctx.team.id,
      userId,
      "TAG_RENAMED",
      `Changed tag to [${newTag}]`,
    );
    return message.reply(
      `✅ Team tag updated: ${formatTeamTagDisplay(teams[ctx.team.id])}`,
    );
  }

  if (sub === "emoji") {
    const ctx = getUserTeam(guildId, userId);
    if (!ctx) return message.reply("❌ Aap kisi team me nahi hain.");
    if (ctx.team.ownerId !== userId)
      return message.reply("❌ Sirf Team Owner team emoji set kar sakta hai.");
    const rawEmoji = String(rest[0] || "").trim();
    if (!rawEmoji) {
      return message.reply(
        `❌ Usage: \`${prefix}eteam emoji <emoji|clear>\`\nExample: \`${prefix}eteam emoji 👑\` ya custom/Nitro emoji!\n*(Unlock with Bronze Tag — 1M)*`,
      );
    }
    const teams = readStore("teams", {});
    const team = teams[ctx.team.id];
    if (
      rawEmoji.toLowerCase() === "clear" ||
      rawEmoji.toLowerCase() === "reset"
    ) {
      team.customEmoji = null;
      writeStore("teams", teams);
      return message.reply(
        `✅ Custom emoji remove kar diya. Default tag emoji show hoga.`,
      );
    }
    const owned = Array.isArray(team.ownedTags) ? team.ownedTags : [];
    if (owned.length === 0) {
      return message.reply(
        `🔒 Custom/Nitro emoji lagane ke liye pehle **Bronze Tag (1M)** khareedein:\n\`${prefix}eteam buytag bronze\`\n*(All tiers: \`${prefix}eteam tags\`)*`,
      );
    }
    // Validate custom Discord emoji (<:name:id> / <a:name:id>) or short unicode emoji
    const isCustom = /^<a?:[a-zA-Z0-9_]+:\d{17,20}>$/.test(rawEmoji);
    if (!isCustom && rawEmoji.length > 8) {
      return message.reply(
        "❌ Sirf valid Unicode emoji ya Discord custom/Nitro emoji dalein.",
      );
    }
    team.customEmoji = rawEmoji;
    writeStore("teams", teams);
    addAuditLog(
      guildId,
      team.id,
      userId,
      "EMOJI_SET",
      `Set custom emoji ${rawEmoji}`,
    );
    return message.reply(
      `✅ Team emoji updated! Ab display aisa hoga: ${formatTeamTagDisplay(team)}`,
    );
  }

  // ---------- 12. ADMIN CONFIGURATION ----------
  if (["config", "freeze", "unfreeze", "ban", "logs"].includes(sub)) {
    if (!isServerAdmin(message.member, message.guild)) {
      return message.reply(
        "❌ Sirf Server Owner ya Administrator yeh command chala sakta hai.",
      );
    }

    if (sub === "config") {
      const key = String(rest[0] || "").toLowerCase();
      if (!key) {
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(0xef4444)
              .setTitle("⚙️ EcoTop Admin Config")
              .addFields(
                {
                  name: "Creation Fee",
                  value: `\`${formatExact(settings.creationFee)}\``,
                  inline: true,
                },
                {
                  name: "Max Members",
                  value: `\`${settings.maxMembers}\``,
                  inline: true,
                },
                {
                  name: "Team Games",
                  value: `\`${settings.gamesEnabled ? "ON" : "OFF"}\``,
                  inline: true,
                },
                {
                  name: "Default Bank Limit",
                  value: `\`${formatCompact(settings.defaultBankLimit)}\``,
                  inline: true,
                },
                {
                  name: "Default Withdraw Limit",
                  value: `\`${formatCompact(settings.defaultWithdrawLimit)}\``,
                  inline: true,
                },
                {
                  name: "Invite Expiry",
                  value: `\`${settings.inviteExpiryHours}h\``,
                  inline: true,
                },
              ),
          ],
        });
      }
      if (key === "fee") {
        const rawFee = String(rest[1] ?? "")
          .trim()
          .replace(/[$,_]/g, "");
        const amt = rawFee === "0" ? 0 : parseAmount(rest[1]);
        if (amt === null)
          return message.reply(
            `❌ Usage: \`${prefix}eteam config fee <amount>\``,
          );
        saveGlobalSettings(guildId, { creationFee: amt });
        return message.reply(
          `✅ Team creation fee updated: **${formatExact(amt)}**`,
        );
      }
      if (key === "maxmembers") {
        const n = Math.max(2, Math.min(50, Math.floor(Number(rest[1]) || 10)));
        saveGlobalSettings(guildId, { maxMembers: n });
        return message.reply(`✅ Max members per team updated: **${n}**`);
      }
      if (key === "banklimit") {
        const amt = parseAmount(rest[1]);
        if (!amt)
          return message.reply(
            `❌ Usage: \`${prefix}eteam config banklimit <amount>\``,
          );
        saveGlobalSettings(guildId, { defaultBankLimit: amt });
        return message.reply(
          `✅ Default bank limit updated: **${formatExact(amt)}**`,
        );
      }
      if (key === "withdrawlimit") {
        const amt = parseAmount(rest[1]);
        if (!amt)
          return message.reply(
            `❌ Usage: \`${prefix}eteam config withdrawlimit <amount>\``,
          );
        saveGlobalSettings(guildId, { defaultWithdrawLimit: amt });
        return message.reply(
          `✅ Default withdraw limit updated: **${formatExact(amt)}**`,
        );
      }
      if (key === "games") {
        const v = String(rest[1] || "").toLowerCase();
        if (!["on", "off"].includes(v))
          return message.reply(
            `❌ Usage: \`${prefix}eteam config games <on|off>\``,
          );
        saveGlobalSettings(guildId, { gamesEnabled: v === "on" });
        return message.reply(
          `✅ Global team games ab **${v.toUpperCase()}** hain.`,
        );
      }
      if (key === "milestones" || key === "rewards") {
        if (key === "rewards" && rest[1] && rest[2]) {
          const mk = String(rest[1]).toUpperCase();
          const amt = parseAmount(rest[2]);
          const ms = settings.milestones.map((m) =>
            m.key === mk && amt ? { ...m, baseReward: amt } : m,
          );
          saveGlobalSettings(guildId, { milestones: ms });
          return message.reply(
            `✅ Milestone **${mk}** base reward updated to **${formatExact(amt)}**`,
          );
        }
        return message.reply(
          settings.milestones
            .map(
              (m) =>
                `**${m.key}**: \`${formatCompact(m.threshold)}\` → \`${formatCompact(m.baseReward)}\``,
            )
            .join("\n"),
        );
      }
    }

    if (["freeze", "unfreeze", "ban"].includes(sub)) {
      const targetTeam = findTeam(guildId, rest.join(" "));
      if (!targetTeam) return message.reply("❌ Team nahi mili.");
      const teams = readStore("teams", {});
      if (sub === "freeze") teams[targetTeam.id].frozen = true;
      if (sub === "unfreeze") {
        teams[targetTeam.id].frozen = false;
        teams[targetTeam.id].banned = false;
      }
      if (sub === "ban") teams[targetTeam.id].banned = true;
      writeStore("teams", teams);
      addAuditLog(
        guildId,
        targetTeam.id,
        userId,
        `ADMIN_${sub.toUpperCase()}`,
        targetTeam.name,
      );
      return message.reply(
        `✅ Team **${targetTeam.name}** ab **${sub.toUpperCase()}** state me hai.`,
      );
    }

    if (sub === "logs") {
      const teamFilter = rest[0] ? findTeam(guildId, rest[0]) : null;
      const arr = (readStore("teamAuditLogs", {})[guildId] || [])
        .filter((l) => !teamFilter || l.teamId === teamFilter.id)
        .slice(-15)
        .reverse();
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x64748b)
            .setTitle("🛡️ EcoTop Audit Logs")
            .setDescription(
              arr.length
                ? arr
                    .map(
                      (l) =>
                        `• \`${l.action}\` by <@${l.actorId}> — ${l.detail} (<t:${Math.floor(l.at / 1000)}:R>)`,
                    )
                    .join("\n")
                    .slice(0, 4000)
                : "No audit logs yet.",
            ),
        ],
      });
    }
  }

  return message.reply({ embeds: [buildHelpEmbed(prefix)] });
}

// ==========================================
// BUTTON INTERACTION HANDLER (Withdraw Approvals)
// ==========================================

let _canvasMod = null;
function getCanvasLib() {
  if (_canvasMod !== null) return _canvasMod;
  try {
    _canvasMod = require("@napi-rs/canvas");
  } catch {
    try {
      _canvasMod = require("canvas");
    } catch {
      _canvasMod = false;
    }
  }
  return _canvasMod;
}

const activeBoxGames = new Map();
const activePenaltyGames = new Map();

function buildBoxButtons(boxId, reveal = null, pickedIdx = -1) {
  const row = new ActionRowBuilder();
  for (let i = 0; i < 5; i++) {
    if (!reveal) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`eteam_box_pick:${boxId}:${i}`)
          .setLabel(`📦 Box ${i + 1}`)
          .setStyle(ButtonStyle.Primary),
      );
    } else {
      const m = reveal[i];
      const lbl = m === 0 ? "💨 0x" : m === 20 ? "👑 20x" : `💰 ${m}x`;
      const st =
        i === pickedIdx
          ? m > 0
            ? ButtonStyle.Success
            : ButtonStyle.Danger
          : ButtonStyle.Secondary;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`eteam_box_done:${boxId}:${i}`)
          .setLabel(lbl)
          .setStyle(st)
          .setDisabled(true),
      );
    }
  }
  return [row];
}

function buildPenaltyButtons(penId, streak, payout, disabled = false) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`eteam_pen_kick:${penId}:left`)
      .setLabel("⬅️ Left")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`eteam_pen_kick:${penId}:center`)
      .setLabel("⬆️ Center")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`eteam_pen_kick:${penId}:right`)
      .setLabel("➡️ Right")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
  );
  if (streak > 0) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`eteam_pen_cash:${penId}`)
        .setLabel(`💰 Cash Out (${formatCompact(payout)})`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
    );
  }
  return [row];
}

function renderPenaltyFrame({
  shot = null,
  keeper = null,
  phase = "idle",
  isGoal = false,
  streak = 0,
  mult = 1,
  teamName = "TEAM",
}) {
  const lib = getCanvasLib();
  if (!lib || typeof lib.createCanvas !== "function") return null;
  const W = 720;
  const H = 380;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Stadium night sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, "#0b1120");
  sky.addColorStop(1, "#1e293b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 150);

  // Stadium spotlights
  for (const lx of [120, 600]) {
    const glow = ctx.createRadialGradient(lx, 20, 4, lx, 20, 150);
    glow.addColorStop(0, "rgba(255,255,230,0.55)");
    glow.addColorStop(1, "rgba(255,255,230,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 150, 0, 300, 180);
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(lx, 20, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crowd silhouettes
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 105, W, 50);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle =
      i % 3 === 0 ? "#334155" : i % 2 === 0 ? "#475569" : "#1e293b";
    ctx.beginPath();
    ctx.arc(i * 11.4 + 5, 118 + (i % 3) * 10, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pitch turf stripes
  const turfTop = 148;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#15803d" : "#166534";
    ctx.fillRect(0, turfTop + i * 30, W, 30);
  }
  // Penalty box lines
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3;
  ctx.strokeRect(110, turfTop + 20, 500, 185);
  ctx.beginPath();
  ctx.arc(360, 315, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // Goal frame & net
  const gx = 165;
  const gy = 86;
  const gw = 390;
  const gh = 112;
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  for (let nx = gx + 20; nx < gx + gw; nx += 20) {
    ctx.beginPath();
    ctx.moveTo(nx, gy);
    ctx.lineTo(nx, gy + gh);
    ctx.stroke();
  }
  for (let ny = gy + 18; ny < gy + gh; ny += 18) {
    ctx.beginPath();
    ctx.moveTo(gx, ny);
    ctx.lineTo(gx + gw, ny);
    ctx.stroke();
  }
  // Goal posts
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 7;
  ctx.strokeRect(gx, gy, gw, gh);

  // Target X coords
  const posX = { left: 225, center: 360, right: 495 };

  // Goalkeeper position
  let kx = 360;
  let ky = 162;
  let kTilt = 0;
  if (keeper && phase !== "idle") {
    const t = phase === "mid" ? 0.55 : 1.0;
    kx = 360 + (posX[keeper] - 360) * t;
    ky = 162 + (keeper === "center" ? -8 : 10) * t;
    kTilt = keeper === "left" ? -0.45 * t : keeper === "right" ? 0.45 * t : 0;
  }

  // Draw Goalkeeper
  ctx.save();
  ctx.translate(kx, ky);
  ctx.rotate(kTilt);
  // Jersey
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(-16, -24, 32, 34);
  // Arms/gloves
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-16, -14);
  ctx.lineTo(-34, keeper && phase !== "idle" ? -28 : -2);
  ctx.moveTo(16, -14);
  ctx.lineTo(34, keeper && phase !== "idle" ? -28 : -2);
  ctx.stroke();
  ctx.fillStyle = "#22c55e";
  ctx.beginPath();
  ctx.arc(-36, keeper && phase !== "idle" ? -30 : -1, 7, 0, Math.PI * 2);
  ctx.arc(36, keeper && phase !== "idle" ? -30 : -1, 7, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.arc(0, -36, 12, 0, Math.PI * 2);
  ctx.fill();
  // Shorts/legs
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-14, 10, 12, 22);
  ctx.fillRect(2, 10, 12, 22);
  ctx.restore();

  // Football position
  let bx = 360;
  let by = 315;
  let br = 15;
  if (shot && phase === "mid") {
    bx = 360 + (posX[shot] - 360) * 0.52;
    by = 228;
    br = 12;
  } else if (shot && phase === "end") {
    bx = posX[shot];
    by = isGoal ? 128 : 165;
    br = 10;
  }

  // Ball shadow
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.beginPath();
  ctx.ellipse(
    bx,
    Math.min(325, by + br + 5),
    br * 0.9,
    br * 0.35,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  // Ball
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(bx, by, br * 0.38, 0, Math.PI * 2);
  ctx.fill();

  // Top HUD bar
  ctx.fillStyle = "rgba(15,23,42,0.82)";
  ctx.fillRect(16, 12, 260, 34);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(
    `⚽ ${teamName.toUpperCase()}  |  ${mult}x  (Streak: ${streak})`,
    26,
    35,
  );

  // Result Banner
  if (phase === "end") {
    ctx.fillStyle = isGoal ? "rgba(34,197,94,0.92)" : "rgba(239,68,68,0.92)";
    ctx.fillRect(190, 210, 340, 58);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(isGoal ? "⚽ GOAL!!" : "🧤 SAVED!", 360, 250);
    ctx.textAlign = "left";
  }

  return canvas.toBuffer("image/png");
}

async function getTopTeamWinners(guild, teamId, limit = 2) {
  const members = getTeamMembersList(teamId);
  const ranked = members
    .map((m) => {
      const c = getContribution(teamId, m.userId);
      return {
        userId: m.userId,
        won: Math.max(0, c.wins || 0),
        net: c.netContribution || 0,
      };
    })
    .sort((a, b) => b.won - a.won || b.net - a.net)
    .slice(0, limit);

  const out = [];
  for (const r of ranked) {
    let name = `User ${r.userId.slice(-4)}`;
    let avatarURL = null;
    try {
      const u = await guild?.client?.users?.fetch(r.userId).catch(() => null);
      if (u) {
        name = u.username;
        avatarURL = u.displayAvatarURL({ extension: "png", size: 64 });
      }
    } catch {}
    out.push({ userId: r.userId, name, avatarURL, prize: r.won });
  }
  return out;
}

async function renderBombFrame({
  teamName = "TEAM",
  stage = 0,
  multiplier = 1,
  bet = 100_000,
  status = "idle", // idle | safe | boom | cashout
  picked = null,
  safeWire = null,
  topPlayers = [],
}) {
  const lib = getCanvasLib();
  if (!lib || typeof lib.createCanvas !== "function") return null;
  const W = 720;
  const H = 360;
  const canvas = lib.createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  // Dark metallic background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(
    0,
    status === "boom"
      ? "#3b0a0a"
      : status === "safe" || status === "cashout"
        ? "#052e16"
        : "#0b1120",
  );
  bg.addColorStop(1, "#020617");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Header strip
  ctx.fillStyle = "rgba(15,23,42,0.9)";
  ctx.fillRect(0, 0, W, 48);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(`💣 BOMB WIRE — ${teamName.toUpperCase()}`, 18, 31);
  ctx.fillStyle = "#facc15";
  ctx.textAlign = "right";
  ctx.fillText(`STAGE ${stage}/3  •  ${multiplier}x`, W - 18, 31);
  ctx.textAlign = "left";

  // Live Top 2 Panel (#1 on top, #2 below with avatar + name + prize)
  ctx.fillStyle = "rgba(30,41,59,0.88)";
  ctx.fillRect(16, 62, 260, 118);
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 62, 260, 118);
  ctx.fillStyle = "#f59e0b";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("LIVE TOP WINNERS", 28, 82);

  for (let i = 0; i < 2; i++) {
    const ry = 94 + i * 42;
    const pl = topPlayers[i];
    ctx.fillStyle =
      i === 0 ? "rgba(250,204,21,0.16)" : "rgba(148,163,184,0.12)";
    ctx.fillRect(24, ry, 244, 36);

    ctx.fillStyle = i === 0 ? "#facc15" : "#cbd5e1";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`#${i + 1}`, 32, ry + 23);

    // Avatar circle
    let drewAvatar = false;
    if (pl?.avatarURL && typeof lib.loadImage === "function") {
      try {
        const img = await lib.loadImage(pl.avatarURL);
        ctx.save();
        ctx.beginPath();
        ctx.arc(68, ry + 18, 13, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 55, ry + 5, 26, 26);
        ctx.restore();
        drewAvatar = true;
      } catch {}
    }
    if (!drewAvatar) {
      ctx.fillStyle = i === 0 ? "#f59e0b" : "#64748b";
      ctx.beginPath();
      ctx.arc(68, ry + 18, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(pl ? String(pl.name).slice(0, 12) : "Waiting...", 88, ry + 22);
    ctx.fillStyle = "#22c55e";
    ctx.textAlign = "right";
    ctx.fillText(pl ? formatCompact(pl.prize) : "$0", 260, ry + 22);
    ctx.textAlign = "left";
  }

  // Bomb casing on right
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(320, 72, 370, 210);
  ctx.strokeStyle =
    status === "boom"
      ? "#ef4444"
      : status === "safe" || status === "cashout"
        ? "#22c55e"
        : "#64748b";
  ctx.lineWidth = 4;
  ctx.strokeRect(320, 72, 370, 210);

  // Digital LCD display
  ctx.fillStyle = "#020617";
  ctx.fillRect(350, 92, 310, 62);
  ctx.fillStyle = status === "boom" ? "#ef4444" : "#22c55e";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  const lcdText =
    status === "boom"
      ? "💥 BOOM! 0x"
      : status === "cashout"
        ? `💰 ${formatCompact(bet * multiplier)}`
        : `${multiplier}x  •  ${formatCompact(bet * multiplier)}`;
  ctx.fillText(lcdText, 505, 133);
  ctx.textAlign = "left";

  // 3 Glowing Wires
  const wires = [
    { key: "red", label: "RED WIRE", color: "#ef4444", y: 185 },
    { key: "blue", label: "BLUE WIRE", color: "#3b82f6", y: 222 },
    { key: "green", label: "GREEN WIRE", color: "#22c55e", y: 259 },
  ];

  for (const w of wires) {
    const isCut = picked === w.key;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 10;
    if (isCut) {
      // Split wire gap!
      ctx.beginPath();
      ctx.moveTo(355, w.y);
      ctx.lineTo(482, w.y);
      ctx.moveTo(528, w.y);
      ctx.lineTo(655, w.y);
      ctx.stroke();
      ctx.fillStyle = status === "boom" ? "#ef4444" : "#facc15";
      ctx.font = "bold 18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(status === "boom" ? "💥" : "✂️", 505, w.y + 6);
      ctx.textAlign = "left";
    } else {
      ctx.beginPath();
      ctx.moveTo(355, w.y);
      ctx.lineTo(655, w.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(w.label, 355, w.y - 10);
  }

  // Bottom status bar
  ctx.fillStyle =
    status === "boom"
      ? "#dc2626"
      : status === "safe" || status === "cashout"
        ? "#16a34a"
        : "#334155";
  ctx.fillRect(0, 310, W, 50);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px sans-serif";
  ctx.textAlign = "center";
  const foot =
    status === "boom"
      ? `BOOM! SAFE WIRE WAS ${String(safeWire || "").toUpperCase()}  •  LOST ${formatExact(bet)}`
      : status === "cashout"
        ? `DEFUSED! WON ${formatExact(bet * multiplier)} (${multiplier}x) → TEAM BANK`
        : status === "safe"
          ? `SAFE CUT! CASH OUT OR RISK NEXT WIRE (${Math.pow(3, stage + 1)}x)!`
          : `CUT 1 WIRE: 2 = BOOM (0x)  •  1 = SAFE (3x → 9x → 27x)`;
  ctx.fillText(foot, W / 2, 341);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

const activeBombGames = new Map();

function buildBombButtons(bombId, stage, payout) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`eteam_bomb_cut:${bombId}:red`)
      .setLabel("🔴 Red Wire")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`eteam_bomb_cut:${bombId}:blue`)
      .setLabel("🔵 Blue Wire")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`eteam_bomb_cut:${bombId}:green`)
      .setLabel("🟢 Green Wire")
      .setStyle(ButtonStyle.Success),
  );
  if (stage > 0) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`eteam_bomb_cash:${bombId}`)
        .setLabel(`💰 Cash Out (${formatCompact(payout)})`)
        .setStyle(ButtonStyle.Secondary),
    );
  }
  return [row];
}

const WAR_MOVES = {
  attack: { label: "Attack", emoji: "⚔️", beats: "risk" },
  defend: { label: "Defend", emoji: "🛡️", beats: "attack" },
  risk: { label: "Risk", emoji: "💥", beats: "defend" },
};

function buildWarMoveRow(warId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`eteam_war_move:${warId}:attack`)
      .setLabel("⚔️ Attack")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`eteam_war_move:${warId}:defend`)
      .setLabel("🛡️ Defend")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`eteam_war_move:${warId}:risk`)
      .setLabel("💥 Risk")
      .setStyle(ButtonStyle.Success),
  );
}

async function handleTeamWarInteraction(interaction) {
  const id = interaction.customId || "";
  const parts = id.split(":");
  const action = parts[0]; // eteam_war_accept | eteam_war_decline | eteam_war_move
  const warId = parts[1];
  const move = parts[2] || null;

  return withTeamLock(`war:${warId}`, async () => {
    const wars = readStore("teamWars", {});
    const war = wars[warId];
    if (!war) {
      await interaction.reply({
        content: "❌ Yeh war nahi mila.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    // ---- DECLINE ----
    if (action === "eteam_war_decline") {
      if (war.status !== "pending") {
        await interaction.reply({
          content: "❌ Yeh challenge already process ho chuka hai.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      const isDefendLead =
        war.teamBOwner === interaction.user.id ||
        hasTeamPerm(war.teamBId, interaction.user.id, "approveWithdraw") ||
        war.startedBy === interaction.user.id;
      if (!isDefendLead) {
        await interaction.reply({
          content:
            "❌ Sirf defending team ka Owner/Admin decline kar sakta hai.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      war.status = "declined";
      wars[warId] = war;
      writeStore("teamWars", wars);
      await interaction.update({
        content: `❌ **${war.teamBName}** ne war challenge decline kar diya.`,
        embeds: [],
        components: [],
      });
      return true;
    }

    // ---- ACCEPT ----
    if (action === "eteam_war_accept") {
      if (war.status !== "pending" || war.expiresAt < Date.now()) {
        if (war.status === "pending") {
          war.status = "expired";
          writeStore("teamWars", wars);
        }
        await interaction.reply({
          content: "❌ Yeh war challenge expire ho chuka hai.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      const isDefendLead =
        war.teamBOwner === interaction.user.id ||
        hasTeamPerm(war.teamBId, interaction.user.id, "approveWithdraw");
      if (!isDefendLead) {
        await interaction.reply({
          content: `❌ Sirf **${war.teamBName}** ka Owner/Admin accept kar sakta hai.`,
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const bankA = getTeamBank(war.teamAId);
      const bankB = getTeamBank(war.teamBId);
      if (bankA.balance < war.bet || bankB.balance < war.bet) {
        war.status = "cancelled";
        writeStore("teamWars", wars);
        await interaction.update({
          content:
            "❌ Kisi ek team ke bank me ab itne paise nahi hain. War cancelled.",
          embeds: [],
          components: [],
        });
        return true;
      }

      // Lock both bets (escrow)
      const prevA = bankA.balance;
      const prevB = bankB.balance;
      bankA.balance -= war.bet;
      bankB.balance -= war.bet;
      saveTeamBank(war.teamAId, bankA);
      saveTeamBank(war.teamBId, bankB);

      addTransaction(war.teamAId, {
        userId: war.startedBy,
        type: "war_bet",
        amount: war.bet,
        prevBalance: prevA,
        newBalance: bankA.balance,
        note: `War vs ${war.teamBName}`,
      });
      addTransaction(war.teamBId, {
        userId: interaction.user.id,
        type: "war_bet",
        amount: war.bet,
        prevBalance: prevB,
        newBalance: bankB.balance,
        note: `War vs ${war.teamAName}`,
      });

      war.status = "active";
      war.expiresAt = Date.now() + 5 * 60_000;
      wars[warId] = war;
      writeStore("teamWars", wars);

      await interaction.update({
        content: `🔥 **WAR STARTED!** Total Prize: **${formatExact(war.pot)}**`,
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(
              `⚔️ ${war.teamAName} vs ${war.teamBName} — Round ${war.round}`,
            )
            .setDescription(
              `**Score:** **${war.teamAName}** \`${war.scoreA}\` — \`${war.scoreB}\` **${war.teamBName}**\n` +
                `**Total Prize Pool:** \`${formatExact(war.pot)}\`\n\n` +
                `Dono teams ke Owner/Admin apna move select karein (secret rahega!):\n` +
                `⚔️ **Attack** beats 💥 **Risk** • 🛡️ **Defend** beats ⚔️ **Attack** • 💥 **Risk** beats 🛡️ **Defend**`,
            ),
        ],
        components: [buildWarMoveRow(warId)],
      });
      return true;
    }

    // ---- ROUND MOVE ----
    if (action === "eteam_war_move") {
      if (war.status !== "active") {
        await interaction.reply({
          content: "❌ Yeh war khatam ho chuka hai.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      if (!WAR_MOVES[move]) {
        await interaction.reply({
          content: "❌ Invalid move.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const isA =
        war.teamAOwner === interaction.user.id ||
        hasTeamPerm(war.teamAId, interaction.user.id, "playGames") ||
        getUserTeam(war.guildId, interaction.user.id)?.team?.id === war.teamAId;
      const isB =
        war.teamBOwner === interaction.user.id ||
        hasTeamPerm(war.teamBId, interaction.user.id, "playGames") ||
        getUserTeam(war.guildId, interaction.user.id)?.team?.id === war.teamBId;
      const uTeam = getUserTeam(war.guildId, interaction.user.id)?.team;
      const side =
        uTeam?.id === war.teamAId
          ? "A"
          : uTeam?.id === war.teamBId
            ? "B"
            : isA && !isB
              ? "A"
              : isB && !isA
                ? "B"
                : null;
      if (!side) {
        await interaction.reply({
          content:
            "❌ Sirf in dono teams ke members move choose kar sakte hain.",
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      if (side === "A") {
        if (war.moveA) {
          await interaction.reply({
            content: `✅ **${war.teamAName}** ka move pehle se locked hai!`,
            flags: MessageFlags.Ephemeral,
          });
          return true;
        }
        war.moveA = move;
      } else {
        if (war.moveB) {
          await interaction.reply({
            content: `✅ **${war.teamBName}** ka move pehle se locked hai!`,
            flags: MessageFlags.Ephemeral,
          });
          return true;
        }
        war.moveB = move;
      }

      // Wait for opponent move
      if (!war.moveA || !war.moveB) {
        wars[warId] = war;
        writeStore("teamWars", wars);
        await interaction.reply({
          content: `🔒 ${WAR_MOVES[move].emoji} **${WAR_MOVES[move].label}** locked! Doosri team ke move ka intezar hai...`,
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      // Both moves locked -> Resolve round!
      const mA = war.moveA;
      const mB = war.moveB;
      let roundLine = "";
      if (mA === mB) {
        roundLine = `Round ${war.round}: ${WAR_MOVES[mA].emoji} vs ${WAR_MOVES[mB].emoji} — **DRAW!** (Replaying round)`;
      } else if (WAR_MOVES[mA].beats === mB) {
        war.scoreA += 1;
        roundLine = `Round ${war.round}: **${war.teamAName}** (${WAR_MOVES[mA].emoji}) beat **${war.teamBName}** (${WAR_MOVES[mB].emoji})!`;
      } else {
        war.scoreB += 1;
        roundLine = `Round ${war.round}: **${war.teamBName}** (${WAR_MOVES[mB].emoji}) beat **${war.teamAName}** (${WAR_MOVES[mA].emoji})!`;
      }
      war.history.push(roundLine);
      war.moveA = null;
      war.moveB = null;
      war.round += 1;

      // Check Winner (first to 2 wins)
      if (war.scoreA >= 2 || war.scoreB >= 2) {
        const winnerIsA = war.scoreA >= 2;
        const winId = winnerIsA ? war.teamAId : war.teamBId;
        const loseId = winnerIsA ? war.teamBId : war.teamAId;
        const winName = winnerIsA ? war.teamAName : war.teamBName;
        const loseName = winnerIsA ? war.teamBName : war.teamAName;

        war.status = "finished";
        war.winnerId = winId;
        war.finishedAt = Date.now();
        wars[warId] = war;
        writeStore("teamWars", wars);

        const winBank = getTeamBank(winId);
        const prevWinBal = winBank.balance;
        winBank.balance += war.pot;
        if (winBank.balance > winBank.peakBalance)
          winBank.peakBalance = winBank.balance;
        saveTeamBank(winId, winBank);

        const teams = readStore("teams", {});
        if (teams[winId]) {
          teams[winId].warWins = (teams[winId].warWins || 0) + 1;
          teams[winId].warStreak = (teams[winId].warStreak || 0) + 1;
        }
        if (teams[loseId]) {
          teams[loseId].warLosses = (teams[loseId].warLosses || 0) + 1;
          teams[loseId].warStreak = 0;
        }
        writeStore("teams", teams);

        const streak = teams[winId]?.warStreak || 1;
        const warXp = 150 + Math.min(250, streak * 25);
        addTeamXp(war.guildId, winId, warXp);
        addTransaction(winId, {
          userId: "SYSTEM",
          type: "war_win",
          amount: war.pot,
          prevBalance: prevWinBal,
          newBalance: winBank.balance,
          note: `Won War vs ${loseName}`,
        });
        addAuditLog(
          war.guildId,
          winId,
          "SYSTEM",
          "WAR_WON",
          `${winName} defeated ${loseName} for ${formatExact(war.pot)}`,
        );

        await interaction.update({
          content: `🏆 **${winName}** ne Team War jeet kar **${formatExact(war.pot)}** kama liya!`,
          embeds: [
            new EmbedBuilder()
              .setColor(0x22c55e)
              .setTitle(`🏆 WAR OVER — ${winName.toUpperCase()} WINS!`)
              .setDescription(
                `**Final Score:** **${war.teamAName}** \`${war.scoreA}\` — \`${war.scoreB}\` **${war.teamBName}**\n` +
                  `💰 **Prize Paid to ${winName}:** **\`${formatExact(war.pot)}\`**\n` +
                  `🔥 **Win Streak:** \`${streak}\` • **XP Earned:** \`+${warXp} XP\`\n\n` +
                  `**Round History:**\n${war.history.join("\n")}`,
              )
              .setTimestamp(),
          ],
          components: [],
        });
        return true;
      }

      wars[warId] = war;
      writeStore("teamWars", wars);
      await interaction.update({
        content: `⚔️ Next Round!`,
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(
              `⚔️ ${war.teamAName} vs ${war.teamBName} — Round ${war.round}`,
            )
            .setDescription(
              `**Score:** **${war.teamAName}** \`${war.scoreA}\` — \`${war.scoreB}\` **${war.teamBName}**\n` +
                `**Prize Pool:** \`${formatExact(war.pot)}\`\n\n` +
                `**Last Round:** ${roundLine}\n\n` +
                `Agla move choose karein:`,
            ),
        ],
        components: [buildWarMoveRow(warId)],
      });
      return true;
    }

    return false;
  });
}

async function handleEcoTeamInteraction(interaction) {
  if (!interaction.isButton()) return false;
  const id = interaction.customId || "";
  if (id.startsWith("eteam_box_pick:")) {
    const [, boxId, idxRaw] = id.split(":");
    const idx = Number(idxRaw);
    const game = activeBoxGames.get(boxId);
    if (!game || !game.active) {
      await interaction.reply({
        content: "❌ Yeh Mystery Box khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.user.id !== game.userId) {
      await interaction.reply({
        content: "❌ Sirf jisne game start kiya wahi box khol sakta hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    return withTeamLock(game.teamId, async () => {
      if (!game.active) return true;
      game.active = false;
      activeBoxGames.delete(boxId);

      const mult = game.prizes[idx];
      const payout = Math.floor(game.bet * mult);
      const bank = getTeamBank(game.teamId);
      const prevBal = bank.balance;
      bank.totalGamesPlayed += 1;

      const c = getContribution(game.teamId, game.userId);
      c.gamesPlayed += 1;

      if (mult > 0) {
        bank.balance += payout;
        bank.totalGameWins += Math.max(0, payout - game.bet);
        if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
        c.wins += Math.max(0, payout - game.bet);
        addTransaction(game.teamId, {
          userId: game.userId,
          type: "box_win",
          amount: payout,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: `Mystery Box ${mult}x`,
        });
        addTeamXp(game.guildId, game.teamId, mult === 20 ? 300 : 50 * mult);
      } else {
        bank.totalGameLosses += game.bet;
        c.losses += game.bet;
        addTransaction(game.teamId, {
          userId: game.userId,
          type: "box_loss",
          amount: game.bet,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: "Mystery Box empty (0x)",
        });
      }
      saveTeamBank(game.teamId, bank);
      saveContribution(game.teamId, game.userId, c);

      await interaction.update({
        embeds: [
          new EmbedBuilder()
            .setColor(mult === 20 ? 0xfacc15 : mult > 0 ? 0x22c55e : 0xef4444)
            .setTitle(
              mult === 20
                ? "👑 20x MEGA JACKPOT!!"
                : mult > 0
                  ? `🎉 BOX WON — ${mult}x!`
                  : "💨 EMPTY BOX — 0x!",
            )
            .setDescription(
              (mult > 0
                ? `<@${game.userId}> ne **Box ${idx + 1}** se **${formatExact(payout)} (${mult}x)** jeet kar **Team Bank** mein daal diya!`
                : `<@${game.userId}> ne **Box ${idx + 1}** khola aur khali nikla... **${formatExact(game.bet)}** lost!`) +
                `\n🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
            )
            .setTimestamp(),
        ],
        components: buildBoxButtons(boxId, game.prizes, idx),
      });
      return true;
    });
  }

  if (id.startsWith("eteam_pen_kick:") || id.startsWith("eteam_pen_cash:")) {
    const parts = id.split(":");
    const isCash = id.startsWith("eteam_pen_cash:");
    const penId = parts[1];
    const shot = parts[2];
    const game = activePenaltyGames.get(penId);
    if (!game || !game.active) {
      await interaction.reply({
        content: "❌ Yeh Penalty game khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.user.id !== game.userId) {
      await interaction.reply({
        content: "❌ Sirf jisne game start kiya wahi kick kar sakta hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (game.busy) {
      await interaction.reply({
        content: "⏳ Kick replay chal raha hai...",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    return withTeamLock(game.teamId, async () => {
      if (!game.active) return true;
      if (isCash) {
        game.active = false;
        activePenaltyGames.delete(penId);
        const payout = Math.floor(game.bet * game.multiplier);
        const bank = getTeamBank(game.teamId);
        const prevBal = bank.balance;
        bank.balance += payout;
        bank.totalGamesPlayed += 1;
        bank.totalGameWins += Math.max(0, payout - game.bet);
        if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
        saveTeamBank(game.teamId, bank);

        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.wins += Math.max(0, payout - game.bet);
        saveContribution(game.teamId, game.userId, c);
        addTransaction(game.teamId, {
          userId: game.userId,
          type: "penalty_win",
          amount: payout,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: `Cashed out Penalty at ${game.multiplier}x (${game.streak} goals)`,
        });
        addTeamXp(game.guildId, game.teamId, 60 * game.streak);

        const endFrame = renderPenaltyFrame({
          phase: "idle",
          streak: game.streak,
          mult: game.multiplier,
          teamName: game.teamName,
        });
        const eb = new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`💰 PENALTY CASHED OUT — ${game.multiplier}x!`)
          .setDescription(
            `<@${game.userId}> ne **${game.streak} goal(s)** ke saath **${formatExact(payout)}** Team Bank mein save kar liya!\n🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
          )
          .setTimestamp();
        const upd = { embeds: [eb], components: [], attachments: [] };
        if (endFrame) {
          eb.setImage("attachment://penalty.png");
          upd.files = [{ attachment: endFrame, name: "penalty.png" }];
        }
        await interaction.update(upd);
        return true;
      }

      game.busy = true;
      const dirs = ["left", "center", "right"];
      const keeper = dirs[Math.floor(Math.random() * dirs.length)];
      const isGoal = shot !== keeper;

      // Frame 1: Ball flying mid-air + keeper starting dive!
      const midFrame = renderPenaltyFrame({
        shot,
        keeper,
        phase: "mid",
        isGoal,
        streak: game.streak,
        mult: game.multiplier,
        teamName: game.teamName,
      });
      const midEb = new EmbedBuilder()
        .setColor(0xf59e0b)
        .setTitle(
          `⚽ ${game.teamName.toUpperCase()} — KICKING ${shot.toUpperCase()}...`,
        )
        .setDescription(`Ball hawa mein hai... keeper dive kar raha hai! 🧤`);
      const midUpd = {
        embeds: [midEb],
        components: buildPenaltyButtons(
          penId,
          game.streak,
          Math.floor(game.bet * game.multiplier),
          true,
        ),
        attachments: [],
      };
      if (midFrame) {
        midEb.setImage("attachment://penalty.png");
        midUpd.files = [{ attachment: midFrame, name: "penalty.png" }];
      }
      await interaction.update(midUpd);
      await new Promise((r) => setTimeout(r, 800));

      // Frame 2: Result frame!
      if (!isGoal) {
        game.active = false;
        game.busy = false;
        activePenaltyGames.delete(penId);
        const bank = getTeamBank(game.teamId);
        bank.totalGamesPlayed += 1;
        bank.totalGameLosses += game.bet;
        saveTeamBank(game.teamId, bank);
        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.losses += game.bet;
        saveContribution(game.teamId, game.userId, c);
        addTransaction(game.teamId, {
          userId: game.userId,
          type: "penalty_loss",
          amount: game.bet,
          prevBalance: bank.balance,
          newBalance: bank.balance,
          note: `Keeper saved (${shot})`,
        });

        const loseFrame = renderPenaltyFrame({
          shot,
          keeper,
          phase: "end",
          isGoal: false,
          streak: game.streak,
          mult: game.multiplier,
          teamName: game.teamName,
        });
        const loseEb = new EmbedBuilder()
          .setColor(0xef4444)
          .setTitle("🧤 SAVED! KEEPER NE ROK LIYA!")
          .setDescription(
            `Shot: **${shot.toUpperCase()}** • Keeper dived: **${keeper.toUpperCase()}**\n❌ **Lost:** \`${formatExact(game.bet)}\`\n🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
          )
          .setTimestamp();
        const loseUpd = { embeds: [loseEb], components: [], attachments: [] };
        if (loseFrame) {
          loseEb.setImage("attachment://penalty.png");
          loseUpd.files = [{ attachment: loseFrame, name: "penalty.png" }];
        }
        await interaction.editReply(loseUpd).catch(() => {});
        return true;
      }

      game.streak += 1;
      game.multiplier = Math.pow(2, game.streak); // 2x -> 4x -> 8x -> 16x
      const payout = Math.floor(game.bet * game.multiplier);
      game.busy = false;

      if (game.streak >= 4) {
        game.active = false;
        activePenaltyGames.delete(penId);
        const bank = getTeamBank(game.teamId);
        const prevBal = bank.balance;
        bank.balance += payout;
        bank.totalGamesPlayed += 1;
        bank.totalGameWins += payout - game.bet;
        if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
        saveTeamBank(game.teamId, bank);
        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.wins += payout - game.bet;
        saveContribution(game.teamId, game.userId, c);
        addTransaction(game.teamId, {
          userId: game.userId,
          type: "penalty_win",
          amount: payout,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: `MAX 16x Penalty Jackpot!`,
        });
        addTeamXp(game.guildId, game.teamId, 280);

        const maxFrame = renderPenaltyFrame({
          shot,
          keeper,
          phase: "end",
          isGoal: true,
          streak: game.streak,
          mult: game.multiplier,
          teamName: game.teamName,
        });
        const maxEb = new EmbedBuilder()
          .setColor(0xfacc15)
          .setTitle("👑 HAT-TRICK+! 16x MAX JACKPOT GOAL!!")
          .setDescription(
            `**4/4 GOALS!!** <@${game.userId}> ne **${formatExact(payout)} (16x)** **Team Bank** mein jeet liya!\n🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
          )
          .setTimestamp();
        const maxUpd = { embeds: [maxEb], components: [], attachments: [] };
        if (maxFrame) {
          maxEb.setImage("attachment://penalty.png");
          maxUpd.files = [{ attachment: maxFrame, name: "penalty.png" }];
        }
        await interaction.editReply(maxUpd).catch(() => {});
        return true;
      }

      const goalFrame = renderPenaltyFrame({
        shot,
        keeper,
        phase: "end",
        isGoal: true,
        streak: game.streak,
        mult: game.multiplier,
        teamName: game.teamName,
      });
      const goalEb = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(`⚽ GOAL!! — ${game.multiplier}x STREAK (${game.streak}/4)!`)
        .setDescription(
          `Shot: **${shot.toUpperCase()}** • Keeper dived: **${keeper.toUpperCase()}**\n` +
            `💰 **Current Prize:** **\`${formatExact(payout)}\`** (\`${game.multiplier}x\`)\n\n` +
            `**Cash Out** dabao ya agla kick maar kar **\`${Math.pow(2, game.streak + 1)}x\`** jeeto!`,
        );
      const goalUpd = {
        embeds: [goalEb],
        components: buildPenaltyButtons(penId, game.streak, payout),
        attachments: [],
      };
      if (goalFrame) {
        goalEb.setImage("attachment://penalty.png");
        goalUpd.files = [{ attachment: goalFrame, name: "penalty.png" }];
      }
      await interaction.editReply(goalUpd).catch(() => {});
      return true;
    });
  }

  if (id.startsWith("eteam_bomb_cut:") || id.startsWith("eteam_bomb_cash:")) {
    const parts = id.split(":");
    const isCash = id.startsWith("eteam_bomb_cash:");
    const bombId = parts[1];
    const picked = parts[2];
    const game = activeBombGames.get(bombId);
    if (!game || !game.active) {
      await interaction.reply({
        content: "❌ Yeh Bomb game khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.user.id !== game.userId) {
      await interaction.reply({
        content: "❌ Sirf jisne game start kiya wahi wire kaat sakta hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    return withTeamLock(game.teamId, async () => {
      if (!game.active) return true;

      if (isCash) {
        game.active = false;
        activeBombGames.delete(bombId);
        const payout = Math.floor(game.bet * game.multiplier);
        const bank = getTeamBank(game.teamId);
        const prevBal = bank.balance;
        bank.balance += payout;
        bank.totalGamesPlayed += 1;
        bank.totalGameWins += Math.max(0, payout - game.bet);
        if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
        saveTeamBank(game.teamId, bank);

        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.wins += Math.max(0, payout - game.bet);
        saveContribution(game.teamId, game.userId, c);

        addTransaction(game.teamId, {
          userId: game.userId,
          type: "bomb_win",
          amount: payout,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: `Cashed out Bomb Wire at ${game.multiplier}x`,
        });
        addTeamXp(game.guildId, game.teamId, 60 * game.stage);

        const topCash = await getTopTeamWinners(
          interaction.guild,
          game.teamId,
          2,
        );
        const cashFrame = await renderBombFrame({
          teamName: game.teamName,
          stage: game.stage,
          multiplier: game.multiplier,
          bet: game.bet,
          status: "cashout",
          topPlayers: topCash,
        });
        const cashEb = new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`💰 DEFUSED & CASHED OUT — ${game.multiplier}x!`)
          .setDescription(
            `<@${game.userId}> ne **${formatExact(payout)}** (${game.multiplier}x) jeet kar **Team Bank** mein daal diya!\n` +
              `🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
          )
          .setTimestamp();
        const cashUpd = { embeds: [cashEb], components: [], attachments: [] };
        if (cashFrame) {
          cashEb.setImage("attachment://bomb.png");
          cashUpd.files = [{ attachment: cashFrame, name: "bomb.png" }];
        }
        await interaction.update(cashUpd);
        return true;
      }

      // Wire cut!
      if (picked !== game.safeWire) {
        game.active = false;
        activeBombGames.delete(bombId);
        const bank = getTeamBank(game.teamId);
        bank.totalGamesPlayed += 1;
        bank.totalGameLosses += game.bet;
        saveTeamBank(game.teamId, bank);

        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.losses += game.bet;
        saveContribution(game.teamId, game.userId, c);

        addTransaction(game.teamId, {
          userId: game.userId,
          type: "bomb_loss",
          amount: game.bet,
          prevBalance: bank.balance,
          newBalance: bank.balance,
          note: `Exploded at stage ${game.stage + 1} (cut ${picked}, safe was ${game.safeWire})`,
        });

        const topBoom = await getTopTeamWinners(
          interaction.guild,
          game.teamId,
          2,
        );
        const boomFrame = await renderBombFrame({
          teamName: game.teamName,
          stage: game.stage,
          multiplier: game.multiplier,
          bet: game.bet,
          status: "boom",
          picked,
          safeWire: game.safeWire,
          topPlayers: topBoom,
        });
        const boomEb = new EmbedBuilder()
          .setColor(0xef4444)
          .setTitle("💥 BOOM! BOMB EXPLODED!")
          .setDescription(
            `<@${game.userId}> ne **${picked.toUpperCase()}** wire kaata... safe wire **${game.safeWire.toUpperCase()}** tha!\n` +
              `❌ **Lost:** \`${formatExact(game.bet)}\` *(charged to <@${game.userId}>'s record)*\n` +
              `🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
          )
          .setTimestamp();
        const boomUpd = { embeds: [boomEb], components: [], attachments: [] };
        if (boomFrame) {
          boomEb.setImage("attachment://bomb.png");
          boomUpd.files = [{ attachment: boomFrame, name: "bomb.png" }];
        }
        await interaction.update(boomUpd);
        return true;
      }

      // Survived!
      game.stage += 1;
      game.multiplier = Math.pow(3, game.stage); // 3x -> 9x -> 27x
      const payout = Math.floor(game.bet * game.multiplier);

      if (game.stage >= 3) {
        // Auto cash out at MAX 27x!
        game.active = false;
        activeBombGames.delete(bombId);
        const bank = getTeamBank(game.teamId);
        const prevBal = bank.balance;
        bank.balance += payout;
        bank.totalGamesPlayed += 1;
        bank.totalGameWins += payout - game.bet;
        if (bank.balance > bank.peakBalance) bank.peakBalance = bank.balance;
        saveTeamBank(game.teamId, bank);

        const c = getContribution(game.teamId, game.userId);
        c.gamesPlayed += 1;
        c.wins += payout - game.bet;
        saveContribution(game.teamId, game.userId, c);

        addTransaction(game.teamId, {
          userId: game.userId,
          type: "bomb_win",
          amount: payout,
          prevBalance: prevBal,
          newBalance: bank.balance,
          note: `MAX 27x Bomb Wire jackpot!`,
        });
        addTeamXp(game.guildId, game.teamId, 300);

        await interaction.update({
          embeds: [
            new EmbedBuilder()
              .setColor(0xfacc15)
              .setTitle("👑 JACKPOT! BOMB DEFUSED — 27x MAX WIN!!")
              .setDescription(
                `INSANE! <@${game.userId}> ne teeno safe wires kaat kar **${formatExact(payout)} (27x)** **Team Bank** mein jeet liya!\n` +
                  `🏦 **Team Bank:** \`${formatExact(bank.balance)}\``,
              )
              .setTimestamp(),
          ],
          components: [],
        });
        return true;
      }

      const wires = ["red", "blue", "green"];
      game.safeWire = wires[Math.floor(Math.random() * wires.length)];
      const topSafe = await getTopTeamWinners(
        interaction.guild,
        game.teamId,
        2,
      );
      const safeFrame = await renderBombFrame({
        teamName: game.teamName,
        stage: game.stage,
        multiplier: game.multiplier,
        bet: game.bet,
        status: "safe",
        picked,
        topPlayers: topSafe,
      });
      const safeEb = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle(`✅ SAFE CUT! — ${game.multiplier}x MULTIPLIER!`)
        .setDescription(
          `<@${game.userId}> bach gaye! Current prize: **\`${formatExact(payout)}\`** (\`${game.multiplier}x\`)\n` +
            `🎯 **Stage:** \`${game.stage}/3\` • Next cut: **\`${Math.pow(3, game.stage + 1)}x\`**`,
        );
      const safeUpd = {
        embeds: [safeEb],
        components: buildBombButtons(bombId, game.stage, payout),
        attachments: [],
      };
      if (safeFrame) {
        safeEb.setImage("attachment://bomb.png");
        safeUpd.files = [{ attachment: safeFrame, name: "bomb.png" }];
      }
      await interaction.update(safeUpd);
      return true;
    });
  }

  if (id.startsWith("eteam_heist_join:")) {
    const heistId = id.split(":")[1];
    const allH = readStore("teamHeists", {});
    const h = allH[heistId];
    if (!h || h.status !== "open" || h.endsAt < Date.now()) {
      await interaction.reply({
        content: "❌ Yeh Heist khatam ho chuka hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const uCtx = getUserTeam(h.guildId, interaction.user.id);
    if (!uCtx || uCtx.team.id !== h.teamId) {
      await interaction.reply({
        content: `❌ Sirf **${h.teamName}** ke members join kar sakte hain.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (
      !hasTeamPerm(h.teamId, interaction.user.id, "playGames") ||
      getContribution(h.teamId, interaction.user.id).canPlayGames === false
    ) {
      await interaction.reply({
        content: "❌ Aapko team games khelne ki permission nahi hai.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (h.participants.includes(interaction.user.id)) {
      await interaction.reply({
        content: "✅ Aap pehle se is Heist me hain!",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    h.participants.push(interaction.user.id);
    allH[heistId] = h;
    writeStore("teamHeists", allH);

    const n = h.participants.length;
    const chance =
      n >= 5 ? 80 : n === 4 ? 72 : n === 3 ? 65 : n === 2 ? 52 : 40;
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle(`🚨 TEAM HEIST — ${h.teamName.toUpperCase()}!`)
          .setDescription(
            `<@${h.startedBy}> ne **${formatExact(h.bet)}** ka Heist start kiya hai!\n\n` +
              `👥 **Joined (${n}):** ${h.participants.map((pid) => `<@${pid}>`).join(", ")}\n` +
              `🎯 **Win Chance:** \`${chance}%\` *(1=40%, 2=52%, 3=65%, 4=72%, 5+=80%)*\n` +
              `💰 **Win Payout:** \`2x – 2.5x\` → Team Bank\n` +
              `⏳ **Starts:** <t:${Math.floor(h.endsAt / 1000)}:R>\n\n` +
              `Team members niche **Join Heist** button dabayein!`,
          )
          .setFooter({ text: `Heist ID: ${heistId} • Min Bet: $100,000` }),
      ],
    });
    return true;
  }
  if (id.startsWith("eteam_war_")) return handleTeamWarInteraction(interaction);
  if (!id.startsWith("eteam_wr_")) return false;

  const isApprove = id.startsWith("eteam_wr_approve:");
  const reqId = id.split(":")[1];
  const reqs = readStore("withdrawRequests", {});
  const req = reqs[reqId];

  if (!req || req.status !== "pending") {
    await interaction.reply({
      content: "❌ Yeh request expire ya process ho chuki hai.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (!hasTeamPerm(req.teamId, interaction.user.id, "approveWithdraw")) {
    await interaction.reply({
      content:
        "❌ Sirf Owner ya authorized Admin approve/reject kar sakta hai.",
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  return withTeamLock(req.teamId, async () => {
    const freshReqs = readStore("withdrawRequests", {});
    const fresh = freshReqs[reqId];
    if (!fresh || fresh.status !== "pending") {
      await interaction.reply({
        content: "❌ Request already processed.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (!isApprove) {
      fresh.status = "rejected";
      fresh.reviewedBy = interaction.user.id;
      writeStore("withdrawRequests", freshReqs);
      await interaction.update({
        content: `❌ Withdraw request \`${reqId}\` (**${formatExact(fresh.amount)}** for <@${fresh.userId}>) **rejected** by <@${interaction.user.id}>.`,
        components: [],
      });
      return true;
    }

    const bank = getTeamBank(fresh.teamId);
    if (bank.balance < fresh.amount) {
      await interaction.reply({
        content: "❌ Team bank balance insufficient.",
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const prev = bank.balance;
    bank.balance -= fresh.amount;
    bank.totalWithdrawals += fresh.amount;
    saveTeamBank(fresh.teamId, bank);

    const c = getContribution(fresh.teamId, fresh.userId);
    c.withdrawals += fresh.amount;
    saveContribution(fresh.teamId, fresh.userId, c);
    addBalance(fresh.userId, fresh.amount);

    fresh.status = "approved";
    fresh.reviewedBy = interaction.user.id;
    writeStore("withdrawRequests", freshReqs);

    addTransaction(fresh.teamId, {
      userId: fresh.userId,
      type: "withdraw",
      amount: fresh.amount,
      prevBalance: prev,
      newBalance: bank.balance,
      note: `Approved by ${interaction.user.id}`,
    });
    addAuditLog(
      fresh.guildId,
      fresh.teamId,
      interaction.user.id,
      "WITHDRAW_APPROVED",
      `${fresh.userId}: ${formatExact(fresh.amount)}`,
    );

    await interaction.update({
      content: `✅ Withdraw request \`${reqId}\` (**${formatExact(fresh.amount)}** to <@${fresh.userId}>) **approved** by <@${interaction.user.id}>!`,
      components: [],
    });
    return true;
  });
}

module.exports = {
  handleEcoTeam,
  handleEcoTeamInteraction,
  getGlobalSettings,
  getUserTeam,
  getTeamBank,
  getContribution,
  calculateMemberEntitlement,
};
