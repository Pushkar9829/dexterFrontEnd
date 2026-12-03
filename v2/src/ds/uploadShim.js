// MealJi's ImageUpload calls uploadFile(file, purpose). Dexter's API uploads with { purpose } metadata.
import { uploadFile as dexterUpload } from "@/lib/api";

export async function uploadFile(file, purpose) {
  return dexterUpload(file, { purpose });
}
