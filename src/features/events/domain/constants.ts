// @boundary shared
/** Shared event-engine domain constants. */

export const CONTACT_KIND = {
  email: "email",
  phone: "phone",
  mail: "mail",
} as const;

export type ContactKind = (typeof CONTACT_KIND)[keyof typeof CONTACT_KIND];

export const EVENT_STATUS = {
  draft: "draft",
  published: "published",
  archived: "archived",
} as const;

export type EventStatus = (typeof EVENT_STATUS)[keyof typeof EVENT_STATUS];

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
  checkIn: "checkin.create",
  checkInUndo: "checkin.remove",
} as const;
