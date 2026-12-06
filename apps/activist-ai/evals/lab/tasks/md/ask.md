Write `md.mjs`, an ES module exporting `render(markdown)`, which returns the HTML for a Markdown string as the CommonMark spec (version 0.31.2) defines it. No dependencies: plain JavaScript and Node's built-in modules only.

`tests.json` holds 326 of the spec's examples (the Markdown, and the exact HTML it must give), and `node test.mjs` runs them: it prints how many pass in each section, the first failures, and on its last line {"pass":n,"total":m}. The HTML must match exactly. The spec's other 326 examples are held back and will be used to judge the result, so special-casing the inputs you can see is pointless: write a real parser.

`entities.json` in this folder maps every HTML entity name to its characters (`{"amp":"&","copy":"©",…}`, 2,125 names): load it from `md.mjs`, do not type the table out.
