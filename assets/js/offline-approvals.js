(function () {
  const DATABASE_NAME = "sakamoto-pos-offline-sales";
  const DATABASE_VERSION = 4;
  const CATALOG_STORE = "catalogs";
  const SALES_STORE = "sales";
  const CREDENTIAL_STORE = "offlineCredentials";
  const APPROVAL_STORE = "offlineApprovals";
  const SNAPSHOT_STORE = "shiftSnapshots";
  const HOLD_STORE = "offlineHolds";
  const PIN_ITERATIONS = 600000;
  const MAX_ATTEMPTS = 5;
  const LOCK_MS = 15 * 60 * 1000;
  const ACTION_VOID_ITEM = "Void Item";
  const ACTION_VOID_SALE = "Void Sale";
  let databasePromise = null;

  window.SakamotoOfflineApprovals = {
    cacheCredential: cacheCredential,
    synchronizeCredential: synchronizeCredential,
    listCredentialStatuses: listCredentialStatuses,
    validateCredentials: validateCredentials,
    authorizeOffline: authorizeOffline,
    bindSaleApproval: bindSaleApproval,
    releaseAuthorization: releaseAuthorization,
    syncPending: syncPending,
    resolveAuthorizationId: resolveAuthorizationId,
    saveShiftSummarySnapshot: saveShiftSummarySnapshot,
    getShiftSummarySnapshot: getShiftSummarySnapshot,
    listConflicts: listConflicts,
    listPending: listPending
  };

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("Offline approvals require browser storage that supports IndexedDB."));
        return;
      }

      const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = function () {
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
        reject(request.error || new Error("Unable to open offline approval storage."));
      };
      request.onblocked = function () {
        databasePromise = null;
        reject(new Error("Offline approval storage is blocked by another open POS tab."));
      };
    });
    return databasePromise;
  }

  async function cacheCredential(serverCredential, pin, username) {
    const record = serverCredential || {};
    const normalizedPin = normalizePin(pin);
    if (!/^\d{4,6}$/.test(normalizedPin) || !record.credential || !record.proofKey || !record.credentialId ||
        !Number(record.approverId) || !Number(record.cashierId) || !Number(record.branchId) ||
        !/^[0-9a-f]{64}$/i.test(String(record.pinFingerprint || "")) ||
        !validRegisterId(record.registerId) || !Array.isArray(record.actions) ||
        !["manager", "owner"].includes(String(record.role || "").toLowerCase()) ||
        !Number.isFinite(Date.parse(record.expiresAt)) || Date.parse(record.expiresAt) <= Date.now() ||
        record.actions.some(function (action) {
          return action !== "Apply Restricted Discount" && action !== "View Shift Summary" &&
            action !== ACTION_VOID_ITEM && action !== ACTION_VOID_SALE;
        })) {
      throw new Error("The server did not return a complete offline approval credential.");
    }
    if (!window.crypto || !window.crypto.subtle || !window.crypto.getRandomValues) {
      throw new Error("This browser cannot securely prepare offline PIN verification.");
    }
    const salt = randomBytes(16);
    const material = await derivePinMaterial(normalizedPin, salt);
    const iv = randomBytes(12);
    const encryptedCredential = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      material.key,
      new TextEncoder().encode(JSON.stringify({
        credential: record.credential,
        proofKey: record.proofKey
      }))
    );
    const scopeKey = makeScopeKeyByUsername(username, record.cashierId, record.branchId, record.registerId);
    const credential = {
      scopeKey: scopeKey,
      credentialCipher: bytesToBase64(new Uint8Array(encryptedCredential)),
      credentialIv: bytesToBase64(iv),
      credentialId: record.credentialId,
      approverId: Number(record.approverId),
      role: record.role,
      cashierId: Number(record.cashierId),
      branchId: Number(record.branchId),
      registerId: record.registerId,
      username: String(username || "").trim().toLowerCase(),
      actions: record.actions.slice(),
      actionExpiresAt: record.actionExpiresAt && typeof record.actionExpiresAt === "object"
        ? Object.assign({}, record.actionExpiresAt)
        : {},
      pinFingerprint: record.pinFingerprint,
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
      salt: bytesToHex(salt),
      verifier: material.verifier,
      failedAttempts: 0,
      lockedUntil: 0
    };
    const database = await openDatabase();
    await put(database, CREDENTIAL_STORE, credential);
    return credential;
  }

  async function synchronizeCredential(options) {
    const request = options || {};
    if (!navigator.onLine) throw new Error("Offline authorization credentials can only synchronize while online.");
    if (!window.SakamotoApi || typeof window.SakamotoApi.issueOfflineApprovalCredential !== "function") {
      throw new Error("Offline authorization credential service is unavailable.");
    }
    const credential = await window.SakamotoApi.issueOfflineApprovalCredential({
      username: request.username,
      pin: request.pin,
      registerId: request.registerId
    });
    return cacheCredential(credential, request.pin, request.username);
  }

  async function authorizeOffline(options) {
    const request = options || {};
    const actionType = String(request.actionType || "");
    const username = String(request.username || "").trim().toLowerCase();
    const pin = normalizePin(request.pin);
    const cashierId = Number(request.cashierId);
    const branchId = Number(request.branchId);
    const registerId = String(request.registerId || "");
    const reason = String(request.reason || "").trim();
    if (!/^\d{4,6}$/.test(pin) || !username || !cashierId || !branchId || !validRegisterId(registerId)) {
      throw new Error("A valid Manager/Owner username, PIN, cashier, branch, and register are required.");
    }
    if (actionType !== "Apply Restricted Discount" && actionType !== "View Shift Summary" &&
        actionType !== ACTION_VOID_ITEM && actionType !== ACTION_VOID_SALE) {
      throw new Error("This action is not permitted for offline approval.");
    }
    if ((actionType === "Apply Restricted Discount" || actionType === ACTION_VOID_ITEM ||
        actionType === ACTION_VOID_SALE) && !reason) {
      throw new Error("A reason is required for this offline approval.");
    }
    const scopeKey = makeScopeKeyByUsername(username, cashierId, branchId, registerId);
    const database = await openDatabase();
    const credential = await get(database, CREDENTIAL_STORE, scopeKey);
    const actionExpiry = credential && credential.actionExpiresAt &&
      Number.isFinite(Date.parse(credential.actionExpiresAt[actionType]))
      ? Date.parse(credential.actionExpiresAt[actionType])
      : Date.parse(credential && credential.expiresAt);
    if (!credential || !credential.credentialCipher || !Number.isFinite(actionExpiry) ||
        actionExpiry <= Date.now() ||
        !credential.actions.includes(actionType)) {
      throw new Error("No saved offline credential is available for this Manager/Owner, branch, register, and action. Reconnect and complete any normal Manager/Owner approval online; offline access synchronizes automatically.");
    }
    if (Number(credential.cashierId) !== cashierId || Number(credential.branchId) !== branchId ||
        credential.registerId !== registerId) {
      throw new Error("Offline credential does not match the active cashier branch and register.");
    }
    if (Number(credential.lockedUntil || 0) > Date.now()) {
      throw new Error("This Manager/Owner PIN is temporarily locked on this register. Try again later.");
    }

    const material = await derivePinMaterial(pin, hexToBytes(credential.salt));
    const valid = constantTimeEqual(material.verifier, credential.verifier);
    if (!valid) {
      const failedAttempts = Number(credential.failedAttempts || 0) + 1;
      credential.failedAttempts = failedAttempts;
      credential.lockedUntil = failedAttempts >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0;
      await put(database, CREDENTIAL_STORE, credential);
      throw new Error(failedAttempts >= MAX_ATTEMPTS
        ? "Too many incorrect PIN attempts. This Manager/Owner PIN is locked on this register for 15 minutes."
        : "Incorrect Manager/Owner PIN.");
    }

    credential.failedAttempts = 0;
    credential.lockedUntil = 0;
    await put(database, CREDENTIAL_STORE, credential);
    const decrypted = JSON.parse(await decryptCredential(credential, material.key));
    const approvalId = createUuid();
    const reference = String(request.reference || "");
    if (!reference) throw new Error("An action reference is required for offline approval.");
    const localTimestamp = new Date().toISOString();
    const approval = {
      approvalId: approvalId,
      credential: decrypted.credential,
      proof: await createApprovalProof(decrypted.proofKey, {
        approvalId: approvalId,
        approverId: credential.approverId,
        cashierId: cashierId,
        branchId: branchId,
        registerId: registerId,
        actionType: actionType,
        reference: reference,
        localTimestamp: localTimestamp,
        reason: reason
      }),
      credentialId: credential.credentialId,
      approverId: credential.approverId,
      cashierId: cashierId,
      branchId: branchId,
      registerId: registerId,
      actionType: actionType,
      reason: reason,
      reference: reference,
      localTimestamp: localTimestamp,
      syncStatus: actionType === "Apply Restricted Discount" ? "waiting_for_sale" : "pending",
      serverAuthorizationId: null,
      syncError: null,
      scopeKey: credential.scopeKey
    };
    await put(database, APPROVAL_STORE, approval);
    return {
      id: approvalId,
      approvedById: credential.approverId,
      approvedBy: username,
      approvedRole: credential.role,
      offline: true,
      syncStatus: approval.syncStatus
    };
  }

  async function listCredentialStatuses(context) {
    const user = context || {};
    const database = await openDatabase();
    const credentials = (await getAll(database, CREDENTIAL_STORE)).filter(function (credential) {
      return Number(credential.cashierId) === Number(user.cashierId) &&
        Number(credential.branchId) === Number(user.branchId) &&
        credential.registerId === user.registerId;
    });
    return credentials.map(function (credential) {
      const voidItemExpiresAt = actionExpiry(credential, ACTION_VOID_ITEM);
      const voidSaleExpiresAt = actionExpiry(credential, ACTION_VOID_SALE);
      return {
        username: credential.username,
        role: credential.role,
        voidItemReady: credential.actions.includes(ACTION_VOID_ITEM) && voidItemExpiresAt > Date.now(),
        voidItemExpiresAt: Number.isFinite(voidItemExpiresAt) ? new Date(voidItemExpiresAt).toISOString() : null,
        voidSaleReady: credential.actions.includes(ACTION_VOID_SALE) && voidSaleExpiresAt > Date.now(),
        voidSaleExpiresAt: Number.isFinite(voidSaleExpiresAt) ? new Date(voidSaleExpiresAt).toISOString() : null
      };
    });
  }

  async function validateCredentials(context) {
    if (!navigator.onLine) return { validated: 0, invalidated: 0 };
    if (!window.SakamotoApi || typeof window.SakamotoApi.validateOfflineApprovalCredentials !== "function") {
      throw new Error("Offline credential validation service is unavailable.");
    }
    const user = context || {};
    const database = await openDatabase();
    const credentials = (await getAll(database, CREDENTIAL_STORE)).filter(function (credential) {
      return Number(credential.cashierId) === Number(user.cashierId) &&
        Number(credential.branchId) === Number(user.branchId) &&
        credential.registerId === user.registerId;
    });
    if (!credentials.length) return { validated: 0, invalidated: 0 };
    const response = await window.SakamotoApi.validateOfflineApprovalCredentials(credentials.map(function (credential) {
      return {
        credentialId: credential.credentialId,
        approverId: credential.approverId,
        cashierId: credential.cashierId,
        branchId: credential.branchId,
        registerId: credential.registerId,
        pinFingerprint: credential.pinFingerprint,
        actions: credential.actions,
        actionExpiresAt: credential.actionExpiresAt,
        expiresAt: credential.expiresAt
      };
    }));
    const results = new Map((response && response.results || []).map(function (result) {
      return [result.credentialId, result];
    }));
    let invalidated = 0;
    for (const credential of credentials) {
      const result = results.get(credential.credentialId);
      if (!result || result.valid !== true) {
        await removeCredential(database, credential);
        invalidated += 1;
        continue;
      }
      credential.actions = result.actions;
      await put(database, CREDENTIAL_STORE, credential);
    }
    return { validated: credentials.length - invalidated, invalidated: invalidated };
  }

  async function bindSaleApproval(approvalId, clientTransactionId) {
    const id = String(approvalId || "");
    const saleId = String(clientTransactionId || "");
    if (!/^[0-9a-f-]{36}$/i.test(saleId)) throw new Error("A valid offline sale identity is required for discount approval.");
    const database = await openDatabase();
    const approval = await get(database, APPROVAL_STORE, id);
    if (!approval || approval.actionType !== "Apply Restricted Discount" ||
        !["waiting_for_sale", "pending"].includes(approval.syncStatus)) {
      throw new Error("The offline discount approval is unavailable or already attached to another sale.");
    }
    if (approval.reference !== saleId) {
      throw new Error("The offline discount approval is already attached to a different sale.");
    }
    approval.syncStatus = "pending";
    await put(database, APPROVAL_STORE, approval);
  }

  async function releaseAuthorization(approvalId) {
    const database = await openDatabase();
    const approval = await get(database, APPROVAL_STORE, String(approvalId || ""));
    if (!approval || approval.actionType !== "Apply Restricted Discount" ||
        approval.syncStatus !== "waiting_for_sale") return;
    approval.reference = "unused:" + approval.approvalId;
    approval.syncStatus = "pending";
    await put(database, APPROVAL_STORE, approval);
  }

  async function syncPending(context) {
    if (!navigator.onLine) return { synced: 0, pending: 0, conflicts: [] };
    const database = await openDatabase();
    const approvals = await getAll(database, APPROVAL_STORE);
    const pending = approvals.filter(function (approval) {
      return approval.syncStatus === "pending" &&
        (!context || Number(approval.cashierId) === Number(context.cashierId) &&
          Number(approval.branchId) === Number(context.branchId) &&
          approval.registerId === context.registerId);
    });
    if (!pending.length) return { synced: 0, pending: 0, conflicts: await listConflicts() };
    if (!window.SakamotoApi || typeof window.SakamotoApi.syncOfflineApprovals !== "function") {
      throw new Error("Offline approval synchronization service is unavailable.");
    }
    const response = await window.SakamotoApi.syncOfflineApprovals(pending);
    const results = new Map((response && response.results || []).map(function (result) {
      return [result.approvalId, result];
    }));
    let synced = 0;
    for (const approval of pending) {
      const result = results.get(approval.approvalId);
      if (!result) {
        approval.syncError = "The server did not return a result for this approval.";
        await put(database, APPROVAL_STORE, approval);
        continue;
      }
      if (result.status === "synced" && Number(result.authorizationId) > 0) {
        approval.syncStatus = "synced";
        approval.serverAuthorizationId = Number(result.authorizationId);
        approval.syncError = null;
        synced += 1;
      } else {
        approval.syncStatus = "conflict";
        approval.syncError = String(result.message || "The server rejected this offline approval.");
      }
      await put(database, APPROVAL_STORE, approval);
    }
    return {
      synced: synced,
      pending: (await getAll(database, APPROVAL_STORE)).filter(function (approval) {
        return approval.syncStatus === "pending";
      }).length,
      conflicts: await listConflicts()
    };
  }

  async function resolveAuthorizationId(identifier) {
    const database = await openDatabase();
    const approval = await get(database, APPROVAL_STORE, identifier);
    if (!approval || approval.syncStatus !== "synced" || !Number(approval.serverAuthorizationId)) {
      throw new Error("The offline discount approval has not been validated by the server. This sale remains pending review.");
    }
    return Number(approval.serverAuthorizationId);
  }

  async function saveShiftSummarySnapshot(context, report, username) {
    const database = await openDatabase();
    const user = context || {};
    const credential = username
      ? await get(database, CREDENTIAL_STORE, makeScopeKeyByUsername(username, user.cashierId, user.branchId, user.registerId))
      : await findCredential(database, user);
    if (!credential || !credential.actions.includes("View Shift Summary") || Date.parse(credential.expiresAt) <= Date.now()) {
      throw new Error("Shift summary cannot be cached without an active branch-scoped Shift Summary credential.");
    }
    const key = makeSnapshotKey(credential.cashierId, credential.branchId, credential.registerId);
    await put(database, SNAPSHOT_STORE, {
      key: key,
      cashierId: credential.cashierId,
      branchId: credential.branchId,
      registerId: credential.registerId,
      credentialId: credential.credentialId,
      cachedAt: new Date().toISOString(),
      expiresAt: credential.expiresAt,
      report: report
    });
  }

  async function getShiftSummarySnapshot(context) {
    const database = await openDatabase();
    const user = context || {};
    const key = makeSnapshotKey(user.cashierId, user.branchId, user.registerId);
    const snapshot = await get(database, SNAPSHOT_STORE, key);
    if (!snapshot || Date.parse(snapshot.expiresAt) <= Date.now()) return null;
    if (Number(snapshot.cashierId) !== Number(user.cashierId) ||
        Number(snapshot.branchId) !== Number(user.branchId) ||
        snapshot.registerId !== user.registerId) return null;
    return snapshot;
  }

  async function listConflicts() {
    const database = await openDatabase();
    return (await getAll(database, APPROVAL_STORE)).filter(function (approval) {
      return approval.syncStatus === "conflict";
    }).map(function (approval) {
      return {
        approvalId: approval.approvalId,
        branchId: approval.branchId,
        actionType: approval.actionType,
        reference: approval.reference,
        localTimestamp: approval.localTimestamp,
        syncError: approval.syncError
      };
    });
  }

  async function listPending() {
    const database = await openDatabase();
    return (await getAll(database, APPROVAL_STORE)).filter(function (approval) {
      return approval.syncStatus === "pending" || approval.syncStatus === "waiting_for_sale";
    }).map(function (approval) {
      return {
        approvalId: approval.approvalId,
        cashierId: approval.cashierId,
        branchId: approval.branchId,
        registerId: approval.registerId,
        actionType: approval.actionType,
        reference: approval.reference,
        localTimestamp: approval.localTimestamp,
        syncStatus: approval.syncStatus
      };
    });
  }

  async function findCredential(database, context) {
    const all = await getAll(database, CREDENTIAL_STORE);
    return all.find(function (credential) {
      return Number(credential.cashierId) === Number(context.cashierId) &&
        Number(credential.branchId) === Number(context.branchId) &&
        credential.registerId === context.registerId &&
        Date.parse(credential.expiresAt) > Date.now();
    }) || null;
  }

  function derivePinMaterial(pin, salt) {
    const encoder = new TextEncoder();
    return window.crypto.subtle.importKey(
      "raw",
      encoder.encode(pin),
      "PBKDF2",
      false,
      ["deriveBits"]
    ).then(function (key) {
      return window.crypto.subtle.deriveBits({
        name: "PBKDF2",
        salt: salt,
        iterations: PIN_ITERATIONS,
        hash: "SHA-256"
      }, key, 512);
    }).then(function (bits) {
      const material = new Uint8Array(bits);
      return Promise.all([
        window.crypto.subtle.importKey("raw", material.slice(0, 32), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]),
        Promise.resolve(bytesToHex(material.slice(32)))
      ]).then(function (result) {
        return { key: result[0], verifier: result[1] };
      });
    });
  }

  function decryptCredential(credential, key) {
    return window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(credential.credentialIv) },
      key,
      base64ToBytes(credential.credentialCipher)
    ).then(function (plaintext) {
      return new TextDecoder().decode(plaintext);
    });
  }

  function createApprovalProof(proofKey, record) {
    const fields = [
      String(record.approvalId),
      Number(record.approverId),
      Number(record.cashierId),
      Number(record.branchId),
      String(record.registerId),
      String(record.actionType),
      String(record.reference),
      String(record.localTimestamp)
    ];
    if (String(record.reason || "").trim()) fields.push(String(record.reason).trim());
    const payload = JSON.stringify(fields);
    return window.crypto.subtle.importKey(
      "raw",
      base64ToBytes(proofKey),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    ).then(function (key) {
      return window.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
    }).then(function (signature) {
      return bytesToBase64(new Uint8Array(signature))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
    });
  }

  function makeScopeKeyByUsername(username, cashierId, branchId, registerId) {
    return [String(username).toLowerCase(), Number(cashierId), Number(branchId), String(registerId)].join(":");
  }

  function actionExpiry(credential, actionType) {
    const value = credential && credential.actionExpiresAt &&
      credential.actionExpiresAt[actionType];
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    return Date.parse(credential && credential.expiresAt);
  }

  function makeSnapshotKey(cashierId, branchId, registerId) {
    return [Number(cashierId), Number(branchId), String(registerId)].join(":");
  }

  function normalizePin(pin) {
    return String(pin || "").replace(/\D/g, "").slice(0, 6);
  }

  function validRegisterId(registerId) {
    return /^[A-Za-z0-9_-]{16,64}$/.test(String(registerId || ""));
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    window.crypto.getRandomValues(bytes);
    return bytes;
  }

  function bytesToHex(bytes) {
    return Array.from(bytes).map(function (value) {
      return value.toString(16).padStart(2, "0");
    }).join("");
  }

  function bytesToBase64(bytes) {
    let binary = "";
    bytes.forEach(function (value) { binary += String.fromCharCode(value); });
    return window.btoa(binary);
  }

  function base64ToBytes(value) {
    const encoded = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = encoded + "=".repeat((4 - encoded.length % 4) % 4);
    const binary = window.atob(padded);
    return Uint8Array.from(binary, function (character) { return character.charCodeAt(0); });
  }

  function hexToBytes(value) {
    const text = String(value || "");
    if (!/^(?:[0-9a-f]{2})+$/i.test(text)) throw new Error("Branchd offline PIN verifier is invalid.");
    return new Uint8Array(text.match(/.{2}/g).map(function (part) {
      return parseInt(part, 16);
    }));
  }

  function constantTimeEqual(left, right) {
    const first = String(left || "");
    const second = String(right || "");
    let difference = first.length ^ second.length;
    const length = Math.max(first.length, second.length);
    for (let index = 0; index < length; index += 1) {
      difference |= (first.charCodeAt(index) || 0) ^ (second.charCodeAt(index) || 0);
    }
    return difference === 0;
  }

  function createUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    const bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytesToHex(bytes);
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" +
      hex.slice(16, 20) + "-" + hex.slice(20);
  }

  function get(database, storeName, key) {
    return requestPromise(database, storeName, "readonly", function (store) {
      return store.get(key);
    });
  }

  function getAll(database, storeName) {
    return requestPromise(database, storeName, "readonly", function (store) {
      return store.getAll();
    });
  }

  function put(database, storeName, value) {
    return requestPromise(database, storeName, "readwrite", function (store) {
      return store.put(value);
    });
  }

  async function removeCredential(database, credential) {
    await requestPromise(database, CREDENTIAL_STORE, "readwrite", function (store) {
      return store.delete(credential.scopeKey);
    });
    const snapshots = await getAll(database, SNAPSHOT_STORE);
    for (const snapshot of snapshots) {
      if (snapshot.credentialId === credential.credentialId) {
        await requestPromise(database, SNAPSHOT_STORE, "readwrite", function (store) {
          return store.delete(snapshot.key);
        });
      }
    }
  }

  function requestPromise(database, storeName, mode, makeRequest) {
    return new Promise(function (resolve, reject) {
      const transaction = database.transaction([storeName], mode);
      const request = makeRequest(transaction.objectStore(storeName));
      let result;
      request.onsuccess = function () { result = request.result; };
      request.onerror = function () { reject(request.error || new Error("Offline approval storage request failed.")); };
      transaction.oncomplete = function () { resolve(result); };
      transaction.onabort = function () { reject(transaction.error || new Error("Offline approval storage transaction failed.")); };
      transaction.onerror = function () { reject(transaction.error || new Error("Offline approval storage transaction failed.")); };
    });
  }
})();
