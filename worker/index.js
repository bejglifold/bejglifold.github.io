import {game,tickGame} from "./game.js";
const hex = s => Uint8Array.from(s.match(/../g)||[], x=>parseInt(x,16));
const api = "https://discord.com/api/v10";
const reply = content => Response.json({type:4,data:{content,flags:64}});
async function discord(env,path,options={}){
 const res=await fetch(api+path,{...options,headers:{Authorization:"Bot "+env.DISCORD_BOT_TOKEN,"User-Agent":"DiscordBot (https://bejglifold.github.io, 1.0)","Content-Type":"application/json",...options.headers}});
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

// OAuth state and session use independent random values; only hashes of sessions are stored.
const origin="https://bejglifold.bajnokvagyok730.workers.dev";
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const cookie=(r,n)=>r.headers.get("Cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(n+"="))?.slice(n.length+1);
const stateCookie=(v,age)=>"__Host-bejgli_state="+v+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const sessionCookie=(v,age)=>"__Host-bejgli_session="+v+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const redirect=(where,cookies=[])=>{const h=new Headers({Location:where,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"});for(const c of cookies)h.append("Set-Cookie",c);return new Response(null,{status:303,headers:h})};
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function page(title,message,extra=""){
 return new Response('<!doctype html><html lang="hu"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHTML(title)+'</title><style>body{background:#14231d;color:#f7f1e4;font:18px system-ui;max-width:640px;margin:60px auto;padding:24px}main{background:#23382d;border-radius:20px;padding:24px}a,button{display:inline-block;background:#e8c58a;color:#14231d;padding:12px;border-radius:8px;font:inherit;border:0;text-decoration:none;margin:6px 0}</style><main><h1>🎄 '+escapeHTML(title)+'</h1><p>'+escapeHTML(message)+'</p>'+extra+'<p><a href="https://bejglifold.github.io/">Vissza a haditérképhez</a></p></main></html>',{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function auth(request,env,u){
 if(u.pathname==="/login"&&request.method==="GET"){
  if(!env.DISCORD_CLIENT_SECRET)return page("Beállítás szükséges","A Discord-bejelentkezés még nem érhető el.");
  const state=random(),q=new URLSearchParams({client_id:env.DISCORD_CLIENT_ID,response_type:"code",redirect_uri:origin+"/callback",scope:"identify guilds.members.read",state,prompt:"consent"});
  return redirect("https://discord.com/oauth2/authorize?"+q,[stateCookie(state,600)]);
 }
 if(u.pathname==="/callback"&&request.method==="GET"){
  const state=cookie(request,"__Host-bejgli_state"),code=u.searchParams.get("code");
  if(!state||state!==u.searchParams.get("state")||!code)return page("Sikertelen belépés","A bejelentkezés megszakadt vagy lejárt. Indítsd újra.",'<a href="/login">Újrapróbálkozás</a>');
  const form=new URLSearchParams({client_id:env.DISCORD_CLIENT_ID,client_secret:env.DISCORD_CLIENT_SECRET,grant_type:"authorization_code",code,redirect_uri:origin+"/callback"});
  const tokenRes=await fetch(api+"/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});
  if(!tokenRes.ok)return page("Sikertelen belépés","A Discord nem fogadta el a bejelentkezést.");
  const token=await tokenRes.json(),headers={Authorization:"Bearer "+token.access_token};
  const userRes=await fetch(api+"/users/@me",{headers}),memberRes=await fetch(api+"/users/@me/guilds/"+env.GUILD_ID+"/member",{headers});
  if(!userRes.ok||!memberRes.ok)return page("Tagság szükséges","A játékhoz a Karthas Discord-szerver tagjának kell lenned.");
  const user=await userRes.json(),member=await memberRes.json();
  const team=teamOf(member,env);
  if(!team)return page("Válassz csapatot!","Pontosan egy csapatrang szükséges.",'<a href="https://discord.com/channels/1531111869580841000/1577040863396241499">Discord csapatválasztás</a>');
  await env.DB.prepare("INSERT INTO players(discord_id,team) VALUES (?,?) ON CONFLICT(discord_id) DO NOTHING").bind(user.id,team).run();
  const p=await env.DB.prepare("SELECT team FROM players WHERE discord_id=?").bind(user.id).first();
  if(p.team!==team)return page("Csapateltérés","A rögzített csapatod eltér a Discord-rangodtól. Jelezd az adminnak.");
  const handoff=random(), now=Math.floor(Date.now()/1000);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS web_sessions (token_hash TEXT PRIMARY KEY, discord_id TEXT NOT NULL, username TEXT NOT NULL, expires INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS login_handoffs (code_hash TEXT PRIMARY KEY, discord_id TEXT NOT NULL, username TEXT NOT NULL, expires INTEGER NOT NULL)").run();
  await env.DB.batch([env.DB.prepare("DELETE FROM login_handoffs WHERE expires <= ?").bind(now),env.DB.prepare("INSERT INTO login_handoffs VALUES (?,?,?,?)").bind(await hash(handoff),user.id,user.global_name||user.username,now+120)]);
  return redirect(env.FRONTEND_URL+"/#login="+handoff,[stateCookie("",0)]);

 }
 if(u.pathname==="/account"&&request.method==="GET"){
  const session=cookie(request,"__Host-bejgli_session");
  if(!session)return redirect(origin+"/login");
  const p=await env.DB.prepare("SELECT s.username,s.discord_id,p.team FROM web_sessions s JOIN players p ON p.discord_id=s.discord_id WHERE s.token_hash=? AND s.expires>?").bind(await hash(session),Math.floor(Date.now()/1000)).first();
  if(!p)return redirect(origin+"/login",[sessionCookie("",0)]);
  let member;
  try{member=await discord(env,"/guilds/"+env.GUILD_ID+"/members/"+p.discord_id)}catch{return page("Ellenőrzés sikertelen","A Discord-tagság jelenleg nem ellenőrizhető. Próbáld újra később.");}
  if(teamOf(member,env)!==p.team)return page("Hozzáférés megtagadva","A Discord csapatrangod nem egyezik a regisztrált csapatoddal.");
  return page("Üdv, "+p.username+"!",(p.team==="dios"?"🌰 Diós":"💜 Mákos")+" csapat · Discord-tagság ellenőrizve. A napi kvíz még előkészítés alatt áll.",'<form action="/logout" method="post"><button>Kijelentkezés</button></form>');
 }
 if(u.pathname==="/logout"&&request.method==="POST"){
  if(request.headers.get("Origin")!==origin)return new Response("Forbidden",{status:403});
  const session=cookie(request,"__Host-bejgli_session");
  if(session)await env.DB.prepare("DELETE FROM web_sessions WHERE token_hash=?").bind(await hash(session)).run();
  return redirect(origin+"/",[sessionCookie("",0)]);
 }
 return new Response("Not found",{status:404});
}
function teamOf(member,env){const d=member.roles?.includes(env.DIOS_ROLE_ID),m=member.roles?.includes(env.MAKOS_ROLE_ID);return d===m?null:d?"dios":"makos";}


const corsOrigin="https://bejglifold.github.io";
function apiResponse(data,status=200){
 return Response.json(data,{status,headers:{"Access-Control-Allow-Origin":corsOrigin,"Cache-Control":"no-store","Vary":"Origin"}});
}
async function webAPI(request,env,u){
 if(request.headers.get("Origin")!==corsOrigin)return new Response("Forbidden",{status:403});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":corsOrigin,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Max-Age":"600","Vary":"Origin"}});
 const now=Math.floor(Date.now()/1000);
 if(u.pathname==="/api/game/map"&&request.method==="GET")return game(request,env,u,null,apiResponse);
 if(u.pathname==="/api/exchange"&&request.method==="POST"){
  const {code}=await request.json();
  if(typeof code!=="string"||!/^[a-f0-9]{64}$/.test(code))return apiResponse({error:"Érvénytelen belépési kód."},400);
  const p=await env.DB.prepare("DELETE FROM login_handoffs WHERE code_hash=? AND expires>? RETURNING discord_id,username").bind(await hash(code),now).first();
  if(!p)return apiResponse({error:"A belépési kód lejárt. Jelentkezz be újra."},401);
  const session=random();
  await env.DB.batch([env.DB.prepare("DELETE FROM web_sessions WHERE expires<=?").bind(now),env.DB.prepare("INSERT INTO web_sessions VALUES (?,?,?,?)").bind(await hash(session),p.discord_id,p.username,now+86400)]);
  return apiResponse({token:session});
 }
 const token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)return apiResponse({error:"Nincs bejelentkezve."},401);
 const h=await hash(token);
 if(u.pathname==="/api/logout"&&request.method==="POST"){
  await env.DB.prepare("DELETE FROM web_sessions WHERE token_hash=?").bind(h).run();
  return apiResponse({ok:true});
 }
 if((u.pathname==="/api/me"&&request.method==="GET")||u.pathname.startsWith("/api/game/")){
  const p=await env.DB.prepare("SELECT s.username,s.discord_id,p.team FROM web_sessions s JOIN players p ON p.discord_id=s.discord_id WHERE s.token_hash=? AND s.expires>?").bind(h,now).first();
  if(!p)return apiResponse({error:"A munkamenet lejárt."},401);
  let member;
  try{member=await discord(env,"/guilds/"+env.GUILD_ID+"/members/"+p.discord_id)}catch{return apiResponse({error:"A Discord-tagság nem ellenőrizhető."},503)}
  if(teamOf(member,env)!==p.team)return apiResponse({error:"A csapatrang nem egyezik."},403);
  if(u.pathname.startsWith("/api/game/"))return game(request,env,u,p,apiResponse);
  return apiResponse({username:p.username,team:p.team});
 }
 return apiResponse({error:"Not found"},404);
}

export default {
 async scheduled(controller,env,ctx){ctx.waitUntil(tickGame(env))},
 async fetch(request,env,ctx){
 const u=new URL(request.url);
 if(u.pathname.startsWith('/api/')){try{return await webAPI(request,env,u)}catch(e){console.error('Web API failed',e.name);return apiResponse({error:'Átmeneti szerverhiba.'},500)}}
 if(["/login","/callback","/account","/logout"].includes(u.pathname)){try{return await auth(request,env,u)}catch(e){console.error("OAuth operation failed",e.name);return page("Átmeneti hiba","A bejelentkezés jelenleg nem érhető el. Próbáld újra később.")}}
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
 return Response.json({service:"Bejgliföld",status:"setup",databaseBound:!!env.DB,databaseReady,discordPublicKeyConfigured:!!env.DISCORD_PUBLIC_KEY,botTokenConfigured:!!env.DISCORD_BOT_TOKEN,clientSecretConfigured:!!env.DISCORD_CLIENT_SECRET,testMode:env.TEST_MODE==="true",gameLive:false},{headers:{"Cache-Control":"no-store"}});
 }
 return new Response("Not found",{status:404});
 }
};
