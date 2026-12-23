/* Shared editor sections for web, Toy and iOS. */
const Extras = (() => {
  'use strict';
  const { el, group, row, value, button, note, confirmAction } = ModeUI.controls;
  const S = Season,
    C = Contracts,
    R = EditorModel,
    pp = R.playerPath;
  const money = (n) =>
    Number.isFinite(n) ? Number(n.toFixed(3)).toLocaleString('zh-CN') + ' 万' : '超出可计算范围';
  const dec = (n) => Number(n.toFixed(4));
  const signed = (n) => (n > 0 ? '+' : '') + dec(n);
  function watch(list, fn) {
    fn();
    list.push(fn);
  }
  function fold(parent, g, id, title, badge = '', expand = false) {
    const d = el('details', 'ext-fold mx'),
      head = el('summary'),
      tag = el('span', 'mx-badge', badge);
    d.id = 'ext-' + id;
    head.append(el('strong', '', title), tag);
    d.append(head);
    const body = group(d, 'ext-body');
    if (g) {
      const memory = (g.sections ??= new Map());
      d.open = memory.get(id) ?? expand;
      d.ontoggle = () => memory.set(id, d.open);
    } else d.open = expand;
    parent.append(d);
    return { body, tag, d };
  }
  const titles = {
    size: '选手名单容量',
    team: '战队信息',
    lineup: '默认首发与打法',
    pairs: '当前首发关系',
    pledges: '剧情出场承诺',
    mail: '未领取附件',
    status: '临时状态与缺阵',
    staff: '教练组',
    service: '入伍与归队',
    risk: '对赌离队预警',
    brands: '品牌好感与冷却'
  };
  function panel(parent, id, badge = '') {
    const title = titles[id];
    const d = ModeUI.controls.panel('ext-' + id, 'ext-fold mx', title);
    const tag = el('span', 'mx-badge', badge);
    d.id = 'ext-' + id;
    d.firstElementChild.append(tag);
    const body = group(d, 'ext-body');
    parent.append(d);
    return { body, tag, d };
  }
  // A preview has no save, change handlers or draft state. Only the summary can be toggled.
  function preview(parent, id, fields, badge = '未导入') {
    previewFields(panel(parent, id, badge).body, fields);
  }
  function previewFields(body, { picks = [], inputs = [], values = [], actions = [] }) {
    for (const label of picks) select(body, label, [['', '—']], '').disabled = true;
    for (const label of inputs) {
      const field = el('input');
      field.type = 'text';
      field.placeholder = '—';
      field.disabled = true;
      row(body, label, field);
    }
    for (const label of values) value(body, label, '—');
    for (const label of actions) body.append(button(label, null, true));
  }
  function select(parent, label, choices, start, fn) {
    const x = el('select');
    for (const [k, v] of choices) x.add(new Option(v, k));
    x.value = start ?? '';
    if (fn) x.onchange = () => fn(x.value);
    return row(parent, label, x);
  }
  function input(parent, label, start, min, max, digits = 0, commit) {
    const x = el('input');
    x.type = 'text';
    x.inputMode = digits ? 'decimal' : min < 0 ? 'text' : 'numeric';
    x.autocomplete = 'off';
    x.value = start;
    x.title = min + ' – ' + max;
    let last = x.value;
    x.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        x.blur();
      }
    };
    x.onchange = () => {
      const raw = R.normalize(x.value, digits, min, max);
      if (raw === null || !x.value.trim() || !Number.isFinite(Number(x.value))) {
        x.value = last;
        return;
      }
      x.value = raw;
      if (commit) commit(+raw, raw);
      last = x.value;
    };
    return row(parent, label, x);
  }
  function feed(parent) {
    const msg = note('');
    msg.setAttribute('role', 'status');
    parent.append(msg);
    return (text, bad = false) => {
      msg.classList.toggle('mx-warning', bad);
      msg.textContent = text;
    };
  }
  function toggle(parent, label, apply) {
    const field = el('input', 'mx-switch');
    field.type = 'checkbox';
    field.setAttribute('role', 'switch');
    field.onchange = () => {
      if (!ModeUI.controls.attempt(parent, () => apply(field.checked))) field.checked = !field.checked;
    };
    return row(parent, label, field);
  }
  function permanentGuide() {
    return SquadUI.guideButton('免自然退役说明',
      ['长期保护', '开启后，游戏会在每个赛季末跳过该选手的自然退役抽签。自由签约待遇、抽签顺序和剩余退役名额可能随之改变，其他选手的退役结果也可能变化。'],
      ['哪些选手本身就不会自然退役？', '游戏按选手的原始资料判断，转会不会改变资格。以下三类选手本身就不会自然退役。\n\n① 国籍标为中国（China）的选手，原始赛区不限。\n② 原始赛区为国区，且国籍栏为中国香港（Hong Kong）、中国澳门（Macau）、中国台湾（Taiwan）或空白的选手。\n③ 请神池中的所有选手。\n\n例如，韩国选手即使效力于国区战队，也不会因此自动免退役。\n\n游戏会跳过这些选手的自然退役抽签。两个开关都会自动勾选并锁定，不会改写复出记录。'],
      ['复出签约优惠', '手动开启长期保护会写入复出记录。' + Retirement.discount],
      ['仍会发生的情况', '年龄衰退、服役和合同到期离队仍按游戏规则处理。退伍归队时游戏会重写复出赛季，长期保护可能失效。'],
      ['关闭长期保护', '手动开启后再关闭，会恢复原来的复出记录。原本没有记录的选手会清除该字段。导入时已有长期保护的选手，关闭后记为上一赛季复出。若仍符合条件，先前手动勾选的单次保护也会恢复。']
    );
  }
  function seasonEndGuide(g) {
    return SquadUI.guideButton('本赛季末免退役说明',
      ['和「免自然退役」有什么区别？', '单次保护只免去该选手本赛季末的自然退役。其他选手本次的抽签结果不变，受保护选手的复出签约优惠资格也不变。',
        ['影响', '免自然退役', '本赛季末免退役'], [
          ['保护期限', '持续生效', '仅本赛季末'],
          ['其他选手', '退役结果可能改变', '本次退役结果不变'],
          ['复出记录', '写入复出记录', '保留原状'],
          ['签约优惠', '满足条件时可享受', '不新增、不取消'],
          ['转会期', '不会提前开启', '手动勾选后导出即开启']
        ]],
      ['为什么其他选手的抽签结果不变？', '长期保护会让选手跳过抽签。单次保护按原名单和原顺序抽签，保留各位置的人数保底。勾选的选手如果抽中退役，只免去他本人的这次自然退役，不会改抽另一人。'],
      ['自由签约待遇', '长期保护会写入复出记录，选手成为自由选手且本队该位置缺人时，可能享受复出签约优惠。单次保护不改复出记录，原来没有优惠资格的选手不会因此获得资格，原有资格也不会被清除。'],
      ['操作时机', '世界总决赛结束、进入当季休赛期并收到「×× 赛季结束」邮件后，在第一次点击「推进一周」开启转会期前操作。'],
      ['导出后会发生什么？', '可手动勾选多人，导出时开启转会期并结算，日期不变。两种保护都只防自然退役，年龄衰退、入伍、合同到期和特殊离队仍按游戏规则处理。选手留队可能影响后续名额、电脑战队补人和转会。'],
      ['自动保护', '选手本身不会自然退役、已开启长期保护或在当季复出时，这个开关会自动勾选并锁定，不会触发转会期结算。'],
      ['调整年龄', '想避免选手本赛季自然退役，也可在转会期开启前将年龄调至 26 岁或以下。'],
      ['本次手动选择', () => {
        const names = [...(g?.seasonProtection || [])].map(id => S.name(g.state, id));
        return names.length ? '已选 ' + names.length + ' 人 · ' + names.join('、') : '暂无手动勾选的选手。';
      }]
    );
  }
  function protections(parent, g, pl, list, changed) {
    const body = group(parent, 'mx retirement-controls');
    const p = pl && g.state.players[pl.id];
    const exempt = Retirement.isExempt(p);
    const permanent = toggle(body, '免自然退役', on => {
      Retirement.setPermanent(g, p.id, on);
      changed();
    });
    const status = note('');
    group(body, 'sq-explain').append(status, permanentGuide());
    const once = toggle(body, '本赛季末免退役', on => {
      Retirement.setOnce(g, p.id, on);
      changed();
    });
    const timing = note('');
    timing.setAttribute('role', 'status');
    group(body, 'sq-explain').append(timing, seasonEndGuide(g));
    watch(list, () => {
      permanent.checked = exempt || p?.comeback === Retirement.shield;
      const blocked = Retirement.permanentReason(p);
      permanent.disabled = exempt || (!permanent.checked && !!blocked);
      if (permanent.disabled) status.textContent = blocked;
      else if (!permanent.checked) status.textContent = '开启后无需另选单赛季保护。';
      else status.textContent = g.beforeProtect?.has(p.id) ? '关闭后恢复原有复出状态。'
        : '关闭后记为 ' + (g.state.season - 1) + ' 赛季复出，保留优惠资格。';
      const state = Retirement.onceStatus(g, p);
      once.checked = state.checked;
      once.disabled = state.disabled;
      timing.textContent = exempt ? '本赛季末无需额外结算。' : state.message;
      timing.classList.toggle('mx-warning', state.warning);
    });
  }
  function stamina(parent, g, p, list, changed) {
    const info = el('p', 'ext-stamina');
    parent.append(info);
    protections(parent, g, p, list, changed);
    if (!p) {
      info.textContent = '当前体力 / 上限　— / —';
      return;
    }
    watch(list, () => {
      const a = S.stats(g, p);
      info.textContent = '当前体力 / 上限　' + dec(a.health) + ' / ' + a.stamina;
    });
  }
  function mastery(parent, g, p, list) {
    const ids = p ? HeroRules.ranked(g, p) : [];
    const { body, tag } = fold(parent, g, 'mastery', '熟练度换算', g ? '' : '未导入', !g);
    if (g && !ids.length) tag.textContent = p ? '暂无英雄' : '暂无选手';
    const pick = select(
      body,
      '预览英雄',
      ids.length ? ids.map((h) => [h, HERO_CATALOG[h]?.name || h]) : [['', '—']],
      ids[0],
      ids.length ? refresh : null
    );
    const train = value(body, '训练成长上限', '—'),
      story = value(body, '剧情正向上限', '—'),
      match = value(body, '比赛用值', '—');
    if (!ids.length) {
      pick.disabled = true;
      return;
    }
    function refresh() {
      const x = S.mastery(g, p, pick.value);
      tag.textContent = (HERO_CATALOG[pick.value]?.name || pick.value) + ' · ' + dec(x.v) + ' → ' + dec(x.match);
      train.textContent = dec(x.train) + (x.top ? ' · 前四' : ' · 本周非前四');
      story.textContent = dec(x.story);
      match.textContent = dec(x.match) + '（赛区 ' + signed(x.region) + '，状态 ' + signed(x.edge) + '）';
    }
    watch(list, refresh);
    body.append(note('非休息训练只提升前四，已有高值不会因此下调。比赛修正不写回。'));
  }
  function basic(parent, g, changed, list) {
    const area = group(parent, 'ext-grid mx');
    if (!g) {
      preview(area, 'size', { picks: ['正式名额'], values: ['临时借调', '服役中'] });
      preview(area, 'team', {
        picks: ['队名预设'],
        inputs: ['战队名称', '战队简称'],
        values: ['队徽与主色'],
        actions: ['应用战队信息']
      });
      preview(area, 'lineup', { picks: ['重装', '输出', '支援', '默认打法'], actions: ['应用首发与打法'] });
      preview(area, 'pairs', { values: ['当前首发', '两两关系', '十组小计'] });
      preview(area, 'pledges', { values: ['承诺对象', '剩余次数', '违约影响'] });
      preview(area, 'mail', { values: ['资金', '战术点', '物资入库 / 溢出'] });
      return;
    }
    const s = g.state;
    const size = panel(area, 'size'),
      used = S.occupied(g);
    size.tag.textContent = used + ' / ' + S.capacity(g);
    const cap = select(
      size.body,
      '正式名额',
      [8, 9, 10, 11, 12].map((n) => [n, n + ' 人']),
      S.capacity(g),
      (v) => {
        try {
          S.setCapacity(g, +v);
          size.tag.textContent = used + ' / ' + v;
          hint('已设置为 ' + v + ' 人。');
          changed();
        } catch (e) {
          cap.value = S.capacity(g);
          hint(e.message, true);
        }
      }
    );
    const hint = feed(size.body);
    const incoming = Object.values(s.players).filter((x) => x.service?.club === g.teamId);
    size.body.append(
      note(
        '临时借调 ' +
          (g.roster.length - used) +
          ' 人，服役中 ' +
          incoming.length +
          ' 人。均不占正式名额。服役期满可超额归队，请预留位置。'
      )
    );
    if (incoming.length)
      size.body.append(note(incoming.map((x) => S.name(s, x.id) + ' ' + x.service.until).join('、')));
    team(area, g, changed);
    lineup(area, g, changed, list);
    const pledges = s.story?.pledges || [];
    const pledge = panel(area, 'pledges', pledges.length + ' 项');
    for (const a of pledges) {
      const pl = s.players[a.who];
      value(pledge.body, S.name(s, a.who), '剩 ' + a.left + ' 次 · 第 ' + a.made + ' 周作出');
      pledge.body.append(
        note(
          (pl?.out ? '缺阵中，暂不扣次数。' : '') +
            '第 ' +
            (a.made + 8) +
            ' 周起可能清除。违约基础影响为士气 −6、续约意向 −5' +
            (a.other ? '，与 ' + S.name(s, a.other) + ' 仍同队时关系 −5' : '') +
            '。'
        )
      );
    }
    if (!pledges.length)
      pledge.body.append(note('当前没有剧情出场承诺。合同角色承诺请在「进阶修改 → 选手合同」查看。'));
    const mail = panel(area, 'mail');
    const cash = value(mail.body, '资金', ''),
      tp = value(mail.body, '战术点', '');
    const labels = R.items.map(([id, n]) => [id, value(mail.body, n, '')]);
    mail.body.append(note('每件超量物资折为 2 战术点。这里只预览，不领取附件。'));
    watch(list, () => {
      const x = S.mail(g);
      mail.tag.textContent = x.count + ' 封 · 溢出 ' + x.over + ' 件';
      cash.textContent = money(x.cash);
      tp.textContent = x.tp + 2 * x.over + '（含折算 ' + 2 * x.over + '）';
      for (const [id, node] of labels) node.textContent = '入库 ' + x.items[id].fit + ' · 溢出 ' + x.items[id].lost;
    });
  }
  function team(area, g, changed) {
    const t = g.team,
      K = CareerSetup;
    const { body, tag } = panel(area, 'team', g.clubName);
    const pre = select(
      body,
      '队名预设',
      [['', '自定义'], ...K.presetChoices],
      K.isPreset(t.name, t.short) ? t.name : ''
    );
    const text = (label, start, len) => {
      const x = el('input');
      x.type = 'text';
      x.maxLength = len;
      x.value = start || '';
      return row(body, label, x);
    };
    const name = text('战队名称', t.name, 16),
      short = text('战队简称', t.short, 6);
    const toy = typeof ToyInputSafety !== 'undefined';
    const warning = note('', true);
    K.renderNameWarning(warning, toy ? '应用时会将自定义队名和简称提交给 B 站检测。' : '');
    warning.setAttribute('role','status');
    warning.hidden = !!pre.value;
    body.append(warning);
    function syncPreset() {
      const n = name.value.trim(), abbr = short.value.trim().toUpperCase();
      pre.value = K.isPreset(n, abbr) ? n : '';
      warning.hidden = !!pre.value;
    }
    pre.onchange = () => {
      if (pre.value) {
        name.value = pre.value;
        short.value = K.presets[pre.value];
      }
      warning.hidden = !!pre.value;
    };
    name.oninput = short.oninput = syncPreset;
    const emblem = select(
      body,
      '队徽图案',
      Object.entries(K.emblems).map(([k, [n, i]]) => [k, i + ' ' + n]),
      t.emblem || 'wolf'
    );
    const shape = select(body, '徽章外形', Object.entries(K.shapes), t.crestShape || 'shield');
    const color = el('input');
    color.type = 'color';
    color.value = t.color || '#ff9c1a';
    row(body, '战队主色', color);
    body.append(note('只更新本队和存档摘要，保留原赛区和历史文字。'));
    const submit = button('应用战队信息', async () => {
      const info = {
        name: name.value.trim(),
        short: short.value.trim().toUpperCase(),
        shape: shape.value,
        emblem: emblem.value,
        color: color.value
      };
      submit.disabled = true;
      try {
        if (toy && !K.isPreset(info.name, info.short)) {
          msg('正在检测队名和简称…');
          await ToyInputSafety.checkTeam(info.name, info.short);
        }
        if (!body.isConnected) return;
        S.identity(g, info);
        tag.textContent = name.value = info.name;
        short.value = info.short;
        syncPreset();
        changed();
        msg('已应用，请导出存档。');
        const meta = document.querySelector('#screen .meta strong');
        if (meta) meta.textContent = info.name;
      } catch (e) {
        msg(e.message, true);
      } finally {
        submit.disabled = false;
      }
    });
    body.append(submit);
    const msg = feed(body);
  }
  function lineup(area, g, changed, list) {
    const s = g.state,
      units = ['tank', 'dps', 'dps', 'support', 'support'];
    const { body, tag } = panel(area, 'lineup');
    const picks = units.map((role, i) => {
      const pool = g.roster.filter((x) => x.role === role);
      const prior = (s.club.lineup || []).filter((id) => s.players[id]?.role === role);
      const index = units.slice(0, i).filter((r) => r === role).length;
      return select(
        body,
        R.roles[role] + ' ' + (index + 1),
        [['', '请选择'], ...pool.map((p) => [p.id, p.name + (s.players[p.id].out ? ' · 缺阵' : '')])],
        prior[index]
      );
    });
    const tactic = select(
      body,
      '默认打法',
      [
        ['dive', '强开突进'],
        ['brawl', '阵地推进'],
        ['poke', '远程消耗']
      ],
      g.team.tactic || 'dive'
    );
    body.append(note('只更新默认阵容，不改已锁定选择、历史小局和阵容换血基准。'));
    const commit = button('应用首发与打法', () => {
      try {
        S.setLineup(
          g,
          picks.map((x) => x.value),
          tactic.value
        );
        changed();
        msg('已应用，请导出存档。');
      } catch (e) {
        msg(e.message, true);
      }
    });
    body.append(commit);
    const msg = feed(body);
    const rel = panel(area, 'pairs');
    const active = el('p', 'ext-names');
    rel.body.append(active);
    const table = group(rel.body, 'ext-pairs');
    rel.body.append(
      note('仅汇总两两关系。特殊组合加成无法从当前存档完整确认，不计入小计。游戏合计限制在 −10 至 +10。')
    );
    watch(list, () => {
      const ids = [...new Set(s.club.lineup || [])].filter((id) => g.roster.some((p) => p.id === id)).slice(0, 5);
      tag.textContent = ids.length + ' / 5 人';
      active.textContent = ids.map((id) => S.name(s, id)).join(' · ');
      table.replaceChildren();
      let sum = 0;
      if (ids.length < 5) {
        rel.tag.textContent = '首发未齐';
        return;
      }
      for (let i = 0; i < 4; i++)
        for (let j = i + 1; j < 5; j++) {
          const a = ids[i],
            b = ids[j],
            n = Squad.relation(g, a, b),
            t = Squad.tier(n);
          sum += t.synergy;
          value(table, S.name(s, a) + ' × ' + S.name(s, b), t.name + ' ' + dec(n) + ' · ' + signed(t.synergy));
        }
      rel.tag.textContent = '十组小计 ' + signed(sum);
    });
  }
  function advanced(parent, g, pl, changed, list, render) {
    const area = group(parent, 'ext-grid mx');
    if (pl) status(area, g, pl, changed, render);
    else
      preview(
        area,
        'status',
        {
          inputs: ['状态加减值', '剩余系列赛'],
          values: ['出场状态'],
          actions: ['应用状态', '解除缺阵']
        },
        g ? '暂无选手' : '未导入'
      );
    if (!g) {
      preview(area, 'staff', { inputs: ['能力评分', '年薪（万）'], values: ['训练成长', '比赛默契'] });
      preview(area, 'service', { inputs: ['入伍年份'], values: ['服役记录', '归队日期'], actions: ['标记已服役'] });
      preview(area, 'risk', { values: ['已确认奖金 / 实收', '可能离队', '预计可重签周'] });
      return;
    }
    staff(area, g, changed, list);
    service(area, g, changed, render);
    risk(area, g, list);
  }
  function status(area, g, pl, changed, render) {
    const s = g.state,
      p = s.players[pl.id],
      id = p.id,
      e = p.edge,
      out = p.out;
    const { body } = panel(area, 'status', pl.name);
    const score = input(body, '状态加减值', e?.value ?? 0, -99, 99),
      matches = input(body, '剩余系列赛', e?.matches ?? 1, 1, 99);
    const hint = note('');
    const update = () =>
      (hint.textContent =
        '状态自第 ' +
        (e?.week ?? s.week) +
        ' 周起，未出赛时最早第 ' +
        ((e?.week ?? s.week) + 3 * +matches.value) +
        ' 周清除。保存调整后从本周重新计时。');
    update();
    matches.addEventListener('change', update);
    body.append(
      hint,
      button('应用状态', () => {
        S.put(
          g,
          pp(id, 'edge'),
          +score.value ? { ...e, value: +score.value, matches: +matches.value, week: s.week } : undefined
        );
        changed();
        render();
      })
    );
    if (e)
      body.append(
        button('清除状态', () => {
          S.put(g, pp(id, 'edge'), undefined);
          changed();
          render();
        })
      );
    const covering = g.roster.filter((x) => s.players[x.id].contract?.temp?.for === id);
    if (out) {
      value(body, '缺阵 · ' + out.reason, '余 ' + (out.matches ?? 1) + ' 场');
      body.append(note('缺阵状态 −8，未出赛时最早第 ' + (out.week + 2 * (out.matches ?? 1)) + ' 周清除。'));
      const warning = covering.length
        ? '临时借调的 ' + covering.map((x) => x.name).join('、') + ' 将由游戏在后续检查时退回，请核对首发。'
        : '不会补写过去的出场记录。';
      body.append(
        note(warning),
        button('解除缺阵', () =>
          confirmAction('解除 ' + pl.name + ' 的缺阵？', warning, '确认解除', () => {
            S.put(g, pp(id, 'out'), undefined);
            changed();
            render();
          })
        )
      );
    } else value(body, '出场状态', '未缺阵');
  }
  function staff(area, g, changed, list) {
    const people = Object.values(g.state.staff || {}).filter(
      (x) => x.teamId === g.teamId && ['coach', 'analyst'].includes(x.role)
    );
    const { body, tag } = panel(area, 'staff', people.length + ' 人');
    if (!people.length) {
      body.append(note('本队暂无主教练或分析师。'));
      return;
    }
    const gain = value(body, '训练成长', ''),
      prep = value(body, '比赛默契', '');
    body.append(note('同职位只取最高评分。主教练 90、分析师 82 达到基础效果上限。'));
    for (const p of people) {
      const meta = CareerSetup.info().staff[p.id] || {};
      body.append(
        el('h4', '', (meta.handle || p.handle || p.id) + ' · ' + (p.role === 'coach' ? '主教练' : '分析师'))
      );
      for (const [key, label, min, max] of [
        ['rating', '能力评分', 1, 99],
        ['salary', '年薪（万）', 0, 9999]
      ]) {
        const path = ['state', 'staff', p.id, key];
        input(body, label, g.number(path), min, max, 0, (n, v) => {
          g.setNumber(path, v);
          changed();
        });
      }
      if (meta.rating != null || meta.salary != null || p.own)
        body.append(
          note(
            '资料同步时可能重置为 ' +
              (meta.rating ?? p.own?.rating ?? '默认') +
              ' 分、年薪 ' +
              (meta.salary ?? p.own?.salary ?? '默认') +
              ' 万。',
            true
          )
        );
    }
    watch(list, () => {
      const top = (role) =>
        Math.max(
          50,
          ...people.filter((x) => x.role === role).map((x) => +g.number(['state', 'staff', x.id, 'rating']))
        );
      gain.textContent = '×' + Math.min(1.4, Math.max(0.85, 1 + (top('coach') - 60) / 75)).toFixed(2);
      prep.textContent = '+' + Math.min(10, Math.max(0, (top('analyst') - 52) / 3)).toFixed(1);
    });
  }
  function service(area, g, changed, render) {
    const s = g.state;
    const { body } = panel(area, 'service', '本队');
    const returning = Object.values(s.players).filter((p) => p.service?.club === g.teamId);
    for (const p of returning) value(body, S.name(s, p.id) + ' · 服役中', p.service.until + ' 归队');
    body.append(note('只调整尚未入伍的选手。删除通知可能被游戏重建，已服役标记会改变履历。'));
    const due = g.roster.filter((x) => {
      const p = s.players[x.id];
      return (
        !p.service &&
        !p.contract?.temp &&
        (p.callUp ||
          p.served ||
          (CareerSetup.info().service.includes(x.id) && !CareerSetup.lastDeal(p) && !p.retired))
      );
    });
    if (!due.length) body.append(note('目前没有待入伍或已服役的在队选手。'));
    for (const { id, name } of due) {
      const p = s.players[id],
        path = pp(id, 'callUp'),
        first = JSON.parse(g.doc.original(path) ?? 'null');
      body.append(el('h4', '', name));
      if (!p.served) {
        if (!p.callUp) value(body, '入伍通知', '尚未排定');
        else
          input(body, '入伍年份', p.callUp, Math.max(s.season + 1, first || 0), 9999, 0, (n) => {
            S.put(g, path, n);
            changed();
          });
        body.append(
          button('标记已服役', () =>
            confirmAction(
              '将 ' + name + ' 标记为已服役？',
              '同时移除入伍年份。不会改变其他选手或历史邮件。',
              '确认标记',
              () => {
                S.put(g, pp(id, 'served'), true);
                S.put(g, path, undefined);
                changed();
                render();
              }
            )
          )
        );
      } else {
        value(body, '服役记录', '已服役');
        if (!JSON.parse(g.doc.original(pp(id, 'served')) ?? 'false'))
          body.append(
            button('撤销本次标记', () => {
              S.put(g, pp(id, 'served'), JSON.parse(g.doc.original(pp(id, 'served')) ?? 'null') ?? undefined);
              S.put(g, path, first ?? undefined);
              changed();
              render();
            })
          );
      }
    }
  }
  function risk(area, g, list) {
    const { body, tag } = panel(area, 'risk');
    watch(list, () => {
      body.replaceChildren();
      const { bets, stages, share } = S.risks(g);
      tag.textContent = bets.length + ' 人 · 分成 ' + Math.round(share * 100) + '%';
      if (!bets.length) {
        body.append(note('目前没有对赌合同。'));
        return;
      }
      if (!stages.length) body.append(note('暂无已排定且尚未结算的赛段。'));
      for (const t of stages) {
        body.append(el('h4', '', '第 ' + t.stage + ' 赛段 · ' + (t.first || '首日未知')));
        value(body, '已确认奖金 / 实收', money(t.prize) + ' / ' + money(t.club));
        body.append(
          note(
            t.risk.length
              ? '若以零奖金结算，可能离队：' +
                  t.risk.map((p) => S.name(g.state, p.id)).join('、') +
                  (t.week ? '。按现有末场日期估算，第 ' + (t.week + 8) + ' 周可重签。' : '。重签周待赛程确认。')
              : '按已知赛程暂无风险。',
            !!t.risk.length
          )
        );
      }
      body.append(note('以赛段首日前生效的合同为准。赛程增补会推迟结算，实际禁谈期为离队后 8 周。'));
    });
  }
  function sponsorTerms(row, g, d, changed, redraw) {
    const s = g.state,
      progress = Sponsor.progress(s, d),
      r = d.rider;
    const body = group(row, 'deal-terms mx ext-body');
    const left = Math.max(0, progress.target - progress.count);
    const status =
      { open: '待答复', taken: '进行中', met: '已完成', missed: '未达成', declined: '已婉拒' }[r?.state] || '暂无';
    const had = Array.isArray(d.had) ? d.had.map((id) => s.events[id]?.short || id).join('、') || '无' : '未知';
    value(body, '赛季目标 · ' + C.goalText(d), progress.count + ' / ' + progress.target + ' · 剩余 ' + left);
    body.append(note('签约日 ' + (d.signed || '未记录') + ' · 签约时已有资格 ' + had));
    if (progress.warning) body.append(note(progress.warning, true));
    if (progress.matches.length) {
      const detail = el('details', 'mx-help');
      detail.append(el('summary', '', '计入成绩 · ' + progress.count));
      for (const m of progress.matches)
        detail.append(
          note(
            [
              m.date,
              m.short || s.events[m.eventId]?.short || m.name || m.id,
              m.eventId
                ? (m.teams || [])
                    .filter((i) => i !== g.teamId)
                    .map((i) => s.teams[i]?.name || i)
                    .join('、')
                : ''
            ]
              .filter(Boolean)
              .join(' · ')
          )
        );
      body.append(detail);
    }
    value(body, '追加条款', status + ' · 本季已提出 ' + (d.riders || 0) + ' / 2');
    if (r) {
      const open = r.state === 'open',
        taken = r.state === 'taken',
        expired = s.week > r.endWeek || (open && s.week > r.offerBy);
      const editable = (open || taken) && !expired;
      const won = r.from ? Sponsor.wins(s, r.from).length : 0;
      value(body, '答复截止', r.offerBy ? '第 ' + r.offerBy + ' 周' : '未记录');
      value(body, '胜场起算', r.from ? r.from + ' 之后' : open ? '接受次日开始' : '未接受');
      value(body, '任务截止', '第 ' + r.endWeek + ' 周');
      value(body, '目标 / 奖金', r.need + ' 胜 / ' + money(r.bonus));
      if (taken || open) value(body, '还需赢得', Math.max(0, r.need - won) + ' 个系列赛');
      body.append(note('完成后奖金寄至收件箱，好感 +6。接受后失败 −8，婉拒或未答复不扣分。'));
      if (expired && (open || taken)) body.append(note('期限已过，请回游戏结算。', true));
      if (editable) {
        const need = input(body, '目标场数', r.need, 1, 999),
          bonus = input(body, '奖金（万）', r.bonus, 0, 99999);
        const answer = open ? input(body, '答复截止周', r.offerBy, s.week, s.week + 999) : null;
        const end = input(body, '任务截止周', r.endWeek, s.week, s.week + 999);
        body.append(
          button('保存追加条款', () => {
            try {
              Sponsor.revise(g, d, {
                need: +need.value,
                bonus: +bonus.value,
                offerBy: +answer?.value,
                endWeek: +end.value
              });
              changed();
              redraw();
            } catch (e) {
              err(e.message, true);
            }
          })
        );
        body.append(note('只更新任务，不改已寄出的邮件。接受、完成判定及奖励发放均在游戏中进行。'));
      }
    }
    const reason = Sponsor.reason(s, d);
    if (reason) {
      if (!['open', 'taken'].includes(r?.state)) body.append(note(reason));
    } else {
      const need = +g.number(['state', 'teams', g.teamId, 'reputation']) < 50 ? 2 : 3;
      const summary =
        '第 ' +
        (s.week + 3) +
        ' 周前答复，第 ' +
        (s.week + 6) +
        ' 周前赢 ' +
        need +
        ' 个系列赛，奖金 ' +
        Math.round(d.weekly * 6) +
        ' 万。将占用本季一次机会并写入一封待答复通知。';
      body.append(
        note(summary),
        button('生成追加条款', () =>
          confirmAction('让' + d.name + '提出任务？', summary, '确认生成', () => {
            try {
              Sponsor.generate(g, d);
              changed();
              redraw();
            } catch (e) {
              err(e.message, true);
            }
          })
        )
      );
    }
    const err = feed(body);
  }
  function sponsorBrands(container, g, changed) {
    if (!g) {
      preview(container, 'brands', {
        picks: ['品牌'],
        inputs: ['品牌好感', '报价冷却赛季数'],
        actions: ['保存品牌关系']
      });
      return;
    }
    const s = g.state,
      deals = C.active(g);
    const { body } = panel(container, 'brands', C.catalog.length + ' 家');
    const id = g.brandChoice || C.brandOf(deals[0] || {})?.id || C.catalog[0].id;
    const choice = select(
      body,
      '品牌',
      C.catalog.map((b) => [b.id, b.name]),
      id,
      (v) => {
        g.brandChoice = v;
        draw();
      }
    );
    const target = group(body, 'ext-brand');
    function draw() {
      target.replaceChildren();
      const b = choice.value,
        data = C.relation(g, b);
      const fav = input(target, '品牌好感', data.fav ?? 50, 0, 100, 0, preview);
      const seasons = input(
        target,
        '报价冷却赛季数',
        Sponsor.remainingCooldown(s.season, data.cool),
        0,
        Sponsor.cooldownLimit,
        0,
        (count) => {
          try {
            // Commit this field on change so a direct export includes it, without saving a draft favour value.
            Sponsor.brand(g, b, C.relation(g, b).fav ?? 50, count);
            changed();
            err('');
          } catch (e) {
            seasons.value = Sponsor.remainingCooldown(s.season, C.relation(g, b).cool);
            err(e.message, true);
          }
        }
      );
      const timing = note(''),
        line = note('');
      function preview() {
        const n = +fav.value,
          count = +seasons.value,
          blocked = count > 0;
        try {
          const resume = Sponsor.resumeSeason(s.season, count);
          timing.textContent = blocked
            ? '从本赛季起暂停报价 ' + count + ' 个赛季，' + resume + ' 赛季恢复报价资格。'
            : '本赛季（' + resume + '）无报价冷却。';
        } catch (e) {
          timing.textContent = e.message;
        }
        line.textContent =
          '好感对周费吸引力加成 ' +
          (n >= 85 ? '+0.12' : n >= 65 ? '+0.08' : '0') +
          '。' +
          (n >= 60 && data.last === s.season - 1 && data.slot && !blocked
            ? '符合原位置优先续约的好感及年份条件。'
            : '优先续约需上季同位置合作、好感至少 60 且无冷却。');
      }
      seasons.oninput = preview;
      seasons.addEventListener('change', preview);
      preview();
      target.append(
        timing,
        note('填 0 取消冷却，填 1 仅暂停本赛季。最多 9999 个赛季。'),
        line,
        note('已签周费不随好感改写。')
      );
      target.append(
        button('保存品牌关系', () => {
          try {
            const count = +seasons.value;
            const current = Sponsor.remainingCooldown(s.season, C.relation(g, b).cool);
            Sponsor.brand(g, b, +fav.value, count === current ? undefined : count);
            changed();
            err('已保存，后续报价将使用新关系。');
          } catch (e) {
            err(e.message, true);
          }
        })
      );
      const err = feed(target);
    }
    draw();
  }
  return {
    basic,
    advanced,
    stamina,
    toggle,
    mastery,
    sponsorTerms,
    sponsorBrands,
    fold,
    previewFields,
    select,
    input,
    money,
    dec,
    feed
  };
})();
