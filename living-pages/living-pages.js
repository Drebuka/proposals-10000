export const livingPages = [
  {
    slug: "dzn-doc-vol-1",
    printed: "DZN.doc Vol. 1",
    book: {
      cover: "dzndoc-vol1-cover",
      inside: "doc/vol-1/p10",
      alt: "DZN.doc Vol. 1, its cover lifting",
    },
    page: { src: "./page.jpg", width: 508, height: 712 },
    film: {
      src: "./film.mp4",
      place: {
        page: { x: 72.94, y: 32.88, w: 361.97, h: 679.28 },
        size: { w: 720, h: 1350 },
        window: { x: 30, y: 193, w: 667, h: 901 },
        round: 30,
        soft: 10,
      },
      turn: -90,
    },
    legacy: [
      "/ar/living-memories/first-memory/index.html",
      "/ar/living-memories/first-memory",
      "/living-pages/first-memory",
    ],
  },
];
export const getLivingPage = (slug) => livingPages.find((p) => p.slug === slug);
