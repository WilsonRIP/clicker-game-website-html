// Clicker Game - vanilla JS, autosave, upgrades, offline earnings
// Customizable via CSS variables in styles.css

(() => {
  const STORAGE_KEY = "clicker.save.v1";
  const SAVE_INTERVAL_MS = 5000;
  const TICK_MS = 250; // income tick granularity

  /** @type {ReturnType<typeof initGameState>} */
  let state = initGameState();

  // --- Elements ---
  const elCoins = document.getElementById("coinsText");
  const elPerClick = document.getElementById("perClickText");
  const elPerSecond = document.getElementById("perSecondText");
  const elBigButton = document.getElementById("bigClickButton");
  const elProgress = document.getElementById("clickProgress");
  const elShopList = document.getElementById("shopList");
  const elThemeToggle = document.getElementById("themeToggle");
  const elSaveNow = document.getElementById("saveNow");
  const elExport = document.getElementById("exportSave");
  const elImport = document.getElementById("importSave");
  const elReset = document.getElementById("resetGame");
  const elToasts = document.getElementById("toastContainer");

  // --- Utilities ---
  function initGameState() {
    const base = {
      coins: 0,
      clicks: 0,
      perClick: 1,
      upgrades: {
        cursor: { owned: 0 }, // +1 per click
        magnet: { owned: 0 }, // +0.2 per sec
        factory: { owned: 0 }, // +3 per sec
        lab: { owned: 0 }, // +25% of total passive
      },
      lastSavedAt: Date.now(),
      lastOnlineAt: Date.now(),
      version: 1,
    };

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return base;
      const parsed = JSON.parse(saved);
      return { ...base, ...parsed, upgrades: { ...base.upgrades, ...(parsed.upgrades || {}) } };
    } catch (err) {
      console.warn("Failed to load save:", err);
      return base;
    }
  }

  function save() {
    state.lastSavedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      toast("Game saved.");
    } catch (err) {
      toast("Save failed.", true);
    }
  }

  function format(num) {
    if (num < 1000) return Math.floor(num).toString();
    const units = ["K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];
    let u = -1;
    let n = num;
    while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
    return `${n.toFixed(2)}${units[u]}`;
  }

  function computePerSecond() {
    const magnet = state.upgrades.magnet.owned * 0.2;
    const factory = state.upgrades.factory.owned * 3;
    const basePassive = magnet + factory;
    const labBonus = state.upgrades.lab.owned * 0.25; // 25% each
    return basePassive * (1 + labBonus);
  }

  function nextCost(base, growth, owned) {
    return Math.ceil(base * Math.pow(growth, owned));
  }

  function toast(message, isError = false) {
    if (!elToasts) return;
    const node = document.createElement("div");
    node.className = `toast${isError ? " error" : ""}`;
    node.textContent = message;
    elToasts.appendChild(node);
    setTimeout(() => node.remove(), 2400);
  }

  // --- Shop model ---
  const SHOP = [
    {
      key: "cursor",
      name: "Cursor",
      desc: "+1 per click",
      baseCost: 20,
      growth: 1.15,
      onBuy: () => { state.perClick += 1; },
    },
    {
      key: "magnet",
      name: "Magnet",
      desc: "+0.2 coins/sec",
      baseCost: 50,
      growth: 1.18,
      onBuy: () => {},
    },
    {
      key: "factory",
      name: "Factory",
      desc: "+3 coins/sec",
      baseCost: 250,
      growth: 1.22,
      onBuy: () => {},
    },
    {
      key: "lab",
      name: "Lab",
      desc: "+25% passive income",
      baseCost: 2000,
      growth: 1.35,
      onBuy: () => {},
    },
  ];

  // Keep references to DOM nodes for efficient updates
  const shopRefs = new Map();

  function renderShop() {
    if (!elShopList) return;
    elShopList.innerHTML = "";
    SHOP.forEach(item => {
      const owned = state.upgrades[item.key].owned;
      const cost = nextCost(item.baseCost, item.growth, owned);
      const container = document.createElement("div");
      container.className = "shop-item";
      container.setAttribute("role", "listitem");

      const left = document.createElement("div");
      left.className = "meta";
      const name = document.createElement("div");
      name.className = "name";
      name.textContent = `${item.name} × ${owned}`;
      const desc = document.createElement("div");
      desc.className = "desc";
      desc.textContent = item.desc;
      const costEl = document.createElement("div");
      costEl.className = "cost";
      costEl.textContent = `${format(cost)} coins`;
      left.appendChild(name);
      left.appendChild(desc);
      left.appendChild(costEl);

      const btn = document.createElement("button");
      btn.className = "btn";
      btn.textContent = "Buy";
      btn.addEventListener("click", () => buy(item));

      container.appendChild(left);
      container.appendChild(btn);
      elShopList.appendChild(container);

      shopRefs.set(item.key, { btn, costEl, nameEl: name, item });
    });
  }

  function updateShopUI() {
    SHOP.forEach(item => {
      const refs = shopRefs.get(item.key);
      if (!refs) return;
      const owned = state.upgrades[item.key].owned;
      const cost = nextCost(item.baseCost, item.growth, owned);
      const affordable = state.coins >= cost;
      refs.costEl.textContent = `${format(cost)} coins`;
      refs.nameEl.textContent = `${item.name} × ${owned}`;
      refs.btn.classList.toggle("can-afford", affordable);
      refs.btn.disabled = !affordable;
    });
  }

  function buy(item) {
    const owned = state.upgrades[item.key].owned;
    const cost = nextCost(item.baseCost, item.growth, owned);
    if (state.coins < cost) {
      toast("Not enough coins.", true);
      return;
    }
    state.coins -= cost;
    state.upgrades[item.key].owned += 1;
    item.onBuy();
    render();
  }

  // --- Theme toggle ---
  function toggleTheme() {
    const html = document.documentElement;
    const current = html.getAttribute("data-theme") || "dark";
    html.setAttribute("data-theme", current === "dark" ? "light" : "dark");
  }

  // --- Offline earnings ---
  function grantOfflineEarnings() {
    const now = Date.now();
    const elapsedMs = now - (state.lastOnlineAt || now);
    state.lastOnlineAt = now;
    const perSec = computePerSecond();
    const gain = perSec * (elapsedMs / 1000);
    if (gain > 0.1) {
      state.coins += gain;
      toast(`Earned ${format(gain)} coins while away.`);
    }
  }

  // --- Render ---
  function render() {
    elCoins.textContent = format(state.coins);
    elPerClick.textContent = format(state.perClick);
    elPerSecond.textContent = format(computePerSecond());
    updateShopUI();
  }

  // --- Events ---
  elBigButton.addEventListener("click", () => {
    state.coins += state.perClick;
    state.clicks += 1;
    flashProgress();
    render();
  });

  function flashProgress() {
    elProgress.style.width = "100%";
    requestAnimationFrame(() => {
      setTimeout(() => { elProgress.style.width = "0%"; }, 40);
    });
  }

  elThemeToggle.addEventListener("click", toggleTheme);
  elSaveNow.addEventListener("click", save);
  elExport.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `clicker-save-${Date.now()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  });
  elImport.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== "object") throw new Error("Invalid save file");
      state = { ...state, ...data, upgrades: { ...state.upgrades, ...(data.upgrades || {}) } };
      state.lastOnlineAt = Date.now();
      toast("Save imported.");
      render();
    } catch (err) {
      toast("Import failed.", true);
    } finally {
      e.target.value = "";
    }
  });
  elReset.addEventListener("click", () => {
    if (!confirm("Reset game? This cannot be undone.")) return;
    localStorage.removeItem(STORAGE_KEY);
    state = initGameState();
    render();
    toast("Game reset.");
  });

  // --- Game loop ---
  let incomeTimer = null;
  let saveTimer = null;

  function startLoops() {
    if (incomeTimer) clearInterval(incomeTimer);
    incomeTimer = setInterval(() => {
      const perSec = computePerSecond();
      const perTick = perSec * (TICK_MS / 1000);
      if (perTick > 0) {
        state.coins += perTick;
        render();
      }
    }, TICK_MS);

    if (saveTimer) clearInterval(saveTimer);
    saveTimer = setInterval(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
    }, SAVE_INTERVAL_MS);
  }

  // --- Kickoff ---
  grantOfflineEarnings();
  renderShop();
  render();
  startLoops();
})();


