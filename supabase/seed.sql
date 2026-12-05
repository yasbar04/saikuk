-- =============================================================================
-- STUDIO — Données de démonstration
-- Tout ce qui est marqué is_demo = true ou « [À compléter] » doit être remplacé
-- depuis l'espace /admin. Aucune donnée réelle (clients, artistes, références,
-- équipements du studio) n'est inventée ici.
-- =============================================================================

-- Paramètres --------------------------------------------------------------------
insert into public.site_settings (key, value, is_public) values
('studio', '{
  "name": "Saikuk",
  "logo_url": "/images/brand/logo-light.png",
  "tagline": "Votre son. Notre expertise.",
  "description": "Studio d''enregistrement, de mixage et de production musicale. Texte de démonstration à remplacer depuis l''administration.",
  "city": "[Ville à compléter]"
}', true),
('hero', '{
  "title_line1": "Votre son.",
  "title_line2": "Notre expertise.",
  "text": "Enregistrement, mixage, mastering et production dans un espace pensé pour les artistes. Réservez votre session en ligne, nous confirmons rapidement.",
  "image_url": "/images/saikuk/salle-podcast.webp",
  "image_mobile_url": null,
  "video_url": null,
  "poster_url": "/images/saikuk/salle-podcast.webp"
}', true),
('about', '{
  "title": "Un lieu dédié au son",
  "intro": "Présentation de démonstration. Décrivez ici l''identité du studio, son histoire et sa manière de travailler avec les artistes.",
  "pillars": [
    {"title": "Environnement", "text": "Un cadre calme et maîtrisé pour se concentrer sur la musique. [À compléter]"},
    {"title": "Expertise", "text": "Prise de son, mixage et direction artistique. [À compléter]"},
    {"title": "Espaces", "text": "Cabine d''enregistrement, régie et espace de production. [À compléter]"},
    {"title": "Accompagnement", "text": "De la première prise à la version finale, à votre rythme. [À compléter]"},
    {"title": "Installations", "text": "Traitement acoustique et chaîne d''écoute calibrée. [À compléter]"}
  ],
  "images": ["/images/saikuk/salle-mixage.webp", "/images/saikuk/salle-podcast.webp"]
}', true),
('contact', '{
  "address": "[Adresse du studio à compléter]",
  "phone": null,
  "email": null,
  "whatsapp": null,
  "instagram": null,
  "tiktok": null,
  "maps_query": null
}', true),
('timezone', '"Europe/Paris"', true),
('currency', '"MAD"', true),
('locale', '"fr-FR"', true),
('theme', '{"accent": "#FF4D1F"}', true),
('sections', '{"portfolio_enabled": false}', true),
('booking', '{
  "slot_step_minutes": 30,
  "duration_step_minutes": 60,
  "buffer_minutes": 15,
  "pending_expiry_minutes": 1440,
  "min_notice_minutes": 120,
  "max_days_ahead": 120,
  "max_participants": 8,
  "max_duration_minutes": 720,
  "max_pending_per_phone": 3,
  "reference_prefix": "SAIKUK",
  "default_country_code": "+33"
}', true),
('legal', '{
  "notice": "MENTIONS LÉGALES — modèle à compléter\n\nÉditeur du site : [Raison sociale], [forme juridique] au capital de [montant], immatriculée sous le numéro [SIREN/SIRET].\nSiège : [adresse].\nDirecteur de la publication : [nom].\nContact : [e-mail / téléphone].\n\nHébergement : Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, États-Unis.\nBase de données : Supabase, Inc.\n\nCe modèle doit être vérifié et complété avant la mise en ligne.",
  "privacy": "POLITIQUE DE CONFIDENTIALITÉ — modèle à compléter\n\nDonnées collectées : nom, téléphone, e-mail (facultatif), nom d''artiste (facultatif), description du projet (facultative), date et heure de la session.\n\nFinalité : traiter et confirmer votre demande de réservation. Base légale : mesures précontractuelles prises à votre demande.\n\nDestinataires : l''équipe du studio uniquement. Les demandes sont transmises au studio via WhatsApp Business (Meta). Si vous y consentez, vous pouvez recevoir la confirmation de votre réservation sur WhatsApp.\n\nDurée de conservation : les données des réservations terminées, refusées, annulées ou expirées sont anonymisées automatiquement après 24 mois.\n\nVos droits : accès, rectification, effacement, opposition, limitation et portabilité, en écrivant à [contact]. Vous pouvez également saisir la CNIL.\n\nCe modèle doit être vérifié et complété avant la mise en ligne.",
  "terms": "CONDITIONS DE RÉSERVATION — modèle à compléter\n\n1. Toute demande envoyée depuis le site est une demande de réservation : elle n''est définitive qu''après confirmation par le studio.\n2. Le créneau est réservé temporairement pendant 24 heures. Sans confirmation dans ce délai, la demande expire.\n3. Le prix affiché est une estimation calculée selon le tarif en vigueur ; il est confirmé par le studio. Aucun paiement en ligne : le règlement se fait au studio.\n4. Annulation : [conditions à compléter].\n5. Retard : [conditions à compléter].\n6. Le matériel du studio doit être utilisé avec soin ; toute dégradation pourra être facturée.\n\nCe modèle doit être vérifié et complété avant la mise en ligne."
}', true),
('seo', '{
  "title": "Saikuk — Studio d''enregistrement, mixage et production musicale",
  "description": "Studio d''enregistrement, salles DJ, plateau podcast, mixage et mastering. Réservez votre session en ligne.",
  "site_url": "https://www.nomdustudio.com",
  "og_image": "/images/og-default.jpg"
}', true),
('notifications', '{"customer_enabled": false}', false),
('privacy', '{"retention_months": 24}', false)
on conflict (key) do nothing;

-- Horaires d'ouverture (exemple) --------------------------------------------------
insert into public.opening_hours (day_of_week, opening_time, closing_time, is_closed) values
(1, '10:00', '22:00', false),
(2, '10:00', '22:00', false),
(3, '10:00', '22:00', false),
(4, '10:00', '22:00', false),
(5, '10:00', '23:00', false),
(6, '12:00', '23:00', false),
(7, '12:00', '20:00', true)
on conflict (day_of_week) do nothing;

-- Prestations et tarifs (en dirhams) ------------------------------------------------
-- tier_* : tarif dégressif appliqué à toute la session dès tier_min_duration minutes.
-- engineer_replaces_price : avec ingénieur, son tarif horaire remplace celui de la salle.
insert into public.services (id, name, description, pricing_type, price, tier_min_duration, tier_price,
  min_duration, max_duration, engineer_mode, engineer_hourly_price, engineer_replaces_price,
  booking_mode, cta_label, equipment_included, is_demo, display_order) values
('00000000-0000-4000-b000-000000000001', 'Studio d''enregistrement',
  'Chant, rap et production de beats, avec cabine et régie séparées.',
  'hourly', 500, 120, 450, 60, 480, 'optional', 800, true, 'slot', null, null, false, 1),
('00000000-0000-4000-b000-000000000002', 'Salle DJ – Pioneer XDJ-XZ',
  'Entraînement et préparation de sets DJ.',
  'hourly', 250, 120, 200, 60, 480, 'none', 0, false, 'slot', null,
  'Pioneer XDJ-XZ, enceintes Yamaha HS8', false, 2),
('00000000-0000-4000-b000-000000000003', 'Grand setup DJ',
  'Préparation de sets, avec la possibilité de filmer votre mix (tournage non compris).',
  'hourly', 600, 120, 500, 60, 480, 'none', 0, false, 'slot', null,
  '2 Pioneer CDJ-3000, 2 Pioneer CDJ-2000NXS2, table de mixage Pioneer DJM-V10, effets Pioneer RMX-1000, pédale Teile Revolo', false, 3),
('00000000-0000-4000-b000-000000000004', 'Plateau podcast',
  'Jusqu''à 4 voix, son et vidéo multicaméras.',
  'quote', 0, null, null, 60, 240, 'none', 0, false, 'slot', null, null, false, 4),
('00000000-0000-4000-b000-000000000005', 'Mixage et mastering',
  'Votre titre mixé et masterisé, prêt pour les plateformes.',
  'quote', 0, null, null, 60, 60, 'none', 0, false, 'request', 'Demander un devis', null, false, 5),
('00000000-0000-4000-b000-000000000006', 'Saikuk Record',
  'Production, accompagnement et sortie de projet.',
  'quote', 0, null, null, 60, 60, 'none', 0, false, 'request', 'Nous contacter', null, false, 6)
on conflict (id) do nothing;

-- Équipements du studio (photos fournies par le studio) ------------------------
insert into public.equipment (category, name, brand, model, description, image_url, is_demo, display_order) values
('Production', 'Contrôleur Ableton Push', 'Ableton', 'Push', 'Contrôleur de production et de performance pour Ableton Live.', '/images/saikuk/equipements/ableton-push.webp', false, 1),
('Production', 'Station MPC Live II', 'Akai Professional', 'MPC Live II', 'Station de production autonome à pads, pour composer sans ordinateur.', '/images/saikuk/equipements/akai-mpc-live-2.webp', false, 2),
('Claviers', 'Clavier maître MIDI', 'M-Audio', null, 'Clavier maître avec pads et contrôleurs assignables.', '/images/saikuk/equipements/m-audio-clavier.webp', false, 3),
('Microphones', 'Micro à condensateur', null, null, 'Micro de studio pour la prise de voix, avec suspension.', '/images/saikuk/equipements/micro-condensateur.webp', false, 4),
('Consoles DJ', 'Système DJ XDJ-XZ', 'Pioneer DJ', 'XDJ-XZ', 'Système DJ tout-en-un quatre voies.', '/images/saikuk/equipements/pioneer-xdj-xz.webp', false, 5),
('Interfaces audio', 'Interface Quantum 2626', 'PreSonus', 'Quantum 2626', 'Interface audio Thunderbolt pour enregistrer plusieurs sources à la fois.', '/images/saikuk/equipements/presonus-quantum-2626.webp', false, 6),
('Synthétiseurs', 'Synthétiseur de basse TD-3', 'Behringer', 'TD-3', 'Synthétiseur analogique de lignes de basse acides.', '/images/saikuk/equipements/behringer-td-3.webp', false, 7),
('Enceintes de monitoring', 'Moniteurs de studio HS8', 'Yamaha', 'HS8', 'Enceintes de monitoring actives 8 pouces pour une écoute fidèle.', '/images/saikuk/equipements/yamaha-hs8.webp', false, 8);

-- Galerie de démonstration ------------------------------------------------------------
insert into public.gallery (image_url, alt_text, category, is_demo, display_order) values
('/images/saikuk/salle-podcast.webp', 'Salle de podcast : fauteuils en cuir rouge, tapis berbère et lumière chaude', 'Espaces', false, -2),
('/images/saikuk/salle-mixage.webp', 'Salle de mixage : platines DJ sur un meuble en mosaïque rouge et blanche', 'Espaces', false, -1),
('/images/demo/gallery-1.webp', 'Photo de démonstration — Régie avec console et écoutes de proximité', 'Régie', true, 1),
('/images/demo/gallery-2.webp', 'Photo de démonstration — Console numérique éclairée en bleu', 'Équipements', true, 2),
('/images/demo/gallery-3.webp', 'Photo de démonstration — Salle de prise avec batterie, lumière chaude', 'Espaces', true, 3),
('/images/demo/gallery-4.webp', 'Photo de démonstration — Contrôleur DJ dans la pénombre', 'Équipements', true, 4),
('/images/demo/gallery-5.webp', 'Photo de démonstration — Casque de studio posé sur un tissu noir', 'Équipements', true, 5),
('/images/demo/gallery-6.webp', 'Photo de démonstration — Console de mixage dans la pénombre', 'Régie', true, 6);
