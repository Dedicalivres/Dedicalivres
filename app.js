(function () {
  "use strict";

  const config = window.DEDICALIVRES_CONFIG;
  const geo = window.DEDICALIVRES_GEO;

  if (
    !config ||
    !config.supabaseUrl ||
    !config.supabaseAnonKey ||
    !window.supabase
  ) {
    console.error("Configuration Supabase manquante.");
    return;
  }

  const supabaseClient =
    (typeof window.getDedicalivresSupabaseClient === "function" && window.getDedicalivresSupabaseClient()) ||
    window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);

  if (!window.DEDICALIVRES_SUPABASE_CLIENT) {
    window.DEDICALIVRES_SUPABASE_CLIENT = supabaseClient;
  }

  const FAVORITES_KEY = "dedicalivres_favorites";
  const LEAFLET_CSS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  const LEAFLET_JS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  const DEFAULT_LOCATION_RADIUS_KM = 25;

  const eventsGrid = document.getElementById("events-grid");
  const resultsCount = document.getElementById("results-count");
  const pastEventsGrid = document.getElementById("past-events-grid");
  const pastEventsCount = document.getElementById("past-events-count");
  const pastEventsSection = document.getElementById("past-events");
  const favoritesList = document.getElementById("favorites-list");
  const clearFavoritesButton = document.getElementById("clear-favorites");
  const savedEventsSection = document.getElementById("saved-events");

  const form = document.getElementById("submission-form");
  const formFeedback = document.getElementById("form-feedback");
  const submissionTypeSelect = document.getElementById("event-type-submit");
  const dedicaceAuthorFields = document.getElementById("dedicace-author-fields");
  const registrationSubmitFields = document.getElementById("registration-submit-fields");
  const registrationEnabledSubmit = document.getElementById("registration-enabled-submit");
  const registrationSubmitDetails = document.getElementById("registration-submit-details");
  const multipleEventsMode = document.getElementById("multiple-events-mode");
  const duplicateWarning = document.getElementById("duplicate-warning");
  const submissionStartDateInput = form?.querySelector('[name="start_date"]');
  const submissionEndDateInput = form?.querySelector('[name="end_date"]');

  const newsletterForm = document.getElementById("newsletter-form");
  const newsletterFeedback = document.getElementById("newsletter-feedback");

  const searchInput = document.getElementById("search-input");
  const countryFilter = document.getElementById("country-filter");
  const regionFilter = document.getElementById("region-filter");
  const typeFilter = document.getElementById("type-filter");
  const dateFilter = document.getElementById("date-filter");
  const calendarGrid = document.getElementById("agenda-calendar-grid");
  const calendarMonthLabel = document.getElementById("calendar-current-month");
  const calendarPrevButton = document.getElementById("calendar-prev");
  const calendarNextButton = document.getElementById("calendar-next");
  const calendarClearButton = document.getElementById("calendar-clear-date");
  const calendarSelection = document.getElementById("agenda-calendar-selection");

  const mobileMapToggle = document.getElementById("mobile-map-toggle");
  const locateMeButton = document.getElementById("locate-me");
  const locationRadiusSelect = document.getElementById("location-radius");
  const locateStatus = document.getElementById("locate-status");
  const mapPanel = document.getElementById("map-panel");

  const cityInput = document.getElementById("city-input");
  const cityLatInput = document.getElementById("city-lat");
  const cityLngInput = document.getElementById("city-lng");
  const cityHelp = document.getElementById("city-help");
  const citySuggestions = document.getElementById("city-suggestions");
  const countrySubmit = document.getElementById("country-submit");
  const regionSubmit = document.getElementById("region-submit");
  const regionSubmitLabel = document.getElementById("region-submit-label");

  let map;
  let markersLayer;
  let allEvents = [];
  let qualifiedEventLocations = new Map();
  let restoringUrlFilters = false;
  let lastUpcomingCardsHtml = null;
  let lastPastCardsHtml = null;
  let searchableText = new WeakMap();
  let catalogVersion = 0;
  let searchRenderTimer = null;
  let lastRenderedFilterKey = "";
  let calendarBaseKey = "";
  let calendarBaseEvents = [];
  let calendarRenderKey = "";
  let markerByEventId = {};
  let mapFloatingPanel = null;
  let cityAutocompleteTimer = null;
  let cityLookupRevision = 0;
  let citySuggestionCache = new Map();
  let userPosition = null;
  let locationRadiusKm = Number(locationRadiusSelect?.value) || DEFAULT_LOCATION_RADIUS_KM;
  let selectedPreviewImage = null;
  let userMarker = null;
  let pendingMapEvents = [];
  let leafletAssetsPromise = null;
  let mapInitPromise = null;
  let selectedCalendarDate = "";
  let calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const eventImageUploadCache = new Map();
  const authorPortraitUploadCache = new Map();

  const DAY_MS = 24 * 60 * 60 * 1000;
  const AUTHOR_PORTRAIT_FOLDER = "author-portraits";
  const AUTHOR_PORTRAIT_FALLBACK_FOLDER = "event-images";
  const MAX_AUTHOR_PORTRAIT_SIZE = 4 * 1024 * 1024;
  const MAX_EVENT_IMAGE_SIZE = 5 * 1024 * 1024;
  const EVENT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

  const TYPE_META = {
    Salon: { className: "type-salon", color: "#3a1c71" },
    Festival: { className: "type-festival", color: "#ff6b35" },
    Dédicace: { className: "type-dedicace", color: "#16803c" },
    Autre: { className: "type-autre", color: "#2f6fed" }
  };

  function eventDetailHref(id, anchor = "") {
    const resolver =
      window.DEDICALIVRES_EVENT_CANONICAL;

    if (
      resolver &&
      typeof resolver.href === "function"
    ) {
      return resolver.href(id, anchor);
    }

    const base =
      `/event.html?id=${encodeURIComponent(id || "")}`;

    if (!anchor) return base;

    const suffix = String(anchor);

    return base +
      (suffix.startsWith("#")
        ? suffix
        : `#${suffix}`);
  }

  init();

  function init() {
    initGeographyControls();
    initHomeDiscovery();
    bindEvents();
    bindFavorites();
    bindImagePreview();
    populateMonthFilter();
    initSubmissionDateFields();
    initDefaultMapVisibility();

    if (eventsGrid || mapPanel || pastEventsGrid) {
      loadEvents().catch((error) => {
        console.error(error);
        setErrorState("Impossible de charger les événements.");
        window.dispatchEvent(new CustomEvent('dedicalivres:catalog-error'));
      });
    }
  }

  function initDefaultMapVisibility() {
    if (!mapPanel) return;

    mapPanel.classList.add("is-open");

    if (mobileMapToggle) {
      mobileMapToggle.textContent = "Fermer la carte en direct";
      mobileMapToggle.setAttribute("aria-expanded", "true");
      mobileMapToggle.setAttribute("aria-controls", "map-panel");
    }

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting) && mapPanel.classList.contains("is-open")) {
          observer.disconnect();
          requestMapRender();
        }
      });
      observer.observe(mapPanel);
    }
  }

  function bindEvents() {
    document
      .getElementById("apply-filters")
      ?.addEventListener("click", renderFilteredEvents);

    document
      .getElementById("reset-filters")
      ?.addEventListener("click", resetFilters);

    form?.addEventListener("submit", handleFormSubmit);
    form?.addEventListener("input", handleDuplicateSensitiveInput);
    form?.addEventListener("change", handleDuplicateSensitiveInput);
    submissionTypeSelect?.addEventListener("change", syncConditionalSubmissionFields);
    registrationEnabledSubmit?.addEventListener("change", syncRegistrationSubmissionFields);
    multipleEventsMode?.addEventListener("change", syncMultipleEventsMode);
    submissionStartDateInput?.addEventListener("change", () => {
      initSubmissionDateFields({ setDefault: false });
    });
    document
      .getElementById("submitted-author-portrait-input")
      ?.addEventListener("change", () => authorPortraitUploadCache.clear());
    syncConditionalSubmissionFields();
    syncMultipleEventsMode();

    if (newsletterForm) {
      newsletterForm.setAttribute("novalidate", "novalidate");

      newsletterForm.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopPropagation();
        handleNewsletterSubmit(event);
        return false;
      });
    }

    mobileMapToggle?.addEventListener("click", toggleMobileMap);
    locateMeButton?.addEventListener("click", locateUser);
    locationRadiusSelect?.addEventListener("change", handleLocationRadiusChange);
    calendarPrevButton?.addEventListener("click", () => {
      calendarCursor = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() - 1,
        1
      );
      renderAgendaCalendar();
    });
    calendarNextButton?.addEventListener("click", () => {
      calendarCursor = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() + 1,
        1
      );
      renderAgendaCalendar();
    });
    calendarClearButton?.addEventListener("click", clearCalendarDate);
    calendarGrid?.addEventListener("click", handleCalendarClick);
    document.querySelectorAll("[data-calendar-shortcut]").forEach((button) => {
      button.addEventListener("click", handleCalendarShortcut);
    });

    [regionFilter, typeFilter].forEach((el) => {
      el?.addEventListener("change", renderFilteredEvents);
    });

    countryFilter?.addEventListener("change", () => {
      populateAgendaRegionFilter();
      renderFilteredEvents();
    });

    countrySubmit?.addEventListener("change", () => {
      populateSubmissionRegion();
      clearSelectedCity();
      clearCitySuggestions();
      citySuggestionCache.clear();
    });

    dateFilter?.addEventListener("change", () => {
      selectedCalendarDate = "";
      syncCalendarCursorFromMonth(dateFilter.value);
      renderFilteredEvents();
    });

    searchInput?.addEventListener("input", () => {
      window.clearTimeout(searchRenderTimer);
      searchRenderTimer = window.setTimeout(renderFilteredEvents, 200);
    });
    window.addEventListener("popstate", () => {
      restoreAgendaFilters();
      if (!catalogVersion) return;
      restoringUrlFilters = true;
      try {
        renderFilteredEvents();
        renderAgendaCalendar();
      } finally { restoringUrlFilters = false; }
    });

    bindCityAutocomplete();
  }

  function syncDedicaceAuthorFields() {
    if (!dedicaceAuthorFields || !submissionTypeSelect) return;

    const isDedicace = submissionTypeSelect.value === "Dédicace";
    dedicaceAuthorFields.hidden = !isDedicace;

    dedicaceAuthorFields
      .querySelectorAll("input, select, textarea")
      .forEach((field) => {
        field.disabled = !isDedicace;
      });
  }

  function syncConditionalSubmissionFields() {
    syncDedicaceAuthorFields();
    syncRegistrationSubmissionFields();
  }

  function syncRegistrationSubmissionFields() {
    if (!registrationSubmitFields || !submissionTypeSelect) return;

    const isEligible = ["Salon", "Festival"].includes(submissionTypeSelect.value);
    const isEnabled = isEligible && Boolean(registrationEnabledSubmit?.checked);
    registrationSubmitFields.hidden = !isEligible;
    if (registrationEnabledSubmit) registrationEnabledSubmit.disabled = !isEligible;
    if (registrationSubmitDetails) registrationSubmitDetails.hidden = !isEnabled;

    registrationSubmitDetails
      ?.querySelectorAll("input, select, textarea")
      .forEach((field) => {
        field.disabled = !isEnabled;
      });
  }

  function syncMultipleEventsMode() {
    if (!form) return;

    const submitButton = form.querySelector('button[type="submit"]');
    if (!submitButton || submitButton.disabled) return;

    submitButton.textContent = multipleEventsMode?.checked
      ? "Envoyer cet événement et en saisir un autre"
      : "Envoyer la proposition";
  }

  function handleDuplicateSensitiveInput(event) {
    const sensitiveFields = new Set([
      "title", "type", "country_code", "region", "city",
      "start_date", "end_date", "website"
    ]);

    if (sensitiveFields.has(event.target?.name || "")) {
      clearDuplicateWarning();
    }
  }

  function initGeographyControls() {
    if (!geo) return;
    const params = new URLSearchParams(window.location.search || "");
    const requestedCountry = params.get("country") || "";
    const requestedRegion = params.get("region") || "";

    if (countryFilter) {
      geo.populateCountrySelect(countryFilter, {
        includeAll: true,
        allLabel: "Tous les pays"
      });
      if (requestedCountry) {
        countryFilter.value = geo.normalizeCountryCode(requestedCountry);
      }
      populateAgendaRegionFilter();
      if (
        requestedRegion &&
        Array.from(regionFilter?.options || []).some((option) => option.value === requestedRegion)
      ) {
        regionFilter.value = requestedRegion;
      }
    }

    if (countrySubmit) {
      geo.populateCountrySelect(countrySubmit, {
        selected: countrySubmit.value || geo.DEFAULT_COUNTRY_CODE
      });
      populateSubmissionRegion();
    }
  }

  function populateAgendaRegionFilter() {
    if (!geo || !regionFilter) return;

    const selectedCountry = countryFilter?.value || "";
    const selectedRegion = regionFilter.value;
    regionFilter.innerHTML = "";

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = selectedCountry
      ? `Toutes les ${geo.getSubdivisionLabel(selectedCountry).toLowerCase()}s`
      : "Tous les territoires";
    regionFilter.appendChild(emptyOption);

    const countryEntries = selectedCountry
      ? [[selectedCountry, geo.getCountry(selectedCountry)]]
      : Object.entries(geo.COUNTRIES);

    countryEntries.forEach(([countryCode, country]) => {
      const parent = selectedCountry ? regionFilter : document.createElement("optgroup");
      if (!selectedCountry) parent.label = country.name;

      country.subdivisions.forEach((subdivision) => {
        const option = document.createElement("option");
        option.value = subdivision;
        option.textContent = subdivision;
        option.dataset.countryCode = countryCode;
        parent.appendChild(option);
      });

      if (!selectedCountry) regionFilter.appendChild(parent);
    });

    if (Array.from(regionFilter.options).some((option) => option.value === selectedRegion)) {
      regionFilter.value = selectedRegion;
    }
  }

  function restoreAgendaFilters() {
    const params = new URLSearchParams(window.location.search || "");
    const hasOption = (select, value) => Array.from(select?.options || [])
      .some((option) => option.value === value);
    if (searchInput) searchInput.value = params.get("q") || "";
    if (countryFilter) {
      const requestedCountry = (params.get("country") || "").trim().toUpperCase();
      const country = /^[A-Z]{2}$/.test(requestedCountry) ? requestedCountry : "";
      countryFilter.value = hasOption(countryFilter, country) ? country : "";
      if (regionFilter) regionFilter.value = "";
      populateAgendaRegionFilter();
    }
    if (regionFilter) {
      const region = params.get("region") || "";
      const option = Array.from(regionFilter.options).find((item) => item.value === region);
      regionFilter.value = option && (!countryFilter?.value || option.dataset.countryCode === countryFilter.value || !option.dataset.countryCode)
        ? region : "";
    }
    if (typeFilter) {
      const type = params.get("type") || "";
      typeFilter.value = hasOption(typeFilter, type) ? type : "";
    }
    const month = params.get("month") || "";
    if (dateFilter) dateFilter.value = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && hasOption(dateFilter, month) ? month : "";
    const dateKey = params.get("date") || "";
    const date = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateKey)
      ? parseLocalDate(dateKey) : null;
    selectedCalendarDate = date && toDateKey(date) === dateKey ? dateKey : "";
    if (selectedCalendarDate && dateFilter) {
      const dateMonth = dateKey.slice(0, 7);
      dateFilter.value = hasOption(dateFilter, dateMonth) ? dateMonth : "";
    }
    calendarCursor = selectedCalendarDate
      ? new Date(date.getFullYear(), date.getMonth(), 1)
      : dateFilter?.value ? new Date(`${dateFilter.value}-01T00:00:00`)
        : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  }

  function syncAgendaUrl() {
    if (restoringUrlFilters) return;
    const url = new URL(window.location.href);
    for (const key of ["country", "region", "type", "month", "date", "q"]) url.searchParams.delete(key);
    const values = {
      country: countryFilter?.value, region: regionFilter?.value, type: typeFilter?.value,
      month: dateFilter?.value, date: selectedCalendarDate, q: searchInput?.value
    };
    for (const [key, value] of Object.entries(values)) if (value) url.searchParams.set(key, value);
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", next);
    }
  }

  function populateSubmissionRegion() {
    if (!geo || !regionSubmit || !countrySubmit) return;

    const countryCode = geo.normalizeCountryCode(countrySubmit.value);
    const currentRegion = regionSubmit.value;
    geo.populateSubdivisionSelect(regionSubmit, countryCode, {
      selected: currentRegion,
      emptyLabel: "Choisir"
    });

    if (regionSubmitLabel) {
      regionSubmitLabel.textContent = geo.getSubdivisionLabel(countryCode);
    }
  }

  function toggleMobileMap() {
    if (!mapPanel) return;

    mapPanel.classList.toggle("is-open");

    if (mapPanel.classList.contains("is-open")) {
      mobileMapToggle.textContent = "Fermer la carte en direct";
      mobileMapToggle.setAttribute("aria-expanded", "true");
      requestMapRender();
    } else {
      mobileMapToggle.textContent = "Carte en direct";
      mobileMapToggle.setAttribute("aria-expanded", "false");
    }
  }

  function bindImagePreview() {
    const input = document.getElementById("event-image-input");
    const preview = document.getElementById("image-preview");

    if (!input || !preview) return;

    document.getElementById("remove-event-image")?.addEventListener("click", () => {
      clearEventImageSelection(input, preview);
      setEventImageFeedback("Affiche retirée. Vous pouvez envoyer votre proposition sans visuel.", false);
    });
    document.getElementById("remove-event-portrait")?.addEventListener("click", () => {
      const portrait = form?.querySelector('[name="author_portrait"]');
      if (portrait) { portrait.value = ""; portrait.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    input.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      eventImageUploadCache.clear();

      if (!file) {
        clearEventImageSelection(input, preview);
        return;
      }

      try {
        validateEventImageFile(file);
      } catch (error) {
        clearEventImageSelection(input, preview);
        setFormFeedback("", "");
        setEventImageFeedback(error.message + " Choisissez une autre image ou envoyez la fiche sans affiche.", true);
        return;
      }

      selectedPreviewImage = file;
      setEventImageFeedback();
      setFormFeedback("", "");

      const reader = new FileReader();

      reader.onerror = () => {
        if (selectedPreviewImage !== file) return;
        clearEventImageSelection(input, preview);
        setEventImageFeedback("Lecture de l’affiche impossible. Choisissez une autre image ou envoyez la fiche sans affiche.", true);
      };
      reader.onload = (e) => {
        if (selectedPreviewImage !== file) return;
        const previewUrl = escapeAttribute(e.target.result);
        const previewName = escapeHtml(file.name);

        preview.innerHTML = `
          <div class="image-preview-intro">
            <strong>Aperçu rassurant de votre visuel</strong>
            <p>L’interface optimise le format pour garder un maximum de visibilité pour votre affiche.</p>
          </div>

          <div class="image-preview-grid">
            <figure class="image-preview-example image-preview-card">
              <figcaption>Dans l’agenda</figcaption>
              <div class="card-image-frame">
                <img class="card-image-blur" src="${previewUrl}" alt="" aria-hidden="true" />
                <img class="card-image" src="${previewUrl}" alt="Aperçu tuile" />
              </div>
              <small>Format compact, pensé pour la liste.</small>
            </figure>

            <figure class="image-preview-example image-preview-example-detail image-preview-card">
              <figcaption>Dans la fiche événement</figcaption>
              <div class="detail-image-frame">
                <img class="detail-image-background" src="${previewUrl}" alt="" aria-hidden="true" />
                <img class="detail-image" src="${previewUrl}" alt="Aperçu fiche événement" />
              </div>
              <small>Affichage plus large pour mieux voir l’affiche.</small>
            </figure>
          </div>

          <div class="image-preview-caption">
            ${previewName}
          </div>
        `;

        preview.classList.add("is-visible");
      };

      reader.readAsDataURL(file);
    });
  }

  function clearEventImageSelection(input, preview) {
    if (input) input.value = "";
    if (preview) {
      preview.innerHTML = "";
      preview.classList.remove("is-visible");
    }
    selectedPreviewImage = null;
    eventImageUploadCache.clear();
    setEventImageFeedback();
  }

  function setEventImageFeedback(message = "", isError = false, focus = false) {
    const feedback = document.getElementById("event-image-feedback");
    const input = document.getElementById("event-image-input");
    if (isError) input?.setAttribute("aria-invalid", "true");
    else input?.removeAttribute("aria-invalid");
    if (!feedback) return;
    feedback.textContent = message;
    feedback.classList.toggle("error", isError);
    if (focus) feedback.focus();
  }

  function validateEventImageFile(file) {
    if (!(file instanceof File) || !file.size) return;

    if (!EVENT_IMAGE_TYPES.has(file.type)) {
      throw new Error("Format d’image non pris en charge. Utilisez un fichier JPG, PNG ou WEBP.");
    }

    if (file.size > MAX_EVENT_IMAGE_SIZE) {
      throw new Error("Image trop lourde. La taille maximale autorisée est de 5 Mo.");
    }
  }

  function loadStylesheetOnce(href) {
    if (document.querySelector(`link[href="${href}"]`)) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.crossOrigin = "";
      link.onload = resolve;
      link.onerror = () => {
        link.remove();
        reject(new Error("Feuille Leaflet indisponible"));
      };
      document.head.appendChild(link);
    });
  }

  function loadScriptOnce(src) {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (window.L) return Promise.resolve();
      existing.remove();
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.crossOrigin = "";
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error("Script Leaflet indisponible"));
      };
      document.head.appendChild(script);
    });
  }

  function ensureLeafletAssets() {
    if (window.L) return loadStylesheetOnce(LEAFLET_CSS_URL);

    if (!leafletAssetsPromise) {
      leafletAssetsPromise = Promise.allSettled([
        loadStylesheetOnce(LEAFLET_CSS_URL),
        loadScriptOnce(LEAFLET_JS_URL)
      ]).then((results) => {
        const failed = results.find((result) => result.status === "rejected");
        if (failed) throw failed.reason;
      }).catch((error) => {
        leafletAssetsPromise = null;
        throw error;
      });
    }

    return leafletAssetsPromise;
  }

  function setMapLoadingState() {
    const mapElement = document.getElementById("map");

    if (!mapElement || map || mapElement.querySelector(".map-loading-state")) return;

    mapElement.innerHTML = `
      <div class="map-loading-state">
        <strong>Carte en cours de chargement</strong>
        <span>Elle se lance uniquement quand vous l’utilisez.</span>
      </div>
    `;
  }

  async function requestMapRender(events = pendingMapEvents) {
    if (!mapPanel) return;

    pendingMapEvents = Array.isArray(events) ? events : [];
    setMapLoadingState();

    try {
      await initMap();
      if (!map) throw new Error("Carte indisponible");
      renderMapMarkers(pendingMapEvents);

      requestAnimationFrame(() => {
        map?.invalidateSize();
        installMapPremiumToolbarCleanupSafe();
      });
    } catch (error) {
      console.warn("Carte en direct indisponible :", error);
      const mapElement = document.getElementById("map");
      if (!map && mapElement) mapElement.textContent = "Carte indisponible. Fermez puis rouvrez-la pour réessayer.";
    }
  }

  async function initMap() {
    const mapElement = document.getElementById("map");

    if (!mapElement) return null;
    if (map) return map;

    if (!mapInitPromise) {
      mapInitPromise = (async () => {
        await ensureLeafletAssets();
        if (!window.L) throw new Error("Leaflet indisponible");

        mapElement.innerHTML = "";
        const mapView = geo?.getMapView(countryFilter?.value || "") || {
          center: [47.2, 5.1],
          zoom: 5
        };
        map = L.map("map").setView(mapView.center, mapView.zoom);
        const updateEuropeMinZoom = () => map.setMinZoom(Math.max(2, map.getBoundsZoom([[34, -15], [72, 40]])));
        updateEuropeMinZoom();
        if ("ResizeObserver" in window) new ResizeObserver(updateEuropeMinZoom).observe(mapElement);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors"
        }).addTo(map);
        markersLayer = L.layerGroup().addTo(map);
        ensureMapFloatingPanel();
        installMapPremiumToolbarCleanupSafe();
        return map;
      })().finally(() => { mapInitPromise = null; });
    }
    return mapInitPromise;
  }

  function getRetiredEventIds() {
    return import('./event-retirements.js').then(policy => policy.loadRetirementIds());
  }
  async function fetchPublicCatalog(columns) {
    const retired = await getRetiredEventIds();
    // Stable ID cursor avoids the API row limit without sending local preferences.
    const rows = [];
    const seen = new Set();
    let cursor = null;
    for (let page = 0; page < 200; page += 1) {
      let query = supabaseClient.from('events').select(columns)
        .eq('validated', true).eq('rejected', false)
        .order('id', { ascending: true }).limit(500);
      if (cursor !== null) query = query.gt('id', cursor);
      const response = await query;
      if (response.error) return response;
      if (!Array.isArray(response.data)) return { data: null, error: new Error('Catalogue invalide') };
      if (!response.data.length) return { data: rows, error: null };
      for (const event of response.data) {
        if (event.id == null || seen.has(String(event.id))) return { data: null, error: new Error('Pagination du catalogue incohérente') };
        seen.add(String(event.id)); if (!retired.has(String(event.id))) rows.push(event);
      }
      cursor = response.data[response.data.length - 1].id;
    }
    return { data: null, error: new Error('Catalogue trop volumineux pour être chargé complètement') };
  }

  async function loadEvents() {
    setLoadingState();

    const legacyColumns = "id,title,validated,rejected,type,country_code,region,city,start_date,end_date,price,website,description,image_url,featured,verified,lat,lng";
    const registrationColumns = "registration_enabled,registration_open_date,registration_deadline,registration_url,registration_audience,registration_note,registration_force_status";
    let response = await fetchPublicCatalog(`${legacyColumns},${registrationColumns}`);

    if (response.error && isMissingColumnError(response.error)) {
      response = await fetchPublicCatalog(legacyColumns);
    }

    const { data, error } = response;

    if (error) {
      console.error(error);
      setErrorState("Impossible de charger les événements.");
      window.dispatchEvent(new CustomEvent('dedicalivres:catalog-error'));
      return;
    }

    allEvents = Array.isArray(data) ? data : [];
    qualifiedEventLocations = await loadQualifiedEventLocations(allEvents);
    searchableText = new WeakMap();
    allEvents.forEach((event) => searchableText.set(event, eventSearchText(event)));
    catalogVersion += 1;
    // Retain countries present in the catalog even outside the predefined regions.
    if (countryFilter && geo) {
      const known = new Set(Array.from(countryFilter.options, option => option.value));
      allEvents.forEach(event => {
        const code = geo.getCountryCode(event);
        if (known.has(code)) return;
        const option = document.createElement("option");
        option.value = code;
        option.textContent = geo.getCountryName(code);
        countryFilter.appendChild(option);
        known.add(code);
      });
      const requested = new URLSearchParams(window.location.search || "").get("country");
      if (requested && known.has(geo.normalizeCountryCode(requested))) {
        countryFilter.value = geo.normalizeCountryCode(requested);
        populateAgendaRegionFilter();
      }
    }
    restoreAgendaFilters();
    window.dispatchEvent(new CustomEvent('dedicalivres:catalog-loaded', { detail: allEvents.filter(event => !isPastEvent(event)).map(event => ({ ...event, country_code: geo?.getCountryCode(event) || event.country_code })) }));
    renderFilteredEvents();
    renderSavedFavorites();
    renderCurrentEvents();
  }

  function renderFilteredEvents() {
    window.clearTimeout(searchRenderTimer);
    searchRenderTimer = null;
    syncAgendaUrl();
    const filtersKey = JSON.stringify([
      catalogVersion, normalize(searchInput?.value || ""), countryFilter?.value || "",
      regionFilter?.value || "", typeFilter?.value || "", dateFilter?.value || "",
      selectedCalendarDate, document.body.dataset.agendaMode || "global",
      userPosition?.lat ?? null, userPosition?.lng ?? null, locationRadiusKm,
      toDateKey(new Date())
    ]);
    if (filtersKey === lastRenderedFilterKey) return;
    lastRenderedFilterKey = filtersKey;
    const globallyFiltered = filterEvents(allEvents);
    const filtered = userPosition
      ? findEventsWithinRadius(userPosition, globallyFiltered, locationRadiusKm)
      : globallyFiltered;
    const upcoming = filtered
      .filter((event) => !isPastEvent(event))
      .sort(sortUpcomingEvents);
    const past = filtered
      .filter(isPastEvent)
      .sort(sortPastEvents);

    renderEvents(upcoming, past.length);
    renderPastEvents(past);
    renderMapMarkers(upcoming);
    renderAgendaCalendar();
  }

  function filterEvents(events, options = {}) {
    const includeMonth = options.includeMonth !== false;
    const includeCalendarDate = options.includeCalendarDate !== false;
    const search = normalize(searchInput?.value || "");
    const country = countryFilter?.value || "";
    const region = regionFilter?.value || "";
    const type = typeFilter?.value || "";
    const selectedMonth = dateFilter?.value || "";
    const pageMode = document.body.dataset.agendaMode || "global";

    return events.filter((event) => {
      if (pageMode === "dedicaces" && event.type !== "Dédicace") {
        return false;
      }

      if (
        pageMode === "salons" &&
        !["Salon", "Festival"].includes(event.type)
      ) {
        return false;
      }

      if (search && !(searchableText.get(event) ?? eventSearchText(event)).includes(search)) return false;
      if (country && geo?.getCountryCode(event) !== geo.normalizeCountryCode(country)) return false;
      if (region && normalize(event.region) !== normalize(region)) return false;
      if (type && event.type !== type) return false;
      if (selectedMonth && includeMonth && !matchesMonth(event, selectedMonth)) return false;
      if (selectedCalendarDate && includeCalendarDate && !matchesDate(event, selectedCalendarDate)) return false;

      return true;
    });
  }

  function eventSearchText(event) {
    return normalize([
      event.title, event.city, event.region, geo?.getCountryName(event.country_code),
      event.description, event.type
    ].join(" "));
  }

  function matchesDate(event, selectedDate) {
    if (!selectedDate) return true;

    const day = parseLocalDate(selectedDate);
    const eventStart = parseLocalDate(event.start_date);
    const eventEnd = parseLocalDate(event.end_date || event.start_date);

    if (!day || (!eventStart && !eventEnd)) return false;

    const start = eventStart || eventEnd;
    const end = eventEnd || eventStart;

    return start <= day && end >= day;
  }

  function matchesMonth(event, selectedMonth) {
    if (!selectedMonth) return true;

    const monthStart = new Date(`${selectedMonth}-01T00:00:00`);
    if (Number.isNaN(monthStart.getTime())) return true;

    const monthEnd = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth() + 1,
      0,
      23,
      59,
      59
    );

    const eventStart = parseLocalDate(event.start_date);
    const eventEnd = parseLocalDate(event.end_date || event.start_date);

    if (!eventStart && !eventEnd) return false;

    const start = eventStart || eventEnd;
    const end = eventEnd || eventStart;

    return start <= monthEnd && end >= monthStart;
  }

  function renderAgendaCalendar() {
    if (!calendarGrid || !calendarMonthLabel) return;

    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const monthStart = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingDays = (monthStart.getDay() + 6) % 7;
    const todayKey = toDateKey(new Date());
    const baseKey = JSON.stringify([
      catalogVersion, normalize(searchInput?.value || ""), countryFilter?.value || "",
      regionFilter?.value || "", typeFilter?.value || "",
      document.body.dataset.agendaMode || "global", todayKey
    ]);
    if (baseKey !== calendarBaseKey) {
      calendarBaseEvents = filterEvents(allEvents, {
        includeMonth: false,
        includeCalendarDate: false
      }).filter((event) => !isPastEvent(event));
      calendarBaseKey = baseKey;
    }
    const baseEvents = calendarBaseEvents;
    const renderKey = JSON.stringify([baseKey, year, month, selectedCalendarDate]);
    if (renderKey === calendarRenderKey) return;
    calendarRenderKey = renderKey;
    const cells = [];

    calendarMonthLabel.textContent = new Intl.DateTimeFormat("fr-FR", {
      month: "long",
      year: "numeric"
    }).format(monthStart);

    for (let i = 0; i < leadingDays; i += 1) {
      cells.push(`<span class="agenda-calendar-day is-empty" aria-hidden="true"></span>`);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      const dateKey = toDateKey(date);
      const events = getEventsForCalendarDate(baseEvents, dateKey);
      const summary = getCalendarSummary(events);
      const dots = getCalendarDots(events);
      const classes = [
        "agenda-calendar-day",
        events.length ? "has-events" : "",
        dateKey === todayKey ? "is-today" : "",
        dateKey === selectedCalendarDate ? "is-selected" : ""
      ].filter(Boolean).join(" ");

      cells.push(`
        <button
          class="${classes}"
          type="button"
          data-calendar-date="${dateKey}"
          aria-label="${escapeAttribute(`${formatDate(dateKey)} : ${summary || "aucun événement"}`)}"
        >
          <span class="calendar-day-number">${day}</span>
          ${events.length ? `<span class="calendar-day-count">${events.length}</span>` : ""}
          ${dots}
          ${events.length ? `<span class="calendar-tooltip" role="tooltip">${escapeHtml(summary)}</span>` : ""}
        </button>
      `);
    }

    calendarGrid.innerHTML = cells.join("");
    updateCalendarSelection(baseEvents);
  }

  function getEventsForCalendarDate(events, dateKey) {
    return (Array.isArray(events) ? events : [])
      .filter((event) => matchesDate(event, dateKey));
  }

  function getCalendarSummary(events) {
    const total = events.length;
    if (!total) return "";

    const salonCount = events.filter((event) => ["Salon", "Festival"].includes(event.type)).length;
    const dedicaceCount = events.filter((event) => event.type === "Dédicace").length;
    const otherCount = Math.max(0, total - salonCount - dedicaceCount);
    const parts = [`${total} événement${total > 1 ? "s" : ""}`];

    if (salonCount) parts.push(`${salonCount} salon/festival`);
    if (dedicaceCount) parts.push(`${dedicaceCount} dédicace${dedicaceCount > 1 ? "s" : ""}`);
    if (otherCount) parts.push(`${otherCount} autre${otherCount > 1 ? "s" : ""}`);

    return parts.join(" · ");
  }

  function getCalendarDots(events) {
    if (!events.length) return "";

    const types = [...new Set(events.map((event) => event.type || "Autre"))].slice(0, 3);

    return `
      <span class="calendar-day-dots" aria-hidden="true">
        ${types.map((type) => {
          const typeMeta = TYPE_META[type] || TYPE_META.Autre;
          return `<i style="--dot-color:${typeMeta.color}"></i>`;
        }).join("")}
      </span>
    `;
  }

  function updateCalendarSelection(baseEvents) {
    if (!calendarSelection) return;

    if (!selectedCalendarDate) {
      calendarSelection.textContent = "Cliquez sur une date pour filtrer la carte et les événements.";
      if (calendarClearButton) calendarClearButton.hidden = true;
      return;
    }

    const selectedEvents = getEventsForCalendarDate(baseEvents, selectedCalendarDate);
    const summary = getCalendarSummary(selectedEvents) || "aucun événement";

    calendarSelection.textContent = `${formatDate(selectedCalendarDate)} · ${summary}`;
    if (calendarClearButton) calendarClearButton.hidden = false;
  }

  function handleCalendarClick(event) {
    const button = event.target.closest("[data-calendar-date]");
    if (!button) return;

    selectCalendarDate(button.dataset.calendarDate || "");
  }

  function handleCalendarShortcut(event) {
    const shortcut = event.currentTarget?.dataset?.calendarShortcut;
    const now = new Date();

    if (shortcut === "today") {
      selectCalendarDate(toDateKey(now));
      return;
    }

    if (shortcut === "tomorrow") {
      selectCalendarDate(toDateKey(addDays(now, 1)));
      return;
    }

    if (shortcut === "month") {
      selectedCalendarDate = "";
      calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
      if (dateFilter) {
        dateFilter.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      }
      renderFilteredEvents();
    }
  }

  function selectCalendarDate(dateKey) {
    if (!dateKey) return;

    const date = parseLocalDate(dateKey);
    if (!date) return;

    selectedCalendarDate = dateKey;
    calendarCursor = new Date(date.getFullYear(), date.getMonth(), 1);

    if (dateFilter) {
      const monthValue = dateKey.slice(0, 7);
      const hasMonthOption = Array.from(dateFilter.options || [])
        .some((option) => option.value === monthValue);

      dateFilter.value = hasMonthOption ? monthValue : "";
    }

    if (
      mapPanel &&
      window.matchMedia &&
      window.matchMedia("(min-width: 781px)").matches
    ) {
      mapPanel.classList.add("is-open");
    }

    renderFilteredEvents();
  }

  function clearCalendarDate() {
    selectedCalendarDate = "";
    if (dateFilter) dateFilter.value = "";
    renderFilteredEvents();
  }

  function syncCalendarCursorFromMonth(monthValue) {
    if (!monthValue) return;

    const monthStart = new Date(`${monthValue}-01T00:00:00`);
    if (Number.isNaN(monthStart.getTime())) return;

    calendarCursor = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1);
  }

  function addDays(date, days) {
    return new Date(date.getTime() + Number(days || 0) * DAY_MS);
  }

  function toDateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function parisDateKey(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const value = type => parts.find(part => part.type === type).value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  }

  function selectCurrentEvents(events, today = parisDateKey()) {
    const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    const seen = new Set();
    return events.filter(event => {
      const end = event.end_date || event.start_date;
      if (!event.id || seen.has(String(event.id)) || event.validated !== true || event.rejected !== false || !validDate(event.start_date) || !validDate(end) || event.start_date > today || end < today || end < event.start_date) return false;
      seen.add(String(event.id));
      return true;
    }).sort((a, b) => Number(b.start_date === today) - Number(a.start_date === today) || a.start_date.localeCompare(b.start_date) || String(a.id).localeCompare(String(b.id))).slice(0, 4);
  }

  function renderCurrentEvents() {
    const grid = document.getElementById("current-events-grid");
    if (!grid) return;
    const today = parisDateKey();
    const events = selectCurrentEvents(allEvents, today);
    grid.innerHTML = events.length ? events.map(event => `<div class="current-event"><p class="current-event-label">${event.start_date === today ? "Commence aujourd’hui" : "En cours"}</p>${renderEventCard(event)}</div>`).join("") : '<p>Aucun événement annoncé aujourd’hui. <a href="#events-grid">Voir les prochains événements</a>.</p>';
    refreshFavoriteButtons();
  }

  function initHomeDiscovery() {
    const country = document.getElementById("discovery-country");
    const region = document.getElementById("discovery-region");
    if (country && region && geo) {
      geo.populateCountrySelect(country, { includeAll: true, selected: "", allLabel: "Tous les pays" });
      const update = () => { geo.populateSubdivisionSelect(region, country.value); region.disabled = !country.value; };
      country.addEventListener("change", update);
      update();
    }
    const preview = document.getElementById("upcoming-preview");
    const filters = document.getElementById("agenda-filters");
    if (preview && filters) {
      const requested = new URLSearchParams(window.location.search);
      if (["country", "region", "type", "q", "month"].some(key => requested.get(key))) preview.open = true;
      const openPreviewAnchor = () => { if (["#events-grid", "#upcoming-preview"].includes(window.location.hash)) preview.open = true; };
      window.addEventListener("hashchange", openPreviewAnchor);
      openPreviewAnchor();
      filters.addEventListener("change", () => { preview.open = true; });
      filters.addEventListener("click", event => { if (event.target.closest("button")) preview.open = true; });
      filters.addEventListener("input", () => { preview.open = true; });
    }
  }

  function isPastEvent(event) {
    const eventEnd = parseLocalDate(event.end_date || event.start_date);

    if (!eventEnd) return false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return eventEnd < today;
  }

  function sortUpcomingEvents(a, b) {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;

    const dateA = parseLocalDate(a.start_date)?.getTime() || Number.MAX_SAFE_INTEGER;
    const dateB = parseLocalDate(b.start_date)?.getTime() || Number.MAX_SAFE_INTEGER;

    if (dateA !== dateB) return dateA - dateB;

    return String(a.title || "").localeCompare(String(b.title || ""), "fr");
  }

  function sortPastEvents(a, b) {
    const dateA = parseLocalDate(a.end_date || a.start_date)?.getTime() || 0;
    const dateB = parseLocalDate(b.end_date || b.start_date)?.getTime() || 0;

    if (dateA !== dateB) return dateB - dateA;

    return String(a.title || "").localeCompare(String(b.title || ""), "fr");
  }

  function parseLocalDate(value) {
    if (!value) return null;

    const date = new Date(`${value}T00:00:00`);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  function renderEvents(events, pastCount = 0) {
    if (!eventsGrid || !resultsCount) return;

    resultsCount.textContent =
      `${events.length} événement${events.length > 1 ? "s" : ""} à venir${
        pastCount ? ` · ${pastCount} passé${pastCount > 1 ? "s" : ""}` : ""
      }`;

    if (!events.length) {
      const html = `
        <article class="empty-state">
          Aucun événement à venir pour cette recherche.
          ${pastCount ? "Des événements passés restent disponibles dans la sous-section ci-dessous." : ""}
        </article>
      `;
      if (html !== lastUpcomingCardsHtml) eventsGrid.innerHTML = html;
      lastUpcomingCardsHtml = html;
      window.dispatchEvent(new CustomEvent("dedicalivres:cards-rendered", {
        detail: { count: 0 }
      }));
      return;
    }

    const html = events.map((event) => renderEventCard(event)).join("");
    if (html !== lastUpcomingCardsHtml) eventsGrid.innerHTML = html;
    lastUpcomingCardsHtml = html;
    refreshFavoriteButtons();
    window.dispatchEvent(new CustomEvent("dedicalivres:cards-rendered", {
      detail: { count: events.length }
    }));
  }

  function renderPastEvents(events) {
    if (!pastEventsGrid || !pastEventsCount || !pastEventsSection) return;

    pastEventsCount.textContent = events.length
      ? `${events.length} événement${events.length > 1 ? "s" : ""}`
      : "Aucun événement passé";

    pastEventsSection.hidden = !events.length;

    if (!events.length) {
      if (lastPastCardsHtml !== "") pastEventsGrid.innerHTML = "";
      lastPastCardsHtml = "";
      return;
    }

    const html = events
      .map((event) => renderEventCard(event, { isPast: true }))
      .join("");
    if (html !== lastPastCardsHtml) pastEventsGrid.innerHTML = html;
    lastPastCardsHtml = html;
  }

  function renderEventCard(event, options = {}) {
    const typeMeta = TYPE_META[event.type] || TYPE_META.Autre;
    const image = resolveImageUrl(event.image_url);
    const isPast = Boolean(options.isPast);
    const registrationStatus = window.DEDICALIVRES_REGISTRATION?.getStatus(event);

    return `
      <article
        class="event-card ${typeMeta.className}${isPast ? " is-past-event" : ""}"
        id="event-${escapeAttribute(event.id)}"
        data-event-id="${escapeAttribute(event.id)}"
      >
        ${
          event.featured
            ? `<div class="featured-ribbon">Mis en avant</div>`
            : ""
        }

        ${renderCardImage(image, event.title || "Événement")}

        <div class="card-body">
          <div class="card-tags">
            ${
              event.type
                ? `
                  <span class="badge badge-type ${typeMeta.className}">
                    <i></i>
                    ${escapeHtml(event.type)}
                  </span>
                `
                : ""
            }

            ${
              event.price
                ? `<span class="badge badge-price">${escapeHtml(event.price)}</span>`
                : ""
            }

            ${
              event.featured
                ? `<span class="badge badge-featured">Sélection</span>`
                : ""
            }

            ${
              event.verified
                ? `<span class="badge badge-verified">Vérifié</span>`
                : ""
            }

            ${
              isPast
                ? `<span class="badge badge-past">Passé</span>`
                : ""
            }

            ${
              registrationStatus && !isPast
                ? `<span class="badge registration-badge registration-badge-${escapeAttribute(registrationStatus.key)}">${escapeHtml(registrationStatus.shortLabel)}</span>`
                : ""
            }
          </div>

          <h3 class="card-title">
            ${escapeHtml(event.title || "Sans titre")}
          </h3>

          <div class="card-meta">
            ${
              event.start_date
                ? `<span>📅 ${formatDateRange(event.start_date, event.end_date)}</span>`
                : ""
            }

            <span>
              📍 ${escapeHtml(formatEventPlace(event)) || "Lieu non précisé"}
            </span>
          </div>

          <p class="card-description">
            ${escapeHtml(event.description || "")}
          </p>

          <div class="card-footer">
            <a
              class="card-link"
              href="${eventDetailHref(event.id)}"
            >
              Voir le détail
            </a>

            <button
              class="favorite-btn ${isFavorite(event.id) ? "is-active" : ""}"
              type="button"
              data-favorite-id="${escapeAttribute(event.id)}"
              aria-pressed="${isFavorite(event.id) ? "true" : "false"}"
            >
              ${isFavorite(event.id) ? "♥ Favori" : "♡ Favori"}
            </button>

            ${
              event.website
                ? `
                  <a
                    class="card-link"
                    href="${escapeAttribute(event.website)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Site officiel
                  </a>
                `
                : ""
            }
          </div>
        </div>
      </article>
    `;
  }

  function renderCardImage(image, title) {
    if (!image) {
      return `
        <div class="card-image-frame is-empty">
          <div class="card-image"></div>
        </div>
      `;
    }

    const safeImage = escapeAttribute(image);
    const safeTitle = escapeAttribute(title || "Événement");

    return `
      <div class="card-image-frame">
        <img class="card-image-blur" src="${safeImage}" alt="" aria-hidden="true" loading="lazy" decoding="async" />
        <img class="card-image" src="${safeImage}" alt="${safeTitle}" loading="lazy" decoding="async" />
      </div>
    `;
  }


  function bindFavorites() {
    clearFavoritesButton?.addEventListener("click", () => {
      setFavoriteIds([]);
      refreshFavoriteButtons();
      renderSavedFavorites();
    });

    function handleFavoriteClick(event) {
      const button = event.target.closest("[data-favorite-id]");

      if (!button) return;

      event.preventDefault();
      event.stopPropagation();

      const isSavedListButton = Boolean(button.closest("#favorites-list"));
      const wasActive = isFavorite(button.dataset.favoriteId);

      toggleFavorite(button.dataset.favoriteId);
      refreshFavoriteButtons();

      const active = isFavorite(button.dataset.favoriteId);
      animateFavoriteButton(button, active);

      if (isSavedListButton && wasActive && !active) {
        window.setTimeout(renderSavedFavorites, 320);
        return;
      }

      renderSavedFavorites();
    }

    eventsGrid?.addEventListener("click", handleFavoriteClick);
    document.getElementById("current-events-grid")?.addEventListener("click", handleFavoriteClick);
    favoritesList?.addEventListener("click", handleFavoriteClick);

    window.addEventListener("storage", (event) => {
      if (event.key !== FAVORITES_KEY && event.key !== null) return;

      refreshFavoriteButtons();
      renderSavedFavorites();
    });
  }

  function getFavoriteIds() {
    try {
      const value = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
      return Array.isArray(value) ? value.map(String) : [];
    } catch {
      return [];
    }
  }

  function setFavoriteIds(ids) {
    try {
    localStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify([...new Set(ids.map(String).filter(Boolean))])
    );
    } catch (_) {
      window.alert('Vos favoris ne peuvent pas être enregistrés : le stockage de ce navigateur est indisponible.');
    }
  }

  function isFavorite(id) {
    return getFavoriteIds().includes(String(id || ""));
  }

  function toggleFavorite(id) {
    const key = String(id || "");

    if (!key) return;

    const ids = getFavoriteIds();
    const next = ids.includes(key)
      ? ids.filter((item) => item !== key)
      : [...ids, key];

    setFavoriteIds(next);
  }

  function animateFavoriteButton(button, active) {
    if (!button) return;

    button.classList.remove("favorite-pop", "favorite-release");
    void button.offsetWidth;
    button.classList.add(active ? "favorite-pop" : "favorite-release");

    window.setTimeout(() => {
      button.classList.remove("favorite-pop", "favorite-release");
    }, 700);
  }

  function refreshFavoriteButtons() {
    document.querySelectorAll("[data-favorite-id]").forEach((button) => {
      const active = isFavorite(button.dataset.favoriteId);

      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      button.textContent = active ? "♥ Favori" : "♡ Favori";
    });
  }

  function renderSavedFavorites() {
    if (!favoritesList) return;

    const ids = getFavoriteIds();

    if (!ids.length) {
      savedEventsSection?.classList.add("is-empty");
      favoritesList.innerHTML = `
        <article class="empty-state">Aucun favori pour le moment.</article>
      `;
      return;
    }

    const events = ids
      .map((id) => allEvents.find((event) => String(event.id) === String(id)))
      .filter(Boolean);

    if (!events.length) {
      savedEventsSection?.classList.add("is-empty");
      favoritesList.innerHTML = `
        <article class="empty-state">
          Vos favoris seront affichés ici lorsque les événements correspondants seront encore à venir.
        </article>
      `;
      return;
    }

    savedEventsSection?.classList.remove("is-empty");
    favoritesList.innerHTML = events.map(renderFavoriteItem).join("");
  }

  function renderFavoriteItem(event) {
    return `
      <article class="favorite-item">
        <div>
          <strong>${escapeHtml(event.title || "Sans titre")}</strong>
          <span>
            ${escapeHtml(formatDateRange(event.start_date, event.end_date))}
            ${event.city || event.region ? ` · ${escapeHtml(formatEventPlace(event))}` : ""}
          </span>
        </div>

        <div class="favorite-item-actions">
          <a class="card-link" href="${eventDetailHref(event.id)}">
            Voir
          </a>
          <button
            class="favorite-btn is-active"
            type="button"
            data-favorite-id="${escapeAttribute(event.id)}"
            aria-pressed="true"
          >
            ♥ Favori
          </button>
        </div>
      </article>
    `;
  }


  function renderMapMarkers(events) {
    pendingMapEvents = Array.isArray(events) ? events : [];

    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    markerByEventId = {};
    closeMapFloatingPanel();

    const grouped = {};

    events.forEach((event) => {
      const location=qualifiedEventLocations.get(event.id);
      if (!location) return;
      const key = location.point.join(",");

      if (!grouped[key]) {
        grouped[key] = [];
      }

      grouped[key].push(event);
    });

    Object.values(grouped).forEach((group) => {
      const first = group[0];
      const [lat,lng] = qualifiedEventLocations.get(first.id).point;
      const typeMeta = TYPE_META[first.type] || TYPE_META.Autre;

      const marker = L.marker([lat, lng], {
        icon: createTypeIcon(typeMeta),
        keyboard: true,
        title: group.length > 1
          ? `${group.length} événements`
          : (first.title || "Événement") + (qualifiedEventLocations.get(first.id).precision==="locality" ? " · repère à la commune" : "")
      });

      marker.on("click", () => {
        openMapFloatingPanel(group);
      });

      marker.addTo(markersLayer);

      group.forEach((event) => {
        markerByEventId[event.id] = marker;
      });
    });
  }

  function ensureMapFloatingPanel() {
    if (mapFloatingPanel || !mapPanel) return mapFloatingPanel;

    mapFloatingPanel = document.createElement("aside");
    mapFloatingPanel.id = "map-floating-panel";
    mapFloatingPanel.className = "map-floating-panel";
    mapFloatingPanel.setAttribute("aria-live", "polite");
    mapFloatingPanel.setAttribute("aria-label", "Détails de l’événement sélectionné sur la carte");
    mapFloatingPanel.hidden = true;
    mapFloatingPanel.innerHTML = `
      <button
        type="button"
        class="map-floating-close"
        aria-label="Fermer le panneau événement"
      >
        ×
      </button>
      <div id="map-floating-content" class="map-floating-content"></div>
    `;

    mapPanel.appendChild(mapFloatingPanel);

    mapFloatingPanel
      .querySelector(".map-floating-close")
      ?.addEventListener("click", closeMapFloatingPanel);

    mapFloatingPanel.addEventListener("click", (event) => {
      const focusButton = event.target.closest("[data-map-focus-id]");
      if (focusButton) {
        focusEventFromMap(
          focusButton.dataset.mapFocusId,
          focusButton.dataset.mapFocusType || ""
        );
      }
    });

    return mapFloatingPanel;
  }

  function openMapFloatingPanel(group) {
    const panel = ensureMapFloatingPanel();
    const content = document.getElementById("map-floating-content");

    if (!panel || !content) return;

    const events = Array.isArray(group) ? group : [];

    content.innerHTML = renderMapFloatingContent(events);
    panel.hidden = false;
    panel.classList.add("is-open");
  }

  function closeMapFloatingPanel() {
    if (!mapFloatingPanel) return;

    mapFloatingPanel.classList.remove("is-open");
    mapFloatingPanel.hidden = true;

    const content = document.getElementById("map-floating-content");
    if (content) content.innerHTML = "";
  }

  function renderMapFloatingContent(events) {
    if (!events.length) {
      return `<div class="map-floating-empty">Aucun événement sélectionné.</div>`;
    }

    const title = events.length > 1
      ? `${events.length} événements à cet endroit`
      : "1 événement sélectionné";

    return `
      <div class="map-floating-head">
        <span class="map-floating-kicker">Carte en direct</span>
        <strong>${escapeHtml(title)}</strong>
      </div>

      <div class="map-floating-list">
        ${events.map(renderMapFloatingEvent).join("")}
      </div>
    `;
  }

  function renderMapFloatingEvent(event) {
    const typeMeta = TYPE_META[event.type] || TYPE_META.Autre;
    const image = resolveImageUrl(event.image_url);
    const place = formatEventPlace(event, " — ") || "Lieu non précisé";
    const date = event.start_date
      ? formatDateRange(event.start_date, event.end_date)
      : "Date à préciser";
    const description = truncateText(event.description || "", 135);
    const detailUrl = eventDetailHref(event.id);

    return `
      <article class="map-floating-event">
        ${
          image
            ? `
              <a class="map-floating-image-link" href="${detailUrl}">
                <img
                  class="map-floating-image"
                  src="${escapeAttribute(image)}"
                  alt="${escapeAttribute(event.title || "Événement")}"
                  loading="lazy"
                  decoding="async"
                />
              </a>
            `
            : `<div class="map-floating-image map-floating-image-placeholder"></div>`
        }

        <div class="map-floating-event-body">
          <div class="map-floating-badges">
            ${
              event.type
                ? `
                  <span class="badge badge-type ${typeMeta.className}">
                    ${escapeHtml(event.type)}
                  </span>
                `
                : ""
            }

            ${
              event.featured
                ? `<span class="badge badge-featured">Sélection</span>`
                : ""
            }
          </div>

          <h3>${escapeHtml(event.title || "Sans titre")}</h3>

          <p class="map-floating-meta">📅 ${escapeHtml(date)}</p>
          <p class="map-floating-meta">📍 ${escapeHtml(place)}${qualifiedEventLocations.get(event.id)?.precision==="locality" ? " · repère à la commune, adresse non géocodée" : ""}</p>

          ${
            description
              ? `<p class="map-floating-description">${escapeHtml(description)}</p>`
              : ""
          }

          <div class="map-floating-actions">
            <a class="btn-primary" href="${detailUrl}">
              Voir la fiche
            </a>

            <button
              type="button"
              class="btn-secondary"
              data-map-focus-id="${escapeAttribute(event.id)}"
              data-map-focus-type="${escapeAttribute(event.type || "")}"
            >
              Voir dans la liste
            </button>

            ${
              event.website
                ? `
                  <a
                    class="btn-secondary"
                    href="${escapeAttribute(event.website)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Site officiel
                  </a>
                `
                : ""
            }
          </div>
        </div>
      </article>
    `;
  }

  function truncateText(value, maxLength) {
    const text = String(value || "").replace(/\s+/g, " ").trim();

    if (text.length <= maxLength) return text;

    return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
  }

  function createTypeIcon(typeMeta) {
    return L.divIcon({
      className: "event-marker-v5",
      html: `<span style="--marker-color:${typeMeta.color}"></span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28]
    });
  }

  function focusEventFromMap(eventId, eventType) {
    if (typeFilter && eventType && typeFilter.value !== eventType) {
      typeFilter.value = eventType;
      renderFilteredEvents();
    }

    if (mapPanel) {
      mapPanel.classList.remove("is-open");

      if (mobileMapToggle) {
        mobileMapToggle.textContent = "Carte en direct";
        mobileMapToggle.setAttribute("aria-expanded", "false");
      }
    }

    setTimeout(() => {
      const target = document.getElementById(`event-${eventId}`);

      if (!target) return;

      document
        .querySelectorAll(".event-card.is-map-focused")
        .forEach((card) => {
          card.classList.remove("is-map-focused");
        });

      target.classList.add("is-map-focused");

      target.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });

      setTimeout(() => {
        target.classList.remove("is-map-focused");
      }, 2600);
    }, 280);
  }



  /* =========================================================
     PACK CARTE-2F — suppression toolbar maison identifiée
     Ne touche pas aux clics des cartes événements.
  ========================================================= */

  function installMapPremiumToolbarCleanupSafe() {
    removeMapPremiumToolbarButtons();

    const target = mapPanel || document.getElementById("map") || document.body;

    if (target && window.MutationObserver) {
      const observer = new MutationObserver(() => {
        removeMapPremiumToolbarButtons();
      });

      observer.observe(target, {
        childList: true,
        subtree: true
      });
    }

    setTimeout(removeMapPremiumToolbarButtons, 100);
    setTimeout(removeMapPremiumToolbarButtons, 500);
    setTimeout(removeMapPremiumToolbarButtons, 1500);
    setTimeout(removeMapPremiumToolbarButtons, 3000);
  }

  function removeMapPremiumToolbarButtons() {
    [
      document.getElementById("map-fullscreen-toggle"),
      document.getElementById("map-close-mobile")
    ].forEach((element) => {
      if (element) element.remove();
    });

    const toolbar = document.querySelector(".map-premium-toolbar");

    if (toolbar) {
      toolbar.remove();
    }
  }


  async function handleNewsletterSubmit(event) {
    event.preventDefault();
    event.stopPropagation();

    if (!newsletterForm || !newsletterFeedback) return;

    const formData = new FormData(newsletterForm);

    const email = (formData.get("email") || "")
      .toString()
      .trim()
      .toLowerCase();

    const region = (formData.get("region") || "")
      .toString()
      .trim();
    const countryCode = geo?.normalizeCountryCode(
      formData.get("country_code") || countryFilter?.value || "FR"
    ) || "FR";

    if (!isValidEmail(email)) {
      setNewsletterFeedback(
        "Veuillez saisir une adresse email valide.",
        "error"
      );
      return;
    }

    const submitButton = newsletterForm.querySelector('button[type="submit"]');

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Inscription…";
    }

    setNewsletterFeedback("Inscription en cours…", "");

    try {
      const { error } = await supabaseClient
        .from("newsletter_subscribers")
        .insert([
          {
            email,
            region: region || null,
            country_code: countryCode
          }
        ]);

      if (error) {
        if (
          error.code === "23505" ||
          /duplicate|unique/i.test(error.message || "")
        ) {
          setNewsletterFeedback(
            "Vous êtes déjà inscrit à la newsletter.",
            "success"
          );

          newsletterForm.reset();
          return;
        }

        throw error;
      }

      setNewsletterFeedback(
        region
          ? `Inscription confirmée pour la région ${region}.`
          : "Inscription confirmée. Vous recevrez les prochains événements.",
        "success"
      );

      newsletterForm.reset();
    } catch (error) {
      console.error("Erreur newsletter :", error);

      setNewsletterFeedback(
        "Impossible de finaliser l’inscription pour le moment.",
        "error"
      );
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "S’inscrire";
      }
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();

    if (!form) return;

    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton?.disabled) return;

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Envoi en cours…";
    }

    let submissionStage = "validation";
    setFormFeedback("Envoi en cours...", "");

    const formData = new FormData(form);
    const keepFieldsForNextEvent = formData.get("multiple_events") === "on";

    if (formData.get("legal_accept") !== "on") {
      setFormFeedback("Merci de valider l’autorisation de relecture, modération et publication avant l’envoi.", "error");
      if (submitButton) submitButton.disabled = false;
      syncMultipleEventsMode();
      return;
    }

    try {
      validateSubmissionDates(formData);

      const submitterName = cleanText(formData.get("submitter_name"));
      const submitterEmail = cleanText(formData.get("submitter_email")).toLowerCase();

      if (!isValidEmail(submitterEmail) || submitterEmail.length > 254) {
        throw new Error("Veuillez saisir une adresse e-mail valide.");
      }

      const rawLat = String(formData.get("lat") || "").trim();
      const rawLng = String(formData.get("lng") || "").trim();
      let lat = rawLat ? Number(rawLat) : Number.NaN;
      let lng = rawLng ? Number(rawLng) : Number.NaN;

      const eventId = createClientUuid();
      const eventType = cleanText(formData.get("type"));
      const registrationData = buildRegistrationSubmissionPayload(formData, eventType);
      const payload = {
        id: eventId,
        title: formData.get("title"),
        type: eventType,
        country_code: geo?.normalizeCountryCode(formData.get("country_code")) || "FR",
        region: formData.get("region"),
        city: formData.get("city"),
        price: formData.get("price"),
        start_date: formData.get("start_date"),
        end_date: formData.get("end_date") || null,
        website: normalizeOptionalWebsite(formData.get("website")) || null,
        description: formData.get("description") || null,
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        validated: false,
        featured: false,
        rejected: false,
        verified: false,
        ...registrationData
      };

      // Le contrôle est volontairement placé avant le géocodage et l'envoi
      // de l'image : une fiche déjà connue est signalée immédiatement.
      const mayContinue = await checkSubmissionDuplicates(payload, formData);
      if (!mayContinue) return;

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        submissionStage = "commune";
        const coords = await geocodeMunicipality(formData.get("city"));

        if (!coords) {
          throw new Error("Ville invalide.");
        }

        lat = coords.lat;
        lng = coords.lng;
      }

      if (cityLatInput) cityLatInput.value = String(lat);
      if (cityLngInput) cityLngInput.value = String(lng);
      payload.lat = lat;
      payload.lng = lng;

      const imageFile = selectedPreviewImage || formData.get("image");

      if (imageFile instanceof File && imageFile.size > 0) {
        submissionStage = "visuel";
        setEventImageFeedback();
        payload.image_url = await uploadImage(imageFile);
      }

      submissionStage = "portrait";
      const authorPresencePayload = await buildSubmittedAuthorPresencePayload(formData, payload);

      const atomicSubmissionPayload = authorPresencePayload
        ? { ...payload, author_presence: authorPresencePayload }
        : payload;

      submissionStage = "transmission";
      const { error } = await supabaseClient.rpc("submit_event_with_contact", {
        p_event: atomicSubmissionPayload,
        p_submitter_name: submitterName || null,
        p_submitter_email: submitterEmail
      });

      if (error) {
        console.error("Soumission atomique refusée :", error);
        if (isSubmissionNetworkError(error)) throw error;
        throw new Error("La soumission complète a été refusée. Vos informations restent dans le formulaire. Contactez Dédicalivres si nécessaire.");
      }

      if (keepFieldsForNextEvent) {
        prepareNextMultipleEvent();
        setFormFeedback(
          "Votre événement a bien été transmis. Les informations sont conservées : indiquez les nouvelles dates puis envoyez l’événement suivant.",
          "success"
        );
      } else {
        resetSubmissionForm();
        setFormFeedback("Votre événement a bien été transmis.", "success");
      }
    } catch (error) {
      console.error(error);

      const message = submissionFailureMessage(error, submissionStage);
      setFormFeedback(message, "error");
      if (submissionStage === "visuel") {
        const help = isSubmissionNetworkError(error) ? message : `${message} Vous pouvez choisir une autre image ou retirer l’affiche et continuer sans.`;
        setEventImageFeedback(help, true, true);
      }
    } finally {
      if (submitButton) submitButton.disabled = false;
      syncMultipleEventsMode();
    }
  }

  function prepareNextMultipleEvent() {
    const registrationOpenInput = form?.querySelector('[name="registration_open_date"]');
    const registrationDeadlineInput = form?.querySelector('[name="registration_deadline"]');

    if (submissionStartDateInput) submissionStartDateInput.value = "";
    if (submissionEndDateInput) submissionEndDateInput.value = "";
    if (registrationOpenInput) registrationOpenInput.value = "";
    if (registrationDeadlineInput) registrationDeadlineInput.value = "";
    initSubmissionDateFields({ setDefault: false });
    clearDuplicateWarning();

    setTimeout(() => {
      submissionStartDateInput?.focus({ preventScroll: true });
      submissionStartDateInput?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  }

  function resetSubmissionForm() {
    form?.reset();
    setEventImageFeedback();
    clearSelectedCity();
    clearCitySuggestions();
    selectedPreviewImage = null;
    eventImageUploadCache.clear();
    authorPortraitUploadCache.clear();
    syncConditionalSubmissionFields();
    initSubmissionDateFields();
    clearDuplicateWarning();

    const preview = document.getElementById("image-preview");

    if (preview) {
      preview.innerHTML = "";
      preview.classList.remove("is-visible");
    }
  }

  function initSubmissionDateFields(options = {}) {
    if (!submissionStartDateInput) return;

    const setDefault = options.setDefault !== false;
    const today = toDateKey(new Date());
    submissionStartDateInput.min = today;

    if (setDefault && !submissionStartDateInput.value) {
      submissionStartDateInput.value = today;
    }

    if (submissionEndDateInput) {
      submissionEndDateInput.min = submissionStartDateInput.value || today;
      if (
        submissionEndDateInput.value &&
        submissionEndDateInput.value < submissionEndDateInput.min
      ) {
        submissionEndDateInput.value = "";
      }
    }
  }

  function validateSubmissionDates(formData) {
    const startDate = cleanText(formData.get("start_date"));
    const endDate = cleanText(formData.get("end_date"));
    const today = toDateKey(new Date());

    if (!startDate) {
      throw new Error("Merci d’indiquer la date de début de l’événement.");
    }
    if (startDate < today) {
      throw new Error("La date de début ne peut pas être antérieure à aujourd’hui.");
    }
    if (endDate && endDate < startDate) {
      throw new Error("La date de fin doit être identique ou postérieure à la date de début.");
    }
  }

  function buildRegistrationSubmissionPayload(formData, eventType) {
    if (!["Salon", "Festival"].includes(eventType)) return {};

    const enabled = formData.get("registration_enabled") === "on";
    if (!enabled) {
      return {
        registration_enabled: false,
        registration_open_date: null,
        registration_deadline: null,
        registration_url: null,
        registration_audience: [],
        registration_note: null,
        registration_force_status: null
      };
    }

    const allowedAudience = ["author", "artist_author", "hybrid", "publisher"];
    const audience = [...new Set(formData.getAll("registration_audience"))]
      .filter((value) => allowedAudience.includes(value));
    const openDate = cleanText(formData.get("registration_open_date")) || null;
    const deadline = cleanText(formData.get("registration_deadline")) || null;
    const registrationUrl = normalizeOptionalWebsite(formData.get("registration_url")) || null;
    const note = cleanText(formData.get("registration_note")).slice(0, 1000) || null;
    const forcedStatus = ["complet", "cloture", "annule"].includes(formData.get("registration_force_status"))
      ? formData.get("registration_force_status")
      : null;

    if (openDate && deadline && openDate > deadline) {
      throw new Error("La date d’ouverture des inscriptions doit précéder la date limite.");
    }
    if (registrationUrl && !isValidUrl(registrationUrl)) {
      throw new Error("Adresse web invalide");
    }
    if (!audience.length) {
      throw new Error("Sélectionnez au moins un profil pouvant s’inscrire.");
    }
    if (!openDate && !deadline && !registrationUrl && !forcedStatus) {
      throw new Error("Indiquez au moins une date, un lien ou un état pour les inscriptions.");
    }

    return {
      registration_enabled: true,
      registration_open_date: openDate,
      registration_deadline: deadline,
      registration_url: registrationUrl,
      registration_audience: audience,
      registration_note: note,
      registration_force_status: forcedStatus
    };
  }

  async function checkSubmissionDuplicates(payload, formData) {
    const detector = window.DEDICALIVRES_DUPLICATES;
    if (!detector || !payload?.start_date) return true;

    try {
      const matches = await detector.findMatches(supabaseClient, payload, {
        onlyValidated: true,
        limit: 200
      });

      if (!matches.length) {
        clearDuplicateWarning();
        return true;
      }

      const confirmed = formData.get("duplicate_confirm") === "on";
      renderDuplicateWarning(matches, confirmed);

      if (confirmed) return true;

      setFormFeedback(
        "Un événement proche existe déjà. Vérifiez les fiches signalées avant de confirmer qu’il s’agit bien d’un événement distinct.",
        "error"
      );
      duplicateWarning?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    } catch (error) {
      console.warn("Contrôle doublon indisponible :", error);
      return true;
    }
  }

  function renderDuplicateWarning(matches, confirmed) {
    if (!duplicateWarning) return;

    const detector = window.DEDICALIVRES_DUPLICATES;
    const strongest = matches[0];
    const strongestLabel = detector?.LEVELS?.[strongest.level]?.label || "Doublon possible";

    duplicateWarning.innerHTML = `
      <h3>⚠ ${escapeHtml(strongestLabel)} détecté</h3>
      <p>
        Une ou plusieurs fiches validées ressemblent à votre proposition. Elles peuvent avoir été enregistrées plusieurs semaines auparavant, y compris pour l’année prochaine.
      </p>
      <div class="duplicate-warning-list">
        ${matches.slice(0, 5).map((match) => {
          const existing = match.event || {};
          const levelLabel = detector?.LEVELS?.[match.level]?.label || "À vérifier";
          const date = existing.start_date
            ? formatDateRange(existing.start_date, existing.end_date)
            : "Date non précisée";
          const place = formatEventPlace(existing) || "Lieu non précisé";
          return `
            <article class="duplicate-warning-item">
              <span class="duplicate-level duplicate-level-${escapeAttribute(match.level)}">${escapeHtml(levelLabel)} · ${match.score}%</span>
              <strong>${escapeHtml(existing.title || "Événement existant")}</strong>
              <small>${escapeHtml(date)} · ${escapeHtml(place)}</small>
              <small>${escapeHtml((match.reasons || []).join(" · "))}</small>
              <a href="${eventDetailHref(existing.id || "")}" target="_blank" rel="noopener noreferrer">Ouvrir la fiche existante</a>
            </article>
          `;
        }).join("")}
      </div>
      <label class="duplicate-confirm-option">
        <input name="duplicate_confirm" type="checkbox" ${confirmed ? "checked" : ""} />
        <span>J’ai vérifié les fiches ci-dessus et je confirme qu’il s’agit d’un événement distinct.</span>
      </label>
    `;
    duplicateWarning.hidden = false;
  }

  function clearDuplicateWarning() {
    if (!duplicateWarning) return;
    duplicateWarning.hidden = true;
    duplicateWarning.innerHTML = "";
  }

  async function buildSubmittedAuthorPresencePayload(formData, eventPayload) {
    if (!eventPayload || eventPayload.type !== "Dédicace") return null;

    const pseudo = cleanText(formData.get("author_pseudo")).slice(0, 120);
    const authorProfileUrl = normalizeOptionalWebsite(formData.get("author_profile_url"));
    const portraitFile = formData.get("author_portrait");
    const hasPortrait = portraitFile instanceof File && portraitFile.size > 0;

    if (!pseudo && !authorProfileUrl && !hasPortrait) return null;

    if (pseudo.length < 2) {
      throw new Error("Pour associer un portrait ou un lien vers un profil, indiquez le nom ou le pseudonyme.");
    }

    if (authorProfileUrl && !isValidUrl(authorProfileUrl)) {
      throw new Error("Le lien vers le profil semble invalide. Vous pouvez le corriger ou laisser ce champ vide.");
    }

    validateAuthorPortraitFile(portraitFile);

    const authorIdentityKey = slugifyAuthorIdentity(pseudo);
    let authorPortraitUrl = null;
    let authorPortraitStorageKey = null;

    if (hasPortrait) {
      const uploadedPortrait = await uploadAuthorPortrait(portraitFile, authorIdentityKey);
      authorPortraitUrl = uploadedPortrait.url;
      authorPortraitStorageKey = uploadedPortrait.storageKey;
    }

    return {
      pseudo,
      author_slug: authorIdentityKey || null,
      author_identity_key: authorIdentityKey || null,
      website: authorProfileUrl || null,
      author_profile_url: authorProfileUrl || null,
      author_profile_url_type: authorProfileUrl ? inferAuthorProfileUrlType(authorProfileUrl) : null,
      publication_mode: "unknown",
      book_or_publisher_url: null,
      book_or_publisher_url_type: null,
      publisher_name: null,
      author_portrait_url: authorPortraitUrl,
      author_portrait_storage_key: authorPortraitStorageKey
    };
  }

  async function uploadImage(file) {
    validateEventImageFile(file);

    const cacheKey = getFileCacheKey(file);
    if (cacheKey && eventImageUploadCache.has(cacheKey)) {
      return eventImageUploadCache.get(cacheKey);
    }

    const compressed = await compressImage(file);
    if (!shouldUseR2Upload()) {
      throw new Error("Le stockage d’image R2 est indisponible. Réessayez plus tard.");
    }

    const imageUrl = await uploadImageToR2(compressed, "event-images");

    if (cacheKey) eventImageUploadCache.set(cacheKey, imageUrl);
    return imageUrl;
  }

  function shouldUseR2Upload() {
    return (
      config?.imageUploadProvider === "r2" &&
      typeof config.imageUploadEndpoint === "string" &&
      config.imageUploadEndpoint.trim()
    );
  }

  function validateAuthorPortraitFile(file) {
    if (!(file instanceof File) || !file.size) return;

    if (!file.type.startsWith("image/")) {
      throw new Error("Le portrait doit être une image.");
    }

    if (file.size > MAX_AUTHOR_PORTRAIT_SIZE) {
      throw new Error("Le portrait est trop lourd. Merci d’utiliser une image de moins de 4 Mo.");
    }
  }

  async function uploadAuthorPortrait(file, authorIdentityKey) {
    const cacheKey = getFileCacheKey(file);
    if (cacheKey && authorPortraitUploadCache.has(cacheKey)) {
      return authorPortraitUploadCache.get(cacheKey);
    }

    if (!shouldUseR2Upload()) {
      throw new Error("L’upload du portrait n’est pas disponible pour le moment.");
    }

    const compressed = await compressAuthorPortrait(file, authorIdentityKey);
    let url = "";

    try {
      url = await uploadImageToR2(compressed, AUTHOR_PORTRAIT_FOLDER, {
        fileName: compressed.name,
        identityKey: authorIdentityKey || "auteur"
      });
    } catch (error) {
      console.warn("Upload portrait auteur dans author-portraits indisponible, bascule R2 event-images :", error);
      url = await uploadImageToR2(compressed, AUTHOR_PORTRAIT_FALLBACK_FOLDER, {
        fileName: compressed.name,
        identityKey: authorIdentityKey || "auteur"
      });
    }

    const uploadedPortrait = {
      url,
      storageKey: getR2StorageKey(url)
    };

    if (cacheKey) authorPortraitUploadCache.set(cacheKey, uploadedPortrait);
    return uploadedPortrait;
  }

  function getFileCacheKey(file) {
    if (!(file instanceof File) || !file.size) return "";

    return [file.name, file.type, file.size, file.lastModified].join("::");
  }

  async function uploadImageToR2(file, folder, options = {}) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);

    if (options.fileName) {
      formData.append("file_name", options.fileName);
    }

    if (options.identityKey) {
      formData.append("identity_key", options.identityKey);
    }

    const response = await fetch(config.imageUploadEndpoint, {
      method: "POST",
      body: formData
    });

    let payload = null;

    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload?.url) {
      throw new Error(payload?.error || `Upload R2 impossible (${response.status})`);
    }

    return payload.url;
  }

  async function compressImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("Visuel illisible. Retirez-le ou choisissez une autre image.")); };

      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        try {
        const canvas = document.createElement("canvas");
        const maxWidth = 1600;
        const ratio = Math.min(1, maxWidth / img.width);

        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;

        const ctx = canvas.getContext("2d");

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }

            resolve(
              new File([blob], file.name, {
                type: "image/jpeg"
              })
            );
          },
          "image/jpeg",
          0.86
        );
        } catch (_) { reject(new Error("Compression du visuel impossible. Vous pouvez envoyer sans visuel.")); }
      };

      img.src = objectUrl;
    });
  }

  function compressAuthorPortrait(file, authorIdentityKey) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const reader = new FileReader();

      reader.onerror = () => reject(new Error("Lecture du portrait impossible."));
      reader.onload = (event) => {
        img.onload = () => {
          const maxWidth = 900;
          const ratio = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement("canvas");

          canvas.width = Math.max(1, Math.round(img.width * ratio));
          canvas.height = Math.max(1, Math.round(img.height * ratio));

          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error("Compression du portrait impossible."));
                return;
              }

              const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
              const safeName = `${authorIdentityKey || "auteur"}-${stamp}-${Math.random().toString(36).slice(2, 8)}.jpg`;
              resolve(new File([blob], safeName, { type: "image/jpeg" }));
            },
            "image/jpeg",
            0.82
          );
        };

        img.onerror = () => reject(new Error("Portrait invalide."));
        img.src = event.target.result;
      };

      reader.readAsDataURL(file);
    });
  }

  async function geocodeMunicipality(city) {
    const suggestions = await fetchCitySuggestions(city, 1);

    return suggestions[0] || null;
  }

  async function fetchCitySuggestions(query, limit = 6) {
    const value = String(query || "").trim();
    const countryCode = geo?.normalizeCountryCode(countrySubmit?.value || countryFilter?.value || "FR") || "FR";

    if (value.length < 3) return [];

    const cacheKey = `${countryCode}::${normalize(value)}::${limit}`;

    if (citySuggestionCache.has(cacheKey)) {
      return citySuggestionCache.get(cacheKey);
    }

    try {
      if (countryCode !== "FR") {
        const internationalSuggestions = await fetchNominatimCitySuggestions(
          value,
          countryCode,
          limit
        );
        citySuggestionCache.set(cacheKey, internationalSuggestions);
        return internationalSuggestions;
      }

      const [adresseSuggestions, communeSuggestions] = await Promise.all([
        fetchAdresseCitySuggestions(value, limit),
        fetchCommuneSuggestions(value, limit)
      ]);

      let suggestions = mergeCitySuggestions(
        communeSuggestions,
        adresseSuggestions,
        limit
      );

      if (suggestions.length < limit) {
        const nominatimSuggestions = await fetchNominatimCitySuggestions(
          value,
          "FR",
          limit
        );

        suggestions = mergeCitySuggestions(
          suggestions,
          nominatimSuggestions,
          limit
        );
      }

      citySuggestionCache.set(cacheKey, suggestions);

      return suggestions;
    } catch (error) {
      console.warn("Autocomplétion ville indisponible :", error);
      return [];
    }
  }

  async function fetchNominatimCitySuggestions(value, countryCode, limit) {
    try {
      const params = new URLSearchParams({
        q: value,
        format: "jsonv2",
        addressdetails: "1",
        limit: String(limit),
        countrycodes: countryCode.toLowerCase(),
        "accept-language": "fr"
      });
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?${params.toString()}`
      );

      if (!response.ok) return [];

      const payload = await response.json();

      return (Array.isArray(payload) ? payload : [])
        .map((entry) => {
          const address = entry.address || {};
          const city =
            address.city ||
            address.town ||
            address.village ||
            address.municipality ||
            address.hamlet ||
            entry.name ||
            "";
          const region =
            address.state ||
            address.region ||
            address.county ||
            "";

          return buildCitySuggestion({
            city,
            postcode: address.postcode || "",
            context: [region, geo?.getCountryName(countryCode)].filter(Boolean).join(", "),
            region,
            countryCode,
            lat: Number(entry.lat),
            lng: Number(entry.lon)
          });
        })
        .filter(Boolean);
    } catch (error) {
      console.warn("Recherche de localité internationale indisponible :", error);
      return [];
    }
  }

  async function fetchAdresseCitySuggestions(value, limit) {
    try {
      const response = await fetch(
        `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(value)}&limit=${limit}&autocomplete=1&type=municipality`
      );

      if (!response.ok) return [];

      const data = await response.json();

      return (data.features || [])
        .map((feature) => {
          const properties = feature.properties || {};
          const coords = feature.geometry?.coordinates || [];

          const cityName =
            properties.city ||
            properties.municipality ||
            properties.name ||
            "";

          const postcode = properties.postcode || "";
          const context = properties.context || "";
          const region = String(context)
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .at(-1) || "";

          return buildCitySuggestion({
            city: cityName,
            postcode,
            context,
            region,
            countryCode: "FR",
            lng: Number(coords[0]),
            lat: Number(coords[1])
          });
        })
        .filter(Boolean);
    } catch (error) {
      console.warn("API Adresse indisponible :", error);
      return [];
    }
  }

  async function fetchCommuneSuggestions(value, limit) {
    try {
      const fields = [
        "nom",
        "codesPostaux",
        "departement",
        "region"
      ].join(",");

      const params = new URLSearchParams({
        nom: value,
        boost: "population",
        limit: String(limit),
        fields,
        format: "geojson",
        geometry: "centre"
      });

      const response = await fetch(
        `https://geo.api.gouv.fr/communes?${params.toString()}`
      );

      if (!response.ok) return getKnownCitySuggestions(value, limit);

      const payload = await response.json();
      const entries = Array.isArray(payload)
        ? payload
        : Array.isArray(payload.features)
          ? payload.features
          : [];

      const suggestions = entries
        .map((entry) => {
          const commune = entry.properties || entry || {};
          const coords = getCommuneCoordinates(entry, commune);
          const postcode = Array.isArray(commune.codesPostaux)
            ? commune.codesPostaux[0]
            : "";
          const context = [
            commune.departement?.nom,
            commune.region?.nom
          ]
            .filter(Boolean)
            .join(", ");

          return buildCitySuggestion({
            city: commune.nom || "",
            postcode,
            context,
            region: commune.region?.nom || "",
            countryCode: "FR",
            lng: Number(coords[0]),
            lat: Number(coords[1])
          });
        })
        .filter(Boolean);

      return sortCitySuggestionsByQuery(
        mergeCitySuggestions(suggestions, getKnownCitySuggestions(value, limit), limit),
        value
      );
    } catch (error) {
      console.warn("API communes indisponible :", error);
      return getKnownCitySuggestions(value, limit);
    }
  }

  function getCommuneCoordinates(entry, commune) {
    if (Array.isArray(entry?.geometry?.coordinates)) {
      return entry.geometry.coordinates;
    }

    if (Array.isArray(commune?.centre?.coordinates)) {
      return commune.centre.coordinates;
    }

    if (Array.isArray(entry?.centre?.coordinates)) {
      return entry.centre.coordinates;
    }

    return [];
  }

  function getKnownCitySuggestions(value, limit = 6) {
    const normalizedValue = normalize(value);

    const knownCities = [
      {
        city: "Aiffres",
        postcode: "79230",
        context: "Deux-Sèvres, Nouvelle-Aquitaine",
        region: "Nouvelle-Aquitaine",
        lat: 46.2872,
        lng: -0.415833333333
      },
      {
        city: "Créteil",
        postcode: "94000",
        context: "Val-de-Marne, Île-de-France",
        region: "Île-de-France",
        lat: 48.790367,
        lng: 2.455572
      },
      {
        city: "Nanterre",
        postcode: "92000",
        context: "Hauts-de-Seine, Île-de-France",
        region: "Île-de-France",
        lat: 48.892427,
        lng: 2.207126
      },
      {
        city: "Versailles",
        postcode: "78000",
        context: "Yvelines, Île-de-France",
        region: "Île-de-France",
        lat: 48.804865,
        lng: 2.120355
      },
      {
        city: "Bobigny",
        postcode: "93000",
        context: "Seine-Saint-Denis, Île-de-France",
        region: "Île-de-France",
        lat: 48.906388,
        lng: 2.445223
      },
      {
        city: "Évry-Courcouronnes",
        postcode: "91000",
        context: "Essonne, Île-de-France",
        region: "Île-de-France",
        lat: 48.624167,
        lng: 2.429722
      },
      {
        city: "Cergy",
        postcode: "95000",
        context: "Val-d’Oise, Île-de-France",
        region: "Île-de-France",
        lat: 49.035617,
        lng: 2.060325
      },
      {
        city: "Melun",
        postcode: "77000",
        context: "Seine-et-Marne, Île-de-France",
        region: "Île-de-France",
        lat: 48.539927,
        lng: 2.660816
      }
    ];

    return knownCities
      .filter((city) => normalize(city.city).includes(normalizedValue) || normalizedValue.includes(normalize(city.city)))
      .map(buildCitySuggestion)
      .filter(Boolean)
      .slice(0, limit);
  }

  function sortCitySuggestionsByQuery(suggestions, query) {
    const normalizedQuery = normalize(query);

    return [...(suggestions || [])].sort((a, b) => {
      const aCity = normalize(a.city);
      const bCity = normalize(b.city);

      if (aCity === normalizedQuery && bCity !== normalizedQuery) return -1;
      if (bCity === normalizedQuery && aCity !== normalizedQuery) return 1;
      if (aCity.startsWith(normalizedQuery) && !bCity.startsWith(normalizedQuery)) return -1;
      if (bCity.startsWith(normalizedQuery) && !aCity.startsWith(normalizedQuery)) return 1;

      return aCity.localeCompare(bCity, "fr");
    });
  }

  function buildCitySuggestion(item) {
    if (
      !item?.city ||
      !Number.isFinite(item.lat) ||
      !Number.isFinite(item.lng)
    ) {
      return null;
    }

    const label = [
      item.city,
      item.postcode,
      item.context
    ]
      .filter(Boolean)
      .join(" — ");

    return {
      label,
      city: item.city,
      postcode: item.postcode || "",
      context: item.context || "",
      region: item.region || "",
      countryCode: item.countryCode || "FR",
      lng: item.lng,
      lat: item.lat
    };
  }

  function mergeCitySuggestions(primary, fallback, limit) {
    const seen = new Set();
    const merged = [];

    [...(primary || []), ...(fallback || [])].forEach((item) => {
      const postcodeKey = normalize(item.postcode);
      const cityCountryKey = [
        normalize(item.city),
        normalize(item.countryCode || "FR")
      ].join("|");
      const key = [
        normalize(item.city),
        postcodeKey,
        postcodeKey ? "" : normalize(item.context || item.region),
        normalize(item.countryCode || "FR")
      ].join("|");

      if (!postcodeKey && seen.has(`${cityCountryKey}|has-postcode`)) return;
      if (seen.has(key)) return;

      seen.add(key);
      if (postcodeKey) seen.add(`${cityCountryKey}|has-postcode`);
      merged.push(item);
    });

    return merged.slice(0, limit);
  }

  async function reverseGeocodeApprox(lat, lng) {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&addressdetails=1&accept-language=fr`
      );

      const data = await response.json();
      const properties = data.address || {};
      const countryCode = geo?.normalizeCountryCode(properties.country_code || "FR") || "FR";

      return {
        city:
          properties.city ||
          properties.town ||
          properties.village ||
          properties.municipality ||
          properties.name ||
          "",
        region: properties.state || properties.region || properties.county || "",
        country_code: countryCode
      };
    } catch {
      return {
        city: "",
        region: ""
      };
    }
  }

  function invalidateCityLookup() {
    clearTimeout(cityAutocompleteTimer);
    cityLookupRevision += 1;
    cityInput?.classList.remove("loading");
    return cityLookupRevision;
  }

  function bindCityAutocomplete() {
    if (!cityInput) return;

    cityInput.addEventListener("input", () => {
      const value = cityInput.value.trim();

      if (cityLatInput) cityLatInput.value = "";
      if (cityLngInput) cityLngInput.value = "";

      const revision = invalidateCityLookup();
      const exact = findCitySuggestion(value);
      if (exact) {
        applySelectedCity(exact);
        return;
      }

      if (!citySuggestions || value.length < 3) {
        clearCitySuggestions();

        if (cityHelp) {
          cityHelp.textContent =
            value.length > 0
              ? "Tapez au moins 3 caractères pour rechercher une commune."
              : "Commencez à saisir une ville puis choisissez la bonne commune.";
          cityHelp.classList.remove("success", "error");
        }

        return;
      }

      if (cityHelp) {
        cityHelp.textContent = "Recherche de communes…";
        cityHelp.classList.remove("success", "error");
      }

      cityInput.classList.add("loading");

      cityAutocompleteTimer = setTimeout(async () => {
        const suggestions = await fetchCitySuggestions(value, 8);
        if (revision !== cityLookupRevision || cityInput.value.trim() !== value) return;

        renderCitySuggestions(suggestions);

        cityInput.classList.remove("loading");

        if (cityHelp) {
          if (suggestions.length) {
            cityHelp.textContent =
              "Choisissez une commune dans la liste pour valider sa position.";
            cityHelp.classList.remove("error");
          } else {
            cityHelp.textContent = "Aucune commune trouvée pour cette saisie.";
            cityHelp.classList.remove("success");
            cityHelp.classList.add("error");
          }
        }
      }, 300);
    });

    cityInput.addEventListener("change", async () => {
      const value = cityInput.value.trim();
      if (cityLatInput?.value && cityLngInput?.value) {
        invalidateCityLookup();
        return;
      }
      const revision = invalidateCityLookup();

      if (!value) {
        clearSelectedCity();
        return;
      }

      const selected =
        findCitySuggestion(value) ||
        (await geocodeMunicipality(value));

      if (revision !== cityLookupRevision || cityInput.value.trim() !== value) return;

      if (!selected) {
        clearSelectedCity();

        if (cityHelp) {
          cityHelp.textContent =
            "Ville non reconnue. Choisissez une commune proposée dans la liste.";
          cityHelp.classList.remove("success");
          cityHelp.classList.add("error");
        }

        return;
      }

      applySelectedCity(selected);
    });
  }

  function renderCitySuggestions(suggestions) {
    if (!citySuggestions) return;

    citySuggestions.innerHTML = "";

    suggestions.forEach((suggestion) => {
      const option = document.createElement("option");

      option.value = suggestion.label;
      option.dataset.city = suggestion.city;
      option.dataset.lat = String(suggestion.lat);
      option.dataset.lng = String(suggestion.lng);
      option.dataset.region = suggestion.region || "";
      option.dataset.countryCode = suggestion.countryCode || "";

      citySuggestions.appendChild(option);
    });
  }

  function clearCitySuggestions() {
    if (citySuggestions) {
      citySuggestions.innerHTML = "";
    }
  }

  function findCitySuggestion(value) {
    const normalizedValue = normalize(value);

    if (!citySuggestions) return null;

    const option = Array.from(citySuggestions.options || []).find((item) => {
      return (
        normalize(item.value) === normalizedValue ||
        normalize(item.dataset.city || "") === normalizedValue
      );
    });

    if (!option) return null;

    return {
      label: option.value,
      city: option.dataset.city || option.value,
      lat: Number(option.dataset.lat),
      lng: Number(option.dataset.lng),
      region: option.dataset.region || "",
      countryCode: option.dataset.countryCode || ""
    };
  }

  function applySelectedCity(selected) {
    if (!selected || !Number.isFinite(selected.lat) || !Number.isFinite(selected.lng)) return;
    invalidateCityLookup();

    cityInput.value = selected.city || selected.label || cityInput.value;

    if (cityLatInput) cityLatInput.value = selected.lat;
    if (cityLngInput) cityLngInput.value = selected.lng;

    if (countrySubmit && selected.countryCode && geo) {
      countrySubmit.value = geo.normalizeCountryCode(selected.countryCode);
      populateSubmissionRegion();
    }

    if (
      regionSubmit &&
      selected.region &&
      Array.from(regionSubmit.options).some((option) => normalize(option.value) === normalize(selected.region))
    ) {
      const matchingOption = Array.from(regionSubmit.options)
        .find((option) => normalize(option.value) === normalize(selected.region));
      regionSubmit.value = matchingOption?.value || regionSubmit.value;
    }

    if (cityHelp) {
      cityHelp.textContent = "Ville validée ✔";
      cityHelp.classList.remove("error");
      cityHelp.classList.add("success");
    }
  }

  function clearSelectedCity() {
    invalidateCityLookup();
    if (cityLatInput) cityLatInput.value = "";
    if (cityLngInput) cityLngInput.value = "";

    if (cityHelp) {
      cityHelp.classList.remove("success", "error");
    }
  }

  function populateMonthFilter() {
    if (!dateFilter) return;

    const alreadyFilled = dateFilter.options && dateFilter.options.length > 1;
    if (alreadyFilled) return;

    const formatter = new Intl.DateTimeFormat("fr-FR", {
      month: "long",
      year: "numeric"
    });

    const now = new Date();

    for (let i = 0; i < 18; i++) {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() + i,
        1
      );

      const value = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;

      const option = document.createElement("option");

      option.value = value;
      option.textContent = formatter.format(date);

      dateFilter.appendChild(option);
    }
  }

  function setLocateStatus(message, type = "") {
    if (!locateStatus) return;

    locateStatus.textContent = message || "";
    locateStatus.className = `locate-status ${type}`.trim();
  }

  function handleLocationRadiusChange() {
    locationRadiusKm = Number(locationRadiusSelect?.value) || DEFAULT_LOCATION_RADIUS_KM;

    if (!userPosition) {
      setLocateStatus(`Rayon réglé sur ${locationRadiusKm} km. Utilisez « Me localiser » pour afficher les événements proches.`);
      return;
    }

    applyLocationRadiusView();
  }

  function applyLocationRadiusView() {
    if (!userPosition) return [];

    const nearbyEvents = findEventsWithinRadius(
      userPosition,
      filterEvents(allEvents),
      locationRadiusKm
    );
    const upcomingNearbyEvents = nearbyEvents.filter((event) => !isPastEvent(event));

    renderFilteredEvents();
    centerMapOnUser(locationRadiusKm);

    if (upcomingNearbyEvents.length) {
      openMapFloatingPanel(upcomingNearbyEvents.slice(0, 3));
    } else {
      closeMapFloatingPanel();
    }

    setLocateStatus(
      upcomingNearbyEvents.length
        ? `${upcomingNearbyEvents.length} événement${upcomingNearbyEvents.length > 1 ? "s" : ""} à venir dans un rayon de ${locationRadiusKm} km.`
        : `Aucun événement à venir dans un rayon de ${locationRadiusKm} km avec les filtres actuels.`,
      "success"
    );

    return upcomingNearbyEvents;
  }

  function centerMapOnUser(radiusKm) {
    if (!map || !userPosition) return;

    const zoom = radiusKm <= 10 ? 11 : radiusKm <= 25 ? 10 : radiusKm <= 50 ? 9 : 8;
    map.setView([userPosition.lat, userPosition.lng], zoom);
  }

  function centerMapOnGlobalView() {
    if (!map) return;

    const mapView = geo?.getMapView("") || {
      center: [47.2, 5.1],
      zoom: 5
    };

    map.setView(mapView.center, mapView.zoom);
  }

  function getGeolocationErrorMessage(error) {
    if (!error || typeof error.code !== "number") {
      return "Impossible de récupérer votre position pour le moment.";
    }

    if (error.code === error.PERMISSION_DENIED) {
      return "Localisation refusée. Autorisez la position dans le navigateur pour centrer la carte.";
    }

    if (error.code === error.POSITION_UNAVAILABLE) {
      return "Position indisponible. Essayez de nouveau ou filtrez par pays et territoire.";
    }

    if (error.code === error.TIMEOUT) {
      return "La localisation prend trop de temps. Réessayez dans quelques secondes.";
    }

    return "Impossible de récupérer votre position pour le moment.";
  }

  async function locateUser() {
    setLocateStatus("", "");

    if (!window.isSecureContext) {
      setLocateStatus(
        "La localisation fonctionne uniquement sur une page sécurisée en HTTPS.",
        "error"
      );
      return;
    }

    if (!navigator.geolocation) {
      setLocateStatus("La géolocalisation n’est pas disponible sur cet appareil.", "error");
      return;
    }

    if (mapPanel && !mapPanel.classList.contains("is-open")) {
      mapPanel.classList.add("is-open");
      if (mobileMapToggle) {
        mobileMapToggle.textContent = "Fermer la carte en direct";
        mobileMapToggle.setAttribute("aria-expanded", "true");
      }
    }

    if (!map) {
      await requestMapRender();
    }

    if (!map || !window.L) {
      setLocateStatus("La carte n’est pas disponible pour le moment.", "error");
      return;
    }

    if (locateMeButton) {
      locateMeButton.disabled = true;
      locateMeButton.textContent = "Localisation…";
    }

    setLocateStatus("Demande de position en cours…", "");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        userPosition = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };

        if (userMarker) {
          map.removeLayer(userMarker);
        }

        userMarker = L.circleMarker([userPosition.lat, userPosition.lng], {
          radius: 8,
          color: "#ff6b35",
          fillColor: "#ff6b35",
          fillOpacity: 0.85
        })
          .bindPopup("Vous êtes ici")
          .addTo(map);

        applyLocationRadiusView();

        await trackLocationRequest(userPosition);

        if (locateMeButton) {
          locateMeButton.disabled = false;
          locateMeButton.textContent = "Me localiser à nouveau";
        }
      },
      (error) => {
        if (locateMeButton) {
          locateMeButton.disabled = false;
          locateMeButton.textContent = "Me localiser";
        }

        setLocateStatus(getGeolocationErrorMessage(error), "error");
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 600000
      }
    );
  }

  function qualifyEventLocation(registry,event) {
    const valid=entry=>entry&&Array.isArray(entry.point)&&entry.point.length===2&&entry.point.every(Number.isFinite)&&entry.point[0]>=41&&entry.point[0]<=52&&entry.point[1]>=-6&&entry.point[1]<=10;
    if(registry?.schema!=="dedi27.localities/1")return null;
    const exact=registry.verifiedEvents?.[event.id];
    if(valid(exact)&&exact.country===event.country_code&&exact.area===event.region&&exact.town===event.city&&exact.date===event.start_date&&exact.description===(event.description||""))return exact;
    const ref=registry.localities?.[JSON.stringify([event.country_code,event.region||"",event.city||""])];
    return valid(ref)?{point:ref.point,precision:"locality"}:null;
  }
  async function loadQualifiedEventLocations(events) {
    try{
      const response=await fetch("/dedi27/cartographie/localities.json",{cache:"no-store"});
      if(!response.ok)return new Map();
      const registry=await response.json();
      return new Map(events.map(event=>[event.id,qualifyEventLocation(registry,event)]).filter(([,location])=>location));
    } catch {return new Map();}
  }

  function findEventsWithinRadius(position, events, radiusKm = DEFAULT_LOCATION_RADIUS_KM) {
    if (!position) return [];

    const radius = Number(radiusKm) || DEFAULT_LOCATION_RADIUS_KM;

    return (Array.isArray(events) ? events : [])
      .filter((event) => qualifiedEventLocations.has(event.id))
      .map((event) => ({
        ...event,
        distanceKm: distanceInKm(
          Number(position.lat),
          Number(position.lng),
          ...qualifiedEventLocations.get(event.id).point
        )
      }))
      .filter((event) => event.distanceKm <= radius)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }

  function distanceInKm(lat1, lng1, lat2, lng2) {
    const radius = 6371;
    const dLat = toRadians(lat2 - lat1);
    const dLng = toRadians(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);

    return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function toRadians(value) {
    return Number(value) * Math.PI / 180;
  }

  async function trackLocationRequest(position) {
    if (!position) return;

    const roundedLat = roundCoordinate(position.lat);
    const roundedLng = roundCoordinate(position.lng);
    const place = await reverseGeocodeApprox(position.lat, position.lng);

    const payload = {
      lat: roundedLat,
      lng: roundedLng,
      city: place.city || null,
      region: place.region || null,
      country_code: place.country_code || null,
      page: window.location.pathname || "/",
      device: getDeviceType(),
      user_agent: navigator.userAgent || null
    };

    try {
      const { error } = await supabaseClient
        .from("location_tracking")
        .insert([payload]);

      if (error) {
        console.warn("Tracking localisation non enregistré :", error.message);
      }
    } catch (error) {
      console.warn("Tracking localisation indisponible :", error);
    }
  }

  function roundCoordinate(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function getDeviceType() {
    const width = window.innerWidth;

    if (width <= 640) return "mobile";
    if (width <= 1024) return "tablet";

    return "desktop";
  }

  function resetFilters() {
    if (searchInput) searchInput.value = "";
    if (countryFilter) {
      countryFilter.value = "";
      populateAgendaRegionFilter();
    }
    if (regionFilter) regionFilter.value = "";
    if (typeFilter) typeFilter.value = "";
    if (dateFilter) dateFilter.value = "";
    if (locationRadiusSelect) locationRadiusSelect.value = String(DEFAULT_LOCATION_RADIUS_KM);
    locationRadiusKm = DEFAULT_LOCATION_RADIUS_KM;
    userPosition = null;
    if (userMarker && map) map.removeLayer(userMarker);
    userMarker = null;
    if (locateMeButton) locateMeButton.textContent = "Me localiser";
    setLocateStatus("", "");
    selectedCalendarDate = "";
    calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

    renderFilteredEvents();
    centerMapOnGlobalView();
  }

  function setLoadingState() {
    if (!eventsGrid) return;

    eventsGrid.innerHTML = `
      <article class="empty-state">
        Chargement…
      </article>
    `;
  }

  function setErrorState(message) {
    if (!eventsGrid) return;

    eventsGrid.innerHTML = `
      <article class="empty-state">
        ${escapeHtml(message)}
      </article>
    `;
  }

  function isSubmissionNetworkError(error) {
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed|network error|aborterror|timeout/i.test(String(error?.message || error || ""));
  }

  function submissionFailureMessage(error, stage) {
    if (!isSubmissionNetworkError(error)) return error?.message || "Erreur pendant l’envoi. Votre saisie est conservée.";
    if (stage === "transmission") return "Transmission de votre événement non confirmée (connexion). Votre saisie est conservée. Avant de renvoyer, contactez dedicalivres@gmail.com pour éviter un doublon.";
    if (stage === "visuel" || stage === "portrait") return "Connexion au service d’images impossible (" + stage + "). Votre saisie est conservée. Vous pouvez retirer la photo concernée et envoyer votre proposition sans elle.";
    return "Connexion momentanément indisponible. Votre saisie est conservée. Vous pouvez réessayer ou contacter dedicalivres@gmail.com.";
  }

  function setFormFeedback(message, type) {
    if (!formFeedback) return;

    formFeedback.textContent = message;
    formFeedback.className = `form-feedback ${type || ""}`;
  }

  function setNewsletterFeedback(message, type) {
    if (!newsletterFeedback) return;

    newsletterFeedback.textContent = message;
    newsletterFeedback.className = type || "";
  }

  function formatEventPlace(event, separator = ", ") {
    if (geo) {
      const place = geo.formatPlace(event);
      return separator === ", " ? place : place.split(", ").join(separator);
    }

    return [event?.city, event?.region].filter(Boolean).join(separator);
  }

  function resolveImageUrl(path) {
    if (!path) return "";

    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    return `${config.assetsBaseUrl || ""}${path}`;
  }

  function formatDateRange(startDate, endDate) {
    const start = formatDate(startDate);
    const end =
      endDate && endDate !== startDate
        ? formatDate(endDate)
        : "";

    return end ? `${start} → ${end}` : start;
  }

  function formatDate(value) {
    if (!value) return "";

    try {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(new Date(value));
    } catch {
      return value;
    }
  }

  function normalize(value) {
    return (value || "")
      .toString()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function isMissingColumnError(error) {
    const code = String(error?.code || "");
    const message = String(error?.message || error?.details || "").toLowerCase();
    return ["42703", "PGRST204"].includes(code) || (
      message.includes("column") &&
      (message.includes("does not exist") || message.includes("schema cache"))
    );
  }

  function normalizeOptionalWebsite(value) {
    return window.DEDICALIVRES_URLS.normalizeOptional(value);
  }

  function isValidUrl(value) {
    return window.DEDICALIVRES_URLS.isValid(value);
  }

  function inferAuthorProfileUrlType(value) {
    try {
      const host = new URL(value).hostname.toLowerCase();

      if (host.includes("instagram.com")) return "instagram";
      if (host.includes("facebook.com") || host.includes("fb.me")) return "facebook";
      if (host.includes("linktr.ee") || host.includes("linktree")) return "linktree";
      return "site_officiel";
    } catch {
      return "autre";
    }
  }

  function slugifyAuthorIdentity(value) {
    return cleanText(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 90);
  }

  function getR2StorageKey(url) {
    try {
      const parsed = new URL(url);
      return decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    } catch {
      return "";
    }
  }

  function createClientUuid() {
    if (window.crypto?.randomUUID) {
      return window.crypto.randomUUID();
    }

    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (char) => {
      const random = window.crypto?.getRandomValues
        ? window.crypto.getRandomValues(new Uint8Array(1))[0]
        : Math.floor(Math.random() * 256);

      return (Number(char) ^ (random & (15 >> (Number(char) / 4)))).toString(16);
    });
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function escapeHtml(value) {
    return (value || "")
      .toString()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#096;");
  }
})();
