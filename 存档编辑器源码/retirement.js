/* v0.14.72. The season-only choice lives in the editor, never in the save.
   The end-of-season draw uses the game's exemption list, which is different
   from both the import quota and the overseas pricing list. */
const Retirement = (() => {
  'use strict';
  const shield = 99999;
  const off = new Set(RETIREMENT_DATA.off);
  const exempt = new Set(RETIREMENT_DATA.exempt);
  const slots = { tank: 1, dps: 2, support: 2 };
  const rating = p => Math.round(CareerSetup.ability(p));
  const rng = (s, key) => Contracts.random(CareerSetup.gameHash(s.seed, key, s.season + 1));
  const due = (p, next) => p.callUp !== undefined && p.callUp <= next;
  const leaving = p => p.lastDeal || off.has(p.id);
  const owl = id => id.startsWith('owl-');
  const isExempt = p => !!p && (owl(p.id) || exempt.has(p.id));
  const exemptMessage = '该选手本身就不会自然退役。';
  const known = id => Object.hasOwn(CareerSetup.info().regions, id) && !owl(id);
  const discount = '选手有队伍时不享受复出签约优惠。成为自由选手后，只要保留复出记录，且本队该位置人数不足首发要求（1 重装、2 输出、2 支援），就可享受优惠，跨赛季也可能生效。';

  function revivalReason(s, p) {
    if (!p?.retired || s.players[p.id] !== p) return '仅已退役选手可复出。';
    if (p.service) return '服役中的选手需等待退伍。';
    if (owl(p.id)) return '请神池选手不能在转会市场复出。';
    if (!known(p.id) || !Object.hasOwn(slots, p.role)) return '当前版本无法确认该选手的参赛资格。';
    if (p.delisted || leaving(p) || p.suspended || p.banned) return '停赛或下架选手不能复出。';
    if (p.debut > s.season) return '尚未到该选手的出道赛季。';
    if (p.teamId || p.contract?.temp) return '仍有队伍或临时合同，无法直接复出。';
    if (!Number.isInteger(s.season)) return '无法识别当前赛季。';
    return '';
  }
  function revive(g, id, benefit, protect) {
    const p = g.state.players[id], reason = revivalReason(g.state, p);
    if (reason) throw Error(reason);
    const write = (field, value) => Season.put(g, EditorModel.playerPath(id, field), value);
    write('retired', false);
    write('comeback', protect ? shield : benefit ? g.state.season : undefined);
    if (p.teamId !== null) write('teamId', null);
    if (p.contract !== null) write('contract', null);
  }
  function permanentReason(p) {
    if (!p) return '导入存档并选择本队选手后可设置。';
    if (isExempt(p)) return exemptMessage;
    if (p.teamId !== 'club' || p.retired || p.service || p.contract?.temp) return '仅限本队在役正式选手。';
    if (p.delisted || leaving(p)) return '该选手暂停参赛或合同到期后将离队。';
    return '';
  }
  function setPermanent(g, id, on) {
    const p = g.state.players[id], path = EditorModel.playerPath(id, 'comeback');
    if (!p || p.teamId !== 'club') throw Error('请选择本队选手。');
    if (isExempt(p)) throw Error(exemptMessage);
    if ((p.comeback === shield) === on) return;
    const before = (g.beforeProtect ??= new Map());
    if (on) {
      const reason = permanentReason(p);
      if (reason) throw Error(reason);
      before.set(id, g.doc.raw(path) ?? null);
      if (g.seasonProtection?.delete(id)) (g.pausedProtection ??= new Set()).add(id);
      Season.put(g, path, shield);
    } else {
      // A raw "0" or "null" is a real field. Only a missing raw token means deletion.
      if (!before.has(id) && !Number.isInteger(g.state.season)) throw Error('无法识别当前赛季。');
      const raw = before.has(id) ? before.get(id) : JSON.stringify(g.state.season - 1);
      Season.put(g, path, raw == null ? undefined : JSON.parse(raw));
      if (raw != null) g.doc.put(path, raw);
      before.delete(id);
      if (g.pausedProtection?.delete(id) && !onceReason(g.state, p, Season.stats(g, p))) setOnce(g, id, true);
    }
  }
  function windowReason(s) {
    if (!s) return '请先导入赛季结束后的存档。';
    const year = s.season;
    if (s.run?.over) return '本任经理任期已结束。';
    if (!Number.isInteger(year) || !s.date || Number(s.date.slice(0, 4)) !== year)
      return '尚未进入当前赛季的年末休赛期，开档休赛期不可用。';
    const mail = s.inbox || [];
    if (s.market?.opened === year || s.rivals?.heat?.season === year + 1 ||
        mail.some(m => m.title === '转会期开启' && Number(m.date?.slice(0, 4)) === year))
      return '本赛季转会期已开启，无法重复结算。';
    const final = s.events?.['s' + year + '-wf'];
    if (s.phase !== 'offseason' || s.pendingSeries || final?.season !== year || final.status !== 'done')
      return '世界总决赛尚未结束，或尚未进入当季休赛期。';
    if (!mail.some(m => m.kind === 'board' && m.title === year + ' 赛季结束'))
      return '未找到本赛季结束邮件，无法确认结算时机。';
    const inClub = id => s.players[id]?.teamId === 'club' || s.staff?.[id]?.teamId === 'club';
    if (s.decisions?.some(d => d.returning || (d.people ?? (d.playerId ? [d.playerId] : [])).every(inClub)))
      return '请先在游戏中处理待办事件，再导入存档。';
    return '';
  }
  function probability(age, score) {
    const next = age + 1;
    if (next >= 33) return 0.55;
    if (next >= 30 && score < 72) return 0.35;
    return next >= 28 && score < 64 ? 0.25 : 0;
  }
  const currentReturn = (s, p) => Number.isInteger(s?.season) && p?.comeback === s.season && p.comeback !== shield;
  function onceReason(s, p, stats) {
    if (isExempt(p)) return exemptMessage;
    if (p?.comeback === shield) return '已开启免自然退役';
    if (currentReturn(s, p)) return '该选手本赛季已享受复出保护，赛季末不会自然退役。';
    const reason = windowReason(s) || permanentReason(p);
    if (reason) return reason;
    if (due(p, s.season + 1)) return '该选手即将入伍，免自然退役不能阻止服役。';
    if (p.comeback >= s.season) return '复出记录已保护该选手度过本赛季末。';
    if (!probability(stats?.age ?? p.age, stats?.rating ?? rating(p))) return '按当前年龄和能力，本次没有自然退役风险。';
    return '';
  }
  function onceStatus(g, p) {
    // Only a manual selection queues a window. Existing coverage takes precedence over the clock.
    const automatic = isExempt(p) || p?.comeback === shield || currentReturn(g?.state, p);
    const pending = !automatic && !!p && !!g.seasonProtection?.has(p.id);
    const reason = onceReason(g?.state, p, p && Season.stats(g, p));
    return {
      checked: automatic || pending,
      disabled: automatic || (!pending && !!reason),
      warning: pending && !!reason,
      message: pending && reason ? '请取消勾选或调整设置。' + reason
        : reason || (pending ? '已选择，仅保护这一次赛季末。' : '当前处于可操作时段。')
    };
  }
  function setOnce(g, id, on) {
    if (!on) return g.seasonProtection?.delete(id);
    const p = g.state.players[id];
    const reason = onceReason(g.state, p, p && Season.stats(g, p));
    if (reason) throw Error(reason);
    (g.seasonProtection ??= new Set()).add(id);
  }
  // Finish all draws and apply the positional player floors before protecting
  // anyone. A saved player still occupies their original place in this draw.
  function draw(s) {
    const roll = rng(s, 'retire'), next = s.season + 1;
    const teams = Object.keys(s.teams).length, pool = [], room = {};
    for (const role of Object.keys(slots)) room[role] = -Math.ceil(teams * slots[role] * 1.25);
    const available = p => !off.has(p.id) && !(p.debut > next);
    for (const p of Object.values(s.players)) {
      if (p.retired) continue;
      if (!p.delisted && available(p)) room[p.role]++;
      if (due(p, next)) {
        room[p.role]--;
        continue;
      }
      if (isExempt(p) || p.comeback >= s.season) continue;
      const chance = probability(p.age, rating(p));
      if (chance && roll() < chance) pool.push(p);
    }
    pool.sort((a, b) => b.age - a.age || rating(a) - rating(b) || a.id.localeCompare(b.id));
    const picked = new Set();
    for (const p of pool) {
      if (available(p)) {
        if (room[p.role] <= 0) continue;
        room[p.role]--;
      }
      picked.add(p.id);
    }
    return picked;
  }

  // Rival strength is locked at window opening, before departures. Use the
  // strongest valid lineups and the team's starting preferences at that instant.
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const loss = p => 1 - clamp(100 - 5 * Math.max(0, p.age - 25), 65, 100) / 100;
  function starterScore(p) {
    const fatigue = clamp(Math.max(p.fatigue, 100 * loss(p)), 0, 100);
    const adjusted = fatigue <= 20 ? fatigue : Math.min(100, 20 + (fatigue - 20) * (1 + 4 * loss(p)));
    const form = (1 - Math.max(0, adjusted - 20) / 800) * (0.935 + p.morale / 1000);
    return (rating(p) + (p.edge?.value ?? 0) - (p.out ? 8 : 0)) * (1 + (form - 1) * 0.8);
  }
  function power(s, team, players) {
    const home = team.id === 'club', preferred = p => home && s.club.lineup.includes(p.id);
    const score = p => starterScore(p) + (preferred(p) ? 1000 : 0) - (p.out ? 5000 : 0);
    const sorted = [...players].sort((a, b) => score(b) - score(a));
    const five = Object.keys(slots).flatMap(role => sorted.filter(p => p.role === role).slice(0, slots[role]));
    if (five.length !== 5) return null;
    const stars = five.filter(p => owl(p.id)).sort((a, b) => score(a) - score(b));
    let excess = stars.length - Math.max(2, stars.filter(preferred).length);
    for (const star of stars) {
      if (excess <= 0) break;
      const sub = sorted.find(p => p.role === star.role && !owl(p.id) && !p.out && !five.includes(p));
      if (sub) {
        five[five.indexOf(star)] = sub;
        excess--;
      }
    }
    let synergy = 0;
    for (const [i, a] of five.entries()) for (const b of five.slice(i + 1)) {
      const base = Squad.history(a.id, b.id);
      if (base === null) continue;
      const key = [a.id, b.id].sort().join('|');
      const weeks = Math.max(0, Math.min(a.tenure, b.tenure, s.week - 1));
      const tie = base + Math.min(30, weeks * (home ? 0.6 : 0.75)) + (s.story?.delta?.[key] ?? 0);
      synergy += Squad.tier(tie).synergy;
    }
    synergy = clamp(synergy, -10, 10);
    const analysts = Object.values(s.staff || {}).filter(a => a.teamId === team.id && a.role === 'analyst');
    const best = Math.max(50, ...analysts.map(a => a.rating));
    let cohesion = team.cohesion + clamp((best - 52) / 3, 0, 10);
    if (home) {
      const boosts = s.story?.boosts || [];
      synergy += clamp(boosts.reduce((n, b) => b.kind === 'cohesion' && b.until > s.week ? n + b.value : n, 0), -3, 3);
      const prep = s.club.prep;
      const match = prep && Object.values(s.series).filter(m => !m.winner && m.teams.includes('club'))
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      const level = s.club.base?.levels.analysis ?? s.club.facilities?.analysis ?? 0;
      cohesion += [0, 3, 6, 9, 11, 13][level] + (match?.teams.includes(prep.opponent) ? prep.value : 0);
    }
    return five.reduce((sum, p) => sum + rating(p), 0) / 5 + (Math.min(100, cohesion) + synergy - 70) * 0.25;
  }
  function heat(s) {
    const club = s.teams.club;
    const result = { season: s.season + 1, tier: 0, lead: 0 };
    if (club.tier !== 'owcs') return result;
    const byTeam = new Map();
    for (const p of Object.values(s.players)) if (p.teamId) {
      if (!byTeam.has(p.teamId)) byTeam.set(p.teamId, []);
      byTeam.get(p.teamId).push(p);
    }
    const mine = power(s, club, byTeam.get('club') || []);
    if (mine === null) return result;
    const others = Object.values(s.teams).filter(t => t.id !== 'club' && t.tier === 'owcs').map(t => {
      const all = byTeam.get(t.id) || [];
      const top = all.map(rating).sort((a, b) => b - a).slice(0, 5);
      const rank = Math.round(top.reduce((a, n) => a + n, 0) / (top.length || 1));
      return {id: t.id, region: t.region, rank, strength: power(s, t, all)};
    }).sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id));
    const region = others.filter(t => t.region === club.region);
    const strengths = region.map(t => t.strength).filter(x => x !== null);
    if (!strengths.length) return result;
    const lead = mine - Math.max(...strengths), round = x => Math.round(x * 10) / 10;
    result.lead = round(lead);
    const tier = [4, 7, 11].filter(n => lead >= n).length;
    if (!tier) return result;
    const titles = Object.values(s.events).filter(e => e.season === s.season && e.champion === 'club' &&
      !['opener', 'league', 'challenger', 'promotion'].includes(e.kind));
    result.tier = Math.min(3, tier + Number(titles.length >= 2));
    const ids = region.map(t => t.id);
    const head = s.rivals.head?.season === s.season ? s.rivals.head.team : null;
    const chasers = ids.slice(0, 4);
    if (ids.includes(head) && !chasers.includes(head)) chasers.push(head);
    result.chasers = chasers;
    const abroad = [...new Set(others.map(t => t.region))].filter(r => r !== club.region).sort()
      .flatMap(r => others.filter(t => t.region === r).slice(0, 2));
    result.abroad = abroad.map(t => t.id);
    const order = chasers.includes(head) ? [head, ...chasers.filter(id => id !== head)] : chasers;
    if (result.tier > 1) result.splash = order.slice(0, result.tier - 1);
    const rest = ids.filter(id => !chasers.includes(id));
    if (rest.length) result.horse = rest[Math.floor(rng(s, 'wildcard')() * rest.length)];
    result.mine = round(mine);
    result.gaps = {};
    for (const t of [...region, ...abroad]) if (t.strength !== null) result.gaps[t.id] = round(mine - t.strength);
    return result;
  }

  const salary = p => Math.max(3, Math.round(8 * 1.13 ** (rating(p) - 60)));
  const byRating = (a, b) => rating(b) - rating(a);
  function names(players) {
    const get = p => RETIREMENT_DATA.names[p.id] ?? PLAYER_HANDLES[p.id] ?? CareerSetup.info().owl[p.id] ?? p.id;
    return players.slice(0, 8).map(get).join('、') + (players.length > 8 ? ' 等 ' + players.length + ' 人' : '');
  }
  function news(s, {retired, homeDuty, awayDuty, free, renewed}) {
    const expiring = Object.values(s.players).filter(p => p.teamId === 'club' &&
      p.contract && !p.contract.temp && p.contract.until <= s.season).sort(byRating);
    const talks = expiring.filter(p => !leaving(p)), last = expiring.filter(leaving);
    const lines = ['休赛期，转会期开始，合同到期未续约的选手会进入转会市场。'];
    if (talks.length) lines.push('本队合同到期：' + names(talks) + '。第一周只有本队能谈续约，第二周起未续约的人会被其他战队关注，换年前未续约将离队。');
    if (last.length) lines.push('本队合同到期后离队、不再续约：' + names(last) + '。');
    if (!expiring.length) lines.push('本队没有合同到期的选手。');
    if (free.length) lines.push('本赛区进入转会市场：' + names(free.sort(byRating)) + '。');
    if (renewed) lines.push('本赛区续约：' + renewed + ' 人。');
    if (retired.length) lines.push('本队宣布退役：' + names(retired) + '。');
    if (homeDuty.length) lines.push('本队入伍离队：' + names(homeDuty) + '（' + (s.season + 2) + ' 年 7 月归队）。');
    if (awayDuty.length) lines.push('本赛区入伍选手：' + names(awayDuty) + '。');
    let serial = s.inbox.length + 1;
    while (s.inbox.some(m => m.id === 'm' + serial + '-' + s.week)) serial++;
    return {id: 'm' + serial + '-' + s.week, date: s.date, kind: 'news', title: '转会期开启',
      body: lines.join('\n'), read: false};
  }

  // Work on a parsed copy of the pending export. Only rewrite the fields touched
  // by the opening; untouched numeric tokens and the rest of the inbox stay raw.
  function exportJSON(g) {
    const text = g.doc.serialize(), selected = g.seasonProtection;
    if (!selected?.size) return text;
    const doc = new ArchiveCodec.SourceJSON(text), s = doc.data.state;
    for (const id of selected) {
      const reason = onceReason(s, s.players[id]);
      if (reason) throw Error(Season.name(s, id) + ' 的本赛季末保护不可用。' + reason + '请在进阶修改中取消勾选或调整设置。');
    }
    const write = (path, value) => doc.put(['state', ...path], JSON.stringify(value));
    const next = s.season + 1, retirements = draw(s), roll = rng(s, 'window');
    const log = {retired: [], homeDuty: [], awayDuty: [], free: [], renewed: 0};
    write(['market'], {opened: s.season, on: s.date});
    if (s.rivals) write(['rivals', 'heat'], heat(s));
    if (s.decisions?.length) write(['decisions'], []); // Only stale decisions passed the gate.
    for (const p of Object.values(s.players)) {
      if (p.retired || p.service) continue;
      const home = p.teamId === 'club', local = s.teams[p.teamId]?.region === s.teams.club.region;
      const update = fields => {
        for (const [key, value] of Object.entries(fields)) {
          write(['players', p.id, key], value);
          if (value === undefined) delete p[key];
          else p[key] = value;
        }
      };
      if (due(p, next)) {
        const service = {club: p.teamId, salary: p.contract?.salary ?? salary(p), until: (next + 1) + '-07-05'};
        if (p.contract?.bet) service.bet = p.contract.bet.share;
        update({service, teamId: null, contract: null, retired: true, served: true, form: 0,
          callUp: undefined, out: undefined});
        if (s.negotiations?.[p.id] !== undefined) write(['negotiations', p.id], undefined);
        if (home) log.homeDuty.push(p);
        else if (local) log.awayDuty.push(p);
      } else if (retirements.has(p.id) && !selected.has(p.id)) {
        if (home) log.retired.push(p);
        update({age: p.age + 1, retired: true, teamId: null, contract: null});
      } else if (!home && p.teamId && p.contract && p.contract.until < next) {
        if (leaving(p)) {
          update({teamId: null, contract: null, delisted: true, retired: true, lastDeal: undefined});
          continue;
        }
        const score = rating(p);
        const chance = (score >= 80 ? 0.85 : score >= 70 ? 0.65 : 0.4) * (loss(p) >= 0.25 ? 0.7 : 1);
        if (roll() < chance) {
          update({contract: {salary: salary(p), until: next + Math.floor(roll() * 2), promise: null}});
          if (local) log.renewed++;
        } else {
          if (local) log.free.push(p);
          update({teamId: null, contract: null});
        }
      }
    }
    const lineup = s.club.lineup.filter(id => s.players[id]?.teamId === 'club');
    if (lineup.length !== s.club.lineup.length) write(['club', 'lineup'], lineup);
    const mail = ['state', 'inbox'];
    doc.put(mail, '[' + JSON.stringify(news(s, log)) + ',' + doc.original(mail).slice(1));
    return doc.serialize();
  }
  return {shield, discount, revivalReason, revive, isExempt, permanentReason, setPermanent,
    windowReason, currentReturn, onceReason, onceStatus, setOnce, exportJSON};
})();
