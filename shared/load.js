/* ============================================================
 * 놀자 파일 받기 — 게임 파일을 다 못 받았을 때 (와이파이가 잠깐 끊긴 TV)
 *
 *  - 스크립트가 빠지면 메뉴는 멀쩡해 보이는데 아무 단추도 안 눌림 → 알려 주고, 그 파일이 다시 받아지면 저절로 새로 고침
 *  - 없어도 되는 스크립트만 빠졌으면 게임은 그대로 됨 → 확인 키도 경기도 안 건드리고, 메뉴에 있을 때만 새로 고침
 *    (페이지의 맨 끝 스크립트까지 돌면 Nolja.ready = true)
 *  - 모양 파일(css)이 빠지면 새로 고치지 않고 그 파일만 다시 받아 붙임
 *  - 다 받았는데도 여는 중에 오류가 나서 안 열리면 무슨 오류인지 화면에 보여 줌 (TV에는 개발자 도구가 없어서)
 *  - 받는 데 오래 걸리면 (느린 인터넷) 기다려 달라고 알려 줌
 *  - 놀자컵으로 이어서 들어오면 (주소 끝 #cup) 메뉴가 비쳤다 사라지지 않게, 고르기 화면이 그려질 때까지 '준비하는 중'으로 가림 (모양은 couch.css)
 *  <head>에서 맨 먼저 부름: 이 뒤에 부르는 스크립트·모양 파일을 지켜봄. 모양 파일이 빠졌을 수도 있어서 모양은 여기서 바로 정함
 * ============================================================ */
(function () {
  'use strict';
  const KEY = 'nolja.reload', SLOW = 7000, EVERY = 3000, MAX = 4;
  const SAY = {
    bad: ['게임 파일을 다 받지 못했어요', '인터넷이 잠깐 끊겼나 봐요. 다시 이어지면 저절로 열려요.', '지금 다시 불러오기'],
    look: ['화면 모양을 다 받지 못했어요', '인터넷이 이어지면 저절로 고쳐져요.'],
    slow: ['불러오는 중이에요…', '인터넷이 조금 느린가 봐요. 잠시만 기다려 주세요.'],
    broken: ['게임을 여는 중에 문제가 생겼어요', '', '다시 불러오기'],
  };
  const looks = new Map();   // 아직 못 받은 모양 파일 → 몇 번 받아 봤나
  let bad = '', threw = '', slow = false, box = null, shown = '', aside = false, leaving = false, tending = false, asking = false, fails = 0;

  const works = () => !!(window.Nolja && window.Nolja.ready);
  // 새로 고치거나 알림을 띄워도 되는 때: 아무것도 안 되는 페이지거나, 경기 중·캐릭터 고르는 중이 아님
  const idle = () => { const menu = document.getElementById('menu'); return !works() || !menu || !menu.classList.contains('hidden'); };

  function refresh() {   // 지금 띄울 알림 하나 (같으면 그대로)
    const loading = document.readyState === 'loading';
    const want = slow && loading && !bad ? 'slow' : bad && idle() ? 'bad' : threw && !works() && !loading ? 'broken' : looks.size && idle() ? 'look' : '';
    if (want === shown && (!want || aside === works())) return;
    if (want && !document.body) { setTimeout(refresh, 300); return; }   // 몸통이 아직이면 조금 뒤에 다시 (그 사이에 다 받아지면 안 띄움)
    if (box) { box.remove(); box = null; }
    shown = want; aside = works(); if (want) show(SAY[want][0], want === 'broken' ? threw : SAY[want][1], SAY[want][2]);
  }
  function show(title, text, button) {   // 아무것도 안 되는 페이지면 가운데 아래, 게임이 되면 시작 단추를 안 가리게 왼쪽 아래 (맨 위는 couch.js 알림 자리)
    const add = (parent, tag, css, words) => { const el = document.createElement(tag); el.style.cssText = css; el.textContent = words; parent.appendChild(el); return el; };
    box = document.createElement('div'); box.className = 'load-notice'; box.setAttribute('role', 'alert');
    box.style.cssText = `position:fixed;${aside ? 'left:3%;bottom:4%' : 'left:50%;bottom:9%;transform:translateX(-50%)'};z-index:99999;box-sizing:border-box;max-width:88vw;padding:24px 34px;border-radius:20px;background:#2b2440;color:#fff;text-align:center;font-family:Pretendard,"Malgun Gothic",sans-serif;line-height:1.55;word-break:keep-all;box-shadow:0 14px 44px rgba(20,12,40,.45)${button ? '' : ';pointer-events:none'}`;
    add(box, 'div', 'font-size:28px;font-weight:800', title);
    box.line = add(box, 'div', 'margin-top:4px;font-size:22px;opacity:.86', text);
    if (button) {
      const b = add(box, 'button', 'margin-top:18px;min-height:56px;padding:10px 30px;border:0;border-radius:14px;background:#fff;color:#2b2440;font:800 22px Pretendard,"Malgun Gothic",sans-serif;cursor:pointer', button);
      b.type = 'button'; b.addEventListener('click', retry);
    }
    document.body.appendChild(box);
  }
  function tend() {   // 빠진 파일이 있는 동안: 경기를 시작하면 알림을 치우고, 메뉴로 돌아오면 다시
    refresh();
    if (bad || looks.size) setTimeout(tend, 1000); else tending = false;
  }
  function missed() { if (!tending) { tending = true; tend(); } else refresh(); }

  // ---------- 스크립트: 다시 받아지면 새로 고침 ----------
  const canAsk = () => location.protocol !== 'file:' && typeof fetch === 'function';
  // 저절로 새로 고친 횟수 (2분 안). 받아지는데도 자꾸 안 되면 뜸하게: 화면이 계속 깜박이지 않게
  function count() { try { const r = JSON.parse(sessionStorage.getItem(KEY)); return r && Date.now() - r.t < 120000 ? r.n : 0; } catch (e) { return MAX; } }
  function again() {
    try { sessionStorage.setItem(KEY, JSON.stringify({ n: count() + 1, t: Date.now() })); } catch (e) { return; }
    location.reload();
  }
  // 이 페이지의 스크립트를 모두 끝까지 받아 봄. 약한 와이파이에서는 머리말만 오고 몸통에서 또 끊겨서, 머리말만 보고 새로 고치면 헛수고가 됨
  //  받은 것은 브라우저가 간직하므로 새로 고친 다음에는 거의 안 받아도 됨. 빠졌던 파일은 꼭 있어야 하고, 나머지는 서버에 없는 것(404)이면 넘어감
  function gather() {
    const urls = new Set([bad]), stop = typeof AbortController === 'function' ? new AbortController() : null;
    for (const s of document.scripts || []) if (s.src && s.src.startsWith(location.origin + '/')) urls.add(s.src);
    if (stop) setTimeout(() => stop.abort(), 60000);   // 대답 없이 매달려 있으면 그만두고 다시
    const take = url => fetch(url, { cache: url === bad ? 'reload' : 'default', signal: stop ? stop.signal : undefined }).then(r => r.blob().then(() => r.ok || url !== bad)).catch(() => false);
    return Promise.all([...urls].map(take)).then(all => all.every(Boolean));
  }
  function watch() {
    if (!canAsk()) return;
    const tired = count() >= MAX;   // 벌써 여러 번 새로 고쳤으면 뜸하게. 게임이 되는 중이면(없어도 되는 파일만 빠짐) 2분이 지나 다시 셀 때까지 안 건드림
    setTimeout(() => {
      if (!idle() || (tired && works())) { watch(); return; }
      gather().then(ok => { if (ok && idle()) again(); else watch(); });
    }, tired ? 30000 : EVERY);
  }
  // 손으로 다시: 인터넷이 아직이면 브라우저의 '연결할 수 없음' 화면으로 가 버리지 않게, 이어졌는지 먼저 봄. 세 번 안 되면 그냥 새로 고침
  function retry() {
    if (asking) return;
    if (!bad || !canAsk() || fails >= 3) { location.reload(); return; }
    asking = true; say('확인하는 중이에요…');
    let done = false; const no = () => { if (done) return; done = true; asking = false; fails++; say('아직 인터넷이 안 돼요. 다시 이어지면 저절로 열려요.'); };
    fetch(bad, { cache: 'reload' }).then(() => { if (!done) { done = true; location.reload(); } }, no); setTimeout(no, 6000);
  }
  const say = text => { if (box && shown === 'bad') box.line.textContent = text; };

  // ---------- 모양 파일: 그 파일만 다시 붙임 ----------
  function restyle(el) {
    const url = el.href, n = (looks.get(url) || 0) + 1; looks.set(url, n);
    if (location.protocol === 'file:') return;
    setTimeout(() => {
      const next = el.cloneNode(), head = el.parentNode; if (!head) return;
      next.addEventListener('load', () => { looks.delete(url); refresh(); window.dispatchEvent(new Event('resize')); });   // 자리를 다시 재게
      head.insertBefore(next, el); head.removeChild(el);   // 같은 자리에: 모양 파일은 뒤의 것이 앞의 것을 덮음
    }, n > 10 ? 30000 : EVERY);
  }

  window.addEventListener('error', e => {   // 파일을 못 받은 알림은 그 태그에만 와서, 내려가는 길(capture)에서 봐야 보임
    const el = e.target; if (leaving) return;
    if (e.message && !threw && !works()) { threw = `${e.message} (${String(e.filename || '').split('/').pop()}:${e.lineno})`; return; }   // 파일이 아니라 코드 오류. 띄우는 건 다 받은 뒤에
    if (!el) return;
    if (el.tagName === 'LINK' && el.rel === 'stylesheet') { restyle(el); missed(); }
    else if (el.tagName === 'SCRIPT' && el.src && !bad) { bad = el.src; missed(); watch(); }
  }, true);
  window.addEventListener('keydown', e => {   // 아무 단추도 안 눌리는 페이지에서는 리모컨 확인 · Enter = 다시 불러오기
    if (shown !== 'bad' && shown !== 'broken' || works() || e.code !== 'Enter' && e.key !== 'Enter') return;
    e.preventDefault(); e.stopImmediatePropagation(); retry();
  }, true);
  // 놀자컵: 스크립트가 다 돌고 장면이 세 번 그려진 뒤에 치움 (야구는 두 번째에 구장을 세움). 파일이 빠졌을 때의 알림은 이 위에 뜸
  const root = document.documentElement;
  if (/^#cup/.test(location.hash) && root) {
    root.setAttribute('data-wait', '경기장을 준비하는 중이에요…');
    const after = n => requestAnimationFrame(() => { if (n > 1) after(n - 1); else root.removeAttribute('data-wait'); });
    document.addEventListener('DOMContentLoaded', () => after(3));
  }
  setTimeout(() => { slow = true; refresh(); }, SLOW);
  document.addEventListener('DOMContentLoaded', refresh);
  window.addEventListener('pagehide', () => { leaving = true; }); window.addEventListener('pageshow', () => { leaving = false; });   // 다른 곳으로 가느라 그만 받은 것은 실패가 아님
})();
