(function () {
  const data = window.TAEYOUNG_RESEARCH;
  const collectedData = window.TAEYOUNG_COLLECTED_NOTICES || { summary: {}, notices: [], runs: [] };
  const evaluator = window.TAEYOUNG_EVALUATOR;
  const storageKey = "taeyoung-watched-programs";
  const profileStorageKey = "taeyoung-company-profile";
  const checklistStoragePrefix = "taeyoung-doc-checklist";
  const today = startOfDay(new Date());
  const statusLabels = { open: "접수중", watch: "감시", monthly: "월간", closed: "마감" };
  const statusOrder = ["전체", "접수중", "감시", "월간", "마감"];
  let selectedCategory = "전체";
  let selectedStatus = "전체";
  let selectedProgramId = data.programs[0]?.id;
  let watched = readJson(storageKey, []);
  let companyProfile = readJson(profileStorageKey, defaultProfile());

  const els = {
    companySummary: document.getElementById("companySummary"),
    searchInput: document.getElementById("searchInput"),
    quickQueryInput: document.getElementById("quickQueryInput"),
    categoryFilters: document.getElementById("categoryFilters"),
    statusFilters: document.getElementById("statusFilters"),
    sortSelect: document.getElementById("sortSelect"),
    statsRow: document.getElementById("statsRow"),
    programList: document.getElementById("programList"),
    detailPanel: document.getElementById("detailPanel"),
    sourceList: document.getElementById("sourceList"),
    quickSearchList: document.getElementById("quickSearchList"),
    keywordChips: document.getElementById("keywordChips"),
    certRoadmap: document.getElementById("certRoadmap"),
    alertList: document.getElementById("alertList"),
    todayLabel: document.getElementById("todayLabel"),
    openCount: document.getElementById("openCount"),
    homeList: document.getElementById("homeList"),
    profileForm: document.getElementById("profileForm"),
    saveProfileButton: document.getElementById("saveProfileButton"),
    resetProfileButton: document.getElementById("resetProfileButton"),
    notifyButton: document.getElementById("notifyButton"),
    exportButton: document.getElementById("exportButton"),
    openAllSearchButton: document.getElementById("openAllSearchButton"),
    template: document.getElementById("programTemplate"),
    tabs: [...document.querySelectorAll("[data-tab]")],
    panels: [...document.querySelectorAll("[data-panel]")]
  };

  init();

  function init() {
    renderCompanySummary();
    renderFilters();
    renderSources();
    renderQuickSearch();
    renderKeywords();
    renderRoadmap();
    renderProfileForm();
    bindEvents();
    render();
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", render);
    els.quickQueryInput.addEventListener("input", renderQuickSearch);
    els.sortSelect.addEventListener("change", render);
    els.saveProfileButton.addEventListener("click", saveProfile);
    els.resetProfileButton.addEventListener("click", resetProfile);
    els.notifyButton.addEventListener("click", enableNotifications);
    els.exportButton.addEventListener("click", exportWatchList);
    els.openAllSearchButton.addEventListener("click", openTopSearches);
    els.tabs.forEach((button) => button.addEventListener("click", () => activateTab(button.dataset.tab)));
    document.querySelectorAll("[data-tab-shortcut]").forEach((button) => {
      button.addEventListener("click", () => activateTab(button.dataset.tabShortcut));
    });
  }

  function activateTab(tabName) {
    els.tabs.forEach((button) => button.classList.toggle("active", button.dataset.tab === tabName));
    els.panels.forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === tabName));
  }

  function render() {
    const programs = getFilteredPrograms();
    renderStats(programs);
    renderPrograms(programs);
    renderDetail();
    renderAlerts();
    renderHome();
  }

  function renderCompanySummary() {
    els.companySummary.textContent = buildCompanySummary(companyProfile);
  }

  function getFilteredPrograms() {
    const query = els.searchInput.value.trim().toLowerCase();
    const statusKey = Object.keys(statusLabels).find((key) => statusLabels[key] === selectedStatus);
    const filtered = data.programs.filter((program) => {
      const text = [program.title, program.agency, program.operator, program.category, program.region, program.benefit, program.fit, program.action]
        .join(" ")
        .toLowerCase();
      return (
        (selectedCategory === "전체" || program.category === selectedCategory) &&
        (selectedStatus === "전체" || program.status === statusKey) &&
        (!query || text.includes(query))
      );
    });
    const sortMode = els.sortSelect.value;
    return filtered.sort((a, b) => {
      if (sortMode === "deadline") return deadlineWeight(a) - deadlineWeight(b);
      if (sortMode === "category") return a.category.localeCompare(b.category, "ko") || b.score - a.score;
      return evaluationScore(b) - evaluationScore(a);
    });
  }

  function renderFilters() {
    const categories = ["전체", ...new Set(data.programs.map((item) => item.category))];
    els.categoryFilters.replaceChildren(
      ...categories.map((category) =>
        makeFilterButton(category, selectedCategory, () => {
          selectedCategory = category;
          renderFilters();
          render();
        })
      )
    );
    els.statusFilters.replaceChildren(
      ...statusOrder.map((status) =>
        makeFilterButton(status, selectedStatus, () => {
          selectedStatus = status;
          renderFilters();
          render();
        })
      )
    );
  }

  function makeFilterButton(label, activeValue, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = label === activeValue ? "active" : "";
    button.addEventListener("click", onClick);
    return button;
  }

  function renderStats(programs) {
    const top = data.programs.filter((program) => evaluationScore(program) >= 85).length;
    const watchedCount = watched.length;
    const watch = data.programs.filter((program) => program.status === "watch").length;
    els.statsRow.replaceChildren(
      makeStat(programs.length, "현재 표시"),
      makeStat(top, "A등급 후보"),
      makeStat(watch, "상시 감시"),
      makeStat(watchedCount, "관심사업")
    );
  }

  function makeStat(value, label) {
    const div = document.createElement("div");
    div.className = "stat";
    div.innerHTML = `<strong>${value}</strong><span>${label}</span>`;
    return div;
  }

  function renderPrograms(programs) {
    els.programList.replaceChildren();
    programs.forEach((program) => {
      const card = els.template.content.firstElementChild.cloneNode(true);
      const evaluation = evaluator.evaluate(program);
      card.classList.toggle("selected", program.id === selectedProgramId);
      card.querySelector(".status-pill").textContent = statusLabels[program.status];
      card.querySelector(".status-pill").classList.add(`status-${program.status}`);
      card.querySelector(".priority-pill").textContent = program.priority;
      card.querySelector("h3").textContent = program.title;
      card.querySelector(".card-meta").textContent = `${program.region} | ${program.operator}`;
      card.querySelector(".card-fit").textContent = program.fit;
      card.querySelector(".score").textContent = `${evaluation.grade} ${evaluation.score}점`;
      card.querySelector(".deadline").textContent = deadlineText(program);
      const watchButton = card.querySelector(".watch-toggle");
      watchButton.textContent = watched.includes(program.id) ? "감시중" : "감시";
      watchButton.classList.toggle("active", watched.includes(program.id));
      card.querySelector(".source-link").href = program.sourceUrl;
      card.querySelector(".card-main").addEventListener("click", () => {
        selectedProgramId = program.id;
        renderPrograms(getFilteredPrograms());
        renderDetail();
      });
      watchButton.addEventListener("click", () => toggleWatch(program.id));
      els.programList.append(card);
    });
  }

  function renderDetail() {
    const program = data.programs.find((item) => item.id === selectedProgramId);
    if (!program) {
      els.detailPanel.innerHTML = `<div class="empty-card"><strong>지원사업을 선택하세요</strong><span>사업별 적합도, 필요서류, 신청 액션이 표시됩니다.</span></div>`;
      return;
    }
    const evaluation = evaluator.evaluate(program);
    els.detailPanel.innerHTML = `
      <div class="section-label">${escapeHtml(program.category)} 브리핑</div>
      <h2>${escapeHtml(program.title)}</h2>
      <div class="detail-meta">
        <span class="tag status-${program.status}">${statusLabels[program.status]}</span>
        <span class="tag">${escapeHtml(program.priority)}</span>
        <span class="tag">${escapeHtml(program.region)}</span>
        <span class="tag">${evaluation.grade} ${evaluation.score}점</span>
      </div>
      <div class="evaluation-block grade-${evaluation.grade.toLowerCase()}">
        <div class="evaluation-head">
          <div>
            <div class="section-label">태영식품 적합도</div>
            <h3>${escapeHtml(evaluation.oneLine)}</h3>
          </div>
          <span class="grade-badge">${evaluation.grade}</span>
        </div>
        <div class="axis-grid">${evaluation.axes.map((axis) => `<div class="axis-item"><span>${axis.label}</span><div class="axis-bar"><i style="width:${axis.value}%"></i></div></div>`).join("")}</div>
        <p><strong>판단</strong> ${escapeHtml(evaluation.decision)}</p>
        <p><strong>다음 액션</strong> ${escapeHtml(evaluation.action)}</p>
      </div>
      ${detailBlock("기관", `${program.agency} / ${program.operator}`)}
      ${detailBlock("기간", `${dateRange(program)} / ${deadlineText(program)}`)}
      ${detailBlock("사업 내용과 혜택", program.benefit)}
      ${detailBlock("태영식품 적합성", program.fit)}
      ${detailBlock("즉시 액션", program.action)}
      <details class="tool-block" open>
        <summary><span>서류</span><strong>체크리스트</strong></summary>
        ${checklistBlock(program, evaluation)}
      </details>
      <div class="detail-block">
        <h3>가점 사유</h3>
        <ul>${evaluation.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>
      </div>
      <div class="detail-block">
        <h3>확인 리스크</h3>
        <ul>${evaluation.risks.concat(program.risks || []).map((risk) => `<li>${escapeHtml(risk)}</li>`).join("")}</ul>
      </div>
      <div class="detail-actions">
        <a href="${program.sourceUrl}" target="_blank" rel="noreferrer">원문 열기</a>
        <a href="${makeSearchUrl(program.searchQuery)}" target="_blank" rel="noreferrer">새 공고 검색</a>
        <button type="button" data-action="email">브리핑 메일</button>
        <button type="button" data-action="draft">초안 저장</button>
        <button type="button" data-action="calendar">캘린더</button>
        <button type="button" data-action="watch">${watched.includes(program.id) ? "감시 해제" : "감시 추가"}</button>
      </div>
    `;
    els.detailPanel.querySelector('[data-action="email"]').addEventListener("click", () => openEmail(program));
    els.detailPanel.querySelector('[data-action="draft"]').addEventListener("click", () => downloadDraft(program));
    els.detailPanel.querySelector('[data-action="calendar"]').addEventListener("click", () => downloadCalendar(program));
    els.detailPanel.querySelector('[data-action="watch"]').addEventListener("click", () => toggleWatch(program.id));
    bindChecklist(program);
  }

  function detailBlock(title, body) {
    return `<div class="detail-block"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p></div>`;
  }

  function checklistBlock(program, evaluation) {
    const docs = unique([...(program.docs || []), ...evaluation.documents, ...data.sharedDocs]).slice(0, 18);
    const checked = readJson(`${checklistStoragePrefix}:${program.id}`, []);
    return `
      <div class="checklist-items">
        ${docs
          .map(
            (doc) => `
              <label class="checklist-item">
                <input type="checkbox" data-doc="${escapeHtml(doc)}" ${checked.includes(doc) ? "checked" : ""} />
                <span>${escapeHtml(doc)}</span>
              </label>
            `
          )
          .join("")}
      </div>
    `;
  }

  function bindChecklist(program) {
    const inputs = [...els.detailPanel.querySelectorAll(".checklist-item input")];
    inputs.forEach((input) => {
      input.addEventListener("change", () => {
        const checked = inputs.filter((item) => item.checked).map((item) => item.dataset.doc);
        localStorage.setItem(`${checklistStoragePrefix}:${program.id}`, JSON.stringify(checked));
      });
    });
  }

  function renderHome() {
    const ranked = [...data.programs].sort((a, b) => evaluationScore(b) - evaluationScore(a));
    const topPrograms = ranked.slice(0, 4);
    els.openCount.textContent = data.programs.filter((program) => program.status === "open" || program.status === "watch").length;
    els.homeList.replaceChildren(
      ...topPrograms.map((program) => {
        const evaluation = evaluator.evaluate(program);
        const item = document.createElement("button");
        item.type = "button";
        item.className = "compact-item";
        item.innerHTML = `<strong>${escapeHtml(program.title)}</strong><span>${evaluation.grade} ${evaluation.score}점 | ${escapeHtml(program.category)} | ${deadlineText(program)}</span>`;
        item.addEventListener("click", () => {
          selectedProgramId = program.id;
          activateTab("programs");
          render();
        });
        return item;
      })
    );
  }

  function renderAlerts() {
    els.todayLabel.textContent = formatDate(today);
    const programs = data.programs
      .filter((program) => watched.includes(program.id) || evaluationScore(program) >= 84)
      .sort((a, b) => deadlineWeight(a) - deadlineWeight(b))
      .slice(0, 8);
    els.alertList.replaceChildren(
      ...programs.map((program) => {
        const evaluation = evaluator.evaluate(program);
        const item = document.createElement("article");
        item.className = "alert-item";
        item.innerHTML = `
          <strong>${escapeHtml(program.title)}</strong>
          <span>${evaluation.grade} ${evaluation.score}점 | ${deadlineText(program)} | ${escapeHtml(evaluation.decision)}</span>
          <button type="button">상세보기</button>
        `;
        item.querySelector("button").addEventListener("click", () => {
          selectedProgramId = program.id;
          activateTab("programs");
          render();
        });
        return item;
      })
    );
  }

  function renderSources() {
    els.sourceList.replaceChildren(
      ...data.sources.map((source) => {
        const item = document.createElement("article");
        item.className = "source-item";
        item.innerHTML = `<strong>${escapeHtml(source.name)}</strong><span>${escapeHtml(source.watch)}</span><a href="${source.url}" target="_blank" rel="noreferrer">사이트 열기</a>`;
        return item;
      })
    );
  }

  function renderQuickSearch() {
    const query = buildSearchQuery();
    els.quickSearchList.replaceChildren(
      ...data.sources.map((source) => {
        const url = source.searchUrl.replace("{query}", encodeURIComponent(query));
        const item = document.createElement("article");
        item.className = "source-item search-source";
        item.innerHTML = `<strong>${escapeHtml(source.name)}</strong><span>${escapeHtml(source.watch)}</span><a href="${url}" target="_blank" rel="noreferrer">검색 열기</a>`;
        return item;
      })
    );
  }

  function renderKeywords() {
    els.keywordChips.replaceChildren(
      ...data.defaultKeywords.map((keyword) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = keyword;
        button.addEventListener("click", () => {
          els.quickQueryInput.value = keyword;
          renderQuickSearch();
        });
        return button;
      })
    );
  }

  function renderRoadmap() {
    els.certRoadmap.replaceChildren(
      ...data.certifications.map((cert) => {
        const article = document.createElement("article");
        article.className = "roadmap-card";
        article.innerHTML = `
          <div class="section-label">${escapeHtml(cert.timing)}</div>
          <h2>${escapeHtml(cert.title)}</h2>
          <p>${escapeHtml(cert.value)}</p>
          <ul>${cert.tasks.map((task) => `<li>${escapeHtml(task)}</li>`).join("")}</ul>
        `;
        return article;
      })
    );
  }

  function renderProfileForm() {
    Object.entries(companyProfile).forEach(([key, value]) => {
      if (els.profileForm.elements[key]) els.profileForm.elements[key].value = value || "";
    });
  }

  function saveProfile() {
    companyProfile = Object.fromEntries(new FormData(els.profileForm).entries());
    localStorage.setItem(profileStorageKey, JSON.stringify(companyProfile));
    renderCompanySummary();
    alert("회사정보를 저장했습니다.");
  }

  function resetProfile() {
    companyProfile = defaultProfile();
    localStorage.setItem(profileStorageKey, JSON.stringify(companyProfile));
    renderProfileForm();
    renderCompanySummary();
  }

  function defaultProfile() {
    return {
      name: "(주)태영식품",
      location: "전라남도 담양군",
      manager: "",
      email: "",
      productsNow: "만능볶음소스 등 소스류, 김치겉절이 다데기",
      productsNext: "2026년 7월부터 포기김치와 기타 김치류 생산 예정",
      certGoals: "HACCP, ISO 22000/9001, ESG 경영",
      businessGoals: "식품 제조시설 안정화, 김치류 품질관리, 전남 식품기업 사업화, 6차산업 인증, 온라인ㆍ수출 판로 확대"
    };
  }

  function buildCompanySummary(profile) {
    return `${profile.name || data.company.name}은 ${profile.location || data.company.location} 소재 식품 제조기업입니다. 현재 ${profile.productsNow || "소스류와 김치 다데기"}를 생산하고 있으며, ${profile.productsNext || "김치류 생산 확대"}입니다. 인증 목표는 ${profile.certGoals || "HACCP, ISO, ESG"}이고, 지원사업 목표는 ${profile.businessGoals || "지원사업 연계"}입니다.`;
  }

  function buildSearchQuery() {
    return (
      els.quickQueryInput.value.trim() ||
      `${companyProfile.location || "전남 담양"} 김치 소스 HACCP ISO ESG 식품 제조 지원사업 보조사업`
    );
  }

  function openTopSearches() {
    const query = buildSearchQuery();
    data.sources.slice(0, 5).forEach((source, index) => {
      const url = source.searchUrl.replace("{query}", encodeURIComponent(query));
      window.setTimeout(() => window.open(url, "_blank", "noreferrer"), index * 120);
    });
  }

  function toggleWatch(programId) {
    watched = watched.includes(programId) ? watched.filter((id) => id !== programId) : [...watched, programId];
    localStorage.setItem(storageKey, JSON.stringify(watched));
    render();
  }

  function exportWatchList() {
    const selected = data.programs.filter((program) => watched.includes(program.id));
    const rows = [["사업명", "기관", "분야", "판단", "적합도", "검색어", "원문"]];
    selected.forEach((program) => {
      const evaluation = evaluator.evaluate(program);
      rows.push([program.title, program.agency, program.category, evaluation.decision, evaluation.score, program.searchQuery, program.sourceUrl]);
    });
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    downloadBlob(csv, "taeyoung-watchlist.csv", "text/csv;charset=utf-8");
  }

  function openEmail(program) {
    const evaluation = evaluator.evaluate(program);
    const to = companyProfile.email || "";
    const subject = `[태영식품 지원사업 검토] ${program.title}`;
    const body = [
      `사업명: ${program.title}`,
      `기관: ${program.agency}`,
      `판단: ${evaluation.oneLine}`,
      `기간: ${dateRange(program)} (${deadlineText(program)})`,
      `적합성: ${program.fit}`,
      `즉시 액션: ${program.action}`,
      `필요서류: ${unique([...(program.docs || []), ...evaluation.documents]).join(", ")}`,
      `원문: ${program.sourceUrl}`,
      `검색: ${makeSearchUrl(program.searchQuery)}`
    ].join("\n\n");
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  function downloadDraft(program) {
    downloadBlob(planDraft(program), `${program.id}-plan-draft.md`, "text/markdown;charset=utf-8");
  }

  function planDraft(program) {
    const evaluation = evaluator.evaluate(program);
    return [
      `# ${program.title} 사업계획서 초안`,
      "",
      "## 1. 신청기업 개요",
      buildCompanySummary(companyProfile),
      "",
      "## 2. 지원 필요성",
      `태영식품은 ${companyProfile.productsNow}를 기반으로 ${companyProfile.productsNext}을 준비하고 있어, 식품 제조장 위생관리, 품질 표준화, 인증 취득, 판로 확대가 동시에 필요합니다.`,
      "",
      "## 3. 추진 목표",
      "- 김치ㆍ소스 제조공정의 위생ㆍ품질관리 체계 정비",
      "- HACCP, ISO, ESG 등 인증 기반 구축",
      "- 담양ㆍ전남 지역 농산물 활용과 지역경제 기여 확대",
      "- 온라인ㆍB2Bㆍ수출 판로 대응력 강화",
      "",
      "## 4. 세부 추진계획",
      `1. ${program.action}`,
      "2. 공정도, 제조장 사진, 제품별 표시사항, 품목제조보고 자료를 정리합니다.",
      "3. 견적서와 수행기관 후보를 비교하고 자부담 계획을 확정합니다.",
      "4. 매출, 생산량, 품질 클레임, 인증 취득 여부를 성과지표로 관리합니다.",
      "",
      "## 5. 적합성 판단",
      `- ${evaluation.oneLine}`,
      ...evaluation.reasons.map((reason) => `- ${reason}`),
      "",
      "## 6. 준비서류",
      ...unique([...(program.docs || []), ...evaluation.documents, ...data.sharedDocs]).slice(0, 16).map((doc) => `- ${doc}`),
      "",
      "## 7. 리스크와 보완계획",
      ...(evaluation.risks.length ? evaluation.risks.map((risk) => `- ${risk}`) : ["- 원문 공고의 신청 제외조건, 자부담, 중복지원 제한을 확인합니다."]),
      "",
      "## 8. 원문 및 검색",
      program.sourceUrl,
      makeSearchUrl(program.searchQuery)
    ].join("\n");
  }

  function downloadCalendar(program) {
    const end = parseDate(program.endDate);
    const reminder = new Date(end);
    reminder.setDate(reminder.getDate() - 5);
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//TaeyoungFood//GrantRadar//KO",
      "BEGIN:VEVENT",
      `UID:${program.id}@taeyoung-food-radar`,
      `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART;VALUE=DATE:${icsDateOnly(reminder)}`,
      `DTEND;VALUE=DATE:${icsDateOnly(end)}`,
      `SUMMARY:${escapeIcs(program.title)} 확인`,
      `DESCRIPTION:${escapeIcs(program.action + " 검색: " + makeSearchUrl(program.searchQuery))}`,
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");
    downloadBlob(ics, `${program.id}.ics`, "text/calendar;charset=utf-8");
  }

  function enableNotifications() {
    if (!("Notification" in window)) {
      alert("이 브라우저는 알림 기능을 지원하지 않습니다.");
      return;
    }
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        new Notification("태영식품 지원사업 알림센터", { body: "관심사업 마감 알림이 켜졌습니다. 페이지가 열려 있을 때 알림을 보냅니다." });
      }
    });
  }

  function evaluationScore(program) {
    return evaluator ? evaluator.evaluate(program).score : program.score;
  }

  function deadlineText(program) {
    if (program.status === "watch") return "상시/차수 공고 감시";
    if (program.status === "monthly") return "월간 확인";
    const days = daysUntil(program.endDate);
    if (days < 0) return `마감 ${Math.abs(days)}일 경과`;
    if (days === 0) return "오늘 마감";
    return `${days}일 남음`;
  }

  function dateRange(program) {
    if (program.status === "watch") return "차수별 공고 확인";
    if (program.status === "monthly") return "매월 확인";
    return `${program.startDate} ~ ${program.endDate}`;
  }

  function deadlineWeight(program) {
    if (program.status === "watch") return 40;
    if (program.status === "monthly") return 50;
    const days = daysUntil(program.endDate);
    return days < 0 ? 999 + Math.abs(days) : days;
  }

  function daysUntil(dateText) {
    return Math.ceil((parseDate(dateText).getTime() - today.getTime()) / 86400000);
  }

  function parseDate(dateText) {
    const [year, month, day] = String(dateText).split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function formatDate(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function makeSearchUrl(query) {
    return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  }

  function csvCell(value) {
    return `"${String(value).replace(/"/g, '""')}"`;
  }

  function readJson(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function icsDate(date) {
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  }

  function icsDateOnly(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("");
  }

  function escapeIcs(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function unique(items) {
    return [...new Set(items.filter(Boolean))];
  }
})();
