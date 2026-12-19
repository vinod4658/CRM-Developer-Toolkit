# Changelog

## 3.1.0

- Harden supported Salesforce origin and same-org navigation validation; replace incomplete hostname substring checks.
- Integrate opt-in Classic/Lightning interface switching with independent dock and fixed direction icons; standalone switcher remains available.
- Add toolbar settings with toggles for ID conversion, coverage and interface switching.
- Add per-org dock edge, drag position, colour, size, opacity and six icon choices each for metadata search and coverage. Keep the switcher icons fixed.
- Offer Light (default), Dark and Terminal themes, preserving saved preferences. Consolidate theme control in Settings.
- Add Clear Trace Flags options for all accessible user trace flags or Developer Console flags only. Keep Clear All Logs, with independent log and trace flag deletion.
- Use validated, session- and document-bound deletion snapshots and count confirmation. Log queries do not retrieve log-owner IDs. No per-user deletion filters, current-user profile lookup, user-name lookup or user-selection interface. Trace flag queries request only flag IDs and types.
- No additional browser permissions or hosts. Existing metadata cache exclusions remain in place.
- Maintainer-reported functional tests passed in Chrome and Edge across incremental builds. On December 19, 2026, the maintainer reported GitHub CodeQL (0 open, 4 closed as fixed) and secret scanning (0 open). The Dec 20 pre-publication revision removes the own-trace-flag action and its identity lookup; targeted retest, repeat repository scan, revised public privacy policy upload and store approval are pending.

## 3.0.0 — First public release

First public release, based on v2.54 and Security Test 6.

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
