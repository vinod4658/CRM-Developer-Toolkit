// Recognise only supported Apex detail routes, including native post-save URLs.
function coverageRecord(url) {
  const hostPattern=/^([a-z0-9-]+(?:\.[a-z0-9-]+)*)\.(?:my\.salesforce(?:-setup)?\.com|lightning\.(?:force|salesforce)\.com)$/i;
  const org=u=>u.protocol==='https:'&&!u.port&&!u.username&&!u.password?hostPattern.exec(u.hostname)?.[1]:null;
  const validId=/^01[pq][A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/;
  try {
    if(typeof url!=='string'||url.length>8192)return null;
    const u=new URL(url), owner=org(u);if(!owner)return null;
    const route=/^\/lightning\/setup\/(ApexClasses|ApexTriggers|null)\/page\/?$/.exec(u.pathname);
    let detail=u;
    if(route){
      const addresses=u.searchParams.getAll('address');if(addresses.length!==1)return null;
      const address=addresses[0];if(!/^\/(?!\/)/.test(address)||/[\\\x00-\x20\x7f#]/.test(address))return null;
      detail=new URL(address,u.origin);if(detail.origin!==u.origin)return null;
    }
    const direct=/^\/(01[pq][A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?)\/?$/.exec(detail.pathname);
    const alternate=detail.pathname==='/setup/build/viewApexClass.apexp';
    const ids=detail.searchParams.getAll('id');
    const id=direct?.[1]||(alternate&&ids.length===1?ids[0]:null);
    if(!id||!validId.test(id)||(alternate&&!id.startsWith('01p'))||(direct&&ids.length))return null;
    if(route&&((route[1]==='ApexClasses'&&!id.startsWith('01p'))||(route[1]==='ApexTriggers'&&!id.startsWith('01q'))||(route[1]==='null'&&!alternate)))return null;
    for(const [key,value] of detail.searchParams){
      if(key==='id'&&alternate)continue;
      if(detail.searchParams.getAll(key).length!==1)return null;
      if(key==='clc'&&/^[01]$/.test(value))continue;
      // Salesforce Setup viewer parameters; never used as navigation targets.
      if(key==='appLayout'&&value==='setup')continue;
      if(key==='tour'&&value==='')continue;
      if(key==='isdtp'&&value==='p1')continue;
      if(key==='sfdcIFrameHost'&&value==='web')continue;
      if(key==='nonce'&&/^[A-Fa-f0-9]{1,256}$/.test(value))continue;
      if(key==='ltn_app_id'&&(value===''||/^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/.test(value)))continue;
      if(key==='sfdcIFrameOrigin'){
        const origin=new URL(value);if(org(origin)===owner&&origin.pathname==='/'&&!origin.search&&!origin.hash)continue;
      }
      return null;
    }
    return id;
  } catch {return null;}
}
