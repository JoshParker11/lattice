# Parchment UI kit (prototype)

The study-screen UI for Telugu Isle: plain HTML and CSS with a little JS, no framework or build. Serve the repo root (`../serve.ps1`) and open **`/ui/`**. The bookmark ribbons at the bottom switch views, and `#lesson`, `#review`, `#word`, `#tree`, `#notes` and `#kit` deep-link to them.

## Views

| View | What it shows |
| --- | --- |
| **Lesson** | The one-time walkthrough at the NPC house, as a 7-page book with page turns: a title page with a drop cap; a morpheme diagram (stem + tense marker + ending); a conjugation ledger; a word-order diagram with arcs; the three negatives; a "try it" where you build వెళ్తుంది from tiles; and a reward page with a gold seal. |
| **Water** | Sentence review for one tree. A card turns over to its answer, with audio and a word-by-word gloss. Grading presses a rubber stamp onto the card, which then slides away. *Again* puts the card back in the session. Water drops track the tree's 8 cards. |
| **Words** | Word cards in both directions: forms, an example sentence, and the same grade stamps. |
| **Tree** | The tree card: a mastery ring, the 14 growth stages, the four sentences (S/N/Q/O) with due badges, known vs. learning words, and Water / Craft actions. |
| **Notes** | The tutor's tip book (handwritten) and a notice-board letter from the speaking agent: wax-seal grade, score bars, and links to chop wood on weak sentences. |
| **Kit** | Palette, type, buttons, seals, stamps, chips and progress styles in one place. |

## Design language

- **Paper.** `.parchment` draws procedural paper (noise plus stain gradients) on a `::before` layer with an SVG displacement filter, which gives the deckled edges. `.frame` adds the inner ruled border, and the corner flourishes come from `<use href="#flourish">`.
- **Type.** IM Fell SC for chapter heads, IM Fell for titles and glosses, Alegreya for reading, Caveat for the tutor's hand, Tiro Telugu for Telugu text and Ramaraja for decorative Telugu. Transliteration is always italic and in the soft ink colour.
- **Actions.** There is a hierarchy of actions:
  - **Wax seal** (`.seal`, `.seal.sea`, `.seal.gold`): the one committing action on a screen (Begin, Water, Learned).
  - **Buttons** (`.btn`, `.sea`, `.ink`, `.ghost`, `.sm`): everything else.
  - **Grade stamps** (`.stamp`): the only way to grade. The ink colour tracks the grade, and the grade never changes the reward.
- **Grammar colours** are shared by every diagram: **sea = stem**, **turmeric = tense**, **rubric red = person**, **violet = negative**. The same tokens can colour the 3D island's UI.
- **Content** lives in `content.js` as plain data (lesson pages, tree sentences, words, tips, letter), so lessons can be written by you or an agent from tutor notes.
- **Audio** uses the browser's Web Speech API (`te-IN`) as a stand-in for the cached Azure audio.

## Notes

- SVG filters are static, but on very low-end phones it may be worth swapping the deckle filter for a pre-rendered edge image.
- Respects `prefers-reduced-motion`.
