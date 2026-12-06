(function () {
  const cfg = window.ACI_CONFIG;
  const esc = window.ACI_UI.escape;
  let categories = [];
  let activeSlug = "";
  let featuredTimer;
  let featuredIndex = 0;
  const featuredOrder = ["property-maintenance", "flooring", "tile", "painting", "carpentry", "fences", "decks", "kitchens", "bathrooms"];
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
    let initialized = false;
    try {
      const res = await fetch("/api/gallery");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.categories) && data.initialized === true) {
          initialized = true;
          categories = data.categories.filter(c => c.visible && c.photos?.length);
          // The featured maintenance-first carousel owns the hero image.
        }
      }
    } catch (_) {
      // Fallback to starter config if D1 is not yet bound
    }
    if (!initialized) {
      categories = cfg.starterCategories.filter(c => c.visible && c.photos.length);
    }
    const maintenance = categories.find(category => category.slug === "property-maintenance");
    renderMaintenanceStrip(maintenance);
    if (!document.getElementById("galleryTabs")) return;
    categories = categories.filter(category => category.slug !== "property-maintenance");
    categories.sort((a, b) => {
      const rank = slug => featuredOrder.indexOf(slug) < 0 ? 100 : featuredOrder.indexOf(slug);
      return rank(a.slug) - rank(b.slug) || (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });
    if (categories.length && !categories.some(c => c.slug === activeSlug)) {
      activeSlug = categories[0].slug;
    }
    renderGalleryControls();
    renderActiveCategory();
    setupFeaturedCarousel();
  }

  function renderMaintenanceStrip(category) {
    const strip = document.querySelector(".pm-photo-strip");
    if (!strip || !category) return;
    for (const photo of category.photos.slice(0, 8)) {
      const button = document.createElement("button");
      button.type = "button";
      const image = document.createElement("img");
      image.src = resolveMediaUrl(photo.url);
      image.alt = photo.caption || `Property maintenance project ${strip.children.length + 1}`;
      image.loading = "lazy";
      button.append(image);
      button.addEventListener("click", () => openLightbox(photo, category.name));
      strip.append(button);
    }
    strip.hidden = false;
  }

  function setupFeaturedCarousel() {
    const viewport = document.getElementById("featuredImage");
    const thumbs = document.getElementById("featuredThumbs");
    const caption = document.getElementById("featuredCaption");
    const featured = categories.filter(c => c.photos?.length).slice(0, 9);
    if (!viewport || !thumbs || !featured.length) return;
    clearInterval(featuredTimer);
    featuredIndex = 0;
    function show(i) {
      featuredIndex = (i + featured.length) % featured.length;
      const cat = featured[featuredIndex];
      const photo = cat.photos.find(p => p.is_cover) || cat.photos[0];
      const url = resolveMediaUrl(photo.url);
      viewport.src = url;
      viewport.alt = `${cat.name} project by Absolute Custom Installations`;
      caption.textContent = cat.name;
      document.getElementById("featuredGalleryLink").href = `#portfolio`;
      thumbs.querySelectorAll("button").forEach((btn, index) => {
        btn.setAttribute("aria-pressed", String(index === featuredIndex));
      });
      const hero = document.getElementById("heroImg");
      if (hero && featuredIndex === 0) hero.src = resolveMediaUrl(cfg.hero.heroImage);
    }
    const restart = () => {
      clearInterval(featuredTimer);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        featuredTimer = setInterval(() => show(featuredIndex + 1), 5500);
      }
    };
    thumbs.innerHTML = featured.map((cat, index) => {
      const photo = cat.photos.find(p => p.is_cover) || cat.photos[0];
      return `<button type="button" class="featured-thumb" data-index="${index}" aria-label="Show ${esc(cat.name)}" aria-pressed="false"><img src="${esc(resolveMediaUrl(photo.url))}" alt="" loading="lazy"><span>${esc(cat.name)}</span></button>`;
    }).join("");
    thumbs.querySelectorAll("button").forEach(btn => btn.addEventListener("click", () => {
      show(Number(btn.dataset.index)); restart();
    }));
    document.getElementById("featuredGalleryLink").addEventListener("click", () => {
      activeSlug = featured[featuredIndex].slug;
      renderGalleryControls(); renderActiveCategory();
    });
    show(0); restart();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearInterval(featuredTimer); else restart();
    });
  }

  function renderGalleryControls() {
    const tabsEl = document.getElementById("galleryTabs");
    const selectEl = document.getElementById("mobileCategorySelect");

    tabsEl.innerHTML = categories.map(cat => `
      <button
        type="button"
        class="gallery-tab"
        role="tab"
        aria-selected="${cat.slug === activeSlug}"
        data-slug="${esc(cat.slug)}">
        ${esc(cat.name)}
      </button>
    `).join("");

    selectEl.innerHTML = categories.map(cat => `
      <option value="${esc(cat.slug)}" ${cat.slug === activeSlug ? "selected" : ""}>${esc(cat.name)}</option>
    `).join("");

    tabsEl.querySelectorAll(".gallery-tab").forEach(btn => {
      btn.addEventListener("click", () => {
        activeSlug = btn.dataset.slug;
        renderGalleryControls();
        renderActiveCategory();
      });
    });

    selectEl.onchange = (e) => {
      activeSlug = e.target.value;
      renderGalleryControls();
      renderActiveCategory();
    };
  }

  function renderActiveCategory() {
    const cat = categories.find(c => c.slug === activeSlug);
    if (!cat) {
      document.getElementById("activeCategoryTitle").textContent = "";
      document.getElementById("activeCategoryCount").textContent = "0 Featured Photos";
      document.getElementById("galleryGrid").replaceChildren();
      return;
    }

    // Gallery limits can be adjusted per category without changing the others.
    // The owner's three preferred images should be first in each photos array.
    const photoLimits = {
      "flooring": 10,
      "tile": 10,
      "renovations": 7
    };
    const photoLimit = photoLimits[cat.slug] ?? 5;
    const featuredPhotos = (cat.photos || []).slice(0, photoLimit);
    document.getElementById("activeCategoryTitle").textContent = cat.name;
    document.getElementById("activeCategoryCount").textContent =
      `${featuredPhotos.length} Featured Photo${featuredPhotos.length === 1 ? "" : "s"}`;

    const grid = document.getElementById("galleryGrid");
    if (!featuredPhotos.length) {
      grid.innerHTML = `<p class="section-intro">Project photographs for ${esc(cat.name)} are being updated.</p>`;
      return;
    }

    // Show both stages together when every featured photo has a matching before image.
    if (cat.slug === "before-after" && featuredPhotos.every(photo => photo.before_url)) {
      grid.classList.add("ba-gallery");
      grid.innerHTML = featuredPhotos.map((photo, idx) => `
        <figure tabindex="0" role="button" class="photo-card ba-pair-card" data-photo-idx="${idx}" style="margin:0;">
          <div class="ba-pair-images">
            <div><span>Before</span><img src="${resolveMediaUrl(photo.before_url)}" alt="Before: ${esc(photo.caption || cat.name)}" loading="lazy" /></div>
            <div><span>${idx === 3 ? "Progress" : "After"}</span><img src="${resolveMediaUrl(photo.url)}" alt="${idx === 3 ? "Progress" : "After"}: ${esc(photo.caption || cat.name)}" loading="lazy" /></div>
          </div>
        </figure>
      `).join("");
      grid.querySelectorAll(".photo-card").forEach(card => {
        card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); card.click(); } });
        card.addEventListener("click", () => openLightbox(featuredPhotos[Number(card.dataset.photoIdx)], cat.name));
      });
      return;
    }
    grid.classList.remove("ba-gallery");
    grid.innerHTML = featuredPhotos.map((photo, idx) => `
      <figure tabindex="0" role="button" class="photo-card" data-photo-idx="${idx}" style="margin:0;">
        <div class="photo-card-img-wrap">
          <img src="${resolveMediaUrl(photo.url)}" alt="${esc(photo.caption || cat.name)}" loading="lazy" />
          ${photo.before_url ? `<span class="ba-badge">Before &amp; After</span>` : ""}
        </div>
      </figure>
    `).join("");

    grid.querySelectorAll(".photo-card").forEach(card => {
      card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); card.click(); } });
      card.addEventListener("click", () => {
        const photo = featuredPhotos[Number(card.dataset.photoIdx)];
        openLightbox(photo, cat.name);
      });
    });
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
    lb.hidden = false;
    lastFocus = document.activeElement;
    document.getElementById("lightboxClose").focus();
  }

  function setupPresetsAndLightbox() {
    document.addEventListener("click", (e) => {
      const preset = e.target.closest("[data-preset-service]");
      if (preset) {
        const select = document.getElementById("serviceType");
        const val = preset.dataset.presetService;
        if ([...select.options].some(o => o.value === val)) {
          select.value = val;
        }
      }
    });

    document.getElementById("lightboxClose").onclick = closeLightbox;
    document.getElementById("lightboxCloseBg").onclick = closeLightbox;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.getElementById("lightbox").hidden) closeLightbox();
      if (e.key === "Tab" && !document.getElementById("lightbox").hidden) { e.preventDefault(); document.getElementById("lightboxClose").focus(); }
    });
  }


  if (document.getElementById("heroImg")) renderStaticSections();
  setupPresetsAndLightbox();
  loadGalleryData();
})();
