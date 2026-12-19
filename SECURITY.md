# Security Policy

## Supported Versions

Version 3.0.0 is the current published release. Version 3.1.0 is a revised candidate pending targeted testing, repository scans and store approval. Earlier development builds are not supported for public use.

## Reporting a Vulnerability

Please use [GitHub private vulnerability reporting](https://github.com/vinod4658/CRM-Developer-Toolkit/security/advisories/new) once it is enabled on the repository. If unavailable, use GitHub Issues only to request a private reporting channel, without disclosing vulnerability details.

Include the extension version, browser version, affected feature, reproduction steps and potential impact. Redact session cookies, credentials, organization URLs and confidential metadata. Do not post exploit details publicly or test against organizations without authorization.

## Security Design

The extension uses existing Salesforce session credentials for authenticated requests. Its security measures include HTTPS host restrictions, request and message validation, session-scoped metadata caching, confirmation before debug log deletion and coverage context validation. These measures reduce risk but do not guarantee absolute security.

Use least-privilege accounts and test destructive operations only in authorized test environments. See [PRIVACY.md](PRIVACY.md) for data handling information.

## v3.1.0 release verification

### Local checks

- 512 mocked navigation and origin assertions: passed.
- 87 preference, scope and interface-switch route assertions: passed.
- 71 mocked debug-management assertions: passed.
- Mock dock and popup interaction suites and JavaScript syntax checks: passed.
- Package integrity, baseline permission/host comparison, expected runtime files and common hardcoded-secret pattern check: passed.
- HTTPS and parsed, complete-domain validation remain required for supported Salesforce origins. Sessions and cache scopes remain isolated. The eight sensitive categories are still excluded from persistence; source bodies are stripped.
- Debug deletion uses fixed worker-generated queries, verified ID formats, session/document-bound snapshots, explicit confirmation and revalidation. Log and trace flag deletion are separate; no new permissions.

### Manual verification reported by maintainer

- Chrome: metadata search/navigation in Classic and Lightning after hostname hardening; popup feature toggles, independent dock customization, theme persistence, native interface switching and coverage; debug log and trace flag deletion and cancellation in Classic; consolidated deletion in Lightning.
- Edge: settings/appearance including the revised Light default and additional icons; core Salesforce search/navigation, coverage, interface switching and ID conversion; consolidated Classic/Lightning Debug Logs verification.
- These reports apply to the successive test builds, not an independent exhaustive check of every feature or every race condition. The Dec 20 revision removes the own-trace-flag action and current-user lookup and needs a targeted debug-management retest. All other feature code is unchanged.

### GitHub results and public privacy policy

On December 19, 2026, the maintainer supplied screenshots of a successful CodeQL run on main (run #4), showing zero open code-scanning alerts and all four previous High-severity findings closed as fixed. The maintainer reported zero open secret-scanning alerts and an updated public privacy policy. These are results for the earlier candidate. The Dec 20 revised candidate removes the own-trace-flag action, the current-user resource request and traced-user ID field from the debug-management queries. A repeat CodeQL scan and secret-scanning check on the revised source are pending; permissions are unchanged. Absence of open findings does not prove absence of vulnerabilities.

The updated public privacy policy for this revision, store-specific privacy declarations, listing updates, and approval remain to be verified before publication.

### Residual limitations

The extension uses the authenticated Salesforce session with the user's existing permissions. Session cleanup and API interruption checks reduce risk, but cannot guarantee rollback or immediate data cleanup for all browser and network interruption sequences. Snapshot verification cannot make Salesforce requests atomic; concurrent org changes remain possible. Destructive operations should be used only with authorization. This is not a security certification.
