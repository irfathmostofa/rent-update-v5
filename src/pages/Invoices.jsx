import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import {
  Search,
  Filter,
  Plus,
  Edit,
  Trash2,
  DollarSign,
  Calendar,
  User,
  Phone,
  CheckCircle,
  XCircle,
  Clock,
  CreditCard,
  Download,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  X,
  AlertCircle,
  Building2,
} from "lucide-react";
import Modal from "../components/Modal";

export default function Invoices() {
  const { user, isSuperAdmin } = useAuth();
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [showFilters, setShowFilters] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [generatingId, setGeneratingId] = useState(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterPeriod, setFilterPeriod] = useState("all");

  // Payment Modal
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  async function loadInvoices() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("invoices")
        .select(
          `
          *,
          rentals(
            id,
            tenant_id,
            monthly_rent,
            start_date,
            end_date,
            status_id,
            tenants(
              id,
              full_name,
              phone_number,
              email
            ),
            properties(
              id,
              name,
              address,
              city,
              property_type_id
            ),
            cottage_rooms(
              id,
              room_number,
              seat_capacity,
              seat_cost
            )
          ),
          payments(
            id,
            amount_paid,
            paid_at,
            payment_method,
            note
          )
        `,
        )
        .order("due_date", { ascending: true });

      if (error) throw error;
      setInvoices(data ?? []);
      setFilteredInvoices(data ?? []);
    } catch (error) {
      console.error("Error loading invoices:", error);
      setError("Failed to load invoices");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInvoices();
  }, []);

  // Apply filters
  useEffect(() => {
    let filtered = [...invoices];

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (inv) =>
          inv.rentals?.tenants?.full_name?.toLowerCase().includes(term) ||
          inv.rentals?.tenants?.phone_number?.includes(term) ||
          inv.rentals?.properties?.name?.toLowerCase().includes(term),
      );
    }

    // Status filter
    if (filterStatus !== "all") {
      if (filterStatus === "paid") {
        filtered = filtered.filter((inv) => inv.is_paid);
      } else if (filterStatus === "unpaid") {
        filtered = filtered.filter((inv) => !inv.is_paid);
      } else if (filterStatus === "overdue") {
        filtered = filtered.filter(
          (inv) => !inv.is_paid && new Date(inv.due_date) < new Date(),
        );
      } else if (filterStatus === "upcoming") {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);
        filtered = filtered.filter(
          (inv) =>
            !inv.is_paid &&
            new Date(inv.due_date) >= new Date() &&
            new Date(inv.due_date) <= nextWeek,
        );
      }
    }

    // Period filter
    if (filterPeriod !== "all") {
      const now = new Date();
      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();

      if (filterPeriod === "current_month") {
        filtered = filtered.filter((inv) => {
          const dueDate = new Date(inv.due_date);
          return (
            dueDate.getMonth() === currentMonth &&
            dueDate.getFullYear() === currentYear
          );
        });
      } else if (filterPeriod === "last_month") {
        const lastMonth = new Date(now);
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        filtered = filtered.filter((inv) => {
          const dueDate = new Date(inv.due_date);
          return (
            dueDate.getMonth() === lastMonth.getMonth() &&
            dueDate.getFullYear() === lastMonth.getFullYear()
          );
        });
      } else if (filterPeriod === "next_month") {
        const nextMonth = new Date(now);
        nextMonth.setMonth(nextMonth.getMonth() + 1);
        filtered = filtered.filter((inv) => {
          const dueDate = new Date(inv.due_date);
          return (
            dueDate.getMonth() === nextMonth.getMonth() &&
            dueDate.getFullYear() === nextMonth.getFullYear()
          );
        });
      }
    }

    setFilteredInvoices(filtered);
  }, [invoices, searchTerm, filterStatus, filterPeriod]);

  function totalPaid(invoice) {
    return (invoice.payments ?? []).reduce(
      (sum, p) => sum + Number(p.amount_paid),
      0,
    );
  }

  function getRemaining(invoice) {
    return Number(invoice.amount_due) - totalPaid(invoice);
  }

  function getStatusInfo(invoice) {
    if (invoice.is_paid) {
      return {
        label: "Paid",
        color: "var(--chip-green-fg)",
        bg: "var(--chip-green-bg)",
        icon: CheckCircle,
      };
    }
    if (new Date(invoice.due_date) < new Date()) {
      return {
        label: "Overdue",
        color: "var(--chip-red-fg)",
        bg: "var(--chip-red-bg)",
        icon: AlertCircle,
      };
    }
    const daysUntilDue = Math.ceil(
      (new Date(invoice.due_date) - new Date()) / (1000 * 60 * 60 * 24),
    );
    if (daysUntilDue <= 3) {
      return {
        label: "Due Soon",
        color: "var(--chip-yellow-fg)",
        bg: "var(--chip-yellow-bg)",
        icon: Clock,
      };
    }
    return { label: "Pending", color: "var(--chip-gray-fg)", bg: "var(--chip-gray-bg)", icon: XCircle };
  }

  // Check if next invoice already exists for this rental
  async function checkNextInvoiceExists(invoice) {
    try {
      const prevStart = new Date(invoice.period_start);
      const nextStart = new Date(prevStart);
      nextStart.setDate(prevStart.getDate() + 30);
      const nextStartStr = nextStart.toISOString().slice(0, 10);

      const { data, error } = await supabase
        .from("invoices")
        .select("id")
        .eq("rental_id", invoice.rental_id)
        .eq("period_start", nextStartStr)
        .maybeSingle();

      if (error) throw error;
      return !!data;
    } catch (error) {
      console.error("Error checking next invoice:", error);
      return true;
    }
  }

  async function handleRecordPayment() {
    if (!selectedInvoice) return;

    setModalError("");
    setIsSubmitting(true);

    if (!payAmount || parseFloat(payAmount) <= 0) {
      setModalError("Please enter a valid payment amount");
      setIsSubmitting(false);
      return;
    }

    const remaining = getRemaining(selectedInvoice);
    if (parseFloat(payAmount) > remaining) {
      setModalError(
        `Payment amount cannot exceed remaining balance of ${formatCurrency(remaining)}`,
      );
      setIsSubmitting(false);
      return;
    }

    try {
      const { error } = await supabase.from("payments").insert({
        invoice_id: selectedInvoice.id,
        amount_paid: parseFloat(payAmount),
        payment_method: payMethod,
        note: `Payment for invoice ${selectedInvoice.id.slice(0, 8)}`,
      });

      if (error) throw error;

      const newTotal = totalPaid(selectedInvoice) + parseFloat(payAmount);
      if (newTotal >= Number(selectedInvoice.amount_due)) {
        await supabase
          .from("invoices")
          .update({ is_paid: true })
          .eq("id", selectedInvoice.id);
        setSuccess("Invoice fully paid!");
      } else {
        setSuccess(
          `Payment recorded. Remaining: ${formatCurrency(Number(selectedInvoice.amount_due) - newTotal)}`,
        );
      }

      // Close modal and refresh
      setShowPaymentModal(false);
      setSelectedInvoice(null);
      setPayAmount("");
      setModalError("");
      setIsSubmitting(false);

      await loadInvoices();

      // Show success message briefly
      setTimeout(() => setSuccess(""), 5000);
    } catch (error) {
      setModalError(error.message);
      setIsSubmitting(false);
    }
  }

  async function generateNextInvoice(invoice) {
    setError("");
    setSuccess("");
    setGeneratingId(invoice.id);

    try {
      const nextExists = await checkNextInvoiceExists(invoice);
      if (nextExists) {
        setError("Next month's invoice already exists for this rental");
        setGeneratingId(null);
        return;
      }

      const prevStart = new Date(invoice.period_start);
      const nextStart = new Date(prevStart);
      nextStart.setDate(prevStart.getDate() + 30);
      const nextEnd = new Date(nextStart);
      nextEnd.setDate(nextStart.getDate() + 29);
      const nextDue = new Date(nextStart);
      nextDue.setDate(nextStart.getDate() + 30);

      const { error } = await supabase.from("invoices").insert({
        rental_id: invoice.rental_id,
        period_start: nextStart.toISOString().slice(0, 10),
        period_end: nextEnd.toISOString().slice(0, 10),
        due_date: nextDue.toISOString().slice(0, 10),
        amount_due: invoice.amount_due,
      });

      if (error) throw error;
      setSuccess("Next month's invoice generated successfully!");
      await loadInvoices();
    } catch (error) {
      setError(error.message);
    } finally {
      setGeneratingId(null);
    }
  }

  async function deleteInvoice(invoiceId) {
    if (!confirm("Are you sure you want to delete this invoice?")) return;

    try {
      const { error } = await supabase
        .from("invoices")
        .delete()
        .eq("id", invoiceId);

      if (error) throw error;
      setSuccess("Invoice deleted successfully");
      await loadInvoices();
    } catch (error) {
      setError(error.message);
    }
  }

  function clearFilters() {
    setSearchTerm("");
    setFilterStatus("all");
    setFilterPeriod("all");
  }

  function hasNextInvoice(invoice) {
    const prevStart = new Date(invoice.period_start);
    const nextStart = new Date(prevStart);
    nextStart.setDate(prevStart.getDate() + 30);
    const nextStartStr = nextStart.toISOString().slice(0, 10);

    return invoices.some(
      (inv) =>
        inv.rental_id === invoice.rental_id &&
        inv.period_start === nextStartStr,
    );
  }

  function getLatestInvoiceForRental(rentalId) {
    const rentalInvoices = invoices.filter((inv) => inv.rental_id === rentalId);
    return rentalInvoices.length > 0
      ? rentalInvoices.reduce((latest, current) =>
          new Date(current.period_start) > new Date(latest.period_start)
            ? current
            : latest,
        )
      : null;
  }

  // Calculate summary statistics
  const summary = {
    total: filteredInvoices.length,
    paid: filteredInvoices.filter((i) => i.is_paid).length,
    unpaid: filteredInvoices.filter((i) => !i.is_paid).length,
    overdue: filteredInvoices.filter(
      (i) => !i.is_paid && new Date(i.due_date) < new Date(),
    ).length,
    totalAmount: filteredInvoices.reduce(
      (sum, i) => sum + Number(i.amount_due),
      0,
    ),
    totalPaidAmount: filteredInvoices.reduce((sum, i) => sum + totalPaid(i), 0),
  };

  // Helper to format currency
  function formatCurrency(amount) {
    return `৳${amount?.toLocaleString() || 0}`;
  }

  // Open payment modal
  function openPaymentModal(invoice) {
    setSelectedInvoice(invoice);
    const remaining = getRemaining(invoice);
    setPayAmount(String(remaining > 0 ? remaining : invoice.amount_due));
    setPayMethod("cash");
    setModalError("");
    setShowPaymentModal(true);
  }

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loader"></div>
        <p>Loading invoices...</p>
      </div>
    );
  }

  return (
    <div className="invoices-page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h2>Invoices</h2>
          <p className="subtitle">Manage all invoices and payments</p>
        </div>
        <button className="btn-primary" onClick={() => loadInvoices()}>
          <RefreshCw size={20} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="summary-grid">
        <div className="summary-card total">
          <div className="summary-icon">
            <CreditCard size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.total}</span>
            <span className="summary-label">Total Invoices</span>
          </div>
        </div>
        <div className="summary-card paid">
          <div className="summary-icon">
            <CheckCircle size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.paid}</span>
            <span className="summary-label">Paid</span>
          </div>
        </div>
        <div className="summary-card unpaid">
          <div className="summary-icon">
            <XCircle size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.unpaid}</span>
            <span className="summary-label">Unpaid</span>
          </div>
        </div>
        <div className="summary-card overdue">
          <div className="summary-icon">
            <AlertCircle size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">{summary.overdue}</span>
            <span className="summary-label">Overdue</span>
          </div>
        </div>
        <div className="summary-card revenue">
          <div className="summary-icon">
            <DollarSign size={20} />
          </div>
          <div className="summary-info">
            <span className="summary-value">
              {formatCurrency(summary.totalPaidAmount)}
            </span>
            <span className="summary-label">Total Collected</span>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="search-filters">
        <div className="search-bar">
          <Search size={20} className="search-icon" />
          <input
            type="text"
            placeholder="Search by tenant, property, or phone..."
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

        {(filterStatus !== "all" || filterPeriod !== "all" || searchTerm) && (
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
            <label>Status</label>
            <div className="filter-options">
              <button
                className={filterStatus === "all" ? "active" : ""}
                onClick={() => setFilterStatus("all")}
              >
                All
              </button>
              <button
                className={filterStatus === "paid" ? "active" : ""}
                onClick={() => setFilterStatus("paid")}
              >
                Paid
              </button>
              <button
                className={filterStatus === "unpaid" ? "active" : ""}
                onClick={() => setFilterStatus("unpaid")}
              >
                Unpaid
              </button>
              <button
                className={filterStatus === "overdue" ? "active" : ""}
                onClick={() => setFilterStatus("overdue")}
              >
                Overdue
              </button>
              <button
                className={filterStatus === "upcoming" ? "active" : ""}
                onClick={() => setFilterStatus("upcoming")}
              >
                Due Soon
              </button>
            </div>
          </div>

          <div className="filter-group">
            <label>Period</label>
            <div className="filter-options">
              <button
                className={filterPeriod === "all" ? "active" : ""}
                onClick={() => setFilterPeriod("all")}
              >
                All
              </button>
              <button
                className={filterPeriod === "current_month" ? "active" : ""}
                onClick={() => setFilterPeriod("current_month")}
              >
                This Month
              </button>
              <button
                className={filterPeriod === "last_month" ? "active" : ""}
                onClick={() => setFilterPeriod("last_month")}
              >
                Last Month
              </button>
              <button
                className={filterPeriod === "next_month" ? "active" : ""}
                onClick={() => setFilterPeriod("next_month")}
              >
                Next Month
              </button>
            </div>
          </div>

          <div className="filter-stats">
            <span>{filteredInvoices.length} invoices found</span>
          </div>
        </div>
      )}

      {/* Error/Success Messages */}
      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      {/* Invoices Table */}
      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Tenant</th>
              <th>Property</th>
              <th>Period</th>
              <th>Amount</th>
              <th>Status</th>
              <th className="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredInvoices.map((invoice) => {
              const status = getStatusInfo(invoice);
              const StatusIcon = status.icon;
              const paid = totalPaid(invoice);
              const remaining = getRemaining(invoice);
              const dueDate = new Date(invoice.due_date);
              const daysUntilDue = Math.ceil(
                (dueDate - new Date()) / (1000 * 60 * 60 * 24),
              );

              const latestInvoice = getLatestInvoiceForRental(
                invoice.rental_id,
              );
              const isLatest = latestInvoice?.id === invoice.id;
              const hasNext = hasNextInvoice(invoice);
              const showGenerateButton =
                invoice.is_paid && isLatest && !hasNext;

              return (
                <tr key={invoice.id}>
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
                        {invoice.rentals?.tenants?.full_name || "Unknown"}
                      </div>
                      {invoice.rentals?.tenants?.phone_number && (
                        <div
                          className="cell-muted"
                          style={{ fontSize: "12px", marginTop: "2px" }}
                        >
                          <Phone
                            size={12}
                            style={{ display: "inline", marginRight: "4px" }}
                          />
                          {invoice.rentals.tenants.phone_number}
                        </div>
                      )}
                    </div>
                  </td>
                  <td data-label="Property">
                    <div>
                      <Building2
                        size={14}
                        style={{ display: "inline", marginRight: "4px" }}
                      />
                      {invoice.rentals?.properties?.name || "Property"}
                    </div>
                    <div className="cell-muted" style={{ fontSize: "12px" }}>
                      {invoice.rentals?.properties?.address || ""}
                    </div>
                  </td>
                  <td data-label="Period">
                    <div>
                      <Calendar
                        size={14}
                        style={{ display: "inline", marginRight: "4px" }}
                      />
                      {invoice.period_start}
                    </div>
                    <div className="cell-muted" style={{ fontSize: "12px" }}>
                      → {invoice.period_end}
                    </div>
                    <div
                      className="cell-muted"
                      style={{ fontSize: "11px", marginTop: "2px" }}
                    >
                      Due: {invoice.due_date}
                      {!invoice.is_paid && daysUntilDue > 0 && (
                        <span style={{ color: "var(--text-secondary)" }}>
                          {" "}
                          ({daysUntilDue}d left)
                        </span>
                      )}
                      {!invoice.is_paid && daysUntilDue <= 0 && (
                        <span style={{ color: "var(--danger)" }}>
                          {" "}
                          (Overdue)
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label="Amount">
                    <div>
                      <strong style={{ fontSize: "16px" }}>
                        {formatCurrency(invoice.amount_due)}
                      </strong>
                    </div>
                    <div className="cell-muted" style={{ fontSize: "12px" }}>
                      {paid > 0 ? (
                        <>
                          Paid: {formatCurrency(paid)}
                          {remaining > 0 && (
                            <span style={{ color: "var(--danger)" }}>
                              {" "}
                              • Remaining: {formatCurrency(remaining)}
                            </span>
                          )}
                        </>
                      ) : (
                        "No payments"
                      )}
                    </div>
                  </td>
                  <td data-label="Status">
                    <span
                      className="badge-pill"
                      style={{
                        backgroundColor: status.bg,
                        color: status.color,
                      }}
                    >
                      <StatusIcon size={12} />
                      {status.label}
                    </span>
                    {invoice.payments?.length > 0 && (
                      <div
                        className="cell-muted"
                        style={{ fontSize: "11px", marginTop: "4px" }}
                      >
                        {invoice.payments.length} payment(s)
                      </div>
                    )}
                  </td>
                  <td className="cell-actions-wrap" data-label="Actions">
                    <div className="cell-actions">
                      {!invoice.is_paid && (
                        <button
                          className="table-icon-btn"
                          onClick={() => openPaymentModal(invoice)}
                          aria-label="Pay"
                          title="Pay"
                          style={{ color: "var(--success)" }}
                        >
                          {/* <CreditCard size={16} /> */}Pay
                        </button>
                      )}

                      {showGenerateButton && (
                        <button
                          className="table-icon-btn"
                          onClick={() => generateNextInvoice(invoice)}
                          disabled={generatingId === invoice.id}
                          aria-label="Generate next"
                          title="Generate next month"
                          style={{ color: "var(--accent-color)" }}
                        >
                          <Plus size={16} />
                        </button>
                      )}

                      <button
                        className="table-icon-btn danger"
                        onClick={() => deleteInvoice(invoice.id)}
                        aria-label="Delete"
                        title="Delete"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredInvoices.length === 0 && (
          <div className="table-empty-state">
            <CreditCard size={40} style={{ marginBottom: 10, opacity: 0.5 }} />
            <h3>No invoices found</h3>
            <p>
              {searchTerm || filterStatus !== "all" || filterPeriod !== "all"
                ? "Try adjusting your filters"
                : "Invoices will appear here when rentals are created"}
            </p>
            {(searchTerm ||
              filterStatus !== "all" ||
              filterPeriod !== "all") && (
              <button
                className="btn-secondary"
                style={{ marginTop: 12 }}
                onClick={clearFilters}
              >
                Clear Filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Payment Modal */}
      <Modal
        open={showPaymentModal}
        onClose={() => {
          setShowPaymentModal(false);
          setSelectedInvoice(null);
          setPayAmount("");
          setModalError("");
          setIsSubmitting(false);
        }}
        title="Record Payment"
        subtitle={
          selectedInvoice
            ? `Invoice for ${selectedInvoice.rentals?.tenants?.full_name || "tenant"}`
            : ""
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
                setSelectedInvoice(null);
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
        {selectedInvoice && (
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
                  Invoice Amount
                </span>
                <span
                  className="payment-summary-value"
                  style={{ fontWeight: "bold" }}
                >
                  {formatCurrency(selectedInvoice.amount_due)}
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
                  Total Paid
                </span>
                <span
                  className="payment-summary-value"
                  style={{ color: "var(--success)", fontWeight: "bold" }}
                >
                  {formatCurrency(totalPaid(selectedInvoice))}
                </span>
              </div>
              <div
                className="payment-summary-row"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "8px 0",
                  fontWeight: "bold",
                }}
              >
                <span
                  className="payment-summary-label"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Remaining
                </span>
                <span
                  className="payment-summary-value"
                  style={{ color: "var(--danger)" }}
                >
                  {formatCurrency(getRemaining(selectedInvoice))}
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
                  max={getRemaining(selectedInvoice)}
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
                  Max: {formatCurrency(getRemaining(selectedInvoice))}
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
    </div>
  );
}
