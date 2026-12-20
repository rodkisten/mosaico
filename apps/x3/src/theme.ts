function channels(color: string): number[] {
  const match = color.match(/^rgba?\(([^)]+)\)$/i);
  return match ? (match[1].match(/\d+(?:\.\d+)?/g)?.map(Number) ?? []) : [];
}
function opaque(color: string) {
  const values = channels(color);
  return values.length >= 3 && (values.length !== 4 || values[3] > 0);
}
export function resolveX3Theme(
  body: string,
  page: string,
  foreground: string,
  prefersDark: boolean,
) {
  const background = opaque(body) ? body : opaque(page) ? page : "";
  const rgb = channels(background);
  const light = background
    ? rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 145
    : !prefersDark;
  return {
    mode: light ? "light" : "dark",
    background: background || (light ? "#fff" : "#000"),
    foreground: background ? foreground : light ? "#0f1419" : "#e7e9ea",
  };
}
