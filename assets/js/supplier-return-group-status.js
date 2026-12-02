(function (root, factory) {
  const status = factory();
  if (typeof module === "object" && module.exports) module.exports = status;
  if (root) root.SakamotoSupplierReturnStatus = status;
})(typeof window === "undefined" ? null : window, function () {
  function isClaimComplete(claim) {
    const quantity = Number(claim.quantity || 0);
    if (claim.status === "replaced") {
      return Number(claim.replacementQuantity || 0) + 0.0001 >= quantity;
    }
    if (claim.status === "refunded") {
      const expectedRefund = Math.round(quantity * Number(claim.unitCost || 0) * 100) / 100;
      return Number(claim.refundAmount || 0) + 0.005 >= expectedRefund;
    }
    return claim.status === "rejected";
  }

  function groupStatus(claims) {
    if (!claims.length) return "pending";
    if (claims.every(isClaimComplete)) {
      return claims.every(function (claim) { return Boolean(claim.responseCompletedAt); })
        ? "completed"
        : "ready_to_complete";
    }
    if (claims.some(function (claim) {
      return (claim.status === "refunded" && !isClaimComplete(claim)) ||
        (Number(claim.replacementQuantity || 0) > 0 && !isClaimComplete(claim));
    })) return "in_progress";
    const statuses = Array.from(new Set(claims.map(function (claim) { return claim.status; })));
    return statuses.length === 1 ? statuses[0] : "in_progress";
  }

  function outstandingRefund(claims) {
    return claims.reduce(function (total, claim) {
      if (claim.status !== "refunded") return total;
      const expectedRefund = Math.round(Number(claim.quantity || 0) * Number(claim.unitCost || 0) * 100) / 100;
      return total + Math.max(0, expectedRefund - Number(claim.refundAmount || 0));
    }, 0);
  }

  return {
    groupStatus,
    outstandingRefund,
    isClaimComplete
  };
});
