(() => {
  const STORAGE_KEYS = {
    reviews: "pamojaway_dashboard_reviews_v1",
    saved: "pamojaway_dashboard_saved_v1",
    meta: "pamojaway_dashboard_meta_v1"
  };

  const DEFAULT_REVIEWS = [
    {
      id: "rev-101",
      target: "Kilimani Auto & Diagnostics",
      service: "Mechanic",
      rating: 5,
      comment: "Clear diagnosis, fair price, and finished ahead of schedule.",
      createdAt: "2026-11-28T10:15:00Z",
      edited: false
    },
    {
      id: "rev-102",
      target: "Kilimani Home & Office Cleaning",
      service: "Cleaner",
      rating: 4,
      comment: "Thorough cleaning and reliable timing. Very helpful team.",
      createdAt: "2026-11-20T15:40:00Z",
      edited: true
    }
  ];

  const DEFAULT_SAVED = [
    { id: "save-1", name: "Kilimani Auto & Diagnostics", category: "Mechanic", area: "Kilimani, Nairobi" },
    { id: "save-2", name: "Community Cereal & Groceries", category: "Cereal shop", area: "Kilimani, Nairobi" }
  ];

  const DEFAULT_META = {
    area: "Kilimani, Nairobi"
  };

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
      // Ignore storage errors
    }
  }

  let reviews = loadJson(STORAGE_KEYS.reviews, DEFAULT_REVIEWS);
  let savedPlaces = loadJson(STORAGE_KEYS.saved, DEFAULT_SAVED);
  let meta = { ...DEFAULT_META, ...loadJson(STORAGE_KEYS.meta, DEFAULT_META) };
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
      .replace(/"/g, "&quot;");
  }

  function getInitials(name) {
    const parts = String(name || "PW").trim().split(/\s+/);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "PW";
  }

  function isUserSignedIn() {
    const memberPanel = document.getElementById("account-member");
    const nameText = document.getElementById("profile-name")?.textContent?.trim();
    return Boolean(memberPanel && !memberPanel.hidden && nameText);
  }

  function syncProfileAndDashboard() {
    const signedIn = isUserSignedIn();
    const profileNameText = document.getElementById("profile-name")?.textContent?.trim() || "Community Member";
    const profileAvatarSrc = document.getElementById("profile-avatar")?.getAttribute("src")?.trim() || "";
    const initials = getInitials(profileNameText);

    // Header single profile button:
    // Signed in -> shows profile picture (or initials) and goes to #dashboard
    // Signed out -> shows profile name ("Profile") and opens sign-in/create account modal
    const openProfileBtn = document.getElementById("open-profile");
    const headerAvatar = document.getElementById("header-profile-avatar");
    const headerLabel = document.getElementById("header-profile-label");
    const mobileProfileBtn = document.getElementById("mobile-profile");

    if (openProfileBtn) {
      openProfileBtn.classList.toggle("is-signed-in", signedIn);
      openProfileBtn.setAttribute(
        "aria-label",
        signedIn ? `Open dashboard for ${profileNameText}` : "Profile — Sign in or create account"
      );
    }

    if (headerAvatar) {
      if (signedIn && profileAvatarSrc) {
        headerAvatar.src = profileAvatarSrc;
        headerAvatar.hidden = false;
      } else {
        headerAvatar.removeAttribute("src");
        headerAvatar.hidden = true;
      }
    }

    if (headerLabel) {
      headerLabel.textContent = signedIn ? (profileAvatarSrc ? "Dashboard" : initials) : "Profile";
    }

    if (mobileProfileBtn) {
      if (signedIn && profileAvatarSrc) {
        mobileProfileBtn.innerHTML = `<img class="nav-avatar" style="width:20px;height:20px;" src="${escapeHtml(profileAvatarSrc)}" alt="Profile" /><span>Dashboard</span>`;
      } else if (signedIn) {
        mobileProfileBtn.innerHTML = `<span class="nav-avatar-fallback" style="width:20px;height:20px;font-size:10px;">${escapeHtml(initials)}</span><span>Dashboard</span>`;
      } else {
        mobileProfileBtn.innerHTML = `<span aria-hidden="true">☻</span><span>Profile</span>`;
      }
    }

    // Dashboard banner identity
    const dashName = document.getElementById("dash-user-name");
    const dashArea = document.getElementById("dash-area-badge");
    const dashImg = document.getElementById("dash-avatar-img");
    const dashInit = document.getElementById("dash-avatar-initials");
    const areaInput = document.getElementById("dash-area-input");

    if (dashName) dashName.textContent = profileNameText;
    if (dashArea) dashArea.textContent = meta.area || DEFAULT_META.area;
    if (areaInput && document.activeElement !== areaInput) areaInput.value = meta.area || DEFAULT_META.area;

    if (dashInit) {
      dashInit.textContent = initials;
      dashInit.hidden = Boolean(profileAvatarSrc);
    }
    if (dashImg) {
      if (profileAvatarSrc) {
        dashImg.src = profileAvatarSrc;
        dashImg.hidden = false;
      } else {
        dashImg.removeAttribute("src");
        dashImg.hidden = true;
      }
    }
  }

  function handleProfileTriggerClick(e) {
    if (isUserSignedIn()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.getElementById("dashboard")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // When not signed in, let app.js open #account-dialog (Sign in / Create account)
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
            <div class="place-symbol" aria-hidden="true">❖</div>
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
    document.querySelectorAll(".dashboard-tab").forEach((tab) => {
      const selected = tab.dataset.dashTab === tabName;
      tab.setAttribute("aria-selected", String(selected));
    });

    document.querySelectorAll(".dashboard-panel").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });

    const controls = document.getElementById("dash-review-controls");
    if (controls) controls.hidden = tabName !== "reviews";
  }

  // Capture phase so signed-in users go straight to #dashboard while signed-out users open sign-in/create account
  document.getElementById("open-profile")?.addEventListener("click", handleProfileTriggerClick, true);
  document.getElementById("mobile-profile")?.addEventListener("click", handleProfileTriggerClick, true);

  // Account settings link inside dashboard always opens the account dialog
  document.getElementById("dash-open-account-btn")?.addEventListener("click", () => {
    const dialog = document.getElementById("account-dialog");
    if (dialog && typeof dialog.showModal === "function") {
      dialog.showModal();
    }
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
    meta.area = areaInput.value.trim() || DEFAULT_META.area;
    saveJson(STORAGE_KEYS.meta, meta);
    syncProfileAndDashboard();
    if (fb) {
      fb.textContent = "Area saved.";
      setTimeout(() => {
        fb.textContent = "";
      }, 2000);
    }
  });

  document.querySelectorAll(".dashboard-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.dashTab));
  });
  document.getElementById("dash-rating-filter")?.addEventListener("change", renderMyReviews);
  document.getElementById("dash-sort-select")?.addEventListener("change", renderMyReviews);

  document.getElementById("dash-new-review-btn")?.addEventListener("click", () => {
    const form = document.getElementById("review-form");
    if (form) {
      form.hidden = false;
      form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });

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

  const accountSection = document.getElementById("account-dialog");
  if (accountSection) {
    new MutationObserver(syncProfileAndDashboard).observe(accountSection, {
      attributes: true,
      childList: true,
      subtree: true
    });
  }

  syncProfileAndDashboard();
  renderStats();
  renderMyReviews();
  renderSavedPlaces();
})();