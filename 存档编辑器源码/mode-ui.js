const ModeUI = (() => {
  'use strict';
  const R = ModeRules;
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const note = (t, warn = false) => el('p', warn ? 'mx-note mx-warning' : 'mx-note', t);
  // Disclosure state belongs to the UI, never to a save or draft.
  const initiallyOpen = new Set([
    'money', 'maps', 'team', 'base', 'relations', 'tenure',
    'attributes', 'life'
  ]);
  const panelState = new Map();
  function resetPanels() {
    panelState.clear();
  }
  function panel(key, cls, title, headingClass = '', state = panelState) {
    const card = el('details', cls + ' editor-module');
    const head = el('summary', headingClass);
    head.append(el('h3', '', title));
    card.append(head);
    card.dataset.module = key;
    card.open = state.get(key) ?? initiallyOpen.has(key);
    card.ontoggle = () => {
      if (card.isConnected) state.set(key, card.open);
    };
    return card;
  }
  function contractBox(parent, title, badge) {
    return foldingBox(parent, 'contract-' + title, title, badge);
  }
  function foldingBox(parent, key, title, badge, state) {
    const card = panel(key, 'mx-box', title, 'mx-head', state);
    if (badge) card.firstElementChild.append(el('span', 'mx-badge', badge));
    parent.append(card);
    return card;
  }
  function box(parent, title, badge) {
    const card = el('section', 'mx-box'),
      head = el('div', 'mx-head');
    head.append(el('h3', '', title));
    if (badge) head.append(el('span', 'mx-badge', badge));
    card.append(head);
    parent.append(card);
    return card;
  }
  function group(parent, cls = 'mx-grid') {
    const child = el('div', cls);
    parent.append(child);
    return child;
  }
  function row(parent, label, control) {
    const interactive = control.matches('input,select');
    const item = el(interactive ? 'label' : 'div', 'mx-row');
    if (interactive && !control.hasAttribute('aria-label')) control.setAttribute('aria-label', label);
    item.append(el('span', '', label), control);
    parent.append(item);
    return control;
  }
  const value = (parent, label, text) => row(parent, label, el('strong', 'mx-value', text));
  const button = (label, fn, disabled = false) => {
    const b = el('button', 'mx-button', label);
    b.type = 'button';
    b.onclick = fn;
    b.disabled = disabled;
    return b;
  };
  function select(parent, label, list, current, fn) {
    const pick = el('select');
    for (const [key, text] of list) pick.add(new Option(text, key));
    pick.value = current ?? '';
    if (fn) pick.onchange = () => fn(pick.value);
    return row(parent, label, pick);
  }
  function number(parent, label, initial, min, max, update) {
    const field = el('input');
    field.type = 'text';
    field.inputMode = 'numeric';
    field.autocomplete = 'off';
    field.value = String(initial);
    field.setAttribute('aria-label', label);
    field.title = min + '–' + max + ' 的整数';
    let last = field.value;
    field.oninput = () => {
      if (field.value === '') return;
      if (!/^\d+$/.test(field.value)) {
        field.value = last;
        return;
      }
      const n = Math.min(max, Math.max(min, Number(field.value)));
      field.value = String(n);
      if (update(n) !== false) last = field.value;
      else field.value = last;
    };
    field.onblur = () => (field.value = last);
    field.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        field.blur();
      }
    };
    return row(parent, label, field);
  }
  function remind(parent, key, text) {
    const d = el('details', 'mx-help');
    d.open = true;
    d.dataset.rule = key;
    d.append(el('summary', '', '判定提醒'), note(text));
    parent.append(d);
  }
  function drawKeep(root, fn) {
    const closed = [...root.querySelectorAll('details[data-rule]:not([open])')].map((el) => el.dataset.rule);
    const focus = document.activeElement;
    const active = root.contains(focus) ? focus.getAttribute('aria-label') : null;
    root.replaceChildren();
    fn();
    for (const d of root.querySelectorAll('details[data-rule]'))
      if (closed.includes(d.dataset.rule)) d.open = false;
    if (active)
      [...root.querySelectorAll('[aria-label]')]
        .find((x) => x.getAttribute('aria-label') === active)
        ?.focus({ preventScroll: true });
  }
  function confirmAction(title, text, yes, apply) {
    const dialog = el('dialog', 'mx-confirm');
    const actions = el('div', 'mx-actions');
    const cancel = button('取消', () => dialog.close());
    cancel.autofocus = true;
    actions.append(
      cancel,
      button(yes, () => {
        dialog.close();
        apply();
      })
    );
    dialog.append(el('h3', '', title), note(text), actions);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  function attempt(parent, fn) {
    parent.querySelector('.mx-error')?.remove();
    try {
      fn();
      return true;
    } catch (e) {
      const msg = el('p', 'mx-error', e.message || '请检查修改内容。');
      msg.role = 'alert';
      const head = parent.querySelector(':scope > summary');
      if (head) head.after(msg);
      else parent.prepend(msg);
      msg.scrollIntoView({ block: 'nearest' });
      return false;
    }
  }
  function careerFields(parent, d, commit, state = null) {
    const c = d.current;
    const stars = number(parent, '累计队徽星', d.stars, 0, 99, (n) => {
      d.stars = n;
      title.textContent = R.title(n);
      return commit();
    });
    stars.placeholder = '0–99';
    const title = value(parent, '经理称号', R.title(d.stars));
    const defend = R.canDefend(state);
    const choices = Object.entries(R.goals).filter(([key]) => key !== 'defend' || defend);
    const main = select(parent, '赛季主要目标', choices, c.main, (v) => {
      c.main = v;
      if (commit() !== false) main.querySelector('option[hidden]')?.remove();
    });
    // Keep a saved title defence visible without making it a new choice on incomplete histories.
    if (!defend && c.main === 'defend') {
      const original = new Option(R.goals.defend, 'defend');
      original.disabled = original.hidden = true;
      main.add(original);
      main.value = c.main;
    }
    select(
      parent,
      '赛季奖励难度',
      R.levels.map((x, i) => [i, x]),
      c.level,
      (v) => {
        c.level = Number(v);
        commit();
      }
    );
  }
  function chooseClause(parent, keys, c, choose, disabled) {
    const opts = [['', '无'], ...keys.map((k) => [k, R.clauses[k]])];
    const pick = select(parent, '加码条款', opts, c.clause, choose);
    if (c.clause && !keys.includes(c.clause)) {
      pick.add(new Option('原档 · ' + (R.clauses[c.clause] || '未知条款'), c.clause));
      pick.lastChild.disabled = true;
      pick.value = c.clause;
    }
    if (disabled) for (const opt of pick.options) if (opt.value === 'rotate') opt.disabled = true;
    return pick;
  }
  function perkFields(parent, r, change) {
    const levels = group(parent, 'mx-perks');
    for (const [key, [label, max, desc, unit, suffix]] of Object.entries(R.perks)) {
      const n = r.perks?.[key] || 0;
      const line = group(levels, 'mx-perk'),
        info = group(line, 'mx-info'),
        bar = group(line, 'mx-counter');
      info.append(el('b', '', label), el('small', '', desc + ' ' + (unit > 0 ? '+' : '') + unit * n + suffix));
      for (const sign of [-1, 1]) {
        const btn = button(sign === 1 ? '＋' : '−', () => change(key, n + sign), sign === 1 ? n >= max : n <= 0);
        btn.setAttribute('aria-label', label + (sign === 1 ? '升级' : '降级'));
        if (sign === 1) bar.append(el('strong', '', n + ' / ' + max));
        bar.append(btn);
      }
    }
  }
  function seasonTarget(parent, r) {
    value(parent, r.over ? '对应目标' : '本赛季目标', R.target(r));
  }
  function challengeFields(parent, r, change) {
    const messages = {
      broke: '启动资金减半。只按开局档位与金主人脉补差，赛季中的收支保留。',
      local: '限制新签外援，已有外援可以保留和续约。当前版本只有国服存在外援限制。',
      board: '赛季目标提前一档。'
    };
    for (const [key, [name, pct]] of Object.entries(R.challenges)) {
      const check = el('input', 'mx-switch');
      check.type = 'checkbox';
      check.setAttribute('role', 'switch');
      check.checked = !!r.challenges?.includes(key);
      check.onchange = () => {
        if (change(key, check.checked) === false) check.checked = !check.checked;
      };
      row(parent, name + '  +' + pct + '%', check);
      parent.append(note(messages[key]));
    }
    value(parent, '传承点加成', '+' + R.percent(r) + '%');
    seasonTarget(parent, r);
    parent.append(note('游戏按生成结算结果时启用的词条计算奖励。结算后再改词条，不会重算当期结果。'));
  }
  function toggle(r, key, on) {
    const set = new Set(r.challenges || []);
    if (on) set.add(key);
    else set.delete(key);
    r.challenges = [...set];
  }
  function carryPicker(parent, s, current, apply, locked = false) {
    const search = el('input'),
      selectBox = el('select'),
      preview = note('');
    search.type = 'search';
    search.placeholder = '输入选手名、ID 或战队';
    search.onkeydown = (e) => {
      if (e.key === 'Enter') e.preventDefault();
    };
    const fields = el('div', 'mx-carry-fields');
    fields.setAttribute('role', 'group');
    fields.setAttribute('aria-label', '选择老部下');
    search.setAttribute('aria-label', '搜索老部下');
    selectBox.setAttribute('aria-label', '老部下选手');
    fields.append(search, selectBox);
    row(parent, '选择老部下', fields);
    const list = Object.entries(s.players)
      .filter(([id, p]) => R.eligible(p, id) && p.teamId !== s.club.teamId)
      .map(([id, p]) => [
        id,
        R.nameOf(s, id) +
          ' · ' +
          (EditorModel.roles[p.role] || '其他') +
          ' · ' +
          (s.teams[p.teamId]?.name || '自由选手')
      ])
      .sort((a, b) => a[1].localeCompare(b[1], 'zh-CN', { numeric: true }));
    const sign = button(
      '补签老部下',
      () => {
        const id = selectBox.value;
        confirmAction(
          '补签 ' + R.nameOf(s, id) + '？',
          preview.textContent + ' 将离开原队，原合同由新合同取代。本任仅能补签一人。',
          '确认补签',
          () => apply(id)
        );
      },
      true
    );
    function describe() {
      const p = s.players[selectBox.value];
      preview.textContent = p
        ? '免转会费 · 年薪 ' +
          R.nextContract(s, p).salary +
          ' 万 · ' +
          (s.season + 1) +
          ' 赛季到期 · 士气 ' +
          +p.morale.toFixed(2) +
          ' → ' +
          +R.morale(p.morale).toFixed(2)
        : '';
      sign.disabled = !p || locked;
    }
    function filter() {
      const q = search.value.toLowerCase().trim();
      const hits = list.filter(([id, label]) => id === current || (label + ' ' + id).toLowerCase().includes(q));
      selectBox.replaceChildren(
        new Option(locked ? '请先腾出名单位置' : current ? '不携带' : '请选择（' + hits.length + ' 人）', '')
      );
      for (const [id, label] of hits) selectBox.add(new Option(label, id));
      selectBox.value = current || '';
      describe();
    }
    selectBox.onchange = () => {
      describe();
      if (!gated) {
        current = selectBox.value;
        apply(current || null);
        selectBox.options[0].text = '不携带';
      }
    };
    const gated = parent.dataset.sign === 'mid';
    search.oninput = filter;
    filter();
    parent.append(preview);
    if (gated) parent.append(sign);
  }
  function openingFive(parent, state, ids, five) {
    const section = group(parent, 'mx-rotation');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', '换血基准');
    section.append(el('strong', '', '换血基准'));
    const fields = group(section, 'mx-baselines');
    const selects = [];
    const sync = () => selects.forEach((pick, i) => { pick.value = five[i]; });
    five.forEach((id, i) => {
      const label = el('label', '', '基准选手 ' + (i + 1));
      const pick = el('select');
      pick.setAttribute('aria-label', '基准选手 ' + (i + 1));
      for (const player of ids) {
        const role = EditorModel.roles[state.players[player].role];
        pick.add(new Option(R.nameOf(state, player) + ' · ' + role, player));
      }
      pick.value = id;
      pick.onchange = () => {
        // Swapping two occupied slots keeps all five distinct, even with exactly five signed.
        const next = pick.value;
        const other = five.indexOf(next);
        if (other !== -1) five[other] = five[i];
        five[i] = next;
        sync();
      };
      selects.push(pick);
      label.append(pick);
      fields.append(label);
    });
  }
  function setup(parent, { getState, getSeed, getSigned, getSalary, onRoster }) {
    const config = {
      mode: 'career',
      stars: 0,
      level: 0,
      main: 'promote',
      clause: null,
      five: null,
      run: { generation: 1, perks: {}, seasons: 0, carried: null, over: null, challenges: [], span: 5 }
    };
    const r = config.run;
    const board = group(parent, 'mx-setup');
    // Keep open sections during edits, but start collapsed when changing opening mode.
    const setupPanels = new Map();
    let preview;
    // Update only the two amounts while the salary field is being edited.
    function salaryChanged() {
      if (!preview) return;
      const total = R.openingPayroll(getSigned(), getSalary);
      preview.total.textContent = total === null ? '—' : total + ' 万';
      preview.cap.textContent = total === null ? '—' : R.defaultCap(total) + ' 万';
    }
    function rosterChanged() {
      const rotating = config.clause === 'rotate';
      if (rotating) {
        config.five = R.openingBaseline(getSigned(), config.five);
        if (!config.five) config.clause = null;
      }
      if (config.mode === 'career') draw();
      return config.mode === 'career' && rotating && !config.five;
    }
    function draw() {
      drawKeep(board, () => {
        preview = null;
        select(
          board,
          '游戏模式',
          [
            ['career', '经理生涯'],
            ['legacy', '传承挑战']
          ],
          config.mode,
          (v) => {
            setupPanels.clear();
            config.mode = v;
            draw();
            onRoster();
          }
        );
        const s = getState(),
          region = document.getElementById('career-region').value;
        const keys = R.candidates(getSeed(), s.season, region);
        if (!keys.includes(config.clause)) {
          config.clause = null;
          config.five = null;
        }
        if (config.mode === 'career') {
          const card = foldingBox(board, 'setup-career', '经理生涯', '首个赛季', setupPanels);
          const d = { stars: config.stars, current: config };
          careerFields(card, d, () => {
            config.stars = d.stars;
          });
          const ids = getSigned();
          const locked = keys.includes('rotate') && ids.length < 5;
          const clausePick = chooseClause(card, keys, config, (key) => {
            if (key === 'rotate' && locked) {
              clausePick.value = config.clause || '';
              return;
            }
            config.clause = key || null;
            config.five = key === 'rotate' ? R.openingBaseline(ids) : null;
            draw();
          }, locked);
          if (config.clause === 'payroll') {
            const amounts = group(card, 'mx-payroll');
            amounts.setAttribute('aria-live', 'polite');
            amounts.setAttribute('aria-atomic', 'true');
            preview = {
              total: value(amounts, '预签选手年薪总额', ''),
              cap: value(amounts, '薪资上限', '')
            };
            salaryChanged();
          }
          card.append(
            note(
              '此难度只影响本赛季奖励，难度越高奖励越高。' +
                (config.clause === 'rotate'
                  ? '请先预签至少五名选手作为换血基准。'
                  : config.clause === 'payroll'
                    ? '薪资上限按预签年薪总额的 110% 计算，如果没有进行选手预签，薪资上限最低就只有20万。'
                    : '')
            )
          );
          if (locked) {
            const hint = note('阵容换血 · ', true);
            hint.id = 'career-rotate-hint';
            hint.append(el('span', '', '请先预签至少五名选手！'));
            clausePick.setAttribute('aria-describedby', hint.id);
            card.append(hint);
          }
          if (config.clause === 'rotate') openingFive(card, s, ids, config.five);
        } else {
          const grid = group(board),
            a = foldingBox(grid, 'setup-perks', '传承加成', '', setupPanels),
            b = foldingBox(grid, 'setup-challenges', '挑战词条', '', setupPanels);
          number(a, '经理代数', r.generation, 0, 999, (n) => {
            r.generation = n;
          });
          perkFields(a, r, (k, n) => {
            r.perks[k] = n;
            if (!r.perks.carry) r.carried = null;
            draw();
            onRoster();
          });
          challengeFields(b, r, (k, on) => {
            toggle(r, k, on);
            draw();
          });
          const diff = document.querySelector('input[name=difficulty]:checked').value;
          const boost = R.benefits(r, diff),
            t = s.teams[s.club.teamId];
          value(a, '实际启动资金', boost.cash + ' 万');
          value(a, '初始声望 / 默契', t.reputation + boost.reputation + ' / ' + (t.cohesion + boost.cohesion));
          if (r.perks.carry) {
            const c = box(board, '老部下', '占 1 个名单位置');
            carryPicker(c, { ...s, teams: { ...s.teams, [s.club.teamId]: { ...t, region } } }, r.carried, (id) => {
              r.carried = id;
              onRoster();
            });
            c.append(note('可自由选择一名现役选手。请勿在选手市场重复预签。'));
          }
        }
      });
    }
    return { draw, config, rosterChanged, salaryChanged };
  }
  const raiseWarning = '年薪变动会覆盖选手的加薪申请。';
  function salaryChange(n) {
    return '（' + (n > 0 ? '+' : '') + n + ' 万）';
  }
  function confirmConversion(date, bet, players, apply, opening = false) {
    const changes = players.map(p => ({ ...p, next: R.converted(p.salary, bet) }));
    const rows = changes.map(p => p.name + (p.pending ? '（申请加薪）' : '') + '　' + p.salary + ' → ' + p.next + ' 万');
    const warning = changes.some(p => p.pending) ? '\n' + raiseWarning : '';
    const terms = bet
      ? '年薪减半并四舍五入。分成每人 20%，自 ' + date + ' 生效。'
      : '年薪翻倍，最高 9999 万，移除对赌分成与生效日期。';
    const kept = opening
      ? '预签年限保持不变。'
      : '期限、承诺与挂牌信息保留，已是目标类型的合同不变。';
    const title = '将 ' + changes.length + ' 人转为' + (bet ? '对赌' : '常规') + '合同？';
    confirmAction(title, terms + kept + warning + '\n\n' + rows.join('\n'), '确认转换', () => apply(changes));
  }
  function conversion(parent, g, players, bet, done, team = true) {
    const todo = players.filter(
      (p) => g.state.players[p.id].contract && !!g.state.players[p.id].contract.bet !== bet
    );
    const kind = bet ? '对赌' : '常规';
    const btn = button(
      (team ? '全队转为' : '转为') + kind + '合同',
      () => {
        const changes = todo.map(p => {
          const c = g.state.players[p.id].contract;
          return { id: p.id, name: p.name, salary: c.salary, pending: !!c.raised?.ask };
        });
        confirmConversion(g.state.date, bet, changes, () => {
          attempt(parent, () => {
            R.convert(
              g,
              todo.map((p) => p.id),
              bet
            );
            done();
          });
        });
      },
      !todo.length
    );
    parent.append(btn);
  }
  function raiseControls(root, g, pl, sync, warning) {
    const id = pl?.id;
    const p = pl && g.state.players[id], c = p?.contract;
    const unavailable = !g ? '导入或新建存档后，可在这里查看加薪申请。'
      : !pl ? '当前俱乐部还没有签约选手。'
      : !c ? '该选手没有可修改的合同。'
      : CareerSetup.lastDeal(p, id) ? '合同到期后离队，不可提前续约。'
      : c.temp ? '临时借调选手不可提前续约。' : '';
    const card = contractBox(root, '加薪申请与提前续约', pl?.name || '—');
    const body = group(card, 'mx-raise');
    function edit(action, value) {
      return attempt(card, () => {
        R.editRaise(g, id, action, value);
        sync(action !== 'amount');
      });
    }
    function draw() {
      body.replaceChildren();
      const r = unavailable ? null : c.raised, ask = r?.ask;
      if (warning) warning.hidden = !ask;
      const state = group(body, 'mx-row mx-raise-state');
      const status = el('span', '', '加薪申请状态');
      status.append(el('strong', ask ? 'mx-warning' : 'mx-value', unavailable ? '—' : R.raiseStatus(g, id)));
      state.append(status);
      if (ask) {
        state.append(button('无惩罚结束申请', () => edit('ignore')));
        body.append(note('忽略本次加薪申请（无任何影响）。'));
      } else if (r?.refused) {
        state.append(button('解除续约意向惩罚', () => edit('relieve')));
      } else if (!unavailable && R.canUndoRelief(g, id)) {
        state.append(button('撤销解除', () => edit('undoRelief')));
      } else if (r && !r.early) {
        body.append(note('已同意和已忽略的申请在存档中都标记为已处理。'));
      }
      if (ask) {
        const delta = el('strong', 'mx-value', salaryChange(ask.salary - c.salary));
        const field = number(body, '期望年薪', ask.salary, 0, 9999, n => {
          if (!edit('amount', n)) return false;
          delta.textContent = salaryChange(n - c.salary);
        });
        const amount = el('span', 'mx-ask');
        field.replaceWith(amount);
        amount.append(field, ' 万', delta);
      } else value(body, '期望年薪', '—');
      value(body, '申请截止周', ask ? '第 ' + ask.lapses + ' 周' : '—');
      SquadUI.earlySwitch(body, g, pl, sync, !!unavailable);
      if (unavailable) {
        body.append(note(unavailable));
        return;
      }
      if (ask && c.until > g.state.season) body.append(note('开启提前续约后，本次申请不再等待答复。'));
      if (c.until > g.state.season)
        body.append(note('开启提前续约后如果年内没有签订新合同，游戏会视为拒绝加薪，扣除 10 点士气和 6 点续约意向，即使该选手原本没有提出过加薪申请。'));
    }
    draw();
    return draw;
  }
  function contractPromise(parent, g, pl, edit, departing) {
    const c = pl && g.state.players[pl.id].contract;
    const active = !!c && !c.temp;
    const choices = active ? [['starter', '首发'], ['rotation', '轮换'], ['', '不承诺']] : [['', '—']];
    const role = select(parent, '当前角色承诺', choices, active ? c.promise : '', (v) => {
      if (!role.disabled && edit('promise', v || null)) refresh();
      else role.value = c?.promise || '';
    });
    role.disabled = !active || !!departing;
    const record = value(parent, '本人首发 / 全队小局', '—');
    const impact = value(parent, '履约影响', '—');
    if (!active) {
      if (c?.temp) impact.textContent = '临时借调不适用';
      return;
    }
    function refresh() {
      const { starts, teamMaps, required, kept, broken, factor } = Squad.promiseStatus(g.state, pl.id);
      record.textContent = starts + ' / ' + teamMaps;
      const status = !required ? '无首发要求' : kept ? '已兑现' : broken ? '未兑现' : '待验证';
      impact.textContent = status + (factor === 1 ? '' : ' · 要价系数 ×' + factor);
      impact.classList.toggle('mx-warning', broken);
    }
    refresh();
    parent.append(note('承诺首发后，首发满 6 次即兑现。全队打满 12 小局时仍不足 6 次算失约。修改承诺不改变出场记录。'));
  }
  function contracts(parent, g, pl, changed, redraw, watches = []) {
    const root = group(parent, 'mx mx-grid mx-contracts mx-with-raise');
    const s = g?.state;
    let syncRaise, syncRenew, warning;
    function sync(repaint = true) {
      if (repaint) {
        syncRaise?.();
        syncRenew?.();
      }
      changed?.();
    }
    const left = contractBox(root, '选手合同', pl ? pl.name : '—');
    if (!pl) {
      value(left, '合同类型', '—');
      const salary = el('input');
      salary.type = 'text';
      salary.placeholder = '—';
      salary.disabled = true;
      row(left, '年薪（万）', salary);
      select(left, '合同到期赛季', [['', '—']], '', null).disabled = true;
      value(left, '剩余期限', '—');
      contractPromise(left, g, null);
      group(left, 'mx-actions').append(button('转为对赌合同', null, true));
      left.append(note(g ? '当前俱乐部还没有签约选手。' : '导入或新建存档后，可在页顶选择签约选手。'));
    }
    const update = () => {
      redraw();
      changed();
    };
    if (pl) {
      const c = s.players[pl.id].contract;
      if (c) {
        const departing = CareerSetup.lastDeal(s.players[pl.id], pl.id);
        value(left, '合同类型', c.bet ? '对赌合同' : '常规合同');
        if (departing) value(left, '合同状态', '合同到期后离队，不可续约').classList.add('mx-warning');
        const edit = (key, v) =>
          attempt(left, () => {
            const old = c.raised;
            R.changePlayer(g, pl.id, key, v);
            sync(old !== c.raised || key === 'until');
          });
        number(left, '年薪（万）', c.salary, 0, 9999, (n) => edit('salary', n));
        if (!departing && !c.temp) {
          warning = note(raiseWarning, true);
          left.append(warning);
        }
        const years = Array.from({ length: Math.min(100, 10000 - s.season) }, (_, i) => s.season + i);
        if (!years.includes(c.until)) years.push(c.until);
        const howLong = (y) => (y < s.season ? '已到期' : y - s.season + 1 + ' 个赛季（含本季）');
        select(
          left,
          '合同到期赛季',
          years.map((y) => [y, y + ' 年']),
          c.until,
          (v) => {
            if (edit('until', Number(v))) rest.textContent = howLong(Number(v));
          }
        );
        const rest = value(left, '剩余期限', howLong(c.until));
        if (c.bet) value(left, '赛事奖金分成', Math.round(c.bet.share * 100) + '%');
        contractPromise(left, g, pl, edit, departing);
        conversion(group(left, 'mx-actions'), g, [pl], !c.bet, update, false);
        left.append(note('修改后年薪从后续工资结算起生效，不追溯已发工资。'));
      } else left.append(note('该选手没有可修改的合同。'));
    }
    syncRaise = raiseControls(root, g, pl, sync, warning);
    syncRenew = SquadUI.renewal(parent, g, pl, sync, watches);
    const right = contractBox(root, '全队合同与签约冷却');
    const actions = group(right, 'mx-actions');
    if (!g) {
      actions.append(button('全队转为对赌合同', null, true), button('全队转为常规合同', null, true));
      value(right, '对赌离队冷却', '—');
      right.append(note('导入或新建存档后，可查看全队合同并解除选手的签约冷却。'));
      return;
    }
    for (const bet of [true, false]) conversion(actions, g, g.roster, bet, update);
    right.append(
      note(
        '转对赌时年薪减半，转常规时翻倍。对赌分成比例为每人 20%，全队合计最高 100%（包含替补选手）。'
      )
    );
    const cool = R.cooldowns(s);
    value(right, '对赌离队冷却', cool.length + ' 人');
    for (const [id, p] of cool) {
      const line = group(right, 'mx-row');
      line.append(
        el('span', '', R.nameOf(s, id) + ' · 余 ' + (p.noTalk - s.week) + ' 周'),
        button('解除冷却', () => {
          R.release(g, id);
          update();
        })
      );
    }
    if (!cool.length) right.append(note('目前没有因对赌失败而处于签约冷却的选手。'));
  }
  function regular(root, g, changed) {
    const s = g.state,
      keys = R.options(s),
      maps = R.maps(s),
      ids = g.roster.map((p) => p.id);
    const names = (id) => R.nameOf(s, id);
    const appearances = (id) => maps.filter((m) => m.includes(id)).length;
    const foreign = [...new Set(maps.flat())].filter((id) => !CareerSetup.isDomestic(id));
    const draft = {};
    const saved = R.career(s).current;
    let five =
      saved.five?.slice() ||
      [...new Set([...(s.club.lineup || []), ...ids])].filter((id) => ids.includes(id)).slice(0, 5);
    let cap = saved.cap;
    function draw() {
      drawKeep(root, () => {
        const data = R.career(s),
          c = data.current,
          total = R.payroll(g);
        const grid = group(root),
          main = box(grid, '赛季目标与奖励', s.season + ' 赛季'),
          add = box(grid, '加码条款', '本季 3 选 1');
        function commit(repaint = false) {
          return attempt(root, () => {
            R.setCareer(g, structuredClone(data));
            changed();
            if (repaint) draw();
          });
        }
        careerFields(main, data, commit, s);
        main.append(
          note('主目标达成得 1 星，达成加码条款再加 1 星，另加本季最低王朝档数的星数；但主目标未达成就无法获得队徽星。这里只改奖励使用的最低档难度，不解锁王朝或改变实际难度。游戏内再次调低难度也会压低奖励档。')
        );
        chooseClause(
          add,
          keys,
          c,
          (key) => {
            if (c.clause) draft[c.clause] = !!c.broken;
            R.clause(c, key, total, five);
            if (key === 'payroll' && cap !== undefined) c.cap = cap;
            if (draft[key]) c.broken = true;
            commit(true);
          },
          ids.length < 5
        );
        const clauseState = c.broken ? '已失效' : '有效';
        const state = value(add, '加码状态', c.clause ? clauseState : '未选择');
        if (c.broken) {
          state.classList.add('mx-warning');
          add.append(
            button('恢复有效状态', () => {
              delete c.broken;
              commit(true);
            })
          );
        }
        add.append(note('恢复有效状态只清除失效标记，仍保留赛季记录。'));
        if (keys.includes('rotate') && ids.length < 5) add.append(note('阵容换血至少需要五名在队选手。', true));
        const trimmed = Object.values(s.series || {}).some(
          (x) =>
            x.winner &&
            x.teams?.includes(s.club.teamId) &&
            s.events?.[x.eventId]?.season === s.season &&
            (!x.maps?.length || x.maps.some((m) => !m.lineups?.[s.club.teamId]))
        );
        if (trimmed && (keys.includes('rotate') || keys.includes('local')))
          add.append(note('部分已结束比赛缺少小局阵容。出场统计只包含存档中保留的记录。', true));
        const panels = group(root, 'mx-grid mx-clauses');
        for (const key of keys) {
          const active = c.clause === key;
          const card = box(panels, R.clauses[key], active ? (c.broken ? '已失效' : '生效中') : '候选');
          if (active) card.classList.add('mx-active');
          if (key === 'local') {
            value(card, '外援出场', foreign.length + ' 人');
            for (const id of foreign) value(card, names(id), appearances(id) + ' 小局');
            if (!foreign.length) card.append(note('保留的小局中未发现外援出场。'));
            remind(
              card,
              key,
              '每周和赛季末结算会回查本季已结束系列赛的所有小局。只要外援出场过，即使已离队、换下或手动恢复了条款有效状态，下次复查时仍会失效。'
            );
          }
          if (key === 'payroll') {
            value(card, '当前年薪总额', total + ' 万');
            const input = number(card, '约定上限（万）', cap ?? R.defaultCap(total), 0, 999999, (n) => {
              cap = n;
              status(n);
              if (active) {
                c.cap = n;
                return commit();
              }
            });
            const hint = note('');
            const pending = active ? R.pendingRaises(g) : [];
            const projected = total + pending.reduce((sum, p) => sum + p.delta, 0);
            const after = note('');
            after.setAttribute('aria-live', 'polite');
            function status(n) {
              hint.textContent =
                total > n
                  ? '超出 ' + (total - n) + ' 万，下次检查将失效。'
                  : '未超限，剩余 ' + (n - total) + ' 万。';
              hint.classList.toggle('mx-warning', total > n);
              after.textContent = projected > n
                ? '同意后超出上限 ' + (projected - n) + ' 万。'
                : '同意后未超限，剩余 ' + (n - projected) + ' 万。';
              after.classList.toggle('mx-warning', projected > n);
            }
            status(Number(input.value));
            card.append(hint);
            if (active) {
              const preview = group(card, 'mx-payroll');
              value(preview, '待加薪选手', pending.length + ' 人');
              if (pending.length) {
                const detail = group(preview, 'mx-detail');
                for (const p of pending) value(detail, p.name, p.salary + ' 万' + salaryChange(p.delta));
                value(preview, '全部同意后年薪总额', projected + ' 万');
                preview.append(after);
              }
            }
            remind(
              card,
              key,
              '默认取选定此条款时全队年薪总额的 110%，最低 20 万；每周和季末检查当时的年薪。降薪或调高约定上限后，已失效的条款仍需手动恢复生效。'
            );
          }
          if (key === 'rotate') {
            const ratios = five.map(appearances),
              low = ratios.filter((n) => n * 2 < maps.length).length;
            value(card, '已让位 ' + Math.min(2, low) + ' / 2 人', maps.length + ' 小局');
            const progress = el('progress');
            progress.max = 2;
            progress.value = Math.min(2, low);
            progress.setAttribute('aria-label', '换血完成进度');
            card.append(progress);
            five.forEach((id, i) => {
              const choices = [id, ...ids.filter((p) => !five.includes(p))];
              const rate = maps.length ? ((100 * ratios[i]) / maps.length).toFixed(1) + '%' : '—';
              select(
                card,
                ratios[i] + '/' + maps.length + ' · ' + rate,
                choices.map((p) => [p, names(p) + (ids.includes(p) ? '' : '（已离队）')]),
                id,
                (v) => {
                  five[i] = v;
                  if (active) {
                    c.five = five.slice();
                    commit(true);
                  } else draw();
                }
              ).setAttribute('aria-label', '基准选手 ' + (i + 1));
            });
            if (!active) card.append(note('选用本条后写入这五名基准选手。'));
            remind(
              card,
              key,
              '按本赛季全部已结束系列赛的小局统计，赛季末时结算，至少两名基准选手出场率低于 50% 即达标。可自定义五名基准选手，不限制职责或是否真正首发。'
            );
          }
          if (key === 'nobuy') {
            const status = value(card, '当前生效状态', active ? clauseState : '未选择');
            if (active && c.broken) status.classList.add('mx-warning');
            if (active && c.broken)
              card.append(
                button('恢复不事买断', () => {
                  delete c.broken;
                  commit(true);
                })
              );
            remind(
              card,
              key,
              '从其他战队买断选手时会进行判定。赛季中途切换、启用此条款或恢复生效状态不会追溯本赛季此前的转会，有新买断时会再次失效。'
            );
          }
          if (key === 'bet') {
            const list = g.roster.filter((p) => !s.players[p.id].contract?.bet);
            value(card, '未采用对赌合同', list.length + ' 人');
            card.append(note(list.map((p) => p.name).join('、') || '暂无未采用对赌合同的选手。'));
            conversion(card, g, list, true, () => {
              changed();
              draw();
            });
            remind(
              card,
              key,
              '每小局按当局出场选手的合同判定，不追溯以往阵容，未出场的常规合同不影响判定。转换时年薪减半，比赛奖金分成每人 20%，当天生效。条款已失效时需要手动恢复生效状态。'
            );
          }
        }
      });
    }
    draw();
  }
  function legacy(root, g, changed, heading) {
    const s = g.state;
    function draw() {
      drawKeep(root, () => {
        const r = structuredClone(s.run),
          grid = group(root);
        const perk = box(grid, '传承加成', '本局生效'),
          challenges = box(grid, '挑战词条', '+' + R.percent(r) + '%');
        function commit(repaint = true) {
          return attempt(root, () => {
            R.setRun(g, structuredClone(r));
            changed();
            heading();
            if (repaint) draw();
          });
        }
        perkFields(perk, r, (key, n) => {
          (r.perks ??= {})[key] = n;
          commit();
        });
        const stat = (key) => Number(Number(g.number(['state', 'teams', g.teamId, key])).toFixed(2));
        value(perk, '修改后资金', Number(Number(g.number(['state', 'club', 'cash'])).toFixed(2)) + ' 万');
        value(perk, '修改后声望 / 默契', stat('reputation') + ' / ' + stat('cohesion'));
        perk.append(note('前三项按修改前后差额补发或扣除，资金低于 −150 万时周结算可能解约；训练和球探影响后续成长与签约要价。修改仅作用于本存档，不消耗大厅点数。'));
        challengeFields(challenges, r, (k, on) => {
          toggle(r, k, on);
          return commit();
        });
        if (r.carried || r.perks?.carry) {
          const card = box(root, '老部下', r.carried ? '已携带' : '可携带 1 人');
          if (r.carried) {
            value(card, '当前携带', R.nameOf(s, r.carried));
            card.append(
              note(
                s.players[r.carried]?.teamId === g.teamId
                  ? '仍在本队。调低加成等级不会解约。'
                  : '该选手已不在本队，保留原携带记录。'
              )
            );
          } else if (!r.over) {
            card.dataset.sign = 'mid';
            const full = Season.occupied(g) >= Season.capacity(g);
            card.append(
              note(
                full
                  ? '名单已满，补签前需先腾出一个位置。'
                  : '按游戏老部下规则直接加入，签两年常规合同，队龄归零并提升士气，保留现有首发。',
                full
              )
            );
            carryPicker(
              card,
              s,
              null,
              (id) =>
                attempt(card, () => {
                  R.sign(g, id);
                  changed();
                  draw();
                }),
              full
            );
          } else card.append(note('任期已经结束。'));
        }
        const below = group(root),
          tenure = box(below, '经理任期', r.over ? '任期结束' : '任期中');
        number(tenure, '经理代数', r.generation, 0, 999, (n) => {
          r.generation = n;
          return commit(false);
        });
        tenure.append(note('可填 0–999，同步本局与存档摘要，不改变传承大厅代数。'));
        if (r.over) value(tenure, '已完成赛季数', r.seasons + ' 季');
        else {
          const max = r.span ? r.span - 1 : 999;
          const line = group(tenure, 'mx-row');
          line.append(el('span', '', '已完成赛季数'));
          const counter = group(line, 'mx-counter');
          for (const step of [-1, 1]) {
            const next = r.seasons + step;
            const btn = button(step < 0 ? '−' : '＋', () => {
              r.seasons = next;
              commit();
            }, next < 0 || next > max);
            btn.setAttribute('aria-label', (step < 0 ? '减少' : '增加') + '已完成赛季数');
            if (step === 1) counter.append(el('strong', '', r.seasons + ' 季'));
            counter.append(btn);
          }
        }
        seasonTarget(tenure, r);
        if (!r.over) {
          value(tenure, '任期进度', '第 ' + (r.seasons + 1) + (r.span ? ' / ' + r.span : '') + ' 赛季');
          value(tenure, '达标基础奖励', '+' + r.seasons * 4 + ' 点');
          tenure.append(
            note(
              '每完成一季增加 4 点基础奖励，并推进目标。' +
                (r.span
                  ? '还需达成 ' + (r.span - r.seasons) + ' 次目标，任期圆满另加 8 点。'
                  : '旧档无固定任期，目标最高为赢得一座冠军奖杯。') +
                '修改已完成赛季数不会跳转日期或补写比赛成绩。'
            )
          );
        }
        const results = box(
          below,
          r.over ? '本次传承点结算' : '预计获得传承点',
          r.over ? (r.claimed ? '已领取 · 只读' : '此存档未标记领取') : '按当前成绩'
        );
        if (r.over) results.append(note([r.over.title, r.over.reason].filter(Boolean).join(' · ')));
        const prediction = r.over || R.reward(s, r);
        function breakdown() {
          detail.replaceChildren();
          for (const line of prediction.lines || []) {
            const [label, amount] = line.split(' · ');
            if (amount) value(detail, label, amount);
            else detail.append(note(line));
          }
        }
        if (r.over && !r.claimed) {
          number(results, '本次奖励（点）', r.over.points, 0, 99, (n) => {
            R.adjust(r, n);
            breakdown();
            return commit(false);
          });
          results.append(note('可填 0–99。自定义调整在词条加成后计入。请回游戏结算。长码无法确认大厅是否已记账，同一大厅已记录的存档不会重复加点。'));
        } else value(results, r.over ? '已领取奖励' : '当前成绩预计', prediction.points + ' 点');
        const detail = group(results, 'mx-detail');
        breakdown();
        if (!r.over)
          results.append(
            note(
              '按当前成绩模拟正常结算，' +
                (!r.seasons ? '若尚未完成任何赛季就主动结束任期则无法获得传承点。' : '') +
                '实际以游戏生成的结算结果为准。'
            )
          );
        else results.append(note('任期完成数和原始结算依据已固定。已领取的奖励不能再改。'));
      });
    }
    draw();
  }
  function mode(parent, g, changed, heading) {
    const root = group(parent, 'mx mx-mode');
    if (!g) {
      root.append(note('请先导入存档或新建首周存档。'));
      return;
    }
    if (g.state.run) legacy(root, g, changed, heading);
    else regular(root, g, changed);
  }
  return { setup, contracts, mode, confirmConversion, resetPanels,
    controls: {el, panel, contractBox, box, group, note, row, value, button, confirmAction, attempt} };
})();
