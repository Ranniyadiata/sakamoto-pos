function allowRoles(...roles) {
  const allowedRoles = roles.map((role) => String(role).trim().toLowerCase());

  return function checkRole(req, res, next) {
    const role = String(req.user?.role || "").trim().toLowerCase();
    if (!role || !allowedRoles.includes(role)) {
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }

    next();
  };
}

function allowPageRoles(...roles) {
  const allowedRoles = roles.map((role) => String(role).trim().toLowerCase());

  return function checkPageRole(req, res, next) {
    const role = String(req.user?.role || "").trim().toLowerCase();
    if (!role || !allowedRoles.includes(role)) {
      return res.redirect(302, "/views/auth/login.html");
    }

    next();
  };
}

module.exports = {
  allowRoles,
  allowPageRoles
};
