# Foundry charge-mix and ladle-addition calculator

Finds the cheapest furnace charge that keeps every element in range, then the ladle additions that bring the
spectrometer reading to aim. It runs in the browser with no server and no account. Part of **Open MSME**, a set of
free tools for micro and small businesses in India and the Philippines.

## What it does

1. **Materials.** You enter each charge material and ladle addition: price per kg, metal yield and analysis.
2. **Grades and furnace.** You enter min, aim and max for each element, and your own furnace recovery and pick-up.
   C, Si, Mn, S, P, Cu and Cr are listed; add others, such as Mg, Ni or Zn, by symbol.
3. **Charge mix.** A least-cost solver returns the weight of each material for the liquid metal you want, inside every
   range (less a safety margin) and inside your "at least" and "at most" weights. If no mix fits, it names the
   elements that miss and gives no weights.
4. **Ladle.** From the reading and the weight of metal in the ladle, it works out the additions together, so the carbon
   in ferromanganese and the metal each addition brings are counted. Elements it cannot bring to aim are named.
5. **Saved recipes.** Each recipe is saved under its grade with a copy of the prices, analyses, ranges and recoveries
   behind it. If any of these change later, the recipe is marked. Results print; a backup file downloads and restores.

## Who it's for

Grey and ductile iron foundries, non-ferrous foundries and small melting units that make up the charge by habit.

## The rules it uses

No law, standard, rate or deadline is built in, and nothing is quoted from one. The method is a mass balance:

| Quantity | Formula |
|---|---|
| Element reaching the bath, kg | weight × analysis × recovery |
| Liquid metal, kg | sum of weight × metal yield |
| Predicted analysis in the furnace, % | element kg ÷ liquid metal × 100 + pick-up |
| Analysis after the ladle, % | (ladle metal × reading + element kg added) ÷ (ladle metal + metal added) |
| Working range | min and max, each moved inwards by margin × (max − min); a blank min stays at 0 |

The solver minimises cost by the simplex method. The ladle solver takes, in this order, the least distance out of
range, the least distance from the aims (each divided by the width of its range), and the least cost. All arithmetic is
in exact fractions, not floating point. Weights are rounded half up to your weighing step, and the analysis and cost are
worked out again from the rounded weights. Each line of cost is rounded half up to the paisa or centavo, and the total
is the sum of the lines.

## Ways it could mislead, and what it does about them

| Risk | What the tool does |
|---|---|
| A missing analysis, recovery, pick-up or reading is taken as zero | Stops and names the blank. 0 has to be typed. |
| An impossible charge is shown as a recipe | Shows no weights, only which element misses and by how much. |
| The cheapest mix sits on a limit, or rounding the weights moves it out | Safety margin; checks again at the rounded weights; refuses to save if out; says when rounding used up part of the margin. |
| Guessed melt losses look like facts | Ships none. Refuses a metal yield that cannot be true for the analysis. |
| "Corrected to aim" when an element is too high or no alloy can raise it | Names it as above or short of aim. Never adds alloy to dilute it. |
| A small ladle addition rounds to nothing, or rounding takes an element off aim | Judges the rounded weights, names the element and says to use a finer step. |
| An old result or reading is used for a new heat | Any change removes the result. The reading and ladle weight are not stored. Saved recipes list what changed. |

## Install and run

Open the live page, or serve this folder:

```sh
python3 -m http.server 8137 --bind 127.0.0.1
```

Then visit <http://127.0.0.1:8137/>. Run the tests with `node --test` (Node 20 or later). There is nothing to install.

## Scope and accuracy

- Every result is a prediction from the figures you enter. Take a spectrometer sample before tapping, and another after
  the additions, before you pour.
- One furnace recovery per element is used for the whole charge. In practice an alloy and scrap can lose different shares.
- It does not work out carbon equivalent, manganese-to-sulphur balance, structure, hardness, chill or slag, or the
  temperature that cold additions take out.
- It does not model sulphur removal by magnesium or slag, or the fade of magnesium and inoculant.
- Metal left in the furnace has already had its losses, but the furnace recovery is taken off every material. "How it
  works" shows how to enter it so that this cancels out.
- The recipe is the cheapest before rounding to your weighing step.
- After the ladle, an element within a twentieth of its range from the aim counts as at aim. That figure is this tool's own.
- The margin of 10% and the weighing steps of 1 kg and 0.1 kg are starting values chosen for this tool, not from a standard.
- The currency button changes the sign only. Prices are not converted.
- Data is kept only in this browser on this device. Anyone who can use this browser profile, or who has the backup
  file, can read your prices and recipes. The tool makes no network calls.

MIT licensed.
