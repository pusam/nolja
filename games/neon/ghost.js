/* ============================================================
 * 네온 드리프트 — 유령 차: 가장 빨랐던 달리기를 적어 두었다가 그대로 되살림 (화면·소리 없이 숫자만)
 *
 *  적기     const r = GH.recorder();  걸음마다 r.push(차, t)     t = 출발부터 몇 초. 0.1초마다 한 칸 (칸이 걸음 사이에 오면 앞뒤를 이어서)
 *  담기     GH.pack(r, { t, laps, … }) → 저장할 것             한 칸에 12바이트 → 세 바퀴에 20KB쯤
 *  펴기     GH.open(저장한 것) → 테이프 (모양이 이상하면 null)
 *  되살리기 GH.put(테이프, 차, t)   그때의 자리 · 빠르기 · 기울기 · 드리프트 · 부스트 · 묘기를 차에 넣음
 *           GH.when(테이프나 적는 중인 것, s)   출발선부터 s m인 자리를 지난 때 (초)
 *  보관     GH.load(코스 id, 바퀴 수, 길 길이) · GH.peek(코스 id, 바퀴 수) 이름과 시간만 · GH.save(코스 id, 바퀴 수, 담은 것)     neon.tape.city.3 처럼 코스와 바퀴 수마다 하나
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, STEP = 0.1, WHEEL = 0.355, STORE = window.Nolja && window.Nolja.store;
  // 적는 것: [이름, 바이트, 1이 몇 눈금인가]. s는 앞 칸에서 얼마나 나아갔나로 적음
  const LINES = [['s', 2, 1000], ['d', 2, 1000], ['h', 2, 1000], ['dir', 1, 110], ['slip', 1, 110], ['roll', 1, 900], ['pitch', 1, 700], ['steer', 1, 120]], SIZE = 12;   // 마지막 한 바이트는 표시들 (묘기 · 드리프트 · 부스트 · 브레이크)
  const flagsOf = c => (c.trick + 3) | (c.drift + 1) << 3 | (c.boost > 0.3 ? 32 : 0) | (c.brakeV > 0.5 ? 64 : 0) | (c.air ? 128 : 0);

  function recorder() {
    const r = { n: 0, f: [] }, was = {}; for (const [k] of LINES) r[k] = []; let t0 = null;
    r.push = (c, t) => {
      for (; r.n * STEP <= t + 1e-9; r.n++) { const q = t0 === null || t <= t0 ? 1 : (r.n * STEP - t0) / (t - t0); for (const [k] of LINES) r[k].push(t0 === null ? c[k] : was[k] + (c[k] - was[k]) * q); r.f.push(flagsOf(c)); }
      t0 = t; for (const [k] of LINES) was[k] = c[k];
    };
    return r;
  }

  // ---------- 작은 글 덩어리로 (base64) ----------
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', BACK = {}; for (let i = 0; i < 64; i++) BACK[ABC[i]] = i;
  function text(b) { let out = ''; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | b[i + 1] << 8 | b[i + 2]; out += ABC[v >> 18] + ABC[v >> 12 & 63] + ABC[v >> 6 & 63] + ABC[v & 63]; } return out; }   // 한 칸이 12바이트라 늘 셋씩 나누어떨어짐
  function bytes(s) { const n = s.length / 4 | 0, b = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { const v = BACK[s[i * 4]] << 18 | BACK[s[i * 4 + 1]] << 12 | BACK[s[i * 4 + 2]] << 6 | BACK[s[i * 4 + 3]]; b[i * 3] = v >> 16; b[i * 3 + 1] = v >> 8 & 255; b[i * 3 + 2] = v & 255; } return b; }

  function pack(r, more) {
    const b = new Uint8Array(r.n * SIZE), v = new DataView(b.buffer), s0 = Math.round(r.s[0] * 1000) / 1000; let at = s0;
    for (let i = 0; i < r.n; i++) {
      let o = i * SIZE; for (const [k, size, unit] of LINES) { const top = size === 2 ? 32767 : 127, x = k === 's' ? r.s[i] - at : r[k][i], q = Math.max(-top, Math.min(top, Math.round(x * unit))); if (k === 's') at += q / unit; if (size === 2) v.setInt16(o, q); else v.setInt8(o, q); o += size; }
      b[o] = r.f[i];
    }
    return Object.assign({ v: 1 }, more, { s0, n: r.n, data: text(b) });
  }
  const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
  function open(p) {
    if (!p || p.v !== 1 || !num(p.t, 5, 3600) || !num(p.s0, -200, 200) || !num(p.n, 20, 40000) || typeof p.data !== 'string' || p.data.length !== p.n * SIZE / 3 * 4 || !/^[A-Za-z0-9+/]*$/.test(p.data) || !Array.isArray(p.laps) || !p.laps.every(x => num(x, 1, 3600)) || (p.n + 2) * STEP < p.t) return null;
    const b = bytes(p.data), v = new DataView(b.buffer), T = Object.assign({}, p, { data: '', f: new Uint8Array(p.n), from: new Int32Array(p.n), to: new Int32Array(p.n) }); for (const [k] of LINES) T[k] = new Float64Array(p.n); let at = p.s0;
    for (let i = 0; i < p.n; i++) { let o = i * SIZE; for (const [k, size, unit] of LINES) { const x = (size === 2 ? v.getInt16(o) : v.getInt8(o)) / unit; T[k][i] = k === 's' ? at += x : x; o += size; } T.f[i] = b[o]; }
    for (let i = 0; i < p.n;) { let j = i + 1; const w = T.f[i] & 7; while (j < p.n && (T.f[j] & 7) === w) j++; for (; i < j; i++) { T.to[i] = j; T.from[i] = i === 0 || (T.f[i - 1] & 7) !== w ? i : T.from[i - 1]; } }   // 묘기 하나가 몇째 칸부터 몇째 칸까지인가
    return T;
  }

  // ---------- 되살리기 ----------
  const curve = (l, i, q) => { const n = l.length, a = l[i], b = l[i + 1], m = (b - l[Math.max(0, i - 1)]) / (i ? 2 : 1), k = (l[Math.min(n - 1, i + 2)] - a) / (i + 2 < n ? 2 : 1), u = q * q, w = u * q; return (2 * w - 3 * u + 1) * a + (w - 2 * u + q) * m + (3 * u - 2 * w) * b + (w - u) * k; };   // 칸 사이를 매끄럽게 (앞뒤 칸의 기울기를 이어서)
  function put(T, c, t) {
    const x = Math.max(0, t) / STEP, i = Math.min(T.n - 2, Math.floor(x)), q = x - i, over = Math.max(0, q - 1), p = Math.min(1, q), mix = k => T[k][i] + (T[k][i + 1] - T[k][i]) * p, on = bit => ((T.f[i] & bit ? 1 : 0) * (1 - p) + (T.f[i + 1] & bit ? 1 : 0) * p), run = (T.s[i + 1] - T.s[i]) / STEP;
    c.s = curve(T.s, i, p) + over * STEP * run; c.d = curve(T.d, i, p); c.h = Math.max(0, curve(T.h, i, p)); for (const k of ['dir', 'slip', 'roll', 'pitch', 'steer']) c[k] = mix(k);   // over: 다 적은 뒤에는 그 빠르기로 곧장
    c.v = run / Math.max(0.3, Math.cos(c.dir)); c.spin = c.s / WHEEL; c.boost = on(32); c.brakeV = on(64); c.air = !!(T.f[i] & 128); c.drift = (T.f[i] >> 3 & 3) - 1;
    c.trick = over ? 0 : (T.f[i] & 7) - 3; c.trickN = Math.max(STEP, (T.to[i] - T.from[i]) * STEP); c.trickT = (i - T.from[i] + p) * STEP; return c;
  }
  function when(T, s) {   // s가 늘 커지지는 않아도(뒤에서 받히면 조금 물러남) 가장 가까운 칸으로
    let a = 0, b = T.n - 1; if (b < 1) return 0; if (s >= T.s[b]) { const v = (T.s[b] - T.s[b - 1]) / STEP; return b * STEP + (s - T.s[b]) / Math.max(5, v); } while (b - a > 1) { const m = (a + b) >> 1; if (T.s[m] <= s) a = m; else b = m; }
    const w = T.s[b] - T.s[a]; return (a + (w > 1e-6 ? Math.max(0, Math.min(1, (s - T.s[a]) / w)) : 0)) * STEP;
  }

  // ---------- 보관 ----------
  const keyOf = (id, laps) => `neon.tape.${id}.${laps}`;
  function load(id, laps, len) { const p = STORE ? STORE.get(keyOf(id, laps), null) : null; if (!p || typeof p !== 'object' || Math.abs(p.len - len) > 0.5 || !Array.isArray(p.laps) || p.laps.length !== laps) return null; const T = open(p); return T && T.s[T.n - 1] > len * laps - 60 ? T : null; }   // 코스 길이가 달라졌으면(고친 코스) 못 씀
  const peek = (id, laps) => { const p = STORE ? STORE.get(keyOf(id, laps), null) : null; return p && typeof p === 'object' && num(p.t, 5, 3600) ? p : null; };   // 메뉴에 적을 이름과 시간만
  const save = (id, laps, p) => { if (STORE) STORE.set(keyOf(id, laps), p); };

  ND.ghost = { STEP, recorder, pack, open, put, when, load, peek, save, keyOf };
})();
