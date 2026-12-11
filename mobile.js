(function () {
  const MOBILE_BP_QUERY = "(max-width: 900px)";
  const AUTH_CACHE_KEY = "sat_auth_user_v1";
  const AUTH_HYDRATE_GRACE_MS = 3500;
  const OBSERVER_CONFIG = {
    attributes: true,
    childList: true,
    subtree: true,
    attributeFilter: ["class"]
  };

  const pageBootTs = Date.now();
  let graceTimerId = null;
  let domObserver = null;
  let isSyncing = false;

  function isMobileViewport() {
    return window.matchMedia(MOBILE_BP_QUERY).matches;
  }

  function setClass(el, cls, shouldHave) {
    if (!el) return;
    const has = el.classList.contains(cls);
    if (shouldHave && !has) {
      el.classList.add(cls);
    } else if (!shouldHave && has) {
      el.classList.remove(cls);
    }
  }

  function runWithoutObserver(fn) {
    if (isSyncing) return;
    isSyncing = true;
    if (domObserver) {
      domObserver.disconnect();
    }
    try {
      fn();
    } finally {
      if (domObserver && document.body) {
        domObserver.observe(document.body, OBSERVER_CONFIG);
      }
      isSyncing = false;
    }
  }

  function readAuthCache() {
    try {
      const raw = localStorage.getItem(AUTH_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.email ? String(parsed.email).trim() : null;
    } catch (e) {
      return null;
    }
  }

  function writeAuthCache(email) {
    const clean = (email || "").trim();
    if (!clean) return;
    try {
      if (readAuthCache() !== clean) {
        localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ email: clean, ts: Date.now() }));
      }
    } catch (e) {}
  }

  function clearAuthCache() {
    window.__satAuthCacheHit = false;
    try {
      localStorage.removeItem(AUTH_CACHE_KEY);
    } catch (e) {}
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

    setClass(document.body, "mobile-modal-open", locked);
    document.body.style.overflow = locked ? "hidden" : "";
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
      setClass(themeBtn, "is-mobile-theme-btn", true);
    } else {
      const footer = document.querySelector("#menu-screen .sidebar-footer");
      if (footer && themeBtn.parentElement !== footer) {
        footer.insertBefore(themeBtn, footer.firstChild);
      }
      setClass(themeBtn, "is-mobile-theme-btn", false);
    }
  }

  function placeAuthElement(el, mobile, isLoggedIn, topRow, actions) {
    if (!el) return;

    if (!mobile) {
      const footer = document.querySelector("#menu-screen .sidebar-footer");
      if (footer && el.parentElement !== footer) {
        footer.appendChild(el);
      }
      setClass(el, "is-sidebar-footer", true);
      setClass(el, "is-topbar-inline", false);
      setClass(el, "is-mobile-inline", false);
      setClass(el, "is-mobile-bar", false);
      setClass(el, "is-mobile-floating", false);
      return;
    }

    setClass(el, "is-sidebar-footer", false);
    setClass(el, "is-topbar-inline", false);
    setClass(el, "is-mobile-floating", false);

    if (isLoggedIn && topRow) {
      if (el.previousElementSibling !== topRow || el.parentElement !== topRow.parentElement) {
        topRow.insertAdjacentElement("afterend", el);
      }
      setClass(el, "is-mobile-bar", true);
      setClass(el, "is-mobile-inline", false);
    } else if (actions) {
      if (el.parentElement !== actions) {
        actions.appendChild(el);
      }
      setClass(el, "is-mobile-inline", true);
      setClass(el, "is-mobile-bar", false);
    }
  }

  function findLogoutBtn(widget) {
    if (!widget) return null;
    return (
      widget.querySelector("#auth-logout-btn") ||
      Array.from(widget.querySelectorAll("button")).find(b =>
        /sign\s*out|log\s*out/i.test(b.textContent || "")
      ) ||
      null
    );
  }

  function findSignInBtn(widget) {
    if (!widget) return null;
    return (
      widget.querySelector("#auth-open-btn") ||
      Array.from(widget.querySelectorAll("button")).find(b =>
        /sign\s*in/i.test(b.textContent || "")
      ) ||
      null
    );
  }

  function removeCachedSlot() {
    const slot = document.getElementById("auth-cached-slot");
    if (slot) slot.remove();
  }

  function flushPendingAuthAction(widget, isLoggedIn) {
    const pending = window.__satPendingAuthAction;
    if (!pending) return;

    if (pending === "logout" && isLoggedIn) {
      window.__satPendingAuthAction = null;
      clearAuthCache();
      const outBtn = findLogoutBtn(widget);
      if (outBtn) setTimeout(() => outBtn.click(), 0);
    } else if (pending === "open" && !isLoggedIn) {
      window.__satPendingAuthAction = null;
      setTimeout(() => {
        if (typeof window.openAuthModal === "function") {
          window.openAuthModal("login");
        } else {
          const inBtn = findSignInBtn(widget);
          if (inBtn) inBtn.click();
        }
      }, 0);
    }
  }

  function syncResponsivePlacementInternal() {
    const mobile = isMobileViewport();
    const { topRow, actions } = ensureMobileHeaderRow();
    syncThemeBtnPlacement(mobile, actions);

    const cachedSlot = document.getElementById("auth-cached-slot");
    const widget = document.getElementById("auth-widget");
    const expectedSignedIn = Boolean(window.__satAuthCacheHit && readAuthCache());

    if (cachedSlot) {
      const slotHasUser = Boolean(cachedSlot.querySelector(".auth-user-pill"));
      placeAuthElement(cachedSlot, mobile, slotHasUser, topRow, actions);
    }

    if (!widget) return;

    const pill = widget.querySelector(".auth-user-pill");
    const logoutBtn = findLogoutBtn(widget);
    const signInBtn = findSignInBtn(widget);
    const isLoggedIn = Boolean(pill || logoutBtn);
    const hasGuestUi = Boolean(signInBtn && !isLoggedIn);

    placeAuthElement(widget, mobile, isLoggedIn, topRow, actions);

    if (!isLoggedIn && !hasGuestUi) {
      setClass(widget, "auth-widget-hydrating", true);
      return;
    }

    if (isLoggedIn) {
      const emailText = pill ? (pill.textContent || "").replace(/\s+/g, " ").trim() : "";
      if (pill && pill.title !== "Open Profile") {
        pill.title = "Open Profile";
      }
      if (emailText) {
        writeAuthCache(emailText);
      }
      window.__satAuthCacheHit = true;
      if (graceTimerId) {
        clearTimeout(graceTimerId);
        graceTimerId = null;
      }
      removeCachedSlot();
      setClass(widget, "auth-widget-hydrating", false);
      if (window.__satLastAuthState !== "in:" + emailText) {
        window.__satLastAuthState = "in:" + emailText;
        window.dispatchEvent(new CustomEvent("sat:auth-changed", { detail: { email: emailText } }));
      }
      flushPendingAuthAction(widget, true);
      return;
    }

    if (expectedSignedIn && cachedSlot) {
      const elapsed = Date.now() - pageBootTs;
      if (elapsed < AUTH_HYDRATE_GRACE_MS) {
        setClass(widget, "auth-widget-hydrating", true);
        if (!graceTimerId) {
          graceTimerId = setTimeout(() => {
            graceTimerId = null;
            syncResponsivePlacement();
          }, AUTH_HYDRATE_GRACE_MS - elapsed + 40);
        }
        return;
      }
      clearAuthCache();
    } else if (!expectedSignedIn) {
      clearAuthCache();
    }

    removeCachedSlot();
    setClass(widget, "auth-widget-hydrating", false);
    if (window.__satLastAuthState !== "out") {
      window.__satLastAuthState = "out";
      window.dispatchEvent(new CustomEvent("sat:auth-changed", { detail: { email: "" } }));
    }
    flushPendingAuthAction(widget, false);
  }

  function syncResponsivePlacement() {
    runWithoutObserver(syncResponsivePlacementInternal);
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

    document.addEventListener(
      "click",
      e => {
        const btn = e.target && e.target.closest ? e.target.closest("#auth-widget button") : null;
        if (!btn) return;
        if (btn.id === "auth-logout-btn" || /sign\s*out|log\s*out/i.test(btn.textContent || "")) {
          clearAuthCache();
        }
      },
      true
    );

    let rafId = null;
    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        runWithoutObserver(() => {
          syncBodyScrollLock();
          syncResponsivePlacementInternal();
          if (isMobileViewport()) {
            enhanceMobilePassages();
          }
        });
      });
    };

    domObserver = new MutationObserver(mutations => {
      if (isSyncing) return;

      const widget = document.getElementById("auth-widget");
      if (widget) {
        const needsImmediateAuthSync =
          widget.parentElement === document.body ||
          mutations.some(
            m => m.type === "childList" && (m.target === widget || widget.contains(m.target))
          );
        if (needsImmediateAuthSync) {
          syncResponsivePlacement();
          return;
        }
      }

      const hasRelevantChange = mutations.some(m =>
        m.target !== document.body ||
        (m.type === "childList" && (m.addedNodes.length > 0 || m.removedNodes.length > 0))
      );
      if (hasRelevantChange) {
        scheduleSync();
      }
    });

    domObserver.observe(document.body, OBSERVER_CONFIG);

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
    setTimeout(syncResponsivePlacement, 250);
    setTimeout(syncResponsivePlacement, 900);
  });
})();
