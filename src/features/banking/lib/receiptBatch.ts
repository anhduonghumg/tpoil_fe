import type { BankTransactionItem, Paged } from "../types";
import type { PostBankReceiptFifoItem, PostBankReceiptsFifoResult } from "../../sales/types";

/** Fetch every server page before offering selection across the entire queue. */
export async function loadReceiptPages(fetchPage: (page: number) => Promise<Paged<BankTransactionItem>>) {
  const first = await fetchPage(1);
  const rows = new Map(first.data.map((row) => [row.id, row]));
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const next = await fetchPage(page);
    for (const row of next.data) rows.set(row.id, row);
  }
  return { data: [...rows.values()], meta: first.meta };
}

/** Respect the lookup endpoints' 500-id limit. */
export async function lookupReceiptBatches<T>(ids: string[], lookup: (batch: string[]) => Promise<T>) {
  const results: T[] = [];
  for (let offset = 0; offset < ids.length; offset += 500) results.push(await lookup(ids.slice(offset, offset + 500)));
  return results;
}

/** Each row commits independently on the server. Preserve successful rows if a later request fails. */
export async function postReceiptBatches(
  items: PostBankReceiptFifoItem[],
  post: (batch: PostBankReceiptFifoItem[]) => Promise<PostBankReceiptsFifoResult>,
  errorMessage: (error: unknown) => string,
  onProgress: (completed: number, total: number) => void,
): Promise<PostBankReceiptsFifoResult> {
  const results: PostBankReceiptsFifoResult["results"] = [];
  onProgress(0, items.length);
  for (let offset = 0; offset < items.length; offset += 25) {
    const batch = items.slice(offset, offset + 25);
    try {
      results.push(...(await post(batch)).results);
    } catch (error) {
      results.push(...batch.map((item) => ({ bankTransactionId: item.bankTransactionId, ok: false, message: errorMessage(error) })));
    }
    onProgress(Math.min(offset + batch.length, items.length), items.length);
  }
  return { results, postedCount: results.filter((row) => row.ok).length, failedCount: results.filter((row) => !row.ok).length };
}
