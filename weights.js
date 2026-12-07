/* 친구를구해줘AI 우선순위 가중치 모듈 v3 (프로토타입)
 * 하트 10개를 묶음 7개에 나눠 주기 → 영역 27개 가중치(합 100).
 * 묶음 비중 = 하트/10, 그 묶음의 영역에 균등 분배. 하트 0이면 가중치 0.
 * 예전 4단계 배수(×9/×1/×0.5/×0.15)와 영역 40% 상한은 쓰지 않습니다.
 * 브라우저(window.Weights)와 Node(module.exports) 양쪽에서 동작. 외부 의존성 없음. */
(function (root) {
  'use strict';
  var TOTAL = 100;
  var HEARTS_TOTAL = 10;
  var STORAGE_KEY = 'chingu-priority-v3';
  var STORAGE_KEY_V2 = 'chingu-priority-v2';
  var SCHEMA_VERSION = 3;
  var INTIMACY_DOMAIN = 3;
  // v2 → v3 이전용 옛 단계 배수(비례 배분에만 사용)
  var V2_MULT = { top: 9, high: 1, low: 0.5, none: 0.15 };
  var V2_LEVELS = ['top', 'high', 'low', 'none'];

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

  function defaultHearts() {
    var h = {}; BUNDLE_IDS.forEach(function (id) { h[id] = 0; }); return h;
  }
  function defaultSettings() {
    return { version: SCHEMA_VERSION, hearts: defaultHearts(),
             absolute_dealbreakers: [], intimacy_match_consent: false, updated_at: null };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function consentOn(s, ctx) { return !!(s && s.intimacy_match_consent) && !(ctx && ctx.adultVerified === false); }
  function heartsSum(s) {
    return BUNDLE_IDS.reduce(function (a, id) { return a + (s && s.hearts ? (s.hearts[id] || 0) : 0); }, 0);
  }
  function remaining(s) { return HEARTS_TOTAL - heartsSum(s); }
  function isComplete(s) { return validate(s).ok && heartsSum(s) === HEARTS_TOTAL; }
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }

  function validate(s) {
    var errors = [];
    if (!s || s.version !== SCHEMA_VERSION) errors.push('버전이 맞지 않습니다');
    BUNDLE_IDS.forEach(function (id) {
      var n = s && s.hearts ? s.hearts[id] : undefined;
      if (!isInt(n) || n < 0 || n > HEARTS_TOTAL) errors.push('하트 값 오류: ' + id);
    });
    if (s && s.hearts && heartsSum(s) > HEARTS_TOTAL) errors.push('하트는 모두 합쳐 10개를 넘을 수 없습니다');
    (s.absolute_dealbreakers || []).forEach(function (a) {
      if (DB_IDS.indexOf(a) < 0) errors.push('알 수 없는 절대 조건: ' + a);
    });
    if (s && !s.intimacy_match_consent) {
      if (s.hearts && s.hearts.intimacy) errors.push('성적 취향 동의 없이 성적 취향에 하트를 줄 수 없습니다');
      if ((s.absolute_dealbreakers || []).indexOf('contraception') >= 0)
        errors.push('성적 취향 동의 없이 피임 절대 조건을 쓸 수 없습니다');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function setHearts(s, bundleId, n) {
    if (!isInt(n) || n < 0 || n > HEARTS_TOTAL) return { settings: s, error: '하트는 0~10개만 줄 수 있어요' };
    var b = BUNDLES.filter(function (x) { return x.id === bundleId; })[0];
    if (!b) return { settings: s, error: '알 수 없는 묶음' };
    if (b.adult && !s.intimacy_match_consent) return { settings: s, error: '성적 취향 매칭에 동의해야 하트를 줄 수 있어요' };
    var cur = s.hearts[bundleId] || 0;
    if (heartsSum(s) - cur + n > HEARTS_TOTAL) return { settings: s, error: '하트가 부족해요' };
    var next = clone(s); next.hearts[bundleId] = n; return { settings: next, error: null };
  }
  function addHeart(s, bundleId) { return setHearts(s, bundleId, (s.hearts[bundleId] || 0) + 1); }
  function removeHeart(s, bundleId) { return setHearts(s, bundleId, Math.max(0, (s.hearts[bundleId] || 0) - 1)); }

  function setAbsolute(s, id, on) {
    var d = DEALBREAKERS.filter(function (x) { return x.id === id; })[0];
    if (!d) return { settings: s, error: '알 수 없는 절대 조건' };
    if (d.adult && !s.intimacy_match_consent) return { settings: s, error: '피임은 성적 취향 매칭에 동의해야 고를 수 있어요' };
    var n = clone(s); var i = n.absolute_dealbreakers.indexOf(id);
    if (on && i < 0) n.absolute_dealbreakers.push(id);
    if (!on && i >= 0) n.absolute_dealbreakers.splice(i, 1);
    return { settings: n, error: null };
  }
  function setConsent(s, on) {
    var n = clone(s); n.intimacy_match_consent = !!on;
    if (!on) {
      n.hearts.intimacy = 0;
      n.absolute_dealbreakers = n.absolute_dealbreakers.filter(function (a) { return a !== 'contraception'; });
    }
    return { settings: n, error: null };
  }
  function resetHearts(s) {
    var n = clone(s); n.hearts = defaultHearts(); return { settings: n, error: null };
  }

  function computeWeights(s, ctx) {
    var v = validate(s);
    if (!v.ok) throw new Error('설정 오류: ' + v.errors.join(', '));
    var consent = consentOn(s, ctx);
    var w = {}, shares = {}, d;
    BUNDLES.forEach(function (b) {
      var h = (b.adult && !consent) ? 0 : (s.hearts[b.id] || 0);
      var share = h / HEARTS_TOTAL;
      shares[b.id] = share;
      var part = (TOTAL * share) / b.domains.length;
      b.domains.forEach(function (id) { w[id] = part; });
    });
    var abs = (s.absolute_dealbreakers || []).filter(function (a) { return consent || a !== 'contraception'; });
    return { weights: w, shares: shares, consent: consent,
             absolute: abs, absolute_dealbreakers: abs, complete: heartsSum(s) === HEARTS_TOTAL && !(s.hearts.intimacy && !consent) };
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

  function isV2(o) {
    return !!(o && o.version === 2 && o.levels &&
      BUNDLE_IDS.every(function (id) { return V2_LEVELS.indexOf(o.levels[id]) >= 0; }));
  }
  // 옛 단계 배수의 비율로 하트 10개를 정수로 나눔(최대잔여법). 합이 반드시 10.
  function heartsFromLevels(levels, consent) {
    var raw = {}, sum = 0;
    BUNDLE_IDS.forEach(function (id) {
      var r = (!consent && id === 'intimacy') ? 0 : (V2_MULT[levels[id]] || 0);
      raw[id] = r; sum += r;
    });
    var h = defaultHearts();
    if (sum <= 0) return h;
    var used = 0, rem = [];
    BUNDLE_IDS.forEach(function (id, i) {
      var x = raw[id] * HEARTS_TOTAL / sum;
      var f = Math.floor(x + 1e-12);
      h[id] = f; used += f;
      rem.push({ id: id, frac: x - f, i: i, raw: raw[id] });
    });
    rem.sort(function (a, b) {
      if (b.frac !== a.frac) return b.frac - a.frac;
      return a.i - b.i;
    });
    var k = 0;
    while (used < HEARTS_TOTAL && k < rem.length * 2) {
      var item = rem[k % rem.length];
      if (item.raw > 0 || used === 0) { h[item.id] += 1; used += 1; }
      k += 1;
    }
    return h;
  }
  function migrateFromV2(v2) {
    if (!isV2(v2)) return null;
    var consent = !!v2.intimacy_match_consent;
    var abs = (v2.absolute_dealbreakers || []).filter(function (a) { return DB_IDS.indexOf(a) >= 0; });
    if (!consent) abs = abs.filter(function (a) { return a !== 'contraception'; });
    return {
      version: SCHEMA_VERSION,
      hearts: heartsFromLevels(v2.levels, consent),
      absolute_dealbreakers: abs,
      intimacy_match_consent: consent,
      updated_at: null,
      migratedFrom: 2
    };
  }

  function serialize(s, nowIso) {
    var n = clone(s); delete n.migratedFrom; n.updated_at = nowIso || new Date().toISOString();
    return JSON.stringify(n);
  }
  function parse(text) {
    try { var o = JSON.parse(text); if (validate(o).ok) return o; } catch (e) {}
    return null;
  }
  function save(s, storage) {
    if (!isComplete(s)) throw new Error('하트 10개를 모두 나눠야 저장할 수 있어요');
    storage = storage || root.localStorage;
    var n = clone(s); delete n.migratedFrom;
    var t = serialize(n); storage.setItem(STORAGE_KEY, t); return t;
  }
  function loadState(storage) {
    storage = storage || root.localStorage;
    try {
      var t = storage.getItem(STORAGE_KEY);
      if (t) {
        var o = parse(t);
        return { settings: o || defaultSettings(), pendingMigration: false, fromV2: null };
      }
      var old = storage.getItem(STORAGE_KEY_V2);
      if (old) {
        var v2 = JSON.parse(old);
        var m = migrateFromV2(v2);
        if (m) return { settings: m, pendingMigration: true, fromV2: v2 };
      }
    } catch (e) {}
    return { settings: defaultSettings(), pendingMigration: false, fromV2: null };
  }
  function load(storage) { return loadState(storage).settings; }

  var SAMPLE_PROFILES = {"seen2":[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27],"units":{"2":15,"22":8,"23":8,"7":13,"5":15,"13":13,"14":8,"15":8,"11":10,"17":5,"4":17,"6":5,"8":4,"9":8,"10":7,"12":10,"16":4,"18":4,"19":4,"20":3,"21":8,"24":6,"25":3,"26":8,"27":3,"3":62},"partners":{"P1":{"name":"성적 취향만 잘 맞는 상대","N":195,"DF":{"1":null,"2":0.159,"3":0.503,"4":0.149,"5":0.111,"6":0.119,"7":0.137,"8":0.088,"9":0.13,"10":0.119,"11":0.1,"12":0.138,"13":0.098,"14":0.146,"15":0.093,"16":0.145,"17":0.09,"18":0.094,"19":0.124,"20":0.091,"21":0.141,"22":0.171,"23":0.173,"24":0.17,"25":0.081,"26":0.161,"27":0.104},"DM":{"1":null,"2":0.159,"3":0.503,"4":0.149,"5":0.111,"6":0.119,"7":0.137,"8":0.088,"9":0.13,"10":0.119,"11":0.1,"12":0.138,"13":0.078,"14":0.134,"15":0.093,"16":0.145,"17":0.09,"18":0.094,"19":0.124,"20":0.091,"21":0.141,"22":0.171,"23":0.173,"24":0.173,"25":0.081,"26":0.161,"27":0.104}},"P2":{"name":"가치·결혼이 잘 맞고 성적 취향은 어긋나는 상대","N":194,"DF":{"1":null,"2":0.26,"3":0.032,"4":0.274,"5":0.227,"6":0.255,"7":0.175,"8":0.125,"9":0.311,"10":0.25,"11":0.243,"12":0.382,"13":0.187,"14":0.232,"15":0.221,"16":0.254,"17":0.171,"18":0.239,"19":0.25,"20":0.22,"21":0.282,"22":0.443,"23":0.452,"24":0.248,"25":0.185,"26":0.314,"27":0.239},"DM":{"1":null,"2":0.26,"3":0.032,"4":0.274,"5":0.227,"6":0.255,"7":0.175,"8":0.125,"9":0.311,"10":0.25,"11":0.243,"12":0.382,"13":0.18,"14":0.229,"15":0.221,"16":0.254,"17":0.171,"18":0.239,"19":0.25,"20":0.22,"21":0.282,"22":0.443,"23":0.452,"24":0.296,"25":0.185,"26":0.314,"27":0.239}},"P3":{"name":"고르게 잘 맞지만 흡연 조건이 부딪히는 상대","N":195,"DF":{"1":null,"2":0.298,"3":0.419,"4":0.307,"5":0.228,"6":0.307,"7":0.207,"8":0.145,"9":0.356,"10":0.296,"11":0.262,"12":0.311,"13":0.199,"14":0.28,"15":0.242,"16":0.315,"17":0.194,"18":0.299,"19":0.283,"20":0.242,"21":0.301,"22":0.378,"23":0.332,"24":0.266,"25":0.21,"26":0.36,"27":0.275},"DM":{"1":null,"2":0.298,"3":0.419,"4":0.307,"5":0.228,"6":0.307,"7":0.207,"8":0.145,"9":0.356,"10":0.296,"11":0.262,"12":0.311,"13":0.19,"14":0.286,"15":0.242,"16":0.315,"17":0.194,"18":0.299,"19":0.283,"20":0.242,"21":0.301,"22":0.378,"23":0.332,"24":0.33,"25":0.21,"26":0.36,"27":0.275}}}};
  var SAMPLE_PARTNERS = SAMPLE_PROFILES && ['P1', 'P2', 'P3'].map(function (k) {
    var p = SAMPLE_PROFILES.partners[k];
    var conf = k === 'P3' ? ['smoking'] : [];
    var his = setConsent(defaultSettings(), true).settings;
    // P2는 가치관에 하트를 더 많이 (4), 나머지 묶음에 1씩
    if (k === 'P2') {
      his = setHearts(his, 'values', 4).settings;
      BUNDLE_IDS.forEach(function (id) { if (id !== 'values') his = setHearts(his, id, 1).settings; });
    } else {
      BUNDLE_IDS.forEach(function (id) { his = setHearts(his, id, id === 'intimacy' ? 2 : (id === 'fun' || id === 'look' ? 1 : 1)).settings; });
      // 2+1+1+1+1+1+1 = 8, need 10: give 1 more to intimacy and values? Let's do even-ish: intimacy 2, others 8/6...
      // simpler: intimacy 4 for P1 (성적 취향 잘 맞는 상대 시나리오에 맞춤), rest 1 each
    }
    if (k === 'P1' || k === 'P3') {
      his = setConsent(defaultSettings(), true).settings;
      his = setHearts(his, 'intimacy', k === 'P1' ? 4 : 2).settings;
      var left = HEARTS_TOTAL - his.hearts.intimacy;
      var others = BUNDLE_IDS.filter(function (id) { return id !== 'intimacy'; });
      others.forEach(function (id, i) { his = setHearts(his, id, i < left ? 1 : 0).settings; });
    }
    return { id: k, name: p.name, DF: p.DF, DM: p.DM, N: p.N, conflicts: conf, hisSettings: his };
  });

  var API = {
    TOTAL: TOTAL, HEARTS_TOTAL: HEARTS_TOTAL, STORAGE_KEY: STORAGE_KEY, STORAGE_KEY_V2: STORAGE_KEY_V2,
    SCHEMA_VERSION: SCHEMA_VERSION, V2_MULT: V2_MULT, PENALTY_CAP: PENALTY_CAP,
    BASE: BASE, NAME: NAME, BUNDLES: BUNDLES, BUNDLE_IDS: BUNDLE_IDS, BUNDLE_OF: BUNDLE_OF, DEALBREAKERS: DEALBREAKERS,
    defaultSettings: defaultSettings, defaultHearts: defaultHearts, validate: validate, isComplete: isComplete,
    heartsSum: heartsSum, remaining: remaining,
    setHearts: setHearts, addHeart: addHeart, removeHeart: removeHeart,
    setAbsolute: setAbsolute, setConsent: setConsent, resetHearts: resetHearts,
    computeWeights: computeWeights, migrateFromV2: migrateFromV2, heartsFromLevels: heartsFromLevels, isV2: isV2,
    directionScore: directionScore, harmonic: harmonic, dealbreakerResult: dealbreakerResult, mutualScore: mutualScore,
    serialize: serialize, parse: parse, save: save, load: load, loadState: loadState,
    SAMPLE_PROFILES: SAMPLE_PROFILES, SAMPLE_PARTNERS: SAMPLE_PARTNERS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Weights = API;
})(typeof window !== 'undefined' ? window : globalThis);
