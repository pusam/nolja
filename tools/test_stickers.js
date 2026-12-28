// 스티커북 시험 (shared/stickers.js · games/stickers): 목록 · 그림 · 처음 한 번만 붙기 · 알림 차례 · 예전 기록에서 챙기기 · 책 화면
//  실행: node tools/test_stickers.js     (게임에서 언제 붙는지는 게임마다의 시험에 있음)
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

// 페이지 하나를 엶: kept 저장된 것 · deny 저장이 막힌 브라우저
let now = Date.UTC(2026, 11, 24, 3);
function open(kept = {}, deny) {
  const timers = [], toasts = [], sounds = [], Nolja = {}, box = { window: { Nolja }, console, Math, JSON, Object, Array, Set, Number, String, setTimeout: (f, ms) => timers.push({ f, at: now + ms }), Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    localStorage: { getItem: k => { if (deny) throw new Error('막힘'); return k in kept ? kept[k] : null; }, setItem: (k, v) => { if (deny) throw new Error('막힘'); kept[k] = String(v); } } };
  vm.createContext(box); vm.runInContext(read('shared/store.js'), box);
  Nolja.couch = { toast(text, ms) { const el = { text, ms, at: now, cls: [], html: '', classList: { add: c => el.cls.push(c) }, insertAdjacentHTML: (w, h) => { el.html = w + h; } }; toasts.push(el); return el; } }; Nolja.audio = { sticker: () => sounds.push(now) };
  vm.runInContext(read('shared/stickers.js'), box);
  return { S: Nolja.stickers, N: Nolja, kept, toasts, sounds, saved: () => JSON.parse(kept['nolja.stickers'] || '{}'), run(ms) { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) break; const q = timers.shift(); now = q.at; q.f(); } now = end; } };
}

console.log('\n목록과 그림');
{
  const { S } = open(), L = S.LIST, ids = L.map(s => s.id), keys = ['t', 'k', 'b', 'n', 's'];
  assert(L.length === 40 && S.total === 40 && new Set(ids).size === 40 && ids.every(id => /^[tkbns]-[a-z0-9]+$/.test(id)), '스티커 마흔 장, 번호가 겹치지 않음');
  assert(S.GAMES.length === 5 && S.GAMES.every((g, i) => g.key === keys[i] && g.list.length === 8 && g.list.every(s => s.id[0] === g.key) && fs.existsSync(path.join(root, 'games', g.folder, 'index.html'))), '게임 다섯마다 여덟 장');
  assert(S.GAMES.every(g => { const q = g.list.map(s => s.shape); return q.every((v, i) => v >= 1 && v <= 3 && (!i || v >= q[i - 1])) && [1, 2, 3].every(v => q.includes(v)); }), '쉬운 것(둥근 모양)부터 어려운 것(별 모양)까지 차례로');
  for (const g of S.GAMES) { const names = g.list.map(s => s.name), hows = g.list.map(s => s.how); if (new Set(names).size !== 8 || new Set(hows).size !== 8) assert(false, g.name + ' 이름이나 설명이 겹침'); }
  assert(L.every(s => s.name.length >= 2 && s.name.length <= 10 && s.how.length >= 6 && s.how.length <= 30 && /^#[0-9a-f]{6}$/.test(s.color)), '이름은 열 글자 안, 받는 방법은 서른 글자 안');
  const well = x => { const stack = []; for (const m of x.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)) { if (m[1]) { if (stack.pop() !== m[2]) return false; } else if (!m[4]) stack.push(m[2]); } return !stack.length; };
  const bad = ids.filter(id => [true, false].some(on => { const x = S.svg(id, on); return !well(x) || /NaN|undefined|null|%B%/.test(x) || (x.match(/<svg/g) || []).length !== 1 || !/viewBox/.test(x); }));
  assert(!bad.length, `그림 여든 개(받은 것 · 못 받은 것)가 모두 온전함${bad.length ? ' — ' + bad.join(', ') : ''}`);
  assert(new Set(ids.map(id => S.svg(id, true))).size === 40 && ids.every(id => !S.svg(id, false).includes(L.find(s => s.id === id).art)) && S.svg('없는것') === '', '그림이 모두 다르고, 못 받은 것은 무엇인지 안 보임');
}

console.log('\n붙이기');
{
  const p = open(), { S, toasts, sounds } = p, a = S.give('t-ace', 1), b = S.give('t-ace', 0), c = S.give('없는것', 0);
  assert(a === true && b === false && c === false && JSON.stringify(p.saved()) === JSON.stringify({ 't-ace': [now, 1] }), '처음 한 번만 붙고, 누가 언제 받았는지 저장');
  assert(toasts.length === 1 && toasts[0].text === 'P2 새 스티커! 번개 서브' && toasts[0].cls.includes('sticker') && toasts[0].html === 'afterbegin' + S.svg('t-ace') && sounds.length === 1, `붙는 순간 그림과 소리로 알림 (${toasts[0].text})`);
  S.give('t-smash', 0); S.give('t-champ'); const before = toasts.length; p.run(3890); const mid = toasts.length; p.run(20); const two = toasts.length; p.run(3900); const three = toasts.length; p.run(9000);
  assert(before === 1 && mid === 1 && two === 2 && three === 3 && toasts.length === 3 && toasts[2].text === '새 스티커! 코트의 왕' && toasts.every((t, i) => !i || t.at - toasts[i - 1].at >= toasts[i - 1].ms), '한꺼번에 여럿이면 한 장씩 차례로 (앞 알림이 사라진 다음에)');
  S.give('b-spare', 3, true); assert(toasts.length === 3 && p.saved()['b-spare'][1] === 3, '조용히 붙이면 알림 없이 저장만');
  const again = open(p.kept); assert(again.S.give('t-ace', 0) === false && again.S.give('b-strike', 0) === true && Object.keys(again.S.got()).length === 5, '페이지를 새로 열어도 받은 것을 기억');
  const stale = open(p.kept); again.S.give('k-start', 0); assert(stale.S.give('k-start', 1) === false && stale.saved()['k-start'][1] === 0, '다른 창에서 먼저 받은 것은 그대로 둠');
  const shut = open({}, true); shut.S.give('t-ace', 0); shut.S.give('t-ace', 0); assert(shut.toasts.length === 1 && Object.keys(shut.S.got()).length === 0, '저장이 막힌 브라우저에서도 멈추지 않고, 한 번만 알림');
  const junk = open({ 'nolja.stickers': JSON.stringify({ 't-ace': 'x', 'k-gold': [5, 9], '옛것': [5, 0], 'b-spare': [0, 0], 'n-cup': [7, 2] }) }); assert(JSON.stringify(junk.S.got()) === JSON.stringify({ 'k-gold': [5, -1], 'n-cup': [7, 2] }), '이상한 값은 버리고 읽음');
  const list = open({ 'nolja.stickers': '[1,2]' }); assert(Object.keys(list.S.got()).length === 0 && list.S.give('t-ace') && list.saved()['t-ace'], '저장 모양이 깨져 있어도 다시 시작');
}

console.log('\n새로 받은 것');
{
  const p = open(); p.S.give('t-ace', 0); now += 1000; const one = p.S.fresh(); p.S.seen(); const none = p.S.fresh(); now += 1000; p.S.give('k-item', 1); const two = p.S.fresh();
  assert(one.join() === 't-ace' && !none.length && two.join() === 'k-item', '스티커북을 본 뒤에 받은 것만 새것');
}

console.log('\n예전 기록에서 챙기기');
{
  const keep = o => Object.fromEntries(Object.entries(o).map(([k, v]) => ['nolja.' + k, JSON.stringify(v)])), look = o => { const p = open(keep(o)); return Object.keys(p.S.got()).sort().join() + (p.toasts.length ? ' 알림' : ''); }, cups = (n, p, lv) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { p, lv }]));
  assert(look({}) === '' && look({ 'kart.records': 'x', 'neon.records': [1], 'bowling.best': null, 'tennis.coopBest': 3, 'baseball.records': { beat: true } }) === '', '기록이 없거나 깨졌으면 아무것도 안 붙음');
  assert(look({ 'kart.records': { trophy: { 0: { p: 2, lv: 2 } } } }) === '' && look({ 'kart.records': { trophy: { 0: { p: 1, lv: 0 } } } }) === 'k-gold' && look({ 'kart.records': { trophy: { 3: { p: 1, lv: 2 } } } }) === 'k-crown,k-gold', '카트: 은은 아니고, 금 · 어려움에서 1등');
  assert(look({ 'kart.records': { trophy: { gp2: { p: 1, lv: 2 } } } }) === 'k-cup' && look({ 'kart.records': { trophy: cups(7, 3, 0) } }) === '' && look({ 'kart.records': { trophy: cups(8, 3, 0) } }) === 'k-trip' && look({ 'kart.records': { trophy: cups(16, 2, 1) } }) === 'k-trip,k-world', '카트: 컵 우승 · 여덟 코스 · 열여섯 코스');
  assert(look({ 'neon.records': { trophy: { city: { p: 1, lv: 1 } } } }) === 'n-gold' && look({ 'neon.records': { trophy: { cup: { p: 1, lv: 2 } } } }) === 'n-cup' && look({ 'neon.records': { trophy: { cup: { p: 2, lv: 2 }, cup2: { p: 1, lv: 0 }, a: { p: 3, lv: 0 } } } }) === 'n-cup' && look({ 'neon.records': { trophy: { a: { p: 3, lv: 0 }, b: { p: 2, lv: 0 }, c: { p: 1, lv: 2 } } } }) === 'n-crown,n-gold,n-trip', '네온: 금 · 컵 · 세 코스 · 왕관');
  assert(look({ 'bowling.best': { 10: { score: 99 }, 5: { score: 140 } } }) === '' && look({ 'bowling.best': { 10: { score: 151, ch: 1 } } }) === 'b-150,b-hundred' && look({ 'bowling.best': { 10: { score: 200 } } }) === 'b-150,b-200,b-hundred', '볼링: 열 프레임 기록만');
  assert(look({ 'tennis.coopBest': { '2p': 59 } }) === '' && look({ 'tennis.coopBest': { '2p': 59, 'cpu+': 60 } }) === 't-team' && look({ 'baseball.records': { beat: [true, true, false] } }) === '' && look({ 'baseball.records': { beat: [false, false, true] } }) === 's-ace', '테니스 함께 랠리 예순 번 · 야구 어려움을 이김');
  const p = open(keep({ 'kart.records': { trophy: { 0: { p: 1, lv: 0 } } } })); p.N.store.set('kart.records', { trophy: { 0: { p: 1, lv: 0 }, gp: { p: 1, lv: 1 } } }); const n = p.S.look(true, 1), t = p.toasts.map(x => x.text).join(); assert(n === 1 && t === 'P2 새 스티커! 그랑프리 우승' && p.S.look(true, 0) === 0, `게임이 기록을 적은 뒤에 부르면 이번에 해낸 것만 알림 (${t})`);
}

console.log('\n책 화면');
{
  const book = (kept, opt = {}) => {   // games/stickers/book.js를 가짜 화면으로
    const p = open(kept), els = {}, mk = () => { const e = { innerHTML: '', textContent: '', style: {}, dataset: {}, on: {}, cls: {}, classList: { toggle: (c, v) => { e.cls[c] = !!v; }, add: c => { e.cls[c] = true; }, remove: c => { e.cls[c] = false; } }, addEventListener: (k, f) => { e.on[k] = f; }, offsetWidth: 1 }; return e; }, get = id => els[id] || (els[id] = mk()); let slots, attached = 0;
    p.N.couch.attach = o => { attached = o; }; p.N.joycon = { on() {}, start() {}, list: [] }; p.N.pads = { on() {}, live: () => (opt.pad ? [1] : []), tv: !!opt.tv };
    const doc = { getElementById: get, querySelector: get, querySelectorAll: () => slots || (slots = [...els.bookRows.innerHTML.matchAll(/data-id="([^"]+)"/g)].map(m => { const e = mk(); e.dataset.id = m[1]; return e; })) };
    new Function('window', 'document', read('games/stickers/book.js'))(p.window || { Nolja: p.N }, doc); return { ...p, els, slots, attached, text: id => els[id].innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
  };
  const zero = book({}); assert(zero.slots.length === 40 && zero.els.bookCount.textContent === '0 / 40' && (zero.els.bookRows.innerHTML.match(/class="slot got/g) || []).length === 0 && /해내면 한 장씩/.test(zero.text('bookSay')) && zero.N.ready === true && zero.attached.layers[0].home === '#btnHome', '처음 열면 빈 칸 마흔 개와 안내');
  now = Date.UTC(2026, 11, 24, 3); const some = book({ 'nolja.stickers': JSON.stringify({ 't-ace': [now - 5e8, 1], 'k-item': [now - 1000, -1] }), 'nolja.stickersSeen': String(now - 1e6) });
  assert(some.els.bookCount.textContent === '2 / 40' && some.els.bookBar.style.width === '5%' && (some.els.bookRows.innerHTML.match(/class="slot got( new)?"/g) || []).join() === 'class="slot got",class="slot got new"', '모은 수 · 받은 그림 · 새로 받은 표시');
  assert(/^명중! 아이템으로 앞차 맞히기 12월 24일에 받았어요$/.test(some.text('bookInfo')) && some.slots.find(e => 'first' in e.dataset).dataset.id === 'k-item', `새로 받은 것부터 골라져 있음 (${some.text('bookInfo')})`);
  some.slots.find(e => e.dataset.id === 't-ace').on.focus(); const got = some.text('bookInfo'); some.slots.find(e => e.dataset.id === 's-slam').on.focus(); const not = some.text('bookInfo');
  assert(/P2가 12월 18일에 받았어요$/.test(got) && not === '만루 홈런 주자가 가득 찼을 때 홈런 별밤 야구에서', `고르면 누가 언제 받았는지, 못 받은 것은 어떻게 받는지 (${got} · ${not})`);
  assert(open(some.kept).S.fresh().length === 0, '한 번 보면 새것 표시가 사라짐');
  const all = book({ 'nolja.stickers': JSON.stringify(Object.fromEntries(open().S.LIST.map(s => [s.id, [5, 0]]))), 'nolja.stickersSeen': '9' }); assert(all.els.bookCount.textContent === '40 / 40' && /다 모았어요/.test(all.text('bookSay')) && (all.els.bookRows.innerHTML.match(/다 모았어요!/g) || []).length === 5 && all.els['.book'].cls.full, '다 모으면 축하');
  assert(/방향키나 마우스로/.test(zero.els.bookHint.textContent) && /스틱으로.*두 번/.test(book({}, { pad: true }).els.bookHint.textContent) && /리모컨/.test(book({}, { tv: true }).els.bookHint.textContent), '안내 글은 지금 쓰는 것에 맞게');
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
