---
name: rspress-docs-review
description: Use when a user wants to compare rendered documentation before and after edits, review Rspress or MDX changes visually, or give feedback on individual proposals.
---

# Review documentation changes

Show each edit where readers will encounter it. Group edits by decision. A single fix may span several translations, while two edits on one page may need separate decisions.

Keep the baseline and the user's pending edits intact. Run both versions locally using the project's dev or preview commands. Verify both sides open at the relevant passages, then share one comparison link.

Design the comparison around what changed. For a moved tip, show the surrounding headings. For a link fix, show the actual destinations. For a subtle code change, highlight the exact difference.

Let the reviewer switch between proposals, accept an edit, keep the original, or leave it undecided. Preserve notes as they navigate and let them copy all decisions and notes into the conversation.

Adapt the [small HTML example](assets/review.html) freely. To try it, copy it to a scratch directory, set `sites` and `changes`, and serve it on localhost. This example keeps feedback in memory until the page reloads.

Apply only accepted edits. Use notes to revise open proposals and carry settled decisions into the next round. Verify the final pages and keep review tooling out of the docs patch.
