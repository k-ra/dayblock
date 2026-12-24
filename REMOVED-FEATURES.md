# Features changed or removed in the Dayblock desk redesign

The September 2026 redesign (Claude Design handoff: desk system, notebooks, quick
notes) replaced some controls. Nothing here deleted stored data: every entry these
features created is still in `spread-planner.v1` and still shown somewhere. A copy
of the notebooks from before the redesign is kept once per browser at
`dayblock.before-redesign.v1`.

| Before | Now | Data |
|---|---|---|
| **Catchall** bar under every notebook (input + drawer, done/reopen) | **Quick note** pill in the bottom bar → clear sticky → *put away* into the **sticky file** under the book pile. Unsorted notes can still be marked done/reopened, or moved into a book. | Old catchall items were moved into `quickNotes` as unsorted notes, with their text, date and done flag. The catchall draft becomes the quick note draft. |
| **⋯ settings** strip in the bottom bar (show hours, work hours, hide past hours, + sticky note, Google Calendar) | **settings** spread at the back of the planner. Same options: hours shown, work hours, fold past hours, Google Calendar, plus new ones. | Same `settings` fields. |
| **Highlighter tray** in the margin (pick the pen colour for new blocks) | The palette pops up beside each new block (8 chalk highlighters). New blocks use the last colour chosen, starting with your favourite colour. The highlighter *set* (chalk / watercolor / pantone) is chosen in settings. | `settings.color` kept. The old tray item stays in `desk.items`, just not drawn. |
| **+ sticky note** (new sticky in the margin) | Use **quick note**. Existing margin stickies are still shown in the margin and can still be edited, recoloured, moved and removed. | Kept in `desk.items`. |
| Ten pastel highlighters (yellow, peach, pink, lilac, blue, sky, mint, green, grey) | Eight chalk highlighters (butter, dust rose, seafoam, periwinkle, bone, clay, slate, moss). | Old keys are drawn with the nearest chalk colour: yellow→butter, peach→clay, pink→rose, lilac/blue→periwinkle, sky→slate, mint→seafoam, green→moss, grey→bone. Keys are not rewritten. |
| Collapsible **habit** grid at the top of the right page (week of checkboxes, streaks) | **HABITS** line at the foot of each day page: tap a habit to mark that day; streak shown when you point at it. **edit** opens the weekly grid for adding, renaming and deleting. | `habits`, `habitLog` unchanged. |
| Bookshelf **sign in / backup** button (top right) | **settings → account / data**. The same account window opens from there. | Unchanged. |
| Phone day page **schedule / notes** tabs | One scrolling page: timeline, then todo, done and notes. | Unchanged. |
| Phone **month** grid with entries in cells | Dot calendar; tap a day to add a block, todo or all-day note. **open day** jumps to the page. On desktop, click the empty part of a month cell for the same sheet; the date opens the day. | Unchanged. |
| Stack of three large cloth volumes on the shelf | Pile of six labelled books (planner, ideas, book log, morning pages, gratitude, recipes) + day book binder + sticky file. Hide books in settings. | Unchanged. |
| Reading index "Open journal →" editor | Book log contents opens the journal spread directly. | Unchanged. |
| Idea status and reading status dropdowns | Plain-text choice rows (captured / exploring / making / done …). | Unchanged. |

## Trimmed from settings (kept working, just not listed)

Settings open as the full book only from the shelf; inside a notebook they are a
small card (hours shown, week start, writing lines) with a link to the rest.

- **Highlighter set** (chalk / watercolor / pantone) and **desk colour**: stay on
  chalk and paper grey. Saved choices still apply.
- **New blocks start in**: new blocks use the last colour you picked from the
  palette beside a block.
- **Fold past hours on today**: no longer switchable here. If it was on, the
  "earlier hours · show" band on today's page turns it off.
- **Work hours** only appear when hours shown is *work* or *after work*.

## Settings as a notepad (September 27, 2026)

Settings are now one small top-bound notepad, the same on every screen. **your data**
and **quick notes ai** are its next sheets, same size and place. Nothing pops up by itself.

- **Day book pages** (morning pages / schedule / mood + gratitude toggles): removed. The
  day book is preset and always shows every page. A saved choice to hide a page is reset.
- **Compact settings card inside a notebook** and the "all settings on the shelf" link:
  gone. The notepad opens wherever the settings button is.
- **Account window** (the pushed "account · sync conflict" / "needs attention" pop-up):
  no longer opens on its own. Sign in / out, calendar and backups live on **your data**.
- **Sync conflict choice** (combine both copies / load cloud copy): removed. Two devices
  that edit at once are merged automatically against the last synced copy; an edit made
  on only one device wins, and text changed on both keeps both versions. A recovery copy
  of this device's notebooks is still saved before each merge.
- **Your name** field in settings: not listed (still set during onboarding, still shown).
- **Week start** gains **saturday** (monday / saturday / sunday).

## Day book refresh (December 24, 2026)

- **Strip above the day book** (date and the morning pages / schedule / mood ticks): gone. The
  tabs show the same thing, with a dot that fills once a page has been written.
- **Repeated dates**: a spread carries its date once. The bottom bar no longer repeats it in the day book.
- **open ↗** links on the pages: now a small arrow in each page's corner.
- **a focus for today** on the day page: removed. Anything written there is still stored as the
  day's `title`, and still shows in the week and month views, where it can be edited.
- **Morning pages in the day book**: two fixed, scrolling pages became the same flowing pages as the
  morning pages notebook. An entry kept as two halves is joined (with a blank line) the next time it is edited.
- **PAGE 1 OF 2**: a small page number, only once the writing runs past the pages in view.
- **Beige evening section**: plain paper until 5 pm, or until something is written there.
- **Habit count** (0 / 1): only with more than three habits.
- **Add unchecked to todo** on a recipe: removed.
- **Recipe shelves** ("dinner", "weeknight"): one list instead. What was written there is still stored as `group`.
- **Month and year on page headers**: only when the page is from another month. A week that crosses into
  another month keeps it too, and the month view keeps its title.
- **Pale prompts in empty fields**: gone, except where an empty field would have no name at all
  (a new idea, book, recipe or time block, your name, the assistant key). Weekly and monthly focus, and an
  idea's theme, show theirs only under the pointer.
- **Save, cancel and add buttons in a time block**: the card keeps every change as it is made.
- **page / spread** above the paper: the window decides. Two facing pages down to 900px wide, one page below
  that. `paperPreferences` is still stored.
- **Wide week and month**: both are written across the same two pages as a day, so the book keeps one size. No book
  gets taller than paper does.
- **desk**: gone, with the loose week card. Stickies that were still beside the book are now in the sticky file
  on the shelf; the originals stay in `desk.items`, marked `filed`.
- **Bottom bar**: shelf and dates on the left; stickers and settings are icons on the right in every book, and
  quick note is a yellow post-it in the corner. The date range is gone (each page carries its own date).
- **The month's add sheet**: clicking an empty day opens the time block card, which can also become a todo or an
  all-day line. Clicking an event in the month opens its card instead of the day.
- **Delete warnings** (habits, stickies): deleting happens at once, with **undo** for a few seconds.
- **Stickies page**: counts and the "not filed yet" / "as you wrote it" lines are gone; a filed sticky links to its entry.
- **Gratitude on a phone**: no line or color block between morning and evening, and the month's stripes sit right
  under today's mood.

## Not built yet (open in the handoff)

- **Stickers.** The onboarding prototype has a sticker sheet, but the sticker art and
  where the sheet lives are still open questions.
- **Picking and ordering day book pages** beyond the three on/off switches; left out on purpose to keep settings small.
