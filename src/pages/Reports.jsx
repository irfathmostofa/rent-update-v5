import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  TrendingUp,
  AlertCircle,
  Home,
  Users,
  Building2,
  Wallet,
  Printer,
  RefreshCw,
} from "lucide-react";

const TABS = [
  { id: "income", label: "Income" },
  { id: "due", label: "Due" },
  { id: "occupancy", label: "Occupancy" },
  { id: "tenant", label: "Tenant" },
  { id: "property", label: "Property" },
  { id: "payments", label: "Payment History" },
];

export default function Reports() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("income");
  const [properties, setProperties] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [payments, setPayments] = useState([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const { data: propertyRows } = await supabase.from("properties").select(`
        *,
        apartment_details(*),
        cottage_rooms(*)
      `);

      const { data: rentalRows } = await supabase.from("rentals").select(`
        *,
        tenants(*),
        properties(id, name, address, city),
        cottage_rooms(id, room_number, properties(id, name, address, city)),
        rental_status(name),
        invoices(*)
      `);

      const allInvoiceIds = (rentalRows || []).flatMap((r) =>
        (r.invoices || []).map((i) => i.id),
      );

      const { data: paymentRows } = allInvoiceIds.length
        ? await supabase
            .from("payments")
            .select("id, invoice_id, amount_paid, payment_method, paid_at")
            .in("invoice_id", allInvoiceIds)
        : { data: [] };

      setProperties(propertyRows || []);
      setRentals(rentalRows || []);
      setPayments(paymentRows || []);
    } catch (err) {
      console.error("Error loading reports:", err);
      toast.error("Could not load report data");
    } finally {
      setLoading(false);
    }
  }

  function propertyOf(rental) {
    return rental.property_id
      ? rental.properties
      : rental.cottage_rooms?.properties;
  }

  function paidFor(invoiceId) {
    return payments
      .filter((p) => p.invoice_id === invoiceId)
      .reduce((sum, p) => sum + Number(p.amount_paid), 0);
  }

  // ---------- Income report: payments grouped by month ----------
  const incomeByMonth = useMemo(() => {
    const map = {};
    payments.forEach((p) => {
      const month = new Date(p.paid_at).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
      });
      map[month] = (map[month] || 0) + Number(p.amount_paid);
    });
    return Object.entries(map).sort(
      (a, b) => new Date(b[0]) - new Date(a[0]),
    );
  }, [payments]);

  const totalIncome = useMemo(
    () => payments.reduce((sum, p) => sum + Number(p.amount_paid), 0),
    [payments],
  );

  // ---------- Due report: unpaid/partial invoices ----------
  const dueInvoices = useMemo(() => {
    const rows = [];
    rentals.forEach((r) => {
      (r.invoices || []).forEach((inv) => {
        if (inv.is_paid) return;
        const paid = paidFor(inv.id);
        const balance = Number(inv.amount_due) - paid;
        if (balance <= 0) return;
        const property = propertyOf(r);
        const daysOverdue = Math.max(
          0,
          Math.floor(
            (new Date() - new Date(inv.due_date)) / (1000 * 60 * 60 * 24),
          ),
        );
        rows.push({
          invoiceId: inv.id,
          tenantName: r.tenants?.full_name,
          tenantPhone: r.tenants?.phone_number,
          propertyName: property?.name,
          amountDue: Number(inv.amount_due),
          paid,
          balance,
          dueDate: inv.due_date,
          daysOverdue,
        });
      });
    });
    return rows.sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [rentals, payments]);

  const totalDue = useMemo(
    () => dueInvoices.reduce((sum, i) => sum + i.balance, 0),
    [dueInvoices],
  );

  // ---------- Occupancy report ----------
  const occupancyRows = useMemo(() => {
    return properties.map((p) => {
      const isApartment = !!p.apartment_details;
      let totalUnits = 0;
      let occupiedUnits = 0;

      if (isApartment) {
        totalUnits = 1;
        occupiedUnits = rentals.some(
          (r) => r.property_id === p.id && r.status_id === 1,
        )
          ? 1
          : 0;
      } else {
        totalUnits = p.cottage_rooms?.length || 0;
        occupiedUnits = (p.cottage_rooms || []).filter(
          (cr) => cr.is_occupied,
        ).length;
      }

      return {
        id: p.id,
        name: p.name,
        type: isApartment ? "Apartment" : "Cottage",
        totalUnits,
        occupiedUnits,
        vacantUnits: totalUnits - occupiedUnits,
        occupancyPct:
          totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0,
      };
    });
  }, [properties, rentals]);

  const occupancySummary = useMemo(() => {
    const total = occupancyRows.reduce((s, r) => s + r.totalUnits, 0);
    const occupied = occupancyRows.reduce((s, r) => s + r.occupiedUnits, 0);
    return { total, occupied, vacant: total - occupied };
  }, [occupancyRows]);

  // ---------- Tenant report ----------
  const tenantRows = useMemo(() => {
    return rentals
      .filter((r) => r.tenants)
      .map((r) => {
        const property = propertyOf(r);
        return {
          id: r.id,
          tenantName: r.tenants?.full_name,
          phone: r.tenants?.phone_number,
          propertyName: property?.name,
          monthlyRent: r.monthly_rent,
          startDate: r.start_date,
          status: r.rental_status?.name || (r.status_id === 1 ? "active" : "ended"),
        };
      });
  }, [rentals]);

  // ---------- Property report ----------
  // (reuses occupancyRows, joined with rent figures)
  const propertyRows = useMemo(() => {
    return properties.map((p) => {
      const occ = occupancyRows.find((o) => o.id === p.id);
      const monthlyPotential = p.apartment_details
        ? Number(p.apartment_details.monthly_rent || 0)
        : (p.cottage_rooms || []).reduce(
            (sum, r) => sum + Number(r.seat_cost || 0) * (r.seat_capacity || 0),
            0,
          );
      return {
        id: p.id,
        name: p.name,
        address: p.address,
        city: p.city,
        type: occ?.type,
        totalUnits: occ?.totalUnits || 0,
        occupiedUnits: occ?.occupiedUnits || 0,
        monthlyPotential,
      };
    });
  }, [properties, occupancyRows]);

  // ---------- Payment history ----------
  const paymentHistory = useMemo(() => {
    const rentalByInvoice = {};
    rentals.forEach((r) => {
      (r.invoices || []).forEach((inv) => {
        rentalByInvoice[inv.id] = r;
      });
    });

    return payments
      .map((p) => {
        const r = rentalByInvoice[p.invoice_id];
        const property = r ? propertyOf(r) : null;
        return {
          id: p.id,
          amount: Number(p.amount_paid),
          method: p.payment_method,
          paidAt: p.paid_at,
          tenantName: r?.tenants?.full_name,
          propertyName: property?.name,
        };
      })
      .sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  }, [payments, rentals]);

  // ---------- Auto monthly invoice generation ----------
  // Bulk version of the same 30-day rolling-cycle logic used for a single
  // rental elsewhere in the app: for every active rental, if the most
  // recent invoice's period has already ended, generate the next one.
  // Idempotent — safe to run any time, won't create duplicates.
  async function generateMonthlyInvoices() {
    setGenerating(true);
    let created = 0;
    let skipped = 0;

    try {
      for (const rental of rentals) {
        if (rental.status_id !== 1) continue;

        const invoices = rental.invoices || [];
        if (invoices.length === 0) continue;

        const latest = [...invoices].sort(
          (a, b) => new Date(b.period_start) - new Date(a.period_start),
        )[0];

        const periodEnd = new Date(latest.period_end);
        const today = new Date();

        // Only generate the next cycle once the current one has ended
        if (today <= periodEnd) {
          skipped++;
          continue;
        }

        const nextStart = new Date(latest.period_start);
        nextStart.setDate(nextStart.getDate() + 30);
        const nextEnd = new Date(nextStart);
        nextEnd.setDate(nextStart.getDate() + 29);
        const nextDue = new Date(nextStart);
        nextDue.setDate(nextStart.getDate() + 30);
        const nextStartStr = nextStart.toISOString().slice(0, 10);

        // Guard against double-generation (e.g. clicking twice quickly)
        const { data: existing } = await supabase
          .from("invoices")
          .select("id")
          .eq("rental_id", rental.id)
          .eq("period_start", nextStartStr)
          .maybeSingle();

        if (existing) {
          skipped++;
          continue;
        }

        const { error } = await supabase.from("invoices").insert({
          rental_id: rental.id,
          period_start: nextStartStr,
          period_end: nextEnd.toISOString().slice(0, 10),
          due_date: nextDue.toISOString().slice(0, 10),
          amount_due: rental.monthly_rent,
        });

        if (!error) created++;
      }

      toast.success(
        created > 0
          ? `Generated ${created} invoice${created === 1 ? "" : "s"}${skipped ? ` (${skipped} not yet due)` : ""}`
          : "Nothing to generate — every active rental is already covered",
      );
      await loadAll();
    } catch (err) {
      toast.error(err.message || "Could not generate invoices");
    } finally {
      setGenerating(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  if (loading) {
    return (
      <div className="reports-page">
        <p className="muted">Loading reports...</p>
      </div>
    );
  }

  return (
    <div className="reports-page">
      <div className="page-header no-print">
        <div>
          <h2>Reports</h2>
          <p className="subtitle">Income, occupancy, dues, and history at a glance</p>
        </div>
        <div className="reports-header-actions">
          <button
            className="btn-secondary"
            onClick={generateMonthlyInvoices}
            disabled={generating}
          >
            <RefreshCw size={16} className={generating ? "spin" : ""} />
            {generating ? "Generating..." : "Generate This Month's Invoices"}
          </button>
          <button className="btn-primary" onClick={handlePrint}>
            <Printer size={16} />
            Print
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="summary-grid no-print">
        <div className="summary-card">
          <span className="label">
            <TrendingUp size={13} /> Total Income
          </span>
          <span className="value success">৳{totalIncome.toLocaleString()}</span>
        </div>
        <div className="summary-card">
          <span className="label">
            <AlertCircle size={13} /> Total Due
          </span>
          <span className="value danger">৳{totalDue.toLocaleString()}</span>
        </div>
        <div className="summary-card">
          <span className="label">
            <Home size={13} /> Occupied Units
          </span>
          <span className="value">
            {occupancySummary.occupied}/{occupancySummary.total}
          </span>
        </div>
        <div className="summary-card">
          <span className="label">
            <Users size={13} /> Active Tenants
          </span>
          <span className="value">
            {tenantRows.filter((t) => t.status === "active").length}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="report-tabs no-print">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`report-tab ${activeTab === t.id ? "active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="print-title">
        Report: {TABS.find((t) => t.id === activeTab)?.label} —{" "}
        {new Date().toLocaleDateString()}
      </div>

      {/* Income */}
      {activeTab === "income" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Income</th>
              </tr>
            </thead>
            <tbody>
              {incomeByMonth.length === 0 && (
                <tr>
                  <td colSpan={2} className="muted">
                    No payments recorded yet.
                  </td>
                </tr>
              )}
              {incomeByMonth.map(([month, amount]) => (
                <tr key={month}>
                  <td>{month}</td>
                  <td>৳{amount.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Due */}
      {activeTab === "due" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Tenant</th>
                <th>Property</th>
                <th>Due Date</th>
                <th>Amount Due</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Days Overdue</th>
              </tr>
            </thead>
            <tbody>
              {dueInvoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">
                    Nothing outstanding — everyone's paid up.
                  </td>
                </tr>
              )}
              {dueInvoices.map((row) => (
                <tr key={row.invoiceId}>
                  <td>{row.tenantName}</td>
                  <td>{row.propertyName}</td>
                  <td>{new Date(row.dueDate).toLocaleDateString()}</td>
                  <td>৳{row.amountDue.toLocaleString()}</td>
                  <td>৳{row.paid.toLocaleString()}</td>
                  <td className="danger">৳{row.balance.toLocaleString()}</td>
                  <td>
                    {row.daysOverdue > 0 ? `${row.daysOverdue} days` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Occupancy */}
      {activeTab === "occupancy" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Property</th>
                <th>Type</th>
                <th>Total Units</th>
                <th>Occupied</th>
                <th>Vacant</th>
                <th>Occupancy</th>
              </tr>
            </thead>
            <tbody>
              {occupancyRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.type}</td>
                  <td>{row.totalUnits}</td>
                  <td>{row.occupiedUnits}</td>
                  <td>{row.vacantUnits}</td>
                  <td>{row.occupancyPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tenant */}
      {activeTab === "tenant" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Tenant</th>
                <th>Phone</th>
                <th>Property</th>
                <th>Monthly Rent</th>
                <th>Start Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tenantRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.tenantName}</td>
                  <td>{row.phone}</td>
                  <td>{row.propertyName}</td>
                  <td>৳{Number(row.monthlyRent).toLocaleString()}</td>
                  <td>{new Date(row.startDate).toLocaleDateString()}</td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Property */}
      {activeTab === "property" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Property</th>
                <th>Type</th>
                <th>Address</th>
                <th>Units</th>
                <th>Occupied</th>
                <th>Monthly Potential</th>
              </tr>
            </thead>
            <tbody>
              {propertyRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.type}</td>
                  <td>
                    {row.address}
                    {row.city ? `, ${row.city}` : ""}
                  </td>
                  <td>{row.totalUnits}</td>
                  <td>{row.occupiedUnits}</td>
                  <td>৳{row.monthlyPotential.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment History */}
      {activeTab === "payments" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Tenant</th>
                <th>Property</th>
                <th>Method</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {paymentHistory.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    No payments recorded yet.
                  </td>
                </tr>
              )}
              {paymentHistory.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.paidAt).toLocaleDateString()}</td>
                  <td>{row.tenantName}</td>
                  <td>{row.propertyName}</td>
                  <td>{row.method?.replace("_", " ")}</td>
                  <td>৳{row.amount.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <style>{`
        .reports-page {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .reports-header-actions {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }

        .summary-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
          gap: 12px;
        }

        .summary-card {
          background: var(--bg-secondary, #fff);
          border: 1px solid var(--border-color, #e2e8f0);
          border-radius: 12px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .summary-card .label {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          color: var(--text-muted, #94a3b8);
        }

        .summary-card .value {
          font-size: 20px;
          font-weight: 700;
          color: var(--text-primary, #0f172a);
        }

        .summary-card .value.success { color: var(--success, #16a34a); }
        .summary-card .value.danger { color: var(--danger, #dc2626); }

        .report-tabs {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          border-bottom: 1px solid var(--border-color, #e2e8f0);
          padding-bottom: 4px;
        }

        .report-tab {
          padding: 8px 14px;
          border: none;
          background: none;
          color: var(--text-secondary, #64748b);
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          white-space: nowrap;
          border-radius: 8px 8px 0 0;
        }

        .report-tab.active {
          color: var(--accent-color, #4f46e5);
          background: var(--bg-secondary, #fff);
          box-shadow: inset 0 -2px 0 var(--accent-color, #4f46e5);
        }

        .report-table-wrap {
          overflow-x: auto;
          background: var(--bg-secondary, #fff);
          border: 1px solid var(--border-color, #e2e8f0);
          border-radius: 12px;
        }

        .report-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }

        .report-table th {
          text-align: left;
          padding: 10px 14px;
          background: var(--bg-primary, #f8fafc);
          color: var(--text-secondary, #64748b);
          font-weight: 600;
          border-bottom: 1px solid var(--border-color, #e2e8f0);
          white-space: nowrap;
        }

        .report-table td {
          padding: 10px 14px;
          border-bottom: 1px solid var(--border-color, #e2e8f0);
          color: var(--text-primary, #0f172a);
        }

        .report-table td.danger { color: var(--danger, #dc2626); font-weight: 600; }
        .report-table td.muted { color: var(--text-muted, #94a3b8); text-align: center; padding: 24px; }

        .print-title {
          display: none;
        }

        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        @media print {
          .no-print {
            display: none !important;
          }
          .print-title {
            display: block;
            font-size: 16px;
            font-weight: 700;
            margin-bottom: 12px;
          }
          .report-table-wrap {
            border: none;
          }
          .report-table th {
            background: none !important;
          }
        }
      `}</style>
    </div>
  );
}
