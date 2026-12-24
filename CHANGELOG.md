# Changelog

## 0.3.4

- Handle a listener releasing its lock while `dev stop` or `preview stop` checks for shutdown. A partial lock still prevents a premature success.
- Keep the rendered site in `.generated/docs-kit/` and server control records and locks in `.runtime/docs-kit/`. Stop servers with the previous CLI before upgrading, add both roots to your ignore files, then run `docs-kit build` again.
- Keep preview and authoring servers usable when `.wtmp/` is removed. Release the port if a server loses its control record.
- Put release tarballs and their manifest in `artifacts/packages/v<version>/` and verify the original release files in CI.

## 0.3.3 (unpublished)

- Release checks caught a race during server shutdown. Use 0.3.4 for the workspace changes.

## 0.3.2

- Use MDX 8.1.6 with Starlight 0.43 so new CLI and site installations satisfy the Markdown processor's peer requirements without workspace overrides.
- Check the CLI and Astro adapter separately in fresh projects. Enforce strict peer dependency checks with npm and pnpm before publishing.

## 0.3.1

- Store CLI builds, previews and server state under `.wtmp/docs-kit/`. Add `/.wtmp/` to the repository's `.gitignore` and rebuild after upgrading.
- Prevent local workspace files from entering site output through directory scans or file maps.
- Verify the installed CLI workspace with npm, pnpm and Bun.

## 0.3.0

- Read public service trees at a single revision for the languages selected by the site.
- Build separate Starlight sites per locale with shared categories, localized navigation, published translation links and independent Pagefind indexes.
- Check language boundaries, private source markers, localized assets and document links before publication. The internal site configuration still requires one locale.

## 0.2.1

- Reject leftover Pagefind files when the site has no searchable pages. Exercise this case in an installed Starlight project.
- Cover Git LFS pointers with matching Git metadata and document exact-version installation for the two site packages.
- Publish all four packages through the verified tag workflow.

## 0.2.0

- Add an optional GitHub reader with pinned commits, repository checks and bounded file selection.
- Add a Starlight site adapter for local and mixed handbooks with one internal locale. Verify the generated pages, navigation, links, assets and Pagefind routes before deployment.
- Share author configuration and reference resolution with the existing CLI. Standalone CLI URLs, local previews and draft handling remain compatible.
- Exercise all four release archives in isolated npm, pnpm and Bun projects.

## 0.1.1

- Publish both packages from a stable GitHub tag with npm Trusted Publishing and provenance. Verify the installed packages against the tested archives.
- Document installation from the public registry, release checks and recovery after a partial publish. The CLI and library APIs are unchanged.

## 0.1.0

- Introduced the ESM validation library and CLI, with versioned configuration and JSON result schemas.
- Added independent internal and public locales, service menus, drafts, Markdown, twelve restricted MDX components and local image and PDF references.
- Added local authoring with live error recovery and a static Starlight preview that indexes published pages and tags with Pagefind.
- Included English and Korean templates, GitHub annotations and installation checks for npm, pnpm and Bun.
