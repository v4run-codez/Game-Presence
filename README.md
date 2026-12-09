# AutoRPC

Automatic Discord Rich Presence for Windows games
running on macOS through CrossOver.

![Status](https://img.shields.io/badge/status-alpha-orange)
![Platform](https://img.shields.io/badge/platform-macOS-black)
![License](https://img.shields.io/badge/license-GPL--3.0-blue)

## Overview

AutoRPC bridges the gap between CrossOver and Discord,
automatically detecting Windows games and publishing
Rich Presence without manual configuration for
supported games.

## Features

- Automatic Windows game detection
- Multiple CrossOver bottle support
- Path-aware executable matching
- Discord game database integration
- Automatic game icons and elapsed timers
- Steam artwork retrieval and caching
- Custom game mappings
- Graphical settings interface
- Detector status dashboard
- Adaptive background scanning
- Automatic activity removal

## Architecture

CrossOver / Wine
    -> Python Detector
    -> Local JSON
    -> Vencord Plugin
    -> Discord Rich Presence

## Technology Stack

- Python
- TypeScript
- React
- Vencord
- Steam Store API
- macOS LaunchAgent

## Project Structure

- detector/ - Python detection engine
- vencord-plugin/ - Discord integration and settings

## Requirements

- macOS
- CrossOver or CrossOver Preview
- Python 3
- Vencord development environment

## Development Status

AutoRPC is currently in alpha development.

The core detection and Rich Presence features are
functional on the original development machine.
An automated installer and installation documentation
are planned for a future release.

## Known Limitations

- Only CrossOver is currently supported.
- Unregistered games require custom mappings.
- Game detection may be delayed during inactivity.
- Official Discord playtime tracking is unverified.
- Compatibility with other systems is not guaranteed.

## Roadmap

- [x] Automatic game detection
- [x] Discord game database matching
- [x] Steam artwork integration
- [x] Custom game management
- [x] Background detection service
- [x] Adaptive scanning
- [ ] Performance optimization
- [ ] Automatic installer
- [ ] Uninstaller
- [ ] Support for other Wine environments
- [ ] Stable release

## Acknowledgements

- Vencord: https://github.com/Vendicated/Vencord
- CodeWeavers CrossOver
- Valve Steam

## Disclaimer

AutoRPC is an unofficial community project and is
not affiliated with Discord, CodeWeavers or Valve.
It uses Vencord, an unofficial Discord client
modification. Use at your own discretion.

## License

GNU General Public License v3.0.
See LICENSE for details.
