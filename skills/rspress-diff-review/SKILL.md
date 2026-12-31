---
name: rspress-diff-review
description: Use when a user wants to compare rendered documentation before and after edits, review Rspress or MDX changes visually, or give feedback on individual proposals.
---

# Rspress diff review

1. **Group edits by decision.** One fix may span several translations, while two edits on one page may need separate decisions. Give each proposal a stable ID so its feedback stays attached if the list changes.

2. **Show both versions in context.** Preserve the baseline and the user's pending edits. Run both versions locally and design a side-by-side comparison that fits the site. Align moved tips under their respective headings, show actual link destinations, or highlight subtle code differences. Verify the relevant passages in a browser, then share one local link with access to both full pages.

3. **Collect feedback per proposal.** Let the reviewer jump between changes, accept an edit, keep the original, or leave it undecided. Preserve notes as they navigate and let them copy all decisions and notes into the conversation.

4. **Apply the review.** Apply only accepted edits. Use notes to revise open proposals and carry settled decisions into the next round. Verify the final rendered pages and keep review tooling out of the docs patch.

## Nice to have

- **Synchronized scrolling.** Start with both panes linked and let reviewers switch it off. Sync relative to the highlighted change so corresponding passages stay aligned even when content moves. Offer a quick way to realign both panes.

## Example review item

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
