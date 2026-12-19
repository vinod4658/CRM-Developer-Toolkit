// Separate opt-in dock; use the standalone extension's existing host marker
// to avoid double mounting when that version is installed alongside Toolkit.
(()=>{
  'use strict';
  let enabled=false,button=null,dock=null,mode=null,blocked=false,preferenceChanged=false;
  function remove(){dock?.destroy();dock=null;button?.remove();button=null;mode=null;}
  function mount(){
    const current=crmSwitchInterface(location.href);
    if(!enabled||!current||blocked){remove();return;}
    if(current===mode&&button?.isConnected)return;
    remove();
    if(document.getElementById('sf-interface-switcher-floating'))return;
    button=document.createElement('button');button.type='button';button.id='sf-interface-switcher-floating';mode=current;
    const label=current==='lightning'?'Switch to Classic':'Switch to Lightning';
    button.title=label;button.setAttribute('aria-label',label);
    document.documentElement.append(button);
    dock=CRM_DOCK.attach(button,'switcher',{fixedIcon:()=>current==='classic'?'lightning':'classic'});
    button.addEventListener('click',e=>{
      if(!e.isTrusted||!enabled||blocked||button.disabled)return;
      button.disabled=true;button.title='Switching…';
      try{location.assign(crmSwitchTarget(location.href,current));}catch{button.disabled=false;button.title=label;}
    });
  }
  function apply(raw){enabled=CRM_PREF.features(raw).switcher;mount();}
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,CRM_PREF.featureKey)){preferenceChanged=true;apply(changes[CRM_PREF.featureKey].newValue);}});
  chrome.storage.local.get(CRM_PREF.featureKey).then(saved=>{if(!preferenceChanged)apply(saved[CRM_PREF.featureKey]);}).catch(()=>{});
  chrome.runtime.onMessage.addListener((m,s)=>{if(s.id===chrome.runtime.id&&m?.type==='SFSH_CACHE_INVALIDATED'&&m.scope===null){blocked=true;remove();}});
  window.navigation?.addEventListener('currententrychange',mount);
  window.addEventListener('popstate',mount);
  window.addEventListener('pageshow',mount);
  const observer=new MutationObserver(()=>{if(enabled&&!blocked&&!button?.isConnected)mount();});
  observer.observe(document.documentElement,{childList:true});
})();
