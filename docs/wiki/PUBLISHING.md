# Native GitHub Wiki publishing

**The GitHub Wiki tab is separate from the main Git repository.** Merging documentation into `main` does not publish to the native Wiki. The scripts/publish-stevora-wikis.sh tool is a Mac-friendly authenticated publishing procedure; it requires repository access and does not store tokens.

## GitHub Wiki feature snapshot — 2026-12-06

| Repository | Enabled |
| --- | --- |
| stevora-home-assistant-apps | Yes |
| Ha_android | Yes |
| stevora-ios-private | No |
| HA_iOS | No |
| stevora-memory-sync | No |

## Publish from your Mac

1. Authenticate GitHub CLI with repository access (`gh auth status`); install git and python3 if absent.
2. Obtain the current main checkout of `stefan1318/stevora-home-assistant-apps`.
3. Run `bash scripts/publish-stevora-wikis.sh --dry-run` to review available Wiki changes.
4. Run `bash scripts/publish-stevora-wikis.sh --enable-wikis` to activate disabled Wikis when allowed and push their pages.
5. If cloning a Wiki fails, open its GitHub Wiki tab, create the initial Home page in the web interface, and rerun the command. GitHub may require that initial manual setup.
6. Verify all five `https://github.com/stefan1318/<repo>/wiki` pages, including private-repository permissions.

## Safety and limitations

The script copies the current `docs/wiki/*.md` source from each repository's `main`, converts intra-repository relative links to valid GitHub links, and preserves unrelated Wiki pages. It never writes product source files or touches running systems, but it does commit to each Wiki repository and may enable a disabled Wiki feature if requested. GitHub plan or repository permissions can prevent enabling the Wiki, particularly in private repositories. Never treat a failed clone or push as successful publication.

**This file documents a procedure; it is not evidence that native Wiki publishing has occurred.**