(function () {
  const STUDY_META_KEY = "sat_study_meta_v1";
  const DAILY_PLAN_KEY = "sat_daily_plan_v1";
  const ACTIVE_TAB_KEY = "sat_active_tab_v1";

  function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function formatMinutes(totalSec) {
    const mins = Math.floor(totalSec / 60);
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }

  /* ---------- Переключение вкладок слева + поддержка URL (?tab=... & ?auth=...) ---------- */
  function switchTab(tabName, persist = true) {
    if (!tabName) tabName = "dashboard";
    const targetPanel = document.getElementById(`tab-${tabName}`);
    const resolvedTab = targetPanel ? tabName : "dashboard";

    document.querySelectorAll(".nav-tab-btn").forEach(btn => {
      const isMatch = btn.dataset.tab === resolvedTab;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });

    document.querySelectorAll(".tab-panel").forEach(panel => {
      const isTarget = panel.id === `tab-${resolvedTab}`;
      panel.classList.toggle("hidden", !isTarget);
      panel.classList.toggle("active", isTarget);
    });

    if (persist) {
      try {
        localStorage.setItem(ACTIVE_TAB_KEY, resolvedTab);
      } catch (e) {}
    }

    if (resolvedTab === "qbank") {
      renderQuestionBankUI();
    } else if (resolvedTab === "profile") {
      renderProfileUI();
    }
  }

  function initTabs() {
    document.querySelectorAll(".nav-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab, true));
    });

    document.querySelectorAll("[data-goto-tab]").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.gotoTab, true));
    });

    // Приоритет 1: параметр ?tab=dashboard / ?tab=profile / ?tab=qbank / ?tab=modules / ?tab=vocab в URL
    let urlTab = null;
    try {
      const params = new URLSearchParams(window.location.search);
      const rawTab = (params.get("tab") || "").trim().toLowerCase();
      if (rawTab && document.getElementById(`tab-${rawTab}`)) {
        urlTab = rawTab;
      }
    } catch (e) {}

    // Приоритет 2: последняя открытая вкладка из localStorage (только если ?tab= не передан)
    let initialTab = urlTab;
    if (!initialTab) {
      try {
        const stored = localStorage.getItem(ACTIVE_TAB_KEY);
        if (stored && document.getElementById(`tab-${stored}`)) {
          initialTab = stored;
        }
      } catch (e) {}
    }

    // Всегда сохраняем выбранную вкладку (в т.ч. ?tab=dashboard перезаписывает старую вкладку)
    switchTab(initialTab || "dashboard", true);
    window.switchAppTab = switchTab;

    // Если браузер восстановил страницу из bfcache, проверяем ?tab= повторно
    window.addEventListener("pageshow", () => {
      try {
        const p = new URLSearchParams(window.location.search);
        const t = (p.get("tab") || "").trim().toLowerCase();
        if (t && document.getElementById(`tab-${t}`)) {
          switchTab(t, true);
        }
      } catch (e) {}
    });
  }

  function cleanUrlTabParam() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("tab")) {
        url.searchParams.delete("tab");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch (e) {}
  }

  /* ---------- Переход на главную страницу по клику на логотип SAT Tutor ---------- */
  function initSidebarHomeLink() {
    const sidebarBrand = document.querySelector(".sidebar .sidebar-brand");
    if (!sidebarBrand || sidebarBrand.tagName === "A") return;

    sidebarBrand.classList.add("is-home-link");
    sidebarBrand.title = "Go to Home Page";
    sidebarBrand.setAttribute("role", "link");
    sidebarBrand.setAttribute("tabindex", "0");

    const goHome = () => {
      window.location.href = "/";
    };

    sidebarBrand.addEventListener("click", goHome);
    sidebarBrand.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        goHome();
      }
    });
  }

  /* ---------- Открытие конкретного режима Vocabulary по ?tab=vocab&mode=... ---------- */
  function initUrlVocabMode() {
    let targetMode = null;
    try {
      const url = new URL(window.location.href);
      const tabParam = (url.searchParams.get("tab") || "").trim().toLowerCase();
      const modeParam = (url.searchParams.get("mode") || url.searchParams.get("vmode") || "").trim().toLowerCase();
      if (tabParam === "vocab" && ["bank", "flashcards", "match", "blitz"].includes(modeParam)) {
        targetMode = modeParam;
        url.searchParams.delete("mode");
        url.searchParams.delete("vmode");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch (e) {}

    if (!targetMode) return;

    const activateMode = () => {
      switchTab("vocab", true);
      const btn = document.querySelector(`#vocab-mode-tabs .vocab-mode-btn[data-vmode="${targetMode}"]`);
      if (btn) btn.click();
    };

    // Активируем сразу после инициализации vocab.js и повторно после загрузки vocab.json
    setTimeout(activateMode, 60);
    window.addEventListener("sat:vocab-loaded", () => {
      setTimeout(activateMode, 30);
    }, { once: true });
  }

  /* ---------- Автооткрытие окна входа/регистрации по ?auth=register | ?auth=login ---------- */
  function initUrlAuthAction() {
    let authMode = null;
    try {
      const url = new URL(window.location.href);
      const param = (url.searchParams.get("auth") || "").trim().toLowerCase();
      if (param === "register" || param === "signup") authMode = "register";
      else if (param === "login" || param === "signin") authMode = "login";

      if (authMode) {
        url.searchParams.delete("auth");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch (e) {}

    if (!authMode) return;

    let handled = false;
    const tryOpen = () => {
      if (handled) return true;
      const widget = document.getElementById("auth-widget");
      if (!widget || widget.children.length === 0) return false;

      // Если пользователь уже вошёл — модалку не открываем
      if (widget.querySelector(".auth-user-pill") || widget.querySelector("#auth-logout-btn")) {
        handled = true;
        return true;
      }

      if (widget.querySelector("#auth-open-btn") && typeof window.openAuthModal === "function") {
        handled = true;
        window.openAuthModal(authMode);
        return true;
      }
      return false;
    };

    if (tryOpen()) return;

    const timer = setInterval(() => {
      if (tryOpen()) clearInterval(timer);
    }, 120);

    setTimeout(() => clearInterval(timer), 4000);
  }

  /* ---------- Время посещения и стрик (без Visits) ---------- */
  function loadStudyMeta() {
    const today = getTodayKey();
    let meta = {
      lastVisitDate: today,
      streak: 1,
      totalSeconds: 0,
      todayDate: today,
      todaySeconds: 0
    };

    try {
      const saved = JSON.parse(localStorage.getItem(STUDY_META_KEY) || "null");
      if (saved && typeof saved === "object") {
        meta = { ...meta, ...saved };
      }
    } catch (e) {}

    if (meta.todayDate !== today) {
      const prev = new Date(meta.lastVisitDate);
      const curr = new Date(today);
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        meta.streak = (meta.streak || 1) + 1;
      } else if (diffDays > 1) {
        meta.streak = 1;
      }
      meta.todayDate = today;
      meta.todaySeconds = 0;
    }

    meta.lastVisitDate = today;
    localStorage.setItem(STUDY_META_KEY, JSON.stringify(meta));
    return meta;
  }

  function removeVisitsCardFromDashboard() {
    const elVisits = document.getElementById("dash-visits-count");
    if (!elVisits) return;
    const card = elVisits.closest(".activity-stat, .stat-card, .history-kpi, div");
    if (card && card.parentElement) {
      card.remove();
    }
  }

  function renderStudyMeta(meta) {
    const todayStr = formatMinutes(meta.todaySeconds);
    const totalStr = formatMinutes(meta.totalSeconds);
    const streakLabel = `${meta.streak} ${meta.streak === 1 ? "day" : "days"}`;

    const elToday = document.getElementById("dash-today-time");
    const elTotal = document.getElementById("dash-total-time");
    const elStreakBadge = document.getElementById("dash-streak-badge");
    const elSideTime = document.getElementById("sidebar-today-time");
    const elSideStreak = document.getElementById("sidebar-streak");

    if (elToday) elToday.textContent = todayStr;
    if (elTotal) elTotal.textContent = totalStr;
    if (elStreakBadge) elStreakBadge.textContent = `🔥 ${streakLabel} streak`;
    if (elSideTime) elSideTime.textContent = todayStr;
    if (elSideStreak) elSideStreak.textContent = streakLabel;
  }

  function initStudyTracker() {
    removeVisitsCardFromDashboard();

    const dateLabel = document.getElementById("dashboard-date-label");
    if (dateLabel) {
      const formatted = new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric"
      });
      dateLabel.textContent = `${formatted} · Track your daily plan and overall SAT progress.`;
    }

    const meta = loadStudyMeta();
    renderStudyMeta(meta);

    setInterval(() => {
      if (document.visibilityState !== "visible") return;
      meta.todaySeconds += 10;
      meta.totalSeconds += 10;
      localStorage.setItem(STUDY_META_KEY, JSON.stringify(meta));
      renderStudyMeta(meta);
    }, 10000);
  }

  /* ---------- Повседневный план (чек-лист) ---------- */
  function loadDailyPlan() {
    try {
      const saved = JSON.parse(localStorage.getItem(DAILY_PLAN_KEY) || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (e) {}
    return [
      { id: "p1", text: "Solve 15 Reading & Writing questions", done: false },
      { id: "p2", text: "Solve 15 Math questions", done: false },
      { id: "p3", text: "Complete 1 Adaptive Practice Module", done: false }
    ];
  }

  function saveDailyPlan(items) {
    localStorage.setItem(DAILY_PLAN_KEY, JSON.stringify(items));
  }

  function initDailyPlan() {
    const listEl = document.getElementById("daily-plan-list");
    const formEl = document.getElementById("daily-plan-form");
    const inputEl = document.getElementById("daily-plan-input");
    const progressEl = document.getElementById("plan-progress-label");
    if (!listEl) return;

    let items = loadDailyPlan();

    function render() {
      const doneCount = items.filter(i => i.done).length;
      if (progressEl) progressEl.textContent = `${doneCount} / ${items.length} done`;

      listEl.innerHTML = items
        .map(
          item => `
          <li class="daily-plan-item ${item.done ? "done" : ""}">
            <label>
              <input type="checkbox" data-plan-id="${item.id}" ${item.done ? "checked" : ""} />
              <span>${item.text}</span>
            </label>
            <button type="button" class="plan-del-btn" data-del-id="${item.id}" aria-label="Remove">✕</button>
          </li>
        `
        )
        .join("");

      listEl.querySelectorAll("input[type='checkbox']").forEach(cb => {
        cb.addEventListener("change", () => {
          const target = items.find(i => i.id === cb.dataset.planId);
          if (target) target.done = cb.checked;
          saveDailyPlan(items);
          render();
        });
      });

      listEl.querySelectorAll(".plan-del-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          items = items.filter(i => i.id !== btn.dataset.delId);
          saveDailyPlan(items);
          render();
        });
      });
    }

    if (formEl && inputEl) {
      formEl.addEventListener("submit", e => {
        e.preventDefault();
        const text = inputEl.value.trim();
        if (!text) return;
        items.push({ id: `p_${Date.now()}`, text, done: false });
        inputEl.value = "";
        saveDailyPlan(items);
        render();
      });
    }

    render();
  }

  /* ---------- Убираем стрелки (→ / ↗) на кнопках действий ---------- */
  function stripActionButtonArrows() {
    const excludedIds = new Set([
      "prev-btn", "next-btn", "fc-prev-btn", "fc-next-btn",
      "vz-prev-btn", "vz-next-btn", "back-btn"
    ]);
    const cleanBtn = (el) => {
      if (!el || excludedIds.has(el.id)) return;
      if (el.children.length > 0) return;
      const txt = (el.textContent || "").trim();
      if (/[→↗]\s*$/.test(txt)) {
        el.textContent = txt.replace(/\s*[→↗]+\s*$/, "").trim();
      }
    };
    const runClean = () => {
      document.querySelectorAll("button, a.btn, .history-action-btn, .dash-card-link").forEach(cleanBtn);
    };
    runClean();
    // Повторяем после асинхронной отрисовки карточек дашборда и словаря
    window.addEventListener("sat:vocab-loaded", () => setTimeout(runClean, 40));
    window.addEventListener("sat:history-updated", () => setTimeout(runClean, 40));
    setTimeout(runClean, 400);
  }

  /* ---------- Очистка дублей R&W / Math в заголовках и кнопках модулей ---------- */
  function cleanPracticeModuleCards() {
    document.querySelectorAll("#tab-modules .module-card").forEach(card => {
      const h3 = card.querySelector("h3");
      if (h3) {
        let title = (h3.textContent || "").trim();
        // Защищаем официальное название домена "Advanced Math"
        title = title.replace(/Advanced\s+Math/gi, "__ADV_MATH__");
        if (/random/i.test(title)) {
          title = "Random Adaptive Module";
        } else {
          title = title
            .replace(/\s*\((?:R&W|Reading\s*&\s*Writing|Math)\)\s*/gi, " ")
            .replace(/\b(?:R&W|Reading\s*&\s*Writing|Math)\b/gi, "")
            .replace(/\s{2,}/g, " ")
            .trim();
        }
        title = title.replace(/__ADV_MATH__/g, "Advanced Math");
        if (title) h3.textContent = title;
      }

      const btn = card.querySelector(".module-start-btn");
      if (btn) {
        btn.textContent = "Start";
      }
    });
  }

  /* ---------- Фильтр и запуск Адаптивных Модулей ---------- */
  function initPracticeModules() {
    cleanPracticeModuleCards();

    document.querySelectorAll("#modules-filter-pills .mod-filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const filter = btn.dataset.modFilter || "all";
        document.querySelectorAll("#modules-filter-pills .mod-filter-btn").forEach(b => {
          b.classList.toggle("active", b === btn);
        });
        document.querySelectorAll("#preset-modules-grid .module-card").forEach(card => {
          const sec = card.dataset.modSection || "";
          card.classList.toggle("hidden", filter !== "all" && sec !== filter);
        });
      });
    });

    const lenModal = document.getElementById("module-length-modal");
    const lenPill = document.getElementById("mod-len-pill");
    const lenModeBadge = document.getElementById("mod-len-mode-badge");
    const lenTitle = document.getElementById("mod-len-title");
    const lenOneSub = document.getElementById("mod-len-one-sub");
    const lenTwoSub = document.getElementById("mod-len-two-sub");
    const lenCheck1 = document.getElementById("mod-len-check-1");
    const lenCheck2 = document.getElementById("mod-len-check-2");
    const lenCard1 = document.getElementById("mod-len-card-1");
    const lenCard2 = document.getElementById("mod-len-card-2");
    const lenStartBtn = document.getElementById("mod-len-start-btn");
    const lenCancelBtn = document.getElementById("mod-len-cancel-btn");

    let pendingModuleConfig = null;

    function updateLenSelectionUI() {
      const m1 = Boolean(lenCheck1 && lenCheck1.checked);
      const m2 = Boolean(lenCheck2 && lenCheck2.checked);
      if (lenCard1) lenCard1.classList.toggle("is-checked", m1);
      if (lenCard2) lenCard2.classList.toggle("is-checked", m2);

      if (lenModeBadge) {
        if (m1 && m2) {
          lenModeBadge.textContent = "2 Modules Adaptive";
          lenModeBadge.className = "mod-mode-badge is-both";
        } else if (m1) {
          lenModeBadge.textContent = "Module 1";
          lenModeBadge.className = "mod-mode-badge";
        } else if (m2) {
          lenModeBadge.textContent = "Module 2";
          lenModeBadge.className = "mod-mode-badge";
        } else {
          lenModeBadge.textContent = "Select a module";
          lenModeBadge.className = "mod-mode-badge is-empty";
        }
      }

      if (lenStartBtn) {
        lenStartBtn.disabled = !m1 && !m2;
      }
    }

    function closeLenModal() {
      if (lenModal) lenModal.classList.add("hidden");
      pendingModuleConfig = null;
    }

    function openLenModal(config) {
      pendingModuleConfig = config;
      const mins = Math.round(config.timerSeconds / 60);
      const secLabel = config.section === "Math" ? "SAT Math" : "SAT Reading & Writing";
      if (lenPill) lenPill.textContent = secLabel;
      if (lenTitle) lenTitle.textContent = config.title;
      if (lenOneSub) lenOneSub.textContent = `${config.countPerModule} Qs · ⏱ ${mins} min · Baseline mix`;
      if (lenTwoSub) lenTwoSub.textContent = `${config.countPerModule} Qs · ⏱ ${mins} min · Adaptive / Upper mix`;
      if (lenCheck1) lenCheck1.checked = true;
      if (lenCheck2) lenCheck2.checked = true;
      updateLenSelectionUI();

      if (lenModal) {
        lenModal.classList.remove("hidden");
      } else if (typeof window.startAdaptiveModule === "function") {
        window.startAdaptiveModule({ ...config, totalModules: 2, selectedModule: "both" });
      }
    }

    if (lenCheck1) lenCheck1.addEventListener("change", updateLenSelectionUI);
    if (lenCheck2) lenCheck2.addEventListener("change", updateLenSelectionUI);

    if (lenStartBtn) {
      lenStartBtn.addEventListener("click", () => {
        if (!pendingModuleConfig) return;
        const m1 = Boolean(lenCheck1 && lenCheck1.checked);
        const m2 = Boolean(lenCheck2 && lenCheck2.checked);
        if (!m1 && !m2) return;

        const selectedModule = m1 && m2 ? "both" : m1 ? "m1" : "m2";
        const totalModules = m1 && m2 ? 2 : 1;
        const cfg = { ...pendingModuleConfig, totalModules, selectedModule };
        closeLenModal();
        if (typeof window.startAdaptiveModule === "function") {
          window.startAdaptiveModule(cfg);
        }
      });
    }

    if (lenCancelBtn) {
      lenCancelBtn.addEventListener("click", closeLenModal);
    }

    if (lenModal) {
      lenModal.addEventListener("click", e => {
        if (e.target === lenModal) closeLenModal();
      });
    }

    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && lenModal && !lenModal.classList.contains("hidden")) {
        closeLenModal();
      }
    });

    document.querySelectorAll(".module-start-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const domainsRaw = (btn.dataset.domains || "").trim();
        const config = {
          section: btn.dataset.section === "Math" ? "Math" : "RW",
          domains: domainsRaw ? domainsRaw.split(",").map(s => s.trim()).filter(Boolean) : null,
          countPerModule: Number(btn.dataset.count) || (btn.dataset.section === "Math" ? 22 : 27),
          timerSeconds: Number(btn.dataset.timer) || (btn.dataset.section === "Math" ? 2100 : 1920),
          mode: btn.dataset.mode === "preset" ? "preset" : "random",
          seed: btn.dataset.seed || null,
          title: btn.dataset.title || "Adaptive Practice Module"
        };

        openLenModal(config);
      });
    });
  }

  /* ---------- Question Bank: счётчики, Smart Practice, 8 доменов ---------- */
  function renderQuestionBankUI() {
    if (typeof window.getQuestionBankStats !== "function") return;
    const stats = window.getQuestionBankStats();

    const rwStatsEl = document.getElementById("qbank-rw-stats");
    const mathStatsEl = document.getElementById("qbank-math-stats");
    if (rwStatsEl) {
      rwStatsEl.textContent = stats.rwTotal
        ? `${stats.rwTotal.toLocaleString()} Qs · ${stats.rwSolved} solved`
        : "No questions";
    }
    if (mathStatsEl) {
      mathStatsEl.textContent = stats.mathTotal
        ? `${stats.mathTotal.toLocaleString()} Qs · ${stats.mathSolved} solved`
        : "No questions";
    }

    const missedCountEl = document.getElementById("smart-missed-count");
    const missedBtn = document.getElementById("smart-missed-btn");
    if (missedCountEl) missedCountEl.textContent = `${stats.missedCount} Qs`;
    if (missedBtn) missedBtn.disabled = stats.missedCount === 0;

    const unsolvedCountEl = document.getElementById("smart-unsolved-count");
    const unsolvedBtn = document.getElementById("smart-unsolved-btn");
    if (unsolvedCountEl) unsolvedCountEl.textContent = `${stats.unsolvedCount.toLocaleString()} left`;
    if (unsolvedBtn) unsolvedBtn.disabled = stats.unsolvedCount === 0;

    const weakestLabelEl = document.getElementById("smart-weakest-label");
    const weakestBtn = document.getElementById("smart-weakest-btn");
    if (stats.weakestDomain) {
      if (weakestLabelEl) weakestLabelEl.textContent = `${stats.weakestDomain.code} · ${stats.weakestDomain.acc}%`;
      if (weakestBtn) {
        weakestBtn.disabled = false;
        weakestBtn.dataset.weakSection = stats.weakestDomain.section;
        weakestBtn.dataset.weakDomain = stats.weakestDomain.code;
      }
    } else {
      if (weakestLabelEl) weakestLabelEl.textContent = "Solve some Qs";
      if (weakestBtn) weakestBtn.disabled = true;
    }

    const rwContainer = document.getElementById("qbank-rw-topics");
    const mathContainer = document.getElementById("qbank-math-topics");

    const buildTopicCard = d => {
      const hasAcc = d.acc !== null;
      const pct = hasAcc ? d.acc : 0;
      const barTone = !hasAcc ? "" : pct >= 75 ? "good" : pct < 50 ? "weak" : "";
      const metaRight = hasAcc ? `${pct}% acc` : `${d.solved}/${d.total} solved`;
      return `
        <button type="button" class="topic-mini-card" data-topic-sec="${d.section}" data-topic-code="${d.code}" ${d.total === 0 ? "disabled" : ""}>
          <div class="topic-mini-top">
            <span class="topic-mini-name">${d.label}</span>
            <span class="topic-mini-count">${d.total} Qs</span>
          </div>
          <div class="topic-mini-bar">
            <div class="topic-mini-fill ${barTone}" style="width: ${hasAcc ? pct : (d.total ? Math.round((d.solved / d.total) * 100) : 0)}%"></div>
          </div>
          <div class="topic-mini-foot">
            <span>${d.code}</span>
            <strong>${metaRight}</strong>
          </div>
        </button>
      `;
    };

    const allDomains = Object.values(stats.domains || {});
    if (rwContainer) {
      rwContainer.innerHTML = allDomains
        .filter(d => d.section === "RW")
        .map(buildTopicCard)
        .join("");
    }
    if (mathContainer) {
      mathContainer.innerHTML = allDomains
        .filter(d => d.section === "Math")
        .map(buildTopicCard)
        .join("");
    }

    document.querySelectorAll(".topic-mini-card").forEach(btn => {
      btn.addEventListener("click", () => {
        if (typeof window.startTopicQuickSession === "function") {
          window.startTopicQuickSession(btn.dataset.topicSec, btn.dataset.topicCode, 20);
        }
      });
    });
  }

  function initQuestionBankEnhancements() {
    const missedBtn = document.getElementById("smart-missed-btn");
    const unsolvedBtn = document.getElementById("smart-unsolved-btn");
    const hardBtn = document.getElementById("smart-hard-btn");
    const weakestBtn = document.getElementById("smart-weakest-btn");

    if (missedBtn) {
      missedBtn.addEventListener("click", () => {
        if (typeof window.startMissedQuestionsSession === "function") {
          window.startMissedQuestionsSession();
        }
      });
    }

    if (unsolvedBtn) {
      unsolvedBtn.addEventListener("click", () => {
        if (typeof window.startUnsolvedQuestionsSession === "function") {
          window.startUnsolvedQuestionsSession(20);
        }
      });
    }

    if (hardBtn) {
      hardBtn.addEventListener("click", () => {
        if (typeof window.startHardestDrillsSession === "function") {
          window.startHardestDrillsSession(15);
        }
      });
    }

    if (weakestBtn) {
      weakestBtn.addEventListener("click", () => {
        const sec = weakestBtn.dataset.weakSection;
        const dom = weakestBtn.dataset.weakDomain;
        if (sec && dom && typeof window.startTopicQuickSession === "function") {
          window.startTopicQuickSession(sec, dom, 20);
        }
      });
    }

    window.addEventListener("sat:bank-updated", renderQuestionBankUI);
    renderQuestionBankUI();
  }

  /* ---------- Единые минималистичные SVG-иконки в сайдбаре и теме ---------- */
  const SIDEBAR_SVG_ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/></svg>',
    qbank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    modules: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    vocab: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>'
  };

  function resolveSidebarIconKey(btn) {
    const tab = (btn.dataset.tab || "").trim().toLowerCase();
    const label = (btn.textContent || "").trim().toLowerCase();
    if (tab === "dashboard" || label.includes("dashboard")) return "dashboard";
    if (tab === "plan" || tab === "study-plan" || tab === "studyplan" || label.includes("study plan") || label.includes("plan")) return "plan";
    if (tab === "qbank" || label.includes("question bank")) return "qbank";
    if (tab === "modules" || label.includes("module") || label.includes("practice")) return "modules";
    if (tab === "vocab" || label.includes("vocab")) return "vocab";
    if (tab === "profile" || label.includes("profile")) return "profile";
    return null;
  }

  function initSidebarSvgIcons() {
    document.querySelectorAll(".nav-tab-btn").forEach(btn => {
      const key = resolveSidebarIconKey(btn);
      if (!key || !SIDEBAR_SVG_ICONS[key]) return;
      const iconEl = btn.querySelector(".nav-icon");
      if (iconEl) {
        iconEl.innerHTML = SIDEBAR_SVG_ICONS[key];
        iconEl.classList.add("is-svg-icon");
      }
    });
  }

  /* ---------- Тёмная тема (Dark Mode) ---------- */
  const THEME_STORAGE_KEY = "sat_theme_v1";

  function applyTheme(isDark) {
    document.body.classList.toggle("dark-theme", isDark);
    const sideBtn = document.getElementById("theme-toggle-btn");
    const testBtn = document.getElementById("test-theme-toggle-btn");
    const svgIcon = isDark ? SIDEBAR_SVG_ICONS.sun : SIDEBAR_SVG_ICONS.moon;

    if (sideBtn) {
      const icon = sideBtn.querySelector(".theme-toggle-icon");
      const text = sideBtn.querySelector(".theme-toggle-text");
      if (icon) {
        icon.innerHTML = svgIcon;
        icon.classList.add("is-svg-icon");
      }
      if (text) text.textContent = isDark ? "Light Mode" : "Dark Mode";
    }
    if (testBtn) {
      testBtn.innerHTML = svgIcon;
      testBtn.classList.add("is-svg-theme-btn");
      testBtn.title = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
    }
    const profThemeBtn = document.getElementById("profile-theme-btn");
    if (profThemeBtn) {
      profThemeBtn.textContent = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
    }
  }

  function initThemeToggle() {
    let isDark = false;
    try {
      isDark = localStorage.getItem(THEME_STORAGE_KEY) === "dark";
    } catch (e) {}

    applyTheme(isDark);

    const toggle = () => {
      isDark = !document.body.classList.contains("dark-theme");
      applyTheme(isDark);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
      } catch (e) {}
    };

    const sideBtn = document.getElementById("theme-toggle-btn");
    const testBtn = document.getElementById("test-theme-toggle-btn");
    if (sideBtn) sideBtn.addEventListener("click", toggle);
    if (testBtn) testBtn.addEventListener("click", toggle);
  }


  /* ---------- Профиль пользователя (цели SAT, аватар, живая статистика) ---------- */
  const PROFILE_STORAGE_KEY = "sat_profile_v1";
  const DEFAULT_PROFILE = {
    displayName: "",
    targetScore: 1500,
    examDate: "",
    dailyGoalMinutes: 30,
    avatarColor: "#2563eb"
  };

  function loadProfileData() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        return { ...DEFAULT_PROFILE, ...saved };
      }
    } catch (e) {}
    return { ...DEFAULT_PROFILE };
  }

  function saveProfileData(profile) {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch (e) {}
  }

  function getActiveUserEmail() {
    const pill = document.querySelector("#auth-widget .auth-user-pill");
    if (pill) {
      const txt = (pill.textContent || "").replace(/\s+/g, " ").trim();
      if (txt) return txt;
    }
    try {
      const cached = JSON.parse(localStorage.getItem("sat_auth_user_v1") || "null");
      if (cached && cached.email) return String(cached.email).trim();
    } catch (e) {}
    return "";
  }

  function getInitials(name, email) {
    const src = (name || "").trim();
    if (src) {
      const parts = src.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return src.slice(0, 2).toUpperCase();
    }
    if (email) return email[0].toUpperCase();
    return "ST";
  }

  let profileCountdownInterval = null;
  let profileCountdownDateOverride = null;
  let profileCountdownScoreOverride = null;

  function parseSatExamTimestamp(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const parts = dateStr.split("-").map(Number);
    // Официальное начало Digital SAT — 08:00 по локальному времени
    const dt = new Date(parts[0], parts[1] - 1, parts[2], 8, 0, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  function formatSatDatePretty(dt) {
    return dt.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, "0");
  }

  function computeCountdownText(dateStr) {
    const target = parseSatExamTimestamp(dateStr);
    if (!target) return "Set exam date";
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const examDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
    const diff = Math.round((examDay - today) / (1000 * 60 * 60 * 24));
    if (diff > 1) return `${diff} days until SAT`;
    if (diff === 1) return "1 day until SAT";
    if (diff === 0) return "Test day today!";
    return "Exam date passed";
  }

  function updateLiveExamCountdown(dateOverride, scoreOverride) {
    if (dateOverride !== undefined) profileCountdownDateOverride = dateOverride;
    if (scoreOverride !== undefined) profileCountdownScoreOverride = scoreOverride;

    const card = document.getElementById("profile-countdown-card");
    if (!card) return;

    const profile = loadProfileData();
    const dateStr = profileCountdownDateOverride !== null ? profileCountdownDateOverride : (profile.examDate || "");
    const targetScore = profileCountdownScoreOverride !== null
      ? profileCountdownScoreOverride
      : (Number(profile.targetScore) || 1500);

    const elDays = document.getElementById("profile-cd-days");
    const elHours = document.getElementById("profile-cd-hours");
    const elMins = document.getElementById("profile-cd-mins");
    const elSecs = document.getElementById("profile-cd-secs");
    const elMeta = document.getElementById("profile-countdown-meta");
    const elTargetPill = document.getElementById("profile-countdown-target-pill");
    const elDatePill = document.getElementById("profile-countdown-date-pill");
    const elBadge = document.getElementById("profile-countdown-badge");

    if (elTargetPill) elTargetPill.textContent = `Target: ${targetScore}`;
    if (elBadge) elBadge.textContent = computeCountdownText(dateStr);

    const targetDt = parseSatExamTimestamp(dateStr);
    if (!targetDt) {
      card.classList.add("is-empty");
      card.classList.remove("is-passed", "is-today");
      if (elMeta) elMeta.textContent = "Set your Target SAT Date below to start the live timer";
      if (elDatePill) {
        elDatePill.textContent = "No date set";
        elDatePill.classList.add("is-muted");
      }
      if (elDays) elDays.textContent = "--";
      if (elHours) elHours.textContent = "--";
      if (elMins) elMins.textContent = "--";
      if (elSecs) elSecs.textContent = "--";
      return;
    }

    card.classList.remove("is-empty");
    if (elDatePill) {
      elDatePill.textContent = `${formatSatDatePretty(targetDt)} · 08:00`;
      elDatePill.classList.remove("is-muted");
    }

    const diffMs = targetDt.getTime() - Date.now();
    if (diffMs <= 0) {
      const sameDay = new Date().toDateString() === targetDt.toDateString();
      card.classList.toggle("is-today", sameDay);
      card.classList.toggle("is-passed", !sameDay);
      if (elMeta) {
        elMeta.textContent = sameDay
          ? "It's SAT test day — stay calm and crush it!"
          : "This exam date has passed — pick your next Target SAT Date below";
      }
      if (elDays) elDays.textContent = "00";
      if (elHours) elHours.textContent = "00";
      if (elMins) elMins.textContent = "00";
      if (elSecs) elSecs.textContent = "00";
      return;
    }

    card.classList.remove("is-passed", "is-today");
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;

    if (elDays) elDays.textContent = days >= 100 ? String(days) : pad2(days);
    if (elHours) elHours.textContent = pad2(hours);
    if (elMins) elMins.textContent = pad2(mins);
    if (elSecs) elSecs.textContent = pad2(secs);
    if (elMeta) {
      elMeta.textContent = days === 0
        ? "Less than 24 hours left until your SAT exam"
        : `Counting down to your SAT test morning`;
    }
  }

  function startLiveExamCountdownTicker() {
    updateLiveExamCountdown();
    if (profileCountdownInterval) return;
    profileCountdownInterval = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const panel = document.getElementById("tab-profile");
      if (panel && !panel.classList.contains("hidden")) {
        updateLiveExamCountdown();
      }
    }, 1000);
  }

  function renderProfileUI() {
    const profile = loadProfileData();
    const email = getActiveUserEmail();
    const isSignedIn = Boolean(email);

    const avatarEl = document.getElementById("profile-avatar");
    const nameHeading = document.getElementById("profile-display-name");
    const emailLabel = document.getElementById("profile-email-label");
    const syncBadge = document.getElementById("profile-sync-badge");
    const syncText = document.getElementById("profile-sync-text");
    const authActionBtn = document.getElementById("profile-auth-action-btn");

    const fallbackName = email ? email.split("@")[0] : "SAT Student";
    const shownName = (profile.displayName || "").trim() || fallbackName;

    if (avatarEl) {
      avatarEl.textContent = getInitials(profile.displayName, email);
      avatarEl.style.background = profile.avatarColor || DEFAULT_PROFILE.avatarColor;
    }
    if (nameHeading) nameHeading.textContent = shownName;
    if (emailLabel) {
      emailLabel.textContent = isSignedIn
        ? email
        : "Guest Mode — sign in to sync your progress across devices";
    }
    if (syncBadge) syncBadge.classList.toggle("is-synced", isSignedIn);
    if (syncText) syncText.textContent = isSignedIn ? "Cloud Sync Active" : "Local Only";

    if (authActionBtn) {
      authActionBtn.textContent = isSignedIn ? "Sign Out" : "Sign In / Sync";
      authActionBtn.className = isSignedIn ? "secondary-btn" : "primary-btn";
      authActionBtn.dataset.profileAuthMode = isSignedIn ? "logout" : "login";
    }

    // Form fields
    const nameInput = document.getElementById("profile-name-input");
    const scoreRange = document.getElementById("profile-target-score");
    const scoreVal = document.getElementById("profile-target-score-val");
    const dateInput = document.getElementById("profile-exam-date");
    const countdownEl = document.getElementById("profile-countdown-badge");

    if (nameInput && document.activeElement !== nameInput) {
      nameInput.value = profile.displayName || "";
    }
    const targetScore = Math.min(1600, Math.max(800, Number(profile.targetScore) || 1500));
    if (scoreRange) scoreRange.value = String(targetScore);
    if (scoreVal) scoreVal.textContent = String(targetScore);
    document.querySelectorAll("#profile-score-chips .profile-chip-btn").forEach(btn => {
      btn.classList.toggle("active", Number(btn.dataset.score) === targetScore);
    });

    if (dateInput && document.activeElement !== dateInput) {
      dateInput.value = profile.examDate || "";
    }
    if (countdownEl) {
      countdownEl.textContent = computeCountdownText(profile.examDate);
    }
    updateLiveExamCountdown(profile.examDate || "", targetScore);

    const goalMins = Number(profile.dailyGoalMinutes) || 30;
    document.querySelectorAll("#profile-daily-chips .profile-chip-btn").forEach(btn => {
      btn.classList.toggle("active", Number(btn.dataset.mins) === goalMins);
    });

    document.querySelectorAll("#profile-color-swatches .profile-swatch").forEach(sw => {
      sw.classList.toggle("active", sw.dataset.color === (profile.avatarColor || DEFAULT_PROFILE.avatarColor));
    });

    // Live study goal & stats
    const meta = loadStudyMeta();
    const todayMins = Math.floor((meta.todaySeconds || 0) / 60);
    const goalPct = Math.min(100, Math.round((todayMins / Math.max(1, goalMins)) * 100));

    const elGoalPct = document.getElementById("profile-goal-pct");
    const elGoalText = document.getElementById("profile-goal-progress-text");
    const elGoalFill = document.getElementById("profile-goal-fill");
    const elStreak = document.getElementById("profile-streak-val");
    const elTotalTime = document.getElementById("profile-stat-time");

    if (elGoalPct) elGoalPct.textContent = `${goalPct}%`;
    if (elGoalText) elGoalText.textContent = `${todayMins} min / ${goalMins} min today`;
    if (elGoalFill) elGoalFill.style.width = `${goalPct}%`;
    if (elStreak) elStreak.textContent = `${meta.streak || 1} ${(meta.streak || 1) === 1 ? "day" : "days"} streak`;
    if (elTotalTime) elTotalTime.textContent = formatMinutes(meta.totalSeconds || 0);

    // Questions solved & accuracy
    const elSolved = document.getElementById("profile-stat-solved");
    const elAcc = document.getElementById("profile-stat-acc");
    if (typeof window.getQuestionBankStats === "function") {
      const stats = window.getQuestionBankStats();
      const totalSolved = (stats.rwSolved || 0) + (stats.mathSolved || 0);
      if (elSolved) elSolved.textContent = totalSolved.toLocaleString();

      const domains = Object.values(stats.domains || {});
      let weightedSum = 0;
      let weightedCount = 0;
      domains.forEach(d => {
        if (d.acc !== null && d.solved > 0) {
          weightedSum += d.acc * d.solved;
          weightedCount += d.solved;
        }
      });
      if (elAcc) {
        elAcc.textContent = weightedCount > 0 ? `${Math.round(weightedSum / weightedCount)}%` : "—";
      }
    }

    // Vocab mastered
    const elVocab = document.getElementById("profile-stat-vocab");
    if (elVocab) {
      const domMastered = document.getElementById("vocab-stat-mastered");
      if (domMastered && domMastered.textContent.trim()) {
        elVocab.textContent = domMastered.textContent.trim();
      }
    }
  }

  function initProfile() {
    const form = document.getElementById("profile-settings-form");
    const nameInput = document.getElementById("profile-name-input");
    const scoreRange = document.getElementById("profile-target-score");
    const scoreVal = document.getElementById("profile-target-score-val");
    const dateInput = document.getElementById("profile-exam-date");
    const countdownEl = document.getElementById("profile-countdown-badge");
    const saveStatus = document.getElementById("profile-save-status");
    const resetBtn = document.getElementById("profile-reset-btn");
    const authActionBtn = document.getElementById("profile-auth-action-btn");
    const profThemeBtn = document.getElementById("profile-theme-btn");

    let draft = loadProfileData();
    let statusTimer = null;

    function flashSaved(msg) {
      if (!saveStatus) return;
      saveStatus.textContent = msg;
      saveStatus.classList.add("is-visible");
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(() => {
        saveStatus.classList.remove("is-visible");
      }, 2200);
    }

    if (scoreRange && scoreVal) {
      scoreRange.addEventListener("input", () => {
        draft.targetScore = Number(scoreRange.value) || 1500;
        scoreVal.textContent = String(draft.targetScore);
        document.querySelectorAll("#profile-score-chips .profile-chip-btn").forEach(btn => {
          btn.classList.toggle("active", Number(btn.dataset.score) === draft.targetScore);
        });
        updateLiveExamCountdown(undefined, draft.targetScore);
      });
    }

    document.querySelectorAll("#profile-score-chips .profile-chip-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.score) || 1500;
        draft.targetScore = val;
        if (scoreRange) scoreRange.value = String(val);
        if (scoreVal) scoreVal.textContent = String(val);
        document.querySelectorAll("#profile-score-chips .profile-chip-btn").forEach(b => {
          b.classList.toggle("active", b === btn);
        });
        updateLiveExamCountdown(undefined, val);
      });
    });

    document.querySelectorAll("#profile-daily-chips .profile-chip-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        draft.dailyGoalMinutes = Number(btn.dataset.mins) || 30;
        document.querySelectorAll("#profile-daily-chips .profile-chip-btn").forEach(b => {
          b.classList.toggle("active", b === btn);
        });
      });
    });

    document.querySelectorAll("#profile-color-swatches .profile-swatch").forEach(sw => {
      sw.addEventListener("click", () => {
        draft.avatarColor = sw.dataset.color || DEFAULT_PROFILE.avatarColor;
        document.querySelectorAll("#profile-color-swatches .profile-swatch").forEach(s => {
          s.classList.toggle("active", s === sw);
        });
        const avatarEl = document.getElementById("profile-avatar");
        if (avatarEl) avatarEl.style.background = draft.avatarColor;
      });
    });

    if (dateInput) {
      const onDatePick = () => {
        draft.examDate = dateInput.value || "";
        if (countdownEl) countdownEl.textContent = computeCountdownText(draft.examDate);
        updateLiveExamCountdown(draft.examDate, undefined);
      };
      dateInput.addEventListener("change", onDatePick);
      dateInput.addEventListener("input", onDatePick);
    }

    if (form) {
      form.addEventListener("submit", e => {
        e.preventDefault();
        draft.displayName = nameInput ? nameInput.value.trim() : "";
        draft.targetScore = scoreRange ? Number(scoreRange.value) || 1500 : draft.targetScore;
        draft.examDate = dateInput ? dateInput.value || "" : draft.examDate;
        saveProfileData(draft);
        profileCountdownDateOverride = null;
        profileCountdownScoreOverride = null;
        renderProfileUI();
        window.__satPlanSyncedFromProfile = false;
        window.dispatchEvent(new CustomEvent("sat:profile-updated", { detail: { ...draft } }));
        flashSaved(window.__satPlanSyncedFromProfile ? "Saved & Study Plan updated ✓" : "Profile saved ✓");
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        draft = { ...DEFAULT_PROFILE };
        saveProfileData(draft);
        profileCountdownDateOverride = null;
        profileCountdownScoreOverride = null;
        renderProfileUI();
        window.dispatchEvent(new CustomEvent("sat:profile-updated", { detail: { ...draft } }));
        flashSaved("Reset to defaults");
      });
    }

    if (authActionBtn) {
      authActionBtn.addEventListener("click", () => {
        const mode = authActionBtn.dataset.profileAuthMode;
        if (mode === "logout") {
          try { localStorage.removeItem("sat_auth_user_v1"); } catch (e) {}
          const outBtn =
            document.querySelector("#auth-widget #auth-logout-btn") ||
            Array.from(document.querySelectorAll("#auth-widget button")).find(b =>
              /sign\s*out|log\s*out/i.test(b.textContent || "")
            );
          if (outBtn) {
            outBtn.click();
            setTimeout(renderProfileUI, 350);
          }
        } else {
          if (typeof window.openAuthModal === "function") {
            window.openAuthModal("login");
          } else {
            const inBtn = document.querySelector("#auth-widget #auth-open-btn");
            if (inBtn) inBtn.click();
          }
        }
      });
    }

    if (profThemeBtn) {
      profThemeBtn.addEventListener("click", () => {
        const sideTheme = document.getElementById("theme-toggle-btn");
        if (sideTheme) sideTheme.click();
      });
    }

    // Clicking Gmail pill inside app.html sidebar opens Profile tab
    document.addEventListener("click", e => {
      const pill = e.target && e.target.closest ? e.target.closest("#auth-widget .auth-user-pill, #auth-cached-slot .auth-user-pill") : null;
      if (pill) {
        switchTab("profile", true);
      }
    });

    window.addEventListener("sat:bank-updated", renderProfileUI);
    window.addEventListener("sat:vocab-loaded", renderProfileUI);
    window.addEventListener("sat:history-updated", renderProfileUI);
    window.addEventListener("sat:auth-changed", renderProfileUI);
    window.addEventListener("sat:plan-synced-profile", () => {
      draft = loadProfileData();
      profileCountdownDateOverride = null;
      profileCountdownScoreOverride = null;
      renderProfileUI();
    });

    renderProfileUI();
    startLiveExamCountdownTicker();
    setTimeout(renderProfileUI, 800);
  }

  window.addEventListener("DOMContentLoaded", () => {
    initSidebarSvgIcons();
    initThemeToggle();
    initTabs();
    initStudyTracker();
    initDailyPlan();
    initPracticeModules();
    stripActionButtonArrows();
    initQuestionBankEnhancements();
    initSidebarHomeLink();
    initProfile();
    initUrlAuthAction();
    initUrlVocabMode();
    cleanUrlTabParam();
  });
})();
