# CRM Developer Toolkit

An independent, free and open-source browser extension designed to improve productivity for Salesforce developers, administrators and consultants.

Supports Salesforce Classic and Lightning Experience in Google Chrome and Microsoft Edge.

## Current Version

**v3.1.0** — revised store candidate; targeted retest and repository scan pending.

## Features

### Advanced Metadata Search
- Search across 22 supported metadata categories.
- Automatically index Apex Classes when the search panel initializes.
- Navigate directly to supported metadata detail pages.
- Create new metadata using supported creation shortcuts.
- View metadata counts and indexing progress.
- Search supported metadata content.
- Refresh metadata and clear the local metadata cache.

### Customizable Interface
- Independently draggable metadata search, code coverage and opt-in interface-switching docks.
- Browser toolbar settings with feature switches for the local ID converter, coverage and interface switcher.
- Per-organization side, colour, size, opacity, six search icon choices and six coverage icon choices. The switcher retains the original direction icons.
- Select a dock edge, then drag along that edge; appearance settings can be reset.
- Interface switching uses the native same-origin Salesforce switch URL, with no new API calls.
- Light, Dark and Terminal (black and green) themes. Light is the default when no explicit theme preference exists; saved preferences are retained.
- Organization-specific theme and dock position preferences.
- Support for both Classic and Lightning interfaces.

### Debug Logs Management
- View the total number of debug logs.
- Clear all accessible debug logs.
- Clear user trace flags: all accessible user trace flags or Developer Console trace flags only.
- User trace flag deletion is restricted to USER_DEBUG and DEVELOPER_LOG. Class/trigger trace-level overrides and debug levels are not deleted.
- Confirm the exact snapshot count before deletion. New records created after the snapshot are not included.
- Confirmation required before deletion.
- Supports Classic and Lightning.

Debug log and trace flag deletion is irreversible through the extension. Use this feature only with appropriate authorization.

### Apex Code Coverage
- On-demand coverage highlighting for Apex Classes and Apex Triggers.
- Full-line highlighting for covered and uncovered executable lines.
- Show or hide coverage directly from supported detail pages.
- When stored coverage reports zero covered lines and positive uncovered lines, all displayed source lines (including comments and blank lines) are highlighted red as a visual fallback, not an executable-line coverage map.
- Does not automatically execute Apex tests.

### Salesforce ID Converter
- Convert 15-character Salesforce IDs to 18-character IDs.
- Local conversion without API requests.
- Copy converted IDs to the clipboard.

## Installation

### Manual Installation

1. Download and extract the extension ZIP.
2. Open `chrome://extensions` or `edge://extensions`.
3. Enable Developer mode.
4. Click **Load unpacked**.
5. Select the extracted folder containing `manifest.json`.
6. Sign in to your Salesforce organization.

An active Salesforce session and appropriate user permissions are required for Salesforce-related functionality.

## Privacy and Security

- No separate OAuth authentication.
- Uses the existing Salesforce browser session, including access to the Salesforce `sid` cookie for authenticated requests.
- No developer-operated backend servers.
- No advertising, analytics or tracking.
- Local metadata caching with organization and session scoping.
- Salesforce operations remain subject to the authenticated user's permissions.

For more information, see the [Privacy Policy](PRIVACY.md) and [Security Policy](SECURITY.md).

## Support and Feedback

Report bugs, request features or provide feedback through [GitHub Issues](https://github.com/vinod4658/CRM-Developer-Toolkit/issues).

For security vulnerabilities, follow the reporting instructions in the [Security Policy](SECURITY.md).

## Contributing

Contributions, bug reports and feature suggestions are welcome.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release information.

## License

This project is licensed under the [MIT License](LICENSE).

Copyright (c) 2026 Vinod M E

## Disclaimer

CRM Developer Toolkit is an independent, community-developed browser extension. It is not affiliated with, sponsored by, or endorsed by Salesforce, Inc.

Salesforce and Lightning are trademarks of Salesforce, Inc. All other trademarks belong to their respective owners.