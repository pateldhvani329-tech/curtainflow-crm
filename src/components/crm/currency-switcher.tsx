import { Coins } from "lucide-react";
import { toast } from "sonner";
import { SUPPORTED_CURRENCIES, useActiveCurrency, type CurrencyCode } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function CurrencySwitcher() {
  const [current, setCurrency] = useActiveCurrency();
  const info = SUPPORTED_CURRENCIES[current] || SUPPORTED_CURRENCIES.INR;

  const select = (code: CurrencyCode) => {
    setCurrency(code);
    const target = SUPPORTED_CURRENCIES[code];
    toast.success(`Currency changed to ${target.name}`);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1 rounded-lg border-border bg-card px-2 font-medium text-xs shadow-none hover:bg-muted sm:gap-1.5 sm:px-2.5"
          title="Change currency / કરન્સી બદલો"
        >
          <Coins className="size-3.5 text-primary" />
          <span className="font-semibold">{info.symbol}</span>
          <span className="hidden text-[11px] text-muted-foreground sm:inline">{info.code}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">
          Select Currency / કરન્સી પસંદ કરો
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {(Object.keys(SUPPORTED_CURRENCIES) as CurrencyCode[]).map((code) => {
          const item = SUPPORTED_CURRENCIES[code];
          const active = current === code;
          return (
            <DropdownMenuItem
              key={code}
              onClick={() => select(code)}
              className={`flex items-center justify-between text-xs cursor-pointer ${
                active ? "bg-primary/10 font-bold text-primary" : ""
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded bg-muted text-xs font-bold">
                  {item.symbol}
                </span>
                <span>{item.name}</span>
              </div>
              {active && <span className="text-[10px] text-primary">Active</span>}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
