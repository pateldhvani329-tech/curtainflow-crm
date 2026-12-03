
import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLookup, type LookupKind, type LookupOption } from "@/lib/lookups";
import {
  assignmentStaffOptions,
  legacyProfileAssignments,
} from "@/lib/staff-data";
import { isValidPhoneNumber, sanitizePhoneNumber } from "@/lib/phone";
import type { Option } from "@/lib/constants";

export type FieldDef = {
  name: string;
  label: string;
  type:
    | "text"
    | "email"
    | "tel"
    | "number"
    | "textarea"
    | "select"
    | "date"
    | "checkbox";
  options?: Option[];
  lookup?: LookupKind;
  legacyProfileField?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: string;
  placeholder?: string;
  full?: boolean;
  defaultValue?: string | number | boolean | (() => string | number | boolean);
  help?: string;
  description?: string;
  readOnly?: boolean;
};

type Values = Record<string, string | boolean>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Payload = any;

const NONE = "none";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function initialValues(
  fields: FieldDef[],
  record?: Record<string, unknown> | null,
  prefill?: Record<string, unknown> | null,
): Values {
  const values: Values = {};
  const source = { ...prefill, ...record };

  for (const field of fields) {
    const raw = source[field.name];

    if (field.type === "checkbox") {
      const defaultValue =
        typeof field.defaultValue === "function"
          ? field.defaultValue()
          : field.defaultValue;

      values[field.name] =
        raw !== undefined && raw !== null
          ? Boolean(raw)
          : Boolean(defaultValue ?? false);
    } else if (raw !== undefined && raw !== null) {
      values[field.name] =
        field.type === "tel" ? sanitizePhoneNumber(String(raw)) : String(raw);
    } else if (field.defaultValue !== undefined) {
      const defaultValue =
        typeof field.defaultValue === "function"
          ? field.defaultValue()
          : field.defaultValue;

      values[field.name] =
        field.type === "tel"
          ? sanitizePhoneNumber(String(defaultValue))
          : String(defaultValue);
    } else {
      values[field.name] = "";
    }
  }

  return values;
}

export function validate(fields: FieldDef[], values: Values) {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const value = values[field.name];

    if (field.type === "checkbox") continue;

    const text = String(value ?? "").trim();

    if (field.required && !text) {
      errors[field.name] = `${field.label} is required`;
      continue;
    }

    if (!text) continue;

    if (field.type === "email" && !EMAIL_RE.test(text)) {
      errors[field.name] = "Enter a valid email address";
    }

    if (field.type === "tel" && !isValidPhoneNumber(text)) {
      errors[field.name] = "Enter a valid 10-digit phone number";
    }

    if (field.type === "number") {
      const number = Number(text);

      if (Number.isNaN(number)) {
        errors[field.name] = "Enter a number";
      } else if (field.min !== undefined && number < field.min) {
        errors[field.name] = `Must be at least ${field.min}`;
      } else if (field.max !== undefined && number > field.max) {
        errors[field.name] = `Must be at most ${field.max}`;
      }
    }

    if (text.length > 2000) {
      errors[field.name] = "Too long";
    }
  }

  return errors;
}

export function toPayload(fields: FieldDef[], values: Values): Payload {
  const output: Payload = {};

  for (const field of fields) {
    const value = values[field.name];

    if (field.type === "checkbox") {
      output[field.name] = Boolean(value);
    } else {
      const text = String(value ?? "").trim();

      if (!text) {
        output[field.name] = null;
      } else if (field.type === "number") {
        output[field.name] = Number(text);
      } else if (field.type === "tel") {
        output[field.name] = sanitizePhoneNumber(text);
      } else {
        output[field.name] = text;
      }
    }
  }

  return output;
}

function SelectField({
  field,
  value,
  onChange,
  optionsOverride,
  emptyOrdersHint,
}: {
  field: FieldDef;
  value: string;
  onChange: (value: string) => void;
  optionsOverride?: LookupOption[];
  emptyOrdersHint?: string;
}) {
 const lookup = useLookup(field.lookup);
 const selectedValue = value === NONE ? "" : value;
 const baseOptions = optionsOverride ?? field.options ?? lookup.data ?? [];
 const activeStaffOptions = (lookup.data ?? []).filter(
   (option): option is LookupOption & { isActive: boolean } =>
     typeof option.isActive === "boolean",
 );
 const staffOptions =
   field.lookup === "staff"
     ? assignmentStaffOptions(activeStaffOptions, selectedValue)
     : baseOptions;
 const options =
   field.lookup === "product_names" &&
   value &&
   !baseOptions.some((option) => option.value === value)
     ? [...baseOptions, { value, label: value }]
     : staffOptions;
  return (
   <>
     <Select
       value={value || (field.required ? "" : NONE)}
       onValueChange={(selected) =>
         onChange(selected === NONE ? "" : selected)
       }
     >
       <SelectTrigger id={field.name} className="w-full">
         <SelectValue
           placeholder={
             lookup.isLoading
               ? "Loading…"
               : lookup.isError
                 ? `Could not load ${field.label.toLowerCase()}`
                 : field.placeholder ?? `Select ${field.label.toLowerCase()}`
           }
         />
       </SelectTrigger>

       <SelectContent>
         {!field.required && (
           <SelectItem value={NONE}>— None —</SelectItem>
         )}

         {options.map((option) => (
           <SelectItem key={option.value} value={option.value}>
             {option.label}
           </SelectItem>
         ))}
       </SelectContent>
     </Select>
     {lookup.isError && field.lookup && (
       <p className="mt-1 text-xs text-destructive" role="alert">
         {lookup.error instanceof Error
           ? lookup.error.message
           : `Could not load ${field.label.toLowerCase()}`}
       </p>
     )}
     {!lookup.isLoading &&
       !lookup.isError &&
       field.lookup === "orders" &&
       options.length === 0 && (
         <p className="mt-1 text-xs text-muted-foreground">
           {emptyOrdersHint ?? "No orders available. Create an order before scheduling an installation."}
         </p>
       )}
     {!lookup.isLoading &&
       !lookup.isError &&
       field.lookup === "product_names" &&
       options.length === 0 && (
           <p className="mt-1 text-xs text-muted-foreground">
             No active products are available. Add or activate a product in the catalogue first.
           </p>
       )}
   </>
  );
}

export function RecordForm({
  fields,
  record,
  prefill,
  submitLabel = "Save",
  onSubmit,
  onCancel,
  onFieldChange,
}: {
  fields: FieldDef[];
  record?: Record<string, unknown> | null;
  prefill?: Record<string, unknown> | null;
  submitLabel?: string;
  onSubmit: (payload: Payload) => Promise<void>;
  onCancel?: () => void;
  onFieldChange?: (
    name: string,
    value: string | boolean,
  ) => Values | void;
}) {
  const [values, setValues] = useState<Values>(() =>
    initialValues(fields, record, prefill),
  );

  const customerField = fields.find((field) => field.name === "customer_id");
  const orderField = fields.find(
    (field) => field.name === "order_id" && field.lookup === "orders",
  );
  const orderLookup = useLookup(orderField ? "orders" : undefined);
  const staffField = fields.some(
    (field) => field.lookup === "staff" && field.legacyProfileField,
  );
  const staffLookup = useLookup(staffField ? "staff" : undefined);
  const customerId = String(values["customer_id"] ?? "");
  const customerOrders = (orderLookup.data ?? []).filter(
    (option) => !customerId || option.customerId === customerId,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValues(initialValues(fields, record, prefill));
    setErrors({});
  }, [fields, record, prefill]);

  const relatedOrderValues = (order: LookupOption | undefined): Values => {
    const related: Values = {};
    if (orderField) related[orderField.name] = order?.value ?? "";

    for (const name of ["subtotal", "tax_amount", "total"]) {
      if (fields.some((field) => field.name === name)) {
        const amount =
          name === "subtotal"
            ? order?.subtotal
            : name === "tax_amount"
              ? order?.taxAmount
              : order?.total;
        related[name] = amount === undefined ? "" : String(amount);
      }
    }

    if (order?.address && fields.some((field) => field.name === "address")) {
      related["address"] = order.address;
    }
    return related;
  };

  const set = (name: string, value: string | boolean) => {
    let related: Values = {};
    const fieldChanges = onFieldChange?.(name, value) ?? {};
    if (name === customerField?.name && orderField) {
      related = relatedOrderValues(
        (orderLookup.data ?? []).find((option) => option.customerId === value),
      );
    } else if (name === orderField?.name) {
      related = relatedOrderValues(
        (orderLookup.data ?? []).find((option) => option.value === value),
      );
    }

    setValues((previous) => {
      const next = { ...previous, ...related, ...fieldChanges, [name]: value };
      if (
        (name === "subtotal" || name === "tax_amount") &&
        fields.some((field) => field.name === "total")
      ) {
        next["total"] = String(
          Number(next["subtotal"] || 0) + Number(next["tax_amount"] || 0),
        );
      }
      return next;
    });

    setErrors((previous) => {
      const { [name]: removed, ...rest } = previous;
      return rest;
    });
  };

  const handle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validationErrors = validate(fields, values);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) return;

    setSaving(true);

    try {
      const payload = toPayload(fields, values);
      Object.assign(
        payload,
        legacyProfileAssignments(
          fields.filter((field) => field.lookup === "staff"),
          values,
          staffLookup.data ?? [],
        ),
      );
      await onSubmit(payload);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handle} noValidate className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <div
            key={field.name}
            className={
              field.full || field.type === "textarea"
                ? "sm:col-span-2"
                : ""
            }
          >
            {field.type === "checkbox" ? (
              <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
                <Label htmlFor={field.name}>{field.label}</Label>

                <Switch
                  id={field.name}
                  checked={Boolean(values[field.name])}
                  onCheckedChange={(checked) => set(field.name, checked)}
                />
              </div>
            ) : (
              <>
                <Label
                  htmlFor={field.name}
                  className="mb-1.5 block text-xs font-semibold text-muted-foreground"
                >
                  {field.label}
                  {field.required && (
                    <span className="text-destructive"> *</span>
                  )}
                </Label>

                {field.type === "textarea" ? (
                  <Textarea
                    id={field.name}
                    rows={3}
                    value={String(values[field.name] ?? "")}
                    placeholder={field.placeholder}
                    onChange={(event) =>
                      set(field.name, event.target.value)
                    }
                    aria-invalid={!!errors[field.name]}
                  />
                ) : field.type === "select" ? (
                  <SelectField
                    field={field}
                    value={String(values[field.name] ?? "")}
                    onChange={(value) => set(field.name, value)}
                    {...(field.name === orderField?.name
                      ? { optionsOverride: customerOrders }
                      : {})}
                    {...(field.name === orderField?.name && customerId
                      ? { emptyOrdersHint: "No orders found for this customer." }
                      : {})}
                  />
                ) : (
                  <Input
                    id={field.name}
                    type={field.type}
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    value={String(values[field.name] ?? "")}
                    placeholder={field.placeholder}
                    readOnly={field.readOnly}
                    inputMode={field.type === "tel" ? "numeric" : undefined}
                    maxLength={field.type === "tel" ? 10 : undefined}
                    onChange={(event) => {
                      const value =
                        field.type === "tel"
                          ? sanitizePhoneNumber(event.target.value)
                          : event.target.value;
                      set(field.name, value);
                    }}
                    aria-invalid={!!errors[field.name]}
                  />
                )}

                {errors[field.name] ? (
                  <p className="mt-1 text-xs font-medium text-destructive">
                    {errors[field.name]}
                  </p>
                ) : field.description || field.help ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {field.description || field.help}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onCancel}>
            Cancel
          </Button>
        )}

        <Button type="submit" className="w-full sm:w-auto" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
