export const PRODUCTION_FLOW = [
  { value: "fabric_ordered", label: "Fabric Ordered", color: "bg-amber-100 text-amber-800 border-amber-300" },
  { value: "cutting", label: "Cutting", color: "bg-blue-100 text-blue-800 border-blue-300" },
  { value: "sewing", label: "Stitching", color: "bg-purple-100 text-purple-800 border-purple-300" },
  { value: "finishing", label: "Finishing", color: "bg-sky-100 text-sky-800 border-sky-300" },
  { value: "quality_check", label: "Quality Check", color: "bg-indigo-100 text-indigo-800 border-indigo-300" },
  { value: "ready", label: "Ready for Delivery", color: "bg-emerald-100 text-emerald-800 border-emerald-300" },
] as const;

export type ProductionStage = (typeof PRODUCTION_FLOW)[number]["value"];

export function getNextStage(current: string): ProductionStage | null {
  const idx = PRODUCTION_FLOW.findIndex((s) => s.value === current);
  if (idx === -1 || idx >= PRODUCTION_FLOW.length - 1) return null;
  return PRODUCTION_FLOW[idx + 1]?.value ?? null;
}

export function getStageLabel(stage: string): string {
  const found = PRODUCTION_FLOW.find((s) => s.value === stage);
  return found ? found.label : stage;
}

export function isProductionDelayed(dueDate: string | null | undefined, stage: string, todayStr?: string): boolean {
  if (!dueDate || stage === "ready") return false;
  const today = todayStr ?? new Date().toISOString().slice(0, 10);
  return dueDate < today;
}
