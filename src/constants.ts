
export const IS_DEV = process.env.NODE_ENV === 'development'
export const APP_CONFIG = {
    siteUrl: IS_DEV ? 'http://localhost:3000' : "https://phanerosisnetwork.com",
    contactEmail: "contact@phanerosisnetwork.com",
    /** Opens a chat with Elim on our WhatsApp number. */
    whatsappUrl: "https://wa.me/233593728971",
}
// Cloudinary folder for member profile photos.
export const PROFILE_PICS_FOLDER = "profile-pics";
