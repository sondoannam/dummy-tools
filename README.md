# Dummie Tools

A collection of useful command-line utilities built with TypeScript.

## Installation

### Standalone binary (no Node.js needed)

Linux and macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/sondoannam/dummy-tools/main/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/sondoannam/dummy-tools/main/install.ps1 | iex
```

The script picks the build for your OS and CPU (x64 or arm64), checks it against
the release's `SHA256SUMS`, and puts `dummie` in `~/.local/bin` (on Windows,
`%LOCALAPPDATA%\Programs\dummie`, added to your user PATH). Set `DUMMIE_VERSION`
to install a given release, or `DUMMIE_INSTALL_DIR` to install elsewhere. Run the
script again to update.

You can also download an archive from the
[Releases page](https://github.com/sondoannam/dummy-tools/releases) yourself.
Each binary bundles the Bun runtime, so it is large (about 40–50 MB to download,
85–110 MB on disk). musl Linux such as Alpine is not covered yet; use npm there.
The macOS builds are signed ad hoc only, so if macOS blocks a binary you
downloaded with a browser, run `xattr -d com.apple.quarantine ./dummie`
(the install script is not affected).

### Desktop app

The desktop app (macOS, Windows and Linux) does what `dummie claude` does, in a
window and the menu bar: profiles, usage limits, conversations and Claude Code in
tabs. Download it from the
[Releases page](https://github.com/sondoannam/dummy-tools/releases): pick the
newest `desktop-v*` release (the plain `v*` releases are the command-line tool).

| System                  | File                                                         |
| ----------------------- | ------------------------------------------------------------ |
| macOS (Intel and Apple) | `dummie_X.Y.Z_universal.dmg`                                 |
| Windows x64             | `dummie_X.Y.Z_x64-setup.exe` or `dummie_X.Y.Z_x64_en-US.msi` |
| Linux x64               | `dummie_X.Y.Z_amd64.AppImage` or `dummie_X.Y.Z_amd64.deb`    |

The app brings its own copy of the `dummie` core, so it needs neither Node.js nor
the CLI. It looks for new versions when it starts and offers them in Settings;
updates are signed, and the app installs only what the project's key signed.

The builds have no paid code-signing certificates, so each system asks once:

- **macOS**: the first launch is blocked. Open System Settings → Privacy &
  Security and choose _Open Anyway_, or run
  `xattr -dr com.apple.quarantine /Applications/dummie.app`.
- **Windows**: SmartScreen says it protected your PC. Choose _More info_ → _Run anyway_.
- **Linux**: make the AppImage runnable with `chmod +x`, or install the `.deb` with
  `sudo apt install ./dummie_X.Y.Z_amd64.deb`.

### Chụp, on the web

[Chụp](chup/) (Vietnamese for "take a photo") is the desktop app's Snap screen as a free
website: paste code, or a link to a file on GitHub, and get a picture of it. It runs in
your browser, and your code never leaves the page. To work on it, run `npm ci` and
`npm run dev` in `chup/`.

### npm

Requires Node.js 20 or newer.

```bash
npm install -g dummie-tools
```

Or you can use it directly with npx:

```bash
npx dummie-tools [command] [options]
```

## Commands

### strucview

Display a directory tree structure with customizable depth.

```bash
dummie strucview [options]
```

Options:

- `-l, --level <n>`: Maximum depth level to display (default: "3"); use `la` for all levels
- `-d, --dir <path>`: Directory to scan (default: ".")
- `-s, --skip <name|path>`: Directory name (`dist`) or path relative to `--dir` (`apps/web/out`) to skip; can be used multiple times
- `-n, --no-interactive`: Don't ask; skip all common directories
- `-g, --gitignore`: Hide what `.gitignore` files ignore (nested ones too, `!` re-includes) and `.git`
- `--dirs-only`: List directories only
- `--md`: Wrap the tree in a markdown code fence, ready to paste into a prompt or a README
- `--json`: Print the tree as nested JSON (`name`, `type`, `children`, `target` for symlinks, `truncated` at the depth limit)
- `-c, --copy`: Also copy the output to the clipboard (`pbcopy` on macOS, `clip` on Windows, `wl-copy`, `xclip` or `xsel` on Linux)

Common directories are `node_modules`, `.next`, `dist`, `build`, `.git` and `.github`.

In a terminal, you're asked once per common directory name, and your answer applies to that name at every depth of the tree:

```
Skip directory "node_modules"? (y/n): y
Skip directory ".git"? (y/n): y
```

With `-n`, or when the output is not interactive (piped, redirected, CI), nothing is asked and all common directories are skipped:

```bash
dummie strucview -n
dummie strucview > tree.txt
dummie strucview -s coverage -s apps/web/out
```

Symlinks are listed as `name -> target` and never followed.

Example output (`dummie strucview -n -l 2`):

```
face-recognition-server
├── __pycache__
│   ├── api.cpython-312.pyc
│   └── db.cpython-312.pyc
├── static
│   ├── index.html
│   ├── script.js
│   └── style.css
├── test-app
│   ├── public
│   │   └── [...]
│   ├── src
│   │   └── [...]
│   └── package.json
├── tests
│   ├── images
│   │   └── [...]
│   └── test_main.py
├── .env
├── .gitignore
├── api.py
├── db.py
├── main.py
├── README.md
└── requirements.txt
```

Directories are listed first, and `[...]` marks a directory deeper than `--level`.

For an AI prompt, this gives the project layout without ignored files, ready to paste:

```bash
dummie strucview -n -g --md -c
```

## Config file

`~/.dummie/config.json` sets defaults. Flags typed on the command line win over it.

```json
{
  "strucview": {
    "level": 4,
    "skip": ["coverage"],
    "gitignore": true,
    "dirsOnly": false,
    "interactive": false,
    "format": "md"
  },
  "claude": {
    "storeDir": "~/.dummie/claude"
  }
}
```

Every key is optional. `format` is `text`, `md` or `json`; `skip` adds to `--skip`; use
`--no-gitignore` to turn off a `gitignore: true` default for one run. `claude.storeDir` moves the
`dummie claude` store (for example into a synced folder).

### info

Display information about your system and environment.

```bash
dummie info
```

This command shows:

- Current dummie-tools version
- Operating system details
- Node.js and npm versions and the package location, or, for the standalone
  binary, where the binary is

### version-check

Check if you're running the latest version of dummie-tools (it asks the npm
registry, so it works without npm installed).

```bash
dummie version-check
```

### claude

Use several Claude Code accounts with one setup, and switch by hand when one hits its usage limit.
Each account gets its own config directory (a **profile**) with its own login, via Claude Code's
`CLAUDE_CONFIG_DIR`. Your skills, agents, commands, hooks, rules, `CLAUDE.md`, `keybindings.json`,
settings, user MCP servers and plugins live once in a store at `~/.dummie/claude` and are shared
by every profile.

```bash
dummie claude capture          # copy the setup of ~/.claude (profile "main") into the store
dummie claude add alt          # new profile in ~/.claude-alt with the same setup
dummie claude run alt          # start Claude Code with it; run /login once inside
```

When an account hits its limit, quit Claude Code and carry on with another profile:

```bash
dummie claude continue alt             # newest conversation in this folder, from any other profile
dummie claude run alt -- --model opus  # or start fresh; arguments after -- go to claude
```

| Command                                            | What it does                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------- |
| `capture [--from <profile>]`                       | Copy the shareable setup of a profile into the store (default `main`)         |
| `add <name> [--dir <path>] [--no-apply]`           | Register a profile (default dir `~/.claude-<name>`) and apply the store to it |
| `apply [profiles...] [--dry-run] [--no-plugins]`   | Bring profiles in line with the store (default: all)                          |
| `share <name> [--skip <items...>] [--include ...]` | Choose what a profile takes from the store; without options, list it          |
| `status`                                           | List profiles, whether each is signed in, and what differs from the store     |
| `run <name> [-- args]`                             | Start `claude` with that profile                                              |
| `sessions [--all] [--profile <name>] [--json]`     | List saved conversations of every profile for this folder (or all folders)    |
| `continue <name> [id] [--from <p>] [-- args]`      | Continue a conversation from another profile in `<name>`, as a copy           |
| `usage [name] [--on\|--off]`                       | Show each profile's 5-hour and weekly limits, or start or stop recording them |
| `env <name> [--shell bash\|zsh\|fish\|pwsh\|cmd]`  | Print the command that points the current shell at a profile                  |
| `backups [--json]`                                 | List the backups that apply, capture and restore kept                         |
| `restore <id>`                                     | Undo an apply, or put a store snapshot back                                   |
| `unlock [--force]`                                 | Clear the store lock left by a dummie that stopped while writing              |
| `backup [--out <dir>]`                             | Copy the store to a folder, without the `backups/` snapshots                  |
| `remove <name>`                                    | Forget a profile (its directory and login stay on disk)                       |

How each part is shared:

- **Folders** (`agents`, `commands`, `output-styles`, `hooks`, `rules`) are linked to the store
  (a junction on Windows, which needs no admin rights), so an edit in any profile shows up in all.
- **Skills** are linked one by one, because `skills/synced/` holds the skills of the signed-in
  claude.ai account and stays with each profile.
- **`CLAUDE.md` and `keybindings.json`** are copied (editors that save by replacing the file
  would break a link). Edit them in one profile, then `capture --from <profile>` and `apply`.
- **`settings.json`** comes from `settings.base.json`, merged with
  `~/.dummie/claude/v2/profiles/<name>/settings.override.json` when that file exists.
  `enabledPlugins` and `extraKnownMarketplaces` stay as each profile has them.
- **MCP servers**: only the `mcpServers` key of `.claude.json` is replaced. Account details,
  project trust and everything else in that file are left alone. `mcp.json` in the store can hold
  API keys from your servers' settings, so it is written readable by you only.
- **Plugins** you installed from marketplaces are reinstalled with `claude plugin marketplace add`
  and `claude plugin install`. Plugins that come with your claude.ai account (`@synced`) are
  copied into the store as a local marketplace, `dummie-account`, and installed from there in
  profiles whose account lacks them (decision 0008). Capture again to pick up their updates.
  Plugins that are turned off or installed for one project only are left out, and Setup in the
  app says why.
- **Connectors** you add on claude.ai (Gmail, Drive and the like) are not copied: they belong to
  that account and their sign-in stays with claude.ai. Setup in the app can check which accounts
  lack one, so you can connect it on claude.ai while signed in to that account.

A profile can leave parts of the store out: `dummie claude share alt --skip skills/review mcp/db`
keeps that skill and that MCP server as `alt`'s own, and `--include` shares them again. Items are
`CLAUDE.md`, `keybindings.json`, the folders, `settings`, `skills/<name>`, `mcp/<server>` and
`plugins/<id>`; `skills`, `mcp` and `plugins` alone stand for all their entries. The next `apply`
turns a link the profile no longer shares into its own copy (the link goes to the backup); it never
deletes anything.

#### Usage limits per profile

`dummie claude usage alt --on` makes `alt` record how much of its 5-hour and weekly limits it has
used. Claude Code hands those numbers to its status line on Pro, Max and Ultra plans, so dummie
puts its own command (`dummie claude statusline`, through a small launcher in `~/.dummie/bin`) in
front of the status line the profile already had. That status line still runs and prints as before;
without one, dummie prints `alt  5h 42%  7d 13%`. `dummie claude usage` lists what each profile last
reported, and `--off` puts the old status line back. Numbers appear after Claude Code's first reply
in a session, and nothing is sent anywhere: they stay in `~/.dummie/claude/v2/usage/`.

What it never does: read, copy or change logins (`.credentials.json`, the macOS Keychain, the
account keys in `.claude.json`), or switch accounts on its own. `status` only checks that a login
exists.

#### Continuing a conversation in another profile

Each profile keeps its own conversations (`projects/` and `history.jsonl` are not shared), so
`claude --resume` in one profile does not see another's. `continue` finds the conversation and runs
`claude --resume <transcript> --fork-session` with the target profile. Claude Code then copies the
conversation into that profile under a new id, and the original stays as it was. Two accounts
never write to one transcript, which Claude Code warns can lose messages.

```bash
dummie claude sessions                 # conversations for this folder, in every profile
dummie claude continue alt 3f2a        # that one, by the first characters of its id
dummie claude continue alt --from main # newest one here from main only
```

Without an id it takes the newest conversation started in the current folder in any other profile,
and starts Claude Code in the folder the conversation was recorded in. Two costs to know about:

- The first reply sends the whole conversation again, so it counts against the new account's usage
  limit, and a long conversation costs more. Claude Code shows the estimate before it resumes.
- Each personal plan is its own organization, so Claude's earlier reasoning is not carried over.
  It may redo a step it had already worked out.

`dummie` only reads the start of each transcript to list it; it never copies, moves or edits one.

Every `apply` moves whatever it replaces to `~/.dummie/claude/v2/backups/` first and records
what it created and replaced (the 20 newest backups are kept). `dummie claude backups` lists them
and `dummie claude restore <id>` undoes one: what the restore takes away goes into a new backup,
and a file you changed after the apply is left as it is. `--dry-run` shows the changes without
making them. Close Claude Code sessions of a profile before applying to it, since Claude Code
writes `.claude.json` too.

After 2.1 the store lives in `~/.dummie/claude/v2/`, and the first run of a newer `dummie` moves
an older store there (with a snapshot) and points the profiles' links at it. Update `dummie`
everywhere you use it: a `dummie` of 2.1 or older sees no profiles afterwards, and `status` warns when one has
written files in the old place. Only one `dummie` changes the store at a time; if one stopped
halfway, `dummie claude unlock` clears its lock.

## Global Options

These options are available with all commands and go before the command name
(`dummie -q claude continue alt`):

- `-d, --debug`: Show the stack trace when a command fails
- `-q, --quiet`: Hide the notes written to stderr, such as `Copied to the clipboard.` and what `claude continue` explains first; errors still show
- `-V, --version`: Output the version number
- `-h, --help`: Display help information

## Features

- Directory-first sorting in tree views
- Automatic collapsing of large directories like node_modules
- Customizable depth for directory traversal
- Tree output that respects `.gitignore`, as markdown or JSON, straight to the clipboard
- System diagnostics and version checking
- Claude Code profiles: one shared setup for several accounts

## Development

```bash
npm ci
npm run check     # lint, type-check, build and tests: run before opening a PR
npm test          # builds, then runs vitest
npm run lint:fix  # Biome format and lint fixes
```

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
(`feat:`, `fix:`, `docs:` and so on); they decide the next version. Rules for
contributors and coding agents are in [AGENTS.md](AGENTS.md), and the repository
map is in [docs/README.md](docs/README.md).

Each command lives in `src/commands/<name>.ts`, which only declares its options;
the code that does the work is imported inside the action, so a command's
dependencies load only when that command runs. To add a command, create a
module there and register it in `src/commands/index.ts`.

To build the standalone binary for your machine (needs [Bun](https://bun.sh)) and check it:

```bash
node scripts/build-binaries.mjs          # or: all, linux-x64, darwin-arm64, windows-x64, ...
node scripts/smoke-binary.mjs release/dummie-linux-x64
```

Releases: see [PUBLISHING.md](PUBLISHING.md).

## Issues

Feel free to open issues for this pkg.

## License

MIT © [Doan Nam Son](https://github.com/sondoannam)
