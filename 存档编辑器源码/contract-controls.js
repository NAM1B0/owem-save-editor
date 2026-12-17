const ContractControls = (() => {
  'use strict';
  const C=Contracts;
  let fieldCount=0;
  function node(tag,cls,text) {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (text!==undefined) el.textContent=text;
    return el;
  }
  function pick(entries, value) {
    const select=node('select');
    for (const [key,text] of entries) select.add(new Option(text,key));
    if (value!=null) select.value=value;
    return select;
  }
  function field(text,input) {
    const wrap=node('div','deal-field'),label=node('label','',text);
    if (!input.id) input.id='deal-field-'+(++fieldCount);
    label.htmlFor=input.id;
    wrap.append(label,input);
    return wrap;
  }
  function amount(max,step=1) {
    const el=node('input');
    Object.assign(el,{type:'number',min:'0',max:String(max),step:String(step),required:true});
    el.inputMode=step===1?'numeric':'decimal';
    el.oninput=()=>{
      const value=el.valueAsNumber;
      if (value<0) el.value='0';
      else if (value>max) el.value=String(max);
    };
    return el;
  }
  function action(text,fn) {
    const el=node('button','deal-button',text);
    el.type='button'; el.onclick=fn;
    return el;
  }
  function buttons(form,label,save,cancel) {
    const row=node('div','deal-buttons'),confirm=node('button','deal-button deal-primary',label);
    confirm.type='submit';
    const message=node('p','deal-error');
    message.setAttribute('role','alert');
    row.append(confirm,action('取消',cancel)); form.append(row,message);
    form.onsubmit=e=>{
      e.preventDefault();
      try {save();} catch (error) {message.textContent=error.message;}
    };
  }
  function storage(game,changed) {
    const path=EditorModel.clubPath('storeLevel');
    const input=game
      ? pick([0,1,2,3].map(n=>[n,'每种 '+(9+3*n)+' 件']),Number(game.number(path)))
      : pick([['','—']]);
    input.id='warehouse-capacity';
    input.disabled=!game;
    if (game) input.onchange=()=>{
      if (input.value==='0' && game.doc.original(path)===undefined) game.doc.reset(path);
      else game.setNumber(path,input.value);
      changed();
    };
    return field('仓库容量',input);
  }
  function sponsorForm(game,slot,current,finish,cancel) {
    const form=node('form','deal-form'),grid=node('div','deal-fields');
    const options=C.brands(game,slot);
    let original=C.brandOf(current);
    if (current && !original) original={id:current.brand ?? current.name,name:current.name,
      item:current.item ?? 'energy',category:current.category,slots:[slot]};
    if (original && !options.includes(original)) options.unshift(original);
    const pool=C.offers(game,slot).rows;
    const brandSelect=pick(options.map(b=>[b.id,b.name]),original?.id ?? pool[0]?.id);
    brandSelect.required=true;
    const weekly=amount(9999,0.1),bonus=amount(99999),item=pick(EditorModel.items);
    const goalSelect=pick([['','游戏默认']]);
    const defaultGoal=goalSelect.options[0];
    const seriesGoals=node('optgroup');
    seriesGoals.label='赢系列赛';
    goalSelect.append(seriesGoals);
    for (const goal of C.goalOptions(game)) {
      const group=goal.goal==='wins'?seriesGoals:goalSelect;
      group.append(new Option(goal.label,goal.key));
    }
    const goalField=field('赛季目标',goalSelect);
    goalField.classList.add('deal-goal');
    const details=node('p','deal-detail'),hint=node('p','deal-note');
    const selected=()=>options.find(b=>b.id===brandSelect.value);
    function refresh() {
      const b=selected();
      if (!b) return;
      const same=b===original;
      const d=same?current:C.defaultDeal(game,slot,b);
      weekly.value=d.weekly; bonus.value=d.bonus;
      item.value=d.item ?? b.item;
      defaultGoal.textContent=(same?'当前合同':'游戏默认')+' · '+C.goalText(d);
      details.textContent='行业：'+(b.category ?? '未记录')+' · 可签位置：'+b.slots.map(s=>C.slots[s]).join('、');
      hint.textContent=!same && !pool.includes(b)?'本季未收到这家赞助商的报价，按游戏稳健档估算。':'';
    }
    brandSelect.onchange=refresh;
    grid.append(field('赞助商',brandSelect),
      field('周费（万）',weekly),field('达标奖金（万）',bonus),field('奖励物资',item),goalField);
    form.append(grid,details,hint);
    buttons(form,'保存合同',()=>{
      C.saveDeal(game,slot,selected(),{weekly:weekly.valueAsNumber,bonus:bonus.valueAsNumber,item:item.value},goalSelect.value);
      finish();
    },cancel);
    refresh();
    return form;
  }
  function sponsors(parent,game,changed) {
    const panel=ModeUI.controls.panel('sponsors','contract-panel','赞助合同');
    panel.setAttribute('aria-label','赞助合同');
    if (!game) panel.append(node('p','deal-note','导入存档后，可在各赞助商下查看赛季目标和追加条款。'));
    const brands=node('div','sponsor-sections');
    function refreshBrands() {
      brands.replaceChildren();
      Extras.sponsorBrands(brands,game,changed);
    }
    let closeForm;
    for (const [slot,label] of Object.entries(C.slots)) {
      const box=node('div','deal-row');
      box.dataset.slot=slot;
      panel.append(box);
      // Keep the other slots' unsaved rider inputs intact when this slot changes.
      function render() {
        const read=()=>game && C.active(game).find(d=>C.position(d)===slot);
        const current=read();
        const head=node('div','deal-head'),desc=node('div');
        desc.append(node('strong','',current?label+' · '+current.name:label),
          node('p','deal-note',current?'每周 '+current.weekly+' 万 · 达标 '+current.bonus+' 万':game?'本赛季未签约':'—'));
        head.append(desc);
        box.replaceChildren(head);
        if (game) {
          const edit=action(current?'修改赞助合同':'签约新赞助商',()=>{
            closeForm?.();
            const close=()=>{form.remove();edit.hidden=false;closeForm=null;};
            const form=sponsorForm(game,slot,current,()=>{
              close();
              render();
              refreshBrands();
              changed();
            },close);
            edit.hidden=true;
            closeForm=close;
            head.after(form);
            form.querySelector('select')?.focus({preventScroll:true});
          });
          head.append(edit);
        }
        function refreshTerms() {
          box.querySelector('.deal-terms')?.remove();
          Extras.sponsorTerms(box,game,read(),changed,refreshTerms);
        }
        if (current) Extras.sponsorTerms(box,game,current,changed,refreshTerms);
      }
      render();
    }
    refreshBrands();
    parent.append(brands,panel);
  }
  function listing(parent,game,pl,changed,watchers) {
    const panel=ModeUI.controls.panel('listing','contract-panel','选手挂牌');
    panel.setAttribute('aria-label','选手挂牌');
    let editing=false,refreshBuyer;
    watchers.push(()=>refreshBuyer?.());
    function redraw() {
      refreshBuyer=null;
      panel.replaceChildren(panel.firstElementChild);
      if (!pl) {
        panel.append(node('p','deal-note',game?'当前俱乐部还没有签约选手。':'导入存档后显示选手的挂牌状态与报价。'));
        return;
      }
      if (!C.eligible(game,pl.id)) {
        const reason=CareerSetup.lastDeal(game.state.players[pl.id],pl.id)
          ? ' 合同到期后离队，无法挂牌或新增转会报价。' : ' 当前无法挂牌。';
        panel.append(node('p','deal-note',pl.name+reason));return;
      }
      const listed=C.listing(game,pl.id),bid=listed?.bid;
      const team=bid && game.state.teams[bid.team];
      const head=node('div','deal-head'),desc=node('div'),actions=node('div','deal-buttons');
      desc.append(node('strong','',pl.name),node('p','deal-note',bid?
        (team?.name || CareerSetup.teamShort(team) || bid.team || '未知战队')+' 出价 '+bid.fee+' 万':listed?'已挂牌，等待报价':'未挂牌'));
      if (!editing) {
        if (listed) actions.append(action(bid?'编辑转会费':'新增报价',()=>{editing=true;redraw();}));
        actions.append(action(listed?'撤牌':'挂牌',()=>{
          C.setListed(game,pl.id,!listed);redraw();changed();
        }));
      }
      head.append(desc,actions);panel.append(head);
      if (!editing) return;
      const form=node('form','deal-form'),fee=amount(9999);
      const estimated=C.estimate(game,pl).fee;
      fee.value=bid?.fee ?? estimated;
      let buyer;
      const manual=node('div');
      manual.hidden=true;
      form.append(manual);
      form.append(field('转会费（万）',fee));
      if (bid) form.append(action('使用游戏估价（'+estimated+' 万）',()=>{fee.value=estimated;}));
      const close=()=>{editing=false; redraw();};
      buttons(form,'保存报价',()=>{C.saveBid(game,pl,fee.valueAsNumber,buyer?.value);close();changed();},close);
      const save=form.querySelector('button[type="submit"]');
      // Changing abilities while the form is open can change which teams qualify.
      refreshBuyer=()=>{
        const automatic=C.bidTeam(game,pl)!==null;
        if (manual.hidden===automatic) return;
        manual.hidden=automatic;
        manual.replaceChildren();
        buyer=null;
        save.disabled=false;
        if (automatic) return;
        const teams=Object.entries(game.state.teams)
          .filter(([id])=>C.otherTeam(game,id))
          .map(([id,t])=>[id,t.name || CareerSetup.teamShort(t) || id])
          .sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'));
        if (!teams.length) {
          manual.append(node('p','deal-note','存档中没有其他战队，无法新增报价。'));
          save.disabled=true;
          return;
        }
        buyer=pick([['','请选择战队'],...teams]);
        buyer.required=true;
        manual.append(node('p','deal-note','暂无符合条件的战队，请手动选择买家。'),field('买家',buyer));
      };
      refreshBuyer();
      panel.append(form);
    }
    redraw();parent.append(panel);
  }
  function advanced(parent,game,pl,changed,watchers) {
    const area=node('div','contracts-area');
    listing(area,game,pl,changed,watchers);
    sponsors(area,game,changed);
    parent.append(area);
  }
  return {storage,advanced};
})();
