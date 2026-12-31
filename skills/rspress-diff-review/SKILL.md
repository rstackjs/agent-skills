---
name: rspress-diff-review
description: Use when a user wants to compare rendered documentation before and after edits, review Rspress or MDX changes visually, or give feedback on individual proposals.
---

# Rspress diff review

Show each edit where readers will encounter it. Group edits by decision. A single fix may span several translations, while two edits on one page may need separate decisions.

## Design the comparison

Keep the baseline and the user's pending edits intact. Run both versions locally using the project's dev or preview commands.

Design a review interface for this project. Borrow typography and spacing from the docs, give the content most of the screen, and make the change visible without asking the reviewer to hunt for it.

- For a moved tip, align the tip on both sides and show its old and new parent headings.
- For a link fix, show where each link actually leads.
- For a subtle code change, highlight the exact difference and show its effect.

Verify the comparison in a browser, then share one local link. Let the reviewer open either full page for context.

## Collect decisions

Give each proposal a stable ID so its feedback stays attached when the reviewer switches between changes or the list is reordered.

```js
const change = {
  id: 'prompt-import-tip',
  title: 'Move the file import tip into Usage',
  before: '/ui/components/prompt#custom-content',
  after: '/ui/components/prompt#usage',
  decision: 'undecided',
  note: '',
};
```

Let the reviewer jump between proposals, accept an edit, keep the original, or leave it undecided. Preserve their notes and make it easy to copy all decisions and notes into the conversation.

Apply only accepted edits. Use notes to revise open proposals and carry settled decisions into the next round. Verify the final pages and keep review tooling out of the docs patch.
