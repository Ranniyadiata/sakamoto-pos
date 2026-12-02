(function () {
  function ensureMessage(field) {
    const group = field.closest(".field-group") || field.parentElement;
    if (!group) return null;

    let message = group.querySelector(".field-message");
    if (!message) {
      message = document.createElement("p");
      message.className = "field-message";
      message.setAttribute("aria-live", "polite");
      group.appendChild(message);
    }
    return message;
  }

  function setFieldState(field, message, text, type) {
    const control = field.closest(".password-control") || field;
    field.classList.toggle("field-invalid", type === "error");
    field.classList.toggle("field-valid", type === "success");
    control.classList.toggle("field-invalid", type === "error");
    control.classList.toggle("field-valid", type === "success");
    field.setAttribute("aria-invalid", type === "error" ? "true" : "false");
    if (!message) return;
    message.textContent = text || "";
    message.classList.toggle("error", type === "error");
    message.classList.toggle("success", type === "success");
  }

  function validatePair(passwordField, confirmField, options) {
    const passwordMessage = ensureMessage(passwordField);
    const confirmMessage = ensureMessage(confirmField);
    const password = passwordField.value;
    const confirmPassword = confirmField.value;
    const showSuccess = options && options.showSuccess;

    if (!password) {
      setFieldState(passwordField, passwordMessage, "Password is required.", "error");
      setFieldState(confirmField, confirmMessage, confirmPassword ? "" : "", "");
      return false;
    }

    setFieldState(passwordField, passwordMessage, "", "");

    if (!confirmPassword) {
      setFieldState(confirmField, confirmMessage, "Please confirm your password.", "error");
      return false;
    }

    if (password !== confirmPassword) {
      setFieldState(passwordField, passwordMessage, "Passwords do not match.", "error");
      setFieldState(confirmField, confirmMessage, "Please ensure both password fields are identical.", "error");
      return false;
    }

    setFieldState(passwordField, passwordMessage, "", "");
    setFieldState(confirmField, confirmMessage, showSuccess ? "Passwords match." : "", showSuccess ? "success" : "");
    return true;
  }

  function initPasswordValidation(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-password-confirm-form]").forEach(function (form) {
      if (form.dataset.passwordValidationReady === "true") return;

      const passwordField = form.querySelector("[data-password-field]");
      const confirmField = form.querySelector("[data-confirm-password-field]");
      if (!passwordField || !confirmField) return;

      form.dataset.passwordValidationReady = "true";
      const showSuccess = form.dataset.passwordSuccess !== "silent";
      const validate = function () {
        return validatePair(passwordField, confirmField, { showSuccess });
      };

      passwordField.addEventListener("input", validate);
      confirmField.addEventListener("input", validate);
      passwordField.addEventListener("blur", validate);
      confirmField.addEventListener("blur", validate);

      form.addEventListener("submit", function (event) {
        if (!validatePair(passwordField, confirmField, { showSuccess })) {
          event.preventDefault();
          (passwordField.value ? confirmField : passwordField).focus();
        }
      });
    });
  }

  window.SakamotoPasswordValidation = {
    init: initPasswordValidation,
    validatePair: validatePair
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initPasswordValidation(document);
    });
  } else {
    initPasswordValidation(document);
  }
})();
