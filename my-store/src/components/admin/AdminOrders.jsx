import { useState, useEffect, Fragment } from "react";
import Papa from "papaparse";
import {
  subscribeToOrders,
  updateOrderStatus,
  subscribeToProducts,
  updateProductPriceFromOrder,
} from "../../services/firestoreService";
import {
  buildProductsById,
  calculateOrderProfit,
  parseOrderItems,
} from "../../utils/profitAnalytics";
import {
  ORDER_STATUSES,
  ORDER_STATUS_META,
  getStatusLabel,
  normalizeStatus,
} from "../../services/orderLifecycle";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [savingItem, setSavingItem] = useState(null);
  const [validationError, setValidationError] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const unsubOrders = subscribeToOrders((data) => {
      setOrders(data);
      setLoading(false);
    });
    const unsubProducts = subscribeToProducts((data) => {
      setProducts(data);
    });
    return () => {
      unsubOrders();
      unsubProducts();
    };
  }, []);

  const productsById = buildProductsById(products);

  const handleStatusChange = async (firestoreDocId, newStatus) => {
    setUpdatingId(firestoreDocId);
    setActionError("");
    try {
      await updateOrderStatus(firestoreDocId, newStatus);
    } catch (err) {
      console.error("Failed to update status:", err);
      setActionError("Could not update order status. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSavePrice = async (productId, orderId, newPrice) => {
    const numericPrice = Number(newPrice);
    if (isNaN(numericPrice) || numericPrice < 0) {
      setValidationError("Please enter a valid positive price.");
      return;
    }

    setSavingItem({ orderId, productId });
    setValidationError("");
    setActionError("");
    try {
      await updateProductPriceFromOrder(productId, orderId, numericPrice);
      setEditingItem(null);
    } catch (err) {
      console.error("Failed to save price:", err);
      setActionError(
        err.message || "Could not update item price. Please try again.",
      );
    } finally {
      setSavingItem(null);
    }
  };

  const filteredOrders = orders.filter((order) => {
    const matchStatus =
      filterStatus === "all" ||
      order.status === filterStatus ||
      (filterStatus === "processing" &&
        (order.status === "processing" ||
          order.status === "confirmed" ||
          order.status === "preparing"));

    const searchLower = searchTerm.toLowerCase();
    const disp = (order.displayOrderId || order.orderId || "").toLowerCase();
    const matchSearch =
      (order.id && order.id.toLowerCase().includes(searchLower)) ||
      disp.includes(searchLower) ||
      (order.orderId &&
        String(order.orderId).toLowerCase().includes(searchLower)) ||
      (order.customerName &&
        order.customerName.toLowerCase().includes(searchLower)) ||
      (order.phone && order.phone.includes(searchLower));

    return matchStatus && matchSearch;
  });

  const handleExportCsv = () => {
    const rows = filteredOrders.map((order) => {
      const profit = calculateOrderProfit(order, productsById);
      return {
        OrderID:
          order.trackingNumber ||
          order.displayOrderId ||
          order.orderId ||
          order.id,
        Date: new Date(order.createdAt).toISOString(),
        Customer: order.customerName || "",
        Phone: order.phone || "",
        Email: order.email || "",
        Address: order.address || "",
        PaymentMethod: order.paymentMethod || "Cash on Delivery",
        CouponCode: order.couponCode || "",
        TotalEGP: Number(order.totalPrice || 0),
        CostEGP: profit.cost,
        ProfitEGP: profit.profit,
        Status: normalizeStatus(order.status),
      };
    });
    const csv = Papa.unparse(rows);
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `veltrix-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintInvoice = (order) => {
    const orderCode = escapeHtml(
      order.trackingNumber || order.displayOrderId || order.orderId || order.id,
    );
    const items = parseOrderItems(order.items);
    const rowsHtml = items
      .map((item, idx) => {
        const itemProductId =
          item.productId || item.id || (item.product && item.product.id);
        const dbProduct = productsById.get(itemProductId) || {};
        const qty = Number(item.qty || 1);
        const unitPrice = Number(
          item.price ||
            item.sellPrice ||
            dbProduct.sellPrice ||
            dbProduct.price ||
            0,
        );
        const variantText = [item.selectedColor, item.selectedSize]
          .filter(Boolean)
          .join(" / ");
        return `
          <tr>
            <td>${idx + 1}</td>
            <td>
              <strong>${escapeHtml(item.name || "Item")}</strong>
              ${variantText ? `<div class="sub">${escapeHtml(variantText)}</div>` : ""}
            </td>
            <td class="num">${qty}</td>
            <td class="num">${unitPrice.toLocaleString()} EGP</td>
            <td class="num"><strong>${(unitPrice * qty).toLocaleString()} EGP</strong></td>
          </tr>
        `;
      })
      .join("");

    const printWindow = window.open("", "_blank", "width=820,height=900");
    if (!printWindow) {
      setActionError(
        "Please allow popups in your browser to print the invoice.",
      );
      return;
    }

    printWindow.document.write(`
      <!doctype html>
      <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>Invoice #${orderCode}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0d9488; padding-bottom: 14px; margin-bottom: 20px; }
          .brand { font-size: 22px; font-weight: 800; color: #0d9488; }
          .meta { text-align: right; font-size: 13px; line-height: 1.6; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
          .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 13px; line-height: 1.6; }
          .box-title { font-weight: 700; margin-bottom: 6px; color: #0f766e; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
          th, td { border: 1px solid #e2e8f0; padding: 9px 10px; text-align: left; }
          th { background: #f8fafc; font-weight: 700; }
          .num { text-align: right; }
          .sub { color: #64748b; font-size: 11px; margin-top: 2px; }
          .total-box { margin-top: 16px; text-align: right; font-size: 16px; font-weight: 800; }
          .footer { margin-top: 28px; border-top: 1px dashed #cbd5e1; padding-top: 10px; font-size: 12px; color: #64748b; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="brand">VELTRIX STORE</div>
            <div class="sub">Order Invoice &amp; Packing Slip</div>
          </div>
          <div class="meta">
            <div><strong>Order #:</strong> ${orderCode}</div>
            <div><strong>Date:</strong> ${escapeHtml(new Date(order.createdAt).toLocaleString())}</div>
            <div><strong>Status:</strong> ${escapeHtml(getStatusLabel(normalizeStatus(order.status), "en"))}</div>
          </div>
        </div>
        <div class="grid">
          <div class="box">
            <div class="box-title">Customer &amp; Shipping</div>
            <div><strong>Name:</strong> ${escapeHtml(order.customerName || "")}</div>
            <div><strong>Phone:</strong> ${escapeHtml(order.phone || "")}</div>
            <div><strong>Address:</strong> ${escapeHtml(order.address || "")}</div>
          </div>
          <div class="box">
            <div class="box-title">Payment &amp; Notes</div>
            <div><strong>Method:</strong> ${escapeHtml(order.paymentMethod || "Cash on Delivery")}</div>
            ${order.couponCode ? `<div><strong>Coupon:</strong> ${escapeHtml(order.couponCode)} (-${Number(order.couponDiscount || 0).toLocaleString()} EGP)</div>` : ""}
            ${order.notes ? `<div><strong>Notes:</strong> ${escapeHtml(order.notes)}</div>` : ""}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:42px">#</th>
              <th>Item</th>
              <th class="num" style="width:70px">Qty</th>
              <th class="num" style="width:120px">Unit Price</th>
              <th class="num" style="width:130px">Subtotal</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="total-box">Total: ${Number(order.totalPrice || 0).toLocaleString()} EGP</div>
        <div class="footer">Thank you for shopping with Veltrix!</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary-custom"></div>
      </div>
    );
  }

  return (
    <div>
      {actionError && (
        <div
          className="alert alert-danger d-flex justify-content-between align-items-center py-2 mb-3"
          role="alert"
        >
          <span>{actionError}</span>
          <button
            type="button"
            className="btn-close btn-sm"
            aria-label="Close"
            onClick={() => setActionError("")}
          ></button>
        </div>
      )}
      <div className="row g-3 mb-4 align-items-center">
        <div className="col-md-5">
          <div className="input-group">
            <span className="input-group-text bg-white border-end-0">
              <i className="bi bi-search text-muted"></i>
            </span>
            <input
              type="text"
              className="form-control border-start-0 ps-0"
              placeholder="Search by Order #, Name, or Phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
        <div className="col-md-3">
          <select
            className="form-select"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="preparing">Preparing</option>
            <option value="shipped">Shipped</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
            <option value="returned">Returned</option>
          </select>
        </div>
        <div className="col-md-4 d-flex gap-2 justify-content-md-end align-items-center">
          <span className="badge variant-pill-badge p-2 fs-6 tabular-nums">
            Orders: {filteredOrders.length}
          </span>
          <button
            type="button"
            className="btn btn-outline-primary-custom btn-sm rounded-pill px-3"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
          >
            <i className="bi bi-download me-1"></i> Export CSV
          </button>
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="text-center py-5 text-muted">
          <i className="bi bi-inbox fs-1 d-block mb-3"></i>
          No orders found.
        </div>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover align-middle admin-table">
            <thead className="table-light">
              <tr>
                <th>Order ID</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Financials (Rev / Cost / Profit)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                const items = parseOrderItems(order.items);
                const orderProfit = calculateOrderProfit(order, productsById);

                const st = normalizeStatus(order.status);
                const statusMeta =
                  ORDER_STATUS_META[st] || ORDER_STATUS_META.pending;
                let badgeClass = "bg-secondary";
                if (statusMeta.color === "warning")
                  badgeClass = "bg-warning text-dark";
                if (statusMeta.color === "info")
                  badgeClass = "bg-info text-dark";
                if (statusMeta.color === "primary") badgeClass = "bg-primary";
                if (statusMeta.color === "success") badgeClass = "bg-success";
                if (statusMeta.color === "danger") badgeClass = "bg-danger";

                const statusSelectValue = st || "pending";

                return (
                  <Fragment key={order.id}>
                    <tr>
                      <td className="fw-medium tabular-nums">
                        <bdi dir="ltr">
                          {order.trackingNumber ||
                            order.displayOrderId ||
                            order.orderId ||
                            order.id}
                        </bdi>
                        {order.displayOrderId && order.trackingNumber && (
                          <small className="d-block text-muted">
                            <bdi dir="ltr">{order.displayOrderId}</bdi>
                          </small>
                        )}
                      </td>
                      <td>
                        {new Date(order.createdAt).toLocaleDateString()}
                        <small className="d-block text-muted">
                          {new Date(order.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </small>
                      </td>
                      <td>
                        <div className="fw-medium">{order.customerName}</div>
                        <small className="text-muted d-block">
                          {order.phone}
                        </small>
                      </td>
                      <td>
                        <div className="fw-bold">
                          {Number(order.totalPrice).toLocaleString()} EGP
                        </div>
                        <div
                          className="text-muted"
                          style={{ fontSize: "0.8rem" }}
                        >
                          Cost: {Number(orderProfit.cost).toLocaleString()} EGP
                        </div>
                        <div className="d-flex align-items-center gap-1">
                          <span
                            className={`fw-semibold ${
                              orderProfit.profit < 0
                                ? "text-danger"
                                : orderProfit.profit === 0
                                  ? "text-warning"
                                  : "text-success"
                            }`}
                            style={{ fontSize: "0.8rem" }}
                          >
                            Profit:{" "}
                            {Number(orderProfit.profit).toLocaleString()} EGP
                          </span>
                          {orderProfit.profit < 0 && (
                            <span
                              className="badge bg-danger p-1"
                              style={{ fontSize: "0.65rem" }}
                            >
                              Negative Margin
                            </span>
                          )}
                          {orderProfit.profit === 0 && (
                            <span
                              className="badge bg-warning text-dark p-1"
                              style={{ fontSize: "0.65rem" }}
                            >
                              Zero Profit
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <select
                          className={`form-select form-select-sm shadow-none border-0 ${badgeClass}`}
                          style={{ width: "130px", fontWeight: "500" }}
                          value={statusSelectValue}
                          onChange={(e) =>
                            handleStatusChange(order.id, e.target.value)
                          }
                          disabled={updatingId === order.id}
                        >
                          {ORDER_STATUSES.map((statusOption) => (
                            <option
                              key={statusOption}
                              value={statusOption}
                              className="bg-white text-dark"
                            >
                              {getStatusLabel(statusOption, "en")}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="d-flex gap-1 flex-wrap">
                          <button
                            type="button"
                            className="btn btn-sm btn-light rounded-pill px-3"
                            onClick={() =>
                              setExpandedOrderId(isExpanded ? null : order.id)
                            }
                          >
                            {isExpanded ? "Hide Details" : "View Details"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary rounded-pill px-2"
                            onClick={() => handlePrintInvoice(order)}
                            title="Print Invoice & Packing Slip"
                          >
                            <i className="bi bi-printer"></i>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr>
                        <td colSpan="6" className="p-0 border-0">
                          <div className="bg-light p-4 rounded-3 m-3 mt-0 shadow-sm border border-white">
                            <div className="row">
                              <div className="col-md-6 mb-3 mb-md-0 border-end">
                                <h6 className="fw-bold mb-3 text-primary-custom">
                                  Customer Information
                                </h6>
                                <p className="mb-1">
                                  <strong>Name:</strong> {order.customerName}
                                </p>
                                <p className="mb-1">
                                  <strong>Phone:</strong> {order.phone}
                                </p>
                                <p className="mb-1">
                                  <strong>Email:</strong> {order.email || "N/A"}
                                </p>
                                <p className="mb-1">
                                  <strong>Address:</strong> {order.address}
                                </p>
                                <p className="mb-1">
                                  <strong>Payment:</strong>{" "}
                                  {order.paymentMethod || "Cash on Delivery"}
                                </p>
                                {order.couponCode && (
                                  <p className="mb-1">
                                    <strong>Coupon:</strong> {order.couponCode}{" "}
                                    (-{order.couponDiscount || 0} EGP)
                                  </p>
                                )}
                                {order.notes && (
                                  <p className="mb-0">
                                    <strong>Notes:</strong> {order.notes}
                                  </p>
                                )}
                              </div>
                              <div className="col-md-6">
                                <h6 className="fw-bold mb-3 text-primary-custom">
                                  Order Items
                                </h6>
                                <ul className="list-group list-group-flush bg-transparent">
                                  {items.map((item, i) => {
                                    const itemProductId =
                                      item.productId ||
                                      item.id ||
                                      (item.product && item.product.id);
                                    const dbProduct =
                                      productsById.get(itemProductId) || {};
                                    const qty = Number(item.qty || 1);
                                    const sellPrice = Number(
                                      item.price ||
                                        item.sellPrice ||
                                        dbProduct.sellPrice ||
                                        dbProduct.price ||
                                        0,
                                    );
                                    const costPrice = Number(
                                      item.costPrice ??
                                        dbProduct.costPrice ??
                                        0,
                                    );
                                    const itemRevenue = sellPrice * qty;
                                    const itemCost = costPrice * qty;
                                    const itemProfit = itemRevenue - itemCost;

                                    const isEditing =
                                      editingItem &&
                                      editingItem.orderId === order.id &&
                                      editingItem.productId === itemProductId;
                                    const isSavingItem =
                                      savingItem &&
                                      savingItem.orderId === order.id &&
                                      savingItem.productId === itemProductId;

                                    return (
                                      <li
                                        key={i}
                                        className="list-group-item bg-transparent px-0 border-light d-flex align-items-center"
                                      >
                                        <img
                                          src={item.image}
                                          alt=""
                                          width="40"
                                          height="40"
                                          loading="lazy"
                                          decoding="async"
                                          className="rounded object-fit-cover me-3 border"
                                        />
                                        <div className="flex-grow-1">
                                          <div
                                            className="fw-medium"
                                            style={{ fontSize: "0.9rem" }}
                                          >
                                            {item.name}
                                          </div>
                                          <div
                                            className="text-muted"
                                            style={{ fontSize: "0.8rem" }}
                                          >
                                            Qty: {qty}
                                            {item.selectedColor
                                              ? ` · ${item.selectedColor}`
                                              : ""}
                                            {item.selectedSize
                                              ? ` · ${item.selectedSize}`
                                              : ""}
                                          </div>
                                        </div>
                                        <div
                                          className="text-end"
                                          style={{ minWidth: "180px" }}
                                        >
                                          {isEditing ? (
                                            <div className="d-flex flex-column align-items-end gap-1">
                                              <div className="d-flex align-items-center gap-1">
                                                <input
                                                  type="number"
                                                  className="form-control form-control-sm text-end"
                                                  style={{
                                                    width: "80px",
                                                    fontSize: "0.85rem",
                                                  }}
                                                  min="0"
                                                  value={editingItem.tempPrice}
                                                  onChange={(e) =>
                                                    setEditingItem({
                                                      ...editingItem,
                                                      tempPrice: e.target.value,
                                                    })
                                                  }
                                                  disabled={isSavingItem}
                                                  autoFocus
                                                />
                                                <button
                                                  type="button"
                                                  className="btn btn-sm btn-success p-1 d-flex align-items-center justify-content-center"
                                                  style={{
                                                    width: "26px",
                                                    height: "26px",
                                                  }}
                                                  onClick={() =>
                                                    handleSavePrice(
                                                      itemProductId,
                                                      order.id,
                                                      editingItem.tempPrice,
                                                    )
                                                  }
                                                  disabled={isSavingItem}
                                                  title="Save Price"
                                                >
                                                  {isSavingItem ? (
                                                    <span
                                                      className="spinner-border spinner-border-sm"
                                                      style={{
                                                        width: "12px",
                                                        height: "12px",
                                                      }}
                                                    ></span>
                                                  ) : (
                                                    <i
                                                      className="bi bi-check-lg"
                                                      style={{
                                                        fontSize: "0.85rem",
                                                      }}
                                                    ></i>
                                                  )}
                                                </button>
                                                <button
                                                  type="button"
                                                  className="btn btn-sm btn-danger p-1 d-flex align-items-center justify-content-center"
                                                  style={{
                                                    width: "26px",
                                                    height: "26px",
                                                  }}
                                                  onClick={() => {
                                                    setEditingItem(null);
                                                    setValidationError("");
                                                  }}
                                                  disabled={isSavingItem}
                                                  title="Cancel"
                                                >
                                                  <i
                                                    className="bi bi-x-lg"
                                                    style={{
                                                      fontSize: "0.85rem",
                                                    }}
                                                  ></i>
                                                </button>
                                              </div>
                                              {validationError &&
                                                editingItem.productId ===
                                                  itemProductId && (
                                                  <small
                                                    className="text-danger"
                                                    style={{
                                                      fontSize: "0.7rem",
                                                    }}
                                                  >
                                                    {validationError}
                                                  </small>
                                                )}
                                            </div>
                                          ) : (
                                            <div className="d-flex align-items-center justify-content-end gap-1">
                                              <span
                                                className="fw-bold"
                                                style={{ fontSize: "0.9rem" }}
                                              >
                                                {itemRevenue.toLocaleString()}{" "}
                                                EGP
                                              </span>
                                              <button
                                                type="button"
                                                className="btn btn-link btn-sm p-0 text-muted shadow-none border-0 ms-1"
                                                onClick={() =>
                                                  setEditingItem({
                                                    orderId: order.id,
                                                    productId: itemProductId,
                                                    tempPrice: sellPrice,
                                                  })
                                                }
                                                title="Edit Sell Price"
                                                style={{ cursor: "pointer" }}
                                              >
                                                <i
                                                  className="bi bi-pencil"
                                                  style={{ fontSize: "0.8rem" }}
                                                ></i>
                                              </button>
                                            </div>
                                          )}

                                          <div
                                            className="text-muted small"
                                            style={{
                                              fontSize: "0.75rem",
                                              marginTop: "2px",
                                            }}
                                          >
                                            Unit Price:{" "}
                                            {sellPrice.toLocaleString()} EGP |
                                            Cost: {costPrice.toLocaleString()}{" "}
                                            EGP
                                          </div>
                                          <div
                                            className={`small fw-semibold ${itemProfit < 0 ? "text-danger" : itemProfit === 0 ? "text-warning" : "text-success"}`}
                                            style={{ fontSize: "0.75rem" }}
                                          >
                                            Profit:{" "}
                                            {itemProfit.toLocaleString()} EGP
                                            {itemProfit < 0 && (
                                              <span
                                                className="ms-1 fw-bold"
                                                style={{ fontSize: "0.7rem" }}
                                              >
                                                (Loss)
                                              </span>
                                            )}
                                            {itemProfit === 0 && (
                                              <span
                                                className="ms-1 fw-bold"
                                                style={{ fontSize: "0.7rem" }}
                                              >
                                                (No margin)
                                              </span>
                                            )}
                                          </div>

                                          {dbProduct.priceLastUpdated && (
                                            <div
                                              className="text-muted opacity-75 mt-1"
                                              style={{ fontSize: "0.65rem" }}
                                            >
                                              Updated:{" "}
                                              {new Date(
                                                dbProduct.priceLastUpdated,
                                              ).toLocaleDateString()}
                                              {dbProduct.previousPrice !==
                                                undefined &&
                                                ` (was ${dbProduct.previousPrice} EGP)`}
                                            </div>
                                          )}
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ul>
                              </div>
                              {order.timeline?.length > 0 && (
                                <div className="col-12 mt-4">
                                  <h6 className="fw-bold mb-3 text-primary-custom">
                                    Tracking Timeline
                                  </h6>
                                  <div className="order-timeline admin-order-timeline">
                                    {order.timeline.map((step) => (
                                      <div
                                        key={`${order.id}-${step.status}`}
                                        className={`order-timeline-step ${step.completed ? "completed" : ""}`}
                                      >
                                        <span className="order-timeline-dot">
                                          <i
                                            className={`bi ${ORDER_STATUS_META[normalizeStatus(step.status)]?.icon || "bi-circle"}`}
                                          ></i>
                                        </span>
                                        <div>
                                          <span className="fw-semibold">
                                            {getStatusLabel(step.status, "en")}
                                          </span>
                                          {step.completedAt && (
                                            <small className="text-muted d-block">
                                              {new Date(
                                                step.completedAt,
                                              ).toLocaleString()}
                                            </small>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminOrders;
