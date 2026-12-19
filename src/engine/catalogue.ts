import type { AreaId, MethodId, TestKind, TreatmentKind, Vitals } from "./types";

export const AREAS: { id: AreaId; label: string }[] = [
  { id: "general", label: "General appearance" },
  { id: "heart", label: "Heart" },
  { id: "chest", label: "Chest and lungs" },
  { id: "abdomen", label: "Abdomen" },
  { id: "neuro", label: "Nervous system" },
  { id: "limbs", label: "Limbs" },
  { id: "skin", label: "Skin" },
  { id: "head", label: "Head and neck" },
];
export const METHODS: { id: MethodId; label: string }[] = [
  { id: "look", label: "Look" },
  { id: "feel", label: "Feel" },
  { id: "percuss", label: "Percuss" },
  { id: "listen", label: "Listen" },
];
export const areaLabel = (a: AreaId) => AREAS.find((x) => x.id === a)!.label;
export const methodLabel = (m: MethodId) => METHODS.find((x) => x.id === m)!.label;

/** What you find when the case says nothing special about that area and method. */
export const NORMAL_FINDING: Record<AreaId, Record<MethodId, string>> = {
  general: { look: "Comfortable at rest, alert, good colour.", feel: "Warm, well perfused hands.", percuss: "Nothing to add by percussing here.", listen: "Speaking in full sentences." },
  heart: { look: "No visible pulsations or scars.", feel: "Pulse regular, normal volume.", percuss: "Heart borders feel normal in size.", listen: "Normal heart sounds, no added sounds." },
  chest: { look: "Chest moves equally on both sides.", feel: "Chest expansion equal on both sides.", percuss: "Resonant on both sides.", listen: "Clear breath sounds on both sides." },
  abdomen: { look: "Flat, no swelling or scars.", feel: "Soft, not tender.", percuss: "Normal note, no fluid.", listen: "Normal bowel sounds." },
  neuro: { look: "Face symmetrical, moving all limbs.", feel: "Normal power and sensation in all limbs.", percuss: "Reflexes normal and equal.", listen: "Speech clear and fluent." },
  limbs: { look: "No swelling or redness.", feel: "Calves soft, pulses present.", percuss: "Nothing to add by percussing here.", listen: "Nothing to add by listening here." },
  skin: { look: "No rash, normal colour.", feel: "Warm and dry, normal skin turgor.", percuss: "Nothing to add by percussing here.", listen: "Nothing to add by listening here." },
  head: { look: "Mouth moist, eyes normal.", feel: "No swollen glands, neck supple.", percuss: "Nothing to add by percussing here.", listen: "No noises over the neck arteries." },
};

export interface TestDef { id: string; name: string; purpose: string; kind: TestKind; wait: number; cost: number; normal: string }
/** Prices are invented practice prices, in rupees. */
export const TESTS: TestDef[] = [
  { id: "ecg", name: "Heart tracing", purpose: "Records the electrical activity of the heart", kind: "tracing", wait: 5, cost: 300, normal: "Normal rhythm, no changes." },
  { id: "troponin", name: "Blood test for heart damage", purpose: "Shows whether the heart muscle has been injured", kind: "blood", wait: 40, cost: 1200, normal: "Within the normal range." },
  { id: "cxr", name: "Chest X-ray", purpose: "A picture of the lungs and the heart", kind: "imaging", wait: 30, cost: 500, normal: "Lungs clear, heart size normal." },
  { id: "glucose", name: "Finger-prick blood sugar", purpose: "Blood sugar, measured at the bedside", kind: "bedside", wait: 1, cost: 50, normal: "Blood sugar in the normal range." },
  { id: "fbc", name: "Full blood count", purpose: "Red cells, white cells and platelets", kind: "blood", wait: 30, cost: 350, normal: "All counts in the normal range." },
  { id: "crp", name: "Inflammation marker", purpose: "Rises with infection or inflammation", kind: "blood", wait: 35, cost: 450, normal: "Not raised." },
  { id: "ue", name: "Kidney function and salts", purpose: "Kidney function, sodium and potassium", kind: "blood", wait: 35, cost: 400, normal: "Kidney function and salts normal." },
  { id: "lft", name: "Liver tests", purpose: "How well the liver is working", kind: "blood", wait: 35, cost: 450, normal: "Liver tests normal." },
  { id: "gas", name: "Blood gas", purpose: "Oxygen, carbon dioxide and acid level in the blood", kind: "blood", wait: 5, cost: 600, normal: "Oxygen, carbon dioxide and acid level normal." },
  { id: "ketones", name: "Blood ketones", purpose: "Shows whether the body is burning fat for fuel", kind: "bedside", wait: 1, cost: 100, normal: "Ketones not raised." },
  { id: "urine", name: "Urine dipstick", purpose: "Checks urine for infection, sugar, blood and ketones", kind: "urine", wait: 3, cost: 80, normal: "Nothing abnormal on the dipstick." },
  { id: "pregnancy", name: "Pregnancy test", purpose: "A urine test for pregnancy", kind: "urine", wait: 3, cost: 100, normal: "Negative." },
  { id: "peakflow", name: "Peak flow", purpose: "How fast air can be blown out of the lungs", kind: "bedside", wait: 1, cost: 30, normal: "Close to the best expected for age and height." },
  { id: "usabdo", name: "Abdominal ultrasound", purpose: "A scan of the organs in the abdomen", kind: "imaging", wait: 45, cost: 1500, normal: "No abnormality seen." },
  { id: "cthead", name: "CT scan of the head", purpose: "A detailed picture of the brain", kind: "imaging", wait: 20, cost: 3500, normal: "No bleed, no other abnormality." },
  { id: "ctabdo", name: "CT scan of the abdomen", purpose: "A detailed picture of the abdomen", kind: "imaging", wait: 60, cost: 5000, normal: "No abnormality seen." },
  { id: "ddimer", name: "Blood test for clots", purpose: "Helps rule out a blood clot", kind: "blood", wait: 40, cost: 900, normal: "Not raised." },
  { id: "lactate", name: "Lactate", purpose: "Rises when the body is short of oxygen or badly infected", kind: "blood", wait: 5, cost: 400, normal: "Not raised." },
  { id: "cultures", name: "Blood cultures", purpose: "Looks for infection in the blood", kind: "blood", wait: 120, cost: 1100, normal: "No growth so far." },
  { id: "sputum", name: "Sputum sample", purpose: "Looks for the germ causing a chest infection", kind: "bedside", wait: 120, cost: 500, normal: "No significant growth." },
  { id: "amylase", name: "Pancreas enzyme", purpose: "Rises when the pancreas is inflamed", kind: "blood", wait: 35, cost: 500, normal: "Not raised." },
  { id: "clotting", name: "Clotting tests", purpose: "How quickly the blood clots", kind: "blood", wait: 35, cost: 500, normal: "Clotting normal." },
];
export const testDef = (id: string) => TESTS.find((t) => t.id === id);
export const KIND_LABEL: Record<TestKind, string> = { blood: "Blood", urine: "Urine", tracing: "Heart tracing", imaging: "Imaging", bedside: "Bedside" };

export interface TreatmentDef { id: string; name: string; kind: TreatmentKind; purpose: string }
/** Names and purposes only. No doses anywhere in this product. */
export const TREATMENTS: TreatmentDef[] = [
  { id: "aspirin", name: "Aspirin", kind: "Medicine", purpose: "Thins the blood in a heart attack" },
  { id: "antiplatelet2", name: "Second blood-thinning tablet", kind: "Medicine", purpose: "Works with aspirin to stop clots growing" },
  { id: "gtn", name: "Spray under the tongue to open the heart's arteries", kind: "Medicine", purpose: "Eases heart pain" },
  { id: "painrelief", name: "Strong pain relief", kind: "Medicine", purpose: "Treats severe pain" },
  { id: "paracetamol", name: "Paracetamol", kind: "Medicine", purpose: "Treats mild pain and fever" },
  { id: "antisickness", name: "Anti-sickness medicine", kind: "Medicine", purpose: "Stops nausea and vomiting" },
  { id: "antacid", name: "Antacid", kind: "Medicine", purpose: "Settles acid in the stomach" },
  { id: "oxygen", name: "Oxygen", kind: "Oxygen", purpose: "Raises a low oxygen level" },
  { id: "pci", name: "Urgent procedure to open the blocked artery", kind: "Procedure", purpose: "Restores blood flow to the heart" },
  { id: "clotbuster-heart", name: "Clot-dissolving medicine for the heart", kind: "Medicine", purpose: "Dissolves the clot when the procedure is not available in time" },
  { id: "reliever-neb", name: "Reliever medicine through a nebuliser", kind: "Medicine", purpose: "Opens narrowed airways quickly" },
  { id: "second-neb", name: "Second airway-opening nebuliser", kind: "Medicine", purpose: "Adds to the reliever in a bad attack" },
  { id: "steroids", name: "Steroids", kind: "Medicine", purpose: "Calms inflammation in the airways" },
  { id: "antibiotics-iv", name: "Antibiotics into a vein", kind: "Medicine", purpose: "Treats a serious bacterial infection" },
  { id: "antibiotics-oral", name: "Antibiotic tablets", kind: "Medicine", purpose: "Treats a milder bacterial infection" },
  { id: "fluids", name: "Fluids into a vein", kind: "Fluid", purpose: "Replaces lost fluid" },
  { id: "insulin", name: "Insulin infusion", kind: "Medicine", purpose: "Brings down blood sugar and stops ketones" },
  { id: "potassium", name: "Potassium replacement", kind: "Fluid", purpose: "Replaces potassium lost during treatment" },
  { id: "nbm", name: "Nothing to eat or drink", kind: "Procedure", purpose: "Keeps the stomach empty before an operation" },
  { id: "surgery-referral", name: "Refer to the surgeons", kind: "Referral", purpose: "For an operation" },
  { id: "appendix-op", name: "Operation to remove the appendix", kind: "Procedure", purpose: "Treats appendicitis" },
  { id: "clotbuster-stroke", name: "Clot-dissolving medicine for stroke", kind: "Medicine", purpose: "Reopens a blocked artery in the brain if given early" },
  { id: "stroke-team", name: "Refer to the stroke team", kind: "Referral", purpose: "Specialist stroke care" },
  { id: "clot-retrieval", name: "Procedure to pull the clot out of the brain artery", kind: "Procedure", purpose: "For large strokes in suitable patients" },
  { id: "anticoagulant", name: "Blood-thinning injection", kind: "Medicine", purpose: "Treats and prevents blood clots" },
  { id: "sedative", name: "Sedative", kind: "Medicine", purpose: "Calms severe agitation" },
  { id: "adrenaline", name: "Adrenaline", kind: "Medicine", purpose: "Treats a severe allergic reaction" },
  { id: "antihistamine", name: "Antihistamine", kind: "Medicine", purpose: "Treats allergy symptoms" },
  { id: "sugar", name: "Sugary drink or glucose", kind: "Medicine", purpose: "Raises a low blood sugar" },
  { id: "icu-referral", name: "Refer to intensive care", kind: "Referral", purpose: "For the sickest patients" },
  { id: "physio", name: "Chest physiotherapy", kind: "Referral", purpose: "Helps clear the lungs" },
  { id: "cardiology", name: "Refer to the heart team", kind: "Referral", purpose: "Specialist heart care" },
  { id: "medical-team", name: "Refer to the medical team", kind: "Referral", purpose: "Hospital care under the physicians" },
  { id: "inhaler-advice", name: "Check inhaler technique and give a written plan", kind: "Referral", purpose: "Prevents the next attack" },
  { id: "bp-lowering", name: "Medicine to lower blood pressure quickly", kind: "Medicine", purpose: "Brings down very high blood pressure" },
  { id: "laxative", name: "Laxative", kind: "Medicine", purpose: "Treats constipation" },
];
export const treatmentDef = (id: string) => TREATMENTS.find((t) => t.id === id);

export const VITAL_ROWS: { key: keyof Vitals | "bp"; label: string; long: string; unit: string }[] = [
  { key: "hr", label: "Heart rate", long: "Heart rate", unit: "a minute" },
  { key: "bp", label: "Blood pressure", long: "Blood pressure", unit: "mmHg" },
  { key: "spo2", label: "Oxygen", long: "Oxygen level", unit: "%" },
  { key: "temp", label: "Temp", long: "Temperature", unit: "°C" },
  { key: "rr", label: "Breathing", long: "Breathing rate", unit: "a minute" },
];
export function vitalAbnormal(key: keyof Vitals | "bp", v: Vitals): boolean {
  switch (key) {
    case "hr": return v.hr > 100 || v.hr < 50;
    case "bp": return v.sys >= 140 || v.sys < 100 || v.dia >= 90;
    case "spo2": return v.spo2 < 95;
    case "temp": return v.temp >= 38 || v.temp < 35.5;
    case "rr": return v.rr > 20 || v.rr < 10;
    default: return false;
  }
}
export function vitalText(key: keyof Vitals | "bp", v: Vitals): string {
  if (key === "bp") return `${v.sys}/${v.dia}`;
  if (key === "temp") return v.temp.toFixed(1);
  return String(v[key as keyof Vitals]);
}
export const clockText = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(Math.floor(min % 60)).padStart(2, "0")}`;
/** Which way a vital sign is off, if it is. */
export function vitalFlag(key: keyof Vitals | "bp", v: Vitals): "High" | "Low" | null {
  switch (key) {
    case "hr": return v.hr > 100 ? "High" : v.hr < 50 ? "Low" : null;
    case "bp": return v.sys < 100 ? "Low" : v.sys >= 140 || v.dia >= 90 ? "High" : null;
    case "spo2": return v.spo2 < 95 ? "Low" : null;
    case "temp": return v.temp >= 38 ? "High" : v.temp < 35.5 ? "Low" : null;
    case "rr": return v.rr > 20 ? "High" : v.rr < 10 ? "Low" : null;
    default: return null;
  }
}
