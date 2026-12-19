import type { ReactNode } from "react";
import { DUMMIE, EDITOR_HREF, HOME_HREF, REPO, SUPPORT } from "./config";

const LOGO = `${import.meta.env.BASE_URL}brand/chup-wordmark-light.svg`;

/** The bar across the top of every page. `children` sits in the middle. */
export function TopBar({ children, editorLink }: { children?: ReactNode; editorLink?: boolean }) {
  const support = [
    SUPPORT.githubSponsors && { href: SUPPORT.githubSponsors, title: "GitHub Sponsors" },
    SUPPORT.kofi && { href: SUPPORT.kofi, title: "Ko-fi" },
  ].filter(Boolean) as { href: string; title: string }[];
  return (
    <header className="top">
      <a className="brand" href={HOME_HREF} aria-label="Chụp home">
        <img className="brand-mark" src={LOGO} alt="" width={57} height={28} />
      </a>
      <div className="top-middle">{children}</div>
      <nav className="top-links" aria-label="Chụp">
        <a className="top-link" href={REPO} target="_blank" rel="noreferrer">
          GitHub
        </a>
        <button type="button" className="top-link support-button" popoverTarget="support">
          Support
        </button>
        {editorLink ? (
          <a className="top-cta" href={EDITOR_HREF}>
            Open editor
          </a>
        ) : null}
        <div id="support" popover="auto" className="pop">
          <p className="pop-text">Chụp is free and open source. Sponsorship pays for its upkeep.</p>
          {support.length > 0 ? (
            <ul>
              {support.map((s) => (
                <li key={s.href}>
                  <a className="pop-link" href={s.href} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <img className="foot-mark" src={LOGO} alt="Chụp" width={45} height={22} />
      <nav className="foot-nav" aria-label="Project">
        <a className="foot-link" href={EDITOR_HREF}>
          Editor
        </a>
        <a className="foot-link" href={REPO} target="_blank" rel="noreferrer">
          Source
        </a>
        <a
          className="foot-link"
          href={`${REPO}/blob/main/LICENSE`}
          target="_blank"
          rel="noreferrer"
        >
          MIT License
        </a>
        <a className="foot-link" href={DUMMIE} target="_blank" rel="noreferrer">
          Dummie desktop app
        </a>
      </nav>
    </footer>
  );
}
