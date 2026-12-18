# X3 Multichannel

## Distribution

- `main` is Stable.
- Any branch containing `x3`, case-insensitively, is
  an independent experimental distribution.
- `x3-releases` is reserved for the release registry.

Each channel has an independent userscript namespace,
installation URL and update URL.

Versions are allocated globally using a Git-backed
compare-and-swap registry. The branch name belongs
to the script identity, not the numeric updater version.

## Runtime

Only one X3 runtime claims each document.

Use the Channel Manager in Settings to select a
distribution, or open:

    https://x.com/home?x3-channel=main

    https://x.com/home?x3-channel=feat%2Fx3-dual-channel

Selection persists in sessionStorage.

Experimental channels isolate preferences, IndexedDB
databases and userscript storage. Stable preserves
the original storage names.

Actual X mutation coordination remains shared.

Experimental automatic Mosaico synchronization is
disabled by default.

## Installation

Install the compatible Stable distribution first.
Confirm the update in ScriptCat and reload the X tab.

Only then install experimental distributions.

Do not manually disable Stable to use an experimental
channel. Runtime selection handles coexistence.

The Channel Manager reports observed execution, not
a guaranteed inventory of installed userscripts.

## CLI

    x3 channels
    x3 channels local
    x3 channels info main
    x3 channels url feat/x3-dual-channel
    x3 channels open feat/x3-dual-channel
    x3 channels verify

The open command prints a navigation URL.

The url command prints the canonical installation URL,
which may not exist until the channel is published.

The verify command checks metadata identity, version,
SHA-256 integrity and artifact size.

## Publication

Preview builds never consume official versions.

    X3_RELEASE_BRANCH=main \
    X3_LOCAL_PREVIEW=1 \
    pnpm --filter @mosaico/x3 build

Official releases are handled by GitHub Actions.

Experimental publication remains blocked until the
compatible Stable distribution is present in the
release registry.

Do not use the legacy local publish command to
publish multichannel releases.

## Recovery

If an experimental channel is missing, the Stable
bootstrap offers a return-to-Stable action.

Deleted source branches retain their last published
distribution in the registry.

## Rollout checklist

1. Validate feature branch and open pull request.
2. Merge only after approval.
3. Publish and verify compatible Stable.
4. Confirm Stable update in ScriptCat.
5. Publish experimental distribution.
6. Install experimental distribution independently.
7. Verify simultaneous tabs, isolated settings,
   updates and recovery.
