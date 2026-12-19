import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { SIZES } from "@chup/share";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { BACKGROUNDS } from "@snap/backgrounds";
import { THEMES } from "@snap/highlight";
import * as z from "zod/v4";
import { draw, editLink, type Options, toPng } from "./draw";
import {
  BACKGROUND_IDS,
  FRAMES,
  LANG_IDS,
  optionsFrom,
  SIZE_IDS,
  type Style,
  THEME_IDS,
} from "./options";
import { fromGithub } from "./source";

declare const CHUPCODE_VERSION: string;

const style = {
  theme: z.enum(THEME_IDS).optional().describe("Colours for the code. Default tokyo-night."),
  background: z
    .enum(BACKGROUND_IDS)
    .optional()
    .describe("What sits behind the window. Default ridge. list_styles shows them all."),
  frame: z.enum(FRAMES).optional().describe("Window style. Default mac."),
  size: z
    .enum(SIZE_IDS)
    .optional()
    .describe("auto fits the code; the others are fixed sizes for slides and social posts."),
  title: z
    .string()
    .max(120)
    .optional()
    .describe("Text in the window's title bar, often a file name."),
  lines: z.string().optional().describe('Lines to mark, counted from 1, like "3-5,9".'),
  focus: z
    .boolean()
    .optional()
    .describe("Fade every line that is not marked, instead of highlighting the marked ones."),
  lineNumbers: z.boolean().optional().describe("Show line numbers. Default false."),
  fontSize: z.number().int().min(11).max(28).optional(),
  width: z
    .number()
    .int()
    .min(400)
    .max(1600)
    .optional()
    .describe("Widest the window gets when size is auto; longer lines wrap. Default 880."),
  scale: z.number().min(1).max(4).optional().describe("Pixel density of the PNG. Default 2."),
  saveTo: z
    .string()
    .optional()
    .describe(
      "Where to write the picture, ending in .png or .svg. Relative paths start from the server's working folder. Without it the picture only comes back in the reply.",
    ),
};

type Args = Style & { scale?: number; saveTo?: string };

async function answer(code: string, args: Args, extra: Options = {}) {
  const picture = await draw(code, { ...extra, ...optionsFrom(args) });
  const notes: string[] = [];
  if (args.saveTo) {
    const file = path.resolve(args.saveTo);
    const ext = path.extname(file).toLowerCase();
    if (ext !== ".png" && ext !== ".svg") throw new Error("saveTo must end in .png or .svg");
    await mkdir(path.dirname(file), { recursive: true });
    if (ext === ".svg") {
      await writeFile(file, picture.svg);
      notes.push(`Saved ${picture.width}×${picture.height} SVG to ${file}`);
    } else {
      const { png, scale } = toPng(picture, args.scale ?? 2);
      await writeFile(file, png);
      notes.push(
        `Saved ${Math.round(picture.width * scale)}×${Math.round(picture.height * scale)} PNG to ${file}`,
      );
    }
  }
  const link = await editLink(picture.shot);
  if (link) notes.push(`Open it in the Chụp editor: ${link}`);
  const preview = toPng(picture, 1).png.toString("base64");
  return {
    content: [
      { type: "image" as const, data: preview, mimeType: "image/png" },
      ...(notes.length ? [{ type: "text" as const, text: notes.join("\n") }] : []),
    ],
  };
}

export async function serve(): Promise<void> {
  const server = new McpServer({ name: "chupcode", version: CHUPCODE_VERSION });

  server.registerTool(
    "render_code",
    {
      title: "Picture of code",
      description:
        "Turns a snippet of code into a polished picture of a code window on a background, for READMEs, pull requests, docs, slides or posts. Returns the picture, and saves it when saveTo is given.",
      inputSchema: z.object({
        code: z
          .string()
          .min(1)
          .max(200_000)
          .describe("The code to draw. Leading indent is trimmed."),
        language: z
          .enum(LANG_IDS)
          .optional()
          .describe("Language for colouring. Default auto, which guesses from the code."),
        ...style,
      }),
    },
    async ({ code, ...args }) => answer(code, args),
  );

  server.registerTool(
    "render_github_file",
    {
      title: "Picture of a file on GitHub",
      description:
        "Fetches a file from a public GitHub repository and draws it as a picture of code. A #L10-L20 range in the link keeps only those lines; without one, the first 120 lines are drawn.",
      inputSchema: z.object({
        url: z.string().describe("Link to the file on github.com or raw.githubusercontent.com."),
        ...style,
      }),
    },
    async ({ url, ...args }) => {
      const file = await fromGithub(url);
      return answer(file.code, args, {
        title: file.name,
        ...(file.lang ? { lang: file.lang as Options["lang"] } : {}),
      });
    },
  );

  server.registerTool(
    "list_styles",
    {
      title: "Styles for pictures of code",
      description: "Lists the themes, backgrounds, frames and sizes that the render tools take.",
      inputSchema: z.object({}),
    },
    async () => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              themes: THEMES.map((t) => ({ id: t.id, title: t.title })),
              backgrounds: BACKGROUNDS.map((b) => ({ id: b.id, title: b.title, kind: b.kind })),
              frames: FRAMES,
              sizes: SIZES.map((s) => ({ id: s.id, title: s.title })),
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

  await server.connect(new StdioServerTransport());
}
