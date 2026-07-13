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
  const [activeModal, setActiveModal] = useState(null); // "payment" | "regenerate" | "reminder"

  return (
    <>
      <div className="quick-actions-panel">
        <h3>Quick Actions</h3>
        <div className="quick-actions-grid">
          <button
            className="quick-action-btn"
            onClick={() => setActiveModal("payment")}
          >
            <span
              className="quick-action-icon"
              style={{ background: "#22c55e" }}
            >
              <CreditCard size={20} />
            </span>
            <span className="quick-action-label">Submit Payment</span>
          </button>

          <button
            className="quick-action-btn"
            onClick={() => setActiveModal("regenerate")}
          >
            <span
              className="quick-action-icon"
              style={{ background: "#4f46e5" }}
            >
              <RefreshCw size={20} />
            </span>
            <span className="quick-action-label">Regenerate Invoice</span>
          </button>

          <button
            className="quick-action-btn"
            onClick={() => setActiveModal("reminder")}
          >
            <span
              className="quick-action-icon"
              style={{ background: "#f59e0b" }}
            >
              <Send size={20} />
            </span>
            <span className="quick-action-label">Send Reminder</span>
          </button>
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
function PaymentSubmitModal({ open, onClose, user, isSuperAdmin, onDataChanged }) {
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

  function handleOpenChange(isOpen) {
    if (isOpen && !loaded) loadUnpaidInvoices();
  }

  useEffect(() => {
    if (open && !loaded && !loading) handleOpenChange(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
      setSelected(null);
      setAmount("");
      setLoaded(false);
      onDataChanged?.();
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
      size="sm"
      footer={
        selected ? (
          <>
            <button className="btn-secondary" onClick={() => setSelected(null)}>
              Back
            </button>
            <button
              className="btn-primary"
              onClick={submitPayment}
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Record Payment"}
            </button>
          </>
        ) : null
      }
    >
      {error && <p className="error-text">{error}</p>}
      {success && (
        <p className="success-text" style={{ display: "flex", gap: 6 }}>
          <CheckCircle size={16} /> {success}
        </p>
      )}

      {!selected ? (
        <>
          <div className="search-bar">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder="Search tenant or property..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="qa-empty">
              <Loader2 className="spin" size={20} />
              <p>Loading unpaid invoices...</p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="qa-empty">No unpaid invoices found.</p>
          ) : (
            <div className="qa-search-list">
              {filtered.map((inv) => (
                <button
                  key={inv.id}
                  className="qa-list-item"
                  onClick={() => selectInvoice(inv)}
                >
                  <div>
                    <div className="qa-list-item-name">
                      {inv.rentals?.tenants?.full_name || "Unknown tenant"}
                    </div>
                    <div className="qa-list-item-meta">
                      {inv.rentals?.properties?.name || "—"} · Due{" "}
                      {inv.due_date}
                    </div>
                  </div>
                  <div className="qa-list-item-meta">
                    ৳{remainingFor(inv).toLocaleString()}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div>
          <div className="detail-row">
            <span className="detail-label">Tenant</span>
            <span className="detail-value">
              {selected.rentals?.tenants?.full_name}
            </span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Property</span>
            <span className="detail-value">
              {selected.rentals?.properties?.name}
            </span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Remaining</span>
            <span className="detail-value">
              ৳{remainingFor(selected).toLocaleString()}
            </span>
          </div>

          <label style={{ display: "block", marginTop: 14 }}>
            Amount
            <input
              type="number"
              min="0"
              className="customInput"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label style={{ display: "block", marginTop: 10 }}>
            Payment Method
            <select
              className="customInput"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="cash">Cash</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </select>
          </label>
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

      // Keep only the most recent invoice per rental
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
      onDataChanged?.();
      setLoaded(false);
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
      size="sm"
    >
      {error && <p className="error-text">{error}</p>}
      {success && (
        <p className="success-text" style={{ display: "flex", gap: 6 }}>
          <CheckCircle size={16} /> {success}
        </p>
      )}

      <div className="search-bar">
        <Search size={16} className="search-icon" />
        <input
          type="text"
          placeholder="Search tenant or property..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="qa-empty">
          <Loader2 className="spin" size={20} />
          <p>Loading rentals...</p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="qa-empty">No rentals with invoices found.</p>
      ) : (
        <div className="qa-search-list">
          {filtered.map((inv) => (
            <div key={inv.id} className="qa-list-item" style={{ cursor: "default" }}>
              <div>
                <div className="qa-list-item-name">
                  {inv.rentals?.tenants?.full_name || "Unknown tenant"}
                </div>
                <div className="qa-list-item-meta">
                  {inv.rentals?.properties?.name || "—"} · Last due{" "}
                  {inv.due_date}
                </div>
              </div>
              <button
                className="btn-secondary"
                style={{ padding: "6px 10px", fontSize: 12 }}
                onClick={() => regenerate(inv)}
                disabled={generatingId === inv.id}
              >
                {generatingId === inv.id ? "..." : "Regenerate"}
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
function ReminderSenderModal({ open, onClose, user, isSuperAdmin, onDataChanged }) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
      setSuccess(`Reminder ready for ${row.tenant_name} — sent via WhatsApp.`);
      onDataChanged?.();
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
      size="sm"
    >
      {error && <p className="error-text">{error}</p>}
      {success && (
        <p className="success-text" style={{ display: "flex", gap: 6 }}>
          <CheckCircle size={16} /> {success}
        </p>
      )}

      <div className="search-bar">
        <Search size={16} className="search-icon" />
        <input
          type="text"
          placeholder="Search tenant or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="qa-empty">
          <Loader2 className="spin" size={20} />
          <p>Loading overdue tenants...</p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="qa-empty">No overdue invoices right now 🎉</p>
      ) : (
        <div className="qa-search-list">
          {filtered.map((r) => (
            <div
              key={r.invoice_id}
              className="qa-list-item"
              style={{ cursor: "default" }}
            >
              <div>
                <div className="qa-list-item-name">{r.tenant_name}</div>
                <div className="qa-list-item-meta">
                  ৳{Number(r.amount_due).toLocaleString()} · {r.days_overdue}{" "}
                  days overdue
                </div>
              </div>
              <button
                className="btn-whatsapp"
                style={{ padding: "6px 10px", fontSize: 12 }}
                onClick={() => sendReminder(r)}
                disabled={sendingId === r.invoice_id}
              >
                {sendingId === r.invoice_id ? "..." : "Send"}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
