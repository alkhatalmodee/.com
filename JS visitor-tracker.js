(function () {
  "use strict";

  const CONFIG = {
    // استبدل هذا الرابط بـ Bin جديد في NPoint خاص بالخط المضيء فقط لفصل البيانات عن كرييتف آرت
    npointUrl: "https://api.npoint.io/5d384f067a8054856ee7",
    cloudTrackerUrl: "",
    storageKey: "alkhatVisitorLogs",
    sessionPrefix: "alkhatVisited:",
    maxLogs: 400,
    geoTimeoutMs: 3500,
    syncTimeoutMs: 6000,
    brand: "Al-Khat Al-Modee"
  };

  let cachedDeviceLabel = "";

  function getCairoDateKey(dateObj) {
    const d = dateObj || new Date();
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(d);
      const y = parts.find(function (p) { return p.type === "year"; })?.value || "1970";
      const m = parts.find(function (p) { return p.type === "month"; })?.value || "01";
      const day = parts.find(function (p) { return p.type === "day"; })?.value || "01";
      return y + "-" + m + "-" + day;
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function getCairoTimeText(dateObj) {
    const d = dateObj || new Date();
    try {
      return d.toLocaleString("ar-EG", { timeZone: "Africa/Cairo" });
    } catch (e) {
      return d.toLocaleString();
    }
  }

  function detectDeviceFallback() {
    const ua = String(navigator.userAgent || "");
    const platform = String(navigator.platform || "");
    const isTablet = /iPad|Tablet/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const isMobile = !isTablet && /Android|iPhone|iPod|Opera Mini|IEMobile|BlackBerry|Mobile/i.test(ua);
    const type = isTablet ? "تابلت" : isMobile ? "موبايل" : "كمبيوتر";

    let os = "";
    if (/iPhone/i.test(ua)) os = "iOS";
    else if (/iPad/i.test(ua)) os = "iPadOS";
    else if (/Android/i.test(ua)) {
      const m = ua.match(/Android\s+([\d.]+)/i);
      os = m ? "Android " + m[1] : "Android";
    } else if (/Windows NT 10/i.test(ua)) os = "Windows 10/11";
    else if (/Windows|Win/i.test(ua) || /Win/i.test(platform)) os = "Windows";
    else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
    else if (/CrOS/i.test(ua)) os = "ChromeOS";
    else if (/Linux/i.test(ua)) os = "Linux";

    let model = "";
    const androidBuild = ua.match(/Android[^;)]*;\s*([^;)]+)\s+Build/i);
    if (androidBuild && androidBuild[1]) model = androidBuild[1].trim();
    if (!model && /iPhone/i.test(ua)) model = "iPhone";
    if (!model && /iPad/i.test(ua)) model = "iPad";

    const parts = [type];
    if (model) parts.push(model);
    if (os) parts.push("(" + os + ")");
    return parts.join(" — ").replace(" — (", " (");
  }

  async function detectDeviceLabel() {
    if (cachedDeviceLabel) return cachedDeviceLabel;
    let label = detectDeviceFallback();

    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === "function") {
      try {
        const high = await navigator.userAgentData.getHighEntropyValues(["model", "platform", "platformVersion"]);
        const ua = String(navigator.userAgent || "");
        const isTablet = /iPad|Tablet/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
        const isMobile = !isTablet && /Android|iPhone|iPod|Mobile/i.test(ua);
        const type = isTablet ? "تابلت" : isMobile ? "موبايل" : "كمبيوتر";
        const model = high && high.model ? String(high.model).trim() : "";
        const platform = high && high.platform ? String(high.platform).trim() : "";
        if (model || platform) {
          label = model
            ? type + " — " + model + (platform ? " (" + platform + ")" : "")
            : type + " (" + platform + ")";
        }
      } catch (e) {}
    }

    cachedDeviceLabel = label;
    return label;
  }

  function getCurrentPageLabel() {
    const file = String(window.location.pathname || "").split("/").pop() || "index.html";
    const title = String(document.title || "").trim();
    return title ? file + " (" + title + ")" : file;
  }

  function safeParseArray(raw) {
    try {
      const parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function getLocalLogs() {
    try {
      return safeParseArray(localStorage.getItem(CONFIG.storageKey));
    } catch (e) {
      return [];
    }
  }

  function saveLocalLogs(logs) {
    try {
      const clean = Array.isArray(logs) ? logs.slice(0, CONFIG.maxLogs) : [];
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(clean));
    } catch (e) {}
  }

  function fetchJsonWithTimeout(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    return fetch(url, { cache: "no-store", signal: controller.signal })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .finally(function () { clearTimeout(timer); });
  }

  async function fetchGeoInfo() {
    try {
      const data = await fetchJsonWithTimeout("https://ipapi.co/json/", CONFIG.geoTimeoutMs);
      const country = String(data.country_name || data.country || "").trim();
      const city = String(data.city || data.region || "").trim();
      if (country || city) {
        return {
          country: country || "غير محدد",
          city: city || "غير محدد"
        };
      }
    } catch (e) {}

    try {
      const fallback = await fetchJsonWithTimeout("https://ipwho.is/", CONFIG.geoTimeoutMs);
      if (fallback && fallback.success !== false) {
        return {
          country: String(fallback.country || "غير محدد").trim() || "غير محدد",
          city: String(fallback.city || fallback.region || "غير محدد").trim() || "غير محدد"
        };
      }
    } catch (e) {}

    return { country: "غير محدد", city: "غير محدد" };
  }

  function mergeVisitorLogs(primaryList, secondaryList) {
    const seen = Object.create(null);
    const merged = [];
    const combined = []
      .concat(Array.isArray(primaryList) ? primaryList : [])
      .concat(Array.isArray(secondaryList) ? secondaryList : []);

    for (let i = 0; i < combined.length; i++) {
      const item = combined[i];
      if (!item || typeof item !== "object") continue;
      const key = item.id
        ? String(item.id)
        : [
            item.visitedAtDateKey || "",
            item.visitedAt || "",
            item.path || item.page || "",
            item.device || ""
          ].join("|");
      if (seen[key]) continue;
      seen[key] = true;
      merged.push(item);
      if (merged.length >= CONFIG.maxLogs) break;
    }
    return merged;
  }

  async function syncToNpoint(entry) {
    if (!CONFIG.npointUrl) return;

    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, CONFIG.syncTimeoutMs);

    try {
      const currentRes = await fetch(CONFIG.npointUrl, {
        cache: "no-store",
        signal: controller.signal
      });
      if (!currentRes.ok) return;

      const currentData = await currentRes.json();
      const base = currentData && typeof currentData === "object" ? currentData : {};
      const existingLogs = Array.isArray(base.visitorLogs) ? base.visitorLogs : [];
      const mergedLogs = mergeVisitorLogs([entry], existingLogs);

      const payload = Object.assign({}, base, {
        visitorLogs: mergedLogs,
        visitors: mergedLogs,
        updatedAt: new Date().toISOString()
      });

      await fetch(CONFIG.npointUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } catch (e) {
      // تجاهل أخطاء الشبكة حتى لا تتأثر تجربة المستخدم
    } finally {
      clearTimeout(timer);
    }
  }

  async function syncToCloudScript(entry) {
    if (!CONFIG.cloudTrackerUrl) return;
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, CONFIG.syncTimeoutMs);
    try {
      await fetch(CONFIG.cloudTrackerUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "trackVisitor",
          visitor: entry
        }),
        signal: controller.signal
      });
    } catch (e) {}
    finally {
      clearTimeout(timer);
    }
  }

  function hasVisitedInSession(dateKey) {
    const path = window.location.pathname || "/";
    const key = CONFIG.sessionPrefix + dateKey + ":" + path;
    try {
      if (sessionStorage.getItem(key) === "1") return true;
      sessionStorage.setItem(key, "1");
      return false;
    } catch (e) {
      return false;
    }
  }

  async function trackVisit(options) {
    const force = Boolean(options && options.force);
    const now = new Date();
    const dateKey = getCairoDateKey(now);

    if (!force && hasVisitedInSession(dateKey)) {
      return null;
    }

    const geoAndDevice = await Promise.all([fetchGeoInfo(), detectDeviceLabel()]);
    const geo = geoAndDevice[0];
    const device = geoAndDevice[1];

    const entry = {
      id: "VIS-" + Date.now() + "-" + Math.floor(Math.random() * 10000),
      brand: CONFIG.brand,
      country: geo.country,
      city: geo.city,
      device: device,
      page: getCurrentPageLabel(),
      path: window.location.pathname || "/",
      referrer: document.referrer || "مباشر",
      visitedAt: getCairoTimeText(now),
      visitedAtDateKey: dateKey
    };

    const updatedLocal = mergeVisitorLogs([entry], getLocalLogs());
    saveLocalLogs(updatedLocal);

    await Promise.all([
      syncToNpoint(entry),
      syncToCloudScript(entry)
    ]);

    return entry;
  }

  window.AlKhatVisitorTracker = {
    trackVisit: trackVisit,
    getLocalLogs: getLocalLogs,
    clearLocalLogs: function () {
      try { localStorage.removeItem(CONFIG.storageKey); } catch (e) {}
    },
    config: CONFIG
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      trackVisit({ force: false });
    });
  } else {
    trackVisit({ force: false });
  }
})();