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

The release candidate is Security Test 6, based on v2.54. The maintainer reported 27 passing manual scenarios across successive corrected builds (19 Chrome, 6 Edge, and 2 additional logout scenarios). In the additional tests, indexing stopped after session invalidation and coverage highlighting and its dock disappeared after logout. Eight targeted automated tests with mocked browser/API responses and a malformed-HTML benchmark were previously reported as passing. ZIP integrity and JavaScript syntax were rechecked for this packaging step.

These results do not establish exhaustive security assurance. Exact in-flight response ordering, all cache transaction interleavings, and complete item-by-item verification of the historical 62-point checklist remain unverified. The package is a release candidate pending maintainer acceptance of these limitations; it is not an independent security certification.
