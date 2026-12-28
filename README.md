# Wedding Room Planner

Plan who sleeps where at a wedding. Put your guests on a map of the hotel or resort, promise each family a block of similar rooms, and give out the exact room when they arrive.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/nishantnahata/wedding-room-planner)

| Set up your map | Give guests a block | Check them in |
| --- | --- | --- |
| ![Drawing rooms over a picture of the venue](docs/map.png) | ![Choosing a block of rooms for a family](docs/block.png) | ![Rooms marked as ready on the check-in screen](docs/checkin.png) |

## What it does

- **Your venue's map.** Add a picture of the plan and draw your rooms over it, or let the app arrange them for you.
- **Room blocks.** Promise a guest "any room in Garden row" instead of one exact room. The app shows when a block is too full.
- **Two sides.** Split rooms and guests between the two families, so each sees and fills its own.
- **Check-in.** Mark rooms ready as they are vacated. The app suggests the best room for whoever has just arrived, and keeps a waiting list. You can always overrule it.
- **Several people at once.** Changes appear for everyone within seconds, with undo and a history of who did what.
- **Works on a phone.** A short tutorial uses made-up guests.

## Set it up

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a [GitHub](https://github.com/signup) account.

1. Press **Deploy to Cloudflare** above and follow the steps. Cloudflare copies this project to your GitHub account and makes the database.
2. When it asks for `PASSCODE`, replace the example with your own, at least 8 characters long. The planner stays locked until you do.
3. Open the web address Cloudflare gives you, and sign in with your name and the passcode.
4. Follow the four setup steps: names, rooms, map, guests.
5. Send the address and the passcode to the people helping you. Anyone with both can see and change everything, including guests' phone numbers.

You can change the venue, rooms and map later from the **⋯** menu.

### Adding your map

1. In **Rooms**, make one group for each set of similar rooms. Type the numbers as a range, such as `101-108, 110`.
2. In **Map**, add a picture of the plan (JPG or PNG). If you have a PDF, take a screenshot of it.
3. For each group, drag a box over the place on the picture where those rooms are. The rooms fill the box. Change the number of rows, or flip the order, until the numbers match.
4. To move one room, tap its group and then the room.

If you have no picture, press **Arrange for me**.

### Lists you can upload

Both take `.xlsx` or `.csv`. Column order does not matter.

**Rooms**, one room on each line:

| Room | Type | Sleeps | Block | Extra child |
| --- | --- | --- | --- | --- |
| 101 | Deluxe | 4 | Tower | yes |
| G1 | Garden | 3 | Garden row | |

**Guests**, one family on each line. Only the name is required, and you can match the columns yourself:

| Name | Side | Group | Adults | Children | Phone | Coming from | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rao family | Bride | Family | 2 | 1 | +91 00000 00000 | Chennai | |

## Privacy

Your guest list lives only in the database in your own Cloudflare account. There is no tracking, and nothing is sent to the author of this project. When the wedding is over, delete the Worker and its D1 database in the Cloudflare dashboard to remove everything.

- **Change the passcode:** in Cloudflare, open the Worker, then **Settings → Variables and Secrets**. This signs everyone out.
- **Wrong passcodes:** after 10 wrong tries, that connection has to wait 15 minutes.
- **Sign in by email instead (optional):** protect the Worker with [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/), then set `ACCESS_TEAM` (such as `yourteam.cloudflareaccess.com`) and `ACCESS_AUD` (the application's audience tag). The passcode is then not used.

## For developers

Plain JavaScript, with no build step and no libraries in the browser.

```sh
npm install
cp .dev.vars.example .dev.vars   # then change the passcode in it
npm run dev
npm test
npm run deploy                   # then: npx wrangler secret put PASSCODE
```

| File | What is in it |
| --- | --- |
| `src/worker.js` | The API: sign-in, saving, checks, CSV export |
| `public/core.js`, `map.js`, `sides.js`, `ui.js` | Shared state, the map, the two sides, the main screens |
| `public/blocks.js` | Room blocks and check-in |
| `public/setup.js`, `read.js` | Setup screens, and reading spreadsheets |
| `public/tour.js`, `sample.js` | The tutorial and its made-up venue |

## Licence

[MIT](LICENSE)
