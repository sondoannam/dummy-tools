import { type CodeLang, detectLang } from "@snap/highlight";
import type { SnapLook } from "@snap/render";
import { type Shot, SIZES } from "./share";

/** The language to colour the code as: the one picked, or a guess when it says "auto". */
export function langOf(shot: Shot): CodeLang {
  return shot.lang === "auto" ? detectLang(shot.code) : shot.lang;
}

/** What the renderer needs from a shot. The site and the chupcode package both draw with it. */
export function lookOf(shot: Shot): SnapLook {
  const size = SIZES.find((s) => s.id === shot.size)?.size ?? null;
  return {
    background: shot.background,
    frame: shot.frame,
    padding: shot.padding,
    fontSize: shot.fontSize,
    lineNumbers: shot.lineNumbers,
    title: shot.title,
    shadow: shot.shadow,
    photoBlur: 0,
    photoDim: 0,
    size,
    marks: shot.marks,
    markStyle: shot.markStyle,
    maxWidth: size ? undefined : shot.width,
  };
}
