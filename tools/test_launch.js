// 오프라인 실행기 테스트: start-game.bat을 진짜로 켜 봄 (브라우저는 안 띄움). 윈도우에서만 돌고, 다른 데선 건너뜀
//  실행: node tools/test_launch.js
const fs = require('fs'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), BASE = 18765, wait = ms => new Promise(r => setTimeout(r, ms));   // 켜 둔 진짜 실행기(8765)와 안 겹치게
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const kids = [];
function launch() {
  const p = spawn('cmd.exe', ['/c', path.join(root, 'start-game.bat'), '-NoBrowser', '-FirstPort', String(BASE)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const k = { out: '', done: false, t0: Date.now(), sec: 0, kill() { if (!k.done) try { execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' }); } catch (e) { /* 이미 꺼짐 */ } } };
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { k.out += new TextDecoder('euc-kr').decode(d); });
  p.on('close', () => { k.done = true; });
  k.until = async (re, max = 40) => { while (!re.test(k.out) && !k.done && Date.now() - k.t0 < max * 1000) await wait(40); await wait(60); k.sec = (Date.now() - k.t0) / 1000; return re.test(k.out); };
  k.text = () => k.out.trim().replace(/\s*\r?\n/g, ' / ').slice(0, 260);
  kids.push(k); return k;
}
const get = (port, u, method = 'GET') => new Promise(done => { const q = http.request({ host: 'localhost', port, path: u, method }, r => { let n = 0; r.on('data', d => { n += d.length; }); r.on('end', () => done({ code: r.statusCode, n, type: r.headers['content-type'] || '', to: r.headers.location || '', mine: r.headers['x-nolja'] })); }); q.on('error', e => done({ code: e.code })); q.end(); });

(async () => {
  console.log('\n[1] 글');
  const bat = fs.readFileSync(path.join(root, 'start-game.bat'), 'latin1'), ps = fs.readFileSync(path.join(__dirname, 'serve.ps1'), 'latin1');
  assert(![...bat + ps].some(c => c.charCodeAt(0) > 126) && !/[^\r]\n/.test(bat), '실행기 두 파일은 영문·숫자뿐이고 (한글이 섞이면 윈도우가 잘못 읽음) .bat의 줄 끝은 윈도우식');
  if (process.platform !== 'win32') console.log('  · 윈도우가 아니라 켜 보는 시험은 건너뜀');
  else {
    console.log('\n[2] 켜기');
    const size = f => fs.statSync(path.join(root, f)).size, a = launch(), b = (await wait(700), launch());   // 창이 늦게 떠서 두 번 더블클릭한 것
    const okA = await a.until(/running at/), okB = await b.until(/running at/);
    assert(okA && okB, `켜짐 (${a.sec.toFixed(1)}초)${okA && okB ? '' : ' — ' + a.text() + ' || ' + b.text()}`);
    const first = [a, b].find(k => k.out.includes('is running at')) || a, second = first === a ? b : a;
    assert(second.out.includes(`already running at port ${BASE}`) && first.out.includes(`localhost:${BASE}/`), '잇달아 두 번 눌러도 서버는 하나 (주소가 갈리면 설정과 조이콘 허락이 처음으로 돌아가 보임)' + (second.out.includes('already') ? '' : ' — ' + second.text()));
    const home = await get(BASE, '/'), kart = await get(BASE, '/games/kart/'), js = await get(BASE, '/shared/couch.js?v=1'), dir = await get(BASE, '/games/kart'), none = await get(BASE, '/nope.js'), up = await get(BASE, '/..%2f..%2fnolja/README.md'), head = await get(BASE, '/shared/icon.svg', 'HEAD');
    assert(home.code === 200 && home.n === size('index.html') && home.mine === '1' && home.type.startsWith('text/html'), '홈 화면');
    assert(kart.code === 200 && kart.n === size('games/kart/index.html') && js.code === 200 && js.n === size('shared/couch.js') && js.type.startsWith('text/javascript'), '게임 화면 · 스크립트 (끝까지 온전히)');
    assert(dir.code === 302 && dir.to.endsWith('/games/kart/') && none.code === 404 && up.code >= 400 && up.code < 500, `폴더 주소는 /를 붙여 주고 · 없는 파일과 폴더 밖은 안 줌 (${dir.code} · ${none.code} · ${up.code})`);
    assert(head.code === 200 && head.n === 0 && (await get(BASE, '/shared/icon.svg')).n === size('shared/icon.svg'), '머리글만 물어도 멈추지 않음');
    const c = launch(); await c.until(/running at/);
    assert(c.out.includes('already running'), '켜진 채 또 실행하면 그 주소를 다시 엶');
    first.kill(); await wait(500);
    console.log('\n[3] 다른 프로그램이 8765를 쓸 때');
    const other = http.createServer((q, r) => r.end('다른 프로그램')); await new Promise(r => other.listen(BASE, '127.0.0.1', r));
    const d = launch(); await d.until(/running at/);
    assert(d.out.includes(`Port ${BASE} is in use`) && (await get(BASE + 1, '/')).mine === '1', '다음 빈 자리로' + (d.out.includes('running at') ? '' : ' — ' + d.text()));
    d.kill(); other.close(); if (other.closeAllConnections) other.closeAllConnections();
  }
  for (const k of kids) k.kill();
  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
