// 모든 테스트를 동시에: node tools/test_all.js  (올리기 전에 이것 하나면 됨)
//  카트 테스트(tools/test_kart.js)는 길어서 구역 여섯 조각으로 떼어 같이 돌림. 시험 내용은 그 파일에 있는 그대로고, 구역 이름이 바뀌어 못 떼면 오류로 멈춤
//  네온 드리프트 시험(tools/test_neon.js)은 a~g 일곱, 별밤 야구 시험(tools/test_baseball.js)은 a~f 여섯, 동물 운동회 시험(tools/test_field.js)은 a~d 넷, 하늘섬 골프 시험(tools/test_golf.js)은 a~e 다섯으로. 따로 돌리면 처음부터 끝까지 차례로
const fs = require('fs'), path = require('path'), os = require('os'), Module = require('module'), { spawn } = require('child_process');
const KART = path.join(__dirname, 'test_kart.js');
const SUITES = ['site', 'load', 'screen', 'launch', 'pads', 'couch', 'tv', 'motion', 'check', 'stickers', 'cup', 'names', 'tennis', 'bowling'];
const PARTS = ['a', 'b', 'c', 'd', 'e', 'f'];

function kartPart(name) {
  const src = fs.readFileSync(KART, 'utf8').replace(/\r\n/g, '\n');
  const cut = (text, a, z) => { const i = text.indexOf(a), j = z ? text.indexOf(z, i + 1) : text.length; if (i < 0 || j < 0) throw new Error(`구역을 못 찾음: ${a} ~ ${z}`); return text.slice(i, j); };
  const swap = (text, a, b) => { if (!text.includes(a)) throw new Error('바꿀 줄을 못 찾음: ' + a); return text.replace(a, b); };
  const at = n => `// ---------- ${n}.`;
  const head = src.slice(0, src.indexOf(at(1))), foot = cut(src, "assert(draw.nan === 0,");
  const s12 = cut(src, at(12), at(13));
  // 여러 구역이 같이 쓰는 도우미 (정의는 원래 구역에 있음)
  const kid = cut(s12, 'function kidRace(', '\n}\n') + '\n}\n' + cut(s12, 'const avgPlace =', '\n') + '\n', zone = cut(src, 'const zoneOf =', '\nfunction checkCourse') + '\n' + cut(src, 'function jumpOver(', '\n}\n') + '\n}\n';
  const s22 = cut(src, at(22), at(23)), all = 'for (const ci of [8, 9, 10, 11, 12, 13, 14, 15]) {', kids = cut(s22, '  const kids = ', '  KT.settings.course = 0;');
  const body = {
    a: src.slice(src.indexOf(at(1)), src.indexOf(at(12))) + kid + cut(src, at(13), at(20)),
    b: s12 + zone + cut(src, at(20), at(21)),
    c: kid + zone + cut(src, at(21), at(22)) + swap(swap(s22, all, 'for (const ci of [12, 13, 14, 15]) {'), kids, ''),
    d: kid + zone + swap(s22, all, 'for (const ci of [8, 9, 10, 11]) {'),
    e: kid + zone + cut(src, at(23), at(27)),
    f: kid + zone + cut(src, at(27), 'assert(draw.nan === 0,'),
  }[name];
  const m = new Module(KART, module); m.filename = KART; m.paths = module.paths;
  m._compile(head + body + foot, KART);
}

if (process.argv[2] === '--kart') { kartPart(process.argv[3]); return; }

const count = (text, re) => (text.match(re) || []).length;
function run(label, args) {
  return new Promise(done => {
    const t0 = Date.now(), p = spawn(process.execPath, args, { cwd: path.join(__dirname, '..') });
    let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
    p.on('close', code => {
      const bad = out.split('\n').filter(l => /^\s*(❌ (?!통과)|✗)/.test(l)), pass = count(out, /^\s*(✅ (?!통과)|✓)/gm);
      const ok = code === 0 && !bad.length;
      console.log(`${ok ? '✅' : '❌'} ${label.padEnd(12)} ${String(pass).padStart(4)}개 통과 · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
      for (const l of bad.slice(0, 12)) console.log('     ' + l.trim().slice(0, 220));
      if (code !== 0 && !bad.length) console.log(out.trim().split('\n').slice(-8).map(l => '     ' + l.slice(0, 200)).join('\n'));
      done({ ok, pass });
    });
  });
}
(async () => {
  const jobs = [...PARTS.map(k => [`카트 ${k}`, [__filename, '--kart', k]]), ...['b', 'c', 'e', 'f', 'a', 'd', 'g'].map(k => [`네온 ${k}`, [path.join(__dirname, 'test_neon.js'), k]]), ...['c', 'f', 'a', 'd', 'e', 'b'].map(k => [`야구 ${k}`, [path.join(__dirname, 'test_baseball.js'), k]]), ...['c', 'd', 'a', 'b'].map(k => [`운동회 ${k}`, [path.join(__dirname, 'test_field.js'), k]]), ...['c', 'a', 'd', 'b', 'e'].map(k => [`골프 ${k}`, [path.join(__dirname, 'test_golf.js'), k]]), ...SUITES.map(s => [s, [path.join(__dirname, `test_${s}.js`)]])];
  const width = Math.max(2, Math.min(jobs.length, (os.cpus().length || 4) - 1)), results = [];   // 컴퓨터를 다 쓰지 않게 하나는 남김
  await Promise.all(Array.from({ length: width }, async () => { while (jobs.length) { const [label, args] = jobs.shift(); results.push(await run(label, args)); } }));
  const bad = results.filter(r => !r.ok).length;
  console.log(`\n${bad ? `❌ 실패한 묶음 ${bad}개` : '✅ 모두 통과'} (시험 ${results.reduce((a, r) => a + r.pass, 0)}개)`);
  process.exitCode = bad ? 1 : 0;
})();
