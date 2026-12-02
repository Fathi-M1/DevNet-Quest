# DevNet Quest · Road to 421

DevNet Quest is a static Vite and TypeScript study game for CS0016. The original campaign has 421 question occurrences across eight course modules and a cross-module review group. The bonus campaign has 157 playable assessment questions. The local bank also preserves the upstream ledger of 392 assessment appearances.

## Play locally

In this delivered folder the dependencies and personal question bank are already present. Run this in PowerShell and Vite will open the game in your browser.

```powershell
npm.cmd run dev -- --open
```

For a fresh checkout, use Node.js 22.18 or newer and run `npm ci` first. Vite prints the local URL, normally `http://127.0.0.1:5173/`. Stop the server with Ctrl+C. On macOS or Linux use `npm` in place of `npm.cmd`.

The development server reads `local-data/questions.json` when present. The deployed application shows the eight official modules and a bank import button until the learner imports a personal copy. In **Settings → Question bank**, choose `local-data/questions.json`. Imports stay in that browser profile. A previously imported bank takes precedence over the development file.

## Campaign and practice

Select a gemstone on the atlas to see its mission. Use the chapter controls to move around the realm and the campaign selector to switch to bonus assessments. The supplied campaigns divide into missions of 10–20 occurrences. A personal bank with fewer than ten questions forms a single smaller mission. Every mission is available from the start.

The Practice hall offers topic, bookmarked, unanswered, redemption, randomized, endless, 10/25/50-question sets and the 100-question boss exam. The pool size is visible before starting. List view shows the questions together. Use 1–9 to select a choice or a focused matching response, and Enter to check or advance. In exam mode, submit the round to see keys, explanations, disputes and answer diagrams.

- A correct first-ever attempt earns 10 XP. The first time you master a question earns another 30 XP. Three correct answers in distinct rounds since the last mistake establish mastery.
- A wrong answer resets the combo and that question’s mastery. Replaying a question in the same round cannot advance mastery. XP already earned stays on your record.
- Combos of 5, 10 and 20 grant 5, 10 and 20 XP. Each 200 XP gains a level. The journal tracks achievements, cosmetic rewards, local-calendar streak, weak modules and topics, and boss scores.
- The first mission star requires attempting every question. The second requires at least 80% verified mastery and the third requires 100%. Disputed source keys carry warnings and stay outside the verified denominator. Items with a missing key remain unscored.

## Save or transfer progress

The game saves answers, selections, option order, session position and preferences in versioned browser storage. Reopen the same origin to resume. The journal distinguishes unique questions from lifetime attempts. Use Settings to export a progress JSON. On another device, import the same bank first, then import the progress JSON. Settings has a two-step reset. Larger imported banks use IndexedDB to preserve exhibits and the occurrence ledger.

## Recover or update the source bank

The upstream repository has no redistribution license in its inspected root or README. The private question bank, supplied course archives and design reference are excluded from Git. The public build contains the app, its original graphics and sounds, and the course index. Keep a personal copy of `local-data/questions.json` when transferring the project.

The supplied recovery includes the source keys, matching pairs and 57 preformatted text or code exhibits. The web reader omitted the inline raster dictionary, and the source host blocked retrieval of a separate JPEG. Notices identify exhibit-dependent questions in the recovered copy. A full upstream checkout lets the importer read the original image dictionary and attempt linked image downloads. The importer embeds available diagrams directly in the resulting private JSON. Details of the source revision, integrity checks, disputed keys, module mapping and retrieval limits are in the [data audit](DATA-AUDIT.md).

To rebuild the private bank, keep the two original `CS0016_DevNet_Part*of2.zip` archives under `sources/`. Use Python 3.10 or newer with PyMuPDF. The commands below use an adjacent, new reviewer checkout and pin the audited revision.

```powershell
git clone https://github.com/itsriffchan/devnet-finals-reviewer.git ../devnet-reviewer-source
git -C ../devnet-reviewer-source checkout 254d3202eff7bb7cf8b4ba0fba59ace304d9cee5
python -m pip install PyMuPDF
python -B scripts/import_bank.py ../devnet-reviewer-source
```

The importer reads upstream data without executing its scripts. It writes the private bank and regenerates the audit reports. Run `python -B scripts/course_catalog.py` to regenerate the public module index from the official PDFs. To use an existing reviewer checkout, pass its directory to the bank importer. In a deployed browser, reimport the generated JSON in Settings.

For a custom bank, Settings accepts a question array or an object containing a `questions` array. IDs must be unique and stable. Supply `sourceId`, `sourcePath`, `bank` (`original` or `bonus`), `module`, `topic`, `type`, `prompt`, `options` with stable IDs and text, and `correctOptionIds` or explicit `null`. Supported types are `single`, `multiple`, `true-false`, `match` and `order`. For matching, provide `matchPrompts` and a key ordered by left-hand prompt. Set `shuffleSafe` only when reordering preserves meaning. Use local relative paths hosted with the site or embedded raster data for exhibits. See [the normalized types](src/engine/model.ts) and [the data contract](DATA-CONTRACT.md).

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

Any static host can serve the contents of `dist/`. Relative asset URLs and hash navigation support repository subpaths. Use HTTPS or loopback HTTP. The app needs no backend, credentials or external runtime assets.

For GitHub Pages, commit the current production `dist/` with the project. From your committed project on your own machine, publish the static directory to a Pages branch.

```powershell
git subtree push --prefix dist origin gh-pages
```

In the repository’s **Settings → Pages**, select **Deploy from a branch**, then **gh-pages** and **/(root)**. Rebuild, commit and repeat the subtree command to deploy an update. [GitHub Pages publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
