(function () {
  const MOBILE_BP_QUERY = "(max-width: 900px)";

  function isMobileViewport() {
    return window.matchMedia(MOBILE_BP_QUERY).matches;
  }

  function hasAnyModalOpen() {
    const selectors = [
      "#vocab-zoom-modal:not(.hidden)",
      "#exit-confirm-modal:not(.hidden)",
      "#module-transition-modal:not(.hidden)",
      "#module-length-modal:not(.hidden)",
      "#reset-history-modal:not(.hidden)",
      "#auth-modal-overlay.open"
    ];
    return selectors.some(sel => Boolean(document.querySelector(sel)));
  }

  let lastLockedState = null;

  function syncBodyScrollLock() {
    const locked = hasAnyModalOpen();
    if (locked === lastLockedState) return;
    lastLockedState = locked;

    if (locked) {
      document.body.classList.add("mobile-modal-open");
      document.body.style.overflow = "hidden";
    } else {
      document.body.classList.remove("mobile-modal-open");
      document.body.style.overflow = "";
    }
  }

  function ensureWorkspaceTopbar() {
    let topbar = document.getElementById("workspace-topbar");
    if (topbar) return topbar;

    const main = document.querySelector("#menu-screen .main-content");
    if (!main) return null;

    topbar = document.createElement("div");
    topbar.id = "workspace-topbar";
    topbar.className = "workspace-topbar";
    main.insertBefore(topbar, main.firstChild);
    return topbar;
  }

  function ensureMobileHeaderRow() {
    const sidebar = document.querySelector("#menu-screen .sidebar");
    if (!sidebar) return { topRow: null, actions: null };

    let topRow = sidebar.querySelector(".sidebar-top-row");
    let actions = document.getElementById("mobile-header-actions");

    if (!topRow) {
      const brand = sidebar.querySelector(".sidebar-brand");
      if (!brand) return { topRow: null, actions: null };
      topRow = document.createElement("div");
      topRow.className = "sidebar-top-row";
      brand.parentElement.insertBefore(topRow, brand);
      topRow.appendChild(brand);
    }

    if (!actions) {
      actions = document.createElement("div");
      actions.id = "mobile-header-actions";
      actions.className = "mobile-header-actions";
      topRow.appendChild(actions);
    }

    return { topRow, actions };
  }

  function syncThemeBtnPlacement(mobile, actions) {
    const themeBtn = document.getElementById("theme-toggle-btn");
    if (!themeBtn) return;

    if (mobile && actions) {
      if (themeBtn.parentElement !== actions) {
        actions.insertBefore(themeBtn, actions.firstChild);
      }
      if (!themeBtn.classList.contains("is-mobile-theme-btn")) {
        themeBtn.classList.add("is-mobile-theme-btn");
      }
    } else {
      const footer = document.querySelector("#menu-screen .sidebar-footer");
      if (footer && themeBtn.parentElement !== footer) {
        footer.insertBefore(themeBtn, footer.firstChild);
      }
      if (themeBtn.classList.contains("is-mobile-theme-btn")) {
        themeBtn.classList.remove("is-mobile-theme-btn");
      }
    }
  }

  function syncResponsivePlacement() {
    const mobile = isMobileViewport();
    const { topRow, actions } = ensureMobileHeaderRow();
    syncThemeBtnPlacement(mobile, actions);

    const widget = document.getElementById("auth-widget");
    if (!widget) return;

    const isLoggedIn = Boolean(
      widget.querySelector(".auth-user-pill") || widget.querySelector("#auth-logout-btn")
    );

    if (!mobile) {
      // Desktop & Laptop (> 900px): place in bottom-left .sidebar-footer under Dark Mode & stats
      const footer = document.querySelector("#menu-screen .sidebar-footer");
      if (footer && widget.parentElement !== footer) {
        footer.appendChild(widget);
      }
      if (!widget.classList.contains("is-sidebar-footer")) {
        widget.classList.add("is-sidebar-footer");
      }
      widget.classList.remove("is-topbar-inline", "is-mobile-inline", "is-mobile-bar", "is-mobile-floating");
      return;
    }

    // Mobile & Tablet portrait (<= 900px)
    widget.classList.remove("is-sidebar-footer", "is-topbar-inline", "is-mobile-floating");

    if (isLoggedIn && topRow) {
      // Logged-in user pill gets its own full-width row inside sidebar under the brand
      if (widget.previousElementSibling !== topRow || widget.parentElement !== topRow.parentElement) {
        topRow.insertAdjacentElement("afterend", widget);
      }
      if (!widget.classList.contains("is-mobile-bar")) {
        widget.classList.add("is-mobile-bar");
      }
      widget.classList.remove("is-mobile-inline");
    } else if (actions) {
      // Guest "Sign In / Sync" button sits neatly inline next to theme button in header
      if (widget.parentElement !== actions) {
        actions.appendChild(widget);
      }
      if (!widget.classList.contains("is-mobile-inline")) {
        widget.classList.add("is-mobile-inline");
      }
      widget.classList.remove("is-mobile-bar");
    }
  }

  function enhanceMobilePassages() {
    if (!isMobileViewport()) return;
    const targets = document.querySelectorAll(
      ".passage-panel svg:not(.katex svg), .passage-panel img, .passage-panel canvas"
    );
    targets.forEach(el => {
      if (el.dataset.mobileZoomBound) return;
      el.dataset.mobileZoomBound = "1";
      el.style.cursor = "zoom-in";
      el.addEventListener("click", e => {
        if (!isMobileViewport()) return;
        e.stopPropagation();
        const expanded = el.classList.toggle("mobile-expanded");
        el.style.cursor = expanded ? "zoom-out" : "zoom-in";
      });
    });
  }

  function initMobileViewportFixes() {
    let lastVh = null;
    const setAppVh = () => {
      const rawH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      const vh = Math.round(rawH * 0.01 * 100) / 100;
      if (vh !== lastVh) {
        lastVh = vh;
        document.documentElement.style.setProperty("--app-vh", `${vh}px`);
      }
      syncResponsivePlacement();
    };
    setAppVh();

    window.addEventListener("resize", setAppVh, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", setAppVh, { passive: true });
    }

    let rafId = null;
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncBodyScrollLock();
        syncResponsivePlacement();
        if (isMobileViewport()) {
          enhanceMobilePassages();
        }
      });
    };

    const observer = new MutationObserver(mutations => {
      const widget = document.getElementById("auth-widget");
      if (widget && widget.parentElement === document.body) {
        syncResponsivePlacement();
      }
      const hasRelevantChange = mutations.some(m =>
        m.target !== document.body ||
        (m.type === "childList" && (m.addedNodes.length > 0 || m.removedNodes.length > 0))
      );
      if (hasRelevantChange) {
        scheduleSync();
      }
    });

    observer.observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ["class"]
    });

    document.addEventListener("click", e => {
      const targetEl = e.target && e.target.closest ? e.target : null;
      if (!targetEl) return;

      const navOrStepBtn = targetEl.closest(
        ".nav-tab-btn, #prev-btn, #next-btn, .q-square-btn, .start-btn, .module-start-btn, .topic-mini-card"
      );
      if (navOrStepBtn && isMobileViewport()) {
        setTimeout(() => {
          enhanceMobilePassages();
          const testContainer = document.querySelector(".test-container");
          if (testContainer && !testContainer.classList.contains("hidden")) {
            testContainer.scrollTop = 0;
          } else {
            window.scrollTo({ top: 0, behavior: "instant" });
          }
        }, 50);
      }
      scheduleSync();
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    initMobileViewportFixes();
    enhanceMobilePassages();
    syncBodyScrollLock();
    syncResponsivePlacement();
    // Catch async module auth.js injection right after initial paint
    setTimeout(syncResponsivePlacement, 250);
    setTimeout(syncResponsivePlacement, 900);
  });
})();
