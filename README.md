# DevNet Quest · Road to 421

DevNet Quest is a static Vite and TypeScript study game for CS0016. It loads all 421 original questions across the eight official course modules and a separate bank of 157 bonus questions. It preserves the upstream ledger of 392 assessment appearances.

## Play locally

In this delivered folder the dependencies and personal question bank are already present. Run this in PowerShell and Vite will open the game in your browser.

```powershell
npm.cmd run dev -- --open
```

For a fresh checkout, use Node.js 22.18 or newer and run `npm ci` first. Vite prints the local URL, normally `http://127.0.0.1:5173/`. Stop the server with Ctrl+C. On macOS or Linux use `npm` in place of `npm.cmd`.

On a new browser profile the deployed site automatically downloads the three audited source files from GitHub, combines them with the course index, then opens the playable atlas. The first visit needs a connection to GitHub. Later visits reuse the browser’s saved bank. The development server can also read the supplied private `local-data/questions.json` directly. [Original reviewer](https://itsriffchan.github.io/devnet-finals-reviewer/) · [Audited upstream revision](https://github.com/itsriffchan/devnet-finals-reviewer/tree/254d3202eff7bb7cf8b4ba0fba59ace304d9cee5)

## Campaign and practice

Select a gemstone on the atlas to see its mission. Use the chapter controls to move around the realm and the campaign selector to switch to bonus assessments. The supplied campaigns divide into missions of 10–20 occurrences. A personal bank with fewer than ten questions forms a single smaller mission. Every mission is available from the start.

Choose **Practice → Mixed-module exam** for a shuffled 10-, 25-, 50- or 100-question exam from the original campaign. It samples across all eight modules and shuffles the resulting question order. Submit to see your score and review why each choice fits or misses the question. Each original choice has a separately authored study note alongside the available upstream explanation. The 100-question version records a boss score.

The Practice hall also offers topic, bookmarked, unanswered, redemption, randomized and endless rounds. The pool size is visible before starting. List view shows questions together. Use 1–9 to select a choice or focused matching response, and Enter to check or advance. The Journal shows progress toward three mastery credits per eligible question for the full campaign and each module. The total question counts include disputed items.

- A correct first-ever attempt earns 10 XP. The first time you master a question earns another 30 XP. Three correct answers in distinct rounds since the last mistake establish mastery.
- A wrong answer resets the combo and that question’s mastery. Replaying a question in the same round cannot advance mastery. XP already earned stays on your record.
- Combos of 5, 10 and 20 grant 5, 10 and 20 XP. Each 200 XP gains a level. The journal tracks achievements, cosmetic rewards, local-calendar streak, weak modules and topics, and boss scores.
- The first mission star requires attempting every question. The second requires at least 80% verified mastery and the third requires 100%. Disputed source keys carry warnings and stay outside the verified denominator. Items with a missing key remain unscored.

## Save or transfer progress

The game saves answers, selections, option order, session position and preferences in versioned browser storage. Reopen the same origin to resume. Use Settings to export a progress JSON. On another device, open the campaign and restore the progress JSON in Settings. Settings has a two-step reset. Larger banks use IndexedDB to preserve exhibits and the occurrence ledger.

## Recover or update the source bank

The public build contains the app, graphics, audio, module assignments and authored answer notes. Browsers acquire the original question wording, options and keys directly from the pinned upstream repository. The private question bank, course archives and design reference are excluded from Git. The source loader tries the raw GitHub file URL first, then the GitHub Contents API for the same revision. An interrupted download offers a retry and leaves existing progress in place.

The browser decodes the reviewer’s embedded diagrams alongside its question records. It also attempts to cache the separate JPEG linked from original question 318. If the image host refuses the request, the question displays an exhibit notice. The private development recovery has 57 preformatted exhibits and lacks the upstream raster dictionary. [Data audit](DATA-AUDIT.md)

To rebuild the private bank, keep the two original `CS0016_DevNet_Part*of2.zip` archives under `sources/`. Use Python 3.10 or newer with PyMuPDF. The commands below use an adjacent, new reviewer checkout and pin the audited revision.

```powershell
git clone https://github.com/itsriffchan/devnet-finals-reviewer.git ../devnet-reviewer-source
git -C ../devnet-reviewer-source checkout 254d3202eff7bb7cf8b4ba0fba59ace304d9cee5
python -m pip install PyMuPDF
python -B scripts/import_bank.py ../devnet-reviewer-source
```

The maintainer importer reads the source literals as data. It writes the private bank, regenerates the review index for browsers and updates the audit reports. Run `python -B scripts/course_catalog.py` to regenerate the module catalog from the official PDFs.

## Production build and verification

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run preview -- --open
```

The build type-checks the application and writes `dist/`. The preview serves it over HTTP, normally on port 4173. On a machine without Chromium, Edge or Chrome, install the test browser with `npx playwright install chromium` before running the browser suite.

The browser suite serves `dist/` under a repository-style subdirectory. It checks responsive layout from 320 to 1440 pixels, campaign and bonus navigation, keyboard interaction, concealed exam feedback, reload/resume, malformed imports, mute, backup and confirmed reset. Test sessions use isolated browser profiles. Private-source checks run when their local inputs are present.

## Deploy the static build

Any static host can serve the contents of `dist/`. Relative application asset URLs and hash navigation support repository subpaths. Use HTTPS or loopback HTTP. The app uses public GitHub access on the first download and requires no backend or credentials.

For GitHub Pages, commit the current production `dist/` with the project. From your committed project on your own machine, publish the static directory to a Pages branch.

```powershell
git subtree push --prefix dist origin gh-pages
```

In the repository’s **Settings → Pages**, select **Deploy from a branch**, then **gh-pages** and **/(root)**. Rebuild, commit and repeat the subtree command to deploy an update. [GitHub Pages publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
