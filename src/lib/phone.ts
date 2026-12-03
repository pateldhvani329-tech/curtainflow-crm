export function sanitizePhoneNumber(value: string) {
  return value.replace(/\D/g, "").slice(0, 10);
}

export function isValidPhoneNumber(value: string) {
  return /^\d{10}$/.test(value);
}
