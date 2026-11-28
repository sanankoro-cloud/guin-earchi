export interface GlossaryEntry {
  id: string;
  title: string;
  summary: string;
  impact: string;
  example: string;
}

export const ARCHITECT_GLOSSARY: Record<string, GlossaryEntry> = {
  allege: {
    id: 'allege',
    title: 'Qu’est-ce qu’une allège ?',
    summary:
      'L’allège est la partie de mur située entre le sol fini et le bas d’une fenêtre. Une allège de 0 m correspond à une baie vitrée ou porte-fenêtre descendant jusqu’au sol.',
    impact:
      'Impact devis & lumière : plus l’allège est basse, plus le vitrage est grand, ce qui augmente la luminosité (RE2020) et réduit la surface de mur à enduire.',
    example: 'Repère : 0,90 m pour une fenêtre standard · 1,10 m en salle de bain · 0,00 m pour une baie vitrée.',
  },
  hsp: {
    id: 'hsp',
    title: 'Hauteur Sous Plafond (HSP)',
    summary:
      'Distance verticale nette entre le revêtement de sol fini et le plafond.',
    impact:
      'Impact devis : augmenter la HSP accroît la surface de murs porteurs, d’isolation, de peinture et le volume d’air à chauffer (Watts / BTU).',
    example: 'Repère : 2,50 m standard en construction neuve · 2,70 m à 3,00 m pour un séjour spacieux.',
  },
  mur_porteur: {
    id: 'mur_porteur',
    title: 'Mur porteur extérieur',
    summary:
      'Mur épais formant l’enveloppe du bâtiment. Il reprend le poids de la charpente et assure l’isolation thermique principale.',
    impact:
      'Impact devis : chiffré au m² net (parpaing, brique monomur ou ossature bois), après déduction automatique de toutes les fenêtres et portes.',
    example: 'Épaisseur courante : 20 cm de structure + 14 à 16 cm d’isolant.',
  },
  cloison: {
    id: 'cloison',
    title: 'Cloison de distribution intérieure',
    summary:
      'Paroi légère séparant deux pièces mitoyennes. Elle ne porte pas la toiture et peut être déplacée plus facilement.',
    impact:
      'Impact devis : constituée de plaques de plâtre (BA13) sur ossature métallique avec laine acoustique. Déduite automatiquement là où deux pièces se touchent.',
    example: 'Épaisseur courante : 72 mm (placostil standard) ou 98 mm (acoustique renforcée).',
  },
  fenetre: {
    id: 'fenetre',
    title: 'Fenêtre & Apport RE2020',
    summary:
      'Ouverture vitrée posée sur un mur avec une allège. La réglementation RE2020 impose une surface vitrée totale d’au moins 1/6 (16,7%) de la surface habitable.',
    impact:
      'Impact devis : le moteur déduit sa surface du gros œuvre et de la peinture, et ajoute la fourniture + pose de la menuiserie.',
    example: 'Format courant : 1,20 m × 1,25 m (chambre) ou 1,40 m × 1,30 m.',
  },
  baie_vitree: {
    id: 'baie_vitree',
    title: 'Baie vitrée coulissante',
    summary:
      'Grande ouverture vitrée allant jusqu’au sol (allège 0 m), idéale côté Sud ou Ouest pour capter la chaleur solaire gratuite en hiver.',
    impact:
      'Impact devis : poste menuiserie plus élevé qu’une fenêtre classique, mais réduit les besoins de chauffage et sécurise la conformité RE2020.',
    example: 'Format courant : 2,40 m à 3,00 m de large × 2,15 m de haut.',
  },
  porte_ext: {
    id: 'porte_ext',
    title: 'Porte d’entrée & Débattement',
    summary:
      'Porte isolée donnant sur l’extérieur. L’arc de cercle dessiné sur le plan 2D représente l’espace nécessaire à l’ouverture du battant.',
    impact:
      'Impact devis : comprend le bloc-porte sécurisé haute performance thermique et la déduction du mur correspondant.',
    example: 'Largeur réglementaire PMR : 0,90 m minimum de passage utile (bloc 0,95 m à 1,00 m).',
  },
  porte_int: {
    id: 'porte_int',
    title: 'Porte intérieure & Passage',
    summary:
      'Porte reliant deux pièces intérieures. Son arc de cercle indique le sens d’ouverture pour vérifier qu’aucun meuble ne gêne.',
    impact:
      'Impact devis : déduit automatiquement les longueurs de plinthes au sol et la surface de peinture sur les deux faces.',
    example: 'Largeur standard : 0,83 m à 0,90 m (0,80 m possible pour WC/SDB).',
  },
  plinthes: {
    id: 'plinthes',
    title: 'Plinthes (mètres linéaires)',
    summary:
      'Bande de finition (carrelage, bois ou médium) posée en bas des murs pour protéger contre les chocs et masquer le joint du sol.',
    impact:
      'Impact devis : calculées automatiquement sur tout le périmètre de la pièce, en retirant la largeur des portes et baies vitrées.',
    example: 'Unité : ml (mètre linéaire).',
  },
  murs_nets: {
    id: 'murs_nets',
    title: 'Murs bruts vs Murs nets (Déductions)',
    summary:
      'Surface totale des murs moins la surface exacte des fenêtres, baies et portes qui s’y trouvent.',
    impact:
      'Impact devis : évite de payer pour de la peinture, du plâtre ou des briques là où il y a du vitrage ou une porte.',
    example: 'Une baie de 2,40 × 2,15 m retire 5,16 m² de mur à enduire et peindre.',
  },
  exposition_btu: {
    id: 'exposition_btu',
    title: 'Exposition solaire & Dimensionnement BTU',
    summary:
      'Orientation principale des fenêtres d’une pièce (Sud, Est, Ouest, Nord). Le Nord perd plus de chaleur ; le Sud profite des apports solaires.',
    impact:
      'Impact devis : ajuste la puissance de chauffage nécessaire en Watts et en BTU/h pour dimensionner vos radiateurs ou votre pompe à chaleur.',
    example: '1 000 W ≈ 3 412 BTU/h.',
  },
  pas_aimantation: {
    id: 'pas_aimantation',
    title: 'Pas d’aimantation & Blocs magnétiques',
    summary:
      'Précision de la grille lorsque vous déplacez ou redimensionnez une pièce. Les murs se collent automatiquement bord à bord.',
    impact:
      'Astuce : utilisez 0,25 m pour esquisser vite votre plan, puis passez à 0,10 m pour affiner une cloison ou un couloir.',
    example: 'Réglage : 0,25 m (standard) ou 0,10 m (fin).',
  },
};
