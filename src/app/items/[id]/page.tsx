import { notFound } from "next/navigation";
import { ItemForm } from "@/components/ItemForm";
import { StockMissingNotice } from "@/components/StockMissingNotice";
import { getEditableItem } from "@/lib/db";
import { requireAdminPage } from "@/lib/guard";
import { isStockDataMissing } from "@/lib/stock-missing";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function EditItemPage({ params }: Props) {
  await requireAdminPage();
  const { id } = await params;
  let item;
  let categories;
  let orders;
  try {
    const loaded = await getEditableItem(id);
    item = loaded.item;
    categories = loaded.categories;
    orders = loaded.orders;
  } catch (err) {
    if (isStockDataMissing(err)) return <StockMissingNotice showSettingsLink />;
    throw err;
  }
  if (!item) notFound();

  return (
    <div className="animate-rise">
      <h1 className="page-title">Edit material</h1>
      <p className="page-sub">Update counts, location, or alert threshold.</p>
      <ItemForm item={item} categories={categories} orders={orders} />
    </div>
  );
}
