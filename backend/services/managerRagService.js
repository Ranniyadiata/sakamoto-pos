// Manager uses the same tested local chunking, Gemini, and conversation engine as
// Owner, but creates an independent Manager-role index/cache and filters by grants.
const { createManagerRagService } = require("./ownerRagService");

module.exports = { createManagerRagService };
