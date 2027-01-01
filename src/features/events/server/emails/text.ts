import type { Locale } from "~/platform/i18n/locales";

export interface EventEmailText {
  greeting: (name: string) => string;
  registrationId: string;
  tickets: string;
  amountDue: string;
  amountPaid: string;
  payBy: string;
  payment: string;
  method: string;
  methods: Record<"cash" | "etransfer" | "other", string>;
  payByTransfer: (email: string) => string;
  payByCash: (address: string) => string;
  askOrganizers: string;
  nothingToPay: string;
  viewStatus: string;
  linkLifetime: string;
  noReply: string;
  received: { heading: string; body: (event: string) => string; status: string };
  confirmed: { heading: string; body: (event: string) => string; qrTitle: string; qrHelp: string };
  reminder: {
    heading: string;
    body: (event: string, amount: string) => string;
    deadline: (payBy: string) => string;
    alreadyPaid: string;
  };
  cancelled: {
    heading: string;
    body: (event: string) => string;
    overdue: string;
    byOrganizers: string;
    byYou: string;
    mistake: string;
  };
  upcoming: {
    heading: string;
    body: (event: string) => string;
    date: string;
    place: string;
    qrHelp: string;
  };
}

export const EVENT_EMAIL_TEXT: Record<Locale, EventEmailText> = {
  en: {
    greeting: (name) => `Hi ${name},`,
    registrationId: "Registration ID",
    tickets: "Tickets",
    amountDue: "Amount due",
    amountPaid: "Amount paid",
    payBy: "Pay by",
    payment: "Payment",
    method: "Method",
    methods: { cash: "Cash", etransfer: "e-Transfer", other: "Other" },
    payByTransfer: (email) => `e-Transfer to ${email}`,
    payByCash: (address) => `Cash in person at ${address}`,
    askOrganizers: "Please contact the organizers to pay.",
    nothingToPay: "No payment is required for this registration.",
    viewStatus: "View registration status",
    linkLifetime: "This link works for 90 days. After that, request a code from the status page.",
    noReply: "This is an automated no-reply email. Please do not reply directly to this message.",
    received: {
      heading: "Registration received",
      body: (event) => `We received your registration for ${event}.`,
      status: "Use the link below to see your registration, payment and check-in QR code.",
    },
    confirmed: {
      heading: "Payment confirmed",
      body: (event) => `Your payment for ${event} has been confirmed.`,
      qrTitle: "Your check-in QR code",
      qrHelp: "Show this code at the event entrance.",
    },
    reminder: {
      heading: "Payment reminder",
      body: (event, amount) => `We have not received your payment of ${amount} for ${event}.`,
      deadline: (payBy) => `Please pay by ${payBy}, or your registration will be cancelled.`,
      alreadyPaid: 'Already paid? Open your registration and choose "I\'ve sent payment".',
    },
    cancelled: {
      heading: "Registration cancelled",
      body: (event) => `Your registration for ${event} was cancelled.`,
      overdue: "We did not receive payment in time.",
      byOrganizers: "The organizers cancelled it.",
      byYou: "You cancelled it.",
      mistake: "If this is a mistake, or you already paid, please contact the organizers.",
    },
    upcoming: {
      heading: "Coming up soon",
      body: (event) => `${event} is coming up. We look forward to seeing you.`,
      date: "Date",
      place: "Place",
      qrHelp: "Open your registration below and show its QR code at the entrance.",
    },
  },
  fr: {
    greeting: (name) => `Bonjour ${name},`,
    registrationId: "Numéro d'inscription",
    tickets: "Billets",
    amountDue: "Montant dû",
    amountPaid: "Montant payé",
    payBy: "À payer avant",
    payment: "Paiement",
    method: "Mode de paiement",
    methods: { cash: "Comptant", etransfer: "Virement Interac", other: "Autre" },
    payByTransfer: (email) => `Virement Interac à ${email}`,
    payByCash: (address) => `Comptant, en personne : ${address}`,
    askOrganizers: "Veuillez communiquer avec les organisateurs pour payer.",
    nothingToPay: "Aucun paiement n'est requis pour cette inscription.",
    viewStatus: "Voir mon inscription",
    linkLifetime:
      "Ce lien fonctionne pendant 90 jours. Ensuite, demandez un code sur la page de statut.",
    noReply:
      "Ce courriel est envoyé automatiquement sans réponse possible. Veuillez ne pas y répondre directement.",
    received: {
      heading: "Inscription reçue",
      body: (event) => `Nous avons reçu votre inscription à ${event}.`,
      status:
        "Utilisez le lien ci-dessous pour voir votre inscription, votre paiement et votre code QR d'entrée.",
    },
    confirmed: {
      heading: "Paiement confirmé",
      body: (event) => `Votre paiement pour ${event} a été confirmé.`,
      qrTitle: "Votre code QR d'entrée",
      qrHelp: "Présentez ce code à l'entrée de l'événement.",
    },
    reminder: {
      heading: "Rappel de paiement",
      body: (event, amount) => `Nous n'avons pas reçu votre paiement de ${amount} pour ${event}.`,
      deadline: (payBy) =>
        `Veuillez payer avant le ${payBy}, sinon votre inscription sera annulée.`,
      alreadyPaid:
        "Vous avez déjà payé ? Ouvrez votre inscription et indiquez que vous avez envoyé le paiement.",
    },
    cancelled: {
      heading: "Inscription annulée",
      body: (event) => `Votre inscription à ${event} a été annulée.`,
      overdue: "Nous n'avons pas reçu le paiement à temps.",
      byOrganizers: "Les organisateurs l'ont annulée.",
      byYou: "Vous l'avez annulée.",
      mistake:
        "S'il s'agit d'une erreur ou si vous avez déjà payé, veuillez communiquer avec les organisateurs.",
    },
    upcoming: {
      heading: "À bientôt",
      body: (event) => `${event} approche. Au plaisir de vous y voir.`,
      date: "Date",
      place: "Lieu",
      qrHelp: "Ouvrez votre inscription ci-dessous et présentez son code QR à l'entrée.",
    },
  },
  vi: {
    greeting: (name) => `Chào ${name},`,
    registrationId: "Mã đăng ký",
    tickets: "Vé",
    amountDue: "Số tiền cần thanh toán",
    amountPaid: "Số tiền đã thanh toán",
    payBy: "Hạn thanh toán",
    payment: "Thanh toán",
    method: "Hình thức",
    methods: { cash: "Tiền mặt", etransfer: "e-Transfer", other: "Khác" },
    payByTransfer: (email) => `Chuyển e-Transfer đến ${email}`,
    payByCash: (address) => `Trả tiền mặt trực tiếp tại ${address}`,
    askOrganizers: "Vui lòng liên hệ ban tổ chức để thanh toán.",
    nothingToPay: "Đăng ký này không cần thanh toán.",
    viewStatus: "Xem đăng ký của tôi",
    linkLifetime:
      "Liên kết này dùng được trong 90 ngày. Sau đó, hãy yêu cầu mã trên trang trạng thái đăng ký.",
    noReply:
      "Đây là email tự động không nhận phản hồi. Vui lòng không trả lời trực tiếp email này.",
    received: {
      heading: "Đã nhận đăng ký",
      body: (event) => `Chúng tôi đã nhận đăng ký của bạn cho ${event}.`,
      status: "Dùng liên kết bên dưới để xem đăng ký, thanh toán và mã QR vào cửa.",
    },
    confirmed: {
      heading: "Đã xác nhận thanh toán",
      body: (event) => `Thanh toán của bạn cho ${event} đã được xác nhận.`,
      qrTitle: "Mã QR vào cửa của bạn",
      qrHelp: "Đưa mã này tại lối vào sự kiện.",
    },
    reminder: {
      heading: "Nhắc thanh toán",
      body: (event, amount) => `Chúng tôi chưa nhận được khoản thanh toán ${amount} cho ${event}.`,
      deadline: (payBy) => `Vui lòng thanh toán trước ${payBy}, nếu không đăng ký sẽ bị hủy.`,
      alreadyPaid: "Đã thanh toán rồi? Hãy mở đăng ký của bạn và báo là đã gửi thanh toán.",
    },
    cancelled: {
      heading: "Đăng ký đã bị hủy",
      body: (event) => `Đăng ký của bạn cho ${event} đã bị hủy.`,
      overdue: "Chúng tôi không nhận được thanh toán đúng hạn.",
      byOrganizers: "Ban tổ chức đã hủy đăng ký này.",
      byYou: "Bạn đã hủy đăng ký này.",
      mistake: "Nếu có nhầm lẫn hoặc bạn đã thanh toán, vui lòng liên hệ ban tổ chức.",
    },
    upcoming: {
      heading: "Sắp diễn ra",
      body: (event) => `${event} sắp diễn ra. Rất mong được gặp bạn.`,
      date: "Thời gian",
      place: "Địa điểm",
      qrHelp: "Mở đăng ký bên dưới và đưa mã QR tại lối vào.",
    },
  },
};
