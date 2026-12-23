# ADR 0008: A correction is a proposal that a second person approves

Status: accepted (v0.11.0, 2026-12-23). Replaces the part about corrections in [ADR 0003](0003-workflow-corrections-versions.md).

## Decision
1. Changing a published story creates a **proposal** beside the story. The story itself, and so the public text, does not change.
2. **Any other person with `correction.approve`** decides: editors and the chief editor. The approver needs the review language of every text
   that changes. `workflow.override` does not help: nobody approves their own correction, the chief editor included.
3. **One open proposal per story.** The story is read-only while it waits, so the approver decides about exactly what will be public.
4. Approving writes the new text, the public "corrected on" entry and a version with both names. Sending back needs a comment; the
   author can continue from the proposal. The author can withdraw it. Unpublishing the story closes it.
5. Changed Persian text marks public English and German as "needs checking" and sends approved, not yet public ones back to review.

## Alternatives
- **Only the chief editor approves:** one person would hold up urgent corrections, and with one chief nobody could approve the chief's own.
- **Correct now, review later:** faster, but a wrong correction would be public first.

## Consequences
- An urgent correction needs two people on duty. In an emergency a story can be unpublished by one editor.

## Addition (v0.12.0, 2026-12-23): notes per language
Every language whose text changes needs its own public note, and only that language shows "corrected on". When only shared details change,
every public language needs one. Approved by Fardin with the Phase 3 plan of the back end.
