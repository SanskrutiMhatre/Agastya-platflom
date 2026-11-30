// What a new JSG document's ancillary pages start with (owner's request of 2026-11-30): the wording of the ancillary pages of the owner's two sample books
// (manual format/JSG_FORMAT/DT0311_U0110_IFBF_R0.pdf, the User Handbook, and DT0311_U0500_IFBF_R0.pdf, the ISPL). Everything here is ordinary document content:
// the author edits it, adds to it or deletes it under "Ancillary pages". Clear spelling slips of the samples are corrected ("de-lunching", "far blank").
//
// Not taken from the samples: the signature and amendment tables (empty there too), the photographs, and the contract's own numbers (A/T or S/O, NSN, dates).

export const UHB_CERTIFICATE = 'Certified that this document no. <b>{docNo}</b> contains {total} pages which have been serially numbered from (i) to ({frontLast}) as ancillary pages and from 1 to {mainLast} as main content.';

export const UHB_WARNING: string[] = [
  'Do not launch and use the bridge near heavy water discharge dams.',
  'Operating sequence given in the ‘User Handbook’ to be strictly followed.',
  'Do’s and Don’ts to be followed strictly.',
  'Anchoring of the bridge at both the banks of the water body to be done on a harder ground.',
  'Before launching the bridge it is to be confirmed that the water current is not more than 3 knot.',
  'Do not launch the bridge while hyacinth / water plants / wooden logs / dead animals flowing in the water.',
  'Wear life jacket while launching / de-launching the bridge.',
  'Make sure bridge joints are in locked condition before pushing forward during launching.',
  'Make sure suspender rope (Garware rope 2 m and 3m) and main rope are properly anchored.',
];

/** `heading` = the centred blue sub-heading. */
export const UHB_DEMOLITION: Array<{ text: string; heading?: boolean }> = [
  { text: 'The demolition procedure outlined below will be used to prevent the enemy from using or salvaging the equipment. Demolition of the equipment will be held only on order of the commanding officer.' },
  { text: 'METHOD OF DESTRUCTION', heading: true },
  { text: 'Use any or all the following methods to destroy the equipment.' },
  { text: 'a) Blast on pontoons using explosive.' },
  { text: 'b) Damage the main assemblies, anchoring points and bridge joints using sledge hammer.' },
  { text: 'c) Cut / destroy anchoring points and bridge joints.' },
];

/** One line prints as the single page the sample has. */
export const UHB_FIRST_AID: string[] = ['Not applicable for this system.'];

export const UHB_ABBREVIATIONS: Array<[string, string]> = [
  ['AISI', 'American Iron and Steel Institute'], ['ASME', 'American Society of Mechanical Engineers'], ['AWS', 'American Welding Society'],
  ['BIS', 'Bureau of Indian Standards'], ['DP', 'Dye Penetrant'], ['IFBF', 'Infantry Foot Bridge Floating'], ['IS', 'Indian Standards'],
  ['LCD', 'Liquid Crystal Display'], ['LED', 'Light Emitting Diode'], ['MIG', 'Metal Inert Gas'], ['OBM', 'Out Board Motor'],
  ['OEM', 'Original Equipment Manufacturer'], ['PU', 'Polyurethane'], ['TIG', 'Tungsten Inert Gas'], ['UHMPE', 'Ultra-High Molecular Weight Polyethylene'],
];

/** The ISPL sample's list is the handbook's with the same fourteen general entries and the equipment's own. */
export const ISPL_ABBREVIATIONS: Array<[string, string]> = UHB_ABBREVIATIONS;

export const UHB_PREFACE: string[] = [
  'This manual provides information required by the Engineer units for operations, upkeep, fault diagnosing and rectification of the equipment at site. It is prepared as a compendium containing the required information to accept, operate and maintain the equipment. It is aimed to assist the users of the equipment in getting acquainted with, learning about, and as a day to day operating log of a given set.',
  'Though this manual covers main aspects of the equipment to understand capabilities, limitations, and ways to operate it, is not a supplement for on-the-job training and for assessing functional serviceability of the equipment. It is recommended to have formal training and practice before the equipment is entrusted to a completely new operating crew. Systems have been described to understand the way systems function and not merely to perform drills, so that through experience gained, users can suggest improvement besides commenting on shortcomings.',
  'In designing the layout of the handbook, effort has been made to simplify the textural contents for the first-time reader by adopting suitable colours, fonts and formats.',
];

export const UHB_DOS: string[] = [
  'Make sure bridge is launched / de-launched and being used under strict supervision of commander.',
  'Before bridge launching, always pre-check bridging stores for defects if any.',
  'Always wear life jacket while launching / de-launching and crossing the bridge.',
  'Record and maintain a log book with signature of commanding officer after every launch / de-launch.',
  'Distribute the crew and their individual tasks before launching / de-launching operation.',
  'Select bridge launching site away from a dam / water release facility.',
  'Measure the water current at the site where the bridge needs to be launched by using water current meter. Make sure that the water current is less than 3 knot.',
  'Maintain the equipment as per maintenance manual.',
  'Maintain a minimum distance of 2.5 m between two personnel while using the bridge.',
  'Make sure maximum of 1 person per Pontoon at any given time.',
  'Make sure that the water gap is not more than 100 m by using distance measuring instrument.',
  'Make sure that the temperature is in a range of Minimum 0 °C to Maximum 45 °C (and water is flowing).',
  'Make sure that the main anchor rope is above (approx. 1m) water surface so that rope doesn’t dip inside the water to avoid unwanted load addition for the bridge which may damage the bridge.',
  'Make sure main rope is properly anchored and positioned at bridge upstream side and suspender ropes (Garware rope 2 m and 3m) are attached with main rope and pontoons.',
  'Position anchor plates in V shape and winch with spikes away from bank edges in hard soil (at a distance approx. 5 m or more as per availability of hard soil).',
  'Make sure bridge joints are in locked condition before pushing forward during launching.',
  'Make sure placing safety net, safety rope across the gap at bridge down-stream and a safety boat with suitable nos. of rescue crew members.',
  'Make sure to use protecting guard while transportation of Pontoon.',
  'Always depute trained personnel at bridge anchoring points with necessary tools with them and do not leave the bridge un-attended in launched condition at any point of time.',
  'Always depute trained personnel for launching and de-launching the bridge.',
  'Fully launched bridge to be kept deployed maximum for 12 hours and intermittent check (approx. 30 mins interval) for water current and anchoring points to be carried out.',
  'At regular interval clear any obstructions like water plants, polythene items etc. which generally flow in water and may get stuck in front of pontoon, using obstruction clearing rod.',
  'Use protecting guard during handling of pontoons.',
  'Always use minimum 8 nos. of spikes with each anchor plate at far bank and anchor winch adequate spikes at home bank.',
];

export const UHB_DONTS: string[] = [
  'Do not launch the bridge if hyacinth / water plants / wooden logs / dead animals flowing in the water and water current is beyond 3 knot.',
  'Do not launch the bridge at a site where bank height is more than 2 m from water level.',
  'Do not leave the bridge un-attended in launched condition at any point of time.',
  'Do not launch the bridge with defective bridging components.',
];

export const UHB_IMPORTANT: string[] = [
  'Make sure bridge is launched / de-launched and being used under strict supervision of commander.',
  'Before bridge launching, always pre-check bridging components for defects if any.',
  'Always wear life jacket while launching / de-launching and crossing the bridge.',
  'Record and maintain a log book with signature of commanding officer after every launch / de-launch.',
  'Distribute the crew and their individual tasks before launching / de-launching operation.',
  'Select bridge launching site away from a dam / water release facility.',
  'Measure the water current at the site where the bridge needs to be launched by using water current meter. Make sure that the water current is less than 3 knot.',
  'Maintain the equipment as per maintenance manual.',
  'Maintain a minimum distance of 2.5 m between two personnel while crossing over the bridge.',
  'Make sure maximum of 1 person per Pontoon at any given time during bridge crossing.',
  'Make sure that the water gap is not more than 100 m by using distance measuring instrument.',
  'Make sure that the temperature is in a range of Minimum 0 °C (and water is flowing) to Maximum 45 °C.',
  'Make sure that the main anchor rope is above (approx. 1m) water surface so that rope doesn’t dip inside the water to avoid unwanted load addition for the bridge which may damage the bridge.',
  'Make sure main rope is properly anchored and positioned at bridge upstream side and suspender ropes (Garware rope 2 m and 3m) are attached with main rope and pontoons.',
  'Position anchor plates in V shape and winch with spikes away from bank edges in hard soil (at a distance approx. 5 m or more as per availability of hard soil).',
  'Make sure bridge joints are in locked condition before pushing forward during launching.',
  'Make sure placing of safety net, safety rope across the gap at bridge down-stream and a safety boat with suitable nos. of rescue crew members.',
  'Make sure to use protecting guard while transportation of Pontoon.',
  'Always depute trained personnel at bridge anchoring points with necessary tools with them and do not leave the bridge un-attended in launched condition at any point of time.',
  'Always depute trained personnel for launching and de-launching the bridge.',
  'Fully launched bridge to be kept deployed maximum for 12 hours only and intermittent check (approx. 30 minutes’ interval) for water current and anchoring points to be carried out.',
  'At regular interval clear any obstructions like water plants, polythene items etc. which generally flow in water and may get stuck in front of pontoon, using obstruction clearing rod.',
  'Do not launch the bridge if hyacinth / water plants / wooden logs / dead animals flowing in the water and water current is beyond 3 knot.',
  'Do not launch the bridge at a site where bank height is more than 2 m from water level.',
  'Do not leave the bridge un-attended in launched condition at any point of time.',
  'Do not launch the bridge with defective bridging stores.',
];
