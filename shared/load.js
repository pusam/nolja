/* ============================================================
 * 놀자 파일 받기 — 게임 파일을 다 못 받았을 때 (와이파이가 잠깐 끊긴 TV)
 *
 *  파일 하나만 빠져도 메뉴는 멀쩡해 보이는데 아무 단추도 안 눌림 → 알려 주고, 그 파일이 다시 받아지면 저절로 새로 고침
 *  받는 데 오래 걸리면 (느린 인터넷) 기다려 달라고 알려 줌
 *  <head>에서 맨 먼저 부름: 이 뒤에 부르는 스크립트·모양 파일을 지켜봄. 모양 파일이 빠졌을 수도 있어서 모양은 여기서 바로 정함
 * ============================================================ */
(function () {
  'use strict';
  const KEY = 'nolja.reload', SLOW = 7000, EVERY = 3000, MAX = 4;
  let bad = '', box = null, leaving = false;

  function show(title, text, button) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => show(title, text, button)); return; }
    hide();
    const add = (parent, tag, css, words) => { const el = document.createElement(tag); el.style.cssText = css; el.textContent = words; parent.appendChild(el); return el; };
    box = document.createElement('div'); box.className = 'load-notice'; box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;left:50%;bottom:9%;transform:translateX(-50%);z-index:99999;box-sizing:border-box;max-width:88vw;padding:24px 34px;border-radius:20px;background:#2b2440;color:#fff;text-align:center;font-family:Pretendard,"Malgun Gothic",sans-serif;line-height:1.55;word-break:keep-all;box-shadow:0 14px 44px rgba(20,12,40,.45)';
    add(box, 'div', 'font-size:28px;font-weight:800', title);
    add(box, 'div', 'margin-top:4px;font-size:22px;opacity:.86', text);
    if (button) {
      const b = add(box, 'button', 'margin-top:18px;min-height:56px;padding:10px 30px;border:0;border-radius:14px;background:#fff;color:#2b2440;font:800 22px Pretendard,"Malgun Gothic",sans-serif;cursor:pointer', button);
      b.type = 'button'; b.addEventListener('click', () => again(false));
    }
    document.body.appendChild(box);
  }
  function hide() { if (box) { box.remove(); box = null; } }

  // 저절로 새로 고친 횟수 (2분 안). 받아지는데도 자꾸 안 되면 그만: 화면이 끝없이 깜박이지 않게
  function count() { try { const r = JSON.parse(sessionStorage.getItem(KEY)); return r && Date.now() - r.t < 120000 ? r.n : 0; } catch (e) { return MAX; } }
  function again(auto) {
    if (auto) { try { sessionStorage.setItem(KEY, JSON.stringify({ n: count() + 1, t: Date.now() })); } catch (e) { return; } }
    location.reload();
  }
  function watch() {
    if (location.protocol === 'file:' || typeof fetch !== 'function' || count() >= MAX) return;
    setTimeout(() => fetch(bad, { cache: 'reload' }).then(r => { if (r.ok) again(true); else watch(); }, watch), EVERY);
  }

  window.addEventListener('error', e => {   // 파일을 못 받은 알림은 그 태그에만 와서, 내려가는 길(capture)에서 봐야 보임
    const el = e.target, url = el && (el.tagName === 'SCRIPT' ? el.src : el.tagName === 'LINK' ? el.href : '');
    if (!url || bad || leaving) return;
    bad = url;
    show('게임 파일을 다 받지 못했어요', '인터넷이 잠깐 끊겼나 봐요. 다시 이어지면 저절로 열려요.', '지금 다시 불러오기');
    watch();
  }, true);
  window.addEventListener('keydown', e => {   // 리모컨 확인 · Enter = 다시 불러오기 (다른 것은 어차피 안 눌림)
    if (!bad || !box || e.code !== 'Enter' && e.key !== 'Enter') return;
    e.preventDefault(); e.stopImmediatePropagation(); again(false);
  }, true);
  setTimeout(() => { if (document.readyState === 'loading' && !bad) show('불러오는 중이에요…', '인터넷이 조금 느린가 봐요. 잠시만 기다려 주세요.'); }, SLOW);
  document.addEventListener('DOMContentLoaded', () => { if (!bad) hide(); });
  window.addEventListener('pagehide', () => { leaving = true; }); window.addEventListener('pageshow', () => { leaving = false; });   // 다른 곳으로 가느라 그만 받은 것은 실패가 아님
})();
