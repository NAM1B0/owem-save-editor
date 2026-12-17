// node --test 存档编辑器源码/tests/*.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  zlib = require('node:zlib');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const archive = fs.readFileSync(path.join(__dirname, '..', 'assets/career-opening.json.gz')).toString('base64');
const {
  EditorModel: R,
  ArchiveCodec: A,
  Season: S,
  Sponsor: B,
  Contracts: C,
  ModeRules: M,
  Squad,
  CareerSetup: K
} = new Function(
  'CAREER_OPENING',
  'PLAYER_HANDLES',
  'SPONSOR_BRANDS',
  'HERO_CATALOG',
  'pako',
  ['codec', 'model', 'hero-rules', 'career', 'contracts', 'mode-rules', 'squad', 'season', 'sponsor']
    .map((n) => read(n + '.js'))
    .join('\n') + '\nreturn {EditorModel,ArchiveCodec,Season,Sponsor,Contracts,ModeRules,Squad,CareerSetup}'
)(
  archive,
  JSON.parse(read('assets/player-handles.json')),
  JSON.parse(read('assets/sponsors.json')),
  JSON.parse(read('assets/heroes.json')),
  { ungzip: zlib.gunzipSync }
);
const data = () => JSON.parse(zlib.gunzipSync(Buffer.from(archive, 'base64'))).base;
const model = (v) => new R.GameSave(new A.SourceJSON(JSON.stringify(v)), 99);
function fixture() {
  const v = data(),
    s = v.state;
  v.summary.week = s.week = 9;
  v.summary.date = s.date = '2026-12-12';
  s.events = {};
  s.series = {};
  s.inbox = [];
  s.club.items = { energy: 8 };
  s.club.tp = 5;
  s.club.lineup = ['lp-110100', 'lp-83130', 'lp-73461', 'lp-106665', 'lp-98750'];
  for (const id of s.club.lineup)
    Object.assign(s.players[id], {
      teamId: 'club',
      tenure: 40,
      contract: { salary: 120, until: s.season, promise: null }
    });
  return v;
}
function game() {
  return model(fixture());
}
function addDeal(g, slot) {
  const b = C.offers(g, slot).rows[0];
  C.saveDeal(g, slot, b, C.defaultDeal(g, slot, b), 'playoffs');
  return C.active(g).find((d) => C.position(d) === slot);
}
test('11 required fields, allow empty events, preserve source', () => {
  const v = fixture();
  for (const key of [
    'summary.id',
    'summary.clubName',
    'summary.clubShort',
    'summary.date',
    'state.date',
    'state.week',
    'state.club',
    'state.players',
    'state.events',
    'state.teams.club.name',
    'state.teams.club.short'
  ]) {
    const x = structuredClone(v),
      a = key.split('.'),
      end = a.pop();
    delete a.reduce((o, k) => o[k], x)[end];
    assert.throws(
      () => model(x),
      (e) => e.message.includes(key)
    );
  }
  const g = model(v);
  assert.equal(g.doc.serialize(), g.doc.text);
});
test('identity mirrors, roster cap, starter constraints, alias display and draft restore', () => {
  const g = game(),
    old = JSON.parse(g.doc.text);
  assert.deepEqual(
    ['A()', 'C()', 'O()', 'ZG()'].map((short) => K.teamShort({ short })),
    ['AST', 'CEL', 'OZE', 'ZG']
  );
  S.identity(g, { name: '风车', short: 'WML', shape: 'hex', emblem: 'fox', color: '#ff9c1a' });
  S.setCapacity(g, 12);
  assert.throws(() => S.setCapacity(g, 7));
  const players = g.state.club.lineup;
  assert.throws(() => S.setLineup(g, [...players.slice(0, 4), players[0]], 'poke'));
  S.setLineup(g, players, 'poke');
  const v = JSON.parse(g.doc.serialize());
  assert.equal(v.summary.clubName, '风车');
  assert.equal(v.state.teams.club.crestShape, 'hex');
  assert.deepEqual(old.state.inbox, v.state.inbox);
  assert.equal(v.state.club.slots, 4);
  const next = model(old);
  for (const { path, raw } of g.doc.edits.values()) next.doc.put(path, raw);
  S.restore(next);
  assert.equal(next.clubName, '风车');
  assert.equal(next.team.tactic, 'poke');
  assert.equal(S.capacity(next), 12);
});
test('mail overflow uses pending edits without claiming', () => {
  const v = fixture();
  v.state.inbox = [{ reward: { cash: 3, tp: 2, items: { energy: 4 } } }, { claimed: true, reward: { cash: 999 } }];
  const g = model(v),
    m = S.mail(g);
  assert.equal(m.count, 1);
  assert.equal(m.cash, 3);
  assert.equal(m.over, 3);
  assert.equal(m.tp + m.over * 2, 8);
  assert.equal(g.doc.serialize(), g.doc.text);
  g.setNumber(R.clubPath('storeLevel'), '1');
  assert.equal(S.mail(g).over, 0);
});
test('stamina, hero modifiers, service and missing status fields roundtrip', () => {
  const g = game(),
    p = g.roster.find((p) => p.id === 'lp-83130');
  g.setNumber(R.playerPath(p.id, 'age'), '30');
  for (const [input, out] of [
    [0, 75],
    [40, 60]
  ]) {
    g.setNumber(R.playerPath(p.id, 'fatigue'), String(input));
    assert.equal(S.stats(g, p).health, out);
  }
  g.setNumber(R.playerPath(p.id, 'heroes', 'echo'), '107');
  S.put(g, R.playerPath(p.id, 'edge'), { value: 3, matches: 2, week: 9 });
  assert.equal(S.mastery(g, p, 'echo').match, 110);
  S.put(g, R.playerPath(p.id, 'out'), { reason: '缺阵', week: 9, matches: 1 });
  assert.equal(S.mastery(g, p, 'echo').match, 102);
  S.put(g, R.playerPath(p.id, 'out'), undefined);
  S.put(g, R.playerPath(p.id, 'served'), true);
  S.put(g, R.playerPath(p.id, 'callUp'), undefined);
  const x = JSON.parse(g.doc.serialize()).state.players[p.id];
  assert.ok(x.served && !x.callUp && !x.out);
  assert.equal(x.heroes.echo, 107);
});
test('existing and locked qualifications across all positions, preserve upon renewal', () => {
  const g = game(),
    s = g.state;
  for (const j of [1, 3]) {
    const id = 's2027-' + j + '-cn-playoffs';
    s.events[id] = {
      id,
      season: 2027,
      teams: ['club'],
      status: 'done',
      kind: 'playoffs',
      series: ['a'],
      placements: ['club']
    };
  }
  s.teams.club.tier = 'owcs';
  s.seasonPoints = { club: 10 };
  s.series.a = { teams: ['club'], date: '2026-12-15' };
  const ids = B.qualifications(s);
  assert.equal(ids.length, 4);
  assert.ok(ids.includes('s2027-wf') && ids.includes('s2027-msc'));
  for (const k of Object.keys(C.slots)) {
    const d = addDeal(g, k);
    assert.deepEqual(d.had, ids);
    assert.equal(B.progress(s, d).count, 0);
    assert.ok(B.progress(s, { ...d, had: [] }).count > 0);
    C.saveDeal(g, k, C.brandOf(d), { ...d, weekly: 17 }, 'intl');
    assert.deepEqual(C.active(g).find((x) => x.slot === k).had, ids);
  }
});
test('exclude promotion but retain opener for reputation and trophy goal', () => {
  const g = game(),
    s = g.state,
    b = C.offers(g, 'chest').rows[0],
    due = () => C.defaultDeal(g, 'chest', b).weekly,
    x = due();
  s.events.a = { season: s.season - 1, champion: 'club', kind: 'promotion' };
  assert.equal(due(), x);
  s.events.a.kind = 'opener';
  assert.ok(due() > x);
  const d = { goal: 'trophy', v: 2, signed: '2026-12-11' };
  s.events.a.season = s.season;
  s.events.a.series = ['m'];
  s.series.m = { date: s.date };
  assert.equal(B.progress(s, d).count, 1);
  s.events.a.kind = 'promotion';
  assert.equal(B.progress(s, d).count, 0);
});
test('brand cooldown counts seasons from the current season and roundtrips at both limits', () => {
  const v = fixture(),
    s = v.state;
  s.season = 2027;
  const old = { fav: 73, slot: 'chest', last: 2026, cool: 2029 };
  s.club.brands = { fangkuai: old, jifeng: { fav: 39, cool: 2030 } };
  const g = model(v);
  for (const [cool, expected] of [
    [undefined, 0],
    [0, 0],
    [2026, 0],
    [2027, 0],
    [2029, 2],
    [12026, 9999]
  ])
    assert.equal(B.remainingCooldown(s.season, cool), expected);
  assert.equal(g.doc.serialize(), g.doc.text);
  for (const count of [0, 1, 2, 9999, 0]) {
    B.brand(g, 'fangkuai', 73, count);
    const restored = JSON.parse(g.doc.serialize());
    assert.deepEqual(restored.state.club.brands.fangkuai, { ...old, cool: 2027 + count });
    assert.deepEqual(restored.state.club.brands.jifeng, s.club.brands.jifeng);
    const reload = model(restored),
      relation = C.relation(reload, 'fangkuai');
    assert.equal(B.remainingCooldown(reload.state.season, relation.cool), count);
    assert.equal(B.remainingCooldown(2028, relation.cool), Math.max(0, count - 1));
    assert.equal(
      C.offers(reload, 'chest').rows.some((b) => b.id === 'fangkuai'),
      count === 0
    );
  }
});
test('brand cooldown rejects invalid counts and preserves untouched legacy values', () => {
  const v = fixture();
  v.state.club.brands = { fangkuai: { fav: 45, cool: 2025 } };
  const g = model(v);
  for (const count of [-1, 0.5, 10000, NaN, Infinity, '2', null])
    assert.throws(() => B.brand(g, 'fangkuai', 90, count));
  assert.equal(g.doc.serialize(), g.doc.text);
  B.brand(g, 'fangkuai', 65);
  B.brand(g, 'jifeng', 51);
  assert.deepEqual(C.relation(g, 'fangkuai'), { fav: 65, cool: 2025 });
  assert.deepEqual(C.relation(g, 'jifeng'), { fav: 51 });
});
test('riders: three slots, exactly one notification, no payout, no second generation', () => {
  const g = game(),
    s = g.state;
  s.series.m = { teams: ['club'], date: '2026-12-30' };
  const count = s.inbox.length;
  for (const k of Object.keys(C.slots)) {
    const d = addDeal(g, k);
    assert.throws(() => B.generate(g, d));
  }
  s.week += 4;
  for (const d of C.active(g)) {
    B.generate(g, d);
    assert.throws(() => B.generate(g, d));
    B.revise(g, d, { need: 1, bonus: 550, endWeek: 19, offerBy: 16 });
  }
  const after = JSON.parse(g.doc.serialize()).state;
  assert.equal(after.inbox.length, count + 3);
  assert.ok(after.inbox.slice(0, 3).every((m) => !m.reward));
  for (const d of C.active(g)) {
    assert.equal(d.riders, 1);
    assert.equal(d.rider.bonus, 550);
    assert.equal(d.rider.state, 'open');
  }
});
test('taken, expired, settled and second rider eligibility', () => {
  const v = fixture(),
    s = v.state;
  const d = (s.club.sponsor = {
    id: 'x',
    slot: 'chest',
    v: 2,
    signed: '2026-11-01',
    since: 1,
    season: 2027,
    rider: { state: 'taken', from: '2026-11-28', endWeek: 12, offerBy: 8, need: 3, bonus: 9 }
  });
  const g = model(v),
    revise = () => B.revise(g, d, { need: 1, bonus: 12, endWeek: 15 });
  revise();
  assert.equal(C.active(g)[0].rider.from, d.rider.from);
  assert.equal(C.active(g)[0].rider.state, 'taken');
  for (const state of ['met', 'missed', 'declined']) {
    d.rider.state = state;
    assert.throws(() => B.revise(model(v), d, {}));
  }
  d.rider.state = 'taken';
  s.week = 13;
  assert.throws(() => B.revise(model(v), d, {}));
  s.series.a = { teams: ['club'], date: '2027-01-01' };
  d.rider.state = 'met';
  d.lastRider = 6;
  d.riders = 1;
  assert.ok(B.reason(s, d));
  s.week = 14;
  assert.equal(B.reason(s, d), '');
  d.riders = 2;
  assert.ok(B.reason(s, d));
});
test('contract promises use current-season team maps and the same thresholds as appeals', () => {
  const v = fixture(),
    s = v.state,
    id = s.club.lineup[0];
  s.players[id].starts = 5;
  s.players[id].contract.promise = 'starter';
  s.events = { now: { season: s.season }, old: { season: s.season - 1 } };
  const maps = Array.from({ length: 11 }, () => ({}));
  s.series = {
    ours: { teams: ['club'], eventId: 'now', maps },
    theirs: { teams: ['away'], eventId: 'now', maps },
    last: { teams: ['club'], eventId: 'old', maps }
  };
  const g = model(v),
    pl = g.roster.find((p) => p.id === id);
  const status = () => Squad.promiseStatus(g.state, id);
  assert.deepEqual(status(), { starts: 5, teamMaps: 11, required: true, kept: false, broken: false, factor: 1 });
  g.state.series.ours.maps.push({});
  assert.equal(status().factor, 1.15);
  assert.equal(Squad.preview(g, pl).broken, true);
  g.state.players[id].starts++;
  assert.equal(status().factor, 0.95);
  assert.equal(Squad.preview(g, pl).broken, false);
  assert.equal(g.doc.edits.size, 0);
});
test('the role selector only changes the existing contract promise', () => {
  const v = fixture(),
    id = v.state.club.lineup[0];
  v.state.players[id].starts = 3;
  v.state.players[id].contract.raised = { season: v.state.season, ask: { salary: 180, lapses: 10 } };
  const g = model(v);
  for (const role of ['starter', 'rotation', null]) {
    M.changePlayer(g, id, 'promise', role);
    v.state.players[id].contract.promise = role;
    assert.deepEqual(JSON.parse(g.doc.serialize()), v);
    assert.equal(Squad.promiseStatus(g.state, id).required, role === 'starter');
  }
  assert.throws(() => M.changePlayer(g, id, 'promise', 'unknown'));
  assert.equal(g.doc.serialize(), g.doc.text);
});
test('viewing market eligibility and reference prices does not edit the save', () => {
  const g = game();
  const q = S.market(g, g.state.players['lp-40446']);
  assert.equal(q.fee, 0);
  assert.ok(q.demand > 0);
  assert.ok(Array.isArray(q.requirements));
  const contracted = Object.values(g.state.players).find(
    (p) => p.teamId && p.teamId !== g.teamId && p.contract && p.attributes && R.weights[p.role]
  );
  assert.ok(S.market(g, contracted).fee > 0);
  assert.equal(g.doc.text, g.doc.serialize());
});
test('stage risk distinguishes same-day and prior contracts, includes reserve shares', () => {
  const v = fixture(),
    s = v.state;
  s.events.e = { season: s.season, stage: 1, teams: ['club'], series: ['m'] };
  s.series.m = { date: '2027-01-01' };
  for (const [i, since] of ['2026-12-01', '2027-01-01'].entries())
    s.players[s.club.lineup[i]].contract.bet = { since, share: 0.2 };
  const r = S.risks(model(v));
  assert.equal(r.share, 0.4);
  assert.equal(r.stages[0].risk.length, 1);
});
