# Flash Bracket

**Can a vapor fraction be wrong by 25 percentage points with a residual of just −2.5 × 10⁻¹³?** Yes. When equilibrium ratios approach one, a nearly flat Rachford–Rice equation makes the residual a poor measure of split error.

[Try the worksheet](https://4onv.github.io/flash-bracket/) · [Download the offline HTML](https://github.com/4onv/flash-bracket/releases/latest/download/index.html) · [Get both examples and the CLI](https://github.com/4onv/flash-bracket/releases/latest)

Flash Bracket checks a simulator's reported molar vapor fraction β against supplied equilibrium ratios K and their allowed ranges. Run it locally from a browser or a regression test. No packages, uploads or account required.

![Synthetic near-unity example showing a reported 0.5 outside a band around 0.25](preview.png)

## Try three reports with the same feed

Open the [synthetic example](synthetic.csv). Change **Reported β** and choose **Check vapor fraction**.

| Reported β | Verdict | Interpretation |
| --- | --- | --- |
| 0.50 | outside | Even the all-high K case only reaches about 0.35. |
| 0.30 | bounds-only | Varying the K values within their supplied ranges can explain the difference. |
| 0.25 | nominal | The nominal calculation reproduces the split exactly. |

The two K values are 1 ± 0.000001. Each input interval extends only 0.0000000000001 on either side. That narrow input range still allows roughly **15% to 35%** vapor. The interval is a deterministic sensitivity exercise. It carries no statistical confidence level.

For an independent check, choose **Published · three components**. The [chemicals flash_inner_loop example](https://chemicals.readthedocs.io/chemicals.rachford_rice.html) returns about 0.6907302627738544. Flash Bracket encloses it between **0.690730262773 and 0.690730262774**. [Reference input](reference.csv) uses the example's three feed fractions and K values with fixed bounds.

## Did rounding change the verdict?

Choose **Synthetic · rounded K export** or run `node flash.js rounded.csv 0.505 0`. For this equal feed the nominal split is 0.5. The supplied 0.505 becomes possible once you account for the printed precision.

```csv
component,feed_mol,K_rounded
Light,0.5,2.00
Heavy,0.5,0.50
```

Use the three-column header only for K values **rounded to nearest**. The last written digit sets the step independently for each row. The check expands 2.00 to [1.995, 2.005] and 0.50 to [0.495, 0.505]. It includes both tie endpoints conservatively. Keep trailing zeros. The JSON report retains the original K strings in row order under `rounding.K_rounded` alongside the expanded bounds in `inputs`. Feed amounts remain fixed.

This input accepts up to 23 decimal places so half a step fits the exact grid. Both endpoints must be positive and at most 10¹². For truncated data, stripped zeros or asymmetric intervals, supply explicit bounds instead.

## Check your own result

Export one state, using the same equilibrium model, composition basis and conditions throughout. Paste an unquoted CSV or tab-separated table with this exact header. These rows are synthetic.

```csv
component,feed_mol,K_low,K,K_high
Light,0.500000125,1.0000009999999,1.000001,1.0000010000001
Heavy,0.499999875,0.9999989999999,0.999999,0.9999990000001
```

- **feed_mol** accepts nonnegative molar amounts. Mole fractions work as amounts on a one-mole basis. The program normalizes the amounts by their sum. Check that you included all components.
- **K** is vapor mole fraction divided by liquid mole fraction for that component. Supply positive ordered limits. Repeat K across all three columns for an exact-input check. Set bounds explicitly if the export rounded the ratios.
- **Reported β** and **absolute tolerance** are fractions from 0 to 1 with up to 12 decimal places. The default tolerance is 0.000001. Choose a tolerance appropriate to the export.
- Use 1–64 uniquely named components and a file up to 50 kB. Names start with an ASCII letter and allow letters, digits, spaces, parentheses, dots, underscores and hyphens up to 48 characters. Use plain decimals up to 10¹² with at most 24 decimal places for amounts and K. No exponents or missing fields.

Save the JSON report to keep the exact decimal inputs, tolerance and decision. The release HTML runs alone. When using a source checkout, keep `flash.js` beside `index.html`.

## Script a regression check

Use Node.js 22 or 24. The release includes the standalone CLI and all three CSV files.

```sh
node flash.js synthetic.csv 0.5 > mismatch.json   # expected exit 1
node flash.js synthetic.csv 0.3                   # bounds-only, exit 0
node flash.js reference.csv 0.690730262774 0.000001
node --test                                       # from a checkout
```

Usage is `node flash.js FILE REPORTED_BETA [ABS_TOLERANCE]`. Exit **0** means compatible with at least one allowed split. Inspect `verdict` for a stricter nominal-only policy and `nominal.phase` for indeterminacy. Exit **1** means outside the supplied limits. Both emit JSON. Exit **2** reports invalid input or a file error on stderr. Decimal values are strings.

## How the bracket works

For normalized feed amounts zᵢ, evaluate

```text
F(β) = Σ zᵢ (Kᵢ − 1) / (1 + β (Kᵢ − 1))
```

Each denominator is positive on [0, 1]. The derivative in β is the negative sum of zᵢ times the squared ratios in this formula. Thus F decreases strictly unless every positive-feed K equals one. In that degenerate case every split is possible. Otherwise F(0) ≤ 0 selects the liquid endpoint and F(1) ≥ 0 selects the vapor endpoint. Equality denotes the respective bubble or dew limit.

For an interior root, integer rational sign tests bisect the interval on a grid of 10⁻¹². Each displayed bracket encloses the root, with width at most one grid step. The plotted point is a visual approximation. The nominal residual is rounded for display.

Increasing a component K increases F at fixed β because its partial derivative is zᵢ divided by the squared denominator. The all-low and all-high solutions therefore bound every split for independent input intervals. To check the reported tolerance window, evaluate these extreme residuals at the opposite ends of that window, clipped to [0, 1]. This tests compatibility directly, avoiding decisions based on rounded bracket endpoints.

**Scope.** This is a fixed-K inner-loop check for a vapor and a liquid. It cannot establish phase stability, calculate K from pressure and temperature, enforce correlations between K values, or qualify a process for operation. The allowed range may be wider than a thermodynamic model can realize.

[Research and alternatives](docs/research-2026-12-18.md) · [MIT license](LICENSE)
