/* ============================================================
 * 하늘섬 골프 — 소리와 노래 (shared/audio.js에 보탬. 소리 파일 없이 그 자리에서 만듦, 가락은 모두 우리 것)
 *
 *  채       gfWhoosh(세기) 휘두르는 바람 · gfHit('wood' | 'iron' | 'putt' | 'sand', 세기, 딱 맞았나) · gfClub() 채를 바꿈 · gfMeter(칸) 막대가 여덟째마다 한 음씩 · gfSet() 세기를 정함 · gfNice() 정통으로 맞았을 때 반짝
 *  공       gfBounce('green' | 'grass' | 'sand', 빠르기 0~1) · gfCup() 홀에 "또르르 통" · gfPin() 깃대에 "땡" · gfLip() 홀 가장자리 "또륵" · gfLeaf() 나뭇잎 · gfTrunk() 나무줄기 · gfRing() 돌고리를 지남 · gfGem() 수정 나무에 맞음
 *           gfSplash() 물에 퐁당 · gfFall() 구름 아래로 "휘이잉" · gfLoon() 풍선이 공을 데려옴
 *  점수     gfScore(파보다 몇 타) 홀을 마쳤을 때 짧은 가락 (홀인원은 -9) · gfTurn(누구) 차례가 바뀜
 *  노래     'golfMenu' 메뉴 · 고르기 · 결과 (산들바람 보사노바) · 'golfDay' 낮의 섬 (하프와 종) · 'golfNight' 해 질 녘과 밤의 섬 (오르골)
 * ============================================================ */
(() => {
  'use strict';
  const A = window.Nolja.audio, mtof = m => 440 * Math.pow(2, (m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a);
  const on = f => function (...a) { if (this.live()) f.call(this, this.ctx.currentTime + 0.005, ...a); };
  const slide = (n, t, f, sec) => { n.frequency.exponentialRampToValueAtTime(f, t + sec); return n; };
  Object.assign(A, {
    gfWhoosh: on(function (t, v = 0.6) { const d = 0.26 - v * 0.08; slide(this.noise(t, d, 500 + v * 300, 1.1, 0.05 + v * 0.13), t, 1700 + v * 2200, d * 0.6); slide(this.noise(t + d * 0.55, d * 0.7, 1500 + v * 1300, 1, 0.03 + v * 0.06), t + d * 0.55, 420, d * 0.65); }),
    gfHit: on(function (t, kind, v = 0.7, good) {
      const k = 0.35 + v * 0.65; if (kind === 'putt') { this.tone(t, 920, 640, 0.05, 0.16 * (0.6 + v * 0.5), 'triangle'); this.noise(t, 0.018, 2300, 1.6, 0.11); this.tone(t, 300, 210, 0.05, 0.06, 'sine'); return; }
      if (kind === 'sand') { this.noise(t, 0.05, 900, 0.8, 0.3 * k, null, 'lowpass'); this.noise(t + 0.01, 0.3, 3400, 0.7, 0.17 * k); this.noise(t + 0.05, 0.42, 5200, 0.6, 0.07 * k, null, 'highpass'); this.tone(t, 170, 80, 0.12, 0.2 * k, 'sine'); return; }
      if (kind === 'wood') { this.noise(t, 0.02, 3600, 0.9, 0.5 * k, null, 'highpass'); this.tone(t, 1750, 1180, 0.06, 0.2 * k, 'triangle'); this.tone(t, 880, 520, 0.09, 0.22 * k, 'triangle'); this.tone(t, 2640, 2500, 0.11, 0.045 * k, 'sine'); this.tone(t, 210, 85, 0.11, 0.24 * k, 'sine'); }   // "따악!"
      else { this.noise(t, 0.022, 2700, 1, 0.42 * k, null, 'highpass'); this.tone(t, 1320, 820, 0.05, 0.18 * k, 'triangle'); this.tone(t, 3140, 3060, 0.09, 0.03 * k, 'sine'); this.tone(t, 180, 70, 0.1, 0.24 * k, 'sine'); this.noise(t + 0.015, 0.09, 620, 0.9, 0.17 * k, null, 'lowpass'); }   // "착!" 하고 잔디가 함께
      if (good) this.gfNice();
    }),
    gfNice: on(function (t) { [88, 92, 95].forEach((n, i) => { const f = mtof(n), u = t + 0.05 + i * 0.05; this.tone(u, f, f, 0.42, 0.042, 'sine'); this.tone(u, f * 2.01, f * 2.01, 0.16, 0.012, 'sine'); }); }),
    gfSet: on(function (t) { this.tone(t, 1180, 1180, 0.05, 0.1, 'triangle'); this.tone(t, 590, 590, 0.05, 0.05, 'sine'); }),
    gfMeter: on(function (t, k) { const f = mtof([67, 69, 71, 72, 74, 76, 77, 79, 81][Math.min(8, k)]); this.tone(t, f, f, 0.07, 0.03, 'sine', null, 0.006); }),
    gfClub: on(function (t) { this.noise(t, 0.03, 4200, 3, 0.07); this.tone(t, 2350, 2200, 0.09, 0.035, 'sine'); this.tone(t + 0.045, 3120, 3000, 0.1, 0.028, 'sine'); this.noise(t + 0.045, 0.02, 5200, 3, 0.04); }),   // "찰칵"
    gfTurn: on(function (t, p) { for (const [u, n] of p ? [[0, 71], [0.1, 76]] : [[0, 76], [0.1, 71 + 12]]) { const f = mtof(n); this.tone(t + u, f, f, 0.26, 0.09, 'triangle'); this.tone(t + u, f * 2, f * 2, 0.14, 0.024, 'sine'); } }),
    gfBounce: on(function (t, kind, v = 0.5) { const k = 0.25 + v * 0.75; if (kind === 'sand') { this.noise(t, 0.12, 700, 0.8, 0.26 * k, null, 'lowpass'); this.noise(t + 0.01, 0.2, 3800, 0.7, 0.1 * k); return; } const g = kind === 'green'; this.noise(t, 0.05, g ? 520 : 760, 0.9, 0.24 * k, null, 'lowpass'); this.tone(t, g ? 190 : 230, 90, 0.07, 0.16 * k, 'sine'); if (!g) this.noise(t, 0.06, 2600, 1, 0.05 * k); }),
    gfCup: on(function (t) {   // 홀 벽을 돌며 떨어지다가 바닥에서 통, 통
      let u = 0; for (let i = 0; i < 7; i++) { const f = 1500 - i * 95; this.tone(t + u, f, f * 0.82, 0.035, 0.075, 'triangle'); this.noise(t + u, 0.012, 3400, 2, 0.05); u += 0.052 - i * 0.004; } u += 0.03; for (const [d, v] of [[0, 1], [0.12, 0.55], [0.2, 0.28]]) { this.tone(t + u + d, 330, 245, 0.16, 0.24 * v, 'triangle'); this.tone(t + u + d, 660, 520, 0.08, 0.07 * v, 'sine'); this.noise(t + u + d, 0.025, 1300, 1.4, 0.13 * v); }
    }),
    gfPin: on(function (t) { for (const [f, v, d] of [[1870, 0.09, 0.7], [2960, 0.048, 0.5], [4410, 0.024, 0.3]]) this.tone(t, f, f * 0.998, d, v, 'sine', null, 0.001); this.noise(t, 0.015, 5000, 1.4, 0.16); }),
    gfLip: on(function (t) { [1250, 1080, 1190, 980].forEach((f, i) => { this.tone(t + i * 0.045, f, f * 0.85, 0.035, 0.08, 'triangle'); }); this.noise(t, 0.02, 3000, 2, 0.05); }),
    gfLeaf: on(function (t) { for (let i = 0; i < 9; i++) this.noise(t + i * 0.028 + rnd(0, 0.018), 0.045, rnd(2600, 6200), 1.6, rnd(0.05, 0.14)); this.noise(t, 0.3, 1500, 0.7, 0.07); }),
    gfTrunk: on(function (t) { this.tone(t, 640, 380, 0.07, 0.3, 'triangle'); this.tone(t, 250, 170, 0.12, 0.2, 'sine'); this.noise(t, 0.03, 1500, 1.4, 0.26); this.tone(t + 0.13, 520, 330, 0.06, 0.08, 'triangle'); }),   // "딱!"
    gfRing: on(function (t) { [79, 83, 86, 91, 95].forEach((n, i) => { const f = mtof(n); this.tone(t + i * 0.055, f, f, 0.55, 0.05, 'sine'); this.tone(t + i * 0.055, f * 2.76, f * 2.76, 0.14, 0.012, 'sine'); }); this.noise(t, 0.5, 6500, 0.7, 0.03, null, 'highpass'); }),
    gfGem: on(function (t) { [96, 91, 99, 103].forEach((n, i) => { const f = mtof(n), u = t + i * 0.04; this.tone(u, f, f, 0.5 - i * 0.06, 0.05, 'sine', null, 0.001); this.tone(u, f * 2.76, f * 2.76, 0.12, 0.014, 'sine', null, 0.001); }); this.noise(t, 0.02, 6000, 1.6, 0.12); }),   // 유리에 "챙!"
    gfSplash: on(function (t) { this.tone(t, 420, 130, 0.12, 0.24, 'sine'); slide(this.noise(t, 0.4, 1100, 0.6, 0.3), t, 3200, 0.3); this.noise(t + 0.1, 0.6, 4600, 0.7, 0.09, null, 'highpass'); for (let i = 0; i < 5; i++) { const f = rnd(420, 900); this.tone(t + 0.28 + i * rnd(0.06, 0.1), f, f * 1.7, 0.06, 0.055, 'sine'); } }),
    gfFall: on(function (t) { this.tone(t, 1500, 260, 1.15, 0.062, 'sine', null, 0.05); this.tone(t, 1512, 262, 1.15, 0.03, 'triangle', null, 0.05); slide(this.noise(t + 0.2, 1.1, 1400, 0.8, 0.05), t + 0.2, 300, 1); this.noise(t + 1.15, 0.35, 500, 0.6, 0.12, null, 'lowpass'); }),
    gfLoon: on(function (t) { [72, 76, 79, 84].forEach((n, i) => { const f = mtof(n); this.tone(t + i * 0.13, f * 0.97, f, 0.24, 0.07, 'triangle', null, 0.02); this.tone(t + i * 0.13, f * 2, f * 2, 0.14, 0.016, 'sine'); }); slide(this.noise(t, 0.7, 900, 0.9, 0.03), t, 1900, 0.6); }),
    gfScore: on(function (t, d) {   // 좋을수록 높이, 길게
      const run = d <= -9 ? [67, 72, 76, 79, 84, 88, 91, 96] : d <= -2 ? [67, 72, 76, 79, 84, 88] : d === -1 ? [72, 76, 79, 84] : d === 0 ? [72, 76, 79] : d === 1 ? [72, 74] : [67, 65], gap = d < 0 ? 0.085 : 0.12, last = run.length - 1;
      run.forEach((n, i) => { const f = mtof(n), u = t + i * gap, L = i === last ? (d < 0 ? 0.9 : 0.42) : 0.2; this.tone(u, f, f, L, d > 0 ? 0.075 : 0.1, 'triangle', null, 0.006); this.tone(u, f * 2, f * 2, L * 0.6, 0.026, 'sine'); }); if (d < 0) { const u = t + last * gap; for (const n of [60, 64, 67, 72]) this.tone(u, mtof(n), mtof(n), 1, 0.05, 'triangle', null, 0.015); this.noise(u, 1, 7000, 0.6, 0.045, null, 'highpass'); if (d < -1) for (let i = 0; i < 10; i++) { const f = mtof(96 + [0, 4, 7, 12][Math.floor(Math.random() * 4)]); this.tone(u + 0.15 + i * 0.075, f, f, 0.3, 0.018, 'sine'); } }
    }),
  });

  // ============================================================
  // 노래 (여덟 마디씩. 연주는 곡마다 스스로)
  // ============================================================
  const ch = (bass, ...keys) => ({ bass, keys });
  const pluck = (a, t, n, v, out, d = 0.34) => { const f = mtof(n); a.tone(t, f, f, d, v, 'triangle', out, 0.003); a.tone(t, f * 2.002, f * 2.002, d * 0.4, v * 0.3, 'sine', out, 0.002); a.tone(t, f * 4.01, f * 4.01, 0.04, v * 0.14, 'sine', out, 0.001); };   // 나일론 줄을 튕기는 소리
  const bass = (a, t, n, d, v, out) => { const f = mtof(n); a.tone(t, f, f, d, v, 'triangle', out, 0.01); a.tone(t, f, f, d * 0.7, v * 0.6, 'sine', out, 0.01); };
  const pipe = (a, t, n, d, v, out) => { const f = mtof(n); a.tone(t, f * 0.975, f, d, v, 'sine', out, 0.035); a.tone(t, f * 2, f * 2, d * 0.8, v * 0.16, 'sine', out, 0.04); a.noise(t, Math.min(0.09, d), f * 2.2, 3, v * 0.35, out); };   // 휘파람
  const bell = (a, t, n, v, out, d = 1) => { const f = mtof(n); a.tone(t, f, f, d, v, 'sine', out, 0.002); a.tone(t, f * 2.76, f * 2.76, d * 0.24, v * 0.2, 'sine', out, 0.002); a.tone(t, f * 5.4, f * 5.4, 0.06, v * 0.08, 'sine', out, 0.001); };
  const air = (a, t, keys, d, v, out) => { for (const n of keys) for (const k of [0.997, 1.0035]) a.tone(t, mtof(n) * k, mtof(n) * k, d, v, 'sawtooth', a.warm(out), d * 0.3); };
  Object.assign(A.SONGS, {
    golfMenu: {   // 보사노바: 엇박 기타 · 둥- 둥둥 베이스 · 휘파람
      bpm: 112, db: 8, style: 'bossa', chords: [ch(41, 60, 65, 69, 76), ch(38, 60, 65, 69, 74), ch(43, 62, 65, 70, 74), ch(48, 64, 67, 70, 74), ch(41, 60, 65, 69, 76), ch(45, 60, 64, 67, 72), ch(46, 62, 65, 69, 74), ch(48, 64, 67, 70, 74)],
      melody: [[[0, 72, 3], [3, 74, 1], [4, 77, 4], [8, 76, 2], [10, 74, 2], [12, 72, 4]], [[0, 69, 3], [3, 72, 1], [4, 74, 6], [12, 72, 2], [14, 69, 2]], [[0, 70, 3], [3, 72, 1], [4, 74, 4], [8, 77, 2], [10, 74, 2], [12, 70, 4]], [[0, 72, 6], [8, 67, 2], [10, 70, 2], [12, 72, 2], [14, 74, 2]], [[0, 77, 3], [3, 76, 1], [4, 77, 4], [8, 81, 4], [12, 79, 2], [14, 77, 2]], [[0, 76, 3], [3, 74, 1], [4, 72, 6], [12, 76, 2], [14, 79, 2]], [[0, 81, 2], [2, 79, 2], [4, 77, 2], [6, 74, 2], [8, 77, 4], [12, 74, 2], [14, 77, 2]], [[0, 79, 4], [4, 76, 2], [6, 74, 2], [8, 72, 6]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        if (s === 0) bass(a, t, chord.bass, q * 1.3, 0.13, out); if (s === 6) bass(a, t, chord.bass + 7, q * 0.4, 0.08, out); if (s === 8) bass(a, t, chord.bass + 7, q * 1.3, 0.11, out); if (s === 14) bass(a, t, chord.bass, q * 0.4, 0.08, out);
        if ((bar % 2 ? [0, 4, 7, 10, 14] : [0, 3, 6, 10, 12]).includes(s)) chord.keys.forEach((n, i) => pluck(a, t + i * 0.006, n, 0.036, out, 0.26)); a.noise(t, 0.028, 7600, 0.9, s % 4 === 2 ? 0.026 : s % 2 ? 0.007 : 0.013, out, 'highpass'); if (s === 4 || s === 12 || (bar % 2 && s === 7)) { a.noise(t, 0.02, 2500, 3, 0.05, out); a.tone(t, 1650, 1500, 0.025, 0.02, 'triangle', out); }
        for (const [at, n, len] of notes) if (at === s) { const d = Math.min(1, len * q / 4 + 0.05); pipe(a, t, n, d, 0.085, out); if (bar > 3) pipe(a, t, n - 12, d, 0.03, out); }
      },
    },
    golfDay: {   // 낮의 섬: 하프가 오르내리고 가끔 종. 겨눌 때 방해되지 않게 조용히
      bpm: 86, db: 5.2, style: 'breeze', chords: [ch(38, 62, 66, 69, 73, 76), ch(47, 62, 66, 69, 74, 78), ch(43, 62, 66, 67, 71, 74), ch(45, 62, 64, 69, 73, 76), ch(42, 61, 64, 69, 73, 76), ch(47, 62, 66, 69, 74, 78), ch(40, 62, 64, 67, 71, 74), ch(45, 61, 64, 67, 73, 76)],
      melody: [[[0, 81, 4], [4, 78, 4], [8, 74, 8]], [[4, 78, 4], [8, 76, 2], [10, 74, 6]], [[0, 79, 4], [4, 78, 2], [6, 74, 2], [8, 71, 8]], [[4, 76, 4], [8, 73, 2], [10, 76, 6]], [[0, 81, 4], [4, 85, 4], [8, 83, 2], [10, 81, 6]], [[0, 78, 4], [4, 83, 8], [12, 81, 2], [14, 78, 2]], [[0, 79, 4], [4, 78, 2], [6, 76, 2], [8, 71, 8]], [[0, 73, 4], [4, 76, 4], [8, 81, 8]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        const K = chord.keys, seq = [0, 1, 2, 3, 4, 3, 2, 1]; if (s % 2 === 0) pluck(a, t, K[seq[s / 2]] - (s === 0 ? 12 : 0), s % 8 ? 0.05 : 0.066, out, 0.8); if (s === 0) { bass(a, t, chord.bass, q * 3, 0.1, out); air(a, t, K.slice(0, 3), q * 4, 0.0075, out); } if (s === 10) bass(a, t, chord.bass + 7, q * 1.2, 0.05, out);
        if (s % 4 === 2) a.noise(t, 0.05, 6800, 0.7, 0.008, out, 'highpass'); for (const [at, n, len] of notes) if (at === s) { bell(a, t, n, 0.062, out, Math.min(1.8, len * q / 4 + 0.5)); if (bar % 4 === 2) bell(a, t + 0.03, n + 12, 0.018, out, 0.6); }
      },
    },
    golfNight: {   // 해 질 녘과 밤의 섬: 느린 오르골 · 포근한 화음
      bpm: 74, db: 4.6, style: 'lull', chords: [ch(39, 63, 67, 70, 74), ch(43, 62, 65, 70, 74), ch(44, 60, 63, 67, 72), ch(46, 62, 65, 68, 72), ch(48, 60, 63, 67, 70), ch(43, 62, 65, 70, 74), ch(44, 60, 63, 68, 72), ch(46, 62, 65, 68, 74)],
      melody: [[[0, 79, 4], [4, 82, 4], [8, 87, 8]], [[0, 86, 4], [4, 82, 4], [8, 79, 8]], [[0, 80, 4], [4, 84, 4], [8, 87, 4], [12, 84, 4]], [[0, 82, 8], [10, 77, 2], [12, 79, 2], [14, 80, 2]], [[0, 79, 4], [4, 84, 4], [8, 87, 6], [14, 86, 2]], [[0, 82, 4], [4, 79, 4], [8, 74, 8]], [[0, 75, 4], [4, 80, 4], [8, 84, 4], [12, 82, 2], [14, 80, 2]], [[0, 77, 4], [4, 80, 4], [8, 74, 8]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        if (s === 0) { air(a, t, chord.keys, q * 4.2, 0.0115, out); bass(a, t, chord.bass, q * 3.4, 0.11, out); } if (s === 8) bass(a, t, chord.bass + 12, q * 1.6, 0.045, out); if (s % 4 === 2) pluck(a, t, chord.keys[(s >> 2) % 4] + 12, 0.026, out, 0.7);
        for (const [at, n, len] of notes) if (at === s) { const d = Math.min(2, len * q / 4 + 0.7); bell(a, t, n, 0.066, out, d); a.tone(t, mtof(n - 12), mtof(n - 12), d * 0.6, 0.022, 'triangle', out, 0.01); } if (s === 12 && bar % 4 === 3) for (let i = 0; i < 4; i++) bell(a, t + i * 0.09, 86 + [0, 5, 8, 12][i], 0.014, out, 0.7);
      },
    },
  });
})();
