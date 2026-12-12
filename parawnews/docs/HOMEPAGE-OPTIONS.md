# Homepage: two layout options

Both options use the same components, the same order of content blocks (ticker → header → hero → personalised strip → section blocks → newsletter → footer) and the same accessibility behaviour. Only the hero and the density of the section blocks differ. You can switch between them with the yellow **Prototype tools** bar.

- **Option A:** `/en/index.html` (also the default; the breaking state `breaking.html` is built on A)
- **Option B:** `/en/home-b.html`

---

## Option A: "Lead + map, side by side"

```
┌──────────────────────────── 12 cols ────────────────────────────┐
│ LEAD STORY (8)                         │ COMPACT MAP CARD (4)   │
│ big image, headline, standfirst, date  │ map · place chips      │
│                                        │ [Explore the full map] │
├─────────────────────────────────────────────────────────────────┤
│ For you (4 cards)                                               │
│ Politics  ▸ 3 cards in a row                                     │
│ Economy   ▸ 3 cards in a row        … ×6                         │
│ Newsletter                                                      │
```

On mobile the lead story comes first and the map card sits directly below it.

| Strengths | Weaknesses |
|---|---|
| The map, our signature feature, sits **above the fold** on desktop and is part of the brand's first impression. | Only **one story** is above the fold, so pages feel thin on busy news days. |
| Very calm and clear. One focal point and one secondary point. | The compact map is small (about 340 px wide), so markers sit close together. Chips fix the touch and keyboard problem but add height. |
| Wide 3-card rows give every section equal, generous weight. | The page is long: 6 full-width rows. |
| Simple to build and to maintain. | When a place is opened, the panel expands the map card, which makes the hero column taller. |

**Best if** the map and local reporting are the main reason people come, or while there isn't much content yet.

---

## Option B: "News first, map band"

```
┌──────────────────────────── 12 cols ────────────────────────────┐
│ LEAD STORY (8)                         │ LATEST (4)             │
│                                        │ 1 image card + 3 text  │
├─────────────────────────────────────────────────────────────────┤
│ ░ NEWS ON THE MAP band (full width): map 8 │ panel 4 (open)   ░ │
├─────────────────────────────────────────────────────────────────┤
│ For you                                                         │
│ Politics (1 big + 2 compact) │ Economy (1 big + 2 compact)      │
│ … 3 rows of 2 blocks                                            │
│ Newsletter                                                      │
```

On mobile the lead comes first, then the latest list, then the map band. On desktop the panel opens on a default place (Kermanshah in the sample) so the band never looks empty.

| Strengths | Weaknesses |
|---|---|
| **Five stories above the fold.** It reads as a real news front page and copes better with heavy news days. | The map comes after the hero, below the fold on most laptops. The signature feature is less prominent. |
| The map gets a **large, wide band**, so markers are readable, labels are visible and the panel sits beside the map. That's the better map experience. | It needs editors to keep the "Latest" rail fresh. Empty or stale slots show quickly. |
| The 2-column section blocks are about **35 % shorter** and show hierarchy (1 lead + 2 compact per section). | Denser and less "calm" than A. Tight compact thumbnails on small tablets. |
| The default-open panel shows what the map does without a click. | The default place has to be chosen, and later personalised (an open question). |

**Best if** ParawNews wants to be read as a daily news destination with many stories a day.

---

## Recommendation (for discussion, your call)

I'd lean **B** for launch. It keeps the "news first" credibility principle and still gives the map a better stage than A's small card.
If the team sees the map as *the* differentiator for marketing, keep **A**.
A hybrid is cheap to build: A's hero with B's 2-column section blocks.
