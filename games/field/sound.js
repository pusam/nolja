/* ============================================================
 * 동물 운동회 — 소리와 노래 (shared/audio.js에 보탬. 소리 파일 없이 그 자리에서 만듦, 가락은 모두 우리 것)
 *
 *  호루라기 whistle(길게) · 출발 총 gun() · 이긴 쪽 나팔 fanfare()
 *  달리기   foot(왼발인가, 세기) · hopUp() · touchDown() · trip() · neat(몇 번째) · baton(잘한 정도 0~3) · rocketStart()
 *  줄다리기 heave(몇 초 뒤, 크게) "영~차!"의 '차'가 정한 때에 울림 · drum(크게, 몇 초 뒤) · tugPull(잘한 정도 0~2) · slip()
 *  박       bagThrow() · bagHit(한가운데인가, 이어서 몇 번) · bagMiss() · crack() · burst()
 *  줄넘기   ropeSwish(한 바퀴 초) · ropeOver(몇 번째) 넘을 때마다 한 음씩 올라감 · ropeCaught()
 *  숟가락   ballDrop() · ballSave() · ballPick()
 *  노래     'fieldMarch' 메뉴 · 고르기 · 종목 소개 (행진곡) · 'fieldRace' 겨루는 동안 (빠른 것) · 'fieldEnd' 폐회식 (장엄하게)
 * ============================================================ */
(() => {
  'use strict';
  const A = window.Nolja.audio, mtof = m => 440 * Math.pow(2, (m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a), SCALE = [0, 2, 4, 7, 9], climb = n => 67 + SCALE[n % 5] + 12 * Math.min(2, Math.floor(n / 5));   // 다섯 음 계단
  const on = f => function (...a) { if (this.live()) f.call(this, this.ctx.currentTime + 0.005, ...a); };
  // 여럿이 외치는 말: 사람마다 톱니파 하나를 입 모양 둘로 거름. [시작, 길이, F1 처음·끝, F2 처음·끝, 크기, 높이 처음·끝(배)]
  const CROWD = [205, 252, 318];
  function shout(a, t, parts, hiss, vol) {
    const c = a.ctx; for (const base of CROWD) { const f0 = base * rnd(0.97, 1.03), late = rnd(0, 0.022); for (const [at, dur, a0, a1, b0, b1, v, p0, p1] of parts) { const o = c.createOscillator(), g = c.createGain(), t0 = t + at + late; o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * p0, t0); o.frequency.linearRampToValueAtTime(f0 * p1, t0 + dur); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(v * vol, t0 + 0.02); g.gain.setValueAtTime(v * vol, t0 + dur * 0.65); g.gain.linearRampToValueAtTime(0.0001, t0 + dur); g.connect(a.bus.crowd); for (const [f, e, Q, k] of [[a0, a1, 4.5, 1], [b0, b1, 7, 0.7]]) { const q = c.createBiquadFilter(), m = c.createGain(); q.type = 'bandpass'; q.Q.value = Q; q.frequency.setValueAtTime(f, t0); q.frequency.linearRampToValueAtTime(e, t0 + dur); m.gain.value = k; o.connect(q).connect(m).connect(g); } o.start(t0); o.stop(t0 + dur + 0.04); } }
    for (const [at, dur, freq, v] of hiss) a.noise(t + at, dur, freq, 1.2, v * vol, a.bus.crowd);
  }
  Object.assign(A, {
    whistle: on(function (t, long) {   // "삑!" · "삐이익!": 구슬이 구르며 떨리는 호루라기
      const c = this.ctx, dur = long ? 0.75 : 0.2, g = c.createGain(), o = c.createOscillator(), l = c.createOscillator(), d = c.createGain(), w = c.createGain(); o.type = 'square'; o.frequency.setValueAtTime(2250, t); o.frequency.linearRampToValueAtTime(2420, t + 0.05); o.frequency.setValueAtTime(2420, t + dur - 0.06); o.frequency.linearRampToValueAtTime(2150, t + dur); l.frequency.value = 34; d.gain.value = 130; l.connect(d).connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.036, t + 0.012); g.gain.setValueAtTime(0.036, t + dur - 0.05); g.gain.linearRampToValueAtTime(0.0001, t + dur); w.gain.value = 1; o.connect(w).connect(g).connect(this.bus.sfx); for (const n of [o, l]) { n.start(t); n.stop(t + dur + 0.03); } this.noise(t, dur, 4800, 2, 0.03);
    }),
    gun: on(function (t) { this.noise(t, 0.16, 1600, 0.5, 0.5, null, 'lowpass'); this.noise(t, 0.05, 3800, 0.6, 0.28, null, 'highpass'); this.tone(t, 190, 55, 0.18, 0.34, 'sine'); for (const [u, v] of [[0.17, 0.09], [0.31, 0.05], [0.47, 0.025]]) this.noise(t + u, 0.2, 900, 0.6, v, null, 'lowpass'); }),   // "땅!" + 산울림
    fanfare: on(function (t) { [[0, 67, 0.13], [0.14, 72, 0.13], [0.28, 74, 0.13], [0.42, 76, 0.24], [0.68, 74, 0.12], [0.82, 79, 0.75]].forEach(([u, n, d]) => { for (const [k, v] of [[0, 0.05], [-5, 0.03], [-12, 0.035]]) { this.tone(t + u, mtof(n + k), mtof(n + k), d + 0.06, v, 'sawtooth', this.warm(this.bus.sfx, 1), 0.012); } this.tone(t + u, mtof(n), mtof(n), d + 0.05, 0.05, 'sine', null, 0.01); }); this.noise(t + 0.82, 0.9, 6500, 0.6, 0.05, null, 'highpass'); }),
    foot: on(function (t, left, v = 1) { this.noise(t, 0.035, left ? 620 : 780, 1.3, 0.085 * v, null, 'lowpass'); this.tone(t, left ? 150 : 175, 80, 0.05, 0.06 * v, 'sine'); }),
    rocketStart: on(function (t) { this.noise(t, 0.3, 1300, 0.8, 0.12).frequency.exponentialRampToValueAtTime(3600, t + 0.26); this.tone(t, 420, 980, 0.22, 0.07, 'triangle'); }),
    hopUp: on(function (t) { this.tone(t, 330, 760, 0.13, 0.1, 'triangle'); this.tone(t, 660, 1500, 0.1, 0.025, 'sine'); }),
    touchDown: on(function (t) { this.noise(t, 0.06, 420, 0.9, 0.12, null, 'lowpass'); this.tone(t, 130, 70, 0.07, 0.09, 'sine'); }),
    trip: on(function (t) { for (const [u, f, v] of [[0, 900, 0.16], [0.07, 640, 0.13], [0.17, 760, 0.08]]) { this.noise(t + u, 0.06, f, 4, v); this.tone(t + u, f * 0.5, f * 0.36, 0.08, v * 0.5, 'square'); } this.tone(t + 0.02, 420, 170, 0.28, 0.06, 'triangle'); }),   // "우당탕"
    neat: on(function (t, n = 0) { const f = mtof(climb(n) + 12); this.tone(t, f, f, 0.22, 0.09, 'sine'); this.tone(t + 0.06, f * 1.5, f * 1.5, 0.3, 0.07, 'sine'); this.tone(t + 0.06, f * 3.01, f * 3.01, 0.12, 0.015, 'sine'); }),
    baton: on(function (t, g = 1) { this.noise(t, 0.03, 2600, 2, 0.2); this.noise(t + 0.012, 0.05, 1200, 1.4, 0.12); if (g === 0) { for (const [u, n] of [[0.03, 76], [0.1, 83]]) this.tone(t + u, mtof(n), mtof(n), 0.22, 0.09, 'triangle'); } else if (g === 1) this.tone(t + 0.03, mtof(76), mtof(76), 0.18, 0.07, 'triangle'); else if (g === 3) this.tone(t + 0.04, 260, 170, 0.22, 0.09, 'triangle'); }),
    heave: on(function (t, after = 0.4, big) { const lead = Math.min(after - 0.02, big ? 0.62 : 0.36); if (lead > 0.08) shout(this, t + after - lead, [[0, lead * 0.98, 430, 610, big ? 2100 : 1900, 1050, 0.34, 0.92, big ? 1.12 : 1]], [], big ? 0.7 : 0.5); shout(this, t + after, [[0.03, big ? 0.3 : 0.2, 860, 760, 1500, 1300, 0.62, 1.16, 0.92]], [[-0.035, 0.06, 3600, 0.16]], big ? 0.8 : 0.58); }),
    drum: on(function (t, big, after = 0) { t += after; this.tone(t, big ? 120 : 135, big ? 42 : 58, big ? 0.42 : 0.24, big ? 0.44 : 0.3, 'sine'); this.noise(t, 0.05, 500, 0.8, 0.14, null, 'lowpass'); this.tone(t, 240, 150, 0.06, 0.08, 'triangle'); }),
    tugPull: on(function (t, g = 1) { this.noise(t, 0.16, 520 + (2 - g) * 160, 1.6, 0.13, null).frequency.exponentialRampToValueAtTime(1100, t + 0.13); if (!g) { const f = mtof(84); this.tone(t, f, f, 0.16, 0.05, 'sine'); } }),   // 줄이 "뿌드득" 당겨지는 소리
    slip: on(function (t) { this.noise(t, 0.16, 900, 1.2, 0.1).frequency.exponentialRampToValueAtTime(320, t + 0.15); this.tone(t, 300, 190, 0.14, 0.04, 'triangle'); }),
    bagThrow: on(function (t) { this.noise(t, 0.16, 700, 1, 0.09).frequency.exponentialRampToValueAtTime(1900, t + 0.14); }),
    bagHit: on(function (t, core, n = 0) { this.noise(t, 0.09, core ? 900 : 620, 1, core ? 0.3 : 0.2, null, 'lowpass'); this.tone(t, core ? 260 : 210, 105, 0.12, core ? 0.2 : 0.13, 'sine'); this.noise(t + 0.01, 0.05, 3000, 2, 0.05); if (core) { const f = mtof(climb(Math.min(n, 12)) + 5); this.tone(t + 0.02, f, f, 0.2, 0.08, 'triangle'); this.tone(t + 0.02, f * 2, f * 2, 0.12, 0.025, 'sine'); } }),   // 팥이 든 주머니 "퍽"
    bagMiss: on(function (t) { this.noise(t, 0.07, 380, 0.9, 0.09, null, 'lowpass'); }),
    crack: on(function (t) { for (const u of [0, 0.035, 0.08, 0.1]) this.noise(t + u, 0.025, rnd(1800, 3200), 3, 0.16); }),
    burst: on(function (t) { this.noise(t, 0.3, 1200, 0.5, 0.42, null, 'lowpass'); this.noise(t, 0.08, 3000, 0.7, 0.2, null, 'highpass'); this.tone(t, 240, 60, 0.3, 0.3, 'sine'); [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => { const f = mtof(n), u = 0.08 + i * 0.055; this.tone(t + u, f, f, 0.35, 0.055, 'triangle'); this.tone(t + u, f * 2, f * 2, 0.18, 0.018, 'sine'); }); for (let i = 0; i < 10; i++) this.noise(t + 0.15 + i * 0.07, 0.04, rnd(5000, 9000), 2, 0.025, null, 'highpass'); }),   // "펑!" 반짝이가 쏟아짐
    ropeSwish: on(function (t, T = 1) { const d = Math.min(0.3, T * 0.32); this.noise(t - 0.004, d, 420, 1.1, 0.15).frequency.exponentialRampToValueAtTime(1500, t + d * 0.9); this.noise(t, 0.022, 1700, 1.5, 0.14); }),
    ropeOver: on(function (t, n = 1) { const f = mtof(climb((n - 1) % 15)); this.tone(t, f, f, 0.16, 0.075, 'triangle'); this.tone(t, f * 2, f * 2, 0.1, 0.02, 'sine'); if (n % 5 === 0) this.tone(t + 0.09, f * 1.5, f * 1.5, 0.26, 0.07, 'triangle'); }),
    ropeCaught: on(function (t) { this.noise(t, 0.12, 700, 1, 0.2, null, 'lowpass'); this.tone(t, 340, 120, 0.34, 0.12, 'triangle'); this.tone(t + 0.12, 250, 90, 0.3, 0.07, 'sine'); }),
    ballDrop: on(function (t) { let u = 0, d = 0.26; for (let i = 0; i < 6; i++) { this.tone(t + 0.22 + u, 980 - i * 40, 560, 0.05, 0.13 * Math.pow(0.72, i), 'sine'); this.noise(t + 0.22 + u, 0.015, 2600, 2, 0.05 * Math.pow(0.7, i)); u += d; d *= 0.62; } this.tone(t, 700, 330, 0.22, 0.06, 'triangle'); }),   // "앗 … 톡, 톡, 토도독"
    ballSave: on(function (t) { this.tone(t, 520, 830, 0.14, 0.06, 'sine'); this.tone(t + 0.1, 1040, 1250, 0.12, 0.03, 'sine'); }),
    ballPick: on(function (t) { this.tone(t, 420, 640, 0.09, 0.09, 'triangle'); this.tone(t + 0.08, 860, 860, 0.1, 0.05, 'sine'); }),
  });

  // ============================================================
  // 노래 (여덟 마디씩. 연주는 곡마다 스스로)
  // ============================================================
  const ch = (bass, ...keys) => ({ bass, keys });
  const snare = (a, t, v, out) => { a.noise(t, 0.09, 2100, 0.7, 0.1 * v, out); a.noise(t, 0.05, 6500, 0.7, 0.035 * v, out, 'highpass'); a.tone(t, 210, 160, 0.05, 0.05 * v, 'triangle', out); };
  const boom = (a, t, v, out) => a.tone(t, 118, 46, 0.16, 0.26 * v, 'sine', out);
  const tuba = (a, t, n, d, v, out) => { const f = mtof(n); a.tone(t, f, f, d, v, 'triangle', out, 0.012); a.tone(t, f, f, d * 0.8, v * 0.22, 'sawtooth', a.warm(out), 0.012); };
  const brass = (a, t, n, d, v, out) => { const f = mtof(n), w = a.warm(out, 1); a.tone(t, f * 0.985, f, d, v, 'sawtooth', w, 0.018); a.tone(t, f * 1.004, f * 1.004, d, v * 0.7, 'sawtooth', w, 0.022); a.tone(t, f, f, d, v * 1.1, 'sine', out, 0.012); };
  const bell = (a, t, n, v, out) => { const f = mtof(n); a.tone(t, f, f, 0.5, v, 'sine', out, 0.002); a.tone(t, f * 2.76, f * 2.76, 0.15, v * 0.22, 'sine', out, 0.002); };
  Object.assign(A.SONGS, {
    fieldMarch: {   // 운동장을 도는 행진곡: 쿵(튜바)·짝(작은북) + 나팔 가락 + 마디 끝마다 북 굴리기
      bpm: 118, db: 10.6, style: 'march', chords: [ch(48, 64, 67, 72), ch(43, 62, 65, 71), ch(48, 64, 67, 72), ch(41, 65, 69, 72), ch(40, 64, 67, 72), ch(50, 62, 66, 72), ch(43, 62, 65, 71), ch(48, 64, 67, 72)],
      melody: [[[0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 76, 2], [8, 79, 6], [14, 81, 2]], [[0, 83, 3], [3, 81, 1], [4, 79, 2], [6, 77, 2], [8, 74, 6]], [[0, 76, 3], [3, 77, 1], [4, 79, 2], [6, 76, 2], [8, 84, 4], [12, 83, 2], [14, 81, 2]], [[0, 81, 3], [3, 79, 1], [4, 77, 2], [6, 81, 2], [8, 84, 6]], [[0, 79, 2], [2, 79, 2], [4, 76, 2], [6, 79, 2], [8, 84, 3], [11, 83, 1], [12, 81, 2], [14, 79, 2]], [[0, 78, 3], [3, 79, 1], [4, 81, 2], [6, 78, 2], [8, 74, 4], [12, 76, 2], [14, 78, 2]], [[0, 79, 2], [2, 81, 2], [4, 83, 2], [6, 86, 2], [8, 84, 2], [10, 83, 2], [12, 81, 2], [14, 83, 2]], [[0, 84, 4], [4, 79, 2], [6, 76, 2], [8, 72, 6]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        if (s % 8 === 0) { tuba(a, t, chord.bass - (s ? 5 : 0), q * 0.8, 0.125, out); boom(a, t, 0.55, out); } if (s % 8 === 4) { for (const n of chord.keys) a.tone(t, mtof(n), mtof(n), 0.13, 0.034, 'triangle', out, 0.008); snare(a, t, 0.8, out); }
        if (s === 14 || s === 15) snare(a, t, 0.28, out); if (bar % 4 === 3 && s >= 8) snare(a, t, 0.15 + (s - 8) * 0.05, out); if (s === 0 && bar % 4 === 0) a.noise(t, 0.9, 6800, 0.6, 0.035, out, 'highpass');
        for (const [at, n, len] of notes) if (at === s) { const d = Math.min(0.7, len * q / 4 + 0.05); brass(a, t, n - 12, d, 0.034, out); a.tone(t, mtof(n), mtof(n), d * 0.9, 0.02, 'triangle', out, 0.012); if (bar % 8 > 3) bell(a, t, n + 12, 0.022, out); else if (len > 2) a.tone(t, mtof(n + 12), mtof(n + 12), d * 0.8, 0.014, 'sine', out, 0.02); }
      },
    },
    fieldRace: {   // 달리는 곡: 네 박 쿵쿵 · 엇박 짠짠 · 실로폰이 내달림
      bpm: 164, db: 6.9, style: 'galop', chords: [ch(50, 66, 69, 74), ch(45, 64, 67, 73), ch(43, 67, 71, 74), ch(45, 64, 67, 73), ch(50, 66, 69, 74), ch(47, 66, 71, 74), ch(40, 67, 71, 76), ch(50, 66, 69, 74)],
      melody: [[[0, 78, 2], [2, 79, 2], [4, 81, 2], [6, 78, 2], [8, 74, 2], [10, 76, 2], [12, 78, 2], [14, 74, 2]], [[0, 76, 2], [2, 78, 2], [4, 79, 2], [6, 76, 2], [8, 73, 2], [10, 74, 2], [12, 76, 4]], [[0, 79, 2], [2, 81, 2], [4, 83, 2], [6, 79, 2], [8, 86, 4], [12, 83, 2], [14, 79, 2]], [[0, 81, 2], [2, 83, 2], [4, 81, 2], [6, 79, 2], [8, 78, 2], [10, 76, 2], [12, 73, 2], [14, 76, 2]], [[0, 78, 2], [2, 79, 2], [4, 81, 2], [6, 86, 2], [8, 85, 2], [10, 86, 2], [12, 81, 4]], [[0, 83, 2], [2, 81, 2], [4, 83, 2], [6, 86, 2], [8, 83, 2], [10, 81, 2], [12, 78, 4]], [[0, 79, 2], [2, 78, 2], [4, 79, 2], [6, 83, 2], [8, 81, 2], [10, 79, 2], [12, 76, 2], [14, 73, 2]], [[0, 74, 3], [3, 76, 1], [4, 78, 2], [6, 81, 2], [8, 86, 4], [12, 81, 2], [14, 86, 2]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        if (s % 4 === 0) { boom(a, t, s % 8 ? 0.5 : 0.65, out); tuba(a, t, chord.bass - (s % 8 ? 5 : 0), q * 0.45, 0.12, out); } if (s % 4 === 2) { for (const n of chord.keys) a.tone(t, mtof(n), mtof(n), 0.085, 0.03, 'triangle', out, 0.004); a.noise(t, 0.04, 7500, 0.8, 0.022, out, 'highpass'); }
        if (s === 4 || s === 12) snare(a, t, 0.75, out); if (bar % 4 === 3 && s > 9) snare(a, t, 0.2 + (s - 9) * 0.05, out); if (s === 0 && bar % 4 === 0) a.noise(t, 0.6, 7000, 0.6, 0.03, out, 'highpass');
        for (const [at, n, len] of notes) if (at === s) { const f = mtof(n); a.tone(t, f, f, Math.min(0.3, len * q / 4 + 0.1), 0.085, 'triangle', out, 0.002); a.tone(t, f * 3, f * 3, 0.05, 0.026, 'sine', out, 0.002); if (len > 2) brass(a, t, n - 12, len * q / 4, 0.02, out); }
      },
    },
    fieldEnd: {   // 폐회식: 느린 행진 · 두툼한 화음 · 나팔과 종
      bpm: 90, db: 9.8, style: 'march', chords: [ch(41, 60, 65, 69), ch(40, 60, 64, 67), ch(38, 62, 65, 69), ch(46, 62, 65, 70), ch(45, 60, 65, 69), ch(43, 62, 67, 70), ch(48, 60, 64, 70), ch(41, 60, 65, 69)],
      melody: [[[0, 69, 4], [4, 72, 4], [8, 77, 6], [14, 76, 2]], [[0, 76, 4], [4, 72, 4], [8, 79, 6], [14, 77, 2]], [[0, 77, 3], [3, 76, 1], [4, 74, 4], [8, 81, 6], [14, 79, 2]], [[0, 77, 4], [4, 74, 4], [8, 70, 4], [12, 74, 4]], [[0, 72, 4], [4, 77, 4], [8, 81, 6], [14, 82, 2]], [[0, 82, 3], [3, 81, 1], [4, 79, 4], [8, 74, 4], [12, 77, 4]], [[0, 76, 4], [4, 79, 4], [8, 82, 3], [11, 81, 1], [12, 79, 2], [14, 76, 2]], [[0, 77, 10]]],
      play(a, { s, bar, t, out, chord, q, notes }) {
        if (s === 0) for (const n of chord.keys) for (const k of [0.997, 1.004]) a.tone(t, mtof(n) * k, mtof(n) * k, q * 4.1, 0.018, 'sawtooth', a.warm(out), 0.25); if (s % 8 === 0) { tuba(a, t, chord.bass - (s ? 5 : 0), q * 1.5, 0.125, out); boom(a, t, 0.6, out); }
        if (s === 4 || s === 12) snare(a, t, 0.55, out); if (s === 6 || s === 7) snare(a, t, 0.2, out); if (bar === 6 && s >= 8) a.tone(t, 92, 78, 0.12, 0.05 + (s - 8) * 0.012, 'sine', out); if (s === 0 && bar % 8 === 0) a.noise(t, 1.4, 6200, 0.6, 0.045, out, 'highpass');
        for (const [at, n, len] of notes) if (at === s) { const d = Math.min(1.6, len * q / 4 + 0.08); brass(a, t, n - 12, d, 0.034, out); brass(a, t, n, d, 0.018, out); if (len > 3) bell(a, t, n + 12, 0.03, out); }
      },
    },
  });
})();
