document.addEventListener("DOMContentLoaded", () => {
  // 沒有登入憑證就回登入頁
  const token = sessionStorage.getItem("adminToken");
  if (!token) {
    window.location.replace("adminLogin.html");
    return;
  }

  const tabsBox = document.getElementById("tabs");
  const searchInput = document.getElementById("searchInput");
  const rowsBox = document.getElementById("rows");
  const emptyMsg = document.getElementById("emptyMsg");
  const errorMsg = document.getElementById("errorMsg");
  const summary = document.getElementById("summary");
  const logoutBtn = document.getElementById("logoutBtn");

  const rejectDialog = document.getElementById("rejectDialog");
  const rejectForm = document.getElementById("rejectForm");
  const rejectTarget = document.getElementById("rejectTarget");
  const rejectReason = document.getElementById("rejectReason");
  const rejectError = document.getElementById("rejectError");
  const rejectCancel = document.getElementById("rejectCancel");
  const rejectSubmit = document.getElementById("rejectSubmit");

  const approveDialog = document.getElementById("approveDialog");
  const approveForm = document.getElementById("approveForm");
  const approveTarget = document.getElementById("approveTarget");
  const daySummary = document.getElementById("daySummary");
  const approveAlert = document.getElementById("approveAlert");
  const allocTable = document.getElementById("allocTable");
  const approveError = document.getElementById("approveError");
  const approveCancel = document.getElementById("approveCancel");
  const applyAll = document.getElementById("applyAll");
  const approveSubmit = document.getElementById("approveSubmit");
  const capGrid = document.getElementById("capGrid");
  const capLabel = document.getElementById("capLabel");
  const capDate = document.getElementById("capDate");

  const STATUS_TABS = ["全部", "審查中", "申請通過", "已退回", "已取消", "已過期"];
  const GROUP_TITLES = ["審查中", "申請通過", "已過期 / 已取消 / 已退回"];
  const SOON_DAYS = 5; // 審查中的申請，開始日期在幾天內要提醒
  const STATUS_CLASS = {
    審查中: "status-pending",
    申請通過: "status-approved",
    已退回: "status-rejected",
    已取消: "status-cancelled",
  };

  let applications = []; // 從 API 抓回來的全部申請
  let currentTab = "全部";
  let keyword = "";
  let openId = null;              // 目前展開的那筆申請 id
  const detailCache = new Map();  // 已經抓過的詳細資料，避免重複抓

  // 建立一個元素；文字一律用 textContent 放進去，
  // 不用 innerHTML，這樣使用者填的內容不會被當成 HTML 執行
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 憑證無效或過期：清掉並回登入頁
  function goLogin() {
    sessionStorage.removeItem("adminToken");
    window.location.replace("adminLogin.html");
  }

  function showError(message) {
    errorMsg.textContent = message;
    errorMsg.hidden = false;
  }

  // 這筆申請屬不屬於某個分頁
  // 審查中、申請通過只算還沒過期的；已過期看 expired；已取消、已退回只看狀態
  function inTab(a, tab) {
    if (tab === "全部") return true;
    if (tab === "已過期") return a.expired;
    if (tab === "審查中" || tab === "申請通過") return a.status === tab && !a.expired;
    return a.status === tab;
  }

  function countOf(tab) {
    return applications.filter((a) => inTab(a, tab)).length;
  }

  // 從今天到 dateStr("YYYY-MM-DD") 差幾天；0 = 今天，負數 = 已經過了
  function daysFromToday(dateStr) {
    const [y, m, d] = String(dateStr).split("-").map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((new Date(y, m - 1, d) - today) / 86400000);
  }

  // 審查中、沒過期、開始日期在 SOON_DAYS 天內的，回傳提醒文字；不用提醒就回傳空字串
  function soonLabel(a) {
    if (a.expired || a.status !== "審查中") return "";
    const d = daysFromToday(a.startDate);
    if (d < 0 || d > SOON_DAYS) return "";
    return d === 0 ? "今天開始" : d === 1 ? "明天開始" : `${d} 天後開始`;
  }
  function renderTabs() {
    tabsBox.replaceChildren();
    STATUS_TABS.forEach((status) => {
      const btn = el("button", "tab" + (status === currentTab ? " active" : ""), `${status} ${countOf(status)}`);
      btn.type = "button";
      btn.addEventListener("click", () => {
        currentTab = status;
        render();
      });
      tabsBox.appendChild(btn);
    });
  }

  function renderRows() {
    const kw = keyword.trim();
    const shown = applications.filter((a) => {
      const okTab = inTab(a, currentTab);
      const okText = !kw || [a.applicantName, a.unit, a.eventName].some((s) => String(s || "").includes(kw));
      return okTab && okText;
    });

    rowsBox.replaceChildren();
    emptyMsg.hidden = shown.length > 0;

    let lastGroup = -1;
    shown.forEach((a) => {
      // 「全部」分頁：每一區開頭加一列區塊標題
      const group = a.group;
      if (currentTab === "全部" && group !== lastGroup) {
        const count = shown.filter((x) => x.group === group).length;
        rowsBox.appendChild(el("div", "section-head", `${GROUP_TITLES[group]}　${count}`));
        lastGroup = group;
      }

      const row = el("div", "row");
      if (a.expired) row.classList.add("row-expired");
      const isOpen = openId === a.id;
      row.classList.add("row-clickable");
      if (isOpen) row.classList.add("open");
      row.tabIndex = 0;
      row.setAttribute("aria-expanded", String(isOpen));
      row.addEventListener("click", () => toggleDetail(a.id));
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target === row) toggleDetail(a.id);
      });

      const nameCell = el("div", "cell-name", a.applicantName);
      if (a.debug) nameCell.appendChild(el("span", "test-tag", "測試"));
      nameCell.prepend(el("span", "row-arrow", isOpen ? "▾" : "▸"));
      row.appendChild(nameCell);

      const eventCell = el("div");
      eventCell.appendChild(el("div", "cell-event", a.eventName));
      eventCell.appendChild(el("div", "cell-sub", a.unit));
      row.appendChild(eventCell);

      const dateCell = el("div", "", `${a.startDate} ~ ${a.endDate}`);
      const soon = soonLabel(a);
      if (soon) {
        row.classList.add("row-soon");
        dateCell.appendChild(el("div", "soon-tag", `⚠ ${soon}`));
      }
      if (a.shortage) dateCell.appendChild(el("div", "short-tag", "⚠ 車位不足"));
      row.appendChild(dateCell);
      row.appendChild(el("div", "", a.area));
      row.appendChild(el("div", "", String(a.vehicleCount)));

      const statusCell = el("div");
      statusCell.appendChild(el("span", "pill " + (STATUS_CLASS[a.status] || ""), a.status));
      if (a.status === "已退回" && a.rejectReason) {
        statusCell.appendChild(el("div", "cell-sub", a.rejectReason));
      }
      row.appendChild(statusCell);

      // 操作欄：只有「審查中」可以通過 / 退回
      const actionCell = el("div", "cell-actions");
      if (a.status === "審查中" && !a.expired) {
        const approveBtn = el("button", "action-btn approve", "通過");
        approveBtn.type = "button";
        approveBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          approve(a, approveBtn);
        });

        const rejectBtn = el("button", "action-btn reject", "退回");
        rejectBtn.type = "button";
        rejectBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openReject(a);
        });

        actionCell.append(approveBtn, rejectBtn);
      } else {
        actionCell.appendChild(el("span", "cell-sub", "—"));
      }
      row.appendChild(actionCell);

      rowsBox.appendChild(row);
      if (isOpen) rowsBox.appendChild(buildDetail(a.id));
    });
  }

  function render() {
    summary.textContent = `待審查 ${countOf("審查中")} 筆`;
    renderTabs();
    renderRows();
  }

  searchInput.addEventListener("input", () => {
    keyword = searchInput.value;
    renderRows();
  });

  logoutBtn.addEventListener("click", async () => {
    try {
      await fetch("/api/admin/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      });
    } catch (err) {
      // 連不上伺服器也照樣登出這一端
    }
    goLogin();
  });

  async function loadApplications() {
    try {
      const res = await fetch("/api/admin/applications", {
        headers: { Authorization: "Bearer " + token },
      });
      if (res.status === 401) {
        goLogin();
        return;
      }
      if (!res.ok) throw new Error("bad status");

      const data = await res.json();
      applications = data.applications || [];
      detailCache.clear(); // 重新載入列表時，詳細資料也要重抓(例如審核後的退回理由)
      loadCapacity(); // 審核完車位也會變，總覽一起更新
      render();
    } catch (err) {
      showError("無法載入申請資料，請確認 server 已啟動後重新整理");
    }
  }
    // ---------- 車位總覽 ----------

  const CAP_DAYS = 10; // 一次看幾天
  let capStart = ""; // 總覽的開始日期，空的 = 今天

  // "YYYY-MM-DD" 往後加幾天
  function addDays(dateStr, n) {
    const d = new Date(`${dateStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  async function loadCapacity() {
    try {
      const query = capStart ? `?start=${capStart}&days=${CAP_DAYS}` : `?days=${CAP_DAYS}`;
      const res = await fetch(`/api/admin/capacity${query}`, {
        headers: { Authorization: "Bearer " + token },
      });
      if (res.status === 401) return goLogin();
      if (!res.ok) throw new Error("bad status");
      renderCapacity(await res.json());
    } catch (err) {
      capGrid.replaceChildren(el("p", "cap-empty", "無法載入車位資料"));
    }
  }

  function renderCapacity(data) {
    capStart = data.start;
    const last = data.dates[data.dates.length - 1];
    capLabel.textContent = `${data.start.replaceAll("-", "/")} – ${last.slice(5).replace("-", "/")}`;
    capDate.value = data.start;

    capGrid.style.gridTemplateColumns = `110px repeat(${data.dates.length}, minmax(64px, 1fr))`;
    capGrid.replaceChildren(el("div"));
    data.dates.forEach((d) => capGrid.appendChild(el("div", "cap-day", dayLabel(d))));


    // 今天的日期變綠色粗體
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const todayIdx = data.dates.indexOf(today);
    if (todayIdx >= 0) capGrid.children[1 + todayIdx].classList.add("is-today");
    data.campuses.forEach((c) => {
      capGrid.appendChild(el("div", "cap-campus", c.campus));
      c.days.forEach((day) => {
        const left = day.capacity - day.used;
        let kind = "ok";
        let note = `剩 ${left}`;
        if (day.zones.length === 0) [kind, note] = ["none", "未設定"]; // 這個校區還沒有停車區
        else if (left < 0) [kind, note] = ["over", `超出 ${-left}`];
        else if (left === 0) [kind, note] = ["full", "已滿"];
        else if (left <= 3) kind = "low";

        const cell = el("div", `cap-cell ${kind}`);
        cell.appendChild(el("b", "", note)); // 只顯示剩幾位，已核准幾台放在滑鼠提示裡
        cell.title = day.zones.map((z) => `${z.name}　已核准 ${z.used} / 可借 ${z.capacity}`).join("\n") || "沒有停車區";
        capGrid.appendChild(cell);
      });
    });
  }

  document.getElementById("capPrev").addEventListener("click", () => {
    capStart = addDays(capStart, -CAP_DAYS);
    loadCapacity();
  });

  document.getElementById("capNext").addEventListener("click", () => {
    capStart = addDays(capStart, CAP_DAYS);
    loadCapacity();
  });

  // 點中間的日期：打開日曆選開始日期
  capLabel.addEventListener("click", () => {
    if (capDate.showPicker) capDate.showPicker();
    else capDate.focus();
  });

  capDate.addEventListener("change", () => {
    if (!capDate.value) return;
    capStart = capDate.value;
    loadCapacity();
  });

  // ---------- 展開詳細資料 ----------

  function toggleDetail(id) {
    openId = openId === id ? null : id;
    renderRows();
  }

  function buildDetail(id) {
    const box = el("div", "row-detail");
    const cached = detailCache.get(id);
    if (cached) {
      fillDetail(box, cached);
    } else {
      box.appendChild(el("p", "cell-sub", "載入中…"));
      loadDetail(id, box);
    }
    return box;
  }

  async function loadDetail(id, box) {
    try {
      const res = await fetch(`/api/admin/applications/${id}`, {
        headers: { Authorization: "Bearer " + token },
      });
      if (res.status === 401) {
        goLogin();
        return;
      }
      if (!res.ok) throw new Error("bad status");
      const data = await res.json();
      detailCache.set(id, data.application);
      fillDetail(box, data.application);
    } catch (err) {
      box.replaceChildren(el("p", "admin-error", "無法載入詳細資料，請重新整理再試"));
    }
  }

  function formatTime(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("zh-TW", {
      hour12: false,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }); // 不顯示秒數
  }

  function fillDetail(box, d) {
    box.replaceChildren();

    // 聯絡資料：分成三張小卡片，每張是「標題 + 一列一列的欄位」
    const groups = [
      ["登記人", [
        ["姓名", d.applicantName],
        ["單位", d.unit],
        ["電話", d.applicantPhone],
        ["Email", d.applicantEmail],
      ]],
      ["單位主管", [
        ["姓名", d.supervisorName],
        ["Email", d.supervisorEmail],
      ]],
      ["審核紀錄", [
        ["申請", formatTime(d.createdAt)],
        ["審核", d.reviewedAt ? formatTime(d.reviewedAt) : "尚未審核"],
        ...(d.rejectReason ? [["退回理由", d.rejectReason]] : []),
      ]],
    ];

    const info = el("div", "detail-groups");
    groups.forEach(([title, fields]) => {
      const card = el("section", "detail-group");
      card.appendChild(el("h3", "detail-group-title", title));
      const list = el("dl", "detail-list");
      fields.forEach(([label, value]) => {
        list.append(el("dt", "", label), el("dd", "", value || "—"));
      });
      card.appendChild(list);
      info.appendChild(card);
      });
    // 全部放在同一張卡片裡，上排聯絡資料、下排左邊車輛右邊備註，中間用細線分開
    const lower = el("div", "detail-lower");
    lower.append(vehicleSection(d), noteSection(d));
    const panel = el("div", "detail-panel");
    panel.append(info, lower);
    box.appendChild(panel);
  }
  // 車輛清單
  function vehicleSection(d) {
    const wrap = el("div", "detail-cars");
    const vehicles = d.vehicles || [];
    // wrap.appendChild(el("div", "detail-title", `車輛 ${vehicles.length} 台`));
    if (vehicles.length === 0) {
      wrap.appendChild(el("p", "cell-sub", "沒有車輛資料"));
      return wrap;
    }

    const table = el("table", "vehicle-table");
    const head = el("tr");
    const parking = d.parking || null; // 申請通過才有停車位置
    ["車牌", "駕駛人", "電話", ...(parking ? ["停車位置"] : [])].forEach((t) =>
      head.appendChild(el("th", "", t))
    );
    table.appendChild(el("thead")).appendChild(head);

    const body = el("tbody");
    vehicles.forEach((v, i) => {
      const tr = el("tr");
      tr.appendChild(el("td", "plate", v.plateNo || "—"));
      [v.driverName, v.driverPhone].forEach((t) => tr.appendChild(el("td", "", t || "—")));
      if (parking) tr.appendChild(parkingCell(parking[i]));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }
  // 備註：申請人寫的(有才顯示) + 管理員自己的(可以改)
  function noteSection(d) {
    const wrap = el("section", "note-group");

    if (d.note) {
      wrap.append(el("h3", "detail-group-title", "申請人備註"), el("p", "note-text", d.note));
    }

    wrap.appendChild(el("h3", "detail-group-title", "管理員備註"));
    const input = el("textarea", "admin-note");
    input.rows = 2;
    input.maxLength = 200;
    input.value = d.adminNote || "";
    input.setAttribute("aria-label", "管理員備註");

    const saveBtn = el("button", "note-save", "儲存");
    saveBtn.type = "button";
    saveBtn.hidden = true; // 有改字才出現
    const msg = el("span", "note-msg");
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true;
      msg.textContent = "";
      try {
        const res = await fetch(`/api/admin/applications/${d.id}/note`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ note: input.value }),
        });
        if (res.status === 401) return goLogin();
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "儲存失敗");
        d.adminNote = data.adminNote; // detailCache 存的是同一個物件，收起再展開也會是新的
        saveBtn.hidden = true;
        msg.textContent = "已儲存";
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        saveBtn.disabled = false;
      }
    });
    // 跟存過的內容不一樣才出現儲存；再改字就把「已儲存」拿掉
    input.addEventListener("input", () => {
      saveBtn.hidden = input.value.trim() === (d.adminNote || "");
      msg.textContent = "";
    });
    const row = el("div", "note-actions");
    row.append(saveBtn, msg);
    wrap.append(input, row);
    return wrap;
  }
  // 一台車的停車位置：整段都停同一區就只寫區名，有換區才一段一段列日期
  function parkingCell(p) {
    const td = el("td", "park-cell");
    const spans = p ? p.spans : [];
    if (spans.length === 0 || spans.every((s) => s.zone === "未指定")) td.classList.add("miss"); // 沒分配到就用灰色
    if (spans.length === 0) td.textContent = "—";
    else if (spans.length === 1) td.textContent = spans[0].zone;
    else {
      spans.forEach((s) => {
        const days = s.from === s.to ? md(s.from) : `${md(s.from)}~${md(s.to)}`;
        td.appendChild(el("div", "", `${days} ${s.zone}`));
      });
    }
    return td;
  }
  // 送出審核；成功回傳 true，失敗回傳錯誤訊息
  async function review(id, action, reason = "", allocation = null) {
    try {
      const res = await fetch(`/api/admin/applications/${id}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ action, reason, allocation }),
      });
      if (res.status === 401) {
        goLogin();
        return "請先登入";
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.message || "審核失敗，請稍後再試";
      return true;
    } catch (err) {
      return "無法連線到 server，請確認 server 已啟動";
    }
  }

  // ---------- 通過：分配車位 ----------

  let approving = null; // { app, plan, picks }；picks[日期] = 每台車選的停車區 id

  const WEEK = "日一二三四五六";
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  const dayLabel = (d) => `${md(d)} (${WEEK[new Date(`${d}T00:00:00`).getDay()]})`;

  // 向 server 拿分配建議；成功回傳資料，失敗回傳錯誤訊息
  async function getPlan(id) {
    try {
      const res = await fetch(`/api/admin/applications/${id}/plan`, {
        headers: { Authorization: "Bearer " + token },
      });
      if (res.status === 401) {
        goLogin();
        return "請先登入";
      }
      const data = await res.json().catch(() => ({}));
      return res.ok ? data : data.message || "無法取得車位資料";
    } catch (err) {
      return "無法連線到 server，請確認 server 已啟動";
    }
  }

  // 按「通過」：打開分配視窗，系統先填好建議
  async function approve(a, btn) {
    btn.disabled = true;
    const plan = await getPlan(a.id);
    btn.disabled = false;

    if (typeof plan === "string") {
      showError(plan);
      return;
    }
    if (plan.zones.length === 0) {
      showError(`${plan.campus}還沒有停車區，請先到車位設定新增`);
      return;
    }

    approving = { app: a, plan, picks: structuredClone(plan.suggestion) };
    const range = a.startDate === a.endDate ? md(a.startDate) : `${md(a.startDate)}–${md(a.endDate)}`;
    approveTarget.textContent = `${a.applicantName} · ${a.eventName} · ${a.area} · ${range} · ${plan.vehicles.length} 台車`;
    approveError.hidden = true;

    applyAll.replaceChildren(new Option("全部套用同一停車區", ""), ...plan.zones.map((z) => new Option(z.name, z.id)));
    renderAllocation();
    approveDialog.showModal();
  }

  // 照目前的選擇，找出這天哪幾台車超出停車區的車位(依車輛順序，超過剩餘數的才算)
  function overflowOn(date) {
    const left = { ...approving.plan.remaining[date] };
    return approving.picks[date].map((zid) => {
      left[zid] -= 1;
      return left[zid] < 0;
    });
  }

  // 停車區在這筆之前的狀況：剩 N / 已滿 / 超出 N
  const zoneState = (n) => (n > 0 ? `剩 ${n}` : n === 0 ? "已滿" : `超出 ${-n}`);

  function renderAllocation() {
    const { plan, picks } = approving;
    const need = plan.vehicles.length;

    // 上方每天的狀況：整個校區在這筆之前還剩幾位
    const shortages = [];
    daySummary.replaceChildren();
    plan.dates.forEach((date) => {
      const before = Object.values(plan.remaining[date]).reduce((s, n) => s + n, 0);
      const lack = need - Math.max(0, before);
      if (lack > 0) shortages.push(`${md(date)} 缺 ${lack} 位`);

      const state = before > 0 ? `剩 ${before} 位` : before === 0 ? "已滿" : `超出 ${-before}`;
      const box = el("div", "day-box" + (lack > 0 ? " short" : ""));
      box.append(el("b", "", dayLabel(date)), el("span", "", `${state}，需要 ${need}`));
      daySummary.appendChild(box);
    });

    approveAlert.hidden = shortages.length === 0;
    approveAlert.textContent = `⚠ 車位不足：${shortages.join("、")}`;
    approveSubmit.textContent = shortages.length ? "仍要通過" : "通過";
    approveSubmit.classList.toggle("over", shortages.length > 0);

    // 車輛 × 日期 的表格，每一格選停車區
    allocTable.replaceChildren();
    const head = el("tr");
    head.appendChild(el("th", "", "車輛"));
    plan.dates.forEach((date) => head.appendChild(el("th", "", dayLabel(date))));
    allocTable.appendChild(el("thead")).appendChild(head);

    const body = el("tbody");
    const overflow = Object.fromEntries(plan.dates.map((d) => [d, overflowOn(d)]));
    plan.vehicles.forEach((v, i) => {
      const tr = el("tr");
      const carCell = el("td");
      carCell.append(el("span", "plate", v.plateNo), el("span", "car-name", v.driverName));
      tr.appendChild(carCell);

      plan.dates.forEach((date) => {
        const select = el("select", "zone-select");
        select.setAttribute("aria-label", `${v.plateNo} ${md(date)} 停車區`);
        plan.zones.forEach((z) => {
          select.appendChild(new Option(`${z.name}（${zoneState(plan.remaining[date][z.id])}）`, z.id));
        });
        select.value = picks[date][i];
        if (overflow[date][i]) select.classList.add("bad"); // 這台車排不進這區
        select.addEventListener("change", () => {
          picks[date][i] = select.value;
          renderAllocation();
        });

        const td = el("td");
        td.appendChild(select);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    allocTable.appendChild(body);
  }

  applyAll.addEventListener("change", () => {
    if (!applyAll.value) return;
    approving.plan.dates.forEach((date) => approving.picks[date].fill(applyAll.value));
    applyAll.value = "";
    renderAllocation();
  });

  approveCancel.addEventListener("click", () => approveDialog.close());

  approveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    approveSubmit.disabled = true;
    const result = await review(approving.app.id, "approve", "", approving.picks);
    approveSubmit.disabled = false;

    if (result !== true) {
      approveError.textContent = result;
      approveError.hidden = false;
      return;
    }
    approveDialog.close();
    errorMsg.hidden = true;
    loadApplications();
  });

  // 退回：打開對話框填理由
  let rejectingId = null;

  function openReject(a) {
    rejectingId = a.id;
    rejectTarget.textContent = `${a.applicantName}／${a.eventName}（${a.startDate} ~ ${a.endDate}）`;
    rejectReason.value = "";
    rejectError.hidden = true;
    rejectDialog.showModal();
    rejectReason.focus();
  }

  rejectCancel.addEventListener("click", () => rejectDialog.close());

  rejectForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const reason = rejectReason.value.trim();
    if (!reason) {
      rejectError.textContent = "請填寫退回理由";
      rejectError.hidden = false;
      return;
    }

    rejectSubmit.disabled = true;
    const result = await review(rejectingId, "reject", reason);
    rejectSubmit.disabled = false;

    if (result !== true) {
      rejectError.textContent = result;
      rejectError.hidden = false;
      return;
    }
    rejectDialog.close();
    errorMsg.hidden = true;
    loadApplications();
  });

  loadApplications();
});
