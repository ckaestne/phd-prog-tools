#!/bin/sh
set -e

# /data is normally a bind mount from the host, so it arrives owned by whoever
# created it there — something the image cannot know at build time, and which a
# Dockerfile `chown` cannot fix because the mount replaces the directory.
#
# Rather than force the container's own user onto it (which would leave the
# archive owned by an unknown uid on the host, needing root to read), adopt the
# directory's existing owner and run as them. The host keeps ownership of its
# data; we still never run the server as root.
if [ "$(id -u)" = "0" ]; then
  uid=$(stat -c %u /data)
  gid=$(stat -c %g /data)

  # Root-owned means nothing was bind-mounted (a fresh named volume, or no
  # mount at all): there is no host owner to adopt, so hand it to deno.
  if [ "$uid" = "0" ]; then
    chown deno:deno /data
    uid=$(id -u deno)
    gid=$(id -g deno)
  fi

  exec setpriv --reuid="$uid" --regid="$gid" --clear-groups /usr/bin/deno "$@"
fi

# Already unprivileged (e.g. `docker run --user`): nothing to adjust, just run.
exec /usr/bin/deno "$@"
