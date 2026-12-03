import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "./record-form";

describe("RecordForm field changes", () => {
  it("applies related values returned for a changed field", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          fields={[
            {
              name: "product_id",
              label: "Product",
              type: "text",
            },
            {
              name: "unit_cost",
              label: "Unit cost",
              type: "number",
              defaultValue: 0,
            },
          ]}
          onSubmit={vi.fn(async () => {})}
          onFieldChange={(name, value) =>
            name === "product_id" && value === "fabric-1" ? { unit_cost: "24.5" } : undefined
          }
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("Product"), {
      target: { value: "fabric-1" },
    });

    expect(screen.getByLabelText("Unit cost")).toHaveValue(24.5);
  });

  it("filters phone input to ten digits and blocks invalid values on submit", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onSubmit = vi.fn(async () => {});
    render(
      <QueryClientProvider client={queryClient}>
        <RecordForm fields={[{ name: "phone", label: "Phone", type: "tel" }]} onSubmit={onSubmit} />
      </QueryClientProvider>,
    );

    const phone = screen.getByLabelText("Phone");
    fireEvent.change(phone, { target: { value: "04ab00 123 4567" } });
    expect(phone).toHaveValue("0400123456");
    fireEvent.change(phone, { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Enter a valid 10-digit phone number")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
