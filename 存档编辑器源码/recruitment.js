/* Signing in a generated opening and executing a normal quick-sign are
   separate operations. Prepare all changed leaves before updating the save. */
const Recruitment = (() => {
  'use strict';
  const {playerPath: pp, clubPath: cp} = EditorModel;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const off = new Set(RETIREMENT_DATA.off);

  function openingReason(g) {
    const s = g.state;
    if (!CareerSetup.isFirstWeek(s))
      return '仅开局首周、尚未推进的存档可补签。';
    if (s.pendingSeries || Object.values(s.series || {}).some(x => x.winner || x.maps?.length || x.score?.some(Boolean)) ||
        Object.values(s.events || {}).some(x => x.status && x.status !== 'upcoming') ||
        ['seriesWins','seriesLosses','mapWins','mapLosses'].some(k => s.counters?.[k]))
      return '已有比赛记录，不能首周补签。';
    if (s.market?.opened || s.market?.moves?.length || s.history?.length || s.club.lastWeek ||
        Object.keys(s.negotiations || {}).length || s.inbox?.some(m => m.kind === 'signing') ||
        ['signings','veteranSignings','youngSignings'].some(k => s.counters?.[k]))
      return '已有谈判或交易记录，请使用直接签约。';
    if (g.roster.some(({id}) => {
      const q = s.players[id];
      return !q.contract || q.contract.temp || q.contract.listed || q.service || q.retired || q.starts || q.stats?.maps;
    }) || (s.club.lineup || []).some(id => s.players[id]?.teamId !== g.teamId))
      return '现有名单或首发已不符合开局补签条件。';
    return '';
  }

  function blocked(g, p, opening, info) {
    const s = g.state;
    if (s.run?.over) return '本次传承挑战已经结束。';
    if (s.pendingSeries) return '请先在游戏中结束当前比赛。';
    if (off.has(p.id) || p.suspended || p.banned || p.contract?.temp || (p.teamId && !s.teams[p.teamId]))
      return '该选手目前无法签约。';
    if (!opening) return info.requirements.join(' · ');
    const reason = openingReason(g);
    if (reason) return reason;
    // An opening addition uses pre-sign rules, including the opening import
    // policy. A suspension or a duplicate identity is never a pre-sign.
    if (p.retired || p.service || CareerSetup.lastDeal(p) || p.id.startsWith('owl-') ||
        p.debut > s.season || p.noTalk > s.week || !Object.hasOwn(PLAYER_HANDLES,p.id))
      return '该选手不符合预签条件。';
    if (info.duplicate) return '本人已在队中或教练组。';
    if (Season.occupied(g) >= Season.capacity(g)) return '名单已满，请先在基础修改中扩容。';
    return '';
  }

  // Start with the game's quick offer. A manually entered salary is the
  // final salary, including for a bet contract (never halve it twice).
  function directOffer(g, p, info, terms) {
    const {years = 2, promise = null, bet = false} = terms;
    if (!Number.isInteger(years) || years < 1 || years > 99)
      throw Error('合同年限须为 1–99 年的整数。');
    if (typeof bet !== 'boolean') throw Error('合同类型无效。');
    ModeRules.checkPromise(promise);
    const s = g.state, id = p.id;
    const demand = bet ? Math.max(1,Math.round(info.demand * .5)) : info.demand;
    const prefs = CareerSetup.contractPriorities({id, age:info.age}, info.rating);
    const weight = key => prefs[0] === key ? 1.6 : prefs[1] === key ? 1.3 : 1;
    // The native negotiation table stops at three seasons. Longer editor
    // contracts keep the full expiry and use the last available preference.
    const security = (info.age <= 21 && !prefs.includes('security') ? [3,1,-3] : [-4,2,6])[Math.min(years,3)-1];
    const role = promise === 'starter' ? 8 : promise === 'rotation' ? 0 : -6;
    const fame = info.comeback ? 0 : Number(g.number(['state','teams',g.teamId,'reputation'])) -
      Math.max(0, (info.rating - 70) * 3);
    let relation = 0;
    for (const q of g.roster) {
      const base = Squad.history(id, q.id);
      if (base === null) continue;
      // A candidate has no current shared tenure with the buyer's roster.
      const pair = [id,q.id].sort().join('|');
      relation += Squad.tier(base + Number(g.number(['state','story','delta',pair]))).intent;
    }
    const team = clamp(Math.round(clamp(relation, -8, 8) + Squad.intent(g, id)), -10, 10);
    const score = salary => 100 + ((salary / demand - 1) * 100 * weight('money') +
      role * weight('role') + security * weight('security') + clamp(fame * .3, -8, 6) * weight('ambition') +
      g.buildingLevel('dorm') + team);
    const pressure = Signing.competition(s,p).points;
    const suggested = Math.max(demand, Math.ceil(demand + (106.5 + pressure - score(demand)) * (demand / (100 * weight('money')))));
    const salary = terms.salary === undefined ? suggested : terms.salary;
    if (!Number.isInteger(salary) || salary < 0 || salary > 9999)
      throw Error('年薪须为 0–9999 万的整数。');
    const line = 96 + Contracts.random(CareerSetup.gameHash(s.seed, 'line', id, s.week))() * 10 + pressure;
    const signing = Math.round(salary * (bet ? .05 : .1)), fee = info.fee, extra = info.extraImportFee;
    return {salary, years, promise, bet, suggested, demand, signing, fee, extra,
      total: signing + fee + extra, score:score(salary), line};
  }

  function offer(g, id, opening = false, info, terms = {}) {
    const s = g.state, p = s.players[id];
    if (!p || p.teamId === g.teamId) return {reason:'选手不存在或已在本队。'};
    info ??= Season.market(g,p);
    const reason = blocked(g,p,opening,info);
    if (reason) return {reason};
    if (opening) {
      const attributes = Object.fromEntries(EditorModel.attrs.map(([k]) => [k,Number(g.number(pp(id,'attributes',k)))]));
      const salary = CareerSetup.openingSalary({...p, age:info.age, attributes},g.team.region,s.seed,s.run?.perks);
      return {opening, salary:clamp(salary,0,9999), until:s.season+1, promise:null, total:0};
    }
    const q = directOffer(g,p,info,terms);
    const next = s.phase === 'offseason' && Number(s.date.slice(0,4)) === s.season;
    const until = s.season + q.years - (next ? 0 : 1);
    const cash = Number(g.number(cp('cash')));
    if (!Number.isFinite(q.score) || !Number.isFinite(q.line) || !Number.isFinite(q.total) ||
        (p.teamId && !q.fee) || !s.counters || !s.negotiations || until > 9999)
      return {reason:'当前合同或交易数据异常，无法直接签约。'};
    return {...q, opening, cash, until, age:info.age,
      reason: cash < q.total ? '当日需支付 ' + q.total + ' 万，当前资金不足。' : ''};
  }

  function prepend(g, key, additions) {
    const raw = g.doc.raw(['state',key]) || '[]';
    const rows = ArchiveCodec.arrayTokens(raw);
    return '[' + [...additions.map(v => JSON.stringify(v)), ...rows].join(',') + ']';
  }

  function transaction(g, p, q, write, raw) {
    const s = g.state, id = p.id, from = s.teams[p.teamId], name = PLAYER_HANDLES[id] || Season.name(s,id);
    const inbox = JSON.parse(g.doc.raw(['state','inbox']) || '[]');
    const ids = new Set(inbox.map(m => m.id)), mail = [];
    function send(kind, title, body, reward) {
      let i = inbox.length + mail.length + 1;
      while (ids.has('m' + i + '-' + s.week)) i++;
      const id = 'm' + i + '-' + s.week;
      ids.add(id);
      mail.unshift({id,date:s.date,kind,title,body,read:false,...(reward ? {reward,claimed:false} : {})});
    }
    const cash = q.cash - q.fee - (q.signing + q.extra);
    write(cp('cash'), cash);
    const current = s.goals?.current;
    if (from) {
      if (current?.season === s.season && current.clause === 'nobuy' && !current.broken)
        write(['state','goals'], {...s.goals,current:{...current,broken:true}});
      send('news',from.name + ' 同意转会', name + ' 以 ' + q.fee + ' 万转会费离开 ' + from.name + '。');
    }
    const morale = +g.number(pp(id,'morale'));
    // An editor override below the acceptance line gives no surplus bonus.
    write(pp(id,'morale'), clamp(morale + (6 + clamp((q.score - q.line)/2,0,6)) * clamp((100-morale)/35,0,1),0,100));
    if (g.roster.length >= 5) {
      const path = ['state','teams',g.teamId,'cohesion'];
      write(path,Math.max(15,Number(g.number(path))-6));
    }
    const talk = ['state','negotiations',id], last = Season.read(g, talk);
    const open = last?.status === 'open';
    const log = open && (!last.kind || last.kind === 'sign') ? last.log || [] : [];
    write(talk, {playerId:id,round:(open ? last.round : 0)+1,demand:q.demand,status:'signed',note:name + ' 已签约',
      log:[...log,{salary:q.salary,years:q.years,promise:q.promise,bonus:0,...(q.bet ? {bet:true} : {}),
        score:Math.round(q.score),result:'signed'}]});
    const role = q.promise === 'starter' ? '，承诺首发' : q.promise === 'rotation' ? '，承诺轮换' : '';
    send('signing',name + ' 加盟','合同：' + q.salary + ' 万/年，至 ' + q.until + ' 赛季结束' + role +
      (q.bet ? '，对赌合同' : '') + '。签约费 ' +
      q.signing + ' 万' + (q.extra ? '、超额外援费 ' + q.extra + ' 万' : '') + '已支付。');
    raw(['state','history'],prepend(g,'history',[{date:s.date,text:'签下 ' + name}]));

    // Weekly signing missions read the counter relative to their saved base.
    // Claiming them, including any full-week reward, stays in the game.
    const counts = {...s.counters};
    for (const k of ['signings', ...(q.age <= 20 ? ['youngSignings'] : []), ...(q.age >= 30 ? ['veteranSignings'] : [])]) {
      counts[k] = (counts[k] || 0) + 1;
      write(['state','counters',k], counts[k]);
    }
    const roster = [...g.roster.map(x=>x.id), id], countries = CareerSetup.info().countries;
    const flags = new Set(s.flags || []);
    if (new Set(roster.map(x=>countries[x]).filter(Boolean)).size >= 3 && !flags.has('three-countries')) {
      flags.add('three-countries');
      write(['state','flags'],[...flags]);
    }
    // Resolve signing-related unlocks in game order. Rewards stay in unread
    // mail, so neither cash nor consumables are credited a second time.
    let xp = +g.number(cp('xp')), level = g.clubLevel();
    function unlock(key, earned, title, detail, bonus = 0, road = false) {
      if (!earned || s.achievements?.[key]) return;
      write(['state','achievements',key],s.date);
      xp += road ? 20 : 10;
      write(cp('xp'),xp);
      const next = EditorModel.thresholds.filter(v => xp >= v).length;
      if (next > level) {
        const reward = {cash:0,tp:0,items:{}};
        while (level < next) {
          const item = EditorModel.items[++level % EditorModel.items.length][0];
          reward.items[item] = (reward.items[item] || 0) + 1;
          reward.tp += 10;
        }
        send('board','俱乐部升至 ' + level + ' 级','比赛、赛事名次、成就与任务全清可累积俱乐部经验。俱乐部等级决定可建设的建筑与等级上限。升级礼包见附件。',reward);
      }
      send('board',(road ? '王朝之路' : '成就') + '解锁：' + title,detail,{cash:bonus,tp:road?10:5,items:road?{camp:1}:{}});
    }
    unlock('roster',CareerSetup.starters(s.players,roster).length,'五人成队','组齐 1 重装 + 2 输出 + 2 支援',20,true);
    unlock('scout',counts.youngSignings >= 3,'慧眼识珠','签约 3 名 20 岁及以下选手',20);
    unlock('veteran',counts.veteranSignings >= 1,'老将不死','签约一名 30 岁及以上选手');
    unlock('global',flags.has('three-countries'),'联合国战队','队内选手来自 3 个及以上国家或地区');
    unlock('rich',cash >= 2000,'富可敌国','俱乐部资金达到 2000 万');
    unlock('collector',counts.signings >= 15,'图鉴收藏家','生涯累计完成 15 次签约',30);
    raw(['state','inbox'],prepend(g,'inbox',mail));
  }

  function sign(g, id, opening = false, expected) {
    const s = g.state, p = s.players[id], q = offer(g,id,opening,undefined,expected);
    if (q.reason) throw Error(q.reason);
    if (expected && JSON.stringify(expected) !== JSON.stringify(q)) throw Error('交易条件已变化，请重新确认。');
    const edits = [], raw = (path, token) => edits.push([path, token]);
    const write = (path, value) => raw(path,JSON.stringify(value));
    if (opening) {
      const current = s.club.lineup || [];
      if (current.length < 5) {
        const lineup = CareerSetup.starters(s.players,[...current, ...g.roster.map(x=>x.id),id]);
        if (lineup.length) write(cp('lineup'),lineup);
      }
    } else transaction(g,p,q,write,raw);
    write(pp(id,'teamId'),g.teamId);
    write(pp(id,'tenure'),0);
    write(pp(id,'starts'),0);
    write(pp(id,'noTalk'),undefined);
    const contract = {salary:q.salary,until:q.until,promise:q.promise};
    if (q.bet) contract.bet = ModeRules.betTerms(s.date);
    const old = JSON.parse(g.doc.original(pp(id,'contract')) || 'null');
    for (const key of new Set([...Object.keys(old || {}), ...Object.keys(p.contract || {}), ...Object.keys(contract)]))
      write(pp(id,'contract',key),Object.hasOwn(contract,key) ? contract[key] : undefined);
    // A prior return to free agency may have staged a null parent contract.
    // Keep the new terms as leaves so subsequent edits remain effective.
    g.doc.reset(pp(id,'contract'));
    for (const [path,token] of edits) g.doc.put(path,token);
    ModeRules.refresh(g);
    Season.restore(g,edits.map(([path,raw]) => ({path,raw})));
    return q;
  }
  return {openingReason, offer, sign};
})();
