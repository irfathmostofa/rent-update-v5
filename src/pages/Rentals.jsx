import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import Modal from "../components/Modal";
import {
  Search,
  Filter,
  Plus,
  Edit,
  Trash2,
  Eye,
  Users,
  Home,
  Building2,
  DollarSign,
  Calendar,
  X,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  XCircle,
  Clock,
  Phone,
  Mail,
  Key,
  User,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function Rentals() {
  const { user, isSuperAdmin } = useAuth();
  const [rentals, setRentals] = useState([]);
  const [filteredRentals, setFilteredRentals] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingRental, setEditingRental] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [viewingRental, setViewingRental] = useState(null);
  const navigate = useNavigate();
  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterProperty, setFilterProperty] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [propertyOptions, setPropertyOptions] = useState([]);

  // Form fields
  const [tenantName, setTenantName] = useState("");
  const [tenantPhone, setTenantPhone] = useState("");
  const [tenantEmail, setTenantEmail] = useState("");
  const [tenantNid, setTenantNid] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [cottageRoomId, setCottageRoomId] = useState("");
  const [seatsBooked, setSeatsBooked] = useState(1);
  const [monthlyRent, setMonthlyRent] = useState("");
  const [statusOptions, setStatusOptions] = useState("");
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [dueDay, setDueDay] = useState(1);

  const selectedProperty = properties.find((p) => p.id === propertyId);

  // Status options
  async function fetchStatusOptions() {
    setLoading(true);
    try {
      const { data, error } = await supabase.from("rental_status").select("*");
      setStatusOptions(data);
    } catch (error) {}
  }
  useEffect(() => {
    fetchStatusOptions();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      // Load properties first
      const { data: propertyRows, error: propertyError } = await supabase
        .from("properties")
        .select("*, apartment_details(*), cottage_rooms(*)");

      if (propertyError) throw propertyError;
      setProperties(propertyRows ?? []);

      // Extract property options for filter
      const options =
        propertyRows?.map((p) => ({
          id: p.id,
          name: p.name,
        })) || [];
      setPropertyOptions(options);

      // Load rentals with all related data
      // NOTE: cottage_rooms here also pulls property_id so we can match
      // cottage rentals back to their parent property (rentals.property_id
      // is left null for cottage bookings — see filter fix below).
      const { data: rentalRows, error: rentalError } = await supabase
        .from("rentals")
        .select(
          `
          *,
          tenants(*),
          properties(
            id,
            name,
            address,
            city,
            property_type_id
          ),
          cottage_rooms(
            id,
            property_id,
            room_number,
            seat_capacity,
            seat_cost,
            is_occupied
          ),
          rental_status(name),
          invoices(
            id,
            amount_due,
            due_date,
            is_paid,
            period_start,
            period_end
          )
        `,
        )
        .order("created_at", { ascending: false });

      if (rentalError) throw rentalError;

      // Get payments for each rental
      const rentalsWithPayments = await Promise.all(
        (rentalRows || []).map(async (rental) => {
          const { data: payments } = await supabase
            .from("payments")
            .select("id, amount_paid, paid_at, payment_method")
            .in("invoice_id", rental.invoices?.map((i) => i.id) || []);

          return {
            ...rental,
            payments: payments || [],
          };
        }),
      );

      setRentals(rentalsWithPayments);
      setFilteredRentals(rentalsWithPayments);
    } catch (error) {
      console.error("Error loading data:", error);
      setError("Failed to load rentals");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Apply filters
  useEffect(() => {
    let filtered = [...rentals];

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.tenants?.full_name?.toLowerCase().includes(term) ||
          r.tenants?.phone_number?.includes(term) ||
          r.properties?.name?.toLowerCase().includes(term) ||
          r.cottage_rooms?.room_number?.includes(term),
      );
    }

    // Status filter
    if (filterStatus !== "all") {
      filtered = filtered.filter((r) => r.status_id === parseInt(filterStatus));
    }

    // Property filter
    // FIX: cottage rentals have rental.property_id === null (they link via
    // cottage_room_id instead), so comparing r.property_id directly always
    // missed cottage rentals. Match on the room's own property_id too.
    if (filterProperty !== "all") {
      filtered = filtered.filter(
        (r) =>
          r.property_id === filterProperty ||
          r.cottage_rooms?.property_id === filterProperty,
      );
    }

    setFilteredRentals(filtered);
  }, [rentals, searchTerm, filterStatus, filterProperty]);

  // Get status info
  function getStatusInfo(statusId) {
    const status = statusOptions.find((s) => s.id === statusId);
    return status || statusOptions[0];
  }

  // Get status icon
  function getStatusIcon(statusId) {
    switch (statusId) {
      case 1:
        return CheckCircle;
      case 2:
        return XCircle;
      case 3:
        return Clock;
      default:
        return Clock;
    }
  }

  // Live seat math for a cottage room: how many seats are currently booked
  // by ACTIVE rentals (status_id === 1), optionally excluding one rental
  // (used while editing, so a rental doesn't "block" its own seats).
  function getRoomBookedSeats(roomId, excludeRentalId = null) {
    return rentals
      .filter(
        (r) =>
          r.cottage_room_id === roomId &&
          r.status_id === 1 &&
          r.id !== excludeRentalId,
      )
      .reduce((sum, r) => sum + (r.seats_booked || 0), 0);
  }

  function getRoomAvailableSeats(room, excludeRentalId = null) {
    if (!room) return 0;
    const booked = getRoomBookedSeats(room.id, excludeRentalId);
    return Math.max((room.seat_capacity || 0) - booked, 0);
  }

  // Reset form
  function resetForm() {
    setTenantName("");
    setTenantPhone("");
    setTenantEmail("");
    setTenantNid("");
    setPropertyId("");
    setCottageRoomId("");
    setSeatsBooked(1);
    setMonthlyRent("");
    setStartDate(new Date().toISOString().slice(0, 10));
    setDueDay(1);
    setEditingRental(null);
    setError("");
  }

  // Handle edit
  async function handleEdit(rental) {
    setEditingRental(rental);
    setTenantName(rental.tenants?.full_name || "");
    setTenantPhone(rental.tenants?.phone_number || "");
    setTenantEmail(rental.tenants?.email || "");
    setTenantNid(rental.tenants?.nid_number || "");
    setPropertyId(
      rental.property_id || rental.cottage_rooms?.property_id || "",
    );
    setCottageRoomId(rental.cottage_room_id || "");
    setSeatsBooked(rental.seats_booked || 1);
    setMonthlyRent(rental.monthly_rent || "");
    setStartDate(rental.start_date || "");
    setDueDay(rental.due_day_of_month || 1);
    setShowForm(true);
  }

  // Handle delete
  async function handleDelete(rentalId) {
    if (
      !confirm(
        "Are you sure you want to delete this rental? This will also delete all associated invoices and payments.",
      )
    )
      return;

    try {
      const rental = rentals.find((r) => r.id === rentalId);

      const { error } = await supabase
        .from("rentals")
        .delete()
        .eq("id", rentalId);

      if (error) throw error;

      // Recompute the room's occupancy now that this rental's seats are gone
      if (rental?.cottage_room_id) {
        await updateCottageRoomOccupancy(rental.cottage_room_id);
      }

      await loadData();
    } catch (error) {
      setError(error.message);
    }
  }

  // Handle end rental
  async function handleEndRental(rentalId) {
    if (!confirm("Are you sure you want to end this rental?")) return;

    try {
      const { error } = await supabase
        .from("rentals")
        .update({
          status_id: 2, // Closed
          end_date: new Date().toISOString().split("T")[0],
        })
        .eq("id", rentalId);

      if (error) throw error;

      // FIX: don't force is_occupied to false outright — a room can have
      // multiple tenants sharing seats. Recompute from the remaining
      // active rentals so other tenants in the same room aren't affected.
      const rental = rentals.find((r) => r.id === rentalId);
      if (rental?.cottage_room_id) {
        await updateCottageRoomOccupancy(rental.cottage_room_id);
      }

      await loadData();
    } catch (error) {
      setError(error.message);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const isApartment = selectedProperty?.property_type_id === 1;
      const isEditing = !!editingRental;

      // Guard against overbooking a cottage room (live check, not the
      // stale is_occupied flag)
      if (!isApartment && cottageRoomId) {
        const room = selectedProperty?.cottage_rooms?.find(
          (r) => r.id === cottageRoomId,
        );
        const available = getRoomAvailableSeats(
          room,
          isEditing ? editingRental.id : null,
        );
        if (seatsBooked > available) {
          setError(
            `Only ${available} seat(s) available in this room. Reduce the seats booked.`,
          );
          setSubmitting(false);
          return;
        }
      }

      // 1. Find or create tenant
      let { data: tenant } = await supabase
        .from("tenants")
        .select("*")
        .eq("phone_number", tenantPhone)
        .maybeSingle();

      if (!tenant) {
        const { data: newTenant, error: tenantError } = await supabase
          .from("tenants")
          .insert({
            full_name: tenantName,
            phone_number: tenantPhone,
            email: tenantEmail || null,
            nid_number: tenantNid || null,
            owner_id: user.id,
          })
          .select()
          .single();

        if (tenantError) throw tenantError;
        tenant = newTenant;
      }

      const rentalPayload = {
        tenant_id: tenant.id,
        property_id: isApartment ? propertyId : null,
        cottage_room_id: isApartment ? null : cottageRoomId || null,
        seats_booked: isApartment ? 1 : seatsBooked,
        monthly_rent: monthlyRent,
        start_date: startDate,
        due_day_of_month: dueDay,
        status_id: 1, // Active
      };

      let rental;

      if (isEditing) {
        // Update existing rental
        const { data, error: rentalError } = await supabase
          .from("rentals")
          .update(rentalPayload)
          .eq("id", editingRental.id)
          .select()
          .single();

        if (rentalError) throw rentalError;
        rental = data;

        // Recompute occupancy for the room now assigned (and the old one,
        // in case the tenant was moved to a different room)
        if (!isApartment && cottageRoomId) {
          await updateCottageRoomOccupancy(cottageRoomId);
        }
        if (
          editingRental.cottage_room_id &&
          editingRental.cottage_room_id !== cottageRoomId
        ) {
          await updateCottageRoomOccupancy(editingRental.cottage_room_id);
        }
      } else {
        // Create new rental
        const { data, error: rentalError } = await supabase
          .from("rentals")
          .insert(rentalPayload)
          .select()
          .single();

        if (rentalError) throw rentalError;
        rental = data;

        // Create first invoice
        const start = new Date(startDate);
        const periodEnd = new Date(start);
        periodEnd.setDate(start.getDate() + 29);
        const dueDate = new Date(start);
        dueDate.setDate(start.getDate() + 30);

        const { error: invoiceError } = await supabase.from("invoices").insert({
          rental_id: rental.id,
          period_start: start.toISOString().slice(0, 10),
          period_end: periodEnd.toISOString().slice(0, 10),
          due_date: dueDate.toISOString().slice(0, 10),
          amount_due: monthlyRent,
        });

        if (invoiceError) throw invoiceError;

        // Update cottage room occupancy based on actual bookings
        if (!isApartment && cottageRoomId) {
          await updateCottageRoomOccupancy(cottageRoomId);
        }
      }

      setSubmitting(false);
      setShowForm(false);
      resetForm();
      await loadData();
    } catch (error) {
      setError(error.message);
      setSubmitting(false);
    }
  }

  // Helper function to update cottage room occupancy
  async function updateCottageRoomOccupancy(roomId) {
    try {
      // 1. Get room capacity
      const { data: room, error: roomError } = await supabase
        .from("cottage_rooms")
        .select("seat_capacity")
        .eq("id", roomId)
        .single();

      if (roomError) throw roomError;

      // 2. Get total booked seats for this room from active rentals
      const { data: activeRentals, error: rentalError } = await supabase
        .from("rentals")
        .select("seats_booked")
        .eq("cottage_room_id", roomId)
        .eq("status_id", 1); // Only active rentals

      if (rentalError) throw rentalError;

      // 3. Calculate total booked seats
      const totalBookedSeats =
        activeRentals?.reduce((sum, r) => sum + (r.seats_booked || 0), 0) || 0;

      // 4. Update is_occupied based on whether all seats are booked
      const isFullyOccupied = totalBookedSeats >= room.seat_capacity;

      const { error: updateError } = await supabase
        .from("cottage_rooms")
        .update({ is_occupied: isFullyOccupied })
        .eq("id", roomId);

      if (updateError) throw updateError;

      return isFullyOccupied;
    } catch (error) {
      console.error("Error updating cottage room occupancy:", error);
      throw error;
    }
  }

  // Clear filters
  function clearFilters() {
    setSearchTerm("");
    setFilterStatus("all");
    setFilterProperty("all");
  }

  // Calculate total paid
  function getTotalPaid(rental) {
    return rental.payments?.reduce((sum, p) => sum + p.amount_paid, 0) || 0;
  }

  // Calculate outstanding balance
  function getOutstandingBalance(rental) {
    const totalInvoices =
      rental.invoices?.reduce((sum, i) => sum + i.amount_due, 0) || 0;
    const totalPaid = getTotalPaid(rental);
    return totalInvoices - totalPaid;
  }

  return (
    <div className="rentals-page">
      {/* Header */}
      <div className="page-header">
        <div>
          <h2>Rentals</h2>
          <p className="subtitle">Manage all rental agreements</p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            resetForm();
            setShowForm((s) => !s);
          }}
        >
          {showForm ? <X size={20} /> : <Plus size={20} />}
          {showForm ? "Cancel" : "New Rental"}
        </button>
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

        {(filterStatus !== "all" || filterProperty !== "all" || searchTerm) && (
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
              {statusOptions.map((status) => (
                <button
                  key={status.id}
                  className={filterStatus === String(status.id) ? "active" : ""}
                  onClick={() => setFilterStatus(String(status.id))}
                >
                  {status.label}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <label>Property</label>
            <select
              value={filterProperty}
              onChange={(e) => setFilterProperty(e.target.value)}
            >
              <option value="all">All Properties</option>
              {propertyOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-stats">
            <span>{filteredRentals.length} rentals found</span>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={showForm}
        onClose={() => {
          setShowForm(false);
          resetForm();
        }}
        title={editingRental ? "Edit Rental" : "New Rental"}
        subtitle={
          editingRental
            ? "Update this rental agreement"
            : "Create a new rental agreement"
        }
        size="lg"
      >
        <form className="rental-form" onSubmit={handleSubmit}>
          {error && <p className="error-text">{error}</p>}

          <div className="form-grid">
            <div className="form-section">
              <h4>Tenant Information</h4>
              <label>Full Name</label>
              <input
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                required
                placeholder="Enter tenant name"
                className="customInput"
              />
              <label>Phone Number</label>
              <input
                value={tenantPhone}
                onChange={(e) => setTenantPhone(e.target.value)}
                required
                placeholder="01XXXXXXXXX"
                className="customInput"
              />
              <label>Email</label>{" "}
              <input
                type="email"
                value={tenantEmail}
                onChange={(e) => setTenantEmail(e.target.value)}
                placeholder="tenant@email.com"
                className="customInput"
              />
              <label>NID Number</label>
              <input
                value={tenantNid}
                onChange={(e) => setTenantNid(e.target.value)}
                placeholder="NID number (optional)"
                className="customInput"
              />
            </div>

            <div className="form-section">
              <h4>Rental Details</h4>

              <label>
                Property
                <select
                  value={propertyId}
                  onChange={(e) => {
                    setPropertyId(e.target.value);
                    setCottageRoomId("");
                    // Auto-set rent if apartment
                    const prop = properties.find(
                      (p) => p.id === e.target.value,
                    );
                    if (prop?.property_type_id === 1) {
                      setMonthlyRent(
                        prop.apartment_details?.monthly_rent || "",
                      );
                    }
                  }}
                  required
                >
                  <option value="">Select property</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (
                      {p.property_type_id === 1 ? "Apartment" : "Cottage"})
                    </option>
                  ))}
                </select>
              </label>

              {selectedProperty?.property_type_id === 1 && (
                <div className="property-info">
                  <p className="muted">
                    <DollarSign size={14} />
                    Suggested rent: ৳
                    {selectedProperty.apartment_details?.monthly_rent?.toLocaleString()}
                    /mo
                  </p>
                  {selectedProperty.apartment_details?.area_sqft && (
                    <p className="muted">
                      Area: {selectedProperty.apartment_details.area_sqft} sqft
                    </p>
                  )}
                </div>
              )}

              {selectedProperty?.property_type_id === 2 && (
                <>
                  <label>
                    Room
                    <select
                      value={cottageRoomId}
                      onChange={(e) => {
                        setCottageRoomId(e.target.value);
                        const room = selectedProperty.cottage_rooms?.find(
                          (r) => r.id === e.target.value,
                        );
                        if (room) {
                          // Cap seats to whatever's actually available
                          const available = getRoomAvailableSeats(
                            room,
                            editingRental?.id,
                          );
                          const seats = Math.min(
                            seatsBooked || 1,
                            available || 1,
                          );
                          setSeatsBooked(seats);
                          setMonthlyRent(room.seat_cost * seats);
                        }
                      }}
                      required
                    >
                      <option value="">Select room</option>
                      {/* FIX: filter by LIVE available seats instead of the
                          stale is_occupied flag, so partially-booked rooms
                          still show up with their real remaining capacity */}
                      {selectedProperty.cottage_rooms
                        ?.map((r) => ({
                          ...r,
                          available: getRoomAvailableSeats(
                            r,
                            editingRental?.id,
                          ),
                        }))
                        .filter(
                          (r) =>
                            r.available > 0 ||
                            r.id === editingRental?.cottage_room_id,
                        )
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            Room {r.room_number} — {r.available}/
                            {r.seat_capacity} seats free — ৳{r.seat_cost}/seat
                            {r.available === 0 && " (Full)"}
                          </option>
                        ))}
                    </select>
                  </label>

                  <div className="grid-2">
                    <label>
                      Seats Booked
                      <input
                        type="number"
                        min="1"
                        max={
                          getRoomAvailableSeats(
                            selectedProperty.cottage_rooms?.find(
                              (r) => r.id === cottageRoomId,
                            ),
                            editingRental?.id,
                          ) || 10
                        }
                        value={seatsBooked}
                        onChange={(e) => {
                          const room = selectedProperty.cottage_rooms?.find(
                            (r) => r.id === cottageRoomId,
                          );
                          const available = getRoomAvailableSeats(
                            room,
                            editingRental?.id,
                          );
                          const val = Math.min(
                            parseInt(e.target.value) || 1,
                            available || 1,
                          );
                          setSeatsBooked(val);
                          if (room) {
                            setMonthlyRent(room.seat_cost * val);
                          }
                        }}
                        required
                      />
                      {cottageRoomId && (
                        <span className="hint">
                          {getRoomAvailableSeats(
                            selectedProperty.cottage_rooms?.find(
                              (r) => r.id === cottageRoomId,
                            ),
                            editingRental?.id,
                          )}{" "}
                          seat(s) available in this room
                        </span>
                      )}
                    </label>
                    <label>
                      Rent per seat
                      <input
                        type="number"
                        value={
                          selectedProperty.cottage_rooms?.find(
                            (r) => r.id === cottageRoomId,
                          )?.seat_cost || ""
                        }
                        disabled
                      />
                    </label>
                  </div>
                </>
              )}

              <div className="grid-2">
                <label>
                  Monthly Rent (Total)
                  <input
                    type="number"
                    min="0"
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(e.target.value)}
                    required
                    placeholder="Total monthly rent"
                  />
                </label>
                <label>
                  Due Day of Month
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(parseInt(e.target.value) || 1)}
                    required
                  />
                </label>
              </div>

              <label>
                Start Date
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </label>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={resetForm}>
              Reset
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting
                ? "Saving..."
                : editingRental
                  ? "Update Rental"
                  : "Create Rental"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rental Details Modal */}
      <Modal
        open={!!viewingRental}
        onClose={() => setViewingRental(null)}
        title={viewingRental?.tenants?.full_name}
        subtitle={
          viewingRental
            ? viewingRental.properties
              ? `${viewingRental.properties.name}${viewingRental.properties.city ? `, ${viewingRental.properties.city}` : ""}`
              : viewingRental.cottage_rooms
                ? `Room ${viewingRental.cottage_rooms.room_number}`
                : ""
            : ""
        }
        size="md"
        footer={
          viewingRental && (
            <>
              <button
                className="btn-secondary"
                onClick={() => {
                  navigate(`/rentals/${viewingRental.id}`);
                  setViewingRental(null);
                }}
              >
                Open Full Details
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  handleEdit(viewingRental);
                  setViewingRental(null);
                }}
              >
                <Edit size={16} />
                Edit
              </button>
            </>
          )
        }
      >
        {viewingRental && (
          <div className="property-details-modal">
            <div className="detail-row">
              <span className="detail-label">Status</span>
              <span className="detail-value">
                {getStatusInfo(viewingRental.status_id)?.label || "Unknown"}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Monthly Rent</span>
              <span className="detail-value">
                ৳{viewingRental.monthly_rent?.toLocaleString()}
              </span>
            </div>
            {viewingRental.seats_booked > 1 && (
              <div className="detail-row">
                <span className="detail-label">Seats Booked</span>
                <span className="detail-value">
                  {viewingRental.seats_booked}
                </span>
              </div>
            )}
            <div className="detail-row">
              <span className="detail-label">Start Date</span>
              <span className="detail-value">{viewingRental.start_date}</span>
            </div>
            {viewingRental.end_date && (
              <div className="detail-row">
                <span className="detail-label">End Date</span>
                <span className="detail-value">{viewingRental.end_date}</span>
              </div>
            )}
            <div className="detail-row">
              <span className="detail-label">Total Paid</span>
              <span className="detail-value">
                ৳{getTotalPaid(viewingRental).toLocaleString()}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Outstanding</span>
              <span className="detail-value">
                {getOutstandingBalance(viewingRental) > 0
                  ? `৳${getOutstandingBalance(viewingRental).toLocaleString()}`
                  : "Settled"}
              </span>
            </div>

            <div className="detail-block">
              <span className="detail-label">Contact</span>
              <p
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  marginTop: 6,
                }}
              >
                <Phone size={14} /> {viewingRental.tenants?.phone_number}
              </p>
              {viewingRental.tenants?.email && (
                <p
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 6,
                  }}
                >
                  <Mail size={14} /> {viewingRental.tenants.email}
                </p>
              )}
              {viewingRental.tenants?.nid_number && (
                <p
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 6,
                  }}
                >
                  <Key size={14} /> NID: {viewingRental.tenants.nid_number}
                </p>
              )}
            </div>

            <div className="detail-block">
              <span className="detail-label">Recent Invoices</span>
              {viewingRental.invoices?.length > 0 ? (
                <div className="invoice-list" style={{ marginTop: 8 }}>
                  {viewingRental.invoices.slice(0, 5).map((inv) => (
                    <div key={inv.id} className="invoice-item">
                      <span className="period">
                        {inv.period_start} to {inv.period_end}
                      </span>
                      <span className="amount">৳{inv.amount_due}</span>
                      <span
                        className={`status ${inv.is_paid ? "paid" : "unpaid"}`}
                      >
                        {inv.is_paid ? "Paid" : "Unpaid"}
                      </span>
                    </div>
                  ))}
                  {viewingRental.invoices.length > 5 && (
                    <span className="more">
                      +{viewingRental.invoices.length - 5} more
                    </span>
                  )}
                </div>
              ) : (
                <p className="muted">No invoices yet</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Rentals Table */}
      {loading ? (
        <div className="loading-container">
          <div className="loader"></div>
          <p>Loading rentals...</p>
        </div>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tenant</th>
                <th>Property / Room</th>
                <th>Rent</th>
                <th>Status</th>
                <th>Outstanding</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRentals.map((rental) => {
                const statusInfo = getStatusInfo(rental.status_id);
                const StatusIcon = getStatusIcon(rental.status_id);
                const outstanding = getOutstandingBalance(rental);

                return (
                  <tr key={rental.id}>
                    <td className="cell-title" data-label="Tenant">
                      <div
                        className="cell-primary"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <User size={14} />
                        {rental.tenants?.full_name}
                      </div>
                      <div className="cell-muted">
                        {rental.tenants?.phone_number}
                      </div>
                    </td>
                    <td data-label="Property / Room">
                      {rental.properties ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Building2 size={14} />
                          {rental.properties.name}
                        </span>
                      ) : rental.cottage_rooms ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Home size={14} />
                          Room {rental.cottage_rooms.room_number}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Rent">
                      ৳{rental.monthly_rent?.toLocaleString()}/mo
                      {rental.seats_booked > 1 && (
                        <div className="cell-muted">
                          {rental.seats_booked} seats
                        </div>
                      )}
                    </td>
                    <td data-label="Status">
                      <span
                        className="badge-pill"
                        style={{
                          backgroundColor: statusInfo?.bg,
                          color: statusInfo?.color,
                        }}
                      >
                        <StatusIcon size={12} />
                        {statusInfo?.label}
                      </span>
                    </td>
                    <td data-label="Outstanding">
                      <span
                        style={{
                          color:
                            outstanding > 0
                              ? "var(--danger)"
                              : "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        {outstanding > 0
                          ? `৳${outstanding.toLocaleString()}`
                          : "Settled"}
                      </span>
                    </td>
                    <td className="cell-actions-wrap" data-label="Actions">
                      <div className="cell-actions">
                        <button
                          className="table-icon-btn"
                          onClick={() => setViewingRental(rental)}
                          aria-label="View details"
                          title="View details"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          className="table-icon-btn"
                          onClick={() => handleEdit(rental)}
                          aria-label="Edit"
                          title="Edit"
                        >
                          <Edit size={16} />
                        </button>
                        {rental.status_id === 1 && (
                          <button
                            className="table-icon-btn danger"
                            onClick={() => handleEndRental(rental.id)}
                            aria-label="End rental"
                            title="End rental"
                          >
                            <XCircle size={16} />
                          </button>
                        )}
                        <button
                          className="table-icon-btn danger"
                          onClick={() => handleDelete(rental.id)}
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

          {filteredRentals.length === 0 && (
            <div className="table-empty-state">
              <Home size={40} style={{ marginBottom: 10, opacity: 0.5 }} />
              <h3>No rentals found</h3>
              <p>
                {searchTerm ||
                filterStatus !== "all" ||
                filterProperty !== "all"
                  ? "Try adjusting your filters"
                  : "Create your first rental agreement"}
              </p>
              {(searchTerm ||
                filterStatus !== "all" ||
                filterProperty !== "all") && (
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
      )}
    </div>
  );
}
