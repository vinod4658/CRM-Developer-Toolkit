// Validated local preferences; feature switches are browser-profile-wide,
// appearance and drag positions are scoped to the Salesforce My Domain.
var CRM_PREF = CRM_PREF || (() => {
  const featureKey='crmToolkitFeaturesV1';
  const defaults={converter:true,coverage:true,switcher:false};
  const docks={
    search:{side:'right',color:'#0176d3',icon:'search',ratio:.4},
    coverage:{side:'right',color:'#475569',icon:'code',ratio:.52},
    switcher:{side:'right',color:'#374151',icon:'fixed',ratio:.18}
  };
  const icons={search:['search','file','layers','database','compass','list-search'],coverage:['code','chart','check','shield-check','target','percent'],switcher:['fixed']};
  const sides=['left','right','top','bottom'];
  const themes=['light','dark','terminal'];
  const defaultTheme='light';
  function theme(value){return themes.includes(value)?value:defaultTheme;}
  function features(raw){return Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,typeof raw?.[k]==='boolean'?raw[k]:v]));}
  const clampStep=(value,min,max,step,fallback)=>Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value/step)*step)):fallback;
  function dock(kind,raw,legacy){
    if(!Object.hasOwn(docks,kind))throw Error('Invalid dock');
    const d=docks[kind];
    const r=Number.isFinite(raw?.ratio)?raw.ratio:Number.isFinite(legacy)?legacy:d.ratio;
    return {side:sides.includes(raw?.side)?raw.side:d.side,color:typeof raw?.color==='string'&&/^#[0-9a-f]{6}$/i.test(raw.color)?raw.color.toLowerCase():d.color,icon:icons[kind].includes(raw?.icon)?raw.icon:d.icon,ratio:Math.min(1,Math.max(0,r)),size:clampStep(raw?.size,20,48,2,28),opacity:clampStep(raw?.opacity,30,100,5,100)};
  }
  function key(url,kind){const p=sfshPreferenceKeys(url);return p&&Object.hasOwn(docks,kind)?'crmToolkitDockV1:'+kind+':'+p.position.slice('sfshDockPosition:'.length):null;}
  function ink(hex){const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b>.179?'#000000':'#ffffff';}
  return {featureKey,features,dock,key,ink,icons,sides,themes,theme,defaultTheme,kinds:Object.keys(docks)};
})();
