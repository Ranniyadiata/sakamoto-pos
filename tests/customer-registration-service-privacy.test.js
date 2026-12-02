const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const state = { users: [], pending: null, nextUserId: 1, sentOtps: [] };
const pool = {
  async execute(sql, params = []) {
    const statement = sql.trim();
    if (/^SHOW INDEX FROM users/i.test(statement)) return [[{ Non_unique: 0 }], []];
    if (/^ALTER TABLE customer_google_accounts ADD COLUMN/i.test(statement)) {
      const error = new Error("Column already exists"); error.code = "ER_DUP_FIELDNAME"; throw error;
    }
    if (/^SELECT id FROM users WHERE LOWER\(email\)/i.test(statement) || /SELECT id, username, is_activated FROM users WHERE LOWER\(email\)/i.test(statement)) {
      const user = state.users.find(row => row.email.toLowerCase() === String(params[0]).toLowerCase());
      return [user ? [{ id: user.id, username: user.username, is_activated: user.is_activated }] : []];
    }
    if (/^DELETE FROM customer_registration_otp_entries/i.test(statement)) { state.pending = null; return [{ affectedRows: 1 }]; }
    if (/FROM customer_registration_otp_entries/i.test(statement)) {
      const pending = state.pending && state.pending.email === params[0] ? state.pending : null;
      if (!pending) return [[]];
      if (/expires_at > NOW\(\)/i.test(statement) && pending.expires_at <= Date.now()) return [[]];
      return [[Object.assign({}, pending)]];
    }
    if (/^SELECT id FROM roles/i.test(statement)) return [[{ id: 5 }]];
    if (/^SELECT id FROM users WHERE username/i.test(statement)) return [[]];
    if (/^INSERT INTO users/i.test(statement)) {
      const user = { id: state.nextUserId++, username: params[1], email: params[2], password_hash: params[3], full_name: params[4], phone: params[5], is_activated: 0 };
      state.users.push(user);
      return [{ insertId: user.id }];
    }
    if (/^INSERT INTO customer_registration_otp_entries/i.test(statement)) {
      state.pending = {
        id: 1, email: params[0], first_name: params[1], last_name: params[2], mobile_number: params[3],
        password_hash: params[4], otp_hash: params[5], attempts: 0, expires_at: new Date(params[6]).getTime()
      };
      return [{ affectedRows: 1 }];
    }
    if (/^UPDATE users\s+SET password_hash/i.test(statement)) {
      const user = state.users.find(row => row.id === params[3]);
      if (user) Object.assign(user, { password_hash: params[0], full_name: params[1], phone: params[2], is_activated: 0 });
      return [{ affectedRows: user ? 1 : 0 }];
    }
    return [{ affectedRows: 0 }];
  },
  async getConnection() {
    return {
      beginTransaction: async function () {},
      commit: async function () {},
      rollback: async function () {},
      release: function () {},
      execute: async (sql, params = []) => {
        const statement = sql.trim();
        if (/^SELECT id, email, first_name, last_name, mobile_number, password_hash, otp_hash, attempts, expires_at/i.test(statement)) {
          return [state.pending ? [Object.assign({}, state.pending)] : []];
        }
        if (/^SELECT id, username, email, full_name, phone\s+FROM users/i.test(statement)) {
          const user = state.users.find(row => row.email === params[0] && !row.is_activated);
          return [user ? [Object.assign({}, user)] : []];
        }
        if (/^UPDATE users\s+SET full_name/i.test(statement)) {
          const user = state.users.find(row => row.id === params[3]);
          if (user) Object.assign(user, { full_name: params[0], phone: params[1], password_hash: params[2], is_activated: 1 });
          return [{ affectedRows: user ? 1 : 0 }];
        }
        return pool.execute(statement, params);
      }
    };
  }
};

function stubModule(relative, exports) {
  const filename = require.resolve(path.join(__dirname, "..", relative));
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

stubModule("backend/config/database.js", pool);
stubModule("backend/services/databaseSchemaService.js", { ensureEmployeeTables: async function () {} });
stubModule("backend/services/customerLoyaltyService.js", {
  ensureCustomerLoyaltyTables: async function () {},
  createCustomerLoyaltyAccount: async function () { return { customerCode: "TEST-CUSTOMER" }; }
});
stubModule("backend/services/emailService.js", {
  sendCustomerOtpEmail: async function (details) { state.sentOtps.push(details); }
});
const { checkCustomerRegistrationEmailAvailability, checkCustomerRegistrationPendingStatus, requestCustomerRegistrationOtp, verifyCustomerRegistrationOtp } = require("../backend/services/customerRegistrationService");

test("new, pending, and completed customer addresses receive neutral registration responses", async function () {
  const email = "privacy-flow@example.test";
  state.users = [];
  state.pending = null;
  state.sentOtps = [];

  const emptyAvailability = await checkCustomerRegistrationEmailAvailability(email);
  const emptyPending = await checkCustomerRegistrationPendingStatus(email);
  assert.deepEqual({ available: emptyAvailability.available, pending: emptyAvailability.pending, message: emptyAvailability.message }, {
    available: true, pending: false, message: "Continue to verify this email address."
  });
  assert.deepEqual(emptyPending, { pending: false });

  const registration = { firstName: "Test", lastName: "Customer", email, mobile: "09170000000", password: "safePass123", confirmPassword: "safePass123" };
  const newAck = await requestCustomerRegistrationOtp(registration);
  assert.equal(newAck.message, "If this address can be registered, a verification code has been sent. If you already have an account, use Customer Login.");
  assert.equal(state.sentOtps.length, 1);

  const pendingAck = await requestCustomerRegistrationOtp(registration);
  assert.deepEqual(pendingAck, newAck);
  assert.equal(state.sentOtps.length, 1, "a pending OTP is not replaced or resent by an unauthenticated duplicate request");
  assert.deepEqual(await checkCustomerRegistrationEmailAvailability(email), emptyAvailability);
  assert.deepEqual(await checkCustomerRegistrationPendingStatus(email), emptyPending);

  const verified = await verifyCustomerRegistrationOtp({ email, otp: state.sentOtps[0].otp });
  assert.equal(verified.user.is_activated, true);
  assert.equal(state.pending, null);

  const activeUser = state.users[0];
  const originalPasswordHash = activeUser.password_hash;
  assert.deepEqual(await checkCustomerRegistrationEmailAvailability(email), emptyAvailability);
  assert.deepEqual(await checkCustomerRegistrationPendingStatus(email), emptyPending);
  const existingAck = await requestCustomerRegistrationOtp(registration);
  assert.deepEqual(existingAck, newAck);
  assert.equal(state.users[0].password_hash, originalPasswordHash, "a completed customer's data remains unchanged");
  assert.equal(state.sentOtps.length, 1);
});
