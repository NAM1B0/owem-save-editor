/* Shared season calculations. Read pending numeric edits, never serialize a
   reconstructed world. Contract/lineup leaves are mirrored for existing controls. */
const Season = (() => {
  'use strict';
  const { playerPath: pp, clubPath: cp } = EditorModel;
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  const read = (g, path, fallback = null) => JSON.parse(g.doc.raw(path) ?? 'null') ?? fallback;
  function put(g, path, value) {
    g.doc.put(path, JSON.stringify(value));
    mirror(g, path, value);
  }
  function mirror(g, path, v) {
    const [, group, id, k] = path;
    if (path[0] !== 'state') return;
    let parent, key;
    if (group === 'players' && (['callUp', 'served', 'out', 'edge', 'retired', 'comeback'].includes(k) ||
        (path.length === 4 && (k === 'contract' || k === 'teamId') && v === null))) {
      parent = g.state.players[id];
      key = k;
    } else if (group === 'players' && ['starts', 'morale'].includes(k)) {
      parent = g.state.players[id];
      key = k;
    } else if (['negotiations', 'counters', 'achievements'].includes(group) && path.length === 3) {
      parent = g.state[group] ??= {};
      key = id;
    } else if (['history', 'flags', 'inbox'].includes(group) && path.length === 2) {
      parent = g.state;
      key = group;
    } else if (group === 'club' && ['lineup', 'slots', 'cash', 'xp'].includes(id)) {
      parent = g.state.club;
      key = id;
    } else if (
      group === 'teams' &&
      id === g.teamId &&
      ['tactic', 'short', 'name', 'emblem', 'crestShape', 'color', 'cohesion'].includes(k)
    ) {
      parent = g.team;
      key = k;
      if (k === 'name') g.clubName = v;
    }
    if (parent) {
      if (v === undefined) delete parent[key];
      else parent[key] = v;
    }
  }
  function restore(g, edits = g.doc.edits.values()) {
    for (const { path, raw, order } of edits)
      if (!order) mirror(g, path, raw === undefined ? undefined : JSON.parse(raw));
  }
  const occupied = (g) => g.roster.filter((p) => !g.state.players[p.id].contract?.temp).length;
  const capacity = (g) => clamp(8 + (g.state.club.slots || 0), 8, 12);
  const name = (s, id) =>
    s.players[id] ? CareerSetup.info().owl[id] || EditorModel.displayName(s, id, s.players[id]) : String(id);
  function setCapacity(g, n) {
    if (!Number.isInteger(n) || n < 8 || n > 12 || n < occupied(g))
      throw Error('容量不能低于当前正式选手人数，范围 8–12。');
    put(g, cp('slots'), n === 8 && g.doc.original(cp('slots')) === undefined ? undefined : n - 8);
  }
  function setLineup(g, ids, tactic) {
    const team = g.roster,
      players = ids.map((id) => team.find((p) => p.id === id));
    if (new Set(ids).size !== 5 || players.length !== 5 || players.some((p) => !p))
      throw Error('请选五名不同的在队选手。');
    for (const [role, count] of Object.entries({ tank: 1, dps: 2, support: 2 }))
      if (players.filter((p) => p.role === role).length !== count) throw Error('首发需要 1 重装、2 输出、2 支援。');
    const absent = (id) => g.state.players[id]?.out;
    for (const p of players)
      if (absent(p.id) && team.some((q) => q.role === p.role && !absent(q.id) && !ids.includes(q.id)))
        throw Error(name(g.state, p.id) + ' 缺阵，请换上可用替补。');
    const owl = (a) => a.filter((id) => id.startsWith('owl-')).length;
    if (owl(ids) > Math.max(2, owl(g.state.club.lineup || []))) throw Error('首发中请神选手超过上限。');
    if (!['dive', 'brawl', 'poke'].includes(tactic)) throw Error('请选择默认打法。');
    put(g, cp('lineup'), ids);
    put(g, ['state', 'teams', g.teamId, 'tactic'], tactic);
  }
  function identity(g, t) {
    if (
      !t.name ||
      !t.short ||
      t.name.length > 16 ||
      t.short.length > 6 ||
      !/^#[0-9a-f]{6}$/i.test(t.color) ||
      !Object.hasOwn(CareerSetup.shapes, t.shape) ||
      !Object.hasOwn(CareerSetup.emblems, t.emblem)
    )
      throw Error('请核对战队名称、简称、队徽和配色。');
    for (const [key, summary, team] of [
      ['name', 'clubName', 'name'],
      ['short', 'clubShort', 'short'],
      ['color', 'color', 'color'],
      ['shape', 'shape', 'crestShape'],
      ['emblem', 'emblem', 'emblem']
    ]) {
      put(g, ['summary', summary], t[key]);
      put(g, ['state', 'teams', g.teamId, team], t[key]);
    }
  }
  function mail(g) {
    const cap = 9 + 3 * clamp(+g.number(cp('storeLevel')), 0, 3),
      items = {};
    let count = 0,
      cash = 0,
      tp = 0,
      over = 0;
    const pending = (g.state.inbox || []).filter((m) => !m.claimed && m.reward);
    for (const { reward: r } of pending) {
      if (![r.cash, r.tp, r.tickets, ...EditorModel.items.map(([k]) => r.items?.[k])].some((x) => x > 0)) continue;
      count++;
      cash += r.cash || 0;
      tp += r.tp || 0;
    }
    for (const [id] of EditorModel.items) {
      const n = pending.reduce((sum, m) => sum + (m.reward.items?.[id] || 0), 0);
      const fit = clamp(cap - Number(g.number(cp('items', id))), 0, n);
      items[id] = { fit, lost: n - fit };
      over += n - fit;
    }
    return { count, cash, tp, over, items };
  }
  const attr = (g, id, k) => +g.number(pp(id, k));
  function stats(g, p) {
    const id = p.id;
    const raw = EditorModel.attrs.reduce(
      (a, [k], j) => a + Number(g.number(pp(id, 'attributes', k))) * (EditorModel.weights[p.role][j] / 100),
      0
    );
    const rating = Math.round(raw),
      age = attr(g, id, 'age'),
      potential = attr(g, id, 'potential');
    const stamina = clamp(100 - 5 * Math.max(0, age - 25), 65, 100);
    return { raw, rating, age, potential, stamina, health: clamp(100 - attr(g, id, 'fatigue'), 0, stamina) };
  }
  function mastery(g, p, h) {
    const v = Number(HeroRules.raw(g, p, h)),
      pl = g.state.players[p.id],
      base = stats(g, p).raw;
    const region = g.team.region === 'kr' ? 2 : 0,
      edge = (pl.edge?.value || 0) - (pl.out ? 8 : 0);
    return {
      v,
      train: base + 8,
      story: Math.max(99, base + 8, v),
      region,
      edge,
      match: edge + region ? Math.max(1, v + edge + region) : v,
      top: HeroRules.ranked(g, p).slice(0, 4).includes(h)
    };
  }
  const rep = (g) => +g.number(['state', 'teams', g.teamId, 'reputation']);
  const salary = (r) => Math.max(3, Math.round(8 * 1.13 ** (r - 60)));
  const normal = (r, fame) => Math.round(salary(r) * (1 + clamp(r - 55 - fame, 0, 40) / 30));
  function risks(g) {
    const s = g.state,
      bets = g.roster.map((x) => s.players[x.id]).filter((x) => x.contract?.bet);
    const share = Math.min(
      1,
      bets.reduce((sum, p) => sum + p.contract.bet.share, 0)
    );
    const stages = [];
    for (const stage of [1, 2, 3]) {
      if ((s.betSettled || 0) >= s.season * 10 + stage) continue;
      const all = Object.values(s.events).filter((e) => e.season === s.season && e.stage === stage);
      if (!all.length) continue;
      const games = all
        .flatMap((e) => e.series || [])
        .map((id) => s.series?.[id])
        .filter(Boolean);
      const dates = games
          .map((x) => x.date)
          .filter(Boolean)
          .sort(),
        first = dates[0],
        last = dates.at(-1);
      const prize = all.reduce((sum, e) => {
        const index = e.placements?.indexOf('club');
        return sum + (e.status === 'done' ? e.prize?.[['win', 'second', 'third', 'fourth'][index]] || 0 : 0);
      }, 0);
      const club = Math.round((prize - Math.round(prize * share * 10) / 10) * 10) / 10;
      const risk =
        all.some((e) => e.teams?.includes('club')) && !prize
          ? bets.filter((p) => !first || p.contract.bet.since < first)
          : [];
      const week = last
        ? s.week + Math.max(1, Math.ceil((Date.parse(last) - Date.parse(s.date)) / 604800000))
        : null;
      stages.push({ stage, first, prize, club, risk, week });
    }
    return { bets, share, stages };
  }
  function market(g, p) {
    const s = g.state,
      team = s.teams[p.teamId],
      { rating, age, potential } = stats(g, p),
      region = g.team.region;
    const requirements = [],
      imported = (id) => region === 'cn' && !CareerSetup.isDomestic(id);
    const roster = g.roster.filter((x) => !s.players[x.id].contract?.temp);
    const imports = roster.filter((x) => !x.id.startsWith('owl-') && imported(x.id)).length;
    const foreign = imported(p.id);
    const person = (id) => CareerSetup.relations().person[id] || id,
      who = person(p.id);
    const need = p.role === 'tank' ? 1 : 2,
      comeback = p.comeback !== undefined && !p.teamId && g.roster.filter((q) => q.role === p.role).length < need;
    const threshold =
      comeback || CareerSetup.info().open.includes(p.id) ? 0 : Math.max(0, Math.round((rating - 70) * 3) - 10);
    if (CareerSetup.lastDeal(p)) requirements.push('暂停参赛或合同到期离队');
    if (p.service) requirements.push('服役至 ' + p.service.until);
    else if (p.retired) requirements.push('已退役');
    if (p.id.startsWith('owl-')) requirements.push('只可通过请神池获取');
    if (
      team &&
      p.contract &&
      !p.contract.temp &&
      p.contract.until <= s.season &&
      s.date >= s.season + '-09-01' &&
      !(s.phase === 'offseason' && +s.date.slice(0, 4) === s.season && s.market?.opened === s.season)
    )
      requirements.push('合同到期，等待年末转会期');
    const duplicate = Object.values(s.players).some(
      v => v.id !== p.id && (v.teamId === g.teamId || v.service?.club === g.teamId) && person(v.id) === who
    ) || s.staff?.[who]?.teamId === g.teamId;
    if (duplicate) requirements.push('本人已在队中或教练组');
    if (p.noTalk > s.week) requirements.push('对赌禁谈至第 ' + p.noTalk + ' 周');
    if (p.debut > s.season) requirements.push('新秀，' + p.debut + ' 赛季开放');
    if (rep(g) < threshold) requirements.push('需要声望 ' + threshold);
    if (roster.length >= capacity(g)) requirements.push('名单已满');
    if (foreign && s.run?.challenges?.includes('local')) requirements.push('本土班底限制外援');
    if (foreign && imports >= 5) requirements.push('外援已满（含超额 5 人）');
    const talk = read(g, ['state','negotiations',p.id]);
    if (talk?.status === 'refused' && !talk.kind) requirements.push('本周引援谈判已拒绝');
    const mult = CareerSetup.overseasMultiplier(p, rating, region, s.seed);
    const domestic = normal(rating, comeback ? 100 : rep(g)) * (1 - (s.run?.perks?.scout || 0) * 0.05);
    const slim =
      team &&
      Object.values(s.players).filter((t) => t.teamId === p.teamId && t.role === p.role && t.id !== p.id).length <
        need;
    const ageFactor = age <= 21 ? 1 + (potential - rating) / 40 : age >= 27 ? 0.75 : 1;
    const basis = Math.round(salary(rating) * 2.2 * ageFactor * mult);
    const fee = team
      ? Math.round(
          basis *
            (1 + Math.max(0, (p.contract?.until ?? s.season) - s.season) * 0.25) *
            (team.tier === 'owcs' ? 1.25 : 1) *
            (s.phase === 'event' ? 1.3 : 1) *
            (slim ? 1.6 : 1) *
            (1 + 0.25 * (s.goals?.difficulty || 0))
        )
      : 0;
    // v0.14.72 charges each extra import at its rank times the rounded
    // domestic ask, before any overseas price multiplier.
    const extraRank = imports + 1 - 2;
    const extraImportFee = foreign && extraRank > 0 ? Math.max(1, Math.round(domestic) * extraRank) : 0;
    return {
      requirements,
      duplicate,
      age,
      extraImportFee,
      comeback,
      fee,
      imports,
      foreign,
      threshold,
      rating,
      demand: Math.round(domestic * mult),
      history: talk?.status === 'signed'
    };
  }
  return {
    read,
    put,
    restore,
    occupied,
    capacity,
    name,
    setCapacity,
    setLineup,
    identity,
    mail,
    stats,
    mastery,
    risks,
    market
  };
})();
