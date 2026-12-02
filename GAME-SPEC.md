# DevNet Quest game rules

## Network

The game starts on source question 1 with the first ten original questions online. Each question has three signal bars. A correct answer adds one bar, except when Traceroute revealed the explanation. Three bars master the server and move it into the Data Center. A wrong answer clears its bars and schedules a retry after two intervening submissions. A second consecutive appearance is allowed only when one server remains. When there are too few alternatives to satisfy both spacing constraints, avoid a consecutive repeat first, then take the earliest pending retry.

Choose among eligible servers with weights of 3, 2 and 1 for zero, one and two bars. Due retries take priority. When the active pool drops to seven or fewer, bring up to three unseen servers online in original data order. Region selection filters admissions and keeps active servers and scheduled retries in place. Boss demotions return ahead of fresh servers. Displaced servers keep their progress and return as capacity opens. The network capacity is ten.

## Uptime, Bandwidth and ranks

Uptime counts consecutive correct practice answers. A mistake consumes one held Failover Link to protect uptime, or resets uptime to zero if there are no links. The question’s bars reset in either case. Award one link at every multiple of 20 uptime, with a capacity of three. Track the best uptime.

| Uptime after the answer | Multiplier | Correct-answer Bandwidth |
| --- | --- | --- |
| 1–4 | 1× | 10 |
| 5–9 | 1.5× | 15 |
| 10–19 | 2× | 20 |
| 20+ | 3× | 30 |

Mastery adds a flat 50 Bandwidth. Mastering a server marked with a previous mistake pays a flat 75 mastery reward. Both rewards are in addition to the correct-answer payment. Spending reduces the wallet. Rank follows lifetime earnings.

| Rank | Requirement |
| --- | --- |
| Packet | 0 Bandwidth earned |
| Frame | 250 earned |
| Switch | 750 earned |
| Router | 1,800 earned |
| Firewall | 4,500 earned |
| Architect | 9,000 earned |
| DevNet Master | All 421 servers currently mastered |

## Power-ups

| Power-up | Cost | Effect |
| --- | --- | --- |
| Packet Filter (F) | 40 | Hide up to two incorrect single-answer choices, or one incorrect multi-select choice. Preserve the remaining choices’ original numbers. |
| Ping (P) | 25 | Show the actual module and a key term taken from the supplied explanation or question. Fall back to the module alone. |
| Traceroute (T) | 60 | Reveal the supplied explanation before answering. A correct response earns its usual Bandwidth and uptime, with no mastery bar. A mistake still resets the bars. |
| Retransmit (R) | 150 | After a mistake, restore the previous bars, uptime and any Failover Link consumed. Keep the recorded attempt and retry. Usable once between actual pool refills. |

Each unavailable or already-used power leaves the wallet untouched. Boss rounds disable all four powers.

## Badges, Boss and ending

The nine badges track the first correct packet, 10 uptime, first Failover Link, 50 uptime, ten distinct redeemed servers, one fully restored populated region, 211 mastered, ten consecutive unassisted correct answers, and all 421 mastered. The badge shelf includes each condition. Zero-question regions cannot earn a regional badge.

Every 30 distinct first-time masteries award an optional Outage Boss entry. Draw ten distinct currently mastered servers randomly. Keep answers private until the tenth is committed. Network health then loses ten percentage points per miss. A score of eight or more pays a flat 200 Bandwidth. Missed servers drop to two bars. Boss answers count toward attempts and accuracy independently of the practice uptime chain. Recovering a previously mastered server cannot create another unlock for the same milestone.

At 421/421 the map goes gold, Pip celebrates and the inline summary displays attempts, accuracy, lifetime earnings, best uptime and power-ups used. The DevNet Master emblem persists if a later Boss demotes a server. A confirmed reset clears rewards, attempts, settings and progress, and starts a new game at question 1.

## Presentation and persistence

Keep the entire game on the same document. Show a pixel-art night landscape and HUD above the active question. Render source text, options and exhibits safely in a stationary, readable card. Use existing explanations and show key disputes after grading. Default sound off. Respect device reduced-motion preferences. Use short event-driven animations for the world and feedback.

Persist all gameplay under `devnetquest-game-v2` in localStorage, including the active roster, retry deadlines, exact selections, in-progress Boss, power-up effects, settings and earned achievements. Preserve the source question and metadata files. [Data contract](DATA-CONTRACT.md)
