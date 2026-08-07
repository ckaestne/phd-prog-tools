# PhD Program Forms

Three evaluation forms for the CMU S3D PhD programs — a **Writing Review Form** (`/writing`), a
**Faculty TA Evaluation Form** (`/ta`), and a **Practicum approval (SE)** form (`/practicum-se`) —
replacing the equivalent Google Forms.

The point of this app is the one thing Google Forms cannot do: **send each submission to everyone
who needs it**, not just to a spreadsheet.

|                            | Writing          | TA                 | Practicum (SE)   |
| -------------------------- | ---------------- | ------------------ | ---------------- |
| Evaluator filling the form | yes (_reviewer_) | yes (_instructor_) | yes (_approver_) |
| Student being evaluated    | yes (_author_)   | yes (_student_)    | yes (_student_)  |
| Student's advisor(s)       | —                | yes (_advisor_)    | —                |
| Program administrators     | yes              | yes                | yes              |

After submitting, the confirmation page lists every recipient with their role and shows the exact
message that was sent. Every submission is also archived as a JSON file, so a lost email is never a
lost evaluation.

## Design in one paragraph

Everyone is identified by **andrewID**, which maps mechanically to `<andrewid>@andrew.cmu.edu`. That
means there is no roster to maintain, no typed email addresses, and — because a valid andrewID can
only ever produce an `@andrew.cmu.edu` address — no way to use the app to mail arbitrary recipients.
Both forms are plain data in `src/forms.ts`; one renderer, one validator, and one email builder all
just walk that list, so a question can never be silently missing from the email. Adding or
reordering a question is a one-line change there. No framework, no build step, no database, and no
client-side JavaScript at all.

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

Compose runs two containers: the app, and a **Caddy** reverse proxy on ports 80 and 443 that
terminates TLS (see [Deployment](#deployment)). The app is not published to the host — only Caddy
reaches it. The app container starts as root only long enough to match `/data` to the ownership of
the host directory you mounted, then drops to an unprivileged user; the server itself never runs as
root, and files in `./data` end up owned by you, not by some uid you would need `sudo` to read.

For local work without certificates, serve plain HTTP on port 80:

```sh
SITE_ADDRESS=:80 docker compose up -d --build   # http://localhost, no TLS
```

In `dev` mail mode nothing is sent: each message is written to `data/outbox/*.eml`, which opens in
Thunderbird or Mail.app and renders exactly as recipients will see it.

## Configuration

Environment variables, validated at startup — a bad value fails fast rather than silently dropping a
recipient later. The deployment values live in `compose.yaml`.

| Variable                       | Default                                | Notes                                            |
| ------------------------------ | -------------------------------------- | ------------------------------------------------ |
| `PHDFORMS_PORT`                | `8080`                                 |                                                  |
| `PHDFORMS_BASE_URL`            | `http://localhost:8080`                | Used to build upload links in email              |
| `PHDFORMS_DATA_DIR`            | `data` (`/data` in Docker)             | Submissions, uploads, dev outbox                 |
| `PHDFORMS_MAIL_MODE`           | `dev`                                  | `dev` writes `.eml` files; `smtp` sends for real |
| `PHDFORMS_MAIL_FROM`           | `S3D PhD Forms <no-reply@s3d.cmu.edu>` |                                                  |
| `PHDFORMS_ADMINS_WRITING`      | _(none)_                               | Comma-separated; copied on writing reviews       |
| `PHDFORMS_ADMINS_TA`           | _(none)_                               | Comma-separated; copied on TA evaluations        |
| `PHDFORMS_ADMINS_PRACTICUM`    | _(none)_                               | Comma-separated; copied on practicum approvals   |
| `PHDFORMS_MAX_PDF_BYTES`       | `31457280` (30 MB)                     |                                                  |
| `PHDFORMS_SMTP_HOST` / `_PORT` | —                                      | Required when `MAIL_MODE=smtp`                   |
| `PHDFORMS_SMTP_USER` / `_PASS` | _(none)_                               | Only for an authenticated relay; unset = no auth |

## Sending mail

Mail goes out through CMU's relay, **`relay.andrew.cmu.edu:25`**, which authorizes by source IP.
That means **no credentials** — `PHDFORMS_SMTP_USER`/`_PASS` are left unset, and no password ever
touches config. `compose.yaml` is already set up this way; the only thing to fill in is the admin
address lists. The sender is `noreply@cs.cmu.edu`.

- The relay must be reachable from wherever this runs, and that host's IP must be authorized. From a
  Docker container, outbound traffic is NAT'd through the host, so the VM's authorized IP is what
  the relay sees.
- `Reply-To` points at the evaluator, so a student replying to their evaluation reaches a human even
  though the `From` is a no-reply address.
- We tried Gmail SMTP first (all CMU mail is Google Workspace); App Passwords are disabled on the
  tenant and self-service OAuth expires weekly, so the IP-authorized relay is both simpler and has
  no secret to leak. If an authenticated relay is ever needed instead, set `SMTP_USER`/`_PASS` and
  the same code authenticates over STARTTLS.

`scripts/send-test.py` sends one message through the relay with no dependencies, to confirm a host
can reach it before deploying:

```sh
python3 scripts/send-test.py            # run ON the authorized VM
```

To check the app's own output without sending real mail, point it at MailHog:

```sh
docker run -d -p 1025:1025 -p 8025:8025 mailhog/mailhog
PHDFORMS_MAIL_MODE=smtp PHDFORMS_SMTP_HOST=localhost PHDFORMS_SMTP_PORT=1025 deno task start
# watch it arrive at http://localhost:8025
```

### Test mode

`--test` (or `PHDFORMS_TEST_REDIRECT=<address>`) sends **real** mail through the relay but redirects
every message to one inbox instead of the real recipients — for confirming end-to-end delivery
without mailing students and advisors. The subject is prefixed `[TEST]` and the body lists who each
message would have gone to, so routing is still verifiable.

```sh
deno task dev --test                      # redirects to the built-in default address
PHDFORMS_TEST_REDIRECT=you@andrew.cmu.edu deno task start   # or choose the inbox
```

In Docker, add `PHDFORMS_TEST_REDIRECT` to `compose.yaml`. Remove it to go live.

## Why there is no name lookup

The app shows andrewIDs and addresses, never people's names, and both forms link to
<https://directory.andrew.cmu.edu> — where a submitter looks up an andrewID, or who a student's
advisors are, anyway.

Resolving names automatically was tried and abandoned. CMU's directory is at `ldap.cmu.edu`
(`ldap.andrew.cmu.edu`, which some documentation mentions, does not resolve at all). An anonymous
bind _succeeds_ and `dc=cmu,dc=edu` is readable, but every search under `ou=Person` returns zero
entries — including for people who certainly exist. It would need a directory service account, and
the failure mode is nasty: "bind succeeded, zero results" is indistinguishable from "no such
person", so a lookup without read access would confidently tell every reviewer that their own
correct andrewID does not exist. Not worth it for a cosmetic feature. See git history for the
implementation if it is ever wanted.

## Deployment

Runs at `https://phd-prog-tools.s3d.cmu.edu` on a CMU VM. The bundled Caddy proxy handles HTTPS: on
first start it obtains a Let's Encrypt certificate for the hostname and renews it automatically,
with no cert files to manage. For that to work:

- The VM must be reachable from the internet on **ports 80 and 443**, and
  `phd-prog-tools.s3d.cmu.edu` must resolve to it — Let's Encrypt validates over both.
- The certificate and ACME state live in the `caddy_data` Docker volume. It must persist across
  restarts, or Caddy re-requests a certificate each time and hits Let's Encrypt's rate limits.
  `docker
  compose down` **without** `-v` keeps it; `down -v` wipes it.
- The proxy hostname and ACME contact are the `SITE_ADDRESS` / `ACME_EMAIL` env vars, defaulting to
  the production values in `compose.yaml`. If CMU blocks inbound 80/443 or issues its own
  certificate, swap the Caddy service for one that mounts a cert file — the app is unchanged.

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

- The admin address lists for each form (`PHDFORMS_ADMINS_WRITING` / `_TA` / `_PRACTICUM`) are
  still empty. Until they are set, submissions only reach the people named on the form.

`docs/writing-form.pdf` is the wording source of truth for the writing form.
