# SSC CGL MasterPrep

A browser-only practice app for the SSC CGL exam: chapter-wise practice, topic quizzes, full Tier-1 mock tests, a PYQ archive, a mistake notebook, bookmarks and performance analytics. It ships with a bank of about 21,800 previous-year questions across English, Maths, Reasoning and GK/GS.

There is no backend. Everything runs in the browser and all progress is stored on the device.

## Running it

Open `index.html` directly in a browser, or serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000. An internet connection is needed for the CDN libraries (Chart.js, PDF.js, KaTeX, Font Awesome, canvas-confetti).

## Project layout

| Path | What it does |
| --- | --- |
| `index.html` | All screens and modals |
| `css/style.css` | Styles, light and dark themes |
| `js/data/questions-manifest.js` | Lists the built-in bank's subject files and their question counts |
| `js/data/questions-*.js` | Built-in question bank, one file per subject, loaded on demand |
| `js/db.js` | Storage layer: question bank, user profiles, attempts, bookmarks, mistakes, streaks |
| `js/authSync.js` | Local profiles, optional PIN, profile switching, sync codes, resume banner |
| `js/practiceEngine.js` | Chapter-wise practice sessions |
| `js/quizEngine.js` | Topic quizzes and full mock tests |
| `js/repeatedPyqData.js`, `js/repeatedPyqEngine.js` | Repeated PYQs section |
| `js/analytics.js` | Performance charts |
| `js/admin.js` | Question bank admin: add, edit, delete, import/export JSON, reset |
| `js/pdfParser.js` | Extracts questions from Pinnacle / Fatman style PDFs |
| `js/mathRenderer.js` | KaTeX math rendering |
| `js/app.js` | Navigation and app start-up |
| `tools/extract_pinnacle.py`, `tools/merge_questions.py` | Offline scripts that extract questions from the Pinnacle 8th edition PDFs and merge them into the bank (see below) |

## How data is stored

- **Question bank.** The built-in bank is split by subject. The first screen needs only the small manifest, so it appears straight away. Opening a subject loads that subject's file first, and the other subjects load in the background. Screens that use every subject (dashboard, mocks, PYQ archive, analytics, mistakes, bookmarks, admin, PDF extractor) show a short loading state until the whole bank is in. Once everything is loaded, the app copies the bank to IndexedDB. Once the bank is changed in the browser (admin add, edit or delete, PDF import, JSON import), the full edited bank is saved to IndexedDB and the flag `ssc_cgl_questions_customized_v2` is set in localStorage. While that flag is set, the edited bank is loaded instead of the built-in one. **Admin → Reset Bank** clears the flag and restores the built-in bank.
- **User progress.** Profiles, attempts, bookmarks, mistakes, chapter progress, streaks and in-progress sessions are kept in localStorage under `ssc_cgl_*` keys, separately for each profile.
- **PINs.** A profile can have an optional PIN, which is required to log in to it or switch to it. It is stored in plain text in localStorage, so it only keeps other people using the same browser out of a profile; it is not real security.

Clearing site data in the browser removes all of the above.

## Updating the built-in question bank

Each `js/data/questions-<subject>.js` file is a comment followed by one line that sets `window.PRELOADED_QUESTION_PARTS["<Subject>"] = [...]`. If you add or remove questions, update that subject's `count` in `js/data/questions-manifest.js` as well, because the counts shown before a subject loads come from there. Each question looks like:

```json
{
  "id": "q_engl_1",
  "subject": "English",
  "topic": "Spotting Errors",
  "question": "…",
  "options": ["(1)", "(2)", "(3)", "(4)"],
  "correct": "B",
  "difficulty": "Medium",
  "year": "SSC CGL 12/09/2025 (Shift 1)",
  "solution": "…",
  "status": "Approved",
  "createdAt": 1789636080827
}
```

`subject` is one of `English`, `Maths`, `Reasoning`, `GK/GS`, and `correct` is `A`–`D`. Keep `id` values stable, because saved bookmarks and mistakes refer to them. `solutionIncomplete: true` marks a solution that was cut off during PDF extraction; the app shows a note under it. Remove the flag if you fix the text.

## Adding questions from Pinnacle 8th edition PDFs

The two scripts in `tools/` need Python 3 and `pypdf`. PDFs are never committed (`.gitignore` has `*.pdf`).

1. Read a book column by column into a cache (slow, a few minutes per book):
   ```bash
   python3 -I tools/extract_pinnacle.py text "path/to/GS PYQs pinnacle 8th.pdf" /tmp/cache-gk.json
   ```
2. Parse questions, options, answers, solutions, chapters and exam dates:
   ```bash
   python3 -I tools/extract_pinnacle.py parse "GK/GS" /tmp/cache-gk.json /tmp/new-gk.json
   ```
   It prints how many questions were skipped and why (figure-based, missing passage, broken math layout, ...).
3. Plan the merge. This finds which questions are new (allowing for small wording differences) and which existing answers differ from the book. Nothing is changed yet:
   ```bash
   python3 -I tools/merge_questions.py plan "GK/GS" /tmp/new-gk.json /tmp/plan-gk.json
   ```
4. Review the plan file, then apply it. This writes `js/data/` and updates the manifest counts:
   ```bash
   python3 -I tools/merge_questions.py apply /tmp/plan-gk.json
   ```

Subjects are `English`, `Maths`, `Reasoning` and `GK/GS`. The scripts understand the Pinnacle 8th edition layout only; other books need their own rules. Chapters map to the app's topics through `TITLE_RULES` in `extract_pinnacle.py`. GS History and Static GK are sorted into topics by keywords, so that split is approximate.

## Known issues

- About 1,800 solutions from the original import (mostly English) were cut off mid-sentence. They are marked with `solutionIncomplete` and show a note in the app.
- Many Maths and Reasoning questions have no worked solution, because the PDF's math layout or diagrams didn't survive extraction. The app shows the correct option instead.
- When the Pinnacle 8th books were merged (December 2026), 418 Maths and Reasoning answers from the original import turned out to be wrong and were corrected. Older questions not found in those books may still contain wrong answers at a similar rate (about 8% for Maths and 14% for Reasoning among the questions that could be checked).
- English Reading Comprehension and Cloze questions whose passage is printed separately, and figure-based Reasoning questions, are not extracted yet.
