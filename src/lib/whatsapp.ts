/**
 * Preparación para WhatsApp (punto 29).
 *
 * Por ahora el CRM solo abre el chat directo con el enlace wa.me. Aquí queda
 * centralizada la construcción de enlaces y las plantillas de mensajes para que
 * más adelante se pueda conectar un proveedor de WhatsApp Business sin tocar la
 * interfaz: bastará con implementar `sendWhatsAppMessage` contra la API real.
 */

import type { Client, Project } from "./types";

export type WhatsAppTemplateId =
  | "seguimiento"
  | "cotizacion-enviada"
  | "recordatorio-pago"
  | "avance-obra"
  | "obra-lista";

export interface WhatsAppTemplate {
  id: WhatsAppTemplateId;
  label: string;
  build: (ctx: { client: Client; project?: Project }) => string;
}

export const WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: "seguimiento",
    label: "Seguimiento comercial",
    build: ({ client }) =>
      `Buenos días ${client.name}, le saludamos del taller Valverde Sacrum. ¿Podemos conversar sobre ${client.interest}?`,
  },
  {
    id: "cotizacion-enviada",
    label: "Cotización enviada",
    build: ({ client }) =>
      `${client.name}, le enviamos la cotización de su obra. Quedamos atentos a sus comentarios.`,
  },
  {
    id: "recordatorio-pago",
    label: "Recordatorio de pago",
    build: ({ client, project }) =>
      `${client.name}, le recordamos con aprecio el saldo pendiente de la obra ${project?.name ?? ""}.`,
  },
  {
    id: "avance-obra",
    label: "Avance de obra",
    build: ({ client, project }) =>
      `${client.name}, compartimos el avance de ${project?.name ?? "su obra"}.`,
  },
  {
    id: "obra-lista",
    label: "Obra lista para entrega",
    build: ({ client, project }) =>
      `${client.name}, la obra ${project?.name ?? ""} está lista para su entrega. Coordinamos la fecha.`,
  },
];

export function normalizePhone(phone: string) {
  return phone.replace(/[^\d]/g, "");
}

/** Enlace de contacto directo (única función activa hoy). */
export function whatsAppLink(phone: string, message?: string) {
  const base = `https://wa.me/${normalizePhone(phone)}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export interface WhatsAppOutbox {
  clientId: string;
  projectId?: string | undefined;
  template: WhatsAppTemplateId;
  message: string;
  createdAt: string;
}

/**
 * Punto de integración futuro. Hoy no envía nada: solo devuelve el enlace de
 * contacto directo para que la interfaz lo abra manualmente.
 */
export function prepareWhatsAppMessage(
  template: WhatsAppTemplate,
  ctx: { client: Client; project?: Project },
): { outbox: WhatsAppOutbox; link: string } {
  const message = template.build(ctx);
  return {
    outbox: {
      clientId: ctx.client.id,
      projectId: ctx.project?.id,
      template: template.id,
      message,
      createdAt: new Date().toISOString(),
    },
    link: whatsAppLink(ctx.client.whatsapp || ctx.client.phone, message),
  };
}
