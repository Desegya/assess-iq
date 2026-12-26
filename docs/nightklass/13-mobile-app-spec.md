# NightKlass mobile app: version 1 spec

Status: agreed scope, 23 December 2026. Stages 1 and 3 are built, with parts of 4 and 5. See [Progress](#progress).

## Goal

A university student downloads a course while they have data, then studies it properly with no connection: reads lessons, reviews flashcards, takes quizzes and follows today's plan. Their work syncs when they reconnect.

**Decided, 23 December 2026:**

- A proper store app rather than an installable website, built without rushing.
- Android and iPhone both launch with version 1, from the developer's own store accounts.
- Students can do everything in the app that they can do on the website, including uploading notes.
- Premium is sold on the website through Paystack, in the iPhone app through Apple, and in the Android app through Google Play.
- Version 1 ships before store payments, so it does not mention Premium or offer its voice extras: `PREMIUM_EXTRAS` in `src/lib/config.ts` is off, and plan limits use the app's own words (`src/lib/limits.ts`). Limits still follow the student's account. Turn the switch on together with store payments.
- The app asks before it first sends a student's study to OpenAI (`src/lib/ai-use.ts` lists those requests; add new ones there). The answer is kept per account on the device, and the account page can change it.
- Students can sign in with Google or Apple, in the app and on the website, as well as with email and password.
- The free and Premium download limits are set by an admin.
- Downloaded courses stay readable when Premium ends.

**Proposed:** TypeScript with React Native and Expo, one codebase for both phones. It lives in this repository as `apps/mobile` and uses the existing API and accounts.

## What is in version 1

| Area | Offline | Notes |
|---|---|---|
| Log in, sign up, reset password, academic profile | No | Same accounts as the website: Google, Apple or email |
| Today and study plan | Yes | Viewing and marking done work offline; building or changing a plan needs internet |
| My courses | Yes | Download, update, remove, storage used |
| Add and edit courses and outlines | No | AI outline, pasted text, a file, or a photo taken with the camera |
| Upload notes | No | From phone storage, with progress and retry on a weak connection |
| Lessons | Yes | Tables, formulas, pictures, references, dark mode. Writing a new lesson needs internet |
| Read-aloud | Yes | Phone voice; Nigerian voice for audio already downloaded |
| Flashcards | Yes | Same rating buttons as the website |
| Quizzes and "What's next" | Yes, if downloaded | Multiple choice and true/false. Written answers need internet |
| Weak areas and progress | Yes | Shows the last synced figures |
| Ask AI and question history | History only | Asking needs internet |
| GPA | Yes | Changes sync later |
| WAEC/JAMB practice and mocks | No | Shown only to learners on the exam pathway, as on the website |
| Settings and account | Yes | Theme, reminders, downloads, log out. Exporting data and deleting the account need internet |

**Stays on the website:** the admin area.

**Not planned:** timed WAEC/JAMB mocks offline. The server owns their clock and answers.

## Downloads

- The student taps **Download** on a course. The app shows the size first and warns on mobile data.
- A download holds the outline, the latest version of each lesson, its pictures, the flashcards, upcoming sessions and one ready quiz per topic that has a lesson.
- Only lessons that already exist are downloaded. Downloading never triggers AI writing, so it cannot quietly use up a student's allowance. Topics without a lesson say "Open this once online to create its lesson".
- An interrupted download resumes. A course is marked ready only when every file has arrived.
- Pictures and audio have short-lived links, so the app saves the files, not the links.
- If a newer lesson version exists, the app offers an update and never swaps the text while the student is reading.

## Quizzes

- A quiz tests only what the topic's lesson teaches. This rule now applies on the website too.
- A downloaded quiz contains its answers, so it can be marked on the phone. A determined student could find them. That is acceptable for self-tests and is why mocks are excluded.
- Written answers need AI marking, so they are online only in version 1.
- A quiz is tied to the lesson version it was written from.

## Sync

Everything done offline goes into a queue on the phone and is sent in order when the app is open and online.

Each action carries a unique ID and the time it happened. The server records each ID once, so a retry after a dropped connection cannot count twice.

| Action | What the server does |
|---|---|
| Flashcard review | Reschedules the card from the day it was reviewed. If the card was reviewed more recently elsewhere, the newer schedule stays |
| Session done | Marks it done on the day it was done. If the plan was rebuilt meanwhile, it marks the same topic's next unfinished session |
| Quiz | Marks the answers itself and keeps every attempt. The score on the phone is a preview |

- If a card, session or quiz no longer exists, that action is dropped and the rest carry on.
- Phone clocks can be wrong. Each sync includes the phone's current time, so the server corrects a clock that is ahead or behind. A date that is still impossible is treated as now, so a wrong clock never loses work.
- GPA changes made offline join this queue when the GPA screens are built.

## API groundwork

Built in stage 1:

| Endpoint | Purpose |
|---|---|
| `POST /offline/sync` | Up to 100 queued actions. Safe to repeat. Each returns `applied`, `superseded`, `dropped` or `failed`; the phone keeps only `failed` ones, and any after it |
| `PUT /offline/courses/:id` | Saves a course for offline use and returns its contents |
| `GET /offline/courses/:id` | Current contents, to see what changed. Lesson versions never change, so the phone fetches only lesson IDs it lacks |
| `DELETE /offline/courses/:id` | Frees the download place |
| `GET /offline/courses` | Saved courses and the plan's limit |
| `GET /app/config` | Oldest app builds still supported |

- Downloaded quizzes are ones the student already generated from that lesson version. The app offers to prepare missing ones while online, which uses the normal daily quiz allowance.
- App logins last 90 days without use (`JWT_APP_REFRESH_EXPIRES_IN`); website logins stay at 7. The app sends `client: "app"` when logging in or signing up.
- A login renewal carries a random `requestId`, saved before sending and reused on retry, so a lost reply does not log the student out.
- The download limit sits with the other plan limits in admin. It starts at 1 for free and unlimited for Premium.
- Oldest supported app builds are set in admin Operations.

Still to come: store purchases.

## Privacy and shared phones

- Login tokens are kept in the phone's secure storage.
- Logging out removes downloaded courses. If work has not synced, the app says so and offers to sync first.
- Downloads belong to one account and never show under another.
- Account deletion is available in the app and through a web link. Google Play requires both when an app lets people create accounts.
- The privacy page and the store data forms need updating before launch.

## Free and Premium

The limit is an admin setting, so it can change without an app update:

| | Free | Premium |
|---|---|---|
| Courses downloaded at once | Set by admin (starting value 1) | Set by admin (starting value unlimited) |
| Lessons, flashcards, quizzes, sync | Yes | Yes |
| Nigerian voice audio offline | No | Yes, for audio already made |
| Phone voice | Yes | Yes |

When a pass ends, downloaded courses stay readable. The student simply cannot add more than the free limit. No one should lose their notes the night before an exam.

### Selling Premium

- **Android:** the app sells passes through Google Play. An app that sells digital content must generally use [Google's own billing](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) and may not link to the Paystack page.
- **iPhone:** the app sells passes through Apple. As we read Apple's rules, content bought on a website can be used in the app only if it is also sold there. Confirm the details against the [current guidelines](https://developer.apple.com/app-store/review/guidelines/) before submitting.
- **Website:** Paystack, as now. A pass bought anywhere works everywhere.

How store purchases work, for both Apple and Google:

- The same monthly and semester passes, bought once with no automatic renewal, as on the website.
- The server checks every purchase with the store before adding the pass. The phone's word is never enough.
- The pass belongs to the NightKlass account, so it works on every device. Passes stack, wherever they were bought.
- A purchase interrupted by a bad connection is finished the next time the app opens, and is never added twice.
- The store handles refunds. When it reports one, the server ends that pass.
- Store prices are set separately from the website, so they can cover each store's commission.
- The admin payments page shows store purchases beside Paystack ones, and the existing sales pause covers all three.

## Sign in with Google and Apple

For the app and the website.

- The server checks the sign-in directly with Google or Apple, then issues the usual NightKlass login.
- A first sign-in creates the account. The student still accepts the privacy notice and completes their academic profile.
- If the email already belongs to a NightKlass account, the two are joined only when that is safe: both the provider and NightKlass must have verified the email. Otherwise the student confirms with their password first. Joining on a matching email alone would let someone who registered with another person's address keep access to their account.
- Apple lets people hide their real email. Those accounts work normally, with email sent through Apple's relay address.
- Students without a password can add one, and must confirm sensitive actions such as deleting the account by signing in again.
- Apple generally requires an app that offers Google sign-in to offer an equally private option too, which Sign in with Apple satisfies.
- Apple also expects its sign-in to be disconnected when an account is deleted.

## Reminders

Reminders are scheduled on the phone, so they work offline, and are off until the student turns them on.
The app offers them once, after the first finished session, quiz or pile of cards. The rules are in
`apps/mobile/src/lib/reminder-plan.ts`:

- At the student's chosen time: what is due today, naming the topic. Nothing on a day with nothing due.
- 14, 7, 3 and 1 days before an exam: a countdown.
- At 20:30: a call when a streak of two or more days would end that night. Only finished study sessions
  count towards a streak, so it is sent only when the plan has a session that day.
- After three days without opening the app: only on days 5, 9 and 13, plus exam countdowns.
- Never more than two a day. Tapping one opens today's plan, the cards or the courses.

The iPhone build has no push capability (`enableRemoteNotifications` is off). Turn it on in `app.json`
if the server ever needs to send notifications itself.

## Build order

Each stage ends with something that can be tried on real Android and iPhone devices.

1. **API groundwork:** study time, unique action IDs, course download, session changes and the admin download limit, with tests.
2. **Google and Apple sign-in**, on the API and the website first.
3. **App shell:** accounts, profile, courses, online lessons, dark mode.
4. **Course setup:** adding courses, outlines, camera and note uploads, study plans.
5. **Online study:** lessons, quizzes, flashcards, Ask AI, weak areas, GPA.
6. **Offline reading:** downloads, updates, storage and log out.
7. **Offline study:** sync, reminders, downloaded quizzes and audio.
8. **WAEC/JAMB** practice and mocks, online. Built 2026-12-23.
9. **Store purchases** through Apple and Google, tested with their sandboxes so no real money moves.
10. **Student test group:** cheap Android phones, iPhones, poor networks, full storage.
11. **Release** on the Play Store and App Store.

### Progress

The app is in `apps/mobile`; its README explains how to run it. Checked so far on an iPhone simulator
only, not yet on Android or a real phone.

- **Built:** email accounts, password reset and account deletion; study profile; home, courses, today,
  weak spots and flashcards; lessons with formulas and narrated diagrams; quizzes with a next step;
  Ask AI; adding courses and topics by suggestion, pasted outline, photo or file; notes uploads matched
  to topics; editing courses and topics; study plans; dark mode. This completes stage 4.
- **Built, stages 6 and 7:** saving a course with its lessons, pictures, cards, plan and quizzes; studying
  with no internet; finished work kept on the phone and sent once when online. Checked by stopping the
  API, studying, restarting the app and reconnecting.
- **Built, rest of stages 5 and 7:** listening to a whole lesson, with speed and place remembered;
  lesson versions, reporting a mistake and writing a lesson again; questions asked before; GPA; a daily
  reminder that says what is due; keeping Nigerian voice audio offline for Premium.
- **Left out for now:** changing GPA offline. Grades can be read offline, and changed when online.
- **Built 2026-12-26:** listening with the screen locked, with play and pause on the lock screen; a
  screen that asks for an update when the build is older than admin Operations allows; and a public
  page for deleting an account, `https://nightklass.com/delete-account`, for the store listings.
- **Built 2026-12-26:** a lesson keeps playing while the student uses the rest of the app, with a small
  player on every screen; it pauses for quizzes and mocks. Next and previous on the lock screen move by
  lesson part. The course page has Topics, Notes and Offline tabs, a "Next up" topic, and search and
  filters once a course has more than ten topics.
- **Built 2026-12-26, tablets:** iPad and Android tablets are supported from the first release. Pages of
  cards use columns, the course page shows topics beside notes, and lessons keep a readable width. Checked
  upright on a 13-inch iPad simulator. Still to check: landscape, a shared screen, and any Android tablet.
- **To check on real phones:** listening with the screen locked for a whole lesson, on Android above
  all. So far it has only run in the background on an iPhone simulator.
- **Built, stage 2, waiting on keys:** Google and Apple sign-in on the API, the website and the app,
  beside email and password. The keys needed are listed in `apps/mobile/README.md`. Not yet tried with
  a real Google or Apple account.

## How we will know it works

- Airplane mode: open the app cold, read a downloaded lesson with pictures and formulas, review cards and take a quiz.
- Study offline on Monday, reconnect on Thursday: the streak and card dates show Monday.
- Cut the connection halfway through a sync, then retry: nothing is lost or counted twice.
- Use the same course on the website and the phone: both agree after a sync.
- Stay offline for 30 days: everything downloaded still opens.
- All of the above on a low-cost Android phone.

## Before launch

- **Store accounts.** Decided 23 December 2026: launch from the developer's personal Google and Apple accounts. Gemnol Technologies Ltd has none yet.
  - The listing will show the developer's own name as publisher. The store description and privacy page should say NightKlass is a Gemnol Technologies Ltd product, so the names do not look inconsistent.
  - The app can move to a company account later, subject to each store's transfer rules.
  - A personal Google developer account created after 13 November 2023 must run a closed test with [at least 12 testers for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) before launch. The student test group can cover this.
- **Store payments setup:** Apple's paid apps agreement and a Google payments profile, each with tax details and a bank account. While the app is on the developer's personal accounts, the stores pay the developer, not the company, so agree with an accountant how that money reaches Gemnol.
- **App ID**, the permanent name behind the app (for example `com.nightklass.app`). It cannot change after release, so it should not contain a person's name.
- Company registration number and address, which are still outstanding.
- A support address on the company's own domain.
- App icon, screenshots and store description.
- `APP_STORE_ID` in `apps/mobile/src/lib/config.ts`, once App Store Connect gives the app its number.
  The iPhone update button needs it.
- Google Play asks why the app uses a media playback foreground service: it reads lessons aloud with
  the screen locked, started by the student.

## Still open

1. iPhone and Android prices for the two passes.
2. The permanent app ID (suggested: `com.nightklass.app`).
3. Who will be in the student test group.
4. The public support email.
