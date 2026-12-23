// 큰 글자 테스트: TV에서 저절로 · PC에서 켜고 끄기 · 화면 크기마다 같은 비율 · 키운 칸의 진짜 자리 (shared/screen.js)
//  실행: node tools/test_screen.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'shared/screen.js'), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const TV = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) AppleWebKit/537.36 (KHTML, like Gecko) 120.0.6099.5/9.0 TV Safari/537.36', PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

// 브라우저 하나 흉내: saved = 저장된 값(글자 그대로), blocked = 저장이 막힘
function page({ ua = PC, w = 1920, h = 1080, saved, blocked = false } = {}) {
  const E = { store: saved === undefined ? {} : { 'nolja.far': saved }, win: {}, doc: {}, cls: new Set(), vars: {}, resized: 0 };
  const no = () => { throw new Error('막힘'); };
  const el = type => { const e = { type, checked: false, attrs: {}, cls: new Set(), seen: 0, setAttribute(k, v) { e.attrs[k] = v; }, scrollIntoView() { e.seen++; }, closest: s => (s === 'button[data-far]' && type === 'button' ? e : null), matches: s => s === 'input[data-far]' && type === 'checkbox' }; e.classList = { toggle: (c, on) => (on ? e.cls.add(c) : e.cls.delete(c)) }; return e; };
  E.box = el('checkbox'); E.button = el('button');
  const sb = { console, Math, String, navigator: { userAgent: ua }, innerWidth: w, innerHeight: h, Event: class { constructor(t) { this.type = t; } },
    localStorage: blocked ? { getItem: no, setItem: no } : { getItem: k => (k in E.store ? E.store[k] : null), setItem: (k, v) => { E.store[k] = String(v); } },
    addEventListener: (t, f) => { (E.win[t] = E.win[t] || []).push(f); }, dispatchEvent: e => { E.resized++; for (const f of E.win[e.type] || []) f(e); },
    getComputedStyle: e => ({ zoom: e.zoom || '1' }),
    document: { documentElement: { classList: { toggle: (c, on) => (on ? E.cls.add(c) : E.cls.delete(c)) }, style: { setProperty: (k, v) => { E.vars[k] = v; }, removeProperty: k => { delete E.vars[k]; } } },
      addEventListener: (t, f) => { (E.doc[t] = E.doc[t] || []).push(f); }, querySelectorAll: s => (s === '[data-far]' ? [E.box, E.button] : []) } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(code, sb);
  E.S = sb.Nolja.screen; E.far = () => E.cls.has('far'); E.snug = () => E.cls.has('snug'); E.k = () => +E.vars['--far'];
  E.fire = (t, target) => { for (const f of E.doc[t] || []) f({ target }); };
  E.size = (a, b) => { sb.innerWidth = a; sb.innerHeight = b; for (const f of E.win.resize) f({}); };
  E.fire('DOMContentLoaded');
  return E;
}

console.log('\n[1] 언제 켜지나');
{
  const t = page({ ua: TV }), p = page();
  assert(t.S.tv && t.far() && t.k() === 1.3, 'TV 브라우저면 저절로 (1080p에서 1.3배)');
  assert(!p.S.tv && !p.far() && !p.snug() && !('--far' in p.vars), 'PC는 꺼진 채로');
  assert(page({ saved: 'true' }).far() && !page({ ua: TV, saved: 'false' }).far(), '한 번 고르면 그대로 기억 (PC에서 켬 · TV에서 끔)');
  assert(page({ ua: TV, blocked: true }).far() && !page({ blocked: true }).far(), '저장이 막힌 브라우저에서도 탈 없음');
  const tvs = [TV, 'Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/94', 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K VH2)', 'Mozilla/5.0 (Linux; Android 11; AFTKA)', 'HbbTV/1.5.1 (+DRM; LGE;)'], others = [PC, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 'Mozilla/5.0 (Linux; Android 14; SM-S921N) Chrome/143 Mobile', 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', 'Mozilla/5.0 (X11; CrOS x86_64) Chrome/143'];
  assert(tvs.every(ua => page({ ua }).S.tv) && others.every(ua => !page({ ua }).S.tv), '삼성·LG·소니·파이어TV는 TV, 컴퓨터·휴대폰·태블릿은 아님');
}
console.log('\n[2] 화면 크기');
{
  const k = (w, h) => page({ ua: TV, w, h }).k(), t2 = page({ ua: TV });
  assert(k(3840, 2160) === 2.6 && k(1280, 720) === 0.867, '4K도 720p도 같은 비율 (2.6 · 0.867배)');
  assert(k(1920, 950) === 1.25 && k(2560, 1080) < 1.43, '낮거나 옆으로 긴 창은 높이에 맞춤');
  const p = page({ saved: 'true', w: 800, h: 700 });
  assert(!p.far() && p.S.on(), '좁은 창에선 켜 두었어도 쉼');
  p.size(1920, 1080); assert(p.far() && p.k() === 1.3, '창을 키우면 다시 커짐'); p.size(1000, 400); assert(!p.far() && !('--far' in p.vars), '낮은 창도 쉼');
  const n = page({ w: 1366, h: 650 }), at = (w, h) => { n.size(w, h); return n.snug() && !n.far() && n.k() > 0; };
  assert(n.snug() && !n.far() && n.k() === 0.855, '노트북 창에선 꺼져 있어도 캐릭터 고르기만 맞춤 배치 (글자는 안 키움)');
  assert(at(1536, 730) && at(1280, 890) && !at(1920, 950) && !at(1600, 1000) && !at(820, 1180) && !at(800, 360) && !('--far' in n.vars), '낮거나 좁은 창에서만, 넉넉한 창과 휴대폰은 그대로');
  assert(t2.far() && t2.snug(), '큰 글자를 켜면 고르기도 같은 배치');
}
console.log('\n[3] 켜고 끄는 칸');
{
  const p = page();
  assert(!p.box.checked && p.button.attrs['aria-pressed'] === 'false', '처음엔 꺼짐으로 보임');
  p.box.checked = true; p.fire('change', p.box);
  assert(p.far() && p.store['nolja.far'] === 'true' && p.button.cls.has('on') && p.button.attrs['aria-pressed'] === 'true', '설정에서 켜면 바로 커지고 저장, 다른 단추도 켜짐으로');
  assert(p.resized === 1 && p.box.seen === 1, '게임 화면도 새 자리에 맞추고, 누른 칸이 밀려나면 다시 보여 줌');
  p.fire('click', p.button);
  assert(!p.far() && p.store['nolja.far'] === 'false' && !p.box.checked && !p.button.cls.has('on'), '단추를 누르면 도로 꺼짐');
  p.fire('click', { closest: () => null }); p.fire('change', { matches: () => false }); p.fire('click', {});
  assert(!p.far() && p.resized === 2, '다른 곳을 누른 건 상관없음');
  const back = persisted => { for (const f of p.win.pageshow) f({ persisted }); };
  p.store['nolja.far'] = 'true'; back(false); assert(!p.far(), '새로 연 화면은 그대로'); back(true);
  assert(p.far() && p.box.checked && p.button.cls.has('on') && p.resized === 3, '게임에서 바꾸고 뒤로 가기로 되살아난 화면은 바뀐 대로'); back(true); assert(p.resized === 3, '안 바뀌었으면 아무것도 안 함');
}
console.log('\n[4] 키운 칸의 진짜 자리');
{
  const S = page({ ua: TV }).S, r = { left: 10, top: 20, right: 110, bottom: 70, width: 100, height: 50 };
  const top = { nodeType: 1, zoom: '1', parentElement: null }, mid = { nodeType: 1, zoom: '1.3', parentElement: top }, el = { nodeType: 1, zoom: '1', parentElement: mid, getBoundingClientRect: () => r };
  const q = S.rect(el);
  assert(Math.abs(q.top - 26) < 1e-9 && Math.abs(q.bottom - 91) < 1e-9 && Math.abs(q.width - 130) < 1e-9, '옛 크롬(TV): 키우기 전 자리로 알려 주니 배율을 곱함');
  assert(S.rect({ ...el, currentCSSZoom: 1.3 }) === r, '새 크롬(PC): 이미 진짜 자리라 그대로');
  assert(S.rect({ ...el, parentElement: top }) === r, '안 키운 칸은 그대로');
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
