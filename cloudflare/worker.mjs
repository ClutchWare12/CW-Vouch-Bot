import { DurableObject } from 'cloudflare:workers'
import { discord } from './discord.mjs'
import { makeBot } from './bot.mjs'

export class BotGateway extends DurableObject {
 constructor(ctx,env){
  super(ctx,env)
  this.sql=(s,...p)=>ctx.storage.sql.exec(s,...p).toArray()
  this.sql('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT)')
  this.config={...env,CLIENT_ID:env.CLIENT_ID||'1580622928112910428'}
  this.d=discord(this.config)
  const {guild}=this.d
  this.client={user:{id:env.CLIENT_ID,tag:'ClutchWare'},channels:guild.channels,guilds:{fetch:async()=>guild},isReady:()=>this.ready}
  this.client.bridgeStatus=v=>{if(this.get('bridge')!==String(v))this.put('bridge',v)}
  this.client.catalog=n=>{if(this.get('products')!==String(n))this.put('products',n)}
  this.app=makeBot(this.config,this.client,this.sql)
  if(env.TOKEN)ctx.blockConcurrencyWhile(async()=>{if(!await ctx.storage.getAlarm())await ctx.storage.setAlarm(Date.now()+500)})
 }
 get(k){return this.sql('SELECT v FROM meta WHERE k=?',k)[0]?.v}
 put(k,v){this.sql('INSERT OR REPLACE INTO meta VALUES(?,?)',k,String(v))}
 status(){
  return {service:'cw-vouch-bot',online:!!this.ready,commands:Number(this.get('commands')||0),
    catalog:this.get('products'),
    bridge:this.get('bridge')||'pending',gateway:this.ws?'connected':'waiting',check:this.get('check')||'waiting'}
 }
 error(e){const msg=String(e.message||e);this.put('check',/^Discord \d+ code \w+$/.test(msg)?msg:'check logs');console.warn(e.name,msg.slice(0,75))}
 async start(){
  if(this.env.PAUSED==='true'||!this.env.TOKEN||!this.env.GUILD_ID)return
  if(this.ws||this.connecting)return
  this.connecting=true
  this.put('check','connecting')
  try{
   await this.ctx.storage.setAlarm(Date.now()+15000)
   const me=await this.d.api('/users/@me')
   if(me.id!==this.config.CLIENT_ID||me.id!=='1580622928112910428'||this.env.GUILD_ID!=='1578166124288417792'){this.put('check','identity mismatch');return}
   this.client.user={...me,tag:me.username,displayAvatarURL:()=>me.avatar?'https://cdn.discordapp.com/avatars/'+me.id+'/'+me.avatar+'.png':undefined}
   await this.d.refresh()
   
   const ws=this.ws=new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json')
   this.seen=Date.now()
   ws.addEventListener('message',event=>{
    if(this.ws!==ws)return
    this.dispatch(JSON.parse(event.data)).catch(e=>this.error(e))
   })
   ws.addEventListener('close',e=>{if(this.ws===ws){this.put('check','gateway '+e.code);this.disconnect()}})
   ws.addEventListener('error',()=>{if(this.ws===ws)this.disconnect()})
  }catch(e){this.error(e);this.disconnect()}finally{this.connecting=false}
 }
 disconnect(){
  const ws=this.ws
  this.ws=null;this.ready=false
  clearInterval(this.timer)
  try{ws?.close(1000,'Reconnect')}catch{}
 }
 send(op,d){this.ws.send(JSON.stringify({op,d}))}
 async dispatch({op,d,t,s}){
  const {app,client}=this,env=this.config
  this.seen=Date.now()
  if(s!=null)this.seq=s
  if(op===10){
   this.seq=null
   this.timer=setInterval(()=>{try{this.send(1,this.seq)}catch{this.disconnect()}},d.heartbeat_interval)
   this.send(2,{token:env.TOKEN,intents:1,properties:{os:'linux',browser:'cw-community',device:'cw-community'}})
   return
  }
  if(op===1)return this.send(1,this.seq)
  if(op===7||op===9)return this.disconnect()
  if(op!==0)return
  if(t==='READY'){
   this.ready=true
   this.app.tick().catch(e=>this.error(e))
   this.put('check','ready')
   if(this.get('schema')==='v2')return
   const path='/applications/'+env.CLIENT_ID+'/guilds/'+env.GUILD_ID+'/commands'
   if(this.get('schema')!=='v2'){
    const existing=await this.d.api(path)
    for(const cmd of app.commands){
      if(existing.some(x=>x.type===1&&x.name===cmd.name))continue
      await this.d.api(path,'POST',cmd)
      await new Promise(resolve=>setTimeout(resolve,1100))
    }
    const saved=await this.d.api(path)
    const count=app.commands.filter(c=>saved.some(x=>x.type===1&&x.name===c.name)).length
    this.put('commands',count)
    if(count===app.commands.length)this.put('schema','v2')
   }
   return
  }
  if(t==='GUILD_CREATE'&&d.id===env.GUILD_ID){this.d.roles(d.roles);return}
  if(d.guild_id!==env.GUILD_ID)return
  if(t==='CHANNEL_CREATE'||t==='CHANNEL_UPDATE'){this.d.channel(d);return}
  if(t==='CHANNEL_DELETE'){client.channels.cache.delete(d.id);return}
  if(t.startsWith('GUILD_ROLE_')){this.d.roles(await this.d.api('/guilds/'+env.GUILD_ID+'/roles'));return}
  if(t!=='INTERACTION_CREATE')return
  const channel=client.channels.cache.get(d.channel_id)||await client.channels.fetch(d.channel_id)
  const i=this.d.interaction(d,channel)
  try{await app.interact(i)}catch(e){
   this.error(e)
   const text='The action could not be completed. Please contact staff.'
   if(i.deferred)await i.editReply(text)
   else if(!i.replied)await i.reply({content:text,ephemeral:true})
  }
 }
 async alarm(){ if(this.env.PAUSED==='true'){this.disconnect();return}
  await this.ctx.storage.setAlarm(Date.now()+15000)
  if(this.ws&&Date.now()-this.seen>95000)this.disconnect()
  if(!this.ws)return this.start()
  if(!this.ready)return
  if(!this.ticking){
   this.ticking=true
   try{await this.app.tick()}catch(e){this.error(e)}finally{this.ticking=false}
  }
  await this.app.cwHeartbeat().catch(e=>this.error(e))
 }
}
const gateway=env=>env.BOT.getByName('clutchware')
export default {
 async fetch(req,env){
  if(req.method!=='GET'||new URL(req.url).pathname!=='/health')return new Response(null,{status:404})
  return Response.json(await gateway(env).status(),{headers:{'Cache-Control':'no-store'}})
 },
 async scheduled(_,env){await gateway(env).start()}
}


