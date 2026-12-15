// The game uses stable descending sort on heroes. Store only order and mastery
// in OWEM1. The adjustment switch belongs to this editor.
const HeroRules = (() => {
  'use strict';
  const R = EditorModel, limit = 999, count = 6;
  const path = (pl, ...ids) => R.playerPath(pl.id, 'heroes', ...ids);
  const raw = (g, pl, hero) => g.number(path(pl, hero));
  const valid = value => {
    const p = R.parts(value);
    return p && p.n >= 0n && p.n <= BigInt(limit) * 10n ** BigInt(p.scale);
  };
  function check(g, pl, picks) {
    const ids = g.heroIds(pl);
    if (!Array.isArray(picks) || picks.length !== Math.min(count, ids.length) ||
        new Set(picks).size !== picks.length || picks.some(h => !ids.includes(h)))
      throw Error('请为每个优先位选择不同的本位置英雄。');
  }
  function ranked(g, pl) {
    const plan = g.heroPlans.get(pl.id);
    const ids = [...new Set([...(plan?.picks || []), ...g.heroIds(pl)])];
    const values = new Map(ids.map(h => [h, Number(raw(g, pl, h))]));
    return ids.sort((a, b) => values.get(b) - values.get(a));
  }
  function preferred(g, pl) {
    const plan = g.heroPlans.get(pl.id);
    if (plan) return plan.picks;
    // A native save lists heroes in catalog order. A custom prefix remains
    // the stored tie-break even when subsequent training changes ranks.
    const ids = pl.heroes, front = ids.slice(0, count);
    const original = Object.keys(HERO_CATALOG).filter(h => ids.includes(h));
    if (original.length === ids.length && front.some((h, i) => h !== original[i]))
      return front;
    return ranked(g, pl).slice(0, count);
  }
  function restore(g, pl, plan) {
    check(g, pl, plan.picks);
    g.doc.reorder(path(pl), plan.picks);
    g.heroPlans.set(pl.id, plan);
  }
  function reset(g, pl) {
    const prev = g.heroPlans.get(pl.id);
    if (!prev) return;
    for (const [hero, value] of Object.entries(prev.before)) {
      if (value === null) g.doc.reset(path(pl, hero));
      else g.setNumber(path(pl, hero), value);
    }
    g.doc.reset(path(pl));
    g.heroPlans.delete(pl.id);
  }
  // Undo the previous automatic raises before computing the next preview.
  // A hero dropped from the six therefore retains its own exact manual value.
  function configure(g, pl, picks, auto) {
    check(g, pl, picks);
    reset(g, pl);
    const before = Object.create(null);
    const pool = g.heroIds(pl);
    if (auto && pool.some(h => !valid(raw(g, pl, h)))) auto = false;
    if (auto) {
      // Compare exact decimal tokens. A tie is enough because the requested
      // keys are serialized first. Include unselected heroes even at slot six.
      const values = pool.map(h => R.parts(raw(g, pl, h)));
      const scale = Math.max(0, ...values.map(v => v.scale));
      const unit = 10n ** BigInt(scale);
      const remaining = new Map(pool.map((h,i) => [h, values[i].n * 10n ** BigInt(scale - values[i].scale)]));
      for (const [i,h] of picks.entries()) {
        const current = remaining.get(h);
        remaining.delete(h);
        let next = 0n;
        for (const score of remaining.values()) if (score > next) next = score;
        if (current >= next) continue;
        // Only the first promotion rounds up. Copy the previous slot's exact
        // token for later promotions, including any raise already made there.
        const target = i === 0 ? String((next + unit - 1n) / unit) : raw(g, pl, picks[i - 1]);
        const key = path(pl, h);
        before[h] = g.doc.raw(key) ?? null;
        g.setNumber(key, target);
      }
    }
    restore(g, pl, {picks: [...picks], auto, before});
  }
  function change(g, pl, index, hero) {
    const plan = g.heroPlans.get(pl.id);
    const picks = [...preferred(g, pl)];
    const other = picks.indexOf(hero);
    if (other === index) return;
    // The index is the final slot. Preserve the relative order of everyone
    // else, including earlier manual choices, when moving in either direction.
    if (other >= 0) picks.splice(other, 1);
    picks.splice(index, 0, hero);
    configure(g, pl, picks.slice(0, count), !!plan?.auto);
  }
  function edit(g, pl, hero, value) {
    if (!valid(value)) throw Error('英雄熟练度须在 0–999 之间。');
    if (!g.heroIds(pl).includes(hero)) throw Error('该选手的英雄池中没有此英雄。');
    // A deliberate manual edit takes precedence over the automatic adjustment.
    const plan = g.heroPlans.get(pl.id);
    if (plan?.auto) {
      plan.auto = false;
      plan.before = {};
    }
    g.setNumber(path(pl, hero), value);
  }
  function maximize(g) {
    for (const pl of g.roster) {
      const picks = preferred(g, pl);
      restore(g, pl, {picks: [...picks], auto: false, before: {}});
      for (const h of g.heroIds(pl)) {
        if (valid(raw(g, pl, h))) g.setNumber(path(pl, h), String(limit));
      }
    }
  }
  function validate(g) {
    for (const {path: p, raw: value, order} of g.doc.edits.values()) {
      if (p[1] !== 'players' || p[3] !== 'heroes') continue;
      if (order) {
        const pl = g.roster.find(v => v.id === p[2]);
        if (!pl) throw Error('请核对默认英雄对应的选手。');
        check(g, pl, order);
      } else if (p.length !== 5 || !valid(value)) throw Error('英雄熟练度须在 0–999 之间。');
    }
  }
  function conflicts(g) {
    const owners = new Map();
    for (const pl of g.roster) {
      const first = ranked(g, pl)[0];
      if (!first) continue;
      if (!owners.has(first)) owners.set(first, []);
      owners.get(first).push(pl.name);
    }
    return [...owners].filter(([, names]) => names.length > 1);
  }
  return {limit, count, raw, valid, ranked, preferred, configure, change, reset, restore, edit, maximize, validate, conflicts};
})();
