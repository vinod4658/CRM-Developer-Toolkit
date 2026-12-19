'use strict';
function convertId(value) {
  if (!/^[A-Za-z0-9]{15}$/.test(value)) return '';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
  let suffix = '';
  for (let group = 0; group < 3; group++) {
    let mask = 0;
    for (let bit = 0; bit < 5; bit++) {
      if (/[A-Z]/.test(value[group * 5 + bit])) mask |= 1 << bit;
    }
    suffix += alphabet[mask];
  }
  return value + suffix;
}
document.getElementById("version").textContent = "v" + (chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version);
const source = document.getElementById('source');
const result = document.getElementById('result');
const validation = document.getElementById('validation');
const status = document.getElementById('status');
const copy = document.getElementById('copy');
function update() {
  const value = source.value.trim();
  result.value = convertId(value);
  copy.disabled = !result.value;
  validation.classList.toggle('invalid', Boolean(value && !result.value));
  source.setAttribute('aria-invalid', String(Boolean(value && !result.value)));
  validation.textContent = value && !result.value ? `${value.length}/15 · Enter exactly 15 alphanumeric characters.` : `${value.length}/15 characters`;
  status.textContent = '';
}
source.addEventListener('input', update);
document.getElementById('clear').addEventListener('click', () => { source.value = ''; update(); source.focus(); });
copy.addEventListener('click', async event => {
  if (!event.isTrusted) return;
  const value = convertId(source.value.trim());
  if (!value) return;
  try { await navigator.clipboard.writeText(value); if (result.value === value) status.textContent = 'Copied to clipboard.'; }
  catch { if (result.value === value) { result.select(); status.textContent = 'Copy unavailable. Press Ctrl+C to copy the selected ID.'; } }
});
update();

// Global feature switches; appearance is scoped to the active Salesforce org.
(()=>{
  const $=id=>document.getElementById(id), settings=$('settings'), converter=$('converter'), off=$('converter-off'), note=$('settings-status'), gear=$('settings-open');
  const gearGraphic=gear.firstElementChild.cloneNode(true);
  let current=CRM_PREF.features(), settingsOpen=false, url=null, org=null, changed=false, section='features', selectedDock='search', featureWrites=Promise.resolve();
  const titleNames={search:'Metadata Search',coverage:'Code Coverage',switcher:'Interface Switcher'};
  const iconNames={search:'Magnifier',file:'Document',layers:'Layers',database:'Database',compass:'Compass','list-search':'List search',code:'Code brackets',chart:'Chart',check:'Check mark','shield-check':'Shield check',target:'Target',percent:'Percentage'};
  const controls=new Map();
  for(const el of document.querySelectorAll('.feature-icon'))CRM_DOCK.icon(el,el.dataset.glyph==='id'?'file':el.dataset.glyph);
  function render(){
    settings.hidden=!settingsOpen;converter.hidden=settingsOpen||!current.converter;off.hidden=settingsOpen||current.converter;
    for(const k of Object.keys(current))$('feature-'+k).checked=current[k];
    gear.setAttribute('aria-expanded',String(settingsOpen));gear.setAttribute('aria-label',settingsOpen?'Back to popup':'Settings');gear.title=settingsOpen?'Back to popup':'Settings';
    if(settingsOpen)gear.textContent='←';else gear.replaceChildren(gearGraphic.cloneNode(true));
  }
  function showSection(name){section=name;$('features').hidden=name!=='features';$('appearance').hidden=name!=='appearance';for(const k of ['features','appearance'])$('section-'+k).setAttribute('aria-pressed',String(k===name));}
  gear.addEventListener('click',e=>{if(!e.isTrusted)return;settingsOpen=!settingsOpen;render();});
  for(const k of ['features','appearance'])$('section-'+k).addEventListener('click',e=>{if(e.isTrusted)showSection(k);});
  function selectDock(kind){
    if(!CRM_PREF.kinds.includes(kind))return;selectedDock=kind;
    for(const el of document.querySelectorAll('[data-dock]'))el.setAttribute('aria-pressed',String(el.dataset.dock===kind));
    for(const control of controls.values())control.card.hidden=control.kind!==kind;
  }
  for(const el of document.querySelectorAll('[data-dock]'))el.addEventListener('click',e=>{if(e.isTrusted)selectDock(el.dataset.dock);});
  function error(){note.textContent='Unable to save settings. Reopen the popup and try again.';}
  for(const k of Object.keys(current)) $('feature-'+k).addEventListener('change',e=>{
    if(!e.isTrusted)return;
    const val=e.target.checked;current={...current,[k]:val};
    featureWrites=featureWrites.then(async()=>{
      const saved=await chrome.storage.local.get(CRM_PREF.featureKey);
      await chrome.storage.local.set({[CRM_PREF.featureKey]:{...CRM_PREF.features(saved[CRM_PREF.featureKey]),[k]:val}});
    }).catch(error);
  });
  function showTheme(value){
    const theme=CRM_PREF.theme(value);
    for(const mode of ['dark','terminal'])document.documentElement.classList.toggle(mode,theme===mode);
    for(const mode of CRM_PREF.themes)$('theme-'+mode).setAttribute('aria-pressed',String(theme===mode));
  }
  showTheme();
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(Object.hasOwn(changes,CRM_PREF.featureKey)){changed=true;current=CRM_PREF.features(changes[CRM_PREF.featureKey].newValue);render();}
    for(const [key,control] of controls)if(Object.hasOwn(changes,key))control.apply(changes[key].newValue);
    if(org&&Object.hasOwn(changes,org.theme))showTheme(changes[org.theme].newValue);
  });
  chrome.storage.local.get(CRM_PREF.featureKey).then(saved=>{if(!changed){current=CRM_PREF.features(saved[CRM_PREF.featureKey]);render();}}).catch(()=>{render();error();});
  function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;}
  function label(text,input){const l=element('label','',text);l.append(input);return l;}
  function select(options){const s=element('select');for(const [value,name] of options){const o=element('option','',name);o.value=value;s.append(o);}return s;}
  function slider(name,min,max,step){
    const row=element('label','range-line'), out=element('output'), input=element('input');
    input.type='range';input.min=String(min);input.max=String(max);input.step=String(step);input.setAttribute('aria-label',name);
    row.append(element('span','',name),out,input);
    return {row,out,input};
  }
  function createDock(kind,saved){
    const key=CRM_PREF.key(url,kind),card=element('div','dock-card'),stage=element('div','preview-stage'),preview=element('span','dock-preview'),fields=element('div','dock-fields');
    card.setAttribute('aria-label',titleNames[kind]+' preferences');stage.setAttribute('aria-label','Dock appearance preview');stage.append(preview);card.append(stage,fields);
    const side=select(CRM_PREF.sides.map(s=>[s,s[0].toUpperCase()+s.slice(1)]));fields.append(label('Edge',side));
    const icon=kind==='switcher'?null:select(CRM_PREF.icons[kind].map(i=>[i,iconNames[i]]));if(icon)fields.append(label('Icon',icon));
    const color=element('input');color.type='color';color.setAttribute('aria-label',titleNames[kind]+' colour picker');
    const hex=element('input');hex.type='text';hex.maxLength=7;hex.spellcheck=false;hex.setAttribute('aria-label',titleNames[kind]+' hex colour');
    const row=element('div','color-line');row.append(element('span','','Colour'),color,hex);fields.append(row);
    const size=slider('Size',20,48,2),opacity=slider('Opacity',30,100,5);fields.append(size.row,opacity.row);
    let pref=CRM_PREF.dock(kind,saved[key],kind==='search'?saved[org.position]:null), writes=Promise.resolve();
    function previewStyle(value=pref){
      const v=CRM_PREF.dock(kind,value);
      Object.assign(preview.style,{background:v.color,color:CRM_PREF.ink(v.color),width:v.size+'px',height:v.size+'px',opacity:String(v.opacity/100),top:'auto',bottom:'auto',left:'auto',right:'auto',transform:'none'});
      preview.style[v.side]='0px';const vertical=['left','right'].includes(v.side);preview.style[vertical?'top':'left']='50%';preview.style.transform=vertical?'translateY(-50%)':'translateX(-50%)';
    }
    function fill(control){control.input.style.setProperty('--range-fill',((Number(control.input.value)-Number(control.input.min))/(Number(control.input.max)-Number(control.input.min))*100)+'%');}
    function show(){side.value=pref.side;color.value=pref.color;hex.value=pref.color;if(icon)icon.value=pref.icon;
      size.input.value=String(pref.size);size.out.textContent=pref.size+' px';opacity.input.value=String(pref.opacity);opacity.out.textContent=pref.opacity+'%';fill(size);fill(opacity);
      CRM_DOCK.icon(preview,kind==='switcher'?'classic':pref.icon);previewStyle();}
    controls.set(key,{kind,card,apply(raw){pref=CRM_PREF.dock(kind,raw);show();}});
    function write(patch){
      writes=writes.then(async()=>{const snap=await chrome.storage.local.get(key);const latest=CRM_PREF.dock(kind,snap[key]||pref);pref=CRM_PREF.dock(kind,{...latest,...patch});await chrome.storage.local.set({[key]:pref});show();}).catch(error);
    }
    side.addEventListener('change',e=>{if(e.isTrusted)write({side:side.value});});
    icon?.addEventListener('change',e=>{if(e.isTrusted)write({icon:icon.value});});
    color.addEventListener('input',()=>{hex.value=color.value;previewStyle({...pref,color:color.value});});
    color.addEventListener('change',e=>{if(e.isTrusted)write({color:color.value});});
    hex.addEventListener('change',e=>{if(!e.isTrusted)return;if(/^#[a-f0-9]{6}$/i.test(hex.value))write({color:hex.value});else show();});
    for(const [key,control,unit] of [['size',size,' px'],['opacity',opacity,'%']]){
      control.input.addEventListener('input',()=>{const val=Number(control.input.value);control.out.textContent=val+unit;fill(control);previewStyle({...pref,[key]:val});});
      control.input.addEventListener('change',e=>{if(e.isTrusted)write({[key]:Number(control.input.value)});});
    }
    show();card.hidden=kind!==selectedDock;$('dock-settings').append(card);
  }
  chrome.tabs.query({active:true,currentWindow:true}).then(async ([tab])=>{
    url=tab?.url;org=sfshPreferenceKeys(url);
    if(!org){$('scope').textContent='Open a Salesforce tab to customize its docks.';return;}
    $('scope').textContent=org.position.slice('sfshDockPosition:'.length);
    const keys=CRM_PREF.kinds.map(kind=>CRM_PREF.key(url,kind)),saved=await chrome.storage.local.get([...keys,org.position,org.theme]);
    showTheme(saved[org.theme]);
    for(const kind of CRM_PREF.kinds)createDock(kind,saved);
    for(const value of CRM_PREF.themes)$('theme-'+value).addEventListener('click',e=>{if(e.isTrusted)chrome.storage.local.set({[org.theme]:value}).catch(error);});
    $('reset-appearance').addEventListener('click',async e=>{if(!e.isTrusted)return;try{const values=Object.fromEntries(CRM_PREF.kinds.map(kind=>[CRM_PREF.key(url,kind),CRM_PREF.dock(kind)]));await chrome.storage.local.set({...values,[org.theme]:CRM_PREF.defaultTheme});}catch{error();}});
    $('appearance-controls').hidden=false;
  }).catch(error);
})();
