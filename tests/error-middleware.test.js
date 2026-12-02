const test = require("node:test");
const assert = require("node:assert/strict");

const notificationServicePath = require.resolve("../backend/services/notificationService");
const notificationService = require.cache[notificationServicePath];
require.cache[notificationServicePath] = {
  id: notificationServicePath,
  filename: notificationServicePath,
  loaded: true,
  exports: {
    notifySystemError: async function () {},
    queueNotification: function () {}
  }
};
const { errorHandler } = require("../backend/middleware/errorMiddleware");
if (notificationService) {
  require.cache[notificationServicePath] = notificationService;
} else {
  delete require.cache[notificationServicePath];
}

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("database errors are logged without SQL and return a generic response", function () {
  const originalError = console.error;
  const logged = [];
  console.error = function () {
    logged.push(Array.from(arguments));
  };

  try {
    const error = Object.assign(
      new Error("Host 'localhost' is not allowed to connect to this MariaDB server"),
      {
        code: "ER_HOST_NOT_PRIVILEGED",
        errno: 1130,
        stack: "Error: Host 'localhost' is not allowed to connect\n    at loginUser (backend/services/authService.js:48:9)",
        sql: "SELECT password_hash FROM users WHERE username = 'private-value'"
      }
    );
    const res = responseRecorder();

    errorHandler(error, { method: "POST", path: "/api/auth/login" }, res, function () {});

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, {
      message: "The POS is temporarily unavailable. Please try again shortly."
    });
    assert.equal(JSON.stringify(res.body).includes("localhost"), false);
    assert.equal(JSON.stringify(logged).includes("private-value"), false);
    assert.equal(JSON.stringify(logged).includes("ER_HOST_NOT_PRIVILEGED"), true);
    assert.equal(JSON.stringify(logged).includes("authService.js:48:9"), true);
    assert.equal(JSON.stringify(logged).includes("/api/auth/login"), true);
  } finally {
    console.error = originalError;
  }
});

test("invalid login errors keep their existing client response", function () {
  const res = responseRecorder();
  const error = Object.assign(new Error("Incorrect password."), {
    status: 401,
    publicMessage: "Incorrect password."
  });

  errorHandler(error, { method: "POST", path: "/api/auth/login" }, res, function () {});

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { message: "Incorrect password." });
});

test("authorization errors return stable codes and user-safe messages", function () {
  const res = responseRecorder();
  const error = Object.assign(
    new Error("This Manager or Owner is not authorized to approve actions for the selected branch."),
    {
      status: 403,
      publicMessage: "This Manager or Owner is not authorized to approve actions for the selected branch.",
      errorCode: "AUTH_BRANCH_UNAUTHORIZED"
    }
  );

  errorHandler(error, {
    method: "POST",
    path: "/api/shared/authorization/manager-override",
    originalUrl: "/api/shared/authorization/manager-override"
  }, res, function () {});

  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, {
    message: "This Manager or Owner is not authorized to approve actions for the selected branch.",
    errorCode: "AUTH_BRANCH_UNAUTHORIZED"
  });
});

test("unexpected authorization server errors hide internal details and return a stable code", function () {
  const originalError = console.error;
  console.error = function () {};
  try {
    const res = responseRecorder();
    const error = new Error("SQL SELECT leaked internal details");
    error.status = 500;

    errorHandler(error, {
      method: "POST",
      path: "/api/shared/authorization/manager-override",
      originalUrl: "/api/shared/authorization/manager-override"
    }, res, function () {});

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, {
      message: "Authorization could not be completed due to a system error. Please try again.",
      errorCode: "AUTH_SYSTEM_ERROR"
    });

    test("authorization database errors return the system message without database details", function () {
      const originalError = console.error;
      console.error = function () {};
      try {
        const res = responseRecorder();
        const error = Object.assign(new Error("SQL query with private values"), {
          code: "ER_BAD_FIELD_ERROR",
          errno: 1054,
          sqlState: "42S22",
          sql: "SELECT authorization_pin_hash FROM users"
        });

        test("cashier sale-void authorization requests receive the sanitized system error", function () {
          const originalError = console.error;
          console.error = function () {};
          try {
            const res = responseRecorder();
            const error = new Error("Internal database query details");
            error.status = 500;

            errorHandler(error, {
              method: "POST",
              path: "/api/cashier/products/sale/123/void",
              originalUrl: "/api/cashier/products/sale/123/void"
            }, res, function () {});

            assert.equal(res.statusCode, 500);
            assert.deepEqual(res.body, {
              message: "Authorization could not be completed due to a system error. Please try again.",
              errorCode: "AUTH_SYSTEM_ERROR"
            });
          } finally {
            console.error = originalError;
          }
        });

        errorHandler(error, {
          method: "POST",
          path: "/api/cashier/shift-summary/authorize",
          originalUrl: "/api/cashier/shift-summary/authorize"
        }, res, function () {});

        assert.equal(res.statusCode, 500);
        assert.deepEqual(res.body, {
          message: "Authorization could not be completed due to a system error. Please try again.",
          errorCode: "AUTH_SYSTEM_ERROR"
        });
        assert.equal(JSON.stringify(res.body).includes("SQL"), false);
        assert.equal(JSON.stringify(res.body).includes("authorization_pin_hash"), false);
      } finally {
        console.error = originalError;
      }
    });
    assert.equal(JSON.stringify(res.body).includes("SQL"), false);
  } finally {
    console.error = originalError;
  }
});
