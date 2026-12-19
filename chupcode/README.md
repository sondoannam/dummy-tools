# chupcode

Pictures of code from your terminal, or from an AI agent over MCP. It draws them the same way
as the [Chụp](https://github.com/sondoannam/dummy-tools/tree/main/chup) website: the same
themes, backgrounds, window frames and sizes, rendered locally to PNG or SVG. Nothing is sent
anywhere, except when you ask for a file on GitHub.

## From the terminal

```sh
npx chupcode src/app.ts                       # writes app.png next to where you run it
npx chupcode src/app.ts -b karsts -l 3-5 -n    # a background, marked lines, line numbers
npx chupcode https://github.com/owner/repo/blob/main/src/app.ts#L10-L30
cat snippet.py | npx chupcode - -o snippet.png
npx chupcode list                             # every theme, background, frame and size
```

Run `npx chupcode --help` for all the options.

## For AI agents

`chupcode mcp` runs an MCP server over stdio with three tools:

- **render_code** draws a snippet and returns the picture. Give it `saveTo` to also write a
  `.png` or `.svg`, for a README, a pull request or docs.
- **render_github_file** does the same for a file in a public GitHub repository, with an
  optional `#L10-L20` range in the link.
- **list_styles** lists the themes, backgrounds, frames and sizes the other two take.

Claude Code:

```sh
claude mcp add chupcode -- npx -y chupcode mcp
```

Claude Desktop, Cursor and other clients that read an `mcpServers` config:

```json
{
  "mcpServers": {
    "chupcode": { "command": "npx", "args": ["-y", "chupcode", "mcp"] }
  }
}
```

## Notes

- Code is drawn in Atkinson Hyperlegible Mono, shipped with the package under the SIL Open
  Font License (`dist/fonts/OFL.txt`). Letters it lacks, such as Chinese or Japanese, come
  from a font on your machine.
- Behind a proxy, Node needs `NODE_USE_ENV_PROXY=1` to reach GitHub.
- Set `CHUP_SITE` to the address of a Chụp site and each picture also comes with a link that
  opens it in the editor there.

MIT licensed, made by Dummie.
