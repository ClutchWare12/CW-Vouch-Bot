import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
registerHooks({resolve(specifier,context,next){
 if(specifier==='cloudflare:workers')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent('export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env} }')}
 return next(specifier,context)
}})
const {BotGateway}=await import('./worker.mjs')
test('Signed Discord ping, invalid signature, command and replay',async()=>{
 const db=new DatabaseSync(':memory:')
 const jobs=[]
 const ctx={storage:{sql:{exec:(query,...params)=>({toArray:()=>db.prepare(query).all(...params)})}},waitUntil:job=>jobs.push(job)}
 const instance=new BotGateway(ctx,{GUILD_ID:'11'})
 const keys=await crypto.subtle.generateKey('Ed25519',true,['sign','verify'])
 instance.put('publicKey',Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('hex'))
 instance.ready=true
 instance.d.refresh=async()=>{}
 instance.d.channel({id:'123',guild_id:'11',type:0})
 async function post(data,bad=false){
   const body=JSON.stringify(data)
   const stamp=String(Math.floor(Date.now()/1000))
   const sig=Buffer.from(await crypto.subtle.sign('Ed25519',keys.privateKey,Buffer.from(stamp+body))).toString('hex')
   return instance.fetch(new Request('https://example.org/discord',{method:'POST',headers:{'x-signature-timestamp':stamp,'x-signature-ed25519':sig},body:bad?body+' ':body}))
 }
 assert.equal((await post({type:1},true)).status,401)
 assert.deepEqual(await (await post({type:1})).json(),{type:1})
 const cmd={id:'555',application_id:instance.config.CLIENT_ID,type:2,channel_id:'123',guild_id:'11',member:{user:{id:'456',username:'demo'},roles:[],permissions:'8'},data:{name:'vouch-settings'}}
 const response=await (await post(cmd)).json()
 assert.equal(response.type,4)
 assert.ok(response.data.embeds?.[0]?.title)
 assert.equal((await post(cmd)).status,401)
 await Promise.all(jobs)
})
