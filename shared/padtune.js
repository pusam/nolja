/* ============================================================
 * 놀자 '버튼 맞추기' 창 — 방향이나 버튼이 엉뚱하게 먹는 패드를 하나씩 눌러서 맞춤 (알아내는 규칙은 shared/pads.js)
 *  게임 메뉴의 컨트롤러 상태(#slots) 아래에 버튼을 하나 붙임. 패드가 있을 때만 보임
 *  - open()   창 열기 · layer  couch.js 화면 목록에 넣을 것 (맞추는 동안 패드 입력이 메뉴를 안 움직이게)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja, P = N && N.pads;
  if (!P || typeof document === 'undefined') return;
  const slots = document.getElementById('slots');
  const row = document.createElement('div');
  row.className = 'pad-tune-row'; row.hidden = true;
  row.innerHTML = '<button type="button" class="text-button" id="btnTune">패드 버튼 맞추기</button><span class="small">방향이나 버튼이 엉뚱하게 먹을 때</span>';
  if (slots) slots.after(row);
  const box = document.createElement('dialog');
  box.id = 'padTune'; box.className = 'guide-dialog pad-tune'; box.setAttribute('aria-labelledby', 'padTuneTitle');
  box.innerHTML = `<div class="dialog-heading"><div><p class="eyebrow">CONTROLLER SETUP</p><h2 id="padTuneTitle">버튼 맞추기</h2></div><button type="button" class="close-button" data-act="close" aria-label="버튼 맞추기 닫기">×</button></div>
    <p class="tune-who" id="tuneWho"></p>
    <div class="tune-step" role="status" aria-live="polite"><strong id="tuneSay"></strong><span id="tuneSub"></span></div>
    <div class="tune-bar" aria-hidden="true"><i id="tuneBar"></i></div>
    <div class="row modal-actions"><button type="button" data-act="skip">이 버튼은 건너뛰기</button><button type="button" data-act="reset">처음 배치로 되돌리기</button></div>`;
  document.body.appendChild(box);
  const $ = id => box.querySelector('#' + id), act = k => box.querySelector(`[data-act="${k}"]`);
  const QUIET = 25;   // 이만큼(초) 아무것도 안 누르면 저절로 닫힘 (패드만 들고 잘못 열었을 때)
  const clock = () => performance.now() / 1000;
  let t = null, timer = 0, quietAt = 0, sign = '', signAt = 0;
  const look = () => { const s = P.rawSign(); if (s !== sign) { sign = s; signAt = clock(); } };   // 마지막으로 누르거나 뗀 때
  function show() {
    const all = P.TUNE_STEPS, s = all[t.i];
    $('tuneWho').textContent = t.gp ? `${t.name} · ${Math.min(t.i + 1, all.length)} / ${all.length}` : '';
    $('tuneSay').textContent = t.done ? '다 맞췄어요!' : t.lost ? '패드가 안 보여요' : t.i < 0 ? '맞출 패드의 버튼을 아무거나 눌러 주세요' : s.say;
    $('tuneSub').textContent = t.done ? '이 기기에 저장했어요. 다음부터는 그대로 쓰면 돼요.' : t.note || (t.i < 0 ? '여러 개면 하나씩 맞춰요. 그만두려면 잠시 가만히 두세요.' : s.sub + (s.skip ? ' · 없으면 확인 버튼을 한 번 더' : ''));
    $('tuneBar').style.width = Math.round(Math.max(0, t.i) / all.length * 100) + '%';
    act('skip').hidden = t.done || !s || !s.skip;
    act('reset').hidden = !t.gp;
  }
  function tick() {
    const was = !!t.lost;
    if (P.stepTune(t) || was !== !!t.lost) { quietAt = clock(); show(); }
    look();
    if (!t.done && clock() - Math.max(quietAt, signAt) > QUIET) { box.close(); return; }
    if (t.done) { clearInterval(timer); setTimeout(() => { if (box.open && t && t.done) box.close(); }, 1600); }
  }
  function open() {
    t = P.startTune(); quietAt = clock(); clearInterval(timer); timer = setInterval(tick, 30);
    show(); if (!box.open) box.showModal();
  }
  box.addEventListener('close', () => { clearInterval(timer); t = null; });
  box.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'close') box.close();
    else if (b.dataset.act === 'skip') { if (P.stepTune(t, true)) show(); if (t.done) tick(); }
    else if (t.gp) { P.resetTune(t.gp); box.close(); if (N.couch) N.couch.toast('처음 배치로 되돌렸어요'); }
  });
  row.querySelector('button').addEventListener('click', open);
  N.padtune = { open, layer: { el: box, on: () => box.open, dialog: true, wait: () => true },
    sync: n => { row.hidden = !n; } };   // n: 지금 잡힌 패드 수
})();
