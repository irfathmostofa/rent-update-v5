import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Modal from "../components/Modal";
import {
  AlertTriangle,
  Send,
  Calendar,
  DollarSign,
  Phone,
  Clock,
  Filter,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  CheckCircle,
  Users,
  CreditCard,
  User,
  Building2,
  Loader2,
} from "lucide-react";
import {
  BANGLA_DEFAULT_TEMPLATES,
  renderTemplate,
  buildWhatsAppLink,
} from "../lib/messageTemplates";

export default function Overdue() {
  const { user, isSuperAdmin } = useAuth();
  const [rows, setRows] = useState([]);
  const [filteredRows, setFilteredRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDays, setFilterDays] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Payment Modal
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // Reminder Modal
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [selectedReminderRow, setSelectedReminderRow] = useState(null);
  const [sendingId, setSendingId] = useState(null);
  const [ownerOverdueTemplate, setOwnerOverdueTemplate] = useState(null);
  const [reminderError, setReminderError] = useState("");
  const [reminderSuccess, setReminderSuccess] = useState("");

  const navigate = useNavigate();

  useEffect(() => {
    loadOverdue();
    loadTemplate();
  }, [user, isSuperAdmin]);

  // Load owner's overdue template
  async function loadTemplate() {
    try {
      const { data: template } = await supabase
        .from("message_templates")
        .select("id, content")
        .eq("owner_id", user.id)
        .eq("template_type", "overdue")
        .maybeSingle();

      setOwnerOverdueTemplate(template || null);
    } catch (error) {
      console.error("Error loading template:", error);
    }
  }

  // FIX: same pattern as the dashboard — cottage rentals link via
  // cottage_room_id, not property_id, so we have to walk both paths to
  // get the complete, correct set of rental ids that belong to this owner.
  async function getOwnerRentalIds(ownerId) {
    const { data: ownerProperties } = await supabase
      .from("properties")
      .select("id, property_type_id")
      .eq("owner_id", ownerId);

    if (!ownerProperties || ownerProperties.length === 0) return [];

    const propertyIds = ownerProperties.map((p) => p.id);
    const cottagePropertyIds = ownerProperties
      .filter((p) => p.property_type_id === 2)
      .map((p) => p.id);

    const rentalIdSet = new Set();

    const { data: apartmentRentals } = await supabase
      .from("rentals")
      .select("id")
      .in("property_id", propertyIds);
    apartmentRentals?.forEach((r) => rentalIdSet.add(r.id));

    if (cottagePropertyIds.length > 0) {
      const { data: cottageRooms } = await supabase
        .from("cottage_rooms")
        .select("id")
        .in("property_id", cottagePropertyIds);

      const roomIds = cottageRooms?.map((r) => r.id) || [];
      if (roomIds.length > 0) {
        const { data: cottageRentals } = await supabase
          .from("rentals")
          .select("id")
          .in("cottage_room_id", roomIds);
        cottageRentals?.forEach((r) => rentalIdSet.add(r.id));
      }
    }

    return Array.from(rentalIdSet);
  }

  async function loadOverdue() {
    setLoading(true);
    setError("");
    try {
      let query = supabase
        .from("overdue_invoices")
        .select("*")
        .order("days_overdue", { ascending: false });

      // FIX: this previously had NO owner scoping at all — every owner
      // saw every other owner's overdue tenants. Super admin still sees
      // everything; owners are restricted to their own rentals.
      if (!isSuperAdmin && user) {
        const ownerRentalIds = await getOwnerRentalIds(user.id);

        if (ownerRentalIds.length === 0) {
          setRows([]);
          setFilteredRows([]);
          setLoading(false);
          return;
        }

        query = query.in("rental_id", ownerRentalIds);
      }

      const { data, error } = await query;

      if (error) throw error;
      setRows(data ?? []);
      setFilteredRows(data ?? []);
    } catch (error) {
      console.error("Error loading overdue:", error);
      setError("Failed to load overdue invoices");
    } finally {
      setLoading(false);
    }
  }

  // Apply filters
  useEffect(() => {
    let filtered = [...rows];

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.tenant_name?.toLowerCase().includes(term) ||
          r.phone_number?.includes(term) ||
          r.property_name?.toLowerCase().includes(term),
      );
    }

    // Days overdue filter
    if (filterDays !== "all") {
      if (filterDays === "7") {
        filtered = filtered.filter((r) => r.days_overdue <= 7);
      } else if (filterDays === "15") {
        filtered = filtered.filter(
          (r) => r.days_overdue > 7 && r.days_overdue <= 15,
        );
      } else if (filterDays === "30") {
        filtered = filtered.filter(
          (r) => r.days_overdue > 15 && r.days_overdue <= 30,
        );
      } else if (filterDays === "30+") {
        filtered = filtered.filter((r) => r.days_overdue > 30);
      }
    }

    setFilteredRows(filtered);
  }, [rows, searchTerm, filterDays]);

  function getSeverity(days) {
    if (days <= 7) return { label: "Mild", color: "var(--chip-yellow-fg)", bg: "var(--chip-yellow-bg)" };
    if (days <= 15)
      return { label: "Moderate", color: "var(--chip-orange-fg)", bg: "var(--chip-orange-bg)" };
    if (days <= 30) return { label: "Severe", color: "var(--chip-red-fg)", bg: "var(--chip-red-bg)" };
    return { label: "Critical", color: "var(--chip-red-fg)", bg: "var(--chip-red-bg)" };
  }

  function clearFilters() {
    setSearchTerm("");
    setFilterDays("all");
  }

  // Calculate summary stats
  const summary = {
    total: filteredRows.length,
    totalAmount: filteredRows.reduce((sum, r) => sum + Number(r.amount_due), 0),
    maxDays:
      filteredRows.length > 0
        ? Math.max(...filteredRows.map((r) => r.days_overdue))
        : 0,
    uniqueTenants: [...new Set(filteredRows.map((r) => r.tenant_name))].length,
  };

  // Helper to format currency
  function formatCurrency(amount) {
    return `৳${amount?.toLocaleString() || 0}`;
  }

  // Open payment modal
  function openPaymentModal(row) {
    setSelectedRow(row);
    setPayAmount(String(row.amount_due));
    setPayMethod("cash");
    setModalError("");
    setShowPaymentModal(true);
  }

  // Handle payment recording
  async function handleRecordPayment() {
    if (!selectedRow) return;

    setModalError("");
    setIsSubmitting(true);

    if (!payAmount || parseFloat(payAmount) <= 0) {
      setModalError("Please enter a valid payment amount");
      setIsSubmitting(false);
      return;
    }

    if (parseFloat(payAmount) > Number(selectedRow.amount_due)) {
      setModalError(
        `Payment amount cannot exceed the invoice amount of ${formatCurrency(selectedRow.amount_due)}`,
      );
      setIsSubmitting(false);
      return;
    }

    try {
      // Record the payment
      const { error } = await supabase.from("payments").insert({
        invoice_id: selectedRow.invoice_id,
        amount_paid: parseFloat(payAmount),
        payment_method: payMethod,
        note: `Payment for overdue invoice ${selectedRow.invoice_id.slice(0, 8)}`,
      });

      if (error) throw error;

      // Check if invoice is fully paid
      const { data: payments } = await supabase
        .from("payments")
        .select("amount_paid")
        .eq("invoice_id", selectedRow.invoice_id);

      const totalPaid =
        payments?.reduce((sum, p) => sum + Number(p.amount_paid), 0) || 0;

      if (totalPaid >= Number(selectedRow.amount_due)) {
        await supabase
          .from("invoices")
          .update({ is_paid: true })
          .eq("id", selectedRow.invoice_id);
        setSuccess("Invoice fully paid! 🎉");
      } else {
        setSuccess(
          `Payment recorded. Remaining: ${formatCurrency(Number(selectedRow.amount_due) - totalPaid)}`,
        );
      }

      // Close modal and refresh
      setShowPaymentModal(false);
      setSelectedRow(null);
      setPayAmount("");
      setModalError("");
      setIsSubmitting(false);

      await loadOverdue();

      // Show success message briefly
      setTimeout(() => setSuccess(""), 5000);
    } catch (error) {
      setModalError(error.message);
      setIsSubmitting(false);
    }
  }

  // Open reminder modal
  function openReminderModal(row) {
    setSelectedReminderRow(row);
    setReminderError("");
    setReminderSuccess("");
    setShowReminderModal(true);
  }

  // Send reminder
  async function sendReminder() {
    if (!selectedReminderRow) return;

    setSendingId(selectedReminderRow.invoice_id);
    setReminderError("");
    setReminderSuccess("");

    try {
      const templateContent =
        ownerOverdueTemplate?.content ?? BANGLA_DEFAULT_TEMPLATES.overdue;

      const message = renderTemplate(templateContent, {
        tenant_name: selectedReminderRow.tenant_name,
        amount: selectedReminderRow.amount_due,
        due_date: selectedReminderRow.due_date,
        days_overdue: selectedReminderRow.days_overdue,
      });

      const { error } = await supabase.from("message_logs").insert({
        rental_id: selectedReminderRow.rental_id,
        invoice_id: selectedReminderRow.invoice_id,
        template_id: ownerOverdueTemplate?.id ?? null,
        channel: "whatsapp",
        recipient_phone: selectedReminderRow.phone_number,
        final_message: message,
        status: "sent",
      });

      if (error) throw error;

      window.open(
        buildWhatsAppLink(selectedReminderRow.phone_number, message),
        "_blank",
      );

      setReminderSuccess(
        `Reminder sent to ${selectedReminderRow.tenant_name} via WhatsApp.`,
      );

      // Close modal after delay
      setTimeout(() => {
        setShowReminderModal(false);
        setSelectedReminderRow(null);
        setReminderSuccess("");
      }, 2000);
    } catch (err) {
      setReminderError(err.message);
    } finally {
      setSendingId(null);
    }
  }

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loader"></div>
        <p>Loading overdue invoices...</p>
      </div>
    );
  }

  return (
    <div className="overdue-page">
      <div className="page-header">
        <div>
          <h2>Overdue Invoices</h2>
          <p className="subtitle">Track and manage overdue payments</p>
        </div>
        <div className="header-actions">
          <button className="btn-primary" onClick={loadOverdue}>
            <RefreshCw size={18} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="summary-grid">
        <div className="summary-card">
          <div className="summary-icon red">
            <AlertTriangle size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.total}</span>
            <span className="summary-label">Overdue Invoices</span>
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-icon orange">
            <DollarSign size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">
              {formatCurrency(summary.totalAmount)}
            </span>
            <span className="summary-label">Total Amount Due</span>
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-icon yellow">
            <Clock size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.maxDays}</span>
            <span className="summary-label">Max Days Overdue</span>
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-icon blue">
            <Users size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.uniqueTenants}</span>
            <span className="summary-label">Unique Tenants</span>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="search-filters">
        <div className="search-bar">
          <Search size={20} className="search-icon" />
          <input
            type="text"
            placeholder="Search by tenant, phone, or property..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <button
          className="filter-toggle"
          onClick={() => setShowFilters(!showFilters)}
        >
          <Filter size={20} />
          Filters
          {showFilters ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {(filterDays !== "all" || searchTerm) && (
          <button className="clear-filters" onClick={clearFilters}>
            <X size={16} />
            Clear
          </button>
        )}
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="filter-panel">
          <div className="filter-group">
            <label>Days Overdue</label>
            <div className="filter-options">
              <button
                className={filterDays === "all" ? "active" : ""}
                onClick={() => setFilterDays("all")}
              >
                All
              </button>
              <button
                className={filterDays === "7" ? "active" : ""}
                onClick={() => setFilterDays("7")}
              >
                ≤ 7 days
              </button>
              <button
                className={filterDays === "15" ? "active" : ""}
                onClick={() => setFilterDays("15")}
              >
                8-15 days
              </button>
              <button
                className={filterDays === "30" ? "active" : ""}
                onClick={() => setFilterDays("30")}
              >
                16-30 days
              </button>
              <button
                className={filterDays === "30+" ? "active" : ""}
                onClick={() => setFilterDays("30+")}
              >
                30+ days
              </button>
            </div>
          </div>
          <div className="filter-stats">
            <span>{filteredRows.length} overdue invoices found</span>
          </div>
        </div>
      )}

      {/* Error/Success Messages */}
      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      {/* Overdue Table */}
      {filteredRows.length === 0 ? (
        <div className="table-empty-state">
          <CheckCircle size={48} style={{ marginBottom: 10, opacity: 0.5 }} />
          <h3>No Overdue Invoices 🎉</h3>
          <p>All invoices are paid up to date!</p>
        </div>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tenant</th>
                <th>Property</th>
                <th>Amount Due</th>
                <th>Due Date</th>
                <th>Days Overdue</th>
                <th>Severity</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const severity = getSeverity(row.days_overdue);

                return (
                  <tr key={row.invoice_id}>
                    <td className="cell-title" data-label="Tenant">
                      <div className="cell-primary">
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <User
                            size={16}
                            style={{ color: "var(--text-secondary)" }}
                          />
                          {row.tenant_name}
                        </div>
                        <div
                          className="cell-muted"
                          style={{ fontSize: "12px", marginTop: "2px" }}
                        >
                          <Phone
                            size={12}
                            style={{ display: "inline", marginRight: "4px" }}
                          />
                          {row.phone_number}
                        </div>
                      </div>
                    </td>
                    <td data-label="Property">
                      <div>
                        <Building2
                          size={14}
                          style={{ display: "inline", marginRight: "4px" }}
                        />
                        {row.property_name || "N/A"}
                      </div>
                      <div className="cell-muted" style={{ fontSize: "12px" }}>
                        {row.property_type === 1 ? "Apartment" : "Cottage"}
                      </div>
                    </td>
                    <td data-label="Amount Due">
                      <strong
                        style={{ fontSize: "16px", color: "var(--danger)" }}
                      >
                        {formatCurrency(row.amount_due)}
                      </strong>
                    </td>
                    <td data-label="Due Date">
                      <div>
                        <Calendar
                          size={14}
                          style={{ display: "inline", marginRight: "4px" }}
                        />
                        {row.due_date}
                      </div>
                    </td>
                    <td data-label="Days Overdue">
                      <span
                        style={{
                          fontWeight: "bold",
                          color:
                            row.days_overdue > 30
                              ? "var(--danger)"
                              : "var(--warning)",
                        }}
                      >
                        {row.days_overdue} days
                      </span>
                    </td>
                    <td data-label="Severity">
                      <span
                        className="badge-pill"
                        style={{
                          backgroundColor: severity.bg,
                          color: severity.color,
                        }}
                      >
                        <AlertTriangle size={12} />
                        {severity.label}
                      </span>
                    </td>
                    <td className="cell-actions-wrap" data-label="Actions">
                      <div className="cell-actions">
                        <button
                          className="table-icon-btn"
                          onClick={() => openPaymentModal(row)}
                          aria-label="Record Payment"
                          title="Record Payment"
                          style={{ color: "var(--success)" }}
                        >
                          <CreditCard size={16} />
                        </button>
                        <button
                          className="table-icon-btn"
                          onClick={() => openReminderModal(row)}
                          aria-label="Send Reminder"
                          title="Send Reminder"
                          style={{ color: "var(--accent-color)" }}
                        >
                          <Send size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment Modal */}
      <Modal
        open={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setSelectedRow(null);
          setPayAmount("");
          setModalError("");
          setIsSubmitting(false);
        }}
        title="Record Payment"
        subtitle={
          selectedRow ? `Overdue invoice for ${selectedRow.tenant_name}` : ""
        }
        size="md"
        footer={
          <div
            style={{
              display: "flex",
              gap: "12px",
              width: "100%",
              justifyContent: "flex-end",
            }}
          >
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setShowPaymentModal(false);
                setSelectedRow(null);
                setPayAmount("");
                setModalError("");
                setIsSubmitting(false);
              }}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleRecordPayment}
              disabled={
                isSubmitting || !payAmount || parseFloat(payAmount) <= 0
              }
            >
              {isSubmitting ? "Processing..." : "Record Payment"}
            </button>
          </div>
        }
      >
        {selectedRow && (
          <div className="payment-form-modal">
            {modalError && <div className="error-message">{modalError}</div>}

            <div
              className="payment-details-summary"
              style={{
                marginBottom: "20px",
                padding: "16px",
                background: "var(--bg-primary)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Tenant
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {selectedRow.tenant_name}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Property
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {selectedRow.property_name || "N/A"}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Amount Due
                </span>
                <span
                  className="payment-summary-value"
                  style={{ color: "var(--danger)", fontWeight: "bold" }}
                >
                  {formatCurrency(selectedRow.amount_due)}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Days Overdue
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {selectedRow.days_overdue} days
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Due Date
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  <Calendar
                    size={14}
                    style={{ display: "inline", marginRight: "4px" }}
                  />
                  {selectedRow.due_date}
                </span>
              </div>
            </div>

            <div className="payment-form-fields">
              <div className="form-group" style={{ marginBottom: "16px" }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: "8px",
                    fontWeight: "500",
                  }}
                >
                  Payment Amount *
                </label>
                <input
                  type="number"
                  min="1"
                  max={selectedRow.amount_due}
                  step="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="customInput"
                  style={{ width: "100%" }}
                  disabled={isSubmitting}
                />
                <small
                  style={{
                    display: "block",
                    marginTop: "4px",
                    color: "var(--text-secondary)",
                    fontSize: "12px",
                  }}
                >
                  Max: {formatCurrency(selectedRow.amount_due)}
                </small>
              </div>

              <div className="form-group">
                <label
                  style={{
                    display: "block",
                    marginBottom: "8px",
                    fontWeight: "500",
                  }}
                >
                  Payment Method *
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="customInput"
                  style={{ width: "100%" }}
                  disabled={isSubmitting}
                >
                  <option value="cash">💵 Cash</option>
                  <option value="bkash">📱 bKash</option>
                  <option value="nagad">📱 Nagad</option>
                  <option value="bank">🏦 Bank Transfer</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Reminder Modal - Using the same pattern as QuickActions */}
      <Modal
        open={showReminderModal}
        onClose={() => {
          setShowReminderModal(false);
          setSelectedReminderRow(null);
          setReminderError("");
          setReminderSuccess("");
        }}
        title="Send Reminder"
        subtitle={
          selectedReminderRow
            ? `Bangla WhatsApp reminder for ${selectedReminderRow.tenant_name}`
            : ""
        }
        size="sm"
        footer={
          selectedReminderRow ? (
            <div
              style={{
                display: "flex",
                gap: "12px",
                width: "100%",
                justifyContent: "flex-end",
              }}
            >
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowReminderModal(false);
                  setSelectedReminderRow(null);
                  setReminderError("");
                  setReminderSuccess("");
                }}
                disabled={sendingId === selectedReminderRow.invoice_id}
              >
                Cancel
              </button>
              <button
                className="btn-whatsapp"
                onClick={sendReminder}
                disabled={sendingId === selectedReminderRow.invoice_id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                {sendingId === selectedReminderRow.invoice_id ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Send size={16} />
                )}
                {sendingId === selectedReminderRow.invoice_id
                  ? "Sending..."
                  : "Send via WhatsApp"}
              </button>
            </div>
          ) : null
        }
      >
        {selectedReminderRow && (
          <div>
            {reminderError && <p className="error-text">{reminderError}</p>}
            {reminderSuccess && (
              <p
                className="success-text"
                style={{ display: "flex", gap: "6px" }}
              >
                <CheckCircle size={16} /> {reminderSuccess}
              </p>
            )}

            <div
              className="payment-details-summary"
              style={{
                marginBottom: "20px",
                padding: "16px",
                background: "var(--bg-primary)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Tenant
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {selectedReminderRow.tenant_name}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Phone
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  <Phone
                    size={14}
                    style={{ display: "inline", marginRight: "4px" }}
                  />
                  {selectedReminderRow.phone_number}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Amount Due
                </span>
                <span
                  className="payment-summary-value"
                  style={{ color: "var(--danger)", fontWeight: "bold" }}
                >
                  {formatCurrency(selectedReminderRow.amount_due)}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Days Overdue
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {selectedReminderRow.days_overdue} days
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Due Date
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  <Calendar
                    size={14}
                    style={{ display: "inline", marginRight: "4px" }}
                  />
                  {selectedReminderRow.due_date}
                </span>
              </div>
            </div>

            <div
              style={{
                padding: "12px",
                background: "var(--bg-primary)",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-color)",
                fontSize: "14px",
                lineHeight: "1.7",
              }}
            >
              <p
                style={{
                  fontWeight: "500",
                  marginBottom: "8px",
                  color: "var(--text-secondary)",
                }}
              >
                Preview Message:
              </p>
              <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {renderTemplate(
                  ownerOverdueTemplate?.content ??
                    BANGLA_DEFAULT_TEMPLATES.overdue,
                  {
                    tenant_name: selectedReminderRow.tenant_name,
                    amount: selectedReminderRow.amount_due,
                    due_date: selectedReminderRow.due_date,
                    days_overdue: selectedReminderRow.days_overdue,
                  },
                )}
              </div>
            </div>

            <p
              style={{
                marginTop: "12px",
                fontSize: "12px",
                color: "var(--text-secondary)",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <AlertTriangle size={14} />
              This will open WhatsApp with the pre-filled message
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
