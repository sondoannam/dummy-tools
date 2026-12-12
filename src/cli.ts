#!/usr/bin/env node

// Suppress specific deprecation warnings in production
// This prevents the punycode deprecation warning from showing to end users
if (process.env.NODE_ENV !== 'development') {
  // Use a direct approach to suppress only punycode warnings
  const originalProcessEmit = process.emit;
  // @ts-ignore - This is a hack to suppress specific warnings without TypeScript errors
  process.emit = function(event, warning, ...args) {
    if (
      event === 'warning' && 
      warning && 
      typeof warning === 'object' && 
      'name' in warning &&
      warning.name === 'DeprecationWarning' &&
      'message' in warning &&
      typeof warning.message === 'string' && 
      warning.message.includes('punycode')
    ) {
      return false;
    }
    // @ts-ignore - Pass through all other events
    return originalProcessEmit.apply(process, [event, warning, ...args]);
  };
}

import { Command } from "commander";
import { parseLevel, printTree } from "./strucview";
import { StrucViewCommandOptions, TranslateCommandOptions } from "./types";
import { translateText } from "./translate";
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { execSync } from 'child_process';

// Exit quietly when the reader goes away (e.g. `dummie strucview | head`)
process.stdout.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE') process.exit(0);
  throw err;
});

// Read version from package.json to ensure it's always in sync
const packageJsonPath = join(__dirname, '..', 'package.json');
const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
const version = packageJson.version;

// Helper function to collect multiple option values
function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

const program = new Command();

// Configure option parsing behavior for Commander.js v9+
program.configureOutput({
  writeErr: (str) => process.stderr.write(str),
  writeOut: (str) => process.stdout.write(str)
});

// Fix option parsing to properly handle -d dir and --dir dir formats
program.enablePositionalOptions(true);
program.passThroughOptions(false);

program
  .name("dummie")
  .description("dummie-tools CLI")
  .version(version);

// Global options
program
  .option('-d, --debug', 'enable debug mode')
  .option('-q, --quiet', 'suppress output');

// Set environment variables based on global options
program.hook('preAction', (thisCommand) => {
  const opts = thisCommand.opts();
  if (opts.debug) {
    process.env.DEBUG = 'true';
  }
  if (opts.quiet) {
    process.env.QUIET = 'true';
  }
});

// View structure command
program
  .command("strucview")
  .description("print directory tree view")
  .option("-l, --level <n>", 'max depth level (or use "la" for all)', "3")
  .option("-d, --dir <path>", "directory to scan", ".")
  .option("-s, --skip <name>", "directory name to skip (can be used multiple times)", collect, [])
  .option("-n, --no-interactive", "disable interactive prompts for directories")
  .action(async (opts: StrucViewCommandOptions) => {
    const options = opts;

    let maxDepth: number;
    try {
      maxDepth = parseLevel(options.level);
    } catch (error) {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }

    // Validate the directory path
    const dir = options.dir;
    if (typeof dir !== "string") {
      console.error("Error: Directory must be a string");
      process.exit(1);
    }

    // Create a Set of directories to skip
    const skipDirs = new Set(options.skip);

    // Execute the command
    try {
      await printTree({
        dirPath: dir,
        maxDepth,
        skipDirs,
        // Only prompt when a person can answer (not in pipes, scripts or CI)
        interactive: options.interactive && Boolean(process.stdin.isTTY),
      });
    } catch (error) {
      console.error(
        `Error processing directory: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      process.exit(1);
    }
  });

// Translation command
program
  .command("translate <text>")
  .description("translate text using HTTP API with Puppeteer fallback")
  .option("-f, --from <lang>", "source language code (default: en)", "en")
  .option("-t, --to <lang>", "target language code (default: vi)", "vi")
  .action(async (text: string, opts: TranslateCommandOptions) => {
    try {
      const result = await translateText(text, opts.from, opts.to);
      console.log(result);
    } catch (err) {
      console.error(`Translation error: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

// Info command - Shows system info and environment
program
  .command('info')
  .description('display system and environment information')
  .action(() => {
    console.log('dummie-tools Information:');
    console.log(`Version: ${version}`);
    console.log(`Node Version: ${process.version}`);
    console.log(`OS: ${process.platform} (${process.arch})`);
    
    try {
      const npmVersion = execSync('npm --version', { encoding: 'utf8' }).trim();
      console.log(`NPM Version: ${npmVersion}`);
    } catch (e) {
      console.log('NPM Version: Not available');
    }
    
    console.log(`Package Location: ${__dirname}`);
  });

// Version check command
program
  .command('version-check')
  .description('check for new version of dummie-tools')
  .action(async () => {
    try {
      console.log('Checking for updates...');
      const result = execSync('npm view dummie-tools version', { encoding: 'utf8' }).trim();
      
      if (result === version) {
        console.log(`You are using the latest version (${version}).`);
      } else {
        console.log(`Current version: ${version}`);
        console.log(`Latest version: ${result}`);
        console.log('You can update using: npm install -g dummie-tools@latest');
      }
    } catch (err) {
      console.error('Failed to check for updates:', err instanceof Error ? err.message : String(err));
    }
  });

// Browser detection command - helps with puppeteer configuration
program
  .command('browser-detect')
  .description('detect browser installations for translation feature')
  .action(() => {
    console.log('Detecting browsers for translation feature...');
    
    // Common Chrome paths by platform
    const chromePaths = {
      win32: [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe'
      ],
      darwin: [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium'
      ],
      linux: [
        '/usr/bin/google-chrome',
        '/usr/bin/chromium-browser',
        '/usr/bin/chromium'
      ]
    };
    
    // Get paths for current platform
    const paths = chromePaths[process.platform as 'win32' | 'darwin' | 'linux'] || [];
    let browserFound = false;
    
    for (const path of paths) {
      try {
        if (existsSync(path)) {
          console.log(`✅ Found Chrome at: ${path}`);
          console.log('');
          console.log('To use this browser for translations, set the CHROME_PATH environment variable:');
          console.log('');
          if (process.platform === 'win32') {
            console.log(`setx CHROME_PATH "${path}"`);
          } else {
            console.log(`export CHROME_PATH="${path}"`);
          }
          browserFound = true;
          break;
        }
      } catch (e) {
        // Ignore errors
      }
    }
    
    if (!browserFound) {
      console.log('❌ No Chrome installation found in common locations.');
      console.log('');
      console.log('Manual configuration needed:');
      console.log('1. Install Google Chrome');
      console.log('2. Set the CHROME_PATH environment variable to your chrome.exe location');
      console.log('');
      if (process.platform === 'win32') {
        console.log('Example: setx CHROME_PATH "C:/path/to/chrome.exe"');
      } else {
        console.log('Example: export CHROME_PATH="/path/to/chrome"');
      }
    }
  });

program.parse(process.argv);
