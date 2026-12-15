import "server-only";
import { decryptSecret } from "../crypto";
import { C, db, nowIso, writeAll } from "../firebase/admin";
import { graphGet, graphGetAll } from "./graph";

type FieldData = { name: string; values: string[] };

type MetaLead = {
  id: string;
  created_time: string;
  field_data: FieldData[];
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id?: string;
};

export type MetaPageDoc = {
  name: string;
  connection_id: string;
  client_id: string | null;
  page_token_encrypted: string;
  subscribed: boolean;
  last_error: string | null;
  created_at: string;
};

export type Lead = {
  page_id: string;
  client_id: string | null;
  form_id: string | null;
  ad_id: string | null;
  adset_id: string | null;
  campaign_id: string | null;
  ad_name: string | null;
  campaign_name: string | null;
  created_time: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  field_data: FieldData[];
  received_at: string;
};

const LEAD_FIELDS = "id,created_time,field_data,ad_id,ad_name,adset_id,campaign_id,campaign_name,form_id";

function field(data: FieldData[], ...names: string[]): string | null {
  for (const n of names) {
    const hit = data.find((f) => f.name.toLowerCase() === n);
    if (hit?.values?.[0]) return hit.values[0];
  }
  return null;
}

function toDoc(lead: MetaLead, pageId: string, clientId: string | null): Lead {
  const fd = lead.field_data ?? [];
  const first = field(fd, "first_name");
  const last = field(fd, "last_name");
  return {
    page_id: pageId,
    client_id: clientId,
    form_id: lead.form_id ?? null,
    ad_id: lead.ad_id ?? null,
    ad_name: lead.ad_name ?? null,
    adset_id: lead.adset_id ?? null,
    campaign_id: lead.campaign_id ?? null,
    campaign_name: lead.campaign_name ?? null,
    // Meta sends "+0000" offsets; normalise to ISO-8601 UTC so string ranges sort correctly.
    created_time: new Date(lead.created_time.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")).toISOString(),
    full_name: field(fd, "full_name", "name") ?? ([first, last].filter(Boolean).join(" ") || null),
    phone: field(fd, "phone_number", "phone", "mobile_number", "whatsapp_number"),
    email: field(fd, "email", "work_email"),
    field_data: fd,
    received_at: nowIso(),
  };
}

async function pageContext(pageId: string) {
  const snap = await db().collection(C.pages).doc(pageId).get();
  if (!snap.exists) return null;
  const p = snap.data() as MetaPageDoc;
  return { token: decryptSecret(p.page_token_encrypted), clientId: p.client_id };
}

/** Called for every leadgen webhook event. */
export async function fetchAndStoreLead(leadgenId: string, pageId: string) {
  const ctx = await pageContext(pageId);
  if (!ctx) throw new Error(`Lead ${leadgenId} arrived for untracked page ${pageId}`);
  const lead = await graphGet<MetaLead>(leadgenId, ctx.token, { fields: LEAD_FIELDS });
  await db().collection(C.leads).doc(lead.id).set(toDoc(lead, pageId, ctx.clientId));
}

/** Safety net (and the main path when webhooks can't reach this PC): re-reads recent leads from every form. */
export async function reconcilePageLeads(pageId: string, sinceUnix: number) {
  const ctx = await pageContext(pageId);
  if (!ctx) return 0;
  const forms = await graphGetAll<{ id: string }>(`${pageId}/leadgen_forms`, ctx.token, { fields: "id", limit: 100 });
  const col = db().collection(C.leads);
  let added = 0;
  for (const form of forms) {
    const leads = await graphGetAll<MetaLead>(`${form.id}/leads`, ctx.token, {
      fields: LEAD_FIELDS,
      filtering: [{ field: "time_created", operator: "GREATER_THAN", value: sinceUnix }],
      limit: 500,
    });
    if (!leads.length) continue;
    // Only write leads we don't have yet.
    const existing = await db().getAll(...leads.map((l) => col.doc(l.id)), { fieldMask: [] });
    const known = new Set(existing.filter((s) => s.exists).map((s) => s.id));
    const fresh = leads.filter((l) => !known.has(l.id));
    await writeAll(fresh.map((l) => ({ ref: col.doc(l.id), data: toDoc({ ...l, form_id: l.form_id ?? form.id }, pageId, ctx.clientId) })));
    added += fresh.length;
  }
  return added;
}
