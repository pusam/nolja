// 사이트 점검: 페이지가 부르는 파일이 다 있는지 · ?v= 값이 맞는지 · 미니PC에도 올라가는 자리인지 · 스크립트가 찾는 화면 요소가 있는지
//  실행: node tools/test_site.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const PAGES = ['index.html', 'games/tennis/index.html', 'games/kart/index.html', 'games/bowling/index.html', 'games/neon/index.html', 'games/baseball/index.html', 'games/field/index.html', 'games/golf/index.html', 'games/stickers/index.html', 'games/cup/index.html', 'games/check/index.html'];
const SCRIPTS = { 'games/check/index.html': ['check.js'], 'games/stickers/index.html': ['book.js'], 'games/cup/index.html': ['board.js'], 'games/tennis/index.html': ['tennis.js', 'tennis-ui.js'], 'games/kart/index.html': ['kart.js', 'kart-ui.js'], 'games/bowling/index.html': ['bowling.js', 'bowling-ui.js'], 'games/neon/index.html': ['neon.js', 'hud.js', 'neon-ui.js'], 'games/baseball/index.html': ['baseball.js', 'hud.js', 'baseball-ui.js'], 'games/field/index.html': ['field.js', 'hud.js', 'field-ui.js'], 'games/golf/index.html': ['golf.js', 'hud.js', 'golf-ui.js'] };
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const deployed = f => f === 'index.html' || f.startsWith('games/') || f.startsWith('shared/');   // tools/minipc-sync.sh가 올리는 자리

for (const page of PAGES) {
  console.log('\n' + page);
  const html = read(page), dir = path.posix.dirname(page);
  const refs = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:|mailto:)/.test(u));
  const files = refs.map(u => { const [f, q] = u.split('#')[0].split('?'); return { u, f: path.posix.normalize(path.posix.join(dir, f)), q }; });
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
  const js = find(/\.(js|html)$/, [/\.at\(-?\w+\)/, /structuredClone/, /Object\.(hasOwn|groupBy)/, /\.findLast(Index)?\(/, /\.to(Sorted|Reversed|Spliced)\(/, /\.roundRect\(/, /static \{/, /AbortSignal\.(timeout|any)/, /randomUUID/, /Promise\.withResolvers/, /\.replaceChildren\(/, /createConicGradient/, /\.checkVisibility\(/, /Intl\.Segmenter/, /(show|toggle|hide)Popover/, /startViewTransition/, /\.with\(\d/, /Array\.fromAsync/]);
  const css = find(/\.(css|html)$/, [/:(has|is|where)\(/, /color-mix\(/, /@(container|layer|property)\b/, /[\s{;](inset|aspect-ratio|translate|rotate|scale):/, /[\s{;]&[\s:.]/, /:modal\b/, /[\s{;](margin|padding|inset)-(inline|block):/, /@media[^{]*[<>]=/, /\d(cqw|cqh|cqi|lh|svh|lvh)\b/, /[\s{;]mask(-image)?:/, /animation-timeline|@starting-style/]);
  assert(!js.length, `스크립트${js.length ? ' — ' + js.join(', ') : ''}`);
  const back = all.filter(f => f.endsWith('.js')).flatMap(f => [...read(f).matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)].filter(m => +m[1] >= +m[2]).map(m => `${f}: ${m[0]}…`));
  assert(!back.length, `셰이더의 smoothstep은 작은 끝부터 (거꾸로 쓰면 기기마다 다르게 나옴)${back.length ? ' — ' + back.join(' · ') : ''}`);
  assert(!css.length, `모양${css.length ? ' — ' + css.join(', ') : ''}`);
  const dvh = all.filter(f => f.endsWith('.css')).flatMap(f => read(f).split(/[{}]/).filter(b => /\ddvh/.test(b)).flatMap(b => { const d = b.split(';').map(x => x.trim()); return d.filter((x, i) => /\ddvh/.test(x) && !(i > 0 && /\dvh/.test(d[i - 1]) && d[i - 1].split(':')[0] === x.split(':')[0])).map(x => f + ': ' + x); }));
  assert(!dvh.length, `dvh 앞에는 옛 브라우저가 읽을 vh가 있음${dvh.length ? ' — ' + dvh.join(', ') : ''}`);
}
{
  const twice = []; for (const f of [...fs.readdirSync(path.join(root, 'shared')).filter(n => n.endsWith('.js')).map(n => 'shared/' + n), ...fs.readdirSync(path.join(root, 'games')).flatMap(g => fs.readdirSync(path.join(root, 'games', g)).filter(n => n.endsWith('.js')).map(n => `games/${g}/${n}`))]) { const seen = new Set(); for (const [, sp, name] of read(f).matchAll(/^( {0,2})(?:async )?function (\w+)/gm)) { const k = sp + name; if (seen.has(k)) twice.push(`${f} ${name}`); seen.add(k); } }
  assert(!twice.length, `한 파일에 같은 이름의 함수가 둘이 아님${twice.length ? ' — ' + twice.join(', ') : ''}`);
}
// 홈의 스크립트를 가짜 화면으로 돌려 봄: 게임을 하다 돌아오면 그 게임 칸부터 시작
console.log('\n홈으로 돌아왔을 때');
{
  const html = read('index.html'), body = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1], cards = [...html.matchAll(/<a class="ch [^"]*" href="([^"]+)" data-name="([^"]+)"/g)];
  let kept = {}, note, book, arena, again, fulls = 0, tag = null, tilesNow = [], at = Date.now(), writing = false;   // 저장소는 진짜 shared/store.js · 스티커북과 놀자컵도 진짜(shared/stickers.js · cup.js)를 씀
  const Day = class extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };   // 스티커북이 아는 '지금' (오늘의 도전은 날마다 다르니 시험하는 날에 기대지 않게)
  const open = (from, base) => {
    const shop = {}; new Function('window', 'localStorage', read('shared/store.js'))(shop, { getItem: k => k in kept ? kept[k] : null, setItem: (k, v) => { kept[k] = String(v); } }); new Function('window', 'Date', read('shared/stickers.js'))(shop, Day); new Function('window', 'location', read('shared/cup.js'))(shop, {}); const shows = []; again = () => shows.forEach(f => f());
    const node = () => ({ innerHTML: '안내 글', dataset: {}, marks: {}, classList: { toggle(k, on) { this.at[k] = !!on; } }, setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] || ''; }, appendChild(o) { tag = o; o.on = this; }, remove() { tag = null; }, addEventListener() {}, querySelector: () => ({}) }), keys = [], fix = o => { o.classList.at = o.marks; return o; }, tiles = cards.map(([, href, name]) => fix({ ...node(), href: new URL(href, base).href, dataset: { name } })), location = {}, none = { on() {}, start() {}, attach(o) { first = o.layers[o.layers.length - 1].first; }, live: () => [], list: [], rect: () => ({ top: 0, bottom: 0 }), get: () => true }; let first;
    const window = { Nolja: { characters: { CHARS: [] }, joycon: none, couch: none, pads: none, store: none, versus: shop.Nolja.versus, who: shop.Nolja.who, names: { layer: { el: null, on: () => false }, on: () => writing, title: () => '우리 집 게임 클럽', open() {} }, stickers: shop.Nolja.stickers, cup: shop.Nolja.cup, screen: { ...none, on: () => true, full() { fulls++; } } }, addEventListener: (type, f) => { if (type === 'keydown') keys.push(f); if (type === 'pageshow') shows.push(f); } };
    new Function('window', 'document', 'location', body)(window, { referrer: from ? new URL(from, base).href : '', getElementById: () => fix(node()), createElement: () => node(), querySelector: s => { if (s === '.today-tag') return tag; const o = fix(node()); if (s === '.intro-note') note = o; if (s === '.book-link:not(.cup-link)') book = o; if (s === '.cup-link') { arena = o; const b = {}; o.querySelector = () => b; } return o; }, querySelectorAll: () => tiles }, location);
    tilesNow = tiles; const marked = tiles.filter(t => 'first' in t.dataset); keys.forEach(f => f({ key: 'ㄹ', code: 'KeyF', target: { closest: () => null } })); if (location.href) return 'F에 넘어감'; keys.forEach(f => f({ key: 'Enter', target: { closest: () => null }, preventDefault() {} }));
    return first === '[data-first]' && marked.length === 1 && location.href === marked[0].href ? marked[0].dataset.name : '어긋남';
  };
  const bases = ['https://example.test/nolja/', 'https://example.test/', 'file:///C:/nolja/'], all = f => bases.every(f);
  assert(cards.length === 7 && all(b => cards.every(([, href, name]) => open(href, b) === name && open(href + '?a=1', b) === name)), '하던 게임 칸이 골라져 있고 확인을 누르면 다시 그 게임');
  fulls = 0; open('', bases[0]); assert(fulls === 1 && /<kbd>F<\/kbd> 전체화면/.test(html), '홈에서도 F를 누르면 전체화면 (한글 자판이어도)');
  writing = true; fulls = 0; const typed = open('', bases[0]); writing = false; assert(fulls === 0 && typed === '어긋남', '이름을 적는 동안에는 F도 확인도 안 먹음');
  const day = new Date(Date.now() - 5 * 3600000).toDateString(), text = () => note.innerHTML.replace(/<br>/g, ' / ').replace(/<[^>]+>/g, ''), see = wins => { kept = wins ? { 'nolja.versus': JSON.stringify({ day, wins }) } : {}; open('', bases[0]); return text(); };
  const none = [see(null), see({ tennis: [0, 0] }), see({ archery: [3, 1] })], one = see({ bowling: [2, 1] }), three = see({ tennis: [2, 1], kart: [0, 3], bowling: [1, 0] }), every = see({ tennis: [2, 1], kart: [0, 3], bowling: [1, 0], neon: [1, 0], baseball: [3, 1], field: [0, 2], golf: [2, 1] });
  assert(none.every(t => t === '안내 글') && one === '오늘 둘의 대결 P1 2 : 1 P2 / 볼링 다음은 어떤 게임으로 붙어 볼까요?' && three === '오늘 둘의 대결 P1 3 : 4 P2 / 테니스 2 : 1 · 카트 0 : 3 · 볼링 1 : 0' && every === '오늘 둘의 대결 P1 9 : 8 P2 / 테니스 2 : 1 · 카트 0 : 3 · 볼링 1 : 0 · 네온 1 : 0 · 야구 3 : 1 · 운동회 0 : 2 · 골프 2 : 1', `오늘 둘이 붙은 판이 있으면 안내 글 자리에 몇 대 몇 (${every})`);
  kept = { 'nolja.versus': JSON.stringify({ day, wins: { kart: [1, 0] } }) }; again(); const back = text(); kept = { 'nolja.versus': JSON.stringify({ day: '어제', wins: { kart: [1, 0] } }) }; again();
  assert(/P1 1 : 0 P2/.test(back) && text() === '안내 글', '뒤로 가기로 되살아난 홈도 새 점수 · 어제 점수는 안 나옴');
  const label = () => `${book.innerHTML.replace(/<svg[\s\S]*<\/svg>/, '').replace(/<[^>]+>/g, '')}${book.marks.new ? ' ●' : ''}`, put = (o, seen) => { kept = o ? { 'nolja.stickers': JSON.stringify(o), 'nolja.stickersSeen': String(seen) } : {}; }, L = [];
  put(null); open('', bases[0]); L.push(label()); put({ 't-ace': [1000, 0], 'k-gold': [3000, -1], '없는것': [9000, 0] }, 2000); again(); L.push(label()); put({ 't-ace': [1000, 0] }, 2000); again(); L.push(label());
  assert(L.join() === '스티커북 0 / 70,스티커북 2 / 70 ●,스티커북 1 / 70' && /<svg class="stk"/.test(book.innerHTML) && book['aria-label'] === '스티커북. 70장 가운데 1장', `스티커북 단추: 모은 수와 새 스티커 표시, 되살아난 홈도 새로 셈 (${L.join(' · ')})`);
  const STK = (shop => { new Function('window', read('shared/stickers.js'))(shop); return shop.Nolja.stickers; })({ Nolja: {} }), daily = v => { kept = v ? { 'nolja.daily': JSON.stringify(v) } : {}; again(); return `${tag.className}|${tag.innerHTML.replace(/<svg[\s\S]*?<\/svg>/, '').replace(/<\/small>/, ' · ').replace(/<(?!\/?i>)[^>]+>/g, '')}|${tag.on.dataset.name}|${tilesNow.filter(t => /오늘의 도전/.test(t['aria-label'])).length}${tilesNow.filter(t => t.marks.goal).map(t => t === tag.on).join()}`; };
  const start = new Date(), off = [], aside = []; for (let i = 0; i < 42; i++) {   // 마흔두 날이면 할 일이 한 바퀴. 괄호 속 말은 작은 둘째 줄로
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12), t = STK.today(d), [, head, note2] = t.text.match(/^(.+?)(?: \((.+)\))?$/), text = head + (note2 ? `<i>${note2}</i>` : ''); at = d.getTime(); if (note2) aside.push(t.text);
    const T3 = [daily(null), daily({ d: t.day, g: t.id, n: t.need, ok: [t.day] })]; if (T3[0] !== `today-tag|오늘의 도전 · ${text}|${t.game.name}|1true` || T3[1] !== `today-tag done|오늘의 도전 성공! · ${text}|${t.game.name}|1true`) off.push(`${t.day} ${T3.join(' / ')}`);
  }
  at = Date.now(); assert(!off.length && aside.length, `오늘의 도전은 그 게임 카드에 쪽지로, 해내면 도장: 앞으로 마흔두 날 모두 (괄호 있는 날 ${aside.length})${off.length ? ' — ' + off.slice(0, 3).join(' · ') : ''}`);
  const cupNow = c => { kept = c ? { 'nolja.cup': JSON.stringify(c) } : {}; again(); return `${arena.querySelector('b').textContent || '-'}|${/지금/.test(arena['aria-label'])}`; }, K = ['tennis', 'kart', 'bowling', 'neon', 'baseball'];
  const cups = [cupNow(null), cupNow({ list: [], won: {} }), cupNow({ list: ['kart', 'neon'], won: { kart: 1, neon: -1 } }), cupNow({ list: K, won: Object.fromEntries(K.map(k => [k, 0])) }), cupNow({ list: 'x' })];
  assert(cups.join() === '-|false,-|false,1 : 2|true,-|false,-|false', `놀자컵 단추: 하다 만 대회가 있을 때만 지금 점수 (${cups.join(' · ')})`);
  assert(all(b => ['', 'index.html', 'games/check/index.html', 'https://other.test/games/kart/index.html'].every(from => open(from, b) === cards[0][2])), '처음 열거나 점검 화면·다른 곳에서 오면 첫 칸부터');
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
