/**
 * Standards and regulatory metadata for Nigerian commercial logistics and food business registrations.
 * Complies with:
 * - CAC (Corporate Affairs Commission) business & company registration
 * - FRSC (Federal Road Safety Corps) and LASDRI (Lagos State Drivers Institute) vehicle/driver standards
 * - NIMC (National Identity Management Commission) NIN standards (11-digit NPI)
 * - CBN / NIBSS NUBAN (Nigeria Uniform Bank Account Number) 10-digit standards
 * - NAFDAC & State Ministry of Health / LGA Food Safety & Hygiene regulations
 */

export const NIGERIAN_BANKS = [
  "Access Bank",
  "Citibank Nigeria",
  "Ecobank Nigeria",
  "Fidelity Bank",
  "First Bank of Nigeria",
  "First City Monument Bank (FCMB)",
  "Globus Bank",
  "Guaranty Trust Bank (GTBank)",
  "Heritage Bank",
  "Jaiz Bank",
  "Keystone Bank",
  "Kuda Bank",
  "Lotus Bank",
  "Moniepoint Microfinance Bank",
  "OPay Digital Services",
  "Optimus Bank",
  "PalmPay Limited",
  "Parallex Bank",
  "Polaris Bank",
  "PremiumTrust Bank",
  "Providus Bank",
  "Signature Bank",
  "Stanbic IBTC Bank",
  "Standard Chartered Bank",
  "Sterling Bank",
  "SunTrust Bank",
  "Taj Bank",
  "Titan Trust Bank",
  "Union Bank of Nigeria",
  "United Bank for Africa (UBA)",
  "Unity Bank",
  "Wema Bank / ALAT",
  "Zenith Bank"
];

export const NIGERIAN_STATES = [
  "Lagos",
  "Abuja FCT",
  "Rivers",
  "Ogun",
  "Oyo",
  "Kano",
  "Kaduna",
  "Delta",
  "Edo",
  "Enugu",
  "Akwa Ibom",
  "Anambra",
  "Abia",
  "Imo",
  "Plateau",
  "Kwara",
  "Ondo",
  "Osun",
  "Cross River",
  "Benue",
  "Borno",
  "Adamawa",
  "Bauchi",
  "Bayelsa",
  "Ebonyi",
  "Ekiti",
  "Gombe",
  "Jigawa",
  "Katsina",
  "Kebbi",
  "Kogi",
  "Nasarawa",
  "Niger",
  "Sokoto",
  "Taraba",
  "Yobe",
  "Zamfara"
];

export const CAC_TYPES = [
  "Business Name (BN - Enterprise / Sole Proprietorship)",
  "Private Limited Company (LTD / RC Number)",
  "Public Limited Company (PLC)",
  "Incorporated Trustee / Cooperative Society"
];

export const VEHICLE_TYPES = [
  "Motorcycle / Dispatch Bike (Standard 100cc-200cc)",
  "Bicycle / Pedal Cycle (Eco-Courier)",
  "Tricycle / Keke Commercial Dispatch",
  "Car / Sedan (Enclosed Courier Delivery)",
  "Van / Bus (Bulk Food & Catering Logistics)"
];

export const CUISINE_TYPES = [
  "Nigerian Traditional (Soups, Swallows, Jollof & Rice Dishes)",
  "Fast Food & Quick Service Restaurant",
  "Afro-Fusion & Modern African Bistro",
  "Grills, BBQ, Suya & Shawarma Spot",
  "Pastries, Cakes & Artisan Bakery",
  "Healthy Bowls, Salads, Parfaits & Fresh Smoothies",
  "Seafood & Native Fishery Specialties",
  "Halal Certified Kitchen",
  "Continental, Pasta & International Gourmet",
  "Breakfast & Brunch Specialties"
];

export function validateNIN(nin: string): boolean {
  return /^\d{11}$/.test(nin.trim());
}

export function validateNUBAN(nuban: string): boolean {
  return /^\d{10}$/.test(nuban.trim());
}

export function validateNigerianPhone(phone: string): boolean {
  const clean = phone.replace(/[\s()-]/g, "");
  // Matches +234..., 234..., or 070/080/081/090/091...
  return /^(?:\+?234|0)[789][01]\d{8}$/.test(clean);
}

export function validateTIN(tin: string): boolean {
  const clean = tin.replace(/[\s-]/g, "");
  return /^\d{8,12}$/.test(clean);
}
