# Changelog

## v0.2.0-beta

### Added

- Native Discord game detection
- Automatic RPC fallback
- Persistent RPC session timestamps
- CrossOver and CrossOver Preview discovery
- Improved game catalog matching
- Experimental installer, updater and uninstaller
- Diagnostic utility
- Python and TypeScript regression tests

### Improved

- Adaptive detector scanning and failure backoff
- Runtime data validation
- Private file permissions
- Serialized session and artwork cache writes
- Game matching accuracy
- Settings interface
- Debug logging

### Fixed

- Generic executable false matches
- Stale cached process handling
- Catalog cache invalidation
- Indefinite stale RPC activity
- Hardcoded default game mappings

### Known limitations

- Native timer persistence is not supported.
- Official Discord playtime tracking is unverified.
- Installation and rollback testing remain incomplete.
