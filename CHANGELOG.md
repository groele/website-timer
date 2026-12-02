## v2.9.0 - 2026-12-02

### Added
- Show the unsaved active segment, capped at 2 minutes, on today's total, current site, and current hour.
- Follow in-page address changes, including PDF viewer URLs recovered to the original https address.
- Merge historical rows, notes, tags, categories, and limits when subdomain grouping is turned on.

### Changed
- Count the weekly goal from Monday and include both academic and work time.
- Compute focus score, streak, and the share poster from the selected period.

### Fixed
- Stop billing unfocused, paused, idle, or hidden time to the last site, while visible reading and PDF pages keep counting.
- Cap sleep or service-worker gaps at 2 minutes and serialize storage writes.
- Recognize academic pages from citation metadata and DOI only; classify AI tools as work.
- Match the blacklist against the full host before subdomain collapse.
- Keep built-in news, video, work, social, and shopping categories ahead of dynamic academic flags.
- Keep reset, purge, and import aligned with the timeline.
- Fill missing hourly totals and ignore formula-like CSV cells.

### Compatibility
Backward compatible; no migration required. Turning subdomain grouping off does not split hosts that were already merged.
