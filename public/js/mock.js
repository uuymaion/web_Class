// mock.js
// 假的後端：把fetch("/api/...")攔下來，改用localStorage裡的假資料回答
// 邏輯照搬server.js，所以原本每頁的程式不用改，雙擊HTML就能用
// 一定要放在mockData.js後面、每頁自己的script前面

(function () {
  const ADMIN_PASSWORD = "demo1234"; // 假資料版的後台密碼，沒有.env了所以直接寫在這
  const SEED_VERSION = "1"; // mockData.js改過的話把這個數字加1，大家打開時就會自動換成新的假資料

  const KEY = {
    apps: "mock_applications", // 等於原本的data.json
    parking: "mock_parking", // 等於原本的parking.json
    sessions: "mock_sessions", // 登入憑證，存起來換頁才不會被登出
    fails: "mock_fails", // 輸錯次數
    version: "mock_version",
  };

  // 讀寫localStorage

  const read = (key, fallback) => {
    try {
      const text = localStorage.getItem(key);
      return text ? JSON.parse(text) : fallback;
    } catch (err) {
      return fallback;
    }
  };
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

  // 把mockData.js的內容複製進localStorage(深拷貝，才不會改到原本的初始資料)
  function seed() {
    const data = JSON.parse(JSON.stringify(window.MOCK_DATA));
    write(KEY.apps, data.applications);
    write(KEY.parking, data.parking);
    localStorage.removeItem(KEY.sessions);
    localStorage.removeItem(KEY.fails);
    localStorage.setItem(KEY.version, SEED_VERSION);
  }
  if (localStorage.getItem(KEY.version) !== SEED_VERSION) seed(); // 第一次打開或假資料改版時

  const load = () => read(KEY.apps, []);
  const save = (list) => write(KEY.apps, list);
  const loadParking = () => {
    const p = read(KEY.parking, {});
    return { zones: p.zones || [], overrides: p.overrides || [] };
  };
  const saveParking = (p) => write(KEY.parking, p);

  // 以下工具函式都跟server.js一樣

  const MAX_VEHICLES = 10;
  const MAX_NOTE = 200;
  const MAX_REASON = 200;
  const DEFAULT_STATUS = "審查中";
  const CAMPUSES = ["博愛校區", "天母校區"];
  const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
  const MAX_FAILS = 5;
  const LOCK_MS = 10 * 60 * 1000;

  const str = (v) => String(v ?? "").trim();
  const phoneKey = (v) => str(v).replace(/[\s\-()]/g, "");
  const isApplicant = (a, name, phone) => str(a.applicantName) === name && phoneKey(a.applicantPhone) === phone;
  const toDateStr = (d) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const isExpired = (a, today) => Boolean(a.endDate) && a.endDate < today;
  const isDateStr = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const toCount = (v) => {
    const n = Number(v);
    return v !== "" && Number.isInteger(n) && n >= 0 ? n : null;
  };

  const groupOf = (a) => {
    if (a.expired) return 2;
    if (a.status === "審查中") return 0;
    if (a.status === "申請通過") return 1;
    return 2;
  };
  const byGroupThenDate = (x, y) => {
    const gx = groupOf(x), gy = groupOf(y);
    if (gx !== gy) return gx - gy;
    const byDate = gx < 2
      ? String(x.startDate).localeCompare(String(y.startDate))
      : String(y.endDate).localeCompare(String(x.endDate));
    return byDate || y.id - x.id;
  };

  const datesBetween = (start, end) => {
    const out = [];
    if (!isDateStr(start) || !isDateStr(end) || end < start) return out;
    const d = new Date(`${start}T00:00:00Z`);
    while (out.length < 366) {
      const day = d.toISOString().slice(0, 10);
      out.push(day);
      if (day >= end) break;
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  };

  const parkingOf = (a, zones) => {
    if ((a.status || DEFAULT_STATUS) !== "申請通過" || !a.allocation) return null;
    const nameOf = (id) => zones.find((z) => z.id === id)?.name || "未指定";
    return (a.vehicles || []).map((v, i) => {
      const spans = [];
      datesBetween(a.startDate, a.endDate).forEach((date) => {
        const zone = nameOf(a.allocation[date]?.[i]);
        const last = spans[spans.length - 1];
        if (last && last.zone === zone) last.to = date;
        else spans.push({ zone, from: date, to: date });
      });
      return { plateNo: v.plateNo, spans };
    });
  };

  const zoneCapacity = (p, zone, date) => {
    const o = p.overrides.find((x) => x.zoneId === zone.id && x.date === date);
    return Math.max(0, zone.total - (o ? o.fixed : zone.fixed));
  };

  const remainingOn = (p, apps, campus, date, excludeId) => {
    const used = {};
    apps.forEach((a) => {
      if (a.status !== "申請通過" || String(a.id) === String(excludeId)) return;
      (a.allocation?.[date] || []).forEach((zid) => {
        used[zid] = (used[zid] || 0) + 1;
      });
    });
    const rem = {};
    p.zones.filter((z) => z.campus === campus).forEach((z) => {
      rem[z.id] = zoneCapacity(p, z, date) - (used[z.id] || 0);
    });
    return rem;
  };

  const isShort = (p, apps, a, today) => {
    if ((a.status || DEFAULT_STATUS) !== "審查中" || isExpired(a, today)) return false;
    const need = (a.vehicles || []).length;
    return datesBetween(a.startDate, a.endDate).some((date) => {
      const left = Object.values(remainingOn(p, apps, a.area, date, a.id)).reduce((s, n) => s + n, 0);
      return left < need;
    });
  };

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

  const zoneError = (zones, { id, campus, name, total, fixed }) => {
    if (!CAMPUSES.includes(campus)) return "校區不正確";
    if (!name) return "請輸入停車區名稱";
    if (total === null || fixed === null) return "車位數要是 0 以上的整數";
    if (fixed > total) return "固定車位不能比總車位多";
    if (zones.some((z) => z.id !== id && z.campus === campus && z.name === name)) return "這個校區已經有同名的停車區";
    return "";
  };
  const zoneInUse = (zoneId) =>
    load().some((a) => Object.values(a.allocation || {}).some((ids) => ids.includes(zoneId)));

  // 回應的寫法：ok(資料) 或 fail(狀態碼, 訊息)
  const ok = (data = {}) => [200, { ok: true, ...data }];
  const fail = (status, message) => [status, { ok: false, message }];

  // 找出:id那筆，並確認登記人姓名+手機是對的(取消、重發郵件用)
  const findOwned = (req) => {
    const name = str(req.body?.name);
    const phone = phoneKey(req.body?.phone);
    if (!name || !phone) return null;
    const list = load();
    const application = list.find((a) => String(a.id) === req.params.id);
    if (!application || !isApplicant(application, name, phone)) return null;
    return { list, application };
  };

  // 隨機產生登入憑證，crypto.getRandomValues雙擊打開的網頁也能用
  const newToken = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

  // 後台API的守門員，沒帶有效憑證就回401
  const requireAdmin = (handler) => (req) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const sessions = read(KEY.sessions, {});
    if (!sessions[token] || sessions[token] < Date.now()) {
      delete sessions[token];
      write(KEY.sessions, sessions);
      return fail(401, "請先登入");
    }
    req.adminToken = token;
    return handler(req);
  };

  // 路由表：[方法, 網址規則, 處理函式]，:id的地方用(\w+)抓
  const routes = [
    // 登記
    ["POST", /^\/api\/applications$/, (req) => {
      const b = req.body || {};
      const vehicles = Array.isArray(b.vehicles) ? b.vehicles : [];
      if (vehicles.length > MAX_VEHICLES) return fail(400, `申請車輛至多${MAX_VEHICLES}台`);
      if (str(b.note).length > MAX_NOTE) return fail(400, `備註最多 ${MAX_NOTE} 字`);
      const record = {
        id: Date.now(),
        createdAt: new Date().toISOString(),
        status: DEFAULT_STATUS,
        debug: b.debug === true,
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
      list.push(record);
      save(list);
      return ok({ id: record.id });
    }],

    // 查詢
    ["POST", /^\/api\/query$/, (req) => {
      const role = req.body?.role;
      const name = str(req.body?.name);
      const phone = phoneKey(req.body?.phone);
      if (role !== "applicant" && role !== "driver") return fail(400, "查詢身分不正確");
      if (!name || !phone) return fail(400, "請輸入姓名與手機號碼");

      const list = load();
      const today = toDateStr(new Date());
      const zones = loadParking().zones;
      let results;
      if (role === "applicant") {
        results = list
          .filter((a) => isApplicant(a, name, phone))
          .map(({ allocation, adminNote, ...a }) => ({
            ...a,
            status: a.status || DEFAULT_STATUS,
            expired: isExpired(a, today),
            parking: parkingOf({ ...a, allocation }, zones),
          }));
      } else {
        const isMine = (v) => str(v.driverName) === name && phoneKey(v.driverPhone) === phone;
        results = list
          .map((a) => ({ application: a, mine: (a.vehicles || []).filter(isMine) }))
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
            parking: parkingOf(a, zones)?.filter((_, i) => isMine(a.vehicles[i])),
          }));
      }
      results.sort(byGroupThenDate);
      return ok({ role, results });
    }],

    // 取消、重發郵件
    ["POST", /^\/api\/applications\/(\w+)\/cancel$/, (req) => {
      const hit = findOwned(req);
      if (!hit) return fail(404, "找不到這筆申請");
      hit.application.status = "已取消";
      hit.application.cancelledAt = new Date().toISOString();
      save(hit.list);
      return ok({ status: hit.application.status });
    }],
    ["POST", /^\/api\/applications\/(\w+)\/resend$/, (req) => {
      const hit = findOwned(req);
      if (!hit) return fail(404, "找不到這筆申請");
      if (hit.application.status === "已取消") return fail(400, "已取消的申請無法重發郵件");
      console.log(`[假寄信] 重發申請 ${hit.application.id} 的通知 -> ${hit.application.applicantEmail}`);
      return ok({ sent: false });
    }],

    // 後台登入
    ["POST", /^\/api\/admin\/login$/, (req) => {
      const record = read(KEY.fails, { count: 0, lockedUntil: 0 }); // 沒有IP可以分，所以整個瀏覽器算同一個人
      if (record.lockedUntil > Date.now()) return fail(429, "嘗試次數過多，請稍後再試");

      if (String(req.body?.password ?? "") !== ADMIN_PASSWORD) {
        record.count += 1;
        if (record.count >= MAX_FAILS) {
          record.count = 0;
          record.lockedUntil = Date.now() + LOCK_MS;
        }
        write(KEY.fails, record);
        return fail(401, "密碼錯誤");
      }

      localStorage.removeItem(KEY.fails);
      const sessions = read(KEY.sessions, {});
      for (const t in sessions) if (sessions[t] < Date.now()) delete sessions[t];
      const token = newToken();
      sessions[token] = Date.now() + TOKEN_TTL_MS;
      write(KEY.sessions, sessions);
      return ok({ token });
    }],
    ["POST", /^\/api\/admin\/logout$/, requireAdmin((req) => {
      const sessions = read(KEY.sessions, {});
      delete sessions[req.adminToken];
      write(KEY.sessions, sessions);
      return ok();
    })],
    ["GET", /^\/api\/admin\/check$/, requireAdmin(() => ok())],

    // 後台申請列表
    ["GET", /^\/api\/admin\/applications$/, requireAdmin(() => {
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
          rejectReason: a.rejectReason || "",
          debug: a.debug === true,
          shortage: isShort(parking, list, a, today),
        }))
        .sort(byGroupThenDate)
        .map((x) => ({ ...x, group: groupOf(x) }));
      return ok({ applications });
    })],
    ["GET", /^\/api\/admin\/applications\/(\w+)$/, requireAdmin((req) => {
      const a = load().find((x) => String(x.id) === req.params.id);
      if (!a) return fail(404, "找不到這筆申請");
      return ok({
        application: {
          ...a,
          expired: isExpired(a, toDateStr(new Date())),
          parking: parkingOf(a, loadParking().zones),
        },
      });
    })],
    ["PUT", /^\/api\/admin\/applications\/(\w+)\/note$/, requireAdmin((req) => {
      const note = str(req.body?.note);
      if (note.length > MAX_NOTE) return fail(400, `備註最多 ${MAX_NOTE} 字`);
      const list = load();
      const a = list.find((x) => String(x.id) === req.params.id);
      if (!a) return fail(404, "找不到這筆申請");
      a.adminNote = note;
      save(list);
      return ok({ adminNote: note });
    })],

    // 後台審核
    ["POST", /^\/api\/admin\/applications\/(\w+)\/review$/, requireAdmin((req) => {
      const action = req.body?.action;
      const newStatus = { approve: "申請通過", reject: "已退回" }[action];
      if (!newStatus) return fail(400, "審核動作不正確");
      const reason = str(req.body?.reason);
      if (action === "reject" && !reason) return fail(400, "請填寫退回理由");
      if (reason.length > MAX_REASON) return fail(400, `退回理由最多 ${MAX_REASON} 字`);

      const list = load();
      const application = list.find((a) => String(a.id) === req.params.id);
      if (!application) return fail(404, "找不到這筆申請");
      if (application.status !== "審查中" || isExpired(application, toDateStr(new Date()))) {
        return fail(409, "這筆申請目前不能審核，請重新整理列表");
      }

      let allocation = null;
      if (action === "approve") {
        allocation = checkAllocation(application, req.body?.allocation);
        if (typeof allocation === "string") return fail(400, allocation);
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
      return ok({ status: newStatus });
    })],

    // 通過前的分配建議
    ["GET", /^\/api\/admin\/applications\/(\w+)\/plan$/, requireAdmin((req) => {
      const apps = load();
      const a = apps.find((x) => String(x.id) === req.params.id);
      if (!a) return fail(404, "找不到這筆申請");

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
        suggestion[date] = vehicles.map((_, i) => {
          if (zones.length === 0) return "";
          const zid = prev[i] && rem[prev[i]] > 0
            ? prev[i]
            : zones.reduce((best, z) => (rem[z.id] > rem[best] ? z.id : best), zones[0].id);
          rem[zid] -= 1;
          return zid;
        });
        prev = suggestion[date];
      });
      return ok({ campus: a.area, dates, zones, vehicles, remaining, suggestion });
    })],

    // 車位總覽
    ["GET", /^\/api\/admin\/capacity$/, requireAdmin((req) => {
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
      return ok({ start, dates, campuses });
    })],

    // 車位設定
    ["GET", /^\/api\/admin\/parking$/, requireAdmin(() => ok({ campuses: CAMPUSES, ...loadParking() }))],
    ["POST", /^\/api\/admin\/parking\/zones$/, requireAdmin((req) => {
      const p = loadParking();
      const zone = {
        id: `z${Date.now()}`,
        campus: str(req.body?.campus),
        name: str(req.body?.name),
        total: toCount(req.body?.total),
        fixed: toCount(req.body?.fixed ?? 0),
      };
      const error = zoneError(p.zones, zone);
      if (error) return fail(400, error);
      p.zones.push(zone);
      saveParking(p);
      return ok({ zone });
    })],
    ["PUT", /^\/api\/admin\/parking\/zones\/(\w+)$/, requireAdmin((req) => {
      const p = loadParking();
      const zone = p.zones.find((z) => z.id === req.params.id);
      if (!zone) return fail(404, "找不到這個停車區");
      const next = {
        ...zone,
        name: req.body?.name !== undefined ? str(req.body.name) : zone.name,
        total: req.body?.total !== undefined ? toCount(req.body.total) : zone.total,
        fixed: req.body?.fixed !== undefined ? toCount(req.body.fixed) : zone.fixed,
      };
      const error = zoneError(p.zones, next);
      if (error) return fail(400, error);
      Object.assign(zone, next);
      saveParking(p);
      return ok({ zone });
    })],
    ["DELETE", /^\/api\/admin\/parking\/zones\/(\w+)$/, requireAdmin((req) => {
      const p = loadParking();
      if (!p.zones.some((z) => z.id === req.params.id)) return fail(404, "找不到這個停車區");
      if (zoneInUse(req.params.id)) return fail(409, "還有車分配在這個停車區，不能刪除");
      p.zones = p.zones.filter((z) => z.id !== req.params.id);
      p.overrides = p.overrides.filter((o) => o.zoneId !== req.params.id);
      saveParking(p);
      return ok();
    })],
    ["POST", /^\/api\/admin\/parking\/overrides$/, requireAdmin((req) => {
      const p = loadParking();
      const date = str(req.body?.date);
      const zone = p.zones.find((z) => z.id === str(req.body?.zoneId));
      const fixed = toCount(req.body?.fixed);
      if (!isDateStr(date)) return fail(400, "請選擇日期");
      if (!zone) return fail(400, "請選擇停車區");
      if (fixed === null) return fail(400, "車位數要是 0 以上的整數");
      if (fixed > zone.total) return fail(400, "固定車位不能比總車位多");
      const same = p.overrides.find((o) => o.date === date && o.zoneId === zone.id);
      if (same) same.fixed = fixed;
      else p.overrides.push({ id: `o${Date.now()}`, date, zoneId: zone.id, fixed });
      p.overrides.sort((x, y) => x.date.localeCompare(y.date));
      saveParking(p);
      return ok();
    })],
    ["DELETE", /^\/api\/admin\/parking\/overrides\/(\w+)$/, requireAdmin((req) => {
      const p = loadParking();
      const before = p.overrides.length;
      p.overrides = p.overrides.filter((o) => o.id !== req.params.id);
      if (p.overrides.length === before) return fail(404, "找不到這筆調整");
      saveParking(p);
      return ok();
    })],

    // 申請頁用的剩餘車位(不用登入)
    ["GET", /^\/api\/parking\/remaining$/, (req) => {
      const { campus, start, end } = req.query;
      if (!CAMPUSES.includes(campus) || !isDateStr(start) || !isDateStr(end) || end < start) {
        return fail(400, "查詢條件不正確");
      }
      const p = loadParking();
      if (!p.zones.some((z) => z.campus === campus)) return ok({ days: [] });
      const apps = load();
      const days = datesBetween(start, end).slice(0, 31).map((date) => {
        const left = Object.values(remainingOn(p, apps, campus, date)).reduce((s, n) => s + n, 0);
        return { date, left: Math.max(0, left) };
      });
      return ok({ days });
    }],
  ];

  // 換掉fetch：/api開頭的自己回答，其他照常送出
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    if (!url.startsWith("/api/")) return realFetch(input, init);

    const [path, search = ""] = url.split("?");
    const method = (init.method || "GET").toUpperCase();
    const headers = {};
    new Headers(init.headers || {}).forEach((value, name) => (headers[name] = value)); // header名稱會變小寫
    let body = {};
    try {
      body = init.body ? JSON.parse(init.body) : {};
    } catch (err) {}
    const query = Object.fromEntries(new URLSearchParams(search));

    let status = 404;
    let data = { ok: false, message: "找不到這個 API" };
    for (const [m, pattern, handler] of routes) {
      const match = path.match(pattern);
      if (m !== method || !match) continue;
      [status, data] = handler({ params: { id: match[1] }, query, body, headers });
      break;
    }

    await new Promise((r) => setTimeout(r, 120)); // 假裝有網路延遲，畫面的「載入中」才看得到
    return new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };

  // 重設、匯出假資料(後台右上角的按鈕)

  function download(filename, value) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("mockResetBtn")?.addEventListener("click", () => {
      if (!confirm("要把所有資料恢復成一開始的假資料嗎？新增、審核過的資料都會不見")) return;
      seed();
      window.location.replace("adminLogin.html"); // 登入憑證也清掉了，所以回登入頁
    });
    document.getElementById("mockExportBtn")?.addEventListener("click", () => {
      download("data.json", load()); // 格式跟server版一樣，可以直接放回server版用
      setTimeout(() => download("parking.json", loadParking()), 300);
    });
  });
})();
