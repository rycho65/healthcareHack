/*
FILE DESCRIPTION
----------------
Static configuration for the doctor dataset pipeline. No logic lives here.

INSTITUTIONS  Manhattan hospital systems. Each has the public page listing the
              insurance it accepts and the street addresses of its buildings,
              which is how a doctor is matched to an institution, and the zip codes
              those buildings are in, which is where we search for doctors.
CARRIERS      The canonical insurance names. Every Doctor.insurance entry is one
              of these names, so Patient.insurance should use them too.
SPECIALTIES   The specialties we collect. "label" is what gets stored in
              Doctor.specialty; "search" is the term the NPI Registry understands.
*/

export const INSTITUTIONS = [
  {
    name: "NewYork-Presbyterian",
    insuranceUrl: "https://www.nyp.org/patients-visitors/paying-for-care/hospital-participating-plans",
    zips: ["10032", "10034", "10065", "10021", "10038", "10019"],
    addresses: [
      // Columbia University Irving Medical Center campus
      /^(622|630|710) W 168TH/, /^(161|173|177|180) FORT WASHINGTON/, /^(3959|5141) BROADWAY/, /^51 W 51ST/, /^635 W 165TH/,
      // Weill Cornell campus and Lower Manhattan Hospital
      /^525 E 68TH/, /^(505|520) E 70TH/, /^(1300|1305) YORK/, /^425 E 61ST/, /^428 E 72ND/, /^(156|170) WILLIAM/,
    ],
  },
  {
    name: "NYU Langone Health",
    insuranceUrl: "https://nyulangone.org/care-services/urgent-care/accepted-insurance-plans-for-urgent-care-at-nyu-langone",
    zips: ["10016", "10003", "10017"],
    addresses: [/^(530|550|560) (1ST|FIRST) AVE/, /^240 E 38TH/, /^333 E 38TH/, /^301 E 17TH/, /^160 E 34TH/, /^145 E 32ND/, /^222 E 41ST/],
  },
  {
    name: "Memorial Sloan Kettering Cancer Center",
    insuranceUrl: "https://www.mskcc.org/insurance-assistance/insurance-information/insurance-plans",
    zips: ["10065", "10021", "10022"],
    addresses: [/^1275 YORK/, /^300 E 66TH/, /^160 E 53RD/, /^530 E 74TH/, /^205 E 64TH/, /^16 E 60TH/, /^641 LEXINGTON/],
  },
  {
    name: "Hospital for Special Surgery",
    insuranceUrl: "https://www.hss.edu/patient-care/paying-for-care/insurance",
    zips: ["10021"],
    addresses: [/^535 E 70TH/, /^523 E 72ND/, /^541 E 71ST/, /^475 E 72ND/],
  },
];

// "pattern" is what to look for on an institution's insurance page.
export const CARRIERS = [
  { name: "Medicare", pattern: /\bmedicare\b/i },
  { name: "Medicaid", pattern: /\bmedicaid\b/i },
  { name: "Aetna", pattern: /\baetna\b/i },
  { name: "Anthem Blue Cross Blue Shield", pattern: /\b(anthem|empire b|blue ?cross|bcbs)/i },
  { name: "Cigna", pattern: /\bcigna\b/i },
  { name: "UnitedHealthcare", pattern: /\b(united ?health ?care|oxford)\b/i },
  { name: "EmblemHealth", pattern: /\b(emblem|ghi|hip)\b/i },
  { name: "Fidelis Care", pattern: /\bfidelis\b/i },
  { name: "Healthfirst", pattern: /\bhealth ?first\b/i },
  { name: "MetroPlusHealth", pattern: /\bmetro ?plus/i },
  { name: "1199SEIU", pattern: /\b1199/i },
  { name: "Humana", pattern: /\bhumana\b/i },
  { name: "Oscar", pattern: /\boscar\b/i },
  { name: "Wellcare", pattern: /\bwell ?care\b/i },
  { name: "MVP Health Care", pattern: /\bmvp\b/i },
  { name: "Molina Healthcare", pattern: /\bmolina\b/i },
  { name: "Tricare", pattern: /\btri-?care\b/i },
  { name: "The Empire Plan (NYSHIP)", pattern: /\b(empire plan|nyship)\b/i },
  { name: "MagnaCare", pattern: /\bmagna ?care\b/i },
  { name: "Amida Care", pattern: /\bamida\b/i },
  { name: "VNS Health", pattern: /\bvns\b/i },
];

export const SPECIALTIES = [
  { label: "Cardiology", search: "Cardiovascular Disease" },
  { label: "Orthopedic Surgery", search: "Orthopaedic Surgery" },
  { label: "Dermatology", search: "Dermatology" },
  { label: "Gastroenterology", search: "Gastroenterology" },
  { label: "Neurology", search: "Neurology" },
  { label: "Endocrinology", search: "Endocrinology" },
  { label: "Pulmonology", search: "Pulmonary Disease" },
  { label: "Oncology", search: "Medical Oncology" },
  { label: "Obstetrics & Gynecology", search: "Obstetrics & Gynecology" },
  { label: "Psychiatry", search: "Psychiatry" },
];
