// Default Bangla message templates, one per template_type.
// Placeholders use the same {variable} syntax already used across the app
// (see renderTemplate in Messages.jsx) so these drop in without any changes
// to the sending/preview logic.
//
// Available variables (fill in whatever applies for the context):
//   {tenant_name}   - tenant's full name
//   {amount}        - amount due / paid, formatted in Bangla
//   {due_date}      - invoice due date in Bangla format
//   {property_name} - property / room name
//   {days_overdue}  - number of days overdue (overdue template only)

export const TEMPLATE_TYPES = [
  { value: "reminder", label: "Reminder" },
  { value: "invoice", label: "Invoice" },
  { value: "overdue", label: "Overdue" },
  { value: "welcome", label: "Welcome" },
  { value: "custom", label: "Custom" },
];

// Bangla number mapping
const BANGLA_DIGITS = {
  0: "০",
  1: "১",
  2: "২",
  3: "৩",
  4: "৪",
  5: "৫",
  6: "৬",
  7: "৭",
  8: "৮",
  9: "৯",
};

// Bangla month names
const BANGLA_MONTHS = {
  January: "জানুয়ারি",
  February: "ফেব্রুয়ারি",
  March: "মার্চ",
  April: "এপ্রিল",
  May: "মে",
  June: "জুন",
  July: "জুলাই",
  August: "আগস্ট",
  September: "সেপ্টেম্বর",
  October: "অক্টোবর",
  November: "নভেম্বর",
  December: "ডিসেম্বর",
};

// Bangla number suffixes
function getBanglaSuffix(day) {
  const num = parseInt(day);
  if (num >= 11 && num <= 13) return "ই";
  const lastDigit = num % 10;
  if (lastDigit === 1) return "লা";
  if (lastDigit === 2) return "রা";
  if (lastDigit === 3 || lastDigit === 4) return "রা";
  if (
    lastDigit === 5 ||
    lastDigit === 6 ||
    lastDigit === 7 ||
    lastDigit === 8 ||
    lastDigit === 9
  )
    return "ই";
  return "ই";
}

/**
 * Convert English numbers to Bangla digits
 */
function toBanglaNumber(num) {
  return String(num).replace(/\d/g, (digit) => BANGLA_DIGITS[digit] || digit);
}

/**
 * Format currency in Bangla
 * e.g., 2000 -> ২,০০০
 */
function formatBanglaCurrency(amount) {
  const num = Number(amount);
  if (isNaN(num)) return amount;

  // Format with commas and convert to Bangla
  const formatted = num.toLocaleString("en-US");
  return toBanglaNumber(formatted);
}

/**
 * Format date in Bangla
 * e.g., 2026-07-02 -> ২রা জুলাই, ২০২৬
 */
function formatBanglaDate(dateStr) {
  if (!dateStr) return dateStr;

  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;

    const day = date.getDate();
    const month =
      BANGLA_MONTHS[date.toLocaleString("en-US", { month: "long" })];
    const year = date.getFullYear();

    const banglaDay = toBanglaNumber(day);
    const suffix = getBanglaSuffix(day);
    const banglaYear = toBanglaNumber(year);

    return `${banglaDay}${suffix} ${month}, ${banglaYear}`;
  } catch (e) {
    return dateStr;
  }
}

/**
 * Format days overdue in Bangla
 * e.g., 11 -> ১১
 */
function formatBanglaDays(days) {
  return toBanglaNumber(days);
}

/**
 * Enhanced render function that formats variables in Bangla
 */
export function renderTemplate(content, vars = {}) {
  // Create a copy of vars with formatted values
  const formattedVars = {
    ...vars,
    // Format amount in Bangla
    amount: vars.amount ? formatBanglaCurrency(vars.amount) : vars.amount,
    // Format due_date in Bangla
    due_date: vars.due_date ? formatBanglaDate(vars.due_date) : vars.due_date,
    // Format days_overdue in Bangla
    days_overdue: vars.days_overdue
      ? formatBanglaDays(vars.days_overdue)
      : vars.days_overdue,
  };

  return (content || "").replace(
    /{(\w+)}/g,
    (_, key) => formattedVars[key] ?? `{${key}}`,
  );
}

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

/** Build a wa.me deep link for a phone number + rendered message. */
export function buildWhatsAppLink(phoneNumber, message) {
  const cleanPhone = (phoneNumber || "").replace(/[^0-9]/g, "");
  return `https://wa.me/+88${cleanPhone}?text=${encodeURIComponent(message)}`;
}
