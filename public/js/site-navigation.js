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
