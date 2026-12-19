# Privacy Policy — CRM Developer Toolkit

**Last updated:** December 19, 2026 (includes v3.1.0 changes; new features apply when available.)

CRM Developer Toolkit is an independent, free and open-source browser extension designed for Salesforce developers, administrators and consultants.

This Privacy Policy explains how the extension accesses, processes, stores and protects information when providing its functionality.

## 1. Information Accessed and Processed

Depending on the features used, the extension may access and process:

- Salesforce organization URLs.
- Metadata names, identifiers, descriptions and configuration information.
- Apex source code, custom label values, email template content and other supported metadata content.
- Debug log identifiers and sizes.
- User trace flag identifiers, associated Salesforce user identifiers and trace flag types. For the optional Clear My Trace Flags action, the authenticated current-user profile returned by Salesforce may contain identifying information such as a name or username; only the user ID is used for scope matching.
- Apex code coverage information.
- Salesforce session authentication information.
- Extension preferences, including feature toggles, theme, dock position, colour, size, opacity and icon.

This information is processed to provide the extension's functionality.

## 2. Salesforce Authentication

The extension uses the existing authenticated Salesforce browser session. It does not require a separate OAuth login.

The extension accesses the Salesforce `sid` session cookie from the relevant browser cookie store to authenticate requests to supported Salesforce services.

The session cookie value is not intentionally persisted by the extension or transmitted to developer-operated servers.

Salesforce operations remain subject to the authenticated user's existing permissions.

## 3. Browser Permissions

The extension requests the following permissions:

- **Cookies:** Required to access the Salesforce session cookie for authenticated Salesforce requests.
- **Storage:** Required to retain extension preferences.
- **Host permissions:** Required to communicate with supported Salesforce domains and provide functionality within Salesforce Classic and Lightning Experience.

These permissions support the extension's stated functionality.

## 4. Local Data Storage

The extension uses browser-managed local storage and IndexedDB to store:

- Organization-specific theme, dock position, colour, size, opacity and icon preferences.
- Browser-profile feature enable/disable preferences for ID conversion, coverage and interface switching.
- Selected metadata records.
- Hashed session-scope identifiers used for cache isolation.

Persistently cached metadata may include names, identifiers, descriptions and configuration information.

Apex Classes, Apex Triggers, Custom Labels, Email Templates, Visualforce Pages, Validation Rules, Custom Settings — Records and Custom Metadata Types — Records are excluded from persistent metadata caching. Source body fields are excluded from persistent cache writes.

Information required for supported content searches may be processed temporarily in memory. The two record-navigation categories index definitions and navigation identifiers, not individual record field values. Existing persistent entries for excluded categories are removed during the cache schema upgrade; cleanup may be delayed if the browser interrupts or blocks the upgrade.

## 5. Data Transmission and Sharing

The extension communicates with supported Salesforce services to perform its intended functionality.

The extension does not operate a separate developer-controlled backend or data collection service.

The extension does not:

- Sell or monetize user data.
- Use user data for advertising.
- Include advertising, analytics or tracking integrations.
- Transfer Salesforce session credentials to unrelated third-party services.
- Use accessed information for purposes unrelated to its stated functionality.

Salesforce's own processing of information is governed by its applicable privacy policies and agreements.

## 6. Data Retention and User Controls

Users can clear the metadata cache for their current Salesforce organization and session through the extension's settings.

Logout and session changes trigger cache reconciliation and cleanup mechanisms. Immediate removal cannot be guaranteed in every browser interruption or failure scenario.

Uninstalling the extension removes its browser-managed local data, subject to the browser's storage behavior.

Users can disable or uninstall the extension at any time.

## 7. Debug Log and Trace Flag Management

The extension provides functionality to delete accessible debug logs or user trace flags after the user reviews a count and confirms. Log and trace flag deletion are separate operations. Trace flag deletion is restricted to applicable user and Developer Console flags and does not delete DebugLevel records, class/trigger trace-level overrides or existing debug logs.

Log queries request only log record IDs and sizes, not log-owner IDs. For trace flags, the extension processes trace flag entity IDs and types. To identify the authenticated user for Clear My Trace Flags, it requests the current-user profile from Salesforce and uses only the user ID for matching. If the user cannot be verified, own-trace-flag deletion is unavailable. No separate user-name lookup or user-selection interface is provided.

Relevant user IDs, record snapshots and deletion authorization tokens are processed temporarily in memory, not persisted in local storage or IndexedDB. Log bodies are not retrieved for deletion. No profile details or session credentials are transmitted to developer-operated servers.

Deletion modifies data in the user's Salesforce organization and is irreversible through the extension. Users should perform destructive operations only with appropriate authorization.

## 8. Salesforce ID Converter

Salesforce ID conversion is performed locally within the browser without requiring Salesforce API requests.

Copying a converted ID to the clipboard requires a user action.

## 9. Data Security

The extension implements measures intended to protect authentication information, restrict requests to supported Salesforce services and isolate metadata caches by organization and session.

No software can guarantee absolute security. Users should follow their organization's security policies and report suspected vulnerabilities responsibly.

## 10. Chrome Web Store Limited Use Disclosure

CRM Developer Toolkit's use and transfer of information received from Google APIs, where applicable, will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

Information accessed by the extension is used to provide or improve its prominently described user-facing functionality.

## 11. Changes to This Privacy Policy

This Privacy Policy may be updated to reflect changes in extension functionality, data handling practices or applicable requirements.

The latest version will be available in the [public privacy policy repository](https://github.com/vinod4658/CRM-Developer-Toolkit-Privacy).

## 12. Contact

For privacy-related questions, concerns or feedback, please contact the project maintainer through:

[GitHub Issues — CRM Developer Toolkit Privacy](https://github.com/vinod4658/CRM-Developer-Toolkit-Privacy/issues)

For security vulnerabilities, use the privacy issue tracker only to request a private reporting channel. Do not publish vulnerability details there.

Do not include passwords, session tokens, credentials or confidential Salesforce information in public reports.

## 13. Disclaimer

CRM Developer Toolkit is an independent browser extension and is not affiliated with, sponsored by, or endorsed by Salesforce, Inc.

Salesforce and Lightning are trademarks of Salesforce, Inc.
