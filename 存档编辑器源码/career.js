/* The fixtures are local opening saves from the six regional career setups. */
const CareerSetup = (() => {
  'use strict';
  const regions = { cn: '国服', kr: '韩国', jp: '日本', pac: '太平洋', na: '北美', emea: '欧洲中东非' };
  const minRoster = 8, maxRoster = 12;
  const maxContractYears = 99;
  const defaultContractYears = 2;
  const maxContractSalary = 9999;
  const funding = {
    rich: {label: '富豪老板', cash: 900},
    normal: {label: '标准开局', cash: 400},
    hard: {label: '白手起家', cash: 220}
  };
  const emblems = {
    wolf: ['狼', '🐺'], phoenix: ['凤凰', '🔥'], dragon: ['龙', '🐉'], lion: ['狮', '🦁'],
    eagle: ['鹰', '🦅'], tiger: ['虎', '🐯'], shark: ['鲨', '🦈'], fox: ['狐', '🦊'],
    bear: ['熊', '🐻'], cobra: ['眼镜蛇', '🐍'], raven: ['渡鸦', '🐦'], mech: ['机甲', '🤖'],
    bolt: ['闪电', '⚡'], crown: ['王冠', '👑'], valkyrie: ['女武神', '🪽'], kirin: ['麒麟', '✨']
  };
  const shapes = { shield: '盾牌', hex: '六边形', round: '圆章', diamond: '菱形' };
  // The game checks the exact name/short pair on import, including case.
  const presets = Object.freeze({
    长城守望者: 'GWG', 苍穹之刃: 'SKB', 破晓: 'DWN', 风暴之眼: 'EYE', 不夜城: 'NCT', 江南烟雨: 'JNR',
    铁壁: 'IRW', 银河舰队: 'GLX', 雷霆之怒: 'THD', 深蓝: 'DPB', 烈风: 'GST', 星辰大海: 'SEA',
    山海经: 'SHJ', 极夜: 'PNT', 霓虹: 'NEO', 锋芒: 'BLD', 钢铁洪流: 'STL', 量子跃迁: 'QNT',
    零度: 'ZRO', 黑曜石: 'OBS', 琥珀: 'AMB', 流星雨: 'MTR', 天穹: 'SKY', 逆风翻盘: 'CMB',
    满血复活: 'RSP', 一波推进: 'PSH', 绝地反击: 'CTR', 高地守卫: 'HGG', 午夜列车: 'MNX', 晚风: 'EVW',
    灯塔: 'LHS', 火种: 'EMB', 远山: 'FAR', 北极星: 'PLR', 南十字: 'SCX', 白夜: 'WNT',
    号角: 'BGL', 海盐: 'SLT', 橘子海: 'ORS', 薄荷: 'MIN', 大熊座: 'URS', 风车: 'WML',
    摩天轮: 'FRW', 指南针: 'CMP', 纸飞机: 'PPL', 青柠: 'LIM', 回旋镖: 'BMR', 旋转木马: 'CRS'
  });
  const isPreset = (name, short) => Object.hasOwn(presets, name) && presets[name] === short;
  const presetChoices = Object.entries(presets).map(([name, short]) => [name, name + ' · ' + short]);
  const nameWarning = {
    intro: '自定义队名或简称需通过游戏的名称检测，请在导入存档前登录 B 站。',
    browser: '用浏览器打开游戏时，即使已登录 B 站 App，也要在该浏览器里登录 B 站。',
    risk: '检测失败可能影响跨设备导入，建议成对使用预设队名和简称。'
  };
  function renderNameWarning(target, toyNotice = '') {
    const emphasis = document.createElement('strong');
    emphasis.className = 'team-browser-login';
    emphasis.textContent = nameWarning.browser;
    target.replaceChildren(nameWarning.intro, emphasis, nameWarning.risk + toyNotice);
  }
  let data;

  function opening() {
    if (!data) {
      const bytes = Uint8Array.from(atob(CAREER_OPENING), char => char.charCodeAt(0));
      data = JSON.parse(new TextDecoder().decode(pako.ungzip(bytes)));
      data.overseasPlayers = new Set([...data.overseasPlayers, ...data.formerOverseas]);
      data.lastDealPlayers = new Set(data.lastDealPlayers);
      data.domesticPlayers = new Set(data.domesticPlayers);
    }
    return data;
  }

  function lastDeal(p, id = p?.id) {
    return !!p?.lastDeal || !!p?.delisted || opening().lastDealPlayers.has(id);
  }

  function randomSeed() {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }

  function ability(player) {
    const weights = EditorModel.weights[player.role];
    return EditorModel.attrs.reduce((sum, [key], i) => sum + player.attributes[key] * (weights[i] / 100), 0);
  }

  function gameHash(...parts) {
    let hash = 2166136261;
    for (const ch of parts.join('|')) {
      hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0;
    }
    return hash;
  }

  function overseasMultiplier(player, rating, region, seed) {
    if (region !== 'cn' || !opening().overseasPlayers.has(player.id)) return 1;
    const spread = (gameHash(seed, 'price', player.id) % 2001) / 1000 - 1;
    const star = Math.min(1, Math.max(0, (rating - 74) / 10));
    return Math.max(1, 1 + (1.2 + (3.5 - 1.2) * star - 1) * (1 + 0.15 * spread));
  }

  function contractPriorities(player, rating) {
    let state = gameHash('prio', player.id);
    // The game's Mulberry32 draw order is money, role, security, ambition.
    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let x = Math.imul(state ^ (state >>> 15), state | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    }
    const values = {
      money: 1 + next(),
      role: (player.age <= 22 ? 1.6 : 1) * (0.6 + next()),
      security: (player.age >= 27 ? 1.7 : player.age <= 21 ? 0.4 : 1) * (0.6 + next()),
      ambition: (rating >= 78 ? 1.5 : 1) * (0.6 + next())
    };
    return Object.keys(values).sort((a, b) => values[b] - values[a]).slice(0, 2);
  }

  // Market's direct-sign offer for the empty opening club: two seasons, no promised role or bonus.
  function openingSalary(player, region, seed, perks = {}) {
    if (player.contract) return player.contract.salary;
    const rating = Math.round(ability(player));
    const reputation = Math.min(100, opening().base.state.teams.club.reputation + 6 * (perks.rep || 0));
    const base = Math.max(3, Math.round(8 * 1.13 ** (rating - 60)));
    const gap = Math.min(40, Math.max(0, rating - 55 - reputation));
    const domesticAsk = Math.round(base * (1 + gap / 30));
    const ask = Math.round(domesticAsk * (1 - .05 * (perks.scout || 0)) * overseasMultiplier(player, rating, region, seed));

    const priorities = contractPriorities(player, rating);
    const weight = key => key === priorities[0] ? 1.6 : key === priorities[1] ? 1.3 : 1;
    const security = player.age <= 21 && !priorities.includes('security') ? 1 : 2;
    const fame = Math.min(6, Math.max(-8, (reputation - Math.max(0, (rating - 70) * 3)) * 0.3));
    const contractScore = 100 + (-6 * weight('role') + security * weight('security') + fame * weight('ambition'));
    // Quick-sign clears the upper acceptance threshold (106) by half a point.
    return Math.max(ask, Math.ceil(ask + (106.5 - contractScore) * (ask / (100 * weight('money')))));
  }

  function boundSalary(salary) {
    return Math.max(0, Math.min(maxContractSalary, salary));
  }

  function starters(players, ids) {
    const byRole = role => [...new Set(ids)].filter(id => players[id]?.role === role);
    const tank = byRole('tank'), dps = byRole('dps'), support = byRole('support');
    return tank.length && dps.length >= 2 && support.length >= 2
      ? [tank[0], ...dps.slice(0, 2), ...support.slice(0, 2)] : [];
  }

  function create(settings, roster, seed = randomSeed()) {
    const {region, name, short, emblem, shape, color, difficulty = 'normal', capacity = minRoster} = settings;
    if (!name || !short || !Object.hasOwn(regions, region) || !Object.hasOwn(emblems, emblem) ||
        !Object.hasOwn(shapes, shape) || !/^#[0-9a-f]{6}$/i.test(color)) {
      throw Error('请填写队名和简称，并选择有效的赛区、队徽和队色。');
    }
    if (!Object.hasOwn(funding, difficulty)) throw Error('请选择有效的初始资金档位。');
    if (!Number.isInteger(capacity) || capacity < minRoster || capacity > maxRoster) {
      throw Error('选手名单容量须在 8 到 12 人之间。');
    }
    if (roster.size > capacity) throw Error('请手动扩充选手名单容量到预签人数。');
    const template = opening();
    const {summary, state} = structuredClone(template.base);
    Object.assign(state, structuredClone(template.regions[region]));
    Object.assign(state.club, {difficulty, cash: funding[difficulty].cash});
    const now = Date.now();
    state.id = 'c' + now.toString(36) + randomSeed().toString(36);
    state.seed = seed;
    state.createdAt = now;
    Object.assign(summary, { id: state.id, updatedAt: now, clubName: name, clubShort: short, color, emblem, shape });
    Object.assign(state.teams[state.club.teamId], { name, short, region, color, emblem, crestShape: shape });
    for (const mail of state.inbox) {
      mail.title = mail.title.replaceAll('{club}', () => name);
      mail.body = mail.body.replaceAll('{club}', () => name);
    }

    if (capacity > minRoster) state.club.slots = capacity - minRoster;
    for (const [id, selection] of roster) {
      const player = state.players[id];
      if (lastDeal(player, id)) throw Error('该选手不可预签。');
      const salary = typeof selection === 'number' ? selection : selection?.salary;
      const years = selection?.years ?? defaultContractYears;
      if (!player || !Number.isInteger(salary) || salary < 0 || salary > maxContractSalary) {
        throw Error('请检查预签选手与合同年薪（0–' + maxContractSalary + ' 万）。');
      }
      if (!Number.isInteger(years) || years < 1 || years > maxContractYears) {
        throw Error('合同年限须为 1–99 年的整数。');
      }
      player.teamId = state.club.teamId;
      const promise = ModeRules.checkPromise(selection?.promise ?? null);
      player.contract = {salary, until: state.season + years - 1, promise};
      if (selection?.bet) player.contract.bet = ModeRules.betTerms(state.date);
      player.tenure = 0;
    }
    const lineup = starters(state.players, [...roster.keys()]);
    if (lineup.length) state.club.lineup = lineup;
    const record = {summary, state};
    return settings.config ? ModeRules.initialize(record, settings.config, [...roster.keys()]) : record;
  }

  function mount(hasCurrent, loadCareer) {
    const $ = id => document.getElementById(id);
    const setup = $('career-setup'), form = $('career-form'), replace = $('career-replace');
    const rosterCapacity = $('career-capacity'), capacityStatus = $('career-capacity-status');
    const picked = new Map();
    let capacity = minRoster;
    let seed = randomSeed();
    const collator = new Intl.Collator('zh-CN', {numeric: true});
    const pageSize = 12;
    let records, page = 0, creating = false;

    function node(tag, value) {
      const item = document.createElement(tag);
      item.textContent = value;
      return item;
    }
    function button(label, click) {
      const b = node('button', label);
      b.type = 'button';
      b.className = 'button subtle';
      b.onclick = click;
      return b;
    }
    function updateBadge() {
      const emblem = $('career-emblem').value;
      $('badge-symbol').textContent = emblems[emblem][1];
      $('badge-short').textContent = $('career-short').value.trim();
      $('career-badge').dataset.shape = $('career-shape').value;
      $('career-badge').style.setProperty('--team-color', $('career-color').value);
    }
    function marketState() {
      const template = opening();
      return {...template.base.state, ...template.regions[$('career-region').value]};
    }
    const carried = () => mode.config.mode === 'legacy' && mode.config.run.carried;
    const occupied = () => picked.size + Number(!!carried() && !picked.has(carried()));
    function selectedSalary(id) {
      return picked.get(id).salary ?? boundSalary(openingSalary(marketState().players[id], $('career-region').value, seed, mode.config.mode === 'legacy' ? mode.config.run.perks : {}));
    }
    function updateRosterCount() {
      $('career-roster-count').textContent = occupied() + ' / ' + capacity + (carried() ? '（含老部下）' : '');
      capacityStatus.textContent = '';
    }
    const betAll = $('career-bet-all'), regularAll = $('career-regular-all');
    const contractError = $('career-contract-error');
    function changeContracts(bet, ids = [...picked.keys()]) {
      const players = ids
        .filter(id => picked.get(id).bet !== bet)
        .map(id => ({id, name: PLAYER_HANDLES[id], salary: selectedSalary(id)}));
      if (!players.length) return;
      if (players.some(p => !Number.isInteger(p.salary))) {
        contractError.textContent = '请先填写有效的预签年薪。';
        contractError.scrollIntoView({block: 'nearest'});
        return;
      }
      ModeUI.confirmConversion(marketState().date, bet, players, changes => {
        for (const {id, next} of changes) {
          const contract = picked.get(id);
          if (contract && !!contract.bet !== bet) {
            contract.salary = next;
            contract.bet = bet;
          }
        }
        renderPicked();
        mode.salaryChanged();
      }, true);
    }
    betAll.onclick = () => changeContracts(true);
    regularAll.onclick = () => changeContracts(false);

    function contractField(name, caption, key, control) {
      const label = node('label', caption);
      control.dataset.field = key;
      control.setAttribute('aria-label', name + caption);
      label.append(control);
      return label;
    }
    function contractNumber(name, caption, key, current, min, max, apply) {
      const input = document.createElement('input');
      Object.assign(input, {type: 'number', min, max, step: 1, inputMode: 'numeric', required: true});
      input.value = Number.isFinite(current) ? String(current) : '';
      input.oninput = () => {
        const value = input.valueAsNumber;
        const limited = Math.max(min, Math.min(max, Math.trunc(value)));
        if (Number.isFinite(limited) && limited !== value) input.value = String(limited);
        apply(limited);
      };
      return contractField(name, caption, key, input);
    }
    function renderPicked() {
      const out = $('career-picked');
      out.replaceChildren();
      updateRosterCount();
      showEffects(mode.config);
      contractError.textContent = '';
      const count = [...picked.values()].filter(c => c.bet).length;
      betAll.disabled = count === picked.size;
      regularAll.disabled = count === 0;
      $('career-bet-count').textContent = picked.size ? '对赌 ' + count + ' / ' + picked.size : '';
      for (const [id, contract] of picked) {
        const row = node('div', ''), name = PLAYER_HANDLES[id];
        row.className = 'career-player selected-player';
        const salary = contractNumber(name, '年薪（万）', 'salary', selectedSalary(id), 0, maxContractSalary, n => {
          contract.salary = n;
          contractError.textContent = '';
          mode.salaryChanged();
        });
        const years = contractNumber(name, '合同年限', 'years', contract.years, 1, maxContractYears, n => {
          contract.years = n;
        });
        const role = document.createElement('select');
        for (const [key, text] of ModeRules.promiseChoices) role.add(new Option(text, key));
        role.value = contract.promise ?? '';
        role.onchange = () => { contract.promise = role.value || null; };
        const promise = contractField(name, '角色承诺', 'promise', role);
        const toggle = button(contract.bet ? '转为常规合同' : '转为对赌合同', () => changeContracts(!contract.bet, [id]));
        toggle.classList.add('career-switch');
        toggle.setAttribute('aria-label', '将 ' + name + ' ' + toggle.textContent);
        const remove = button('移除', () => {
          picked.delete(id);
          renderPicked();
          renderMarket();
          if (mode.rosterChanged()) capacityStatus.textContent = '阵容换血已取消。请先预签至少五名选手！';
        });
        remove.setAttribute('aria-label', '移除 ' + name);
        remove.classList.add('career-remove');
        const playerLabel = node('strong', name);
        playerLabel.append(node('small', contract.bet ? '对赌合同' : '常规合同'));
        row.dataset.contract = contract.bet ? 'bet' : 'regular';
        row.append(playerLabel, salary, years, promise, toggle, remove);
        out.append(row);
      }
    }

    function showEffects(config) {
      const out = $('career-effects'), legacy = config.mode === 'legacy';
      const old = legacy && config.run.carried;
      const names = ids => ids.map(id => PLAYER_HANDLES[id] + (old === id ? '（老部下）' : '')).join('、');
      const ids = [...new Set([...picked.keys(), ...(old ? [old] : [])])];
      const foreigners = ids.filter(id => $('career-region').value === 'cn' && !isDomestic(id));
      const regular = ids.filter(id => old === id || !picked.get(id)?.bet);
      const hint = text => out.append(ModeUI.controls.note(text));
      out.replaceChildren();
      if (legacy) {
        if (old) hint('老部下 ' + PLAYER_HANDLES[old] + ' 以常规合同加入，不参与预签名单的批量转换。');
        if (config.run.challenges.includes('local') && foreigners.length)
          hint('本土班底 · 已有外援 ' + names(foreigners) + ' 可留队和续约，开局后不能再新签外援。');
      } else if (config.clause === 'local' && foreigners.length) {
        hint('本土阵容 · 外援 ' + names(foreigners) + ' 可以预签。只要有外援上场，游戏复查本赛季出场记录时条款就会失效。');
      } else if (config.clause === 'bet' && ids.length) {
        hint('对赌阵容 · ' + (regular.length ? '常规合同选手 ' + names(regular) + ' 上场一小局就会使条款失效。' : '预签选手均为对赌合同。'));
      } else if (config.clause === 'nobuy') {
        hint('不事买断 · 预签有原战队的选手也不会使条款失效。开局后成功买断才会使条款失效。');
      }
    }

    function candidate(p, name, team, region, pick) {
      const {el, note, button: action} = ModeUI.controls;
      const d = el('dialog','mx-confirm sq-help career-profile');
      const title = el('div','sq-title'), cn = $('career-region').value === 'cn';
      const close = action('关闭',() => d.close());
      close.autofocus = true;
      title.append(el('h3','',name), action(pick.textContent, () => { d.close(); pick.click(); }, pick.disabled), close);
      d.setAttribute('aria-label',name + ' 预签详情');
      d.append(title, note([EditorModel.roles[p.role], regions[region], team, p.id].filter(Boolean).join(' · ')),
        note([p.age + ' 岁', '潜力 ' + p.potential, cn ? (isDomestic(p.id) ? '非外援' : '外援') : '本赛区不限外援',
          p.callUp ? p.callUp + ' 年入伍' : '暂无入伍安排'].join(' · ')));
      const attrs = el('div','career-attrs');
      for (const [key, label] of EditorModel.attrs) attrs.append(el('span','',label + ' ' + p.attributes[key]));
      d.append(attrs);

      SquadUI.teammateNote(d,marketState(),p.id,[...picked.keys(),carried()],carried());

      const table = el('table'), head = el('tr');
      for (const text of ['英雄优先级','熟练度','训练上限']) head.append(el('th','',text));
      table.append(head);
      const limit = Number((ability(p) + 8).toFixed(2));
      // Preserve the original save order when mastery is tied.
      const pool = Object.entries(p.heroes).sort((a,b) => b[1] - a[1]).slice(0, HeroRules.count);
      pool.forEach(([hero, mastery], i) => {
        const tr = el('tr');
        for (const v of [(i + 1) + ' · ' + (HERO_CATALOG[hero]?.name || hero), mastery, limit]) tr.append(el('td','',String(v)));
        table.append(tr);
      });
      d.append(el('h4','','优先英雄'), table, note('普通训练上限按未取整的基础能力加 8 计算。'));
      document.body.append(d);
      d.onclose = () => d.remove();
      d.showModal();
    }

    const marketRegion = $('career-market-region'), marketTeam = $('career-team');
    function updateTeams() {
      const previous = marketTeam.value, teams = new Map();
      for (const {p, team, region} of records) {
        if (p.teamId && (!marketRegion.value || region === marketRegion.value)) teams.set(p.teamId, team);
      }
      marketTeam.replaceChildren(new Option('全部战队',''),new Option('自由选手','free'));
      for (const [id, name] of [...teams].sort((a,b) => collator.compare(a[1], b[1]))) marketTeam.add(new Option(name, id));
      if (previous === 'free' || teams.has(previous)) marketTeam.value = previous;
    }

    function renderMarket() {
      if (!records) {
        const {players, teams} = marketState();
        records = Object.values(players).filter(p => !lastDeal(p)).map(p => {
          const name = PLAYER_HANDLES[p.id];
          const team = teams[p.teamId]?.name || '自由选手';
          const score = ability(p);
          const region = teams[p.teamId]?.region || opening().info.regions[p.id];
          return {p, name, team, region, score, search: [name, p.id, team, teams[p.teamId]?.short || '', teamShort(teams[p.teamId])].join(' ').toLowerCase()};
        }).sort((a, b) => b.score - a.score || collator.compare(a.name, b.name));
        updateTeams();
      }
      const query = $('career-search').value.trim().toLowerCase(), role = $('career-role').value;
      const hits = records.filter(r => (!role || r.p.role === role) && r.search.includes(query)
        && (!marketRegion.value || r.region === marketRegion.value)
        && (!marketTeam.value || (r.p.teamId || 'free') === marketTeam.value));
      const pages = Math.max(1, Math.ceil(hits.length / pageSize));
      page = Math.min(Math.max(0, page), pages - 1);
      const results = $('career-results');
      results.replaceChildren();
      for (const {p, name, team, region, score} of hits.slice(page * pageSize, (page + 1) * pageSize)) {
        const row = node('div', ''), label = node('div', '');
        row.className = 'career-player';
        label.append(node('strong', name), node('small', EditorModel.roles[p.role] + ' · ' + team));
        const isCarry = p.id === carried();
        const pick = button(isCarry ? '老部下' : picked.has(p.id) ? '已预签' : '预签', () => {
          if (picked.has(p.id)) return;
          if (occupied() >= capacity) {
            capacityStatus.textContent = capacity < maxRoster
              ? '已达到 ' + capacity + ' 人的名单上限。请手动扩充选手名单容量后再预签。'
              : '名单容量已达上限 12 人。请先移除一名选手，再预签其他选手。';
            rosterCapacity.scrollIntoView({block: 'center'});
            return;
          }
          picked.set(p.id, {salary: null, years: defaultContractYears, promise: null, bet: false});
          renderPicked();
          renderMarket();
          mode.rosterChanged();
        });
        pick.disabled = isCarry || picked.has(p.id);
        pick.setAttribute('aria-label', (isCarry ? '老部下 ' : picked.has(p.id) ? '已预签 ' : '预签 ') + name);
        const detail = button('详情', () => candidate(p, name, team, region, pick));
        detail.setAttribute('aria-label', '查看 ' + name + ' 的详情');
        row.append(label, node('span', '能力 ' + Math.round(score)), pick, detail);
        results.append(row);
      }
      if (!hits.length) results.append(node('p', '没有匹配的选手。'));
      $('career-page').textContent = hits.length + ' 名 · ' + (page + 1) + ' / ' + pages + ' 页';
      $('career-prev').disabled = page === 0;
      $('career-next').disabled = page + 1 === pages;
    }

    for (const [id, label] of Object.entries(regions)) {
      $('career-region').add(new Option(label, id));
      marketRegion.add(new Option(label, id));
    }
    for (let size = minRoster; size <= maxRoster; size++) {
      rosterCapacity.add(new Option(size + ' 人', String(size)));
    }
    rosterCapacity.value = String(capacity);
    rosterCapacity.onchange = () => {
      const size = Number(rosterCapacity.value);
      if (size < occupied()) {
        rosterCapacity.value = String(capacity);
        capacityStatus.textContent = '已占用 ' + occupied() + ' 个位置。请先移除选手，再降低名单容量。';
        return;
      }
      capacity = size;
      updateRosterCount();
    };
    for (const [id, {label, cash}] of Object.entries(funding)) {
      const choice = node('label', '');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'difficulty';
      radio.value = id;
      radio.defaultChecked = id === 'normal';
      choice.append(node('span', label), node('strong', cash + ' 万'), radio);
      $('career-funds').append(choice);
    }
    for (const [id, [label]] of Object.entries(emblems)) $('career-emblem').add(new Option(label, id));
    for (const [id, label] of Object.entries(shapes)) $('career-shape').add(new Option(label, id));
    const preset = $('career-preset'), nameNote = $('career-name-note');
    for (const [name, label] of presetChoices) preset.add(new Option(label, name));
    preset.add(new Option('自定义名称', ''));
    preset.value = $('career-name').value;
    renderNameWarning(nameNote, document.documentElement.hasAttribute('data-toy-package')
      ? '生成存档时，仅将自定义队名和简称提交给 B 站检测。' : '');
    preset.onchange = () => {
      const name = preset.value;
      $('career-name').readOnly = $('career-short').readOnly = !!name;
      nameNote.hidden = !!name;
      if (name) {
        $('career-name').value = name;
        $('career-short').value = presets[name];
      } else {
        $('career-name').focus();
        $('career-name').select();
      }
      updateBadge();
    };
    for (const field of ['short','emblem','shape','color']) $('career-' + field).oninput = updateBadge;
    updateBadge();
    const mode = ModeUI.setup($('career-mode'), {
      getState: marketState,
      getSeed: () => seed,
      getSigned: () => [...picked.keys()],
      getSalary: selectedSalary,
      showEffects,
      onRoster() {
        renderPicked();
        renderMarket();
        if (picked.has(carried())) capacityStatus.textContent = '老部下已在预签名单中，请移除重复预签。';
        else if (occupied() > capacity) capacityStatus.textContent = '名单已满，请为老部下腾出一个位置。';
      }
    });
    for(const choice of form.querySelectorAll('input[name=difficulty]')) choice.onchange=()=>mode.draw();
    $('career-region').onchange = () => {
      mode.draw();
      records = null;
      page = 0;
      renderPicked();
      renderMarket();
    };
    setup.ontoggle = () => { if (setup.open) { mode.draw(); renderPicked(); renderMarket(); } };
    for (const field of ['search','role','team','market-region']) $('career-' + field).oninput = () => {
      if (field === 'market-region') updateTeams();
      page = 0;
      renderMarket();
    };
    $('career-prev').onclick = () => { page--; renderMarket(); };
    $('career-next').onclick = () => { page++; renderMarket(); };
    $('career-cancel').onclick = () => replace.close();
    async function generate() {
      if (creating) return;
      creating = true;
      $('career-create').disabled = true;
      $('career-status').textContent = '正在生成…';
      try {
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        const settings = Object.fromEntries(['region','name','short','emblem','shape','color'].map(
          key => [key, $('career-' + key).value.trim()]
        ));
        settings.short = settings.short.toUpperCase();
        settings.difficulty = form.elements.namedItem('difficulty').value;
        settings.capacity = capacity;
        settings.config = mode.config;
        const roster = new Map(Array.from(picked, ([id, contract]) => [id, {...contract, salary: selectedSalary(id)}]));
        loadCareer(create(settings, roster, seed));
        seed = randomSeed();
        $('career-status').textContent = '';
        setup.open = false;
        $('console').scrollIntoView({block: 'start'});
      } catch (error) {
        $('career-status').textContent = error.message || '生成失败，请检查开局设置。';
      } finally {
        creating = false;
        $('career-create').disabled = false;
      }
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (creating) return;
      if (hasCurrent()) replace.showModal();
      else generate();
    };
    $('career-accept').onclick = () => { replace.close(); generate(); };
    $('career-search').onkeydown = event => { if (event.key === 'Enter') event.preventDefault(); };
  }
  function isDomestic(id) {
    return opening().domesticPlayers.has(id);
  }
  function teamShort(t) {
    return ({'A()':'AST','C()':'CEL','O()':'OZE','ZG()':'ZG'})[t?.short] || t?.short || '';
  }
  return {mount, create, teamShort, presets, emblems, shapes, regions, info:()=>opening().info, funding, ability, gameHash, overseasMultiplier, isDomestic, lastDeal,
    contractPriorities, openingSalary, starters, presetChoices, isPreset, nameWarning, renderNameWarning, relations: () => opening().relations,
    isFirstWeek(s) {
      const initial = opening().base.state;
      return s.week === 1 && s.phase === initial.phase && s.date === initial.date && s.season === initial.season;
    }};
})();

