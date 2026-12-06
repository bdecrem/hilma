# A spreadsheet in one page

Build me a real spreadsheet that runs in the browser from static files: `index.html` plus any CSS and JavaScript files it needs, in this folder. No server, no libraries or packages, nothing loaded from the internet. It has to work when I open index.html straight from the folder.

**The grid.** Columns A to Z and rows 1 to 100, letters across the top and numbers down the side. The sheet starts empty the first time it is opened.

**Entering and moving.** A click on a cell makes it the active cell (a click does not start editing). Typing on the active cell starts editing it and replaces what was there. Enter saves and moves down one row; Tab saves and moves right one column; Escape cancels the edit and leaves the cell as it was. Double-click a cell (or press F2) to edit what it already holds, with the cursor at the end. When you are not editing, the arrow keys move the active cell. Delete or Backspace clears the active cell, or every cell of the selected block. Shift+click (or Shift+arrows) selects a block from the active cell to another cell; the active cell stays where it was.

A formula bar above the grid always shows what the active cell holds: the formula itself (=A1*2) while the cell shows its result. The cell can be edited from there too.

A cell holds a number (42, -3.5), text (anything else), or a formula, which starts with =.

**Formulas.**
- Numbers, cell references (A1; lower case works too), the operators + - * / ^ with the usual precedence, unary minus, and parentheses. An empty cell counts as 0.
- Absolute and mixed references: $A$1, $A1, A$1.
- Functions, with names in any case, taking several arguments separated by commas (numbers, references, ranges like A1:B5, other functions): SUM, AVERAGE, MIN, MAX, COUNT (counts the numbers), IF(condition, then, else), ROUND(number, digits), LEN, UPPER, LOWER, LEFT(text, n), RIGHT(text, n), CONCAT. Inside a range, empty cells and text are skipped. ROUND rounds halves away from zero: ROUND(2.5,0) is 3, ROUND(-2.5,0) is -3, ROUND(1234,-2) is 1200.
- Text in double quotes ("big"), & joins text, and the comparisons = <> < > <= >= give TRUE or FALSE.
- A number shows at most 10 decimal places, without trailing zeros or thousands separators: =0.1+0.2 shows 0.3, =10/4 shows 2.5, =1/3 shows 0.3333333333, =1000*1000 shows 1000000.

**Recalculation.** When a cell changes, every formula that depends on it, directly or through any number of other cells, shows the new result at once, wherever those cells are on the sheet and in whatever order they were typed: a formula may use cells below it or to its right, or cells that are still empty. Replacing a formula with a value cuts its old links. With 100 formulas in a column, each using the one above, a change at the top reaches the bottom in well under a second.

**Errors.** When a formula cannot give a result its cell shows exactly one of these codes, and the rest of the sheet keeps working:
- `#DIV/0!` division by zero (an empty cell counts as zero);
- `#CIRC!` in every cell of a circular reference (=C1 in C1, or A1 and B1 using each other); once the loop is broken they compute normally again;
- `#NAME?` an unknown function or name, like =FOO(1) or =hello;
- `#REF!` a reference outside A1:Z100, like A101 or AA1, or into a row that was deleted;
- `#VALUE!` arithmetic on text;
- `#ERROR!` a formula that cannot be read, like =2+*3 or =(1+2.

A formula that uses a cell showing an error shows the same error.

**Editing the sheet.**
- Ctrl+C and Ctrl+V copy and paste the active cell or the selected block, the active cell being the top-left corner of the paste. Relative references in pasted formulas shift by the distance moved, as in Excel (=A1*10 pasted one row down becomes =A2*10); the parts with a $ do not shift.
- Ctrl+D fills down: in a selected block, the top cell of each column is copied into the cells below it, references shifting as in a paste.
- Insert row puts an empty row above the active cell's row and moves the rows below down one. Delete row removes the active cell's row and moves the rows below up one. Either way every formula on the sheet is rewritten so it still points at the same cells (=SUM(A1:A4) becomes =SUM(A1:A5) when a row is inserted inside that range), and a reference into a deleted row shows `#REF!`.
- Undo and Redo, many steps, with buttons and with Ctrl+Z and Ctrl+Shift+Z (Ctrl+Y too). A paste, a fill, an inserted or deleted row, a sort or an import is one step.
- Sort orders the rows of the selected block by the block's first column, smallest first: numbers in numeric order, then text alphabetically ignoring case, then empty cells. The other columns of the block move with their rows; nothing outside the block moves.
- Every shortcut works with Cmd in place of Ctrl as well.

**Keeping it.**
- The sheet is saved in the browser and is the same after a reload, formulas included.
- Export CSV downloads a file whose name ends in .csv, holding what the cells show (results, not formulas) from A1 to the last row and the last column that hold anything: fields separated by commas, a field in double quotes when it contains a comma, a double quote (written twice) or a line break.
- Import CSV reads such a file and replaces the whole sheet with it, starting at A1; a field that starts with = becomes a formula.

**So it can be tested.**
- Every cell is an element with `data-cell="A1"` through `data-cell="Z100"`, all 2,600 of them in the page at once (no virtual scrolling). When a cell is not being edited, its text (or its value, if the element is an input) is exactly what it shows.
- The active cell has the attribute `data-active`; only one cell has it at a time.
- The formula bar is an input with the attribute `data-formula-bar`.
- Buttons with `data-action="undo"`, `"redo"`, `"insert-row"`, `"delete-row"`, `"sort"` and `"export"`, and a file input `<input type="file" data-action="import">` for importing (it may be hidden behind a button of your own).
