(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const root = document.querySelector("[data-branch-assignment-issues]");
    if (!root) return;
    const state = { cases: [], selectedId: null };
    renderShell(root);
    bindEvents(root, state);
    loadCases(root, state);
  });

  function renderShell(root) {
    root.innerHTML = '' +
      '<div class="panel-header"><div><h1>Branch Assignment Issues</h1><p>Review assignment mismatches. This workflow does not change branch assignments.</p></div>' +
      '<label>Status <select data-issue-status><option value="">Unresolved and resolved</option><option value="open">Open</option><option value="reviewed">Reviewed</option><option value="resolved">Resolved</option></select></label></div>' +
      '<div class="panel-body"><div data-issue-message role="status"></div>' +
      '<div data-issue-list><p>Loading issues...</p></div><div data-issue-detail></div></div>';
  }

  function bindEvents(root, state) {
    root.addEventListener("change", function (event) {
      if (event.target.matches("[data-issue-status]")) loadCases(root, state);
    });
    root.addEventListener("click", function (event) {
      const button = event.target.closest("[data-issue-id]");
      if (button) loadCaseDetail(root, state, button.dataset.issueId);
    });
    root.addEventListener("submit", async function (event) {
      const review = event.target.closest("[data-issue-review]");
      const resolve = event.target.closest("[data-issue-resolve]");
      if (!review && !resolve) return;
      event.preventDefault();
      const id = state.selectedId;
      if (!id || !window.SakamotoApi) return;
      setMessage(root, "Saving review...");
      try {
        if (review) {
          await window.SakamotoApi.reviewBranchAssignmentIssue(id, review.elements.reason.value);
        } else {
          await window.SakamotoApi.resolveBranchAssignmentIssue(
            id,
            resolve.elements.action.value,
            resolve.elements.reason.value
          );
        }
        await loadCaseDetail(root, state, id);
        await loadCases(root, state);
        setMessage(root, "Review action recorded.");
      } catch (error) {
        setMessage(root, error && error.message || "Unable to save the review action.");
      }
    });
  }

  async function loadCases(root, state) {
    const list = root.querySelector("[data-issue-list]");
    if (!list || !window.SakamotoApi) return;
    list.innerHTML = "<p>Loading issues...</p>";
    try {
      const status = root.querySelector("[data-issue-status]").value;
      const result = await window.SakamotoApi.getBranchAssignmentIssues({ status, limit: 100 });
      state.cases = Array.isArray(result.cases) ? result.cases : [];
      renderCases(root, state);
      if (state.selectedId && state.cases.some(item => String(item.id) === String(state.selectedId))) {
        await loadCaseDetail(root, state, state.selectedId);
      }
    } catch (error) {
      list.innerHTML = "<p>Unable to load branch assignment issues.</p>";
      setMessage(root, error && error.message || "Request failed.");
    }
  }

  function renderCases(root, state) {
    const list = root.querySelector("[data-issue-list]");
    if (!state.cases.length) {
      list.innerHTML = "<p>No branch assignment issues found.</p>";
      return;
    }
    list.innerHTML = '<div class="table-responsive"><table><thead><tr><th>Branch</th><th>Manager</th><th>Status</th><th>Occurrences</th><th>Last observed</th><th></th></tr></thead><tbody>' +
      state.cases.map(function (item) {
        return '<tr><td>' + escapeHtml(item.storeName) + '</td><td>' + escapeHtml(item.managerName) + '</td><td>' +
          escapeHtml(item.status) + '</td><td>' + escapeHtml(item.occurrenceCount) + '</td><td>' +
          escapeHtml(formatDate(item.lastObservedAt)) + '</td><td><button type="button" data-issue-id="' +
          escapeHtml(item.id) + '">Review</button></td></tr>';
      }).join("") + "</tbody></table></div>";
  }

  async function loadCaseDetail(root, state, id) {
    state.selectedId = String(id);
    const detail = root.querySelector("[data-issue-detail]");
    detail.innerHTML = "<p>Loading issue...</p>";
    try {
      const result = await window.SakamotoApi.getBranchAssignmentIssue(id);
      renderDetail(detail, result.case, result.events || []);
    } catch (error) {
      detail.innerHTML = "<p>Unable to load this branch assignment issue.</p>";
      setMessage(root, error && error.message || "Request failed.");
    }
  }

  function renderDetail(container, item, events) {
    const readonly = item.status === "resolved";
    container.innerHTML = '' +
      '<section class="panel" aria-label="Issue details"><div class="panel-header"><h2>Issue #' + escapeHtml(item.id) + '</h2><span>' + escapeHtml(item.status) + '</span></div>' +
      '<div class="panel-body"><dl><dt>Branch</dt><dd>' + escapeHtml(item.storeName) + '</dd>' +
      '<dt>Manager</dt><dd>' + escapeHtml(item.managerName) + '</dd>' +
      '<dt>First observed</dt><dd>' + escapeHtml(formatDate(item.firstObservedAt)) + '</dd>' +
      '<dt>Last observed</dt><dd>' + escapeHtml(formatDate(item.lastObservedAt)) + '</dd>' +
      '<dt>Occurrences</dt><dd>' + escapeHtml(item.occurrenceCount) + '</dd>' +
      '<dt>Last observed assignment scope</dt><dd>' + (item.lastHasUserBranchAssignment ? "Assigned in user_stores" : "Not assigned in user_stores") + '</dd>' +
      '<dt>Branch manager assignment</dt><dd>' + escapeHtml(item.lastBranchManagerId || "No Manager assigned") + '</dd></dl>' +
      (readonly ? "<p>This issue is resolved and read-only.</p>" : renderForms()) +
      '<h3>Review history</h3>' + renderEvents(events) + '</div></section>';
  }

  function renderForms() {
    return '' +
      '<form data-issue-review><h3>Record review</h3><label>Required review reason<textarea name="reason" required maxlength="2000"></textarea></label><button type="submit">Record review</button></form>' +
      '<form data-issue-resolve><h3>Resolve issue</h3><label>Resolution<select name="action" required><option value="">Choose resolution</option><option value="assignment_corrected">Assignment corrected</option><option value="false_positive">Confirmed false positive</option></select></label>' +
      '<label>Required resolution reason<textarea name="reason" required maxlength="2000"></textarea></label><button type="submit">Resolve issue</button></form>';
  }

  function renderEvents(events) {
    if (!events.length) return "<p>No review events recorded.</p>";
    return '<ol>' + events.map(function (event) {
      return '<li><strong>' + escapeHtml(event.action) + '</strong> — ' + escapeHtml(event.actorName) +
        ' (' + escapeHtml(event.actorRole) + '), ' + escapeHtml(formatDate(event.createdAt)) +
        (event.resolutionAction ? ' — ' + escapeHtml(event.resolutionAction) : '') +
        '<p>' + escapeHtml(event.reason) + '</p></li>';
    }).join("") + "</ol>";
  }

  function setMessage(root, message) {
    const target = root.querySelector("[data-issue-message]");
    if (target) target.textContent = message || "";
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }
})();
