export type Target = { audience: 'internal'; locale: string } | { audience: 'public'; locale: string };

export type Input = {
  service: string;
  target: Target;
  files: ReadonlyMap<string, Uint8Array>;
  policy: {
    allowedLinks: readonly string[];
    repositoryFiles: readonly string[];
  };
};

export type Diagnostic = {
  ruleId: string;
  severity: 'error' | 'warning';
  message: string;
  location?: { path: string; line: number; column: number };
};

export type Document = {
  path: string;
  slug: string;
  format: 'md' | 'mdx';
  title: string;
  description: string;
  sidebar: { group: string; label: string; order: number };
  tags: readonly string[];
  draft: boolean;
  body: string;
  assets: readonly string[];
};

export type Service = {
  name: string;
  alias: string;
  icon: string;
  tagline: string;
  description: string;
  groups: readonly { id: string; label: string; order: number }[];
  links: readonly {
    group: string;
    label: string;
    description: string;
    url: string;
    order: number;
  }[];
};

export type Snapshot = {
  target: Target;
  service: string;
  metadata: Service;
  documents: readonly Document[];
  assets: readonly { path: string; sha256: string; bytes: number; mediaType: string }[];
};

export type Result =
  | { ok: true; snapshot: Snapshot; diagnostics: readonly Diagnostic[] }
  | { ok: false; diagnostics: readonly Diagnostic[] };
