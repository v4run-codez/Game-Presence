# GamePresence

Automatic Discord game detection and Rich Presence for Windows games running on macOS through CrossOver.

![Status](https://img.shields.io/badge/status-beta-orange)
![Platform](https://img.shields.io/badge/platform-macOS-black)
![License](https://img.shields.io/badge/license-GPL--3.0-blue)
![Version](https://img.shields.io/badge/version-0.2.0--beta-green)

> [!WARNING]
> GamePresence is beta software. The installer is experimental and has not completed clean-installation or rollback testing. Back up an existing Vencord source checkout before continuing.

GamePresence watches CrossOver bottles for running Windows games, asks Discord to identify games it knows, and uses Rich Presence as a fallback. Detection and session storage remain local; an optional artwork lookup sends game titles to Steam.

## Features

- Automatic Windows game detection
- Native Discord game matching
- Rich Presence fallback
- Standard CrossOver and CrossOver Preview discovery
- Multiple CrossOver bottle support
- Path-aware executable matching
- Persistent RPC session timestamps
- Steam artwork retrieval and caching
- Custom game mappings
- Graphical settings interface
- Adaptive background scanning
- Automatic activity removal
- Private local runtime storage

## Installation guide

**New to Terminal or source builds? Start with [Complete beginner installation](#complete-beginner-installation).** It includes every required command.

- [System requirements](#system-requirements)
- [Complete beginner installation](#complete-beginner-installation)
- [Existing Vencord source users](#existing-vencord-source-users)
- [Updating](#updating)
- [Uninstalling](#uninstalling)
- [Troubleshooting](#troubleshooting)
- [Known limitations and supported applications](#known-limitations-and-supported-applications)

## System requirements

- A Mac running macOS
- The Discord desktop application
- CrossOver or CrossOver Preview installed in `/Applications`
- A Windows game installed in a CrossOver bottle
- Git
- Node.js 22 or newer
- Python 3
- pnpm 12.15.0 recommended (the version pinned by the compatible Vencord revision)
- Internet access while downloading and building
- Enough free space for the Vencord and GamePresence source code and Node.js dependencies

GamePresence is verified against Vencord revision `d2ca11f59747f1c4fb7c10a3fee62c2ef40186f2` (Vencord 1.15.22). Compatibility with other Vencord revisions is not guaranteed.

## Complete beginner installation

You will use **Terminal**, a macOS application that accepts text commands. Open Finder, choose **Applications → Utilities → Terminal**, and leave the window open. Paste one command block at a time, then press <kbd>Return</kbd>. Do not type the leading `$` symbols shown by some other guides; the blocks below contain only the commands you need.

### Step 1: check for the required tools

Run these commands before installing anything:

```sh
git --version
node --version
python3 --version
pnpm --version
```

If all four commands print version numbers, Node.js is version 22 or newer, and pnpm reports `12.15.0`, continue to Step 2. A newer pnpm 12 release may work, but 12.15.0 is the version pinned and verified by the compatible Vencord revision.

If a command says `command not found`, or Node.js is older than version 22, install or update the missing tools below.

### Install missing tools

If Git is missing, ask macOS to install Apple's command-line tools:

```sh
xcode-select --install
```

A macOS window should appear. Select **Install**, wait for it to finish, then return to Terminal. If macOS says the tools are already installed, continue. You can skip this command when `git --version` already worked.

If `brew --version` does not work, install [Homebrew](https://brew.sh/):

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Homebrew may request your Mac login password. Terminal does not display dots while you type a password; type it normally and press <kbd>Return</kbd>. At the end, Homebrew may print one or two **Next steps** commands. Run the commands it prints so that `brew` is available in new Terminal windows.

For the current Terminal window, run this architecture-independent setup command:

```sh
if [[ -x /opt/homebrew/bin/brew ]]; then eval "$(/opt/homebrew/bin/brew shellenv)"; else eval "$(/usr/local/bin/brew shellenv)"; fi
```

Install or update Git, Node.js, and Python:

```sh
brew install git node python
```

Install the pnpm version pinned by the compatible Vencord revision:

```sh
npm install --global pnpm@12.15.0
```

Run the four version-check commands at the beginning of this step again. Successful output contains four version lines. The Node.js line must begin with `v22` or a larger major version, and the recommended pnpm result is `12.15.0`. The GamePresence installer also checks that every tool exists and that Node.js is version 22 or newer before it changes anything.

### Step 2: download the compatible Vencord source

These commands create a `Documents/Vencord` folder, download Vencord, and select the revision tested with this GamePresence release. They can be pasted from any folder in Terminal:

```sh
mkdir -p "$HOME/Documents"
git clone https://github.com/Vendicated/Vencord.git "$HOME/Documents/Vencord"
git -C "$HOME/Documents/Vencord" checkout d2ca11f59747f1c4fb7c10a3fee62c2ef40186f2
```

Success looks like `Cloning into ...`, followed by a checkout message. A message about being in a **detached HEAD** state is expected: it means Git selected the exact compatible revision.

If Terminal says the destination already exists, do not delete it. Follow [Existing Vencord source users](#existing-vencord-source-users) or see [“destination path already exists”](#destination-path-already-exists).

### Step 3: download GamePresence

These commands download the beta release into `Documents/Game-Presence`:

```sh
git clone --branch release/v0.2.0-beta https://github.com/v4run-codez/Game-Presence.git "$HOME/Documents/Game-Presence"
cd "$HOME/Documents/Game-Presence"
```

On success, Terminal prints `Cloning into ...` and returns to a prompt after the download completes.

### Step 4: install GamePresence and build Vencord

Run this command from the `Game-Presence` folder selected by the previous `cd` command:

```sh
bash scripts/install.sh "$HOME/Documents/Vencord"
```

The installer:

1. checks the required tools and Vencord checkout;
2. creates a private backup;
3. copies GamePresence into Vencord;
4. installs Vencord dependencies, type-checks, and builds Vencord; and
5. installs and starts the local Python detector.

The first build can take several minutes. Successful output ends with `GamePresence files installed and detector started.`, a backup location, and the `pnpm inject` command for the next step. Warnings are not necessarily failures; an `Error:` line or a command ending without the success message means installation did not finish.

### Step 5: inject Vencord into Discord

Completely quit Discord first: click Discord, choose **Discord → Quit Discord** from the menu bar, and confirm that its Dock indicator disappears. Then run:

```sh
cd "$HOME/Documents/Vencord"
pnpm inject
```

The Vencord installer opens in Terminal. Follow its prompts and select your installed Discord application. A successful run reports that Vencord was installed or injected. Reopen Discord normally.

### Step 6: enable GamePresence in Discord

1. Open **Discord → User Settings** using the gear beside your username.
2. Scroll to the **Vencord** section.
3. Open **Plugins**.
4. Search for `GamePresence`.
5. Turn the GamePresence switch on.
6. Open the plugin's settings if you want to review detection, mappings, or debug logging. Debug logging is off by default.

Start a Windows game through CrossOver. Detection is automatic, but the first catalog or artwork lookup may take a short time. Some games need a custom mapping in the plugin settings.

## Existing Vencord source users

Back up local changes first. GamePresence is verified only with revision `d2ca11f59747f1c4fb7c10a3fee62c2ef40186f2`; switching revisions can conflict with other custom plugins or source changes.

Download GamePresence, replacing the Vencord path in the final command if yours is elsewhere:

```sh
git clone --branch release/v0.2.0-beta https://github.com/v4run-codez/Game-Presence.git "$HOME/Documents/Game-Presence"
cd "$HOME/Documents/Game-Presence"
bash scripts/install.sh "$HOME/Documents/Vencord"
```

The installer expects the Vencord directory to contain both `package.json` and `src`. It copies the plugin to `src/userplugins/gamePresence`, then runs the dependency install, TypeScript check, and development build. After it succeeds, completely quit Discord and run:

```sh
cd "$HOME/Documents/Vencord"
pnpm inject
```

Reopen Discord and enable GamePresence under **User Settings → Vencord → Plugins**.

<details>
<summary><strong>Using a Vencord checkout in a different folder</strong></summary>

Pass its full path to every script. For example:

```sh
cd "$HOME/Documents/Game-Presence"
bash scripts/install.sh "/full/path/to/your/Vencord"
```

Paths containing spaces must stay inside quotes.

</details>

## Updating

GamePresence does not update itself. To update to the newest commit on this beta release branch, run from any folder in Terminal:

```sh
git -C "$HOME/Documents/Game-Presence" pull --ff-only origin release/v0.2.0-beta
cd "$HOME/Documents/Game-Presence"
bash scripts/update.sh "$HOME/Documents/Vencord"
```

`update.sh` installs the version in your local GamePresence repository and performs the same checks, backup, type-check, build, and detector setup as the installer. Success again ends with `GamePresence files installed and detector started.`

Then completely quit Discord and reinject the rebuilt Vencord:

```sh
cd "$HOME/Documents/Vencord"
pnpm inject
```

Do not update the pinned Vencord checkout independently unless a GamePresence release documents compatibility with the newer revision.

## Uninstalling

Run:

```sh
cd "$HOME/Documents/Game-Presence"
bash scripts/uninstall.sh "$HOME/Documents/Vencord"
```

Type `y` and press <kbd>Return</kbd> when asked. The script stops the detector, moves the installed detector and plugin into a private backup, and rebuilds Vencord. It intentionally preserves runtime data and all backups under `~/Library/Application Support/AutoRPC/`.

After the script succeeds, completely quit Discord and run the printed reinjection command:

```sh
cd "$HOME/Documents/Vencord"
pnpm inject
```

Reopen Discord to complete removal. The uninstaller does not remove Vencord itself. If you later choose to remove Vencord too, run `pnpm uninject` from the Vencord folder before deleting its source checkout.

## Troubleshooting

Start with the read-only diagnostic script:

```sh
cd "$HOME/Documents/Game-Presence"
bash scripts/doctor.sh "$HOME/Documents/Vencord"
```

It reports dependency locations, CrossOver discovery, detector status, private runtime file permissions, the installed plugin, and the Vencord revision. `MISSING`, `Not loaded`, or `GamePresence source: Missing` points to the step that needs attention. It does not modify the installation.

<details>
<summary><strong><code>pnpm: command not found</code> or <code>Error: pnpm is required.</code></strong></summary>

Install the pnpm version pinned by the compatible Vencord revision, then verify it:

```sh
npm install --global pnpm@12.15.0
pnpm --version
```

If `brew` is also missing after installing Homebrew, open a new Terminal window and run Homebrew's printed **Next steps**, or run:

```sh
if [[ -x /opt/homebrew/bin/brew ]]; then eval "$(/opt/homebrew/bin/brew shellenv)"; else eval "$(/usr/local/bin/brew shellenv)"; fi
```

</details>

<details>
<summary><strong><code>Error: Node.js 22 or newer is required.</code></strong></summary>

Update Node.js and confirm the active version:

```sh
brew update
brew upgrade node
node --version
```

The result must begin with `v22` or a larger major version. If Homebrew says `node` is not installed, run `brew install node`.

</details>

<details>
<summary><strong><code>Error: Vencord checkout not found.</code> or <code>Invalid Vencord source checkout.</code></strong></summary>

The path passed to the script is wrong or is not a Vencord source checkout. Check the default location:

```sh
ls "$HOME/Documents/Vencord/package.json"
ls "$HOME/Documents/Vencord/src"
```

The first command should print the `package.json` path. The second should list the contents of Vencord's `src` directory. If either command reports that the file or directory does not exist, your checkout is elsewhere or incomplete. Locate it in Finder and pass its full quoted path:

```sh
cd "$HOME/Documents/Game-Presence"
bash scripts/install.sh "/full/path/to/your/Vencord"
```

</details>

<details>
<summary><strong id="destination-path-already-exists"><code>fatal: destination path ... already exists</code></strong></summary>

Git will not clone over an existing folder. Do not delete a folder if it contains work you need. Inspect it first:

```sh
git -C "$HOME/Documents/Vencord" status
git -C "$HOME/Documents/Game-Presence" status
```

If the relevant command displays a normal Git status, reuse that checkout and continue with the appropriate installation section. If it says `not a git repository`, rename the existing folder in Finder and run the clone command again.

</details>

<details>
<summary><strong>The type-check or build fails</strong></summary>

Keep the complete error output. Confirm the expected Vencord revision and dependency versions:

```sh
git -C "$HOME/Documents/Vencord" rev-parse HEAD
node --version
pnpm --version
```

The Git result should be `d2ca11f59747f1c4fb7c10a3fee62c2ef40186f2`, and Node.js must be 22 or newer. Retry the exact operations used by the installer:

```sh
cd "$HOME/Documents/Vencord"
pnpm install --frozen-lockfile
pnpm test:ts
pnpm build --dev
```

A successful type-check and build return to the prompt without an error. Do not run destructive Git reset commands to solve a build failure; they can erase custom plugins and local changes.

</details>

<details>
<summary><strong>Vencord or GamePresence does not appear in Discord</strong></summary>

Completely quit Discord, rebuild, and inject again:

```sh
cd "$HOME/Documents/Vencord"
pnpm build --dev
pnpm inject
```

Reopen Discord, then check **User Settings → Vencord → Plugins**. If there is no Vencord section at all, injection did not target the Discord application you opened.

</details>

<details>
<summary><strong>GamePresence is enabled but no game appears</strong></summary>

Run diagnostics and confirm that CrossOver and the detector service are found:

```sh
cd "$HOME/Documents/Game-Presence"
bash scripts/doctor.sh "$HOME/Documents/Vencord"
```

Game detection is not guaranteed for every executable. Helper processes and ambiguous or generic executable names are deliberately rejected to avoid associating unrelated applications with a game. Some titles require a custom mapping in GamePresence settings. Enable debug logging only while diagnosing a problem because logs can include local executable and bottle paths.

Detector logs and local runtime files are stored in:

```text
~/Library/Application Support/AutoRPC/
```

</details>

## How it works

```text
CrossOver → Python detector → private local JSON → Vencord → Discord
```

GamePresence prioritizes genuine native Discord game activity when a reliable match exists and dispatches Rich Presence only as a fallback. It does not fabricate native process metadata, create analytics events, or manipulate Discord's official playtime statistics.

## Known limitations and supported applications

### Supported

- macOS
- CrossOver and CrossOver Preview installations in the standard `/Applications` location
- Windows games running inside CrossOver bottles
- The pinned Vencord source revision documented above
- Discord desktop installations supported by Vencord's injection tool

### Known limitations

- This is a beta release, not a stable production release.
- Only CrossOver environments are currently supported. Standalone Wine and Whisky have not been tested and are not claimed as compatible.
- Standard CrossOver discovery is covered by regression tests but has not been independently runtime-tested on the development machine; CrossOver Preview was the primary runtime environment.
- Some games require custom mappings.
- Generic, ambiguous, helper, and unrelated host executables are intentionally not matched.
- Native Discord activity timers may reset. This release does not attempt to fix that behavior.
- Official Discord playtime and Game Time badge tracking are unverified and are not guaranteed.
- Installation scripts do not provide automatic rollback, although they preserve backups.
- Compatibility with Vencord revisions other than the pinned revision is not guaranteed.

## Privacy

Game detection, mappings, and session storage operate locally. Optional Steam artwork lookup sends game titles to Steam. Runtime JSON files and logs use private filesystem permissions. GamePresence does not intentionally send analytics.

## Project structure

- `detector/` — Python detection engine and tests
- `vencord-plugin/` — Discord integration and settings
- `scripts/` — installation, update, uninstallation, and diagnostic utilities
- `.vencord-version` — the Vencord revision verified for this release

## Acknowledgements

- [WineGameDetection by wsquarepa](https://github.com/wsquarepa/WineGameDetection)
- [Vencord](https://github.com/Vendicated/Vencord)
- CodeWeavers CrossOver
- Valve Steam

GamePresence incorporates GPL-licensed code from WineGameDetection. Original copyright notices are retained.

## Disclaimer

GamePresence is an unofficial community project and is not affiliated with Discord, CodeWeavers, or Valve.

It uses Vencord, an unofficial Discord client modification. Using modified clients may violate Discord's terms.

## License

GNU General Public License v3.0. See [LICENSE](LICENSE) for details.
