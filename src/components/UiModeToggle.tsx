"use client";
import { useEffect, useState } from "react";

export const UI_COOKIE = "fimo-ui";

// Switches the accessible design ("large": bigger text and controls, stronger contrast, no decorative
// type). Stored in a cookie so the server renders the chosen design right away.
export default function UiModeToggle({ variant = "band" }: { variant?: "band" | "settings" }) {
  const [large, setLarge] = useState(false);
  useEffect(() => { setLarge(document.documentElement.dataset.ui === "large"); }, []);

  function toggle() {
    const next = !large;
    setLarge(next);
    document.documentElement.dataset.ui = next ? "large" : "standard";
    document.cookie = `${UI_COOKIE}=${next ? "large" : "standard"}; path=/; max-age=31536000; samesite=lax`;
  }

  if (variant === "settings") {
    return (
      <label className="check">
        <input type="checkbox" checked={large} onChange={toggle} />
        <span>Larger text and clearer contrast<br />
          <small className="muted">Bigger type and controls, stronger contrast, no decorative lettering. Applies to this browser.</small></span>
      </label>
    );
  }
  return (
    <button type="button" className="ui-toggle" aria-pressed={large} onClick={toggle} title="Larger text and clearer contrast">
      <span aria-hidden="true">A<b>A</b></span><span>{large ? "Standard text" : "Larger text"}</span>
    </button>
  );
}
