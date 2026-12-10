/* The fixtures are local opening saves from the six regional career setups. */
const CareerSetup = (() => {
  'use strict';
  const regions = { cn: '国服', kr: '韩国', jp: '日本', pac: '太平洋', na: '北美', emea: '欧洲中东非' };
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
  const presets = {
    零度: 'ZRO', 摩天轮: 'FRW', 山海经: 'SHJ', 号角: 'BGL', 灯塔: 'LHS',
    海盐: 'SLT', 橘子海: 'ORS', 薄荷: 'MIN', 大熊座: 'URS', 风车: 'WML',
    极夜: 'PNT', 霓虹: 'NEO', 锋芒: 'BLD', 钢铁洪流: 'STL', 量子跃迁: 'QNT'
  };
  let data;

  function opening() {
    if (!data) {
      const bytes = Uint8Array.from(atob(CAREER_OPENING), char => char.charCodeAt(0));
      data = JSON.parse(new TextDecoder().decode(pako.ungzip(bytes)));
      data.overseasFreeAgents = new Set(data.overseasFreeAgents);
    }
    return data;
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
    if (region !== 'cn' || !opening().overseasFreeAgents.has(player.id)) return 1;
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
  function openingSalary(player, region, seed) {
    if (player.contract) return player.contract.salary;
    const rating = Math.round(ability(player));
    const reputation = opening().base.state.teams.club.reputation;
    const base = Math.max(3, Math.round(8 * 1.13 ** (rating - 60)));
    const gap = Math.min(40, Math.max(0, rating - 55 - reputation));
    const domesticAsk = Math.round(base * (1 + gap / 30));
    const ask = Math.round(domesticAsk * overseasMultiplier(player, rating, region, seed));

    const priorities = contractPriorities(player, rating);
    const weight = key => key === priorities[0] ? 1.6 : key === priorities[1] ? 1.3 : 1;
    const security = player.age <= 21 && !priorities.includes('security') ? 1 : 2;
    const fame = Math.min(6, Math.max(-8, (reputation - Math.max(0, (rating - 70) * 3)) * 0.3));
    const contractScore = 100 + (-6 * weight('role') + security * weight('security') + fame * weight('ambition'));
    // Quick-sign clears the upper acceptance threshold (106) by half a point.
    return Math.max(ask, Math.ceil(ask + (106.5 - contractScore) * (ask / (100 * weight('money')))));
  }

  function create(settings, roster, seed = randomSeed()) {
    const {region, name, short, emblem, shape, color, difficulty = 'normal'} = settings;
    if (!name || !short || !Object.hasOwn(regions, region) || !Object.hasOwn(emblems, emblem) ||
        !Object.hasOwn(shapes, shape) || !/^#[0-9a-f]{6}$/i.test(color)) {
      throw Error('请填写队名和简称，并选择有效的赛区、队徽和队色。');
    }
    if (!Object.hasOwn(funding, difficulty)) throw Error('请选择有效的初始资金档位。');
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

    if (roster.size > 8) throw Error('首周阵容最多 8 人。');
    const byRole = {tank: [], dps: [], support: []};
    for (const [id, salary] of roster) {
      const player = state.players[id];
      if (!player || !Number.isInteger(salary) || salary < 1 || salary > 9999) {
        throw Error('请检查预签选手与合同年薪（1–9999 万）。');
      }
      player.teamId = state.club.teamId;
      player.contract = {salary, until: state.season + 1, promise: null};
      player.tenure = 0;
      byRole[player.role].push(id);
    }
    if (byRole.tank.length && byRole.dps.length >= 2 && byRole.support.length >= 2) {
      state.club.lineup = [byRole.tank[0], ...byRole.dps.slice(0, 2), ...byRole.support.slice(0, 2)];
    }
    return {summary, state};
  }

  function mount(hasCurrent, loadCareer) {
    const $ = id => document.getElementById(id);
    const setup = $('career-setup'), form = $('career-form'), replace = $('career-replace');
    const picked = new Map();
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
    function selectedSalary(id) {
      return picked.get(id) ?? openingSalary(opening().base.state.players[id], $('career-region').value, seed);
    }
    function renderPicked() {
      const out = $('career-picked');
      out.replaceChildren();
      $('career-roster-count').textContent = picked.size + ' / 8';
      for (const id of picked.keys()) {
        const row = node('div', ''), salaryLabel = node('label', '年薪（万）');
        const name = PLAYER_HANDLES[id];
        row.className = 'career-player selected-player';
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '1';
        input.max = '9999';
        input.required = true;
        const salary = selectedSalary(id);
        input.value = Number.isFinite(salary) ? String(salary) : '';
        input.setAttribute('aria-label', name + '年薪（万）');
        input.oninput = () => picked.set(id, input.valueAsNumber);
        salaryLabel.append(input);
        const remove = button('移除', () => {
          picked.delete(id);
          renderPicked();
          renderMarket();
        });
        remove.setAttribute('aria-label', '移除 ' + name);
        row.append(node('strong', name), salaryLabel, remove);
        out.append(row);
      }
    }

    function renderMarket() {
      if (!records) {
        const {players, teams} = opening().base.state;
        records = Object.values(players).map(p => {
          const name = PLAYER_HANDLES[p.id];
          const team = teams[p.teamId]?.name || '自由选手';
          const score = ability(p);
          return {p, name, team, score, search: [name, p.id, team, teams[p.teamId]?.short || ''].join(' ').toLowerCase()};
        }).sort((a, b) => b.score - a.score || collator.compare(a.name, b.name));
      }
      const query = $('career-search').value.trim().toLowerCase(), role = $('career-role').value;
      const hits = records.filter(r => (!role || r.p.role === role) && r.search.includes(query));
      const pages = Math.max(1, Math.ceil(hits.length / pageSize));
      page = Math.min(Math.max(0, page), pages - 1);
      const results = $('career-results');
      results.replaceChildren();
      for (const {p, name, team, score} of hits.slice(page * pageSize, (page + 1) * pageSize)) {
        const row = node('div', ''), label = node('div', '');
        row.className = 'career-player';
        label.append(node('strong', name), node('small', EditorModel.roles[p.role] + ' · ' + team));
        const pick = button(picked.has(p.id) ? '已预签' : '预签', () => {
          if (picked.has(p.id) || picked.size >= 8) return;
          picked.set(p.id, null);
          renderPicked();
          renderMarket();
        });
        pick.disabled = picked.has(p.id) || picked.size >= 8;
        pick.setAttribute('aria-label', (picked.has(p.id) ? '已预签 ' : '预签 ') + name);
        row.append(label, node('span', '能力 ' + Math.round(score)), pick);
        results.append(row);
      }
      if (!hits.length) results.append(node('p', '没有匹配的选手。'));
      $('career-page').textContent = hits.length + ' 名 · ' + (page + 1) + ' / ' + pages + ' 页';
      $('career-prev').disabled = page === 0;
      $('career-next').disabled = page + 1 === pages;
    }

    for (const [id, label] of Object.entries(regions)) $('career-region').add(new Option(label, id));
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
    for (const [name, short] of Object.entries(presets)) $('career-preset').add(new Option(name + ' · ' + short, name));
    $('career-preset').add(new Option('自定义名称', ''));
    $('career-preset').onchange = () => {
      const name = $('career-preset').value;
      $('career-name').readOnly = $('career-short').readOnly = !!name;
      $('career-name-note').hidden = !!name;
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
    $('career-region').onchange = renderPicked;
    setup.ontoggle = () => { if (setup.open) { renderPicked(); renderMarket(); } };
    for (const field of ['search','role']) $('career-' + field).oninput = () => { page = 0; renderMarket(); };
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
        const roster = new Map(Array.from(picked.keys(), id => [id, selectedSalary(id)]));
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
  return {mount, create};
})();

