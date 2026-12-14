/**
 * F2: the four printed documents and the test page, as slips.
 *
 * Every word comes through `t`, so the source stays free of Turkish; every
 * value is the record's own, already formatted for a person.
 */
import type { TFunction } from "i18next";
import type { Elevator, Fault, MaintenanceVisit } from "@/api/queries";
import type { FieldCollection } from "@/api/ledger-queries";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type { Slip, SlipBlock } from "@/lib/slip";

interface Common {
  t: TFunction;
  companyName: string;
}

function header({ companyName }: Common, title: string): SlipBlock[] {
  return [{ kind: "title", text: companyName || "ShiftLush" }, { kind: "heading", text: title }, { kind: "rule" }];
}

function collected(t: TFunction, collections: FieldCollection[]): SlipBlock[] {
  const live = collections.filter((one) => !one.cancelled_at);
  if (live.length === 0) return [];
  return [
    { kind: "rule" },
    ...live.map((one): SlipBlock => ({
      kind: "pair",
      label: `${t("slip.collected")} (${t(`ledger.method.${one.method}`)})`,
      value: formatMoney(one.amount, one.currency),
    })),
  ];
}

function link(t: TFunction, url: string | null): SlipBlock[] {
  return url ? [{ kind: "rule" }, { kind: "qr", data: url, caption: t("slip.documentLink") }] : [];
}

function lines(label: string, value: string | null | undefined): SlipBlock[] {
  return value?.trim() ? [{ kind: "heading", text: label }, { kind: "text", text: value.trim() }] : [];
}

export function visitSlip(
  common: Common,
  visit: MaintenanceVisit,
  collections: FieldCollection[],
  documentUrl: string | null,
): Slip {
  const { t } = common;
  const attention = visit.items.filter((item) => item.result === "attention_needed");
  return {
    name: t("slip.visitName", { date: visit.visit_date }),
    blocks: [
      ...header(common, t("slip.visitTitle")),
      { kind: "pair", label: t("slip.date"), value: formatDate(visit.visit_date) },
      { kind: "text", text: visit.customer_name },
      { kind: "text", text: visit.elevator_name },
      { kind: "pair", label: t("slip.technician"), value: visit.technician_name || "-" },
      { kind: "pair", label: t("slip.checked"), value: String(visit.items.length) },
      { kind: "pair", label: t("slip.attention"), value: String(attention.length) },
      ...attention.map((item): SlipBlock => ({ kind: "small", text: `! ${item.label ?? ""}` })),
      ...lines(t("slip.notes"), visit.work_notes),
      ...lines(t("slip.parts"), visit.parts_replaced),
      { kind: "pair", label: t("slip.signature"), value: t(`visit.signatureState.${visit.signature_state}`) },
      ...(visit.signer_name ? [{ kind: "small", text: visit.signer_name } as SlipBlock] : []),
      ...collected(t, collections),
      ...link(t, documentUrl),
    ],
  };
}

export function faultSlip(
  common: Common,
  fault: Fault,
  collections: FieldCollection[],
  documentUrl: string | null,
): Slip {
  const { t } = common;
  const amounts: SlipBlock[] = [];
  if (fault.labour_amount) amounts.push({ kind: "pair", label: t("slip.labour"), value: formatMoney(fault.labour_amount) });
  if (fault.parts_amount) amounts.push({ kind: "pair", label: t("slip.partsAmount"), value: formatMoney(fault.parts_amount) });
  return {
    name: t("slip.faultName", { reference: fault.reference }),
    blocks: [
      ...header(common, t("slip.faultTitle")),
      { kind: "pair", label: t("slip.reference"), value: fault.reference },
      { kind: "text", text: fault.customer_name },
      { kind: "text", text: `${fault.building_name} / ${fault.elevator_name}` },
      { kind: "pair", label: t("slip.technician"), value: fault.technician_name || "-" },
      { kind: "pair", label: t("slip.reported"), value: formatDateTime(fault.reported_at) },
      ...(fault.on_site_at ? [{ kind: "pair", label: t("slip.onSite"), value: formatDateTime(fault.on_site_at) } as SlipBlock] : []),
      ...(fault.resolved_at ? [{ kind: "pair", label: t("slip.resolved"), value: formatDateTime(fault.resolved_at) } as SlipBlock] : []),
      ...lines(t("slip.reportedProblem"), fault.description),
      ...lines(t("slip.workDone"), fault.resolution_notes),
      ...lines(t("slip.parts"), fault.parts_used),
      ...amounts,
      ...collected(t, collections),
      ...link(t, documentUrl),
    ],
  };
}

export function receiptSlip(common: Common, collection: FieldCollection): Slip {
  const { t } = common;
  return {
    name: t("slip.receiptName", { number: collection.number }),
    blocks: [
      ...header(common, t("slip.receiptTitle")),
      { kind: "pair", label: t("slip.number"), value: collection.number },
      { kind: "pair", label: t("slip.date"), value: formatDate(collection.date) },
      { kind: "text", text: collection.customer_name },
      { kind: "rule" },
      { kind: "title", text: formatMoney(collection.amount, collection.currency) },
      { kind: "pair", label: t("slip.method"), value: t(`ledger.method.${collection.method}`) },
      ...(collection.note ? [{ kind: "small", text: collection.note } as SlipBlock] : []),
      { kind: "pair", label: t("slip.collectedBy"), value: collection.collected_by_name },
      ...(collection.cancelled_at ? [{ kind: "heading", text: t("slip.cancelled") } as SlipBlock] : []),
    ],
  };
}

export function qrLabelSlip(common: Common, elevator: Elevator, faultPageUrl: string): Slip {
  const { t } = common;
  return {
    name: t("slip.labelName", { name: elevator.name }),
    blocks: [
      { kind: "title", text: common.companyName || "ShiftLush" },
      { kind: "heading", text: elevator.name || elevator.registration_number },
      { kind: "small", text: elevator.building_name },
      { kind: "qr", data: faultPageUrl, caption: t("slip.labelCaption") },
      { kind: "small", text: elevator.registration_number },
    ],
  };
}

export function testSlip(common: Common, url: string): Slip {
  const { t } = common;
  return {
    name: t("slip.testName"),
    blocks: [
      ...header(common, t("slip.testTitle")),
      { kind: "text", text: t("slip.testLetters") },
      { kind: "pair", label: t("slip.testLeft"), value: t("slip.testRight") },
      { kind: "qr", data: url, caption: t("slip.testQr") },
    ],
  };
}
