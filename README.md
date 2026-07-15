# PhD Program Forms

Two evaluation forms for the CMU S3D/CSD PhD programs — a **Writing Review Form**
and a **Faculty TA Evaluation Form** — that replace the equivalent Google Forms.

The point of this app is the one thing Google Forms cannot do: **send each
submission to everyone who needs it**, not just to a spreadsheet.

| | Writing (`/writing`) | TA (`/ta`) |
|---|---|---|
| Evaluator filling the form | yes | yes |
| Student being evaluated | yes | yes |
| Student's advisor | — | yes |
| Program administrators | yes | yes |

Every submission is also archived as a JSON file, so a lost email is never a lost
evaluation.

## Design in one paragraph

Everyone is identified by **andrewID**, which maps mechanically to
`<andrewid>@andrew.cmu.edu`. That means there is no roster to maintain, no typed
email addresses, and — because a valid andrewID can only ever produce an
`@andrew.cmu.edu` address — no way to use the app to mail arbitrary recipients.
Both forms are plain data in `src/forms.ts`; one renderer, one validator, and one
email builder all just walk that list. Adding or reordering a question is a
one-line change there. No framework, no build step, no database.

## Running it

Requires Deno (developed against 2.6.9). Nothing to install or build.

```sh
deno task dev      # http://localhost:8080, writes email to data/outbox/*.eml
deno task test
deno task check    # typecheck
```

In `dev` mail mode nothing is sent: each message is written to
`data/outbox/*.eml`, which opens in Thunderbird or Mail.app and renders exactly
as recipients would see it.

## Configuration

All via environment variables, validated at startup — a bad value fails fast
rather than silently dropping a recipient later.

| Variable | Default | Notes |
|---|---|---|
| `PHDFORMS_PORT` | `8080` | |
| `PHDFORMS_BASE_URL` | `http://localhost:8080` | Used to build upload links in email |
| `PHDFORMS_DATA_DIR` | `data` | Submissions, uploads, dev outbox |
| `PHDFORMS_MAIL_MODE` | `dev` | `dev` writes `.eml` files; `smtp` sends for real |
| `PHDFORMS_MAIL_FROM` | `S3D PhD Forms <no-reply@s3d.cmu.edu>` | |
| `PHDFORMS_ADMINS_WRITING` | *(none)* | Comma-separated; copied on writing reviews |
| `PHDFORMS_ADMINS_TA` | *(none)* | Comma-separated; copied on TA evaluations |
| `PHDFORMS_LDAP` | `off` | Enables andrewID → name lookup |
| `PHDFORMS_MAX_PDF_BYTES` | `31457280` (30 MB) | |
| `PHDFORMS_SMTP_HOST/_PORT/_USER/_PASS` | — | Required when `MAIL_MODE=smtp` |

## Not finished yet

**Email sending is a placeholder.** `SmtpMailer` in `src/mail.ts` throws
`"SMTP is not implemented yet"`. Once CMU tells us which relay to use, implement
that one class (`npm:nodemailer` is the suggested route) — nothing else changes.
Until then run with `PHDFORMS_MAIL_MODE=dev`. Verify against MailHog before
pointing it at production:

```sh
docker run -p 1025:1025 -p 8025:8025 mailhog/mailhog
PHDFORMS_MAIL_MODE=smtp PHDFORMS_SMTP_HOST=localhost PHDFORMS_SMTP_PORT=1025 deno task start
```

**andrewID name lookup is optional and off.** `NoNameLookup` in `src/people.ts`
returns `null` for everyone. CMU's LDAP (`ldap://ldap.andrew.cmu.edu:389`, base
`ou=Person,dc=cmu,dc=edu`, attribute `cmuAndrewId`) can resolve display names;
Deno has no native LDAP client, so it would mean `npm:ldapjs` via node compat.
Swap the implementation in `main.ts` and set `PHDFORMS_LDAP=on`. Name resolution
is cosmetic and must never block a submission.

With lookup off, the form cannot warn about a typo'd andrewID — it stays silent
rather than falsely claiming a real person doesn't exist.

## Deployment

Runs at `https://phd-prog-tools.s3d.cmu.edu` on a CMU VM: a systemd unit running
`deno task start` bound to localhost, with nginx in front for TLS. Put the
environment in an `EnvironmentFile=` so secrets stay out of git.

`data/` is gitignored and holds student evaluations — **it must never be
committed**, and it is what needs backing up.

## Things worth knowing

- **The forms differ from the originals in two deliberate ways.** Both now ask
  for the evaluator's andrewID, because Google collected the respondent's
  identity from their login and an open-link app cannot. The writing form drops
  the paper form's "student section" (authors, dates, paper type, status,
  intended audience): it existed because the sheet was physically handed from
  student to evaluators, which does not apply here.
- **Skippable TA ratings have an explicit "no basis to judge" option.** An HTML
  radio cannot be deselected once clicked, so "leave it blank" does not actually
  work — a real bug in the Google Form version.
- **The uploaded paper is linked, not attached.** It is stored under a random
  UUID and served from `/uploads/<uuid>.pdf`; the unguessable URL is the only
  thing protecting it, which is the same model as the form URLs themselves. The
  tradeoff: an attachment lives in a mailbox forever, whereas **these links die
  if the VM is retired or `data/` is wiped**. The archive keeps the file, so
  nothing is permanently lost, but old emails will eventually have dead links.
- **`/api/name` is rate-limited** (60/min per IP) because it is otherwise an
  unauthenticated andrewID → name endpoint, i.e. a directory-scraping surface.
- **There is no login, by design** — same as the Google Forms. Anyone with the URL
  can submit a fake evaluation for a student. The administrators are on every
  email, so it is visible rather than prevented. If spam ever appears, add a
  honeypot or per-IP limit on the form POSTs.
- **No vote tallying.** The writing form records each evaluator's pass vote and
  mails it; humans track unanimity, exactly as before.

## Open questions

- The source PDF says *"Computer Science Department Ph.D. Program"*, the original
  Google form was titled *"SE Writing Evaluator Form"*, and the site sits under
  `s3d.cmu.edu`. Which program wording should the writing form use?
- The admin address lists for each form.

`docs/writing-form.pdf` is the wording source of truth for the writing form.
