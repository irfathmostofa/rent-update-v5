import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";

import {
  CreditCard,
  RefreshCw,
  Send,
  Search,
  Loader2,
  CheckCircle,
  Wallet,
  FileText,
  Bell,
  Users,
  Building2,
  Calendar,
  Phone,
  User,
  ArrowRight,
} from "lucide-react";
import {
  BANGLA_DEFAULT_TEMPLATES,
  renderTemplate,
  buildWhatsAppLink,
} from "../lib/messageTemplates";
import Modal from "./Modal";

// Same pattern used on Overview / Overdue: cottage rentals link via
// cottage_room_id, not property_id, so both paths need to be walked to get
// the full, correct set of rental ids that belong to a given owner.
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

export default function QuickActions({ onDataChanged }) {
  const { user, isSuperAdmin } = useAuth();
  const [activeModal, setActiveModal] = useState(null);

  const actions = [
    {
      id: "payment",
      label: "Submit Payment",
      icon: CreditCard,
      color: "var(--chip-green-fg)",
      bgColor: "var(--chip-green-bg)",
      description: "Record a payment against an invoice",
    },
    {
      id: "regenerate",
      label: "Regenerate Invoice",
      icon: RefreshCw,
      color: "var(--chip-indigo-fg)",
      bgColor: "var(--chip-indigo-bg)",
      description: "Generate next month's invoice",
    },
    {
      id: "reminder",
      label: "Send Reminder",
      icon: Send,
      color: "var(--chip-yellow-fg)",
      bgColor: "var(--chip-yellow-bg)",
      description: "Send WhatsApp reminders",
    },
  ];

  return (
    <>
      <div className="quick-actions-modern">
        <div className="quick-actions-header">
          <h3>Quick Actions</h3>
          <p className="quick-actions-subtitle">
            Common tasks at your fingertips
          </p>
        </div>
        <div className="quick-actions-grid-modern">
          {actions.map((action) => (
            <button
              key={action.id}
              className="quick-action-card-modern"
              onClick={() => setActiveModal(action.id)}
            >
              <div
                className="quick-action-icon-wrapper"
                style={{ background: action.bgColor }}
              >
                <action.icon size={24} style={{ color: action.color }} />
              </div>
              <div className="quick-action-content">
                <span className="quick-action-label-modern">
                  {action.label}
                </span>
                <span className="quick-action-description">
                  {action.description}
                </span>
              </div>
              <ArrowRight size={16} className="quick-action-arrow" />
            </button>
          ))}
        </div>
      </div>

      <PaymentSubmitModal
        open={activeModal === "payment"}
        onClose={() => setActiveModal(null)}
        user={user}
        isSuperAdmin={isSuperAdmin}
        onDataChanged={onDataChanged}
      />
      <InvoiceRegenerateModal
        open={activeModal === "regenerate"}
        onClose={() => setActiveModal(null)}
        user={user}
        isSuperAdmin={isSuperAdmin}
        onDataChanged={onDataChanged}
      />
      <ReminderSenderModal
        open={activeModal === "reminder"}
        onClose={() => setActiveModal(null)}
        user={user}
        isSuperAdmin={isSuperAdmin}
        onDataChanged={onDataChanged}
      />
    </>
  );
}

/* ============================================
   PAYMENT SUBMIT
   ============================================ */
function PaymentSubmitModal({
  open,
  onClose,
  user,
  isSuperAdmin,
  onDataChanged,
}) {
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loaded, setLoaded] = useState(false);

  async function loadUnpaidInvoices() {
    setLoading(true);
    setError("");
    try {
      const ownerRentalIds = isSuperAdmin
        ? null
        : await getOwnerRentalIds(user.id);

      let query = supabase
        .from("invoices")
        .select(
          `id, amount_due, due_date, rental_id,
           rentals(tenants(full_name, phone_number), properties(name)),
           payments(amount_paid)`,
        )
        .eq("is_paid", false)
        .order("due_date", { ascending: true })
        .limit(100);

      if (!isSuperAdmin) {
        if (!ownerRentalIds || ownerRentalIds.length === 0) {
          setInvoices([]);
          setLoading(false);
          setLoaded(true);
          return;
        }
        query = query.in("rental_id", ownerRentalIds);
      }

      const { data, error } = await query;
      if (error) throw error;
      setInvoices(data || []);
      setLoaded(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open && !loaded && !loading) loadUnpaidInvoices();
  }, [open, loaded, loading]);

  function resetAndClose() {
    setSelected(null);
    setAmount("");
    setMethod("cash");
    setError("");
    setSuccess("");
    setSearch("");
    setLoaded(false);
    setInvoices([]);
    onClose();
  }

  function remainingFor(invoice) {
    const paid = (invoice.payments ?? []).reduce(
      (sum, p) => sum + Number(p.amount_paid),
      0,
    );
    return Math.max(Number(invoice.amount_due) - paid, 0);
  }

  function selectInvoice(invoice) {
    setSelected(invoice);
    setAmount(String(remainingFor(invoice)));
    setError("");
    setSuccess("");
  }

  async function submitPayment() {
    if (!selected) return;
    if (!amount || parseFloat(amount) <= 0) {
      setError("Enter a valid payment amount");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const { error } = await supabase.from("payments").insert({
        invoice_id: selected.id,
        amount_paid: amount,
        payment_method: method,
        note: `Payment for invoice ${selected.id.slice(0, 8)}`,
      });
      if (error) throw error;

      const paidSoFar =
        (selected.payments ?? []).reduce(
          (sum, p) => sum + Number(p.amount_paid),
          0,
        ) + Number(amount);

      if (paidSoFar >= Number(selected.amount_due)) {
        await supabase
          .from("invoices")
          .update({ is_paid: true })
          .eq("id", selected.id);
      }

      setSuccess("Payment recorded successfully!");
      setTimeout(() => {
        setSelected(null);
        setAmount("");
        setLoaded(false);
        onDataChanged?.();
        onClose();
      }, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const filtered = invoices.filter((inv) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      inv.rentals?.tenants?.full_name?.toLowerCase().includes(term) ||
      inv.rentals?.properties?.name?.toLowerCase().includes(term)
    );
  });

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="Submit Payment"
      subtitle="Record a payment against an unpaid invoice"
      size="md"
      footer={
        selected ? (
          <div style={{ display: "flex", gap: "12px", width: "100%" }}>
            <button
              className="btn-secondary"
              onClick={() => setSelected(null)}
              style={{ flex: 1 }}
            >
              Back
            </button>
            <button
              className="btn-primary"
              onClick={submitPayment}
              disabled={submitting}
              style={{ flex: 2 }}
            >
              {submitting ? "Processing..." : "Record Payment"}
            </button>
          </div>
        ) : null
      }
    >
      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      {!selected ? (
        <>
          <div className="search-bar-modern">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search tenant or property..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="loading-state">
              <Loader2 className="spin" size={24} />
              <p>Loading unpaid invoices...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state-modern">
              <CheckCircle size={48} style={{ color: "var(--success)" }} />
              <h4>All caught up!</h4>
              <p>No unpaid invoices found.</p>
            </div>
          ) : (
            <div className="invoice-list-modern">
              {filtered.map((inv) => (
                <button
                  key={inv.id}
                  className="invoice-item-modern"
                  onClick={() => selectInvoice(inv)}
                >
                  <div className="invoice-item-left">
                    <div className="invoice-item-avatar">
                      <User size={16} />
                    </div>
                    <div>
                      <div className="invoice-item-name">
                        {inv.rentals?.tenants?.full_name || "Unknown tenant"}
                      </div>
                      <div className="invoice-item-meta">
                        <Building2 size={12} />
                        {inv.rentals?.properties?.name || "—"}
                        <span className="dot">•</span>
                        <Calendar size={12} />
                        Due {inv.due_date}
                      </div>
                    </div>
                  </div>
                  <div className="invoice-item-amount">
                    ৳{remainingFor(inv).toLocaleString()}
                    <ArrowRight size={14} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="payment-form-modern">
          <div className="payment-summary">
            <div className="payment-summary-item">
              <span className="payment-summary-label">Tenant</span>
              <span className="payment-summary-value">
                {selected.rentals?.tenants?.full_name}
              </span>
            </div>
            <div className="payment-summary-item">
              <span className="payment-summary-label">Property</span>
              <span className="payment-summary-value">
                {selected.rentals?.properties?.name}
              </span>
            </div>
            <div className="payment-summary-item highlight">
              <span className="payment-summary-label">Remaining Balance</span>
              <span className="payment-summary-value amount">
                ৳{remainingFor(selected).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="payment-form-fields">
            <div className="form-field">
              <label>Amount</label>
              <input
                type="number"
                min="0"
                className="customInput"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter amount"
              />
            </div>
            <div className="form-field">
              <label>Payment Method</label>
              <select
                className="customInput"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="cash">💵 Cash</option>
                <option value="bkash">📱 bKash</option>
                <option value="nagad">📱 Nagad</option>
                <option value="bank_transfer">🏦 Bank Transfer</option>
                <option value="other">🔄 Other</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ============================================
   INVOICE REGENERATE
   ============================================ */
function InvoiceRegenerateModal({
  open,
  onClose,
  user,
  isSuperAdmin,
  onDataChanged,
}) {
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [generatingId, setGeneratingId] = useState(null);

  async function loadLatestInvoices() {
    setLoading(true);
    setError("");
    try {
      const ownerRentalIds = isSuperAdmin
        ? null
        : await getOwnerRentalIds(user.id);

      let query = supabase
        .from("invoices")
        .select(
          `id, amount_due, due_date, period_start, rental_id,
           rentals(tenants(full_name), properties(name))`,
        )
        .order("due_date", { ascending: false })
        .limit(200);

      if (!isSuperAdmin) {
        if (!ownerRentalIds || ownerRentalIds.length === 0) {
          setInvoices([]);
          setLoading(false);
          setLoaded(true);
          return;
        }
        query = query.in("rental_id", ownerRentalIds);
      }

      const { data, error } = await query;
      if (error) throw error;

      const seen = new Set();
      const latestPerRental = [];
      for (const inv of data || []) {
        if (!seen.has(inv.rental_id)) {
          seen.add(inv.rental_id);
          latestPerRental.push(inv);
        }
      }

      setInvoices(latestPerRental);
      setLoaded(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open && !loaded && !loading) loadLatestInvoices();
  }, [open, loaded, loading]);

  function resetAndClose() {
    setError("");
    setSuccess("");
    setSearch("");
    setLoaded(false);
    setInvoices([]);
    onClose();
  }

  async function regenerate(invoice) {
    setError("");
    setSuccess("");
    setGeneratingId(invoice.id);
    try {
      const prevStart = new Date(invoice.period_start);
      const nextStart = new Date(prevStart);
      nextStart.setDate(prevStart.getDate() + 30);
      const nextStartStr = nextStart.toISOString().slice(0, 10);

      const { data: existing } = await supabase
        .from("invoices")
        .select("id")
        .eq("rental_id", invoice.rental_id)
        .eq("period_start", nextStartStr)
        .maybeSingle();

      if (existing) {
        setError("Next month's invoice already exists for this rental");
        setGeneratingId(null);
        return;
      }

      const nextEnd = new Date(nextStart);
      nextEnd.setDate(nextStart.getDate() + 29);
      const nextDue = new Date(nextStart);
      nextDue.setDate(nextStart.getDate() + 30);

      const { error } = await supabase.from("invoices").insert({
        rental_id: invoice.rental_id,
        period_start: nextStartStr,
        period_end: nextEnd.toISOString().slice(0, 10),
        due_date: nextDue.toISOString().slice(0, 10),
        amount_due: invoice.amount_due,
      });

      if (error) throw error;
      setSuccess(
        `Next invoice generated for ${invoice.rentals?.tenants?.full_name || "tenant"}.`,
      );
      setTimeout(() => {
        onDataChanged?.();
        setLoaded(false);
        onClose();
      }, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setGeneratingId(null);
    }
  }

  const filtered = invoices.filter((inv) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      inv.rentals?.tenants?.full_name?.toLowerCase().includes(term) ||
      inv.rentals?.properties?.name?.toLowerCase().includes(term)
    );
  });

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="Regenerate Invoice"
      subtitle="Generate next month's invoice for a rental"
      size="md"
    >
      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      <div className="search-bar-modern">
        <Search size={18} />
        <input
          type="text"
          placeholder="Search tenant or property..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="loading-state">
          <Loader2 className="spin" size={24} />
          <p>Loading rentals...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state-modern">
          <FileText size={48} style={{ color: "var(--text-muted)" }} />
          <h4>No rentals found</h4>
          <p>No rentals with invoices found.</p>
        </div>
      ) : (
        <div className="invoice-list-modern">
          {filtered.map((inv) => (
            <div key={inv.id} className="invoice-item-modern regenerate-item">
              <div className="invoice-item-left">
                <div
                  className="invoice-item-avatar"
                  style={{ background: "var(--chip-indigo-bg)" }}
                >
                  <FileText size={16} style={{ color: "var(--chip-indigo-fg)" }} />
                </div>
                <div>
                  <div className="invoice-item-name">
                    {inv.rentals?.tenants?.full_name || "Unknown tenant"}
                  </div>
                  <div className="invoice-item-meta">
                    <Building2 size={12} />
                    {inv.rentals?.properties?.name || "—"}
                    <span className="dot">•</span>
                    <Calendar size={12} />
                    Last due {inv.due_date}
                  </div>
                </div>
              </div>
              <button
                className="btn-regenerate"
                onClick={() => regenerate(inv)}
                disabled={generatingId === inv.id}
              >
                {generatingId === inv.id ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <RefreshCw size={16} />
                )}
                {generatingId === inv.id ? "Generating..." : "Generate Next"}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/* ============================================
   REMINDER SENDER
   ============================================ */
function ReminderSenderModal({
  open,
  onClose,
  user,
  isSuperAdmin,
  onDataChanged,
}) {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [ownerOverdueTemplate, setOwnerOverdueTemplate] = useState(null);

  async function loadOverdue() {
    setLoading(true);
    setError("");
    try {
      let query = supabase
        .from("overdue_invoices")
        .select("*")
        .order("days_overdue", { ascending: false })
        .limit(100);

      if (!isSuperAdmin) {
        const ownerRentalIds = await getOwnerRentalIds(user.id);
        if (ownerRentalIds.length === 0) {
          setRows([]);
          setLoading(false);
          setLoaded(true);
          return;
        }
        query = query.in("rental_id", ownerRentalIds);
      }

      const [{ data, error }, { data: template }] = await Promise.all([
        query,
        supabase
          .from("message_templates")
          .select("id, content")
          .eq("owner_id", user.id)
          .eq("template_type", "overdue")
          .maybeSingle(),
      ]);

      if (error) throw error;
      setRows(data || []);
      setOwnerOverdueTemplate(template || null);
      setLoaded(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open && !loaded && !loading) loadOverdue();
  }, [open, loaded, loading]);

  function resetAndClose() {
    setError("");
    setSuccess("");
    setSearch("");
    setLoaded(false);
    setRows([]);
    onClose();
  }

  async function sendReminder(row) {
    setSendingId(row.invoice_id);
    setError("");
    setSuccess("");
    try {
      const templateContent =
        ownerOverdueTemplate?.content ?? BANGLA_DEFAULT_TEMPLATES.overdue;

      const message = renderTemplate(templateContent, {
        tenant_name: row.tenant_name,
        amount: row.amount_due,
        due_date: row.due_date,
        days_overdue: row.days_overdue,
      });

      const { error } = await supabase.from("message_logs").insert({
        rental_id: row.rental_id,
        invoice_id: row.invoice_id,
        template_id: ownerOverdueTemplate?.id ?? null,
        channel: "whatsapp",
        recipient_phone: row.phone_number,
        final_message: message,
        status: "sent",
      });
      if (error) throw error;

      window.open(buildWhatsAppLink(row.phone_number, message), "_blank");
      setSuccess(`Reminder sent to ${row.tenant_name} via WhatsApp.`);
      setTimeout(() => {
        onDataChanged?.();
        onClose();
      }, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingId(null);
    }
  }

  const filtered = rows.filter((r) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      r.tenant_name?.toLowerCase().includes(term) ||
      r.phone_number?.includes(term)
    );
  });

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="Send Reminder"
      subtitle="Bangla WhatsApp reminders for overdue tenants"
      size="md"
    >
      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      <div className="search-bar-modern">
        <Search size={18} />
        <input
          type="text"
          placeholder="Search tenant or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="loading-state">
          <Loader2 className="spin" size={24} />
          <p>Loading overdue tenants...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state-modern">
          <CheckCircle size={48} style={{ color: "var(--success)" }} />
          <h4>No overdue invoices 🎉</h4>
          <p>All invoices are paid up to date!</p>
        </div>
      ) : (
        <div className="invoice-list-modern">
          {filtered.map((r) => (
            <div
              key={r.invoice_id}
              className="invoice-item-modern reminder-item"
            >
              <div className="invoice-item-left">
                <div
                  className="invoice-item-avatar"
                  style={{ background: "var(--chip-yellow-bg)" }}
                >
                  <Bell size={16} style={{ color: "var(--chip-yellow-fg)" }} />
                </div>
                <div>
                  <div className="invoice-item-name">{r.tenant_name}</div>
                  <div className="invoice-item-meta">
                    <Phone size={12} />
                    {r.phone_number}
                    <span className="dot">•</span>
                    <Calendar size={12} />
                    {r.days_overdue} days overdue
                  </div>
                </div>
              </div>
              <div className="invoice-item-right">
                <div className="invoice-item-amount overdue-amount">
                  ৳{Number(r.amount_due).toLocaleString()}
                </div>
                <button
                  className="btn-send-reminder"
                  onClick={() => sendReminder(r)}
                  disabled={sendingId === r.invoice_id}
                >
                  {sendingId === r.invoice_id ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Send size={16} />
                  )}
                  {sendingId === r.invoice_id ? "Sending..." : "Send"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
