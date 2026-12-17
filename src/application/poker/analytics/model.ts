export type RateValue = string | null;
export type Rates = {
  vpip_n: RateValue;
  vpip_d: RateValue;
  pfr_n: RateValue;
  pfr_d: RateValue;
  three_bet_n: RateValue;
  three_bet_d: RateValue;
};
export type BlindResult = { blind: string; net: string };
export type CurvePoint = {
  label: string;
  hands: number;
  actual: string;
  adjusted: string;
  showdown: string;
  nonshowdown: string;
  unclassified: string;
};
export type AnalyticalOverview = {
  totals: Rates & {
    observed: number;
    undated: number;
    complete: number;
    partial: number;
    core_ready: number;
    advanced_ready: number;
    pending: number;
    failed: number;
    wtsd_n: RateValue;
    wtsd_d: RateValue;
    wsd_n: RateValue;
    wsd_d: RateValue;
  };
  financial: {
    observed: number;
    reconciled: number;
    unreconciled: number;
    core_pending: number;
    core_failed: number;
    bb_count: number;
    undated_net: number;
    adjusted: number;
    dated_adjusted: number;
    net: RateValue;
    showdown: RateValue;
    nonshowdown: RateValue;
    unclassified: RateValue;
  };
  unit: string | null;
  units: string[];
  bb_stakes: BlindResult[];
  positions: (Rates & {
    pos: string;
    hands: number;
    net: RateValue;
    reconciled: number;
    bb_count: number;
    bb_stakes: BlindResult[];
  })[];
  sessions: (Pick<Rates, "vpip_n" | "vpip_d" | "pfr_n" | "pfr_d"> & {
    id: string;
    label: string | null;
    last_hand: string | null;
    hands: number;
    reconciled: number;
    net: RateValue;
  })[];
  wins: { hand_id: string; net: string }[];
  losses: { hand_id: string; net: string }[];
  series: CurvePoint[];
  default_cash: boolean;
  recovery_batch: string | null;
  excluded_incomplete: number;
  by_file: {
    batch_id: string | null;
    label: string | null;
    hands: number;
    net: string;
    ord: number;
  }[];
  plotted: number;
  plotted_adjusted: number;
  plotted_showdown: boolean;
  plotted_nonshowdown: boolean;
  plotted_unclassified: boolean;
  source_ordered: boolean;
  issues: number;
};
