import { NextResponse } from "next/server";
import { cancelStockOrder, receiveStockOrder } from "@/lib/db";
import { requireAdmin } from "@/lib/guard";
import { paidUnitCost } from "@/lib/material-cost";
import { stockMissingResponse } from "@/lib/stock-missing-response";

type Params = { params: Promise<{ id: string; orderId: string }> };

export async function POST(request: Request, { params }: Params) {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const { id, orderId } = await params;
    const body = await request.json();
    const action = String(body.action || "");
    if (action === "cancel") {
      const result = await cancelStockOrder({ itemId: id, orderId });
      return NextResponse.json(result);
    }
    if (action === "receive") {
      const result = await receiveStockOrder({
        itemId: id,
        orderId,
        quantity: Number(body.quantity),
        unitCost: paidUnitCost(body.unitCost),
      });
      return NextResponse.json(result);
    }
    return NextResponse.json(
      { error: "Choose receive or cancel" },
      { status: 400 }
    );
  } catch (err) {
    const missing = stockMissingResponse(err);
    if (missing) return missing;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update the order" },
      { status: 400 }
    );
  }
}
