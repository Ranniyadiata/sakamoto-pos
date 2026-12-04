const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { webcrypto } = require("node:crypto");
const env = require("../backend/config/env");
const pool = require("../backend/config/database");
const schemaService = require("../backend/services/databaseSchemaService");
const authorizationService = require("../backend/services/authorizationService");
const securitySettingsService = require("../backend/services/storeSecuritySettingsService");

schemaService.ensureEmployeeTables = async function () {};
schemaService.ensureCashierTransactionTables = async function () {};
authorizationService.approverCanAccessStore = async function (approver, storeId) {
  return Number(storeId) === 3 &&
    (Number(approver.available_all_stores) === 1 ||
      String(approver.store_ids || "").split(",").includes(String(storeId)));
};
securitySettingsService.isSecurityActionRequired = async function () { return true; };

const offlineApprovalService = require("../backend/services/offlineApprovalService");

const root = path.join(__dirname, "..");
const registerId = "register-identity-0001";
const cashierId = 7;
const branchId = 3;

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function createStorage() {
  const names = ["catalogs", "sales", "offlineCredentials", "offlineApprovals", "shiftSnapshots"];
  const records = new Map(names.map((name) => [name, new Map()]));
  const database = {
    objectStoreNames: { contains: (name) => records.has(name) },
    transaction(storeNames) {
      const transaction = { oncomplete: null, onabort: null, onerror: null };
      transaction.objectStore = (name) => {
        const values = records.get(name);
        const keyPath = name === "catalogs" || name === "shiftSnapshots"
          ? "key"
          : name === "offlineCredentials" ? "scopeKey" : name === "offlineApprovals" ? "approvalId" : "id";
        return {
          get(key) { return enqueue(transaction, () => clone(values.get(key))); },
          getAll() { return enqueue(transaction, () => Array.from(values.values()).map(clone)); },
          put(record) {
            return enqueue(transaction, () => {
              values.set(record[keyPath], clone(record));
              return record[keyPath];
            });
          },
          delete(key) {
            return enqueue(transaction, () => values.delete(key));
          }
        };
      };
      return transaction;
    },
    close() {}
  };
  return { database, records };
}

function enqueue(transaction, operation) {
  const request = {};
  setTimeout(() => {
    try {
      request.result = operation();
      if (request.onsuccess) request.onsuccess();
      setTimeout(() => {
        if (transaction.oncomplete) transaction.oncomplete();
      }, 0);
    } catch (error) {
      request.error = error;
      if (request.onerror) request.onerror();
      if (transaction.onabort) transaction.onabort();
    }
  }, 0);
  return request;
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function loadApprovals(storage, online) {
  const databaseStorage = storage || createStorage();
  const window = {
    indexedDB: {
      open() {
        const request = {};
        setTimeout(() => {
          request.result = databaseStorage.database;
          if (request.onsuccess) request.onsuccess();
        }, 0);
        return request;
      }
    },
    crypto: webcrypto,
    btoa,
    atob,
    addEventListener() {},
    setInterval() {},
    SakamotoApi: null
  };
  const navigator = { onLine: online !== false };
  vm.runInNewContext(read("assets/js/offline-approvals.js"), {
    window,
    navigator,
    TextEncoder,
    TextDecoder,
    setTimeout,
    console
  });
  return { api: window.SakamotoOfflineApprovals, window, navigator, storage: databaseStorage };
}

function signedCredential(overrides) {
  const credentialId = "5fdc8710-1769-4df4-97af-4b2e8b8a2401";
  const claims = Object.assign({
    credentialId,
    approverId: 51,
    role: "manager",
    cashierId,
    branchId,
    registerId,
    actions: ["Apply Restricted Discount", "View Shift Summary", "Void Item", "Void Sale"],
    actionExpiresAt: {
      "Void Item": new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      "Void Sale": new Date(Date.now() + 30 * 60 * 1000).toISOString()
    },
    issuedAt: Date.now() - 1000,
    expiresAt: Date.now() + 60 * 60 * 1000,
    pinFingerprint: "f".repeat(64)
  }, overrides || {});
  const token = offlineApprovalService.__test.signClaims(claims);
  return {
    credential: token,
    proofKey: offlineApprovalService.__test.deriveProofKey(credentialId).toString("base64url"),
    credentialId,
    approverId: claims.approverId,
    role: claims.role,
    cashierId: claims.cashierId,
    branchId: claims.branchId,
    registerId: claims.registerId,
    actions: claims.actions,
    actionExpiresAt: claims.actionExpiresAt,
    pinFingerprint: claims.pinFingerprint,
    issuedAt: new Date(claims.issuedAt).toISOString(),
    expiresAt: new Date(claims.expiresAt).toISOString()
  };
}

test("offline PIN approval persists no PIN and creates a verifiable, action-scoped approval proof", async function () {
  const previousSecret = env.offlineApproval.signingSecret;
  env.offlineApproval.signingSecret = "unit-test-offline-approval-secret-32chars";
  try {
    const storage = createStorage();
    const { api } = loadApprovals(storage, false);
    await api.cacheCredential(signedCredential(), "2468", "manager-a");
    const credential = Array.from(storage.records.get("offlineCredentials").values())[0];
    assert.doesNotMatch(JSON.stringify(credential), /2468/);
    assert.equal(Object.prototype.hasOwnProperty.call(credential, "credential"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(credential, "proofKey"), false);

    await assert.rejects(api.authorizeOffline({
      actionType: "Apply Restricted Discount",
      username: "manager-a",
      pin: "1357",
      cashierId,
      branchId,
      registerId,
      reason: "Promotional exception",
      reference: "sakamotoCashierDraft:cashier:3"
    }), /Incorrect Manager\/Owner PIN/);

    await assert.rejects(api.authorizeOffline({
      actionType: "Apply Restricted Discount",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reference: "6b910011-9dd4-4f6c-9de1-572b1a87d099"
    }), /reason is required/);

    const approval = await api.authorizeOffline({
      actionType: "Apply Restricted Discount",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Promotional exception",
      reference: "6b910011-9dd4-4f6c-9de1-572b1a87d099"
    });
    const record = storage.records.get("offlineApprovals").get(approval.id);
    const claims = offlineApprovalService.__test.verifyCredential(record.credential);
    assert.equal(offlineApprovalService.__test.verifyApprovalProof(record, claims), true);
    assert.equal(record.syncStatus, "waiting_for_sale");
    assert.equal(record.reason, "Promotional exception");
    assert.equal(Object.prototype.hasOwnProperty.call(record, "pin"), false);
    assert.equal((await api.listPending()).length, 1);
    await api.bindSaleApproval(approval.id, record.reference);
    assert.equal(record.syncStatus, "waiting_for_sale");
    const boundRecord = storage.records.get("offlineApprovals").get(approval.id);
    assert.equal(boundRecord.syncStatus, "pending");
    assert.equal(offlineApprovalService.__test.verifyApprovalProof(boundRecord, claims), true);
    await assert.rejects(api.bindSaleApproval(approval.id, "88ef24d1-2075-4d14-8e0a-7a66a7d4def0"), /different sale/);

    const modified = Object.assign({}, record, { reference: "another-sale" });
    assert.equal(offlineApprovalService.__test.verifyApprovalProof(modified, claims), false);
    const modifiedReason = Object.assign({}, record, { reason: "Changed reason" });
    assert.equal(offlineApprovalService.__test.verifyApprovalProof(modifiedReason, claims), false);
    await assert.rejects(api.authorizeOffline({
      actionType: "Void Sale",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reference: "void-sale:pending-1"
    }), /reason is required/);
    const voidApproval = await api.authorizeOffline({
      actionType: "Void Sale",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Wrong item scanned",
      reference: "void-sale:pending-1"
    });
    const voidRecord = storage.records.get("offlineApprovals").get(voidApproval.id);
    assert.equal(voidRecord.syncStatus, "pending");
    assert.equal(voidRecord.actionType, "Void Sale");
    assert.equal(offlineApprovalService.__test.verifyApprovalProof(voidRecord, claims), true);

    const cachedCredential = storage.records.get("offlineCredentials").get("manager-a:7:3:" + registerId);
    cachedCredential.actionExpiresAt["Void Item"] = new Date(Date.now() - 1000).toISOString();
    storage.records.get("offlineCredentials").set(cachedCredential.scopeKey, cachedCredential);
    await assert.rejects(api.authorizeOffline({
      actionType: "Void Item",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Wrong item scanned",
      reference: "void-item:pending-2"
    }), /No saved offline credential/);
    await assert.rejects(api.authorizeOffline({
      actionType: "Refund",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reference: "receipt:1001"
    }));
  } finally {
    env.offlineApproval.signingSecret = previousSecret;
  }
});

test("offline PIN attempts are limited per cached identity without locking another branch", async function () {
  const storage = createStorage();
  const { api } = loadApprovals(storage, false);
  await api.cacheCredential(signedCredential(), "2468", "manager-a");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await assert.rejects(api.authorizeOffline({
      actionType: "View Shift Summary",
      username: "manager-a",
      pin: "9999",
      cashierId,
      branchId,
      registerId,
      reference: "shift:7:3:2026-10-26"
    }));
  }
  await assert.rejects(api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId,
    reference: "shift:7:3:2026-10-26"
  }), /temporarily locked/);
  await assert.rejects(api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId: 8,
    registerId,
    reference: "shift:7:8:2026-10-26"
  }), /No saved offline credential/);
});

test("offline credentials expire, remain branch/register scoped, and survive a reload", async function () {
  const storage = createStorage();
  const firstPage = loadApprovals(storage, false);
  await firstPage.api.cacheCredential(signedCredential(), "2468", "manager-a");
  const refreshedPage = loadApprovals(storage, false);

  const approval = await refreshedPage.api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId,
    reference: "shift:7:3:2026-10-26"
  });
  assert.equal(storage.records.get("offlineApprovals").get(approval.id).syncStatus, "pending");
  await assert.rejects(refreshedPage.api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId: "other-register-identity-0001",
    reference: "shift:7:3:2026-10-26"
  }), /No saved offline credential/);

  const credential = Array.from(storage.records.get("offlineCredentials").values())[0];
  credential.expiresAt = new Date(Date.now() - 1000).toISOString();
  storage.records.get("offlineCredentials").set(credential.scopeKey, credential);
  await assert.rejects(refreshedPage.api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId,
    reference: "shift:7:3:2026-10-26"
  }), /No saved offline credential/);
});

test("approval synchronization is durable, idempotent locally, and preserves server conflicts", async function () {
  const storage = createStorage();
  const { api, window } = loadApprovals(storage, true);
  await api.cacheCredential(signedCredential(), "2468", "manager-a");
  const approval = await api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId,
    reference: "shift:7:3:2026-10-26"
  });

  let syncCalls = 0;
  window.SakamotoApi = {
    async syncOfflineApprovals(records) {
      syncCalls += 1;
      return {
        results: records.map((record) => ({
          approvalId: record.approvalId,
          status: "synced",
          authorizationId: 901
        }))
      };
    }
  };
  const first = await api.syncPending({ cashierId, branchId, registerId });
  const second = await api.syncPending({ cashierId, branchId, registerId });
  assert.equal(first.synced, 1);
  assert.equal(second.synced, 0);
  assert.equal(syncCalls, 1);
  assert.equal(await api.resolveAuthorizationId(approval.id), 901);

  const secondApproval = await api.authorizeOffline({
    actionType: "View Shift Summary",
    username: "manager-a",
    pin: "2468",
    cashierId,
    branchId,
    registerId,
    reference: "shift:7:3:2026-10-26"
  });
  window.SakamotoApi.syncOfflineApprovals = async (records) => ({
    results: records.map((record) => ({
      approvalId: record.approvalId,
      status: "rejected",
      message: "Manager PIN changed before synchronization."
    }))
  });
  const conflict = await api.syncPending({ cashierId, branchId, registerId });
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.conflicts[0].approvalId, secondApproval.id);
  assert.match(conflict.conflicts[0].syncError, /PIN changed/);
});

test("server rejects changed PINs and cross-branch credentials, and synchronizes approvals idempotently", async function () {
  const previousSecret = env.offlineApproval.signingSecret;
  const originalExecute = pool.execute;
  const pinHash = "test-bcrypt-pin-hash";
  const approver = {
    id: 51,
    authorization_pin_hash: pinHash,
    authorization_pin_must_change: 0,
    is_active: 1,
    is_activated: 1,
    available_all_stores: 0,
    role: "manager",
    store_ids: "3"
  };
  const authorizations = new Map();
  env.offlineApproval.signingSecret = "unit-test-offline-approval-secret-32chars";
  pool.execute = async function (sql, parameters) {
    if (sql.includes("FROM users JOIN roles")) return [[Object.assign({}, approver)]];
    if (sql.includes("WHERE offline_approval_id = ?")) {
      const existing = authorizations.get(parameters[0]);
      return [existing ? [Object.assign({}, existing)] : []];
    }
    if (sql.includes("INSERT INTO pos_authorization_audit_logs")) {
      assert.doesNotMatch(sql, /requested_by_role/);
      const record = {
        id: 901,
        action_type: parameters[0],
        approved_by: parameters[10],
        requested_by: parameters[2],
        store_id: parameters[4],
        reason: parameters[5],
        transaction_reference: parameters[7]
      };
      authorizations.set(parameters[8], record);
      return [{ affectedRows: 1, insertId: record.id }];
    }
    throw new Error("Unexpected test database query: " + sql);
  };

  try {
    const pinFingerprint = crypto.createHash("sha256").update(pinHash).digest("hex");
    const credential = signedCredential({ pinFingerprint });
    const credentialResult = await offlineApprovalService.validateOfflineCredentials({
      credentials: [{
        credentialId: credential.credentialId,
        approverId: credential.approverId,
        cashierId: credential.cashierId,
        branchId: credential.branchId,
        registerId: credential.registerId,
        pinFingerprint: credential.pinFingerprint,
        actions: credential.actions,
        actionExpiresAt: credential.actionExpiresAt,
        expiresAt: credential.expiresAt
      }]
    }, { id: cashierId, role: "cashier", activeBranchId: branchId });
    assert.equal(credentialResult.results[0].valid, true);
    assert.ok(credentialResult.results[0].actions.includes("Void Sale"));

    const expiredVoidCredential = signedCredential({
      pinFingerprint,
      actionExpiresAt: {
        "Void Item": new Date(Date.now() - 1000).toISOString(),
        "Void Sale": new Date(Date.now() - 1000).toISOString()
      }
    });
    const expiredVoidValidation = await offlineApprovalService.validateOfflineCredentials({
      credentials: [{
        credentialId: expiredVoidCredential.credentialId,
        approverId: expiredVoidCredential.approverId,
        cashierId: expiredVoidCredential.cashierId,
        branchId: expiredVoidCredential.branchId,
        registerId: expiredVoidCredential.registerId,
        pinFingerprint: expiredVoidCredential.pinFingerprint,
        actions: expiredVoidCredential.actions,
        actionExpiresAt: expiredVoidCredential.actionExpiresAt,
        expiresAt: expiredVoidCredential.expiresAt
      }]
    }, { id: cashierId, role: "cashier", activeBranchId: branchId });
    assert.equal(expiredVoidValidation.results[0].valid, true);
    assert.equal(expiredVoidValidation.results[0].actions.includes("Void Sale"), false);
    assert.equal(expiredVoidValidation.results[0].actions.includes("Void Item"), false);

    const wrongBranchValidation = await offlineApprovalService.validateOfflineCredentials({
      credentials: [{
        credentialId: credential.credentialId,
        approverId: credential.approverId,
        cashierId: credential.cashierId,
        branchId: credential.branchId,
        registerId: credential.registerId,
        pinFingerprint: credential.pinFingerprint,
        actions: credential.actions,
        expiresAt: credential.expiresAt
      }]
    }, { id: cashierId, role: "cashier", activeBranchId: 8 });
    assert.equal(wrongBranchValidation.results[0].valid, false);

    const storage = createStorage();
    const { api } = loadApprovals(storage, false);
    await api.cacheCredential(credential, "2468", "manager-a");
    const credentialStatuses = await api.listCredentialStatuses({
      cashierId: 7,
      branchId: 3,
      registerId
    });
    assert.equal(credentialStatuses.length, 1);
    assert.equal(credentialStatuses[0].voidItemReady, true);
    assert.equal(credentialStatuses[0].voidSaleReady, true);
    const approval = await api.authorizeOffline({
      actionType: "View Shift Summary",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reference: "shift:7:3:2026-10-26"
    });
    const record = storage.records.get("offlineApprovals").get(approval.id);
    assert.match(record.proof, /^[A-Za-z0-9_-]{43}$/);
    const legacyShiftProof = crypto.createHmac("sha256", offlineApprovalService.__test.deriveProofKey(credential.credentialId))
      .update(JSON.stringify([
        record.approvalId,
        record.approverId,
        record.cashierId,
        record.branchId,
        record.registerId,
        record.actionType,
        record.reference,
        record.localTimestamp
      ]))
      .digest("base64url");
    assert.equal(
      offlineApprovalService.__test.verifyApprovalProof(Object.assign({}, record, { proof: legacyShiftProof }), credential),
      true
    );
    const firstSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [record] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(firstSync.results[0].status, "synced", firstSync.results[0].message);

    const discountApproval = await api.authorizeOffline({
      actionType: "Apply Restricted Discount",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Customer service adjustment",
      reference: "6b910011-9dd4-4f6c-9de1-572b1a87d100"
    });
    const discountRecord = storage.records.get("offlineApprovals").get(discountApproval.id);
    const discountSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [discountRecord] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(discountSync.results[0].status, "synced", discountSync.results[0].message);
    assert.equal(
      Array.from(authorizations.values()).find((entry) => entry.action_type === "Apply Restricted Discount").reason,
      "Customer service adjustment"
    );
    const voidApproval = await api.authorizeOffline({
      actionType: "Void Sale",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Wrong item scanned",
      reference: "VOID-SALE-OFFLINE-0001"
    });
    const voidRecord = storage.records.get("offlineApprovals").get(voidApproval.id);
    const voidSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [voidRecord] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(voidSync.results[0].status, "synced", voidSync.results[0].message);

    const voidItemApproval = await api.authorizeOffline({
      actionType: "Void Item",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Wrong item scanned",
      reference: "VOID-ITEM-OFFLINE-0001"
    });
    const voidItemRecord = storage.records.get("offlineApprovals").get(voidItemApproval.id);
    const voidItemSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [voidItemRecord] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(voidItemSync.results[0].status, "synced", voidItemSync.results[0].message);

    const missingReasonSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [Object.assign({}, discountRecord, { reason: "" })] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(missingReasonSync.results[0].status, "rejected");

    const pendingApproval = await api.authorizeOffline({
      actionType: "View Shift Summary",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reference: "shift:7:3:2026-10-26"
    });
    const pendingRecord = storage.records.get("offlineApprovals").get(pendingApproval.id);
    const pendingVoidApproval = await api.authorizeOffline({
      actionType: "Void Sale",
      username: "manager-a",
      pin: "2468",
      cashierId,
      branchId,
      registerId,
      reason: "Customer changed mind",
      reference: "VOID-SALE-OFFLINE-0002"
    });
    const pendingVoidRecord = storage.records.get("offlineApprovals").get(pendingVoidApproval.id);
    approver.authorization_pin_hash = "changed-pin-hash";
    const changedPinResult = await offlineApprovalService.validateOfflineCredentials({
      credentials: [{
        credentialId: credential.credentialId,
        approverId: credential.approverId,
        cashierId: credential.cashierId,
        branchId: credential.branchId,
        registerId: credential.registerId,
        pinFingerprint: credential.pinFingerprint,
        actions: credential.actions,
        expiresAt: credential.expiresAt
      }]
    }, { id: cashierId, role: "cashier", activeBranchId: branchId });
    assert.equal(changedPinResult.results[0].valid, false);

    const duplicateSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [record] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(duplicateSync.results[0].status, "synced");
    assert.equal(authorizations.size, 4);
    const rejectedSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [pendingRecord] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(rejectedSync.results[0].status, "rejected");
    assert.match(rejectedSync.results[0].message, /PIN or branch authorization has changed/);
    const rejectedVoidSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [pendingVoidRecord] },
      { id: cashierId, role: "cashier", activeBranchId: branchId, username: "cashier-a" }
    );
    assert.equal(rejectedVoidSync.results[0].status, "rejected");
    assert.match(rejectedVoidSync.results[0].message, /PIN or branch authorization has changed/);

    const wrongBranchSync = await offlineApprovalService.synchronizeOfflineApprovals(
      { approvals: [record] },
      { id: cashierId, role: "cashier", activeBranchId: 8, username: "cashier-a" }
    );
    assert.equal(wrongBranchSync.results[0].status, "rejected");
  } finally {
    pool.execute = originalExecute;
    env.offlineApproval.signingSecret = previousSecret;
  }
});

test("offline POS wiring limits actions and retains server-side branch and credential validation", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const shiftPage = read("views/cashier/shift-summary.html");
  const server = read("backend/services/offlineApprovalService.js");

  assert.match(dashboard, /actionType: request\.actionType/);
  assert.match(dashboard, /data-prepare-offline-authorization/);
  assert.match(dashboard, /prepareOfflineCredential: true/);
  assert.match(dashboard, /issueOfflineApprovalCredential\(\{[\s\S]*?username: username,[\s\S]*?pin: pin,[\s\S]*?registerId: window\.SakamotoOfflineSales\.getRegisterId\(\)/);
  assert.match(dashboard, /Offline access must be prepared while the POS is online/);
  assert.match(dashboard, /bindSaleApproval\(offlineApprovalId, sale\.id\)/);
  assert.match(dashboard, /resolveAuthorizationId\(offlineApprovalId\)/);
  assert.match(shiftPage, /setOfflineReportMode\(\)/);
  assert.match(shiftPage, /getShiftSummarySnapshot/);
  assert.match(server, /approverCanAccessStore\(approver, branchId\)/);
  assert.match(server, /claims\.branchId !== branchId/);
  assert.match(server, /verifyApprovalProof\(record, claims\)/);
  assert.match(server, /ACTION_DISCOUNT && !discountReferenceValid/);
  assert.match(dashboard, /reasonRequired: true/);
  assert.match(dashboard, /Offline manager approval is pending sync/);
  assert.match(dashboard, /offline Manager\/Owner approval\(s\) pending:/);
  assert.doesNotMatch(dashboard, /Offline void authorization is ready on this register until/);
  assert.match(dashboard, /Offline void was not prepared:/);
  assert.match(dashboard, /Offline void was not prepared:/);
  assert.match(server, /new Date\(now \+ env\.offlineApproval\.ttlMs\)/);
  assert.match(dashboard, /ACTION_VOID_SALE|Void Sale/);
  assert.match(server, /actionExpiresAt/);
});

test("offline PIN cache uses a salted verifier, encrypted credential, and retry lockout", function () {
  const source = read("assets/js/offline-approvals.js");

  assert.match(source, /const PIN_ITERATIONS = 600000/);
  assert.match(source, /const salt = randomBytes\(16\)/);
  assert.match(source, /PBKDF2/);
  assert.match(source, /AES-GCM/);
  assert.match(source, /const MAX_ATTEMPTS = 5/);
  assert.match(source, /const LOCK_MS = 15 \* 60 \* 1000/);
  assert.doesNotMatch(source, /pin:\s*normalizedPin/);
});
