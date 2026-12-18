import test from "node:test";
import assert from "node:assert/strict";
import { profileHandle, profileListsPath } from "../src/profile-resolver.ts";

function root(entries = {}) {
  return {
    location: { origin: "https://x.com" },
    querySelectorAll(selector) {
      return (entries[selector] || []).map(
        (path) => new URL(path, "https://x.com"),
      );
    },
  };
}

const cases = [
  ["legacy", 'a[data-testid="AppTabBar_Profile_Link"]', "/Example", "Example"],
  ["Portuguese", 'nav a[aria-label="Perfil"]', "/Example", "Example"],
  ["English", 'nav a[aria-label="Profile"]', "/Example", "Example"],
  [
    "external",
    'nav a[aria-label="Profile"]',
    "https://example.com/user",
    undefined,
  ],
  ["nested", 'nav a[aria-label="Profile"]', "/Example/lists", undefined],
];

for (const [name, selector, path, expected] of cases) {
  test("profile resolver: " + name, () => {
    assert.equal(profileHandle(root({ [selector]: [path] })), expected);
  });
}

test("rejects ambiguous profiles", () => {
  assert.equal(
    profileHandle(
      root({
        'nav a[aria-label="Profile"]': ["/First", "/Second"],
      }),
    ),
    undefined,
  );
});

test("native lists navigation and fallback", () => {
  assert.equal(
    profileListsPath(
      root({
        'nav a[aria-label="Perfil"]': ["/Example"],
      }),
    ),
    "/Example/lists",
  );

  assert.equal(profileListsPath(root()), "/i/lists");
});
