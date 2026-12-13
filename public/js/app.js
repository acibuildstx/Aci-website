(function () {
  const cfg = window.ACI_CONFIG;
  const esc = window.ACI_UI.escape;
  const filters = [
    ["all", "All"], ["flooring", "Flooring"], ["tile", "Tile Work"],
    ["painting", "Painting"], ["carpentry", "Carpentry"], ["fences", "Fences"],
    ["decks", "Decks"], ["kitchens", "Kitchen Remodels"], ["bathrooms", "Bathroom Remodels"],
    ["cabinetry", "Cabinets"], ["patios", "Patios"], ["windows-doors", "Windows & Doors"],
    ["renovations", "Renovations"]
  ];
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
    const heroCap = document.getElementById("heroCaption");
    if (heroCap && cfg.hero.heroCaption) {
      heroCap.textContent = cfg.hero.heroCaption;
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

    const tabs = document.getElementById("galleryTabs");
    if (!tabs) return;
    const weekly = photosFor(cfg.weeklyProjectSlug);
    const featured = document.getElementById("weeklyPhoto");
    if (weekly.length) {
      featured.src = resolveMediaUrl(weekly[0].url);
      document.getElementById("weekly-project").hidden = false;
      if (weekly.length > 1) {
        renderCarousel("previousCarousel", weekly.slice(1), "Previous Projects", true);
        document.getElementById("weeklyArchive").hidden = false;
      }
    }

    for (const [slug, label] of filters) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-tab";
      button.textContent = label;
      button.onclick = () => {
        for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab === button));
        const photos = slug === "all"
          ? filters.slice(1).flatMap(([category]) => photosFor(category))
          : photosFor(slug);
        renderCarousel("workCarousel", photos, label);
        document.getElementById("galleryEmpty").hidden = photos.length > 0;
      };
      tabs.append(button);
    }
    tabs.firstElementChild.click();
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
      card.onclick = () => openLightbox(photoOnly ? { url: photo.url } : photo, photoOnly ? "" : label);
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

  function openLightbox(photo, categoryName) {
    const lb = document.getElementById("lightbox");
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

    cap.textContent = categoryName;
    cap.hidden = !categoryName;
    lb.hidden = false;
    lastFocus = document.activeElement;
    document.getElementById("lightboxClose").focus();
  }

  function setupLightbox() {
    document.getElementById("lightboxClose").onclick = closeLightbox;
    document.getElementById("lightboxCloseBg").onclick = closeLightbox;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.getElementById("lightbox").hidden) closeLightbox();
      if (e.key === "Tab" && !document.getElementById("lightbox").hidden) { e.preventDefault(); document.getElementById("lightboxClose").focus(); }
    });
  }


  if (document.getElementById("heroImg")) renderStaticSections();
  setupLightbox();
  loadGalleryData();
})();
