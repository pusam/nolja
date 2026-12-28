// 스티커북 시험 (shared/stickers.js · games/stickers): 목록 · 그림 · 처음 한 번만 붙기 · 알림 차례 · 예전 기록에서 챙기기 · 오늘의 도전 · 책 화면
//  실행: node tools/test_stickers.js     (게임에서 언제 붙는지는 게임마다의 시험에 있음)
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

// 페이지 하나를 엶: kept 저장된 것 · deny 저장이 막힌 브라우저
let now = Date.UTC(2026, 11, 24, 3);
function open(kept = {}, deny, loc) {   // loc: 어느 주소에서 열었나
  const timers = [], toasts = [], sounds = [], Nolja = {}, box = { window: { Nolja, location: loc }, console, Math, JSON, Object, Array, Set, Number, String, setTimeout: (f, ms) => timers.push({ f, at: now + ms }), Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    localStorage: { getItem: k => { if (deny) throw new Error('막힘'); return k in kept ? kept[k] : null; }, setItem: (k, v) => { if (deny) throw new Error('막힘'); kept[k] = String(v); } } };
  vm.createContext(box); vm.runInContext(read('shared/store.js'), box);
  Nolja.couch = { toast(text, ms) { const el = { text, ms, at: now, cls: [], html: '', classList: { add: c => el.cls.push(c) }, insertAdjacentHTML: (w, h) => { el.html = w + h; } }; toasts.push(el); return el; } }; Nolja.audio = { sticker: () => sounds.push(now) };
  vm.runInContext(read('shared/stickers.js'), box);
  return { S: Nolja.stickers, N: Nolja, kept, toasts, sounds, saved: () => JSON.parse(kept['nolja.stickers'] || '{}'), run(ms) { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) break; const q = timers.shift(); now = q.at; q.f(); } now = end; } };
}

console.log('\n목록과 그림');
{
  const { S } = open(), L = S.LIST, ids = L.map(s => s.id), keys = ['t', 'k', 'b', 'n', 's', 'f', 'g'];
  assert(L.length === 70 && S.total === 70 && new Set(ids).size === 70 && ids.every(id => /^[tkbnsfg]-[a-z0-9]+$/.test(id)), '스티커 일흔 장, 번호가 겹치지 않음');
  assert(S.GAMES.length === 7 && S.GAMES.every((g, i) => g.key === keys[i] && g.list.length === 10 && g.list.every(s => s.id[0] === g.key) && fs.existsSync(path.join(root, 'games', g.folder, 'index.html'))), '게임 일곱마다 열 장');
  assert(S.GAMES.every(g => { const q = g.list.map(s => s.shape); return q.every((v, i) => v >= 1 && v <= 3 && (!i || v >= q[i - 1])) && [1, 2, 3].every(v => q.includes(v)); }), '쉬운 것(둥근 모양)부터 어려운 것(별 모양)까지 차례로');
  for (const g of S.GAMES) { const names = g.list.map(s => s.name), hows = g.list.map(s => s.how); if (new Set(names).size !== 10 || new Set(hows).size !== 10) assert(false, g.name + ' 이름이나 설명이 겹침'); }
  assert(L.every(s => s.name.length >= 2 && s.name.length <= 10 && s.how.length >= 6 && s.how.length <= 30 && /^#[0-9a-f]{6}$/.test(s.color)), '이름은 열 글자 안, 받는 방법은 서른 글자 안');
  const well = x => { const stack = []; for (const m of x.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)) { if (m[1]) { if (stack.pop() !== m[2]) return false; } else if (!m[4]) stack.push(m[2]); } return !stack.length; };
  const bad = ids.filter(id => [true, false].some(on => { const x = S.svg(id, on); return !well(x) || /NaN|undefined|null|%B%/.test(x) || (x.match(/<svg/g) || []).length !== 1 || !/viewBox/.test(x); }));
  assert(!bad.length, `그림 백마흔 개(받은 것 · 못 받은 것)가 모두 온전함${bad.length ? ' — ' + bad.join(', ') : ''}`);
  assert(new Set(ids.map(id => S.svg(id, true))).size === 70 && ids.every(id => !S.svg(id, false).includes(L.find(s => s.id === id).art)) && S.svg('없는것') === '', '그림이 모두 다르고, 못 받은 것은 무엇인지 안 보임');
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

console.log('\n오늘의 도전');
{
  const keep = now, at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime(), { S } = open(), pair = ['n-duel', 's-duo', 't-team', 't-hundred'], every = Object.entries(S.GOALS);
  assert(every.length === 7 && every.every(([k, list]) => list.length === 6 && list.every(([id, need, text]) => id[0] === k && S.LIST.some(s => s.id === id) && need >= 1 && need <= 10 && text.length >= 4 && text.length <= 24 && !pair.includes(id))), '게임마다 여섯 가지, 모두 혼자서도 할 수 있는 것');
  const month = Array.from({ length: 36 }, (_, i) => S.today(new Date(2026, 11, 29 + i))), months = new Set(month.map(g => g.game.key + g.text)), days = [0, 1, 2, 3, 4, 5, 6].map(d => new Set(Array.from({ length: 7 }, (_, w) => S.today(new Date(2026, 11, 28 + d + w * 7)).game.key)).size); assert(months.size === 36 && days.every(n => n === 7) && month.every((g, i) => !i || g.game.key !== month[i - 1].game.key) && S.today(new Date(2026, 11, 29, 0, 1)).text === S.today(new Date(2026, 11, 29, 23, 59)).text && S.today(new Date(2020, 1, 1)).text.length > 3, `날마다 다른 게임, 서른여섯 날 동안 안 겹침 · 같은 요일이라도 주마다 다른 게임 · 하루 내내 같음 (${month.slice(0, 7).map(g => g.text).join(' · ')})`);
  // 할 일은 날짜로 정해지니, 그 일이 걸린 날을 찾아서 시험함 (게임이 늘면 차례가 바뀜)
  const day = (id, need, from = [2027, 1, 1]) => { for (let i = 0; i < 90; i++) { const d = new Date(from[0], from[1] - 1, from[2] + i, 12), g = S.today(d); if (g.id === id && g.need === need) return d.getTime(); } throw new Error('그런 날이 없음: ' + id); }, H = 3600000, key = t => { const d = new Date(t), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }, all = S2 => { const g = S2.today(); for (let i = 0; i < g.need; i++) S2.give(g.id, -1); };
  const T = day('b-strike', 2), K = key(T), prev = key(T - 24 * H), next = key(T + 24 * H); now = T; const p = open(), a = p.S.today(); p.S.give('b-spare', 0); p.S.give('t-ace', 0); const other = p.S.today().have; p.S.give('b-strike', 0); const half = p.S.today(); p.S.give('b-strike', 1); const full = p.S.today(), saved = JSON.parse(p.kept['nolja.daily']); p.S.give('b-strike', 1); p.run(60000); const said = p.toasts.map(t => t.text);
  assert(a.id === 'b-strike' && a.need === 2 && !other && half.have === 1 && !half.done && full.done && full.have === 2 && JSON.stringify(saved) === `{"d":"${K}","g":"b-strike","n":2,"ok":["${K}"]}` && p.kept['nolja.daily'] === JSON.stringify(saved), '그 일을 할 때마다 하나씩, 다 하면 도장 (다른 일은 안 셈, 도장을 받은 뒤에는 그대로)');
  assert(said.join('|') === 'P1 새 스티커! 스페어|P1 새 스티커! 번개 서브|오늘의 도전 1 / 2|P1 새 스티커! 스트라이크!|오늘의 도전 성공! 도장 쾅' && p.toasts[4].html.includes('잘했어요') && p.sounds.length === 4, `알림은 스티커와 섞이지 않고 차례로 (${said.join(' · ')})`);
  now = T + 48 * H; const day3 = open(p.kept), t3 = day3.S.today(); assert(t3.day === key(now) && t3.have === 0 && !t3.done && day3.S.streak() === 0, '날이 바뀌면 새로, 하루 빠지면 이어 하기도 처음부터'); { const M = day('s-hit', 3); now = M + 11.9 * H; const late = open(); late.S.give('s-hit'); now += 0.2 * H; const after = open(late.kept); assert(after.S.today().day !== key(M) && after.S.today().have === 0 && !after.S.today().done, '자정이 지나면 하다 만 것은 안 이어짐'); }
  now = at(2027, 1, 1); const run = open({ 'nolja.daily': JSON.stringify({ d: '2026-12-31', g: S.today(new Date(2026, 11, 31)).id, n: 3, ok: ['2026-12-27', '2026-12-29', '2026-12-30', '2026-12-31'] }) }), before = run.S.streak(); all(run.S); run.run(60000); const won = run.toasts.map(t => t.text).filter(t => /성공/.test(t)).join(); assert(before === 3 && run.S.streak() === 4 && won === '오늘의 도전 성공! 도장 쾅 · 4일째 이어서', `이어서 며칠째 (${won})`);
  const w = run.S.week(), show = v => v.map(d => d.name + (d.done ? '●' : d.later ? '-' : d.today ? '○' : '·')).join(''); now = at(2027, 1, 3); const sun = open(run.kept).S.week(); now = at(2027, 1, 4); const mon = open(run.kept).S.week();
  assert(w[0].day === '2026-12-28' && w[6].day === '2027-01-03' && show(w) === '월·화●수●목●금●토-일-' && show(sun) === '월·화●수●목●금●토·일○' && show(mon) === '월○화-수-목-금-토-일-', `이번 주는 월요일부터, 해가 바뀌어도 (${show(w)})`);
  now = T; const ten = open(); now = day('t-nice', 10); const lots = open(), goal = lots.S.today(); for (let i = 0; i < goal.need; i++) lots.S.give(goal.id); lots.run(90000); const steps = lots.toasts.map(t => t.text).filter(t => /오늘의 도전/.test(t)); assert(goal.need === 10 && steps.join() === '오늘의 도전 5 / 10,오늘의 도전 성공! 도장 쾅', `여러 번 하는 것은 다섯 번마다만 말함 (${goal.text}: ${steps.join(' · ')})`);
  now = T; const shut = open({}, true); shut.S.give('b-strike'); shut.S.give('b-strike'); shut.S.give('b-strike'); shut.run(30000); assert(shut.S.today().done && shut.toasts.filter(t => /성공/.test(t.text)).length === 1, '저장이 막힌 브라우저에서도 그 자리에서는 셈'); const junk = ['x', '[1]', '{"d":5,"n":"a","ok":"b"}', `{"d":"${K}","g":"b-strike","n":-3,"ok":[1,null,"${prev}"]}`, `{"d":"${K}","g":"b-strike","n":99,"ok":[]}`].map(v => { const q = open({ 'nolja.daily': v }); q.S.give('b-strike'); return q.S.today().have; }); assert(junk.join() === '1,1,1,1,2' && ten.S.today().have === 0, `저장 모양이 깨져 있어도 이어 감 (${junk.join(' · ')})`);
  // 새 게임이 늘어 그날 할 일이 바뀌었으면: 하다 만 수는 버리고, 그날 받은 도장은 그대로
  { const old = o => { const q = open({ 'nolja.daily': JSON.stringify({ d: K, n: 1, ok: [], ...o }) }), h = q.S.today().have, d = q.S.today().done; q.S.give('b-strike'); return `${h}${d ? ' 도장' : ''} → ${q.S.today().have}`; }, l = [old({}), old({ g: 'n-trick' }), old({ g: 'b-strike' }), old({ ok: [K] })]; assert(l.join() === '0 → 1,0 → 1,1 → 2,2 도장 → 2', `그날 할 일이 바뀌면 처음부터, 받은 도장은 그대로 (${l.join(' · ')})`); }
  const quiet = open({ 'nolja.kart.records': JSON.stringify({ trophy: { 0: { p: 1, lv: 0 } } }) }); assert(!quiet.kept['nolja.daily'], '예전 기록에서 챙길 때는 안 셈');
  const hello = (path, hash = '', kept = {}) => { now = T; const q = open(kept, false, { pathname: path, hash }); q.run(1300); const early = q.toasts.length; q.run(400); return (early ? '이름' : '') + q.toasts.map(t => t.text).join(); }, B = '/nolja/games/bowling/index.html', tell = [hello(B), hello(B, '', { 'nolja.daily': `{"d":"${K}","g":"b-strike","n":1,"ok":[]}` }), hello(B, '#cup'), hello('/nolja/games/tennis/index.html'), hello('/nolja/'), hello(B, '', { 'nolja.daily': `{"d":"${K}","g":"b-strike","n":2,"ok":["${K}"]}` })];
  assert(tell.join('|') === '오늘의 도전 · 스트라이크 두 번 치기 (핀 잔치 말고요)|오늘의 도전 1 / 2 · 스트라이크 두 번 치기 (핀 잔치 말고요)||||', `그 게임을 열면 무엇인지 한 번 (놀자컵 · 다른 게임 · 다 한 날은 조용히)`); void next; now = keep;
}

console.log('\n책 화면');
{
  const book = (kept, opt = {}) => {   // games/stickers/book.js를 가짜 화면으로
    const p = open(kept), els = {}, mk = () => { const e = { innerHTML: '', textContent: '', style: {}, dataset: {}, on: {}, cls: {}, classList: { toggle: (c, v) => { e.cls[c] = !!v; }, add: c => { e.cls[c] = true; }, remove: c => { e.cls[c] = false; } }, addEventListener: (k, f) => { e.on[k] = f; }, setAttribute: (k, v) => { e.label = v; }, offsetWidth: 1 }; return e; }, get = id => els[id] || (els[id] = mk()); let slots, attached = 0;
    p.N.couch.attach = o => { attached = o; }; p.N.joycon = { on() {}, start() {}, list: [] }; p.N.pads = { on() {}, live: () => (opt.pad ? [1] : []), tv: !!opt.tv };
    const doc = { getElementById: get, querySelector: get, querySelectorAll: () => slots || (slots = [...els.bookRows.innerHTML.matchAll(/data-id="([^"]+)"/g)].map(m => { const e = mk(); e.dataset.id = m[1]; return e; })) };
    new Function('window', 'document', read('games/stickers/book.js'))(p.window || { Nolja: p.N }, doc); return { ...p, els, slots, attached, text: id => els[id].innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
  };
  const zero = book({}); assert(zero.slots.length === 70 && zero.els.bookCount.textContent === '0 / 70' && (zero.els.bookRows.innerHTML.match(/class="slot got/g) || []).length === 0 && /^오늘의 도전 · /.test(zero.text('bookToday')) && (zero.els.bookWeek.innerHTML.match(/<i>/g) || []).length === 7 && zero.N.ready === true && zero.attached.layers[0].home === '#btnHome', '처음 열면 빈 칸 일흔 개와 오늘의 도전');
  now = Date.UTC(2026, 11, 24, 3); const some = book({ 'nolja.stickers': JSON.stringify({ 't-ace': [now - 5e8, 1], 'k-item': [now - 1000, -1] }), 'nolja.stickersSeen': String(now - 1e6) });
  assert(some.els.bookCount.textContent === '2 / 70' && Math.abs(parseFloat(some.els.bookBar.style.width) - 100 / 35) < 0.5 && (some.els.bookRows.innerHTML.match(/class="slot got( new)?"/g) || []).join() === 'class="slot got",class="slot got new"', '모은 수 · 받은 그림 · 새로 받은 표시');
  assert(/^명중! 아이템으로 앞차 맞히기 12월 24일에 받았어요$/.test(some.text('bookInfo')) && some.slots.find(e => 'first' in e.dataset).dataset.id === 'k-item', `새로 받은 것부터 골라져 있음 (${some.text('bookInfo')})`);
  some.slots.find(e => e.dataset.id === 't-ace').on.focus(); const got = some.text('bookInfo'); some.slots.find(e => e.dataset.id === 's-slam').on.focus(); const not = some.text('bookInfo');
  assert(/P2가 12월 18일에 받았어요$/.test(got) && not === '만루 홈런 주자가 가득 찼을 때 홈런 별밤 야구에서', `고르면 누가 언제 받았는지, 못 받은 것은 어떻게 받는지 (${got} · ${not})`);
  assert(open(some.kept).S.fresh().length === 0, '한 번 보면 새것 표시가 사라짐');
  const all = book({ 'nolja.stickers': JSON.stringify(Object.fromEntries(open().S.LIST.map(s => [s.id, [5, 0]]))), 'nolja.stickersSeen': '9' }); assert(all.els.bookCount.textContent === '70 / 70' && /일흔 장을 다 모았어요/.test(all.els.bookHint.textContent) && (all.els.bookRows.innerHTML.match(/다 모았어요!/g) || []).length === 7 && all.els['.book'].cls.full, '다 모으면 축하');
  let tue = new Date(2027, 0, 5, 12); while (open().S.today(tue).need < 2) tue = new Date(tue.getFullYear(), tue.getMonth(), tue.getDate() + 7, 12);   // 두 번 넘게 해야 하는 일이 걸린 화요일
  now = tue.getTime(); const goal = open().S.today(), line = `${goal.game.name} ${goal.text}`, two = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, today = iso(tue), mon = iso(new Date(tue.getFullYear(), tue.getMonth(), tue.getDate() - 1)), D = kept => { const q = book({ 'nolja.daily': JSON.stringify(kept) }); return `${q.text('bookToday')}|${q.els.bookToday.href}|${(q.els.bookWeek.innerHTML.match(/class="[^"]*"><small>./g) || []).map(s => s.slice(-1) + (/ done/.test(s) ? '●' : '')).join('')}|${q.els.bookWeek.label}`; }, dd = [D({}), D({ d: today, g: goal.id, n: 1, ok: [mon] }), D({ d: today, g: goal.id, n: goal.need, ok: [mon, today] })];
  assert(dd[0] === `오늘의 도전 · ${line} 0 / ${goal.need}|../${goal.game.folder}/index.html|월화수목금토일|이번 주에 받은 도장 0개` && dd[1].includes(` 1 / ${goal.need}|`) && dd[1].includes('|월●화수') && dd[2].startsWith(`오늘의 도전 성공! · ${line} 2일째 이어서!|`) && /\|월●화●수.*도장 2개$/.test(dd[2]), `위쪽에 오늘의 도전(누르면 그 게임으로)과 이번 주 도장 (${dd[2]})`);
  assert(/방향키나 마우스로/.test(zero.els.bookHint.textContent) && /스틱으로.*두 번/.test(book({}, { pad: true }).els.bookHint.textContent) && /리모컨/.test(book({}, { tv: true }).els.bookHint.textContent), '안내 글은 지금 쓰는 것에 맞게');
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
