document.addEventListener("DOMContentLoaded", () => {
  // 沒有登入憑證就回登入頁
  const token = sessionStorage.getItem("adminToken");
  if (!token) {
    window.location.replace("adminLogin.html");
    return;
  }

  const campusList = document.getElementById("campusList");
  const overrideRows = document.getElementById("overrideRows");
  const addOverrideBtn = document.getElementById("addOverrideBtn");
  const errorMsg = document.getElementById("errorMsg");

  let campuses = []; // ["博愛校區", "天母校區"]
  let zones = []; // [{ id, campus, name, total, fixed }]
  let overrides = []; // [{ id, date, zoneId, fixed }]

  // 建立元素；文字一律用 textContent，使用者輸入的內容不會被當成 HTML
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 數字輸入框
  function numberInput(value, label) {
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.step = "1";
    input.value = value;
    input.setAttribute("aria-label", label);
    return input;
  }

  function textBtn(text, kind, onClick) {
    const btn = el("button", `text-btn ${kind}`, text);
    btn.type = "button";
    btn.addEventListener("click", onClick);
    return btn;
  }

  function showError(message) {
    errorMsg.textContent = message;
    errorMsg.hidden = !message;
  }

  function goLogin() {
    sessionStorage.removeItem("adminToken");
    window.location.replace("adminLogin.html");
  }

  // 呼叫後台 API；成功回傳資料，失敗顯示錯誤並回傳 null
  async function api(method, url, body) {
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401) {
        goLogin();
        return null;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showError(data.message || "操作失敗，請稍後再試");
        return null;
      }
      showError("");
      return data;
    } catch (err) {
      showError("無法連線到 server，請確認 server 已啟動");
      return null;
    }
  }

  const available = (z) => Math.max(0, z.total - z.fixed);
  const zoneName = (id) => zones.find((z) => z.id === id)?.name || "（已刪除）";

  // ---------- 停車區 ----------

  function renderCampuses() {
    campusList.replaceChildren();

    campuses.forEach((campus) => {
      const list = zones.filter((z) => z.campus === campus);
      const sum = list.reduce((n, z) => n + available(z), 0);

      const block = el("div", "campus-block");
      const title = el("h3", "section-bar", campus);
      title.appendChild(el("small", "", `可借 ${sum} 位`));
      block.appendChild(title);

      const table = el("table", "zone-table");
      table.innerHTML =
        "<thead><tr><th>停車區</th><th>總車位</th><th>固定車位（師生）</th><th>可借車位</th><th></th></tr></thead>";
      const tbody = el("tbody");

      if (list.length === 0) {
        const tr = el("tr", "empty-row");
        const td = el("td", "", "還沒有停車區");
        td.colSpan = 5;
        tr.appendChild(td);
        tbody.appendChild(tr);
      }
      list.forEach((z) => tbody.appendChild(zoneRow(z)));
      table.appendChild(tbody);
      block.appendChild(table);

      const addBtn = el("button", "add-btn", "＋ 新增停車區");
      addBtn.type = "button";
      addBtn.addEventListener("click", () => {
        tbody.querySelector(".empty-row")?.remove();
        tbody.appendChild(newZoneRow(campus));
        addBtn.hidden = true; // 一次新增一個，存好再新增下一個
      });
      block.appendChild(addBtn);

      campusList.appendChild(block);
    });
  }

  // 已經存在的停車區：名稱、總車位、固定車位改完就自動儲存
  function zoneRow(z) {
    const tr = el("tr", "zone-row");
    const name = el("input");
    name.type = "text";
    name.value = z.name;
    name.setAttribute("aria-label", "停車區名稱");
    const total = numberInput(z.total, `${z.name}總車位`);
    const fixed = numberInput(z.fixed, `${z.name}固定車位`);

    const save = async () => {
      await api("PUT", `/api/admin/parking/zones/${z.id}`, { name: name.value, total: total.value, fixed: fixed.value });
      loadAll(); // 成功或失敗都重抓，失敗的話數字會變回原本的
    };
    name.addEventListener("change", save);
    total.addEventListener("change", save);
    fixed.addEventListener("change", save);

    const tdName = el("td");
    tdName.appendChild(name);
    const tdTotal = el("td");
    tdTotal.appendChild(total);
    const tdFixed = el("td");
    tdFixed.appendChild(fixed);
    const tdDel = el("td");
    tdDel.appendChild(
      textBtn("刪除", "danger", async () => {
        if (!confirm(`確定要刪除「${z.name}」嗎？`)) return;
        if (await api("DELETE", `/api/admin/parking/zones/${z.id}`)) loadAll();
      })
    );

    tr.append(tdName, tdTotal, tdFixed, el("td", "available", String(available(z))), tdDel);
    return tr;
  }

  // 新增中的停車區：填好按儲存
  function newZoneRow(campus) {
    const tr = el("tr");
    const name = el("input");
    name.type = "text";
    name.placeholder = "停車區名稱";
    name.setAttribute("aria-label", "停車區名稱");
    const total = numberInput("", "總車位");
    const fixed = numberInput("0", "固定車位");

    const tdName = el("td");
    tdName.appendChild(name);
    const tdTotal = el("td");
    tdTotal.appendChild(total);
    const tdFixed = el("td");
    tdFixed.appendChild(fixed);
    const tdBtns = el("td");
    tdBtns.append(
      textBtn("儲存", "save", async () => {
        const body = { campus, name: name.value, total: total.value, fixed: fixed.value };
        if (await api("POST", "/api/admin/parking/zones", body)) loadAll();
      }),
      textBtn("取消", "cancel", () => {
        showError("");
        renderCampuses();
      })
    );

    tr.append(tdName, tdTotal, tdFixed, el("td"), tdBtns);
    setTimeout(() => name.focus());
    return tr;
  }

  // ---------- 特定日期調整 ----------

  function renderOverrides() {
    overrideRows.replaceChildren();
    addOverrideBtn.hidden = false;

    if (overrides.length === 0) {
      const tr = el("tr", "empty-row");
      const td = el("td", "", "沒有調整");
      td.colSpan = 5;
      tr.appendChild(td);
      overrideRows.appendChild(tr);
    }

    overrides.forEach((o) => {
      const zone = zones.find((z) => z.id === o.zoneId);
      const tr = el("tr");
      const tdDel = el("td");
      tdDel.appendChild(
        textBtn("刪除", "danger", async () => {
          if (await api("DELETE", `/api/admin/parking/overrides/${o.id}`)) loadAll();
        })
      );
      tr.append(
        el("td", "", o.date),
        el("td", "", zoneName(o.zoneId)),
        el("td", "", String(o.fixed)),
        el("td", "available", zone ? String(Math.max(0, zone.total - o.fixed)) : "—"),
        tdDel
      );
      overrideRows.appendChild(tr);
    });
  }

  addOverrideBtn.addEventListener("click", () => {
    if (zones.length === 0) {
      showError("請先新增停車區");
      return;
    }
    overrideRows.querySelector(".empty-row")?.remove();

    const tr = el("tr");
    const date = el("input");
    date.type = "date";
    date.setAttribute("aria-label", "日期");

    // 停車區下拉選單，依校區分組
    const zoneSelect = el("select");
    zoneSelect.setAttribute("aria-label", "停車區");
    campuses.forEach((campus) => {
      const group = el("optgroup");
      group.label = campus;
      zones.filter((z) => z.campus === campus).forEach((z) => {
        const opt = el("option", "", z.name);
        opt.value = z.id;
        group.appendChild(opt);
      });
      if (group.children.length) zoneSelect.appendChild(group);
    });

    const fixed = numberInput("", "固定車位");
    const preview = el("td", "available", "—");
    const updatePreview = () => {
      const zone = zones.find((z) => z.id === zoneSelect.value);
      preview.textContent = zone && fixed.value !== "" ? String(Math.max(0, zone.total - Number(fixed.value))) : "—";
    };
    zoneSelect.addEventListener("change", updatePreview);
    fixed.addEventListener("input", updatePreview);

    const tdDate = el("td");
    tdDate.appendChild(date);
    const tdZone = el("td");
    tdZone.appendChild(zoneSelect);
    const tdFixed = el("td");
    tdFixed.appendChild(fixed);
    const tdBtns = el("td");
    tdBtns.append(
      textBtn("儲存", "save", async () => {
        const body = { date: date.value, zoneId: zoneSelect.value, fixed: fixed.value };
        if (await api("POST", "/api/admin/parking/overrides", body)) loadAll();
      }),
      textBtn("取消", "cancel", () => {
        showError("");
        renderOverrides();
      })
    );

    tr.append(tdDate, tdZone, tdFixed, preview, tdBtns);
    overrideRows.appendChild(tr);
    addOverrideBtn.hidden = true;
    date.focus();
  });

  // ---------- 載入 ----------

  async function loadAll() {
    const data = await api("GET", "/api/admin/parking");
    if (!data) return;
    campuses = data.campuses;
    zones = data.zones;
    overrides = data.overrides;
    renderCampuses();
    renderOverrides();
  }

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST", headers: { Authorization: "Bearer " + token } });
    } catch (err) {
      // 連不上伺服器也照樣登出這一端
    }
    goLogin();
  });

  loadAll();
});
