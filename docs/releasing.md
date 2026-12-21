# Release checks

## Verify a candidate

1. Set the same stable version in both manifests. Keep the workspace root private and the CLI dependency on core at `workspace:*`.
2. Use the pinned pnpm version and run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm run build`, `pnpm run quality` and `pnpm test`.
3. Run `pnpm run pack:all`. The [archive check](../scripts/pack.mjs) verifies the published file list, schemas, declarations, executable bit, shebang, template files, exact core dependency and SHA-512 integrity. Review `tmp/packages/manifest.json`.
4. Run `pnpm run smoke`. Only the two candidate packages come from a temporary, read-only loopback registry. The test starts a clean project for each package manager and exercises the installed CLI, including a real search.
5. Require all [CI](../.github/workflows/ci.yml) jobs on macOS arm64 and Linux x64 with Node 24 and 26. Linux tests disable external networking after installation. The Ubuntu Node 24 job stores both verified archives and their manifest together.

## Initial registration

The first registration is manual. Confirm npm organization permissions and package ownership separately. Check that the approved commit is on `main`, the tag is `v0.1.0` and both archive versions agree. Publish the exact verified core archive with `npm publish ./anakonn-docs-core-0.1.0.tgz --access public --ignore-scripts`. Verify `npm view @anakonn/docs-core@0.1.0 dist.integrity` against the manifest before doing the same for the CLI. Test an anonymous install in a clean project. Record the release evidence before announcing availability.

## Later versions

Configure a trusted publisher on **each** package for `Anakonn/docs-kit`, `publish.yml` and the `npm` environment when ready for the next release. Verify both registrations with a successful publish within the initial activation period. Keep registry write tokens out of the repository and workflow secrets.

The [tag workflow](../.github/workflows/publish.yml) excludes `v0.1.0`. A new stable version tag must point to a commit on `main` and match both manifests. Only the publish job receives an OIDC identity. It checks the archives, publishes core first and checks integrity and provenance before continuing. A separate read-only job installs the public CLI and exercises it offline.

If one package already exists, compare its exact integrity before resuming. Stop on any difference. Published archives are immutable. Use a new version for both packages if their content needs to change.
