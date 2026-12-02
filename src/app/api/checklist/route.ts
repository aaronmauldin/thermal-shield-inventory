import { NextResponse } from "next/server";
import {
  addMyCustomChecklist,
  addMyStockChecklist,
  getMyChecklist,
} from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { stockMissingResponse } from "@/lib/stock-missing-response";

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    return NextResponse.json(await getMyChecklist(user.id));
  } catch (err) {
    const missing = stockMissingResponse(err);
    if (missing) return missing;
    throw err;
  }
}

export async function POST(request: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    const body = await request.json();
    const stockItemId = String(body.stockItemId || "").trim();
    const result = stockItemId
      ? await addMyStockChecklist(user.id, stockItemId)
      : await addMyCustomChecklist(user.id, body.name, body.photo);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const missing = stockMissingResponse(err);
    if (missing) return missing;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not add that" },
      { status: 400 }
    );
  }
}
