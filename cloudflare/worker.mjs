import { Buffer } from 'node:buffer'
import { payload } from './discord.mjs'
const NAME='cw-vouch-bot',APP_ID='1580622928112910428'
import { DurableObject } from 'cloudflare:workers'
import { discord } from './discord.mjs'
import { makeBot } from './bot.mjs'

export class BotGateway extends DurableObject {
 constructor(ctx,env){
  super(ctx,env)
  this.sql=(s,...p)=>ctx.storage.sql.exec(s,...p).toArray()
  this.sql('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT)')
  this.config={...env,CLIENT_ID:env.CLIENT_ID||'1580622928112910428'}
  this.sql('CREATE TABLE IF NOT EXISTS seen(id TEXT PRIMARY KEY,expires INTEGER)')
  this.d=discord(this.config)
  const {guild}=this.d
  this.client={user:{id:env.CLIENT_ID,tag:NAME},channels:guild.channels,guilds:{fetch:async()=>guild},isReady:()=>this.ready}
  this.client.bridgeStatus=v=>{if(this.get('bridge')!==String(v))this.put('bridge',v)}
  this.client.catalog=n=>{if(this.get('products')!==String(n))this.put('products',n)}
  this.app=makeBot(this.config,this.client,this.sql)
  if(env.TOKEN)ctx.blockConcurrencyWhile(async()=>{if(!await ctx.storage.getAlarm())await ctx.storage.setAlarm(Date.now()+500)})
 }
 get(k){return this.sql('SELECT v FROM meta WHERE k=?',k)[0]?.v}
 put(k,v){this.sql('INSERT OR REPLACE INTO meta VALUES(?,?)',k,String(v))}
 status(){
  return {service:NAME,mode:'signed-http',commands:Number(this.get('commands')||0),
   configured:!!this.get('publicKey'),verifiedPing:!!this.get('ping'),catalog:this.get('products'),
   bridge:this.get('bridge')||'pending',lastRun:this.get('lastRun'),check:this.get('check')||'starting'}
 }
 async initialize(){
  if(this.ready)return
  if(!this.init)this.init=(async()=>{
   const a=await this.d.api('/applications/@me')
   if(a.id!==APP_ID||a.id!==this.config.CLIENT_ID||this.env.GUILD_ID!=='1578166124288417792'||!a.verify_key)throw Error('Wrong application')
   this.put('publicKey',a.verify_key)
   this.client.user={id:a.id,tag:a.name,displayAvatarURL:()=>a.icon?'https://cdn.discordapp.com/app-icons/'+a.id+'/'+a.icon+'.png':undefined}
   await this.d.refresh()
   const path='/applications/'+a.id+'/guilds/'+this.env.GUILD_ID+'/commands'
   const existing=await this.d.api(path)
   const missing=this.app.commands.filter(c=>!existing.some(x=>x.name===c.name&&x.type===1))
   for(const cmd of missing)await this.d.api(path,'POST',cmd)
   this.put('commands',this.app.commands.length)
   this.ready=true
  })().finally(()=>{this.init=null})
  return this.init
 }
 async start(){
  if(this.env.PAUSED==='true')return
  if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+500)
 }
 async alarm(){
  if(this.env.PAUSED==='true')return
  await this.ctx.storage.setAlarm(Date.now()+15000)
  try{
   await this.initialize()
   await Promise.all([this.app.tick(),this.app.cwHeartbeat()])
   this.put('lastRun',new Date().toISOString())
   if(this.get('check')!=='ready')this.put('check','ready')
  }catch(e){this.put('check','integration error');console.warn(e.name)}
 }
 async fetch(req){
  if(this.env.PAUSED==='true')return new Response(null,{status:503})
  const key=this.get('publicKey')
  if(!key)return new Response(null,{status:503})
  const sig=req.headers.get('x-signature-ed25519'),stamp=req.headers.get('x-signature-timestamp')
  const deny=()=>new Response(null,{status:401})
  if(!/^\d+$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300||!/^[0-9a-f]{128}$/i.test(sig))return deny()
  const raw=await req.text()
  const publicKey=await crypto.subtle.importKey('raw',Buffer.from(key,'hex'),'Ed25519',false,['verify'])
  if(!await crypto.subtle.verify('Ed25519',publicKey,Buffer.from(sig,'hex'),Buffer.from(stamp+raw)))return deny()
  const d=JSON.parse(raw)
  if(d.type===1){this.put('ping',Date.now());return Response.json({type:1})}
  if(![2,3].includes(d.type)||d.guild_id!==this.env.GUILD_ID||d.application_id!==APP_ID||!d.member)return deny()
  this.sql('DELETE FROM seen WHERE expires<?',Date.now())
  if(!this.sql('INSERT OR IGNORE INTO seen VALUES(?,?) RETURNING id',d.id,Date.now()+610000).length)return deny()
  await this.initialize()
  const guild=this.d.guild
  if(NAME==='cw-announcement-bot-v2')await this.d.refresh()
  const channel=guild.channels.cache.get(d.channel_id)||await guild.channels.fetch(d.channel_id)
  const i=this.d.interaction(d,channel)
  const first=Promise.withResolvers()
  const respond=(type,b)=>{
    if(i.deferred||i.replied)throw Error('Interaction already acknowledged')
    i.deferred=type===5||type===6
    i.replied=!i.deferred
    const data=payload(b)
    if(b?.files){
     const form=new FormData()
     form.set('payload_json',JSON.stringify({type,data}))
     b.files.forEach((f,n)=>form.set('files['+n+']',new Blob([f.attachment]),f.name))
     first.resolve(new Response(form))
    }else first.resolve(Response.json(type===6?{type}:{type,data}))
    return Promise.resolve()
  }
  i.reply=b=>respond(4,b)
  i.deferReply=b=>respond(5,b)
  i.update=b=>respond(7,b)
  i.deferUpdate=()=>respond(6)
  const edit=i.editReply
  i.editReply=async b=>{
   for(let n=0;n<3;n++){
    await new Promise(resolve=>setTimeout(resolve,150*(n+1)))
    try{return await edit(b)}catch(e){if(n===2||!e.message.includes('404'))throw e}
   }
  }
  const task=this.app.interact(i).catch(async e=>{
   console.warn(e.name)
   if(i.deferred)await i.editReply('This action could not be completed.')
  }).finally(()=>{
   if(!i.replied&&!i.deferred)i.reply({content:'This command is unavailable.',ephemeral:true})
  })
  this.ctx.waitUntil(task)
  return first.promise
 }
}
const gateway=env=>env.BOT.getByName('clutchware')
export default {
 async fetch(req,env){
  const path=new URL(req.url).pathname
  if(req.method==='GET'&&path==='/health')return Response.json(await gateway(env).status(),{headers:{'Cache-Control':'no-store'}})
  if(req.method==='POST'&&path==='/discord')return gateway(env).fetch(req)
  return new Response(null,{status:404})
 },
 async scheduled(_,env){await gateway(env).start()}
}
