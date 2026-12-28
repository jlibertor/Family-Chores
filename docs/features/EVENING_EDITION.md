# The Evening Edition

Built 2026-11-24. Replaces every scheduled evening chore text.

## What the family gets

One text an evening, at 6pm household time. That is the only scheduled text of the day.
Each series runs for seven days, then the next takes over: Tank Times, Postcards, Reviews,
Detective, then round again. Day one is the first evening the edition goes out after deploy.

| Series | Voice | Good day | Bad day |
| --- | --- | --- | --- |
| The Tank Times | Tabloid front page | "CHORES DONE; LOBSTER 'CAUTIOUSLY OPTIMISTIC.'" | "ZERO CHORES REPORTED. Lobster demands recount." |
| Postcards from Benny | Benny is travelling; chores are gas money | The next stop on his trip | Stranded at a rest stop |
| Tank Reviews | The residents rate the household | 5/5 stars | 1/5 stars |
| Detective Lobster | Noir case files | "CASE CLOSED." | "Somebody in this house knew something." |

128 lines in all: 12 good, 8 half-done and 12 bad per series. Lines are sent in order the
first time through, then at random without repeating the last one.

Some lines use today's real data: `{hero}` (whoever did the most chores), `{chore}` (a chore
that is due and undone) and `{done}` (chores completed today). A line whose data is missing
is skipped that night.

## What was retired

While `EVENING_EDITION_MODE` is `true` in `worker/src/index.ts`, these no longer send:

- the 5-8pm hungry-fish nudge (group text and the per-kid one)
- the 8pm mood check-in (Benny's despair lines and the starfish/danio/lobster voices)
- the 8pm per-kid reward thank-you, so nobody gets a second text on a good day
  (`EVENING_EDITION_KEEPS_REWARD_THANK_YOU = true` brings just that one back)

The code is still there; setting the flag to `false` brings them back exactly as they were.

Untouched: Worm & Hook capture texts, Nemo-Cam photos (off by default), the parent
test-text button. Those only fire when something happens in the tank. Quiet hours (weekdays 9-3, nothing after 8:30pm) apply as before.

## Which day gets which text

| Tank mood at 6pm | Pool | Picture |
| --- | --- | --- |
| happy | good | yes |
| content | good | no |
| peckish | half-done | no |
| hungry | bad | no |
| very hungry / sad | bad | yes |

Pictures only ride along on the best and worst nights because an MMS costs roughly three
times an SMS. Each series has two pictures per end and alternates them. To change the rule,
edit `eveningArtTierForMood` in `worker/src/eveningEdition.ts`.

With no chores done by 6pm the tank is "very hungry", so a zero-chore night is a picture night.

## Previewing

The parent "run daily mood" button (or the admin API) sends the next edition immediately:

    POST /api/admin/fish-notifications/daily-mood/run?series=detective&tier=bad&art=1

`series` = tank-times | postcards | reviews | detective, `tier` = good | mixed | bad,
`art` = 1 | 0. All three are optional. Manual runs skip the 6pm window and do not use up
that evening's scheduled text or move the weekly rotation, but they do count toward which
lines have been heard. Without `series`, a manual run uses this week's series.

## Adding lines

Append to the end of a pool in `eveningEdition.ts` (lines are tracked by position). Rules,
enforced by `worker/test/eveningEdition.test.mjs`: plain keyboard characters only (no em
dashes, curly quotes, emoji or star glyphs - one of those triples the cost of a text-only
message) and 150 characters or fewer.

## How it is stored

No migration. Rows are `notification_type = 'daily_mood'` with `sender_species` set to the
series and the line key inside `diagnostic_context` (`$.eveningEdition.lineKey`). The parent
text log shows the series name as the sender chip.

Art source: `docs/features/evening-edition-art/`.
