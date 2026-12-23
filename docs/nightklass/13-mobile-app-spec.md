# NightKlass mobile app: version 1 spec

Status: draft for review, 23 December 2026. Nothing here is built yet.

## Goal

A university student downloads a course while they have data, then studies it properly with no connection: reads lessons, reviews flashcards, takes quizzes and follows today's plan. Their work syncs when they reconnect.

**Decided:** a proper store app rather than an installable website, built without rushing.

**Proposed:** React Native with Expo, one codebase, Android first and iPhone after. It lives in this repository as `apps/mobile` and uses the existing API and accounts.

## What is in version 1

| Screen | Offline | Notes |
|---|---|---|
| Log in, sign up, reset password | No | Same accounts as the website |
| Today | Yes | Sessions, flashcards due, mark done |
| My courses | Yes | Download, update, remove, storage used |
| Course | Yes | Outline, and which topics have a lesson |
| Lesson | Yes | Tables, formulas, pictures, references, dark mode |
| Flashcards | Yes | Same rating buttons as the website |
| Quiz | Yes, if downloaded | Multiple choice and true/false |
| Ask AI | No | Past answers can be read offline |
| Settings | Yes | Theme, reminders, downloads, log out, delete account |

**Stays on the website for now:** creating courses, uploading notes, editing outlines, GPA, WAEC/JAMB, admin and payments. A new student therefore needs the website once to set up a course. Moving basic course creation into the app is the first candidate for version 2.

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
7. **Minimum app version:** the server can ask very old apps to update, because students will not all update.

The current endpoints stay as they are, so the website is unaffected.

## Privacy and shared phones

- Login tokens are kept in the phone's secure storage.
- Logging out removes downloaded courses. If work has not synced, the app says so and offers to sync first.
- Downloads belong to one account and never show under another.
- Account deletion is available in the app and through a web link. Google Play requires both when an app lets people create accounts.
- The privacy page and the store data forms need updating before launch.

## Free and Premium

Proposal, for you to decide:

| | Free | Premium |
|---|---|---|
| Courses downloaded at once | 1 | Unlimited |
| Lessons, flashcards, quizzes, sync | Yes | Yes |
| Nigerian voice audio offline | No | Yes, for audio already made |
| Phone voice | Yes | Yes |

When a pass ends, downloaded courses stay readable. The student simply cannot add more than the free limit. No one should lose their notes the night before an exam.

### Selling Premium

- **Android:** Google allows an app to unlock what was bought elsewhere without selling anything inside it. The app may say Premium is available on the website, but may not link to a payment page. See [Google's payments policy](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en).
- **iPhone:** Apple is stricter. As we read its rules, content bought on a website can be used in the app if it is also sold as an in-app purchase. That may mean adding Apple's payments, so confirm against the [current guidelines](https://developer.apple.com/app-store/review/guidelines/) before starting the iPhone release.

Version 1 on Android therefore sells nothing in the app. Passes are still bought on the website through Paystack.

## Reminders

One daily reminder at a time the student picks, for example "12 cards due and 1 session today". It is scheduled on the phone, so it works offline. Reminders are off until the student turns them on.

## Build order

Each stage ends with something that can be tried on a real phone.

1. **API groundwork:** study time, unique action IDs, course download and session changes, with tests.
2. **App shell:** login, courses, online lesson reading, dark mode.
3. **Offline reading:** downloads, updates, storage and log out.
4. **Offline study:** flashcards, sessions, sync and reminders.
5. **Offline quizzes, then Premium audio.**
6. **Student test group:** cheap Android phones, poor networks, full storage.
7. **Play Store release, then iPhone.**

## How we will know it works

- Airplane mode: open the app cold, read a downloaded lesson with pictures and formulas, review cards and take a quiz.
- Study offline on Monday, reconnect on Thursday: the streak and card dates show Monday.
- Cut the connection halfway through a sync, then retry: nothing is lost or counted twice.
- Use the same course on the website and the phone: both agree after a sync.
- Stay offline for 30 days: everything downloaded still opens.
- All of the above on a low-cost Android phone.

## Before launch

- **Google Play developer account** in the name of Gemnol Technologies Ltd. Google requires a D-U-N-S business number for organisation accounts, and getting one can take 30 days or more, so start early. The testing rule for new accounts (12 testers for 14 days) is written for [personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).
- Company registration number and address, which are still outstanding.
- A support address on the company's own domain.
- App icon, screenshots and store description.

## Decisions needed

1. Is Android first right? Check what devices current students use.
2. Is one free downloaded course the right limit?
3. Can setting up a course stay on the website in version 1?
4. Who will be in the student test group?
