const { spawn } = require('child_process');
const http = require('http');
const PORT = 3100;
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT } });
const get = p => new Promise((res, rej) => http.get(`http://localhost:${PORT}${p}`, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res({status:r.statusCode, body:d})); }).on('error', rej));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fail = 0;
  try {
    await wait(1500);
    for (const p of ['/api/health','/api/matches','/api/matches/demo/scorecard','/api/matches/demo/leaderboard','/api/matches/demo/chat']) {
      const r = await get(p);
      const ok = r.status === 200;
      console.log(ok ? 'PASS' : 'FAIL', p, r.status);
      if (!ok) fail++;
    }
  } catch (e) { console.log('FAIL', e.message); fail++; }
  server.kill();
  process.exit(fail ? 1 : 0);
})();
