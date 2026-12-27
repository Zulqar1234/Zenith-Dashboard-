export type CommandCategory =
  | 'Filter'
  | 'Spotify'
  | 'Utility'
  | 'Economy'
  | 'Fun'
  | 'Information'
  | 'Leveling'
  | 'Management'
  | 'Moderation'
  | 'Music'
  | 'Playlists'
  | 'Settings'
  | 'Sources'
  | 'Stats'
  | 'Tickets'
  | 'Voice';

export interface CommandCatalogEntry {
  id: string;
  name: string;
  aliases: string;
  category: CommandCategory;
  description: string;
}

export const COMMAND_CATEGORY_ORDER: CommandCategory[] = [
  'Filter',
  'Spotify',
  'Utility',
  'Economy',
  'Fun',
  'Information',
  'Leveling',
  'Management',
  'Moderation',
  'Music',
  'Playlists',
  'Settings',
  'Sources',
  'Stats',
  'Tickets',
  'Voice',
];

const c = (
  category: CommandCategory,
  name: string,
  aliases: string,
  description: string
): CommandCatalogEntry => ({
  id: `cmd-${category.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9-]/g, '')}`,
  name,
  aliases,
  category,
  description,
});

export const COMMAND_CATALOG: CommandCatalogEntry[] = [
  // Filter (26)
  c('Filter', 'filter', 'filters, fx', 'Apply audio filters to enhance your music experience'),
  c('Filter', 'acoustic', '', 'Optimized for acoustic instruments and vocals'),
  c('Filter', 'bassboost', '', 'Enhances low frequencies for stronger bass'),
  c('Filter', 'chipmunk', '', 'High-pitched voice effect'),
  c('Filter', 'clarity', '', 'Enhances mid-range frequencies for vocal clarity'),
  c('Filter', 'clearfilters', 'nofilter, resetfilter, filteroff', 'Remove all active audio filters'),
  c('Filter', 'danceflow', '', 'Enhanced rhythm and beat for dance music'),
  c('Filter', 'daycore', '', 'Lowered pitch and slightly increased speed'),
  c('Filter', 'deepbass', '', 'Extra deep bass with reduced high frequencies'),
  c('Filter', 'doubletime', '', 'Increases playback speed'),
  c('Filter', 'eightD', '', 'Creates a rotating 3D audio effect'),
  c('Filter', 'electronic', '', 'EQ preset optimized for electronic music'),
  c('Filter', 'highquality', '', 'Enhances audio quality with balanced EQ and dynamics'),
  c('Filter', 'karaoke', '', 'Reduces vocals for karaoke effect'),
  c('Filter', 'nightcore', '', 'Increased speed and pitch for an energetic feel'),
  c('Filter', 'party', '', 'Enhanced low and mid frequencies for party atmosphere'),
  c('Filter', 'pitch', '', 'Extreme pitch increase'),
  c('Filter', 'pop', '', 'EQ preset optimized for pop music'),
  c('Filter', 'rock', '', 'Enhanced mids and slight bass boost for rock music'),
  c('Filter', 'slowmo', '', 'Slows down audio for a dramatic effect'),
  c('Filter', 'soft', '', 'Softens high frequencies for a more relaxed sound'),
  c('Filter', 'superbass', '', 'Extreme bass boost for maximum impact'),
  c('Filter', 'television', '', 'Simulates TV audio quality'),
  c('Filter', 'treblebass', '', 'Enhanced bass with treble for clarity'),
  c('Filter', 'vaporwave', '', 'Slowed down pitch with reverb and tremolo'),
  c('Filter', 'vibrate', '', 'Adds vibrato and tremolo effects'),

  // Spotify (3)
  c('Spotify', 'spotify-playlists', 'spotify playlist, spotify list, spl', 'View and play your linked Spotify playlists'),
  c('Spotify', 'spotify-login', 'spotify link, spotify connect, sp-link, sp-login', 'Link your Spotify profile to access your public playlists'),
  c('Spotify', 'spotify-unlink', 'spotify disconnect', 'Unlink your Spotify profile from the bot'),

  // Utility (19)
  c('Utility', 'equalizer', 'eq, customequal, eqset', 'Advanced equalizer with interactive controls to customize your sound profile'),
  c('Utility', 'afk', 'away', 'Set your status to AFK (Away From Keyboard)'),
  c('Utility', 'avatar', 'av, pfp', "Get a user's avatar"),
  c('Utility', 'banner', 'userbanner', "Get a user's banner"),
  c('Utility', 'changelogs', 'updates, patchnotes', 'View the latest bot updates and bug fixes'),
  c('Utility', 'convert', 'currency, crypto, price', 'Convert between any currencies/cryptocurrencies or check market prices'),
  c('Utility', 'deco', 'decoration, avatardeco', "Get a user's avatar decoration"),
  c('Utility', 'firstmsg', 'fmsg', 'Get the first message in the current channel or the provided channel'),
  c('Utility', 'fix', '', 'Forcefully destroy and restart the music player to fix bugged states.'),
  c('Utility', 'math', '', 'Evaluate simple arithmetic or complex mathematical expressions (calculus, algebra, etc.)'),
  c('Utility', 'mcstats', 'mcstatus, mcs', 'Fetch and display stats of a Minecraft server or player.'),
  c('Utility', 'nameplate', 'plate', "Get a user's nameplate"),
  c('Utility', 'notifications', 'notification, notifs, notif', 'Configure and manage social media notifications.'),
  c('Utility', 'roleinfo', 'ri', 'Get detailed information about a role'),
  c('Utility', 'say', '', 'Send a message as a user.'),
  c('Utility', 'serverinfo', 'si, guildinfo', 'Get detailed information about the server'),
  c('Utility', 'snipe', '', 'Fetch recently deleted or edited messages in the channel'),
  c('Utility', 'translate', 'tr', 'Translate text or a message to another language'),
  c('Utility', 'userinfo', 'ui, whois', 'Get detailed information about a user'),

  // Economy (25)
  c('Economy', 'balance', 'bal', "Check your or another user's balance."),
  c('Economy', 'bank', '', 'View your bank account information.'),
  c('Economy', 'beg', '', 'Beg for some spare change.'),
  c('Economy', 'blackjack', 'bj', 'Play a game of Blackjack against another user for money!'),
  c('Economy', 'crash', '', 'Stake-style Crash game for money! Cash out before it crashes.'),
  c('Economy', 'daily', '', 'Claim your daily reward!'),
  c('Economy', 'deposit', 'dep', 'Deposit cash balance into your bank account.'),
  c('Economy', 'dice', 'd', 'Stake-style Dice game for money! Predict the roll result.'),
  c('Economy', 'eteam', '', 'Manage your economy team!'),
  c('Economy', 'glassbridge', 'bridge, sgbridge', 'Squid Game Glass Bridge - Step carefully to cross and win big!'),
  c('Economy', 'guessbox', 'gbox, boxguess', 'Choose the correct box to win!'),
  c('Economy', 'leaderboardmoney', 'leaderboardm, lbm, ecotop, topeco', 'View the global money leaderboard!'),
  c('Economy', 'limbo', '', 'Stake-style Limbo game! Set a target and hope for the best.'),
  c('Economy', 'luckyspin', 'spin, wheel', 'Spin the royal wheel and test your luck!'),
  c('Economy', 'mines', 'm', 'Play Mines for money! Find gems to increase your multiplier.'),
  c('Economy', 'moles', '', 'Play Moles and win big! Whack them before they hide.'),
  c('Economy', 'payhistory', 'ph, transactions', 'Check transaction history.'),
  c('Economy', 'plinko', '', 'Stake-style Plinko game for money! Watch the ball fall.'),
  c('Economy', 'russianroulette', 'rr', 'Test your luck in a deadly game of Russian Roulette for money!'),
  c('Economy', 'tower', '', 'Stake-style Tower game! Climb the levels to increase your multiplier.'),
  c('Economy', 'transfer', 'pay', 'Transfer money to another user.'),
  c('Economy', 'unscramble', 'unscram, us', 'Unscramble the scrambled word before the time runs out!'),
  c('Economy', 'weekly', '', 'Claim your weekly reward!'),
  c('Economy', 'withdraw', 'with', 'Withdraw cash from your bank account.'),
  c('Economy', 'work', '', 'Work hard to earn some money!'),

  // Fun (25)
  c('Fun', 'aki', '', 'Play the famous Akinator character guessing game!'),
  c('Fun', 'clickrace', 'cr', 'Test your reaction speed in Click Race!'),
  c('Fun', 'coolrate', 'howcool', 'Check how cool you or someone else is'),
  c('Fun', 'cuddle', '', 'Cuddle someone'),
  c('Fun', 'cute', 'cuterate', 'Check how cute you or someone else is'),
  c('Fun', 'flag', 'guesscountry, countryguess', 'Guess the country by its flag!'),
  c('Fun', 'gayrate', 'howgay', 'Check how gay you or someone else is'),
  c('Fun', 'hangman', 'hm', 'Play an interactive Hangman game'),
  c('Fun', 'hug', '', 'Hug someone'),
  c('Fun', 'iq', '', 'Check how smart you or someone else is'),
  c('Fun', 'kiss', '', 'Kiss someone'),
  c('Fun', 'memorymatch', 'mm', 'Play a game of Memory Match!'),
  c('Fun', 'pat', '', 'Pat someone'),
  c('Fun', 'punch', '', 'Punch someone'),
  c('Fun', 'rps', 'rockpaperscissors', 'Play Rock Paper Scissors with someone or the bot'),
  c('Fun', 'shame', '', 'Shame someone for their actions'),
  c('Fun', 'ship', '', 'Ship two users together'),
  c('Fun', 'simprate', 'howsimp', 'Check how much of a simp you or someone else is'),
  c('Fun', 'slap', '', 'Slap someone'),
  c('Fun', 'tictactoe', 'ttt', 'Play Tic Tac Toe with someone or the bot'),
  c('Fun', 'trust', '', 'Show how much you trust someone'),
  c('Fun', 'wordle', '', 'Challenge someone to a 5-letter Wordle match!'),
  c('Fun', 'dumrate', 'howdumb, dumbrate', 'Check how dumb you or someone else is'),
  c('Fun', 'factcheck', 'fc, truth', 'Fact check a statement, a replied message, or a user'),
  c('Fun', 'kill', '', 'Kills a user.'),

  // Information (11)
  c('Information', 'help', 'h, commands', 'Display help information about Zenith commands'),
  c('Information', 'reportbug', 'bug', 'Report a bug to the developers'),
  c('Information', 'reportuser', 'report', 'Report a user for breaking rules or abusing the bot'),
  c('Information', 'suggest', '', 'Send a suggestion for the bot'),
  c('Information', 'invite', 'inv, add', 'Want Zenith in your server? Use this command to add me!'),
  c('Information', 'lavalink', 'node, lavainfo', 'Show information about connected Lavalink nodes'),
  c('Information', 'membercount', 'members, mc', 'Show the member count of this server'),
  c('Information', 'ping', 'latency, pong', 'Check bot latency'),
  c('Information', 'shard', 'shards, shardinfo, shardstats', 'Displays detailed information about all bot shards'),
  c('Information', 'botinfo', 'info, about, stats', 'Displays information about Zenith'),
  c('Information', 'uptime', 'up, online', "Check Zenith's and Lavalink's uptime plus system info"),

  // Leveling (18)
  c('Leveling', 'addlevel', 'addlvl', 'Add levels to a user (admin)'),
  c('Leveling', 'addxp', '', 'Add XP to a user (admin)'),
  c('Leveling', 'exportlevels', 'exportlevel, lvlexport', 'Export all user levels for this server as TXT or JSON (admin, 1hr cooldown)'),
  c('Leveling', 'importlevels', 'importlevel, lvlimport', 'Import user levels from a TXT or JSON file attachment (admin)'),
  c('Leveling', 'leaderboard', 'lb, top, ranks', 'View the XP leaderboard'),
  c('Leveling', 'levelblacklist', 'xpban, lvlblacklist', 'Prevent a user from earning XP in the leveling system'),
  c('Leveling', 'leveling', '', 'Enable and configure the leveling system for this server'),
  c('Leveling', 'levelnotification', 'levelmessage, levelmsg', 'Update the level-up notification message'),
  c('Leveling', 'levelreset', 'resetlevel, lvlreset', 'Reset level data for a user or all users in this guild'),
  c('Leveling', 'noxpchannel', 'noxp-channel', 'Add or remove a NoXP channel from the leveling system'),
  c('Leveling', 'noxprole', 'noxp-role', 'Add or remove a NoXP role from the leveling system'),
  c('Leveling', 'rank', 'level, lvl, profile', "View your (or another user's) rank card"),
  c('Leveling', 'removelevel', 'removelvl', 'Remove levels from a user (admin)'),
  c('Leveling', 'removexp', '', 'Remove XP from a user (admin)'),
  c('Leveling', 'rewards', 'levelreward, reward', 'Set or view level role rewards'),
  c('Leveling', 'setlevel', 'setlvl', "Set a user's level (admin)"),
  c('Leveling', 'setxp', '', "Set a user's XP (admin)"),
  c('Leveling', 'wallpaper', 'wp, background, bg', 'View and select your rank card wallpaper'),

  // Management (18)
  c('Management', 'channelcreate', 'cc, createchannel', 'Create a new channel in the server.'),
  c('Management', 'channeldelete', 'cd, deletechannel', 'Delete a channel from the server.'),
  c('Management', 'channelrename', 'crename, renamechannel', 'Rename a channel in the server.'),
  c('Management', 'hide', '', 'Hide one or multiple channels from the @everyone role.'),
  c('Management', 'lock', '', 'Lock one or multiple channels to prevent users from sending messages.'),
  c('Management', 'nickname', 'nick, setnick', "Change a user's nickname in the server."),
  c('Management', 'rolecreate', 'crole, createrole', 'Create a new role in the server.'),
  c('Management', 'roledelete', 'rd, deleterole', 'Delete a role from the server.'),
  c('Management', 'rolegive', 'rg, addrole', 'Give a role to one or multiple users.'),
  c('Management', 'roleremove', 'rrem, removerole', 'Remove a role from one or multiple users.'),
  c('Management', 'rolerename', 'rrename, renamerole', 'Rename a role in the server.'),
  c('Management', 'unhide', '', 'Unhide one or multiple channels for the @everyone role.'),
  c('Management', 'unlock', '', 'Unlock one or multiple channels to allow users to send messages.'),
  c('Management', 'api', '', 'Manage read-only API keys for external integrations'),
  c('Management', 'emoji', '', 'Manage server emojis.'),
  c('Management', 'event', 'tournament, events', 'Manage tournaments and server events'),
  c('Management', 'sticker', '', 'Manage server stickers.'),
  c('Management', 'temprole', '', 'Manage temporary roles for server members.'),

  // Moderation (13)
  c('Moderation', 'antiping', 'dontping', 'Configure anti-ping protections and bypasses for users, roles, and channels.'),
  c('Moderation', 'ban', '', 'Ban a member from the server'),
  c('Moderation', 'kick', '', 'Kick a member from the server'),
  c('Moderation', 'modlogs', '', 'View or remove moderation logs for a user'),
  c('Moderation', 'mute', '', 'Timeout a member'),
  c('Moderation', 'nicklock', '', "Locks a user's nickname, preventing changes."),
  c('Moderation', 'nickunlock', '', "Unlocks a user's nickname, allowing nickname changes again."),
  c('Moderation', 'purge', '', 'Delete messages or remove reactions with advanced filters'),
  c('Moderation', 'unban', '', 'Unban a user from the server'),
  c('Moderation', 'unmute', '', 'Remove timeout from a member'),
  c('Moderation', 'voteban', '', 'Start a vote to ban a member from the server'),
  c('Moderation', 'votekick', '', 'Start a vote to kick a member from the server'),
  c('Moderation', 'warn', '', 'Warn a member or manage warnings'),

  // Music (28)
  c('Music', 'guessmusic', 'gm, guesssong', 'Guess the Hindi song by listening to it!'),
  c('Music', 'history', 'recent', 'View your listening history with options to add songs to queue'),
  c('Music', 'play', 'p', 'Play music from direct audio links or various sources including YouTube, Spotify, SoundCloud, Apple Music, Deezer'),
  c('Music', 'previous', 'prev, back', 'Play the previous song in history'),
  c('Music', 'search', 'find', 'Search for a track on YouTube, Spotify, or SoundCloud.'),
  c('Music', 'sleep', 'timer, stopafter', 'Stop playback after a given time (e.g., 1h 30m, 45s)'),
  c('Music', 'livelyrics', 'llive, ll', 'Fetch and display live synced lyrics using lrclib.net'),
  c('Music', 'bump', 'addtoupcoming, add2upcoming, add2top, addtotop', 'Move a song in the queue to the first position'),
  c('Music', 'clear', 'qclear, flush', 'Clear the entire queue'),
  c('Music', 'join', 'j', 'Join your voice channel'),
  c('Music', 'likes', 'liked, favorites, favs', 'View and manage your liked songs with options to play or remove them'),
  c('Music', 'loop', 'repeat', 'Change the loop mode (none, track, queue)'),
  c('Music', 'lyrics', 'lyric, l', 'Display lyrics for the currently playing song'),
  c('Music', 'move', 'shift', 'Move a song in the queue to a new position'),
  c('Music', 'musicstats', 'mstats, ms, musicinfo', 'View music listening statistics for this server or a user'),
  c('Music', 'nowplaying', 'np, current', 'Show information about the currently playing track'),
  c('Music', 'pause', '', 'Pause the current playing track'),
  c('Music', 'queue', 'q, list', 'Display the current music queue'),
  c('Music', 'recorder', 'record, rec', 'Record voice channel audio with premium dashboard features.'),
  c('Music', 'remove', 'rm', 'Remove a song from the queue by position'),
  c('Music', 'replay', 'firse', 'Replays the current playing track'),
  c('Music', 'resume', 'unpause, continue', 'Resume the current paused track'),
  c('Music', 'seek', 'jump', 'Seek to a position in the current track'),
  c('Music', 'shuffle', 'mix, randomize', 'Shuffle the current music queue'),
  c('Music', 'skip', 's, next', 'Skip the current playing song'),
  c('Music', 'stop', 'clear, leave, disconnect, dc', 'Stop playback and clear the queue'),
  c('Music', 'tts', 'ts', 'Text-to-Speech system for guilds.'),
  c('Music', 'volume', 'vol, v', 'Adjust or display the playback volume'),

  // Playlists (8)
  c('Playlists', 'move-tracks', 'playlist-move, move-track, move-in-playlist', 'Move tracks within your playlist'),
  c('Playlists', 'add-to-playlist', 'add2pl, playlist-add, pl-add', 'Add the current playing track or tracks from queue to a playlist'),
  c('Playlists', 'create-playlist', 'createplaylist, newplaylist, playlist-create, create-pl', 'Create a new playlist'),
  c('Playlists', 'playlists', 'pl, myplaylists, list-playlists', 'View and manage your playlists'),
  c('Playlists', 'delete-from-playlist', 'remove-from-playlist, playlist-remove, playlist-delete', 'Delete one or more tracks from your playlist'),
  c('Playlists', 'delete-playlist', 'playlist-delete, removeplaylist, remove-playlist', 'Delete one of your playlists'),
  c('Playlists', 'edit-playlist', 'playlist-edit, rename-playlist, playlist-rename', "Edit a playlist's name"),
  c('Playlists', 'load-playlist', 'playlist-load, pl-load, playpl, play-playlist', 'Load and play tracks from a playlist'),

  // Settings (23)
  c('Settings', 'autoplay', 'ap, auto', 'Enable or disable automatic song recommendations when your queue ends.'),
  c('Settings', 'noptoggle', 'npt, noprefixtoggle, noprefix, nop', 'Toggle your personal no-prefix mode'),
  c('Settings', 'prefix', 'setprefix', 'View or change the Zenith prefix for this server'),
  c('Settings', 'request', 'req', 'Set up request channel system for the bot'),
  c('Settings', 'automod', 'am', 'Setup the Automod system via interactive dashboard'),
  c('Settings', 'autoresponder', 'ar', 'Manage server autoresponders'),
  c('Settings', 'autorole', '', 'Configure auto-assign roles for users and bots on join'),
  c('Settings', 'boostnotifier', 'boostalert, boostnotif', 'Setup and manage server boost notifications'),
  c('Settings', 'counting', '', 'Configure and manage the counting channel system.'),
  c('Settings', 'disablecmd', 'offcmd', 'Disable a specific command or category in the server'),
  c('Settings', 'enablecmd', 'oncmd', 'Enable a previously disabled command or category in the server or channel'),
  c('Settings', 'honeypot', '', 'Set up and manage honeypot channels'),
  c('Settings', 'ignorechannel', 'ignore', 'Manage ignored channels and bypasses where the bot will not respond to commands'),
  c('Settings', 'lvlreq', '', 'Set level requirements or bypasses for commands'),
  c('Settings', 'mediachannel', '', 'Configure and manage media-only enforcement channels'),
  c('Settings', 'settheme', 'themeset, cardtheme', 'Set card themes for this server.'),
  c('Settings', '247', 'stay, 24/7, stayin', 'Enable or disable 24/7 mode for Zenith in this server'),
  c('Settings', 'suggestions', 'suggestion, suggest, sg', 'Setup and manage the suggestion system'),
  c('Settings', 'tagvanity', 'tv, vanitytag', 'Manage tag vanity configuration (give/remove role when user equips or removes a tag)'),
  c('Settings', 'tempvc', 'tempvoice, voice, generator, vckit', 'Advanced TempVoice management system'),
  c('Settings', 'theme', 'themes, themepreview', 'View current themes and interactively preview/set other themes.'),
  c('Settings', 'translator', '', 'Manage auto-translation channels'),
  c('Settings', 'welcomer', 'welcome, greet', 'Setup and manage welcome & leave messages'),

  // Sources (4)
  c('Sources', 'jiosaavn', 'js, saavn', 'Play music from JioSaavn.'),
  c('Sources', 'youtube', 'yt', 'Play music from YouTube.'),
  c('Sources', 'deezer', 'dz', 'Play music from Deezer.'),
  c('Sources', 'soundcloud', 'sc', 'Play music from SoundCloud.'),

  // Stats (12)
  c('Stats', 'exportstats', 'statsexport, exportstat', 'Export all server statistics as a JSON file (admin)'),
  c('Stats', 'importstats', 'statsimport, importstat', 'Import server statistics from an exported JSON file (admin)'),
  c('Stats', 'sactivity', 'sact, useractivity, activitystats', "Show a targeted user's dynamic activity statistics"),
  c('Stats', 'schannel', 'sch, channelstats, statschannel', 'Show server stats and charts for a specific text channel'),
  c('Stats', 'schart', 'chart, serverchart, scharts', 'Show interactive charts and statistics for the server'),
  c('Stats', 'sinvites', 'sinv, invitestats', 'Show invite stats and charts for a user'),
  c('Stats', 'sserver', 'ss', 'Show server-wide stats overview dashboard'),
  c('Stats', 'sstats', 'ssstats, sstat, servercategorystats', 'Show server-wide stats dashboards for specific categories'),
  c('Stats', 'statsadmin', 'adminstats, sadmin', 'Manipulate stats tracker data for users (admin)'),
  c('Stats', 'statsreset', 'resetstats, statreset', 'Reset statistics for a user or the entire server (admin)'),
  c('Stats', 'stattop', 'st', 'Show server-wide top member and channel statistics'),
  c('Stats', 'suser', 'userstats, statsuser, su', 'Show server stats and charts for a specific user'),

  // Tickets (18)
  c('Tickets', 'tadd', '', 'Add users to the current ticket'),
  c('Tickets', 'tai', '', 'Inspect AI Ticket Assistant usage records'),
  c('Tickets', 'tanalytics', 'tstats', 'View ticket analytics and stats for this server, or a user/panel'),
  c('Tickets', 'tclaim', '', 'Claim the current ticket'),
  c('Tickets', 'tclose', '', 'Close the current ticket'),
  c('Tickets', 'tcloseall', '', 'Close all open tickets of a panel or all panels (admin only)'),
  c('Tickets', 'tcloserequest', '', 'Request the ticket creator to close the ticket'),
  c('Tickets', 'tdeescalate', 'tdeesalate', 'De-escalate the current ticket'),
  c('Tickets', 'tdelete', '', 'Delete the current closed ticket channel'),
  c('Tickets', 'tdeleteall', '', 'Delete all closed tickets of a panel or all panels (admin only)'),
  c('Tickets', 'tescalate', 'tescelate', 'Escalate the current ticket'),
  c('Tickets', 'tfix', '', 'Find and resolve glitched open tickets whose channels no longer exist'),
  c('Tickets', 'tinactive', '', 'Show tickets with no recent activity or staff/creator response'),
  c('Tickets', 'tremove', '', 'Remove users from the current ticket'),
  c('Tickets', 'trename', '', 'Rename the current ticket channel'),
  c('Tickets', 'treopen', '', 'Reopen a closed ticket'),
  c('Tickets', 'tshift', 'shiftcategory', 'Shift the current ticket to another ticket category'),
  c('Tickets', 'tunclaim', '', 'Unclaim the current ticket'),

  // Voice (8)
  c('Voice', 'vcban', 'voiceban', 'Ban one or more users from voice channels (globally or specific VC), list bans, or view user info.'),
  c('Voice', 'vcdeafen', '', 'Server-deafen one or more users in a voice channel with optional duration.'),
  c('Voice', 'vckick', 'vcdisconnect', 'Disconnect one or more users from their voice channel.'),
  c('Voice', 'vcmove', 'vcmoveall', 'Move one or more users to another voice channel, or move all members from one channel to another.'),
  c('Voice', 'vcmute', '', 'Server-mute one or more users in a voice channel with optional duration.'),
  c('Voice', 'vcunban', 'voiceunban', 'Unban one or more users from voice channels (globally or from a specific VC).'),
  c('Voice', 'vcundeafen', '', 'Server-undeafen one or more users in a voice channel.'),
  c('Voice', 'vcunmute', '', 'Server-unmute one or more users in a voice channel.'),
];

export const DEFAULT_LOGGING_ACTIONS = [
  { id: 'message_edit', name: 'Message Edit', description: 'Logs when a user edits their message content.', channelId: '', enabled: false },
  { id: 'message_delete', name: 'Message Delete', description: 'Logs when a message is deleted.', channelId: '', enabled: false },
  { id: 'guild_ban_add', name: 'Guild Ban Add', description: 'Logs when a user is banned from the server.', channelId: '', enabled: false },
  { id: 'guild_ban_remove', name: 'Guild Ban Remove', description: 'Logs when a user is unbanned.', channelId: '', enabled: false },
  { id: 'member_mute', name: 'Member Mute', description: 'Logs when a user is timed out.', channelId: '', enabled: false },
  { id: 'member_unmute', name: 'Member Unmute', description: 'Logs when a user timeout is removed.', channelId: '', enabled: false },
  { id: 'role_added', name: 'Role Added', description: 'Logs when a role is added to a member.', channelId: '', enabled: false },
  { id: 'role_removed', name: 'Role Removed', description: 'Logs when a role is removed from a member.', channelId: '', enabled: false },
  { id: 'role_update', name: 'Role Rename/Update', description: 'Logs when role name or details are updated.', channelId: '', enabled: false },
  { id: 'role_delete', name: 'Role Delete', description: 'Logs when a server role is deleted.', channelId: '', enabled: false },
  { id: 'role_created', name: 'Role Created', description: 'Logs when a new role is created.', channelId: '', enabled: false },
  { id: 'channel_update', name: 'Channel Update', description: 'Logs when a channel name/topic/category changes.', channelId: '', enabled: false },
  { id: 'channel_create', name: 'Channel Create', description: 'Logs when a new channel is created.', channelId: '', enabled: false },
  { id: 'channel_delete', name: 'Channel Delete', description: 'Logs when a channel is deleted.', channelId: '', enabled: false },
  { id: 'member_kicked', name: 'Member Kicked', description: 'Logs when a member is kicked from the server.', channelId: '', enabled: false },
  { id: 'vc_join', name: 'VC Join', description: 'Logs when a member joins a voice channel.', channelId: '', enabled: true },
  { id: 'vc_leave', name: 'VC Leave', description: 'Logs when a member leaves a voice channel.', channelId: '', enabled: true },
  { id: 'reaction_added', name: 'Reaction Added', description: 'Logs when a reaction is added to a message.', channelId: '', enabled: false },
  { id: 'reaction_removed', name: 'Reaction Removed', description: 'Logs when a reaction is removed from a message.', channelId: '', enabled: false },
];

export const CARD_THEMES = [
  { id: 'default', label: 'Default', accent: '#ff4d52', bg: '#111115' },
  { id: 'crimson-noir', label: 'Crimson Noir', accent: '#ef4444', bg: '#180d0f' },
  { id: 'cyber-neon', label: 'Cyber Neon', accent: '#06b6d4', bg: '#0c141a' },
  { id: 'royal-gold', label: 'Royal Gold', accent: '#facc15', bg: '#19140a' },
  { id: 'aurora-violet', label: 'Aurora Violet', accent: '#a855f7', bg: '#140e1f' },
  { id: 'emerald-pulse', label: 'Emerald Pulse', accent: '#22c55e', bg: '#0b1711' },
  { id: 'midnight-slate', label: 'Midnight Slate', accent: '#64748b', bg: '#11161f' },
  { id: 'sunset-coral', label: 'Sunset Coral', accent: '#fb7185', bg: '#1a1014' },
];

export type AutomodAction = 'warn' | 'delete' | 'timeout' | 'kick' | 'ban' | 'alert' | 'lockdown';

export interface AutomodRuleMeta {
  key: string;
  label: string;
  description: string;
  group: 'Core' | 'Security' | 'Content' | 'Formatting' | 'Files & Bots' | 'Join Protection';
  defaultEnabled: boolean;
  defaultAction: AutomodAction;
  allowedActions: AutomodAction[];
  thresholdLabel?: string;
  thresholdDefault?: number;
  thresholdMin?: number;
  thresholdMax?: number;
  windowSecDefault?: number;
  specialField?: 'allowedDomains' | 'words' | 'dangerousExtensions' | 'protectedDomains';
}

const MSG_ACTIONS: AutomodAction[] = ['warn', 'delete', 'timeout', 'kick', 'ban'];
const RAID_ACTIONS: AutomodAction[] = ['alert', 'kick', 'ban', 'lockdown'];

export const DEFAULT_BLOCKED_EXTENSIONS = ['exe', 'scr', 'bat', 'cmd', 'js', 'vbs', 'jar', 'msi', 'apk'];

export const URL_DOMAIN_PRESETS = ['tenor', 'giphy', 'youtube', 'twitch', 'tiktok', 'instagram', 'discord', 'steam'];

export const AUTOMOD_RULES_CATALOG: AutomodRuleMeta[] = [
  { key: 'antiSpam', label: 'Anti Spam', description: 'Prevents rapid message bursts (per 5 seconds).', group: 'Core', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (MSG/5S)', thresholdDefault: 5, thresholdMin: 2, thresholdMax: 20 },
  { key: 'antiCaps', label: 'Anti Caps', description: 'Blocks excessive uppercase messages.', group: 'Core', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (%)', thresholdDefault: 70, thresholdMin: 10, thresholdMax: 100 },
  { key: 'antiLink', label: 'Anti Link', description: 'Blocks unauthorized URLs and bare domains.', group: 'Core', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, specialField: 'allowedDomains' },
  { key: 'antiInvites', label: 'Anti Invites', description: 'Blocks unauthorized Discord invite links.', group: 'Core', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'massMention', label: 'Mass Mention', description: 'Stops excessive user and role mentions.', group: 'Core', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (MENTIONS)', thresholdDefault: 10, thresholdMin: 2, thresholdMax: 50 },
  { key: 'emojiSpam', label: 'Emoji Spam', description: 'Limits excessive custom and unicode emojis.', group: 'Core', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (EMOJIS)', thresholdDefault: 10, thresholdMin: 3, thresholdMax: 100 },
  { key: 'nsfwFilter', label: 'NSFW Filter', description: 'Blocks explicit adult websites and domains.', group: 'Core', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiSpoiler', label: 'Anti Spoiler', description: 'Blocks ||spoiler|| text walls.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiBold', label: 'Anti Bold', description: 'Blocks **bold** markdown formatting.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiBigFont', label: 'Anti Big Font', description: 'Blocks # heading big font markdown.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiItalics', label: 'Anti Italics', description: 'Blocks *italic* markdown formatting.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiUnderline', label: 'Anti Underline', description: 'Blocks __underline__ markdown formatting.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiStrike', label: 'Anti Strikethrough', description: 'Blocks ~~strikethrough~~ markdown formatting.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiCodeBlock', label: 'Anti Code Block', description: 'Blocks inline and fenced `code` blocks.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiNewlines', label: 'Anti Newlines', description: 'Limits messages with excessive line breaks.', group: 'Formatting', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (LINES)', thresholdDefault: 10, thresholdMin: 2, thresholdMax: 100 },
  { key: 'antiEveryone', label: 'Anti Everyone', description: 'Blocks @everyone and @here mentions.', group: 'Security', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiPhishing', label: 'Anti Phishing', description: 'Blocks scam domains, shorteners, and fake Nitro/Steam links.', group: 'Security', defaultEnabled: true, defaultAction: 'timeout', allowedActions: MSG_ACTIONS },
  { key: 'antiZalgo', label: 'Anti Zalgo', description: 'Blocks glitchy combining-character zalgo text.', group: 'Content', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiRepeat', label: 'Anti Repeat', description: 'Blocks repeated duplicate messages from a user.', group: 'Core', defaultEnabled: true, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD (REPEATS)', thresholdDefault: 4, thresholdMin: 2, thresholdMax: 20 },
  { key: 'wallOfText', label: 'Wall Of Text', description: 'Blocks overly long single messages.', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'MAX CHARACTERS', thresholdDefault: 1500, thresholdMin: 200, thresholdMax: 4000 },
  { key: 'badWords', label: 'Bad Words', description: 'Filters blocked words with evasion & leetspeak detection.', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, specialField: 'words' },
  { key: 'antiAdvertising', label: 'Anti Advertising', description: 'Blocks social media, YouTube, Twitch, and WhatsApp promos.', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiStickers', label: 'Anti Stickers', description: 'Blocks sticker spam in chat channels.', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS },
  { key: 'antiDuplicateAcrossChannels', label: 'Duplicate Across Channels', description: 'Detects identical copy-pasted spam across multiple channels.', group: 'Security', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'CHANNELS COUNT', thresholdDefault: 3, thresholdMin: 2, thresholdMax: 50, windowSecDefault: 30 },
  { key: 'antiAttachmentSpam', label: 'Attachment Spam', description: 'Limits rapid file/image attachment uploads.', group: 'Files & Bots', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'ATTACHMENTS', thresholdDefault: 6, thresholdMin: 2, thresholdMax: 100, windowSecDefault: 30 },
  { key: 'dangerousFiles', label: 'Dangerous Files', description: 'Blocks risky executable extensions (.exe, .scr, .bat, etc.).', group: 'Files & Bots', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'FILE COUNT', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 50, specialField: 'dangerousExtensions' },
  { key: 'antiCharacterSpam', label: 'Character Spam', description: 'Blocks long runs of repeated characters (e.g. aaaaaaaaaaaa).', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'REPEATED CHARS', thresholdDefault: 12, thresholdMin: 4, thresholdMax: 100 },
  { key: 'antiInvisibleCharacters', label: 'Invisible Characters', description: 'Blocks zero-width and bidi invisible characters.', group: 'Security', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'THRESHOLD', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 100 },
  { key: 'antiUnicodeAbuse', label: 'Unicode Abuse', description: 'Blocks mixed-script homoglyph spoofing tokens.', group: 'Security', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'MIXED TOKENS', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 50 },
  { key: 'antiSpoofedLinks', label: 'Spoofed Links', description: 'Blocks lookalike punycode and fake brand URLs.', group: 'Security', defaultEnabled: true, defaultAction: 'timeout', allowedActions: MSG_ACTIONS, thresholdLabel: 'LINKS COUNT', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 10 },
  { key: 'antiDomainImpersonation', label: 'Domain Impersonation', description: 'Protects brands like discord.com & steamcommunity.com from fakes.', group: 'Security', defaultEnabled: true, defaultAction: 'timeout', allowedActions: MSG_ACTIONS, thresholdLabel: 'LINKS COUNT', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 10, specialField: 'protectedDomains' },
  { key: 'antiSuspiciousFileNames', label: 'Suspicious File Names', description: 'Blocks double extensions (invoice.pdf.exe) and hidden files.', group: 'Files & Bots', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'FILES COUNT', thresholdDefault: 1, thresholdMin: 1, thresholdMax: 20 },
  { key: 'antiWebhookSpam', label: 'Webhook Spam', description: 'Limits rapid webhook message bursts.', group: 'Files & Bots', defaultEnabled: false, defaultAction: 'delete', allowedActions: ['delete', 'alert'], thresholdLabel: 'MSG / WINDOW', thresholdDefault: 5, thresholdMin: 2, thresholdMax: 50, windowSecDefault: 5 },
  { key: 'antiBotSpam', label: 'Bot Spam', description: 'Limits rapid message bursts from external bots.', group: 'Files & Bots', defaultEnabled: false, defaultAction: 'delete', allowedActions: ['delete', 'alert'], thresholdLabel: 'MSG / WINDOW', thresholdDefault: 5, thresholdMin: 2, thresholdMax: 50, windowSecDefault: 5 },
  { key: 'antiNewAccountLinks', label: 'New Account Links', description: 'Blocks URLs sent by newly created Discord accounts.', group: 'Join Protection', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'ACCOUNT AGE (DAYS)', thresholdDefault: 7, thresholdMin: 1, thresholdMax: 365 },
  { key: 'antiExcessiveMessageEdits', label: 'Excessive Message Edits', description: 'Detects rapid message edit spamming.', group: 'Content', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'EDITS / WINDOW', thresholdDefault: 5, thresholdMin: 2, thresholdMax: 50, windowSecDefault: 30 },
  { key: 'antiExcessiveMessageDeletions', label: 'Excessive Message Deletions', description: 'Alerts staff when a user has many authored messages deleted.', group: 'Content', defaultEnabled: false, defaultAction: 'alert', allowedActions: ['alert'], thresholdLabel: 'DELETES / WINDOW', thresholdDefault: 5, thresholdMin: 2, thresholdMax: 50, windowSecDefault: 60 },
  { key: 'newMemberLinks', label: 'New Member Links', description: 'Blocks URLs posted by freshly joined server members.', group: 'Join Protection', defaultEnabled: false, defaultAction: 'warn', allowedActions: MSG_ACTIONS, thresholdLabel: 'JOIN AGE (MIN)', thresholdDefault: 10, thresholdMin: 1, thresholdMax: 1440 },
  { key: 'ghostPingLog', label: 'Ghost Ping Log', description: 'Logs and flags deleted messages that contained mentions.', group: 'Security', defaultEnabled: false, defaultAction: 'alert', allowedActions: ['alert'] },
  { key: 'antiRaid', label: 'Anti Raid', description: 'Detects mass-join raids with optional auto-lockdown.', group: 'Join Protection', defaultEnabled: false, defaultAction: 'alert', allowedActions: RAID_ACTIONS, thresholdLabel: 'JOINS / WINDOW', thresholdDefault: 8, thresholdMin: 3, thresholdMax: 100, windowSecDefault: 10 },
  { key: 'newAccount', label: 'New Account Filter', description: 'Acts on newly created accounts when joining the server.', group: 'Join Protection', defaultEnabled: false, defaultAction: 'kick', allowedActions: ['timeout', 'kick', 'ban'], thresholdLabel: 'MIN AGE (DAYS)', thresholdDefault: 7, thresholdMin: 1, thresholdMax: 365 },
];

export const AUTOMOD_PRESETS: Record<'light' | 'balanced' | 'strict', { enabled: string[]; action: AutomodAction; thresholds: Record<string, number>; raidAction: AutomodAction; raidWindowSec: number }> = {
  light: {
    enabled: ['antiSpam', 'antiRepeat', 'antiPhishing', 'antiEveryone', 'massMention', 'antiInvites', 'nsfwFilter', 'antiZalgo'],
    action: 'warn',
    thresholds: { antiSpam: 6, antiRepeat: 5, massMention: 12, antiRaid: 10, newAccount: 3 },
    raidAction: 'alert',
    raidWindowSec: 10,
  },
  balanced: {
    enabled: ['antiSpam', 'antiRepeat', 'antiPhishing', 'antiEveryone', 'massMention', 'antiInvites', 'nsfwFilter', 'antiZalgo', 'antiLink', 'antiDuplicateAcrossChannels', 'newMemberLinks', 'dangerousFiles'],
    action: 'delete',
    thresholds: { antiSpam: 5, antiRepeat: 4, massMention: 8, antiRaid: 8, newAccount: 7, antiDuplicateAcrossChannels: 3, newMemberLinks: 10 },
    raidAction: 'alert',
    raidWindowSec: 10,
  },
  strict: {
    enabled: AUTOMOD_RULES_CATALOG.filter((r) => r.key !== 'ghostPingLog').map((r) => r.key),
    action: 'timeout',
    thresholds: { antiSpam: 3, antiRepeat: 3, massMention: 5, antiRaid: 5, newAccount: 14, antiDuplicateAcrossChannels: 2, antiAttachmentSpam: 4, dangerousFiles: 1, newMemberLinks: 60 },
    raidAction: 'lockdown',
    raidWindowSec: 5,
  },
};
