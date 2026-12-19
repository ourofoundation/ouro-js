import { load } from "js-yaml";

export type MarkdownDocument = {
  metadata: Record<string, unknown> | null;
  body: string;
};

/**
 * Split a complete Markdown file before rendering its body with parseMarkdown.
 * Only a leading, fenced YAML mapping counts. Ordinary thematic breaks,
 * incomplete headers and invalid YAML must survive import as Markdown.
 */
export function parseMarkdownDocument(markdown: string): MarkdownDocument {
  const body = markdown.replace(/^\uFEFF/, "");
  const original = { metadata: null, body };
  const opening = /^---[ \t]*\r?\n/.exec(body);
  if (!opening) return original;

  const rest = body.slice(opening[0].length);
  const closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest);
  if (!closing) return original;

  try {
    // Metadata is rendered as a tree. Reject cyclic or expanding alias graphs.
    const metadata = load(rest.slice(0, closing.index), { maxAliases: 0 });
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      return original;
    }
    return {
      metadata: metadata as Record<string, unknown>,
      body: rest.slice(closing.index + closing[0].length),
    };
  } catch {
    return original;
  }
}
