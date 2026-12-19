/**
 * The moment a picture is taken: a small copy of it drops from where it was into the corner
 * of the window, like a photo leaving the camera. Skipped when the reader asks for less motion.
 */
export function dropToCorner(png: Blob, from: DOMRect): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof document.body.animate !== "function") return;
  const url = URL.createObjectURL(png);
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.className = "shot-drop";
  Object.assign(img.style, {
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  });
  document.body.append(img);
  const size = Math.min(160, window.innerWidth * 0.3);
  const scale = size / from.width;
  const dx = window.innerWidth - 24 - size - from.left;
  const dy = window.innerHeight - 24 - from.height * scale - from.top;
  const run = img.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 1, offset: 0 },
      { transform: "translate(0, 0) scale(0.97)", opacity: 1, offset: 0.12 },
      {
        transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(-3deg)`,
        opacity: 1,
        offset: 0.7,
      },
      {
        transform: `translate(${dx}px, ${dy + 12}px) scale(${scale}) rotate(-3deg)`,
        opacity: 0,
        offset: 1,
      },
    ],
    { duration: 1100, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "forwards" },
  );
  const done = () => {
    img.remove();
    URL.revokeObjectURL(url);
  };
  run.onfinish = done;
  run.oncancel = done;
}
