
const http = require("http");
const fs = require("fs");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder
} = require("discord.js");

// RENDER WEB SERVER
const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(client.isReady() ? 200 : 503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ok: client.isReady(), service: "cw-vouch-bot", discord: client.isReady() ? "connected" : "connecting" }));
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end("<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ClutchWare Vouch</title></head><body style=\"margin:0;background:#08050e;color:#eee;font:600 16px system-ui;display:grid;min-height:100vh;place-items:center\"><main style=\"text-align:center;padding:32px;border:1px solid #8b5cf6;border-radius:20px;background:#100b19;box-shadow:0 0 60px #8b5cf633\"><div style=\"font-size:42px;color:#a78bfa\">CW</div><h1 style=\"color:#c4b5fd\">CLUTCHWARE VOUCH</h1><p>Community reputation system</p><p style=\"color:#a78bfa\">💜 Bot service online</p></main></body></html>");
});

server.listen(process.env.PORT || 3000, () => {
  console.log("CW Web Server is running!");
});

// DISCORD BOT
const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const DATA_FILE = "./vouches.json";

function loadData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const commands = [
  new SlashCommandBuilder()
    .setName("vouch")
    .setDescription("Vouch for a member")
    .addUserOption(option =>
      option.setName("user")
        .setDescription("Member you are vouching for")
        .setRequired(true))
    .addStringOption(option =>
      option.setName("reason")
        .setDescription("Why are you vouching?")
        .setRequired(true)
        .setMaxLength(300)),

  new SlashCommandBuilder()
    .setName("vouches")
    .setDescription("Check someone's vouches")
    .addUserOption(option =>
      option.setName("user")
        .setDescription("Member to check")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("View the top vouched members")
];

client.once("ready", async () => {
  console.log(`💜 ${client.user.tag} is online!`);

  try {
    const rest = new REST({ version: "10" })
      .setToken(process.env.TOKEN);

    await rest.put(
      Routes.applicationGuildCommands(
        client.user.id,
        process.env.GUILD_ID
      ),
      { body: commands.map(command => command.toJSON()) }
    );

    console.log("CW Vouch commands registered!");
  } catch (error) {
    console.error("Command registration error:", error);
  }
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  try {
    const data = loadData();

    if (interaction.commandName === "vouch") {
      const user = interaction.options.getUser("user");
      const reason = interaction.options.getString("reason");

      if (user.bot || user.id === interaction.user.id) {
        return interaction.reply({
          content: "❌ You cannot vouch for yourself or a bot.",
          ephemeral: true
        });
      }

      const key = `${interaction.guildId}_${user.id}`;

      if (!data[key]) data[key] = [];

      if (data[key].some(v => v.author === interaction.user.id)) {
        return interaction.reply({
          content: "❌ You have already vouched for this member.",
          ephemeral: true
        });
      }

      data[key].push({
        author: interaction.user.id,
        reason,
        date: new Date().toISOString()
      });

      saveData(data);

      const embed = new EmbedBuilder()
        .setColor("#8b5cf6")
        .setTitle("💜 NEW CLUTCHWARE VOUCH")
        .setDescription(
          `**Member:** ${user}\n` +
          `**Vouched by:** ${interaction.user}\n` +
          `**Reason:** ${reason}`
        )
        .setFooter({
          text: "CLUTCHWARE • Trusted Community"
        })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === "vouches") {
      const user = interaction.options.getUser("user");
      const key = `${interaction.guildId}_${user.id}`;
      const count = (data[key] || []).length;

      const embed = new EmbedBuilder()
        .setColor("#8b5cf6")
        .setTitle("💜 CLUTCHWARE VOUCHES")
        .setDescription(`${user} has **${count}** vouches.`)
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === "leaderboard") {
      const results = Object.entries(data)
        .filter(([key]) =>
          key.startsWith(`${interaction.guildId}_`)
        )
        .map(([key, vouches]) => ({
          id: key.split("_")[1],
          count: vouches.length
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      const description = results.length
        ? results.map((v, i) =>
            `**${i + 1}.** <@${v.id}> — ${v.count} vouches`
          ).join("\n")
        : "No vouches yet!";

      const embed = new EmbedBuilder()
        .setColor("#8b5cf6")
        .setTitle("🏆 CLUTCHWARE LEADERBOARD")
        .setDescription(description)
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }
  } catch (error) {
    console.error("Interaction error:", error);

    const reply = {
      content: "❌ Something went wrong. Please try again.",
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply);
    } else {
      await interaction.reply(reply);
    }
  }
});

client.on("error", error => console.error("Discord client error:", error));
process.on("unhandledRejection", error => console.error("Unhandled promise rejection:", error));
client.login(process.env.TOKEN).catch(error => {
  console.error("CW Vouch Bot login failed:", error);
  process.exit(1);
});
