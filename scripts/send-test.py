#!/usr/bin/env python3
"""Send one test message through relay.andrew.cmu.edu to confirm the VM can relay.

Run this ON the VM that has relay access (this relay authorizes by IP, so there
are no credentials). Nothing here is specific to the app — it just proves the
path works before pointing the app at it.

    python3 scripts/send-test.py                      # to ckaestne@andrew.cmu.edu
    python3 scripts/send-test.py you@andrew.cmu.edu   # to someone else
"""
import smtplib
import sys
from email.message import EmailMessage

RELAY = "relay.andrew.cmu.edu"
PORT = 25
SENDER = "noreply@cs.cmu.edu"
RECIPIENT = sys.argv[1] if len(sys.argv) > 1 else "ckaestne@andrew.cmu.edu"

msg = EmailMessage()
msg["From"] = "S3D PhD Forms <%s>" % SENDER
msg["To"] = RECIPIENT
msg["Subject"] = "phd-prog-tools relay test"
msg.set_content(
    "This is a test from relay.andrew.cmu.edu.\n"
    "If you are reading it, the VM can send mail and the app is good to go.\n"
)

print("connecting to %s:%d ..." % (RELAY, PORT))
with smtplib.SMTP(RELAY, PORT, timeout=30) as s:
    s.set_debuglevel(1)  # prints the full SMTP conversation, so a rejection is obvious
    s.ehlo()
    if s.has_extn("starttls"):  # use TLS if the relay offers it; fine if it does not
        s.starttls()
        s.ehlo()
    s.send_message(msg)

print("\nAccepted for delivery to %s." % RECIPIENT)
