import { API_VERSION, apiRoute } from "@/lib/api";
import { encryptionConfigured } from "@/lib/crypto";
import { extractionConfigured } from "@/lib/extract";
import { mailConfigured } from "@/lib/mail/graph";

// Who am I and what does this server support. The app checks apiVersion on start.
export const GET = apiRoute("me", async (_req, { device }) => ({
  apiVersion: API_VERSION,
  device: { id: device.id, name: device.name },
  features: { extraction: extractionConfigured(), mailbox: mailConfigured(), pinStorage: encryptionConfigured(), localBankData: true },
  banks: ["postbank", "unicredit"],
}));
