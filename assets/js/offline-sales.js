(function () {
  const DATABASE_NAME = "sakamoto-pos-offline-sales";
  const DATABASE_VERSION = 4;
  const CATALOG_STORE = "catalogs";
  const SALES_STORE = "sales";
  const CREDENTIAL_STORE = "offlineCredentials";
  const APPROVAL_STORE = "offlineApprovals";
  const SNAPSHOT_STORE = "shiftSnapshots";
  const HOLD_STORE = "offlineHolds";

  let databasePromise = null;
  let syncHandler = null;
  let syncProgressHandler = null;
  let syncInFlight = null;
  let syncBranchKey = null;
  let lastSyncProgressSignature = null;
  let holdSyncHandler = null;
  const attemptedReferenceReconciliations = new Set();

  window.SakamotoOfflineSales = {
    saveCatalog: saveCatalog,
    getCatalog: getCatalog,
    saveDiscounts: saveDiscounts,
    savePendingSale: savePendingSale,
    listSales: listSales,
    pendingCount: pendingCount,
    getRegisterId: getRegisterId,
    createSaleIdentity: createSaleIdentity,
    temporaryReferenceForClientId: offlineReferenceForClientId,
    setSyncHandler: setSyncHandler,
    setSyncProgressHandler: setSyncProgressHandler,
    setSyncScope: setSyncScope,
    retryPending: retryPending,
    syncPending: syncPending,
    saveHold: saveHold,
    listHolds: listHolds,
    getHold: getHold,
    getActiveHold: getActiveHold,
    deleteHold: deleteHold,
    setHoldSyncHandler: setHoldSyncHandler,
    syncPendingHolds: syncPendingHolds
  };

  window.addEventListener("online", function () {
    return syncPending().catch(function (error) {
      console.error("[offline-sales] Reconnection sync failed.", error);
    });
  });
  window.setInterval(function () {
    if (!navigator.onLine) return;
    syncPending().catch(function (error) {
      console.error("[offline-sales] Scheduled sync failed.", error);
    });
  }, 30000);

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("Offline sales require browser storage that supports IndexedDB."));
        return;
      }
      const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = function (event) {
        const database = request.result;
        if (!database.objectStoreNames.contains(CATALOG_STORE)) {
          database.createObjectStore(CATALOG_STORE, { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains(SALES_STORE)) {
          const sales = database.createObjectStore(SALES_STORE, { keyPath: "id" });
          sales.createIndex("syncStatus", "syncStatus", { unique: false });
          sales.createIndex("branchKey", "branchKey", { unique: false });
        }
        if (!database.objectStoreNames.contains(CREDENTIAL_STORE)) {
          database.createObjectStore(CREDENTIAL_STORE, { keyPath: "scopeKey" });
        }
        if (!database.objectStoreNames.contains(APPROVAL_STORE)) {
          const approvals = database.createObjectStore(APPROVAL_STORE, { keyPath: "approvalId" });
          approvals.createIndex("syncStatus", "syncStatus", { unique: false });
          approvals.createIndex("scopeKey", "scopeKey", { unique: false });
        }
        if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
          database.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains(HOLD_STORE)) {
          const holds = database.createObjectStore(HOLD_STORE, { keyPath: "id" });
          holds.createIndex("syncStatus", "syncStatus", { unique: false });
          holds.createIndex("branchKey", "branchKey", { unique: false });
        }
        if (event.oldVersion > 0 && event.oldVersion < 2) {
          migrateRegisterScope(request.transaction);
        }
      };
      request.onsuccess = function () {
        const database = request.result;
        database.onversionchange = function () {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };
      request.onerror = function () {
        databasePromise = null;
        reject(request.error || new Error("Unable to open offline sales storage."));
      };
      request.onblocked = function () {
        databasePromise = null;
        reject(new Error("Offline sales storage is blocked by another open POS tab."));
      };
    });
    return databasePromise;
  }

  function isExpiredProduct(product, today, branchId) {
    const tracksStock = product && (product.trackStock === true || Number(product.trackStock ?? product.track_stock) === 1);
    if (tracksStock && Number(branchId) > 0) {
      const branchStock = (Array.isArray(product.storeStocks) ? product.storeStocks : []).find(function (stock) {
        return Number(stock.storeId ?? stock.store_id) === Number(branchId);
      });
      const sellableStock = Number(branchStock && (branchStock.sellableStock ?? branchStock.sellable_stock) || 0);
      const sellableExpirationDate = String(branchStock && (branchStock.sellableExpirationDate || branchStock.sellable_expiration_date) || "").slice(0, 10);
      if (sellableStock > 0 && /^\d{4}-\d{2}-\d{2}$/.test(sellableExpirationDate)) {
        const currentDate = today || new Date();
        const todayString = [
          currentDate.getFullYear(),
          String(currentDate.getMonth() + 1).padStart(2, "0"),
          String(currentDate.getDate()).padStart(2, "0")
        ].join("-");
        return sellableExpirationDate < todayString;
      }
    }
    const expirationDate = String(product && (product.expirationDate || product.expiration_date) || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expirationDate)) return false;
    const currentDate = today || new Date();
    const todayString = [
      currentDate.getFullYear(),
      String(currentDate.getMonth() + 1).padStart(2, "0"),
      String(currentDate.getDate()).padStart(2, "0")
    ].join("-");
    return expirationDate < todayString;
  }

  function getRegisterId() {
    let registerId;
    try {
      registerId = window.localStorage.getItem("sakamotoPosRegisterId");
      if (!registerId) {
        registerId = createRegisterId();
        window.localStorage.setItem("sakamotoPosRegisterId", registerId);
      }
    } catch (error) {
      throw new Error("This register cannot access persistent storage required for offline inventory isolation.");
    }
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(registerId || ""))) {
      throw new Error("This register has an invalid local identity. Reconnect and refresh before checkout.");
    }
    return registerId;
  }

  function createRegisterId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID().replace(/-/g, "");
    }
    if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
      throw new Error("This browser cannot safely create a register identity for offline inventory.");
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, function (value) {
      return value.toString(16).padStart(2, "0");
    }).join("");
  }

  function createSaleIdentity() {
    let clientTransactionId;
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      clientTransactionId = window.crypto.randomUUID();
    } else {
      if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
        throw new Error("This browser cannot safely create an offline transaction identifier.");
      }
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      clientTransactionId = Array.from(bytes, function (value) {
        return value.toString(16).padStart(2, "0");
      }).join("");
    }
    const registerId = getRegisterId();
    const createdAt = new Date();
    return {
      clientTransactionId: clientTransactionId,
      temporaryOfflineReference: offlineReferenceForClientId(clientTransactionId, createdAt),
      registerId: registerId,
      receiptNumber: "Pending sync"
    };
  }

  function offlineDateCode(date) {
    const year = String(date.getFullYear()).slice(-2);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + month + day;
  }

  function offlineReferenceForClientId(clientTransactionId, dateValue) {
    const value = String(clientTransactionId || "");
    const dateCode = offlineDateCode(dateValue ? new Date(dateValue) : new Date());
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
    }
    const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(7, "0");
    return "OFF-" + dateCode + "-" + suffix;
  }

  function scopedKey(userId, branchId, requestedRegisterId) {
    const cashierId = Number(userId);
    const selectedBranchId = Number(branchId);
    if (!Number.isInteger(cashierId) || cashierId <= 0 || !Number.isInteger(selectedBranchId) || selectedBranchId <= 0) {
      throw new Error("A signed-in cashier and selected branch are required for offline checkout.");
    }
    const registerId = requestedRegisterId || getRegisterId();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(registerId || ""))) {
      throw new Error("A valid local register identity is required for offline checkout.");
    }
    return cashierId + ":" + selectedBranchId + ":" + registerId;
  }

  function migrateRegisterScope(transaction) {
    const registerId = getRegisterId();
    const catalogs = transaction.objectStore(CATALOG_STORE);
    const catalogCursor = catalogs.openCursor();
    catalogCursor.onsuccess = function () {
      const cursor = catalogCursor.result;
      if (!cursor) return;
      const record = cursor.value;
      const ids = String(record.key || "").split(":");
      if (ids.length === 2) {
        record.key = scopedKey(ids[0], ids[1], registerId);
        record.registerId = registerId;
        catalogs.put(record);
        cursor.delete();
      }
      cursor.continue();
    };

    const sales = transaction.objectStore(SALES_STORE);
    const saleCursor = sales.openCursor();
    saleCursor.onsuccess = function () {
      const cursor = saleCursor.result;
      if (!cursor) return;
      const sale = cursor.value;
      const ids = String(sale.branchKey || "").split(":");
      if (ids.length === 2) {
        sale.branchKey = scopedKey(ids[0], ids[1], registerId);
        sale.registerId = registerId;
        cursor.update(sale);
      }
      cursor.continue();
    };
  }

  async function saveCatalog(context) {
    const source = context || {};
    const registerId = source.registerId || getRegisterId();
    const key = scopedKey(source.userId, source.branchId, registerId);
    const branchId = Number(source.branchId);
    const products = (Array.isArray(source.products) ? source.products : []).filter(function (product) {
      return !isExpiredProduct(product, null, branchId);
    });
    const branchProducts = products.map(function (product) {
      const item = Object.assign({}, product);
      const stocks = Array.isArray(item.storeStocks) ? item.storeStocks : [];
      const branchStock = stocks.find(function (stock) {
        return Number(stock.storeId ?? stock.store_id) === branchId;
      });
      if (Array.isArray(item.variants)) {
        item.variants = item.variants.map(function (variant) {
          const cachedVariant = Object.assign({}, variant);
          const variantStocks = Array.isArray(cachedVariant.storeStocks) ? cachedVariant.storeStocks : [];
          const variantBranchStock = variantStocks.find(function (stock) {
            return Number(stock.storeId ?? stock.store_id) === branchId;
          });
          if (variantBranchStock) {
            const sellableStock = Number(
              variantBranchStock.sellableStock ?? variantBranchStock.sellable_stock ??
              variantBranchStock.inStock ?? variantBranchStock.in_stock ?? 0
            );
            cachedVariant.storeStocks = [Object.assign({}, variantBranchStock, {
              inStock: sellableStock,
              in_stock: sellableStock,
              sellableStock: sellableStock,
              sellable_stock: sellableStock
            })];
            cachedVariant.offlineStockKnown = Number.isFinite(sellableStock) && sellableStock >= 0;
            cachedVariant.inStock = sellableStock;
          } else {
            cachedVariant.storeStocks = [];
            cachedVariant.offlineStockKnown = false;
            cachedVariant.inStock = null;
          }
          return cachedVariant;
        });
      }
      if (item.trackStock && !branchStock) {
        item.offlineStockKnown = false;
        item.inStock = null;
      } else if (item.trackStock) {
        item.inStock = Number(branchStock.inStock ?? branchStock.in_stock);
        item.offlineStockKnown = Number.isFinite(item.inStock) && item.inStock >= 0;
      } else {
        item.offlineStockKnown = true;
      }
      item.storeStocks = branchStock ? [Object.assign({}, branchStock)] : [];
      item.storeIds = branchStock ? [branchId] : [];
      item.storeNames = branchStock ? [source.branchName || ""] : [];
      item.storeName = source.branchName || "";
      return item;
    });
    const catalog = {
      key: key,
      userId: Number(source.userId),
      branchId: branchId,
      branchName: String(source.branchName || ""),
      registerId: registerId,
      products: branchProducts,
      savedAt: new Date().toISOString()
    };
    const database = await openDatabase();
    await new Promise(function (resolve, reject) {
      const transaction = database.transaction([CATALOG_STORE, SALES_STORE], "readwrite");
      const catalogStore = transaction.objectStore(CATALOG_STORE);
      const salesStore = transaction.objectStore(SALES_STORE);
      const salesRequest = salesStore.getAll();
      salesRequest.onsuccess = function () {
        const pendingSales = (salesRequest.result || []).filter(function (sale) {
          return sale.branchKey === key && sale.syncStatus === "pending_sync";
        });
        const pendingByProduct = new Map();
        const pendingByVariant = new Map();
        pendingSales.forEach(function (sale) {
          (sale.items || []).forEach(function (entry) {
            const product = entry && entry.product;
            if (!product) return;
            const productId = Number(product.id);
            const variantId = Number(product.variantId || 0);
            const quantity = Number(entry.quantity);
            if (!Number.isInteger(productId) || !Number.isFinite(quantity) || quantity <= 0) return;
            if (variantId > 0) {
              const key = productId + ":" + variantId;
              pendingByVariant.set(key, (pendingByVariant.get(key) || 0) + quantity);
            } else if (product.trackStock) {
              pendingByProduct.set(productId, (pendingByProduct.get(productId) || 0) + quantity);
            }
          });
        });
        catalog.products = branchProducts.map(function (product) {
          if (Array.isArray(product.variants) && product.variants.length) {
            product.variants = product.variants.map(function (variant) {
              const key = Number(product.id) + ":" + Number(variant.id);
              const pendingQuantity = pendingByVariant.get(key) || 0;
              if (!pendingQuantity) return variant;
              const branchStock = Array.isArray(variant.storeStocks) && variant.storeStocks[0];
              const stock = branchStock
                ? Number(branchStock.sellableStock ?? branchStock.sellable_stock ?? branchStock.inStock ?? branchStock.in_stock ?? 0)
                : Number(variant.inStock || 0);
              const inStock = Math.max(0, Number((stock - pendingQuantity).toFixed(3)));
              if (branchStock) {
                branchStock.inStock = inStock;
                branchStock.in_stock = inStock;
                branchStock.sellableStock = inStock;
                branchStock.sellable_stock = inStock;
              }
              return Object.assign({}, variant, { inStock: inStock });
            });
          }
          if (!product.trackStock || !product.offlineStockKnown) return product;
          const pendingQuantity = pendingByProduct.get(Number(product.id)) || 0;
          if (!pendingQuantity) return product;
          const inStock = Math.max(0, Number((Number(product.inStock) - pendingQuantity).toFixed(3)));
          const branchStock = Array.isArray(product.storeStocks) && product.storeStocks[0];
          if (branchStock) {
            branchStock.inStock = inStock;
            branchStock.in_stock = inStock;
          }
          return Object.assign({}, product, { inStock: inStock });
        });
        catalogStore.put(catalog);
      };
      salesRequest.onerror = function () {
        transaction.abort();
      };
      transaction.oncomplete = function () {
        resolve();
      };
      transaction.onabort = function () {
        reject(transaction.error || salesRequest.error || new Error("Unable to save register-scoped branch inventory."));
      };
      transaction.onerror = function () {
        reject(transaction.error || new Error("Unable to save register-scoped branch inventory."));
      };
    });
    return catalog;
  }

  async function getCatalog(userId, branchId, registerId) {
    const key = scopedKey(userId, branchId, registerId);
    const database = await openDatabase();
    return readRecord(database, CATALOG_STORE, key);
  }

  async function saveDiscounts(userId, branchId, discounts) {
    const key = scopedKey(userId, branchId, getRegisterId());
    const database = await openDatabase();
    const transaction = database.transaction(CATALOG_STORE, "readwrite");
    const store = transaction.objectStore(CATALOG_STORE);
    const request = store.get(key);
    let saved = false;
    request.onsuccess = function () {
      if (!request.result) return;
      store.put(Object.assign({}, request.result, {
        discounts: Array.isArray(discounts) ? discounts : [],
        discountsSavedAt: new Date().toISOString()
      }));
      saved = true;
    };
    await transactionDone(transaction, "Unable to save the offline discount catalog.");
    return saved;
  }

  function setHoldSyncHandler(handler) {
    holdSyncHandler = typeof handler === "function" ? handler : null;
  }

  async function saveHold(context) {
    const source = context || {};
    const draft = source.draft || {};
    const registerId = source.registerId || getRegisterId();
    const branchId = Number(source.branchId);
    const cashierId = Number(source.cashierId);
    if (!Number.isInteger(cashierId) || cashierId <= 0 ||
        !Number.isInteger(branchId) || branchId <= 0) {
      throw new Error("A signed-in cashier and branch are required to hold a transaction.");
    }
    if (!draft.cart || !Array.isArray(draft.cart) || !draft.cart.length) {
      throw new Error("Add at least one item before holding the transaction.");
    }
    const existingId = String(source.heldTransactionId || draft.heldTransactionId || "");
    const id = existingId || createSaleIdentity().clientTransactionId;
    const now = new Date().toISOString();
    const hold = {
      id: id,
      serverId: source.serverId || null,
      branchKey: scopedKey(cashierId, branchId, registerId),
      cashierId: cashierId,
      branchId: branchId,
      branchName: String(source.branchName || draft.branchName || ""),
      registerId: registerId,
      referenceNumber: existingId ? (source.referenceNumber || "HOLD-" + existingId) : "HOLD-LOCAL-" + id.slice(-8).toUpperCase(),
      createdAt: source.createdAt || now,
      updatedAt: now,
      draft: Object.assign({}, draft, {
        heldTransactionId: id,
        heldTransactionReference: existingId ? (source.referenceNumber || "") : "HOLD-LOCAL-" + id.slice(-8).toUpperCase()
      }),
      syncStatus: source.syncStatus || "pending_sync",
      syncAction: "save",
      syncError: null
    };
    const database = await openDatabase();
    await writeRecord(database, HOLD_STORE, hold);
    return hold;
  }

  async function listHolds(userId, branchId, registerId) {
    const key = scopedKey(userId, branchId, registerId);
    const database = await openDatabase();
    const holds = await readAll(database, HOLD_STORE);
    return holds.filter(function (hold) {
      return hold.branchKey === key && hold.syncAction !== "delete";
    }).sort(function (left, right) {
      return String(right.updatedAt || "").localeCompare(String(left.updatedAt || ""));
    });
  }

  async function getHold(identifier, userId, branchId, registerId) {
    const key = scopedKey(userId, branchId, registerId);
    const database = await openDatabase();
    const hold = await readRecord(database, HOLD_STORE, String(identifier));
    return hold && hold.branchKey === key && hold.syncAction !== "delete" ? hold : null;
  }

  async function getActiveHold(userId, branchId, registerId) {
    const holds = await listHolds(userId, branchId, registerId);
    return holds.find(function (hold) { return hold.active === true; }) || holds[0] || null;
  }

  async function deleteHold(identifier, userId, branchId, registerId) {
    const hold = await getHold(identifier, userId, branchId, registerId);
    if (!hold) return;
    if (!navigator.onLine || !hold.serverId) {
      const database = await openDatabase();
      if (hold.serverId) {
        hold.syncAction = "delete";
        hold.syncStatus = "pending_sync";
        hold.updatedAt = new Date().toISOString();
        await writeRecord(database, HOLD_STORE, hold);
      } else {
        await new Promise(function (resolve, reject) {
          const transaction = database.transaction(HOLD_STORE, "readwrite");
          transaction.objectStore(HOLD_STORE).delete(String(identifier));
          transaction.oncomplete = function () { resolve(); };
          transaction.onabort = transaction.onerror = function () {
            reject(transaction.error || new Error("Unable to delete the local held transaction."));
          };
        });
      }
      return;
    }
    return deleteHoldServer(hold);
  }

  async function deleteHoldServer(hold) {
    if (holdSyncHandler) {
      await holdSyncHandler({ action: "delete", serverId: hold.serverId, holdId: hold.id });
    }
    const database = await openDatabase();
    await new Promise(function (resolve, reject) {
      const transaction = database.transaction(HOLD_STORE, "readwrite");
      transaction.objectStore(HOLD_STORE).delete(String(hold.id));
      transaction.oncomplete = function () { resolve(); };
      transaction.onabort = transaction.onerror = function () {
        reject(transaction.error || new Error("Unable to remove the held transaction."));
      };
    });
  }

  async function syncPendingHolds(options) {
    if (!navigator.onLine || typeof holdSyncHandler !== "function" || !syncBranchKey) {
      return { synced: 0, pending: 0 };
    }
    const database = await openDatabase();
    const holds = (await readAll(database, HOLD_STORE)).filter(function (hold) {
      return hold.branchKey === syncBranchKey && hold.syncStatus === "pending_sync";
    });
    let synced = 0;
    for (const hold of holds) {
      try {
        if (hold.syncAction === "delete") {
          if (hold.serverId) await holdSyncHandler({ action: "delete", serverId: hold.serverId, holdId: hold.id });
          await new Promise(function (resolve, reject) {
            const transaction = database.transaction(HOLD_STORE, "readwrite");
            transaction.objectStore(HOLD_STORE).delete(String(hold.id));
            transaction.oncomplete = function () { resolve(); };
            transaction.onabort = transaction.onerror = function () {
              reject(transaction.error || new Error("Unable to remove synchronized held transaction."));
            };
          });
          synced += 1;
          continue;
        }
        const result = await holdSyncHandler({
          action: "save",
          heldTransactionId: hold.serverId || null,
          storeId: hold.branchId,
          draft: hold.draft
        });
        const serverHold = result && (result.holdTransaction || result.hold);
        hold.serverId = serverHold ? String(serverHold.id || hold.serverId || "") : hold.serverId;
        hold.referenceNumber = serverHold
          ? String(serverHold.referenceNumber || serverHold.reference_number || hold.referenceNumber)
          : hold.referenceNumber;
        hold.syncStatus = "synced";
        hold.syncAction = "save";
        hold.syncError = null;
        hold.updatedAt = new Date().toISOString();
        await writeRecord(database, HOLD_STORE, hold);
        synced += 1;
      } catch (error) {
        hold.syncError = String(error && error.message || "Unable to synchronize held transaction.");
        hold.updatedAt = new Date().toISOString();
        await writeRecord(database, HOLD_STORE, hold);
      }
    }
    return { synced: synced, pending: holds.filter(function (hold) { return hold.syncStatus === "pending_sync"; }).length };
  }

  async function savePendingSale(sale, payload) {
    const source = sale || {};
    const registerId = source.registerId || getRegisterId();
    const branchKey = scopedKey(source.cashierId, source.branchId, registerId);
    const selectedBranchId = Number(source.branchId);
    const syncPayload = Object.assign({}, payload || {});
    if (!source.id) throw new Error("An offline sale identity is required.");
    if (syncPayload.clientTransactionId !== source.id) throw new Error("Offline sale idempotency data is missing.");
    const temporaryOfflineReference = source.temporaryOfflineReference ||
      offlineReferenceForClientId(source.id, source.savedLocallyAt || new Date());
    syncPayload.offlineOrigin = true;
    syncPayload.temporaryOfflineReference = temporaryOfflineReference;
    syncPayload.registerId = registerId;
    syncPayload.heldTransactionId = null;
    syncPayload.held_transaction_id = null;
    if (Number(syncPayload.storeId || syncPayload.store_id || syncPayload.branchId || syncPayload.branch_id) !== selectedBranchId) {
      throw new Error("The offline sale branch does not match its selected inventory branch.");
    }
    if (!["cash", "ewallet"].includes(String(source.paymentMethod || "").toLowerCase())) {
      throw new Error("Offline checkout supports cash and e-wallet payments only.");
    }
    if (String(source.paymentMethod).toLowerCase() === "ewallet" && source.paymentStatus !== "received") {
      throw new Error("Confirm that the e-wallet payment was received before completing the sale.");
    }
    if (Number(source.amountReceived || 0) + 0.009 < Number(source.totalAmount || 0)) {
      throw new Error("Payment amount must cover the discounted total.");
    }
    if (Array.isArray(source.items) && source.items.some(function (item) {
      const product = item && item.product || {};
      return Boolean(product.isReward || product.is_reward ||
        product.rewardRedemptionCode || product.reward_redemption_code ||
        product.rewardClaimId || product.reward_claim_id);
    })) {
      throw new Error("Offline checkout does not support reward redemptions.");
    }
    if (Number(source.discountAmount || 0) > 0 &&
        (!source.discountId ||
         source.discountRestricted && !source.discountAuthorizationId)) {
      throw new Error("Offline checkout requires a configured discount and manager approval for restricted discounts.");
    }
    const database = await openDatabase();
    return new Promise(function (resolve, reject) {
      let failure = null;
      let updatedCatalog = null;
      const transaction = database.transaction([CATALOG_STORE, SALES_STORE], "readwrite");
      const catalogs = transaction.objectStore(CATALOG_STORE);
      const sales = transaction.objectStore(SALES_STORE);
      const catalogRequest = catalogs.get(branchKey);

      catalogRequest.onsuccess = function () {
        const cached = catalogRequest.result;
        if (!cached || Number(cached.branchId) !== selectedBranchId ||
            Number(cached.userId) !== Number(source.cashierId)) {
          failure = new Error("No locally saved inventory is available for this cashier and branch. Reconnect before checkout.");
          transaction.abort();
          return;
        }
        const products = new Map((cached.products || []).map(function (product) {
          return [Number(product.id), Object.assign({}, product)];
        }));
        for (const entry of source.items || []) {
          const product = entry && entry.product;
          const productId = Number(product && product.id);
          const quantity = Number(entry && entry.quantity);
          const cachedProduct = products.get(productId);
          if (!cachedProduct || cachedProduct.isAvailable === false) {
            failure = new Error("A sale item is no longer available in the cached branch inventory.");
            transaction.abort();
            return;
          }
          if (isExpiredProduct(cachedProduct, null, selectedBranchId)) {
            failure = new Error(String(cachedProduct.name || "This product") + " has expired and cannot be sold offline.");
            transaction.abort();
            return;
          }
          if (!Number.isFinite(quantity) || quantity <= 0) {
            failure = new Error("Sale quantities must be greater than zero.");
            transaction.abort();
            return;
          }
          const variantId = Number(product && product.variantId || 0);
          if (variantId > 0) {
            const cachedVariant = (Array.isArray(cachedProduct.variants) ? cachedProduct.variants : [])
              .find(function (variant) { return Number(variant.id) === variantId; });
            if (!cachedVariant) {
              failure = new Error("This product variant is no longer available in the cached branch inventory.");
              transaction.abort();
              return;
            }
            const variantBranchStock = (Array.isArray(cachedVariant.storeStocks) ? cachedVariant.storeStocks : [])
              .find(function (stock) { return Number(stock.storeId ?? stock.store_id) === selectedBranchId; });
            if (!variantBranchStock) {
              failure = new Error("This product variant is not available in the cached branch inventory.");
              transaction.abort();
              return;
            }
            const inStock = Number(
              variantBranchStock.sellableStock ?? variantBranchStock.sellable_stock ??
              variantBranchStock.inStock ?? variantBranchStock.in_stock ?? cachedVariant.inStock
            );
            if (cachedVariant.offlineStockKnown !== false && (!Number.isFinite(inStock) || inStock < 0)) {
              failure = new Error("Current stock is unknown for " + String(cachedVariant.name || "this variant") + ". Reconnect before checkout.");
              transaction.abort();
              return;
            }
            if (inStock < quantity) {
              failure = new Error("Insufficient cached branch stock for " + String(cachedVariant.name || "this variant") + ".");
              transaction.abort();
              return;
            }
            const remainingStock = Number((inStock - quantity).toFixed(3));
            variantBranchStock.inStock = remainingStock;
            variantBranchStock.in_stock = remainingStock;
            variantBranchStock.sellableStock = remainingStock;
            variantBranchStock.sellable_stock = remainingStock;
            cachedVariant.inStock = remainingStock;
            cachedVariant.offlineStockKnown = true;
            products.set(productId, cachedProduct);
          } else if (cachedProduct.trackStock) {
            if (cachedProduct.offlineStockKnown !== true || !Number.isFinite(Number(cachedProduct.inStock))) {
              failure = new Error("Current branch stock is unknown for " + String(cachedProduct.name || "a tracked product") + ". Reconnect before checkout.");
              transaction.abort();
              return;
            }
            if (Number(cachedProduct.inStock) < quantity) {
              failure = new Error("Insufficient cached branch stock for " + String(cachedProduct.name || "a tracked product") + ".");
              transaction.abort();
              return;
            }
            cachedProduct.inStock = Number((Number(cachedProduct.inStock) - quantity).toFixed(3));
            const branchStock = Array.isArray(cachedProduct.storeStocks) && cachedProduct.storeStocks[0];
            if (branchStock) {
              branchStock.inStock = cachedProduct.inStock;
              branchStock.in_stock = cachedProduct.inStock;
            }
            products.set(productId, cachedProduct);
          }
        }

        updatedCatalog = Object.assign({}, cached, {
          products: Array.from(products.values()),
          savedAt: new Date().toISOString()
        });
        const record = Object.assign({}, source, {
          id: String(source.id),
          clientTransactionId: String(source.id),
          temporaryOfflineReference: temporaryOfflineReference,
          branchKey: branchKey,
          branchId: selectedBranchId,
          cashierId: Number(source.cashierId),
          registerId: registerId,
          syncStatus: "pending_sync",
          savedLocallyAt: new Date().toISOString(),
          syncPayload: syncPayload
        });
        catalogs.put(updatedCatalog);
        sales.add(record);
      };

      transaction.oncomplete = function () {
        resolve({ sale: source, catalog: updatedCatalog });
      };
      transaction.onabort = function () {
        reject(failure || transaction.error || new Error("Offline sale could not be saved."));
      };
      transaction.onerror = function () {
        reject(failure || transaction.error || new Error("Offline sale could not be saved."));
      };
    });
  }

  async function listSales(userId, branchId, registerId) {
    const branchKey = scopedKey(userId, branchId, registerId);
    const database = await openDatabase();
    const allSales = await readAll(database, SALES_STORE);
    return allSales.filter(function (sale) {
      return sale.branchKey === branchKey;
    }).sort(function (left, right) {
      return String(left.savedLocallyAt || "").localeCompare(String(right.savedLocallyAt || ""));
    });
  }

  async function pendingCount(userId, branchId, registerId) {
    const sales = await listSales(userId, branchId, registerId);
    return sales.filter(function (sale) {
      return sale.syncStatus === "pending_sync";
    }).length;
  }

  function setSyncHandler(handler) {
    syncHandler = typeof handler === "function" ? handler : null;
  }

  function setSyncProgressHandler(handler) {
    syncProgressHandler = typeof handler === "function" ? handler : null;
  }

  function setSyncScope(userId, branchId, registerId) {
    const nextScope = userId && branchId ? scopedKey(userId, branchId, registerId) : null;
    if (nextScope !== syncBranchKey) lastSyncProgressSignature = null;
    syncBranchKey = nextScope;
  }

  async function notifySyncProgress(database, synced, failure) {
    if (!syncProgressHandler) return;
    try {
      const pendingSales = (await readAll(database, SALES_STORE)).filter(function (sale) {
        return sale.syncStatus === "pending_sync" && sale.branchKey === syncBranchKey;
      });
      const failures = pendingSales.map(pendingSaleFailure).map(function (entry) {
        return { reference: entry.reference, message: entry.message };
      });
      const signature = JSON.stringify({
        pending: pendingSales.length,
        failures: failures
      });
      if (signature === lastSyncProgressSignature) return;
      await syncProgressHandler({
        synced: synced,
        pending: pendingSales.length,
        failures: failures,
        latestFailure: failure ? { reference: failure.reference, message: failure.message } : null
      });
      lastSyncProgressSignature = signature;
    } catch (error) {
      console.error("[offline-sales] Unable to update synchronization progress.", error);
    }
  }

  function pendingSaleFailure(sale) {
    return {
      saleId: sale.id,
      reference: sale.receiptNumber || sale.id,
      message: pendingSaleErrorMessage(sale)
    };
  }

  function pendingSaleErrorMessage(sale) {
    const message = String(sale.lastSyncError || "Sale is awaiting synchronization; retry when the connection is available.");
    if (isPermanentSyncFailure(sale) && !/supervisor|manual review/i.test(message)) {
      return message + " Automatic retries are paused; verify the transaction details with a supervisor before retrying.";
    }
    return message;
  }

  function isPermanentSyncFailure(sale) {
    const status = Number(sale && sale.lastSyncErrorStatus);
    return status >= 400 && status < 500 && ![408, 425, 429].includes(status);
  }

  function isCompletedReferenceConflict(sale) {
    return isCompletedReferenceMessage(sale && sale.lastSyncError);
  }

  function isCompletedReferenceMessage(message) {
    return /transaction reference.*already (?:been )?(?:completed|used|exists)/i.test(String(message || ""));
  }

  function retryPending() {
    return syncPending({ retryPermanentFailures: true });
  }

  function syncPending(options) {
    const retryPermanentFailures = Boolean(options && options.retryPermanentFailures);
    if (syncInFlight) return syncInFlight;
    if (!navigator.onLine || !syncHandler) {
      return openDatabase().then(async function (database) {
        const allSales = await readAll(database, SALES_STORE);
        const pendingSales = allSales.filter(function (sale) {
          return sale.syncStatus === "pending_sync" && (!syncBranchKey || sale.branchKey === syncBranchKey);
        });
        return {
          synced: 0,
          pending: pendingSales.length,
          failures: pendingSales.map(pendingSaleFailure),
          referenceFailures: []
        };
      });
    }
    if (!syncBranchKey) return Promise.resolve({ synced: 0, pending: 0 });
    syncInFlight = openDatabase().then(async function (database) {
      const allSales = await readAll(database, SALES_STORE);
      const pending = allSales.filter(function (sale) {
        return sale.syncStatus === "pending_sync" && sale.branchKey === syncBranchKey &&
          (retryPermanentFailures || !isPermanentSyncFailure(sale) ||
            isCompletedReferenceConflict(sale) && !attemptedReferenceReconciliations.has(sale.id));
      }).sort(function (left, right) {
        return String(left.savedLocallyAt || "").localeCompare(String(right.savedLocallyAt || ""));
      });
      let synced = 0;
      const failures = [];
      const syncedOfflineSales = allSales.filter(function (sale) {
        return sale.syncStatus === "synced" && sale.branchKey === syncBranchKey &&
          (sale.temporaryOfflineReference ||
            sale.syncPayload && sale.syncPayload.temporaryOfflineReference) &&
          sale.temporaryReferenceSyncStatus !== "synced" &&
          !temporaryReferenceRetryIsCoolingDown(sale);
      });
      for (const sale of pending) {
        if (!navigator.onLine) break;
        try {
          if (isCompletedReferenceConflict(sale)) attemptedReferenceReconciliations.add(sale.id);
          const syncPayload = Object.assign({}, sale.syncPayload || {}, {
            clientTransactionId: sale.clientTransactionId || sale.id,
            offlineOrigin: true,
            temporaryOfflineReference: sale.temporaryOfflineReference ||
              (sale.syncPayload && sale.syncPayload.temporaryOfflineReference) ||
              offlineReferenceForClientId(sale.clientTransactionId || sale.id, sale.savedLocallyAt),
            registerId: sale.registerId || sale.syncPayload && sale.syncPayload.registerId || ""
          });
          let result;
          try {
            result = await syncHandler(syncPayload);
          } catch (error) {
            if (!isCompletedReferenceMessage(error && error.message)) throw error;
            attemptedReferenceReconciliations.add(sale.id);
            try {
              result = await syncHandler(syncPayload);
            } catch (reconciliationError) {
              if (!isCompletedReferenceMessage(reconciliationError && reconciliationError.message)) {
                throw reconciliationError;
              }
              const actionableError = new Error(
                "The transaction reference is already completed, but the server did not confirm a matching sale. Verify the transaction details with a supervisor before retrying."
              );
              actionableError.status = reconciliationError.status || error.status;
              throw actionableError;
            }
          }
          const serverSale = result && result.sale;
          assertConfirmedServerSale(sale, serverSale);
          await markSynced(database, sale, serverSale, syncPayload);
          synced += 1;
          await notifySyncProgress(database, synced, null);
        } catch (error) {
          await recordSyncFailure(database, sale, error);
          const failure = {
            saleId: sale.id,
            reference: sale.receiptNumber || sale.id,
            message: pendingSaleErrorMessage({
              lastSyncError: String(error && error.message || "Unable to synchronize the sale."),
              lastSyncErrorStatus: error && error.status
            })
          };
          failures.push(failure);
          await notifySyncProgress(database, synced, failure);
          if (!navigator.onLine || !error || !error.status) break;
        }
      }
      const referenceFailures = await persistMissingTemporaryReferences(database, syncedOfflineSales);
      const remainingSales = (await readAll(database, SALES_STORE)).filter(function (sale) {
        return sale.syncStatus === "pending_sync" && sale.branchKey === syncBranchKey;
      });
      const failuresById = new Map(failures.map(function (failure) {
        return [failure.saleId, failure];
      }));
      remainingSales.forEach(function (sale) {
        if (!failuresById.has(sale.id)) failuresById.set(sale.id, pendingSaleFailure(sale));
      });
      const pendingFailures = Array.from(failuresById.values()).map(function (failure) {
        return { reference: failure.reference, message: failure.message };
      });
      return {
        synced: synced,
        pending: remainingSales.length,
        failures: pendingFailures,
        referenceFailures: referenceFailures
      };
    }).finally(function () {
      syncInFlight = null;
    });
    return syncInFlight;
  }

  function temporaryReferenceRetryIsCoolingDown(sale) {
    const attemptedAt = Date.parse(sale.temporaryReferenceSyncAttemptedAt || "");
    return Number.isFinite(attemptedAt) && Date.now() - attemptedAt < 5 * 60 * 1000;
  }

  async function persistMissingTemporaryReferences(database, sales) {
    const failures = [];
    for (const sale of sales) {
      if (!navigator.onLine) break;
      const syncPayload = Object.assign({}, sale.syncPayload || {}, {
        clientTransactionId: sale.clientTransactionId || sale.id,
        offlineOrigin: true,
        temporaryOfflineReference: sale.temporaryOfflineReference ||
          sale.syncPayload && sale.syncPayload.temporaryOfflineReference ||
          offlineReferenceForClientId(sale.clientTransactionId || sale.id, sale.savedLocallyAt),
        registerId: sale.registerId || sale.syncPayload && sale.syncPayload.registerId || ""
      });
      try {
        const result = await syncHandler(syncPayload);
        const serverSale = result && result.sale;
        assertConfirmedServerSale(sale, serverSale);
        const savedReference = String(
          serverSale.temporaryOfflineReference || serverSale.temporary_offline_reference || ""
        );
        if (savedReference !== syncPayload.temporaryOfflineReference) {
          throw new Error("The server confirmed this sale but did not confirm its temporary offline reference.");
        }
        await markSynced(database, sale, serverSale, syncPayload);
      } catch (error) {
        await recordTemporaryReferenceSyncFailure(database, sale, error);
        failures.push({
          saleId: sale.id,
          message: String(error && error.message || "Unable to persist the temporary offline reference.")
        });
        console.error("[offline-sales] Unable to persist a synchronized sale's temporary reference.", {
          clientTransactionId: sale.clientTransactionId || sale.id,
          error: error
        });
      }
    }
    return failures;
  }

  function assertConfirmedServerSale(sale, serverSale) {
    if (!serverSale || !Number.isInteger(Number(serverSale.id)) || Number(serverSale.id) <= 0) {
      throw new Error("The server response did not confirm a transaction ID; this sale remains pending reconciliation.");
    }
    const expectedReference = String(
      sale.syncPayload && (sale.syncPayload.transactionReference || sale.syncPayload.receiptNumber) ||
      (sale.receiptNumber !== "Pending sync" ? sale.receiptNumber : "") || ""
    );
    const confirmedReference = String(serverSale.referenceNumber || serverSale.reference_number || "");
    const clientTransactionId = sale.clientTransactionId || sale.id;
    const temporaryOfflineReference = String(
      sale.temporaryOfflineReference ||
      (sale.syncPayload && sale.syncPayload.temporaryOfflineReference) ||
      offlineReferenceForClientId(clientTransactionId, sale.savedLocallyAt)
    );
    if (!confirmedReference || confirmedReference.toLowerCase() === "pending sync" ||
        confirmedReference === temporaryOfflineReference ||
        confirmedReference === "OFFLINE-" + String(clientTransactionId || "") ||
        /^OFF-\d{6}-(?:\d{3,}-)?[A-Z0-9]{7}$/i.test(confirmedReference)) {
      throw new Error("The server response did not include a transaction number; this sale remains pending reconciliation.");
    }
    const expectedClientTransactionId = String(
      sale.syncPayload && (sale.syncPayload.clientTransactionId || sale.syncPayload.client_transaction_id) ||
      sale.id || ""
    );
    const confirmedClientTransactionId = String(
      serverSale.clientTransactionId || serverSale.client_transaction_id || ""
    );
    const expectedBranchId = Number(
      sale.syncPayload && (sale.syncPayload.storeId || sale.syncPayload.store_id ||
        sale.syncPayload.branchId || sale.syncPayload.branch_id) || sale.branchId
    );
    const confirmedBranchId = Number(
      serverSale.storeId || serverSale.store_id || serverSale.branchId || serverSale.branch_id
    );
    const identityMatches = (Boolean(expectedClientTransactionId) &&
      confirmedClientTransactionId === expectedClientTransactionId) ||
      (Boolean(expectedReference) && confirmedReference === expectedReference);
    if (!identityMatches ||
        !Number.isInteger(expectedBranchId) || expectedBranchId <= 0 ||
        confirmedBranchId !== expectedBranchId) {
      throw new Error("The server response did not identify this sale by its transaction reference or client transaction ID and branch; it remains pending reconciliation.");
    }
    if (!["completed", "paid"].includes(String(serverSale.status || "").toLowerCase())) {
      throw new Error("The server response did not confirm a completed sale; it remains pending reconciliation.");
    }
    if (String(serverSale.transactionType || "").toLowerCase() !== "sale") {
      throw new Error("The server response identifies a non-sale transaction; this sale remains pending reconciliation.");
    }
  }

  async function markSynced(database, sale, serverSale, syncPayload) {
    return new Promise(function (resolve, reject) {
      let failure = null;
      const transaction = database.transaction(SALES_STORE, "readwrite");
      const store = transaction.objectStore(SALES_STORE);
      const request = store.get(sale.id);
      request.onsuccess = function () {
        if (!request.result) {
          failure = new Error("The local offline sale no longer exists; synchronization status was not updated.");
          transaction.abort();
          return;
        }
        const update = store.put(Object.assign({}, request.result, {
          syncStatus: "synced",
          receiptNumber: String(serverSale.referenceNumber || serverSale.reference_number || ""),
          clientTransactionId: sale.clientTransactionId || sale.id,
          temporaryOfflineReference: request.result.temporaryOfflineReference ||
            syncPayload.temporaryOfflineReference ||
            offlineReferenceForClientId(sale.clientTransactionId || sale.id, request.result.savedLocallyAt || sale.savedLocallyAt),
          registerId: request.result.registerId || sale.registerId || "",
          syncPayload: syncPayload,
          serverTransactionId: Number(serverSale.id),
          syncedAt: new Date().toISOString(),
          temporaryReferenceSyncStatus:
            String(serverSale.temporaryOfflineReference || serverSale.temporary_offline_reference || "") ===
              String(syncPayload.temporaryOfflineReference || "") ? "synced" : "pending",
          temporaryReferenceSyncAttemptedAt: new Date().toISOString(),
          temporaryReferenceSyncError: "",
          lastSyncError: "",
          lastSyncErrorStatus: null
        }));
        update.onerror = function () {
          failure = update.error || new Error("Unable to save the synchronized sale status.");
        };
      };
      request.onerror = function () {
        failure = request.error || new Error("Unable to load the local offline sale for synchronization.");
      };
      transaction.oncomplete = function () {
        resolve();
      };
      transaction.onabort = function () {
        reject(failure || transaction.error || new Error("Unable to mark the local sale as synchronized."));
      };
      transaction.onerror = function () {
        reject(failure || transaction.error || new Error("Unable to mark the local sale as synchronized."));
      };
    });
  }

  async function recordSyncFailure(database, sale, error) {
    const transaction = database.transaction(SALES_STORE, "readwrite");
    const store = transaction.objectStore(SALES_STORE);
    const request = store.get(sale.id);
    request.onsuccess = function () {
      if (!request.result) return;
      store.put(Object.assign({}, request.result, {
        syncStatus: "pending_sync",
        lastSyncAttemptAt: new Date().toISOString(),
        lastSyncError: String(error && error.message || "Unable to synchronize the sale."),
        lastSyncErrorStatus: Number.isInteger(Number(error && error.status)) ? Number(error.status) : null
      }));
    };
    return transactionDone(transaction, "Unable to record the synchronization error.");
  }

  async function recordTemporaryReferenceSyncFailure(database, sale, error) {
    const transaction = database.transaction(SALES_STORE, "readwrite");
    const store = transaction.objectStore(SALES_STORE);
    const request = store.get(sale.id);
    request.onsuccess = function () {
      if (!request.result) return;
      store.put(Object.assign({}, request.result, {
        temporaryReferenceSyncStatus: "pending",
        temporaryReferenceSyncAttemptedAt: new Date().toISOString(),
        temporaryReferenceSyncError: String(error && error.message ||
          "Unable to persist the temporary offline reference.")
      }));
    };
    return transactionDone(transaction, "Unable to record the temporary-reference synchronization error.");
  }

  function writeRecord(database, storeName, record) {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(record);
    return transactionDone(transaction, "Unable to save the offline catalog.");
  }

  function readRecord(database, storeName, key) {
    return new Promise(function (resolve, reject) {
      const transaction = database.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).get(key);
      request.onsuccess = function () {
        resolve(request.result || null);
      };
      request.onerror = function () {
        reject(request.error || new Error("Unable to read offline sales storage."));
      };
    });
  }

  function readAll(database, storeName) {
    return new Promise(function (resolve, reject) {
      const transaction = database.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = function () {
        resolve(request.result || []);
      };
      request.onerror = function () {
        reject(request.error || new Error("Unable to read offline sales storage."));
      };
    });
  }

  function transactionDone(transaction, message) {
    return new Promise(function (resolve, reject) {
      transaction.oncomplete = function () {
        resolve();
      };
      transaction.onabort = function () {
        reject(transaction.error || new Error(message));
      };
      transaction.onerror = function () {
        reject(transaction.error || new Error(message));
      };
    });
  }
})();
