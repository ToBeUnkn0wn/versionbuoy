# VersionBuoy

[Open the release tracker](https://versionbuoy.pages.dev/) · [Try the CLI](#command-line) · [Run locally](#development)

Follow releases from GitHub, npm and PyPI in one place. Save the version you last reviewed, check again after the weekend and copy a Markdown update for your team. Everything runs in your browser or terminal.

![The release tracker showing three pending updates across GitHub, npm and PyPI](versionbuoy/public/preview.jpg)

## A weekly release review

1. Paste a public GitHub repository URL or select npm or PyPI and enter a package name. For a monorepo, use **Advanced** to set a tag prefix. Try `v` for `vitejs/vite`.
2. If you have a `package.json`, use **Import** and choose the public package names to check. Local paths, URL dependencies and unsupported ranges are skipped. Keep private names deselected.
3. Open a row and choose **Mark reviewed** after reading the release. Use **Updates** to focus on the rest.
4. Come back later. On opening a saved list the browser refreshes projects checked over six hours ago. Use **Refresh all** for an immediate check.
5. Select **Export** to copy a digest of the visible results. Use **Backup** to save a portable JSON watchlist.

## Command line

Use Node 24 or newer. After `npm ci`, give the CLI a watchlist exported through Backup. Try it with the included public example.

```sh
node versionbuoy/cli.mjs versionbuoy/lib/examples.json --updates
node versionbuoy/cli.mjs watchlist.json --json > checked.json
node versionbuoy/cli.mjs watchlist.json --updates --check
```

The CLI preserves your input. `--updates` filters pending reviews, `--json` returns a restorable array and `--check` returns status 2 for a pending review. Any registry failure returns 1 and writes a message to standard error. Keep the original backup until you know every check succeeded. Rerunning the command does not mark anything reviewed.

## What a check means

- GitHub returns up to 25 recent releases. The tag prefix and prerelease filters are applied to those entries. Six matching releases are retained.
- npm follows the latest distribution tag. **Out of range** compares that tag with the declared range in a manifest. It cannot tell which version is in a lockfile. npm's compact response omits publication dates.
- PyPI uses the current project version. npm and PyPI retain up to six versions observed by this browser.
- The sample list shows a saved snapshot with example review decisions. Using the list refreshes the selected projects.
- A local list holds up to 60 projects. Anonymous request limits and network failures can delay checks. Failed checks retain the previous successful results.
- There is no background service, account, analytics script or push notification. The hosting provider serves static files. Lookups go directly from the browser to the public registries with the project name. Backups contain names, versions, review state and release text. Keep them private when appropriate.

## Development

```sh
npm ci
npm test
npm run typecheck
npm run dev
```

`npm run dev` builds and serves the local site at port 4173. Run it again to rebuild. `npm run build` produces `deploy/versionbuoy/public`. Copy that directory to a static host. To use a different canonical domain, update `base` in `scripts/build.mjs`. The client needs connections to the three registries in `versionbuoy/product.json`.

Tests cover registry responses and failures, version ranges, backup validation and the browser flow from tracking to review, reload and refresh. They run without calling the registries.

## Credits

MIT. See [third-party notices](THIRD_PARTY_NOTICES.txt) and the font licenses under `versionbuoy/public/fonts`. Brand icons from [Simple Icons](https://simpleicons.org/) identify the services and packages. The lighthouse backdrop is an original AI-generated illustration.