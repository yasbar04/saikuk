import type { BookingStatus } from './types';

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
  completed: 'Terminée',
  expired: 'Expirée',
};

export const ALL_STATUSES = Object.keys(STATUS_LABELS) as BookingStatus[];

/** Messages lisibles pour les erreurs métier renvoyées par l'API. */
export const ERROR_MESSAGES: Record<string, string> = {
  slot_unavailable: "Ce créneau vient d'être réservé. Merci d'en choisir un autre.",
  slot_blocked: "Ce créneau n'est pas disponible.",
  outside_opening_hours: "Ce créneau n'est plus proposé. Merci d'en choisir un autre.",
  too_many_pending: 'Vous avez déjà plusieurs demandes en attente. Le studio vous recontactera rapidement.',
  service_unavailable: "Cette prestation n'est plus disponible.",
  booking_not_found: 'Réservation introuvable.',
  already_in_status: 'La réservation a déjà ce statut.',
  invalid_transition: "Ce changement de statut n'est pas autorisé.",
  booking_expired: 'Cette demande a expiré. Confirmez-la avec une nouvelle vérification de disponibilité.',
  conflicts_with_booking: 'Ce blocage chevauche une réservation active.',
  invalid_range: 'Période invalide.',
  invalid_duration: 'Durée invalide.',
  invalid_option: 'Option invalide pour cette prestation.',
  too_many_participants: 'Nombre de participants trop élevé.',
  captcha_failed: 'La vérification anti-robot a échoué. Merci de réessayer.',
  rate_limited: 'Trop de tentatives. Merci de patienter une minute.',
  validation_error: 'Certaines informations sont invalides.',
  unauthorized: 'Authentification requise.',
  forbidden: 'Accès refusé.',
  not_found: 'Ressource introuvable.',
  storage_not_configured: "Le stockage de fichiers n'est pas configuré.",
  invalid_file: 'Fichier refusé (formats acceptés : WebP, AVIF, JPEG, PNG, MP4, WebM).',
  server_error: 'Une erreur est survenue. Merci de réessayer.',
};
