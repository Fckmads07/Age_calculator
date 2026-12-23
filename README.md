# Age Calculator

Small web page in HTML, CSS and JavaScript that shows your age as the number of orbits Earth has completed around the Sun since your birth date, rendered on a full-screen hand-projected 3D canvas.

![Twenty orbits around the Sun](screenshot.jpg)

Each turn of the spiral is one year of your life, and its colour changes every ten years. The page also shows the extra months and days, the total number of days and the days left until your next birthday. No library: the 3D is projected by hand on a 2D canvas.

## Use it

Open `index.html` in a browser, pick your birth date and press **Calculate Age** (or Enter).

- Born on February 29? Your birthday counts on February 28 in other years.
- With "reduce motion" on, the result shows at once, without animation.
- Future dates and invalid dates show a message instead of a negative age.
- The date is read in local time, so the age changes on the right day.

## Files

- `index.html`: the 3D canvas, readout and form
- `style.css`: midnight blue, solar gold, coral and glacier blue theme
- `main.js`: local date math and hand-written 3D solar system renderer
