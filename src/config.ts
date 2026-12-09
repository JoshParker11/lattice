// App-wide configuration.

/**
 * Google OAuth client ID (type "Web application") for Lattice.
 *
 * This is NOT a secret: Google designs client IDs to be public and embedded in
 * web pages. It only identifies the app on the "Sign in with Google" screen.
 * Google will only hand out sign-ins for it on the origins registered with it
 * (localhost:5173 and the GitHub Pages site), so nobody can reuse it elsewhere.
 *
 * Set once after the Google Cloud setup in docs/GOOGLE_DRIVE.md. VITE_GOOGLE_CLIENT_ID in
 * .env.local overrides it for local experiments.
 */
export const GOOGLE_CLIENT_ID = '84562393823-dj47bf956ef5p2o3od47um8b0klbkcgq.apps.googleusercontent.com'
