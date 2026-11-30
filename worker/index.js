const hex = s => Uint8Array.from(s.match(/../g)||[], x=>parseInt(x,16));
const api = "https://discord.com/api/v10";
const reply = content => Response.json({type:4,data:{content,flags:64}});
async function discord(env,path,options={}){
 const res=await fetch(api+path,{...options,headers:{Authorization:"Bot "+env.DISCORD_BOT_TOKEN,"Content-Type":"application/json",...options.headers}});
 if(!res.ok)throw new Error("Discord HTTP "+res.status);
 return res.status===204?null:res.json();
}
async function followup(data,content){
 await fetch(api+"/webhooks/"+data.application_id+"/"+data.token+"/messages/@original",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({content,allowed_mentions:{parse:[]}})});
}
async function choose(data,env){
 const id=data.member.user.id, team=data.data.custom_id==="bejgli:dios"?"dios":"makos";
 const role=team==="dios"?env.DIOS_ROLE_ID:env.MAKOS_ROLE_ID, other=team==="dios"?env.MAKOS_ROLE_ID:env.DIOS_ROLE_ID;
 const member=await discord(env,"/guilds/"+env.GUILD_ID+"/members/"+id);
 if(member.roles.includes(other))return "Már a másik csapat tagja vagy. Csapatot váltani nem lehet.";
 await env.DB.prepare("INSERT INTO players(discord_id,team) VALUES (?,?) ON CONFLICT(discord_id) DO NOTHING").bind(id,team).run();
 const p=await env.DB.prepare("SELECT team FROM players WHERE discord_id=?").bind(id).first();
 if(p.team!==team)return "Már választottál csapatot. Csapatot váltani nem lehet.";
 await discord(env,"/guilds/"+env.GUILD_ID+"/members/"+id+"/roles/"+role,{method:"PUT"});
 return team==="dios"?"🌰 Üdv a Diós csapatban!":"💜 Üdv a Mákos csapatban!";
}
export default {
 async fetch(request,env,ctx){
 const u=new URL(request.url);
 if(u.pathname==="/interactions" && request.method==="POST"){
 const sig=request.headers.get("X-Signature-Ed25519"),ts=request.headers.get("X-Signature-Timestamp"),body=await request.text();
 if(!sig||!ts||!env.DISCORD_PUBLIC_KEY||!/^\d+$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300)return new Response("Unauthorized",{status:401});
 let data;
 try{
 const key=await crypto.subtle.importKey("raw",hex(env.DISCORD_PUBLIC_KEY),"Ed25519",false,["verify"]);
 if(!await crypto.subtle.verify("Ed25519",key,hex(sig),new TextEncoder().encode(ts+body)))return new Response("Unauthorized",{status:401});
 data=JSON.parse(body);
 }catch{return new Response("Unauthorized",{status:401});}
 if(data.application_id!==env.DISCORD_CLIENT_ID)return reply("Ismeretlen alkalmazás.");
 if(data.type===1)return Response.json({type:1});
 if(data.guild_id!==env.GUILD_ID||!data.member)return reply("Ez a játék csak a Karthas szerveren érhető el.");
 if(data.type===2&&data.data.name==="bejgli"){
 if(!data.member.roles.includes(env.ADMIN_ROLE_ID))return reply("Ehhez adminrang szükséges.");
 if(data.channel_id!==env.TEAM_CHANNEL_ID)return reply("A csapatválasztó szobában használd ezt a parancsot.");
 return Response.json({type:4,data:{embeds:[{title:"🎄 Bejgliföld – Válassz csapatot!",description:"Mákos vagy Diós? A választás végleges. Kattints a csapatod gombjára!",color:15123099}],components:[{type:1,components:[{type:2,style:2,label:"🌰 Diós",custom_id:"bejgli:dios"},{type:2,style:1,label:"💜 Mákos",custom_id:"bejgli:makos"}]}],allowed_mentions:{parse:[]}}});
 }
 if(data.type===3&&["bejgli:dios","bejgli:makos"].includes(data.data.custom_id)){
 if(data.channel_id!==env.TEAM_CHANNEL_ID)return reply("Használd a kijelölt csapatválasztó szobát.");
 ctx.waitUntil((async()=>{let msg;try{msg=await choose(data,env)}catch(e){console.error("Team selection failed",e.message);msg="A rang kiosztása nem sikerült. Próbáld újra ugyanazt a csapatot, vagy szólj egy adminnak."}await followup(data,msg)})());
 return Response.json({type:5,data:{flags:64}});
 }
 return reply("Ismeretlen parancs.");
 }
 if(u.pathname==="/"||u.pathname==="/health"){
 let databaseReady=false;
 try{await env.DB.prepare("SELECT COUNT(*) AS n FROM players").first();await env.DB.prepare("SELECT COUNT(*) AS n FROM rounds").first();await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions").first();databaseReady=true}catch{}
 return Response.json({service:"Bejgliföld",status:"setup",databaseBound:!!env.DB,databaseReady,discordPublicKeyConfigured:!!env.DISCORD_PUBLIC_KEY,botTokenConfigured:!!env.DISCORD_BOT_TOKEN,clientSecretConfigured:!!env.DISCORD_CLIENT_SECRET,gameLive:false},{headers:{"Cache-Control":"no-store"}});
 }
 return new Response("Not found",{status:404});
 }
};
