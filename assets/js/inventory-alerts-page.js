(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".inventory-alerts-page");
    if (!page || page.dataset.inventoryAlertsReady === "true" || !window.SakamotoApi) return;
    page.dataset.inventoryAlertsReady = "true";

    const productTableBody = page.querySelector("[data-alerts-body]");
    const productTableHead = page.querySelector(".alert-table thead");
    const tableCount = page.querySelector("[data-alert-table-count]");
    const searchInput = page.querySelector("#alert-search");
    const nearExpiryCount = page.querySelector("[data-near-expiry-count]");
    const expiredCount = page.querySelector("[data-expired-count]");
    const damagedCount = page.querySelector("[data-damaged-count]");
    const missingCount = page.querySelector("[data-missing-count]");
    const missingTotal = page.querySelector("[data-missing-total]");
    const nearExpiryWindow = page.querySelector("[data-near-expiry-window]");
    const paginationHost = page.querySelector("[data-alert-pagination]");
    const dispositionDialog = page.querySelector("[data-alert-disposition-dialog]");
    const dispositionForm = page.querySelector("[data-alert-disposition-form]");
    const actionFeedback = page.querySelector("[data-alert-action-feedback]");
    const alertTypeFilter = page.querySelector("#alert-type-filter");
    if (!productTableBody || !tableCount || !nearExpiryCount || !expiredCount || !nearExpiryWindow || !alertTypeFilter) return;

    let rows = [];
    let variantProductIds = new Set();
    let alertWindowMonths = 3;
    let dateToday = localDateString(new Date());
    let currentPage = 1;
    let rowsPerPage = 10;

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];
      });
    }

    function localDateString(date) {
      return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
      ].join("-");
    }

    function addMonthsClamped(dateString, months) {
      const parts = dateString.split("-").map(Number);
      const year = parts[0];
      const month = parts[1];
      const day = parts[2];
      const targetMonth = month - 1 + months;
      const targetYear = year + Math.floor(targetMonth / 12);
      const normalizedMonth = ((targetMonth % 12) + 12) % 12;
      const lastDayOfMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
      return localDateString(new Date(targetYear, normalizedMonth, Math.min(day, lastDayOfMonth)));
    }

    function normalizeDate(value) {
      const dateString = String(value || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return "";
      const parts = dateString.split("-").map(Number);
      const parsed = new Date(parts[0], parts[1] - 1, parts[2]);
      return parsed.getFullYear() === parts[0] &&
        parsed.getMonth() === parts[1] - 1 &&
        parsed.getDate() === parts[2]
        ? dateString
        : "";
    }

    function formatDate(dateString) {
      const parts = dateString.split("-").map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "2-digit"
      });
    }

    function monthWindowFromSettings(settings) {
      const value = Number(settings && settings.nearExpiryAlertMonths);
      return Number.isInteger(value) && value >= 3 && value <= 6 ? value : 3;
    }

    function branchStocks(product, storeNames) {
      const stockEntries = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      const productBranchIds = Array.isArray(product.storeIds) ? product.storeIds : [];
      const productBranchNames = Array.isArray(product.storeNames) ? product.storeNames : [];
      if (stockEntries.length) {
        return stockEntries.map(function (entry) {
          const storeId = Number(entry.storeId ?? entry.store_id);
          const storeName = String(entry.storeName || entry.store_name ||
            storeNames.get(storeId) ||
            productBranchNames[productBranchIds.findIndex(function (id) { return Number(id) === storeId; })] ||
            "");
          return {
            storeId,
            storeName: storeName || "—",
            stock: Number(entry.inStock ?? entry.in_stock ?? 0),
            stockUnit: product.stockUnit || "pcs"
          };
        }).filter(function (entry) {
          return Number.isFinite(entry.storeId) && entry.storeId > 0 && entry.stock > 0;
        });
      }

      const storeId = Number(productBranchIds[0] || 0);
      if (Number(product.inStock || 0) <= 0) return [];
      return [{
        storeId,
        storeName: String(productBranchNames[0] || product.storeName || product.store || "—"),
        stock: Number(product.inStock),
        stockUnit: product.stockUnit || "pcs"
      }];
    }

    function stockRowsFromProducts(products, branches) {
      const storeNames = new Map((branches || []).map(function (branch) {
        return [Number(branch.id || branch.storeId || branch.store_id), String(branch.name || branch.storeName || branch.store_name || "")];
      }));
      const result = [];
      (products || []).forEach(function (product) {
        const expirationDate = normalizeDate(product.expirationDate || product.expiration_date);
        if (!expirationDate) return;
        if (product.hasVariants && Array.isArray(product.variants) && product.variants.length) {
          product.variants.forEach(function (variant) {
            Object.keys(variant.stocks || {}).forEach(function (storeId) {
              const stock = Number(variant.stocks[storeId] || 0);
              if (stock <= 0) return;
              result.push({
                productName: String(product.name || product.productName || "Unnamed product") + " - " + String(variant.name || "Variant"),
                productId: Number(product.id || product.productId || 0) || null,
                variantId: Number(variant.id) || null,
                storeId: Number(storeId),
                storeName: storeNames.get(Number(storeId)) || "—",
                stock,
                stockUnit: product.stockUnit || "pcs",
                expirationDate,
                type: expirationDate < dateToday ? "expired" : "near-expiry"
              });
            });
          });
          return;
        }
        branchStocks(product, storeNames).forEach(function (stock) {
          result.push({
            productName: String(product.name || product.productName || "Unnamed product"),
            productId: Number(product.id || product.productId || 0) || null,
            variantId: null,
            storeId: stock.storeId,
            storeName: stock.storeName || "—",
            stock: stock.stock,
            stockUnit: stock.stockUnit,
            expirationDate,
            type: expirationDate < dateToday ? "expired" : "near-expiry"
          });
        });
      });
      return result;
    }

    function selectedBranchId() {
      const storeFilter = page.querySelector("#store-filter");
      return storeFilter ? storeFilter.value : "All Branches";
    }

    function alertTypes(row) {
      if (row.type === "missing") return ["missing"];
      if (row.type === "refund-return") return ["refund-return"];
      const types = [];
      if (row.type === "damaged") types.push("damaged");
      if (row.expirationDate) {
        if (row.expirationDate < dateToday) {
          types.push("expired");
        } else if (row.expirationDate <= addMonthsClamped(dateToday, alertWindowMonths)) {
          types.push("near-expiry");
        }
      } else if (row.type === "expired" || row.type === "near-expiry") {
        types.push(row.type);
      }
      return types;
    }

    function filteredRows(type) {
      const selectedBranch = selectedBranchId();
      return rows.filter(function (row) {
        if (selectedBranch !== "all" && selectedBranch !== "All Branches" && selectedBranch !== "All Stores" &&
            String(row.storeId) !== selectedBranch) return false;
        const types = alertTypes(row);
        return type === "all" ? types.length > 0 : types.includes(type);
      });
    }

    function searchFilteredRows(alertRows) {
      const query = String(searchInput && searchInput.value || "").trim().toLowerCase();
      if (!query) return alertRows;
      return alertRows.filter(function (row) {
        return [
          row.productName,
          row.storeName,
          alertLabel(row),
          alertQuantity(row),
          alertDetails(row)
        ].join(" ").toLowerCase().includes(query);
      });
    }

    function updateSummary() {
      nearExpiryCount.textContent = String(filteredRows("near-expiry").length);
      expiredCount.textContent = String(filteredRows("expired").length);
      if (damagedCount) damagedCount.textContent = String(filteredRows("damaged").length);
      const missingRows = filteredRows("missing");
      if (missingCount) missingCount.textContent = String(missingRows.length);
      if (missingTotal) {
        const total = missingRows.reduce(function (sum, row) { return sum + Number(row.estimatedValue || 0); }, 0);
        missingTotal.textContent = "Estimated total value: PHP " + total.toLocaleString("en-PH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
      }
      nearExpiryWindow.textContent = "Within the next " + alertWindowMonths + (alertWindowMonths === 1 ? " month" : " months");
    }

    function productGroupKey(row) {
      const productId = Number(row.productId || 0);
      const variantId = Number(row.variantId || 0);
      if (productId > 0) return "product:" + productId + ":variant:" + variantId;
      return "name:" + String(row.productName || "Unnamed product").trim().toLowerCase();
    }

    function groupAlertRows(alertRows) {
      const groups = new Map();
      alertRows.forEach(function (row) {
        const key = productGroupKey(row);
        if (!groups.has(key)) {
          groups.set(key, {
            productName: String(row.productName || "Unnamed product"),
            productId: Number(row.productId || 0),
            variantId: Number(row.variantId || 0),
            alerts: []
          });
        }
        groups.get(key).alerts.push(row);
      });
      return Array.from(groups.values()).sort(function (left, right) {
        if (left.productId > 0 && left.productId === right.productId) {
          const leftUnassigned = !left.variantId && variantProductIds.has(left.productId);
          const rightUnassigned = !right.variantId && variantProductIds.has(right.productId);
          if (leftUnassigned !== rightUnassigned) return leftUnassigned ? 1 : -1;
        }
        return left.productName.localeCompare(right.productName);
      });
    }

    function alertLabel(row) {
      const types = alertTypes(row);
      const labels = [];
      if (types.includes("damaged")) labels.push("Damaged");
      if (types.includes("near-expiry")) labels.push("Near-Expiry");
      if (types.includes("expired")) labels.push("Expired");
      if (types.includes("missing")) labels.push("Missing");
      if (types.includes("refund-return")) labels.push("Refund Return");
      return labels.join(" · ");
    }

    function alertQuantity(row) {
      const quantity = row.type === "missing" ? row.quantity : row.stock;
      return row.type === "missing"
        ? String(quantity) + " missing " + String(row.stockUnit || "pcs")
        : String(quantity) + " " + String(row.stockUnit || "pcs");
    }

    function alertDetails(row) {
      if (row.type === "refund-return") {
        const details = [row.refundReference, row.receiptNumber && "Receipt " + row.receiptNumber, row.refundReason]
          .filter(Boolean);
        if (row.expirationDates) details.push("Original expiry: " + row.expirationDates);
        return details.join(" | ") || "Pending inspection";
      }
      if (row.type === "missing") {
        const source = [row.sourceLabel, row.orderNumber].filter(Boolean).join(" ");
        const value = "Estimated value: PHP " + Number(row.estimatedValue || 0).toLocaleString("en-PH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
        return [source, value].filter(Boolean).join(" · ");
      }
      const details = [];
      if (row.type === "damaged") details.push(row.sourceType || "Damage record");
      if (row.expirationDate) {
        details.push((row.expirationDate < dateToday ? "Expired " : "Expires ") + formatDate(row.expirationDate));
      }
      return details.join(" · ") || "—";
    }

    function alertActionMarkup(row) {
      if (row.type === "missing") return "—";
      return '<button class="alert-action-button" type="button" data-alert-action="' +
        escapeHtml(rowKey(row)) + '"' + ((!row.storeId || (!row.productId && row.type !== "damaged")) ? " disabled" : "") +
        '>Review</button>';
    }

    function totalPages(rowCount) {
      return Math.max(1, Math.ceil(rowCount / rowsPerPage));
    }

    function updatePagination(rowCount) {
      if (!paginationHost) return;
      const previousButton = paginationHost.querySelector("[data-alert-prev]");
      const nextButton = paginationHost.querySelector("[data-alert-next]");
      const pageInput = paginationHost.querySelector("[data-alert-page]");
      const totalLabel = paginationHost.querySelector("[data-alert-total]");
      const pageSizeSelect = paginationHost.querySelector("[data-alert-page-size]");
      const pageCount = totalPages(rowCount);
      currentPage = Math.min(Math.max(currentPage, 1), pageCount);

      if (previousButton) previousButton.disabled = !rowCount || currentPage <= 1;
      if (nextButton) nextButton.disabled = !rowCount || currentPage >= pageCount;
      if (pageInput) pageInput.value = String(currentPage);
      if (totalLabel) totalLabel.textContent = "of " + pageCount;
      if (pageSizeSelect) {
        pageSizeSelect.value = String(rowsPerPage);
        pageSizeSelect.disabled = !rowCount;
      }
    }

    function actionLabel(action) {
      return {
        salable: "Return to Salable Stock",
        damaged: "Mark as Damaged",
        donation: "Donate / Give Away",
        disposal: "Dispose / For Disposal"
      }[action] || action;
    }

    function rowKey(row) {
      if (row.type === "refund-return") return "refund-return:" + row.sourceId;
      return row.type === "damaged" || row.type === "missing"
        ? row.id
        : "batch:" + row.batchId;
    }

    function showDispositionDialog(row) {
      if (!dispositionDialog || !dispositionForm) return;
      const actionSelect = dispositionForm.querySelector("[name='action']");
      const quantityInput = dispositionForm.querySelector("[name='quantity']");
      const safetyRow = dispositionForm.querySelector("[data-disposition-safety-row]");
      const safetyInput = dispositionForm.querySelector("[name='safetyConfirmed']");
      const rowKeyInput = dispositionForm.querySelector("[name='rowKey']");
      const title = dispositionForm.querySelector("[data-disposition-title]");
      const description = dispositionForm.querySelector("[data-disposition-description]");
      const submitButton = dispositionForm.querySelector("[type='submit']");
      const supportsFractionalQuantity = /^(kg|g|l|ml)$/i.test(String(row.stockUnit || "").trim());
      const maxQuantity = supportsFractionalQuantity ? row.stock : Math.floor(row.stock);
      const actions = row.type === "refund-return"
        ? row.isExpired
          ? ["disposal"]
          : ["salable", "damaged", "donation", "disposal"]
        : row.type === "expired"
        ? ["disposal"]
        : row.type === "damaged"
          ? ["donation", "disposal"]
          : ["donation", "disposal"];
      actionSelect.innerHTML = actions.map(function (action) {
        return '<option value="' + action + '">' + escapeHtml(actionLabel(action)) + "</option>";
      }).join("");
      quantityInput.min = supportsFractionalQuantity ? "0.001" : "1";
      quantityInput.max = String(maxQuantity);
      quantityInput.step = supportsFractionalQuantity ? "0.001" : "1";
      quantityInput.value = maxQuantity > 0 ? String(maxQuantity) : "";
      quantityInput.disabled = maxQuantity <= 0;
      quantityInput.dataset.maximum = String(maxQuantity);
      submitButton.disabled = maxQuantity <= 0;
      rowKeyInput.value = rowKey(row);
      title.textContent = "Record action — " + row.productName;
      description.textContent = maxQuantity <= 0 && !supportsFractionalQuantity
        ? "Remaining stock is less than one whole piece. Correct the inventory quantity before recording this action."
        : row.type === "refund-return"
          ? row.isExpired
            ? "The original sale batch is expired. Only disposal is allowed; it cannot be returned to salable stock, marked damaged, or donated."
            : "Inspect the returned item. Return safe items to salable stock, record damaged items separately, or donate/dispose of them without adding salable stock."
        : row.type === "damaged"
        ? "This damaged quantity is tracked separately and will stay excluded from POS/sales."
        : row.type === "expired"
          ? "Expired items cannot be sold, promoted, or donated. Disposal reduces on-hand stock."
          : "Donation or disposal reduces stock.";
      safetyInput.checked = false;
      safetyRow.hidden = !["donation", "salable", "damaged"].includes(actionSelect.value);
      const safetyLabel = safetyRow.querySelector("span");
      if (safetyLabel) safetyLabel.textContent = row.type === "refund-return" && actionSelect.value === "damaged"
        ? "I confirm this returned item was inspected and is damaged."
        : row.type === "refund-return"
          ? "I confirm this returned item was inspected and is safe for the selected action."
          : "I confirm this item is safe and eligible for the selected action.";
      setDialogError("");
      dispositionDialog.showModal();
      quantityInput.focus();
    }

    function setDialogError(message) {
      const error = dispositionForm && dispositionForm.querySelector("[data-disposition-error]");
      if (!error) return;
      error.textContent = message;
      error.hidden = !message;
    }

    function setActionFeedback(message, isError) {
      if (!actionFeedback) return;
      actionFeedback.textContent = message;
      actionFeedback.classList.toggle("is-error", Boolean(isError));
      actionFeedback.hidden = !message;
    }

    if (dispositionForm) {
      dispositionForm.addEventListener("change", function (event) {
        if (event.target.name === "action") {
          const safetyRow = dispositionForm.querySelector("[data-disposition-safety-row]");
          const safetyInput = dispositionForm.querySelector("[name='safetyConfirmed']");
          safetyRow.hidden = !["donation", "salable", "damaged"].includes(event.target.value);
          safetyInput.checked = false;
          const selectedRow = filteredRows(alertTypeFilter.value).find(function (row) {
            return rowKey(row) === dispositionForm.querySelector("[name='rowKey']").value;
          });
          const safetyLabel = safetyRow.querySelector("span");
          if (safetyLabel) safetyLabel.textContent = selectedRow && selectedRow.type === "refund-return" && event.target.value === "damaged"
            ? "I confirm this returned item was inspected and is damaged."
            : selectedRow && selectedRow.type === "refund-return"
              ? "I confirm this returned item was inspected and is safe for the selected action."
              : "I confirm this item is safe and eligible for the selected action.";
          setDialogError("");
        }
      });
      dispositionForm.addEventListener("click", function (event) {
        if (event.target.closest("[data-disposition-cancel]")) {
          dispositionDialog.close();
        }
      });
      dispositionForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const submitButton = dispositionForm.querySelector("[type='submit']");
        const selectedRow = filteredRows(alertTypeFilter.value).find(function (row) {
          return rowKey(row) === dispositionForm.querySelector("[name='rowKey']").value;
        });
        if (!selectedRow) {
          setDialogError("That alert is no longer available. Close this form and refresh.");
          return;
        }
        const action = dispositionForm.querySelector("[name='action']").value;
        const quantity = Number(dispositionForm.querySelector("[name='quantity']").value);
        const safetyConfirmed = dispositionForm.querySelector("[name='safetyConfirmed']").checked;
        const supportsFractionalQuantity = /^(kg|g|l|ml)$/i.test(String(selectedRow.stockUnit || "").trim());
        if (!supportsFractionalQuantity && !Number.isInteger(quantity)) {
          setDialogError("Enter a whole-number quantity for items measured in pieces.");
          return;
        }
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > selectedRow.stock) {
          setDialogError("Enter a quantity within the remaining alert stock.");
          return;
        }
        if (["donation", "salable"].includes(action) && !safetyConfirmed) {
          setDialogError("Confirm the item was inspected and is safe before continuing.");
          return;
        }
        if (action === "damaged" && !safetyConfirmed) {
          setDialogError("Confirm the returned item was inspected and is damaged before continuing.");
          return;
        }
        if (selectedRow.type === "refund-return") {
          if (typeof window.SakamotoApi.saveRefundReturnDisposition !== "function") {
            setDialogError("Refund return actions are unavailable. Refresh Inventory Alerts and try again.");
            return;
          }
          setDialogError("");
          submitButton.disabled = true;
          try {
            const requestId = window.crypto && typeof window.crypto.randomUUID === "function"
              ? window.crypto.randomUUID()
              : "refund-return-" + Date.now() + "-" + Math.random().toString(36).slice(2);
            await window.SakamotoApi.saveRefundReturnDisposition({
              requestId,
              returnId: selectedRow.sourceId,
              action,
              quantity,
              reason: selectedRow.refundReference + " / " + selectedRow.receiptNumber,
              safetyConfirmed
            });
            dispositionDialog.close();
            dispositionForm.reset();
            setActionFeedback("Refund return action recorded successfully.", false);
            await loadAlerts();
          } catch (error) {
            setDialogError(error && error.message || "Unable to record this refund return action.");
          } finally {
            submitButton.disabled = false;
          }
          return;
        }
        if (typeof window.SakamotoApi.saveInventoryAlertDisposition !== "function") {
          setDialogError("Inventory alert actions are unavailable. Restart the POS server if this API was just added.");
          return;
        }
        setDialogError("");
        submitButton.disabled = true;
        try {
          const requestId = window.crypto && typeof window.crypto.randomUUID === "function"
            ? window.crypto.randomUUID()
            : "alert-" + Date.now() + "-" + Math.random().toString(36).slice(2);
          await window.SakamotoApi.saveInventoryAlertDisposition({
            requestId,
            alertType: selectedRow.type,
            sourceType: selectedRow.sourceType,
            sourceId: selectedRow.sourceId,
            batchId: selectedRow.batchId,
            productId: selectedRow.productId,
            variantId: selectedRow.variantId || null,
            storeId: selectedRow.storeId,
            stockUnit: selectedRow.stockUnit,
            action,
            quantity,
            reason: action === "donation" ? "Donation / Give Away" : "Inventory Disposition",
            safetyConfirmed
          });
          dispositionDialog.close();
          dispositionForm.reset();
          setActionFeedback("Action recorded successfully.", false);
          await loadAlerts();
        } catch (error) {
          setDialogError(error && error.message || "Unable to record this action.");
        } finally {
          submitButton.disabled = false;
        }
      });
    }

    function initializePagination() {
      if (!paginationHost || paginationHost.dataset.alertPaginationReady === "true") return;
      paginationHost.dataset.alertPaginationReady = "true";
      paginationHost.dataset.pagination = "manual";
      paginationHost.classList.add("table-footer", "table-pagination");
      paginationHost.innerHTML = [
        '<div class="pager table-pagination-pager">',
          '<button class="table-pagination-button previous-page" type="button" aria-label="Previous page" data-alert-prev>Previous</button>',
          '<button class="table-pagination-button next-page" type="button" aria-label="Next page" data-alert-next>Next</button>',
          '<span>Page:</span>',
          '<input class="small-input page-input" type="text" inputmode="numeric" value="1" aria-label="Current page" data-alert-page>',
          '<span data-alert-total>of 1</span>',
        '</div>',
        '<label class="table-settings table-pagination-size">',
          '<span>Rows per page:</span>',
          '<select class="rows-select" aria-label="Rows per page" data-alert-page-size>',
            '<option value="10">10</option>',
            '<option value="25">25</option>',
            '<option value="50">50</option>',
            '<option value="100">100</option>',
          '</select>',
        '</label>'
      ].join("");

      paginationHost.addEventListener("click", function (event) {
        const previousButton = event.target.closest("[data-alert-prev]");
        const nextButton = event.target.closest("[data-alert-next]");
        if (previousButton && !previousButton.disabled) {
          currentPage -= 1;
          renderRows();
        }
        if (nextButton && !nextButton.disabled) {
          currentPage += 1;
          renderRows();
        }
      });
      paginationHost.addEventListener("change", function (event) {
        const pageInput = event.target.closest("[data-alert-page]");
        const pageSizeSelect = event.target.closest("[data-alert-page-size]");
        if (pageInput) {
          currentPage = Math.min(
            Math.max(Number(pageInput.value) || 1, 1),
            totalPages(groupAlertRows(filteredRows(alertTypeFilter.value)).length)
          );
          renderRows();
        }
        if (pageSizeSelect) {
          rowsPerPage = Number(pageSizeSelect.value) || 10;
          currentPage = 1;
          renderRows();
        }
      });
    }

    function renderRows() {
      const selectedType = alertTypeFilter.value;
      const selectedLabel = alertTypeFilter.selectedOptions[0]
        ? alertTypeFilter.selectedOptions[0].textContent
        : "All Alerts";
      const columns = ["Product", "Branch", "Alert", "Qty", "Details", "Action"];
      if (productTableHead) {
        productTableHead.innerHTML = "<tr>" + columns.map(function (column) {
          return "<th>" + escapeHtml(column) + "</th>";
        }).join("") + "</tr>";
      }
      const visibleRows = searchFilteredRows(filteredRows(selectedType));
      const productGroups = groupAlertRows(visibleRows);
      tableCount.textContent = productGroups.length + (productGroups.length === 1 ? " product · " : " products · ") +
        visibleRows.length + (visibleRows.length === 1 ? " alert" : " alerts");
      updateSummary();
      const pageCount = totalPages(productGroups.length);
      currentPage = Math.min(Math.max(currentPage, 1), pageCount);
      const start = (currentPage - 1) * rowsPerPage;
      const pageGroups = productGroups.slice(start, start + rowsPerPage);

      if (!productGroups.length) {
        const emptyLabel = selectedType === "all" ? "alerts" : escapeHtml(selectedLabel) + " alerts";
        productTableBody.innerHTML = '<tr><td colspan="' + columns.length + '">No ' + emptyLabel + " to display.</td></tr>";
      } else {
        productTableBody.innerHTML = pageGroups.map(function (group) {
          const alertCell = function (getValue) {
            return '<div class="alert-cell-list">' + group.alerts.map(function (row) {
              return '<div class="alert-cell-entry">' + getValue(row) + "</div>";
            }).join("") + "</div>";
          };
          const unassignedVariant = !group.variantId && variantProductIds.has(group.productId);
          return "<tr>" +
            '<td>' + escapeHtml(group.productName) +
              (unassignedVariant ? '<small class="alert-unassigned-variant">Variant not assigned</small>' : "") +
              "</td>" +
            "<td>" + alertCell(function (row) { return escapeHtml(row.storeName || "—"); }) + "</td>" +
            "<td>" + alertCell(function (row) { return escapeHtml(alertLabel(row)); }) + "</td>" +
            "<td>" + alertCell(function (row) { return escapeHtml(alertQuantity(row)); }) + "</td>" +
            "<td>" + alertCell(function (row) { return escapeHtml(alertDetails(row)); }) + "</td>" +
            "<td>" + alertCell(alertActionMarkup) + "</td>" +
            "</tr>";
        }).join("");
      }
      updatePagination(productGroups.length);
    }

    productTableBody.addEventListener("click", function (event) {
      const button = event.target.closest("[data-alert-action]");
      if (!button) return;
      const row = filteredRows(alertTypeFilter.value).find(function (entry) {
        return rowKey(entry) === button.dataset.alertAction;
      });
      if (row) showDispositionDialog(row);
    });

    initializePagination();
    page.addEventListener("change", function (event) {
      if (event.target && event.target.id === "store-filter") {
        currentPage = 1;
        renderRows();
      }
    });
    alertTypeFilter.addEventListener("change", function () {
      currentPage = 1;
      renderRows();
    });
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        currentPage = 1;
        renderRows();
      });
    }

    async function loadAlerts() {
      try {
        dateToday = localDateString(new Date());
        if (typeof window.SakamotoApi.getInventoryExpiryBatches !== "function" ||
            typeof window.SakamotoApi.getStoreConfiguration !== "function" ||
            typeof window.SakamotoApi.getInventoryDamageAlerts !== "function" ||
            typeof window.SakamotoApi.getInventoryMissingAlerts !== "function" ||
            typeof window.SakamotoApi.getPendingRefundReturns !== "function" ||
            typeof window.SakamotoApi.getProducts !== "function" ||
            typeof window.SakamotoApi.saveRefundReturnDisposition !== "function" ||
            typeof window.SakamotoApi.saveInventoryAlertDisposition !== "function") {
          throw new Error("Inventory alert data services are unavailable.");
        }
        const results = await Promise.all([
          window.SakamotoApi.getInventoryExpiryBatches().catch(function (error) {
            throw new Error("Expiry batch alerts: " + error.message);
          }),
          window.SakamotoApi.getStoreConfiguration("settings").catch(function (error) {
            throw new Error("Alert settings: " + error.message);
          }),
          window.SakamotoApi.getInventoryDamageAlerts().catch(function (error) {
            throw new Error("Damage alerts: " + error.message + " (restart the POS server if this API was just added).");
          }),
          window.SakamotoApi.getInventoryMissingAlerts().catch(function (error) {
            throw new Error("Missing reports: " + error.message);
          }),
          window.SakamotoApi.getProducts().catch(function (error) {
            throw new Error("Product variants: " + error.message);
          }),
          window.SakamotoApi.getPendingRefundReturns().catch(function (error) {
            throw new Error("Refund returns: " + error.message);
          })
        ]);
        const batches = results[0] && Array.isArray(results[0].batches) ? results[0].batches : [];
        const damageRows = results[2] && Array.isArray(results[2].alerts) ? results[2].alerts : [];
        const missingRows = results[3] && Array.isArray(results[3].alerts) ? results[3].alerts : [];
        const products = results[4] && Array.isArray(results[4].products) ? results[4].products : [];
        const refundReturnRows = results[5] && Array.isArray(results[5].returns) ? results[5].returns : [];
        variantProductIds = new Set(products.filter(function (product) {
          return product && (
            product.hasVariants === true ||
            product.hasVariants === 1 ||
            Number(product.has_variants) === 1
          );
        }).map(function (product) {
          return Number(product.id || product.productId || product.product_id || 0);
        }).filter(function (productId) {
          return productId > 0;
        }));
        alertWindowMonths = monthWindowFromSettings(results[1] && results[1].settings);
        const expiryRows = batches.filter(function (batch) {
          return String(batch.stockCondition || batch.stock_condition || "sellable").toLowerCase() !== "damaged";
        }).map(function (batch) {
          const expirationDate = normalizeDate(batch.expirationDate || batch.expiration_date);
          return {
            batchId: Number(batch.batchId || batch.batch_id),
            productId: Number(batch.productId || batch.product_id || 0) || null,
            variantId: Number(batch.variantId || batch.variant_id || 0) || null,
            productName: String(batch.productName || batch.product_name || "Unnamed product") +
              (batch.variantName || batch.variant_name ? " - " + String(batch.variantName || batch.variant_name) : ""),
            storeId: Number(batch.storeId || batch.store_id || 0),
            storeName: String(batch.storeName || batch.store_name || "—"),
            stock: Number(batch.stock || batch.quantityRemaining || batch.quantity_remaining || 0),
            stockUnit: batch.stockUnit || batch.stock_unit || "pcs",
            expirationDate,
            type: expirationDate < dateToday ? "expired" : "near-expiry"
          };
        }).filter(function (row) {
          return row.batchId > 0 && row.productId && row.storeId > 0 && row.stock > 0 && row.expirationDate;
        });
        const pendingRefundRows = refundReturnRows.map(function (entry) {
          const itemName = String(entry.item_name || "Unnamed product");
          const variantName = String(entry.variant_name || "").trim();
          const productName = variantName && !itemName.toLowerCase().endsWith(" - " + variantName.toLowerCase())
            ? itemName + " - " + variantName
            : itemName;
          return {
            id: "refund-return:" + Number(entry.id),
            sourceId: Number(entry.id),
            refundReference: String(entry.refund_reference || ""),
            receiptNumber: String(entry.receipt_number || ""),
            productId: Number(entry.product_id || 0) || null,
            variantId: Number(entry.variant_id || 0) || null,
            productName,
            storeId: Number(entry.store_id || 0),
            storeName: String(entry.store_name || "â€”"),
            stock: Number(entry.quantity_pending || 0),
            refundedQuantity: Number(entry.quantity_refunded || 0),
            stockUnit: String(entry.stock_unit || "pcs"),
            expirationDates: String(entry.original_expiration_dates || ""),
            isExpired: entry.is_expired === true || Number(entry.is_expired || 0) === 1,
            refundReason: String(entry.refund_reason || ""),
            type: "refund-return",
            sourceType: "Cashier Refund"
          };
        }).filter(function (entry) {
          return entry.sourceId > 0 && entry.storeId > 0 && entry.stock > 0;
        });
        rows = expiryRows.concat(damageRows, missingRows, pendingRefundRows);
        currentPage = 1;
        renderRows();
      } catch (error) {
        tableCount.textContent = "Unable to load";
        productTableBody.innerHTML = '<tr><td colspan="6">' + escapeHtml(error && error.message || "Unable to load inventory alerts.") + "</td></tr>";
        nearExpiryCount.textContent = "—";
        expiredCount.textContent = "—";
        if (damagedCount) damagedCount.textContent = "—";
        if (missingCount) missingCount.textContent = "—";
        if (missingTotal) missingTotal.textContent = "Unable to load estimated value";
        nearExpiryWindow.textContent = "Unable to load alert window";
        updatePagination(0);
        console.error("Unable to load inventory alerts.", error);
      }
    }

    loadAlerts();
    window.addEventListener("sakamoto:inventory-updated", loadAlerts);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoInventoryUpdatedAt") loadAlerts();
    });
  });
})();
