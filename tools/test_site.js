// 사이트 점검: 페이지가 부르는 파일이 다 있는지 · ?v= 값이 맞는지 · 미니PC에도 올라가는 자리인지 · 스크립트가 찾는 화면 요소가 있는지
//  실행: node tools/test_site.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const PAGES = ['index.html', 'games/tennis/index.html', 'games/kart/index.html', 'games/bowling/index.html', 'games/check/index.html'];
const SCRIPTS = { 'games/check/index.html': ['check.js'], 'games/tennis/index.html': ['tennis.js', 'tennis-ui.js'], 'games/kart/index.html': ['kart.js', 'kart-ui.js'], 'games/bowling/index.html': ['bowling.js', 'bowling-ui.js'] };
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const deployed = f => f === 'index.html' || f.startsWith('games/') || f.startsWith('shared/');   // tools/minipc-sync.sh가 올리는 자리

for (const page of PAGES) {
  console.log('\n' + page);
  const html = read(page), dir = path.posix.dirname(page);
  const refs = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:|mailto:)/.test(u));
  const files = refs.map(u => { const [f, q] = u.split('?'); return { u, f: path.posix.normalize(path.posix.join(dir, f)), q }; });
  const missing = files.filter(x => !fs.existsSync(path.join(root, x.f)));
  assert(!missing.length, `부르는 파일 ${files.length}개가 다 있음${missing.length ? ' — 없음: ' + missing.map(x => x.u).join(', ') : ''}`);
  const outside = files.filter(x => !deployed(x.f));
  assert(!outside.length, `모두 미니PC에도 올라가는 자리${outside.length ? ' — 밖: ' + outside.map(x => x.f).join(', ') : ''}`);
  const code = files.filter(x => /\.(js|css)$/.test(x.f) && !x.f.includes('/vendor/'));
  const versions = new Set(code.map(x => x.q));
  assert(code.every(x => /^v=\d{8}[a-z]$/.test(x.q || '')) && versions.size === 1, `js·css ${code.length}개의 ?v= 값이 하나 (${[...versions].join(', ')})`);
  const head = html.slice(0, html.indexOf('</head>')), sheets = [...head.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(m => m[1]), at = head.indexOf('shared/screen.js?');
  assert(at > 0 && at < head.indexOf('<link rel="stylesheet"') && /shared\/far\.css$/.test(sheets[sheets.length - 1]) && html.includes('data-far'), '큰 글자: screen.js는 모양보다 먼저 · far.css는 맨 나중 · 켜고 끄는 칸');
  const first = html.search(/<script\b|<link rel="stylesheet"/); assert(first > 0 && /^<script src="[^"]*shared\/load\.js\?/.test(html.slice(first, first + 90)), '못 받은 파일을 지켜보는 load.js가 스크립트·모양 가운데 맨 먼저');
  const uses = [...html.matchAll(/<use href="#([\w-]+)"/g)].map(m => m[1]), symbols = new Set([...html.matchAll(/ id="([\w-]+)"/g)].map(m => m[1]));
  const noSym = [...new Set(uses)].filter(id => !symbols.has(id));
  assert(!noSym.length, `아이콘 ${new Set(uses).size}개가 페이지에 있음${noSym.length ? ' — 없음: ' + noSym.join(', ') : ''}`);
  assert(/<title>[^<]+<\/title>/.test(html) && /<link rel="icon"/.test(html) && /<meta name="description"/.test(html) && /property="og:image"/.test(html), '제목 · 아이콘 · 설명 · 공유 그림');
  const tags = [...html.matchAll(/<script(?: src="([^"?]+)[^"]*")?>([\s\S]*?)<\/script>/g)], end = tags[tags.length - 1], endCode = end[1] ? read(path.posix.join(dir, end[1])) : end[2];
  assert(/window\.Nolja\.ready = true;[^\n]*\s*\}\)\(\);\s*$/.test(endCode), '맨 끝 스크립트의 마지막 줄이 \'다 열림\' 표시 (load.js가 봄)');
  const ons = [...endCode.matchAll(/\b(joycon|pads)\.on\('(\w+)'/g)].map(m => m[1] + ' ' + m[2]); assert(ons.length > 0 && new Set(ons).size === ons.length, '연결 알림을 두 번 등록하지 않음 (on()은 하나만 기억해서 앞의 것이 지워짐)');
  const scripts = [...html.matchAll(/<script src="([^"?]+)/g)].map(m => m[1].replace(/^.*\//, ''));
  if (scripts.includes('couch.js')) assert(scripts.indexOf('joycon.js') >= 0 && scripts.indexOf('joycon.js') < scripts.indexOf('couch.js'), 'couch.js는 joycon.js 뒤');
  for (const js of SCRIPTS[page] || []) {
    const src = read(path.posix.join(dir, js));
    const ids = [...new Set([...src.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))];
    const madeInJs = new Set([...src.matchAll(/id="([\w-]+)"/g)].map(m => m[1]));
    const absent = ids.filter(id => !html.includes(`id="${id}"`) && !madeInJs.has(id));
    assert(!absent.length, `${js}가 찾는 화면 요소 ${ids.length}개가 있음${absent.length ? ' — 없음: ' + absent.join(', ') : ''}`);
  }
}

console.log('\n공유 파일');
const icon = read('shared/icon.svg');
assert(icon.includes('<svg') && icon.includes('viewBox'), '아이콘 shared/icon.svg');
assert(fs.statSync(path.join(root, 'shared/og.jpg')).size < 200 * 1024, '공유 그림 shared/og.jpg (200KB 안)');
// TV는 브라우저를 새로 못 까니 그 해의 크롬 그대로임 (삼성 2022년형 85 · 2023년형 94 · 2024년형 108 · 2025년형 120). 모르는 문법이 하나라도 있으면 그 파일이 통째로 안 돌아감
console.log('\nTV 브라우저가 모르는 문법');
{
  const list = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(f => (f.isDirectory() ? (f.name === 'vendor' ? [] : list(dir + '/' + f.name)) : [dir + '/' + f.name]));
  const all = ['index.html', ...list('games'), ...list('shared')], find = (ext, bad) => all.filter(f => ext.test(f)).flatMap(f => bad.map(re => read(f).match(re)).filter(Boolean).map(m => `${f}: ${m[0].trim()}`));
  const js = find(/\.(js|html)$/, [/\.at\(-?\w+\)/, /structuredClone/, /Object\.(hasOwn|groupBy)/, /\.findLast(Index)?\(/, /\.to(Sorted|Reversed|Spliced)\(/, /\.roundRect\(/, /static \{/, /AbortSignal\.(timeout|any)/, /randomUUID/, /Promise\.withResolvers/]);
  const css = find(/\.(css|html)$/, [/:(has|is|where)\(/, /color-mix\(/, /@(container|layer|property)\b/, /[\s{;](inset|aspect-ratio|translate|rotate|scale):/, /[\s{;]&[\s:.]/]);
  assert(!js.length, `스크립트${js.length ? ' — ' + js.join(', ') : ''}`);
  assert(!css.length, `모양${css.length ? ' — ' + css.join(', ') : ''}`);
  const dvh = all.filter(f => f.endsWith('.css')).flatMap(f => read(f).split(/[{}]/).filter(b => /\ddvh/.test(b)).flatMap(b => { const d = b.split(';').map(x => x.trim()); return d.filter((x, i) => /\ddvh/.test(x) && !(i > 0 && /\dvh/.test(d[i - 1]) && d[i - 1].split(':')[0] === x.split(':')[0])).map(x => f + ': ' + x); }));
  assert(!dvh.length, `dvh 앞에는 옛 브라우저가 읽을 vh가 있음${dvh.length ? ' — ' + dvh.join(', ') : ''}`);
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
