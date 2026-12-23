/* Read-only transfer reminders for game v0.14.73. These describe consequences
   of a successful signing, not eligibility checks or quotes for a new deal. */
const Signing = (() => {
  'use strict';
  const slots = {tank: 1, dps: 2, support: 2};
  const num = n => Number(n.toFixed(3)).toLocaleString('zh-CN');
  const money = n => num(n) + ' 万';

  function clause(g, p, info, add) {
    const s = g.state, c = s.goals?.current;
    if (!c || c.season !== s.season || c.broken) return;
    switch (c.clause) {
      case 'nobuy':
        if (p.teamId && s.teams[p.teamId])
          add('买断将使「不事买断」失效',
            '成功买断该选手并支付转会费，会使本赛季的「不事买断」失效。只报价、谈判未成功或签自由选手都不影响这项条款。', true);
        break;
      case 'local':
        if (info.foreign)
          add('外援上场影响「本土阵容」',
            '签约本身不影响条款。该选手作为外援上场后，游戏在每周和赛季末复查本季已结束系列赛时会判定条款失效。', true);
        break;
      case 'payroll': {
        if (!Number.isFinite(c.cap)) break;
        const total = ModeRules.payroll(g), room = c.cap - total;
        const label = room < 0 ? '已超「薪资红线」' + money(-room) : '年薪额度剩 ' + money(room);
        add(label, '「薪资红线」上限 ' + money(c.cap) + '，本队现有年薪合计 ' + money(total) +
          '。以实际签约年薪为准，游戏在每周和赛季末检查时若仍超限，条款会失效。', room < info.demand);
        break;
      }
      case 'bet':
        add('「对赌阵容」需留意合同类型',
          '签约本身不影响条款。若让该选手以非对赌合同出场，哪怕只打一小局，「对赌阵容」也会失效。', true);
        break;
      case 'rotate': {
        const returning = c.five?.includes(p.id);
        if (returning || c.five?.some(id => s.players[id]?.role === p.role))
          add('「阵容换血」看实际出场',
            (returning ? '该选手是原五人之一，回队后的出场仍会计入。' : '签下同位置选手不会自动算作换血。') +
            '赛季末，原五人中至少两人的本赛季小局出场率须低于 50%。');
        break;
      }
    }
  }

  function competition(s, p) {
    if (s.phase !== 'offseason' || Number(s.date.slice(0,4)) !== s.season || s.market?.opened !== s.season)
      return {points: 0};
    const offers = (s.market.plan || []).filter(o => o.player === p.id && (o.from ?? null) === (p.teamId ?? null));
    if (!offers.length) return {points: 0};
    const rivals = offers.map(o => s.teams[o.team]);
    const rep = Math.max(...rivals.map(t => t?.reputation ?? 0));
    const points = Math.min(12, Math.round((3 + (offers.length - 1) * 2 + 4 * (rep / 100)) * 10) / 10);
    return {points, offers, rivals};
  }

  function marketCosts(g, p, info, add) {
    const s = g.state;
    const extra = info.extraImportFee;
    if (extra > 0) add('超额外援费 ' + money(extra),
      '本队已有 ' + info.imports + ' 名外援。签下该选手须另外支付 ' + money(extra) + '，不含签约费、签字费和转会费。', true);
    const cash = Number(g.number(EditorModel.clubPath('cash')));
    const fixed = info.fee + extra;
    if (fixed > 0 && cash < fixed)
      add('资金不足', '现有资金 ' + money(cash) + '。仅' +
        [info.fee && '最低转会费', extra && '超额外援费'].filter(Boolean).join('和') +
        '就需要 ' + money(fixed) + '，尚未计入签约费和签字费。', true);
    const {points, offers, rivals} = competition(s, p);
    if (!points) return;
    add('有其他战队竞争', '当前引援计划涉及' +
      rivals.map((t, i) => t?.name || offers[i].team).join('、') + '，谈判底线提高 ' + points +
      ' 点。计划可能随转会期推进而变化。');
  }

  function squad(g, p, add) {
    const s = g.state, roster = g.roster;
    if (p.callUp) add(p.callUp + ' 年初入伍',
      '存档中已排定 ' + p.callUp + ' 年初入伍。签约不会取消入伍安排，服役期间不占名单名额、不支付薪资。', true);
    if (p.out) add('有缺阵记录', '签约不会清除现有的缺阵记录。请在安排首发前查看选手状态。', true);
    if (roster.length >= 5) {
      const before = Number(g.number(['state','teams',g.teamId,'cohesion']));
      const after = Math.max(15, before - 6);
      if (before !== after)
        add('团队默契 ' + num(before) + ' → ' + num(after),
          '本队签约前已有至少 5 名选手。每签入一人，游戏将团队默契减 6 后按最低 15 处理。图池备战默契不受影响。', after < before);
    }
    const count = roster.filter(q => q.role === p.role).length;
    const full = count + 1 === slots[p.role], role = EditorModel.roles[p.role];
    if (full && Object.values(s.players).some(q => q.id !== p.id && !q.teamId && q.role === p.role &&
        q.comeback !== undefined && !q.retired && !q.service && !CareerSetup.lastDeal(q) && !q.id.startsWith('owl-')))
      add('将补齐' + role + '人数', '签约后本队' + role + '人数达到首发要求。其他同位置的复出自由选手将暂时无法享受缺员签约优惠，复出记录仍保留。');
    if (Season.occupied(g) + 1 === Season.capacity(g))
      add('最后一个正式名额', '签约后正式名单将满，再次引援前需要腾出名额或扩容。');
  }

  function milestones(g, p, age, add) {
    const s = g.state, counts = s.counters || {}, done = s.achievements || {};
    const total = counts.signings ?? 0, young = counts.youngSignings ?? 0;
    const mission = s.missions?.week === s.week && s.missions.list?.find(m => m.kind === 'sign' && !m.claimed);
    if (mission && total - mission.base === mission.target - 1)
      add('可完成本周签约任务', '签约后可完成本周「签约一名新选手」任务，奖励请到游戏中领取。');
    const goals = [];
    if (!done.roster && Object.entries(slots).every(([role, need]) => {
      const n = g.roster.filter(q => q.role === role).length;
      return p.role === role ? n + 1 === need : n >= need;
    })) goals.push('五人成队');
    if (!done.collector && total === 14) goals.push('图鉴收藏家');
    if (!done.veteran && age >= 30 && !counts.veteranSignings) goals.push('老将不死');
    if (!done.scout && age <= 20 && young === 2) goals.push('慧眼识珠');
    if (!done.global && !s.flags?.includes('three-countries')) {
      const groups = CareerSetup.info().countries;
      const countries = new Set(g.roster.map(q => groups[q.id]).filter(Boolean));
      if (countries.size === 2 && groups[p.id] && !countries.has(groups[p.id])) goals.push('联合国战队');
    }
    if (goals.length) add('可达成「' + goals[0] + '」',
      '按当前名单和生涯记录，成功签约可满足「' + goals.join('」「') + '」的成就条件。');
    if (!done.scout && age <= 20 && young < 2)
      add('「慧眼识珠」' + (young + 1) + '/3', '签入这名 20 岁及以下的选手，将推进「慧眼识珠」成就。');
  }

  // Show possible story matches, not a prediction of the next random event.
  function stories(g, p, add) {
    const s = g.state, story = s.story;
    const data = CareerSetup.relations();
    const seen = story?.seen || {};
    const available = id => (seen[id] === undefined || s.week - seen[id] >= 6) &&
      !(Math.floor(seen['#' + id] / 100) === s.season && seen['#' + id] % 100 >= 2);
    const former = data.former[p.id];
    if (former?.length && available('sit.trade')) {
      const next = Object.values(s.series || {}).filter(m => !m.winner && m.teams.includes(g.teamId))
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      const opponent = next?.teams.find(t => t !== g.teamId);
      const days = next && (Date.parse(next.date) - Date.parse(s.date)) / 86400000;
      if (former.includes(opponent) && days >= 0 && days <= 14)
        add('可能触发「对上老东家」', '下一场对手' + (s.teams[opponent]?.name || opponent) +
          '是这名选手的老东家。签约后若赛程和事件条件仍满足，可能出现相关剧情。');
    }
    if ((!story && s.week > 1) || story?.known?.includes(p.id) || story?.queue?.length >= 4) return;
    const titles = {duo:'久别重逢', mate:'昔日队友', flag:'国家队往事'};
    const person = id => data.person[id] || id;
    const matches = [];
    for (const q of g.roster) {
      if (s.players[q.id].contract?.temp) continue;
      const pair = [person(p.id),person(q.id)].sort().join('|');
      const types = data.reunions[pair];
      if (!types || data.blocked.includes(pair)) continue;
      const ids = [p.id,q.id].sort().join(',');
      if (story?.queue?.some(item => Object.values(item.slots || {}).sort().join(',') === ids)) continue;
      const type = types.find(k => available('reunion.' + k) && seen['!reunion.' + k + ':' + ids] === undefined);
      if (type) matches.push(q.name + '（' + titles[type] + '）');
    }
    if (matches.length) add('可能触发重逢剧情', matches.join('、') +
      '。按历史同队或国家队记录匹配。推进一周时游戏还会检查名单、事件冷却和队列，剧情不一定触发。');
  }

  function reminders(g, p, info) {
    if (p.teamId === g.teamId || p.retired || p.service || p.id.startsWith('owl-') || CareerSetup.lastDeal(p)) return [];
    const items = [];
    const add = (label, detail, warning = false) => items.push({label, detail, warning});
    clause(g, p, info, add);
    if (!info.requirements.length) {
      marketCosts(g, p, info, add);
      squad(g, p, add);
      milestones(g, p, info.age, add);
      stories(g, p, add);
    }
    return items.sort((a, b) => Number(b.warning) - Number(a.warning));
  }
  return {reminders, competition};
})();
