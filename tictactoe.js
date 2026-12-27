"use strict";

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require("discord.js");
const { createCanvas } = require("@napi-rs/canvas");

// Active games store
const games = new Map();

// ====================== BOARD DRAWER ======================
function drawBoard(board, winningLine = null) {
  const size = 400;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");

  // White background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  // Grid lines (hand-drawn look)
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";

  const cell = size / 3;

  // Vertical lines
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(cell * i + (Math.random() * 4 - 2), 20);
    ctx.lineTo(cell * i + (Math.random() * 4 - 2), size - 20);
    ctx.stroke();
  }

  // Horizontal lines
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(20, cell * i + (Math.random() * 4 - 2));
    ctx.lineTo(size - 20, cell * i + (Math.random() * 4 - 2));
    ctx.stroke();
  }

  // Draw X and O
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const cx = col * cell + cell / 2;
    const cy = row * cell + cell / 2;

    if (board[i] === "X") {
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      const offset = 38;
      ctx.beginPath();
      ctx.moveTo(cx - offset, cy - offset);
      ctx.lineTo(cx + offset, cy + offset);
      ctx.moveTo(cx + offset, cy - offset);
      ctx.lineTo(cx - offset, cy + offset);
      ctx.stroke();
    }

    if (board[i] === "O") {
      ctx.strokeStyle = "#e11d48"; // pink/red like screenshot
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Winning line
  if (winningLine) {
    ctx.strokeStyle = "#e11d48";
    ctx.lineWidth = 12;
    ctx.lineCap = "round";

    const getCenter = (index) => {
      const row = Math.floor(index / 3);
      const col = index % 3;
      return {
        x: col * cell + cell / 2,
        y: row * cell + cell / 2,
      };
    };

    const start = getCenter(winningLine[0]);
    const end = getCenter(winningLine[2]);

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }

  return canvas.toBuffer("image/png");
}

// ====================== HELPERS ======================
function checkWinner(board) {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];

  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }

  if (board.every((cell) => cell !== null)) {
    return { winner: "draw", line: null };
  }

  return null;
}

function getBestMove(board, botSymbol = "O") {
  const playerSymbol = botSymbol === "O" ? "X" : "O";

  // Try win
  for (let i = 0; i < 9; i++) {
    if (!board[i]) {
      board[i] = botSymbol;
      if (checkWinner(board)?.winner === botSymbol) {
        board[i] = null;
        return i;
      }
      board[i] = null;
    }
  }

  // Block player
  for (let i = 0; i < 9; i++) {
    if (!board[i]) {
      board[i] = playerSymbol;
      if (checkWinner(board)?.winner === playerSymbol) {
        board[i] = null;
        return i;
      }
      board[i] = null;
    }
  }

  // Center
  if (!board[4]) return 4;

  // Corners
  const corners = [0, 2, 6, 8].filter((i) => !board[i]);
  if (corners.length)
    return corners[Math.floor(Math.random() * corners.length)];

  // Sides
  const sides = [1, 3, 5, 7].filter((i) => !board[i]);
  if (sides.length) return sides[Math.floor(Math.random() * sides.length)];

  return board.findIndex((c) => c === null);
}

function createButtons(board, disabled = false) {
  const rows = [];
  for (let r = 0; r < 3; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c;
      const label = board[i] || "⠀"; // empty space
      const style =
        board[i] === "X"
          ? ButtonStyle.Secondary
          : board[i] === "O"
            ? ButtonStyle.Danger
            : ButtonStyle.Primary;

      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`ttt_${i}`)
          .setLabel(board[i] || "\u200b")
          .setStyle(style)
          .setDisabled(disabled || board[i] !== null),
      );
    }
    rows.push(row);
  }
  return rows;
}

function createGameEmbed(game, boardBuffer) {
  const status =
    game.winner === "draw"
      ? "It's a draw!"
      : game.winner
        ? `🎉 ${game.winner === "X" ? game.player1.username : game.player2.username} won!`
        : `It's **${game.currentTurn === "X" ? game.player1.username : game.player2.username}**'s turn!`;

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("Tic Tac Toe")
    .setDescription(
      `**Players:**\n` +
        `${game.player1.username} - ❌\n` +
        `${game.player2.username} - ⭕\n\n` +
        `**Status:** ${status}\n` +
        `**Expires:** <t:${Math.floor(game.expiresAt / 1000)}:R>`,
    )
    .setImage("attachment://tictactoe.png");

  return embed;
}

// ====================== START GAME ======================
async function startTicTacToe(message, args) {
  const isBot = args[0]?.toLowerCase() === "bot";
  const opponent = message.mentions.users.first();

  if (!isBot && !opponent) {
    return message.reply("❌ Usage:\n`~tictactoe bot`\n`~tictactoe @user`");
  }

  if (opponent && opponent.id === message.author.id) {
    return message.reply("❌ Khud se nahi khel sakte.");
  }

  if (opponent && opponent.bot) {
    return message.reply(
      "❌ Bot ko challenge nahi kar sakte (use `~tictactoe bot`).",
    );
  }

  // Check if already in game
  for (const [id, game] of games) {
    if (
      game.player1.id === message.author.id ||
      game.player2.id === message.author.id
    ) {
      return message.reply("❌ Aap pehle se ek game mein ho.");
    }
  }

  if (isBot) {
    // Direct start vs Bot
    const board = Array(9).fill(null);
    const gameId = message.id;

    const game = {
      id: gameId,
      player1: { id: message.author.id, username: message.author.username },
      player2: { id: "bot", username: "Zenith" },
      board,
      currentTurn: "X", // player always starts
      winner: null,
      winningLine: null,
      expiresAt: Date.now() + 60 * 1000,
      vsBot: true,
      message: null,
    };

    games.set(gameId, game);

    const buffer = drawBoard(board);
    const embed = createGameEmbed(game, buffer);
    const buttons = createButtons(board);

    const msg = await message.reply({
      embeds: [embed],
      files: [new AttachmentBuilder(buffer, { name: "tictactoe.png" })],
      components: buttons,
    });

    game.message = msg;
    game.expiresAt = Date.now() + 60 * 1000;

    // Auto expire
    setTimeout(() => {
      const g = games.get(gameId);
      if (g && !g.winner) {
        games.delete(gameId);
        msg
          .edit({
            content: "⏰ Game expired.",
            components: [],
          })
          .catch(() => {});
      }
    }, 60 * 1000);

    return;
  }

  // Challenge another user
  const challengeEmbed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("Tic Tac Toe Challenge")
    .setDescription(
      `${opponent}, **${message.author.username}** has challenged you to a game of Tic Tac Toe!\nDo you accept? (Timeout: 1m)`,
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ttt_accept_${message.author.id}_${opponent.id}`)
      .setLabel("Accept")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`ttt_deny_${message.author.id}_${opponent.id}`)
      .setLabel("Deny")
      .setStyle(ButtonStyle.Danger),
  );

  const challengeMsg = await message.reply({
    content: `${opponent}`,
    embeds: [challengeEmbed],
    components: [row],
  });

  // Timeout
  setTimeout(async () => {
    try {
      const fetched = await challengeMsg.fetch();
      if (fetched.components.length > 0) {
        await challengeMsg.edit({
          content: "Challenge timed out.",
          components: [],
        });
      }
    } catch {}
  }, 60 * 1000);
}

// ====================== BUTTON HANDLER ======================
async function handleTicTacToeInteraction(interaction) {
  if (!interaction.isButton()) return false;

  const id = interaction.customId;

  // Accept / Deny
  if (id.startsWith("ttt_accept_") || id.startsWith("ttt_deny_")) {
    const parts = id.split("_");
    const action = parts[1];
    const challengerId = parts[2];
    const opponentId = parts[3];

    if (interaction.user.id !== opponentId) {
      return interaction.reply({
        content: "You cannot interact with this challenge!",
        ephemeral: true,
      });
    }

    if (action === "deny") {
      await interaction.update({
        content: "Challenge denied.",
        embeds: [],
        components: [],
      });
      return true;
    }

    // Accept → start game
    const board = Array(9).fill(null);
    const gameId = interaction.message.id;

    const challenger = await interaction.client.users.fetch(challengerId);
    const opponent = interaction.user;

    const game = {
      id: gameId,
      player1: { id: challenger.id, username: challenger.username },
      player2: { id: opponent.id, username: opponent.username },
      board,
      currentTurn: "X",
      winner: null,
      winningLine: null,
      expiresAt: Date.now() + 90 * 1000,
      vsBot: false,
      message: null,
    };

    games.set(gameId, game);

    const buffer = drawBoard(board);
    const embed = createGameEmbed(game, buffer);
    const buttons = createButtons(board);

    await interaction.update({
      content: null,
      embeds: [embed],
      files: [new AttachmentBuilder(buffer, { name: "tictactoe.png" })],
      components: buttons,
    });

    game.message = interaction.message;

    setTimeout(() => {
      const g = games.get(gameId);
      if (g && !g.winner) {
        games.delete(gameId);
      }
    }, 90 * 1000);

    return true;
  }

  // Move buttons
  if (id.startsWith("ttt_")) {
    const index = Number(id.split("_")[1]);
    if (isNaN(index)) return false;

    // Find game
    let game = null;
    let gameId = null;

    for (const [id, g] of games) {
      if (
        g.message?.id === interaction.message.id ||
        g.id === interaction.message.id
      ) {
        game = g;
        gameId = id;
        break;
      }
    }

    if (!game) {
      return interaction.reply({
        content: "This game has ended.",
        ephemeral: true,
      });
    }

    // Check turn
    const isPlayer1 = interaction.user.id === game.player1.id;
    const isPlayer2 = interaction.user.id === game.player2.id;

    if (!isPlayer1 && !isPlayer2) {
      return interaction.reply({
        content: "You are not in this game.",
        ephemeral: true,
      });
    }

    if (game.winner) {
      return interaction.reply({
        content: "Game already finished.",
        ephemeral: true,
      });
    }

    const expectedSymbol = game.currentTurn;
    if (
      (expectedSymbol === "X" && !isPlayer1) ||
      (expectedSymbol === "O" && !isPlayer2)
    ) {
      return interaction.reply({
        content: "It's not your turn!",
        ephemeral: true,
      });
    }

    if (game.board[index] !== null) {
      return interaction.reply({
        content: "That spot is already taken.",
        ephemeral: true,
      });
    }

    // Make move
    game.board[index] = expectedSymbol;
    game.expiresAt = Date.now() + 60 * 1000;

    let result = checkWinner(game.board);

    if (result) {
      game.winner = result.winner;
      game.winningLine = result.line;
    } else {
      game.currentTurn = expectedSymbol === "X" ? "O" : "X";
    }

    // Bot move
    if (!result && game.vsBot && game.currentTurn === "O") {
      const botMove = getBestMove(game.board, "O");
      if (botMove !== -1) {
        game.board[botMove] = "O";
        result = checkWinner(game.board);
        if (result) {
          game.winner = result.winner;
          game.winningLine = result.line;
        } else {
          game.currentTurn = "X";
        }
      }
    }

    const buffer = drawBoard(game.board, game.winningLine);
    const embed = createGameEmbed(game, buffer);
    const buttons = createButtons(game.board, !!game.winner);

    await interaction.update({
      embeds: [embed],
      files: [new AttachmentBuilder(buffer, { name: "tictactoe.png" })],
      components: buttons,
    });

    if (game.winner) {
      games.delete(gameId);
    }

    return true;
  }

  return false;
}

module.exports = {
  startTicTacToe,
  handleTicTacToeInteraction,
};
