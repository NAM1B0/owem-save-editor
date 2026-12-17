/* The transfer board only edits player attributes. Eligibility and prices are read-only. */
const MarketUI = (() => {
  'use strict';
  const { el, box, group, value, button, note } = ModeUI.controls;
  const { input, select, fold, previewFields, money } = Extras;
  const R = EditorModel,
    S = Season,
    K = CareerSetup;
  function mount(parent, g, changed) {
    const root = group(parent, 'market mx');
    const defaults = { query: '', region: '', role: '', team: '', page: 0 };
    const filters = g ? (g.marketFilters ??= defaults) : defaults;
    const list = group(root, 'market-board'),
      profile = group(root, 'market-detail');
    const search = el('input', 'market-search');
    search.type = 'search';
    search.placeholder = '搜索选手名、ID 或战队';
    search.setAttribute('aria-label', '搜索转会市场');
    search.value = filters.query;
    list.append(search);
    const controls = group(list, 'market-filters');
    const teams = Object.entries(g?.state.teams || {})
      .filter(([id]) => id !== g.teamId)
      .map(([id, t]) => [id, t.name || K.teamShort(t) || id])
      .sort((a, b) => a[1].localeCompare(b[1], 'zh-CN'));
    const region = select(
      controls,
      '赛区',
      [['', '全部赛区'], ...Object.entries(K.regions)],
      filters.region,
      filter
    );
    const team = select(controls, '归属', [['', '全部战队'], ['free', '自由选手'], ...teams], filters.team, filter);
    const role = select(controls, '位置', [['', '全部位置'], ...Object.entries(R.roles)], filters.role, filter);
    if (!g) {
      for (const field of [search, region, team, role]) field.disabled = true;
      list.append(note('导入或新建存档后，可查找自由选手和其他战队选手。'));
      const main = box(profile, '引援资格', '未导入');
      for (const label of ['正式名额 · 外援', '声望要求', '参考年薪', '最低转会费', '签约限制'])
        value(main, label, '—');
      const traits = fold(profile, null, 'traits', '选手能力与潜力', '未导入', false);
      previewFields(traits.body, { inputs: ['年龄', '潜力', ...R.attrs.map(([, label]) => label)] });
      const pool = fold(profile, null, 'pool', '英雄熟练度', '未导入', false);
      previewFields(pool.body, { values: ['英雄熟练度'] });
      return;
    }
    const s = g.state,
      info = K.info();
    const rows = Object.values(s.players)
      .filter(
        (p) => p.teamId !== g.teamId && R.weights[p.role] && p.attributes && p.id && Object.hasOwn(s.players, p.id)
      )
      .map((p) => {
        const t = s.teams[p.teamId],
          name = info.owl[p.id] || S.name(s, p.id);
        const team =
          t?.name ||
          K.teamShort(t) ||
          (p.service ? '服役中' : p.retired ? '已退役' : K.lastDeal(p) ? '暂停参赛' : '自由选手');
        return {
          p,
          name,
          team,
          region: t?.region || info.regions[p.id],
          score: K.ability(p),
          search: [name, p.id, team, t?.short, K.teamShort(t)].join(' ').toLowerCase()
        };
      })
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'zh-CN'));
    search.oninput = filter;
    const pager = group(list, 'mx-actions'),
      back = button('上一页', () => {
        filters.page--;
        draw();
      }),
      next = button('下一页', () => {
        filters.page++;
        draw();
      });
    const count = el('span', 'market-count');
    pager.append(back, count, next);
    const results = group(list, 'market-results');
    function filter() {
      Object.assign(filters, {
        query: search.value,
        team: team.value,
        role: role.value,
        region: region.value,
        page: 0,
        id: null
      });
      draw();
    }
    function draw() {
      const query = filters.query.trim().toLowerCase();
      const hits = rows.filter(
        (x) =>
          (!query || x.search.includes(query)) &&
          (!filters.region || x.region === filters.region) &&
          (!filters.role || x.p.role === filters.role) &&
          (!filters.team || (filters.team === 'free' ? x.team === '自由选手' : filters.team === x.p.teamId))
      );
      const pageSize = 10,
        pages = Math.max(1, Math.ceil(hits.length / pageSize));
      filters.page = Math.max(0, Math.min(pages - 1, filters.page));
      const visible = hits.slice(filters.page * pageSize, (filters.page + 1) * pageSize);
      const chosen = visible.find((x) => x.p.id === filters.id) || visible[0];
      filters.id = chosen?.p.id;
      count.textContent = hits.length + ' 名 · ' + (filters.page + 1) + ' / ' + pages;
      back.disabled = !filters.page;
      next.disabled = filters.page + 1 >= pages;
      results.replaceChildren();
      profile.replaceChildren();
      for (const x of visible) {
        const b = el('button', 'market-player');
        b.type = 'button';
        b.dataset.id = x.p.id;
        b.setAttribute('aria-pressed', String(chosen === x));
        b.append(
          el('b', '', x.name),
          el('small', '', R.roles[x.p.role] + ' · ' + x.team),
          el('strong', '', String(Contracts.rating(g, x.p)))
        );
        b.onclick = () => {
          filters.id = x.p.id;
          draw();
          if (innerWidth < 761) profile.scrollIntoView({ block: 'start' });
        };
        results.append(b);
      }
      if (!chosen) {
        results.append(note('没有匹配的非本队选手，请调整筛选条件。'));
        return;
      }
      const label = results.querySelector('[aria-pressed="true"] strong');
      renderProfile(profile, g, chosen, () => {
        label.textContent = Contracts.rating(g, chosen.p);
        changed();
      });
    }
    draw();
  }
  function renderProfile(root, g, { p, name, team, region }, changed) {
    const id = p.id,
      pl = { id, name, role: p.role, heroes: Object.keys(p.heroes || {}) };
    const short = K.teamShort(g.state.teams[p.teamId]);
    const main = box(
      root,
      name,
      [R.roles[p.role], team, short && short !== team ? short : ''].filter(Boolean).join(' · ')
    );
    main.classList.add('mx-active');
    main.append(note([id, K.regions[region] || region].filter(Boolean).join(' · ')));
    const eligibility = group(main, 'market-checks');
    const { body: traits, tag } = fold(root, g, 'traits', '选手能力与潜力', '', true);
    const grid = group(traits, 'ext-grid');
    const field = (label, path, digits, min, max, apply) =>
      input(grid, label, g.number(path), min, max, digits, (n, v) => {
        apply(v);
        refresh();
        changed();
      });
    const age = R.playerPath(id, 'age');
    field('年龄', age, 0, 1, 120, (v) => g.setNumber(age, v));
    const pot = field('潜力', R.playerPath(id, 'potential'), 2, 0, 99, (v) => g.setPotential(pl, v));
    for (const [k, label] of R.attrs)
      field(label, R.playerPath(id, 'attributes', k), 2, 0, 99, (v) => g.setAttribute(pl, k, v));
    const floor = note('');
    traits.append(floor, note('直接编辑该选手，不改变归属和合同。能力变化会影响报价。'));
    const pool = fold(root, g, 'pool', '英雄熟练度', pl.heroes.length + ' 位', true);
    const hg = group(pool.body, 'ext-grid');
    for (const h of pl.heroes) {
      input(hg, HERO_CATALOG[h]?.name || h, HeroRules.raw(g, pl, h), 0, 999, 14, (n, v) => {
        HeroRules.edit(g, pl, h, v);
        changed();
      });
    }
    function refresh() {
      const info = S.market(g, p);
      pot.value = g.number(R.playerPath(id, 'potential'));
      const weighted = g.weighted(pl);
      tag.textContent = '能力 ' + weighted.display;
      floor.textContent =
        '潜力下限 ' + weighted.min + (g.potentialConflicts.has(id) ? ' · 基础能力超出上限，请先降低六维。' : '');
      eligibility.replaceChildren();
      value(
        eligibility,
        '正式名额 · 外援',
        S.occupied(g) +
          '/' +
          S.capacity(g) +
          ' · ' +
          (g.team.region === 'cn' ? info.imports + ' 人（常规 2，最多 5）' : '本区不限制')
      );
      value(eligibility, info.foreign ? '外援' : '非外援', '声望要求 ' + info.threshold);
      value(eligibility, '参考年薪', money(info.demand));
      value(eligibility, '最低转会费', money(info.fee));
      eligibility.append(note(info.requirements.join(' · ') || '当前无普通签约限制', !!info.requirements.length));
      if (info.history) eligibility.append(note('有已签约历史记录，不等同于当前禁谈。'));
    }
    refresh();
  }
  return { mount };
})();
