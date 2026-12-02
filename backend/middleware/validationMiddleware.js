function requireFields(...fields) {
  return function validateRequiredFields(req, res, next) {
    const missing = fields.filter((field) => {
      const value = req.body ? req.body[field] : undefined;
      return value === undefined || value === null || String(value).trim() === "";
    });

    if (missing.length) {
      return res.status(400).json({
        message: missing.join(", ") + (missing.length === 1 ? " is required." : " are required.")
      });
    }

    next();
  };
}

module.exports = {
  requireFields
};
