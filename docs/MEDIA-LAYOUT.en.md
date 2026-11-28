# Media within a section

[Deutsch](MEDIENPLATZIERUNG.md) · English

**GhostWriter is intended for text-led books, not photo books or picture-led collections. One scene corresponds to one section; each section contains at most one media item, such as an illustration or a diagram.**

## Confirmed requirements

The following requirements were confirmed on 8 November 2026. They describe the intended product behaviour. The one-item limit, positioning with text wrapping and the width slider are implemented (#54); practical checks in all formats and clients are still open.

### One media item per section

A section represents one scene and may contain no media or exactly one media item. Create a separate section for another scene with another media item. Inserting the same image more than once still counts as multiple placements and exceeds the limit.

Stored alternatives and reference-only images are not manuscript placements. Reference approval, selection for an individual generation request and approval for book publication remain separate decisions. See [images and visual references](IMAGES-AND-REFERENCES.en.md).

**To show a standalone media item before or after a text section:** Create a separate section containing only that image or diagram, and place it immediately before or after the relevant text section in the outline. It remains a separate section with at most one media item; image and section approvals still apply.

### Detailed outline

Nonfiction such as a pilot guide or a travel guide often needs several images in one section, for example an approach sketch, a harbour plan and a photo of one place. The **detailed outline** setting (`structure.subsections: true` in `ghostwriter.yml`, #707) covers this. It belongs to the book, not to a single section, and is asked when the book is set up (step “Type and length”). It can be switched on later at any time with the command “Detailed outline on” (`python3 scripts/sections.py . subsections on`).

- A **subsection** starts with a third-level heading in the manuscript (`### Approach`). Each subsection holds at most one media item. Text and media before the first `###` heading form a unit of their own.
- Subsections are not separate files. Outline, numbers and approvals stay per section; each image still appears only once in the book.
- Top and bottom then refer to the subsection: “top” puts the image before the first paragraph of the subsection, “bottom” before or after its last one.
- Typesetting shows the subsection headings in PDF, DOCX and EPUB. With contents depth 3 (`typesetting.toc_depth: 3`) they also appear in the table of contents.
- **Switching off** (“Detailed outline off”, `sections.py . subsections off`) only works while no section holds more than one media item. Otherwise the message names the sections and nothing changes.
- Without the setting everything stays as before: one media item per section; novels are not affected.

```markdown
## Manuskript

### Approach
… ![](bild:img-trieste-approach)

### Harbours and marinas
… ![](bild:img-trieste-harbour-plan)
```

### Position and text wrapping

The media item sits **within the section text, with text wrapping**, rather than in a separate photo-book page layout. Six positions are available in the intended design:

| Vertical | Left | Centre | Right |
|---|---|---|---|
| Top | top left | top centre | top right |
| Bottom | bottom left | bottom centre | bottom right |

Position refers to the section. Fixed placement at the top or bottom page margin was not requested. Text wrapping at the chosen size and position must be tested in the supported output formats.

### Size as a percentage of page width

A **slider with a percentage display** adjusts the item's width relative to the usable page width inside the margins. Height scales proportionally, preserving the aspect ratio. For a reflowable e-book, the equivalent reference is the usable reading width.

Position and width jointly determine text wrapping. Insufficient print resolution and unreadable diagram labels must be reported. Choosing a layout size neither grants image approval nor replaces explicit confirmation where stored image files need resizing. Layout size and the original file are different things.

## Findings from the local acceptance test

| Part | Actual state |
|---|---|
| Illustration and reference image | Import, selection, reference logging and approval gates exist. |
| Labelled diagram | Implemented: graphic prompts (`images.py prompt --kind graphic`, labels via `--labels`) allow requested text; only illustrations ask for “no text”. Finished diagrams can still be created separately and imported as PNG. |
| At most one media item | Implemented: project validation (`validate_project.py`) and output (proof, edition) report more than one media item in a section and an image inserted more than once as errors. Variants that are not inserted and reference images do not count. |
| Position and text wrapping | Implemented: six positions (`position` in the image description, `images.py layout`, image form). Top/bottom puts the image at the start or end of the section; left/right wraps text in PDF (`wrapfig`) and EPUB (`float`), centre does not. In DOCX, image and caption sit left or right in a borderless floating table that text wraps around (Word, LibreOffice); centre is centred. Before each wrapped image the PDF reserves room for the image and caption (`needspace`); if it does not fit, the image starts on the next page. The PDF loads the language itself via `babel` without `bidi=default`, because Pandoc's default breaks wrapping. Check the proof. |
| Width slider | Implemented: slider with percentage in the image form (`width_pct`, 10–100 %); the height follows. The resolution note uses the chosen width. |
| Media-only section in PDF | Implemented: images no longer float in the PDF (`float`, placement `H`) but stay exactly where they are placed. Heading and image stay on the same page, and text after the image does not move before it. In proofs the draft note is part of the caption and stays with the image. |
| Alternative text | Implemented: if the stored alternative text differs from the caption, DOCX and EPUB receive it separately (image description or `alt`); the caption stays visible. |

Before implementation is complete, test all six positions, size changes, page breaks and text wrapping in PDF, DOCX and EPUB. Unsupported settings must be reported. Successful saving alone does not demonstrate correct placement.

[Book lifecycle](BOOK-LIFECYCLE.en.md) · [Creation cycle](CREATION-CYCLE.en.md) · [Saving and approving](SAVING.en.md)

---

<p align="right"><sub>Developed with support from Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Developed with support from Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>
