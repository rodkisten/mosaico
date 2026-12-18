export type TermType =
  | "hashtag"
  | "keyword"
  | "phrase"
  | "media"
  | "author"
  | "raw";

export interface Term {
  id: string;
  kind: "term";
  type: TermType;
  value: string;
  not: boolean;
}

export interface Group {
  id: string;
  kind: "group";
  op: "AND" | "OR";
  children: Node[];
  not?: boolean;
  tagTray?: boolean;
}

export type Node = Term | Group;

export interface Token {
  value: string;
  start: number;
  end: number;
}

export interface LocalRule {
  kind: "links" | "linksre" | "textre";
  pattern: string;
}

export type SearchFields = Record<string, string>;

export function tokenize(input: string): Token[];
export function parseQueryBlocks(input: string): Group;
export function parseNativeQuery(query: string): SearchFields;
export function importNativeSearch(query: string): {
  fields: SearchFields;
  blocks: Group;
  warning: string;
};
export function compileBlockTree(root: Node): string;
export function serializeNative(
  node: Node,
  parent?: Group["op"],
  inverted?: boolean,
): string;
export function compileBlockTerm(block: Term): string;
export function newBlock(type?: TermType, value?: string): Term;
export function newBlockGroup(op?: Group["op"], children?: Node[]): Group;
export function emptyBlockTree(): Group;
export function copyFields(value?: unknown): SearchFields;
export function normalizeBlockTree(source: unknown): Group;
export function blockStats(root: Node): number;
export function depthOfNode(root: Node, id: string, depth?: number): number;
export function findBlockNode(
  root: Node,
  id: string,
  parent?: Group | null,
): {
  node: Node;
  parent: Group | null;
} | null;
export function parseLocalDirectives(source: string): {
  native: string;
  local: LocalRule[];
};
export function escapeRegex(text: string): string;
export function compileQuery(
  source: SearchFields,
  blocks?: Group | null,
): string;
export const QueryEngine: {
  normalized(query: string): string;
};

export interface Diagnostic {
  start: number;
  end: number;
  severity: "error" | "warning";
  message: string;
  suggestion: string;
}
export function diagnosticSpans(query: string): Diagnostic[];
