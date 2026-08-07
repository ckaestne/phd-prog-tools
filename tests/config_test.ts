import { assert, assertEquals, assertThrows } from "@std/assert";
import { loadConfig } from "../src/config.ts";

const base = {
  PHDFORMS_ADMINS_WRITING: "w@cs.cmu.edu",
  PHDFORMS_ADMINS_TA: "t@s3d.cmu.edu",
  PHDFORMS_ADMINS_PRACTICUM: "p@s3d.cmu.edu",
};

Deno.test("test mode is off by default", () => {
  assertEquals(loadConfig(base, []).testRedirect, "");
});

Deno.test("--test redirects to the built-in address", () => {
  assertEquals(loadConfig(base, ["--test"]).testRedirect, "ckaestne@andrew.cmu.edu");
});

Deno.test("PHDFORMS_TEST_REDIRECT overrides the --test default", () => {
  const cfg = loadConfig({ ...base, PHDFORMS_TEST_REDIRECT: "someone@andrew.cmu.edu" }, ["--test"]);
  assertEquals(cfg.testRedirect, "someone@andrew.cmu.edu");
});

Deno.test("PHDFORMS_TEST_REDIRECT works without the flag", () => {
  assertEquals(
    loadConfig({ ...base, PHDFORMS_TEST_REDIRECT: "x@cmu.edu" }, []).testRedirect,
    "x@cmu.edu",
  );
});

Deno.test("a non-address redirect target fails fast at startup", () => {
  assertThrows(() => loadConfig({ ...base, PHDFORMS_TEST_REDIRECT: "not-an-email" }, []));
});

Deno.test("unrelated args do not enable test mode", () => {
  assert(!loadConfig(base, ["--watch", "somefile"]).testRedirect);
});
