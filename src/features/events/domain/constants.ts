/** Shared event-engine domain constants. */

export const EVENT_STATUS = {
  draft: "draft",
  published: "published",
  archived: "archived",
} as const;

export type EventStatus = (typeof EVENT_STATUS)[keyof typeof EVENT_STATUS];

export const EXTERNAL_REGISTRATION_MODE = {
  redirect: "redirect",
  embed: "embed",
} as const;

export type ExternalRegistrationMode =
  (typeof EXTERNAL_REGISTRATION_MODE)[keyof typeof EXTERNAL_REGISTRATION_MODE];

export const FORM_VERSION_STATUS = {
  draft: "draft",
  published: "published",
  archived: "archived",
} as const;

export type FormVersionStatus = (typeof FORM_VERSION_STATUS)[keyof typeof FORM_VERSION_STATUS];

export const PAYMENT_METHOD = {
  cash: "cash",
  etransfer: "etransfer",
  other: "other",
} as const;

export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

/** Payment lists staff can filter registrations by. */
export const PAYMENT_FILTERS = [
  "paid",
  "unpaid",
  "due_soon",
  "partly_paid",
  "refund_due",
  "cancelled",
] as const;
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number];

export const AUDIT_ACTION = {
  eventCreate: "event.create",
  eventUpdate: "event.update",
  formSave: "form.save",
  formPublish: "form.publish",
  ticketCreate: "ticket.create",
  ticketUpdate: "ticket.update",
  paymentConfirm: "payment.confirm",
  paymentUpdate: "payment.update",
  paymentUnconfirm: "payment.unconfirm",
  paymentRefund: "payment.refund",
  paymentExtend: "payment.extend",
  registrationCancel: "registration.cancel",
  registrationCancelSelf: "registration.cancel_self",
  registrationContact: "registration.contact",
  registrationOverdue: "registration.payment_overdue",
  registrationRestore: "registration.restore",
  registrationEmail: "registration.email",
  attendeesExport: "attendees.export",
  messageSend: "message.send",
  checkIn: "checkin.create",
  checkInUndo: "checkin.remove",
} as const;
