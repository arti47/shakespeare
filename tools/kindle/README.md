# Kindle edition

One EPUB 3 with all 36 First Folio plays, built from each `<slug>/play.js`. Not part of the app or its precache.

```
node tools/kindle/covers.js   # needs Playwright: out/covers/<slug>.jpg (Library cloth covers) + out/covers/book.jpg
node tools/kindle/build.js    # out/shakespeare-folio.epub   (--out file.epub, --only slug,slug)
node tools/kindle/build.js --play king-lear   # out/king-lear.epub: one play as its own book
```

- `--play <slug>`: one play as its own book: its book cover is `out/covers/<slug>-book.jpg` (from `art/<slug>.jpg`, TY's art, typeset by `covers.js` in the same style) or else its cloth cover; its title in the metadata, no book title page or genre page, contents = acts and scenes.
- Order: 1623 Folio order, `FOLIO` in `build.js` (fails unless it matches `PLAYS`).
- Each play: its cloth cover, title page, persons of the play (`STUDY.chars`, group + first sentence).
- Each scene (one XHTML file): heading, location, "Before you read" (quiz question as Read to find out, speakers on stage, `EX.place`, story so far = previous scene's `key`, or `EX.intro[0]` for the first), the text, then The Argument (`sum` + `key`), Words in this scene (`STUDY.gloss`, first use in the scene), and the scene in modern English (`m`, split by `PARTS`).
- Popups: the ¶ after each speech and each glossed word are `epub:type="noteref"` links to endnotes that link back (Kindle shows them as pop-ups).
- Key quotes (`QUOTES.quotes`): their lines in bold with ❦; the speech's endnote adds the quote's note and `EX.why`.
- Verse/prose: same test as `reader.js` `PROSE`; `~` lines are songs; `[...]` in a line is an italic direction.
- Fonts: `fonts/*.ttf` (Crimson Pro, IM Fell; converted from the app's woff2, OFL) embedded. `cover-fonts/` (Cormorant, OFL) are for the book cover only.
- Book cover: `cover-art.jpg` (TY's art, 1600×2560) with type set by `covers.js` (`STYLES`, default `b`; `--styles a,b,c` renders comparisons). A `cover.jpg` here overrides it.
- Check: `java -jar epubcheck.jar out/shakespeare-folio.epub` (0 errors).
- KFX: Kindle Previewer 3 on a Mac or PC: `"/Applications/Kindle Previewer 3.app/Contents/MacOS/Kindle Previewer 3" shakespeare-folio.epub -convert -output <dir>`. Or Send to Kindle with the EPUB.
