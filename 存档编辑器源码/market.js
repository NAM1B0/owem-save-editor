/* Signing requirements are recalculated after a return to free agency. */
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
    const team = select(controls, '归属', [['', '全部战队'], ['free', '自由选手'], ['retired', '已退役'], ...teams], filters.team, filter);
    const role = select(controls, '位置', [['', '全部位置'], ...Object.entries(R.roles)], filters.role, filter);
    if (!g) {
      for (const field of [search, region, team, role]) field.disabled = true;
      list.append(note('导入或新建存档后，可查找自由选手、其他战队选手和已退役选手。'));
      const main = box(profile, '引援资格', '未导入');
      for (const label of ['正式名额 · 外援', '声望要求', '参考年薪', '最低转会费', '签约限制'])
        value(main, label, '—');
      group(main,'mx-actions').append(button('首周补签',null,true),button('直接签约',null,true));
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
          (!filters.team || (filters.team === 'free' ? x.team === '自由选手' :
            filters.team === 'retired' ? x.team === '已退役' : filters.team === x.p.teamId))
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
      }, (signed) => {
        if (signed) {
          rows.splice(rows.indexOf(chosen),1);
          filters.id = null;
          if (filters.query) filters.query = search.value = '';
          changed();
          draw();
          const result = note(chosen.name + ' 已加入本队。' + (signed.opening ? '首周补签未扣费。'
            : '已支付 ' + money(signed.total) + '，剩余资金 ' + money(+g.number(R.clubPath('cash'))) + '。'));
          result.setAttribute('role','status');
          profile.prepend(result);
          result.scrollIntoView({block:'nearest'});
          return;
        }
        chosen.team = '自由选手';
        chosen.search = [chosen.name, chosen.p.id, chosen.team].join(' ').toLowerCase();
        if (filters.team === 'retired' || filters.query.includes('退役')) {
          filters.team = team.value = '';
          filters.query = search.value = chosen.p.id;
          filters.page = 0;
        }
        changed();
        draw();
      });
    }
    draw();
  }
  function comeback(parent, g, p, name, changed, redraw) {
    const reason = Retirement.revivalReason(g.state, p);
    if (reason) {
      parent.append(note(reason));
      return;
    }
    const area = group(parent, 'retirement-controls');
    area.append(el('h3', '', '退役选手复出'), note('复出后成为自由选手，原队和原合同不会恢复。'));
    // Keep the manual discount choice separate from the effective switch value.
    // Browsing and previewing these options must never change the save.
    const choices = (g.revivalChoices ??= new Map());
    const choice = choices.get(p.id) || {benefit: false, protect: false};
    const benefit = Extras.toggle(area, '享受复出签约优惠', on => update('benefit', on));
    const protect = Extras.toggle(area, '免自然退役保护', on => update('protect', on));
    const status = note('');
    status.setAttribute('role', 'status');
    function update(key, on) {
      choice[key] = on;
      choices.set(p.id, choice);
      sync();
      changed();
    }
    function sync() {
      protect.checked = choice.protect;
      benefit.checked = choice.protect || choice.benefit;
      benefit.disabled = choice.protect;
      status.textContent = choice.protect ? '长期免自然退役，符合条件时也可享受签约优惠。'
        : choice.benefit ? '记录为本赛季复出，本赛季同时免自然退役。' : '清除复出记录，不附带签约优惠或退役保护。';
    }
    sync();
    group(area, 'sq-explain').append(status, SquadUI.guideButton('退役选手复出说明',
      ['开关联动', '免自然退役保护优先。开启时自动勾选优惠，关闭后恢复之前的选择。'],
      ['复出签约优惠', Retirement.discount]
    ));
    area.append(
      button('复出', () => ModeUI.controls.confirmAction('确认复出',
        name + ' 将成为自由选手，原队和原合同不会恢复。' + status.textContent, '确认复出', () => {
          if (ModeUI.controls.attempt(area, () => Retirement.revive(g, p.id, choice.benefit, choice.protect))) {
            choices.delete(p.id);
            redraw();
          }
        })));
  }
  function contractDialog(g,p,name,info,standard,explain,apply) {
    const {row,attempt} = ModeUI.controls;
    const dialog = el('dialog','mx-confirm mx market-contract');
    dialog.setAttribute('aria-label','直接签约 · ' + name);
    dialog.append(el('h3','','直接签约 · ' + name));
    if (p.teamId) dialog.append(note('将离开 ' + g.state.teams[p.teamId].name + '，原合同由新合同替换。'));
    const fields = group(dialog,'market-terms');
    const type = select(fields,'合同类型',[['regular','常规合同'],['bet','对赌合同']],'regular',refresh);
    const promise = select(fields,'角色承诺',ModeRules.promiseChoices,'',refresh);
    function numeric(label,start,min,max) {
      const field = el('input');
      Object.assign(field,{type:'number',inputMode:'numeric',min,max,step:1,required:true,value:start});
      field.title = min + '–' + max + ' 的整数';
      return row(fields,label,field);
    }
    const years = numeric('合同年限',standard.years,1,99);
    const salary = numeric('年薪（万）',standard.salary,0,9999);
    let manual = false, current;
    years.oninput = refresh;
    salary.oninput = () => { manual = true; refresh(); };
    const price = group(dialog,'market-suggestion');
    const suggestion = el('span');
    const reset = button('采用推荐年薪', () => { manual = false; refresh(); });
    price.append(suggestion,reset);
    const terms = group(dialog,'market-receipt');
    const expiry = value(terms,'到期赛季','');
    const total = value(terms,'当日支付','');
    const costs = note(''), warnings = note('',true), effects = note('');
    warnings.setAttribute('aria-live','polite');
    dialog.append(costs,effects,warnings);
    const cancel = button('取消', () => dialog.close());
    cancel.autofocus = true;
    const sign = button('确认直接签约', () => {
      refresh();
      if (!current || sign.disabled) return;
      if (attempt(dialog,() => apply(current))) dialog.close();
    });
    group(dialog,'mx-actions').append(cancel,sign);

    function refresh() {
      sign.disabled = true;
      reset.disabled = !manual;
      current = null;
      const requested = {years:years.valueAsNumber, promise:promise.value || null, bet:type.value === 'bet'};
      if (manual) requested.salary = salary.valueAsNumber;
      try {
        current = Recruitment.offer(g,p.id,false,info,requested);
        if (current.salary === undefined) throw Error(current.reason);
      } catch (e) {
        suggestion.textContent = '';
        expiry.textContent = total.textContent = '—';
        costs.textContent = effects.textContent = '';
        warnings.textContent = e.message;
        return;
      }
      const q = current;
      if (!manual) salary.value = q.salary;
      suggestion.textContent = '推荐年薪 ' + money(q.suggested);
      expiry.textContent = q.until + ' 赛季结束';
      total.textContent = money(q.total);
      costs.textContent = ['签约费 ' + money(q.signing),q.fee && '转会费 ' + money(q.fee),
        q.extra && '超额外援费 ' + money(q.extra)].filter(Boolean).join(' · ');
      const lines = explain(q);
      if (q.bet) lines.unshift('对赌合同从当天生效，比赛奖金分成 20%。填写的是实际年薪，不再减半。');
      effects.textContent = lines.join('\n');
      const messages = [];
      if (q.years > 3) messages.push('游戏谈判年限最多 3 年。按 3 年计算签约意愿，合同按 ' + q.years + ' 年写入。');
      if (q.score < q.line) messages.push('年薪低于本周谈判接受线。确认后按填写的年薪直接签约。');
      if (q.reason) messages.push(q.reason);
      warnings.textContent = messages.join('\n');
      sign.disabled = !!q.reason;
    }
    refresh();
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }
  function signingActions(parent,g,p,name,info,standard,redraw) {
    const s = g.state, c = s.goals?.current;
    const actions = group(parent,'mx-actions');
    function explain(q) {
      const lines = [];
      if (q.opening) {
        lines.push('按开局预签处理，不扣费，不计签约任务、成就或交易记录。补齐阵容时可自动排首发，保留已有完整首发。');
        if (c?.clause === 'nobuy') lines.push('补签不会使「不事买断」失效。');
        if (c?.clause === 'rotate') lines.push('保留原换血基准。');
        if (c?.clause === 'payroll') lines.push('保留原薪资上限，可在模式专属修改中调整。');
      } else {
        if (s.week === 1 && !Recruitment.openingReason(g)) lines.push('正式交易后将关闭首周补签入口。');
        if (q.fee && c?.clause === 'nobuy' && c.season === s.season && !c.broken)
          lines.push('本次买断会使「不事买断」失效。');
        if (g.roster.length >= 5) lines.push('本队默契降低 6，最低为 15。');
        lines.push('同步签约记录、计数和邮件，任务奖励请回游戏领取。');
      }
      if (c?.season === s.season && !c.broken) {
        if (c.clause === 'local' && info.foreign) lines.push('让该外援出场会影响「本土阵容」。');
        if (c.clause === 'bet' && !q.bet) lines.push('常规合同选手出场会使「对赌阵容」失效。');
        if (c.clause === 'payroll' && ModeRules.payroll(g) + q.salary > c.cap)
          lines.push('签约后全队年薪将超出「薪资红线」，下次检查时仍超限会使条款失效。');
      }
      return lines;
    }
    const apply = q => redraw(Recruitment.sign(g,p.id,q.opening,q));
    if (s.week === 1) {
      const q = Recruitment.offer(g,p.id,true,info);
      actions.append(button('首周补签', () => {
        const lines = [name + ' 将签两年常规合同，年薪 ' + money(q.salary) + '，至 ' + q.until + ' 赛季结束，不承诺角色。'];
        if (p.teamId) lines.push('将离开 ' + s.teams[p.teamId].name + '，原合同由新合同替换。');
        ModeUI.controls.confirmAction('确认首周补签',lines.concat(explain(q)).join('\n'),'确认首周补签',() =>
          ModeUI.controls.attempt(parent, () => apply(q)));
      }, !!q.reason));
      if (q.reason) parent.append(note(q.reason));
      else parent.append(note('首周补签按预签处理，不收取费用，不要求声望，不占用老部下次数。'));
    }
    // A different salary or contract type can make an unaffordable default affordable.
    actions.append(button('直接签约', () => contractDialog(g,p,name,info,standard,explain,apply), standard.salary === undefined));
  }
  function renderProfile(root, g, { p, name, team, region }, changed, redraw) {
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
    if (p.retired) comeback(main, g, p, name, changed, redraw);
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
      if (!p.retired && p.comeback !== undefined && !p.teamId) {
        value(eligibility, '复出签约优惠', info.comeback ? '符合条件' : '本队该位置人数已足够');
        if (p.comeback >= g.state.season)
          value(eligibility, '免自然退役', p.comeback === Retirement.shield ? '已开启' : '本赛季有效');
      }
      value(eligibility, '参考年薪', money(info.demand));
      value(eligibility, '最低转会费', money(info.fee));
      const standard = Recruitment.offer(g,id,false,info);
      const reason = info.requirements.join(' · ') ||
        (standard.reason && standard.salary !== undefined ? '默认合同资金不足，可在直接签约时调整合同。' : standard.reason);
      eligibility.append(note((g.state.week === 1 && !p.retired ? '直接签约 · ' : '') +
        (reason || '当前无签约限制'), !!reason));
      SquadUI.teammateNote(eligibility,g.state,id,g.roster.map(q=>q.id));
      const reminders = Signing.reminders(g, p, info);
      if (reminders.length) {
        const line = group(eligibility, 'sq-explain market-reminders');
        const summary = note('');
        summary.append(el('strong', '', '签约提醒'));
        for (const item of reminders.slice(0, 2))
          summary.append(el('span', item.warning ? 'market-caution' : '', item.label));
        if (reminders.length > 2) summary.append(el('span', '', '另有 ' + (reminders.length - 2) + ' 项'));
        line.append(summary,
          SquadUI.guideButton('签约提醒', ...reminders.map(x => [x.label, x.detail])));
      }
      if (info.history) eligibility.append(note('有已签约历史记录，不等同于当前禁谈。'));
      if (!p.retired) signingActions(eligibility,g,p,name,info,standard,redraw);
    }
    refresh();
  }
  return { mount };
})();
