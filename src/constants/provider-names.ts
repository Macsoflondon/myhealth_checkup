/**
 * Display names of the providers, by id. Kept apart from the logo files so
 * server code (the MCP function, edge bundles) can load it: those cannot
 * import an image.
 */
export const PROVIDER_NAMES: Record<string, string> = {
  medichecks: "Medichecks",
  randox: "Randox Health",
  "randox-health": "Randox Health",
  "london-medical-laboratory": "London Medical Laboratory",
  "lola-health": "Lola Health",
  "goodbody-clinic": "Goodbody Clinic",
  goodbody: "Goodbody Clinic",
  "london-health-company": "London Health Company",
  "medical-diagnosis": "Medical Diagnosis",
  clinilabs: "Clinilabs",
  "sports-blood-tests": "EDGE",
};
