const HeroUI = (() => {
  'use strict';
  const H = HeroRules;
  const entry = id => ArchiveCodec.own(HERO_CATALOG, id) ? HERO_CATALOG[id] : null;
  const name = id => entry(id)?.name || id || '—';
  const picture = (img, id) => {
    const src = entry(id)?.image;
    img.hidden = !src;
    if (src && img.getAttribute('src') !== src) img.src = src;
    img.alt = '';
  };
  const describe = value => {
    const p = EditorModel.parts(value);
    return p ? EditorModel.fixed(p.n, p.scale) : '—';
  };
  const compact = value => {
    const full = describe(value);
    return full.replace(/(\.\d{2})\d+$/, '$1…');
  };
  function mount(parent, g, pl, changed, watches, choose) {
    const {el, group, note, button} = ModeUI.controls;
    const section = group(parent, 'mx hp');
    const card = group(section, 'mx-box hp-card');
    const head = group(card, 'mx-head');
    const title = el('h3'), fold = el('button','hp-fold','默认英雄');
    fold.type = 'button';
    title.append(fold);
    head.append(title);
    function expand(open) {
      fold.setAttribute('aria-expanded', String(open));
      card.classList.toggle('hp-folded', !open);
    }
    expand(!g?.heroFolded);
    fold.onclick = () => {
      const open = card.classList.contains('hp-folded');
      if (g) g.heroFolded = !open;
      expand(open);
    };
    if (choose) {
      const player = el('select', 'hp-player');
      player.id = 'hero-player';
      player.setAttribute('aria-label', '默认英雄设置选手');
      for (const p of g?.roster || []) player.add(new Option(p.name + ' · ' + EditorModel.roles[p.role], p.id));
      if (!pl) player.add(new Option('暂无选手', ''));
      player.value = pl?.id || '';
      player.disabled = !pl;
      player.onchange = () => choose(player.value);
      head.append(player);
    } else if (pl) head.append(el('span', 'mx-badge', pl.name));
    const explain = group(card, 'sq-explain hp-explain');
    explain.append(note('普通训练上限为训练前未取整的基础能力加 8，最高 107。正向剧情加练保留已有高值。比赛修正可以超过 100，赛后不写回。'), SquadUI.guide('mastery'));
    Extras.mastery(card, g, pl, watches);
    if (!g || !pl) {
      card.append(note(g ? '签约选手后可设置英雄优先顺序。' : '导入存档后，可为每名签约选手设置六个优先英雄。'));
      return;
    }
    const ids = g.heroIds(pl);
    const slots = group(card, 'hp-slots');
    const controls = ids.slice(0, H.count).map((_, i) => {
      const cell = el('label', 'hp-slot');
      const image = el('img'), label = el('strong'), value = el('span', 'hp-number');
      const picker = el('select');
      picker.id = 'hero-priority-' + (i + 1);
      picker.setAttribute('aria-label', '第' + (i + 1) + '优先英雄');
      const caption = el('span', 'hp-caption');
      caption.append(label, value);
      cell.append(el('span', 'hp-rank', String(i + 1)), image, caption, picker);
      slots.append(cell);
      picker.onchange = () => {
        H.change(g, pl, i, picker.value);
        changed();
      };
      return {cell, image, label, value, picker};
    });
    const bar = group(card,'hp-bar');
    const toggle = el('label','mx-row hp-auto');
    const auto = el('input','mx-switch');
    auto.id = 'hero-auto';
    auto.type = 'checkbox';
    auto.setAttribute('role','switch');
    auto.onchange = () => {
      H.configure(g, pl, H.preferred(g, pl), auto.checked);
      changed();
    };
    toggle.append(auto, el('span','','自动调整熟练度'));
    const reset = button('重置顺序', () => {
      H.reset(g, pl);
      changed();
    });
    reset.id='hero-reset';
    const hint = note('');
    bar.append(toggle, hint, reset);
    const effective = note('', true);
    effective.id = 'hero-effective';
    effective.setAttribute('aria-live','polite');
    card.append(effective);

    const conflicts = note('',true);
    conflicts.id = 'hero-conflicts';
    card.append(conflicts);
    let optionKey;
    function sync() {
      const plan = g.heroPlans.get(pl.id);
      const actual = H.ranked(g, pl);
      const desired = H.preferred(g, pl);
      const differs = desired.some((id,i) => id !== actual[i]);
      const over = actual.some(h => !H.valid(H.raw(g,pl,h)));
      const key = JSON.stringify([desired,actual]);
      for (const [i, c] of controls.entries()) {
        const hero = desired[i], title = name(hero), score = H.raw(g, pl, hero);
        const was = plan && Object.hasOwn(plan.before,hero) ? plan.before[hero] ?? '0' : null;
        if (optionKey !== key) {
          c.picker.replaceChildren();
          for (const h of actual) {
            const rank = desired.indexOf(h);
            c.picker.add(new Option(name(h) + (rank === -1 ? '' : ' · 第 ' + (rank+1) + ' 位'), h));
          }
          c.picker.value = hero;
          picture(c.image, hero);
          c.label.textContent = title;
        }
        c.value.textContent = (was === null ? '' : compact(was) + ' → ') + compact(score);
        c.cell.title = title + ' · ' + (was === null ? '' : describe(was) + ' → ') + describe(score);
        c.cell.classList.toggle('hp-raised', was !== null);
        c.cell.classList.toggle('hp-missed', hero !== actual[i]);
      }
      optionKey = key;
      reset.disabled = !plan;
      auto.checked = !!plan?.auto;
      auto.disabled = !ids.length || !!over;
      hint.textContent = over ? '原档有超过 999 的熟练度，已保留原值。自动调整无法追平该数值。'
        : auto.checked ? '插入英雄后，其余英雄依次顺延。只提升排不到指定位次的英雄。首选补到全池最高值并向上取整，其余补到前一位的熟练度，保留小数。关闭可撤销调整，手动改值会保留调整并关闭开关。'
        : '选中的英雄移到指定位置，其余英雄保持相对顺序。游戏优先选熟练度高的英雄，同值时按这里的顺序选择。';
      hint.classList.toggle('mx-warning', !!over);
      effective.hidden = !differs;
      if (differs) effective.textContent = '熟练度优先，所设顺序未完全生效。实际前六为 ' +
        actual.slice(0,H.count).map(name).join('、') + '。' + (over ? '' : '可开启自动调整。');
      const collisions = H.conflicts(g);
      conflicts.hidden = !collisions.length;
      conflicts.textContent = collisions.length ? '首选重复 · ' +
        collisions.map(([hero, users]) => users.join('、') + ' 都首选' + name(hero)).join('。') + '。' : '';
    }
    sync();
    watches.push(sync);
  }
  return {mount};
})();
