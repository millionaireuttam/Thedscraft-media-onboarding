// Picks Meta's own numbers out of an insights row. No arithmetic on spend/leads/CPL.

type ActionValue = { action_type: string; value: string };

export type InsightsRow = {
  date_start: string;
  date_stop: string;
  account_id?: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  spend?: string;
  actions?: ActionValue[];
  cost_per_action_type?: ActionValue[];
};

// "lead" is Meta's combined Leads metric (form leads + website/pixel leads), the
// same one Ads Manager shows in its Leads column. The fallbacks only apply when
// an account reports the parts without the combined value.
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"] as const;

function pick(list: ActionValue[] | undefined, type: string): number | null {
  const hit = list?.find((a) => a.action_type === type);
  return hit ? Number(hit.value) : null;
}

export function extractMetrics(row: InsightsRow) {
  const spend = row.spend != null ? Number(row.spend) : null;
  for (const type of LEAD_TYPES) {
    const leads = pick(row.actions, type);
    if (leads != null) return { spend, leads, cpl: pick(row.cost_per_action_type, type), leadActionType: type };
  }
  return { spend, leads: 0, cpl: null, leadActionType: null };
}

export const INSIGHTS_FIELDS = [
  "account_id",
  "campaign_id",
  "campaign_name",
  "adset_id",
  "adset_name",
  "ad_id",
  "ad_name",
  "spend",
  "actions",
  "cost_per_action_type",
].join(",");
