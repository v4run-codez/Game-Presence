# GamePresence

Automatic Discord game detection and Rich Presence for
Windows games running on macOS through CrossOver.

![Status](https://img.shields.io/badge/status-beta-orange)
![Platform](https://img.shields.io/badge/platform-macOS-black)
![License](https://img.shields.io/badge/license-GPL--3.0-blue)
![Version](https://img.shields.io/badge/version-0.2.0--beta-green)

## Features

- Automatic Windows game detection
- Native Discord game matching
- Rich Presence fallback
- Multiple CrossOver bottle support
- Path-aware executable matching
- Persistent RPC session timestamps
- Steam artwork retrieval and caching
- Custom game mappings
- Graphical settings interface
- Adaptive background scanning
- Automatic activity removal
- Private local runtime storage

## How it works

CrossOver → Python Detector → Local JSON → Vencord → Discord

GamePresence prioritizes native Discord game activity when
a reliable match exists and falls back to Rich Presence
when appropriate.

## Requirements

- macOS
- CrossOver or CrossOver Preview
- Python 3
- Node.js 22 or newer
- pnpm
- An existing Vencord source checkout

The development environment uses Apple Silicon and
Vencord revision d2ca11f59747f1c4fb7c10a3fee62c2ef40186f2.

## Installation (Experimental)

The installation scripts are experimental and have not
completed clean-installation or rollback testing.

Back up your existing Vencord installation before proceeding.

    git clone -b release/v0.2.0-beta https://github.com/v4run-codez/Game-Presence.git
    cd Game-Presence
    bash scripts/install.sh "$HOME/Documents/Vencord"

Quit Discord completely, then run:

    cd "$HOME/Documents/Vencord"
    pnpm inject

Reopen Discord and enable GamePresence in Vencord settings.

## Updating

After obtaining the latest compatible repository version:

    bash scripts/update.sh "$HOME/Documents/Vencord"

## Uninstalling

    bash scripts/uninstall.sh "$HOME/Documents/Vencord"

Follow the printed instructions to rebuild and reinject
Vencord. Runtime data and backups are preserved.

## Troubleshooting

    bash scripts/doctor.sh

Runtime directory:

    ~/Library/Application Support/AutoRPC/

## Privacy

Game detection and session storage operate locally.
Optional Steam artwork lookup sends game titles to Steam.
Runtime JSON files use private filesystem permissions.

## Project Structure

- detector/ - Python detection engine and tests
- vencord-plugin/ - Discord integration and settings
- scripts/ - Installation and diagnostic utilities

## Known Limitations

- Only CrossOver environments are currently supported.
- Standard CrossOver discovery is unit-tested but has not
  been independently runtime-tested on the development machine.
- Some games require custom mappings.
- Native Discord activity timers may reset.
- Official Discord playtime and badge tracking are unverified.
- Installation scripts do not provide automatic rollback.
- Compatibility with other Vencord revisions is not guaranteed.
- This is a beta release, not a stable production release.

## Acknowledgements

- [WineGameDetection by wsquarepa](https://github.com/wsquarepa/WineGameDetection)
- [Vencord](https://github.com/Vendicated/Vencord)
- CodeWeavers CrossOver
- Valve Steam

GamePresence incorporates GPL-licensed code from
WineGameDetection. Original copyright notices are retained.

## Disclaimer

GamePresence is an unofficial community project and is
not affiliated with Discord, CodeWeavers or Valve.

It uses Vencord, an unofficial Discord client modification.
Using modified clients may violate Discord's terms.

## License

GNU General Public License v3.0.
See LICENSE for details.
