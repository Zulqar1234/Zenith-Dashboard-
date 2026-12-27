const assert = require("node:assert/strict");
const { test } = require("node:test");
const { ButtonStyle, PermissionFlagsBits } = require("discord.js");
const {
    applyVoiceRoleRules,
    createComponents,
    assignAutoroleRoles,
    filterRestorableRoleIds,
} = require("../autorole");

test("disabled autorole shows the green application emoji and enable action", () => {
    const [buttonRow] = createComponents("guild-id", { enabled: false, roles: [] });
    const button = buttonRow.components[0].toJSON();

    assert.equal(button.label, "Click To Enable");
    assert.equal(button.style, ButtonStyle.Success);
    assert.deepEqual(button.emoji, {
        name: "1521082744921128970",
        id: "1583100042841956453"
    });
});

test("enabled autorole shows the red application emoji and disable action", () => {
    const [buttonRow] = createComponents("guild-id", { enabled: true, roles: ["role-id"] });
    const button = buttonRow.components[0].toJSON();

    assert.equal(button.label, "Click To Disable");
    assert.equal(button.style, ButtonStyle.Danger);
    assert.deepEqual(button.emoji, {
        name: "1521082725375807539",
        id: "1583099924264784033"
    });
});

test("enabled autorole assigns selected roles to a new human member", async () => {
    const role = {
        id: "assignable-role",
        managed: false,
        position: 2,
        permissions: { has: () => false }
    };
    const botMember = {
        permissions: { has: permission => permission === PermissionFlagsBits.ManageRoles },
        roles: { highest: { position: 3 } }
    };
    const assigned = [];
    const member = {
        user: { bot: false, tag: "new-member" },
        guild: {
            id: "guild-id",
            members: { me: botMember },
            roles: { cache: new Map([[role.id, role]]) }
        },
        roles: {
            add: async (roles, reason) => assigned.push({ roles, reason })
        }
    };

    const count = await assignAutoroleRoles(member, { enabled: true, roles: [role.id] });

    assert.equal(count, 1);
    assert.equal(assigned.length, 1);
    assert.deepEqual(assigned[0].roles, [role]);
    assert.equal(assigned[0].reason, "Zenith Autorole: New member joined");
});

test("autorole does not assign roles above the bot or to bot accounts", async () => {
    const role = {
        id: "higher-role",
        managed: false,
        position: 10,
        permissions: { has: () => false }
    };
    const botMember = {
        permissions: { has: permission => permission === PermissionFlagsBits.ManageRoles },
        roles: { highest: { position: 3 } }
    };
    let assignCount = 0;
    const member = {
        user: { bot: false },
        guild: {
            id: "guild-id",
            members: { me: botMember },
            roles: { cache: new Map([[role.id, role]]) }
        },
        roles: { add: async () => { assignCount++; } }
    };

    assert.equal(await assignAutoroleRoles(member, { enabled: true, roles: [role.id] }), 0);
    assert.equal(
        await assignAutoroleRoles(
            { ...member, user: { bot: true } },
            { enabled: true, roles: [role.id] }
        ),
        0
    );
    assert.equal(assignCount, 0);
});

test("voice autorole applies configured join and leave rules", async () => {
    const roleId = "123456789012345678";
    const role = {
        id: roleId,
        managed: false,
        position: 2,
        permissions: { has: () => false }
    };
    const roles = new Set([roleId]);
    const changes = [];
    const botMember = {
        permissions: { has: permission => permission === PermissionFlagsBits.ManageRoles },
        roles: { highest: { position: 3 } }
    };
    const member = {
        id: "223456789012345678",
        user: { bot: false },
        guild: {
            id: "323456789012345678",
            members: { me: botMember },
            roles: { cache: new Map([[roleId, role]]) }
        },
        roles: {
            cache: { has: id => roles.has(id) },
            add: async (selectedRole, reason) => {
                roles.add(selectedRole.id);
                changes.push({ action: "add", roleId: selectedRole.id, reason });
            },
            remove: async (selectedRole, reason) => {
                roles.delete(selectedRole.id);
                changes.push({ action: "remove", roleId: selectedRole.id, reason });
            }
        }
    };
    const config = {
        enabled: true,
        vcRoles: [
            { roleId, event: "join", action: "remove" },
            { roleId, event: "leave", action: "add" }
        ]
    };

    const joined = await applyVoiceRoleRules(
        { channelId: null, member },
        { channelId: "voice-channel", member },
        config
    );
    const left = await applyVoiceRoleRules(
        { channelId: "voice-channel", member },
        { channelId: null, member },
        config
    );

    assert.deepEqual(joined, [{ roleId, action: "remove" }]);
    assert.deepEqual(left, [{ roleId, action: "add" }]);
    assert.equal(changes.length, 2);
});

test("sticky-role restore excludes blacklisted and duplicate roles", () => {
    assert.deepEqual(
        filterRestorableRoleIds(
            [
                "123456789012345678",
                "223456789012345678",
                "123456789012345678",
                "not-a-role"
            ],
            ["223456789012345678"]
        ),
        ["123456789012345678"]
    );
});
