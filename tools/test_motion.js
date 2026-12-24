// 조이콘 자세 추적 테스트: 가짜 조이콘(tools/joysim.js)으로 몸짓을 만들어 넣고, 화면 속 팔이 따라갈 값이 맞는지 확인
//  실행: node tools/test_motion.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const SIM = require('./joysim.js');
const root = path.join(__dirname, '..');
let now = 1.0;
const sandbox = { console, Math, performance: { now: () => now * 1000 }, setTimeout: () => 0, setInterval: () => 0 };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'shared/joycon.js'), 'utf8'), sandbox);
const J = sandbox.Nolja.joycon;
console.log('문법 OK');

let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const R = Math.PI / 180;
const newJc = kind => ({ player: 0, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: {}, kind });
function feed(jc, motion, dur, opt = {}, each) {
  const reps = SIM.reports(motion, dur, Object.assign({ kind: jc.kind }, opt));
  reps.forEach((dv, i) => { now += 0.015; if (opt.lose && opt.lose(i)) return; J.report(jc, { reportId: 0x30, data: dv }); if (each) each((i + 1) * 0.015, jc); });   // lose(i): i번째 신호가 무선에서 빠짐
}
// 팔 각도: 어깨→손(세상)을 앞 방향 기준으로 (0 아래 · + 앞 · - 뒤)
const armDeg = (jc, h = [1, 0]) => { const A = J.armWorld(jc, {}); return Math.atan2(A.x * h[0] + A.y * h[1], -A.z) / R; };
const smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };

// 1) 가만히: 기울기가 바로 맞고, 자이로 영점이 어긋나 있어도 곧 잡힘
for (const kind of ['R', 'L']) {
  const jc = newJc(kind);
  const still = SIM.bowl(() => 30);
  feed(jc, still, 3, { bias: [35, -28, 50] });   // 약 2.5 · 2 · 3.5도/초 어긋남
  const A = J.armWorld(jc, {}), fromDown = Math.acos(-A.z) / R;   // 가로 방향은 게임이 정하니까 아래에서 벌어진 각도만
  assert(jc.q && Math.abs(fromDown - 30) < 2, `${kind} 조이콘: 30° 앞으로 든 팔을 가만히 들고 있으면 아래에서 ${fromDown.toFixed(1)}° (2° 안)`);
  const b = jc.bias;
  assert(Math.abs(b.x - 35 * J.GYRO) < 0.3 && Math.abs(b.y + 28 * J.GYRO) < 0.3 && Math.abs(b.z - 50 * J.GYRO) < 0.3, `${kind}: 자이로 영점 어긋남을 3초 안에 찾음 (${(b.x / J.GYRO).toFixed(0)}, ${(b.y / J.GYRO).toFixed(0)}, ${(b.z / J.GYRO).toFixed(0)} 눈금)`);
}

// 2) 볼링 스윙을 따라감: 앞(80°) → 뒤(-75°) → 앞(110°). 휘두르는 동안 팔 각도가 실제와 몇 도 안에서 같이 감
{
  const th = t => t < 0.6 ? 80 : t < 1.2 ? 80 - 155 * smooth((t - 0.6) / 0.6) : t < 1.65 ? -75 + 185 * smooth((t - 1.2) / 0.45) : 110;
  for (const kind of ['R', 'L']) for (const heading of [0, 70]) {
    const jc = newJc(kind);
    let worst = 0, h = null;
    feed(jc, SIM.bowl(th, { heading }), 2.2, {}, (t, j) => {
      if (t < 0.3) return;
      if (!h) { const A = J.armWorld(j, {}), n = Math.hypot(A.x, A.y); h = [A.x / n, A.y / n]; }   // 게임처럼: 앞으로 든 조이콘이 가리키는 가로 방향 = 앞
      worst = Math.max(worst, Math.abs(armDeg(j, h) - th(t)));
    });
    assert(worst < 6, `${kind} 조이콘 · 서 있는 방향 ${heading}°: 볼링 스윙 내내 팔 각도 오차 ${worst.toFixed(1)}° (6° 안)`);
  }
}

// 3) 손목 비틀기·휘두르는 방향이 세상 기준 회전 속도로 그대로 나옴
{
  const jc = newJc('R');
  const twist = t => t < 0.9 ? 0 : -70 * smooth((t - 0.9) / 0.25);   // 위에서 볼 때 시계 방향으로 70°
  let maxTw = 0;
  feed(jc, SIM.bowl(() => 0, { twist }), 1.4, {}, (t, j) => { const A = J.armWorld(j, {}), W = J.rateWorld(j, {}); maxTw = Math.min(maxTw, (W.x * A.x + W.y * A.y + W.z * A.z) * -1); });
  assert(maxTw < -3, `손목을 위에서 볼 때 시계 방향으로 비틀면 위쪽 축 기준 회전이 음수 (최대 ${(maxTw / R).toFixed(0)}도/초)`);
}

// 4) 망치 쥐듯(팔에 수직으로) 쥐어도 뒤로·앞으로 크게 휘두르면 쥔 방법을 알아내서 팔 각도가 맞음 (몸짓은 끊김 없이 이어서)
{
  const jc = newJc('R');
  const back = t => t < 0.5 ? 10 : 10 - 85 * smooth((t - 0.5) / 0.5);                       // 뒤로만 (1.0초에 -75°)
  const swing = t => t < 1.0 ? back(t) : t < 1.4 ? -75 + 175 * smooth((t - 1.0) / 0.4) : t < 2.0 ? 100 - 90 * smooth((t - 1.4) / 0.6) : 10 + 70 * smooth((t - 2.0) / 0.8);   // 앞으로 → 내림 → 가슴 앞으로 듦 (2.8초에 80°)
  const after = t => t < 0.6 ? 80 : t < 1.2 ? 80 - 155 * smooth((t - 0.6) / 0.6) : t < 1.65 ? -75 + 185 * smooth((t - 1.2) / 0.45) : 110;
  const all = t => t < 1.6 ? back(t) : t < 2.6 ? back(1.6) + (10 - back(1.6)) * smooth((t - 1.6) / 1.0) : t < 5.4 ? swing(t - 2.6) : after(t - 5.4);
  let before = null, after1 = null, worst = 0, h = null;
  feed(jc, SIM.bowl(all, { grip: 'hammer' }), 7.6, {}, (t, j) => {
    if (!before && t > 0.4) before = Math.acos(-J.armWorld(j, {}).z) / R;
    if (!after1 && t > 2.5) after1 = { ...j.arm };
    if (t < 5.7) return;
    if (!h) { const A = J.armWorld(j, {}), n = Math.hypot(A.x, A.y); h = [A.x / n, A.y / n]; }
    worst = Math.max(worst, Math.abs(armDeg(j, h) - after(t - 5.4)));
  });
  assert(Math.abs(before - 100) < 5, `망치 쥐기는 처음엔 팔이 앞을 가리키는 것으로 보임 (아래에서 ${before.toFixed(0)}°, 실제 팔은 10°)`);
  assert(Math.abs(after1.y) > 0.95 && (jc.tip || 1) === 1, `뒤로 크게 한 번 돌리기만 해도 어깨→손 방향을 몸체 Y축으로 알아냄 (${after1.y.toFixed(2)}). 조이콘이 가리키는 쪽은 그대로`);
  assert(Math.abs(jc.arm.y) > 0.95, `뒤로·앞으로 휘두른 뒤에도 그대로 (${jc.arm.x.toFixed(2)}, ${jc.arm.y.toFixed(2)}, ${jc.arm.z.toFixed(2)})`);
  assert(worst < 10, `그다음 스윙은 팔 각도 오차 ${worst.toFixed(1)}° (10° 안)`);
  const jc2 = newJc('L');
  const cyc = t => { const u = t % 3.6; return u < 2.8 ? swing(u) : 80 - 70 * smooth((u - 2.8) / 0.8); };   // 끊김 없이 되풀이
  feed(jc2, SIM.bowl(cyc), 10.8);
  assert(jc2.arm.x > 0.995, `보통으로(손끝 쪽을 가리키게) 쥐면 몇 번을 휘둘러도 그대로 (${(Math.acos(Math.min(1, jc2.arm.x)) / R).toFixed(1)}° 안)`);
  // 리모컨처럼 손목을 꺾어 쥐거나 거꾸로 쥠: 팔이 뻗은 쪽은 한 번 휘두르면 맞고, 조이콘이 가리키는 쪽(테니스 라켓)은 거꾸로 쥐었을 때만 뒤집힘
  const off = [-25, 20, 35, 50, 175].map(bend => {
    const j3 = newJc(bend === 35 ? 'L' : 'R'); let h3 = null, w3 = 0;
    feed(j3, SIM.bowl(cyc, { bend }), 7.2, {}, (t, j) => {
      if (t < 2.7) return;
      const A = J.armWorld(j, {}), n = Math.hypot(A.x, A.y); if (!h3) h3 = [A.x / n, A.y / n];   // 2.7초: 가슴 앞으로 든 팔
      w3 = Math.max(w3, Math.abs(Math.atan2(A.x * h3[0] + A.y * h3[1], -A.z) / R - cyc(t)));
    });
    return { w: w3, tip: j3.tip };
  });
  assert(off.every(o => o.w < 10), `손목을 -25·20·35·50° 꺾어 쥐거나 거꾸로 쥐어도 한 번 휘두르고 나면 팔 각도가 맞음 (오차 ${off.map(o => o.w.toFixed(1) + '°').join(' ')})`);
  assert(off.map(o => o.tip).join(' ') === '1 1 1 1 -1', `조이콘이 가리키는 쪽은 그대로, 거꾸로 쥐었을 때만 반대쪽 끝 (${off.map(o => o.tip).join(' ')})`);
}

// 5) 스윙 감지(테니스·카트에서 쓰는 것)는 예전 느낌 그대로: 세게 휘두르면 swing 이벤트와 세기
{
  const jc = newJc('R');
  let got = null;
  J.on('swing', (pi, pow) => { got = pow; });
  feed(jc, SIM.bowl(t => (t < 0.3 ? 0 : -80 * Math.sin(Math.PI * Math.min(1, (t - 0.3) / 0.3)))), 1.0);
  assert(got !== null && got > 0.2, `빠르게 휘두르면 'swing' 이벤트 (세기 ${got === null ? '-' : got.toFixed(2)})`);
}

// 6) 버튼: 누르는 중(hold)과, 눌렀다 바로 떼도 남는 것(tap: 카트가 읽고 지움)
{
  const jc = newJc('R'), say = (b2, b3 = 0) => { const d = new DataView(new ArrayBuffer(48)); d.setUint8(2, b2); d.setUint8(3, b3); d.setInt16(16, 4096, true); now += 0.015; J.report(jc, { reportId: 0x30, data: d }); };
  say(0); say(0x40); const down = jc.hold; say(0);
  assert(down === J.BTN.SHOULDER && jc.hold === 0 && jc.tap === J.BTN.SHOULDER, 'R을 눌렀다 바로 떼도 누른 것이 남음');
  jc.tap = 0; say(0x80); say(0x80); jc.tap = 0; say(0x80);
  assert(jc.hold === J.BTN.TRIGGER && jc.tap === 0, '누르고 있는 것은 새로 누른 것으로 안 침');
}

// 7) 살살 움직여도 팔이 뻗은 쪽을 배움 (볼링만: J.slowGrip). 손목만 까딱이거나 걸음을 옮기는 건 팔로 안 봄
{
  J.slowGrip = true;
  const down = jc => Math.acos(Math.max(-1, Math.min(1, -J.armWorld(jc, {}).z))) / R, seg = K => t => { let i = 1; while (i < K.length - 1 && t > K[i][0]) i++; const [a, b] = [K[i - 1], K[i]]; return a[1] + (b[1] - a[1]) * smooth((t - a[0]) / (b[0] - a[0])); };
  const grips = [['R', { bend: 35 }], ['L', { bend: 50, twist: () => 70 }], ['R', { grip: 'hammer' }], ['L', { grip: 'hammer', twist: () => -60 }]];
  const err = (K, end) => grips.map(([kind, o]) => { const jc = newJc(kind), th = seg(K); feed(jc, SIM.bowl(th, o), end); return jc.grip.to ? Math.abs(down(jc) - Math.abs(th(end))) : 99; });
  const up = err([[0, 0], [0.8, 0], [1.3, 45], [1.8, 45]], 1.7), soft = err([[0, 0], [0.8, 0], [1.35, -45], [2.05, 60], [2.5, 60]], 2.4);
  assert(up.every(e => e < 6), `팔을 45°까지 한 번 들기만 해도 어떻게 쥐었든 팔이 뻗은 쪽을 앎 (팔 각도 오차 ${up.map(e => e.toFixed(1) + '°').join(' ')})`);
  assert(soft.every(e => e < 6), `4rad/s를 못 넘기는 살살 굴리기로도 (오차 ${soft.map(e => e.toFixed(1) + '°').join(' ')})`);
  const hand = (turn, move) => t => { const a = turn(t) * R, x = move(t); return { top: [Math.cos(a), 0, Math.sin(a)], face: [-Math.sin(a), 0, Math.cos(a)], p: [x + 0.07 * Math.cos(a), 0, 1 + 0.07 * Math.sin(a)] }; };   // 손목(주먹 가운데에서 7cm)만 도는 손
  const wrist = newJc('R'); feed(wrist, hand(seg([[0, 0], [0.5, 0], [0.8, 50], [1.2, -40], [1.6, 30], [2, 0]]), () => 1), 1.55);
  const wr = J.pivot(wrist); feed(wrist, hand(() => 0, () => 1), 0.5);
  assert(wr && wr.r < 0.12 && !wrist.grip.to, `손목만 까딱이면 도는 중심이 손목이라(${wr ? (wr.r * 100).toFixed(0) : '-'}cm) 팔로 안 봄`);
  const step = newJc('R'); feed(step, hand(seg([[0, 0], [0.5, 0], [0.9, 25], [1.3, 0]]), seg([[0, 0], [0.4, 0], [0.9, 0.6], [1.4, 0.6]])), 1.8);
  assert(!step.grip.to, '손을 까딱이며 걸음을 옮겨도 팔로 안 봄');
  J.slowGrip = false;
  const off = newJc('R'); feed(off, SIM.bowl(seg([[0, 0], [0.8, 0], [1.3, 45], [1.8, 45]]), { bend: 35 }), 1.7);
  assert(!off.grip.to, '다른 게임에서는 예전처럼 크게 휘둘러야 배움');
}

// 8) 무선에서 신호가 빠져도 팔이 안 틀어짐: 조이콘 시계가 두세 배로 뛰면 그만큼 앞뒤 값을 이어 채움. 시계가 멈춘 조이콘(정품이 아닌 것)은 건드리지 않음
{
  const th = t => t < 0.9 ? 80 : t < 1.5 ? 80 - 155 * smooth((t - 0.9) / 0.6) : t < 1.95 ? -75 + 185 * smooth((t - 1.5) / 0.45) : 110;
  const lose = i => i > 55 && (i % 9 === 0 || (i >= 112 && i < 115));   // 아홉에 하나 + 앞으로 휘두르는 가운데 셋 잇달아
  const real = J.sample; let n = 0; J.sample = (...a) => { n++; real(...a); };
  const go = clock => { const jc = newJc('R'); let worst = 0, h = null; n = 0;
    feed(jc, SIM.bowl(th), 2.1, { clock, lose }, (t, j) => { if (t < 0.5) return; if (!h) { const A = J.armWorld(j, {}), k = Math.hypot(A.x, A.y); h = [A.x / k, A.y / k]; } worst = Math.max(worst, Math.abs(armDeg(j, h) - th(t))); });
    return { worst, n }; };
  const a = go({ n: 250 }), b = go(null), sent = Math.floor(2.1 / 0.015 + 1e-6), got = Array.from({ length: sent }, (_, i) => i).filter(i => !lose(i)).length;
  assert(a.worst < 6 && a.n === sent * 3, `신호가 ${sent - got}개 빠져도 휘두르는 내내 팔 각도 오차 ${a.worst.toFixed(1)}° (6° 안. 안 메우면 ${b.worst.toFixed(0)}°)`);
  assert(b.n === got * 3, '시계가 멈춘 조이콘은 온 신호만 그대로 씀');
  let k = 7; const wild = { get n() { return k; }, set n(v) { k = (k * 73 + 41) & 255; } }; go(wild);
  assert(n === got * 3, `시계가 제멋대로인 조이콘도 그대로 (${n}개)`);
  J.sample = real;
}

// 9) 멈추지 않고 뒤로 뺐다가 바로 쳐도, 게임이 뺀 것을 넘기면(jc.cool = 0) 이어서 진짜로 친 순간과 방향을 알려 줌 · 점점 빨라지는 스윙은 가장 빠른 순간 · 살살 휘두른 건 게임이 기다릴 때(jc.soft)만
{
  const swings = (opt, soft, skip = true) => {   // 1.5초에 가장 빠르게 휘두름
    const jc = newJc('R'), out = [], t0 = now, m = SIM.tennis(1, 1.5, opt); if (soft) jc.soft = soft;
    J.on('swing', (pi, pow, t, j) => { out.push({ at: t - t0 - 1.5, side: j.lastSide, pow }); if (skip) j.cool = 0; });
    feed(jc, m, m.end); J.on('swing', () => {}); return out;
  };
  const show = l => l.map(o => `${o.at.toFixed(2)}초 ${o.side}`).join(' · ') || '없음', hit = l => l.find(o => Math.abs(o.at) < 0.03 && o.side === 'fh');
  for (const [name, opt] of [['둥글게 돌려', { lift: 45 }], ['머리 옆까지 들었다가', { lift: 85, backV: 600 }], ['급히 뺐다가', { v: 1200, past: 50, back: 70, backV: 800 }], ['크고 느긋하게', { v: 650, back: 130, past: 90, hold: 0.3, backV: 300 }]]) {
    const l = swings(opt); assert(hit(l), `${name} 쳐도 진짜로 친 순간과 방향을 앎 (${show(l)})`);
  }
  const slow = { v: 330, backV: 260, hold: 0.3 }, off = swings(slow), on = swings(slow, 0.55);
  assert(!off.length && hit(on) && hit(on).pow === 0, `살살 휘두른 건 게임이 기다릴 때만 앎 (평소 ${show(off)} → ${show(on)})`);
}

console.log(`\n${pass}개 통과, ${fail}개 실패`);
if (fail) process.exit(1);
