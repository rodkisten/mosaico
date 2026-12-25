import { createResilientStorage } from "../../../packages/shared-ui/src/storage/resilient-storage";
import {
  normalizeAppearanceFlag,
  normalizeAppearanceNumber,
} from "./appearance-preferences";

import { storageKey } from "./channel";
import { observeDom } from "./dom-scheduler";
import { useEffect, useState } from "react";

const appearanceStorage = createResilientStorage();

const css = `
article:not(#x3-root *):not([data-x3-app] *) :is(.text-body.whitespace-pre-wrap,[data-testid="tweetText"]) {
  font-size: var(--x3-post-size,15px)!important;
  line-height: var(--x3-post-leading,1.4)!important;
  white-space:normal!important;
}
article:not(#x3-root *):not([data-x3-app] *) .x-middot-group:has([id$="-author"]):has([id$="-time"]) {
  position:relative; display:flex;align-items:flex-end;gap:4px;padding-bottom:2px;
}
article:not(#x3-root *):not([data-x3-app] *) .x-middot-group > div:has(>[id$="-author"]) {margin-bottom:0!important}
article:not(#x3-root *):not([data-x3-app] *) [id$="-author"] {flex-direction:column;align-items:flex-start!important;gap:0!important;min-width:0}
article:not(#x3-root *):not([data-x3-app] *) [id$="-author"] > span:first-child {flex-shrink:1!important}
article:not(#x3-root *):not([data-x3-app] *) .x-middot-group > span:has(>[id$="-time"]) {position:static;display:inline-flex;font-size:12px;margin-inline-start:6px}
article:not(#x3-root *):not([data-x3-app] *) [id$="-time"] {font-size:12px!important}
article:not(#x3-root *):not([data-x3-app] *) [id$="-author"] > span:last-child {max-width:100%;font-size:12px;overflow:hidden;text-overflow:ellipsis}
[data-x3-language] {font-size:11px!important;color:var(--x-fg-secondary);cursor:pointer}
[data-x3-translation-row] > :not([data-x3-language]) {display:none!important}
[data-x3-language] > * {display:none!important}
[data-x3-language]::after {content:attr(data-x3-language)}
[data-x3-space-surface] {display:none!important}
html[data-x3-compact-profile] [data-x3-profile-bio] {font-size:13px!important;line-height:1.35!important;white-space:normal!important;margin-block:4px!important}
html[data-x3-compact-profile] [data-x3-profile-bio] * {font-size:inherit!important;line-height:inherit!important;white-space:normal!important}
html[data-x3-compact-profile] [data-x3-profile-joined],
html[data-x3-compact-profile] [data-x3-profile-location] {
  display:none!important;
}
html[data-x3-compact-profile] [data-x3-profile-links] {
  display:flex!important;
  flex-wrap:nowrap!important;
  align-items:center!important;
  gap:6px!important;
  min-width:0!important;
  overflow-x:auto!important;
  scrollbar-width:none;
  white-space:nowrap!important;
}
html[data-x3-compact-profile] [data-x3-profile-links] a {
  flex-shrink:0;
  font-size:12px!important;
}
html[data-x3-compact-profile] [data-x3-profile-links]::-webkit-scrollbar {
  display:none;
}
html[data-x3-compact-profile] [data-x3-profile-counts] {display:flex!important;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px!important}
html[data-x3-compact-profile] [data-x3-profile-counts] > [data-x3-portal="profile-lists"] {flex-basis:100%;order:99}
button:has(svg[data-icon="icon-logo-grok"]),a:has(svg[data-icon="icon-logo-grok"]),button[data-testid="grok"],button[aria-label="Grok"] {display:none!important}

`;

const languages: Record<string, string> = {
  inglês: "🇺🇸 ENG",
  english: "🇺🇸 ENG",
  espanhol: "🇪🇸 SPA",
  spanish: "🇪🇸 SPA",
  francês: "🇫🇷 FRA",
  french: "🇫🇷 FRA",
  japonês: "🇯🇵 JPN",
  japanese: "🇯🇵 JPN",
  alemão: "🇩🇪 DEU",
  german: "🇩🇪 DEU",
  português: "🇧🇷 POR",
  portuguese: "🇧🇷 POR",
  italiano: "🇮🇹 ITA",
  italian: "🇮🇹 ITA",
  russo: "🇷🇺 RUS",
  russian: "🇷🇺 RUS",
};

function compactProfile() {
  const handle = location.pathname.match(
    /^\/([a-z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|articles|reposts|likes))?\/?$/i,
  )?.[1];
  if (!handle) return;
  const outside = (e: Element) =>
    !e.closest('article,[role="article"],#x3-root');
  const following = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("a[href]"),
  ).find(
    (e) =>
      outside(e) &&
      e.pathname.toLowerCase().replace(/\/$/, "") ===
        "/" + handle.toLowerCase() + "/following",
  );
  if (!following) return;
  const followers = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("a[href]"),
  ).find(
    (e) =>
      outside(e) &&
      e.pathname.toLowerCase().replace(/\/$/, "") ===
        "/" + handle.toLowerCase() + "/followers",
  );
  const bio = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-testid="UserDescription"],[id$="-bio"],[data-profile-bio]',
    ),
  ).find(outside);
  if (bio) bio.setAttribute("data-x3-profile-bio", "");

  const primary = following.closest('[data-testid="primaryColumn"]');

  if (primary) {
    const metadata = primary.querySelector(
      '[data-testid="UserProfileHeader_Items"]',
    );

    if (metadata && outside(metadata)) {
      for (const element of metadata.querySelectorAll(
        '[data-testid="UserLocation"],[data-testid="UserJoinDate"]',
      )) {
        element.setAttribute("data-x3-profile-location", "");
      }

      if (metadata.querySelector("a[href]")) {
        metadata.setAttribute("data-x3-profile-links", "");
      }
    }
  }
  if (followers && following.parentElement === followers.parentElement)
    following.parentElement?.setAttribute("data-x3-profile-counts", "");
  for (const e of document.querySelectorAll<HTMLElement>(
    '[data-testid="UserJoinDate"],span',
  )) {
    if (!outside(e) || e.childElementCount) continue;
    if (/^(participa desde|joined)\s/i.test(e.textContent?.trim() ?? ""))
      e.setAttribute("data-x3-profile-joined", "");
  }
}

function reconcile(spaces: boolean) {
  if (document.documentElement.hasAttribute("data-x3-compact-profile")) {
    compactProfile();
  }
  for (const button of document.querySelectorAll<HTMLElement>(
    'button, [role="button"]',
  )) {
    if (button.closest("#x3-root,[data-x3-app]")) continue;

    const action = (button.textContent ?? "").trim();
    const row = button.parentElement;
    const label = Array.from(row?.children ?? [])
      .map((child) => child.textContent?.trim() ?? "")
      .find((value) => /^(traduzido do|translated from)/i.test(value));
    const showTranslation = /^(mostrar tradução|show translation)$/i.test(
      action,
    );
    if (
      !row ||
      (!showTranslation &&
        (!label || !/^(mostrar original|show original)$/i.test(action)))
    ) {
      button.removeAttribute("data-x3-language");
      row?.removeAttribute("data-x3-translation-row");
      continue;
    }
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const language = Object.keys(languages).find((key) =>
      normalize(label ?? "").includes(normalize(key)),
    );
    row.setAttribute("data-x3-translation-row", "");
    button.setAttribute(
      "data-x3-language",
      language ? languages[language]! : "🌐 UND",
    );
    button.setAttribute("aria-label", label ? action + " · " + label : action);
  }
  for (const element of document.querySelectorAll("[data-x3-space-surface]"))
    if (!spaces) element.removeAttribute("data-x3-space-surface");
  if (!spaces) return;
  for (const element of document.querySelectorAll(
    'header a,nav a,header button,[data-bottom-bar] a,[data-testid*="space" i]',
  )) {
    if (element.closest("article,#x3-root")) continue;
    const label = (
      element.getAttribute("aria-label") ??
      element.textContent ??
      ""
    ).trim();
    const href = element.getAttribute("href") ?? "";
    if (
      /^\/i\/spaces(?:\/|$)/i.test(href) ||
      /^(spaces|espaços|salas ao vivo|live spaces)$/i.test(label)
    )
      element.setAttribute("data-x3-space-surface", "");
  }
}

function read(key: string, fallback: number, min: number, max: number) {
  return normalizeAppearanceNumber(
    appearanceStorage.read(storageKey(key)),
    fallback,
    min,
    max,
  );
}

export function useAppearance(spaces: boolean) {
  const [size, setSize] = useState(() => read("x3:post-size", 15, 11, 24));
  const [compact, setCompact] = useState(() =>
    normalizeAppearanceFlag(
      appearanceStorage.read(storageKey("x3:compact-profile:v1")),
    ),
  );
  const [compactHashtags, setCompactHashtags] = useState(() =>
    normalizeAppearanceFlag(
      appearanceStorage.read(storageKey("x3:compact-hashtags:v1")),
    ),
  );

  const [leading, setLeading] = useState(() =>
    read("x3:post-leading", 1.4, 1, 2),
  );
  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    const run = () => {
      reconcile(spaces);
    };
    const unsubscribe = observeDom(
      run,
      true,
      'article,[role="article"],button,[role="button"],header,nav,[data-testid="UserDescription"],a[href$="/following"],span',
    );
    run();
    return () => {
      unsubscribe();
      style.remove();
    };
  }, [spaces]);
  useEffect(() => {
    document.documentElement.style.setProperty("--x3-post-size", size + "px");
    document.documentElement.style.setProperty(
      "--x3-post-leading",
      String(leading),
    );
    try {
      appearanceStorage.write(storageKey("x3:post-size"), String(size));
      appearanceStorage.write(storageKey("x3:post-leading"), String(leading));
    } catch {}
  }, [size, leading]);
  useEffect(() => {
    const root = document.documentElement;

    root.toggleAttribute("data-x3-compact-profile", compact);

    appearanceStorage.write(
      storageKey("x3:compact-profile:v1"),
      compact ? "1" : "0",
    );

    if (compact) compactProfile();

    return () => {
      root.removeAttribute("data-x3-compact-profile");
    };
  }, [compact]);
  useEffect(() => {
    appearanceStorage.write(
      storageKey("x3:compact-hashtags:v1"),
      compactHashtags ? "1" : "0",
    );
  }, [compactHashtags]);

  return {
    size,
    setSize,
    leading,
    setLeading,
    compact,
    setCompact,
    compactHashtags,
    setCompactHashtags,
  };
}

export function AppearanceControls({
  size,
  setSize,
  leading,
  setLeading,
  compact,
  setCompact,
  compactHashtags,
  setCompactHashtags,
}: ReturnType<typeof useAppearance>) {
  return (
    <div className="x3-card">
      <label className="x3-setting">
        <span>
          Hashtags compactas
          <small>Agrupar hashtags fora do texto</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={compactHashtags}
          onChange={(event) => setCompactHashtags(event.target.checked)}
        />
      </label>
      <label className="x3-setting">
        <span>
          Perfil compacto
          <small>Ocultar localização e data de entrada</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={compact}
          onChange={(event) => setCompact(event.target.checked)}
        />
      </label>
      <label>
        <span>
          Fonte dos posts <small>{size}px</small>
        </span>
        <input
          type="range"
          min={11}
          max={24}
          step={1}
          value={size}
          onChange={(event) => setSize(Number(event.target.value))}
        />
      </label>
      <label>
        <span>
          Altura da linha <small>{leading.toFixed(2)}</small>
        </span>
        <input
          type="range"
          min={1}
          max={2}
          step={0.05}
          value={leading}
          onChange={(event) => setLeading(Number(event.target.value))}
        />
      </label>
      <p className="text-[length:var(--x3-post-size)] leading-[var(--x3-post-leading)]">
        Prévia da tipografia da timeline. Ajuste o texto para uma leitura
        confortável.
      </p>
    </div>
  );
}
