import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { JWT } from "google-auth-library";
import { z } from "zod";

export const credentialsSchema = z.object({ type: z.literal("service_account"), client_email: z.email().endsWith(".gserviceaccount.com"), private_key: z.string().min(100).max(10000) });
const tokenCache = globalThis as typeof globalThis & { gustiSheetsAuth?: { fingerprint: string; client: JWT } };
export function clearSheetsAuth() { delete tokenCache.gustiSheetsAuth; }
function encryptionKey() {
  const key = process.env.SHEETS_ENCRYPTION_KEY ?? "";
  if (!/^[a-f\d]{64}$/i.test(key)) throw new Error("Configura SHEETS_ENCRYPTION_KEY en el servidor (32 bytes hexadecimales).");
  return Buffer.from(key, "hex");
}
export function encryptCredentials(value: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString("base64")).join(".");
}
function decrypt(value: string) {
  const [iv, tag, data] = value.split(".").map(b => Buffer.from(b, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8");
}
export class SheetsApi {
  private auth;
  private id: string;
  constructor(id: string, encrypted: string) {
    this.id = id;
    const credentials = credentialsSchema.parse(JSON.parse(decrypt(encrypted)));
    const fingerprint = createHash("sha256").update(encrypted).digest("hex");
    if (tokenCache.gustiSheetsAuth?.fingerprint !== fingerprint) tokenCache.gustiSheetsAuth = { fingerprint, client: new JWT({ email: credentials.client_email, key: credentials.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) };
    this.auth = tokenCache.gustiSheetsAuth.client;
  }
  async request<T>(suffix = "", body?: unknown): Promise<T> {
    try {
      const result = await this.auth.request<T>({ url: `https://sheets.googleapis.com/v4/spreadsheets/${this.id}${suffix}`, method: body ? "POST" : "GET", ...(body ? { data: body } : {}), timeout: 20000, retry: false });
      return result.data;
    } catch {
      throw new Error("Google Sheets no respondió. Revisa la API habilitada, la clave y el permiso de Editor de la cuenta de servicio; vuelve a intentar más tarde.");
    }
  }
  async metadata() {
    return this.request<{ properties: { title: string }; sheets: { properties: { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } } }[] }>("?fields=properties(title),sheets(properties)");
  }
  async values(title: string) {
    return (await this.readMany([title]))[0];
  }
  async readMany(titles: string[]) {
    const result: string[][][] = [];
    for (let start = 0; start < titles.length; start += 20) {
      const query = new URLSearchParams({ valueRenderOption: "FORMULA" });
      titles.slice(start, start + 20).forEach(title => query.append("ranges", `'${title.replaceAll("'", "''")}'!A1:AZ1501`));
      const data = await this.request<{ valueRanges: { values?: (string | number | boolean)[][] }[] }>(`/values:batchGet?${query}`);
      for (const range of data.valueRanges) {
        if ((range.values?.length ?? 0) > 1500) throw new Error("La pestaña supera 1500 filas. Reduce su tamaño antes de vincularla.");
        result.push((range.values ?? []).map(row => row.map(String)));
      }
    }
    return result;
  }
}
