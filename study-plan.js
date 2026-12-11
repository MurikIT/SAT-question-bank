/* ==========================================================================
   SAT Prep — Personalized Study Plan Generator, Test Day Planner & Dashboard Launcher
   Synced two-way with Profile (Target SAT Score, Target SAT Date, Daily Study Goal)
   ========================================================================== */

(function () {
  const PLAN_STORAGE_KEY = "sat_custom_study_plan_v1";
  const DAILY_PLAN_KEY = "sat_daily_plan_v1";
  const PROFILE_STORAGE_KEY = "sat_profile_v1";
  const ACTIVE_TAB_KEY = "sat_active_tab_v1";

  const STUDY_PLAN_SVG_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/></svg>';

  const RW_DOMAINS = [
    { code: "CAS", label: "Craft and Structure" },
    { code: "INI", label: "Information and Ideas" },
    { code: "SEC", label: "Standard English Conventions" },
    { code: "EOI", label: "Expression of Ideas" }
  ];

  const MATH_DOMAINS = [
    { code: "ALG", label: "Algebra" },
    { code: "ADV", label: "Advanced Math" },
    { code: "PSD", label: "Problem-Solving & Data Analysis" },
    { code: "GEO", label: "Geometry & Trigonometry" }
  ];

  let selectedDayIndex = 0;
  let isEditingConfig = false;

  /* ---------- 1. Стили (Study Plan + обновлённый виджет Dashboard) ---------- */
  function injectStudyPlanStyles() {
    if (document.getElementById("study-plan-styles")) return;
    const style = document.createElement("style");
    style.id = "study-plan-styles";
    style.textContent = `
      /* Убираем форму с кнопкой Add на Dashboard */
      #daily-plan-form {
        display: none !important;
      }

      /* Запрещаем горизонтальный скроллбар в списке задач на Dashboard */
      #daily-plan-list {
        overflow-x: hidden !important;
        overflow-y: auto;
      }

      /* Кликабельные задачи на Dashboard */
      #daily-plan-list .daily-plan-item.sp-dash-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 11px;
        border-radius: 12px;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }

      #daily-plan-list .daily-plan-item.sp-dash-item:hover {
        border-color: #93c5fd;
        background: #eff6ff;
      }

      #daily-plan-list .sp-dash-left {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        flex: 1;
      }

      #daily-plan-list .sp-dash-check {
        width: 17px;
        height: 17px;
        accent-color: #16a34a;
        cursor: pointer;
        flex-shrink: 0;
      }

      #daily-plan-list .sp-dash-text {
        font-size: 13.5px;
        font-weight: 600;
        color: #1e293b;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      #daily-plan-list .daily-plan-item.done .sp-dash-text {
        text-decoration: line-through;
        color: #94a3b8;
      }

      #daily-plan-list .sp-dash-go {
        padding: 5px 11px;
        border-radius: 9px;
        border: none;
        background: #2563eb;
        color: #ffffff;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
      }

      #daily-plan-list .daily-plan-item.done .sp-dash-go {
        background: #e2e8f0;
        color: #475569;
      }

      .sp-dash-footer {
        margin-top: 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 12.5px;
        color: #64748b;
      }

      .sp-dash-open-btn {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #1d4ed8;
        font-size: 12.5px;
        font-weight: 700;
        padding: 6px 12px;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .sp-dash-open-btn:hover {
        background: #eff6ff;
        border-color: #93c5fd;
      }

      /* Вкладка Study Plan */
      #tab-studyplan.active {
        height: 100%;
        overflow-y: auto;
        padding-right: 4px;
      }

      .sp-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 14px;
        flex-wrap: wrap;
        margin-bottom: 18px;
      }

      .sp-header-actions {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
      }

      .sp-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 22px;
        padding: 22px 24px;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
        margin-bottom: 18px;
      }

      .sp-card-title {
        margin: 0 0 6px;
        font-size: 19px;
        font-weight: 800;
        color: #0f172a;
      }

      .sp-card-sub {
        margin: 0 0 18px;
        font-size: 13.5px;
        color: #64748b;
      }

      .sp-mode-switch {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        margin-bottom: 20px;
      }

      .sp-mode-btn {
        text-align: left;
        padding: 13px 16px;
        border-radius: 14px;
        border: 1.5px solid #cbd5e1;
        background: #f8fafc;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .sp-mode-btn:hover {
        border-color: #93c5fd;
      }

      .sp-mode-btn.active {
        border-color: #2563eb;
        background: #eff6ff;
        box-shadow: 0 4px 14px rgba(37, 99, 235, 0.14);
      }

      .sp-mode-title {
        display: block;
        font-size: 14px;
        font-weight: 800;
        color: #0f172a;
        margin-bottom: 2px;
      }

      .sp-mode-desc {
        display: block;
        font-size: 12px;
        color: #64748b;
      }

      .sp-auto-banner {
        padding: 14px 16px;
        border-radius: 14px;
        background: linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%);
        border: 1px solid #bfdbfe;
        margin-bottom: 18px;
        font-size: 13.5px;
        color: #1e293b;
        line-height: 1.55;
      }

      .sp-auto-banner strong {
        color: #1d4ed8;
      }

      .sp-form-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 18px 24px;
        margin-bottom: 18px;
      }

      .sp-field {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .sp-field.full-span {
        grid-column: 1 / -1;
      }

      .sp-field.is-hidden {
        display: none;
      }

      .sp-label {
        font-size: 13px;
        font-weight: 700;
        color: #334155;
      }

      .sp-label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .sp-score-val {
        font-size: 15px;
        font-weight: 800;
        color: #2563eb;
      }

      .sp-range {
        width: 100%;
        accent-color: #2563eb;
        cursor: pointer;
      }

      .sp-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .sp-chip {
        padding: 8px 13px;
        border-radius: 12px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #334155;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .sp-chip:hover {
        border-color: #94a3b8;
        background: #f1f5f9;
      }

      .sp-chip.active {
        background: #2563eb;
        border-color: #1d4ed8;
        color: #ffffff;
        box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
      }

      .sp-select,
      .sp-date-input {
        width: 100%;
        padding: 10px 14px;
        border-radius: 12px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #0f172a;
        font-size: 13.5px;
        font-weight: 600;
        outline: none;
        cursor: pointer;
      }

      .sp-toggles {
        display: flex;
        flex-wrap: wrap;
        gap: 12px 22px;
        padding: 14px 16px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
      }

      .sp-toggle-item {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 13.5px;
        font-weight: 600;
        color: #1e293b;
        cursor: pointer;
        user-select: none;
      }

      .sp-toggle-item input {
        width: 16px;
        height: 16px;
        accent-color: #2563eb;
        cursor: pointer;
      }

      .sp-form-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        padding-top: 14px;
        border-top: 1px solid #e2e8f0;
      }

      .sp-sync-note {
        font-size: 12.5px;
        color: #64748b;
        font-weight: 600;
      }

      /* KPI Bar */
      .sp-summary-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 16px;
      }

      .sp-kpi {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 14px 16px;
      }

      .sp-kpi-val {
        font-size: 20px;
        font-weight: 800;
        color: #0f172a;
        line-height: 1.2;
      }

      .sp-kpi-lbl {
        margin-top: 4px;
        font-size: 12px;
        color: #64748b;
        font-weight: 600;
      }

      .sp-progress-bar {
        width: 100%;
        height: 9px;
        border-radius: 999px;
        background: #e2e8f0;
        overflow: hidden;
      }

      .sp-progress-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #2563eb, #16a34a);
        transition: width 0.25s ease;
      }

      /* Day selector strip */
      .sp-days-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 4px 2px 12px;
        margin-bottom: 14px;
        scrollbar-width: thin;
      }

      .sp-day-pill {
        flex: 0 0 auto;
        min-width: 82px;
        padding: 10px 12px;
        border-radius: 14px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        transition: all 0.15s ease;
      }

      .sp-day-pill:hover {
        border-color: #94a3b8;
        transform: translateY(-1px);
      }

      .sp-day-pill.active {
        background: #2563eb;
        border-color: #1d4ed8;
        color: #ffffff;
        box-shadow: 0 6px 16px rgba(37, 99, 235, 0.25);
      }

      .sp-day-pill.is-complete:not(.active) {
        background: #f0fdf4;
        border-color: #86efac;
        color: #166534;
      }

      .sp-day-num {
        font-size: 13px;
        font-weight: 800;
      }

      .sp-day-meta {
        font-size: 11px;
        opacity: 0.85;
        font-weight: 600;
      }

      /* Task list */
      .sp-day-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;
      }

      .sp-day-title {
        margin: 0;
        font-size: 18px;
        font-weight: 800;
        color: #0f172a;
      }

      .sp-day-sub {
        font-size: 13px;
        color: #64748b;
        margin-top: 2px;
      }

      .sp-tasks-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sp-task-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding: 14px 16px;
        border-radius: 16px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        transition: border-color 0.15s, background-color 0.15s;
      }

      .sp-task-row.is-done {
        background: #f0fdf4;
        border-color: #bbf7d0;
      }

      .sp-task-left {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        min-width: 0;
        flex: 1;
      }

      .sp-task-check {
        width: 19px;
        height: 19px;
        margin-top: 2px;
        accent-color: #16a34a;
        cursor: pointer;
        flex-shrink: 0;
      }

      .sp-task-info {
        min-width: 0;
        flex: 1;
      }

      .sp-task-badges {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-bottom: 4px;
      }

      .sp-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
      }

      .sp-badge.rw { background: #dbeafe; color: #1d4ed8; }
      .sp-badge.math { background: #ede9fe; color: #6d28d9; }
      .sp-badge.module { background: #fef3c7; color: #92400e; }
      .sp-badge.vocab { background: #dcfce7; color: #15803d; }
      .sp-badge.review { background: #fee2e2; color: #b91c1c; }
      .sp-badge.hard { background: #ffedd5; color: #c2410c; }

      .sp-task-time {
        font-size: 11.5px;
        font-weight: 600;
        color: #64748b;
      }

      .sp-task-title {
        font-size: 14.5px;
        font-weight: 700;
        color: #0f172a;
        line-height: 1.35;
      }

      .sp-task-row.is-done .sp-task-title {
        text-decoration: line-through;
        color: #64748b;
      }

      .sp-task-desc {
        font-size: 12.5px;
        color: #64748b;
        margin-top: 2px;
      }

      .sp-launch-btn {
        padding: 8px 15px;
        border-radius: 12px;
        border: none;
        background: #2563eb;
        color: #ffffff;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: filter 0.15s, transform 0.15s;
      }

      .sp-launch-btn:hover {
        filter: brightness(1.06);
        transform: translateY(-1px);
      }

      .sp-task-row.is-done .sp-launch-btn {
        background: #e2e8f0;
        color: #334155;
      }

      .sp-toast {
        font-size: 12.5px;
        font-weight: 700;
        color: #15803d;
        background: #dcfce7;
        border: 1px solid #86efac;
        padding: 6px 12px;
        border-radius: 999px;
      }

      /* Dark theme */
      body.dark-theme .sp-card {
        background: #1e293b;
        border-color: #334155;
      }
      body.dark-theme .sp-card-title,
      body.dark-theme .sp-day-title,
      body.dark-theme .sp-kpi-val,
      body.dark-theme .sp-task-title,
      body.dark-theme .sp-mode-title,
      body.dark-theme #daily-plan-list .sp-dash-text {
        color: #f8fafc;
      }
      body.dark-theme .sp-label,
      body.dark-theme .sp-toggle-item,
      body.dark-theme .sp-auto-banner {
        color: #e2e8f0;
      }
      body.dark-theme .sp-score-val {
        color: #60a5fa;
      }
      body.dark-theme .sp-card-sub,
      body.dark-theme .sp-day-sub,
      body.dark-theme .sp-kpi-lbl,
      body.dark-theme .sp-task-desc,
      body.dark-theme .sp-task-time,
      body.dark-theme .sp-mode-desc,
      body.dark-theme .sp-dash-footer,
      body.dark-theme .sp-sync-note {
        color: #94a3b8;
      }
      body.dark-theme .sp-kpi,
      body.dark-theme .sp-toggles,
      body.dark-theme .sp-task-row,
      body.dark-theme .sp-mode-btn {
        background: #0f172a;
        border-color: #334155;
      }
      body.dark-theme .sp-mode-btn.active {
        background: #172554;
        border-color: #3b82f6;
      }
      body.dark-theme .sp-auto-banner {
        background: linear-gradient(135deg, #172554 0%, #0f291e 100%);
        border-color: #1d4ed8;
      }
      body.dark-theme .sp-auto-banner strong {
        color: #93c5fd;
      }
      body.dark-theme .sp-task-row.is-done {
        background: #0f291e;
        border-color: #166534;
      }
      body.dark-theme .sp-chip,
      body.dark-theme .sp-select,
      body.dark-theme .sp-date-input,
      body.dark-theme .sp-day-pill,
      body.dark-theme .sp-dash-open-btn {
        background: #0f172a;
        border-color: #334155;
        color: #e2e8f0;
      }
      body.dark-theme .sp-chip.active,
      body.dark-theme .sp-day-pill.active {
        background: #2563eb;
        border-color: #3b82f6;
        color: #ffffff;
      }
      body.dark-theme .sp-day-pill.is-complete:not(.active) {
        background: #0f291e;
        border-color: #166534;
        color: #86efac;
      }
      body.dark-theme .sp-progress-bar {
        background: #334155;
      }
      body.dark-theme .sp-form-footer {
        border-top-color: #334155;
      }
      body.dark-theme .sp-task-row.is-done .sp-launch-btn,
      body.dark-theme #daily-plan-list .daily-plan-item.done .sp-dash-go {
        background: #334155;
        color: #e2e8f0;
      }
      body.dark-theme #daily-plan-list .daily-plan-item.sp-dash-item:hover {
        background: #1e293b;
        border-color: #3b82f6;
      }

      @media (max-width: 860px) {
        .sp-form-grid,
        .sp-summary-grid,
        .sp-mode-switch {
          grid-template-columns: 1fr 1fr;
        }
        .sp-task-row {
          flex-direction: column;
          align-items: stretch;
        }
        .sp-launch-btn {
          width: 100%;
        }
      }
      @media (max-width: 560px) {
        .sp-form-grid,
        .sp-summary-grid,
        .sp-mode-switch {
          grid-template-columns: 1fr;
        }
      }
    `;
    document.head.appendChild(style);
  }

  /* ---------- 2. Даты, профиль и хранилище ---------- */
  function getTodayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function addDaysIso(startIso, offset) {
    const parts = startIso.split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, (parts[2] || 1) + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function diffDaysIso(fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    const a = fromIso.split("-").map(Number);
    const b = toIso.split("-").map(Number);
    const d1 = new Date(a[0], (a[1] || 1) - 1, a[2] || 1);
    const d2 = new Date(b[0], (b[1] || 1) - 1, b[2] || 1);
    return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
  }

  function formatShortDate(iso) {
    if (!iso) return "";
    const parts = iso.split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function readProfileGoals() {
    const defaults = {
      displayName: "",
      targetScore: 1500,
      examDate: "",
      dailyGoalMinutes: 30,
      avatarColor: "#2563eb"
    };
    try {
      const raw = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || "null");
      if (raw && typeof raw === "object") {
        return { ...defaults, ...raw };
      }
    } catch (e) {}
    return defaults;
  }

  function writeProfileGoalsFromPlan(updates) {
    const current = readProfileGoals();
    const next = { ...current };
    let changed = false;

    if (updates.examDate && /^\d{4}-\d{2}-\d{2}$/.test(updates.examDate) && next.examDate !== updates.examDate) {
      next.examDate = updates.examDate;
      changed = true;
    }
    if (updates.targetScore) {
      const clamped = Math.min(1600, Math.max(800, Math.round(Number(updates.targetScore) / 10) * 10));
      if (next.targetScore !== clamped) {
        next.targetScore = clamped;
        changed = true;
      }
    }
    if (updates.dailyGoalMinutes) {
      const mins = Number(updates.dailyGoalMinutes);
      if ([15, 30, 45, 60, 90].includes(mins) && next.dailyGoalMinutes !== mins) {
        next.dailyGoalMinutes = mins;
        changed = true;
      }
    }

    if (changed) {
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {}
      window.dispatchEvent(new CustomEvent("sat:plan-synced-profile", { detail: next }));
    }
  }

  function estimateBaselineScore() {
    try {
      if (typeof window.getQuestionBankStats === "function") {
        const stats = window.getQuestionBankStats();
        const domains = Object.values(stats?.domains || {});
        let weighted = 0;
        let solved = 0;
        domains.forEach(d => {
          if (d.acc !== null && d.solved > 0) {
            weighted += d.acc * d.solved;
            solved += d.solved;
          }
        });
        if (solved >= 10) {
          const avgAcc = weighted / solved; // 0..100
          const est = Math.round((440 + avgAcc * 11.4) / 10) * 10;
          return { score: Math.min(1560, Math.max(800, est)), fromHistory: true, avgAcc: Math.round(avgAcc) };
        }
      }
    } catch (e) {}
    return { score: 1200, fromHistory: false, avgAcc: null };
  }

  function loadPlan() {
    try {
      const raw = localStorage.getItem(PLAN_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.days) && parsed.days.length > 0) {
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function savePlan(plan) {
    localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(plan));
  }

  /* ---------- 3. Авто-расчёт плана по Target SAT Date, Target SAT Score и Daily Goal ---------- */
  function computeAutoRecommendation(testDateIso, targetScoreRaw, dailyGoalMinsRaw) {
    const today = getTodayIso();
    const rawDays = testDateIso ? diffDaysIso(today, testDateIso) : 21;
    const daysUntilTest = Math.max(1, rawDays > 0 ? rawDays : 14);
    const planDays = Math.min(45, Math.max(1, daysUntilTest));

    const targetScore = Math.min(1600, Math.max(800, Number(targetScoreRaw) || 1500));
    const dailyGoalMinutes = Number(dailyGoalMinsRaw) || 30;
    const baseline = estimateBaselineScore();
    const scoreGap = Math.max(40, targetScore - baseline.score);
    const weeks = Math.max(daysUntilTest / 7, 0.5);
    const ptsPerWeek = Math.round(scoreGap / weeks);

    // Уровень сложности по целевому баллу
    let tier = "foundation";
    let tierLabel = "Core Mastery";
    let hardFreq = "none";
    if (targetScore >= 1500) {
      tier = "elite";
      tierLabel = targetScore >= 1550 ? "1550+ Elite Tier" : "1500+ Top Tier";
      hardFreq = targetScore >= 1550 || daysUntilTest <= 10 ? "every2" : "every3";
    } else if (targetScore >= 1350) {
      tier = "high";
      tierLabel = "1350–1490 High Tier";
      hardFreq = "every3";
    }

    // Интенсивность учитывает и Daily Study Goal из Profile, и срочность до даты экзамена
    let intensity = "standard";
    let moduleFreq = "every2";
    let moduleFormat = "mixed";
    let paceLabel = "Standard (~45–60m/day)";
    let modLabel = "Adaptive module every 2 days";
    const isFinalWeek = daysUntilTest <= 7;

    if (dailyGoalMinutes >= 75 || (ptsPerWeek >= 65 && dailyGoalMinutes >= 45) || (isFinalWeek && targetScore >= 1500 && dailyGoalMinutes >= 45)) {
      intensity = "intensive";
      moduleFreq = "daily";
      moduleFormat = isFinalWeek ? "mixed" : "mixed";
      paceLabel = `Intensive (${dailyGoalMinutes}m+ goal)`;
      modLabel = "Daily adaptive modules";
    } else if (dailyGoalMinutes <= 25 && !isFinalWeek && targetScore < 1500) {
      intensity = "light";
      moduleFreq = "weekly";
      moduleFormat = "express";
      paceLabel = `Light (~${dailyGoalMinutes}m/day)`;
      modLabel = "Weekly express adaptive module";
    } else if (dailyGoalMinutes <= 35 && !isFinalWeek) {
      intensity = "light";
      moduleFreq = targetScore >= 1450 ? "every2" : "weekly";
      moduleFormat = "express";
      paceLabel = `Focused (~${dailyGoalMinutes}m/day)`;
      modLabel = targetScore >= 1450 ? "Express module every 2 days" : "Weekly adaptive module";
    } else if (isFinalWeek) {
      intensity = dailyGoalMinutes <= 30 ? "light" : "standard";
      moduleFreq = targetScore >= 1450 ? "daily" : "every2";
      moduleFormat = dailyGoalMinutes <= 35 ? "express" : "mixed";
      paceLabel = `Final-Week Sprint (~${dailyGoalMinutes}m/day)`;
      modLabel = moduleFreq === "daily" ? "Daily adaptive sprints" : "Adaptive sprint every 2 days";
    }

    return {
      daysUntilTest,
      planDays,
      targetScore,
      baselineScore: baseline.score,
      baselineFromHistory: baseline.fromHistory,
      scoreGap,
      ptsPerWeek,
      dailyGoalMinutes,
      tier,
      tierLabel,
      hardFreq,
      isFinalWeek,
      intensity,
      moduleFreq,
      moduleFormat,
      paceLabel,
      modLabel
    };
  }

  /* ---------- 4. Генератор Study Plan ---------- */
  function getOrderedDomains(section, prioritizeWeak) {
    const base = section === "Math" ? MATH_DOMAINS.slice() : RW_DOMAINS.slice();
    if (!prioritizeWeak || typeof window.getQuestionBankStats !== "function") {
      return base;
    }
    try {
      const stats = window.getQuestionBankStats();
      const domMap = stats?.domains || {};
      return base.sort((a, b) => {
        const accA = domMap[a.code]?.acc;
        const accB = domMap[b.code]?.acc;
        const scoreA = accA === null || accA === undefined ? 101 : accA;
        const scoreB = accB === null || accB === undefined ? 101 : accB;
        return scoreA - scoreB;
      });
    } catch (e) {
      return base;
    }
  }

  function generateStudyPlan(rawPrefs, previousPlan = null) {
    const startDate = getTodayIso();
    const prefs = { ...rawPrefs };
    const targetScore = Math.min(1600, Math.max(800, Number(prefs.targetScore) || 1500));
    const dailyGoalMinutes = Number(prefs.dailyGoalMinutes) || 30;
    prefs.targetScore = targetScore;
    prefs.dailyGoalMinutes = dailyGoalMinutes;

    const rec = computeAutoRecommendation(prefs.testDate, targetScore, dailyGoalMinutes);
    prefs.hardFreq = rec.hardFreq;
    prefs.tierLabel = rec.tierLabel;

    // Если включён Auto-режим — подставляем рекомендованные параметры из Profile / Test Day / Target Score
    if (prefs.planMode === "auto") {
      prefs.duration = rec.planDays;
      prefs.intensity = rec.intensity;
      prefs.moduleFreq = rec.moduleFreq;
      prefs.moduleFormat = rec.moduleFormat;
    }

    const totalDays = Math.min(45, Math.max(1, Number(prefs.duration) || 14));
    const focus = prefs.focus || "balanced";
    const intensity = prefs.intensity || "standard";
    const moduleFreq = prefs.moduleFreq || "daily";
    const moduleFormat = prefs.moduleFormat || "mixed";
    const hardFreq = prefs.hardFreq || "none";
    const includeVocab = Boolean(prefs.includeVocab);
    const includeMissed = Boolean(prefs.includeMissed);
    const prioritizeWeak = Boolean(prefs.prioritizeWeak);

    // Сохраняем отметки о выполненных задачах при авто-пересборке из Профиля
    const prevDoneByDateAndCat = new Map();
    const prevDoneById = new Set();
    if (previousPlan && Array.isArray(previousPlan.days)) {
      previousPlan.days.forEach(d => {
        (d.tasks || []).forEach(t => {
          if (t.done) {
            prevDoneById.add(t.id);
            if (d.date && t.category) {
              prevDoneByDateAndCat.set(`${d.date}:${t.category}`, true);
            }
          }
        });
      });
    }

    const rwOrder = getOrderedDomains("RW", prioritizeWeak);
    const mathOrder = getOrderedDomains("Math", prioritizeWeak);

    const qCountMap = { light: 10, standard: 15, intensive: 20 };
    const qPerDrill = qCountMap[intensity] || 15;

    const days = [];
    let rwCursor = 0;
    let mathCursor = 0;
    let modSectionToggle = focus === "math_heavy" || focus === "math_only" ? "Math" : "RW";

    const nextRwDomain = () => {
      const d = rwOrder[rwCursor % rwOrder.length];
      rwCursor += 1;
      return d;
    };
    const nextMathDomain = () => {
      const d = mathOrder[mathCursor % mathOrder.length];
      mathCursor += 1;
      return d;
    };

    const pickModuleSection = (dayNum) => {
      if (focus === "rw_only") return "RW";
      if (focus === "math_only") return "Math";
      if (focus === "rw_heavy") return dayNum % 3 === 0 ? "Math" : "RW";
      if (focus === "math_heavy") return dayNum % 3 === 0 ? "RW" : "Math";
      const sec = modSectionToggle;
      modSectionToggle = modSectionToggle === "RW" ? "Math" : "RW";
      return sec;
    };

    const wasDone = (id, dateIso, category) =>
      prevDoneById.has(id) || prevDoneByDateAndCat.has(`${dateIso}:${category}`);

    for (let i = 0; i < totalDays; i++) {
      const dayNum = i + 1;
      const dateIso = addDaysIso(startDate, i);
      const tasks = [];

      const isFinalPrepDay = totalDays >= 3 && dayNum === totalDays && prefs.testDate && diffDaysIso(dateIso, prefs.testDate) <= 1;
      const isWeeklyMockDay = dayNum % 7 === 0 || (dayNum === totalDays && totalDays >= 5 && !isFinalPrepDay);
      const shouldAddModule =
        !isFinalPrepDay &&
        (moduleFreq === "daily" ||
          (moduleFreq === "every2" && dayNum % 2 === 1) ||
          (moduleFreq === "weekly" && isWeeklyMockDay));

      if (shouldAddModule) {
        const modSec = pickModuleSection(dayNum);
        const useFull =
          moduleFormat === "full" ||
          (moduleFormat === "mixed" && isWeeklyMockDay);

        if (useFull) {
          const cnt = modSec === "Math" ? 22 : 27;
          const timerSec = modSec === "Math" ? 2100 : 1920;
          const mins = modSec === "Math" ? "2 × 35 min" : "2 × 32 min";
          const tid = `d${dayNum}_mod`;
          tasks.push({
            id: tid,
            category: "module",
            badge: "Adaptive Module",
            title: `Full ${modSec === "Math" ? "Math" : "R&W"} Adaptive Module`,
            desc: `${cnt} + ${cnt} Qs · ${mins} · Bluebook exam mode`,
            minutes: modSec === "Math" ? 70 : 64,
            done: wasDone(tid, dateIso, "module"),
            action: {
              type: "module",
              section: modSec,
              countPerModule: cnt,
              timerSeconds: timerSec,
              title: `Day ${dayNum} · ${modSec === "Math" ? "Math" : "R&W"} Adaptive Module`
            }
          });
        } else {
          const cnt = modSec === "Math" ? 10 : 12;
          const timerSec = modSec === "Math" ? 960 : 840;
          const mins = modSec === "Math" ? "2 × 16 min" : "2 × 14 min";
          const tid = `d${dayNum}_mod`;
          tasks.push({
            id: tid,
            category: "module",
            badge: "Express Module",
            title: `Express ${modSec === "Math" ? "Math" : "R&W"} Adaptive Sprint`,
            desc: `${cnt} + ${cnt} Qs · ${mins} · Quick 2-stage adaptive routing`,
            minutes: modSec === "Math" ? 32 : 28,
            done: wasDone(tid, dateIso, "module"),
            action: {
              type: "module",
              section: modSec,
              countPerModule: cnt,
              timerSeconds: timerSec,
              title: `Day ${dayNum} · Express ${modSec === "Math" ? "Math" : "R&W"} Sprint`
            }
          });
        }
      }

      // Накануне экзамена — лёгкий разминочный день без перегрузки
      if (isFinalPrepDay) {
        const tidRev = `d${dayNum}_final_review`;
        tasks.push({
          id: tidRev,
          category: "review",
          badge: "Pre-Exam Warmup",
          title: "Light Mistake Review & Formula Check",
          desc: "Review missed questions calmly and stay fresh for SAT morning",
          minutes: 15,
          done: wasDone(tidRev, dateIso, "review"),
          action: { type: "missed" }
        });

        if (includeVocab && focus !== "math_only") {
          const tidVoc = `d${dayNum}_final_vocab`;
          tasks.push({
            id: tidVoc,
            category: "vocab",
            badge: "Vocabulary",
            title: "Quick Vocab Warmup · 10 Flashcards",
            desc: "Light review of high-yield SAT words before test day",
            minutes: 8,
            done: wasDone(tidVoc, dateIso, "vocab"),
            action: { type: "vocab", mode: "flashcards" }
          });
        }

        days.push({ day: dayNum, date: dateIso, tasks });
        continue;
      }

      const drillSections = [];
      if (focus === "rw_only") {
        drillSections.push("RW");
        if (intensity !== "light") drillSections.push("RW");
      } else if (focus === "math_only") {
        drillSections.push("Math");
        if (intensity !== "light") drillSections.push("Math");
      } else if (focus === "rw_heavy") {
        drillSections.push("RW");
        if (intensity === "intensive") {
          drillSections.push("RW", "Math");
        } else if (intensity === "standard") {
          drillSections.push(dayNum % 2 === 1 ? "Math" : "RW");
        } else if (dayNum % 3 === 0) {
          drillSections[0] = "Math";
        }
      } else if (focus === "math_heavy") {
        drillSections.push("Math");
        if (intensity === "intensive") {
          drillSections.push("Math", "RW");
        } else if (intensity === "standard") {
          drillSections.push(dayNum % 2 === 1 ? "RW" : "Math");
        } else if (dayNum % 3 === 0) {
          drillSections[0] = "RW";
        }
      } else {
        if (intensity === "light") {
          drillSections.push(dayNum % 2 === 1 ? "RW" : "Math");
        } else if (intensity === "standard") {
          drillSections.push("RW", "Math");
        } else {
          drillSections.push("RW", "Math", dayNum % 2 === 1 ? "RW" : "Math");
        }
      }

      drillSections.forEach((sec, idx) => {
        const dom = sec === "Math" ? nextMathDomain() : nextRwDomain();
        const mins = Math.round(qPerDrill * (sec === "Math" ? 1.5 : 1.2));
        const tid = `d${dayNum}_drill_${idx}`;
        const cat = sec === "Math" ? "math" : "rw";
        tasks.push({
          id: tid,
          category: cat,
          badge: sec === "Math" ? "Math Drill" : "R&W Drill",
          title: `${dom.label} · ${qPerDrill} Qs`,
          desc: `Targeted ${sec === "Math" ? "SAT Math" : "Reading & Writing"} practice with instant explanations`,
          minutes: mins,
          done: wasDone(tid, dateIso, cat),
          action: {
            type: "topic",
            section: sec,
            domain: dom.code,
            limit: qPerDrill
          }
        });
      });

      // Целевой балл 1350+ / 1500+ автоматически включает Hardest Drills
      const addHardDrill =
        (hardFreq === "every2" && dayNum % 2 === 0) ||
        (hardFreq === "every3" && dayNum % 3 === 0) ||
        (targetScore >= 1550 && totalDays <= 7 && dayNum % 2 === 1);

      if (addHardDrill) {
        const hardLimit = targetScore >= 1550 ? 15 : 12;
        const tidHard = `d${dayNum}_hard`;
        tasks.push({
          id: tidHard,
          category: "hard",
          badge: `Target ${targetScore}+`,
          title: `Hardest SAT Drills · ${hardLimit} Qs`,
          desc: `High-difficulty Module 2 Upper Track questions calibrated for ${targetScore}+`,
          minutes: Math.round(hardLimit * 1.4),
          done: wasDone(tidHard, dateIso, "hard"),
          action: { type: "hard", limit: hardLimit }
        });
      }

      if (includeMissed && (intensity === "intensive" || dayNum % 2 === 0 || totalDays <= 7)) {
        const tidMis = `d${dayNum}_missed`;
        tasks.push({
          id: tidMis,
          category: "review",
          badge: "Error Review",
          title: "Review Missed Questions",
          desc: "Retry questions you previously answered incorrectly to lock in concepts",
          minutes: 10,
          done: wasDone(tidMis, dateIso, "review"),
          action: { type: "missed" }
        });
      }

      if (includeVocab && focus !== "math_only") {
        const useBlitz = dayNum % 2 === 0;
        const tidVoc = `d${dayNum}_vocab`;
        tasks.push({
          id: tidVoc,
          category: "vocab",
          badge: "Vocabulary",
          title: useBlitz ? "Context Blitz · 2 Rounds" : "SAT Vocab Flashcards · 15 Words",
          desc: useBlitz
            ? "Practice high-frequency SAT words in sentence context"
            : "Review new & learning words using 3D flashcards",
          minutes: 10,
          done: wasDone(tidVoc, dateIso, "vocab"),
          action: { type: "vocab", mode: useBlitz ? "blitz" : "flashcards" }
        });
      }

      days.push({
        day: dayNum,
        date: dateIso,
        tasks
      });
    }

    return {
      createdAt: startDate,
      syncedDayIndex: 0,
      prefs,
      days
    };
  }

  /* ---------- 5. Запуск задачи (из Study Plan и с Dashboard) ---------- */
  function launchTask(task) {
    if (!task || !task.action) return;
    const act = task.action;

    if (act.type === "module" && typeof window.startAdaptiveModule === "function") {
      window.startAdaptiveModule({
        section: act.section,
        domains: null,
        countPerModule: act.countPerModule,
        timerSeconds: act.timerSeconds,
        mode: "random",
        seed: null,
        totalModules: 2,
        selectedModule: "both",
        title: act.title
      });
      return;
    }

    if (act.type === "topic" && typeof window.startTopicQuickSession === "function") {
      window.startTopicQuickSession(act.section, act.domain, act.limit || 15);
      return;
    }

    if (act.type === "hard" && typeof window.startHardestDrillsSession === "function") {
      window.startHardestDrillsSession(act.limit || 15);
      return;
    }

    if (act.type === "section" && typeof window.openSectionSetup === "function") {
      window.openSectionSetup(act.section);
      return;
    }

    if (act.type === "missed" && typeof window.startMissedQuestionsSession === "function") {
      const stats = typeof window.getQuestionBankStats === "function" ? window.getQuestionBankStats() : null;
      if (stats && stats.missedCount === 0 && typeof window.startUnsolvedQuestionsSession === "function") {
        window.startUnsolvedQuestionsSession(15);
      } else {
        window.startMissedQuestionsSession();
      }
      return;
    }

    if (act.type === "vocab") {
      const vocabTabBtn = document.querySelector('.nav-tab-btn[data-tab="vocab"]');
      if (vocabTabBtn) vocabTabBtn.click();
      setTimeout(() => {
        const modeBtn = document.querySelector(`#vocab-mode-tabs .vocab-mode-btn[data-vmode="${act.mode || "flashcards"}"]`);
        if (modeBtn) modeBtn.click();
      }, 60);
    }
  }

  /* ---------- 6. Интерактивный виджет Daily Study Plan на Dashboard ---------- */
  function getDefaultDashboardTasks() {
    let savedDone = {};
    try {
      const raw = JSON.parse(localStorage.getItem(DAILY_PLAN_KEY) || "[]");
      if (Array.isArray(raw)) {
        raw.forEach(item => {
          if (item && item.id) savedDone[item.id] = Boolean(item.done);
        });
      }
    } catch (e) {}

    return [
      {
        id: "def_rw",
        title: "Solve 15 Reading & Writing questions",
        minutes: 18,
        done: Boolean(savedDone["def_rw"]),
        action: { type: "section", section: "RW" }
      },
      {
        id: "def_math",
        title: "Solve 15 Math questions",
        minutes: 22,
        done: Boolean(savedDone["def_math"]),
        action: { type: "section", section: "Math" }
      },
      {
        id: "def_mod",
        title: "Complete 1 Adaptive Practice Module",
        minutes: 30,
        done: Boolean(savedDone["def_mod"]),
        action: {
          type: "module",
          section: "RW",
          countPerModule: 12,
          timerSeconds: 840,
          title: "Express R&W Adaptive Sprint"
        }
      }
    ];
  }

  function renderDashboardDailyPlan() {
    const listEl = document.getElementById("daily-plan-list");
    const progressEl = document.getElementById("plan-progress-label");
    if (!listEl) return;

    const plan = loadPlan();
    const profile = readProfileGoals();
    const todayIso = getTodayIso();
    let tasks = [];
    let activeDayObj = null;
    let footerMeta = "Click any task to start practicing";

    if (plan) {
      const todayIdx = plan.days.findIndex(d => d.date === todayIso);
      const dayIdx =
        typeof plan.syncedDayIndex === "number" && plan.days[plan.syncedDayIndex]
          ? plan.syncedDayIndex
          : todayIdx >= 0
          ? todayIdx
          : 0;
      activeDayObj = plan.days[dayIdx] || plan.days[0];
      tasks = activeDayObj.tasks || [];

      const effectiveDate = plan.prefs?.testDate || profile.examDate || "";
      const daysLeft = effectiveDate ? diffDaysIso(todayIso, effectiveDate) : null;
      const countdown = daysLeft !== null && daysLeft >= 0 ? ` · ${daysLeft}d to SAT` : "";
      const targetScore = plan.prefs?.targetScore || profile.targetScore || null;
      const goalTxt = targetScore ? ` · Target ${targetScore}` : "";
      footerMeta = `Day ${activeDayObj.day}/${plan.days.length}${countdown}${goalTxt}`;
    } else {
      tasks = getDefaultDashboardTasks();
      const parts = [];
      if (profile.examDate) {
        const dLeft = diffDaysIso(todayIso, profile.examDate);
        if (dLeft >= 0) parts.push(`${dLeft}d to SAT`);
      }
      if (profile.targetScore) parts.push(`Target ${profile.targetScore}`);
      if (parts.length) footerMeta = parts.join(" · ");
    }

    const doneCount = tasks.filter(t => t.done).length;
    if (progressEl) {
      progressEl.textContent = `${doneCount} / ${tasks.length} done`;
    }

    listEl.innerHTML = tasks
      .map(
        t => `
        <li class="daily-plan-item sp-dash-item ${t.done ? "done" : ""}" data-dash-task-id="${t.id}" title="Click to start">
          <div class="sp-dash-left">
            <input type="checkbox" class="sp-dash-check" data-dash-check-id="${t.id}" ${t.done ? "checked" : ""} />
            <span class="sp-dash-text">${t.title}${t.minutes ? ` (~${t.minutes}m)` : ""}</span>
          </div>
          <button type="button" class="sp-dash-go" data-dash-go-id="${t.id}">
            ${t.done ? "Redo" : "Start"}
          </button>
        </li>
      `
      )
      .join("");

    // Футер карточки с переходом во вкладку Study Plan
    const card = listEl.closest(".dash-card");
    if (card) {
      let footer = card.querySelector(".sp-dash-footer");
      if (!footer) {
        footer = document.createElement("div");
        footer.className = "sp-dash-footer";
        listEl.insertAdjacentElement("afterend", footer);
      }
      footer.innerHTML = `
        <span>${footerMeta}</span>
        <button type="button" class="sp-dash-open-btn" id="sp-dash-open-plan-btn">
          ${plan ? "Open Full Plan" : "Generate Study Plan"}
        </button>
      `;
      const openBtn = document.getElementById("sp-dash-open-plan-btn");
      if (openBtn) {
        openBtn.addEventListener("click", () => {
          activateTab("studyplan");
          renderStudyPlanTab();
        });
      }
    }

    // Обработчики чекбоксов (синхронизируются с Study Plan)
    listEl.querySelectorAll(".sp-dash-check").forEach(cb => {
      cb.addEventListener("click", e => e.stopPropagation());
      cb.addEventListener("change", () => {
        const tid = cb.dataset.dashCheckId;
        if (plan && activeDayObj) {
          const target = activeDayObj.tasks.find(t => t.id === tid);
          if (target) target.done = cb.checked;
          savePlan(plan);
          renderStudyPlanTab();
        } else {
          const updated = tasks.map(t => (t.id === tid ? { id: t.id, text: t.title, done: cb.checked } : { id: t.id, text: t.title, done: t.done }));
          localStorage.setItem(DAILY_PLAN_KEY, JSON.stringify(updated));
        }
        renderDashboardDailyPlan();
      });
    });

    // Клик по строке задачи или кнопке Start сразу запускает работу
    listEl.querySelectorAll(".sp-dash-item").forEach(li => {
      li.addEventListener("click", e => {
        if (e.target.closest(".sp-dash-check")) return;
        const tid = li.dataset.dashTaskId;
        const target = tasks.find(t => t.id === tid);
        if (target) launchTask(target);
      });
    });
  }

  /* ---------- 7. Рендеринг вкладки Study Plan ---------- */
  const FOCUS_LABELS = {
    balanced: "Balanced (50/50)",
    rw_heavy: "R&W Focus (70/30)",
    math_heavy: "Math Focus (70/30)",
    rw_only: "R&W Only",
    math_only: "Math Only"
  };

  function getDefaultPrefs() {
    const profile = readProfileGoals();
    const today = getTodayIso();
    const validProfileDate =
      profile.examDate && diffDaysIso(today, profile.examDate) >= 1
        ? profile.examDate
        : addDaysIso(today, 21);

    return {
      planMode: "auto", // auto | manual
      testDate: validProfileDate,
      targetScore: Number(profile.targetScore) || 1500,
      dailyGoalMinutes: Number(profile.dailyGoalMinutes) || 30,
      focus: "balanced",
      duration: 14,
      intensity: "standard",
      moduleFreq: "every2",
      moduleFormat: "mixed",
      includeVocab: true,
      includeMissed: true,
      prioritizeWeak: true
    };
  }

  function renderGeneratorForm(container, existingPlan) {
    const defaults = getDefaultPrefs();
    const prefs = existingPlan?.prefs ? { ...defaults, ...existingPlan.prefs } : defaults;
    // Подтягиваем актуальные Profile цели, если у старого плана не было targetScore
    if (!prefs.targetScore) prefs.targetScore = defaults.targetScore;
    if (!prefs.dailyGoalMinutes) prefs.dailyGoalMinutes = defaults.dailyGoalMinutes;

    const minTestDate = addDaysIso(getTodayIso(), 1);
    if (!prefs.testDate || diffDaysIso(getTodayIso(), prefs.testDate) < 1) {
      prefs.testDate = defaults.testDate;
    }

    const makeChips = (name, options, currentVal) =>
      options
        .map(
          opt => `
          <button type="button" class="sp-chip ${String(currentVal) === String(opt.value) ? "active" : ""}" data-sp-group="${name}" data-sp-val="${opt.value}">
            ${opt.label}
          </button>`
        )
        .join("");

    const isManual = prefs.planMode === "manual";

    container.innerHTML = `
      <header class="page-header sp-header">
        <div>
          <h1>Study Plan</h1>
          <p>Automatically synced with your Profile Target SAT Score, Exam Date, and Daily Study Goal</p>
        </div>
        ${existingPlan ? `<button type="button" id="sp-cancel-edit-btn" class="secondary-btn">Back to Current Plan</button>` : ""}
      </header>

      <div class="sp-card">
        <h2 class="sp-card-title">Generate Your SAT Study Plan</h2>
        <p class="sp-card-sub">Auto Mode calibrates workload, adaptive modules, and Hardest Drills directly from your Test Day, Target SAT Score, and Daily Goal.</p>

        <div class="sp-mode-switch">
          <button type="button" class="sp-mode-btn ${!isManual ? "active" : ""}" data-sp-mode="auto">
            <span class="sp-mode-title">Auto-Calculated Plan</span>
            <span class="sp-mode-desc">Uses your Target SAT Date, Target Score, and Daily Goal from Profile</span>
          </button>
          <button type="button" class="sp-mode-btn ${isManual ? "active" : ""}" data-sp-mode="manual">
            <span class="sp-mode-title">Manual Custom Setup</span>
            <span class="sp-mode-desc">Pick your own plan length, daily workload, and module schedule</span>
          </button>
        </div>

        <div class="sp-form-grid">
          <div class="sp-field">
            <label for="sp-test-date" class="sp-label">1. Target SAT Date</label>
            <input type="date" id="sp-test-date" class="sp-date-input" min="${minTestDate}" value="${prefs.testDate}" />
          </div>

          <div class="sp-field">
            <div class="sp-label-row">
              <label for="sp-target-score-range" class="sp-label">2. Target SAT Score</label>
              <strong id="sp-target-score-val" class="sp-score-val">${prefs.targetScore}</strong>
            </div>
            <input type="range" id="sp-target-score-range" class="sp-range" min="800" max="1600" step="10" value="${prefs.targetScore}" />
            <div class="sp-chips">
              ${makeChips("targetScore", [
                { value: 1300, label: "1300" },
                { value: 1400, label: "1400" },
                { value: 1500, label: "1500" },
                { value: 1550, label: "1550+" }
              ], prefs.targetScore)}
            </div>
          </div>

          <div class="sp-field">
            <span class="sp-label">3. Daily Study Goal</span>
            <div class="sp-chips">
              ${makeChips("dailyGoalMinutes", [
                { value: 15, label: "15m" },
                { value: 30, label: "30m" },
                { value: 45, label: "45m" },
                { value: 60, label: "60m" },
                { value: 90, label: "90m" }
              ], prefs.dailyGoalMinutes)}
            </div>
          </div>

          <div class="sp-field">
            <span class="sp-label">4. Section Focus</span>
            <div class="sp-chips">
              ${makeChips("focus", [
                { value: "balanced", label: "Balanced (50/50)" },
                { value: "rw_heavy", label: "More R&W (70/30)" },
                { value: "math_heavy", label: "More Math (70/30)" },
                { value: "rw_only", label: "R&W Only" },
                { value: "math_only", label: "Math Only" }
              ], prefs.focus)}
            </div>
          </div>

          <div class="sp-field full-span">
            <div id="sp-auto-banner" class="sp-auto-banner"></div>
          </div>

          <div class="sp-field sp-manual-only ${isManual ? "" : "is-hidden"}">
            <span class="sp-label">5. Plan Length</span>
            <div class="sp-chips">
              ${makeChips("duration", [
                { value: 7, label: "7 Days" },
                { value: 14, label: "14 Days" },
                { value: 30, label: "30 Days" }
              ], prefs.duration)}
            </div>
          </div>

          <div class="sp-field sp-manual-only ${isManual ? "" : "is-hidden"}">
            <span class="sp-label">6. Daily Workload</span>
            <div class="sp-chips">
              ${makeChips("intensity", [
                { value: "light", label: "Light (~30m)" },
                { value: "standard", label: "Standard (~60m)" },
                { value: "intensive", label: "Intensive (~90m+)" }
              ], prefs.intensity)}
            </div>
          </div>

          <div class="sp-field sp-manual-only ${isManual ? "" : "is-hidden"}">
            <label for="sp-mod-freq" class="sp-label">7. Adaptive Practice Modules</label>
            <select id="sp-mod-freq" class="sp-select">
              <option value="daily" ${prefs.moduleFreq === "daily" ? "selected" : ""}>Every Day (Daily Module)</option>
              <option value="every2" ${prefs.moduleFreq === "every2" ? "selected" : ""}>Every 2 Days</option>
              <option value="weekly" ${prefs.moduleFreq === "weekly" ? "selected" : ""}>Weekly Mock Only (Day 7, 14...)</option>
              <option value="none" ${prefs.moduleFreq === "none" ? "selected" : ""}>No Modules (Drills Only)</option>
            </select>
          </div>

          <div class="sp-field sp-manual-only ${isManual ? "" : "is-hidden"}">
            <label for="sp-mod-format" class="sp-label">8. Module Length</label>
            <select id="sp-mod-format" class="sp-select" ${prefs.moduleFreq === "none" ? "disabled" : ""}>
              <option value="mixed" ${prefs.moduleFormat === "mixed" ? "selected" : ""}>Mixed (Express daily + Full on Day 7/14)</option>
              <option value="express" ${prefs.moduleFormat === "express" ? "selected" : ""}>Express Adaptive Sprints (~30 min)</option>
              <option value="full" ${prefs.moduleFormat === "full" ? "selected" : ""}>Full Bluebook Modules (~65 min)</option>
            </select>
          </div>

          <div class="sp-field full-span">
            <span class="sp-label">Smart Options</span>
            <div class="sp-toggles">
              <label class="sp-toggle-item">
                <input type="checkbox" id="sp-opt-vocab" ${prefs.includeVocab ? "checked" : ""} />
                <span>Include SAT Vocabulary drills</span>
              </label>
              <label class="sp-toggle-item">
                <input type="checkbox" id="sp-opt-missed" ${prefs.includeMissed ? "checked" : ""} />
                <span>Include Missed Questions review</span>
              </label>
              <label class="sp-toggle-item">
                <input type="checkbox" id="sp-opt-weak" ${prefs.prioritizeWeak ? "checked" : ""} />
                <span>Prioritize my weakest domains first</span>
              </label>
            </div>
          </div>
        </div>

        <div class="sp-form-footer">
          <span class="sp-sync-note">Changes here also sync to your Profile &amp; live exam countdown.</span>
          <button type="button" id="sp-generate-btn" class="primary-btn">Generate Study Plan</button>
        </div>
      </div>
    `;

    const state = { ...prefs };
    const bannerEl = document.getElementById("sp-auto-banner");
    const dateInput = document.getElementById("sp-test-date");
    const scoreRange = document.getElementById("sp-target-score-range");
    const scoreValEl = document.getElementById("sp-target-score-val");

    const updateAutoBanner = () => {
      if (!bannerEl) return;
      const rec = computeAutoRecommendation(state.testDate, state.targetScore, state.dailyGoalMinutes);
      const hardNote =
        rec.hardFreq !== "none"
          ? ` + <strong>Hardest Drills</strong> (${rec.tierLabel})`
          : ` (${rec.tierLabel})`;

      if (state.planMode === "auto") {
        bannerEl.innerHTML = `
          <strong>${rec.daysUntilTest} ${rec.daysUntilTest === 1 ? "day" : "days"}</strong> until SAT (${formatShortDate(state.testDate)}) ·
          Target: <strong>${rec.targetScore}</strong> ·
          Daily Goal: <strong>${rec.dailyGoalMinutes} min</strong><br/>
          Auto Plan: <strong>${rec.paceLabel}</strong> · <strong>${rec.modLabel}</strong>${hardNote} · ${rec.planDays}-day roadmap
        `;
      } else {
        bannerEl.innerHTML = `
          <strong>${rec.daysUntilTest} ${rec.daysUntilTest === 1 ? "day" : "days"}</strong> until SAT (${formatShortDate(state.testDate)}) ·
          Target: <strong>${rec.targetScore}</strong>${hardNote} ·
          Manual mode active — customize duration, workload, and modules below.
        `;
      }
    };

    updateAutoBanner();

    container.querySelectorAll(".sp-mode-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        state.planMode = btn.dataset.spMode === "manual" ? "manual" : "auto";
        container.querySelectorAll(".sp-mode-btn").forEach(b => {
          b.classList.toggle("active", b === btn);
        });
        const showManual = state.planMode === "manual";
        container.querySelectorAll(".sp-manual-only").forEach(el => {
          el.classList.toggle("is-hidden", !showManual);
        });
        updateAutoBanner();
      });
    });

    if (dateInput) {
      dateInput.addEventListener("change", () => {
        if (dateInput.value) {
          state.testDate = dateInput.value;
          updateAutoBanner();
        }
      });
    }

    if (scoreRange && scoreValEl) {
      scoreRange.addEventListener("input", () => {
        state.targetScore = Number(scoreRange.value) || 1500;
        scoreValEl.textContent = String(state.targetScore);
        container.querySelectorAll('.sp-chip[data-sp-group="targetScore"]').forEach(b => {
          b.classList.toggle("active", Number(b.dataset.spVal) === state.targetScore);
        });
        updateAutoBanner();
      });
    }

    container.querySelectorAll(".sp-chip").forEach(btn => {
      btn.addEventListener("click", () => {
        const grp = btn.dataset.spGroup;
        const val = btn.dataset.spVal;
        state[grp] = ["duration", "targetScore", "dailyGoalMinutes"].includes(grp) ? Number(val) : val;
        container.querySelectorAll(`.sp-chip[data-sp-group="${grp}"]`).forEach(b => {
          b.classList.toggle("active", b === btn);
        });
        if (grp === "targetScore") {
          if (scoreRange) scoreRange.value = String(state.targetScore);
          if (scoreValEl) scoreValEl.textContent = String(state.targetScore);
        }
        if (grp === "targetScore" || grp === "dailyGoalMinutes") updateAutoBanner();
      });
    });

    const freqEl = document.getElementById("sp-mod-freq");
    const fmtEl = document.getElementById("sp-mod-format");
    if (freqEl && fmtEl) {
      freqEl.addEventListener("change", () => {
        state.moduleFreq = freqEl.value;
        fmtEl.disabled = freqEl.value === "none";
      });
      fmtEl.addEventListener("change", () => {
        state.moduleFormat = fmtEl.value;
      });
    }

    const cancelBtn = document.getElementById("sp-cancel-edit-btn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        isEditingConfig = false;
        renderStudyPlanTab();
      });
    }

    const genBtn = document.getElementById("sp-generate-btn");
    if (genBtn) {
      genBtn.addEventListener("click", () => {
        state.includeVocab = Boolean(document.getElementById("sp-opt-vocab")?.checked);
        state.includeMissed = Boolean(document.getElementById("sp-opt-missed")?.checked);
        state.prioritizeWeak = Boolean(document.getElementById("sp-opt-weak")?.checked);

        const newPlan = generateStudyPlan(state, existingPlan);
        savePlan(newPlan);
        writeProfileGoalsFromPlan({
          examDate: state.testDate,
          targetScore: state.targetScore,
          dailyGoalMinutes: state.dailyGoalMinutes
        });
        selectedDayIndex = 0;
        isEditingConfig = false;
        renderStudyPlanTab();
        renderDashboardDailyPlan();
      });
    }
  }

  function renderActivePlan(container, plan) {
    const todayIso = getTodayIso();
    const todayIdx = plan.days.findIndex(d => d.date === todayIso);
    if (selectedDayIndex < 0 || selectedDayIndex >= plan.days.length) {
      selectedDayIndex = todayIdx >= 0 ? todayIdx : 0;
    }

    let totalTasks = 0;
    let doneTasks = 0;
    let completedDays = 0;

    plan.days.forEach(d => {
      const dTotal = d.tasks.length;
      const dDone = d.tasks.filter(t => t.done).length;
      totalTasks += dTotal;
      doneTasks += dDone;
      if (dTotal > 0 && dDone === dTotal) completedDays += 1;
    });

    const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    const activeDay = plan.days[selectedDayIndex];
    const dayMinutes = activeDay.tasks.reduce((sum, t) => sum + (t.minutes || 0), 0);
    const dayDone = activeDay.tasks.filter(t => t.done).length;

    const profile = readProfileGoals();
    const effectiveDate = plan.prefs?.testDate || profile.examDate || "";
    const effectiveScore = plan.prefs?.targetScore || profile.targetScore || 1500;
    const daysLeft = effectiveDate ? Math.max(0, diffDaysIso(todayIso, effectiveDate)) : null;
    const targetLabel = `Target ${effectiveScore}`;
    const testMeta =
      daysLeft !== null
        ? ` · Test Day: ${formatShortDate(effectiveDate)} (${daysLeft}d left)`
        : "";

    const daysStripHtml = plan.days
      .map((d, idx) => {
        const allDone = d.tasks.length > 0 && d.tasks.every(t => t.done);
        const isToday = d.date === todayIso;
        const isActive = idx === selectedDayIndex;
        return `
          <button type="button" class="sp-day-pill ${isActive ? "active" : ""} ${allDone ? "is-complete" : ""}" data-day-idx="${idx}">
            <span class="sp-day-num">${allDone ? "✓ " : ""}Day ${d.day}</span>
            <span class="sp-day-meta">${isToday ? "Today" : formatShortDate(d.date)}</span>
          </button>
        `;
      })
      .join("");

    const tasksHtml = activeDay.tasks
      .map(
        t => `
        <div class="sp-task-row ${t.done ? "is-done" : ""}">
          <div class="sp-task-left">
            <input type="checkbox" class="sp-task-check" data-task-id="${t.id}" ${t.done ? "checked" : ""} />
            <div class="sp-task-info">
              <div class="sp-task-badges">
                <span class="sp-badge ${t.category}">${t.badge}</span>
                <span class="sp-task-time">~${t.minutes} min</span>
              </div>
              <div class="sp-task-title">${t.title}</div>
              <div class="sp-task-desc">${t.desc}</div>
            </div>
          </div>
          <button type="button" class="sp-launch-btn" data-launch-id="${t.id}">
            ${t.done ? "Redo" : "Start"}
          </button>
        </div>
      `
      )
      .join("");

    container.innerHTML = `
      <header class="page-header sp-header">
        <div>
          <h1>Study Plan</h1>
          <p>${FOCUS_LABELS[plan.prefs?.focus] || "Balanced"} · ${targetLabel}${testMeta}</p>
        </div>
        <div class="sp-header-actions">
          <button type="button" id="sp-sync-today-btn" class="secondary-btn">Pin Day ${activeDay.day} on Dashboard</button>
          <button type="button" id="sp-customize-btn" class="primary-btn">Customize Plan</button>
        </div>
      </header>

      <div class="sp-card">
        <div class="sp-summary-grid">
          <div class="sp-kpi">
            <div class="sp-kpi-val">${pct}%</div>
            <div class="sp-kpi-lbl">Overall Progress</div>
          </div>
          <div class="sp-kpi">
            <div class="sp-kpi-val">${effectiveScore}</div>
            <div class="sp-kpi-lbl">Target SAT Score</div>
          </div>
          <div class="sp-kpi">
            <div class="sp-kpi-val">${daysLeft !== null ? `${daysLeft} days` : `${completedDays}/${plan.days.length}`}</div>
            <div class="sp-kpi-lbl">${daysLeft !== null ? "Until SAT Test Day" : "Days Completed"}</div>
          </div>
          <div class="sp-kpi">
            <div class="sp-kpi-val">~${dayMinutes} min</div>
            <div class="sp-kpi-lbl">Day ${activeDay.day} Estimate</div>
          </div>
        </div>
        <div class="sp-progress-bar">
          <div class="sp-progress-fill" style="width: ${pct}%;"></div>
        </div>
      </div>

      <div class="sp-days-strip" id="sp-days-strip">
        ${daysStripHtml}
      </div>

      <div class="sp-card">
        <div class="sp-day-header">
          <div>
            <h2 class="sp-day-title">Day ${activeDay.day} · ${formatShortDate(activeDay.date)}${activeDay.date === todayIso ? " (Today)" : ""}</h2>
            <div class="sp-day-sub">${dayDone} of ${activeDay.tasks.length} tasks done · Estimated time: ~${dayMinutes} min</div>
          </div>
          <span id="sp-sync-toast" class="sp-toast hidden">✓ Pinned on Dashboard</span>
        </div>

        <div class="sp-tasks-list">
          ${tasksHtml}
        </div>
      </div>
    `;

    container.querySelectorAll(".sp-day-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        selectedDayIndex = Number(btn.dataset.dayIdx) || 0;
        renderStudyPlanTab();
      });
    });

    container.querySelectorAll(".sp-task-check").forEach(cb => {
      cb.addEventListener("change", () => {
        const target = activeDay.tasks.find(t => t.id === cb.dataset.taskId);
        if (target) target.done = cb.checked;
        savePlan(plan);
        renderStudyPlanTab();
        renderDashboardDailyPlan();
      });
    });

    container.querySelectorAll(".sp-launch-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const target = activeDay.tasks.find(t => t.id === btn.dataset.launchId);
        if (target) launchTask(target);
      });
    });

    const customizeBtn = document.getElementById("sp-customize-btn");
    if (customizeBtn) {
      customizeBtn.addEventListener("click", () => {
        isEditingConfig = true;
        renderStudyPlanTab();
      });
    }

    const syncBtn = document.getElementById("sp-sync-today-btn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        plan.syncedDayIndex = selectedDayIndex;
        savePlan(plan);
        renderDashboardDailyPlan();
        const toast = document.getElementById("sp-sync-toast");
        if (toast) {
          toast.classList.remove("hidden");
          setTimeout(() => toast.classList.add("hidden"), 2200);
        }
      });
    }
  }

  function renderStudyPlanTab() {
    const panel = document.getElementById("tab-studyplan");
    if (!panel) return;
    const plan = loadPlan();
    if (!plan || isEditingConfig) {
      renderGeneratorForm(panel, plan);
    } else {
      renderActivePlan(panel, plan);
    }
  }

  /* ---------- 8. Авто-обновление Study Plan при изменении Profile ---------- */
  function syncPlanFromProfile(profileDetail) {
    const profile = profileDetail && typeof profileDetail === "object" ? profileDetail : readProfileGoals();
    const existing = loadPlan();
    const today = getTodayIso();
    const hasFutureDate = Boolean(profile.examDate && diffDaysIso(today, profile.examDate) >= 1);

    if (!existing) {
      // Даже если план ещё не создан — обновляем форму и футер Dashboard
      window.__satPlanSyncedFromProfile = false;
      renderStudyPlanTab();
      renderDashboardDailyPlan();
      return;
    }

    const prevPrefs = existing.prefs || {};
    const nextDate = hasFutureDate ? profile.examDate : prevPrefs.testDate || addDaysIso(today, 21);
    const nextScore = Math.min(1600, Math.max(800, Number(profile.targetScore) || prevPrefs.targetScore || 1500));
    const nextDailyMins = Number(profile.dailyGoalMinutes) || prevPrefs.dailyGoalMinutes || 30;

    const changed =
      prevPrefs.testDate !== nextDate ||
      Number(prevPrefs.targetScore || 0) !== nextScore ||
      Number(prevPrefs.dailyGoalMinutes || 0) !== nextDailyMins;

    if (!changed) {
      window.__satPlanSyncedFromProfile = false;
      renderStudyPlanTab();
      renderDashboardDailyPlan();
      return;
    }

    const mergedPrefs = {
      ...getDefaultPrefs(),
      ...prevPrefs,
      testDate: nextDate,
      targetScore: nextScore,
      dailyGoalMinutes: nextDailyMins
    };

    const rebuilt = generateStudyPlan(mergedPrefs, existing);
    rebuilt.syncedDayIndex = 0;
    savePlan(rebuilt);
    selectedDayIndex = 0;
    window.__satPlanSyncedFromProfile = true;

    renderStudyPlanTab();
    renderDashboardDailyPlan();
  }

  /* ---------- 9. Монтирование вкладки ---------- */
  function activateTab(tabName) {
    if (typeof window.switchAppTab === "function") {
      window.switchAppTab(tabName, true);
      return;
    }
    document.querySelectorAll(".nav-tab-btn").forEach(btn => {
      const match = btn.dataset.tab === tabName;
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-selected", String(match));
    });
    document.querySelectorAll(".tab-panel").forEach(panel => {
      const match = panel.id === `tab-${tabName}`;
      panel.classList.toggle("hidden", !match);
      panel.classList.toggle("active", match);
    });
    try {
      localStorage.setItem(ACTIVE_TAB_KEY, tabName);
    } catch (e) {}
  }

  function mountStudyPlanTab() {
    injectStudyPlanStyles();

    const sidebarNav = document.querySelector(".sidebar-nav");
    const mainContent = document.querySelector(".main-content");
    if (!sidebarNav || !mainContent) return;

    if (!sidebarNav.querySelector('.nav-tab-btn[data-tab="studyplan"]')) {
      const navBtn = document.createElement("button");
      navBtn.type = "button";
      navBtn.className = "nav-tab-btn";
      navBtn.dataset.tab = "studyplan";
      navBtn.innerHTML = `<span class="nav-icon is-svg-icon">${STUDY_PLAN_SVG_ICON}</span><span>Study Plan</span>`;

      const dashBtn = sidebarNav.querySelector('.nav-tab-btn[data-tab="dashboard"]');
      if (dashBtn) {
        dashBtn.insertAdjacentElement("afterend", navBtn);
      } else {
        sidebarNav.appendChild(navBtn);
      }

      navBtn.addEventListener("click", () => {
        activateTab("studyplan");
        renderStudyPlanTab();
      });
    }

    if (!document.getElementById("tab-studyplan")) {
      const section = document.createElement("section");
      section.id = "tab-studyplan";
      section.className = "tab-panel hidden";
      mainContent.appendChild(section);
    }

    sidebarNav.querySelectorAll(".nav-tab-btn").forEach(btn => {
      if (btn.dataset.tab === "studyplan" || btn.dataset.spBound) return;
      btn.dataset.spBound = "1";
      btn.addEventListener("click", () => {
        const spPanel = document.getElementById("tab-studyplan");
        const spBtn = sidebarNav.querySelector('.nav-tab-btn[data-tab="studyplan"]');
        if (spPanel) {
          spPanel.classList.add("hidden");
          spPanel.classList.remove("active");
        }
        if (spBtn) spBtn.classList.remove("active");
        if (btn.dataset.tab === "dashboard") {
          renderDashboardDailyPlan();
        }
      });
    });

    // Подписка на обновления из Profile
    window.addEventListener("sat:profile-updated", e => {
      syncPlanFromProfile(e.detail);
    });

    const existing = loadPlan();
    if (existing) {
      const todayIdx = existing.days.findIndex(d => d.date === getTodayIso());
      if (todayIdx >= 0) selectedDayIndex = todayIdx;
    }

    // Если в URL передали ?tab=studyplan — открываем вкладку сразу
    try {
      const params = new URLSearchParams(window.location.search);
      if ((params.get("tab") || "").trim().toLowerCase() === "studyplan") {
        activateTab("studyplan");
      }
    } catch (e) {}

    renderStudyPlanTab();
    renderDashboardDailyPlan();
    // Повторный рендер после initDailyPlan() из dashboard.js
    setTimeout(renderDashboardDailyPlan, 0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountStudyPlanTab);
  } else {
    mountStudyPlanTab();
  }
})();
