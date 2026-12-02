(function () {
  const eyeIcon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const eyeSlashIcon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6a18 18 0 0 1-2.4 3.1M15 17.5a9.9 9.9 0 0 1-3 .5c-6 0-9.5-6-9.5-6a18 18 0 0 1 4.1-4.5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M3 3l18 18" stroke-width="2" stroke-linecap="round"></path><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" stroke-width="2" stroke-linecap="round"></path></svg>';

  function renderToggle(toggle, input) {
    const isVisible = input.type === "text";
    toggle.innerHTML = isVisible ? eyeIcon : eyeSlashIcon;
    toggle.setAttribute("aria-pressed", String(isVisible));
    toggle.setAttribute("aria-label", isVisible ? "Hide Password" : "Show Password");
    toggle.title = isVisible ? "Hide Password" : "Show Password";
  }

  function initPasswordToggles(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-password-toggle]").forEach(function (toggle) {
      if (toggle.dataset.passwordToggleReady === "true") return;

      const input = document.getElementById(toggle.dataset.target);
      if (!input) return;

      input.type = "password";
      renderToggle(toggle, input);
      toggle.dataset.passwordToggleReady = "true";

      toggle.addEventListener("click", function () {
        input.type = input.type === "password" ? "text" : "password";
        renderToggle(toggle, input);
        input.focus();
      });
    });
  }

  window.SakamotoPasswordToggle = {
    init: initPasswordToggles
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initPasswordToggles(document);
    });
  } else {
    initPasswordToggles(document);
  }
})();
