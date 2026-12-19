// Native switch route adapted from CRM Interface Switcher v1.6.2 (MIT).
function crmSwitchInterface(url){
  try {
    const u=new URL(url);
    const prefs=sfshPreferenceKeys(u.href);
    if(!prefs||/^(login|test|help|developer|trailhead|www|status)\./i.test(u.hostname)||/^\/(?:secur|services|login|ltng\/switcher)(?:[/.]|$)/i.test(u.pathname))return null;
    const lightning=/\.(?:my\.salesforce-setup\.com|lightning\.(?:force|salesforce)\.com)$/.test(u.hostname)||/^\/lightning(?:\/|$)/.test(u.pathname)||u.pathname==='/one/one.app';
    return lightning?'lightning':'classic';
  }catch{return null;}
}
function crmSwitchTarget(url,current){
  const source=new URL(url);
  if(!current||crmSwitchInterface(source.href)!==current)throw Error('Unsupported Salesforce page');
  const target=new URL('/ltng/switcher',source.origin);
  target.searchParams.set('destination',current==='lightning'?'classic':'lex-campaign');
  if(current==='lightning')target.searchParams.set('referrer','/lightning/page/home');
  if(target.origin!==source.origin||target.pathname!=='/ltng/switcher')throw Error('Invalid destination');
  return target.href;
}
