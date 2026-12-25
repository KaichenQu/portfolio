# Blog drawings

Regenerates the 47 SVGs in `src/components/blog/art/`. Run from the repository root:

```sh
uv run --no-project --python 3.14 --with numpy==2.5.5 --with shapely==2.2.0 scripts/blog-art/set.py src/components/blog/art
```

Python 3.14, with `numpy` and `shapely` at the versions above; other versions may move a point by a pixel. The site itself does not need Python.

`set.py` holds one function per drawing, `pen.py` the pen and the duck. A new drawing also needs a line in `src/components/blog/art/index.ts` and its words in `src/lib/blog-art.ts`.

## The hand

- **Line:** thin, even ink, 10 units for outlines and 5 for detail on a 1000-unit square, shaded with hatching or dots. No lettering.
- **Block:** one flat geometric shape behind the subject, set off from the line work.
- **Duck:** the mustard rubber duck is in every drawing, doing something with the subject.
- **Hues:** the block is blue, teal, red or leaf, picked per note. Colours live in `src/components/blog/art/art.css`; the SVGs hold variables, never hex values.
