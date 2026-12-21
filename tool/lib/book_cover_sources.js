// The catalog links for these books are broken or point to a lower-resolution
// localized cover. Keep the official source choices explicit.
const COVER_SOURCES = {
  te_finding_gods_will: {
    url: "https://www.cfcindia.org/resources/te/books/cover/finding-god's-will.jpg",
  },
  ml_gods_work_done_in_gods_way: {
    // The published Malayalam edition already uses this official English cover.
    url: 'https://www.cfcindia.org/resources/en/books/cover/gods-work-done-in-gods-way.jpg',
  },
  ta_principles_of_serving_god: {
    // The existing JPEG is the English cover. Publish the Tamil PNG separately.
    url: 'https://www.cfcindia.org/resources/ta/books/cover/21-principles-of-serving-god.png',
    file: 'ta_principles_of_serving_god.png',
    allowSmaller: true,
  },
};

module.exports = { COVER_SOURCES };
