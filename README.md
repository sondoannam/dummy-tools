# Dummie Tools

A collection of useful command-line utilities built with TypeScript.

## Installation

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

### translate

Translate text between languages using Google Translate API with a Puppeteer fallback mechanism.

```bash
dummie translate <text> [options]
```

Options:

- `-f, --from <lang>`: Source language code (default: "en")
- `-t, --to <lang>`: Target language code (default: "vi")

Examples:

```bash
# From French to English
dummie translate "Bonjour le monde" --from fr --to en
# Output: Hello world

# From English to French
dummie translate "Hello, how are you today?" --from en --to fr
# Output: Bonjour, comment vas-tu aujourd'hui?

# From Vietnamese to English
dummie translate "Vô lý" --from vi --to en
# Output: Unreasonable
```

The translation feature uses a reliable HTTP API first and falls back to a browser-based method if the API fails, ensuring robust translations even during API limitations.

### info

Display information about your system and environment.

```bash
dummie info
```

This command shows:

- Current dummie-tools version
- Node.js version
- Operating system details
- NPM version
- Installation location

### version-check

Check if you're running the latest version of dummie-tools.

```bash
dummie version-check
```

### browser-detect

Detect browser installations for the translation feature.

```bash
dummie browser-detect
```

This command helps you configure the Chrome browser path for the translation feature's fallback mechanism. It will scan common installation locations and provide instructions for setting the `CHROME_PATH` environment variable.

Example output:

```
Detecting browsers for translation feature...
✅ Found Chrome at: C:/Program Files/Google/Chrome/Application/chrome.exe

To use this browser for translations, set the CHROME_PATH environment variable:

setx CHROME_PATH "C:/Program Files/Google/Chrome/Application/chrome.exe"
```

## Global Options

These options are available with all commands:

- `-d, --debug`: Enable debug mode
- `-q, --quiet`: Suppress output
- `-V, --version`: Output the version number
- `-h, --help`: Display help information

## Features

- Directory-first sorting in tree views
- Automatic collapsing of large directories like node_modules
- Customizable depth for directory traversal
- Text translation with fallback mechanism
- System diagnostics and version checking

## Development

```bash
npm ci
npm test          # builds, then runs vitest
npm run lint      # Biome lint + format check
npm run lint:fix
```

Releases: see [PUBLISHING.md](PUBLISHING.md).

## Issues

Feel free to open issues for this pkg.

## License

MIT © [Doan Nam Son](https://github.com/sondoannam)
