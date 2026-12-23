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
  Signing, Recruitment,
  Sponsor: B,
  Retirement: T,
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
  'RETIREMENT_DATA',
  ['codec', 'model', 'hero-rules', 'career', 'contracts', 'mode-rules', 'squad', 'season', 'signing', 'recruitment', 'sponsor', 'retirement']
    .map((n) => read(n + '.js'))
    .join('\n') + '\nreturn {EditorModel,ArchiveCodec,Season,Signing,Recruitment,Sponsor,Retirement,Contracts,ModeRules,Squad,CareerSetup}'
)(
  archive,
  JSON.parse(read('assets/player-handles.json')),
  JSON.parse(read('assets/sponsors.json')),
  JSON.parse(read('assets/heroes.json')),
  { ungzip: zlib.gunzipSync },
  JSON.parse(read('assets/retirement.json'))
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
test('48 组队名和简称成对识别，应用预设时同步写入摘要和本队', () => {
  const pairs = Object.entries(K.presets);
  assert.equal(pairs.length,48);
  assert.equal(new Set(pairs.map(([,short])=>short)).size,48);
  assert.equal(K.presets['零度'],'ZRO');
  assert.equal(K.presets['铁壁'],'IRW');
  assert.equal(K.presets['旋转木马'],'CRS');
  assert.deepEqual(K.presetChoices,pairs.map(([name,short])=>[name,name+' · '+short]));
  const g=game(), team=g.team;
  for (const [name,short] of pairs) {
    assert.equal(K.isPreset(name,short),true);
    assert.equal(K.isPreset(name,short.toLowerCase()),false);
    assert.equal(K.isPreset(name+'队',short),false);
    S.identity(g,{name,short,shape:'shield',emblem:'wolf',color:'#ff9c1a'});
    for (const [key,field,expected] of [['clubName','name',name],['clubShort','short',short]]) {
      assert.equal(S.read(g,['summary',key]),expected);
      assert.equal(S.read(g,['state','teams',g.teamId,field]),expected);
      assert.equal(team[field],expected);
    }
  }
  assert.equal(K.isPreset('零度','GLX'),false);
  assert.equal(K.isPreset('constructor','ZRO'),false);
  assert.match(K.nameWarning.intro,/登录 B 站/);
  assert.match(K.nameWarning.browser,/已登录 B 站 App.*在该浏览器里登录 B 站/);
  assert.match(K.nameWarning.risk,/跨设备导入/);
});

function openingRecord(config, count, bet = false) {
  const settings = {region:'cn', name:'零度', short:'ZRO', color:'#ff9c1a', emblem:'wolf',
    shape:'shield', difficulty:'normal', capacity:count > 8 ? 12 : 8, config};
  const ids = ['lp-48803','lp-110100','lp-82565','lp-83063','lp-105880','lp-40446'];
  const roster = new Map(ids.slice(0,count).map(id => [id, {salary:100, bet}]));
  // Seed 4 offers both rotation and payroll in the CN opening.
  return K.create(settings,roster,4);
}
test('首周合同默认两年，薪资上限与开局邮件保留，生成后可单独改合同和赛季奖励',()=>{
  const config = {mode:'career',main:'world',clause:'payroll',stars:0,level:0};
  assert.equal(openingRecord(config,0).state.goals.current.cap,20);
  const record = openingRecord(config,6,true), s = record.state;
  assert.equal(s.goals.current.cap,660);
  assert.ok(s.inbox.some(m=>m.body.includes('薪资红线') && m.body.includes('赢得世界总决赛')));
  const id='lp-82565', contract=s.players[id].contract;
  assert.equal(contract.until,s.season+1);
  assert.equal(contract.bet.share,0.2);
  const g=model(record), goals=M.career(g.state);
  goals.stars=18;
  goals.current.level=2;
  M.setCareer(g,goals);
  M.convert(g,[id],false);
  M.changePlayer(g,id,'salary',123);
  M.changePlayer(g,id,'until',s.season+3);
  const out=JSON.parse(g.doc.serialize()).state;
  assert.equal(out.goals.stars,18);
  assert.equal(out.goals.current.level,2);
  assert.equal(out.goals.current.cap,660);
  assert.equal(out.players[id].contract.salary,123);
  assert.equal(out.players[id].contract.until,s.season+3);
  assert.equal(out.players[id].contract.bet,undefined);
  assert.ok(out.players['lp-83063'].contract.bet);
});
test('预签保留每人年薪、合同年限与角色承诺，首发仍按位置排，转换合同不改承诺',()=>{
  const settings={region:'cn',name:'零度',short:'ZRO',emblem:'wolf',shape:'shield',color:'#ff9c1a'};
  const picks=new Map([
    ['lp-48803',{salary:0,years:1,promise:'rotation'}],
    ['lp-110100',{salary:555,years:4,promise:'starter',bet:true}],
    ['lp-82565',{salary:9999,years:99,promise:null}],
    ['lp-83063',{salary:80,years:2,promise:'starter'}],
    ['lp-105880',{salary:101,years:3,promise:'rotation'}],
    ['lp-40446',120]
  ]);
  const record=K.create(settings,picks,4), s=record.state;
  assert.deepEqual(s.club.lineup,['lp-48803','lp-82565','lp-83063','lp-105880','lp-40446']);
  const g=model(record);
  for (const [id,pick] of picks) {
    const c=s.players[id].contract;
    assert.equal(c.salary,pick.salary ?? pick);
    assert.equal(c.until,s.season+(pick.years ?? 2)-1);
    assert.equal(c.promise,pick.promise ?? null);
    assert.equal(!!c.bet,!!pick.bet);
  }
  M.convert(g,[...picks.keys()],true);
  M.convert(g,['lp-110100'],false);
  const out=JSON.parse(g.doc.serialize()).state;
  for (const id of picks.keys()) {
    assert.equal(out.players[id].contract.promise,s.players[id].contract.promise);
    assert.equal(out.players[id].contract.until,s.players[id].contract.until);
  }
  picks.set('lp-48803',{salary:100,promise:'unknown'});
  assert.throws(()=>K.create(settings,picks,4),/角色承诺无效/);
});
test('阵容换血基准取预签前五人，保留按位置排好的首发，载入后可调整基准',()=>{
  const config={mode:'career',main:'promote',clause:'rotate',stars:0,level:0};
  assert.throws(()=>openingRecord(config,4),/至少五名/);
  const g=model(openingRecord(config,6)), goals=M.career(g.state);
  const lineup=['lp-48803','lp-82565','lp-83063','lp-105880','lp-40446'];
  assert.deepEqual(goals.current.five,['lp-48803','lp-110100','lp-82565','lp-83063','lp-105880']);
  assert.deepEqual(g.state.club.lineup,lineup);
  goals.current.five=lineup;
  M.setCareer(g,goals);
  assert.deepEqual(JSON.parse(g.doc.serialize()).state.goals.current.five,lineup);
});
test('传承开局保留加成、挑战和代数，老部下不跟随预签名单转对赌',()=>{
  const carried='lp-103515';
  const run={generation:3,perks:{cash:1,carry:1},seasons:0,carried,over:null,challenges:['broke','board'],span:5};
  const {summary,state:s}=openingRecord({mode:'legacy',run},6,true);
  assert.equal(summary.generation,3);
  assert.equal(s.club.cash,240);
  assert.equal(s.players[carried].teamId,'club');
  assert.equal(s.players[carried].contract.bet,undefined);
  assert.ok(s.players['lp-82565'].contract.bet);
  assert.ok(s.inbox.some(m=>m.title.includes('第 3 代') && m.body.includes('ChiYo')));
});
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

function winter() {
  const v = fixture(), s = v.state;
  s.season = 2028;
  s.phase = 'offseason';
  v.summary.date = s.date = '2028-12-18';
  s.inbox.push({id: 'end', kind: 'board', title: '2028 赛季结束', date: s.date});
  s.events['s2028-wf'] = {season: s.season, status: 'done'};
  for (const id of s.club.lineup) s.players[id].age = 33;
  return v;
}
test('长期保护分别恢复缺失字段、原值 0、null、过去或当前赛季，重导入清空记忆', () => {
  const v = winter(), s = v.state, ids = s.club.lineup;
  [undefined, 0, null, 2027, 2028].forEach((n, i) => {
    if (n === undefined) delete s.players[ids[i]].comeback;
    else s.players[ids[i]].comeback = n;
  });
  const g = model(v);
  for (const id of ids) T.setPermanent(g, id, true);
  const exported = JSON.parse(T.exportJSON(g));
  for (const id of ids) assert.equal(exported.state.players[id].comeback, 99999);
  for (const id of [...ids].reverse()) T.setPermanent(g, id, false);
  assert.equal(T.exportJSON(g), JSON.stringify(v));
  assert.equal(T.currentReturn(g.state, g.state.players[ids[4]]), true);
  const next = model(exported);
  for (const id of ids) {
    T.setPermanent(next, id, false);
    assert.equal(next.state.players[id].comeback, 2027);
    T.setPermanent(next, id, true);
    T.setPermanent(next, id, false);
  }
  const result = JSON.parse(T.exportJSON(next)).state;
  for (const id of ids) assert.equal(result.players[id].comeback, 2027);
  assert.equal(result.market?.opened, undefined);
});

test('本赛季复出在窗口外也已受保护，切换长期保护后恢复，不执行市场结算', () => {
  const v = fixture(), s = v.state, id = s.club.lineup[0];
  s.players[id].comeback = s.season;
  const g = model(v), p = g.state.players[id];
  assert.equal(T.onceReason(g.state, p), '该选手本赛季已享受复出保护，赛季末不会自然退役。');
  assert.throws(() => T.setOnce(g, id, true), /复出保护/);
  T.setPermanent(g, id, true);
  assert.equal(T.currentReturn(g.state, p), false);
  T.setPermanent(g, id, false);
  assert.equal(T.currentReturn(g.state, p), true);
  assert.equal(g.seasonProtection?.size || 0, 0);
  assert.equal(T.exportJSON(g), g.doc.text);
});

test('长期保护在窗口内外均优先勾选并锁定单次开关，仅手动选择参与结算', () => {
  const v = winter(), s = v.state, [a,b] = s.club.lineup;
  s.players[a].comeback = 99999;
  s.players[b].comeback = s.season;
  delete s.players[b].callUp;
  const protectedState = {checked:true, disabled:true, warning:false, message:'已开启免自然退役'};
  for (const phase of ['event','offseason']) {
    s.phase = phase;
    const g = model(v), status = id => T.onceStatus(g, g.state.players[id]);
    assert.deepEqual(status(a), protectedState);
    assert.equal(status(b).message,'该选手本赛季已享受复出保护，赛季末不会自然退役。');
    T.setPermanent(g,b,true);
    assert.deepEqual(status(b), protectedState);
    assert.deepEqual(status(a), protectedState);
    assert.equal(JSON.parse(T.exportJSON(g)).state.market?.opened, undefined);
    T.setPermanent(g,b,false);
    assert.equal(status(b).checked,true);
    assert.equal(status(b).disabled,true);
    assert.match(status(b).message,/复出保护/);
    T.setPermanent(g,a,false);
    assert.equal(status(a).checked,false);
    assert.equal(status(a).disabled,phase!=='offseason');
    if (phase==='offseason') {
      T.setOnce(g,a,true);
      T.setPermanent(g,a,true);
      assert.deepEqual(status(a),protectedState);
      assert.equal(g.seasonProtection.size,0);
      assert.equal(JSON.parse(T.exportJSON(g)).state.market?.opened,undefined);
      T.setPermanent(g,a,false);
      assert.equal(status(a).checked,true);
      assert.equal(status(a).disabled,false);
      assert.equal(g.seasonProtection.size,1);
    }
  }
});

test('天然免退役与请神选手始终受保护，不写复出记录或触发额外结算', () => {
  const v = winter(), s = v.state;
  const template = s.players[s.club.lineup[0]];
  const ids = ['lp-48803', 'owl-49891-19'];
  for (const id of ids) s.players[id] = {...template, id};
  for (const value of [undefined, 0, s.season, 99999]) {
    for (const id of ids) s.players[id].comeback = value;
    const g = model(v);
    for (const id of ids) {
      const p = g.state.players[id];
      assert.ok(T.isExempt(p));
      assert.equal(T.permanentReason(p), '该选手本身就不会自然退役。');
      assert.deepEqual(T.onceStatus(g, p), {
        checked:true, disabled:true, warning:false, message:'该选手本身就不会自然退役。'
      });
      assert.throws(() => T.setPermanent(g, id, value !== 99999), /本身就不会/);
      assert.throws(() => T.setOnce(g, id, true), /本身就不会/);
    }
    assert.equal(T.exportJSON(g), g.doc.text);
    assert.equal(g.seasonProtection?.size || 0, 0);
  }
  // Signing with the same CN team does not change a foreign player's exemption.
  assert.equal(T.isExempt({...template, id:'lp-82565', age:20}), false);
});

test('单次保护核对当季世界赛、结束邮件、市场、待办、入伍、年龄和当前编辑', () => {
  assert.match(T.windowReason(null), /导入/);
  const v = winter(), s = v.state, id = s.club.lineup[0];
  const invalid = [
    {date:'2027-12-18'}, {phase:'event'}, {events:{}}, {inbox:[]}, {market:{opened:2028}},
    {inbox:[...s.inbox,{title:'转会期开启',date:s.date}]}, {rivals:{heat:{season:2029}}},
    {decisions:[{playerId:id}]}, {pendingSeries:'x'}, {run:{over:true}}
  ];
  for (const fields of invalid) assert.ok(T.windowReason({...s,...fields}));
  assert.equal(T.windowReason({...s,week:876,market:{opened:2027}}), '');
  const g = model(v), p = g.state.players[id];
  for (const fields of [{callUp:2029},{age:26},{comeback:99999},{teamId:null},{contract:{temp:true}},
    {retired:true},{service:{}},{lastDeal:true},{id:'owl-123'},{delisted:true}])
    assert.ok(T.onceReason(g.state, {...p,...fields}));
  T.setOnce(g, id, true);
  g.setNumber(R.playerPath(id,'age'), '26');
  assert.throws(() => T.exportJSON(g), /没有自然退役风险/);
  T.setOnce(g, id, false);
  assert.equal(JSON.parse(T.exportJSON(g)).state.market?.opened, undefined);
  assert.throws(() => T.setOnce(g, id, true), /没有自然退役风险/);
  g.setNumber(R.playerPath(id,'age'), '33');
  T.setOnce(g, id, true);
  T.setPermanent(g, id, true);
  assert.equal(g.seasonProtection.size, 0);
  assert.equal(JSON.parse(T.exportJSON(g)).state.market?.opened, undefined);
});

test('复出四种组合仅重置自由身份和复出字段，优惠需要对应位置缺人', () => {
  const v = winter(), s = v.state, id = 'lp-82565', p = s.players[id];
  Object.assign(p, {teamId:null,contract:null,retired:true,comeback:0});
  for (const [a,b,n] of [[false,false,undefined],[true,false,2028],[false,true,99999],[true,true,99999]]) {
    const g = model(v);
    T.revive(g,id,a,b);
    const expected = {...p,retired:false,comeback:n};
    if (n === undefined) delete expected.comeback;
    const after = JSON.parse(T.exportJSON(g));
    assert.deepEqual(after.state.players[id], expected);
    assert.throws(() => T.revive(g,id,a,b), /已退役/);
    const next = model(after), pl = next.state.players[id];
    assert.equal(S.market(next,pl).comeback, false);
    next.roster = next.roster.filter(q=>q.role!==pl.role);
    next.state.season++;
    assert.equal(S.market(next,pl).comeback, a || b);
    pl.teamId='club';
    assert.equal(S.market(next,pl).comeback, false);
  }
});

test('服役、下架、停赛、仅限请神池或无法确认身份的选手不可复出', () => {
  const v = winter(), s = v.state;
  for (const fields of [{service:{}},{delisted:true},{suspended:true},{banned:true},{debut:2031},
    {teamId:'club'},{contract:{temp:true}},{id:'owl-49891-19'},{id:'lp-117868'},{id:'unknown'}]) {
    const p = {...s.players['lp-82565'],retired:true,teamId:null,contract:null,...fields};
    s.players[p.id] = p;
    assert.ok(T.revivalReason(s,p));
  }
});

test('多人勾选不提前写档，原抽签保底不顺延，入伍和到期合同正常结算，重复导出一致', () => {
  const v = winter(), s = v.state;
  const [tank,a,b,service] = s.club.lineup;
  const team = Object.keys(s.teams).find(id => id!=='club');
  // Two teams need at least five active damage players. With six available,
  // a protected winner must not shift the final retirement onto another DPS.
  const damage = Object.values(s.players).filter(p => p.role==='dps' && p.teamId!=='club' && !p.retired)
    .slice(0,4);
  const last = Object.values(s.players).find(p=>p.role==='support'&&p.teamId!=='club'&&!p.retired);
  const ids = [...s.club.lineup,...damage.map(p=>p.id),last.id];
  s.teams = {club:s.teams.club,[team]:s.teams[team]};
  s.players = Object.fromEntries(ids.map(id=>[id,s.players[id]]));
  for (const p of [...damage,last]) Object.assign(p,{age:22,teamId:team,contract:{salary:10,until:2028}});
  last.lastDeal = true;
  for (const p of Object.values(s.players)) delete p.callUp;
  s.players[service].callUp=2029;
  s.players[service].contract.bet={share:0.3};
  s.players[service].out={matches:1};
  s.negotiations={[service]:{status:'signed'}};
  s.players[tank].age=23;
  s.players[s.club.lineup[4]].age=23;
  for (s.seed=1;s.seed<100;s.seed++) {
    const roll=C.random(K.gameHash(s.seed,'retire',2029));
    if (roll()<0.55 && roll()<0.55) break;
  }
  assert.ok(s.seed<100);
  const [first,second] = [a,b].sort((x,y)=>K.ability(s.players[x])-K.ability(s.players[y]));
  const g = model(v);
  T.setOnce(g,first,true);
  T.setOnce(g,second,true);
  assert.equal(g.doc.edits.size,0);
  assert.equal(g.state.market?.opened,undefined);
  const text = T.exportJSON(g);
  assert.equal(T.exportJSON(g),text);
  const settled = JSON.parse(text).state;
  assert.deepEqual(Object.keys(settled.players),ids);
  assert.deepEqual(settled.market,{opened:2028,on:s.date});
  assert.deepEqual(settled.players[first],s.players[first]);
  assert.deepEqual(settled.players[second],s.players[second]);
  assert.equal(settled.inbox[0].title,'转会期开启');
  assert.equal(settled.players[service].service.until,'2030-07-05');
  assert.equal(settled.players[service].service.bet,0.3);
  assert.equal(settled.players[service].out,undefined);
  assert.equal(settled.negotiations[service],undefined);
  assert.ok(!settled.club.lineup.includes(service));
  assert.ok(settled.players[last.id].delisted);
  T.setOnce(g,first,false);
  const control = JSON.parse(T.exportJSON(g)).state;
  assert.ok(control.players[first].retired);
  for (const id of ids.filter(x=>x!==first)) assert.deepEqual(settled.players[id],control.players[id]);
  T.setOnce(g,second,false);
  assert.equal(T.exportJSON(g),g.doc.text);
  const reread=model(JSON.parse(text));
  assert.throws(()=>T.setOnce(reread,first,true),/重复结算/);
  assert.equal(T.exportJSON(reread),text);
});

function marketFixture() {
  const v = fixture(), s = v.state;
  s.teams.club.reputation = 100;
  s.teams.club.cohesion = 45;
  s.club.cash = 999999;
  s.missions = {week:s.week,list:[]};
  s.story = {known:s.club.lineup.slice(),seen:{},queue:[]};
  return v;
}
function signs(g, id='lp-105880') {
  const p = g.state.players[id], info = S.market(g, p);
  return Signing.reminders(g,p,info).map(x=>x.label + ' ' + x.detail).join('\n');
}
test('不事买断只提醒当季仍生效的买断风险，允许正常签约，浏览不写档',()=>{
  const v = marketFixture(), s = v.state;
  s.goals.current.clause='nobuy';
  const g=model(v), c=g.state.goals.current;
  const info=S.market(g,g.state.players['lp-105880']);
  assert.deepEqual(info.requirements,[]);
  assert.match(signs(g),/买断将使「不事买断」失效/);
  assert.equal(c.broken,undefined);
  assert.doesNotMatch(signs(g,'lp-40446'),/不事买断/);
  assert.equal(T.exportJSON(g),g.doc.text);
  c.broken=true;
  assert.doesNotMatch(signs(g),/不事买断/);
  c.broken=false;c.season--;
  assert.doesNotMatch(signs(g),/不事买断/);
  c.season++;g.state.players['lp-105880'].lastDeal=true;
  assert.equal(signs(g),'');
});
test('本土阵容、对赌阵容、薪资红线和阵容换血按各自的生效条件提示',()=>{
  const g=model(marketFixture()), c=g.state.goals.current;
  c.clause='local';
  assert.match(signs(g),/外援上场影响「本土阵容」/);
  assert.doesNotMatch(signs(g,'lp-40446'),/本土阵容/);
  c.clause='bet';
  assert.match(signs(g),/非对赌合同出场/);
  c.clause='rotate';c.five=g.state.club.lineup;
  assert.match(signs(g),/出场率须低于 50%/);
  c.clause='payroll';c.cap=710;
  assert.match(signs(g),/年薪额度剩 110 万/);
  M.changePlayer(g,c.five[0],'salary',240);
  assert.match(signs(g),/已超「薪资红线」10 万/);
  c.broken=true;
  assert.doesNotMatch(signs(g),/薪资红线/);
  delete g.state.goals;g.state.run={challenges:['local']};
  assert.ok(S.market(g,g.state.players['lp-105880']).requirements.includes('本土班底限制外援'));
  assert.equal(signs(g),'');
});
test('签约提醒读取待导出资金、默契、年龄和转会计划，超额费不含海外溢价',()=>{
  const v=marketFixture(),s=v.state,id='lp-105880';
  s.date=s.season+'-12-15';s.phase='offseason';
  s.market={opened:s.season,plan:[{player:id,team:'weibo-gaming',from:s.players[id].teamId}]};
  const g=model(v),p=g.state.players[id];
  const q=S.market(g,p);
  assert.equal(q.imports,4);
  assert.equal(q.extraImportFee,Math.round(8*1.13**(q.rating-60))*3);
  assert.match(signs(g),/团队默契 45 → 39/);
  assert.match(signs(g),/谈判底线提高/);
  assert.doesNotMatch(signs(g),/资金不足/);
  g.setNumber(R.clubPath('cash'), '0');
  g.setNumber(['state','teams','club','cohesion'],'19');
  g.setNumber(R.playerPath(id,'age'),'30');
  assert.match(signs(g),/资金不足/);
  assert.match(signs(g),/团队默契 19 → 15/);
  assert.match(signs(g),/老将不死/);
  g.state.market.plan[0].from=null;
  assert.doesNotMatch(signs(g),/谈判底线提高/);
  assert.equal(S.market(g,g.state.players['lp-40446']).extraImportFee,0);
  assert.match(signs(g,'lp-82565'),/2028 年初入伍/);
  p.retired=true;
  assert.equal(signs(g),'');
});
test('本周任务和门槛成就只在有效时显示，缺员优惠按位置变化',()=>{
  const v=marketFixture(),s=v.state,id='lp-27877';
  s.missions.list.push({kind:'sign',target:1,base:14,claimed:false});
  Object.assign(s.counters,{signings:14,youngSignings:2});
  s.players[id].age=20;
  s.players['lp-83130'].teamId=null;
  s.players['lp-83130'].comeback=0;
  const g=model(v), msg=signs(g,id);
  for(const text of ['五人成队','联合国战队','慧眼识珠','图鉴收藏家','可完成本周签约任务','将补齐输出人数'])
    assert.ok(msg.includes(text),text);
  assert.doesNotMatch(msg,/团队默契/);
  g.state.missions.list[0].claimed=true;
  g.state.achievements={roster:'done',global:'done',scout:'done',collector:'done'};
  assert.doesNotMatch(signs(g,id),/可达成|签约任务|慧眼识珠/);
});
test('重逢和老东家只作可能性提示，过滤重复人物、冷却、已排队与过期对手',()=>{
  const v=marketFixture(),s=v.state;
  s.series.next={teams:['club','milk-tea'],date:'2026-12-26'};
  const g=model(v),story=g.state.story;
  assert.match(signs(g),/MER1T（久别重逢）/);
  assert.match(signs(g,'lp-40446'),/可能触发「对上老东家」/);
  g.state.series.next.date='2026-12-27';
  assert.doesNotMatch(signs(g,'lp-40446'),/对上老东家/);
  story.seen['!reunion.duo:lp-105880,lp-83130']=g.state.week;
  assert.match(signs(g),/MER1T（昔日队友）/);
  story.seen['reunion.mate']=g.state.week;
  assert.doesNotMatch(signs(g),/重逢/);
  story.seen={};story.queue=[{slots:{a:'lp-83130',b:'lp-105880'}}];
  assert.doesNotMatch(signs(g),/重逢/);
  story.queue=[];story.known.push('lp-105880');
  assert.doesNotMatch(signs(g),/重逢/);
});

test('历史队友与剧情冷却无关，去重，区分国家队、老部下和执教经历',()=>{
  const a='lp-27877', b='lp-48803', blocked='lp-68997';
  assert.deepEqual(Squad.teammates(a,[a,b,blocked,b],b),[{id:b,club:true,flag:true,carried:true}]);
  const r=K.relations();
  const [c,d]=Object.keys(r.history).find(k=>!r.reunions[k]&&!r.blocked.includes(k)).split('|');
  assert.deepEqual(Squad.teammates(c,[d]),[]);
  const [e,f]=Object.keys(r.reunions).find(k=>r.reunions[k].join()==='flag'&&!r.blocked.includes(k)).split('|');
  assert.deepEqual(Squad.teammates(e,[f]),[{id:f,club:false,flag:true,carried:false}]);
  assert.deepEqual(Squad.teammates(a,[]),[]);
});

test('首周补签只补名单与空缺首发，保留资金、任务、换血基准和已有出场顺序',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:'rotate',stars:0,level:0},5);
  const g=model(v), id='lp-40446';
  assert.equal(Recruitment.openingReason(g),'');
  assert.equal(g.state.club.lineup.length,0);
  const first=Recruitment.offer(g,id,true);
  assert.equal(first.total,0);
  Recruitment.sign(g,id,true,first);
  const lineup=['lp-48803','lp-82565','lp-83063','lp-105880',id];
  assert.deepEqual(g.state.club.lineup,lineup);
  Recruitment.sign(g,'lp-27877',true);
  const out=JSON.parse(g.doc.serialize()).state;
  for (const k of ['history','missions','inbox','goals','negotiations','counters','achievements'])
    assert.deepEqual(out[k],v.state[k]);
  assert.equal(out.club.cash,v.state.club.cash);
  assert.deepEqual(out.club.lineup,lineup);
  assert.equal(out.players['lp-27877'].contract.salary,400);
  assert.equal(out.players[id].contract.promise,null);
  assert.equal(out.players[id].contract.until,out.season+1);
  assert.throws(()=>Recruitment.sign(g,id,true),/已在本队/);
  const restored=model(JSON.parse(g.doc.serialize()));
  assert.equal(restored.roster.length,7);
  assert.equal(Recruitment.openingReason(restored),'');
  M.validate(restored);
});

test('首周补签拦截伪首周、进行中或已结束比赛、既有交易、异常名单和满员，拒绝后不写档',()=>{
  const base=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},2);
  for(const change of [
    s=>s.week++,s=>s.date='2026-11-09',s=>s.pendingSeries='qa',
    s=>s.series.qa={maps:[{}]},s=>s.counters.signings++,s=>s.negotiations.other={status:'open'},
    s=>s.history.push({text:'签下 A'}),s=>s.market={opened:s.season},s=>s.players['lp-48803'].contract.listed={},
    s=>s.club.lineup=['lp-27877'],s=>s.players['lp-27877'].service={until:'2029-01-01'},
    s=>s.players['lp-27877'].retired=true,s=>s.players['lp-27877'].delisted=true
  ]){
    const v=structuredClone(base);change(v.state);const g=model(v);
    assert.throws(()=>Recruitment.sign(g,'lp-27877',true));
    assert.equal(g.doc.edits.size,0);
  }
  const g=model(base);
  for(const id of ['lp-82565','lp-83063','lp-105880','lp-40446','lp-83130','lp-27877'])Recruitment.sign(g,id,true);
  assert.throws(()=>Recruitment.sign(g,'lp-28521',true),/名单已满/);
});

test('直接买断替换旧约，扣费、标记不事买断、记录谈判及邮件。重新编辑与暂存恢复不重复扣费',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},5),s=v.state;
  const id='lp-27877';
  s.week=20;s.club.cash=50000;s.teams.club.reputation=100;s.goals.current.clause='nobuy';
  s.negotiations[id]={status:'open',round:1,log:[{result:'far'}]};
  Object.assign(s.players[id].contract,{listed:{fee:1},raised:{ask:{salary:99}},bet:{share:.2}});
  s.missions={week:20,list:[{kind:'sign',base:14,target:1,claimed:false}]};
  s.counters.signings=14;
  const g=model(v), q=Recruitment.offer(g,id);
  assert.ok(q.fee>0 && q.signing>0);
  assert.equal(q.total,q.fee+q.signing+q.extra);
  assert.equal(g.doc.edits.size,0);
  Recruitment.sign(g,id,false,q);
  assert.equal(g.state.club.cash,50000-q.total);
  assert.equal(g.state.teams.club.cohesion,Math.max(15,s.teams.club.cohesion-6));
  assert.equal(g.state.goals.current.broken,true);
  assert.equal(g.state.counters.signings,15);
  assert.equal(g.state.achievements.collector,s.date);
  assert.equal(g.state.negotiations[id].log.length,2);
  assert.deepEqual(g.state.players[id].contract,{salary:q.salary,until:s.season+1,promise:null});
  assert.ok(g.state.inbox.some(m=>m.title==='Qinlo 加盟'));
  assert.ok(g.state.inbox.some(m=>m.title.endsWith('同意转会')));
  assert.equal(g.state.history[0].text,'签下 Qinlo');
  assert.equal(new Set(g.state.inbox.map(m=>m.id)).size,g.state.inbox.length);
  const after=g.doc.serialize();
  assert.throws(()=>Recruitment.sign(g,id),/已在本队/);
  assert.equal(g.doc.serialize(),after);
  const reopened=model(v);
  for(const {path,raw} of g.doc.edits.values())reopened.doc.put(path,raw);
  M.refresh(reopened);S.restore(reopened);
  assert.equal(reopened.state.counters.signings,15);
  assert.equal(reopened.roster.length,6);
  assert.deepEqual(reopened.state.inbox,g.state.inbox);
  assert.deepEqual(reopened.state.players[id].contract,g.state.players[id].contract);
  M.changePlayer(reopened,id,'salary',333);
  M.changePlayer(reopened,id,'promise','starter');
  const output=JSON.parse(reopened.doc.serialize()).state;
  assert.deepEqual(output.players[id].contract,{salary:333,until:s.season+1,promise:'starter'});
  assert.equal(output.club.cash,50000-q.total);
  assert.deepEqual(output.missions,s.missions);
  M.validate(reopened);
});

test('赛季中正常签约复出自由选手不破坏不事买断，覆盖旧合同，保留复出信息，连续引援按新余额结算',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},0);
  const s=v.state,id='lp-27877',other='lp-110100';
  s.club.cash=30000;s.teams.club.reputation=100;
  s.goals.current.clause='nobuy';
  s.counters.youngSignings=2;
  Object.assign(s.players[id],{retired:true,teamId:null,age:20});
  s.players[other].age=30;
  const g=model(v);
  assert.throws(()=>Recruitment.sign(g,id),/退役/);
  T.revive(g,id,true,false);
  assert.equal(S.market(g,g.state.players[id]).comeback,true);
  const q=Recruitment.sign(g,id);
  assert.equal(q.fee,0);assert.equal(g.state.counters.youngSignings,3);
  assert.equal(g.state.achievements.scout,s.date);
  assert.throws(()=>Recruitment.sign(g,other,true),/交易/);
  const z=Recruitment.sign(g,other);
  const out=JSON.parse(g.doc.serialize()).state;
  assert.equal(out.counters.veteranSignings,1);
  assert.equal(out.achievements.veteran,s.date);
  assert.equal(out.club.cash,30000-q.total-z.total);
  assert.equal(out.players[id].comeback,s.season);
  assert.deepEqual(out.players[id].contract,{salary:q.salary,until:s.season+1,promise:null});
  assert.equal(out.counters.signings,2);
  assert.equal(out.goals.current.broken,undefined);
  assert.equal(out.inbox.filter(m=>m.kind==='signing').length,2);
  M.validate(g);
});

test('直接签约按当前资金、名额、比赛和谈判状态复核，年末合同从下赛季起算',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},0),id='lp-27877';
  const s=v.state;s.club.cash=30000;s.teams.club.reputation=100;s.week=59;s.date='2027-12-13';
  s.market={opened:2027,plan:[{player:id,from:s.players[id].teamId,team:'weibo-gaming'}]};
  const g=model(v), q=Recruitment.offer(g,id);
  assert.ok(Signing.competition(g.state,g.state.players[id]).points>0);
  assert.equal(q.until,2029);
  g.setNumber(R.clubPath('cash'),'0');
  assert.throws(()=>Recruitment.sign(g,id,false,q),/资金不足/);
  g.setNumber(R.clubPath('cash'),'20000');
  assert.throws(()=>Recruitment.sign(g,id,false,q),/重新确认/);
  assert.equal(g.doc.edits.size,1);
  g.state.pendingSeries='test';
  assert.throws(()=>Recruitment.sign(g,id),/比赛/);
  s.negotiations[id]={status:'refused'};
  assert.throws(()=>Recruitment.sign(model(v),id),/已拒绝/);
});

test('自定义签约按实际年薪收取签约费，合同、承诺、谈判记录与邮件一致',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},0), id='lp-27877';
  const s=v.state;s.week=20;s.club.cash=30000;s.teams.club.reputation=100;
  for (const bet of [false,true]) for (const promise of [null,'rotation','starter']) {
    const g=model(v);
    const q=Recruitment.offer(g,id,false,undefined,{salary:555,years:5,promise,bet});
    assert.equal(g.doc.edits.size,0);
    assert.equal(q.signing,bet?28:56);
    assert.equal(q.demand,bet?Math.max(1,Math.round(S.market(g,g.state.players[id]).demand/2)):S.market(g,g.state.players[id]).demand);
    Recruitment.sign(g,id,false,q);
    const out=JSON.parse(g.doc.serialize()).state;
    const c=out.players[id].contract, log=out.negotiations[id].log.at(-1);
    assert.deepEqual(c,{salary:555,promise,until:s.season+4,...(bet?{bet:{since:s.date,share:.2}}:{})});
    assert.equal(log.years,5);assert.equal(log.promise,promise);assert.equal(log.salary,555);
    assert.equal(!!log.bet,bet);
    assert.equal(out.club.cash,s.club.cash-q.total);
    const mail=out.inbox.find(m=>m.kind==='signing').body;
    assert.ok(mail.includes('签约费 '+q.signing+' 万'));
    assert.equal(mail.includes('对赌合同'),bet);
    assert.equal(mail.includes('承诺首发'),promise==='starter');
    assert.equal(mail.includes('承诺轮换'),promise==='rotation');
    M.validate(g);
  }
});

test('直接签约支持预签范围，报价低于接受线不免除买断费，资金不足仍拒绝',()=>{
  const v=openingRecord({mode:'career',main:'world',clause:null,stars:0,level:0},0), id='lp-27877';
  const s=v.state;s.week=59;s.date='2027-12-13';s.teams.club.reputation=100;s.club.cash=30000;
  const g=model(v);
  const preview=terms=>Recruitment.offer(g,id,false,undefined,terms);
  for (const terms of [{salary:-1},{salary:10000},{salary:0.1},{years:0},{years:100},{years:1.5},{bet:'bet'},{promise:'invalid'}])
    assert.throws(()=>preview(terms));
  assert.equal(g.doc.edits.size,0);
  const base=preview({}),high=preview({salary:9999,years:1}),low=preview({salary:0,years:99,promise:'starter'});
  assert.equal(base.salary,base.suggested);assert.equal(base.years,2);assert.equal(base.promise,null);
  assert.equal(base.bet,false);
  assert.equal(high.until,s.season+1);assert.equal(high.signing,1000);
  assert.ok(low.score<low.line);assert.equal(low.total,base.fee);assert.ok(low.total>0);
  assert.equal(low.until,s.season+99);assert.equal(low.signing,0);
  g.setNumber(R.clubPath('cash'),String(base.fee-1));
  assert.throws(()=>Recruitment.sign(g,id,false,low),/资金不足/);
  g.setNumber(R.clubPath('cash'),String(base.fee));
  assert.match(preview({}).reason,/资金不足/);
  Recruitment.sign(g,id,false,preview({salary:0,years:99,promise:'starter'}));
  assert.equal(g.state.club.cash,0);
  assert.deepEqual(g.state.players[id].contract,{salary:0,until:s.season+99,promise:'starter'});
  M.validate(g);
});
