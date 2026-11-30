
const tiles=Array.from({length:25},(_,i)=>"ABCDE"[Math.floor(i/5)]+(i%5+1)).filter(t=>t!=="A1"&&t!=="E5");
const sec=()=>Math.floor(Date.now()/1000);
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const coin=()=>crypto.getRandomValues(new Uint8Array(1))[0]&1;
async function setup(env){
 await env.DB.batch([
 env.DB.prepare("CREATE TABLE IF NOT EXISTS test_battles (id INTEGER PRIMARY KEY AUTOINCREMENT,tile TEXT NOT NULL,ends INTEGER NOT NULL,winner TEXT,dios INTEGER,makos INTEGER)"),
 env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS test_open_tile ON test_battles(tile) WHERE winner IS NULL"),
 env.DB.prepare("CREATE TABLE IF NOT EXISTS test_attempts (id TEXT PRIMARY KEY,battle INTEGER NOT NULL,discord_id TEXT NOT NULL,team TEXT NOT NULL,deadline INTEGER NOT NULL,questions TEXT NOT NULL,answers TEXT NOT NULL DEFAULT '{}',score INTEGER,UNIQUE(battle,discord_id))"),
 env.DB.prepare("CREATE INDEX IF NOT EXISTS test_attempt_battle ON test_attempts(battle)"),
 env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS test_active_player ON test_attempts(discord_id) WHERE score IS NULL")
 ]);
}
function score(a){const q=JSON.parse(a.questions),v=JSON.parse(a.answers);return q.reduce((s,x,i)=>s+(v[i]===x.correct?1:0),0)}
async function settle(env){
 const now=sec();
 const expired=await env.DB.prepare("SELECT * FROM test_attempts WHERE score IS NULL AND deadline<=?").bind(now).all();
 for(const a of expired.results)await env.DB.prepare("UPDATE test_attempts SET score=? WHERE id=? AND score IS NULL AND answers=?").bind(score(a),a.id,a.answers).run();
 const battles=await env.DB.prepare("SELECT id FROM test_battles WHERE winner IS NULL AND ends<=? AND NOT EXISTS(SELECT 1 FROM test_attempts WHERE battle=test_battles.id AND score IS NULL)").bind(now).all();
 for(const b of battles.results){
 const sums=await env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN team='dios' THEN score ELSE 0 END),0) d,COALESCE(SUM(CASE WHEN team='makos' THEN score ELSE 0 END),0) m FROM test_attempts WHERE battle=?").bind(b.id).first();
 const winner=sums.d===0&&sums.m===0?"neutral":sums.d===sums.m?(coin()?"dios":"makos"):sums.d>sums.m?"dios":"makos";
 await env.DB.prepare("UPDATE test_battles SET winner=?,dios=?,makos=? WHERE id=? AND winner IS NULL").bind(winner,sums.d,sums.m,b.id).run();
 }
}
async function map(env){
 const r=await env.DB.prepare("SELECT id,tile,ends,winner,dios,makos FROM test_battles ORDER BY id").all();
 const participants=await env.DB.prepare("SELECT a.battle,a.team,COUNT(*) AS n,COALESCE(SUM(a.score),0) AS points FROM test_attempts a JOIN test_battles b ON b.id=a.battle WHERE b.winner IS NULL GROUP BY a.battle,a.team").all();
 const out={A1:{owner:"dios"},E5:{owner:"makos"}};
 for(const t of tiles)out[t]={owner:"neutral"};
 for(const b of r.results){const t=out[b.tile];if(!t)continue;if(b.winner){if(b.winner!=="neutral")t.owner=b.winner; t.last={winner:b.winner,dios:b.dios,makos:b.makos}}else{t.battle=b.id;t.ends=b.ends;t.attacking={dios:0,makos:0};t.points={dios:0,makos:0};for(const p of participants.results){if(p.battle===b.id){t.attacking[p.team]=p.n;t.points[p.team]=p.points}}}}
 return out;
}
const publicAttempt=a=>({id:a.id,battle:a.battle,tile:a.tile,deadline:a.deadline,score:a.score,answers:JSON.parse(a.answers),questions:JSON.parse(a.questions).map(({question,options})=>({question,options}))});
export async function game(request,env,u,player,respond){
 if(env.TEST_MODE!=="true")return respond({error:"A tesztmód ki van kapcsolva."},403);
 await setup(env);await settle(env);
 if(u.pathname==="/api/game/map"&&request.method==="GET")return respond({tiles:await map(env),now:sec(),test:true});
 if(!player)return respond({error:"Jelentkezz be."},401);
 const active=()=>env.DB.prepare("SELECT a.*,b.tile FROM test_attempts a JOIN test_battles b ON b.id=a.battle WHERE a.discord_id=? AND a.score IS NULL").bind(player.discord_id).first();
 if(u.pathname==="/api/game/active"&&request.method==="GET"){const a=await active();return respond({attempt:a?publicAttempt(a):null,now:sec()})}
 if(u.pathname==="/api/game/start"&&request.method==="POST"){
 const {tile}=await request.json();if(!tiles.includes(tile))return respond({error:"Ez a mező nem választható."},400);
 const existing=await active();if(existing)return respond({attempt:publicAttempt(existing),now:sec()});
 const q=await env.DB.prepare("SELECT * FROM questions GROUP BY question ORDER BY RANDOM() LIMIT 5").all();
 if(q.results.length!==5)return respond({error:"Nincs elég kérdés."},503);
 const questions=q.results.map(x=>{const order=shuffle([0,1,2,3]);return {question:x.question,options:order.map(i=>[x.a,x.b,x.c,x.d][i]),correct:order.indexOf(x.correct)}});
 const now=sec(),id=crypto.randomUUID();
 // Shared battle lasts 120 seconds from first click; late joiners have the remaining time.
 await env.DB.batch([
 env.DB.prepare("INSERT OR IGNORE INTO test_battles(tile,ends) VALUES (?,?)").bind(tile,now+120),
 env.DB.prepare("INSERT OR IGNORE INTO test_attempts(id,battle,discord_id,team,deadline,questions) SELECT ?,id,?,?,ends,? FROM test_battles WHERE tile=? AND winner IS NULL AND ends>?").bind(id,player.discord_id,player.team,JSON.stringify(questions),tile,now)
 ]);
 const a=await active();if(!a)return respond({error:"Ebben a csatában már játszottál. Válassz másik mezőt vagy várd meg a lezárást."},409);
 return respond({attempt:publicAttempt(a),now:sec()});
 }
 if(u.pathname==="/api/game/answer"&&request.method==="POST"){
 const {id,index,value}=await request.json();
 if(typeof id!=="string"||!Number.isInteger(index)||index<0||index>4||!Number.isInteger(value)||value<0||value>3)return respond({error:"Érvénytelen válasz."},400);
 const res=await env.DB.prepare("UPDATE test_attempts SET answers=json_set(answers,?,?) WHERE id=? AND discord_id=? AND score IS NULL AND deadline>?").bind('$."'+index+'"',value,id,player.discord_id,sec()).run();
 if(!res.meta.changes)return respond({error:"A kvíz lejárt vagy már lezárult."},409);
 return respond({ok:true});
 }
 if(u.pathname==="/api/game/finish"&&request.method==="POST"){
 const {id}=await request.json();const a=await env.DB.prepare("SELECT * FROM test_attempts WHERE id=? AND discord_id=?").bind(id,player.discord_id).first();
 if(!a)return respond({error:"Nincs ilyen kvíz."},404);
 if(a.score===null){const r=await env.DB.prepare("UPDATE test_attempts SET score=? WHERE id=? AND score IS NULL AND answers=?").bind(score(a),id,a.answers).run();if(!r.meta.changes)return respond({error:"A válaszok változtak, próbáld újra."},409)}
 const final=await env.DB.prepare("SELECT score FROM test_attempts WHERE id=?").bind(id).first();await settle(env);return respond({score:final.score,tiles:await map(env),now:sec()});
 }
 return respond({error:"Ismeretlen művelet."},404);
}
export async function tickGame(env){if(env.TEST_MODE==="true"){await setup(env);await settle(env)}}
