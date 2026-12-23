/* ============================================================
 * 놀자 큰 글자 — 거실 TV처럼 멀리서 보는 화면에서 글자와 단추를 크게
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
})();
