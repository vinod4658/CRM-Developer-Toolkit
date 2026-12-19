(()=>{
  'use strict';
  const route=/^\/(?:setup\/ui\/(?:listDebugLogs\.apexp|listApexTraces\.apexp|debugLogs\.jsp)|lightning\/setup\/(?:ApexDebugLogs|DebugLogs)\/(?:home|page)|07L)\/?$/i;
  const ids={logs:'sfsh-debug-manager',flags:'sfsh-trace-manager'};
  const panels=new Map();
  let busy=false, timer=null, routeHref=null, generation=0, blocked=false;
  const relevant=()=>!blocked&&route.test(location.pathname);
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const send=async(type,args={})=>{const r=await chrome.runtime.sendMessage({type,...args});if(!r?.ok)throw Error(r?.error||'Salesforce operation unavailable. Try Refresh.');return r;};
  const kindLabel=kind=>kind==='flags'?'user trace flags':'debug logs';
  function updateButtons(){for(const panel of panels.values())for(const btn of panel.buttons)btn.disabled=busy;}
  function clean(){
    generation++;
    for(const p of panels.values()){p.root.remove();p.stats.remove();}
    panels.clear();busy=false;
  }
  function showStats(panel,total,bytes){
    panel.stats.textContent=panel.kind==='logs'?' ('+total.toLocaleString()+') | '+(bytes/1048576).toFixed(2)+' MiB':' ('+total.toLocaleString()+')';
  }
  function current(panel,token){return token===generation&&relevant()&&location.href===routeHref&&panel.root.isConnected;}
  async function count(panel){
    const gen=generation;
    try{const r=await send('SFSH_DEBUG_SUMMARY',{kind:panel.kind});if(gen===generation&&panel.root.isConnected)showStats(panel,r.total,r.bytes);}
    catch{if(gen===generation&&panel.root.isConnected)panel.stats.textContent=' (unavailable)';}
  }
  async function run(panel,filter,event){
    if(!event.isTrusted||busy||!relevant())return;
    const gen=++generation;busy=true;updateButtons();panel.menu&&(panel.menu.hidden=true);panel.menuButton?.setAttribute('aria-expanded','false');
    let token=null,reload=false;
    try{
      panel.status.textContent='Preparing selection…';
      const preview=await send('SFSH_DEBUG_PREPARE',{kind:panel.kind,filter});
      token=preview.token||null;
      if(!current(panel,gen))return;
      if(!preview.total){panel.status.textContent='No matching '+kindLabel(panel.kind)+'.';return;}
      if(!token||!Number.isSafeInteger(preview.total)||preview.total<1)throw Error('Invalid deletion preview');
      const scope=filter==='all'?'all accessible':filter==='mine'?'your own':'all Developer Console';
      const note=panel.kind==='flags'?'Existing debug logs and class/trigger trace-level overrides will remain unchanged.':'Trace flags will remain unchanged.';
      const question='Permanently delete '+preview.total.toLocaleString()+' '+scope+' '+kindLabel(panel.kind)+'?\n\nSalesforce org: '+preview.org+'\n'+note;
      if(!confirm(question)){panel.status.textContent='';return;}
      if(!current(panel,gen))return;
      panel.status.textContent='Validating selection…';await send('SFSH_DEBUG_CONFIRM',{token});
      let stopped=false;
      while(current(panel,gen)){
        const progress=await send('SFSH_DEBUG_STEP',{token});
        panel.status.textContent='Processed '+progress.processed+' / '+progress.total+' · Deleted '+progress.succeeded;
        stopped=progress.stopped;
        if(progress.done)break;
      }
      if(!current(panel,gen))return;
      panel.status.textContent='Verifying remaining records…';
      const result=await send('SFSH_DEBUG_VERIFY',{token});
      if(!current(panel,gen))return;
      showStats(panel,result.accessible,result.bytes);
      panel.status.textContent=(result.total-result.remaining)+' of '+result.total+' selected '+kindLabel(panel.kind)+' removed; '+result.remaining+' remain.'+(stopped?' Operation interrupted.':'');
      reload=result.remaining===0&&!stopped;
    }catch(e){if(current(panel,gen))panel.status.textContent=e.message||'Operation unavailable. Refresh Salesforce.';}
    finally{
      if(token)await send('SFSH_DEBUG_END',{token}).catch(()=>{});
      if(current(panel,gen)){busy=false;updateButtons();
        if(reload)setTimeout(()=>{if(!busy&&current(panel,gen))location.reload();},1800);
      }else if(gen===generation){busy=false;updateButtons();}
    }
  }
  function styleButton(btn,native,primary){
    const s=getComputedStyle(native);
    for(const prop of ['fontFamily','fontSize','fontWeight','lineHeight','padding','borderRadius','borderWidth','borderStyle','boxSizing'])btn.style[prop]=s[prop];
    btn.style.setProperty('height',(native.getBoundingClientRect().height||21)+'px','important');
    btn.style.boxSizing='border-box';btn.style.minHeight='0';btn.style.margin='0';btn.style.verticalAlign='middle';
    if(primary){btn.style.color='#fff';btn.style.background='#ba0517';btn.style.borderColor='#a50015';}
  }
  function findSection(kind){
    const matches=table=>{
      const heads=[...table.querySelectorAll('th')].map(x=>x.textContent.trim().toLowerCase());
      return kind==='logs'?heads.includes('log size (bytes)')&&heads.includes('start time')&&heads.includes('operation'):
        heads.includes('log type')&&heads.includes('requested by')&&heads.includes('expiration date');
    };
    const table=[...document.querySelectorAll('table')].filter(matches).sort((a,b)=>a.querySelectorAll('th').length-b.querySelectorAll('th').length||a.querySelectorAll('*').length-b.querySelectorAll('*').length)[0];
    if(!table)return null;
    const scope=table.closest('.bPageBlock, .apexp, .slds-card')||table.parentElement;
    const title=kind==='logs'?'Debug Logs':'User Trace Flags';
    const heading=[...scope.querySelectorAll('h1,h2,h3,h4,.mainTitle,.pbTitle')].find(n=>n.textContent.trim()===title);
    const native=[...scope.querySelectorAll('input,button,a')].find(n=>(n.value||n.textContent||'').trim().toLowerCase()===(kind==='logs'?'delete all':'new'));
    if(!native)return null;
    return {native,heading};
  }
  function mountSection(kind){
    if(panels.get(kind)?.root.isConnected||document.getElementById(ids[kind]))return;
    const found=findSection(kind);if(!found)return;
    const {native,heading}=found;
    const root=el('span','crm-debug-manager');root.id=ids[kind];
    const stats=el('span','crm-debug-stats',' (…)'),status=el('span','crm-debug-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const panel={kind,root,stats,status,buttons:[]};
    function action(label,filter,parent,primary=false){
      const btn=el('button','crm-debug-action',label);btn.type='button';
      if(kind==='logs')styleButton(btn,native,primary);
      btn.addEventListener('click',e=>run(panel,filter,e));panel.buttons.push(btn);parent.append(btn);
    }
    if(kind==='logs'){
      action('Clear All Logs','all',root,true);
    }else{
      const anchor=el('span','crm-debug-menu-anchor'),button=el('button','crm-debug-action','Clear Trace Flags ▾');button.type='button';styleButton(button,native,true);button.setAttribute('aria-expanded','false');
      const menu=el('span','crm-debug-menu');menu.hidden=true;
      panel.menu=menu;panel.menuButton=button;panel.buttons.push(button);
      action('Clear All Trace Flags','all',menu);action('Clear All DevConsole Trace Flags','devconsole',menu);
      action('Clear My Trace Flags','mine',menu);
      anchor.append(button,menu);root.append(anchor);
      button.addEventListener('click',e=>{if(!e.isTrusted||busy)return;menu.hidden=!menu.hidden;button.setAttribute('aria-expanded',String(!menu.hidden));});
    }
    if(heading){heading.append(stats);}else root.append(stats);
    root.append(status);native.after(root);panels.set(kind,panel);
    updateButtons();count(panel);
  }
  function mount(){if(!relevant())return;mountSection('flags');mountSection('logs');}
  const observer=new MutationObserver(()=>{if([...panels.values()].filter(x=>x.root.isConnected).length===2)return;clearTimeout(timer);timer=setTimeout(mount,200);});
  function routeChanged(){
    observer.disconnect();clearTimeout(timer);
    if(routeHref!==location.href||!relevant()){clean();routeHref=location.href;}
    if(!relevant())return;
    observer.observe(document.documentElement,{childList:true,subtree:true});mount();
  }
  document.addEventListener('pointerdown',e=>{
    if(!e.isTrusted)return;
    for(const p of panels.values())if(p.menu&&!p.menu.hidden&&!p.root.contains(e.target)){p.menu.hidden=true;p.menuButton.setAttribute('aria-expanded','false');}
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const p of panels.values())if(p.menu){p.menu.hidden=true;p.menuButton.setAttribute('aria-expanded','false');}});
  chrome.runtime.onMessage.addListener((m,s)=>{if(s.id===chrome.runtime.id&&m?.type==='SFSH_CACHE_INVALIDATED'&&m.scope===null){blocked=true;routeChanged();}});
  window.navigation?.addEventListener('currententrychange',routeChanged);
  window.addEventListener('popstate',routeChanged);
  window.addEventListener('pageshow',routeChanged);
  window.addEventListener('pagehide',()=>{clean();observer.disconnect();clearTimeout(timer);routeHref=null;});
  routeChanged();
})();
