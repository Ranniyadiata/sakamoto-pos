(function () {
  const FALLBACK_FREQUENCIES = ["instant", "daily", "weekly", "disabled"];

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.querySelector("[data-notification-settings]")) return;
    waitForWorkspacePage(initNotificationSettingsPage);
  });

  function waitForWorkspacePage(callback) {
    let attempts = 0;
    const timer = window.setInterval(function () {
      const page = document.querySelector(".owner-page, .manager-page");
      attempts += 1;
      if (!page && attempts < 25) return;
      window.clearInterval(timer);
      if (page) callback(page);
    }, 20);
  }

  async function initNotificationSettingsPage(page) {
    const api = window.SakamotoApi;
    if (!api || typeof api.getNotificationEmailPreferences !== "function") {
      renderUnavailable(page);
      return;
    }

    renderLoading(page);
    try {
      const reportSettingsPromise = typeof api.getBusinessReportEmailPreferences === "function"
        ? api.getBusinessReportEmailPreferences().catch(function () { return null; })
        : Promise.resolve(null);
      const results = await Promise.all([
        api.getNotificationEmailPreferences(),
        reportSettingsPromise
      ]);
      renderSettings(page, results[0] || {}, results[1] || {});
    } catch (error) {
      renderUnavailable(page);
    }
  }

  function renderLoading(page) {
    page.innerHTML = '<section class="notification-settings-page"><div class="page-toolbar"><div class="page-title"><h1>Notification Settings</h1></div></div><section class="panel notification-settings-panel"><div class="notification-settings-empty">Loading settings...</div></section></section>';
  }

  function renderUnavailable(page) {
    page.innerHTML = '<section class="notification-settings-page"><div class="page-toolbar"><div class="page-title"><h1>Notification Settings</h1></div></div><section class="empty-panel"><div class="empty-content"><h2>Notification settings are unavailable.</h2><p>Restart the POS server and try again.</p></div></section></section>';
  }

  function renderSettings(page, settings, reportSettings) {
    const types = Array.isArray(settings.notificationTypes) ? settings.notificationTypes : [];
    const frequencies = Array.isArray(settings.frequencies) && settings.frequencies.length ? settings.frequencies : FALLBACK_FREQUENCIES;
    const preferences = settings.preferences && typeof settings.preferences === "object" ? settings.preferences : {};
    const branches = Array.isArray(settings.branches) ? settings.branches : [];
    const reportTypes = Array.isArray(reportSettings.reportTypes) ? reportSettings.reportTypes : [];
    const reportPreferences = reportSettings.preferences && typeof reportSettings.preferences === "object" ? reportSettings.preferences : {};

    page.innerHTML = '' +
      '<section class="notification-settings-page" aria-label="Notification settings">' +
        '<div class="page-toolbar notification-history-toolbar">' +
          '<div class="page-title"><h1>Notification Settings</h1></div>' +
          '<a class="secondary-button notification-settings-back" href="notifications.html">Notification History</a>' +
        '</div>' +
        '<section class="panel notification-settings-panel">' +
          '<div class="notification-history-panel-header">' +
            '<div><h2>Email Preferences</h2><span data-notification-settings-status>' + escapeHtml(types.length + " notification types / " + reportTypes.length + " reports") + '</span></div>' +
          '</div>' +
          '<form class="notification-settings-form" data-notification-settings-form>' +
            '<section class="notification-settings-branches" aria-label="Assigned branches">' +
              '<h3>Assigned Branches</h3>' +
              '<div class="notification-settings-branch-list">' + branchListHtml(branches) + '</div>' +
            '</section>' +
            '<div class="notification-settings-table" role="table" aria-label="Email notification preferences">' +
              '<div class="notification-settings-row notification-settings-heading" role="row">' +
                '<span role="columnheader">Notification</span>' +
                '<span role="columnheader">Frequency</span>' +
              '</div>' +
              types.map(function (type) {
                return preferenceRowHtml(type, frequencies, preferences[type.key] || type.defaultFrequency || "disabled");
              }).join("") +
            '</div>' +
            '<section class="notification-settings-report-section" aria-label="Business report email preferences">' +
              '<div class="notification-settings-section-title">' +
                '<h3>Business Report Emails</h3>' +
                '<span>Disabled by default</span>' +
              '</div>' +
              '<div class="notification-settings-table notification-settings-report-table" role="table" aria-label="Business report email preferences">' +
                '<div class="notification-settings-row notification-settings-heading" role="row">' +
                  '<span role="columnheader">Report</span>' +
                  '<span role="columnheader">Enabled</span>' +
                  '<span role="columnheader">Manual Send</span>' +
                '</div>' +
                reportTypes.map(function (type) {
                  return reportPreferenceRowHtml(type, reportPreferences[type.key]);
                }).join("") +
              '</div>' +
            '</section>' +
            '<div class="store-admin-actions settings-actions notification-settings-actions">' +
              '<span class="store-notice" data-notification-settings-message hidden></span>' +
              '<button class="primary-button" type="submit">Save Preferences</button>' +
            '</div>' +
          '</form>' +
        '</section>' +
      '</section>';

    bindSettingsForm(page);
  }

  function branchListHtml(branches) {
    if (!branches.length) return '<span class="notification-settings-branch empty">No assigned branches</span>';
    return branches.map(function (branch) {
      return '<span class="notification-settings-branch">' + escapeHtml(branch.name || ("Branch " + branch.id)) + '</span>';
    }).join("");
  }

  function preferenceRowHtml(type, frequencies, selected) {
    return '' +
      '<label class="notification-settings-row" role="row">' +
        '<span role="cell">' +
          '<strong>' + escapeHtml(type.label || type.key) + '</strong>' +
          '<small>' + escapeHtml(moduleLabel(type.module)) + '</small>' +
        '</span>' +
        '<span role="cell">' +
          '<select name="notification:' + escapeHtml(type.key) + '">' +
            frequencies.map(function (frequency) {
              return '<option value="' + escapeHtml(frequency) + '"' + (frequency === selected ? " selected" : "") + '>' + escapeHtml(frequencyLabel(frequency)) + '</option>';
            }).join("") +
          '</select>' +
        '</span>' +
      '</label>';
  }

  function reportPreferenceRowHtml(type, selected) {
    const enabled = selected === true || selected === 1 || selected === "1" || selected === "true" || selected === "enabled";
    return '' +
      '<div class="notification-settings-row notification-settings-report-row" role="row">' +
        '<span role="cell">' +
          '<strong>' + escapeHtml(type.label || type.key) + '</strong>' +
          '<small>' + escapeHtml(periodLabel(type.period)) + '</small>' +
        '</span>' +
        '<label class="notification-settings-toggle" role="cell">' +
          '<input type="checkbox" name="report:' + escapeHtml(type.key) + '"' + (enabled ? " checked" : "") + '>' +
          '<span>Enabled</span>' +
        '</label>' +
        '<span role="cell">' +
          '<button class="secondary-button notification-settings-send" type="button" data-report-send="' + escapeHtml(type.key) + '">Send</button>' +
        '</span>' +
      '</div>';
  }

  function bindSettingsForm(page) {
    const form = page.querySelector("[data-notification-settings-form]");
    const message = page.querySelector("[data-notification-settings-message]");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const api = window.SakamotoApi;
      if (!api || typeof api.saveNotificationEmailPreferences !== "function") return;
      const button = form.querySelector('button[type="submit"]');
      const notificationPreferences = {};
      const reportPreferences = {};
      Array.prototype.slice.call(form.elements).forEach(function (element) {
        if (!element || !element.name) return;
        if (element.name.indexOf("notification:") === 0) {
          notificationPreferences[element.name.slice("notification:".length)] = element.value;
        } else if (element.name.indexOf("report:") === 0) {
          reportPreferences[element.name.slice("report:".length)] = Boolean(element.checked);
        }
      });
      if (button) button.disabled = true;
      showMessage(message, "Saving preferences...");
      try {
        await api.saveNotificationEmailPreferences(notificationPreferences);
        if (typeof api.saveBusinessReportEmailPreferences === "function") {
          await api.saveBusinessReportEmailPreferences(reportPreferences);
        }
        showMessage(message, "Preferences saved.");
      } catch (error) {
        showMessage(message, error.message || "Unable to save preferences.");
      } finally {
        if (button) button.disabled = false;
      }
    });
    Array.prototype.slice.call(page.querySelectorAll("[data-report-send]")).forEach(function (button) {
      button.addEventListener("click", async function () {
        const api = window.SakamotoApi;
        const reportKey = button.getAttribute("data-report-send");
        if (!api || typeof api.sendBusinessReportEmail !== "function" || !reportKey) return;
        button.disabled = true;
        showMessage(message, "Sending report...");
        try {
          const result = await api.sendBusinessReportEmail(reportKey);
          showMessage(message, result.message || "Report request completed.");
        } catch (error) {
          showMessage(message, error.message || "Unable to send report.");
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  function showMessage(element, text) {
    if (!element) return;
    element.textContent = text;
    element.hidden = false;
  }

  function frequencyLabel(value) {
    if (value === "instant") return "Instant";
    if (value === "daily") return "Daily Summary";
    if (value === "weekly") return "Weekly Summary";
    return "Disabled";
  }

  function moduleLabel(value) {
    const normalized = String(value || "").replace(/_/g, " ");
    return normalized.replace(/\b\w/g, function (letter) {
      return letter.toUpperCase();
    });
  }

  function periodLabel(value) {
    if (value === "daily") return "Daily";
    if (value === "weekly") return "Weekly";
    if (value === "monthly") return "Monthly";
    return "Business Report";
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }
})();
