# PhD Program Forms

Two evaluation forms for the CMU S3D PhD programs — a **Writing Review Form** (`/writing`) and a
**Faculty TA Evaluation Form** (`/ta`) — replacing the equivalent Google Forms.

The point of this app is the one thing Google Forms cannot do: **send each submission to everyone
who needs it**, not just to a spreadsheet.

|                            | Writing          | TA                 |
| -------------------------- | ---------------- | ------------------ |
| Evaluator filling the form | yes (_reviewer_) | yes (_instructor_) |
| Student being evaluated    | yes (_author_)   | yes (_student_)    |
| Student's advisor(s)       | —                | yes (_advisor_)    |
| Program administrators     | yes              | yes                |

After submitting, the confirmation page lists every recipient with their role and shows the exact
message that was sent. Every submission is also archived as a JSON file, so a lost email is never a
lost evaluation.

## Design in one paragraph

Everyone is identified by **andrewID**, which maps mechanically to `<andrewid>@andrew.cmu.edu`. That
means there is no roster to maintain, no typed email addresses, and — because a valid andrewID can
only ever produce an `@andrew.cmu.edu` address — no way to use the app to mail arbitrary recipients.
Both forms are plain data in `src/forms.ts`; one renderer, one validator, and one email builder all
just walk that list, so a question can never be silently missing from the email. Adding or
reordering a question is a one-line change there. No framework, no build step, no database, and the
only client-side script is one optional ~50-line progressive enhancement.

## Running it

Requires Deno (developed against 2.6.9). Nothing to install or build.

```sh
deno task dev      # http://localhost:8080, writes email to data/outbox/*.eml
deno task test
deno task check    # typecheck
```

Or with Docker — `./data` on the host holds everything that must be backed up:

```sh
docker compose up -d --build
```

The container starts as root only long enough to match `/data` to the ownership of the host
directory you mounted, then drops to an unprivileged user; the server itself never runs as root.
Files in `./data` end up owned by you, not by some uid you would need `sudo` to read.

In `dev` mail mode nothing is sent: each message is written to `data/outbox/*.eml`, which opens in
Thunderbird or Mail.app and renders exactly as recipients will see it.

## Configuration

Environment variables, validated at startup — a bad value fails fast rather than silently dropping a
recipient later. Set them in `compose.yaml`, or an `.env` file for anything secret.

| Variable                               | Default                                | Notes                                            |
| -------------------------------------- | -------------------------------------- | ------------------------------------------------ |
| `PHDFORMS_PORT`                        | `8080`                                 |                                                  |
| `PHDFORMS_BASE_URL`                    | `http://localhost:8080`                | Used to build upload links in email              |
| `PHDFORMS_DATA_DIR`                    | `data` (`/data` in Docker)             | Submissions, uploads, dev outbox                 |
| `PHDFORMS_MAIL_MODE`                   | `dev`                                  | `dev` writes `.eml` files; `smtp` sends for real |
| `PHDFORMS_MAIL_FROM`                   | `S3D PhD Forms <no-reply@s3d.cmu.edu>` |                                                  |
| `PHDFORMS_ADMINS_WRITING`              | _(none)_                               | Comma-separated; copied on writing reviews       |
| `PHDFORMS_ADMINS_TA`                   | _(none)_                               | Comma-separated; copied on TA evaluations        |
| `PHDFORMS_MAX_PDF_BYTES`               | `31457280` (30 MB)                     |                                                  |
| `PHDFORMS_LDAP`                        | `off`                                  | `on` enables andrewID → name lookup              |
| `PHDFORMS_LDAP_CANARY`                 | _(required when LDAP=on)_              | An andrewID known to exist; see below            |
| `PHDFORMS_LDAP_URL`                    | `ldap://ldap.cmu.edu:389`              |                                                  |
| `PHDFORMS_LDAP_BASE`                   | `ou=Person,dc=cmu,dc=edu`              |                                                  |
| `PHDFORMS_LDAP_ATTR`                   | `cmuAndrewId`                          |                                                  |
| `PHDFORMS_LDAP_BIND_DN` / `_BIND_PW`   | _(anonymous)_                          | Service account; see below                       |
| `PHDFORMS_SMTP_HOST/_PORT/_USER/_PASS` | —                                      | Required when `MAIL_MODE=smtp`                   |

## Two things still blocked on CMU

**Email sending is a placeholder.** `SmtpMailer` in `src/mail.ts` throws
`"SMTP is not implemented yet"`. Once CMU tells us which relay to use, implement that one class
(`npm:nodemailer` is the suggested route) — nothing else changes. Until then run with
`PHDFORMS_MAIL_MODE=dev`. Verify against MailHog before pointing it at production:

```sh
docker run -p 1025:1025 -p 8025:8025 mailhog/mailhog
PHDFORMS_MAIL_MODE=smtp PHDFORMS_SMTP_HOST=localhost PHDFORMS_SMTP_PORT=1025 deno task start
```

**andrewID name lookup needs a directory account.** The LDAP client is implemented and verified
working against a directory that returns data, but **CMU's directory gives it nothing anonymously**:

- The host is `ldap.cmu.edu`. (`ldap.andrew.cmu.edu`, which some documentation mentions, does not
  resolve at all.)
- An anonymous bind _succeeds_, and `dc=cmu,dc=edu` is readable — but every search under `ou=Person`
  returns zero entries, including for people who certainly exist. Anonymous is ACL'd out of person
  data.
- So it needs `PHDFORMS_LDAP_BIND_DN`/`_BIND_PW` for a service account from Computing Services. It
  is also worth simply trying it from the CMU VM, where the ACL may be more generous than from off
  campus.

`PHDFORMS_LDAP_CANARY` exists because of that failure mode: "bind succeeded, zero results" is
indistinguishable from "no such person", so a lookup with no read access would tell every reviewer
their own correct andrewID does not exist. At boot the app resolves the canary — an andrewID known
to exist — and if that comes back empty it **logs a loud warning and disables lookup**, so the form
shows no names rather than false ones. Turning `PHDFORMS_LDAP=on` is therefore always safe.

## Deployment

Runs at `https://phd-prog-tools.s3d.cmu.edu` on a CMU VM. `compose.yaml` binds to `127.0.0.1:8080`,
expecting nginx in front for TLS.

`./data` is gitignored and holds student evaluations — **it must never be committed**, and it is
what needs backing up.

## Things worth knowing

- **The forms differ from the originals deliberately.** Both now ask for the evaluator's andrewID,
  because Google collected identity from the respondent's login and an open-link app cannot. The
  writing form drops the paper form's "student section" (authors, dates, paper type, status,
  intended audience): it existed because the sheet was physically handed from student to evaluators.
  Its rating questions were also consolidated, and only the overall rating is required.
- **Emails are plain text.** Nothing to escape, renders consistently everywhere, and stays readable
  in any client. Free text is quoted with `>`; the pass vote is a `[x]`/`[ ]` tick that is always
  stated, so an unchecked vote reads as a deliberate _no_ rather than an omission.
- **Skippable TA ratings have an explicit "no basis to judge" option.** An HTML radio cannot be
  deselected once clicked, so "leave it blank" does not actually work — a real bug in the Google
  Form version.
- **The uploaded PDF is linked, not attached.** Stored under a random UUID and served from
  `/uploads/<uuid>.pdf`; the unguessable URL is the only thing protecting it, the same model as the
  form URLs themselves. The tradeoff: an attachment lives in a mailbox forever, whereas **these
  links die if the VM is retired or `data/` is wiped**. The archive keeps the file, so nothing is
  permanently lost, but old emails will eventually have dead links.
- **`/api/name` is rate-limited** (60/min per IP) because it is otherwise an unauthenticated
  andrewID → name endpoint, i.e. a directory-scraping surface.
- **There is no login, by design** — same as the Google Forms. Anyone with the URL can submit a fake
  evaluation for a student. The administrators are on every email, so it is visible rather than
  prevented. If spam ever appears, add a honeypot or a per-IP limit on the form POSTs.
- **No vote tallying.** The writing form records each evaluator's pass vote and mails it; humans
  track unanimity, exactly as before.

## Open question

- The admin address lists for each form (`PHDFORMS_ADMINS_WRITING` / `_TA`) are still empty. Until
  they are set, submissions only reach the people named on the form.

`docs/writing-form.pdf` is the wording source of truth for the writing form.
