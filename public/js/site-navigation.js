(function () {
  const menuBtn = document.getElementById("mobileMenuBtn");
  const nav = document.getElementById("primaryNav");
  menuBtn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });

  nav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      nav.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    });
  });
})();

(function () {
  const bar = document.querySelector(".mobile-actions");
  if (!bar) return;
  const mobile = matchMedia("(max-width: 768px)");
  const controls = document.querySelectorAll(".site-footer a, .service-form button[type='submit']");
  let frame;

  function update() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!mobile.matches) return;
      const barRect = bar.getBoundingClientRect();
      const overlaps = Array.from(controls).some(control => {
        const rect = control.getBoundingClientRect();
        return rect.top < barRect.bottom && rect.bottom > barRect.top
          && rect.left < barRect.right && rect.right > barRect.left;
      });
      bar.toggleAttribute("data-overlap", overlaps);
    });
  }

  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  new ResizeObserver(update).observe(document.body);
  update();
})();

(function () {
  const group = document.querySelector(".service-tabs");
  if (!group) return;
  const mobile = matchMedia("(max-width: 768px)");
  const buttons = Array.from(group.querySelectorAll("button"));
  const tabForHash = hash => buttons.find(button => `#${button.getAttribute("aria-controls")}` === hash);
  let active = tabForHash(location.hash) || buttons[0];
  function update() {
    group.hidden = !mobile.matches;
    for (const button of buttons) {
      const selected = button === active;
      button.setAttribute("aria-pressed", String(selected));
      document.getElementById(button.getAttribute("aria-controls")).hidden = mobile.matches && !selected;
    }
  }
  for (const button of buttons) button.addEventListener("click", () => {
    active = button;
    update();
  });
  document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || !mobile.matches || link.origin !== location.origin || link.pathname !== location.pathname) return;
    const target = tabForHash(link.hash);
    if (!target) return;
    active = target;
    update();
  });
  window.addEventListener("hashchange", () => {
    const target = tabForHash(location.hash);
    if (!target) return;
    active = target;
    update();
  });
  mobile.addEventListener("change", update);
  update();
})();
