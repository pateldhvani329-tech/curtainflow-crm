import { addDays, format, parseISO } from "date-fns";

export type ConvertibleEnquiry = {
  id: string;
  customer_id: string;
  product_interest: string | null;
};

/** Draft quotation created when an enquiry is converted. The enquiry then moves to "quoted". */
export function quoteFromEnquiry(enquiry: ConvertibleEnquiry, today: string, validityDays: number) {
  const days = Number.isFinite(validityDays) && validityDays > 0 ? Math.round(validityDays) : 30;
  const interest = enquiry.product_interest?.trim();
  return {
    customer_id: enquiry.customer_id,
    enquiry_id: enquiry.id,
    status: "draft",
    issue_date: today,
    valid_until: format(addDays(parseISO(today), days), "yyyy-MM-dd"),
    notes: interest ? `Quote for: ${interest}` : null,
  };
}

export const CONVERTED_ENQUIRY_STATUS = "quoted";

/** Initial scheduled measurement created when an enquiry requests a site measure. */
export function measurementFromEnquiry(enquiry: ConvertibleEnquiry, scheduledDate: string) {
  const interest = enquiry.product_interest?.trim();
  return {
    customer_id: enquiry.customer_id,
    enquiry_id: enquiry.id,
    room: interest || "Main Room",
    width_mm: 2000,
    drop_mm: 2400,
    mount_type: "inside",
    control_side: "left",
    scheduled_date: scheduledDate,
    status: "scheduled",
    notes: interest ? `Measurement for: ${interest}` : null,
  };
}
