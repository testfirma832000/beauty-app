// Start-Preisliste. Wird nur beim allerersten Öffnen übernommen;
// danach gelten die in der App bearbeiteten Behandlungen.

export const SEED_CATEGORIES = [
  { id: 'beauty', de: 'Beauty & Skin', en: 'Beauty & Skin' },
  { id: 'luxury', de: 'Luxury', en: 'Luxury' },
  { id: 'advanced', de: 'Advanced Skin', en: 'Advanced Skin' },
  { id: 'extras', de: 'Beauty Extras', en: 'Beauty Extras' },
  { id: 'browlash', de: 'Brow & Lash', en: 'Brow & Lash' },
  { id: 'waxher', de: 'Waxing for Her', en: 'Waxing for Her' },
  { id: 'waxhim', de: 'Waxing for Him', en: 'Waxing for Him' },
  { id: 'foot', de: 'Foot Care', en: 'Foot Care' },
  { id: 'makeup', de: 'Make-up & Beauty Looks', en: 'Make-up & Beauty Looks' },
];

// [Kategorie, Preis in Cent, Minuten, Name de, Name en, Beschreibung de, Beschreibung en]
const ROWS = [
  ['beauty', 7800, 90, 'The Classic Glow', '',
    'Die klassische Gesichtsbehandlung. Individuell auf Hauttyp und aktuellen Hautzustand abgestimmt. Inklusive Reinigung, Peeling, Ausreinigung, Wirkstoffampulle, entspannender Gesichts- & Nackenmassage, Maske und typgerechter Abschlusspflege.',
    'The classic facial, tailored to skin type and current skin condition. Includes cleansing, exfoliation, extraction, active ampoule, relaxing face & neck massage, mask and finishing care.'],
  ['beauty', 6200, 60, 'Deep Clean Skin', '',
    'Reinheit und Balance. Tiefenreinigungsbehandlung für die unreine, fettige und pflegebedürftige Haut. Inklusive Reinigung, Enzympeeling, Ausreinigung, hautberuhigender oder tiefenreinigender Ampulle und Maske, Abschlusspflege.',
    'Clarity and balance. Deep-cleansing treatment for blemished, oily skin in need of care. Includes cleansing, enzyme peel, extraction, soothing or deep-cleansing ampoule and mask, finishing care.'],
  ['beauty', 7000, 60, 'AHA Glow', '',
    'Neue Strahlkraft für die Haut. Inklusive Reinigung, AHA-Peeling, Ausreinigung, hautberuhigender oder tiefenreinigender Ampulle und Maske, Abschlusspflege.',
    'New radiance for the skin. Includes cleansing, AHA peel, extraction, soothing or deep-cleansing ampoule and mask, finishing care.'],
  ['beauty', 8500, 75, 'Hydro Glow Boost', '',
    'Maximale Feuchtigkeit für durstige Haut. Intensive Behandlung für besonders trockene und feuchtigkeitsarme Haut. Inklusive Reinigung, Peeling, Ausreinigung, Hydra-Boost-Ampulle, Hydro-Glow-Maske, pflegender Augenpads, Gesichts- und Nackenmassage mit Cryoglobes, Abschlusspflege.',
    'Maximum moisture for thirsty skin. Intensive treatment for very dry and dehydrated skin. Includes cleansing, exfoliation, extraction, Hydra Boost ampoule, Hydro Glow mask, eye pads, face and neck massage with cryo globes, finishing care.'],
  ['beauty', 9000, 75, 'Hyaluronic Active+', '',
    'Intensive Feuchtigkeit. Verwöhnende Wirkstoffbehandlung für feuchtigkeits- und lipidarme Haut mit verschiedenen Hyaluronsäuren und pflegenden Lipiden. Inklusive Reinigung, Peeling, Ausreinigung, Hyaluronic-Active+-Ampulle und -Maske, Gesichts- und Nackenmassage, Hyaluron-Augenpads, Abschlusspflege.',
    'Intensive moisture. Pampering active treatment for skin lacking moisture and lipids, with several hyaluronic acids and nourishing lipids. Includes cleansing, exfoliation, extraction, Hyaluronic Active+ ampoule and mask, face and neck massage, hyaluronic eye pads, finishing care.'],
  ['beauty', 9800, 75, 'Face Relax Ritual', '',
    '& Ampoule Power Treatment. Luxuriöse Gesichtsbehandlung mit sanfter Reinigung, warmen Kompressen, drei hochkonzentrierten Wirkstoffampullen, einer Wirkstoffmaske, entspannender Gesichts- und Nackenmassage sowie Abschlusspflege.',
    '& Ampoule Power Treatment. Luxurious facial with gentle cleansing, warm compresses, three highly concentrated ampoules, an active mask, relaxing face and neck massage and finishing care.'],
  ['beauty', 10500, 90, 'Skin Renewal', '',
    'Vitamin C & Retinol für neue Leuchtkraft und ein verfeinert wirkendes Hautbild. Inklusive Reinigung, Peeling, Ausreinigung, Vitamin-C- & Retinol-Booster, Gesichts- und Nackenmassage, Vitamin-C-Collagen-Maske, pflegender Augenpads und Abschlusspflege.',
    'Vitamin C & retinol for new luminosity and a refined-looking complexion. Includes cleansing, exfoliation, extraction, vitamin C & retinol booster, face and neck massage, vitamin C collagen mask, eye pads and finishing care.'],
  ['beauty', 2000, 0, 'On Top: LED-Rotlicht & Vliesmaske', 'On Top: LED red light & sheet mask',
    'Bio-Cellulose-Vliesmaske in Kombination mit LED-Rotlichttherapie zur Beruhigung und Unterstützung der natürlichen Hautregeneration.',
    'Bio-cellulose sheet mask combined with LED red light therapy to soothe the skin and support its natural regeneration.'],

  ['luxury', 11500, 90, 'Golden Luxury', '',
    'Exklusive Caviar-Gold-Behandlung für anspruchsvolle, reife und empfindliche Haut. Inklusive Reinigung, Peeling, Ausreinigung, Caviar-Gold-Ampulle und -Maske, Peptide-Augenpads und Abschlusspflege.',
    'Exclusive caviar gold treatment for demanding, mature and sensitive skin. Includes cleansing, exfoliation, extraction, caviar gold ampoule and mask, peptide eye pads and finishing care.'],
  ['luxury', 12200, 90, 'Stem Cell Supreme', '',
    'Exklusive Anti-Aging-Behandlung mit pflanzlichen Argan-Stammzellenextrakten für mehr Elastizität, Spannkraft und ein sichtbar frischeres Hautbild. Inklusive Reinigung, Peeling, Ausreinigung, Stammzellen-Booster, Gesichts- und Nackenmassage, Regenerationsmaske, Peptide-Augenpads, Abschlusspflege.',
    'Exclusive anti-ageing treatment with plant-based argan stem cell extracts for more elasticity, firmness and a visibly fresher complexion. Includes cleansing, exfoliation, extraction, stem cell booster, face and neck massage, regenerating mask, peptide eye pads, finishing care.'],
  ['luxury', 11000, 90, 'MALU WILZ Monatsbehandlung', 'MALU WILZ treatment of the month',
    'Jeden Monat eine neue, liebevoll ausgewählte Behandlung aus der Behandlungswelt von MALU WILZ mit besonderen Pflegehighlights und kleinen Überraschungen.',
    'A new, lovingly selected treatment from the world of MALU WILZ every month, with special care highlights and little surprises.'],

  ['advanced', 13800, 75, 'La Fontaine', '',
    '3-in-1-Technologie aus Makroexfoliation, Mikrovibration und LED-Lichttherapie für ein verfeinertes, ebenmäßigeres Hautbild. Besonders geeignet bei feinen Linien, vergrößerten Poren, Pigmentverschiebungen, Narben und unebenem Hautbild.',
    '3-in-1 technology of macro-exfoliation, micro-vibration and LED light therapy for refined, more even skin. Especially suitable for fine lines, enlarged pores, pigmentation, scars and uneven skin.'],
  ['advanced', 17500, 90, 'Double Glow', '',
    'La Fontaine und Fruchtsäure. Exklusive Kombination zweier aufeinander abgestimmter Behandlungsmethoden für noch intensivere Pflegeergebnisse.',
    'La Fontaine and fruit acid. Exclusive combination of two coordinated treatment methods for even more intensive results.'],
  ['advanced', 12500, 75, 'Microneedling', '',
    'Inkl. Lichttherapie und Wirkstoffbooster. Behandlung zur Anregung der natürlichen Kollagenbildung und Verfeinerung des Hautbildes. Ideal für reife, müde, großporige und regenerationsbedürftige Haut sowie bei feinen Linien, Pigmentverschiebungen und Narben.',
    'Incl. light therapy and active booster. Stimulates natural collagen production and refines the skin. Ideal for mature, tired, large-pored skin in need of regeneration as well as fine lines, pigmentation and scars.'],
  ['advanced', 6000, 0, 'VISIA® Gen7', '',
    'Detaillierte, computergestützte Hautanalyse als Grundlage für einen individuell abgestimmten Behandlungs- und Pflegeplan. Nur an bestimmten Tagen im Jahr buchbar.',
    'Detailed, computer-aided skin analysis as the basis for an individual treatment and care plan. Only bookable on certain days of the year.'],

  ['extras', 1000, 0, 'Wirkstoffmaske', 'Active mask'],
  ['extras', 800, 0, 'Wirkstoffmaske für die Augen', 'Active eye mask'],
  ['extras', 500, 0, 'Jede weitere Ampulle in der Behandlung', 'Each additional ampoule during treatment'],
  ['extras', 2000, 0, 'Modellage', 'Modelling mask'],

  ['browlash', 1400, 0, 'Augenbrauen färben', 'Eyebrow tinting'],
  ['browlash', 1000, 0, 'Augenbrauenkorrektur', 'Eyebrow shaping'],
  ['browlash', 5000, 0, 'Browlifting ohne Färben', 'Brow lift without tint'],
  ['browlash', 5500, 0, 'Browlifting mit Färben', 'Brow lift with tint'],
  ['browlash', 1600, 0, 'Wimpern färben', 'Eyelash tinting'],
  ['browlash', 6500, 0, 'Lashlifting inkl. Färben', 'Lash lift incl. tint'],
  ['browlash', 11000, 0, 'Kombipaket Brow- & Lashlifting', 'Brow & lash lift combo'],
  ['browlash', 8000, 0, 'Korean Lash Lifting', 'Korean lash lift'],

  ['waxher', 1000, 0, 'Stirn', 'Forehead'],
  ['waxher', 1000, 0, 'Augenbrauen', 'Eyebrows'],
  ['waxher', 800, 0, 'Oberlippe', 'Upper lip'],
  ['waxher', 800, 0, 'Kinn', 'Chin'],
  ['waxher', 1500, 0, 'Wangen', 'Cheeks'],
  ['waxher', 1500, 0, 'Achseln', 'Underarms'],
  ['waxher', 1200, 0, 'Bauchlinie', 'Stomach line'],
  ['waxher', 2000, 0, 'Bikinilinie', 'Bikini line'],
  ['waxher', 2500, 0, 'Bikinizone komplett', 'Full bikini'],
  ['waxher', 3000, 0, 'Beine Unterschenkel', 'Lower legs'],
  ['waxher', 5500, 0, 'Beine komplett', 'Full legs'],

  ['waxhim', 2500, 0, 'Brust', 'Chest'],
  ['waxhim', 2000, 0, 'Achseln', 'Underarms'],
  ['waxhim', 1500, 0, 'Nacken', 'Neck'],
  ['waxhim', 5500, 0, 'Rücken komplett', 'Full back'],

  ['foot', 3250, 0, 'Pediküre inkl. Fußbad', 'Pedicure incl. foot bath'],
  ['foot', 800, 0, 'Fußpeeling', 'Foot scrub'],
  ['foot', 1000, 0, 'Nagellack einfarbig', 'Nail polish, one colour'],
  ['foot', 2500, 0, 'Shellac', ''],
  ['foot', 3000, 0, 'French Gel', ''],
  ['foot', 2500, 20, 'Massage', ''],

  ['makeup', 18000, 0, 'Wedding Glow', '',
    'Individuell abgestimmtes Braut-Make-up, das die natürliche Schönheit unterstreicht. Inklusive persönlicher Beratung, Probeschminken, pflegender Hautvorbereitung und Braut-Make-up am Hochzeitstag.',
    'Individually tailored bridal make-up that enhances natural beauty. Includes personal consultation, trial make-up, skin preparation and bridal make-up on the wedding day.'],
  ['makeup', 4000, 0, 'Daily Glow', '',
    'Frischer, harmonischer Look für jeden Anlass. Inklusive Hautvorbereitung, Grundierung, Blush, natürlichem Augen- und Lippen-Make-up, Betonung der Augenbrauen sowie abschließender Fixierung.',
    'Fresh, harmonious look for any occasion. Includes skin preparation, foundation, blush, natural eye and lip make-up, brow definition and setting.'],
];

export const seedTreatments = () => ROWS.map(([cat, cents, min, de, en, dde = '', den = ''], i) =>
  ({ id: 's' + (i + 1), cat, cents, min, de, en, dde, den }));

// Vorlagen für Ausgaben; in der App bearbeitbar
export const seedShops = () => [['dm', 'material'], ['Rossmann', 'material'], ['Lidl', 'material'], ['Aldi', 'material'], ['Rewe', 'material'], ['Edeka', 'material'], ['Amazon', 'material']]
  .map(([name, cat], i) => ({ id: 'shop' + (i + 1), name, cat, pay: '' }));

export const EXPENSE_CATS = {
  material: ['Material & Produkte', 'Supplies & products'],
  rent: ['Miete & Nebenkosten', 'Rent & utilities'],
  equipment: ['Geräte & Einrichtung', 'Equipment & furnishing'],
  marketing: ['Werbung', 'Marketing'],
  training: ['Fortbildung', 'Training'],
  travel: ['Fahrtkosten', 'Travel'],
  office: ['Büro & Software', 'Office & software'],
  insurance: ['Versicherung & Gebühren', 'Insurance & fees'],
  vat: ['Umsatzsteuer ans Finanzamt', 'VAT paid to tax office'],
  other: ['Sonstiges', 'Other'],
};
