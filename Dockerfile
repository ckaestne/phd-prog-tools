FROM denoland/deno:2.6.9

WORKDIR /app

# Dependencies first, so edits to the app don't re-download them on every build.
COPY deno.json deno.lock ./
COPY main.ts ./
COPY src/ ./src/
# Warms the module cache, including npm:ldapjs, so the container never needs to
# fetch anything at startup.
RUN deno cache main.ts

COPY static/ ./static/

# Submissions, uploads and the dev outbox live here. Mount a volume over it:
# everything in it is student evaluation data that must survive the container.
ENV PHDFORMS_DATA_DIR=/data
RUN mkdir -p /data && chown -R deno:deno /data /app

COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["deno", "eval", "const r = await fetch('http://localhost:8080/'); Deno.exit(r.ok ? 0 : 1)"]

# Starts as root only to fix ownership of the bind-mounted /data, then drops to
# the deno user; see entrypoint.sh. The server itself never runs as root.
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["run", "--allow-net", "--allow-read=/app,/data", "--allow-write=/data", "--allow-env", "--allow-sys", "main.ts"]
