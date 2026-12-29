# Profiles, devices and spoilers

## How progress is stored

Progress is a set of small facts, such as `q/m1000101 = true` or `own/1308/level = 80`. Each belongs to a profile and a
game and syncs on its own, so changing two different things on two devices never conflicts.

An edit is saved on the device first and queued. The device sends its queue when it can, and gets every fact it hasn't
seen. This happens on every change, on opening the app, on reconnecting, and every so often while it's open.

Each imported character is one fact, `show/<id>`. Versions it replaced are facts of their own, `past/<uid>/<id>/<time>`, so two
devices that import at different times both add to the same history. Large queues are sent in parts of about 1 MB.

With [accounts](DEPLOY.md#accounts), a device only gets the profile it's signed in to. Signing out removes it from the device, after everything
has been sent. A device that is signed out by a new PIN shows the sign-in page, also offline, and keeps edits it hadn't sent until
the same account signs in there again.

## The conflict rule

**The latest edit of the same fact wins.** Exact ties go to the larger device id, so all devices agree.

- Edit times are corrected by the difference between the device's clock and the server's. A time in the future counts as now.
- Unmarking is an edit like any other. It isn't lost to an older "done".
- A deleted profile stays deleted, also if an offline device still edits it.
- During an update the server refuses edits for a moment. They stay queued, so nothing is lost if the
  update is rolled back.
- After a restore, the server's counter is behind the devices'. They notice, fetch everything again and send
  their own copy of what they edited.

## Offline

Once opened, the app has its own files, the published game data and your profile on the device. Character
images are kept as you see them, and so are fonts for letters beyond Western European ones. An account import needs a connection, and the last one stays.

A new app version is fetched in the background and taken into use when nothing is being typed and you move to
another page.

## What hiding spoilers promises

Hidden content is removed from the data before any page is drawn. So it's not in the page, the accessibility tree,
search, titles, addresses or image names. Browser tests look for marker words in all of these, for a new, a midway and
a finished profile. Anything without a tag, or with a tag that doesn't exist, is hidden.

What it doesn't promise:

- **The downloaded files contain everything.** That's how the app works offline and updates at once when you mark
  progress. Someone who opens the browser's developer tools or cache will find spoilers.
- Mission tags for places and characters are cautious estimates. Something may stay hidden a little longer than needed.
- A link in a guide leads to another site with its own spoilers. The app warns before those.
- What you type yourself is shown as you typed it.
