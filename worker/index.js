const hex = s => Uint8Array.from(s.match(/../g)||[], x=>parseInt(x,16));
export default {
 async fetch(request, env) {
 const u = new URL(request.url);
 if(u.pathname==="/interactions" && request.method==="POST"){
 const sig=request.headers.get("X-Signature-Ed25519"), ts=request.headers.get("X-Signature-Timestamp"), body=await request.text();
 if(!sig||!ts||!env.DISCORD_PUBLIC_KEY||!/^\d+$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300) return new Response("Unauthorized",{status:401});
 try{
 const key=await crypto.subtle.importKey("raw",hex(env.DISCORD_PUBLIC_KEY),"Ed25519",false,["verify"]);
 if(!await crypto.subtle.verify("Ed25519",key,hex(sig),new TextEncoder().encode(ts+body)))return new Response("Unauthorized",{status:401});
 const data=JSON.parse(body);
 if(data.type===1)return Response.json({type:1});
 return Response.json({type:4,data:{content:"A Bejgliföld integráció még tesztelés alatt áll.",flags:64}});
 }catch{return new Response("Unauthorized",{status:401});}
 }
 if(u.pathname==="/"||u.pathname==="/health")return Response.json({service:"Bejgliföld",status:"setup",databaseBound:!!env.DB,discordPublicKeyConfigured:!!env.DISCORD_PUBLIC_KEY,gameLive:false});
 return new Response("Not found",{status:404});
 }
};
