// Default Bangla message templates, one per template_type.
// Placeholders use the same {variable} syntax already used across the app
// (see renderTemplate in Messages.jsx) so these drop in without any changes
// to the sending/preview logic.
//
// Available variables (fill in whatever applies for the context):
//   {tenant_name}   - tenant's full name
//   {amount}        - amount due / paid, as a plain number
//   {due_date}      - invoice due date
//   {property_name} - property / room name
//   {days_overdue}  - number of days overdue (overdue template only)

export const TEMPLATE_TYPES = [
  { value: "reminder", label: "Reminder" },
  { value: "invoice", label: "Invoice" },
  { value: "overdue", label: "Overdue" },
  { value: "welcome", label: "Welcome" },
  { value: "custom", label: "Custom" },
];

export const BANGLA_DEFAULT_TEMPLATES = {
  reminder:
    "প্রিয় {tenant_name}, আপনার ভাড়া ৳{amount} {due_date} তারিখে পরিশোধযোগ্য। " +
    "সময়মতো পরিশোধ করার জন্য অনুরোধ করা হলো। ধন্যবাদ।",

  invoice:
    "প্রিয় {tenant_name}, আপনার {property_name} এর জন্য নতুন ইনভয়েস তৈরি হয়েছে। " +
    "পরিশোধযোগ্য পরিমাণ ৳{amount}, শেষ তারিখ {due_date}। সময়মতো পরিশোধের অনুরোধ রইলো।",

  overdue:
    "প্রিয় {tenant_name}, আপনার ৳{amount} ভাড়া {due_date} তারিখ থেকে বকেয়া রয়েছে " +
    "({days_overdue} দিন)। অনুগ্রহ করে দ্রুত পরিশোধ করুন, নতুবা প্রয়োজনীয় ব্যবস্থা নেওয়া হতে পারে।",

  welcome:
    "প্রিয় {tenant_name}, {property_name} এ আপনাকে স্বাগতম! আমরা আশা করি আপনার " +
    "থাকার অভিজ্ঞতা আনন্দদায়ক হবে। কোনো প্রয়োজনে যোগাযোগ করতে দ্বিধা করবেন না।",

  custom: "প্রিয় {tenant_name}, ",
};

export const TEMPLATE_VARIABLE_HINT =
  "{tenant_name}, {amount}, {due_date}, {property_name}, {days_overdue}";

/** Fill {placeholders} in a template string with the given variables. */
export function renderTemplate(content, vars = {}) {
  return (content || "").replace(
    /{(\w+)}/g,
    (_, key) => vars[key] ?? `{${key}}`,
  );
}

/** Build a wa.me deep link for a phone number + rendered message. */
export function buildWhatsAppLink(phoneNumber, message) {
  const cleanPhone = (phoneNumber || "").replace(/[^0-9]/g, "");
  return `https://wa.me/+88${cleanPhone}?text=${encodeURIComponent(message)}`;
}
