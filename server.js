const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const app=express();app.use(express.json());app.use(express.static('public'));
try{fs.readFileSync('.env','utf8').split(/\r?\n/).forEach(l=>{const i=l.indexOf('=');if(i>0&&!process.env[l.slice(0,i).trim()])process.env[l.slice(0,i).trim()]=l.slice(i+1).trim()})}catch{}
const PORT=process.env.PORT||3000,SECRET=process.env.JWT_SECRET||require('crypto').randomBytes(32).toString('hex');
let db={users:[],balls:[],predictions:[],chat:[]};
try{db={...db,...JSON.parse(fs.readFileSync('data.json'))}}catch{}
const save=()=>fs.writeFileSync('data.json',JSON.stringify(db));
const clients=new Set();
const GROQ=process.env.GROQ_API_KEY;
async function ai(prompt){if(!GROQ)return null;try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+GROQ},body:JSON.stringify({model:process.env.GROQ_MODEL||'llama-3.1-8b-instant',messages:[{role:'user',content:prompt}],temperature:0.2,max_tokens:90}),signal:AbortSignal.timeout(4000)});const j=await r.json();return j.choices?.[0]?.message?.content?.trim()||null}catch{return null}}
const hash=p=>{const salt=crypto.randomBytes(16).toString('hex');return salt+':'+crypto.scryptSync(p,salt,32).toString('hex')};
function passwordMatches(password,stored){
 const [salt,digest]=String(stored||'').split(':');
 if(!digest)return crypto.timingSafeEqual(Buffer.from(crypto.scryptSync(password,'salt123',32).toString('hex')),Buffer.from(String(stored||'')));
 const actual=crypto.scryptSync(password,salt,32),expected=Buffer.from(digest,'hex');
 return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}
if(!db.users.some(u=>u.email==='demo@krikbuzz.live')){db.users.push({id:'demo-fan',email:'demo@krikbuzz.live',name:'Demo Fan',role:'fan',password:hash('demo1234')});save()}
const adminEmail=(process.env.ADMIN_EMAIL||'').trim().toLowerCase(),adminPassword=process.env.ADMIN_PASSWORD||'';
if(adminEmail&&adminPassword&&!db.users.some(u=>u.email===adminEmail)){
 db.users.push({id:crypto.randomUUID(),email:adminEmail,name:'Match Admin',role:'admin',password:hash(adminPassword)});save();
}
const sign=u=>{const b=Buffer.from(JSON.stringify({id:u.id,email:u.email,role:u.role})).toString('base64url');
 return b+'.'+crypto.createHmac('sha256',SECRET).update(b).digest('base64url')};
function auth(req,res,next){try{const t=(req.headers.authorization||'').replace('Bearer ','');
 const[b,s]=t.split('.');if(s!==crypto.createHmac('sha256',SECRET).update(b).digest('base64url'))throw 0;
 req.user=JSON.parse(Buffer.from(b,'base64url'));next()}catch{res.status(401).json({error:'unauthorized'})}}
const admin=(req,res,next)=>req.user.role==='admin'?next():res.status(403).json({error:'admin only'});

const TEAMS={
 IND:{name:'India',players:['Rohit Sharma','Shubman Gill','Virat Kohli','Shreyas Iyer','KL Rahul','Hardik Pandya','Ravindra Jadeja','Axar Patel','Kuldeep Yadav','Jasprit Bumrah','Mohammed Siraj']},
 AUS:{name:'Australia',players:['Travis Head','David Warner','Steve Smith','Glenn Maxwell','Marcus Stoinis','Matthew Wade','Pat Cummins','Mitchell Starc','Adam Zampa','Josh Hazlewood','Nathan Ellis']}};
let seq=db.balls.length?Math.max(...db.balls.map(b=>b.seq)):0;
let matchNo=1,innings=1,legal=0,wickets=0,runs=0,extras=0,target=null,lastSummary='',result='';
let striker=0,nonStriker=1,nextIn=2,partRuns=0,partBalls=0,lastWicket='None',overRuns=0;
let batting={},bowling={},fall=[];
let cards={1:null,2:null};
const batTeam=()=>innings===1?'IND':'AUS',bowlTeam=()=>innings===1?'AUS':'IND';
function resetInnings(){legal=0;wickets=0;runs=0;extras=0;striker=0;nonStriker=1;nextIn=2;
 partRuns=0;partBalls=0;lastWicket='None';overRuns=0;fall=[];batting={};bowling={};
 TEAMS[batTeam()].players.forEach(n=>batting[n]={name:n,runs:0,balls:0,fours:0,sixes:0,out:false,batted:false});
 batting[TEAMS[batTeam()].players[0]].batted=true;batting[TEAMS[batTeam()].players[1]].batted=true;
 TEAMS[bowlTeam()].players.forEach(n=>bowling[n]={name:n,balls:0,runs:0,wickets:0});}
resetInnings();
const oversText=()=>`${Math.floor(legal/6)}.${legal%6}`;
const runRate=()=>legal?+(runs/(legal/6)).toFixed(2):0;
function state(){const s=TEAMS[batTeam()].players[striker],n=TEAMS[batTeam()].players[nonStriker];
 const bowlerName=TEAMS[bowlTeam()].players[[7,9,6,8,3][Math.floor(legal/6)%5]];
 const ballsLeft=120-legal,need=target?target-runs:null;
 return{matchId:'demo',matchNo,innings,battingTeam:batTeam(),bowlingTeam:bowlTeam(),
  score:runs,wickets,legalBalls:legal,overs:oversText(),runRate:runRate(),extras,target,
  need,ballsLeft,requiredRate:target&&ballsLeft>0&&need>0?+(need/(ballsLeft/6)).toFixed(2):null,
  striker:{...batting[s]},nonStriker:{...batting[n]},bowler:{...bowling[bowlerName]},
  partnership:{runs:partRuns,balls:partBalls},lastWicket,result,summary:lastSummary}}
function snapshot(){return{...state(),
 batting:Object.values(batting).filter(b=>b.batted).map(b=>({...b,
  strikeRate:b.balls?+(b.runs/b.balls*100).toFixed(2):0})),
 bowling:Object.values(bowling).filter(b=>b.balls>0||b.runs>0).map(b=>({...b,
  overs:`${Math.floor(b.balls/6)}.${b.balls%6}`,
  economy:b.balls?+(b.runs/(b.balls/6)).toFixed(2):0})),
 fallOfWickets:[...fall]}}
function commentary(b){
 if(b.wicket)return `WICKET! ${b.bowlerName} dismisses ${b.batsman}. ${b.battingTeam} ${b.score}/${b.wickets} (${b.overs}).`;
 if(b.extra==='wide')return `${b.bowlerName} to ${b.batsman}, wide ball. ${b.battingTeam} ${b.score}/${b.wickets}.`;
 if(b.extra==='no-ball')return `${b.bowlerName} to ${b.batsman}, no-ball called. ${b.battingTeam} ${b.score}/${b.wickets}.`;
 if(b.batsmanRuns===6)return `SIX! ${b.batsman} hits ${b.bowlerName} over the boundary. ${b.battingTeam} ${b.score}/${b.wickets}.`;
 if(b.batsmanRuns===4)return `FOUR! ${b.batsman} finds the boundary off ${b.bowlerName}. ${b.battingTeam} ${b.score}/${b.wickets}.`;
 if(b.batsmanRuns===0)return `${b.bowlerName} to ${b.batsman}, no run. ${b.battingTeam} ${b.score}/${b.wickets} (${b.overs}).`;
 return `${b.bowlerName} to ${b.batsman}, ${b.batsmanRuns} run(s). ${b.battingTeam} ${b.score}/${b.wickets} (${b.overs}).`;}
function broadcast(o){const m=JSON.stringify(o);
 for(const c of clients)if(c.readyState===1&&c.matchId==='demo')c.send(m)}
function inningsSummary(){
 const top=Object.values(batting).sort((a,b)=>b.runs-a.runs)[0];
 const best=Object.values(bowling).sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs)[0];
 const fours=db.balls.filter(b=>b.matchNo===matchNo&&b.innings===innings&&b.batsmanRuns===4).length;
 const sixes=db.balls.filter(b=>b.matchNo===matchNo&&b.innings===innings&&b.batsmanRuns===6).length;
 lastSummary=`Innings ${innings} summary: ${batTeam()} finished on ${runs}/${wickets} (${oversText()} overs). `+
 `Highlights: 1) ${top.name} top scored with ${top.runs} off ${top.balls}. `+
 `2) ${best.name} took ${best.wickets} wicket(s) for ${best.runs}. `+
 `3) The innings had ${fours} fours and ${sixes} sixes.`;
 broadcast({type:'summary',summary:lastSummary,matchNo,innings});}
function endInnings(){
 inningsSummary();
 if(innings===1){target=runs+1;innings=2;resetInnings();}
 else{result=runs>=target?`Australia won by ${10-wickets} wickets`:
  runs===target-1?'Match tied':`India won by ${target-1-runs} runs`;
  broadcast({type:'result',result,summary:lastSummary});
  matchNo++;innings=1;target=null;result='';cards={1:null,2:null};resetInnings();}}
function makeBall(){
 const overIndex=Math.floor(legal/6);
 const bowlerName=TEAMS[bowlTeam()].players[[7,9,6,8,3][overIndex%5]];
 const batsmanName=TEAMS[batTeam()].players[striker];
 const r=Math.random();let run=0,wicket=false,extra=null;
 if(r<0.04)extra='wide';else if(r<0.07)extra='no-ball';
 else if(r<0.15)wicket=true;
 else run=[0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(Math.random()*12)];
 const total=extra?1:run;runs+=total;overRuns+=total;partRuns+=total;
 if(extra)extras++;else{legal++;partBalls++;batting[batsmanName].balls++}
 if(wicket){wickets++;bowling[bowlerName].wickets++;batting[batsmanName].out=true;
  lastWicket=`${batsmanName} ${batting[batsmanName].runs}(${batting[batsmanName].balls})`;
  fall.push({wicket:wickets,score:runs,batsman:batsmanName,over:oversText()});}
 if(!extra&&!wicket){batting[batsmanName].runs+=run;
  if(run===4)batting[batsmanName].fours++;if(run===6)batting[batsmanName].sixes++}
 bowling[bowlerName].runs+=total;if(!extra)bowling[bowlerName].balls++;
 const ball={...state(),seq:++seq,matchId:'demo',matchNo,innings,over:overIndex+1,
  ballInOver:legal%6===0&&!extra?6:legal%6,runs:total,batsmanRuns:extra?0:run,
  wicket,extra,batsman:batsmanName,bowlerName,ts:Date.now()};
 ball.commentary=commentary(ball);
 db.balls.push(ball);if(db.balls.length>10000)db.balls=db.balls.slice(-10000);
 cards[innings]=snapshot();
 scorePredictions();save();broadcast({type:'ball',...ball});
 ai('Write one short line of live cricket commentary using ONLY this ball data, do not invent anything: '+JSON.stringify({bowler:ball.bowlerName,batsman:ball.batsman,runs:ball.batsmanRuns,wicket:ball.wicket,extra:ball.extra,team:ball.battingTeam,score:ball.score,wickets:ball.wickets,overs:ball.overs})).then(t=>{if(t){ball.commentary=t;save();broadcast({type:'commentary',seq:ball.seq,commentary:t})}});
 broadcast({type:'leaderboard'});
 if(wicket)broadcast({type:'notification',title:'Wicket!',body:ball.commentary});
 if(wicket&&wickets<10){striker=nextIn++;batting[TEAMS[batTeam()].players[striker]].batted=true;
  partRuns=0;partBalls=0}
 else if(!extra&&run%2===1)[striker,nonStriker]=[nonStriker,striker];
 if(!extra&&legal%6===0&&legal>0){[striker,nonStriker]=[nonStriker,striker];overRuns=0}
 if(legal>=120||wickets>=10||(target&&runs>=target))endInnings();
 return ball;}
setInterval(makeBall,3000);makeBall();

const buckets=['0-5','6-10','11+'],bucketOf=r=>r<=5?'0-5':r<=10?'6-10':'11+';
function scorePredictions(){for(const p of db.predictions){if(p.scored)continue;
 const overBalls=db.balls.filter(b=>b.matchNo===p.matchNo&&b.innings===p.innings&&b.over===p.over);
 const legalInOver=overBalls.filter(b=>!b.extra).length;
 const inningsOver=p.matchNo<matchNo||(p.matchNo===matchNo&&p.innings<innings);
 if(legalInOver<6&&!inningsOver)continue;
 const actual=bucketOf(overBalls.reduce((s,b)=>s+b.runs,0));
 const d=Math.abs(buckets.indexOf(actual)-buckets.indexOf(p.bucket));
 p.points=d===0?10:d===1?3:0;p.actual=actual;p.scored=true;}}

app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.post('/api/auth/signup',(req,res)=>{const body=req.body||{},email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),name=String(body.name||'').trim();
 if(!email||!password||!name)return res.status(400).json({error:'email, password and name required'});
 if(password.length<8)return res.status(400).json({error:'password must be at least 8 characters'});
 if(db.users.find(u=>u.email===email))return res.status(409).json({error:'user exists'});
 const user={id:crypto.randomUUID(),email,name,role:'fan'};
 db.users.push({...user,password:hash(password)});save();
 res.status(201).json({token:sign(user),user});});
app.post('/api/auth/login',(req,res)=>{const{email,password}=req.body||{};
 const normalizedEmail=String(email||'').trim().toLowerCase();
 const u=db.users.find(x=>x.email===normalizedEmail&&passwordMatches(String(password||''),x.password));
 if(!u)return res.status(401).json({error:'invalid credentials'});
 const user={id:u.id,email:u.email,name:u.name,role:u.role};
 res.json({token:sign(user),user});});
app.get('/api/matches',(req,res)=>res.json({matches:[{id:'demo',title:'India vs Australia',
 teams:['IND','AUS'],status:'live',...state()}]}));
app.get('/api/matches/:id/balls',(req,res)=>{
 const since=+req.query.since||0;
 res.json({balls:db.balls.filter(b=>b.seq>since)});});
app.get('/api/matches/:id/scorecard',(req,res)=>res.json({...snapshot(),
 inningsCards:cards,
 recentOvers:[...new Set(db.balls.filter(b=>b.matchNo===matchNo&&b.innings===innings)
  .map(b=>b.over))].slice(-5).map(over=>({over,
  balls:db.balls.filter(b=>b.matchNo===matchNo&&b.innings===innings&&b.over===over)
   .map(b=>b.wicket?'W':b.extra==='wide'?'WD':b.extra==='no-ball'?'NB':String(b.runs)),
  runs:db.balls.filter(b=>b.matchNo===matchNo&&b.innings===innings&&b.over===over)
   .reduce((s,b)=>s+b.runs,0)}))}));
app.post('/api/matches/:id/predictions',auth,(req,res)=>{
 const{bucket}=req.body||{};const inn=+req.body?.innings||innings;
 const over=+req.body?.over||(Math.floor(legal/6)+2);const mNo=+req.body?.matchNo||matchNo;
 if(!buckets.includes(bucket))return res.status(400).json({error:'bucket must be 0-5, 6-10 or 11+'});
 if(mNo<matchNo||(mNo===matchNo&&(inn<innings||(inn===innings&&over<=Math.floor(legal/6)+1))))
  return res.status(423).json({error:'prediction locked, over already started'});
 if(db.predictions.find(p=>p.userId===req.user.id&&p.matchNo===mNo&&p.innings===inn&&p.over===over))
  return res.status(409).json({error:'one prediction per over'});
 const p={id:Date.now().toString(),userId:req.user.id,email:req.user.email,matchId:req.params.id,
  matchNo:mNo,innings:inn,over,bucket,points:0,scored:false};
 db.predictions.push(p);save();broadcast({type:'leaderboard'});
 res.status(201).json({prediction:p});});
app.get('/api/matches/:id/leaderboard',(req,res)=>{scorePredictions();const map={};
 for(const p of db.predictions){map[p.email]=map[p.email]||{email:p.email,points:0,predictions:0};
  map[p.email].points+=p.points||0;map[p.email].predictions++}
 res.json({leaderboard:Object.values(map).sort((a,b)=>b.points-a.points)});});
const chatTimes={},abuse=['idiot','stupid','hate you','kill you','abuse','spam','http://','https://','lanja','bastard'];
app.post('/api/matches/:id/chat',auth,async(req,res)=>{const text=(req.body?.text||'').trim();
 if(!text)return res.status(400).json({error:'text required'});
 if(abuse.some(w=>text.toLowerCase().includes(w)))
  return res.status(422).json({error:'blocked by AI moderation'});
 if(GROQ){const v=await ai('You moderate a cricket fan chat. Reply with only BLOCK if this message contains abuse, hate or harassment, otherwise only ALLOW. Message: '+JSON.stringify(text));if(v&&v.toUpperCase().includes('BLOCK'))return res.status(422).json({error:'blocked by AI moderation'})}
 const now=Date.now();
 chatTimes[req.user.id]=(chatTimes[req.user.id]||[]).filter(t=>now-t<10000);
 if(chatTimes[req.user.id].length>=5)
  return res.status(429).json({error:'rate limit 5 per 10 seconds'});
 chatTimes[req.user.id].push(now);
 const msg={id:Date.now().toString(),matchId:req.params.id,email:req.user.email,text,ts:now};
 db.chat.push(msg);save();broadcast({type:'chat',...msg});
 res.status(201).json({message:msg});});
app.get('/api/matches/:id/chat',(req,res)=>res.json({chat:db.chat.slice(-50)}));
app.post('/api/matches/:id/ask',async(req,res)=>{
 const q=(req.body?.question||'').toLowerCase();let answer;
 const top=Object.values(batting).sort((a,b)=>b.runs-a.runs)[0];
 const best=Object.values(bowling).sort((a,b)=>b.wickets-a.wickets)[0];
 const last=db.balls[db.balls.length-1],s=state();
 if(q.includes('top scorer')||q.includes('highest'))
  answer=top&&top.batted?`${top.name} is the top scorer in this innings with ${top.runs} off ${top.balls} balls.`:'No batting data yet.';
 else if(q.includes('target'))answer=target?`The target is ${target}. ${batTeam()} need ${target-runs} off ${120-legal} balls.`:'No target yet, this is the first innings.';
 else if(q.includes('score'))answer=`${batTeam()} are ${runs}/${wickets} in ${oversText()} overs, innings ${innings}.`;
 else if(q.includes('wicket')&&q.includes('last'))answer=`Last wicket: ${lastWicket}.`;
 else if(q.includes('wicket'))answer=`${wickets} wickets have fallen. Best bowler so far: ${best.name} with ${best.wickets} wicket(s).`;
 else if(q.includes('run rate'))answer=`Current run rate is ${runRate()}${s.requiredRate?`, required run rate is ${s.requiredRate}`:''}.`;
 else if(q.includes('partnership'))answer=`Current partnership is ${partRuns} runs off ${partBalls} balls.`;
 else if(q.includes('striker')||q.includes('batting'))answer=`${s.striker.name} is on strike with ${s.striker.runs} off ${s.striker.balls}. ${s.nonStriker.name} is at the other end.`;
 else if(q.includes('bowler')||q.includes('bowling'))answer=`${s.bowler.name} is bowling, with ${s.bowler.wickets} wicket(s) for ${s.bowler.runs} runs.`;
 else if(q.includes('overs left'))answer=`${Math.floor((120-legal)/6)}.${(120-legal)%6} overs are left in this innings.`;
 else if(q.includes('last ball'))answer=last?last.commentary:'No ball bowled yet.';
 else if(q.includes('summary'))answer=lastSummary||'No innings has ended yet.';
 else{const t=await ai('Answer the question using ONLY this stored match data. Never invent a number. If the data cannot answer it, reply exactly: I can\'t answer that from the stored match data. Data: '+JSON.stringify({state:s,topScorer:top,bestBowler:best,lastBall:last,target,partnership:{runs:partRuns,balls:partBalls}})+' Question: '+q);answer=t||"I can't answer that from the stored match data.";}
 res.json({answer});});
app.post('/api/matches/:id/simulate',auth,admin,(req,res)=>res.json({ball:makeBall()}));

const server=http.createServer(app);
const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',(ws,req)=>{const url=new URL(req.url,'http://x');
 ws.matchId=url.searchParams.get('matchId')||'demo';
 const since=+url.searchParams.get('since')||0;clients.add(ws);
 for(const b of db.balls.filter(b=>b.seq>since))
  ws.send(JSON.stringify({type:'ball',...b}));
 ws.send(JSON.stringify({type:'ready',seq}));
 ws.on('close',()=>clients.delete(ws));});
server.listen(PORT,()=>console.log('Krikbuzz Live on',PORT));
