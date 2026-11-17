// The API's settings, whose versions of the terms and the privacy policy are the ones
// that users accept when they join, so that each page shows the version they accepted.
// The documents' URLs differ by environment, so they're set elsewhere.
import apiSettings from '../../api/appsettings.json'

/** The terms' current version. */
export const termsVersion: string = apiSettings.Join.TermsVersion

/** The privacy policy's current version. */
export const privacyPolicyVersion: string =
  apiSettings.Join.PrivacyPolicyVersion
