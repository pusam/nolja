// 파일 받기 테스트: 게임 파일을 못 받았을 때 알리기 · 다시 이어지면 저절로 새로 고침 · 끝없이 되풀이하지 않기 · 모양 파일만 다시 붙이기 · 느린 인터넷 (shared/load.js)
//  실행: node tools/test_load.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'shared/load.js'), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

// 브라우저 하나 흉내. net(주소) = 그 파일을 받아 본 결과: true 받아짐 · false 404 · null 끊김 · 'cut' 머리말만 오고 몸통에서 끊김. scripts = 페이지에 적힌 스크립트들. session = 새로 고쳐도 남는 저장
//  menu = 게임 페이지처럼 메뉴가 있음 (E.menu(false) = 경기를 시작함)
function page({ net = () => null, scripts, session = {}, blocked = false, protocol = 'https:', now = 1e12, menu = true, hash = '' } = {}) {
  const E = { win: {}, doc: {}, timers: [], asked: [], raf: [], reloads: 0, resized: 0, now, net }, no = () => { throw new Error('막힘'); };
  const node = tag => {
    const n = { tagName: tag.toUpperCase(), style: {}, attrs: {}, kids: [], on: {}, textContent: '', setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(t, f) { n.on[t] = f; },
      appendChild(c) { n.kids.push(c); c.parentNode = n; return c; }, insertBefore(c, at) { n.kids.splice(n.kids.indexOf(at), 0, c); c.parentNode = n; return c; },
      removeChild(c) { n.kids = n.kids.filter(x => x !== c); c.parentNode = null; return c; }, remove() { if (n.parentNode) n.parentNode.removeChild(n); }, cloneNode: () => Object.assign(node(tag), { href: n.href, rel: n.rel }) };
    return n;
  };
  const body = node('body'), head = node('head'), root = Object.assign(node('html'), { removeAttribute(k) { delete root.attrs[k]; } }), menuEl = { hidden: false, classList: { contains: () => menuEl.hidden } };
  const sb = { console, JSON, Map, Date: { now: () => E.now }, location: { protocol, hash, origin: 'https://x', reload: () => { E.reloads++; } }, requestAnimationFrame: f => { E.raf.push(f); }, setTimeout: (f, ms) => { E.timers.push({ f, at: E.now + ms }); },
    sessionStorage: blocked ? { getItem: no, setItem: no } : { getItem: k => (k in session ? session[k] : null), setItem: (k, v) => { session[k] = String(v); } },
    fetch: (url, o) => { E.asked.push([url, o.cache]); const r = E.net(url); return r === null ? Promise.reject(new Error('끊김')) : r === 'hang' ? new Promise((_, no) => { if (o.signal) o.signal.on = no; }) : Promise.resolve({ ok: !!r, blob: () => (r === 'cut' ? Promise.reject(new Error('끊김')) : Promise.resolve()) }); },
    AbortController: function () { this.signal = {}; this.abort = () => { if (this.signal.on) this.signal.on(new Error('그만')); }; },
    addEventListener: (t, f, cap) => { (E.win[t] = E.win[t] || []).push([f, cap === true]); }, dispatchEvent: e => { if (e.type === 'resize') E.resized++; }, Event: function (type) { this.type = type; },
    document: { body, documentElement: root, scripts: scripts && scripts.map(src => ({ src })), readyState: 'loading', createElement: node, getElementById: id => (id === 'menu' && menu ? menuEl : null), addEventListener: (t, f) => { (E.doc[t] = E.doc[t] || []).push(f); } } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(code, sb);
  E.lost = (target, more) => { for (const [f, cap] of E.win.error) if (cap) f({ target, ...more }); };
  E.script = (src = 'https://x/shared/audio.js?v=1') => E.lost({ tagName: 'SCRIPT', src });
  E.style = href => { const el = head.appendChild(Object.assign(node('link'), { href, rel: 'stylesheet' })); return el; };
  E.styles = () => head.kids.map(k => k.href); E.link = href => head.kids.find(k => k.href === href);
  E.throws = (message = "Cannot read properties of undefined (reading 'CHARS')") => E.lost(sb, { message, filename: 'https://x/games/kart/kart.js?v=1', lineno: 13 });
  E.key = code => { const e = { code, key: code, stopped: false, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } }; for (const [f] of E.win.keydown) f(e); return e.stopped; };
  E.fire = t => { for (const [f] of E.win[t] || []) f({}); };
  E.ready = (works = false) => { if (works) sb.Nolja = { ready: true }; sb.document.readyState = 'interactive'; for (const f of E.doc.DOMContentLoaded) f(); };   // works = 맨 끝 스크립트까지 돌았음
  E.menu = on => { menuEl.hidden = !on; }; E.wall = () => root.attrs['data-wait'] || ''; E.paint = () => { for (const f of E.raf.splice(0)) f(); };
  E.wait = async s => { for (let i = 0; i < s * 10; i++) { E.now += 100; const due = E.timers.filter(t => t.at <= E.now); E.timers = E.timers.filter(t => t.at > E.now); for (const t of due) t.f(); for (let k = 0; k < 4; k++) await null; } };
  E.box = () => body.kids[0]; E.text = () => (E.box() ? E.box().kids.map(k => k.textContent).join(' ') : ''); E.button = () => E.box() && E.box().kids.find(k => k.tagName === 'BUTTON'); E.boxes = () => body.kids.length;
  E.noBody = on => { sb.document.body = on ? null : body; };
  return E;
}

(async () => {
  console.log('\n[1] 못 받은 파일 알리기');
  {
    const p = page(); assert(!p.box(), '다 받으면 아무것도 안 뜸');
    p.lost({ tagName: 'IMG', src: 'https://x/a.webp' }); p.lost({}); p.lost(null); p.lost({ tagName: 'LINK', href: 'https://x/icon.svg', rel: 'icon' }); assert(!p.box(), '그림 하나 못 받은 것 · 다른 오류는 상관없음');
    p.script(); assert(/다 받지 못했어요/.test(p.text()) && p.button() && p.box().attrs.role === 'alert', '스크립트를 못 받으면 알리고 단추를 보여 줌');
    p.script('https://x/b.js'); p.ready(); await p.wait(2); assert(p.boxes() === 1 && !!p.button(), '여럿을 못 받아도 알림은 하나, 페이지가 다 떠도 남아 있음');
    const h = page(); h.noBody(true); h.script(); await h.wait(2); h.noBody(false); assert(!h.box(), '몸통이 생기기 전이면'); await h.wait(1); assert(!!h.button() && h.boxes() === 1, '생긴 다음에 띄움');
    const l = page(); l.fire('pagehide'); l.script(); assert(!l.box(), '다른 곳으로 가느라 그만 받은 것은 실패가 아님'); l.fire('pageshow'); l.script(); assert(!!l.box(), '돌아온 뒤에는 다시 지켜봄');
  }
  console.log('\n[2] 손으로 다시 (단추 · 리모컨 확인)');
  {
    let up = true; const p = page({ net: () => up }); assert(!p.key('Enter') && p.reloads === 0, '평소엔 키를 안 건드림');
    p.script(); assert(!p.key('ArrowDown') && p.reloads === 0, '못 받은 때도 다른 키는 그대로'); assert(p.key('Enter'), '확인(Enter)이면'); await p.wait(0.1); assert(p.reloads === 1, '다시 불러옴');
    const q = page({ net: () => false }); q.script(); q.button().on.click(); await q.wait(0.1); assert(q.reloads === 1, '단추를 눌러도');
    const o = page(); o.script(); o.button().on.click(); await o.wait(0.1); assert(o.reloads === 0 && /아직 인터넷이 안 돼요/.test(o.text()), '아직 끊겨 있으면 그대로 두고 알려 줌 (브라우저의 오류 화면으로 가 버리지 않게)');
    for (let i = 0; i < 3; i++) { o.key('Enter'); await o.wait(0.1); } assert(o.reloads === 1, '그래도 자꾸 누르면 새로 고침');
    const s = page({ net: () => 'hang' }); s.script(); s.key('Enter'); assert(/확인하는 중/.test(s.text()), '대답을 기다리는 동안은 확인하는 중'); s.key('Enter'); await s.wait(7); assert(s.reloads === 0 && /아직 인터넷이/.test(s.text()), '대답이 없으면 6초 뒤에 알려 줌');
    const f = page({ protocol: 'file:' }); f.script('file:///x/audio.js'); f.button().on.click(); assert(f.reloads === 1, '파일로 연 것은 바로');
  }
  console.log('\n[3] 저절로 다시');
  {
    let up = null; const p = page({ net: () => up }); p.script(); await p.wait(10);
    assert(p.asked.length >= 3 && p.reloads === 0 && p.asked.every(([u, c]) => u === 'https://x/shared/audio.js?v=1' && c === 'reload'), '끊긴 동안은 그 파일만 몇 초마다 다시 받아 봄');
    up = false; await p.wait(7); assert(p.reloads === 0, '서버에 없는 파일(404)이면 새로 고치지 않음');
    up = true; await p.wait(4); assert(p.reloads === 1, '다시 받아지면 저절로 새로 고침'); await p.wait(20); assert(p.reloads === 1, '한 번만');
    const session = {}; let n = 0, now = 1e12;
    for (let i = 0; i < 9; i++) { const q = page({ net: () => true, session, now }); q.script(); await q.wait(8); n += q.reloads; now = q.now; if (!q.reloads) { assert(!!q.button(), '그만둔 뒤에도 손으로는 다시 불러올 수 있음'); break; } }
    assert(n === 4, `받아지는데도 자꾸 안 되면 네 번 만에 그만둠 (계속 깜박이지 않게) [${n}]`);
    const rest = page({ net: () => true, session: { ...session }, now }); rest.script(); await rest.wait(25); assert(rest.reloads === 0, '그 뒤로는 뜸하게'); await rest.wait(10); assert(rest.reloads === 1, '30초마다 다시 (알림에 저절로 열린다고 적혀 있으니까)');
    const okay = page({ net: () => true, session: { ...session }, now }); okay.script(); okay.ready(true); await okay.wait(90); assert(okay.reloads === 0, '게임이 되는 중이면 그것도 안 하고'); await okay.wait(60); assert(okay.reloads === 1, '2분이 지나야 다시');
    const later = page({ net: () => true, session, now: now + 200000 }); later.script(); await later.wait(8); assert(later.reloads === 1, '한참 뒤에 또 끊기면 다시 저절로');
    const b = page({ net: () => true, blocked: true }); b.script(); await b.wait(20); assert(b.reloads === 0 && !!b.button(), '저장이 막힌 브라우저: 몇 번 했는지 못 세니 손으로만');
    const f = page({ net: () => true, protocol: 'file:' }); f.script('file:///x/audio.js'); await f.wait(20); assert(f.reloads === 0 && f.asked.length === 0 && !!f.button(), '파일로 연 것: 손으로만');
  }
  console.log('\n[3-2] 약한 와이파이: 파일이 받다가 끊김');
  {
    let kart = 'cut', audio = null; const S = ['https://x/shared/audio.js?v=1', 'https://x/games/kart/kart.js?v=1', 'https://x/shared/old.js', '', 'chrome-extension://abc/in.js'], net = u => (u === S[1] ? kart : u === S[0] ? audio : u === S[2] ? false : u === S[4] ? null : true);
    const p = page({ net, scripts: S }); p.script(S[1]); await p.wait(20); assert(p.reloads === 0 && p.asked.filter(a => a[0] === S[1]).length >= 3, '머리말만 오고 몸통에서 끊기면 새로 고치지 않고 계속 받아 봄');
    kart = true; await p.wait(8); assert(p.reloads === 0, '빠졌던 파일은 다 왔어도 다른 스크립트가 아직이면 기다림 (새로 고치자마자 또 빠지지 않게)');
    audio = true; await p.wait(4); assert(p.reloads === 1, '모두 받아진 다음에 한 번만 (서버에 없는 파일 · 확장 프로그램이 넣은 것은 넘어감)');
    assert(p.asked.every(([u, c]) => c === (u === S[1] ? 'reload' : 'default')) && !p.asked.some(a => a[0] === S[4]), '이미 받은 파일은 간직한 것을 씀');
    let hang = 'hang'; const h = page({ net: () => hang }); h.script(); await h.wait(30); hang = true; await h.wait(20); assert(h.reloads === 0, '대답 없이 매달려 있으면'); await h.wait(20); assert(h.reloads === 1, '1분 만에 그만두고 다시 받아 봄');
  }
  console.log('\n[4] 없어도 되는 스크립트만 빠짐 (맨 끝 스크립트까지 돌았음)');
  {
    let up = null; const p = page({ net: () => up }); p.script('https://x/shared/padtune.js'); p.ready(true); await p.wait(2);
    assert(!!p.button() && !p.key('Enter') && p.reloads === 0, '메뉴: 알려는 주되 확인 키는 게임에 그대로 감');
    p.menu(false); await p.wait(1.5); assert(!p.box() && !p.key('Enter'), '경기를 시작하면 알림을 치움');
    up = true; await p.wait(20); assert(p.reloads === 0, '경기 중에는 다시 이어져도 새로 고치지 않음');
    p.menu(true); await p.wait(5); assert(p.reloads === 1, '메뉴로 돌아오면 그때 새로 고침');
    const h = page({ net: () => true, menu: false }); h.script(); h.ready(true); await h.wait(4); assert(h.reloads === 1, '홈 화면(메뉴 없음)에서는 바로');
  }
  console.log('\n[5] 모양 파일: 새로 고치지 않고 그 파일만 다시');
  {
    const p = page({ net: () => true }), all = ['https://x/lobby.css', 'https://x/kart.css', 'https://x/far.css'], [a, b] = all.map(p.style); p.lost(b); p.ready(true); await p.wait(1);
    assert(/화면 모양을 다 받지 못했어요/.test(p.text()) && !p.button() && !p.key('Enter'), '알려 주되 확인 키는 게임에 그대로 감');
    await p.wait(2.5); const c = p.link(all[1]); assert(c !== b && p.styles().join() === all.join(), '3초 뒤 같은 자리에 다시 붙임 (덮는 차례가 그대로)');
    p.lost(c); await p.wait(3.5); const d = p.link(all[1]); assert(d !== c && p.styles().join() === all.join(), '또 못 받으면 또');
    p.menu(false); await p.wait(1.5); assert(!p.box(), '경기를 시작하면 알림을 치움'); p.menu(true); await p.wait(1.5); assert(!!p.box(), '메뉴로 돌아왔는데 아직이면 다시');
    d.on.load(); assert(!p.box() && p.resized === 1 && p.reloads === 0, '받아지면 알림을 치우고 자리를 다시 재게 함, 새로 고침은 없음'); await p.wait(40); assert(p.link(all[1]) === d && p.link(all[0]) === a, '그 뒤로는 안 건드림');
    const q = page({ net: () => true }), [e] = [q.style('https://x/lobby.css')]; q.script(); q.lost(e); assert(/게임 파일을 다 받지 못했어요/.test(q.text()) && q.boxes() === 1, '스크립트도 같이 빠졌으면 그 알림 하나만');
  }
  console.log('\n[6] 다 받았는데 여는 중에 오류 (TV에는 개발자 도구가 없음)');
  {
    const p = page(); p.throws(); assert(!p.box(), '받는 중에는 아직'); p.throws('둘째'); p.ready();
    assert(/여는 중에 문제가 생겼어요 Cannot read properties of undefined \(reading 'CHARS'\) \(kart\.js\?v=1:13\)/.test(p.text()), '게임이 안 열렸으면 첫 오류가 무엇인지 보여 줌'); assert(p.key('Enter') && p.reloads === 1, '확인을 누르면 새로 고침');
    const q = page(); q.throws(); q.ready(true); await q.wait(3); assert(!q.box() && !q.key('Enter'), '게임이 열렸으면 말하지 않음'); q.throws(); await q.wait(3); assert(!q.box(), '열린 뒤의 오류도');
    const r = page(); r.script(); r.throws(); r.ready(); assert(/게임 파일을 다 받지 못했어요/.test(r.text()) && r.boxes() === 1, '파일이 빠져서 난 오류면 파일 알림만');
  }
  console.log('\n[7] 느린 인터넷');
  {
    const p = page(); await p.wait(6); assert(!p.box(), '몇 초 안에 뜨면 아무 말 없음'); await p.wait(2); assert(/불러오는 중/.test(p.text()) && !p.button(), '7초가 넘으면 기다려 달라고'); p.ready(true); assert(!p.box(), '다 받으면 사라짐');
    const q = page(); q.ready(true); await q.wait(30); assert(!q.box(), '이미 다 뜬 뒤엔 안 나옴');
    const r = page(); await r.wait(8); r.script(); assert(/다 받지 못했어요/.test(r.text()) && r.boxes() === 1, '기다리다 끊기면 그 알림으로 바뀜');
    const s = page(); s.noBody(true); await s.wait(9); s.noBody(false); s.ready(true); await s.wait(60); assert(!s.box(), '몸통이 생기기 전부터 느렸어도, 다 뜬 뒤에 알림이 남지 않음');
    const t = page(); t.noBody(true); await t.wait(9); t.noBody(false); await t.wait(1); assert(/불러오는 중/.test(t.text()), '몸통이 생겼는데 아직 받는 중이면 그때 띄움'); t.ready(true); assert(!t.box(), '다 받으면 치움');
  }
  console.log('\n[8] 놀자컵으로 이어서 들어올 때');
  {
    const p = page({ hash: '#cup' }), seen = [p.wall()]; p.ready(true); for (let i = 0; i < 4; i++) { p.paint(); seen.push(p.wall()); }
    assert(/준비하는 중/.test(seen[0]) && seen[1] === seen[0] && seen[2] === seen[0] && !seen[3] && !seen[4] && !p.box(), '메뉴가 비치지 않게 가렸다가, 장면이 세 번 그려지면 치움');
    const q = page({ hash: '#cup' }); q.throws(); q.ready(); for (let i = 0; i < 3; i++) q.paint(); assert(!q.wall() && /여는 중에 문제가/.test(q.text()), '여는 중에 오류가 나도 가린 채로 남지 않음'); const r = page({ hash: '#cup' }); r.script(); assert(r.wall() && /다 받지 못했어요/.test(r.text()), '파일이 빠졌으면 그 위에 알림');
    const s = page(); assert(!s.wall(), '그냥 들어온 게임은 가리지 않음'); s.ready(true); assert(!s.raf.length, '…기다리는 일도 없음');
  }
  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
