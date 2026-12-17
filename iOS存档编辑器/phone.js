/* Phone presentation. The desktop codec and game model are embedded by build.py. */
window.OWMobile = (() => {
  'use strict';
  const R = EditorModel, cp = R.clubPath, pp = R.playerPath;
  const maxAbility = 99;
  const root = document.getElementById('screen');
  let game = null, token = '', section = 'basic', selected = '', search = '';
  let originalCode = '';
  let imported = null, watches = [], timer, touched = false;
  const positions = new Map();
  const pages = ['basic', 'advanced', 'heroes','mode','market'];
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function send(kind, fields = {}) {
    window.webkit?.messageHandlers?.editor?.postMessage({kind, token, ...fields});
  }
  function feedback(text) {
    const box = document.getElementById('feedback');
    box.textContent = text; box.hidden = !text;
    clearTimeout(timer); timer = setTimeout(() => { box.hidden = true; }, 4800);
  }
  function brief() { return game ? {club: game.clubName, week: game.state.week ?? 0} : null; }
  function snapshot() {
    return {
      edits: [...game.doc.edits.values()].filter(e => !e.order).map(e => [e.path, e.raw ?? null]),
      heroPlans: [...game.heroPlans],
      seasonProtection: [...(game.seasonProtection || [])], pausedProtection: [...(game.pausedProtection || [])],
      beforeProtect: [...(game.beforeProtect || [])], revivalChoices: [...(game.revivalChoices || [])],
      manual: [...game.manualPotential], cancelled: [...game.cancelledBuilds],
      maps: [...game.mapTouched], conflicts: [...game.potentialConflicts],
      selected, anchors:game.perkAnchors||{}, beforeEarly:[...(game.beforeEarly || [])]
    };
  }
  function persist() { if (game) send('draft', {draft: snapshot()}); }
  function load(code, id, draft, tab) {
    const next = new R.GameSave(ArchiveCodec.unpack(code), maxAbility);
    const base = {club: next.clubLevel(), buildings: new Map()};
    const jobs = next.jobs();
    for (const [k] of R.buildings) {
      const n = next.buildingLevel(k), j = jobs.find(j => j?.id === k);
      base.buildings.set(k, j ? '正在升级至'+j.toLevel+'级 · 余'+j.weeksLeft+'周' :
        '目前'+n+'级 · '+(n > 0 ? '已建成' : '未建'));
    }
    let skippedListing = false;
    if (draft) {
      for (const [path, raw] of draft.edits || []) {
        if (!Array.isArray(path) || !path.length || (path[0] !== 'state' && !(path.length===2 && path[0]==='summary' && ['generation','clubName','clubShort','emblem','shape','color'].includes(path[1]))) ||
            !path.every(k => typeof k === 'string') || !(raw === null || typeof raw === 'string')) {
          throw new Error('暂存的修改无法读取。');
        }
        if (raw !== null) JSON.parse(raw);
        // An earlier editor could stage an offer before the game marked a departing player.
        if (path[1] === 'players' && path[3] === 'contract' && path[4] === 'listed' && raw !== null &&
            CareerSetup.lastDeal(next.state.players[path[2]],path[2])) {
          skippedListing = true;
          continue;
        }
        next.doc.put(path, raw === null ? undefined : raw);
      }
      next.perkAnchors=draft.anchors||{};
      next.beforeEarly=new Map(draft.beforeEarly || []);
      ModeRules.refresh(next);
      Season.restore(next);
      next.seasonProtection = new Set(draft.seasonProtection || []);
      next.beforeProtect = new Map(draft.beforeProtect || []);
      next.pausedProtection = new Set(draft.pausedProtection || []);
      next.revivalChoices = new Map(draft.revivalChoices || []);
      for (const [playerId, plan] of draft.heroPlans || []) {
        const pl = next.roster.find(p => p.id === playerId);
        if (!pl) continue;
        HeroRules.restore(next, pl, plan);
        // Reapply current adjustment rules, including for earlier 1.0.7 drafts.
        if (plan.auto) HeroRules.configure(next, pl, plan.picks, true);
      }
      ModeRules.validate(next);
      next.manualPotential = new Map(draft.manual || []);
      next.cancelledBuilds = new Set(draft.cancelled || []);
      next.mapTouched = new Set(draft.maps || []);
      next.potentialConflicts = new Set(draft.conflicts || []);
    }
    // Replace the active session only after the incoming data has been read successfully.
    finishInput();
    game = next; token = id; originalCode = code; imported = base; selected = draft?.selected || next.roster[0]?.id || '';
    if (!next.roster.some(p => p.id === selected)) selected = next.roster[0]?.id || '';
    if (pages.includes(tab)) section = tab;
    positions.clear(); ModeUI.resetPanels(); search = ''; touched = false;
    render(); scrollTo(0,0);
    if (skippedListing) feedback('已恢复其他修改。合同到期离队选手的暂存挂牌和报价已跳过。');
    return brief();
  }
  async function importCode(input, id, tab) {
    const compact = input.replace(/\s/g, '');
    const code = /^OWEM1\./i.test(compact) ? compact : await GameCloud.download(input);
    load(code, id, null, tab);
    return code;
  }
  function finishInput() {
    const focus = document.activeElement;
    if (focus && focus.matches('input, select')) focus.blur();
    if (touched) { touched = false; persist(); }
    return true;
  }
  function changePage(name) {
    if (!pages.includes(name)) return;
    finishInput();
    if (name === section) return;
    positions.set(section, scrollY); section = name; render();
    scrollTo(0, positions.get(section) || 0);
  }
  function changed(saveNow = true) {
    for (const fn of watches) fn();
    touched = true;
    if (saveNow) { touched = false; persist(); }
  }
  function group(parent, key, title) {
    const d=ModeUI.controls.panel(key,'group',title);
    const body=el('div','group-body');
    d.append(body);parent.append(d);return body;
  }
  function help(parent,title,headers,rows,explain) {
    const d = el('details','help'), s=el('summary','',title);
    d.append(s,el('p','',explain));
    const t=el('table'), th=el('thead'), h=el('tr'), b=el('tbody');
    for (const key of headers) { const c=el('th','',key); c.scope='col'; h.append(c); }
    th.append(h);
    for (const row of rows) {const tr=el('tr'); for (const val of row) tr.append(el('td','',String(val))); b.append(tr);}
    t.append(th,b); d.append(t); parent.append(d);
  }
  function numeric(value) {
    const s=String(value).normalize('NFKC').trim();
    return /^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(s) ? s.replace(/,/g,'') : null;
  }
  function field(parent,cfg) {
    const wrap=el('div','field'), top=el('div','field-top');
    const lab=cfg.heroRow?el('button','hero-toggle'):el('label');
    const input=el('input','num'), rng=el('input');
    if(!cfg.heroRow)lab.htmlFor=cfg.id;
    if (cfg.hero?.image) { const pic=el('img'); pic.alt='';pic.src=cfg.hero.image;lab.append(pic); }
    lab.append(el('span','',cfg.label));
    input.id=cfg.id; input.type='text'; input.inputMode=cfg.min<0?'text':cfg.digits?'decimal':'numeric';
    input.setAttribute('enterkeyhint','done'); input.autocomplete='off'; input.spellcheck=false; input.maxLength=68;
    input.setAttribute('aria-label', cfg.label+'数值');
    rng.id=cfg.id+'-slider';rng.type='range';rng.step=cfg.digits===14?'any':cfg.digits===2?'0.01':'1';
    rng.setAttribute('aria-label',cfg.label+'滑动条');
    if(cfg.heroRow) {
      rng.hidden=true;
      lab.type='button';lab.setAttribute('aria-controls',rng.id);lab.setAttribute('aria-expanded','false');
      lab.setAttribute('aria-label',cfg.label+'的熟练度滑动条');
      lab.onclick=()=>{
        const show=rng.hidden;
        for(const other of parent.querySelectorAll('.hero-toggle[aria-expanded="true"]')){
          other.setAttribute('aria-expanded','false');
          document.getElementById(other.getAttribute('aria-controls')).hidden=true;
        }
        rng.hidden=!show;lab.setAttribute('aria-expanded',String(show));
      };
    }
    const minimum=()=>typeof cfg.min==='function'?cfg.min():cfg.min||0, digits=cfg.digits||0;
    const read=()=>game ? (cfg.read ? cfg.read() : game.number(cfg.path)) : '0';
    let typing=false, below=null;
    const refresh=()=>{
      const min=minimum(); rng.min=String(cfg.sliderMin ?? Math.min(cfg.max,min));rng.max=String(cfg.max);
      input.disabled=rng.disabled=!game||!!cfg.disabled||min>cfg.max;
      const raw=read(), n=R.units(raw,digits);
      if (!typing) input.value=!game?'—':n===null?'0':R.fixed(n,digits);
      if (cfg.heroRow) input.style.setProperty('--value-width',Math.min(20,Math.max(7,input.value.length))+'ch');
      rng.value=cfg.sliderMin === undefined ? raw : Math.max(Math.min(min,cfg.max),Number(raw));
    };
    const commit=(v,saveNow)=>{
      if(!game)return;
      const min=minimum(), clean=numeric(v);
      const value=clean===null?null:R.normalize(clean,digits,min,cfg.max);
      if(value===null||min>cfg.max){refresh();feedback('请输入有效数值。');return;}
      try { if(cfg.write) cfg.write(value); else game.setNumber(cfg.path,value); refresh();changed(saveNow); }
      catch(e){refresh();feedback(e.message);}
    };
    function preview(e) {
      if(e.isComposing)return;
      typing=true;
      const lo=minimum();
      if(below!==null && (e.inputType==='insertText'||e.type==='compositionend') && e.data &&
        input.value===String(lo)+e.data && input.selectionStart===input.value.length) {
        input.value=(below+e.data).slice(0,input.maxLength);
      }
      below=null;
      const clean=numeric(input.value), p=clean===null?null:R.parts(clean);
      if(!p)return;
      const scale=10n**BigInt(p.scale);
      if(p.n<BigInt(lo)*scale){below=input.value;input.value=String(lo);}
      else if(p.n>BigInt(cfg.max)*scale) input.value=String(cfg.max);
      rng.value=R.normalize(clean,digits,lo,cfg.max);
    }
    input.oninput=preview;input.addEventListener('compositionend',preview);
    input.onpointerdown=()=>{below=null;};
    input.onblur=()=>{below=null;if(typing){typing=false;commit(input.value,true);}};
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) below=null;
      if(e.key==='Enter'){e.preventDefault();input.blur();}
      if(e.key==='Escape'){typing=false;below=null;refresh();input.blur();}
    };
    rng.oninput=()=>commit(R.normalize(rng.value,digits,minimum(),cfg.max),false);
    rng.onchange=()=>{if(touched){touched=false;persist();}};
    // An imported value above the limit already places the thumb at the end.
    // Selecting that end can leave the native slider value unchanged.
    const applyUpperEnd=()=>{
      if(rng.value!==rng.max)return;
      const stored=R.parts(read());
      if(stored.n!==BigInt(cfg.max)*10n**BigInt(stored.scale))commit(rng.value,true);
    };
    rng.onpointerup=applyUpperEnd;
    rng.onclick=applyUpperEnd;
    rng.onkeyup=e=>{if(['End','ArrowRight','ArrowUp'].includes(e.key))applyUpperEnd();};
    if(digits===14) rng.onkeydown=e=>{
      const dir=['ArrowUp','ArrowRight'].includes(e.key)?1n:['ArrowLeft','ArrowDown'].includes(e.key)?-1n:0n;
      if(dir){e.preventDefault();commit(R.fixed((R.units(read(),14)||0n)+dir,14),true);}
    };
    top.append(lab,input); wrap.append(top,rng);parent.append(wrap);
    refresh();if(cfg.watch)watches.push(refresh);
    return wrap;
  }
  function step(parent,key,label,current,canDown,canUp,caption,apply) {
    const row=el('div','row'), controls=el('div','steps'), output=el('output','',String(current));
    for(const d of [-1,1]) {
      if(d===1)controls.append(output);
      const b=el('button','',d<0?'−':'+');b.type='button';b.id=key+(d<0?'-minus':'-plus');
      b.setAttribute('aria-label',(d<0?'降低':'提高')+label+'，当前'+current+'级');
      b.disabled=d<0?!canDown:!canUp;
      b.onclick=()=>{apply(d);const y=scrollY;render();scrollTo(0,y);persist();
        const again=document.getElementById(b.id);
        if(again&&!again.disabled)again.focus({preventScroll:true});};
      controls.append(b);
    }
    row.append(el('strong','',label),controls,el('p','caption',caption));parent.append(row);
  }
  function basic() {
    root.append(el('p','section-note','调整俱乐部资源、队内关系和队龄'));
    const grid=el('div','columns'); root.append(grid);
    const money=group(grid,'money','资金与训练物资');
    field(money,{id:'cash',label:'资金（万）',path:cp('cash'),max:999999});
    field(money,{id:'tp',label:'战术点',path:cp('tp'),max:99999});
    for(const [id,name] of R.items)field(money,{id:'item-'+id,label:name,path:cp('items',id),max:9999});
    money.append(ContractControls.storage(game, changed));
    const maps=group(grid,'maps','图池备战默契');
    for(const [id,name] of R.modes)field(maps,{id:'map-'+id,label:name,path:game?.mapPath(id),max:100,write:v=>game.setMap(id,v)});
    if(game&&!game.state.club.mappool)maps.append(el('p','section-note','首次设置会建立五项默契，其余项从 0 开始。'));
    const team=group(grid,'team','战队与签约选手');
    for(const [k,name] of [['cohesion','团队默契'],['reputation','俱乐部声望']])field(team,{id:k,label:name,path:['state','teams',game?.teamId,k],max:100});
    for(const pl of game?.roster || [])field(team,{id:'morale-'+pl.id,label:pl.name+' · 士气',path:pp(pl.id,'morale'),max:100});
    const base=group(grid,'base','俱乐部与基地');
    if(game){
      const level=game.clubLevel(),jobs=game.jobs();
      step(base,'club','俱乐部等级',level,level>1,level<10,'目前'+imported.club+'级，等级范围 1–10',d=>game.setLevel(level+d));
      for(const [k,name] of R.buildings){const n=game.buildingLevel(k);
        step(base,'building-'+k,name,n,n>0||jobs.some(j=>j?.id===k),n<5,'等级 0–5 · '+imported.buildings.get(k),
          d=>game.setBuilding(k,Math.min(5,Math.max(0,n+d))));}
    }else{
      base.append(el('p','nosquad','导入或新建存档后，可调整俱乐部和建筑等级。'));
    }
    const ties=group(grid,'relations','队内关系'),years=group(grid,'tenure','队龄');
    SquadUI.basic(game,ties,years,field,watches,selected,id=>{
      selected=id;const y=scrollY;render();scrollTo(0,y);persist();
    });
    base.append(el('p','section-note','0 级表示未建。手动调整建筑等级会结束该建筑当前的施工项目。'));
  }
  function choosePlayer() {
    if(!game.roster.length){root.append(el('p','nosquad','当前俱乐部还没有签约选手。'));return null;}
    const p=game.roster.find(v=>v.id===selected)||game.roster[0];selected=p.id;
    const label=el('label','','签约选手'),pick=el('select'),row=el('div','picker'),control=el('div','player-control');pick.id='player';label.htmlFor=pick.id;
    for(const v of game.roster){
      const opt=el('option'), player=game.state.players[v.id];
      const syncTag=()=>{
        const pending=player.contract?.raised?.ask && !CareerSetup.lastDeal(player,v.id);
        const label=v.name+' · '+(R.roles[v.role]||v.role)+(pending?' · 申请加薪':'');
        if(opt.textContent!==label)opt.textContent=label;
      };
      opt.value=v.id;syncTag();watches.push(syncTag);pick.append(opt);
    }
    pick.value=p.id;pick.onchange=()=>{selected=pick.value;search='';render();scrollTo(0,0);persist();};
    control.append(pick);row.append(label,control);root.append(row);
    return p;
  }
  function advanced() {
    root.append(el('p','section-note red','直接修改游戏本体的部分数值'));
    const pl=game ? choosePlayer() : null;
    ModeUI.contracts(root,game,pl,changed,render,watches);
    Extras.advanced(root,game,pl,changed,watches,render);
    playerAttributes(pl);
    ContractControls.advanced(root, game, pl, changed, watches);
  }
  function playerAttributes(pl) {
    if(!pl){
      const attrs=group(root,'attributes','六项能力');
      attrs.append(el('p','nosquad','选择签约选手后可修改能力并查看加权值。'));
      const life=group(root,'life','潜力、疲劳与年龄');
      Extras.stamina(life,game,null,watches);
      return;
    }
    const rating=el('div','score'), number=el('strong');number.id='weighted';
    function score(){number.textContent=game.weighted(pl)?.display ?? '—';} score();watches.push(score);
    rating.append(el('span','','加权基础能力'),number);
    const grid=el('div','columns');root.append(grid);
    const a=group(grid,'attributes','六项能力');
    a.append(rating);
    for(const [k,name] of R.attrs)field(a,{id:'attr-'+k,label:name,path:pp(pl.id,'attributes',k),digits:2,max:maxAbility,disabled:!R.weights[pl.role],write:v=>game.setAttribute(pl,k,v)});
    const positions=Object.keys(R.weights);
    help(a,'查看六项能力权重',['能力',...positions.map(k=>R.roles[k])],
      R.attrs.map(([,name],i)=>[name,...positions.map(k=>R.weights[k][i]+'%')]),'按位置加权求和，权重由实机游玩存档反推。');
    const life=group(grid,'life','潜力、疲劳与年龄');
    field(life,{id:'potential',label:'潜力',path:pp(pl.id,'potential'),digits:2,max:maxAbility,sliderMin:0,min:()=>game.weighted(pl)?.min||0,disabled:!R.weights[pl.role],write:v=>game.setPotential(pl,v),watch:true});
    const floor=el('p','caption');const upd=()=>{floor.textContent='当前潜力下限 '+(game.weighted(pl)?.min??'—')+'（加权能力向上取整）';};
    upd();watches.push(upd);life.append(floor);
    field(life,{id:'fatigue',label:'疲劳',path:pp(pl.id,'fatigue'),max:100});
    field(life,{id:'age',label:'年龄（岁）',path:pp(pl.id,'age'),min:1,max:120});
    Extras.stamina(life,game,pl,watches,changed);
    help(life,'查看年龄与体力上限的关系',['年龄','疲劳基线','体力上限'],['≤25',26,27,28,29,30,31,'≥32'].map((x,i)=>[x,i*5,100-i*5]),'体力 = 100 - 疲劳；对于“老”选手，体力上限会随年龄增大而降低，只修改疲劳值不能提高上限。');
  }
  function heroes() {
    const pl=choosePlayer();
    HeroUI.mount(root,game,pl,changed,watches);
    if(!pl)return;
    const box=el('input','search');box.type='search';box.placeholder='搜索英雄';box.setAttribute('aria-label','搜索英雄');box.value=search;
    const list=el('div','hero-list');root.append(box,list);
    const all=game.heroIds(pl);
    for(const id of all){
      const hero=ArchiveCodec.own(HERO_CATALOG,id)?HERO_CATALOG[id]:null;
      field(list,{id:'hero-'+id,label:hero?.name||id,path:pp(pl.id,'heroes',id),digits:14,
        max:HeroRules.limit,hero,heroRow:true,watch:true,write:v=>HeroRules.edit(game,pl,id,v)});
      list.lastChild.dataset.search=(id+' '+(hero?.name||'')).toLowerCase();
    }
    const none=el('p','nosquad','没有匹配的英雄。');root.append(none);
    function filter(){search=box.value;const q=search.trim().toLowerCase();let count=0;for(const row of list.children){row.hidden=!row.dataset.search.includes(q);if(!row.hidden)count++;}none.hidden=count!==0;}
    box.oninput=filter;filter();
  }
  function render() {
    watches=[];root.replaceChildren();
    document.getElementById('setup-panel').hidden = section !== 'basic';
    if(!game){
      const block=el('div','empty'),mark=el('div','mark');mark.setAttribute('aria-hidden','true');
      mark.innerHTML='<svg viewBox="0 0 50 50" width="48" height="48"><path fill="#ffb347" d="M13 9h24l-4 7H9zm21 11h7L24 42h-8z"/><path fill="white" d="M12 20h16l-4 6H9zm-1 10h10l-4 6H8z"/></svg>';
      const button=el('button','modal-action','导入存档');button.onclick=()=>send('import');
      block.append(mark,el('h2','','导入俱乐部存档'),el('p','','粘贴游戏云码或 OWEM1. 长码，也可以选择 TXT 文件。'),button);root.append(block);
      if(section==='basic'){basic();Extras.basic(root,null,changed,watches);}
      else if(section==='advanced') advanced();
      else if(section==='heroes') HeroUI.mount(root,null,null,changed,watches);
      else if(section==='market') MarketUI.mount(root,null,changed);
      return;
    }
    const meta=el('div','meta');meta.append(el('strong','',game.clubName),el('span','','第 '+(game.state.week??'—')+' 周'));root.append(meta);
    const heading=()=>{if(section==='mode') {
      const [title,description]=ModeRules.describe(game);
      meta.querySelector('strong').textContent=title;
      meta.querySelector('span').textContent=description;
      meta.classList.add('mx-meta');
    }};
    heading();
    const maximize=el('button','modal-action maximize','一键拉满');
    maximize.id='maximize-page';maximize.type='button';
    maximize.disabled=!['basic','mode'].includes(section)&&!game.roster.length;
    maximize.onclick=()=>{
      if(!window.confirm(section==='mode'?ModeRules.message(game):R.maximizeMessage(section)))return;
      finishInput();try{game.maximizePage(section);}catch(e){feedback(e.message);return;}render();changed();
      feedback('已应用到'+({basic:'基础修改',advanced:'进阶修改',heroes:'英雄熟练度',mode:ModeRules.describe(game)[0]})[section]+'。');
    };
    if(section!=='market')meta.append(maximize);
    if(section==='basic'){basic();Extras.basic(root,game,changed,watches);}else if(section==='market')MarketUI.mount(root,game,changed);else if(section==='advanced')advanced();else if(section==='mode')ModeUI.mode(root,game,changed,heading);else heroes();
  }
  function exportSave() {
    finishInput();
    if(!game)throw Error('请先导入存档。');
    if(game.potentialConflicts.size)throw Error('请先将所改选手的加权能力调到 '+maxAbility+' 以内。');
    ModeRules.validate(game);
    const json = Retirement.exportJSON(game);
    R.validateRecord(JSON.parse(json));
    return {code:json === game.doc.text ? originalCode : ArchiveCodec.pack(json),...brief()};
  }
  function bytes(code,format) {
    if(!/^OWEM1\.[A-Za-z0-9+/]+=*$/.test(code))throw Error('存档码不完整。');
    const data=format==='txt'?ArchiveCodec.txt(code):format==='docx'?ArchiveCodec.docx(code):null;
    if(!data)throw Error('不支持的格式。');
    const result=[];for(let i=0;i<data.length;i+=24576)result.push(btoa(String.fromCharCode(...data.subarray(i,i+24576))));
    return result.join('');
  }
  function setSize(pt){if(Number.isFinite(pt)&&pt>0)document.documentElement.style.setProperty('--type-size',Math.max(13,pt-2)+'px');}
  document.addEventListener('focusin',e=>{if(e.target.matches('.num,.search,.ext-body input,.market input'))send('keyboard',{active:true});});
  document.addEventListener('focusout',()=>setTimeout(()=>send('keyboard',{active:!!document.activeElement?.matches('.num,.search,.ext-body input,.market input')}),0));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishInput();});
  const noticesToggle = document.getElementById('toggle-notices');
  const noticesList = document.getElementById('save-notices-list');
  noticesToggle.onclick = () => {
    noticesList.hidden = !noticesList.hidden;
    noticesToggle.setAttribute('aria-expanded', String(!noticesList.hidden));
    noticesToggle.textContent = noticesList.hidden ? '展开' : '收起';
  };
  CareerSetup.mount(() => !!game, record => {
    const code = ArchiveCodec.pack(JSON.stringify(record));
    load(code, record.state.id, null, 'basic');
    send('generated', {code});
    feedback('已载入新建的首周存档。');
  });
  render();
  function originalSave() {
    const summary=ArchiveCodec.unpack(originalCode).data.summary;
    return {code:originalCode,club:'原码_'+summary.clubName,week:summary.week??game.state.week,original:true};
  }
  return {originalSave,load,importCode,changePage,finishInput,exportSave,bytes,setSize,brief};
})();
window.webkit?.messageHandlers?.editor?.postMessage({kind:'ready'});
