const express = require("express");
const {
  checkEmailAvailability,
  deleteEmployee,
  listEmployees,
  resendInvitation,
  saveEmployee,
  setEmployeeActiveStatus,
  updateEmployee
} = require("../../services/employeeService");

const router = express.Router();
const { employeeEmailLimit } = require("../../middleware/externalApiProtection");

function managerCashierContext(req) {
  return {
    req,
    user: req.user,
    managerCashierScope: true
  };
}

function booleanBodyValue(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  return String(value || "").trim().toLowerCase() === "true";
}

router.get("/", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    res.json({
      employees: await listEmployees({
        user: req.user,
        role: "cashier",
        includeInactive: true,
        managerCashierScope: true
      })
    });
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
    res.status(201).json(await saveEmployee(req.body || {}, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    res.json(await updateEmployee(req.params.id, req.body || {}, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/status", async (req, res, next) => {
  try {
    const nextActive = booleanBodyValue(req.body && (req.body.isActive ?? req.body.is_active));
    res.json(await setEmployeeActiveStatus(req.params.id, nextActive, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/activate", async (req, res, next) => {
  try {
    res.json(await setEmployeeActiveStatus(req.params.id, true, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/deactivate", async (req, res, next) => {
  try {
    res.json(await setEmployeeActiveStatus(req.params.id, false, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/resend-invitation", employeeEmailLimit, async (req, res, next) => {
  try {
    res.json(await resendInvitation(req.params.id, {
      req,
      user: req.user,
      managerCashierScope: true,
      resetAuthorizationPin: Boolean(req.body && (req.body.resetAuthorizationPin || req.body.reset_authorization_pin))
    }));
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    res.json(await deleteEmployee(req.params.id, managerCashierContext(req)));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
