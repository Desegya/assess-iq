# NightKlass mobile app: version 1 spec

Status: draft for review, 23 December 2026. Nothing here is built yet.

## Goal

A university student downloads a course while they have data, then studies it properly with no connection: reads lessons, reviews flashcards, takes quizzes and follows today's plan. Their work syncs when they reconnect.

**Decided, 23 December 2026:**

- A proper store app rather than an installable website, built without rushing.
- Android and iPhone both launch with version 1, from the developer's own store accounts.
- Students can do everything in the app that they can do on the website, including uploading notes.
- Premium is sold on the website, and also through Apple inside the iPhone app. The Android app sells nothing.
- The free and Premium download limits are set by an admin.
- Downloaded courses stay readable when Premium ends.

**Proposed:** TypeScript with React Native and Expo, one codebase for both phones. It lives in this repository as `apps/mobile` and uses the existing API and accounts.

## What is in version 1

| Area | Offline | Notes |
|---|---|---|
| Log in, sign up, reset password, academic profile | No | Same accounts as the website |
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

**Stays on the website:** the admin area, and paying for Premium on Android. iPhone users can pay on the website or in the app.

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

| Action | If the server already has something newer |
|---|---|
| Flashcard review | Reviews are applied in the order they happened |
| Session done | Done stays done |
| Quiz attempt | Every attempt is kept |

If a card or session was deleted elsewhere, the app drops that action and carries on. Phone clocks can be wrong, so the server rejects times in the future or before the download.

## API work needed first

1. **Study time:** flashcard reviews, completed sessions and quiz attempts are stamped with the time they reach the server. They must accept the time the work happened.
2. **No double counting:** repeating a quiz submission or flashcard review today counts it again. Add the unique action ID.
3. **Course download:** one endpoint listing a course's content with versions and sizes, so the app fetches only what changed.
4. **Quiz with answers:** the quiz endpoint hides answers until submission. Add a separate one for downloaded quizzes, limited to the student's own multiple-choice and true/false questions.
5. **Longer sessions on the phone:** a login lasts 7 days without use, so a student offline for longer would have to log in again. Give the app a longer limit. An expired login must never delete or lock downloaded work.
6. **Logins on weak networks:** if the reply to a login renewal is lost, retrying after 20 seconds logs the student out as a suspected stolen session. The app needs a retry that is recognised as the same request.
7. **Admin download limit:** add it beside the existing plan limits. Existing Premium passes store a fixed set of limits, so they need a default for the new one.
8. **Apple purchases:** check purchases with Apple, add the pass once, and handle refund notices. Payments today are built around Paystack.
9. **Minimum app version:** the server can ask very old apps to update, because students will not all update.

The current endpoints stay as they are, so the website is unaffected.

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

- **Android:** Google allows an app to unlock what was bought elsewhere without selling anything inside it. The app may say Premium is available on the website, but may not link to a payment page. See [Google's payments policy](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en).
- **iPhone:** as we read Apple's rules, content bought on a website can be used in the app only if it is also sold there as an in-app purchase. The iPhone app therefore sells the same passes through Apple. Confirm the details against the [current guidelines](https://developer.apple.com/app-store/review/guidelines/) before submitting.

How the Apple purchase works:

- The same monthly and semester passes, bought once with no automatic renewal, as on the website.
- The server checks every purchase with Apple before adding the pass. The phone's word is never enough.
- The pass belongs to the NightKlass account, so it also works on Android and the website. Passes stack with ones bought through Paystack.
- A purchase interrupted by a bad connection is finished the next time the app opens, and is never added twice.
- Apple handles refunds. When Apple reports one, the server ends that pass.
- iPhone prices are set separately, so they can cover Apple's commission.
- The admin payments page shows Apple purchases beside Paystack ones, and the existing sales pause covers both.

## Reminders

One daily reminder at a time the student picks, for example "12 cards due and 1 session today". It is scheduled on the phone, so it works offline. Reminders are off until the student turns them on.

## Build order

Each stage ends with something that can be tried on real Android and iPhone devices.

1. **API groundwork:** study time, unique action IDs, course download, session changes and the admin download limit, with tests.
2. **App shell:** accounts, profile, courses, online lessons, dark mode.
3. **Course setup:** adding courses, outlines, camera and note uploads, study plans.
4. **Online study:** lessons, quizzes, flashcards, Ask AI, weak areas, GPA.
5. **Offline reading:** downloads, updates, storage and log out.
6. **Offline study:** sync, reminders, downloaded quizzes and audio.
7. **WAEC/JAMB** practice and mocks, online.
8. **Apple purchases**, tested with Apple's sandbox so no real money moves.
9. **Student test group:** cheap Android phones, iPhones, poor networks, full storage.
10. **Release** on the Play Store and App Store.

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
- **Apple payments setup:** Apple's paid apps agreement, tax forms and a bank account. While the app is on the developer's personal account, Apple pays the developer, not the company, so agree with an accountant how that money reaches Gemnol.
- **App ID**, the permanent name behind the app (for example `com.nightklass.app`). It cannot change after release, so it should not contain a person's name.
- Company registration number and address, which are still outstanding.
- A support address on the company's own domain.
- App icon, screenshots and store description.

## Still open

1. iPhone prices for the two passes.
2. The permanent app ID (suggested: `com.nightklass.app`).
3. Who will be in the student test group.
4. The public support email.
