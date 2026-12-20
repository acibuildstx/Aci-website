(function () {
  const cfg = window.ACI_CONFIG;
  const esc = window.ACI_UI.escape;
  const trades = [
    ["Flooring", ["flooring"]],
    ["Tile", ["tile"]],
    ["Punch Lists / Make-Readies", ["punch-lists", "make-readies", "punch-lists-make-readies"]],
    ["Outdoor Repairs & Improvements", ["fences", "decks", "patios", "exterior-siding"]],
    ["Kitchen Renovations", ["kitchens", "cabinetry"]],
    ["Bathroom Renovations", ["bathrooms"]],
    ["Painting", ["painting"]],
    ["Carpentry", ["carpentry"]],
    ["Renovations", ["renovations"]],
    ["Windows & Doors", ["windows-doors"]],
    ["Property Maintenance & Repairs", ["property-maintenance", "custom-installations"]]
  ];
  let album, position, title;
  let lastFocus;
  function closeLightbox() { document.getElementById("lightbox").hidden = true; lastFocus?.focus(); }

  function resolveMediaUrl(path) {
    return window.ACI_UI.media(path);
  }

  function renderStaticSections() {
    const heroImg = document.getElementById("heroImg");
    if (heroImg && cfg.hero.heroImage) {
      heroImg.src = resolveMediaUrl(cfg.hero.heroImage);
    }

    document.getElementById("aboutBody").textContent = cfg.about.body;
    document.getElementById("aboutPillars").innerHTML = cfg.about.pillars.map(p => `
      <div class="pillar-card">
        <h3>${p.label}</h3>
        <p>${p.detail}</p>
      </div>
    `).join("");
  }

  async function loadGalleryData() {
    let categories = cfg.starterCategories;
    try {
      const response = await fetch("/api/gallery");
      if (response.ok) {
        const data = await response.json();
        if (data.initialized && Array.isArray(data.categories)) categories = data.categories;
      }
    } catch {
      // Starter photos are available while the gallery API is unreachable.
    }
    const visible = categories.filter(category => category.visible && category.photos?.length);
    const photosFor = slug => visible.find(category => category.slug === slug)?.photos ?? [];
    const maintenance = photosFor("property-maintenance");
    if (document.getElementById("maintenanceCarousel") && maintenance.length) {
      renderCarousel("maintenanceCarousel", maintenance, "Property Maintenance");
      document.getElementById("maintenanceProjects").hidden = false;
    }

    const grid = document.getElementById("tradeGrid");
    if (!grid) return;
    // Reserve maintenance photos for their own card even though it renders last.
    const maintenanceUrls = new Set(maintenance.map(photo => resolveMediaUrl(photo.url)));
    const seen = new Set();
    function uniquePhoto(photo) {
      const url = resolveMediaUrl(photo.url);
      if (!url || seen.has(url)) return false;
      seen.add(url);
      return true;
    }
    const pairs = [
      ...photosFor("before-after"),
      ...trades.flatMap(([, slugs]) => slugs.flatMap(photosFor)).filter(photo => photo.before_url)
    ].filter(uniquePhoto);
    if (pairs.length) {
      renderCarousel("pairCarousel", pairs, "Before & After");
      document.getElementById("beforeAfter").hidden = false;
    }

    const weekly = photosFor(cfg.weeklyProjectSlug);
    const featured = document.getElementById("weeklyPhoto");
    if (weekly.length) {
      featured.src = resolveMediaUrl(weekly[0].url);
      const progress = document.getElementById("weeklyProgress");
      progress.textContent = weekly[0].caption || "";
      progress.hidden = !progress.textContent;
      document.getElementById("weekly-project").hidden = false;
      if (weekly.length > 1) {
        renderCarousel("previousCarousel", weekly.slice(1), "Previous Projects", true);
        document.getElementById("weeklyArchive").hidden = false;
      }
    }

    for (const [label, slugs] of trades) {
      const photos = slugs.flatMap(slug => photosFor(slug).filter(photo =>
        slug === "property-maintenance" || !maintenanceUrls.has(resolveMediaUrl(photo.url))
      )).filter(uniquePhoto);
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (photos.length) {
        const cover = Math.max(0, photos.findIndex(photo => photo.is_cover));
        const image = document.createElement("img");
        image.src = resolveMediaUrl(photos[cover].url);
        image.alt = "";
        image.loading = "lazy";
        button.prepend(image);
        button.onclick = () => openLightbox(photos, cover, label, button);
      } else {
        const empty = document.createElement("span");
        empty.textContent = "Photos coming soon";
        button.prepend(empty);
        button.disabled = true;
      }
      grid.append(button);
    }
  }

  function renderCarousel(id, photos, label, photoOnly = false) {
    const carousel = document.getElementById(id);
    carousel.resizeObserver?.disconnect();
    carousel.hidden = photos.length === 0;
    carousel.innerHTML = `
      <div class="carousel-track" tabindex="0" aria-label="Scrollable photos"></div>
      <div class="carousel-controls">
        <button type="button" aria-label="Previous photo">‹</button>
        <span class="carousel-counter" aria-live="polite"></span>
        <button type="button" aria-label="Next photo">›</button>
      </div>`;
    const track = carousel.firstElementChild;
    const [previous, counter, next] = carousel.lastElementChild.children;
    const cards = photos.map((photo, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "carousel-card";
      const image = document.createElement("img");
      image.src = resolveMediaUrl(photo.url);
      image.alt = photoOnly ? `Previous project ${index + 1}` : photo.caption || `${label} project ${index + 1}`;
      image.loading = "lazy";
      card.append(image);
      card.onclick = () => openLightbox(photos, index, photoOnly ? "" : label, card);
      return card;
    });
    track.append(...cards);
    if (!cards.length) return;

    const offsets = () => cards.map(card => card.offsetLeft);
    const syncControls = () => {
      const start = track.scrollLeft;
      const end = start + track.clientWidth;
      const positions = offsets();
      const first = positions.findIndex(position => position >= start - 2);
      const last = positions.findLastIndex(position => position + cards[0].offsetWidth <= end + 2);
      const from = Math.max(0, Math.min(first < 0 ? cards.length - 1 : first, last)) + 1;
      const to = Math.max(from, last + 1);
      const text = `${from === to ? from : `${from}–${to}`} / ${cards.length}`;
      if (counter.textContent !== text) counter.textContent = text;
      previous.setAttribute("aria-disabled", String(start <= 2));
      next.setAttribute("aria-disabled", String(end >= track.scrollWidth - 2));
    };
    const move = direction => {
      const max = track.scrollWidth - track.clientWidth;
      const positions = [...new Set(offsets().map(position => Math.min(position, max)))];
      const target = direction > 0
        ? positions.find(position => position > track.scrollLeft + 2)
        : positions.findLast(position => position < track.scrollLeft - 2);
      if (target !== undefined) track.scrollTo({ left: target });
    };
    previous.onclick = () => move(-1);
    next.onclick = () => move(1);
    track.addEventListener("scroll", syncControls, { passive: true });
    carousel.resizeObserver = new ResizeObserver(syncControls);
    carousel.resizeObserver.observe(track);
    syncControls();
  }

  function openLightbox(photos, index, label, trigger) {
    album = photos;
    position = index;
    title = label;
    lastFocus = trigger;
    document.getElementById("lightbox").hidden = false;
    document.getElementById("photoNav").hidden = photos.length < 2;
    showPhoto(0);
    document.getElementById("lightboxClose").focus();
  }

  function showPhoto(delta) {
    position = (position + delta + album.length) % album.length;
    const photo = album[position];
    const categoryName = title;

    const media = document.getElementById("lightboxMedia");
    const cap = document.getElementById("lightboxCaption");

    if (photo.before_url) {
      media.innerHTML = `
        <div class="ba-compare-grid">
          <div class="ba-pane">
            <span>Before</span>
            <img src="${resolveMediaUrl(photo.before_url)}" alt="Before: ${esc(photo.caption || categoryName)}" />
          </div>
          <div class="ba-pane">
            <span>${photo.caption?.includes("in Progress") ? "Progress" : "After"}</span>
            <img src="${resolveMediaUrl(photo.url)}" alt="${photo.caption?.includes("in Progress") ? "Progress" : "After"}: ${esc(photo.caption || categoryName)}" />
          </div>
        </div>
      `;
    } else {
      media.innerHTML = `<img src="${resolveMediaUrl(photo.url)}" alt="${esc(photo.caption || categoryName)}" />`;
    }

    cap.textContent = [categoryName, (position + 1) + " / " + album.length].filter(Boolean).join(" · ");
  }

  function setupLightbox() {
    const box = document.getElementById("lightbox");
    const nav = document.createElement("div");
    nav.id = "photoNav";
    nav.innerHTML = '<button type="button">Previous</button><button type="button">Next</button>';
    box.querySelector(".lightbox-dialog").append(nav);
    nav.firstElementChild.onclick = () => showPhoto(-1);
    nav.lastElementChild.onclick = () => showPhoto(1);
    box.querySelector(".lightbox-caption").setAttribute("aria-live", "polite");
    let start;
    const media = document.getElementById("lightboxMedia");
    media.ontouchstart = e => { start = e.touches.length === 1 ? e.touches[0] : null; };
    media.ontouchend = e => {
      if (!start) return;
      const end = e.changedTouches[0];
      const dx = end.clientX - start.clientX;
      if (Math.abs(dx) > Math.max(45, Math.abs(end.clientY - start.clientY))) showPhoto(dx < 0 ? 1 : -1);
      start = null;
    };
    document.getElementById("lightboxClose").onclick = closeLightbox;
    document.getElementById("lightboxCloseBg").onclick = closeLightbox;
    document.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") showPhoto(-1);
      if (e.key === "ArrowRight") showPhoto(1);
      if (e.key === "Tab") {
        e.preventDefault();
        const buttons = [...box.querySelectorAll("button")].filter(b => b.offsetWidth);
        const index = buttons.indexOf(document.activeElement);
        buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
    });
  }


  if (document.getElementById("heroImg")) renderStaticSections();
  setupLightbox();
  loadGalleryData();
})();
