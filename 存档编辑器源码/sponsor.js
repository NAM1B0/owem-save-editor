/* Per-season sponsorship. Only a new deal snapshots qualification IDs.
   Riders remain pending for the game to accept, settle and pay. */
const Sponsor = (() => {
  'use strict';
  const C = Contracts,
    cp = EditorModel.clubPath;
  function qualifications(s) {
    const region = s.teams.club.region,
      y = s.season,
      ids = Object.values(s.events)
        .filter(
          (x) => x.season === y && ['playoffs', 'international'].includes(x.kind) && x.teams?.includes('club')
        )
        .map((x) => x.id);
    const slots = ['cn', 'kr'].includes(region) ? 2 : 1;
    for (const [stage, suffix] of [
      [1, 'msc'],
      [3, 'wf']
    ]) {
      const id = 's' + y + '-' + suffix,
        play = s.events['s' + y + '-' + stage + '-' + region + '-playoffs'];
      if (s.events[id] || play?.status !== 'done') continue;
      const rank =
        stage === 1
          ? play.placements || []
          : Object.entries(s.seasonPoints || {})
              .filter(([k]) => s.teams[k]?.region === region && s.teams[k].tier === 'owcs')
              .sort((a, b) => b[1] - a[1])
              .map((x) => x[0]);
      if (rank.slice(0, slots).includes('club')) ids.push(id);
    }
    return [...new Set(ids)];
  }
  const games = (s) =>
    Object.values(s.series || {}).filter(
      (x) => x.teams?.includes('club') && s.events[x.eventId]?.season === s.season
    );
  const wins = (s, date) => games(s).filter((x) => x.winner === 'club' && !x.forfeit && x.date > date);
  function progress(s, d) {
    const events = Object.values(s.events).filter((e) => e.season === s.season);
    const goal = d.goal,
      target = d.target || 1,
      modern = d.v === 2 && !!d.signed;
    let count = 0,
      matches = [],
      warning = '';
    const eligible = modern
      ? games(s)
          .filter((m) => m.winner && !m.forfeit && m.date > d.signed)
          .sort((a, b) => a.date.localeCompare(b.date))
      : games(s);
    if (!modern) warning = '旧合同按全季统计，无法还原签约时的资格。';
    else if (!Array.isArray(d.had)) warning = '缺少签约时的资格记录，按游戏现存数据估算。';
    if (goal === 'playoffs' || goal === 'intl') {
      matches = events.filter(
        (e) =>
          e.kind === (goal === 'intl' ? 'international' : 'playoffs') &&
          e.teams?.includes('club') &&
          (!modern ||
            (!d.had?.includes(e.id) &&
              e.series?.some((id) => {
                const m = s.series?.[id];
                return m?.date > d.signed && m.teams?.includes('club');
              })))
      );
    } else if (goal === 'trophy') {
      matches = modern
        ? events.filter(
            (e) =>
              !['promotion', 'challenger'].includes(e.kind) &&
              e.champion === 'club' &&
              e.series?.some((id) => s.series?.[id]?.date > d.signed)
          )
        : (s.trophies || []).filter((x) => x.season === s.season);
    } else if (modern && goal === 'streak') {
      let run = [];
      for (const m of eligible) {
        if (m.winner !== 'club') {
          run = [];
          continue;
        }
        run.push(m);
        if (run.length > matches.length) matches = run.slice();
      }
    } else {
      matches = eligible.filter(
        (m) =>
          m.winner === 'club' && (!modern || goal !== 'sweeps' || m.score?.[m.teams[0] === 'club' ? 1 : 0] === 0)
      );
    }
    const missing = events.some((e) => (e.series || []).some((id) => !s.series?.[id]));
    if (missing) warning += '部分赛程缺失，仅列出存档中可确认的成绩。';
    count = matches.length;
    return { count, target, warning, matches };
  }
  function update(g, d, fields) {
    const slot = C.position(d),
      path = cp(slot === 'chest' ? 'sponsor' : 'deals'),
      raw = g.doc.raw(path);
    if (slot === 'chest') {
      g.doc.put(path, C.patchObject(raw, fields));
      return;
    }
    const rows = ArchiveCodec.arrayTokens(raw);
    const i = rows.findIndex((row) => {
      const v = JSON.parse(row);
      return v.season === d.season && C.position(v) === slot;
    });
    if (i < 0) throw Error('赞助合同已更换，请重新选择。');
    rows[i] = C.patchObject(rows[i], fields);
    g.doc.put(path, '[' + rows.join(',') + ']');
  }
  function current(g, d) {
    const latest = C.active(g).find((x) => C.position(x) === C.position(d));
    if (!latest || latest.id !== d.id) throw Error('请重新选择当前合同。');
    return latest;
  }
  function reason(s, d) {
    if (d.season !== s.season || d.v !== 2 || !d.signed) return '需要本季有签约日期的新版合同。';
    if (['open', 'taken'].includes(d.rider?.state)) return '已有待答复或进行中的任务。';
    if ((d.riders || 0) >= 2) return '本季两次机会已用完。';
    const start = Math.max((d.since ?? 0) + 4, (d.lastRider ?? -99) + 8);
    if (s.week < start) return '最早第 ' + start + ' 周可提出。';
    const limit = new Date(s.date + 'T00:00:00Z');
    if (!Number.isFinite(+limit)) return '存档日期无法识别。';
    limit.setUTCDate(limit.getUTCDate() + 42);
    const end = limit.toISOString().slice(0, 10);
    if (!Object.values(s.series || {}).some((x) => !x.winner && x.teams?.includes('club') && x.date <= end))
      return '未来 42 天内没有排定的本队未完赛系列赛。';
    return '';
  }
  function generate(g, deal) {
    const d = current(g, deal),
      s = g.state,
      why = reason(s, d);
    if (why) throw Error(why);
    const n = (d.riders || 0) + 1,
      need = +g.number(['state', 'teams', g.teamId, 'reputation']) < 50 ? 2 : 3;
    const rider = {
      n,
      state: 'open',
      need,
      bonus: Math.round(d.weekly * 6),
      offerBy: s.week + 3,
      endWeek: s.week + 6
    };
    const path = ['state', 'inbox'],
      rows = ArchiveCodec.arrayTokens(g.doc.raw(path) || '[]');
    const ids = new Set(rows.map((x) => JSON.parse(x).id));
    let seq = rows.length + 1;
    while (ids.has('m' + seq + '-' + s.week)) seq++;
    const mail = {
      id: 'm' + seq + '-' + s.week,
      date: s.date,
      kind: 'board',
      title: d.name + '来信：追加条款',
      body:
        d.name +
        ' 提出一项追加目标：第 ' +
        rider.endWeek +
        ' 周前再赢 ' +
        need +
        ' 个系列赛，奖金 ' +
        rider.bonus +
        ' 万。接受与否，在赞助页答复。',
      read: false
    };
    update(g, d, { rider, riders: n, lastRider: s.week });
    g.doc.put(path, '[' + [JSON.stringify(mail), ...rows].join(',') + ']');
  }
  function revise(g, deal, { need, bonus, endWeek, offerBy }) {
    const d = current(g, deal),
      r = d.rider,
      week = g.state.week;
    if (!r || !['open', 'taken'].includes(r.state) || r.endWeek < week || (r.state === 'open' && r.offerBy < week))
      throw Error('已过期或已结算的任务不能修改。');
    const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
    if (
      !valid(need, 1, 999) ||
      !valid(bonus, 0, 99999) ||
      !valid(endWeek, week, week + 999) ||
      (r.state === 'open' && !valid(offerBy, week, endWeek))
    )
      throw Error('请核对场数、奖金和期限。答复周不能晚于截止周。');
    update(g, d, { rider: { ...r, need, bonus, endWeek, ...(r.state === 'open' ? { offerBy } : {}) } });
  }
  // The save stores the first eligible season. The editor counts seasons starting with the current one.
  const cooldownLimit = 9999;
  function remainingCooldown(season, cool) {
    if (!Number.isSafeInteger(cool) || !Number.isSafeInteger(season)) return 0;
    return Math.max(0, cool - season);
  }
  function resumeSeason(season, count) {
    if (!Number.isInteger(count) || count < 0 || count > cooldownLimit)
      throw Error('报价冷却赛季数须为 0 至 9999 的整数。');
    if (!Number.isSafeInteger(season) || !Number.isSafeInteger(season + count))
      throw Error('无法确认当前赛季，请检查存档。');
    return season + count;
  }
  function brand(g, id, fav, seasons) {
    if (!C.catalog.some((x) => x.id === id) || !Number.isInteger(fav) || fav < 0 || fav > 100)
      throw Error('请检查品牌和好感值。');
    const fields = { fav };
    if (seasons !== undefined) fields.cool = resumeSeason(g.state.season, seasons);
    const path = cp('brands', id);
    g.doc.put(path, C.patchObject(g.doc.raw(path), fields));
  }
  return {
    qualifications,
    progress,
    wins,
    reason,
    generate,
    revise,
    cooldownLimit,
    remainingCooldown,
    resumeSeason,
    brand
  };
})();
