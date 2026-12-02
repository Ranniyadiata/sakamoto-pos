const express = require("express");
const { checkEmailAvailability, deleteEmployee, listEmployees, resendInvitation, saveEmployee, updateEmployee } = require("../../services/employeeService");

const router = express.Router();
const { employeeEmailLimit } = require("../../middleware/externalApiProtection");

router.get("/", async (req, res, next) => {
  try {
    res.json({ employees: await listEmployees() });
  } catch (error) {
    next(error);
  }
});

router.get("/email-availability", async (req, res, next) => {
  try {
    res.json(await checkEmailAvailability(req.query.email || "", req.query.excludeId || ""));
  } catch (error) {
    next(error);
  }
});

router.post("/", employeeEmailLimit, async (req, res, next) => {
  try {
    res.status(201).json(await saveEmployee(req.body || {}, { req, user: req.user }));
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    res.json(await updateEmployee(req.params.id, req.body || {}));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/resend-invitation", employeeEmailLimit, async (req, res, next) => {
  try {
    res.json(await resendInvitation(req.params.id, {
      req,
      user: req.user,
      resetAuthorizationPin: Boolean(req.body && (req.body.resetAuthorizationPin || req.body.reset_authorization_pin))
    }));
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    res.json(await deleteEmployee(req.params.id));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
