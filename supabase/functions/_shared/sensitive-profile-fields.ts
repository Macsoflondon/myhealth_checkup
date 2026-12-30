/**
 * The user_profiles columns that are stored encrypted. The database trigger
 * validate_encrypted_fields refuses a plain value in any of them, and the
 * browser encrypts the same seven (src/services/EncryptionService.ts). A test
 * holds the three lists and the table's columns together:
 * src/lib/ci/__tests__/sensitive-profile-fields.test.ts.
 */
export const SENSITIVE_USER_PROFILE_FIELDS = [
  "phone_number",
  "emergency_contact_name",
  "emergency_contact_phone",
  "address_line1",
  "address_line2",
  "postal_code",
  "date_of_birth",
] as const;
