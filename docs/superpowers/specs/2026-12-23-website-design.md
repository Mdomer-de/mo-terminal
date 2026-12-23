# M-O Terminal website: design

Status: approved by Mo on 23 December 2026, changed the same day (see "Changes after approval").
Mockup (the reference for look and wording): `docs/superpowers/mockups/separate-pages-v1/index.html`,
also at https://claude.ai/artifact/JmW3Wn4WyDk5r7SiiCL8qA (private to Mo).

## Changes after approval

Mo tried the first build and asked for the missing pages now, not in later releases:
- **Everything ships together as v0.3.2**: Terms explained, What it answers and the Terminal page included.
- **Terminal** (`/terminal`) explains: a start page describing every panel, then the six questions one by one.
- **Dashboard** is the name of the full panels (`/terminal/panels`). Menu button and links say "Open the dashboard".
- `/terms` opens with a list of all 27 terms; the VaR demo has its own address, `/terms/value-at-risk`.
- The page links stay visible in narrow windows; only phones get a Menu button.

Where the sections below say otherwise, this list wins.

## 1. Why

Today a visitor lands straight in the dark, dense terminal. Someone without finance training cannot tell
what it is, who made it or what the numbers mean. Mo wants a proper website that a layman understands, at
the quality of a €100–200K agency project, with the terminal inside it.

**It works if** a visitor with no finance knowledge can say, after two minutes: what this is, that it
covers one example portfolio of twelve holdings, and what one number (for example VaR) means.

### Goals
- A plain-language website around the terminal, as separate pages rather than one long scroll.
- Every technical term explained: what it means, how it is calculated, where it misleads.
- An honest scope, stated early: one example portfolio, not the whole stock market.
- Mo's own story.

### Not goals
- No change to any risk number or formula. No new models.
- No accounts, sign-up, payments, tracking, newsletter or contact form.
- No German version, no blog, no dark/light switch.

### It fails if
- it looks like a paid product. The words "Pro", "Simple", "upgrade" and "plan" (as a paid tier) never appear;
- it promises more than the twelve holdings;
- a plain sentence and the terminal show different numbers for the same thing;
- the full terminal loses a function, or an old link stops working.

## 2. What Mo decided

| Decision | Choice |
|---|---|
| Colours | White background with amber (chosen over blue and green) |
| Structure | Separate pages, not one long scroll |
| Naming | One "Terminal". No Simple/Pro names or switch |
| Terms | A page explaining every term and how it is calculated |
| Scope | Say clearly that it analyses this one portfolio |
| Story | Mo's own words, tidied; Bloomberg and Aladdin named there |

Claude Code's calls, shown in the mockup: "12 holdings", because three of them are funds; six questions in
the same order on the questions page and in the terminal; the full terminal keeps its dark look.

## 3. Approaches

| | A. Pages around the terminal, one site | B. A second website that links to the terminal | C. Fixed text pages |
|---|---|---|---|
| Numbers | The same data and maths as the terminal, updated every night | Would have to be copied over, and can drift apart | Typed in by hand, wrong the next day |
| Cost | The terminal moves to a new address | Two sites to host, test and update | Quickest to build |
| Visitor | One smooth site | A jump between two sites | Looks good until someone compares numbers |

**Chosen: A** (Claude Code's call; Mo decides on outcomes and left the technique open). It is the only one
where the explanation and the terminal can never disagree.

## 4. Pages

Every page has the same menu (current page marked), a footer with "Educational tool. Not investment advice",
the not-affiliated line and the price date, and a "Next" link that walks a new visitor through in order.

| Page | Address | Content |
|---|---|---|
| Home | `/` | Headline, scope in bold, five-year chart with a slider, buttons "Open the terminal" and "See the 12 holdings" |
| What it answers | `/answers` | Six questions, each with one sentence, a small chart, "See it in the terminal" and "How it's calculated" |
| What's inside | `/holdings` | The twelve holdings as blocks sized by today's share, grouped German companies, US companies, funds |
| Terms explained | `/terms` | Value at Risk step by step, then eight groups of terms, with search |
| Why it exists | `/why` | Mo's story and who it is for |
| What's next | `/next` | The open roadmap items as questions, in roadmap order |
| Terminal | `/terminal` | The six questions, one at a time, each with its own address |
| All panels | `/terminal/panels` | The full terminal as it is today: command bar, codes, four panels |
| Portfolio | `/portfolio` | Unchanged |

**Six questions:** Is it growing? How bad can a bad day get? How far has it fallen? What if 2008 happened
again? Do the holdings move together? What's in it?

**Length:** at 1366 × 768 a page fits one screen or needs a short scroll (at most about 20% more). Opening a
term may go further. On a phone, pages scroll; the menu becomes a button.

### Terms explained
- 27 terms in eight groups: Growth, Ups and downs, Bad days, Big falls, Crises, Moving together, Checking the
  model, Savings plans. The wording is in the mockup.
- Each entry has: name, plain name, today's value, what it means, how it is calculated (numbered steps with
  the portfolio's real numbers), the formula, what to watch out for, and the code to type in the terminal.
- Each group and each term has its own address, so Mo can link to one term.
- The VaR demo lines up all real days from worst to best, with a slider from 90% to 99%.
- The savings-plan terms use a small made-up example and say so.

### Mo's story (final text)
> I wanted to practise with the tools professionals use. Then I found out what terminals like Bloomberg or
> Aladdin cost. They are made for big firms, and far too expensive for someone who just wants to learn. So I
> thought: let's just build one.
>
> I researched how they do it: the core ideas behind a terminal and the finance methods inside it. Then I
> decided to build mine with Claude Code.
>
> It was also a challenge to myself. I wanted to learn what a good portfolio looks like, and to see how good
> a terminal I could build.
>
> Mohammed Omer Khan. Designed and directed by me, built with Claude Code.

## 5. Rules for numbers and sentences

1. **One source.** Every number on every page comes from the same nightly data and the same calculations as the
   panels. Nothing is typed in by hand. The mockup's figures are those of 23 December 2026.
2. **Same number, same basis.** A plain answer equals the panel it links to. "Is it growing?" uses five years,
   bought once and held (as on the Portfolio page). Bad days, falls and moving together use three years with
   constant shares (as in the risk panels). "What's in it?" uses today's shares (Portfolio page). The crisis
   question uses the starting shares, the stress panel's default. The page says which period applies.
3. **Sentences follow the data.** Wording must stay true when numbers change: the portfolio trails the market,
   is below what was put in, or has not recovered from its fall. Each sentence has a version for each case, and
   the headline "beat the market" appears only when it did.
4. **Example or own list.** Home, What it answers, What's inside and Terms always show the example portfolio. The
   Terminal shows the visitor's own list if they loaded one. Its scope line then reads "Analysis of your own
   list: 8 holdings", with a link back to the example. A holding without a known name shows its ticker. If the
   visitor changed the period, the amount or the benchmark, the Terminal's answers follow and say so; the website
   pages always use the standard settings.
5. **Waiting and failing.** The example loads from saved data without waking the engine. Stress tests of an own
   list need the engine, so the page says it is waking up. If data is missing, the page says which and keeps the
   text readable. An estimated holding is always labelled. In 2008 that
   is the German stocks fund, so the 2008 answer needs one line the mockup does not have yet.

## 6. Look

- White, black and amber (`#ffb000`); red only for losses. On white, amber text uses the darker `#8a5a00`.
- IBM Plex Sans Condensed for headlines, IBM Plex Sans for text, IBM Plex Mono for codes and formulas only.
- The one bold element is the amber chart on Home. Everything else stays quiet: no card grids, no decoration.
- The full terminal and the Portfolio page keep the current dark design. They gain a link back to the website.
- Text contrast meets WCAG AA. Everything works by keyboard and with a screen reader, and respects reduced
  motion.
- No logos. Other companies' product names appear only in Mo's story.

## 7. Old links

- `/?go=VAR` and every other `/?go=…` link opens the same view at its new address.
- The keyboard shortcuts, command bar and saved layouts keep working in "All panels".
- A visitor's saved holdings and settings are kept.
- Someone who bookmarked the old address lands on Home, one click from the terminal.

## 8. Releases

Three releases, each complete on its own and each waiting for Mo's OK:

1. **v0.3.2 The website.** Home, What's inside, Why it exists, What's next. The full terminal moves to its new
   address; "Open the terminal" leads there for now. The menu shows only pages that exist.
2. **v0.3.3 Terms explained.** All terms and the VaR demo.
3. **v0.3.4 The questions.** What it answers and the six questions in the terminal, with links both ways.

v0.4 (factor models) comes after these unless Mo reorders. New models from then on also add their plain
question and terms.

**Project rules to update with v0.3.2:** the look section of `CLAUDE.md` (white website, dark panels), the
brand-name rule (one exception: Mo's story), the principle that every new feature ships with a plain answer
and its terms, and README screenshots.

## 9. How we check it

- All existing tests pass; none is removed. Browser tests that open the terminal use its new address.
- New tests: every page opens without errors on desktop and phone, no page scrolls sideways, every link leads
  somewhere, old `/?go=` links work, and search finds terms.
- Each plain answer is tested against the calculation behind its panel.
- Each sentence is tested for good, bad and not-yet-recovered cases.
- Every worked example in Terms is recalculated by a test from fixed data.
- The contrast test covers the new colours.
- Mo tries each release in a preview before it goes live. Best check: he shows it to one person outside
  finance and asks what it does.

## 10. Notes for the builder

- Start from `main` (v0.3.1), not from the old `v0.2` branch.
- Reuse the nightly snapshot, the holdings store and `web/lib/quant`. Do not write second versions of formulas.
- The mockup is throwaway: take its layout and wording, not its code.
- `web/app/layout.tsx` locks page scrolling and loads the dark theme for the whole site. The website pages need
  their own scrolling, light layout; the terminal keeps the current one.
- The terminal's address is assumed in `web/lib/commands.ts` (`terminalLink`), `Chrome.tsx`, `HoldingsTable.tsx`,
  `Terminal.tsx` and all eight browser test files.
- `web/lib/glossary.ts` holds the short tooltips. Terms must not contradict it; keep both next to each other.
- The text of Why, What's next and Terms should be in the page itself, so search engines and link previews can
  read it. Each page gets its own title and description.
- Left to the builder: chart technique on the light pages, component structure, exact breakpoints.
