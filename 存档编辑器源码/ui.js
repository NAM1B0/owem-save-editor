(() => {
  'use strict';
  const maxAbility = 99;
  const R = EditorModel,
    cp = R.clubPath,
    pp = R.playerPath;
  const $ = (id) => document.getElementById(id);
  const editor = $('editor'),
    codeBox = $('save-code');
  let game = null,
    importedLevelLabels = null,
    page = 'basic',
    selected = '',
    roleFilter = 'all',
    currentCode = '', importedCode = '', importedName = '';
  let typedCode = false,
    busy = false,
    lastAction = '等待导入';
  let watchers = [];
  const pages = {
    market: ['转会市场', '查看引援资格与历史队友，签约选手或修改能力与英雄熟练度'],
    basic: ['基础修改', '调整俱乐部资源、队内关系和队龄'],
    advanced: ['进阶修改', '直接修改游戏本体的部分数值'],
    heroes: ['英雄熟练度', '设置开局英雄，按位置查看和修改全队熟练度']
  };
  const icons = {
    market:'<path d="M3 7h18l-5-5m5 15H3l5 5"/>',
    trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 1h10"/>',
    in: '<path d="M12 3v11m-4-4 4 4 4-4M4 15v5h16v-5"/>',
    out: '<path d="M12 15V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V4H4v12h4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 19h16"/>',
    sliders:
      '<path d="M3 6h6m5 0h7M3 12h11m5 0h2M3 18h2m5 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
    card: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 16q3-4 6 0m3-6h3m-3 4h3"/>',
    target:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
    box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M8 5l9 4"/>',
    map: '<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15"/>',
    team: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
    building: '<path d="M2 21h20M4 21V7l10-4v18m0-12h6v12M7 10h1m2-1h1m-4 5h1m2-1h1m6 0h1m-1 4h1"/>',
    pulse: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    up: '<path d="m5 14 7-7 7 7"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>'
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ico');
    svg.innerHTML = icons[name] || icons.card;
    return svg;
  }
  document.querySelectorAll('[data-icon]').forEach((node) => node.prepend(icon(node.dataset.icon)));
  const noticesToggle = $('toggle-notices');
  const noticesList = $('save-notices-list');
  function setNoticesExpanded(expanded) {
    noticesList.hidden = !expanded;
    noticesToggle.setAttribute('aria-expanded', String(expanded));
    noticesToggle.textContent = expanded ? '收起' : '展开';
  }
  noticesToggle.onclick = () => setNoticesExpanded(noticesList.hidden);
  window.addEventListener('pageshow', event => {
    if (event.persisted) setNoticesExpanded(true);
  });
  const numberLabel = (n) => Number(n).toLocaleString('en-US');
  let messageTimer;
  function say(msg = '', error = false) {
    const node = $('feedback');
    clearTimeout(messageTimer);
    node.textContent = msg;
    node.classList.toggle('error', error);
    if (msg && !error) messageTimer = setTimeout(() => { node.textContent = ''; }, 5000);
  }
  function summary() {
    const pending = game?.seasonProtection?.size || 0;
    const n = (game?.doc.edits.size || 0) + pending;
    $('panel').inert = busy;
    document.querySelector('.tab-bar').inert = busy;
    const hasCode = !!game && !n && !typedCode && !!currentCode;
    $('import').disabled = busy;
    $('export').disabled = !game || busy;
    $('maximize-page').disabled = !game || busy || (!['basic','mode'].includes(page) && !game.roster.length);
    $('save-original').disabled = busy || !importedCode;
    $('maximize-page').hidden = page==='market';
    $('copy').disabled = !hasCode || busy;
    $('download').disabled = !hasCode || busy;
    $('career-setup').inert = busy;
    if (!hasCode) closeMenu();
    $('code-state').textContent = typedCode ? '文本待导入' : n ? '有修改待导出' : lastAction;
    const info = $('club-summary');
    info.replaceChildren();
    if (game && page!=='mode') {
      info.append(
        el('strong', '', game.clubName),
        el('span', 'chip', '第 ' + (game.state.week ?? '—') + ' 周')
      );
      if (n) info.append(el('span', 'chip edited', pending ? '导出时开启转会期 · 保护 ' + pending + ' 人' : '待导出'));
    }
  }
  function changed() {
    say();
    for (const refresh of watchers) refresh();
    summary();
  }
  function helpButton(title, type) {
    const b = el('button', 'help', '?');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = () => showHelp(type);
    return b;
  }
  function helpTable(headers, rows) {
    const table = el('table'),
      head = el('thead'),
      body = el('tbody'),
      tr = el('tr');
    for (const h of headers) tr.append(el('th', '', h));
    head.append(tr);
    for (const row of rows) {
      const line = el('tr');
      for (const val of row) line.append(el('td', '', String(val)));
      body.append(line);
    }
    table.append(head, body);
    return table;
  }
  function showHelp(type) {
    const body = $('help-body');
    body.replaceChildren();
    if (type === 'weights') {
      $('help-title').textContent = '六项能力的计算权重';
      body.append(
        el(
          'p',
          '',
          '基础能力等于六项属性分别乘以对应位置的权重，再相加。权重由实机游玩存档反推。'
        ),
        helpTable(
          ['位置', ...R.attrs.map((a) => a[1])],
          Object.entries(R.weights).map(([k, v]) => [R.roles[k], ...v.map((n) => n + '%')])
        ),
        el('p', '', '潜力下限取基础能力的向上整数。例如基础能力 96.01，潜力至少为 97。')
      );
    } else {
      $('help-title').textContent = '年龄与体力上限';
      body.append(
        el(
          'p',
          '',
          '按存档观察，25 岁以内的年龄疲劳基线为 0。之后每岁增加 5，到 32 岁时达到 35。临场疲劳还可能高于基线。'
        ),
        helpTable(
          ['年龄', '疲劳基线', '恢复后的体力上限'],
          ['≤ 25', '26', '27', '28', '29', '30', '31', '≥ 32'].map((a, i) => [a, i * 5, 100 - i * 5])
        )
      );
    }
    $('help-dialog').showModal();
  }
  $('close-help').onclick = () => $('help-dialog').close();
  $('help-dialog').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        e.currentTarget.close();
    }
  });
  function card(key, title, symbol, cls = '') {
    const outer = ModeUI.controls.panel(key, 'card ' + cls, title, 'card-header');
    const head = outer.firstElementChild, box = el('span', 'icon-box');
    box.append(icon(symbol));
    head.append(box);
    return { outer, head };
  }
  function sectionFields(parent, one = false) {
    const f = el('div', 'fields' + (one ? ' one' : ''));
    parent.append(f);
    return f;
  }
  function scrollSafeFocus(node) {
    if (node) node.focus({ preventScroll: true });
  }
  function closeMenu() {
    $('formats').hidden = true;
    $('download').setAttribute('aria-expanded', 'false');
  }
  function numericText(value) {
    const text = String(value).normalize('NFKC').trim();
    return /^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(text)
      ? text.replace(/,/g, '')
      : null;
  }
  function field(cfg) {
    const frame = el('div', 'field'),
      line = el('div', 'field-line');
    const input = el('input', 'num'),
      range = el('input', 'range');
    const id = cfg.id,
      digits = cfg.digits || 0;
    const name = cfg.aria || cfg.label;
    input.type = 'text';
    input.inputMode = cfg.min < 0 ? 'text' : digits ? 'decimal' : 'numeric';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = 68;
    input.id = id;
    input.setAttribute('aria-label', name + '数值');
    const label = el('label', cfg.compact ? 'sr' : '', cfg.label);
    label.htmlFor = id;
    range.type = 'range';
    range.id = id + '-slider';
    range.setAttribute('aria-label', name + '滑动条');
    range.step = digits === 14 ? 'any' : digits === 2 ? '0.01' : '1';
    line.append(label, input);
    frame.append(line, range);
    let typing = false;
    let belowMinDraft = null;
    const minimum = () => Math.ceil(typeof cfg.min === 'function' ? cfg.min() : (cfg.min ?? 0));
    const read = () => (game ? (cfg.read ? cfg.read() : game.number(cfg.path)) : '0');
    const showSlider = (value) => {
      range.value = value;
      const min = Number(range.min);
      const fraction = (range.valueAsNumber - min) / (Number(range.max) - min || 1);
      range.style.setProperty('--pct', Math.min(100, Math.max(0, fraction * 100)) + '%');
    };
    const refresh = (force = false) => {
      const min = minimum(),
        hi = cfg.max,
        off = !game || !!cfg.disabled || min > hi;
      input.disabled = range.disabled = off;
      range.min = String(cfg.sliderMin ?? Math.min(min, hi));
      range.max = String(hi);
      const raw = read(),
        val = R.units(raw, digits);
      const display = val === null ? '0' : R.fixed(val, digits);
      if (!typing || force) input.value = game ? display : '';
      input.placeholder = '—';
      input.title =
        name +
        ' · ' +
        numberLabel(min) +
        ' 至 ' +
        numberLabel(hi) +
        (game ? ' · 当前存档值 ' + raw : '');
      showSlider(cfg.sliderMin === undefined ? display : Math.max(Math.min(min, hi), Number(display)));
    };
    const commit = (value) => {
      const min = minimum();
      if (!game || min > cfg.max) return;
      const clean = numericText(value);
      const safe = clean === null ? null : R.normalize(clean, digits, min, cfg.max);
      if (safe === null) {
        refresh(true);
        say('请输入有效的数字。', true);
        return;
      }
      try {
        if (cfg.write) cfg.write(safe);
        else game.setNumber(cfg.path, safe);
        refresh(true);
        changed();
      } catch (e) {
        refresh(true);
        say(e.message, true);
      }
    };
    const previewInput = (event) => {
      typing = true;
      const min = minimum();
      // A valid potential such as 98 can start below a floor of 97. Continue
      // sequential typing from the user's prefix while displaying the floor.
      if (
        belowMinDraft !== null &&
        (event.inputType === 'insertText' || event.type === 'compositionend') &&
        event.data &&
        input.value === String(min) + event.data &&
        input.selectionStart === input.value.length
      ) {
        input.value = (belowMinDraft + event.data).slice(0, input.maxLength);
      }
      belowMinDraft = null;
      const clean = numericText(input.value);
      const decimal = clean === null ? null : R.parts(clean);
      if (!decimal) return;
      // Compare the original decimal before truncation, including the 14th mastery digit.
      const scale = 10n ** BigInt(decimal.scale);
      if (decimal.n < BigInt(min) * scale) {
        belowMinDraft = input.value;
        input.value = String(min);
      } else if (decimal.n > BigInt(cfg.max) * scale) {
        input.value = String(cfg.max);
      }
      showSlider(R.normalize(clean, digits, min, cfg.max));
    };
    input.addEventListener('pointerdown', () => {
      belowMinDraft = null;
    });
    input.addEventListener('input', (e) => {
      if (!e.isComposing) previewInput(e);
    });
    input.addEventListener('compositionend', previewInput);
    input.addEventListener('blur', () => {
      belowMinDraft = null;
      if (typing) {
        typing = false;
        commit(input.value);
      }
    });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) belowMinDraft = null;
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
      if (e.key === 'Escape') {
        typing = false;
        refresh(true);
        input.blur();
      }
    });
    range.addEventListener('input', () => {
      const value = range.value;
      commit(R.normalize(value, digits, minimum(), cfg.max) ?? value);
    });
    // Old saves can already place the thumb at its upper stop without firing input.
    const applyUpperEnd = () => {
      if (!game || range.disabled || range.value !== range.max) return;
      const stored = R.parts(read());
      if (stored && stored.n !== BigInt(cfg.max) * 10n ** BigInt(stored.scale)) commit(range.value);
    };
    range.addEventListener('pointerup', applyUpperEnd);
    range.addEventListener('click', applyUpperEnd);
    range.addEventListener('keyup', (e) => {
      if (['End', 'ArrowRight', 'ArrowUp'].includes(e.key)) applyUpperEnd();
    });
    if (digits === 14) {
      range.addEventListener('keydown', (e) => {
        const direction = ['ArrowRight', 'ArrowUp'].includes(e.key)
          ? 1n
          : ['ArrowLeft', 'ArrowDown'].includes(e.key)
            ? -1n
            : 0n;
        if (!direction || !game) return;
        e.preventDefault();
        commit(R.fixed((R.units(read(), 14) || 0n) + direction, 14));
      });
    }
    refresh();
    if (cfg.watch) watchers.push(() => refresh());
    return frame;
  }
  function stepper(id, label, value, canMinus, canPlus, onStep) {
    const wrap = el('div', 'step-control'),
      number = el('output', 'step-number', game ? String(value) : '—');
    for (const dir of [-1, 1]) {
      if (dir === 1) wrap.append(number);
      const b = el('button', '', dir < 0 ? '−' : '+');
      b.type = 'button';
      b.id = id + (dir < 0 ? '-minus' : '-plus');
      b.disabled = !game || !(dir < 0 ? canMinus : canPlus);
      b.setAttribute('aria-label', (dir < 0 ? '降低' : '提高') + label);
      b.onclick = () => {
        onStep(dir);
        say();
        renderPanel();
        const replacement = $(b.id);
        scrollSafeFocus(replacement?.disabled ? $(id + (dir < 0 ? '-plus' : '-minus')) : replacement);
      };
      wrap.append(b);
    }
    return wrap;
  }
  function levelLabelsAtImport(save) {
    const jobs = save.jobs();
    const buildings = new Map();
    for (const [id] of R.buildings) {
      const level = save.buildingLevel(id);
      const job = jobs.find((entry) => entry?.id === id);
      const status = job
        ? '正在升级至' + job.toLevel + '级 · 余' + job.weeksLeft + '周'
        : '目前' + level + '级 · ' + (level > 0 ? '已建成' : '未建');
      buildings.set(id, '等级 0–5 · ' + status);
    }
    return { club: '目前' + save.clubLevel() + '级，等级范围 1–10', buildings };
  }
  function basic() {
    const layout = el('div', 'layout');
    editor.append(layout);
    const resources = card('money', '资金与训练物资', 'box', 'gold');
    const grid = sectionFields(resources.outer);
    grid.append(
      field({ id: 'basic-cash', label: '资金（万）', path: cp('cash'), max: 999999 }),
      field({ id: 'basic-tp', label: '战术点', path: cp('tp'), max: 99999 })
    );
    for (const [key, name] of R.items)
      grid.append(field({ id: 'item-' + key, label: name, path: cp('items', key), max: 9999 }));
    grid.append(ContractControls.storage(game, changed));
    const maps = card('maps', '图池备战默契', 'map', 'teal');
    const mg = sectionFields(maps.outer, true);
    for (const [k, name] of R.modes)
      mg.append(
        field({
          id: 'map-' + k,
          label: name,
          max: 100,
          path: cp('mappool', 'mastery', k),
          write: (v) => game.setMap(k, v)
        })
      );
    if (game && !game.state.club.mappool)
      maps.outer.append(
        el('p', 'card-note', '新档尚无图池记录。首次调整会初始化五项默契，其余项从 0 开始。')
      );
    layout.append(resources.outer, maps.outer);
    const team = card('team', '战队与签约选手', 'team');
    const tg = sectionFields(team.outer);
    const teamPath = ['state', 'teams', game?.teamId || 'club'];
    tg.append(
      field({ id: 'cohesion', label: '团队默契', max: 100, path: [...teamPath, 'cohesion'] }),
      field({ id: 'reputation', label: '俱乐部声望', max: 100, path: [...teamPath, 'reputation'] })
    );
    team.outer.append(el('h4', 'card-subtitle', '签约选手士气'));
    if (game?.roster.length) {
      const g = sectionFields(team.outer);
      for (const pl of game.roster)
        g.append(
          field({
            id: 'morale-' + pl.id,
            label: pl.name,
            aria: pl.name + '士气',
            max: 100,
            path: pp(pl.id, 'morale')
          })
        );
    } else
      team.outer.append(
        el('p', 'empty', game ? '当前俱乐部还没有签约选手。' : '导入存档后显示签约选手。')
      );
    const base = card('base', '俱乐部与基地', 'building');
    const lv = game?.clubLevel() || 1;
    const bar = el('div', 'level-strip'),
      title = el('div');
    title.append(el('strong', '', '俱乐部等级'), el('small', '', importedLevelLabels?.club ?? '等级范围 1–10'));
    bar.append(
      title,
      stepper('club-level', '俱乐部等级', lv, lv > 1, lv < 10, (d) => game.setLevel(lv + d))
    );
    base.outer.append(bar);
    const bg = el('div', 'step-grid');
    base.outer.append(bg);
    const jobs = game?.jobs() || [];
    for (const [k, name] of R.buildings) {
      const row = el('div', 'step-row');
      const level = game?.buildingLevel(k) || 0;
      const job = jobs.find((j) => j?.id === k);
      const caption = el('small', '', importedLevelLabels?.buildings.get(k) ?? '等级 0–5');
      row.append(
        el('strong', '', name),
        stepper('building-' + k, name + '等级', level, level > 0 || !!job, level < 5, (d) =>
          game.setBuilding(k, Math.min(5, Math.max(0, level + d)))
        ),
        caption
      );
      bg.append(row);
    }
    base.outer.append(
      el('p', 'card-note', '0 级表示未建。手动调整建筑等级会结束该建筑当前的施工项目。')
    );
    layout.append(team.outer, base.outer);
    const ties = card('relations', '队内关系','team','teal'), years = card('tenure', '队龄','pulse');
    layout.append(ties.outer,years.outer);
    SquadUI.basic(game, ties.outer, years.outer, (parent, cfg) => {
      const item = field(cfg);
      parent.append(item);
      return item;
    }, watchers, selected, id => {
      selected = id;
      const y = scrollY;
      renderPanel();
      scrollTo(0,y);
      $('relation-player')?.focus({preventScroll:true});
    });
  }
  function advanced() {
    const roster = game?.roster || [];
    const pl = roster.find((p) => p.id === selected) || roster[0];
    if (pl) selected = pl.id;
    if (roster.length) {
      const picker = el('div', 'player-picker');
      picker.setAttribute('aria-label', '选择签约选手');
      for (const p of roster) {
        const b = el('button');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(p.id === selected));
        b.dataset.player = p.id;
        b.append(el('strong', '', p.name), el('small', '', R.roles[p.role] || p.role));
        const tag = el('span', 'raise-tag', '申请加薪');
        const syncTag = () => {
          const player = game.state.players[p.id];
          tag.hidden = !player.contract?.raised?.ask || CareerSetup.lastDeal(player, p.id);
        };
        b.append(tag);
        syncTag();
        watchers.push(syncTag);
        b.onclick = () => {
          selected = p.id;
          renderPanel();
          scrollSafeFocus(
            [...editor.querySelectorAll('[data-player]')].find((n) => n.dataset.player === p.id)
          );
        };
        picker.append(b);
      }
      editor.append(picker);
    }
    const layout = el('div', 'layout');
    editor.append(layout);
    const playerCard = card('attributes', '六项能力', 'card', 'teal'),
      life = card('life', '潜力、疲劳与年龄', 'pulse');
    const tools = el('div', 'header-tools');
    tools.append(helpButton('查看能力计算权重', 'weights'));
    playerCard.head.append(tools);
    const top = el('div', 'adv-top'),
      ovr = el('strong');
    ovr.id = 'weighted-rating';
    top.append(el('small', '', '加权基础能力'), ovr);
    playerCard.outer.append(top);
    const updateScore = () => {
      ovr.textContent = pl ? (game.weighted(pl)?.display ?? '—') : '—';
    };
    updateScore();
    watchers.push(updateScore);
    if (!pl)
      playerCard.outer.append(
        el('p', 'empty', game ? '当前俱乐部还没有签约选手。' : '导入存档后选择要编辑的签约选手。')
      );
    const ag = sectionFields(playerCard.outer);
    for (const [k, name] of R.attrs)
      ag.append(
        field({
          id: 'attr-' + k,
          label: name,
          aria: (pl?.name || '') + name,
          digits: 2,
          max: maxAbility,
          disabled: !pl || !R.weights[pl.role],
          read: () => (pl ? game.number(pp(pl.id, 'attributes', k)) : '0'),
          write: (v) => game.setAttribute(pl, k, v)
        })
      );
    const fg = sectionFields(life.outer, true);
    fg.append(
      field({
        id: 'potential',
        sliderMin: 0,
        label: '潜力',
        digits: 2,
        max: maxAbility,
        disabled: !pl || !R.weights[pl.role],
        min: () => (pl ? game.weighted(pl)?.min || 0 : 0),
        read: () => (pl ? game.number(pp(pl.id, 'potential')) : '0'),
        write: (v) => game.setPotential(pl, v),
        watch: true
      })
    );
    const floorNote = el('p', 'card-note');
    floorNote.id = 'potential-floor';
    fg.append(floorNote);
    const refreshMin = () => {
      const n = pl ? game.weighted(pl)?.min : null;
      floorNote.textContent =
        n == null
          ? '潜力下限等于基础能力向上取整。'
          : n > maxAbility
            ? '基础能力超过可设置的潜力上限。请先调低能力。'
            : '当前潜力下限 ' + n + '。提高能力时，潜力不足会自动补足。';
    };
    refreshMin();
    watchers.push(refreshMin);
    fg.append(
      field({
        id: 'fatigue',
        label: '疲劳',
        max: 100,
        disabled: !pl,
        path: pp(pl?.id || '', 'fatigue')
      }),
      field({
        id: 'age',
        label: '年龄（岁）',
        min: 1,
        max: 120,
        disabled: !pl,
        path: pp(pl?.id || '', 'age')
      })
    );
    const note = el('div', 'notice');
    note.append(
      el(
        'span',
        '',
        '体力 = 100 - 疲劳；对于“老”选手，体力上限会随年龄增大而降低，只修改疲劳值不能提高上限。'
      ),
      helpButton('查看年龄与体力上限的关系', 'age')
    );
    life.outer.append(note);
    Extras.stamina(life.outer, game, pl, watchers, changed);
    layout.append(playerCard.outer, life.outer);
    ModeUI.contracts(editor, game, pl, changed, renderPanel, watchers);
    Extras.advanced(editor, game, pl, changed, watchers, renderPanel);
    ContractControls.advanced(editor, game, pl, changed, watchers);
  }
  function heroPage() {
    const wrap = el('div', 'card hero-card'),
      filters = el('div', 'filter-set');
    const roster = game?.roster || [];
    const pl = roster.find(p => p.id === selected) || roster[0];
    if (pl) selected = pl.id;
    HeroUI.mount(editor, game, pl, changed, watchers, id => {
      selected = id;
      renderPanel();
      scrollSafeFocus($('hero-player'));
    });
    for (const [id, name] of [['all', '全部位置'], ...Object.entries(R.roles)]) {
      const b = el('button', '', name);
      b.type = 'button';
      b.dataset.roleFilter = id;
      b.setAttribute('aria-pressed', String(id === roleFilter));
      b.onclick = () => {
        roleFilter = id;
        renderPanel();
        scrollSafeFocus(editor.querySelector('[data-role-filter="' + id + '"]'));
      };
      filters.append(b);
    }
    wrap.append(filters);
    editor.append(wrap);
    const players = roster.filter((p) => roleFilter === 'all' || p.role === roleFilter);
    if (!players.length) {
      wrap.append(
        el(
          'p',
          'empty',
          !game
            ? '导入存档后按选手列出英雄池。'
            : !roster.length
              ? '当前俱乐部还没有签约选手。'
              : '此位置暂无签约选手。'
        )
      );
      return;
    }
    const scroll = el('div', 'matrix-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label', '英雄熟练度表，可横向滚动');
    const table = el('table', 'matrix');
    table.setAttribute('aria-label', '签约选手英雄熟练度');
    const head = el('thead'),
      tr = el('tr'),
      title = el('th', '', '英雄');
    title.scope = 'col';
    tr.append(title);
    for (const p of players) {
      const th = el('th', '', p.name);
      th.scope = 'col';
      th.append(el('small', '', R.roles[p.role] || p.role));
      tr.append(th);
    }
    head.append(tr);
    table.append(head);
    const pools = players.map((pl) => new Set(game.heroIds(pl)));
    const keys = new Set(pools.flatMap((set) => [...set]));
    const body = el('tbody');
    for (const id of keys) {
      const row = el('tr'),
        th = el('th');
      th.scope = 'row';
      const entry = ArchiveCodec.own(HERO_CATALOG, id) ? HERO_CATALOG[id] : null;
      const name = entry?.name || id,
        tag = el('div', 'hero-name');
      if (entry) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = entry.image;
        img.dataset.role = entry.role;
        tag.append(img);
      } else tag.append(el('span', 'hero-blank'));
      tag.append(document.createTextNode(name));
      th.append(tag);
      row.append(th);
      players.forEach((pl, i) => {
        if (!pools[i].has(id)) {
          row.append(el('td', 'na', '—'));
          return;
        }
        const td = el('td');
        td.append(
          field({
            id: 'hero-' + pl.id + '-' + id,
            label: pl.name + ' ' + name,
            digits: 14,
            max: HeroRules.limit,
            path: pp(pl.id, 'heroes', id),
            write: v => HeroRules.edit(game, pl, id, v),
            watch: pl.id === selected,
            compact: true
          })
        );
        row.append(td);
      });
      body.append(row);
    }
    table.append(body);
    scroll.append(table);
    wrap.append(scroll);
    const credit = el('div', 'art-credit'),
      source = el('a', '', '英雄头像来自《守望先锋》官网');
    source.href = 'https://ow.blizzard.cn/heroes/';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    credit.append(source);
    wrap.append(credit);
  }
  function modeHeading() {
    pages.mode=ModeRules.describe(game);
    if(page==='mode') $('page-desc').textContent=pages.mode[1];
  }
  function renderPanel() {
    modeHeading();
    watchers = [];
    editor.replaceChildren();
    $('page-title').textContent = pages[page][0];
    $('page-desc').textContent = pages[page][1];
    $('page-desc').classList.toggle('danger', page === 'advanced');
    $('panel').setAttribute('aria-labelledby', 'tab-' + page);
    for (const tab of document.querySelectorAll('[data-page]')) {
      const yes = tab.dataset.page === page;
      tab.setAttribute('aria-selected', String(yes));
      tab.tabIndex = yes ? 0 : -1;
    }
    if (page === 'basic') {
      basic();
      Extras.basic(editor, game, changed, watchers);
    } else if (page === 'advanced') advanced();
    else if(page==='mode') ModeUI.mode(editor,game,changed,modeHeading);
    else if(page==='market') MarketUI.mount(editor,game,changed);
    else heroPage();
    summary();
  }
  const maximizeDialog = $('maximize-dialog');
  $('maximize-page').onclick = () => {
    if (!game || busy) return;
    $('maximize-message').textContent = page==='mode' ? ModeRules.message(game) : R.maximizeMessage(page);
    maximizeDialog.showModal();
  };
  $('cancel-maximize').onclick = () => maximizeDialog.close();
  $('confirm-maximize').onclick = () => {
    maximizeDialog.close();
    try { game.maximizePage(page); } catch(error) { say(error.message,true); return; }
    renderPanel();
    say('已应用到' + pages[page][0] + '。');
  };
  const tabs = [...document.querySelectorAll('[data-page]')];
  tabs.forEach((tab, i) => {
    tab.onclick = () => {
      page = tab.dataset.page;
      renderPanel();
    };
    tab.onkeydown = (e) => {
      const j =
        e.key === 'ArrowRight'
          ? (i + 1) % tabs.length
          : e.key === 'ArrowLeft'
            ? (i + tabs.length - 1) % tabs.length
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? tabs.length - 1
                : -1;
      if (j >= 0) {
        e.preventDefault();
        tabs[j].click();
        tabs[j].focus();
      }
    };
  });
  async function nextPaint() {
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  }
  function displayCode(code) {
    currentCode = code;
    codeBox.value = code;
    codeBox.setSelectionRange(0, 0);
    codeBox.scrollTop = 0;
    codeBox.scrollLeft = 0;
    typedCode = false;
  }
  function loadDocument(doc, code, status) {
    const next = new R.GameSave(doc, maxAbility);
    importedLevelLabels = levelLabelsAtImport(next);
    ModeUI.resetPanels();
    game = next;
    importedCode = code; importedName = next.clubName;
    displayCode(code);
    lastAction = status;
    selected = '';
    roleFilter = 'all';
    renderPanel();
  }
  CareerSetup.mount(
    () => !!game || !!codeBox.value.trim(),
    record => {
      const json = JSON.stringify(record);
      const code = ArchiveCodec.pack(json);
      page = 'basic';
      loadDocument(new ArchiveCodec.SourceJSON(json), code, '已生成首周存档');
      say('已生成「' + game.clubName + '」的首周存档，可复制长码或继续修改。');
    }
  );
  $('import').onclick = async () => {
    if (busy) return;
    const input = codeBox.value;
    if (!input.trim()) {
      say('请先粘贴存档码。', true);
      codeBox.focus();
      return;
    }
    busy = true;
    codeBox.readOnly = true;
    summary();
    const compact = input.replace(/\s/g, '');
    const fromCloud = !/^OWEM1\./i.test(compact);
    $('code-state').textContent = fromCloud ? '正在读取云存档…' : '正在读取存档…';
    say();
    try {
      await nextPaint();
      const code = fromCloud ? await GameCloud.download(input) : compact;
      const doc = ArchiveCodec.unpack(code);
      loadDocument(doc, code, fromCloud ? '云存档已转为长码' : '已导入');
      say('已导入「' + game.clubName + '」，共 ' + game.roster.length + ' 名签约选手。');
    } catch (e) {
      say(e.message || '导入失败，请检查存档码。', true);
    } finally {
      busy = false;
      codeBox.readOnly = false;
      summary();
    }
  };
  $('export').onclick = async () => {
    if (!game || busy) return;
    if (game.potentialConflicts.size) {
      const names = [...game.potentialConflicts].map(id => Season.name(game.state,id))
        .join('、');
      say(names + ' 的加权能力仍超过 ' + maxAbility + '。请在进阶修改或转会市场降低能力，使其潜力下限回到可设置范围。', true);
      return;
    }
    busy = true;
    codeBox.readOnly = true;
    summary();
    say('正在生成存档码…');
    try {
      ModeRules.validate(game);
      const json = Retirement.exportJSON(game);
      R.validateRecord(JSON.parse(json));
      await nextPaint();
      const unchanged = json === game.doc.text;
      const code = unchanged ? currentCode : ArchiveCodec.pack(json);
      const next = new R.GameSave(new ArchiveCodec.SourceJSON(json), maxAbility);
      next.beforeProtect = game.beforeProtect;
      next.revivalChoices = game.revivalChoices;
      if (!game.seasonProtection?.size) next.pausedProtection = game.pausedProtection;
      const settled = game.seasonProtection?.size;
      displayCode(code);
      lastAction = '已导出 · ' + numberLabel(code.length) + ' 字符';
      game = next;
      renderPanel();
      say(settled ? '已开启本赛季转会期并完成退役结算，日期和周数未变。可复制或下载新存档码。' : unchanged ? '存档内容未变，已沿用原长码，可以全选复制或下载。' : '新存档码已写入上方输入框，可以全选复制或下载。');
    } catch (e) {
      say(e.message || '生成失败，请重新核对输入。', true);
    } finally {
      busy = false;
      codeBox.readOnly = false;
      summary();
    }
  };
  codeBox.oninput = () => {
    typedCode = codeBox.value !== currentCode;
    say();
    summary();
  };
  $('copy').onclick = async () => {
    codeBox.focus();
    codeBox.select();
    const code = currentCode;
    const copySelection = () => {
      try {
        return document.execCommand('copy');
      } catch {
        return false;
      }
    };
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(code);
      else if (!copySelection()) throw Error();
      say('已全选并复制存档码。');
    } catch {
      codeBox.focus();
      codeBox.select();
      if (copySelection()) say('已全选并复制存档码。');
      else say('存档码已全选，请按 Ctrl+C 或使用系统复制命令。');
    }
  };
  $('download').onclick = () => {
    const open = $('formats').hidden;
    $('formats').hidden = !open;
    $('download').setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.download')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('formats').hidden) {
      closeMenu();
      $('download').focus();
    }
  });
  $('save-original').onclick = () => download('txt', true);
  function download(format, original=false) {
    if (!game || (original ? !importedCode : typedCode || game.doc.edits.size || game.seasonProtection?.size || !currentCode)) return;
    try {
      const bytes = format === 'txt' ? ArchiveCodec.txt(original ? importedCode : currentCode) : ArchiveCodec.docx(currentCode);
      const mime =
        format === 'txt'
          ? 'text/plain;charset=utf-16le'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const url = URL.createObjectURL(new Blob([bytes], { type: mime })),
        a = el('a');
      const safeName = (original ? importedName : game.clubName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 50) || '俱乐部';
      a.href = url;
      a.download =
        (original ? '导入原码_' : '存档码_') + safeName + '_第' + String(game.state.week ?? '').replace(/\D/g, '') + '周.' + format;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say(original ? '已另存导入的原码（TXT），当前修改已保留。' : '已生成 ' + format.toUpperCase() + ' 存档文件。');
    } catch (e) {
      say(e.message || '文件生成失败。', true);
    }
    closeMenu();
  }
  $('save-txt').onclick = () => download('txt');
  $('save-docx').onclick = () => download('docx');
  renderPanel();
})();
