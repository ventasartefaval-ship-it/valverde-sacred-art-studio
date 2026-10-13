import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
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
import { decryptToken, encryptToken, refreshAccessToken, revokeRefreshToken } from "./zoho.server";

interface Attempt {
  owner: string;
  campaignKey: string;
  name: string;
  count: number;
  startedAt: string;
  state: "sending" | "accepted" | "unknown" | "rejected";
  providerStatus?: string;
}
interface Journal {
  get(key: string): Promise<Attempt | null>;
  claim(attempt: Attempt): Promise<boolean>;
  finish(attempt: Attempt): Promise<void>;
}
type Encrypted = Awaited<ReturnType<typeof encryptToken>>;
interface AgentDependencies {
  list(token: string): Promise<CampaignSummary[]>;
  details(token: string, key: string): Promise<CampaignSnapshot>;
  send(token: string, key: string): Promise<string>;
  encrypt(token: string, owner: string): Promise<Encrypted>;
  decrypt(token: Encrypted, owner: string): Promise<string>;
  refresh(token: string): Promise<string>;
  revoke(token: string): Promise<void>;
  journal: Journal;
  now(): number;
}
export function snapshotFingerprint(c: CampaignSnapshot) {
  return createHash("sha256").update(JSON.stringify(c)).digest("hex");
}
// El directorio termina en .local, ya excluido por .gitignore. No contiene tokens.
// wx reclama la campaña antes del POST y conserva el bloqueo incluso tras un reinicio.
export function fileJournal(
  directory = join(process.cwd(), ".commercial-campaigns.local"),
): Journal {
  const file = (key: string) =>
    join(directory, `${createHash("sha256").update(key).digest("hex")}.json`);
  return {
    async get(key) {
      try {
        return JSON.parse(await readFile(file(key), "utf8")) as Attempt;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error; // Registro corrupto: nunca tratarlo como permiso para repetir un envío.
      }
    },
    async claim(attempt) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      let handle;
      try {
        handle = await open(file(attempt.campaignKey), "wx", 0o600);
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
      const target = file(attempt.campaignKey);
      const temp = `${target}.${crypto.randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(attempt), { mode: 0o600, flag: "wx" });
      await rename(temp, target);
    },
  };
}
export function createCampaignAgent(deps: AgentDependencies) {
  const connections = new Map<string, { encrypted: Encrypted; expires: number }>();
  const approvals = new Map<
    string,
    { owner: string; snapshot: CampaignSnapshot; expires: number }
  >();
  function connected(owner: string) {
    const connection = connections.get(owner);
    if (connection && connection.expires <= deps.now()) connections.delete(owner);
    return connections.has(owner);
  }
  async function access(owner: string) {
    if (!connected(owner))
      throw new CampaignError("Conecte Zoho Campaigns para activar el agente de envío.");
    const connection = connections.get(owner)!;
    return deps.refresh(await deps.decrypt(connection.encrypted, owner));
  }
  const safeAttempt = (value: Attempt | null, owner: string) =>
    value?.owner === owner ? value : null;
  return {
    async connect(owner: string, tokens: { accessToken: string; refreshToken: string }) {
      await deps.list(tokens.accessToken); // Verifica acceso real a Campaigns antes de conectar.
      connections.set(owner, {
        encrypted: await deps.encrypt(tokens.refreshToken, owner),
        expires: deps.now() + 60 * 60 * 1000,
      });
    },
    async handle(owner: string, action: string, body: Record<string, unknown> = {}) {
      for (const [id, value] of approvals) if (value.expires <= deps.now()) approvals.delete(id);
      if (action === "status") return { connected: connected(owner), localOnly: true };
      if (action === "disconnect") {
        const connection = connections.get(owner);
        if (connection) await deps.revoke(await deps.decrypt(connection.encrypted, owner));
        connections.delete(owner);
        for (const [id, value] of approvals) if (value.owner === owner) approvals.delete(id);
        return { connected: false };
      }
      if (action === "list") return { campaigns: await deps.list(await access(owner)) };
      if (action === "prepare") {
        if (typeof body["key"] !== "string") throw new CampaignError("Seleccione una campaña.");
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
          for (const [id, value] of approvals) if (value.owner === owner) approvals.delete(id);
          if (approvals.size >= 100) throw new CampaignError("Demasiadas revisiones pendientes.");
          approval = crypto.randomUUID();
          approvals.set(approval, { owner, snapshot, expires: deps.now() + 10 * 60 * 1000 });
        }
        return { snapshot, blocked, approval, attempt: safeAttempt(previous, owner) };
      }
      if (action === "send") {
        const value =
          typeof body["approval"] === "string" ? approvals.get(body["approval"]) : undefined;
        if (!value || value.owner !== owner || body["authorized"] !== true)
          throw new CampaignError("Revise la campaña y autorice este envío desde el Manager.");
        approvals.delete(String(body["approval"])); // Antes de cualquier await: autorización de un uso.
        const token = await access(owner);
        const current = await deps.details(token, value.snapshot.key);
        assertReady(current);
        if (snapshotFingerprint(current) !== snapshotFingerprint(value.snapshot))
          throw new CampaignError("La campaña cambió. Actualice la revisión antes de autorizarla.");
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
          const result: Attempt = { ...attempt, state: "accepted", providerStatus };
          await deps.journal.finish(result);
          return {
            attempt: result,
            message:
              "Zoho aceptó el envío. La entrega a cada destinatario se consulta en sus informes.",
          };
        } catch (error) {
          if (error instanceof CampaignRejection) {
            const result: Attempt = { ...attempt, state: "rejected", providerStatus: error.code };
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
export const campaignAgent = createCampaignAgent({
  list: recentCampaigns,
  details: campaignDetails,
  send: dispatchCampaign,
  encrypt: encryptToken,
  decrypt: decryptToken,
  refresh: refreshAccessToken,
  revoke: revokeRefreshToken,
  journal: fileJournal(),
  now: Date.now,
});
