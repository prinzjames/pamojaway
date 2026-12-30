async function formatLocationName(value) {
  if (!value) return "Kasarani, Nairobi";
  const str = String(value).trim();
  const coordMatch = str.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!coordMatch) return str;
  const lat = Number(coordMatch[1]);
  const lon = Number(coordMatch[2]);
  const cacheKey = "pamojaway_geo_" + lat.toFixed(2) + "_" + lon.toFixed(2);
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {}
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {
      headers: { "Accept": "application/json" }
    });
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const place = addr.suburb || addr.neighbourhood || addr.quarter || addr.town || addr.city || addr.county || "";
      const region = addr.city || addr.state || addr.county || "Nairobi";
      const label = place && place !== region ? `${place}, ${region}` : (place || region || "Kasarani, Nairobi");
      try { localStorage.setItem(cacheKey, label); } catch {}
      return label;
    }
  } catch {}
  return "Kasarani, Nairobi";
}

(() => {
  const STORAGE_KEYS = {
    reviews: "pamojaway_dashboard_reviews_v1",
    saved: "pamojaway_dashboard_saved_v1",
    location: "pamojaway_live_location_v1",
    memberPhoto: "pamojaway_member_photo_v1",
    memberName: "pamojaway_member_name_v1",
    activeTab: "pamojaway_dashboard_tab_v1"
  };

  const DEFAULT_LIVE_AREA = "Kasarani, Nairobi";

  const DEFAULT_REVIEWS = [
    {
      id: "rev-101",
      target: "Kasarani Auto & Diagnostics",
      service: "Mechanic",
      rating: 5,
      comment: "Clear diagnosis, fair price, and finished ahead of schedule.",
      createdAt: "2026-11-28T10:15:00Z",
      edited: false
    },
    {
      id: "rev-102",
      target: "Kasarani Home & Office Cleaning",
      service: "Cleaner",
      rating: 4,
      comment: "Thorough cleaning and reliable timing. Very helpful team.",
      createdAt: "2026-11-20T15:40:00Z",
      edited: true
    }
  ];

  const DEFAULT_SAVED = [
    { id: "save-1", name: "Kasarani Auto & Diagnostics", category: "Mechanic", area: DEFAULT_LIVE_AREA },
    { id: "save-2", name: "Community Cereal & Groceries", category: "Cereal shop", area: DEFAULT_LIVE_AREA }
  ];

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors
    }
  }

  function safeRemoveStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }

  let reviews = loadJson(STORAGE_KEYS.reviews, DEFAULT_REVIEWS);
  let savedPlaces = loadJson(STORAGE_KEYS.saved, DEFAULT_SAVED);
  let liveArea = localStorage.getItem(STORAGE_KEYS.location) || DEFAULT_LIVE_AREA;
  let activeTab = localStorage.getItem(STORAGE_KEYS.activeTab) || "reviews";
  let editingId = null;
  let pendingDeleteId = null;

  function formatStars(rating) {
    const n = Math.max(1, Math.min(5, Number(rating) || 5));
    return "★".repeat(n) + "☆".repeat(5 - n);
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "Recently";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInitials(name) {
    const parts = String(name || "PW").trim().split(/\s+/);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "PW";
  }

  function isValidImageSrc(src) {
    if (!src) return false;
    const trimmed = String(src).trim();
    if (!trimmed) return false;
    if (/^\s*javascript:/i.test(trimmed)) return false;
    if (
      trimmed === window.location.href ||
      trimmed === `${window.location.origin}/` ||
      trimmed.endsWith("/#home")
    ) {
      return false;
    }
    return (
      /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed) ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("/")
    );
  }

  function findAccountPhotoInDom() {
    const candidates = [
      document.getElementById("profile-avatar"),
      ...Array.from(document.querySelectorAll("#account-member img, #account-dialog img"))
    ].filter(Boolean);

    for (const img of candidates) {
      const attrSrc = img.getAttribute("src") || "";
      const propSrc = img.currentSrc || img.src || "";
      for (const candidate of [attrSrc, propSrc]) {
        if (isValidImageSrc(candidate)) {
          return candidate.trim();
        }
      }
    }
    return "";
  }

  function getActiveAccountInfo() {
    const memberPanel = document.getElementById("account-member");
    const domName = document.getElementById("profile-name")?.textContent?.trim() || "";
    const domPhoto = findAccountPhotoInDom();

    const storedName = localStorage.getItem(STORAGE_KEYS.memberName) || "";
    const storedPhoto = localStorage.getItem(STORAGE_KEYS.memberPhoto) || "";

    let scannedName = "";
    let scannedPhoto = "";
    let scannedSignedIn = false;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || "";
      if (Object.values(STORAGE_KEYS).includes(k)) continue;
      if (!/pamojaway|user|session|auth|account|profile/i.test(k)) continue;
      try {
        const val = JSON.parse(localStorage.getItem(k) || "null");
        if (val && typeof val === "object") {
          const cName =
            val.name ||
            val.displayName ||
            val.user?.name ||
            val.user?.displayName ||
            val.activeUser?.name ||
            val.member?.name ||
            "";
          const cPhoto =
            val.photo ||
            val.avatar ||
            val.picture ||
            val.photoURL ||
            val.image ||
            val.user?.photo ||
            val.user?.avatar ||
            val.user?.picture ||
            val.activeUser?.photo ||
            val.activeUser?.avatar ||
            "";
          if (cName || cPhoto || val.email || val.signedIn || val.loggedIn) {
            scannedSignedIn = true;
            if (!scannedName && typeof cName === "string" && cName.trim()) {
              scannedName = cName.trim();
            }
            if (!scannedPhoto && typeof cPhoto === "string" && isValidImageSrc(cPhoto)) {
              scannedPhoto = cPhoto.trim();
            }
          }
        }
      } catch {
        // Ignore non-JSON values
      }
    }

    const isMemberVisible = Boolean(memberPanel && !memberPanel.hidden);
    const signedIn = Boolean(isMemberVisible || domName || storedName || scannedSignedIn);

    const resolvedName = (domName || storedName || scannedName || "Community Member").trim();
    if (signedIn && resolvedName && resolvedName !== "Community Member") {
      safeSetStorage(STORAGE_KEYS.memberName, resolvedName);
    }

    const resolvedPhoto = domPhoto || storedPhoto || scannedPhoto || "";
    if (signedIn && resolvedPhoto && isValidImageSrc(resolvedPhoto)) {
      safeSetStorage(STORAGE_KEYS.memberPhoto, resolvedPhoto);
    }

    return {
      signedIn,
      name: resolvedName,
      avatarSrc: signedIn && isValidImageSrc(resolvedPhoto) ? resolvedPhoto : ""
    };
  }

  function readImageFileAsDataUrl(file, callback) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 160;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          callback(canvas.toDataURL("image/jpeg", 0.85));
        } else {
          callback(String(reader.result || ""));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  function openAccountModal(mode = "login") {
    const dialog = document.getElementById("account-dialog");
    if (mode === "signup") {
      document.getElementById("signup-tab")?.click();
    } else {
      document.getElementById("login-tab")?.click();
    }
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
    }
  }

  function openReviewComposer(e) {
    const { signedIn } = getActiveAccountInfo();
    if (!signedIn) {
      if (e) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      openAccountModal("login");
      return;
    }

    if (window.PamojaRouter) {
      window.PamojaRouter.go("reviews");
    } else if (window.location.hash !== "#/reviews") {
      window.location.hash = "#/reviews";
    }

    const form = document.getElementById("review-form");
    if (form) {
      form.hidden = false;
      setTimeout(() => form.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
      const firstInput = form.querySelector('input[name="provider"]');
      if (firstInput) {
        setTimeout(() => firstInput.focus(), 200);
      }
    }
  }

  function applyLiveLocationLabel(areaText) {
    const clean = String(areaText || DEFAULT_LIVE_AREA).trim() || DEFAULT_LIVE_AREA;
    liveArea = clean;
    safeSetStorage(STORAGE_KEYS.location, clean);

    const locLabel = document.getElementById("location-label");
    if (locLabel) locLabel.textContent = `Live area: ${clean}`;

    const dashBadge = document.getElementById("dash-area-badge");
    if (dashBadge) dashBadge.textContent = clean;

    const areaInput = document.getElementById("dash-area-input");
    if (areaInput && document.activeElement !== areaInput) areaInput.value = clean;
  }

  async function detectLiveLocation() {
    applyLiveLocationLabel(liveArea);
    if (!("geolocation" in navigator)) return;

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`,
            { headers: { Accept: "application/json" } }
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data?.address || {};
            const town = addr.suburb || addr.neighbourhood || addr.city_district || addr.town || addr.city || "";
            const countyOrCity = addr.city || addr.county || addr.state || "";
            const formatted = [town, countyOrCity].filter(Boolean).join(", ");
            if (formatted) {
              applyLiveLocationLabel(formatted);
              return;
            }
          }
        } catch {
          // Keep current live area if reverse geocoding is blocked
        }
        applyLiveLocationLabel(`${latitude.toFixed(2)}, ${longitude.toFixed(2)}`);
      },
      () => {
        applyLiveLocationLabel(liveArea || DEFAULT_LIVE_AREA);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }

  function syncProfileAndDashboard() {
    const { signedIn, name, avatarSrc } = getActiveAccountInfo();
    const initials = getInitials(name);
    const hasPhoto = Boolean(signedIn && avatarSrc);
    const dashboardSection = document.getElementById("dashboard");
    if (dashboardSection) dashboardSection.hidden = !signedIn;

    const openProfileBtn = document.getElementById("open-profile");
    const mobileProfileBtn = document.getElementById("mobile-profile");

    if (openProfileBtn) {
      if (hasPhoto) {
        const currentImg = openProfileBtn.querySelector("img");
        if (!currentImg || currentImg.getAttribute("src") !== avatarSrc) {
          openProfileBtn.className = "profile-trigger is-photo-only";
          openProfileBtn.innerHTML = `<img src="${escapeHtml(avatarSrc)}" alt="" />`;
        }
        openProfileBtn.setAttribute("aria-label", "Go to your dashboard");
      } else if (signedIn) {
        openProfileBtn.className = "profile-trigger";
        if (openProfileBtn.textContent !== name) openProfileBtn.textContent = name;
        openProfileBtn.setAttribute("aria-label", "Go to your dashboard");
      } else {
        openProfileBtn.className = "profile-trigger";
        if (openProfileBtn.textContent !== "Profile") openProfileBtn.textContent = "Profile";
        openProfileBtn.setAttribute("aria-label", "Profile — Sign in or create account");
      }
    }

    if (mobileProfileBtn) {
      if (hasPhoto) {
        const currentMobileImg = mobileProfileBtn.querySelector("img");
        if (!currentMobileImg || currentMobileImg.getAttribute("src") !== avatarSrc) {
          mobileProfileBtn.className = "mobile-nav-item is-photo-only";
          mobileProfileBtn.innerHTML = `<img src="${escapeHtml(avatarSrc)}" alt="" />`;
        }
        mobileProfileBtn.setAttribute("aria-label", "Go to your dashboard");
      } else {
        if (mobileProfileBtn.className !== "mobile-nav-item" || mobileProfileBtn.querySelector("img")) {
          mobileProfileBtn.className = "mobile-nav-item";
          mobileProfileBtn.innerHTML = `<span aria-hidden="true"><svg class="lucide" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>Profile`;
        }
        mobileProfileBtn.setAttribute("aria-label", "Profile");
      }
    }

    const dashName = document.getElementById("dash-user-name");
    const dashImg = document.getElementById("dash-avatar-img");
    const dashInit = document.getElementById("dash-avatar-initials");

    if (dashName && dashName.textContent !== name) {
      dashName.textContent = name;
    }

    if (dashImg) {
      if (hasPhoto) {
        if (dashImg.getAttribute("src") !== avatarSrc) {
          dashImg.src = avatarSrc;
        }
        dashImg.hidden = false;
        if (dashInit) dashInit.hidden = true;
      } else {
        dashImg.hidden = true;
        dashImg.removeAttribute("src");
        if (dashInit) {
          dashInit.textContent = initials;
          dashInit.hidden = false;
        }
      }
    }

    const profileImg = document.getElementById("profile-avatar");
    const profileInit = document.getElementById("profile-avatar-initials");
    const removeBtn = document.getElementById("profile-photo-remove");

    if (profileInit) profileInit.textContent = initials;
    if (profileImg) {
      if (hasPhoto) {
        if (profileImg.getAttribute("src") !== avatarSrc) {
          profileImg.src = avatarSrc;
        }
        profileImg.hidden = false;
        if (profileInit) profileInit.hidden = true;
        if (removeBtn) removeBtn.hidden = false;
      } else {
        profileImg.hidden = true;
        profileImg.removeAttribute("src");
        if (profileInit) profileInit.hidden = false;
        if (removeBtn) removeBtn.hidden = true;
      }
    }
  }

  function handleProfileClick(e) {
    const { signedIn } = getActiveAccountInfo();
    e.preventDefault();
    e.stopImmediatePropagation();
    if (signedIn) {
      if (window.PamojaRouter) { window.PamojaRouter.go("dashboard"); } else { window.location.hash = "#/dashboard"; }
    } else {
      openAccountModal("login");
    }
  }

  function renderStats() {
    const countEl = document.getElementById("stat-review-count");
    const avgEl = document.getElementById("stat-avg-rating");
    const savedEl = document.getElementById("stat-saved-count");
    const editedEl = document.getElementById("stat-edited-count");

    if (countEl) countEl.textContent = String(reviews.length);
    if (avgEl) {
      if (!reviews.length) {
        avgEl.textContent = "0.0 ★";
      } else {
        const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
        avgEl.textContent = `${(sum / reviews.length).toFixed(1)} ★`;
      }
    }
    if (savedEl) savedEl.textContent = String(savedPlaces.length);
    if (editedEl) {
      editedEl.textContent = String(reviews.filter((r) => Boolean(r.edited)).length);
    }
  }

  function getFilteredAndSortedReviews() {
    const filterVal = document.getElementById("dash-rating-filter")?.value || "all";
    const sortVal = document.getElementById("dash-sort-select")?.value || "newest";

    let list = reviews.filter((rev) => {
      const rating = Number(rev.rating) || 0;
      if (filterVal === "5") return rating === 5;
      if (filterVal === "4") return rating === 4;
      if (filterVal === "low") return rating <= 3;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortVal === "oldest") return new Date(a.createdAt) - new Date(b.createdAt);
      if (sortVal === "highest") return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      if (sortVal === "lowest") return (Number(a.rating) || 0) - (Number(b.rating) || 0);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return list;
  }

  function renderMyReviews() {
    const listEl = document.getElementById("my-reviews-list");
    const emptyEl = document.getElementById("my-reviews-empty");
    if (!listEl) return;

    const items = getFilteredAndSortedReviews();
    if (!items.length) {
      listEl.innerHTML = "";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;

    listEl.innerHTML = items
      .map((rev) => {
        const isEditing = editingId === rev.id;
        const isConfirmingDelete = pendingDeleteId === rev.id;

        return `
          <article class="my-review-card" data-review-id="${escapeHtml(rev.id)}">
            <div>
              <div class="my-review-head">
                <div>
                  <h4 class="my-review-place">${escapeHtml(rev.target)}</h4>
                  <div class="my-review-meta">
                    ${rev.service ? `<span>${escapeHtml(rev.service)}</span><span>·</span>` : ""}
                    <span>${formatDate(rev.createdAt)}</span>
                    ${rev.edited ? `<span class="edited-pill">Edited</span>` : ""}
                  </div>
                </div>
                <span class="review-stars" aria-label="${escapeHtml(rev.rating)} out of 5 stars">
                  ${formatStars(rev.rating)} (${escapeHtml(rev.rating)}/5)
                </span>
              </div>

              ${
                isEditing
                  ? `
                    <form class="inline-edit-box" data-edit-form="${escapeHtml(rev.id)}">
                      <label>
                        Worker or business name
                        <input type="text" name="target" value="${escapeHtml(rev.target)}" required />
                      </label>
                      <label>
                        Kind of work
                        <input type="text" name="service" value="${escapeHtml(rev.service || "")}" />
                      </label>
                      <label>
                        Rating
                        <select name="rating">
                          ${[5, 4, 3, 2, 1]
                            .map((n) => `<option value="${n}" ${Number(rev.rating) === n ? "selected" : ""}>${n} Star${n > 1 ? "s" : ""}</option>`)
                            .join("")}
                        </select>
                      </label>
                      <label>
                        Your review
                        <textarea name="comment" rows="3" required>${escapeHtml(rev.comment)}</textarea>
                      </label>
                      <div class="inline-edit-actions">
                        <button type="button" class="secondary-button" data-cancel-edit="${escapeHtml(rev.id)}">Cancel</button>
                        <button type="submit" class="primary-button">Save changes</button>
                      </div>
                    </form>
                  `
                  : `<p class="my-review-comment">${escapeHtml(rev.comment)}</p>`
              }
            </div>

            ${
              isEditing
                ? ""
                : `
                  <div class="my-review-actions">
                    <button type="button" class="btn-edit" data-start-edit="${escapeHtml(rev.id)}">Edit</button>
                    ${
                      isConfirmingDelete
                        ? `
                          <button type="button" class="btn-confirm-delete" data-confirm-delete="${escapeHtml(rev.id)}">Confirm delete</button>
                          <button type="button" class="secondary-button" data-cancel-delete="${escapeHtml(rev.id)}">Keep</button>
                        `
                        : `<button type="button" class="btn-delete" data-start-delete="${escapeHtml(rev.id)}">Delete</button>`
                    }
                  </div>
                `
            }
          </article>
        `;
      })
      .join("");
  }

  function renderSavedPlaces() {
    const container = document.getElementById("saved-places-list");
    if (!container) return;

    if (!savedPlaces.length) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column:1 / -1;">
          <strong>No saved places yet</strong>
          <span>Bookmark local spots or services to keep them handy here.</span>
        </div>
      `;
      return;
    }

    container.innerHTML = savedPlaces
      .map(
        (item) => `
          <div class="place-card">
            <div class="place-symbol" aria-hidden="true"><svg class="lucide" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg></div>
            <div class="place-info">
              <h3>${escapeHtml(item.name)}</h3>
              <p>${escapeHtml(item.category)} · ${escapeHtml(item.area)}</p>
            </div>
            <button type="button" class="btn-delete" data-remove-saved="${escapeHtml(item.id)}">Remove</button>
          </div>
        `
      )
      .join("");
  }

  function switchTab(tabName) {
    activeTab = tabName || "reviews";
    safeSetStorage(STORAGE_KEYS.activeTab, activeTab);

    document.querySelectorAll(".dashboard-tab").forEach((tab) => {
      const selected = tab.dataset.dashTab === activeTab;
      tab.setAttribute("aria-selected", String(selected));
    });

    document.querySelectorAll(".dashboard-panel").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${activeTab}`;
    });

    const controls = document.getElementById("dash-review-controls");
    if (controls) controls.hidden = activeTab !== "reviews";

    if (activeTab === "reviews") renderMyReviews();
    if (activeTab === "saved") renderSavedPlaces();
  }

  document.getElementById("open-profile")?.addEventListener("click", handleProfileClick, true);
  document.getElementById("mobile-profile")?.addEventListener("click", handleProfileClick, true);

  document.getElementById("dash-open-account-btn")?.addEventListener("click", () => {
    openAccountModal("login");
  });

  document.getElementById("dash-new-review-btn")?.addEventListener("click", openReviewComposer, true);
  document.getElementById("location-button")?.addEventListener("click", detectLiveLocation);

  document.getElementById("profile-photo")?.addEventListener("change", (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    readImageFileAsDataUrl(file, (dataUrl) => {
      if (dataUrl && isValidImageSrc(dataUrl)) {
        safeSetStorage(STORAGE_KEYS.memberPhoto, dataUrl);
        const profileImg = document.getElementById("profile-avatar");
        if (profileImg) profileImg.src = dataUrl;
        syncProfileAndDashboard();
      }
    });
  });

  document.getElementById("profile-photo-remove")?.addEventListener("click", () => {
    safeRemoveStorage(STORAGE_KEYS.memberPhoto);
    const photoInput = document.getElementById("profile-photo");
    if (photoInput) photoInput.value = "";
    const profileImg = document.getElementById("profile-avatar");
    if (profileImg) {
      profileImg.hidden = true;
      profileImg.removeAttribute("src");
    }
    syncProfileAndDashboard();
  });

  document.getElementById("profile-form")?.addEventListener("submit", () => {
    const nameInput = document.querySelector('#profile-form [name="name"]');
    if (nameInput?.value?.trim()) {
      safeSetStorage(STORAGE_KEYS.memberName, nameInput.value.trim());
    }
    const file = document.getElementById("profile-photo")?.files?.[0];
    if (file) {
      readImageFileAsDataUrl(file, (dataUrl) => {
        if (dataUrl && isValidImageSrc(dataUrl)) {
          safeSetStorage(STORAGE_KEYS.memberPhoto, dataUrl);
        }
        setTimeout(syncProfileAndDashboard, 100);
      });
    } else {
      setTimeout(syncProfileAndDashboard, 100);
    }
  });

  document.getElementById("sign-out")?.addEventListener("click", () => {
    if (document.body.dataset.view === "dashboard" && window.PamojaRouter) {
      setTimeout(() => window.PamojaRouter.go("home"), 120);
    }
    safeRemoveStorage(STORAGE_KEYS.memberPhoto);
    safeRemoveStorage(STORAGE_KEYS.memberName);
    setTimeout(syncProfileAndDashboard, 100);
  });

  document.getElementById("my-reviews-list")?.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-start-edit]");
    if (editBtn) {
      editingId = editBtn.dataset.startEdit;
      pendingDeleteId = null;
      renderMyReviews();
      return;
    }

    const cancelEditBtn = e.target.closest("[data-cancel-edit]");
    if (cancelEditBtn) {
      editingId = null;
      renderMyReviews();
      return;
    }

    const delBtn = e.target.closest("[data-start-delete]");
    if (delBtn) {
      pendingDeleteId = delBtn.dataset.startDelete;
      editingId = null;
      renderMyReviews();
      return;
    }

    const cancelDelBtn = e.target.closest("[data-cancel-delete]");
    if (cancelDelBtn) {
      pendingDeleteId = null;
      renderMyReviews();
      return;
    }

    const confirmDelBtn = e.target.closest("[data-confirm-delete]");
    if (confirmDelBtn) {
      reviews = reviews.filter((r) => r.id !== confirmDelBtn.dataset.confirmDelete);
      pendingDeleteId = null;
      saveJson(STORAGE_KEYS.reviews, reviews);
      renderStats();
      renderMyReviews();
    }
  });

  document.getElementById("my-reviews-list")?.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-edit-form]");
    if (!form) return;
    e.preventDefault();

    const id = form.dataset.editForm;
    const targetVal = form.elements.target.value.trim();
    const serviceVal = form.elements.service.value.trim();
    const ratingVal = Number(form.elements.rating.value) || 5;
    const commentVal = form.elements.comment.value.trim();
    if (!targetVal || !commentVal) return;

    reviews = reviews.map((r) =>
      r.id === id
        ? { ...r, target: targetVal, service: serviceVal, rating: ratingVal, comment: commentVal, edited: true }
        : r
    );
    editingId = null;
    saveJson(STORAGE_KEYS.reviews, reviews);
    renderStats();
    renderMyReviews();
  });

  document.getElementById("saved-places-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-saved]");
    if (!btn) return;
    savedPlaces = savedPlaces.filter((s) => s.id !== btn.dataset.removeSaved);
    saveJson(STORAGE_KEYS.saved, savedPlaces);
    renderStats();
    renderSavedPlaces();
  });

  document.getElementById("dash-area-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const areaInput = document.getElementById("dash-area-input");
    const fb = document.getElementById("dash-area-feedback");
    applyLiveLocationLabel(areaInput?.value?.trim() || DEFAULT_LIVE_AREA);
    if (fb) {
      fb.textContent = "Area saved.";
      setTimeout(() => {
        fb.textContent = "";
      }, 2000);
    }
  });

  document.querySelectorAll(".dashboard-tab").forEach((tab) => {
    tab.addEventListener("click", (e) => {
      e.preventDefault();
      switchTab(tab.dataset.dashTab);
    });
  });

  document.getElementById("dash-rating-filter")?.addEventListener("change", renderMyReviews);
  document.getElementById("dash-sort-select")?.addEventListener("change", renderMyReviews);

  document.getElementById("review-form")?.addEventListener("submit", () => {
    setTimeout(() => {
      const provider = document.querySelector('#review-form [name="provider"]')?.value?.trim();
      const service = document.querySelector('#review-form [name="service"]')?.value?.trim();
      const comment = document.querySelector('#review-form [name="comment"]')?.value?.trim();
      const selectedStar = document.querySelector('#review-form .star-buttons button[aria-pressed="true"]');
      const rating = Number(selectedStar?.dataset?.rating) || 5;
      if (provider && comment) {
        reviews.unshift({
          id: `rev-${Date.now()}`,
          target: provider,
          service,
          rating,
          comment,
          createdAt: new Date().toISOString(),
          edited: false
        });
        saveJson(STORAGE_KEYS.reviews, reviews);
        renderStats();
        renderMyReviews();
      }
    }, 150);
  });

  setInterval(() => {
    syncProfileAndDashboard();
  }, 300);
  window.addEventListener("storage", syncProfileAndDashboard);

  detectLiveLocation();
  syncProfileAndDashboard();
  renderStats();
  switchTab(activeTab);
})();

/* =========================================================
   Built-in Multi-View Router & Avatar Fallback
   (Lives inside dashboard.js so no extra static route is needed)
   ========================================================= */
(() => {
  "use strict";

  const ROUTE_TITLES = {
    home: "PamojaWay — Together, we share a path",
    explore: "Explore local services — PamojaWay",
    work: "Find work — PamojaWay",
    reviews: "Community reviews — PamojaWay",
    help: "Help & guidance — PamojaWay",
    dashboard: "Your dashboard — PamojaWay",
  };

  function makeFallbackAvatar(name) {
    const initial = ((name || "P").trim().charAt(0).toUpperCase() || "P").replace(/[^A-Z0-9]/g, "P");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#126b50"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" fill="#ffffff">${initial}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function attachAvatarFallback(img) {
    if (!img || img.dataset.fallbackWired === "1") return;
    img.dataset.fallbackWired = "1";
    img.setAttribute("referrerpolicy", "no-referrer");
    img.addEventListener("error", () => {
      if (img.dataset.fallbackApplied === "1") return;
      img.dataset.fallbackApplied = "1";
      const nameEl = document.getElementById("profile-name");
      img.src = makeFallbackAvatar(nameEl?.textContent || img.alt || "P");
    });
  }

  // Watch for profile avatar or header avatar failures (e.g. blocked Google photo URLs)
  function wireAvatars() {
    attachAvatarFallback(document.getElementById("profile-avatar"));
    document.querySelectorAll("#open-profile img, #mobile-profile img").forEach(attachAvatarFallback);
  }
  wireAvatars();
  // avatarObserver disabled to prevent profile flicker
  

  function resolveHash(rawHash) {
    const clean = (rawHash || "")
      .replace(/^#\/?/, "")
      .split("?")[0]
      .trim()
      .toLowerCase();

    if (!clean || clean === "home") return { view: "home", scrollTarget: null };
    if (clean === "explore") return { view: "explore", scrollTarget: null };
    if (clean === "nearby" || clean === "map") return { view: "explore", scrollTarget: "nearby" };
    if (clean === "work") return { view: "work", scrollTarget: null };
    if (clean === "reviews") return { view: "reviews", scrollTarget: null };
    if (clean === "guidance" || clean === "help") return { view: "help", scrollTarget: null };
    if (clean === "dashboard") return { view: "dashboard", scrollTarget: null };
    return { view: "home", scrollTarget: null };
  }

  function isSignedIn() {
    const dash = document.getElementById("dashboard");
    return Boolean(dash && !dash.hidden);
  }

  function syncActiveNav(view, scrollTarget) {
    document.querySelectorAll(".main-nav a, .mobile-nav a").forEach((link) => {
      const href = link.getAttribute("href") || "";
      const mapped = resolveHash(href);
      const isActive =
        (scrollTarget === "nearby" && mapped.scrollTarget === "nearby") ||
        (scrollTarget !== "nearby" && mapped.view === view && mapped.scrollTarget !== "nearby");

      link.classList.toggle("is-current", isActive);
      if (isActive) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function setView(view, options = {}) {
    const { updateHash = true, scrollTarget = null } = options;

    if (view === "dashboard" && !isSignedIn()) {
      setView("home", { updateHash: true });
      const openBtn = document.getElementById("open-profile");
      if (openBtn) openBtn.click();
      return;
    }

    document.body.dataset.view = view;
    if (ROUTE_TITLES[view]) document.title = ROUTE_TITLES[view];
    syncActiveNav(view, scrollTarget);

    const targetHash = scrollTarget === "nearby" ? "#/nearby" : `#/${view}`;
    if (updateHash && window.location.hash !== targetHash) {
      history.pushState(null, "", targetHash);
    }

    if (scrollTarget) {
      setTimeout(() => {
        const el = document.getElementById(scrollTarget);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // Intercept internal hash navigation links
  document.addEventListener("click", (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href === "#") return;

    const { view, scrollTarget } = resolveHash(href);
    e.preventDefault();
    setView(view, { updateHash: true, scrollTarget });
  });

  // Switch to Explore view when submitting a search from the Hero search bar (Enter OR button click)
  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "search-form") {
      setTimeout(() => {
        setView("explore", { updateHash: true, scrollTarget: "nearby" });
      }, 60);
    }
  });

  // Browser Back / Forward support
  window.addEventListener("hashchange", () => {
    const { view, scrollTarget } = resolveHash(window.location.hash);
    setView(view, { updateHash: false, scrollTarget });
  });

  window.PamojaRouter = {
    go(view, scrollTarget = null) {
      setView(view, { updateHash: true, scrollTarget });
    },
    current() {
      return document.body.dataset.view || "home";
    },
  };

  // Run initial view selection after auth state syncs
  const initial = resolveHash(window.location.hash);
  setTimeout(() => {
    setView(initial.view, { updateHash: false, scrollTarget: initial.scrollTarget });
  }, 50);
})();
