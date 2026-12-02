document.addEventListener("DOMContentLoaded", () => {
  const step2Form = document.getElementById("step2Form");
  const backBtn = document.getElementById("backBtn");
  const addVehicleBtn = document.getElementById("addVehicleBtn");
  const maxVehicle = 10;
  const vehicleList = document.getElementById("vehicleList");
  const vehicleCountEl = document.getElementById("vehicleCount");
  const spotWarn = document.getElementById("spotWarn");
  const noteInput = document.getElementById("note");
  noteInput.value = sessionStorage.getItem("step2Note") || ""; // 從第一頁回來或編輯重新送審時把備註填回去
  let spotDays = []; // 第一頁選的日期每天剩幾位

  // 更新車輛數
  function updateCount() {
    const groups = vehicleList.querySelectorAll(".vehicle-group");
    const count = vehicleList.querySelectorAll(".vehicle-group").length;
    vehicleCountEl.textContent = count;
    groups.forEach((group, i) => {
      group.querySelector(".plate-label").textContent = `車號 ${i + 1}`;
      group.querySelector(".delete-btn").style.display = count === 1 ? "none" : "";
    });

    vehicleCountEl.textContent = count;
    addVehicleBtn.style.display = count >= maxVehicle ? "none" : "";
    // 超過十輛addVehicleBtn會"none"也就是消失
    renderSpotWarn(count);
  }


  // 車輛數比那天剩的車位多，就列出那幾天
  function renderSpotWarn(count) {
    const short = spotDays.filter((d) => d.left < count);
    spotWarn.textContent = short
      .map((d) => `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8))} ${d.left === 0 ? "已滿" : `剩 ${d.left} 位`}`)
      .join("、");
    spotWarn.hidden = short.length === 0;
  }

  // 用第一頁的校區和日期查剩餘車位
  async function loadSpotDays() {
    const step1 = JSON.parse(sessionStorage.getItem("step1Data") || "null");
    if (!step1 || !step1.area || !step1.startDate || !step1.endDate) return;
    try {
      const query = new URLSearchParams({ campus: step1.area, start: step1.startDate, end: step1.endDate });
      const res = await fetch(`/api/parking/remaining?${query}`);
      const data = await res.json();
      if (!data.ok) return;
      spotDays = data.days;
      renderSpotWarn(vehicleList.querySelectorAll(".vehicle-group").length);
    } catch (err) {
      // 抓不到就不顯示提醒，不影響送出
    }
  }
  loadSpotDays();

  // 新增：把畫面上所有 .vehicle-group 的資料收集成陣列
  function collectVehicleData() {
    const groups = vehicleList.querySelectorAll(".vehicle-group");
    return Array.from(groups).map((group) => {
      // querySelectorAll() 是抓出所有符合條件(這邊的是css的某個選擇器，平常也可以放其他css的合法class)的元素，回傳的是 NodeList
      // 並且將NodeList轉成array

      const inputs = group.querySelectorAll("input");
      return {
        plateNo: inputs[0].value,
        driverName: inputs[1].value,
        driverPhone: inputs[2].value,
      };
    });
  }
    // 檢查每一台車的每個欄位,回傳缺少的欄位清單
  function validateVehicles() {
    const groups = vehicleList.querySelectorAll(".vehicle-group");
    const missing = [];

    groups.forEach((group, i) => {
      const [plate, name, phone] = group.querySelectorAll("input");
      const n = i + 1;

      if (!plate.value.trim()) missing.push(`車號 ${n}:車號`);
      if (!name.value.trim()) missing.push(`車號 ${n}:駕駛人姓名`);
      if (!phone.value.trim()) {
        missing.push(`車號 ${n}:駕駛人手機號碼`);
      } else if (!/^\+?[\d\s\-()]+$/.test(phone.value.trim()) || !/\d/.test(phone.value)) {
        missing.push(`車號 ${n}:手機號碼只能填數字`); // 含國際電話的顯示，並且不限長度
      }
    });

    return missing;
  }

  // 新增：把存起來的車輛陣列，還原成畫面上對應數量的 .vehicle-group，並填回值
  function restoreVehicleData(vehicles) {
    if (!vehicles || vehicles.length === 0) return;

    const firstGroup = vehicleList.querySelector(".vehicle-group");

    vehicles.forEach((vehicle, index) => {
      // 第一組沿用原本就存在的 HTML，其餘用複製的方式補齊
      let group = vehicleList.querySelectorAll(".vehicle-group")[index];
      if (!group) {
        group = firstGroup.cloneNode(true);
        group.querySelector(".plate-label").textContent = `車號 ${index + 1}`;
        vehicleList.appendChild(group);
      }
      const inputs = group.querySelectorAll("input");
      inputs[0].value = vehicle.plateNo || "";
      inputs[1].value = vehicle.driverName || "";
      inputs[2].value = vehicle.driverPhone || "";
    });
    updateCount();
  }

  // 新增：頁面載入時，檢查有沒有之前存過的車輛資料，有的話還原回畫面
  const savedStep2 = sessionStorage.getItem("step2Data");
  if (savedStep2) {
    restoreVehicleData(JSON.parse(savedStep2));
  }
  updateCount(); 

  // 修改：回到第一頁之前，先把目前 step2 的資料存起來
  backBtn.addEventListener("click", () => {
    sessionStorage.setItem("step2Data", JSON.stringify(collectVehicleData()));
    sessionStorage.setItem("step2Note", noteInput.value);
    sessionStorage.setItem("stepDirection", "back"); // 讓第一頁知道是「上一步」回來的，要播倒退動畫
    window.location.href = "stepOne.html";
  });

  // 新增一組車輛欄位（沒有變，跟原本一樣）
  addVehicleBtn.addEventListener("click", () => {
    const count = vehicleList.querySelectorAll(".vehicle-group").length;
    if(count>=maxVehicle) return;

    const firstGroup = vehicleList.querySelector(".vehicle-group");
    const newGroup = firstGroup.cloneNode(true);
    newGroup.querySelectorAll("input").forEach((input) => (input.value = ""));
    newGroup.querySelector(".plate-label").textContent = `車號 ${count + 1}`; 
    vehicleList.appendChild(newGroup);
    updateCount();
  });
  // 刪除車輛(事件委派:監聽整個 vehicleList,點到垃圾桶才處理)
  vehicleList.addEventListener("click", (e) => {
    const btn = e.target.closest(".delete-btn");
    if (!btn) return;

    if (vehicleList.querySelectorAll(".vehicle-group").length <= 1) return;

    btn.closest(".vehicle-group").remove();
    updateCount();   // 重新編號、更新計數、＋ 號會重新出現
  });

  // 送出整份申請
  step2Form.addEventListener("submit", async (e) => {
    console.log("submit 被觸發了");
    e.preventDefault();

    if (!DEBUG) {
      const missing = validateVehicles();
      if (missing.length > 0) {
        alert("尚未輸入以下欄位：\n" + missing.join("\n"));
        return;
      }
    }

    const step1Data = JSON.parse(sessionStorage.getItem("step1Data") || "{}");
    // 修改：改用 collectVehicleData()，才不會漏掉多台車的資料
    const vehicles = collectVehicleData();
    const fullData = { ...step1Data, vehicles, note: noteInput.value, debug: DEBUG};
    if(!DEBUG){
      try {
        const res = await fetch("/api/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fullData)
        });

      if (!res.ok) {
        alert("送出失敗，請稍後再試");
          return;
        }                      // ← 這個 } 關閉 if
      } catch (err) {          // ← 這個 } 關閉 try，然後接 catch
        console.error(err);
        alert("無法連線到伺服器，請確認後端有啟動");
        return;
      }                        // ← 這個 } 關閉 catch
    }
    

    alert("申請已送出");


    // 修改：送出後兩份暫存資料都要清掉
    sessionStorage.setItem("registrationData", JSON.stringify(fullData));
    sessionStorage.removeItem("step1Data");
    sessionStorage.removeItem("step2Data");
    sessionStorage.removeItem("step2Note");
    window.location.href = "success.html";
  });
});
