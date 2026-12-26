---
type: case-debug
date: 2026-12-25
tags: [debug, backend, pdf, ocr, docker, memory]
aliases: [long screenshot pdf oom, rapidocr memory spike, tall single page pdf killed, ocr container out of memory, slice long image before ocr]
status: solved
publish: true
---
# Long screenshot PDF takes OCR past container memory

While a worker was measuring the memory limit for our PDF text-layer child process inside a 1200 MB Linux container, the OCR step itself demanded 2 to 5 GB on two real resumes. Both files were single-page PDFs made from long phone screenshots, 25 and 73 times taller than they were wide, and the kernel killed the hourly container whenever it hit them.

The blow-up came from two opposing resize steps. The extractor capped a rendered page at 1500 px on its long side, which shrank those tall strips down to 61 and 21 px wide, and then the OCR detector scaled the short side back up to 736 px, turning the image into a 736 by 49,312 px bitmap that needed up to 4.9 GB. The fix cuts any page or image whose aspect ratio exceeds 3:1 along its long side into roughly A4-shaped slices, rendering each PDF slice on its own and ending each cut on the emptiest pixel row in its last 15% so no text line is split in half.

## Symptom

The internal resume screener runs in Docker on a server with 2 vCPUs and 2 GB of RAM, with the hourly cron container capped at 1200 MB. Two of the 347 local PDFs checked during the maintenance pass were single pages exported from long phone screenshots, measuring 1926 by 47,562 pt (about 25:1) and 1920 by 140,510 pt (about 73:1).

Whenever the hourly run reached one of these files, the kernel's out-of-memory killer terminated the process. Before PDF text parsing moved into a child process, the next hourly run picked up the exact same file and died again; even after isolation, a file like this would kill three runs in a row before the row was marked failed. In the existing database, the original import had stored 0 and 3 characters for those two resumes, so their text had never actually been read.

## Cause

When a page went to OCR, the extractor scaled it so its longest side was at most 1500 px. On a 25:1 or 73:1 strip, capping the height at 1500 px squeezed the width down to 61 px and 21 px. That was already unreadable on its own, and rendering the full page before downscaling took 1.1 to 1.4 GB by itself.

Then RapidOCR's text detector stepped in. Its preprocessing enlarges the short side of an image to 736 px, which blew the 61 by 1500 px and 21 by 1500 px strips back up to 736 by 18,112 px and 736 by 49,312 px. Running detection on those giant bitmaps needed 1.9 GB and 4.9 GB, well past the container's 1200 MB ceiling.

## Fix

Any PDF page or image attachment whose long side is more than three times its short side is now sliced along the long side into A4-shaped chunks before OCR. For PDFs, each slice is rendered on its own with a crop box, so the full strip never enters memory. Wide strips are handled the same way from left to right, while normal pages within the 3:1 ratio reach OCR as the exact same bytes as before.

```python
# cut only when the long side is over SLICE_RATIO (3) times the short side
return max(width, height) > SLICE_RATIO * min(width, height)
# render one slice, never the whole strip
image = page.render(scale=scale, crop=crop).to_pil()
```

![A tall screenshot PDF over 3:1 is rendered slice by slice in A4 proportions, cutting on the emptiest row in each slice's last 15%, and stops after 6 slices with an unread marker.](../../Diagrams/2026-12-25-long-screenshot-pdf-takes-ocr-past-container-memory.strip-slicing.svg)

To avoid slicing through a line of text, each non-final slice inspects the last 15% of its length and ends on the pixel row with the fewest horizontal edges around it, with no overlap between slices. On the two real strips, an even split cut through 9 and 7 text boxes, whereas the quiet-row cut sliced zero text boxes in the slices read and caused no line to be read twice. Each slice counts as one page against the existing cap of 6 OCR pages, and if slices remain unread the extracted text ends with a marker telling HR that later pages were not read.

A fresh-context reviewer checked the branch and confirmed that joining the slices matched a whole-page render within 1 px across all four rotations, with and without a crop box. The reviewer caught three issues that were fixed before merge: a slice failing to render dropped the unread marker at the end of the text, a decoded long image stayed in memory while OCR ran, and four code mutations had no test pinning them.

| Case | Before | After |
| --- | --- | --- |
| The two real strips read together, 1200 MB and 2 CPUs, 5 runs | killed; 2 to 5 GB needed; 0 and 3 characters stored | no kill, peak 710 to 799 MB, 3,312 and 5,980 characters, 34 to 47 s each |
| Synthetic 1080 × 20,000 image | peak 1,464 MB, no readable text | 500 MB, 141 of 333 lines (6 slices) |
| A stored 4.2:1 page, 3-grams also found in a reading at twice the resolution | 45% | 99% |

Because each slice counts against the 6-page OCR cap, only the first 6 slices of a long strip are read, out of 56 and 21 slices on the two real files. With the PDF text child running at its 350 MB ceiling at the same time, the highest measured container peak was 1,149 MB out of 1,200 MB, measured in arm64 containers. Existing rows in production keep their previously stored text until someone retries them, and no production file had been processed through the new slicing path yet when this note was written.

## Lessons

A size cap on an image has to hold for extreme aspect ratios too. Capping only the longest side assumes normal page proportions, and when an extreme aspect ratio reaches an OCR detector that rescales the short side to a fixed floor, the downscale expands memory instead of bounding it and makes the text unreadable. This time the two strips had been stored with 0 and 3 characters. Slicing before rendering keeps both memory and character scale tied to the short side rather than total length.

## References

- `src/resume_check/extract.py:58` (`SLICE_RATIO = 3`), `:464` (`_long`), `:468` (`_slice_end`), `:476` (`_quiet_line`), `:439` (`_render_png`), `:495` (`_image_pngs`)
- Commits `6925105`, `40a53ed`
- Pull request 15 of `▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒/resume-check`

