# Notifications — one message to everyone

*Written for whoever runs Mehfil, not for a developer. The setup section at the
end is the exception.*

You can send a notification to **everyone who has Mehfil** — every phone with
the app, and every browser that has allowed notifications. Signed in or not:
nobody has to have an account to get one.

You write it at **[/admin/notify](/admin/notify)** on the website, or in the app
under **Account → Notifications**. Both send the same thing to the same people.
You need to be an admin (the same account that edits the ads).

---

## There is no undo

Once it has gone, it has gone — you cannot recall it, edit it, or send a
correction to the same notification. That is why the page makes you read a
preview and then confirm.

Three things worth doing every time:

1. Read the preview. It is drawn from the same words that will be sent.
2. Send it to yourself first if you can — open the website on your phone, allow
   notifications, and look at the real thing.
3. Keep it rare. A music app that interrupts people is a music app they turn
   off, and the switch they reach for is the phone's, not yours.

---

## What you can put in one

**Title** — the bold line. Keep it under about 40 characters or a phone cuts
it.

**Message** — the line under it. Two short sentences at most; phones show
roughly three lines when the notification is opened out.

**Picture in the notification** — a still, shown inside the notification itself
when someone pulls it down. Optional. It has to be an `https://` address of an
image that is already on the internet (there is no upload here).

**Picture or video to show when it is opened** — what the app shows on the
screen that opens when someone taps. A notification cannot play a video, so
this is where one goes: an address ending `.mp4`, `.webm` or `.mov` plays, and
anything else is shown as a picture. The clip starts silent, with a speaker
button — turning the sound on stops the music, because two things playing at
once helps nobody.

**Link** — where a tap goes. Leave it empty and a tap just opens Mehfil and
shows the message. Fill it in and the tap opens that address instead; the
picture, the clip and the message screen are then not used at all.

Every address must start with `https://`. Anything else is refused — that rule
is what stops a notification being a way to run something on someone's phone.

---

## When it arrives

Within a minute or so, usually seconds. Someone whose phone is off gets it when
they turn it on; FCM holds it for up to four weeks.

Someone who is **using Mehfil at that moment** does not get a notification over
the top of what they are doing — they get a line at the bottom of the app with
a **See** button. That is deliberate.

Someone who has **refused notifications** gets nothing, on the phone or in the
browser, and there is nothing you can do about that from here.

---

## Who is counted

Everyone, and nobody by name. There is no list of recipients anywhere in
Mehfil: every app and every browser subscribes itself to a single topic called
`all`, and a send goes to the topic. That means you cannot send to one person,
to signed-in listeners only, or to one country — and it also means a leak of
this system leaks nothing about anybody.

---

## Setup (once, for a developer)

Notifications stay completely off until two things are set in the deployment's
environment. Without them the page says so and nothing is sent.

| Variable | Where it comes from |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase console → Project settings → Service accounts → **Generate new private key**. Paste the whole JSON (or its base64). **Server-side only** — never prefix it with `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Firebase console → Project settings → Cloud Messaging → Web Push certificates → **Generate key pair**. This one is public by design. |

The app needs nothing beyond the `google-services.json` it already ships with;
it subscribes itself on launch.

To check it is working: open the website, wait for the "Notify me" bar (it
appears 45 seconds in, once), allow it, then send yourself a test from
`/admin/notify`.
