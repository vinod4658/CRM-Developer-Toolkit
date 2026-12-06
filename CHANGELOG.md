# Changelog

## 3.0.0 — Release candidate (unreleased)

Planned first public release, based on v2.54 and Security Test 6.

- Advanced metadata search across 22 supported categories, with navigation and supported creation shortcuts.
- Draggable search dock, organization-specific preferences, indexing progress and cache controls.
- Confirmed bulk debug log deletion in Classic and Lightning.
- On-demand Apex Class and Trigger coverage highlighting.
- Local 15-to-18-character Salesforce ID conversion.
- Clear All Logs naming; route-aware coverage and debug-log activation; bounded HTML parsing; cache abort-listener cleanup; coverage session revalidation.
- Zero-coverage visual fallback highlights all displayed source lines red.
- Maintainer-reported manual regression: 31 passing scenarios across successive builds, including 27 earlier scenarios and four targeted Chrome cache privacy scenarios.
- Exclude Custom Settings and Custom Metadata record-navigation categories from persistent caching; migrate existing caches to remove excluded entries across organizations while retaining permitted entries.
- README, MIT license, privacy policy and security policy prepared for publication.

## 2.54 — Internal testing

- Session recovery, cache reconciliation and error sanitization improvements.
- Seven user-reported regression test groups passed.

## 2.51–2.53 — Internal testing

- Coverage post-save URL compatibility improvements.
- Targeted frame routing and Lightning iframe parameter compatibility.
