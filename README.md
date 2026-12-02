# DevNet Quest

DevNet Quest is a single-page reviewer for the 421 original CS0016 DevNet questions. Answer one question at a time, practice a module, or take a randomly sampled mock exam. The app runs entirely in the browser.

## Run locally

Use Node.js 22.18 or later. From the project directory, run the following in Git Bash, macOS Terminal, or a Linux shell.

```bash
npm ci
npm run dev -- --open
```

Vite prints the address, normally `http://127.0.0.1:5173/`. In PowerShell, use `npm.cmd` in place of `npm` if script execution is restricted. Press Ctrl+C to stop the server.

## Practice and mastery

- **All** draws from the entire original bank. The module pills narrow the pool. The supplied catalog assigns all 421 questions to **M1–M8**. **M0** has zero questions.
- Pick a numbered answer to receive immediate feedback. For a multi-select or matching question, complete your selections and check the answer. Available explanations and per-choice study notes appear after grading. The card identifies disputed keys when you review the answer.
- **Unseen** means you have never completed the question. **Familiar** means you have attempted it and are still working toward mastery. Two consecutive correct answers to the same question make it **mastered**. Getting a mastered question wrong returns it to familiar.
- A wrong answer adds the question to **Missed** and schedules it again after three intervening cards when the selected pool is large enough. It leaves Missed when you master it.
- The streak counts consecutive correct answers across questions. Every tenth correct answer earns a small celebration. A module pill gains its mastery badge when you master every question in that module.
- Use **1–9** to choose a numbered answer and **Enter** or **Space** to check or advance. Matching rows also support native keyboard selection. Use the top-bar theme control to switch between paper and dark themes.

## Mock exams

Choose **All** for a mixed-module exam, or select a module or Missed to practice that pool under exam conditions. Turn on **Mock Exam**, choose the number of questions, and start. Each exam samples that many distinct questions from the selected pool. Your selections are saved as you go. Grading and mastery updates happen when you finish the exam. The inline summary shows the score, and **Review missed** opens each incorrect response with its answer feedback.

Progress, theme, current card, exam selections, and review position are saved in localStorage for this browser profile and site address. Reopen the app at the same address to resume. Existing progress for matching original question IDs carries forward from the previous version.

## Question files and first use

The app reads its course catalog, module index, and supplied choice notes as delivered. It first checks for an existing cached bank. In development, an existing private `local-data/questions.json` also works directly. To use a personal copy, place the existing bank JSON at that path before running Vite.

On a fresh public deployment, the browser downloads the pinned reviewer files from GitHub and caches the bank locally. The first load on each new browser profile needs access to GitHub. The private JSON stays outside the published build. The original source also contains 157 bonus questions. This reviewer uses the 421 originals. The private development copy includes preformatted exhibits and has gaps in raster diagrams. The card shows the supplied availability notice when an exhibit is missing. [Question data audit](DATA-AUDIT.md) · [Pinned reviewer source](https://github.com/itsriffchan/devnet-finals-reviewer/tree/254d3202eff7bb7cf8b4ba0fba59ace304d9cee5)

## Test, build, and preview

```bash
npm test
npm run build
npm run test:browser
npm run preview -- --open
```

The build type-checks the app and writes production assets to `dist/`. Preview normally runs at `http://127.0.0.1:4173/`. The browser tests serve the production build under a repository-style subdirectory. If you need to install the test browser, run `npx playwright install chromium`.

## Deploy

Publish the contents of `dist/` to any static HTTPS host. Vite uses a relative base, so the same build works at the domain root or a repository subdirectory.

For the existing GitHub Pages setup, include the rebuilt `dist/` in your own commit, then publish that directory from the committed project.

```bash
git subtree push --prefix dist origin gh-pages
```

In the repository's **Settings → Pages**, select **Deploy from a branch**, **gh-pages**, and **/(root)**. Rebuild and repeat the publish command after subsequent commits. [GitHub Pages publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
