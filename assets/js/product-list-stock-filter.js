(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SakamotoProductListStock = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  function stockRows(product, selectedStoreId) {
    const storeIds = Array.isArray(product && (product.storeIds ?? product.store_ids))
      ? (product.storeIds ?? product.store_ids)
      : [];
    const storeNames = Array.isArray(product && (product.storeNames ?? product.store_names))
      ? (product.storeNames ?? product.store_names)
      : [];
    const storeNameById = new Map(storeIds.map(function (storeId, index) {
      return [String(storeId), String(storeNames[index] ?? "").trim()];
    }));
    const rows = (Array.isArray(product && product.storeStocks) ? product.storeStocks : []).map(function (stock) {
      const existingName = String(stock.storeName ?? stock.store_name ?? "").trim();
      if (existingName) return stock;
      const storeId = String(stock.storeId ?? stock.store_id ?? "");
      const storeName = storeNameById.get(storeId) || "";
      return Object.assign({}, stock, { storeName, store_name: storeName });
    });
    if (isAllStoresSelection(selectedStoreId)) return rows;
    return rows.filter(function (stock) {
      return String(stock.storeId ?? stock.store_id ?? "") === String(selectedStoreId);
    });
  }

  function indexBatchExpiries(batches, today) {
    const indexed = new Map();
    const currentDate = today || new Date();
    const todayString = [
      currentDate.getFullYear(),
      String(currentDate.getMonth() + 1).padStart(2, "0"),
      String(currentDate.getDate()).padStart(2, "0")
    ].join("-");
    (Array.isArray(batches) ? batches : []).forEach(function (batch) {
      const productId = Number(batch.productId ?? batch.product_id ?? 0);
      const storeId = Number(batch.storeId ?? batch.store_id ?? 0);
      const date = String(batch.expirationDate ?? batch.expiration_date ?? "").slice(0, 10);
      const quantity = Number(batch.stock ?? batch.quantityRemaining ?? batch.quantity_remaining ?? 0);
      if (!productId || !storeId || !Number.isFinite(quantity) || quantity <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const key = productId + ":" + storeId;
      const current = indexed.get(key) || { nextExpiry: null, latestExpired: null };
      if (date >= todayString) {
        if (!current.nextExpiry || date < current.nextExpiry) current.nextExpiry = date;
      } else if (!current.latestExpired || date > current.latestExpired) {
        current.latestExpired = date;
      }
      indexed.set(key, current);
    });
    indexed.forEach(function (dates, key) {
      indexed.set(key, dates.nextExpiry || dates.latestExpired);
    });
    return indexed;
  }

  function batchExpiryDate(index, productId, storeId) {
    return index instanceof Map ? index.get(Number(productId) + ":" + Number(storeId)) || null : null;
  }

  function indexVariantBatchValues(batches, today) {
    const indexed = new Map();
    const currentDate = today || new Date();
    const todayString = [
      currentDate.getFullYear(),
      String(currentDate.getMonth() + 1).padStart(2, "0"),
      String(currentDate.getDate()).padStart(2, "0")
    ].join("-");
    (Array.isArray(batches) ? batches : []).forEach(function (batch) {
      const productId = Number(batch.productId ?? batch.product_id ?? 0);
      const variantId = Number(batch.variantId ?? batch.variant_id ?? 0);
      const storeId = Number(batch.storeId ?? batch.store_id ?? 0);
      const quantity = Number(batch.stock ?? batch.quantityRemaining ?? batch.quantity_remaining ?? 0);
      if (!productId || !storeId || !Number.isFinite(quantity) || quantity <= 0) return;

      const key = productId + ":" + variantId + ":" + storeId;
      const current = indexed.get(key) || {
        quantity: 0,
        sellableQuantity: 0,
        expiredQuantity: 0,
        damagedQuantity: 0,
        costQuantity: 0,
        totalCost: 0,
        nextExpiry: null,
        latestExpired: null
      };
      current.quantity += quantity;
      const date = String(batch.expirationDate ?? batch.expiration_date ?? "").slice(0, 10);
      const stockCondition = String(batch.stockCondition ?? batch.stock_condition ?? "sellable").trim().toLowerCase();
      if (stockCondition === "damaged") {
        current.damagedQuantity += quantity;
      } else if (stockCondition === "expired" ||
          stockCondition === "sellable" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < todayString) {
        current.expiredQuantity += quantity;
      } else if (stockCondition === "sellable") {
        current.sellableQuantity += quantity;
      }

      const unitCostValue = batch.unitCost ?? batch.unit_cost;
      const unitCost = Number(unitCostValue);
      if (unitCostValue !== null && unitCostValue !== undefined &&
          String(unitCostValue).trim() !== "" && Number.isFinite(unitCost) && unitCost >= 0) {
        current.costQuantity += quantity;
        current.totalCost += quantity * unitCost;
      }

      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        if (date >= todayString) {
          if (!current.nextExpiry || date < current.nextExpiry) current.nextExpiry = date;
        } else if (!current.latestExpired || date > current.latestExpired) {
          current.latestExpired = date;
        }
      }
      indexed.set(key, current);
    });

    indexed.forEach(function (value, key) {
      indexed.set(key, {
        quantity: value.quantity,
        sellableQuantity: value.sellableQuantity,
        expiredQuantity: value.expiredQuantity,
        damagedQuantity: value.damagedQuantity,
        unitCost: value.costQuantity > 0
          ? Math.round(value.totalCost / value.costQuantity * 100) / 100
          : null,
        expirationDate: value.nextExpiry || value.latestExpired || null
      });
    });
    return indexed;
  }

  function variantBatchValue(index, productId, variantId, storeId, includeUnassigned) {
    if (!(index instanceof Map)) return null;
    const assigned = index.get(Number(productId) + ":" + Number(variantId) + ":" + Number(storeId)) || null;
    if (!includeUnassigned) return assigned;
    const unassigned = index.get(Number(productId) + ":0:" + Number(storeId)) || null;
    if (!assigned) return unassigned;
    if (!unassigned) return assigned;

    const quantity = assigned.quantity + unassigned.quantity;
    const costQuantity = (assigned.unitCost === null ? 0 : assigned.quantity) +
      (unassigned.unitCost === null ? 0 : unassigned.quantity);
    const totalCost = (assigned.unitCost === null ? 0 : assigned.quantity * assigned.unitCost) +
      (unassigned.unitCost === null ? 0 : unassigned.quantity * unassigned.unitCost);
    return {
      quantity,
      sellableQuantity: assigned.sellableQuantity + unassigned.sellableQuantity,
      expiredQuantity: assigned.expiredQuantity + unassigned.expiredQuantity,
      damagedQuantity: assigned.damagedQuantity + unassigned.damagedQuantity,
      unitCost: costQuantity > 0 ? Math.round(totalCost / costQuantity * 100) / 100 : null,
      expirationDate: nearestBatchExpiry(assigned.expirationDate, unassigned.expirationDate)
    };
  }

  function nearestBatchExpiry(first, second) {
    if (!first) return second || null;
    if (!second) return first;
    return String(first) <= String(second) ? first : second;
  }

  function stockQuantity(stock) {
    return Number(stock ? (stock.inStock ?? stock.in_stock ?? 0) : 0);
  }

  function sellableQuantity(product, stock, today) {
    if (stock && stock.sellableStock !== null && stock.sellableStock !== undefined) {
      return stockQuantity({ inStock: stock.sellableStock });
    }
    if (product && product.sellableInStock !== null && product.sellableInStock !== undefined &&
        (!stock || stock.storeId === undefined && stock.store_id === undefined)) {
      return stockQuantity({ inStock: product.sellableInStock });
    }
    return isExpired(product, today) ? 0 : stockQuantity(stock);
  }

  function isOutOfStock(stock) {
    return stockQuantity(stock) <= 0;
  }

  function isLowStock(stock) {
    const inStock = stockQuantity(stock);
    const lowStock = Number(stock ? (stock.lowStock ?? stock.low_stock ?? 0) : 0);
    return lowStock > 0 && inStock <= lowStock;
  }

  function quantityStatus(stock) {
    if (isOutOfStock(stock)) return "out-stock";
    if (isLowStock(stock)) return "low-stock";
    return "in-stock";
  }

  function isExpired(product, today, stock) {
    if (stock && stock.sellableStock !== null && stock.sellableStock !== undefined) {
      return Number(stock.sellableStock || 0) <= 0 && Number(stock.expiredStock || 0) > 0;
    }
    if (product && product.sellableInStock !== null && product.sellableInStock !== undefined) {
      return Number(product.sellableInStock || 0) <= 0 && Number(product.expiredInStock || 0) > 0;
    }
    const expirationDate = String(product && (product.expirationDate ?? product.expiration_date) || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expirationDate)) return false;
    const currentDate = today || new Date();
    const todayString = [
      currentDate.getFullYear(),
      String(currentDate.getMonth() + 1).padStart(2, "0"),
      String(currentDate.getDate()).padStart(2, "0")
    ].join("-");
    return expirationDate < todayString;
  }

  function branchStatuses(product, selectedStoreId) {
    return stockRows(product, selectedStoreId).map(function (stock) {
      return {
        stock,
        status: isExpired(product, undefined, stock) ? "expired" : quantityStatus(Object.assign({}, stock, {
          inStock: sellableQuantity(product, stock)
        }))
      };
    });
  }

  function summarize(product, selectedStoreId) {
    const rows = stockRows(product, selectedStoreId);
    const batchAware = rows.some(function (stock) {
      return stock.sellableStock !== null && stock.sellableStock !== undefined;
    });
    const selectedIsExpired = batchAware
      ? rows.length > 0 && rows.every(function (stock) { return isExpired(product, undefined, stock); })
      : isExpired(product);
    if (selectedIsExpired) {
      return { hasLowStock: false, hasOutOfStock: false, outOfStockBranches: [], rowCount: stockRows(product, selectedStoreId).length };
    }
    if (!product || !product.trackStock) {
      return { hasLowStock: false, hasOutOfStock: false, outOfStockBranches: [], rowCount: 0 };
    }
    if (!rows.length) return aggregateFallback(product);
    return rows.reduce(function (summary, stock) {
      summary.rowCount += 1;
      const sellableStock = Object.assign({}, stock, { inStock: sellableQuantity(product, stock) });
      if (isOutOfStock(sellableStock)) {
        summary.hasOutOfStock = true;
        summary.outOfStockBranches.push({
          storeId: Number(stock.storeId ?? stock.store_id ?? 0) || null,
          storeName: String(stock.storeName ?? stock.store_name ?? "").trim()
        });
      }
      if (isLowStock(sellableStock)) summary.hasLowStock = true;
      return summary;
    }, { hasLowStock: false, hasOutOfStock: false, outOfStockBranches: [], rowCount: 0 });
  }

  function aggregateFallback(product) {
    const inStock = Number(product && (product.inStock ?? product.in_stock) || 0);
    const lowStock = Number(product && (product.lowStock ?? product.low_stock) || 0);
    const hasLowStockFlag = Boolean(product) && (
      Object.prototype.hasOwnProperty.call(product, "hasLowStockBranch") ||
      Object.prototype.hasOwnProperty.call(product, "has_low_stock_branch")
    );
    const hasOutOfStockFlag = Boolean(product) && (
      Object.prototype.hasOwnProperty.call(product, "hasOutOfStockBranch") ||
      Object.prototype.hasOwnProperty.call(product, "has_out_of_stock_branch")
    );
    return {
      hasLowStock: hasLowStockFlag
        ? Boolean(product.hasLowStockBranch ?? product.has_low_stock_branch)
        : lowStock > 0 && inStock <= lowStock,
      hasOutOfStock: hasOutOfStockFlag
        ? Boolean(product.hasOutOfStockBranch ?? product.has_out_of_stock_branch)
        : inStock <= 0,
      outOfStockBranches: Array.isArray(product && (product.outOfStockBranches ?? product.out_of_stock_branches))
        ? (product.outOfStockBranches ?? product.out_of_stock_branches)
        : [],
      rowCount: 0
    };
  }

  function status(product, selectedStoreId, totalActiveBranches) {
    const rows = stockRows(product, selectedStoreId);
    const batchAware = rows.some(function (stock) {
      return stock.sellableStock !== null && stock.sellableStock !== undefined;
    });
    const selectedIsExpired = batchAware
      ? rows.length > 0 && rows.every(function (stock) { return isExpired(product, undefined, stock); })
      : isExpired(product);
    if (selectedIsExpired) {
      return { label: "Expired - Not for Sale", className: "out-stock", rowClass: "out-row" };
    }
    if (!product || !product.trackStock) {
      return { label: "Not tracked", className: "in-stock", rowClass: "" };
    }
    const summary = summarize(product, selectedStoreId);
    if (summary.hasOutOfStock) {
      const allStores = isAllStoresSelection(selectedStoreId);
      const affectedBranches = uniqueAffectedBranches(summary.outOfStockBranches);
      const branchNames = affectedBranches.map(function (branch) { return branch.storeName; });
      const activeBranchCount = Number(totalActiveBranches || 0);
      const allBranchesAffected = allStores && activeBranchCount > 0 && affectedBranches.length === activeBranchCount;
      const branchBadges = allStores && branchNames.length
        ? allBranchesAffected ? ["All Branches"] : branchNames
        : [];
      return {
        label: "Out of Stock",
        displayLabel: "Out of Stock",
        tooltip: "",
        className: "out-stock",
        rowClass: "out-row",
        affectedBranchNames: branchNames,
        branchBadges,
        branchAware: allStores && branchNames.length > 0,
        allBranchesAffected
      };
    }
    if (summary.hasLowStock) {
      return { label: "Low Stock", className: "low-stock", rowClass: "low-row" };
    }
    return { label: "In Stock", className: "in-stock", rowClass: "" };
  }

  function uniqueAffectedBranches(branches) {
    const affected = [];
    const keys = new Set();
    (Array.isArray(branches) ? branches : []).forEach(function (branch) {
      const name = String(branch && (branch.storeName ?? branch.store_name) || "").trim();
      const storeId = Number(branch && (branch.storeId ?? branch.store_id) || 0);
      const key = storeId > 0 ? "id:" + storeId : "name:" + name.toLowerCase();
      if (name && !keys.has(key)) {
        keys.add(key);
        affected.push({ storeId: storeId || null, storeName: name });
      }
    });
    return affected;
  }

  function isAllStoresSelection(selectedStoreId) {
    return !selectedStoreId || selectedStoreId === "All Stores" || selectedStoreId === "All Branches";
  }

  function matches(product, selectedStoreId, selectedStock) {
    if (!selectedStock || selectedStock === "All Statuses") return true;
    const rows = stockRows(product, selectedStoreId);
    const batchAware = rows.some(function (stock) {
      return stock.sellableStock !== null && stock.sellableStock !== undefined;
    });
    const expired = batchAware
      ? rows.length > 0 && rows.every(function (stock) { return isExpired(product, undefined, stock); })
      : isExpired(product);
    if (expired) return selectedStock === "Expired - Not for Sale";
    if (selectedStock === "Expired - Not for Sale") return false;
    const allStores = isAllStoresSelection(selectedStoreId);
    const summary = summarize(product, selectedStoreId);
    if (allStores && selectedStock === "Low Stock") return summary.hasLowStock;
    if (allStores && selectedStock === "Out of Stock") return summary.hasOutOfStock;
    if (allStores && selectedStock === "In Stock") {
      return Boolean(product && product.trackStock) && !summary.hasLowStock && !summary.hasOutOfStock;
    }
    return status(product, selectedStoreId).label === selectedStock;
  }

  function availableStatuses(products, selectedStoreId) {
    const rows = Array.isArray(products) ? products : [];
    const labels = ["In Stock", "Low Stock", "Out of Stock", "Expired - Not for Sale"].filter(function (label) {
      return rows.some(function (product) {
        return matches(product, selectedStoreId || "All Stores", label);
      });
    });
    if (rows.some(function (product) { return status(product, selectedStoreId || "All Stores").label === "Not tracked"; })) {
      labels.push("Not tracked");
    }
    return labels;
  }

  return {
    availableStatuses,
    batchExpiryDate,
    branchStatuses,
    indexBatchExpiries,
    indexVariantBatchValues,
    isExpired,
    matches,
    quantityStatus,
    sellableQuantity,
    status,
    summarize,
    variantBatchValue
  };
});
