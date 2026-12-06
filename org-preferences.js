// Preferences are scoped to the canonical Salesforce My Domain, not the session.
function sfshPreferenceKeys(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
    const m = /^((?:[a-z0-9-]+\.)+)(?:my\.salesforce(?:-setup)?\.com|lightning\.(?:force|salesforce)\.com)$/i.exec(u.hostname);
    if (!m) return null;
    const scope = m[1] + 'my.salesforce.com';
    return {theme: 'sfshTheme:' + scope, position: 'sfshDockPosition:' + scope};
  } catch { return null; }
}
