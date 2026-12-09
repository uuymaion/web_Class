// debug.js
(function () {
  const params = new URLSearchParams(location.search);

  // 預設就開啟;網址加 ?debug=0 關閉、?debug=1 再打開;存在 sessionStorage,換頁後仍有效
  if (params.get("debug") === "1") sessionStorage.setItem("debug", "1");
  if (params.get("debug") === "0") sessionStorage.setItem("debug", "0"); // 記住關掉了,不然換頁又會變回預設的開啟

  window.DEBUG = sessionStorage.getItem("debug") !== "0"; // 沒設定過也算開啟

  if (window.DEBUG) {
    // 右上角小標籤,避免忘記自己開著
    document.addEventListener("DOMContentLoaded", () => {
      const tag = document.createElement("div");
      tag.textContent = "DEBUG 模式";
      tag.style.cssText =
        "position:fixed;top:8px;right:8px;z-index:9999;background:#d93025;" +
        "color:#fff;font-size:12px;padding:2px 8px;border-radius:4px;";
      document.body.appendChild(tag);
    });
    // ---------- 隨機填入測試資料(只有 DEBUG 模式才有) ----------
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const digits = (n) => Array.from({ length: n }, () => randInt(0, 9)).join("");
    const randName = () =>
      pick(["王", "李", "陳", "林", "張", "黃", "吳", "劉"]) +
      pick(["小明", "大華", "美玲", "志豪", "雅婷", "建宏", "怡君", "冠宇"]);
    const randPhone = () => "09" + digits(8);
    const randPlate = () => {
      const letters = Array.from({ length: 3 }, () => String.fromCharCode(65 + randInt(0, 25))).join("");
      return `${letters}-${digits(4)}`;
    };
    // 今天 + n 天，格式 YYYY-MM-DD(用本地時間)
    const dateAfter = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const setValue = (selector, value) => {
      const el = document.querySelector(selector);
      if (el) el.value = value;
    };

    // 首頁左上角加一顆「後台」按鈕,不用改網址就能進後台
    document.addEventListener("DOMContentLoaded", () => {
      if (!document.getElementById("home")) return; // 只有首頁需要

      const link = document.createElement("a");
      link.href = "adminLogin.html";
      link.textContent = "後台";
      link.style.cssText =
        "position:fixed;top:34px;right:8px;z-index:9999;background:#1F5F4A;" +
        "color:#fff;text-decoration:none;font-size:12px;padding:4px 10px;border-radius:4px;";
      document.body.appendChild(link);
    });

    // 步驟 1：申請資料
    function fillStep1() {
      const start = randInt(3, 20); // 符合「3 天前申請」的規則
      const n = randInt(100, 999);
      setValue("#unit", pick(["資訊科學系", "體育學院", "音樂系", "數學系", "訪客"]));
      setValue("#eventName", pick(["迎新茶會", "校慶園遊會", "社團成果展", "籃球友誼賽", "畢業展"]));
      setValue("#startDate", dateAfter(start));
      document.querySelector("#startDate")?.dispatchEvent(new Event("change")); // 讓結束日的最小值跟著更新
      setValue("#endDate", dateAfter(start + randInt(0, 3))); // 結束日不早於開始日
      const area = pick(Array.from(document.querySelectorAll('input[name="area"]')));
      area.checked = true;
      area.dispatchEvent(new Event("change", { bubbles: true })); // 讓剩餘車位跟著更新
      setValue("#applicantName", randName());
      setValue("#applicantPhone", randPhone());
      setValue("#applicantEmail", `test${n}@example.com`);
      setValue("#supervisorName", randName());
      setValue("#supervisorEmail", `boss${n}@example.com`);
      document.querySelectorAll('input[name="agree"], input[name="deadlineAck"]').forEach((el) => (el.checked = true));
    }

    // 步驟 2：車輛(隨機 1~3 台，不夠就按「＋」補)
    function fillStep2() {
      const addBtn = document.getElementById("addVehicleBtn");
      const target = randInt(1, 3);
      const current = document.querySelectorAll("#vehicleList .vehicle-group").length;
      for (let i = current; i < target; i++) addBtn.click();

      document.querySelectorAll("#vehicleList .vehicle-group").forEach((group) => {
        const inputs = group.querySelectorAll("input");
        inputs[0].value = randPlate();
        inputs[1].value = randName();
        inputs[2].value = randPhone();
      });
    }
    // 查詢頁：從目前的申請資料裡隨機挑一個人，填入姓名和手機
    function fillQuery() {
      const apps = JSON.parse(localStorage.getItem("mock_applications") || "[]"); // 假資料存在這裡
      const role = document.querySelector('input[name="role"]:checked').value;
      const people = role === "driver"
        ? apps.flatMap((a) => (a.vehicles || []).map((v) => ({ name: v.driverName, phone: v.driverPhone })))
        : apps.map((a) => ({ name: a.applicantName, phone: a.applicantPhone }));
      const valid = people.filter((p) => p.name && p.phone); // 沒填完整的跳過，不然會查不到
      if (valid.length === 0) {
        alert("目前沒有申請資料");
        return;
      }
      const person = pick(valid);
      setValue("#queryName", person.name);
      setValue("#queryPhone", person.phone);
    }

    // 查詢頁右上角加一顆「自動填入」按鈕
    document.addEventListener("DOMContentLoaded", () => {
      if (!document.getElementById("searchForm")) return; // 只有查詢頁需要

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "自動填入";
      btn.style.cssText =
        "position:fixed;top:34px;right:8px;z-index:9999;background:#1F5F4A;" +
        "color:#fff;border:none;font-size:12px;padding:4px 10px;border-radius:4px;cursor:pointer;";
      btn.addEventListener("click", fillQuery);
      document.body.appendChild(btn);
    });
    // 在步驟 1、步驟 2 頁面左上角加一顆「隨機填入」按鈕
    document.addEventListener("DOMContentLoaded", () => {
      const isStep1 = document.getElementById("step1Form");
      const isStep2 = document.getElementById("step2Form");
      if (!isStep1 && !isStep2) return; // 其他頁面不需要

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "隨機填入";
      btn.style.cssText =
        "position:fixed;top:34px;right:8px;z-index:9999;background:#1F5F4A;" +
        "color:#fff;border:none;font-size:12px;padding:4px 10px;border-radius:4px;cursor:pointer;";
      btn.addEventListener("click", () => (isStep1 ? fillStep1() : fillStep2()));
      document.body.appendChild(btn);
    });
  }
})();