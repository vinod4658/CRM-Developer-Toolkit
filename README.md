# CRM Developer Toolkit

An independent, free and open-source browser extension designed to improve productivity for Salesforce developers, administrators and consultants.

Supports Salesforce Classic and Lightning Experience in Google Chrome and Microsoft Edge.

## Current Version

**v3.0.0**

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
- Compact, draggable floating search dock.
- Light and dark themes.
- Organization-specific theme and dock position preferences.
- Support for both Classic and Lightning interfaces.

### Debug Logs Management
- View the total number of debug logs.
- Bulk delete debug logs using the **Clear All Logs** feature.
- Confirmation required before deletion.
- Supports Classic and Lightning.

Debug log deletion is irreversible. Use this feature only with appropriate authorization.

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

### Official Browser Stores (Recommended)

CRM Developer Toolkit is available for free on both official browser stores:

- [Install from Chrome Web Store](https://chromewebstore.google.com/detail/crm-developer-toolkit/jdmpnenhbgckeoellnkhmpopmldicpmg)
- [Install from Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/crm-developer-toolkit/lgbkibgdljkgcojiicjjjlkohlhopddk)

Store installations receive updates through the browser's extension update mechanism, subject to browser and organization policies.

### Manual Installation (For Development and Testing)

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