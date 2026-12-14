"use client";

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

const CHANGE_EVENT = "theme-change";
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

/** The theme in use: the saved choice, or the system setting until the visitor picks one. */
const currentTheme = (): Theme =>
  (document.documentElement.dataset.theme as Theme | undefined) ?? (darkQuery().matches ? "dark" : "light");

const subscribe = (onChange: () => void) => {
  darkQuery().addEventListener("change", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    darkQuery().removeEventListener("change", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
};

/** Switches light and dark mode and remembers the choice. */
export function ThemeToggle() {
  // null while rendering on the server, where there is no theme yet.
  const theme = useSyncExternalStore(subscribe, currentTheme, () => null);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };

  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className="button button-small button-icon" onClick={toggle} aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        {theme === "dark" ? (
          <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
          </g>
        ) : (
          <path
            d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </button>
  );
}

/** Runs before the page paints, so a saved theme doesn't flash. */
export const themeScript = `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;
