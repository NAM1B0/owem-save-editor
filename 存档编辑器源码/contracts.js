/* Save rules shared by the HTML, Toy and iOS editors. */
const Contracts = (() => {
  'use strict';
  const slots = {chest:'主冠名', base:'基地合作', supply:'官方供应商'};
  const catalog = SPONSOR_BRANDS;
  const club = EditorModel.clubPath;
  const listPath = id => EditorModel.playerPath(id, 'contract', 'listed');
  const stored = (game, path, fallback) => JSON.parse(game.doc.raw(path) ?? 'null') ?? fallback;
  const brandOf = deal => catalog.find(b => b.id === deal?.brand || b.name === deal?.name);
  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rating(game, pl) {
    const weights = EditorModel.weights[pl.role];
    if (!weights) return 0;
    return Math.round(EditorModel.attrs.reduce((v,[key],i) =>
      v + Number(game.number(EditorModel.playerPath(pl.id,'attributes',key))) * (weights[i]/100), 0));
  }
  function active(game) {
    const primary = stored(game, club('sponsor'), null);
    return [primary, ...stored(game,club('deals'),[])].filter(d => d && d.season === game.state.season);
  }
  const position = deal => deal.slot ?? 'chest';
  function brands(game, slot) {
    const others = active(game).filter(d => position(d) !== slot);
    return catalog.filter(b => b.slots.includes(slot) && !others.some(d =>
      brandOf(d)?.id === b.id || (d.category ?? brandOf(d)?.category) === b.category));
  }
  function relation(game, id) { return stored(game,club('brands',id),{}); }
  function offers(game, slot) {
    const {seed,season} = game.state;
    const next = random(CareerSetup.gameHash(seed,'sponsor',season,slot));
    const eligible = brands(game,slot).filter(b => !(relation(game,b.id).cool > season));
    const pool = eligible.slice(), rows = [];
    for (let i=pool.length-1;i>0;i--) {
      const j=Math.floor(next()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    const count = Math.min(pool.length, game.buildingLevel('business') >= 3 ? 4 : 3);
    for (const b of pool) if (rows.length<count && !rows.some(x=>x.category===b.category)) rows.push(b);
    for (const b of pool) if (rows.length<count && !rows.includes(b)) rows.push(b);
    const renew = eligible.filter(b => {
      const r=relation(game,b.id);
      return r.fav>=60 && r.last===season-1 && r.slot===slot;
    }).sort((a,b)=>relation(game,b.id).fav-relation(game,a.id).fav)[0];
    if (renew && !rows.includes(renew)) rows[CareerSetup.gameHash(seed,'renew',season,slot)%count]=renew;
    return {rows,renew};
  }
  const goalGroups = [['wins','streak','sweeps'],['playoffs','intl','wins'],['trophy'],['wins']];
  const goalOrder = {
    外设:['wins','sweeps'],饮品:['streak','wins'],座椅:['wins','streak'],硬件:['sweeps','playoffs'],
    网络:['sweeps','streak'],服装:['playoffs','intl'],出行:['trophy','intl'],餐饮:['wins','streak'],
    日用:['wins','streak'],物流:['streak','wins'],直播:['intl','playoffs'],数码:['sweeps','intl']
  };
  const winTiers = {
    0: {label:'稳健', minimum:3, divisor:12},
    1: {label:'均衡', minimum:5, divisor:8},
    3: {label:'冲榜', minimum:6, divisor:7}
  };
  const reputation = game => Number(game.number(['state','teams',game.teamId,'reputation']));
  function goalTarget(goal,tier,rep) {
    if (goal==='wins') {
      const {minimum,divisor}=winTiers[tier] ?? winTiers[3];
      return Math.max(minimum,Math.round(rep/divisor));
    }
    if (goal==='streak') return rep<45?3:4;
    if (goal==='sweeps') return rep<45?2:3;
    return 1;
  }
  function objective(brand,tier,rep) {
    let goal=goalOrder[brand.category]?.find(g=>goalGroups[tier].includes(g)) ?? goalGroups[tier][0];
    if (goal==='intl' && rep<35) goal='playoffs';
    return {goal,target:goalTarget(goal,tier,rep)};
  }
  function goalText({goal,target}) {
    return ({wins:'赢得 '+target+' 个系列赛',streak:'取得 '+target+' 连胜',sweeps:'零封赢下 '+target+' 个系列赛',
      intl:'进入国际赛 1 次',playoffs:'进入季后赛 1 次',trophy:'赢得一座冠军奖杯'})[goal] ?? String(goal ?? '—');
  }
  function goalOptions(game) {
    const rep=reputation(game);
    const winOptions=Object.entries(winTiers).map(([tier,{label}])=>{
      const target=goalTarget('wins',tier,rep);
      return {key:'wins-'+tier, goal:'wins', target, label:label+'（赢 '+target+' 场）'};
    });
    const otherOptions=['playoffs','intl','trophy','streak','sweeps'].map(goal=>{
      const target=goalTarget(goal,0,rep);
      return {key:goal, goal, target, label:goalText({goal,target})};
    });
    return [...winOptions,...otherOptions];
  }
  function defaultDeal(game,slot,brand) {
    const {rows,renew}=offers(game,slot);
    const tier=Math.max(0,rows.indexOf(brand));
    const rep=reputation(game);
    const business=Math.min(5,Math.max(0,game.buildingLevel('business')));
    const stars=game.roster.map(p=>rating(game,p)).sort((a,b)=>b-a).slice(0,5).reduce((v,r)=>v+Math.max(0,r-62),0)/5;
    const popularity=Math.round(Math.min(100,Math.max(0,3*stars+0.4*rep)));
    const champion=Object.values(game.state.events ?? {}).some(e=>e.season===game.state.season-1 &&
      !['challenger','promotion'].includes(e.kind) && e.champion===game.teamId);
    const home=brand.home?.includes(game.team.region);
    const base=Math.min(1.25,1+0.12*(popularity/100)+0.01*Math.min(5,game.buildingLevel('fans'))+(home?0.08:0)+(champion?0.06:0));
    const fav=relation(game,brand.id).fav ?? 0, appeal=Math.min(1.35,base+(fav>=85?0.12:fav>=65?0.08:0));
    const weekly=(4+rep/10)*[1,1,1.03,1.05,1.09,1.14][business]*[1.15,.85,.55,.9][tier]*
      ({chest:1,base:.45,supply:.25})[slot]*appeal;
    const bonus=[30,120+rep*1.5,300+rep*4,80+rep*2.5][tier]*
      ({chest:1,base:.5,supply:.3})[slot]*[1,1,1.04,1.08,1.14,1.2][business];
    return {id:brand.id+'-'+game.state.season, name:brand.name, tagline:brand.tagline, color:brand.color,
      weekly:Math.round(weekly*10)/10, ...objective(brand,tier,rep),
      bonus:Math.round(bonus), season:game.state.season,item:brand.item,v:2,brand:brand.id,slot,category:brand.category,tilt:'std',tier,
      ...(renew===brand?{renew:true}:{})};
  }
  function patchObject(raw, fields) {
    const source=new ArchiveCodec.SourceJSON(raw ?? '{}');
    for (const [key,value] of Object.entries(fields)) {
      if (value !== source.data[key]) source.put([key],JSON.stringify(value));
    }
    return source.serialize();
  }
  function validAmount(v,max,scale=1) {
    return Number.isFinite(v) && v>=0 && v<=max && Number.isInteger(v*scale);
  }
  function legacySigningDate(state,deal) {
    const mail=state.inbox?.find(m=>m.title==='签约赞助商：'+deal.name &&
      String(m.id).endsWith('-'+deal.since) && /^\d{4}-\d{2}-\d{2}$/.test(m.date));
    if (mail) return mail.date;
    const date=new Date(state.date+'T00:00:00Z');
    if (!Number.isFinite(date.getTime())) throw Error('存档日期无效，无法更新赛季目标。');
    const weeksAgo=Number.isInteger(deal.since) && deal.since>=1 ? Math.max(0,state.week-deal.since) : 0;
    date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7-7*weeksAgo);
    return date.toISOString().slice(0,10);
  }
  function saveDeal(game,slot,brand,{weekly,bonus,item},goalChoice='') {
    if (!brand) throw Error('请选择赞助商。');
    const current=active(game).find(d=>position(d)===slot);
    const same=current && (brandOf(current)?.id===brand.id || current.name===brand.name);
    if ((!same && !brands(game,slot).includes(brand)) ||
        !EditorModel.items.some(([id])=>id===item) || !validAmount(weekly,9999,10) ||
        !validAmount(bonus,99999)) throw Error('请检查赞助商、物资和合同金额。');
    const chosen=goalChoice ? goalOptions(game).find(option=>option.key===goalChoice) : null;
    if (goalChoice && !chosen) throw Error('请选择有效的赛季目标。');
    const terms={weekly,bonus,item};
    if (chosen) Object.assign(terms,{goal:chosen.goal,target:chosen.target});
    const {season,week,date}=game.state;
    let record;
    if (!same) {
      record={...defaultDeal(game,slot,brand),...terms,since:week,signed:date,had:Sponsor.qualifications(game.state)};
    } else if ((chosen?.goal==='streak' || chosen?.goal==='sweeps') && (current.v!==2 || !current.signed)) {
      // Legacy contracts count all wins. The game needs a v2 signing date to count streaks and sweeps.
      Object.assign(terms,{v:2,signed:current.signed || legacySigningDate(game.state,current)});
    }
    function update(raw) {
      if (record) return JSON.stringify(record);
      const fields={...terms};
      if (!current.item && item===(brand.item ?? 'energy')) delete fields.item;
      return patchObject(raw,fields);
    }
    if (slot==='chest') {
      const path=club('sponsor');
      game.doc.put(path,update(game.doc.raw(path)));
    } else {
      const path=club('deals'),raw=game.doc.raw(path) ?? '[]',rows=ArchiveCodec.arrayTokens(raw);
      const i=rows.findIndex(text=>{const d=JSON.parse(text);return d.season===season && position(d)===slot;});
      if (i<0) rows.push(update()); else {
        const replacement=update(rows[i]);
        if (replacement===rows[i]) return;
        rows[i]=replacement;
      }
      game.doc.put(path,'['+rows.join(',')+']');
    }
    if (!same) {
      const path=club('brands',brand.id);
      game.doc.put(path,patchObject(game.doc.raw(path),{
        fav:relation(game,brand.id).fav ?? (brand.home?.includes(game.team.region)?55:50),last:season,slot
      }));
    }
  }
  function eligible(game,id) {
    const p=game.state.players[id];
    return !!p && p.teamId===game.teamId && !!p.contract && !p.contract.temp && !p.retired &&
      !p.service && !CareerSetup.lastDeal(p,id) && !id.startsWith('owl-');
  }
  const listing=(game,id)=>stored(game,listPath(id),null);
  function setListed(game,id,on) {
    if (!eligible(game,id)) throw Error('该选手无法挂牌。');
    if (on && !listing(game,id)) game.doc.put(listPath(id),'{}');
    if (!on) game.doc.put(listPath(id),undefined);
  }
  function listingDraws(game,id) {
    const draw=random(CareerSetup.gameHash(game.state.seed,'list',id,game.state.week));
    // Manually adding a bid skips the weekly chance check, but consumes its draw.
    draw();
    return {team:draw(),fee:draw()};
  }
  function otherTeam(game,id) {
    return typeof id==='string' && id!=='' && id!==game.teamId &&
      Object.hasOwn(game.state.teams,id) && !!game.state.teams[id];
  }
  function bidTeam(game,pl) {
    const bid=listing(game,pl.id)?.bid;
    if (bid && bid.lapses>game.state.week && otherTeam(game,bid.team)) return bid.team;
    const starters={tank:1,dps:2,support:2};
    const overall=rating(game,pl);
    const squads=new Map();
    for (const player of Object.values(game.state.players)) {
      if (!player?.teamId || player.teamId===game.teamId) continue;
      if (!squads.has(player.teamId)) squads.set(player.teamId,[]);
      squads.get(player.teamId).push(player);
    }
    // Keep the save's team order: the draw selects an index in this exact pool.
    const candidates=Object.values(game.state.teams).filter(team=>{
      const squad=squads.get(team?.id);
      if (!squad || squad.length<5) return false;
      if (team.region==='cn' && !CareerSetup.isDomestic(pl.id) &&
          squad.filter(p=>!CareerSetup.isDomestic(p.id)).length>=2) return false;
      const sameRole=squad.filter(p=>p.role===pl.role);
      return sameRole.length<=starters[pl.role] || sameRole.some(p=>rating(game,p)<overall);
    });
    const owcs=candidates.filter(team=>team.tier==='owcs');
    const pool=owcs.length ? owcs : candidates;
    if (!pool.length) return null;
    return pool[Math.floor(listingDraws(game,pl.id).team*pool.length)].id;
  }
  function estimate(game,pl) {
    const p=game.state.players[pl.id],ovr=rating(game,pl);
    const salary=Math.max(3,Math.round(8*1.13**(ovr-60)));
    const age=Number(game.number(EditorModel.playerPath(pl.id,'age')));
    const potential=Number(game.number(EditorModel.playerPath(pl.id,'potential')));
    const ageFactor=age<=21?1+(potential-ovr)/40:age>=27?.75:1;
    const worth=Math.round(salary*2.2*ageFactor*CareerSetup.overseasMultiplier(p,ovr,game.team.region,game.state.seed));
    const basis=Math.round(worth*.5*(.08+.92*Math.min(1,Squad.tenure(game,pl.id)/52))*(p.contract.bet?.5:1));
    const fee=Math.round(basis*(.85+listingDraws(game,pl.id).fee*(1.1-.85)));
    return {salary,fee:Math.max(0,Math.min(9999,fee))};
  }
  function saveBid(game,pl,fee,manualTeam) {
    const path=listPath(pl.id);
    const current=listing(game,pl.id);
    if (!eligible(game,pl.id) || !current || !validAmount(fee,9999))
      throw Error('请检查挂牌状态和转会费。');
    const team=bidTeam(game,pl) ?? manualTeam;
    if (!otherTeam(game,team)) throw Error('请选择其他战队。');
    const salary=estimate(game,pl).salary;
    if (!Number.isFinite(salary)) throw Error('选手能力过高，游戏无法计算有效的新年薪。');
    const listed=new ArchiveCodec.SourceJSON(game.doc.raw(path));
    listed.put(['bid'],patchObject(listed.raw(['bid']),{team,fee,salary,lapses:game.state.week+1}));
    game.doc.put(path,listed.serialize());
  }
  return {patchObject,relation,random,rating,slots,catalog,brandOf,active,position,brands,offers,defaultDeal,goalText,goalOptions,saveDeal,eligible,listing,setListed,estimate,otherTeam,bidTeam,saveBid};
})();
