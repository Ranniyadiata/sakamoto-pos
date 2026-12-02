(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const page = document.querySelector(".owner-page, .manager-page");
    const params = new URLSearchParams(window.location.search);
    const listId = params.get("id");
    const groupId = params.get("groupId");
    if (!page || (!listId && !groupId) || !window.SakamotoApi) return;

    page.dataset.databaseConnected = "true";
    page.innerHTML = [
      '<section class="manual-purchase-list-details">',
        '<p class="manual-list-message" data-list-message role="status"></p>',
        '<section class="manual-list-card" aria-label="Purchase list details">',
          '<div class="manual-list-topbar">',
            '<button class="manual-list-back" type="button" data-back><span aria-hidden="true">&lsaquo;</span><span>Manual Purchases</span></button>',
            '<div class="manual-list-actions" data-list-actions hidden>',
              '<a class="manual-list-action" data-edit-list href="#">EDIT</a>',
              '<a class="manual-list-action" data-record-purchase href="#">RECORD PURCHASE</a>',
              '<details class="manual-list-more"><summary class="manual-list-action">MORE</summary><div class="manual-list-more-menu" role="menu" aria-label="More purchase list actions"><button type="button" data-download-pdf role="menuitem">Save as PDF</button></div></details>',
            '</div>',
          '</div>',
          '<div class="manual-list-hero"><div><span class="manual-list-eyebrow" data-list-eyebrow>Purchase List</span><h1 data-list-number>Loading...</h1><p class="manual-list-description" data-list-description>Review the shopping plan. Stock changes only after you record the actual purchase.</p></div><span class="manual-list-badge" data-list-status>Loading</span></div>',
          '<div class="manual-list-metadata"><div><span>Branch</span><strong data-list-store>—</strong></div><div><span>Created</span><strong data-list-created>—</strong></div><div><span>Created By</span><strong data-list-creator>—</strong></div><div><span>Total Qty to Buy</span><strong data-list-quantity>—</strong></div></div>',
          '<p class="manual-list-notes" data-list-notes hidden></p>',
          '<div class="manual-list-table-wrap"><table class="manual-list-items"><thead><tr data-list-headings><th>Item</th><th>Final Qty Purchased</th><th>Salable Purchase Qty</th><th>Damaged Qty</th><th>Expired Qty</th><th>Planned Qty to Buy</th><th>Initial Unit Cost</th><th>Actual Unit Cost</th><th>Amount</th><th>Final Amount</th></tr></thead><tbody data-list-items><tr><td colspan="10">Loading list items...</td></tr></tbody></table></div>',
          '<section class="manual-list-summary" aria-label="Purchase list summary"><div class="manual-list-summary-heading"><span>Summary</span><span>Value</span></div><dl class="manual-list-summary-rows" data-summary-rows><div><dt data-summary-item-label>Items</dt><dd data-summary-items>—</dd></div><div><dt>Total Qty to Buy</dt><dd data-summary-quantity>—</dd></div><div class="manual-list-summary-total"><dt>Estimated Planned Cost</dt><dd data-summary-cost>—</dd></div></dl><p class="manual-list-summary-note">Estimated from the planned quantities and unit costs. Actual purchase costs may differ.</p></section>',
          '<section class="manual-list-group-branches" data-group-branches aria-label="Branch purchase lists" hidden></section>',
        '</section>',
        '<section class="manual-list-calculation" data-list-calculation aria-label="Purchase list calculation" hidden></section>',
        '<p class="manual-list-actual-purchase" data-actual-purchase hidden></p>',
      '</section>'
    ].join("");

    addStyles();
    const message = page.querySelector("[data-list-message]");
    const actions = page.querySelector("[data-list-actions]");
    const groupBranches = page.querySelector("[data-group-branches]");
    groupBranches.addEventListener("click", async function (event) {
      const button = event.target.closest("[data-download-branch-pdf]");
      if (!button) return;
      button.disabled = true;
      try {
        await window.SakamotoApi.downloadManualPurchaseListPdf(button.dataset.downloadBranchPdf);
      } catch (error) {
        showMessage(error.message || "Unable to download the branch purchase list PDF.", true);
      } finally {
        button.disabled = false;
      }
    });
    page.querySelector("[data-back]").addEventListener("click", function () {
      window.location.href = "manual-purchase-history.html";
    });
    page.querySelector("[data-download-pdf]").addEventListener("click", async function () {
      const button = page.querySelector("[data-download-pdf]");
      page.querySelector(".manual-list-more").open = false;
      button.disabled = true;
      try {
        await window.SakamotoApi.downloadManualPurchaseListPdf(listId);
      } catch (error) {
        showMessage(error.message || "Unable to download the purchase list PDF.", true);
      } finally {
        button.disabled = false;
      }
    });

    load();

    async function load() {
      try {
        page.querySelector(".manual-purchase-list-details").dataset.groupedList = groupId ? "true" : "false";
        const result = groupId
          ? await window.SakamotoApi.getManualPurchaseListGroup(groupId)
          : await window.SakamotoApi.getManualPurchaseList(listId);
        const group = result.manualPurchaseListGroup;
        const list = group ? group.lists[0] : result.manualPurchaseList;
        if (!list) throw new Error("The purchase list was not found.");
        const lists = group ? group.lists : [list];
        const hasRemainingQuantity = function (branchList) {
          return (branchList.items || []).some(function (item) {
            return Number(item.remainingQuantity || 0) > 0;
          });
        };
        const hasPriorPurchase = function (branchList) {
          return Number(branchList.actualPurchaseId || 0) > 0 ||
            (branchList.items || []).some(function (item) {
              return Number(item.actualQuantity || 0) > 0;
            });
        };
        const items = lists.flatMap(function (branchList) {
          return branchList.items.map(function (item) {
            return Object.assign({ branchName: branchList.storeName }, item);
          });
        });
        const hasRecordedPurchase = items.some(function (item) {
          return Number(item.actualQuantity || 0) > 0;
        });
        page.querySelector("[data-list-eyebrow]").textContent = group ? "Grouped Purchase Plan" : "Purchase List";
        page.querySelector("[data-list-number]").textContent = group ? group.groupNumber : list.listNumber;
        page.querySelector("[data-list-description]").textContent = group
          ? "Review the branch allocations. Each branch has its own purchase list and inventory status."
          : "Review the shopping plan. Stock changes only after you record the actual purchase.";
        page.querySelector("[data-list-store]").textContent = group
          ? lists.length + " branches"
          : list.storeName || "—";
        page.querySelector("[data-list-created]").textContent = formatDate(group ? group.createdAt : list.createdAt);
        page.querySelector("[data-list-creator]").textContent = (group ? group.createdBy : list.createdBy) || "—";
        const totalQuantity = group ? group.totalPlannedQuantity : list.totalPlannedQuantity;
        page.querySelector("[data-list-quantity]").textContent = formatQuantity(totalQuantity);
        const isCompletedPurchase = !group && String(list.status || "") === "completed";
        if (isCompletedPurchase) {
          page.querySelector(".manual-list-metadata>div:nth-child(4) span").textContent = "Total Qty Purchased";
          page.querySelector(".manual-list-summary-rows>div:nth-child(2) dt").textContent = "Total Qty Purchased";
          page.querySelector(".manual-list-summary-total dt").textContent = "Actual Purchase Cost";
          page.querySelector("[data-list-headings]").innerHTML =
            "<th>Item</th><th>Final Qty Purchased</th><th>Salable Purchase Qty</th><th>Damaged Qty</th><th>Expired Qty</th><th>Planned Qty to Buy</th><th>Initial Unit Cost</th><th>Actual Unit Cost</th><th>Amount</th><th>Final Amount</th>";
        }
        page.querySelector("[data-summary-item-label]").textContent = group ? "Branch Item Allocations" : "Items";
        page.querySelector("[data-summary-items]").textContent = String(items.length);
        page.querySelector("[data-summary-quantity]").textContent = formatQuantity(totalQuantity);
        const plannedCost = group ? Number(group.estimatedCost || 0) : items.reduce(function (total, item) {
          return total + Number(item.plannedQuantity || 0) * Number(item.unitCost || 0);
        }, 0);
        page.querySelector("[data-summary-cost]").textContent = formatPeso(
          plannedCost
        );
        const receiptSummary = (group ? group.receiptSummary : list.receiptSummary) || {};
        if (hasRecordedPurchase) {
          const summary = receiptSummary;
          page.querySelector("[data-summary-rows]").innerHTML =
            "<div><dt>Initial Planned Cost</dt><dd>" + escapeHtml(formatOptionalPeso(summary.initialPlannedCost)) + "</dd></div>" +
            "<div><dt>Final Purchase Cost</dt><dd>" + escapeHtml(formatPeso(summary.finalPurchaseCost)) + "</dd></div>" +
            "<div><dt>Salable Items Value</dt><dd>" + escapeHtml(formatPeso(summary.sellableItemsValue)) + "</dd></div>" +
            "<div><dt>Damaged Items Value" + formatRefundStatus(summary.damagedRefundAmount) + "</dt><dd>" + escapeHtml(formatPeso(summary.damagedItemsValue)) + "</dd></div>" +
            "<div><dt>Expired Items Value" + formatRefundStatus(summary.expiredRefundAmount) + "</dt><dd>" + escapeHtml(formatPeso(summary.expiredItemsValue)) + "</dd></div>" +
            "<div><dt>Returned to Local Grocery</dt><dd>" + escapeHtml(formatQuantity(summary.returnedToLocalGroceryQuantity)) + " units</dd></div>" +
            '<div class="manual-list-summary-exceptions"><dt>Total Exception Items Value</dt><dd>' +
              escapeHtml(formatPeso(summary.totalExceptionItemsValue)) + "</dd></div>" +
            "<div><dt>Total Physical Items Purchased</dt><dd>" + escapeHtml(formatQuantity(summary.totalPhysicalQuantity)) + " units</dd></div>" +
            '<div class="manual-list-summary-total"><dt>Total Purchase Value</dt><dd>' +
              escapeHtml(formatPeso(summary.totalPurchaseValue)) + "</dd></div>";
          page.querySelector(".manual-list-summary-note").hidden = true;
        } else {
          page.querySelector(".manual-list-summary-note").hidden = false;
        }
        const calculation = page.querySelector("[data-list-calculation]");
        if (!calculation) throw new Error("Purchase list calculation panel is missing.");
        calculation.innerHTML = renderPurchaseListCalculation(
          items,
          receiptSummary,
          totalQuantity,
          plannedCost,
          hasRecordedPurchase,
          group ? receiptSummary.returnedToLocalGroceryQuantity : list.returnedToLocalGroceryQuantity
        );
        calculation.hidden = false;
        const statuses = Array.from(new Set(lists.map(function (branchList) {
          return branchList.status;
        })));
        const status = group
          ? statuses.length === 1 ? statuses[0] : "mixed"
          : String(list.status || "planned");
        const statusBadge = page.querySelector("[data-list-status]");
        statusBadge.textContent = status === "planned" ? "Planned" :
          status === "partially_purchased" ? "Partially Purchased" :
          status === "purchased" || status === "completed" ? "Complete" :
          "Mixed";
        if (status !== "mixed") statusBadge.classList.add("manual-list-badge-" + (status === "completed" ? "purchased" : status));
        if ((group && group.notes) || list.notes) {
          const notes = page.querySelector("[data-list-notes]");
          notes.textContent = (group ? group.notes : list.notes) || "";
          notes.hidden = false;
        }
        const itemsBody = page.querySelector("[data-list-items]");
        if (group) {
          page.querySelector("[data-list-headings]").innerHTML =
            "<th>Branch</th><th>Item</th><th>Final Qty Purchased</th><th>Salable Purchase Qty</th><th>Damaged Qty</th><th>Expired Qty</th><th>Planned Qty to Buy</th><th>Initial Unit Cost</th><th>Actual Unit Cost</th><th>Amount</th><th>Final Amount</th>";
        }
        if (!items.length) {
          itemsBody.innerHTML = '<tr><td colspan="' + (group ? "11" : "10") + '">This purchase list has no items.</td></tr>';
        } else if (isCompletedPurchase) {
          itemsBody.innerHTML = items.map(function (item) {
            const sellableQuantity = Math.max(0,
              Number(item.actualQuantity || 0) -
              Number(item.damagedQuantity || 0) -
              Number(item.expiredQuantity || 0));
            return "<tr><td>" + renderListItemName(item) + "</td>" +
              "<td><strong>" + escapeHtml(formatQuantity(item.actualQuantity)) + "</strong></td>" +
              "<td><strong>" + escapeHtml(formatQuantity(sellableQuantity)) + "</strong></td>" +
              "<td>" + escapeHtml(formatQuantity(item.damagedQuantity)) + "</td>" +
              "<td>" + escapeHtml(formatQuantity(item.expiredQuantity)) + "</td>" +
              "<td><strong>" + escapeHtml(formatQuantity(item.plannedQuantity)) + "</strong></td>" +
              "<td>" + escapeHtml(formatPeso(item.unitCost)) + "</td>" +
              "<td>" + escapeHtml(formatPeso(item.actualUnitCost)) + "</td>" +
              "<td><strong>" + escapeHtml(formatPeso(Number(item.plannedQuantity || 0) * Number(item.unitCost || 0))) + "</strong></td>" +
              "<td><strong>" + escapeHtml(formatPeso(item.actualAmount)) + "</strong></td></tr>";
          }).join("");
        } else {
          itemsBody.innerHTML = items.map(function (item) {
            const sellableQuantity = Math.max(0,
              Number(item.actualQuantity || 0) -
              Number(item.damagedQuantity || 0) -
              Number(item.expiredQuantity || 0));
            return (group ? "<td>" + escapeHtml(item.branchName) + "</td>" : "") +
              "<td>" + renderListItemName(item) + "</td>" +
              "<td><strong>" + escapeHtml(formatQuantity(item.actualQuantity)) + "</strong></td>" +
              "<td><strong>" + escapeHtml(formatQuantity(sellableQuantity)) + "</strong></td>" +
              "<td>" + escapeHtml(formatQuantity(item.damagedQuantity)) + "</td>" +
              "<td>" + escapeHtml(formatQuantity(item.expiredQuantity)) + "</td>" +
              "<td><strong>" + escapeHtml(formatQuantity(item.plannedQuantity)) + "</strong></td>" +
              "<td>" + escapeHtml(formatPeso(item.unitCost)) + "</td>" +
              "<td>" + (item.actualUnitCost === null || item.actualUnitCost === undefined
                ? ""
                : escapeHtml(formatPeso(item.actualUnitCost))) + "</td>" +
              "<td><strong>" + escapeHtml(formatPeso(Number(item.plannedQuantity || 0) * Number(item.unitCost || 0))) + "</strong></td>" +
              "<td><strong>" + (item.actualAmount === null || item.actualAmount === undefined
                ? ""
                : escapeHtml(formatPeso(item.actualAmount))) + "</strong></td></tr>";
          }).join("");
        }
        if (group) {
          groupBranches.hidden = false;
          groupBranches.innerHTML = '<h2>Branch Plans</h2><div class="manual-list-branch-cards">' + lists.map(function (branchList) {
            const branchStatus = String(branchList.status || "planned");
            const branchStatusLabel = branchStatus === "purchased" || branchStatus === "completed"
              ? "Complete"
              : branchStatus === "partially_purchased"
                ? "Partially Purchased"
                : branchStatus === "planned"
                  ? "Planned"
                  : branchStatus;
            const branchItems = Array.isArray(branchList.items) ? branchList.items : [];
            const branchHasRemaining = hasRemainingQuantity(branchList);
            const branchCost = branchItems.reduce(function (total, item) {
              return total + item.plannedQuantity * item.unitCost;
            }, 0);
            return '<article class="manual-list-branch-card"><div><h3>' + escapeHtml(branchList.storeName) + '</h3>' +
              '<p>' + escapeHtml(branchList.listNumber) + ' · ' +
                escapeHtml(branchStatusLabel) + '</p>' +
              '<p>' + escapeHtml(formatQuantity(branchList.totalPlannedQuantity)) + ' units · ' + escapeHtml(formatPeso(branchCost)) + '</p></div>' +
              '<div class="manual-list-branch-actions">' +
              (branchStatus === "planned" && !hasPriorPurchase(branchList)
                ? '<a href="manual-purchase-create-list.html?editListId=' + encodeURIComponent(branchList.id) + '">Edit</a>' +
                  '<a href="manual-purchases.html?listId=' + encodeURIComponent(branchList.id) + '">Record Purchase</a>'
                : branchStatus === "partially_purchased" || branchHasRemaining
                  ? '<a href="manual-purchases.html?listId=' + encodeURIComponent(branchList.id) + '">Record Remaining Purchase</a>'
                  : branchStatus === "planned"
                    ? '<a href="manual-purchases.html?listId=' + encodeURIComponent(branchList.id) + '">Record Purchase</a>'
                : "") +
              '<button type="button" data-download-branch-pdf="' + escapeHtml(branchList.id) + '">Download PDF</button></div></article>';
          }).join("") + "</div>";
        } else if (status === "planned" || status === "partially_purchased" || hasRemainingQuantity(list)) {
          actions.hidden = false;
          const editLink = page.querySelector("[data-edit-list]");
          editLink.hidden = status !== "planned" || hasPriorPurchase(list);
          editLink.href = "manual-purchase-create-list.html?editListId=" + encodeURIComponent(list.id);
          const recordLink = page.querySelector("[data-record-purchase]");
          recordLink.textContent = status === "planned" && !hasPriorPurchase(list)
            ? "RECORD PURCHASE"
            : "RECORD REMAINING PURCHASE";
          recordLink.href = "manual-purchases.html?listId=" + encodeURIComponent(list.id);
          if (status === "partially_purchased" && list.actualPurchaseNumber) {
            const recordedPurchase = page.querySelector("[data-actual-purchase]");
            recordedPurchase.textContent = "Partial purchase recorded as " + list.actualPurchaseNumber +
              ". The plan stays open until every planned item quantity is purchased.";
            recordedPurchase.hidden = false;
          }
        } else if (status === "completed") {
          const recordedPurchase = page.querySelector("[data-actual-purchase]");
          recordedPurchase.textContent = "This manual purchase was recorded and inventory was updated from the quantities shown above.";
          recordedPurchase.hidden = false;
        }
      } catch (error) {
        const calculation = page.querySelector("[data-list-calculation]");
        if (calculation) {
          calculation.hidden = true;
          calculation.innerHTML = "";
        }
        showMessage(error.message || "Unable to load the purchase list.", true);
        page.querySelector("[data-list-items]").innerHTML =
          '<tr><td colspan="' + (groupId ? "10" : "9") + '">' +
          escapeHtml(error.message || "Unable to load the purchase list.") + "</td></tr>";
      }
    }

    function showMessage(text, isError) {
      message.textContent = text || "";
      message.classList.toggle("is-error", Boolean(isError));
    }

    function formatQuantity(value) {
      const quantity = Number(value || 0);
      return Number.isInteger(quantity) ? String(quantity) : String(Number(quantity.toFixed(3)));
    }

    function formatPeso(value) {
      return "₱" + Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function renderPurchaseListCalculation(items, summary, totalPlannedQuantity, plannedCost, hasRecordedPurchase, returnedQuantity) {
      const listItems = Array.isArray(items) ? items : [];
      const receiptSummary = summary || {};
      const initialPlannedCost = receiptSummary.initialPlannedCost === null ||
        receiptSummary.initialPlannedCost === undefined
        ? (hasRecordedPurchase ? null : Number(plannedCost || 0))
        : Number(receiptSummary.initialPlannedCost || 0);
      const finalPurchaseCost = Number(receiptSummary.finalPurchaseCost || 0);
      const damagedItemsValue = Number(receiptSummary.damagedItemsValue || 0);
      const expiredItemsValue = Number(receiptSummary.expiredItemsValue || 0);
      const totalExceptionItemsValue = Number(receiptSummary.totalExceptionItemsValue || 0);
      const damagedRefundAmount = Number(receiptSummary.damagedRefundAmount || 0);
      const expiredRefundAmount = Number(receiptSummary.expiredRefundAmount || 0);
      const totalRefundAmount = Number(receiptSummary.totalRefundAmount || damagedRefundAmount + expiredRefundAmount);
      const totalPurchaseValue = Number(receiptSummary.totalPurchaseValue || 0);
      const totalPhysicalQuantity = Number(receiptSummary.totalPhysicalQuantity || 0);
      const formatCost = function (item) {
        return Number(item.plannedQuantity || 0) * Number(item.unitCost || 0);
      };
      const itemName = function (item) {
        return escapeHtml(item.branchName ? item.branchName + " · " + item.productName : item.productName);
      };
      const plannedItemLines = listItems.map(function (item) {
        return "<li>" + itemName(item) + ": " + escapeHtml(formatQuantity(item.plannedQuantity)) +
          " planned × " + escapeHtml(formatPeso(item.unitCost)) + " unit cost = " +
          escapeHtml(formatPeso(formatCost(item))) + "</li>";
      }).join("");
      const purchasedItems = listItems.filter(function (item) {
        return Number(item.actualQuantity || 0) > 0;
      });
      const actualItemLines = purchasedItems.map(function (item) {
        const actualQuantity = Number(item.actualQuantity || 0);
        const actualAmount = Number(item.actualAmount || 0);
        const actualUnitCost = actualQuantity > 0
          ? actualAmount / actualQuantity
          : Number(item.actualUnitCost || 0);
        return "<li>" + itemName(item) + ": " + escapeHtml(formatQuantity(actualQuantity)) +
          " purchased; recorded amount " + escapeHtml(formatPeso(actualAmount)) +
          "; actual unit cost " + escapeHtml(formatPeso(actualUnitCost)) + "</li>";
      }).join("");
      const conditionLines = function (condition) {
        return purchasedItems.map(function (item) {
          const actualQuantity = Number(item.actualQuantity || 0);
          const actualAmount = Number(item.actualAmount || 0);
          const actualUnitCost = actualQuantity > 0
            ? actualAmount / actualQuantity
            : Number(item.actualUnitCost || 0);
          const quantity = Number(item[condition + "Quantity"] || 0);
          return "<li>" + itemName(item) + ": " + escapeHtml(formatQuantity(quantity)) +
            " " + condition + " × actual unit cost " + escapeHtml(formatPeso(actualUnitCost)) +
            " = " + escapeHtml(formatPeso(quantity * actualUnitCost)) + "</li>";
        }).join("");
      };
      const salableItemLines = purchasedItems.map(function (item) {
        const actualQuantity = Number(item.actualQuantity || 0);
        const actualAmount = Number(item.actualAmount || 0);
        const actualUnitCost = actualQuantity > 0
          ? actualAmount / actualQuantity
          : Number(item.actualUnitCost || 0);
        const damagedQuantity = Number(item.damagedQuantity || 0);
        const expiredQuantity = Number(item.expiredQuantity || 0);
        const salableQuantity = Math.max(0, actualQuantity - damagedQuantity - expiredQuantity);
        return "<li>" + itemName(item) + ": max(0, " + escapeHtml(formatQuantity(actualQuantity)) +
          " purchased − " + escapeHtml(formatQuantity(damagedQuantity)) + " damaged − " +
          escapeHtml(formatQuantity(expiredQuantity)) + " expired) = " +
          escapeHtml(formatQuantity(salableQuantity)) + " salable × actual unit cost " +
          escapeHtml(formatPeso(actualUnitCost)) + " = " +
          escapeHtml(formatPeso(salableQuantity * actualUnitCost)) + "</li>";
      }).join("");
      const plannedCostDetails = plannedItemLines ||
        "<li>No items recorded; planned item cost is " + escapeHtml(formatPeso(0)) + ".</li>";
      const initialCostLine = initialPlannedCost === null
        ? "<li><strong>Initial Planned Cost:</strong> Not available because this purchase has no linked planned cost.</li>"
        : "<li><strong>Initial Planned Cost:</strong> Sum of each planned quantity × initial unit cost = " +
          escapeHtml(formatPeso(initialPlannedCost)) + "<ul>" + plannedCostDetails + "</ul></li>";

      if (!hasRecordedPurchase) {
        return "<h3>How the totals are calculated</h3><ul>" + initialCostLine +
          "<li><strong>Final Purchase Cost:</strong> " + escapeHtml(formatPeso(0)) +
          " so far. No actual purchase has been recorded yet.</li>" +
          "<li><strong>Salable, damaged, expired, and refund values:</strong> No actual purchase data to calculate yet.</li>" +
          "<li><strong>Total Qty to Buy:</strong> " + escapeHtml(formatQuantity(totalPlannedQuantity)) +
          " planned units.</li></ul>";
      }

      return "<h3>How the totals are calculated</h3><ul>" + initialCostLine +
        "<li><strong>Final Purchase Cost:</strong> Sum of recorded item amounts = " +
        escapeHtml(formatPeso(finalPurchaseCost)) +
        "<ul>" + (actualItemLines || "<li>No purchased item quantities were recorded yet.</li>") + "</ul></li>" +
        "<li><strong>Salable Items Value:</strong> Sum of max(0, purchased quantity − damaged quantity − expired quantity) × actual unit cost = " +
        escapeHtml(formatPeso(receiptSummary.sellableItemsValue)) +
        (salableItemLines ? "<ul>" + salableItemLines + "</ul>" : "<p>There are no purchased items to include in the salable value calculation yet.</p>") +
        "</li>" +
        "<li><strong>Damaged Items Value:</strong> Damaged quantity × actual unit cost = " +
        escapeHtml(formatPeso(damagedItemsValue)) +
        (conditionLines("damaged").length ? "<ul>" + conditionLines("damaged") + "</ul>" : "") + "</li>" +
        "<li><strong>Expired Items Value:</strong> Expired quantity × actual unit cost = " +
        escapeHtml(formatPeso(expiredItemsValue)) +
        (conditionLines("expired").length ? "<ul>" + conditionLines("expired") + "</ul>" : "") + "</li>" +
        "<li><strong>Total Exception Items Value:</strong> " + escapeHtml(formatPeso(damagedItemsValue)) +
        " damaged + " + escapeHtml(formatPeso(expiredItemsValue)) + " expired = " +
        escapeHtml(formatPeso(totalExceptionItemsValue)) + ".</li>" +
        "<li><strong>Returned to Local Grocery:</strong> " +
        escapeHtml(formatQuantity(returnedQuantity)) + " physical units returned; this quantity is tracked separately from refunds.</li>" +
        "<li><strong>Total Purchase Value:</strong> max(0, " + escapeHtml(formatPeso(finalPurchaseCost)) +
        " final purchase cost − " + escapeHtml(formatPeso(totalRefundAmount)) +
        " supplier refunds) = " + escapeHtml(formatPeso(totalPurchaseValue)) + ".</li>" +
        "<li><strong>Total Physical Items Purchased:</strong> " +
        escapeHtml(formatQuantity(totalPhysicalQuantity)) + " units, including damaged and expired items.</li></ul>";
    }

    function formatOptionalPeso(value) {
      return value === null || value === undefined ? "—" : formatPeso(value);
    }

    function formatRefundStatus(amount) {
      const refundAmount = Number(amount || 0);
      return refundAmount > 0
        ? ' <span class="manual-list-refund-status">[Refunded: ' + escapeHtml(formatPeso(refundAmount)) + "]</span>"
        : "";
    }

    function formatDate(value) {
      if (!value) return "—";
      const date = new Date(String(value).slice(0, 10) + "T00:00:00");
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-PH");
    }

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
      });
    }

    function renderListItemName(item) {
      return '<div class="manual-list-item-name"><strong>' + escapeHtml(item.productName) + '</strong>' +
        (item.variantName ? '<span>Variant: ' + escapeHtml(item.variantName) + "</span>" : "") +
        "</div>";
    }

    function addStyles() {
      const style = document.createElement("style");
      style.textContent = `
        .manual-purchase-list-details{display:grid;gap:18px;min-width:0;margin-top:24px!important}.manual-list-message{min-height:18px;margin:0;color:#b42318}.manual-list-message:empty{display:none}
        .manual-list-card{overflow:hidden;background:#fff;border:1px solid #d5d7db;border-radius:6px;box-shadow:0 1px 3px rgba(17,24,39,.08)}.manual-list-topbar{min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 20px;border-bottom:1px solid #e5e7eb}.manual-list-back,.manual-list-action{min-height:38px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:0 8px;border:0;background:transparent;color:#111827;font:inherit;font-size:.9rem;font-weight:900;text-decoration:none;white-space:nowrap;cursor:pointer}.manual-list-back:hover,.manual-list-action:hover{background:#f3f5f7}.manual-list-back{margin-left:-8px}.manual-list-actions{display:flex;align-items:center;gap:14px}.manual-list-actions[hidden]{display:none}.manual-list-hero{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding:28px 24px 20px}.manual-list-hero h1{margin:0;color:#111827;font-size:1.75rem;font-weight:700;overflow-wrap:anywhere}.manual-list-eyebrow{color:#667085;font-size:.78rem;font-weight:800;text-transform:uppercase;letter-spacing:.04em}.manual-list-description{margin:8px 0 0;color:#667085;font-size:.9rem}
        .manual-list-badge{display:inline-flex;padding:6px 12px;border-radius:20px;background:#fff2cc;color:#8a4b08;font-size:.82rem;font-weight:800}.manual-list-badge-partially_purchased{background:#eaf2ff;color:#175cd3}.manual-list-badge-purchased{background:#e8f5ed;color:#267348}
        .manual-list-metadata{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;padding:18px 24px 22px}.manual-list-metadata div{display:grid;gap:5px}.manual-list-metadata span{color:#667085;font-size:.78rem}.manual-list-metadata strong{color:#20242a;font-size:.94rem}.manual-list-notes{margin:16px 24px;padding:12px 14px;background:#f8fafc;color:#344054;white-space:pre-wrap}
        .manual-list-table-wrap{width:100%;min-width:0;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}.manual-list-items{width:100%;min-width:780px;border-collapse:collapse}.manual-list-items th,.manual-list-items td{padding:12px 14px;border-top:1px solid #e5e7eb;text-align:left;white-space:nowrap}.manual-purchase-list-details:not([data-grouped-list=true]) .manual-list-items th:nth-child(2),.manual-purchase-list-details:not([data-grouped-list=true]) .manual-list-items td:nth-child(2),.manual-purchase-list-details:not([data-grouped-list=true]) .manual-list-items th:nth-child(3),.manual-purchase-list-details:not([data-grouped-list=true]) .manual-list-items td:nth-child(3),.manual-purchase-list-details[data-grouped-list=true] .manual-list-items th:nth-child(3),.manual-purchase-list-details[data-grouped-list=true] .manual-list-items td:nth-child(3),.manual-purchase-list-details[data-grouped-list=true] .manual-list-items th:nth-child(4),.manual-purchase-list-details[data-grouped-list=true] .manual-list-items td:nth-child(4),.manual-list-items th:nth-last-child(-n+4),.manual-list-items td:nth-last-child(-n+4){text-align:center}.manual-list-items thead th{border-top:0}.manual-list-items th{background:#fff1f3;color:#b4233b;font-size:.82rem}.manual-list-items td{color:#344054;font-size:.9rem}.manual-list-item-name{display:grid;gap:4px;white-space:normal}.manual-list-item-name span{color:#667085;font-size:.78rem;font-weight:700}
        .manual-list-items{min-width:1400px}.manual-list-items th:first-child,.manual-list-items td:first-child{min-width:240px}.manual-purchase-list-details[data-grouped-list=true] .manual-list-items{min-width:1560px}.manual-purchase-list-details[data-grouped-list=true] .manual-list-items th:first-child,.manual-purchase-list-details[data-grouped-list=true] .manual-list-items td:first-child{min-width:160px}.manual-purchase-list-details[data-grouped-list=true] .manual-list-items th:nth-child(2),.manual-purchase-list-details[data-grouped-list=true] .manual-list-items td:nth-child(2){min-width:240px}
        .manual-list-summary{border-top:1px solid #e5e7eb;padding:14px 0 20px}.manual-list-summary-heading,.manual-list-summary-rows>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,.65fr);align-items:center}.manual-list-summary-heading{min-height:47px;padding:11px 14px;background:#fff1f3;color:#e11d48;font-size:.9rem;font-weight:700}.manual-list-summary-heading span:last-child{text-align:right}.manual-list-summary-rows{margin:0}.manual-list-summary-rows>div{min-height:45px;padding:11px 14px;border-bottom:1px solid #e5e7eb}.manual-list-summary-rows dt,.manual-list-summary-rows dd{color:#111827;font-size:.9rem;font-weight:400}.manual-list-summary-rows dd{margin:0;text-align:right;white-space:nowrap}.manual-list-refund-status{margin-left:5px;color:#687280;font-size:.8rem;font-weight:600;white-space:nowrap}.manual-list-summary-rows .manual-list-summary-exceptions{background:#fff1f3}.manual-list-summary-rows .manual-list-summary-exceptions dt,.manual-list-summary-rows .manual-list-summary-exceptions dd,.manual-list-summary-rows .manual-list-summary-total dt,.manual-list-summary-rows .manual-list-summary-total dd{font-weight:800}.manual-list-summary-rows .manual-list-summary-total{border-top:2px solid #f1c4cc}.manual-list-summary-note{margin:10px 14px 0;color:#687280;font-size:.8rem;line-height:1.4}
        .manual-list-group-branches[hidden]{display:none!important}.manual-list-group-branches{padding:18px 24px 24px;border-top:1px solid #e5e7eb}.manual-list-group-branches h2{margin:0 0 12px;color:#20242a;font-size:1rem}.manual-list-branch-cards{display:grid;gap:10px}.manual-list-branch-card{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px;border:1px solid #e5e7eb;border-radius:4px}.manual-list-branch-card h3{margin:0;color:#20242a;font-size:.92rem}.manual-list-branch-card p{margin:5px 0 0;color:#667085;font-size:.82rem}.manual-list-branch-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.manual-list-branch-actions a,.manual-list-branch-actions button{padding:8px 10px;border:1px solid #d5d7db;border-radius:3px;background:#fff;color:#20242a;font:inherit;font-size:.8rem;text-decoration:none;cursor:pointer}.manual-list-branch-actions a:hover,.manual-list-branch-actions button:hover{background:#f3f5f7}
        .manual-list-more{position:relative}.manual-list-more summary{list-style:none}.manual-list-more summary::-webkit-details-marker{display:none}.manual-list-more-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:30;box-sizing:border-box;width:220px;min-width:150px;display:grid;gap:2px;padding:6px;border:1px solid #dde1e6;border-radius:6px;background:#fff;box-shadow:0 12px 28px rgba(17,24,39,.16)}.manual-list-more-menu button{box-sizing:border-box;width:100%;min-width:max-content;min-height:36px;padding:0 10px;border:0;border-radius:4px;background:transparent;color:#111827;font:inherit;font-size:.88rem;font-weight:800;text-align:left;white-space:nowrap;cursor:pointer}.manual-list-more-menu button:hover{background:#f3f5f7}
        .manual-list-calculation{display:grid;gap:8px;margin:0;padding:14px 16px;border:1px solid #f5d6a5;border-radius:8px;background:#fff8eb;color:#694b1c;font-size:.88rem;line-height:1.5}.manual-list-calculation h3,.manual-list-calculation p,.manual-list-calculation ul{margin:0}.manual-list-calculation h3,.manual-list-calculation strong{color:#50370f}.manual-list-calculation h3{font-size:.92rem}.manual-list-calculation ul{display:grid;gap:4px;padding-left:20px}.manual-list-calculation[hidden]{display:none}
        .manual-list-actual-purchase{margin:0;padding:14px 16px;border:1px solid #b7dfc5;border-radius:6px;background:#e8f5ed;color:#267348;font-weight:700}
        @media(max-width:760px){.manual-purchase-list-details{margin-top:14px!important}.manual-list-topbar{align-items:stretch;flex-direction:column;padding:10px 12px}.manual-list-back{align-self:flex-start;min-height:32px}.manual-list-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;width:100%}.manual-list-action{min-width:0;min-height:36px;padding:0 4px;border:1px solid #e5e7eb;border-radius:6px;font-size:.72rem}.manual-list-more{min-width:0}.manual-list-more>.manual-list-action{width:100%}.manual-list-hero{gap:14px;padding:20px 16px}.manual-list-hero h1{font-size:1.35rem}.manual-list-metadata{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:16px}.manual-list-notes{margin:14px 16px}.manual-list-more-menu{left:auto;right:0;width:min(220px,calc(100vw - 48px))}.manual-list-branch-card{align-items:stretch;flex-direction:column}.manual-list-branch-actions{gap:6px}.manual-list-branch-actions a,.manual-list-branch-actions button{flex:1;text-align:center}}
        @media(max-width:420px){.manual-list-hero{flex-direction:column}.manual-list-badge{align-self:flex-start}}
      `;
      document.head.appendChild(style);
    }
  });
})();