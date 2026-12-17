/* The same squad and renewal controls are used in all three editors. */
const SquadUI = (() => {
  'use strict';
  const S = Squad;
  const signed = x => (x > 0 ? '+' : '') + x;
  const pct = x => Number((x * 100).toFixed(6)) + '%';
  const help = {
    mastery: ['英雄熟练度的三套上限',
      ['每周训练 · 最高 107', '训练前的六项能力按位置加权，不取整再加 8，就是本周成长上限。基础能力 96.5 时可练到 104.5。除休息外，训练只提升当前熟练度最高的四个英雄。已有数值高于成长上限时，普通训练会保留原值。'],
      ['剧情加练 · 保留高值', '正向加练仍受剧情额度限制。上限取 99、当前未取整基础能力加 8、该英雄原熟练度三者中的最大值。回声 107 选择「围绕该英雄加练」仍为 107。负向事件仍可能扣减。'],
      ['比赛修正 · 可超过 100', '韩国赛区加 2，再叠加临时状态，缺阵减 8。合计为 0 时使用原值，否则相加后最低 1。主选和备选都适用，赛后不写回，六维另有上限。', ['存档值','赛区及状态','比赛用值'], [
        ['107','国服，无状态','107'],['107','国服，手感 +3','110'],['107','韩国 +2','109'],['107','韩国 +2，状态 −2','107']
      ]],
      ['编辑与更新', '编辑器可输入 0–999，最高保留 14 位小数。游戏更新资料时，能力下调、取整或转位置重建英雄池仍可能改变数值。建议保留原码。']
    ],
    relations: ['队内关系的影响',
      ['关系值从哪里来', '同一对选手共用一个数值。历史同队、国家队或执教经历提供最高 45 点。共同效力每周增加 0.6，最多 30 点，再加剧情修正，总值限制在 −100 至 100。游戏指定的部分组合始终为 0。'],
      ['五档关系', '当前值决定下表中的意向分和每对首发的默契修正。', ['关系','数值','意向','默契'], S.tiers.map(t=>[t.name,t.range,signed(t.intent),signed(t.synergy)])],
      ['签约和续约', '对所有本队队友的意向分求和，限制在 −8 至 +8。加上个人剧情事件意向，四舍五入后限制在 −10 至 +10。合拍或羁绊可解锁「队友情谊」，有羁绊时成功率再提高 15 个百分点。'],
      ['每周士气', '有矛盾队友时基础士气 −1.5。没有矛盾但有羁绊时 +1。同一效果不叠加，首发与替补均计入。士气接近上下限时实际变化会减小。'],
      ['阵容战力和比赛', '首发五人的 10 组默契修正与特殊组合加成合计限制在 −10 至 +10。每点约对应 25 点面板战力，影响胜率预估。比赛中它叠加在基础和图池默契上。当局默契在表现系数中占 20%，在集火配合中占 40%。部分庆祝互动也会检查羁绊。'],
      ['队友离队', '游戏以历史关系和剧情修正重新判断，离队后不再计共同队龄。羁绊队友离队时留队者基础士气 −6、个人意向 −4。合拍时分别为 −3、−2。'],
      ['事件和成长', '关系档位会筛选剧情参与者，也会影响部分比赛互动。重要赛事取胜可使首发之间的关系 +2，连败可能 −1。同职责首发与替补每周可能 −0.15。另有执教经历的职员与选手合拍或羁绊时，训练成长系数最高提高 5% 或 8%。'],
      ['修改后', '编辑器按当前历史和共同队龄倒推剧情修正。后续队龄或剧情会继续改变关系。游戏对该组合再次增减剧情修正时会把修正量限制在 ±80，极端关系值可能回落。']
    ],
    tenure: ['队龄的影响',
      ['共同效力', '队龄以周为单位。两人的共同周数取双方队龄与当前周数减 1 的最小值。每周加 0.6 点关系，满 50 周达到 30 点。首周没有这部分加成。'],
      ['续约与转会', '每满 40 周，续约期望年薪减免 3%，最高 6%。挂牌估价系数为 8% 加上 92% 乘以队龄占 52 周的比例，满 52 周封顶。报价通常在基准价的 85% 至 110% 间浮动，对赌合同基准价减半。修改队龄不追溯已生成的报价。'],
      ['机制门槛', '达到周数后仍需满足各机制的其他条件。', ['队龄','影响'], [
        ['8 周','可能被其他战队挖人'],['12 周','球探评估本队潜力的误差范围减半并向下取整'],
        ['20 周','可进入年末加薪申请筛选'],['40 周','续约减免 3%，解锁元老情分'],
        ['52 周','挂牌估价系数达到 100%'],['80 周','续约减免 6%，元老情分成功率再加 10 个百分点']
      ]],
      ['剧情事件', '新人与老队员的剧情会检查队龄。不同事件可能要求刚加盟不超过 3、6 或 16 周，或至少效力 4、6、12 或 20 周。有些事件还会对照此前剧情发生的周数判断是否新签。修改队龄不会补写过去的比赛和荣誉。']
    ],
    appeal: ['往昔情谊的判定',
      ['每赛季一次', '每名选手每赛季共用一次机会。无论成功还是失败，使用一种后另外两种也不能再用。正常续约需要合同进入最后一年或已开启提前续约，士气至少 25，且本周没有拒绝续约。'],
      ['解锁与成功率修正', '额外修正按百分点相加。', ['类型','条件及修正'], [
        ['冠军记忆','有本队夺冠赛事的出场记录。重视在队感受时 +15。'],
        ['队友情谊','存在合拍或羁绊队友。有羁绊队友时 +15。'],
        ['元老情分','队龄达到 40 周或本队累计出场达到 40 小局。重视长期合同时 +15，队龄达到 80 周另加 10。']
      ]],
      ['成功率', '以 65 士气时的 45% 为基准，士气每高 1 点加 1 个百分点。年薪是第一或第二偏好时分别减 20 或 10 个百分点。承诺首发且本赛季已打至少 12 小局、该选手出场不足 6 次时再减 25 个百分点。最终限制在 10% 至 90%。游戏显示低、中、高的分界为 45% 和 65%。'],
      ['成功条件', '存档种子、选手 ID 和赛季决定本季判定值，三种共用。当前成功率必须严格大于它，相等也算失败。显示值经过舍入，判定使用原始精度。最低整数士气同时考虑 25 点谈判门槛。若最高成功率仍不足，单靠提升士气无法成功。'],
      ['结果与重置', '冠军记忆成功默认 +8，另两种成功默认 +6。失败默认 −5，并消耗 1 点谈判耐心，耗尽则本周拒绝谈判。重置会移除本次加成并恢复机会。若能确认上一次操作为情谊失败，还会补回该次扣除的耐心。'],
      ['自定义加成', '存档只保存本季使用的类型和一个加成值。按钮直接写入对应加成并占用本季机会，不额外扣除耐心或生成谈判台词。游戏将正值显示为已打动，0 或负值显示为未打动。未写入的预设不会改变游戏之后的随机判定和默认奖励。']
    ]
  };
  function guide(key) {
    return guideButton(...help[key]);
  }
  function guideButton(title, ...parts) {
    const {el,button} = ModeUI.controls;
    const open = button('?', () => {
      const d = el('dialog','mx-confirm sq-help'), head = el('div','sq-title');
      d.setAttribute('aria-label',title);
      const close = button('关闭',()=>d.close());
      head.append(el('h3','',title),close);
      d.append(head);
      for (const [name,text,cols,lines] of parts) {
        d.append(el('h4','',name),el('p','mx-note',typeof text === 'function' ? text() : text));
        if (cols) {
          const table = el('table');
          for (const [i,cells] of [cols,...lines].entries()) {
            const tr=el('tr');
            for (const v of cells) tr.append(el(i ? 'td':'th','',v));
            table.append(tr);
          }
          d.append(table);
        }
      }
      d.onclose=()=>d.remove();
      document.body.append(d);
      d.showModal();
    });
    open.className = 'sq-question';
    open.setAttribute('aria-label','查看' + title);
    open.title = title;
    return open;
  }
  function basic(g, ties, years, field, watches, selected, choose) {
    const {el,group,note} = ModeUI.controls;
    function explain(parent, key, text) {
      const row = group(parent,'sq-explain mx');
      row.append(note(text),guide(key));
    }
    explain(ties,'relations','队友关系影响签约和续约意向、士气、比赛战力、队友离队反应、往昔情谊和剧情事件。');
    explain(years,'tenure','队龄影响续约时的期望年薪、队友关系和挂牌转会费，也是部分游戏机制和剧情事件的触发条件。');
    const legend = group(ties,'sq-legend mx');
    for (const t of S.tiers) {
      const entry = el('span','',t.name);
      entry.append(el('small','',t.range));
      legend.append(entry);
    }
    const players = g?.roster ?? [];
    const id = players.find(p => p.id === selected)?.id ?? players[0]?.id;
    const bar = group(ties,'mx sq-pick'), label = el('label','','当前选手'), select = el('select');
    label.htmlFor = select.id='relation-player';
    for (const pl of players) select.add(new Option(pl.name,pl.id));
    if (!id) select.add(new Option('—',''));
    select.value = id || '';
    select.disabled = !id;
    select.onchange = () => choose(select.value);
    bar.append(label,select);
    const empty = !g ? '导入或新建存档后，可查看本队选手以往的同队和国家队经历。'
      : players.length < 2 ? '本队至少需要两名选手才能匹配历史队友。'
      : '未查到当前选手与其他在队选手曾在同一战队或国家队效力的记录。';
    teammateNote(ties, g?.state, id, players.map(p => p.id), g?.state.run?.carried, empty);
    if (!id) {
      group(years,'mx').append(note(g ? '当前俱乐部还没有签约选手。' : '导入或新建存档后显示签约选手。'));
      return;
    }
    const relations = group(ties,'fields sq-fields'), tenures = group(years,'fields sq-fields');
    for (const pl of players) {
      const other = pl.id;
      field(tenures,{id:'tenure-'+other,label:pl.name+' · 周',aria:pl.name+'队龄',max:9999,
        read:()=>String(S.tenure(g,other)),write:v=>S.setTenure(g,other,+v)});
      if (id === other) continue;
      const fixed = S.history(id,other) === null;
      const get = () => S.relation(g,id,other);
      const frame = field(relations,{id:'relation-'+other,label:pl.name,aria:pl.name+'关系',min:-100,max:100,
        disabled:fixed,digits:2,watch:true,read:()=>String(+get().toFixed(8)),write:v=>S.setRelation(g,id,other,+v)});
      const tag = el('small','sq-tier');
      frame.querySelector('label').append(tag);
      function refresh() {
        const t = S.tier(get());
        tag.textContent = fixed ? '固定为 0' : t.name;
        tag.dataset.level = t.name;
      }
      refresh();
      watches.push(refresh);
    }
  }

  function switchRow(parent, label, status, checked, disabled, change) {
    const {el,row} = ModeUI.controls;
    const input = el('input','mx-switch');
    input.type='checkbox';
    input.setAttribute('role','switch');
    input.checked=checked;
    input.disabled=disabled;
    if (change) input.onchange=()=>{ if (!change(input.checked)) input.checked=checked; };
    row(parent,label,input);
    if (status !== undefined) {
      input.parentElement.classList.add('sq-switch-row');
      input.before(el('strong','mx-value',status));
      input.setAttribute('aria-description',status);
    }
  }
  function earlySwitch(parent,g,pl,sync,disabled,status) {
    const {button,note,attempt} = ModeUI.controls;
    const c = pl && g.state.players[pl.id].contract, r = c?.raised;
    const last = !!c && c.until <= g.state.season;
    const active = !!r?.early && r.season === g.state.season;
    const change = on => attempt(parent,()=>{ModeRules.editRaise(g,pl.id,'early',on);sync();});
    switchRow(parent,'提前续约资格',status,active && !last,disabled || last,change);
    if (!disabled && last) {
      parent.append(note('合同本赛季到期，可正常续约。'));
      if (active) parent.append(button('清除原档提前续约标记',()=>change(false)));
    }
  }
  function integerInput(label, initial, min, max, apply) {
    const {el}=ModeUI.controls;
    const input=el('input','sq-int');
    input.type='text';input.inputMode=min<0?'text':'numeric';input.autocomplete='off';
    input.setAttribute('aria-label',label);input.title=min+' 至 '+max+' 的整数';
    let last=String(initial);
    input.value=last;
    input.oninput=()=>{
      const raw=input.value.normalize('NFKC').replace(/^−/,'-');
      if (!raw || (raw==='-' && min<0)) return;
      if (!/^-?\d+$/.test(raw)) { input.value=last;return; }
      const value=Math.min(max,Math.max(min,Number(raw)));
      input.value=String(value);
      if (apply(value)!==false) last=input.value;
      else input.value=last;
    };
    input.onblur=()=>{ input.value=last; };
    input.onkeydown=e=>{
      if(e.key==='Enter') {e.preventDefault();input.blur();}
    };
    return input;
  }
  function renewal(parent,g,pl,sync,watches) {
    const {el,contractBox,group,row,value,note,button,attempt,confirmAction}=ModeUI.controls;
    const root=group(parent,'mx sq-renewal');
    const id=pl?.id, p=pl && g.state.players[id];
    const locked=!p?.contract || !!p.contract.temp || CareerSetup.lastDeal(p,id);
    const summary=group(root);
    const talkBox=contractBox(summary,'续约谈判',pl?.name || '—');
    const past=contractBox(summary,'往昔情谊',pl?.name || '—');
    past.querySelector('h3').append(guide('appeal'));
    const a=group(talkBox,'sq-talk'), b=group(past,'sq-appeals');
    const options=group(root,'mx-grid sq-choices');
    function drawChoices(drafts,used,now) {
      const choices=[];
      for (const [key,label] of Object.entries(S.angles)) {
        const badge=locked ? (!g?'未导入':!pl?'暂无选手':'不可续约') : used?.angle===key?'本季已用':'';
        const card=contractBox(options,label,badge);
        const result=value(card,'当前成功率','—');
        const floorLabel=el('span','','解锁条件'), floor=el('strong','mx-value',S.requirements[key]);
        group(card,'mx-row').append(floorLabel,floor);
        const set=button('将士气调整至成功所需最低值',locked?null:()=>change(()=>S.setMinimum(g,pl,key)),locked);
        set.setAttribute('aria-label',label+' · 将士气调整至成功所需最低值');
        group(card,'mx-actions').append(set);
        if (!locked) {
          const live=value(now,label+'成功率','');
          choices.push({key,result,floorLabel,floor,set,live});
        }
        for (const [outcome,title,min,max] of [['success','成功加成',0,999],['failure','失败加成',-999,0]]) {
          const cfg=drafts?.[key];
          const field=integerInput(label+title,cfg?.[outcome] ?? '—',min,max,n=>{
            if (locked) return false;
            cfg[outcome]=n;
            if (used?.angle===key && (used.value>0?'success':'failure')===outcome) {
              return attempt(card,()=>{
                S.writeAppeal(g,id,key,outcome,n);
                b.querySelector('.mx-value').textContent=label+' · '+(n>0?'已打动':'未打动')+'（'+signed(n)+'）';
                sync(false);
              });
            }
            sync(false);
          });
          const item=group(card,'mx-row sq-bonus');
          const text=el('label','',title);
          text.htmlFor=field.id='appeal-'+key+'-'+outcome;
          const apply=button('写入',locked?null:()=>{
            const n=cfg[outcome];
            confirmAction('写入'+label+title+'？',
              '本赛季仅保存一项。将写入 '+signed(n)+' 点续约意向，'+(used?'替换当前记录。':'并占用本季机会。')+
              '仅修改记录，谈判耐心和报价不变。'+(n===0?'游戏把 0 视为未打动。':''),'确认写入',()=>change(()=>S.writeAppeal(g,id,key,outcome,n)));
          },locked);
          field.disabled=locked;
          apply.setAttribute('aria-label','写入'+label+title);
          item.append(text,field,apply);
        }
      }
      return choices;
    }
    if (locked) {
      for (const key of ['本周续约底线','谈判耐心']) value(a,key,'—');
      switchRow(a,'提前续约资格','—',false,true);
      switchRow(a,'解除拒绝加薪惩罚','—',false,true);
      value(a,'剧情事件加成','—');
      a.append(note(!pl ? '请先导入存档并选择签约选手。' : '该选手当前不可续约。'));
      value(b,'本赛季使用情况','—');
      value(b,'所需最低成功率','—');
      b.append(note('三种往昔情谊每名选手每赛季共用一次机会。'));
      drawChoices();
      return;
    }
    const records=(g.appealDrafts ??= {});
    const drafts=(records[id] ??= {});
    const initial=S.used(g,id);
    for(const key of Object.keys(S.angles)) {
      if (!Object.hasOwn(drafts,key)) {
        drafts[key]=S.defaults(key);
        if (initial?.angle===key) drafts[key][initial.value>0?'success':'failure']=initial.value;
      }
    }
    let keep=true, refreshForecast=()=>{};
    function change(fn) {
      return attempt(root,()=>{fn();sync();});
    }
    function draw() {
      a.replaceChildren();b.replaceChildren();options.replaceChildren();
      const info=S.preview(g,pl), t=S.talk(g,id), used=S.used(g,id);
      const c=p.contract, last=c.until<=g.state.season;
      const early=!!c.raised?.early && c.raised.season===g.state.season;
      value(a,'本周续约底线',Number(info.line.toFixed(6))+' 分');
      value(a,'本周谈判状态',t?.status==='refused'?'已拒绝续约':t?'谈判中':g.state.negotiations?.[id]?.status==='signed' && g.state.negotiations[id].kind==='renew'?'已续约':'未开始');
      value(a,'谈判耐心',(t?.patience ?? 3)+' / 3');
      const retain=el('input','sq-check');
      retain.type='checkbox';retain.checked=keep;retain.disabled=!t;
      retain.onchange=()=>{keep=retain.checked;};
      row(a,'保留本次全部报价和还价记录',retain);
      const reset=button('重置本周谈判',()=>{
        const apply=()=>change(()=>S.resetTalk(g,id,keep));
        if (keep) apply();
        else confirmAction('清除本次续约谈判记录？','将删除该选手本次全部报价和还价记录，恢复 3 点耐心并解除本周拒绝续约限制。','确认重置',apply);
      },!t);
      group(a,'mx-actions').append(reset);
      a.append(note('重置后耐心恢复至 3 点，解除本周拒绝续约限制。本周底线保持不变。'));
      earlySwitch(a,g,pl,sync,false,last?'本季正常续约':early?'提前续约中':'未开启');
      if(!last) a.append(note('开启提前续约后，年内未签新合同将视为拒绝加薪，扣除 10 点士气和 6 点续约意向。'));
      const refused = !!c.raised?.refused && !c.raised.ask;
      const relieved = ModeRules.canUndoRelief(g,id);
      const penalty = refused ? '有（意向 −6）' : relieved ? '已解除' : '无';
      switchRow(a,'解除拒绝加薪惩罚',penalty,relieved,!refused && !relieved,
        on=>change(()=>ModeRules.editRaise(g,id,on?'relieve':'undoRelief')));
      if (refused) a.append(note('开启后解除续约意向扣分，已扣除的士气不变。'));
      if (relieved) a.append(note('关闭开关可撤销本次解除，恢复原有的续约意向扣分。'));
      const plot=integerInput('剧情事件加成',S.intent(g,id),-8,8,n=>attempt(a,()=>{
        S.setIntent(g,id,n);sync(false);
      }));
      row(a,'剧情事件加成',plot);
      const actual=value(a,'队友关系 / 合计生效','');
      a.append(note('剧情事件可填 −8 至 +8。与队友关系意向相加，最终限制在 −10 至 +10。'));
      const usage=used?(S.angles[used.angle] || '已使用')+' · '+(used.value>0?'已打动':'未打动')+'（'+signed(used.value)+'）':'未使用 · 剩余 1 次';
      value(b,'本赛季使用情况',usage);
      group(b,'mx-actions').append(button('重置使用次数',()=>change(()=>S.resetAppeal(g,id)),!used));
      b.append(note('每人每赛季共用一次。重置会清除本次加成，单纯重试不会改变结果。可提高士气后再试。以下按当前条件预测。'));
      const morale=value(b,'当前士气','');
      value(b,'所需最低成功率','> '+pct(info.threshold));
      b.append(note('当前成功率必须大于判定值，相等也会失败。按未舍入数值比较。'));
      const promise=note('');b.append(promise);
      const now=group(b,'sq-forecast');
      const warning=note('',true);b.append(warning);
      const choices=drawChoices(drafts,used,now);
      refreshForecast=()=>{
        const v=S.preview(g,pl);
        actual.textContent=signed(v.team)+' / '+signed(Math.max(-10,Math.min(10,Math.round(v.team+S.intent(g,id)))));
        morale.textContent=Number(v.morale.toFixed(4));
        promise.textContent=v.broken?'首发承诺未兑现，成功率降低 25 个百分点。':'';
        promise.hidden=!v.broken;
        warning.textContent=t?.status==='refused'?'本周已拒绝续约，需先重置谈判。':v.morale<25?'士气低于 25，无法进行续约谈判。':
          !last&&!early?'未进入合同最后一年，需开启提前续约才能谈判。':'';
        warning.hidden=!warning.textContent;
        for (const x of choices) {
          const o=v.options.find(o=>o.key===x.key);
          x.result.textContent=o.open?pct(o.chance):'未解锁';
          x.floorLabel.textContent=o.open?'成功所需最低士气':'解锁条件';
          x.floor.textContent=!o.open?o.requirement:o.minimum===null?'士气满值仍无法成功':String(o.minimum);
          x.live.textContent=o.open?pct(o.chance)+' · '+(o.passes?'成功':'失败'):'未解锁';
          x.live.classList.toggle('mx-warning',o.open&&!o.passes);
          x.set.disabled=o.minimum===null || (o.passes && v.morale>=25);
          x.set.title=!o.open?o.requirement:o.minimum===null?'仅提高士气无法成功':x.set.disabled?'已达到所需士气':'';
        }
      };
      refreshForecast();
    }
    draw();
    watches.push(()=>refreshForecast());
    past.append(note('成功加成范围 0 至 999，失败加成范围 −999 至 0。当前已用项的加成修改后直接生效，其余数值为预设。点击「写入」会替换本季唯一记录，游戏按正值判断成功，0 视为未打动。'));
    return draw;
  }
  function teammateNote(parent,s,id,others,carried = s?.run?.carried,empty = '') {
    const matches = id ? Squad.teammates(id,others,carried) : [];
    if (!matches.length && !empty) return;
    const {el,group,note} = ModeUI.controls;
    const block = group(parent,'mx sq-history');
    block.append(el('strong','','历史队友'));
    for (const m of matches) {
      const who = Season.name(s,m.id) + (m.carried ? '（老部下）' : '');
      const how = m.flag ? (m.club ? '曾同队、同属国家队' : '曾同属国家队') : '曾同队';
      block.append(el('div','',who + ' · ' + how));
    }
    block.append(note(matches.length ? '历史关系不保证触发剧情。' : empty));
  }
  return {basic,earlySwitch,renewal,guide,guideButton,teammateNote};
})();
