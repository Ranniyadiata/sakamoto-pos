const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function cacheEntry(filename, exports) {
  return { id: filename, filename, loaded: true, exports, children: [], paths: [] };
}

function loadStoreConfigurationService(pool) {
  const databasePath = require.resolve("../backend/config/database");
  const schemaPath = require.resolve("../backend/services/databaseSchemaService");
  const servicePath = require.resolve("../backend/services/storeConfigurationService");
  const previousDatabase = require.cache[databasePath];
  const previousSchema = require.cache[schemaPath];

  require.cache[databasePath] = cacheEntry(databasePath, pool);
  require.cache[schemaPath] = cacheEntry(schemaPath, {
    ensureStoreConfigurationTable: async function () {}
  });
  delete require.cache[servicePath];

  return {
    service: require(servicePath),
    restore() {
      delete require.cache[servicePath];
      if (previousDatabase) require.cache[databasePath] = previousDatabase;
      else delete require.cache[databasePath];
      if (previousSchema) require.cache[schemaPath] = previousSchema;
      else delete require.cache[schemaPath];
    }
  };
}

function configurationPool() {
  const rows = new Map();
  return {
    rows,
    async execute(sql, params) {
      if (/^SELECT section_key, settings_json/i.test(sql.trim())) {
        const row = rows.get(String(params[0]));
        return [[row].filter(Boolean)];
      }
      if (/^INSERT INTO store_configuration/i.test(sql.trim())) {
        const section = String(params[0]);
        rows.set(section, {
          section_key: section,
          settings_json: params[1],
          updated_by: params[2],
          updated_at: "2026-08-06T00:00:00.000Z"
        });
        return [{ affectedRows: 1 }];
      }
      if (/^DELETE FROM store_configuration/i.test(sql.trim())) return [{ affectedRows: 0 }];
      throw new Error("Unexpected query: " + sql);
    }
  };
}

test("all Receipt Setup fields persist and the latest database values reload", async function () {
  const pool = configurationPool();
  const loaded = loadStoreConfigurationService(pool);
  const firstProfile = {
    storeName: "Sakamoto Main",
    businessName: "Sakamoto Convenience Store",
    address: "Manila",
    contactNumber: "0999-111-2222",
    emailAddress: "main@example.test",
    websiteUrl: "https://main.example.test",
    qrCodeLabel: "Main Branch",
    headerText: "Official Receipt - Main",
    footerMessage: "Please come again.",
    thankYouMessage: "Thank you for shopping with Sakamoto",
    returnPolicyText: "First return policy",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: false
  };
  const secondProfile = Object.assign({}, firstProfile, {
    storeName: "Sakamoto East",
    headerText: "East Branch Receipt",
    thankYouMessage: "Thanks from East",
    footerMessage: "East footer",
    returnPolicyText: "East returns within 14 days.",
    showTinOnReceipt: false,
    showVatBreakdown: false,
    showCashierName: false,
    showLoyaltyPoints: true
  });
  const firstTaxProfile = {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "MAIN-TIN",
    vatRegistrationNumber: "MAIN-VRN",
    taxStatus: "Registered"
  };
  const secondTaxProfile = {
    taxType: "Non-VAT",
    taxRate: "0",
    tinNumber: "EAST-TIN",
    vatRegistrationNumber: "",
    taxStatus: "Exempt"
  };

  try {
    await loaded.service.saveStoreConfiguration("tax-info", {
      storeProfiles: {
        "7": firstTaxProfile,
        "8": secondTaxProfile
      },
      receiptProfiles: { "7": firstProfile, "8": secondProfile }
    }, { role: "owner", fullName: "Receipt Owner", availableAllStores: true });

    const firstReload = await loaded.service.getStoreConfiguration("tax-info", { role: "owner", availableAllStores: true });
    assert.deepEqual(firstReload.settings.receiptProfiles["7"], firstProfile);
    assert.deepEqual(firstReload.settings.receiptProfiles["8"], secondProfile);
    assert.deepEqual(firstReload.settings.storeProfiles["7"], firstTaxProfile);
    assert.deepEqual(firstReload.settings.storeProfiles["8"], secondTaxProfile);

    const latestProfile = Object.assign({}, firstProfile, {
      headerText: "Latest database header",
      footerMessage: "Please come again.",
      thankYouMessage: "Thank you for shopping with Sakamoto",
      returnPolicyText: "Latest database return policy"
    });

    test("receipt text persists without rewriting saved values", async function () {
      const pool = configurationPool();
      const loaded = loadStoreConfigurationService(pool);
      const legacyProfile = {
        footerMessage: "Thank you for shopping with Sakamoto.",
        thankYouMessage: "Please come again."
      };

      try {
        await loaded.service.saveStoreConfiguration("tax-info", {
          receiptProfiles: { "7": legacyProfile }
        }, { role: "owner", fullName: "Receipt Owner", availableAllStores: true });

        const savedJson = JSON.parse(pool.rows.get("tax-info").settings_json).receiptProfiles["7"];
        assert.equal(savedJson.footerMessage, "Thank you for shopping with Sakamoto.");
        assert.equal(savedJson.thankYouMessage, "Please come again.");

        const reloaded = await loaded.service.getStoreConfiguration("tax-info", { role: "owner", availableAllStores: true });
        assert.equal(reloaded.settings.receiptProfiles["7"].footerMessage, "Thank you for shopping with Sakamoto.");
        assert.equal(reloaded.settings.receiptProfiles["7"].thankYouMessage, "Please come again.");
      } finally {
        loaded.restore();
      }
    });
    await loaded.service.saveStoreConfiguration("tax-info", {
      storeProfiles: firstReload.settings.storeProfiles,
      receiptProfiles: Object.assign({}, firstReload.settings.receiptProfiles, { "7": latestProfile })
    }, { role: "owner", fullName: "Receipt Owner", availableAllStores: true });

    const latestReload = await loaded.service.getStoreConfiguration("tax-info", { role: "owner", availableAllStores: true });
    assert.deepEqual(latestReload.settings.receiptProfiles["7"], latestProfile);
    assert.deepEqual(latestReload.settings.receiptProfiles["8"], secondProfile);
    assert.deepEqual(latestReload.settings.storeProfiles["7"], firstTaxProfile);
    assert.deepEqual(latestReload.settings.storeProfiles["8"], secondTaxProfile);
    const storedProfile = JSON.parse(pool.rows.get("tax-info").settings_json).receiptProfiles["7"];
    assert.equal(storedProfile.headerText, "Latest database header");
    assert.equal(storedProfile.footerMessage, "Please come again.");
    assert.equal(storedProfile.thankYouMessage, "Thank you for shopping with Sakamoto");
  } finally {
    loaded.restore();
  }
});
