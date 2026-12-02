(function () {
  for (const share of document.querySelectorAll("[data-share]")) {
    const emailLink = share.querySelector("[data-share-trigger]");
    const options = share.querySelector("[data-share-options]");
    const url = options.querySelector("input");
    const copyButton = options.querySelector("[data-copy-link]");
    const status = options.querySelector('[role="status"]');

    // Without JavaScript, the original link opens an email draft.
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = emailLink.className;
    trigger.textContent = emailLink.textContent;
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", options.id);
    emailLink.replaceWith(trigger);

    trigger.addEventListener("click", async () => {
      if (!options.hidden) {
        options.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        return;
      }

      if (navigator.share) {
        try {
          await navigator.share({ title: "Absolute Custom Installations", url: url.value });
          return;
        } catch (error) {
          if (error.name === "AbortError") return;
        }
      }

      options.hidden = false;
      status.textContent = "";
      trigger.setAttribute("aria-expanded", "true");
      url.focus();
    });

    copyButton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url.value);
        status.textContent = "Link copied.";
      } catch {
        url.focus();
        url.select();
        status.textContent = "Copy the selected link to share it.";
      }
    });
  }
})();
