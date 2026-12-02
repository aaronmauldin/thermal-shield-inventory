import { NextResponse } from "next/server";
import { getReorderSuggestion } from "@/lib/db";
import { requireAdmin } from "@/lib/guard";
import { stockMissingResponse } from "@/lib/stock-missing-response";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const { id } = await params;
    return NextResponse.json(await getReorderSuggestion(id));
  } catch (err) {
    const missing = stockMissingResponse(err);
    if (missing) return missing;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not suggest a quantity" },
      { status: 400 }
    );
  }
}
