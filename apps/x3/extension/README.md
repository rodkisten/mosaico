# X3 Extension

Dependency-free Node.js ESM extension for X3.

## Entrypoint

    node apps/x3/extension/index.mjs --help

The entrypoint supports direct execution and can also
be imported as an ESM module.

## Process contract

- Arguments: standard process argv.
- Output: stdout.
- Diagnostics: stderr.
- Success: exit code 0.
- Failure: exit code 1.
- Machine-readable output: --json.
- Command discovery: --describe.

The describe command is extension-owned metadata.
It is not an Orb-specific registration manifest.

## Commands

    x3 channels
    x3 channels local
    x3 channels verify
    x3 info main
    x3 url feat/x3-dual-channel
    x3 open feat/x3-dual-channel

The open command prints a URL without launching a browser.

The url command resolves a canonical installation URL.
It does not guarantee that a release has been published.

## Orb integration

The extension uses a single executable entrypoint:

    apps/x3/extension/index.mjs

Register that entrypoint using the existing Orb
extension mechanism.

No shell dispatcher, global package installation,
additional Rust binary or build step is required.

The actual registration must follow the installed
Orb extension contract.

## Publication safety

This extension does not allocate versions, publish
releases, install userscripts or modify Git branches.

Official publication remains controlled by the
existing X3 release workflow.

## Native Orb registration

    orb plugins link --trust apps/x3/extension
    orb plugins doctor
    orb x3 --help

## Lifecycle

    orb x3 install feat/x3-dual-channel
    orb x3 update feat/x3-dual-channel
    orb x3 play feat/x3-dual-channel
    orb x3 reload
    orb x3 status

Installation verifies the published artifact and returns
its URL. ScriptCat confirmation remains manual.

Update reports the published version. It does not
claim to know the installed version.

Play uses a detached temporary worktree at the
locally available origin ref. It does not switch
the primary checkout or publish releases.

Reload and status execute the ESM runtime inspector
directly inside the orbrowser-prisma container.

The inspector connects to the existing local CDP
endpoint and checks mounted userscripts, channel
identity and quick-add button geometry.

No external x3-runtime shell helper is required.
