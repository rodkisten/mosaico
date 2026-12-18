import { useEffect, useState } from 'react';

const css = `
article :is(.text-body.whitespace-pre-wrap,[data-testid="tweetText"]) {
  font-size: var(--x3-post-size,15px)!important;
  line-height: var(--x3-post-leading,1.4)!important;
}
article .x-middot-group:has([id$="-author"]):has([id$="-time"]) {
  position:relative; display:block; padding-bottom:2px;
}
article .x-middot-group > div:has(>[id$="-author"]) {margin-bottom:0!important}
article [id$="-author"] {flex-direction:column;align-items:flex-start!important;gap:0!important;min-width:0}
article [id$="-author"] > span:first-child {flex-shrink:1!important}
article .x-middot-group > span:has(>[id$="-time"]) {position:absolute;inset-inline-end:0;bottom:0;font-size:12px}
article [id$="-time"] {font-size:12px!important}
article [id$="-author"] > span:last-child {max-width:100%;font-size:12px}
[data-x3-language] {font-size:11px!important;color:var(--x-fg-secondary);cursor:pointer}
[data-x3-translation-row] > :not([data-x3-language]) {display:none!important}
[data-x3-language] > * {display:none!important}
[data-x3-language]::after {content:attr(data-x3-language)}
[data-x3-space-surface] {display:none!important}
`;

const languages: Record<string, string> = {
  inglês: '🇺🇸 ENG',
  english: '🇺🇸 ENG',
  espanhol: '🇪🇸 SPA',
  spanish: '🇪🇸 SPA',
  francês: '🇫🇷 FRA',
  french: '🇫🇷 FRA',
  japonês: '🇯🇵 JPN',
  japanese: '🇯🇵 JPN',
  alemão: '🇩🇪 DEU',
  german: '🇩🇪 DEU',
  português: '🇧🇷 POR',
  portuguese: '🇧🇷 POR',
  italiano: '🇮🇹 ITA',
  italian: '🇮🇹 ITA',
  russo: '🇷🇺 RUS',
  russian: '🇷🇺 RUS',
};

function reconcile(spaces: boolean) {
  for (const button of document.querySelectorAll<HTMLElement>(
    'article button, article [role="button"]',
  )) {
    const action = (button.textContent ?? '').trim();
    const row = button.parentElement;
    const label = Array.from(row?.children ?? [])
      .map((child) => child.textContent?.trim() ?? '')
      .find((value) => /^(traduzido do|translated from)/i.test(value));
    if (!row || !label || !/^(mostrar original|show original)$/i.test(action)) {
      button.removeAttribute('data-x3-language');
      row?.removeAttribute('data-x3-translation-row');
      continue;
    }
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const language = Object.keys(languages).find((key) =>
      normalize(label).includes(normalize(key)),
    );
    row.setAttribute('data-x3-translation-row', '');
    button.setAttribute(
      'data-x3-language',
      language ? languages[language]! : /ingls/i.test(label) ? '🇺🇸 ENG' : '🌐 UND',
    );
    button.setAttribute('aria-label', action + ' · ' + label);
  }
  for (const element of document.querySelectorAll('[data-x3-space-surface]'))
    if (!spaces) element.removeAttribute('data-x3-space-surface');
  if (!spaces) return;
  for (const element of document.querySelectorAll(
    'header a,nav a,header button,[data-bottom-bar] a,[data-testid*="space" i]',
  )) {
    if (element.closest('article,#x3-root')) continue;
    const label = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim();
    const href = element.getAttribute('href') ?? '';
    if (
      /^\/i\/spaces(?:\/|$)/i.test(href) ||
      /^(spaces|espaços|salas ao vivo|live spaces)$/i.test(label)
    )
      element.setAttribute('data-x3-space-surface', '');
  }
}

function read(key: string, fallback: number, min: number, max: number) {
  try {
    const raw = localStorage.getItem(key);
    const value = raw === null ? fallback : Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  } catch {
    return fallback;
  }
}

export function useAppearance(spaces: boolean) {
  const [size, setSize] = useState(() => read('x3:post-size', 15, 11, 24));
  const [leading, setLeading] = useState(() => read('x3:post-leading', 1.4, 1, 2));
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    let frame = 0;
    const run = () => {
      frame = 0;
      reconcile(spaces);
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(run);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    run();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      style.remove();
    };
  }, [spaces]);
  useEffect(() => {
    document.documentElement.style.setProperty('--x3-post-size', size + 'px');
    document.documentElement.style.setProperty('--x3-post-leading', String(leading));
    try {
      localStorage.setItem('x3:post-size', String(size));
      localStorage.setItem('x3:post-leading', String(leading));
    } catch {}
  }, [size, leading]);
  return { size, setSize, leading, setLeading };
}

export function AppearanceControls({
  size,
  setSize,
  leading,
  setLeading,
}: ReturnType<typeof useAppearance>) {
  return (
    <div>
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
          onChange={(e) => setSize(Number(e.target.value))}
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
          onChange={(e) => setLeading(Number(e.target.value))}
        />
      </label>
      <p style={{ fontSize: size, lineHeight: leading }}>
        Prévia da tipografia da timeline. Ajuste o texto para uma leitura confortável.
      </p>
    </div>
  );
}
