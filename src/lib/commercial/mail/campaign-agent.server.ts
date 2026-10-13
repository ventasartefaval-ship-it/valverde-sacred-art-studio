import {
  assertReady,
  CampaignError,
  CampaignRejection,
  campaignDetails,
  dispatchCampaign,
  recentCampaigns,
  type CampaignSnapshot,
  type CampaignSummary,
} from "./campaigns.server";
import {
  decryptToken,
  encryptToken,
  refreshAccessToken,
  revokeRefreshToken,
} from "./zoho.server";

import {
  createMemoryRuntime,
  mailRuntime,
  productionMailMode,
  connectionLifetime,
  type CampaignAttempt as Attempt,
  type CampaignJournal as Journal,
  type MailRuntimeStore,
  type EncryptedToken as Encrypted,
} from "./runtime.server";
interface AgentDependencies {
  list(token: string): Promise<CampaignSummary[]>;
  details(token: string, key: string): Promise<CampaignSnapshot>;
  send(token: string, key: string): Promise<string>;
  encrypt(token: string, owner: string): Promise<Encrypted>;
  decrypt(token: Encrypted, owner: string): Promise<string>;
  refresh(token: string): Promise<string>;
  revoke(token: string): Promise<void>;
  journal: Journal;
  store?: MailRuntimeStore | (() => MailRuntimeStore);
  now(): number;
}
async function fingerprint(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(hash), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
}
// JSONB puede devolver las claves en otro orden: se compara contenido, no el orden de serialización.
export const snapshotFingerprint = (c: CampaignSnapshot) =>
  fingerprint(JSON.stringify(canonical(c)));
// Solo el modo local importa fs. En producción nunca se abre un directorio del worker.
export function fileJournal(directory?: string): Journal {
  async function file(key: string) {
    const { join } = await import("node:path");
    const digest = await fingerprint(key);
    return join(
      directory ?? join(process.cwd(), ".commercial-campaigns.local"),
      `${digest}.json`,
    );
  }
  return {
    async get(key) {
      const { readFile } = await import("node:fs/promises");
      try {
        return JSON.parse(await readFile(await file(key), "utf8")) as Attempt;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async claim(attempt) {
      const { mkdir, open } = await import("node:fs/promises");
      const { dirname } = await import("node:path");
      const target = await file(attempt.campaignKey);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      let handle;
      try {
        handle = await open(target, "wx", 0o600);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
        throw error;
      }
      try {
        await handle.writeFile(JSON.stringify(attempt));
        await handle.sync();
      } finally {
        await handle.close();
      }
      return true;
    },
    async finish(attempt) {
      const { writeFile, rename } = await import("node:fs/promises");
      const target = await file(attempt.campaignKey);
      const temp = `${target}.${crypto.randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(attempt), {
        mode: 0o600,
        flag: "wx",
      });
      await rename(temp, target);
    },
  };
}
export function createCampaignAgent(deps: AgentDependencies) {
  const memory = createMemoryRuntime();
  const store = () =>
    typeof deps.store === "function" ? deps.store() : (deps.store ?? memory);
  async function access(owner: string) {
    const connection = await store().getConnection(
      owner,
      "campaigns",
      deps.now(),
    );
    if (!connection)
      throw new CampaignError(
        "Conecte Zoho Campaigns para activar el agente de envío.",
      );
    return deps.refresh(await deps.decrypt(connection.encrypted, owner));
  }
  const safeAttempt = (value: Attempt | null, owner: string) =>
    value?.owner === owner ? value : null;
  return {
    async connect(
      owner: string,
      tokens: { accessToken: string; refreshToken: string },
    ) {
      await deps.list(tokens.accessToken); // Verifica acceso real a Campaigns antes de conectar.
      await store().putConnection(owner, "campaigns", {
        encrypted: await deps.encrypt(tokens.refreshToken, owner),
        expires: deps.now() + connectionLifetime(),
      });
    },
    async handle(
      owner: string,
      action: string,
      body: Record<string, unknown> = {},
    ) {
      if (action === "status") {
        await store().health();
        return {
          connected: !!(await store().getConnection(
            owner,
            "campaigns",
            deps.now(),
          )),
          localOnly: !productionMailMode(),
          setupPending: false,
        };
      }
      if (action === "disconnect") {
        const connection = await store().getConnection(
          owner,
          "campaigns",
          deps.now(),
        );
        if (connection)
          await deps.revoke(await deps.decrypt(connection.encrypted, owner));
        await store().deleteConnection(owner, "campaigns");
        await store().deleteApprovals(owner);
        await store().deletePending(owner);
        return { connected: false };
      }
      if (action === "list")
        return { campaigns: await deps.list(await access(owner)) };
      if (action === "prepare") {
        if (typeof body["key"] !== "string")
          throw new CampaignError("Seleccione una campaña.");
        const snapshot = await deps.details(await access(owner), body["key"]);
        const previous = await deps.journal.get(snapshot.key);
        let blocked = "";
        if (previous)
          blocked =
            "Esta campaña ya tiene un intento de envío. Consulte su estado en Zoho; el agente no la repetirá.";
        else {
          try {
            assertReady(snapshot);
          } catch (error) {
            if (error instanceof CampaignError) blocked = error.message;
            else throw error;
          }
        }
        let approval = "";
        if (!blocked) {
          approval = crypto.randomUUID();
          await store().putApproval(approval, {
            owner,
            snapshot,
            expires: deps.now() + 10 * 60 * 1000,
          });
        }
        return {
          snapshot,
          blocked,
          approval,
          attempt: safeAttempt(previous, owner),
        };
      }
      if (action === "send") {
        if (typeof body["approval"] !== "string" || body["authorized"] !== true)
          throw new CampaignError(
            "Revise la campaña y autorice este envío desde el Manager.",
          );
        // DELETE RETURNING en producción consume la aprobación atómicamente antes de acceder a Zoho.
        const value = await store().takeApproval(
          body["approval"],
          owner,
          deps.now(),
        );
        if (!value)
          throw new CampaignError(
            "Revise la campaña y autorice este envío desde el Manager.",
          );
        const token = await access(owner);
        const current = await deps.details(token, value.snapshot.key);
        assertReady(current);
        if (
          (await snapshotFingerprint(current)) !==
          (await snapshotFingerprint(value.snapshot))
        )
          throw new CampaignError(
            "La campaña cambió. Actualice la revisión antes de autorizarla.",
          );
        const attempt: Attempt = {
          owner,
          campaignKey: current.key,
          name: current.name,
          count: current.count,
          startedAt: new Date(deps.now()).toISOString(),
          state: "sending",
        };
        if (!(await deps.journal.claim(attempt)))
          throw new CampaignError(
            "Ya existe un intento para esta campaña. No se repetirá el envío.",
          );
        try {
          const providerStatus = await deps.send(token, current.key);
          const result: Attempt = {
            ...attempt,
            state: "accepted",
            providerStatus,
          };
          await deps.journal.finish(result);
          return {
            attempt: result,
            message:
              "Zoho aceptó el envío. La entrega a cada destinatario se consulta en sus informes.",
          };
        } catch (error) {
          if (error instanceof CampaignRejection) {
            const result: Attempt = {
              ...attempt,
              state: "rejected",
              providerStatus: error.code,
            };
            await deps.journal.finish(result);
            return {
              attempt: result,
              message: `${error.message} Zoho rechazó esta solicitud; no se inició el envío. Complete el lanzamiento en Zoho Campaigns.`,
            };
          }
          // Incluso un timeout puede ocurrir DESPUÉS de que Zoho haya aceptado el envío.
          // Nunca reintentar automáticamente ni declarar fallo definitivo/entrega.
          const result: Attempt = { ...attempt, state: "unknown" };
          await deps.journal.finish(result);
          return {
            attempt: result,
            message:
              "Resultado sin confirmar. Consulte Zoho Campaigns; el agente no repetirá este envío.",
          };
        }
      }
      throw new CampaignError("Acción del agente no disponible.");
    },
  };
}
const localJournal = fileJournal();
export const campaignAgent = createCampaignAgent({
  list: recentCampaigns,
  details: campaignDetails,
  send: dispatchCampaign,
  encrypt: encryptToken,
  decrypt: decryptToken,
  refresh: refreshAccessToken,
  revoke: revokeRefreshToken,
  store: mailRuntime,
  journal: {
    get: (key) =>
      productionMailMode()
        ? mailRuntime().journal.get(key)
        : localJournal.get(key),
    claim: (value) =>
      productionMailMode()
        ? mailRuntime().journal.claim(value)
        : localJournal.claim(value),
    finish: (value) =>
      productionMailMode()
        ? mailRuntime().journal.finish(value)
        : localJournal.finish(value),
  },
  now: Date.now,
});
