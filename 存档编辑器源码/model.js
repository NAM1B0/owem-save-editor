const EditorModel = (() => {
  'use strict';
  const attrs = [
    ['aim', '瞄准'],
    ['awareness', '意识'],
    ['positioning', '站位'],
    ['communication', '沟通'],
    ['decisions', '决策'],
    ['composure', '抗压']
  ];
  const weights = {
    tank: [12, 20, 22, 18, 16, 12],
    dps: [30, 16, 18, 10, 12, 14],
    support: [14, 22, 20, 18, 16, 10]
  };
  const roles = { tank: '重装', dps: '输出', support: '支援' };
  const items = [
    ['energy', '能量饮料箱'],
    ['gear', '外设礼包'],
    ['camp', '集训券'],
    ['vod', '比赛录像']
  ];
  const modes = [
    ['Control', '占领要点'],
    ['Hybrid', '攻击/护送'],
    ['Escort', '运载目标'],
    ['Push', '机动推进'],
    ['Flashpoint', '闪点作战']
  ];
  const buildings = [
    ['fans', '粉丝中心'],
    ['training', '训练中心'],
    ['medical', '医疗康复室'],
    ['tactics', '战术室'],
    ['stream', '直播间'],
    ['dorm', '选手公寓'],
    ['analysis', '数据分析室'],
    ['scouting', '球探部'],
    ['business', '商务部']
  ];
  const thresholds = [0, 40, 100, 180, 280, 400, 550, 730, 940, 1200];
  function maximizeMessage(page) {
    const scope = {
      basic: '仓库扩至每种 18 件，四种训练物资各设为 9999。资金、战术点、图池和团队默契、俱乐部声望和等级、选手士气、俱乐部建筑等级都会被设为最高，正在施工的建筑直接完工。\n\n全队选手的队龄设为 9999 周，所有可修改的队友关系设为 100（羁绊），包含替补。',
      advanced: '所有签约选手的瞄准、意识、站位、沟通、决策、抗压和潜力都设为 99。\n\n每名签约选手的疲劳降到 0，年龄降到 1 岁。\n\n不会修改选手合同、挂牌、加薪申请、续约谈判和赞助合同。',
      heroes: '全队所有英雄的熟练度都将提升至 999，包括替补和筛选后未显示的英雄。已超过 999 的原值保留。\n\n保留设置的英雄优先顺序，未设置的选手沿用当前前六。正向剧情加练会保留已有高值，负向事件仍可能降低熟练度。'
    };
    return scope[page] + '\n\n确认后无法撤销此操作。';
  }
  const knownNames = {
    'lp-82565': 'LIP',
    'lp-83063': 'Proper',
    'lp-73889': 'Fielder',
    'lp-103515': 'ChiYo',
    'lp-48803': 'Guxue',
    'lp-126536': 'ZIYAD',
    'lp-133298': 'Alphari',
    'lp-55845': 'Mewtwo',
    'lp-137903': 'suna',
    'lp-108445': 'Pineapple',
    'lp-82148': 'Kaneki',
    'lp-134090': 'Sunzo',
    'lp-95279': 'Mmonk',
    'lp-118301': 'TVNT'
  };
  const clubPath = (...parts) => ['state', 'club', ...parts];
  const playerPath = (id, ...parts) => ['state', 'players', id, ...parts];
  const isRecord = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  function parts(text) {
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(text).trim());
    if (!m || (!m[2] && !m[3])) return null;
    const exp = Number(m[4] || 0);
    if (Math.abs(exp) > 400 || (m[2] + (m[3] || '')).length > 512) return null;
    let n = BigInt((m[2] || '0') + (m[3] || ''));
    let scale = (m[3] || '').length - exp;
    if (scale < 0) {
      n *= 10n ** BigInt(-scale);
      scale = 0;
    }
    while (scale > 0 && n % 10n === 0n) {
      n /= 10n;
      scale--;
    }
    return { n: m[1] === '-' ? -n : n, scale };
  }
  function fixed(n, digits) {
    const negative = n < 0n;
    if (negative) n = -n;
    const s = String(n).padStart(digits + 1, '0');
    const decimal = digits ? s.slice(-digits).replace(/0+$/, '') : '';
    return (negative ? '-' : '') + (digits ? s.slice(0, -digits) : s) + (decimal ? '.' + decimal : '');
  }
  function units(value, digits) {
    const p = parts(value);
    if (!p) return null;
    return p.scale > digits
      ? p.n / 10n ** BigInt(p.scale - digits)
      : p.n * 10n ** BigInt(digits - p.scale);
  }
  function normalize(value, digits, min, max) {
    const n = units(value, digits);
    if (n === null) return null;
    const factor = 10n ** BigInt(digits),
      hi = BigInt(max) * factor,
      lo = BigInt(min) * factor;
    return fixed(n < lo ? lo : n > hi ? hi : n, digits);
  }
  function equalNumber(a, b) {
    const x = parts(a),
      y = parts(b);
    return x && y && x.scale === y.scale && x.n === y.n;
  }
  function displayName(state, id, p) {
    for (const val of [p.name, p.handle, p.nickname, p.displayName, p.ign, p.tag]) {
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    const note = state.negotiations?.[id]?.note;
    const match =
      typeof note === 'string' &&
      /^(.+?)\s*(?:已签约|签下了合同|续约了|接受了报价|同意加盟)[！!。]?$/u.exec(note.trim());
    if (match) return match[1].trim();
    if (typeof PLAYER_HANDLES !== 'undefined' && ArchiveCodec.own(PLAYER_HANDLES, id)) return PLAYER_HANDLES[id];
    return (ArchiveCodec.own(knownNames, id) && knownNames[id]) || id;
  }
  function validateRecord(data) {
    const missing = [];
    const text = x => typeof x === 'string' && x.trim().length > 0;
    const s = data?.state;
    for (const k of ['id','clubName','clubShort','date'])
      if (!text(data?.summary?.[k])) missing.push('summary.' + k);
    if (!text(s?.date)) missing.push('state.date');
    if (!Number.isFinite(s?.week)) missing.push('state.week');
    for (const k of ['club','players','events','teams'])
      if (!isRecord(s?.[k])) missing.push('state.' + k);
    for (const k of ['name','short'])
      if (!text(s?.teams?.club?.[k])) missing.push('state.teams.club.' + k);
    if (missing.length) throw Error('存档缺少字段或格式有误：' + missing.join('、') + '。请保留原码并重新从游戏导出。');
  }
  class GameSave {
    constructor(doc, maxPotential = 9999) {
      validateRecord(doc.data);
      this.doc = doc;
      this.maxPotential = maxPotential;
      const s = doc.data?.state;
      if (
        !isRecord(s?.club) ||
        !isRecord(s.players) ||
        !isRecord(s.teams) ||
        typeof s.club.teamId !== 'string' ||
        !ArchiveCodec.own(s.teams, s.club.teamId) ||
        !isRecord(s.teams[s.club.teamId])
      ) {
        throw new Error('存档缺少俱乐部或选手资料，请使用完整 OWEM1 游戏存档。');
      }
      this.state = s;
      this.teamId = s.club.teamId;
      this.team = s.teams[this.teamId];
      this.clubName = String(this.team.name || doc.data.summary?.clubName || '俱乐部');
      this.manualPotential = new Map();
      this.potentialConflicts = new Set();
      this.cancelledBuilds = new Set();
      this.mapTouched = new Set();
      this.heroPlans = new Map();
      this.refreshRoster();
    }
    refreshRoster() {
      const s = this.state;
      this.roster = Object.entries(s.players)
        .filter(([, p]) => isRecord(p) && p.teamId === this.teamId)
        .map(([id, p]) => ({
          id,
          role: p.role,
          name: displayName(s, id, p),
          heroes: Object.keys(isRecord(p.heroes) ? p.heroes : {})
        }));
      const order = { tank: 0, dps: 1, support: 2 };
      this.roster.sort((a, b) => (order[a.role] ?? 3) - (order[b.role] ?? 3));
    }
    number(path, fallback = '0') {
      const raw = this.doc.raw(path);
      return raw !== undefined && parts(raw) ? raw : fallback;
    }
    setNumber(path, raw) {
      if (equalNumber(raw, this.doc.original(path))) this.doc.reset(path);
      else this.doc.put(path, raw);
    }
    clubLevel() {
      const xp = Number(this.number(clubPath('xp')));
      let level = 1;
      while (level < 10 && xp >= thresholds[level]) level++;
      return level;
    }
    setLevel(level) {
      if (!Number.isInteger(level) || level < 1 || level > 10) return;
      this.setNumber(clubPath('xp'), String(thresholds[level - 1]));
      this.setNumber(clubPath('levelSeen'), String(level - 1));
    }
    mapPath(mode) {
      return clubPath('mappool', 'mastery', mode);
    }
    setMap(mode, num) {
      this.setNumber(this.mapPath(mode), num);
      this.mapTouched.add(mode);
      // Starting saves can have no map-pool object at all. Create a coherent idle training record.
      if (!isRecord(this.state.club.mappool)) {
        for (const [id] of modes) {
          if (!this.mapTouched.has(id)) this.doc.put(this.mapPath(id), '0');
        }
        this.doc.put(
          clubPath('mappool', 'drilled'),
          JSON.stringify({ season: this.state.season, week: this.state.week, modes: [] })
        );
      }
    }
    buildingLevel(id) {
      return Number(this.number(clubPath('base', 'levels', id)));
    }
    jobs() {
      const raw = this.doc.raw(clubPath('base', 'builds'));
      if (!raw) return [];
      const q = JSON.parse(raw);
      return Array.isArray(q) ? q : [];
    }
    setBuilding(id, level) {
      if (!Number.isInteger(level) || level < 0 || level > 5) return;
      const path = clubPath('base', 'levels', id);
      const old = Number(this.doc.original(path) || 0);
      const current = this.buildingLevel(id);
      const originalJobs = this.doc.original(clubPath('base', 'builds'));
      if (level === old) this.doc.reset(path);
      else if (level === 0) this.doc.put(path, undefined);
      else this.setNumber(path, String(level));
      if (originalJobs && originalJobs.trimStart().startsWith('[')) {
        if (level === old && !(level === 0 && current === 0)) this.cancelledBuilds.delete(id);
        else this.cancelledBuilds.add(id);
        const jobs = ArchiveCodec.arrayTokens(originalJobs);
        const kept = jobs.filter((token) => !this.cancelledBuilds.has(JSON.parse(token)?.id));
        const jobPath = clubPath('base', 'builds');
        if (kept.length === jobs.length) this.doc.reset(jobPath);
        else this.doc.put(jobPath, '[' + kept.join(',') + ']');
      } else if (level > 0) {
        this.doc.put(clubPath('base', 'builds'), '[]');
        if (this.doc.original(clubPath('base', 'started')) === undefined)
          this.doc.put(clubPath('base', 'started'), '0');
      }
    }
    weighted(pl) {
      const w = weights[pl.role];
      if (!w) return null;
      const values = attrs.map(([key]) => parts(this.number(playerPath(pl.id, 'attributes', key))));
      const scale = Math.max(...values.map((v) => v.scale));
      const sum = values.reduce(
        (total, v, i) => total + v.n * 10n ** BigInt(scale - v.scale) * BigInt(w[i]),
        0n
      );
      const divisor = 100n * 10n ** BigInt(scale);
      return {
        min: Number((sum + divisor - 1n) / divisor),
        display: fixed((sum * 100n + divisor / 2n) / divisor, 2)
      };
    }
    syncPotential(pl) {
      const path = playerPath(pl.id, 'potential');
      const editedAttrs = attrs.some(([k]) =>
        this.doc.edits.has(JSON.stringify(playerPath(pl.id, 'attributes', k)))
      );
      const manual = this.manualPotential.get(pl.id);
      if (!editedAttrs && manual === undefined) {
        this.potentialConflicts.delete(pl.id);
        this.doc.reset(path);
        return;
      }
      const desired = manual ?? this.doc.original(path) ?? '0';
      const floor = this.weighted(pl)?.min ?? 0;
      if (floor > this.maxPotential) {
        this.potentialConflicts.add(pl.id);
        return;
      }
      this.potentialConflicts.delete(pl.id);
      const d = parts(desired) ?? { n: 0n, scale: 0 };
      if (d.n < BigInt(floor) * 10n ** BigInt(d.scale)) this.setNumber(path, String(floor));
      else if (manual !== undefined) this.setNumber(path, manual);
      else this.doc.reset(path);
    }
    setAttribute(pl, key, value) {
      this.setNumber(playerPath(pl.id, 'attributes', key), value);
      this.syncPotential(pl);
    }
    setPotential(pl, value) {
      const orig = this.doc.original(playerPath(pl.id, 'potential'));
      if (equalNumber(orig, value)) this.manualPotential.delete(pl.id);
      else this.manualPotential.set(pl.id, value);
      this.syncPotential(pl);
    }
    maximizePage(page) {
      if (page === 'mode') return ModeRules.maximize(this);
      if (page === 'basic') {
        this.setNumber(clubPath('cash'), '999999');
        this.setNumber(clubPath('tp'), '99999');
        this.setNumber(clubPath('storeLevel'), '3');
        for (const [key] of items) this.setNumber(clubPath('items', key), '9999');
        for (const [key] of modes) this.setMap(key, '100');
        for (const key of ['cohesion', 'reputation'])
          this.setNumber(['state', 'teams', this.teamId, key], '100');
        for (const pl of this.roster) this.setNumber(playerPath(pl.id, 'morale'), '100');
        Squad.maximize(this);
        if (this.clubLevel() < 10) this.setLevel(10);
        for (const [key] of buildings)
          if (this.buildingLevel(key) !== 5) this.setBuilding(key, 5);
      } else if (page === 'advanced') {
        for (const pl of this.roster) {
          if (weights[pl.role]) {
            for (const [key] of attrs) this.setAttribute(pl, key, '99');
            this.setPotential(pl, '99');
          }
          this.setNumber(playerPath(pl.id, 'fatigue'), '0');
          this.setNumber(playerPath(pl.id, 'age'), '1');
        }
      } else if (page === 'heroes') {
        HeroRules.maximize(this);
      }
    }
    heroIds(pl) {
      if (pl.heroes.length) return pl.heroes;
      return Object.keys(HERO_CATALOG).filter((id) => HERO_CATALOG[id].role === pl.role);
    }
  }
  return {
    GameSave, validateRecord, displayName,
    maximizeMessage,
    attrs,
    weights,
    roles,
    items,
    modes,
    buildings,
    thresholds,
    clubPath,
    playerPath,
    parts,
    fixed,
    units,
    normalize
  };
})();
