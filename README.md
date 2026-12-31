# Sincerely Aditi

A small pink app for the books you’ve read, the one you’re reading, and the ones waiting.

**Open the app: https://karanjoshi1418.github.io/sincerely-aditi/**

<img src="qr-code.png" width="300" alt="QR code that opens https://karanjoshi1418.github.io/sincerely-aditi/">

## Put it on your iPhone

1. Point your iPhone camera at the QR code and tap the link. It should open in Safari.
2. Tap ••• at the bottom of Safari, then **Share**.
3. Tap **View More**, then **Add to Home Screen**.
4. Tap **Add**.
5. Open **Sincerely Aditi** from your Home Screen, and add your books there.

<img src="guide/add-to-home-screen.gif" width="270" alt="Animation of the steps above">

On an older iPhone, tap the Share button at the bottom of Safari, then scroll down to Add to Home Screen. On Android, open the link in Chrome, open the menu and tap Add to Home screen.

There is nothing to download from an app store, and no account to make.

### If you’re using ChatGPT or another assistant

You don’t need to build anything. The QR code above already works. If you make a new one, it has to contain exactly this address:

```
https://karanjoshi1418.github.io/sincerely-aditi/
```

Don’t use the address of this GitHub page. That shows the code, not the app.

## What it does

- Three shelves: Read, Reading and To be read
- A photo of the cover, or find the book online and get its cover, author and page count
- Edit, move, share, favourite or delete any book, one at a time or several together
- Hearts, start and finish dates, notes, quotes, extra photos, genres, format, and who you lent it to
- The page you’re on, and a way to read a book again without losing the first date
- Search, sort, filters, and a cover or list layout
- Your reading year: a goal, books each month, and a picture to share
- Deleted books can be put back for 30 days
- A copy of your list kept automatically every day or every 2 days
- Works without internet, apart from finding books online

## Your books are yours

Books are kept only on the phone they were added on. Nobody else can see them, including the person who sent you this link, and every phone starts with its own empty shelf. Finding a book online sends only what you searched for to [Open Library](https://openlibrary.org).

The app also keeps the last five automatic copies of your list, which help if books go missing by mistake. They live inside the app, so they go if the app is removed.

Because of that, save a file now and then: tap •••, then **Save my list**, and keep the file in iCloud Drive. If the app is ever removed, or you change phones, add it again and tap **Restore or import a list**. Files from Goodreads and StoryGraph work there too.

## For whoever looks after the code

Plain HTML, CSS and JavaScript in `docs/`, served by GitHub Pages. There is no build step.

- Raise `VERSION` in `docs/sw.js` with every release, or phones will keep the old version. List any new file there too.
- Don’t change the web address, or the database name in `docs/store.js`. Either one would hide books people have already saved.
- Try it locally: `python3 -m http.server --directory docs`
- `tools/make_qr.py` draws the QR code. `tools/record_guide.mjs` records the animation.

The typeface is [DM Sans](https://github.com/googlefonts/dm-fonts), under the SIL Open Font License.
