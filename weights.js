/* 친구를구해줘AI 우선순위 가중치 모듈 v2 (프로토타입)
 * 묶음 7개 각각 4단계(가장 중요함 / 중요함 / 덜 중요함 / 중요하지 않음) → 영역 27개 가중치(합 39).
 * 배수는 연구 근거 없는 설계 판단입니다(매칭 알고리즘 기획안 v1, 여성 덱 기획안 v4).
 * 브라우저(window.Weights)와 Node(module.exports) 양쪽에서 동작. 외부 의존성 없음. */
(function (root) {
  'use strict';
  var TOTAL = 39;
  var STORAGE_KEY = 'chingu-priority-v2';
  var SCHEMA_VERSION = 2;
  var DOMAIN_SHARE_CAP = 0.4;     // 한 영역이 전체의 40%를 넘지 않음
  var INTIMACY_DOMAIN = 3;

  // 단계 배수. 기본값은 중요함(×1). '중요하지 않음'도 0이 아니어야 상대 방향 점수가 비지 않음.
  // 성적 취향만 가장 중요함(×9)이고 나머지가 중요함(×1)이면 성적 취향 비중 18/55 ≈ 32.7% (목표 30~35%).
  var LEVELS = [
    { id: 'top',  label: '가장 중요함',   mult: 9 },
    { id: 'high', label: '중요함',         mult: 1 },
    { id: 'low',  label: '덜 중요함',     mult: 0.5 },
    { id: 'none', label: '중요하지 않음',  mult: 0.15 }
  ];
  var LEVEL_MULT = {}; var LEVEL_LABEL = {}; var LEVEL_IDS = [];
  LEVELS.forEach(function (l) { LEVEL_MULT[l.id] = l.mult; LEVEL_LABEL[l.id] = l.label; LEVEL_IDS.push(l.id); });

  var DOMAINS = {
    1: ['외모', 1.5], 2: ['성격', 1], 3: ['친밀감', 2], 4: ['자원', 1.5], 5: ['애정과 거리', 2],
    6: ['개방성', 1], 7: ['연애 방식', 1.5], 8: ['계획과 충동', 1], 9: ['만나는 곳', 0.5], 10: ['즐거움', 1],
    11: ['소통과 갈등', 2], 12: ['가치관', 2], 13: ['애착', 2], 14: ['감정 표현', 1.5], 15: ['공감과 해결', 1.5],
    16: ['생활 습관', 1.5], 17: ['친구·공개', 1], 18: ['유머', 1], 19: ['스트레스', 0.5], 20: ['약속', 1],
    21: ['의식주', 0.5], 22: ['신념과 가치', 2.5], 23: ['결혼과 자녀', 3], 24: ['술과 담배', 2], 25: ['체력과 건강', 1],
    26: ['위험과 자극', 1.5], 27: ['마음과 다툼', 1.5]
  };
  var BASE = {}; var NAME = {};
  Object.keys(DOMAINS).forEach(function (k) { BASE[k] = DOMAINS[k][1]; NAME[k] = DOMAINS[k][0]; });

  var BUNDLES = [
    { id: 'intimacy', name: '성적 취향 (19+)', hint: '잠자리·스킨십 취향', domains: [3], adult: true },
    { id: 'values',   name: '가치관·결혼·돈', hint: '결혼, 자녀, 신념, 경제관', domains: [22, 23, 12, 4] },
    { id: 'heart',    name: '마음·애착',       hint: '애착, 소통, 감정, 다툼', domains: [13, 14, 15, 11, 27, 19] },
    { id: 'style',    name: '연애 스타일',     hint: '연락, 데이트, 약속, 친구', domains: [7, 5, 17, 20] },
    { id: 'life',     name: '생활 습관',       hint: '술·담배, 생활, 건강, 계획', domains: [24, 16, 21, 25, 8] },
    { id: 'look',     name: '외모·성격',       hint: '첫인상과 성격', domains: [1, 2] },
    { id: 'fun',      name: '즐거움·활동',     hint: '취미, 모험, 유머, 데이트 장소', domains: [10, 26, 6, 18, 9] }
  ];
  var BUNDLE_IDS = BUNDLES.map(function (b) { return b.id; });
  var BUNDLE_OF = {};
  BUNDLES.forEach(function (b) { b.domains.forEach(function (d) { BUNDLE_OF[d] = b.id; }); });

  var DEALBREAKERS = [
    { id: 'child',         name: '자녀 계획',   penalty: 25, adult: false },
    { id: 'smoking',       name: '흡연',        penalty: 20, adult: false },
    { id: 'contraception', name: '피임',        penalty: 20, adult: true },
    { id: 'marriage',      name: '결혼 생각',   penalty: 15, adult: false },
    { id: 'religion',      name: '종교',        penalty: 10, adult: false },
    { id: 'boundary',      name: '관계의 경계', penalty: 10, adult: false }
  ];
  var PENALTY_CAP = 40;
  var DB_IDS = DEALBREAKERS.map(function (d) { return d.id; });

  function defaultLevels() {
    var l = {}; BUNDLE_IDS.forEach(function (id) { l[id] = 'high'; }); return l;
  }
  function defaultSettings() {
    return { version: SCHEMA_VERSION, levels: defaultLevels(),
             absolute_dealbreakers: [], intimacy_match_consent: false, updated_at: null };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function consentOn(s, ctx) { return !!(s && s.intimacy_match_consent) && !(ctx && ctx.adultVerified === false); }
  function isAllTop(s) { return BUNDLE_IDS.every(function (id) { return s.levels[id] === 'top'; }); }
  function allSameLevel(s) {
    var first = s.levels[BUNDLE_IDS[0]];
    return BUNDLE_IDS.every(function (id) { return s.levels[id] === first; });
  }

  function validate(s) {
    var errors = [];
    if (!s || s.version !== SCHEMA_VERSION) errors.push('버전이 맞지 않습니다');
    BUNDLE_IDS.forEach(function (id) {
      if (LEVEL_IDS.indexOf(s.levels && s.levels[id]) < 0) errors.push('묶음 값 오류: ' + id);
    });
    (s.absolute_dealbreakers || []).forEach(function (a) {
      if (DB_IDS.indexOf(a) < 0) errors.push('알 수 없는 절대 조건: ' + a);
    });
    if (s && !s.intimacy_match_consent) {
      if (s.levels && s.levels.intimacy && s.levels.intimacy !== 'high')
        errors.push('성적 취향 동의 없이 성적 취향 묶음을 조정할 수 없습니다');
      if ((s.absolute_dealbreakers || []).indexOf('contraception') >= 0)
        errors.push('성적 취향 동의 없이 피임 절대 조건을 쓸 수 없습니다');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function setLevel(s, bundleId, level) {
    if (LEVEL_IDS.indexOf(level) < 0) return { settings: s, error: '알 수 없는 단계' };
    var b = BUNDLES.filter(function (x) { return x.id === bundleId; })[0];
    if (!b) return { settings: s, error: '알 수 없는 묶음' };
    if (b.adult && !s.intimacy_match_consent) return { settings: s, error: '성적 취향 매칭에 동의해야 조정할 수 있어요' };
    var n = clone(s); n.levels[bundleId] = level; return { settings: n, error: null };
  }
  function setAbsolute(s, id, on) {
    var d = DEALBREAKERS.filter(function (x) { return x.id === id; })[0];
    if (!d) return { settings: s, error: '알 수 없는 절대 조건' };
    if (d.adult && !s.intimacy_match_consent) return { settings: s, error: '피임은 성적 취향 매칭에 동의해야 고를 수 있어요' };
    var n = clone(s); var i = n.absolute_dealbreakers.indexOf(id);
    if (on && i < 0) n.absolute_dealbreakers.push(id);
    if (!on && i >= 0) n.absolute_dealbreakers.splice(i, 1);
    return { settings: n, error: null };
  }
  function setConsent(s, on, nowIso) {
    var n = clone(s); n.intimacy_match_consent = !!on;
    if (!on) {
      n.levels.intimacy = 'high';
      n.absolute_dealbreakers = n.absolute_dealbreakers.filter(function (a) { return a !== 'contraception'; });
    }
    return { settings: n, error: null };
  }
  function resetLevels(s) {
    var n = clone(s); n.levels = defaultLevels(); return { settings: n, error: null };
  }

  function computeWeights(s, ctx) {
    var v = validate(s);
    if (!v.ok) throw new Error('설정 오류: ' + v.errors.join(', '));
    var consent = consentOn(s, ctx);
    var mult = {}, raw = {}, sum = 0, d;
    for (d = 1; d <= 27; d++) {
      var m = LEVEL_MULT[s.levels[BUNDLE_OF[d]]];
      if (d === INTIMACY_DOMAIN && !consent) m = 0;
      mult[d] = m; raw[d] = BASE[d] * m; sum += raw[d];
    }
    var w = {}, capped = {}, cap = TOTAL * DOMAIN_SHARE_CAP;
    for (d = 1; d <= 27; d++) w[d] = raw[d] * TOTAL / sum;
    for (var iter = 0; iter < 30; iter++) {
      var over = false;
      for (d = 1; d <= 27; d++) if (!capped[d] && w[d] > cap + 1e-12) { capped[d] = true; over = true; }
      if (!over) break;
      var fixed = 0, free = 0;
      for (d = 1; d <= 27; d++) { if (capped[d]) fixed += cap; else free += raw[d]; }
      for (d = 1; d <= 27; d++) w[d] = capped[d] ? cap : raw[d] * (TOTAL - fixed) / free;
    }
    var shares = {}; BUNDLES.forEach(function (b) {
      shares[b.id] = b.domains.reduce(function (a, x) { return a + w[x]; }, 0) / TOTAL;
    });
    var abs = (s.absolute_dealbreakers || []).filter(function (a) { return consent || a !== 'contraception'; });
    return { weights: w, shares: shares, multipliers: mult, consent: consent,
             absolute: abs, absolute_dealbreakers: abs };
  }

  function directionScore(D, weights, opt) {
    opt = opt || {}; var seen2 = opt.seen2 || null, N = opt.N === undefined ? 195 : opt.N;
    var num = 0, den = 0, covNum = 0, wsum = 0, d;
    for (d = 1; d <= 27; d++) wsum += weights[d];
    for (d = 1; d <= 27; d++) {
      if (D[d] === null || D[d] === undefined || weights[d] <= 0) continue;
      num += weights[d] * D[d]; den += weights[d];
      if (!seen2 || seen2.indexOf(d) >= 0) covNum += weights[d];
    }
    if (den === 0) return 50;
    var M = num / den, rawS = 50 + 50 * Math.max(-1, Math.min(1, 1.6 * M));
    var c = Math.min(1, N / 40) * Math.min(1, 0.4 + 0.6 * (covNum / wsum));
    return 50 + (rawS - 50) * c;
  }
  function harmonic(a, b) { return a + b > 0 ? 2 * a * b / (a + b) : 0; }
  function dealbreakerResult(conflicts, absA, absB) {
    var excluded = conflicts.filter(function (c) { return (absA || []).indexOf(c) >= 0 || (absB || []).indexOf(c) >= 0; });
    var pen = 0; conflicts.forEach(function (c) { pen += DEALBREAKERS.filter(function (x) { return x.id === c; })[0].penalty; });
    return { excluded: excluded.length > 0, excludedBy: excluded, penalty: Math.min(PENALTY_CAP, pen) };
  }
  function mutualScore(sA, sB, DAB, DBA, conflicts, opt) {
    var wa = computeWeights(sA), wb = computeWeights(sB);
    var both = wa.consent && wb.consent;
    function gate(D) { var o = {}; for (var k in D) o[k] = D[k]; if (!both) o[INTIMACY_DOMAIN] = null; return o; }
    var a2b = directionScore(gate(DAB), wa.weights, opt), b2a = directionScore(gate(DBA), wb.weights, opt);
    var db = dealbreakerResult(conflicts || [], wa.absolute, wb.absolute);
    var h = harmonic(a2b, b2a);
    return { aToB: a2b, bToA: b2a, harmonic: h, penalty: db.penalty, excluded: db.excluded, excludedBy: db.excludedBy,
             final: db.excluded ? null : Math.max(0, Math.min(100, h - db.penalty)) };
  }

  function serialize(s, nowIso) { var n = clone(s); n.updated_at = nowIso || new Date().toISOString(); return JSON.stringify(n); }
  function parse(text) {
    try { var o = JSON.parse(text); if (validate(o).ok) return o; } catch (e) {}
    return null;
  }
  function save(s, storage) { storage = storage || root.localStorage; var t = serialize(s); storage.setItem(STORAGE_KEY, t); return t; }
  function load(storage) {
    storage = storage || root.localStorage;
    try { var t = storage.getItem(STORAGE_KEY); return t ? (parse(t) || defaultSettings()) : defaultSettings(); }
    catch (e) { return defaultSettings(); }
  }

  var SAMPLE_PROFILES = {"seen2":[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27],"units":{"2":15,"22":8,"23":8,"7":13,"5":15,"13":13,"14":8,"15":8,"11":10,"17":5,"4":17,"6":5,"8":4,"9":8,"10":7,"12":10,"16":4,"18":4,"19":4,"20":3,"21":8,"24":6,"25":3,"26":8,"27":3,"3":62},"partners":{"P1":{"name":"성적 취향만 잘 맞는 상대","N":195,"DF":{"1":null,"2":0.159,"3":0.503,"4":0.149,"5":0.111,"6":0.119,"7":0.137,"8":0.088,"9":0.13,"10":0.119,"11":0.1,"12":0.138,"13":0.098,"14":0.146,"15":0.093,"16":0.145,"17":0.09,"18":0.094,"19":0.124,"20":0.091,"21":0.141,"22":0.171,"23":0.173,"24":0.17,"25":0.081,"26":0.161,"27":0.104},"DM":{"1":null,"2":0.159,"3":0.503,"4":0.149,"5":0.111,"6":0.119,"7":0.137,"8":0.088,"9":0.13,"10":0.119,"11":0.1,"12":0.138,"13":0.078,"14":0.134,"15":0.093,"16":0.145,"17":0.09,"18":0.094,"19":0.124,"20":0.091,"21":0.141,"22":0.171,"23":0.173,"24":0.173,"25":0.081,"26":0.161,"27":0.104}},"P2":{"name":"가치·결혼이 잘 맞고 성적 취향은 어긋나는 상대","N":194,"DF":{"1":null,"2":0.26,"3":0.032,"4":0.274,"5":0.227,"6":0.255,"7":0.175,"8":0.125,"9":0.311,"10":0.25,"11":0.243,"12":0.382,"13":0.187,"14":0.232,"15":0.221,"16":0.254,"17":0.171,"18":0.239,"19":0.25,"20":0.22,"21":0.282,"22":0.443,"23":0.452,"24":0.248,"25":0.185,"26":0.314,"27":0.239},"DM":{"1":null,"2":0.26,"3":0.032,"4":0.274,"5":0.227,"6":0.255,"7":0.175,"8":0.125,"9":0.311,"10":0.25,"11":0.243,"12":0.382,"13":0.18,"14":0.229,"15":0.221,"16":0.254,"17":0.171,"18":0.239,"19":0.25,"20":0.22,"21":0.282,"22":0.443,"23":0.452,"24":0.296,"25":0.185,"26":0.314,"27":0.239}},"P3":{"name":"고르게 잘 맞지만 흡연 조건이 부딪히는 상대","N":195,"DF":{"1":null,"2":0.298,"3":0.419,"4":0.307,"5":0.228,"6":0.307,"7":0.207,"8":0.145,"9":0.356,"10":0.296,"11":0.262,"12":0.311,"13":0.199,"14":0.28,"15":0.242,"16":0.315,"17":0.194,"18":0.299,"19":0.283,"20":0.242,"21":0.301,"22":0.378,"23":0.332,"24":0.266,"25":0.21,"26":0.36,"27":0.275},"DM":{"1":null,"2":0.298,"3":0.419,"4":0.307,"5":0.228,"6":0.307,"7":0.207,"8":0.145,"9":0.356,"10":0.296,"11":0.262,"12":0.311,"13":0.19,"14":0.286,"15":0.242,"16":0.315,"17":0.194,"18":0.299,"19":0.283,"20":0.242,"21":0.301,"22":0.378,"23":0.332,"24":0.33,"25":0.21,"26":0.36,"27":0.275}}}};
  // 가상 예시 상대 3명 (프로필은 tools/make_profiles.py가 sim_match.py로 만든 가상 값)
  var SAMPLE_PARTNERS = SAMPLE_PROFILES && ['P1', 'P2', 'P3'].map(function (k) {
    var p = SAMPLE_PROFILES.partners[k];
    var conf = k === 'P3' ? ['smoking'] : [];
    var his = setConsent(defaultSettings(), true, '2026-01-01T00:00:00+09:00').settings;
    if (k === 'P2') his = setLevel(his, 'values', 'top').settings;
    return { id: k, name: p.name, DF: p.DF, DM: p.DM, N: p.N, conflicts: conf, hisSettings: his };
  });

  var API = {
    TOTAL: TOTAL, STORAGE_KEY: STORAGE_KEY, SCHEMA_VERSION: SCHEMA_VERSION,
    LEVELS: LEVELS, LEVEL_MULT: LEVEL_MULT, LEVEL_LABEL: LEVEL_LABEL, LEVEL_IDS: LEVEL_IDS,
    DOMAIN_SHARE_CAP: DOMAIN_SHARE_CAP, PENALTY_CAP: PENALTY_CAP,
    BASE: BASE, NAME: NAME, BUNDLES: BUNDLES, BUNDLE_IDS: BUNDLE_IDS, BUNDLE_OF: BUNDLE_OF, DEALBREAKERS: DEALBREAKERS,
    defaultSettings: defaultSettings, defaultLevels: defaultLevels, validate: validate,
    setLevel: setLevel, setAbsolute: setAbsolute, setConsent: setConsent, resetLevels: resetLevels,
    computeWeights: computeWeights, isAllTop: isAllTop, allSameLevel: allSameLevel,
    directionScore: directionScore, harmonic: harmonic, dealbreakerResult: dealbreakerResult, mutualScore: mutualScore,
    serialize: serialize, parse: parse, save: save, load: load,
    SAMPLE_PROFILES: SAMPLE_PROFILES, SAMPLE_PARTNERS: SAMPLE_PARTNERS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Weights = API;
})(typeof window !== 'undefined' ? window : globalThis);
