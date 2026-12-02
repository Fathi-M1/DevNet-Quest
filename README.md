# DevNet Quest

Restore a network of 421 pixel servers by answering the original CS0016 DevNet questions. Pip, your ten-server network, the Data Center, Boss rounds, settings and the Master ending share one page. The game runs in a browser and saves automatically on this device.

## Run locally in Git Bash

Use Node.js 22.18 or later. From the repository root, install dependencies on first use and start Vite.

```bash
npm ci
npm run dev -- --open
```

Vite prints the local address, usually `http://127.0.0.1:5173/`. Press Ctrl+C to stop it.

## Play

- The first network contains questions 1–10. Three consecutive correct answers to a question move its server to the Data Center. At seven or fewer active servers, up to three new ones join in source order.
- A mistake resets that server’s bars. Its retry follows two intervening questions whenever the remaining pool permits. Weaker servers appear more often. Region selection applies to new arrivals. All 421 source questions belong to M1–M8. M0 has zero questions.
- Use **1–9** for numbered choices and **Enter** or **Space** to submit or advance. Single-answer practice grades immediately. Multi-select and matching use an explicit submission. Matching supports native selection and numbered keyboard input. Grading uses the supplied keys and preserves disputed-key notes. Answer feedback can include an existing source explanation or supplied per-choice study notes.
- Correct answers earn Bandwidth. Uptime multiplies earnings and awards an automatic Failover Link every 20 consecutive correct answers, up to three held. A Failover Link protects uptime on a miss while that server still loses its bars.
- **F** buys Packet Filter, **P** buys Ping, **T** buys Traceroute, and **R** buys Retransmit. The controls below the card show their costs. Traceroute gives up the mastery bar for the current answer. Use Retransmit immediately after a mistake, once per refill.
- Every 30 first-time masteries unlock one optional ten-question Outage Boss. At the end, 8/10 earns 200 Bandwidth. Missed servers fall to two bars and return for repair. The regular question resumes after the round.
- Master every server to light the map gold and see your session summary. A perfect run takes 1,263 correct practice answers. A reload resumes the same run, including a Boss or an unfinished multi-select answer.

Settings includes sound, motion and a confirmed reset. Sound starts off. The reduced-motion preference on your device always takes precedence. A reset clears the game and returns to question 1. It keeps the cached bank for the next run.

## Data and storage

The app validates and reuses the original question files, module index and choice notes. The local development server can read an existing `local-data/questions.json`. On a fresh public deployment the browser downloads the original reviewer from its pinned GitHub revision and caches the bank. First use on that browser needs a working GitHub connection. The private question JSON and course archives stay outside the published build. Read the audit for source provenance, diagrams and known disputes. [Data audit](DATA-AUDIT.md)

The new game saves to `devnetquest-game-v2` in localStorage after each answer, selection, purchase and settings change. The earlier two-answer reviewer has its own save. The game starts at server 1 with the new three-bar rules. [Game rules and rank thresholds](GAME-SPEC.md)

## Test and build

```bash
npm test
npm run build
npm run test:browser
```

The unit suite covers game rules, the complete 421-server ending, scoring and data integrity. The browser suite tests the production build under a repository-style subdirectory in isolated browser profiles. It checks keyboard interaction, mobile widths, power-ups, Boss grading, the ending and reset. The source-acquisition tests use the pinned source capture when available. If no supported Chromium browser is installed, run `npx playwright install chromium` first.

## Deploy

The production output is `dist/`. Preview it locally with `npm run preview -- --open`. Vite retains its relative base for static hosts and GitHub Pages subdirectories. Serve the contents of `dist/` from your existing static host. For the repository’s Pages-branch workflow, include the rebuilt `dist/` in your own commit and then run the following from that commit.

```bash
git subtree push --prefix dist origin gh-pages
```

Use `gh-pages` and `/(root)` as the Pages publishing source. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
