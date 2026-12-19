import assert from "node:assert/strict";
import test from "node:test";

import { parseMarkdown, parseMarkdownDocument } from "../dist/index.js";

test("reads typed YAML, comments and block scalars without changing the body", () => {
  const header = [
    "\uFEFF---  ",
    'title: "Lab: A #2" # private note',
    "description: >-",
    "  Files from",
    "  the first run",
    "tags: [alpha, beta]",
    "run: {id: 12, complete: false}",
    "date: 2026-12-19",
    "---\t",
  ].join("\r\n");
  const body = "\r\n# Results\r\n\r\n---\r\n\r\n  Keep indentation.\r\n";
  assert.deepEqual(parseMarkdownDocument(header + "\r\n" + body), {
    metadata: {
      title: "Lab: A #2",
      description: "Files from the first run",
      tags: ["alpha", "beta"],
      run: { id: 12, complete: false },
      date: "2026-12-19",
    },
    body,
  });
});

test("recognizes a standalone closing fence at EOF and ignores indented dashes", () => {
  for (const closing of ["---", "..."]) {
    assert.deepEqual(parseMarkdownDocument("---\nnotes: |\n  ---\n" + closing), {
      metadata: { notes: "---\n" },
      body: "",
    });
  }
});

test("keeps Markdown intact unless it begins with a complete YAML mapping", () => {
  for (const body of [
    "",
    "Intro\n\n---\ntitle: Later\n---",
    "\n---\ntitle: Later\n---",
    "---\n\nKeep this paragraph.\n\n---\n\nNext.",
    "---\n# Heading\n---\nBody",
    "---\n- one\n- two\n---\nBody",
    "---\n---\ntitle: Later\n---\nBody",
    "---\ntitle: Missing end",
    "---\ntitle: Incomplete\n---not a fence\nBody",
    "---\ntitle: [broken\n---\nBody",
    "---\ntitle: A\ntitle: B\n---\nBody",
    "---\nloop: &loop [*loop]\n---\nBody",
  ]) {
    assert.deepEqual(parseMarkdownDocument(body), { metadata: null, body }, body);
  }
});

test("frontmatter is opt-in for documents, never stripped from Markdown fragments", () => {
  const source = "---\ntitle: Notes\n---\n\n**Body**";
  assert.match(parseMarkdown(source), /title: Notes/);
  assert.equal(parseMarkdown(parseMarkdownDocument(source).body), "<p><strong>Body</strong></p>\n");
});
