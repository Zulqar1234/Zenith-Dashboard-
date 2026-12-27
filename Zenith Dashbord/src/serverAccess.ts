const MANAGE_GUILD_PERMISSION = 1n << 5n;
const ADMINISTRATOR_PERMISSION = 1n << 3n;

export interface GuildPermissionSnapshot {
  id: string;
  owner: boolean;
  permissions: string;
  permissions_new?: string;
}

export function canManageGuild(guild: GuildPermissionSnapshot): boolean {
  try {
    const permissions = BigInt(
      guild.permissions_new || guild.permissions || "0",
    );
    return (
      guild.owner ||
      (permissions & (ADMINISTRATOR_PERMISSION | MANAGE_GUILD_PERMISSION)) !==
        0n
    );
  } catch {
    return false;
  }
}

export function filterVisibleGuilds<T extends GuildPermissionSnapshot>(
  guilds: T[],
  botGuildIds: ReadonlySet<string>,
): T[] {
  return guilds.filter(
    (guild) => botGuildIds.has(guild.id) || canManageGuild(guild),
  );
}

export function canMemberAccessGuildRoute(
  method: string,
  requestUrl: string,
  guildId: string,
): boolean {
  const pathname = new URL(requestUrl, "http://localhost").pathname;
  const basePath = `/api/guilds/${encodeURIComponent(guildId)}`;
  if (method === "GET" && pathname === `${basePath}/overview`) return true;
  if (pathname === `${basePath}/music` && method === "GET") return true;
  return (
    method === "POST" &&
    (pathname === `${basePath}/music/queue` ||
      pathname === `${basePath}/music/control`)
  );
}
