/* ============================================================
 * 놀자 화면 — 큰 글자(거실 TV처럼 멀리서 볼 때 글자와 단추를 크게) · 전체화면 이어가기
 *
 *  TV 브라우저면 저절로 켜지고, PC를 TV에 연결해 쓸 때는 '큰 글자'를 눌러 켬 (저장: far · 홈과 모든 게임이 같이 씀)
 *  켜지면 <html class="far" style="--far: 배율">. 모양은 shared/far.css
 *    배율: 화면을 늘 같은 칸 수(가로 W · 세로 H)로 보고 그만큼 키움 → 어떤 해상도의 TV든 같은 그림 (1080p 1.3 · 4K 2.6)
 *    창이 좁거나 낮으면 (휴대폰 · 작은 창) 켜 두었어도 쉼
 *  꺼져 있어도 창이 낮거나 좁으면 (노트북 · 눕힌 태블릿) <html class="snug">: 캐릭터 고르기만 같은 배치로 → 16명이 스크롤 없이 다 보이고 몬스터가 설 자리가 남음
 *  화면이 그려지기 전에 정해야 글자가 튀지 않아서 <head>에서 부름
 *
 *  tv          TV 브라우저인가 (삼성 · LG 등) · on() 켜 두었나 · set(켤까)
 *  rect(칸)    화면에서의 진짜 자리: 크롬 127까지는 zoom으로 키운 칸의 자리를 키우기 전 크기로 알려 줌 (TV 브라우저는 거의 다 여기)
 *  [data-far]  누르면 켜고 끄는 단추 · 체크 칸
 *
 *  full()      전체화면 켜고 끄기 · keys 전체화면에서 브라우저 대신 게임이 받을 키 (카트의 Ctrl+W 같은 것. Escape를 넣으면 길게 눌러야 전체화면이 풀림)
 *  lost()      켜 둔 전체화면이 페이지를 옮기며 풀린 채인가 · leave(true) 곧 다른 페이지로 감 (그 사이에 다시 켜지 않게) · leave(false) 안 감
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {}, KEY = 'nolja.far', W = 1477, H = 760, root = document.documentElement;
  const UA = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const S = N.screen = { tv: /SMART-?TV|Tizen|Web0S|webOS|HbbTV|BRAVIA|GoogleTV|Android TV|\bAFT[A-Z]/i.test(UA) };

  let want = S.tv;
  const read = () => { try { const v = localStorage.getItem(KEY); if (v !== null) want = v === 'true'; } catch (e) { /* 저장이 막힌 환경 */ } };
  read();

  function fit() {
    const w = window.innerWidth, h = window.innerHeight, roomy = w >= 960 && h >= 500, snug = roomy && (want || h <= 850 || w < 1300);
    root.classList.toggle('far', want && roomy); root.classList.toggle('snug', snug);
    if (snug) root.style.setProperty('--far', String(Math.round(Math.min(w / W, h / H) * 1000) / 1000)); else root.style.removeProperty('--far');
  }
  function paint() {
    for (const el of document.querySelectorAll('[data-far]')) { if (el.type === 'checkbox') el.checked = want; else { el.classList.toggle('on', want); el.setAttribute('aria-pressed', String(want)); } }
  }
  S.on = () => want;
  S.set = function (v) {
    want = !!v;
    try { localStorage.setItem(KEY, String(want)); } catch (e) { /* 저장이 막힌 환경 */ }
    fit(); paint();
    window.dispatchEvent(new Event('resize'));   // 게임 화면도 바뀐 자리에 맞춤
  };
  S.rect = function (el) {
    const r = el.getBoundingClientRect();
    if ('currentCSSZoom' in el) return r;
    let z = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) z *= parseFloat(getComputedStyle(e).zoom) || 1;
    return z === 1 ? r : { left: r.left * z, top: r.top * z, right: r.right * z, bottom: r.bottom * z, width: r.width * z, height: r.height * z };
  };

  fit();
  window.addEventListener('resize', fit);   // 게임보다 먼저 붙어서, 게임이 자리를 잴 때는 이미 새 크기
  document.addEventListener('DOMContentLoaded', paint);
  // 뒤로 가기로 돌아온 화면은 브라우저가 떠날 때 모습 그대로 되살리기도 함 (다시 안 읽음) → 그 사이 게임에서 바꾼 것을 따라감
  window.addEventListener('pageshow', e => { const was = want; if (e.persisted) read(); if (want !== was) { fit(); paint(); window.dispatchEvent(new Event('resize')); } });
  const flip = (el, v) => { S.set(v); el.scrollIntoView({ block: 'nearest' }); };   // 글자가 커지면 아래쪽 칸은 밀려나므로 누른 자리를 다시 보이게
  document.addEventListener('change', e => { const el = e.target; if (el && el.matches && el.matches('input[data-far]')) flip(el, el.checked); });
  document.addEventListener('click', e => { const el = e.target && e.target.closest && e.target.closest('button[data-far]'); if (el) flip(el, !want); });

  // ---------- 전체화면 ----------
  //  페이지를 옮기면(홈 ↔ 게임) 브라우저가 전체화면을 풀어 버림 → 켠 채로 옮겨 왔으면 첫 누름에 다시 켬. 스스로 끄면(Esc · F · 단추) 그때부터는 안 켬
  //  브라우저는 사람이 누른 뒤 몇 초 안에만 허락함: 키보드 · 마우스 · 리모컨 · 게임패드 버튼. '조이콘 연결'로 붙인 조이콘은 안 쳐 줘서 shared/couch.js가 F11을 알려 줌
  const FULL = 'nolja.full', full = () => !!document.fullscreenElement, ms = () => performance.now(), active = () => { const u = navigator.userActivation; return !!u && u.isActive; };
  let keep = false, goneAt = -9e9, autoAt = -9e9, heldAt = 0, tries = 0, timer = 0, offT = 0;
  const kept = () => { try { keep = sessionStorage.getItem(FULL) === '1'; } catch (e) { /* 저장이 막힌 환경 */ } };
  const mark = v => { keep = v; try { if (v) sessionStorage.setItem(FULL, '1'); else sessionStorage.removeItem(FULL); } catch (e) { /* 저장이 막힌 환경 */ } };
  const leaving = () => ms() - goneAt < 5000;
  const enter = async () => { await root.requestFullscreen(); const K = navigator.keyboard; if (S.keys && K && K.lock) K.lock(S.keys).catch(() => {}); };
  S.keys = null;
  S.leave = (go = true) => { goneAt = go ? ms() : -9e9; };
  S.lost = () => keep && !full() && !leaving() && !active();
  S.full = async function () {
    if (full()) { if (ms() - autoAt > 1000) mark(false), Promise.resolve(document.exitFullscreen()).catch(() => {}); return; }   // 단추를 천천히 누르는 사이에 저절로 다시 켜졌으면 그대로 둠
    try { await enter(); } catch (e) { if (N.couch) N.couch.toast(!root.requestFullscreen ? '이 브라우저에서는 전체화면을 켤 수 없어요' : S.tv ? '전체화면은 리모컨으로 눌러 켜 주세요' : '전체화면은 키보드 F를 눌러 켜 주세요', 6000); }
  };
  function look() {
    if (!keep || full() || tries > 2) { clearInterval(timer); return; }
    if (leaving() || document.hidden || !active()) { heldAt = 0; return; }
    if (!heldAt) heldAt = ms(); else if (ms() - heldAt > 250) { heldAt = 0; tries++; autoAt = ms(); enter().catch(() => {}); }   // 누른 것이 다른 페이지로 가는 칸이면 그 사이에 떠남
  }
  const watch = () => { if (!keep || full()) return; tries = heldAt = 0; clearInterval(timer); timer = setInterval(look, 100); };
  document.addEventListener('fullscreenchange', () => {
    clearTimeout(offT);
    if (full()) mark(true); else offT = setTimeout(() => { if (!full() && !leaving()) mark(false); else watch(); }, 400);   // 떠나는 중에 풀린 것은 스스로 끈 것이 아님
  });
  for (const type of ['beforeunload', 'pagehide']) window.addEventListener(type, S.leave);
  window.addEventListener('pageshow', e => { if (e.persisted) { kept(); goneAt = ms() - 4000; watch(); } });
  kept(); watch();
})();
