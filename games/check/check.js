/* ============================================================
 * 놀자 10초 점검 — 이 TV나 PC에서 그림 · 컨트롤러 · 소리 · 리모컨 · 저장이 되는지 한 화면에
 *
 *  초록 ✓ 됨 · 노랑 △ 되지만 알아 둘 것이 있음 · 빨강 ✕ 안 됨 · … 아직 모름 (눌러 봐야 앎)
 *  맨 아래 한 줄은 사진으로 찍어 두면 까닭을 찾을 수 있게 모아 적은 것 (화면에만 보여 주고 아무 데도 안 보냄)
 *  패드로는 아무 단추도 안 눌림 (눌러 보는 화면이라서). 뒤로 버튼 두 번 = 놀자 라운지로 (shared/couch.js)
 * ============================================================ */
(() => {
  'use strict';
  const { pads, joycon, couch, screen: view } = window.Nolja, $ = id => document.getElementById(id), TV = pads.tv, UA = navigator.userAgent;
  const VERSION = (/[?&]v=(\w+)/.exec(document.currentScript.src) || [])[1] || '', clock = () => performance.now() / 1000;
  const is = {}, facts = { fps: 0, low: 0, gpu: '', js: 0, keys: [], hit: {} };

  function row(id, how, text) {   // how: '' 아직 · good · fine · bad
    const el = $(id), p = el.querySelector('p'); is[id] = how;
    if (el.className !== how) el.className = how;
    if (p.textContent !== text) p.textContent = text;
  }

  // ---------- 그림: 게임의 '최저' 그래픽과 같은 크기(가로 960)에 공 120개. 처음 0.7초는 준비라 빼고 3초를 잼 ----------
  function draw() {
    const T = window.THREE; let r = null;
    try { r = new T.WebGLRenderer({ canvas: $('stage'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) { /* 바로 아래에서 알림 */ }
    if (!r) { row('rowGfx', 'bad', '3D가 안 나와요. 테니스만 2D 그림으로 할 수 있어요.'); facts.no3d = true; return; }
    const gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); facts.gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).replace(/^ANGLE \([^,]*, ([^,(]*).*$/, '$1').trim() : '';
    r.setSize(960, 540, false);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 16 / 9, 0.1, 90), sun = new T.DirectionalLight(0xfff4e0, 0.6);
    scene.background = new T.Color(0xe6e1f3); cam.position.set(0, 9, 20); cam.lookAt(0, 1.2, 0); sun.position.set(6, 12, 8); scene.add(sun, new T.HemisphereLight(0xffffff, 0xb9aed6, 0.6));
    const floor = new T.Mesh(new T.PlaneGeometry(60, 40), new T.MeshLambertMaterial({ color: 0xa99bd6 })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const ball = new T.SphereGeometry(0.62, 18, 12), mats = [0x8f7fc0, 0xe3a05f, 0x7fbf9a, 0xe08a8f, 0x7fb0d8].map(color => new T.MeshLambertMaterial({ color })), balls = [];
    for (let i = 0; i < 120; i++) { const b = new T.Mesh(ball, mats[i % 5]); b.position.set((i % 15 - 7) * 1.5, 0, (Math.floor(i / 15) - 3.5) * 1.8); scene.add(b); balls.push(b); }
    let start = 0, from = 0, last = 0, n = 0, worst = 0, done = false;
    const frame = ms => {
      const t = ms / 1000; start = start || t;
      if (last && t - last > 1) { from = 0; }   // 다른 화면에 갔다 옴: 처음부터 다시 잼
      balls.forEach((b, i) => { b.position.y = 0.62 + Math.abs(Math.sin(t * 2.6 + i * 0.37)) * 2.6; });
      r.render(scene, cam);
      if (!done && t - start > 0.7) {
        if (!from) { from = t; n = worst = 0; } else { n++; worst = Math.max(worst, t - last); }
        if (t - from > 3) {
          done = true; const fps = facts.fps = Math.round(n / (t - from)); facts.low = Math.round(1 / worst);
          if (fps >= 45) row('rowGfx', 'good', `3D가 잘 나와요. (1초에 ${fps}장)`);
          else if (fps >= 20) row('rowGfx', 'fine', `3D가 나와요. (1초에 ${fps}장) 게임이 그래픽을 저절로 맞춰요.`);
          else { row('rowGfx', 'bad', `3D가 나오지만 많이 느려요. (1초에 ${fps}장)`); return; }   // 느린 기기에서는 멈춰서 버튼 확인을 안 방해함
        }
      }
      last = t; requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ---------- 소리: 무엇이든 누르면 딩동 (P1과 P2는 높이가 다름) ----------
  let ctx = null, rang = -9, first = 0;
  function ring(seat) {
    const now = clock(); if (now - rang < 0.12) return;
    rang = now; first = first || now;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state !== 'running') { const q = ctx.resume(); if (q && q.catch) q.catch(() => {}); if (ctx.state !== 'running' && now - first > 0.5) return; }   // 잠긴 동안 쌓였다가 한꺼번에 울리지 않게
      [seat ? 523 : 659, seat ? 659 : 880].forEach((hz, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + i * 0.11;
        o.type = 'triangle'; o.frequency.value = hz; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
        o.start(at); o.stop(at + 0.32);
      });
    } catch (e) { facts.sound = '없음'; }
  }
  function sound() {
    if (facts.sound) row('rowSound', 'bad', '이 브라우저에서는 소리가 안 나요. 게임은 할 수 있어요.');
    else if (!ctx) row('rowSound', '', '버튼을 누르면 딩동 소리가 나요.');
    else if (ctx.state === 'running') row('rowSound', 'good', '누를 때 딩동 소리가 들리면 좋아요. (안 들리면 음량 올리기)');
    else if (clock() - first > 1) row('rowSound', 'fine', TV ? '소리가 아직 잠겨 있어요. 리모컨의 확인 버튼을 한 번 눌러 주세요.' : '소리가 아직 잠겨 있어요. 화면을 한 번 클릭해 주세요.');
  }

  // ---------- 컨트롤러: 자리마다 카드 하나, 누르는 칸이 켜지고 눌러 본 칸은 초록으로 남음 ----------
  const SIDE = { 0: '오른쪽', 1: '아래', 2: '위', 3: '왼쪽', 4: 'SL', 5: 'SR', 9: '+ −' };   // 가로로 쥔 조이콘은 글자 대신 자리로
  const JOY = { L: [['↑', 'UP'], ['↓', 'DOWN'], ['←', 'LEFT'], ['→', 'RIGHT'], ['−', 'MINUS'], ['L', 'SHOULDER'], ['ZL', 'TRIGGER']], R: [['A', 'A'], ['B', 'B'], ['X', 'X'], ['Y', 'Y'], ['+', 'PLUS'], ['R', 'SHOULDER'], ['ZR', 'TRIGGER']] };
  const cards = [{}, {}], moved = [];   // moved: 패드 버튼이 바뀐 때들 (TV가 같은 누름을 리모컨으로도 보냈는지 견줌)
  let found = [];
  function sources() {   // 지금 잡힌 것들을 같은 모양으로: { seat, name, say, x, y, move 0~1 | null, back, keys [[글자, 눌림]] }
    const hid = joycon.list.filter(j => j.ok).map(j => { const s = joycon.stickAxes(j); return { seat: j.player, name: j.name, id: 'hid' + j.name + j.player, back: '아래', known: true, bent: !!j.rest && j.rest.off > 0.12, say: '흔들어 보세요. 막대가 움직이면 몸짓도 돼요!', x: s.x, y: -s.y, move: Math.min(1, (j.gyro || 0) / 500), keys: JOY[j.kind].concat([['SL', 'SL'], ['SR', 'SR']]).map(([k, bit]) => [k, !!(j.hold & joycon.BTN[bit])]) }; });
    const list = pads.live().map(p => ({ seat: p.player, name: p.name, id: p.index + p.id + p.player + p.known, known: p.known, back: p.joy ? '아래' : p.known && !pads.tuned(p) ? pads.btn(p, 1) : '뒤로', x: p.axes[0], y: p.axes[1], move: null, bent: p.drift > 0.12,
      say: !p.known ? '버튼 자리를 모르는 패드예요. 다른 칸이 켜지면 게임 메뉴에서 ‘패드 버튼 맞추기’를 해 주세요.' : p.joy ? '가로로 쥐고 버튼을 눌러 보세요.' : '버튼을 하나씩 눌러 보세요. 적힌 글자와 같은 칸이 켜지면 좋아요.',
      keys: (p.joy ? [0, 1, 2, 3, 4, 5, 9] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15]).map(i => [p.joy ? SIDE[i] : pads.btn(p, i), p.buttons[i].pressed]) }));
    return hid.concat(list);
  }
  function card(seat, src) {
    const el = $('pad' + seat), c = cards[seat], id = src ? src.id : '-', add = (parent, tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; parent.appendChild(e); return e; };
    if (c.id !== id) {
      c.id = id; c.on = []; el.textContent = ''; el.className = `pad-card${seat ? ' two' : ''}${src ? ' on' : ''}`;
      const top = add(el, 'div', 'pad-top'); add(top, 'span', 'seat', 'P' + (seat + 1)); add(top, 'span', '', src ? src.name : seat ? '둘이 하려면 하나 더' : '아직 안 보여요');
      c.say = add(el, 'p', 'pad-say', src ? src.say : seat ? '두 번째 컨트롤러도 버튼을 눌러 보세요.' : TV ? pads.wakeText + '.' : '컨트롤러 버튼을 하나 눌러 주세요. 없으면 키보드로 해도 돼요.');
      if (src) { const body = add(el, 'div', 'pad-body'); c.stick = add(add(body, 'div', 'pad-stick'), 'i', ''); const keys = add(body, 'div', 'pad-keys'); c.keys = src.keys.map(([k]) => add(keys, 'span', '', k)); c.bar = src.move === null ? null : add(add(el, 'div', 'pad-move'), 'i', ''); }
    }
    if (!src) return;
    const say = src.bent && src.known ? '손을 떼도 스틱이 한쪽으로 밀려 있어요. 게임에서는 알아서 바로잡으니 그대로 써도 돼요.' : src.say; if (c.say.textContent !== say) c.say.textContent = say;   // 닳은 스틱 (joycon.js settle)
    c.stick.style.transform = `translate(${Math.round(src.x * 24)}px, ${Math.round(src.y * 24)}px)`; if (c.bar) c.bar.style.transform = `scaleX(${src.move.toFixed(3)})`;
    src.keys.forEach(([, on], i) => { if (on === !!c.on[i]) return; c.on[i] = on; c.keys[i].className = on ? 'now' : 'did'; moved.push(clock()); if (on) ring(seat); });
    if (moved.length > 40) moved.splice(0, 20);
  }
  function controllers() {
    found = sources(); for (const seat of [0, 1]) { const own = found.filter(s => s.seat === seat); card(seat, own.find(s => s.keys.some(k => k[1])) || own.find(s => s.id === cards[seat].id) || own[0]); }   // 한 자리에 둘이면 지금 누르는 것 (내려놓은 것만 보여서 고장 난 줄 알았음)
    for (const gp of pads.raw()) gp.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) (facts.hit[gp.index] = facts.hit[gp.index] || {})[i] = 1; });
    const n = new Set(found.map(s => s.seat)).size, odd = found.some(s => !s.known);
    if (!n) row('rowPad', '', TV ? '아직 안 보여요. TV에 연결한 다음 버튼을 눌러 보세요.' : '아직 안 보여요. 키보드만으로도 할 수 있어요.');
    else row('rowPad', odd ? 'fine' : 'good', (n > 1 ? '둘 다 잡혔어요!' : '하나 잡혔어요.') + (odd ? ' 버튼 자리를 모르는 패드가 있어요.' : ''));
    return n;
  }

  // ---------- 리모컨 · 키보드 (index.html이 적어 둔 것). TV는 패드를 누른 것을 리모컨으로도 보내기도 함 ----------
  const NAMES = { Enter: '확인', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ' ': '스페이스', XF86Back: '돌아가기', GoBack: '돌아가기', BrowserBack: '돌아가기' };
  $('rowKeys').querySelector('b').textContent = TV ? '리모컨' : '키보드';
  function keys() {
    const q = window.checkKeys;
    while (q.length && clock() - q[0].t > 0.6) {   // 패드 쪽이 조금 늦게 보일 수도 있어서 0.6초 기다렸다가 견줌
      const k = q.shift(), name = NAMES[k.key] || (k.n === 10009 || k.n === 461 ? '돌아가기' : k.key.length < 12 && k.key !== 'Unidentified' ? k.key : k.key + '#' + k.n), both = moved.some(t => Math.abs(t - k.t) < 0.5), old = facts.keys.find(o => o.name === name);
      if (old) old.both = old.both || both; else if (facts.keys.length < 10) facts.keys.push({ name, both });
    }
    const list = facts.keys.map(k => k.name).join(' '), both = facts.keys.some(k => k.both);
    if (!list) row('rowKeys', '', TV ? '리모컨도 눌러 보세요. (패드만 써도 괜찮아요)' : '눌러 보면 여기에 나와요. (안 해도 괜찮아요)');
    else row('rowKeys', 'good', TV && both ? '패드 버튼이 리모컨으로도 와요. 놀자가 알아서 걸러요.' : `잘 돼요: ${list}`);
  }

  // ---------- 저장 ----------
  function save() {
    let ok = false; try { localStorage.setItem('nolja.check', '1'); ok = localStorage.getItem('nolja.check') === '1'; localStorage.removeItem('nolja.check'); } catch (e) { /* 막힌 환경 */ }
    if (ok) row('rowSave', 'good', '고른 캐릭터와 기록이 이 기기에 남아요.'); else row('rowSave', 'fine', '저장이 막혀 있어요. 놀 수는 있지만 기록이 안 남아요. (시크릿 창인지 봐 주세요)');
  }

  // ---------- 한마디 · 사진으로 찍어 둘 한 줄 ----------
  function sum(n) {
    const put = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; }, exit = found[0] ? `${found[0].back} 버튼을 두 번 누르면 놀자 라운지로 가요.` : '';
    const [v, a] = is.rowGfx === 'bad' ? [facts.no3d ? '이 화면에서는 테니스만 돼요.' : '이 화면에서는 조금 느려요.', (TV ? '노트북을 HDMI로 TV에 연결하면 훨씬 잘 돼요. ' : '크롬 설정 > 시스템에서 ‘그래픽 가속 사용’을 켜 보세요. ') + exit]
      : !n ? ['컨트롤러 버튼을 하나 눌러 보세요.', '누르는 대로 아래에 바로 나와요. 다 초록색이면 준비 끝!']
      : !is.rowGfx ? ['잘 잡혔어요! 조금만 기다려 주세요.', '그림이 얼마나 빨리 나오는지 재고 있어요.']
      : !is.rowSound || (is.rowSound === 'fine') ? ['거의 다 됐어요. 소리만 남았어요.', TV ? '리모컨의 확인 버튼을 한 번 눌러 주세요.' : '화면을 한 번 클릭하거나 아무 키나 눌러 주세요.']
      : n < 2 ? ['좋아요. 바로 놀 수 있어요!', (TV ? '둘이 하려면 두 번째 컨트롤러도 눌러 보세요. ' : '두 번째 사람은 키보드로도 돼요. ') + exit]
      : ['다 좋아요. 둘이 놀 준비 끝!', exit];
    put('verdict', v); put('advice', a);
    const os = (/(Tizen|Web0S|webOS|Windows NT|Android|Mac OS X)[ /]?[\w.]*/.exec(UA) || [''])[0], br = ['SamsungBrowser', 'Edg', 'Chrome', 'Firefox', 'Version'].map(k => new RegExp(k + '/[\\d]+').exec(UA)).filter(Boolean).slice(0, 2).map(m => m[0]).join(' ');
    put('code', [`놀자 ${VERSION}`, os, br, `화면 ${innerWidth}×${innerHeight} ×${devicePixelRatio}${view.on() ? ' 큰글자' : ''}`, facts.no3d ? '3D 없음' : facts.fps ? `3D ${facts.fps}장 (느릴 때 ${facts.low})` : '3D 재는 중', facts.gpu, `계산 ${facts.js}`, `소리 ${facts.sound || (ctx ? ctx.state : '아직')}`,
      ...pads.raw().map(gp => `패드${gp.index} ${gp.id.replace(/\s*\(.*Vendor: (\w+) Product: (\w+)\)$/, ' $1:$2').slice(0, 48)} [${gp.mapping || '배치 모름'} ${gp.buttons.length}/${gp.axes.length}] 누름 ${Object.keys(facts.hit[gp.index] || {}).join(',') || '-'} 스틱 ${Array.from(gp.axes).slice(0, 4).map(v => (+v).toFixed(2)).join(',')}`), ...joycon.list.map(j => `${j.name} 몸짓${j.rest && j.rest.off ? ` 스틱 쏠림 ${j.rest.off.toFixed(2)}` : ''}`),
      `키 ${facts.keys.map(k => k.name + (k.both ? '(겹침)' : '')).join(' ') || '-'}`, `저장 ${is.rowSave === 'good' ? 'O' : 'X'}`, `꺼짐막기 ${'wakeLock' in navigator ? 'O' : 'X'}`, `몸짓 ${joycon.supported ? 'O' : 'X'}`].filter(Boolean).join(' · '));
  }

  let nextSum = 0;
  function loop() {
    const n = controllers(), t = clock();
    if (t > nextSum) { nextSum = t + 0.25; sound(); keys(); sum(n); }
    requestAnimationFrame(loop);
  }
  { const t = performance.now(); let x = 1; for (let i = 0; i < 3e6; i++) x = (x * 16807 + i) % 2147483647; facts.js = Math.round(performance.now() - t) + (x < 0 ? 1 : 0); }   // 계산 빠르기 (밀리초. 작을수록 빠름)
  save(); draw();
  window.checkRing = () => ring(0);   // 키 · 클릭 (index.html)
  const now = () => { nextSum = 0; }; joycon.on('change', now); pads.on('change', now);
  couch.attach({ pads: true, skip: 'a, button', layers: [{ el: document.querySelector('.check'), on: () => true, home: '#btnHome' }] });
  joycon.start(); requestAnimationFrame(loop);
  window.Nolja.ready = true;   // 끝까지 돌았음 (shared/load.js)
})();
