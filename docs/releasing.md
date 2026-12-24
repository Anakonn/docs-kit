# Release checks

## Choose a verification run

Branch pushes and pull requests run [Verify](../.github/workflows/ci.yml) on Linux x64 with Node 24 and 26. A newer commit supersedes an unfinished check for the same branch or pull request.

To check Apple Silicon before a release, run **Verify** manually and select the macOS option. This runs only macOS arm64 with Node 24 and 26. Leaving the option off runs Linux. Manual checks are independent of pushes and do not publish packages.

The release workflow requests both operating systems. Only the Linux Node 24 release job uploads the four archives and manifest for publication.

## Verify a candidate

1. Set the same stable version in all four manifests. Keep the workspace root private and consumer dependencies on core at `workspace:*`.
2. Use the pinned pnpm version and run `pnpm install --frozen-lockfile --ignore-scripts --strict-peer-dependencies`, `pnpm run build`, `pnpm run quality` and `pnpm test`.
3. Run `pnpm run pack:all`. The [archive check](../scripts/pack.mjs) verifies the published file list, schemas, declarations, executable bit, shebang, template files, exact core dependency and SHA-512 integrity. Review `artifacts/packages/v<version>/manifest.json`. The release workflow downloads the tested candidate for this tag. It never repacks a missing candidate. Local smoke checks can prepare a missing manifest when CI is unset.
4. Run `pnpm run smoke`. Only the candidate packages come from a temporary, read-only loopback registry. Each manager installs the CLI alone, the Astro adapter alone, a standalone site and a mixed site in separate projects. npm and pnpm reject peer conflicts without relying on workspace overrides. Check the adapter import and verify actual Pagefind searches in all three rendering scenarios.
5. Confirm the Linux checks passed on the candidate commit. Linux tests disable external networking after installation. The release tag runs all four platform and Node combinations before publication.

## Publish a stable version

Core and CLI were registered manually at `v0.1.0`. Astro and GitHub were registered at `v0.2.0`. For subsequent releases, [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) authorizes `Anakonn/docs-kit`, workflow `publish.yml`, environment `npm` separately for each package. The GitHub environment accepts only tags matching `v*`. The publisher can publish directly without a registry token or separate dist-tag management permission.

Update the package READMEs, installation examples and changelog alongside the manifests. Push the candidate to `main` and confirm that Verify passed on that commit. From a clean checkout of the approved commit, push one new annotated tag.

```sh
git fetch origin main --tags
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" || exit 1
version=$(node -p "require('./packages/cli/package.json').version")
git tag -a "v$version" -m "Docs Kit $version" HEAD &&
  git push origin "refs/tags/v$version"
```

The [tag workflow](../.github/workflows/publish.yml) requires a new `vX.Y.Z` tag on a commit reachable from `main` and an exact match with all four manifests. It excludes the initial `v0.1.0` tag. Branch pushes run verification only.

1. The tag runs the full verification matrix and saves the tested archives.
2. Only the publish job receives `id-token: write`. It checks all archives and the manifest before using npm OIDC to publish Core, CLI, Astro and GitHub in order. It checks each registry digest and waits for SLSA provenance metadata before continuing.
3. A separate read-only job installs all four consumer combinations from the public registry. It compares installed versions and lockfile integrity values with the tested archives and runs offline CLI, adapter and site checks.

Confirm all versions and their provenance on npm. Keep the workflow run URL, tag, commit and SHA-512 values with the release record.

## One-time name registration for 0.2.0

The tag workflow checks all four archives and publishes and installs Core and CLI. For the two new names, download the same run's `docs-kit-packages` artifact to `artifacts/packages/v<version>/`. Verify the file names, archive contents, SHA-512 values, npm account and organization ownership. An authorized maintainer publishes the tested Astro and GitHub tarballs directly with `npm publish <archive> --ignore-scripts --access public`. Do not rebuild or claim automated provenance for either bootstrap publication.

Run `node scripts/smoke.mjs npm all --public` against that manifest. Confirm all registry digests. Register the two additional trusted publishers for the same workflow and environment. Validate each with a new approved patch tag within the [npm activation window](https://docs.npmjs.com/trusted-publishers/). That tag must exercise all four OIDC publications and the public installation matrix.

## Resume a partial release

Registry metadata, provenance and dependency resolution can appear at different times. The workflow retries reads and installation for up to eight minutes per check. It only attempts to publish a package when the registry returns HTTP 404 for that version.

If a run fails, inspect its logs and all package versions on npm. After a transient failure, rerun the failed jobs on the same tag with the original artifacts. A published version must match the tested package name, version and integrity and have provenance metadata before the workflow proceeds. Stop on any difference. If the archives need changes, release all packages under a new version and tag.
