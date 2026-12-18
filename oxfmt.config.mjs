import base from "@rodkisten/code-standards/oxfmt" with { type: "json" };

export default {
  ...base,
  printWidth: 80,
  singleQuote: false,
  ignorePatterns: [
    ...(base.ignorePatterns ?? []),
    "apps/x3/x3.user.js",
    "apps/x3/x3.meta.js",
    "apps/x3/src/generated.css",
    "apps/studio/dist-search/**",
  ],
};
