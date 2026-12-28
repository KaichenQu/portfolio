---
type: agent-lesson
date: 2026-12-27
tags: [frontend, playwright, pointer, testing]
aliases: [pointerover fires on scroll, resting mouse pauses animation, hover handler triggered by scroll, parked cursor in browser test]
---
# A resting pointer fires pointerover when content scrolls under it

**Mistake**: a homepage browser check failed 5 of 5 times (and 40 of 40 in targeted repeats) on the phone viewport because an animated diagram never started its loop. An earlier step clicked a header menu link and left the mouse parked; when a later step scrolled the diagram into view, a node slid under that stationary cursor, fired `pointerover`, and held the loop paused. The bug had existed since the handler was written and only surfaced when shortening the menu shifted the parked cursor onto the node's landing height.

**Root cause**: browsers deliver `pointerover` (and WebKit also delivers `pointermove`) whenever layout or scroll moves an element underneath a stationary pointer. Treating `pointerover` alone as user hover intent pauses or activates UI without the user moving the mouse. Using `movementX` / `movementY` to filter it also fails in Playwright's WebKit, which reports `0` for synthetic pointer moves.

**Rule going forward**:
- Gate hover-to-pause or hover-to-activate handlers on real coordinate movement: record the last `(clientX, clientY)` in `pointermove`, and treat a pointer as hovering only after its coordinates actually change.
- Release the hover state when the hovered element scrolls away from under the pointer or when the pointer leaves.
- When writing browser checks for scroll-activated UI, test both a resting cursor over the target slot and a pointer actively moved onto the target, instead of relying on where an earlier click happens to leave the mouse.

**Source**: [[2026-12-27-hand-written-site-moved-to-astro-with-a-pixel-diff-as-the-referee]]
