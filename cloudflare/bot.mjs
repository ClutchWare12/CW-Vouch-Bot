import {SlashCommandBuilder,EmbedBuilder,ButtonBuilder,ActionRowBuilder,StringSelectMenuBuilder} from '@discordjs/builders'
import {MessageFlags,ButtonStyle,PermissionFlagsBits} from 'discord-api-types/v10'
import {Buffer} from 'node:buffer'

export function makeBot(env,client,sql){
const {TOKEN,GUILD_ID,CLIENT_ID,CHANNEL_ID,SELLAUTH_API_KEY,SELLAUTH_SHOP_ID}=env
sql('CREATE TABLE IF NOT EXISTS documents (name TEXT,part INTEGER,body TEXT,PRIMARY KEY(name,part))')
const read=name=>sql('SELECT body FROM documents WHERE name=? ORDER BY part',name).map(r=>r.body).join('')
const fs={
 existsSync:name=>sql('SELECT 1 FROM documents WHERE name=? LIMIT 1',name).length>0,
 readFileSync:name=>read(name),
 writeFileSync(name,body){
  const parts=body.match(/[\s\S]{1,32000}/gu)||['']
  sql('DELETE FROM documents WHERE name=?',name)
  parts.forEach((p,i)=>sql('INSERT INTO documents VALUES(?,?,?)',name,i,p))
 },
 renameSync(src,dst){sql('DELETE FROM documents WHERE name=?',dst);sql('UPDATE documents SET name=? WHERE name=?',dst,src)}
}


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


const manifest=commands.map(c=>c.toJSON?c.toJSON():c)
async function interact(interaction){
 const cmd=manifest.find(c=>c.name===interaction.commandName)
 if(cmd?.default_member_permissions&&!interaction.memberPermissions.has(BigInt(cmd.default_member_permissions)))
   return interaction.reply({content:'You do not have permission for this action.',ephemeral:true})
 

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
        .setColor(0x8b5cf6)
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
        .setColor(0x8b5cf6)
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
      const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("💜 VOUCH HISTORY • " + user.tag).setDescription(description).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "user-reputation") {
      const user = interaction.options.getUser("user", true);
      const entries = data[`${interaction.guildId}_${user.id}`] || [];
      const latest = entries.length ? entries[entries.length - 1] : null;
      const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("💜 CLUTCHWARE USER REPUTATION")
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
      const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("📊 CLUTCHWARE VOUCH STATISTICS")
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
      const csv = ["member_id,author_id,reason,date", ...rows.map(v => [v.memberId,v.authorId,'"'+String(v.reason||'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"',v.date].join(","))].join("\n");
      return interaction.reply({ files: [{ attachment: Buffer.from(csv, "utf8"), name: "clutchware-vouches.csv" }], ephemeral: true });
    }

    if (interaction.commandName === "vouch-report") {
      const prefix = `${interaction.guildId}_`;
      const rows = Object.entries(data).filter(([key]) => key.startsWith(prefix));
      const all = rows.flatMap(([, list]) => list);
      const oldest = all.map(v => new Date(v.date).getTime()).filter(Number.isFinite).sort((a,b)=>a-b)[0];
      const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("📊 CLUTCHWARE REPUTATION REPORT")
        .addFields(
          { name: "Total vouches", value: String(all.length), inline: true },
          { name: "Members vouched", value: String(rows.filter(([,list])=>list.length).length), inline: true },
          { name: "Unique vouchers", value: String(new Set(all.map(v=>v.author)).size), inline: true },
          { name: "First recorded vouch", value: oldest ? `<t:${Math.floor(oldest/1000)}:D>` : "No data", inline: true }
        ).setFooter({ text: "ClutchWare • Reputation data stored by the bot" }).setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === "vouch-settings") {
      return interaction.reply({ ephemeral: true, embeds: [new EmbedBuilder().setColor(0x8b5cf6).setTitle("⚙️ CLUTCHWARE VOUCH SETTINGS")
        .setDescription("• One vouch per author for each member\n• Self-vouches and bot vouches are blocked\n• Staff can edit or remove vouches\n• Vouches are stored in Cloudflare SQLite.") ] });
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
        .setColor(0x8b5cf6)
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
}
 let busy=false;
 async function cwAction(job){const {action,args}=job;if(action==="list"){const data=loadData();return Object.fromEntries(Object.entries(data).filter(([k])=>k.startsWith(env.GUILD_ID+"_")).map(([k,v])=>[k.split("_")[1],v]))}
 throw Error("Unsupported action");}
 async function cwHeartbeat(){if(busy||!env.CW_BRIDGE_URL||!env.CW_BRIDGE_SECRET)return;busy=true;try{
 const base=new URL(env.CW_BRIDGE_URL);if(base.protocol!=="https:")return;
 const post=(path,body)=>fetch(new URL(path,base),{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.CW_BRIDGE_SECRET},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 const response=await post("/api/bots/vouch/heartbeat",{ready:client.isReady(),guild:env.GUILD_ID,tag:client.user?.tag||""});
 client.bridgeStatus(response.status);if(!response.ok){console.warn("[CW Bridge] HTTP "+response.status);return}
 const {job}=await response.json();if(job&&client.isReady()){let result,ok=true;try{result=await cwAction(job)}catch(e){ok=false;result={error:String(e.message).slice(0,300)}}if(JSON.stringify(result||null).length>60000){ok=false;result={error:"Result too large"}}await post("/api/bots/vouch/result",{id:job.id,ok,result});}
 }catch(e){client.bridgeStatus("unreachable");console.warn("[CW Bridge]",e.name)}finally{busy=false}}


let lastCheck=0
async function tick(){
 
}
return {commands:manifest,interact,cwHeartbeat,tick,loadData}
}