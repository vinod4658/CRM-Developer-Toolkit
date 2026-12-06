# Security Policy

## Supported Versions

Version 3.0.0 is the intended first supported public release. Earlier development builds are not supported for public use.

## Reporting a Vulnerability

Please use [GitHub private vulnerability reporting](https://github.com/vinod4658/CRM-Developer-Toolkit/security/advisories/new) once it is enabled on the repository. If unavailable, use GitHub Issues only to request a private reporting channel, without disclosing vulnerability details.

Include the extension version, browser version, affected feature, reproduction steps and potential impact. Redact session cookies, credentials, organization URLs and confidential metadata. Do not post exploit details publicly or test against organizations without authorization.

## Security Design

The extension uses existing Salesforce session credentials for authenticated requests. Its security measures include HTTPS host restrictions, request and message validation, session-scoped metadata caching, confirmation before debug log deletion and coverage context validation. These measures reduce risk but do not guarantee absolute security.

Use least-privilege accounts and test destructive operations only in authorized test environments. See [PRIVACY.md](PRIVACY.md) for data handling information.

## Release Verification

The release candidate is based on the functionally tested v2.54 build. Comprehensive security verification, including real-browser cache concurrency and coverage/logout message ordering, remains outstanding before public release approval.
