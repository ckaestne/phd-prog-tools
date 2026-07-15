// Progressive enhancement for andrewID inputs: resolve the name on blur so a
// typo is visible before the form is sent. Purely advisory — the server
// re-validates every andrewID regardless, and the form works without this file.

(function () {
  "use strict";

  const cache = new Map();

  function show(input, text, cls) {
    const hint = document.querySelector('[data-hint-for="' + input.id + '"]');
    if (!hint) return;
    hint.textContent = text;
    hint.className = "help andrewid-hint " + cls;
  }

  async function lookup(id) {
    if (cache.has(id)) return cache.get(id);
    const res = await fetch("/api/name?id=" + encodeURIComponent(id));
    if (!res.ok) throw new Error("lookup failed");
    const result = await res.json();
    cache.set(id, result);
    return result;
  }

  async function check(input) {
    const id = input.value.trim().toLowerCase();
    if (!id) return show(input, "", "");
    if (!/^[a-z][a-z0-9]{1,19}$/.test(id)) {
      return show(input, "Not a valid andrewID.", "is-danger");
    }
    try {
      const result = await lookup(id);
      if (result.name) show(input, "✓ " + result.name, "is-success");
      // Only warn when lookup is actually working. When it is off, a null name
      // says nothing about whether the person exists, so stay quiet.
      else if (result.enabled) show(input, "✗ No such andrewID — please check.", "is-danger");
      else show(input, "", "");
    } catch {
      show(input, "", "");
    }
  }

  document.querySelectorAll("input[data-andrewid]").forEach(function (input) {
    input.addEventListener("blur", function () {
      check(input);
    });
  });
})();
