// Run with node --test 存档编辑器源码/tests/hero-rules.test.cjs. No player saves required.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const catalog = JSON.parse(read('assets/heroes.json'));
const {GameSave, SourceJSON, H} = new Function('HERO_CATALOG',
  ['codec.js','model.js','hero-rules.js'].map(read).join('\n') +
  '\nreturn {GameSave: EditorModel.GameSave, SourceJSON: ArchiveCodec.SourceJSON, H: HeroRules};'
)(catalog);
function sample() {
  const players = {};
  for (const [index,role] of ['tank','dps','dps','support','support'].entries()) {
    const id = 'p' + index;
    const heroes = Object.fromEntries(Object.keys(catalog).filter(h => catalog[h].role === role).map(h => [h,65]));
    players[id] = { id, role, teamId:'club', age:22, fatigue:0, morale:65, heroes,
      attributes:{aim:80,awareness:80,communication:80,positioning:80,decisions:80,composure:80} };
  }
  players.p1.heroes.echo = 104.9633414443325;
  players.p2.heroes.echo = 99;
  players.p2.morale = 90;
  const state = {players, teams:{club:{}},club:{teamId:'club',lineup:Object.keys(players)}};
  return new GameSave(new SourceJSON(JSON.stringify({summary:{id:'test',clubName:'A',clubShort:'A',date:'2027-01-01'},state:{...state,teams:{club:{name:'A',short:'A'}},week:1,date:'2027-01-01',events:{}}})));
}
const order = ['tracer','genji','ashe','sojourn','echo','mei'];
test('order edits leave untouched decimals intact and compose with manual edits', () => {
  const g = sample(), p = g.roster[1];
  H.configure(g,p,order,false);
  H.edit(g,p,'mei','75.00000000000001');
  const json = g.doc.serialize();
  assert.ok(json.includes('"mei":75.00000000000001'));
  assert.ok(json.includes('"echo":104.9633414443325'));
  const after = new GameSave(new SourceJSON(json));
  assert.deepEqual(H.preferred(after,after.roster[1]),order);
  assert.deepEqual(H.ranked(g,p),H.ranked(after,after.roster[1]));
  assert.equal(H.ranked(g,p)[0],'echo');
});
test('a chosen hero only rises past remaining competitors, with reversible manual edits', () => {
  const g = sample(), p = g.roster[1];
  H.edit(g,p,'ashe','88.093');
  const before = g.doc.serialize();
  H.configure(g,p,H.preferred(g,p),true);
  assert.deepEqual(Object.keys(g.heroPlans.get(p.id).before),[]);
  H.change(g,p,0,'ashe');
  assert.equal(H.raw(g,p,'ashe'),'105');
  assert.equal(H.raw(g,p,'echo'),'104.9633414443325');
  H.change(g,p,0,'reaper');
  assert.equal(H.raw(g,p,'ashe'),'105');
  H.change(g,p,1,'genji');
  assert.deepEqual(H.ranked(g,p).slice(0,4),['reaper','genji','ashe','echo']);
  H.reset(g,p);
  assert.equal(g.doc.serialize(),before);
});
function tiers() {
  const g = sample(), p = g.roster[1];
  const scores = ['104.9633414443325','101.45','97.12345678901234','94.2','92','86.68'];
  order.forEach((id,i)=>H.edit(g,p,id,scores[i]));
  return {g,p,scores};
}
test('inserting at each of six ranks raises just the newcomer and preserves exact decimals', () => {
  for (let i=0;i<6;i++) {
    const {g,p,scores}=tiers();
    if (i%2) H.configure(g,p,H.preferred(g,p),true);
    H.change(g,p,i,'reaper');
    if (!(i%2)) H.configure(g,p,H.preferred(g,p),true);
    const wanted = order.slice();
    wanted.splice(i,0,'reaper');
    assert.deepEqual(H.ranked(g,p).slice(0,7),wanted);
    assert.deepEqual(Object.keys(g.heroPlans.get(p.id).before),['reaper']);
    assert.equal(H.raw(g,p,'reaper'),i ? scores[i-1] : '105');
    assert.deepEqual(order.map(h=>H.raw(g,p,h)),scores);
    const next = new GameSave(new SourceJSON(g.doc.serialize()));
    assert.deepEqual(H.ranked(next,next.roster[1]).slice(0,7),wanted);
  }
});
test('a correct or tied rank keeps its score, even with a fractional leader', () => {
  const {g,p,scores}=tiers();
  H.edit(g,p,'reaper',scores[3]);
  H.change(g,p,3,'reaper');
  H.configure(g,p,H.preferred(g,p),true);
  assert.deepEqual(Object.keys(g.heroPlans.get(p.id).before),[]);
  assert.equal(H.raw(g,p,'reaper'),scores[3]);
  assert.equal(H.ranked(g,p)[3],'reaper');
  assert.deepEqual(order.map(h=>H.raw(g,p,h)),scores);
});
test('inserting at second shifts a prior manual fourth to fifth without extra raises', () => {
  const {g,p}=tiers();
  H.configure(g,p,order,true);
  H.change(g,p,3,'reaper');
  H.change(g,p,1,'bastion');
  const expected = ['tracer','bastion','genji','ashe','reaper','sojourn'];
  assert.deepEqual(H.preferred(g,p),expected);
  assert.deepEqual(H.ranked(g,p).slice(0,6),expected);
  assert.equal(H.raw(g,p,'bastion'),'104.9633414443325');
  assert.equal(H.raw(g,p,'reaper'),'97.12345678901234');
  assert.deepEqual(Object.keys(g.heroPlans.get(p.id).before),['bastion','reaper']);
  const reopened = new GameSave(new SourceJSON(g.doc.serialize()));
  assert.deepEqual(H.preferred(reopened,reopened.roster[1]),expected);
  H.configure(g,p,H.preferred(g,p),false);
  assert.equal(H.raw(g,p,'reaper'),'65');
  assert.equal(H.raw(g,p,'bastion'),'65');
});
test('moving within six shifts just the intervening heroes, without duplicates or swaps', () => {
  for (const auto of [false,true]) {
    const {g,p}=tiers();
    H.configure(g,p,order,auto);
    H.change(g,p,1,'mei');
    assert.deepEqual(H.preferred(g,p),['tracer','mei','genji','ashe','sojourn','echo']);
    H.change(g,p,5,'mei');
    assert.deepEqual(H.preferred(g,p),order);
    assert.deepEqual(Object.keys(g.heroPlans.get(p.id).before),[]);
  }
});
test('an auto-raised sixth restores its original value when pushed out', () => {
  const {g,p}=tiers();
  H.configure(g,p,order,true);
  H.change(g,p,5,'reaper');
  assert.equal(H.raw(g,p,'reaper'),'92');
  H.change(g,p,1,'bastion');
  assert.deepEqual(H.preferred(g,p),['tracer','bastion','genji','ashe','sojourn','echo']);
  assert.equal(H.raw(g,p,'reaper'),'65');
});
test('ceiling uses all 14 fractional places; invalid numeric changes fail on export', () => {
  const g = sample(), p = g.roster[1];
  H.edit(g,p,'echo','998.00000000000001');
  H.configure(g,p,order,true);
  assert.equal(H.raw(g,p,'tracer'),'999');
  assert.throws(()=>H.edit(g,p,'echo','999.00000000000001'));
  g.doc.put(['state','players',p.id,'heroes','echo'],'1000');
  assert.throws(()=>H.validate(g));
});
test('max preserves configured priorities, preexisting over-limit scores and native top six', () => {
  const source = sample().doc.text.replace('104.9633414443325','1111.555');
  const g = new GameSave(new SourceJSON(source)), p = g.roster[1];
  const previous = H.ranked(g,g.roster[2]).slice(0,6);
  H.configure(g,p,order,true);
  assert.equal(g.heroPlans.get(p.id).auto,false);
  g.maximizePage('heroes');
  H.validate(g);
  const data = JSON.parse(g.doc.serialize()).state.players;
  assert.equal(data.p1.heroes.echo,1111.555);
  assert.deepEqual(Object.keys(data.p1.heroes).slice(0,6),order);
  assert.deepEqual(Object.keys(data.p2.heroes).slice(0,6),previous);
  assert.ok(Object.values(data.p2.heroes).every(v=>v===999));
});
test('shared first choices are detected independently of lineups or match data', () => {
  const g = sample();
  delete g.state.club.lineup;
  const players = g.roster.filter(pl => pl.role === 'dps');
  for (const p of players) H.configure(g,p,order,true);
  const before = g.doc.serialize();
  assert.deepEqual(H.conflicts(g).find(([h])=>h==='tracer'),['tracer',players.map(p=>p.name)]);
  assert.equal(g.doc.serialize(),before);
  H.change(g,players[0],0,'genji');
  assert.ok(!H.conflicts(g).some(([h])=>h==='tracer'));
});
