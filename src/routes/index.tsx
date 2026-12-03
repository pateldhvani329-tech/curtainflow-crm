import { createFileRoute, redirect } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () => pageHead("Curtain & Blind Management", "CurtainFlow CRM manages customers, quotes, orders, production, installs and invoices for curtain businesses."),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
