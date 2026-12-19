(()=>{
let current=null, ui=null, dock=null, generation=0, shown=false, busy=false, enabled=false;
const modified=new Map(), wrappers=new Set();
const clear=()=>{for(const [e,cls] of modified)e.classList.remove(cls);modified.clear();for(const e of wrappers)if(e.parentNode)e.replaceWith(...e.childNodes);wrappers.clear();shown=false;};
function reset(){generation++;clear();dock?.destroy();dock=null;ui?.remove();ui=null;busy=false;pendingProbe=null;}
// Only use viewers with explicit, contiguous line numbers; never guess line offsets.
function classicViewer(){
 for(const table of document.querySelectorAll('table[id$=":codeTable"]')){
  if(!table.getClientRects().length||table.rows.length!==1||table.rows[0].cells.length!==2)continue;
  const [gutter,code]=table.rows[0].cells;
  const split=cell=>{const lines=[[]];for(const node of cell.childNodes){if(node.nodeName==='BR')lines.push([]);else lines[lines.length-1].push(node);}return lines;};
  const nums=split(gutter),lines=split(code);
  if(nums.length>1&&!nums.at(-1).length)nums.pop();
  if(lines.length===nums.length+1&&!lines.at(-1).length)lines.pop();
  if(!nums.length||nums.length!==lines.length||!nums.every((ns,i)=>ns.map(n=>n.textContent).join('').trim()===String(i+1)))continue;
  if(lines.some(ns=>ns.some(n=>n.nodeType!==3)))continue;
  const map=new Map(lines.map((ns,i)=>[i+1,ns]));
  return {map,anchor:table,paint(n,cls){const nodes=map.get(n);const span=document.createElement('span');span.className='crm-cov-line '+cls;wrappers.add(span);if(nodes.length){nodes[0].before(span);nodes.forEach(node=>span.append(node));}else{const breaks=[...code.childNodes].filter(node=>node.nodeName==='BR');const br=breaks[n-1];if(br)br.before(span);else code.append(span);span.style.minHeight='1em';}}};
 }
 return null;
}
function viewer(){
 const classic=classicViewer();if(classic)return classic;
 for(const table of document.querySelectorAll('table')){
  const rows=[...table.rows]; const map=new Map();
  for(const row of rows){const cells=row.cells;if(cells.length!==2)continue;const n=cells[0].textContent.trim();if(!/^\d+$/.test(n))continue;map.set(Number(n),row);}
  if(map.size>=2&&map.has(1)&&[...map.keys()].every((n,i)=>n===i+1))return {map,anchor:table,paint(n,cls){const e=map.get(n);if(!e.classList.contains(cls)){modified.set(e,cls);e.classList.add(cls);}}};
 }
 return null;
}
const isTop=window===window.top;
let blocked=false, pendingProbe=null;
function label(button, text){button.title=text;button.setAttribute('aria-label',text);}
function paintRecord(rec){
 const a=rec?.Coverage?.coveredLines,c=rec?.Coverage?.uncoveredLines,live=viewer();
 if(live&&rec?.NumLinesCovered===0&&Number.isSafeInteger(rec.NumLinesUncovered)&&rec.NumLinesUncovered>0&&Array.isArray(a)&&a.length===0&&Array.isArray(c)&&(c.length===0||c.length===rec.NumLinesUncovered)&&new Set(c).size===c.length&&c.every(n=>Number.isSafeInteger(n)&&n>0)){try{for(const n of live.map.keys())live.paint(n,'crm-cov-miss');shown=true;return true;}catch{clear();return false;}}
 if(!live||!Array.isArray(a)||!Array.isArray(c)||a.length!==rec.NumLinesCovered||c.length!==rec.NumLinesUncovered||new Set([...a,...c]).size!==a.length+c.length||![...a,...c].every(n=>Number.isInteger(n)&&live.map.has(n)))return false;
 try{a.forEach(n=>live.paint(n,'crm-cov-hit'));c.forEach(n=>live.paint(n,'crm-cov-miss'));shown=true;return true;}catch{clear();return false;}
}
function mount(){
 const id=coverageRecord(location.href);if(id!==current){reset();current=id;}
 if(!enabled||!isTop||!id||ui?.isConnected||blocked)return;
 dock?.destroy();
 const b=document.createElement('button');ui=b;b.type='button';b.id='crm-cov-dock';label(b,'Show Code Coverage');b.setAttribute('aria-pressed','false');
 document.body.append(b);dock=CRM_DOCK.attach(b,'coverage');
 b.addEventListener('click',async e=>{
  if(!e.isTrusted||!enabled||busy||blocked||current!==coverageRecord(location.href))return;
  const token=++generation, hide=b.getAttribute('aria-pressed')==='true';busy=true;b.disabled=true;label(b,hide?'Hiding coverage…':'Loading coverage…');
  try{const r=await chrome.runtime.sendMessage({type:'SFSH_COVERAGE_DOCK',hide});if(token!==generation||current!==coverageRecord(location.href)||blocked)return;if(!r?.ok)throw new Error(r?.error||'Coverage unavailable');if(r.summary){const {covered,uncovered}=r.summary;label(b,`Code Coverage: ${Math.round(100*covered/(covered+uncovered))}% — Covered: ${covered}, Uncovered: ${uncovered}. Line-level coverage unavailable. Run Apex tests to refresh coverage.`);return;}b.setAttribute('aria-pressed',String(!hide));label(b,hide?'Show Code Coverage':r.allRed?'Code Coverage: 0% — All source lines highlighted red (visual fallback). Click to hide.':'Hide Code Coverage');}
  catch(err){if(token===generation)label(b,err.message||'Coverage unavailable');}
  finally{if(token===generation){busy=false;b.disabled=false;}}
 });
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id)return;
 if(m?.type==='SFSH_CACHE_INVALIDATED'){reset();current=null;blocked=true;return;}
 if(blocked||!enabled)return;
 if(m?.type==='SFSH_COVERAGE_PROBE'){
  const id=coverageRecord(location.href);
  if(!id||id.slice(0,15)!==m.id||typeof m.nonce!=='string'||!(m.hide?shown:viewer()))return;
  chrome.runtime.sendMessage({type:'SFSH_COVERAGE_READY',nonce:m.nonce}).then(r=>{
   if(r?.ok&&enabled&&!blocked&&coverageRecord(location.href)?.slice(0,15)===m.id){pendingProbe={nonce:m.nonce,href:location.href,expires:Date.now()+5000};reply({ready:true});}
  }).catch(()=>{});return true;
 }
 if(m?.type!=='SFSH_COVERAGE_PAINT'||!pendingProbe||pendingProbe.nonce!==m.nonce||pendingProbe.href!==location.href||pendingProbe.expires<Date.now())return;
 pendingProbe=null;
 const id=coverageRecord(location.href);if(!id||id.slice(0,15)!==m.id)return;
 if(m.hide){clear();reply({painted:true});return;}
 if(shown)clear();if(paintRecord(m.record))reply({painted:true});
});
let scheduled=false;
const observer=new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;mount();});}});
function routeChanged(){
 observer.disconnect();mount();
 if(enabled&&!blocked&&isTop&&coverageRecord(location.href))observer.observe(document.documentElement,{childList:true,subtree:true});
}
window.navigation?.addEventListener('currententrychange',routeChanged);
window.addEventListener('popstate',routeChanged);
window.addEventListener('pageshow',routeChanged);
let preferenceChanged=false;
function applyFeatures(raw){const next=CRM_PREF.features(raw).coverage;if(next!==enabled){enabled=next;if(!enabled)reset();routeChanged();}}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,CRM_PREF.featureKey)){preferenceChanged=true;applyFeatures(changes[CRM_PREF.featureKey].newValue);}});
chrome.storage.local.get(CRM_PREF.featureKey).then(saved=>{if(!preferenceChanged)applyFeatures(saved[CRM_PREF.featureKey]);}).catch(()=>{});
})();
