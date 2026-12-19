import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "@fontsource/atkinson-hyperlegible-mono/700.css";
import "./styles.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Studio } from "./App";
import { wantsEditor } from "./config";
import { Home } from "./Home";

/** The home page at /, the editor at /editor, a GitHub path or a share link. */
function Root() {
  const [editor, setEditor] = useState(wantsEditor);
  useEffect(() => {
    const onHash = () => {
      const next = wantsEditor();
      setEditor((was) => {
        if (was !== next) window.scrollTo(0, 0);
        return next;
      });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return editor ? <Studio /> : <Home />;
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
