/* Save-specific rules. All writes go through SourceJSON. */
const ModeRules = (() => {
  'use strict';
  const { playerPath: pp, clubPath: cp } = EditorModel;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function integer(n, lo, hi, label) {
    if (!Number.isInteger(n) || n < lo || n > hi) throw Error(label + '须为 ' + lo + '–' + hi + ' 的整数。');
    return n;
  }
  const promiseChoices = [['starter', '首发'], ['rotation', '轮换'], ['', '不承诺']];
  function checkPromise(value) {
    if (!promiseChoices.some(([key]) => (key || null) === value)) throw Error('角色承诺无效。');
    return value;
  }
  const goals = {
    promote: '取得 OWCS 正赛席位',
    playoffs: '进入赛段季后赛',
    intl: '进入国际赛',
    'stage-title': '赢得一个赛段冠军',
    'two-titles': '赢得两个赛段冠军',
    'intl-title': '赢得一项国际赛冠军',
    world: '赢得世界总决赛',
    defend: '卫冕世界总决赛',
    grand: '包揽三个赛段冠军'
  };
  const clauses = {
    local: '本土阵容',
    payroll: '薪资红线',
    rotate: '阵容换血',
    nobuy: '不事买断',
    bet: '对赌阵容'
  };
  const perks = {
    cash: ['金主人脉', 5, '启动资金', 80, ' 万'],
    rep: ['江湖名声', 5, '初始声望', 6, ''],
    cohesion: ['带队经验', 3, '初始默契', 8, ''],
    training: ['训练心得', 3, '训练成长', 8, '%'],
    scout: ['球探网络', 3, '签约要价', -5, '%'],
    carry: ['老部下', 1, '携带上代选手', 1, ' 人']
  };
  const challenges = { broke: ['紧缩开支', 30], local: ['本土班底', 25], board: ['高压董事会', 40] };
  const levels = ['关闭', '一档', '二档', '三档'];
  const legacyGoals = [
    '进入 OWCS 正赛',
    '进入季后赛',
    '进入国际赛',
    '赢得一座冠军奖杯',
    '赢得一项国际赛冠军',
    '赢得世界总决赛'
  ];
  const title = (stars) =>
    [
      [15, '传奇经理'],
      [10, '王朝掌门'],
      [6, '名帅'],
      [3, '冠军推手'],
      [1, '新锐经理']
    ].find(([n]) => stars >= n)?.[1] || '暂无称号';
  const candidates = (seed, season, region) =>
    Object.keys(clauses)
      .filter((k) => k !== 'local' || region === 'cn')
      .sort((a, b) => CareerSetup.gameHash(seed, season, a) - CareerSetup.gameHash(seed, season, b))
      .slice(0, 3);
  const options = (s) => candidates(s.seed, s.season, s.teams[s.club.teamId].region);
  const target = (r) =>
    legacyGoals[Math.min(r.span ? 5 : 3, r.seasons + Number(!!r.challenges?.includes('board')))];
  const percent = (r) => (r.challenges || []).reduce((a, k) => a + (challenges[k]?.[1] || 0), 0);
  const nameOf = (s, id) => PLAYER_HANDLES[id] || s.players[id]?.handle || s.players[id]?.name || id;
  const payroll = (g) => g.roster.reduce((sum, p) => sum + (g.state.players[p.id].contract?.salary || 0), 0);
  function pendingRaises(g) {
    return g.roster.flatMap(({ id, name }) => {
      const p = g.state.players[id], c = p.contract, ask = c?.raised?.ask;
      if (!ask || CareerSetup.lastDeal(p, id)) return [];
      return [{ id, name, salary: ask.salary, delta: ask.salary - c.salary }];
    });
  }
  const defaultCap = (amount) => Math.max(20, Math.round(amount * 1.1));
  function openingPayroll(signed, getSalary) {
    let total = 0;
    for (const id of signed) {
      const salary = getSalary(id);
      if (!Number.isInteger(salary)) return null;
      total += salary;
    }
    return total;
  }
  const nextContract = (s, p) => {
    const rating = Math.round(CareerSetup.ability(p));
    const factor = CareerSetup.overseasMultiplier(p, rating, s.teams[s.club.teamId].region, s.seed);
    const salary = Math.round(Math.max(3, Math.round(8 * 1.13 ** (rating - 60))) * factor * 0.9);
    return { salary, until: s.season + 1, promise: null };
  };
  const morale = (val) => clamp(val + 15 * clamp((100 - val) / 35, 0, 1), 0, 100);
  const own = (s, id) => Object.hasOwn(s.players, id) && s.players[id];
  const eligible = (p, id = p?.id) => p && !p.retired && !p.service && !p.contract?.temp && !CareerSetup.lastDeal(p, id);
  function writable(g, path, value) {
    g.doc.put(path, JSON.stringify(value));
  }
  // Keep the roster and contract view in step with leaf edits, including a restored iOS draft.
  function refresh(g) {
    const affected = new Set();
    for (const { path } of g.doc.edits.values()) {
      if (path[1] === 'players' && ['teamId', 'tenure', 'noTalk', 'contract'].includes(path[3]))
        affected.add(path[2]);
    }
    for (const id of affected) {
      const p = g.state.players[id];
      if (!p) continue;
      for (const key of ['teamId', 'tenure', 'noTalk']) p[key] = JSON.parse(g.doc.raw(pp(id, key)) ?? 'null');
      const contract = JSON.parse(g.doc.original(pp(id, 'contract')) ?? 'null');
      p.contract = contract;
      const fields = new Set(['salary', 'until', 'promise', 'bet', 'listed', 'raised', ...Object.keys(contract || {})]);
      for (const key of fields) {
        const path = pp(id, 'contract', key);
        if (!g.doc.edits.has(JSON.stringify(path))) continue;
        const raw = g.doc.raw(path);
        if (raw === undefined) {
          if (p.contract) delete p.contract[key];
        } else (p.contract ??= {})[key] = JSON.parse(raw);
      }
    }
    for (const key of ['run', 'goals']) {
      const raw = g.doc.raw(['state', key]);
      if (raw !== undefined) g.state[key] = JSON.parse(raw);
    }
    g.refreshRoster();
  }
  // Only an actual refusal in the imported save can be restored. A bare
  // {season} alone cannot distinguish a cleared penalty from a settled request.
  function canUndoRelief(g, id) {
    const path = pp(id, 'contract', 'raised');
    const r = g.state.players[id]?.contract?.raised;
    if (!r || r.ask || r.refused || !g.doc.edits.has(JSON.stringify(path))) return false;
    const original = JSON.parse(g.doc.original(path) ?? 'null');
    return !!original?.refused && !original.ask;
  }
  function raiseStatus(g, id) {
    const r = g.state.players[id].contract?.raised;
    if (r?.ask) return '待处理';
    if (r?.refused) return '已拒绝';
    if (canUndoRelief(g, id)) return '已解除';
    if (r?.early && r.season === g.state.season) return '提前续约';
    if (!r) return '未申请';
    return '已处理';
  }
  function editRaise(g, id, action, amount) {
    const p = own(g.state, id);
    if (!p?.contract || p.teamId !== g.teamId || CareerSetup.lastDeal(p, id))
      throw Error('该选手无法办理加薪或提前续约。');
    const r = p.contract.raised;
    const settled = { season: r?.season ?? g.state.season };
    let next;
    if (action === 'amount' && r?.ask) {
      integer(amount, 0, 9999, '期望年薪');
      if (amount === r.ask.salary) return;
      next = { ...r, ask: { ...r.ask, salary: amount } };
    } else if ((action === 'relieve' && r?.refused && !r.ask) ||
               (action === 'undoRelief' && canUndoRelief(g, id))) {
      const update = record => {
        const copy = { ...record };
        if (action === 'undoRelief') copy.refused = true;
        else delete copy.refused;
        return copy;
      };
      next = update(r);
      // Keep the saved pre-renewal state in sync without changing early eligibility.
      const prior = g.beforeEarly?.get(id);
      if (prior && !prior.ask) g.beforeEarly.set(id, update(prior));
    } else if (action === 'ignore' && r?.ask) {
      next = settled;
    } else if (action === 'early' && typeof amount === 'boolean' && !p.contract.temp) {
      if (amount && p.contract.until <= g.state.season) throw Error('合同已进入最后一年，无需提前续约。');
      if (amount === !!(r?.early && r.season === g.state.season)) return;
      // Keep a reversible switch in the editor without adding fields to the game save.
      const prior = (g.beforeEarly ??= new Map());
      if (amount) {
        prior.set(id, r ?? null);
        next = { season: g.state.season, early: true };
        if (r?.refused) next.refused = true;
      } else {
        next = prior.has(id) ? prior.get(id) ?? undefined : { ...r };
        if (next) delete next.early;
        prior.delete(id);
      }
    } else throw Error('加薪申请状态已变更，请重新选择选手。');
    changePlayer(g, id, 'raised', next);
  }
  function changePlayer(g, id, field, value) {
    const p = own(g.state, id);
    if (!p || p.teamId !== g.teamId || !p.contract) throw Error('请先选择已签约选手。');
    if (field === 'promise') checkPromise(value);
    if (field === 'salary') integer(value, 0, 9999, '年薪');
    if (field === 'until') {
      integer(value, g.state.season, 9999, '到期赛季');
      if (value === g.state.season && p.contract.raised?.early && !CareerSetup.lastDeal(p,id) && !p.contract.temp)
        editRaise(g,id,'early',false);
    }
    if (field === 'bet' && value) {
      const d = new Date(value.since + 'T00:00:00Z');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value.since) ||
        !Number.isFinite(+d) ||
        d.toISOString().slice(0, 10) !== value.since ||
        value.since > g.state.date
      )
        throw Error('请选择不晚于存档日期的有效日期。');
    }
    const termsChanged = (field === 'salary' && value !== p.contract.salary) ||
      (field === 'bet' && !!value !== !!p.contract.bet);
    if (termsChanged) {
      const prior = g.beforeEarly?.get(id);
      if (prior?.ask) g.beforeEarly.set(id, { season: prior.season });
      if (p.contract.raised?.ask) {
        changePlayer(g, id, 'raised', { season: p.contract.raised.season ?? g.state.season });
      }
    }
    const path = pp(id, 'contract', field);
    if (field === 'raised' && value) {
      // Undo should also restore the original JSON key order and whitespace.
      const original = JSON.parse(g.doc.original(path) ?? 'null');
      if (original && Object.keys(original).length === Object.keys(value).length &&
          Object.keys(original).every(k => original[k] === value[k])) {
        g.doc.reset(path);
        p.contract.raised = original;
        return;
      }
    }
    writable(g, path, value);
    if (value === undefined) delete p.contract[field];
    else p.contract[field] = value;
  }
  const converted = (salary, bet) => clamp(Math.round(salary * (bet ? 0.5 : 2)), 0, 9999);
  const betTerms = (date) => ({ since: date, share: 0.2 });
  function convert(g, ids, bet) {
    const todo = ids.filter((id) => !!g.state.players[id].contract?.bet !== bet && g.state.players[id].contract);
    for (const id of todo) {
      const c = g.state.players[id].contract;
      const salary = converted(c.salary, bet);
      changePlayer(g, id, 'bet', bet ? betTerms(g.state.date) : undefined);
      changePlayer(g, id, 'salary', salary);
    }
  }
  const cooldowns = (s) => Object.entries(s.players).filter(([, p]) => p?.noTalk > s.week);
  function release(g, id) {
    if (own(g.state, id)?.noTalk > g.state.week) {
      writable(g, pp(id, 'noTalk'), undefined);
      delete g.state.players[id].noTalk;
    }
  }
  function maps(s) {
    return Object.values(s.series || {})
      .filter((x) => x.winner && x.teams?.includes(s.club.teamId) && s.events?.[x.eventId]?.season === s.season)
      .flatMap((x) => (x.maps || []).map((m) => m.lineups?.[s.club.teamId]))
      .filter(Array.isArray);
  }
  function canDefend(s) {
    if (!s?.club?.teamId || !Number.isInteger(s.season)) return false;
    return Object.values(s.events || {}).some(
      (event) => event?.season === s.season - 1 && event.id?.endsWith('-wf') && event.champion === s.club.teamId
    );
  }
  function defaultGoal(s) {
    if (s.teams[s.club.teamId].tier !== 'owcs') return 'promote';
    const tier = (year) => {
      const list = Object.values(s.events || {}).filter((e) => e.season === year);
      const wins = list.filter((e) => e.champion === s.club.teamId);
      const made = (kind) => list.some((e) => e.kind === kind && e.teams.includes(s.club.teamId));
      return wins.some((e) => e.id.endsWith('-wf'))
        ? 5
        : wins.some((e) => e.kind === 'international')
          ? 4
          : wins.some((e) => e.kind === 'playoffs')
            ? 3
            : made('international')
              ? 2
              : Number(made('playoffs'));
    };
    const y = s.season,
      a = tier(y - 1),
      n = Math.max(a, tier(y - 2));
    return [
      'playoffs',
      'intl',
      'stage-title',
      ['two-titles', 'intl-title'][y % 2],
      'world',
      a === 5 ? ['defend', 'grand'][y % 2] : ['world', 'grand', 'intl-title'][y % 3]
    ][n];
  }
  function career(s) {
    const data = structuredClone(
      s.goals || {
        difficulty: 0,
        past: [],
        stars: Object.values(s.events || {}).filter(
          (e) =>
            e.season < s.season && ['playoffs', 'international'].includes(e.kind) && e.champion === s.club.teamId
        ).length
      }
    );
    if (data.current?.season !== s.season)
      data.current = { season: s.season, level: data.difficulty || 0, clause: null, main: defaultGoal(s) };
    return data;
  }
  function checkCareer(s, d, prior) {
    const c = d.current;
    integer(d.stars, 0, 99, '队徽星');
    integer(c.level, 0, 3, '奖励难度');
    if (!Object.hasOwn(goals, c.main)) throw Error('请选择本赛季主要目标。');
    const keepOriginal = prior?.season === s.season && prior?.main === 'defend';
    if (c.main === 'defend' && !keepOriginal && !canDefend(s))
      throw Error('只有上赛季赢得世界总决赛，才能选择卫冕目标。');
    if (c.clause && c.clause !== prior?.clause && !options(s).includes(c.clause))
      throw Error('该加码条款不在本赛季候选中。');
    if (c.clause === 'payroll') integer(c.cap, 0, 999999, '年薪上限');
    if (
      c.clause === 'rotate' &&
      (!Array.isArray(c.five) ||
        c.five.length !== 5 ||
        new Set(c.five).size !== 5 ||
        c.five.some((id) => !prior?.five?.includes(id) && own(s, id)?.teamId !== s.club.teamId))
    )
      throw Error('请选择五名不同的在队基准选手。');
  }
  function setCareer(g, d) {
    checkCareer(g.state, d, g.state.goals?.current);
    writable(g, ['state', 'goals'], d);
    g.state.goals = d;
  }
  function clause(c, key, amount, five) {
    c.clause = key || null;
    delete c.broken;
    delete c.five;
    delete c.cap;
    if (key === 'payroll') c.cap = defaultCap(amount);
    if (key === 'rotate') c.five = five.slice(0, 5);
  }
  function benefits(r, difficulty) {
    const p = r.perks || {},
      initial = CareerSetup.funding[difficulty]?.cash;
    return {
      cash:
        initial === undefined
          ? null
          : Math.round((initial + 80 * (p.cash || 0)) * (r.challenges?.includes('broke') ? 0.5 : 1)),
      reputation: 6 * (p.rep || 0),
      cohesion: 8 * (p.cohesion || 0)
    };
  }
  function delta(before, after, difficulty) {
    const a = benefits(before, difficulty),
      b = benefits(after, difficulty);
    if (
      a.cash === null &&
      (before.perks?.cash !== after.perks?.cash ||
        !!before.challenges?.includes('broke') !== !!after.challenges?.includes('broke'))
    )
      throw Error('无法识别开局资金档位，未改动资金或词条。');
    return { cash: b.cash - a.cash, reputation: b.reputation - a.reputation, cohesion: b.cohesion - a.cohesion };
  }
  function reward(s, r) {
    const wins = s.counters?.seriesWins || 0,
      trophies = s.trophies?.length || 0,
      count = Object.keys(s.achievements || {}).length;
    const rows = [
      ['基础点数', 3],
      ['完成赛季目标 ' + r.seasons + ' 次', 4 * r.seasons],
      ['奖杯 ' + trophies + ' 座', 5 * trophies],
      ['成就 ' + count + ' 个', count],
      ['系列赛胜场 ' + wins, Math.floor(wins / 3)],
      ['成为正赛队伍', s.teams[s.club.teamId].tier === 'owcs' ? 2 : 0],
      ['完整完成五年任期', r.span && r.seasons >= r.span ? 8 : 0]
    ];
    const base = rows.reduce((n, [, v]) => n + v, 0);
    const bonus = (r.challenges || []).reduce((n, k) => n + (challenges[k]?.[1] || 0) / 100, 0);
    const lines = rows.map(([k, v]) => k + ' · +' + v);
    if (bonus) lines.push('挑战词条 · +' + percent(r) + '%');
    return { points: Math.round(base * (1 + bonus)), lines };
  }
  function adjust(r, n) {
    if (!r.over || r.claimed) throw Error('仅可修改未领取的结算奖励。');
    integer(n, 0, 99, '结算奖励');
    const lines = r.over.lines || [],
      pattern = /^自定义调整 · ([+-]\d+)$/;
    const original = r.over.points - lines.reduce((sum, line) => sum + Number(pattern.exec(line)?.[1] || 0), 0);
    const change = n - original;
    r.over.lines = lines.filter((line) => !pattern.test(line));
    if (change) r.over.lines.push('自定义调整 · ' + (change > 0 ? '+' : '') + change);
    r.over.points = n;
  }
  function checkRun(r, old) {
    integer(r.generation, 0, 999, '经理代数');
    if (!r.over) integer(r.seasons, 0, r.span ? r.span - 1 : 999, '已完成赛季');
    for (const [key, [label, max]] of Object.entries(perks)) integer(r.perks?.[key] ?? 0, 0, max, label);
    if (old?.claimed && JSON.stringify(old.over) !== JSON.stringify(r.over)) throw Error('已领取奖励无法修改。');
    if (r.over && old?.over?.points !== r.over.points) integer(r.over.points, 0, 99, '结算奖励');
  }
  function setRun(g, r) {
    const s = g.state,
      old = s.run;
    checkRun(r, old);
    const diff = delta(old, r, s.club.difficulty);
    // Retain the unclipped amount while toggling caps, unless another page changed the value.
    const anchors = (g.perkAnchors ??= {});
    for (const [key, v] of Object.entries(diff)) {
      if (!v) continue;
      const path = key === 'cash' ? cp(key) : ['state', 'teams', g.teamId, key];
      const now = Number(g.number(path));
      const prior = anchors[key]?.shown === now ? anchors[key] : { base: now, delta: 0 };
      const offset = prior.delta + v;
      const raw = prior.base + offset;
      const shown = key === 'cash' ? clamp(raw, -999999, 999999) : clamp(raw, 0, 100);
      anchors[key] = { shown, base: prior.base, delta: offset };
      g.setNumber(path, String(shown));
    }
    if (r.renewed && !r.over && (old.seasons !== r.seasons || target(old) !== target(r))) {
      if (!r.seasons) delete r.renewed;
      else r.renewed = { ...r.renewed, done: target({ ...r, seasons: r.seasons - 1 }), next: target(r) };
    }
    if (old.generation !== r.generation) writable(g, ['summary', 'generation'], r.generation);
    writable(g, ['state', 'run'], r);
    s.run = r;
  }
  function sign(g, id) {
    const s = g.state,
      r = structuredClone(s.run),
      p = own(s, id);
    if (!r.perks?.carry || r.over || r.carried || !eligible(p, id) || p.teamId === g.teamId)
      throw Error('请选择符合条件的老部下。');
    if (Season.occupied(g) >= Season.capacity(g))
      throw Error('名单已满，请先扩充容量或腾出位置。');
    const c = nextContract(s, p);
    integer(c.salary, 0, 9999, '老部下年薪');
    r.carried = id;
    setRun(g, r);
    for (const key of Object.keys(p.contract || {}))
      if (!Object.hasOwn(c, key)) writable(g, pp(id, 'contract', key), undefined);
    for (const [key, value] of Object.entries(c)) writable(g, pp(id, 'contract', key), value);
    writable(g, pp(id, 'teamId'), g.teamId);
    writable(g, pp(id, 'tenure'), 0);
    writable(g, pp(id, 'morale'), morale(p.morale));
    release(g, id);
    refresh(g);
  }
  function openingBaseline(signed, previous = []) {
    // Keep each remaining player in their slot, then fill only vacancies in pre-signing order.
    const unused = new Set(signed);
    if (unused.size < 5) return null;
    const slots = Array.from({ length: 5 }, (_, i) => {
      const id = previous?.[i];
      return unused.delete(id) ? id : null;
    });
    const replacements = unused.values();
    return slots.map(id => id ?? replacements.next().value);
  }
  function initialize(record, config, signed = []) {
    const { state: s, summary } = record;
    const board = s.inbox.find((m) => m.kind === 'board' && m.title.includes('赛季目标'));
    const team = s.teams[s.club.teamId];
    if (config.mode === 'legacy') {
      const r = structuredClone(config.run);
      checkRun(r);
      if (!Array.isArray(r.challenges) || r.challenges.some((k) => !Object.hasOwn(challenges, k)))
        throw Error('挑战词条无效。');
      delete s.goals;
      s.run = r;
      summary.generation = r.generation;
      const b = benefits(r, s.club.difficulty);
      s.club.cash = b.cash;
      team.reputation = clamp(team.reputation + b.reputation, 0, 100);
      team.cohesion = clamp(team.cohesion + b.cohesion, 0, 100);
      let tail = '';
      if (r.carried) {
        const p = own(s, r.carried);
        if (!r.perks?.carry || !eligible(p, r.carried) || p.teamId === s.club.teamId)
          throw Error('老部下不可与预签名单重复，请更换人选。');
        if (Object.values(s.players).filter((x) => x.teamId === team.id).length >= 8 + (s.club.slots || 0))
          throw Error('请为老部下预留一个名单位置。');
        p.teamId = s.club.teamId;
        p.contract = nextContract(s, p);
        p.morale = morale(p.morale);
        p.tenure = 0;
        tail =
          '\n\n' +
          nameOf(s, p.id) +
          ' 加入本队，合同期两年。' +
          (p.callUp ? '该选手将于 ' + p.callUp + ' 年初入伍服役。' : '');
        if (!s.club.lineup.length) {
          const squad = Object.values(s.players).filter((x) => x.teamId === team.id);
          const role = (k, n) =>
            squad
              .filter((x) => x.role === k)
              .slice(0, n)
              .map((x) => x.id);
          const five = [...role('tank', 1), ...role('dps', 2), ...role('support', 2)];
          if (five.length === 5) s.club.lineup = five;
        }
      }
      if (board) {
        board.title = '第 ' + r.generation + ' 代经理上任';
        board.body =
          '董事会授予一年期合同。本赛季目标：' +
          target(r) +
          '。目标达成则续约，未达成则解约，任期 5 个赛季。' +
          tail;
      }
    } else {
      const d = s.goals,
        c = d.current;
      d.stars = config.stars;
      c.main = config.main;
      c.level = config.level;
      const amount = openingPayroll(signed, id => s.players[id].contract.salary);
      if (amount === null) throw Error('请检查预签选手年薪。');
      const five = config.clause === 'rotate' ? openingBaseline(signed, config.five) : null;
      if (config.clause === 'rotate' && !five) throw Error('请先预签至少五名选手！');
      clause(c, config.clause, amount, five);
      checkCareer(s, d);
      if (board)
        board.body =
          '董事会本赛季目标：' +
          goals[c.main] +
          '。' +
          (c.clause ? '加码条款「' + clauses[c.clause] + '」。' : '首场正式比赛前可自选一项加码条款。');
    }
    return record;
  }
  function describe(g) {
    if (!g) return ['模式专属修改', '导入或新建存档后自动识别模式'];
    const r = g.state.run;
    const season = r?.over ? r.seasons : r?.seasons + 1;
    return r
      ? [
          '传承挑战修改',
          g.clubName +
            ' · 传承挑战 · 第' +
            r.generation +
            '代 · ' +
            (r.over ? '任期结束 · 已完成' : '第') +
            season +
            (r.span ? '/' + r.span : '') +
            '赛季'
        ]
      : ['经理生涯修改', g.clubName + ' · 普通生涯 · 第' + g.state.week + '周'];
  }
  function message(g) {
    const r = g.state.run;
    return (
      (r
        ? '将六种传承加成全部升至满级，按当前词条补发资金、声望和默契。不会自动签入老部下。' +
          (r.over && !r.claimed
            ? '\n\n此存档未标记领取，奖励将设为 99 点并同步明细。大厅已记账时不会重复加点。'
            : '\n\n不会改动挑战词条、任期或传承点。')
        : '累计队徽星将设为 99，本赛季用于计算奖励的王朝难度将设为三档。不会改变实际游戏难度、主要目标或加码条款。') +
      '\n\n确认后无法撤销此操作。'
    );
  }
  function maximize(g) {
    const r = structuredClone(g.state.run);
    if (r) {
      r.perks ??= {};
      for (const [k, [, n]] of Object.entries(perks)) r.perks[k] = n;
      if (r.over && !r.claimed) adjust(r, 99);
      setRun(g, r);
    } else {
      const d = career(g.state);
      d.stars = 99;
      d.current.level = 3;
      setCareer(g, d);
    }
  }
  function validate(g) {
    Squad.validate(g);
    HeroRules.validate(g);
    for (const { path, raw } of g.doc.edits.values()) {
      if (path[0] === 'summary' && path[1] === 'generation') integer(JSON.parse(raw), 0, 999, '经理代数');
      if (path[1] === 'goals')
        checkCareer(g.state, JSON.parse(raw), JSON.parse(g.doc.original(path) || 'null')?.current);
      if (path[1] === 'run') checkRun(JSON.parse(raw), JSON.parse(g.doc.original(path)));
      if (path[1] === 'players' && path[3] === 'contract') {
        if (path[4] === 'promise') checkPromise(JSON.parse(raw));
        if (path[4] === 'salary') integer(JSON.parse(raw), 0, 9999, '年薪');
        if (path[4] === 'until') integer(JSON.parse(raw), g.state.season, 9999, '到期赛季');
        if (path[4] === 'raised' && raw !== undefined) {
          const r = JSON.parse(raw);
          integer(r.season, 0, 9999, '申请赛季');
          if (r.early && g.state.players[path[2]].contract.until <= g.state.season)
            throw Error('合同已进入最后一年，不能启用提前续约。');
          if (r.ask) {
            integer(r.ask.salary, 0, 9999, '期望年薪');
            if (!Number.isInteger(r.ask.lapses) || r.early || r.refused) throw Error('加薪申请状态无效。');
          }
        }
        if (path[4] === 'listed' && raw !== undefined && CareerSetup.lastDeal(g.state.players[path[2]], path[2]))
          throw Error('合同到期后离队的选手不可挂牌。');
      }
    }
  }
  return {
    promiseChoices,
    checkPromise,
    goals,
    canDefend,
    clauses,
    perks,
    challenges,
    levels,
    title,
    candidates,
    options,
    target,
    percent,
    nameOf,
    payroll,
    pendingRaises,
    canUndoRelief,
    raiseStatus,
    editRaise,
    defaultCap,
    openingPayroll,
    eligible,
    nextContract,
    morale,
    refresh,
    changePlayer,
    converted,
    betTerms,
    convert,
    cooldowns,
    release,
    maps,
    career,
    setCareer,
    clause,
    benefits,
    reward,
    adjust,
    setRun,
    sign,
    openingBaseline,
    initialize,
    describe,
    message,
    maximize,
    validate
  };
})();
