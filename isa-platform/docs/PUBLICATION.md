# The publication: three articles first

Step 49 (guide chapter 33). The site is two weekends; publishing something good every week, indefinitely, is the
actual work, and it is why most data publications stop after five posts. So the guide's test comes before any
code: **write three complete articles as plain documents (headline, chart description, 400 words).** If that takes
a weekend and feels good, build the site. If it takes three weeks and feels like homework, you have learned that
for the price of a weekend rather than a quarter.

Nothing for the site has been built, on purpose. The briefs below give you three subjects that come from charts
the instrument already draws, generalised away from your holdings, with the figures already computed by the
tested functions in `packages/domain`, so what you write starts from numbers that are right. The 400 words, the
argument and the voice are yours; that is the test.

Write each in a plain document. When all three exist, say so, and the site gets built.

## Brief 1 · What a 1.2% fee costs

- **Working headline (the finding as a sentence):** "A 1.2% fee takes £46,443 of a £290,986 pot."
- **Chart:** two lines over 25 years, £400 a month invested at 6.5% a year before fees and at 5.3% after a 1.2%
  annual fee. The gap between them shaded, annotated at year 25. Subtitle: "Value of £400 a month, compounded
  monthly; 6.5% a year before fees." Source line: the formula, with the date.
- **The figures** (`futureValueAnnuity`, `toPeriodRate`):

  | Year | Before fees | After a 1.2% fee | Gap     |
  | ---- | ----------- | ---------------- | ------- |
  | 5    | £28,134     | £27,325          | £809    |
  | 10   | £66,681     | £62,699          | £3,982  |
  | 15   | £119,493    | £108,496         | £10,997 |
  | 20   | £191,850    | £167,786         | £24,064 |
  | 25   | £290,986    | £244,544         | £46,443 |

  £120,000 is paid in. The fee takes 16.0% of the final pot, though it reads as 1.2%.

- **The 400 words should answer:** why a small percentage becomes a large share (it compounds, and it is charged on
  the growth as well as the money paid in); why the gap is small for a decade and then is not; what a reader
  should check on their own platform and funds.

## Brief 2 · Ten holdings, three bets

- **Working headline:** "Own ten things, one of them half the portfolio, and you really own 3.6."
- **Chart:** the effective number of holdings (1 / the sum of squared weights) as the largest of ten positions
  grows from an equal 10% to 90%, the other nine sharing the rest equally. A falling curve, annotated at 50%.
  Subtitle: "Effective number of holdings, ten positions." Axis labels spelled out.
- **The figures** (`effectiveNumberOfHoldings`):

  | Largest position | Effective holdings |
  | ---------------- | ------------------ |
  | 10% (all equal)  | 10.0               |
  | 20%              | 9.0                |
  | 30%              | 6.9                |
  | 50%              | 3.6                |
  | 70%              | 2.0                |
  | 90%              | 1.2                |

- **The 400 words should answer:** what the measure means in plain terms; why a count of holdings flatters a
  concentrated portfolio; why the curve is gentle at first and steep later; and the companion point the
  instrument makes on its Risk screen: the holding carrying the most risk is not always the largest.

## Brief 3 · The arithmetic of a fall

- **Working headline:** "A 29% fall needs a 41% rise to get back."
- **Chart:** the gain needed to recover against the size of a fall, from 0 to 80%. A curve that steepens:
  annotated at 10% (11.1%), 29% (40.8%) and 50% (100%). Subtitle: "Rise needed to return to the previous peak."
- **The figures** (`recoveryNeeded`):

  | Fall | Rise needed to recover |
  | ---- | ---------------------- |
  | 10%  | 11.1%                  |
  | 20%  | 25.0%                  |
  | 29%  | 40.8%                  |
  | 34%  | 51.5%                  |
  | 50%  | 100.0%                 |
  | 80%  | 400.0%                 |

- **The 400 words should answer:** why losses and gains are not symmetric; why the instrument draws drawdown
  "below the running peak" rather than as returns; what that means for how much of a fall a person can sit
  through. Avoid predictions: the arithmetic is the article.

## When the site is built

These come from the guide and from the instrument's own decisions; they are recorded here so they are not
re-argued later.

- **A separate app, `apps/hexbin`, in Astro**, sharing `packages/domain` (the formulas) and `packages/ui` (tokens
  and chart components). Server-rendered HTML, no JavaScript except the charts that ask for it (islands), MDX so a
  chart is a component dropped into prose.
- **Incapable of reaching the portfolio, not configured not to.** Separate deployment, no database credentials,
  no API. It reads only build-time data files checked into its folder, exported by hand from public sources.
  The export stays manual: every published chart is one you decided to publish.
- **Charts that work without you.** The title is the finding as a sentence; a subtitle says what is plotted and
  in what units; a visible source with a date; one annotation marking the article's point; axis labels spelled
  out.
- **Social cards** generated at build time with satori: the same chart at 1200 × 630, the headline, the mark.
- **Accessibility and budgets carry over:** every chart with its generated label and table view; axe on every
  page in CI; the same contrast-validated tokens.
