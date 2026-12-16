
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
    .setDescription("View the top vouched members"),
  new SlashCommandBuilder()
    .setName("vouch-history")
    .setDescription("View recent vouches for a member")
    .addUserOption(option => option.setName("user").setDescription("Member to inspect").setRequired(true)),
  new SlashCommandBuilder()
    .setName("vouch-stats")
    .setDescription("View ClutchWare vouch statistics"),
  new SlashCommandBuilder()
    .setName("vouch-remove")
    .setDescription("Remove a vouch from a member (staff only)")
    .addUserOption(option => option.setName("user").setDescription("Member whose vouch should be removed").setRequired(true))
    .addUserOption(option => option.setName("author").setDescription("Person who gave the vouch").setRequired(true))
    .setDefaultMemberPermissions(32),
  new SlashCommandBuilder()
    .setName("user-reputation")
    .setDescription("View a member's ClutchWare reputation summary")
    .addUserOption(option => option.setName("user").setDescription("Member to inspect").setRequired(true)),
  new SlashCommandBuilder().setName("top-vouched").setDescription("View the top vouched ClutchWare members"),
  new SlashCommandBuilder().setName("vouch-check").setDescription("Check a member's vouch count").addUserOption(o => o.setName("user").setDescription("Member to check").setRequired(true)),
  new SlashCommandBuilder().setName("vouch-edit").setDescription("Edit a vouch reason (staff only)").addUserOption(o => o.setName("user").setDescription("Vouched member").setRequired(true)).addUserOption(o => o.setName("author").setDescription("Original voucher").setRequired(true)).addStringOption(o => o.setName("reason").setDescription("Updated reason").setRequired(true).setMaxLength(300)).setDefaultMemberPermissions(32),
  new SlashCommandBuilder().setName("vouch-export").setDescription("Export this server's vouches (staff only)").setDefaultMemberPermissions(32),
  new SlashCommandBuilder().setName("vouch-report").setDescription("Show a reputation report for this server"),
  new SlashCommandBuilder().setName("vouch-settings").setDescription("Show how ClutchWare vouches are configured")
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

    if (interaction.commandName === "vouch-history") {
      const user = interaction.options.getUser("user", true);
      const entries = (data[`${interaction.guildId}_${user.id}`] || []).slice(-10).reverse();
      const description = entries.length
        ? entries.map((v, index) => `**${index + 1}.** <@${v.author}> — ${String(v.reason || "No reason supplied").slice(0, 180)}\n<t:${Math.floor(new Date(v.date).getTime() / 1000)}:R>`).join("\n\n")
        : "No vouches have been recorded for this member.";
      const embed = new EmbedBuilder().setColor("#8b5cf6").setTitle("💜 VOUCH HISTORY • " + user.tag).setDescription(description).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "user-reputation") {
      const user = interaction.options.getUser("user", true);
      const entries = data[`${interaction.guildId}_${user.id}`] || [];
      const latest = entries.length ? entries[entries.length - 1] : null;
      const embed = new EmbedBuilder().setColor("#8b5cf6").setTitle("💜 CLUTCHWARE USER REPUTATION")
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: "Member", value: user.tag, inline: true },
          { name: "Total vouches", value: String(entries.length), inline: true },
          { name: "Reputation", value: entries.length >= 10 ? "Highly vouched" : entries.length >= 5 ? "Well vouched" : entries.length >= 1 ? "Vouched" : "Not yet vouched", inline: true },
          { name: "Latest vouch", value: latest ? String(latest.reason || "No reason supplied").slice(0, 1024) : "No vouches recorded" }
        ).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "vouch-stats") {
      const prefix = `${interaction.guildId}_`;
      const entries = Object.entries(data).filter(([key]) => key.startsWith(prefix));
      const total = entries.reduce((sum, [, list]) => sum + list.length, 0);
      const members = entries.filter(([, list]) => list.length > 0).length;
      const uniqueVouchers = new Set(entries.flatMap(([, list]) => list.map(v => v.author))).size;
      const embed = new EmbedBuilder().setColor("#8b5cf6").setTitle("📊 CLUTCHWARE VOUCH STATISTICS")
        .addFields(
          { name: "Total vouches", value: String(total), inline: true },
          { name: "Members vouched", value: String(members), inline: true },
          { name: "Unique vouchers", value: String(uniqueVouchers), inline: true }
        ).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "vouch-remove") {
      if (!interaction.memberPermissions?.has("ManageGuild")) return interaction.reply({ content: "Manage Server permission is required.", ephemeral: true });
      const user = interaction.options.getUser("user", true);
      const author = interaction.options.getUser("author", true);
      const key = `${interaction.guildId}_${user.id}`;
      const list = data[key] || [];
      const index = list.findIndex(v => v.author === author.id);
      if (index < 0) return interaction.reply({ content: "No vouch from that member was found for the selected user.", ephemeral: true });
      list.splice(index, 1);
      if (list.length) data[key] = list; else delete data[key];
      saveData(data);
      return interaction.reply({ content: `💜 Removed the vouch from ${author} for ${user}.`, ephemeral: true });
    }

    if (interaction.commandName === "vouch-check") {
      const user = interaction.options.getUser("user", true);
      const count = (data[`${interaction.guildId}_${user.id}`] || []).length;
      return interaction.reply({ content: `💜 ${user} has **${count}** verified community vouch(es).`, ephemeral: true });
    }

    if (interaction.commandName === "vouch-edit") {
      if (!interaction.memberPermissions?.has("ManageGuild")) return interaction.reply({ content: "Manage Server permission is required.", ephemeral: true });
      const user = interaction.options.getUser("user", true), author = interaction.options.getUser("author", true);
      const list = data[`${interaction.guildId}_${user.id}`] || [];
      const entry = list.find(v => v.author === author.id);
      if (!entry) return interaction.reply({ content: "No matching vouch was found.", ephemeral: true });
      entry.reason = interaction.options.getString("reason", true);
      entry.editedAt = new Date().toISOString();
      saveData(data);
      return interaction.reply({ content: `💜 Updated ${author}'s vouch for ${user}.`, ephemeral: true });
    }

    if (interaction.commandName === "vouch-export") {
      if (!interaction.memberPermissions?.has("ManageGuild")) return interaction.reply({ content: "Manage Server permission is required.", ephemeral: true });
      const prefix = `${interaction.guildId}_`;
      const rows = Object.entries(data).filter(([key]) => key.startsWith(prefix)).flatMap(([key, list]) => list.map(v => ({ memberId: key.slice(prefix.length), authorId: v.author, reason: v.reason, date: v.date })));
      const csv = ["member_id,author_id,reason,date", ...rows.map(v => [v.memberId,v.authorId,JSON.stringify(v.reason || ""),v.date].join(","))].join("\n");
      return interaction.reply({ files: [{ attachment: Buffer.from(csv, "utf8"), name: "clutchware-vouches.csv" }], ephemeral: true });
    }

    if (interaction.commandName === "vouch-report") {
      const prefix = `${interaction.guildId}_`;
      const rows = Object.entries(data).filter(([key]) => key.startsWith(prefix));
      const all = rows.flatMap(([, list]) => list);
      const oldest = all.map(v => new Date(v.date).getTime()).filter(Number.isFinite).sort((a,b)=>a-b)[0];
      const embed = new EmbedBuilder().setColor("#8b5cf6").setTitle("📊 CLUTCHWARE REPUTATION REPORT")
        .addFields(
          { name: "Total vouches", value: String(all.length), inline: true },
          { name: "Members vouched", value: String(rows.filter(([,list])=>list.length).length), inline: true },
          { name: "Unique vouchers", value: String(new Set(all.map(v=>v.author)).size), inline: true },
          { name: "First recorded vouch", value: oldest ? `<t:${Math.floor(oldest/1000)}:D>` : "No data", inline: true }
        ).setFooter({ text: "ClutchWare • Reputation data stored by the bot" }).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "vouch-settings") {
      return interaction.reply({ ephemeral: true, embeds: [new EmbedBuilder().setColor("#8b5cf6").setTitle("⚙️ CLUTCHWARE VOUCH SETTINGS")
        .setDescription("• One vouch per author for each member\n• Self-vouches and bot vouches are blocked\n• Staff can edit or remove vouches\n• Data is stored in the bot's local vouches.json file\n\n**Hosting note:** use a persistent disk/volume on Render so records survive redeploys.") ] });
    }

    if (["leaderboard", "top-vouched"].includes(interaction.commandName)) {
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


/* CW website bridge */
if(process.env.CW_BRIDGE_SECRET&&process.env.CW_BRIDGE_URL){
 let busy=false;
 async function cwAction(job){const {action,args}=job;if(action==="list"){const data=loadData();return data[process.env.GUILD_ID]||{}}
 throw Error("Unsupported action");}
 async function cwHeartbeat(){if(busy)return;busy=true;try{
 const base=new URL(process.env.CW_BRIDGE_URL);if(base.protocol!=="https:")return;
 const post=(path,body)=>fetch(new URL(path,base),{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+process.env.CW_BRIDGE_SECRET},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 const response=await post("/api/bots/vouch/heartbeat",{ready:client.isReady(),guild:process.env.GUILD_ID,tag:client.user?.tag||""});
 if(!response.ok){console.warn("[CW Bridge] HTTP "+response.status);return}
 const {job}=await response.json();if(job&&client.isReady()){let result,ok=true;try{result=await cwAction(job)}catch(e){ok=false;result={error:String(e.message).slice(0,300)}}if(JSON.stringify(result||null).length>60000){ok=false;result={error:"Result too large"}}await post("/api/bots/vouch/result",{id:job.id,ok,result});}
 }catch(e){console.warn("[CW Bridge]",e.name)}finally{busy=false}}
 client.once("clientReady",cwHeartbeat);setInterval(cwHeartbeat,15000).unref();
}
