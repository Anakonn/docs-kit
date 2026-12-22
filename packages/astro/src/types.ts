import type { Input, Snapshot, Service } from '@anakonn/docs-core';
import type { Identity, Pin } from '@anakonn/docs-core/integration';

export type SourceConfig = Identity & {
  basePath: string;
  homePath?: string;
  overrides?: Record<string, string>;
  allowedLinks?: string[];
  repositoryFiles?: string[];
};
type PageBlock = { type: 'page'; path: string; label?: string };
export type Block =
  | PageBlock
  | { type: 'local'; directory?: string }
  | { type: 'source'; source: string }
  | { type: 'group'; source: string; group: string };
export type SiteConfig = {
  schemaVersion: 1;
  product: string;
  audience: 'internal';
  locale: string;
  sources: SourceConfig[];
  hidden?: { source: string; slug: string }[];
  navigation?:
    | { mode: 'automatic' }
    | { mode: 'manual'; items: PageBlock[] }
    | { mode: 'hybrid'; items: Block[] };
};
export type LocalPage = {
  file: string;
  route: string;
  title: string;
  label?: string;
  description?: string;
  order?: number;
  draft?: boolean;
  searchable?: boolean;
};
export type LocalSite = {
  files: ReadonlyMap<string, Uint8Array>;
  pages: readonly LocalPage[];
  // Public filenames mapped to the local pages using each document-only asset.
  owners?: Readonly<Record<string, readonly string[]>>;
  reserved?: readonly string[];
  extraRoutes?: readonly string[];
};
export type Page = {
  source: string;
  slug: string;
  route: string;
  file: string;
  title: string;
  label: string;
  description: string;
  order: number;
  group: string;
  tags: readonly string[];
  searchable: boolean;
  home: boolean;
};
export type NavItem = {
  label: string;
  href: string;
  external: boolean;
  source: string;
  group: string;
  order: number;
  key: string;
};
export type NavSection = { source: string; group: string; label: string; items: NavItem[] };
export type Catalog = {
  services: (Service & { id: string; home?: string })[];
  pages: Page[];
  navigation: NavSection[];
};
export type RenderSource = {
  pin: Pin;
  snapshot: Snapshot;
  policy: Input['policy'];
  routes: Record<string, string>;
};
export type SitePlan = {
  config: SiteConfig;
  catalog: Catalog;
  sources: RenderSource[];
  files: Map<string, Uint8Array>;
  attachments: Map<string, string>;
  excluded: string[];
  extraRoutes: readonly string[];
  counts: { drafts: number; hidden: number };
};
export type Stage = { root: string; catalog: Catalog; routes: string[] };
export type Workspace = { root: string };
export type BuildOutput = {
  root: string;
  search?: (term: string) => Promise<readonly string[]>;
  queries?: Readonly<Record<string, readonly string[]>>;
};
export type Receipt = {
  pages: number;
  indexed: number;
  assets: number;
  drafts: number;
  hidden: number;
  files: number;
  digest: string;
  catalogDigest: string;
  assetDigest: string;
};
