export function getOrderTrackingUrl(token: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/track/${token}`;
}

export function buildOrderTrackingWhatsApp(customerName: string, orderNumber: string, token: string): string {
  const url = getOrderTrackingUrl(token);
  const text = `Hi ${customerName}, you can view and track your Curtain & Blind order (${orderNumber}) live online here: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildInstallReminderWhatsApp(customerName: string, date: string, timeSlot: string): string {
  const text = `Hi ${customerName}, your installation is scheduled for ${date} (${timeSlot}). Our team will arrive within this time slot. Please let us know if you need to reschedule.`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
