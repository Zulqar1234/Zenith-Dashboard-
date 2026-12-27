const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createMusic } = require("../Music");

function createPlayback(guildId) {
    const player = new EventEmitter();
    const sentMessages = [];
    player.track = null;
    player.played = [];
    player.paused = false;
    player.node = {
        rest: {
            resolve: async query => query.startsWith("scsearch:")
                ? { loadType: "empty" }
                : ({
                loadType: "search",
                data: [
                    {
                        encoded: "restricted-track",
                        info: {
                            title: "Restricted",
                            author: "Artist",
                            length: 60000,
                            sourceName: "youtube",
                            uri: "https://www.youtube.com/watch?v=restricted"
                        }
                    },
                    {
                        encoded: "next-track",
                        info: { title: "Next", author: "Artist", length: 60000 }
                    }
                ]
            })
        }
    };
    player.playTrack = async ({ track }) => {
        player.track = track.encoded;
        player.played.push(track.encoded);
    };
    player.stopTrack = async () => {
        const encoded = player.track;
        player.track = null;
        await Promise.all(player.listeners("end").map(listener => listener({
            reason: "stopped",
            track: { encoded }
        })));
    };
    player.setPaused = async paused => {
        player.paused = paused;
    };
    player.setGlobalVolume = async volume => {
        player.volume = volume;
    };

    const voiceChannel = {
        id: "voice",
        name: "Voice",
        members: new Map(),
        isVoiceBased: () => true,
        permissionsFor: () => ({ has: () => true })
    };
    const textChannel = {
        id: "text",
        send: async value => {
            sentMessages.push(value);
            return {};
        }
    };
    const guild = {
        id: guildId,
        shardId: 0,
        name: "Test Guild",
        iconURL: () => null,
        members: {
            cache: new Map(),
            fetch: async id => {
                const member = guild.members.cache.get(id);
                if (!member) throw new Error("Unknown member.");
                return member;
            }
        },
        voiceStates: { cache: new Map() },
        channels: { cache: new Map([["voice", voiceChannel], ["text", textChannel]]) },
        systemChannel: textChannel
    };
    const shoukaku = {
        connections: new Map(),
        players: new Map(),
        joinVoiceChannel: async options => {
            shoukaku.connections.set(options.guildId, { channelId: options.channelId });
            shoukaku.players.set(options.guildId, player);
            return player;
        },
        leaveVoiceChannel: async id => {
            shoukaku.connections.delete(id);
            shoukaku.players.delete(id);
        }
    };
    const music = createMusic(
        {
            user: { id: "bot" },
            guilds: { cache: new Map([[guildId, guild]]) }
        },
        shoukaku
    );
    const message = {
        guild,
        author: { id: null, tag: "tester", bot: false },
        member: {
            voice: {
                channel: voiceChannel
            }
        },
        channel: textChannel,
        content: ".play test",
        reply: async value => {
            sentMessages.push(value);
            return value;
        }
    };

    return { guildId, guild, message, music, player, shoukaku, sentMessages };
}

function enqueueNextTrack(music, guildId) {
    music.queues.get(guildId).tracks.push({
        encoded: "next-track",
        info: { title: "Next", author: "Artist", length: 60000 }
    });
}

function hasNowPlayingMessage(messages) {
    return messages.some(item =>
        item.embeds?.some(embed => embed.data?.title === "🎵 Now Playing") ||
        item.files?.some(file => String(file.name || file.data?.name || "").startsWith("np-"))
    );
}

test("track exceptions skip an inaccessible current track and ignore its delayed end event", async () => {
    const { guildId, message, music, player } = createPlayback("music-exception-test");
    try {
        await music.handleMessage(message);
        enqueueNextTrack(music, guildId);
        const failed = { track: { encoded: "restricted-track" }, exception: { message: "This video requires login." } };

        await Promise.all([
            ...player.listeners("exception").map(listener => listener(failed)),
            ...player.listeners("end").map(listener => listener({
                reason: "loadFailed",
                track: { encoded: "restricted-track" }
            }))
        ]);

        assert.deepEqual(player.played, ["restricted-track", "next-track"]);
        assert.equal(music.queues.get(guildId).current.encoded, "next-track");
    } finally {
        music.queues.delete(guildId);
    }
});

test("Shoukaku's lowercase loadFailed reason skips the failed track", async () => {
    const { guildId, message, music, player } = createPlayback("music-load-failed-test");
    try {
        await music.handleMessage(message);
        enqueueNextTrack(music, guildId);
        await Promise.all(player.listeners("end").map(listener => listener({
            reason: "loadFailed",
            track: { encoded: "restricted-track" }
        })));

        assert.deepEqual(player.played, ["restricted-track", "next-track"]);
        assert.equal(music.queues.get(guildId).current.encoded, "next-track");
    } finally {
        music.queues.delete(guildId);
    }
});

test("Shoukaku's lowercase stopped reason advances to the next track", async () => {
    const { guildId, message, music, player } = createPlayback("music-skip-test");
    try {
        await music.handleMessage(message);
        enqueueNextTrack(music, guildId);
        await music.handleMessage({ ...message, content: ".skip" });

        assert.deepEqual(player.played, ["restricted-track", "next-track"]);
        assert.equal(music.queues.get(guildId).current.encoded, "next-track");
    } finally {
        music.queues.delete(guildId);
    }
});

test("Now Playing is sent only after Lavalink starts the matching track", async () => {
    const { guildId, message, music, player, sentMessages } = createPlayback("music-start-event-test");
    try {
        await music.handleMessage(message);
        await music.handleMessage({ ...message, content: ".nowplaying" });
        assert.equal(
            sentMessages.some(item =>
                item.embeds?.some(embed => embed.data?.title === "⏳ Track Loading")
            ),
            true
        );
        assert.equal(hasNowPlayingMessage(sentMessages), false);

        await Promise.all(player.listeners("start").map(listener => listener({
            track: { encoded: "restricted-track" }
        })));

        assert.equal(hasNowPlayingMessage(sentMessages), true);
    } finally {
        music.queues.delete(guildId);
    }
});

test("failed tracks are skipped without a misleading Now Playing message", async () => {
    const { guildId, message, music, player, sentMessages } = createPlayback("music-no-false-now-playing-test");
    try {
        await music.handleMessage(message);
        enqueueNextTrack(music, guildId);
        await Promise.all(player.listeners("exception").map(listener => listener({
            track: { encoded: "restricted-track" },
            exception: {
                message: [
                    "(yts.version: 1.18.2) All clients failed to load the item.",
                    "",
                    "Client [ANDROID_VR] failed: This video requires login."
                ].join("\n")
            }
        })));

        assert.equal(
            hasNowPlayingMessage(sentMessages),
            false
        );
        assert.equal(
            sentMessages.some(item => item.embeds?.some(embed => embed.data?.title === "Track Unavailable")),
            true
        );
    } finally {
        music.queues.delete(guildId);
    }
});

test("default music searches use YouTube and queue returned search tracks", async () => {
    const { guildId, message, music, player } = createPlayback("music-search-test");
    const resolvedQueries = [];
    const resolve = player.node.rest.resolve;
    player.node.rest.resolve = async query => {
        resolvedQueries.push(query);
        return resolve(query);
    };
    try {
        await music.handleMessage(message);
        assert.deepEqual(resolvedQueries, ["ytsearch:test"]);
        assert.equal(music.queues.get(guildId).current.encoded, "restricted-track");
    } finally {
        music.queues.delete(guildId);
    }
});

test("playlist results queue all returned tracks", async () => {
    const { guildId, message, music, player } = createPlayback("music-playlist-test");
    player.node.rest.resolve = async () => ({
        loadType: "playlist",
        data: {
            tracks: [
                { encoded: "playlist-one", info: { title: "One", sourceName: "youtube" } },
                { encoded: "playlist-two", info: { title: "Two", sourceName: "youtube" } }
            ]
        }
    });
    try {
        await music.handleMessage({ ...message, content: ".play playlist" });
        assert.equal(music.queues.get(guildId).current.encoded, "playlist-one");
        assert.deepEqual(
            music.queues.get(guildId).tracks.map(track => track.encoded),
            ["playlist-two"]
        );
    } finally {
        music.queues.delete(guildId);
    }
});

test("YouTube playback failure attempts SoundCloud before announcing unavailable", async () => {
    const { guildId, message, music, player, sentMessages } = createPlayback("music-soundcloud-fallback-test");
    const resolvedQueries = [];
    const resolve = player.node.rest.resolve;
    player.node.rest.resolve = async query => {
        resolvedQueries.push(query);
        if (query.startsWith("scsearch:")) {
            return {
                loadType: "search",
                data: [{
                    encoded: "soundcloud-fallback",
                    info: { title: "Restricted (SoundCloud)", author: "Artist", sourceName: "soundcloud" }
                }]
            };
        }
        return resolve(query);
    };
    try {
        await music.handleMessage(message);
        await Promise.all(player.listeners("exception").map(listener => listener({
            track: { encoded: "restricted-track" },
            exception: { message: "All YouTube clients failed." }
        })));

        assert.deepEqual(resolvedQueries, ["ytsearch:test", "scsearch:Restricted Artist"]);
        assert.equal(music.queues.get(guildId).current.encoded, "soundcloud-fallback");
        assert.equal(player.played[player.played.length - 1], "soundcloud-fallback");
        assert.equal(
            sentMessages.some(item => item.embeds?.some(embed => embed.data?.title === "Track Unavailable")),
            false
        );
        await Promise.all(player.listeners("start").map(listener => listener({
            track: { encoded: "soundcloud-fallback" }
        })));
        assert.equal(
            hasNowPlayingMessage(sentMessages),
            true
        );
    } finally {
        music.queues.delete(guildId);
    }
});

test("track failure with no SoundCloud result announces unavailable and advances", async () => {
    const { guildId, message, music, player, sentMessages } = createPlayback("music-fallback-failure-test");
    const resolve = player.node.rest.resolve;
    player.node.rest.resolve = async query =>
        query.startsWith("scsearch:")
            ? { loadType: "error", data: { message: "SoundCloud lookup failed." } }
            : resolve(query);
    try {
        await music.handleMessage(message);
        enqueueNextTrack(music, guildId);
        await Promise.all(player.listeners("exception").map(listener => listener({
            track: { encoded: "restricted-track" },
            exception: { message: "All YouTube clients failed." }
        })));

        assert.equal(music.queues.get(guildId).current.encoded, "next-track");
        assert.equal(player.played[player.played.length - 1], "next-track");
        assert.equal(
            sentMessages.some(item => item.embeds?.some(embed => embed.data?.title === "Track Unavailable")),
            true
        );
    } finally {
        music.queues.delete(guildId);
    }
});

test("local audio is resolved only from the dedicated audio directory", async () => {
    const { guildId, message, music, player } = createPlayback("music-local-audio-test");
    const audioDirectory = path.resolve(__dirname, "..", "audio");
    const fileName = `music-test-${process.pid}-${Date.now()}.mp3`;
    const filePath = path.join(audioDirectory, fileName);
    let resolvedIdentifier;
    let response;
    player.node.rest.resolve = async identifier => {
        resolvedIdentifier = identifier;
        return {
            loadType: "track",
            data: {
                encoded: "local-track",
                info: { title: "Local track", author: "Test", sourceName: "local" }
            }
        };
    };

    fs.writeFileSync(filePath, Buffer.alloc(0));
    try {
        await music.handleMessage({
            ...message,
            content: `.play local:${fileName}`,
            reply: async value => {
                response = value;
                return value;
            }
        });
        assert.equal(resolvedIdentifier, filePath);
        assert.equal(music.queues.get(guildId).current.encoded, "local-track");
    } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        music.queues.delete(guildId);
    }
});

test("local audio rejects traversal outside the dedicated directory", async () => {
    const { guildId, message, music, player } = createPlayback("music-local-audio-traversal-test");
    let resolverCalled = false;
    let response;
    player.node.rest.resolve = async () => {
        resolverCalled = true;
        return { loadType: "empty" };
    };

    try {
        await music.handleMessage({
            ...message,
            content: ".play local:..\\package.json",
            reply: async value => {
                response = value;
                return value;
            }
        });
        assert.equal(resolverCalled, false);
        assert.match(response.embeds[0].data.description, /inside the Zenith audio folder/i);
    } finally {
        music.queues.delete(guildId);
    }
});

test("dashboard music state and controls operate on the live guild queue", async () => {
    const { guildId, guild, music, player, shoukaku } = createPlayback("music-dashboard-control-test");
    const current = {
        encoded: "current-track",
        info: {
            title: "Current Song",
            author: "Artist",
            length: 120000,
            sourceName: "youtube"
        },
        requester: { id: "123456789012345678", tag: "listener" }
    };
    const upcoming = {
        encoded: "up-next-track",
        info: { title: "Up Next", length: 60000, sourceName: "soundcloud" },
        requester: { id: "223456789012345678", tag: "manager" }
    };
    const queue = music.getQueue(guildId);
    queue.current = current;
    queue.tracks.push(upcoming);
    queue.player = player;
    queue.voiceChannel = "voice";
    queue.volume = 42;
    queue.loop = "track";
    shoukaku.connections.set(guildId, { channelId: "voice" });
    shoukaku.players.set(guildId, player);
    const requester = {
        id: "123456789012345678",
        voice: { channelId: "voice" }
    };
    guild.members.cache.set(requester.id, requester);
    guild.voiceStates.cache.set(requester.id, {
        channelId: "voice",
        member: requester
    });

    try {
        const initial = music.getDashboardState(guildId);
        assert.equal(initial.queue.length, 2);
        assert.equal(initial.queue[0].title, "Current Song");
        assert.equal(initial.queue[0].requestedBy, "listener");
        assert.equal(initial.queue[1].source, "SoundCloud");
        assert.equal(initial.volume, 42);
        assert.equal(initial.loopMode, "track");

        const paused = await music.controlDashboard(guildId, {
            action: "toggle-pause",
            requester
        });
        assert.equal(paused.paused, true);

        const adjusted = await music.controlDashboard(guildId, {
            action: "volume",
            volume: 125,
            requester
        });
        assert.equal(adjusted.volume, 125);
        assert.equal(player.volume, 125);

        const removed = await music.controlDashboard(guildId, {
            action: "remove",
            trackId: "up-next-track",
            requester
        });
        assert.deepEqual(removed.queue.map(track => track.title), ["Current Song"]);
    } finally {
        music.queues.delete(guildId);
    }
});

test("dashboard music queue additions use the connected player's search results", async () => {
    const { guildId, guild, message, music, player, shoukaku } = createPlayback("music-dashboard-queue-test");
    const queue = music.getQueue(guildId);
    queue.current = {
        encoded: "playing-track",
        info: { title: "Playing", length: 60000 }
    };
    queue.player = player;
    queue.voiceChannel = "voice";
    queue.textChannel = message.channel;
    shoukaku.connections.set(guildId, { channelId: "voice" });
    shoukaku.players.set(guildId, player);
    const requester = {
        id: "323456789012345678",
        tag: "server-manager",
        voice: { channelId: "voice" }
    };
    guild.members.cache.set(requester.id, requester);
    guild.voiceStates.cache.set(requester.id, {
        channelId: "voice",
        member: requester
    });

    try {
        const result = await music.addDashboardTrack(
            guildId,
            "dashboard search",
            requester
        );
        assert.equal(result.state.queue.length, 2);
        assert.equal(result.state.queue[1].requestedBy, "server-manager");
        assert.equal(result.track.title, result.state.queue[1].title);
        assert.ok(result.state.queue[1].id);
    } finally {
        music.queues.delete(guildId);
    }
});

test("dashboard music queue additions reject members in a different voice channel", async () => {
    const { guildId, guild, message, music, player, shoukaku } = createPlayback("music-dashboard-voice-access-test");
    const queue = music.getQueue(guildId);
    queue.current = {
        encoded: "playing-track",
        info: { title: "Playing", length: 60000 }
    };
    queue.player = player;
    queue.voiceChannel = "voice";
    shoukaku.connections.set(guildId, { channelId: "voice" });
    shoukaku.players.set(guildId, player);
    const requester = {
        id: "423456789012345678",
        voice: { channelId: "different-voice" }
    };
    guild.members.cache.set(requester.id, requester);
    guild.voiceStates.cache.set(requester.id, {
        channelId: "different-voice",
        member: requester
    });

    try {
        await assert.rejects(
            music.addDashboardTrack(guildId, "dashboard search", requester),
            /same voice channel as Zenith/i
        );
    } finally {
        music.queues.delete(guildId);
    }
});

test("dashboard music controls reject members in a different voice channel", async () => {
    const { guildId, guild, music, player, shoukaku } = createPlayback("music-dashboard-control-voice-test");
    const queue = music.getQueue(guildId);
    queue.current = {
        encoded: "playing-track",
        info: { title: "Playing", length: 60000 }
    };
    queue.player = player;
    queue.voiceChannel = "voice";
    shoukaku.connections.set(guildId, { channelId: "voice" });
    shoukaku.players.set(guildId, player);
    const requester = {
        id: "523456789012345678",
        voice: { channelId: "different-voice" }
    };
    guild.members.cache.set(requester.id, requester);
    guild.voiceStates.cache.set(requester.id, {
        channelId: "different-voice",
        member: requester
    });

    try {
        await assert.rejects(
            music.controlDashboard(guildId, {
                action: "toggle-pause",
                requester
            }),
            /same voice channel as Zenith/i
        );
        assert.equal(player.paused, false);
    } finally {
        music.queues.delete(guildId);
    }
});
