/**
 * Sending one field collection (F1) out of the outbox.
 *
 * One request, under the entry's id as its idempotency key: a collection whose
 * answer was lost is answered from the server's stored result on the retry,
 * so money taken in a basement with no signal is recorded exactly once.
 */
import { createFieldCollection, type FieldCollectionCreate } from "@/api/ledger-queries";
import type { OutboxEntry, Sender } from "@/lib/outbox";

export type FieldCollectionOutboxEntry = OutboxEntry<FieldCollectionCreate>;

export const sendFieldCollection: Sender = async (entry, saveProgress) => {
  if (entry.progress.recordId) return;
  const collection = await createFieldCollection(entry.body as FieldCollectionCreate, entry.id);
  await saveProgress({ ...entry.progress, recordId: collection.id });
};
