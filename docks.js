// Independent, bounded edge positioning. No page-controlled icon markup.
var CRM_DOCK = CRM_DOCK || (() => {
  const glyphs={
    search:'M15 15l6 6 M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
    file:'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8m-8 4h8',
    layers:'M12 3 22 9 12 15 2 9z M2 13l10 6 10-6 M2 17l10 6 10-6',
    database:'M21 5c0 2-4 3-9 3S3 7 3 5s4-3 9-3 9 1 9 3z M3 5v14c0 2 4 3 9 3s9-1 9-3V5 M3 12c0 2 4 3 9 3s9-1 9-3',
    compass:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M16 8l-2 6-6 2 2-6z',
    'list-search':'M3 5h13 M3 10h8 M3 15h5 M3 20h7 M18 17l4 4 M19 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    code:'m8 6-6 6 6 6m8-12 6 6-6 6m-2-16-4 20',
    chart:'M3 3v18h18 M8 15v-4 M13 15V6 M18 15V9',
    check:'M5 12l4 4L19 6',
    'shield-check':'M12 2l8 4v6c0 4-3 7-8 10-5-3-8-6-8-10V6z M8 12l3 3 5-6',
    target:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    percent:'M5 19 19 5 M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    classic:'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4',
    lightning:'M13 2 4 14h7l-1 8 10-12h-7z'
  };
  function icon(button,name){
    if(!Object.hasOwn(glyphs,name))return;
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    Object.entries({viewBox:'0 0 24 24',width:'16',height:'16','aria-hidden':'true',fill:name==='lightning'?'currentColor':'none',stroke:name==='lightning'?'none':'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round'}).forEach(([k,v])=>svg.setAttribute(k,v));
    p.setAttribute('d',glyphs[name]);svg.append(p);button.replaceChildren(svg);
  }
  function attach(button,kind,{onPlace=()=>{},fixedIcon=null}={}){
    const href=location.href,key=CRM_PREF.key(href,kind),legacy=kind==='search'?sfshPreferenceKeys(href)?.position:null;
    if(!key) return {destroy(){},get dragged(){return false;}};
    let pref=CRM_PREF.dock(kind),drag=null,suppress=false,changed=false,disposed=false;
    const controller=new AbortController(), opts={signal:controller.signal};
    button.classList.add('crm-independent-dock');
    function place(){
      if(disposed)return;
      const vertical=pref.side==='right'||pref.side==='left',size=pref.size;
      const max=Math.max(0,(vertical?innerHeight:innerWidth)-size);
      const offset=Math.round(pref.ratio*max);
      const style=button.style;
      Object.assign(style,{top:'auto',right:'auto',bottom:'auto',left:'auto'});
      style[pref.side]='0px'; style[vertical?'top':'left']=offset+'px';
      button.dataset.crmSide=pref.side;
      style.setProperty('--crm-dock-color',pref.color);style.setProperty('--crm-dock-ink',CRM_PREF.ink(pref.color));style.setProperty('--crm-dock-size',pref.size+'px');style.setProperty('--crm-dock-opacity',String(pref.opacity/100));
      onPlace(pref,offset);
    }
    function apply(value,prev){pref=CRM_PREF.dock(kind,value,prev);if(kind!=='switcher')icon(button,pref.icon);else if(fixedIcon)icon(button,fixedIcon());place();}
    apply(null);
    chrome.storage.local.get(legacy?[key,legacy]:[key]).then(saved=>{if(!disposed&&!changed&&!drag)apply(saved[key],saved[legacy]);}).catch(()=>{});
    function onStorage(changes,area){
      if(area==='local'&&Object.hasOwn(changes,key)){changed=true;drag=null;apply(changes[key].newValue);}
    }
    chrome.storage.onChanged.addListener(onStorage);
    window.addEventListener('resize',place,opts);
    button.addEventListener('pointerdown',e=>{
      if(!e.isTrusted||e.button!==0||e.isPrimary===false||button.disabled)return;
      suppress=false;const vertical=['left','right'].includes(pref.side);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,vertical,offset:pref.ratio*Math.max(0,(vertical?innerHeight:innerWidth)-pref.size),moved:false};button.setPointerCapture(e.pointerId);
    },opts);
    button.addEventListener('pointermove',e=>{
      if(!e.isTrusted||!drag||e.pointerId!==drag.id)return;
      if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
      drag.moved=true;changed=true;
      pref.ratio=Math.max(0,Math.min(1,(drag.offset+(drag.vertical?e.clientY-drag.y:e.clientX-drag.x))/Math.max(1,(drag.vertical?innerHeight:innerWidth)-pref.size)));place();
    },opts);
    function finish(e){if(!drag||e.pointerId!==drag.id)return;suppress=drag.moved||e.type!=='pointerup';if(drag.moved)chrome.storage.local.set({[key]:pref}).catch(()=>{});drag=null;}
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,finish,opts);
    button.addEventListener('click',e=>{if(suppress&&e.detail!==0){suppress=false;e.preventDefault();e.stopImmediatePropagation();}}, {...opts,capture:true});
    return {destroy(){disposed=true;controller.abort();chrome.storage.onChanged.removeListener(onStorage);},place};
  }
  return {attach,icon};
})();
