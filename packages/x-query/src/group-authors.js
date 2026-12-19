import { tokenize } from "./lexer.js";

export function groupAdjacentAuthors(source) {
  const tokens = tokenize(source);
  const isAuthor = (token) =>
    /^from:[a-z0-9_]{1,15}$/i.test(token?.value ?? "");
  const edits = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!isAuthor(tokens[i]) || /^(NOT|-)$/i.test(tokens[i - 1]?.value ?? ""))
      continue;
    let end = i;
    while (
      isAuthor(tokens[end + 1]) &&
      /^\s+$/.test(source.slice(tokens[end].end, tokens[end + 1].start))
    )
      end++;
    if (end > i) {
      edits.push({
        start: tokens[i].start,
        end: tokens[end].end,
        text:
          "(" +
          tokens
            .slice(i, end + 1)
            .map((token) => token.value)
            .join(" OR ") +
          ")",
      });
      i = end;
    }
  }
  for (const edit of edits.reverse()) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  return source;
}
