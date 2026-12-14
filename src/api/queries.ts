/**
 * Query keys and the requests behind them.
 *
 * Keys live in one place because invalidation depends on them agreeing. A key
 * spelled inline at a call site cannot be invalidated from anywhere else, and
 * the failure is silent: the mutation succeeds, the list keeps showing the old
 * row, and nobody can reproduce it because a reload fixes it.
 *
 * Every list here returns the server's own paging envelope rather than a bare
 * array. The screen needs the total to render the result count and to size the
 * pager, and a client that counts the rows it received gets that wrong on every
 * page but the last.
 */
import { queryOptions } from "@tanstack/react-query";
import { api, requestFile } from "@/api/client";
import { checkInQuietly } from "@/lib/check-in";
// Router endpoints carry a trailing slash and the auth endpoints do not — that
// is what the contract declares, and it is not cosmetic. Django's APPEND_SLASH
// answers a slashless POST with a 301, and a browser turns a redirected POST
// into a GET: the write silently becomes a read and the body is dropped.
// `scripts/check-api-paths.mjs` checks every literal here against the contract.
import type { components, operations } from "@/api/generated";

type Schemas = components["schemas"];

/**
 * The server's paging envelope, and the reason it is written out rather than
 * inferred: the contract described DRF's default `{count, next, previous}` for
 * months while the server sent this. See SL-27.
 */
export interface Paginated<T> {
  results: T[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
}

export type Customer = Schemas["CustomerRead"];
export type CustomerContact = Schemas["CustomerContactRead"];

/**
 * Anything a list endpoint accepts as a query string.
 *
 * Loose on purpose: every resource adds its own filters (`status`, `customer`,
 * `role`) and enumerating them here would mean editing this file for each one,
 * which is exactly the friction that makes people inline a key instead.
 */
export type ListParams = Record<string, string | number | boolean | null | undefined>;

/**
 * The most rows one list request will ever return, mirrored from
 * `core/pagination.py`.
 *
 * Its comment there calls the ceiling non-negotiable, and it is: without it a
 * client asking for ten thousand rows turns one request into an outage. It is
 * repeated here because it is also the limit on what a screen can *enumerate* —
 * anything a bulk action wants to act on by id has to fit in one page, or the
 * client is assembling a set it was deliberately never handed.
 */
export const MAX_PAGE_SIZE = 100;

/**
 * Keys are hierarchical so a broad invalidation reaches the narrow ones:
 * invalidating `customers.all` clears every list *and* every detail, which is
 * what you want after a delete.
 */
export const keys = {
  customers: {
    all: ["customers"] as const,
    list: (params: ListParams) => ["customers", "list", params] as const,
    detail: (id: string) => ["customers", "detail", id] as const,
  },
} as const;

export function customerListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: keys.customers.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Customer>>("/customers/", { query: params, signal }),
    // The previous page stays on screen while the next one loads, so paging
    // does not blank the table and jump the scroll position.
    placeholderData: (previous) => previous,
  });
}

export function customerQuery(id: string) {
  return queryOptions({
    queryKey: keys.customers.detail(id),
    queryFn: ({ signal }) => api.get<Customer>(`/customers/${id}/`, { signal }),
  });
}

/**
 * The contact a screen should show when it has room for one.
 *
 * The API returns every contact; picking here rather than in each screen means
 * the list and the detail page cannot disagree about who the primary is.
 */
export function primaryContact(customer: Pick<Customer, "contacts">): CustomerContact | null {
  const contacts = customer.contacts ?? [];
  return contacts.find((contact) => contact.is_primary) ?? contacts[0] ?? null;
}

export type Building = Schemas["BuildingRead"];
export type Contract = Schemas["ContractRead"];

/**
 * The buildings and contracts hanging off one customer.
 *
 * Defined here rather than on the customer detail screen because the customer
 * page is not their owner — the building and contract screens will use the same
 * keys, and two spellings of the same key means an edit on one page leaves the
 * other showing a stale row.
 */
export const relatedKeys = {
  buildings: {
    all: ["buildings"] as const,
    list: (params: ListParams) => ["buildings", "list", params] as const,
  },
  contracts: {
    all: ["contracts"] as const,
    list: (params: ListParams) => ["contracts", "list", params] as const,
  },
} as const;

export function buildingListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: relatedKeys.buildings.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Building>>("/buildings/", { query: params, signal }),
    // Same reason as every other list here: the page number is part of the key,
    // so paging is a cache miss, and without this the rows are replaced by a
    // skeleton for the length of a round trip. These two were the only lists
    // missing it, which is why paging buildings and contracts flickered and
    // paging elevators and customers did not.
    placeholderData: (previous) => previous,
  });
}

export function contractListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: relatedKeys.contracts.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Contract>>("/contracts/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export type ElevatorRow = Schemas["ElevatorList"];
export type Elevator = Schemas["ElevatorDetail"];
export type ElevatorByQr = Schemas["ElevatorByQr"];
export type AuditEntry = Schemas["AuditLog"];
export type Attachment = Schemas["Attachment"];

export const elevatorKeys = {
  all: ["elevators"] as const,
  list: (params: ListParams) => ["elevators", "list", params] as const,
  detail: (id: string) => ["elevators", "detail", id] as const,
  history: (id: string) => ["elevators", "history", id] as const,
  attachments: (id: string) => ["elevators", "attachments", id] as const,
  byQr: (token: string) => ["elevators", "by-qr", token] as const,
} as const;

export function elevatorListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: elevatorKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<ElevatorRow>>("/elevators/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function elevatorQuery(id: string) {
  return queryOptions({
    queryKey: elevatorKeys.detail(id),
    queryFn: ({ signal }) => api.get<Elevator>(`/elevators/${id}/`, { signal }),
  });
}

/**
 * The elevator behind a scanned label.
 *
 * Seven values, not thirty-one. This is the first thing that comes back after a
 * scan, on a phone, on whatever signal a machine room has — so it is deliberately
 * small enough to name the lift before the full record has finished arriving.
 *
 * A token belonging to another firm answers 404, not 403 (spec 11.2). That is a
 * decision the server makes on purpose — a 403 would confirm the sticker is real
 * and let someone map a competitor's estate by trying tokens — and it means the
 * client cannot tell "no such label" from "not your label". Neither can the
 * screen, so it says both.
 */
export function elevatorByQrQuery(token: string) {
  return queryOptions({
    queryKey: elevatorKeys.byQr(token),
    queryFn: ({ signal }) => api.get<ElevatorByQr>(`/elevators/by-qr/${token}/`, { signal }),
    /**
     * The route's loader has already awaited this exact request before the
     * screen mounts, so the default on-mount retry would be a second call for
     * an answer that arrived microseconds ago. Worse than wasteful: while that
     * duplicate is in flight the observer reports `pending` rather than the
     * error it is holding, and the screen shows a spinner instead of the reason
     * the label did not resolve.
     *
     * Nothing goes stale by this. Navigating here again re-runs the loader,
     * which refetches an errored query — so a technician who walks into signal
     * and rescans the same sticker gets a fresh answer, not the cached refusal.
     */
    retryOnMount: false,
  });
}

/**
 * What happened to this elevator, from the audit trail.
 *
 * There is no history endpoint on the elevator itself, and there should not be:
 * the trail is one table with one shape, and a per-resource view of it would be
 * a second thing to keep in step. Only owners and admins may read it, so the
 * screen asks for it conditionally rather than swallowing a 403 on every visit.
 */
export function elevatorHistoryQuery(id: string) {
  return queryOptions({
    queryKey: elevatorKeys.history(id),
    queryFn: ({ signal }) =>
      api.get<Paginated<AuditEntry>>("/audit-logs/", {
        query: { table_name: "elevator", record_id: id, page_size: 20 },
        signal,
      }),
  });
}

export const auditLogKeys = {
  all: ["audit-logs"] as const,
  list: (params: ListParams) => ["audit-logs", "list", params] as const,
} as const;

/**
 * The whole trail, narrowed by whatever the URL is asking for.
 *
 * Readable by owners and admins alone (spec 6.2), so every caller gates the
 * request on the role rather than issuing it and swallowing a 403 — the same
 * arrangement `elevatorHistoryQuery` above is under, and for the same reason.
 *
 * `placeholderData` keeps the rows on screen while the next page is fetched.
 * A trail is read by someone comparing one page against the next, and blanking
 * the table on every step makes that harder than it needs to be.
 */
export function auditLogListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: auditLogKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<AuditEntry>>("/audit-logs/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function elevatorAttachmentsQuery(id: string) {
  return queryOptions({
    queryKey: elevatorKeys.attachments(id),
    queryFn: ({ signal }) =>
      api.get<Paginated<Attachment>>("/attachments/", {
        query: { object_type: "elevator", object_id: id, page_size: 50 },
        signal,
      }),
  });
}

export type CustomerWrite = Schemas["CustomerWriteRequest"];

/**
 * Creating and updating a customer.
 *
 * The create carries an Idempotency-Key. The server stores the response against
 * it for a day and replays it, so a retry after a dropped connection returns
 * the record that was already made rather than making a second one.
 */
export function createCustomer(body: CustomerWrite, idempotencyKey: string) {
  return api.post<Customer>("/customers/", body, { idempotencyKey });
}

export function updateCustomer(id: string, body: Partial<CustomerWrite>) {
  // PATCH, not PUT: the API does not route a full replace, because it means the
  // client must send every field it does not want cleared — and the day the
  // model grows a column, old clients start wiping it.
  return api.patch<Customer>(`/customers/${id}/`, body);
}

export type CustomerContactWrite = Schemas["CustomerContactWriteRequest"];

/**
 * Adding a contact to a customer.
 *
 * The customer travels in the body, because that is the only create the server
 * routes. This posted to `/customers/{id}/contacts/` until SL-67, and the
 * contract still declares such a path — but the backend never registered one:
 * `apps/customers/api/v1/urls.py` registers `customers` and `customer-contacts`
 * and nothing else, so every create answered 404.
 *
 * The phantom path is still in `openapi/v1.yaml`, which is why the path linter
 * never objected — it validates calls against that file. The file is
 * checksummed against the backend and can only be corrected by `make sync-spec`
 * in shiftlush-api, so removing it is that repo's task, not a local edit.
 */
export function createCustomerContact(
  customerId: string,
  body: Omit<CustomerContactWrite, "customer">,
  idempotencyKey: string,
) {
  return api.post<CustomerContact>(
    "/customer-contacts/",
    { ...body, customer: customerId },
    { idempotencyKey },
  );
}

export function updateCustomerContact(id: string, body: Partial<CustomerContactWrite>) {
  // An existing contact is addressed by its own id; the customer it belongs to
  // does not change.
  return api.patch<CustomerContact>(`/customer-contacts/${id}/`, body);
}

/**
 * Soft delete, like every delete here: the server marks the row and keeps it,
 * so a contact who signed something last year does not disappear from the
 * record along with the reason anyone can explain it.
 */
export function deleteCustomerContact(id: string) {
  return api.delete<void>(`/customer-contacts/${id}/`);
}

export type CustomerAddress = Schemas["CustomerAddressRead"];
export type CustomerAddressWrite = Schemas["CustomerAddressWriteRequest"];

/**
 * Adding a saved address to a customer. Like a contact, the customer travels in
 * the body. Cache invalidation is the caller's job (as with the contact
 * mutations): refresh the customer detail and list queries after it resolves.
 */
export function createCustomerAddress(
  customerId: string,
  body: Omit<CustomerAddressWrite, "customer">,
  idempotencyKey?: string,
) {
  return api.post<CustomerAddress>(
    "/customer-addresses/",
    { ...body, customer: customerId },
    { idempotencyKey },
  );
}

export function updateCustomerAddress(id: string, body: Partial<CustomerAddressWrite>) {
  return api.patch<CustomerAddress>(`/customer-addresses/${id}/`, body);
}

/** Soft delete, like every delete here. */
export function deleteCustomerAddress(id: string) {
  return api.delete<void>(`/customer-addresses/${id}/`);
}

// --------------------------------------------------------------------------
// Public authentication flows
//
// None of these carry a token: the caller has no session yet, which is the
// point of every one of them.
// --------------------------------------------------------------------------

export type TokenResponse = Schemas["TokenResponse"];
export type InvitationPreview = Schemas["InvitationPreview"];

export function registerCompany(body: Schemas["RegisterRequest"], idempotencyKey: string) {
  return api.post<TokenResponse>("/auth/register", body, { anonymous: true, idempotencyKey });
}

export function requestPasswordReset(email: string) {
  return api.post<void>("/auth/password-reset", { email }, { anonymous: true });
}

export function confirmPasswordReset(token: string, password: string) {
  return api.post<void>("/auth/password-reset/confirm", { token, password }, { anonymous: true });
}

export function verifyEmail(token: string) {
  return api.post<void>("/auth/email/verify", { token }, { anonymous: true });
}

export function resendVerification() {
  // The one call here that does need a session: it re-sends to the address of
  // whoever is signed in, which is why it takes no address at all.
  return api.post<void>("/auth/email/resend");
}

export function invitationPreviewQuery(token: string) {
  return queryOptions({
    queryKey: ["invitation", token] as const,
    queryFn: ({ signal }) =>
      api.get<InvitationPreview>(`/invitations/verify/${token}`, { anonymous: true, signal }),
    // A bad or expired token is a final answer, not a transient failure.
    retry: false,
  });
}

export function acceptInvitation(token: string, password: string) {
  return api.post<TokenResponse>(
    "/invitations/accept",
    { token, password },
    { anonymous: true },
  );
}

// --------------------------------------------------------------------------
// Address
//
// A chain, and each link is required by the server rather than merely
// suggested: districts refuse to answer without a province, neighbourhoods
// without a district and two characters of search. Fifty thousand
// neighbourhoods are never served whole, so there is no version of this the
// client can shortcut.
// --------------------------------------------------------------------------

export type Province = Schemas["Province"];
export type District = Schemas["District"];
export type Neighborhood = Schemas["Neighborhood"];

/**
 * `staleTime` and `gcTime` are two different promises, and the cascade needs
 * both.
 *
 * `staleTime: Infinity` says the answer never goes off. `gcTime` says how long
 * an answer nobody is looking at is kept, and its default is five minutes — so
 * closing a building form, spending six minutes on something else, and opening
 * another form drops the eighty-one provinces on the floor and asks for them
 * again. The data is immutable for the life of the session and the key space is
 * bounded (one list of provinces, one list of districts per province), so the
 * right answer is to keep it until the tab closes.
 */
export function provinceQuery() {
  return queryOptions({
    queryKey: ["provinces"] as const,
    queryFn: ({ signal }) => api.get<Province[]>("/provinces/", { signal }),
    // Eighty-one rows that change when a law does. Refetching them per visit
    // is a request that can never return anything new.
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export function districtQuery(provinceId: number | null) {
  return queryOptions({
    queryKey: ["districts", provinceId] as const,
    queryFn: ({ signal }) =>
      api.get<District[]>("/districts/", { query: { province: provinceId }, signal }),
    enabled: provinceId !== null,
    staleTime: Infinity,
    // Eighty-one possible keys, each a short list. Bounded, so it can be kept.
    gcTime: Infinity,
  });
}

export function neighborhoodQuery(districtId: number | null, search: string) {
  return queryOptions({
    queryKey: ["neighborhoods", districtId, search] as const,
    queryFn: ({ signal }) =>
      api.get<Neighborhood[]>("/neighborhoods/", {
        query: { district: districtId, search },
        signal,
      }),
    // The server wants two characters; asking with fewer returns nothing and
    // spends a request to find that out.
    enabled: districtId !== null && search.trim().length >= 2,
    // The third link of the same immutable cascade, so an answer already held
    // is never worth asking for twice — backspacing over a search term and
    // retyping it should cost nothing.
    staleTime: Infinity,
    // No `gcTime` here, unlike the two above, and the difference is the point:
    // the key includes the search string, so the key space is every prefix
    // anyone types. Keeping those for the life of the session would be a slow
    // leak rather than a cache. The default five minutes is the right ceiling
    // for a set that grows with keystrokes.
  });
}

// --------------------------------------------------------------------------
// Buildings
// --------------------------------------------------------------------------

export type BuildingWrite = Schemas["BuildingWriteRequest"];

export const buildingKeys = {
  all: ["buildings"] as const,
  detail: (id: string) => ["buildings", "detail", id] as const,
} as const;

export function buildingQuery(id: string) {
  return queryOptions({
    queryKey: buildingKeys.detail(id),
    queryFn: ({ signal }) => api.get<Building>(`/buildings/${id}/`, { signal }),
  });
}

export function createBuilding(body: BuildingWrite, idempotencyKey: string) {
  return api.post<Building>("/buildings/", body, { idempotencyKey });
}

export function updateBuilding(id: string, body: Partial<BuildingWrite>) {
  return api.patch<Building>(`/buildings/${id}/`, body);
}

export type ElevatorWrite = Schemas["ElevatorWriteRequest"];

export function createElevator(body: ElevatorWrite, idempotencyKey: string) {
  return api.post<Elevator>("/elevators/", body, { idempotencyKey });
}

export function updateElevator(id: string, body: Partial<ElevatorWrite>) {
  return api.patch<Elevator>(`/elevators/${id}/`, body);
}

// --------------------------------------------------------------------------
// Contracts
// --------------------------------------------------------------------------

export type ContractWrite = Schemas["ContractWriteRequest"];
export type ContractLine = Schemas["ContractLine"];

export const contractKeys = {
  all: ["contracts"] as const,
  detail: (id: string) => ["contracts", "detail", id] as const,
} as const;

export function contractQuery(id: string) {
  return queryOptions({
    queryKey: contractKeys.detail(id),
    queryFn: ({ signal }) => api.get<Contract>(`/contracts/${id}/`, { signal }),
  });
}

export function createContract(body: ContractWrite, idempotencyKey: string) {
  return api.post<Contract>("/contracts/", body, { idempotencyKey });
}

export function updateContract(id: string, body: Partial<ContractWrite>) {
  return api.patch<Contract>(`/contracts/${id}/`, body);
}

/**
 * Ending a contract early.
 *
 * Its own endpoint rather than a status field, because it touches three tables:
 * the contract, its lines, and every elevator that falls back to uncontracted.
 * A client sending `status: "terminated"` would be taking responsibility for
 * side effects it cannot perform.
 */
export function terminateContract(id: string, terminatedAt: string, reason: string) {
  return api.post<Contract>(`/contracts/${id}/terminate/`, {
    terminated_at: terminatedAt,
    reason,
  });
}

/** Activates a draft contract; the server refuses anything that is not a draft. */
export function activateContract(id: string) {
  return api.post<Contract>(`/contracts/${id}/activate/`, {});
}

export type RenewBody = Schemas["RenewRequest"];

/**
 * Opens the next term as a draft and closes this one.
 *
 * Both choices are sent, not left to the server's defaults: they are boxes on
 * the screen, and a box that is unticked has to mean something.
 */
export function renewContract(id: string, body: RenewBody) {
  return api.post<Contract>(`/contracts/${id}/renew/`, body);
}

export type AddElevatorsBody = Schemas["AddElevatorsRequest"];

/**
 * Puts elevators on the contract.
 *
 * A create — it opens a `contract_elevator` row per elevator — so it carries an
 * Idempotency-Key. `unit_price` is a string the whole way: it is money, and the
 * moment it becomes a Number the last two decimal places stop being reliable.
 *
 * Answers with the whole contract rather than the new lines, because adding a
 * line moves the totals too.
 */
export function addContractElevators(
  id: string,
  body: AddElevatorsBody,
  idempotencyKey: string,
) {
  return api.post<Contract>(`/contracts/${id}/elevators/`, body, { idempotencyKey });
}

/**
 * Takes an elevator off the contract. This is not a delete.
 *
 * DELETE is the verb the API chose, but what it does is fill in `removed_at`.
 * Spec 5.12 is explicit that the relation is not deleted when it ends: the date
 * is filled in and the history is kept. The line stays on the contract, because
 * that elevator really was covered until that date and really was invoiced for
 * it — and the partial unique index that allows one active contract per
 * elevator is keyed on `removed_at IS NULL` precisely so that a closed line
 * stops holding the elevator hostage.
 *
 * Named for what it does rather than for its verb, so no caller reads the call
 * site as erasing history.
 */
export function closeContractLine(contractId: string, elevatorId: string) {
  return api.delete<void>(`/contracts/${contractId}/elevators/${elevatorId}/`);
}

/** Change what one elevator costs on a draft or active contract, from now on. */
export function setContractLinePrice(
  contractId: string,
  elevatorId: string,
  unitPrice: string | null,
) {
  return api.patch<Contract>(`/contracts/${contractId}/elevators/${elevatorId}/`, {
    unit_price: unitPrice,
  });
}

/** Lines grouped by the building they are in, which is how the screen reads them. */
export function linesByBuilding(contract: Pick<Contract, "lines">): Map<string, ContractLine[]> {
  const grouped = new Map<string, ContractLine[]>();
  for (const line of contract.lines ?? []) {
    const key = line.building_name || "";
    grouped.set(key, [...(grouped.get(key) ?? []), line]);
  }
  return grouped;
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export type AttachmentCategory = Schemas["AttachmentCategory"];
export type AttachmentObjectType = Schemas["AttachmentObjectType"];
export type UploadTicket = Schemas["UploadUrlResponse"];

/**
 * Permission to upload one specific file.
 *
 * The ticket is signed for this record, this category, this type and this size.
 * The server reads all of them back off the key when the upload is confirmed,
 * so the two calls cannot be made to disagree — an earlier version took the
 * category from the client twice and could be pointed at the wrong one.
 */
export function requestUploadTicket(body: Schemas["UploadUrlRequestRequest"]) {
  return api.post<UploadTicket>("/attachments/upload-url/", body);
}

/**
 * Telling the server the bytes arrived.
 *
 * Only the key and the name the person will see: everything else is read back
 * from the key and from storage. Carries an idempotency key because a retry
 * after a dropped connection must not produce a second row for one file.
 */
export function confirmUpload(
  body: Schemas["AttachmentConfirmRequest"],
  idempotencyKey: string,
) {
  return api.post<Attachment>("/attachments/", body, { idempotencyKey });
}

/**
 * A URL that works for a few minutes.
 *
 * Fetched at the moment of the click and never stored: the bucket is not
 * public, every read is a fresh signature, and a URL kept in state is a link
 * that works until it quietly does not.
 */
export function attachmentDownloadUrl(id: string) {
  return api.get<Schemas["DownloadUrl"]>(`/attachments/${id}/download-url/`);
}

export function deleteAttachment(id: string) {
  return api.delete<void>(`/attachments/${id}/`);
}

// ---------------------------------------------------------------------------
// Maintenance visits
//
// A visit is a technician's statement that they were at a lift on a day and
// what they found. It is created and read here and never edited from this
// client: the server keeps correcting a visit to owners and admins, and no
// screen offers it yet.
// ---------------------------------------------------------------------------

export type MaintenanceVisit = Schemas["MaintenanceVisitRead"];
export type MaintenanceVisitItem = Schemas["MaintenanceVisitItem"];
export type MaintenanceVisitWrite = Schemas["MaintenanceVisitWriteRequest"];
export type TechnicianOption = Schemas["TechnicianOption"];

/**
 * Hierarchical like every other key here, so invalidating `visitKeys.all`
 * after a create reaches the elevator's history panel, the list screen and
 * every detail at once — all three can show the visit that was just recorded.
 */
export const visitKeys = {
  all: ["maintenance-visits"] as const,
  list: (params: ListParams) => ["maintenance-visits", "list", params] as const,
  detail: (id: string) => ["maintenance-visits", "detail", id] as const,
  attachments: (id: string) => ["maintenance-visits", "attachments", id] as const,
  technicians: ["maintenance-visits", "technicians"] as const,
} as const;

export function visitListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: visitKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<MaintenanceVisit>>("/maintenance-visits/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function visitQuery(id: string) {
  return queryOptions({
    queryKey: visitKeys.detail(id),
    queryFn: ({ signal }) => api.get<MaintenanceVisit>(`/maintenance-visits/${id}/`, { signal }),
  });
}

/** The visit's photos. Same endpoint and page size as the elevator's own files. */
export function visitAttachmentsQuery(id: string) {
  return queryOptions({
    queryKey: visitKeys.attachments(id),
    queryFn: ({ signal }) =>
      api.get<Paginated<Attachment>>("/attachments/", {
        query: { object_type: "maintenance_visit", object_id: id, page_size: 50 },
        signal,
      }),
  });
}

/**
 * Who a visit can be recorded against: the firm's active technicians.
 *
 * Its own endpoint rather than the user list filtered to technicians, because
 * the user list is owner and admin only — and operations, who may record a
 * visit on a technician's behalf, has to be able to name one. Two fields, not
 * a colleague's whole record: a name on a picker needs nothing else.
 *
 * Unpaginated by design; a firm's technicians fit on one screen.
 */
export function visitTechniciansQuery() {
  return queryOptions({
    queryKey: visitKeys.technicians,
    queryFn: ({ signal }) =>
      api.get<TechnicianOption[]>("/maintenance-visits/technicians/", { signal }),
  });
}

/**
 * Recording a visit, checklist included, in one request.
 *
 * The Idempotency-Key is not optional here the way it is on the other creates:
 * the server refuses this one without it (`IDEMPOTENCY_KEY_REQUIRED`). A visit
 * is the record most likely to be sent from a machine room on one bar of
 * signal and sent again when nothing seemed to happen, and two visits on one
 * day for one lift is a false statement about the work, not a harmless
 * duplicate.
 *
 * Answers with the visit as it is read back, id included — which is what the
 * photos are attached to and where the form goes next.
 */
export async function createVisit(body: MaintenanceVisitWrite, idempotencyKey: string) {
  const visit = await api.post<
    operations["maintenance_visits_create"]["responses"][201]["content"]["application/json"]
  >("/maintenance-visits/", body, { idempotencyKey });
  // F10: where the phone was, in the background; the visit is already saved.
  void checkInQuietly({ visit: visit.id }, visit.technician);
  return visit;
}

/** The parts of a recorded visit the office may correct: its day and its notes. */
export type VisitCorrection = Pick<
  Schemas["PatchedMaintenanceVisitWriteRequest"],
  "visit_date" | "work_notes" | "status_note"
>;

export function updateVisit(id: string, body: VisitCorrection) {
  return api.patch<MaintenanceVisit>(`/maintenance-visits/${id}/`, body);
}

export function deleteVisit(id: string) {
  return api.delete<void>(`/maintenance-visits/${id}/`);
}

/** The visit as its A4 form: what the paper pad used to be, for the file or the building. */
export function visitFormPdf(id: string): Promise<Blob> {
  return requestFile(`/maintenance-visits/${id}/form.pdf/`);
}

// ---------------------------------------------------------------------------
// The maintenance form template
//
// A firm's own form: periods (monthly, six-monthly, twelve-monthly), each with its
// rows. Read by everyone who records a visit; edited by owners and admins.
// ---------------------------------------------------------------------------

export type ChecklistTemplate = Schemas["ChecklistTemplate"];
export type TemplatePeriod = Schemas["TemplatePeriod"];
export type TemplateItem = Schemas["TemplateItem"];

export const checklistTemplateKeys = {
  all: ["checklist-template"] as const,
  forElevator: (elevatorId: string) => ["checklist-template", "elevator", elevatorId] as const,
};

/**
 * The firm's form. With a lift, the answer also says which period that lift is
 * due — `suggested_period` — and whether it has any periodic history at all.
 *
 * `loaded_at` is the server's clock at the moment of this response. The visit
 * echoes it, and the server checks completeness against the form as it stood
 * then — so a row the office adds while a phone is offline is not one that
 * phone's visit is refused for lacking.
 */
export function checklistTemplateQuery(elevatorId?: string) {
  return queryOptions({
    queryKey: elevatorId ? checklistTemplateKeys.forElevator(elevatorId) : checklistTemplateKeys.all,
    queryFn: ({ signal }) =>
      api.get<ChecklistTemplate>("/maintenance/checklist-template/", {
        query: elevatorId ? { elevator: elevatorId } : {},
        signal,
      }),
  });
}

export function createTemplatePeriod(body: Schemas["PeriodCreateRequest"]) {
  return api.post<Schemas["PeriodEdit"]>("/maintenance/checklist-template/periods/", body);
}

export function updateTemplatePeriod(id: string, body: Schemas["PatchedPeriodPatchRequest"]) {
  return api.patch<Schemas["PeriodEdit"]>(`/maintenance/checklist-template/periods/${id}/`, body);
}

export function archiveTemplatePeriod(id: string) {
  return api.post<Schemas["PeriodEdit"]>(`/maintenance/checklist-template/periods/${id}/archive/`, {});
}

/** The whole live order of one period's rows; the server refuses a partial list. */
export function reorderTemplateItems(periodId: string, itemIds: string[]) {
  return api.post<unknown>(`/maintenance/checklist-template/periods/${periodId}/reorder/`, {
    item_ids: itemIds,
  } satisfies Schemas["ReorderRequest"]);
}

export function createTemplateItem(body: Schemas["ItemCreateRequest"]) {
  return api.post<Schemas["ItemEdit"]>("/maintenance/checklist-template/items/", body);
}

export function updateTemplateItem(id: string, body: Schemas["PatchedItemPatchRequest"]) {
  return api.patch<Schemas["ItemEdit"]>(`/maintenance/checklist-template/items/${id}/`, body);
}

export function archiveTemplateItem(id: string) {
  return api.post<Schemas["ItemEdit"]>(`/maintenance/checklist-template/items/${id}/archive/`, {});
}

// ---------------------------------------------------------------------------
// QR labels
// ---------------------------------------------------------------------------

/**
 * Sheet geometry, mirrored from `apps/elevators/labels.py`.
 *
 * The server owns the layout; these two numbers exist here only so the screen
 * can say what will happen before it asks. Twelve is what makes "seven cells
 * will be blank" a sentence, and 240 is the ceiling the serializer enforces —
 * a request over it is refused with a validation error, which is a worse way to
 * learn about a limit than a disabled button.
 */
export const LABELS_PER_PAGE = 12;
export const MAX_LABELS = 240;

/**
 * The printable sheet, as the server renders it.
 *
 * A POST rather than a GET, and identifiers in the body rather than the query
 * string: a firm printing five hundred lifts would otherwise build a URL no
 * proxy accepts. The order sent is the order printed, so the sheet can be
 * checked against the list it came from.
 *
 * Deliberately not a query. It is not cacheable by key — the same ids print the
 * same sheet only until a token is regenerated — and it is an action the user
 * takes, not state the screen reads.
 */
export function fetchLabelPdf(elevatorIds: string[], signal?: AbortSignal): Promise<Blob> {
  return api.postFile("/elevators/labels/", { elevator_ids: elevatorIds }, { signal });
}

/**
 * Issues the elevator a new QR token.
 *
 * Destructive in a way the verb does not admit: every label already printed for
 * this lift stops resolving the moment this returns, including the one stuck to
 * the wall. Callers are expected to have asked first.
 */
export function regenerateQr(id: string): Promise<Elevator> {
  return api.post<Elevator>(`/elevators/${id}/regenerate-qr/`);
}

// --------------------------------------------------------------------------
// Complexes
//
// A complex is the layer between a customer and their buildings: the blocks of
// one housing estate, under one management. It is optional — a single
// apartment building has none — which is why every relation to it is nullable.
// --------------------------------------------------------------------------

export type Complex = Schemas["ComplexRead"];
export type ComplexWrite = Schemas["ComplexWriteRequest"];

export const complexKeys = {
  all: ["complexes"] as const,
  list: (params: ListParams) => ["complexes", "list", params] as const,
  detail: (id: string) => ["complexes", "detail", id] as const,
} as const;

export function complexListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: complexKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<Complex>>("/complexes/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function complexQuery(id: string) {
  return queryOptions({
    queryKey: complexKeys.detail(id),
    queryFn: ({ signal }) => api.get<Complex>(`/complexes/${id}/`, { signal }),
  });
}

export function createComplex(body: ComplexWrite, idempotencyKey: string) {
  return api.post<Complex>("/complexes/", body, { idempotencyKey });
}

export function updateComplex(id: string, body: Partial<ComplexWrite>) {
  return api.patch<Complex>(`/complexes/${id}/`, body);
}

// --------------------------------------------------------------------------
// The team
//
// Two resources, not one. A colleague with an account and an invitation nobody
// has accepted yet live in different tables, and the screens keep them apart
// for the same reason: an invitation has no last login, no certificate and no
// assignments, so folding the two into one list would mean a table where half
// the columns are blank for half the rows — and a result counter that disagrees
// with the number of rows under it, because the two endpoints page separately.
// --------------------------------------------------------------------------

export type TeamUser = Schemas["User"];
export type UserRole = Schemas["UserRole"];
export type UserWrite = Schemas["PatchedUserUpdateRequest"];
export type Invitation = Schemas["Invitation"];
export type InvitationCreate = Schemas["InvitationCreateRequest"];

export const userKeys = {
  all: ["users"] as const,
  list: (params: ListParams) => ["users", "list", params] as const,
  detail: (id: string) => ["users", "detail", id] as const,
} as const;

export const invitationKeys = {
  all: ["invitations"] as const,
  list: (params: ListParams) => ["invitations", "list", params] as const,
} as const;

export function userListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: userKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<TeamUser>>("/users/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function userQuery(id: string) {
  return queryOptions({
    queryKey: userKeys.detail(id),
    queryFn: ({ signal }) => api.get<TeamUser>(`/users/${id}/`, { signal }),
  });
}

/**
 * How many active owners the company has left.
 *
 * The server refuses to deactivate the last one and refuses to move them to
 * another role, because a company with no owner has nobody who can manage users
 * and no way back short of a database edit. The screen asks for the count so it
 * can say that *before* the control is pressed rather than after.
 *
 * It reads `pagination.total` rather than counting rows: the answer has to be
 * right on page four of a staff list as well as on page one, and a client that
 * counts what it received gets that wrong on every page but the last.
 */
export function activeOwnerCountQuery() {
  const params: ListParams = { role: "owner", is_active: true, page_size: 1 };
  return queryOptions({
    queryKey: userKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<TeamUser>>("/users/", { query: params, signal }),
  });
}

/**
 * Invitations, newest first.
 *
 * The endpoint has no "pending" filter, so the narrowing happens in the client.
 * That holds as long as the page is large enough, and it is: the ordering is by
 * creation date descending, so an unaccepted invitation can only fall off the
 * end once a hundred later ones exist.
 */
export function invitationListQuery() {
  const params: ListParams = { page_size: 100 };
  return queryOptions({
    queryKey: invitationKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Invitation>>("/invitations/", { query: params, signal }),
  });
}

/** The ones still waiting on somebody — an accepted invitation is a colleague. */
export function pendingInvitations(page: Paginated<Invitation> | undefined): Invitation[] {
  return (page?.results ?? []).filter((invitation) => invitation.accepted_at === null);
}

/**
 * Sending an invitation.
 *
 * Carries an Idempotency-Key like every other create, and it matters more here
 * than most: a retry after a dropped connection would otherwise send a second
 * e-mail whose token invalidates the first, so the link the invitee had already
 * opened stops working while they are looking at it.
 */
export function inviteUser(body: InvitationCreate, idempotencyKey: string) {
  return api.post<Invitation>("/invitations/", body, { idempotencyKey });
}

export function resendInvitation(id: string) {
  return api.post<Invitation>(`/invitations/${id}/resend/`);
}

/** Revoking one: the row is soft-deleted and the token stops resolving. */
export function revokeInvitation(id: string) {
  return api.delete<void>(`/invitations/${id}/`);
}

export function updateUser(id: string, body: UserWrite) {
  return api.patch<TeamUser>(`/users/${id}/`, body);
}

/**
 * Ending somebody's access.
 *
 * A leaver is deactivated rather than deleted, because their audit trail has to
 * outlive their employment. There is no endpoint to undo it and PATCH does not
 * accept `is_active`, so the confirmation says the step is one-way instead of
 * implying an undo that does not exist.
 */
export function deactivateUser(id: string) {
  return api.post<TeamUser>(`/users/${id}/deactivate/`);
}

/**
 * Replacing the set of customers a technician may see.
 *
 * A PUT of the whole list, which is the server's own shape: it is the only form
 * that can remove an assignment without a second endpoint, and it means two
 * administrators saving at once cannot interleave into a set neither of them
 * chose. Sending it for anyone but a technician is refused —
 * `ONLY_TECHNICIANS_ARE_ASSIGNED` — since every other role sees the whole firm.
 */
export function setAssignedCustomers(id: string, customerIds: string[]) {
  return api.put<TeamUser>(`/users/${id}/customers/`, { customer_ids: customerIds });
}

/**
 * Soft delete, and refused while the complex still holds buildings.
 *
 * The server raises RECORD_IN_USE rather than orphaning the blocks or taking
 * them down with it, so the caller has to be ready for a refusal even when the
 * count it is looking at says zero — that count was read when the page loaded.
 */
export function deleteComplex(id: string) {
  return api.delete<void>(`/complexes/${id}/`);
}

// ---------------------------------------------------------------------------
// The firm itself, and the person signed in
// ---------------------------------------------------------------------------

export type Company = Schemas["Company"];
export type CompanyWrite = Schemas["PatchedCompanyRequest"];
export type CurrentUser = Schemas["CurrentUser"];

export const companyKeys = {
  all: ["company"] as const,
  record: ["company", "record"] as const,
  logos: ["company", "logos"] as const,
} as const;

/**
 * The one company this session belongs to.
 *
 * There is no id in the path, and that is the point: the tenant comes from the
 * token. An endpoint that took an id would be an endpoint that could be pointed
 * at somebody else's firm, and the server would then have to prove on every
 * call that it was not.
 *
 * No trailing slash either. This is not a router resource and the contract
 * spells it without one — see the note at the top of this file for why that
 * distinction is load-bearing rather than cosmetic.
 */
export function companyQuery() {
  return queryOptions({
    queryKey: companyKeys.record,
    queryFn: ({ signal }) => api.get<Company>("/company", { signal }),
  });
}

/**
 * PATCH, and no create: a company is made once, by registration.
 *
 * Carries no Idempotency-Key. The header is for calls that create a record,
 * where a retry after a dropped connection would make a second one; this one
 * updates a row that already exists, so replaying it lands on the same values.
 */
export function updateCompany(body: CompanyWrite) {
  return api.patch<Company>("/company", body);
}

/**
 * Every logo the firm has uploaded, not just the current one.
 *
 * `company.logo` is a foreign key to one of these — see spec 5.13: the
 * polymorphic link says a file belongs to this company, the key says which of
 * them is in force today. Keeping the others means replacing a logo is an
 * upload rather than an overwrite, and the one it replaced is still there when
 * somebody wants it back.
 */
export function companyLogoQuery(companyId: string) {
  return queryOptions({
    queryKey: companyKeys.logos,
    queryFn: ({ signal }) =>
      api.get<Paginated<Attachment>>("/attachments/", {
        query: {
          object_type: "company",
          object_id: companyId,
          category: "logo",
          page_size: 20,
        },
        signal,
      }),
  });
}

/**
 * Who is signed in, from the server rather than from the session context.
 *
 * The context carries what every screen needs on every page — name, role,
 * company — and deliberately not the address or the phone number. This screen
 * shows both, so it asks the endpoint that owns them.
 */
export function currentUserQuery() {
  return queryOptions({
    queryKey: ["auth", "me"] as const,
    queryFn: ({ signal }) => api.get<CurrentUser>("/auth/me", { signal }),
  });
}

// --------------------------------------------------------------------------
// The signed-in person's own access
//
// Every request here is scoped to the caller by the token and takes no user
// id at all. There is no way to ask for somebody else's sessions, and no
// screen should be built as though there were: a session list says which
// devices a person carries and when they last held one, which is theirs to
// read and nobody else's.
// --------------------------------------------------------------------------

/**
 * One signed-in device.
 *
 * Named apart from the `Session` in `lib/session`, which is this application's
 * own idea of "who is signed in here". This one is a row on the server: one per
 * sign-in, surviving every refresh-token rotation in between, which is why `id`
 * stays revocable for as long as the device is signed in.
 */
export type AuthSession = Schemas["Session"];

export const sessionKeys = {
  all: ["auth", "sessions"] as const,
};

export function sessionListQuery() {
  return queryOptions({
    queryKey: sessionKeys.all,
    queryFn: ({ signal }) => api.get<AuthSession[]>("/auth/sessions", { signal }),
    // Zero, against the client's thirty-second default. That default is right
    // for operational data two colleagues are reading at once; this is a
    // security screen somebody opens *because* they want to know what is open
    // now, and half a minute of a revoked device still being listed is the one
    // answer it must never give.
    staleTime: 0,
  });
}

/**
 * Changing the password from inside a session.
 *
 * Answers with the same `TokenResponse` sign-in does, and that is not a
 * formality: the change ends every session on the account and re-opens the
 * caller's on a new refresh cookie and a new access token. A caller that drops
 * the response signs itself out on success. See `adoptTokens` in lib/session.
 */
export function changePassword(currentPassword: string, newPassword: string) {
  return api.post<TokenResponse>("/auth/password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
}

/** Ends one session. The caller's own survives unless it is the one named. */
export function revokeSession(sessionId: string) {
  return api.delete<void>(`/auth/sessions/${sessionId}`);
}

/** Ends every session but the caller's, which is kept by the server. */
export function revokeOtherSessions() {
  return api.post<void>("/auth/sessions/revoke-others");
}

// --------------------------------------------------------------------------
// Notifications
//
// Every request here is scoped to the caller by the token, like the sessions
// above: there is no way to ask for somebody else's notifications, so no screen
// is built as though there were. The server sends codes and data and never a
// sentence — the sentence is written in `lib/notifications.ts`.
// --------------------------------------------------------------------------

/**
 * One notification. Not called `Notification`: that is the browser's own
 * global, and shadowing it is how a file ends up typing one as the other.
 */
export type AppNotification = Schemas["Notification"];
export type NotificationKind = Schemas["NotificationKind"];
export type NotificationPreference = Schemas["NotificationPreference"];

/**
 * Hierarchical, so that marking one read — which changes the count, every list
 * and the panel at once — is a single invalidation of `notificationKeys.all`.
 */
export const notificationKeys = {
  all: ["notifications"] as const,
  list: (params: ListParams) => ["notifications", "list", params] as const,
  unreadCount: ["notifications", "unread-count"] as const,
  preferences: ["notification-preferences"] as const,
} as const;

/** How often the bell asks, while somebody can see it. */
export const UNREAD_POLL_MS = 60_000;

export function notificationListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: notificationKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<AppNotification>>("/notifications/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

/**
 * The number on the bell.
 *
 * Polled, because nothing pushes: a contract that expires at half past midnight
 * should be on the bell of whoever opens the app at nine without a reload. Only
 * while the page is visible — `refetchIntervalInBackground` is off, so a tab
 * left open overnight in a drawer asks nothing until it is looked at, and the
 * focus refetch then brings the count up to date the moment it is.
 */
export function unreadCountQuery() {
  return queryOptions({
    queryKey: notificationKeys.unreadCount,
    queryFn: ({ signal }) =>
      api.get<Schemas["UnreadCount"]>("/notifications/unread-count/", { signal }),
    refetchInterval: UNREAD_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

/** Idempotent on the server: marking a read one again changes nothing. */
export function markNotificationRead(id: string) {
  return api.post<AppNotification>(`/notifications/${id}/read/`);
}

export function markAllNotificationsRead() {
  return api.post<Schemas["UpdatedCount"]>("/notifications/read-all/");
}

/** One row per kind, every kind — including the ones never changed from the default. */
export function notificationPreferencesQuery() {
  return queryOptions({
    queryKey: notificationKeys.preferences,
    queryFn: ({ signal }) =>
      api.get<NotificationPreference[]>("/notifications/preferences/", { signal }),
  });
}

/**
 * A PUT of the whole list, which replaces every flag.
 *
 * The client always sends every kind it was given, so a choice is stored as a
 * row for each — see EMAIL_DEFAULTS on the server for why an explicit choice
 * matters: a kind left at "the default" moves when the default does.
 */
export function updateNotificationPreferences(
  preferences: Schemas["NotificationPreferenceRequest"][],
) {
  return api.put<NotificationPreference[]>("/notifications/preferences/", preferences);
}

// --------------------------------------------------------------------------
// The maintenance plan
//
// One row per elevator per month, written by the server's planning job and
// closed by a recorded visit. Nothing here creates or deletes a row: the
// office assigns them and moves their dates, and that is all a client may do.
// --------------------------------------------------------------------------

export type PlannedVisit = Schemas["PlannedVisitRead"];
export type PlanSummary = Schemas["PlanSummary"];
export type PlannedVisitEdit = Schemas["PatchedPlannedVisitWriteRequest"];

/**
 * Hierarchical, so an assignment — which moves the summary's counts, every
 * list and the elevator's own panel at once — is one invalidation.
 */
export const planKeys = {
  all: ["planned-visits"] as const,
  list: (params: ListParams) => ["planned-visits", "list", params] as const,
  summary: (params: ListParams) => ["planned-visits", "summary", params] as const,
  every: (params: ListParams) => ["planned-visits", "every", params] as const,
  route: (params: RouteParams) => ["planned-visits", "route", params] as const,
} as const;

export type Route = Schemas["Route"];
export type RouteStop = Schemas["RouteStop"];
export interface RouteParams {
  /** A user id, or "me". */
  technician: string;
  date: string;
}

/**
 * One technician's day in the order that drives least, with each stop's
 * position and distance from the one before. Under `planKeys.all`, so every
 * plan edit — a drop, an assignment — reorders the day too.
 */
export function routeQuery(params: RouteParams) {
  return queryOptions({
    queryKey: planKeys.route(params),
    queryFn: ({ signal }) => api.get<Route>("/planned-visits/route/", { query: { ...params }, signal }),
  });
}

/** A month's rows. `period` is required by the server; every caller names one. */
export function plannedVisitListQuery(params: ListParams & { period: string }) {
  return queryOptions({
    queryKey: planKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<PlannedVisit>>("/planned-visits/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

/**
 * Every row matching `params`, page after page, for the calendar: a week or a
 * month has to be whole to be drawn, and the server serves at most
 * `MAX_PAGE_SIZE` a page. A firm's month is a few hundred rows at most.
 */
export function plannedVisitEveryQuery(params: ListParams & { period: string }) {
  return queryOptions({
    queryKey: planKeys.every(params),
    queryFn: async ({ signal }) => {
      const rows: PlannedVisit[] = [];
      for (let page = 1; ; page += 1) {
        const batch = await api.get<Paginated<PlannedVisit>>("/planned-visits/", {
          query: { ...params, page, page_size: MAX_PAGE_SIZE },
          signal,
        });
        rows.push(...batch.results);
        if (page >= batch.pagination.total_pages) return rows;
      }
    },
    placeholderData: (previous) => previous,
  });
}

/** The header's counts, over the same rows the list's filters describe. */
export function planSummaryQuery(params: ListParams & { period: string }) {
  return queryOptions({
    queryKey: planKeys.summary(params),
    queryFn: ({ signal }) =>
      api.get<PlanSummary>("/planned-visits/summary/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

/**
 * Moving a row's date or giving it to somebody else. `null` clears either.
 *
 * The server marks the row as edited by hand, so the next planning run leaves
 * it alone. The answer is not read: the contract describes the write shape and
 * the screen refetches the list, which is where the row's other columns live.
 */
export function updatePlannedVisit(id: string, body: PlannedVisitEdit) {
  return api.patch<unknown>(`/planned-visits/${id}/`, body);
}

/**
 * Many rows to one technician, all or nothing.
 *
 * No Idempotency-Key: the server converges on a retry — rows already given to
 * that technician are neither changed nor announced again.
 */
export function bulkAssignPlannedVisits(ids: string[], technician: string) {
  return api.post<Schemas["BulkAssignResult"]>("/planned-visits/bulk-assign/", {
    ids,
    technician,
  });
}

// --------------------------------------------------------------------------
// Faults
//
// A fault moves open → assigned → on site → resolved → closed, or is
// cancelled on the way. Every step is its own endpoint, so no timestamp is
// ever written by a client: the screen asks for a transition and the server
// records when it happened and who did it.
// --------------------------------------------------------------------------

export type Fault = Schemas["FaultRead"];
export type FaultCreate = Schemas["FaultCreateRequest"];
export type PublicFaultReport = Schemas["PublicFaultReportRequest"];

/** What the office may correct on a fault: priority, description, billable. */
export type FaultEdit = Schemas["PatchedFaultEditRequest"];

export const faultKeys = {
  all: ["faults"] as const,
  list: (params: ListParams) => ["faults", "list", params] as const,
  detail: (id: string) => ["faults", "detail", id] as const,
  attachments: (id: string) => ["faults", "attachments", id] as const,
} as const;

export function faultListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: faultKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<Fault>>("/faults/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function faultQuery(id: string) {
  return queryOptions({
    queryKey: faultKeys.detail(id),
    queryFn: ({ signal }) => api.get<Fault>(`/faults/${id}/`, { signal }),
  });
}

export function faultAttachmentsQuery(id: string) {
  return queryOptions({
    queryKey: faultKeys.attachments(id),
    queryFn: ({ signal }) =>
      api.get<Paginated<Attachment>>("/attachments/", {
        query: { object_type: "fault", object_id: id, page_size: 50 },
        signal,
      }),
  });
}

/**
 * Recording a fault from inside the firm.
 *
 * No Idempotency-Key: the endpoint does not take one. A trapped passenger
 * makes it an emergency on the server whatever `priority` says, so a form
 * filled in a hurry cannot under-state one.
 */
export function createFault(body: FaultCreate) {
  return api.post<Fault>("/faults/", body);
}

export function updateFault(id: string, body: FaultEdit) {
  return api.patch<Fault>(`/faults/${id}/`, body);
}

export function assignFault(id: string, technician: string) {
  return api.post<Fault>(`/faults/${id}/assign/`, { technician });
}

export async function arriveAtFault(id: string) {
  const fault = await api.post<Fault>(`/faults/${id}/arrive/`);
  // F10: where the phone was, in the background; the arrival is already saved.
  void checkInQuietly({ fault: fault.id }, fault.technician);
  return fault;
}

export function resolveFault(id: string, body: Schemas["ResolveRequest"]) {
  return api.post<Fault>(`/faults/${id}/resolve/`, body);
}

export type FaultCloseBody = Schemas["CloseRequest"];

/** With labour and/or parts (net of VAT), the invoice line arrives priced. */
export function closeFault(id: string, body: FaultCloseBody = {}) {
  return api.post<Fault>(`/faults/${id}/close/`, body);
}

export function cancelFault(id: string, reason: string) {
  return api.post<Fault>(`/faults/${id}/cancel/`, { reason });
}

/**
 * A resident's report from the sticker on the lift.
 *
 * The product's only unauthenticated write, and sent as one: `anonymous`
 * keeps the bearer token off it and skips the refresh cycle, so a phone that
 * happens to be signed in to the app reports as a resident, not as staff.
 * The answer is a reference and nothing else, by design.
 */
export function reportPublicFault(qrToken: string, body: PublicFaultReport) {
  return api.post<Schemas["PublicFaultReceipt"]>(
    `/public/elevators/${qrToken}/faults/`,
    body,
    { anonymous: true },
  );
}

// --------------------------------------------------------------------------
// Periodic inspections
//
// An inspection is a third party's statement about a lift: the label it got,
// who said so, and what was wrong. The office records it; the server derives
// the correction deadline from the label and writes the lift's five inspection
// fields from the latest one. Nothing here sets a deadline.
// --------------------------------------------------------------------------

export type Inspection = Schemas["InspectionRead"];
export type InspectionCreate = Schemas["InspectionCreateRequest"];
export type NonConformity = Schemas["NonConformity"];
export type InspectionDueItem = Schemas["DueItem"];

/** What may be corrected on a recorded inspection, including linking its report PDF. */
export type InspectionEdit = Schemas["PatchedInspectionEditRequest"];

/** A defect's status, fix date and description. */
export type NonConformityEdit = Schemas["PatchedNonConformityEditRequest"];

export type Attention = Schemas["Attention"];

export const attentionKeys = { all: ["attention"] as const } as const;

/** What needs the office today, as counts (`GET /attention/`). */
export function attentionQuery() {
  return queryOptions({
    queryKey: attentionKeys.all,
    queryFn: ({ signal }) => api.get<Attention>("/attention/", { signal }),
  });
}

export const inspectionKeys = {
  all: ["inspections"] as const,
  list: (params: ListParams) => ["inspections", "list", params] as const,
  detail: (id: string) => ["inspections", "detail", id] as const,
  due: (days: number) => ["inspections", "due", days] as const,
} as const;

export function inspectionListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: inspectionKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<Inspection>>("/inspections/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

/**
 * What is due across the firm within `days`: periodic inspections and open
 * correction deadlines, ordered by date. Anything already overdue is always in
 * it, whatever the window — those are the ones that end in a seal.
 */
export function inspectionDueQuery(days: number) {
  return queryOptions({
    queryKey: inspectionKeys.due(days),
    queryFn: ({ signal }) =>
      api.get<InspectionDueItem[]>("/inspections/due/", { query: { days }, signal }),
    placeholderData: (previous) => previous,
  });
}

/** No Idempotency-Key: the endpoint does not take one. */
export function createInspection(body: InspectionCreate) {
  return api.post<Inspection>("/inspections/", body);
}

export function updateInspection(id: string, body: InspectionEdit) {
  return api.patch<Inspection>(`/inspections/${id}/`, body);
}

export function updateNonConformity(id: string, body: NonConformityEdit) {
  return api.patch<NonConformity>(`/nonconformities/${id}/`, body);
}

/**
 * A fault for a defect, so the repair is tracked like any other. Answers with
 * the defect, its `fault` now set; asking again returns the same fault rather
 * than a second one.
 */
export function openFaultForNonConformity(id: string) {
  return api.post<NonConformity>(`/nonconformities/${id}/open-fault/`);
}

// --------------------------------------------------------------------------
// Customer portal access, from the office (M6)
//
// The office's side of the portal: inviting a customer's contact, seeing who
// has an account, switching one off. These are staff endpoints, under the
// staff client and the staff token; the portal's own calls are elsewhere.
// --------------------------------------------------------------------------

export type PortalAccount = Schemas["PortalAccount"];

export const portalAccessKeys = {
  all: ["portal-access"] as const,
  accounts: (customerId: string) => ["portal-access", "accounts", customerId] as const,
} as const;

export function portalAccountsQuery(customerId: string) {
  return queryOptions({
    queryKey: portalAccessKeys.accounts(customerId),
    queryFn: ({ signal }) =>
      api.get<Paginated<PortalAccount>>(`/customers/${customerId}/portal-accounts/`, {
        query: { page_size: 100 },
        signal,
      }),
  });
}

/**
 * Inviting a contact. The invitation goes to the contact's own e-mail; sending
 * again to an invited or switched-off contact issues a fresh link.
 */
export function invitePortalContact(customerId: string, contactId: string) {
  return api.post<PortalAccount>(`/customers/${customerId}/portal-invitations/`, { contact: contactId });
}

export function deactivatePortalAccount(accountId: string) {
  return api.post<PortalAccount>(`/portal-accounts/${accountId}/deactivate/`);
}

// --------------------------------------------------------------------------
// Invoice drafts (M7)
//
// The server drafts an invoice per contract per billing period; the accountant
// checks it, prices what it could not price, issues it in the e-invoice system
// and records the number here. Owner, admin and accountant only.
// --------------------------------------------------------------------------

export type InvoiceDraft = Schemas["InvoiceDraftRead"];
export type InvoiceLine = Schemas["InvoiceLine"];

export const invoiceKeys = {
  all: ["invoice-drafts"] as const,
  list: (params: ListParams) => ["invoice-drafts", "list", params] as const,
  detail: (id: string) => ["invoice-drafts", "detail", id] as const,
} as const;

export function invoiceDraftListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: invoiceKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<InvoiceDraft>>("/invoice-drafts/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function invoiceDraftQuery(id: string) {
  return queryOptions({
    queryKey: invoiceKeys.detail(id),
    queryFn: ({ signal }) => api.get<InvoiceDraft>(`/invoice-drafts/${id}/`, { signal }),
  });
}

export function updateInvoiceDraft(id: string, body: Schemas["PatchedInvoiceDraftEditRequest"]) {
  return api.patch<InvoiceDraft>(`/invoice-drafts/${id}/`, body);
}

/** A manual line. Draft only; the totals recompute on the server. */
export function addInvoiceLine(draftId: string, body: Schemas["InvoiceManualLineRequest"]) {
  return api.post<InvoiceLine>(`/invoice-drafts/${draftId}/lines/`, body);
}

/** Pricing a line that waits for a price, or correcting one. Draft only. */
export function updateInvoiceLine(id: string, body: Schemas["PatchedInvoiceLineEditRequest"]) {
  return api.patch<InvoiceLine>(`/invoice-lines/${id}/`, body);
}

export function deleteInvoiceLine(id: string) {
  return api.delete<void>(`/invoice-lines/${id}/`);
}

/**
 * Recording that the invoice was issued in the e-invoice system. Refused with
 * INVOICE_LINES_NEED_PRICE while a line has no price, and when the number is
 * already used in the firm.
 */
export function issueInvoiceDraft(id: string, body: Schemas["InvoiceIssueRequest"]) {
  return api.post<InvoiceDraft>(`/invoice-drafts/${id}/issue/`, body);
}

export function markInvoicePaid(id: string, paidOn: string) {
  return api.post<InvoiceDraft>(`/invoice-drafts/${id}/mark-paid/`, { paid_on: paidOn });
}

export function cancelInvoiceDraft(id: string, reason: string) {
  return api.post<InvoiceDraft>(`/invoice-drafts/${id}/cancel/`, { reason });
}

/**
 * The CSV of the drafts the filter names, and a draft's PDF.
 *
 * Fetched with the bearer token rather than linked: the token lives in memory,
 * and an anchor cannot carry it. The caller offers the blob to save.
 */
export function fetchInvoiceCsv(params: ListParams) {
  return api.getFile("/invoice-drafts/export.csv/", { query: params });
}

export function fetchInvoicePdf(id: string) {
  return api.getFile(`/invoice-drafts/${id}/pdf/`);
}

// --------------------------------------------------------------------------
// Monthly customer reports
//
// One PDF per customer per month, made by the server on the 1st and e-mailed
// to the contacts the office ticked once the firm switches it on. Read by the
// office and the accountant; sent and previewed by the office only.
// --------------------------------------------------------------------------

export type CustomerReport = Schemas["CustomerReportRead"];

export const reportKeys = {
  all: ["customer-reports"] as const,
  list: (params: ListParams) => ["customer-reports", "list", params] as const,
} as const;

export function customerReportListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: reportKeys.list(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<CustomerReport>>("/customer-reports/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

/**
 * Sending a report now, or again, to the customer's current recipients.
 *
 * The server requires an Idempotency-Key here: the request mails a customer,
 * and a retry after a dropped connection must not mail them twice. Refused
 * with REPORT_NO_RECIPIENT when nobody is ticked, and 503 when the file was
 * missing and the PDF renderer is not available to make it again.
 */
export function sendCustomerReport(id: string, idempotencyKey: string) {
  return api.post<CustomerReport>(`/customer-reports/${id}/send/`, undefined, { idempotencyKey });
}

/**
 * A short-lived link to the report's PDF, asked for at the moment of the click.
 *
 * The report's own endpoint rather than the attachments': the accountant reads
 * reports but not the firm's attachments, and this one is allowed to whoever
 * may read the report.
 */
export function customerReportDownloadUrl(id: string) {
  return api.get<Schemas["DownloadUrl"]>(`/customer-reports/${id}/download-url/`);
}

/**
 * Any month's PDF, the current one to date included, rendered and not stored.
 * The answer is the bytes; the caller offers them to open. 503 when the PDF
 * renderer is not available in this deployment.
 */
export function previewCustomerReport(body: Schemas["ReportPreviewRequest"]) {
  return api.postFile("/customer-reports/preview/", body);
}

// --------------------------------------------------------------------------
// Repair quotes
//
// What the firm offers to fix (usually an inspection's nonconformity) and the
// customer's answer. Approval opens a billable fault priced at the quote.
// --------------------------------------------------------------------------

export type RepairQuote = Schemas["RepairQuoteRead"];
export type RepairQuoteWrite = Schemas["RepairQuoteWriteRequest"];
export type RepairQuoteDecision = Schemas["DecisionRequest"];

export const quoteKeys = {
  all: ["repair-quotes"] as const,
  list: (params: ListParams) => ["repair-quotes", "list", params] as const,
  detail: (id: string) => ["repair-quotes", "detail", id] as const,
} as const;

export function quoteListQuery(params: ListParams = {}) {
  return queryOptions({
    queryKey: quoteKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<RepairQuote>>("/repair-quotes/", { query: params, signal }),
    placeholderData: (previous) => previous,
  });
}

export function quoteQuery(id: string) {
  return queryOptions({
    queryKey: quoteKeys.detail(id),
    queryFn: ({ signal }) => api.get<RepairQuote>(`/repair-quotes/${id}/`, { signal }),
  });
}

export function createQuote(body: RepairQuoteWrite) {
  return api.post<RepairQuote>("/repair-quotes/", body);
}

export function updateQuote(id: string, body: Partial<RepairQuoteWrite>) {
  return api.patch<RepairQuote>(`/repair-quotes/${id}/`, body);
}

export function sendQuote(id: string) {
  return api.post<RepairQuote>(`/repair-quotes/${id}/send/`);
}

export function approveQuote(id: string, body: RepairQuoteDecision) {
  return api.post<RepairQuote>(`/repair-quotes/${id}/approve/`, body);
}

export function rejectQuote(id: string, body: RepairQuoteDecision) {
  return api.post<RepairQuote>(`/repair-quotes/${id}/reject/`, body);
}

export function cancelQuote(id: string) {
  return api.post<RepairQuote>(`/repair-quotes/${id}/cancel/`);
}

export function fetchQuotePdf(id: string) {
  return api.getFile(`/repair-quotes/${id}/pdf/`);
}
