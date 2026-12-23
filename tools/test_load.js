// 파일 받기 테스트: 게임 파일을 못 받았을 때 알리기 · 다시 이어지면 저절로 새로 고침 · 끝없이 되풀이하지 않기 · 느린 인터넷 (shared/load.js)
//  실행: node tools/test_load.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'shared/load.js'), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

// 브라우저 하나 흉내. net(주소) = 그 파일을 받아 본 결과: true 받아짐 · false 404 · null 끊김. session = 새로 고쳐도 남는 저장
function page({ net = () => null, session = {}, blocked = false, protocol = 'https:', now = 1e12 } = {}) {
  const E = { win: {}, doc: {}, timers: [], asked: [], reloads: 0, now, net }, no = () => { throw new Error('막힘'); };
  const node = tag => { const n = { tagName: tag.toUpperCase(), style: {}, attrs: {}, kids: [], on: {}, textContent: '', setAttribute(k, v) { n.attrs[k] = v; }, appendChild(c) { n.kids.push(c); c.parent = n; return c; }, addEventListener(t, f) { n.on[t] = f; }, remove() { n.parent.kids = n.parent.kids.filter(x => x !== n); } }; return n; };
  const body = node('body');
  const sb = { console, JSON, Date: { now: () => E.now }, location: { protocol, reload: () => { E.reloads++; } }, setTimeout: (f, ms) => { E.timers.push({ f, at: E.now + ms }); },
    sessionStorage: blocked ? { getItem: no, setItem: no } : { getItem: k => (k in session ? session[k] : null), setItem: (k, v) => { session[k] = String(v); } },
    fetch: (url, o) => { E.asked.push([url, o.cache]); const r = E.net(url); return r === null ? Promise.reject(new Error('끊김')) : Promise.resolve({ ok: r }); },
    addEventListener: (t, f, cap) => { (E.win[t] = E.win[t] || []).push([f, cap === true]); },
    document: { body, readyState: 'loading', createElement: node, addEventListener: (t, f) => { (E.doc[t] = E.doc[t] || []).push(f); } } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(code, sb);
  E.lost = target => { for (const [f, cap] of E.win.error) if (cap) f({ target }); };
  E.script = (src = 'https://x/shared/audio.js?v=1') => E.lost({ tagName: 'SCRIPT', src });
  E.key = code => { const e = { code, key: code, stopped: false, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } }; for (const [f] of E.win.keydown) f(e); return e.stopped; };
  E.fire = t => { for (const [f] of E.win[t] || []) f({}); };
  E.ready = () => { sb.document.readyState = 'interactive'; for (const f of E.doc.DOMContentLoaded) f(); };
  E.wait = async s => { for (let i = 0; i < s * 10; i++) { E.now += 100; const due = E.timers.filter(t => t.at <= E.now); E.timers = E.timers.filter(t => t.at > E.now); for (const t of due) t.f(); for (let k = 0; k < 4; k++) await null; } };
  E.box = () => body.kids[0]; E.text = () => (E.box() ? E.box().kids.map(k => k.textContent).join(' ') : ''); E.button = () => E.box() && E.box().kids.find(k => k.tagName === 'BUTTON');
  E.noBody = on => { sb.document.body = on ? null : body; };
  return E;
}

(async () => {
  console.log('\n[1] 못 받은 파일 알리기');
  {
    const p = page(); assert(!p.box(), '다 받으면 아무것도 안 뜸');
    p.lost({ tagName: 'IMG', src: 'https://x/a.webp' }); p.lost({}); p.lost(null); assert(!p.box(), '그림 하나 못 받은 것 · 다른 오류는 상관없음');
    p.script(); assert(/다 받지 못했어요/.test(p.text()) && p.button() && p.box().attrs.role === 'alert', '스크립트를 못 받으면 알리고 단추를 보여 줌');
    p.button().on.click(); assert(p.reloads === 1, '단추를 누르면 바로 다시 불러옴');
    const q = page(); q.lost({ tagName: 'LINK', href: 'https://x/shared/lobby.css?v=1' }); assert(/다 받지 못했어요/.test(q.text()), '모양 파일도');
    q.lost({ tagName: 'SCRIPT', src: 'https://x/b.js' }); q.ready(); assert(q.box() && q.box().parent.kids.length === 1, '여럿을 못 받아도 알림은 하나, 페이지가 다 떠도 남아 있음');
    const h = page(); h.noBody(true); h.script(); h.noBody(false); assert(!h.box(), '몸통이 생기기 전이면'); h.ready(); assert(!!h.box(), '생긴 다음에 띄움');
    const l = page(); l.fire('pagehide'); l.script(); assert(!l.box(), '다른 곳으로 가느라 그만 받은 것은 실패가 아님'); l.fire('pageshow'); l.script(); assert(!!l.box(), '돌아온 뒤에는 다시 지켜봄');
  }
  console.log('\n[2] 리모컨 · 키보드');
  {
    const p = page(); assert(!p.key('Enter') && p.reloads === 0, '평소엔 키를 안 건드림');
    p.script(); assert(!p.key('ArrowDown') && p.reloads === 0, '못 받은 때도 다른 키는 그대로'); assert(p.key('Enter') && p.reloads === 1, '확인(Enter)이면 다시 불러옴');
  }
  console.log('\n[3] 저절로 다시');
  {
    let up = null; const p = page({ net: () => up }); p.script(); await p.wait(10);
    assert(p.asked.length >= 3 && p.reloads === 0 && p.asked.every(([u, c]) => u === 'https://x/shared/audio.js?v=1' && c === 'reload'), '끊긴 동안은 그 파일만 몇 초마다 다시 받아 봄');
    up = false; await p.wait(7); assert(p.reloads === 0, '서버에 없는 파일(404)이면 새로 고치지 않음');
    up = true; await p.wait(4); assert(p.reloads === 1, '다시 받아지면 저절로 새로 고침'); await p.wait(20); assert(p.reloads === 1, '한 번만');
    const session = {}; let n = 0, now = 1e12;
    for (let i = 0; i < 9; i++) { const q = page({ net: () => true, session, now }); q.script(); await q.wait(8); n += q.reloads; now = q.now; if (!q.reloads) { assert(!!q.button(), '그만둔 뒤에도 손으로는 다시 불러올 수 있음'); break; } }
    assert(n === 4, `받아지는데도 자꾸 안 되면 네 번 만에 그만둠 (끝없이 깜박이지 않게) [${n}]`);
    const later = page({ net: () => true, session, now: now + 200000 }); later.script(); await later.wait(8); assert(later.reloads === 1, '한참 뒤에 또 끊기면 다시 저절로');
    const b = page({ net: () => true, blocked: true }); b.script(); await b.wait(20); assert(b.reloads === 0 && !!b.button(), '저장이 막힌 브라우저: 몇 번 했는지 못 세니 손으로만');
    const f = page({ net: () => true, protocol: 'file:' }); f.script('file:///x/audio.js'); await f.wait(20); assert(f.reloads === 0 && f.asked.length === 0 && !!f.button(), '파일로 연 것: 손으로만');
  }
  console.log('\n[4] 느린 인터넷');
  {
    const p = page(); await p.wait(6); assert(!p.box(), '몇 초 안에 뜨면 아무 말 없음'); await p.wait(2); assert(/불러오는 중/.test(p.text()) && !p.button(), '7초가 넘으면 기다려 달라고'); p.ready(); assert(!p.box(), '다 받으면 사라짐');
    const q = page(); q.ready(); await q.wait(30); assert(!q.box(), '이미 다 뜬 뒤엔 안 나옴');
    const r = page(); await r.wait(8); r.script(); assert(/다 받지 못했어요/.test(r.text()) && r.box().parent.kids.length === 1, '기다리다 끊기면 그 알림으로 바뀜');
  }
  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
