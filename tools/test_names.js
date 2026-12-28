// 가족 이름표 테스트 (브라우저 없이): node tools/test_names.js
//  이름 다듬기와 조사 · 오늘의 대결과 우승 횟수가 자리 말고 사람을 따라가는지 · 이름 고르는 창 · 게임마다 P1·P2 대신 이름을 쓰는지
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0; const assert = (ok, msg) => { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

// ---------- 아주 작은 DOM: 이름표 창에 쓰는 만큼만 ----------
function dom() {
  const at = [null], fits = (e, s) => { const m = /^(\w+)?((?:\.[\w-]+)*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(s); return !!m && (!m[1] || e.tag === m[1]) && m[2].split('.').filter(Boolean).every(c => e.cls.has(c)) && (!m[3] || (m[3] in e.attrs && (m[4] === undefined || e.attrs[m[4] === undefined ? '' : m[3]] === m[4]))); };
  const mk = tag => {
    const e = { tag, attrs: {}, cls: new Set(), kids: [], up: null, on: {}, value: '', disabled: false, open: false, dataset: null };
    e.dataset = new Proxy({}, { get: (_, k) => e.attrs['data-' + String(k)], has: (_, k) => 'data-' + String(k) in e.attrs });
    e.classList = { add: c => e.cls.add(c), remove: c => e.cls.delete(c), contains: c => e.cls.has(c), toggle: (c, f) => { if (f === undefined ? !e.cls.has(c) : f) e.cls.add(c); else e.cls.delete(c); } };
    Object.defineProperties(e, {
      className: { get: () => [...e.cls].join(' '), set: v => { e.cls.clear(); v.split(/\s+/).filter(Boolean).forEach(c => e.cls.add(c)); } },
      textContent: { get: () => e.kids.map(k => (typeof k === 'string' ? k : k.textContent)).join(''), set: v => { e.kids = v === '' ? [] : [String(v)]; } },
      innerHTML: { get: () => '', set: v => { e.kids = []; let cur = e; for (const m of v.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) { if (m[4]) { if (m[4].trim()) cur.kids.push(m[4]); continue; } if (m[1]) { cur = cur.up; continue; } const k = mk(m[2]); for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) k.setAttribute(a[1], a[2] || ''); k.up = cur; cur.kids.push(k); if (m[2] !== 'input') cur = k; } } },
    });
    Object.assign(e, {
      setAttribute(k, v) { if (k === 'class') e.className = v; else e.attrs[k] = v; }, toggleAttribute(k, f) { if (f) e.attrs[k] = ''; else delete e.attrs[k]; }, appendChild(k) { k.up = e; e.kids.push(k); },
      all() { return e.kids.filter(k => typeof k !== 'string').reduce((l, k) => l.concat(k, k.all()), []); },
      querySelectorAll(s) { const p = s.trim().split(/\s+/); return e.all().filter(k => { if (!fits(k, p[p.length - 1])) return false; let i = p.length - 2; for (let q = k.up; q && i >= 0; q = q.up) if (fits(q, p[i])) i--; return i < 0; }); }, querySelector(s) { return e.querySelectorAll(s)[0] || null; },
      closest(s) { for (let q = e; q; q = q.up) if (fits(q, s)) return q; return null; }, addEventListener(t, f) { (e.on[t] || (e.on[t] = [])).push(f); }, focus() { at[0] = e; }, blur() { if (at[0] === e) at[0] = null; },
      fire(t, more = {}) { const ev = { type: t, target: e, preventDefault() { ev.held = true; }, ...more }; for (let q = e; q; q = q.up) for (const f of q.on[t] || []) f(ev); return ev; }, click() { if (!e.disabled) e.fire('click'); }, showModal() { e.open = true; }, close() { e.open = false; e.fire('close'); },
    });
    return e;
  };
  const body = mk('body'); return { body, focus: () => at[0], document: { body, createElement: mk, querySelectorAll: s => body.querySelectorAll(s) } };
}

const clock = { now: Date.UTC(2026, 11, 29, 3) };
function open(kept = {}, files = [], hash = '') {   // 한 페이지: 진짜 공용 코드를 그대로
  const D = dom(), Day = class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }, on = {};
  const box = { console, JSON, Object, Array, Math, Number, String, Set, Map, Date: Day, document: D.document, location: { hash, pathname: '/' }, localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } }, setTimeout: () => 0, addEventListener: (t, f) => { (on[t] || (on[t] = [])).push(f); } };
  box.window = box; vm.createContext(box); for (const f of ['shared/store.js', ...files]) vm.runInContext(read(f), box, { filename: f });
  return { N: box.Nolja, who: box.Nolja.who, kept, D, back() { for (const f of on.pageshow || []) f({ persisted: true }); }, get: k => JSON.parse(kept['nolja.' + k] || 'null') };
}
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

console.log('이름과 조사');
{
  const a = open(), J = [0, 1, 2, 3].map(p => a.who(p, '이', '가')); assert(J.join() === 'P1이,P2가,P3이,P4가' && a.who(0) === 'P1' && !a.who.named(0), '안 붙인 자리는 예전처럼 P1이 · P2가');
  const names = ['아빠', '지은', '할아버지', '형', '동생', 'Tom', 'Amy', '하율', '누나', '민석이'], out = names.map(s => { a.who.set(0, s); return a.who(0, '이', '가'); }); assert(out.join() === '아빠가,지은이,할아버지가,형이,동생이,Tom이,Amy가,하율이,누나가,민석이가', `받침에 맞는 조사 (${out.join(' · ')})`);
  const T = ['  우리  딸 ', '<b>해킹</b>', '아"빠\'', '작은할아버지', 'Christopher', 'P2', 'cpu', '', 7, null, '가|나', '😀별'].map(a.who.tidy); assert(JSON.stringify(T) === JSON.stringify(['우리 딸', 'b 해킹 /', '아 빠', '작은할아', 'Christop', '', '', '', '', '', '가 나', '😀별']) && !T.some(s => /[<>&"'`|\\]/.test(s)), `한글 넷 · 영어 여덟 글자까지, 화면을 깨뜨릴 글자는 빼고, P2나 CPU 같은 이름은 안 받음 (${T.join('/')})`);
  const b = open({ 'nolja.names': '["아빠","지우","지우","<i>"]' }); assert(b.who.list().join('/') === '아빠/지우//i' && open({ 'nolja.names': '"x"' }).who(1) === 'P2' && open({ 'nolja.names': '{' }).who(0) === 'P1', '저장된 값이 이상해도 괜찮고, 같은 이름 둘은 앞자리만');
  b.who.set(3, ''); b.who.set(0, '지우'); assert(b.who.list().join('/') === '지우/아빠//' && b.get('names').join('/') === '지우/아빠//', '다른 자리에 붙어 있던 이름을 고르면 두 자리가 서로 바뀜'); b.who.set(1, '엄마'); assert(b.who.list().join('/') === '지우/엄마//', '새 이름이면 그 자리만 바뀜');
}

console.log('\n기록은 사람을 따라감');
{
  const kept = {}, page = () => open(kept, ['shared/cup.js']), names = (a, b) => { kept['nolja.names'] = JSON.stringify([a, b, '', '']); }, wins = (p, g = 'tennis') => p.N.versus.wins(g).join(':');
  let p = page(); p.N.versus('tennis', 0); p.N.versus('tennis', 0); const first = plain(p.N.versus('tennis', 1)); assert(first === '오늘 둘의 대결 P1 2 : 1 P2', `이름표가 없을 때는 예전 그대로 (${first})`);
  names('아빠', '지우'); p = page(); const named = plain(p.N.versus('kart', 1)); assert(wins(p) === '2:1' && named === '오늘 둘의 대결 아빠 0 : 1 지우', `놀다가 이름표를 붙여도 하던 셈 그대로 (${named})`);
  names('지우', '아빠'); p = page(); const turned = wins(p) + ' ' + wins(p, 'kart'); p.N.versus('tennis', 0); assert(turned === '1:2 1:0' && wins(p) === '2:2', `자리를 바꿔 앉으면 점수도 따라서 뒤집힘 (${turned})`);
  names('지우', '엄마'); p = page(); const other = wins(p); p.N.versus('tennis', 1); assert(other === '0:0' && wins(p) === '0:1', '다른 사람이 앉으면 그 둘의 셈은 0부터'); names('아빠', '지우'); p = page(); assert(wins(p) === '2:2' && wins(p, 'kart') === '0:1', '아까 그 둘이 다시 앉으면 아까 셈에서 이어서'); p.N.versus('tennis', 0); names('엄마', '지우'); p = page(); assert(wins(p) === '1:0', '엄마와 지우도 자리를 바꿔 앉아 이어서');
  const half = {}, h = (a, b) => { half['nolja.names'] = JSON.stringify([a, b]); return open(half); }; let q = h('지우', ''); q.N.versus('tennis', 0); q = h('', '지우'); const moved = q.N.versus.wins('tennis').join(':'); q.N.versus('tennis', 1); q = h('아빠', '지우'); assert(moved === '0:1' && q.N.versus.wins('tennis').join(':') === '0:2', `한 사람만 이름표를 붙였어도 그 사람을 따라감 (${moved})`);
  clock.now += 864e5; p = page(); assert(wins(p) === '0:0', '다음 날에는 새로 셈'); clock.now -= 864e5;
  const cup = {}, K = page().N.cup.EVENTS.map(e => e.key), play = (a, b, w) => { cup['nolja.names'] = JSON.stringify([a, b]); const C = open(cup, ['shared/cup.js']).N.cup; C.start(); for (const k of K) C.record(k, w); return C.cups(true).join(); }, got = [play('아빠', '지우', 0), play('지우', '아빠', 0), play('지우', '아빠', 0), play('아빠', '지우', -1), play('엄마', '지우', 1)]; cup['nolja.names'] = '[]'; got.push(open(cup, ['shared/cup.js']).N.cup.cups(true).join());
  assert(got.join(' ') === '1,0,0 1,1,0 2,1,0 1,2,1 0,3,0 3,1,1', `우승 횟수도 이름을 따라감: 아빠 1 · 지우 3 (${got.join(' ')})`);
  const st = open({ 'nolja.names': '["아빠","지우"]' }, ['shared/stickers.js']), S = st.N.stickers, said = []; st.N.couch = { toast: t => { said.push(t); return null; } }; S.give('t-ace', 1); S.give('k-start'); st.who.set(1, ''); const kept2 = S.got(); assert(said[0] === '지우 새 스티커! 번개 서브' && kept2['t-ace'][1] === 1 && kept2['t-ace'][2] === '지우' && kept2['k-start'].length === 2, `스티커에는 받을 때 이름이 남아서, 나중에 이름표를 떼도 그대로 (${said[0]})`);
}

console.log('\n이름 고르는 창');
{
  const p = open({}, ['shared/names.js']), T = p.N.names, box = p.D.body.querySelector('dialog'), seats = () => box.querySelectorAll('.name-seat'), chip = s => box.querySelectorAll('.name-chip').find(e => e.dataset.name === s), press = s => box.querySelector(s).click(), on = () => seats().findIndex(e => e.cls.has('on')); let closed = 0;
  assert(!T.on() && T.title() === '우리 집 게임 클럽' && T.layer.el === box && T.layer.dialog === true && !T.layer.on(), '처음엔 닫혀 있고 제목은 우리 집 게임 클럽'); T.open(() => { closed++; });
  assert(T.on() && T.layer.on() && on() === 0 && seats().map(e => e.querySelector('b').textContent).join() === '이름표,이름표,이름표,이름표' && box.querySelectorAll('.name-chip').length === 12 && box.querySelector('.name-peel').disabled, '열면 P1 자리부터, 자주 쓰는 이름 열둘');
  chip('아빠').click(); assert(p.who(0) === '아빠' && on() === 1 && chip('아빠').cls.has('s1') && chip('아빠').querySelector('i').textContent === 'P1' && !chip('아빠').cls.has('on'), 'P1에 붙이면 저절로 P2 차례, 고른 이름에는 누구 것인지');
  press('.name-write'); const input = box.querySelector('input'); assert(box.querySelector('.name-form').cls.has('open') && p.D.focus() === input, '직접 적기를 누르면 글자 칸'); assert(input.fire('keydown', { key: 'ArrowDown' }).held && p.D.focus() === null && !input.fire('keydown', { key: 'ArrowLeft' }).held, '위아래 방향키로는 글자 칸에서 빠져나옴 (좌우는 글자 사이)');
  input.value = '  '; box.querySelector('form').fire('submit'); assert(!p.who.named(1) && T.on(), '빈칸이면 안 붙음'); input.value = '지우<'; box.querySelector('form').fire('submit'); assert(p.who(1) === '지우' && on() === 1 && chip('지우').cls.has('on') && 'data-first' in chip('지우').attrs && p.get('nameList').join() === '지우' && !box.querySelector('.name-form').cls.has('open'), '적은 이름이 붙고, 다음부터는 단추로 고를 수 있음');
  press('.name-done'); assert(!T.on() && closed === 1 && T.title() === '아빠와 지우의 게임 클럽', `닫으면 첫 화면이 바뀜 (${T.title()})`); T.open(); assert(on() === 0, '둘 다 붙었으면 다시 P1부터'); chip('지우').click(); assert(p.who.list().slice(0, 2).join() === '지우,아빠' && T.title() === '지우와 아빠의 게임 클럽', '상대 이름을 고르면 자리 바꾸기');
  press('.name-peel'); assert(p.who.list().slice(0, 2).join() === ',아빠' && T.title() === '아빠의 게임 클럽', '떼면 다시 P1'); box.click(); assert(!T.on(), '창 바깥을 누르면 닫힘'); T.open(); assert(on() === 0, 'P1이 비었으면 P1부터'); seats()[2].click(); chip('할머니').click(); assert(on() === 2 && p.who(2) === '할머니', '볼링에서 셋째 · 넷째 사람 이름도');
  for (const s of ['가', '나', '다', '라', '마', '바', '사']) { press('.name-write'); input.value = s; box.querySelector('form').fire('submit'); } assert(p.get('nameList').join('') === '사바마라다나' && box.querySelectorAll('.name-chip').length === 18, '직접 적은 이름은 마지막 여섯 개까지');
}

console.log('\n모든 화면이 이름으로');
{
  const pages = ['tennis', 'kart', 'neon', 'baseball', 'field', 'golf'], html = Object.fromEntries(pages.map(g => [g, read(`games/${g}/index.html`)])), bare = pages.map(g => [g, (html[g].replace(/<script[\s\S]*$/, '').replace(/data-who="\d">P\d</g, '').replace(/aria-label="[^"]*"/g, '').match(/P[12](?! · |도|<\/p>|<|\. )/g) || []).length]).filter(([, n]) => n);
  assert(pages.every(g => (html[g].match(/data-who="0"/g) || []).length === (html[g].match(/data-who="1"/g) || []).length && /class="text-button"><span class="swap"><span data-who="0">P1<\/span> ↔ <span data-who="1">P2<\/span> 바꾸기/.test(html[g])) && !bare.some(([, n]) => n > 4), `미리 적힌 P1·P2에는 모두 이름표 자리 (${pages.map(g => (html[g].match(/data-who/g) || []).length).join(' · ')})`);
  const D = dom(), kept = { 'nolja.names': '["아빠","지우"]' }; D.body.innerHTML = '<p><span data-who="0">P1</span><b data-who="1">P2</b><i data-who="2">P3</i></p>'; const box = { document: D.document, localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem() {} }, addEventListener: (t, f) => { box.f = f; } }; box.window = box; vm.createContext(box); vm.runInContext(read('shared/store.js'), box); const a = D.body.textContent; kept['nolja.names'] = '["엄마"]'; box.f({ persisted: false }); const b = D.body.textContent; box.f({ persisted: true });
  assert(a === '아빠지우P3' && b === a && D.body.textContent === '엄마P2P3', `페이지를 열 때 저절로 이름으로, 뒤로 가기로 되살아난 화면도 새 이름으로 (${a} → ${D.body.textContent})`);
  const left = []; for (const g of ['tennis', 'kart', 'bowling', 'neon', 'baseball', 'field', 'golf', 'cup', 'stickers']) for (const f of fs.readdirSync(path.join(root, 'games', g)).filter(f => f.endsWith('.js'))) read(`games/${g}/${f}`).split(/\r?\n/).forEach((line, i) => { const s = line.replace(/\/\/ .*$/, '').replace(/^\s*\*.*$/, ''); if (/`P\$\{|'P' \+ \(|'P1'|'P2'|P[12](?:이|가|은|는|을|를|과|와|의|에게)(?![가-힣])/.test(s) && !/\['P1이', 'P2가'/.test(s)) left.push(`${g}/${f}:${i + 1}`); });
  assert(!left.length, `게임 코드에는 P1·P2를 바로 적은 곳이 없음 — 이름은 늘 N.who로${left.length ? ' ← ' + left.join(', ') : ''}`);
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
