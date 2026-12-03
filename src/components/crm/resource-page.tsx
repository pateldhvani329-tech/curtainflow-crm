import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Eye, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader, EmptyState } from "@/components/crm/page-header";
import { RecordForm, type FieldDef, type Payload } from "@/components/crm/record-form";
import { ConfirmDelete } from "@/components/crm/confirm-delete";
import { StatusBadge } from "@/components/crm/status-badge";
import { DELETE_ROLES, humanize, type AppRole, type Option } from "@/lib/constants";
import { useAuth } from "@/lib/auth";
import { useLookup, useCompanySettings } from "@/lib/lookups";
import { quoteFromEnquiry, CONVERTED_ENQUIRY_STATUS } from "@/lib/enquiry-convert";
import { todayISO } from "@/lib/format";
import { fmtDate } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

export type RowCtx = {
  canWrite: boolean;
  update: (patch: Record<string, unknown>) => Promise<void>;
};

export type ColumnDef = {
  key: string;
  label: string;
  render?: (row: Row, ctx: RowCtx) => ReactNode;
  sort?: (row: Row) => string | number;
  className?: string;
  csv?: (row: Row) => string | number;
};

export type ResourceConfig = {
  table: string;
  select: string;
  title: string;
  description: string;
  singular: string;
  orderBy: { column: string; ascending?: boolean };
  writeRoles: readonly AppRole[];
  search: (row: Row) => string;
  filters?: { key: string; label: string; options: Option[]; get?: (row: Row) => string }[];
  columns: ColumnDef[];
  fields: FieldDef[];
  rowLink?: (row: Row) => { to: string; params: Record<string, string> };
  transform?: (payload: Payload) => Payload;
  onCreated?: (row: Row) => void;
  emptyHint?: string;
  headerExtras?: ReactNode;
};

const PAGE_SIZE = 12;
const ALL = "__all__";

// The generic CRUD screen works across many tables, so it uses an untyped client handle.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function FieldValue({ field, value }: { field: FieldDef; value: unknown }) {
  const lookup = useLookup(field.lookup);
  if (value === null || value === undefined || value === "") return <>—</>;
  if (field.type === "checkbox") return <>{value ? "Yes" : "No"}</>;
  if (field.type === "date") return <>{fmtDate(String(value))}</>;
  if (field.type === "select") {
    const opts = field.options ?? lookup.data ?? [];
    return <>{opts.find((o) => o.value === value)?.label ?? humanize(String(value))}</>;
  }
  return <span className="whitespace-pre-wrap">{String(value)}</span>;
}
export function ResourcePage({
  config,
  onRowClick,
}: {
  config: ResourceConfig;
  onRowClick?: (row: Row) => void;
}) {
  const { can } = useAuth();
  const companySettings = useCompanySettings();

  const qc = useQueryClient();
  const canWrite = can(config.writeRoles);
  const canDelete = can(DELETE_ROLES);
   const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState<Record<string, unknown> | null>(null);

useEffect(() => {
  if (config.table !== "enquiries") return;

  const customerId = new URLSearchParams(window.location.search).get("customerId");

  if (customerId) {
    setPrefill({ customer_id: customerId });
    setCreating(true);
  }
}, [config.table]);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  const key = [config.table, "list"];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db
        .from(config.table)
        .select(config.select)
        .order(config.orderBy.column, { ascending: config.orderBy.ascending ?? false });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
 
  const formFields = useMemo(() => {
    const uniqueFields = config.fields.filter(
      (field, index, allFields) =>
        allFields.findIndex((item) => item.name === field.name) === index,
    );

    if (config.table !== "products") {
      return uniqueFields;
    }

    const productRows: Row[] = query.data ?? [];
    const dynamicFields = ["fabric_type", "material", "brand", "pattern"];

    return uniqueFields.map((field) => {
      if (!dynamicFields.includes(field.name)) {
        return field;
      }

      const values = Array.from(
        new Set(
          productRows
            .filter(
              (product) =>
                field.name !== "name" ||
                product.is_active === true ||
                product.id === editing?.id,
            )
            .map((product) => product[field.name])
            .filter((value): value is string => typeof value === "string" && value.trim() !== "")
            .map((value) => value.trim()),
        ),
      ).sort();
      const options = field.options ?? [];
      const knownValues = new Set(options.map((option) => option.value));

      return {
        ...field,
        options: [
          ...options,
          ...values
            .filter((value) => !knownValues.has(value))
            .map((value) => ({ value, label: value })),
        ],
      };
    });
  }, [config, editing?.id, query.data]);
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: [config.table] });
    void qc.invalidateQueries({ queryKey: ["lookup"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const rows = useMemo(() => {
    let r = query.data ?? [];
    const term = q.trim().toLowerCase();
    if (term) r = r.filter((row) => config.search(row).toLowerCase().includes(term));
    for (const f of config.filters ?? []) {
      const v = filters[f.key];
      if (v && v !== ALL) r = r.filter((row) => (f.get ? f.get(row) : String(row[f.key] ?? "")) === v);
    }
    if (sort) {
      const col = config.columns.find((c) => c.key === sort.key);
      const get = col?.sort ?? ((row: Row) => row[sort.key] ?? "");
      r = [...r].sort((a, b) => {
        const av = get(a);
        const bv = get(b);
        const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
        return sort.dir === "asc" ? cmp : -cmp;
      });
    }
    return r;
  }, [query.data, q, filters, sort, config]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  
const save = async (payload: Payload) => {
  const body = config.transform ? config.transform(payload) : payload;

  if (editing) {
    const { error } = await db
      .from(config.table)
      .update(body)
      .eq("id", editing.id);

    if (error) return void toast.error(error.message);

    toast.success(`${config.singular} updated`);
    setEditing(null);
  } else {
    const { data, error } = await db
      .from(config.table)
      .insert(body)
      .select("*")
      .single();

    if (error) return void toast.error(error.message);

    setCreating(false);

    // Automatically create a draft quotation after enquiry creation.
    if (config.table === "enquiries") {
      const enquiry = data as {
        id: string;
        customer_id: string;
        product_interest: string | null;
      };

      // Check whether a quotation already exists for this enquiry.
      const { data: existingQuotes, error: checkError } = await db
        .from("quotations")
        .select("id, quote_number")
        .eq("enquiry_id", enquiry.id)
        .limit(1);

      if (checkError) {
        toast.error(
          `Enquiry created, but quotation check failed: ${checkError.message}`
        );
        invalidate();
        return;
      }

      let quote = existingQuotes?.[0];

      if (!quote) {
        const quotePayload = quoteFromEnquiry(
          enquiry,
          todayISO(),
          companySettings.data?.quote_validity_days ?? 30
        );

        const { data: newQuote, error: quoteError } = await db
          .from("quotations")
          .insert(quotePayload)
          .select("id, quote_number")
          .single();

        if (quoteError) {
          toast.error(
            `Enquiry created, but quotation failed: ${quoteError.message}`
          );
          invalidate();
          return;
        }

        quote = newQuote;
      }

      const { error: statusError } = await db
        .from("enquiries")
        .update({ status: CONVERTED_ENQUIRY_STATUS })
        .eq("id", enquiry.id);

      if (statusError) {
        toast.error(
          `Quotation created, but enquiry status update failed: ${statusError.message}`
        );
      }

      toast.success("Enquiry and draft quotation created", {
        description: `Quotation: ${quote.quote_number}`,
      });

      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["quotations"] });
    } else {
      toast.success(`${config.singular} created`);
    }

    config.onCreated?.(data as Row);
  }

  invalidate();
};


  const remove = async () => {
    if (!deleting) return;
    const { error } = await db.from(config.table).delete().eq("id", deleting.id);
    setDeleting(null);
    if (error) return void toast.error(error.message);
    toast.success(`${config.singular} deleted`);
    invalidate();
  };

  const ctxFor = (row: Row): RowCtx => ({
    canWrite,
    update: async (patch) => {
      const { error } = await db.from(config.table).update(patch).eq("id", row.id);
      if (error) return void toast.error(error.message);
      toast.success(`${config.singular} updated`);
      invalidate();
    },
  });

  const toggleSort = (k: string) =>
    setSort((s) => (s?.key === k ? (s.dir === "asc" ? { key: k, dir: "desc" } : null) : { key: k, dir: "asc" }));

  const exportCsv = () => {
    const header = config.columns.map((c) => c.label);
    const body = rows.map((r) =>
      config.columns.map((c) => (c.csv ? c.csv(r) : c.sort ? c.sort(r) : String(r[c.key] ?? ""))),
    );
    downloadCsv(`${config.table}.csv`, [header, ...body]);
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
  {config.headerExtras}
  <Button
    variant="outline"
    className="flex-1 sm:flex-none"
    onClick={exportCsv}
    disabled={!rows.length}
  >
    <Download /> Export
  </Button>

  {canWrite && (
    <Button
      className="flex-1 sm:flex-none"
      onClick={() => setCreating(true)}
    >
      <Plus /> New {config.singular.toLowerCase()}
    </Button>
  )}
</div>
        }
      />

      <div className="surface min-w-0 overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={`Search ${config.title.toLowerCase()}…`}
              className="pl-9"
            />
          </div>
          {(config.filters ?? []).map((f) => (
            <Select
              key={f.key}
              value={filters[f.key] ?? ALL}
              onValueChange={(v) => {
                setFilters((p) => ({ ...p, [f.key]: v }));
                setPage(0);
              }}
            >
              <SelectTrigger className="w-full lg:w-44">
                <SelectValue placeholder={f.label} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All {f.label.toLowerCase()}</SelectItem>
                {f.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>

        {query.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : query.error ? (
          <div className="p-6 text-sm text-destructive">Could not load data: {(query.error as Error).message}</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={q || Object.values(filters).some((v) => v && v !== ALL) ? "No matches" : `No ${config.title.toLowerCase()} yet`}
              description={config.emptyHint ?? "Try a different search or filter."}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  {config.columns.map((c) => (
                    <TableHead key={c.key} className={c.className}>
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide"
                      >
                        {c.label}
                        {sort?.key === c.key ? (
                          sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
                        ) : (
                          <ArrowUpDown className="size-3 opacity-40" />
                        )}
                      </button>
                    </TableHead>
                  ))}
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((row) => {
                  const ctx = ctxFor(row);
                  const link = config.rowLink?.(row);
                  return (
                    <TableRow
                      key={row.id}
                      tabIndex={onRowClick ? 0 : undefined}
                      aria-label={onRowClick ? `View ${config.singular.toLowerCase()} details` : undefined}
                      onClick={(event) => {
                        if (!onRowClick) return;
                        if (
                          event.target instanceof Element &&
                          event.target.closest("button, a, [role='menuitem']")
                        ) {
                          return;
                        }
                        onRowClick(row);
                      }}
                      onKeyDown={(event) => {
                        if (
                          onRowClick &&
                          event.target === event.currentTarget &&
                          (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          onRowClick(row);
                        }
                      }}
                      className={onRowClick ? "cursor-pointer" : undefined}
                    >
                      {config.columns.map((c, i) => (
                        <TableCell key={c.key} className={c.className}>
                          {i === 0 && link ? (
                            <Link to={link.to} params={link.params} className="font-semibold text-foreground hover:text-primary">
                              {c.render ? c.render(row, ctx) : String(row[c.key] ?? "—")}
                            </Link>
                          ) : c.render ? (
                            c.render(row, ctx)
                          ) : (
                            String(row[c.key] ?? "—")
                          )}
                        </TableCell>
                      ))}
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Row actions">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {link ? (
                              <DropdownMenuItem asChild>
                                <Link to={link.to} params={link.params}>
                                  <Eye /> Open
                                </Link>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => setViewing(row)}>
                                <Eye /> View
                              </DropdownMenuItem>
                            )}
                            {canWrite && (
                              <DropdownMenuItem onClick={() => setEditing(row)}>
                                <Pencil /> Edit
                              </DropdownMenuItem>
                            )}
                            {canDelete && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleting(row)}>
                                  <Trash2 /> Delete
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {rows.length > 0 && (
          <div className="flex flex-col gap-3 border-t px-3 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <span>
              Showing {safePage * PAGE_SIZE + 1}–{Math.min(rows.length, (safePage + 1) * PAGE_SIZE)} of {rows.length}
            </span>
            <div className="flex gap-2 self-end sm:self-auto">
              <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={creating || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false);
            setEditing(null);
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-xl p-4 sm:w-full sm:max-w-2xl sm:p-6">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${config.singular.toLowerCase()}` : `New ${config.singular.toLowerCase()}`}</DialogTitle>
            <DialogDescription>Fields marked * are required.</DialogDescription>
          </DialogHeader>
          <RecordForm
  fields={formFields}
  record={editing}
  prefill={!editing ? prefill : null}
            submitLabel={editing ? "Save changes" : `Create ${config.singular.toLowerCase()}`}
            onSubmit={save}
            onCancel={() => {
              setCreating(false);
              setEditing(null);
            }}
          />
        </DialogContent>
      </Dialog>

      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{config.singular} details</SheetTitle>
          </SheetHeader>
          {viewing && (
            <div className="mt-2 px-4 pb-6">
              {config.fields.map((f) => (
                <div key={f.name} className="flex items-start justify-between gap-4 border-b py-2.5 text-sm last:border-0">
                  <span className="text-muted-foreground">{f.label}</span>
                  <span className="text-right font-medium">
                    <FieldValue field={f} value={viewing[f.name]} />
                  </span>
                </div>
              ))}
              {canWrite && (
                <Button
                  className="mt-4 w-full"
                  onClick={() => {
                    setEditing(viewing);
                    setViewing(null);
                  }}
                >
                  <Pencil /> Edit
                </Button>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDelete open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} onConfirm={remove} />
    </div>
  );
}

export function InlineSelect({
  value,
  options,
  ctx,
  field,
}: {
  value: string;
  options: Option[];
  ctx: RowCtx;
  field: string;
}) {
  if (!ctx.canWrite) return <StatusBadge value={value} />;
  return (
    <Select value={value} onValueChange={(v) => void ctx.update({ [field]: v })}>
      <SelectTrigger className="h-8 w-[150px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
