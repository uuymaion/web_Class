// mockData.js
// 假資料的初始內容，第一次打開或按「重設假資料」時會複製進 localStorage
// 因為雙擊打開的網頁不能用fetch讀.json，所以寫成JS檔用<script>載入

(function () {
  // 今天 + n 天的日期，格式 YYYY-MM-DD(用台灣時間)
  // 日期都用「今天往後幾天」算，所以哪一天demo都會有審查中、即將開始、已過期的資料
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  };
  const time = (n) => new Date(Date.now() + n * 86400000).toISOString(); // 申請時間、審核時間用

  const car = (plateNo, driverName, driverPhone) => ({ plateNo, driverName, driverPhone });

  const NAMES = ["陳冠宇", "林怡君", "黃柏翰", "張雅婷", "李承恩", "王詩涵", "吳宗翰", "劉佳蓉", "蔡宇軒", "楊佩珊", "許家豪", "鄭欣怡"];
  const guests = (prefix, count, offset = 0) =>
    Array.from({ length: count }, (_, i) =>
      car(`${prefix}-${((2468 + i * 1379) % 9000) + 1000}`, NAMES[(i + offset) % NAMES.length], `09${String(12345678 + (i + offset) * 7654321).slice(-8)}`));

  // 停車區
  const parking = {
    zones: [
      { id: "z1", campus: "博愛校區", name: "行政大樓地下停車場", total: 30, fixed: 22 },
      { id: "z2", campus: "博愛校區", name: "操場旁停車區", total: 12, fixed: 8 },
      { id: "z3", campus: "天母校區", name: "天母校區停車場", total: 20, fixed: 14 },
    ],
    overrides: [{ id: "o1", date: day(6), zoneId: "z1", fixed: 28 }], // 這天行政大樓只剩2位可借
  };

  // 申請
  const applications = [
    {
      id: 1001, createdAt: time(-5), status: "審查中",
      unit: "資訊科學系", eventName: "資科系期末成果展", startDate: day(4), endDate: day(5), area: "博愛校區",
      applicantName: "王小明", applicantPhone: "0912345678", applicantEmail: "ming@example.com",
      supervisorName: "陳主任", supervisorEmail: "chen@example.com", note: "評審老師需要停車",
      vehicles: [car("ABC-1234", "李大同", "0933222333"), car("RBA-5678", "王小明", "0912345678"), car("AKK-0021", "周老師", "0955666777")],
    },
    {
      id: 1002, createdAt: time(-8), status: "申請通過", reviewedAt: time(-6),
      unit: "資訊科學系", eventName: "系學會迎新座談", startDate: day(9), endDate: day(10), area: "博愛校區",
      applicantName: "王小明", applicantPhone: "0912345678", applicantEmail: "ming@example.com",
      supervisorName: "陳主任", supervisorEmail: "chen@example.com", note: "",
      vehicles: [car("ABC-1234", "李大同", "0933222333"), car("BCD-8899", "林佳穎", "0921000111")],
      allocation: { [day(9)]: ["z1", "z1"], [day(10)]: ["z1", "z2"] },
    },
    {
      id: 1003, createdAt: time(-35), status: "申請通過", reviewedAt: time(-31),
      unit: "資訊科學系", eventName: "校友回娘家", startDate: day(-16), endDate: day(-15), area: "博愛校區",
      applicantName: "王小明", applicantPhone: "0912345678", applicantEmail: "ming@example.com",
      supervisorName: "陳主任", supervisorEmail: "chen@example.com", note: "",
      vehicles: [car("RBA-5678", "王小明", "0912345678")],
      allocation: { [day(-16)]: ["z1"], [day(-15)]: ["z1"] },
    },
    {
      id: 1004, createdAt: time(-4), status: "審查中",
      unit: "體育學系", eventName: "校際籃球邀請賽", startDate: day(3), endDate: day(6), area: "博愛校區",
      applicantName: "林美華", applicantPhone: "0922111222", applicantEmail: "hua@example.com",
      supervisorName: "張主任", supervisorEmail: "chang@example.com", note: "客隊巴士與裁判車",
      vehicles: guests("KLA", 8),
    },
    {
      id: 1005, createdAt: time(-5), status: "已退回", reviewedAt: time(-3),
      rejectReason: "活動日期與校慶重疊，請改期後再申請",
      unit: "音樂學系", eventName: "期末音樂會", startDate: day(12), endDate: day(12), area: "天母校區",
      applicantName: "張志豪", applicantPhone: "0911222333", applicantEmail: "hao@example.com",
      supervisorName: "吳主任", supervisorEmail: "wu@example.com", note: "",
      vehicles: [car("TMA-3030", "張志豪", "0911222333")],
    },
    {
      id: 1006, createdAt: time(-5), status: "已取消", cancelledAt: time(-4),
      unit: "學務處", eventName: "社團博覽會", startDate: day(14), endDate: day(14), area: "天母校區",
      applicantName: "陳雅婷", applicantPhone: "0988777666", applicantEmail: "ting@example.com",
      supervisorName: "黃組長", supervisorEmail: "huang@example.com", note: "",
      vehicles: [car("EAT-7788", "陳雅婷", "0988777666")],
    },
    {
      id: 1007, createdAt: time(-3), status: "申請通過", reviewedAt: time(-2),
      unit: "教務處", eventName: "教學研討會", startDate: day(4), endDate: day(4), area: "博愛校區",
      applicantName: "黃志明", applicantPhone: "0977000111", applicantEmail: "zm@example.com",
      supervisorName: "許處長", supervisorEmail: "hsu@example.com", note: "",
      vehicles: guests("EDU", 7, 4),
      allocation: { [day(4)]: ["z1", "z1", "z1", "z1", "z1", "z2", "z2"] },
    },
    {
      id: 1008, createdAt: time(-5), status: "申請通過", reviewedAt: time(-4),
      unit: "總務處", eventName: "校園參訪日", startDate: day(5), endDate: day(5), area: "博愛校區",
      applicantName: "劉文華", applicantPhone: "0966555444", applicantEmail: "liu@example.com",
      supervisorName: "蔡組長", supervisorEmail: "tsai@example.com", note: "",
      vehicles: guests("CAR", 10, 2),
      allocation: { [day(5)]: ["z1", "z1", "z1", "z1", "z1", "z1", "z1", "z1", "z2", "z2"] },
    },
    {
      id: 1009, createdAt: time(-5), status: "申請通過", reviewedAt: time(-4),
      unit: "體育室", eventName: "校內路跑", startDate: day(2), endDate: day(2), area: "天母校區",
      applicantName: "吳建宏", applicantPhone: "0955444333", applicantEmail: "wu.jh@example.com",
      supervisorName: "鄭主任", supervisorEmail: "cheng@example.com", note: "",
      vehicles: guests("RUN", 4, 8),
      allocation: { [day(2)]: ["z3", "z3", "z3", "z3"] },
    },
    {
      id: 1010, createdAt: time(-1), status: "審查中",
      unit: "書法社", eventName: "書法社成果展", startDate: day(8), endDate: day(8), area: "天母校區",
      applicantName: "周怡君", applicantPhone: "0910333444", applicantEmail: "chou@example.com",
      supervisorName: "李老師", supervisorEmail: "lee@example.com", note: "",
      vehicles: [car("TMB-2468", "周怡君", "0910333444"), car("TMC-1357", "李老師", "0928555666")],
    },
  ];

  window.MOCK_DATA = { applications, parking };
})();
