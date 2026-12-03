const express = require("express"); // 呼叫套件express，負責接收、回應
const fs = require("fs"); // 呼叫套件fs，負責讀寫data.json
const path = require("path");

const crypto = require("crypto"); // 產生登入憑證、比對密碼用

// 讀取.env
try {
  process.loadEnvFile(path.join(__dirname, ".env")); // __dirname會自動填server.js所在的路徑
} catch (err) {}

const app = express(); // 建立server並存在變數app裡
app.use(express.json()); 
// .use是每個請求都要做的事
// 把fetch送來的JSON字串轉成物件(放在req.body)
app.use(express.static(path.join(__dirname, "public", "html")));
app.use(express.static(path.join(__dirname, "public")));
// 上面兩種寫法分別是讓html css js的路徑寫法不同

const FILE = path.join(__dirname, "data.json"); // 存成data.json的路徑字串
const MAX_VEHICLES = 10;
const MAX_NOTE = 200;
const DEFAULT_STATUS = "審查中"; // 新申請的預設狀態

// 讀取全部申請；檔案不存在或是空的就回傳 []
const load = () => {
  if (!fs.existsSync(FILE)) return []; // 先確定data.json存在
  const text = fs.readFileSync(FILE, "utf8").trim(); // 讀成字串
  return text ? JSON.parse(text) : [];
  // text是空的就回傳[]
};

// 把整份申請寫回 data.json(覆蓋)
const save = (list) => fs.writeFileSync(FILE, JSON.stringify(list, null, 2)); // null不篩選欄位，2每個項目縮排兩格

// 任何東西都轉成「去掉頭尾空白的字串」(undefined/null的話變成""")
const str = (v) => String(v ?? "").trim();

// g代表全部都換，//裡面放規則，[]裡面任何一個字元都算，\s\-()全部換成""
const phoneKey = (v) => str(v).replace(/[\s\-()]/g, "");

// 要變動資料的時候要再確認身份
const isApplicant = (a, name, phone) =>
  str(a.applicantName) === name && phoneKey(a.applicantPhone) === phone;

// 取消或重發通知郵件的時候使用
// 找出 :id 那筆申請，並確認 body 裡的登記人姓名+手機是對的
// 找不到、或姓名手機對不上，都回傳 null
const findOwned = (req) => {
  const name = str(req.body?.name); // 如果 req.body 存在，就拿它的 name，不存在不會報錯，伺服器才不會垮掉
  const phone = phoneKey(req.body?.phone);
  if (!name || !phone) return null;

  const list = load(); // 讀全部
  const application = list.find((a) => String(a.id) === req.params.id); // 有找到一樣的就回傳，params裝路由
  if (!application || !isApplicant(application, name, phone)) return null;
  return { list, application };
};

// ---------- 登記 ----------

// 新增一筆申請
app.post("/api/applications", (req, res) => {
  const b = req.body || {}; // post會包含body
  const vehicles = Array.isArray(b.vehicles) ? b.vehicles : []; // 確保回傳的vehicles是正確的array

  if (vehicles.length > MAX_VEHICLES) {
    return res.status(400).json({ ok: false, message: `申請車輛至多${MAX_VEHICLES}台` }); // 超過數量也不能回傳
  }
  if (str(b.note).length > MAX_NOTE) {
    return res.status(400).json({ ok: false, message: `備註最多 ${MAX_NOTE} 字` });
  }

  // 只收需要的欄位(不直接存 req.body，避免多餘或奇怪的資料被寫進檔案)
  const record = {
    id: Date.now(), // id是現在時間
    createdAt: new Date().toISOString(),
    status: DEFAULT_STATUS,
    debug: b.debug === true, // debug模式的資料要特別標記
    unit: str(b.unit),
    eventName: str(b.eventName),
    startDate: str(b.startDate),
    endDate: str(b.endDate),
    area: str(b.area),
    applicantName: str(b.applicantName),
    applicantPhone: str(b.applicantPhone),
    applicantEmail: str(b.applicantEmail),
    supervisorName: str(b.supervisorName),
    note: str(b.note),
    supervisorEmail: str(b.supervisorEmail),
    vehicles: vehicles.map((v) => ({
      plateNo: str(v?.plateNo),
      driverName: str(v?.driverName),
      driverPhone: str(v?.driverPhone),
    })),
  };

  const list = load();
  list.push(record); // 把新的家到最後面
  save(list); // 寫回data.json
  res.json({ ok: true, id: record.id });
});

// ---------- 查詢 ----------

// 用「姓名 + 手機」查詢；role 是 "applicant"(登記人) 或 "driver"(駕駛人)
// 用 POST 而不是 GET，手機號碼才不會出現在網址上
app.post("/api/query", (req, res) => {
  const role = req.body?.role;
  const name = str(req.body?.name);
  const phone = phoneKey(req.body?.phone);

  if (role !== "applicant" && role !== "driver") {
    return res.status(400).json({ ok: false, message: "查詢身分不正確" });
  }
  if (!name || !phone) {
    return res.status(400).json({ ok: false, message: "請輸入姓名與手機號碼" });
  }

  const list = load();
  const today = toDateStr(new Date());
  const zones = loadParking().zones;
  let results;

  if (role === "applicant") {
    results = list // 接著下兩行寫
      .filter((a) => isApplicant(a, name, phone))
      .map(({ allocation, adminNote, ...a }) => ({ // 管理員備註只給後台看，不回傳
        ...a,
        status: a.status || DEFAULT_STATUS,
        expired: isExpired(a, today),
        parking: parkingOf({ ...a, allocation }, zones),
      }));
  } else {
    const isMine = (v) => str(v.driverName) === name && phoneKey(v.driverPhone) === phone;
    results = list
      .map((a) => ({
        application: a,
        mine: (a.vehicles || []).filter(isMine),
      }))
      .filter((x) => x.mine.length > 0)
      .map(({ application: a, mine }) => ({
        id: a.id,
        applicantName: a.applicantName,
        eventName: a.eventName,
        startDate: a.startDate,
        endDate: a.endDate,
        area: a.area,
        note: a.note,
        status: a.status || DEFAULT_STATUS,
        expired: isExpired(a, today),
        vehicles: mine,
        parking: parkingOf(a, zones)?.filter((_, i) => isMine(a.vehicles[i])), // 只給自己的車
      }));
  }

  results.sort(byGroupThenDate);
  res.json({ ok: true, role, results }); // 儲存成功後回傳ok
});

// ---------- 取消 / 重發郵件(登記人才有權限) ----------

// 取消申請：狀態改成「已取消」，資料保留不刪除
app.post("/api/applications/:id/cancel", (req, res) => {
  const hit = findOwned(req);
  if (!hit) return res.status(404).json({ ok: false, message: "找不到這筆申請" });

  hit.application.status = "已取消";
  hit.application.cancelledAt = new Date().toISOString();
  save(hit.list);
  res.json({ ok: true, status: hit.application.status });
});

// 重發郵件：目前還沒有串接寄信功能，只在終端機印出紀錄
// 之後要寄信的話，在 TODO 那裡接 nodemailer，並把 sent 改成 true
app.post("/api/applications/:id/resend", (req, res) => {
  const hit = findOwned(req);
  if (!hit) return res.status(404).json({ ok: false, message: "找不到這筆申請" });

  if (hit.application.status === "已取消") {
    return res.status(400).json({ ok: false, message: "已取消的申請無法重發郵件" });
  }

  // TODO: 在這裡寄信給 hit.application.applicantEmail
  console.log(`[寄信 stub] 重發申請 ${hit.application.id} 的通知 -> ${hit.application.applicantEmail}`);
  res.json({ ok: true, sent: false });
});

// ---------- 後台登入 ----------

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 登入後憑證有效 8 小時
const MAX_FAILS = 5;                     // 連續輸錯幾次就先鎖住
const LOCK_MS = 10 * 60 * 1000;          // 鎖住多久

if (!ADMIN_PASSWORD) {
  console.warn("尚未設定 ADMIN_PASSWORD(請建立 .env)，後台登入功能停用");
}

const sessions = new Map(); // 憑證 -> 到期時間(毫秒)；server 重開後要重新登入
const fails = new Map();    // IP -> { count, lockedUntil }

// 兩邊都先轉成雜湊再比，長度固定，也不會被用回應時間猜密碼
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const passwordOk = (input) => crypto.timingSafeEqual(sha(input), sha(ADMIN_PASSWORD));

// 後台 API 的守門員：沒帶有效憑證就回 401，擋在最前面
const requireAdmin = (req, res, next) => {
  const header = req.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const expires = sessions.get(token);
  if (!expires || expires < Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ ok: false, message: "請先登入" });
  }
  req.adminToken = token;
  next();
};

// 登入：密碼對就發一組憑證
app.post("/api/admin/login", (req, res) => {
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({ ok: false, message: "後台尚未啟用" });
  }

  const record = fails.get(req.ip) || { count: 0, lockedUntil: 0 };
  if (record.lockedUntil > Date.now()) {
    return res.status(429).json({ ok: false, message: "嘗試次數過多，請稍後再試" });
  }

  const password = String(req.body?.password ?? "");
  if (!passwordOk(password)) {
    record.count += 1;
    if (record.count >= MAX_FAILS) {
      record.count = 0;
      record.lockedUntil = Date.now() + LOCK_MS;
    }
    fails.set(req.ip, record);
    return res.status(401).json({ ok: false, message: "密碼錯誤" });
  }

  fails.delete(req.ip);
  for (const [t, exp] of sessions) if (exp < Date.now()) sessions.delete(t); // 順便清掉過期的
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + TOKEN_TTL_MS);
  res.json({ ok: true, token });
});

// 登出：讓這組憑證失效
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  sessions.delete(req.adminToken);
  res.json({ ok: true });
});

// 檢查憑證是否有效(之後後台頁面載入時用來判斷要不要跳回登入頁，現在也用來測試)
app.get("/api/admin/check", requireAdmin, (req, res) => {
  res.json({ ok: true });
});

// ---------- 後台：申請列表 ----------

// 用台灣時間算 "YYYY-MM-DD"，部署到其他時區的主機也不會差一天
const toDateStr = (d) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });

// 活動結束日已經過了就算過期(不管是什麼狀態)
const isExpired = (a, today) => Boolean(a.endDate) && a.endDate < today;

// 分區：0 = 審查中、1 = 申請通過、2 = 已過期 / 已取消 / 已退回
const groupOf = (a) => {
  if (a.expired) return 2;
  if (a.status === "審查中") return 0;
  if (a.status === "申請通過") return 1;
  return 2;
};

// 排序：先照分區；上兩區開始日期近的在前，最下區結束日期新的在前(舊的在最下面)
const byGroupThenDate = (x, y) => {
  const gx = groupOf(x), gy = groupOf(y);
  if (gx !== gy) return gx - gy;
  const byDate = gx < 2
    ? String(x.startDate).localeCompare(String(y.startDate))
    : String(y.endDate).localeCompare(String(x.endDate));
  return byDate || y.id - x.id; // 日期一樣時，新申請的排前面
};

// 列出全部申請(需要登入)；只回傳列表要用的欄位，不含電話和 email
app.get("/api/admin/applications", requireAdmin, (req, res) => {
  const today = toDateStr(new Date());
  const list = load();
  const parking = loadParking();
  const applications = list
    .map((a) => ({
      id: a.id,
      applicantName: a.applicantName,
      unit: a.unit,
      eventName: a.eventName,
      startDate: a.startDate,
      endDate: a.endDate,
      area: a.area,
      vehicleCount: (a.vehicles || []).length,
      status: a.status || DEFAULT_STATUS,
      expired: isExpired(a, today),
      rejectReason: a.rejectReason || "", // 退回理由
      debug: a.debug === true,
      shortage: isShort(parking, list, a, today), // 審查中而且通過後車位會不夠
    }))
    .sort(byGroupThenDate)
    .map((x) => ({ ...x, group: groupOf(x) }));
  res.json({ ok: true, applications });
});

// 單筆申請的完整資料(需要登入)；列表展開時才抓，含電話、email、每台車
app.get("/api/admin/applications/:id", requireAdmin, (req, res) => {
  const a = load().find((x) => String(x.id) === req.params.id);
  if (!a) return res.status(404).json({ ok: false, message: "找不到這筆申請" });
  res.json({
    ok: true,
        application: {
      ...a,
      expired: isExpired(a, toDateStr(new Date())),
      parking: parkingOf(a, loadParking().zones), // 每台車停哪裡，申請通過才有
    },
  });
});

// 管理員備註(需要登入)；只有後台看得到，任何狀態都可以改
app.put("/api/admin/applications/:id/note", requireAdmin, (req, res) => {
  const note = str(req.body?.note);
  if (note.length > MAX_NOTE) {
    return res.status(400).json({ ok: false, message: `備註最多 ${MAX_NOTE} 字` });
  }

  const list = load();
  const a = list.find((x) => String(x.id) === req.params.id);
  if (!a) return res.status(404).json({ ok: false, message: "找不到這筆申請" });

  a.adminNote = note;
  save(list);
  res.json({ ok: true, adminNote: note });
});

// ---------- 後台：審核(通過 / 退回) ----------

const REVIEW_ACTIONS = {
  approve: "申請通過",
  reject: "已退回",
};
const MAX_REASON = 200; // 退回理由字數上限

// 審核一筆申請(需要登入)；body: { action: "approve" | "reject", reason }
// 只有「審查中」而且還沒過期的申請可以審核
app.post("/api/admin/applications/:id/review", requireAdmin, (req, res) => {
  const action = req.body?.action;
  const newStatus = REVIEW_ACTIONS[action];
  if (!newStatus) {
    return res.status(400).json({ ok: false, message: "審核動作不正確" });
  }

  const reason = str(req.body?.reason);
  if (action === "reject" && !reason) {
    return res.status(400).json({ ok: false, message: "請填寫退回理由" });
  }
  if (reason.length > MAX_REASON) {
    return res.status(400).json({ ok: false, message: `退回理由最多 ${MAX_REASON} 字` });
  }

  const list = load();
  const application = list.find((a) => String(a.id) === req.params.id);
  if (!application) {
    return res.status(404).json({ ok: false, message: "找不到這筆申請" });
  }

  // 只有還沒過期的「審查中」可以審核
  if (application.status !== "審查中" || isExpired(application, toDateStr(new Date()))) {
    return res.status(409).json({ ok: false, message: "這筆申請目前不能審核，請重新整理列表" });
  }

  // 通過時要一起送每台車每天停哪個停車區
  let allocation = null;
  if (action === "approve") {
    allocation = checkAllocation(application, req.body?.allocation);
    if (typeof allocation === "string") return res.status(400).json({ ok: false, message: allocation });
  }

  application.status = newStatus;
  application.reviewedAt = new Date().toISOString();
  if (action === "reject") {
    application.rejectReason = reason;
    delete application.allocation;
  } else {
    delete application.rejectReason;
    application.allocation = allocation;
  }
  save(list);

  // TODO: 之後要寄信通知申請人(退回時附上理由)，在這裡呼叫寄信功能
  res.json({ ok: true, status: newStatus });
});
// ---------- 後台：車位設定 ----------

const PARKING_FILE = path.join(__dirname, "parking.json");
const CAMPUSES = ["博愛校區", "天母校區"];

// 讀車位設定；檔案不存在或是空的就回傳空設定
const loadParking = () => {
  if (!fs.existsSync(PARKING_FILE)) return { zones: [], overrides: [] };
  const text = fs.readFileSync(PARKING_FILE, "utf8").trim();
  const data = text ? JSON.parse(text) : {};
  return { zones: data.zones || [], overrides: data.overrides || [] };
};

const saveParking = (p) => fs.writeFileSync(PARKING_FILE, JSON.stringify(p, null, 2));

// 轉成 0 以上的整數，不是的話回傳 null
const toCount = (v) => {
  const n = Number(v);
  return v !== "" && Number.isInteger(n) && n >= 0 ? n : null;
};

const isDateStr = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);

// 檢查停車區的名稱和車位數；有問題回傳錯誤訊息，沒問題回傳 ""
const zoneError = (zones, { id, campus, name, total, fixed }) => {
  if (!CAMPUSES.includes(campus)) return "校區不正確";
  if (!name) return "請輸入停車區名稱";
  if (total === null || fixed === null) return "車位數要是 0 以上的整數";
  if (fixed > total) return "固定車位不能比總車位多";
  if (zones.some((z) => z.id !== id && z.campus === campus && z.name === name)) return "這個校區已經有同名的停車區";
  return "";
};

// 有沒有申請把車分配到這個停車區(審核分配功能做好之後才會有資料)
const zoneInUse = (zoneId) =>
  load().some((a) => Object.values(a.allocation || {}).some((ids) => ids.includes(zoneId)));

// 讀取全部設定
app.get("/api/admin/parking", requireAdmin, (req, res) => {
  res.json({ ok: true, campuses: CAMPUSES, ...loadParking() });
});

// 新增停車區；body: { campus, name, total, fixed }
app.post("/api/admin/parking/zones", requireAdmin, (req, res) => {
  const p = loadParking();
  const zone = {
    id: `z${Date.now()}`,
    campus: str(req.body?.campus),
    name: str(req.body?.name),
    total: toCount(req.body?.total),
    fixed: toCount(req.body?.fixed ?? 0),
  };
  const error = zoneError(p.zones, zone);
  if (error) return res.status(400).json({ ok: false, message: error });

  p.zones.push(zone);
  saveParking(p);
  res.json({ ok: true, zone });
});
// 修改停車區的名稱、總車位、固定車位；body 只帶要改的欄位就好
// 申請分配記的是停車區 id 不是名稱，所以改名後已核准的申請也會顯示新名稱
app.put("/api/admin/parking/zones/:id", requireAdmin, (req, res) => {
  const p = loadParking();
  const zone = p.zones.find((z) => z.id === req.params.id);
  if (!zone) return res.status(404).json({ ok: false, message: "找不到這個停車區" });

  const next = {
    ...zone,
    name: req.body?.name !== undefined ? str(req.body.name) : zone.name,
    total: req.body?.total !== undefined ? toCount(req.body.total) : zone.total,
    fixed: req.body?.fixed !== undefined ? toCount(req.body.fixed) : zone.fixed,
  };
  const error = zoneError(p.zones, next);
  if (error) return res.status(400).json({ ok: false, message: error });

  Object.assign(zone, next);
  saveParking(p);
  res.json({ ok: true, zone });
});

// 刪除停車區；已經有車分配在這裡就不能刪
app.delete("/api/admin/parking/zones/:id", requireAdmin, (req, res) => {
  const p = loadParking();
  if (!p.zones.some((z) => z.id === req.params.id)) {
    return res.status(404).json({ ok: false, message: "找不到這個停車區" });
  }
  if (zoneInUse(req.params.id)) {
    return res.status(409).json({ ok: false, message: "還有車分配在這個停車區，不能刪除" });
  }

  p.zones = p.zones.filter((z) => z.id !== req.params.id);
  p.overrides = p.overrides.filter((o) => o.zoneId !== req.params.id); // 這區的日期調整也一起刪
  saveParking(p);
  res.json({ ok: true });
});

// 新增特定日期調整；body: { date, zoneId, fixed }
// 同一天同一區已經有設定的話，直接改成新的數字
app.post("/api/admin/parking/overrides", requireAdmin, (req, res) => {
  const p = loadParking();
  const date = str(req.body?.date);
  const zone = p.zones.find((z) => z.id === str(req.body?.zoneId));
  const fixed = toCount(req.body?.fixed);

  if (!isDateStr(date)) return res.status(400).json({ ok: false, message: "請選擇日期" });
  if (!zone) return res.status(400).json({ ok: false, message: "請選擇停車區" });
  if (fixed === null) return res.status(400).json({ ok: false, message: "車位數要是 0 以上的整數" });
  if (fixed > zone.total) return res.status(400).json({ ok: false, message: "固定車位不能比總車位多" });

  const same = p.overrides.find((o) => o.date === date && o.zoneId === zone.id);
  if (same) {
    same.fixed = fixed;
  } else {
    p.overrides.push({ id: `o${Date.now()}`, date, zoneId: zone.id, fixed });
  }
  p.overrides.sort((x, y) => x.date.localeCompare(y.date));
  saveParking(p);
  res.json({ ok: true });
});

// 刪除特定日期調整
app.delete("/api/admin/parking/overrides/:id", requireAdmin, (req, res) => {
  const p = loadParking();
  const before = p.overrides.length;
  p.overrides = p.overrides.filter((o) => o.id !== req.params.id);
  if (p.overrides.length === before) {
    return res.status(404).json({ ok: false, message: "找不到這筆調整" });
  }
  saveParking(p);
  res.json({ ok: true });
});

// ---------- 車位計算 ----------

// start ~ end 之間的每一天("YYYY-MM-DD")
const datesBetween = (start, end) => {
  const out = [];
  if (!isDateStr(start) || !isDateStr(end) || end < start) return out;
  const d = new Date(`${start}T00:00:00Z`); // 用 UTC 算日期，才不會被時區影響差一天
  while (out.length < 366) {
    const day = d.toISOString().slice(0, 10);
    out.push(day);
    if (day >= end) break;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
};


// 查詢頁用：每台車停哪裡，連續幾天停同一區合併成一段；只有申請通過才有
const parkingOf = (a, zones) => {
  if ((a.status || DEFAULT_STATUS) !== "申請通過" || !a.allocation) return null;
  const nameOf = (id) => zones.find((z) => z.id === id)?.name || "未指定";
  return (a.vehicles || []).map((v, i) => {
    const spans = [];
    datesBetween(a.startDate, a.endDate).forEach((date) => {
      const zone = nameOf(a.allocation[date]?.[i]);
      const last = spans[spans.length - 1];
      if (last && last.zone === zone) last.to = date; // 跟前一天同一區就接下去
      else spans.push({ zone, from: date, to: date });
    });
    return { plateNo: v.plateNo, spans };
  });
};

// 某停車區某天可借幾位(那天有特定日期調整就用調整後的固定車位)
const zoneCapacity = (p, zone, date) => {
  const o = p.overrides.find((x) => x.zoneId === zone.id && x.date === date);
  return Math.max(0, zone.total - (o ? o.fixed : zone.fixed));
};

// 某校區某天每個停車區還剩幾位(負的 = 超出)；excludeId 是正在審核的那筆，不算進去
const remainingOn = (p, apps, campus, date, excludeId) => {
  const used = {};
  apps.forEach((a) => {
    if (a.status !== "申請通過" || String(a.id) === String(excludeId)) return;
    (a.allocation?.[date] || []).forEach((zid) => {
      used[zid] = (used[zid] || 0) + 1;
    });
  });

  const rem = {};
  p.zones
    .filter((z) => z.campus === campus)
    .forEach((z) => {
      rem[z.id] = zoneCapacity(p, z, date) - (used[z.id] || 0);
    });
  return rem;
};

// 檢查通過時送來的車位分配；沒問題回傳整理好的分配，有問題回傳錯誤訊息
const checkAllocation = (a, input) => {
  const zoneIds = loadParking().zones.filter((z) => z.campus === a.area).map((z) => z.id);
  if (zoneIds.length === 0) return `${a.area}還沒有停車區，請先到車位設定新增`;

  const count = (a.vehicles || []).length;
  const out = {};
  for (const date of datesBetween(a.startDate, a.endDate)) {
    const ids = Array.isArray(input?.[date]) ? input[date].map(str) : [];
    if (ids.length !== count || ids.some((id) => !zoneIds.includes(id))) {
      return "車位分配不完整，請重新整理再試";
    }
    out[date] = ids;
  }
  return out;
};

// 通過前的分配建議：每天每個停車區剩幾位，以及系統建議每台車停哪裡
app.get("/api/admin/applications/:id/plan", requireAdmin, (req, res) => {
  const apps = load();
  const a = apps.find((x) => String(x.id) === req.params.id);
  if (!a) return res.status(404).json({ ok: false, message: "找不到這筆申請" });

  const p = loadParking();
  const zones = p.zones.filter((z) => z.campus === a.area).map((z) => ({ id: z.id, name: z.name }));
  const dates = datesBetween(a.startDate, a.endDate);
  const vehicles = (a.vehicles || []).map((v) => ({ plateNo: v.plateNo, driverName: v.driverName }));

  const remaining = {};
  const suggestion = {};
  let prev = [];
  dates.forEach((date) => {
    const rem = remainingOn(p, apps, a.area, date, a.id);
    remaining[date] = { ...rem };

    // 每台車：前一天停的地方還有位子就繼續停，不然挑剩最多的停車區
    suggestion[date] = vehicles.map((_, i) => {
      if (zones.length === 0) return "";
      const zid =
        prev[i] && rem[prev[i]] > 0
          ? prev[i]
          : zones.reduce((best, z) => (rem[z.id] > rem[best] ? z.id : best), zones[0].id);
      rem[zid] -= 1;
      return zid;
    });
    prev = suggestion[date];
  });

  res.json({ ok: true, campus: a.area, dates, zones, vehicles, remaining, suggestion });
});

// 審查中、還沒過期的申請，如果通過的話，有沒有哪一天整個校區的車位不夠
const isShort = (p, apps, a, today) => {
  if ((a.status || DEFAULT_STATUS) !== "審查中" || isExpired(a, today)) return false;
  const need = (a.vehicles || []).length;
  return datesBetween(a.startDate, a.endDate).some((date) => {
    const left = Object.values(remainingOn(p, apps, a.area, date, a.id)).reduce((s, n) => s + n, 0);
    return left < need;
  });
};

// 車位總覽：從 start 開始 days 天，每個校區每天的可借車位和已核准數量
app.get("/api/admin/capacity", requireAdmin, (req, res) => {
  const start = isDateStr(req.query.start) ? req.query.start : toDateStr(new Date());
  const days = Math.min(31, Math.max(1, Number(req.query.days) || 10));
  const end = new Date(`${start}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days - 1);
  const dates = datesBetween(start, end.toISOString().slice(0, 10));

  const p = loadParking();
  const apps = load();
  const campuses = CAMPUSES.map((campus) => ({
    campus,
    days: dates.map((date) => {
      const zones = p.zones.filter((z) => z.campus === campus);
      const rem = remainingOn(p, apps, campus, date);
      const detail = zones.map((z) => {
        const capacity = zoneCapacity(p, z, date);
        return { name: z.name, capacity, used: capacity - rem[z.id] };
      });
      return {
        date,
        capacity: detail.reduce((s, z) => s + z.capacity, 0),
        used: detail.reduce((s, z) => s + z.used, 0),
        zones: detail,
      };
    }),
  }));

  res.json({ ok: true, start, dates, campuses });
});

// 申請頁用：某校區每天還剩幾位，不用登入，只給剩幾位不給超出多少
app.get("/api/parking/remaining", (req, res) => {
  const { campus, start, end } = req.query;
  if (!CAMPUSES.includes(campus) || !isDateStr(start) || !isDateStr(end) || end < start) {
    return res.status(400).json({ ok: false, message: "查詢條件不正確" });
  }

  const p = loadParking();
  if (!p.zones.some((z) => z.campus === campus)) return res.json({ ok: true, days: [] }); // 還沒設定停車區就不顯示

  const apps = load();
  const days = datesBetween(start, end).slice(0, 31).map((date) => {
    const left = Object.values(remainingOn(p, apps, campus, date)).reduce((s, n) => s + n, 0);
    return { date, left: Math.max(0, left) }; // 超出也只顯示 0(已滿)
  });
  res.json({ ok: true, days });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, (err) => {
  if (err) {
    console.error("server 啟動失敗：", err.code, err.message);
    process.exit(1);
  }
  console.log(`http://localhost:${PORT}`);
});
