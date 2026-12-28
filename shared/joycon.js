/* ============================================================
 * 놀자 공용 조이콘 입력 (WebHID) — PC 크롬·엣지 전용. 프로콘과 다른 패드는 shared/pads.js
 *
 *  - connect()        브라우저 장치 선택 창을 띄워 조이콘 연결 (버튼 클릭 안에서 호출)
 *  - start()          예전에 허락한 조이콘 자동 연결 + 끊김 감시 (페이지마다 한 번)
 *  - on(이름, 함수)   이벤트 받기
 *        'swingstart' (player, t초, jc) — 휘두르기 시작한 순간 바로. jc.motion = { active, angle(도) } 은 팔로스루가 끝날 때까지 계속 늘어남
 *        'swing'   (player, pow 0~1, t초, jc) — 자이로로 감지한 휘두르기. t = 가장 세게 휘두른 순간
 *                  게임이 '이건 뒤로 뺀 것'으로 보고 넘기려면 jc.cool = 0 → 쉬지 않고 이어지는 스윙을 다시 봄 · jc.soft (0~1, 없으면 1) 문턱을 그만큼 낮춤 (휘두르기를 기다리는 동안만)
 *                  jc.lastSpin: 휘두른 방향으로 정한 스핀 (+1 올려 치기=탑스핀 · 0.15 수평=플랫 · -1 깎아 치기=슬라이스, 모르면 null)
 *                  jc.lastPath: 라켓 머리가 지나간 길의 기울기 sin값 (위 +, 아래 -)
 *                  jc.lastSide: 'fh' 포핸드(위에서 볼 때 반시계) · 'bh' 백핸드(시계) · null 머리 위로 내려치기 등 (오른손 기준)
 *  - swingDir(jc)     지금까지 모은 스윙으로 { spin, path, side } (휘두르는 도중에도 부를 수 있음)
 *        'buttons' (player, 새로 눌린 버튼 비트, jc)
 *        'sample'  (jc, 샘플 { ax ay az g · gx gy gz 도/초 }, 자이로 크기, t초) — 센서 값 하나하나 (1초에 200번. 휘두르기 말고 다른 몸짓을 알아듣는 게임만)
 *        'change'  () — 연결·배정·배터리가 바뀜
 *        'lost'    (jc) — 조이콘이 끊기거나 4초 넘게 소식이 없음 · 'found' (jc) — 조이콘이 쓸 수 있게 됨 · 'lowbattery' (jc) — 배터리가 거의 없음 (연결마다 한 번)
 *  - jc.hold          지금 누르고 있는 버튼 비트 (앞면·방향키·+/− 에 SL·SR·L/R·ZL/ZR·스틱 누르기까지, 레이싱처럼 계속 누르는 조작용)
 *  - jc.tap           새로 눌린 버튼이 쌓이는 비트 (눌렀다 바로 떼도 남음. 읽는 쪽에서 0으로 지움)
 *  - jc.kind          'L' · 'R' (조이콘 종류에 따라 가로로 쥐었을 때 버튼 위치가 다름)
 *  - jc.key           'L' · 'R' · 'L2' … 같은 조이콘이 끊겼다 다시 붙어도 같은 이름
 *  - jc.stick         스틱 값 { x, y } (0~4095, 가운데 약 2048, 위·오른쪽이 큼. 쏠린 만큼은 뺀 값)
 *  - settle(s, x, y, 초)  닳아서 쏠린 스틱 바로잡기 (-1~1, pads.js도 씀) → [x, y]. s = 그 스틱의 기억 {} · s.off 지금 아는 쏠린 만큼
 *  - assign()         조이콘을 연결 순서대로 P1·P2에 다시 배정 (single=true면 모두 P1, swapped=true면 반대로)
 *                     새로 붙은 조이콘은 빈자리로 가고, 하나가 끊겨도 나머지 자리는 그대로
 *  - rumble(player, 세기, ms)  진동
 *  - tilt(player)     가속도 {x,y,z} (단위 g) — 기울이기 조작(레이싱 등)에 사용
 *  - inHand(jc)       손에 들고 있나 (3초 넘게 전혀 안 움직이면 내려놓은 것) · laid(jc, 때)  내려놓고 그 뒤로 패드·키보드를 쓰는 중인가 (때 = pads.js usedAt)
 *  - jc.battery       배터리 0(비었음)~4(가득) · jc.charging 충전 중 · batteryText(jc) · stateText(jc) 화면에 보일 글 (첫 리포트 전엔 undefined · '')
 *  - 메뉴 고르기 (shared/couch.js): 세로로 쥐든 가로로 쥐든 같은 자리면 같은 뜻이 되게
 *      sideways(jc)   가로로 쥐었나 · wheel = true면 가로가 기본인 게임 (카트)
 *      stickAxes(jc)  쥔 방향대로 바꾼 스틱 { x 오른쪽 +, y 위 + } (-1~1)
 *      faceOf(jc, m)  눌린 버튼을 뜻으로 { ok 오른쪽·위·왼쪽 자리, back 아래 자리 }
 *      nav            (player, 새로 눌린 비트, jc) → true면 'buttons'로 넘기지 않음 (메뉴에서 칸을 고르는 중)
 *  - 자세 (닌텐도 위처럼 화면 속 팔·라켓이 조이콘을 그대로 따라가게)
 *      jc.q           [w,x,y,z] 조이콘 몸체 → 세상 회전 (세상 z = 위). 가속도를 처음 받기 전엔 null
 *      jc.w           지금 회전 속도 (몸체 기준 rad/s, 자이로 영점을 뺀 값)
 *      jc.arm         어깨 → 손 방향 (몸체 기준). 처음엔 X축, 크게 휘두르면 원심력으로 팔이 정말 뻗은 쪽을 알아냄 (손목을 꺾거나 옆으로·거꾸로 쥐어도 맞게)
 *      armWorld(jc)   어깨 → 손 방향 (세상 기준. 볼링의 팔) · tipWorld(jc) 조이콘이 가리키는 쪽 (R 버튼 쪽 끝, 거꾸로 쥐었으면 반대쪽 끝. 테니스 라켓)
 *      rateWorld(jc)  회전 속도 (세상 기준) · toWorld(jc, v) · lean(jc) 어깨 버튼 쪽 끝이 수평에서 기운 만큼 (카트의 핸들)
 *
 * 몸체 축 (SDL과 같은 결론): X = 긴 축, 어깨 버튼·트리거 쪽이 + (왼쪽·오른쪽 조이콘 모두)
 *                           Z = 앞면 쪽(L) · 뒷면 쪽(R), Y = Z × X. 가속도·자이로는 같은 축 (오른손 법칙)
 *
 * 입력 리포트 0x30: [0]타이머 [1]배터리 [2..4]버튼 [5..10]스틱 [11]진동
 *                  [12..47] IMU 3샘플 (가속도 xyz, 자이로 xyz, int16 LE)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {};
  const NINTENDO = 0x057e, KIND = { 0x2006: 'L', 0x2007: 'R' };   // 조이콘만 (프로콘·충전 그립은 게임패드로 받음)
  const GYRO = 1 / 14.2842, ACC = 1 / 4096;   // 한 눈금 = 0.07도/초 · 0.000244g (SDL 기본값과 같음)
  const now = () => performance.now() / 1000;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 버튼 비트: Y · X · B · A (오른쪽 조이콘) / ↓ ↑ → ← (왼쪽 조이콘) / − +
  // 아래 SR부터는 jc.hold에만 있음 (레일 쪽 SL·SR, 어깨 L/R, 뒤 ZL/ZR, 스틱 누르기)
  const BTN = { Y: 0x01, X: 0x02, B: 0x04, A: 0x08, DOWN: 0x10, UP: 0x20, RIGHT: 0x40, LEFT: 0x80, MINUS: 0x100, PLUS: 0x200,
    SR: 0x400, SL: 0x800, SHOULDER: 0x1000, TRIGGER: 0x2000, STICK: 0x4000 };

  let seatsSwapped = N.store ? !!N.store.get('swapped', false) : false;
  const J = N.joycon = {
    supported: typeof navigator !== 'undefined' && !!navigator.hid,
    list: [],                 // 연결된 조이콘들
    swapped: N.store ? !!N.store.get('swapped', false) : false,
    single: false,            // true면 모두 P1 (1인 모드)
    wheel: false,             // true면 조이콘을 가로로 쥐는 게임 (메뉴 고르기에서 쥔 방향을 볼 때)
    nav: null,                // 메뉴 고르기가 버튼을 먼저 받음 (shared/couch.js)
    sensitivity: 1,           // 스윙 감도 (게임이 설정값으로 갱신)
    BTN,
    isPrev: m => !!(m & (BTN.Y | BTN.LEFT)),   // 메뉴에서 이전
    isNext: m => !!(m & (BTN.A | BTN.RIGHT)),  // 메뉴에서 다음
    handlers: { swing: null, buttons: null, change: null, lost: null, found: null, lowbattery: null },
    pkt: 0, started: false,
  };
  J.on = (name, fn) => { J.handlers[name] = fn; };
  const emit = (name, ...args) => { const f = J.handlers[name]; if (f) { try { f(...args); } catch (e) { console.error(e); } } };

  J.nameOf = d => `조이콘 (${KIND[d.productId] || '?'})`;
  J.labelOf = pi => { const j = J.list.find(x => x.player === pi); return j ? j.name : ''; };

  // 서브커맨드 보내기 (출력 리포트 0x01: [0]패킷번호 [1..8]진동 [9]명령 [10..]인자)
  async function sub(jc, id, args) {
    const data = new Uint8Array(10 + args.length);
    data[0] = (J.pkt++) & 0x0f;
    data.set([0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40], 1);   // 진동 없음
    data[9] = id; data.set(args, 10);
    try { await jc.device.sendReport(0x01, data); } catch (e) { /* 연결 직후·끊김 등은 무시 */ }
  }
  async function init(jc) {
    await sub(jc, 0x40, [0x01]); await sleep(50);   // 자이로·가속도 켜기
    await sub(jc, 0x03, [0x30]); await sleep(50);   // 풀 리포트 모드 (60Hz)
    await sub(jc, 0x48, [0x01]); await sleep(50);   // 진동 켜기
    await lights(jc);
  }
  const lights = jc => sub(jc, 0x30, [jc.player === 1 ? 0x03 : 0x01]);   // 플레이어 LED

  async function add(device) {
    if (!device || device.vendorId !== NINTENDO || !KIND[device.productId] || J.list.some(j => j.device === device)) return;
    const kind = KIND[device.productId];
    let n = 1; const keyOf = i => kind + (i > 1 ? i : '');
    while (J.list.some(x => x.key === keyOf(n))) n++;
    const jc = { device, name: J.nameOf(device), player: 0, gyro: 0, armed: true, swinging: false, swingStart: 0, hold: 0, kind, key: keyOf(n),
      peak: 0, peakT: 0, cool: 0, prevBtn: 0, lastPow: 0, lastSwingT: -9, simple: 0, lastReport: 0, ok: false, err: '',
      lastSpin: null, lastPath: null, lastSide: null, up: null, restX: 0, sw: null, motion: null,
      accel: { x: 0, y: 0, z: 0 }, gyroDps: { x: 0, y: 0, z: 0 } };
    J.list.push(jc);
    jc.seat = seatMemo[jc.key] = freeSeat(jc); keepSeats(); jc.player = J.single ? 0 : jc.seat; emit('change');
    try { if (!device.opened) await device.open(); }
    catch (e) {   // 못 열면 목록에서 빼서 자리를 비우고, 다시 연결할 수 있게 함
      const i = J.list.indexOf(jc); if (i >= 0) J.list.splice(i, 1);
      emit('change');
      return '열기 실패 — 블루투스를 다시 연결하거나, 다른 프로그램(Steam 등)이 조이콘을 쓰고 있지 않은지 확인해 보세요';
    }
    device.addEventListener('inputreport', ev => J.report(jc, ev));
    await init(jc);
    jc.ok = true; jc.lastReport = now(); emit('change'); emit('found', jc);
    J.rumbleOne(jc, 0.5, 120);
    return '';
  }
  // 끊긴 조이콘만 빼고 남은 조이콘 자리는 그대로 (경기 중에 P1·P2가 뒤바뀌지 않게)
  function remove(device) {
    const i = J.list.findIndex(j => j.device === device);
    if (i >= 0) { const [jc] = J.list.splice(i, 1); emit('change'); if (!jc.quiet) emit('lost', jc); }
  }
  // 새로 붙은 조이콘은 빈자리로 (P1부터, 바꿈이면 P2부터). 둘 다 차 있으면 번갈아 (덜 붐비는 쪽)
  //  jc.seat = 2인일 때 앉는 자리 (모두 P1인 1인 모드에서도 기억해 둠) · jc.player = 지금 자리
  const [seatMemo, keepSeats] = N.store && N.store.seats ? N.store.seats('joy') : [{}, () => {}];   // 조이콘 이름(key) → 마지막 자리: 둘 다 잠들었다가 P2 것이 먼저 깨도, 다음 페이지로 넘어가도 P1·P2가 안 뒤바뀜
  function freeSeat(jc) {
    const used = J.list.filter(j => j !== jc && !j.quiet).map(j => j.seat), pads = N.pads ? N.pads.seatsInUse() : [], order = J.swapped ? [1, 0] : [0, 1];
    const open = pi => !used.includes(pi) && !pads.includes(pi), last = seatMemo[jc.key];
    if (last !== undefined && open(last)) return last;
    const free = [order.find(open), order.find(pi => !used.includes(pi))].find(pi => pi !== undefined);   // 먼저 온 패드 자리는 비켜 앉음
    const n = pi => used.filter(s => s === pi).length;
    return free !== undefined ? free : n(order[0]) <= n(order[1]) ? order[0] : order[1];   // 둘 다 차 있으면 덜 붐비는 쪽
  }

  // 뒤로 가기로 되살아난 페이지는 옛날 그대로임 → 그 사이 다른 페이지에서 'P1 ↔ P2 바꾸기'를 했으면 여기서도 바꿈 (안 그러면 떠날 때 옛 자리를 도로 적음)
  if (typeof window.addEventListener === 'function') window.addEventListener('pageshow', e => { const s = N.store ? !!N.store.get('swapped', false) : J.swapped; if (e.persisted && s !== J.swapped) { J.swapped = s; J.assign(); } });

  // 이미 앉은 자리는 그대로 둠: 경기를 새로 시작할 때 연결 순서대로 다시 앉히면, 끊겼다 돌아온 조이콘 때문에 P1·P2가 뒤바뀜
  J.assign = function () {
    if (J.swapped !== seatsSwapped) {   // 'P1 ↔ P2 바꾸기'
      seatsSwapped = J.swapped;
      for (const jc of J.list) if (jc.seat === 0 || jc.seat === 1) jc.seat = 1 - jc.seat;
      for (const k in seatMemo) seatMemo[k] = 1 - seatMemo[k];
    }
    const seen = [], both = [0, 1].every(s => J.list.some(jc => jc.seat === s));   // 두 자리에 다 누가 있으면 셋째·넷째도 그대로 (예전엔 둘 다 P2로 몰렸음)
    for (const jc of J.list) { if ((jc.seat !== 0 && jc.seat !== 1) || (!both && seen.includes(jc.seat))) jc.seat = undefined; else seen.push(jc.seat); }
    J.list.forEach(jc => {
      if (jc.seat === undefined) jc.seat = freeSeat(jc);
      if (jc.key) seatMemo[jc.key] = jc.seat;
      const pi = J.single ? 0 : jc.seat;
      if (jc.player !== pi) { jc.player = pi; if (jc.ok) lights(jc); }
    });
    keepSeats(); emit('change');
  };

  // 장치 선택 창 (사용자 클릭 안에서 호출해야 함). 결과: { ok, count, error }
  J.connect = async function () {
    if (!J.supported) return { ok: false, count: 0, error: N.pads ? N.pads.noHidText() : '이 브라우저는 조이콘 몸짓을 지원하지 않아요.' };
    try {
      const devs = await navigator.hid.requestDevice({ filters: Object.keys(KIND).map(id => ({ vendorId: NINTENDO, productId: +id })) });
      let error = '';
      for (const d of devs) error = (await add(d)) || error;
      return { ok: !error, count: devs.length, error };
    } catch (e) {
      const fileHint = typeof location !== 'undefined' && location.protocol === 'file:';
      return { ok: false, count: 0, error: fileHint ? '파일을 직접 열면 크롬이 조이콘 연결을 막아요. 인터넷 주소나 start-game.bat으로 열어주세요.' : '연결 실패: ' + (e && e.message ? e.message : e) };
    }
  };

  // 예전에 허락한 조이콘 자동 연결 + 2초 넘게 소식 없으면 다시 설정 · 4초 넘게 없으면 끊긴 것으로 봄 (브라우저가 끊김을 안 알려 줄 때도 경기가 멈추게)
  J.start = function () {
    if (!J.supported || J.started) return;
    J.started = true;
    navigator.hid.addEventListener('connect', e => add(e.device));
    navigator.hid.addEventListener('disconnect', e => remove(e.device));
    navigator.hid.getDevices().then(ds => ds.forEach(add)).catch(() => {});
    setInterval(J.checkQuiet, 2000);
  };
  J.checkQuiet = function () {
    for (const jc of J.list.slice()) {
      const gap = jc.ok ? now() - jc.lastReport : 0;
      jc.late = gap > 4 ? (jc.late || 0) + 1 : 0;   // 두 번 잇달아 늦을 때만 (화면이 잠깐 멈췄던 것과 구분)
      if (gap > 2 && jc.device.opened) init(jc);
      if (jc.late >= 2 && !jc.quiet) { jc.quiet = true; emit('change'); emit('lost', jc); }
    }
  };

  function navTook(jc, pressed) {
    if (!J.nav) return false;
    try { return !!J.nav(jc.player, pressed, jc); } catch (e) { console.error(e); return false; }
  }
  // 배터리: 리포트의 윗 4비트 = 8 가득 · 6 넉넉 · 4 보통 · 2 적음 · 0 없음, 맨 아래 비트 = 충전 중
  function battery(jc, v) {
    const level = v >> 1, charging = !!(v & 1);
    if (level === jc.battery && charging === jc.charging) return;
    jc.battery = level; jc.charging = charging;
    if (level > 2 || charging) jc.lowSaid = false;   // 경계에서 값이 오르내려도 알림은 한 번
    else if (level <= 1 && !jc.lowSaid) { jc.lowSaid = true; emit('lowbattery', jc); }
    emit('change');
  }
  J.batteryText = jc => {
    if (jc.battery === undefined) return '';
    return jc.charging ? '충전 중' : '배터리 ' + (['없음', '거의 없음', '조금', '넉넉', '가득'][jc.battery] || '');
  };

  J.stateText = jc => jc.name + (jc.err ? ` ⚠ ${jc.err}` : jc.quiet ? ' (신호 없음)' : jc.ok ? ` ✓ ${J.batteryText(jc)}`.trimEnd() : ' (연결 중)');

  // 입력 리포트 처리 (테스트에서도 직접 부름)
  J.report = function (jc, ev) {
    const id = ev.reportId, d = ev.data;
    if (id === 0x3f) { if ((jc.simple++ % 30) === 0) init(jc); return; }   // 단순 모드면 다시 설정
    if (id !== 0x30 || d.byteLength < 48) return;
    const t = now(), lost = missed(jc, d.getUint8(0), t - jc.lastReport);
    jc.lastReport = t;
    if (jc.quiet) { jc.quiet = false; emit('change'); emit('found', jc); }
    battery(jc, d.getUint8(1) >> 4);
    const b2 = d.getUint8(2), b3 = d.getUint8(3), b4 = d.getUint8(4);
    const btn = (b2 & 0x0f) | ((b4 & 0x0f) << 4) | ((b3 & 0x03) << 8);   // 앞면 버튼·방향키·+/−
    const pressed = btn & ~jc.prevBtn;
    jc.prevBtn = btn;
    const side = b2 | b4;   // 오른쪽 바이트·왼쪽 바이트의 4~7번 비트 = SR · SL · R(L) · ZR(ZL)
    const was = jc.hold || 0;
    jc.hold = btn | (side & 0x10 ? BTN.SR : 0) | (side & 0x20 ? BTN.SL : 0) | (side & 0x40 ? BTN.SHOULDER : 0) | (side & 0x80 ? BTN.TRIGGER : 0) | (b3 & 0x0c ? BTN.STICK : 0);
    jc.tap = (jc.tap || 0) | (jc.hold & ~was);
    const so = jc.kind === 'R' ? 8 : 5;   // 스틱 12비트 두 개: 왼쪽 스틱(조이콘 L) 5~7바이트, 오른쪽 스틱(조이콘 R) 8~10바이트. 가운데 약 2048
    const sx = d.getUint8(so) | ((d.getUint8(so + 1) & 0x0f) << 8), sy = (d.getUint8(so + 1) >> 4) | (d.getUint8(so + 2) << 4), rest = jc.rest || (jc.rest = {});
    const [rx, ry] = J.settle(rest, (sx - 2048) / 1400, (sy - 2048) / 1400, t); jc.stick = rest.off ? { x: 2048 + rx * 1400, y: 2048 + ry * 1400 } : { x: sx, y: sy };
    if (pressed && !navTook(jc, pressed)) emit('buttons', jc.player, pressed, jc);
    for (let k = 0; k < 3; k++) {
      const o = 12 + k * 12;
      const s = { ax: d.getInt16(o, true) * ACC, ay: d.getInt16(o + 2, true) * ACC, az: d.getInt16(o + 4, true) * ACC,   // g
        gx: d.getInt16(o + 6, true) * GYRO, gy: d.getInt16(o + 8, true) * GYRO, gz: d.getInt16(o + 10, true) * GYRO };    // 도/초
      if (!k && jc.last) for (let i = 1, n = lost * 3; i <= n; i++) {
        const m = {}; for (const c in s) m[c] = jc.last[c] + (s[c] - jc.last[c]) * i / (n + 1);
        J.sample(jc, Math.hypot(m.gx, m.gy, m.gz), t - (3 + n - i) * 0.005, m);
      }
      if (k === 2) { jc.last = s; jc.accel = { x: s.ax, y: s.ay, z: s.az }; jc.gyroDps = { x: s.gx, y: s.gy, z: s.gz }; }
      J.sample(jc, Math.hypot(s.gx, s.gy, s.gz), t - (2 - k) * 0.005, s);
    }
    feelHand(jc, t);
  };
  // 무선에서 빠진 신호 세기: 리포트 첫 바이트는 조이콘이 세는 시계 (신호 하나에 보통 3씩. 정품이 아니면 멈춰 있기도 해서, 늘 같은 만큼 느는 걸 보고 나서야 믿음)
  //  갑자기 두세 배로 늘었으면 그 사이 것이 빠진 것 → 위에서 앞뒤 값을 이어 채움. 그냥 두면 휘두르는 중에 빠진 만큼(하나에 5~10°) 팔이 덜 돈 줄 알아서, 굴린 공이 안 나가거나 라켓이 틀어짐
  function missed(jc, tick, since) {   // since = 바로 앞 신호가 온 지 몇 초
    const by = jc.tickBy, d = jc.tick === undefined ? 0 : (tick - jc.tick) & 255, k = by ? d / by : 0, n = Math.round(k) - 1; jc.tick = tick;
    if (k > 0.6 && k < 1.5) { jc.tickBy += (d - by) * 0.05; jc.tickOk = Math.min(60, jc.tickOk + 1); return 0; }
    if (jc.tickOk >= 30 && n >= 1 && n <= 12 && since < 1 && n * 0.015 < since + 0.15) { jc.tickOk -= 2; return n; }
    if (!(--jc.tickOk > 0)) { jc.tickBy = d; jc.tickOk = 0; }
    return 0;
  }

  // ---------- 쏠린 스틱 ----------
  //  닳은 스틱은 손을 떼도 가운데까지 안 돌아오고 조금 밀린 자리에 멈춤 (뗄 때마다 다른 자리, 조금씩 떨림) → 카트가 혼자 옆으로 가고, 볼링 조준이 흘러가고, 메뉴 칸이 주르륵 넘어감
  //  → 꼼짝 않고(±0.07) 머문 자리를 여섯 번까지 기억해서, 진짜 가운데부터 거기까지를 다 가운데로 봄. 그 바깥은 끝까지 밀면 그대로 ±1, 안 쏠린 쪽은 예전 그대로
  //  처음 알아채는 건 메뉴에서만 (1.2초): 경기 중엔 사람이 조금 밀고 있는 것일 수 있음. 알고 나면 경기 중에도 다시 찾고 (아는 자리면 바로, 그 근처면 0.8초), 여섯 번 내리 가운데로 잘 돌아오면 잊음
  const inMenu = () => !(N.pads && N.pads.busy && N.pads.busy()) || !!(N.couch && N.couch.open && N.couch.open());
  const cut = (v, lo, hi) => (v > hi ? (v - hi) / (1 - hi) : v < lo ? (v - lo) / (1 + lo) : 0);
  J.settle = function (s, x, y, t) {
    if (!s.list) Object.assign(s, { list: [], lo: [0, 0], hi: [0, 0], off: 0, mx: x, my: y, at: t, n: 0, seen: false });
    if (Math.abs(x - s.mx) > 0.07 || Math.abs(y - s.my) > 0.07) Object.assign(s, { mx: x, my: y, at: t, n: 0, seen: false });
    s.n = Math.min(60, s.n + 1); s.mx += (x - s.mx) / s.n; s.my += (y - s.my) / s.n;
    const stay = t - s.at, far = Math.hypot(s.mx, s.my);
    if (!s.seen && stay > 0.25 && far < 0.6 && (s.off || far >= 0.1)) {
      const m = far < 0.1 ? [0, 0] : [s.mx, s.my], out = Math.max(...[0, 1].map(i => Math.max(m[i] - s.hi[i], s.lo[i] - m[i])));   // 아는 범위에서 벗어난 만큼
      if ((stay > 1.2 && inMenu()) || (s.off && (out <= 0 || (out < 0.2 && stay > 0.8)))) {
        s.seen = true; s.list.push(m); if (s.list.length > 6) s.list.shift();
        s.off = Math.max(...s.list.map(p => Math.hypot(...p)));
        for (const i of [0, 1]) { const v = s.list.map(p => p[i]), hi = Math.max(...v), lo = Math.min(...v); s.hi[i] = hi > 0.05 ? hi + 0.04 : 0; s.lo[i] = lo < -0.05 ? lo - 0.04 : 0; }
      }
    }
    return s.off ? [clamp(cut(x, s.lo[0], s.hi[0]), -1, 1), clamp(cut(y, s.lo[1], s.hi[1]), -1, 1)] : [x, y];
  };

  // 손에 든 조이콘인가: 사람 손은 늘 조금씩 떨려서, 3초 넘게 전혀 안 움직이면 어딘가에 내려놓은 것으로 봄
  function feelHand(jc, t) {
    if (jc.seenT === undefined) jc.seenT = t;
    const stick = jc.stick && Math.max(Math.abs(jc.stick.x - 2048), Math.abs(jc.stick.y - 2048)) > 500;
    if (!jc.w || jc.hold || stick || Math.hypot(jc.w.x, jc.w.y, jc.w.z) > 0.05) jc.handT = t;   // 약 3도/초 (자이로 영점을 뺀 값)
  }
  const handAt = jc => (jc.handT === undefined ? -9 : jc.handT);
  J.inHand = function (jc, t = now()) { feelHand(jc, t); return t - handAt(jc) < 3; };
  // 내려놓고 다른 것(패드 · 키보드, usedT = 그걸 마지막에 쓴 때)으로 하는 중인가 → 그럼 핸들·라켓·안내를 그쪽으로
  J.laid = (jc, usedT, t = now()) => (jc.quiet ? usedT > jc.lastReport : !J.inHand(jc, t) && usedT > Math.max(jc.seenT, handAt(jc)));

  // 자이로 크기로 스윙 감지: 임계값을 넘으면 시작, 90ms 동안 최고값 = 세기, 최고점 시각 = 타이밍. 그때도 점점 빨라지는 중이면 가장 빠른 순간이 지날 때까지 (길어야 0.2초)
  //  다음 스윙은 멈칫한 뒤 · 반대쪽으로 돌 때(라켓을 둥글게 돌려 뒤로 뺐다가 바로 침) · 방금보다 훨씬 세질 때부터. 끝난 뒤 0.32초는 안 봄
  //  게임이 '뒤로 뺀 것'으로 보고 jc.cool = 0으로 해 두면 바로 다시 보고, 60°만 다른 쪽으로 돌아도 새 스윙으로 봄 (들어 올렸다 내리며 옆으로 침)
  // imu(샘플 하나: 가속도 g · 자이로 도/초)가 있으면 휘두른 방향도 구해서 jc.lastSpin·lastPath에 두고, 자세(jc.q)도 갱신
  //  jc.soft (0~1): 게임이 '지금 휘두를 때'라고 알려 주면 문턱이 그만큼 낮아짐 (살살 휘둘러도 앎. 세기는 0)
  // 문턱값은 예전 눈금(0.061도/초)에서 맞춘 420·170·1080을 실제 도/초로 바꾼 값 (느낌은 그대로)
  J.sample = function (jc, mag, t, imu) {
    if (imu) { track(jc, imu); orient(jc, imu); if (mag > 20) jc.spun = true; if (J.handlers.sample) emit('sample', jc, imu, mag, t); }
    jc.gyro = Math.max(mag, jc.gyro * 0.92);
    const sens = J.sensitivity, soft = jc.soft || 1, on = 482 * soft / sens, off = 195 * soft / sens;
    const m = jc.motion;
    if (m && m.active) {   // 휘두르는 동작 전체(판정 90ms를 넘어 팔로스루까지) 동안 돈 각도
      m.angle += mag * DT_IMU;
      if (mag < off) m.active = false;
    }
    if (jc.swinging) {
      if (imu) gather(jc, imu, mag);
      if (mag > jc.peak) { jc.peak = jc.dip = mag; jc.peakT = t; } else jc.dip = Math.min(jc.dip, mag);
      const dur = t - jc.swingStart;
      if (dur >= 0.09 && ((t - jc.peakT > 0.012 && mag <= jc.dip * 1.02) || dur >= 0.2 || turned(jc, 0.5))) {   // 가장 빠르거나, 같은 쪽으로 잠깐 느려졌다가 다시 빨라지는 중이면 기다림
        jc.swinging = false; jc.cool = t + 0.32;
        const pow = clamp((jc.peak * sens - 482) / 1239, 0, 1);
        const dir = swingDir(jc);
        jc.lastPow = pow; jc.lastSpin = dir.spin; jc.lastPath = dir.path; jc.lastSide = dir.side; jc.lastSwingT = now();
        emit('swing', jc.player, pow, jc.peakT, jc);
      }
    } else {
      if (mag < off || (!jc.armed && (mag > 1.25 * jc.peak || turned(jc, jc.cool ? -0.17 : 0.5)))) jc.armed = true;
      if (jc.armed && mag > on && t > jc.cool) {
        jc.swinging = true; jc.armed = false; jc.swingStart = t; jc.peak = jc.dip = mag; jc.peakT = t;
        jc.sw = { up: 0, abs: 0, ax: 0, w: 0, vert: 0, mag: 0, x: 0, y: 0, z: 0 };
        jc.motion = { active: true, angle: 0 };
        if (imu) gather(jc, imu, mag);
        emit('swingstart', jc.player, t, jc);
      }
    }
  };

  // ---------- 휘두른 방향 → 탑스핀 · 플랫 · 슬라이스 ----------
  //  조이콘 축: X = 긴 축(어깨 버튼 쪽이 +), Z = 앞면에 수직. 가속도·자이로는 같은 축 (오른손 법칙)
  //  1) up: 조이콘 기준으로 본 '위' 방향. 가만히 있을 땐 가속도(중력)로 맞추고, 움직이는 동안엔 자이로로 같이 돌림
  //  2) 라켓 머리 = 긴 축의 두 끝 중 스윙할 때 바깥으로 쏠리는(원심력) 쪽 → 쥐는 방향이 거꾸로여도 알아냄
  //  3) 라켓 머리가 움직이는 방향 = ω × 머리 방향. 그 위쪽 성분 = 올려 치기(+) / 깎아 치기(-)
  const DEG = Math.PI / 180, DT_IMU = 0.005;
  function track(jc, s) {
    const an = Math.hypot(s.ax, s.ay, s.az);
    let u = jc.up;
    if (!u) {
      if (an < 0.3) return;
      u = jc.up = { x: s.ax / an, y: s.ay / an, z: s.az / an }; jc.restX = u.x;
    }
    // 몸체가 ω로 돌면 고정된 '위' 벡터는 몸체 기준으로 반대로 돈다 (로드리게스 회전)
    const wx = s.gx * DEG, wy = s.gy * DEG, wz = s.gz * DEG, wn = Math.hypot(wx, wy, wz);
    if (wn > 1e-6) {
      const kx = wx / wn, ky = wy / wn, kz = wz / wn, th = -wn * DT_IMU, c = Math.cos(th), sn = Math.sin(th);
      const kd = kx * u.x + ky * u.y + kz * u.z;
      const cx = ky * u.z - kz * u.y, cy = kz * u.x - kx * u.z, cz = kx * u.y - ky * u.x;
      u.x = u.x * c + cx * sn + kx * kd * (1 - c);
      u.y = u.y * c + cy * sn + ky * kd * (1 - c);
      u.z = u.z * c + cz * sn + kz * kd * (1 - c);
    }
    if (wn < 1.2 && Math.abs(an - 1) < 0.15) {   // 거의 가만히 있음 → 중력 쪽으로 천천히 보정
      u.x += (s.ax / an - u.x) * 0.04; u.y += (s.ay / an - u.y) * 0.04; u.z += (s.az / an - u.z) * 0.04;
      jc.restX += (u.x - jc.restX) * 0.02;
    }
    const un = Math.hypot(u.x, u.y, u.z) || 1;
    u.x /= un; u.y /= un; u.z /= un;
  }
  function gather(jc, s, mag) {   // 스윙 중 샘플을 회전 속도의 세제곱으로 가중해서 모음 (가장 빠른 순간 = 타점 근처가 중심)
    const u = jc.up, sw = jc.sw;
    if (!u || !sw) return;
    const k = Math.pow(mag / 1000, 3);
    sw.up += k * (s.gz * u.y - s.gy * u.z);   // (ω × X축) · up — +X 끝이 위로 움직이는 빠르기
    sw.abs += k * Math.hypot(s.gy, s.gz);     // |ω × X축|
    sw.ax += k * (s.ax - u.x);                // 중력을 뺀 X축 가속도: 원심력 때문에 라켓 머리 쪽이 음수
    sw.vert += k * (s.gx * u.x + s.gy * u.y + s.gz * u.z);   // ω · up — 위에서 볼 때 반시계(+)로 돌면 포핸드
    sw.mag += k * mag;
    sw.w += k;
    if (jc.q) { const W = J.rateWorld(jc, TURN); sw.x += k * W.x; sw.y += k * W.y; sw.z += k * W.z; }
  }
  const TURN = { x: 0, y: 0, z: 0 };
  function turned(jc, k) {   // 이번(지난) 스윙과 다른 쪽으로 도는 중 (세상 기준 회전축 사이 각도의 cos가 k보다 작음)
    const a = jc.sw; if (!a || !jc.q) return false;
    const W = J.rateWorld(jc, TURN); return W.x * a.x + W.y * a.y + W.z * a.z < k * Math.hypot(W.x, W.y, W.z) * Math.hypot(a.x, a.y, a.z);
  }
  function swingDir(jc) {
    const sw = jc.sw;
    if (!sw || !jc.up || sw.abs < 1e-6) return { spin: null, path: null, side: null };
    const turn = sw.mag > 0 ? sw.vert / sw.mag : 0;   // 회전축이 얼마나 세로인지 (cos). 머리 위 스윙은 0 가까이
    const side = turn > 0.3 ? 'fh' : turn < -0.3 ? 'bh' : null;
    const ax = sw.ax / sw.w;
    const head = ax < -0.8 ? 1 : ax > 0.8 ? -1 : (jc.restX < -0.3 ? -1 : 1);   // 원심력이 약하면 쉴 때 위를 향한 끝을 머리로
    const path = clamp(head * sw.up / sw.abs, -1, 1);   // 라켓 머리가 지나간 길의 기울기 (sin)
    // 휘두르기 시작 무렵(타점 전)도 섞여서 실제 각도보다 작게 나옴 → 6°만 넘어도 기울여 친 것으로 봄
    let spin = 0.15;                                                                     // ±6° 안: 플랫
    if (path > 0.105) spin = 0.35 + 0.65 * clamp((path - 0.105) / 0.333, 0, 1);           // 올려 치기: 26°면 최대 탑스핀
    else if (path < -0.105) spin = -(0.35 + 0.65 * clamp((-path - 0.105) / 0.302, 0, 1)); // 깎아 치기: 24°면 최대 슬라이스
    return { spin, path, side };
  }
  J.swingDir = swingDir;

  // ---------- 자세 추적: 자이로를 적분하고, 손이 거의 멈췄을 땐 가속도(중력)로 기울기를 바로잡음 ----------
  //  가로 방향(어느 쪽이 앞인지)은 중력으로 알 수 없어서 게임이 '가만히 있을 때 가리키는 쪽'을 앞으로 삼음
  function orient(jc, s) {
    const an = Math.hypot(s.ax, s.ay, s.az);
    let q = jc.q;
    if (!q) {   // 처음: 지금 '위'(가속도) 방향이 세상 z가 되게만 맞춤
      if (an < 0.6 || an > 1.4) return;
      const ux = s.ax / an, uy = s.ay / an, uz = s.az / an;
      q = jc.q = uz < -0.999 ? [0, 1, 0, 0] : [1 + uz, uy, -ux, 0];
      norm4(q);
      jc.w = { x: 0, y: 0, z: 0 }; jc.bias = jc.bias || { x: 0, y: 0, z: 0 }; jc.gm = { x: s.gx, y: s.gy, z: s.gz }; jc.calm = 0;
      if (!jc.arm) jc.arm = { x: 1, y: 0, z: 0 };
      return;
    }
    // 자이로 영점: 거의 가만히(짧은 평균에서 2.5도/초 안 · 1g) 0.25초 넘게 있으면 평균 쪽으로 천천히
    const b = jc.bias, gm = jc.gm;
    gm.x += (s.gx - gm.x) * 0.08; gm.y += (s.gy - gm.y) * 0.08; gm.z += (s.gz - gm.z) * 0.08;
    const quiet = Math.hypot(s.gx - gm.x, s.gy - gm.y, s.gz - gm.z) < 2.5 && Math.abs(an - 1) < 0.06 && Math.hypot(gm.x, gm.y, gm.z) < 10;
    jc.calm = quiet ? jc.calm + 1 : 0;
    if (jc.calm > 50) { b.x += (gm.x - b.x) * 0.01; b.y += (gm.y - b.y) * 0.01; b.z += (gm.z - b.z) * 0.01; }
    const w = jc.w;
    w.x = (s.gx - b.x) * DEG; w.y = (s.gy - b.y) * DEG; w.z = (s.gz - b.z) * DEG;
    const wn = Math.hypot(w.x, w.y, w.z);
    const [qw, qx, qy, qz] = q;
    const vx = 2 * (qx * qz - qw * qy), vy = 2 * (qy * qz + qw * qx), vz = qw * qw - qx * qx - qy * qy + qz * qz;   // 세상 위 (몸체 기준)
    let cx = w.x, cy = w.y, cz = w.z;
    // 중력 보정 (마호니): 잰 위와 추정한 위가 어긋난 만큼 돌려 맞춤. 세게 휘두르는 중엔 원심력 때문에 거의 안 믿음
    const trust = an > 0.3 ? clamp(1 - Math.abs(an - 1) / 0.25, 0, 1) * (wn < 1.5 ? 1 : wn < 5 ? 0.25 : 0) : 0;
    if (trust > 0) {
      const ux = s.ax / an, uy = s.ay / an, uz = s.az / an, k = 1.2 * trust;
      cx += k * (uy * vz - uz * vy); cy += k * (uz * vx - ux * vz); cz += k * (ux * vy - uy * vx);
    }
    const cn = Math.hypot(cx, cy, cz);
    if (cn > 1e-9) {   // q ← q ⊗ (몸체 기준으로 cn·dt만큼 회전)
      const h = cn * DT_IMU / 2, sn = Math.sin(h) / cn, dw = Math.cos(h), dx = cx * sn, dy = cy * sn, dz = cz * sn;
      q[0] = qw * dw - qx * dx - qy * dy - qz * dz;
      q[1] = qw * dx + qx * dw + qy * dz - qz * dy;
      q[2] = qw * dy - qx * dz + qy * dw + qz * dx;
      q[3] = qw * dz + qx * dy - qy * dx + qz * dw;
      norm4(q);
    }
    learnGrip(jc, s, wn, vx, vy, vz);
    if (J.slowGrip) learnSlow(jc, s, wn, vx, vy, vz);
  }
  // 쥔 방법: 크게 휘두르는 동안 (가속도 − 중력) ≈ −ω²·(어깨→손). 4rad/s 넘게 돌 때 모아서 어깨→손 방향을 구함
  //  처음 한 번은 바로 따르고 그 뒤로는 조금씩 맞춤 (리모컨처럼 쥐어도 손목이 20~40° 꺾여 있음). 40° 넘게 다른 결과는 두 번 잇달아 비슷하게 나와야 바꿈
  const near = (a, b, cos) => a.x * b.x + a.y * b.y + a.z * b.z > cos;
  function blend(a, b, k) { const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k, n = Math.hypot(x, y, z) || 1; return { x: x / n, y: y / n, z: z / n }; }
  function learnGrip(jc, s, wn, vx, vy, vz) {
    const g = jc.grip || (jc.grip = { x: 0, y: 0, z: 0, w: 0, n: 0, to: null, odd: null });
    if (g.to) jc.arm = near(jc.arm, g.to, -0.5) ? blend(jc.arm, g.to, 0.06) : g.to;   // 화면 속 팔이 툭 튀지 않게 0.2초쯤에 걸쳐 (거의 정반대면 그냥 바로)
    if (wn > 4) { g.x -= (s.ax - vx) * 9.8; g.y -= (s.ay - vy) * 9.8; g.z -= (s.az - vz) * 9.8; g.w += wn * wn; g.n++; return; }
    if (wn > 2 || !g.n) return;
    const enough = g.n >= 24, r = enough ? Math.hypot(g.x, g.y, g.z) / g.w : 0;   // 어깨→손 거리 (m)
    if (enough && r > 0.22) takeArm(jc, { x: g.x / g.w / r, y: g.y / g.w / r, z: g.z / g.w / r }, 0.4);
    g.x = g.y = g.z = g.w = 0; g.n = 0;
  }
  function takeArm(jc, c, k) {   // c = 이번에 본 어깨→손, k = 믿는 정도
    const g = jc.grip;
    if (!g.to || near(c, g.to, 0.77)) { g.to = g.to ? blend(g.to, c, k) : c; g.odd = null; }
    else if (g.odd && near(c, g.odd, 0.87)) { g.to = blend(c, g.odd, 0.5); g.odd = null; }
    else g.odd = c;
    if (g.to.x < -0.5) jc.tip = -1; else if (g.to.x > 0) jc.tip = 1;
  }
  // 살살 움직여도 배움 (볼링만: J.slowGrip): 움직이는 동안 (가속도 − 중력) = α×r + ω×(ω×r) 에 가장 잘 맞는 r(도는 중심 → 손, 몸체 기준)을 최소제곱으로 구함
  //  4rad/s를 못 넘기는 살살 굴리기로도, 조준하려고 팔을 드는 것만으로도 팔이 뻗은 쪽을 앎. 손목만 까딱이면 r이 10cm도 안 되고, 걸음을 옮기면 잘 안 맞아서(fit) 안 씀
  function learnSlow(jc, s, wn, vx, vy, vz) {
    const g = jc.grip, m = g.m || (g.m = { S: [0, 0, 0, 0, 0, 0], b: [0, 0, 0], e: 0, n: 0, p: null, q: null, on: false, rest: 0 }), w = jc.w, S = m.S, b = m.b;
    const p = m.p, q = m.q; m.p = q; m.q = { x: w.x, y: w.y, z: w.z, ax: (s.ax - vx) * 9.8, ay: (s.ay - vy) * 9.8, az: (s.az - vz) * 9.8 };
    if (!p) return;
    m.rest = wn < 0.5 ? m.rest + 1 : 0;
    if (m.rest === 30 && !m.on) { S.fill(0); b.fill(0); m.e = m.n = 0; }   // 0.15초 멈췄으면 다음 움직임은 새로
    if (wn > 0.6 && Math.max(Math.abs(s.ax), Math.abs(s.ay), Math.abs(s.az)) < 7.5) {
      const X = (w.x - p.x) * 100, Y = (w.y - p.y) * 100, Z = (w.z - p.z) * 100, W = q.x * q.x + q.y * q.y + q.z * q.z;   // 가운데 샘플의 각가속도 (앞뒤 5ms)
      const M = [q.x * q.x - W, q.x * q.y - Z, q.x * q.z + Y, q.x * q.y + Z, q.y * q.y - W, q.y * q.z - X, q.x * q.z - Y, q.y * q.z + X, q.z * q.z - W], k = 0.997;
      const c = (i, j) => M[i] * M[j] + M[i + 3] * M[j + 3] + M[i + 6] * M[j + 6], d = i => M[i] * q.ax + M[i + 3] * q.ay + M[i + 6] * q.az;
      S[0] = S[0] * k + c(0, 0); S[1] = S[1] * k + c(0, 1); S[2] = S[2] * k + c(0, 2); S[3] = S[3] * k + c(1, 1); S[4] = S[4] * k + c(1, 2); S[5] = S[5] * k + c(2, 2);
      b[0] = b[0] * k + d(0); b[1] = b[1] * k + d(1); b[2] = b[2] * k + d(2); m.e = m.e * k + q.ax * q.ax + q.ay * q.ay + q.az * q.az; m.n = m.n * k + 1;
    }
    if (wn > 1) m.on = true;
    if (!m.on || wn > 0.7) return;
    m.on = false;   // 한 번 움직이고 멎음 (또는 되돌아오는 순간)
    const R = J.pivot(jc);
    if (!R || R.r > 0.15) g.moved = true;   // 손목만 까딱인 게 아니라 팔이 움직였음
    if (!R || R.n < 30 || R.r < 0.2 || R.r > 1.3 || R.fit < 0.9) return;
    const was = g.to; takeArm(jc, { x: R.x, y: R.y, z: R.z }, R.fit > 0.985 ? 0.7 : R.fit > 0.95 ? 0.4 : 0.2);
    if (!was || !near(jc.arm, g.to, 0.9)) jc.arm = { ...g.to };   // 처음 배웠거나 고쳐 쥐었으면 바로 (따라가는 0.2초 동안 엉뚱한 각도가 나와서 공이 나가거나 때를 놓침)
  }
  // 지금 움직임이 어디를 중심으로 도나: { x, y, z 중심 → 손 (몸체 기준, 길이 1), r 거리(m), fit 맞는 정도(1 = 딱 맞음), n 모은 샘플 }. 팔은 r 0.25~0.7, 손목만 까딱이면 0.1 아래
  J.pivot = function (jc) {
    const m = jc.grip && jc.grip.m; if (!m || m.n < 12) return null;
    const S = m.S, b = m.b, L = 0.02 * (S[0] + S[3] + S[5]) / 3, A = S[0] + L, B = S[1], C = S[2], D = S[3] + L, E = S[4], F = S[5] + L, c0 = D * F - E * E, c1 = C * E - B * F, c2 = B * E - C * D, det = A * c0 + B * c1 + C * c2;
    if (!(det > 1e-9)) return null;
    const x = (b[0] * c0 + b[1] * c1 + b[2] * c2) / det, y = (b[0] * c1 + b[1] * (A * F - C * C) + b[2] * (B * C - A * E)) / det, z = (b[0] * c2 + b[1] * (B * C - A * E) + b[2] * (A * D - B * B)) / det;
    const r = Math.hypot(x, y, z), sr = x * (S[0] * x + S[1] * y + S[2] * z) + y * (S[1] * x + S[3] * y + S[4] * z) + z * (S[2] * x + S[4] * y + S[5] * z), fit = (2 * (b[0] * x + b[1] * y + b[2] * z) - sr) / m.e;
    return { x: x / r, y: y / r, z: z / r, r, fit, n: m.n };
  };
  function norm4(q) { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= n; q[1] /= n; q[2] /= n; q[3] /= n; }
  // 몸체 벡터 → 세상 (z = 위)
  J.toWorld = function (jc, v, out = {}) {
    const [w, x, y, z] = jc.q;
    const tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x);
    out.x = v.x + w * tx + y * tz - z * ty; out.y = v.y + w * ty + z * tx - x * tz; out.z = v.z + w * tz + x * ty - y * tx;
    return out;
  };
  J.armWorld = (jc, out) => J.toWorld(jc, jc.arm || { x: 1, y: 0, z: 0 }, out);
  J.tipWorld = (jc, out) => J.toWorld(jc, { x: jc.tip || 1, y: 0, z: 0 }, out);
  J.rateWorld = (jc, out) => J.toWorld(jc, jc.w, out);
  // 긴 축의 어깨 버튼 쪽 끝이 수평에서 기운 만큼 (sin 값, + 위로. 모르면 null): 카트의 핸들
  //  가속도만 보면 급히 꺾을 때 손이 움직이는 힘이 섞여서 잠깐 반대쪽으로 튐 → 자이로를 섞은 자세로 봄. 자이로가 없는 조이콘(도는 걸 한 번도 못 봄: jc.spun)은 가속도로, 크게 흔드는 중엔 모름
  J.lean = function (jc) {
    const q = jc.q, a = jc.accel; if (q && jc.spun) return clamp(2 * (q[1] * q[3] - q[0] * q[2]), -1, 1);
    const an = a ? Math.hypot(a.x, a.y, a.z) : 0; return an < 0.5 || an > 1.6 ? null : clamp(a.x / an, -1, 1);
  };
  J.GYRO = GYRO; J.ACC = ACC;

  // ---------- 메뉴 고르기: 쥔 방향이 달라도 같은 자리면 같은 뜻 ----------
  //  레일(SL·SR 쪽 = 몸체 -Y)이 위를 보면 가로로 쥔 것. 카트는 가로가 기본이라 세로로 세웠을 때만 세로로 봄
  J.sideways = function (jc) {
    if (!jc.accel) return false;
    const a = jc.accel, an = Math.hypot(a.x, a.y, a.z);
    if (an < 0.5) return !!J.wheel;
    return J.wheel ? Math.abs(a.x) / an <= 0.86 : -a.y / an > 0.6;
  };
  //  가로로 쥐면 L은 반시계, R은 시계로 90° 돈 셈: 스틱·버튼 자리도 같이 돎 (둘 다 스틱이 왼쪽, 레일이 위)
  J.stickAxes = function (jc) {
    if (!jc.stick) return { x: 0, y: 0 };
    const x = clamp((jc.stick.x - 2048) / 1400, -1, 1), y = clamp((jc.stick.y - 2048) / 1400, -1, 1);
    if (!J.sideways(jc)) return { x, y };
    return jc.kind === 'L' ? { x: -y, y: x } : { x: y, y: -x };
  };
  const FACE = {   // 자리별 버튼 [오른쪽, 아래, 위, 왼쪽]
    R: [BTN.A, BTN.B, BTN.X, BTN.Y], Rs: [BTN.X, BTN.A, BTN.Y, BTN.B],
    L: [BTN.RIGHT, BTN.DOWN, BTN.UP, BTN.LEFT], Ls: [BTN.DOWN, BTN.LEFT, BTN.RIGHT, BTN.UP],
  };
  J.faceOf = function (jc, m) {
    const k = (jc.kind === 'L' ? 'L' : 'R') + (J.sideways(jc) ? 's' : ''), [right, down, up, left] = FACE[k];
    return { ok: !!(m & (right | up | left)), back: !!(m & down) };
  };

  J.tilt = pi => { const j = J.list.find(x => x.player === pi && x.ok); return j ? j.accel : null; };

  // 진동 데이터 인코딩 (JoyconLib 방식)
  J.rumbleBytes = function (lf, hf, amp) {
    if (amp <= 0) return [0x00, 0x01, 0x40, 0x40];
    lf = clamp(lf, 40.875885, 626.286133); hf = clamp(hf, 81.75177, 1252.572266); amp = clamp(amp, 0, 1);
    const hfE = (Math.round(32 * Math.log2(hf * 0.1)) - 0x60) * 4;
    const lfE = Math.round(32 * Math.log2(lf * 0.1)) - 0x40;
    let hfAmp;
    if (amp < 0.117) hfAmp = ((Math.log2(amp * 1000) * 32) - 0x60) / (5 - amp * amp) - 1;
    else if (amp < 0.23) hfAmp = ((Math.log2(amp * 1000) * 32) - 0x60) - 0x5c;
    else hfAmp = (((Math.log2(amp * 1000) * 32) - 0x60) * 2) - 0xf6;
    hfAmp = Math.max(0, Math.floor(hfAmp)) & 0xff;
    let lfAmp = Math.floor(hfAmp * 0.5);
    const parity = lfAmp % 2;
    if (parity > 0) lfAmp--;
    lfAmp = (lfAmp >> 1) + 0x40;
    if (parity > 0) lfAmp |= 0x8000;
    return [hfE & 0xff, (((hfE >> 8) & 0xff) + hfAmp) & 0xff, (lfE + ((lfAmp >> 8) & 0xff)) & 0xff, lfAmp & 0xff];
  };
  J.rumbleOne = async function (jc, amp, ms) {
    if (!jc.device || !jc.device.opened) return;
    const send = async b => {
      const data = new Uint8Array(9); data[0] = (J.pkt++) & 0x0f; data.set(b, 1); data.set(b, 5);
      try { await jc.device.sendReport(0x10, data); } catch (e) { /* 무시 */ }
    };
    await send(J.rumbleBytes(160, 320, amp));
    setTimeout(() => send([0x00, 0x01, 0x40, 0x40]), ms);
  };
  J.rumble = (pi, amp, ms) => { for (const jc of J.list) if (jc.player === pi) J.rumbleOne(jc, amp, ms); };
})();
