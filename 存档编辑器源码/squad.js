/* Read pending SourceJSON edits so the contract and roster pages agree
   before export and when an iOS draft is reopened. */
const Squad = (() => {
  'use strict';
  const pp = EditorModel.playerPath;
  const path = (...parts) => ['state', ...parts];
  const read = (g, at) => JSON.parse(g.doc.raw(at) ?? 'null');
  const put = (g, at, v) => g.doc.put(at, JSON.stringify(v));
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function check(n, lo, hi, label, whole = true) {
    if (!Number.isFinite(n) || n < lo || n > hi || (whole && !Number.isInteger(n)))
      throw Error(label + '须在 ' + lo + ' 至 ' + hi + ' 之间。');
    return n;
  }
  function player(g, id) {
    const p = g.state.players[id];
    if (!p || p.teamId !== g.teamId) throw Error('请选择当前在队选手。');
    return p;
  }
  const tenure = (g, id) => Number(g.number(pp(id, 'tenure')));
  function setTenure(g, id, n) {
    player(g, id);
    g.setNumber(pp(id, 'tenure'), String(check(n, 0, 9999, '队龄')));
  }
  const pair = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const tiers = [
    { name: '羁绊', range: '≥ 60', intent: 5, synergy: 2 },
    { name: '合拍', range: '≥ 25 且 < 60', intent: 3, synergy: 1 },
    { name: '平常', range: '> −15 且 < 25', intent: 0, synergy: 0 },
    { name: '别扭', range: '> −50 且 ≤ −15', intent: -3, synergy: -1.5 },
    { name: '矛盾', range: '≤ −50', intent: -6, synergy: -3 }
  ];
  const tier = v => tiers[v >= 60 ? 0 : v >= 25 ? 1 : v > -15 ? 2 : v > -50 ? 3 : 4];
  function history(id, other) {
    const {person, history, blocked, seasons} = CareerSetup.relations();
    const a = person[id] || id, b = person[other] || other, key = pair(a, b);
    if (blocked.includes(key)) return null;
    let score = history[key] || 0;
    if ((person[id] || person[other]) && a !== b) {
      const same = (seasons[a] || []).filter(t => seasons[b]?.includes(t)).length;
      score = Math.max(score, same >= 2 ? 40 : same ? 25 : 0);
    }
    return score;
  }
  // Coaching contributes to the relationship score but is not evidence
  // that two players were teammates. Use the recorded pair types instead.
  function teammates(id, others, carried) {
    const data = CareerSetup.relations(), person = key => data.person[key] || key;
    const matches = [], seen = new Set([person(id)]);
    for (const other of others) {
      if (!other || seen.has(person(other))) continue;
      seen.add(person(other));
      const key = pair(person(id),person(other));
      if (data.blocked.includes(key)) continue;
      const kinds = data.reunions[key] || [];
      const sameSeason = (data.person[id] || data.person[other]) &&
        data.seasons[person(id)]?.some(season => data.seasons[person(other)]?.includes(season));
      const club = sameSeason || kinds.includes('mate') || kinds.includes('duo'), flag = kinds.includes('flag');
      if (club || flag) matches.push({id:other, club:!!club, flag, carried:other === carried});
    }
    return matches;
  }
  function base(g, id, other) {
    const past = history(id, other);
    if (past === null || id === other) return null;
    const weeks = Math.max(0, Math.min(tenure(g, id), tenure(g, other), g.state.week - 1));
    return past + Math.min(30, weeks * 0.6);
  }
  // First-week saves have no story. Initialise it only on the first real edit.
  function storyNumber(g, group, key) {
    return Number(g.number(path('story', group, key)));
  }
  function setStory(g, group, key, n) {
    const s = g.state, st = s.story;
    if (!st) {
      const known = s.week > 1 ? [
        ...g.roster.filter(p => !s.players[p.id].contract?.temp).map(p => p.id),
        ...Object.values(s.staff || {}).filter(x => x.teamId === g.teamId).map(x => x.id)
      ] : [];
      const defaults = {since:s.week, seen:{}, flags:{}, queue:[], lead:{}, card:s.week,
        relationCards:0, feed:[], arrivals:[], boosts:[], known};
      for (const [k,v] of Object.entries(defaults)) put(g, path('story',k),v);
    }
    for (const k of ['delta','intent']) {
      const parent = path('story',k);
      if (k === group) g.doc.reset(parent);
      else if (!st?.[k] && ![...g.doc.edits.values()].some(e => e.path[1] === 'story' && e.path[2] === k))
        put(g, parent, {});
    }
    g.setNumber(path('story', group, key), String(n));
  }
  function relation(g, id, other) {
    const start = base(g, id, other);
    return start === null ? 0 : clamp(start + storyNumber(g, 'delta', pair(id, other)), -100, 100);
  }
  function setRelation(g, id, other, n) {
    player(g, id); player(g, other);
    check(n, -100, 100, '队友关系', false);
    const start = base(g, id, other);
    if (start === null) throw Error('这组关系在游戏内固定为 0。');
    if (relation(g, id, other) === n) return;
    let delta = n - start;
    // Avoid floating-point cancellation on the four inclusive tier boundaries.
    if (tier(start + delta) !== tier(n)) delta += Math.sign(n - (start + delta)) * 1e-10;
    setStory(g, 'delta', pair(id, other), delta);
  }
  const intent = (g, id) => storyNumber(g, 'intent', id);
  function setIntent(g, id, n) {
    player(g, id);
    check(n, -8, 8, '剧情事件加成');
    if (intent(g,id) !== n) setStory(g, 'intent', id, n);
  }
  function maximize(g) {
    for (const {id} of g.roster) setTenure(g, id, 9999);
    g.roster.forEach(({id}, i) => {
      for (const other of g.roster.slice(i + 1))
        if (history(id,other.id) !== null) setRelation(g, id, other.id, 100);
    });
  }
  const talkPath = id => path('negotiations', id);
  const appealPath = id => path('appeals', id);
  const angles = {title:'冠军记忆', mates:'队友情谊', veteran:'元老情分'};
  const requirements = {
    title:'需随队夺冠',
    mates:'需合拍或羁绊队友',
    veteran:'需队龄 40 周或累计出场 40 小局'
  };
  const defaults = kind => ({success:kind === 'title' ? 8 : 6, failure:-5});
  function talk(g, id) {
    const t = read(g, talkPath(id));
    return t?.kind === 'renew' && ['open','refused'].includes(t.status) ? t : null;
  }
  function used(g, id) {
    const record = read(g, appealPath(id));
    return record?.season === g.state.season ? record : null;
  }
  function resetTalk(g, id, keep) {
    player(g, id);
    const t = talk(g,id);
    if (!t) throw Error('本周没有需要重置的续约谈判。');
    if (keep) {
      if (t.status === 'refused') { delete t.mood; delete t.note; }
      t.patience = 3;
      t.status = 'open';
    }
    put(g, talkPath(id), keep ? t : undefined);
  }
  function resetAppeal(g, id) {
    player(g,id);
    const record = used(g,id);
    if (!record) throw Error('本赛季尚未使用往昔情谊。');
    put(g, appealPath(id), undefined);
    const t = talk(g,id);
    // Refund only a documented appeal failure. A later walkout due to a low
    // offer must not be undone by resetting a different mechanic.
    if (!t || t.counter || t.log?.at(-1)?.result === 'walked') return;
    if (record.value <= 0 && t.mood === 'far') {
      t.patience = Math.min(3, (t.patience ?? 3) + 1);
      t.status = 'open';
    }
    if (['far','close'].includes(t.mood)) {
      delete t.note; delete t.mood;
      put(g,talkPath(id),t);
    }
  }
  function writeAppeal(g, id, angle, outcome, n) {
    const p = player(g,id);
    if (!p.contract || p.contract.temp || CareerSetup.lastDeal(p,id)) throw Error('该选手无法续约。');
    if (!Object.hasOwn(angles,angle) || !['success','failure'].includes(outcome)) throw Error('请选择情谊类型。');
    check(n, outcome === 'failure' ? -999 : 0, outcome === 'failure' ? 0 : 999, '往昔情谊加成');
    put(g, appealPath(id), {season:g.state.season, angle, value:n});
  }
  function tally(s, id) {
    let maps = 0, champion = false, teamMaps = 0;
    const title = event => !['league','challenger','promotion'].includes(s.events?.[event]?.kind);
    for (const ledger of Object.values(s.ledger || {})) {
      const line = ledger[id];
      if (!line) continue;
      maps += line[0];
      if (line[2]?.some(title)) champion = true;
    }
    for (const match of Object.values(s.series || {})) {
      if (!match.teams?.includes(s.club.teamId)) continue;
      const event = s.events?.[match.eventId];
      if (!event) continue;
      if (event.season === s.season) teamMaps += match.maps?.length || 0;
      for (const map of match.maps || []) if (map.lineups?.[s.club.teamId]?.includes(id)) {
        maps++;
        if (event.champion === s.club.teamId && title(event.id)) champion = true;
      }
    }
    return {maps, champion, teamMaps};
  }
  function promiseStatus(s, id, teamMaps = tally(s, id).teamMaps) {
    const p = s.players[id], starts = p.starts ?? 0;
    const required = p.contract?.promise === 'starter';
    const kept = required && starts >= 6;
    const broken = required && !kept && teamMaps >= 12;
    return { starts, teamMaps, required, kept, broken, factor: kept ? 0.95 : broken ? 1.15 : 1 };
  }
  function preview(g, pl) {
    const {id} = pl, s = g.state, p = player(g,id);
    const draw = (key, period) => Contracts.random(CareerSetup.gameHash(s.seed,key,id,period))();
    const threshold = draw('appeal',s.season), line = 96 + draw('line',s.week) * 10;
    const age = Number(g.number(pp(id,'age')));
    const prefs = CareerSetup.contractPriorities({id,age},Contracts.rating(g,pl));
    const history = tally(s,id), weeks = tenure(g,id);
    const {broken} = promiseStatus(s, id, history.teamMaps);
    const ties = g.roster.filter(o => o.id !== id).map(o => relation(g,id,o.id));
    const best = Math.max(-100,...ties);
    const team = clamp(ties.reduce((a,x) => a + tier(x).intent,0),-8,8);
    const morale = Number(g.number(pp(id,'morale')));
    const money = prefs[0] === 'money' ? -.2 : prefs[1] === 'money' ? -.1 : 0;
    const rate = (m,extra) => clamp(.45 + (m - 65) / 100 + money - (broken ? .25 : 0) + extra,.1,.9);
    function option(key, open, extra) {
      let minimum = null;
      // The game also checks morale >= 25 before allowing a negotiation.
      if (open) for (let m = 25; m <= 100; m++) if (rate(m,extra) > threshold) { minimum = m; break; }
      const chance = open ? rate(morale,extra) : 0;
      return {key,open,chance,minimum,requirement:requirements[key],passes:open && chance > threshold};
    }
    return {line,threshold,prefs,broken,team,morale,options:[
      option('title',history.champion,prefs.includes('ambition') ? .15 : 0),
      option('mates',best >= 25,best >= 60 ? .15 : 0),
      option('veteran',weeks >= 40 || history.maps >= 40,
        (prefs.includes('security') ? .15 : 0) + (weeks >= 80 ? .1 : 0))
    ]};
  }
  function setMinimum(g, pl, key) {
    const info = preview(g,pl), option = info.options.find(o => o.key === key);
    if (!option || option.minimum === null) throw Error('当前条件下无法通过调整士气达成。');
    if (info.morale < option.minimum && !(option.passes && info.morale >= 25))
      g.setNumber(pp(pl.id,'morale'),String(option.minimum));
  }
  function validate(g) {
    for (const {path:p, raw} of g.doc.edits.values()) {
      if (raw === undefined) continue;
      if (p[1] === 'players' && p[3] === 'tenure') check(JSON.parse(raw),0,9999,'队龄');
      if (p[1] === 'story' && p.length === 4) {
        if (p[2] === 'intent') check(JSON.parse(raw),-8,8,'剧情事件加成');
        if (p[2] === 'delta') {
          const [a,b] = p[3].split('|');
          check(JSON.parse(raw),-175,100,'关系修正值',false);
          if (history(a,b) === null || a === b) throw Error('这组关系无法修改。');
        }
      }
      if (p[1] === 'appeals' && p.length === 3) {
        const r = JSON.parse(raw);
        if (!Object.hasOwn(angles,r.angle) || r.season !== g.state.season) throw Error('往昔情谊记录有误。');
        check(r.value,-999,999,'往昔情谊加成');
      }
    }
  }
  return {tiers,tier,history,teammates,tenure,setTenure,relation,setRelation,intent,setIntent,maximize,
    angles,requirements,defaults,talk,used,resetTalk,resetAppeal,writeAppeal,promiseStatus,preview,setMinimum,validate};
})();
