# KwikEval as a lecturer-student learning platform

Status: idea, 23 December 2026. Not scheduled. The NightKlass mobile app comes first.

This is a starting point for whoever picks the work up. Nothing here is a final decision unless it says so.

## The idea

Today a lecturer uses KwikEval to test a class. The idea is to let them teach the class there too: share materials, publish e-lessons, hold live classes, set assignments and see who is falling behind.

**The loop to build around:** a lecturer uploads notes, gets a lesson with diagrams and voice, students study it and take a test, and the lecturer sees who is struggling and on what.

That loop is the reason to choose KwikEval. General class pages and video calls already exist elsewhere for free, so they support the loop rather than lead it.

## Already decided

- KwikEval serves individual lecturers, not whole schools (26 November 2026). A lecturer signs up alone and shares a class link.
- The lecturer controls who can join. School-email domain is the default.
- It uses the same look as NightKlass.

## What exists

KwikEval (`apps/web`) and NightKlass (`apps/nightklass`) share one API and database.

| Need | Today |
|---|---|
| Classes, join links, email-domain, approval and email-list access | Built (`classes`, `Course`, `CourseEnrollment`) |
| Tests, marking, results, analytics, test codes | Built (`assessments`, `attempts`, `results`, `analytics`) |
| File uploads by lecturers | Built (`documents`). Students have no class materials page |
| Topics and outlines | Built (`topics`), used mostly by NightKlass |
| AI lessons with formulas, pictures, animated diagrams and read-aloud | Built for NightKlass students (`learning`). No lecturer editing, approval or publishing |
| Announcements, assignments, submissions, attendance, live classes | Not built |
| Notifications inside the product | Not built. Transactional email exists |

## Suggested stages

Each stage should be useful alone and tried with real lecturers before the next one starts.

### 1. Class page

- One page per class with materials, announcements, upcoming tests and assignments.
- Assignments with a due date, file or text submission, a mark and a comment.
- Email notices, grouped so a busy class does not flood anyone.

### 2. E-lessons

- The lecturer generates a lesson from their notes or writes one, edits it, then publishes it to a class.
- Students never see a draft. An edit after publishing creates a new version.
- Lessons can include uploaded recordings and links to videos.
- Progress shows who opened and finished each lesson. A short check at the end feeds the lecturer's analytics.

### 3. Live classes by link

- The lecturer schedules a class and pastes a Google Meet or Zoom link, or connects an account to create one.
- Students see the time in their own time zone, get a reminder and join in one tap.
- Afterwards the lecturer adds the recording and notes to the class.
- A tap on "Join" shows intent, not attendance. Do not report it as attendance.

### 4. Built-in video, only if lecturers ask

- Use a video service rather than building one.
- Plan for slides with audio as the default, because of data costs.
- Decide who pays before building. This is the only stage with a large running cost.

## Video costs

Rough figures to check again before deciding.

- **By link:** no cost to us. Google Meet's free plan lists [up to 100 people for 60 minutes](https://workspace.google.com/products/meet/?hl=hi).
- **Built in:** about $2-5 for a one-hour class of 100. This assumes 0.5 Mbps per student (about 22 GB in total) and [older LiveKit prices](https://livekit.com/blog/towards-a-future-aligned-pricing-model). Current prices are on the [pricing page](https://livekit.com/pricing). Recording costs extra.
- **For students:** an hour at 0.5 Mbps uses about 225 MB each. Slides with audio should need around a tenth of that.

## Technical starting points

- Published lessons need an owner, a draft/published state and class visibility. `TopicLesson` belongs to a topic and has none of these. Compare extending it with a separate class-lesson record before choosing.
- `Course` already serves both products. Class content must never appear in a student's personal NightKlass courses by accident.
- Every student read must check active enrolment in that class, not only membership of the same workspace.
- AI limits in `entitlements` cover NightKlass students. Lecturers need their own limits and a price.
- Submissions are student work: private storage, short-lived links, and included in data export and account deletion.
- Video recordings are far larger than today's files. Storage limits and upload resuming need designing first.

## Questions to answer first

Ask three to five lecturers:

1. What do you use now to share notes, collect assignments and hold online classes?
2. Which of these would you use every week?
3. Would you publish an AI-written lesson after editing it? What would stop you?
4. Do your students mostly join from phones? Is data a problem?
5. Would you pay, would your department pay, or should students pay?

Decisions for us:

1. Who pays, and for what?
2. Should a student's class lessons also appear in NightKlass?
3. How long do we keep submissions and recordings?
4. What is the smallest version of stage 1 one lecturer would use for a whole semester?
