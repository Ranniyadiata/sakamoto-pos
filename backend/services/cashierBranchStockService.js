function buildCashierBranchStockCatalog(products, stores, excludedStoreId, options) {
  const catalogOptions = options && typeof options === "object" ? options : {};
  const batches = Array.isArray(catalogOptions.batches) ? catalogOptions.batches : [];
  const excludedBranchIds = new Set((Array.isArray(excludedStoreId) ? excludedStoreId : [excludedStoreId])
    .map(Number)
    .filter(function (id) { return Number.isInteger(id) && id > 0; }));
  const branches = (Array.isArray(stores) ? stores : []).map(function (store) {
    return {
      id: Number(store.id),
      name: String(store.name || "")
    };
  }).filter(function (store) {
    return Number.isInteger(store.id) && store.id > 0 && !excludedBranchIds.has(store.id);
  });

  return {
    branches,
    products: (Array.isArray(products) ? products : []).map(function (product) {
      const storeStocks = Array.isArray(product.storeStocks) ? product.storeStocks : [];
      const registeredBranches = branches.map(function (branch) {
        const stock = storeStocks.find(function (entry) {
          return Number(entry.storeId ?? entry.store_id) === branch.id;
        });
        if (!stock) return null;
        return {
          storeId: branch.id,
          storeName: branch.name,
          sellableStock: stock.sellableStock !== null && stock.sellableStock !== undefined
            ? Number(stock.sellableStock)
            : 0,
          lowStock: Number(stock.lowStock ?? stock.low_stock ?? 0),
          price: stock.price !== null && stock.price !== undefined
            ? Number(stock.price)
            : null
        };
      }).filter(Boolean);
      const catalogProduct = {
        id: Number(product.id),
        name: String(product.name || ""),
        category: String(product.category || ""),
        barcode: String(product.barcode || ""),
        productCode: String(product.productCode || ""),
        isAvailable: Boolean(product.isAvailable),
        trackStock: Boolean(product.trackStock),
        stockUnit: String(product.stockUnit || "pcs"),
        branches: registeredBranches
      };
      if (catalogOptions.includeVariants) {
        const registeredBranchIds = new Set(registeredBranches.map(function (branch) {
          return branch.storeId;
        }));
        const variants = (Array.isArray(product.variants) ? product.variants : []).map(function (variant) {
          const variantId = Number(variant.id);
          const variantStocks = variant.stocks && typeof variant.stocks === "object" ? variant.stocks : {};
          const variantStoreStocks = Array.isArray(variant.storeStocks) ? variant.storeStocks : [];
          const priceValue = variant.price ?? variant.sellingPrice ?? variant.selling_price;
          return {
            id: variantId,
            name: String(variant.name || variant.variantName || variant.variant_name || ""),
            barcode: String(variant.barcode || ""),
            price: priceValue === null || priceValue === undefined || priceValue === ""
              ? null
              : Number(priceValue),
            branches: registeredBranches.filter(function (branch) {
              const storeStock = variantStoreStocks.find(function (entry) {
                return Number(entry.storeId ?? entry.store_id) === branch.storeId;
              });
              return Boolean(storeStock);
            }).map(function (branch) {
              const stockValue = variantStocks[String(branch.storeId)];
              const quantity = Number(stockValue === undefined ? 0 : stockValue);
              const storeStock = variantStoreStocks.find(function (entry) {
                return Number(entry.storeId ?? entry.store_id) === branch.storeId;
              });
              const branchPrice = storeStock &&
                (storeStock.sellingPrice ?? storeStock.selling_price);
              return {
                storeId: branch.storeId,
                storeName: branch.storeName,
                sellableStock: Number.isFinite(quantity) ? quantity : 0,
                lowStock: branch.lowStock,
                price: branchPrice !== null && branchPrice !== undefined && branchPrice !== ""
                  ? Number(branchPrice)
                  : priceValue === null || priceValue === undefined || priceValue === ""
                  ? null
                  : Number(priceValue)
              };
            })
          };
        }).filter(function (variant) {
          return Number.isInteger(variant.id) && variant.id > 0 && variant.name && variant.branches.length > 0;
        });
        const variantIds = new Set(variants.map(function (variant) {
          return variant.id;
        }));
        catalogProduct.hasVariants = Boolean(product.hasVariants) || variants.length > 0;
        catalogProduct.variants = variants;
        if (catalogProduct.hasVariants) {
          const availableBranchIds = new Set(variants.reduce(function (branchIds, variant) {
            variant.branches.forEach(function (branch) {
              branchIds.push(branch.storeId);
            });
            return branchIds;
          }, []));
          catalogProduct.branches = registeredBranches.filter(function (branch) {
            return availableBranchIds.has(branch.storeId);
          });
          catalogProduct.isAvailable = Boolean(product.isAvailable);
        }
        catalogProduct.variantBatches = variants.length
          ? batches.filter(function (batch) {
            const batchProductId = Number(batch.productId ?? batch.product_id);
            const batchVariantId = Number(batch.variantId ?? batch.variant_id);
            const batchStoreId = Number(batch.storeId ?? batch.store_id);
            return batchProductId === Number(product.id) &&
              variantIds.has(batchVariantId) &&
              registeredBranchIds.has(batchStoreId);
          }).map(function (batch) {
            return {
              productId: Number(batch.productId ?? batch.product_id),
              variantId: Number(batch.variantId ?? batch.variant_id),
              storeId: Number(batch.storeId ?? batch.store_id),
              stock: Number(batch.stock ?? batch.quantityRemaining ?? batch.quantity_remaining ?? 0),
              unitCost: batch.unitCost ?? batch.unit_cost ?? null,
              expirationDate: batch.expirationDate ?? batch.expiration_date ?? null,
              stockCondition: batch.stockCondition ?? batch.stock_condition ?? "sellable"
            };
          })
          : [];
      }
      return catalogProduct;
    }).filter(function (product) {
      return product.branches.length > 0 && (!product.hasVariants || product.variants.length > 0);
    })
  };
}

module.exports = { buildCashierBranchStockCatalog };
