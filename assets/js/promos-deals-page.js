(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    if (!page) return;

    page.innerHTML = `
      <section class="items-page" aria-label="Promos and deals">
        <div class="items-toolbar">
          <div class="toolbar-group">
            <label class="filter-control" for="promo-type-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path></svg>
              <select class="filter-select" id="promo-type-filter" aria-label="Filter by promo type">
                <option>All Promo Types</option>
                <option>Single Item</option>
                <option>Bundle</option>
                <option>Mix &amp; Match</option>
                <option>Buy X, Get Y</option>
              </select>
            </label>
            <label class="filter-control" for="promo-status-filter">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.3 3.9 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg>
              <select class="filter-select" id="promo-status-filter" aria-label="Filter by promo status">
                <option>All Statuses</option>
                <option>Active</option>
                <option>Scheduled</option>
                <option>Draft</option>
                <option>Ended</option>
              </select>
            </label>
          </div>
        </div>

        <section class="table-panel" aria-label="Promo list">
          <div class="table-header">
            <div class="table-title-group">
              <h1>Promos &amp; Deals</h1>
              <div class="table-count">0 promos</div>
            </div>
            <div class="table-header-actions">
              <label class="search-field" for="promo-search">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
                <input id="promo-search" type="search" placeholder="Search promos" aria-label="Search promos">
              </label>
              <button class="primary-button add-item-button add-promo-button" type="button">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>
                Add Promo
              </button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="items-table promos-table" data-dynamic-table="promos">
              <thead>
                <tr>
                  <th><input type="checkbox" aria-label="Select all promos"></th>
                  <th>Promo Name</th>
                  <th>Type</th>
                  <th>Offer</th>
                  <th>Items</th>
                  <th>Schedule</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody><tr class="empty-row"><td colspan="7"><strong>No promos yet</strong></td></tr></tbody>
            </table>
          </div>

          <div class="table-footer">
            <div class="pager">
              <button class="previous-page" type="button" aria-label="Previous page">Previous</button>
              <button class="next-page" type="button" aria-label="Next page">Next</button>
              <span>Page:</span>
              <input class="small-input" type="text" value="1" aria-label="Current page" readonly>
              <span>of 1</span>
            </div>
            <div class="table-settings">
              <span>Rows per page:</span>
              <select class="rows-select" aria-label="Rows per page">
                <option>10</option>
                <option>25</option>
                <option>50</option>
                <option>100</option>
              </select>
            </div>
          </div>
        </section>
      </section>`;

    page.querySelector(".add-promo-button").addEventListener("click", function () {
      window.location.href = "add-items/add-promo.html";
    });
  });
})();
