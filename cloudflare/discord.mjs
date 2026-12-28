import {Collection} from '@discordjs/collection'
import {PermissionFlagsBits as flags} from 'discord-api-types/v10'
const collection=items=>new Collection(items.map(item=>[item.id,item]))
const user=u=>({...u,tag:u.username,displayAvatarURL:()=>u.avatar?'https://cdn.discordapp.com/avatars/'+u.id+'/'+u.avatar+'.png':'https://cdn.discordapp.com/embed/avatars/0.png',toString:()=>'<@'+u.id+'>'})
export function payload(input){
 const {allowedMentions,ephemeral,files,...body}=typeof input==='string'?{content:input}:input||{}
 return {...body,allowed_mentions:allowedMentions||{parse:[]},...(ephemeral?{flags:64}:{})}
}
export function discord(env){
 const id=env.GUILD_ID
 async function api(path,method='GET',data,auth=true){
  const headers=auth?{Authorization:'Bot '+env.TOKEN}:{}
  let body
  if(data?.files||data?.data?.files){
    body=new FormData()
    body.set('payload_json',JSON.stringify(data.data?{type:data.type,data:payload(data.data)}:payload(data)))
    ;(data.files||data.data.files).forEach((f,i)=>body.set('files['+i+']',new Blob([f.attachment]),f.name))
  }else if(data){
    headers['Content-Type']='application/json'
    body=JSON.stringify(data)
  }
  const res=await fetch('https://discord.com/api/v10'+path,{method,headers,body,signal:AbortSignal.timeout(15000)})
  if(!res.ok){
    const err=await res.json().catch(()=>({}))
    throw Error('Discord '+res.status+' code '+err.code)
  }
  return res.status===204?null:res.json()
 }
 const root='/guilds/'+id
 const guild={id,roles:{everyone:{id},cache:new Collection()},channels:{cache:new Collection()},
 members:{fetch:async uid=>user((await api(root+'/members/'+uid)).user)}}
 function message(m,c){
  return {...m,channel:c,author:user(m.author),createdTimestamp:Date.parse(m.timestamp),
    attachments:collection((m.attachments||[]).map(a=>({...a,name:a.filename,contentType:a.content_type}))),
    mentions:{users:collection(m.mentions||[])},reply:d=>c.send({...d,message_reference:{message_id:m.id}}),
    react:e=>api('/channels/'+c.id+'/messages/'+m.id+'/reactions/'+encodeURIComponent(e)+'/@me','PUT'),delete:()=>api('/channels/'+c.id+'/messages/'+m.id,'DELETE'),edit:d=>api('/channels/'+c.id+'/messages/'+m.id,'PATCH',payload(d))}
 }
 function channel(raw){
  if(raw.guild_id!==id)throw Error('Wrong server')
  const path='/channels/'+raw.id
  const c={...raw,guild,guildId:id,isSendable:()=>[0,5,10,11,12].includes(raw.type),toString:()=>'<#'+raw.id+'>',isTextBased:()=>[0,5,10,11,12].includes(raw.type),
    send:d=>api(path+'/messages','POST',d.files?d:payload(d)).then(m=>message(m,c)),messages:{fetch:async opts=>typeof opts==="string"?message(await api(path+"/messages/"+opts),c):collection((await api(path+'/messages?'+new URLSearchParams(opts))).map(m=>message(m,c)))}}
  guild.channels.cache.set(c.id,c)
  return c
 }
 guild.channels.fetch=async cid=>{
   if(cid)return channel(await api('/channels/'+cid))
   const all=await api(root+'/channels')
   guild.channels.cache.clear()
   all.forEach(channel)
   return guild.channels.cache
 }
 function roles(list){guild.roles.cache=collection(list.map(r=>({...r,toString:()=>'<@&'+r.id+'>'})))}
 async function refresh(){await Promise.all([guild.channels.fetch(),api(root+'/roles').then(roles)])}
 function interaction(d,c){
  const data=d.data,options=data.options||[],value=name=>options.find(o=>o.name===name)?.value
  const webhook='/webhooks/'+env.CLIENT_ID+'/'+d.token
  const callback=async(type,body)=>{
    await api('/interactions/'+d.id+'/'+d.token+'/callback','POST',{type,data:body?.files?body:payload(body)},false)
    if(type===5||type===6)i.deferred=true
    else i.replied=true
  }
  const perm={has:b=>!!(BigInt(d.member.permissions)&(8n|(typeof b==='string'?flags[b]:b)))}
  const i={guild,guildId:id,channelId:c.id,memberPermissions:perm,channel:c,user:user(d.member.user),member:{permissions:perm,
    roles:{cache:guild.roles.cache.filter(r=>d.member.roles.includes(r.id))}},
    commandName:data.name,customId:data.custom_id,values:data.values,message:d.message&&message(d.message,c),
    isChatInputCommand:()=>d.type===2,isButton:()=>data.component_type===2,isStringSelectMenu:()=>data.component_type===3,
    isRepliable:()=>true,options:{getString:value,getInteger:value,getChannel:n=>guild.channels.cache.get(value(n)),getUser:n=>user(data.resolved.users[value(n)])},
    reply:b=>callback(4,b),deferReply:b=>callback(5,b),deferUpdate:()=>callback(6),update:b=>callback(7,b),
    followUp:b=>api(webhook,'POST',payload(b),false),editReply:b=>api(webhook+'/messages/@original','PATCH',payload(b),false)}
  return i
 }
 return {api,guild,refresh,channel,interaction,message,roles}
}

