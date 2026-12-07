//   從首頁按「登記」進來 -> from-index(前進動畫)
//   從第 2 頁按「上一步」回來 -> from-step2(倒退動畫)
// 放在最外面(不等 DOMContentLoaded)，讓畫面第一次出現前就加好，避免閃一下
const stepDirection = sessionStorage.getItem("stepDirection");
if (stepDirection === "forward") document.documentElement.classList.add("from-index");
if (stepDirection === "back") document.documentElement.classList.add("from-step2");
// 執行完上面就把stepDirection的項目刪除，重新整理就不會再執行一次
sessionStorage.removeItem("stepDirection");

document.addEventListener("DOMContentLoaded", () => { 
  // addEventListener 可以理解成監聽器「當某件事發生時，幫我執行某個函式」
  // DOMContentLoaded 簡單說就是html建立完成的時候
  
  const step1Form = document.getElementById("step1Form"); // 找所有id元素
  const startDate = step1Form.elements["startDate"];
  const endDate = step1Form.elements["endDate"];
  const savedData = sessionStorage.getItem("step1Data");

  const ADVANCE_DAYS = 2; // 要在活動開始「幾天前」提出申請，想改天數只要改這裡

  // 日期欄位需要用"YYYY-MM-DD"的格式
  // 用本地時間來算；toISOString() 是用 UTC，台灣早上 8 點前會變成「昨天」
  // padStart是可以用來補固定長度字串的空位
  const toDateStr = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const earliest = new Date(); // 取得現在時間
  earliest.setDate(earliest.getDate() + ADVANCE_DAYS); 
  // setDate和getDate剛好相反，就是把日期跟數字互換(15 <-> 15號)
  const earliestStart = toDateStr(earliest);
  startDate.min = earliestStart;

  // 選了開始日期之後，結束日期的最小值跟著變；如果原本選的結束日期變得比開始日期早，就清掉讓使用者重選
  startDate.addEventListener("change", () => {
    endDate.min = startDate.value;
    if (endDate.value && endDate.value < startDate.value) endDate.value = "";
  });

    // 如果使用者從第二頁跳回來的話需要把資料存回網頁
  if(savedData) {
    const data = JSON.parse(savedData); // JSON.parse() 是把字串轉回物件

    Object.keys(data).forEach((key) => {
      const field = step1Form.elements[key];
      if (!field) return;

      // 先處理有選項的部分
      if (field instanceof RadioNodeList || field.type === "checkbox" || field.type === "radio") {
        const options = field instanceof RadioNodeList ? Array.from(field) : [field];
        options.forEach((option) => {
          option.checked = option.value === data[key];
        });

      // 剩下都是文字，可以直接貼上
      } else {
        field.value = data[key];
      }
    });
  }
    // 剩餘車位：日期和校區都選好才顯示
  const spots = document.getElementById("spots");
  const WEEK = "日一二三四五六";

  async function loadSpots() {
    const area = step1Form.elements["area"].value;
    if (!area || !startDate.value || !endDate.value || endDate.value < startDate.value) {
      spots.hidden = true;
      return;
    }

    try {
      const query = new URLSearchParams({ campus: area, start: startDate.value, end: endDate.value });
      const res = await fetch(`/api/parking/remaining?${query}`);
      const data = await res.json();
      if (!data.ok || data.days.length === 0) throw new Error("no data"); // 還沒設定停車區就不顯示

      const title = document.createElement("p");
      title.className = "spots-title";
      title.textContent = `${area}剩餘車位`;
      spots.replaceChildren(title);

      data.days.forEach(({ date, left }) => {
        const row = document.createElement("div");
        row.className = "spots-row";
        const day = document.createElement("span");
        day.textContent = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${WEEK[new Date(`${date}T00:00:00`).getDay()]}）`;
        const state = document.createElement("span");
        state.className = left === 0 ? "full" : left <= 3 ? "low" : "ok"; // 剩 3 位以下變橘色
        state.textContent = left === 0 ? "已滿" : `剩 ${left} 位`;
        row.append(day, state);
        spots.appendChild(row);
      });
      spots.hidden = false;
    } catch (err) {
      spots.hidden = true; // 抓不到就不顯示，不影響填表
    }
  }

  // 日期或校區有變就重新查
  step1Form.addEventListener("change", (e) => {
    if (["startDate", "endDate", "area"].includes(e.target.name)) loadSpots();
  });
  loadSpots(); // 從第二頁回來時欄位已經填好，直接查一次

  // 第一步 -> 第二步
  step1Form.addEventListener("submit", (e) => {

    e.preventDefault();
	// 會讓我自己的JS優先動，阻止網頁自動跳轉
    const step1Data = Object.fromEntries(new FormData(step1Form).entries());
    const errors = [];

    if (!step1Data.unit || step1Data.unit.trim() === "")  errors.push("申請單位/系所"); 
    if (!step1Data.eventName || step1Data.eventName.trim() === "")  errors.push("活動名稱"); 
    if (!step1Data.startDate || step1Data.startDate.trim() === "")  errors.push("開始活動/停車日期"); 
    if (!step1Data.endDate || step1Data.endDate.trim() === "")  errors.push("結束活動/停車日期"); 
    if (!step1Data.area || step1Data.area.trim() === "")  errors.push("停車場地點");
    if (!step1Data.applicantName || step1Data.applicantName.trim() === "")  errors.push("申請人姓名");
    if (!step1Data.applicantEmail || step1Data.applicantEmail.trim() === "")  errors.push("申請人Email");
    if (!step1Data.applicantPhone || step1Data.applicantPhone.trim() === "")  errors.push("申請人聯絡電話");
    if (!step1Data.supervisorName || step1Data.supervisorName.trim() === "")  errors.push("單位主管姓名");
    if (!step1Data.supervisorEmail || step1Data.supervisorEmail.trim() === "")  errors.push("單位主管Email");
    const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || ""); // 簡單檢查有@和.就好，因為novalidate讓type=email失效
    if (step1Data.applicantEmail && !emailOk(step1Data.applicantEmail)) errors.push("申請人Email格式不正確");
    if (step1Data.supervisorEmail && !emailOk(step1Data.supervisorEmail)) errors.push("單位主管Email格式不正確");
    if (!step1Data.agree) errors.push("同意個資使用條款");
    if (!step1Data.deadlineAck) errors.push("確認申請期限");

    if (!DEBUG && errors.length > 0) {
      alert("尚未輸入以下欄位：\n" + errors.join("\n"));
      return;
    }

    sessionStorage.setItem("step1Data", JSON.stringify(step1Data));

    // 導向 stepTwo.html
    window.location.href = "stepTwo.html";
  });
});
