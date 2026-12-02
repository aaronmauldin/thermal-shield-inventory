import { NextResponse } from "next/server";
import { createStockOrder } from "@/lib/db";
import { requireAdmin } from "@/lib/guard";
import { stockMissingResponse } from "@/lib/stock-missing-response";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  try {
    const { id } = await params;
    const body = await request.json();
    const result = await createStockOrder({
      itemId: id,
      quantity: Number(body.quantity),
      vendor: body.vendor,
      expectedDate: body.expectedDate,
      note: body.note,
      createdBy: user?.name || "",
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const missing = stockMissingResponse(err);
    if (missing) return missing;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save the order" },
      { status: 400 }
    );
  }
}
