# Content contract v1

The [Ledger example](../examples/ledger) includes an internal guide in Korean and public guides in English and Korean. Each target has its own source tree and search index.

## Repository configuration

Use strict UTF-8 JSON in `docs-kit.config.json`. The [config schema](../packages/core/schemas/config-v1.schema.json) also ships as `@anakonn/docs-core/config.schema.json`. Unknown and duplicate keys fail. Set `schemaVersion` to 1, choose a lowercase service ID beginning with a letter and declare at least one audience.

```json
{
  "schemaVersion": 1,
  "service": "ledger",
  "internal": {
    "locale": "ko",
    "allowedLinks": ["https://example.org/reference"],
    "repositoryFiles": ["README.md"]
  },
  "public": { "defaultLocale": "en", "locales": ["en", "ko"] }
}
```

The internal root is `docs/internal/`. The public roots are `docs/public/en/` and `docs/public/ko/`. A locale has two or three lowercase letters and an optional hyphen followed by two uppercase region letters, as in `pt-BR`. Public locales must be unique and include the default. An untranslated page stays absent from that locale.

`allowedLinks` holds exact HTTPS destinations for menu items and MDX navigation components. Credentials, query strings and fragments are excluded. `internal.repositoryFiles` accepts `README.md` and `wrangler.jsonc`. The CLI checks their existence and displays the filename and optional fragment as text. Both lists default to empty. Public content cannot link to repository files or to another target.

## Menu

Each source root needs a `_service.yaml` and one published `index.md` or `index.mdx`.

```yaml
name: Ledger
alias: Ledger
icon: book
description: Manage payment records.
groups:
  - { id: guides, label: Guides, order: 10 }
links:
  - group: guides
    label: Reference
    description: Check the API.
    url: https://example.org/reference
    order: 90
```

The example link requires the matching allowlist above. Omit `links` to use only local pages. `tagline` defaults to `description`. Use one-line display strings of up to 512 characters. Icon choices are `key`, `book`, `database`, `cloud`, `sync`, `code`, `webhook`, `shield` and `layers`.

Use 1–20 groups with unique names and IDs. Group and service IDs use lowercase letters, digits and single hyphens between words. Links have a unique URL and reference a declared group. The limit is 20. Groups sort by order then ID. Within each group, entries sort by order then slug or external URL using UTF-8 byte ordering. Selection removes empty groups. Previous and next links follow local pages only.

## Pages

```markdown
---
title: Request a refund
description: Find a payment and request a return.
sidebar:
  group: guides
  label: Refunds
  order: 20
tags: [payments, refunds]
draft: true
---

## Choose a payment

Open your receipt and select the payment.
```

- Use one YAML mapping starting on the first line. Duplicate keys, aliases, anchors, explicit tags and unknown fields fail validation. Every page needs a known `sidebar.group` and a nonempty body.
- The title is limited to 255 characters. An initial H1 can supply a missing title. The renderer removes this heading so that the page has one H1. Write new sections with `##`.
- Defaults are the title for description and sidebar label, 100 for order, `[]` for tags and `false` for draft. The generator sets `draft: true` on new pages. Order is an integer between −2147483647 and 2147483647. Tags must be unique, single-line and trimmed. Legacy `visibility` and `locale` must agree with the selected target.
- Save BOM-free UTF-8. File and directory stems use lowercase alphanumerics with single hyphens between words. Use `.md` or `.mdx`. Repository-relative paths are limited to 255 characters. Removing a suffix and trailing `index` gives the slug. Two files resolving to one route will fail, including drafts.
- A target supports 100 documents including drafts. Each source file is limited to 256 KiB and all sources including the menu to 4 MiB.
- Use inline relative links such as `[Guide](guides/refund.mdx#eligibility)`. Cross-target, absolute filesystem, encoded, query and backslash paths and symbolic links are forbidden. Published pages cannot link to drafts. Use HTTPS for external body links. The checker never requests them.

## Files

Place images and PDF attachments under the target's `assets/`. Use descriptive alt text with local PNG, JPEG, GIF or WebP images. Use a regular link for a PDF. The checker tests extensions, file signatures, references and size limits. Remote images and SVGs are unsupported.

```markdown
![Refund review](../assets/review.png)

[Download the receipt](../assets/receipt.pdf)
```

Limits per target are 100 distinct referenced paths, 40 MiB total, 5 MiB per image and 20 MiB per PDF. A draft-only reference is checked and excluded from published output. A shared file stays in the output until its last published reference disappears. Content hashes are checked again before staging.

## Restricted MDX

Use a static named import from `@astrojs/starlight/components`. See the [full gallery](../fixtures/components.mdx). The checker and the renderer both inspect the syntax tree. Values are nonempty quoted strings. Expressions, exports, aliases, other modules, raw HTML, spreads, handlers, repeated attributes and extra attributes are rejected.

| Component                               | Required        | Optional          |
| --------------------------------------- | --------------- | ----------------- |
| `Steps`, `Tabs`, `CardGrid`, `FileTree` | —               | —                 |
| `TabItem`                               | `label`         | `icon`            |
| `Aside`                                 | —               | `type`, `title`   |
| `Badge`                                 | `text`          | `variant`, `size` |
| `Icon`                                  | `name`          | `label`           |
| `Code`                                  | `code`, `lang`  | `title`           |
| `Card`                                  | `title`         | `icon`            |
| `LinkButton`                            | `href`          | `variant`, `icon` |
| `LinkCard`                              | `title`, `href` | `description`     |

`Tabs` needs at least one direct `TabItem` and accepts no other children. `TabItem` belongs only under `Tabs`. An `href` is either a valid heading on this page or an exact allowed URL. Option names, icon identifiers, variants and code languages use lowercase letters, digits and hyphens.

[Command reference](cli.md) · [In-memory API](../packages/core/README.md)
