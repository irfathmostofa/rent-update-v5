import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import {
  BANGLA_DEFAULT_TEMPLATES,
  TEMPLATE_VARIABLE_HINT,
  renderTemplate,
} from "../lib/messageTemplates";
import Modal from "../components/Modal";
import {
  MessageSquare,
  Send,
  Plus,
  Edit,
  Trash2,
  Copy,
  RefreshCw,
  Search,
  Filter,
  X,
  ChevronDown,
  ChevronUp,
  Phone,
  User,
  DollarSign,
  Calendar,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  FileText,
  Mail,
  Zap,
  Users,
  Building2,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
} from "lucide-react";

export default function Messages() {
  const { user, isSuperAdmin } = useAuth();
  const location = useLocation();
  const prefill = location.state;

  const [templates, setTemplates] = useState([]);
  const [filteredTemplates, setFilteredTemplates] = useState([]);
  const [logs, setLogs] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Template form fields
  const [templateType, setTemplateType] = useState("reminder");
  const [content, setContent] = useState(BANGLA_DEFAULT_TEMPLATES.reminder);

  // Send message fields
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  const [searchLogs, setSearchLogs] = useState("");
  const [filterChannel, setFilterChannel] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [tenantSearch, setTenantSearch] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [logsPerPage] = useState(10);
  const [totalLogs, setTotalLogs] = useState(0);

  // Modal states
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [templateModalMode, setTemplateModalMode] = useState("view"); // "view" | "edit" | "create"

  // Tenant rental & property details
  const [selectedRental, setSelectedRental] = useState(null);
  const [selectedProperty, setSelectedProperty] = useState(null);

  // Preview variables
  const [previewVars, setPreviewVars] = useState({
    tenant_name: prefill?.tenantName ?? "",
    amount: prefill?.amount ?? "",
    due_date: prefill?.dueDate ?? "",
    property_name: "",
    days_overdue: "",
  });

  // Template search
  const [templateSearch, setTemplateSearch] = useState("");

  // View mode for templates
  const [templateViewMode, setTemplateViewMode] = useState("grid"); // "grid" | "list"

  async function loadData() {
    setLoading(true);
    try {
      const [{ data: t }, { data: tenantsData }] = await Promise.all([
        supabase
          .from("message_templates")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("tenants")
          .select(`
            id, 
            full_name, 
            phone_number, 
            email,
            rentals(
              id,
              property_id,
              cottage_room_id,
              monthly_rent,
              start_date,
              due_day_of_month,
              status_id,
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
            )
          `)
          .eq("owner_id", user.id)
          .order("full_name", { ascending: true }),
      ]);
      
      setTemplates(t ?? []);
      setFilteredTemplates(t ?? []);
      setTenants(tenantsData ?? []);

      // Load logs with pagination
      await loadLogs();

      // If prefill has phone, try to find matching tenant
      if (prefill?.phone) {
        const matchingTenant = tenantsData?.find(
          (t) => t.phone_number === prefill.phone,
        );
        if (matchingTenant) {
          setSelectedTenantId(matchingTenant.id);
          setPhone(matchingTenant.phone_number);
          
          const activeRental = matchingTenant.rentals?.find(
            (r) => r.status_id === 1
          );
          
          if (activeRental) {
            setSelectedRental(activeRental);
            
            let propertyName = "";
            if (activeRental.properties) {
              propertyName = activeRental.properties.name;
              setSelectedProperty(activeRental.properties);
            } else if (activeRental.cottage_rooms) {
              const { data: cottageRoom } = await supabase
                .from("cottage_rooms")
                .select(`
                  *,
                  properties(
                    id,
                    name,
                    address,
                    city
                  )
                `)
                .eq("id", activeRental.cottage_room_id)
                .single();
              
              if (cottageRoom?.properties) {
                propertyName = `${cottageRoom.properties.name} - Room ${cottageRoom.room_number}`;
                setSelectedProperty(cottageRoom.properties);
              }
            }
            
            setPreviewVars({
              tenant_name: matchingTenant.full_name,
              amount: prefill?.amount ?? activeRental.monthly_rent ?? "",
              due_date: prefill?.dueDate ?? "",
              property_name: propertyName,
              days_overdue: prefill?.days_overdue ?? "",
            });
          }
        }
      }
    } catch (error) {
      console.error("Error loading data:", error);
      setError("Failed to load messages data");
    } finally {
      setLoading(false);
    }
  }

  async function loadLogs() {
    try {
      // Get total count
      const { count, error: countError } = await supabase
        .from("message_logs")
        .select("*", { count: "exact", head: true });

      if (countError) throw countError;
      setTotalLogs(count || 0);

      // Get paginated data
      const from = (currentPage - 1) * logsPerPage;
      const to = from + logsPerPage - 1;

      const { data: l, error } = await supabase
        .from("message_logs")
        .select("*")
        .order("sent_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      setLogs(l ?? []);
    } catch (error) {
      console.error("Error loading logs:", error);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Reload logs when page changes
  useEffect(() => {
    if (!loading) {
      loadLogs();
    }
  }, [currentPage]);

  // Filter templates
  useEffect(() => {
    let filtered = [...templates];
    if (templateSearch) {
      const term = templateSearch.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.template_type.toLowerCase().includes(term) ||
          t.content.toLowerCase().includes(term),
      );
    }
    setFilteredTemplates(filtered);
  }, [templates, templateSearch]);

  // Filter tenants
  const filteredTenants = tenants.filter((tenant) => {
    if (tenantSearch) {
      const term = tenantSearch.toLowerCase();
      return (
        tenant.full_name.toLowerCase().includes(term) ||
        tenant.phone_number.includes(term)
      );
    }
    return true;
  });

  // Filter logs
  const filteredLogs = logs.filter((log) => {
    if (searchLogs) {
      const term = searchLogs.toLowerCase();
      if (
        !log.recipient_phone.includes(term) &&
        !log.final_message.toLowerCase().includes(term)
      ) {
        return false;
      }
    }
    if (filterChannel !== "all" && log.channel !== filterChannel) return false;
    if (filterStatus !== "all" && log.status !== filterStatus) return false;
    return true;
  });

  // Handle tenant selection
  async function handleTenantSelect(tenantId) {
    const tenant = tenants.find((t) => t.id === tenantId);
    if (!tenant) return;

    setSelectedTenantId(tenantId);
    setPhone(tenant.phone_number);

    const activeRental = tenant.rentals?.find((r) => r.status_id === 1);
    
    if (activeRental) {
      setSelectedRental(activeRental);
      
      let propertyName = "";
      
      if (activeRental.properties) {
        propertyName = activeRental.properties.name;
        setSelectedProperty(activeRental.properties);
      } else if (activeRental.cottage_room_id) {
        try {
          const { data: cottageRoom, error } = await supabase
            .from("cottage_rooms")
            .select(`
              *,
              properties(
                id,
                name,
                address,
                city
              )
            `)
            .eq("id", activeRental.cottage_room_id)
            .single();
          
          if (!error && cottageRoom?.properties) {
            propertyName = `${cottageRoom.properties.name} - Room ${cottageRoom.room_number}`;
            setSelectedProperty(cottageRoom.properties);
          }
        } catch (err) {
          console.error("Error fetching cottage room:", err);
        }
      }
      
      setPreviewVars((prev) => ({
        ...prev,
        tenant_name: tenant.full_name,
        amount: prev.amount || activeRental.monthly_rent?.toString() || "",
        property_name: propertyName,
      }));
      
      if (prefill?.invoiceId) {
        try {
          const { data: invoice } = await supabase
            .from("invoices")
            .select("due_date, amount_due")
            .eq("id", prefill.invoiceId)
            .single();
          
          if (invoice) {
            setPreviewVars((prev) => ({
              ...prev,
              amount: invoice.amount_due?.toString() || prev.amount,
              due_date: invoice.due_date || prev.due_date,
            }));
          }
        } catch (err) {
          console.error("Error fetching invoice:", err);
        }
      }
    } else {
      setSelectedRental(null);
      setSelectedProperty(null);
      setPreviewVars((prev) => ({
        ...prev,
        tenant_name: tenant.full_name,
        property_name: "",
      }));
    }
  }

  async function saveTemplate(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const isEditing = !!editingTemplate;
      const templateData = {
        owner_id: user.id,
        template_type: templateType,
        content: content,
      };

      if (isEditing) {
        const { error } = await supabase
          .from("message_templates")
          .update(templateData)
          .eq("id", editingTemplate.id);
        if (error) throw error;
        setSuccess("Template updated successfully!");
      } else {
        const { error } = await supabase
          .from("message_templates")
          .insert(templateData);
        if (error) throw error;
        setSuccess("Template created successfully!");
      }

      setShowTemplateModal(false);
      setEditingTemplate(null);
      resetForm();
      await loadData();
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function seedBanglaDefaults() {
    setError("");
    setSuccess("");
    try {
      const existingTypes = new Set(templates.map((t) => t.template_type));
      const missing = Object.keys(BANGLA_DEFAULT_TEMPLATES).filter(
        (type) => !existingTypes.has(type),
      );

      if (missing.length === 0) {
        setSuccess("You already have a template for every type.");
        return;
      }

      const rows = missing.map((type) => ({
        owner_id: user.id,
        template_type: type,
        content: BANGLA_DEFAULT_TEMPLATES[type],
      }));

      const { error } = await supabase.from("message_templates").insert(rows);
      if (error) throw error;

      setSuccess(
        `Added ${missing.length} default Bangla template${missing.length > 1 ? "s" : ""}.`,
      );
      await loadData();
    } catch (error) {
      setError(error.message);
    }
  }

  async function deleteTemplate(id) {
    if (!confirm("Are you sure you want to delete this template?")) return;
    try {
      const { error } = await supabase
        .from("message_templates")
        .delete()
        .eq("id", id);
      if (error) throw error;
      setSuccess("Template deleted successfully!");
      await loadData();
    } catch (error) {
      setError(error.message);
    }
  }

  function editTemplate(template) {
    setEditingTemplate(template);
    setTemplateType(template.template_type);
    setContent(template.content);
    setTemplateModalMode("edit");
    setShowTemplateModal(true);
  }

  function openCreateTemplate() {
    resetForm();
    setTemplateModalMode("create");
    setShowTemplateModal(true);
  }

  function isDefaultTemplateContent(text) {
    return Object.values(BANGLA_DEFAULT_TEMPLATES).includes(text);
  }

  function handleTemplateTypeChange(newType) {
    setTemplateType(newType);
    if (!editingTemplate && isDefaultTemplateContent(content)) {
      setContent(BANGLA_DEFAULT_TEMPLATES[newType] ?? "");
    }
  }

  function resetForm() {
    setTemplateType("reminder");
    setContent(BANGLA_DEFAULT_TEMPLATES.reminder);
    setEditingTemplate(null);
    setError("");
    setSuccess("");
  }

  function duplicateTemplate(template) {
    setEditingTemplate(null);
    setTemplateType(template.template_type);
    setContent(template.content);
    setTemplateModalMode("create");
    setShowTemplateModal(true);
    setSuccess("Template duplicated! Edit and save to create a new one.");
  }

  function copyToClipboard(text) {
    navigator.clipboard.writeText(text);
    setSuccess("Copied to clipboard!");
    setTimeout(() => setSuccess(""), 3000);
  }

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  
  const getFinalMessage = () => {
    if (!selectedTemplate) return "";
    
    const vars = {
      tenant_name: previewVars.tenant_name || "বাসিন্দা",
      amount: previewVars.amount || "০",
      due_date: previewVars.due_date || "তারিখ",
      property_name: previewVars.property_name || "সম্পত্তি",
      days_overdue: previewVars.days_overdue || "০",
    };
    
    return renderTemplate(selectedTemplate.content, vars);
  };

  const finalMessage = getFinalMessage();

  async function sendViaWhatsApp() {
    if (!selectedTemplate || !phone) {
      setError("Please select a template and enter a phone number");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      let rentalId = prefill?.rentalId ?? null;
      let invoiceId = prefill?.invoiceId ?? null;

      if (!rentalId && selectedRental) {
        rentalId = selectedRental.id;
      }

      if (!rentalId && selectedTenantId) {
        const { data: rentalData } = await supabase
          .from("rentals")
          .select("id")
          .eq("tenant_id", selectedTenantId)
          .eq("status_id", 1)
          .maybeSingle();
        if (rentalData) {
          rentalId = rentalData.id;
        }
      }

      const { error } = await supabase.from("message_logs").insert({
        rental_id: rentalId,
        invoice_id: invoiceId,
        template_id: selectedTemplate.id,
        channel: "whatsapp",
        recipient_phone: phone,
        final_message: finalMessage,
        status: "sent",
      });

      if (error) throw error;

      const cleanPhone = phone.replace(/[^\d]/g, "");
      window.open(
        `https://wa.me/${cleanPhone}?text=${encodeURIComponent(finalMessage)}`,
        "_blank",
      );
      setSuccess("Message sent successfully!");
      await loadLogs();
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function sendViaSMS() {
    if (!selectedTemplate || !phone) {
      setError("Please select a template and enter a phone number");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      let rentalId = prefill?.rentalId ?? null;
      let invoiceId = prefill?.invoiceId ?? null;

      if (!rentalId && selectedRental) {
        rentalId = selectedRental.id;
      }

      if (!rentalId && selectedTenantId) {
        const { data: rentalData } = await supabase
          .from("rentals")
          .select("id")
          .eq("tenant_id", selectedTenantId)
          .eq("status_id", 1)
          .maybeSingle();
        if (rentalData) {
          rentalId = rentalData.id;
        }
      }

      const { error } = await supabase.from("message_logs").insert({
        rental_id: rentalId,
        invoice_id: invoiceId,
        template_id: selectedTemplate.id,
        channel: "sms",
        recipient_phone: phone,
        final_message: finalMessage,
        status: "sent",
      });

      if (error) throw error;
      setSuccess("SMS logged successfully!");
      await loadLogs();
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  function getStatusIcon(status) {
    switch (status) {
      case "sent":
        return CheckCircle;
      case "failed":
        return XCircle;
      case "pending":
        return Clock;
      default:
        return AlertCircle;
    }
  }

  function getStatusColor(status) {
    switch (status) {
      case "sent":
        return "var(--chip-green-fg)";
      case "failed":
        return "var(--chip-red-fg)";
      case "pending":
        return "var(--chip-yellow-fg)";
      default:
        return "var(--chip-gray-fg)";
    }
  }

  function getStatusBg(status) {
    switch (status) {
      case "sent":
        return "var(--chip-green-bg)";
      case "failed":
        return "var(--chip-red-bg)";
      case "pending":
        return "var(--chip-yellow-bg)";
      default:
        return "var(--chip-gray-bg)";
    }
  }

  function getChannelIcon(channel) {
    return channel === "whatsapp" ? "💬" : "📱";
  }

  // Pagination controls
  const totalPages = Math.ceil(totalLogs / logsPerPage);

  function goToPage(page) {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  }

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loader"></div>
        <p>Loading messages...</p>
      </div>
    );
  }

  return (
    <div className="messages-page">
      <div className="page-header">
        <div>
          <h2>Messages</h2>
          <p className="subtitle">
            Manage templates and send messages to tenants
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={openCreateTemplate}
        >
          <Plus size={20} />
          New Template
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}
      {success && <div className="success-message">{success}</div>}

      {/* Templates Section - Now as a modal trigger */}
      <div className="templates-section">
        <div className="section-header">
          <h3>Templates</h3>
          <div className="section-actions">
            <div className="search-bar-small">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search templates..."
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
              />
            </div>
            <button className="btn-refresh" onClick={loadData}>
              <RefreshCw size={16} />
            </button>
            <button
              className="btn-secondary"
              style={{ whiteSpace: "nowrap" }}
              onClick={seedBanglaDefaults}
            >
              <Zap size={16} />
              Load Defaults
            </button>
            <button
              className="btn-secondary"
              onClick={() => setShowTemplateModal(true)}
            >
              <LayoutGrid size={16} />
              View All
            </button>
          </div>
        </div>

        {/* Show first 3 templates as preview */}
        <div className="templates-grid">
          {filteredTemplates.slice(0, 3).map((t) => (
            <div className="template-card" key={t.id}>
              <div className="template-header">
                <span
                  className={`template-badge template-${t.template_type}`}
                >
                  {t.template_type}
                </span>
                <div className="template-actions">
                  <button
                    className="btn-icon"
                    onClick={() => duplicateTemplate(t)}
                    title="Duplicate"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    className="btn-icon"
                    onClick={() => editTemplate(t)}
                    title="Edit"
                  >
                    <Edit size={14} />
                  </button>
                  <button
                    className="btn-icon danger"
                    onClick={() => deleteTemplate(t.id)}
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="template-content">
                <p>{t.content}</p>
              </div>
              <div className="template-footer">
                <span className="template-date">
                  {new Date(t.created_at).toLocaleDateString()}
                </span>
                <button
                  className="btn-use"
                  onClick={() => {
                    setSelectedTemplateId(t.id);
                    document
                      .getElementById("send-section")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <Send size={14} />
                  Use
                </button>
              </div>
            </div>
          ))}
          {filteredTemplates.length === 0 && (
            <div className="empty-state-small">
              <MessageSquare size={32} />
              <p>No templates yet. Create your first template!</p>
            </div>
          )}
          {filteredTemplates.length > 3 && (
            <div className="view-all-templates">
              <button
                className="btn-secondary"
                onClick={() => setShowTemplateModal(true)}
                style={{ width: "100%", justifyContent: "center" }}
              >
                View All ({filteredTemplates.length} templates)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Template Modal */}
      <Modal
        open={showTemplateModal}
        onClose={() => {
          setShowTemplateModal(false);
          setTemplateModalMode("view");
          resetForm();
        }}
        title={templateModalMode === "create" ? "Create Template" : 
               templateModalMode === "edit" ? "Edit Template" : 
               "All Templates"}
        size="lg"
        footer={
          templateModalMode !== "view" ? (
            <div style={{ display: "flex", gap: "12px", width: "100%", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setShowTemplateModal(false);
                  setTemplateModalMode("view");
                  resetForm();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={saveTemplate}
                disabled={submitting}
              >
                {submitting ? "Saving..." : templateModalMode === "edit" ? "Update" : "Create"}
              </button>
            </div>
          ) : null
        }
      >
        {templateModalMode === "view" ? (
          // View all templates
          <div>
            <div className="templates-grid-modal">
              {filteredTemplates.length === 0 ? (
                <div className="empty-state-small">
                  <MessageSquare size={32} />
                  <p>No templates yet. Create your first template!</p>
                </div>
              ) : (
                filteredTemplates.map((t) => (
                  <div className="template-card" key={t.id}>
                    <div className="template-header">
                      <span
                        className={`template-badge template-${t.template_type}`}
                      >
                        {t.template_type}
                      </span>
                      <div className="template-actions">
                        <button
                          className="btn-icon"
                          onClick={() => duplicateTemplate(t)}
                          title="Duplicate"
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          className="btn-icon"
                          onClick={() => editTemplate(t)}
                          title="Edit"
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => deleteTemplate(t.id)}
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="template-content">
                      <p>{t.content}</p>
                    </div>
                    <div className="template-footer">
                      <span className="template-date">
                        {new Date(t.created_at).toLocaleDateString()}
                      </span>
                      <button
                        className="btn-use"
                        onClick={() => {
                          setSelectedTemplateId(t.id);
                          setShowTemplateModal(false);
                          document
                            .getElementById("send-section")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        <Send size={14} />
                        Use
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <button
              className="btn-primary"
              onClick={() => {
                resetForm();
                setTemplateModalMode("create");
              }}
              style={{ marginTop: "16px", width: "100%" }}
            >
              <Plus size={16} />
              Create New Template
            </button>
          </div>
        ) : (
          // Create/Edit form
          <form onSubmit={saveTemplate}>
            <div className="form-grid">
              <div className="form-section">
                <label>
                  Template Type
                  <select
                    value={templateType}
                    onChange={(e) => handleTemplateTypeChange(e.target.value)}
                    required
                  >
                    <option value="reminder">Reminder</option>
                    <option value="invoice">Invoice</option>
                    <option value="overdue">Overdue</option>
                    <option value="welcome">Welcome</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label>
                  Message Content
                  <div className="template-help">
                    <small>Use {TEMPLATE_VARIABLE_HINT}</small>
                    <button
                      type="button"
                      className="btn-link-reset-template"
                      onClick={() =>
                        setContent(BANGLA_DEFAULT_TEMPLATES[templateType] ?? "")
                      }
                    >
                      <RefreshCw size={12} />
                      Reset to Bangla default
                    </button>
                  </div>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    rows={6}
                    required
                    placeholder="Write your template message here..."
                  />
                </label>
                <div className="preview-container">
                  <label>Preview:</label>
                  <div className="preview-box">
                    {renderTemplate(content, {
                      tenant_name: "John Doe",
                      amount: "15,000",
                      due_date: "2024-01-15",
                      property_name: "Green Valley",
                      days_overdue: "5",
                    })}
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Send Message Section */}
      <div id="send-section" className="send-section">
        <div className="section-header">
          <h3>Send Message</h3>
        </div>

        <div className="send-card">
          <div className="send-grid">
            <div className="send-left">
              <label>
                Select Template
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                >
                  <option value="">Choose a template...</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.template_type}: {t.content.slice(0, 40)}...
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <Users size={14} />
                Select Tenant
                <div className="tenant-select-wrapper">
                  <select
                    value={selectedTenantId}
                    onChange={(e) => handleTenantSelect(e.target.value)}
                    className="tenant-select"
                  >
                    <option value="">Select a tenant...</option>
                    {filteredTenants.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} - {t.phone_number}
                      </option>
                    ))}
                  </select>
                </div>
                {tenants.length === 0 && (
                  <p className="muted-text">
                    No tenants found. Add tenants first.
                  </p>
                )}
              </label>

              {selectedProperty && (
                <div className="property-info-display">
                  <Building2 size={14} />
                  <span>{selectedProperty.name}</span>
                  {selectedProperty.city && (
                    <span className="city">{selectedProperty.city}</span>
                  )}
                </div>
              )}

              {selectedRental && (
                <div className="rental-info-display">
                  <DollarSign size={14} />
                  <span>Monthly Rent: ৳{selectedRental.monthly_rent}</span>
                  <span className="dot">•</span>
                  <Calendar size={14} />
                  <span>Due: {selectedRental.due_day_of_month}th</span>
                </div>
              )}

              <label>
                <Phone size={14} />
                Recipient Phone
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g., 8801XXXXXXXXX"
                />
              </label>

              <div className="preview-vars">
                <label>Preview Variables</label>
                <div className="vars-grid">
                  <input
                    placeholder="Tenant name"
                    value={previewVars.tenant_name}
                    onChange={(e) =>
                      setPreviewVars((v) => ({
                        ...v,
                        tenant_name: e.target.value,
                      }))
                    }
                  />
                  <input
                    placeholder="Amount"
                    value={previewVars.amount}
                    onChange={(e) =>
                      setPreviewVars((v) => ({ ...v, amount: e.target.value }))
                    }
                  />
                  <input
                    placeholder="Due date"
                    value={previewVars.due_date}
                    type="date"
                    onChange={(e) =>
                      setPreviewVars((v) => ({
                        ...v,
                        due_date: e.target.value,
                      }))
                    }
                  />
                  <input
                    placeholder="Property name"
                    value={previewVars.property_name}
                    onChange={(e) =>
                      setPreviewVars((v) => ({
                        ...v,
                        property_name: e.target.value,
                      }))
                    }
                  />
                  <input
                    placeholder="Days overdue"
                    value={previewVars.days_overdue}
                    onChange={(e) =>
                      setPreviewVars((v) => ({
                        ...v,
                        days_overdue: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="send-right">
              <label>Message Preview</label>
              <div className="message-preview">
                {finalMessage ? (
                  <div className="preview-content">{finalMessage}</div>
                ) : (
                  <div className="preview-placeholder">
                    <MessageSquare size={24} />
                    <p>Select a template to preview</p>
                  </div>
                )}
              </div>

              <div className="send-actions">
                <button
                  className="btn-whatsapp"
                  onClick={sendViaWhatsApp}
                  disabled={!selectedTemplateId || !phone || submitting}
                >
                  <Send size={16} />
                  Send via WhatsApp
                </button>
                <button
                  className="btn-sms"
                  onClick={sendViaSMS}
                  disabled={!selectedTemplateId || !phone || submitting}
                >
                  <Mail size={16} />
                  Send via SMS
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Message Logs with Pagination */}
      <div className="logs-section">
        <div className="section-header">
          <h3>Message Logs ({totalLogs})</h3>
          <div className="section-actions">
            <button
              className="filter-toggle"
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter size={16} />
              Filters
              {showFilters ? (
                <ChevronUp size={14} />
              ) : (
                <ChevronDown size={14} />
              )}
            </button>
            <button className="btn-refresh" onClick={loadLogs}>
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="filter-panel-small">
            <div className="filter-group">
              <label>Channel</label>
              <div className="filter-options">
                <button
                  className={filterChannel === "all" ? "active" : ""}
                  onClick={() => setFilterChannel("all")}
                >
                  All
                </button>
                <button
                  className={filterChannel === "whatsapp" ? "active" : ""}
                  onClick={() => setFilterChannel("whatsapp")}
                >
                  WhatsApp
                </button>
                <button
                  className={filterChannel === "sms" ? "active" : ""}
                  onClick={() => setFilterChannel("sms")}
                >
                  SMS
                </button>
              </div>
            </div>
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
                  className={filterStatus === "sent" ? "active" : ""}
                  onClick={() => setFilterStatus("sent")}
                >
                  Sent
                </button>
                <button
                  className={filterStatus === "pending" ? "active" : ""}
                  onClick={() => setFilterStatus("pending")}
                >
                  Pending
                </button>
                <button
                  className={filterStatus === "failed" ? "active" : ""}
                  onClick={() => setFilterStatus("failed")}
                >
                  Failed
                </button>
              </div>
            </div>
            <div className="filter-group">
              <label>Search</label>
              <input
                type="text"
                placeholder="Search logs..."
                value={searchLogs}
                onChange={(e) => setSearchLogs(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="logs-list">
          {filteredLogs.length === 0 ? (
            <div className="empty-state-small">
              <Clock size={32} />
              <p>No messages sent yet</p>
            </div>
          ) : (
            <>
              {filteredLogs.map((log) => {
                const StatusIcon = getStatusIcon(log.status);
                const statusColor = getStatusColor(log.status);
                const statusBg = getStatusBg(log.status);

                return (
                  <div className="log-item" key={log.id}>
                    <div className="log-header">
                      <div className="log-info">
                        <span className="log-channel">
                          {getChannelIcon(log.channel)} {log.channel}
                        </span>
                        <span className="log-phone">
                          <Phone size={12} /> {log.recipient_phone}
                        </span>
                      </div>
                      <div
                        className="log-status"
                        style={{ backgroundColor: statusBg, color: statusColor }}
                      >
                        <StatusIcon size={12} />
                        {log.status}
                      </div>
                    </div>
                    <div className="log-message">{log.final_message}</div>
                    <div className="log-footer">
                      <span className="log-time">
                        {new Date(log.sent_at).toLocaleString()}
                      </span>
                      <button
                        className="btn-icon"
                        onClick={() => copyToClipboard(log.final_message)}
                        title="Copy message"
                      >
                        <Copy size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="pagination-controls">
                  <button
                    className="pagination-btn"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </button>
                  <div className="pagination-pages">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        className={`pagination-page ${currentPage === page ? "active" : ""}`}
                        onClick={() => goToPage(page)}
                      >
                        {page}
                      </button>
                    ))}
                  </div>
                  <button
                    className="pagination-btn"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === totalPages}
                  >
                    Next
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <style>{`
        .templates-grid-modal {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
          gap: 16px;
          max-height: 500px;
          overflow-y: auto;
          padding: 4px;
        }

        .templates-grid-modal::-webkit-scrollbar {
          width: 6px;
        }

        .templates-grid-modal::-webkit-scrollbar-track {
          background: var(--bg-primary);
          border-radius: 3px;
        }

        .templates-grid-modal::-webkit-scrollbar-thumb {
          background: var(--border-color);
          border-radius: 3px;
        }

        .view-all-templates {
          grid-column: 1 / -1;
          display: flex;
          justify-content: center;
          padding: 8px 0;
        }

        .pagination-controls {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 16px 0 8px;
          border-top: 1px solid var(--border-color);
          margin-top: 16px;
        }

        .pagination-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 6px 14px;
          border: 1px solid var(--border-color);
          border-radius: 6px;
          background: var(--bg-secondary);
          color: var(--text-secondary);
          cursor: pointer;
          transition: var(--transition);
          font-size: 13px;
        }

        .pagination-btn:hover:not(:disabled) {
          background: var(--bg-primary);
          border-color: var(--accent-color);
          color: var(--text-primary);
        }

        .pagination-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .pagination-pages {
          display: flex;
          gap: 4px;
        }

        .pagination-page {
          width: 32px;
          height: 32px;
          border: 1px solid var(--border-color);
          border-radius: 6px;
          background: var(--bg-secondary);
          color: var(--text-secondary);
          cursor: pointer;
          transition: var(--transition);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
        }

        .pagination-page:hover:not(.active) {
          background: var(--bg-primary);
          border-color: var(--accent-color);
        }

        .pagination-page.active {
          background: var(--accent-color);
          border-color: var(--accent-color);
          color: white;
        }

        .property-info-display {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 12px;
          background: var(--bg-primary);
          border-radius: 6px;
          font-size: 13px;
          color: var(--text-secondary);
          margin: 4px 0 12px;
        }

        .rental-info-display {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 12px;
          background: var(--bg-primary);
          border-radius: 6px;
          font-size: 13px;
          color: var(--text-secondary);
          margin: 4px 0 12px;
        }

        .property-info-display .city {
          color: var(--text-muted);
        }

        .dot {
          margin: 0 4px;
          color: var(--text-muted);
        }

        @media (max-width: 768px) {
          .templates-grid-modal {
            grid-template-columns: 1fr;
            max-height: 400px;
          }

          .pagination-controls {
            flex-wrap: wrap;
          }

          .pagination-pages {
            order: 3;
            width: 100%;
            justify-content: center;
            flex-wrap: wrap;
          }

          .pagination-btn:first-child {
            order: 1;
          }

          .pagination-btn:last-child {
            order: 2;
          }
        }
      `}</style>
    </div>
  );
}