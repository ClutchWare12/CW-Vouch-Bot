import {makeBot} from './bot.mjs'
import {discord} from './discord.mjs'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
const sql=(s,...p)=>db.prepare(s).all(...p)
const env={GUILD_ID:'11',CLIENT_ID:'22',CHANNEL_ID:'33',SELLAUTH_SHOP_ID:'123',SELLAUTH_API_KEY:'mock'}
const d=discord(env)
const c=d.channel({id:'33',guild_id:'11',type:0})
const sent=[]
c.send=async data=>{sent.push(JSON.parse(JSON.stringify(data)));return {id:'44',edit:async data=>sent.push(JSON.parse(JSON.stringify(data)))}}
c.messages.fetch=async()=>null
d.guild.channels.fetch=async()=>c
const client={channels:d.guild.channels,user:{id:'22',displayAvatarURL:()=>undefined},catalog:()=>{}}
const restart=()=>makeBot(env,client,sql)
const bot=restart()
function event(name,opts=[],permissions='8'){
 const i=d.interaction({id:'1',type:2,member:{user:{username:'staff',id:'123'},roles:[],permissions},data:{name,options:opts,resolved:{users:{'456':{id:'456',username:'other'}}}}},c)
 i.reply=i.update=i.editReply=data=>JSON.parse(JSON.stringify(data))
 i.deferReply=async()=>{}
 return i
}
globalThis.fetch=async()=>Response.json([{id:1,name:'Sample',variants:[]}])
test('Unique command definitions',()=>assert.equal(new Set(bot.commands.map(c=>c.name)).size,13))
test('Vouch survives restart and duplicate is rejected',async()=>{
 const i=event('vouch',[{name:'user',value:'456'},{name:'reason',value:'Helpful'}])
 assert.ok((await bot.interact(i)).embeds)
 const again=restart()
 assert.match((await again.interact(i)).content,/already/)
 assert.equal(again.loadData()['11_456'].length,1)
 assert.equal((await again.interact(event('vouch-export',[],'0'))).ephemeral,true)
})
