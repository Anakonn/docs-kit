# Release checks

## Verify a candidate

1. Set the same stable version in both manifests. Keep the workspace root private and the CLI dependency on core at `workspace:*`.
2. Use the pinned pnpm version and run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm run build`, `pnpm run quality` and `pnpm test`.
3. Run `pnpm run pack:all`. The [archive check](../scripts/pack.mjs) verifies the published file list, schemas, declarations, executable bit, shebang, template files, exact core dependency and SHA-512 integrity. Review `tmp/packages/manifest.json`.
4. Run `pnpm run smoke`. Only the two candidate packages come from a temporary, read-only loopback registry. The test starts a clean project for each package manager and exercises the installed CLI, including a real search.
5. Require all [CI](../.github/workflows/ci.yml) jobs on macOS arm64 and Linux x64 with Node 24 and 26. Linux tests disable external networking after installation. The Ubuntu Node 24 job stores both verified archives and their manifest together.

## Publish a stable version

Both package names were registered manually at `v0.1.0`. For subsequent releases, [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) authorizes `Anakonn/docs-kit`, workflow `publish.yml`, environment `npm` separately for each package. The GitHub environment accepts only tags matching `v*`. The publisher can publish directly without a registry token or separate dist-tag management permission.

Update the package READMEs, installation examples and changelog alongside the manifests. Push the candidate to `main` and confirm that Verify passed on that commit. From a clean checkout of the approved commit, push one new annotated tag.

```sh
git fetch origin main --tags
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" || exit 1
version=$(node -p "require('./packages/cli/package.json').version")
git tag -a "v$version" -m "Docs Kit $version" HEAD &&
  git push origin "refs/tags/v$version"
```

The [tag workflow](../.github/workflows/publish.yml) requires a new `vX.Y.Z` tag on a commit reachable from `main` and an exact match with both manifests. It excludes the initial `v0.1.0` tag. Branch pushes run verification only.

1. The tag runs the full verification matrix and saves the tested archives.
2. Only the publish job receives `id-token: write`. It checks both archives and the manifest before using npm OIDC to publish core, then the CLI. It checks each registry digest and waits for SLSA provenance metadata before continuing.
3. A separate read-only job installs the CLI in a fresh project from the public registry. It compares both installed versions and lockfile integrity values with the tested archives and runs the offline CLI checks.

Confirm both versions and their provenance on npm. Keep the workflow run URL, tag, commit and SHA-512 values with the release record.

## Resume a partial release

Registry metadata, provenance and dependency resolution can appear at different times. The workflow retries reads and installation for up to eight minutes per check. It only attempts to publish a package when the registry returns HTTP 404 for that version.

If a run fails, inspect its logs and both package versions on npm. After a transient failure, rerun the failed jobs on the same tag with the original artifacts. A published version must match the tested package name, version and integrity and have provenance metadata before the workflow proceeds. Stop on any difference. If the archives need changes, release both packages under a new version and tag.
