/* Layout and accessible controls around the sports day; rules stay in rules.js, play in field.js. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const menu = $('menu'), stage = $('fieldStage'), preview = $('fieldPreview');
  const guide = $('guideDialog'), game = window.__FD;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previewPaused = motion.matches;
  const setup = menu.querySelector('.match-setup');
  const setupFields = document.createElement('div');
  setupFields.className = 'setup-fields';
  setupFields.setAttribute('role', 'group');
  setupFields.setAttribute('aria-label', '운동회 옵션');
  setup.querySelectorAll(':scope > .setup-group').forEach(group => setupFields.appendChild(group));
  setup.querySelector('.start-area').before(setupFields);
  setup.id = 'matchSetup';
  const setupJump = document.createElement('button');
  setupJump.type = 'button';
  setupJump.className = 'setup-jump';
  setupJump.setAttribute('aria-controls', setup.id);
  setupJump.innerHTML = '게임 설정하고 시작하기 <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg>';
  setupJump.addEventListener('click', () => {
    $('setupTitle').tabIndex = -1;
    $('setupTitle').focus({ preventScroll: true });
    setup.scrollIntoView({ behavior: motion.matches ? 'auto' : 'smooth', block: 'start' });
  });
  menu.querySelector('.page-heading').after(setupJump);
  const toolbar = document.createElement('div');
  toolbar.className = 'game-toolbar field-toolbar';
  toolbar.hidden = true;
  toolbar.innerHTML = '<button type="button" id="btnGamePause">일시정지 <kbd>Esc</kbd></button><button type="button" id="btnGameFull" aria-label="게임 전체화면">전체화면</button>';
  document.body.appendChild(toolbar);
  const OPTION_BUTTONS = '#modeRow button, #lvRow button, #playRow button, #qRow button';
  function updatePreviewButton() {
    $('btnPreview').textContent = previewPaused ? '▷' : 'Ⅱ';
    $('btnPreview').setAttribute('aria-pressed', String(previewPaused));
    $('btnPreview').setAttribute('aria-label', previewPaused ? '시범 종목 재생' : '시범 종목 일시정지');
  }
  function syncLayout() {
    const inMenu = !menu.classList.contains('hidden');
    if (!inMenu && guide.open) guide.close();   // a controller button can leave the menu while the guide is open
    const parent = inMenu ? preview : document.body;
    if (stage.parentElement !== parent) parent.prepend(stage);
    game.setDemoPaused(inMenu && previewPaused);
    toolbar.hidden = inMenu || game.game.demo || !$('select').classList.contains('hidden') || !$('pause').classList.contains('hidden') || !$('result').classList.contains('hidden');
    document.querySelectorAll(OPTION_BUTTONS).forEach(button => { button.setAttribute('aria-pressed', String(button.classList.contains('on'))); });
    $('select').classList.toggle('solo', $('selc1').classList.contains('hidden'));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  $('btnPreview').addEventListener('click', () => {
    previewPaused = !previewPaused;
    game.setDemoPaused(previewPaused);
    updatePreviewButton();
  });
  motion.addEventListener('change', event => {
    previewPaused = event.matches;
    if (!menu.classList.contains('hidden')) game.setDemoPaused(previewPaused);
    updatePreviewButton();
  });
  // Opened with the mouse: drop focus on close so Enter starts the game instead of reopening the guide.
  let guideByMouse = false;
  $('btnGuide').addEventListener('click', event => { guideByMouse = event.detail > 0; guide.showModal(); });
  guide.addEventListener('close', () => { if (guideByMouse) $('btnGuide').blur(); });
  $('btnGuideClose').addEventListener('click', () => guide.close());
  guide.addEventListener('click', event => { if (event.target === guide) { const r = window.Nolja.screen.rect(guide); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) guide.close(); } });
  // Let native controls keep only the keys they actually use; everything else (Enter to start, F, running keys) reaches the game.
  window.addEventListener('keydown', event => {
    if (guide.open) { event.stopImmediatePropagation(); return; }
    const el = event.target instanceof Element ? event.target.closest('button, a, input, summary, select, textarea') : null;
    if (!el) return;
    const activate = event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space';
    if (el.matches('textarea, select, input:not([type=checkbox]):not([type=range])')) { if (event.code !== 'Escape') event.stopImmediatePropagation(); }
    else if (el.matches('input[type=checkbox]')) { if (event.code === 'Space') event.stopImmediatePropagation(); }
    else if (el.matches('input[type=range]')) { if (event.code.startsWith('Arrow') || event.code === 'Home' || event.code === 'End' || event.code.startsWith('Page')) event.stopImmediatePropagation(); }
    else if (activate) event.stopImmediatePropagation();
  }, true);
  $('btnGamePause').addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })));
  $('btnGameFull').addEventListener('click', () => $('btnFull').click());
  const layoutObserver = new MutationObserver(syncLayout);
  [menu, $('select'), $('pause'), $('result'), $('selc1')].forEach(element => layoutObserver.observe(element, { attributes: true, attributeFilter: ['class'] }));
  document.querySelectorAll(OPTION_BUTTONS).forEach(button => button.addEventListener('click', syncLayout));
  new ResizeObserver(() => window.dispatchEvent(new Event('resize'))).observe(preview);
  const joycon = window.Nolja.joycon, pads = window.Nolja.pads, padtune = window.Nolja.padtune;
  const updateSlots = joycon.handlers.change;
  let shownCount = 0;
  function updateConnection() {
    const live = pads.live().length, count = joycon.list.length + live;
    $('connectionStatus').textContent = pads.status(`조이콘 ${count}개 연결됨 · 세로로 쥐고 흔들어 보세요. 메뉴는 스틱으로 골라요.`, '키보드만으로도 바로 할 수 있어요.');
    if (padtune) padtune.sync(live);
    $('connectionStatus').closest('.connection-card').classList.toggle('is-connected', count > 0);
    if (count > shownCount) $('controllerDetails').open = true;   // 새로 붙었을 때만 펼침 (배터리가 바뀔 때마다 펼치지 않게)
    shownCount = count;
  }
  const pickLine = $('select').querySelector('.selection-subtitle'), usualPick = pickLine.textContent;
  const refresh = () => { if (updateSlots) updateSlots(); updateConnection(); pickLine.textContent = pads.pickText(usualPick); if (game.game.paused) game.renderPauseKeys(); };
  joycon.on('change', refresh); pads.on('change', refresh);
  const playing = pads.busy = () => !game.game.demo && $('select').classList.contains('hidden');   // 경기 중엔 합쳐진 조이콘 나누기를 바꾸지 않음
  if (pads.tv && !joycon.supported) {   // TV 브라우저: 조이콘 연결 버튼 대신 TV에 패드를 붙이는 법
    $('btnConnect').classList.add('hidden'); $('controllerTitle').textContent = '패드만 있으면 TV에서 바로';
    $('controllerDetails').querySelector('.small').textContent = pads.tvHelp('달리기는 L과 R을 번갈아 누르고, 나머지 종목은 아무 버튼이나 때를 맞춰 누르면 돼요. 숟가락 달리기는 스틱으로 기울이고, 서두를 땐 R을 누르고 있어요.');
  }
  const showWarning = () => { if (!$('hidWarn').classList.contains('hidden')) $('controllerDetails').open = true; };
  new MutationObserver(showWarning).observe($('hidWarn'), { attributes: true, childList: true, characterData: true, subtree: true });
  // 소파에서 컨트롤러만으로: 메뉴·일시정지·결과·창을 스틱과 버튼으로 (shared/couch.js)
  const couch = window.Nolja.couch, audio = window.Nolja.audio, shown = id => () => !$(id).classList.contains('hidden');
  couch.attach({
    audio, tick: () => audio.tick(), get skip() { return pads.tv || pads.live().length ? '#btnConnect' : '#btnConnect, #btnFull'; }, lost: () => game.pause('lost'),
    playing, toastAt: () => (game.game.step === 'won' || game.game.step === 'final' ? 'bottom' : (game.game.step === 'intro' ? 142 : 262) * Math.min(stage.clientWidth / 1920, stage.clientHeight / 1080)),   // 알림은 점수판과 그 아래 띠 바로 밑에. 이겼다는 큰 글씨가 뜰 땐 맨 아래
    leave: () => {   // TV 리모컨·브라우저의 뒤로 가기: 친구 고르기면 메뉴로, 겨루는 중이면 일시정지
      if (!$('select').classList.contains('hidden')) { game.toMenu(); return true; }
      if (game.game.demo) return false;
      game.pause(); return true;
    },
    layers: [
      { el: guide, on: () => guide.open, dialog: true, auto: true },
      { el: $('pause'), on: shown('pause'), first: '#btnResume', back: '#btnResume', auto: true, wait: () => game.pauseWait() },
      { el: $('result'), on: shown('result'), first: '#btnAgain', back: '#btnMenu', auto: true, wait: () => game.resultWait() },
      { el: menu, on: shown('menu'), first: '#btnStart', home: '#btnHome' },
    ],
  });
  showWarning();   // field.js may have shown the "no Joy-Con here" warning before this observer existed
  updatePreviewButton();
  updateConnection();
  syncLayout();
  window.Nolja.ready = true;   // 끝까지 돌았음 = 단추가 눌림 (shared/load.js)
})();
