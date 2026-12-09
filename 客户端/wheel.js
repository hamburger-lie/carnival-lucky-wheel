(() => {
  'use strict';
  const app = document.querySelector('#app');
  const sheet = document.querySelector('#sheet');
  const params = new URLSearchParams(location.search);
  const preview = params.get('preview') === '1';
  // The mini program injects its authenticated adapter before this script loads.
  const host = window.LuckyWheelHost;
  const key = preview ? 'cibe-wheel-preview-v1' : 'cibe-wheel-local-v1';
  const titles = { pro: '专业买家抽奖', deal: '成交买家抽奖' };
  const names = ['精华水','面霜','香水','红包','美容仪','护肤套装','保温杯'];
  const glyphs = {
    flower:'<path d="M12 12C2-1 15-3 13 9c7-13 16-3 2 3 16 1 10 13-1 3 4 14-10 15-5 1-12 9-16-4 3-4Z"/>',
    wheel:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="m12 3 0 7m8-2-6 3m3 8-4-5m-7 4 4-5M4 8l6 3"/>',
    deal:'<path d="M4 8h16v12H4zM8 8V6a4 4 0 0 1 8 0v2"/><path d="m9 14 2 2 4-4"/>',
    invite:'<circle cx="9" cy="9" r="3"/><path d="M3 20c0-8 12-8 12 0m3-14v8m-4-4h8"/>',
    prizes:'<path d="M3 9h18v4H3zm2 4v8h14v-8m-7-4v12"/><path d="M12 9C3 9 6 1 10 5l2 4c8 0 7-8 3-5z"/>',
  };
  const icon = id => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[id]+'</svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
  const uid = () => crypto.randomUUID();
  const picture = id => id===1?'assets/stitch-serum.webp':'assets/prize-'+id+'.svg';

  const prizeCatalogVersion = 'carnival-11-11-tiers';
  const prizeCatalog = {
    pro: [
      {id:'carnival-iphone', name:'iPhone 18', tier:'一等奖', image:'assets/carnival-phone.svg', stock:30, value:10000},
      {id:'carnival-tablet', name:'华为平板', tier:'二等奖', image:'assets/carnival-tablet.svg', stock:50, value:5000},
      {id:'carnival-airpods', name:'AirPods', tier:'三等奖', image:'assets/carnival-airpods.svg', stock:100, value:1000}
    ],
    deal: [
      {id:'carnival-deal-iphone', name:'iPhone 18', tier:'一等奖', image:'assets/carnival-phone.svg', stock:1, value:10000},
      {id:'carnival-deal-tablet', name:'华为平板', tier:'二等奖', image:'assets/carnival-tablet.svg', stock:1, value:5000},
      {id:'carnival-deal-pocket4', name:'Pocket 4 全能套装', tier:'三等奖', image:'assets/carnival-pocket.svg', stock:1, value:4500}
    ]
  };
  const dealServices = [
    ['G1 门店服务组','院线美容门店、养生大健康服务门店','门店数字化工具包（AI、SaaS）、本地 KOC 探店、直播代运营、品牌经营咨询、形象照'],
    ['G2 渠道品牌组','日化美妆渠道商、品牌方、代理商','AI 短视频创作陪跑、电商直播代播、KOC 种草、形象照'],
    ['G3 手艺人组','美甲美睫纹绣门店、独立手艺人','门店数字化工具包（AI、SaaS）、KOC 探店、名师课程名额、形象照'],
    ['G4 工厂供应链组','品牌工厂、生产商、批发供应链','数字化工具包、B 端直播、达人测评、第三方检测、形象照']
  ];
  const catalogStock = pool => prizeCatalog[pool].map(prize=>({...prize}));
  const chinaDay = time => new Date(time+8*60*60*1000).toISOString().slice(0,10);
  const drawPrizes = pool => pool.prizes.filter(prize=>prize.stock!==0);
  const sectorCenter = (index,count) => count===1?0:(index+.5)*360/count;
  const inviteCodePattern = /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/;
  function normalizeVendorCode(raw){
    const t=String(raw||'').trim();
    if(/^[A-Za-z0-9]{6}$/.test(t)) return t.toUpperCase();
    return t;
  }
  function newInviteCode() {
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code;
    do {
      code=Array.from(crypto.getRandomValues(new Uint32Array(6)),number=>alphabet[number%alphabet.length]).join('');
    } while(!inviteCodePattern.test(code));
    return code;
  }
  function initialState() {
    return {id:uid(), prizeCatalogVersion, dealDay:chinaDay(Date.now()), dealPreviewResetAt:0, application:{status:preview?'approved':'new'}, pools:{
      pro:{chances:preview?2:0, prizes:catalogStock('pro')},
      deal:{chances:preview?1:0, prizes:catalogStock('deal')}
    }, inviteCode:newInviteCode(), invites:[],inviteCap:3, claims:[], wins:[]};
  }
  function readLocal() {
    const raw=localStorage.getItem(key);
    if(raw) {
      const saved=JSON.parse(raw);
      if(!inviteCodePattern.test(saved.inviteCode)){
        saved.inviteCode=newInviteCode();
        localStorage.setItem(key,JSON.stringify(saved));
      }
      if(saved.prizeCatalogVersion!==prizeCatalogVersion){
        if(saved.prizeCatalogVersion!=='carnival-11-11') saved.pools.pro.prizes=catalogStock('pro');
        saved.pools.deal.prizes=catalogStock('deal');
        saved.prizeCatalogVersion=prizeCatalogVersion;
        // Demo prizes from the previous catalog remain in the user's history.
      }
      const today=chinaDay(Date.now());
      if(saved.dealDay!==today){
        saved.pools.deal.prizes=catalogStock('deal');
        saved.dealDay=today;
      }
      // Restore the existing local demo once while retaining its prize history.
      if(preview&&saved.dealPreviewResetAt===undefined){
        saved.pools.deal={chances:1,prizes:catalogStock('deal')};
        saved.dealPreviewResetAt=Date.now();
        localStorage.setItem(key,JSON.stringify(saved));
      }
      return saved;
    }
    const fresh=initialState();
    if(!preview){
      // Import only the active buyer's records. Historical draws already carry their pool.
      const previous=JSON.parse(localStorage.getItem('cibe_wheel_demo_v4')||'null');
      const buyer=previous?.users?.find(u=>u.id===previous.session&&u.role==='buyer');
      if(buyer){
        fresh.id=buyer.id;
        fresh.application={name:buyer.name,company:buyer.company,status:buyer.status||(buyer.verified===false?'pending':'approved'),reason:buyer.rejectReason,kind:buyer.credentials?.[0]?.kind};
        fresh.pools[buyer.pool==='deal'?'deal':'pro'].chances=Math.max(0,Number(buyer.chances)||0);
        fresh.wins=(previous.draws||[]).filter(d=>d.userId===buyer.id&&d.type!=='thanks').map(d=>({
          name:d.prizeName,at:d.at,pool:(d.pool==='展商成交池'||d.pool==='deal')?'deal':'pro',
          image:picture(Math.max(0,names.indexOf(d.prizeName))+1)
        }));
        fresh.claims=(previous.claims||[]).filter(c=>c.buyerId===buyer.id);
        fresh.invites=(previous.users||[]).filter(u=>u.role==='buyer'&&u.refBy===buyer.code).map(u=>({
          displayName:u.name||'受邀买家',status:u.status||'pending',rewarded:u.status==='approved'
        }));
      }
    }
    localStorage.setItem(key,JSON.stringify(fresh)); return fresh;
  }
  let state, busy=false, firstSheet=true, timer, vendorSeq=0, loading=false, loadFailed=false, pollTimer=null;
  let locationStatus={tone:'idle',text:'抽奖地点：广州琶洲广交会展馆'};
  let locationRoute, locationRequest;
  const route=()=>location.hash.replace(/^#\/?/,'') || 'wheel';
  const go=r=>{sheet.close(); if(route()===r) render(); else location.hash='/'+r;};
  function notice(text){const el=document.querySelector('#notice');el.textContent=text;clearTimeout(timer);timer=setTimeout(()=>el.textContent='',3200);}
  function dialog(content){sheet.innerHTML='<div class="sheet"><div class="handle"></div>'+content+'</div>';if(!sheet.open) sheet.showModal();}
  function heading(title){return '<div class="row"><h2>'+title+'</h2><button class="close" data-action="close" aria-label="关闭">×</button></div>';}
  const button=(act,label,style='primary wide')=>'<button type="button" class="'+style+'" data-action="'+act+'">'+label+'</button>';
  function nav(active){return '<nav aria-label="主要导航">'+[['wheel','抽奖'],['invite','我的邀约'],['prizes','我的奖品']].map(([r,label])=>'<a href="#/'+r+'" class="'+(r===active?'on':'')+'">'+icon(r)+label+'</a>').join('')+'</nav>';}
  function entry(r,title,desc,id){return '<a href="#/'+r+'" class="entry"><span class="icon">'+icon(id)+'</span><span><strong>'+title+'</strong><small>'+desc+'</small></span><span class="arrow">›</span></a>';}
  const date=t=>new Date(t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const statusName={new:'尚未报名',pending:'审核中',approved:'已通过',supplement:'需补充资料',rejected:'审核未通过'};
  function hasDealRegistration(){
    return state.claims.length>0||state.pools.deal.chances>0;
  }
  function dealEntryRoute(){
    return hasDealRegistration()?'deal-wheel':'deal';
  }
  function poolPicker(pool){
    return '<div class="pool-picker">'+icon('flower')+
      '<select data-pool-picker aria-label="切换抽奖奖池">'+
      Object.entries(titles).map(([id,title])=>'<option value="'+id+'"'+
        (id===pool?' selected':'')+'>'+title+'</option>').join('')+'</select></div>';
  }
  function prizeImage(prize){
    if(prize.image==='assets/prize-1.svg')return picture(1);
    const name=prize.name?.replace(/^(一等奖|二等奖|三等奖) · /,'');
    const catalogPrize=[...prizeCatalog.pro,...prizeCatalog.deal].find(item=>item.name===name);
    return prize.image||catalogPrize?.image||'assets/carnival-bundle.svg';
  }
  function wheelDisc(prizes){
    const count=prizes.length;
    const step=360/Math.max(1,count);
    const divider=Math.min(.4,step/12);
    const sectors=prizes.map((_,i)=>{
      const end=(i+1)*step;
      const color=['#82d8d0','#ffad87','#c4b6ef'][i%3];
      return color+' '+i*step+'deg '+(end-divider)+'deg,#334266 '+(end-divider)+'deg '+end+'deg';
    });
    const background=count>1?'conic-gradient('+sectors.join(',')+')':'#f5a5ab';
    const imageSize=count>1?Math.min(19,54*Math.sin(Math.PI/count)):19;
    const images=prizes.map((prize,i)=>{
      const angle=sectorCenter(i,count)*Math.PI/180;
      return '<img src="'+esc(prizeImage(prize))+'" alt="'+esc(prize.name)+
        '" style="left:'+(50+31*Math.sin(angle))+'%;top:'+(50-31*Math.cos(angle))+'%">'+
        (count<=4?'<span class="disc-label" style="left:'+(50+31*Math.sin(angle))+'%;top:'+(62-31*Math.cos(angle))+'%">'+esc(prize.name)+'</span>':'');
    }).join('');
    return '<div class="disc" style="background:'+background+';--prize-size:'+imageSize+'%">'+images+'</div>';
  }
  function wheelPage(pool){
    const data=state.pools[pool], list=drawPrizes(data), pro=pool==='pro', status=state.application.status;
    const actionLabel=pro?(status==='new'?'报名':'抽奖'):(hasDealRegistration()?'抽奖':'登记');
    const rulesText=(pro?'专业买家审核通过后，可凭有效资格券参与，本池每人限中一次。':'每笔参与的成交金额须满 500 元，凭证核验通过后发放成交池机会。不同展商可分别参加。成交池每日一个中奖名额，未开出不累计。')+'每次抽奖消耗本池一次机会，仅限在广州琶洲广交会展馆范围内参与。';
    const reasonLine=pro&&state.application.reason&&(status==='supplement'||status==='rejected')?'<p class="hero-reason">审核意见：'+esc(state.application.reason)+'</p>':'';
    return '<div class="garden-stage"><div class="wheel-fireworks" aria-hidden="true">'+
      '<span></span>'.repeat(16)+'</div><section class="hero">'+poolPicker(pool)+(pro&&status!=='new'&&status!=='approved'?'<div class="hero-meta">专业买家奖池 · <b>'+(statusName[status]||'')+'</b>'+reasonLine+'</div>':'')+locationPanel()+'</section>'+
      '<div class="arena"><div class="peg"></div>'+wheelDisc(list)+'<button class="hub" data-action="spin">'+actionLabel+'</button></div>'+
      '<div class="wheel-footer"><div class="wheel-balance"><div class="balance">可抽奖次数<span class="chip">'+data.chances+'</span></div></div>'+
      '<details class="card rules"><summary>活动规则</summary><p>'+rulesText+'</p></details></div></div>';
  }
  function prizeDetails(prizes) {
    return '<section class="card pool-prizes"><strong>本池奖品</strong>'+prizes.map(prize=>
      '<div class="result-row"><img src="'+esc(prizeImage(prize))+'" alt=""><div><strong>'+esc(prize.name)+'</strong>'+
      (prize.tier?'<small>'+esc(prize.tier)+'</small>':'')+
      (prize.description?'<small>'+esc(prize.description)+'</small>':'')+'</div>'+
      (prize.stock===0?'<small>已抽完</small>':'')+'</div>').join('')+'</section>';
  }
  function serviceDetails() {
    return '<details class="card"><summary>成交专属参考服务</summary>'+
      '<p>每组参考选配 3–4 项，具体服务按买家所属板块和实际需求确认。</p>'+
      dealServices.map(([group,audience,services])=>'<div class="result-row"><div><strong>'+group+
        '</strong><small>适用对象：'+audience+'</small><small>'+services+'</small></div></div>').join('')+'</details>';
  }
  function requiredLabel(label) {
    return '<span>'+label+' <span class="required-mark" aria-hidden="true">*</span></span>';
  }
  function upload(label) {
    return '<label>'+requiredLabel(label)+'<span class="upload-target">'+
      '<input name="proof" type="file" accept="image/*" required aria-label="'+label+'">'+
      '<span class="upload-plus" aria-hidden="true">+</span>'+
      '<span class="upload-caption" aria-hidden="true">上传图片</span></span></label>'+
      '<div class="filepreview" hidden><button type="button" class="secondary" data-action="zoom" aria-label="预览凭证"><img alt="凭证缩略图"></button> '+
      button('remove','删除','textbtn')+'</div>';
  }
  function application(){
    const a=state.application;
    return heading('专业买家报名')+'<p class="sub">'+(a.status==='pending'?'资料已提交，重新提交将更新本次申请。':esc(a.reason||'提交资质凭证，审核通过后即可抽奖。'))+'</p><form id="application"><label>'+requiredLabel('姓名')+'<input name="name" required maxlength="30" autocomplete="name" value="'+esc(a.name)+'"></label><label>'+requiredLabel('企业／门店名称')+'<input name="company" required maxlength="80" autocomplete="organization" value="'+esc(a.company)+'"></label><label>'+requiredLabel('凭证类型')+'<select name="kind" required>'+['营业执照','个人工作证','职业技能证书'].map(k=>'<option '+(a.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'+upload('资质凭证')+'<output aria-live="polite"></output><button class="primary wide">提交报名</button></form>'+button('open-deal','已在展位成交？去成交抽奖 ›','textbtn wide');
  }
  function dealPage(){
    return '<section class="hero">'+poolPicker('deal')+'<h1>登记成交</h1><p class="sub">输入成交展商提供的专属码，核验通过后即可抽奖。</p></section><form class="card" id="deal"><label>'+requiredLabel('展商专属码')+'<input name="vendorCode" autocomplete="off" required placeholder="请向展商获得获取"></label><output id="vendor"></output><label>'+requiredLabel('成交金额（元）')+'<input type="number" name="amount" inputmode="decimal" step=".01" min="500" required placeholder="最低 500.00"></label>'+upload('交易凭证图片')+'<output aria-live="polite"></output><button class="primary wide">提交凭证核验</button></form>'+
    (state.claims.length?'<section class="card"><strong>我的成交登记</strong>'+state.claims.slice().reverse().map(c=>'<div class="result-row"><div>'+esc(c.company||c.vendorCode)+'<small>¥'+esc(c.amount)+'</small></div>'+esc(({pending:'待核验',approved:'已通过',rejected:'未通过'})[c.status])+'</div>').join('')+'</section>':'')+entry('deal-wheel','查看成交转盘','剩余 '+state.pools.deal.chances+' 次','wheel')+serviceDetails();
  }
  function invites(){const rows=state.invites, count=rows.filter(r=>r.status==='approved').length;
    return '<section class="hero"><div class="eyebrow">专业买家奖池</div><h1>我的邀约</h1><p class="sub">好友通过审核后，获得一次抽奖机会。</p></section><section class="card"><div class="row"><strong>成功邀约 '+count+' 人</strong><small>剩余 '+Math.max(0,state.inviteCap-count)+' 次</small></div><div class="invite-code">'+(host?'<small>展商专属码请向展商获取，用于报名归属与成交核验。</small>':'<small>本地演示邀约码</small><strong>'+esc(state.inviteCode||'暂未发放')+'</strong>')+'</div></section><section class="card"><strong>我的邀约记录</strong>'+(rows.length?rows.map(r=>'<div class="result-row"><div>'+esc(r.displayName)+'<small>'+esc(statusName[r.status])+'</small></div>'+esc(r.rewarded?'已奖励 1 次':'待发放')+'</div>').join(''):'<div class="empty">还没有邀约记录</div>')+'</section>';}
  function prizes(){const filter=route().split('/')[1], rows=state.wins.filter(w=>!filter||w.pool===filter).slice().sort((a,b)=>b.at-a.at);
    return '<section class="hero"><div class="eyebrow">中奖记录</div><h1>我的奖品</h1></section><div class="tabs">'+[['','全部'],['pro','专业买家'],['deal','展商成交']].map(([id,label])=>'<a class="'+((filter||'')===id?'on':'')+'" href="#/prizes'+(id?'/'+id:'')+'">'+label+'</a>').join('')+'</div><div class="card">'+(rows.length?rows.map(w=>'<div class="result-row"><img src="'+esc(w.image)+'" alt=""><div><strong>'+esc(w.name)+'</strong><small>'+titles[w.pool]+(w.vendor?' · '+esc(w.vendor):'')+'</small></div><small>'+esc(date(w.at))+'</small></div>').join(''):'<div class="empty">暂无中奖记录</div>')+'</div>';}
  function render(){
    if(!state)return;
    const r=route();
    const active=r.startsWith('prizes')?'prizes':r==='invite'?'invite':'wheel';
    const body=active==='prizes'?prizes():active==='invite'?invites():r==='deal'?dealPage():wheelPage(r==='deal-wheel'?'deal':'pro');
    app.classList.toggle('gift-page',active==='wheel');
    app.classList.toggle('records-page',active!=='wheel');
    app.innerHTML='<header class="top"><span class="brand">CIBE广州展-万有引力嘉年华</span></header>'+body+nav(active);
    const enteringWheel=r!==locationRoute&&active==='wheel'&&r!=='deal';
    locationRoute=r;
    if(enteringWheel)checkLocation().catch(()=>{});
    if(firstSheet){firstSheet=false;if(r==='wheel'&&state.application.status==='new')dialog(application());}
  }
  function previewTransaction(update){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('cibe-wheel-preview',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('state');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        const transaction=db.transaction('state','readwrite');
        const store=transaction.objectStore('state');
        let next, failure, changed;
        transaction.onabort=()=>{db.close();reject(failure||transaction.error);};
        transaction.oncomplete=()=>{
          db.close();
          // The database is authoritative; this mirror notifies other open tabs.
          if(changed){try{localStorage.setItem(key,JSON.stringify(next));}catch{}}
          resolve(next);
        };
        const read=store.get(key);
        read.onsuccess=()=>{
          try{
            next=read.result||readLocal();
            if(update)update(next);
            changed=Boolean(update||!read.result);
            if(changed)store.put(next,key);
          }catch(error){
            failure=error;
            transaction.abort();
          }
        };
      };
    });
  }
  async function localChange(update){
    if(preview){state=await previewTransaction(update);return;}
    function commit(){
      const next=readLocal();
      update(next);
      localStorage.setItem(key,JSON.stringify(next));
      state=next;
    }
    if(navigator.locks)return navigator.locks.request(key,commit);
    commit();
  }
  const drawSyncKey=()=> 'wheel-draw-sync-'+state.id;
  async function syncHostState(){
    const previousId=state?.id;
    state=await host.getState();
    if(previousId&&previousId!==state.id)return;
    const pending=sessionStorage.getItem(drawSyncKey());
    if(pending){
      finishRequest(pending);
      sessionStorage.removeItem(drawSyncKey());
    }
  }
  function scheduleReviewPoll(){
    clearInterval(pollTimer);
    pollTimer=null;
    if(!host||!state||state.application.status!=='pending')return;
    pollTimer=setInterval(()=>{if(loadFailed||loading||busy||sheet.open||document.hidden)return;refresh();},12000);
  }
  async function refresh(){
    if(loading||busy)return;loading=true;
    try{
      const prevStatus=state?.application?.status;
      if(host)await syncHostState();
      else state=preview?await previewTransaction():readLocal();
      loadFailed=false;
      if(host&&prevStatus==='pending'&&state.application.status!==prevStatus){
        const tip=state.application.reason||statusName[state.application.status]||'报名状态已更新';
        notice(tip);
      }
      render();
      scheduleReviewPoll();
    }
    catch(e){
      loadFailed=true;
      const msg=esc(e?.message||'网络或服务异常');
      const apiHint=host?'<p class="muted" style="margin:12px 0;font-size:14px;line-height:1.5">请确认终端已启动 API（端口 3000）；手机访问请使用电脑局域网 IP，并加 <code>apiBase=http://电脑IP:3000</code></p>':'';
      const sample=location.origin+location.pathname+'?api=1&phone=13900008888'+location.hash;
      const fixLink='<p style="margin:12px 0;font-size:14px"><a href="'+esc(sample)+'" style="color:#8b1f4a">点此使用正确联调链接（phone=13900008888）</a></p>';
      app.innerHTML='<section class="hero"><h1>活动加载失败</h1><p style="margin:12px 0;color:#5c2d45;white-space:pre-wrap;text-align:left;max-width:20rem">'+msg+'</p>'+fixLink+apiHint+button('retry','重新加载')+'</section>';
    }
    finally{loading=false;}
  }
  async function resolveVendor(code){
    if(host)return host.getVendor(code);
    const vendors={CIBE01:'广州佳美展览有限公司',CIBE02:'珀莱雅展位 B12'};
    return vendors[code]?{company:vendors[code],drawCode:'D-'+code}:null;
  }
  async function checkVendor(input){
    const seq=++vendorSeq, out=document.querySelector('#vendor'), code=normalizeVendorCode(input.value);
    if(!code){out.textContent='';return;}
    try{const v=await resolveVendor(code);if(seq===vendorSeq&&out.isConnected)out.textContent=v?v.company+' · 专属抽奖码 '+v.drawCode:'未找到该展商，请核对专属码';}
    catch{if(seq===vendorSeq)out.textContent='展商信息加载失败，请重试';}
  }
  function imageData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('图片读取失败，请重新选择'));reader.readAsDataURL(file);});}
  const defaultVenue={lat:23.103,lng:113.361,radius:1200,maxAccuracy:80};
  function locationPanel(){
    return '<div class="location-panel"><span data-location-status role="status" class="location-status '+locationStatus.tone+'">'+
      esc(locationStatus.text)+'</span><button type="button" class="location-check" data-action="locate"'+
      (locationStatus.tone==='blocked'?'':' hidden')+'>重新定位</button>'+
      '<small data-device-location'+(locationStatus.device?'':' hidden')+'>'+esc(locationStatus.device)+'</small>'+
      (preview&&!host?'<small>本地演示抽奖不要求到场</small>':'')+'</div>';
  }
  function setLocationStatus(tone,text,device){
    locationStatus={tone,text,device};
    const status=document.querySelector('[data-location-status]');
    if(!status)return;
    status.className='location-status '+tone;
    status.textContent=text;
    const details=document.querySelector('[data-device-location]');
    details.textContent=device||'';
    details.hidden=!device;
    document.querySelector('[data-action=locate]').hidden=tone!=='blocked';
  }
  function checkLocation(){
    if(!locationRequest){
      locationRequest=verifyLocation().finally(()=>{locationRequest=null;});
    }
    return locationRequest;
  }
  async function verifyLocation(){
    setLocationStatus('checking','正在检测定位…');
    let position;
    try{
      position=await coordinate();
    }catch(error){
      setLocationStatus('blocked',error.message);
      throw error;
    }
    const {lat,lng,accuracy}=position;
    const venue=state.venue||defaultVenue;
    const rad=Math.PI/180;
    const a=Math.sin((lat-venue.lat)*rad/2)**2+
      Math.cos(lat*rad)*Math.cos(venue.lat*rad)*Math.sin((lng-venue.lng)*rad/2)**2;
    const distance=2*6371000*Math.asin(Math.sqrt(Math.min(1,a)));
    const distanceLabel=distance<1000?Math.round(distance)+' 米':(distance/1000).toFixed(1)+' 公里';
    const device='定位精度约 '+Math.ceil(accuracy)+' 米 · 距展馆中心 '+distanceLabel;
    const reason=accuracy>venue.maxAccuracy?'定位精度不足，请到展馆内开阔处重试':
      distance>venue.radius?'请到广州琶洲广交会展馆范围内再抽奖':'';
    if(reason){
      setLocationStatus('blocked',reason,device);
      throw Error(reason);
    }
    setLocationStatus('inside','定位通过 · 广州琶洲广交会展馆',device);
    return position;
  }
  function coordinate(){
    return new Promise((resolve,reject)=>{
      if(!window.isSecureContext){
        reject(Error('请通过 HTTPS 打开活动页并开启定位'));
        return;
      }
      if(!navigator.geolocation){
        reject(Error('当前环境无法定位，请在支持定位的小程序或浏览器中打开'));
        return;
      }
      navigator.geolocation.getCurrentPosition(({coords})=>{
        const {latitude:lat,longitude:lng,accuracy}=coords;
        if(![lat,lng,accuracy].every(Number.isFinite)||accuracy<=0){
          reject(Error('定位结果不完整，请重新定位'));
          return;
        }
        resolve({lat,lng,accuracy});
      },error=>reject(Error(error.code===1?'请开启定位权限后重试':'暂时无法获取定位，请重试')),
      {timeout:10000,maximumAge:0,enableHighAccuracy:true});
    });
  }
  async function spin(){
    const pool=route()==='deal-wheel'?'deal':'pro';
    if(host&&sessionStorage.getItem(drawSyncKey())){
      busy=true;
      try{
        await syncHostState();
        notice('抽奖状态已同步');
      }catch{
        notice('暂时无法同步上次抽奖，请重试');
      }finally{busy=false;render();}
      return;
    }
    if(pool==='pro'&&state.application.status!=='approved'){
      if(state.application.status==='pending')dialog(heading('报名审核中')+'<p class="sub">审核结果将在此更新。</p>'+button('retry','刷新审核结果')+button('apply','更新报名资料','textbtn wide')+button('open-deal','去成交买家抽奖','textbtn wide'));
      else dialog(application());return;
    }
    if(pool==='deal'&&!hasDealRegistration()){go('deal');return;}
    if(!state.pools[pool].chances){
      if(pool==='deal'){
        const message=state.claims.some(claim=>claim.status==='pending')?'成交登记正在核验，核验通过后可抽奖。':'可查看成交登记记录或登记新的成交。';
        dialog(heading('暂无可抽奖次数')+'<p class="sub">'+message+'</p><a class="primary wide" href="#/deal">查看成交登记</a>');
      }else dialog(heading('本池次数已用完')+'<p class="sub">邀约同行完成报名并通过审核，可获得专业买家池机会。</p>'+button('invite','去邀约'));
      return;
    }
    busy=true;const hub=document.querySelector('.hub');hub.disabled=true;const disc=document.querySelector('.disc'), list=drawPrizes(state.pools[pool]);
    try{
      let win, loseMessage, syncPending=false;
      if(host){
        const op='draw-'+pool;
        const position=await checkLocation();
        const outcome=await host.draw({pool,position,requestId:requestId(op)});
        if(outcome?.status==='not_won')loseMessage=outcome.message||'本次未中奖';
        else{
          win=outcome?.status==='won'?outcome.win:outcome;
          if(win?.id==null||!win.name)throw Error('暂无法确认抽奖结果，请重试');
        }
        sessionStorage.setItem(drawSyncKey(),op);
        try{await syncHostState();}
        catch{syncPending=true;}
      }
      else if(preview){await localChange(s=>{
        const data=s.pools[pool], available=drawPrizes(data);
        if(pool==='pro'&&s.wins.some(record=>record.pool===pool&&prizeCatalog.pro.some(prize=>prize.id===record.id)))throw Error('专业买家奖池每人限中一次');
        if(pool==='deal'&&s.wins.some(record=>record.pool==='deal'&&record.at>=(s.dealPreviewResetAt||0)&&chinaDay(record.at)===s.dealDay))throw Error('成交奖池今日中奖名额已用完');
        if(!data.chances||!available.length)throw Error('本池暂无可用次数或奖品');
        const prize=available[Math.floor(Math.random()*available.length)];
        prize.stock--;data.chances--;win={...prize,pool,at:Date.now(),vendor:pool==='deal'?'体验展商':''};s.wins.push(win);
      });}else throw Error('请在小程序中连接抽奖服务');
      const syncHint=syncPending?'<p class="sub">结果已确认，剩余次数暂未同步。再次点击抽奖可刷新状态。</p>':'';
      if(loseMessage){
        if(disc.isConnected)dialog(heading('本次未中奖')+'<p class="sub">'+esc(loseMessage)+'</p>'+syncHint);
      }else{
        const idx=list.findIndex(p=>String(p.id)===String(win.id));
        if(idx>=0){
          disc.style.transform='rotate('+(1800+360-sectorCenter(idx,list.length))+'deg)';
          await new Promise(r=>setTimeout(r,matchMedia('(prefers-reduced-motion: reduce)').matches?0:3250));
        }
        if(disc.isConnected)dialog(heading('恭喜中奖')+'<img class="prize-photo" alt="" src="'+esc(prizeImage(win))+'"><h2 style="text-align:center">'+esc(win.name)+'</h2><p class="sub" style="text-align:center">'+titles[pool]+'</p>'+syncHint+button('prizes','查看我的奖品'));
      }
    }catch(e){
      if(preview&&!host){
        try{state=await previewTransaction();}catch{}
      }
      notice(e.message||'抽奖请求失败，请重试');
    }finally{busy=false;render();}
  }
  function requestId(op){const k='wheel-request-'+state.id+'-'+op;let id=sessionStorage.getItem(k);if(!id){id=uid();sessionStorage.setItem(k,id);}return id;}
  function finishRequest(op){sessionStorage.removeItem('wheel-request-'+state.id+'-'+op);}
  async function submit(form){
    busy=true;const btn=form.querySelector('button:not([type])'),out=form.querySelector('output:last-of-type');btn.disabled=true;out.textContent='正在提交…';
    try{
      const f=new FormData(form), file=f.get('proof');
      if(!file?.size||!file.type.startsWith('image/'))throw Error('请选择凭证图片');
      if(form.id==='application'){
        const info={name:f.get('name').trim(),company:f.get('company').trim(),kind:f.get('kind')};
        if(!info.name||!info.company)throw Error('请填写姓名和企业／门店名称');
        if(host){await host.submitApplication({...info,file});state=await host.getState();}
        else{const proof=await imageData(file);await localChange(s=>s.application={...info,status:'pending',proof});}
        sheet.close();render();notice(host?'报名已提交，等待审核':'资料已保存到本机，等待接入后台审核');
      }else{
        const vendorCode=normalizeVendorCode(f.get('vendorCode')), amount=Number(f.get('amount')),vendor=await resolveVendor(vendorCode);
        if(!vendor)throw Error('展商码无效，请核对');
        if(!Number.isFinite(amount)||amount<500)throw Error('成交金额须大于等于 500 元');
        if(state.claims.some(c=>c.vendorCode===vendorCode&&c.status!=='rejected'))throw Error('该展商已有成交登记，请查看核验状态');
        let result;
        if(host){result=await host.verifyDeal({vendorCode,amount,file,requestId:requestId('deal-'+vendorCode)});finishRequest('deal-'+vendorCode);state=await host.getState();}
        else{const proof=await imageData(file);await localChange(s=>{if(s.claims.some(c=>c.vendorCode===vendorCode&&c.status!=='rejected'))throw Error('该展商已有成交登记');s.claims.push({vendorCode,company:vendor.company,amount,proof,status:'pending'});});result={status:'pending'};}
        if(result.status==='approved'){go('deal-wheel');notice('核验通过，成交池 +1 次');}
        else if(result.status==='rejected'){throw Error(result.reason||'凭证核验未通过，请检查后重传');}
        else{render();notice(host?'成交资料已提交，等待核验':'已保存本地登记，等待接入火山引擎核验');}
      }
    }catch(e){out.textContent=e.name==='QuotaExceededError'?'本地空间不足，请选用较小的图片':e.message||'提交失败，请重试';out.className='error';}
    finally{busy=false;btn.disabled=false;}
  }
  document.addEventListener('submit',e=>{e.preventDefault();if(!busy)submit(e.target);});
  document.addEventListener('input',e=>{if(e.target.name==='vendorCode')checkVendor(e.target);});
  let objectUrl;
  document.addEventListener('change',e=>{
    if(e.target.matches('[data-pool-picker]')){
      go(e.target.value==='deal'?dealEntryRoute():'wheel');
      return;
    }
    if(e.target.name!=='proof')return;
    const box=e.target.form.querySelector('.filepreview');if(objectUrl)URL.revokeObjectURL(objectUrl);
    const file=e.target.files[0];
    box.hidden=!file;
    e.target.closest('.upload-target').querySelector('.upload-caption').textContent=file?'更换图片':'上传图片';
    objectUrl=file?URL.createObjectURL(file):undefined;
    const thumbnail=box.querySelector('img');
    if(objectUrl)thumbnail.src=objectUrl;
    else thumbnail.removeAttribute('src');
  });
  document.addEventListener('click',async e=>{
    const act=e.target.closest('[data-action]')?.dataset.action;if(!act||busy)return;
    if(act==='close')sheet.close();
    if(act==='open-deal')go(dealEntryRoute());
    if(act==='apply')dialog(application());
    if(act==='locate'){
      if(locationStatus.tone==='checking')return;
      try{await checkLocation();}catch{/* The status row shows the reason. */}
      return;
    }
    if(act==='spin')await spin();
    if(act==='retry'){sheet.close();await refresh();}
    if(act==='invite'||act==='prizes')go(act);
    if(act==='remove'){const form=e.target.closest('form');form.elements.proof.value='';form.elements.proof.dispatchEvent(new Event('change',{bubbles:true}));}
    if(act==='zoom'&&objectUrl){const zoom=document.createElement('dialog');zoom.innerHTML='<div class="sheet"><img alt="凭证预览" style="width:100%" src="'+esc(objectUrl)+'"><button class="secondary wide">关闭预览</button></div>';document.body.append(zoom);zoom.querySelector('button').onclick=()=>zoom.close();zoom.onclose=()=>zoom.remove();zoom.showModal();}
  });
  window.addEventListener('hashchange',()=>{sheet.close();render();});
  window.addEventListener('storage',e=>{if(!host&&e.key===key&&!busy&&!sheet.open)refresh();});
  document.addEventListener('visibilitychange',()=>{if(loadFailed||document.hidden||!host||sheet.open||document.querySelector('form'))return;refresh();});
  app.innerHTML='<section class="hero">正在加载活动…</section>';refresh();
})();
