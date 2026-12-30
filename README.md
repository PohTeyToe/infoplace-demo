# Draw day, ticked and tied

A page for writing draw-day posts with live numbers in them. The words are yours. The ticked pieces are read from the Government of Canada's public Express Entry feed, and they all move when you pick another draw.

**A ticked piece always equals the feed for the chosen draw. Nothing else gets a tick.** That is the whole promise. A tick says nothing about the words around it.

An independent sample by Abdallah Safi. Not connected to the government or to any firm.

## Open it

Double-click `index.html`, or run `npm start` and visit http://localhost:8080. There is nothing to install or build. Any static host will do.

Link previews need the picture's full address, now set to https://infoplace-demo.vercel.app. If the page moves, run `npm run set-address -- https://new-address/`.

## What each control does

| Control | What happens |
| --- | --- |
| The post | Write anywhere in it. A piece is one solid thing: you can delete, cut or copy it, not type inside it. Ctrl+Z or Undo steps back. |
| Score, Invitations, Date and so on | Tap to drop that piece in at the cursor, or pull it into the post. Last five drops in a small table. |
| A row in the feed, or a kind such as CEC | Picks that draw. The pieces change and nothing else does. |
| A ticked piece | Shows its row, and can be taken out. |
| Paste your own post | Empties the post and pastes yours. The page asks which draw it is about. |
| Tie ... typed numbers | Shows every typed number that fits one piece only, each with its row, to check and tie together. A date with nothing else from a draw on its line, such as a webinar, starts unticked and is listed first. Then asks about the ones that fit several draws, one at a time. |
| Move to ... | Picks the newest draw of the same kind. |
| Use it | Appears when a newer draw turns up while the page is open. Nothing moves until you press it. |
| Try again | Appears when the live feed isn't answering. |
| I've reread it | Clears the reminder that your words were written for another draw. |
| Copy post, Save picture | Copies plain text, and says if it still needs rereading. Downloads a 1080 x 1350 PNG. |
| Pause, Play again | Holds or replays the opening. |

## The pieces

Lowest score, invitations, date, draw number, tie-break (date, time and UTC together), change in lowest score, days since the draw before, and the kind of draw. "Before" always means the draw before of the same kind. Where the feed has no value, such as a first draw with none before it, the piece is an empty box with no tick and is copied as `____`.

## How the promise is kept

A post is stored as text with holes, and a list saying which piece sits in each hole: "lowest score of this draw", never "550" (`js/pieces.js`). The page remembers the chosen draw by its number only. The table, the ticks, the picture, the copied text and the saved image all read the current rows each time, so a corrected feed reaches all of them at once. A piece never touches a typed digit or letter: a space goes in between.

The page doesn't read your sentences. It finds numbers and dates typed by hand, underlines them, and offers the pieces with exactly that value. When several draws fit, the one already tied beside it is listed first, and no answer is preselected. Days since and change are offered only for the chosen draw. You decide, and a no is kept with that number: switching tabs, new rows from the feed, edits elsewhere, Undo or reopening the list never turn it back on. To change your mind, tick it in the list or tap the number in the post. After you switch draws it doesn't guess which words are out of date either: it asks you to reread all of them.

No AI model runs, and your post never leaves the browser.

## What is real and what is made up

Real: every draw, date, invitation count, score and tie-break, read live from
`https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json`.
It is read again every three minutes while the page is open. If it doesn't answer in 8 seconds the page uses `data/saved-copy.js`, saved December 30, 2026, says so, and looks different: dashed table, yellow note, grey ticks. `npm run save-copy` refreshes it. If a row can't be read, nothing is compared across it.

Made up: the "Your page" account and the posts to borrow, with their phone number.

## Limits

Pieces are written in English. Typed dates are found in English and as 2026-10-15. A tie can still be the wrong choice: tie a webinar date to a draw date and it will move with the draw. A webinar date on the same line as a draw's numbers starts ticked, so look before tying.

## Tests

`npm test` needs Node 22 or later and Chrome, nothing to install. In a real Chrome it presses every control in every state, corrects a score mid-opening, brings in a new draw, takes the feed away, and pastes, ties and moves a table. It also says no to a number, then really switches tabs, corrects the feed, edits, undoes and moves on, and checks the no still stands. Without a browser it compares every piece for all 462 draws with the feed's own text, makes 10,000 random edits, undos and draw switches, and checks that offers are exact.

The typeface is Archivo, under the SIL Open Font License in `fonts/OFL.txt`.
