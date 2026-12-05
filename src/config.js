// Things you'll want to edit.
export const CONFIG = {
  // Paste the registration link here. While empty, the final button emails CONTACT_EMAIL instead.
  REGISTER_URL: '',

  CONTACT_EMAIL: 'tantrotsav@ch.amrita.edu',

  // 4th-edition photos for the gallery (later). Empty → the gallery shows generated placeholder art.
  // Resized, EXIF-stripped candidates are already in assets/gallery/01..10.webp — to use them, set:
  //   GALLERY_IMAGES: Array.from({ length: 10 }, (_, i) => `assets/gallery/${String(i + 1).padStart(2, '0')}.webp`)
  GALLERY_IMAGES: []
};
